"use client";

import Link from "next/link";
import { Fragment } from "react";
import { Mark } from "@/components/ui/Logo";
import { SharedKeys } from "@/components/ui/SharedKeys";
import { KindIcon } from "@/components/ui/ServiceIcon";
import { SERVICES } from "@/config/services";
import { BRAND } from "@/config/brand";
import { CHECKLIST, fromBits, STATE_LABEL, type ItemState } from "@/lib/evidence/checklist";
import { KIND_LABEL, type ReportKind } from "@/lib/evidence/parse";
import type { Board } from "@/lib/server/board";

const W = 504;
const H = 470;
const TOP = { x: 252, y: 48, r: 35 };
const COLOR: Record<ItemState, string> = { found: "var(--found)", not_found: "var(--missing-ink)", mismatch: "var(--bad)", not_checked: "var(--ink2)" };
/** Six places on a ring under the root, the widest labels at the sides kept inside the frame. */
const SPOTS = [
  { x: 415, y: 118 },
  { x: 432, y: 238 },
  { x: 342, y: 366 },
  { x: 162, y: 366 },
  { x: 72, y: 238 },
  { x: 89, y: 118 },
];

const count = (states: ItemState[]) => ({ found: states.filter((s) => s === "found").length, looked: states.filter((s) => s !== "not_checked").length });

export function TrustCard({ board }: { board: Board | null }) {
  const rows = board?.rows ?? SERVICES.map((s) => ({ id: s.id, host: s.host, check: null }));
  const nodes = rows.slice(0, SPOTS.length).map((r, i) => {
    const state: ItemState = (r.check?.signature as ItemState) ?? "not_checked";
    return { ...r, ...SPOTS[i], state, kind: (r.check?.kind ?? null) as ReportKind | null, r: state === "found" ? 21 : 14 };
  });
  const read = rows.filter((r) => r.check);
  const tdx = read.filter((r) => r.check!.kind === "tdx").length;
  const verified = nodes.filter((n) => n.state === "found");
  const per = CHECKLIST.map((item) => ({ item, ...count(read.map((r) => fromBits(BigInt(r.check!.bits))[item.id])) }));
  const kinds = Object.entries(read.reduce<Record<string, number>>((a, r) => ({ ...a, [r.check!.kind]: (a[r.check!.kind] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  return (
    <section className="card h-full" data-reveal data-testid="card-trust" style={{ "--d": "80ms" } as React.CSSProperties}>
      <div className="card-head">
        <h2 className="card-title">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <circle cx="10" cy="4" r="2.2" /><circle cx="4" cy="15.5" r="2.2" /><circle cx="16" cy="15.5" r="2.2" /><path d="M9 6l-4 7.5M11 6l4 7.5M6.2 15.5h7.6" />
          </svg>
          Who signs what <span className="text-[14px] font-normal text-muted">Last check</span>
        </h2>
        <Link className="card-link" href="/checklist#intel-signature">
          Signature chain
        </Link>
      </div>
      <div className="mt-[18px] grid grid-cols-3 gap-3">
        {[["Services read", read.length ? String(read.length) : "—"], ["Traced to Intel", read.length ? `${verified.length} of ${tdx}` : "—"], ["Items per card", String(CHECKLIST.length)]].map(([l, v]) => (
          <div key={l} className="min-w-0 last:justify-self-end">
            <p className="kpi-label">{l}</p>
            <p className="kpi-value !mt-0 whitespace-nowrap max-sm:!text-[26px]">{v}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[205px_1fr]">
        <div>
          <p className="kpi-label">Trust starts at</p>
          <p className="mt-1 text-[15px] font-medium">Intel SGX Root CA</p>
          <p className="text-[13px] text-muted">pinned in the page</p>
        </div>
        <div>
          <p className="kpi-label">Verified in</p>
          <p className="mt-1 text-[15px] font-medium">Your browser</p>
          <p className="text-[13px] text-muted">the board repeats it on the server</p>
        </div>
      </div>

      <div className="graph" role="img" aria-label={`The reports of ${verified.length} listed services trace back to Intel's root certificate: ${verified.map((v) => v.host).join(", ") || "none read yet"}`}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {nodes.map((a, i) => nodes.slice(i + 1).map((b) => <line key={a.id + b.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--line)" strokeWidth="1" opacity=".35" />))}
          {nodes.map((n) => <line key={n.id} x1={TOP.x} y1={TOP.y} x2={n.x} y2={n.y} stroke={n.state === "found" ? "var(--brand-ink)" : "var(--line)"} strokeWidth={n.state === "found" ? 2.4 : 1} strokeLinecap="round" className={n.state === "found" ? "dash" : undefined} />)}
          {verified.flatMap((n, k) =>
            [0, 1, 2, 3].map((j) => (
              <circle key={`${n.id}${j}`} r="2.2" fill="var(--brand-ink)" className="particle" style={{ offsetPath: `path("M${TOP.x} ${TOP.y}L${n.x} ${n.y}")`, animationDuration: `${3.2 + k * 0.4}s`, animationDelay: `${-j * 0.9 - k * 0.3}s` }} />
            )),
          )}
          <circle cx={TOP.x} cy={TOP.y} r={TOP.r} fill="var(--brand-soft)" stroke="var(--brand-ink)" strokeWidth="1.5" />
          {nodes.map((n) => <circle key={n.id} className="gdisc" cx={n.x} cy={n.y} r={n.r} fill={n.state === "found" ? "var(--brand-soft)" : "var(--none-soft)"} stroke={n.state === "found" ? "var(--brand-ink)" : "var(--none)"} strokeWidth="1.5" />)}
        </svg>
        <span className="pointer-events-none absolute left-1/2 top-[55%] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 text-[22px] font-extrabold tracking-tight text-[var(--none)] opacity-40 sm:text-[26px]" aria-hidden="true">
          <Mark size={34} /> {BRAND.name}
        </span>
        <span className="gnode" style={{ left: "50%", top: `${((TOP.y - 9) / H) * 100}%` }}>
          <b className="text-[15px]">Intel</b>
        </span>
        {nodes.map((n) => (
          <Link key={n.id} href={`/service/${n.id}`} className="gnode hover:underline" style={{ left: `${(n.x / W) * 100}%`, top: `${((n.y + n.r + 3) / H) * 100}%`, width: "28%" }}>
            <span>{n.host.split(".").map((part, k) => <Fragment key={k}>{k ? <>.<wbr /></> : null}{part}</Fragment>)}</span>
            <small style={{ color: COLOR[n.state] }}>{n.state === "found" ? "Signature found" : STATE_LABEL[n.state]}</small>
          </Link>
        ))}
        {nodes.map((n) => (
          <span key={n.id} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(n.x / W) * 100}%`, top: `${(n.y / H) * 100}%` }}>
            <KindIcon kind={n.kind} size={n.state === "found" ? 20 : 15} />
          </span>
        ))}
      </div>

      <SharedKeys rows={board?.rows ?? []} />

      <table className="tbl">
        <thead>
          <tr>
            <th>Checklist items</th>
            <th>Found, where checked</th>
          </tr>
        </thead>
        <tbody>
          {per.slice(0, 7).map(({ item, found, looked }) => (
            <tr key={item.id}>
              <td>
                <Link href={`/checklist#${item.id}`}>{item.title}</Link>
              </td>
              <td>{!read.length ? "—" : looked ? `${found} of ${looked}` : <span className="soft">Not checked</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="tbl">
        <thead>
          <tr>
            <th>Report formats</th>
            <th>Services</th>
          </tr>
        </thead>
        <tbody>
          {(kinds.length ? kinds : [["none", 0] as [string, number]]).map(([k, n]) => (
            <tr key={k}>
              <td>
                <span className="cellname">
                  <KindIcon kind={k as ReportKind} /> {kinds.length ? KIND_LABEL[k as ReportKind] : "Being read"}
                </span>
              </td>
              <td>{n || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
