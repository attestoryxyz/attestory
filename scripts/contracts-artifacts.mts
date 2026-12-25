#!/usr/bin/env tsx
// Copies the AttestoryRegistry ABI and creation code from the forge build (contracts/out) into src/lib/contracts/ for the site, the
// local deploy page and verify-deployment, together with the constructor arguments (checklist 1: item count and text hash).
//   npm run contracts:artifacts              write
//   npm run contracts:artifacts -- --check   write nothing; exit 1 if the committed files differ from the build
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeAbiParameters, keccak256, toBytes } from "viem";
import { checklistText, ITEM_COUNT } from "../src/lib/evidence/checklist";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const built = JSON.parse(readFileSync(join(root, "contracts", "out", "AttestoryRegistry.sol", "AttestoryRegistry.json"), "utf8"));
const code: string = built.bytecode.object;
const textHash = keccak256(toBytes(checklistText()));
const args = encodeAbiParameters([{ type: "uint8" }, { type: "bytes32" }], [ITEM_COUNT, textHash]);
const sha = (hex: string) => createHash("sha256").update(Buffer.from(hex.replace(/^0x/, ""), "hex")).digest("hex");
const dir = join(root, "src", "lib", "contracts");
const facts = { items: ITEM_COUNT, checklistHash: textHash, codeSha256: sha(code), deployDataSha256: sha(code + args.slice(2)) };
const files: Record<string, string> = {
  "registry-abi.json": `${JSON.stringify(built.abi)}\n`,
  "registry-code.json": `${JSON.stringify({ creationCode: code, constructorArgs: args, ...facts })}\n`,
  // The same facts without the code, for pages that only show them.
  "registry-facts.json": `${JSON.stringify(facts)}\n`,
};
if (process.argv.includes("--check")) {
  let stale = 0;
  for (const [f, body] of Object.entries(files)) {
    let now = "";
    try {
      now = readFileSync(join(dir, f), "utf8");
    } catch {}
    if (now !== body) {
      stale++;
      console.log(`FAIL src/lib/contracts/${f} differs from contracts/out (run npm run contracts:artifacts)`);
    }
  }
  if (stale) process.exit(1);
  console.log("PASS src/lib/contracts matches the forge build and the checklist text");
} else {
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
}
console.log(`creation code ${code.length / 2 - 1} bytes, sha256 ${sha(code)}; with arguments ${sha(code + args.slice(2))}`);
