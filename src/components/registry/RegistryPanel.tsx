"use client";

import { useCallback, useEffect, useState } from "react";
import { keccak256, toBytes } from "viem";
import { Ago } from "@/components/ui/Ago";
import { Pie, StateBadge } from "@/components/ui/Evidence";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explorerAddress } from "@/config/brand";
import { hasTeam, NOT_DEPLOYED, registryLive } from "@/config/contracts";
import { CHECKLIST, CHECKLIST_VERSION, fromBits } from "@/lib/evidence/checklist";
import { declarationHashes, type Declaration } from "@/lib/evidence/declaration";
import { FIRST, readSubject, type Declared, type Limits, type Reply, type Report, type Subject } from "@/lib/registry";
import { useWrite, WriteButton, WriteStatus } from "./useWrite";

const Addr = ({ a }: { a: string }) => (
  <a className="link mono" href={explorerAddress(a)} target="_blank" rel="noreferrer">
    {a}
  </a>
);

function ReplyForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [text, setText] = useState("");
  const w = useWrite(onDone);
  const hash = text.trim() ? keccak256(toBytes(text.trim())) : null;
  return (
    <div className="mt-3 rounded-lg bg-[var(--sunk)] p-3">
      <label className="label" htmlFor={`reply-${id}`}>
        Your answer to report {id}
      </label>
      <textarea id={`reply-${id}`} className="field" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      <p className="hint">Only the hash of this text goes on chain. Publish the same text yourself, or nobody can read it.</p>
      {hash ? <p className="mono mt-2">{hash}</p> : null}
      <div className="mt-3">
        <WriteButton label="Answer" busy={w.busy} disabled={!hash} onClick={() => w.write("reply", [BigInt(id), hash])} testid="reply-submit" />
      </div>
      <WriteStatus w={w} done="Answer stored." />
    </div>
  );
}

const Answer = ({ x, own }: { x: Reply; own: boolean }) => (
  <div className="mt-3 border-l-2 border-[var(--brand-ink)] pl-3 text-[14px]" data-testid={own ? "reply-own" : "reply"}>
    <p>Answer {own ? "by the service" : "by an address that declared for this domain, not confirmed by the domain"} · <Ago at={x.at} /></p>
    <p className="text-[13px]"><Addr a={x.from} /></p>
    <p className="mono text-muted">{x.replyHash}</p>
  </div>
);

function ReportCard({ r, canReply, onDone, onMore }: { r: Report; canReply: boolean; onDone: () => void; onMore: (() => void) | null }) {
  const [open, setOpen] = useState(false);
  const known = r.checklist === CHECKLIST_VERSION;
  const states = fromBits(r.resultBits);
  return (
    <article className="border-t border-line py-4 first:border-t-0" data-testid={`report-${r.id}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {known ? <Pie states={states} size={44} /> : null}
        <div className="min-w-0 flex-1">
          <h4 className="text-[16px]">
            Report {r.id} <span className="text-[13px] font-normal text-muted">· <Ago at={r.at} /> · checklist {r.checklist}</span>
          </h4>
          <p className="text-[13px] text-muted">by <Addr a={r.reporter} /></p>
        </div>
        {r.supersededBy ? <span className="stage st-not_checked">Replaced by report {r.supersededBy}</span> : null}
        {r.supersedes ? <span className="stage st-not_checked">Replaces report {r.supersedes}</span> : null}
      </div>
      {known ? (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
          {CHECKLIST.map((i) => (
            <li key={i.id} className="inline-flex items-center gap-2">
              {i.short} <StateBadge state={states[i.id]} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[14px] text-muted">This report uses checklist {r.checklist}, which this site does not describe.</p>
      )}
      <p className="mt-3 text-[13px] text-muted">Hash of the evidence file</p>
      <p className="mono">{r.evidenceHash}</p>
      {r.ownReplies.map((x, i) => <Answer key={`o${i}`} x={x} own />)}
      {r.otherReplies.map((x, i) => <Answer key={i} x={x} own={false} />)}
      {r.totalReplies > r.ownReplies.length + r.otherReplies.length ? (
        <p className="mt-3 text-[13px] text-muted">
          {r.totalReplies} answers in all. Every answer by an address the domain lists is shown. {onMore ? <button type="button" className="link" onClick={onMore}>Show more of the others</button> : "The rest can be read from the contract."}
        </p>
      ) : null}
      {canReply ? (
        <button type="button" className="btn btn-line mt-3" onClick={() => setOpen(!open)} aria-expanded={open} data-testid={`reply-open-${r.id}`}>
          Answer this report
        </button>
      ) : null}
      {open ? <ReplyForm id={r.id} onDone={onDone} /> : null}
    </article>
  );
}

function DeclarationBox({ d, own, hashes }: { d: Declared; own: boolean; hashes: ReturnType<typeof declarationHashes> | null }) {
  return (
    <div className="mt-3 rounded-lg bg-[var(--sunk)] p-3 text-[14px]" data-testid={own ? "declaration-own" : "declaration"}>
      <p className="flex flex-wrap items-center gap-2 font-medium">
        <span className={`stage ${own ? "st-found" : "st-not_checked"}`}>{own ? "Declared by the service" : "Address not confirmed by the domain"}</span>
        version {d.version} · <Ago at={d.at} />
      </p>
      <p className="mt-2 text-[13px]"><Addr a={d.who} /></p>
      {hashes && own ? (
        <p className="mt-1 text-[13px] text-muted">{hashes.endpointsHash === d.endpointsHash && hashes.measurementsHash === d.measurementsHash && hashes.repoHash === d.repoHash ? "The three hashes equal the file on the domain." : "The file on the domain has changed since this declaration."}</p>
      ) : null}
    </div>
  );
}

type FileState = { state: "yes"; value: Declaration } | { state: "no" } | { state: "failed" };
async function readFile(domain: string): Promise<FileState> {
  try {
    const res = await fetch(`/api/declaration?domain=${encodeURIComponent(domain)}`);
    if (!res.ok) return { state: "failed" };
    const j = (await res.json()) as { found: boolean; value?: Declaration };
    return j.found && j.value ? { state: "yes", value: j.value } : { state: "no" };
  } catch {
    return { state: "failed" };
  }
}

/** Everything the registry holds about one domain: declarations, the team's reports, other reports, answers. */
export function RegistryPanel({ domain, version = 0 }: { domain: string; version?: number }) {
  const { address } = useWallet();
  const [data, setData] = useState<Subject | null>(null);
  const [file, setFile] = useState<FileState | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<"team" | "others">(hasTeam() ? "team" : "others");
  const [round, setRound] = useState(0);
  const [limits, setLimits] = useState<Limits>(FIRST);
  const more = (k: keyof Limits, by: number) => setLimits((l) => ({ ...l, [k]: l[k] + by }));
  const reload = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    if (!registryLive()) return;
    let dead = false;
    void (async () => {
      // The domain's file comes first: its addresses decide which declarations and answers are looked up by name.
      const f = await readFile(domain);
      if (dead) return;
      setFile(f);
      try {
        const d = await readSubject(domain, { own: f.state === "yes" ? f.value.addresses : [], me: address }, limits);
        if (dead) return;
        setData(d);
        setError(false);
      } catch {
        if (!dead) setError(true);
      }
    })();
    return () => {
      dead = true;
    };
  }, [domain, round, version, address, limits]);

  if (!registryLive()) return <p className="prose-p">{NOT_DEPLOYED}</p>;
  if (error) return <p className="prose-p">The registry could not be read right now. <button type="button" className="link" onClick={reload}>Try again</button></p>;
  if (!data) return <p className="prose-p">Reading the domain&apos;s file and the registry.</p>;
  const hashes = file?.state === "yes" ? declarationHashes(file.value) : null;
  const shown = tab === "team" ? data.team : data.others;
  const total = tab === "team" ? data.totalTeam : data.totalOthers;
  const strangers = data.totalDeclared - data.own.length;
  return (
    <div data-testid="registry-panel">
      <h3 className="text-[16px]">Declarations</h3>
      {file?.state === "failed" ? <p className="notice warn mt-2" role="status">The file on {domain} could not be read right now, so no address can be confirmed as the service&apos;s own.</p> : null}
      {data.totalDeclared === 0 ? <p className="prose-p mt-1">Nobody has declared anything for {domain}.</p> : null}
      {data.own.map((d) => <DeclarationBox key={d.who} d={d} own hashes={hashes} />)}
      {data.otherDeclared.map((d) => <DeclarationBox key={d.who} d={d} own={false} hashes={hashes} />)}
      {strangers > data.otherDeclared.length ? (
        <p className="prose-p mt-3">Showing {data.otherDeclared.length} of {strangers} declarations by addresses the domain does not list. {limits.declared < 80 ? <button type="button" className="link" onClick={() => more("declared", 35)} data-testid="more-declared">Show more</button> : "The rest can be read from the contract."}</p>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[16px]">Reports</h3>
        <div className="chips" role="group" aria-label="Whose reports">
          <button type="button" className="chip" aria-pressed={tab === "team"} onClick={() => setTab("team")} data-testid="tab-team">Team ({data.totalTeam})</button>
          <button type="button" className="chip" aria-pressed={tab === "others"} onClick={() => setTab("others")} data-testid="tab-others">Others ({data.totalOthers})</button>
        </div>
      </div>
      {tab === "others" ? <p className="prose-p mt-1">Anyone can file a report. These are statements by the addresses shown, not by ATTESTORY.</p> : null}
      {total === 0 ? <p className="prose-p mt-3">No reports here yet.</p> : shown.map((r) => <ReportCard key={r.id} r={r} canReply={data.mine} onDone={reload} onMore={limits.replies < 100 ? () => more("replies", 45) : null} />)}
      {total > shown.length ? <p className="prose-p mt-3">Showing {shown.length} of {total}. <button type="button" className="link" onClick={() => more(tab, 25)} data-testid="more-reports">Show older reports</button></p> : null}
    </div>
  );
}
