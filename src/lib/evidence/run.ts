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
  url: string;
  status: number;
  json: unknown;
  bytes: number;
  sha256: string;
  ms: number;
  via: "browser" | "server";
};

/** `licence` is the type GitHub recognises; `licenceFile` is set whenever GitHub finds a licence file, recognised or not. */
export type RepoAnswer = { repo: string; exists: boolean; licence: string | null; licenceFile: string | null; pushedAt: string | null };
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

/**
 * Finds a named key inside the signed report data: as it is (32 bytes), as a zero-padded address (20 bytes), or its SHA-256.
 * Our own random value never counts: not itself, not a part or a hash of it, and not the half of the report data that holds it.
 */
export async function keyIn(reportData: string, keys: ClaimedKey[], nonce: string | null): Promise<{ key: ClaimedKey; how: string } | null> {
  const ours = nonce ? await madeFromNonce(nonce) : [];
  const halves = [reportData.slice(0, 64), reportData.slice(64, 128)].filter((h) => !ours.some((o) => o.includes(h)));
  if (ours.includes(reportData)) return null;
  const real = keys.filter((k) => looksLikeKey(k.value) && !ours.some((o) => o.includes(k.value) || k.value.includes(o)));
  for (const key of real) {
    if (key.value.length === 64 && halves.includes(key.value)) return { key, how: "the key itself" };
    if (key.value.length === 40 && halves.includes(key.value.padEnd(64, "0"))) return { key, how: "the address, padded with zeros" };
  }
  for (const key of real) {
    const h = toHex(await digest("SHA-256", fromHex(key.value)));
    if (halves.includes(h)) return { key, how: "the SHA-256 of the key" };
  }
  return null;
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
  const bound = await keyIn(regs.reportData, keys, nonce);
  if (bound) return { state: "found", key: bound.key, note: `The signed report data holds ${bound.how}.`, facts: [["Field in the answer", bound.key.field], ["Key", bound.key.value]] };
  if (keys.length === 0) return { state: "not_found", key: null, note: "The answer names no public key in a field this checklist knows." };
  return { state: "not_found", key: null, note: "None of the values the answer names as a key is a key inside the signed report data in a form this checklist knows. The random value we sent does not count as a key.", facts: [["Values named as keys", String(keys.length)]] };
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
      if (!r.exists) return set("source", { state: "not_found", note: `github.com/${repo} was looked up and does not answer publicly.`, facts });
      facts.push(["Last push", r.pushedAt ?? "—"], ["Licence file", r.licenceFile ?? "none found by GitHub"]);
      if (!r.licenceFile) return set("source", { state: "not_found", note: "The repository is public. GitHub finds no licence file in it.", facts });
      set("source", { state: "found", note: `${r.licence ? `Public repository with a licence file, recognised by GitHub as ${r.licence}.` : "Public repository with a licence file. GitHub does not recognise the licence's type, so read the file itself."} This does not show that this source is what runs.`, facts });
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

  const nonce = toHex(io.random(32));
  let answer: Answer;
  try {
    let url = target.url;
    if (target.pick) {
      const list = await io.fetchReport(target.pick.url);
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
    ["Read by", answer.via === "browser" ? "your browser, directly" : "the ATTESTORY server"],
    ["Answer", `HTTP ${answer.status}, ${answer.bytes.toLocaleString("en-US")} bytes, ${(answer.ms / 1000).toFixed(1)} s`],
    ["SHA-256 of the answer", answer.sha256],
  ];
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
    if (out.log.composeMatches !== null) regFacts.push(["Application description", out.log.composeMatches ? `matches the logged hash ${short(out.log.composeHash!, 10)}` : "does not match the logged hash"]);
  }
  try {
    const d = await io.declaration(target.host);
    out.declared = d ? d.measurements : null;
    set("measurements", { ...judgeMeasurements(out.declared, regs), facts: regFacts });
  } catch (e) {
    set("measurements", { state: "not_checked", note: `The declaration could not be read: ${why(e)}`, facts: regFacts });
  }
  return finish(true);
}

export const statesOf = (r: CheckResult): States => Object.fromEntries(CHECKLIST.map((i) => [i.id, r.items[i.id].state])) as States;
export const bitsOf = (r: CheckResult) => toBits(statesOf(r));

/** The exact text of an evidence file; its keccak256 is what a report stores on chain. */
export const evidenceText = (r: CheckResult) => `${JSON.stringify(r)}\n`;
