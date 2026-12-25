#!/usr/bin/env node
// Writes the Blockscout verification kit of the three launch contracts, with addresses and arguments read from the launch transaction.
//   node scripts/launch-kit.mjs --tx 0x… [--out <dir>] [--rpc http://127.0.0.1:7521]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodeEventLog, encodeAbiParameters } from "viem";
import { rpc as mainnet } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
if (!args.tx) throw new Error("--tx is needed");
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(here(p), "utf8");
const out = args.out ? `${args.out.replace(/\/$/, "")}/` : here("../../referensi/explorer-launch/");
const local = async (method, params) => (await (await fetch(args.rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
const rpc = args.rpc ? local : mainnet;

const abi = JSON.parse(read("../src/lib/contracts/launch-abi.json"));
const code = JSON.parse(read("../src/lib/contracts/launch-code.json")).creationCode.toLowerCase();
const facts = JSON.parse(read("../src/lib/contracts/launch-facts.json"));
const [tx, receipt] = await Promise.all([rpc("eth_getTransactionByHash", [args.tx]), rpc("eth_getTransactionReceipt", [args.tx])]);
if (receipt?.status !== "0x1") throw new Error("the transaction did not succeed");
if (!tx.input.toLowerCase().startsWith(code)) throw new Error("the transaction does not carry this repository's code");
const opening = receipt.contractAddress;
const log = receipt.logs.find((l) => l.address.toLowerCase() === opening.toLowerCase());
const opened = decodeEventLog({ abi: abi.opening, data: log.data, topics: log.topics }).args;

const files = ["AttestoryToken", "AttestoryFees", "AttestoryOpening", "IUniswapV4"];
const input = {
  language: "Solidity",
  sources: Object.fromEntries(files.map((f) => [`src/${f}.sol`, { content: read(`../contracts/src/${f}.sol`) }])),
  settings: { optimizer: { enabled: true, runs: 500 }, evmVersion: "cancun", metadata: { bytecodeHash: "none", appendCBOR: false }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } } },
};
const list = [
  ["AttestoryToken", opened.token, ""],
  ["AttestoryFees", opened.fees, encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "address" }], [facts.poolManager, opened.token, facts.feeWallet]).slice(2)],
  ["AttestoryOpening", opening, tx.input.slice(code.length)],
];
mkdirSync(out, { recursive: true });
const lines = ["ATTESTORY launch verification kit (Robinhood Chain 4663) for Blockscout", "Compiler: v0.8.30+commit.73712a01", "Optimizer: enabled, 500 runs; EVM version cancun; metadata bytecodeHash none, no CBOR", ""];
for (const [name, address, enc] of list) {
  writeFileSync(`${out}${name}.json`, JSON.stringify(input, null, 1));
  if (enc) writeFileSync(`${out}${name}.args.txt`, enc);
  lines.push(name, `  Address:              ${address}`, `  Contract (file:name): src/${name}.sol:${name}`, `  Standard JSON input:  ${name}.json`, "  License:              MIT", `  Constructor args:     ${enc ? `${name}.args.txt (${enc.length / 2} bytes, ABI-encoded, no 0x)` : "none"}`, "");
}
writeFileSync(`${out}VERIFY.txt`, lines.join("\n"));
console.log(JSON.stringify({ token: opened.token, fees: opened.fees, opening, block: Number(BigInt(receipt.blockNumber)), kit: out }));
