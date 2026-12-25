import type { Metadata } from "next";
import { CollectPanel } from "@/components/launch/CollectPanel";
import { PageHead } from "@/components/site/Chrome";
import { localOnly } from "@/lib/localOnly";

export const metadata: Metadata = { title: "Collect fees (local only)", robots: { index: false, follow: false } };

export default async function CollectPage() {
  await localOnly();
  return (
    <div className="wrap">
      <PageHead title="Collect trading fees" lede="Owner tool on this machine only. Sends the 3% trading fees, which are always ETH, to the fee wallet. Any wallet may do this; the ETH can go nowhere else." />
      <CollectPanel />
    </div>
  );
}
