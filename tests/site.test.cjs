"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
const PAGES = ["index.html", "examples.html", "downloader.html", "features.html", "install.html", "faq.html"];
const BASE = "https://tdl.aether-dz.cv/";
const CTA = "https://github.com/Aetherdz/telegram-media-saver/releases/latest/download/telegram-media-saver-v1.0.2.zip";

const read = (name) => fs.readFileSync(path.join(DOCS, name), "utf8");

test("all six site pages exist with bilingual metadata and shared landmarks", () => {
  for (const name of PAGES) {
    const html = read(name);
    assert.match(html, /^<!doctype html>/i, name);
    assert.match(html, /<html lang="ar" dir="rtl" data-lang="ar">/, name);
    assert.match(html, /<meta charset="utf-8">/, name);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/, name);
    assert.match(html, /<title data-en="[^"]+">[^<]+<\/title>/, name);
    assert.match(html, /<meta name="description" content="[^"]+" data-en-content="[^"]+">/, name);
    assert.match(html, /<meta property="og:title" content="[^"]+">/, name);
    assert.match(html, /<meta property="og:description" content="[^"]+">/, name);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/, name);
    assert.match(html, /<a class="skip-link" href="#main"/, name);
    assert.match(html, /<main id="main" tabindex="-1">/, name);
    assert.match(html, /<script src="app\.js" defer><\/script>/, name);
    assert.ok(html.includes(CTA), `${name} should carry the current v1.0.2 CTA link`);
    assert.ok(html.includes('<link rel="stylesheet" href="styles.css">'), name);
    assert.ok(html.includes('data-en="By link"'), `${name} should include the downloader nav/footer link`);
  }
});

test("canonical and og:url match each page", () => {
  for (const name of PAGES) {
    const html = read(name);
    const expected = name === "index.html" ? BASE : BASE + name;
    assert.ok(html.includes(`<link rel="canonical" href="${expected}">`), `${name} canonical`);
    assert.ok(html.includes(`<meta property="og:url" content="${expected}">`), `${name} og:url`);
  }
});

test("nav and footer link every page and the active link matches the page", () => {
  for (const name of PAGES) {
    const html = read(name);
    const nav = /<nav class="nav" id="site-nav"[\s\S]*?<\/nav>/.exec(html)?.[0] || "";
    assert.ok(nav, `${name} has nav`);
    for (const page of PAGES) {
      assert.ok(nav.includes(`href="${page}"`), `${name} nav links ${page}`);
    }
    const active = /<a href="([^"]+)" class="is-active" aria-current="page"/.exec(nav);
    assert.ok(active, `${name} active nav link`);
    assert.equal(active[1], name, `${name} active nav href`);
    const footer = /<footer[\s\S]*?<\/footer>/.exec(html)?.[0] || "";
    assert.ok(footer, `${name} has footer`);
    for (const page of PAGES) {
      assert.ok(footer.includes(`href="${page}"`), `${name} footer links ${page}`);
    }
  }
});

test("pages load no external scripts, styles, fonts or images", () => {
  for (const name of PAGES) {
    const html = read(name);
    assert.ok(!/<script[^>]+\bsrc="(?:https?:)?\/\//i.test(html), `${name} external script`);
    assert.ok(!/<link[^>]+\brel="(?:stylesheet|preload|icon|apple-touch-icon|modulepreload)"[^>]*\bhref="(?:https?:)?\/\//i.test(html), `${name} external link asset`);
    assert.ok(!/<(?:img|iframe|video|audio|source)[^>]+\bsrc="(?:https?:)?\/\//i.test(html), `${name} external media`);
    assert.ok(!/url\(\s*["']?https?:/i.test(html), `${name} inline external url()`);
    assert.ok(!/@import/i.test(html), `${name} css import`);
  }
  const css = read("styles.css");
  assert.ok(!/@import/i.test(css), "styles.css should not import external CSS");
  assert.ok(!/url\(\s*["']?https?:/i.test(css), "styles.css should not load remote urls");
});

test("styles use the navy/blue/orange identity with motion and reduced-motion fallback", () => {
  const css = read("styles.css").toLowerCase();
  for (const hex of ["#050b1a", "#2f9bff", "#ffb13d", "#6cc4ff", "#ff9b1a", "#0a1e3d"]) {
    assert.ok(css.includes(hex), `palette ${hex}`);
  }
  for (const stale of ["#fadcfe", "#c7f3f6", "#fefdf9", "#a4c6e9", "#838bcc", "#b8aee3"]) {
    assert.ok(!css.includes(stale), `stale pastel colour ${stale} must be gone`);
  }
  assert.ok(!/backdrop-filter/i.test(css), "no backdrop-filter");
  assert.ok(!/filter\s*:\s*blur\(/i.test(css), "no blur filter");
  assert.ok(!/text-shadow\s*:/i.test(css), "no text-shadow glow");
  assert.match(css, /@keyframes\s+tms-gradient-pan/i, "animated gradient keyframes");
  assert.match(css, /@keyframes\s+tms-marquee/i, "ticker marquee keyframes");
  assert.match(css, /@keyframes\s+tms-rise/i, "reveal keyframes");
  assert.match(css, /@keyframes\s+tms-float/i, "float keyframes");
  assert.match(css, /\.ticker-track\s*\{[^}]*animation\s*:\s*tms-marquee/i, "ticker is animated");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*animation:\s*none\s*!important/i, "reduced motion turns animations off");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*has-reveal\s+\[data-reveal\][\s\S]*opacity:\s*1\s*!important/i, "reduced motion keeps reveals visible");
});

test("home hero and theme-color follow the navy identity", () => {
  for (const name of PAGES) {
    assert.ok(read(name).includes('<meta name="theme-color" content="#040b18">'), `${name} theme-color`);
  }
  const home = read("index.html");
  assert.ok(home.includes('class="h1-blue"'), "blue headline word");
  assert.ok(home.includes("h1-orange h1-mark"), "orange underlined headline word");
  assert.ok(home.includes('class="hero-trust-home"'), "four-item trust bar");
  assert.equal((home.match(/class="trust-copy"/g) || []).length, 4, "four trust items");
  assert.ok(home.includes('class="hero-plane"'), "paper-plane watermark");
  assert.ok(home.includes("Works instantly") && home.includes("Zero permissions"), "trust copy");
});

test("old hosts point and redirect to the short domain", () => {
  for (const name of PAGES) {
    const html = read(name);
    assert.ok(!html.includes("aetherdz.github.io"), `${name} should not use the old GitHub Pages host`);
    assert.ok(html.includes(`${BASE}assets/preview-chat-en.webp`), `${name} uses short-domain og:image`);
  }
  const redirects = JSON.parse(read("vercel.json")).redirects;
  const legacy = redirects.find((rule) => (rule.has || []).some((cond) => cond.type === "host"));
  assert.ok(legacy, "vercel.json has a host redirect");
  const legacyPaths = redirects.find((rule) => rule.source === "/:path*" &&
    (rule.has || []).some((cond) => cond.type === "host" && /telegram-media-saver-eight/.test(cond.value)));
  assert.ok(legacyPaths, "vercel.json redirects every path on the legacy host");
  assert.equal(legacyPaths.destination, "https://tdl.aether-dz.cv/:path*");
  assert.equal(legacyPaths.permanent, true);
  assert.ok(legacyPaths.has.some((cond) => cond.type === "host" && /telegram-media-saver-eight/.test(cond.value)));
  const legacyRoot = redirects.find((rule) => rule.source === "/" &&
    (rule.has || []).some((cond) => cond.type === "host" && /telegram-media-saver-eight/.test(cond.value)));
  assert.ok(legacyRoot, "vercel.json redirects the legacy host root explicitly");
  assert.equal(legacyRoot.destination, "https://tdl.aether-dz.cv/");
  assert.equal(legacyRoot.permanent, true);
  const app = read("app.js");
  assert.ok(app.includes('"aetherdz.github.io"'));
  assert.ok(app.includes('"telegram-media-saver-eight.vercel.app"'));
  assert.ok(app.includes("location.replace"));
  assert.ok(app.includes("https://tdl.aether-dz.cv"));
  assert.ok(app.includes("IntersectionObserver"), "reveals animate on scroll");
});

test("site pages carry no third-party credits or quotes", () => {
  for (const name of PAGES) {
    const html = read(name);
    assert.ok(!/Neet-Nestor/i.test(html), `${name} must not mention upstream credits`);
    assert.ok(!/footer-credit/.test(html), `${name} has no footer credit block`);
  }
  const faq = read("faq.html");
  assert.ok(!faq.includes("مقتبس"), "FAQ does not call the project adapted");
});

test("downloader page exposes the form, examples and clear limits", () => {
  const html = read("downloader.html");
  assert.match(html, /<form[^>]*id="dl-form"/);
  assert.match(html, /<input[^>]*id="dl-url"[^>]*type="url"/);
  assert.match(html, /<p class="dl-status" id="dl-status" role="status" aria-live="polite" hidden><\/p>/);
  assert.match(html, /id="dl-results" hidden/);
  assert.ok(html.includes('<script src="downloader.js" defer></script>'));
  for (const example of ["https://t.me/telegram/441", "https://t.me/telegram/452", "https://t.me/telegram"]) {
    assert.ok(html.includes(`data-example-url="${example}"`), `example ${example}`);
  }
  assert.ok(html.includes("t.me/c") && html.includes("الروابط الخاصة"), "states private content limits");
  assert.ok(html.includes("المعاينة العامة"), "explains the public preview source");
});

test("downloader script uses safe DOM APIs and a GitHub Pages API fallback", () => {
  const js = read("downloader.js");
  assert.ok(js.includes('FALLBACK_API = "https://tdl.aether-dz.cv"'));
  assert.ok(js.includes('location.hostname') && js.includes("github\\.io"));
  assert.ok(js.includes("URL.createObjectURL") && js.includes('anchor.download'));
  assert.ok(js.includes("textContent"));
  assert.ok(!/innerHTML/.test(js), "no innerHTML");
  assert.ok(!/\beval\s*\(/.test(js), "no eval");
  assert.ok(!/document\.write/.test(js), "no document.write");
  assert.ok(!/api\/resolve\?url=" \+ rawLink/.test(js), "link must be URL-encoded");
  assert.ok(js.includes("encodeURIComponent(rawLink)"));
});

test("resolver API exposes a single handler and never logs or uses eval", () => {
  const api = read("api/resolve.js");
  assert.ok(api.includes("module.exports = handler"));
  assert.ok(!/\beval\s*\(/.test(api));
  assert.ok(!/console\.(log|error|warn)\(/.test(api));
  assert.ok(api.includes("Access-Control-Allow-Origin"));
  assert.ok(api.includes("Cache-Control"));
});

test("home page adds a supported-browsers band with inline brand logos", () => {
  const home = read("index.html");
  const band = /<section class="browsers-band" aria-labelledby="browsers-title">[\s\S]*?<\/section>/.exec(home)?.[0] || "";
  assert.ok(band, "supported browsers section exists");
  assert.ok(home.indexOf('class="browsers-band"') > home.indexOf('id="faq-teaser"'), "band comes after the FAQ teaser");
  assert.ok(home.indexOf('class="browsers-band"') < home.indexOf("</main>"), "band sits inside <main>");

  const heading = /<h2\b[^>]*id="browsers-title"[^>]*>[\s\S]*?<\/h2>/.exec(band)?.[0] || "";
  assert.ok(heading, "band h2 is labelled by browsers-title");
  assert.match(heading, /data-en="[^"]+"/, "heading has data-en copy");
  assert.match(band, /class="kicker[^"]*"[^>]*data-en="[^"]+"/, "kicker has data-en copy");
  assert.match(band, /<p\b[^>]*data-en="[^"]+"[^>]*>[^<]+<\/p>/, "subline has data-en copy");
  assert.ok(band.includes("Chromium") && band.includes("Firefox 128+"), "subline names both packages");

  const names = ["Chrome", "Edge", "Brave", "Opera", "Firefox", "Chromium"];
  const groups = band.match(/<ul class="browsers-group"[^>]*>[\s\S]*?<\/ul>/g) || [];
  assert.ok(groups.length >= 2 && groups.length % 2 === 0, "the loop repeats the browser group");
  assert.match(groups[0], /^<ul class="browsers-group" aria-label="[^"]+" data-en-aria-label="[^"]+">/, "first group is exposed and bilingual");
  for (const hidden of groups.slice(1)) {
    assert.match(hidden, /^<ul class="browsers-group" aria-hidden="true">/, "repeat groups are aria-hidden");
  }
  for (const name of names) {
    assert.equal((band.match(new RegExp(`<strong>${name}</strong>`, "g")) || []).length, groups.length, `${name} appears in the visible group and every loop copy`);
    for (const group of groups.slice(1)) {
      assert.ok(group.includes(`<strong>${name}</strong>`), `aria-hidden loop repeats ${name}`);
    }
  }
  assert.ok(band.includes("111+"), "Opera 111+ note");
  assert.ok(band.includes("128+"), "Firefox 128+ note");
  assert.ok(band.includes("Chromium package") && band.includes("separate package"), "package notes in English");
  assert.equal((band.match(/<small data-en="[^"]+">[^<]+<\/small>/g) || []).length, 6 * groups.length, "every browser note is bilingual in every copy");

  const svgs = band.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/g) || [];
  assert.ok(svgs.length >= 12, "each loop copy draws six inline browser logo SVGs");
  for (const svg of svgs) {
    assert.match(svg, /class="browser-svg"/, "band SVGs use the browser-svg class");
    assert.match(svg, /viewBox="[^"]+"/, "band SVGs have a viewBox");
    assert.match(svg, /<path\b/, "logos are drawn inline with paths");
  }
  assert.ok(!/<img\b/i.test(band), "band uses no raster images");
  assert.ok(!/\b(?:src|href)\s*=\s*["'](?:https?:)?\/\//i.test(band), "band references nothing external");
  assert.ok(!/url\(\s*["']?https?:/i.test(band), "band has no remote url()");

  // Brand colours for the logos live in the page itself (gradients sit in the shared sprite defs).
  for (const hex of ["#ea4335", "#fbbc04", "#34a853", "#1a73e8", "#0c59a4", "#36c752", "#ff5500", "#ff1b2d", "#9059ff", "#ff7139", "#1767d1", "#afccf9"]) {
    assert.ok(home.includes(hex), `brand colour ${hex}`);
  }
});

test("hero trust 4th item uses the colourful Chrome logo instead of the generic icon", () => {
  const home = read("index.html");
  const trust = /<ul class="hero-trust-home"[\s\S]*?<\/ul>/.exec(home)?.[0] || "";
  assert.ok(trust, "hero trust bar exists");
  const items = trust.match(/<li>[\s\S]*?<\/li>/g) || [];
  assert.equal(items.length, 4, "four trust items");
  const fourth = items[3];
  const logo = /<span class="trust-ico"[^>]*>[\s\S]*?<\/svg>\s*<\/span>/.exec(fourth)?.[0] || "";
  assert.match(logo, /<svg class="trust-chrome"[^>]*viewBox="0 0 48 48"/, "4th item carries an inline Chrome SVG");
  assert.match(logo, /fill="#1a73e8"/, "Chrome blue centre is present");
  assert.ok(logo.includes("url(#bw-chrome-"), "Chrome brand gradients are referenced");
  assert.ok(!fourth.includes("#i-download"), "4th item no longer uses the generic download icon");
  assert.match(fourth, /data-en="Chrome extension">إضافة Chrome</, "Chrome copy stays bilingual");
  for (const [i, icon] of ["i-bolt", "i-shield", "i-layers"].entries()) {
    assert.ok(items[i].includes(`href="#${icon}"`), `trust item ${i + 1} keeps #${icon}`);
  }
});

test("supported browsers band is animated, RTL-aware and static under reduced motion", () => {
  const css = read("styles.css");
  assert.match(css, /@keyframes\s+tms-browser-bob/i, "logo bob keyframes");
  assert.match(css, /@keyframes\s+tms-browsers-loop/i, "LTR marquee keyframes");
  assert.match(css, /@keyframes\s+tms-browsers-rtl/i, "RTL marquee keyframes move the other way");
  assert.match(css, /\.browsers-track\s*\{[^}]*animation\s*:\s*tms-browsers-loop[^}]*infinite/i, "track runs the marquee loop");
  assert.match(css, /html\[dir="rtl"\]\s*\.browsers-track\s*\{[^}]*animation-name\s*:\s*tms-browsers-rtl/i, "track switches to the RTL loop under html[dir=rtl]");
  assert.match(css, /\.browsers-marquee:hover\s+\.browsers-track[\s\S]*?\{[^}]*animation-play-state\s*:\s*paused/i, "track pauses on hover");
  assert.match(css, /\.browser-logo\s*\{[^}]*animation\s*:\s*tms-browser-bob/i, "logos bob gently");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.browsers-track\s*\{[^}]*flex-wrap:\s*wrap/, "reduced motion wraps the track");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.browsers-group\s*\{[^}]*justify-content:\s*center/, "reduced motion centers the chips");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.browsers-group\[aria-hidden="true"\]\s*\{\s*display:\s*none/, "reduced motion hides the duplicate group");
});
