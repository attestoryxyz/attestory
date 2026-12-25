import { test } from "node:test";
import assert from "node:assert/strict";
import { privateKeyToAccount } from "viem/accounts";
import intel from "./fixtures/intel-lists.json";
import one from "./fixtures/tdx-answer.json";
import two from "./fixtures/tdx-answer-2.json";
import { digest, fromHex, toHex, utf8 } from "./bytes";
import { CHECKLIST } from "./checklist";
import { addSet, judgeMeasurements } from "./declaration";
import { recheck } from "./recheck";
import { evidenceText, judgeKey, runCheck, type Answer, type CheckIo, type CheckResult, type IntelLists } from "./run";
import { parseTdx, readLog, replayLog, type LogEvent, type Registers } from "./tdx";

/* What a result may be credited to: the host that answered, the log that belongs to the report, the keys that are inside it. */
const at = intel.now * 1000;
const lists = async (fmspc: string) => (fmspc === "70A06D070000" ? intel.first : intel.second) as IntelLists;
const reply = (json: unknown, url: string): Answer => ({ url, status: 200, json, bytes: 10, sha256: "00", ms: 5, via: "browser" });
const io = (over: Partial<CheckIo> = {}): CheckIo => ({
  now: () => at,
  random: () => fromHex(one.nonce),
  uuid: () => "00000000-0000-4000-8000-000000000000",
  fetchReport: async (url) => reply(one.report, url),
  intelLists: lists,
  declaration: async () => null,
  repo: async (r) => ({ repo: r, exists: true, licence: "MIT", licenceFile: "LICENSE", pushedAt: null, readAt: intel.now }),
  ...over,
});
const target = { host: "example.org", url: "https://example.org/report?nonce={nonce}", repo: "a/b" };
const elsewhere = (json: unknown) => async (url: string) => reply(json, url.replace("example.org", "other.example.net"));

/* ---- which host answered ---- */

test("a report served by another host after a redirect is never credited to the host that was asked", async () => {
  const r = await runCheck(target, io({ fetchReport: elsewhere(one.report) }));
  for (const i of CHECKLIST) if (i.id !== "source") assert.equal(r.items[i.id].state, "not_checked", i.id);
  assert.match(r.items.endpoint.note, /other\.example\.net/);
  assert.equal(r.answeredBy, "other.example.net");
  assert.deepEqual([r.quote, r.registers, r.key, r.named, r.kind], [null, null, null, [], "none"]);
  for (const url of ["", "not an address", "https://example.org.evil.example/x", "https://sub.example.org/x"]) {
    const x = await runCheck(target, io({ fetchReport: async () => reply(one.report, url) }));
    assert.equal(x.items.endpoint.state, "not_checked", url);
    assert.equal(x.quote, null, url);
  }
});

test("a redirect inside the same host is fine, and the card shows the final address", async () => {
  const r = await runCheck(target, io({ fetchReport: async () => reply(one.report, "https://EXAMPLE.org/v2/report") }));
  assert.equal(r.items.endpoint.state, "found");
  assert.equal(r.answeredBy, "example.org");
  assert.match(JSON.stringify(r.items.endpoint.facts), /v2\/report/);
});

test("the list a service is picked from must come from the service's own host", async () => {
  const pick = { url: "https://example.org/models", list: "data", id: "id", where: "\"tee\":true" };
  const asked: string[] = [];
  const fetchReport = (listHost: string) => async (url: string) => {
    asked.push(url);
    return url.endsWith("/models") ? reply({ data: [{ id: "m1", tee: true }] }, `https://${listHost}/models`) : reply(one.report, url);
  };
  const t = { ...target, url: "https://example.org/{pick}?nonce={nonce}", pick };
  assert.equal((await runCheck(t, io({ fetchReport: fetchReport("example.org") }))).items.endpoint.state, "found");
  asked.length = 0;
  const r = await runCheck(t, io({ fetchReport: fetchReport("other.example.net") }));
  assert.equal(r.items.endpoint.state, "not_checked");
  assert.match(r.items.endpoint.note, /other\.example\.net/);
  assert.deepEqual(asked, ["https://example.org/models"], "nothing is read with a name another host handed out");
});

test("the browser passes on the address that really answered", async () => {
  const { browserIo } = await import("../browserIo");
  const real = globalThis.fetch;
  globalThis.fetch = (async () => ({ url: "https://other.example.net/r", status: 200, arrayBuffer: async () => new TextEncoder().encode("{}").buffer })) as unknown as typeof fetch;
  try {
    assert.equal((await browserIo().fetchReport("https://cloud-api.near.ai/r")).url, "https://other.example.net/r");
  } finally {
    globalThis.fetch = real;
  }
});

test("evidence files: one from before the host was recorded still holds, one that names another host is altered", async () => {
  const f = JSON.parse(evidenceText(await runCheck(target, io()))) as CheckResult & Record<string, unknown>;
  assert.equal((await recheck(f, lists, at)).verdict, "holds");
  const old = structuredClone(f) as Record<string, unknown>;
  delete old.answeredBy;
  const r = await recheck(old, lists, at);
  assert.equal(r.verdict, "holds");
  assert.match(r.lines.find((l) => l.id === "endpoint")!.note, /does not say which host answered/);
  assert.equal((await recheck({ ...f, answeredBy: "other.example.net" }, lists, at)).verdict, "altered");
  await assert.rejects(recheck({ ...f, answeredBy: "<b>" }, lists, at), /not an evidence file/);
  const stopped = JSON.parse(evidenceText(await runCheck(target, io({ fetchReport: elsewhere(one.report) }))));
  assert.equal((await recheck(stopped, lists, at)).verdict, "unverified", "an honest file of a redirected address is not called altered");
});

/* ---- the application hash in the event log ---- */

const RUNTIME = 0x08000001;
const image = `registry.example.org/app@sha256:${"a".repeat(64)}`;
const description = JSON.stringify({ name: "example", docker_compose_file: `services:\n  app:\n    image: ${image}\n` });
const hashOf = async (s: string) => toHex(await digest("SHA-256", utf8(s)));
const row = (over: Partial<LogEvent>): LogEvent => ({ imr: 3, event_type: RUNTIME, digest: "", event: "app-id", event_payload: "00", ...over });
/** Registers of a report whose log is exactly these rows. */
const signed = async (rows: LogEvent[]): Promise<Registers> => {
  const [rtmr0, rtmr1, rtmr2, rtmr3] = await replayLog(rows);
  return { mrtd: "0".repeat(96), rtmr0, rtmr1, rtmr2, rtmr3, reportData: "0".repeat(128) };
};

/** The rows dstack writes at boot around the application hash, and one of the application's own afterwards. */
const DONE = row({ event: "boot-mr-done", event_payload: "" });
const READY = row({ event: "system-ready", event_payload: "" });
const compose = (event_payload: string, over: Partial<LogEvent> = {}) => row({ event: "compose-hash", event_payload, ...over });
const digestOf = async (e: LogEvent) => toHex(await digest("SHA-384", new Uint8Array([1, 0, 0, 8, ...utf8(`:${e.event}:`), ...fromHex(e.event_payload)])));

test("the application hash counts from one runtime row at boot, in a log that replays", async () => {
  const hash = await hashOf(description);
  const rows = [row({}), compose(hash), DONE, READY, row({ event: "app-note", event_payload: "3a3a" })];
  const ok = await readLog(JSON.stringify(rows), description, await signed(rows));
  assert.deepEqual([ok.replays, ok.composeHash, ok.composeMatches, ok.images, ok.composeNote], [true, hash, true, [image], null]);
  const changed = await readLog(JSON.stringify(rows), `${description} `, await signed(rows));
  assert.deepEqual([changed.composeMatches, changed.images], [false, []]);
});

test("both recorded logs of real services still give their hash", async () => {
  const a = one.report.gateway_attestation;
  const logs: [unknown, string][] = [[a.event_log, a.intel_quote], [two.report.attestation.evidence.event_log, two.report.intel_quote]];
  for (const [log, quote] of logs) {
    const text = typeof log === "string" ? log : JSON.stringify(log);
    const r = await readLog(text, null, parseTdx(fromHex(quote)).registers);
    const said = (JSON.parse(text) as LogEvent[]).find((e) => e.event === "compose-hash")!.event_payload;
    assert.deepEqual([r.replays, r.composeHash, r.composeNote], [true, said, null]);
  }
});

test("the genuine row hidden behind another label, next to one the application wrote itself", async () => {
  const chosen = await hashOf(description);
  const real = compose("11".repeat(32));
  const measured = await signed([row({}), real, DONE, READY, compose(chosen)]);
  // Same digest, other type and name: the replay cannot notice.
  const hidden: LogEvent = { imr: 3, event_type: 4, event: "app-note", event_payload: "", digest: await digestOf(real) };
  const r = await readLog(JSON.stringify([row({}), hidden, DONE, READY, compose(chosen)]), description, measured);
  assert.equal(r.replays, true);
  assert.deepEqual([r.composeHash, r.composeMatches, r.images], [null, null, []]);
  assert.match(r.composeNote ?? "", /RTMR3.*not tied to its digest/);
});

test("an application hash written after boot, or in a log without the boot marker, is not used", async () => {
  const hash = await hashOf(description);
  for (const [rows, why] of [
    [[row({}), DONE, READY, compose(hash)], /after the boot part/],
    [[row({}), DONE, compose(hash), READY], /after the boot part/],
    [[row({}), READY, compose(hash), DONE], /after the boot part/],
    [[row({}), compose(hash), READY], /does not say where the boot part ends/],
    [[row({}), compose(hash)], /does not say where the boot part ends/],
    // The digest covers name and payload with a colon between them, so a payload that starts with a colon could move into the name.
    [[row({ event: "compose-hash:", event_payload: "11".repeat(31) }), compose(hash), DONE, READY], /not tied to its digest/],
  ] as [LogEvent[], RegExp][]) {
    const r = await readLog(JSON.stringify(rows), description, await signed(rows));
    assert.deepEqual([r.replays, r.composeHash, r.composeMatches, r.images], [true, null, null, []]);
    assert.match(r.composeNote ?? "", why);
  }
});

test("a relabelled row, a second row, another register or a log of another report give no application hash", async () => {
  const hash = await hashOf(description);
  const real = compose("11".repeat(32));
  const loose = compose(hash, { event_type: 4, digest: "ab".repeat(48) });
  const cases: [string, LogEvent[], RegExp][] = [
    ["not a runtime row", [loose, DONE], /not tied to its digest/],
    ["twice", [real, compose(hash), DONE], /more than one/],
    ["once at boot, once later", [real, DONE, READY, compose(hash)], /more than one/],
    ["a loose row next to the real one", [loose, real, DONE], /not tied to its digest/],
    ["another register", [compose(hash, { imr: 2 }), DONE], /not tied to its digest/],
    ["not a hash", [compose("11"), DONE], /not tied to its digest/],
  ];
  for (const [name, rows, why] of cases) {
    const r = await readLog(JSON.stringify(rows), description, await signed(rows));
    assert.equal(r.replays, true, `${name}: the replay alone does not notice`);
    assert.deepEqual([r.composeHash, r.composeMatches, r.images], [null, null, []], name);
    assert.match(r.composeNote ?? "", why, name);
  }
  const rows = [compose(hash), DONE, READY];
  const other = await readLog(JSON.stringify(rows), description, await signed([row({})]));
  assert.deepEqual([other.replays, other.composeHash, other.composeMatches, other.images], [false, null, null, []]);
  assert.match(other.composeNote ?? "", /does not replay/);
});

test("a row with a field of the wrong kind makes the whole log not replay", async () => {
  const good = [compose("11".repeat(32)), DONE, READY];
  const regs = await signed(good);
  assert.equal((await readLog(JSON.stringify(good), null, regs)).composeHash, "11".repeat(32));
  for (const [k, v] of [["imr", "3"], ["imr", 1.5], ["imr", 4], ["imr", null], ["event_type", String(RUNTIME)], ["event_type", null], ["event", ["compose-hash"]], ["event_payload", ["11".repeat(32)]], ["digest", ["ab"]]] as [string, unknown][]) {
    const r = await readLog(JSON.stringify([{ ...good[0], [k]: v }, DONE, READY]), null, regs);
    assert.deepEqual([r.replays, r.composeHash], [false, null], `${k} ${JSON.stringify(v)}`);
  }
  assert.equal((await readLog(JSON.stringify([null, ...good]), null, regs)).replays, false);
});

/* ---- keys the answer names ---- */

test("keys that are not in the signed data are named, and one bound key does not cover for them", async () => {
  const regs = parseTdx(fromHex(one.report.gateway_attestation.intel_quote)).registers;
  const real = { field: "signing_address", value: one.report.gateway_attestation.signing_address };
  const stray = { field: "enclave_public_key", value: "0123456789abcdef".repeat(4) };
  const only = await judgeKey(regs, [real], one.nonce);
  assert.equal(only.state, "found");
  assert.equal(only.note, "The signed report data holds the key itself.");
  const both = await judgeKey(regs, [stray, real], one.nonce);
  assert.equal(both.state, "found");
  assert.match(both.note, /1 other value .*not found in it.*: enclave_public_key/);
  assert.match(JSON.stringify(both.facts), /Not found in the signed data.*enclave_public_key/);
  const none = await judgeKey(regs, [stray], one.nonce);
  assert.equal(none.state, "not_found");
  assert.match(JSON.stringify(none.facts), /Not found in the signed data.*enclave_public_key/);
});

test("a public key whose address is the signed one is tied through it, not listed as missing", async () => {
  const a = privateKeyToAccount(`0x${"11".repeat(32)}`); // a throwaway key of this test
  const address = a.address.slice(2).toLowerCase();
  const regs = { ...parseTdx(fromHex(one.report.gateway_attestation.intel_quote)).registers, reportData: address.padEnd(64, "0") + "0".repeat(64) };
  const r = await judgeKey(regs, [{ field: "signing_public_key", value: a.publicKey.slice(2) }, { field: "signing_address", value: address }], null);
  assert.equal(r.state, "found");
  assert.doesNotMatch(r.note, /not found in it/);
  assert.match(JSON.stringify(r.facts), /signing_public_key/);
  const alone = await judgeKey(regs, [{ field: "signing_public_key", value: a.publicKey.slice(2) }], null);
  assert.equal(alone.state, "not_found", "what counts as found has not changed");
});

/* ---- several machines, several sets ---- */

test("fingerprint sets: several can be declared, the same one only once, at most twenty", () => {
  const regs = parseTdx(fromHex(one.report.gateway_attestation.intel_quote)).registers;
  const { mrtd, rtmr0, rtmr1, rtmr2, rtmr3 } = regs;
  const mine = { mrtd, rtmr0, rtmr1, rtmr2, rtmr3: "0".repeat(96) };
  const live = { mrtd, rtmr0, rtmr1, rtmr2, rtmr3 };
  assert.equal(judgeMeasurements([mine], regs).state, "mismatch");
  assert.match(judgeMeasurements([mine], regs).note, /only in RTMR3/);
  assert.deepEqual(judgeMeasurements([mine], regs).facts, [["Declared sets", "1"], ["Declared RTMR3 (closest set)", mine.rtmr3]]);
  const two = addSet([mine], live);
  assert.deepEqual(two, { ok: true, sets: [mine, live] });
  assert.equal(judgeMeasurements([mine, live], regs).state, "found");
  assert.deepEqual(addSet([{}], live), { ok: true, sets: [live] }, "an empty set is filled first");
  assert.equal(addSet([mine, live], { ...live }).ok, false);
  const twenty = Array.from({ length: 20 }, (_, i) => ({ mrtd: String(i % 10).repeat(95) + (i > 9 ? "a" : "b") }));
  assert.equal(addSet(twenty, live).ok, false);
  const noLast = judgeMeasurements([{ mrtd, rtmr0, rtmr1, rtmr2 }], regs);
  assert.equal(noLast.state, "found");
  assert.match(noLast.note, /Not declared, so not compared: RTMR3/);
});
