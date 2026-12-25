import "server-only";
import { MemoryKV } from "@/lib/memkv";
import { getStore } from "@/lib/server/store";

/*
 * Read-through cache for chain reads that do not change (finished log windows, block timestamps, verified-source lookups).
 * Uses the shared store when configured (kv-gateway), else a bounded in-memory map per server instance.
 */
// One map per process: route handlers and pages are separate bundles, so it hangs on globalThis.
const g = globalThis as typeof globalThis & { __attestoryMem?: MemoryKV };
const mem = (g.__attestoryMem ??= new MemoryKV(5_000, 64 * 1024 * 1024));

export async function cacheGet(key: string): Promise<string | null> {
  const store = getStore();
  if (store) {
    try {
      const v = await store.get(`c:${key}`);
      if (v !== null) return v;
    } catch {
      // fall through to memory
    }
  }
  return mem.get(key);
}

export async function cacheSet(key: string, value: string, ttlSec: number): Promise<void> {
  mem.set(key, value, ttlSec);
  const store = getStore();
  if (store) {
    try {
      await store.setEx(`c:${key}`, value, ttlSec);
    } catch {
      // memory copy is enough for this instance
    }
  }
}

export const cacheMode = () => (getStore() ? "shared store" : "memory of this server instance");
