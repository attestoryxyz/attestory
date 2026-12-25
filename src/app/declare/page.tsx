import { PageHead } from "@/components/site/Chrome";
import { DeclareForm } from "@/components/registry/DeclareForm";
import { registrySentence } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/declare", title: "Declare a service | ATTESTORY", description: "Publish your report address and code fingerprints on your own domain, and record their hashes on Robinhood Chain." });

export default function DeclarePage() {
  return (
    <div className="wrap">
      <PageHead title="Declare a service" lede={`For whoever runs an enclave. Say where your report is and what your code measures as, so that checks have something to compare with. ${registrySentence()}`} />
      <DeclareForm />
    </div>
  );
}
