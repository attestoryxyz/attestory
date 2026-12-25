import { allowPublic, tooMany } from "@/lib/guard";
import { board } from "@/lib/server/board";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* GET /api/services: the last server check of every listed service, with its time, and the history behind the charts. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "services", 60, 900))) return tooMany();
  return ok(await board(), 5);
}
