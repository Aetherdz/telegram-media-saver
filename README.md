<p align="center">
  <a href="https://tdl.aether-dz.cv/">
    <img src="docs/assets/readme-icon.png" width="120" alt="Telegram Media Saver">
  </a>
</p>

<h1 align="center">Telegram Media Saver</h1>

<p align="center">
  <b>Download Telegram media, even in restricted channels.</b><br>
  A zero-permission, open-source Manifest V3 extension for Telegram Web K and Web A — plus a free web downloader for public links.
</p>

<p align="center">
  <a href="https://github.com/Aetherdz/telegram-media-saver/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Aetherdz/telegram-media-saver?style=flat-square"></a>
  <a href="https://github.com/Aetherdz/telegram-media-saver/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/Aetherdz/telegram-media-saver/ci.yml?style=flat-square&label=CI"></a>
  <a href="LICENSE"><img alt="License: GPL-3.0-or-later" src="https://img.shields.io/badge/license-GPL--3.0--or--later-2ecc71?style=flat-square"></a>
  <a href="https://tdl.aether-dz.cv/"><img alt="Browsers: Chrome, Edge, Brave, Opera, Firefox" src="https://img.shields.io/badge/browsers-Chrome%20·%20Edge%20·%20Brave%20·%20Opera%20·%20Firefox-555?style=flat-square"></a>
  <img alt="Zero permissions" src="https://img.shields.io/badge/permissions-none-2ecc71?style=flat-square">
</p>

<p align="center">
  <a href="https://github.com/Aetherdz/telegram-media-saver/releases/latest"><b>⬇&nbsp;Download</b></a> ·
  <a href="https://tdl.aether-dz.cv/"><b>Website</b></a> ·
  <a href="https://tdl.aether-dz.cv/downloader.html"><b>🔗&nbsp;Web&nbsp;downloader</b></a> ·
  <a href="https://tdl.aether-dz.cv/install.html">Install&nbsp;guide</a> ·
  <a href="https://tdl.aether-dz.cv/faq.html">FAQ</a> ·
  <a href="https://github.com/Aetherdz/telegram-media-saver/issues">Issues</a>
</p>

<p align="center">
  <a href="https://tdl.aether-dz.cv/">
    <img src="docs/assets/readme-hero.webp" width="860" alt="Telegram Media Saver homepage: a real download button on Telegram Web media, even in restricted channels">
  </a>
</p>

---

A real download button appears on videos, round videos, photos, albums, documents and voice notes in **Telegram Web K and Web A** — including channels where Telegram's own save button is hidden or disabled. Click it and the file is fetched in **4 MB Range chunks** with live progress, speed and ETA, then saved under its original filename, straight from your browser. Public `t.me` links work without installing anything through the **[web downloader](https://tdl.aether-dz.cv/downloader.html)**.

Free, open source, no ads, no accounts, no telemetry.

## ✨ Why Telegram Media Saver

| | |
|---|---|
| 🔒 **Works in restricted channels** | Adds its own download button where Telegram hides or disables saving, for channels your signed-in account can already view. It never bypasses paywalls, memberships or private content. |
| ⬇️ **A button on every media item** | Video, round video, photos, albums, documents and voice notes — in both Telegram Web K and Web A, right on the media where you expect it. |
| 🎯 **The real file, top quality** | Video is picked from `alt_documents` (highest resolution, then largest size) instead of the preview, and a story downloads the actual video, never its cover image. |
| 🧩 **Chunked 4 MB downloads** | Sequential Range requests with progress, speed and ETA, cancel and retry — merged into one clean file under its original filename and type. |
| 👁️ **Viewer & stories** | An extra download button in the media viewer toolbar on Web K and Web A, for videos, photos and stories. |
| 🎛️ **Floating downloads panel** | Up to 20 tasks with live progress, size, cancel and retry, plus inline settings that stay saved in `localStorage`. |
| ⚙️ **Toolbar popup options** | Click the toolbar icon for connection status, toggles for media, viewer and document buttons, language, and a shortcut to the open downloads panel — no extra permissions. |
| 🌍 **Arabic & English** | Detects your browser language automatically and switches the whole UI, with a fully RTL Arabic panel and a saved preference. |
| 🛡️ **Zero permissions** | There is no `permissions` key in the manifest. No host permissions, no background server of our own, no tracking — the whole extension is open files you can read. |
| 🔗 **Web downloader for public links** | Paste a public `t.me` post or channel link and get its video, photos and link-preview card images through Telegram's public preview — no install, no sign-in. |
| 🌐 **Every desktop browser** | One Chromium package for Chrome, Chromium, Edge, Brave and Opera 111+; a separate package for Firefox 128+. |

<p align="center">
  <img src="docs/assets/preview-chat-en.webp" width="820" alt="Telegram Web K with download buttons on a video, album photos, a PDF and a voice note, and the floating downloads panel in the corner">
</p>

## ⬇ Download & install

Grab the package for your browser from the **[latest release](https://github.com/Aetherdz/telegram-media-saver/releases/latest)** — current version **v1.0.2**:

| Browser | File | Install |
|---|---|---|
| **Chrome, Chromium, Edge, Brave, Opera 111+** | [`telegram-media-saver-v1.0.2.zip`](https://github.com/Aetherdz/telegram-media-saver/releases/latest/download/telegram-media-saver-v1.0.2.zip) | Unzip → open `chrome://extensions` (or `edge://extensions` / `opera://extensions`) → turn on **Developer mode** → **Load unpacked** → pick the extracted folder that contains `manifest.json`. |
| **Firefox 128+** | [`telegram-media-saver-firefox-v1.0.2.zip`](https://github.com/Aetherdz/telegram-media-saver/releases/latest/download/telegram-media-saver-firefox-v1.0.2.zip) | Unzip → open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → pick `manifest.json` inside the folder (for a permanent install, use Firefox Developer Edition or ESR). |

> **First start:** the extension isn't on any add-on store — it's installed straight from the ZIP in Developer mode, and updates are manual (download the new ZIP, extract it over the same folder, press reload). Keep the extracted folder where it is, open [Telegram Web](https://web.telegram.org/k/) (or `/a/`) and sign in: the download buttons are already sitting on the media. Step-by-step walkthrough: **[Installation guide](https://tdl.aether-dz.cv/install.html)**.

## 🌐 Supported browsers

The homepage showcases the supported browsers in an animated row that loops across the page and pauses on hover. Here is that same band, captured in its static reduced-motion layout — all six browser chips in one place:

<p align="center">
  <a href="https://tdl.aether-dz.cv/">
    <img src="docs/assets/readme-browsers.webp" width="860" alt="Supported browsers band on the homepage: Works in your browser, whichever it is — Chrome, Edge, Brave, Opera 111+, Firefox 128+ and Chromium chips">
  </a>
</p>

| Package | Browsers | Notes |
|---|---|---|
| **Chromium package** — `telegram-media-saver-v1.0.2.zip` | Chrome, Chromium, Edge, Brave, Opera 111+ | One package for every Chromium desktop browser (`minimum_chrome_version: "111"`). |
| **Firefox package** — `telegram-media-saver-firefox-v1.0.2.zip` | Firefox 128+ (desktop) | Built separately with `world: "MAIN"` and `browser_specific_settings.gecko` (`strict_min_version: "128.0"`); loaded from `about:debugging`. |

**Not supported:** Chrome for Android, Safari and other mobile browsers — the extension needs the desktop Telegram Web page. The homepage band is a decorative marquee: it loops while motion is allowed and stops in the centered static row shown above under `prefers-reduced-motion`.

## 📸 Screenshots

| | |
|---|---|
| [![Telegram Web K chat with download buttons on a video, album photos, a document and a voice note](docs/assets/preview-chat-en.webp)](docs/assets/preview-chat-en.webp) | [![The same Telegram Web chat in Arabic with an RTL layout and download buttons on every media item](docs/assets/preview-chat-ar.webp)](docs/assets/preview-chat-ar.webp) |
| **Web K, English** — a download button on the video, every album photo, the PDF and the voice note, with the floating downloads panel in the corner | **Web K, العربية** — the same chat in RTL: the panel, settings and buttons all follow the Arabic interface |
| [![Telegram media viewer with a Download video button for a 1080p original-quality file](docs/assets/preview-viewer.webp)](docs/assets/preview-viewer.webp) | [![The By link web downloader page with a Telegram link field and a Fetch media button](docs/assets/readme-downloader.webp)](docs/assets/readme-downloader.webp) |
| **Viewer & stories** — an extra download button in the media viewer toolbar; 1080p original quality, and stories save the real video, not the cover | **By link, no install** — paste a public `t.me` post or channel link and download straight from Telegram's CDN |
| [![Toolbar popup in English: connected to Telegram Web, three button toggles, language switch and the downloads panel shortcut](docs/assets/readme-popup.webp)](docs/assets/readme-popup.webp) | [![Toolbar popup in Arabic: RTL layout with the same connection status, button toggles and downloads panel shortcut](docs/assets/readme-popup-ar.webp)](docs/assets/readme-popup-ar.webp) |
| **Toolbar popup, English** — connection status, three button toggles, language and one-click access to the open downloads panel | **Toolbar popup, العربية** — the same options panel in RTL Arabic, with zero extra permissions |

More on the website: the [Examples page](https://tdl.aether-dz.cv/examples.html) shows where the button appears and the filename you get for every media type, and the [Features page](https://tdl.aether-dz.cv/features.html) goes through every detail.

## 🧠 How it works

* **Runs in the page, not above it.** `src/content.js` is injected into the page's `MAIN` world at `document_start`, scoped to `web.telegram.org`, `webk.telegram.org` and `webz.telegram.org` — so it can use the page's own `fetch` and media sources without asking for a single permission.
* **Finds the real source.** Web K video, audio and documents resolve to ranged `stream/` URLs, Web K photos are fetched from the `blob:` URL the client has already loaded, and Web A media is read from its own blob. For video, the highest-quality real file is picked from `alt_documents`; a story downloads the actual video, not its cover.
* **Fetched in 4 MB Range chunks.** `src/core.js` requests the file sequentially in 4 MB chunks, tracks progress, speed and ETA, and merges them into one file under the original filename and MIME-correct extension. Cancel and retry any task from the panel.
* **Saves locally.** When the browser offers `showSaveFilePicker`, you pick where the file goes (images excepted); otherwise it lands in your normal downloads folder. Media goes from Telegram's servers straight to your disk — never through a server of ours.
* **Keeps state on your machine.** `src/bridge.js` only forwards toolbar-popup messages from the isolated world into the page-world script; language, toggles and panel state live in `localStorage` under `tms-settings-v1`.

## 🛠 Build from source

```bash
git clone https://github.com/Aetherdz/telegram-media-saver
cd telegram-media-saver
npm install            # playwright-core only — for the real-browser tests
npm run build          # builds dist/ (Chromium) and dist-firefox/ (Firefox 128+)
npm test               # build + all 63 tests (unit, API, site, browser)
```

Then load `dist/` through **Load unpacked** (or `dist-firefox/` from `about:debugging` for Firefox). Requires Node.js 22 or newer (what CI uses); for the browser tests, a Chromium binary is located automatically — if it isn't, point `CHROME_PATH` at your Chrome or Chromium executable. Other scripts: `npm run check`, `npm run test:unit`, `npm run test:browser`, `npm run icons`, `npm run bench:links`, `npm run chart`.

```text
src/core.js           download engine (UMD): tasks, Range requests, filenames, i18n, settings
src/content.js        MAIN-world content script: buttons, media detection, panel, viewer, popup requests
src/bridge.js         ISOLATED-world bridge: forwards popup messages into the page world
popup/                toolbar popup (HTML/CSS/JS with local fonts)
manifest.json         MV3 manifest — no permissions, world: "MAIN", document_start
scripts/build.mjs     builds dist/ (Chromium) and dist-firefox/ (Firefox 128+)
scripts/bench-public-links.mjs  measures public-link fetch times for the README comparison chart
scripts/readme-compare-chart.mjs  draws docs/assets/readme-compare.svg from the benchmark data
docs/                 the website (tdl.aether-dz.cv) + the Vercel link resolver in docs/api/resolve.js
tests/                63 tests: unit, API, site and real-Chromium Playwright tests
```

## ❓ FAQ

<details><summary><b>Is it really free?</b></summary>

Yes. GPL-3.0-or-later, no ads, no trial, no account, no telemetry. There is no `permissions` key in the manifest, no server of our own, and settings stay in `localStorage`.
</details>

<details><summary><b>Does it bypass restrictions or memberships?</b></summary>

No. It adds a download button where Telegram hides or disables saving, but only for media your signed-in account can already view. It never bypasses paywalls, memberships or private channels you don't have access to.
</details>

<details><summary><b>Does it work in Firefox, Edge, Brave or Opera?</b></summary>

Yes, on desktop. The Chromium package covers Chrome, Chromium, Edge, Brave and Opera 111+, and a separate package covers Firefox 128+ (loaded from `about:debugging`). It is not built for Chrome for Android or Safari.
</details>

<details><summary><b>Is it on the Chrome Web Store?</b></summary>

No. It is a personal open-source extension installed manually: enable Developer mode on the extensions page and use **Load unpacked**. Updates are manual too — download the new ZIP, extract it over the same folder and press reload.
</details>

<details><summary><b>What does the "By link" web tool do — and what doesn't it do?</b></summary>

Paste a public `t.me` post or channel link and it downloads the video, photos and link-preview card images that Telegram's public preview already exposes, straight from Telegram's CDN to your browser — no sign-in and no extension needed. A small Vercel function (`docs/api/resolve.js`) reads the public preview; private links (`t.me/c/…`), private channels and restricted content are not supported server-side. For those, install the extension and open the message in Telegram Web while signed in.
</details>

<details><summary><b>Does it download the original quality?</b></summary>

Yes. For every video the extension reads the real file list (`alt_documents`) and picks the highest resolution, then the largest file — not Telegram's preview. Stories download the actual video instead of its cover image, and every file keeps its original name and a MIME-correct extension.
</details>

<details><summary><b>A download failed with 403 or 404 — what now?</b></summary>

Telegram's file references expire after a while, or the server refuses the request. Reopen the chat (or refresh Telegram Web) and press retry in the panel. The panel keeps up to 20 tasks with progress, speed, ETA, cancel and retry.
</details>

<details><summary><b>Does it collect any data?</b></summary>

No. There is no server, analytics or tracking. Requests go to Telegram's own servers exactly as the browser already does, and language, toggle and panel settings live in `localStorage` only.
</details>

## 🤝 Contributing

Bug reports, ideas and pull requests are welcome — open an **[issue](https://github.com/Aetherdz/telegram-media-saver/issues)** or send a PR. Every push and pull request runs through [`.github/workflows/ci.yml`](.github/workflows/ci.yml): `npm run check`, `npm run build`, and the unit, API, website and real-Chromium Playwright tests — the same suite you get locally with `npm test`.

If Telegram Media Saver saves you a download, **a ⭐ on this repo helps more people find it.**

## 🇩🇿 بالعربية

**تيليجرام ميديا سيڤر (Telegram Media Saver)** إضافة مفتوحة المصدر بنظام Manifest V3 تضيف زر تنزيل ظاهرًا على وسائط تيليجرام ويب (Web K و Web A): الفيديو والرسائل الدائرية والصور والألبومات والملفات والرسائل الصوتية — بما فيها القنوات التي يكون فيها الحفظ مقيّدًا — وتنزّل الملفات داخل المتصفح مباشرة.

- **بدون أي صلاحيات:** لا يوجد مفتاح `permissions` في الـ manifest، ولا خادم خاص بالإضافة، والإعدادات محفوظة في `localStorage` فقط.
- **أعلى جودة حقيقية:** الفيديو يُختار من `alt_documents` لا من المعاينة، والقصص تنزّل الفيديو الحقيقي لا صورة الغلاف.
- **تنزيل مجزّأ (4MB):** تقدّم وسرعة ووقت متبقٍ وإلغاء وإعادة محاولة، مع لوحة تنزيلات عائمة تستوعب 20 مهمة، ونافذة خيارات من أيقونة الإضافة.
- **عربي وإنجليزي:** يتبع لغة المتصفح تلقائيًا مع دعم كامل لاتجاه RTL.
- **المتصفحات:** حزمة Chromium واحدة لـ Chrome وChromium وEdge وBrave وOpera 111+، وحزمة منفصلة لـ Firefox 128+ — لسطح المكتب فقط، وليست لـ Chrome for Android أو Safari.
- **تحميل برابط:** الصق رابط منشور أو قناة عامة من `t.me` في [أداة تحميل برابط](https://tdl.aether-dz.cv/downloader.html) لتنزيل الفيديو والصور ورسوم بطاقات المعاينة من المعاينة العامة لتيليجرام بدون تسجيل دخول. الروابط الخاصة والقنوات المقيّدة تحتاج إلى الإضافة وأنت مسجّل الدخول.

روابط سريعة: [الموقع](https://tdl.aether-dz.cv/) · [الأمثلة](https://tdl.aether-dz.cv/examples.html) · [المزايا](https://tdl.aether-dz.cv/features.html) · [دليل التثبيت](https://tdl.aether-dz.cv/install.html) · [الأسئلة الشائعة](https://tdl.aether-dz.cv/faq.html) · [أحدث إصدار](https://github.com/Aetherdz/telegram-media-saver/releases/latest) · [المشاكل والمقترحات](https://github.com/Aetherdz/telegram-media-saver/issues)

> لا تتجاوز الإضافة أي قيود حساب أو عضوية؛ تنزّل فقط ما يستطيع حسابك مشاهدته أصلًا. المشروع غير تابع لتيليجرام.

## ⏱️ From link to the whole video

<p align="center">
  <a href="https://tdl.aether-dz.cv/downloader.html">
    <img src="docs/assets/readme-compare.svg" width="760" alt="Hand-drawn comparison chart: median time from opening a public post link to having 100% of the video fetched is 3.0 s vs 4.4 s for Telegram News, 1.5 s vs 12.2 s for Pavel Durov, and 1.6 s vs 26.3 s for BNO News — our web downloader vs Telegram's public embed player.">
  </a>
</p>

<p align="center"><sub>Median of 3 alternating runs in a fresh headless Chromium (cache off, same network), timed from opening the link until 100% of the MP4 bytes are fetched. <b>Ours</b> is the <a href="https://tdl.aether-dz.cv/downloader.html">web downloader</a>; <b>Telegram</b> is the post's public embed player, played muted until fully buffered — not the Telegram app. Reproduce with <code>npm run bench:links</code> and <code>npm run chart</code>; raw data in <a href="benchmarks/public-links.json"><code>benchmarks/public-links.json</code></a>.</sub></p>

## 📄 License

[GPL-3.0-or-later](LICENSE).

The download engine and UI baseline are adapted from [Neet-Nestor/Telegram-Media-Downloader](https://github.com/Neet-Nestor/Telegram-Media-Downloader) v2.0.1 (GPL-3.0), with modifications for an installable MV3 extension: Web K/Web A media resolution, capped Range streaming, photo `blob:` handling, viewer integration, Arabic localization/RTL, settings, and download panel.

<sub>Telegram Media Saver is an independent project. It is not affiliated with, sponsored by or endorsed by Telegram; all names are trademarks of their respective owners. It only downloads media that the signed-in account can already view — it never bypasses paywalls or memberships. Use it only for content you have the right to download.</sub>
