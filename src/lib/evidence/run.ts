import { CHECKLIST, CHECKLIST_VERSION, toBits, type ItemId, type ItemState, type States } from "./checklist";
import { keccak256 } from "viem";
import { digest, fromHex, toHex, utf8 } from "./bytes";
import { judgeMeasurements, type Declaration, type MeasurementSet } from "./declaration";
import { findReport, githubRepo, KIND_LABEL, type ClaimedKey, type ReportKind } from "./parse";
import { judgePlatform, listNumber, named as listName, readRounds, type ListSays, type PatchLists, type PlatformInput, type SignedList } from "./platform";
import { collateralKey, parseTdx, readLog, verifyTdx, type Collateral, type LogResult, type Registers, type Verdict } from "./tdx";

/*
 * One check from start to finish. Pure orchestration: every read goes through `io`, so the browser, the server and the tests run
 * the same steps. The rule for every item: its state starts as "not checked" and only a step that really ran may change it.
 */

export type Answer = {
  /** The address that really answered, after any redirect. */
  url: string;
  status: number;
  json: unknown;
  bytes: number;
  sha256: string;
  ms: number;
  via: "browser" | "server";
};

/** `licence` is the type GitHub recognises; `licenceFile` is set whenever GitHub finds a licence file, recognised or not. */
export type RepoAnswer = {
  repo: string;
  exists: boolean;
  licence: string | null;
  licenceFile: string | null;
  pushedAt: string | null;
  /** When GitHub said this, in seconds. `stale`: GitHub could not be asked again now, so this is its earlier answer. */
  readAt: number;
  stale?: true;
};
/** Intel's standard lists, its newest patch lists, and its signed list of rounds. The last two are null when they could not be read. */
export type IntelLists = { collateral: Collateral; newest: PatchLists | null; rounds: SignedList | null; readAt: number };

export type CheckIo = {
  now: () => number;
  random: (bytes: number) => Uint8Array;
  uuid: () => string;
  fetchReport: (url: string) => Promise<Answer>;
  intelLists: (fmspc: string, ca: "platform" | "processor") => Promise<IntelLists>;
  /** null: the domain has no declaration file. Throws when it could not be read. */
  declaration: (domain: string) => Promise<Declaration | null>;
  repo: (name: string) => Promise<RepoAnswer>;
  /** Called after each step so a page can show progress. */
  onStep?: (item: ItemId, r: ItemResult) => void;
};

/** `repo` null: the repository is taken from the answer when it names one. `repoFrom` says where a given one comes from. */
export type Target = { host: string; url: string; repo: string | null; repoFrom?: string; pick?: { url: string; list: string; id: string; where: string } };

export type ItemResult = { state: ItemState; note: string; facts?: [string, string][] };

export type CheckResult = {
  schema: "attestory-evidence/1";
  checklist: number;
  host: string;
  url: string;
  checkedAt: string;
  kind: ReportKind;
  via: "browser" | "server" | null;
  nonce: string | null;
  answer: { status: number; bytes: number; sha256: string; ms: number } | null;
  /** The host that answered after any redirect. A report from a host other than `host` is never read. Files from before 25 Dec 2026 lack it. */
  answeredBy: string | null;
  quote: string | null;
  registers: Registers | null;
  intel: { fmspc: string; ca: string; standard: ListSays | null; newest: ListSays | null } | null;
  /** Keys and addresses the answer names, and the one found inside the signed report. */
  named: ClaimedKey[];
  key: ClaimedKey | null;
  /** The fingerprint sets in the service's declaration file; null when there was no file or it was not read. */
  declared: MeasurementSet[] | null;
  log: LogResult | null;
  items: Record<ItemId, ItemResult>;
};

const short = (s: string, n = 16) => (s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);
/** Host of an address in one form, or null when it is not an address. */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}
const why = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

/** Does the signed report data carry the nonce, as it is or hashed? Both halves are looked at. */
export async function nonceIn(reportData: string, nonce: string): Promise<"raw" | "sha256" | "sha512" | null> {
  const halves = [reportData.slice(0, 64), reportData.slice(64, 128)];
  if (nonce.length === 64 && halves.includes(nonce)) return "raw";
  if (nonce.length === 128 && reportData === nonce) return "raw";
  for (const input of [fromHex(nonce), utf8(nonce)]) {
    if (halves.includes(toHex(await digest("SHA-256", input)))) return "sha256";
    if (reportData === toHex(await digest("SHA-512", input))) return "sha512";
  }
  return null;
}

/** Can this value be a key, an address or a key's hash at all? Lengths and prefixes only, plus a floor against filler bytes. */
export function looksLikeKey(value: string): boolean {
  const form = value.length === 40 || value.length === 64 || value.length === 128 || (value.length === 66 && /^0[23]/.test(value)) || (value.length === 130 && value.startsWith("04"));
  return form && new Set(value.match(/../g)).size >= 8;
}

/** Everything a server could make out of our random value and hand back as a "key". */
async function madeFromNonce(nonce: string): Promise<string[]> {
  const out = [nonce, (nonce.match(/../g) ?? []).reverse().join("")];
  for (const input of [fromHex(nonce), utf8(nonce)]) for (const alg of ["SHA-256", "SHA-384", "SHA-512"] as const) out.push(toHex(await digest(alg, input)));
  for (const input of [fromHex(nonce), utf8(nonce)]) out.push(keccak256(input).slice(2));
  return [...out, toHex(utf8(nonce))];
}

/** The halves of the report data that can hold a key, and a test for our own random value coming back in any form. */
async function keyPlaces(reportData: string, nonce: string | null) {
  const ours = nonce ? await madeFromNonce(nonce) : [];
  const halves = ours.includes(reportData) ? [] : [reportData.slice(0, 64), reportData.slice(64, 128)].filter((h) => !ours.some((o) => o.includes(h)));
  return { halves, isOurs: (v: string) => ours.some((o) => o.includes(v) || v.includes(o)) };
}

/** How a value sits in the report data: as it is (32 bytes), as a zero-padded address (20 bytes), or as its SHA-256. */
async function placeOf(halves: string[], value: string): Promise<string | null> {
  if (value.length === 64 && halves.includes(value)) return "the key itself";
  if (value.length === 40 && halves.includes(value.padEnd(64, "0"))) return "the address, padded with zeros";
  return halves.includes(toHex(await digest("SHA-256", fromHex(value)))) ? "the SHA-256 of the key" : null;
}

type Bound = { key: ClaimedKey; how: string };
/**
 * Sorts the keys an answer names by whether the signed report data holds them. Our own random value never counts: not itself, not a
 * part or a hash of it, and not the half of the report data that holds it.
 */
export async function sortKeys(reportData: string, keys: ClaimedKey[], nonce: string | null): Promise<{ bound: Bound[]; unbound: ClaimedKey[] }> {
  const { halves, isOurs } = await keyPlaces(reportData, nonce);
  const bound: Bound[] = [];
  const unbound: ClaimedKey[] = [];
  for (const key of keys) {
    if (isOurs(key.value)) continue;
    const how = looksLikeKey(key.value) ? await placeOf(halves, key.value) : null;
    if (how) bound.push({ key, how });
    else unbound.push(key);
  }
  // The key itself or its address is the plainest evidence, so it is named before a hash.
  bound.sort((a, b) => Number(a.how.startsWith("the SHA")) - Number(b.how.startsWith("the SHA")));
  return { bound, unbound };
}

export const keyIn = async (reportData: string, keys: ClaimedKey[], nonce: string | null): Promise<Bound | null> => (await sortKeys(reportData, keys, nonce)).bound[0] ?? null;

/** The wallet address that belongs to an uncompressed public key, or null for any other value. */
function addressOf(value: string): string | null {
  const raw = value.length === 130 && value.startsWith("04") ? value.slice(2) : value.length === 128 ? value : null;
  return raw ? keccak256(fromHex(raw)).slice(-40) : null;
}

/** Items 4 and 5 from the signed report data. The check and the evidence file reader both use these. */
export async function judgeNonce(regs: Registers, nonce: string): Promise<ItemResult> {
  const how = await nonceIn(regs.reportData, nonce);
  return {
    state: how ? "found" : "not_found",
    note: how ? `The random value sent with this request is in the signed report data${how === "raw" ? "" : ` (as its ${how.toUpperCase().replace("SHA", "SHA-")})`}.` : "The random value sent with this request is not in the signed report data in a form this checklist knows.",
    facts: [["Value sent", nonce], ["Signed report data", regs.reportData]],
  };
}

export async function judgeKey(regs: Registers, keys: ClaimedKey[], nonce: string | null): Promise<ItemResult & { key: ClaimedKey | null }> {
  const { bound, unbound } = await sortKeys(regs.reportData, keys, nonce);
  // A public key and its address say the same thing; when one of the two is signed, the other is not a stray value.
  const pair = (a: string, b: string) => addressOf(a) === b || addressOf(b) === a;
  const through = unbound.filter((k) => bound.some((b) => pair(k.value, b.key.value)));
  const loose = unbound.filter((k) => !through.includes(k));
  const line = (list: ClaimedKey[]) => list.map((k) => `${k.field} ${short(k.value, 8)}`).join("; ");
  const more: [string, string][] = [...(through.length ? [["Tied through its address", line(through)] as [string, string]] : []), ...(loose.length ? [["Not found in the signed data", line(loose)] as [string, string]] : [])];
  const names = [...new Set(loose.map((k) => k.field))].join(", ");
  const [first] = bound;
  if (first) {
    const rest = loose.length ? ` ${loose.length} other ${loose.length === 1 ? "value" : "values"} the answer names as keys ${loose.length === 1 ? "was" : "were"} not found in it in a form this checklist knows: ${names}.` : "";
    return { state: "found", key: first.key, note: `The signed report data holds ${first.how}.${rest}`, facts: [["Field in the answer", first.key.field], ["Key", first.key.value], ...more] };
  }
  if (keys.length === 0) return { state: "not_found", key: null, note: "The answer names no public key in a field this checklist knows." };
  return { state: "not_found", key: null, note: "None of the values the answer names as a key is a key inside the signed report data in a form this checklist knows. The random value we sent does not count as a key.", facts: [["Values named as keys", String(keys.length)], ...more] };
}

/** Runs the quote against Intel's standard lists (items 2 and 3) and its newest patch lists (item 3). */
export async function judgeQuote(quote: Uint8Array, lists: IntelLists, nowMs: number): Promise<{ verdict: Verdict; platform: { state: ItemState; note: string }; standard: ListSays; newest: ListSays | null }> {
  const secs = Math.floor(nowMs / 1000);
  const verdict = verifyTdx(quote, lists.collateral, secs);
  const says = (v: Verdict, number: number, dates: Map<number, string> | null): ListSays => ({ number, eventDate: dates?.get(number) ?? null, status: v.status, advisories: v.advisories, problem: v.reason });
  let dates: Map<number, string> | null = null;
  let newest: PlatformInput["newest"];
  try {
    // Until the standard lists verified, the certificate the list of rounds is compared with is not known to be Intel's.
    if (verdict.platform === "not_checked") throw new Error("the standard list was not reached");
    if (!lists.newest || !lists.rounds) throw new Error("it could not be read");
    dates = await readRounds(lists.rounds, lists.collateral.tcb_info_issuer_chain, nowMs);
    const number = listNumber(lists.newest.tcb_info);
    const last = Math.max(...dates.keys());
    if (number !== last) throw new Error(`Intel's newest round is number ${last}, but the list received is number ${number}`);
    const v = verifyTdx(quote, { ...lists.collateral, ...lists.newest }, secs);
    newest = { verdict: v, says: says(v, number, dates) };
  } catch (e) {
    newest = { failed: why(e) };
  }
  const standard = says(verdict, listNumber(lists.collateral.tcb_info), dates);
  const platform = verdict.platform === "not_checked" ? { state: "not_checked" as const, note: "Only judged after the signature verifies." } : judgePlatform({ standard: { verdict, says: standard }, newest });
  return { verdict, platform, standard, newest: "failed" in newest ? null : newest.says };
}

function signatureNote(v: Verdict): string {
  if (v.signature === "found") return "The quote verifies up to Intel's root certificate. Intel's revocation lists were applied.";
  if (v.signature === "mismatch") return `The quote does not verify: ${v.reason}.`;
  return `The quote was not checked: ${v.reason ?? "Intel's data was missing"}.`;
}

export async function runCheck(target: Target, io: CheckIo): Promise<CheckResult> {
  const at = new Date(io.now());
  const items = Object.fromEntries(CHECKLIST.map((i) => [i.id, { state: "not_checked", note: "No report to check." } satisfies ItemResult])) as Record<ItemId, ItemResult>;
  const set = (id: ItemId, r: ItemResult) => {
    items[id] = r;
    io.onStep?.(id, r);
  };
  const out: CheckResult = {
    schema: "attestory-evidence/1",
    checklist: CHECKLIST_VERSION,
    host: target.host,
    url: target.url,
    checkedAt: at.toISOString(),
    kind: "none",
    via: null,
    nonce: null,
    answer: null,
    answeredBy: null,
    quote: null,
    registers: null,
    intel: null,
    named: [],
    key: null,
    declared: null,
    log: null,
    items,
  };

  set("rebuild", { state: "not_checked", note: "Rebuilding needs a build machine and a person. The site does not do it." });
  set("gpu", { state: "not_checked", note: "No in-browser check for GPU reports exists here yet." });

  const readSource = async (repo: string, from: string): Promise<void> => {
    try {
      const r = await io.repo(repo);
      const facts: [string, string][] = [["Repository", `github.com/${r.repo}`], ["Where this link comes from", from]];
      if (r.readAt) facts.push(["GitHub was asked", new Date(r.readAt * 1000).toISOString()]);
      const old = r.stale ? " GitHub could not be asked again just now, so this is its earlier answer, from the time below." : "";
      if (!r.exists) return set("source", { state: "not_found", note: `github.com/${repo} was looked up and does not answer publicly.`, facts });
      facts.push(["Last push", r.pushedAt ?? "—"], ["Licence file", r.licenceFile ?? "none found by GitHub"]);
      if (!r.licenceFile) return set("source", { state: "not_found", note: `The repository is public. GitHub finds no licence file in it.${old}`, facts });
      set("source", { state: "found", note: `${r.licence ? `Public repository with a licence file, recognised by GitHub as ${r.licence}.` : "Public repository with a licence file. GitHub does not recognise the licence's type, so read the file itself."} This does not show that this source is what runs.${old}`, facts });
    } catch (e) {
      set("source", { state: "not_checked", note: `The repository could not be read: ${why(e)}` });
    }
  };
  let source: Promise<void> | null = target.repo ? readSource(target.repo, target.repoFrom ?? "Given with the address.") : null;
  /** Ends the check. Without a given repository and without one named in the answer nobody searched, so the item says that. */
  const finish = async (answered = false): Promise<CheckResult> => {
    if (source) await source;
    else set("source", { state: "not_checked", note: answered ? "No repository is on file for this address and the answer names none, so none was looked at." : "No repository is on file for this address, so none was looked at." });
    return out;
  };

  // A redirect can end at a service that has nothing to do with the host that was asked, and a report does not name a host.
  const asked = target.host.toLowerCase().replace(/\.$/, "");
  const moved = (a: Answer) => {
    const by = hostOf(a.url);
    return by === asked ? null : (by ?? "an unreadable address");
  };

  const nonce = toHex(io.random(32));
  let answer: Answer;
  try {
    let url = target.url;
    if (target.pick) {
      const list = await io.fetchReport(target.pick.url);
      const other = moved(list);
      if (other) {
        set("endpoint", { state: "not_checked", note: `The service's list was served by another host, ${other}, so nothing was picked from it.` });
        return finish();
      }
      const rows = (list.json as Record<string, unknown> | null)?.[target.pick.list];
      const row = Array.isArray(rows) ? rows.find((r) => JSON.stringify(r).includes(target.pick!.where)) : null;
      const id = row && typeof row === "object" ? (row as Record<string, unknown>)[target.pick.id] : null;
      if (typeof id !== "string") {
        set("endpoint", { state: "not_found", note: "The service's own list names no entry with an enclave report." });
        return finish();
      }
      url = url.replace("{pick}", encodeURIComponent(id));
    }
    if (url.includes("{nonce}")) out.nonce = nonce;
    url = url.replace("{nonce}", nonce).replace("{uuid}", io.uuid());
    out.url = url;
    answer = await io.fetchReport(url);
  } catch (e) {
    set("endpoint", { state: "not_checked", note: `The address could not be read: ${why(e)}` });
    return finish();
  }

  out.via = answer.via;
  out.answer = { status: answer.status, bytes: answer.bytes, sha256: answer.sha256, ms: Math.round(answer.ms) };
  const answerFacts: [string, string][] = [
    ["Address read", out.url],
    ...(answer.url && answer.url !== out.url && hostOf(answer.url) ? [["Redirected to", answer.url.slice(0, 600)] as [string, string]] : []),
    ["Read by", answer.via === "browser" ? "your browser, directly" : "the ATTESTORY server"],
    ["Answer", `HTTP ${answer.status}, ${answer.bytes.toLocaleString("en-US")} bytes, ${(answer.ms / 1000).toFixed(1)} s`],
    ["SHA-256 of the answer", answer.sha256],
  ];
  out.answeredBy = hostOf(answer.url);
  const other = moved(answer);
  if (other) {
    set("endpoint", { state: "not_checked", note: `${target.host} passed the request on to another host, ${other}. What that host answers is not credited to ${target.host}, so its answer was not examined. To check ${other}, paste its own address.`, facts: answerFacts });
    return finish();
  }
  if (answer.status === 401 || answer.status === 403) {
    set("endpoint", { state: "not_checked", note: `The address asks for an account or a key (HTTP ${answer.status}), so nothing could be read.`, facts: answerFacts });
    return finish();
  }
  const found = findReport(answer.json);
  out.kind = found.kind;
  out.named = found.keys;
  const named = found.repo ? githubRepo(found.repo.url) : null;
  if (!source && named) source = readSource(named, "Named in the answer that holds the report. It is the service's own statement.");
  if (found.kind === "none") {
    set("endpoint", { state: "not_found", note: answer.status >= 400 ? `The address answered HTTP ${answer.status} without a report.` : "The address answered, but no enclave report in a known format is in the answer.", facts: answerFacts });
    return finish(true);
  }
  set("endpoint", { state: "found", note: `The answer holds an enclave report in the ${KIND_LABEL[found.kind]} format.`, facts: answerFacts });

  if (found.kind !== "tdx" || !found.quote) {
    const note = `This version verifies Intel TDX reports only. ${KIND_LABEL[found.kind]} was recognised by its format, not verified.`;
    for (const id of ["intel-signature", "platform-status", "fresh-nonce", "key-binding", "measurements"] as const) set(id, { state: "not_checked", note });
    return finish(true);
  }

  out.quote = toHex(found.quote);
  let regs: Registers;
  let need: { fmspc: string; ca: "platform" | "processor" };
  try {
    regs = parseTdx(found.quote).registers;
    need = collateralKey(found.quote);
  } catch (e) {
    const note = `The quote could not be read: ${why(e)}.`;
    set("intel-signature", { state: "mismatch", note });
    for (const id of ["platform-status", "fresh-nonce", "key-binding", "measurements"] as const) set(id, { state: "not_checked", note });
    return finish(true);
  }

  let verdict: Verdict = { signature: "not_checked", platform: "not_checked", status: null, advisories: [], debug: false, reason: "Intel's lists could not be read" };
  let platform: { state: ItemState; note: string } = { state: "not_checked", note: "Only judged after the signature verifies." };
  let standard: ListSays | null = null;
  let newest: ListSays | null = null;
  let listsAt = 0;
  try {
    const lists = await io.intelLists(need.fmspc, need.ca);
    listsAt = lists.readAt;
    ({ verdict, platform, standard, newest } = await judgeQuote(found.quote, lists, io.now()));
  } catch (e) {
    verdict.reason = `Intel's lists could not be read (${why(e)})`;
  }
  out.intel = { ...need, standard, newest };
  set("intel-signature", {
    state: verdict.signature,
    note: signatureNote(verdict),
    facts: [["Processor family (FMSPC)", need.fmspc], ["Certificate authority", need.ca === "platform" ? "Intel SGX PCK Platform CA" : "Intel SGX PCK Processor CA"], ["Pinned root", "Intel SGX Root CA"]],
  });
  const row = (s: ListSays | null) => (s ? `${listName(s)}: ${s.status ?? s.problem ?? "—"}${s.advisories.length ? `. ${s.advisories.join(", ")}` : ""}` : "not used");
  set("platform-status", {
    ...platform,
    facts: [["Intel's standard list", row(standard)], ["Intel's newest list", row(newest)], ["Intel lists read", listsAt ? new Date(listsAt).toISOString() : "—"]],
  });

  // Everything below reads the quote's signed fields, so it only counts when the signature verified.
  if (verdict.signature !== "found") {
    const note = "Only judged when the signature verifies, because this value comes from the signed part of the report.";
    for (const id of ["fresh-nonce", "key-binding", "measurements"] as const) set(id, { state: "not_checked", note });
    return finish(true);
  }
  out.registers = regs;

  if (!out.nonce) set("fresh-nonce", { state: "not_checked", note: "This address takes no value from the visitor, so freshness could not be tested." });
  else set("fresh-nonce", await judgeNonce(regs, out.nonce));

  const { key, ...keyResult } = await judgeKey(regs, found.keys, out.nonce);
  out.key = key;
  set("key-binding", keyResult);

  if (found.eventLog) {
    try {
      out.log = await readLog(found.eventLog, found.appCompose, regs);
    } catch {
      out.log = null;
    }
  }
  const regFacts: [string, string][] = [["MRTD", regs.mrtd], ["RTMR0", regs.rtmr0], ["RTMR1", regs.rtmr1], ["RTMR2", regs.rtmr2], ["RTMR3", regs.rtmr3]];
  if (out.log) {
    regFacts.push(["Event log", `${out.log.events} entries, ${out.log.replays ? "replays to the signed registers" : "does not replay to the signed registers"}`]);
    if (out.log.composeHash || out.log.composeNote) regFacts.push(["Application hash in the log", out.log.composeHash ?? out.log.composeNote!]);
    if (out.log.composeMatches !== null) regFacts.push(["Application description", out.log.composeMatches ? `matches the logged hash ${short(out.log.composeHash!, 10)}` : "does not match the logged hash"]);
  }
  try {
    const d = await io.declaration(target.host);
    out.declared = d ? d.measurements : null;
    const judged = judgeMeasurements(out.declared, regs);
    set("measurements", { ...judged, facts: [...regFacts, ...(judged.facts ?? [])] });
  } catch (e) {
    set("measurements", { state: "not_checked", note: `The declaration could not be read: ${why(e)}`, facts: regFacts });
  }
  return finish(true);
}

export const statesOf = (r: CheckResult): States => Object.fromEntries(CHECKLIST.map((i) => [i.id, r.items[i.id].state])) as States;
export const bitsOf = (r: CheckResult) => toBits(statesOf(r));

/** The exact text of an evidence file; its keccak256 is what a report stores on chain. */
export const evidenceText = (r: CheckResult) => `${JSON.stringify(r)}\n`;
