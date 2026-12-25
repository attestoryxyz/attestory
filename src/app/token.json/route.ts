import { BRAND } from "@/config/brand";

export const dynamic = "force-static";

/** What AttestoryToken.contractURI() points to (ERC-7572). The address is fixed in the token, so this route has to stay. */
export function GET() {
  return Response.json(
    {
      name: BRAND.name,
      symbol: BRAND.ticker,
      description: "The ATTESTORY token on Robinhood Chain. Checks, declarations, reports and answers on attestory.xyz work without it. Its Uniswap v4 pool charges 3% on buys and sells.",
      image: `${BRAND.url}/brand/token.webp`,
      external_link: BRAND.url,
      // Trading sites look for these names at the top level.
      website: BRAND.url,
      x: BRAND.x,
      twitter: BRAND.x,
      telegram: "",
      github: BRAND.github,
      links: { website: BRAND.url, x: BRAND.x, github: BRAND.github },
    },
    { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" } },
  );
}
