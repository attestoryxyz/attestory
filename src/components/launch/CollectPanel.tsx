"use client";

import { useState } from "react";
import { encodeFunctionData, type Abi } from "viem";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { CHAIN, explorerTx } from "@/config/brand";
import { FEE_WALLET, LAUNCH, launched } from "@/config/launch";
import { explain, rpcCall, waitForReceipt } from "@/lib/client";
import abi from "@/lib/contracts/launch-abi.json";
import { formatEth } from "@/lib/txfees";

export function CollectPanel() {
  const { address, onChain, switchNetwork, sendTransaction } = useWallet();
  const { open } = useWalletModal();
  const [waiting, setWaiting] = useState<bigint | null>(null);
  const [note, setNote] = useState("");
  const [tx, setTx] = useState("");
  const [busy, setBusy] = useState(false);

  async function look() {
    const eth = BigInt(await rpcCall<string>("eth_getBalance", [LAUNCH.fees, "latest"]));
    setWaiting(eth);
    return eth;
  }
  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    setNote("");
    try {
      await job();
    } catch (e) {
      setNote(explain(e));
    } finally {
      setBusy(false);
    }
  }
  const collect = () => run(async () => {
    if ((await look()) === 0n) return setNote("There are no fees waiting.");
    const hash = await sendTransaction({ to: LAUNCH.fees, data: encodeFunctionData({ abi: abi.fees as Abi, functionName: "collect" }) });
    setTx(hash);
    const r = await waitForReceipt(hash);
    setNote(r.ok ? "Collected. The ETH is in the fee wallet." : "The transaction was reverted. Nothing was sent.");
    await look();
  });

  if (!launched()) return <section className="card"><p className="prose-p">Nothing to collect yet: the token has not launched.</p></section>;
  return (
    <section className="card">
      <dl className="facts">
        <div><dt>Goes to</dt><dd className="mono">{FEE_WALLET}</dd></div>
        <div><dt>Waiting now</dt><dd data-testid="waiting">{waiting === null ? "Not read yet" : `${formatEth(waiting)} ETH`}</dd></div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-line" disabled={busy} onClick={() => run(look)} data-testid="look">Read the amount</button>
        {!address ? <button type="button" className="btn btn-brand" onClick={open}>Connect wallet</button> : !onChain ? <button type="button" className="btn btn-brand" onClick={switchNetwork}>Switch to {CHAIN.name}</button> : <button type="button" className="btn btn-brand" disabled={busy} onClick={collect} data-testid="collect">{busy ? "Working" : "Collect"}</button>}
      </div>
      {note ? <p className="prose-p mt-3" data-testid="note">{note}</p> : null}
      {tx ? <p className="mono mt-2 break-all"><a className="link" href={explorerTx(tx)}>{tx}</a></p> : null}
    </section>
  );
}
