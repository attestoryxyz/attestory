import { SERVICES } from "@/config/services";
import { BRAND } from "@/config/brand";

export type NavItem = { href: string; label: string; icon?: "home" | "check" | "services" | "list" | "declare" | "evidence"; tag?: string; children?: { href: string; label: string }[] };

/** Sidebar, main group. */
export const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/check", label: "Check", icon: "check" },
  { href: "/services", label: "Services", icon: "services", children: SERVICES.map((s) => ({ href: `/service/${s.id}`, label: s.host })) },
  { href: "/checklist", label: "Checklist", icon: "list" },
  { href: "/declare", label: "Declare", icon: "declare" },
  { href: "/evidence", label: "Evidence", icon: "evidence" },
];

/** Sidebar, "And more". */
export const MORE: NavItem[] = [
  { href: "/token", label: BRAND.symbol },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/evidence#sources", label: "Data sources" },
  { href: "/evidence#log", label: "Server log" },
];

export const FOOTER_LINKS = [
  { href: "/checklist", label: "Checklist" },
  { href: "/checklist#limits", label: "Limits" },
  { href: "/services", label: "Services" },
  { href: "/declare", label: "Declare" },
  { href: "/evidence", label: "Evidence" },
  { href: "/evidence#contract", label: "Contract" },
  { href: "/token", label: BRAND.symbol },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/api/proof", label: "/api/proof" },
  { href: "/llms.txt", label: "llms.txt" },
];

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/check", "/services", ...SERVICES.map((s) => `/service/${s.id}`), "/checklist", "/declare", "/evidence", "/token", "/roadmap"];
