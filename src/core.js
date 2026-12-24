/*
 * Telegram Media Saver - core helpers and download engine.
 * Runs in the page's MAIN world (Telegram Web) and is also require-able from Node for tests.
 *
 * Download engine and filename rules are adapted from Neet-Nestor/Telegram-Media-Downloader
 * (GPL-3.0-or-later). See LICENSE and README.md.
 */
(function initCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TMS_CORE = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildCore() {
  "use strict";

  const VERSION = "1.0.2";
  const DEFAULT_SETTINGS = Object.freeze({
    inlineButtons: true,
    viewerButtons: true,
    documentButtons: true,
    language: "auto",
  });
  const SETTINGS_STORAGE_KEY = "tms-settings-v1";
  const LEGACY_LANGUAGE_KEY = "tel-media-downloader-language";
  const UI_LANGUAGES = Object.freeze({ en: "English", ar: "العربية" });

  const UI_MESSAGES = {
    en: {
      downloads: "Downloads",
      downloadsCount: "Downloads ({count})",
      mediaDownloads: "Media downloads",
      download: "Download",
      downloadInline: "Download media",
      downloadFile: "Download file",
      downloadCurrent: "Download current media",
      settings: "Settings",
      language: "Interface language",
      automatic: "Automatic (browser language)",
      hide: "Hide",
      show: "Show",
      dismiss: "Dismiss download",
      progress: "Download progress",
      cancel: "Cancel",
      retry: "Retry",
      preparing: "Preparing",
      queued: "Queued",
      downloading: "Downloading",
      saving: "Saving",
      completed: "Completed",
      handedOff: "Sent to browser",
      failed: "Failed",
      cancelled: "Cancelled",
      rate: "{speed}/s",
      remaining: "{time} left",
      video: "video",
      audio: "audio",
      image: "image",
      file: "file",
      unknownType: "an unknown file type",
      errorHttp: "Download request failed (HTTP {status})",
      errorMime: "Expected {kind}, received {mime}",
      errorRangeMissing: "Missing or invalid Content-Range",
      errorRangeInconsistent: "Inconsistent media range; download stopped to avoid a corrupt file",
      errorRangeUnsupported: "Server stopped supporting partial downloads",
      errorLength: "Invalid Content-Length",
      errorEmpty: "Empty media response",
      errorTooLarge: "Media response exceeds the expected size",
      errorIncomplete: "Incomplete media response; received byte count does not match",
      errorTimeout: "No data received for 30 seconds. Please retry.",
      errorNoSource: "No downloadable source was found for this media",
      errorUnexpected: "Download failed: {message}",
    },
    ar: {
      downloads: "التنزيلات",
      downloadsCount: "التنزيلات ({count})",
      mediaDownloads: "تنزيلات الوسائط",
      download: "تنزيل",
      downloadInline: "تنزيل الوسائط",
      downloadFile: "تنزيل الملف",
      downloadCurrent: "تنزيل الوسائط الحالية",
      settings: "الإعدادات",
      language: "لغة الواجهة",
      automatic: "تلقائي (لغة المتصفح)",
      hide: "إخفاء",
      show: "إظهار",
      dismiss: "إزالة بطاقة التنزيل",
      progress: "تقدم التنزيل",
      cancel: "إلغاء",
      retry: "إعادة المحاولة",
      preparing: "جارٍ التحضير",
      queued: "في الانتظار",
      downloading: "جارٍ التنزيل",
      saving: "جارٍ الحفظ",
      completed: "اكتمل",
      handedOff: "أُرسل إلى المتصفح",
      failed: "فشل",
      cancelled: "أُلغي",
      rate: "{speed}/ث",
      remaining: "متبقٍ {time}",
      video: "فيديو",
      audio: "صوت",
      image: "صورة",
      file: "ملف",
      unknownType: "نوع ملف غير معروف",
      errorHttp: "فشل طلب التنزيل (HTTP {status})",
      errorMime: "كان المتوقع {kind}، لكن المستلم {mime}",
      errorRangeMissing: "ترويسة Content-Range مفقودة أو غير صالحة",
      errorRangeInconsistent: "نطاق البيانات غير متسق؛ أُوقف التنزيل لتجنب ملف تالف",
      errorRangeUnsupported: "توقف الخادم عن دعم التنزيل الجزئي",
      errorLength: "قيمة Content-Length غير صالحة",
      errorEmpty: "استجابة الوسائط فارغة",
      errorTooLarge: "استجابة الوسائط أكبر من الحجم المتوقع",
      errorIncomplete: "استجابة الوسائط غير مكتملة؛ عدد البايتات المستلمة لا يطابق المتوقع",
      errorTimeout: "لم تُستلم بيانات لمدة 30 ثانية. أعد المحاولة.",
      errorNoSource: "لم يُعثر على مصدر قابل للتنزيل لهذه الوسائط",
      errorUnexpected: "فشل التنزيل: {message}",
    },
  };

  const matchLanguage = (tag) => {
    const parts = String(tag || "").toLowerCase().replace(/_/g, "-").split("-");
    if (parts[0] === "ar") return "ar";
    if (parts[0] === "en") return "en";
    return null;
  };

  const normalizeLanguagePreference = (value) =>
    value === "auto" || Object.prototype.hasOwnProperty.call(UI_LANGUAGES, value) ? value : "auto";

  const resolveLanguage = (preference, browserLanguages) => {
    const pref = normalizeLanguagePreference(preference);
    if (pref !== "auto") return pref;
    const list = Array.isArray(browserLanguages) ? browserLanguages : [browserLanguages];
    for (const tag of list) {
      const matched = matchLanguage(tag);
      if (matched) return matched;
    }
    return "en";
  };

  const translate = (language, key, params = {}) => {
    const table = UI_MESSAGES[language] || UI_MESSAGES.en;
    const template = table[key] ?? UI_MESSAGES.en[key] ?? key;
    return String(template).replace(/\{(\w+)\}/g, (placeholder, name) =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : placeholder
    );
  };

  const downloadError = (key, params = {}, name = "Error") => {
    const diagnostic = { ...params };
    if (key === "errorMime") {
      diagnostic.kind = translate("en", params.kind);
      if (!diagnostic.mime) diagnostic.mime = translate("en", "unknownType");
    }
    return Object.assign(new Error(translate("en", key, diagnostic)), {
      name,
      translationKey: key,
      params,
    });
  };

  const formatDownloadError = (error, language) => {
    if (!error) return "";
    const lang = UI_LANGUAGES[language] ? language : "en";
    if (!error.translationKey) {
      return translate(lang, "errorUnexpected", { message: error.message || String(error) });
    }
    const params = { ...(error.params || {}) };
    if (error.translationKey === "errorMime") {
      params.kind = translate(lang, params.kind);
      if (!params.mime) params.mime = translate(lang, "unknownType");
    }
    return translate(lang, error.translationKey, params);
  };

  const sanitizeSettings = (raw) => {
    const input = raw && typeof raw === "object" ? raw : {};
    return {
      inlineButtons: input.inlineButtons !== false,
      viewerButtons: input.viewerButtons !== false,
      documentButtons: input.documentButtons !== false,
      language: normalizeLanguagePreference(input.language),
    };
  };

  const hashString = (value) => {
    const s = String(value ?? "");
    let h = 0;
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  const parseUrl = (url, base) => {
    try {
      const fallbackBase = base || (typeof location !== "undefined" && location.href) || "https://web.telegram.org/";
      return new URL(url, fallbackBase);
    } catch {
      return null;
    }
  };

  const getMediaMetadata = (url, base) => {
    const parsed = parseUrl(url, base);
    if (!parsed) return {};
    try {
      // stream/<JSON> URLs: last path segment is encodeURIComponent(JSON.stringify(DownloadOptions)).
      if (parsed.pathname.includes("/stream/") || parsed.pathname.startsWith("/stream/")) {
        const parts = parsed.pathname.split("/").filter(Boolean);
        const decoded = decodeURIComponent(parts[parts.length - 1] || "");
        if (decoded.startsWith("{")) {
          const data = JSON.parse(decoded);
          return data && typeof data === "object" ? data : {};
        }
      }
    } catch {
      // Not metadata.
    }
    return {};
  };

  const toByteArray = (value) => {
    if (value == null) return [];
    if (Array.isArray(value)) return value.map(Number);
    if (ArrayBuffer.isView(value)) {
      return Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    }
    if (value && typeof value === "object" && Array.isArray(value.data)) return value.data.map(Number);
    return value;
  };

  const buildStreamUrl = (options) => "stream/" + encodeURIComponent(JSON.stringify(options));

  const buildWebKDocumentDownloadOptions = (doc) => {
    if (!doc || doc.id == null || doc.access_hash == null) return null;
    const options = {
      dcId: doc.dc_id,
      location: {
        _: "inputDocumentFileLocation",
        id: doc.id,
        access_hash: doc.access_hash,
        file_reference: toByteArray(doc.file_reference),
        thumb_size: undefined,
      },
      mimeType: doc.mime_type || "application/octet-stream",
    };
    if (typeof doc.size === "number" && Number.isFinite(doc.size) && doc.size > 0) {
      options.size = doc.size;
    }
    if (doc.file_name) options.fileName = doc.file_name;
    return options;
  };

  const pickLargestPhotoSize = (photo) => {
    const sizes = Array.isArray(photo?.sizes) ? photo.sizes : [];
    let best = null;
    for (const entry of sizes) {
      if (!entry || typeof entry !== "object" || !entry.type) continue;
      let size;
      if (entry._ === "photoSize") size = entry.size;
      else if (entry._ === "photoSizeProgressive" && Array.isArray(entry.sizes) && entry.sizes.length) {
        size = entry.sizes[entry.sizes.length - 1];
      } else continue;
      if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) continue;
      const area = (Number(entry.w) || 0) * (Number(entry.h) || 0);
      if (!best || area > best.area || (area === best.area && size > best.size)) {
        best = { type: entry.type, size, area };
      }
    }
    return best;
  };

  const buildWebKPhotoDownloadOptions = (photo) => {
    if (!photo || photo.id == null || photo.access_hash == null) return null;
    const best = pickLargestPhotoSize(photo);
    if (!best) return null;
    return {
      dcId: photo.dc_id,
      location: {
        _: "inputPhotoFileLocation",
        id: photo.id,
        access_hash: photo.access_hash,
        file_reference: toByteArray(photo.file_reference),
        thumb_size: best.type,
      },
      size: best.size,
      mimeType: "image/jpeg",
    };
  };

  const getMessageDocument = (message) => {
    const media = message && message.media;
    if (!media || typeof media !== "object") return null;
    if (media._ === "messageMediaDocument" && media.document) return media.document;
    if (media._ === "messageMediaWebPage" && media.webpage && media.webpage.document) {
      return media.webpage.document;
    }
    if (media.document && media.document.id != null) return media.document;
    return null;
  };

  // Reads width/height from the document shapes Telegram Web K exposes:
  // raw TL attributes (documentAttributeVideo), a pre-parsed video_attributes object,
  // or flattened w/h fields used by simplified wrappers.
  const getDocumentVideoSize = (doc) => {
    if (!doc || typeof doc !== "object") return { width: 0, height: 0 };
    const sources = [];
    if (doc.video_attributes && typeof doc.video_attributes === "object") sources.push(doc.video_attributes);
    if (Array.isArray(doc.attributes)) {
      for (const attribute of doc.attributes) {
        if (!attribute || typeof attribute !== "object") continue;
        if (attribute._ === "documentAttributeVideo" || attribute.type === "video") sources.push(attribute);
      }
    }
    if (doc.w != null || doc.h != null || doc.width != null || doc.height != null) sources.push(doc);
    for (const source of sources) {
      const width = Number(source.w != null ? source.w : source.width) || 0;
      const height = Number(source.h != null ? source.h : source.height) || 0;
      if (width > 0 && height > 0) return { width, height };
      if (width > 0 || height > 0) return { width, height };
    }
    return { width: 0, height: 0 };
  };

  const isUsableDocument = (doc) =>
    Boolean(doc && typeof doc === "object" && doc.id != null && doc.access_hash != null);

  // Alternative qualities (messageMediaDocument.alt_documents / legacy alt_document) are
  // ordered by the client/server default, not guaranteed best-first. Pick the highest
  // resolution variant (then the largest file) so video downloads are the full-quality
  // version that best fits the viewer's screen instead of whichever preview was selected.
  const pickBestVideoDocument = (documents) => {
    const list = (Array.isArray(documents) ? documents : [documents]).filter(isUsableDocument);
    let best = null;
    let bestArea = -1;
    let bestSize = -1;
    for (const doc of list) {
      const { width, height } = getDocumentVideoSize(doc);
      const area = width * height;
      const size = Number.isFinite(Number(doc.size)) ? Number(doc.size) : 0;
      const better = area > bestArea ||
        (area === bestArea && size > bestSize) ||
        (area === bestArea && size === bestSize && best == null);
      if (better) {
        best = doc;
        bestArea = area;
        bestSize = size;
      }
    }
    return best || list[0] || null;
  };

  const getPreferredMessageDocument = (message) => {
    const primary = getMessageDocument(message);
    if (!primary) return null;
    const media = message && message.media;
    if (!media || getDocumentKind(primary) !== "video") return primary;
    const alternates = [];
    if (Array.isArray(media.alt_documents)) alternates.push(...media.alt_documents);
    if (media.alt_document && typeof media.alt_document === "object") alternates.push(media.alt_document);
    if (!alternates.length) return primary;
    return pickBestVideoDocument([primary, ...alternates]) || primary;
  };

  const getMessagePhoto = (message) => {
    const media = message && message.media;
    if (!media || typeof media !== "object") return null;
    if (media._ === "messageMediaPhoto" && media.photo && media.photo._ === "photo") return media.photo;
    if (media._ === "messageMediaWebPage" && media.webpage && media.webpage.photo &&
        media.webpage.photo._ === "photo") {
      return media.webpage.photo;
    }
    return null;
  };

  const getDocumentKind = (doc) => {
    if (!doc) return "file";
    const type = String(doc.type || "").toLowerCase();
    const mime = String(doc.mime_type || "").toLowerCase();
    if (type === "gif") return mime.startsWith("image/") ? "image" : "video";
    if (type === "video" || type === "round") return "video";
    if (type === "voice" || type === "audio") return "audio";
    if (type === "photo" || type === "sticker") return "image";
    if (mime.startsWith("video/")) return "video";
    if (mime.startsWith("audio/")) return "audio";
    if (mime.startsWith("image/") && type !== "pdf") return "image";
    return "file";
  };

  const KIND_FROM_EXT = {
    mp4: "video", m4v: "video", webm: "video", mov: "video", mkv: "video", avi: "video",
    mp3: "audio", ogg: "audio", oga: "audio", opus: "audio", m4a: "audio", wav: "audio", aac: "audio", flac: "audio",
    jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image", avif: "image", bmp: "image", heic: "image",
  };

  const inferKindFromUrl = (url, base) => {
    const meta = getMediaMetadata(url, base);
    const metaMime = String(meta.mimeType || meta.mime_type || "").toLowerCase();
    if (metaMime.startsWith("video/")) return "video";
    if (metaMime.startsWith("audio/")) return "audio";
    if (metaMime.startsWith("image/")) return "image";
    const parsed = parseUrl(url, base);
    if (!parsed) return "file";
    if (/\/progressive\/photo/i.test(parsed.pathname)) return "image";
    const basename = decodeURIComponent(parsed.pathname.split("/").pop() || "");
    const ext = basename.includes(".") ? basename.split(".").pop().toLowerCase() : "";
    return KIND_FROM_EXT[ext] || "file";
  };

  const EXTENSIONS_BY_MIME = {
    "video/mp4": ["mp4", "m4v"],
    "video/webm": ["webm"],
    "video/quicktime": ["mov"],
    "video/x-matroska": ["mkv"],
    "video/x-msvideo": ["avi"],
    "audio/ogg": ["ogg", "oga", "opus"],
    "audio/opus": ["opus", "ogg"],
    "audio/mpeg": ["mp3"],
    "audio/mp4": ["m4a", "mp4"],
    "audio/webm": ["webm"],
    "audio/aac": ["aac"],
    "audio/wav": ["wav"],
    "audio/x-wav": ["wav"],
    "audio/flac": ["flac"],
    "image/jpeg": ["jpg", "jpeg"],
    "image/png": ["png"],
    "image/webp": ["webp"],
    "image/gif": ["gif"],
    "image/avif": ["avif"],
    "image/heic": ["heic"],
    "image/bmp": ["bmp"],
    "image/svg+xml": ["svg"],
    "application/pdf": ["pdf"],
    "application/zip": ["zip"],
    "application/x-zip-compressed": ["zip"],
    "application/x-rar-compressed": ["rar"],
    "application/vnd.rar": ["rar"],
    "application/x-7z-compressed": ["7z"],
    "application/x-tar": ["tar"],
    "application/gzip": ["gz"],
    "text/plain": ["txt"],
    "text/csv": ["csv"],
    "text/html": ["html", "htm"],
    "application/json": ["json"],
    "application/epub+zip": ["epub"],
    "application/msword": ["doc"],
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
    "application/vnd.ms-excel": ["xls"],
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
    "application/vnd.ms-powerpoint": ["ppt"],
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
    "application/vnd.android.package-archive": ["apk"],
    "application/x-apk": ["apk"],
  };

  const sanitizeFileName = (name) => {
    let value = String(name ?? "")
      .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "")
      .replace(/[. ]+$/, "");
    if (!value) value = "download";
    if (value.length > 180) {
      const dot = value.lastIndexOf(".");
      if (dot > 20 && value.length - dot <= 12) {
        value = value.slice(0, 180 - (value.length - dot)) + value.slice(dot);
      } else {
        value = value.slice(0, 180);
      }
    }
    return value;
  };

  const getDownloadFileName = (url, mime, kind, preferredName, base) => {
    const meta = getMediaMetadata(url, base);
    const mimeClean = String(mime || meta.mimeType || meta.mime_type || "").split(";")[0].trim().toLowerCase();
    let name = preferredName || meta.fileName || meta.file_name || "";
    if (typeof name !== "string") name = "";
    if (!name) {
      const parsed = parseUrl(url, base);
      if (parsed && parsed.protocol !== "blob:" && parsed.protocol !== "data:") {
        let basename = "";
        try {
          basename = decodeURIComponent(parsed.pathname.split("/").pop() || "");
        } catch {
          basename = "";
        }
        if (basename && !basename.startsWith("{") && /\.[a-z0-9]{2,5}$/i.test(basename) &&
            !/^(stream|progressive|document|photo|video)$/i.test(basename)) {
          name = basename;
        }
      }
    }
    if (!name) name = hashString(url);
    name = sanitizeFileName(name);

    const opaque = mimeClean === "" || mimeClean === "application/octet-stream";
    const known = !opaque && Object.prototype.hasOwnProperty.call(EXTENSIONS_BY_MIME, mimeClean);
    const dot = name.lastIndexOf(".");
    const hasExplicitExtension = dot > 0 && dot < name.length - 1;
    if (opaque) {
      // Empty/octet-stream MIME carries no type information: trust an explicit extension,
      // otherwise use the media kind's default extension.
      if (hasExplicitExtension) return name;
      const fallback = kind === "video" ? "mp4" : kind === "audio" ? "ogg" : kind === "image" ? "jpg" : "bin";
      return name + "." + fallback;
    }
    if (!known) {
      // Unknown concrete MIME: keep an explicit extension if the source provided one, otherwise use .bin.
      return hasExplicitExtension ? name : name + ".bin";
    }
    const allowed = EXTENSIONS_BY_MIME[mimeClean];
    if (hasExplicitExtension && allowed.includes(name.slice(dot + 1).toLowerCase())) return name;
    return (hasExplicitExtension ? name.slice(0, dot) : name) + "." + allowed[0];
  };

  const parseContentRange = (header) => {
    const match = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(String(header || "").trim());
    if (!match) return null;
    const start = Number(match[1]);
    const end = Number(match[2]);
    const total = match[3] === "*" ? null : Number(match[3]);
    if (![start, end].every(Number.isSafeInteger) || end < start) return null;
    if (total !== null && (!Number.isSafeInteger(total) || total <= end)) return null;
    return { start, end, total };
  };

  const getMediaSource = (media) => {
    if (!media) return "";
    const attr = typeof media.getAttribute === "function" ? media.getAttribute("src") : "";
    return attr ? media.src : (media.currentSrc || media.src || media.querySelector?.("source")?.src || "");
  };

  const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024;
  const DEFAULT_TIMEOUT_MS = 30000;
  const DEFAULT_MAX_CONCURRENT = 2;
  const DEFAULT_MAX_HISTORY = 20;

  const isWholeUrl = (url) => /^(blob:|data:)/i.test(String(url || ""));

  const getDefaultFetch = () => {
    if (typeof fetch !== "function") throw new Error("fetch is not available");
    return fetch.bind(typeof globalThis !== "undefined" ? globalThis : undefined);
  };
  const getDefaultNow = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

  const probeResponseMime = (headers, sourceMime, fallback) => {
    const headerMime = String(headers?.get?.("Content-Type") || "").split(";")[0].trim().toLowerCase();
    const sourceClean = String(sourceMime || "").split(";")[0].trim().toLowerCase();
    const candidate = headerMime && headerMime !== "application/octet-stream" ? headerMime :
      (sourceClean && sourceClean !== "application/octet-stream" ? sourceClean : (headerMime || fallback || "application/octet-stream"));
    return candidate || "application/octet-stream";
  };

  // Reads one HTTP Range part. Adapted from the original Telegram Media Downloader transfer loop,
  // with relaxed MIME handling for Telegram WebK's opaque octet-stream document stream.
  const fetchRangePart = async (source, offset, total, options = {}) => {
    const fetchImpl = options.fetchImpl || getDefaultFetch();
    const chunkSize = options.chunkSize || DEFAULT_CHUNK_SIZE;
    const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    const kind = source.kind || "file";
    const controller = new AbortController();
    const onParentAbort = () => controller.abort(options.signal.reason);
    let timer = null;
    let reader = null;
    const resetTimeout = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(downloadError("errorTimeout", {}, "TimeoutError")), timeoutMs);
    };
    const checkAborted = () => {
      if (controller.signal.aborted) throw controller.signal.reason || new DOMException("Aborted", "AbortError");
    };
    if (options.signal?.aborted) onParentAbort();
    else options.signal?.addEventListener("abort", onParentAbort, { once: true });
    resetTimeout();
    try {
      checkAborted();
      const res = await fetchImpl(source.url, {
        method: "GET",
        headers: { Range: `bytes=${offset}-${offset + chunkSize - 1}` },
        signal: controller.signal,
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.status !== 200 && res.status !== 206) {
        throw downloadError("errorHttp", { status: res.status });
      }
      const mime = probeResponseMime(res.headers, source.mimeType, "application/octet-stream");
      if (source.validateMime !== false && ["video", "audio", "image"].includes(kind) &&
          !mime.startsWith(kind + "/") && mime !== "application/octet-stream") {
        throw downloadError("errorMime", { kind, mime });
      }

      let expectedSize;
      let totalSize;
      if (res.status === 206) {
        const cr = parseContentRange(res.headers.get("Content-Range"));
        if (!cr) throw downloadError("errorRangeMissing");
        if (cr.start !== offset || cr.end < cr.start) {
          throw downloadError("errorRangeInconsistent");
        }
        const knownTotal = total != null ? total :
          (typeof source.totalSize === "number" && Number.isFinite(source.totalSize) && source.totalSize > 0 ? source.totalSize : null);
        if (cr.total != null && knownTotal != null && cr.total !== knownTotal) {
          throw downloadError("errorRangeInconsistent");
        }
        if (cr.total == null && knownTotal == null) {
          throw downloadError("errorRangeInconsistent");
        }
        expectedSize = cr.end - cr.start + 1;
        totalSize = cr.total != null ? cr.total : knownTotal;
      } else {
        if (offset !== 0) throw downloadError("errorRangeUnsupported");
        const rawLength = res.headers.get("Content-Length");
        if (rawLength !== null && !res.headers.get("Content-Encoding")) {
          if (!/^\d+$/.test(rawLength) || !Number.isSafeInteger(Number(rawLength))) {
            throw downloadError("errorLength");
          }
          expectedSize = Number(rawLength);
          if (typeof source.totalSize === "number" && Number.isFinite(source.totalSize) &&
              source.totalSize > 0 && expectedSize !== source.totalSize) {
            throw downloadError("errorRangeInconsistent");
          }
        } else if (typeof source.totalSize === "number" && Number.isFinite(source.totalSize) && source.totalSize > 0) {
          totalSize = source.totalSize;
        }
        if (totalSize == null) totalSize = expectedSize ?? null;
      }
      if (!res.body) throw downloadError("errorEmpty");
      reader = res.body.getReader();
      const cancelReaderOnAbort = () => {
        reader?.cancel().catch(() => {});
      };
      controller.signal.addEventListener("abort", cancelReaderOnAbort, { once: true });

      const chunks = [];
      let received = 0;
      options.onProgress?.(offset, totalSize ?? null);
      while (true) {
        checkAborted();
        const { value, done } = await reader.read();
        checkAborted();
        if (done) break;
        if (!value || !value.byteLength) continue;
        received += value.byteLength;
        if (expectedSize !== undefined && received > expectedSize) {
          throw downloadError("errorTooLarge");
        }
        if (totalSize != null && offset + received > totalSize) {
          throw downloadError("errorTooLarge");
        }
        clearTimeout(timer);
        if (options.write) await options.write(value);
        else chunks.push(value);
        checkAborted();
        resetTimeout();
        options.onProgress?.(offset + received, totalSize ?? null);
      }
      if (!received || (expectedSize !== undefined && received !== expectedSize)) {
        throw downloadError("errorIncomplete");
      }
      return {
        blob: options.write ? null : new Blob(chunks, { type: mime }),
        mime,
        totalSize: totalSize != null ? totalSize : received,
        nextOffset: offset + received,
      };
    } catch (error) {
      try { controller.abort(error); } catch { /* ignore */ }
      throw controller.signal.reason || error;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onParentAbort);
      if (reader) {
        try { await reader.cancel(); } catch { /* ignore */ }
        try { reader.releaseLock(); } catch { /* ignore */ }
      }
    }
  };

  // Whole-response path for blob:/data: URLs (no Range support needed).
  const fetchWholePart = async (source, options = {}) => {
    const fetchImpl = options.fetchImpl || getDefaultFetch();
    const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    const kind = source.kind || "file";
    const controller = new AbortController();
    const onParentAbort = () => controller.abort(options.signal.reason);
    let timer = null;
    let reader = null;
    const resetTimeout = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(downloadError("errorTimeout", {}, "TimeoutError")), timeoutMs);
    };
    const checkAborted = () => {
      if (controller.signal.aborted) throw controller.signal.reason || new DOMException("Aborted", "AbortError");
    };
    if (options.signal?.aborted) onParentAbort();
    else options.signal?.addEventListener("abort", onParentAbort, { once: true });
    resetTimeout();
    try {
      checkAborted();
      const res = await fetchImpl(source.url, {
        method: "GET",
        signal: controller.signal,
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.status < 200 || res.status >= 300) throw downloadError("errorHttp", { status: res.status });
      const mime = probeResponseMime(res.headers, source.mimeType, "application/octet-stream");
      if (source.validateMime !== false && ["video", "audio", "image"].includes(kind) &&
          !mime.startsWith(kind + "/") && mime !== "application/octet-stream") {
        throw downloadError("errorMime", { kind, mime });
      }
      const chunks = [];
      let totalSize = typeof source.totalSize === "number" && Number.isFinite(source.totalSize) && source.totalSize > 0 ?
        source.totalSize : null;
      const rawLength = res.headers.get("Content-Length");
      if (rawLength !== null && !res.headers.get("Content-Encoding")) {
        if (!/^\d+$/.test(rawLength) || !Number.isSafeInteger(Number(rawLength))) {
          throw downloadError("errorLength");
        }
        if (totalSize != null && Number(rawLength) !== totalSize) {
          throw downloadError("errorRangeInconsistent");
        }
        totalSize = Number(rawLength);
      }
      let received = 0;
      if (res.body) {
        reader = res.body.getReader();
        const cancelReaderOnAbort = () => { reader?.cancel().catch(() => {}); };
        controller.signal.addEventListener("abort", cancelReaderOnAbort, { once: true });
        options.onProgress?.(0, totalSize);
        while (true) {
          checkAborted();
          const { value, done } = await reader.read();
          checkAborted();
          if (done) break;
          if (!value || !value.byteLength) continue;
          received += value.byteLength;
          if (totalSize != null && received > totalSize) throw downloadError("errorTooLarge");
          clearTimeout(timer);
          if (options.write) await options.write(value);
          else chunks.push(value);
          checkAborted();
          resetTimeout();
          options.onProgress?.(received, totalSize);
        }
      } else {
        const blob = await res.blob();
        received = blob.size;
        if (totalSize != null && received > totalSize) throw downloadError("errorTooLarge");
        if (options.write) await options.write(new Uint8Array(await blob.arrayBuffer()));
        else chunks.push(new Uint8Array(await blob.arrayBuffer()));
        if (totalSize == null) totalSize = received;
        options.onProgress?.(received, totalSize);
      }
      if (!received) throw downloadError("errorEmpty");
      if (totalSize != null && received !== totalSize) throw downloadError("errorIncomplete");
      return {
        blob: options.write ? null : new Blob(chunks, { type: mime }),
        mime,
        received,
        totalSize: totalSize ?? received,
        nextOffset: 0,
      };
    } catch (error) {
      try { controller.abort(error); } catch { /* ignore */ }
      throw controller.signal.reason || error;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onParentAbort);
      if (reader) {
        try { await reader.cancel(); } catch { /* ignore */ }
        try { reader.releaseLock(); } catch { /* ignore */ }
      }
    }
  };

  const normalizeSource = (input, kindOverride) => {
    if (typeof input === "string") {
      const url = input;
      return {
        url,
        kind: kindOverride || inferKindFromUrl(url),
        whole: isWholeUrl(url),
      };
    }
    if (!input || typeof input !== "object" || !input.url) return null;
    const url = String(input.url);
    const kind = input.kind || kindOverride || inferKindFromUrl(url);
    return {
      ...input,
      url,
      kind,
      whole: input.whole != null ? Boolean(input.whole) : isWholeUrl(url),
    };
  };

  /**
   * Creates the queue/transfer manager. UI stays outside so it can be tested in Node.
   * options: fetchImpl, getPicker, saveBlob, onChange, chunkSize, maxConcurrent, maxHistory,
   *          timeoutMs, now, logger, documentRef
   */
  const createDownloadManager = (options = {}) => {
    const fetchImpl = options.fetchImpl || getDefaultFetch();
    const saveBlob = options.saveBlob || (() => { throw new Error("saveBlob is required"); });
    const getPicker = options.getPicker || (() => null);
    const onChange = options.onChange || (() => {});
    const chunkSize = options.chunkSize || DEFAULT_CHUNK_SIZE;
    const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    const maxConcurrent = options.maxConcurrent || DEFAULT_MAX_CONCURRENT;
    const maxHistory = options.maxHistory || DEFAULT_MAX_HISTORY;
    const now = options.now || getDefaultNow;

    const tasks = new Map();
    const activeByKey = new Map();
    const queue = [];
    let running = 0;

    const emit = (task, event) => {
      try { onChange(task, event); } catch (error) {
        console.error("[TMS] onChange failed", error);
      }
    };

    const finishTask = (task, state, error) => {
      if (task.finished) return;
      task.finished = true;
      task.state = state;
      task.error = error || null;
      if (activeByKey.get(task.key) === task) activeByKey.delete(task.key);
      task.finishedAt = now();
      if (error) console.error(`[TMS] ${task.fileName}: ${error.message || error}`);
      emit(task, "finish");
      task.resolve({
        state,
        fileName: task.fileName,
        received: task.received,
        total: task.total,
        error: task.error,
      });
    };

    const pump = () => {
      while (running < maxConcurrent && queue.length) {
        const task = queue.shift();
        if (!task || task.finished) continue;
        running++;
        task.running = true;
        runTask(task).catch((error) => {
          console.error("[TMS] task crashed", error);
          finishTask(task, "failed", error);
        }).finally(() => {
          task.running = false;
          running--;
          pump();
        });
      }
    };

    const runTask = async (task) => {
      const source = task.source;
      const controller = task.controller;
      let writable = null;
      const checkCancelled = () => {
        if (controller.signal.aborted) {
          throw controller.signal.reason || new DOMException("Download cancelled", "AbortError");
        }
      };
      const onProgress = (received, total) => {
        task.received = Math.max(0, Number(received) || 0);
        if (total != null) task.total = total;
        emit(task, "progress");
      };
      const makeName = (mime) => getDownloadFileName(
        source.url, mime || source.mimeType, source.kind, source.fileName,
        typeof location !== "undefined" ? location.href : undefined
      );
      try {
        checkCancelled();
        task.state = "preparing";
        emit(task, "state");
        if (task.handle) {
          writable = await task.handle.createWritable();
        }
        checkCancelled();
        task.state = "downloading";
        task.startedAt = now();
        emit(task, "state");

        let mime = source.mimeType || null;
        if (source.whole) {
          const part = await fetchWholePart(source, {
            fetchImpl, timeoutMs, signal: controller.signal, onProgress,
            write: writable ? (chunk) => writable.write(chunk) : undefined,
          });
          checkCancelled();
          mime = part.mime || mime;
          task.total = part.totalSize;
          task.fileName = makeName(mime);
          task.state = "saving";
          emit(task, "state");
          const expectedWritable = Boolean(writable);
          if (writable) {
            await writable.close();
            writable = null;
          } else {
            saveBlob(part.blob, task.fileName);
          }
          task.received = part.received ?? part.totalSize;
          finishTask(task, expectedWritable ? "completed" : "handedOff");
          return;
        }

        const parts = [];
        let offset = 0;
        let total = task.total != null && Number.isFinite(task.total) && task.total > 0 ? task.total : null;
        let guard = 0;
        do {
          if (++guard > 100000) throw downloadError("errorUnexpected", { message: "Too many partial responses" });
          const part = await fetchRangePart(source, offset, total, {
            fetchImpl, chunkSize, timeoutMs, signal: controller.signal,
            write: writable ? (chunk) => writable.write(chunk) : undefined,
            onProgress,
          });
          checkCancelled();
          if (!writable) parts.push(part.blob);
          offset = part.nextOffset;
          total = part.totalSize;
          mime = part.mime || mime;
          task.received = offset;
          task.total = total;
          task.fileName = makeName(mime);
          emit(task, "progress");
        } while (offset < total);

        checkCancelled();
        task.state = "saving";
        emit(task, "state");
        const expectedWritable = Boolean(writable);
        if (writable) {
          await writable.close();
          writable = null;
        } else {
          saveBlob(new Blob(parts, { type: mime || "application/octet-stream" }), task.fileName);
        }
        finishTask(task, expectedWritable ? "completed" : "handedOff");
      } catch (error) {
        if (writable) {
          try { await writable.abort(); } catch { /* already closed or failed */ }
        }
        if (controller.signal.aborted || error?.name === "AbortError") {
          finishTask(task, "cancelled");
        } else {
          finishTask(task, "failed", error);
        }
      } finally {
        task.handle = null;
      }
    };

    const download = (input, kindOverride) => {
      const source = normalizeSource(input, kindOverride);
      if (!source) return Promise.resolve({ state: "failed", error: downloadError("errorNoSource") });
      const key = `${source.kind}:${source.url}`;
      const existing = activeByKey.get(key);
      if (existing) {
        emit(existing, "focus");
        return existing.promise;
      }
      // Retain a small history; evict the oldest finished card in insertion order.
      while (tasks.size >= maxHistory) {
        let evicted = null;
        for (const candidate of tasks.values()) {
          if (candidate.finished) {
            evicted = candidate;
            break;
          }
        }
        if (!evicted) break;
        tasks.delete(evicted.id);
        emit(evicted, "dismiss");
      }

      const meta = getMediaMetadata(source.url, typeof location !== "undefined" ? location.href : undefined);
      const task = {
        id: Math.random().toString(36).slice(2) + Date.now().toString(36),
        key,
        source,
        url: source.url,
        kind: source.kind,
        fileName: getDownloadFileName(
          source.url, source.mimeType || meta.mimeType || meta.mime_type, source.kind,
          source.fileName || meta.fileName || meta.file_name,
          typeof location !== "undefined" ? location.href : undefined
        ),
        state: "preparing",
        received: 0,
        total: typeof source.totalSize === "number" && source.totalSize > 0 ? source.totalSize : null,
        error: null,
        controller: new AbortController(),
        startedAt: now(),
        finishedAt: null,
        finished: false,
        running: false,
        handle: null,
      };
      task.promise = new Promise((resolve) => { task.resolve = resolve; });
      tasks.set(task.id, task);
      activeByKey.set(key, task);
      emit(task, "created");

      const enqueue = (handle) => {
        if (task.finished) return;
        task.handle = handle || null;
        task.state = "queued";
        emit(task, "state");
        queue.push(task);
        pump();
      };

      try {
        const picker = source.kind !== "image" && source.usePicker !== false ? getPicker() : null;
        if (typeof picker === "function") {
          // Call the file picker synchronously inside the click gesture, before any await.
          let result;
          try {
            result = picker({ suggestedName: task.fileName });
          } catch (error) {
            finishTask(task, error?.name === "AbortError" ? "cancelled" : "failed", error?.name === "AbortError" ? null : error);
            return task.promise;
          }
          Promise.resolve(result).then((handle) => {
            if (task.finished) return;
            enqueue(handle);
          }, (error) => {
            if (task.finished) return;
            if (error?.name === "AbortError") finishTask(task, "cancelled");
            else finishTask(task, "failed", error);
          });
        } else {
          enqueue(null);
        }
      } catch (error) {
        finishTask(task, "failed", error);
      }
      return task.promise;
    };

    const cancel = (taskId) => {
      const task = tasks.get(taskId);
      if (!task || task.finished || task.state === "saving") return false;
      task.controller.abort(new DOMException("Download cancelled", "AbortError"));
      if (!task.running) finishTask(task, "cancelled");
      return true;
    };

    const dismiss = (taskId) => {
      const task = tasks.get(taskId);
      if (!task || !task.finished) return false;
      tasks.delete(taskId);
      emit(task, "dismiss");
      return true;
    };

    const retry = (taskId) => {
      const task = tasks.get(taskId);
      if (!task || !task.finished) return null;
      const source = task.source;
      if (dismiss(taskId)) return download(source);
      return null;
    };

    const getTasks = () => Array.from(tasks.values());
    const getTask = (taskId) => tasks.get(taskId) || null;

    return { download, cancel, dismiss, retry, getTasks, getTask };
  };

  return {
    VERSION,
    DEFAULT_SETTINGS,
    SETTINGS_STORAGE_KEY,
    LEGACY_LANGUAGE_KEY,
    UI_LANGUAGES,
    UI_MESSAGES,
    matchLanguage,
    normalizeLanguagePreference,
    resolveLanguage,
    translate,
    downloadError,
    formatDownloadError,
    sanitizeSettings,
    hashString,
    getMediaMetadata,
    toByteArray,
    buildStreamUrl,
    buildWebKDocumentDownloadOptions,
    buildWebKPhotoDownloadOptions,
    pickLargestPhotoSize,
    getMessageDocument,
    getPreferredMessageDocument,
    pickBestVideoDocument,
    getDocumentVideoSize,
    getMessagePhoto,
    getDocumentKind,
    inferKindFromUrl,
    sanitizeFileName,
    getDownloadFileName,
    parseContentRange,
    getMediaSource,
    fetchRangePart,
    fetchWholePart,
    normalizeSource,
    createDownloadManager,
    isWholeUrl,
  };
});
