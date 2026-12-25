import { keccak256, toBytes } from "viem";
import { REGISTER_NAMES, type Registers } from "./tdx";

/*
 * /.well-known/attestory.json: what a service says about itself, in one file on its own domain. The registry stores three hashes
 * of it; the file is what makes a declaration "declared by the service".
 */

export type MeasurementSet = Partial<Record<(typeof REGISTER_NAMES)[number], string>>;
export type Declaration = {
  version: 1;
  domain: string;
  endpoints: string[];
  measurements: MeasurementSet[];
  repo: string | null;
  /** Wallets allowed to speak for the service in the registry. */
  addresses: string[];
};

export const WELL_KNOWN = "/.well-known/attestory.json";

/** Same rule as the contract: lower-case letters, digits, hyphens inside labels, at least one dot, 4 to 253 characters. */
export function isDomain(d: string): boolean {
  if (d.length < 4 || d.length > 253 || !d.includes(".")) return false;
  return d.split(".").every((l) => l.length >= 1 && l.length <= 63 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l));
}

const httpsUrl = (u: unknown): u is string => {
  if (typeof u !== "string" || u.length > 512) return false;
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
};

/** Reads a declaration file strictly; the reason is returned when it does not fit. */
export function readDeclaration(json: unknown, domain: string): { ok: true; value: Declaration } | { ok: false; why: string } {
  const bad = (why: string) => ({ ok: false as const, why });
  if (!json || typeof json !== "object" || Array.isArray(json)) return bad("The file is not a JSON object.");
  const j = json as Record<string, unknown>;
  if (j.version !== 1) return bad("\"version\" must be 1.");
  if (j.domain !== domain) return bad(`"domain" must be ${domain}.`);
  if (!Array.isArray(j.endpoints) || j.endpoints.length === 0 || j.endpoints.length > 10 || !j.endpoints.every(httpsUrl)) return bad("\"endpoints\" must list 1 to 10 https addresses.");
  if (!Array.isArray(j.measurements) || j.measurements.length > 20) return bad("\"measurements\" must be a list of at most 20 sets.");
  const measurements: MeasurementSet[] = [];
  for (const m of j.measurements) {
    if (!m || typeof m !== "object") return bad("Each measurement set must be an object.");
    const set: MeasurementSet = {};
    for (const [k, v] of Object.entries(m)) {
      if (!(REGISTER_NAMES as readonly string[]).includes(k)) return bad(`Unknown register "${k.slice(0, 20)}".`);
      if (typeof v !== "string" || !/^[0-9a-f]{96}$/.test(v)) return bad(`"${k}" must be 96 lower-case hex characters.`);
      set[k as "mrtd"] = v;
    }
    if (Object.keys(set).length === 0) return bad("A measurement set is empty.");
    measurements.push(set);
  }
  if (j.repo !== null && j.repo !== undefined && !httpsUrl(j.repo)) return bad("\"repo\" must be an https address or null.");
  if (!Array.isArray(j.addresses) || j.addresses.length > 20 || !j.addresses.every((a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a))) return bad("\"addresses\" must be a list of at most 20 wallet addresses.");
  return { ok: true, value: { version: 1, domain, endpoints: [...(j.endpoints as string[])], measurements, repo: (j.repo as string) ?? null, addresses: (j.addresses as string[]).map((a) => a.toLowerCase()) } };
}

const ZERO = `0x${"0".repeat(64)}` as const;
const hashOf = (v: unknown) => keccak256(toBytes(JSON.stringify(v)));
const ordered = (m: MeasurementSet) => Object.fromEntries(REGISTER_NAMES.filter((r) => m[r]).map((r) => [r, m[r]]));

/** The three hashes the registry stores. An empty list or no repository is stored as zero. */
export function declarationHashes(d: Pick<Declaration, "endpoints" | "measurements" | "repo">) {
  return {
    endpointsHash: hashOf(d.endpoints),
    measurementsHash: d.measurements.length ? hashOf(d.measurements.map(ordered)) : ZERO,
    repoHash: d.repo ? hashOf(d.repo) : ZERO,
  };
}

export function declarationFile(d: Declaration): string {
  return `${JSON.stringify({ version: 1, domain: d.domain, endpoints: d.endpoints, measurements: d.measurements.map(ordered), repo: d.repo, addresses: d.addresses }, null, 2)}\n`;
}

export type Compared = { state: "found" | "mismatch" | "not_checked"; equal: string[]; missing: string[] };

/** Compares declared sets with the signed registers. A set matches when every register it names is equal; the fullest match counts. */
export function compareMeasurements(sets: MeasurementSet[], regs: Registers): Compared {
  let best: string[] = [];
  for (const s of sets) {
    const names = REGISTER_NAMES.filter((r) => s[r]);
    if (names.length > best.length && names.every((r) => s[r] === regs[r])) best = names;
  }
  if (best.length) return { state: "found", equal: best, missing: REGISTER_NAMES.filter((r) => !best.includes(r)) };
  return { state: sets.length ? "mismatch" : "not_checked", equal: [], missing: [...REGISTER_NAMES] };
}

const list = (names: string[]) => names.map((n) => n.toUpperCase()).join(", ");

/** Item 6. Without a declaration nothing was compared, so it reads not checked, never not found. */
export function judgeMeasurements(sets: MeasurementSet[] | null, regs: Registers): { state: Compared["state"]; note: string } {
  if (!sets) return { state: "not_checked", note: `Nothing to compare with: this host has no usable ${WELL_KNOWN}, the file format this site reads. The service may publish fingerprints elsewhere; nobody looked there. The signed ones are below.` };
  const c = compareMeasurements(sets, regs);
  if (c.state === "not_checked") return { state: c.state, note: "The service's declaration lists no fingerprints, so nothing was compared. The signed ones are below." };
  if (c.state === "mismatch") return { state: c.state, note: "No declared set of fingerprints equals the signed ones." };
  const only = c.equal.length === 1 && c.equal[0] === "mrtd" ? " MRTD alone covers what the machine starts with, not the application." : "";
  return { state: c.state, note: `Declared and equal to the signed ones: ${list(c.equal)}.${c.missing.length ? ` Not declared, so not compared: ${list(c.missing)}.` : ""}${only}` };
}
