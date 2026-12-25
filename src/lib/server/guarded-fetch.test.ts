import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, request, type Server } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { groups6, isPublicAddress } from "./guard-address";
import { checkUrl, guardedFetch, type FetchDeps } from "./guarded-fetch";

test("private, loopback, link-local, metadata and special ranges are refused (IPv4)", () => {
  for (const ip of ["0.0.0.0", "10.1.2.3", "100.64.0.1", "100.127.255.255", "127.0.0.1", "127.9.9.9", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.192", "192.0.2.1", "192.168.1.1", "198.18.0.1", "198.19.255.255", "198.51.100.7", "203.0.113.9", "224.0.0.1", "239.1.1.1", "240.0.0.1", "255.255.255.255", "168.63.129.16"]) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["1.1.1.1", "8.8.8.8", "100.63.255.255", "100.128.0.1", "172.15.0.1", "172.32.0.1", "192.167.1.1", "198.17.0.1", "198.20.0.1", "223.255.255.255"]) assert.equal(isPublicAddress(ip), true, ip);
});

test("private, loopback, link-local, metadata and embedded-IPv4 ranges are refused (IPv6)", () => {
  for (const ip of ["::", "::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "::ffff:7f00:1", "::127.0.0.1", "64:ff9b::a9fe:a9fe", "64:ff9b:1::1", "100::1", "fc00::1", "fd00:ec2::254", "fd12:3456::1", "fe80::1", "fe80::1%en0", "fec0::1", "ff02::1", "2001::1", "2001:0:4136:e378::1", "2001:10::1", "2001:20::1", "2001:db8::1", "2002:7f00:1::", "2002:a9fe:a9fe::", "3fff::1", "4000::1", "nonsense", ""]) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["2606:4700:4700::1111", "2001:4860:4860::8888", "2a00:1450:4001:80b::200e", "2400:cb00:2048:1::1"]) assert.equal(isPublicAddress(ip), true, ip);
  assert.deepEqual(groups6("::ffff:1.2.3.4"), [0, 0, 0, 0, 0, 0xffff, 0x102, 0x304]);
});

test("the text of an address is checked first", () => {
  for (const u of ["http://a.com/", "ftp://a.com/", "file:///etc/passwd", "https://user:pw@a.com/", "https://a.com:8443/", "https://127.0.0.1/", "https://2130706433/", "https://0x7f.1/", "https://0177.0.0.1/", "https://[::1]/", "https://[::ffff:169.254.169.254]/", "https://localhost/", "https://localhost./", "https://x.localhost/", "https://db.internal/", "https://metadata.google.internal/", "https://printer.local/", "https://intranet/", "javascript:alert(1)", "not a url", `https://a.com/${"x".repeat(2050)}`]) assert.throws(() => checkUrl(u), u);
  assert.equal(checkUrl("https://a.com/x?y=1").host, "a.com");
  assert.equal(checkUrl("https://a.com:443/").port, "");
});

/* A real TLS server on this machine stands in for the internet: the resolver and the address rule are the only things replaced. */
let server: Server;
let port = 0;
let dir = "";
let ca: Buffer;
let hits: string[] = [];

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "gf-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", join(dir, "k"), "-out", join(dir, "c"), "-days", "2", "-subj", "/CN=good.site", "-addext", "subjectAltName=DNS:good.site,DNS:other.site"], { stdio: "ignore" });
  ca = readFileSync(join(dir, "c"));
  server = createServer({ key: readFileSync(join(dir, "k")), cert: ca }, (q, r) => {
    hits.push(`${q.headers.host}${q.url}`);
    const to = (location: string) => r.writeHead(302, { location }).end();
    if (q.url === "/ok") return r.end('{"a":1}');
    if (q.url === "/headers") return r.end(JSON.stringify(q.headers));
    if (q.url === "/loop") return to("/loop");
    if (q.url === "/once") return to("https://other.site/ok");
    if (q.url === "/to-http") return to("http://good.site/ok");
    if (q.url === "/to-ip") return to("https://169.254.169.254/latest/meta-data/");
    if (q.url === "/to-private") return to("https://inside.site/ok");
    if (q.url === "/to-local") return to("https://localhost/ok");
    if (q.url === "/big") return r.end("x".repeat(5_000));
    if (q.url === "/gzip") return r.writeHead(200, { "content-encoding": "gzip" }).end("x");
    if (q.url === "/slow") return void r.write("x");
    if (q.url === "/drip") {
      const t = setInterval(() => r.write("x"), 20);
      q.socket.on("close", () => clearInterval(t));
      return;
    }
    return r.writeHead(404).end();
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  port = (server.address() as AddressInfo).port;
});
after(() => {
  server.closeAllConnections();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

const names: Record<string, string[]> = { "good.site": ["127.0.0.1"], "other.site": ["127.0.0.1"], "inside.site": ["10.0.0.5"], "mixed.site": ["127.0.0.1", "10.0.0.5"], "mapped.site": ["::ffff:169.254.169.254"], "wrong.site": ["127.0.0.1"] };
const deps = (over: Partial<FetchDeps> = {}): Partial<FetchDeps> => ({
  resolve: async (h) => names[h] ?? [],
  isPublic: (ip) => ip === "127.0.0.1" || isPublicAddress(ip),
  request: (o, cb) => request({ ...o, ca }, cb),
  port,
  ...over,
});

test("reads a public https address, follows a checked redirect, sends only fixed headers", async () => {
  const r = await guardedFetch("https://good.site/ok", { deps: deps() });
  assert.equal(r.body.toString(), '{"a":1}');
  const s = await guardedFetch("https://good.site/once", { deps: deps() });
  assert.equal(s.hops, 1);
  assert.equal(new URL(s.url).host, "other.site");
  const h = JSON.parse((await guardedFetch("https://good.site/headers", { deps: deps() })).body.toString());
  assert.deepEqual(Object.keys(h).sort(), ["accept", "accept-encoding", "connection", "host", "user-agent"]);
});

test("refuses private answers, mixed answers and unknown names without connecting", async () => {
  hits = [];
  for (const h of ["inside.site", "mixed.site", "mapped.site", "nowhere.site"]) await assert.rejects(guardedFetch(`https://${h}/ok`, { deps: deps() }), h);
  assert.deepEqual(hits, []);
});

test("redirects to http, IP addresses, local names and private hosts are refused", async () => {
  for (const p of ["/to-http", "/to-ip", "/to-private", "/to-local", "/loop"]) await assert.rejects(guardedFetch(`https://good.site${p}`, { deps: deps() }), p);
});

test("the name is resolved once: a second, private answer is never asked for", async () => {
  let asked = 0;
  const flipping = deps({ resolve: async () => (++asked === 1 ? ["127.0.0.1"] : ["10.0.0.5"]) });
  assert.equal((await guardedFetch("https://good.site/ok", { deps: flipping })).status, 200);
  assert.equal(asked, 1);
});

test("the address really connected to is checked again", async () => {
  // The resolver passes 127.0.0.1 off as public once; the peer check then sees the real peer.
  let first = true;
  await assert.rejects(guardedFetch("https://good.site/ok", { deps: deps({ isPublic: () => (first ? !(first = false) : false) }) }), /public internet/);
});

test("size, time, compression and certificate limits", async () => {
  await assert.rejects(guardedFetch("https://good.site/big", { maxBytes: 4_999, deps: deps() }), /too large/);
  assert.equal((await guardedFetch("https://good.site/big", { maxBytes: 5_000, deps: deps() })).body.length, 5_000);
  await assert.rejects(guardedFetch("https://good.site/gzip", { deps: deps() }), /compression/);
  for (const p of ["/slow", "/drip"]) {
    const t = Date.now();
    await assert.rejects(guardedFetch(`https://good.site${p}`, { ms: 300, deps: deps() }), /too long/);
    assert.ok(Date.now() - t < 1_500);
  }
  await assert.rejects(guardedFetch("https://good.site/ok", { ms: 100, deps: deps({ resolve: () => new Promise(() => {}) }) }), /too long/);
  await assert.rejects(guardedFetch("https://wrong.site/ok", { deps: deps() }), /over https/, "certificate for another name");
});
