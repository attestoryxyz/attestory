import { isAddress } from "@/config/brand";
import facts from "@/lib/contracts/launch-facts.json";

/*
 * The $ATTESTORY launch: one Uniswap v4 pool, ETH/ATTESTORY. The pool's own fee is 0; the hook AttestoryFees takes 3% of the ETH side
 * of every buy and sell. The liquidity position was minted to the burn address. Launched 25 Dec 2026; the token address is CA in brand.ts.
 */
export const LAUNCH = {
  opening: "0x9143a3fdA8E8B7C2b6Bdd6D180402A2bfc74399e" as string,
  fees: "0x238e78f8677288E7955931723c2d714cB23240Cc" as string,
  tx: "0x719ff608d1f08154cb971ef8e97c858bf765eaf49e24b7b09260ca360564167b" as string,
  block: 146412042,
  positionId: 4583335,
};

export const POOL_MANAGER = "0x8366a39CC670B4001A1121B8F6A443A643e40951";
export const FEE_WALLET = "0x5F26A7d59C06E9Fa9a969C42E3A089c5fc21De83";
/** The wallet that launches and makes the first buy. */
export const DEV_WALLET = "0x6b35c1cAd4748FA711C427DE9dcdcd803BD9a3E0";
export const FIRST_BUY = { eth: "0.1", tokens: "31,331,715", percent: "3.13%" } as const;
export const TRADE_FEE_PERCENT = 3;
export const OPENING_FDV_ETH = "2.9989";
export const LAUNCH_FACTS = facts;

export const launched = () => isAddress(LAUNCH.fees);
