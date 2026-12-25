"use client";

import { useMemo, useState } from "react";
import { keccak256, toBytes } from "viem";
import { Pie, StateBadge } from "@/components/ui/Evidence";
import { RegistryPanel } from "@/components/registry/RegistryPanel";
import { useWrite, WriteButton, WriteStatus } from "@/components/registry/useWrite";
import { useWallet } from "@/components/wallet/WalletProvider";
import { registryLive } from "@/config/contracts";
import { NOT_A_VERDICT } from "@/lib/copy";
import { CHECKLIST, CHECKLIST_VERSION } from "@/lib/evidence/checklist";
import { isDomain } from "@/lib/evidence/declaration";
import { KIND_LABEL } from "@/lib/evidence/parse";
import { bitsOf, evidenceText, statesOf, type CheckResult } from "@/lib/evidence/run";
import { utc } from "@/lib/format";
import type { ListSays } from "@/lib/evidence/platform";
import { listWord } from "./listWord";
import { latestBy } from "@/lib/registry";

const Stat = ({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) => (
  <div className="min-w-0">
    <p className="kpi-label">{label}</p>
    <p className="mt-1 text-[17px] font-medium leading-[22px] break-words">{children}</p>
    {sub ? <p className="mt-1 text-[13px] text-muted break-words">{sub}</p> : null}
  </div>
);

const listSub = (s: ListSays | null | undefined) => (s ? `number ${s.number}${s.eventDate ? `, event of ${s.eventDate}` : ""}${s.advisories.length ? `, ${s.advisories.length} ${s.advisories.length === 1 ? "advisory" : "advisories"} named` : ""}` : undefined);

export function Summary({ r, by }: { r: CheckResult; by: "browser" | "server" }) {
  const at = Math.floor(Date.parse(r.checkedAt) / 1000);
  return (
    <section id="summary" className="card scroll-mt-20" data-testid="summary">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid content-start gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
          <Stat label="Report format" sub={r.kind === "none" ? "at the address that was read" : undefined}>{KIND_LABEL[r.kind]}</Stat>
          <Stat label="Checked" sub="valid for this moment only">{utc(at)}</Stat>
          <Stat label="Verified by" sub={r.via === "server" && by === "browser" ? "the report was fetched by our server" : undefined}>{by === "browser" ? "This browser" : "ATTESTORY server"}</Stat>
          <Stat label="Intel's standard list" sub={listSub(r.intel?.standard)}>{listWord(r.intel?.standard)}</Stat>
          <Stat label="Intel's newest list" sub={listSub(r.intel?.newest)}>{listWord(r.intel?.newest)}</Stat>
          <Stat label="Answer" sub={r.answer ? `${r.answer.bytes.toLocaleString("en-US")} bytes` : undefined}>{r.answer ? `HTTP ${r.answer.status}, ${(r.answer.ms / 1000).toFixed(1)} s` : "No answer"}</Stat>
          <Stat label="Processor family">{r.intel?.fmspc ?? "Not checked"}</Stat>
          <p className="text-[14px] text-muted sm:col-span-2 xl:col-span-3">{NOT_A_VERDICT}</p>
        </div>
        <div className="grid place-items-center border-line py-10 lg:border-l">
          <Pie states={statesOf(r)} size={132} labels />
        </div>
      </div>
    </section>
  );
}

export function Items({ r }: { r: CheckResult }) {
  return (
    <>
      {CHECKLIST.map((item, i) => {
        const x = r.items[item.id];
        return (
          <section key={item.id} id={`item-${item.id}`} className="card scroll-mt-20" data-testid={`item-${item.id}`} data-state={x.state}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="num">{i + 1}</span>
              <h2 className="min-w-0 flex-1 text-[20px] sm:text-[22px]">{item.title}</h2>
              <StateBadge state={x.state} />
            </div>
            <p className="mt-3 text-[16px] font-medium">{x.note}</p>
            {x.facts?.length ? (
              <dl className="facts mt-3">
                {x.facts.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd className={/^[0-9a-f]{40,}$|^0x|^https:/.test(v) ? "mono" : ""}>{v}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <p className="mt-3 text-[14px] text-muted"><b className="font-medium text-ink">What this cannot show.</b> {item.limits}</p>
          </section>
        );
      })}
    </>
  );
}

function FileReport({ r, hash, onDone }: { r: CheckResult; hash: `0x${string}`; onDone: () => void }) {
  const { address } = useWallet();
  const w = useWrite(onDone);
  const [mine, setMine] = useState<{ key: string; report: number | null } | null>(null);
  const [replace, setReplace] = useState(true);
  const key = `${address}:${r.host}`;
  async function look() {
    const old = address ? await latestBy(r.host, address).catch(() => null) : null;
    setMine({ key, report: old });
    return old;
  }
  if (!isDomain(r.host)) return null;
  const old = mine?.key === key ? mine.report : null;
  const nothing = bitsOf(r) === 0n;
  return (
    <div className="mt-5 border-t border-line pt-5">
      <h3 className="text-[16px]">File this as a report</h3>
      <p className="prose-p mt-1">Your address, the nine results and the hash above are stored for {r.host}, for good. You pay the gas; there is no fee. It is your statement, so read the result first, and keep the evidence file: the chain holds only its hash.</p>
      {old ? (
        <label className="mt-3 flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" /> Point my earlier report {old} to this one
        </label>
      ) : null}
      <div className="mt-3">
        <WriteButton
          label={old || mine ? "File report" : "Prepare report"}
          busy={w.busy}
          disabled={nothing}
          onClick={async () => {
            if (mine?.key !== key && (await look())) return;
            await w.write("reportDomain", [r.host, CHECKLIST_VERSION, bitsOf(r), hash, BigInt(old && replace ? old : 0)]);
          }}
          testid="report-submit"
        />
      </div>
      <WriteStatus w={w} done="Report stored." />
    </div>
  );
}

export function EvidenceFile({ r }: { r: CheckResult }) {
  const text = useMemo(() => evidenceText(r), [r]);
  const hash = useMemo(() => keccak256(toBytes(text)), [text]);
  const [round, setRound] = useState(0);
  return (
    <section id="file" className="card scroll-mt-20">
      <h2 className="text-[20px]">Evidence file</h2>
      <p className="prose-p mt-1">What this check concluded, with the raw report. On the Evidence page anyone can load it: the results that follow from the report are worked out again there, and the rest is marked as the file&apos;s word.</p>
      <p className="mt-3 text-[13px] text-muted">keccak256 of the file</p>
      <p className="mono" data-testid="evidence-hash">{hash}</p>
      <div className="mt-3">
        <button
          type="button"
          className="btn btn-line"
          data-testid="download"
          onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
            a.download = `attestory-${r.host}-${r.checkedAt.slice(0, 16).replace(/[:T]/g, "")}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5_000);
          }}
        >
          Download the file
        </button>
      </div>
      <FileReport r={r} hash={hash} onDone={() => setRound((n) => n + 1)} />
      {registryLive() && isDomain(r.host) ? (
        <div className="mt-6 border-t border-line pt-5">
          <h2 className="mb-3 text-[20px]">In the registry</h2>
          <RegistryPanel domain={r.host} version={round} />
        </div>
      ) : null}
    </section>
  );
}
