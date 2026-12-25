import { NextResponse } from "next/server";
import { allowPublic, clientIp, tooMany } from "@/lib/guard";
import { publicError } from "@/lib/server/public-error";
import { bad, ok } from "@/lib/server/respond";
import { isRepo, readRepo, RepoBudget } from "@/lib/server/sources";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/repo?name=owner/repo: does the repository answer publicly, and which licence does GitHub recognise in it. All reads share one hourly budget, of which each visitor gets a small part. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "repo", 20, 100))) return tooMany();
  const name = new URL(request.url).searchParams.get("name") ?? "";
  if (!isRepo(name)) return bad("name must look like owner/repository.");
  try {
    const r = await readRepo(name, clientIp(request));
    return ok(r, r.stale ? 30 : 600);
  } catch (e) {
    if (e instanceof RepoBudget) return NextResponse.json({ error: e.message }, { status: 429, headers: { "cache-control": "no-store" } });
    publicError("repo", e);
    return NextResponse.json({ error: "GitHub could not be read right now." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
