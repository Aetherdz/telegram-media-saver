"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
const PAGES = ["index.html", "examples.html", "downloader.html", "features.html", "install.html", "faq.html"];
const BASE = "https://aetherdz.github.io/telegram-media-saver/";
const CTA = "https://github.com/Aetherdz/telegram-media-saver/releases/latest/download/telegram-media-saver-v1.0.1.zip";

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
    assert.ok(html.includes(CTA), `${name} should carry the current v1.0.1 CTA link`);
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

test("styles keep the pastel palette and avoid glow/aurora motion effects", () => {
  const css = read("styles.css");
  for (const hex of ["#fadcfe", "#c7f3f6", "#fefdf9", "#a4c6e9", "#838bcc", "#b8aee3"]) {
    assert.ok(css.toLowerCase().includes(hex), `palette ${hex}`);
  }
  assert.ok(!/backdrop-filter/i.test(css), "no backdrop-filter");
  assert.ok(!/@keyframes/i.test(css), "no @keyframes");
  assert.ok(!/filter\s*:\s*blur\(/i.test(css), "no blur filter");
  assert.ok(!/text-shadow\s*:/i.test(css), "no text-shadow glow");
  const animations = css.match(/animation\s*:[^;}]+/gi) || [];
  for (const decl of animations) {
    assert.match(decl, /^animation\s*:\s*none\b/i, `only animation: none allowed, found: ${decl}`);
  }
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
  assert.ok(js.includes('FALLBACK_API = "https://telegram-media-saver-eight.vercel.app"'));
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
