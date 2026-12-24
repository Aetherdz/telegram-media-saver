"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const handler = require("../docs/api/resolve.js");
const T = handler._test;

const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");

function fakeResponse(body, options = {}) {
  const status = options.status ?? 200;
  const headers = new Headers(options.headers || { "content-type": "text/html; charset=utf-8" });
  return {
    ok: status >= 200 && status < 300,
    status,
    url: options.url || "https://t.me/telegram/441?embed=1&mode=tme",
    headers,
    arrayBuffer: async () => new TextEncoder().encode(body).buffer,
  };
}

function mockRes() {
  return {
    statusCode: 0,
    payload: "",
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(chunk) { this.payload += chunk == null ? "" : String(chunk); },
    json() { return JSON.parse(this.payload); },
  };
}

async function callHandler(query, method = "GET") {
  const res = mockRes();
  await handler({ method, query: { url: query } }, res);
  return res;
}

async function withFetch(impl, fn) {
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return impl(String(url), init);
  };
  try {
    return await fn(calls);
  } finally {
    global.fetch = original;
  }
}

test("parseTelegramLink accepts public post and channel forms", () => {
  assert.deepEqual(T.parseTelegramLink("https://t.me/telegram/441"), { ok: true, kind: "post", username: "telegram", id: 441 });
  assert.deepEqual(T.parseTelegramLink("t.me/telegram/441"), { ok: true, kind: "post", username: "telegram", id: 441 });
  assert.deepEqual(T.parseTelegramLink("https://telegram.me/telegram/441"), { ok: true, kind: "post", username: "telegram", id: 441 });
  assert.deepEqual(T.parseTelegramLink("http://t.me/telegram/441/"), { ok: true, kind: "post", username: "telegram", id: 441 });
  assert.deepEqual(T.parseTelegramLink("https://t.me/s/telegram/441"), { ok: true, kind: "post", username: "telegram", id: 441 });
  assert.deepEqual(T.parseTelegramLink("https://t.me/telegram"), { ok: true, kind: "channel", username: "telegram" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/s/telegram"), { ok: true, kind: "channel", username: "telegram" });
  assert.deepEqual(T.parseTelegramLink("t.me/telegram"), { ok: true, kind: "channel", username: "telegram" });
  assert.deepEqual(T.parseTelegramLink("@telegram"), { ok: true, kind: "channel", username: "telegram" });
  assert.deepEqual(T.parseTelegramLink("https://www.t.me/telegram"), { ok: true, kind: "channel", username: "telegram" });
});

test("parseTelegramLink rejects private links without fetching", () => {
  assert.deepEqual(T.parseTelegramLink("https://t.me/c/123456/78"), { ok: false, error: "private" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/+AbCdEfGh"), { ok: false, error: "private" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/joinchat/AbCdEfGh"), { ok: false, error: "private" });
});

test("parseTelegramLink rejects invalid hosts, reserved names and bad ids", () => {
  assert.deepEqual(T.parseTelegramLink(""), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://example.com/telegram/441"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me.evil.test/telegram/441"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("ftp://t.me/telegram/441"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/telegram/abc"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/telegram/0"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/telegram/441/extra"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/share/441"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/s"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/ab/1"), { ok: false, error: "invalid" });
  assert.deepEqual(T.parseTelegramLink("https://t.me/telegram/" + "9".repeat(12)), { ok: false, error: "invalid" });
});

test("normalizeMediaUrl only allows https Telegram CDN hosts", () => {
  const cdn = T.normalizeMediaUrl("https://cdn1.telesco.pe/file/abc.mp4?token=xyz");
  assert.equal(cdn, "https://cdn1.telesco.pe/file/abc.mp4?token=xyz");
  assert.equal(T.normalizeMediaUrl("//cdn4.telegram-cdn.org/file/a.jpg"), "https://cdn4.telegram-cdn.org/file/a.jpg");
  assert.equal(T.normalizeMediaUrl("https://cdn-telegram.org/file/a.webp#frag"), "https://cdn-telegram.org/file/a.webp");
  assert.equal(T.normalizeMediaUrl("http://cdn1.telesco.pe/file/abc.mp4"), null);
  assert.equal(T.normalizeMediaUrl("https://evil.test/file.mp4"), null);
  assert.equal(T.normalizeMediaUrl("https://telesco.pe.evil.test/file.mp4"), null);
  assert.equal(T.normalizeMediaUrl("javascript:alert(1)"), null);
  assert.equal(T.normalizeMediaUrl(""), null);
  assert.equal(T.normalizeMediaUrl(null), null);
});

test("parseEmbedHtml extracts the video post", () => {
  const result = T.parseEmbedHtml(fixture("embed-video.html"), { username: "telegram", id: 441 });
  assert.ok(result);
  assert.equal(result.author, "Telegram News");
  assert.equal(result.views, "1.88M");
  assert.match(result.date, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(result.text.includes("Bot-to-Bot Communication"));
  assert.equal(result.items.length, 1);
  const item = result.items[0];
  assert.equal(item.kind, "video");
  assert.match(item.url, /^https:\/\/cdn1\.telesco\.pe\/file\/.*\.mp4\?token=/);
  assert.match(item.thumb, /^https:\/\/cdn1\.telesco\.pe\/file\//);
  assert.equal(item.ext, "mp4");
  assert.equal(item.name, "telegram-telegram-441.mp4");
  assert.equal(item.postId, 441);
  assert.equal(item.postUrl, "https://t.me/telegram/441");
  assert.equal(item.author, "Telegram News");
});

test("parseEmbedHtml extracts the photo post", () => {
  const result = T.parseEmbedHtml(fixture("embed-photo.html"), { username: "telegram", id: 452 });
  assert.ok(result);
  assert.equal(result.items.length, 1);
  const item = result.items[0];
  assert.equal(item.kind, "photo");
  assert.match(item.url, /^https:\/\/cdn1\.telesco\.pe\/file\/.*\.jpg/);
  assert.equal(item.thumb, item.url);
  assert.equal(item.ext, "jpg");
  assert.equal(item.name, "telegram-telegram-452.jpg");
  assert.equal(item.postUrl, "https://t.me/telegram/452");
  assert.ok(result.text.length > 0);
});

test("parseEmbedHtml extracts the link-preview image as a photo", () => {
  const result = T.parseEmbedHtml(fixture("embed-link-preview.html"), { username: "durov", id: 583 });
  assert.ok(result);
  assert.equal(result.items.length, 1);
  const item = result.items[0];
  assert.equal(item.kind, "photo");
  assert.match(item.url, /^https:\/\/cdn4\.telesco\.pe\/file\/X6H-/);
  assert.equal(item.thumb, item.url);
  assert.equal(item.ext, "jpg");
  assert.equal(item.name, "telegram-durov-583.jpg");
  assert.equal(item.postId, 583);
  assert.equal(item.postUrl, "https://t.me/durov/583");
  assert.equal(item.author, "Pavel Durov");
  assert.ok(result.text.includes("restore"));
  assert.ok(item.text.includes("restore"));
});

test("parseEmbedHtml counts a normal photo post with a caption exactly once", () => {
  const result = T.parseEmbedHtml(fixture("embed-photo.html"), { username: "telegram", id: 452 });
  assert.ok(result);
  assert.equal(result.items.length, 1, "a single photo post must not be double-counted");
  const item = result.items[0];
  assert.equal(item.kind, "photo");
  assert.match(item.url, /^https:\/\/cdn1\.telesco\.pe\/file\/tXuLTj_/);
  assert.equal(item.name, "telegram-telegram-452.jpg");
  assert.ok(result.text.includes("Ephemeral Bot Messages"));
});

test("parseMessageBlock collects both a photo and a link-preview image in order", () => {
  const block = '<div class="tgme_widget_message" data-post="chan/10">'
    + '<a class="tgme_widget_message_owner_name" href="https://t.me/chan">Chan</a>'
    + '<div class="tgme_widget_message_text">hello</div>'
    + '<a class="tgme_widget_message_photo_wrap" href="https://t.me/chan/10" '
    + 'style="width:800px;background-image:url(\'https://cdn1.telesco.pe/file/photo-a.jpg\')"></a>'
    + '<a class="tgme_widget_message_link_preview" href="https://example.com">'
    + '<i class="link_preview_right_image" '
    + 'style="background-image:url(\'https://cdn4.telesco.pe/file/preview-b.jpg\')"></i>'
    + '</a></div>';
  const result = T.parseMessageBlock(block, { username: "chan", postId: 10 });
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.items.map((item) => item.kind), ["photo", "photo"]);
  assert.deepEqual(result.items.map((item) => item.url), [
    "https://cdn1.telesco.pe/file/photo-a.jpg",
    "https://cdn4.telesco.pe/file/preview-b.jpg"
  ]);
  assert.equal(new Set(result.items.map((item) => item.url)).size, 2, "no duplicate items");
  assert.deepEqual(result.items.map((item) => item.name), [
    "telegram-chan-10-1.jpg",
    "telegram-chan-10-2.jpg"
  ]);
  for (const item of result.items) {
    assert.equal(item.thumb, item.url);
    assert.equal(item.ext, "jpg");
    assert.equal(item.postUrl, "https://t.me/chan/10");
    assert.ok(!item.name.includes("NaN"));
  }
});

test("parseEmbedHtml extracts the link-preview card from a text post", () => {
  const result = T.parseEmbedHtml(fixture("embed-text.html"), { username: "telegram", id: 445 });
  assert.ok(result);
  assert.equal(result.items.length, 1);
  const item = result.items[0];
  assert.equal(item.kind, "photo");
  assert.match(item.url, /^https:\/\/cdn4\.telesco\.pe\/file\/LuU-/);
  assert.equal(item.thumb, item.url);
  assert.equal(item.ext, "jpg");
  assert.equal(item.name, "telegram-telegram-445.jpg");
  assert.equal(item.postUrl, "https://t.me/telegram/445");
  assert.ok(result.text.length > 0);
});

test("parseEmbedHtml returns a text-only message without media or a link preview with no items", () => {
  const html = '<div class="tgme_widget_message" data-post="telegram/446">'
    + '<div class="tgme_widget_message_text">Just text, no media and no link preview.</div>'
    + '</div>';
  const result = T.parseEmbedHtml(html, { username: "telegram", id: 446 });
  assert.ok(result);
  assert.equal(result.items.length, 0);
  assert.ok(result.text.length > 0);
});

test("parseEmbedHtml returns null when the preview has no message markup", () => {
  assert.equal(T.parseEmbedHtml("<html><body>Telegram: Contact @nope</body></html>", { username: "nope", id: 1 }), null);
  assert.equal(T.parseEmbedHtml("", { username: "nope", id: 1 }), null);
});

test("parseChannelHtml returns newest media first across mixed posts", () => {
  const result = T.parseChannelHtml(fixture("feed-public.html"), { username: "telegram" });
  assert.ok(result);
  assert.equal(result.title, "Telegram News");
  assert.equal(result.postsCount, 10);
  assert.equal(result.items.length, 10);
  assert.ok(result.items.length <= 30);
  const kinds = new Set(result.items.map((item) => item.kind));
  assert.ok(kinds.has("video"));
  assert.ok(kinds.has("photo"));
  const ids = result.items.map((item) => item.postId);
  for (let i = 1; i < ids.length; i += 1) {
    assert.ok(ids[i - 1] >= ids[i], `items should be newest first: ${ids.join(",")}`);
  }
  assert.equal(ids[0], 460);
  for (const item of result.items) {
    assert.match(item.url, /^https:\/\/cdn\d*\.(telesco\.pe|telegram-cdn\.org|cdn-telegram\.org|telegram\.org)\//);
    assert.equal(item.name, `telegram-telegram-${item.postId}.${item.ext}`);
    assert.equal(item.postUrl, `https://t.me/telegram/${item.postId}`);
    assert.ok(!item.name.includes("NaN"));
  }
});

test("parseChannelHtml returns null for a non-channel page without messages", () => {
  assert.equal(T.parseChannelHtml("<html><body>Telegram: Contact @nope</body></html>", { username: "nope" }), null);
});

test("parseChannelHtml caps items at 30 across many posts", () => {
  const template = (n) => `<div class="tgme_widget_message" data-post="telegram/${n}">`
    + `<a class="tgme_widget_message_owner_name" href="https://t.me/telegram">Telegram News</a>`
    + `<div class="tgme_widget_message_text">post ${n}</div>`
    + `<a class="tgme_widget_message_photo_wrap" href="https://t.me/telegram/${n}" style="width:800px;background-image:url('https://cdn1.telesco.pe/file/photo${n}.jpg')"></a>`
    + `</div>`;
  let html = "<html><body>";
  for (let i = 1; i <= 40; i += 1) html += template(1000 + i);
  html += "</body></html>";
  const result = T.parseChannelHtml(html, { username: "telegram" });
  assert.ok(result);
  assert.equal(result.postsCount, 40);
  assert.equal(result.items.length, 30);
  assert.equal(result.items[0].postId, 1040);
  assert.equal(result.items[0].name, "telegram-telegram-1040.jpg");
  assert.equal(result.items[29].postId, 1011);
});

test("handler returns a video post with CORS and no-store headers", async () => {
  const html = fixture("embed-video.html");
  await withFetch(async () => fakeResponse(html, { url: "https://t.me/telegram/441?embed=1&mode=tme" }), async (calls) => {
    const res = await callHandler("https://t.me/telegram/441");
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["access-control-allow-origin"], "*");
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.kind, "post");
    assert.equal(body.username, "telegram");
    assert.equal(body.postId, 441);
    assert.equal(body.items.length, 1);
    assert.equal(calls[0].url, "https://t.me/telegram/441?embed=1&mode=tme");
  });
});

test("handler resolves a link-preview post as a photo", async () => {
  const html = fixture("embed-link-preview.html");
  await withFetch(async () => fakeResponse(html, { url: "https://t.me/durov/583?embed=1&mode=tme" }), async (calls) => {
    const res = await callHandler("https://t.me/durov/583");
    assert.equal(res.statusCode, 200);
    assert.equal(calls[0].url, "https://t.me/durov/583?embed=1&mode=tme");
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.kind, "post");
    assert.equal(body.username, "durov");
    assert.equal(body.postId, 583);
    assert.equal(body.postUrl, "https://t.me/durov/583");
    assert.equal(body.author, "Pavel Durov");
    assert.ok(body.text.includes("restore"));
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].kind, "photo");
    assert.match(body.items[0].url, /^https:\/\/cdn4\.telesco\.pe\/file\/X6H-/);
    assert.equal(body.items[0].name, "telegram-durov-583.jpg");
  });
});

test("handler resolves a public channel feed", async () => {
  const html = fixture("feed-public.html");
  await withFetch(async () => fakeResponse(html, { url: "https://t.me/s/telegram" }), async (calls) => {
    const res = await callHandler("https://t.me/telegram");
    assert.equal(res.statusCode, 200);
    assert.equal(calls[0].url, "https://t.me/s/telegram");
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.kind, "channel");
    assert.equal(body.title, "Telegram News");
    assert.equal(body.postsCount, 10);
    assert.equal(body.items.length, 10);
  });
});

test("handler rejects private and invalid links before any network call", async () => {
  await withFetch(async () => { throw new Error("should not fetch"); }, async (calls) => {
    const priv = await callHandler("https://t.me/c/123456/78");
    assert.equal(priv.statusCode, 400);
    assert.deepEqual(priv.json(), { ok: false, error: "private" });
    const inv = await callHandler("https://example.com/x");
    assert.equal(inv.statusCode, 400);
    assert.deepEqual(inv.json(), { ok: false, error: "invalid" });
    assert.equal(calls.length, 0);
  });
});

test("handler maps a missing post preview to not_found", async () => {
  await withFetch(async () => fakeResponse("<html><body>Telegram: Contact @nope</body></html>", { url: "https://t.me/nope/1?embed=1&mode=tme" }), async () => {
    const res = await callHandler("https://t.me/nope/1");
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), { ok: false, error: "not_found" });
  });
});

test("handler maps a text-only post to no_media with post context", async () => {
  const html = '<div class="tgme_widget_message" data-post="telegram/446">'
    + '<div class="tgme_widget_message_text">Just text, no media and no link preview.</div>'
    + '</div>';
  await withFetch(async () => fakeResponse(html, { url: "https://t.me/telegram/446?embed=1&mode=tme" }), async () => {
    const res = await callHandler("https://t.me/telegram/446");
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, "no_media");
    assert.equal(body.postId, 446);
    assert.equal(body.postUrl, "https://t.me/telegram/446");
  });
});

test("handler maps a missing public channel to not_public", async () => {
  await withFetch(async () => fakeResponse("<html><body>Telegram: Contact @nope</body></html>", { url: "https://t.me/s/nope" }), async () => {
    const res = await callHandler("https://t.me/nope");
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), { ok: false, error: "not_public" });
  });
});

test("handler maps upstream failures and timeouts", async () => {
  await withFetch(async () => fakeResponse("bad gateway", { status: 502, url: "https://t.me/telegram/441?embed=1&mode=tme" }), async () => {
    const res = await callHandler("https://t.me/telegram/441");
    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.json(), { ok: false, error: "upstream" });
  });

  await withFetch(async () => {
    const error = new Error("timed out");
    error.name = "TimeoutError";
    throw error;
  }, async () => {
    const res = await callHandler("https://t.me/telegram/441");
    assert.equal(res.statusCode, 504);
    assert.deepEqual(res.json(), { ok: false, error: "timeout" });
  });

  await withFetch(async () => fakeResponse("redirected elsewhere", { url: "https://evil.test/telegram/441" }), async () => {
    const res = await callHandler("https://t.me/telegram/441");
    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.json(), { ok: false, error: "upstream" });
  });
});

test("handler answers OPTIONS preflight and rejects other methods", async () => {
  const preflight = mockRes();
  await handler({ method: "OPTIONS", query: {} }, preflight);
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers["access-control-allow-origin"], "*");
  assert.equal(preflight.headers["access-control-allow-methods"], "GET, OPTIONS");

  const post = await callHandler("https://t.me/telegram/441", "POST");
  assert.equal(post.statusCode, 405);
  assert.deepEqual(post.json(), { ok: false, error: "method" });
});
