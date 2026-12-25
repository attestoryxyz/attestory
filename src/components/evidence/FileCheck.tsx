"use client";

import { useState } from "react";
import { keccak256 } from "viem";
import { InfoIcon } from "@/components/site/Icons";
import { StateBadge } from "@/components/ui/Evidence";
import { useWallet } from "@/components/wallet/WalletProvider";
import { isTeam, registryLive } from "@/config/contracts";
import { browserIo } from "@/lib/browserIo";
import { CHECKLIST, STATE_LABEL, type ItemState } from "@/lib/evidence/checklist";
import type { Outcome, Recheck } from "@/lib/evidence/recheck";
import { isDomain } from "@/lib/evidence/declaration";
import { utc } from "@/lib/format";
import { reportWith } from "@/lib/registry";

type ChainLine = { state: ItemState; note: string };

const OUTCOME: Record<Outcome, string> = {
  same: "Worked out again: same result",
  differs: "Does not follow from the report",
  moved: "Intel's lists differ from then",
  open: "Could not be worked out now",
  statement: "Only the file's word",
};
const VERDICT = {
  altered: { title: "Altered: do not rely on this file", cls: "err" },
  unverified: { title: "Unverified: this file proves nothing by itself", cls: "warn" },
  holds: { title: "The report inside verifies, and the results that follow from it are the same", cls: "" },
} as const;

/**
 * Loads an evidence file and works out again everything that follows from the raw report inside. States written in the file are
 * never shown as results of this page.
 */
export function FileCheck() {
  const { address } = useWallet();
  const [hash, setHash] = useState<string | null>(null);
  const [result, setResult] = useState<{ r: Recheck; chain: ChainLine[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setResult(null);
    setError(null);
    setHash(null);
    try {
      if (file.size > 2_000_000) throw new Error("That file is too large to be an evidence file.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const h = keccak256(bytes);
      setHash(h);
      let json: unknown;
      try {
        json = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        throw new Error("That is not an evidence file. Its hash is shown above, so it can still be compared with an answer's hash.");
      }
      const { fileBits, recheck } = await import("@/lib/evidence/recheck");
      const r = await recheck(json, browserIo().intelLists, Date.now());
      setResult({ r, chain: await onChain(r.host, h, fileBits(json), address) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file could not be read.");
    }
    setBusy(false);
  }

  const v = result ? VERDICT[result.r.verdict] : null;
  return (
    <div>
      <label className="btn btn-line cursor-pointer" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void load(e.dataTransfer.files[0]); }}>
        {busy ? "Checking the file" : "Choose or drop an evidence file"}
        <input type="file" className="sr-only" accept=".json,.txt,application/json,text/plain" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} data-testid="file-input" />
      </label>
      <p className="hint">The file stays in your browser.</p>
      {hash ? <><p className="mt-3 text-[13px] text-muted">keccak256</p><p className="mono" data-testid="file-hash">{hash}</p></> : null}
      {error ? <p role="alert" className="notice warn mt-3">{error}</p> : null}
      {result && v ? (
        <div data-testid="file-result" data-verdict={result.r.verdict}>
          <div role={result.r.verdict === "holds" ? "status" : "alert"} className={`notice ${v.cls} mt-4`}>
            <InfoIcon size={16} />
            <div className="min-w-0">
              <p className="font-medium">{v.title}</p>
              {result.r.problems.length ? <ul className="mt-2 grid gap-1">{result.r.problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
              <p className="mt-2">The file says this report came from <b className="font-medium [overflow-wrap:anywhere]">{result.r.host}</b> on {utc(Math.floor(Date.parse(result.r.checkedAt) / 1000))}. The report itself names no host, so that is only the word of whoever made the file. To see for yourself, check the address again.</p>
            </div>
          </div>
          <h3 className="mt-5 text-[16px]">The nine items</h3>
          <ul className="steps mt-2" data-testid="file-lines">
            {result.r.lines.map((l) => (
              <li key={l.id} className="flex-wrap py-2" data-outcome={l.outcome} data-item={l.id}>
                <span className="min-w-0 flex-1 basis-[220px]">{CHECKLIST.find((c) => c.id === l.id)!.title}<span className="block text-[14px] font-normal text-muted [overflow-wrap:anywhere]">{l.note}</span></span>
                <span className="text-[13px] font-normal max-sm:basis-full sm:text-right">
                  {l.now ? <StateBadge state={l.now} /> : <span className="text-muted">File says: {STATE_LABEL[l.file].toLowerCase()}</span>}
                  <span className="mt-1 block text-muted">{OUTCOME[l.outcome]}{l.now && l.now !== l.file ? `. File says: ${STATE_LABEL[l.file].toLowerCase()}` : ""}</span>
                </span>
              </li>
            ))}
          </ul>
          <h3 className="mt-5 text-[16px]">In the registry</h3>
          <ul className="steps mt-2" data-testid="file-chain">
            {result.chain.map((l) => (
              <li key={l.note} className="flex-wrap py-2"><span className="min-w-0 flex-1 basis-[220px] text-[14px] font-normal text-muted [overflow-wrap:anywhere]">{l.note}</span><StateBadge state={l.state} /></li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** What the registry knows about this hash. Anyone can file any hash, so the note always says who did. */
async function onChain(host: string, hash: string, bits: bigint, me: string | null): Promise<ChainLine[]> {
  if (!registryLive()) return [{ state: "not_checked", note: "The registry is not deployed yet, so the hash was compared with nothing." }];
  if (!isDomain(host)) return [{ state: "not_checked", note: "The host in the file is not a domain name the registry accepts." }];
  try {
    const { hit, looked, total } = await reportWith(host, hash, me ? [me] : []);
    if (!hit) return [looked < total ? { state: "not_checked", note: `The hash is not among the team's reports or the newest ${looked} of ${total} reports about ${host}. The older ones were not looked at.` } : { state: "not_found", note: `None of the ${total} reports about ${host} carries this hash.` }];
    const by = isTeam(hit.reporter) ? `the team's address ${hit.reporter}` : `${hit.reporter}, which is not a team address. Anyone can file any hash, so this supports nothing by itself`;
    const same = hit.resultBits === bits;
    return [
      { state: "found", note: `Report ${hit.id} about ${host} carries this hash. It was filed by ${by}.` },
      { state: same ? "found" : "mismatch", note: same ? "The nine results in the file are the ones stored with that report. The chain repeats what the reporter wrote; it did not check it." : "The nine results in the file differ from the ones stored with that report." },
    ];
  } catch {
    return [{ state: "not_checked", note: "The registry could not be read." }];
  }
}
