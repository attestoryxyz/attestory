import { isAddress } from "@/config/brand";
import code from "@/lib/contracts/registry-facts.json";

/*
 * AttestoryRegistry on Robinhood Chain. After the deployment, put its address, block and transaction here (one place): every page,
 * /api/proof and llms.txt read them. Until then pages say "not deployed yet" and every write button stays disabled. Checks work
 * without the contract.
 *
 * Constructor arguments, fixed by this repository: checklist 1's item count and the keccak256 of its exact text
 * (src/lib/evidence/checklist.ts).
 */
export const DEPLOYED = {
  registry: "0x6241146c46339065c1e1de84538bc5f76ce2c6b6" as string,
  deployBlock: 145341808,
  deployTx: "0x62f5fc99b7abe816d0faaac690410a567ac29c99dce3a85e097a451231e0c5f0" as string,
};

/** Addresses whose reports are the team's. Reports by anyone else are shown in their own tab, with the address. */
export const TEAM_REPORTERS: string[] = ["0xb6635027a9492f035dc7406811f302cbfc4c4ee4"];

/** Local end-to-end runs (anvil on 127.0.0.1) may point the site at their own deployment. Ignored with any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const localRegistry = LOCAL_RPC ? (process.env.NEXT_PUBLIC_ATTESTORY_LOCAL_REGISTRY ?? "") : "";
const localTeam = LOCAL_RPC ? (process.env.NEXT_PUBLIC_ATTESTORY_LOCAL_TEAM ?? "") : "";

export const REGISTRY = (isAddress(localRegistry) ? localRegistry : DEPLOYED.registry).toLowerCase() as `0x${string}` | "";
export const registryLive = () => isAddress(REGISTRY);
const team = new Set([...TEAM_REPORTERS, ...(isAddress(localTeam) ? [localTeam] : [])].map((a) => a.toLowerCase()));
export const isTeam = (a: string) => team.has(a.toLowerCase());
export const TEAM: readonly string[] = [...team];
export const hasTeam = () => team.size > 0;

export const CONTRACT_FACTS = {
  name: "AttestoryRegistry",
  codeSha256: code.codeSha256,
  deployDataSha256: code.deployDataSha256,
  checklistHash: code.checklistHash,
  items: code.items,
} as const;

export const NOT_DEPLOYED = "The registry contract is written and tested but not deployed yet, so nothing can be declared, reported or answered on chain. Checks work without it.";

export const registrySentence = () => (registryLive() ? "The registry contract is deployed on Robinhood Chain; anyone can declare, report and read." : NOT_DEPLOYED);

/** What each role can do, exactly as the contract enforces it. */
export const POWERS: string[] = [
  "There is no owner, no admin, no fee, no pause and no upgrade. Nobody, including the team, can change or remove an entry.",
  "Anyone can declare for any domain. A declaration is the caller's statement; the site marks it as the service's own only when the domain lists that address in /.well-known/attestory.json.",
  "Anyone can file a report about any domain. It is stored under the reporter's address for good. The site looks up the team's reports by address and shows them first, everyone else's in a separate tab, with the address.",
  "Only an address that has declared for a domain can answer reports about that domain, at most eight times per report.",
  "Only the reporter can point an old report to a newer one. The old one stays readable.",
  "Anyone can publish a further checklist. A published checklist can never change.",
  "The contract has no function to take or return funds. Do not send ETH or tokens to it: they would be stuck there.",
];

/** Team transactions shown on /evidence once they exist: hash and what it shows. Gas is read from each receipt, never typed. */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [];
