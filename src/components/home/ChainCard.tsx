"use client";

import Link from "next/link";
import { AreaChart, Kpi } from "@/components/ui/AreaChart";
import { CHAIN, explorerAddress, shortAddress } from "@/config/brand";
import { REGISTRY, registryLive } from "@/config/contracts";
import type { ChainStats, RegistryCounts } from "@/lib/server/chain";
import { useJson } from "@/lib/useJson";

type Data = { chain: ChainStats | { error: string }; registry: RegistryCounts | { error: string } };
const Link2 = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M10 2l7 4v8l-7 4-7-4V6zM3 6l7 4 7-4M10 10v8" />
  </svg>
);
const f = (n: number, d = 2) => (n >= 100 ? n.toFixed(0) : n.toFixed(d));

export function ChainCard({ initial }: { initial: Data | null }) {
  const { data } = useJson<Data>("/api/chain", 12_000, initial);
  const c = data && !("error" in data.chain) ? data.chain : null;
  const r = data?.registry ?? null;
  const counts = r && "deployed" in r && r.deployed ? r : null;
  const span = (list: number[], from: number, unit: string, d?: number) => list.map((y, i) => ({ x: from + i, y, label: `Block ${(from + i).toLocaleString("en-US")}`, value: `${f(y, d)} ${unit}` }));
  const lim = (list: number[], unit: string, d?: number) => ({ hi: list.length ? `${f(Math.max(...list), d)} ${unit}` : "", lo: list.length ? `${f(Math.min(...list), d)} ${unit}` : "" });
  const fee = c?.baseFeeGwei ?? [];
  const empty = data && !c ? "The chain could not be read right now" : "Reading the chain";
  const cell = (n: number | undefined) => (counts ? String(n) : registryLive() ? "—" : "0");
  return (
    <section className="card" data-reveal data-testid="card-chain">
      <div className="card-head">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="card-title">
            <Link2 /> Robinhood Chain
          </h2>
          <a className="inline-flex items-center gap-2 text-[13px] text-muted hover:text-brandink" href={CHAIN.explorer} target="_blank" rel="noreferrer">
            <span className="live" /> {c ? `Block ${c.head.toLocaleString("en-US")}` : "Blocks"}
          </a>
        </div>
        <Link className="card-link" href="/evidence#contract">
          Contract
        </Link>
      </div>
      <div className="kpis">
        <Kpi label="Base fee" note="100 blocks" value={fee.length ? f(fee[fee.length - 1], 3) : "—"} unit="gwei">
          <AreaChart name="Base fee" points={c ? span(fee, c.head - fee.length + 1, "gwei", 4) : []} {...lim(fee, "gwei", 4)} empty={empty} />
        </Kpi>
        <Kpi label="Transactions per block" note="20 blocks" value={c ? String(c.txs[c.txs.length - 1]) : "—"}>
          <AreaChart name="Transactions per block" points={c ? span(c.txs, c.firstBlock, "tx", 0) : []} {...lim(c?.txs ?? [], "tx", 0)} empty={empty} />
        </Kpi>
        <Kpi label="Gas used per block" value={c ? f(c.gasUsedM[c.gasUsedM.length - 1]) : "—"} unit="M">
          <AreaChart name="Gas used per block" points={c ? span(c.gasUsedM, c.firstBlock, "M gas") : []} {...lim(c?.gasUsedM ?? [], "M")} empty={empty} />
        </Kpi>
        <table className="tbl !mt-0">
          <thead>
            <tr>
              <th>Registry</th>
              <th>On chain</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Contract</td>
              <td>
                {registryLive() ? (
                  <a className="link" href={explorerAddress(REGISTRY)} target="_blank" rel="noreferrer">
                    {shortAddress(REGISTRY)}
                  </a>
                ) : (
                  <span className="soft">Not deployed yet</span>
                )}
              </td>
            </tr>
            <tr><td>Domains</td><td>{cell(counts?.subjects)}</td></tr>
            <tr><td>Reports</td><td>{cell(counts?.reports)}</td></tr>
            <tr><td>Checklists</td><td>{cell(counts?.checklists)}</td></tr>
            <tr><td>Fee</td><td>None</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
