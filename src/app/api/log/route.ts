import { allowPublic, tooMany } from "@/lib/guard";
import { readLogEntries } from "@/lib/server/log";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/log: the newest outside reads of this server. Pasted addresses are not named, and nothing says who asked. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "log", 60, 600))) return tooMany();
  return ok(await readLogEntries(60), 5);
}
