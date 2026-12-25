import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { REGISTRY, registryLive } from "@/config/contracts";
import { REGISTRY_ABI } from "@/lib/abi";
import { ethCall, rpc, rpcBatch } from "@/lib/feeds/rpc";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { single } from "@/lib/server/intel";

/* Robinhood Chain numbers for the home page: fee history over 100 blocks and transaction counts of the newest 20 blocks. */

export type ChainStats = { at: number; head: number; headTime: number; baseFeeGwei: number[]; gasUsedM: number[]; txs: number[]; firstBlock: number };
type Fees = { oldestBlock: string; baseFeePerGas: string[] };
type Block = { number: string; timestamp: string; transactions: string[]; gasUsed: string };

export async function chainStats(): Promise<ChainStats> {
  const hit = await cacheGet("chain:v1");
  if (hit) return JSON.parse(hit) as ChainStats;
  return single("chain", async () => {
    const fees = await rpc<Fees>("eth_feeHistory", ["0x64", "latest", []]);
    const head = Number(BigInt(fees.oldestBlock)) + fees.baseFeePerGas.length - 2;
    const blocks = (await rpcBatch<Block>(Array.from({ length: 20 }, (_, i) => ({ method: "eth_getBlockByNumber", params: [`0x${(head - 19 + i).toString(16)}`, false] })))).filter((b): b is Block => Boolean(b));
    if (!blocks.length) throw new Error("no blocks");
    const last = blocks[blocks.length - 1];
    const out: ChainStats = {
      at: Date.now(),
      head: Number(BigInt(last.number)),
      headTime: Number(BigInt(last.timestamp)),
      baseFeeGwei: fees.baseFeePerGas.slice(0, -1).map((x) => Number(BigInt(x)) / 1e9),
      gasUsedM: blocks.map((b) => Number(BigInt(b.gasUsed)) / 1e6),
      txs: blocks.map((b) => b.transactions.length),
      firstBlock: Number(BigInt(blocks[0].number)),
    };
    await cacheSet("chain:v1", JSON.stringify(out), 8);
    return out;
  });
}

export type RegistryCounts = { deployed: false } | { deployed: true; subjects: number; reports: number; checklists: number };
export async function registryCounts(): Promise<RegistryCounts> {
  if (!registryLive()) return { deployed: false };
  const raw = await ethCall(REGISTRY, encodeFunctionData({ abi: REGISTRY_ABI, functionName: "counts" }));
  const [s, r, c] = decodeFunctionResult({ abi: REGISTRY_ABI, functionName: "counts", data: raw as `0x${string}` }) as readonly [bigint, bigint, bigint];
  return { deployed: true, subjects: Number(s), reports: Number(r), checklists: Number(c) };
}
