"use client";

import { encodeFunctionData } from "viem";
import { useState } from "react";
import { InfoIcon, WalletIcon } from "@/components/site/Icons";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { CHAIN, explorerTx } from "@/config/brand";
import { NOT_DEPLOYED, REGISTRY, registryLive } from "@/config/contracts";
import { REGISTRY_ABI } from "@/lib/abi";
import { explain, precheck, waitForReceipt } from "@/lib/client";

type State = { step: "idle" | "wallet" | "mining" | "done" | "failed"; hash: string | null; error: string | null };

/** One write to the registry: a dry run first, then the wallet, then the receipt. "Done" only after the receipt says so. */
export function useWrite(onDone?: () => void) {
  const { address, sendTransaction } = useWallet();
  const [s, set] = useState<State>({ step: "idle", hash: null, error: null });
  async function write(fn: string, args: readonly unknown[]) {
    if (!address || !registryLive()) return;
    let hash: string | null = null;
    try {
      set({ step: "wallet", hash, error: null });
      const data = encodeFunctionData({ abi: REGISTRY_ABI, functionName: fn, args } as never);
      await precheck(address, REGISTRY, data);
      hash = await sendTransaction({ to: REGISTRY, data });
      set({ step: "mining", hash, error: null });
      const r = await waitForReceipt(hash);
      if (!r.ok) throw new Error("The transaction was mined but reverted. Nothing was stored.");
      set({ step: "done", hash, error: null });
      onDone?.();
    } catch (e) {
      set({ step: "failed", hash, error: explain(e) });
    }
  }
  return { ...s, write, busy: s.step === "wallet" || s.step === "mining" };
}

/** The write button with every state it can be in: not deployed, no wallet, wrong network, ready, waiting. */
export function WriteButton({ label, disabled, busy, onClick, testid }: { label: string; disabled?: boolean; busy: boolean; onClick: () => void; testid?: string }) {
  const { address, onChain, switchNetwork, switching } = useWallet();
  const { open } = useWalletModal();
  if (!registryLive())
    return (
      <button type="button" className="btn btn-brand" disabled data-testid={testid}>
        {label}: not deployed yet
      </button>
    );
  if (!address)
    return (
      <button type="button" className="btn btn-brand" onClick={open} data-testid={testid}>
        <WalletIcon size={15} /> Connect to {label.toLowerCase()}
      </button>
    );
  if (!onChain)
    return (
      <button type="button" className="btn btn-brand" onClick={switchNetwork} disabled={switching} data-testid={testid}>
        Switch to {CHAIN.name}
      </button>
    );
  return (
    <button type="button" className="btn btn-brand" onClick={onClick} disabled={disabled || busy} data-testid={testid}>
      {busy ? "Waiting…" : label}
    </button>
  );
}

export function WriteStatus({ w, done }: { w: State; done: string }) {
  if (!registryLive())
    return (
      <p className="notice mt-3">
        <InfoIcon size={16} /> <span>{NOT_DEPLOYED}</span>
      </p>
    );
  if (w.step === "idle") return null;
  const link = w.hash ? (
    <a className="link break-all" href={explorerTx(w.hash)} target="_blank" rel="noreferrer">
      {w.hash}
    </a>
  ) : null;
  return (
    <div role="status" className={`notice mt-3 ${w.step === "failed" ? "err" : ""}`} data-testid="write-status" data-step={w.step}>
      <InfoIcon size={16} />
      <span className="min-w-0">
        {w.step === "wallet" ? "Read the request in your wallet and sign it there." : null}
        {w.step === "mining" ? <>Sent. Waiting for the receipt. {link}</> : null}
        {w.step === "done" ? <>{done} {link}</> : null}
        {w.step === "failed" ? <>{w.error} {link}</> : null}
      </span>
    </div>
  );
}
