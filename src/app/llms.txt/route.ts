import { BRAND, CHAIN, TOKEN } from "@/config/brand";
import { FEE_WALLET, LAUNCH, TRADE_FEE_PERCENT, launched } from "@/config/launch";
import { CONTRACT_FACTS, REGISTRY, registryLive, registrySentence } from "@/config/contracts";
import { SERVICES } from "@/config/services";
import { LIMITS, NOT_AFFILIATED, NOT_A_VERDICT } from "@/lib/copy";
import { CHECKLIST, STATE_LABEL } from "@/lib/evidence/checklist";

export const dynamic = "force-static";

export function GET() {
  const text = `# ${BRAND.name}

> ${BRAND.slogan}

${BRAND.description}
${NOT_A_VERDICT}

## Checklist 1 (${CHECKLIST.length} items)
${CHECKLIST.map((i, n) => `${n + 1}. ${i.title}: ${i.asks}`).join("\n")}
States: ${Object.values(STATE_LABEL).join(", ")}.

## Services read
${SERVICES.map((s) => `- ${s.host}: ${s.url}`).join("\n")}
${NOT_AFFILIATED}

## Contract
${CONTRACT_FACTS.name} on ${CHAIN.name} (chain id ${CHAIN.id}): ${registryLive() ? REGISTRY : "not deployed yet"}. ${registrySentence()}

## Token
${BRAND.symbol}: ${TOKEN.isLive ? BRAND.ca : "does not exist yet"}. Nothing on the site needs it.${launched() ? ` It trades in one Uniswap v4 pool with a ${TRADE_FEE_PERCENT}% fee on buys and sells, taken in ETH by AttestoryFees (${LAUNCH.fees}) for ${FEE_WALLET}. The liquidity position is burned.` : ""}

## Limits
${LIMITS.map((l) => `- ${l}`).join("\n")}

## Machine-readable
- ${BRAND.url}/api/proof
- ${BRAND.url}/api/services
- ${BRAND.url}/api/log
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
