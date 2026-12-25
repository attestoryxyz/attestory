"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MORE, NAV } from "@/config/nav";
import { SERVICES } from "@/config/services";
import { CHECKLIST } from "@/lib/evidence/checklist";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CloseIcon, MenuIcon, SearchIcon } from "./Icons";
import { LogoLink, NavList, Socials, ThemeButton } from "./Sidebar";
import { useFocusTrap } from "./useFocusTrap";

const SearchContext = createContext<() => void>(() => undefined);

type Hit = { group: string; label: string; note?: string; href: string };
const ALL: Hit[] = [
  ...SERVICES.map((s) => ({ group: "Services", label: s.host, note: s.about, href: `/service/${s.id}` })),
  ...CHECKLIST.map((i) => ({ group: "Checklist items", label: i.title, note: i.asks, href: `/checklist#${i.id}` })),
  ...[...NAV, ...MORE].map((n) => ({ group: "Pages", label: n.label, href: n.href })),
];

function SearchDialog({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  useFocusTrap(box, true, onClose);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    const url: Hit[] = /^https:\/\/\S+$/i.test(q.trim()) ? [{ group: "Check an address", label: q.trim(), href: `/check?url=${encodeURIComponent(q.trim())}` }] : [];
    return [...url, ...ALL.filter((h) => !t || `${h.label} ${h.note ?? ""}`.toLowerCase().includes(t))].slice(0, 14);
  }, [q]);
  const go = (h?: Hit) => {
    if (!h) return;
    onClose();
    router.push(h.href);
  };
  return createPortal(
    <div className="modal top" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label="Search" className="modal-box !max-w-[560px]" data-testid="search-dialog">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <SearchIcon size={18} />
          <input
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none"
            placeholder="A service, an item, or an https address"
            aria-label="Search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setAt((n) => (n + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % Math.max(1, hits.length));
              }
              if (e.key === "Enter") go(hits[at]);
            }}
          />
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={16} />
          </button>
        </div>
        <div className="max-h-[56vh] overflow-y-auto p-2">
          {hits.length === 0 ? <p className="p-4 text-muted">Nothing by that name. Paste a full https address to check it.</p> : null}
          {hits.map((h, i) => (
            <div key={`${h.href}${h.label}`}>
              {i === 0 || hits[i - 1].group !== h.group ? <p className="px-2 pb-1 pt-3 text-[13px] font-medium text-muted">{h.group}</p> : null}
              <button type="button" onClick={() => go(h)} onPointerMove={() => setAt(i)} className={`block w-full rounded-md px-2 py-2 text-left ${i === at ? "bg-[var(--hover)]" : ""}`}>
                <span className="block break-all font-medium">{h.label}</span>
                {h.note ? <span className="block text-[13px] text-muted">{h.note}</span> : null}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function MobileMenu({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, true, onClose);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  return createPortal(
    <div ref={box} role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-[60] overflow-y-auto bg-[var(--bg)] px-4 pb-8" data-testid="mobile-menu" style={{ animation: "fade 150ms" }}>
      <div className="flex h-16 items-center justify-between">
        <LogoLink onClick={onClose} />
        <span className="flex">
          <ThemeButton />
          <button type="button" className="iconbtn" aria-label="Close menu" onClick={onClose}>
            <CloseIcon size={20} />
          </button>
        </span>
      </div>
      <NavList onGo={onClose} />
      <Socials />
    </div>,
    document.body,
  );
}

const nameOf = (path: string) => {
  const s = SERVICES.find((x) => path === `/service/${x.id}`);
  return s?.host ?? [...NAV, ...MORE].find((n) => n.href === path)?.label ?? "";
};

/** Search for the whole site ("/" opens it) and the phone header. */
export function Chrome({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  const open = useCallback(() => setSearch(true), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || t?.closest("input,textarea,select,[contenteditable],[role=dialog]")) return;
      e.preventDefault();
      setSearch(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <SearchContext.Provider value={open}>
      <header className="topbar">
        <LogoLink />
        <span className="name flex-1">{nameOf(path)}</span>
        <NavWallet compact />
        <button type="button" className="iconbtn" aria-label="Search" onClick={open}>
          <SearchIcon size={20} />
        </button>
        <button type="button" className="iconbtn" aria-label="Open menu" onClick={() => setMenu(true)} data-testid="menu-open">
          <MenuIcon size={20} />
        </button>
      </header>
      {children}
      {search ? <SearchDialog onClose={() => setSearch(false)} /> : null}
      {menu ? <MobileMenu onClose={() => setMenu(false)} /> : null}
    </SearchContext.Provider>
  );
}

/** Title row of every page: name on the left; search and wallet on the right (phones have them in the top bar and in the page). */
export function PageHead({ title, crumb, lede, keep = true, children }: { title: string; crumb?: { href: string; label: string }; lede?: React.ReactNode; keep?: boolean; children?: React.ReactNode }) {
  const open = useContext(SearchContext);
  return (
      <div className={`pagehead ${keep ? "keep" : ""}`}>
        <div className="min-w-0">
          {crumb ? (
            <Link href={crumb.href} className="mb-1 inline-block text-[11px] font-bold uppercase text-brandink lg:pl-2">
              {crumb.label}
            </Link>
          ) : null}
          <h1 className="break-words">{title}</h1>
          {lede ? <p className="prose-p mt-2 max-w-[720px] lg:pl-2">{lede}</p> : null}
          {children}
        </div>
        <div className="tools hidden flex-none gap-2 lg:flex">
          <button type="button" className="searchbtn" onClick={open} data-testid="search-open">
            <SearchIcon size={18} />
            <span>
              <b>Search</b> services, items
            </span>
            <span className="kbd">/</span>
          </button>
          <NavWallet />
        </div>
      </div>
  );
}
