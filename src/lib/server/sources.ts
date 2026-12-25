import "server-only";
import { SERVICES } from "@/config/services";
import { isDomain, readDeclaration, WELL_KNOWN, type Declaration } from "@/lib/evidence/declaration";
import { hostOf, type Answer, type RepoAnswer } from "@/lib/evidence/run";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { readCappedResponse } from "@/lib/server/capped";
import { guardedFetch } from "@/lib/server/guarded-fetch";
import { single } from "@/lib/server/intel";
import { logRead } from "@/lib/server/log";
import { getStore } from "@/lib/server/store";
import { aggregateKey } from "@/lib/netkey";
import { spend } from "@/lib/ratelimit";

/* What the server reads for a check: a report address, a declaration file, a repository. Each of these reads gets a line in the open log. */

const listed = new Set(SERVICES.map((s) => s.host));
export const logHost = (host: string) => (listed.has(host) ? host : "a pasted address");

/** Opens a report address through the guard. Only JSON is handed on, never the raw body. */
export async function readReport(url: string): Promise<Omit<Answer, "via">> {
  let host = "a pasted address";
  try {
    host = logHost(new URL(url).hostname);
  } catch {}
  const start = Date.now();
  try {
    const r = await guardedFetch(url);
    let json: unknown = null;
    try {
      json = JSON.parse(r.body.toString("utf8"));
    } catch {}
    const away = hostOf(r.url) !== hostOf(url);
    await logRead({ what: "report", host, status: r.status, bytes: r.body.length, sha256: r.sha256, ms: r.ms, note: away ? "answered by another host after a redirect" : undefined });
    return { url: r.url, status: r.status, json, bytes: r.body.length, sha256: r.sha256, ms: r.ms };
  } catch (e) {
    await logRead({ what: "report", host, status: null, bytes: 0, sha256: null, ms: Date.now() - start, note: "refused or no answer" });
    throw e;
  }
}

export type DeclarationAnswer = { found: true; value: Declaration } | { found: false; why: string };

export async function readWellKnown(domain: string): Promise<DeclarationAnswer> {
  if (!isDomain(domain)) return { found: false, why: "That is not a domain name." };
  const key = `decl:v1:${domain}`;
  const hit = await cacheGet(key);
  if (hit) return JSON.parse(hit) as DeclarationAnswer;
  return single(key, async () => {
    const start = Date.now();
    const r = await guardedFetch(`https://${domain}${WELL_KNOWN}`, { maxBytes: 100_000, ms: 8_000 }).catch(async (e) => {
      await logRead({ what: "declaration", host: logHost(domain), status: null, bytes: 0, sha256: null, ms: Date.now() - start, note: "refused or no answer" });
      throw e;
    });
    await logRead({ what: "declaration", host: logHost(domain), status: r.status, bytes: r.body.length, sha256: r.sha256, ms: r.ms });
    if (r.status >= 500 || r.status === 429) throw new Error(`HTTP ${r.status}`);
    let out: DeclarationAnswer;
    // A file served by another host after a redirect is not the domain's own word.
    if (new URL(r.url).hostname !== domain) out = { found: false, why: "The address redirects to another host." };
    else if (r.status !== 200) out = { found: false, why: `The address answers HTTP ${r.status}.` };
    else {
      try {
        const parsed = readDeclaration(JSON.parse(r.body.toString("utf8")), domain);
        out = parsed.ok ? { found: true, value: parsed.value } : { found: false, why: parsed.why };
      } catch {
        out = { found: false, why: "The address does not answer with JSON." };
      }
    }
    await cacheSet(key, JSON.stringify(out), 120);
    return out;
  });
}

export const isRepo = (r: string) => /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(r) && !r.includes("..");

/**
 * GitHub answers 60 reads per hour to a server without a key. One of its hours can overlap two of ours, so all reads together stay at
 * 28 per clock hour. Visitors who name a repository share 18 of them; the rest is left for the listed services. One visitor gets 4 of
 * the 18 and one network (/24 or /48) 8, so nobody can use them up alone.
 */
export const REPO_BUDGET = { total: 28, visitors: 18, network: 8, caller: 4 } as const;
/** Nobody asked GitHub, because a budget is used up. The text is shown to the visitor. */
export class RepoBudget extends Error {
  override name = "RepoBudget";
}
const REPO_FRESH_SEC = 86_400;
const REPO_KEEP_SEC = 7 * 86_400;

const within = (bucket: string, key: string, max: number) => spend(getStore(), bucket, key, 1, max, 3_600);

/** One read on the account of a visitor and of the visitor's network. The network pays only for reads its visitors may still make. */
async function callerTurn(caller: string): Promise<boolean> {
  if (!(await within("github-caller", caller, REPO_BUDGET.caller))) return false;
  const network = aggregateKey(caller);
  return !network || within("github-network", network, REPO_BUDGET.network);
}

async function githubTurn(from: "visitor" | "board"): Promise<void> {
  if (from === "visitor" && !(await within("github-visitors", "a:github", REPO_BUDGET.visitors))) throw new RepoBudget("The GitHub lookups for visitors are used up for this hour. Try again after the full hour.");
  if (!(await within("github", "a:github", REPO_BUDGET.total))) throw new RepoBudget("The GitHub lookups of this site are used up for this hour. Try again after the full hour.");
}

async function github(path: string, maxBytes: number, from: "visitor" | "board", note: string | undefined): Promise<{ status: number; text: string }> {
  await githubTurn(from);
  const start = Date.now();
  const res = await fetch(`https://api.github.com/repos/${path}`, { cache: "no-store", signal: AbortSignal.timeout(8_000), headers: { accept: "application/vnd.github+json", "user-agent": "EvidenceReader/1.0" } });
  const text = (await readCappedResponse(res, maxBytes)) ?? "";
  await logRead({ what: "source", host: "api.github.com", status: res.status, bytes: text.length, sha256: null, ms: Date.now() - start, note });
  return { status: res.status, text };
}

/**
 * What GitHub says about a repository, asked at most once a day. When it cannot be asked, its last answer of the past week, marked as
 * such. `caller` is the visitor's rate-limit key, or null for the site's own checks. An answer from the cache costs nobody anything.
 */
export async function readRepo(repo: string, caller: string | null): Promise<RepoAnswer> {
  if (!isRepo(repo)) throw new Error("not a repository name");
  const key = `repo:v3:${repo.toLowerCase()}`;
  const hit = await cacheGet(key);
  const old = hit ? (JSON.parse(hit) as RepoAnswer) : null;
  const age = old ? Date.now() / 1000 - old.readAt : Infinity;
  if (old && age < (old.exists ? REPO_FRESH_SEC : 600)) return old;
  const share = caller === null || listedRepo(repo) ? "board" : "visitor";
  try {
    // Before `single`, so that one visitor's refusal is never handed to another who waits for the same repository.
    if (caller !== null && !(await callerTurn(caller))) throw new RepoBudget("Your network has used its GitHub lookups for this hour. Try again after the full hour.");
    return await single(`${key}:${share}`, () => askGithub(repo, key, share, caller));
  } catch (e) {
    if (old?.exists) return { ...old, stale: true as const };
    throw e;
  }
}

async function askGithub(repo: string, key: string, from: "visitor" | "board", caller: string | null): Promise<RepoAnswer> {
  const named = listedRepo(repo) ? repo : undefined;
  const main = await github(repo, 200_000, from, named);
  if (main.status !== 200 && main.status !== 404) throw new Error(`GitHub answered HTTP ${main.status}`);
  const exists = main.status === 200;
  const j = (exists ? JSON.parse(main.text) : {}) as { full_name?: string; license?: { spdx_id?: string } | null; pushed_at?: string };
  const full = j.full_name && isRepo(j.full_name) ? j.full_name : repo;
  const licence = j.license?.spdx_id && j.license.spdx_id !== "NOASSERTION" ? j.license.spdx_id : null;
  // GitHub reports a licence only when it found a file. When it does not recognise the type, the file itself is looked up by name.
  let licenceFile = licence ? "found by GitHub" : null;
  if (exists && j.license && !licence) {
    // The second read of one lookup is counted, but a lookup that was allowed to start is also finished.
    if (caller !== null) await callerTurn(caller);
    const f = await github(`${full}/license`, 1_000_000, from, named ? `${named}, licence file` : undefined);
    if (f.status !== 200) throw new Error(`GitHub answered HTTP ${f.status}`);
    licenceFile = String((JSON.parse(f.text) as { path?: string }).path ?? "present").slice(0, 100);
  }
  const out: RepoAnswer = { repo: full, exists, licence, licenceFile, pushedAt: j.pushed_at ?? null, readAt: Math.floor(Date.now() / 1000) };
  await cacheSet(key, JSON.stringify(out), exists ? REPO_KEEP_SEC : 600);
  return out;
}
const listedRepo = (r: string) => SERVICES.some((s) => s.repo === r);
