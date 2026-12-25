"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InfoIcon, ScanIcon } from "@/components/site/Icons";
import { StateBadge } from "@/components/ui/Evidence";
import { serviceById, SERVICES, targetOf } from "@/config/services";
import { NOT_AFFILIATED } from "@/lib/copy";
import { browserIo } from "@/lib/browserIo";
import { CHECKLIST, type ItemId } from "@/lib/evidence/checklist";
import type { CheckResult, ItemResult, Target } from "@/lib/evidence/run";
import { EvidenceFile, Items, Summary } from "./ResultView";

export function useCheck() {
  const [steps, setSteps] = useState<Partial<Record<ItemId, ItemResult>>>({});
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const run = useCallback(async (t: Target) => {
    const mine = ++turn.current;
    setBusy(true);
    setSteps({});
    setResult(null);
    setError(null);
    try {
      // The verifier is loaded only when somebody checks something.
      const { runCheck } = await import("@/lib/evidence/run");
      const r = await runCheck(t, browserIo((id, x) => mine === turn.current && setSteps((s) => ({ ...s, [id]: x }))));
      if (mine === turn.current) setResult(r);
    } catch {
      if (mine === turn.current) setError("The check stopped before it finished. Nothing was concluded; try again.");
    }
    if (mine === turn.current) setBusy(false);
  }, []);
  return { steps, result, busy, error, run };
}

export function Steps({ steps, busy }: { steps: Partial<Record<ItemId, ItemResult>>; busy: boolean }) {
  return (
    <ol className="steps" data-testid="steps" aria-live="polite">
      {CHECKLIST.map((i) => (
        <li key={i.id}>
          <span>{i.title}</span>
          {steps[i.id] ? <StateBadge state={steps[i.id]!.state} /> : busy ? <span className="wait" aria-label="Being checked" /> : null}
        </li>
      ))}
    </ol>
  );
}

export function targetFromUrl(text: string, repo: string): { ok: true; target: Target } | { ok: false; why: string } {
  let u: URL;
  try {
    u = new URL(text.trim());
  } catch {
    return { ok: false, why: "That is not a full web address. Start with https://" };
  }
  if (u.protocol !== "https:") return { ok: false, why: "Only https addresses are read." };
  const r = repo.trim().replace(/^https:\/\/github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/, "");
  if (r && !/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(r)) return { ok: false, why: "The repository must look like owner/name on GitHub." };
  // Keep {nonce} and {uuid} readable: the URL parser escapes the braces.
  return { ok: true, target: { host: u.hostname, url: u.toString().replace(/%7B(nonce|uuid)%7D/gi, "{$1}"), repo: r || null, repoFrom: r ? "Typed in by the person who ran this check." : undefined } };
}

export function Checker({ run: first, url: pasted }: { run: string | null; url: string | null }) {
  const c = useCheck();
  const [id, setId] = useState<string | null>(first);
  const [url, setUrl] = useState(pasted ?? "");
  const [repo, setRepo] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const start = useCallback(
    (sid: string) => {
      const s = serviceById(sid);
      if (!s) return;
      setId(sid);
      setBad(null);
      void c.run(targetOf(s));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [c.run],
  );
  const started = useRef(false);
  useEffect(() => {
    // Only a listed service starts on its own from a link; a pasted address waits for a click.
    if (started.current || !first) return;
    started.current = true;
    const t = setTimeout(() => start(first), 0);
    return () => {
      clearTimeout(t);
      started.current = false;
    };
  }, [first, start]);
  return (
    <div className="grid-gap">
      <section className="card">
        <h2 className="text-[20px]">Pick a listed service</h2>
        <div className="chips mt-3">
          {SERVICES.map((s) => (
            <button key={s.id} type="button" className="chip break-all text-left" aria-pressed={id === s.id} onClick={() => start(s.id)} data-testid={`run-${s.id}`}>
              {s.host}
            </button>
          ))}
        </div>
        <form
          className="mt-6 grid gap-4 border-t border-line pt-5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            const t = targetFromUrl(url, repo);
            if (!t.ok) return setBad(t.why);
            setBad(null);
            setId(null);
            void c.run(t.target);
          }}
        >
          <div>
            <label className="label" htmlFor="url">Or paste a report address</label>
            <input id="url" className="field" placeholder="https://service.example.org/attestation?nonce={nonce}" value={url} onChange={(e) => setUrl(e.target.value)} autoComplete="off" spellCheck={false} />
            <p className="hint">Write {"{nonce}"} where the service takes a random value. Our server opens the address, not your browser.</p>
          </div>
          <div>
            <label className="label" htmlFor="repo">Repository (optional)</label>
            <input id="repo" className="field" placeholder="owner/name" value={repo} onChange={(e) => setRepo(e.target.value)} autoComplete="off" spellCheck={false} />
          </div>
          <button type="submit" className="btn btn-brand md:mt-[26px]" disabled={c.busy} data-testid="run-url">
            <ScanIcon size={16} /> Check
          </button>
        </form>
        {bad ? <p role="alert" className="notice err mt-3"><InfoIcon size={16} /> {bad}</p> : null}
        <p className="mt-4 text-[13px] text-muted">{NOT_AFFILIATED}</p>
      </section>
      {c.busy || (!c.result && Object.keys(c.steps).length) ? (
        <section className="card">
          <h2 className="mb-3 text-[20px]">Checking</h2>
          <Steps steps={c.steps} busy={c.busy} />
        </section>
      ) : null}
      {c.error ? <p role="alert" className="notice err"><InfoIcon size={16} /> {c.error}</p> : null}
      {c.result ? (
        <div className="grid-gap" data-testid="result">
          <Summary r={c.result} by="browser" />
          <Items r={c.result} />
          <EvidenceFile key={c.result.checkedAt} r={c.result} />
        </div>
      ) : null}
    </div>
  );
}
