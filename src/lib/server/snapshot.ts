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
  repo: (name) => readRepo(name, null),
};

/**
 * One line of history: time, result bits, answer time in ms, a short fingerprint of the signed registers, and the application hash
 * from an event log that replays to them. `c` is null when the report gave none, and missing in rows from before it was kept.
 */
export type HistoryPoint = { t: number; b: string; ms: number | null; f: string | null; c?: string | null };
export type Row = { id: string; host: string; at: number; bits: string; kind: CheckResult["kind"]; ms: number | null; result: CheckResult };

const print = (r: CheckResult) => (r.registers ? [r.registers.mrtd, r.registers.rtmr0, r.registers.rtmr1, r.registers.rtmr2, r.registers.rtmr3].map((x) => x.slice(0, 12)).join(".") : null);

async function check(s: Service): Promise<Row> {
  const result = await runCheck(targetOf(s), serverIo);
  const row: Row = { id: s.id, host: s.host, at: Math.floor(Date.parse(result.checkedAt) / 1000), bits: bitsOf(result).toString(), kind: result.kind, ms: result.answer?.ms ?? null, result };
  await cacheSet(`row:v2:${s.id}`, JSON.stringify(row), KEEP_SEC);
  await pushHistory(`hist:v2:${s.id}`, JSON.stringify({ t: row.at, b: row.bits, ms: row.ms, f: print(result), c: result.log?.composeHash ?? null } satisfies HistoryPoint), HISTORY_KEEP);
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
export type Compared = {
  /** Newest first. */
  changes: Change[];
  /** Times only RTMR3 differed while the application hash was the same: another machine, or the same one after a restart. */
  otherMachine: number;
  /** Times only RTMR3 differed and at least one of the two checks has no application hash, so nobody can say why. */
  unclear: number;
};
const REGS = ["MRTD", "RTMR0", "RTMR1", "RTMR2", "RTMR3"];

/**
 * Compares each check with the one before it. Fingerprints alone do not show new code: RTMR3 also measures which machine answered,
 * and several machines can sit behind one address. The application hash tells the two apart. The other registers do not depend on the
 * machine's identity, so a difference there is always listed, and so is a service that stops giving its application hash.
 */
export function compareHistory(id: string, host: string, h: HistoryPoint[]): Compared {
  const out: Compared = { changes: [], otherMachine: 0, unclear: 0 };
  const add = (at: number, what: string) => out.changes.push({ id, host, at, what });
  let last: HistoryPoint | null = null;
  /** The newest application hash seen so far: checks without one in between must not hide that it changed. */
  let known: string | null = null;
  h.forEach((p, i) => {
    if (p.f) {
      if (last?.f) {
        const before = last.f.split(".");
        const off = REGS.filter((_, k) => p.f!.split(".")[k] !== before[k]);
        const base = off.some((r) => r !== "RTMR3");
        // null: the check looked and got none. Rows from before 25 Dec 2026 have no field at all, which says nothing.
        const lost = Boolean(last.c) && p.c === null;
        if (p.c && known && p.c !== known) add(p.t, `Application changed: compose hash ${known.slice(0, 8)} to ${p.c.slice(0, 8)}`);
        else if (base && p.c && last.c) add(p.t, `Same application, different system fingerprints (${off.join(", ")})`);
        else if (base) add(p.t, `Signed fingerprints changed (${off.join(", ")}), application hash ${lost ? "no longer" : "not"} available`);
        else if (lost) add(p.t, "Application hash no longer available");
        else if (off.length && p.c && last.c) out.otherMachine++;
        else if (off.length) out.unclear++;
      }
      last = p;
      known = p.c ?? known;
    }
    if (i && p.b !== h[i - 1].b) add(p.t, "Result changed");
  });
  out.changes.reverse();
  return out;
}

export const CHANGES_SHOWN = 12;
export type Summary = {
  /** The newest differences, at most CHANGES_SHOWN of `changesTotal`. */
  changes: Change[];
  changesTotal: number;
  /** All checks the differences were counted from. */
  checksTotal: number;
  /** Fingerprint differences that are not counted as changes, per service. */
  notCounted: { id: string; host: string; otherMachine: number; unclear: number }[];
};
export function summarise(list: { id: string; host: string; history: HistoryPoint[] }[]): Summary {
  const all = list.map((r) => ({ id: r.id, host: r.host, ...compareHistory(r.id, r.host, r.history) }));
  const changes = all.flatMap((r) => r.changes).sort((a, b) => b.at - a.at);
  return {
    changes: changes.slice(0, CHANGES_SHOWN),
    changesTotal: changes.length,
    checksTotal: list.reduce((n, r) => n + r.history.length, 0),
    notCounted: all.filter((r) => r.otherMachine || r.unclear).map(({ id, host, otherMachine, unclear }) => ({ id, host, otherMachine, unclear })),
  };
}
