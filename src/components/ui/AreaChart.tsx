"use client";

import { useRef, useState } from "react";

export type Point = { x: number; y: number; label: string; value: string };

/** Monotone cubic path (Fritsch-Carlson), so the curve never passes above or below its points. */
function curve(p: { x: number; y: number }[]): string {
  if (p.length === 1) return `M${p[0].x} ${p[0].y}`;
  const n = p.length;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(p[i + 1].x - p[i].x || 1e-6);
    m.push((p[i + 1].y - p[i].y) / dx[i]);
  }
  const t = p.map((_, i) => (i === 0 ? m[0] : i === n - 1 ? m[n - 2] : m[i - 1] * m[i] <= 0 ? 0 : (2 * m[i - 1] * m[i]) / (m[i - 1] + m[i])));
  let d = `M${p[0].x.toFixed(2)} ${p[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(p[i].x + h).toFixed(2)} ${(p[i].y + t[i] * h).toFixed(2)} ${(p[i + 1].x - h).toFixed(2)} ${(p[i + 1].y - t[i + 1] * h).toFixed(2)} ${p[i + 1].x.toFixed(2)} ${p[i + 1].y.toFixed(2)}`;
  }
  return d;
}

const W = 240;
const H = 76;
const TOP = 4;

/** Small area chart: highest value over the top rule, lowest under the base line, a dot on the newest point, values on hover. */
export function AreaChart({ points, hi, lo, name, empty }: { points: Point[]; hi: string; lo: string; name: string; empty?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  if (points.length < 2) {
    return (
      <div className="chart" data-empty="true">
        <div className="hi">&nbsp;</div>
        <svg viewBox={`0 0 ${W} 80`} preserveAspectRatio="none" aria-hidden="true">
          <line className="rule" x1="0" x2={W} y1={TOP} y2={TOP} />
          <line className="rule" x1="0" x2={W} y1={TOP + H} y2={TOP + H} />
        </svg>
        <div className="absolute inset-x-0 top-[38px] px-4 text-center">{empty ?? "Not enough readings for a line yet"}</div>
        <div>&nbsp;</div>
      </div>
    );
  }
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const px = points.map((p) => ({ x: ((p.x - x0) / (x1 - x0 || 1)) * W, y: y1 === y0 ? TOP + H / 2 : TOP + H - ((p.y - y0) / (y1 - y0)) * H }));
  const line = curve(px);
  const last = px[px.length - 1];
  const shown = at === null ? null : { p: points[at], c: px[at] };
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const x = ((clientX - r.left) / r.width) * W;
    let best = 0;
    px.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(px[best].x - x)) best = i;
    });
    setAt(best);
  };
  return (
    <div className="chart" ref={box} role="img" aria-label={`${name}: lowest ${lo}, highest ${hi}, newest ${points[points.length - 1].value}`} onPointerMove={(e) => move(e.clientX)} onPointerLeave={() => setAt(null)}>
      <div className="hi">{hi}</div>
      <svg viewBox={`0 0 ${W} 80`} preserveAspectRatio="none" aria-hidden="true">
        <line className="rule" x1="0" x2={W} y1={TOP} y2={TOP} />
        <path className="area" d={`${line}L${W} ${TOP + H}L0 ${TOP + H}Z`} />
        <path className="line" pathLength={1} d={line} />
        <line className="rule" x1="0" x2={W} y1={TOP + H} y2={TOP + H} />
      </svg>
      <span className="dot" style={{ left: `${((shown?.c.x ?? last.x) / W) * 100}%`, top: 14 + (shown?.c.y ?? last.y) }} />
      {shown ? (
        <>
          <span className="guide" style={{ left: `${(shown.c.x / W) * 100}%` }} />
          <span className="tip" style={{ left: `${Math.min(80, Math.max(20, (shown.c.x / W) * 100))}%` }}>
            {shown.p.value}
            <span>{shown.p.label}</span>
          </span>
        </>
      ) : null}
      <div>{lo}</div>
    </div>
  );
}

export function Kpi({ label, note, value, unit, tail, children }: { label: string; note?: string; value: string; unit?: string; tail?: string; children?: React.ReactNode }) {
  return (
    <div className="kpi min-w-0">
      <div>
        <p className="kpi-label">
          {label}
          {note ? <span className="text-muted"> · {note}</span> : null}
        </p>
        <p className="kpi-value">
          {value}
          {unit ? <small> {unit}</small> : null}
          {tail ? <em>{tail}</em> : null}
        </p>
      </div>
      {children}
    </div>
  );
}
