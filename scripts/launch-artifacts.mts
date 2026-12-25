#!/usr/bin/env tsx
// Copies the ABI and creation code of the launch contracts from the forge build into src/lib/contracts/.
//   npm run launch:artifacts              write
//   npm run launch:artifacts -- --check   write nothing; exit 1 if the committed files differ from the build
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Kept here and in src/config/launch.ts; the /deploy page compares the two before it sends anything.
const POOL_MANAGER = "0x8366a39CC670B4001A1121B8F6A443A643e40951";
const FEE_WALLET = "0x5F26A7d59C06E9Fa9a969C42E3A089c5fc21De83";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const built = (n: string) => JSON.parse(readFileSync(join(root, "contracts", "out", `${n}.sol`, `${n}.json`), "utf8"));
const sha = (hex: string) => createHash("sha256").update(Buffer.from(hex.replace(/^0x/, ""), "hex")).digest("hex");
const code: string = built("AttestoryOpening").bytecode.object;
const feesCode: string = built("AttestoryFees").bytecode.object;
const facts = { poolManager: POOL_MANAGER, feeWallet: FEE_WALLET, creationCodeSha256: sha(code) };
const files: Record<string, string> = {
  "launch-abi.json": `${JSON.stringify({ opening: built("AttestoryOpening").abi, fees: built("AttestoryFees").abi })}\n`,
  "launch-code.json": `${JSON.stringify({ creationCode: code, feesCode })}\n`,
  "launch-facts.json": `${JSON.stringify(facts)}\n`,
};
const dir = join(root, "src", "lib", "contracts");
if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([f, body]) => readFileSync(join(dir, f), "utf8") !== body);
  for (const [f] of stale) console.log(`FAIL src/lib/contracts/${f} differs from contracts/out`);
  if (stale.length) process.exit(1);
  console.log("PASS the launch files match the forge build");
} else for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
console.log(`creation code ${code.length / 2 - 1} bytes, sha256 ${facts.creationCodeSha256}`);
