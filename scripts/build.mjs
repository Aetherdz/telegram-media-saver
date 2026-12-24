#!/usr/bin/env node
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const distFirefox = path.join(root, "dist-firefox");

const popupFonts = (await readdir(path.join(root, "popup/fonts")))
  .filter((name) => name.endsWith(".woff2"))
  .sort()
  .map((name) => `popup/fonts/${name}`);

const runtimeFiles = [
  "LICENSE",
  "src/core.js",
  "src/content.js",
  "src/bridge.js",
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png",
  "popup/popup.html",
  "popup/popup.css",
  "popup/popup.js",
  ...popupFonts,
];

const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));

function validateManifest(candidate, label) {
  if (candidate.manifest_version !== 3) {
    throw new Error(`${label}: manifest must use Manifest V3`);
  }
  if (!Array.isArray(candidate.content_scripts) || !candidate.content_scripts.length) {
    throw new Error(`${label}: manifest must declare content scripts`);
  }
  if (!candidate.action || !candidate.action.default_popup) {
    throw new Error(`${label}: manifest must declare action.default_popup for the toolbar panel`);
  }
  if (candidate.permissions !== undefined || candidate.host_permissions !== undefined) {
    throw new Error(`${label}: extension must remain zero-permission`);
  }
  const declared = new Set(runtimeFiles);
  for (const script of candidate.content_scripts) {
    for (const file of script.js || []) {
      if (!declared.has(file)) throw new Error(`${label}: content script ${file} is not shipped`);
    }
  }
  if (!declared.has(candidate.action.default_popup)) {
    throw new Error(`${label}: popup file ${candidate.action.default_popup} is not shipped`);
  }
}

function buildFirefoxManifest(base) {
  const firefox = JSON.parse(JSON.stringify(base));
  delete firefox.minimum_chrome_version;
  firefox.browser_specific_settings = {
    gecko: {
      id: "telegram-media-saver@aether-dz.cv",
      strict_min_version: "128.0",
    },
  };
  return firefox;
}

async function buildTarget(targetDir, targetManifest, label) {
  validateManifest(targetManifest, label);
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });
  await writeFile(path.join(targetDir, "manifest.json"), JSON.stringify(targetManifest, null, 2) + "\n");
  for (const relative of runtimeFiles) {
    const source = path.join(root, relative);
    const target = path.join(targetDir, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await cp(source, target);
  }
  console.log(`Built ${label} extension in ${path.relative(root, targetDir)}/ (${runtimeFiles.length + 1} files)`);
}

await buildTarget(dist, manifest, "Chromium");
await buildTarget(distFirefox, buildFirefoxManifest(manifest), "Firefox");
