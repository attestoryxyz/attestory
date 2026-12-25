"use client";

import Link from "next/link";
import { ServerIcon } from "@/components/site/Icons";
import { AreaChart, Kpi } from "@/components/ui/AreaChart";
import { Ago } from "@/components/ui/Ago";
import { Pie } from "@/components/ui/Evidence";
import { KindIcon } from "@/components/ui/ServiceIcon";
import { SERVICES } from "@/config/services";
import { fromBits } from "@/lib/evidence/checklist";
import { KIND_LABEL } from "@/lib/evidence/parse";
import { utc } from "@/lib/format";
import type { Board } from "@/lib/server/board";
import { steps } from "@/lib/series";

export const secs = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);

export function ServicesCard({ board }: { board: Board | null }) {
  const rows = board?.rows ?? [];
  const read = rows.filter((r) => r.check);
  const tdx = read.filter((r) => r.check!.kind === "tdx").length;
  const verified = read.filter((r) => r.check!.signature === "found").length;
  const times = read.map((r) => r.check!.ms).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const s = steps(rows);
  const first = s[0]?.t;
  const empty = "The line starts with the second round of checks";
  return (
    <section className="card" data-reveal data-testid="card-services">
      <div className="card-head">
        <h2 className="card-title">
          <ServerIcon size={20} /> Services
        </h2>
        <Link className="card-link" href="/services">
          All {SERVICES.length} services
        </Link>
      </div>
      <div className="kpis">
        <Kpi label="Signature found" value={read.length ? String(verified) : "—"} tail={read.length ? `of ${tdx} Intel TDX` : undefined}>
          <AreaChart name="Services whose signature was found" points={s.map((p) => ({ x: p.t, y: p.verified, label: utc(p.t), value: String(p.verified) }))} hi={s.length ? String(Math.max(...s.map((p) => p.verified))) : ""} lo={s.length ? String(Math.min(...s.map((p) => p.verified))) : ""} empty={empty} />
        </Kpi>
        <Kpi label="Answer time" note="median" value={times.length ? (times[Math.floor(times.length / 2)] / 1000).toFixed(1) : "—"} unit="s" tail={first ? `since ${utc(first).slice(0, 10)}` : undefined}>
          <AreaChart name="Median answer time" points={s.map((p) => ({ x: p.t, y: p.median, label: utc(p.t), value: secs(p.median) }))} hi={s.length ? secs(Math.max(...s.map((p) => p.median))) : ""} lo={s.length ? secs(Math.min(...s.map((p) => p.median))) : ""} empty={empty} />
        </Kpi>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>Service</th>
            <th className="!text-center">Evidence</th>
            <th className="hidden sm:table-cell">Report</th>
            <th>Checked</th>
          </tr>
        </thead>
        <tbody>
          {(rows.length ? rows : SERVICES.map((x) => ({ id: x.id, host: x.host, check: null }))).slice(0, 5).map((r) => (
            <tr key={r.id}>
              <td>
                <Link href={`/service/${r.id}`} className="cellname">
                  <KindIcon kind={r.check?.kind ?? null} /> {r.host}
                </Link>
              </td>
              <td className="mid">{r.check ? <Pie states={fromBits(BigInt(r.check.bits))} /> : <span className="soft">—</span>}</td>
              <td className="hidden sm:table-cell">{r.check ? KIND_LABEL[r.check.kind] : "—"}</td>
              <td className="soft">{r.check ? <Ago at={r.check.at} /> : "reading"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
