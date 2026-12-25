import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACT_FACTS, DEPLOYED, EVIDENCE_TXS, POWERS, REGISTRY, TEAM_REPORTERS, registryLive } from "@/config/contracts";
import { FEE_WALLET, LAUNCH, TRADE_FEE_PERCENT } from "@/config/launch";
import { SERVICES } from "@/config/services";
import { allowPublic, tooMany } from "@/lib/guard";
import { LIMITS, NOT_AFFILIATED, NOT_A_VERDICT } from "@/lib/copy";
import { CHECKLIST, CHECKLIST_VERSION, checklistText } from "@/lib/evidence/checklist";
import { board } from "@/lib/server/board";
import { registryCounts } from "@/lib/server/chain";
import { publicError } from "@/lib/server/public-error";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

/* GET /api/proof: everything the site claims, with the address, hash or number that backs it. Nothing here is typed in by hand. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 400))) return tooMany();
  const [checks, counts] = await Promise.all([board().catch((e) => ({ error: publicError("checks", e) })), registryCounts().catch((e) => ({ error: publicError("registry", e) }))]);
  return ok(
    {
      project: BRAND.name,
      what: BRAND.description,
      note: NOT_A_VERDICT,
      affiliation: NOT_AFFILIATED,
      verifier: { library: "@phala/dcap-qvl 0.7.5 (JavaScript, Apache-2.0)", runs: "in the visitor's browser; the server runs the same code for the board", pinnedRoot: "Intel SGX Root CA" },
      checklist: { version: CHECKLIST_VERSION, keccak256: CONTRACT_FACTS.checklistHash, items: CHECKLIST.map((i) => ({ id: i.id, title: i.title, asks: i.asks })), text: checklistText() },
      services: SERVICES.map((s) => ({ host: s.host, url: s.url, repo: s.repo, repoNote: s.sourceNote })),
      checks,
      contract: { ...CONTRACT_FACTS, chain: { name: CHAIN.name, id: CHAIN.id }, deployed: registryLive(), address: REGISTRY || null, deployTx: DEPLOYED.deployTx || null, teamReporters: TEAM_REPORTERS, counts, powers: POWERS },
      token: { address: BRAND.ca, launchTx: LAUNCH.tx, launchBlock: LAUNCH.block, opening: LAUNCH.opening, feeContract: LAUNCH.fees, feePercent: TRADE_FEE_PERCENT, feeWallet: FEE_WALLET, liquidityPosition: LAUNCH.positionId, liquidityOwner: "0x000000000000000000000000000000000000dEaD" },
      evidenceTxs: EVIDENCE_TXS,
      limits: LIMITS,
      log: "/api/log",
    },
    15,
  );
}
