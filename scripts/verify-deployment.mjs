#!/usr/bin/env node
// Checks an AttestoryRegistry deployment against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --registry 0x… --tx 0x…
// 1. chain id is 4663;
// 2. the creation transaction's input is exactly this repository's creation code followed by the checklist 1 arguments;
// 3. its receipt created exactly --registry, and checklist 1 on chain holds the same item count and text hash;
// 4. the deployed runtime code equals what this creation input produces (eth_call of the same input at the latest block).
// RPC: VERIFY_RPC_URL if set, otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS.
// Exit code 0 only when every check passes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error("RPC refused the request");
      return r.result;
    }
  : rhRpc;
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/registry-code.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/registry-abi.json", import.meta.url)));
const registry = (args.registry ?? "").toLowerCase();
const txh = (args.tx ?? "").toLowerCase();
if (!/^0x[0-9a-f]{40}$/.test(registry) || !/^0x[0-9a-f]{64}$/.test(txh)) {
  console.error("usage: node scripts/verify-deployment.mjs --registry 0x… --tx 0x…");
  process.exit(2);
}
let fails = 0;
const check = (name, cond, detail = "") => {
  if (!cond) fails++;
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
};
const want = (art.creationCode + art.constructorArgs.slice(2)).toLowerCase();
const sha = createHash("sha256").update(Buffer.from(want.slice(2), "hex")).digest("hex");
check("the repository's deploy data has the recorded sha256", sha === art.deployDataSha256, sha);
check("chain id is 4663", Number(BigInt(await rpc("eth_chainId", []))) === 4663);
const tx = await rpc("eth_getTransactionByHash", [txh]);
const rc = await rpc("eth_getTransactionReceipt", [txh]);
check("creation transaction found and succeeded", Boolean(tx && rc && rc.status === "0x1"));
check("it created exactly --registry", rc?.contractAddress?.toLowerCase() === registry, rc?.contractAddress ?? "none");
check("its input is this repository's creation code and arguments", (tx?.input ?? "").toLowerCase() === want);
try {
  const c = decodeFunctionResult({ abi, functionName: "checklistAt", data: await rpc("eth_call", [{ to: registry, data: encodeFunctionData({ abi, functionName: "checklistAt", args: [1n] }) }, "latest"]) });
  check("checklist 1 on chain equals the one in this repository", Number(c.items) === art.items && c.textHash.toLowerCase() === art.checklistHash.toLowerCase(), `${c.items} items, published by ${c.publisher}`);
} catch {
  check("checklist 1 on chain equals the one in this repository", false, "could not be read");
}
const code = (await rpc("eth_getCode", [registry, "latest"])).toLowerCase();
const produced = (await rpc("eth_call", [{ data: want }, "latest"])).toLowerCase();
check("deployed runtime equals what this creation input produces", code.length > 2 && code === produced, `${(code.length - 2) / 2} bytes`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
process.exit(fails ? 1 : 0);
