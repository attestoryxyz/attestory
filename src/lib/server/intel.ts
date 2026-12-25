import "server-only";
import { createHash } from "node:crypto";
import { listNumber, type PatchLists } from "@/lib/evidence/platform";
import type { IntelLists } from "@/lib/evidence/run";
import { readCappedBytes } from "@/lib/server/capped";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { logRead } from "@/lib/server/log";

/*
 * Intel's certificates, revocation lists and patch lists. Browsers cannot read them from other sites (Intel sends no CORS header),
 * so this server passes them on. Each document is signed by Intel and the browser checks those signatures against a pinned root,
 * so a changed byte makes the check fail instead of passing unnoticed.
 */

const PCS = "https://api.trustedservices.intel.com";
const ROOT_CRL = "https://certificates.trustedservices.intel.com/IntelSGXRootCA.der";
const HOUR = 3_600;

async function get(url: string, max = 1_000_000): Promise<{ body: Buffer; headers: Headers }> {
  const start = Date.now();
  const host = new URL(url).hostname;
  try {
    const res = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000), headers: { "user-agent": "EvidenceReader/1.0" } });
    const body = await readCappedBytes(res, max);
    if (!body) throw new Error("Intel's answer was too large");
    await logRead({ what: "intel", host, status: res.status, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex"), ms: Date.now() - start, note: new URL(url).pathname.split("/").slice(-1)[0] });
    if (!res.ok) throw new Error(`Intel answered HTTP ${res.status}`);
    return { body, headers: res.headers };
  } catch (e) {
    if (!(e instanceof Error && e.message.startsWith("Intel"))) await logRead({ what: "intel", host, status: null, bytes: 0, sha256: null, ms: Date.now() - start, note: "no answer" });
    throw e;
  }
}

const chain = (h: Headers, name: string) => {
  const v = h.get(name);
  if (!v) throw new Error("Intel's answer has no certificate chain");
  return decodeURIComponent(v);
};
/** The signed JSON is cut out of the text as it is: parsing and printing it again could change bytes the signature covers. */
function cut(text: string, key: string): { body: string; signature: string } {
  const start = text.indexOf(`"${key}":`) + key.length + 3;
  const end = text.lastIndexOf(',"signature":');
  const signature = (JSON.parse(text) as { signature?: string }).signature;
  if (start < key.length + 3 || end < start || !signature) throw new Error("Intel's answer has an unknown form");
  return { body: text.slice(start, end), signature };
}

type Got = { body: Buffer; headers: Headers };
function patch(tcb: Got, qe: Got): PatchLists {
  const t = cut(tcb.body.toString("utf8"), "tcbInfo");
  const q = cut(qe.body.toString("utf8"), "enclaveIdentity");
  return {
    tcb_info_issuer_chain: chain(tcb.headers, "tcb-info-issuer-chain"),
    tcb_info: t.body,
    tcb_info_signature: t.signature,
    qe_identity_issuer_chain: chain(qe.headers, "sgx-enclave-identity-issuer-chain"),
    qe_identity: q.body,
    qe_identity_signature: q.signature,
  };
}

const g = globalThis as typeof globalThis & { __attestoryInflight?: Map<string, Promise<unknown>> };
const inflight = (g.__attestoryInflight ??= new Map<string, Promise<unknown>>());
export function single<T>(key: string, make: () => Promise<T>): Promise<T> {
  const now = inflight.get(key);
  if (now) return now as Promise<T>;
  const p = make().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export const isFmspc = (s: string) => /^[0-9A-Fa-f]{12}$/.test(s);
export type PckCa = "platform" | "processor";

export async function intelLists(fmspc: string, ca: PckCa): Promise<IntelLists> {
  const key = `intel:v2:${fmspc.toUpperCase()}:${ca}`;
  const hit = await cacheGet(key);
  if (hit) return JSON.parse(hit) as IntelLists;
  return single(key, async () => {
    // The newest lists and the list of rounds may fail on their own: the standard check still runs and the card says what is missing.
    const extra = Promise.all([
      get(`${PCS}/tdx/certification/v4/tcb?fmspc=${fmspc.toUpperCase()}&update=early`),
      get(`${PCS}/tdx/certification/v4/qe/identity?update=early`),
      get(`${PCS}/tdx/certification/v4/tcbevaluationdatanumbers`),
    ]).then(([t, q, n]) => {
      const numbers = cut(n.body.toString("utf8"), "tcbEvaluationDataNumbers");
      return { newest: patch(t, q), rounds: { ...numbers, chain: chain(n.headers, "tcb-evaluation-data-numbers-issuer-chain") } };
    }).catch(() => ({ newest: null, rounds: null }));
    const [crl, tcb, qe, root, more] = await Promise.all([
      get(`${PCS}/sgx/certification/v4/pckcrl?ca=${ca}&encoding=der`),
      get(`${PCS}/tdx/certification/v4/tcb?fmspc=${fmspc.toUpperCase()}&update=standard`),
      get(`${PCS}/tdx/certification/v4/qe/identity?update=standard`),
      get(ROOT_CRL),
      extra,
    ]);
    const lists: IntelLists = {
      readAt: Date.now(),
      ...more,
      collateral: {
        pck_crl_issuer_chain: chain(crl.headers, "sgx-pck-crl-issuer-chain"),
        root_ca_crl: root.body.toString("hex"),
        pck_crl: crl.body.toString("hex"),
        ...patch(tcb, qe),
      },
    };
    await cacheSet(key, JSON.stringify(lists), more.newest ? HOUR : 60);
    return lists;
  });
}

export type IntelStats = {
  readAt: number;
  fmspc: string;
  /** Intel's recovery events: each raises the bar machines must meet to be listed as up to date. */
  events: { number: number; date: string }[];
  families: number;
  /** Number of Intel's standard list, the one the table below is counted from. */
  standard: number;
  levels: { tdxModule: number; status: string; date: string; advisories: number }[];
  /** Different advisories. Intel repeats the same one at every older level, so the levels cannot be added up. */
  advisories: number;
  advisoriesByDate: { date: string; count: number }[];
  issued: string;
  nextUpdate: string;
};

type TcbInfo = {
  issueDate: string;
  nextUpdate: string;
  tcbLevels: { tcb: { tdxtcbcomponents?: { svn: number }[] }; tcbDate: string; tcbStatus: string; advisoryIDs?: string[] }[];
  tdxModuleIdentities?: { id: string; tcbLevels: { tcb: { isvsvn: number }; tcbDate: string; tcbStatus: string; advisoryIDs?: string[] }[] }[];
};

export const distinctAdvisories = (levels: { advisoryIDs?: string[] }[]) => new Set(levels.flatMap((l) => l.advisoryIDs ?? [])).size;

/** Numbers for the "Intel platform" card, all counted from Intel's own lists. */
export async function intelStats(fmspc: string): Promise<IntelStats> {
  const key = `intelstats:v3:${fmspc}`;
  const hit = await cacheGet(key);
  if (hit) return JSON.parse(hit) as IntelStats;
  return single(key, async () => {
    const [ev, fam, lists] = await Promise.all([get(`${PCS}/tdx/certification/v4/tcbevaluationdatanumbers`), get(`${PCS}/sgx/certification/v4/fmspcs`), intelLists(fmspc, "platform")]);
    const numbers = (JSON.parse(ev.body.toString("utf8")) as { tcbEvaluationDataNumbers: { tcbEvalNumbers: { tcbEvaluationDataNumber: number; tcbRecoveryEventDate: string }[] } }).tcbEvaluationDataNumbers.tcbEvalNumbers;
    const info = JSON.parse(lists.collateral.tcb_info) as TcbInfo;
    const moduleLevels = info.tdxModuleIdentities?.find((m) => m.id === "TDX_01")?.tcbLevels ?? [];
    const levels = moduleLevels.map((l) => ({ tdxModule: l.tcb.isvsvn, status: l.tcbStatus, date: l.tcbDate.slice(0, 10), advisories: l.advisoryIDs?.length ?? 0 }));
    const out: IntelStats = {
      readAt: Date.now(),
      fmspc,
      events: numbers.map((n) => ({ number: n.tcbEvaluationDataNumber, date: n.tcbRecoveryEventDate.slice(0, 10) })).sort((a, b) => a.number - b.number),
      families: (JSON.parse(fam.body.toString("utf8")) as unknown[]).length,
      standard: listNumber(lists.collateral.tcb_info),
      levels,
      advisories: distinctAdvisories(moduleLevels),
      advisoriesByDate: levels.map((l) => ({ date: l.date, count: l.advisories })).sort((a, b) => a.date.localeCompare(b.date)),
      issued: info.issueDate,
      nextUpdate: info.nextUpdate,
    };
    await cacheSet(key, JSON.stringify(out), HOUR);
    return out;
  });
}
