import Link from "next/link";
import { PageHead } from "@/components/site/Chrome";
import { Ago } from "@/components/ui/Ago";
import { Legend, Pie } from "@/components/ui/Evidence";
import { SharedKeys } from "@/components/ui/SharedKeys";
import { KindIcon } from "@/components/ui/ServiceIcon";
import { fromBits } from "@/lib/evidence/checklist";
import { KIND_LABEL } from "@/lib/evidence/parse";
import { NOT_AFFILIATED } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";
import { listWord } from "@/components/check/listWord";
import { board } from "@/lib/server/board";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ path: "/services", title: "Services with a card | ATTESTORY", description: "Public services that publish something about their enclaves, each read at the address shown. No score and no ranking." });

export default async function ServicesPage() {
  const b = await board();
  return (
    <div className="wrap">
      <PageHead title="Services" lede="Services that publish something about their enclaves at a public address. The order says nothing: there is no score and no ranking here." />
      <div className="grid-gap">
        <section className="card">
          <h2 className="mb-4 text-[20px]">How to read the slices</h2>
          <div className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
            <Pie states={fromBits(BigInt(0b00_01_00_10_01_01_11_01_01))} size={96} />
            <Legend />
          </div>
          <p className="mt-4 text-[14px] text-muted">One slice per checklist item, starting at the top and going right. The drawing above only shows the colours; it is not a service.</p>
        </section>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Listed services <span className="stage st-not_checked">{b.rows.length}</span></h2>
            <Link href="/check" className="card-link">Check another address</Link>
          </div>
          <table className="tbl" data-testid="services-table">
            <thead>
              <tr>
                <th>Service</th>
                <th className="!text-center">Evidence</th>
                <th className="hidden md:table-cell">Report</th>
                <th className="hidden lg:table-cell">Intel&apos;s word</th>
                <th className="hidden md:table-cell">Answer</th>
                <th>Checked</th>
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r) => (
                <tr key={r.id}>
                  <td className="!py-2">
                    <Link href={`/service/${r.id}`} className="cellname"><KindIcon kind={r.check?.kind ?? null} /> {r.host}</Link>
                    <span className="mt-1 hidden text-[13px] font-normal text-muted sm:block">{r.about}</span>
                  </td>
                  <td className="mid">{r.check ? <Pie states={fromBits(BigInt(r.check.bits))} size={32} /> : "—"}</td>
                  <td className="hidden md:table-cell">{r.check ? KIND_LABEL[r.check.kind] : "—"}</td>
                  <td className="hidden lg:table-cell">{r.check?.standard ? <><span className="block leading-[18px]">{listWord(r.check.standard)} <span className="soft">({r.check.standard.number})</span></span><span className="block leading-[18px]">{listWord(r.check.newest)}{r.check.newest ? <span className="soft"> ({r.check.newest.number})</span> : null}</span></> : <span className="soft">Not checked</span>}</td>
                  <td className="hidden md:table-cell">{r.check?.ms ? `${(r.check.ms / 1000).toFixed(1)} s` : "—"}</td>
                  <td className="soft">{r.check ? <Ago at={r.check.at} /> : "reading"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <SharedKeys rows={b.rows} />
          <p className="mt-4 text-[14px] text-muted">Intel&apos;s word: the machine&apos;s status on Intel&apos;s standard list, then on its newest list, each with the list&apos;s number.</p>
          <p className="mt-2 text-[14px] text-muted">{NOT_AFFILIATED} The server repeats these checks when somebody opens the site and the last one is older than 15 minutes.</p>
        </section>
      </div>
    </div>
  );
}
