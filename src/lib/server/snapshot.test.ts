import { test } from "node:test";
import assert from "node:assert/strict";

const P = (last: string, base = "m") => `${base}.r0.r1.r2.${last}`;

test("history: a changed application and a changed result are differences, newest first, nothing for repeats", async () => {
  const { compareHistory } = await import("./snapshot");
  const h = compareHistory("a", "a.example", [
    { t: 1, b: "5", ms: 1, f: P("x"), c: "aaaaaaaa11" },
    { t: 2, b: "5", ms: 1, f: P("x"), c: "aaaaaaaa11" },
    { t: 3, b: "0", ms: null, f: null, c: null },
    { t: 4, b: "5", ms: 1, f: P("x"), c: "aaaaaaaa11" },
    { t: 5, b: "5", ms: 1, f: P("y"), c: "bbbbbbbb22" },
  ]);
  assert.deepEqual(h.changes.map((x) => [x.at, x.what]), [[5, "Application changed: compose hash aaaaaaaa to bbbbbbbb"], [4, "Result changed"], [3, "Result changed"]]);
  assert.deepEqual([h.otherMachine, h.unclear], [0, 0]);
});

test("two machines with the same application behind one address are not a change", async () => {
  const { compareHistory } = await import("./snapshot");
  const turn = Array.from({ length: 20 }, (_, i) => ({ t: i, b: "5", ms: 1, f: P(i % 2 ? "x" : "y"), c: "aaaaaaaa11" }));
  const h = compareHistory("a", "a.example", turn);
  assert.deepEqual([h.changes.length, h.otherMachine, h.unclear], [0, 19, 0]);
  const system = compareHistory("a", "a.example", [turn[0], { ...turn[1], f: P("x", "n") }]);
  assert.deepEqual(system.changes.map((c) => c.what), ["Same application, different system fingerprints (MRTD, RTMR3)"]);
});

test("without an application hash only a lone RTMR3 difference is unclear", async () => {
  const { compareHistory } = await import("./snapshot");
  const h = compareHistory("a", "a.example", [
    { t: 1, b: "5", ms: 1, f: P("x") },
    { t: 2, b: "5", ms: 1, f: P("y") },
    { t: 3, b: "5", ms: 1, f: P("z"), c: "aaaaaaaa11" },
  ]);
  assert.deepEqual([h.changes.length, h.otherMachine, h.unclear], [0, 0, 2]);
  const old = compareHistory("a", "a.example", [{ t: 1, b: "5", ms: 1, f: P("x") }, { t: 2, b: "5", ms: 1, f: P("y", "n") }]);
  assert.deepEqual([old.changes.map((c) => c.what), old.unclear], [["Signed fingerprints changed (MRTD, RTMR3), application hash not available"], 0]);
});

test("a service that stops giving its application hash is recorded, once, and never for rows from before the field", async () => {
  const { compareHistory } = await import("./snapshot");
  const at = (t: number, last: string, c?: string | null) => ({ t, b: "5", ms: 1, f: P(last), ...(c === undefined ? {} : { c }) });
  const lost = "Application hash no longer available";
  const what = (...rows: ReturnType<typeof at>[]) => compareHistory("a", "a.example", rows).changes.map((c) => c.what);
  assert.deepEqual(what(at(1, "x", "aaaaaaaa11"), at(2, "x", null), at(3, "x", null)), [lost], "even when no fingerprint moved");
  const moved = compareHistory("a", "a.example", [at(1, "x", "aaaaaaaa11"), at(2, "y", null), at(3, "z", null)]);
  assert.deepEqual([moved.changes.length, moved.unclear], [1, 1], "the step that lost it is listed, not unclear as well");
  assert.deepEqual(what(at(1, "x"), at(2, "x", null)), []);
  assert.deepEqual(what(at(1, "x", "aaaaaaaa11"), at(2, "x")), []);
  assert.deepEqual(what(at(1, "x", "aaaaaaaa11"), at(2, "x", null), at(3, "y", "bbbbbbbb22")), ["Application changed: compose hash aaaaaaaa to bbbbbbbb", lost], "a gap does not hide new code");
  const base = compareHistory("a", "a.example", [{ ...at(1, "x", "aaaaaaaa11") }, { ...at(2, "x", null), f: P("x", "n") }]);
  assert.deepEqual(base.changes.map((c) => c.what), ["Signed fingerprints changed (MRTD), application hash no longer available"]);
});

test("the list of differences is cut, its total is not", async () => {
  const { summarise } = await import("./snapshot");
  const flap = Array.from({ length: 30 }, (_, i) => ({ t: i, b: String(i % 2), ms: 1, f: null, c: null }));
  const s = summarise([{ id: "a", host: "a.example", history: flap }, { id: "b", host: "b.example", history: flap }]);
  assert.deepEqual([s.changes.length, s.changesTotal, s.checksTotal], [12, 58, 60]);
});

test("advisories that Intel repeats at several levels are counted once", async () => {
  const { distinctAdvisories } = await import("./intel");
  assert.equal(distinctAdvisories([{ advisoryIDs: ["A", "B"] }, {}, { advisoryIDs: ["B", "C"] }, { advisoryIDs: ["A", "B", "C"] }]), 3);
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
