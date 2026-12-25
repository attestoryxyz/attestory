import { test } from "node:test";
import assert from "node:assert/strict";
import { FIRST, latestBy, readSubject, reportWith, type Get } from "./registry";

/* The contract's views over plain lists, with the same order and the same 100-entry cap (the contract itself is tested in contracts/). */
type Rep = { reporter: string; evidenceHash: string; supersededBy?: bigint };
function chain(declarers: string[], reports: Rep[], replies: Record<number, string[]> = {}): Get {
  const raw = (r: Rep) => ({ reporter: r.reporter, at: 1n, checklist: 1, resultBits: 1n, evidenceHash: r.evidenceHash, supersededBy: r.supersededBy ?? 0n, supersedes: 0n });
  const decl = (yes: boolean) => ({ at: 1n, version: yes ? 1 : 0, endpointsHash: "0x1", measurementsHash: "0x0", repoHash: "0x0" });
  const n = (x: unknown) => Math.min(Number(x), 100);
  const page = (ids: number[], start: unknown, count: unknown) => {
    const some = [...ids].reverse().slice(Number(start), Number(start) + n(count));
    return [BigInt(ids.length), some.map(BigInt), some.map((i) => raw(reports[i - 1])), some.map((i) => BigInt(replies[i]?.length ?? 0))];
  };
  const ids = reports.map((_, i) => i + 1);
  const views: Record<string, (a: never[]) => unknown> = {
    declarationsOf: ([, who]: string[][]) => who.map((w) => decl(declarers.includes(w))),
    declarersPage: ([, s, c]) => [BigInt(declarers.length), declarers.slice(Number(s), Number(s) + n(c)), declarers.slice(Number(s), Number(s) + n(c)).map(() => decl(true))],
    reportsPage: ([, s, c]) => page(ids, s, c),
    reportsByPage: ([, who, s, c]) => page(ids.filter((i) => reports[i - 1].reporter === who), s, c),
    repliesPage: ([id, s, c]) => [0n, (replies[Number(id)] ?? []).slice(Number(s), Number(s) + n(c)).map((from) => ({ from, at: 1n, replyHash: "0x2" }))],
    repliesFrom: ([id, who]) => (replies[Number(id)] ?? []).filter((f) => (who as string[]).includes(f)).map((from) => ({ from, at: 1n, replyHash: "0x2" })),
    reportIdOf: ([, who, h]) => BigInt(reports.findIndex((r) => r.reporter === who && r.evidenceHash === h) + 1),
    reportAt: ([id]) => raw(reports[Number(id) - 1]),
  };
  return (async (fn: string, args: never[]) => views[fn](args)) as Get;
}
const a = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const [TEAM, SERVICE, SPAM] = [a(0xaaa), a(0xbbb), a(0xccc)];
const many = (n: number, from = 5000) => Array.from({ length: n }, (_, i) => a(from + i));

test("50 earlier declarations do not hide the service's own, nor its right to answer", async () => {
  const s = await readSubject("x.example", { own: [SERVICE], me: SERVICE }, FIRST, [TEAM], chain([...many(50), SERVICE], []));
  assert.deepEqual(s.own.map((d) => d.who), [SERVICE]);
  assert.equal(s.mine, true);
  assert.equal(s.totalDeclared, 51);
  assert.equal(s.otherDeclared.length, FIRST.declared);
  const stranger = await readSubject("x.example", { own: [SERVICE], me: SPAM }, FIRST, [TEAM], chain([...many(50), SERVICE], []));
  assert.equal(stranger.mine, false);
});

test("spam reports do not hide the team's, and every other report can still be reached", async () => {
  const reports = [{ reporter: TEAM, evidenceHash: "0xteam" }, ...Array.from({ length: 260 }, (_, i) => ({ reporter: SPAM, evidenceHash: `0x${i}` }))];
  const s = await readSubject("x.example", { own: [], me: null }, FIRST, [TEAM], chain([], reports));
  assert.deepEqual(s.team.map((r) => r.id), [1]);
  assert.deepEqual([s.totalTeam, s.totalOthers, s.others.length], [1, 260, 25]);
  const all = await readSubject("x.example", { own: [], me: null }, { ...FIRST, others: 300 }, [TEAM], chain([], reports));
  assert.equal(all.others.length, 260);
  assert.equal(all.others.at(-1)!.id, 2);
});

test("56 earlier answers do not hide the service's answer", async () => {
  const spam = many(7).flatMap((x) => Array<string>(8).fill(x));
  const s = await readSubject("x.example", { own: [SERVICE], me: null }, FIRST, [TEAM], chain([SERVICE], [{ reporter: TEAM, evidenceHash: "0x1" }], { 1: [...spam, SERVICE] }));
  assert.deepEqual(s.team[0].ownReplies.map((r) => r.from), [SERVICE]);
  assert.equal(s.team[0].otherReplies.length, FIRST.replies);
  assert.equal(s.team[0].totalReplies, 57);
});

test("a hash is looked up by address first, then in the newest reports, and the search says how far it got", async () => {
  const reports = [{ reporter: a(1), evidenceHash: "0xold" }, { reporter: SERVICE, evidenceHash: "0xmine" }, ...Array.from({ length: 300 }, (_, i) => ({ reporter: SPAM, evidenceHash: `0x${i}` }))];
  const get = chain([], reports);
  assert.equal((await reportWith("x.example", "0xmine", [SERVICE], 100, get)).hit?.id, 2);
  const cut = await reportWith("x.example", "0xold", [], 100, get);
  assert.deepEqual([cut.hit, cut.looked, cut.total], [null, 100, 302]);
  assert.equal((await reportWith("x.example", "0xold", [], 500, get)).hit?.id, 1);
  assert.equal(await latestBy("x.example", SERVICE, get), 2);
  assert.equal(await latestBy("x.example", TEAM, get), null);
});
