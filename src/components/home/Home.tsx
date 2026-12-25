"use client";

import type { Board } from "@/lib/server/board";
import { useJson } from "@/lib/useJson";
import { CardBanner } from "./Banners";
import { ServicesCard } from "./ServicesCard";
import { TrustCard } from "./TrustCard";
import { LowerLeft } from "./Lower";

/** The live part of the home page: one board, read once, shown in three cards. */
export function HomeBoard({ initial, intel, chain }: { initial: Board | null; intel: React.ReactNode; chain: React.ReactNode }) {
  const { data } = useJson<Board>("/api/services", initial?.rows.some((r) => !r.check || r.refreshing) ? 6_000 : 45_000, initial);
  return (
    <div className="grid-gap lg:grid-cols-2">
      <ServicesCard board={data} />
      {intel}
      {/* On phones the column dissolves, so the order is the reference's: chain card, blue banner, network card, then the articles. */}
      <div className="contents content-start lg:grid lg:grid-cols-1 lg:gap-4 lg:grid-rows-[auto_auto_auto_1fr]">
        <div className="order-1 lg:contents">{chain}</div>
        <div className="order-2 lg:hidden"><CardBanner /></div>
        <div className="order-4 lg:contents">
          <LowerLeft board={data} />
        </div>
      </div>
      <div className="order-3">
        <TrustCard board={data} />
      </div>
    </div>
  );
}
