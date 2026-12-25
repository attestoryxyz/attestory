import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { SERVICES, targetOf, type Service } from "@/config/services";
import { bitsOf, runCheck, type CheckIo, type CheckResult } from "@/lib/evidence/run";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { intelLists, single } from "@/lib/server/intel";
import { pushHistory, readHistory } from "@/lib/server/log";
import { readReport, readRepo, readWellKnown } from "@/lib/server/sources";

/*
 * The server's own check of every listed service, the same code the browser runs. There is no schedule: it is refreshed when
 * somebody opens the site and the last one is older than 15 minutes. Pages show the time of each check.
 */

export const FRESH_SEC = 900;
const KEEP_SEC = 7 * 86_400;
export const HISTORY_KEEP = 200;

export const serverIo: CheckIo = {
  now: () => Date.now(),
  random: (n) => new Uint8Array(randomBytes(n)),
  uuid: () => randomUUID(),
  fetchReport: async (url) => ({ ...(await readReport(url)), via: "server" }),
  intelLists,
  declaration: async (domain) => {
    const d = await readWellKnown(domain);
    return d.found ? d.value : null;
  },
  repo: readRepo,
};

/** One line of history: time, result bits, answer time in ms, and a short fingerprint of the signed registers. */
export type HistoryPoint = { t: number; b: string; ms: number | null; f: string | null };
export type Row = { id: string; host: string; at: number; bits: string; kind: CheckResult["kind"]; ms: number | null; result: CheckResult };

const print = (r: CheckResult) => (r.registers ? [r.registers.mrtd, r.registers.rtmr0, r.registers.rtmr1, r.registers.rtmr2, r.registers.rtmr3].map((x) => x.slice(0, 12)).join(".") : null);

async function check(s: Service): Promise<Row> {
  const result = await runCheck(targetOf(s), serverIo);
  const row: Row = { id: s.id, host: s.host, at: Math.floor(Date.parse(result.checkedAt) / 1000), bits: bitsOf(result).toString(), kind: result.kind, ms: result.answer?.ms ?? null, result };
  await cacheSet(`row:v2:${s.id}`, JSON.stringify(row), KEEP_SEC);
  await pushHistory(`hist:v2:${s.id}`, JSON.stringify({ t: row.at, b: row.bits, ms: row.ms, f: print(result) } satisfies HistoryPoint), HISTORY_KEEP);
  return row;
}

const isFresh = (r: Row | null) => Boolean(r && Date.now() / 1000 - r.at < FRESH_SEC);

export async function lastRow(id: string): Promise<Row | null> {
  const hit = await cacheGet(`row:v2:${id}`);
  return hit ? (JSON.parse(hit) as Row) : null;
}

/** Rows as they are now; stale ones are being read again in the background, three at a time. */
export async function rows(): Promise<{ service: Service; row: Row | null; refreshing: boolean }[]> {
  const list = await Promise.all(SERVICES.map(async (service) => ({ service, row: await lastRow(service.id) })));
  const stale = list.filter((x) => !isFresh(x.row)).map((x) => x.service);
  if (stale.length) {
    void single("refresh", async () => {
      const queue = [...stale];
      const worker = async () => {
        for (let s = queue.shift(); s; s = queue.shift()) await check(s).catch((e) => console.error(`[attestory] check ${s!.id}:`, e));
      };
      await Promise.all([worker(), worker(), worker()]);
    }).catch(() => undefined);
  }
  return list.map((x) => ({ ...x, refreshing: stale.includes(x.service) }));
}

export async function historyOf(id: string, count = HISTORY_KEEP): Promise<HistoryPoint[]> {
  return (await readHistory(`hist:v2:${id}`, count)).map((s) => JSON.parse(s) as HistoryPoint).reverse();
}

/** Other listed services whose last verified report held the same key. A plain comparison of results; it says nothing about why. */
export function sameKey(all: (Row | null)[], id: string): { id: string; host: string; at: number }[] {
  const mine = all.find((r) => r?.id === id)?.result.key?.value;
  if (!mine) return [];
  return all.filter((r): r is Row => Boolean(r && r.id !== id && r.result.key?.value === mine)).map((r) => ({ id: r.id, host: r.host, at: r.at }));
}

export type Change = { id: string; host: string; at: number; what: string };
/** Differences between two checks in a row: a changed fingerprint or a changed item. Newest first. */
export function changesIn(id: string, host: string, h: HistoryPoint[]): Change[] {
  const out: Change[] = [];
  let lastPrint: string | null = null;
  h.forEach((p, i) => {
    if (p.f && lastPrint && p.f !== lastPrint) out.push({ id, host, at: p.t, what: "Signed fingerprints changed" });
    if (p.f) lastPrint = p.f;
    if (i && p.b !== h[i - 1].b) out.push({ id, host, at: p.t, what: "Result changed" });
  });
  return out.reverse();
}
