import "server-only";
import { MemoryKV } from "@/lib/memkv";
import { getStore } from "@/lib/server/store";

/*
 * The open log: every outside read this server makes for a check. It names the listed service or Intel or GitHub, the HTTP status,
 * the size and the SHA-256 of what came back, so a visitor can compare it with what the browser received. An address a visitor
 * pasted is written as "a pasted address": the log never says who asked, and never holds an address that is not listed.
 */

export type LogEntry = { at: number; what: "report" | "intel" | "declaration" | "source"; host: string; status: number | null; bytes: number; sha256: string | null; ms: number; note?: string };

const KEEP = 200;
const g = globalThis as typeof globalThis & { __attestoryLog?: { since: number; list: LogEntry[] } };
const mem = (g.__attestoryLog ??= { since: Math.floor(Date.now() / 1000), list: [] });

export async function logRead(e: Omit<LogEntry, "at">): Promise<void> {
  const entry: LogEntry = { at: Math.floor(Date.now() / 1000), ...e };
  mem.list.unshift(entry);
  mem.list.length = Math.min(mem.list.length, KEEP);
  await getStore()?.pushCapped("log:v1", JSON.stringify(entry), KEEP).catch(() => undefined);
}

export async function readLogEntries(count = 60): Promise<{ since: number | null; entries: LogEntry[]; kept: number }> {
  const store = getStore();
  if (store) {
    try {
      return { since: null, entries: (await store.range("log:v1", count)).map((s) => JSON.parse(s) as LogEntry), kept: KEEP };
    } catch {
      // the copy of this process below
    }
  }
  return { since: mem.since, entries: mem.list.slice(0, count), kept: KEEP };
}

/** Small lists (check history) with the same rule: the shared store when there is one, this process otherwise. */
const h = globalThis as typeof globalThis & { __attestoryLists?: MemoryKV };
const lists = (h.__attestoryLists ??= new MemoryKV(500, 8 * 1024 * 1024));
export async function pushHistory(key: string, value: string, keep: number): Promise<void> {
  const now = lists.get(key);
  const list = now ? (JSON.parse(now) as string[]) : [];
  list.unshift(value);
  lists.set(key, JSON.stringify(list.slice(0, keep)), 90 * 86_400);
  await getStore()?.pushCapped(key, value, keep).catch(() => undefined);
}
export async function readHistory(key: string, count: number): Promise<string[]> {
  const store = getStore();
  if (store) {
    try {
      return await store.range(key, count);
    } catch {
      // this process's copy
    }
  }
  const now = lists.get(key);
  return now ? (JSON.parse(now) as string[]).slice(0, count) : [];
}
