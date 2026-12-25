"use client";

import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { InfoIcon, RefreshIcon } from "@/components/site/Icons";
import { RegistryPanel } from "@/components/registry/RegistryPanel";
import { targetOf, type Service } from "@/config/services";
import { CHECKLIST } from "@/lib/evidence/checklist";
import { utc } from "@/lib/format";
import type { CheckResult } from "@/lib/evidence/run";
import { Steps, useCheck } from "./Checker";
import { EvidenceFile, Items, Summary } from "./ResultView";

export type SameKey = { id: string; host: string; at: number };
/** A plain fact from comparing results. Nothing is concluded from it. */
function SameKeyNote({ same }: { same: SameKey[] }) {
  if (same.length === 0) return null;
  return (
    <p className="mt-3 text-[14px]" data-testid="same-key">
      The same signing key was seen at{" "}
      {same.map((x, i) => (
        <Fragment key={x.id}>{i ? (i === same.length - 1 ? " and " : ", ") : ""}<Link className="link" href={`/service/${x.id}`}>{x.host}</Link> ({utc(x.at)})</Fragment>
      ))}
      , in our server&apos;s last check of each.
    </p>
  );
}

function SecNav() {
  const [now, setNow] = useState("summary");
  useEffect(() => {
    const ids = ["summary", ...CHECKLIST.map((i) => `item-${i.id}`), "registry"];
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setNow(e.target.id)), { rootMargin: "-15% 0px -75% 0px" });
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  const links = [{ id: "summary", n: "·", text: "Summary" }, ...CHECKLIST.map((i, k) => ({ id: `item-${i.id}`, n: String(k + 1), text: i.short })), { id: "registry", n: "·", text: "Evidence file" }];
  return (
    <nav aria-label="On this page" className="secnav sticky top-6 hidden w-[180px] flex-none self-start xl:block">
      {links.map((l) => (
        <a key={l.id} href={`#${l.id}`} className={now === l.id ? "now" : ""}>
          <b>{l.n}</b> {l.text}
        </a>
      ))}
    </nav>
  );
}

export function ServiceView({ service: s, last, same }: { service: Service; last: CheckResult | null; same: SameKey[] }) {
  const c = useCheck();
  const r = c.result ?? last;
  return (
    <div className="flex gap-6">
      <div className="grid-gap min-w-0 flex-1 content-start">
        <section className="card">
          <p className="text-[16px]">{s.about}</p>
          <dl className="facts mt-3">
            <div><dt>Address that is read</dt><dd className="mono">{s.url}</dd></div>
            <div><dt>Repository</dt><dd>{s.repo ? <a className="link" href={`https://github.com/${s.repo}`} target="_blank" rel="noreferrer">github.com/{s.repo}</a> : "Taken from the answer"}<span className="mt-1 block text-[13px] font-normal text-muted">{s.sourceNote}</span></dd></div>
          </dl>
          <SameKeyNote same={same} />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-brand" disabled={c.busy} onClick={() => c.run(targetOf(s))} data-testid="check-here">
              <RefreshIcon size={15} /> {c.busy ? "Checking" : "Check now in this browser"}
            </button>
            <span className="text-[14px] text-muted">{c.result ? "Below: the check this browser just made." : last ? "Below: the last check by our server." : "Our server is reading this service for the first time. You can check it yourself right away."}</span>
          </div>
          {c.busy ? <div className="mt-4"><Steps steps={c.steps} busy /></div> : null}
          {c.error ? <p role="alert" className="notice err mt-4"><InfoIcon size={16} /> {c.error}</p> : null}
        </section>
        {r ? (
          <div className="grid-gap" data-testid={c.result ? "result" : "last-result"}>
            <Summary r={r} by={c.result ? "browser" : "server"} />
            <Items r={r} />
          </div>
        ) : null}
        <div id="registry" className="scroll-mt-20">
          {r ? (
            <EvidenceFile key={r.checkedAt} r={r} />
          ) : (
            <section className="card">
              <h2 className="mb-3 text-[20px]">In the registry</h2>
              <RegistryPanel domain={s.host} />
            </section>
          )}
        </div>
      </div>
      <SecNav />
    </div>
  );
}
