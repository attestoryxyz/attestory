import { PageHead } from "@/components/site/Chrome";
import { CaPill } from "@/components/site/CaPill";
import { BRAND, TOKEN, buyUrl, chartUrl, LAUNCHPAD } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/token", title: `${BRAND.symbol} | ATTESTORY`, description: `The ${BRAND.symbol} token: its address once it exists, and the token features that are still a concept.` });

const CONCEPT: [string, string][] = [
  ["Scheduled checks", "Holding the token could let you pick services that are read again on a schedule."],
  ["Notice of changes", "Holding the token could get you a notice when a service's fingerprints change."],
  ["A mark next to your reports", "Reporters who hold the token could show that next to their address."],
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
