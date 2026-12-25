export const isHex = (s: unknown): s is string => typeof s === "string" && s.length > 0 && s.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(s);
export const strip = (s: string) => (s.startsWith("0x") || s.startsWith("0X") ? s.slice(2) : s);

export function fromHex(hex: string): Uint8Array {
  const h = strip(hex);
  if (h.length % 2 || !/^[0-9a-fA-F]*$/.test(h)) throw new Error("Not hex");
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export const toHex = (b: ArrayLike<number>) => Array.from(b, (x) => (x & 255).toString(16).padStart(2, "0")).join("");

export function fromBase64(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export async function digest(alg: "SHA-256" | "SHA-384" | "SHA-512", data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(alg, data as Uint8Array<ArrayBuffer>));
}

export const utf8 = (s: string) => new TextEncoder().encode(s);
