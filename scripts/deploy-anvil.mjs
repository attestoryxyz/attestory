#!/usr/bin/env node
// Local chain only: deploys AttestoryRegistry to an anvil node with anvil's public dev account 0 and prints JSON (address, block, tx,
// gas). Refuses any RPC that is not on localhost.
//   node scripts/deploy-anvil.mjs http://127.0.0.1:7521
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const url = process.argv[2] ?? "http://127.0.0.1:7521";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
const KEY0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // printed by anvil itself
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const account = privateKeyToAccount(KEY0);
const pub = createPublicClient({ chain, transport: http(url) });
const wallet = createWalletClient({ chain, transport: http(url), account });
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/registry-code.json", import.meta.url)));
const hash = await wallet.sendTransaction({ data: art.creationCode + art.constructorArgs.slice(2) });
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error("deploy failed");
console.log(JSON.stringify({ registry: r.contractAddress.toLowerCase(), deployTx: hash, deployBlock: Number(r.blockNumber), deployGas: Number(r.gasUsed) }));
