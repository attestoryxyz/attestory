import { PageHead } from "@/components/site/Chrome";
import { CaPill } from "@/components/site/CaPill";
import { BRAND, TOKEN, buyUrl, chartUrl, explorerAddress, explorerTx, LAUNCHPAD } from "@/config/brand";
import { DEV_WALLET, FEE_WALLET, FIRST_BUY, LAUNCH, OPENING_FDV_ETH, TRADE_FEE_PERCENT, launched } from "@/config/launch";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/token", title: `${BRAND.symbol} | ATTESTORY`, description: `The ${BRAND.symbol} token: its address, the 3% trading fee and where it goes, the burned liquidity, and the token features that are still a concept.` });

const CONCEPT: [string, string][] = [
  ["Scheduled checks", "Holding the token could let you pick services that are read again on a schedule."],
  ["Notice of changes", "Holding the token could get you a notice when a service's fingerprints change."],
  ["A mark next to your reports", "Reporters who hold the token could show that next to their address."],
];

const at = (address: string) => <a className="link mono break-all" href={explorerAddress(address)} target="_blank" rel="noreferrer">{address}</a>;

const FACTS: [string, React.ReactNode][] = [
  ["Supply", "1,000,000,000, fixed. The token has no owner and no way to make more."],
  ["Trading fee", `${TRADE_FEE_PERCENT}% of the ETH side of every buy and every sell. It cannot be changed.`],
  ["Fee contract", <span key="c">AttestoryFees, {at(LAUNCH.fees)}</span>],
  ["Fees go to", <span key="w">the project wallet {at(FEE_WALLET)}, fixed in the contract</span>],
  ["Liquidity", `Burned. Uniswap position ${LAUNCH.positionId} belongs to 0x000000000000000000000000000000000000dEaD, so nobody can take it out.`],
  ["Opening value", `${OPENING_FDV_ETH} ETH for the whole supply. That says nothing about its value later.`],
  ["First buy", <span key="b">{FIRST_BUY.tokens} {BRAND.ticker} ({FIRST_BUY.percent}) for {FIRST_BUY.eth} ETH, by the wallet that launched it: {at(DEV_WALLET)}</span>],
  ["Launch transaction", <a key="t" className="link mono break-all" href={explorerTx(LAUNCH.tx)} target="_blank" rel="noreferrer">{LAUNCH.tx}</a>],
];

export default function TokenPage() {
  return (
    <div className="wrap">
      <PageHead title={BRAND.symbol} lede={`${BRAND.symbol} is the ${BRAND.name} token on ${BRAND.chainName}. Nothing on this site needs it: checks, declarations, reports and answers work without it.`} />
      <div className="grid-gap">
        <section className="card">
          <h2 className="mb-3 text-[20px]">Address</h2>
          <CaPill testid="token-ca" />
          <p className="prose-p mt-3">{TOKEN.isLive ? "This is the only address. Compare it before you do anything with a token of this name." : "The token does not exist yet. Any token with this name today is not ours. The address will appear here first."}</p>
          {TOKEN.isLive ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <a className="btn btn-brand" href={buyUrl()} target="_blank" rel="noreferrer">Open on {LAUNCHPAD.name}</a>
              {chartUrl(BRAND.ca) ? <a className="btn btn-line" href={chartUrl(BRAND.ca)!} target="_blank" rel="noreferrer">Chart</a> : null}
            </div>
          ) : null}
        </section>
        {launched() ? (
          <section className="card" data-testid="token-facts">
            <h2 className="text-[20px]">How it trades</h2>
            <p className="prose-p mt-1">One Uniswap v4 pool, {BRAND.ticker} against ETH. Every line below can be read on the explorer.</p>
            <dl className="facts mt-3">{FACTS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="!font-normal">{v}</dd></div>)}</dl>
          </section>
        ) : null}
        <section className="card">
          <h2 className="card-title">Token features <span className="stage st-not_checked">Concept</span></h2>
          <p className="prose-p mt-1">None of this exists. It is what we are thinking about, and it may change or never come.</p>
          <dl className="facts mt-3">{CONCEPT.map(([k, v]) => <div key={k}><dt className="!text-[15px] !font-medium !text-ink">{k}</dt><dd className="!font-normal">{v}</dd></div>)}</dl>
        </section>
        <section className="card">
          <h2 className="text-[20px]">What stays free</h2>
          <p className="prose-p mt-1">Checking a service by hand will never need the token. The registry contract has no fee and does not know the token at all. The token never changes a result, and it buys no place on a card.</p>
        </section>
      </div>
    </div>
  );
}
