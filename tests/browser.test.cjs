"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { chromium } = require("playwright-core");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

// Chromium derives an unpacked extension's ID from the sha256 of its absolute path.
function extensionIdFor(directory) {
  const hash = crypto.createHash("sha256").update(path.resolve(directory)).digest("hex").slice(0, 32);
  return hash.split("").map((nibble) => String.fromCharCode(97 + parseInt(nibble, 16))).join("");
}
const EXTENSION_ID = extensionIdFor(DIST);
const TMP_ROOT = fs.existsSync("/tmp/opencode") ? "/tmp/opencode" : os.tmpdir();
const CHUNK_CAP = 7;
const REQUEST_CHUNK = 4 * 1024 * 1024;

function findChrome() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  try {
    const bundled = chromium.executablePath();
    if (bundled) candidates.push(bundled);
  } catch {
    // playwright-core has no bundled path without downloaded browsers.
  }
  const browserDirs = [
    path.join(TMP_ROOT, "pw-browsers"),
    path.join(os.homedir(), ".cache", "ms-playwright"),
  ];
  for (const dir of browserDirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir).filter((name) => name.startsWith("chromium-")).sort().reverse();
    for (const entry of entries) {
      for (const relative of [
        "chrome-linux64/chrome",
        "chrome-linux/chrome",
        "chrome-linux/headless_shell",
      ]) {
        candidates.push(path.join(dir, entry, relative));
      }
    }
  }
  candidates.push(
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  );
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

const CHROME_PATH = findChrome();
const SKIP = CHROME_PATH ? false : "Chromium/Chrome executable not found; set CHROME_PATH to run browser tests";

const B64_HELPER = `
  function __tmsBlobUrl(b64, type) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type }));
  }
`;

const NO_PICKER = `
  Object.defineProperty(window, "showSaveFilePicker", {
    value: undefined,
    configurable: true,
    writable: true
  });
`;

const BASE_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; background: #e9eef5; color: #111827; font-family: system-ui, sans-serif; }
  .bubble { position: relative; background: #fff; border-radius: 12px; padding: 8px; margin-bottom: 18px; box-shadow: 0 1px 4px rgba(0,0,0,.16); }
  .attachment.media-container { position: relative; display: block; width: 320px; height: 180px; border-radius: 10px; background: #05070a; }
  .attachment.media-container video, .attachment.media-container img.media-photo { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 10px; background: #05070a; }
  .bubble.is-album .attachment { display: flex; gap: 4px; width: 304px; height: 150px; background: transparent; overflow: hidden; }
  .album-item { position: relative; flex: 1 1 0; overflow: hidden; background: #111827; border-radius: 6px; }
  .album-item img.media-photo { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 0; }
  .bubble.round { width: 200px; height: 200px; padding: 0; border-radius: 50%; background: transparent; box-shadow: none; }
  .bubble.round .attachment.media-container { width: 200px; height: 200px; border-radius: 50%; background: #0f2740; }
  .media-round { position: absolute; inset: 0; }
  .media-round video { display: block; width: 100%; height: 100%; border-radius: 50%; background: #0f2740; object-fit: cover; }
  .document-container { width: 320px; }
  .document { position: relative; display: flex; flex-direction: column; justify-content: center; width: 320px; height: 70px; padding: 8px 40px 8px 72px; background: #f5f7fa; border-radius: 8px; }
  .doc-icon { position: absolute; left: 12px; top: 12px; width: 46px; height: 46px; border-radius: 8px; background: #2b7fff; }
  audio-element { position: relative; display: block; width: 320px; height: 58px; background: #eef4ff; border-radius: 8px; }
  audio-element audio { display: none; }
  .media-viewer-whole { position: fixed; inset: 0; z-index: 500; background: rgba(0,0,0,.9); color: #fff; }
  .media-viewer-topbar { position: absolute; top: 0; left: 0; right: 0; height: 54px; display: flex; align-items: center; justify-content: space-between; padding: 0 14px; z-index: 2; }
  .media-viewer-buttons { display: flex; gap: 8px; align-items: center; }
  .media-viewer-movers { position: absolute; inset: 64px 0 44px; display: flex; align-items: center; justify-content: center; }
  .media-viewer-aspecter { position: relative; width: 420px; height: 260px; background: #111; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .media-viewer-aspecter video { width: 360px; height: 200px; background: #000; }
  .media-viewer-aspecter img.thumbnail { width: 320px; height: 220px; object-fit: contain; background: #222; }
  [data-testid="message-video"] { position: relative; width: 320px; height: 180px; margin-bottom: 18px; background: #05070a; }
  [data-testid="message-video"] video.full-media { display: block; width: 100%; height: 100%; background: #05070a; }
  [data-testid="message-photo"] { position: relative; width: 240px; height: 160px; margin-bottom: 18px; background: #111827; }
  [data-testid="message-photo"] img.full-media { display: block; width: 100%; height: 100%; object-fit: cover; }
  #MediaViewer { position: fixed; inset: 0; z-index: 500; background: #111827; color: #fff; display: flex; flex-direction: column; }
  .MediaViewerActions { height: 52px; display: flex; align-items: center; gap: 8px; padding: 0 12px; background: #1f2937; }
  .MediaViewerSlide--active { flex: 1; display: flex; align-items: center; justify-content: center; position: relative; }
  .VideoPlayer video { width: 400px; height: 225px; background: #000; }
  .VideoPlayerControls { position: absolute; bottom: 20px; left: 20px; right: 20px; }
  .VideoPlayerControls .buttons { display: flex; align-items: center; gap: 8px; }
  .VideoPlayerControls .spacer { flex: 1; }
`;

function htmlDocument({ head = "", body = "" }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Telegram Web fixture</title>
<style>${BASE_CSS}</style>
<script>${B64_HELPER}${head}</script>
</head>
<body>
${body}
</body>
</html>`;
}

async function withFixture(fixture, fn) {
  const userDataDir = await mkdtemp(path.join(TMP_ROOT, "tms-profile-"));
  const downloadsDir = await mkdtemp(path.join(TMP_ROOT, "tms-downloads-"));
  const payloads = new Map(
    Object.entries(fixture.streamPayloads || {}).map(([key, value]) => [String(key), Buffer.from(value)])
  );
  let context = null;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath: CHROME_PATH,
      headless: true,
      locale: "ar-SA",
      acceptDownloads: true,
      downloadsPath: downloadsDir,
      viewport: { width: 1100, height: 820 },
      args: [
        `--disable-extensions-except=${DIST}`,
        `--load-extension=${DIST}`,
        "--no-sandbox",
        "--disable-dev-shm-usage",
      ],
    });

    const streamRequests = [];

    await context.route("https://web.telegram.org/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname === fixture.path) {
        return route.fulfill({
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
          body: fixture.html,
        });
      }
      if (url.pathname === "/favicon.ico") {
        return route.fulfill({ status: 204, body: "" });
      }
      const streamIndex = url.pathname.indexOf("/stream/");
      if (streamIndex !== -1) {
        let options = null;
        try {
          options = JSON.parse(decodeURIComponent(url.pathname.slice(streamIndex + "/stream/".length)));
        } catch {
          options = null;
        }
        const range = request.headers()["range"] || null;
        if (!options || options.location?._ !== "inputDocumentFileLocation") {
          return route.fulfill({ status: 400, headers: { "Content-Type": "text/plain" }, body: "bad options" });
        }
        const data = payloads.get(String(options.location.id));
        const record = { options, range, url: request.url() };
        streamRequests.push(record);
        if (!data) {
          return route.fulfill({ status: 404, headers: { "Content-Type": "text/plain" }, body: "unknown doc" });
        }
        const match = /^bytes=(\d+)-(\d+)$/.exec(range || "");
        if (!match) {
          return route.fulfill({ status: 400, headers: { "Content-Type": "text/plain" }, body: "range required" });
        }
        const start = Number(match[1]);
        const requestedEnd = Number(match[2]);
        if (start >= data.length) {
          return route.fulfill({
            status: 416,
            headers: { "Content-Range": `bytes */${data.length}` },
            body: "",
          });
        }
        const end = Math.min(requestedEnd, data.length - 1, start + CHUNK_CAP - 1);
        const slice = data.subarray(start, end + 1);
        record.start = start;
        record.end = end;
        return route.fulfill({
          status: 206,
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Length": String(slice.length),
            "Content-Range": `bytes ${start}-${end}/${data.length}`,
            "Accept-Ranges": "bytes",
          },
          body: slice,
        });
      }
      return route.fulfill({ status: 404, headers: { "Content-Type": "text/plain" }, body: "not found" });
    });

    const page = context.pages()[0] || (await context.newPage());
    const pageErrors = [];
    const consoleErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message || String(error)));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      if (/\[TMS\]|Uncaught/.test(message.text())) consoleErrors.push(message.text());
    });

    await page.goto("https://web.telegram.org" + fixture.path, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#tms-downloader-panel", { state: "attached", timeout: 8000 });

    await fn({ context, page, streamRequests, pageErrors, consoleErrors });

    assert.deepEqual(pageErrors, []);
    assert.deepEqual(consoleErrors, []);
  } finally {
    if (context) await context.close().catch(() => {});
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
    await rm(downloadsDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function clickAndDownload(page, locator) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    locator.click(),
  ]);
  const filePath = await download.path();
  return {
    fileName: download.suggestedFilename(),
    data: await readFile(filePath),
  };
}

const VIDEO_BYTES = Buffer.from("Restricted channel video payload :: 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ", "utf8");
const ROUND_BYTES = Buffer.from("Round video note bytes 123456789", "utf8");
const PHOTO_A_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x02, 0x03]);
const PHOTO_B_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x16, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0xaa, 0xbb, 0xcc]);
const DOC_BYTES = Buffer.from("%PDF-1.4 test report payload", "utf8");
const VOICE_BYTES = Buffer.from("OggS voice message payload bytes", "utf8");
const ORIG_PHOTO_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
const VIEWER_PHOTO_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe2, 0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0x12, 0x34]);
const VIEWER_VIDEO_BYTES = Buffer.from("Viewer target message video stream payload across chunks", "utf8");
const POSTER_CHANNEL_BYTES = Buffer.from("Private channel poster-only video payload :: STARTING SOON :: 0123456789", "utf8");
const POSTER_FORWARD_BYTES = Buffer.from("Forwarded private-chat video payload :: 9876543210 :: ABCDEF", "utf8");
const POSTER_ALBUM_BYTES = Buffer.from("Album video poster payload through storage lookup :: 456789", "utf8");
const POSTER_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x07, 0x07, 0x07, 0x07]);
const VIEWER_POSTER_VIDEO_BYTES = Buffer.from("Viewer poster-only video payload bytes 0123456789", "utf8");
const WEBA_VIDEO_BYTES = Buffer.from("WebA inline video payload bytes 0123456789", "utf8");
const WEBA_PHOTO_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xfe, 0xed, 0xfa, 0xce, 0x01, 0x02, 0x03, 0x04]);
const WEBA_VIEWER_VIDEO_BYTES = Buffer.from("WebA viewer video payload bytes ABCDEFGHIJK", "utf8");
const QUALITY_LOW_BYTES = Buffer.from("360p low quality variant payload 0123456789", "utf8");
const QUALITY_MID_BYTES = Buffer.from("720p medium quality variant payload 0123456789 abcdefghij", "utf8");
const QUALITY_HIGH_BYTES = Buffer.from("1080p HIGHEST quality variant payload :: full-resolution :: 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ", "utf8");
const QUALITY_VIEWER_HIGH_BYTES = Buffer.from("1080p viewer highest quality payload :: poster is not the video :: 9876543210", "utf8");
const STORY_VIDEO_BYTES = Buffer.from("WebK story actual video bytes :: playable clip :: 0123456789", "utf8");
const WEBA_STORY_VIDEO_BYTES = Buffer.from("WebA story actual video bytes :: playable clip :: ABCDEFGHIJKLMNOP", "utf8");
const STORY_COVER_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x2a, 0x2a, 0x2a, 0x2a]);
const POPUP_VIDEO_BYTES = Buffer.from("Popup options video payload bytes 0123456789", "utf8");

test("WebK restricted-channel video and round note download through capped stream ranges with Arabic RTL panel", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="bubble" id="video-bubble" data-mid="101" data-peer-id="-1001234567890">
        <div class="attachment media-container" id="video-attachment">
          <video class="media-video" id="video-el" muted loop playsinline></video>
        </div>
      </div>
      <div class="bubble round" id="round-bubble" data-mid="103" data-peer-id="-1001234567890">
        <div class="attachment media-container" id="round-attachment">
          <div class="media-round" id="round-wrap" data-mid="103" data-peer-id="-1001234567890" style="border-radius:50%">
            <video class="media-video" id="round-video" muted loop playsinline></video>
          </div>
        </div>
      </div>
      <script>
        const msgVideo = {
          mid: 101, peerId: -1001234567890,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id: 501, access_hash: "hash-501", dc_id: 2,
              size: ${VIDEO_BYTES.length}, mime_type: "video/mp4",
              file_name: "Restricted Clip", file_reference: [1, 2, 3], type: "video"
            }
          }
        };
        const msgRound = {
          mid: 103, peerId: -1001234567890,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id: 503, access_hash: "hash-503", dc_id: 2,
              size: ${ROUND_BYTES.length}, mime_type: "video/mp4",
              file_name: "Round Note", file_reference: [4, 5], type: "round"
            }
          }
        };
        window.__apiCalls = [];
        window.apiManagerProxy = {
          getMessageByPeer(peerId, mid) {
            window.__apiCalls.push([peerId, mid]);
            if (peerId === -1001234567890 && mid === 101) return msgVideo;
            return undefined;
          }
        };
        document.getElementById("round-wrap").message = msgRound;
        window.__clicks = { bubble: 0, round: 0, pointer: 0 };
        document.getElementById("video-bubble").addEventListener("click", () => window.__clicks.bubble++);
        document.getElementById("video-bubble").addEventListener("pointerdown", () => window.__clicks.pointer++);
        document.getElementById("round-bubble").addEventListener("click", () => window.__clicks.round++);
        document.getElementById("round-bubble").addEventListener("pointerdown", () => window.__clicks.pointer++);
      </script>
    `,
  });

  await withFixture({
    path: "/k/",
    html,
    streamPayloads: { 501: VIDEO_BYTES, 503: ROUND_BYTES },
  }, async ({ page, streamRequests }) => {
    const videoButton = page.locator("#video-attachment > .tms-dl-btn");
    const roundButton = page.locator("#round-wrap > .tms-dl-btn");
    await videoButton.waitFor({ state: "visible" });
    await roundButton.waitFor({ state: "visible" });
    assert.equal(await page.locator("#video-bubble .tms-dl-btn").count(), 1);
    assert.equal(await page.locator("#round-bubble .tms-dl-btn").count(), 1);

    assert.equal(await videoButton.getAttribute("title"), "تنزيل الوسائط");
    assert.equal(await videoButton.getAttribute("aria-label"), "تنزيل الوسائط");
    assert.equal(await videoButton.getAttribute("lang"), "ar");
    const panel = page.locator("#tms-downloader-panel");
    assert.equal(await panel.getAttribute("dir"), "rtl");
    assert.equal(await panel.getAttribute("lang"), "ar");
    assert.equal(await panel.getAttribute("aria-label"), "تنزيلات الوسائط");

    const roundBox = await roundButton.boundingBox();
    const roundWrapBox = await page.locator("#round-wrap").boundingBox();
    assert.ok(roundBox && roundBox.width > 0 && roundBox.height > 0);
    assert.ok(roundWrapBox);
    assert.ok(roundBox.x >= roundWrapBox.x);
    assert.ok(roundBox.y >= roundWrapBox.y);
    assert.ok(roundBox.x + roundBox.width <= roundWrapBox.x + roundWrapBox.width + 0.5);
    assert.ok(roundBox.y + roundBox.height <= roundWrapBox.y + roundWrapBox.height + 0.5);

    const videoResult = await clickAndDownload(page, videoButton);
    assert.equal(videoResult.fileName, "Restricted Clip.mp4");
    assert.deepEqual(videoResult.data, VIDEO_BYTES);

    const roundResult = await clickAndDownload(page, roundButton);
    assert.equal(roundResult.fileName, "Round Note.mp4");
    assert.deepEqual(roundResult.data, ROUND_BYTES);

    await page.waitForFunction(() =>
      document.querySelectorAll('#tms-downloader-panel .tms-task[data-state="handedOff"]').length === 2
    );

    const videoRequests = streamRequests.filter((entry) => String(entry.options.location.id) === "501");
    const roundRequests = streamRequests.filter((entry) => String(entry.options.location.id) === "503");
    assert.equal(videoRequests.length, Math.ceil(VIDEO_BYTES.length / CHUNK_CAP));
    assert.equal(roundRequests.length, Math.ceil(ROUND_BYTES.length / CHUNK_CAP));
    assert.ok(streamRequests.length === videoRequests.length + roundRequests.length);
    for (const request of streamRequests) {
      assert.equal(request.options.location._, "inputDocumentFileLocation");
      assert.equal(request.options.location.thumb_size, undefined);
      assert.match(request.range, /^bytes=\d+-\d+$/);
      assert.equal(request.start, Number(request.range.match(/^bytes=(\d+)-/)[1]));
    }
    assert.equal(videoRequests[0].range, `bytes=0-${REQUEST_CHUNK - 1}`);
    assert.equal(roundRequests[0].range, `bytes=0-${REQUEST_CHUNK - 1}`);
    assert.equal(videoRequests[0].options.mimeType, "video/mp4");
    assert.equal(videoRequests[0].options.location.id, 501);
    assert.equal(roundRequests[0].options.location.id, 503);
    assert.equal(roundRequests[0].options.fileName, "Round Note");

    assert.deepEqual(await page.evaluate(() => window.__clicks), { bubble: 0, round: 0, pointer: 0 });
    const apiCalls = await page.evaluate(() => window.__apiCalls);
    assert.ok(apiCalls.some(([peerId, mid]) => peerId === -1001234567890 && mid === 101));

    assert.equal(await panel.locator(".tms-panel-title").textContent(), "التنزيلات");
    const fileNames = await panel.locator(".tms-filename").allTextContents();
    assert.ok(fileNames.includes("Restricted Clip.mp4"));
    assert.ok(fileNames.includes("Round Note.mp4"));
    assert.equal(await panel.locator(".tms-task-state").first().textContent(), "أُرسل إلى المتصفح");
    assert.equal(await panel.locator('[data-action="dismiss"]').first().getAttribute("title"), "إزالة بطاقة التنزيل");

    await panel.locator(".tms-settings-toggle").click();
    await page.selectOption("#tms-download-language", "en");
    await page.waitForFunction(() => document.getElementById("tms-downloader-panel").dir === "ltr");
    assert.equal(await panel.getAttribute("lang"), "en");
    assert.equal(await panel.locator(".tms-panel-title").textContent(), "Downloads");
    assert.equal(await videoButton.getAttribute("title"), "Download media");
    assert.equal(await panel.locator(".tms-task-state").first().textContent(), "Sent to browser");
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("tms-settings-v1"))), {
      inlineButtons: true,
      viewerButtons: true,
      documentButtons: true,
      language: "en",
    });

    await page.reload({ waitUntil: "domcontentloaded" });
    const reloadedButton = page.locator("#video-attachment > .tms-dl-btn");
    await reloadedButton.waitFor({ state: "visible" });
    assert.equal(await reloadedButton.getAttribute("title"), "Download media");
    assert.equal(await page.locator("#tms-downloader-panel").getAttribute("dir"), "ltr");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("tms-settings-v1")).language), "en");
    assert.equal(await page.locator("#video-bubble .tms-dl-btn").count(), 1);
  });
});

test("WebK video posters (private channel, forwarded post, album) download the real video stream, never the poster JPEG", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="bubble video" id="channel-bubble" data-mid="601" data-peer-id="-1001234500000">
        <div class="attachment media-container" id="channel-attachment">
          <img class="media-photo" id="channel-poster" alt="">
        </div>
      </div>
      <div class="bubble video" id="forward-bubble" data-mid="602" data-peer-id="777">
        <div class="attachment media-container" id="forward-attachment">
          <img class="media-photo" id="forward-poster" alt="">
        </div>
      </div>
      <div class="bubble is-album video" id="album-video-bubble" data-mid="603" data-peer-id="-1001234500000">
        <div class="attachment media-container" id="album-video-attachment" style="padding:0;background:transparent">
          <div class="album-item" id="album-video-item" data-mid="603" data-peer-id="-1001234500000">
            <div class="media-container"><img class="media-photo" id="album-poster" alt=""></div>
          </div>
        </div>
      </div>
      <div class="bubble photo" id="photo-bubble" data-mid="604" data-peer-id="777">
        <div class="attachment media-container" id="photo-attachment">
          <img class="media-photo" id="real-photo" alt="">
        </div>
      </div>
      <script>
        const videoMessage = (mid, peerId, id, fileName, size, extra) => Object.assign({
          mid, peerId,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id, access_hash: "hash-" + id, dc_id: 2,
              size, mime_type: "video/mp4", file_name: fileName,
              file_reference: [id & 255, 7, 9], type: "video"
            }
          }
        }, extra || {});
        const msgChannel = videoMessage(601, -1001234500000, 801, "Starting Soon", ${POSTER_CHANNEL_BYTES.length});
        const msgForward = videoMessage(602, 777, 802, "Forwarded Clip", ${POSTER_FORWARD_BYTES.length}, { fwd_from: { from_name: "Forwarded Channel" } });
        const msgAlbum = videoMessage(603, -1001234500000, 803, "Album Clip", ${POSTER_ALBUM_BYTES.length});
        const msgPhoto = {
          mid: 604, peerId: 777,
          media: {
            _: "messageMediaPhoto",
            photo: {
              _: "photo", id: 9004, dc_id: 2,
              sizes: [{ _: "photoSize", type: "x", w: 800, h: 800, size: 1000 }]
            }
          }
        };
        window.__posterLookups = [];
        window.apiManagerProxy = {
          getMessageByPeer(peerId, mid) {
            window.__posterLookups.push(["peer", peerId, mid]);
            if (peerId === -1001234500000 && mid === 601) return msgChannel;
            if (peerId === 777 && mid === 604) return msgPhoto;
            return undefined;
          },
          getMessageFromStorage(key, mid) {
            window.__posterLookups.push(["storage", key, mid]);
            if (key === "-1001234500000_logs" && mid === 603) return msgAlbum;
            return undefined;
          }
        };
        document.getElementById("forward-bubble").message = msgForward;
        document.getElementById("channel-poster").src = __tmsBlobUrl("${POSTER_JPEG_BYTES.toString("base64")}", "image/jpeg");
        document.getElementById("forward-poster").src = __tmsBlobUrl("${POSTER_JPEG_BYTES.toString("base64")}", "image/jpeg");
        document.getElementById("album-poster").src = __tmsBlobUrl("${POSTER_JPEG_BYTES.toString("base64")}", "image/jpeg");
        document.getElementById("real-photo").src = __tmsBlobUrl("${PHOTO_A_BYTES.toString("base64")}", "image/jpeg");
        window.__posterClicks = { channel: 0, forward: 0, album: 0, photo: 0, pointer: 0 };
        document.getElementById("channel-bubble").addEventListener("click", () => window.__posterClicks.channel++);
        document.getElementById("forward-bubble").addEventListener("click", () => window.__posterClicks.forward++);
        document.getElementById("album-video-item").addEventListener("click", () => window.__posterClicks.album++);
        document.getElementById("photo-bubble").addEventListener("click", () => window.__posterClicks.photo++);
        document.body.addEventListener("pointerdown", () => window.__posterClicks.pointer++);
      </script>
    `,
  });

  await withFixture({
    path: "/k/poster-videos",
    html,
    streamPayloads: {
      801: POSTER_CHANNEL_BYTES,
      802: POSTER_FORWARD_BYTES,
      803: POSTER_ALBUM_BYTES,
    },
  }, async ({ page, streamRequests }) => {
    const channelButton = page.locator("#channel-attachment > .tms-dl-btn");
    const forwardButton = page.locator("#forward-attachment > .tms-dl-btn");
    const albumButton = page.locator("#album-video-item > .tms-dl-btn");
    const photoButton = page.locator("#photo-attachment > .tms-dl-btn");
    await channelButton.waitFor({ state: "visible" });
    await forwardButton.waitFor({ state: "visible" });
    await albumButton.waitFor({ state: "visible" });
    await photoButton.waitFor({ state: "visible" });
    assert.equal(await page.locator("#channel-bubble .tms-dl-btn").count(), 1);
    assert.equal(await page.locator("#forward-bubble .tms-dl-btn").count(), 1);
    assert.equal(await page.locator("#album-video-item .tms-dl-btn").count(), 1);
    assert.equal(await page.locator("#photo-bubble .tms-dl-btn").count(), 1);

    const channelResult = await clickAndDownload(page, channelButton);
    assert.equal(channelResult.fileName, "Starting Soon.mp4");
    assert.deepEqual(channelResult.data, POSTER_CHANNEL_BYTES);

    const forwardResult = await clickAndDownload(page, forwardButton);
    assert.equal(forwardResult.fileName, "Forwarded Clip.mp4");
    assert.deepEqual(forwardResult.data, POSTER_FORWARD_BYTES);

    const albumResult = await clickAndDownload(page, albumButton);
    assert.equal(albumResult.fileName, "Album Clip.mp4");
    assert.deepEqual(albumResult.data, POSTER_ALBUM_BYTES);

    const photoResult = await clickAndDownload(page, photoButton);
    assert.equal(photoResult.fileName, "photo-9004.jpg");
    assert.deepEqual(photoResult.data, PHOTO_A_BYTES);

    for (const result of [channelResult, forwardResult, albumResult]) {
      assert.notEqual(result.fileName, "photo.jpg");
      assert.notDeepEqual(result.data, POSTER_JPEG_BYTES);
    }

    await page.waitForFunction(() =>
      document.querySelectorAll('#tms-downloader-panel .tms-task[data-state="handedOff"]').length === 4
    );
    const videoRequests = streamRequests.filter((entry) => ["801", "802", "803"].includes(String(entry.options.location.id)));
    assert.equal(videoRequests.length,
      Math.ceil(POSTER_CHANNEL_BYTES.length / CHUNK_CAP) +
      Math.ceil(POSTER_FORWARD_BYTES.length / CHUNK_CAP) +
      Math.ceil(POSTER_ALBUM_BYTES.length / CHUNK_CAP));
    assert.equal(streamRequests.length, videoRequests.length);
    assert.equal(streamRequests.filter((entry) => String(entry.options.location.id) === "801").length,
      Math.ceil(POSTER_CHANNEL_BYTES.length / CHUNK_CAP));
    assert.equal(streamRequests.filter((entry) => String(entry.options.location.id) === "802").length,
      Math.ceil(POSTER_FORWARD_BYTES.length / CHUNK_CAP));
    assert.equal(streamRequests.filter((entry) => String(entry.options.location.id) === "803").length,
      Math.ceil(POSTER_ALBUM_BYTES.length / CHUNK_CAP));
    for (const request of streamRequests) {
      assert.equal(request.options.location._, "inputDocumentFileLocation");
      assert.equal(request.options.location.thumb_size, undefined);
      assert.equal(request.options.mimeType, "video/mp4");
      assert.match(request.range, /^bytes=\d+-\d+$/);
      assert.equal(request.start, Number(request.range.match(/^bytes=(\d+)-/)[1]));
    }
    assert.equal(streamRequests.find((entry) => String(entry.options.location.id) === "801").options.fileName, "Starting Soon");
    assert.equal(streamRequests.find((entry) => String(entry.options.location.id) === "802").options.fileName, "Forwarded Clip");
    assert.equal(streamRequests.find((entry) => String(entry.options.location.id) === "803").options.fileName, "Album Clip");

    const lookups = await page.evaluate(() => window.__posterLookups);
    assert.ok(lookups.some((entry) => entry[0] === "peer" && entry[1] === -1001234500000 && entry[2] === 601));
    assert.ok(lookups.some((entry) => entry[0] === "storage" && entry[1] === "-1001234500000_logs" && entry[2] === 603));
    assert.ok(lookups.some((entry) => entry[0] === "peer" && entry[1] === 777 && entry[2] === 604));

    const fileNames = await page.locator("#tms-downloader-panel .tms-filename").allTextContents();
    assert.ok(fileNames.includes("Starting Soon.mp4"));
    assert.ok(fileNames.includes("Forwarded Clip.mp4"));
    assert.ok(fileNames.includes("Album Clip.mp4"));
    assert.ok(fileNames.includes("photo-9004.jpg"));
    assert.ok(!fileNames.includes("photo.jpg"));
    assert.deepEqual(await page.evaluate(() => window.__posterClicks), {
      channel: 0, forward: 0, album: 0, photo: 0, pointer: 0,
    });
  });
});

test("WebK photos use blob URLs, album DOM lookup via apiManagerProxy storage, and never call stream/", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: `
      window.__pickerCalled = false;
      Object.defineProperty(window, "showSaveFilePicker", {
        value: () => { window.__pickerCalled = true; throw new DOMException("cancel", "AbortError"); },
        configurable: true,
        writable: true
      });
    `,
    body: `
      <div class="bubble is-album" id="album-bubble" data-mid="201" data-peer-id="-100777">
        <div class="attachment media-container" id="album-attachment" style="padding:0;background:transparent">
          <div class="album-item" id="album-item-a" data-mid="201" data-peer-id="-100777">
            <img class="media-photo" id="photo-a" alt="">
          </div>
          <div class="album-item" id="album-item-b" data-mid="202" data-peer-id="-100777">
            <img class="media-photo" id="photo-b" alt="">
          </div>
        </div>
      </div>
      <script>
        function photoMessage(mid, photoId) {
          return {
            mid, peerId: -100777,
            media: {
              _: "messageMediaPhoto",
              photo: {
                _: "photo", id: photoId, dc_id: 2,
                sizes: [{ _: "photoSize", type: "x", w: 800, h: 800, size: 1000 }]
              }
            }
          };
        }
        const msgA = photoMessage(201, 9001);
        const msgB = photoMessage(202, 9002);
        window.__storageCalls = [];
        window.apiManagerProxy = {
          getMessageFromStorage(key, mid) {
            window.__storageCalls.push([key, mid]);
            if (key === "-100777_history" && mid === 201) return msgA;
            if (key === "-100777_logs" && mid === 202) return msgB;
            return undefined;
          }
        };
        document.getElementById("photo-a").src = __tmsBlobUrl("${PHOTO_A_BYTES.toString("base64")}", "image/jpeg");
        document.getElementById("photo-b").src = __tmsBlobUrl("${PHOTO_B_BYTES.toString("base64")}", "image/jpeg");
        window.__clicks = { bubble: 0, item: 0, pointer: 0 };
        document.getElementById("album-bubble").addEventListener("click", () => window.__clicks.bubble++);
        document.getElementById("album-item-b").addEventListener("click", () => window.__clicks.item++);
        document.getElementById("album-item-b").addEventListener("pointerdown", () => window.__clicks.pointer++);
      </script>
    `,
  });

  await withFixture({ path: "/k/photo", html }, async ({ page, streamRequests }) => {
    await page.waitForFunction(() =>
      document.querySelectorAll("#album-bubble .album-item > .tms-dl-btn").length === 2
    );
    const buttonA = page.locator("#album-item-a > .tms-dl-btn");
    const buttonB = page.locator("#album-item-b > .tms-dl-btn");
    await buttonA.waitFor({ state: "visible" });
    await buttonB.waitFor({ state: "visible" });

    const result = await clickAndDownload(page, buttonB);
    assert.equal(result.fileName, "photo-9002.jpg");
    assert.deepEqual(result.data, PHOTO_B_BYTES);
    assert.equal(streamRequests.length, 0);
    assert.equal(await page.evaluate(() => window.__pickerCalled), false);
    assert.deepEqual(await page.evaluate(() => window.__clicks), { bubble: 0, item: 0, pointer: 0 });

    const storageCalls = await page.evaluate(() => window.__storageCalls);
    assert.ok(storageCalls.some(([key, mid]) => key === "-100777_history" && mid === 202));
    assert.ok(storageCalls.some(([key, mid]) => key === "-100777_logs" && mid === 202));

    const panel = page.locator("#tms-downloader-panel");
    await panel.waitFor({ state: "visible" });
    assert.equal(await panel.locator(".tms-filename").first().textContent(), "photo-9002.jpg");
    assert.equal(await panel.locator('.tms-task[data-state="handedOff"]').count(), 1);
  });
});

test("WebK documents and voice notes resolve through DOM lookup and expandos", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="bubble" id="doc-bubble" data-mid="301" data-peer-id="-100888">
        <div class="document-container" data-mid="301">
          <div class="document" id="doc-row">
            <span class="doc-icon"></span>
            <strong>Report</strong>
            <span>PDF, 27 bytes</span>
          </div>
        </div>
      </div>
      <div class="bubble" id="audio-bubble" data-mid="302" data-peer-id="-100888">
        <audio-element id="voice-el" data-mid="302" data-peer-id="-100888">
          <audio></audio>
        </audio-element>
      </div>
      <script>
        const msgDoc = {
          mid: 301, peerId: -100888,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id: 701, access_hash: "hash-701", dc_id: 1,
              size: ${DOC_BYTES.length}, mime_type: "application/pdf",
              file_name: "Report", file_reference: [7], type: "pdf"
            }
          }
        };
        const msgVoice = {
          mid: 302, peerId: -100888,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id: 702, access_hash: "hash-702", dc_id: 1,
              size: ${VOICE_BYTES.length}, mime_type: "audio/ogg",
              file_name: "Voice Message", file_reference: [8], type: "voice"
            }
          }
        };
        window.__docApiCalls = [];
        window.apiManagerProxy = {
          getMessageByPeer(peerId, mid) {
            window.__docApiCalls.push([peerId, mid]);
            if (peerId === -100888 && mid === 301) return msgDoc;
            return undefined;
          }
        };
        document.getElementById("voice-el").message = msgVoice;
        window.__clicks = { doc: 0, audio: 0, pointer: 0 };
        document.getElementById("doc-bubble").addEventListener("click", () => window.__clicks.doc++);
        document.getElementById("audio-bubble").addEventListener("click", () => window.__clicks.audio++);
        document.getElementById("audio-bubble").addEventListener("pointerdown", () => window.__clicks.pointer++);
      </script>
    `,
  });

  await withFixture({
    path: "/k/docs",
    html,
    streamPayloads: { 701: DOC_BYTES, 702: VOICE_BYTES },
  }, async ({ page, streamRequests }) => {
    const docButton = page.locator("#doc-row > .tms-doc-btn");
    const audioButton = page.locator("#voice-el > .tms-audio-btn");
    await docButton.waitFor({ state: "visible" });
    await audioButton.waitFor({ state: "visible" });

    const docResult = await clickAndDownload(page, docButton);
    assert.equal(docResult.fileName, "Report.pdf");
    assert.deepEqual(docResult.data, DOC_BYTES);

    const audioResult = await clickAndDownload(page, audioButton);
    assert.equal(audioResult.fileName, "Voice Message.ogg");
    assert.deepEqual(audioResult.data, VOICE_BYTES);

    await page.waitForFunction(() =>
      document.querySelectorAll('#tms-downloader-panel .tms-task[data-state="handedOff"]').length === 2
    );
    const docRequests = streamRequests.filter((entry) => String(entry.options.location.id) === "701");
    const voiceRequests = streamRequests.filter((entry) => String(entry.options.location.id) === "702");
    assert.equal(docRequests.length, Math.ceil(DOC_BYTES.length / CHUNK_CAP));
    assert.equal(voiceRequests.length, Math.ceil(VOICE_BYTES.length / CHUNK_CAP));
    assert.equal(docRequests[0].options.mimeType, "application/pdf");
    assert.equal(voiceRequests[0].options.mimeType, "audio/ogg");
    assert.equal(docRequests[0].options.fileName, "Report");
    assert.equal(voiceRequests[0].options.fileName, "Voice Message");
    assert.deepEqual(await page.evaluate(() => window.__clicks), { doc: 0, audio: 0, pointer: 0 });
    const apiCalls = await page.evaluate(() => window.__docApiCalls);
    assert.ok(apiCalls.some(([peerId, mid]) => peerId === -100888 && mid === 301));

    const fileNames = await page.locator("#tms-downloader-panel .tms-filename").allTextContents();
    assert.ok(fileNames.includes("Report.pdf"));
    assert.ok(fileNames.includes("Voice Message.ogg"));
  });
});

test("WebK viewer uses target.message for video and preserved captured context for photos", { skip: SKIP }, async () => {
  const photoHtml = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="bubble" id="orig-bubble" data-mid="401" data-peer-id="-100999">
        <div class="attachment media-container" style="width:220px;height:130px">
          <img class="media-photo" id="orig-photo" alt="">
        </div>
      </div>
      <script>
        const msgPhoto = {
          mid: 401, peerId: -100999,
          media: {
            _: "messageMediaPhoto",
            photo: {
              _: "photo", id: 9401, dc_id: 2,
              sizes: [{ _: "photoSize", type: "x", w: 800, h: 800, size: 1000 }]
            }
          }
        };
        window.__viewerApiCalls = [];
        window.apiManagerProxy = {
          getMessageByPeer(peerId, mid) {
            window.__viewerApiCalls.push([peerId, mid]);
            if (peerId === -100999 && mid === 401) return msgPhoto;
            return undefined;
          }
        };
        document.getElementById("orig-photo").src = __tmsBlobUrl("${ORIG_PHOTO_BYTES.toString("base64")}", "image/jpeg");
        window.__insertPhotoViewer = function() {
          const blobUrl = __tmsBlobUrl("${VIEWER_PHOTO_BYTES.toString("base64")}", "image/jpeg");
          const host = document.createElement("div");
          host.className = "media-viewer-whole";
          host.id = "viewer";
          host.innerHTML = \`
            <div class="media-viewer-topbar">
              <div class="media-viewer-title">Viewer</div>
              <div class="media-viewer-buttons"><button type="button" id="native-download">Native</button></div>
            </div>
            <div class="media-viewer-movers">
              <div class="media-viewer-aspecter"><img class="thumbnail" id="viewer-img" alt=""></div>
            </div>\`;
          document.body.appendChild(host);
          document.getElementById("viewer-img").src = blobUrl;
          window.appMediaViewer = { target: {} };
          return blobUrl;
        };
      </script>
    `,
  });

  await withFixture({ path: "/k/viewer-photo", html: photoHtml }, async ({ page, streamRequests }) => {
    const inlineButton = page.locator("#orig-bubble .tms-dl-btn");
    await inlineButton.waitFor({ state: "visible" });
    await page.locator("#orig-photo").click({ position: { x: 20, y: 20 } });

    const viewerPhotoUrl = await page.evaluate(() => window.__insertPhotoViewer());
    assert.match(viewerPhotoUrl, /^blob:/);
    const viewerButton = page.locator("#viewer .media-viewer-buttons > .tms-viewer-btn");
    await viewerButton.waitFor({ state: "visible" });

    // Clicking a viewer toolbar control must not erase the context captured when the viewer opened.
    await page.locator("#native-download").click();
    const result = await clickAndDownload(page, viewerButton);
    assert.equal(result.fileName, "photo-9401.jpg");
    assert.deepEqual(result.data, VIEWER_PHOTO_BYTES);
    assert.equal(streamRequests.length, 0);

    const apiCalls = await page.evaluate(() => window.__viewerApiCalls);
    assert.ok(apiCalls.some(([peerId, mid]) => peerId === -100999 && mid === 401));
    const panel = page.locator("#tms-downloader-panel");
    await panel.locator('.tms-task[data-state="handedOff"]').waitFor({ state: "visible" });
    assert.equal(await panel.locator(".tms-filename").first().textContent(), "photo-9401.jpg");
  });

  const videoHtml = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="media-viewer-whole" id="viewer">
        <div class="media-viewer-topbar">
          <div class="media-viewer-title">Viewer</div>
          <div class="media-viewer-buttons"><button type="button" id="native">Native</button></div>
        </div>
        <div class="media-viewer-movers">
          <div class="media-viewer-aspecter"><video id="viewer-video" muted playsinline></video></div>
        </div>
      </div>
      <script>
        const msgViewerVideo = {
          mid: 601, peerId: -100999,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id: 650, access_hash: "hash-650", dc_id: 2,
              size: ${VIEWER_VIDEO_BYTES.length}, mime_type: "video/mp4",
              file_name: "Viewer Video", file_reference: [9], type: "video"
            }
          }
        };
        window.appMediaViewer = { target: { message: msgViewerVideo } };
        // Simulate a MediaSource/video src that cannot be fetched directly.
        document.getElementById("viewer-video").src = "blob:https://web.telegram.org/mse-video-placeholder";
      </script>
    `,
  });

  await withFixture({ path: "/k/viewer-video", html: videoHtml, streamPayloads: { 650: VIEWER_VIDEO_BYTES } }, async ({ page, streamRequests }) => {
    const viewerButton = page.locator("#viewer .media-viewer-buttons > .tms-viewer-btn");
    await viewerButton.waitFor({ state: "visible" });
    const result = await clickAndDownload(page, viewerButton);
    assert.equal(result.fileName, "Viewer Video.mp4");
    assert.deepEqual(result.data, VIEWER_VIDEO_BYTES);
    assert.equal(streamRequests.length, Math.ceil(VIEWER_VIDEO_BYTES.length / CHUNK_CAP));
    assert.equal(streamRequests[0].options.location.id, 650);
    assert.equal(streamRequests[0].options.fileName, "Viewer Video");
    await page.locator('#tms-downloader-panel .tms-task[data-state="handedOff"]').waitFor({ state: "visible" });
  });
});

test("WebK viewer resolves the target video document when only the poster image is mounted", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="media-viewer-whole" id="viewer">
        <div class="media-viewer-topbar">
          <div class="media-viewer-title">Viewer</div>
          <div class="media-viewer-buttons"><button type="button" id="native">Native</button></div>
        </div>
        <div class="media-viewer-movers">
          <div class="media-viewer-aspecter"><img class="thumbnail" id="viewer-poster" alt=""></div>
        </div>
      </div>
      <script>
        const msgViewerPosterVideo = {
          mid: 612, peerId: -100555,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id: 805, access_hash: "hash-805", dc_id: 2,
              size: ${VIEWER_POSTER_VIDEO_BYTES.length}, mime_type: "video/mp4",
              file_name: "Poster Viewer Video", file_reference: [5, 6, 7], type: "video"
            }
          }
        };
        window.appMediaViewer = { target: { message: msgViewerPosterVideo } };
        document.getElementById("viewer-poster").src = __tmsBlobUrl("${POSTER_JPEG_BYTES.toString("base64")}", "image/jpeg");
      </script>
    `,
  });

  await withFixture({
    path: "/k/viewer-poster-video",
    html,
    streamPayloads: { 805: VIEWER_POSTER_VIDEO_BYTES },
  }, async ({ page, streamRequests }) => {
    const viewerButton = page.locator("#viewer .media-viewer-buttons > .tms-viewer-btn");
    await viewerButton.waitFor({ state: "visible" });
    const result = await clickAndDownload(page, viewerButton);
    assert.equal(result.fileName, "Poster Viewer Video.mp4");
    assert.deepEqual(result.data, VIEWER_POSTER_VIDEO_BYTES);
    assert.notDeepEqual(result.data, POSTER_JPEG_BYTES);
    assert.equal(streamRequests.length, Math.ceil(VIEWER_POSTER_VIDEO_BYTES.length / CHUNK_CAP));
    assert.equal(streamRequests[0].options.location.id, 805);
    assert.equal(streamRequests[0].options.location._, "inputDocumentFileLocation");
    assert.equal(streamRequests[0].options.mimeType, "video/mp4");
    for (const request of streamRequests) {
      assert.equal(request.options.location.thumb_size, undefined);
    }
    await page.locator('#tms-downloader-panel .tms-task[data-state="handedOff"]').waitFor({ state: "visible" });
    const fileNames = await page.locator("#tms-downloader-panel .tms-filename").allTextContents();
    assert.ok(fileNames.includes("Poster Viewer Video.mp4"));
    assert.ok(!fileNames.includes("photo.jpg"));
  });
});

test("WebA inline video/photo and viewer buttons download blob media", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="message">
        <div data-testid="message-video" id="weba-video-wrap">
          <video class="full-media" id="weba-video" muted playsinline></video>
        </div>
      </div>
      <div class="message">
        <div data-testid="message-photo" id="weba-photo-wrap">
          <img class="full-media" id="weba-photo" alt="">
        </div>
      </div>
      <script>
        const videoUrl = __tmsBlobUrl("${WEBA_VIDEO_BYTES.toString("base64")}", "video/mp4");
        const photoUrl = __tmsBlobUrl("${WEBA_PHOTO_BYTES.toString("base64")}", "image/jpeg");
        document.getElementById("weba-video").src = videoUrl;
        document.getElementById("weba-photo").src = photoUrl;
        window.__webaUrls = { video: videoUrl, photo: photoUrl };
        window.__clicks = { video: 0, photo: 0, pointer: 0 };
        document.getElementById("weba-video-wrap").addEventListener("click", () => window.__clicks.video++);
        document.getElementById("weba-video-wrap").addEventListener("pointerdown", () => window.__clicks.pointer++);
        document.getElementById("weba-photo-wrap").addEventListener("click", () => window.__clicks.photo++);
        window.__insertWebAViewer = function() {
          const viewerUrl = __tmsBlobUrl("${WEBA_VIEWER_VIDEO_BYTES.toString("base64")}", "video/mp4");
          const host = document.createElement("div");
          host.id = "MediaViewer";
          host.innerHTML = \`
            <div class="MediaViewerActions"><button type="button" id="weba-native">Native</button></div>
            <div class="MediaViewerSlide--active">
              <div class="VideoPlayer"><video id="weba-viewer-video" muted playsinline></video></div>
              <div class="VideoPlayerControls">
                <div class="buttons"><span class="spacer"></span><button type="button" id="weba-other">Other</button></div>
              </div>
            </div>\`;
          document.body.appendChild(host);
          document.getElementById("weba-viewer-video").src = viewerUrl;
          return viewerUrl;
        };
      </script>
    `,
  });

  await withFixture({ path: "/a/", html }, async ({ page, streamRequests }) => {
    const videoButton = page.locator("#weba-video-wrap > .tms-dl-btn");
    const photoButton = page.locator("#weba-photo-wrap > .tms-dl-btn");
    await videoButton.waitFor({ state: "visible" });
    await photoButton.waitFor({ state: "visible" });

    const urls = await page.evaluate(() => window.__webaUrls);
    const expectedVideoName = await page.evaluate((url) => TMS_CORE.hashString(url) + ".mp4", urls.video);
    const expectedPhotoName = await page.evaluate((url) => TMS_CORE.hashString(url) + ".jpg", urls.photo);

    const videoResult = await clickAndDownload(page, videoButton);
    assert.equal(videoResult.fileName, expectedVideoName);
    assert.deepEqual(videoResult.data, WEBA_VIDEO_BYTES);

    const photoResult = await clickAndDownload(page, photoButton);
    assert.equal(photoResult.fileName, expectedPhotoName);
    assert.deepEqual(photoResult.data, WEBA_PHOTO_BYTES);
    assert.deepEqual(await page.evaluate(() => window.__clicks), { video: 0, photo: 0, pointer: 0 });
    assert.equal(streamRequests.length, 0);

    const viewerUrl = await page.evaluate(() => window.__insertWebAViewer());
    const viewerActionButton = page.locator("#MediaViewer .MediaViewerActions > .tms-viewer-btn");
    await viewerActionButton.waitFor({ state: "visible" });
    await page.waitForFunction(() =>
      document.querySelectorAll("#MediaViewer .VideoPlayerControls .tms-viewer-btn").length === 1
    );
    const expectedViewerName = await page.evaluate((url) => TMS_CORE.hashString(url) + ".mp4", viewerUrl);
    const viewerResult = await clickAndDownload(page, viewerActionButton);
    assert.equal(viewerResult.fileName, expectedViewerName);
    assert.deepEqual(viewerResult.data, WEBA_VIEWER_VIDEO_BYTES);

    await page.waitForFunction(() =>
      document.querySelectorAll('#tms-downloader-panel .tms-task[data-state="handedOff"]').length === 3
    );
    const fileNames = await page.locator("#tms-downloader-panel .tms-filename").allTextContents();
    assert.ok(fileNames.includes(expectedVideoName));
    assert.ok(fileNames.includes(expectedPhotoName));
    assert.ok(fileNames.includes(expectedViewerName));
    assert.equal(streamRequests.length, 0);
  });
});

test("WebK inline video and poster-only viewer download the highest-resolution alt_documents variant", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="bubble" id="quality-bubble" data-mid="701" data-peer-id="-1001234500001">
        <div class="attachment media-container" id="quality-attachment">
          <video class="media-video" id="quality-video" muted loop playsinline></video>
        </div>
      </div>
      <script>
        const videoDoc = (id, w, h, size, fileName) => ({
          _: "document", id, access_hash: "hash-" + id, dc_id: 2, size, mime_type: "video/mp4",
          file_name: fileName, file_reference: [1, id & 255], type: "video",
          attributes: [{ _: "documentAttributeVideo", w, h, duration: 20 }]
        });
        const qualityMsg = {
          mid: 701, peerId: -1001234500001,
          media: {
            _: "messageMediaDocument",
            document: videoDoc(911, 640, 360, ${QUALITY_LOW_BYTES.length}, "Quality Clip"),
            alt_documents: [
              videoDoc(912, 1280, 720, ${QUALITY_MID_BYTES.length}, "Quality Clip"),
              videoDoc(913, 1920, 1080, ${QUALITY_HIGH_BYTES.length}, "Quality Clip")
            ]
          }
        };
        const viewerMsg = {
          mid: 702, peerId: -1001234500001,
          media: {
            _: "messageMediaDocument",
            document: videoDoc(921, 854, 480, ${QUALITY_LOW_BYTES.length}, "Viewer Quality"),
            alt_documents: [
              videoDoc(923, 1920, 1080, ${QUALITY_VIEWER_HIGH_BYTES.length}, "Viewer Quality")
            ]
          }
        };
        window.apiManagerProxy = {
          getMessageByPeer(peerId, mid) {
            if (peerId === -1001234500001 && mid === 701) return qualityMsg;
            return undefined;
          }
        };
        window.__insertQualityViewer = function () {
          const host = document.createElement("div");
          host.className = "media-viewer-whole";
          host.id = "viewer";
          host.innerHTML = \`
            <div class="media-viewer-topbar">
              <div class="media-viewer-title">Viewer</div>
              <div class="media-viewer-buttons"><button type="button" id="native">Native</button></div>
            </div>
            <div class="media-viewer-movers">
              <div class="media-viewer-aspecter"><img class="thumbnail" id="viewer-poster" alt=""></div>
            </div>\`;
          document.body.appendChild(host);
          document.getElementById("viewer-poster").src = __tmsBlobUrl("${POSTER_JPEG_BYTES.toString("base64")}", "image/jpeg");
          window.appMediaViewer = { target: { message: viewerMsg } };
        };
      </script>
    `,
  });

  await withFixture({
    path: "/k/quality",
    html,
    streamPayloads: {
      911: QUALITY_LOW_BYTES,
      912: QUALITY_MID_BYTES,
      913: QUALITY_HIGH_BYTES,
      921: QUALITY_LOW_BYTES,
      923: QUALITY_VIEWER_HIGH_BYTES,
    },
  }, async ({ page, streamRequests }) => {
    const inlineButton = page.locator("#quality-attachment > .tms-dl-btn");
    await inlineButton.waitFor({ state: "visible" });

    const inlineResult = await clickAndDownload(page, inlineButton);
    assert.equal(inlineResult.fileName, "Quality Clip.mp4");
    assert.deepEqual(inlineResult.data, QUALITY_HIGH_BYTES);
    assert.notDeepEqual(inlineResult.data, QUALITY_LOW_BYTES);
    assert.notDeepEqual(inlineResult.data, QUALITY_MID_BYTES);

    await page.evaluate(() => window.__insertQualityViewer());
    const viewerButton = page.locator("#viewer .media-viewer-buttons > .tms-viewer-btn");
    await viewerButton.waitFor({ state: "visible" });
    const viewerResult = await clickAndDownload(page, viewerButton);
    assert.equal(viewerResult.fileName, "Viewer Quality.mp4");
    assert.deepEqual(viewerResult.data, QUALITY_VIEWER_HIGH_BYTES);
    assert.notDeepEqual(viewerResult.data, POSTER_JPEG_BYTES);

    await page.waitForFunction(() =>
      document.querySelectorAll('#tms-downloader-panel .tms-task[data-state="handedOff"]').length === 2
    );

    const requestedIds = new Set(streamRequests.map((entry) => String(entry.options.location.id)));
    assert.deepEqual([...requestedIds].sort(), ["913", "923"]);
    assert.equal(streamRequests.filter((entry) => String(entry.options.location.id) === "913").length,
      Math.ceil(QUALITY_HIGH_BYTES.length / CHUNK_CAP));
    assert.equal(streamRequests.filter((entry) => String(entry.options.location.id) === "923").length,
      Math.ceil(QUALITY_VIEWER_HIGH_BYTES.length / CHUNK_CAP));
    for (const request of streamRequests) {
      assert.equal(request.options.location._, "inputDocumentFileLocation");
      assert.equal(request.options.location.thumb_size, undefined);
      assert.equal(request.options.mimeType, "video/mp4");
    }
    assert.equal(streamRequests.find((entry) => String(entry.options.location.id) === "913").options.fileName, "Quality Clip");
    assert.equal(streamRequests.find((entry) => String(entry.options.location.id) === "923").options.fileName, "Viewer Quality");
    const fileNames = await page.locator("#tms-downloader-panel .tms-filename").allTextContents();
    assert.ok(fileNames.includes("Quality Clip.mp4"));
    assert.ok(fileNames.includes("Viewer Quality.mp4"));
  });
});

test("WebK and WebA stories download the actual video source, never the cover image", { skip: SKIP }, async () => {
  const webkHtml = htmlDocument({
    head: NO_PICKER,
    body: `
      <div id="stories-viewer">
        <div class="_ViewerStoryHeaderRight" id="story-header"></div>
        <div class="media-viewer-aspecter">
          <video class="media-video" id="story-video" muted loop playsinline></video>
          <img class="media-photo" id="story-cover" alt="">
        </div>
      </div>
      <script>
        const videoUrl = __tmsBlobUrl("${STORY_VIDEO_BYTES.toString("base64")}", "video/mp4");
        document.getElementById("story-video").src = videoUrl;
        document.getElementById("story-cover").src = __tmsBlobUrl("${STORY_COVER_BYTES.toString("base64")}", "image/jpeg");
        window.__storyVideoUrl = videoUrl;
      </script>
    `,
  });

  await withFixture({ path: "/k/story", html: webkHtml }, async ({ page, streamRequests }) => {
    const button = page.locator("#story-header > .tms-story-btn");
    await button.waitFor({ state: "visible" });
    const videoUrl = await page.evaluate(() => window.__storyVideoUrl);
    const expectedName = await page.evaluate((url) => TMS_CORE.hashString(url) + ".mp4", videoUrl);
    const result = await clickAndDownload(page, button);
    assert.equal(result.fileName, expectedName);
    assert.deepEqual(result.data, STORY_VIDEO_BYTES);
    assert.notDeepEqual(result.data, STORY_COVER_BYTES);
    assert.equal(streamRequests.length, 0);
    await page.locator('#tms-downloader-panel .tms-task[data-state="handedOff"]').waitFor({ state: "visible" });
  });

  // A WebK video story whose player is still buffering (no loaded source) must not fall back to its poster cover.
  const webkBufferingHtml = htmlDocument({
    head: NO_PICKER,
    body: `
      <div id="stories-viewer">
        <div class="_ViewerStoryHeaderRight" id="story-header"></div>
        <div class="media-viewer-aspecter">
          <video class="media-video" id="story-video" muted loop playsinline></video>
          <img class="media-photo" id="story-cover" alt="">
        </div>
      </div>
      <script>
        document.getElementById("story-cover").src = __tmsBlobUrl("${STORY_COVER_BYTES.toString("base64")}", "image/jpeg");
      </script>
    `,
  });

  await withFixture({ path: "/k/story-buffering", html: webkBufferingHtml }, async ({ page, streamRequests }) => {
    const button = page.locator("#story-header > .tms-story-btn");
    await button.waitFor({ state: "visible" });
    await button.click();
    const toast = page.locator(".tms-toast");
    await toast.waitFor({ state: "visible" });
    assert.match(await toast.textContent(), /لم يُعثر على مصدر قابل للتنزيل/);
    await page.waitForTimeout(350);
    assert.equal(await page.locator("#tms-downloader-panel .tms-task").count(), 0);
    assert.equal(streamRequests.length, 0);
  });

  const webaHtml = htmlDocument({
    head: NO_PICKER,
    body: `
      <div id="StoryViewer">
        <div class="GrsJNw3y" id="weba-story-header"></div>
        <video id="weba-story-video" muted playsinline></video>
        <img class="PVZ8TOWS" id="weba-story-cover" alt="">
      </div>
      <script>
        const videoUrl = __tmsBlobUrl("${WEBA_STORY_VIDEO_BYTES.toString("base64")}", "video/mp4");
        document.getElementById("weba-story-video").src = videoUrl;
        document.getElementById("weba-story-cover").src = __tmsBlobUrl("${STORY_COVER_BYTES.toString("base64")}", "image/jpeg");
        window.__webaStoryVideoUrl = videoUrl;
      </script>
    `,
  });

  await withFixture({ path: "/a/story", html: webaHtml }, async ({ page, streamRequests }) => {
    const button = page.locator("#weba-story-header > .tms-story-btn");
    await button.waitFor({ state: "visible" });
    const videoUrl = await page.evaluate(() => window.__webaStoryVideoUrl);
    const expectedName = await page.evaluate((url) => TMS_CORE.hashString(url) + ".mp4", videoUrl);
    const result = await clickAndDownload(page, button);
    assert.equal(result.fileName, expectedName);
    assert.deepEqual(result.data, WEBA_STORY_VIDEO_BYTES);
    assert.notDeepEqual(result.data, STORY_COVER_BYTES);
    assert.equal(streamRequests.length, 0);
    await page.locator('#tms-downloader-panel .tms-task[data-state="handedOff"]').waitFor({ state: "visible" });
  });
});

test("toolbar popup connects through the isolated bridge, edits settings, and opens the downloads panel", { skip: SKIP }, async () => {
  const html = htmlDocument({
    head: NO_PICKER,
    body: `
      <div class="bubble" id="popup-bubble" data-mid="950" data-peer-id="-1001234500099">
        <div class="attachment media-container" id="popup-attachment">
          <video class="media-video" id="popup-video" muted loop playsinline></video>
        </div>
      </div>
      <script>
        const msgPopup = {
          mid: 950, peerId: -1001234500099,
          media: {
            _: "messageMediaDocument",
            document: {
              _: "document", id: 9501, access_hash: "hash-9501", dc_id: 2,
              size: ${POPUP_VIDEO_BYTES.length}, mime_type: "video/mp4",
              file_name: "Popup Clip", file_reference: [1, 2, 3], type: "video"
            }
          }
        };
        window.apiManagerProxy = {
          getMessageByPeer(peerId, mid) {
            return peerId === -1001234500099 && mid === 950 ? msgPopup : undefined;
          }
        };
      </script>
    `,
  });

  await withFixture({ path: "/k/popup", html, streamPayloads: { 9501: POPUP_VIDEO_BYTES } }, async ({ context, page }) => {
    const popupErrors = [];
    const popup = await context.newPage();
    popup.on("pageerror", (error) => popupErrors.push(error.message || String(error)));
    await popup.goto(`chrome-extension://${EXTENSION_ID}/popup/popup.html`, { waitUntil: "domcontentloaded" });
    await popup.waitForSelector('#app[data-state="connected"]', { timeout: 8000 });

    assert.equal(await popup.locator("#status-title").textContent(), "متصل بتيليجرام ويب");
    assert.match(await popup.locator("#status-desc").textContent(), /Web K/);
    assert.equal(await popup.locator("#version").textContent(), "v1.0.2");
    assert.equal(await popup.locator("#version-pill").textContent(), "v1.0.2");
    assert.equal(await popup.locator("html").getAttribute("dir"), "rtl");
    assert.equal(await popup.locator("#open-panel-btn").isDisabled(), true);
    assert.equal(await popup.locator("#active-count").textContent(), "3 / 3 مفعّلة");
    for (const id of ["#opt-inline", "#opt-viewer", "#opt-documents"]) {
      assert.equal(await popup.locator(id).isChecked(), true);
      assert.equal(await popup.locator(id).isDisabled(), false);
    }

    await popup.locator("#opt-inline").setChecked(false);
    await page.waitForFunction(() => document.querySelectorAll("#popup-bubble .tms-dl-btn").length === 0, null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("tms-settings-v1")).inlineButtons), false);
    await popup.waitForFunction(() => document.getElementById("active-count").textContent === "2 / 3 مفعّلة");
    assert.equal(await popup.locator('[data-option="inlineButtons"]').evaluate((el) => el.classList.contains("is-off")), true);

    await popup.locator("#opt-inline").setChecked(true);
    await page.waitForSelector("#popup-attachment > .tms-dl-btn", { state: "visible", timeout: 5000 });
    await popup.waitForFunction(() => document.getElementById("active-count").textContent === "3 / 3 مفعّلة");

    await popup.locator('[data-lang-option="en"]').click();
    await popup.waitForFunction(() => document.documentElement.lang === "en" && document.documentElement.dir === "ltr");
    await page.waitForFunction(() => document.querySelector("#popup-attachment > .tms-dl-btn").getAttribute("title") === "Download media");
    assert.equal(await popup.locator("#status-title").textContent(), "Connected to Telegram Web");
    assert.equal(await popup.locator("#options-heading").textContent(), "Button options");
    assert.equal(await popup.locator("#active-count").textContent(), "3 / 3 on");
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("tms-settings-v1"))), {
      inlineButtons: true, viewerButtons: true, documentButtons: true, language: "en",
    });

    await popup.close();
    const result = await clickAndDownload(page, page.locator("#popup-attachment > .tms-dl-btn"));
    assert.equal(result.fileName, "Popup Clip.mp4");
    assert.deepEqual(result.data, POPUP_VIDEO_BYTES);
    await page.locator('#tms-downloader-panel .tms-task[data-state="handedOff"]').waitFor({ state: "visible" });
    await page.evaluate(() => { document.getElementById("tms-downloader-panel").hidden = true; });

    const popup2 = await context.newPage();
    popup2.on("pageerror", (error) => popupErrors.push(error.message || String(error)));
    await popup2.goto(`chrome-extension://${EXTENSION_ID}/popup/popup.html`, { waitUntil: "domcontentloaded" });
    await popup2.waitForSelector('#app[data-state="connected"]', { timeout: 8000 });
    await popup2.waitForFunction(() => !document.getElementById("open-panel-btn").disabled);
    assert.equal(await popup2.locator("#task-badge").textContent(), "1");
    assert.match(await popup2.locator("#downloads-desc").textContent(), /1 in panel/);
    await popup2.locator("#open-panel-btn").click();
    await page.waitForSelector("#tms-downloader-panel", { state: "visible", timeout: 5000 });
    assert.equal(await page.locator("#tms-downloader-panel").evaluate((el) => el.hidden), false);
    assert.deepEqual(popupErrors, []);
  });
});
