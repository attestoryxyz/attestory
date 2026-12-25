import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { publicError } from "@/lib/server/public-error";
import { bad, ok } from "@/lib/server/respond";
import { isRepo, readRepo } from "@/lib/server/sources";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/repo?name=owner/repo: does the repository answer publicly, and which licence does GitHub recognise in it. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "repo", 20, 100))) return tooMany();
  const name = new URL(request.url).searchParams.get("name") ?? "";
  if (!isRepo(name)) return bad("name must look like owner/repository.");
  try {
    return ok(await readRepo(name), 600);
  } catch (e) {
    publicError("repo", e);
    return NextResponse.json({ error: "GitHub could not be read right now." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
