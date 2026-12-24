/*
 * Telegram Media Saver - MAIN-world content script.
 * Adds download buttons to Telegram WebK and WebA media and runs an in-page
 * chunked downloader (no server-side queue).
 *
 * Download engine/UI baseline adapted from Neet-Nestor/Telegram-Media-Downloader (GPL-3.0-or-later).
 */
(function () {
  "use strict";

  const C = globalThis.TMS_CORE;
  if (!C || globalThis.__TMS_CONTENT_LOADED__) return;
  globalThis.__TMS_CONTENT_LOADED__ = true;

  const PANEL_ID = "tms-downloader-panel";
  const STYLE_ID = "tms-style";
  const DOWNLOAD_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v11"></path><path d="m7.5 10.5 4.5 4.5 4.5-4.5"></path><path d="M5 17.5v2.5h14v-2.5"></path></svg>';
  const GEAR_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 2h4l.6 3 2 1.2 2.9-.9 2 3.4-2.3 2v2.6l2.3 2-2 3.4-2.9-.9-2 1.2L14 22h-4l-.6-3-2-1.2-2.9.9-2-3.4 2.3-2v-2.6l-2.3-2 2-3.4 2.9.9 2-1.2Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';

  const nowMs = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
  const isElement = (node) => node && node.nodeType === 1;

  // ---------------------------------------------------------------------------
  // Settings and localization
  // ---------------------------------------------------------------------------

  function readLocalSettings() {
    let data = {};
    try {
      const raw = localStorage.getItem(C.SETTINGS_STORAGE_KEY);
      if (raw) data = JSON.parse(raw);
      if (!raw) {
        const legacy = localStorage.getItem(C.LEGACY_LANGUAGE_KEY);
        if (legacy) data.language = legacy;
      }
    } catch {
      data = {};
    }
    return C.sanitizeSettings(data);
  }

  let settings = readLocalSettings();
  let uiLanguage = C.resolveLanguage(settings.language, navigator.languages || [navigator.language || "en"]);
  let integerFormat = new Intl.NumberFormat(uiLanguage === "ar" ? "ar-u-nu-latn" : "en", { maximumFractionDigits: 0 });
  let decimalFormat = new Intl.NumberFormat(uiLanguage === "ar" ? "ar-u-nu-latn" : "en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const t = (key, params) => C.translate(uiLanguage, key, params);

  function saveLocalSettings() {
    try {
      localStorage.setItem(C.SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage can be disabled; settings still apply for this tab.
    }
  }

  function updateFormats() {
    const locale = uiLanguage === "ar" ? "ar-u-nu-latn" : "en";
    integerFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    decimalFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  function formatBytes(bytes) {
    const value = Math.max(Number(bytes) || 0, 0);
    const units = ["B", "KB", "MB", "GB", "TB"];
    let index = 0;
    let size = value;
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024;
      index++;
    }
    return `${(index ? decimalFormat : integerFormat).format(size)} ${units[index]}`;
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "";
    const total = Math.ceil(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = String(s).padStart(2, "0");
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
  }

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  const STYLE_TEXT = `
    #tms-downloader-panel {
      --tms-bg: #ffffff;
      --tms-fg: #16212c;
      --tms-muted: #586875;
      --tms-line: #d8e0e8;
      --tms-track: #e9eef3;
      --tms-accent: #1a6fc4;
      --tms-error: #b42318;
      box-sizing: border-box;
      position: fixed;
      right: max(12px, env(safe-area-inset-right));
      bottom: max(12px, env(safe-area-inset-bottom));
      width: min(350px, calc(100vw - 24px));
      max-height: calc(100vh - 24px);
      z-index: 2147483646;
      background: var(--tms-bg);
      color: var(--tms-fg);
      border: 1px solid var(--tms-line);
      border-radius: 14px;
      box-shadow: 0 10px 34px rgba(0, 0, 0, .22);
      font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      text-align: start;
      pointer-events: auto;
    }
    html.night #tms-downloader-panel,
    html.theme-dark #tms-downloader-panel,
    body.night #tms-downloader-panel,
    body.theme-dark #tms-downloader-panel {
      --tms-bg: #1f2a35;
      --tms-fg: #f2f5f8;
      --tms-muted: #b3c0cd;
      --tms-line: #41505f;
      --tms-track: #354452;
      --tms-accent: #7bb9ff;
      --tms-error: #ff9f97;
    }
    #tms-downloader-panel[hidden],
    #tms-downloader-panel [hidden] { display: none !important; }
    #tms-downloader-panel * { box-sizing: border-box; }
    #tms-downloader-panel p { margin: 0; }
    #tms-downloader-panel .tms-panel-heading,
    #tms-downloader-panel .tms-task-heading {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    #tms-downloader-panel .tms-panel-heading { padding: 10px 12px; flex-shrink: 0; }
    #tms-downloader-panel .tms-panel-title { min-width: 0; overflow-wrap: anywhere; font-weight: 700; }
    #tms-downloader-panel .tms-panel-tools { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
    #tms-downloader-panel .tms-language-setting { display: flex; align-items: center; gap: 8px; padding: 0 12px 10px; flex-shrink: 0; }
    #tms-downloader-panel .tms-language-setting label { flex: 1; min-width: 0; color: var(--tms-muted); overflow-wrap: anywhere; }
    #tms-downloader-panel select {
      width: 165px; max-width: 58%; min-width: 0; min-height: 32px; font: inherit; color: var(--tms-fg);
      background: var(--tms-bg); border: 1px solid var(--tms-line); border-radius: 7px; padding: 4px 6px;
    }
    #tms-downloader-panel .tms-task-list { min-height: 0; overflow-y: auto; max-height: 440px; overscroll-behavior: contain; }
    #tms-downloader-panel .tms-task { padding: 12px; border-top: 1px solid var(--tms-line); }
    #tms-downloader-panel .tms-filename {
      min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600;
    }
    #tms-downloader-panel button {
      appearance: none; -webkit-appearance: none; background: transparent; color: var(--tms-accent);
      border: 1px solid transparent; font: inherit; border-radius: 7px; padding: 5px 8px; min-height: 32px;
      cursor: pointer; flex-shrink: 0;
    }
    #tms-downloader-panel button:hover { background: var(--tms-track); }
    #tms-downloader-panel .tms-settings-toggle {
      display: inline-flex; align-items: center; justify-content: center; width: 32px; padding: 5px; color: var(--tms-muted);
    }
    #tms-downloader-panel .tms-settings-toggle:hover,
    #tms-downloader-panel .tms-settings-toggle[aria-expanded="true"] { color: var(--tms-fg); background: var(--tms-track); }
    #tms-downloader-panel button:focus-visible,
    #tms-downloader-panel select:focus-visible,
    #tms-downloader-panel .tms-task:focus-visible { outline: 2px solid var(--tms-accent); outline-offset: -2px; }
    #tms-downloader-panel button:disabled { opacity: .5; cursor: default; }
    #tms-downloader-panel [data-action="dismiss"] { color: var(--tms-muted); font-size: 20px; line-height: 1; padding: 2px 8px; }
    #tms-downloader-panel .tms-progress {
      position: relative; min-height: 24px; margin: 8px 0; background: var(--tms-track); border-radius: 7px; overflow: hidden;
    }
    #tms-downloader-panel .tms-progress > div { position: absolute; inset-inline-start: 0; top: 0; height: 100%; background: var(--tms-accent); opacity: .35; width: 0; }
    #tms-downloader-panel .tms-progress > p { position: relative; text-align: center; line-height: 1.5; padding: 3px 8px; overflow-wrap: anywhere; color: var(--tms-fg); }
    #tms-downloader-panel .tms-task-details { color: var(--tms-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    #tms-downloader-panel .tms-task-error { color: var(--tms-error); margin-top: 8px; overflow-wrap: anywhere; }
    #tms-downloader-panel .tms-task-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; margin-top: 4px; }
    #tms-downloader-panel .tms-task-state {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }
    #tms-downloader-panel [data-state="failed"] .tms-progress > div { background: var(--tms-error); }
    #tms-downloader-panel .tms-indeterminate > div { width: 35% !important; animation: tms-download-progress 1.4s infinite ease-in-out; }
    @keyframes tms-download-progress { from { inset-inline-start: -35%; } to { inset-inline-start: 100%; } }
    @media (prefers-reduced-motion: reduce) {
      #tms-downloader-panel .tms-indeterminate > div { animation: none; inset-inline-start: 32%; }
    }

    .tms-dl-btn {
      position: absolute !important;
      top: 8px !important;
      right: 8px !important;
      z-index: 30 !important;
      box-sizing: border-box !important;
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      width: 34px !important;
      height: 34px !important;
      min-width: 0 !important;
      min-height: 0 !important;
      padding: 0 !important;
      margin: 0 !important;
      border-radius: 999px !important;
      border: 1px solid rgba(255, 255, 255, .34) !important;
      background: rgba(15, 23, 42, .78) !important;
      color: #fff !important;
      box-shadow: 0 2px 10px rgba(0, 0, 0, .38) !important;
      cursor: pointer !important;
      opacity: .94 !important;
      transition: background .15s ease, transform .15s ease, opacity .15s ease !important;
      -webkit-appearance: none !important;
      appearance: none !important;
      font: inherit !important;
      line-height: 1 !important;
      text-transform: none !important;
      letter-spacing: normal !important;
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
    }
    .tms-dl-btn:hover {
      background: rgba(37, 99, 235, .96) !important;
      color: #fff !important;
      opacity: 1 !important;
      transform: translateY(-1px);
    }
    .tms-dl-btn:active { transform: translateY(0); }
    .tms-dl-btn:focus-visible { outline: 2px solid #93c5fd !important; outline-offset: 2px !important; }
    .tms-dl-btn svg { display: block !important; width: 18px !important; height: 18px !important; pointer-events: none !important; }
    .tms-dl-btn.tms-audio-btn,
    .tms-dl-btn.tms-doc-btn {
      width: 30px !important;
      height: 30px !important;
      top: 6px !important;
      right: 6px !important;
    }
    .tms-dl-btn.tms-audio-btn svg,
    .tms-dl-btn.tms-doc-btn svg { width: 16px !important; height: 16px !important; }
    .tms-dl-btn.tms-viewer-btn {
      position: static !important;
      top: auto !important;
      right: auto !important;
      z-index: auto !important;
      width: 38px !important;
      height: 38px !important;
      flex: 0 0 auto !important;
      border: 1px solid rgba(255, 255, 255, .28) !important;
      background: rgba(15, 23, 42, .58) !important;
      box-shadow: 0 2px 8px rgba(0, 0, 0, .25) !important;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
    }
    .tms-dl-btn.tms-viewer-btn:hover { background: rgba(37, 99, 235, .95) !important; }
    .tms-dl-btn.tms-control-btn { width: 34px !important; height: 34px !important; }

    .tms-toast {
      position: fixed;
      left: 50%;
      bottom: max(22px, env(safe-area-inset-bottom));
      transform: translateX(-50%);
      z-index: 2147483647;
      max-width: min(420px, calc(100vw - 32px));
      padding: 9px 14px;
      border-radius: 10px;
      background: rgba(17, 24, 39, .94);
      color: #fff;
      font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif;
      box-shadow: 0 6px 22px rgba(0, 0, 0, .32);
      direction: auto;
      pointer-events: none;
    }
  `;

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE_TEXT;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------

  let toastTimer = 0;
  function notifyUser(message) {
    if (!message) return;
    if (!document.body) return;
    let toast = document.querySelector(".tms-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "tms-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.dir = "auto";
    toast.textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast?.remove(); }, 2600);
  }

  // ---------------------------------------------------------------------------
  // Download manager and task panel
  // ---------------------------------------------------------------------------

  const cards = new Map();
  const pendingProgress = new Set();
  let progressTimer = 0;
  let panel = null;
  let panelTitle = null;
  let taskList = null;
  let panelToggle = null;
  let settingsToggle = null;
  let settingsBox = null;
  let languageSelect = null;

  function saveMediaBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    (document.body || document.documentElement).appendChild(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }

  const manager = C.createDownloadManager({
    getPicker() {
      if (typeof window.showSaveFilePicker !== "function") return null;
      if (window.top !== window) return null;
      return (options) => window.showSaveFilePicker(options);
    },
    saveBlob: saveMediaBlob,
    onChange: handleManagerChange,
  });

  function ensurePanel() {
    if (panel) return panel;
    ensureStyle();
    if (!document.body) return null;
    const section = document.createElement("section");
    section.id = PANEL_ID;
    section.hidden = true;
    section.dir = "ltr";
    section.innerHTML = `
      <div class="tms-panel-heading">
        <strong class="tms-panel-title"></strong>
        <div class="tms-panel-tools">
          <button class="tms-settings-toggle" type="button" aria-expanded="false" aria-controls="tms-download-settings">${GEAR_ICON}</button>
          <button class="tms-panel-toggle" type="button" aria-expanded="true" aria-controls="tms-task-list"></button>
        </div>
      </div>
      <div id="tms-download-settings" class="tms-language-setting" hidden>
        <label for="tms-download-language"></label>
        <select id="tms-download-language"></select>
      </div>
      <div id="tms-task-list" class="tms-task-list"></div>`;
    document.body.appendChild(section);
    panel = section;
    panelTitle = section.querySelector(".tms-panel-title");
    taskList = section.querySelector(".tms-task-list");
    panelToggle = section.querySelector(".tms-panel-toggle");
    settingsToggle = section.querySelector(".tms-settings-toggle");
    settingsBox = section.querySelector("#tms-download-settings");
    languageSelect = section.querySelector("#tms-download-language");

    for (const [value, label] of [["auto", ""], ...Object.entries(C.UI_LANGUAGES)]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      if (value !== "auto") option.lang = value;
      languageSelect.appendChild(option);
    }

    settingsToggle.onclick = () => setSettingsOpen(settingsBox.hidden);
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !settingsBox.hidden) {
        event.preventDefault();
        event.stopPropagation();
        setSettingsOpen(false);
      }
    });
    panelToggle.onclick = () => {
      taskList.hidden = !taskList.hidden;
      if (taskList.hidden) setSettingsOpen(false);
      updatePanelToggleText();
    };
    languageSelect.onchange = () => {
      const language = C.normalizeLanguagePreference(languageSelect.value);
      applySettings({ language });
    };
    document.addEventListener("click", (event) => {
      if (!panel || settingsBox.hidden) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!settingsBox.contains(target) && !settingsToggle.contains(target)) setSettingsOpen(false);
    });
    updateLanguage();
    return panel;
  }

  function setSettingsOpen(open) {
    if (!settingsBox || !settingsToggle) return;
    const returnFocus = !open && settingsBox.contains(document.activeElement);
    settingsBox.hidden = !open;
    settingsToggle.setAttribute("aria-expanded", String(open));
    if (open) languageSelect?.focus();
    else if (returnFocus && panel && !panel.hidden) settingsToggle.focus();
  }

  function updatePanelToggleText() {
    if (!panelToggle || !taskList) return;
    panelToggle.textContent = taskList.hidden ? t("show") : t("hide");
    panelToggle.setAttribute("aria-expanded", String(!taskList.hidden));
  }

  function updatePanel() {
    if (!panel) return;
    const tasks = manager.getTasks();
    panel.hidden = tasks.length === 0;
    if (panel.hidden) {
      setSettingsOpen(false);
      return;
    }
    const active = tasks.filter((task) => !task.finished).length;
    if (panelTitle) {
      panelTitle.textContent = active
        ? t("downloadsCount", { count: integerFormat.format(active) })
        : t("downloads");
    }
    updatePanelToggleText();
  }

  function createCard(task) {
    const card = document.createElement("div");
    card.className = "tms-task";
    card.id = "tms-task-" + task.id;
    card.dataset.taskId = task.id;
    card.tabIndex = -1;
    card.innerHTML = `
      <div class="tms-task-heading">
        <p class="tms-filename" dir="auto"></p>
        <button type="button" data-action="dismiss">&times;</button>
      </div>
      <span class="tms-task-state" role="status" aria-live="polite"></span>
      <div class="tms-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100"><div></div><p></p></div>
      <p class="tms-task-details" dir="auto"></p>
      <p class="tms-task-error" dir="auto"></p>
      <div class="tms-task-actions">
        <button type="button" data-action="cancel"></button>
        <button type="button" data-action="retry" hidden></button>
      </div>`;
    card.querySelector('[data-action="dismiss"]').addEventListener("click", () => manager.dismiss(task.id));
    card.querySelector('[data-action="cancel"]').addEventListener("click", () => manager.cancel(task.id));
    card.querySelector('[data-action="retry"]').addEventListener("click", () => manager.retry(task.id));
    cards.set(task.id, card);
    return card;
  }

  function renderTask(task) {
    const card = cards.get(task.id);
    if (!card) return;
    card.dataset.state = task.state;
    const label = t(task.state);
    const filename = card.querySelector(".tms-filename");
    if (filename.textContent !== task.fileName) filename.textContent = task.fileName;
    filename.title = task.fileName;
    const stateEl = card.querySelector(".tms-task-state");
    if (stateEl.textContent !== label) stateEl.textContent = label;

    const progress = card.querySelector(".tms-progress");
    progress.setAttribute("aria-label", t("progress"));
    progress.setAttribute("aria-valuetext", label);
    const percent = task.total && task.total > 0
      ? Math.min(100, Math.floor((task.received * 100) / task.total))
      : null;
    const indeterminate = task.state === "downloading" && percent == null;
    progress.classList.toggle("tms-indeterminate", indeterminate);
    if (percent == null) progress.removeAttribute("aria-valuenow");
    else progress.setAttribute("aria-valuenow", String(percent));
    progress.querySelector("div").style.width = (percent ?? 0) + "%";
    progress.querySelector("p").textContent =
      task.state === "downloading" && percent != null ? `${integerFormat.format(percent)}%` : label;

    let details = formatBytes(task.received);
    if (task.total != null && task.total > 0) details += ` / ${formatBytes(task.total)}`;
    if (task.state === "downloading" && task.received > 0) {
      const elapsed = Math.max((nowMs() - task.startedAt) / 1000, 0.05);
      const speed = task.received / elapsed;
      details += ` · ${t("rate", { speed: formatBytes(speed) })}`;
      if (task.total && task.total > task.received && speed > 0) {
        const eta = formatDuration((task.total - task.received) / speed);
        if (eta) details += ` · ${t("remaining", { time: eta })}`;
      }
    }
    const detailsEl = card.querySelector(".tms-task-details");
    if (detailsEl.textContent !== details) detailsEl.textContent = details;

    const errorEl = card.querySelector(".tms-task-error");
    const errorText = task.error ? C.formatDownloadError(task.error, uiLanguage) : "";
    errorEl.textContent = errorText;
    errorEl.hidden = !errorText;

    const dismiss = card.querySelector('[data-action="dismiss"]');
    dismiss.hidden = !task.finished;
    dismiss.setAttribute("aria-label", t("dismiss"));
    dismiss.title = t("dismiss");

    const cancel = card.querySelector('[data-action="cancel"]');
    cancel.textContent = t("cancel");
    cancel.hidden = task.finished;
    cancel.disabled = task.state === "saving";

    const retry = card.querySelector('[data-action="retry"]');
    retry.textContent = t("retry");
    retry.hidden = !["failed", "cancelled"].includes(task.state);
  }

  function scheduleProgressRender(task) {
    pendingProgress.add(task.id);
    if (progressTimer) return;
    progressTimer = setTimeout(() => {
      progressTimer = 0;
      const ids = Array.from(pendingProgress);
      pendingProgress.clear();
      for (const id of ids) {
        const task = manager.getTask(id);
        if (task) renderTask(task);
      }
    }, 80);
  }

  function removeCard(id) {
    pendingProgress.delete(id);
    const card = cards.get(id);
    if (card) card.remove();
    cards.delete(id);
    updatePanel();
  }

  function handleManagerChange(task, event) {
    if (!ensurePanel()) return;
    if (event === "created") {
      let card = cards.get(task.id);
      if (!card) card = createCard(task);
      taskList.prepend(card);
      taskList.hidden = false;
      renderTask(task);
      updatePanel();
      return;
    }
    if (event === "dismiss") {
      removeCard(task.id);
      return;
    }
    if (event === "focus") {
      const card = cards.get(task.id);
      if (card) {
        card.scrollIntoView({ block: "nearest" });
        card.focus({ preventScroll: true });
      }
      return;
    }
    if (event === "progress") {
      scheduleProgressRender(task);
      return;
    }
    // "state" / "finish"
    pendingProgress.delete(task.id);
    renderTask(task);
    updatePanel();
  }

  function localizeButtons(root = document) {
    root.querySelectorAll(".tms-dl-btn[data-tms-label]").forEach((button) => {
      const label = t(button.dataset.tmsLabel || "download");
      if (button.title !== label) button.title = label;
      if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
      if (button.lang !== uiLanguage) button.lang = uiLanguage;
    });
  }

  function updateLanguage() {
    uiLanguage = C.resolveLanguage(settings.language, navigator.languages || [navigator.language || "en"]);
    updateFormats();
    if (panel) {
      panel.lang = uiLanguage;
      panel.dir = uiLanguage === "ar" ? "rtl" : "ltr";
      panel.setAttribute("aria-label", t("mediaDownloads"));
      settingsToggle.title = t("settings");
      settingsToggle.setAttribute("aria-label", t("settings"));
      settingsBox.querySelector("label").textContent = t("language");
      languageSelect.querySelector('[value="auto"]').textContent = t("automatic");
      languageSelect.value = settings.language;
    }
    localizeButtons();
    for (const [id, card] of cards) {
      const task = manager.getTask(id);
      if (task) renderTask(task);
      else card.remove();
    }
    updatePanel();
  }

  function applySettings(next, opts = {}) {
    const before = settings;
    const clean = C.sanitizeSettings({ ...settings, ...next });
    settings = clean;
    saveLocalSettings();
    updateLanguage();
    if (before.inlineButtons !== clean.inlineButtons ||
        before.documentButtons !== clean.documentButtons ||
        before.viewerButtons !== clean.viewerButtons) {
      syncVisibility();
    }
    if (opts.refresh !== false) scheduleRefresh();
  }

  function syncVisibility() {
    if (!settings.inlineButtons) removeButtons(".tms-inline-btn, .tms-audio-btn");
    if (!settings.documentButtons) removeButtons(".tms-doc-btn");
    if (!settings.viewerButtons) removeButtons(".tms-viewer-btn");
  }

  function removeButtons(selector) {
    document.querySelectorAll(selector).forEach((button) => button.remove());
  }

  // ---------------------------------------------------------------------------
  // Telegram Web detection and source resolution
  // ---------------------------------------------------------------------------

  const isWebK = () => location.hostname === "webk.telegram.org" ||
    location.pathname.startsWith("/k/") || location.pathname === "/k";
  const isWebA = () => location.hostname === "webz.telegram.org" ||
    location.pathname.startsWith("/a/") || location.pathname === "/a";

  function isInSpecialViewer(el) {
    return Boolean(el.closest(".media-viewer-whole, #stories-viewer, #MediaViewer, #StoryViewer, #tms-downloader-panel, .tms-panel"));
  }

  function sourceFromWebKDoc(doc) {
    const options = C.buildWebKDocumentDownloadOptions(doc);
    if (!options) return null;
    const kind = C.getDocumentKind(doc);
    return {
      url: C.buildStreamUrl(options),
      kind,
      fileName: doc.file_name || undefined,
      mimeType: doc.mime_type || options.mimeType,
      totalSize: options.size,
      validateMime: true,
      whole: false,
    };
  }

  function parseDatasetInt(value) {
    if (typeof value === "number") return Number.isSafeInteger(value) ? value : null;
    const text = String(value ?? "").trim();
    if (!/^-?\d+$/.test(text)) return null;
    const number = Number(text);
    return Number.isSafeInteger(number) ? number : null;
  }

  function getWebKMessageFromApi(peerId, mid) {
    if (peerId == null || mid == null) return null;
    const api = globalThis.apiManagerProxy;
    if (!api) return null;
    try {
      if (typeof api.getMessageByPeer === "function") {
        const message = api.getMessageByPeer(peerId, mid);
        if (message) return message;
      }
    } catch {
      // Fall through to direct mirror reads.
    }
    if (typeof api.getMessageFromStorage === "function") {
      for (const suffix of ["history", "logs", "scheduled", "welcome"]) {
        try {
          const message = api.getMessageFromStorage(`${peerId}_${suffix}`, mid);
          if (message) return message;
        } catch {
          // Try the next storage.
        }
      }
    }
    return null;
  }

  function getWebKMessageFromDom(el) {
    const midNode = el?.closest?.("[data-mid]");
    if (!midNode) return null;
    const mid = parseDatasetInt(midNode.dataset?.mid);
    const peerNode = midNode.closest?.("[data-peer-id]") || el.closest?.("[data-peer-id]");
    const peerId = parseDatasetInt(peerNode?.dataset?.peerId);
    if (mid == null || peerId == null) return null;
    return getWebKMessageFromApi(peerId, mid);
  }

  // Finds the message object for a WebK media DOM node:
  // direct Telegram expandos first, then the synchronous page API by data-mid/data-peer-id,
  // and only then the bubble message when its mid matches the nearest data-mid.
  function getWebKMessageForElement(el) {
    if (!el) return null;
    const docRow = el.closest?.(".document");
    if (docRow && docRow.message) return docRow.message;
    const audioEl = el.closest?.("audio-element");
    if (audioEl && audioEl.message) return audioEl.message;
    const round = el.closest?.(".media-round");
    if (round && round.message) return round.message;
    const fromDom = getWebKMessageFromDom(el);
    if (fromDom) return fromDom;
    const bubble = el.closest?.(".bubble");
    const bubbleMessage = bubble && bubble.message;
    if (!bubbleMessage) return null;
    const midNode = el.closest?.("[data-mid]");
    if (midNode && bubbleMessage.mid != null && String(bubbleMessage.mid) === String(midNode.dataset?.mid)) {
      return bubbleMessage;
    }
    return null;
  }

  // WebK photos are object URLs (blob:) whose stream/ route is not available in appDocsManager.
  // Download the blob URL directly; the message only supplies a stable display filename.
  function buildWebKPhotoSource(img, message) {
    const url = C.getMediaSource(img);
    if (!url) return null;
    const photo = C.getMessagePhoto(message);
    const fileName = photo && photo.id != null ? `photo-${photo.id}.jpg` : "photo.jpg";
    return { url, kind: "image", fileName, whole: true };
  }

  const IMAGE_URL_RE = /\.(?:jpe?g|png|webp|gif|avif|bmp)(?:[?#]|$)/i;

  // Resolves the real media URL from a mounted WebK <video> when message metadata is unavailable.
  // Prefers the active media URL, then src, then <source> children, and never accepts an image
  // poster/thumbnail (blob: URLs without an extension are allowed).
  function resolveWebKVideoElement(video) {
    if (!video) return null;
    const candidates = [];
    const current = typeof video.currentSrc === "string" ? video.currentSrc : "";
    if (current) candidates.push(current);
    const src = typeof video.src === "string" ? video.src : "";
    if (src) candidates.push(src);
    for (const source of video.querySelectorAll?.("source") || []) {
      const value = source?.src || source?.getAttribute?.("src") || "";
      if (value) candidates.push(String(value));
    }
    const url = candidates.find((candidate) => candidate && !IMAGE_URL_RE.test(candidate));
    return url ? { url, kind: "video" } : null;
  }

  function sourceFromWebKDocumentMessage(message) {
    const doc = C.getPreferredMessageDocument(message);
    if (!doc) return null;
    return sourceFromWebKDoc(doc);
  }

  function sourceFromWebKPosterVideo(el) {
    const scope = el?.closest?.(".album-item, .attachment.media-container, .bubble") || el;
    const video = scope === el ? el : scope?.querySelector?.("video.media-video, video");
    return resolveWebKVideoElement(video);
  }

  function resolveWebKMedia(el, type) {
    if (!el) return null;
    if (type === "document") {
      const row = el.closest?.(".document") || el;
      const message = row.message || getWebKMessageForElement(row);
      let doc = C.getPreferredMessageDocument(message);
      if (!doc) doc = row.doc || C.getMessageDocument(message);
      return doc ? sourceFromWebKDoc(doc) : null;
    }
    if (type === "photo") {
      const img = el.tagName === "IMG" ? el : el.querySelector?.("img.media-photo, img.thumbnail, img");
      const message = getWebKMessageForElement(el);
      // WebK renders a video's preview as img.media-photo and usually does not mount the
      // <video> element until playback (album videos always start as posters). Resolve the
      // message document through stream/ instead of downloading the poster JPEG as photo.jpg.
      const documentSource = sourceFromWebKDocumentMessage(message);
      if (documentSource) return documentSource;
      const bubble = el.closest?.(".bubble");
      if (bubble?.classList?.contains("video") || bubble?.classList?.contains("round")) {
        // A video bubble with no resolvable document: try the player, never the poster blob.
        return sourceFromWebKPosterVideo(el);
      }
      return buildWebKPhotoSource(img, message);
    }
    if (type === "audio") {
      const audioEl = el.closest?.("audio-element") || el;
      const message = audioEl.message || getWebKMessageForElement(audioEl);
      const doc = C.getPreferredMessageDocument(message);
      if (doc) {
        const source = sourceFromWebKDoc(doc);
        if (source) return source;
      }
      const url = C.getMediaSource(audioEl.audio || audioEl.querySelector?.("audio"));
      return url ? { url, kind: "audio" } : null;
    }
    // video (including GIF and round video)
    const video = el.tagName === "VIDEO" ? el : el.querySelector?.("video");
    const message = getWebKMessageForElement(el);
    const documentSource = sourceFromWebKDocumentMessage(message);
    if (documentSource) return documentSource;
    return resolveWebKVideoElement(video);
  }

  let lastMessageContext = null;

  function captureMessageContext(event) {
    const target = isElement(event.target) ? event.target : null;
    if (!target) return;
    if (target.closest(".tms-dl-btn, #tms-downloader-panel, .tms-toast")) return;
    // Clicking inside the viewer must not wipe the context captured when it was opened.
    if (target.closest(".media-viewer-whole, #stories-viewer, #MediaViewer, #StoryViewer")) return;
    if (!isWebK()) {
      lastMessageContext = null;
      return;
    }
    const message = getWebKMessageForElement(target);
    lastMessageContext = message ? { message, ts: nowMs() } : null;
  }

  function getRecentMessageContext() {
    if (!lastMessageContext || !lastMessageContext.message) return null;
    if (nowMs() - lastMessageContext.ts > 30000) return null;
    return lastMessageContext.message;
  }

  function getWebKViewerTargetMessage() {
    try {
      const viewer = globalThis.appMediaViewer;
      const target = viewer && viewer.target;
      if (target && target.message && typeof target.message === "object") return target.message;
      const peerId = parseDatasetInt(target?.peerId);
      const mid = parseDatasetInt(target?.mid);
      if (peerId != null && mid != null) return getWebKMessageFromApi(peerId, mid);
    } catch {
      // Internal viewer API shape can change; fall back to captured context and media src.
    }
    return null;
  }

  function isWebKViewerVideoDoc(doc) {
    if (!doc) return false;
    const type = String(doc.type || "").toLowerCase();
    const mime = String(doc.mime_type || "").toLowerCase();
    return type === "video" || type === "gif" || type === "round" ||
      mime.startsWith("video/") || mime === "image/gif";
  }

  function resolveWebKViewerSource() {
    const viewer = document.querySelector(".media-viewer-whole");
    if (!viewer) return null;
    const aspecter = viewer.querySelector(".media-viewer-movers .media-viewer-aspecter") ||
      viewer.querySelector(".media-viewer-aspecter") || viewer;
    const video = aspecter.querySelector("video");
    const img = aspecter.querySelector("img.thumbnail") ||
      aspecter.querySelector("img.media-photo, img");
    const targetMessage = getWebKViewerTargetMessage();
    const contextMessage = getRecentMessageContext();
    const messages = targetMessage ? [targetMessage] : [];
    if (contextMessage && contextMessage !== targetMessage) messages.push(contextMessage);

    if (video) {
      for (const message of messages) {
        const doc = C.getPreferredMessageDocument(message);
        if (!doc || !isWebKViewerVideoDoc(doc)) continue;
        const source = sourceFromWebKDoc(doc);
        if (source) return source;
      }
      return resolveWebKVideoElement(video);
    }
    if (img) {
      for (const message of messages) {
        const doc = C.getPreferredMessageDocument(message);
        if (!doc || !isWebKViewerVideoDoc(doc)) continue;
        // A video viewer can show the poster <img> before the player mounts.
        const source = sourceFromWebKDoc(doc);
        if (source) return source;
      }
      return buildWebKPhotoSource(img, targetMessage || contextMessage);
    }
    return null;
  }

  function resolveWebKStorySource() {
    const container = document.getElementById("stories-viewer");
    if (!container) return null;
    const video = container.querySelector("video.media-video") ||
      container.querySelector(".media-viewer-aspecter video") || container.querySelector("video");
    const videoSource = resolveWebKVideoElement(video);
    if (videoSource) return videoSource;
    // A mounted video player without a loaded source is a video story still buffering:
    // never fall back to its poster/cover image.
    if (video) return null;
    const images = container.querySelectorAll("img.media-photo");
    const img = images[images.length - 1] || container.querySelector(".media-viewer-aspecter img");
    const imageUrl = C.getMediaSource(img);
    return imageUrl ? { url: imageUrl, kind: "image" } : null;
  }

  function resolvePinnedSource() {
    const pinned = document.querySelector(".pinned-audio");
    const mid = pinned?.getAttribute("data-mid");
    if (!mid) return null;
    const peer = pinned.getAttribute("data-peer-id");
    const candidates = Array.from(document.querySelectorAll("audio-element")).filter((el) =>
      el.closest(".bubble") && el.getAttribute("data-mid") === mid &&
      (!peer || el.closest("[data-peer-id]")?.getAttribute("data-peer-id") === peer)
    );
    const element = candidates.length === 1
      ? candidates[0]
      : (candidates.find((el) => el.audio && !el.audio.paused) || candidates[0]);
    if (!element) return null;
    const doc = C.getPreferredMessageDocument(element.message || getWebKMessageForElement(element));
    if (doc) {
      const source = sourceFromWebKDoc(doc);
      if (source) return source;
    }
    const url = C.getMediaSource(element.audio);
    return url ? { url, kind: element.audio?.tagName === "AUDIO" ? "audio" : "video" } : null;
  }

  function resolveWebAInlineVideo(container) {
    const video = container.querySelector("video.full-media") || container.querySelector("video");
    const url = C.getMediaSource(video);
    return url ? { url, kind: "video" } : null;
  }

  function resolveWebAInlinePhoto(container) {
    const img = container.querySelector("img.full-media") || container.querySelector("img");
    const url = C.getMediaSource(img);
    return url ? { url, kind: "image" } : null;
  }

  function resolveWebAViewerSource() {
    const media = document.querySelector("#MediaViewer .MediaViewerSlide--active");
    if (!media) return null;
    const video = media.querySelector(".VideoPlayer video");
    const videoUrl = C.getMediaSource(video);
    if (videoUrl) return { url: videoUrl, kind: "video" };
    const image = media.querySelector(".MediaViewerContent > div > img") ||
      media.querySelector(".MediaViewerContent img");
    const imageUrl = C.getMediaSource(image);
    return imageUrl ? { url: imageUrl, kind: "image" } : null;
  }

  function resolveWebAStorySource() {
    const story = document.getElementById("StoryViewer");
    if (!story) return null;
    const video = story.querySelector("video");
    const videoUrl = C.getMediaSource(video);
    if (videoUrl) return { url: videoUrl, kind: "video" };
    // A video story that still shows its cover while buffering must not save the cover.
    if (video) return null;
    const images = story.querySelectorAll("img.PVZ8TOWS");
    const img = images[images.length - 1] || story.querySelector(".media-viewer-aspecter img");
    const imageUrl = C.getMediaSource(img);
    return imageUrl ? { url: imageUrl, kind: "image" } : null;
  }

  // ---------------------------------------------------------------------------
  // Button creation and placement
  // ---------------------------------------------------------------------------

  function runDownload(source) {
    if (!source || !source.url) {
      notifyUser(t("errorNoSource"));
      return;
    }
    try {
      manager.download(source).catch((error) => console.error("[TMS] download failed", error));
    } catch (error) {
      console.error("[TMS] download start failed", error);
      notifyUser(C.formatDownloadError(error, uiLanguage));
    }
  }

  function stopEvent(event) {
    event.stopPropagation();
  }

  function createActionButton({ className, labelKey, resolver }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tms-dl-btn " + className;
    button.dataset.tmsLabel = labelKey;
    button.draggable = false;
    button.innerHTML = DOWNLOAD_ICON;
    const label = t(labelKey);
    button.title = label;
    button.setAttribute("aria-label", label);
    button.lang = uiLanguage;
    button.addEventListener("pointerdown", stopEvent);
    button.addEventListener("mousedown", stopEvent);
    button.addEventListener("keydown", stopEvent);
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const source = resolver();
      if (!source) {
        notifyUser(t("errorNoSource"));
        return;
      }
      runDownload(source);
    });
    return button;
  }

  function ensurePositioned(host) {
    try {
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
    } catch {
      // Ignore detached/hidden nodes.
    }
  }

  function hasDirectButton(host, selector = ".tms-dl-btn") {
    for (const child of host.children) {
      if (child.matches?.(selector)) return true;
    }
    return false;
  }

  function appendButton(host, button) {
    if (!host) return false;
    if (hasDirectButton(host)) return false;
    ensurePositioned(host);
    host.appendChild(button);
    return true;
  }

  // ---------------------------------------------------------------------------
  // WebK injection
  // ---------------------------------------------------------------------------

  function getWebKMediaHost(el) {
    const album = el.closest(".album-item");
    if (album) return album;
    const round = el.closest(".media-round");
    if (round) return round;
    const attachment = el.closest(".attachment.media-container");
    if (attachment) return attachment;
    return el.closest(".bubble") || el.parentElement;
  }

  function refreshWebKInline() {
    // Videos (including GIFs and round video notes).
    document.querySelectorAll("video.media-video").forEach((video) => {
      if (isInSpecialViewer(video) || !video.closest(".bubble")) return;
      const host = getWebKMediaHost(video);
      if (!host || hasDirectButton(host)) return;
      appendButton(host, createActionButton({
        className: "tms-inline-btn",
        labelKey: "downloadInline",
        resolver: () => resolveWebKMedia(video, "video"),
      }));
    });

    // Photos.
    document.querySelectorAll(".bubble img.media-photo").forEach((img) => {
      if (isInSpecialViewer(img)) return;
      const host = getWebKMediaHost(img);
      if (!host || hasDirectButton(host)) return;
      appendButton(host, createActionButton({
        className: "tms-inline-btn",
        labelKey: "downloadInline",
        resolver: () => resolveWebKMedia(img, "photo"),
      }));
    });

    // Audio and voice rows (audio-element custom element with .message/.audio).
    document.querySelectorAll("audio-element").forEach((el) => {
      if (isInSpecialViewer(el) || !el.closest(".bubble")) return;
      if (!el.message && !el.dataset?.mid && !el.querySelector("audio")) return;
      if (hasDirectButton(el)) return;
      appendButton(el, createActionButton({
        className: "tms-inline-btn tms-audio-btn",
        labelKey: "downloadInline",
        resolver: () => resolveWebKMedia(el, "audio"),
      }));
    });
  }

  function refreshWebKDocuments() {
    document.querySelectorAll(".document").forEach((row) => {
      if (isInSpecialViewer(row)) return;
      if (!row.doc && !row.message && !getWebKMessageForElement(row)) return;
      if (hasDirectButton(row)) return;
      appendButton(row, createActionButton({
        className: "tms-doc-btn",
        labelKey: "downloadFile",
        resolver: () => resolveWebKMedia(row, "document"),
      }));
    });
  }

  function refreshWebKPinned() {
    const pinned = document.querySelector(".pinned-audio");
    const utils = pinned?.querySelector(".pinned-container-wrapper-utils");
    if (!utils || hasDirectButton(utils)) return;
    appendButton(utils, createActionButton({
      className: "tms-viewer-btn tms-pinned-btn",
      labelKey: "downloadCurrent",
      resolver: resolvePinnedSource,
    }));
  }

  function refreshWebKViewer() {
    refreshWebKPinned();

    const stories = document.getElementById("stories-viewer");
    if (stories) {
      const places = [
        stories.querySelector("[class*='_ViewerStoryHeaderRight']"),
        stories.querySelector("[class*='_ViewerStoryFooterRight']"),
      ].filter(Boolean);
      for (const place of places) {
        if (place.querySelector(".tms-viewer-btn")) continue;
        const button = createActionButton({
          className: "tms-viewer-btn tms-story-btn",
          labelKey: "downloadCurrent",
          resolver: resolveWebKStorySource,
        });
        place.prepend(button);
      }
    }

    const viewer = document.querySelector(".media-viewer-whole");
    if (!viewer) return;
    const buttons = viewer.querySelector(".media-viewer-topbar .media-viewer-buttons");
    if (!buttons || buttons.querySelector(".tms-viewer-btn")) return;
    const aspecter = viewer.querySelector(".media-viewer-movers .media-viewer-aspecter") ||
      viewer.querySelector(".media-viewer-aspecter");
    if (!aspecter) return;
    const button = createActionButton({
      className: "tms-viewer-btn",
      labelKey: "downloadCurrent",
      resolver: resolveWebKViewerSource,
    });
    buttons.prepend(button);
  }

  // ---------------------------------------------------------------------------
  // WebA injection
  // ---------------------------------------------------------------------------

  function refreshWebAInline() {
    document.querySelectorAll('[data-testid="message-video"]').forEach((container) => {
      if (isInSpecialViewer(container)) return;
      if (hasDirectButton(container)) return;
      const video = container.querySelector("video.full-media") || container.querySelector("video");
      if (!C.getMediaSource(video)) return;
      appendButton(container, createActionButton({
        className: "tms-inline-btn",
        labelKey: "downloadInline",
        resolver: () => resolveWebAInlineVideo(container),
      }));
    });

    document.querySelectorAll(".RoundVideo").forEach((container) => {
      if (isInSpecialViewer(container)) return;
      if (hasDirectButton(container)) return;
      const video = container.querySelector("video.full-media") || container.querySelector("video");
      if (!C.getMediaSource(video)) return;
      appendButton(container, createActionButton({
        className: "tms-inline-btn",
        labelKey: "downloadInline",
        resolver: () => resolveWebAInlineVideo(container),
      }));
    });

    document.querySelectorAll('[data-testid="message-photo"]').forEach((container) => {
      if (isInSpecialViewer(container)) return;
      if (hasDirectButton(container)) return;
      const img = container.querySelector("img.full-media") || container.querySelector("img");
      if (!C.getMediaSource(img)) return;
      appendButton(container, createActionButton({
        className: "tms-inline-btn",
        labelKey: "downloadInline",
        resolver: () => resolveWebAInlinePhoto(container),
      }));
    });
  }

  function refreshWebAViewer() {
    const story = document.getElementById("StoryViewer");
    if (story) {
      const header = story.querySelector(".GrsJNw3y") || story.querySelector(".DropdownMenu")?.parentNode;
      if (header && !header.querySelector(".tms-viewer-btn")) {
        header.prepend(createActionButton({
          className: "tms-viewer-btn tms-story-btn",
          labelKey: "downloadCurrent",
          resolver: resolveWebAStorySource,
        }));
      }
    }

    const viewer = document.getElementById("MediaViewer");
    if (!viewer) return;
    const media = viewer.querySelector(".MediaViewerSlide--active");
    const actions = viewer.querySelector(".MediaViewerActions");
    if (!media || !actions) return;
    const video = media.querySelector(".VideoPlayer video");
    const img = media.querySelector(".MediaViewerContent > div > img") ||
      media.querySelector(".MediaViewerContent img");
    if (!C.getMediaSource(video) && !C.getMediaSource(img)) return;

    if (!actions.querySelector(".tms-viewer-btn")) {
      actions.prepend(createActionButton({
        className: "tms-viewer-btn",
        labelKey: "downloadCurrent",
        resolver: resolveWebAViewerSource,
      }));
    }

    const controls = media.querySelector(".VideoPlayerControls .buttons");
    if (video && controls && !controls.querySelector(".tms-viewer-btn")) {
      const button = createActionButton({
        className: "tms-viewer-btn tms-control-btn",
        labelKey: "downloadCurrent",
        resolver: resolveWebAViewerSource,
      });
      const spacer = controls.querySelector(".spacer");
      if (spacer) spacer.after(button);
      else controls.appendChild(button);
    }
  }

  // ---------------------------------------------------------------------------
  // Refresh loop
  // ---------------------------------------------------------------------------

  let refreshTimer = 0;
  let lastRefreshAt = -Infinity;

  function refreshAll() {
    lastRefreshAt = nowMs();
    ensurePanel();
    try {
      if (isWebK()) {
        if (settings.inlineButtons) refreshWebKInline();
        if (settings.documentButtons) refreshWebKDocuments();
        if (settings.viewerButtons) refreshWebKViewer();
      } else if (isWebA()) {
        if (settings.inlineButtons) refreshWebAInline();
        if (settings.viewerButtons) refreshWebAViewer();
      }
    } catch (error) {
      console.error("[TMS] refresh failed", error);
    }
  }

  function scheduleRefresh() {
    if (refreshTimer) return;
    const delay = Math.max(0, 120 - (nowMs() - lastRefreshAt));
    refreshTimer = setTimeout(() => {
      refreshTimer = 0;
      if (document.body) refreshAll();
    }, delay);
  }

  function observeDom() {
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        const target = isElement(record.target) ? record.target : record.target.parentElement;
        if (target && target.closest && target.closest("#tms-downloader-panel, .tms-toast")) continue;
        scheduleRefresh();
        return;
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "class", "style"],
    });
    setInterval(() => {
      if (!document.hidden) refreshAll();
    }, 1800);
    document.addEventListener("visibilitychange", scheduleRefresh);
  }

  // ---------------------------------------------------------------------------
  // Toolbar popup bridge (MAIN world side)
  // ---------------------------------------------------------------------------

  function getPopupState() {
    const tasks = manager.getTasks();
    return {
      settings: { ...settings },
      page: isWebK() ? "webk" : isWebA() ? "weba" : "other",
      totalTasks: tasks.length,
      activeTasks: tasks.filter((task) => !task.finished).length,
    };
  }

  function openPopupPanel() {
    const state = getPopupState();
    if (!state.totalTasks) return { opened: false, reason: "empty", state };
    if (!ensurePanel() || !panel) return { opened: false, reason: "unavailable", state };
    panel.hidden = false;
    if (taskList) taskList.hidden = false;
    setSettingsOpen(false);
    updatePanelToggleText();
    updatePanel();
    try {
      panel.scrollIntoView({ block: "nearest" });
    } catch {
      // Older browsers may not support scrollIntoView options.
    }
    return { opened: true, state: getPopupState() };
  }

  function handlePopupRequest(type, payload) {
    if (type === "getState") return { ok: true, result: getPopupState() };
    if (type === "setSettings") {
      const patch = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
      const safePatch = {};
      if (Object.prototype.hasOwnProperty.call(patch, "inlineButtons")) safePatch.inlineButtons = patch.inlineButtons;
      if (Object.prototype.hasOwnProperty.call(patch, "viewerButtons")) safePatch.viewerButtons = patch.viewerButtons;
      if (Object.prototype.hasOwnProperty.call(patch, "documentButtons")) safePatch.documentButtons = patch.documentButtons;
      if (Object.prototype.hasOwnProperty.call(patch, "language")) safePatch.language = patch.language;
      applySettings(safePatch);
      return { ok: true, result: getPopupState() };
    }
    if (type === "openPanel") return { ok: true, result: openPopupPanel() };
    return { ok: false, error: "unknown-type" };
  }

  function handleBridgeMessage(event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.__tms !== "bridge-request") return;
    let response;
    try {
      response = handlePopupRequest(data.type, data.payload);
    } catch (error) {
      response = { ok: false, error: String((error && error.message) || error) };
    }
    window.postMessage({
      __tms: "bridge-response",
      id: data.id,
      ok: Boolean(response && response.ok),
      result: response && response.result,
      error: response && response.error,
    }, "*");
  }

  // ---------------------------------------------------------------------------
  // Startup
  // ---------------------------------------------------------------------------

  function start() {
    ensureStyle();
    ensurePanel();
    updateLanguage();
    document.addEventListener("click", captureMessageContext, true);
    observeDom();
    refreshAll();

    window.addEventListener("storage", (event) => {
      if (event.key === null || event.key === C.SETTINGS_STORAGE_KEY) {
        const next = readLocalSettings();
        if (JSON.stringify(next) !== JSON.stringify(settings)) applySettings(next, { refresh: false });
      }
    });
  }

  window.addEventListener("message", handleBridgeMessage);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
