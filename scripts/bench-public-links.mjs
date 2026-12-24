#!/usr/bin/env node
/**
 * Benchmark: fetching the whole video from a public t.me post in a clean browser.
 *
 * Compares two ways a browser with no Telegram account can get a public post's
 * video, both measured from navigation start until 100% of the MP4 bytes have
 * been received by the page:
 *
 *   1. "telegram" — Telegram's own public embed player
 *      (https://t.me/<channel>/<post>?embed=1&mode=tme), played muted.
 *   2. "ours" — the Telegram Media Saver web downloader
 *      (https://tdl.aether-dz.cv/downloader.html), paste the link and press
 *      Fetch media -> Download.
 *
 * Each run uses a fresh browser context with cache disabled. Runs alternate
 * order between rounds. Network bytes come from CDP Network.dataReceived.
 *
 * Usage:
 *   npm run bench:links            # 3 rounds, the 3 default posts
 *   BENCH_ROUNDS=5 node scripts/bench-public-links.mjs
 *   node scripts/bench-public-links.mjs https://t.me/telegram/425
 *
 * Writes benchmarks/public-links.json (override with BENCH_OUT).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.BENCH_OUT || path.join(ROOT, "benchmarks", "public-links.json");
const ROUNDS = Math.max(1, Number(process.env.BENCH_ROUNDS) || 3);
const SITE = process.env.BENCH_SITE || "https://tdl.aether-dz.cv/downloader.html";
const TG_TIMEOUT_MS = Number(process.env.BENCH_TG_TIMEOUT_MS) || 60000;

const DEFAULT_POSTS = [
  { url: "https://t.me/telegram/425", label: "Telegram News" },
  { url: "https://t.me/durov/568", label: "Pavel Durov" },
  { url: "https://t.me/BNONews/4068", label: "BNO News" },
];

function findChrome() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  try {
    const bundled = chromium.executablePath();
    if (bundled) candidates.push(bundled);
  } catch {
    // playwright-core has no bundled path without downloaded browsers
  }
  const dirs = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join("/tmp/opencode", "pw-browsers"),
    path.join(os.homedir(), ".cache", "ms-playwright"),
  ].filter(Boolean);
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir).filter((name) => name.startsWith("chromium-")).sort().reverse();
    for (const entry of entries) {
      for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome", "chrome-linux/headless_shell"]) {
        candidates.push(path.join(dir, entry, rel));
      }
    }
  }
  candidates.push(
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  );
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

function medians(values) {
  const list = values.filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

function readPosts() {
  const args = process.argv.slice(2).filter((a) => /^https?:\/\//.test(a));
  if (!args.length) return DEFAULT_POSTS;
  const known = new Map(DEFAULT_POSTS.map((p) => [p.url, p.label]));
  return args.map((url) => ({ url, label: known.get(url) || url.replace(/^https?:\/\/t\.me\//, "@") }));
}

function attachNetwork(cdp, t0) {
  const requestUrls = new Map();
  const samples = [];
  let total = 0;
  cdp.on("Network.responseReceived", (event) => {
    if (/\.mp4(\?|$)/i.test(event.response.url)) requestUrls.set(event.requestId, event.response.url);
  });
  cdp.on("Network.dataReceived", (event) => {
    if (!requestUrls.has(event.requestId)) return;
    total += event.dataLength;
    samples.push([Date.now() - t0, total]);
  });
  return { samples, get total() { return total; } };
}

async function newInstrumentedPage(browser, viewport, extra = {}) {
  const context = await browser.newContext({ viewport, ...extra });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  return { context, page, cdp };
}

async function runOurs(browser, post) {
  const { context, page, cdp } = await newInstrumentedPage(browser, { width: 1100, height: 900 }, { acceptDownloads: true });
  const t0 = Date.now();
  const net = attachNetwork(cdp, t0);
  try {
    await page.goto(SITE, { waitUntil: "domcontentloaded", timeout: 60000 });
    const pageReadyMs = Date.now() - t0;

    await page.evaluate((url) => {
      const input = document.getElementById("dl-url");
      input.value = url;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("dl-form").requestSubmit();
    }, post.url);

    await page.waitForSelector("#dl-results:not([hidden])", { timeout: 60000 });
    const resolvedMs = Date.now() - t0;

    let download = null;
    page.once("download", async (d) => {
      const target = await d.path();
      download = { fileName: d.suggestedFilename(), size: fs.statSync(target).size };
    });
    await page.evaluate(() => document.querySelector("#dl-results button").click());
    const downloadClickedMs = Date.now() - t0;

    const deadline = t0 + 120000;
    while (!download && Date.now() < deadline) await page.waitForTimeout(25);
    if (!download) throw new Error("Download did not finish");
    const savedMs = Date.now() - t0;

    // The MP4 is fully received when the network counter reaches the saved file size.
    const targetSize = download.size;
    let bytesCompleteMs = null;
    for (const [t, bytes] of net.samples) {
      if (bytes >= targetSize) { bytesCompleteMs = t; break; }
    }
    const status = await page.locator("#dl-status").innerText();
    return {
      flow: "ours",
      post: post.url,
      label: post.label,
      startedAt: new Date(t0).toISOString(),
      pageReadyMs,
      resolvedMs,
      resolveMs: resolvedMs - pageReadyMs,
      downloadClickedMs,
      savedMs,
      bytesCompleteMs,
      completeMs: bytesCompleteMs ?? savedMs,
      completed: true,
      fileName: download.fileName,
      fileSize: download.size,
      bytesReceived: net.total,
      status: status.replace(/\s+/g, " ").trim(),
      series: net.samples,
    };
  } finally {
    await context.close();
  }
}

async function runTelegram(browser, post) {
  const { context, page, cdp } = await newInstrumentedPage(browser, { width: 900, height: 800 });
  const t0 = Date.now();
  const net = attachNetwork(cdp, t0);
  const url = `${post.url}?embed=1&mode=tme`;
  const startedAt = new Date(t0).toISOString();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    const pageReadyMs = Date.now() - t0;

    await page.waitForSelector("video", { timeout: 30000 });
    const videoPresentMs = Date.now() - t0;

    await page.evaluate(() => {
      const video = document.querySelector("video");
      video.muted = true;
      video.preload = "auto";
      video.play().catch(() => {});
    });
    const playMs = Date.now() - t0;

    let state = { duration: 0, buffered: 0, readyState: 0 };
    let completeMs = null;
    let completed = false;
    while (Date.now() - t0 < TG_TIMEOUT_MS) {
      await page.waitForTimeout(50);
      state = await page.evaluate(() => {
        const video = document.querySelector("video");
        return {
          duration: Number(video.duration) || 0,
          buffered: video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0,
          readyState: video.readyState,
        };
      });
      if (state.duration > 0 && state.buffered >= state.duration - 0.05) {
        completeMs = Date.now() - t0;
        completed = true;
        break;
      }
    }
    if (!completed) completeMs = Date.now() - t0;

    // Let trailing CDP dataReceived events land.
    await page.waitForTimeout(150);
    return {
      flow: "telegram",
      post: post.url,
      label: post.label,
      embedUrl: url,
      startedAt,
      pageReadyMs,
      videoPresentMs,
      playMs,
      completeMs,
      completed,
      durationSeconds: round1(state.duration),
      bufferedSeconds: round1(state.buffered),
      bytesReceived: net.total,
      series: net.samples,
    };
  } finally {
    await context.close();
  }
}

async function main() {
  const executablePath = findChrome();
  if (!executablePath) throw new Error("No Chromium/Chrome found. Set CHROME_PATH.");
  const posts = readPosts();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
  });
  const results = [];
  console.log(`Benchmarking ${posts.length} post(s), ${ROUNDS} round(s), Chromium: ${executablePath}`);
  try {
    for (const post of posts) {
      for (let round = 0; round < ROUNDS; round += 1) {
        const who = round % 2 === 0 ? ["ours", "telegram"] : ["telegram", "ours"];
        for (const flow of who) {
          try {
            const result = flow === "ours" ? await runOurs(browser, post) : await runTelegram(browser, post);
            results.push(result);
            console.log(
              `  ${post.url} r${round + 1} ${flow.padEnd(8)} complete=${String(round1(result.completeMs)).padStart(6)} ms` +
              ` ready=${String(result.pageReadyMs).padStart(4)} ms` +
              (flow === "ours" ? ` resolve=${round1(result.resolveMs)} ms` : ` buffered=${result.bufferedSeconds}/${result.durationSeconds} s`) +
              (result.completed ? "" : "  [NOT COMPLETE within timeout]"),
            );
          } catch (error) {
            console.error(`  ${post.url} r${round + 1} ${flow}: FAILED — ${error.message}`);
            results.push({ flow, post: post.url, label: post.label, error: error.message, startedAt: new Date().toISOString() });
          }
        }
      }
    }
  } finally {
    await browser.close();
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    method: {
      browser: "Chromium (Playwright), headless, fresh context per run, cache disabled",
      start: "browser navigation start",
      end: "100% of the MP4 bytes received by the browser",
      network: "CDP Network.dataReceived",
      rounds: ROUNDS,
      order: "alternating between flows each round",
      ours: "https://tdl.aether-dz.cv/downloader.html — submit the post link, press Download",
      telegram: "https://t.me/<channel>/<post>?embed=1&mode=tme — Telegram's public embed player, played muted",
      caveat: "Telegram's embed player streams the video while playing; our downloader fetches the complete file in one pass.",
      machine: `${os.platform()} ${os.release()} ${os.arch()}, Node ${process.version}`,
    },
    posts: posts.map((post) => {
      const runs = results.filter((r) => r.post === post.url && !r.error);
      const pick = (flow, key) => runs.filter((r) => r.flow === flow).map((r) => r[key]).filter((v) => typeof v === "number");
      return {
        url: post.url,
        label: post.label,
        fileSize: runs.find((r) => r.flow === "ours" && r.fileSize)?.fileSize ?? null,
        medians: {
          oursMs: medians(pick("ours", "completeMs")),
          telegramMs: medians(pick("telegram", "completeMs")),
          oursResolveMs: medians(pick("ours", "resolveMs")),
        },
        runs: runs.map((r) => {
          const { series, ...rest } = r;
          return { ...rest, series };
        }),
      };
    }),
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`);

  console.log("\nMedian time to the whole file (ms):");
  for (const p of payload.posts) {
    const size = p.fileSize ? `${(p.fileSize / 1048576).toFixed(2)} MB` : "?";
    const ours = round1(p.medians.oursMs);
    const tg = round1(p.medians.telegramMs);
    const speedup = ours && tg ? `${(tg / ours).toFixed(1)}x` : "?";
    console.log(`  ${p.label.padEnd(15)} ${size.padStart(9)}  telegram=${String(tg).padStart(7)}  ours=${String(ours).padStart(6)}  (${speedup} faster)`);
  }
  console.log(`\nWrote ${path.relative(ROOT, OUT)}`);
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exit(1);
});
