import { Fragment } from "react";
import { utc } from "@/lib/format";
import type { BoardRow } from "@/lib/server/board";

/** One sentence per signing key that was seen at more than one listed address, with the time of each check. Counted, not typed in. */
export function SharedKeys({ rows }: { rows: BoardRow[] }) {
  const done = new Set<string>();
  const groups = rows.flatMap((r) => {
    if (!r.check || !r.sameKey.length || done.has(r.id)) return [];
    const all = [{ id: r.id, host: r.host, at: r.check.at }, ...r.sameKey];
    all.forEach((x) => done.add(x.id));
    return [all];
  });
  return groups.map((g) => (
    <p key={g[0].id} className="mt-4 text-[14px]" data-testid="shared-key">
      The same signing key was seen at {g.length} addresses in their last checks:{" "}
      {g.map((x, i) => <Fragment key={x.id}>{i ? (i === g.length - 1 ? " and " : ", ") : ""}<span className="[overflow-wrap:anywhere]">{x.host}</span> ({utc(x.at)})</Fragment>)}.
    </p>
  ));
}
