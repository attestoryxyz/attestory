import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { Refused } from "@/lib/server/guarded-fetch";
import { readReport } from "@/lib/server/sources";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/fetch?url=https://… opens a report address for the browser when the service does not allow browsers to read it. Every
 * rule is in src/lib/server/guarded-fetch.ts. The answer is handed on only as parsed JSON with its size and SHA-256.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "fetch", 20, 200))) return tooMany();
  const url = new URL(request.url).searchParams.get("url") ?? "";
  try {
    return NextResponse.json(await readReport(url), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const known = e instanceof Refused;
    if (!known) console.error("[attestory] fetch failed:", (e as { code?: string })?.code ?? (e as Error)?.name);
    return NextResponse.json({ error: known ? e.message : "The address could not be read." }, { status: known ? 422 : 502, headers: { "cache-control": "no-store" } });
  }
}
