# Telegram Media Saver

[الموقع | Website](https://tdl.aether-dz.cv/) · [GitHub](https://github.com/Aetherdz/telegram-media-saver) · [أحدث إصدار | Releases](https://github.com/Aetherdz/telegram-media-saver/releases/latest)

![واجهة الإضافة](docs/assets/preview-chat-en.webp)

إضافة Chromium/Firefox (Manifest V3) شخصية تضيف زر تنزيل ظاهر على وسائط تيليجرام ويب — بما فيها القنوات التي يكون فيها حفظ/تنزيل المحتوى مقيّدًا — وتنزّل الوسائط داخل المتصفح.

A personal Manifest V3 Chromium/Firefox extension that adds a visible download button to Telegram Web media — including channels where saving/downloading is restricted — and downloads the files in-browser.

> This project is not affiliated with Telegram. It only downloads media that the signed-in account can already view.

## Features / المزايا

- زر تنزيل على الفيديو والرسائل الدائرية والفوتو وألبومات الصور والملفات (PDF وغيرها) والرسائل الصوتية في Telegram Web K (`web.telegram.org/k/`, `webk.telegram.org`) و Web A (`web.telegram.org/a/`, `webz.telegram.org`).
- زر تنزيل في نافذة العارض (Viewer) للفيديو والصور والقصص (Stories) في كل من Web K و Web A.
- ينزّل الفيديو بأعلى جودة متاحة من `alt_documents` (الأعلى دقة ثم الأكبر حجمًا) لا نسخة المعاينة، ولا ينزّل صورة الغلاف مكان فيديو القصة.
- نافذة خيارات من أيقونة الإضافة في شريط الأدوات: حالة الاتصال بصفحة تيليجرام، تبديل أزرار الوسائط والعارض والمستندات، تبديل اللغة، وزر فتح لوحة التنزيلات — بدون أي صلاحيات إضافية.
- متعدد المتصفحات: حزمة Chromium واحدة تعمل على Chrome وChromium وEdge وBrave وOpera (111+)، وبناء Firefox 128+ منفصل (`dist-firefox/`) بـ `world: "MAIN"` و`browser_specific_settings.gecko`.
- تنزيل متعدد الأجزاء (Range chunks بحجم 4MB) مع شريط تقدّم وسرعة ووقت متبقٍ وإلغاء وإعادة محاولة.
- يحافظ على اسم الملف الأصلي ونوعه، ويستخدم `showSaveFilePicker` عند توفره (ما عدا الصور) وإلا فتنزيل عبر المتصفح.
- لوحة تنزيلات عائمة (حتى 20 مهمة) مع إعدادات محفوظة في `localStorage`:
  - أزرار الوسائط داخل المحادثة
  - أزرار نافذة العارض
  - أزرار الملفات/المستندات
  - اللغة: تلقائي (حسب لغة المتصفح) / العربية / English
- واجهة عربية تدعم RTL تلقائيًا.
- بدون أي صلاحيات إضافية (لا `permissions` في الـ manifest)؛ تعمل كسكربت محتوى في عالم الصفحة (MAIN world) لاستخدام `fetch` الخاص بالصفحة وتجاوز قيود CSP.

## Install / التثبيت

### Chromium (Chrome / Edge / Brave / Opera)

1. حمّل ملف `telegram-media-saver-v1.0.2.zip` من [أحدث إصدار](https://github.com/Aetherdz/telegram-media-saver/releases/latest) ثم فكّ الضغط (أو حمّله مباشرة من [صفحة التثبيت](https://tdl.aether-dz.cv/install.html)).
2. افتح `chrome://extensions` (أو `brave://extensions` / `opera://extensions`) وفعّل **وضع المطور Developer mode**.
3. اضغط **Load unpacked / تحميل إضافة غير مجمّعة** واختر المجلد المفكوك (الذي يحتوي `manifest.json`).
4. ثبّت الإضافة، ثم افتح `https://web.telegram.org/k/` أو `/a/` وسجّل الدخول، وستظهر أزرار التنزيل على الوسائط.

### Firefox 128+

1. حمّل ملف `telegram-media-saver-firefox-v1.0.2.zip` من [أحدث إصدار](https://github.com/Aetherdz/telegram-media-saver/releases/latest) وفكّ الضغط.
2. افتح `about:debugging#/runtime/this-firefox` ثم **Load Temporary Add-on** واختر `manifest.json` داخل المجلد (أو ثبّتها دائمًا في Firefox Developer Edition/ESR).
3. افتح `https://web.telegram.org/k/` أو `/a/` وسجّل الدخول.

للتطوير من المصدر: نفّذ `npm install && npm run build` ثم اختر مجلد `dist/` (أو `dist-firefox/` لـ Firefox).
يتطلب Chromium 111 أو أحدث، أو Firefox 128 أو أحدث.

صفحات الموقع: [الرئيسية](https://tdl.aether-dz.cv/) · [الأمثلة](https://tdl.aether-dz.cv/examples.html) · [المزايا](https://tdl.aether-dz.cv/features.html) · [التثبيت](https://tdl.aether-dz.cv/install.html) · [الأسئلة الشائعة](https://tdl.aether-dz.cv/faq.html) · [تحميل برابط](https://tdl.aether-dz.cv/downloader.html)

أداة [تحميل برابط](https://tdl.aether-dz.cv/downloader.html) أداة ويب بدون تثبيت: تلصق رابط منشور أو قناة عامة من `t.me` فتقرأ المعاينة العامة لتيليجرام (عبر دالة Vercel في `docs/api/resolve.js`) وتنزّل الفيديو والصور المتاحة مباشرة من شبكة تيليجرام إلى المتصفح. لا تسجيل دخول، ولا تدعم الروابط الخاصة أو المحتوى المقيّد.

## Usage / الاستخدام

- مرّر على أي فيديو أو صورة أو ملف لتظهر أيقونة التنزيل في الزاوية، واضغط عليها.
- في العارض (Viewer) استخدم الزر في شريط الأدوات.
- افتح لوحة التنزيلات من الزر العائم لمتابعة التقدّم أو الإلغاء أو إعادة المحاولة أو تغيير الإعدادات.
- اضغط أيقونة الإضافة في شريط الأدوات لفتح نافذة الخيارات: فعّل أو عطّل الأزرار، بدّل اللغة، أو افتح لوحة التنزيلات الحالية.

## Limitations / ملاحظات

- لا تتجاوز الإضافة أي قيود حساب أو عضوية؛ تنزّل فقط ما تستطيع حسابك مشاهدته أصلًا.
- تعتمد على بنية واجهة Telegram Web الحالية (Web K / Web A) وقد تحتاج تحديثًا إذا تغيّرت.
- ملفات الفيديو/الصوت في Web K تُنزّل من مسار `stream/` مع طلبات Range، وصور Web K تُنزّل من روابط `blob:` التي يحمّلها العميل أصلًا (لا تُنادى `stream/` للصور).
- قد تُرفض بعض الملفات إذا منعها الخادم أو انتهت صلاحية مراجع الملفات (`file_reference`)؛ أعد فتح المحادثة وأعد المحاولة.
- لا تُحفظ أي بيانات على أي خادم؛ الإعدادات فقط في `localStorage` الخاص بالمتصفح.

## Development / التطوير

```bash
npm install            # playwright-core فقط لاختبارات المتصفح
npm run check          # فحص الصياغة
npm run icons          # توليد الأيقونات (يتطلب Python + Pillow)
npm run build          # بناء dist/ (Chromium) و dist-firefox/ (Firefox)
npm run test:unit      # اختبارات الوحدة (node --test)
npm run test:browser   # اختبارات Chromium حقيقية بصفحات Telegram وهمية
npm test               # build + جميع الاختبارات
```

- `src/core.js`: نواة التنزيل (UMD) — إدارة المهام، طلبات Range، أسماء الملفات، الترجمة، الإعدادات.
- `src/content.js`: سكربت المحتوى (MAIN world) — حقن الأزرار، اكتشاف الوسائط، اللوحة، العارض، ومعالجة طلبات النافذة.
- `src/bridge.js`: جسر ISOLATED world يمرّر رسائل نافذة الإضافة إلى `content.js` عبر `window.postMessage` (لأن سكربت MAIN لا يستقبل `chrome.runtime.onMessage`).
- `popup/`: نافذة الخيارات (HTML/CSS/JS وخطوط محلية) تُفتح من أيقونة شريط الأدوات.
- `manifest.json`: تعريف MV3 بدون صلاحيات، `world: "MAIN"`, `run_at: "document_start"`, و`action.default_popup`.
- `scripts/build.mjs`: يبني `dist/` (Chromium) و`dist-firefox/` (Firefox مع `browser_specific_settings.gecko` و`strict_min_version: "128.0"` وبدون `minimum_chrome_version`).
- `tests/unit.test.cjs` و `tests/browser.test.cjs`: اختبارات Node و Chromium (تشمل الجسر والنافذة والقصص واختيار الجودة).

لاختبارات المتصفح، إن لم يُعثر على Chromium تلقائيًا اضبط `CHROME_PATH` على مسار ملف Chrome/Chromium التنفيذي.

## Credits & License / الترخيص

This project is licensed under the **GNU General Public License v3.0 or later** (see `LICENSE`).

The download engine and UI baseline are adapted from [Neet-Nestor/Telegram-Media-Downloader](https://github.com/Neet-Nestor/Telegram-Media-Downloader) v2.0.1 (GPL-3.0), with modifications for an installable MV3 extension: Web K/Web A media resolution, capped Range streaming, photo `blob:` handling, viewer integration, Arabic localization/RTL, settings, and download panel.
