#!/usr/bin/env node
"use strict";

const fs = require("fs/promises");
const path = require("path");

const ROOT = process.cwd();
const APPLY = process.argv.includes("--apply");

const FEED_URL =
  process.env.GAMEMONETIZE_FEED_URL ||
  "https://rss.gamemonetize.com/rssfeed.php?format=json&category=All&type=html5&popularity=newest&company=All&amount=100";

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "\u2013",
  mdash: "\u2014",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  hellip: "\u2026",
  ouml: "\u00f6",
};

const EXTRA_CURATED_TARGETS = [
  { id: "smash-karts", url: "https://smashkarts.io/" },
  { id: "skribbl", url: "https://skribbl.io/" },
];

function decodeEntities(input) {
  if (typeof input !== "string" || !input.includes("&")) return input || "";
  let text = input;
  for (let pass = 0; pass < 2; pass++) {
    const next = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (entity.startsWith("#")) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      const key = entity.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key)
        ? NAMED_ENTITIES[key]
        : match;
    });
    if (next === text) break;
    text = next;
  }
  return text.replace(/\s+/g, " ").trim();
}

function checkFramingHeaders(headers) {
  const xfo = (headers.get("x-frame-options") || "").toLowerCase();
  const csp = (headers.get("content-security-policy") || "").toLowerCase();
  const blockedByXfo = xfo.includes("deny") || xfo.includes("sameorigin");
  const match = csp.match(/frame-ancestors\s+([^;]+)/);
  let blockedByCsp = false;

  if (match) {
    const policy = match[1].trim();
    if (policy === "'none'" || (!policy.includes("*") && !policy.includes("http"))) {
      blockedByCsp = true;
    }
  }

  return {
    embeddable: !blockedByXfo && !blockedByCsp,
    xFrameOptions: xfo || null,
    frameAncestors: match ? match[1].trim() : null,
  };
}

function buildSyncGamesCode() {
  return `const fs = require("fs/promises");
const path = require("path");

const FEED_URL =
  process.env.GAMEMONETIZE_FEED_URL ||
  ${JSON.stringify(FEED_URL)};
const OUT_FILE = path.join(__dirname, "data", "games.json");
const NAMED_ENTITIES = ${JSON.stringify(NAMED_ENTITIES, null, 2)};

function decodeEntities(input) {
  if (typeof input !== "string" || !input.includes("&")) return input || "";
  let text = input;
  for (let pass = 0; pass < 2; pass++) {
    const next = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (entity.startsWith("#")) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      const key = entity.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match;
    });
    if (next === text) break;
    text = next;
  }
  return text.replace(/\\s+/g, " ").trim();
}

async function main() {
  const res = await fetch(FEED_URL, { headers: { "User-Agent": "KADRA-Arcade-Sync/1.0" } });
  if (!res.ok) throw new Error(\`Feed fetch failed: \${res.status} \${res.statusText}\`);
  const parsed = JSON.parse(await res.text());
  const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.games) ? parsed.games : null;
  if (!items) throw new Error("Feed JSON tidak valid.");
  const cleaned = items.map((g) => ({
    ...g,
    title: decodeEntities(g.title || ""),
    description: decodeEntities(g.description || ""),
    category: decodeEntities(g.category || "Arcade"),
  }));
  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(cleaned, null, 2) + "\\n", "utf8");
  console.log(\`Saved \${cleaned.length} games to \${OUT_FILE}\`);
}

main().catch((err) => { console.error(err); process.exit(1); });
`;
}

function buildAppPatchBlock() {
  return `/* KADRA_SAFE_EMBED_START */
function updateExtCtrlBar(game) {
  const extCtrlText = document.getElementById("extCtrlText");
  const extOpenTab = document.getElementById("extOpenTab");
  if (extCtrlText) extCtrlText.textContent = game?.controlsHint || "Kontrol mengikuti game eksternal";
  if (extOpenTab && game?.url) extOpenTab.href = game.url;
}

function mountGameIframe(container, url, isExternal = true) {
  if (!container) return;
  container.innerHTML = "";
  const iframe = document.createElement("iframe");
  iframe.src = url;
  iframe.loading = "lazy";
  iframe.allow = "fullscreen; autoplay; gamepad";
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  iframe.sandbox = isExternal
    ? "allow-scripts allow-same-origin allow-pointer-lock allow-forms"
    : "allow-scripts allow-same-origin allow-pointer-lock";
  container.appendChild(iframe);
}
/* KADRA_SAFE_EMBED_END */`;
}

async function patchFileIfExists(relPath, updater) {
  const fullPath = path.join(ROOT, relPath);
  try {
    const current = await fs.readFile(fullPath, "utf8");
    const next = await updater(current);
    if (next === current) {
      console.log(`[SKIP] ${relPath} sudah sesuai.`);
      return;
    }
    if (APPLY) {
      await fs.writeFile(fullPath, next, "utf8");
      console.log(`[UPDATED] ${relPath}`);
    } else {
      console.log(`[DRY-RUN] ${relPath} siap diupdate (jalankan dengan --apply).`);
    }
  } catch (err) {
    if (err.code === "ENOENT") {
      console.log(`[MISSING] ${relPath} tidak ditemukan di ${ROOT}.`);
    } else {
      throw err;
    }
  }
}

async function main() {
  const syncCode = buildSyncGamesCode();
  if (APPLY) {
    await fs.writeFile(path.join(ROOT, "sync-games.js"), syncCode, "utf8");
    console.log("[WRITTEN] sync-games.js");
  } else {
    console.log("[DRY-RUN] sync-games.js siap ditulis (jalankan dengan --apply).");
  }

  await patchFileIfExists("data/games.json", async (raw) => {
    const data = JSON.parse(raw);
    const cleaned = (Array.isArray(data) ? data : []).map((g) => ({
      ...g,
      title: decodeEntities(g.title || ""),
      description: decodeEntities(g.description || ""),
      category: decodeEntities(g.category || "Arcade"),
    }));
    return `${JSON.stringify(cleaned, null, 2)}\n`;
  });

  await patchFileIfExists("data/curated-covers.json", async (raw) => {
    const data = JSON.parse(raw);
    for (const target of EXTRA_CURATED_TARGETS) {
      if (!data[target.id]) {
        data[target.id] = { thumb: "", url: target.url, embeddable: false };
      }
    }
    return `${JSON.stringify(data, null, 2)}\n`;
  });

  await patchFileIfExists("app.js", async (raw) => {
    const block = buildAppPatchBlock();
    if (raw.includes("/* KADRA_SAFE_EMBED_START */")) {
      return raw.replace(/\/\* KADRA_SAFE_EMBED_START \*\/[\s\S]*?\/\* KADRA_SAFE_EMBED_END \*\//, block);
    }
    return `${raw.trimEnd()}\n\n${block}\n`;
  });

  for (const target of EXTRA_CURATED_TARGETS) {
    try {
      const res = await fetch(target.url, { method: "HEAD" });
      const check = checkFramingHeaders(res.headers);
      console.log(`[FRAME] ${target.id}:`, check);
    } catch (err) {
      console.log(`[FRAME] ${target.id}: gagal cek (${err.message})`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});