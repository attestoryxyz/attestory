import { allowPublic, tooMany } from "@/lib/guard";
import { chainStats, registryCounts } from "@/lib/server/chain";
import { publicError } from "@/lib/server/public-error";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/chain: newest Robinhood Chain blocks and the registry's own counters. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "chain", 60, 900))) return tooMany();
  const [chain, registry] = await Promise.all([chainStats().catch((e) => ({ error: publicError("chain", e) })), registryCounts().catch((e) => ({ error: publicError("registry", e) }))]);
  return ok({ chain, registry }, 5);
}
