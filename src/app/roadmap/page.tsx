import { PageHead } from "@/components/site/Chrome";
import { registryLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/roadmap", title: "Roadmap | ATTESTORY", description: "What works today and what is planned, without dates." });

const NOW = [
  "Intel TDX reports verified in the browser, up to Intel's root certificate, with revocation and patch lists.",
  "Fresh nonce, key binding and code fingerprints read from the signed report.",
  "Cards for public services, listed by address, refreshed when somebody opens the site.",
  "Evidence files: load one, and the results that follow from its raw report are worked out again.",
  ...(registryLive() ? ["Registry on Robinhood Chain: anyone can declare, file a report, or answer one."] : []),
];
const PLANNED: [string, string][] = [
  ["GPU reports", "Verify the reports of graphics processors in the browser, so that item can say more than not checked."],
  ["More enclave types", "AMD SEV-SNP and AWS Nitro. Today they are recognised by their format and left not checked."],
  ["Checks on a schedule", "Read every listed service at fixed times instead of when somebody visits."],
  ["Verification inside the contract", "Let the contract verify a report itself, so that a result no longer rests on the reporter's word."],
];

export default function RoadmapPage() {
  return (
    <div className="wrap">
      <PageHead title="Roadmap" lede="Two lists: what you can use now, and what is only planned. There are no dates." />
      <div className="grid-gap lg:grid-cols-2">
        <section className="card">
          <h2 className="card-title">Works today <span className="stage st-found">Now</span></h2>
          <ul className="steps mt-3">{NOW.map((n) => <li key={n} className="py-3">{n}</li>)}</ul>
        </section>
        <section className="card">
          <h2 className="card-title">Not built yet <span className="stage st-not_checked">Planned</span></h2>
          <ul className="steps mt-3">
            {registryLive() ? null : <li className="py-3"><span>Registry on Robinhood Chain<span className="block text-[14px] font-normal text-muted">Declarations, reports and answers. The contract is written and tested, and waits for its deployment.</span></span></li>}
            {PLANNED.map(([t, d]) => <li key={t} className="py-3"><span>{t}<span className="block text-[14px] font-normal text-muted">{d}</span></span></li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
