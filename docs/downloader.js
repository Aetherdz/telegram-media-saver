/* Telegram Media Saver — link downloader page (no dependencies). */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var FALLBACK_API = "https://tdl.aether-dz.cv";
  var FETCH_TIMEOUT = 25000;

  var form = doc.getElementById("dl-form");
  if (!form) return;

  var input = doc.getElementById("dl-url");
  var fetchBtn = doc.getElementById("dl-fetch");
  var statusEl = doc.getElementById("dl-status");
  var summaryEl = doc.getElementById("dl-summary");
  var summaryTitle = doc.getElementById("dl-summary-title");
  var summaryMeta = doc.getElementById("dl-summary-meta");
  var resultsEl = doc.getElementById("dl-results");
  var fetchLabel = fetchBtn ? fetchBtn.querySelector("span[data-en]") : null;

  // The downloader controls this label itself (idle / loading).
  if (fetchLabel) fetchLabel.removeAttribute("data-en");

  var state = {
    loading: false,
    data: null,
    entries: [],
    status: null
  };

  function lang() { return root.getAttribute("data-lang") === "en" ? "en" : "ar"; }
  function L(ar, en) { return lang() === "en" ? en : ar; }

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function iconUse(id) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("class", "ico");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var use = doc.createElementNS(ns, "use");
    use.setAttribute("href", "#" + id);
    svg.appendChild(use);
    return svg;
  }

  function formatBytes(bytes) {
    var value = Number(bytes) || 0;
    if (value < 1024) return value + " B";
    var units = ["KB", "MB", "GB"];
    var i = -1;
    do { value /= 1024; i += 1; } while (value >= 1024 && i < units.length - 1);
    return (value >= 10 ? value.toFixed(0) : value.toFixed(1)) + " " + units[i];
  }

  function safeMediaUrl(value) {
    try {
      var url = new URL(String(value || ""));
      if (url.protocol !== "https:") return null;
      if (!/(^|\.)(telesco\.pe|cdn-telegram\.org|telegram-cdn\.org|telegram\.org|t\.me)$/i.test(url.hostname)) return null;
      return url.toString();
    } catch (err) {
      return null;
    }
  }

  function safePostUrl(item) {
    var username = String((state.data && state.data.username) || "").trim();
    var postId = Number(item && item.postId);
    if (!/^[A-Za-z][A-Za-z0-9_]{2,63}$/.test(username)) return null;
    if (!Number.isSafeInteger(postId) || postId <= 0) return null;
    return "https://t.me/" + username.toLowerCase() + "/" + postId;
  }

  // -------------------------------------------------------------------------
  // Status line
  // -------------------------------------------------------------------------
  function setStatus(kind, ar, en) {
    state.status = kind ? { kind: kind, ar: ar, en: en } : null;
    renderStatus();
  }

  function renderStatus() {
    if (!statusEl) return;
    if (!state.status) {
      statusEl.hidden = true;
      statusEl.textContent = "";
      statusEl.className = "dl-status";
      return;
    }
    statusEl.hidden = false;
    statusEl.className = "dl-status is-" + state.status.kind;
    statusEl.textContent = L(state.status.ar, state.status.en);
  }

  function errorMessage(data) {
    var code = data && data.error;
    if (code === "invalid") {
      return [
        "الرابط غير صالح. الصق رابط منشور أو قناة عامة من t.me مثل https://t.me/telegram/441",
        "Invalid link. Paste a public t.me post or channel link such as https://t.me/telegram/441"
      ];
    }
    if (code === "private") {
      return [
        "هذا رابط قناة خاصة (t.me/c أو دعوة). الموقع لا يقرأ المحتوى الخاص لأن المعاينة العامة لا تعرضه. الإضافة تنزّل من القنوات الخاصة داخل Telegram Web وأنت مسجّل الدخول: ثبّت الإضافة من صفحة التثبيت، افتح الرسالة في Telegram Web، واضغط زر التنزيل.",
        "This is a private channel link (t.me/c or an invite). The website cannot read private content because the public preview does not expose it. The extension downloads from private channels inside Telegram Web while you are signed in: install the extension from the Install page, open the message in Telegram Web, and press the download button."
      ];
    }
    if (code === "not_found") {
      return [
        "لم أجد هذا المنشور في المعاينة العامة. تأكد أن القناة عامة وأن رقم المنشور صحيح.",
        "Post not found in the public preview. Make sure the channel is public and the post number is correct."
      ];
    }
    if (code === "not_public") {
      return [
        "هذه القناة غير متاحة للمعاينة العامة (قد تكون خاصة أو مجموعة مغلقة أو غير موجودة). إن كانت قناة خاصة، ثبّت الإضافة وافتح الرسالة في Telegram Web وأنت مسجّل الدخول لاستخدام زر التنزيل.",
        "This channel is not available in the public preview (it may be private, a closed group, or missing). If it is a private channel, install the extension and open the message in Telegram Web while signed in to use the download button."
      ];
    }
    if (code === "no_media") {
      if (data && data.postId) {
        return [
          "هذا المنشور لا يعرض وسائط قابلة للتنزيل في المعاينة العامة (قد يكون نصًا فقط أو وسائط غير متاحة).",
          "This post exposes no downloadable media in the public preview (it may be text-only or use unavailable media)."
        ];
      }
      return [
        "لا توجد وسائط قابلة للتنزيل في أحدث منشورات هذه القناة العامة.",
        "No downloadable media was found in the recent posts of this public channel."
      ];
    }
    if (code === "timeout") {
      return [
        "استغرق تيليجرام وقتًا طويلًا للرد. أعد المحاولة بعد قليل.",
        "Telegram took too long to respond. Try again in a moment."
      ];
    }
    if (code === "upstream") {
      return [
        "تعذّر على الأداة قراءة المعاينة العامة الآن. أعد المحاولة بعد قليل.",
        "The tool could not read the public preview right now. Try again in a moment."
      ];
    }
    return [
      "حدث خطأ غير متوقع أثناء جلب الرابط. أعد المحاولة.",
      "Something unexpected happened while fetching the link. Try again."
    ];
  }

  // -------------------------------------------------------------------------
  // Resolver request (same origin on Vercel, fallback alias on GitHub Pages)
  // -------------------------------------------------------------------------
  function apiBases() {
    var host = location.hostname;
    if (/(^|\.)github\.io$/i.test(host) || host === "") return [FALLBACK_API];
    return ["", FALLBACK_API];
  }

  async function fetchResolve(rawLink) {
    var bases = apiBases();
    var lastError = null;
    for (var i = 0; i < bases.length; i++) {
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, FETCH_TIMEOUT);
      try {
        var response = await fetch(bases[i] + "/api/resolve?url=" + encodeURIComponent(rawLink), {
          method: "GET",
          headers: { "Accept": "application/json" },
          credentials: "omit",
          cache: "no-store",
          signal: controller.signal
        });
        clearTimeout(timer);
        var text = await response.text();
        var json = null;
        try { json = JSON.parse(text); } catch (err) { json = null; }
        if (json && typeof json === "object") return json;
        lastError = new Error("bad_response");
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
      }
    }
    throw lastError || new Error("network");
  }

  // -------------------------------------------------------------------------
  // Header controls
  // -------------------------------------------------------------------------
  function renderFetchLabel() {
    if (!fetchBtn) return;
    fetchBtn.disabled = state.loading;
    fetchBtn.classList.toggle("is-busy", state.loading);
    if (fetchLabel) fetchLabel.textContent = state.loading
      ? L("جاري الجلب…", "Fetching…")
      : L("جلب الوسائط", "Fetch media");
  }

  function renderSummary() {
    if (!summaryEl) return;
    if (!state.data || !state.entries.length) {
      summaryEl.hidden = true;
      return;
    }
    var data = state.data;
    var count = state.entries.length;
    if (data.kind === "channel") {
      summaryTitle.textContent = L("أحدث وسائط ", "Latest media in ") + "@" + data.username;
      summaryMeta.textContent = L("عدد المنشورات: ", "Posts scanned: ") + (Number(data.postsCount) || 0) +
        " · " + L("عدد الوسائط: ", "Media items: ") + count;
    } else {
      summaryTitle.textContent = L("جاهز للتنزيل", "Ready to download");
      summaryMeta.textContent = "@" + data.username + " · #" + data.postId + " · " +
        L("عدد الوسائط: ", "Media items: ") + count;
    }
    summaryEl.hidden = false;
  }

  function kindLabel(kind) {
    if (kind === "video") return L("فيديو", "Video");
    if (kind === "photo") return L("صورة", "Photo");
    if (kind === "audio") return L("صوت", "Audio");
    if (kind === "document") return L("مستند", "Document");
    return L("وسائط", "Media");
  }

  function kindIcon(kind) {
    if (kind === "video") return "i-video";
    if (kind === "photo") return "i-image";
    if (kind === "audio") return "i-music";
    return "i-file";
  }

  // -------------------------------------------------------------------------
  // Results
  // -------------------------------------------------------------------------
  function renderResults() {
    if (!resultsEl) return;
    resultsEl.textContent = "";
    if (!state.entries.length) {
      resultsEl.hidden = true;
      return;
    }
    resultsEl.hidden = false;

    state.entries.forEach(function (entry) {
      var item = entry.item;
      var card = el("article", "dl-card");
      card.dataset.kind = String(item.kind || "media");

      var thumb = el("div", "dl-thumb");
      var thumbUrl = safeMediaUrl(item.thumb);
      if (thumbUrl) {
        var img = doc.createElement("img");
        img.loading = "lazy";
        img.decoding = "async";
        img.alt = "";
        img.src = thumbUrl;
        img.addEventListener("error", function () {
          thumb.textContent = "";
          var fb = el("span", "dl-thumb-fallback");
          fb.appendChild(iconUse(kindIcon(item.kind)));
          thumb.appendChild(fb);
        });
        thumb.appendChild(img);
      } else {
        var fb = el("span", "dl-thumb-fallback");
        fb.appendChild(iconUse(kindIcon(item.kind)));
        thumb.appendChild(fb);
      }
      thumb.appendChild(el("span", "dl-kind", kindLabel(item.kind)));
      card.appendChild(thumb);

      var body = el("div", "dl-body");
      var meta = el("div", "dl-meta");
      var postUrl = safePostUrl(item);
      if (postUrl) {
        var postLink = el("a", "dl-post-link", postUrl.replace(/^https:\/\//, ""));
        postLink.href = postUrl;
        postLink.target = "_blank";
        postLink.rel = "noopener noreferrer";
        meta.appendChild(postLink);
      } else {
        meta.appendChild(el("span", "dl-post-link", "@" + String((state.data && state.data.username) || "")));
      }
      meta.appendChild(el("span", "dl-ext", String(item.ext || "").toUpperCase()));
      body.appendChild(meta);

      if (item.text) {
        var text = el("p", "dl-text", item.text);
        body.appendChild(text);
      } else if (item.author) {
        body.appendChild(el("p", "dl-text", item.author));
      }

      var actions = el("div", "dl-actions");
      var button = el("button", "btn btn-primary dl-dl");
      button.type = "button";
      var btnLabel = el("span", null, "");
      button.appendChild(iconUse("i-download"));
      button.appendChild(btnLabel);
      actions.appendChild(button);

      var progress = el("div", "dl-progress");
      progress.hidden = true;
      var bar = el("div", "dl-bar");
      var fill = el("i");
      bar.appendChild(fill);
      var progLabel = el("span", "dl-prog-label", "");
      progress.appendChild(bar);
      progress.appendChild(progLabel);
      actions.appendChild(progress);
      body.appendChild(actions);

      var message = el("p", "dl-entry-msg");
      message.hidden = true;
      body.appendChild(message);

      card.appendChild(body);
      entry.ui = {
        card: card,
        button: button,
        buttonLabel: btnLabel,
        progress: progress,
        fill: fill,
        progLabel: progLabel,
        message: message
      };
      button.addEventListener("click", function () { downloadEntry(entry); });
      renderEntry(entry);
      resultsEl.appendChild(card);
    });
  }

  function renderEntry(entry) {
    var ui = entry.ui;
    if (!ui) return;
    var item = entry.item;
    var status = entry.status;
    ui.button.disabled = status === "downloading";
    ui.button.classList.toggle("is-busy", status === "downloading");
    ui.card.dataset.state = status;

    if (status === "idle") {
      ui.buttonLabel.textContent = L("تنزيل", "Download");
      ui.progress.hidden = true;
      ui.message.hidden = true;
      ui.message.textContent = "";
    } else if (status === "downloading") {
      ui.buttonLabel.textContent = L("جاري التنزيل…", "Downloading…");
      ui.progress.hidden = false;
      ui.message.hidden = true;
      updateEntryProgress(entry);
    } else if (status === "done") {
      ui.buttonLabel.textContent = L("تنزيل مرة أخرى", "Download again");
      ui.progress.hidden = true;
      ui.message.hidden = false;
      ui.message.className = "dl-entry-msg is-ok";
      ui.message.textContent = L("تم حفظ الملف في التنزيلات: ", "Saved to your downloads: ") + item.name;
    } else {
      ui.buttonLabel.textContent = L("إعادة المحاولة", "Retry");
      ui.progress.hidden = true;
      ui.message.hidden = false;
      ui.message.className = "dl-entry-msg is-error";
      ui.message.textContent = entry.errorKind === "network"
        ? L("تعذّر الوصول إلى الملف. أعد المحاولة.", "Could not reach the file. Try again.")
        : L("فشل التنزيل. أعد المحاولة أو أعد جلب الرابط.", "Download failed. Retry or fetch the link again.");
    }
  }

  function updateEntryProgress(entry) {
    var ui = entry.ui;
    if (!ui || entry.status !== "downloading") return;
    var total = entry.total;
    var loaded = entry.loaded;
    var percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
    ui.fill.style.width = (total > 0 ? percent : 35) + "%";
    ui.progLabel.textContent = total > 0
      ? formatBytes(loaded) + " / " + formatBytes(total) + " · " + percent + "%"
      : L("جاري التنزيل… ", "Downloading… ") + formatBytes(loaded);
  }

  async function downloadEntry(entry) {
    if (!entry || entry.status === "downloading") return;
    var item = entry.item;
    var mediaUrl = safeMediaUrl(item.url);
    if (!mediaUrl) {
      entry.status = "error";
      entry.errorKind = "invalid";
      renderEntry(entry);
      setStatus("error", "رابط الملف غير صالح.", "The media URL is not valid.");
      return;
    }

    entry.status = "downloading";
    entry.loaded = 0;
    entry.total = 0;
    entry.errorKind = null;
    renderEntry(entry);
    setStatus("loading", "جاري تنزيل " + item.name + " من خادم تيليجرام…", "Downloading " + item.name + " from Telegram's server…");

    try {
      var response = await fetch(mediaUrl, {
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer"
      });
      if (!response.ok) {
        var error = new Error("http_" + response.status);
        error.code = "http_" + response.status;
        throw error;
      }
      var totalHeader = Number(response.headers.get("content-length") || 0);
      entry.total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : 0;

      var blob;
      if (response.body && typeof response.body.getReader === "function") {
        var reader = response.body.getReader();
        var chunks = [];
        while (true) {
          var part = await reader.read();
          if (part.done) break;
          if (part.value) {
            chunks.push(part.value);
            entry.loaded += part.value.byteLength;
            updateEntryProgress(entry);
          }
        }
        var type = response.headers.get("content-type") || "";
        blob = new Blob(chunks, type ? { type: type } : undefined);
      } else {
        blob = await response.blob();
      }
      if (blob.size > 0) entry.loaded = blob.size;

      var objectUrl = URL.createObjectURL(blob);
      var anchor = doc.createElement("a");
      anchor.href = objectUrl;
      anchor.download = String(item.name || "telegram-media");
      anchor.rel = "noopener";
      anchor.style.display = "none";
      doc.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 10000);

      entry.status = "done";
      entry.loaded = blob.size;
      renderEntry(entry);
      setStatus("ok",
        "تم حفظ " + item.name + " (" + formatBytes(blob.size) + ").",
        "Saved " + item.name + " (" + formatBytes(blob.size) + ")."
      );
    } catch (err) {
      entry.status = "error";
      entry.errorKind = (err && (err.code || err.name)) || "network";
      renderEntry(entry);
      var code = String(entry.errorKind || "");
      if (code === "http_403" || code === "http_404" || code === "http_410") {
        setStatus("error",
          "انتهت صلاحية رابط التنزيل. اضغط «جلب الوسائط» مرة أخرى للحصول على رابط جديد.",
          "The download link expired. Press \u201cFetch media\u201d again to get a fresh link."
        );
      } else if (code.indexOf("http_") === 0) {
        setStatus("error",
          "تعذّر تنزيل الملف من خادم تيليجرام. أعد المحاولة بعد قليل.",
          "Could not download the file from Telegram's server. Try again shortly."
        );
      } else {
        setStatus("error",
          "تعذّر تنزيل الملف. قد يكون المتصفح منع الطلب أو انقطع الاتصال — أعد المحاولة أو أعد جلب الرابط.",
          "Could not download the file. The browser may have blocked the request or the connection dropped — retry or fetch the link again."
        );
      }
    }
  }

  // -------------------------------------------------------------------------
  // Fetching
  // -------------------------------------------------------------------------
  function resetResults() {
    state.data = null;
    state.entries.forEach(function (entry) { entry.ui = null; });
    state.entries = [];
    if (summaryEl) summaryEl.hidden = true;
    if (resultsEl) {
      resultsEl.hidden = true;
      resultsEl.textContent = "";
    }
  }

  async function handleSubmit() {
    if (state.loading) return;
    var rawLink = String(input.value || "").trim();
    if (!rawLink) {
      setStatus("error", "الصق رابط تيليجرام أولًا.", "Paste a Telegram link first.");
      input.focus();
      return;
    }

    state.loading = true;
    renderFetchLabel();
    resetResults();
    setStatus("loading", "جاري جلب المعاينة العامة من تيليجرام…", "Fetching the public preview from Telegram…");

    try {
      var data = await fetchResolve(rawLink);
      if (!data || !data.ok) {
        var pair = errorMessage(data || {});
        setStatus("error", pair[0], pair[1]);
        return;
      }
      if (!Array.isArray(data.items) || !data.items.length) {
        var none = errorMessage({ error: "no_media", postId: data.postId });
        setStatus("error", none[0], none[1]);
        return;
      }
      state.data = data;
      state.entries = data.items.map(function (item) {
        return { item: item, status: "idle", loaded: 0, total: 0, errorKind: null, ui: null };
      });
      var count = data.items.length;
      if (data.kind === "channel") {
        setStatus("ok",
          "تم العثور على " + count + " وسائط في أحدث منشورات @" + data.username + ".",
          "Found " + count + " media " + (count === 1 ? "item" : "items") + " in the latest posts of @" + data.username + "."
        );
      } else {
        setStatus("ok",
          "تم العثور على " + count + " وسائط في المنشور.",
          "Found " + count + " media " + (count === 1 ? "item" : "items") + " in the post."
        );
      }
      renderSummary();
      renderResults();
    } catch (err) {
      setStatus("error",
        "تعذّر الاتصال بأداة الجلب. تحقق من اتصالك ثم أعد المحاولة.",
        "Could not reach the resolver. Check your connection and try again."
      );
    } finally {
      state.loading = false;
      renderFetchLabel();
    }
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    handleSubmit();
  });

  doc.querySelectorAll("[data-example-url]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      input.value = chip.getAttribute("data-example-url") || "";
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
  });

  // Keep dynamic UI in sync when app.js switches the site language.
  if (window.MutationObserver) {
    new MutationObserver(function () {
      renderFetchLabel();
      renderStatus();
      renderSummary();
      renderResults();
    }).observe(root, { attributes: true, attributeFilter: ["data-lang"] });
  }

  renderFetchLabel();
  renderStatus();
})();
