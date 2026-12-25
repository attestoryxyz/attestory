#!/usr/bin/env node
// Turns the original brand files into everything the site ships: public/brand/*.webp, the favicon set and the share image.
//   node scripts/make-assets.mjs --from "<folder with attestory.png, ATTESTORY.jpg and ATTESTORY_BANNER.jpg>"
//     all of it, and prints OG_V for src/lib/seo.ts;
//   node scripts/make-assets.mjs
//     only the icons, rebuilt from public/brand.
// The mark in the page itself is a vector path traced from attestory.png.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
mkdirSync(p("public/brand"), { recursive: true });

const at = process.argv.indexOf("--from");
if (at > 0) {
  const src = process.argv[at + 1];
  await sharp(`${src}/attestory.png`).trim({ threshold: 1 }).webp({ quality: 92, alphaQuality: 100 }).toFile(p("public/brand/attestory-mark.webp"));
  await sharp(`${src}/ATTESTORY.jpg`).resize(1024, 1024).webp({ quality: 92 }).toFile(p("public/brand/attestory-logo.webp"));
  // Share image 1200x630: the middle of the banner.
  const banner = sharp(`${src}/ATTESTORY_BANNER.jpg`);
  const { width, height } = await banner.metadata();
  const w = Math.round((height * 1200) / 630);
  await banner.extract({ left: Math.round((width - w) / 2), top: 0, width: w, height }).resize(1200, 630).jpeg({ quality: 90 }).toFile(p("src/app/opengraph-image.jpg"));
  console.log(`OG_V = "${createHash("sha256").update(readFileSync(p("src/app/opengraph-image.jpg"))).digest("hex").slice(0, 8)}" (src/lib/seo.ts)`);
}

const logo = readFileSync(p("public/brand/attestory-logo.webp"));
const crop = (keep) => {
  const side = Math.round(1024 * keep);
  const off = Math.round((1024 - side) / 2);
  return sharp(logo).extract({ left: off, top: off, width: side, height: side });
};
await crop(0.86).resize(192, 192).png().toFile(p("src/app/icon.png"));
await crop(0.86).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));

// favicon.ico with 16, 32 and 48 px images, made from the rounded tile alone.
const tight = await sharp(p("public/brand/attestory-mark.webp")).png().toBuffer();
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => sharp(tight).resize(s, s, { kernel: "lanczos3" }).ensureAlpha().png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));
