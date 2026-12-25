import type { ListSays } from "@/lib/evidence/platform";

/** Intel's status word, spaced; "Not checked" when that list was not used. */
export const listWord = (s: ListSays | null | undefined) => (!s ? "Not checked" : s.status ? s.status.replace(/([a-z])([A-Z])/g, "$1 $2") : "No status");
