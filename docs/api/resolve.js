"use strict";

/**
 * Public Telegram link resolver for the Telegram Media Saver website.
 *
 * It accepts a public t.me post or channel link and reads Telegram's public
 * web preview (t.me/<channel>/<id>?embed=1 and t.me/s/<channel>) to return
 * the media URLs that the preview itself already exposes — including link
 * preview cards (a shared link's preview image next to its text). It never
 * logs in, never touches private links and only returns media hosted on
 * Telegram's own media CDNs so the endpoint cannot be used as an open proxy.
 */

const ALLOWED_HOSTS = new Set(["t.me", "telegram.me", "telegram.dog"]);
const USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,63}$/;
const RESERVED_USERNAMES = new Set([
  "s", "c", "joinchat", "addstickers", "addtheme", "addlist", "proxy", "socks",
  "share", "iv", "login", "confirmphone", "setlanguage", "bg", "invoice", "contact",
  "q", "username", "channel", "channels", "groups", "stickers", "emojis", "themes",
  "calls", "giftcode", "boost", "premium", "stars", "web", "a", "k", "z"
]);
const MEDIA_HOST_SUFFIXES = ["telesco.pe", "cdn-telegram.org", "telegram-cdn.org", "telegram.org"];
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_CHANNEL_ITEMS = 30;
const FETCH_TIMEOUT_MS = 12000;
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function decodeEntities(value) {
  return String(value == null ? "" : value)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ""; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(Number(dec)); } catch { return ""; }
    });
}

function stripTags(html) {
  const text = String(html == null ? "" : html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|blockquote|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(text)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function clipText(value, max) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + "\u2026";
}

function getAttr(tag, name) {
  const re = new RegExp("\\b" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i");
  const match = re.exec(tag);
  if (!match) return null;
  return decodeEntities(match[1] != null ? match[1] : match[2] != null ? match[2] : match[3] || "");
}

function extractBackgroundUrl(tag) {
  const match = /background-image\s*:\s*url\(\s*(?:"([^"]+)"|'([^']+)'|([^)'"]+))\s*\)/i.exec(tag);
  if (!match) return null;
  return decodeEntities(match[1] || match[2] || match[3] || "");
}

function isMediaHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return MEDIA_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith("." + suffix));
}

function normalizeMediaUrl(raw) {
  try {
    let value = decodeEntities(String(raw || "").trim());
    if (!value) return null;
    if (value.startsWith("//")) value = "https:" + value;
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (!isMediaHost(url.hostname)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function extensionFor(url, kind, fallbackName) {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = /\.([a-z0-9]{2,5})$/.exec(pathname);
    if (match) return match[1] === "jpeg" ? "jpg" : match[1];
  } catch { /* ignore */ }
  if (fallbackName) {
    const match = /\.([a-z0-9]{2,5})$/i.exec(String(fallbackName).trim());
    if (match) return match[1].toLowerCase().replace(/^jpeg$/, "jpg");
  }
  return kind === "video" ? "mp4" : kind === "audio" ? "mp3" : kind === "document" ? "bin" : "jpg";
}

function parseTelegramLink(raw) {
  let value = String(raw == null ? "" : raw).trim();
  if (!value) return { ok: false, error: "invalid" };
  if (value.length > 600) return { ok: false, error: "invalid" };

  if (value.startsWith("@")) {
    const handle = value.slice(1).trim();
    if (!USERNAME_RE.test(handle) || RESERVED_USERNAMES.has(handle.toLowerCase())) {
      return { ok: false, error: "invalid" };
    }
    return { ok: true, kind: "channel", username: handle };
  }

  if (!/^https?:\/\//i.test(value)) {
    if (/^(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\//i.test(value)) value = "https://" + value;
    else return { ok: false, error: "invalid" };
  }

  let url;
  try { url = new URL(value); } catch { return { ok: false, error: "invalid" }; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, error: "invalid" };
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!ALLOWED_HOSTS.has(host)) return { ok: false, error: "invalid" };

  let segments;
  try {
    segments = url.pathname.split("/").filter(Boolean).map((part) => decodeURIComponent(part));
  } catch {
    return { ok: false, error: "invalid" };
  }
  if (!segments.length) return { ok: false, error: "invalid" };

  const first = segments[0];
  if (first === "c" || first.startsWith("+") || first === "joinchat") return { ok: false, error: "private" };

  let username;
  let rest;
  if (first === "s") {
    username = segments[1];
    rest = segments.slice(2);
  } else {
    username = first;
    rest = segments.slice(1);
  }
  if (!username || !USERNAME_RE.test(username)) return { ok: false, error: "invalid" };
  if (RESERVED_USERNAMES.has(username.toLowerCase())) return { ok: false, error: "invalid" };

  if (!rest.length) return { ok: true, kind: "channel", username };
  if (rest.length > 1) return { ok: false, error: "invalid" };
  const idText = rest[0];
  if (!/^\d{1,10}$/.test(idText)) return { ok: false, error: "invalid" };
  const id = Number(idText);
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: "invalid" };
  return { ok: true, kind: "post", username, id };
}

function collectMedia(block) {
  const found = [];

  // Videos (including round videos and GIFs rendered as muted video).
  const videoRe = /<video\b[^>]*>(?:[\s\S]*?<\/video>)?/gi;
  let match;
  while ((match = videoRe.exec(block))) {
    const chunk = match[0];
    const openEnd = chunk.indexOf(">");
    const openTag = openEnd >= 0 ? chunk.slice(0, openEnd + 1) : chunk;
    let src = getAttr(openTag, "src");
    if (!src) {
      const sourceTag = /<source\b[^>]*>/i.exec(chunk.slice(openEnd + 1));
      if (sourceTag) src = getAttr(sourceTag[0], "src");
    }
    const url = normalizeMediaUrl(src);
    if (!url) continue;
    const poster = normalizeMediaUrl(getAttr(openTag, "poster"));
    found.push({ index: match.index, kind: "video", url, thumb: poster, fallbackName: null });
  }

  // Photos exposed as CSS backgrounds on tgme_widget_message_photo_wrap.
  const photoRe = /<[a-z][a-z0-9]*\b[^>]*tgme_widget_message_photo_wrap[^>]*>/gi;
  while ((match = photoRe.exec(block))) {
    const url = normalizeMediaUrl(extractBackgroundUrl(match[0]));
    if (!url) continue;
    found.push({ index: match.index, kind: "photo", url, thumb: url, fallbackName: null });
  }

  // Link preview cards: a post that shares a link renders a preview card whose
  // image lives on Telegram's CDN (link_preview_image, link_preview_right_image).
  // Text-only posts with a link card used to come back as no_media; the preview
  // image is the media shown with that text, so it is downloadable like a photo.
  const previewRe = /<[a-z][a-z0-9]*\b[^>]*>/gi;
  while ((match = previewRe.exec(block))) {
    const tag = match[0];
    const className = getAttr(tag, "class") || "";
    if (!/(?:^|\s)link_preview_(?:right_)?image(?:\s|$)/i.test(className)) continue;
    const url = normalizeMediaUrl(extractBackgroundUrl(tag));
    if (!url) continue;
    found.push({ index: match.index, kind: "photo", url, thumb: url, fallbackName: null });
  }

  // Audio players, when the preview exposes a direct file.
  const audioRe = /<audio\b[^>]*>/gi;
  while ((match = audioRe.exec(block))) {
    const url = normalizeMediaUrl(getAttr(match[0], "src"));
    if (!url) continue;
    found.push({ index: match.index, kind: "audio", url, thumb: null, fallbackName: null });
  }

  // Documents, only when the public preview links a direct Telegram CDN file.
  const docRe = /<a\b[^>]*tgme_widget_message_document_wrap[^>]*>/gi;
  while ((match = docRe.exec(block))) {
    const tag = match[0];
    const url = normalizeMediaUrl(getAttr(tag, "href"));
    if (!url) continue;
    const titleMatch = /tgme_widget_message_document_title[^>]*>([\s\S]*?)<\/div>/i.exec(block.slice(match.index, match.index + 4000));
    const title = titleMatch ? clipText(stripTags(titleMatch[1]), 120) : null;
    found.push({ index: match.index, kind: "document", url, thumb: null, fallbackName: title });
  }

  // Reuse the video poster image as thumbnail for the first video when needed
  // (including the poster of a link preview video).
  const thumbMatches = [];
  const thumbRe = /<[a-z][a-z0-9]*\b[^>]*(?:tgme_widget_message_video_thumb|link_preview_video_thumb)[^>]*>/gi;
  while ((match = thumbRe.exec(block))) {
    const url = normalizeMediaUrl(extractBackgroundUrl(match[0]));
    if (url) thumbMatches.push(url);
  }

  found.sort((a, b) => a.index - b.index);
  const seen = new Set();
  const media = [];
  for (const item of found) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    media.push(item);
  }
  let videoThumbIndex = 0;
  for (const item of media) {
    if (item.kind === "video" && !item.thumb) {
      item.thumb = thumbMatches[videoThumbIndex] || null;
      videoThumbIndex += 1;
    }
  }
  return media;
}

function parseMessageBlock(block, meta) {
  const username = String(meta.username || "").toLowerCase();
  const postId = Number(meta.postId);
  const authorMatch = /class="[^"]*tgme_widget_message_owner_name[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
  const textMatch = /class="[^"]*tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(block);
  const dateMatch = /<time[^>]*datetime="([^"]+)"/i.exec(block);
  const viewsMatch = /class="[^"]*tgme_widget_message_views[^"]*"[^>]*>([^<]*)</i.exec(block);

  const author = authorMatch ? clipText(stripTags(authorMatch[1]), 80) : "";
  const text = textMatch ? clipText(stripTags(textMatch[1]), 320) : "";
  const date = dateMatch ? decodeEntities(dateMatch[1]).trim() : "";
  const views = viewsMatch ? decodeEntities(viewsMatch[1]).trim() : "";

  const media = collectMedia(block);
  const items = media.map((entry, index) => {
    const ext = extensionFor(entry.url, entry.kind, entry.fallbackName);
    const nameBase = media.length > 1 ? `telegram-${username}-${postId}-${index + 1}` : `telegram-${username}-${postId}`;
    return {
      kind: entry.kind,
      url: entry.url,
      thumb: entry.thumb || null,
      ext,
      name: `${nameBase}.${ext}`,
      postId,
      postUrl: `https://t.me/${username}/${postId}`,
      author,
      text,
      date,
      views
    };
  });

  return { postId, author, text, date, views, items };
}

const BLOCK_SPLIT_RE = /(?=<div class="tgme_widget_message\b[^>]*data-post=")/;

function parseEmbedHtml(html, meta) {
  const text = String(html || "");
  if (!/tgme_widget_message\b[^>]*data-post="/i.test(text)) return null;
  const parts = text.split(BLOCK_SPLIT_RE).filter((part) => /class="tgme_widget_message\b/.test(part));
  if (!parts.length) return null;
  const marker = `data-post="${String(meta.username).toLowerCase()}/${Number(meta.postId)}"`;
  const block = parts.find((part) => part.slice(0, 600).toLowerCase().includes(marker.toLowerCase()))
    || parts.find((part) => /class="tgme_widget_message_photo_wrap|class="tgme_widget_message_video|class="tgme_widget_message_document|link_preview_(?:right_)?image|<video\b/i.test(part))
    || parts[0];
  return parseMessageBlock(block, { username: meta.username, postId: meta.id });
}

function parseChannelHtml(html, meta) {
  const text = String(html || "");
  const titleMatch = /class="[^"]*tgme_channel_info_header_title[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span|h\d)>/i.exec(text);
  const title = titleMatch ? clipText(stripTags(titleMatch[1]), 80) : "";
  const parts = text.split(BLOCK_SPLIT_RE).filter((part) => /class="tgme_widget_message\b/.test(part));
  if (!parts.length) return null;

  const posts = [];
  for (const block of parts) {
    const postMatch = /data-post="([^"/]+)\/(\d+)"/i.exec(block.slice(0, 600));
    if (!postMatch) continue;
    const postId = Number(postMatch[2]);
    if (!Number.isSafeInteger(postId) || postId <= 0) continue;
    const parsed = parseMessageBlock(block, { username: meta.username, postId });
    if (parsed.items.length) posts.push(parsed);
  }
  posts.reverse(); // Telegram lists oldest first; show newest first.

  const items = [];
  for (const post of posts) {
    for (const item of post.items) {
      if (items.length >= MAX_CHANNEL_ITEMS) break;
      items.push(item);
    }
    if (items.length >= MAX_CHANNEL_ITEMS) break;
  }
  return { title, postsCount: posts.length, items };
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "user-agent": UA,
      "accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
      "accept-language": "en-US,en;q=0.9,ar;q=0.8"
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) return { ok: false, status: response.status };
  try {
    const finalHost = new URL(response.url).hostname.toLowerCase().replace(/^www\./, "");
    if (!ALLOWED_HOSTS.has(finalHost)) return { ok: false, status: 502 };
  } catch {
    return { ok: false, status: 502 };
  }
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_HTML_BYTES) return { ok: false, status: 502 };
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_HTML_BYTES) return { ok: false, status: 502 };
  return { ok: true, html: new TextDecoder("utf-8").decode(buffer) };
}

async function resolvePost(link) {
  const fetched = await fetchHtml(`https://t.me/${encodeURIComponent(link.username)}/${link.id}?embed=1&mode=tme`);
  if (!fetched.ok) return { status: 502, body: { ok: false, error: "upstream" } };
  const message = parseEmbedHtml(fetched.html, link);
  if (!message) return { status: 404, body: { ok: false, error: "not_found" } };
  if (!message.items.length) {
    return {
      status: 404,
      body: {
        ok: false,
        error: "no_media",
        username: link.username.toLowerCase(),
        postId: link.id,
        postUrl: `https://t.me/${link.username.toLowerCase()}/${link.id}`,
        author: message.author || "",
        text: message.text || ""
      }
    };
  }
  return {
    status: 200,
    body: {
      ok: true,
      kind: "post",
      username: link.username.toLowerCase(),
      postId: link.id,
      postUrl: `https://t.me/${link.username.toLowerCase()}/${link.id}`,
      author: message.author || "",
      text: message.text || "",
      date: message.date || "",
      views: message.views || "",
      title: "",
      postsCount: 1,
      items: message.items
    }
  };
}

async function resolveChannel(link) {
  const fetched = await fetchHtml(`https://t.me/s/${encodeURIComponent(link.username)}`);
  if (!fetched.ok) return { status: 502, body: { ok: false, error: "upstream" } };
  const channel = parseChannelHtml(fetched.html, link);
  if (!channel) {
    return { status: 404, body: { ok: false, error: "not_public" } };
  }
  if (!channel.items.length) {
    return {
      status: 404,
      body: {
        ok: false,
        error: "no_media",
        username: link.username.toLowerCase(),
        title: channel.title || ""
      }
    };
  }
  return {
    status: 200,
    body: {
      ok: true,
      kind: "channel",
      username: link.username.toLowerCase(),
      postId: null,
      postUrl: `https://t.me/${link.username.toLowerCase()}`,
      author: channel.title || `@${link.username.toLowerCase()}`,
      text: "",
      date: "",
      views: "",
      title: channel.title || "",
      postsCount: channel.postsCount,
      items: channel.items
    }
  };
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.end(JSON.stringify(body));
}

async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
    res.end();
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendJson(res, 405, { ok: false, error: "method" });
  }

  const raw = req.query && req.query.url;
  const link = parseTelegramLink(typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : "");
  if (!link.ok) {
    return sendJson(res, 400, { ok: false, error: link.error });
  }

  try {
    const result = link.kind === "post" ? await resolvePost(link) : await resolveChannel(link);
    return sendJson(res, result.status, result.body);
  } catch (error) {
    const name = error && error.name;
    if (name === "TimeoutError" || name === "AbortError") {
      return sendJson(res, 504, { ok: false, error: "timeout" });
    }
    return sendJson(res, 502, { ok: false, error: "upstream" });
  }
}

module.exports = handler;
module.exports._test = {
  decodeEntities,
  stripTags,
  getAttr,
  normalizeMediaUrl,
  parseTelegramLink,
  parseMessageBlock,
  parseEmbedHtml,
  parseChannelHtml
};
