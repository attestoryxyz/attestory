import { createHash } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpsRequest, type RequestOptions } from "node:https";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import { isPublicAddress } from "./guard-address";

/*
 * The only way this server opens an address that came from a visitor (a pasted endpoint, a service's domain).
 *
 *   - https only, port 443 only, a real host name (no IP literals, no user:password, no single-label or internal names);
 *   - the name is resolved once, every address must be public, and the connection goes to that checked address. The name is not
 *     resolved again, so an answer that changes between check and use has nothing to change;
 *   - redirects are followed by hand, at most three, each one through all the same rules;
 *   - one time limit for the whole job and a hard size limit counted on the bytes that arrive; no compression is asked for or
 *     accepted, so a small answer cannot unfold into a large one;
 *   - GET only, fixed headers, nothing of the visitor's request is passed on.
 */

export class Refused extends Error {}

export type Fetched = { url: string; status: number; body: Buffer; sha256: string; ms: number; hops: number };

export type FetchDeps = {
  resolve: (host: string) => Promise<string[]>;
  isPublic: (ip: string) => boolean;
  request: (options: RequestOptions, onResponse: (res: IncomingMessage) => void) => ReturnType<typeof httpsRequest>;
  port?: number;
};

const live: FetchDeps = {
  resolve: async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address),
  isPublic: isPublicAddress,
  request: (o, cb) => httpsRequest(o, cb),
};

export const LIMITS = { bytes: 1_500_000, ms: 15_000, hops: 3 } as const;
const INTERNAL = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|test|invalid|example|onion|arpa)$/i;

/** Checks the text of an address before anything is resolved. */
export function checkUrl(input: string): URL {
  if (input.length > 2_048) throw new Refused("The address is too long.");
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    throw new Refused("That is not a web address.");
  }
  if (u.protocol !== "https:") throw new Refused("Only https addresses are read.");
  if (u.username || u.password) throw new Refused("Addresses with a user name or password are not read.");
  if (u.port) throw new Refused("Only the standard https port is read.");
  const host = u.hostname.replace(/\.$/, "");
  if (host.startsWith("[") || isIP(host)) throw new Refused("Use a host name, not an IP address.");
  if (!host.includes(".") || INTERNAL.test(host)) throw new Refused("That host is not on the public internet.");
  if (!/^[a-z0-9.-]+$/i.test(host)) throw new Refused("That host name is not valid.");
  return u;
}

function within<T>(p: Promise<T>, until: number): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, no) => (t = setTimeout(() => no(new Refused("The address took too long to answer.")), Math.max(1, until - Date.now()))))]).finally(() => clearTimeout(t));
}

function once(u: URL, ip: string, until: number, maxBytes: number, deps: FetchDeps): Promise<{ status: number; location: string | null; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const host = u.hostname.replace(/\.$/, "");
    const family = isIP(ip);
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn();
    };
    const req = deps.request(
      {
        host,
        servername: host,
        port: deps.port ?? 443,
        method: "GET",
        path: `${u.pathname}${u.search}`,
        agent: false,
        // The pinned address: whatever asks for this name again gets the address that passed the check.
        lookup: ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) => (o?.all ? cb(null, [{ address: ip, family }]) : cb(null, ip, family))) as unknown as RequestOptions["lookup"],
        headers: { host, accept: "application/json, text/plain;q=0.5", "accept-encoding": "identity", "user-agent": "Mozilla/5.0 (compatible; EvidenceReader/1.0)" },
      },
      (res) => {
        const peer = res.socket?.remoteAddress ?? "";
        const status = res.statusCode ?? 0;
        const stop = (why: string) => finish(() => { req.destroy(); reject(new Refused(why)); });
        if (!deps.isPublic(peer.replace(/^::ffff:/i, ""))) return stop("That host is not on the public internet.");
        if (status >= 300 && status < 400 && res.headers.location) {
          return finish(() => { const location = res.headers.location!; req.destroy(); resolve({ status, location, body: Buffer.alloc(0) }); });
        }
        const enc = res.headers["content-encoding"];
        if (enc && enc !== "identity") return stop("The address answered with compression, which this server does not read.");
        if (Number(res.headers["content-length"] ?? 0) > maxBytes) return stop("The answer is too large.");
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) return stop("The answer is too large.");
          chunks.push(c);
        });
        res.on("end", () => finish(() => resolve({ status, location: null, body: Buffer.concat(chunks) })));
        res.on("aborted", () => stop("The address closed the connection early."));
        res.on("error", () => stop("The address closed the connection early."));
      },
    );
    const timer = setTimeout(() => finish(() => { req.destroy(); reject(new Refused("The address took too long to answer.")); }), Math.max(1, until - Date.now()));
    req.on("error", () => finish(() => reject(new Refused("The address could not be reached over https."))));
    req.end();
  });
}

export async function guardedFetch(input: string, opts: { maxBytes?: number; ms?: number; deps?: Partial<FetchDeps> } = {}): Promise<Fetched> {
  const deps = { ...live, ...opts.deps };
  const start = Date.now();
  const until = start + (opts.ms ?? LIMITS.ms);
  let u = checkUrl(input);
  for (let hop = 0; ; hop++) {
    let ips: string[];
    try {
      ips = await within(deps.resolve(u.hostname.replace(/\.$/, "")), until);
    } catch (e) {
      throw e instanceof Refused ? e : new Refused("That host name does not resolve.");
    }
    if (ips.length === 0) throw new Refused("That host name does not resolve.");
    if (!ips.every(deps.isPublic)) throw new Refused("That host is not on the public internet.");
    const ip = ips.find((x) => isIP(x) === 4) ?? ips[0];
    const r = await once(u, ip, until, opts.maxBytes ?? LIMITS.bytes, deps);
    if (r.location === null) return { url: u.toString(), status: r.status, body: r.body, sha256: createHash("sha256").update(r.body).digest("hex"), ms: Date.now() - start, hops: hop };
    if (hop >= LIMITS.hops) throw new Refused("The address redirects too many times.");
    let next: URL;
    try {
      next = new URL(r.location, u);
    } catch {
      throw new Refused("The address redirects to something that is not a web address.");
    }
    u = checkUrl(next.toString());
  }
}
