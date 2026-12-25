import { fromHex, isHex } from "./bytes";
import { CHECKLIST, CHECKLIST_VERSION, STATE_BITS, STATE_LABEL, type ItemId, type ItemState } from "./checklist";
import { judgeMeasurements, type MeasurementSet } from "./declaration";
import type { ClaimedKey } from "./parse";
import { judgeKey, judgeNonce, judgeQuote, type IntelLists } from "./run";
import { collateralKey, parseTdx, REGISTER_NAMES, type Registers } from "./tdx";

/*
 * Reads an evidence file somebody else hands over. Nothing in it is believed: the raw report inside is verified again, and every
 * result that follows from the report is worked out again and compared with what the file says. What cannot be worked out (which
 * host answered, when, what its answer looked like, what GitHub said) is the word of whoever made the file, and is called that.
 */

/**
 * same: worked out again, same result. differs: the file says something its own report does not give. moved: Intel's lists changed
 * since, or could not be used then. open: could not be worked out now. statement: only the file's word.
 */
export type Outcome = "same" | "differs" | "moved" | "open" | "statement";
export type RecheckLine = { id: ItemId; file: ItemState; now: ItemState | null; outcome: Outcome; note: string };
export type Recheck = {
  host: string;
  checkedAt: string;
  /** altered: at least one line differs. unverified: the report was not verified. holds: everything that can be worked out again is the same. */
  verdict: "altered" | "unverified" | "holds";
  problems: string[];
  lines: RecheckLine[];
};

const bad = (why: string): never => {
  throw new Error(`That is not an evidence file of version 1: ${why}.`);
};
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/** Strict reader. Only the fields used below are kept, so nothing else in the file can reach a page. */
export function readEvidence(json: unknown) {
  if (!isObject(json) || json.schema !== "attestory-evidence/1") return bad("the schema is unknown");
  if (json.checklist !== CHECKLIST_VERSION) return bad("it uses another checklist");
  if (!text(json.host, 253) || !/^[a-z0-9.-]+$/i.test(json.host)) return bad("the host is unreadable");
  if (!text(json.checkedAt, 40) || Number.isNaN(Date.parse(json.checkedAt))) return bad("the time is unreadable");
  const by = json.answeredBy;
  if (by !== undefined && by !== null && (!text(by, 253) || !/^[a-z0-9.-]+$/i.test(by))) return bad("the host that answered is unreadable");
  const items = json.items;
  if (!isObject(items) || Object.keys(items).length !== CHECKLIST.length) return bad("it does not hold the nine items");
  const states = {} as Record<ItemId, ItemState>;
  for (const { id } of CHECKLIST) {
    const x = items[id];
    if (!isObject(x) || typeof x.state !== "string" || !Object.hasOwn(STATE_BITS, x.state)) return bad(`item ${id} is unreadable`);
    states[id] = x.state as ItemState;
  }
  const quote = json.quote === null ? null : typeof json.quote === "string" && json.quote.length < 200_000 && isHex(json.quote) ? json.quote : bad("the report is unreadable");
  const nonce = json.nonce === null ? null : typeof json.nonce === "string" && /^[0-9a-f]{64}$/.test(json.nonce) ? json.nonce : bad("the random value is unreadable");
  const key = (v: unknown): ClaimedKey => (isObject(v) && text(v.field, 60) && text(v.value, 134) && isHex(v.value) ? { field: v.field, value: v.value } : bad("a key is unreadable"));
  if (!Array.isArray(json.named) || json.named.length > 24) return bad("the list of keys is unreadable");
  const named = json.named.map(key);
  const registers = json.registers === null ? null : isObject(json.registers) ? (json.registers as Registers) : bad("the fingerprints are unreadable");
  const sets = json.declared === null ? null : Array.isArray(json.declared) && json.declared.length <= 20 && json.declared.every(isObject) ? (json.declared as MeasurementSet[]) : bad("the declaration is unreadable");
  const intel = isObject(json.intel) ? json.intel : null;
  const list = (v: unknown) => ({ number: isObject(v) && typeof v.number === "number" ? v.number : null, status: isObject(v) && text(v.status, 60) ? v.status : null });
  return { host: json.host, answeredBy: by as string | null | undefined, checkedAt: json.checkedAt, states, quote, nonce, named, key: json.key === null ? null : key(json.key), registers, declared: sets, intel: { standard: list(intel?.standard), newest: list(intel?.newest) } };
}

/* The notes on a card speak about a request and a host. A file can support neither, so its notes speak only about the file. */
async function fileNonce(regs: Registers, nonce: string) {
  const { state } = await judgeNonce(regs, nonce);
  return { state, note: `The random value written in the file is ${state === "found" ? "" : "not "}in the signed report data. Whether it was really chosen for that check is the file's word.` };
}

const FROM_REPORT = ["intel-signature", "platform-status", "fresh-nonce", "key-binding", "measurements"] as const;

export async function recheck(json: unknown, intelLists: (fmspc: string, ca: "platform" | "processor") => Promise<IntelLists>, nowMs: number): Promise<Recheck> {
  const f = readEvidence(json);
  const problems: string[] = [];
  const now: Partial<Record<ItemId, { state: ItemState; note: string }>> = {};
  let open: string | null = null;
  let sameStandard = false;
  if (Date.parse(f.checkedAt) > nowMs + 600_000) problems.push("The time of the check lies in the future.");

  // This site stops at a redirect to another host, so it never writes a report or a finding next to one.
  if (f.answeredBy && f.answeredBy.toLowerCase() !== f.host.toLowerCase().replace(/\.$/, "") && (f.quote || f.states.endpoint !== "not_checked")) problems.push(`The file says that another host, ${f.answeredBy}, gave the answer. This site never credits such an answer to ${f.host}.`);

  if (!f.quote) {
    for (const id of FROM_REPORT) now[id] = { state: "not_checked", note: "The file holds no Intel report, so nothing can support a result here." };
    if (f.registers || f.key) problems.push("The file names fingerprints or a key, but holds no report they could come from.");
  } else {
    const raw = fromHex(f.quote);
    let regs: Registers | null = null;
    let need: ReturnType<typeof collateralKey> | null = null;
    try {
      regs = parseTdx(raw).registers;
      need = collateralKey(raw);
    } catch {
      for (const id of FROM_REPORT) now[id] = { state: id === "intel-signature" ? "mismatch" : "not_checked", note: "The report in the file cannot be read." };
    }
    if (regs && need) {
      let judged: Awaited<ReturnType<typeof judgeQuote>> | null = null;
      try {
        judged = await judgeQuote(raw, await intelLists(need.fmspc, need.ca), nowMs);
      } catch {
        open = "Intel's lists could not be read just now.";
      }
      if (judged?.verdict.signature === "not_checked") open = `The report could not be verified just now: ${judged.verdict.reason ?? "no reason given"}.`;
      if (judged && !open) {
        const signed = judged.verdict.signature === "found";
        sameStandard = f.intel.standard.number === judged.standard.number;
        // The item follows the standard list alone, so the word a file gives for each list is compared on its own, round by round.
        for (const [name, said, again] of [["standard", f.intel.standard, judged.standard], ["newest", f.intel.newest, judged.newest]] as const)
          if (said.status && again?.status && said.number === again.number && said.status !== again.status) problems.push(`The word written in the file for Intel's ${name} list is not the one this report gets on that list.`);
        now["intel-signature"] = { state: judged.verdict.signature, note: signed ? "Verified again just now, up to Intel's root certificate." : `Does not verify: ${judged.verdict.reason ?? "no reason given"}.` };
        now["platform-status"] = judged.platform;
        const skipped = { state: "not_checked" as const, note: "Only judged when the signature verifies." };
        now["fresh-nonce"] = !signed ? skipped : f.nonce ? await fileNonce(regs, f.nonce) : { state: "not_checked", note: "The file holds no random value." };
        const key = signed ? await judgeKey(regs, f.named, f.nonce) : null;
        now["key-binding"] = key ?? skipped;
        now.measurements = !signed ? skipped : f.declared?.length ? judgeMeasurements(f.declared, regs) : { state: "not_checked", note: "The file holds no declared fingerprints, so there is nothing to compare the report with." };
        if (signed) {
          if (!f.registers || [...REGISTER_NAMES, "reportData" as const].some((n) => f.registers![n] !== regs![n])) problems.push("The fingerprints written in the file are not the ones inside its report.");
          if ((f.key?.value ?? null) !== (key?.key?.value ?? null)) problems.push("The key written in the file is not the one found inside its report.");
        } else if (f.registers || f.key) problems.push("The file names fingerprints or a key as verified, but its report does not verify.");
      }
    }
  }

  const lines = CHECKLIST.map(({ id }): RecheckLine => {
    const file = f.states[id];
    const line = (outcome: Outcome, note: string, state: ItemState | null = null): RecheckLine => ({ id, file, now: state, outcome, note });
    if (id === "rebuild" || id === "gpu") return file === "not_checked" ? line("same", "This site never checks this item.", "not_checked") : line("differs", "This site never checks this item, so it did not write this result.", "not_checked");
    if (id === "endpoint") return f.quote && file !== "found" ? line("differs", "The file holds a report, yet says that none was found.", "found") : line("statement", `Which address answered, and with what, cannot be worked out again from the file.${f.answeredBy === undefined ? " This file is from before the site recorded it, so it does not say which host answered after redirects." : ""}`);
    if (id === "source") return line("statement", "What GitHub said at that time cannot be worked out again from the file.");
    const n = now[id];
    if (!n) return line("open", open ?? "Not worked out.");
    if (n.state === file) return line("same", n.note, n.state);
    const moving = id === "platform-status" && !sameStandard;
    // A file made while Intel's lists were unreachable honestly says "not checked" for all of these.
    const silent = file === "not_checked" && f.states["intel-signature"] === "not_checked";
    return line(moving || silent ? "moved" : "differs", n.note, n.state);
  });
  for (const l of lines) if (l.outcome === "differs") problems.push(`${CHECKLIST.find((c) => c.id === l.id)!.title}: the file says "${STATE_LABEL[l.file].toLowerCase()}", its own content gives "${STATE_LABEL[l.now!].toLowerCase()}".`);
  const verified = now["intel-signature"]?.state === "found";
  return { host: f.host, checkedAt: f.checkedAt, verdict: problems.length ? "altered" : verified ? "holds" : "unverified", problems, lines };
}

/** Result bits of a file, for the comparison with a report on chain. */
export const fileBits = (json: unknown): bigint => {
  const { states } = readEvidence(json);
  return CHECKLIST.reduce((acc, item, i) => acc | (BigInt(STATE_BITS[states[item.id]]) << BigInt(2 * i)), BigInt(0));
};
