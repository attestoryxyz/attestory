import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { isDomain } from "@/lib/evidence/declaration";
import { bad } from "@/lib/server/respond";
import { readWellKnown } from "@/lib/server/sources";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/declaration?domain=…: the service's own /.well-known/attestory.json, read through the guard and checked for form. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "declaration", 30, 200))) return tooMany();
  const domain = new URL(request.url).searchParams.get("domain") ?? "";
  if (!isDomain(domain)) return bad("domain must be a lower-case domain name.");
  try {
    return NextResponse.json(await readWellKnown(domain), { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The domain could not be read right now." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
