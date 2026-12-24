#!/usr/bin/env node
/**
 * Draws the README comparison chart from real benchmark data.
 *
 * Input:  benchmarks/public-links.json   (written by scripts/bench-public-links.mjs)
 * Output: docs/assets/readme-compare.svg
 *
 * Visual style: hand-drawn black ink on white paper (xkcd / Prism README chart),
 * with the Patrick Hand font embedded so the chart renders the same everywhere.
 * The drawing is deterministic: the same JSON always produces the same SVG.
 *
 * Usage:
 *   npm run chart
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = process.env.CHART_DATA || path.join(ROOT, "benchmarks", "public-links.json");
const FONT = path.join(ROOT, "docs", "assets", "fonts", "patrick-hand-latin.woff2");
const OUT = process.env.CHART_OUT || path.join(ROOT, "docs", "assets", "readme-compare.svg");

const W = 820;
const H = 480;
const INK = "#0b0b0b";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(0x5eed1e);
const jitter = (amp = 1) => (rand() * 2 - 1) * amp;
const n = (value) => Number(value.toFixed(1));

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wline(x1, y1, x2, y2, amp = 1.1) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const bend = (len > 16 ? jitter(amp) : jitter(amp * 0.35)) * 1.7;
  const mx = (x1 + x2) / 2 + (-dy / len) * bend;
  const my = (y1 + y2) / 2 + (dx / len) * bend;
  const jx = amp * 0.33;
  return `M ${n(x1 + jitter(jx))} ${n(y1 + jitter(jx))} Q ${n(mx)} ${n(my)} ${n(x2 + jitter(jx))} ${n(y2 + jitter(jx))}`;
}

function sketchLine(x1, y1, x2, y2, { amp = 1.1, width = 2, opacity = 0.92 } = {}) {
  const a = `<path d="${wline(x1, y1, x2, y2, amp)}" stroke-width="${width}" opacity="${opacity}"/>`;
  const b = `<path d="${wline(x1, y1, x2, y2, amp * 0.85)}" stroke-width="${n(width * 0.55)}" opacity="${n(opacity * 0.55)}"/>`;
  return a + b;
}

function text(x, y, value, { size = 16, anchor = "start", opacity = 1, letter = 0 } = {}) {
  return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" text-anchor="${anchor}" fill="${INK}" stroke="none" opacity="${opacity}"${letter ? ` letter-spacing="${letter}"` : ""}>${esc(value)}</text>`;
}

function hatch(x, y, w, h, clipId, { dense = true } = {}) {
  const lines = [];
  const step = dense ? 3.3 : 8.2;
  const amp = dense ? 0.35 : 0.55;
  for (let sx = x - h - 2; sx < x + w + 2; sx += step) {
    const x1 = sx + jitter(amp);
    const y1 = y + h + 1 + jitter(amp);
    const x2 = sx + h + 1 + jitter(amp);
    const y2 = y - 1 + jitter(amp);
    lines.push(`<path d="M ${n(x1)} ${n(y1)} L ${n(x2)} ${n(y2)}" stroke-width="${dense ? 1.2 : 1}" opacity="${dense ? 0.86 : 0.62}"/>`);
  }
  return `<g clip-path="url(#${clipId})">${lines.join("")}</g>`;
}

function bar({ x, y, w, h, dense, id }) {
  const r = 1.6;
  const outline = [
    sketchLine(x - r, y, x + w + r, y, { amp: 0.75, width: 2 }),
    sketchLine(x + w, y - r, x + w, y + h + r, { amp: 0.75, width: 2 }),
    sketchLine(x + w + r, y + h, x - r, y + h, { amp: 0.75, width: 2 }),
    sketchLine(x, y + h + r, x, y - r, { amp: 0.75, width: 2 }),
  ].join("");
  return `<clipPath id="${id}"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/></clipPath>${hatch(x, y, w, h, id, { dense })}${outline}`;
}

function swatch(x, y, dense, id) {
  return bar({ x, y, w: 26, h: 13, dense, id });
}

function mb(bytes) {
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function secs(ms) {
  return `${(ms / 1000).toFixed(1)} s`;
}

function main() {
  if (!fs.existsSync(DATA)) throw new Error(`Missing ${path.relative(ROOT, DATA)}; run npm run bench:links first.`);
  if (!fs.existsSync(FONT)) throw new Error(`Missing ${path.relative(ROOT, FONT)}.`);
  const data = JSON.parse(fs.readFileSync(DATA, "utf8"));
  const fontB64 = fs.readFileSync(FONT).toString("base64");
  const posts = data.posts || [];
  if (!posts.length) throw new Error("No benchmark posts in the data file.");

  const axisX = 210;
  const axisTop = 136;
  const axisRight = 650;
  const axisBottom = 372;
  const maxSeconds = 30;
  const xFor = (seconds) => axisX + (seconds / maxSeconds) * (axisRight - axisX);

  const groups = posts.map((post) => ({
    label: post.label || post.url,
    size: post.fileSize ? mb(post.fileSize) : "",
    oursMs: post.medians?.oursMs,
    telegramMs: post.medians?.telegramMs,
    runs: post.runs?.filter((run) => run.flow === "ours").length || 0,
  })).filter((g) => typeof g.oursMs === "number" && typeof g.telegramMs === "number");

  if (!groups.length) throw new Error("No usable medians in the benchmark data.");

  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="chart-title chart-desc">`);
  parts.push(`<title id="chart-title">From link to the whole video: our web downloader vs Telegram's public embed player</title>`);
  const desc = groups
    .map((g) => `${g.label}: ${secs(g.oursMs)} vs ${secs(g.telegramMs)}`)
    .join("; ");
  parts.push(`<desc id="chart-desc">Median seconds from opening a public post link until 100% of the MP4 bytes are fetched. ${esc(desc)}. Headless Chromium, fresh cache, median of ${groups[0].runs || 3} runs.</desc>`);
  parts.push(`<style>
@font-face{font-family:'Patrick Hand';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${fontB64}) format('woff2');}
text{font-family:'Patrick Hand','Comic Sans MS',cursive;}
</style>`);
  parts.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

  // Title + subtitle
  parts.push(text(W / 2, 47, "From link to the whole video", { size: 33, anchor: "middle" }));
  parts.push(text(W / 2, 75, "median seconds until 100% of the MP4 is fetched · 3 runs · shorter is faster", { size: 15, anchor: "middle", opacity: 0.9 }));

  // Legend
  parts.push(`<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">`);
  parts.push(swatch(166, 91, true, "swatch-ours"));
  parts.push(swatch(439, 91, false, "swatch-tg"));
  parts.push(`</g>`);
  parts.push(text(200, 104, "Web downloader (tdl.aether-dz.cv)", { size: 15.5 }));
  parts.push(text(473, 104, "Telegram public embed player", { size: 15.5 }));

  // Grid lines and ticks
  parts.push(`<g fill="none" stroke="${INK}" stroke-linecap="round">`);
  for (let s = 5; s <= maxSeconds; s += 5) {
    const gx = xFor(s);
    const segments = s === maxSeconds ? 3 : 1;
    for (let k = 0; k < segments; k += 1) {
      const y1 = axisTop + 4 + jitter(1.2);
      const y2 = axisBottom - 10 + jitter(1.2);
      parts.push(`<path d="${wline(gx + k * 0.6, y1, gx + k * 0.4, y2, 0.8)}" stroke-width="1" stroke-dasharray="1 5.5" opacity="${0.3 - k * 0.06}"/>`);
    }
  }
  parts.push(`</g>`);

  // Axes
  parts.push(`<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">`);
  parts.push(sketchLine(axisX, axisTop, axisX, axisBottom, { amp: 1.3, width: 2.2 }));
  parts.push(sketchLine(axisX, axisBottom, axisRight + 6, axisBottom, { amp: 1.3, width: 2.2 }));
  for (let s = 0; s <= maxSeconds; s += 5) {
    const tx = xFor(s);
    parts.push(`<path d="${wline(tx, axisBottom - 1, tx + jitter(0.4), axisBottom + 8, 0.5)}" stroke-width="1.6" opacity="0.9"/>`);
  }
  parts.push(`</g>`);
  for (let s = 0; s <= maxSeconds; s += 5) {
    parts.push(text(xFor(s), 396, String(s), { size: 15, anchor: "middle" }));
  }

  // Bars
  const tops = [];
  const groupTopStart = 146;
  const blockHeight = 52;
  const groupGap = 26;

  parts.push(`<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">`);
  groups.forEach((group, index) => {
    const top = groupTopStart + index * (blockHeight + groupGap);
    tops.push(top);
    const oursSeconds = group.oursMs / 1000;
    const tgSeconds = group.telegramMs / 1000;
    const oursW = Math.max(8, xFor(oursSeconds) - axisX);
    const tgW = Math.max(8, xFor(tgSeconds) - axisX);
    const barH = 22;

    // Left labels
    parts.push(`</g>`);
    parts.push(text(32, top + 19, group.label, { size: 20 }));
    const ratio = group.telegramMs / group.oursMs;
    const secondLine = `${group.size}${group.size ? " · " : ""}${ratio.toFixed(1)}× faster`;
    parts.push(text(32, top + 39, secondLine, { size: 14.5, opacity: 0.88 }));
    parts.push(`<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">`);

    // Our bar
    parts.push(bar({ x: axisX + 2, y: top, w: oursW, h: barH, dense: true, id: `bar-ours-${index}` }));
    // Telegram bar
    parts.push(bar({ x: axisX + 2, y: top + 30, w: tgW, h: barH, dense: false, id: `bar-tg-${index}` }));

    // Value labels
    parts.push(`</g>`);
    parts.push(text(axisX + 2 + oursW + 9, top + 18, secs(group.oursMs), { size: 18 }));
    parts.push(text(axisX + 2 + tgW + 9, top + 48, secs(group.telegramMs), { size: 18 }));
    parts.push(`<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">`);
  });
  parts.push(`</g>`);

  // Footnote
  const date = data.generatedAt
    ? new Date(data.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : "";
  const footer = [
    `Headless Chromium · fresh context · cache off · same network${date ? ` · ${date}` : ""} · median of 3 alternating runs`,
    "Ours: tdl.aether-dz.cv/downloader.html — paste the link, press Download.",
    "Telegram: the post's public embed player, played muted until fully buffered - not the Telegram app.",
    "Raw data: benchmarks/public-links.json · harness: scripts/bench-public-links.mjs",
  ];
  footer.forEach((line, index) => {
    parts.push(text(32, 421 + index * 17, line, { size: 12.1, opacity: 0.82 }));
  });

  parts.push(`</svg>`);
  const svg = parts.join("\n") + "\n";
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, svg);
  console.log(`Wrote ${path.relative(ROOT, OUT)} (${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB) from ${path.relative(ROOT, DATA)}`);
}

main();
