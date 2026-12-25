import { PageHead } from "@/components/site/Chrome";
import { FileCheck } from "@/components/evidence/FileCheck";
import { Changes, EvidenceTxs, Lookup, ServerLog } from "@/components/evidence/Live";
import { CHAIN, explorerAddress } from "@/config/brand";
import { CONTRACT_FACTS, POWERS, REGISTRY, registryLive, registrySentence } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/evidence", title: "Evidence | ATTESTORY", description: "Check an evidence file again, read the registry, see what our server read, and see what the contract allows." });

const SOURCES: [string, string][] = [
  ["Service reports", "Each listed service's own public address, shown on its card. Read directly by your browser when the service allows it, otherwise by our server."],
  ["Intel", "api.trustedservices.intel.com and certificates.trustedservices.intel.com. Passed on by our server and kept for at most one hour. Your browser checks Intel's signatures on them against the pinned root certificate."],
  ["Declarations", "/.well-known/attestory.json on the service's own domain, over https, without following redirects to other hosts."],
  ["Repositories", "api.github.com, for the licence and the last push. Asked at most once a day per repository and within one hourly budget, of which each visitor gets a small part. When GitHub does not answer, its last answer of the past week is shown with its time."],
  ["Robinhood Chain", `Chain id ${CHAIN.id}, public RPC endpoints, read through this site's relay first.`],
  ["Verifier", "@phala/dcap-qvl 0.7.5, the JavaScript version, Apache-2.0."],
];

export default function EvidencePage() {
  return (
    <div className="wrap">
      <PageHead title="Evidence" lede="The results that follow from a signed report can be worked out again without trusting us." />
      <div className="grid-gap">
        <section id="file-check" className="card scroll-mt-20">
          <h2 className="text-[20px]">Check an evidence file</h2>
          <p className="prose-p mb-4 mt-1">Load a file from somebody&apos;s check. Its hash is compared with the registry, and the report inside is verified again in your browser.</p>
          <FileCheck />
        </section>
        <section className="card">
          <h2 className="text-[20px]">Look up a domain in the registry</h2>
          <Lookup />
        </section>
        <section id="contract" className="card scroll-mt-20">
          <h2 className="text-[20px]">AttestoryRegistry</h2>
          <p className="prose-p mt-1">{registrySentence()}</p>
          <dl className="facts mt-3">
            <div><dt>Address</dt><dd className="mono">{registryLive() ? <a className="link" href={explorerAddress(REGISTRY)} target="_blank" rel="noreferrer">{REGISTRY}</a> : "Not deployed yet"}</dd></div>
            <div><dt>SHA-256 of the creation code</dt><dd className="mono">{CONTRACT_FACTS.codeSha256}</dd></div>
            <div><dt>Hash of checklist 1</dt><dd className="mono">{CONTRACT_FACTS.checklistHash}</dd></div>
          </dl>
          <h3 className="mt-5 text-[16px]">Who can do what</h3>
          <ul className="mt-2 grid gap-2 text-[15px]">{POWERS.map((p) => <li key={p} className="border-l-2 border-[var(--brand-ink)] pl-3">{p}</li>)}</ul>
        </section>
        <section className="card"><h2 className="text-[20px]">Team transactions</h2><EvidenceTxs /></section>
        <section id="changes" className="card scroll-mt-20"><h2 className="text-[20px]">Changes seen</h2><Changes /></section>
        <section id="sources" className="card scroll-mt-20">
          <h2 className="text-[20px]">Data sources</h2>
          <dl className="facts mt-3">{SOURCES.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="!font-normal">{v}</dd></div>)}</dl>
        </section>
        <section id="log" className="card scroll-mt-20"><h2 className="text-[20px]">What our server read</h2><ServerLog /></section>
      </div>
    </div>
  );
}
