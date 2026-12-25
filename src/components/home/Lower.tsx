"use client";

import Link from "next/link";
import { CaPill } from "@/components/site/CaPill";
import { ArrowRight } from "@/components/site/Icons";
import { ASSETS } from "@/config/assets";
import { BRAND } from "@/config/brand";
import type { Board } from "@/lib/server/board";

const thumb = (k: number) => (
  <svg width="80" height="45" viewBox="0 0 80 45" className="flex-none rounded" aria-hidden="true">
    <rect width="80" height="45" fill={k === 1 ? "#0a47c9" : "#0b1430"} />
    {k === 0 ? <><path d="M12 10v25M12 10h14M12 22h22M12 35h30" stroke="#5b8cff" strokeWidth="2" fill="none" /><circle cx="30" cy="10" r="4" fill="#fff" /><circle cx="38" cy="22" r="4" fill="#5b8cff" /><circle cx="46" cy="35" r="4" fill="#5b8cff" /><path d="M57 22l5 5 9-10" stroke="#fff" strokeWidth="2.6" fill="none" /></> : null}
    {k === 1 ? <><path d="M8 30c8-16 16-16 24 0s16 16 24 0" stroke="#fff" strokeWidth="2.4" fill="none" /><rect x="58" y="12" width="14" height="21" rx="2" fill="#fff" /><path d="M61 18h8M61 23h8M61 28h5" stroke="#0a47c9" strokeWidth="1.6" /></> : null}
    {k === 2 ? <><rect x="10" y="10" width="25" height="25" rx="4" fill="none" stroke="#5b8cff" strokeWidth="2.4" /><path d="M17 23h11" stroke="#fff" strokeWidth="2.4" /><rect x="45" y="10" width="25" height="25" rx="4" fill="none" stroke="#e7a913" strokeWidth="2.4" /><path d="M52 20h11M52 26h11" stroke="#fff" strokeWidth="2.4" /></> : null}
  </svg>
);

const READ = [
  { href: "/checklist#intel-signature", title: "How a report is traced back to Intel", sub: "Quote, quoting enclave, certificates, revocation lists" },
  { href: "/checklist#fresh-nonce", title: "Why a random number goes along with every check", sub: "An old report shown again would not contain it" },
  { href: "/checklist#measurements", title: "Fingerprints are only useful next to a promise", sub: "What a service has to publish so they can be compared" },
];
const SOURCES = [
  { name: "Service report addresses", what: "The report itself", href: "/services" },
  { name: "Intel provisioning service", what: "Certificates, patch lists", href: "/evidence#sources" },
  { name: "Service declarations", what: "/.well-known", href: "/declare" },
  { name: "GitHub public API", what: "Repository, licence", href: "/evidence#sources" },
  { name: "Robinhood Chain", what: "Declarations, reports", href: "/evidence#contract" },
];

export function LowerLeft({ board }: { board: Board | null }) {
  const n = board?.changesTotal ?? 0;
  const unclear = board?.notCounted.reduce((sum, r) => sum + r.unclear, 0) ?? 0;
  const since = board?.rows.map((r) => r.history[0]?.t).filter((x): x is number => Boolean(x));
  return (
    <>
      <section className="card" data-reveal>
        <div className="card-head">
          <h2 className="card-title">How it works</h2>
          <Link className="card-link" href="/checklist">The checklist</Link>
        </div>
        <ul className="mt-3 grid gap-3">
          {READ.map((r, i) => (
            <li key={r.href}>
              <Link href={r.href} className="group flex items-center gap-3">
                {ASSETS.thumbs[i] ? <img src={ASSETS.thumbs[i]} alt="" width={80} height={45} className="h-[45px] w-20 flex-none rounded object-cover" /> : thumb(i)}
                <span>
                  <span className="block font-medium leading-[19px] group-hover:underline group-hover:underline-offset-3">{r.title}</span>
                  <span className="block text-[13px] text-muted">{r.sub}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="card" data-reveal>
        <h2 className="card-title">Where the evidence comes from</h2>
        <table className="tbl !mt-3">
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.name}>
                <td><Link href={s.href}>{s.name}</Link></td>
                <td className="text-[13px] !font-normal">{s.what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <Link href="/evidence#changes" className="card group relative block overflow-hidden" data-reveal>
        <h2 className="card-title">Changes seen</h2>
        <p className="prose-p mt-1 max-w-[330px] pr-[84px] sm:pr-0" data-testid="changes">
          {!board ? "Reading the check history." : n ? `${n} ${n === 1 ? "difference" : "differences"} in ${board.checksTotal.toLocaleString("en-US")} checks. Another machine with the same application is not counted.` : since?.length ? "No difference between checks so far." : "No history yet. It starts with the first check."}
          {unclear ? ` ${unclear} more ${unclear === 1 ? "is" : "are"} unclear: only RTMR3 differed, without an application hash to compare.` : ""}
        </p>
        <svg className="absolute -bottom-3 right-4 w-[92px] rotate-6 transition-transform duration-300 group-hover:-translate-y-2 group-hover:rotate-3" viewBox="0 0 92 84" aria-hidden="true">
          <rect width="92" height="84" rx="4" fill="var(--none-soft)" />
          {[16, 32, 48, 64].map((y, i) => (
            <g key={y}>
              <rect y={y - 6} width="92" height="13" fill={i === 1 ? "var(--missing-soft)" : i === 2 ? "var(--brand-soft)" : "transparent"} />
              <rect x="16" y={y - 2} width={[50, 62, 56, 40][i]} height="4" rx="2" fill={i === 1 ? "var(--missing)" : i === 2 ? "var(--brand-ink)" : "var(--none)"} />
            </g>
          ))}
        </svg>
      </Link>
    </>
  );
}

export function DarkBlock() {
  return (
    <section className="grid gap-8 bg-[var(--dark-block)] px-4 py-5 text-white lg:grid-cols-[minmax(0,1fr)_372px] lg:gap-0 lg:rounded-xl lg:px-6" data-reveal>
      <div className="flex flex-col items-start lg:pr-8">
        <h2 className="text-[20px] font-semibold">Do you run a service?</h2>
        <p className="mt-2 max-w-[640px] text-[15px] text-[#b4bac8]">Publish one small file on your own domain with your report address and fingerprints. Every check then has something to compare with, and your wallet can answer reports.</p>
        <Link href="/declare" className="btn btn-ondark mt-5 lg:mt-auto">
          Write a declaration <ArrowRight size={13} />
        </Link>
      </div>
      <div className="flex flex-col items-start border-[#4a4e5b] lg:border-l lg:pl-8" style={{ "--ca-line": "#5a5f6e" } as React.CSSProperties}>
        <h2 className="text-[20px] font-semibold">{BRAND.symbol}</h2>
        <p className="mb-5 mt-2 text-[15px] text-[#b4bac8]">Checking never needs the token. Its address will appear here first.</p>
        <div className="mt-auto w-full">
          <CaPill />
        </div>
      </div>
    </section>
  );
}
