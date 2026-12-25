import { fromHex, utf8 } from "./bytes";
import type { ItemState } from "./checklist";
import type { Collateral, Verdict } from "./tdx";

/*
 * Item 3, platform patch status. Intel publishes the same kind of list in numbered rounds and serves two of them: the standard one
 * and the newest one. Intel's documentation says the standard list commonly follows 12 months after a public disclosure, so the
 * two can disagree about one machine. Both are read, and the card says which list said what.
 */

/** The parts of Intel's data that differ between the standard and the newest list. */
export type PatchLists = Pick<Collateral, "tcb_info" | "tcb_info_signature" | "tcb_info_issuer_chain" | "qe_identity" | "qe_identity_signature" | "qe_identity_issuer_chain">;
export type SignedList = { body: string; signature: string; chain: string };

/** What one of Intel's lists says about one machine. */
export type ListSays = { number: number; eventDate: string | null; status: string | null; advisories: string[]; problem: string | null };

export const listNumber = (tcbInfo: string): number => {
  const n = (JSON.parse(tcbInfo) as { tcbEvaluationDataNumber?: unknown }).tcbEvaluationDataNumber;
  if (typeof n !== "number") throw new Error("Intel's list carries no number");
  return n;
};

const P256_KEY = fromHex("3059301306072a8648ce3d020106082a8648ce3d030107034200");

/** The public key of the first certificate in a PEM chain, when it is a P-256 key. */
function firstKey(chain: string): Uint8Array {
  const pem = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/.exec(chain)?.[1];
  if (!pem) throw new Error("no certificate");
  const der = Uint8Array.from(atob(pem.replace(/\s/g, "")), (c) => c.charCodeAt(0));
  for (let i = 0; i + P256_KEY.length + 65 <= der.length; i++) if (P256_KEY.every((b, k) => der[i + k] === b)) return der.slice(i, i + P256_KEY.length + 65);
  throw new Error("no P-256 key");
}

/**
 * Event dates per list number, from Intel's own signed list of rounds. `trustedChain` is the certificate chain that already verified
 * up to Intel's root while checking the quote; the list of rounds must be signed by the same certificate.
 */
export async function readRounds(list: SignedList, trustedChain: string, nowMs: number): Promise<Map<number, string>> {
  if (list.chain.trim() !== trustedChain.trim()) throw new Error("Intel's list of rounds is signed by another certificate");
  const key = await crypto.subtle.importKey("spki", firstKey(list.chain) as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromHex(list.signature) as BufferSource, utf8(list.body) as BufferSource);
  if (!good) throw new Error("the signature on Intel's list of rounds does not verify");
  const j = JSON.parse(list.body) as { id: string; issueDate: string; nextUpdate: string; tcbEvalNumbers: { tcbEvaluationDataNumber: number; tcbRecoveryEventDate: string }[] };
  if (j.id !== "TDX") throw new Error("Intel's list of rounds is for another kind of enclave");
  if (nowMs < Date.parse(j.issueDate) || nowMs > Date.parse(j.nextUpdate)) throw new Error("Intel's list of rounds is out of date");
  return new Map(j.tcbEvalNumbers.map((n) => [n.tcbEvaluationDataNumber, n.tcbRecoveryEventDate.slice(0, 10)]));
}

const MEANS: Record<string, string> = {
  UpToDate: "",
  OutOfDate: "",
  SWHardeningNeeded: " (up to date, but enclaves may need extra measures in software)",
  ConfigurationNeeded: " (up to date, but the machine may need other settings)",
  ConfigurationAndSWHardeningNeeded: " (up to date, but other settings and extra measures in software may be needed)",
  OutOfDateConfigurationNeeded: " (outdated, and other settings may be needed)",
};

export const named = (s: ListSays) => `number ${s.number}, ${s.eventDate ? `event of ${s.eventDate}` : "event date not read"}`;
const gives = (s: ListSays) =>
  s.status
    ? `the status ${s.status}${MEANS[s.status] ?? ""}${s.advisories.length ? ` and names ${s.advisories.length} ${s.advisories.length === 1 ? "advisory" : "advisories"}` : ""}`
    : `no accepted status: ${s.problem ?? "no reason given"}`;

export type PlatformInput = {
  standard: { verdict: Verdict; says: ListSays };
  /** The newest list, or why it could not be used. */
  newest: { verdict: Verdict; says: ListSays } | { failed: string };
};

/** Follows Intel's standard list and debug mode. What the newest list says never changes the state, but the note always repeats it. */
export function judgePlatform({ standard, newest }: PlatformInput): { state: ItemState; note: string } {
  const a = standard.says;
  const debug = standard.verdict.debug;
  const debugWords = debug ? " Debug mode is on, so the host machine can look inside this enclave." : standard.verdict.status && !standard.verdict.reason ? " Debug mode is off." : "";
  const first = `Intel's standard list (${named(a)}) gives this machine ${gives(a)}.`;
  const second =
    "failed" in newest
      ? ` Intel's newest list was not used: ${newest.failed}.`
      : newest.says.number === a.number
        ? " It is also Intel's newest list."
        : newest.verdict.platform === "not_checked"
          ? ` Intel's newest list (${named(newest.says)}) could not be applied: ${newest.verdict.reason ?? "no reason given"}.`
          : ` Intel's newest list (${named(newest.says)}) gives it ${gives(newest.says)}.`;
  const note = first + second + debugWords;
  return { state: standard.verdict.platform, note };
}
