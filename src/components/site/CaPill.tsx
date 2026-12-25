"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CheckIcon, CopyIcon } from "@/components/site/Icons";

/* The token address, copyable. Before launch it says TBA and copies nothing. */
export function CaPill({ testid = "ca-pill" }: { testid?: string }) {
  const [done, setDone] = useState(false);
  const live = TOKEN.isLive;
  return (
    <div className="flex min-h-[42px] min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[var(--ca-line,var(--line))] py-1 pl-3 pr-2" data-testid={testid}>
      <span className="shrink-0 text-[13px] font-semibold">{BRAND.symbol} CA</span>
      <span className="mono min-w-0 flex-1">{live ? BRAND.ca : "TBA (not launched yet)"}</span>
      {live ? (
        <>
          <button
            type="button"
            className="iconbtn"
            aria-label="Copy token address"
            data-testid="ca-copy"
            onClick={() => {
              navigator.clipboard?.writeText(BRAND.ca).then(() => {
                setDone(true);
                setTimeout(() => setDone(false), 1500);
              });
            }}
          >
            {done ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          </button>
          <a className="link px-2 text-[13px]" href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer">
            Explorer
          </a>
        </>
      ) : null}
    </div>
  );
}
