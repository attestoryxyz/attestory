"use client";

import { useSyncExternalStore } from "react";
import { utc } from "@/lib/format";

const tick = (cb: () => void) => {
  const t = setInterval(cb, 10_000);
  return () => clearInterval(t);
};
const words = (s: number) => (s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`);

/** A time as "4 min ago"; the full UTC time is in the title and is what the server renders. */
export function Ago({ at }: { at: number }) {
  const now = useSyncExternalStore(tick, () => Math.floor(Date.now() / 10_000) * 10, () => 0);
  return (
    <time dateTime={new Date(at * 1000).toISOString()} title={utc(at)}>
      {now ? words(Math.max(0, now - at)) : utc(at)}
    </time>
  );
}
