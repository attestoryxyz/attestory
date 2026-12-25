import { test } from "node:test";
import assert from "node:assert/strict";

test("history turns into changes: fingerprints and results, newest first, nothing for repeats", async () => {
  const { changesIn } = await import("./snapshot");
  const c = changesIn("a", "a.example", [
    { t: 1, b: "5", ms: 1, f: "x" },
    { t: 2, b: "5", ms: 1, f: "x" },
    { t: 3, b: "0", ms: null, f: null },
    { t: 4, b: "5", ms: 1, f: "x" },
    { t: 5, b: "5", ms: 1, f: "y" },
  ]);
  assert.deepEqual(c.map((x) => [x.at, x.what]), [[5, "Signed fingerprints changed"], [4, "Result changed"], [3, "Result changed"]]);
});

test("a pasted host is never written to the log", async () => {
  const { logHost } = await import("./sources");
  assert.equal(logHost("cloud-api.near.ai"), "cloud-api.near.ai");
  assert.equal(logHost("secret-host.example.org"), "a pasted address");
});

test("repository names are strict", async () => {
  const { isRepo } = await import("./sources");
  for (const good of ["a/b", "nearai/cloud-api"]) assert.ok(isRepo(good));
  for (const no of ["a", "a/b/c", "../x", "a/..", "a/b?x", "a b/c"]) assert.ok(!isRepo(no), no);
});

test("services with the same signing key are found by comparing results, never without a key", async () => {
  const { sameKey } = await import("./snapshot");
  const row = (id: string, value: string | null, at: number) => ({ id, host: `${id}.example`, at, result: { key: value ? { field: "signing_address", value } : null } }) as unknown as Parameters<typeof sameKey>[0][number];
  const all = [row("a", "11", 1), row("b", "22", 2), row("c", "11", 3), row("d", null, 4), row("e", null, 5), null];
  assert.deepEqual(sameKey(all, "a"), [{ id: "c", host: "c.example", at: 3 }]);
  assert.deepEqual(sameKey(all, "b"), []);
  assert.deepEqual(sameKey(all, "d"), []);
});
