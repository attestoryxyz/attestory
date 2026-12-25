"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    __atMotion?: boolean;
  }
}

/*
 * Reveal-on-scroll and chart drawing. Before this runs, elements are hidden only under html.js (set before paint by MOTION_BOOT).
 * Then the first screen fades in, and everything below it is shown at once and marked "wait": it plays its entrance when it is
 * scrolled to, so a reader, a printer or a full-page picture never meets an empty block.
 */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    window.__atMotion = true;
    const root = document.documentElement;
    if (!root.classList.contains("js")) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("on");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px 2% 0px" },
    );
    const watch = () =>
      document.querySelectorAll("[data-reveal]:not(.on), .chart:not(.on)").forEach((el) => {
        if (!el.classList.contains("wait")) {
          const box = el.getBoundingClientRect();
          if (box.top > innerHeight || box.bottom < 0) el.classList.add("wait");
        }
        io.observe(el);
      });
    watch();
    // Content that arrives later (live data) is picked up too.
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [path]);
  return null;
}
