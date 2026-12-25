import type { Declaration } from "@/lib/evidence/declaration";

/** What ATTESTORY declares about itself: one public address and no enclave. */
export const OWN_DECLARATION: Pick<Declaration, "endpoints" | "measurements" | "repo"> = { endpoints: ["https://attestory.xyz/api/proof"], measurements: [], repo: null };
