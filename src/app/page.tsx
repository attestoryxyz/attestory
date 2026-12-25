import { CardBanner, LiveBanner } from "@/components/home/Banners";
import { ChainCard } from "@/components/home/ChainCard";
import { HomeBoard } from "@/components/home/Home";
import { IntelCard } from "@/components/home/IntelCard";
import { DarkBlock } from "@/components/home/Lower";
import { PageHead } from "@/components/site/Chrome";
import { BRAND } from "@/config/brand";
import { HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";
import { board, HOME_FMSPC } from "@/lib/server/board";
import { chainStats, registryCounts } from "@/lib/server/chain";
import { intelStats } from "@/lib/server/intel";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

/** What is ready within a moment goes into the first HTML; the rest arrives in the browser. */
const soon = <T,>(p: Promise<T>, ms = 900): Promise<T | null> => Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export default async function Home() {
  const [b, intel, chain] = await Promise.all([soon(board()), soon(intelStats(HOME_FMSPC)), soon(Promise.all([chainStats(), registryCounts()]))]);
  return (
    <div className="wrap">
      <PageHead title="Home" keep={false} />
      <p className="border-b border-line bg-surface px-4 py-4 text-[15px] lg:mb-4 lg:border-0 lg:bg-transparent lg:px-2 lg:py-0">{BRAND.slogan}</p>
      <div className="grid-gap">
        <div className="banner-row">
          <LiveBanner />
          <div className="hidden lg:block"><CardBanner /></div>
        </div>
        <HomeBoard initial={b} intel={<IntelCard initial={intel} />} chain={<ChainCard initial={chain ? { chain: chain[0], registry: chain[1] } : null} />} />
        <DarkBlock />
      </div>
    </div>
  );
}
