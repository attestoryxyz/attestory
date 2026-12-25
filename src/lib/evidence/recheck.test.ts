import { test } from "node:test";
import assert from "node:assert/strict";
import intel from "./fixtures/intel-lists.json";
import one from "./fixtures/tdx-answer.json";
import two from "./fixtures/tdx-answer-2.json";
import { fromHex } from "./bytes";
import { CHECKLIST } from "./checklist";
import { recheck, fileBits, type Recheck } from "./recheck";
import { bitsOf, evidenceText, runCheck, type CheckIo, type CheckResult, type IntelLists } from "./run";

const at = intel.now * 1000;
const lists = async (fmspc: string) => (fmspc === "70A06D070000" ? intel.first : intel.second) as IntelLists;
const io = (json: unknown, over: Partial<CheckIo> = {}): CheckIo => ({
  now: () => at,
  random: () => fromHex(one.nonce),
  uuid: () => "00000000-0000-4000-8000-000000000000",
  fetchReport: async (url) => ({ url, status: 200, json, bytes: 10, sha256: "00", ms: 5, via: "browser" }),
  intelLists: lists,
  declaration: async () => null,
  repo: async (r) => ({ repo: r, exists: true, licence: "MIT", licenceFile: "LICENSE", pushedAt: null, readAt: 0 }),
  ...over,
});
const make = async (json: unknown, over?: Partial<CheckIo>) => JSON.parse(evidenceText(await runCheck({ host: "service.example.org", url: "https://service.example.org/r?nonce={nonce}", repo: "a/b" }, io(json, over)))) as CheckResult;
const outcome = (r: Recheck, id: string) => r.lines.find((l) => l.id === id)!.outcome;
type Loose = Record<string, unknown> & CheckResult;

test("an untouched file holds, and what cannot be worked out again is called a statement", async () => {
  const f = await make(one.report);
  const r = await recheck(f, lists, at);
  assert.equal(r.verdict, "holds", r.problems.join());
  for (const id of ["intel-signature", "platform-status", "fresh-nonce", "key-binding", "measurements"]) assert.equal(outcome(r, id), "same", id);
  assert.equal(outcome(r, "endpoint"), "statement");
  assert.equal(outcome(r, "source"), "statement");
  assert.equal(fileBits(f), bitsOf(f));
  for (const l of r.lines) assert.doesNotMatch(l.note, /this host|this request|are below/, `${l.id}: a file supports no sentence about a host or a request`);
});

test("the forged file: another host, a made-up random value, nine items forced to found", async () => {
  const f = (await make(one.report)) as Loose;
  f.host = "bank.example.org";
  f.nonce = "0123456789abcdef".repeat(4);
  for (const i of CHECKLIST) f.items[i.id].state = "found";
  const r = await recheck(f, lists, at);
  assert.equal(r.verdict, "altered");
  for (const id of ["fresh-nonce", "measurements", "rebuild", "gpu"]) assert.equal(outcome(r, id), "differs", id);
  assert.equal(r.lines.find((l) => l.id === "fresh-nonce")!.now, "not_found");
  assert.equal(outcome(r, "endpoint"), "statement", "the host is never confirmed");
});

test("each single change is noticed", async () => {
  const change = async (what: string, f: (x: Loose) => void, base: unknown = one.report) => {
    const x = (await make(base)) as Loose;
    f(x);
    const r = await recheck(x, lists, at);
    assert.equal(r.verdict, "altered", what);
  };
  await change("one digit of the report", (x) => (x.quote = `${x.quote!.slice(0, 400)}${x.quote![400] === "0" ? "1" : "0"}${x.quote!.slice(401)}`));
  await change("a fingerprint", (x) => (x.registers!.rtmr3 = "0".repeat(96)));
  await change("the random value", (x) => (x.nonce = `${x.nonce!.slice(0, 63)}${x.nonce!.endsWith("0") ? "1" : "0"}`));
  await change("the key", (x) => (x.key = { field: "signing_key", value: "0123456789abcdef".repeat(4) }));
  await change("a finding turned off", (x) => (x.items["key-binding"].state = "not_found"));
  await change("the report removed", (x) => (x.quote = null));
  await change("a time in the future", (x) => (x.checkedAt = new Date(at + 86_400_000).toISOString()));
  await change("patch status, on the same list", (x) => (x.items["platform-status"].state = "mismatch"), { ...two.report });
  await change("the word of Intel's newest list", (x) => (x.intel!.newest!.status = "UpToDate"), { ...two.report });
  await change("the word of Intel's standard list", (x) => (x.intel!.standard!.status = "OutOfDate"), { ...two.report });
});

test("a changed patch status counts as moved only when Intel's standard list changed since", async () => {
  const f = (await make(two.report)) as Loose;
  assert.equal(f.items["platform-status"].state, "found");
  f.items["platform-status"].state = "mismatch";
  f.intel!.standard!.number = 19;
  const r = await recheck(f, lists, at);
  assert.equal(outcome(r, "platform-status"), "moved");
});

test("without Intel's lists nothing is confirmed", async () => {
  const f = await make(one.report);
  const r = await recheck(f, async () => { throw new Error("offline"); }, at);
  assert.equal(r.verdict, "unverified");
  for (const id of ["intel-signature", "platform-status", "fresh-nonce", "key-binding", "measurements"]) assert.equal(outcome(r, id), "open", id);
  const none = await make({ hello: 1 });
  assert.equal((await recheck(none, lists, at)).verdict, "unverified");
});

test("files that are not evidence files are refused", async () => {
  const f = (await make(one.report)) as Loose;
  for (const x of [null, [], {}, { ...f, schema: "x" }, { ...f, checklist: 2 }, { ...f, items: {} }, { ...f, host: "<b>" }, { ...f, quote: 5 }, { ...f, nonce: "zz" }, { ...f, named: "x" }, { ...f, items: { ...f.items, gpu: { state: "verified" } } }])
    await assert.rejects(recheck(x, lists, at), /not an evidence file/);
});
