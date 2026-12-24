/* Telegram Media Saver — site behaviour (no dependencies, no network requests). */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var LANG_KEY = "tms-site-lang";
  var currentLang = root.getAttribute("data-lang") === "en" ? "en" : "ar";

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function t(ar, en) { return currentLang === "en" ? en : ar; }

  // -------------------------------------------------------------------------
  // Old hosts (GitHub Pages and the legacy Vercel host) -> short domain
  // -------------------------------------------------------------------------
  function redirectLegacyHost() {
    var host = location.hostname;
    var pathname = location.pathname || "/";
    var rest = null;
    if (host === "aetherdz.github.io") {
      var prefix = "/telegram-media-saver";
      if (pathname !== prefix && pathname.indexOf(prefix + "/") !== 0) return false;
      rest = pathname.slice(prefix.length) || "/";
    } else if (host === "telegram-media-saver-eight.vercel.app") {
      rest = pathname;
    } else {
      return false;
    }
    if (rest === "/index.html" || rest === "/") rest = "/";
    location.replace("https://tdl.aether-dz.cv" + rest + location.search + location.hash);
    return true;
  }

  // -------------------------------------------------------------------------
  // Mobile navigation
  // -------------------------------------------------------------------------
  var nav = $("#site-nav");
  var navToggle = $("#nav-toggle");
  var mqDesktop = window.matchMedia ? window.matchMedia("(min-width: 1041px)") : null;

  function setMenu(open) {
    if (!nav || !navToggle) return;
    nav.classList.toggle("is-open", open);
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    navToggle.setAttribute("aria-label", open ? t("إغلاق القائمة", "Close menu") : t("فتح القائمة", "Open menu"));
    doc.body.classList.toggle("nav-open", open);
  }
  function closeMenu() { setMenu(false); }

  function initMenu() {
    if (!nav || !navToggle) return;
    navToggle.addEventListener("click", function (event) {
      event.stopPropagation();
      setMenu(!nav.classList.contains("is-open"));
    });
    doc.addEventListener("click", function (event) {
      if (nav.classList.contains("is-open") && !event.target.closest("#site-header")) setMenu(false);
    });
    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape") setMenu(false);
    });
    $$("a", nav).forEach(function (link) {
      link.addEventListener("click", function () { setMenu(false); });
    });
    if (mqDesktop) {
      var onChange = function (event) { if (event.matches) setMenu(false); };
      if (typeof mqDesktop.addEventListener === "function") mqDesktop.addEventListener("change", onChange);
      else if (typeof mqDesktop.addListener === "function") mqDesktop.addListener(onChange);
    }
  }

  // -------------------------------------------------------------------------
  // Language switching (text via data-en, attributes via data-en-*)
  // -------------------------------------------------------------------------
  function applyLanguage(lang, persist) {
    currentLang = lang === "en" ? "en" : "ar";
    var isEn = currentLang === "en";

    root.lang = currentLang;
    root.dir = isEn ? "ltr" : "rtl";
    root.setAttribute("data-lang", currentLang);

    // Text content: remember the original Arabic once in data-ar-text.
    $$("[data-en]").forEach(function (el) {
      if (!el.hasAttribute("data-ar-text")) el.setAttribute("data-ar-text", el.textContent);
      var ar = el.getAttribute("data-ar-text");
      var en = el.getAttribute("data-en");
      if (en !== null) el.textContent = isEn ? en : ar;
    });

    // Attributes: data-en-aria-label -> aria-label, data-en-src -> src, etc.
    $$("*").forEach(function (el) {
      var names = [];
      for (var i = 0; i < el.attributes.length; i++) {
        var attrName = el.attributes[i].name;
        if (attrName.indexOf("data-en-") === 0) names.push(attrName);
      }
      names.forEach(function (name) {
        var suffix = name.slice(8);
        if (!suffix) return;
        var arName = "data-ar-" + suffix;
        var enVal = el.getAttribute(name);
        if (!el.hasAttribute(arName)) el.setAttribute(arName, el.getAttribute(suffix) || "");
        var arVal = el.getAttribute(arName);
        try {
          el.setAttribute(suffix, isEn ? enVal : arVal);
        } catch (err) { /* ignore invalid attribute names */ }
      });
    });

    $$(".lang-btn").forEach(function (btn) {
      var active = btn.getAttribute("data-lang") === currentLang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    if (persist) {
      try { localStorage.setItem(LANG_KEY, currentLang); } catch (err) { /* storage may be unavailable */ }
    }

    closeMenu();
    closeLightbox();
    refreshDemoHint();
  }

  function initLanguage() {
    $$(".lang-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var lang = btn.getAttribute("data-lang") === "en" ? "en" : "ar";
        if (lang === currentLang) return;
        applyLanguage(lang, true);
      });
    });
  }

  // -------------------------------------------------------------------------
  // Header shadow on scroll
  // -------------------------------------------------------------------------
  function initHeader() {
    var header = $("#site-header");
    if (!header) return;
    var update = function () { header.classList.toggle("is-scrolled", window.scrollY > 10); };
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  // -------------------------------------------------------------------------
  // Reveal on scroll (respects prefers-reduced-motion and missing IO)
  // -------------------------------------------------------------------------
  function initReveal() {
    var items = $$("[data-reveal]");
    if (!items.length) return;
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.classList.add("has-reveal");
    if (reduced || typeof IntersectionObserver !== "function") {
      items.forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }
    try {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      }, { rootMargin: "0px 0px -4% 0px", threshold: 0 });
      items.forEach(function (el) {
        if (el.getBoundingClientRect().top < window.innerHeight * 0.94) el.classList.add("is-visible");
        else observer.observe(el);
      });
    } catch (err) {
      items.forEach(function (el) { el.classList.add("is-visible"); });
    }
  }

  // -------------------------------------------------------------------------
  // Interactive demo (home + examples pages)
  // -------------------------------------------------------------------------
  var demo = { stage: null, modes: [], dl: null, progress: null, fill: null, label: null, saved: null, hint: null };
  var demoLive = true;
  var demoRunning = false;
  var demoDone = false;
  var demoTimer = null;
  var demoFinishTimer = null;

  function setProgress(value) {
    var v = Math.max(0, Math.min(100, Math.round(value)));
    if (demo.fill) demo.fill.style.width = v + "%";
    if (demo.label) demo.label.textContent = v + "%";
    if (demo.progress) demo.progress.setAttribute("aria-valuenow", String(v));
  }

  function refreshDemoHint() {
    if (!demo.hint) return;
    if (!demoLive) {
      demo.hint.textContent = t(
        "بدون الإضافة: لا يوجد زر تنزيل على الوسائط — هذا كل الفرق.",
        "Without the extension: there is no download button on the media — that is the whole difference."
      );
    } else if (demoRunning) {
      demo.hint.textContent = t(
        "جاري جلب الأجزاء ودمجها داخل المتصفح…",
        "Fetching chunks and merging them in your browser…"
      );
    } else if (demoDone) {
      demo.hint.textContent = t(
        "تم الحفظ باسم Product Teaser 2026.mp4 — نفس ما يحدث في مجلد التنزيلات.",
        "Saved as Product Teaser 2026.mp4 — exactly what lands in your downloads folder."
      );
    } else {
      demo.hint.textContent = t(
        "اضغط زر التنزيل الأزرق لتشغيل المحاكاة.",
        "Press the blue download button to run the demo."
      );
    }
  }

  function clearDemoTimers() {
    if (demoTimer) { clearInterval(demoTimer); demoTimer = null; }
    if (demoFinishTimer) { clearTimeout(demoFinishTimer); demoFinishTimer = null; }
  }

  function resetDemo() {
    clearDemoTimers();
    demoRunning = false;
    demoDone = false;
    if (demo.progress) demo.progress.hidden = true;
    if (demo.saved) demo.saved.hidden = true;
    if (demo.dl) {
      demo.dl.disabled = false;
      demo.dl.classList.remove("is-busy");
    }
    setProgress(0);
  }

  function setDemoMode(mode) {
    demoLive = mode !== "off";
    demo.modes.forEach(function (btn) {
      var active = btn.getAttribute("data-demo-mode") === mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (demo.stage) demo.stage.classList.toggle("is-live", demoLive);
    if (!demoLive) resetDemo();
    if (demo.dl) demo.dl.disabled = !demoLive;
    refreshDemoHint();
  }

  function runDemo() {
    if (!demoLive || demoRunning) return;
    clearDemoTimers();
    if (demoDone) resetDemo();
    demoRunning = true;
    demoDone = false;
    if (demo.saved) demo.saved.hidden = true;
    if (demo.progress) demo.progress.hidden = false;
    if (demo.dl) { demo.dl.disabled = true; demo.dl.classList.add("is-busy"); }
    refreshDemoHint();
    setProgress(0);

    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var duration = reduce ? 400 : 2300;
    var started = (window.performance && performance.now) ? performance.now() : Date.now();

    demoTimer = setInterval(function () {
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      var ratio = Math.min(1, (now - started) / duration);
      var eased = 1 - Math.pow(1 - ratio, 2.2);
      setProgress(eased * 100);
      if (ratio >= 1) {
        clearInterval(demoTimer);
        demoTimer = null;
        demoRunning = false;
        demoDone = true;
        if (demo.dl) { demo.dl.disabled = !demoLive; demo.dl.classList.remove("is-busy"); }
        demoFinishTimer = setTimeout(function () {
          demoFinishTimer = null;
          if (demoLive && demoDone && !demoRunning) {
            if (demo.progress) demo.progress.hidden = true;
            if (demo.saved) demo.saved.hidden = false;
            refreshDemoHint();
          }
        }, 240);
      }
    }, 40);
  }

  function initDemo() {
    demo.stage = $("#demo-stage");
    if (!demo.stage) return;
    demo.modes = $$(".demo-mode-btn");
    demo.dl = $("#demo-dl");
    demo.progress = $("#demo-progress");
    demo.fill = $("#demo-progress-fill");
    demo.label = $("#demo-progress-label");
    demo.saved = $("#demo-saved");
    demo.hint = $("#demo-hint-text");

    demo.modes.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setDemoMode(btn.getAttribute("data-demo-mode") === "off" ? "off" : "on");
      });
    });
    if (demo.dl) demo.dl.addEventListener("click", runDemo);
    refreshDemoHint();
  }

  // -------------------------------------------------------------------------
  // Screenshot lightbox (examples page)
  // -------------------------------------------------------------------------
  var dialog = $("#lightbox");
  var lightboxImg = $("#lightbox-img");
  var lightboxCaption = $("#lightbox-caption");
  var lightboxClose = $("#lightbox-close");

  function openLightbox(btn) {
    if (!dialog) return;
    var src = btn.getAttribute("data-shot") || "";
    var caption = btn.getAttribute("data-shot-caption") || "";
    var alt = btn.getAttribute("data-shot-alt") || "";
    if (lightboxImg) {
      lightboxImg.src = src;
      lightboxImg.alt = alt;
    }
    if (lightboxCaption) lightboxCaption.textContent = caption;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      window.open(src, "_blank", "noopener");
    }
  }

  function closeLightbox() {
    if (dialog && dialog.open) dialog.close();
  }

  function initLightbox() {
    if (!dialog) return;
    $$(".shot-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { openLightbox(btn); });
    });
    if (lightboxClose) lightboxClose.addEventListener("click", closeLightbox);
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeLightbox();
    });
    dialog.addEventListener("close", function () {
      if (lightboxImg) {
        lightboxImg.removeAttribute("src");
        lightboxImg.alt = "";
      }
      if (lightboxCaption) lightboxCaption.textContent = "";
    });
  }

  // -------------------------------------------------------------------------
  // Copy buttons (install page)
  // -------------------------------------------------------------------------
  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return false; });
    }
    return Promise.resolve(false);
  }

  function legacyCopy(text) {
    var area = doc.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    doc.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = doc.execCommand("copy"); } catch (err) { ok = false; }
    area.remove();
    return ok;
  }

  function initCopy() {
    $$("[data-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = $(btn.getAttribute("data-copy"));
        if (!target) return;
        var text = (target.textContent || "").trim();
        var label = $(".copy-text", btn);
        var finish = function (ok) {
          var timerKey = "tmsCopyTimer";
          if (btn[timerKey]) clearTimeout(btn[timerKey]);
          btn.classList.toggle("is-copied", ok);
          if (label) label.textContent = ok ? t("تم النسخ", "Copied") : t("تعذّر النسخ", "Copy failed");
          btn[timerKey] = setTimeout(function () {
            btn.classList.remove("is-copied");
            if (label) label.textContent = t("نسخ", "Copy");
          }, 1800);
        };
        copyText(text).then(function (ok) {
          if (!ok) ok = legacyCopy(text);
          finish(ok);
        });
      });
    });
  }

  // -------------------------------------------------------------------------
  // FAQ accordion
  // -------------------------------------------------------------------------
  function initFaq() {
    $$(".faq-list").forEach(function (list) {
      var items = $$("details.faq-item", list);
      items.forEach(function (item) {
        item.addEventListener("toggle", function () {
          if (!item.open) return;
          items.forEach(function (other) {
            if (other !== item && other.open) other.open = false;
          });
        });
      });
    });
  }

  // -------------------------------------------------------------------------
  // Footer year
  // -------------------------------------------------------------------------
  function initYear() {
    var el = $("#year");
    if (el) el.textContent = String(new Date().getFullYear());
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  function boot() {
    if (redirectLegacyHost()) return;
    applyLanguage(currentLang, false);
    initLanguage();
    initMenu();
    initHeader();
    initReveal();
    initDemo();
    initLightbox();
    initCopy();
    initFaq();
    initYear();
    refreshDemoHint();
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
