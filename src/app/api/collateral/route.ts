import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { intelLists, isFmspc } from "@/lib/server/intel";
import { publicError } from "@/lib/server/public-error";
import { bad } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/collateral?fmspc=<12 hex>&ca=platform|processor: Intel's signed lists, passed on unchanged and kept for one hour. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "collateral", 40, 400))) return tooMany();
  const q = new URL(request.url).searchParams;
  const fmspc = q.get("fmspc") ?? "";
  const ca = q.get("ca");
  if (!isFmspc(fmspc) || (ca !== "platform" && ca !== "processor")) return bad("fmspc (12 hex characters) and ca (platform or processor) are needed.");
  try {
    return NextResponse.json(await intelLists(fmspc, ca), { headers: { "cache-control": "public, max-age=0, s-maxage=600" } });
  } catch (e) {
    publicError("collateral", e);
    return NextResponse.json({ error: "Intel's lists could not be read right now." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
