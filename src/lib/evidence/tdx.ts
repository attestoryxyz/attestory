import { Quote, QuoteVerifier, utils } from "@phala/dcap-qvl";
import { Buffer } from "buffer";
import { concat, digest, fromHex, toHex, utf8 } from "./bytes";

/*
 * Intel TDX quote verification, isomorphic (the same code runs in the browser and on the server). The library checks everything in
 * one call and stops at the first problem; this file finds out how far it got, so that each checklist item can say "not checked"
 * when the check for it never ran.
 */

export type Collateral = {
  pck_crl_issuer_chain: string;
  root_ca_crl: string;
  pck_crl: string;
  tcb_info_issuer_chain: string;
  tcb_info: string;
  tcb_info_signature: string;
  qe_identity_issuer_chain: string;
  qe_identity: string;
  qe_identity_signature: string;
};

export type Registers = { mrtd: string; rtmr0: string; rtmr1: string; rtmr2: string; rtmr3: string; reportData: string };
export const REGISTER_NAMES = ["mrtd", "rtmr0", "rtmr1", "rtmr2", "rtmr3"] as const;

export type Verdict = {
  signature: "found" | "mismatch" | "not_checked";
  platform: "found" | "mismatch" | "not_checked";
  /** Intel's status word (UpToDate, OutOfDate, …), when it was reached. */
  status: string | null;
  advisories: string[];
  debug: boolean;
  /** The library's own message for the step that failed. */
  reason: string | null;
};

export const parseTdx = (raw: Uint8Array) => {
  const quote = Quote.parse(Buffer.from(raw));
  const td = quote.report.asTd10();
  if (!td) throw new Error("The quote is not a TDX report");
  const registers: Registers = {
    mrtd: toHex(td.mrTd),
    rtmr0: toHex(td.rtMr0),
    rtmr1: toHex(td.rtMr1),
    rtmr2: toHex(td.rtMr2),
    rtmr3: toHex(td.rtMr3),
    reportData: toHex(td.reportData),
  };
  return { quote, registers, version: quote.header.version };
};

/** Which Intel lists this quote needs: the processor family code and the certificate authority, read from its own certificate. */
export function collateralKey(raw: Uint8Array): { fmspc: string; ca: "platform" | "processor" } {
  const { quote } = parseTdx(raw);
  const chain = utils.extractCerts(Buffer.from(quote.rawCertChain()));
  if (chain.length === 0) throw new Error("The quote carries no certificate chain");
  const fmspc = toHex(utils.getFmspc(utils.getIntelExtension(chain[0]))).toUpperCase();
  return { fmspc, ca: (utils as unknown as { getCertIssuer: (c: Buffer) => string }).getCertIssuer(chain[0]).includes("Platform") ? "platform" : "processor" };
}

/** Messages that mean "Intel's list judges this machine", raised after the certificates and signatures it depends on passed. */
const PLATFORM = /Fmspc mismatch|TCB status is invalid|No matching TCB level|TDX module|TDX component|SGX component|current TDX TCB|Unrecognized TCB|TDX TCB Info/i;
const ATTRIBUTES = /Debug mode|TD profiling|Reserved bits in TD|TD migration|SERVTD_EXT|SEPT_VE_DISABLE|mr service td/i;
/** Raised while matching the quoting enclave against Intel's list, before the quote's own signature is looked at. */
const QE_LEVEL = /^QE ISVSVN|No TCB levels found in QE/i;

export function verifyTdx(raw: Uint8Array, collateral: Collateral, nowSecs: number): Verdict {
  // The verifier reads pck_certificate_chain only after all of Intel's lists passed their own signature and date checks. Watching
  // that read tells "Intel's data could not be used" (nothing was checked) apart from "the quote failed".
  let reachedQuote = false;
  const watched = {
    ...collateral,
    get pck_certificate_chain() {
      reachedQuote = true;
      return null;
    },
  };
  const none: Verdict = { signature: "not_checked", platform: "not_checked", status: null, advisories: [], debug: false, reason: null };
  const run = (allowDebug: boolean) => QuoteVerifier.newProd().allowDebug(allowDebug).verify(Buffer.from(raw), watched as never, nowSecs);
  try {
    const v = run(false);
    return { ...none, signature: "found", platform: v.status === "UpToDate" ? "found" : "mismatch", status: v.status, advisories: [...v.advisory_ids], reason: null };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    if (!reachedQuote) return { ...none, reason };
    if (PLATFORM.test(reason)) return { ...none, signature: "found", platform: "mismatch", reason };
    if (QE_LEVEL.test(reason)) return { ...none, platform: "mismatch", reason };
    if (ATTRIBUTES.test(reason)) {
      let status: string | null = null;
      let advisories: string[] = [];
      try {
        const v = run(true);
        status = v.status;
        advisories = [...v.advisory_ids];
      } catch {
        // the attribute problem alone already decides the item
      }
      return { ...none, signature: "found", platform: "mismatch", status, advisories, debug: /Debug mode|TD profiling/i.test(reason), reason };
    }
    return { ...none, signature: "mismatch", reason };
  }
}

export type LogEvent = { imr: number; event_type: number; digest: string; event: string; event_payload: string };
const RUNTIME_EVENT = 0x08000001;

/** Replays an event log into the four runtime registers: each register is SHA-384 over its previous value and the next digest. */
export async function replayLog(events: LogEvent[]): Promise<string[]> {
  const regs = [0, 1, 2, 3].map(() => new Uint8Array(48));
  for (const e of events) {
    if (!(e.imr >= 0 && e.imr <= 3)) throw new Error("Unknown register in the event log");
    let d = fromHex(e.digest ?? "");
    if (e.event_type === RUNTIME_EVENT) {
      // For runtime events the digest is recomputed from the name and payload, so a wrong label cannot hide behind a right digest.
      const type = new Uint8Array(4);
      new DataView(type.buffer).setUint32(0, e.event_type, true);
      d = await digest("SHA-384", concat(type, utf8(":"), utf8(e.event), utf8(":"), fromHex(e.event_payload ?? "")));
    }
    if (d.length !== 48) {
      const padded = new Uint8Array(48);
      if (d.length > 48) throw new Error("Bad digest length");
      padded.set(d);
      d = padded;
    }
    regs[e.imr] = new Uint8Array(await digest("SHA-384", concat(regs[e.imr], d)));
  }
  return regs.map(toHex);
}

export type LogResult = { replays: boolean; events: number; composeHash: string | null; composeMatches: boolean | null; images: string[] };

/** Compares the event log and the application description that came with a quote to the registers in the signed quote. */
export async function readLog(eventLog: string, appCompose: string | null, registers: Registers): Promise<LogResult> {
  const events = JSON.parse(eventLog) as LogEvent[];
  if (!Array.isArray(events) || events.length > 2_000) throw new Error("Unreadable event log");
  const regs = await replayLog(events);
  const replays = regs.every((r, i) => r === registers[`rtmr${i}` as "rtmr0"]);
  const composeHash = events.find((e) => e.imr === 3 && e.event === "compose-hash")?.event_payload ?? null;
  const composeMatches = composeHash && appCompose ? toHex(await digest("SHA-256", utf8(appCompose))) === composeHash : null;
  const images = composeMatches && appCompose ? [...new Set([...appCompose.matchAll(/image:\s*\\?"?([\w./:-]+@sha256:[0-9a-f]{64})/g)].map((m) => m[1]))] : [];
  return { replays, events: events.length, composeHash, composeMatches, images };
}
