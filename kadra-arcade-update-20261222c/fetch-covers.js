#!/usr/bin/env node
"use strict";

const fs = require("fs/promises");
const path = require("path");

const EXTRA_CURATED_TARGETS = [
  { id: "smash-karts", url: "https://smashkarts.io/" },
  { id: "skribbl", url: "https://skribbl.io/" },
];

const OUT_FILE = path.join(__dirname, "data", "curated-covers.json");
const TIMEOUT_MS = 10000;

function checkFramingHeaders(headers) {
  const xfo = (headers.get("x-frame-options") || "").toLowerCase();
  const csp = (headers.get("content-security-policy") || "").toLowerCase();

  const blockedByXfo = xfo.includes("deny") || xfo.includes("sameorigin");
  const frameAncestorsMatch = csp.match(/frame-ancestors\s+([^;]+)/);
  let blockedByCsp = false;

  if (frameAncestorsMatch) {
    const policy = frameAncestorsMatch[1].trim();
    if (policy === "'none'" || (!policy.includes("*") && !policy.includes("http"))) {
      blockedByCsp = true;
    }
  }

  return {
    embeddable: !blockedByXfo && !blockedByCsp,
    xFrameOptions: xfo || null,
    frameAncestors: frameAncestorsMatch ? frameAncestorsMatch[1].trim() : null,
  };
}

function extractMetaImage(html, baseUrl) {
  const match =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
    html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  if (!match) return "";
  try {
    return new URL(match[1], baseUrl).href;
  } catch {
    return "";
  }
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "KADRA-Arcade-CoverFetcher/1.0",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function inspectTarget(target) {
  let res = await fetchWithTimeout(target.url, { method: "HEAD", redirect: "follow" });
  if (res.status === 405 || res.status === 403) {
    res = await fetchWithTimeout(target.url, { method: "GET", redirect: "follow" });
  }

  const framing = checkFramingHeaders(res.headers);
  let thumb = "";

  if ((res.headers.get("content-type") || "").includes("text/html")) {
    const html = res.body ? await res.text() : await (await fetchWithTimeout(target.url)).text();
    thumb = extractMetaImage(html, res.url || target.url);
  }

  return { thumb, ...framing };
}

async function loadExistingCovers() {
  try {
    const raw = await fs.readFile(OUT_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
}

async function main() {
  const covers = await loadExistingCovers();

  for (const target of EXTRA_CURATED_TARGETS) {
    const prev = covers[target.id] || {};
    try {
      const info = await inspectTarget(target);
      covers[target.id] = {
        ...prev,
        url: target.url,
        thumb: prev.thumb || info.thumb || "",
        embeddable: info.embeddable,
        framing: {
          xFrameOptions: info.xFrameOptions,
          frameAncestors: info.frameAncestors,
        },
      };
      console.log(`[OK] ${target.id} -> embeddable=${info.embeddable}`);
    } catch (err) {
      covers[target.id] = {
        ...prev,
        url: target.url,
        thumb: prev.thumb || "",
        embeddable: false,
      };
      console.log(`[ERR] ${target.id}: ${err.message}`);
    }
  }

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, `${JSON.stringify(covers, null, 2)}\n`, "utf8");
  console.log(`Saved -> ${OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});