"use client";

import { SERVICES } from "@/config/services";
import type { Declaration } from "@/lib/evidence/declaration";
import { digest, toHex } from "@/lib/evidence/bytes";
import type { Answer, CheckIo, IntelLists, RepoAnswer } from "@/lib/evidence/run";

/*
 * What a check reads when it runs in the visitor's browser. A listed service is read directly first; when it does not allow
 * that (no CORS header) or for a pasted address, the ATTESTORY server reads it and the page says so.
 */

const MAX = 1_500_000;
const direct = new Set(SERVICES.map((s) => s.host));

async function viaServer(url: string): Promise<Answer> {
  const res = await fetch(`/api/fetch?url=${encodeURIComponent(url)}`, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (Omit<Answer, "via"> & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return { ...body, via: "server" };
}

async function directly(url: string): Promise<Answer> {
  const start = performance.now();
  const res = await fetch(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15_000) });
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ms = performance.now() - start;
  if (bytes.length > MAX) throw new Error("The answer is too large.");
  let json: unknown = null;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {}
  // res.url is the address after redirects; the check compares its host with the one that was asked.
  return { url: res.url || url, status: res.status, json, bytes: bytes.length, sha256: toHex(await digest("SHA-256", bytes)), ms, via: "browser" };
}

async function own<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}

export function browserIo(onStep?: CheckIo["onStep"]): CheckIo {
  return {
    now: () => Date.now(),
    random: (n) => crypto.getRandomValues(new Uint8Array(n)),
    uuid: () => crypto.randomUUID(),
    fetchReport: async (url) => {
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {}
      if (direct.has(host)) {
        try {
          return await directly(url);
        } catch {
          // No CORS header, or no answer: the server tries once.
        }
      }
      return viaServer(url);
    },
    intelLists: (fmspc, ca) => own<IntelLists>(`/api/collateral?fmspc=${fmspc}&ca=${ca}`),
    declaration: async (domain) => {
      const d = await own<{ found: true; value: Declaration } | { found: false }>(`/api/declaration?domain=${encodeURIComponent(domain)}`);
      return d.found ? d.value : null;
    },
    repo: (name) => own<RepoAnswer>(`/api/repo?name=${encodeURIComponent(name)}`),
    onStep,
  };
}
