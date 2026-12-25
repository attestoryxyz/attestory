import { BRAND } from "@/config/brand";
import { TEAM_REPORTERS } from "@/config/contracts";
import { declarationFile } from "@/lib/evidence/declaration";
import { OWN_DECLARATION } from "@/config/own";

export const dynamic = "force-static";

/* ATTESTORY's own declaration, in the form it asks of others. The site runs on an ordinary server, so it lists no fingerprints. */
export function GET() {
  return new Response(declarationFile({ version: 1, domain: BRAND.domain, ...OWN_DECLARATION, addresses: TEAM_REPORTERS.map((a) => a.toLowerCase()) }), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
}
