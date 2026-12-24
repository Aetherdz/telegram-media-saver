# Telegram Media Saver

[الموقع | Website](https://aetherdz.github.io/telegram-media-saver/) · [GitHub](https://github.com/Aetherdz/telegram-media-saver) · [أحدث إصدار | Releases](https://github.com/Aetherdz/telegram-media-saver/releases/latest)

![واجهة الإضافة](docs/assets/preview-chat-en.webp)

إضافة Chrome/Chromium (Manifest V3) شخصية تضيف زر تنزيل ظاهر على وسائط تيليجرام ويب — بما فيها القنوات التي يكون فيها حفظ/تنزيل المحتوى مقيّدًا — وتنزّل الوسائط داخل المتصفح.

A personal Manifest V3 Chrome/Chromium extension that adds a visible download button to Telegram Web media — including channels where saving/downloading is restricted — and downloads the files in-browser.

> This project is not affiliated with Telegram. It only downloads media that the signed-in account can already view.

## Features / المزايا

- زر تنزيل على الفيديو والرسائل الدائرية والفوتو وألبومات الصور والملفات (PDF وغيرها) والرسائل الصوتية في Telegram Web K (`web.telegram.org/k/`, `webk.telegram.org`) و Web A (`web.telegram.org/a/`, `webz.telegram.org`).
- زر تنزيل في نافذة العارض (Viewer) للفيديو والصور في كل من Web K و Web A.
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

1. حمّل ملف `telegram-media-saver-v1.0.1.zip` من [أحدث إصدار](https://github.com/Aetherdz/telegram-media-saver/releases/latest) ثم فكّ الضغط (أو حمّله مباشرة من [صفحة التثبيت](https://aetherdz.github.io/telegram-media-saver/install.html)).
2. افتح `chrome://extensions` وفعّل **وضع المطور Developer mode**.
3. اضغط **Load unpacked / تحميل إضافة غير مجمّعة** واختر المجلد المفكوك (الذي يحتوي `manifest.json`).
4. ثبّت الإضافة، ثم افتح `https://web.telegram.org/k/` أو `/a/` وسجّل الدخول، وستظهر أزرار التنزيل على الوسائط.

للتطوير من المصدر: نفّذ `npm install && npm run build` ثم اختر مجلد `dist/`.
يتطلب Chrome/Chromium 111 أو أحدث.

صفحات الموقع: [الرئيسية](https://aetherdz.github.io/telegram-media-saver/) · [الأمثلة](https://aetherdz.github.io/telegram-media-saver/examples.html) · [المزايا](https://aetherdz.github.io/telegram-media-saver/features.html) · [التثبيت](https://aetherdz.github.io/telegram-media-saver/install.html) · [الأسئلة الشائعة](https://aetherdz.github.io/telegram-media-saver/faq.html) · [تحميل برابط](https://aetherdz.github.io/telegram-media-saver/downloader.html)

أداة [تحميل برابط](https://aetherdz.github.io/telegram-media-saver/downloader.html) أداة ويب بدون تثبيت: تلصق رابط منشور أو قناة عامة من `t.me` فتقرأ المعاينة العامة لتيليجرام (عبر دالة Vercel في `docs/api/resolve.js`) وتنزّل الفيديو والصور المتاحة مباشرة من شبكة تيليجرام إلى المتصفح. لا تسجيل دخول، ولا تدعم الروابط الخاصة أو المحتوى المقيّد.

## Usage / الاستخدام

- مرّر على أي فيديو أو صورة أو ملف لتظهر أيقونة التنزيل في الزاوية، واضغط عليها.
- في العارض (Viewer) استخدم الزر في شريط الأدوات.
- افتح لوحة التنزيلات من الزر العائم لمتابعة التقدّم أو الإلغاء أو إعادة المحاولة أو تغيير الإعدادات.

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
npm run build          # نسخ ملفات الإضافة إلى dist/
npm run test:unit      # اختبارات الوحدة (node --test)
npm run test:browser   # اختبارات Chromium حقيقية بصفحات Telegram وهمية
npm test               # build + جميع الاختبارات
```

- `src/core.js`: نواة التنزيل (UMD) — إدارة المهام، طلبات Range، أسماء الملفات، الترجمة، الإعدادات.
- `src/content.js`: سكربت المحتوى (MAIN world) — حقن الأزرار، اكتشاف الوسائط، اللوحة، العارض.
- `manifest.json`: تعريف MV3 بدون صلاحيات، `world: "MAIN"`, `run_at: "document_start"`.
- `tests/unit.test.cjs` و `tests/browser.test.cjs`: اختبارات Node و Chromium.

لاختبارات المتصفح، إن لم يُعثر على Chromium تلقائيًا اضبط `CHROME_PATH` على مسار ملف Chrome/Chromium التنفيذي.

## Credits & License / الترخيص

This project is licensed under the **GNU General Public License v3.0 or later** (see `LICENSE`).

The download engine and UI baseline are adapted from [Neet-Nestor/Telegram-Media-Downloader](https://github.com/Neet-Nestor/Telegram-Media-Downloader) v2.0.1 (GPL-3.0), with modifications for an installable MV3 extension: Web K/Web A media resolution, capped Range streaming, photo `blob:` handling, viewer integration, Arabic localization/RTL, settings, and download panel.
