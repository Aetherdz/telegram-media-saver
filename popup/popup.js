/* Telegram Media Saver — toolbar popup behaviour (no external requests, no extension permissions). */
(function () {
  "use strict";

  var MESSAGES = {
    ar: {
      tagline: "أدوات التنزيل والإعدادات",
      langGroup: "لغة الواجهة",
      langAuto: "تلقائي",
      connecting: "جارٍ الاتصال بتيليجرام...",
      connectingDesc: "نتحقق من صفحة Telegram Web المفتوحة",
      connectedTitle: "متصل بتيليجرام ويب",
      connectedDescK: "Web K · الأزرار جاهزة على الوسائط",
      connectedDescA: "Web A · الأزرار جاهزة على الوسائط",
      connectedDescOther: "الأزرار جاهزة على الوسائط",
      disconnectedTitle: "لا توجد صفحة تيليجرام مفتوحة",
      disconnectedDesc: "افتح Telegram Web لتعديل خيارات الإضافة",
      openTelegramShort: "فتح تيليجرام",
      optionsTitle: "خيارات الأزرار",
      counterAll: "3 / 3 مفعّلة",
      counterSome: "{on} / 3 مفعّلة",
      counterNone: "0 / 3 مفعّلة",
      inlineTitle: "أزرار الوسائط داخل المحادثة",
      inlineDesc: "زر تنزيل على الفيديو والصور والرسائل الدائرية",
      viewerTitle: "أزرار نافذة العارض",
      viewerDesc: "زر تنزيل في شريط أدوات عارض الصور والفيديو",
      docTitle: "أزرار الملفات والمستندات",
      docDesc: "زر تنزيل على PDF والملفات الصوتية والمستندات",
      downloadsTitle: "لوحة التنزيلات",
      downloadsEmpty: "لا توجد تنزيلات نشطة الآن",
      downloadsActive: "{active} قيد التنزيل · {total} في اللوحة",
      downloadsDone: "{total} في اللوحة · جاهزة للمتابعة",
      openPanel: "عرض لوحة التنزيلات",
      chipPermissions: "بدون صلاحيات",
      chipLocal: "تنزيل داخل المتصفح",
      chipPlatforms: "Web K + Web A",
      linksLabel: "روابط",
      siteLink: "الموقع",
      toastPanelOpened: "تم فتح لوحة التنزيلات",
      toastNoTasks: "لا توجد تنزيلات لعرضها بعد",
      toastPanelFailed: "تعذّر فتح اللوحة. أعد فتح Telegram Web.",
      toastSaveFailed: "تعذّر حفظ الإعداد. تأكد من فتح Telegram Web.",
    },
    en: {
      tagline: "Download tools & options",
      langGroup: "Interface language",
      langAuto: "Auto",
      connecting: "Connecting to Telegram...",
      connectingDesc: "Checking the open Telegram Web page",
      connectedTitle: "Connected to Telegram Web",
      connectedDescK: "Web K · buttons are ready on media",
      connectedDescA: "Web A · buttons are ready on media",
      connectedDescOther: "Buttons are ready on media",
      disconnectedTitle: "No Telegram page is open",
      disconnectedDesc: "Open Telegram Web to change the extension options",
      openTelegramShort: "Open Telegram",
      optionsTitle: "Button options",
      counterAll: "3 / 3 on",
      counterSome: "{on} / 3 on",
      counterNone: "0 / 3 on",
      inlineTitle: "In-chat media buttons",
      inlineDesc: "Download button on videos, photos and round videos",
      viewerTitle: "Media viewer buttons",
      viewerDesc: "Download button in the photo and video viewer toolbar",
      docTitle: "Files & document buttons",
      docDesc: "Download button on PDFs, voice notes and documents",
      downloadsTitle: "Downloads panel",
      downloadsEmpty: "No active downloads right now",
      downloadsActive: "{active} downloading · {total} in panel",
      downloadsDone: "{total} in panel · ready to resume",
      openPanel: "Open downloads panel",
      chipPermissions: "Zero permissions",
      chipLocal: "In-browser downloads",
      chipPlatforms: "Web K + Web A",
      linksLabel: "Links",
      siteLink: "Website",
      toastPanelOpened: "Downloads panel opened",
      toastNoTasks: "No downloads to show yet",
      toastPanelFailed: "Could not open the panel. Reopen Telegram Web.",
      toastSaveFailed: "Could not save the option. Make sure Telegram Web is open.",
    },
  };

  var SETTING_KEYS = ["inlineButtons", "viewerButtons", "documentButtons"];
  var DEFAULT_SETTINGS = {
    inlineButtons: true,
    viewerButtons: true,
    documentButtons: true,
    language: "auto",
  };

  var state = {
    checking: true,
    connected: false,
    page: "",
    settings: assign({}, DEFAULT_SETTINGS),
    totalTasks: 0,
    activeTasks: 0,
  };

  var els = {
    app: document.getElementById("app"),
    statusTitle: document.getElementById("status-title"),
    statusDesc: document.getElementById("status-desc"),
    statusAction: document.getElementById("status-action"),
    activeCount: document.getElementById("active-count"),
    downloadsDesc: document.getElementById("downloads-desc"),
    taskBadge: document.getElementById("task-badge"),
    openPanelBtn: document.getElementById("open-panel-btn"),
    toast: document.getElementById("toast"),
    version: document.getElementById("version"),
    versionPill: document.getElementById("version-pill"),
  };

  var languageButtons = Array.prototype.slice.call(document.querySelectorAll("[data-lang-option]"));
  var settingInputs = Array.prototype.slice.call(document.querySelectorAll("[data-setting]"));
  var i18nNodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n]"));
  var i18nAriaNodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n-aria]"));
  var toastTimer = 0;
  var writeChain = Promise.resolve();

  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var source = arguments[i];
      if (!source) continue;
      for (var key in source) {
        if (Object.prototype.hasOwnProperty.call(source, key)) target[key] = source[key];
      }
    }
    return target;
  }

  function sanitizeSettings(value) {
    var data = value && typeof value === "object" ? value : {};
    var clean = {};
    SETTING_KEYS.forEach(function (key) {
      clean[key] = data[key] === undefined ? DEFAULT_SETTINGS[key] : Boolean(data[key]);
    });
    clean.language = data.language === "ar" || data.language === "en" ? data.language : "auto";
    return clean;
  }

  function manifestVersion() {
    try {
      return chrome.runtime.getManifest().version;
    } catch (err) {
      return "";
    }
  }

  function browserLanguage() {
    var nav = (navigator.languages && navigator.languages[0]) || navigator.language || "en";
    return /^ar\b/i.test(nav) ? "ar" : "en";
  }

  function effectiveLanguage() {
    var pref = state.settings.language;
    if (pref === "ar" || pref === "en") return pref;
    return browserLanguage();
  }

  function t(key, params) {
    var lang = effectiveLanguage();
    var table = MESSAGES[lang] || MESSAGES.en;
    var text = table[key] != null ? table[key] : (MESSAGES.en[key] != null ? MESSAGES.en[key] : key);
    if (params) {
      text = text.replace(/\{(\w+)\}/g, function (match, name) {
        return params[name] != null ? String(params[name]) : match;
      });
    }
    return text;
  }

  function render() {
    var lang = effectiveLanguage();
    var dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.documentElement.setAttribute("data-lang", lang);

    i18nNodes.forEach(function (node) {
      var key = node.getAttribute("data-i18n");
      var text = t(key);
      if (node.textContent !== text) node.textContent = text;
    });
    i18nAriaNodes.forEach(function (node) {
      var key = node.getAttribute("data-i18n-aria");
      var text = t(key);
      if (node.getAttribute("aria-label") !== text) node.setAttribute("aria-label", text);
    });

    var status = state.checking ? "checking" : state.connected ? "connected" : "disconnected";
    els.app.setAttribute("data-state", status);
    if (state.checking) {
      els.statusTitle.textContent = t("connecting");
      els.statusDesc.textContent = t("connectingDesc");
    } else if (state.connected) {
      els.statusTitle.textContent = t("connectedTitle");
      els.statusDesc.textContent = state.page === "webk"
        ? t("connectedDescK")
        : state.page === "weba"
          ? t("connectedDescA")
          : t("connectedDescOther");
    } else {
      els.statusTitle.textContent = t("disconnectedTitle");
      els.statusDesc.textContent = t("disconnectedDesc");
    }
    els.statusAction.hidden = status !== "disconnected";

    languageButtons.forEach(function (button) {
      var option = button.getAttribute("data-lang-option");
      var active = option === "auto"
        ? state.settings.language === "auto"
        : state.settings.language === option;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.disabled = !state.connected || state.checking;
    });

    var onCount = 0;
    settingInputs.forEach(function (input) {
      var key = input.getAttribute("data-setting");
      var checked = Boolean(state.settings[key]);
      if (checked) onCount++;
      input.checked = checked;
      input.disabled = !state.connected || state.checking;
      var row = input.closest(".option");
      if (row) row.classList.toggle("is-off", !checked);
    });
    els.activeCount.textContent = onCount === 3
      ? t("counterAll")
      : onCount === 0
        ? t("counterNone")
        : t("counterSome", { on: onCount });

    if (!state.totalTasks) {
      els.downloadsDesc.textContent = t("downloadsEmpty");
    } else if (state.activeTasks > 0) {
      els.downloadsDesc.textContent = t("downloadsActive", { active: state.activeTasks, total: state.totalTasks });
    } else {
      els.downloadsDesc.textContent = t("downloadsDone", { total: state.totalTasks });
    }
    els.taskBadge.hidden = !state.totalTasks;
    els.taskBadge.textContent = String(state.totalTasks);
    els.openPanelBtn.disabled = !state.connected || state.checking || !state.totalTasks;

    var version = manifestVersion();
    if (version) {
      els.version.textContent = "v" + version;
      els.versionPill.textContent = "v" + version;
    }
  }

  function showToast(message) {
    if (!message) return;
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove("is-visible");
    }, 2400);
  }

  function applyPageState(result) {
    if (!result || !result.settings) return false;
    state.connected = true;
    state.checking = false;
    state.page = typeof result.page === "string" ? result.page : "";
    state.settings = sanitizeSettings(result.settings);
    state.totalTasks = Math.max(Number(result.totalTasks) || 0, 0);
    state.activeTasks = Math.max(Number(result.activeTasks) || 0, 0);
    return true;
  }

  function sendToTab(tabId, type, payload) {
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        resolve(null);
      }, 1100);
      try {
        chrome.tabs.sendMessage(tabId, { __tms: "popup-request", type: type, payload: payload }, function (response) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          var lastError = chrome.runtime.lastError;
          if (lastError || !response || !response.ok) {
            resolve(null);
            return;
          }
          resolve(response.result != null ? response.result : {});
        });
      } catch (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    });
  }

  // Callback-based wrapper: Firefox's chrome.* namespace does not return promises.
  function queryTabs(query) {
    return new Promise(function (resolve) {
      try {
        chrome.tabs.query(query, function (tabs) {
          var lastError = chrome.runtime.lastError;
          resolve(lastError ? [] : (tabs || []));
        });
      } catch (err) {
        resolve([]);
      }
    });
  }

  function listTabs() {
    var seen = {};
    var list = [];
    function add(tabs) {
      (tabs || []).forEach(function (tab) {
        if (!tab || tab.id == null || seen[tab.id]) return;
        seen[tab.id] = true;
        list.push(tab);
      });
    }
    return queryTabs({ active: true, lastFocusedWindow: true })
      .then(function (active) {
        add(active);
        return queryTabs({});
      })
      .then(function (all) {
        add(all);
        return list;
      });
  }

  function request(type, payload) {
    if (typeof window.__TMS_POPUP_TRANSPORT__ === "function") {
      return Promise.resolve()
        .then(function () { return window.__TMS_POPUP_TRANSPORT__(type, payload); })
        .catch(function () { return null; });
    }
    return listTabs().then(function (tabs) {
      var index = 0;
      function next() {
        if (index >= tabs.length) return null;
        var tab = tabs[index++];
        return sendToTab(tab.id, type, payload).then(function (result) {
          if (result) return result;
          return next();
        });
      }
      return next();
    });
  }

  function refreshState() {
    return request("getState").then(function (result) {
      if (!applyPageState(result)) {
        state.checking = false;
        state.connected = false;
      }
      render();
    });
  }

  function queueSettings(patch) {
    state.settings = sanitizeSettings(assign({}, state.settings, patch));
    render();
    writeChain = writeChain.then(function () {
      if (!state.connected) {
        render();
        return;
      }
      return request("setSettings", patch).then(function (result) {
        if (applyPageState(result)) {
          render();
          return;
        }
        state.connected = false;
        render();
        showToast(t("toastSaveFailed"));
      });
    });
    return writeChain;
  }

  settingInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      if (!state.connected) {
        render();
        return;
      }
      var key = input.getAttribute("data-setting");
      if (SETTING_KEYS.indexOf(key) === -1) return;
      var patch = {};
      patch[key] = input.checked;
      queueSettings(patch);
    });
  });

  languageButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      if (!state.connected) return;
      var option = button.getAttribute("data-lang-option");
      var language = option === "ar" || option === "en" ? option : "auto";
      if (language === state.settings.language) return;
      queueSettings({ language: language });
    });
  });

  els.openPanelBtn.addEventListener("click", function () {
    if (els.openPanelBtn.disabled) return;
    els.openPanelBtn.disabled = true;
    request("openPanel").then(function (result) {
      if (result && result.opened) {
        if (result.state) applyPageState(result.state);
        render();
        showToast(t("toastPanelOpened"));
        setTimeout(function () { window.close(); }, 380);
        return;
      }
      if (result && result.state) applyPageState(result.state);
      render();
      showToast(result && result.reason === "empty" ? t("toastNoTasks") : t("toastPanelFailed"));
    });
  });

  render();
  refreshState();
})();
