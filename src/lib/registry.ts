import { keccak256, toBytes } from "viem";
import { REGISTRY, TEAM } from "@/config/contracts";
import { REGISTRY_ABI } from "@/lib/abi";
import { read } from "@/lib/client";

/*
 * Reads of AttestoryRegistry from the browser, all through views. Anyone can write to the registry, so what matters is never looked
 * for in a shared list: declarations and answers are asked for by the addresses the domain lists, reports by the team's addresses.
 * Entries by anyone else are paged, with their total, so a flood of them can fill its own list and nothing more.
 */

export type Reply = { from: string; at: number; replyHash: string };
export type Report = { id: number; reporter: string; at: number; checklist: number; resultBits: bigint; evidenceHash: string; supersededBy: number; supersedes: number; ownReplies: Reply[]; otherReplies: Reply[]; totalReplies: number };
export type Declared = { who: string; at: number; version: number; endpointsHash: string; measurementsHash: string; repoHash: string };
export type Subject = {
  /** Declarations by addresses the domain lists. Always complete. */
  own: Declared[];
  /** Whether the connected wallet has declared for this domain, which is what lets it answer. */
  mine: boolean;
  otherDeclared: Declared[];
  totalDeclared: number;
  team: Report[];
  totalTeam: number;
  others: Report[];
  totalOthers: number;
};
export type Limits = { declared: number; team: number; others: number; replies: number };
export const FIRST: Limits = { declared: 10, team: 25, others: 25, replies: 10 };

export type Get = <T>(fn: string, args: readonly unknown[]) => Promise<T>;
const chainGet: Get = (fn, args) => read({ to: REGISTRY, abi: REGISTRY_ABI, fn, args });

type RawReport = { reporter: string; at: bigint; checklist: number; resultBits: bigint; evidenceHash: string; supersededBy: bigint; supersedes: bigint };
type RawDeclared = { at: bigint; version: number; endpointsHash: string; measurementsHash: string; repoHash: string };
type RawReply = { from: string; at: bigint; replyHash: string };
type ReportPage = readonly [bigint, readonly bigint[], readonly RawReport[], readonly bigint[]];

export const subjectOf = (domain: string) => keccak256(toBytes(domain));
const lower = (list: readonly string[]) => [...new Set(list.map((a) => a.toLowerCase()))];
const declared = (who: string, d: RawDeclared): Declared => ({ who: who.toLowerCase(), at: Number(d.at), version: d.version, endpointsHash: d.endpointsHash, measurementsHash: d.measurementsHash, repoHash: d.repoHash });
const replied = (r: RawReply): Reply => ({ from: r.from.toLowerCase(), at: Number(r.at), replyHash: r.replyHash });

/** The contract answers at most 100 entries per call. */
const PAGE = 100;
async function reportPages(get: Get, fn: string, head: readonly unknown[], limit: number) {
  const rows: { id: bigint; r: RawReport; replies: number }[] = [];
  let total = 0;
  do {
    const [t, ids, list, counts] = await get<ReportPage>(fn, [...head, BigInt(rows.length), BigInt(Math.min(PAGE, limit - rows.length))]);
    total = Number(t);
    ids.forEach((id, i) => rows.push({ id, r: list[i], replies: Number(counts[i]) }));
    if (ids.length === 0) break;
  } while (rows.length < Math.min(limit, total));
  return { total, rows };
}

/** `own`: the addresses the domain lists in its declaration file. `me`: the connected wallet. */
export async function readSubject(domain: string, who: { own: readonly string[]; me: string | null }, limits: Limits = FIRST, team: readonly string[] = TEAM, get: Get = chainGet): Promise<Subject> {
  const id = subjectOf(domain);
  const own = lower(who.own);
  const me = who.me?.toLowerCase() ?? null;
  const ask = me && !own.includes(me) ? [...own, me] : own;
  const teamList = lower(team);
  const [asked, page, all, ...mineOf] = await Promise.all([
    ask.length ? get<readonly RawDeclared[]>("declarationsOf", [id, ask]) : ([] as readonly RawDeclared[]),
    get<readonly [bigint, readonly string[], readonly RawDeclared[]]>("declarersPage", [id, 0n, BigInt(Math.min(PAGE, limits.declared + own.length))]),
    reportPages(get, "reportsPage", [id], limits.others),
    ...teamList.map((t) => reportPages(get, "reportsByPage", [id, t], limits.team)),
  ]);
  const teamRows = mineOf.flatMap((x) => x.rows).sort((a, b) => Number(b.id - a.id)).slice(0, limits.team);
  const otherRows = all.rows.filter((x) => !teamList.includes(x.r.reporter.toLowerCase()));
  const full = async (x: { id: bigint; r: RawReport; replies: number }): Promise<Report> => {
    const [ownReplies, some] = x.replies
      ? await Promise.all([
          own.length ? get<readonly RawReply[]>("repliesFrom", [x.id, own]) : ([] as readonly RawReply[]),
          get<readonly [bigint, readonly RawReply[]]>("repliesPage", [x.id, 0n, BigInt(Math.min(PAGE, limits.replies))]).then((p) => p[1]),
        ])
      : [[], []];
    return {
      id: Number(x.id), reporter: x.r.reporter.toLowerCase(), at: Number(x.r.at), checklist: x.r.checklist, resultBits: x.r.resultBits, evidenceHash: x.r.evidenceHash,
      supersededBy: Number(x.r.supersededBy), supersedes: Number(x.r.supersedes),
      ownReplies: ownReplies.map(replied), otherReplies: some.map(replied).filter((r) => !own.includes(r.from)), totalReplies: x.replies,
    };
  };
  const [teamReports, others] = await Promise.all([Promise.all(teamRows.map(full)), Promise.all(otherRows.map(full))]);
  const found = asked.map((d, i) => declared(ask[i], d)).filter((d) => d.version > 0);
  const totalTeam = mineOf.reduce((n, x) => n + x.total, 0);
  return {
    own: found.filter((d) => own.includes(d.who)),
    mine: found.some((d) => d.who === me),
    otherDeclared: page[1].map((w, i) => declared(w, page[2][i])).filter((d) => !own.includes(d.who)).slice(0, limits.declared),
    totalDeclared: Number(page[0]),
    team: teamReports,
    totalTeam,
    others,
    totalOthers: all.total - totalTeam,
  };
}

/** The newest report of one address about one domain that no newer one replaces. */
export async function latestBy(domain: string, reporter: string, get: Get = chainGet): Promise<number | null> {
  const { rows } = await reportPages(get, "reportsByPage", [subjectOf(domain), reporter], PAGE);
  const hit = rows.find((x) => x.r.supersededBy === 0n);
  return hit ? Number(hit.id) : null;
}

/** Looks for a report that carries this evidence hash: directly for the known addresses, then in the newest `limit` reports. */
export async function reportWith(domain: string, evidenceHash: string, known: readonly string[], limit = 500, get: Get = chainGet): Promise<{ hit: { id: number; reporter: string; resultBits: bigint } | null; looked: number; total: number }> {
  const id = subjectOf(domain);
  for (const who of lower([...TEAM, ...known])) {
    const n = await get<bigint>("reportIdOf", [id, who, evidenceHash]);
    if (n) {
      const r = await get<RawReport>("reportAt", [n]);
      return { hit: { id: Number(n), reporter: r.reporter.toLowerCase(), resultBits: r.resultBits }, looked: 1, total: 1 };
    }
  }
  const { total, rows } = await reportPages(get, "reportsPage", [id], limit);
  const x = rows.find((r) => r.r.evidenceHash.toLowerCase() === evidenceHash.toLowerCase());
  return { hit: x ? { id: Number(x.id), reporter: x.r.reporter.toLowerCase(), resultBits: x.r.resultBits } : null, looked: rows.length, total };
}
