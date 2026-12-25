"use client";

import Link from "next/link";
import { AreaChart, Kpi } from "@/components/ui/AreaChart";
import type { IntelStats } from "@/lib/server/intel";
import { useJson } from "@/lib/useJson";

const Chip = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M5 5h10v10H5zM8 8h4v4H8zM7.5 2v3M12.5 2v3M7.5 15v3M12.5 15v3M2 7.5h3M2 12.5h3M15 7.5h3M15 12.5h3" />
  </svg>
);
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2");
const day = (s: string) => Date.parse(`${s}T00:00:00Z`);

export function IntelCard({ initial }: { initial: IntelStats | null }) {
  const { data, error } = useJson<IntelStats>("/api/intel", 600_000, initial);
  const ev = data?.events ?? [];
  const adv = data?.advisoriesByDate ?? [];
  const total = adv.reduce((a, b) => a + b.count, 0);
  return (
    <section className="card" data-reveal data-testid="card-intel" style={{ "--d": "80ms" } as React.CSSProperties}>
      <div className="card-head">
        <h2 className="card-title">
          <Chip /> Intel platform
        </h2>
        <Link className="card-link" href="/checklist#platform-status">
          What patch status means
        </Link>
      </div>
      <div className="kpis">
        <Kpi label="Newest patch round" value={data ? String(ev[ev.length - 1]?.number ?? 0) : "—"} tail={ev.length ? `latest ${ev[ev.length - 1].date}` : undefined}>
          <AreaChart name="Intel patch rounds over time" points={ev.map((e) => ({ x: day(e.date), y: e.number, label: e.date, value: `Round ${e.number}` }))} hi={ev.length ? `Round ${ev[ev.length - 1].number}` : ""} lo={ev.length ? `Round ${ev[0].number}, ${ev[0].date}` : ""} empty={error ? "Intel's list could not be read right now" : "Reading Intel's list"} />
        </Kpi>
        <Kpi label="Advisories" note="TDX module" value={data ? String(total) : "—"} tail={data ? `over ${adv.length} levels` : undefined}>
          <AreaChart name="Advisories by module level date" points={adv.map((e) => ({ x: day(e.date), y: e.count, label: e.date, value: `${e.count} advisories` }))} hi={adv.length ? String(Math.max(...adv.map((a) => a.count))) : ""} lo={adv.length ? String(Math.min(...adv.map((a) => a.count))) : ""} empty={error ? "Intel's list could not be read right now" : "Reading Intel's list"} />
        </Kpi>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>TDX module level</th>
            <th className="!text-left">Intel&apos;s word</th>
            <th className="hidden sm:table-cell lg:hidden xl:table-cell">Advisories</th>
            <th>Patch date</th>
          </tr>
        </thead>
        <tbody>
          {(data?.levels ?? []).slice(0, 5).map((l) => (
            <tr key={l.tdxModule}>
              <td>Version {l.tdxModule}</td>
              <td className="!text-left">
                <span className={`stage ${l.status === "UpToDate" ? "st-found" : "st-not_found"}`}>{words(l.status)}</span>
              </td>
              <td className="hidden sm:table-cell lg:hidden xl:table-cell">{l.advisories}</td>
              <td>{l.date}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[13px] text-muted">{data ? `Counted from Intel's signed list for processor family ${data.fmspc}, issued ${data.issued.slice(0, 10)}. This table is Intel's standard list, number ${data.standard}. Checks use that list and the newest one, number ${ev[ev.length - 1]?.number ?? "—"}.` : (error ?? "Reading Intel's signed list.")}</p>
    </section>
  );
}
