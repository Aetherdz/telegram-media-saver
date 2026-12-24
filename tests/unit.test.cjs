"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const C = require("../src/core.js");

const ROOT = path.resolve(__dirname, "..");

const encoder = new TextEncoder();

const bytes = (value) => (value instanceof Uint8Array ? value : encoder.encode(String(value)));
const bufferOf = async (blob) => Buffer.from(await blob.arrayBuffer());

function createRangeServer(data, options = {}) {
  const chunkBytes = bytes(data);
  const requests = [];
  const mime = options.mime || "video/mp4";
  const cap = Math.max(1, options.cap || chunkBytes.length);

  const fetchImpl = async (url, init = {}) => {
    const range = init.headers?.Range || init.headers?.range || null;
    requests.push({ url: String(url), range, init });
    if (options.onRequest) return options.onRequest({ url, init, range, data: chunkBytes });

    const match = /^bytes=(\d+)-(\d+)$/.exec(range || "");
    if (!match) return new Response("range required", { status: 400 });
    const start = Number(match[1]);
    const requestedEnd = Number(match[2]);
    if (start >= chunkBytes.length) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${chunkBytes.length}` },
      });
    }
    const end = Math.min(requestedEnd, chunkBytes.length - 1, start + cap - 1);
    const slice = chunkBytes.slice(start, end + 1);
    return new Response(slice, {
      status: 206,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(slice.length),
        "Content-Range": `bytes ${start}-${end}/${chunkBytes.length}`,
      },
    });
  };

  return { fetchImpl, requests };
}

test("localization tables, language resolution, and download errors", () => {
  const enKeys = Object.keys(C.UI_MESSAGES.en).sort();
  const arKeys = Object.keys(C.UI_MESSAGES.ar).sort();
  assert.deepEqual(arKeys, enKeys);
  for (const key of enKeys) {
    assert.equal(typeof C.UI_MESSAGES.en[key], "string");
    assert.equal(typeof C.UI_MESSAGES.ar[key], "string");
    assert.ok(C.UI_MESSAGES.en[key].length > 0, `empty en key ${key}`);
    assert.ok(C.UI_MESSAGES.ar[key].length > 0, `empty ar key ${key}`);
  }

  assert.equal(C.matchLanguage("ar-EG"), "ar");
  assert.equal(C.matchLanguage("ar_SA"), "ar");
  assert.equal(C.matchLanguage("en-US"), "en");
  assert.equal(C.matchLanguage("fr-FR"), null);

  assert.equal(C.normalizeLanguagePreference("ar"), "ar");
  assert.equal(C.normalizeLanguagePreference("auto"), "auto");
  assert.equal(C.normalizeLanguagePreference("de"), "auto");
  assert.equal(C.normalizeLanguagePreference(undefined), "auto");

  assert.equal(C.resolveLanguage("auto", ["fr-FR", "ar-EG"]), "ar");
  assert.equal(C.resolveLanguage("auto", ["fr", "en-GB"]), "en");
  assert.equal(C.resolveLanguage("auto", []), "en");
  assert.equal(C.resolveLanguage("auto", "ar"), "ar");
  assert.equal(C.resolveLanguage("ar", ["en-US"]), "ar");
  assert.equal(C.resolveLanguage("en", ["ar"]), "en");
  assert.equal(C.resolveLanguage("bogus", ["ar"]), "ar");

  assert.equal(C.translate("en", "downloadsCount", { count: 3 }), "Downloads (3)");
  assert.equal(C.translate("ar", "downloadsCount", { count: 3 }), "التنزيلات (3)");
  assert.equal(C.translate("en", "rate", {}), "{speed}/s");
  assert.equal(C.translate("en", "missingKey"), "missingKey");
  assert.equal(C.translate("unknown", "download"), "Download");

  const mimeError = C.downloadError("errorMime", { kind: "video", mime: "text/html" });
  assert.equal(mimeError.name, "Error");
  assert.equal(mimeError.translationKey, "errorMime");
  assert.equal(mimeError.message, "Expected video, received text/html");
  const arMime = C.formatDownloadError(mimeError, "ar");
  assert.match(arMime, /فيديو/);
  assert.match(arMime, /text\/html/);
  assert.match(C.formatDownloadError(C.downloadError("errorMime", { kind: "audio" }), "ar"), /نوع ملف غير معروف/);
  assert.match(C.formatDownloadError(C.downloadError("errorHttp", { status: 500 }), "ar"), /500/);
  assert.equal(C.formatDownloadError(new Error("boom"), "ar"), "فشل التنزيل: boom");
  assert.equal(C.formatDownloadError(null, "ar"), "");
});

test("settings sanitization and storage keys", () => {
  assert.equal(C.VERSION, "1.0.2");
  assert.equal(C.SETTINGS_STORAGE_KEY, "tms-settings-v1");
  assert.equal(C.LEGACY_LANGUAGE_KEY, "tel-media-downloader-language");
  assert.deepEqual(C.sanitizeSettings(null), {
    inlineButtons: true,
    viewerButtons: true,
    documentButtons: true,
    language: "auto",
  });
  assert.deepEqual(C.sanitizeSettings({
    inlineButtons: false,
    viewerButtons: false,
    documentButtons: false,
    language: "ar",
  }), {
    inlineButtons: false,
    viewerButtons: false,
    documentButtons: false,
    language: "ar",
  });
  assert.deepEqual(C.sanitizeSettings({ language: "nope", extra: true }), {
    inlineButtons: true,
    viewerButtons: true,
    documentButtons: true,
    language: "auto",
  });
});

test("filename sanitizing and extension inference", () => {
  assert.equal(C.hashString("hello"), C.hashString("hello"));
  assert.notEqual(C.hashString("hello"), C.hashString("world"));
  assert.ok(C.hashString("").length > 0);

  assert.equal(C.sanitizeFileName('  bad<>:"/\\|?*\u0000name  '), "bad__________name");
  assert.equal(C.sanitizeFileName("...hidden"), "hidden");
  assert.equal(C.sanitizeFileName("   "), "download");
  assert.equal(C.sanitizeFileName("name.  "), "name");
  assert.equal(C.sanitizeFileName("a\n\tb"), "a__b");

  const longName = "a".repeat(220) + ".mp4";
  const shortened = C.sanitizeFileName(longName);
  assert.ok(shortened.length <= 180);
  assert.ok(shortened.endsWith(".mp4"));

  const options = {
    dcId: 2,
    location: {
      _: "inputDocumentFileLocation",
      id: 10,
      access_hash: "20",
      file_reference: [1, 2, 3],
      thumb_size: undefined,
    },
    size: 1234,
    mimeType: "video/mp4",
    fileName: "My Clip",
  };
  const streamUrl = "https://web.telegram.org/k/" + C.buildStreamUrl(options);
  assert.equal(C.getDownloadFileName(streamUrl, "video/mp4", "video"), "My Clip.mp4");
  assert.equal(C.getDownloadFileName(streamUrl, "video/mp4", "video", "clip.mkv"), "clip.mp4");
  assert.equal(C.getDownloadFileName(streamUrl, "video/mp4", "video", "clip.m4v"), "clip.m4v");
  assert.equal(C.getDownloadFileName(streamUrl, "application/octet-stream", "video", "clip.mkv"), "clip.mkv");

  const blobUrl = "blob:https://web.telegram.org/abc";
  assert.equal(C.getDownloadFileName(blobUrl, "application/octet-stream", "video"), C.hashString(blobUrl) + ".mp4");
  assert.equal(C.getDownloadFileName(blobUrl, "application/octet-stream", "audio"), C.hashString(blobUrl) + ".ogg");
  assert.equal(C.getDownloadFileName(blobUrl, "application/octet-stream", "image"), C.hashString(blobUrl) + ".jpg");
  assert.equal(C.getDownloadFileName(blobUrl, "application/octet-stream", "file"), C.hashString(blobUrl) + ".bin");
  assert.equal(C.getDownloadFileName(blobUrl, "", "video", "clip.mkv"), "clip.mkv");
  assert.equal(C.getDownloadFileName(blobUrl, "", "audio"), C.hashString(blobUrl) + ".ogg");
  assert.equal(C.getDownloadFileName("https://x.test/a", "application/x-custom", "file", "data.xyz"), "data.xyz");
  assert.equal(C.getDownloadFileName("https://x.test/a", "application/x-custom", "file", "data"), "data.bin");

  assert.equal(
    C.getDownloadFileName("https://example.test/files/photo.jpeg?dl=1", "", "image"),
    "photo.jpeg"
  );
  assert.equal(
    C.getDownloadFileName("https://example.test/files/photo", "image/png", "image"),
    C.hashString("https://example.test/files/photo") + ".png"
  );
  assert.equal(
    C.getDownloadFileName("https://example.test/files/archive.tar.gz", "application/gzip", "file"),
    "archive.tar.gz"
  );
  assert.equal(
    C.getDownloadFileName("https://example.test/v.mp4", "video/mp4", "video", 123),
    "v.mp4"
  );
  assert.equal(C.getDownloadFileName("https://example.test/document/1", "video/mp4", "video"),
    C.hashString("https://example.test/document/1") + ".mp4");
});

test("DownloadOptions builders and media helpers", () => {
  const options = {
    dcId: 4,
    location: {
      _: "inputDocumentFileLocation",
      id: 11,
      access_hash: "22",
      file_reference: [1, 2],
      thumb_size: undefined,
    },
    size: 4096,
    mimeType: "video/mp4",
    fileName: "clip.mp4",
  };
  const metadataOptions = {
    dcId: 4,
    location: {
      _: "inputDocumentFileLocation",
      id: 11,
      access_hash: "22",
      file_reference: [1, 2],
    },
    size: 4096,
    mimeType: "video/mp4",
    fileName: "clip.mp4",
  };
  assert.equal(C.buildStreamUrl(options), "stream/" + encodeURIComponent(JSON.stringify(options)));
  assert.deepEqual(C.getMediaMetadata("stream/" + encodeURIComponent(JSON.stringify(options)), "https://web.telegram.org/k/"), metadataOptions);
  assert.deepEqual(C.getMediaMetadata("https://web.telegram.org/k/" + C.buildStreamUrl(options)), metadataOptions);
  assert.deepEqual(C.getMediaMetadata("https://example.test/other"), {});
  assert.deepEqual(C.getMediaMetadata("%%%"), {});

  assert.deepEqual(C.toByteArray(null), []);
  assert.deepEqual(C.toByteArray(["1", 2]), [1, 2]);
  assert.deepEqual(C.toByteArray({ data: [3, "4"] }), [3, 4]);
  assert.deepEqual(C.toByteArray(new Uint8Array([9, 1, 2, 9]).subarray(1, 3)), [1, 2]);

  const doc = {
    id: 11,
    access_hash: "22",
    dc_id: 4,
    size: 4096,
    mime_type: "video/mp4",
    file_name: "clip.mp4",
    file_reference: new Uint8Array([1, 2]),
  };
  const docOptions = C.buildWebKDocumentDownloadOptions(doc);
  assert.deepEqual(docOptions, {
    dcId: 4,
    location: {
      _: "inputDocumentFileLocation",
      id: 11,
      access_hash: "22",
      file_reference: [1, 2],
      thumb_size: undefined,
    },
    mimeType: "video/mp4",
    size: 4096,
    fileName: "clip.mp4",
  });
  const minimalDoc = C.buildWebKDocumentDownloadOptions({ id: 1, access_hash: 2, dc_id: 1, size: 0 });
  assert.equal(minimalDoc.mimeType, "application/octet-stream");
  assert.equal("size" in minimalDoc, false);
  assert.equal(C.buildWebKDocumentDownloadOptions({ id: 1 }), null);
  assert.equal(C.buildWebKDocumentDownloadOptions(null), null);

  const photo = {
    _: "photo",
    id: "777",
    access_hash: "888",
    dc_id: 2,
    file_reference: [5, 6],
    sizes: [
      { _: "photoSize", type: "m", w: 320, h: 320, size: 1000 },
      { _: "photoSizeProgressive", type: "x", w: 800, h: 800, sizes: [100, 500, 4000] },
      { _: "photoSize", type: "w", w: 1280, h: 1280, size: 3000 },
      { _: "photoSize", type: "bad", w: 9999, h: 9999, size: 0 },
    ],
  };
  assert.deepEqual(C.pickLargestPhotoSize(photo), { type: "w", size: 3000, area: 1280 * 1280 });
  assert.deepEqual(C.pickLargestPhotoSize({
    sizes: [
      { _: "photoSize", type: "a", w: 800, h: 800, size: 2000 },
      { _: "photoSizeProgressive", type: "b", w: 800, h: 800, sizes: [100, 4000] },
    ],
  }), { type: "b", size: 4000, area: 640000 });
  assert.equal(C.pickLargestPhotoSize({ sizes: [] }), null);
  assert.equal(C.pickLargestPhotoSize(null), null);

  assert.deepEqual(C.buildWebKPhotoDownloadOptions(photo), {
    dcId: 2,
    location: {
      _: "inputPhotoFileLocation",
      id: "777",
      access_hash: "888",
      file_reference: [5, 6],
      thumb_size: "w",
    },
    size: 3000,
    mimeType: "image/jpeg",
  });
  assert.equal(C.buildWebKPhotoDownloadOptions({ id: 1 }), null);
  assert.equal(C.buildWebKPhotoDownloadOptions({ id: 1, access_hash: 2, sizes: [] }), null);

  const documentMessage = {
    media: { _: "messageMediaDocument", document: { _: "document", id: 7 } },
  };
  assert.deepEqual(C.getMessageDocument(documentMessage), { _: "document", id: 7 });
  assert.deepEqual(C.getMessageDocument({ media: { _: "messageMediaWebPage", webpage: { document: { id: 8 } } } }), { id: 8 });
  assert.deepEqual(C.getMessageDocument({ media: { document: { id: 9 } } }), { id: 9 });
  assert.equal(C.getMessageDocument({ media: { _: "messageMediaPhoto", photo: { _: "photo", id: 1 } } }), null);
  assert.equal(C.getMessageDocument(null), null);

  const photoMessage = { media: { _: "messageMediaPhoto", photo: { _: "photo", id: 42 } } };
  assert.deepEqual(C.getMessagePhoto(photoMessage), { _: "photo", id: 42 });
  assert.deepEqual(C.getMessagePhoto({ media: { _: "messageMediaWebPage", webpage: { photo: { _: "photo", id: 43 } } } }), { _: "photo", id: 43 });
  assert.equal(C.getMessagePhoto({ media: { photo: { id: 1 } } }), null);
  assert.equal(C.getMessagePhoto(null), null);

  assert.equal(C.getDocumentKind({ type: "gif", mime_type: "image/gif" }), "image");
  assert.equal(C.getDocumentKind({ type: "gif", mime_type: "video/mp4" }), "video");
  assert.equal(C.getDocumentKind({ type: "video", mime_type: "video/mp4" }), "video");
  assert.equal(C.getDocumentKind({ type: "round", mime_type: "video/mp4" }), "video");
  assert.equal(C.getDocumentKind({ type: "voice", mime_type: "audio/ogg" }), "audio");
  assert.equal(C.getDocumentKind({ type: "audio", mime_type: "audio/mpeg" }), "audio");
  assert.equal(C.getDocumentKind({ type: "photo" }), "image");
  assert.equal(C.getDocumentKind({ type: "sticker" }), "image");
  assert.equal(C.getDocumentKind({ type: "", mime_type: "video/webm" }), "video");
  assert.equal(C.getDocumentKind({ type: "", mime_type: "audio/ogg" }), "audio");
  assert.equal(C.getDocumentKind({ type: "", mime_type: "image/png" }), "image");
  assert.equal(C.getDocumentKind({ type: "pdf", mime_type: "application/pdf" }), "file");
  assert.equal(C.getDocumentKind({ type: "pdf", mime_type: "image/png" }), "file");
  assert.equal(C.getDocumentKind(null), "file");

  // Video quality selection: alternative qualities (alt_documents) are ranked by resolution, then size.
  const lowDoc = {
    _: "document", id: 11, access_hash: "h11", size: 1000, mime_type: "video/mp4", type: "video",
    attributes: [{ _: "documentAttributeVideo", w: 640, h: 360, duration: 12 }],
  };
  const midDoc = {
    _: "document", id: 12, access_hash: "h12", size: 3000, mime_type: "video/mp4", type: "video",
    attributes: [{ _: "documentAttributeVideo", w: 1280, h: 720, duration: 12 }],
  };
  const highDoc = {
    _: "document", id: 13, access_hash: "h13", size: 5000, mime_type: "video/mp4", type: "video",
    video_attributes: { w: 1920, h: 1080, duration: 12 },
  };
  const qualityMessage = { media: { _: "messageMediaDocument", document: lowDoc, alt_documents: [midDoc, highDoc] } };
  assert.equal(C.getPreferredMessageDocument(qualityMessage), highDoc);
  assert.equal(C.getMessageDocument(qualityMessage), lowDoc);
  assert.equal(C.getPreferredMessageDocument({ media: { _: "messageMediaDocument", document: lowDoc, alt_document: highDoc } }), highDoc);
  assert.equal(C.getPreferredMessageDocument({ media: { _: "messageMediaDocument", document: { ...highDoc }, alt_documents: [midDoc] } }).id, 13);

  const smallDoc = { id: 20, access_hash: "a", size: 900, mime_type: "video/mp4", type: "video" };
  const bigDoc = { id: 21, access_hash: "b", size: 9000, mime_type: "video/mp4", type: "video" };
  assert.equal(C.getPreferredMessageDocument({ media: { _: "messageMediaDocument", document: smallDoc, alt_documents: [bigDoc] } }), bigDoc);
  assert.equal(C.getPreferredMessageDocument({ media: { _: "messageMediaDocument", document: smallDoc, alt_documents: [{ id: 99 }, bigDoc] } }), bigDoc);
  const pdfDoc = { id: 30, access_hash: "c", size: 10, mime_type: "application/pdf", type: "pdf" };
  assert.equal(C.getPreferredMessageDocument({ media: { _: "messageMediaDocument", document: pdfDoc, alt_documents: [highDoc] } }), pdfDoc);
  assert.equal(C.getPreferredMessageDocument({ media: { _: "messageMediaPhoto", photo: { _: "photo", id: 1 } } }), null);
  assert.deepEqual(C.getDocumentVideoSize({ attributes: [{ _: "documentAttributeVideo", w: 1080, h: 1920 }] }), { width: 1080, height: 1920 });
  assert.deepEqual(C.getDocumentVideoSize({ w: 800, h: 600 }), { width: 800, height: 600 });
  assert.deepEqual(C.getDocumentVideoSize(null), { width: 0, height: 0 });

  assert.equal(C.inferKindFromUrl("stream/" + encodeURIComponent(JSON.stringify({ mimeType: "video/mp4" })), "https://web.telegram.org/k/"), "video");
  assert.equal(C.inferKindFromUrl(C.buildStreamUrl({ mimeType: "audio/ogg" }), "https://web.telegram.org/k/"), "audio");
  assert.equal(C.inferKindFromUrl(C.buildStreamUrl({ mimeType: "image/jpeg" }), "https://web.telegram.org/k/"), "image");
  assert.equal(C.inferKindFromUrl("https://web.telegram.org/k/progressive/photo?id=1"), "image");
  assert.equal(C.inferKindFromUrl("https://example.test/foo.webm?x=1"), "video");
  assert.equal(C.inferKindFromUrl("https://example.test/foo.unknown"), "file");
  assert.equal(C.inferKindFromUrl("https://example.test/foo"), "file");

  assert.equal(C.isWholeUrl("blob:https://web.telegram.org/x"), true);
  assert.equal(C.isWholeUrl("data:image/png;base64,AA=="), true);
  assert.equal(C.isWholeUrl("https://web.telegram.org/k/stream/x"), false);

  assert.equal(C.getMediaSource({ getAttribute: () => "blob:x", src: "blob:x" }), "blob:x");
  assert.equal(C.getMediaSource({ getAttribute: () => null, currentSrc: "blob:cur", src: "blob:src" }), "blob:cur");
  assert.equal(C.getMediaSource({ getAttribute: () => null, currentSrc: "", src: "", querySelector: () => ({ src: "stream/x" }) }), "stream/x");
  assert.equal(C.getMediaSource(null), "");

  const normalized = C.normalizeSource({ url: "blob:https://web.telegram.org/123", kind: "image" });
  assert.equal(normalized.whole, true);
  assert.equal(normalized.kind, "image");
  assert.equal(C.normalizeSource({ kind: "video" }), null);
  assert.equal(C.normalizeSource(null), null);
  assert.equal(C.normalizeSource("https://x.test/stream/" + encodeURIComponent(JSON.stringify({ mimeType: "video/mp4" }))).kind, "video");
});

test("Content-Range parsing", () => {
  assert.deepEqual(C.parseContentRange("bytes 0-99/1000"), { start: 0, end: 99, total: 1000 });
  assert.deepEqual(C.parseContentRange("BYTES 0-0/1"), { start: 0, end: 0, total: 1 });
  assert.deepEqual(C.parseContentRange(" bytes 100-199/* "), { start: 100, end: 199, total: null });
  assert.equal(C.parseContentRange("bytes 5-4/10"), null);
  assert.equal(C.parseContentRange("bytes 0-10/10"), null);
  assert.equal(C.parseContentRange("bytes 0-9/9"), null);
  assert.equal(C.parseContentRange("items 0-1/2"), null);
  assert.equal(C.parseContentRange("bytes */10"), null);
  assert.equal(C.parseContentRange("bytes 0-1/-1"), null);
  assert.equal(C.parseContentRange("bytes 9007199254740992-9007199254740993/9007199254740994"), null);
  assert.equal(C.parseContentRange(""), null);
  assert.equal(C.parseContentRange(null), null);
});

test("fetchRangePart loops over capped 206 responses and validates range metadata", async () => {
  const data = bytes("0123456789ABCDEF");
  const source = {
    url: "https://web.telegram.org/k/stream/example",
    kind: "video",
    mimeType: "video/mp4",
    totalSize: data.length,
  };

  const { fetchImpl, requests } = createRangeServer(data, { cap: 6 });
  const pieces = [];
  let offset = 0;
  let total = null;
  let progressEvents = 0;
  do {
    const part = await C.fetchRangePart(source, offset, total, {
      fetchImpl,
      chunkSize: 100,
      onProgress: () => { progressEvents++; },
    });
    pieces.push(await bufferOf(part.blob));
    offset = part.nextOffset;
    assert.equal(part.totalSize, data.length);
    total = part.totalSize;
  } while (offset < total);

  assert.equal(Buffer.concat(pieces).toString(), "0123456789ABCDEF");
  assert.deepEqual(requests.map((request) => request.range), [
    "bytes=0-99",
    "bytes=6-105",
    "bytes=12-111",
  ]);
  assert.ok(progressEvents >= 6);

  // WebK coerces non-streamable media to octet-stream; a known source MIME should fill the gap.
  const octetServer = createRangeServer(data, { cap: 8, mime: "application/octet-stream" });
  const octetPart = await C.fetchRangePart(source, 0, null, { fetchImpl: octetServer.fetchImpl, chunkSize: 64 });
  assert.equal(octetPart.mime, "video/mp4");
  assert.equal(octetPart.nextOffset, 8);

  const rejectWithKey = async (promise, key) => {
    await assert.rejects(promise, (error) => {
      assert.equal(error.translationKey, key);
      return true;
    });
  };

  await rejectWithKey(C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response(data.slice(0, 5), {
      status: 206,
      headers: { "Content-Type": "video/mp4", "Content-Range": "bytes 0-4/20" },
    }),
  }), "errorRangeInconsistent");

  await rejectWithKey(C.fetchRangePart({ ...source, totalSize: undefined }, 0, null, {
    fetchImpl: async () => new Response(data.slice(0, 5), {
      status: 206,
      headers: { "Content-Type": "video/mp4", "Content-Range": "bytes 0-4/*" },
    }),
  }), "errorRangeInconsistent");

  await rejectWithKey(C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response(data.slice(0, 5), {
      status: 206,
      headers: { "Content-Type": "video/mp4" },
    }),
  }), "errorRangeMissing");

  await rejectWithKey(C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response(data.slice(0, 5), {
      status: 206,
      headers: { "Content-Type": "video/mp4", "Content-Range": `bytes 2-6/${data.length}` },
    }),
  }), "errorRangeInconsistent");

  await rejectWithKey(C.fetchRangePart(source, 3, 16, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(data.length) },
    }),
  }), "errorRangeUnsupported");

  await rejectWithKey(C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response("nope", { status: 500 }),
  }), "errorHttp");

  await rejectWithKey(C.fetchRangePart({ ...source, validateMime: true }, 0, null, {
    fetchImpl: async () => new Response(data.slice(0, 4), {
      status: 206,
      headers: {
        "Content-Type": "text/html",
        "Content-Range": `bytes 0-3/${data.length}`,
      },
    }),
  }), "errorMime");

  await rejectWithKey(C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response(data.slice(0, 5), {
      status: 206,
      headers: { "Content-Type": "video/mp4", "Content-Range": `bytes 0-5/${data.length}` },
    }),
  }), "errorIncomplete");

  await rejectWithKey(C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response(data.slice(0, 6), {
      status: 206,
      headers: { "Content-Type": "video/mp4", "Content-Range": `bytes 0-4/${data.length}` },
    }),
  }), "errorTooLarge");

  await rejectWithKey(C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response(null, {
      status: 206,
      headers: { "Content-Type": "video/mp4", "Content-Range": `bytes 0-4/${data.length}` },
    }),
  }), "errorEmpty");

  const full = await C.fetchRangePart(source, 0, null, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(data.length) },
    }),
    chunkSize: 64,
  });
  assert.equal(full.totalSize, data.length);
  assert.equal(full.nextOffset, data.length);
  assert.equal((await bufferOf(full.blob)).toString(), "0123456789ABCDEF");

  await rejectWithKey(C.fetchRangePart({ ...source, totalSize: 12 }, 0, null, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(data.length) },
    }),
  }), "errorRangeInconsistent");
});

test("fetchRangePart timeout and parent abort", async () => {
  const hangingFetch = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
  });
  const source = { url: "https://web.telegram.org/k/stream/x", kind: "video", mimeType: "video/mp4", totalSize: 10 };

  await assert.rejects(
    C.fetchRangePart(source, 0, null, { fetchImpl: hangingFetch, timeoutMs: 25 }),
    (error) => {
      assert.equal(error.translationKey, "errorTimeout");
      assert.equal(error.name, "TimeoutError");
      return true;
    }
  );

  const parent = new AbortController();
  const pending = C.fetchRangePart(source, 0, null, { fetchImpl: hangingFetch, timeoutMs: 5000, signal: parent.signal });
  setTimeout(() => parent.abort(), 10);
  await assert.rejects(pending, (error) => {
    assert.equal(error.name, "AbortError");
    return true;
  });
});

test("fetchWholePart handles blob-style responses and validates lengths", async () => {
  const data = bytes("fake-jpeg-bytes");
  const source = { url: "blob:https://web.telegram.org/photo", kind: "image", mimeType: "image/jpeg" };
  const progress = [];

  const part = await C.fetchWholePart(source, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(data.length) },
    }),
    onProgress: (received, total) => progress.push([received, total]),
  });
  assert.equal(part.mime, "image/jpeg");
  assert.equal(part.totalSize, data.length);
  assert.equal(part.received, data.length);
  assert.equal(part.nextOffset, 0);
  assert.deepEqual(await bufferOf(part.blob), Buffer.from(data));
  assert.deepEqual(progress[progress.length - 1], [data.length, data.length]);

  const octetPart = await C.fetchWholePart({ ...source, mimeType: "image/png" }, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "application/octet-stream" },
    }),
  });
  assert.equal(octetPart.mime, "image/png");
  assert.equal(octetPart.totalSize, data.length);

  const rejected = async (promise, key) => {
    await assert.rejects(promise, (error) => {
      assert.equal(error.translationKey, key);
      return true;
    });
  };

  await rejected(C.fetchWholePart(source, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(data.length + 5) },
    }),
  }), "errorIncomplete");

  await rejected(C.fetchWholePart(source, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "text/html", "Content-Length": String(data.length) },
    }),
  }), "errorMime");

  await rejected(C.fetchWholePart(source, {
    fetchImpl: async () => new Response("", { status: 200, headers: { "Content-Type": "image/jpeg" } }),
  }), "errorEmpty");

  await rejected(C.fetchWholePart(source, {
    fetchImpl: async () => new Response("missing", { status: 404 }),
  }), "errorHttp");

  await rejected(C.fetchWholePart(source, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "image/jpeg", "Content-Length": "nope" },
    }),
  }), "errorLength");

  // Streamed body with a writer goes through the same validation.
  const written = [];
  const writtenPart = await C.fetchWholePart(source, {
    fetchImpl: async () => new Response(data, {
      status: 200,
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(data.length) },
    }),
    write: async (chunk) => { written.push(Buffer.from(chunk)); },
  });
  assert.equal(writtenPart.blob, null);
  assert.equal(writtenPart.received, data.length);
  assert.deepEqual(Buffer.concat(written), Buffer.from(data));
});

test("download manager assembles capped range chunks into one saved file", async () => {
  const data = bytes("WebK capped stream payload: " + "abcdefghij".repeat(4));
  const { fetchImpl, requests } = createRangeServer(data, { cap: 11, mime: "video/mp4" });
  const saved = [];
  const events = [];
  const manager = C.createDownloadManager({
    fetchImpl,
    chunkSize: 64,
    timeoutMs: 1000,
    saveBlob: (blob, name) => saved.push({ blob, name }),
    onChange: (task, event) => events.push({
      event,
      id: task.id,
      state: task.state,
      fileName: task.fileName,
      error: task.error,
    }),
  });

  const streamUrl = "https://web.telegram.org/k/stream/" + encodeURIComponent(JSON.stringify({
    dcId: 2,
    location: { _: "inputDocumentFileLocation", id: 1, access_hash: "2", file_reference: [], thumb_size: undefined },
    size: data.length,
    mimeType: "video/mp4",
    fileName: "My Video",
  }));
  const downloadPromise = manager.download({
    url: streamUrl,
    kind: "video",
    mimeType: "video/mp4",
    totalSize: data.length,
  });
  const taskId = manager.getTasks()[0].id;
  const result = await downloadPromise;

  assert.equal(result.state, "handedOff");
  assert.equal(result.fileName, "My Video.mp4");
  assert.equal(result.received, data.length);
  assert.equal(result.total, data.length);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "My Video.mp4");
  assert.deepEqual(await bufferOf(saved[0].blob), Buffer.from(data));
  assert.equal(requests.length, Math.ceil(data.length / 11));
  assert.equal(requests[0].range, "bytes=0-63");
  assert.ok(events.some((entry) => entry.event === "created"));
  assert.ok(events.some((entry) => entry.event === "state" && entry.state === "downloading"));
  assert.ok(events.some((entry) => entry.event === "finish" && entry.state === "handedOff"));
  assert.equal(manager.getTasks().length, 1);
  assert.equal(manager.getTask(taskId).state, "handedOff");
});

test("download manager writes to a picker handle synchronously and skips picker for images", async () => {
  const data = bytes("picker write payload with multiple parts");
  const { fetchImpl } = createRangeServer(data, { cap: 9, mime: "video/mp4" });
  const writes = [];
  const saved = [];
  let closed = false;
  let aborted = false;
  let pickerOptions = null;
  let sync = true;
  let calledDuringDownload = false;
  const handle = {
    async createWritable() {
      return {
        async write(chunk) { writes.push(Buffer.from(chunk)); },
        async close() { closed = true; },
        async abort() { aborted = true; },
      };
    },
  };
  const manager = C.createDownloadManager({
    fetchImpl,
    chunkSize: 80,
    saveBlob: (blob, name) => saved.push({ blob, name }),
    getPicker() {
      return (options) => {
        pickerOptions = options;
        if (sync) calledDuringDownload = true;
        return Promise.resolve(handle);
      };
    },
  });

  const promise = manager.download({
    url: "https://example.test/picker.mp4",
    kind: "video",
    mimeType: "video/mp4",
    totalSize: data.length,
    fileName: "picker.mp4",
  });
  assert.equal(calledDuringDownload, true);
  sync = false;
  const result = await promise;
  assert.equal(result.state, "completed");
  assert.equal(result.fileName, "picker.mp4");
  assert.equal(pickerOptions.suggestedName, "picker.mp4");
  assert.equal(closed, true);
  assert.equal(aborted, false);
  assert.deepEqual(Buffer.concat(writes), Buffer.from(data));
  assert.equal(saved.length, 0);

  let imagePickerCalls = 0;
  const imageData = bytes("image-bytes");
  const imageManager = C.createDownloadManager({
    fetchImpl: async () => new Response(imageData, {
      status: 200,
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(imageData.length) },
    }),
    saveBlob: (blob, name) => saved.push({ blob, name }),
    getPicker() {
      imagePickerCalls++;
      return () => { throw new Error("picker must not be used for images"); };
    },
  });
  const imageResult = await imageManager.download({
    url: "blob:https://web.telegram.org/image",
    kind: "image",
    mimeType: "image/jpeg",
    fileName: "photo-1.jpg",
    whole: true,
  });
  assert.equal(imageResult.state, "handedOff");
  assert.equal(imageResult.fileName, "photo-1.jpg");
  assert.equal(imageResult.received, imageData.length);
  assert.equal(imagePickerCalls, 0);
  assert.equal(saved.length, 1);
  assert.deepEqual(await bufferOf(saved[0].blob), Buffer.from(imageData));

  const abortManager = C.createDownloadManager({
    fetchImpl: async () => { throw new Error("must not fetch when picker is cancelled"); },
    saveBlob: () => { throw new Error("must not save when picker is cancelled"); },
    getPicker() {
      return () => {
        const error = new Error("user cancelled");
        error.name = "AbortError";
        throw error;
      };
    },
  });
  const abortResult = await abortManager.download({
    url: "https://example.test/cancel.mp4",
    kind: "video",
    mimeType: "video/mp4",
    fileName: "cancel.mp4",
  });
  assert.equal(abortResult.state, "cancelled");
});

test("download manager cancels an active task, then retries it as a fresh task", async () => {
  const data = bytes("retry works");
  let calls = 0;
  const requests = [];
  const fetchImpl = (url, init) => {
    calls++;
    requests.push(init.headers?.Range);
    if (calls === 1) {
      return new Promise((resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
      });
    }
    return Promise.resolve(new Response(data, {
      status: 206,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(data.length),
        "Content-Range": `bytes 0-${data.length - 1}/${data.length}`,
      },
    }));
  };
  const saved = [];
  const events = [];
  const manager = C.createDownloadManager({
    fetchImpl,
    chunkSize: 32,
    timeoutMs: 5000,
    saveBlob: (blob, name) => saved.push({ blob, name }),
    onChange: (task, event) => events.push({ event, id: task.id, state: task.state, fileName: task.fileName }),
  });

  const firstPromise = manager.download({
    url: "https://example.test/retry.mp4",
    kind: "video",
    mimeType: "video/mp4",
    totalSize: data.length,
    fileName: "retry.mp4",
  });
  const firstTask = manager.getTasks()[0];
  assert.equal(firstTask.state, "downloading");
  assert.equal(manager.cancel(firstTask.id), true);
  const firstResult = await firstPromise;
  assert.equal(firstResult.state, "cancelled");
  assert.equal(manager.cancel(firstTask.id), false);
  assert.equal(saved.length, 0);

  const retryPromise = manager.retry(firstTask.id);
  assert.ok(retryPromise instanceof Promise);
  assert.equal(manager.getTasks().length, 1);
  const retryTask = manager.getTasks()[0];
  assert.notEqual(retryTask.id, firstTask.id);
  const retryResult = await retryPromise;
  assert.equal(retryResult.state, "handedOff");
  assert.equal(retryResult.fileName, "retry.mp4");
  assert.equal(saved.length, 1);
  assert.deepEqual(await bufferOf(saved[0].blob), Buffer.from(data));
  assert.equal(calls, 2);
  assert.equal(requests[0], "bytes=0-31");
  assert.equal(requests[1], "bytes=0-31");
  assert.ok(events.some((entry) => entry.event === "dismiss" && entry.id === firstTask.id));
  assert.equal(manager.retry("missing"), null);
});

test("download manager focuses duplicate active downloads and evicts first finished history entry", async () => {
  let releaseGate;
  const gate = new Promise((resolve) => { releaseGate = resolve; });
  let sharedFetchCalls = 0;
  const sharedData = bytes("shared");
  const events = [];
  const tracked = C.createDownloadManager({
    fetchImpl: async () => {
      sharedFetchCalls++;
      await gate;
      return new Response(sharedData, {
        status: 200,
        headers: { "Content-Type": "video/mp4", "Content-Length": String(sharedData.length) },
      });
    },
    saveBlob: () => {},
    onChange: (task, event) => events.push({ event, id: task.id }),
  });
  const duplicateSource = {
    url: "https://example.test/shared.mp4",
    kind: "video",
    mimeType: "video/mp4",
    totalSize: sharedData.length,
    fileName: "shared.mp4",
  };
  const p1 = tracked.download(duplicateSource);
  const p2 = tracked.download(duplicateSource);
  assert.strictEqual(p1, p2);
  assert.ok(events.some((entry) => entry.event === "focus"));
  releaseGate();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.state, "handedOff");
  assert.strictEqual(r1, r2);
  assert.equal(sharedFetchCalls, 1);
  assert.equal(tracked.getTasks().length, 1);

  // maxHistory eviction: task 1 stays active while finished task 2 (first finished in insertion order)
  // is evicted before finished task 3.
  const data = bytes("history");
  const fetchedUrls = [];
  let slowAbort = null;
  const historyManager = C.createDownloadManager({
    maxHistory: 3,
    maxConcurrent: 3,
    timeoutMs: 5000,
    saveBlob: () => {},
    onChange: (task, event) => {
      if (event === "dismiss") events.push({ event, id: task.id });
    },
    fetchImpl: (url, init) => {
      fetchedUrls.push(String(url));
      if (String(url).includes("slow")) {
        return new Promise((resolve, reject) => {
          slowAbort = () => reject(init.signal.reason);
          init.signal.addEventListener("abort", slowAbort, { once: true });
        });
      }
      return Promise.resolve(new Response(data, {
        status: 200,
        headers: { "Content-Type": "video/mp4", "Content-Length": String(data.length) },
      }));
    },
  });
  const makeSource = (name) => ({
    url: `https://example.test/${name}.mp4`,
    kind: "video",
    mimeType: "video/mp4",
    totalSize: data.length,
    fileName: `${name}.mp4`,
  });
  const slowPromise = historyManager.download(makeSource("slow"));
  const slowId = historyManager.getTasks()[0].id;
  const fast2 = await historyManager.download(makeSource("two"));
  const fast2Id = historyManager.getTasks()[1].id;
  const fast3 = await historyManager.download(makeSource("three"));
  const fast3Id = historyManager.getTasks()[2].id;
  assert.equal(fast2.state, "handedOff");
  assert.equal(fast3.state, "handedOff");
  assert.equal(historyManager.getTasks().length, 3);

  const fast4 = await historyManager.download(makeSource("four"));
  assert.equal(fast4.state, "handedOff");
  assert.deepEqual(historyManager.getTasks().map((task) => task.id), [slowId, fast3Id, historyManager.getTasks()[2].id]);
  assert.notEqual(historyManager.getTasks()[2].id, fast2Id);
  assert.equal(historyManager.getTask(fast2Id), null);
  assert.ok(events.some((entry) => entry.event === "dismiss" && entry.id === fast2Id));
  assert.equal(events.some((entry) => entry.event === "dismiss" && entry.id === slowId), false);
  assert.equal(fetchedUrls.filter((url) => url.includes("slow")).length, 1);

  historyManager.cancel(slowId);
  const slowResult = await slowPromise;
  assert.equal(slowResult.state, "cancelled");
});

test("download manager respects maxConcurrent and skips cancelled queued tasks", async () => {
  const data = bytes("queued");
  let slowReject = null;
  const fetched = [];
  const saved = [];
  const manager = C.createDownloadManager({
    maxConcurrent: 1,
    timeoutMs: 5000,
    saveBlob: (blob, name) => saved.push(name),
    fetchImpl: (url, init) => {
      fetched.push(String(url));
      if (String(url).includes("slow")) {
        return new Promise((resolve, reject) => {
          slowReject = () => reject(init.signal.reason);
          init.signal.addEventListener("abort", slowReject, { once: true });
        });
      }
      return Promise.resolve(new Response(data, {
        status: 200,
        headers: { "Content-Type": "video/mp4", "Content-Length": String(data.length) },
      }));
    },
  });
  const slow = manager.download({ url: "https://example.test/slow.mp4", kind: "video", mimeType: "video/mp4", fileName: "slow.mp4" });
  const queued = manager.download({ url: "https://example.test/queued.mp4", kind: "video", mimeType: "video/mp4", fileName: "queued.mp4" });
  const later = manager.download({ url: "https://example.test/later.mp4", kind: "video", mimeType: "video/mp4", fileName: "later.mp4" });
  const tasks = manager.getTasks();
  assert.equal(tasks[0].state, "downloading");
  assert.equal(tasks[1].state, "queued");
  assert.equal(tasks[2].state, "queued");
  assert.equal(manager.cancel(tasks[1].id), true);
  const queuedResult = await queued;
  assert.equal(queuedResult.state, "cancelled");

  manager.cancel(tasks[0].id);
  const slowResult = await slow;
  assert.equal(slowResult.state, "cancelled");
  const laterResult = await later;
  assert.equal(laterResult.state, "handedOff");
  assert.deepEqual(fetched, ["https://example.test/slow.mp4", "https://example.test/later.mp4"]);
  assert.deepEqual(saved, ["later.mp4"]);
});

test("download manager reports failures with localized errors", async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const manager = C.createDownloadManager({
      fetchImpl: async () => new Response("denied", { status: 403 }),
      saveBlob: () => {},
    });
    const result = await manager.download({
      url: "https://example.test/blocked.mp4",
      kind: "video",
      mimeType: "video/mp4",
      fileName: "blocked.mp4",
    });
    assert.equal(result.state, "failed");
    assert.equal(result.error.translationKey, "errorHttp");
    assert.equal(result.error.params.status, 403);
    assert.match(C.formatDownloadError(result.error, "ar"), /403/);
    const task = manager.getTasks()[0];
    assert.equal(task.state, "failed");
    assert.equal(task.error, result.error);
  } finally {
    console.error = originalError;
  }
});

test("build emits zero-permission Chromium and Firefox 128+ packages with popup and bridge", () => {
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "build.mjs")], { cwd: ROOT, stdio: "pipe" });
  const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
  const chromium = readJson("dist/manifest.json");
  const firefox = readJson("dist-firefox/manifest.json");

  assert.equal(chromium.version, "1.0.2");
  assert.equal(firefox.version, "1.0.2");
  assert.equal(chromium.permissions, undefined);
  assert.equal(chromium.host_permissions, undefined);
  assert.equal(firefox.permissions, undefined);
  assert.equal(firefox.host_permissions, undefined);
  assert.equal(chromium.action.default_popup, "popup/popup.html");
  assert.equal(firefox.action.default_popup, "popup/popup.html");
  assert.ok(chromium.minimum_chrome_version);
  assert.equal(firefox.minimum_chrome_version, undefined);
  assert.equal(firefox.browser_specific_settings.gecko.id, "telegram-media-saver@aether-dz.cv");
  assert.equal(firefox.browser_specific_settings.gecko.strict_min_version, "128.0");

  for (const [label, manifest] of [["chromium", chromium], ["firefox", firefox]]) {
    const bridge = manifest.content_scripts.find((script) => (script.js || []).includes("src/bridge.js"));
    assert.ok(bridge, `${label} ships src/bridge.js`);
    assert.equal(bridge.world, undefined, `${label} bridge runs in the ISOLATED world`);
    const main = manifest.content_scripts.find((script) => script.world === "MAIN");
    assert.ok(main, `${label} has a MAIN-world content script`);
    assert.deepEqual(main.js, ["src/core.js", "src/content.js"]);
    assert.equal(main.run_at, "document_start");
    for (const file of [
      "manifest.json",
      "src/core.js",
      "src/content.js",
      "src/bridge.js",
      "popup/popup.html",
      "popup/popup.css",
      "popup/popup.js",
      "popup/fonts/ibm-plex-sans-arabic-400-arabic.woff2",
      "popup/fonts/space-grotesk-latin.woff2",
      "icons/icon16.png",
      "icons/icon128.png",
      "LICENSE",
    ]) {
      assert.ok(fs.existsSync(path.join(ROOT, `dist/${file}`)), `dist/${file}`);
      assert.ok(fs.existsSync(path.join(ROOT, `dist-firefox/${file}`)), `dist-firefox/${file}`);
    }
  }

  const popupCss = fs.readFileSync(path.join(ROOT, "popup/popup.css"), "utf8").toLowerCase();
  for (const stale of ["#fadcfe", "#c7f3f6", "#fefdf9", "#a4c6e9", "#838bcc", "#b8aee3"]) {
    assert.ok(!popupCss.includes(stale), `popup must drop stale pastel colour ${stale}`);
  }
  assert.ok(popupCss.includes("#050b1a"), "popup navy background token");
  assert.ok(popupCss.includes("#2f9bff"), "popup electric blue token");
  assert.ok(popupCss.includes("#ffb13d"), "popup warm orange token");
  assert.ok(!/backdrop-filter/i.test(popupCss), "popup has no backdrop-filter");
  assert.ok(!/filter\s*:\s*blur\(/i.test(popupCss), "popup has no blur filter");
  const popupHtml = fs.readFileSync(path.join(ROOT, "popup/popup.html"), "utf8");
  assert.ok(popupHtml.includes("v1.0.2"), "popup fallback version label");
});
