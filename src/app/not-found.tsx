import Link from "next/link";
import { PageHead } from "@/components/site/Chrome";

export default function NotFound() {
  return (
    <div className="wrap">
      <PageHead title="Nothing at this address" lede="This page does not exist. The services with a card are all in one list." />
      <div className="card">
        <Link href="/services" className="btn btn-brand">
          All services
        </Link>
      </div>
    </div>
  );
}
