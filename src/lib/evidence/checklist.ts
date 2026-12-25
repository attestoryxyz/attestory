/*
 * The public checklist, version 1. One list for every service, the same order everywhere (cards, the on-chain result bits, the
 * evidence file). An item never changes meaning inside a version: a new wording that changes what is checked is a new version.
 */

export const CHECKLIST_VERSION = 1;

/** On-chain value of each state (two bits per item, item 0 in the lowest bits). */
export const STATE_BITS = { not_checked: 0, found: 1, not_found: 2, mismatch: 3 } as const;
export type ItemState = keyof typeof STATE_BITS;

export const STATE_LABEL: Record<ItemState, string> = {
  found: "Evidence found",
  not_found: "Not found",
  mismatch: "Does not match",
  not_checked: "Not checked",
};

export type ItemId = "endpoint" | "intel-signature" | "platform-status" | "fresh-nonce" | "key-binding" | "measurements" | "rebuild" | "source" | "gpu";

export type ChecklistItem = { id: ItemId; title: string; short: string; asks: string; found: string; limits: string; where: string };

export const CHECKLIST: readonly ChecklistItem[] = [
  {
    id: "endpoint",
    title: "Public report endpoint",
    short: "Endpoint",
    asks: "Does a public https address answer with an enclave report, without an account or a key?",
    found: "The address answered over https and the answer holds a report in a format this checklist knows.",
    limits: "Any server can relay a report. This item says a report exists, not that this server runs inside the enclave.",
    where: "Your browser, directly when the service allows it, otherwise through the ATTESTORY server.",
  },
  {
    id: "intel-signature",
    title: "Intel TDX signature chain",
    short: "Signature",
    asks: "Is the report signed by a key that chains up to Intel's published root certificate, with nothing on the way revoked or expired?",
    found: "The quote signature, the quoting enclave and the certificates verify up to the pinned Intel SGX Root CA, and Intel's revocation lists were applied.",
    limits: "It proves which processor family signed the report and that its signed part was not changed since. Bytes outside the signed part are not covered. It says nothing about what the code inside does. Enclaves other than Intel TDX are listed as not checked.",
    where: "Your browser. Intel's certificates arrive through the ATTESTORY server because Intel does not allow browsers to read them from other sites; they are signed by Intel, so the server cannot alter them unnoticed.",
  },
  {
    id: "platform-status",
    title: "Platform patch status (TCB)",
    short: "Patch status",
    asks: "Does Intel's standard list call the machine up to date, is debug mode off, and what does Intel's newest list say?",
    found: "Intel's standard list gives this machine the status UpToDate, and the enclave is not in debug mode. The card also repeats what Intel's newest list says, with the number and event date of each list.",
    limits: "Intel's standard list commonly follows 12 months after a disclosure, so a machine can be up to date there and out of date on the newest list. The item then still reads evidence found, so read both lines on the card. Hardware enclaves have had vulnerabilities before and may have unknown ones.",
    where: "Your browser, from the same Intel data.",
  },
  {
    id: "fresh-nonce",
    title: "Fresh nonce",
    short: "Nonce",
    asks: "Was the report made for this request, or could it be an old one shown again?",
    found: "A random 32-byte value made in your browser for this check is inside the signed report data.",
    limits: "It proves the report is new. It does not prove that the machine that answered your browser is the one that made it.",
    where: "Your browser.",
  },
  {
    id: "key-binding",
    title: "Key bound to the report",
    short: "Key",
    asks: "Is the public key the service says it signs with written inside the signed report?",
    found: "A key or address named in the answer is inside the signed report data, apart from the random value sent with the request.",
    limits: "The report holds bytes, not labels: that they are a key is the service's word. This check does not use the service, so it does not see whether answers are really signed with that key.",
    where: "Your browser.",
  },
  {
    id: "measurements",
    title: "Measurements match the declaration",
    short: "Measurements",
    asks: "Do the code fingerprints in the report (MRTD and RTMR0 to RTMR3) equal the ones the service declares?",
    found: "Every fingerprint the service declares equals the one in the signed report. The card names the ones that were not declared.",
    limits: "Without a declaration in this site's file format nothing is compared, and the item reads not checked. A declaration may name only some fingerprints: MRTD alone covers what the machine starts with, not the application.",
    where: "Your browser. The declaration is read from /.well-known/attestory.json on the service's own domain.",
  },
  {
    id: "rebuild",
    title: "Build can be reproduced",
    short: "Rebuild",
    asks: "Can someone else build the same source and get the same fingerprints?",
    found: "Someone rebuilt the published source and got the fingerprints in the report, and published how.",
    limits: "This needs a build machine and a person. The site cannot do it, so automatic checks always read not checked here.",
    where: "Nowhere automatic. A reporter may record it on chain with their evidence.",
  },
  {
    id: "source",
    title: "Public source and licence",
    short: "Source",
    asks: "Is there a public source repository, and does it carry a licence?",
    found: "The repository answers publicly and GitHub finds a licence file in it. When GitHub does not recognise the licence's type, the card says so.",
    limits: "A public repository is not proof that this source is what runs. Only measurements plus a rebuild can show that. A licence file can also forbid reuse. When no repository is known, the item reads not checked.",
    where: "The ATTESTORY server asks GitHub's public API about the repository the answer names, or the one on file for the service. The card says which.",
  },
  {
    id: "gpu",
    title: "GPU evidence",
    short: "GPU",
    asks: "If a graphics processor does the work, is its own report signed by its maker?",
    found: "Reserved for a later version.",
    limits: "ATTESTORY has no in-browser check for GPU reports yet, so this item always reads not checked.",
    where: "Planned.",
  },
];

export const ITEM_COUNT = CHECKLIST.length;
export const itemIndex = (id: ItemId) => CHECKLIST.findIndex((i) => i.id === id);

export type States = Record<ItemId, ItemState>;

export function toBits(states: States): bigint {
  return CHECKLIST.reduce((acc, item, i) => acc | (BigInt(STATE_BITS[states[item.id]]) << BigInt(2 * i)), BigInt(0));
}

const BY_BITS = (Object.keys(STATE_BITS) as ItemState[]).sort((a, b) => STATE_BITS[a] - STATE_BITS[b]);
/** Reads a state out of result bits; items past the end read as not checked. */
export const stateAt = (bits: bigint, index: number): ItemState => BY_BITS[Number((bits >> BigInt(2 * index)) & BigInt(3))];
export const fromBits = (bits: bigint): States => Object.fromEntries(CHECKLIST.map((item, i) => [item.id, stateAt(bits, i)])) as States;

export function tally(states: States): Record<ItemState, number> {
  const out = { found: 0, not_found: 0, mismatch: 0, not_checked: 0 };
  for (const item of CHECKLIST) out[states[item.id]]++;
  return out;
}

/** The exact text whose keccak256 is stored on chain as the checklist's hash: id, title and question of every item. */
export const checklistText = () => JSON.stringify({ checklist: CHECKLIST_VERSION, items: CHECKLIST.map(({ id, title, asks, found, limits }) => ({ id, title, asks, found, limits })) });
