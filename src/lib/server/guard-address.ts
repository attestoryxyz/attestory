import { isIP } from "node:net";

/*
 * Which IP addresses the server may connect to when a visitor names the host. Allow-list thinking: IPv6 only inside the global
 * unicast block 2000::/3, and every special-purpose range of both families refused (IANA special-purpose registries).
 */

const V4: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.31.196.0", 24], ["192.52.193.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["192.175.48.0", 24], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4], ["168.63.129.16", 32],
];

const num4 = (ip: string) => ip.split(".").reduce((n, o) => n * 256 + Number(o), 0);

function publicV4(ip: string): boolean {
  const n = num4(ip);
  return !V4.some(([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(num4(base) / 2 ** (32 - bits)));
}

/** Eight 16-bit groups of an IPv6 address (also with a dotted IPv4 tail), or null. */
export function groups6(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0];
  const tail = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    if (isIP(tail[2]) !== 4) return null;
    const n = num4(tail[2]);
    s = `${tail[1]}${Math.floor(n / 65536).toString(16)}:${(n % 65536).toString(16)}`;
  }
  if (isIP(s) !== 6) return null;
  const [head, rest] = s.includes("::") ? s.split("::") : [s, null];
  const left = head ? head.split(":") : [];
  const right = rest ? rest.split(":") : [];
  const fill = rest === null ? 0 : 8 - left.length - right.length;
  return [...left, ...Array(fill).fill("0"), ...right].map((g) => parseInt(g, 16));
}

/** Blocks inside 2000::/3 that are not ordinary internet hosts: [first groups, bits]. */
const V6: [number[], number][] = [
  [[0x2001, 0x0000], 23], // IETF protocol assignments, Teredo (2001::/32), ORCHID, benchmarking
  [[0x2001, 0x0db8], 32], // documentation
  [[0x2002], 16], // 6to4: carries an IPv4 address
  [[0x2620, 0x004f, 0x8000], 48],
  [[0x3fff, 0x0000], 20], // documentation
];

function publicV6(ip: string): boolean {
  const g = groups6(ip);
  if (!g) return false;
  if ((g[0] & 0xe000) !== 0x2000) return false; // loopback, unspecified, mapped, NAT64, unique local, link-local, multicast
  const bit = (list: number[], i: number) => (((list[i >> 4] ?? 0) >> (15 - (i & 15))) & 1);
  return !V6.some(([base, bits]) => {
    for (let i = 0; i < bits; i++) if (bit(base, i) !== bit(g, i)) return false;
    return true;
  });
}

export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  return kind === 4 ? publicV4(ip) : kind === 6 ? publicV6(ip) : false;
}
