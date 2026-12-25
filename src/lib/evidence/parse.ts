import { fromBase64, fromHex, isHex, strip } from "./bytes";

/*
 * Finds an enclave report inside whatever JSON a service answers with. Nothing here trusts the JSON: it only locates candidates.
 * What the card says about a quote comes from the signed bytes (tdx.ts), never from fields next to it.
 */

export type ReportKind = "tdx" | "sgx" | "sev-snp" | "nitro" | "none";

export const KIND_LABEL: Record<ReportKind, string> = {
  tdx: "Intel TDX",
  sgx: "Intel SGX",
  "sev-snp": "AMD SEV-SNP",
  nitro: "AWS Nitro",
  none: "No report",
};

export type ClaimedKey = { field: string; value: string };

export type Found = {
  kind: ReportKind;
  quote: Uint8Array | null;
  /** Public keys and addresses the answer names, as lower-case hex without 0x. */
  keys: ClaimedKey[];
  /** The event log next to the quote, when there is one. */
  eventLog: string | null;
  /** The application description (compose file) next to the quote, when there is one. */
  appCompose: string | null;
  /** A repository and commit the answer itself names. */
  repo: { url: string; commit: string | null } | null;
  gpuEvidence: boolean;
};

const MAX_NODES = 20_000;
const TEE_TDX = 0x81;

/** Reads the header of a DCAP quote: version 3 to 5 and a known TEE type. */
export function quoteKind(b: Uint8Array): "tdx" | "sgx" | null {
  if (b.length < 600) return null;
  const version = b[0] | (b[1] << 8);
  const keyType = b[2] | (b[3] << 8);
  const tee = b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24);
  if (version < 3 || version > 5 || keyType > 3) return null;
  if (tee === TEE_TDX && version >= 4) return "tdx";
  if (tee === 0 && version === 3) return "sgx";
  return null;
}

export function readQuote(text: unknown): { kind: "tdx" | "sgx"; bytes: Uint8Array } | null {
  if (typeof text !== "string" || text.length < 1_000 || text.length > 200_000) return null;
  const s = strip(text.trim());
  const bytes = isHex(s) ? fromHex(s) : fromBase64(s);
  if (!bytes) return null;
  const kind = quoteKind(bytes);
  return kind ? { kind, bytes } : null;
}

/** owner/name of a github.com address, or null for anything else. */
export function githubRepo(url: string): string | null {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100})\/?$/.exec(url);
  const name = m?.[1].replace(/\.git$/, "") ?? null;
  return name && !name.includes("..") ? name : null;
}

const KEY_FIELDS = new Set(["signing_address", "signing_public_key", "signing_key", "public_key", "enclave_public_key", "report_public_key", "spki_sha256"]);

/** Walks the answer once (bounded) and returns the first report found, breadth first. */
export function findReport(json: unknown): Found {
  const out: Found = { kind: "none", quote: null, keys: [], eventLog: null, appCompose: null, repo: null, gpuEvidence: false };
  const queue: { v: unknown; key: string; own: Record<string, unknown> | null }[] = [{ v: json, key: "", own: null }];
  let host: Record<string, unknown> | null = null;
  let seen = 0;
  const addKey = (field: string, value: unknown) => {
    if (typeof value !== "string") return;
    const hex = strip(value).toLowerCase();
    if (!isHex(hex) || hex.length < 40 || hex.length > 134) return;
    if (!out.keys.some((k) => k.value === hex) && out.keys.length < 24) out.keys.push({ field, value: hex });
  };
  for (let at = 0; at < queue.length && seen < MAX_NODES; at++) {
    const { v, key } = queue[at];
    seen++;
    if (typeof v === "string") {
      if (out.quote === null) {
        const q = readQuote(v);
        if (q) {
          out.kind = q.kind;
          out.quote = q.bytes;
          host = queue[at].own;
          continue;
        }
      }
      if (KEY_FIELDS.has(key)) addKey(key, v);
      if (key === "event_log" && out.eventLog === null && v.startsWith("[")) out.eventLog = v;
      if (key === "app_compose" && out.appCompose === null && v.startsWith("{")) out.appCompose = v;
      if (key === "repo_url" && !out.repo && /^https:\/\/github\.com\//.test(v)) {
        const commit = queue[at].own?.repo_commit;
        out.repo = { url: v, commit: typeof commit === "string" && /^[0-9a-f]{40}$/.test(commit) ? commit : null };
      }
      if (out.kind === "none") {
        if (key === "attestation_document" && v.length > 1_000 && fromBase64(v)?.[0] === 0x84) out.kind = "nitro";
        else if (key === "format" && /sev-snp/i.test(v)) out.kind = "sev-snp";
      }
      if (key === "nvidia_payload" && v.length > 1_000) out.gpuEvidence = true;
      continue;
    }
    if (Array.isArray(v)) {
      if (key === "event_log" && out.eventLog === null && v.length) out.eventLog = JSON.stringify(v);
      for (const x of v.slice(0, 200)) queue.push({ v: x, key, own: null });
      continue;
    }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) queue.push({ v: x, key: k, own: v as Record<string, unknown> });
  }
  // A quote wins over any other hint, and the keys written next to the quote are looked at first.
  if (host) for (const f of KEY_FIELDS) if (typeof host[f] === "string") {
    const hex = strip(host[f] as string).toLowerCase();
    const i = out.keys.findIndex((k) => k.value === hex);
    if (i > 0) out.keys.unshift(...out.keys.splice(i, 1));
  }
  return out;
}
