import "server-only";
import { rpcBatch } from "@/lib/feeds/rpc";
import { single } from "@/lib/server/intel";
import { getStore } from "@/lib/server/store";

/** store: "ok" when it answered just now, "failing" when it is configured but does not, "none" when none is configured. */
export type Health = { at: number; chainId: number | null; block: number | null; store: "ok" | "failing" | "none" };

const KEEP_MS = 15_000;
/** Less than the 5 s the container's health check waits. */
const WAIT_MS = 3_500;
const g = globalThis as typeof globalThis & { __attestoryHealth?: Health };

const within = <T>(p: Promise<T>, late: T) => {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p.catch(() => late), new Promise<T>((r) => (t = setTimeout(() => r(late), WAIT_MS)))]).finally(() => clearTimeout(t));
};

/** State of the chain RPC and the store, read at most once in 15 seconds by this process, also when a read fails. */
export async function healthNow(): Promise<Health> {
  const last = g.__attestoryHealth;
  if (last && Date.now() - last.at < KEEP_MS) return last;
  return single("health", async () => {
    const store = getStore();
    const [chain, state] = await Promise.all([
      within(rpcBatch<string>([{ method: "eth_chainId", params: [] }, { method: "eth_blockNumber", params: [] }]), [null, null]),
      store ? within<Health["store"]>(store.get("health").then(() => "ok" as const), "failing") : ("none" as const),
    ]);
    const n = (v: string | null) => (typeof v === "string" ? Number(BigInt(v)) : null);
    return (g.__attestoryHealth = { at: Date.now(), chainId: n(chain[0]), block: n(chain[1]), store: state });
  });
}
