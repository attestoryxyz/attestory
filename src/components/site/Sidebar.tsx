"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { BRAND, hasGithub } from "@/config/brand";
import { ASSETS } from "@/config/assets";
import { MORE, NAV, type NavItem } from "@/config/nav";
import { THEME_KEY } from "@/lib/motionBoot";
import { Mark } from "@/components/ui/Logo";
import { CloseIcon, CodeIcon, GithubIcon, ListIcon, MoonIcon, PenIcon, ScanIcon, ServerIcon, SunIcon, XIcon } from "./Icons";

function HomeIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M2 2h4.5v6H2zM9.5 2H14v3.5H9.5zM9.5 8.5H14V14H9.5zM2 11h4.5v3H2z" />
    </svg>
  );
}
const ICONS = { home: HomeIcon, check: ScanIcon, services: ServerIcon, list: ListIcon, declare: PenIcon, evidence: CodeIcon } as const;

const Chevron = () => (
  <svg className="nav-chev" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M5 2.5L9.5 7 5 11.5" />
  </svg>
);

export function LogoLink({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/" className="logo" aria-label={`${BRAND.name} home`} onClick={onClick}>
      <Mark size={26} />
      {BRAND.name}
    </Link>
  );
}

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

export function ThemeButton() {
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === "dark", () => false);
  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const next = dark ? "light" : "dark";
    const r = e.currentTarget.getBoundingClientRect();
    root.style.setProperty("--x", `${r.left + r.width / 2}px`);
    root.style.setProperty("--y", `${r.top + r.height / 2}px`);
    const apply = () => {
      root.dataset.theme = next;
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {}
      flushSync(() => listeners.forEach((l) => l()));
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(apply);
    else apply();
  }
  return (
    <button type="button" className="iconbtn" onClick={toggle} aria-label={dark ? "Use the light theme" : "Use the dark theme"} data-testid="theme">
      {dark ? <SunIcon size={20} /> : <MoonIcon size={20} />}
    </button>
  );
}

function Item({ item, path, onGo }: { item: NavItem; path: string; onGo?: () => void }) {
  const inside = item.children?.some((c) => c.href === path) ?? false;
  const [open, setOpen] = useState(inside);
  const Icon = item.icon ? ICONS[item.icon] : HomeIcon;
  const here = path === item.href;
  if (!item.children) {
    return (
      <Link href={item.href} className="nav-item" aria-current={here ? "page" : undefined} onClick={onGo}>
        <Icon size={20} /> {item.label}
        {item.tag ? <span className="tag-new">{item.tag}</span> : null}
      </Link>
    );
  }
  return (
    <div data-open={open}>
      <div className="nav-row flex items-center">
        <Link href={item.href} className="nav-item !w-auto" aria-current={here || inside ? "page" : undefined} onClick={onGo}>
          <Icon size={20} /> {item.label}
        </Link>
        <button type="button" className="grid h-8 w-8 place-items-center" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} the list of ${item.label.toLowerCase()}`} onClick={() => setOpen(!open)}>
          <Chevron />
        </button>
      </div>
      <div className="nav-sub">
        <div>
          {item.children.map((c) => (
            <Link key={c.href} href={c.href} aria-current={path === c.href ? "page" : undefined} onClick={onGo}>
              {c.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export function NavList({ onGo }: { onGo?: () => void }) {
  const path = usePathname();
  return (
    <>
      <nav aria-label="Main" className="mt-7 grid gap-0">
        {NAV.map((i) => (
          <Item key={i.href} item={i} path={path} onGo={onGo} />
        ))}
      </nav>
      <nav aria-label="And more" className="mt-6">
        <p className="mb-1 px-[6px] text-[13px] font-medium text-muted">And more</p>
        {MORE.map((i) => (
          <Link key={i.href} href={i.href} className="nav-more" onClick={onGo}>
            {i.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

const CLOSED = "at1:news-closed";
const news = new Set<() => void>();

function WhatsNew() {
  const closed = useSyncExternalStore(
    (cb) => {
      news.add(cb);
      return () => void news.delete(cb);
    },
    () => {
      try {
        return localStorage.getItem(CLOSED) === "checklist-1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  if (closed) return null;
  return (
    <div className="px-[6px]">
      <div className="mb-1 flex items-center justify-between text-[13px] font-medium text-muted">
        What&apos;s new
        <button
          type="button"
          className="grid h-6 w-6 place-items-center"
          aria-label="Hide this"
          onClick={() => {
            try {
              localStorage.setItem(CLOSED, "checklist-1");
            } catch {}
            news.forEach((l) => l());
          }}
        >
          <CloseIcon size={16} />
        </button>
      </div>
      <Link href="/checklist" className="group block">
        <span className="relative block h-[105px] overflow-hidden rounded-md bg-[#0b1430]">
          {ASSETS.news ? <img src={ASSETS.news} alt="" width={188} height={105} className="absolute inset-0 z-[1] h-full w-full object-cover" /> : null}
          <svg viewBox="0 0 188 105" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <text x="14" y="60" fill="#fff" fontSize="22" fontWeight="800" letterSpacing="-.5">Nine items</text>
            {Array.from({ length: 9 }, (_, i) => (
              <rect key={i} x={138 + (i % 3) * 13} y={33 + Math.floor(i / 3) * 13} width="10" height="10" rx="2" fill={i === 6 || i === 8 ? "#44506e" : "#5b8cff"} className="transition-transform duration-300 group-hover:-translate-y-1" style={{ transitionDelay: `${i * 25}ms` }} />
            ))}
          </svg>
        </span>
        <span className="mt-2 block text-[15px] font-medium">Checklist 1</span>
        <span className="mt-1 block text-[14px] leading-[21px] text-muted">One public list for every service: what is asked, what counts, and what it cannot show.</span>
      </Link>
    </div>
  );
}

export function Socials() {
  if (!BRAND.hasX && !hasGithub) return null;
  return (
    <div className="mt-5 flex gap-4 px-[6px]">
      {BRAND.hasX ? (
        <a href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X`}>
          <XIcon size={18} />
        </a>
      ) : null}
      {hasGithub ? (
        <a href={BRAND.github} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} source on GitHub`}>
          <GithubIcon size={18} />
        </a>
      ) : null}
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="side" aria-label="Site">
      <div className="flex items-center justify-between">
        <LogoLink />
        <ThemeButton />
      </div>
      <NavList />
      <div className="mt-auto pt-6">
        <WhatsNew />
        <Socials />
      </div>
    </aside>
  );
}
