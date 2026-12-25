import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { HOME_FMSPC } from "@/lib/server/board";
import { intelStats } from "@/lib/server/intel";
import { publicError } from "@/lib/server/public-error";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/intel: numbers counted from Intel's own TDX lists for the processor family most listed services run on. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "intel", 60, 600))) return tooMany();
  try {
    return ok(await intelStats(HOME_FMSPC), 300);
  } catch (e) {
    return NextResponse.json({ error: publicError("intel", e) }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
