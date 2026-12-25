import Link from "next/link";
import { JsonLd } from "@/components/site/JsonLd";
import { PageHead } from "@/components/site/Chrome";
import { Legend } from "@/components/ui/Evidence";
import { CONTRACT_FACTS } from "@/config/contracts";
import { LIMITS } from "@/lib/copy";
import { CHECKLIST, CHECKLIST_VERSION } from "@/lib/evidence/checklist";
import { faqLd, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/checklist", title: "The checklist | ATTESTORY", description: "Nine items, the same for every service: what is asked, what counts as evidence, and what each item cannot show." });

const FAQ = [
  { q: "Is a card with nine found items a promise that the service can be trusted?", a: "No. It says nine pieces of evidence were found at that moment. What the measured code does, and whether you trust its authors, is a separate question." },
  { q: "Why is there no score?", a: "A number would mix things that cannot be added up. A missing licence and a broken signature are not the same kind of fact." },
  { q: "What if a service says its card is wrong?", a: "It can publish a declaration on its own domain, declare the same address in the registry, and answer the report there. The report and the answer stay side by side." },
  { q: "Who can write reports?", a: "Anyone with a wallet. The site shows the team's reports first and all others in their own tab, each with its address." },
  { q: "Does a check use or test the service itself?", a: "No. It reads the public report address with ordinary GET requests, for one listed service after reading its public list of models, and one declaration file on the same domain." },
];

export default function ChecklistPage() {
  return (
    <div className="wrap">
      <JsonLd data={faqLd(FAQ)} />
      <PageHead title="The checklist" lede={`Version ${CHECKLIST_VERSION}. One list for every service, always in this order. An item never changes meaning inside a version.`} />
      <div className="grid-gap">
        <section className="card">
          <h2 className="mb-4 text-[20px]">Four words, nothing else</h2>
          <Legend />
        </section>
        {CHECKLIST.map((i, n) => (
          <section key={i.id} id={i.id} className="card scroll-mt-20" data-reveal>
            <div className="flex items-center gap-3">
              <span className="num">{n + 1}</span>
              <h2 className="text-[20px] sm:text-[22px]">{i.title}</h2>
            </div>
            <p className="mt-3 text-[16px] font-medium">{i.asks}</p>
            <dl className="facts mt-3">
              <div><dt>Counts as found when</dt><dd className="!font-normal">{i.found}</dd></div>
              <div><dt>What it cannot show</dt><dd className="!font-normal">{i.limits}</dd></div>
              <div><dt>Where it runs</dt><dd className="!font-normal">{i.where}</dd></div>
            </dl>
          </section>
        ))}
        <section id="limits" className="card scroll-mt-20">
          <h2 className="text-[20px]">Limits of the whole thing</h2>
          <ul className="mt-3 grid gap-3">
            {LIMITS.map((l) => <li key={l} className="border-l-2 border-[var(--missing)] pl-3 text-[15px]">{l}</li>)}
          </ul>
        </section>
        <section className="card">
          <h2 className="text-[20px]">Questions</h2>
          {FAQ.map((f) => (
            <details key={f.q} className="border-t border-line py-3 first:border-t-0">
              <summary className="cursor-pointer text-[16px] font-medium">{f.q}</summary>
              <p className="prose-p mt-2">{f.a}</p>
            </details>
          ))}
        </section>
        <section className="card">
          <h2 className="text-[20px]">Fixed by its hash</h2>
          <p className="prose-p mt-1">The registry contract stores the keccak256 of this list&apos;s exact text as checklist 1, so a report can never be read against a changed list. The text is in <a className="link" href="/api/proof">/api/proof</a>. See also the <Link className="link" href="/evidence#contract">contract</Link>.</p>
          <p className="mono mt-3">{CONTRACT_FACTS.checklistHash}</p>
        </section>
      </div>
    </div>
  );
}
