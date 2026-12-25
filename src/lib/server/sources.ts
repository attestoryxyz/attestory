import "server-only";
import { SERVICES } from "@/config/services";
import { isDomain, readDeclaration, WELL_KNOWN, type Declaration } from "@/lib/evidence/declaration";
import type { Answer, RepoAnswer } from "@/lib/evidence/run";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { readCappedResponse } from "@/lib/server/capped";
import { guardedFetch } from "@/lib/server/guarded-fetch";
import { single } from "@/lib/server/intel";
import { logRead } from "@/lib/server/log";

/* What the server reads for a check: a report address, a declaration file, a repository. All of it ends up in the open log. */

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
    await logRead({ what: "report", host, status: r.status, bytes: r.body.length, sha256: r.sha256, ms: r.ms });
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

export async function readRepo(repo: string): Promise<RepoAnswer> {
  if (!isRepo(repo)) throw new Error("not a repository name");
  const key = `repo:v2:${repo.toLowerCase()}`;
  const hit = await cacheGet(key);
  if (hit) return JSON.parse(hit) as RepoAnswer;
  return single(key, async () => {
    const start = Date.now();
    const res = await fetch(`https://api.github.com/repos/${repo}`, { cache: "no-store", signal: AbortSignal.timeout(8_000), headers: { accept: "application/vnd.github+json", "user-agent": "EvidenceReader/1.0" } });
    const text = (await readCappedResponse(res, 200_000)) ?? "";
    await logRead({ what: "source", host: "api.github.com", status: res.status, bytes: text.length, sha256: null, ms: Date.now() - start, note: listedRepo(repo) ? repo : undefined });
    if (res.status !== 200 && res.status !== 404) throw new Error(`GitHub answered HTTP ${res.status}`);
    const j = (res.status === 200 ? JSON.parse(text) : {}) as { full_name?: string; license?: { spdx_id?: string } | null; pushed_at?: string; private?: boolean };
    const licence = j.license?.spdx_id && j.license.spdx_id !== "NOASSERTION" ? j.license.spdx_id : null;
    // GitHub reports a licence only when it found a file. When it does not recognise the type, the file itself is looked up by name.
    let licenceFile = licence ? "found by GitHub" : null;
    if (res.status === 200 && j.license && !licence) {
      const f = await fetch(`https://api.github.com/repos/${j.full_name ?? repo}/license`, { cache: "no-store", signal: AbortSignal.timeout(8_000), headers: { accept: "application/vnd.github+json", "user-agent": "EvidenceReader/1.0" } });
      const body = (await readCappedResponse(f, 1_000_000)) ?? "";
      await logRead({ what: "source", host: "api.github.com", status: f.status, bytes: body.length, sha256: null, ms: Date.now() - start, note: listedRepo(repo) ? `${repo}, licence file` : undefined });
      if (f.status !== 200) throw new Error(`GitHub answered HTTP ${f.status}`);
      licenceFile = String((JSON.parse(body) as { path?: string }).path ?? "present").slice(0, 100);
    }
    const out: RepoAnswer = { repo: j.full_name ?? repo, exists: res.status === 200, licence, licenceFile, pushedAt: j.pushed_at ?? null };
    // 60 GitHub reads per hour without a key: a day-long memory keeps the listed repositories far below that.
    await cacheSet(key, JSON.stringify(out), res.status === 200 ? 86_400 : 600);
    return out;
  });
}
const listedRepo = (r: string) => SERVICES.some((s) => s.repo === r);
