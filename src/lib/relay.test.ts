import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBatch, runRelay } from "./relay";
import { upstreamError } from "./feeds/rpc-errors";

const REG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const KNOWN = new Set([REG]);
const call = (to: string, data = "0x", extra: Record<string, unknown> = {}) => ({ method: "eth_call", params: [{ to, data, ...extra }, "latest"] });

test("unknown targets, overrides, logs and signed transactions are refused", () => {
  assert.ok("error" in checkBatch([call("0x000000000000000000000000000000000000dead", "0x18160ddd")], KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [{ to: REG, data: "0x" }, "latest", { [REG]: { code: "0x00" } }] }], KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_sendRawTransaction", params: ["0x02f8"] }], KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_getLogs", params: [{}] }], KNOWN));
  assert.ok("error" in checkBatch([call(REG, "0x00", { TO: REG })], KNOWN));
  assert.ok("error" in checkBatch([call(REG, "0x00", { value: "0x1" })], KNOWN));
});

test("the registry is read and estimated once known; gas is capped", () => {
  assert.ok("units" in checkBatch([call(REG, "0x12345678")], KNOWN));
  assert.ok("units" in checkBatch([{ method: "eth_estimateGas", params: [{ from: REG, to: REG, data: "0x12345678" }] }], KNOWN));
  assert.ok("error" in checkBatch([call(REG, "0x12", { gas: "0xffffffff" })], KNOWN));
});

test("before the deployment no contract call passes at all", () => {
  assert.ok("error" in checkBatch([call(REG, "0x12345678")], new Set()));
});

test("receipts need a hash and blocks are relayed without full transactions", () => {
  assert.ok("units" in checkBatch([{ method: "eth_getTransactionReceipt", params: ["0x" + "1".repeat(64)] }]));
  assert.ok("error" in checkBatch([{ method: "eth_getTransactionReceipt", params: ["0x12"] }]));
  assert.ok("units" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", false] }]));
  assert.ok("error" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", true] }]));
});

test("a refused request never reaches the RPC and is not charged", async () => {
  let reached = false;
  let charged = 0;
  const out = await runRelay({ method: "eth_sendRawTransaction", params: ["0x02"] }, { charge: async (u) => ((charged += u), null), one: async () => ((reached = true), { result: "0x" }), many: async () => [] });
  assert.equal(out.status, 400);
  assert.equal(reached, false);
  assert.equal(charged, 0);
});

test("an upstream error with a provider URL never reaches the response", async () => {
  const leaky = { code: -32000, message: "failed at https://x.alchemy.com/v2/SECRETKEY123456789012345" };
  class E extends Error {
    constructor(message: string, readonly revert = false, readonly data: string | null = null) {
      super(message);
    }
  }
  const out = await runRelay({ method: "eth_blockNumber", params: [] }, {
    charge: async () => null,
    one: async (method) => {
      const e = upstreamError(leaky, E, method);
      return e.revert ? { error: { code: 3, message: "execution reverted" } } : { error: { code: -32000, message: e.message } };
    },
    many: async () => [],
  });
  const text = JSON.stringify(out.body);
  assert.ok(!text.includes("alchemy") && !text.includes("SECRET"));
  assert.match(text, /RPC refused the request/);
});
