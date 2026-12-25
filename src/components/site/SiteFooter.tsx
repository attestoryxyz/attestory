import Link from "next/link";
import { BRAND } from "@/config/brand";
import { FOOTER_LINKS } from "@/config/nav";
import { NOT_AFFILIATED } from "@/lib/copy";

export function SiteFooter() {
  return (
    <footer className="wrap px-4 pb-12 pt-10 lg:px-0 lg:pt-[70px]">
      <ul className="grid grid-cols-2 gap-x-6 gap-y-3 text-[14px] font-medium text-muted sm:grid-cols-3 lg:flex lg:flex-wrap lg:justify-between">
        {FOOTER_LINKS.map((l) => (
          <li key={l.href}>
            {l.href.startsWith("/api") || l.href.endsWith(".txt") ? (
              <a href={l.href} className="hover:text-brandink">
                {l.label}
              </a>
            ) : (
              <Link href={l.href} className="hover:text-brandink">
                {l.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-6 max-w-[760px] text-[14px] text-muted">{NOT_AFFILIATED}</p>
      <p className="mt-3 text-[14px] text-muted">Copyright 2026 {BRAND.name}</p>
    </footer>
  );
}
