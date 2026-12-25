import { Checker } from "@/components/check/Checker";
import { PageHead } from "@/components/site/Chrome";
import { serviceById } from "@/config/services";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/check", title: "Check an enclave report | ATTESTORY", description: "Pick a listed service or paste a report address. Intel TDX reports are verified in your browser, up to Intel's root certificate." });

export default async function CheckPage({ searchParams }: { searchParams: Promise<{ run?: string; url?: string }> }) {
  const q = await searchParams;
  const run = typeof q.run === "string" && serviceById(q.run) ? q.run : null;
  const url = typeof q.url === "string" ? q.url.slice(0, 2048) : null;
  return (
    <div className="wrap">
      <PageHead title="Check" lede="Reads one report address, verifies what can be verified here, and says for each item what was found and what was not checked. No wallet needed." />
      <Checker key={`${run}|${url}`} run={run} url={url} />
    </div>
  );
}
