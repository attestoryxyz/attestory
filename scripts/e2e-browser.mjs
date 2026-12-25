// Browser end-to-end runs (needs playwright and a local Chrome).
//   live:   the site built and started normally on :7520. One click check of the first listed service, a pasted address, refused
//           addresses, wallet dialog with a fake EIP-6963 MetaMask + Phantom, menu, theme, search, fit and contrast at 320-1440.
//           node scripts/e2e-browser.mjs --live
//   anvil:  1. node scripts/rpc-relay.mjs 49521   2. anvil --port 7521 --chain-id 4663 --fork-url http://127.0.0.1:49521
//           3. node scripts/deploy-anvil.mjs http://127.0.0.1:7521   4. build + start on :7522 with NEXT_PUBLIC_ROBINHOOD_RPC_URL=
//           http://127.0.0.1:7521, NEXT_PUBLIC_ATTESTORY_LOCAL_REGISTRY=<address>, NEXT_PUBLIC_ATTESTORY_LOCAL_TEAM=<anvil account 1>
//           (process environment only)   5. node scripts/e2e-browser.mjs   (floods of strangers' entries, declare, report, answer, replace, evidence file)
// Playwright is loaded from PLAYWRIGHT_PATH when set (absolute path to the package), else from node resolution.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { encodeFunctionData, keccak256, toBytes } from "viem";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const LIVE = process.argv.includes("--live");
// Anvil's public development accounts 1 to 3.
const W = { team: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", service: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", other: "0x90F79bf6EB2c4f870365E785982E1f101E93b906" };
const BASE = process.env.E2E_BASE ?? (LIVE ? "http://localhost:7520" : "http://localhost:7522");
const ANVIL = "http://127.0.0.1:7521";
const results = [];
const errors = [];
const ok = (name, cond, detail = "") => {
  results.push([cond ? "PASS" : "FAIL", name, detail]);
  console.log(cond ? "PASS" : "FAIL", name, detail);
};

const wallet = (acct) => `(() => {
  const ANVIL = ${JSON.stringify(ANVIL)}; const acct = ${JSON.stringify(acct)};
  let chain = localStorage.getItem("e2e-chain") || "0x1"; const listeners = {};
  const emit = (ev, v) => (localStorage.setItem("e2e-chain", chain), listeners[ev] || []).forEach((f) => f(v));
  const fwd = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  const mm = { isMetaMask: true, on(ev, f) { (listeners[ev] = listeners[ev] || []).push(f); }, removeListener() {}, async request({ method, params }) {
    window.__log = window.__log || []; window.__log.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (params[0].chainId !== "0x1237" || !window.__added) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); chain = "0x1237"; emit("chainChanged", chain); return null; }
    if (method === "wallet_addEthereumChain") { window.__added = params[0]; chain = params[0].chainId; emit("chainChanged", chain); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_getCapabilities") throw Object.assign(new Error("not supported"), { code: 4200 });
    if (method === "eth_sendTransaction") { window.__sent = (window.__sent || 0) + 1; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "1", name: "MetaMask", icon, rdns: "io.metamask" }, provider: mm }) }));
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "2", name: "Phantom", icon, rdns: "app.phantom" }, provider: ph }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

const clippedText = (page, root) =>
  page.evaluate((sel) => {
    const out = [];
    for (const rootEl of document.querySelectorAll(sel)) {
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent.trim();
        const el = n.parentElement;
        if (!text || !el || el.closest("[hidden],.sr-only,[aria-hidden=true]")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (!rects.length) continue;
        const box = { l: Math.min(...rects.map((r) => r.left)), r: Math.max(...rects.map((r) => r.right)), t: Math.min(...rects.map((r) => r.top)), b: Math.max(...rects.map((r) => r.bottom)) };
        for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (s.textOverflow === "ellipsis" && a.scrollWidth > a.clientWidth) out.push(`ellipsis "${text.slice(0, 40)}" ${a.scrollWidth}>${a.clientWidth}`);
          const clipX = s.overflowX !== "visible";
          const clipY = s.overflowY !== "visible";
          if (!clipX && !clipY) continue;
          const c = a.getBoundingClientRect();
          const bl = c.left + a.clientLeft;
          const bt = c.top + a.clientTop;
          if ((clipX && (box.l < bl - 1 || box.r > bl + a.clientWidth + 1)) || (clipY && (box.t < bt - 1 || box.b > bt + a.clientHeight + 1)))
            out.push(`clipped "${text.slice(0, 40)}" text ${Math.round(box.l)}-${Math.round(box.r)} box ${Math.round(bl)}-${Math.round(bl + a.clientWidth)} (${a.className || a.tagName})`);
        }
      }
    }
    return [...new Set(out)];
  }, root);


const browser = await chromium.launch({ channel: "chrome" });
async function actor(width = 1280, acct = W.service) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
  if (acct) await ctx.addInitScript(wallet(acct));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { errors.push(e.message); console.log("pageerror", e.message); });
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|blocked by CORS/.test(m.text()) && (errors.push(m.text()), console.log("console error", m.text())));
  return { ctx, page };
}
const visibleConnect = (page) => page.locator("[data-testid=nav-connect]:visible").first();
async function connect(page) {
  await visibleConnect(page).click();
  await page.waitForSelector("[data-testid=wallet-dialog]");
  const phantom = page.locator('[data-testid="wallet-app.phantom"]');
  const phantomOff = (await phantom.count()) > 0 && (await phantom.first().isDisabled());
  await page.locator('[data-testid="wallet-io.metamask"]').click();
  await page.waitForSelector("[data-testid=account-chip]:visible", { timeout: 20000 });
  return phantomOff;
}


const states = (page) => page.locator("[data-testid=result] [data-testid^=item-]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.testid.slice(5), e.dataset.state])));
const PAGES = ["/", "/check", "/services", "/service/cloud-api-near-ai", "/service/api-venice-ai", "/checklist", "/declare", "/evidence", "/token", "/roadmap", "/nothing-here"];

/** Text below WCAG AA against the first opaque background behind it. Gradients and pictures are skipped. */
const lowContrast = (page) =>
  page.evaluate(() => {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgba = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const lum = ([r, g, b]) => { const f = (x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const out = new Set();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      const t = n.textContent.trim();
      if (!t || !el || el.closest("svg,script,style,.sr-only,[aria-hidden=true],button:disabled")) continue;
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || !el.getClientRects().length) continue;
      let bg = null;
      for (let a = el; a; a = a.parentElement) { const x = rgba(getComputedStyle(a).backgroundColor); if (x[3] > 0.99) { bg = x; break; } }
      bg ??= rgba(getComputedStyle(document.documentElement).backgroundColor);
      const [a, b] = [lum(rgba(s.color)), lum(bg)].sort((x, y) => y - x);
      const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700);
      if ((a + 0.05) / (b + 0.05) < (big ? 3 : 4.5)) out.add(`${t.slice(0, 30)} ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
    }
    return [...out];
  });

if (LIVE) {
  {
    const { ctx, page } = await actor(1280, null);
    const hosts = new Set();
    page.on("request", (r) => { const h = new URL(r.url()).host; if (!h.startsWith("localhost") && !r.url().startsWith("data:")) hosts.add(h); });
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const t0 = Date.now();
    await page.click("[data-testid=live-check]");
    const done = await page.waitForSelector("[data-testid=result]", { timeout: 60000 }).then(() => true, () => false);
    ok("one click checks a live enclave in the browser, no wallet", done, `${Date.now() - t0} ms, outside hosts: ${[...hosts].join(", ")}`);
    const s = await states(page);
    ok("signature, patch status, nonce and key are found for the live report", ["endpoint", "intel-signature", "platform-status", "fresh-nonce", "key-binding"].every((k) => s[k] === "found"), JSON.stringify(s));
    ok("rebuild and GPU read not checked", s.rebuild === "not_checked" && s.gpu === "not_checked");
    ok("filing a report asks for a wallet first", /connect/i.test(await page.locator("[data-testid=report-submit]").innerText()), await page.locator("[data-testid=report-submit]").innerText());
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("[data-testid=download]")]);
    const hash = await page.locator("[data-testid=evidence-hash]").textContent();
    const path = await dl.path();
    await page.goto(BASE + "/evidence", { waitUntil: "domcontentloaded" });
    await page.setInputFiles("[data-testid=file-input]", path);
    await page.waitForSelector("[data-testid=file-result]", { timeout: 30000 });
    const outcomes = () => page.locator("[data-testid=file-lines] li").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.item, e.dataset.outcome])));
    const verdict = () => page.locator("[data-testid=file-result]").getAttribute("data-verdict");
    let o = await outcomes();
    ok("the evidence file hashes the same, and its results are worked out again", (await page.locator("[data-testid=file-hash]").textContent()) === hash && (await verdict()) === "holds" && ["intel-signature", "platform-status", "fresh-nonce", "key-binding"].every((k) => o[k] === "same") && o.endpoint === "statement", JSON.stringify(o));
    const forge = async (change) => {
      const f = JSON.parse(readFileSync(path, "utf8"));
      change(f);
      await page.setInputFiles("[data-testid=file-input]", { name: "f.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(f)) });
      await page.waitForSelector("[data-testid=file-result]", { state: "detached", timeout: 10000 }).catch(() => undefined);
      await page.waitForSelector("[data-testid=file-result]", { timeout: 30000 });
    };
    await forge((f) => (f.quote = f.quote.slice(0, 400) + (f.quote[400] === "0" ? "1" : "0") + f.quote.slice(401)));
    ok("a file with one changed digit is shown as altered", (await verdict()) === "altered");
    await forge((f) => { f.host = "bank.example.org"; f.nonce = "0123456789abcdef".repeat(4); for (const i of Object.values(f.items)) i.state = "found"; });
    o = await outcomes();
    ok("a forged file (other host, made-up random value, nine times found) is shown as altered", (await verdict()) === "altered" && o["fresh-nonce"] === "differs" && o.gpu === "differs", JSON.stringify(o));
    ok("its host is called the file's word", /only the word of whoever made the file/.test(await page.locator("[data-testid=file-result]").textContent()));
    ok("no forged state is shown as a result", (await page.locator("[data-testid=file-lines] [data-item=gpu] [data-state=found], [data-testid=file-lines] [data-item=fresh-nonce] [data-state=found]").count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, page } = await actor(1280, null);
    await page.goto(BASE + "/check?url=" + encodeURIComponent("https://example.com/"), { waitUntil: "networkidle" });
    ok("a pasted address in a link waits for a click", (await page.locator("[data-testid=result]").count()) === 0);
    await page.click("[data-testid=run-url]");
    await page.waitForSelector("[data-testid=result]", { timeout: 40000 });
    let s = await states(page);
    ok("a page without a report: endpoint not found, the rest not checked", s.endpoint === "not_found" && s["intel-signature"] === "not_checked" && s.source === "not_checked", JSON.stringify(s));
    await page.fill("#url", "https://localhost/x");
    await page.click("[data-testid=run-url]");
    await page.waitForFunction(() => /not on the public internet/.test(document.querySelector("[data-testid=item-endpoint]")?.textContent ?? ""), null, { timeout: 20000 });
    s = await states(page);
    ok("an internal address is refused and reads not checked", s.endpoint === "not_checked");
    // GitHub sends this address on to raw.githubusercontent.com: a real redirect to another host.
    await page.fill("#url", "https://github.com/attestoryxyz/attestory/raw/main/package.json");
    await page.click("[data-testid=run-url]");
    await page.waitForFunction(() => /passed the request on to another host, raw\.githubusercontent\.com/.test(document.querySelector("[data-testid=item-endpoint]")?.textContent ?? ""), null, { timeout: 20000 });
    s = await states(page);
    ok("an address that redirects to another host gets no credit for it", Object.values(s).every((x) => x === "not_checked"), JSON.stringify(s));
    for (const id of ["inference-tinfoil-sh", "enclave-trymaple-ai"]) {
      await page.click(`[data-testid=run-${id}]`);
      await page.waitForSelector("[data-testid=result]", { timeout: 40000, state: "detached" }).catch(() => undefined);
      await page.waitForSelector("[data-testid=result]", { timeout: 40000 });
      s = await states(page);
      ok(`${id}: recognised, signature not checked`, s.endpoint === "found" && s["intel-signature"] === "not_checked", JSON.stringify(s));
    }
    // Whatever Intel says today, the card must name both lists by number and date, and the item follows the standard one.
    for (const id of ["cloud-api-near-ai", "inference-phala-com", "api-redpill-ai", "api-venice-ai"]) {
      await page.click(`[data-testid=run-${id}]`);
      await page.waitForSelector("[data-testid=result]", { timeout: 40000, state: "detached" }).catch(() => undefined);
      await page.waitForSelector("[data-testid=result]", { timeout: 60000 });
      s = await states(page);
      const text = await page.locator("[data-testid=item-platform-status]").textContent();
      const both = [...text.matchAll(/list \(number (\d+), event of \d{4}-\d\d-\d\d\) gives (?:this machine|it) the status (\w+)/g)].map((m) => m[2]);
      ok(`${id}: patch status names both of Intel's lists`, both.length === 2 && s["platform-status"] === (both[0] === "UpToDate" ? "found" : "mismatch"), both.join(" / "));
      ok(`${id}: repository looked at, measurements not checked without a declaration`, s.source === "found" && s.measurements === "not_checked", (await page.locator("[data-testid=item-source] p").first().textContent()).slice(0, 120));
    }
    await ctx.close();
  }
  {
    const { ctx, page } = await actor(1280, null);
    await page.goto(BASE + "/declare", { waitUntil: "networkidle" });
    await page.fill("#d-domain", "cloud-api.near.ai");
    await page.fill("#d-end", "https://cloud-api.near.ai/v1/attestation/report?nonce={nonce}");
    const file = async () => JSON.parse(await page.locator("[data-testid=declaration-file]").textContent());
    const copy = async () => {
      await page.click("[data-testid=copy-live]");
      await page.waitForFunction(() => /Copied|Nothing was added|nothing to copy|could not be read/.test(document.querySelector("fieldset [role=status]")?.textContent ?? ""), null, { timeout: 40000 });
      return page.locator("fieldset [role=status]").textContent();
    };
    ok("a set is copied from the live report", /as set 1/.test(await copy()) && Object.keys((await file()).measurements[0]).length === 5);
    await page.check("[data-testid=skip-rtmr3]");
    ok("a second set can leave RTMR3 out", /as set 2/.test(await copy()) && (await file()).measurements.length === 2 && !("rtmr3" in (await file()).measurements[1]));
    ok("the same set is not added twice", /already in the form/.test(await copy()) && (await file()).measurements.length === 2);
    await page.click("[data-testid=add-set]");
    ok("an empty set is not written into the file", (await page.locator("[data-testid=set-3]").count()) === 1 && (await file()).measurements.length === 2);
    await page.locator("[data-testid=set-3] input").first().fill("xyz");
    ok("a wrong fingerprint is refused with the reason", /96 lower-case hex/.test(await page.locator("[data-testid=declare-why]").textContent()));
    await page.click("[data-testid=remove-set-3]");
    await page.click("[data-testid=remove-set-1]");
    ok("sets can be removed", (await file()).measurements.length === 1 && !("rtmr3" in (await file()).measurements[0]));
    ok("the form says that RTMR3 can differ between machines", /RTMR3 can differ between machines/.test(await page.locator("[data-testid=rtmr3-note]").textContent()));
    await ctx.close();
  }
  {
    const { ctx, page } = await actor(390, null);
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const hidden = await page.evaluate(() => [...document.querySelectorAll("[data-reveal]")].filter((e) => e.getClientRects().length && +getComputedStyle(e).opacity < 1).length);
    ok("phone home page: no block is still invisible 1.5 s after loading, without scrolling", hidden === 0, `${hidden} hidden`);
    const order = await page.evaluate(() => [...document.querySelectorAll("[data-reveal]")].filter((e) => e.getClientRects().length).map((e) => ({ y: e.getBoundingClientRect().top, t: e.querySelector("h2").textContent.trim() })).sort((a, b) => a.y - b.y).map((x) => x.t));
    ok("phone home page follows the reference's order", ["Check a live", "Services", "Intel platform", "Robinhood Chain", "What a card means", "Who signs what", "How it works", "Where the evidence", "Changes seen", "Do you run"].every((t, i) => order[i]?.startsWith(t)), order.join(" > "));
    await ctx.close();
  }
  {
    // The board as the server sends it, with only the count of unclear differences set by this test.
    const { ctx, page } = await actor(390, null);
    let unclear = 3;
    await page.route("**/api/services", async (route) => {
      const res = await route.fetch();
      const board = await res.json();
      board.notCounted = unclear ? [{ id: board.rows[0].id, host: board.rows[0].host, otherMachine: 0, unclear }] : [];
      await route.fulfill({ response: res, json: board });
    });
    const card = async () => {
      await page.goto(BASE + "/", { waitUntil: "networkidle" });
      return page.locator("[data-testid=changes]").innerText();
    };
    ok("the home card mentions unclear differences", /3 more are unclear: only RTMR3 differed/.test(await card()));
    ok("and it still fits a phone", (await clippedText(page, "a[href='/evidence#changes']")).length === 0);
    unclear = 0;
    ok("without unclear differences it says nothing about them", !/unclear/.test(await card()));
    await ctx.close();
  }
  {
    const { ctx, page } = await actor(1280);
    await page.goto(BASE + "/services", { waitUntil: "domcontentloaded" });
    ok("Phantom listed and disabled", await connect(page));
    ok("chain added on connect (0x1237)", await page.evaluate(() => window.__added?.chainId === "0x1237"));
    await page.locator("[data-testid=account-chip]:visible").click();
    ok("account menu opens", await page.locator("[data-testid=account-menu]").waitFor({ timeout: 5000 }).then(() => true, () => false));
    await page.locator("[data-testid=account-disconnect]").click();
    ok("disconnect returns the Connect button", await visibleConnect(page).isVisible());
    await page.keyboard.press("/");
    await page.waitForSelector("[data-testid=search-dialog]");
    await page.keyboard.type("nonce");
    await page.keyboard.press("Enter");
    await page.waitForURL(/checklist#fresh-nonce/, { timeout: 8000 });
    ok("search opens with / and goes to an item", true);
    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.locator("[data-testid=theme]:visible").click();
    await page.waitForFunction((b) => document.documentElement.dataset.theme !== b, before);
    await page.reload();
    ok("the theme choice survives a reload", (await page.evaluate(() => document.documentElement.dataset.theme)) !== before);
    await ctx.close();
  }
  {
    const { ctx, page } = await actor(390, null);
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await page.locator("[data-testid=menu-open]").click();
    ok("phone menu opens", await page.locator("[data-testid=mobile-menu]").isVisible());
    await page.keyboard.press("Escape");
    ok("Escape closes it", (await page.locator("[data-testid=mobile-menu]").count()) === 0);
    await ctx.close();
  }
  for (const w of [320, 360, 390, 768, 1024, 1280, 1440]) {
    for (const mode of ["before", "after"]) {
      const { ctx, page } = await actor(w);
      const bad = [];
      if (mode === "after") {
        await page.goto(BASE + "/services", { waitUntil: "domcontentloaded" });
        await connect(page);
      }
      for (const path of PAGES) {
        await page.goto(BASE + path, { waitUntil: "load" });
        await page.waitForTimeout(300);
        const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("header")].map((h) => h.scrollWidth - h.clientWidth)));
        if (over > 0) bad.push(`${path} scrolls ${over}px`);
        const clip = (await clippedText(page, "main")).filter((x) => !/^ellipsis/.test(x) && !/modal|max-h-\[520px\]/.test(x));
        if (clip.length) bad.push(`${path} ${clip[0]}`);
        if (mode === "before" && (w === 390 || w === 1440)) {
          for (const theme of ["light", "dark"]) {
            await page.evaluate((t) => { document.documentElement.classList.remove("js"); document.documentElement.dataset.theme = t; }, theme);
            await page.waitForTimeout(250);
            const low = await lowContrast(page);
            if (low.length) bad.push(`${path} ${theme} contrast ${low.slice(0, 4).join("; ")}`);
          }
        }
      }
      ok(`all pages fit @${w} ${mode} connect`, bad.length === 0, bad.slice(0, 6).join(" | "));
      await ctx.close();
    }
  }
  {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE + "/service/cloud-api-near-ai");
    ok("the last server check is readable without JavaScript", (await page.locator("[data-testid=last-result] [data-testid=item-intel-signature]").isVisible()) && (await page.locator("h1").isVisible()));
    await ctx.close();
  }
  const health = await Promise.all(Array.from({ length: 80 }, () => fetch(BASE + "/api/health").then((r) => r.status)));
  ok("80 health requests at once are all answered", health.every((x) => x === 200));
  const local = (await fetch(BASE + "/deploy")).status;
  ok("the owner's deploy page is gone", local === 404, String(local));
} else {
  const done = async (page, label) => {
    await page.waitForFunction(() => /done|failed/.test(document.querySelector("[data-testid=write-status]")?.dataset.step ?? ""), null, { timeout: 60000 });
    const step = await page.locator("[data-testid=write-status]").first().getAttribute("data-step");
    ok(label, step === "done", (await page.locator("[data-testid=write-status]").first().textContent()).slice(0, 160));
  };
  const HOST = "cloud-api.near.ai"; // only on this local chain
  const rpc = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw new Error(`${method}: ${r.error.message}`); return r.result; };
  const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/registry-abi.json", import.meta.url)));
  const REG = process.env.E2E_REGISTRY;
  const h = (s) => keccak256(toBytes(s));
  const send = async (from, functionName, args) => {
    const hash = await rpc("eth_sendTransaction", [{ from, to: REG, gas: "0x7a120", data: encodeFunctionData({ abi, functionName, args }) }]);
    const r = await rpc("eth_getTransactionReceipt", [hash]);
    if (r?.status !== "0x1") throw new Error(`${functionName} failed`);
  };
  const crowd = Array.from({ length: 50 }, (_, i) => `0x${(0xf0000 + i).toString(16).padStart(40, "0")}`);
  for (const a of crowd) {
    await rpc("anvil_impersonateAccount", [a]);
    await rpc("anvil_setBalance", [a, "0xde0b6b3a7640000"]);
    await send(a, "declare", [HOST, h("spam"), h(""), h("")]);
  }
  ok("50 strangers declare for the domain first", true);
  const svc = await actor(1280, W.service);
  await svc.page.goto(BASE + "/declare", { waitUntil: "domcontentloaded" });
  ok("Phantom disabled, MetaMask connected, chain added", (await connect(svc.page)) && (await svc.page.evaluate(() => window.__added?.chainId === "0x1237")));
  await svc.page.fill("#d-domain", HOST);
  await svc.page.fill("#d-end", `https://${HOST}/v1/attestation/report?nonce={nonce}`);
  ok("the declaration file names the connected wallet", (await svc.page.locator("[data-testid=declaration-file]").textContent()).includes(W.service.toLowerCase()));
  await svc.page.click("[data-testid=declare-submit]");
  await done(svc.page, "the service declares");
  await svc.page.waitForSelector("[data-testid=declaration]", { timeout: 20000 });
  ok("strangers' declarations are counted and paged", /of 51 declarations by addresses the domain does not list/.test(await svc.page.locator("[data-testid=registry-panel]").textContent()));
  ok("an address the domain does not list is not called the service", /Address not confirmed by the domain/.test(await svc.page.locator("[data-testid=declaration]").first().textContent()) && (await svc.page.locator("[data-testid=declaration-own]").count()) === 0);

  const file = async (acct, label, clicks) => {
    const a = await actor(1280, acct);
    await a.page.goto(BASE + "/check", { waitUntil: "domcontentloaded" });
    await connect(a.page);
    await a.page.click("[data-testid=run-cloud-api-near-ai]");
    await a.page.waitForSelector("[data-testid=result]", { timeout: 60000 });
    const [dl] = await Promise.all([a.page.waitForEvent("download"), a.page.click("[data-testid=download]")]);
    for (let i = 0; i < clicks; i++) {
      await a.page.locator("[data-testid=report-submit]").click();
      if (i + 1 < clicks) await a.page.waitForSelector("text=Point my earlier report", { timeout: 20000 });
    }
    await done(a.page, label);
    return { ...a, path: await dl.path() };
  };
  const r1 = await file(W.team, "the team files a report", 1);
  await r1.page.waitForSelector("[data-testid=report-1]", { timeout: 20000 });
  ok("the report appears in the team tab", true);
  await r1.page.goto(BASE + "/evidence", { waitUntil: "domcontentloaded" });
  await r1.page.setInputFiles("[data-testid=file-input]", r1.path);
  await r1.page.waitForSelector("[data-testid=file-result]", { timeout: 30000 });
  const lines = await r1.page.locator("[data-testid=file-chain] [data-state]").evaluateAll((e) => e.map((x) => x.dataset.state));
  ok("its evidence file holds and matches the hash and results on chain", (await r1.page.locator("[data-testid=file-result]").getAttribute("data-verdict")) === "holds" && lines.length === 2 && lines.every((x) => x === "found") && /the team's address/.test(await r1.page.locator("[data-testid=file-chain]").textContent()), lines.join(","));

  for (let i = 0; i < 30; i++) await send(crowd[0], "reportDomain", [HOST, 1, 1n, h(`spam ${i}`), 0n]);
  for (const a of crowd.slice(0, 7)) for (let i = 0; i < 8; i++) await send(a, "reply", [1n, h(`spam ${i}`)]);
  ok("a stranger files 30 reports and 7 strangers add 56 answers", true);
  // The domain lists the service's wallet: only this answer is a stand-in, everything else is read from the chain.
  await svc.page.route("**/api/declaration*", (r) => r.fulfill({ json: { found: true, value: { version: 1, domain: HOST, endpoints: [`https://${HOST}/v1/attestation/report?nonce={nonce}`], measurements: [], repo: null, addresses: [W.service.toLowerCase()] } } }));
  await svc.page.goto(BASE + "/service/cloud-api-near-ai", { waitUntil: "domcontentloaded" });
  await svc.page.waitForSelector("[data-testid=declaration-own]", { timeout: 30000 });
  ok("the service's own declaration is shown past 50 earlier ones", /Declared by the service/.test(await svc.page.locator("[data-testid=declaration-own]").textContent()));
  ok("the team's report is shown past 30 newer ones", await svc.page.locator("[data-testid=report-1]").isVisible());
  await svc.page.locator("[data-testid=reply-open-1]").click({ timeout: 30000 });
  await svc.page.fill("#reply-1", "We publish the source here: https://example.org/source");
  await svc.page.click("[data-testid=reply-submit]");
  await svc.page.waitForSelector("[data-testid=report-1] [data-testid=reply-own]", { timeout: 40000 });
  ok("the service's answer is shown past 56 earlier ones", /Answer by the service/.test(await svc.page.locator("[data-testid=reply-own]").textContent()));
  await svc.page.click("[data-testid=tab-others]");
  await svc.page.click("[data-testid=more-reports]");
  await svc.page.waitForSelector("[data-testid=report-2]", { timeout: 30000 });
  ok("older reports by others can be reached", true);

  const r2 = await file(W.team, "the team replaces its report with a newer one", 2);
  await r2.page.waitForSelector("text=Replaced by report 32", { timeout: 20000 });
  ok("both reports stay readable and point at each other", (await r2.page.locator("text=Replaces report 1").count()) === 1);

  const o = await file(W.other, "a stranger files a report", 1);
  await o.page.click("[data-testid=tab-others]");
  await o.page.waitForSelector("[data-testid=report-33]", { timeout: 20000 });
  ok("it is shown under others with the address", (await o.page.locator("[data-testid=report-33]").textContent()).toLowerCase().includes(W.other.toLowerCase()));
  ok("a stranger gets no answer button", (await o.page.locator("[data-testid^=reply-open]").count()) === 0);
}

ok("no page error and no console error in any run", errors.length === 0, [...new Set(errors)].slice(0, 3).join(" | "));
await browser.close();
const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
