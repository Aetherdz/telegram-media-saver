#!/usr/bin/env node
/**
 * Build docs/assets/readme-downloads.svg from the repo's GitHub releases.
 *
 * Reads the GitHub Releases API (public data, no dependencies), sums every
 * release asset's download_count, and draws a smooth cumulative curve in the
 * site's navy/blue/orange palette. Run manually with `npm run chart`, or let
 * .github/workflows/readme-chart.yml refresh it on publish, on a schedule,
 * and on demand.
 */

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = process.env.README_CHART_REPO || "Aetherdz/telegram-media-saver";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "docs", "assets", "readme-downloads.svg");
const ICON = path.join(ROOT, "docs", "assets", "icon32.png");
const FONT = path.join(ROOT, "docs", "assets", "fonts", "space-grotesk-latin.woff2");

const FONT_STACK =
  "'Space Grotesk', 'IBM Plex Sans Arabic', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

async function fetchReleases() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "telegram-media-saver-readme-chart",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  const releases = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await fetch(
      `https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`,
      { headers },
    );
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`GitHub API ${res.status} for ${REPO} releases: ${body.slice(0, 200)}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch)) throw new Error("Unexpected GitHub releases payload");
    releases.push(...batch);
    if (batch.length < 100) break;
  }
  return releases;
}

function releaseList(releases) {
  return releases
    .filter((r) => r && !r.draft && r.published_at)
    .map((r) => {
      const when = new Date(r.published_at);
      const downloads = (r.assets || []).reduce(
        (sum, asset) => sum + (Number(asset.download_count) || 0),
        0,
      );
      return { tag: r.tag_name || r.name || "release", when, downloads };
    })
    .filter((r) => !Number.isNaN(r.when.getTime()))
    .sort((a, b) => a.when - b.when);
}

function niceScale(maxValue) {
  const max = Math.max(1, maxValue);
  if (max <= 4) return { max: Math.max(4, Math.ceil(max)), step: 1 };
  const magnitude = 10 ** Math.floor(Math.log10(max));
  for (const mult of [1, 2, 2.5, 5, 10, 20, 25, 50]) {
    const step = mult * (magnitude / 10);
    if (!Number.isFinite(step) || step <= 0) continue;
    const top = Math.ceil(max / step) * step;
    if (top / step <= 4) return { max: top, step };
  }
  const step = Math.ceil(max / 4);
  return { max: step * 4, step };
}

/** Fritsch-Carlson monotone cubic interpolation: a smooth curve that never overshoots. */
function smoothCurve(points, baseline) {
  const n = points.length;
  if (n === 0) return { line: "", area: "" };
  if (n === 1) {
    const { x, y } = points[0];
    return {
      line: `M ${x} ${y}`,
      area: `M ${x} ${y} L ${x} ${baseline} Z`,
    };
  }
  const dx = [];
  const slope = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = points[i + 1].x - points[i].x;
    slope[i] = (points[i + 1].y - points[i].y) / dx[i];
  }
  const tangent = new Array(n);
  tangent[0] = slope[0];
  tangent[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (slope[i - 1] * slope[i] <= 0) {
      tangent[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangent[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
    }
  }
  let line = `M ${round(points[0].x)} ${round(points[0].y)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = dx[i];
    const c1x = p0.x + h / 3;
    const c1y = p0.y + (tangent[i] * h) / 3;
    const c2x = p1.x - h / 3;
    const c2y = p1.y - (tangent[i + 1] * h) / 3;
    line += ` C ${round(c1x)} ${round(c1y)}, ${round(c2x)} ${round(c2y)}, ${round(p1.x)} ${round(p1.y)}`;
  }
  const first = points[0];
  const last = points[n - 1];
  const area = `${line} L ${round(last.x)} ${round(baseline)} L ${round(first.x)} ${round(baseline)} Z`;
  return { line, area };
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function fmt(value) {
  return Number(value).toLocaleString("en-US");
}

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function timeLabel(date) {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${dd} ${MONTHS[date.getUTCMonth()]} · ${hh}:${mm} UTC`;
}

function dateLabel(date) {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${dd} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function chipWidth(text) {
  // Space Grotesk 600 at 12.5px averages about 6.9px per glyph; pad generously.
  return Math.ceil(34 + text.length * 7.1);
}

function buildSvg(releases, iconBase64, fontBase64) {
  const W = 800;
  const H = 450;
  const PLOT = { left: 108, right: 700, top: 150, bottom: 352 };

  const total = releases.reduce((sum, r) => sum + r.downloads, 0);
  const cumulative = [];
  let running = 0;
  for (const r of releases) {
    running += r.downloads;
    cumulative.push(running);
  }
  const scale = niceScale(running);
  const ticks = [];
  for (let v = 0; v <= scale.max + 1e-9; v += scale.step) ticks.push(Math.round(v * 1000) / 1000);

  const firstTime = releases.length ? releases[0].when.getTime() : 0;
  const lastTime = releases.length ? releases[releases.length - 1].when.getTime() : 0;
  const span = lastTime - firstTime;
  const plotWidth = PLOT.right - PLOT.left;
  const plotHeight = PLOT.bottom - PLOT.top;

  const points = releases.map((r, i) => {
    const t = r.when.getTime();
    const fx =
      releases.length === 1 ? 0.5 : span > 0 ? (t - firstTime) / span : i / (releases.length - 1);
    return {
      ...r,
      x: PLOT.left + fx * plotWidth,
      y: PLOT.bottom - (cumulative[i] / scale.max) * plotHeight,
      cumulative: cumulative[i],
    };
  });

  const { line, area } = smoothCurve(points, PLOT.bottom);

  const grid = ticks
    .map((tick) => {
      const y = round(PLOT.bottom - (tick / scale.max) * plotHeight);
      const isZero = tick === 0;
      return [
        `<line x1="${PLOT.left}" y1="${y}" x2="${PLOT.right}" y2="${y}" stroke="${isZero ? "rgba(140,180,255,0.26)" : "rgba(140,180,255,0.11)"}" stroke-width="1" ${isZero ? "" : 'stroke-dasharray="2 6"'} />`,
        `<text x="${PLOT.left - 12}" y="${round(y + 4)}" text-anchor="end" class="tick">${esc(fmt(tick))}</text>`,
      ].join("");
    })
    .join("\n    ");

  const dots = points
    .map((p, i) => {
      const latest = i === points.length - 1;
      const first = i === 0 && points.length > 1;
      const color = latest ? "#ffb13d" : "#2f9bff";
      const glowColor = latest ? "#ffb13d" : "#2f9bff";
      const valueX = first ? p.x + 14 : p.x;
      const valueY = first ? Math.max(p.y - 13, 128) : Math.max(p.y - 19, 128);
      const valueAnchor = first ? "start" : "middle";
      return [
        `<circle cx="${round(p.x)}" cy="${round(p.y)}" r="${latest ? 15 : 12}" fill="${glowColor}" opacity="0.16" />`,
        `<circle cx="${round(p.x)}" cy="${round(p.y)}" r="${latest ? 7.5 : 6.5}" fill="#071021" stroke="${color}" stroke-width="3" />`,
        `<circle cx="${round(p.x)}" cy="${round(p.y)}" r="${latest ? 3.4 : 2.8}" fill="#ffffff" />`,
        `<text x="${round(valueX)}" y="${round(valueY)}" text-anchor="${valueAnchor}" class="value">${esc(fmt(p.cumulative))}</text>`,
      ].join("\n    ");
    })
    .join("\n    ");

  const xLabels = points
    .map((p) => {
      const tag = esc(p.tag);
      const detail = esc(`${timeLabel(p.when)} · +${fmt(p.downloads)}`);
      return [
        `<text x="${round(p.x)}" y="380" text-anchor="middle" class="xtag">${tag}</text>`,
        `<text x="${round(p.x)}" y="398" text-anchor="middle" class="xdetail">${detail}</text>`,
      ].join("\n    ");
    })
    .join("\n    ");

  // Top-right stat chips, right-aligned.
  const chipY = 32;
  const chipH = 28;
  const chipGap = 8;
  const downloadsText = `${fmt(total)} ${total === 1 ? "download" : "downloads"}`;
  const releasesText = `${fmt(releases.length)} ${releases.length === 1 ? "release" : "releases"}`;
  const rightEdge = 760;
  const dlW = chipWidth(downloadsText);
  const relW = chipWidth(releasesText);
  const dlX = rightEdge - dlW;
  const relX = dlX - chipGap - relW;

  const last = points.length ? points[points.length - 1] : null;
  const latestLabel = last
    ? `Latest release ${last.tag} · ${dateLabel(last.when)}`
    : "No published releases yet";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="chart-title chart-desc">
  <title id="chart-title">Release downloads — Telegram Media Saver</title>
  <desc id="chart-desc">Cumulative GitHub downloads across releases: ${esc(points.map((p) => `${p.tag} ${fmt(p.cumulative)}`).join(", ") || "no releases yet")}.</desc>
  <defs>
    <style>
      @font-face { font-family: "Space Grotesk"; src: url(data:font/woff2;base64,${fontBase64}) format("woff2"); font-weight: 300 700; font-style: normal; }
      text { font-family: ${FONT_STACK}; }
      .brand { font-size: 12.5px; font-weight: 600; fill: #a8bddb; letter-spacing: 0.02em; }
      .title { font-size: 27px; font-weight: 700; fill: #f5f9ff; letter-spacing: -0.01em; }
      .subtitle { font-size: 12.5px; font-weight: 400; fill: #8ea6c6; }
      .tick { font-size: 12px; font-weight: 500; fill: #7690b4; }
      .xtag { font-size: 14.5px; font-weight: 600; fill: #e8f1ff; }
      .xdetail { font-size: 11.5px; font-weight: 400; fill: #7b8ea8; }
      .value { font-size: 17px; font-weight: 700; fill: #f5f9ff; }
      .chip { font-size: 12.5px; font-weight: 600; }
      .foot { font-size: 11px; font-weight: 500; fill: #5f779a; letter-spacing: 0.02em; }
    </style>
    <linearGradient id="card" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0a1830"/>
      <stop offset="0.55" stop-color="#060f1f"/>
      <stop offset="1" stop-color="#040912"/>
    </linearGradient>
    <radialGradient id="haloBlue" cx="0.84" cy="0.08" r="0.72">
      <stop offset="0" stop-color="#2f9bff" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#2f9bff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="haloOrange" cx="0.06" cy="0.96" r="0.55">
      <stop offset="0" stop-color="#ffb13d" stop-opacity="0.10"/>
      <stop offset="1" stop-color="#ffb13d" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="line" x1="${PLOT.left}" y1="0" x2="${PLOT.right}" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#6cc4ff"/>
      <stop offset="0.55" stop-color="#2f9bff"/>
      <stop offset="1" stop-color="#ffb13d"/>
    </linearGradient>
    <linearGradient id="areaFill" x1="0" y1="${PLOT.top}" x2="0" y2="${PLOT.bottom}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#2f9bff" stop-opacity="0.34"/>
      <stop offset="0.7" stop-color="#2f9bff" stop-opacity="0.08"/>
      <stop offset="1" stop-color="#2f9bff" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="cardClip"><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="20"/></clipPath>
    <filter id="lineGlow" x="-10%" y="-30%" width="120%" height="160%">
      <feGaussianBlur stdDeviation="6"/>
    </filter>
  </defs>

  <g clip-path="url(#cardClip)">
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="20" fill="url(#card)"/>
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="url(#haloBlue)"/>
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="url(#haloOrange)"/>
    <g opacity="0.55" stroke="rgba(140,180,255,0.045)" stroke-width="1">
      ${Array.from({ length: 12 }, (_, i) => `<line x1="${40 + i * 66}" y1="118" x2="${40 + i * 66}" y2="410"/>`).join("")}
    </g>
  </g>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="20" fill="none" stroke="rgba(120,180,255,0.16)"/>

  <!-- header -->
  <image href="data:image/png;base64,${iconBase64}" x="40" y="27" width="22" height="22" />
  <text x="70" y="43" class="brand">Telegram Media Saver · GitHub Releases</text>
  <text x="40" y="81" class="title">Release downloads</text>
  <text x="40" y="102" class="subtitle">Cumulative downloads across every published release</text>

  <g>
    <rect x="${relX}" y="${chipY}" width="${relW}" height="${chipH}" rx="14" fill="rgba(47,155,255,0.12)" stroke="rgba(108,196,255,0.34)"/>
    <circle cx="${relX + 16}" cy="${chipY + chipH / 2}" r="3.4" fill="#2f9bff"/>
    <text x="${relX + 26}" y="${chipY + 18}" class="chip" fill="#bfe0ff">${esc(releasesText)}</text>
    <rect x="${dlX}" y="${chipY}" width="${dlW}" height="${chipH}" rx="14" fill="rgba(255,177,61,0.12)" stroke="rgba(255,177,61,0.38)"/>
    <circle cx="${dlX + 16}" cy="${chipY + chipH / 2}" r="3.4" fill="#ffb13d"/>
    <text x="${dlX + 26}" y="${chipY + 18}" class="chip" fill="#ffd79a">${esc(downloadsText)}</text>
  </g>

  <!-- plot -->
  <g>
    ${grid}
  </g>
  ${points.length ? `<path d="${area}" fill="url(#areaFill)"/>` : ""}
  ${points.length ? `<path d="${line}" fill="none" stroke="url(#line)" stroke-width="7" stroke-linecap="round" filter="url(#lineGlow)" opacity="0.55"/>` : ""}
  ${points.length ? `<path d="${line}" fill="none" stroke="url(#line)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
  <g>
    ${dots}
  </g>
  <g>
    ${xLabels}
  </g>
  ${points.length === 0 ? `<text x="${(PLOT.left + PLOT.right) / 2}" y="${(PLOT.top + PLOT.bottom) / 2}" text-anchor="middle" class="subtitle">No published releases yet</text>` : ""}

  <!-- footer -->
  <line x1="40" y1="414" x2="${W - 40}" y2="414" stroke="rgba(140,180,255,0.10)"/>
  <text x="40" y="434" class="foot">Source: GitHub Releases API · ${esc(REPO)}</text>
  <text x="${W - 40}" y="434" text-anchor="end" class="foot">${esc(latestLabel)}</text>
</svg>
`;
  return svg;
}

async function main() {
  const [releasesRaw, icon, font] = await Promise.all([
    fetchReleases(),
    readFile(ICON),
    readFile(FONT),
  ]);
  const releases = releaseList(releasesRaw);
  const svg = buildSvg(releases, icon.toString("base64"), font.toString("base64"));
  await writeFile(OUT, svg, "utf8");
  const total = releases.reduce((sum, r) => sum + r.downloads, 0);
  console.log(
    `Wrote ${path.relative(ROOT, OUT)} — ${releases.length} releases, ${total} downloads, ${svg.length} bytes`,
  );
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
