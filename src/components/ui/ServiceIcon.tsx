import type { ReportKind } from "@/lib/evidence/parse";

/** A square per report format, never a service's own logo: the site is not affiliated with any of them. */
export function KindIcon({ kind, size = 20 }: { kind: ReportKind | null; size?: number }) {
  const word = kind === "tdx" ? "T" : kind === "sgx" ? "S" : kind === "sev-snp" ? "A" : kind === "nitro" ? "N" : "–";
  return (
    <span aria-hidden="true" className="inline-grid flex-none place-items-center rounded-[5px] font-bold" style={{ width: size, height: size, fontSize: size * 0.6, background: kind === "tdx" ? "var(--brand)" : "var(--none-soft)", color: kind === "tdx" ? "#fff" : "var(--ink2)" }}>
      {word}
    </span>
  );
}
