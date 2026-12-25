import { notFound } from "next/navigation";
import { ServiceView } from "@/components/check/ServiceView";
import { PageHead } from "@/components/site/Chrome";
import { serviceById } from "@/config/services";
import { pageMeta } from "@/lib/seo";
import { rows, sameKey } from "@/lib/server/snapshot";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: P) {
  const { id } = await params;
  const s = serviceById(id);
  if (!s) return {};
  return pageMeta({ path: `/service/${id}`, title: `${s.host}: enclave evidence | ATTESTORY`, description: `What ${s.host} publishes about its enclave, item by item, with the time of the last check. Not affiliated.` });
}

export default async function ServicePage({ params }: P) {
  const { id } = await params;
  const s = serviceById(id);
  if (!s) notFound();
  const all = (await rows()).map((r) => r.row);
  const row = all.find((r) => r?.id === id) ?? null;
  return (
    <div className="wrap">
      <PageHead title={s.host} crumb={{ href: "/services", label: "Services" }} />
      <ServiceView service={s} last={row?.result ?? null} same={sameKey(all, id)} />
    </div>
  );
}
