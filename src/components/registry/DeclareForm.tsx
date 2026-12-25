"use client";

import { useMemo, useState } from "react";
import { InfoIcon } from "@/components/site/Icons";
import { useWallet } from "@/components/wallet/WalletProvider";
import { browserIo } from "@/lib/browserIo";
import { addSet, declarationFile, declarationHashes, isDomain, MAX_SETS, readDeclaration, WELL_KNOWN, type Declaration, type MeasurementSet } from "@/lib/evidence/declaration";
import { targetFromUrl } from "@/components/check/Checker";
import { RegistryPanel } from "./RegistryPanel";
import { useWrite, WriteButton, WriteStatus } from "./useWrite";

const NAMES = ["mrtd", "rtmr0", "rtmr1", "rtmr2", "rtmr3"] as const;

export function DeclareForm() {
  const { address } = useWallet();
  const [domain, setDomain] = useState("");
  const [endpoints, setEndpoints] = useState("");
  const [repo, setRepo] = useState("");
  const [sets, setSets] = useState<MeasurementSet[]>([{}]);
  const [skipLast, setSkipLast] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [site, setSite] = useState<{ state: "same" | "other" | "none" | "failed"; why?: string } | null>(null);
  const [round, setRound] = useState(0);
  const w = useWrite(() => setRound((n) => n + 1));

  const d = domain.trim().toLowerCase();
  const filled = sets.map((s) => Object.fromEntries(NAMES.filter((n) => s[n]?.trim()).map((n) => [n, s[n]!.trim().toLowerCase()])) as MeasurementSet).filter((s) => Object.keys(s).length);
  const draft = { version: 1, domain: d, endpoints: endpoints.split(/\s+/).filter(Boolean), measurements: filled, repo: repo.trim() || null, addresses: address ? [address.toLowerCase()] : [] };
  const key = JSON.stringify(draft);
  const parsed = useMemo(() => (isDomain(d) ? readDeclaration(JSON.parse(key), d) : { ok: false as const, why: "Write the domain in lower case, without https:// or a path." }), [key, d]);
  const value: Declaration | null = parsed.ok ? parsed.value : null;
  const file = value ? declarationFile(value) : "";
  const hashes = value ? declarationHashes(value) : null;

  async function readLive() {
    const first = draft.endpoints[0];
    const t = targetFromUrl(first ?? "", "");
    if (!t.ok) return setReading(t.why);
    setReading("Reading the report");
    try {
      const { runCheck } = await import("@/lib/evidence/run");
      const r = await runCheck(t.target, browserIo());
      if (!r.registers) return setReading("No verified Intel TDX report at the first address, so there is nothing to copy.");
      const { mrtd, rtmr0, rtmr1, rtmr2, rtmr3 } = r.registers;
      const added = addSet(sets, { mrtd, rtmr0, rtmr1, rtmr2, ...(skipLast ? {} : { rtmr3 }) });
      if (!added.ok) return setReading(`${added.why} Nothing was added.`);
      setSets(added.sets);
      setReading(`Copied from the verified report as set ${added.sets.length}. Declare it only if it is what you meant to run.`);
    } catch {
      setReading("The report could not be read.");
    }
  }
  async function compare() {
    setSite(null);
    try {
      const j = (await (await fetch(`/api/declaration?domain=${encodeURIComponent(d)}`, { cache: "no-store" })).json()) as { found?: boolean; why?: string; error?: string; value?: Declaration };
      if (j.error) return setSite({ state: "failed", why: j.error });
      if (!j.found) return setSite({ state: "none", why: j.why });
      setSite({ state: value && declarationFile(j.value!) === file ? "same" : "other" });
    } catch {
      setSite({ state: "failed" });
    }
  }

  return (
    <div className="grid-gap">
      <section className="card">
        <div className="flex items-center gap-3"><span className="num">1</span><h2 className="text-[20px]">Write the declaration</h2></div>
        <div className="mt-4 grid gap-5">
          <div>
            <label className="label" htmlFor="d-domain">Domain of the service</label>
            <input id="d-domain" className="field" placeholder="service.example.org" value={domain} onChange={(e) => setDomain(e.target.value)} autoComplete="off" spellCheck={false} />
          </div>
          <div>
            <label className="label" htmlFor="d-end">Report addresses, one per line</label>
            <textarea id="d-end" className="field" rows={3} placeholder="https://service.example.org/attestation?nonce={nonce}" value={endpoints} onChange={(e) => setEndpoints(e.target.value)} spellCheck={false} />
          </div>
          <div>
            <label className="label" htmlFor="d-repo">Source repository (optional)</label>
            <input id="d-repo" className="field" placeholder="https://github.com/owner/name" value={repo} onChange={(e) => setRepo(e.target.value)} autoComplete="off" spellCheck={false} />
          </div>
          <fieldset className="min-w-0">
            <legend className="label">Fingerprints of the code you run (optional, 96 hex characters each)</legend>
            <p className="hint !mb-3 !mt-0" data-testid="rtmr3-note">RTMR3 can differ between machines, and after a restart, even when they run the same application. If several machines answer at your address, add one set for each. Or leave RTMR3 out: a card then says it was not compared, and because RTMR3 is often the one that covers the application, the result shows less.</p>
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" className="btn btn-line" onClick={readLive} disabled={!draft.endpoints.length || reading === "Reading the report"} data-testid="copy-live">Copy a set from the live report</button>
              <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={skipLast} onChange={(e) => setSkipLast(e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" data-testid="skip-rtmr3" /> without RTMR3</label>
            </div>
            {reading ? <p className="hint !mb-3 !mt-0" role="status">{reading}</p> : null}
            <div className="grid gap-5">
              {sets.map((s, k) => (
                <div key={k} className="grid gap-2" role="group" aria-label={`Fingerprint set ${k + 1}`} data-testid={`set-${k + 1}`}>
                  {sets.length > 1 ? (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[14px] font-medium">Set {k + 1}</span>
                      <button type="button" className="link text-[14px]" onClick={() => setSets(sets.filter((_, i) => i !== k))} data-testid={`remove-set-${k + 1}`}>Remove set {k + 1}</button>
                    </div>
                  ) : null}
                  {NAMES.map((n) => (
                    <label key={n} className="grid gap-1 sm:grid-cols-[72px_minmax(0,1fr)] sm:items-center">
                      <span className="text-[13px] font-medium">{n.toUpperCase()}</span>
                      <input className="field mono" value={s[n] ?? ""} onChange={(e) => setSets(sets.map((x, i) => (i === k ? { ...x, [n]: e.target.value } : x)))} autoComplete="off" spellCheck={false} />
                    </label>
                  ))}
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-line mt-3" onClick={() => setSets([...sets, {}])} disabled={sets.length >= MAX_SETS} data-testid="add-set">Add another set</button>
          </fieldset>
        </div>
      </section>

      <section className="card">
        <div className="flex items-center gap-3"><span className="num">2</span><h2 className="text-[20px]">Put this file on your domain</h2></div>
        <p className="prose-p mt-2">Serve it at <span className="mono text-ink">https://{d || "your-domain"}{WELL_KNOWN}</span>. It is what turns your declaration into &quot;declared by the service&quot;: the file lists the wallet that may speak for you.</p>
        {value ? (
          <>
            <pre className="mono mt-3 whitespace-pre-wrap rounded-lg bg-[var(--sunk)] p-3" data-testid="declaration-file">{file}</pre>
            {!address ? <p className="hint">Connect the wallet that will declare, and its address is added to the file.</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-line" onClick={() => navigator.clipboard?.writeText(file)}>Copy the file</button>
              <button type="button" className="btn btn-line" onClick={compare} data-testid="compare-file">Compare with the domain</button>
            </div>
            {site ? (
              <p className={`notice mt-3 ${site.state === "same" ? "" : "warn"}`} role="status"><InfoIcon size={16} />
                <span>{site.state === "same" ? "The domain serves exactly this declaration." : site.state === "other" ? "The domain serves a declaration, but a different one." : site.state === "none" ? `No declaration on the domain yet. ${site.why ?? ""}` : `The domain could not be read. ${site.why ?? ""}`}</span>
              </p>
            ) : null}
          </>
        ) : (
          <p className="notice warn mt-3" data-testid="declare-why"><InfoIcon size={16} /> <span>{parsed.ok ? "" : parsed.why}</span></p>
        )}
      </section>

      <section className="card">
        <div className="flex items-center gap-3"><span className="num">3</span><h2 className="text-[20px]">Record it on chain</h2></div>
        <p className="prose-p mt-2">Three hashes and the domain are stored under your address. A new declaration gets the next version number; older ones stay readable in the contract&apos;s events. You pay only gas.</p>
        {hashes ? (
          <dl className="facts mt-3">
            <div><dt>Report addresses</dt><dd className="mono">{hashes.endpointsHash}</dd></div>
            <div><dt>Fingerprints</dt><dd className="mono">{/^0x0+$/.test(hashes.measurementsHash) ? "none declared" : hashes.measurementsHash}</dd></div>
            <div><dt>Repository</dt><dd className="mono">{/^0x0+$/.test(hashes.repoHash) ? "none declared" : hashes.repoHash}</dd></div>
          </dl>
        ) : null}
        <div className="mt-4">
          <WriteButton label="Declare" busy={w.busy} disabled={!hashes} onClick={() => hashes && w.write("declare", [d, hashes.endpointsHash, hashes.measurementsHash, hashes.repoHash])} testid="declare-submit" />
        </div>
        <WriteStatus w={w} done="Declaration stored." />
      </section>
      {isDomain(d) && round ? <section className="card"><h2 className="mb-3 text-[20px]">In the registry: {d}</h2><RegistryPanel domain={d} version={round} /></section> : null}
    </div>
  );
}
