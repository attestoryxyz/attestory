import { test } from "node:test";
import assert from "node:assert/strict";

(globalThis as Record<string, unknown>).__attestoryStore = { connecting: null, cached: null };

const ME = "n4:198.51.100.7";
/** A different network every time. */
const who = (i: number) => `n4:203.${i >> 8}.${i & 255}.1`;

test("GitHub: one visitor, or one network, cannot use up the share of all visitors", async (t) => {
  const { readRepo, REPO_BUDGET } = await import("./sources");
  let asked = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    asked++;
    return new Response(JSON.stringify({ full_name: String(url).split("/repos/")[1], license: { spdx_id: "MIT" }, pushed_at: null }), { status: 200 });
  }) as typeof fetch;
  t.after(() => void (globalThis.fetch = real));
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 25, 8, 0, 0) });
  await readRepo("nearai/cloud-api", null);
  asked = 0;
  for (let i = 0; i < 12; i++) await readRepo(`one/r${i}`, "n4:192.0.2.1").catch(() => undefined);
  assert.equal(asked, REPO_BUDGET.caller);
  await assert.rejects(readRepo("one/more", "n4:192.0.2.1"), /^RepoBudget: Your network has used its GitHub lookups for this hour/);
  assert.ok((await readRepo("nearai/cloud-api", "n4:192.0.2.1")).exists, "a listed repository in the cache costs nothing");
  assert.ok((await readRepo("one/r0", "n4:192.0.2.1")).exists, "neither does anything else in the cache");
  for (let k = 2; k < 30; k++) for (let i = 0; i < 2; i++) await readRepo(`net/r${k}-${i}`, `n4:192.0.2.${k}`).catch(() => undefined);
  assert.equal(asked, REPO_BUDGET.network, "changing the address inside one network does not help");
  assert.ok(REPO_BUDGET.network < REPO_BUDGET.visitors);
  assert.ok((await readRepo("other/visitor", ME)).exists, "others still get theirs");
});

test("the route says plainly why nobody looked, and the item stays not checked", async (t) => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: 403 })) as typeof fetch;
  t.after(() => void (globalThis.fetch = real));
  process.env.TRUST_PROXY_HEADERS = "1";
  process.env.CLIENT_IP_HEADER = "x-test-ip";
  const { GET } = await import("../../app/api/repo/route");
  const ask = (i: number) => GET(new Request(`http://localhost/api/repo?name=who/r${i}`, { headers: { "x-test-ip": "192.0.2.200" } }));
  let last = await ask(0);
  assert.equal(last.status, 502);
  for (let i = 1; i < 10; i++) last = await ask(i);
  assert.equal(last.status, 429);
  const { error } = (await last.json()) as { error: string };
  assert.match(error, /used its GitHub lookups for this hour/);
  const { runCheck } = await import("../evidence/run");
  const r = await runCheck({ host: "a.example", url: "https://a.example/", repo: "who/r1" }, { now: () => 0, random: (n) => new Uint8Array(n), uuid: () => "", fetchReport: async () => { throw new Error("offline"); }, intelLists: async () => { throw new Error("offline"); }, declaration: async () => null, repo: async () => { throw new Error(error); } });
  assert.equal(r.items.source.state, "not_checked");
  assert.match(r.items.source.note, /used its GitHub lookups for this hour/);
});

test("GitHub: one budget for everybody, a share kept for the listed services, and old answers when GitHub refuses", async (t) => {
  const { readRepo, REPO_BUDGET } = await import("./sources");
  const asked: string[] = [];
  let status = 200;
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    asked.push(String(url));
    const name = String(url).split("/repos/")[1];
    return new Response(JSON.stringify(status === 200 ? { full_name: name, license: { spdx_id: "MIT" }, pushed_at: "2026-12-01T00:00:00Z" } : {}), { status });
  }) as typeof fetch;
  t.after(() => void (globalThis.fetch = real));
  const start = Date.UTC(2026, 11, 25, 10, 0, 0);
  t.mock.timers.enable({ apis: ["Date"], now: start });

  const first = await readRepo("a/kept", ME);
  assert.equal(first.stale, undefined);
  assert.equal(first.readAt, start / 1000);
  await readRepo("a/kept", ME);
  assert.equal(asked.length, 1, "kept for a day");

  let refused = 0;
  for (let i = 0; i < 60; i++) await readRepo(`someone/r${i}`, who(i)).catch(() => refused++);
  assert.equal(asked.length, REPO_BUDGET.visitors, "visitors stop at their share");
  assert.equal(refused, 61 - REPO_BUDGET.visitors);
  assert.ok((await readRepo("listed/one", null)).exists, "the listed services still get theirs");
  for (let i = 0; i < 60; i++) await readRepo(`listed/r${i}`, null).catch(() => undefined);
  assert.equal(asked.length, REPO_BUDGET.total);
  assert.ok(REPO_BUDGET.total * 2 <= 60, "two of our hours can fall into one of GitHub's");

  t.mock.timers.setTime(start + 26 * 3_600_000);
  status = 403;
  const old = await readRepo("a/kept", ME);
  assert.deepEqual([old.exists, old.licence, old.stale, old.readAt], [true, "MIT", true, start / 1000], "yesterday's answer, with its time");
  await assert.rejects(readRepo("never/seen", ME), /GitHub/);
  status = 404;
  assert.equal((await readRepo("a/kept", ME)).exists, false, "a clear answer replaces the old one");
});
