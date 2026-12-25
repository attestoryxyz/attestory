import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { utils, constants } from "@phala/dcap-qvl";
import intel from "./fixtures/intel-lists.json";
import other from "./fixtures/other-family.json";
import one from "./fixtures/tdx-answer.json";
import two from "./fixtures/tdx-answer-2.json";
import { fromHex, toHex } from "./bytes";
import { CHECKLIST, fromBits, ITEM_COUNT, tally, toBits, type ItemState, type States } from "./checklist";
import { compareMeasurements, judgeMeasurements, declarationFile, declarationHashes, isDomain, readDeclaration } from "./declaration";
import { findReport, githubRepo } from "./parse";
import { judgePlatform, readRounds, type ListSays } from "./platform";
import { bitsOf, keyIn, nonceIn, runCheck, judgeQuote, looksLikeKey, statesOf, type CheckIo, type IntelLists } from "./run";
import { collateralKey, parseTdx, readLog, verifyTdx, type Collateral } from "./tdx";

/* Real quotes and Intel lists recorded on 24 Dec 2026; `now` is the recording time, so the dates in them are valid. */
const first = intel.first as IntelLists;
const second = intel.second as IntelLists;
const lists = first.collateral as Collateral;
const now = intel.now;
const quote1 = fromHex(one.report.gateway_attestation.intel_quote);
const quote2 = fromHex(two.report.intel_quote);
const flip = (b: Uint8Array, i: number) => {
  const c = b.slice();
  c[i] ^= 1;
  return c;
};

test("real quote verifies up to Intel's root", () => {
  const v = verifyTdx(quote1, lists, now);
  assert.equal(v.signature, "found");
  assert.equal(v.platform, "found");
  assert.equal(v.status, "UpToDate");
  assert.deepEqual(collateralKey(quote1), { fmspc: "70A06D070000", ca: "platform" });
});

test("one changed byte in every signed or signing region is refused", () => {
  const signedEnd = 48 + 584;
  const at = [0, 20, 48, 60, 48 + 136, 48 + 328, 48 + 520, signedEnd - 1, signedEnd + 4, signedEnd + 40, signedEnd + 70, signedEnd + 100, signedEnd + 140, signedEnd + 600];
  for (const i of at) {
    const v = verifyTdx(flip(quote1, i), lists, now);
    assert.notEqual(v.signature, "found", `byte ${i}: ${JSON.stringify(v)}`);
    assert.notEqual(v.platform, "found", `byte ${i}`);
  }
});

test("the signed body: every 16th byte flipped reads as does not match", () => {
  for (let i = 48; i < 48 + 584; i += 16) assert.equal(verifyTdx(flip(quote1, i), lists, now).signature, "mismatch", `byte ${i}`);
});

test("Intel lists that are expired, not yet valid or altered give not checked, never a verdict", () => {
  for (const at of [now + 400 * 86400, now - 400 * 86400]) {
    const v = verifyTdx(quote1, lists, at);
    assert.equal(v.signature, "not_checked");
    assert.equal(v.platform, "not_checked");
    assert.ok(v.reason);
  }
  const altered: Partial<Collateral>[] = [
    { tcb_info: lists.tcb_info.replace("UpToDate", "OutOfDate") },
    { qe_identity: lists.qe_identity.replace('"isvprodid":', '"isvprodid" :') },
    { qe_identity_signature: toHex(flip(fromHex(lists.qe_identity_signature), 5)) },
    { tcb_info_signature: toHex(flip(fromHex(lists.tcb_info_signature), 5)) },
    { root_ca_crl: toHex(flip(fromHex(lists.root_ca_crl), 100)) },
    { pck_crl: toHex(flip(fromHex(lists.pck_crl), 100)) },
  ];
  for (const a of altered) assert.equal(verifyTdx(quote1, { ...lists, ...a }, now).signature, "not_checked", Object.keys(a)[0]);
});

test("an expired machine certificate is refused", () => {
  const chain = utils.extractCerts(Buffer.from(parseTdx(quote1).quote.rawCertChain()));
  const crls = [Buffer.from(lists.root_ca_crl, "hex"), Buffer.from(lists.pck_crl, "hex")];
  const run = (t: number) => utils.verifyCertificateChain(chain[0], chain.slice(1), t, crls as never, constants.TRUSTED_ROOT_CA_DER as never);
  assert.doesNotThrow(() => run(now));
  assert.throws(() => run(now + 30 * 365 * 86400));
  assert.throws(() => run(now - 30 * 365 * 86400));
});

test("Intel's own list for another processor family: signature found, platform does not match", () => {
  // Issued a little after the first recording, so the clock moves to a time inside both lists.
  const at = Math.max(now, Math.floor(Date.parse(JSON.parse(other.tcb_info).issueDate) / 1000) + 60);
  const v = verifyTdx(quote1, { ...lists, ...other }, at);
  assert.equal(v.signature, "found");
  assert.equal(v.platform, "mismatch");
  assert.match(v.reason ?? "", /Fmspc/);
});

test("nonce: raw, hashed, wrong, one digit off", async () => {
  const rd = one.report.gateway_attestation.report_data;
  assert.equal(await nonceIn(rd, one.nonce), "raw");
  const off = one.nonce.slice(0, -1) + (one.nonce.endsWith("0") ? "1" : "0");
  assert.equal(await nonceIn(rd, off), null);
  const h = createHash("sha256").update(Buffer.from(one.nonce, "hex")).digest("hex");
  assert.equal(await nonceIn("00".repeat(32) + h, one.nonce), "sha256");
});

test("key binding: 32-byte key, padded address, hash of key, and refusals", async () => {
  const f1 = findReport(one.report);
  assert.equal((await keyIn(parseTdx(quote1).registers.reportData, f1.keys, one.nonce))?.key.field, "signing_address");
  const f2 = findReport(two.report);
  const hit = await keyIn(parseTdx(quote2).registers.reportData, f2.keys, null);
  assert.equal(hit?.key.value, two.report.signing_address.slice(2));
  assert.equal(await keyIn(parseTdx(quote2).registers.reportData, f1.keys, null), null);
  assert.equal(await keyIn("00".repeat(64), [{ field: "signing_key", value: "00".repeat(32) }], null), null, "an all-zero key never counts");
  assert.equal(await keyIn("0123456789abcdef".repeat(2) + "01234567" + "00".repeat(11) + "01" + "00".repeat(32), [{ field: "signing_address", value: "0123456789abcdef".repeat(2) + "01234567" }], null), null, "padding must be zero");
});

test("event log replays to the signed registers; a changed name or order does not", async () => {
  const log = two.report.attestation.evidence.event_log;
  const regs = parseTdx(quote2).registers;
  const ok = await readLog(log, null, regs);
  assert.equal(ok.replays, true);
  assert.equal(ok.composeMatches, null, "no description, no comparison");
  assert.equal((await readLog(log.replace('"app-id"', '"app-ix"'), null, regs)).replays, false);
  assert.equal((await readLog(JSON.stringify(JSON.parse(log).reverse()), null, regs)).replays, false);
});

test("an application description counts only when its hash is the logged one, and names its images only then", async () => {
  // A description of our own: the recorded one belongs to the service and is not repeated here.
  const image = `registry.example.org/app@sha256:${"a".repeat(64)}`;
  const text = JSON.stringify({ name: "example", docker_compose_file: `services:\n  app:\n    image: ${image}\n` });
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
  const log = JSON.stringify([{ imr: 3, event_type: 0x08000001, digest: "", event: "compose-hash", event_payload: hash }]);
  const regs = parseTdx(quote2).registers;
  const ok = await readLog(log, text, regs);
  assert.deepEqual([ok.composeMatches, ok.images], [true, [image]]);
  assert.equal(ok.replays, false, "it is not the log of the signed report");
  const changed = await readLog(log, `${text} `, regs);
  assert.deepEqual([changed.composeMatches, changed.images], [false, []]);
});

const answerOf = (json: unknown, status = 200) => async (url: string) => ({ url, status, json, bytes: 10, sha256: "00", ms: 5, via: "browser" as const });
const io = (over: Partial<CheckIo> = {}): CheckIo => ({
  now: () => now * 1000,
  random: () => fromHex(one.nonce),
  uuid: () => "00000000-0000-4000-8000-000000000000",
  fetchReport: answerOf(one.report),
  intelLists: async () => first,
  declaration: async () => null,
  repo: async (r) => ({ repo: r, exists: true, licence: "MIT", licenceFile: "LICENSE", pushedAt: null }),
  ...over,
});
const target = { host: "example.org", url: "https://example.org/report?nonce={nonce}", repo: "a/b" };

test("full check of a real answer", async () => {
  const r = await runCheck(target, io());
  assert.deepEqual(statesOf(r), { endpoint: "found", "intel-signature": "found", "platform-status": "found", "fresh-nonce": "found", "key-binding": "found", measurements: "not_checked", rebuild: "not_checked", source: "found", gpu: "not_checked" });
  assert.deepEqual(fromBits(bitsOf(r)), statesOf(r));
});

test("an old report shown again fails the nonce item only", async () => {
  const r = await runCheck(target, io({ random: () => new Uint8Array(32).fill(7) }));
  assert.equal(r.items["fresh-nonce"].state, "not_found");
  assert.equal(r.items["intel-signature"].state, "found");
});

test("declared measurements: equal, different, unreadable", async () => {
  const regs = parseTdx(quote1).registers;
  const d = { version: 1 as const, domain: "example.org", endpoints: ["https://example.org/r"], measurements: [{ mrtd: regs.mrtd, rtmr3: regs.rtmr3 }], repo: null, addresses: [] };
  assert.equal((await runCheck(target, io({ declaration: async () => d }))).items.measurements.state, "found");
  const other = { ...d, measurements: [{ mrtd: regs.mrtd, rtmr3: "0".repeat(96) }] };
  assert.equal((await runCheck(target, io({ declaration: async () => other }))).items.measurements.state, "mismatch");
  const down = await runCheck(target, io({ declaration: async () => { throw new Error("timeout"); } }));
  assert.equal(down.items.measurements.state, "not_checked");
});

test("nothing that was not checked is shown as checked", async () => {
  const only = (r: Awaited<ReturnType<typeof runCheck>>, allowed: Partial<States>) => {
    const s = statesOf(r);
    for (const i of CHECKLIST) assert.equal(s[i.id], allowed[i.id] ?? "not_checked", i.id);
  };
  const offline = async () => { throw new Error("offline"); };
  only(await runCheck(target, io({ fetchReport: offline, repo: offline })), {});
  only(await runCheck(target, io({ fetchReport: answerOf({}, 401), repo: offline })), {});
  only(await runCheck(target, io({ fetchReport: answerOf({ hello: 1 }), repo: offline })), { endpoint: "not_found" });
  only(await runCheck(target, io({ fetchReport: answerOf({ format: "https://x/sev-snp-guest/v2", body: "x" }), repo: offline })), { endpoint: "found" });
  only(await runCheck(target, io({ intelLists: offline, repo: offline })), { endpoint: "found" });
  const bad = structuredClone(one.report);
  bad.gateway_attestation.intel_quote = toHex(flip(quote1, 300));
  only(await runCheck(target, io({ fetchReport: answerOf(bad), repo: offline })), { endpoint: "found", "intel-signature": "mismatch" });
  only(await runCheck({ ...target, repo: null }, io({ fetchReport: offline })), {});
  only(await runCheck({ ...target, repo: null }, io({ fetchReport: answerOf({ hello: 1 }) })), { endpoint: "not_found" });
});

test("claims next to the quote are never believed", async () => {
  const lying = structuredClone(one.report) as typeof one.report & { verified?: boolean };
  lying.verified = true;
  lying.gateway_attestation.report_data = "ff".repeat(64);
  lying.gateway_attestation.request_nonce = "ff".repeat(32);
  const r = await runCheck(target, io({ fetchReport: answerOf(lying), random: () => new Uint8Array(32).fill(255) }));
  assert.equal(r.items["fresh-nonce"].state, "not_found");
});

test("result bits round trip for every state in every place", () => {
  const states: ItemState[] = ["not_checked", "found", "not_found", "mismatch"];
  for (let k = 0; k < 4 ** 4; k++) {
    const s = Object.fromEntries(CHECKLIST.map((c, i) => [c.id, states[(k >> (2 * (i % 4))) & 3]])) as States;
    assert.deepEqual(fromBits(toBits(s)), s);
    assert.equal(Object.values(tally(s)).reduce((a, b) => a + b), ITEM_COUNT);
  }
});

test("domains and declaration files", () => {
  for (const d of ["a.io", "cloud-api.near.ai", "x1.example.org"]) assert.ok(isDomain(d), d);
  for (const d of ["a", "localhost", "A.io", "-a.io", "a-.io", "a..io", ".a.io", "a.io.", "a_b.io", "a.io/x", `${"a".repeat(64)}.io`]) assert.ok(!isDomain(d), d);
  const d = { version: 1 as const, domain: "a.io", endpoints: ["https://a.io/r"], measurements: [{ rtmr0: "a".repeat(96), mrtd: "b".repeat(96) }], repo: "https://github.com/a/b", addresses: ["0x" + "1".repeat(40)] };
  const back = readDeclaration(JSON.parse(declarationFile(d)), "a.io");
  assert.ok(back.ok);
  assert.deepEqual(declarationHashes(back.value), declarationHashes(d), "register order does not change the hash");
  assert.ok(!readDeclaration({ ...d, domain: "b.io" }, "a.io").ok);
  assert.ok(!readDeclaration({ ...d, endpoints: ["http://a.io"] }, "a.io").ok);
  assert.ok(!readDeclaration([], "a.io").ok);
  assert.equal(compareMeasurements([], parseTdx(quote1).registers).state, "not_checked");
});

/* ---- Intel's two lists ---- */

test("one machine, two lists: up to date on the standard one, out of date on the newest, and the card says which is which", async () => {
  const a = await judgeQuote(quote1, first, now * 1000);
  assert.deepEqual([a.platform.state, a.standard.status, a.newest?.status], ["found", "UpToDate", "UpToDate"]);
  const b = await judgeQuote(quote2, second, now * 1000);
  assert.equal(b.verdict.signature, "found", "the signature item does not depend on the patch lists");
  assert.equal(b.platform.state, "found", "the item follows the standard list");
  assert.deepEqual([b.standard.number, b.standard.eventDate, b.standard.status], [20, "2025-08-12", "UpToDate"]);
  assert.deepEqual([b.newest!.number, b.newest!.eventDate, b.newest!.status, b.newest!.advisories.length], [22, "2026-08-11", "OutOfDate", 7]);
  assert.equal(b.platform.note, "Intel's standard list (number 20, event of 2025-08-12) gives this machine the status UpToDate. Intel's newest list (number 22, event of 2026-08-11) gives it the status OutOfDate and names 7 advisories. Debug mode is off.");
});

test("the newest list missing, altered, replaced by an older one, or with a forged list of rounds: not used, and the card says so", async () => {
  const cases: [string, IntelLists][] = [
    ["missing", { ...first, newest: null }],
    ["no rounds", { ...first, rounds: null }],
    ["older list passed off as the newest", { ...first, newest: first.collateral }],
    ["altered list", { ...first, newest: { ...first.newest!, tcb_info: first.newest!.tcb_info.replace("OutOfDate", "UpToDate") } }],
    ["altered rounds", { ...first, rounds: { ...first.rounds!, body: first.rounds!.body.replace("2026-08-11", "2026-08-12") } }],
    ["rounds from another signer", { ...first, rounds: { ...first.rounds!, chain: first.collateral.pck_crl_issuer_chain } }],
  ];
  for (const [name, l] of cases) {
    const r = await judgeQuote(quote1, l, now * 1000);
    assert.deepEqual([r.platform.state, r.newest?.status ?? null], ["found", null], name);
    assert.match(r.platform.note, /standard list \(number 20.*Intel's newest list (was not used|\(.*\) could not be applied): /, name);
    assert.equal(r.verdict.signature, "found", name);
  }
  await assert.rejects(readRounds(first.rounds!, lists.tcb_info_issuer_chain, (now + 400 * 86400) * 1000), /out of date/);
});

test("patch status wording follows the lists in every combination", () => {
  const v = (platform: "found" | "mismatch" | "not_checked", status: string | null, reason: string | null = null, debug = false) => ({ signature: "found" as const, platform, status, advisories: [], debug, reason });
  const says = (number: number, status: string | null, problem: string | null = null): ListSays => ({ number, eventDate: null, status, advisories: [], problem });
  const std = { verdict: v("found", "UpToDate"), says: says(20, "UpToDate") };
  assert.deepEqual(judgePlatform({ standard: std, newest: { verdict: v("found", "UpToDate"), says: says(20, "UpToDate") } }), { state: "found", note: "Intel's standard list (number 20, event date not read) gives this machine the status UpToDate. It is also Intel's newest list. Debug mode is off." });
  assert.equal(judgePlatform({ standard: { verdict: v("mismatch", "OutOfDate"), says: says(20, "OutOfDate") }, newest: { failed: "it could not be read" } }).state, "mismatch");
  const debug = judgePlatform({ standard: { verdict: v("mismatch", "UpToDate", "Debug mode is enabled", true), says: says(20, "UpToDate") }, newest: { failed: "x" } });
  assert.equal(debug.state, "mismatch");
  assert.match(debug.note, /Debug mode is on/);
});

/* ---- keys ---- */

test("our own random value handed back as a key is never a key", async () => {
  const nonce = one.nonce;
  const sha = createHash("sha256").update(Buffer.from(nonce, "hex")).digest("hex");
  const real = one.report.gateway_attestation.signing_address;
  const text = Buffer.from(nonce, "utf8").toString("hex");
  const tries: [string, string, string][] = [
    ["the value itself", real + nonce, nonce],
    ["its hash", real + sha, sha],
    ["the value, bound through its hash", real + sha, nonce],
    ["its first 20 bytes as an address", nonce.slice(0, 40) + "0".repeat(24) + nonce, nonce.slice(0, 40)],
    ["reversed", nonce.match(/../g)!.reverse().join("") + nonce, nonce.match(/../g)!.reverse().join("")],
    ["its text form, bound through a hash", createHash("sha256").update(nonce, "utf8").digest("hex") + nonce, text],
  ];
  for (const [name, rd, value] of tries) assert.equal(await keyIn(rd, [{ field: "public_key", value }], nonce), null, name);
  assert.equal((await keyIn(real + nonce, [{ field: "public_key", value: nonce }, { field: "signing_key", value: real }], nonce))?.key.field, "signing_key", "a real key next to it still counts");
  const echo = structuredClone(one.report) as unknown as { gateway_attestation: Record<string, unknown> };
  echo.gateway_attestation.signing_address = nonce;
  delete (echo as Record<string, unknown>).ohttp_attestation;
  const r = await runCheck(target, io({ fetchReport: answerOf(echo) }));
  assert.equal(r.items["fresh-nonce"].state, "found");
  assert.equal(r.items["key-binding"].state, "not_found");
  for (const v of ["ab".repeat(32), "00".repeat(20), "1234", `05${"0123456789abcdef".repeat(4)}`]) assert.ok(!looksLikeKey(v), v);
});

/* ---- what was looked for ---- */

test("a repository named in the answer is looked up; without one nobody looked, so nothing is called not found", async () => {
  const asked: string[] = [];
  const repo = async (r: string) => (asked.push(r), { repo: r, exists: true, licence: null, licenceFile: "LICENSE", pushedAt: null });
  const none = await runCheck({ ...target, repo: null }, io({ repo }));
  assert.equal(none.items.source.state, "not_checked");
  assert.deepEqual(asked, []);
  const naming = { ...structuredClone(one.report), provenance: { repo_url: "https://github.com/some/thing.git" } };
  const r = await runCheck({ ...target, repo: null }, io({ repo, fetchReport: answerOf(naming) }));
  assert.deepEqual(asked, ["some/thing"]);
  assert.equal(r.items.source.state, "found");
  assert.match(r.items.source.note, /does not recognise the licence's type/);
  assert.match(JSON.stringify(r.items.source.facts), /service's own statement/);
  const gone = await runCheck(target, io({ repo: async (x) => ({ repo: x, exists: false, licence: null, licenceFile: null, pushedAt: null }) }));
  assert.equal(gone.items.source.state, "not_found");
  const bare = await runCheck(target, io({ repo: async (x) => ({ repo: x, exists: true, licence: null, licenceFile: null, pushedAt: null }) }));
  assert.match(bare.items.source.note, /GitHub finds no licence file/);
  for (const [u, n] of [["https://github.com/a/b.git", "a/b"], ["https://github.com/a/b/", "a/b"], ["https://github.com/a/b/tree/main", null], ["https://github.com.evil.example/a/b", null], ["https://github.com/a/..", null]] as const) assert.equal(githubRepo(u), n, u);
});

test("measurements name what was compared and what was not", () => {
  const regs = parseTdx(quote1).registers;
  const only = judgeMeasurements([{ mrtd: regs.mrtd }], regs);
  assert.equal(only.state, "found");
  assert.equal(only.note, "Declared and equal to the signed ones: MRTD. Not declared, so not compared: RTMR0, RTMR1, RTMR2, RTMR3. MRTD alone covers what the machine starts with, not the application.");
  assert.deepEqual(compareMeasurements([{ mrtd: regs.mrtd }, { mrtd: regs.mrtd, rtmr3: regs.rtmr3 }], regs).equal, ["mrtd", "rtmr3"], "the fullest match counts");
  assert.equal(judgeMeasurements(null, regs).state, "not_checked");
  assert.equal(judgeMeasurements([], regs).state, "not_checked");
});
