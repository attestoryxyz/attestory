"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Ago } from "@/components/ui/Ago";
import { RegistryPanel } from "@/components/registry/RegistryPanel";
import { explorerTx } from "@/config/brand";
import { EVIDENCE_TXS, NOT_DEPLOYED, registryLive } from "@/config/contracts";
import { isDomain } from "@/lib/evidence/declaration";
import type { Board } from "@/lib/server/board";
import type { LogEntry } from "@/lib/server/log";
import { rpcCall } from "@/lib/client";
import { utc } from "@/lib/format";
import { useJson } from "@/lib/useJson";

export function ServerLog() {
  const { data, error } = useJson<{ since: number | null; entries: LogEntry[] }>("/api/log", 20_000);
  if (!data) return <p className="prose-p mt-3">{error ?? "Reading the log."}</p>;
  return (
    <>
      <p className="prose-p mt-1">{data.since ? `Kept since the server started, ${utc(data.since)}.` : "The newest reads, kept across restarts."} It holds reads of services, Intel and GitHub, not of the chain. Addresses that visitors paste are never written to this log, and nothing says who asked.</p>
      {data.entries.length === 0 ? <p className="prose-p mt-3">No outside reads yet.</p> : null}
      <ul className="mt-3 max-h-[520px] overflow-y-auto" tabIndex={0} aria-label="Server reads" data-testid="log">
        {data.entries.map((e, i) => (
          <li key={i} className="grid gap-x-4 gap-y-1 border-t border-line py-2 text-[14px] md:grid-cols-[96px_minmax(0,1fr)_170px]">
            <span className="text-muted"><Ago at={e.at} /></span>
            <span className="min-w-0"><b className="font-medium">{e.host}</b>{e.note ? <span className="text-muted break-words"> · {e.note}</span> : null}{e.sha256 ? <span className="mono block text-muted">{e.sha256}</span> : null}</span>
            <span className="md:text-right">{e.status === null ? "no answer" : `HTTP ${e.status}`} · {e.bytes.toLocaleString("en-US")} B · {(e.ms / 1000).toFixed(1)} s</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Changes() {
  const { data, error } = useJson<Board>("/api/services", 60_000);
  if (!data) return <p className="prose-p mt-3">{error ?? "Reading the history."}</p>;
  const machines = data.notCounted.filter((r) => r.otherMachine);
  const unclear = data.notCounted.filter((r) => r.unclear);
  return (
    <>
      <p className="prose-p mt-1" data-testid="changes-total">{data.changesTotal} {data.changesTotal === 1 ? "difference" : "differences"} between one check and the next, in {data.checksTotal.toLocaleString("en-US")} checks{data.changesTotal > data.changes.length ? `. The latest ${data.changes.length} are listed` : ""}. A difference is a fact, not a fault.</p>
      {machines.length ? <p className="prose-p mt-2" data-testid="other-machine">Not counted: another machine answered, or the same one after a restart, with the same application hash. Seen at {machines.map((r) => `${r.host} (${r.otherMachine})`).join(", ")}.</p> : null}
      {unclear.length ? <p className="prose-p mt-2" data-testid="unclear">Not counted either: only RTMR3 differed, and there is no application hash for one of the two checks, so it is unknown whether the code changed or another machine answered. The hash is kept since 25 Dec 2026, for reports with an event log. Seen at {unclear.map((r) => `${r.host} (${r.unclear})`).join(", ")}.</p> : null}
      <ul className="mt-2">
        {data.changes.map((c, i) => (
          <li key={i} className="flex flex-wrap justify-between gap-2 border-t border-line py-2 text-[14px]"><span><Link className="link" href={`/service/${c.id}`}>{c.host}</Link> · {c.what}</span><span className="text-muted">{utc(c.at)}</span></li>
        ))}
      </ul>
    </>
  );
}

export function EvidenceTxs() {
  const [gas, setGas] = useState<Record<string, string>>({});
  useEffect(() => {
    EVIDENCE_TXS.forEach((t) =>
      rpcCall<{ gasUsed: string; status: string } | null>("eth_getTransactionReceipt", [t.hash])
        .then((r) => r && setGas((g) => ({ ...g, [t.hash]: r.status === "0x1" ? `${Number(BigInt(r.gasUsed)).toLocaleString("en-US")} gas` : "reverted" })))
        .catch(() => undefined),
    );
  }, []);
  if (!registryLive()) return <p className="prose-p mt-1">{NOT_DEPLOYED} No transaction is listed until one exists.</p>;
  if (EVIDENCE_TXS.length === 0) return <p className="prose-p mt-1">No team transaction is listed yet.</p>;
  return (
    <ul className="mt-2">
      {EVIDENCE_TXS.map((t) => (
        <li key={t.hash} className="border-t border-line py-2 text-[14px]"><span className="font-medium">{t.what}</span> · {gas[t.hash] ?? "reading the receipt"}<a className="link mono block" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">{t.hash}</a></li>
      ))}
    </ul>
  );
}

export function Lookup() {
  const [text, setText] = useState("");
  const [domain, setDomain] = useState<string | null>(null);
  if (!registryLive()) return <p className="prose-p mt-1">{NOT_DEPLOYED}</p>;
  const d = text.trim().toLowerCase();
  return (
    <>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (isDomain(d)) setDomain(d); }}>
        <input className="field !w-auto min-w-0 flex-1 basis-[240px]" aria-label="Domain" placeholder="service.example.org" value={text} onChange={(e) => setText(e.target.value)} data-testid="lookup" />
        <button type="submit" className="btn btn-brand" disabled={!isDomain(d)}>Look up</button>
      </form>
      {domain ? <div className="mt-5"><RegistryPanel key={domain} domain={domain} /></div> : null}
    </>
  );
}
