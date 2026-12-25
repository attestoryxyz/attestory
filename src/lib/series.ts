import { itemIndex, stateAt } from "@/lib/evidence/checklist";

type Row = { id: string; history: { t: number; b: string; ms: number | null }[] };
export type Step = { t: number; verified: number; median: number };

/** Replays the check history of all services in time order. Starts once every service has been read at least once. */
export function steps(rows: Row[]): Step[] {
  const all = rows.flatMap((r) => r.history.map((h) => ({ ...h, id: r.id }))).sort((a, b) => a.t - b.t);
  const now = new Map<string, { ok: boolean; ms: number | null }>();
  const out: Step[] = [];
  for (const h of all) {
    now.set(h.id, { ok: stateAt(BigInt(h.b), itemIndex("intel-signature")) === "found", ms: h.ms });
    if (now.size < rows.length) continue;
    const ms = [...now.values()].map((v) => v.ms).filter((v): v is number => v !== null).sort((a, b) => a - b);
    const step = { t: h.t, verified: [...now.values()].filter((v) => v.ok).length, median: ms.length ? ms[Math.floor(ms.length / 2)] : 0 };
    // One point per minute: a refresh reads the services one after another.
    if (out.length && step.t - out[out.length - 1].t < 60) out[out.length - 1] = step;
    else out.push(step);
  }
  return out;
}
