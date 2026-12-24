/*
 * Telegram Media Saver - toolbar popup bridge (ISOLATED world).
 *
 * MAIN-world content scripts cannot receive chrome.runtime messages, so this tiny
 * relay forwards popup requests (getState / setSettings / openPanel) to
 * src/content.js through window.postMessage and returns its response.
 * Works with both Chromium and Firefox (chrome.* callback APIs).
 */
(function () {
  "use strict";

  if (globalThis.__TMS_BRIDGE_LOADED__) return;
  globalThis.__TMS_BRIDGE_LOADED__ = true;

  const REQUEST_MARK = "bridge-request";
  const RESPONSE_MARK = "bridge-response";
  const CHANNEL_TIMEOUT_MS = 900;
  const RETRY_MS = 320;

  const pending = new Map();
  let sequence = 0;

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.__tms !== RESPONSE_MARK) return;
    const entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    entry.finish(data);
  });

  function relay(type, payload) {
    return new Promise((resolve) => {
      let settled = false;
      let timeoutTimer = 0;
      let retryTimer = 0;
      const id = "tms-bridge-" + Date.now().toString(36) + "-" + (++sequence).toString(36);
      const message = { __tms: REQUEST_MARK, id, type, payload };
      const finish = (data) => {
        if (settled) return;
        settled = true;
        pending.delete(id);
        clearTimeout(timeoutTimer);
        clearTimeout(retryTimer);
        resolve(data || { ok: false, error: "no-response" });
      };
      timeoutTimer = setTimeout(() => finish({ ok: false, error: "timeout" }), CHANNEL_TIMEOUT_MS);
      pending.set(id, { finish });
      const post = () => {
        try {
          window.postMessage(message, "*");
        } catch {
          finish({ ok: false, error: "post-failed" });
        }
      };
      post();
      // The MAIN-world script may still be waiting for document_start; resend once.
      retryTimer = setTimeout(() => {
        if (!settled) post();
      }, RETRY_MS);
    });
  }

  function handleRuntimeMessage(message, sender, sendResponse) {
    if (!message || typeof message !== "object" || message.__tms !== "popup-request") return false;
    if (typeof message.type !== "string") return false;
    relay(message.type, message.payload).then((data) => {
      try {
        if (data && data.ok) {
          sendResponse({ ok: true, result: data.result != null ? data.result : {} });
        } else {
          sendResponse({ ok: false, error: (data && data.error) || "no-response" });
        }
      } catch {
        // Popup was closed before the response arrived.
      }
    }).catch(() => {
      try {
        sendResponse({ ok: false, error: "relay-failed" });
      } catch {
        // Popup was closed.
      }
    });
    // Keep the message channel open for the asynchronous response (Chromium + Firefox).
    return true;
  }

  try {
    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
  } catch {
    // Extension context was invalidated; nothing to relay.
  }
})();
