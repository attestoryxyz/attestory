import "server-only";
import { rows, sameKey, historyOf, changesIn, FRESH_SEC, type Change, type HistoryPoint } from "@/lib/server/snapshot";
import type { ListSays } from "@/lib/evidence/platform";
import type { ReportKind } from "@/lib/evidence/parse";

/** Processor family in the report of the first listed service, read on 24 Dec 2026. */
export const HOME_FMSPC = "70A06D070000";

export type BoardRow = {
  id: string;
  host: string;
  about: string;
  /** null until the server has checked this service once. */
  check: { at: number; bits: string; kind: ReportKind; ms: number | null; standard: ListSays | null; newest: ListSays | null; signature: string } | null;
  /** Other listed services whose last report held the same signing key, with the time of that check. */
  sameKey: { id: string; host: string; at: number }[];
  refreshing: boolean;
  history: HistoryPoint[];
};
export type Board = { freshSec: number; rows: BoardRow[]; changes: Change[] };

export async function board(): Promise<Board> {
  const list = await rows();
  const out = await Promise.all(
    list.map(async ({ service: s, row, refreshing }) => ({
      id: s.id,
      host: s.host,
      about: s.about,
      check: row ? { at: row.at, bits: row.bits, kind: row.kind, ms: row.ms, standard: row.result.intel?.standard ?? null, newest: row.result.intel?.newest ?? null, signature: row.result.items["intel-signature"].state } : null,
      sameKey: sameKey(list.map((x) => x.row), s.id),
      refreshing,
      history: await historyOf(s.id),
    })),
  );
  return {
    freshSec: FRESH_SEC,
    rows: out.map((r) => ({ ...r, history: r.history.slice(-48) })),
    changes: out.flatMap((r) => changesIn(r.id, r.host, r.history)).sort((a, b) => b.at - a.at).slice(0, 12),
  };
}
