import Link from "next/link";
import { MARK_PATH } from "@/components/ui/Logo";
import { FIRST_SERVICE } from "@/config/services";

const Box = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <g className="box">
      <path d="M-11-22h22v22h-22z" fill="var(--brand)" />
      <path d="M-11-22h22v5h-22z" fill="var(--brand-deep)" />
      <circle cx="0" cy="-10" r="3" fill="#fff" />
      <path d="M-1.4-9h2.8l1 5h-4.8z" fill="#fff" />
    </g>
  </g>
);

export function LiveBanner() {
  return (
    <Link href={`/check?run=${FIRST_SERVICE.id}`} className="banner wide" data-testid="live-check" data-reveal>
      <svg className="art" viewBox="0 0 440 122" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
        <g className="sun">
          <circle cx="312" cy="34" r="18" fill="var(--missing)" />
          <path d="M304 34l6 6 11-12" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <path d="M0 122C90 118 150 74 230 56s130-14 210-4v70z" fill="var(--hill1)" />
        <path d="M30 122c100-6 170-34 250-44s120-4 160 0v44z" fill="var(--hill2)" />
        <path d="M90 122c120-4 190-24 260-26s70 2 90 4v22z" fill="var(--hill3)" />
        <path d="M150 122c100 0 200-14 290-10v10z" fill="var(--hill4)" />
        <Box x={196} y={117} s={0.8} />
        <Box x={266} y={110} />
        <Box x={334} y={107} s={0.9} />
        <Box x={398} y={104} s={1.05} />
      </svg>
      <span className="relative block max-w-[430px]">
        <h2>Check a live enclave</h2>
        <span className="mt-1 block text-[15px] leading-[22px] text-muted">
          Reads <b className="font-medium text-ink">{FIRST_SERVICE.host}</b> and verifies its Intel report in <b className="font-medium text-ink">your browser</b>. One click, no wallet. Not affiliated.
        </span>
      </span>
    </Link>
  );
}

export function CardBanner() {
  return (
    <Link href="/checklist" className="banner blue" data-reveal style={{ "--d": "80ms" } as React.CSSProperties}>
      <h2>What a card means</h2>
      <p className="mt-2 max-w-[200px] text-[15px] font-medium leading-[22px]">Nine items, four words, no score and no verdict.</p>
      <span className="rule" aria-hidden="true" />
      <svg className="paper" viewBox="0 0 118 130" aria-hidden="true">
        <path d="M6 0h84l22 22v108H6z" fill="#f4f6fc" />
        <path d="M90 0l22 22H90z" fill="#c4cee8" />
        {[22, 38, 54, 70].map((y, i) => (
          <g key={y}>
            <rect x="18" y={y - 4} width="9" height="9" rx="2" fill={i === 2 ? "#c98a00" : "#0a47c9"} />
            <rect x="34" y={y - 2} width={[44, 58, 50, 62][i]} height="5" rx="2.5" fill="#bcc6dd" />
          </g>
        ))}
        <path className="sign" pathLength={1} d="M18 98h20l5-11 7 18 6-13 4 6h12" fill="none" stroke="#0a47c9" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d={MARK_PATH} transform="translate(76 82) scale(.8)" fill="#0a47c9" />
      </svg>
    </Link>
  );
}
