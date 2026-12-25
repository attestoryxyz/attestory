import { test } from "node:test";
import assert from "node:assert/strict";

/* The shared store is configured but every call to it fails. */
const failing = new Proxy({}, { get: () => async () => { throw new Error("store down"); } });
const G = globalThis as Record<string, unknown>;
G.__attestoryStore = { connecting: null, cached: failing };
process.env.TRUST_PROXY_HEADERS = "1";
process.env.CLIENT_IP_HEADER = "x-test-ip";
process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:9/";
const from = (ip: string, path = "/api/log") => new Request(`http://localhost${path}`, { headers: { "x-test-ip": ip } });

test("a failing store does not refuse visitors; this process keeps counting, so the limit still holds", async () => {
  const { allowPublic } = await import("../guard");
  const { getStore } = await import("./store");
  const seen: boolean[] = [];
  for (let i = 0; i < 25; i++) seen.push(await allowPublic(getStore(), from("10.0.0.1"), "fetch", 20, 200));
  assert.equal(seen.filter(Boolean).length, 20);
  assert.equal(seen[0], true);
  assert.equal(await allowPublic(getStore(), from("10.0.0.2"), "fetch", 20, 200), true);
});

test("the log route answers while the store is down", async () => {
  const { GET } = await import("../../app/api/log/route");
  assert.equal((await GET(from("10.0.0.3"))).status, 200);
});

test("health is never rate limited, says that the store fails, and reads the chain at most once in a while", async () => {
  let reads = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => {
    reads++;
    throw new Error("offline");
  }) as typeof fetch;
  try {
    const { GET } = await import("../../app/api/health/route");
    const first = await GET();
    assert.equal(first.status, 200);
    const body = await first.json();
    assert.deepEqual([body.store, body.sharedStore, body.ok], ["failing", false, false]);
    const once = reads;
    const more = await Promise.all(Array.from({ length: 700 }, () => GET()));
    assert.ok(more.every((r) => r.status === 200));
    assert.equal(reads, once);
  } finally {
    globalThis.fetch = real;
  }
});
