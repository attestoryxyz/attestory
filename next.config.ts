import type { NextConfig } from "next";
import { SERVICES } from "./src/config/services";

/*
 * Content-Security-Policy. connect-src lists every host the browser talks to: this site (the /api relay), the Robinhood Chain
 * RPCs used as read fallbacks (and the configured one, also a localhost RPC for local end-to-end builds) and the listed
 * services. Nothing is framed. Next.js inline bootstrap scripts need 'unsafe-inline'
 * without a nonce setup (a nonce would make every page dynamic). Browser wallets inject from their extension, which a page
 * CSP does not block.
 */
const origin = (u?: string) => {
  try {
    return u ? new URL(u).origin : "";
  } catch {
    return "";
  }
};

const connect = [
  "'self'",
  "https://rpc.mainnet.chain.robinhood.com",
  "https://robinhood-rpc.publicnode.com",
  "https://robinhood.drpc.org",
  // Listed services that allow browsers to read their report directly (src/config/services.ts). Pasted addresses go through the server.
  ...SERVICES.map((x) => `https://${x.host}`),
  origin(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL),
]
  .filter((v, i, all) => v && all.indexOf(v) === i)
  .join(" ");

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  `connect-src ${connect}`,
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Next writes agent instruction files at the repo root unless this is off.
  // The public repository carries no Markdown but its README.
  agentRules: false,
  // Put metadata in <head> for every client, so titles, canonicals and share
  // cards are in the first HTML any crawler or link previewer reads.
  htmlLimitedBots: /.*/,
  // Lets a second build (local end-to-end tests) live next to the production one.
  // Self-contained server for the Docker image (Coolify); Vercel ignores it.
  output: "standalone",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The forge tests are not part of the site bundle.
  outputFileTracingExcludes: { "*": ["contracts/**"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          // Only this host: no includeSubDomains and no preload.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
