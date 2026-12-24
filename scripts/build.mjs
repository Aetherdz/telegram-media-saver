#!/usr/bin/env node
import { cp, mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

const runtimeFiles = [
  "manifest.json",
  "LICENSE",
  "src/core.js",
  "src/content.js",
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png",
];

const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
if (manifest.manifest_version !== 3) {
  throw new Error("manifest.json must use Manifest V3");
}
if (!Array.isArray(manifest.content_scripts) || !manifest.content_scripts.length) {
  throw new Error("manifest.json must declare a content script");
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const relative of runtimeFiles) {
  const source = path.join(root, relative);
  const target = path.join(dist, relative);
  const info = await stat(source);
  if (!info.isFile()) throw new Error(`Not a file: ${relative}`);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(source, target);
}

console.log(`Built unpacked extension in ${path.relative(root, dist)}/ (${runtimeFiles.length} files)`);
