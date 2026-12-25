import { CHAIN } from "@/config/brand";
import { registryLive } from "@/config/contracts";
import { ok } from "@/lib/server/respond";
import { healthNow } from "@/lib/server/health";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/*
 * GET /api/health: answers 200 while the server runs; chainId and latestBlock are null when the RPC does not answer. The container's
 * own health check asks this route, so it is not rate limited: whatever the number of requests, healthNow() reads once in 15 s.
 */
export async function GET() {
  const p = await healthNow();
  return ok({ ok: p.chainId === CHAIN.id, chainId: p.chainId, expectedChainId: CHAIN.id, latestBlock: p.block, registryDeployed: registryLive(), sharedStore: p.store === "ok", store: p.store, commit: process.env.SOURCE_COMMIT || process.env.NEXT_PUBLIC_COMMIT || null, proof: "/api/proof" }, 10);
}
