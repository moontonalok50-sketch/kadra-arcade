(() => {
  "use strict";

  const CACHE_VER = "20261220s";
  const PAGE_SIZE = 40;
  const MAX_MABAR_PLAYERS = 16;
  const MABAR_HUB_VER = "3";
  const MABAR_PING_INTERVAL_MS = 10000;
  const MABAR_PONG_TIMEOUT_MS = 30000;
  const STORAGE_FAV = "kadra_favorites_v2";
  const STORAGE_HIST = "kadra_history_v2";
  const STORAGE_LITE = "kadra_lite_v2";
  const STORAGE_CTRL = "kadra_ctrl_mode_v3";
  const STORAGE_DAILY_SPOT = "kadra_daily_spotlight_v1";
  const STORAGE_NICK = "kadra_mabar_nick_v1";

  const PEERJS_CDNS = [
    "https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js"
  ];

  const KADRA_NAMED_ENTITIES = {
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
    ouml: "\u00f6"
  };

  const REQUIRED_MABAR_IDS = [
    "mabarConnDot",
    "mabarConnText",
    "mabarRoleBadge",
    "mabarNotice",
    "mabarNick",
    "mabarEntryView",
    "mabarInitGameSelect",
    "btnMabarCreate",
    "mabarJoinCode",
    "btnMabarJoin",
    "mabarRoomView",
    "mabarRoomCodeText",
    "btnMabarCopyCode",
    "btnMabarCopyLink",
    "mabarGamePreview",
    "mabarGameLabel",
    "mabarGameSelect",
    "mabarMemberCount",
    "mabarMemberList",
    "mabarActivityList",
    "btnMabarReady",
    "btnMabarJoinRunning",
    "btnMabarPlayGame",
    "btnMabarBackLobby",
    "btnMabarLeave"
  ];

  function decodeEntitiesFallback(input) {
    if (typeof input !== "string" || !input.includes("&")) return input || "";
    let text = input;
    for (let pass = 0; pass < 2; pass++) {
      const next = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
        if (entity.startsWith("#x") || entity.startsWith("#X")) {
          const code = Number.parseInt(entity.slice(2), 16);
          return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
            ? String.fromCodePoint(code)
            : match;
        }
        if (entity.startsWith("#")) {
          const code = Number.parseInt(entity.slice(1), 10);
          return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
            ? String.fromCodePoint(code)
            : match;
        }
        const key = entity.toLowerCase();
        return Object.prototype.hasOwnProperty.call(KADRA_NAMED_ENTITIES, key)
          ? KADRA_NAMED_ENTITIES[key]
          : match;
      });
      if (next === text) break;
      text = next;
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function isSafeEmbedUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
    try {
      const parsed = new URL(rawUrl, window.location.href);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return true;
      if (
        window.location.protocol === "file:" &&
        parsed.protocol === "file:" &&
        (rawUrl.trim().startsWith("./") || rawUrl.trim().startsWith("../") || !rawUrl.includes(":"))
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function setElVisible(el, show, displayMode = "flex") {
    if (!el) return;
    el.hidden = !show;
    if (show) {
      el.removeAttribute("hidden");
      el.classList.remove("kdr-mabar-hidden", "hidden");
      el.classList.add("kdr-mabar-active");
      el.style.setProperty("display", displayMode, "important");
      el.style.setProperty("visibility", "visible", "important");
      el.style.setProperty("opacity", "1", "important");
      el.style.setProperty("pointer-events", "auto", "important");
      if (displayMode === "flex" || displayMode === "grid") {
        el.style.setProperty("height", "auto", "important");
        el.style.setProperty("max-height", "none", "important");
        el.style.setProperty("overflow", "visible", "important");
        el.style.setProperty("flex-shrink", "0", "important");
        el.style.setProperty("grid-column", "1 / -1", "important");
        el.style.setProperty("width", "100%", "important");
      }
    } else {
      el.setAttribute("hidden", "");
      el.classList.add("kdr-mabar-hidden", "hidden");
      el.classList.remove("kdr-mabar-active");
      el.style.setProperty("display", "none", "important");
    }
  }

  function getCtrlMode() {
    try {
      const m = localStorage.getItem(STORAGE_CTRL);
      if (m === "pc" || m === "hp" || m === "auto") return m;
    } catch {}
    return "auto";
  }

  function resolvedCtrlMode(mode) {
    if (mode === "pc" || mode === "hp") return mode;
    const isTouch =
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia("(pointer: coarse)").matches;
    return isTouch ? "hp" : "pc";
  }

  function syncCtrlButtons() {
    const mode = getCtrlMode();
    document.querySelectorAll(".ctrl-switch .ctrl-opt").forEach((b) => {
      b.classList.toggle("active", b.dataset.ctrl === mode);
    });
  }

  function buildGameFrameUrl(g) {
    const playUrl = safeUrl(g.url);
    if (!playUrl) return "";
    if (!g.isOriginal) return playUrl;
    const sep = playUrl.includes("?") ? "&" : "?";
    return `${playUrl}${sep}ctrl=${encodeURIComponent(getCtrlMode())}`;
  }

  function setCtrlMode(mode) {
    if (mode !== "pc" && mode !== "hp" && mode !== "auto") return;
    try {
      localStorage.setItem(STORAGE_CTRL, mode);
    } catch {}
    syncCtrlButtons();
    const frame = document.getElementById("gameFrame");
    if (frame && frame.contentWindow && state.activeGame && state.activeGame.isOriginal) {
      try {
        frame.contentWindow.postMessage(
          { type: "kadra:control-mode", mode: resolvedCtrlMode(mode), rawMode: mode },
          "*"
        );
      } catch {}
    }
    updateExtCtrlBar();
  }

  function mountGameIframe(container, url, isExternal = true) {
    if (!container) return null;
    container.replaceChildren();

    if (!isSafeEmbedUrl(url)) {
      const fallback = document.createElement("p");
      fallback.textContent = "URL game tidak valid atau tidak didukung untuk embed.";
      container.appendChild(fallback);
      return null;
    }

    const iframe = document.createElement("iframe");
    iframe.id = "gameFrame";
    iframe.src = url;
    iframe.loading = "lazy";
    iframe.allow = "fullscreen; autoplay; gamepad";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.sandbox = isExternal
      ? "allow-scripts allow-same-origin allow-pointer-lock allow-forms"
      : "allow-scripts allow-same-origin allow-pointer-lock";

    container.appendChild(iframe);
    return iframe;
  }

  function updateExtCtrlBar() {
    const bar = document.getElementById("extCtrlBar");
    if (!bar) return;
    const g = state.activeGame;
    const mode = resolvedCtrlMode(getCtrlMode());
    const extCtrlText = document.getElementById("extCtrlText");
    const extOpenTab = document.getElementById("extOpenTab");

    if (g && !g.isOriginal && mode === "hp") {
      if (extCtrlText) {
        const hint = g.controlsHint || "Mode HP aktif — Game web ini memakai kontrol sentuh bawaannya.";
        extCtrlText.textContent = decodeEntitiesFallback(hint);
      }
      if (extOpenTab) {
        const href = safeUrl(g.url) || "#";
        extOpenTab.href = href;
        if (href !== "#") extOpenTab.rel = "noopener noreferrer";
      }
      bar.classList.remove("hidden");
    } else {
      bar.classList.add("hidden");
    }
  }

  const ORIGINALS = [
    {
      id: "kadra-apex-horizon",
      title: "Apex Horizon Ultra",
      url: "./games/apex-horizon.html",
      thumb: "",
      category: "Racing",
      genres: ["hd-ultra", "racing", "open-world", "action"],
      tags: ["hd ultra", "racing", "open world", "circuit", "3d", "mobil terbuka"],
      meta: "HD ULTRA · RACING 3D",
      badge: "HD ULTRA",
      badgeClass: "ultra",
      featured: true,
      desc: "6/6 mobil langsung terbuka · Dunia Terbuka & Sirkuit 3 Lap"
    },
    {
      id: "kadra-vice-district",
      title: "Vice District Ultra",
      url: "./games/vice-district.html",
      thumb: "",
      category: "Open World",
      genres: ["hd-ultra", "open-world", "action", "shooting", "adventure"],
      tags: ["hd ultra", "open world", "gta", "sandbox", "3d", "polisi", "mobil"],
      meta: "OPEN WORLD · GTA STYLE",
      badge: "OPEN WORLD",
      badgeClass: "openworld",
      featured: true,
      desc: "Bebas jelajah kota ala GTA V · 6 kendaraan, senjata & Wanted ★5"
    },
    {
      id: "kadra-skyfall-arena",
      title: "Skyfall Arena Ultra",
      url: "./games/skyfall-arena.html",
      thumb: "",
      category: "Shooting",
      genres: ["hd-ultra", "shooting", "action", "arcade"],
      tags: ["hd ultra", "fps", "shooting", "arena", "3d", "railgun"],
      meta: "HD ULTRA · FPS 3D",
      badge: "HD ULTRA",
      badgeClass: "ultra",
      featured: true,
      desc: "3 senjata terbuka · Jump pad, dash & wave drone"
    },
    {
      id: "kadra-orbit-rift",
      title: "Orbit Rift Ultra",
      url: "./games/orbit-rift.html",
      thumb: "",
      category: "Action",
      genres: ["hd-ultra", "action", "shooting", "arcade", "adventure"],
      tags: ["hd ultra", "space", "dogfight", "3d", "boss cruiser"],
      meta: "HD ULTRA · SPACE 3D",
      badge: "HD ULTRA",
      badgeClass: "ultra",
      featured: true,
      desc: "3 pesawat tempur terbuka · Rudal homing & Boss Cruiser"
    }
  ];

  const CURATED_GAMES = [
    { id: "cur-bloxd", thumb: "", title: "Bloxd.io", url: "https://bloxd.io/", category: "Voxel", genres: ["mabar", "voxel", "adventure"], meta: "VOXEL · MULTIPLAYER", badge: "VIRAL MABAR", badgeClass: "viral" },
    { id: "cur-miniblox", title: "Miniblox", url: "https://miniblox.io/", category: "Voxel", genres: ["mabar", "voxel", "adventure", "action"], meta: "VOXEL · MULTIPLAYER", badge: "VIRAL MABAR", badgeClass: "viral" },
    { id: "cur-minefun", title: "MineFun.io", url: "https://minefun.io/", category: "Voxel", genres: ["mabar", "voxel", "adventure"], meta: "VOXEL · MULTIPLAYER", badge: "VIRAL MABAR", badgeClass: "viral" },
    { id: "cur-voxiom", title: "Voxiom.io", url: "https://voxiom.io/", category: "Shooting", genres: ["mabar", "voxel", "shooting", "action"], meta: "VOXEL · FPS", badge: "VIRAL MABAR", badgeClass: "viral" },
    { id: "cur-smashkarts", title: "Smash Karts", url: "https://smashkarts.io/", category: "Racing", genres: ["mabar", "racing", "arcade", "action"], meta: "MULTIPLAYER · ARENA", badge: "VIRAL MABAR", badgeClass: "viral" },
    { id: "cur-shell", title: "Shell Shockers", url: "https://shellshock.io/", category: "Shooting", genres: ["mabar", "shooting", "action"], meta: "MULTIPLAYER · FPS", badge: "VIRAL MABAR", badgeClass: "viral" },
    { id: "cur-krunker", title: "Krunker.io", url: "https://krunker.io/", category: "Shooting", genres: ["mabar", "shooting", "action"], meta: "MULTIPLAYER · FPS", badge: "VIRAL MABAR", badgeClass: "viral" },
    { id: "cur-deadshot", title: "DEADSHOT.io", url: "https://deadshot.io/", category: "Shooting", genres: ["mabar", "shooting", "action"], meta: "MULTIPLAYER", badge: "MABAR", badgeClass: "" },
    { id: "cur-kirka", title: "Kirka.io", url: "https://kirka.io/", category: "Shooting", genres: ["mabar", "voxel", "shooting", "action"], meta: "VOXEL · FPS", badge: "FPS", badgeClass: "" },
    { id: "cur-skribbl", title: "Skribbl.io", url: "https://skribbl.io/", category: "Puzzles", genres: ["mabar", "puzzles", "hypercasual"], meta: "PARTY · MULTIPLAYER", badge: "PARTY MABAR", badgeClass: "" },
    { id: "cur-gartic", title: "Gartic Phone", url: "https://garticphone.com/", category: "Puzzles", genres: ["mabar", "puzzles", "hypercasual"], meta: "PARTY · MABAR", badge: "PARTY MABAR", badgeClass: "" },
    { id: "cur-mcclassic", title: "Minecraft Classic", url: "https://classic.minecraft.net/", category: "Voxel", genres: ["voxel", "adventure"], meta: "SANDBOX · RETRO", badge: "RETRO", badgeClass: "" }
  ];

  const CATEGORIES = [
    { slug: "all", label: "Semua Game", sub: "Kurasi HD Ultra, Open World & ribuan game web gratis." },
    { slug: "hd-ultra", label: "HD Ultra", sub: "Koleksi 3D WebGL original dengan grafis HD & ULTRA.", keys: ["hd-ultra", "hd ultra", "ultra", "kadra original"] },
    { slug: "open-world", label: "Open World", sub: "Eksplorasi dunia terbuka ala GTA V & free roam.", keys: ["open world", "open-world", "sandbox", "gta", "free roam", "freeroam"] },
    { slug: "mabar", label: "Mabar / Multiplayer", sub: "Game seru buat main bareng teman secara online.", keys: ["mabar", "multiplayer", "io", ".io", "co-op", "coop", "party", "pvp", "online"] },
    { slug: "voxel", label: "Voxel & ala Minecraft", sub: "Bangun blok, survival & parkour bergaya kotak.", keys: ["voxel", "minecraft", "block", "blok", "craft", "bloxd", "miniblox", "minefun", "voxiom", "kirka"] },
    { slug: "puzzles", label: "Puzzles", sub: "Asah otak, teka-teki, logika & party quiz.", keys: ["puzzle", "puzzles", "logic", "brain", "quiz", "match", "tetris", "mahjong", "chess", "sudoku", "word", "draw", "skribbl", "gartic"] },
    { slug: "hypercasual", label: "Hypercasual", sub: "Ringan, cepat, langsung main dalam hitungan detik.", keys: ["hypercasual", "casual", "clicker", "idle", "tap", "runner", "stack", "merge", "simple"] },
    { slug: "arcade", label: "Arcade", sub: "Skor tinggi, refleks cepat & klasik retro.", keys: ["arcade", "retro", "classic", "platform", "snake", "flappy", "run", "jump", "obby"] },
    { slug: "adventure", label: "Adventure", sub: "Petualangan, eksplorasi & misi bertahan hidup.", keys: ["adventure", "petualangan", "survival", "quest", "explore", "rpg", "escape", "story", "dino"] },
    { slug: "racing", label: "Racing", sub: "Balap mobil, drift, motor & sirkuit.", keys: ["racing", "race", "balap", "car", "drift", "kart", "drive", "driving", "highway", "moto", "bike", "rally", "formula"] },
    { slug: "shooting", label: "Shooting", sub: "FPS, sniper, arena tempur & aksi tembak.", keys: ["shoot", "shooting", "shooter", "fps", "gun", "sniper", "combat", "battle", "war", "army", "krunker", "shell", "deadshot"] },
    { slug: "sports", label: "Sports", sub: "Sepak bola, basket, tenis & olahraga lainnya.", keys: ["sport", "sports", "soccer", "football", "basketball", "basket", "tennis", "golf", "pool", "billiard", "volleyball"] },
    { slug: "girls", label: "Girls", sub: "Fashion, masak, makeup, dekorasi & kreatif.", keys: ["girl", "girls", "dress", "fashion", "makeup", "cook", "cooking", "salon", "hair", "nail", "princess", "doll", "decor"] },
    { slug: "action", label: "Action", sub: "Laga cepat, pertarungan, ninja & superhero.", keys: ["action", "aksi", "fight", "fighting", "ninja", "stickman", "zombie", "hero", "parkour", "arena"] }
  ];

  const MARQUEE_ITEMS = [
    { slug: "arcade", label: "ARCADE" },
    { slug: "racing", label: "RACING" },
    { slug: "open-world", label: "OPEN WORLD" },
    { slug: "hd-ultra", label: "HD ULTRA" },
    { slug: "shooting", label: "SHOOTING" },
    { slug: "voxel", label: "VOXEL" },
    { slug: "mabar", label: "MULTIPLAYER" },
    { slug: "puzzles", label: "PUZZLES" },
    { slug: "adventure", label: "ADVENTURE" },
    { slug: "sports", label: "SPORTS" },
    { slug: "action", label: "ACTION" },
    { slug: "girls", label: "GIRLS" }
  ];

  const state = {
    allGames: [],
    filtered: [],
    catCounts: null,
    catalogLoaded: false,
    visibleCount: PAGE_SIZE,
    category: "all",
    query: "",
    sort: "featured",
    viewMode: "catalog",
    activeGame: null,
    activeRoom: "",
    lastHandledLaunchNonce: "",
    pendingLaunchRoom: null,
    clientId: "kdr-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36).slice(-4),
    spotlightIdx: 0,
    spotlightPaused: false,
    favorites: new Set(readJson(STORAGE_FAV, [])),
    history: readJson(STORAGE_HIST, []),
    lenis: null,
    marqueeTween: null,
    reduceMotion: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  };

  const mabarNet = {
    peer: null,
    hostConn: null,
    connections: new Map(),
    peerToClient: new Map(),
    role: "none",
    status: "idle",
    roomCode: "",
    room: null,
    activity: [],
    initialSyncDone: false,
    notice: "Buat room baru untuk jadi Host, atau masukkan kode room dari teman.",
    noticeTone: "info",
    sessionToken: 0,
    connectTimer: null,
    heartbeatTimer: null,
    launchTimer: null,
    backupLaunchTimer: null,
    lastPongAt: 0,
    nickTimer: null
  };

  let spotlightTimer = null;
  let lastAnimatedCount = 0;
  let suppressNextCardClick = false;
  let peerJsLoadPromise = null;
  let lenisTickerFn = null;
  let lenisRafId = null;
  let searchDebounceTimer = null;
  let searchInput = null;
  let clearSearch = null;
  let searchKbd = null;

  /* =========================================================
     BACKGROUND, LIQUID GLASS & RESPONSIVE (HP / WINDOWS)
     ========================================================= */

  function ensureUiUpgradeStyle() {
    if (document.getElementById("kadraUiUpgradeStyle")) return;
    const style = document.createElement("style");
    style.id = "kadraUiUpgradeStyle";
    style.textContent = `
      @keyframes kdrAuroraDriftA {
        0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
        50% { transform: translate3d(6vw, 4vh, 0) scale(1.08); }
      }
      @keyframes kdrAuroraDriftB {
        0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
        50% { transform: translate3d(-5vw, -5vh, 0) scale(1.1); }
      }
      @keyframes kdrBeamSweep {
        0%, 100% { opacity: 0.42; transform: translate3d(-2%, 0, 0) rotate(-14deg); }
        50% { opacity: 0.68; transform: translate3d(3%, 2%, 0) rotate(-12deg); }
      }

      html {
        background-color: #05070a !important;
        max-width: 100%;
        overflow-x: clip;
        scrollbar-width: thin;
        scrollbar-color: rgba(200, 255, 46, 0.34) #070a0f;
      }
      body {
        background: transparent !important;
        max-width: 100%;
        min-height: 100dvh;
        overflow-x: clip;
        -webkit-tap-highlight-color: transparent;
      }
      *, *::before, *::after { box-sizing: border-box; }

      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-track { background: #06090e; }
      ::-webkit-scrollbar-thumb {
        background: rgba(200, 255, 46, 0.28);
        border-radius: 999px;
        border: 2px solid #06090e;
      }
      ::-webkit-scrollbar-thumb:hover { background: rgba(200, 255, 46, 0.52); }

      #kadraBgLayer {
        position: fixed;
        inset: 0;
        z-index: -1;
        pointer-events: none;
        overflow: hidden;
        background:
          radial-gradient(ellipse 90% 60% at 50% -10%, rgba(16, 42, 34, 0.65) 0%, transparent 62%),
          radial-gradient(ellipse 75% 55% at 100% 10%, rgba(14, 38, 60, 0.5) 0%, transparent 60%),
          linear-gradient(180deg, #070b10 0%, #05070b 52%, #040609 100%);
      }
      #kadraBgLayer .kdr-bg-grid {
        position: absolute;
        inset: 0;
        background-image:
          linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px);
        background-size: clamp(38px, 4.2vw, 58px) clamp(38px, 4.2vw, 58px);
        -webkit-mask-image: radial-gradient(ellipse 92% 72% at 50% 22%, #000 32%, transparent 96%);
        mask-image: radial-gradient(ellipse 92% 72% at 50% 22%, #000 32%, transparent 96%);
        opacity: 0.72;
      }
      #kadraBgLayer .kdr-bg-orb {
        position: absolute;
        border-radius: 999px;
        filter: blur(clamp(64px, 8vw, 110px));
        will-change: transform;
      }
      #kadraBgLayer .kdr-bg-orb-1 {
        width: clamp(280px, 46vw, 680px);
        height: clamp(280px, 46vw, 680px);
        top: -12%;
        left: -14%;
        background: radial-gradient(circle, rgba(200, 255, 46, 0.22) 0%, rgba(34, 197, 94, 0.14) 48%, transparent 72%);
        animation: kdrAuroraDriftA 18s ease-in-out infinite;
      }
      #kadraBgLayer .kdr-bg-orb-2 {
        width: clamp(260px, 42vw, 640px);
        height: clamp(260px, 42vw, 640px);
        top: 18%;
        right: -16%;
        background: radial-gradient(circle, rgba(6, 182, 212, 0.18) 0%, rgba(59, 130, 246, 0.12) 52%, transparent 72%);
        animation: kdrAuroraDriftB 22s ease-in-out infinite;
      }
      #kadraBgLayer .kdr-bg-orb-3 {
        width: clamp(260px, 40vw, 620px);
        height: clamp(260px, 40vw, 620px);
        bottom: -16%;
        left: 22%;
        background: radial-gradient(circle, rgba(99, 102, 241, 0.14) 0%, rgba(16, 185, 129, 0.11) 50%, transparent 74%);
        animation: kdrAuroraDriftA 25s ease-in-out infinite reverse;
      }
      #kadraBgLayer .kdr-bg-beam {
        position: absolute;
        top: -18%;
        left: -10%;
        width: 120%;
        height: clamp(200px, 30vh, 360px);
        background: linear-gradient(
          90deg,
          transparent 0%,
          rgba(200, 255, 46, 0.05) 36%,
          rgba(56, 189, 248, 0.07) 58%,
          transparent 100%
        );
        filter: blur(42px);
        animation: kdrBeamSweep 16s ease-in-out infinite;
      }
      #kadraBgLayer .kdr-bg-noise {
        position: absolute;
        inset: 0;
        opacity: 0.032;
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      }
      #kadraBgLayer .kdr-bg-vignette {
        position: absolute;
        inset: 0;
        background: radial-gradient(ellipse 88% 82% at 50% 45%, transparent 45%, rgba(2, 4, 7, 0.62) 100%);
      }
      .orb-a, .orb-b { opacity: 0.24 !important; }

      body.lite #kadraBgLayer .kdr-bg-orb,
      body.lite #kadraBgLayer .kdr-bg-beam { animation: none !important; }
      body.lite #kadraBgLayer .kdr-bg-orb { filter: blur(40px); opacity: 0.55; }
      body.lite #kadraBgLayer .kdr-bg-noise { display: none; }
      @media (prefers-reduced-motion: reduce) {
        #kadraBgLayer .kdr-bg-orb,
        #kadraBgLayer .kdr-bg-beam { animation: none !important; }
      }

      #topbar {
        background: rgba(8, 12, 18, 0.58) !important;
        backdrop-filter: blur(18px) saturate(145%);
        -webkit-backdrop-filter: blur(18px) saturate(145%);
        border-bottom: 1px solid rgba(255, 255, 255, 0.07) !important;
        transition: background 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
        max-width: 100%;
      }
      #topbar.is-scrolled {
        background: rgba(6, 9, 14, 0.82) !important;
        border-bottom-color: rgba(200, 255, 46, 0.16) !important;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
      }
      body.lite #topbar {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        background: rgba(8, 11, 16, 0.94) !important;
      }

      #spotlightCard {
        position: relative;
        overflow: hidden !important;
        border-radius: 22px !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
        background: rgba(10, 14, 20, 0.72) !important;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.12) !important;
      }
      #spotImg { width: 100% !important; height: 100% !important; object-fit: cover !important; display: block; }
      .spotlight-bottom {
        background: linear-gradient(180deg, rgba(5, 7, 11, 0) 0%, rgba(5, 7, 11, 0.68) 28%, rgba(5, 7, 11, 0.92) 72%, rgba(5, 7, 11, 0.98) 100%) !important;
        padding: clamp(28px, 6vw, 48px) clamp(14px, 2.2vw, 22px) clamp(14px, 2.2vw, 20px) !important;
      }
      #spotTitle { font-size: clamp(20px, 2.6vw, 30px) !important; line-height: 1.15 !important; letter-spacing: -0.02em; text-shadow: 0 2px 16px rgba(0, 0, 0, 0.7); }
      #spotMeta { color: #c8ff2e !important; text-shadow: 0 1px 10px rgba(0, 0, 0, 0.8); }
      #spotDesc { color: rgba(244, 245, 247, 0.86) !important; font-size: clamp(12px, 1.3vw, 13.5px) !important; line-height: 1.45; }

      .feat-card {
        position: relative;
        overflow: hidden;
        border-radius: 18px !important;
        border: 1px solid rgba(255, 255, 255, 0.12) !important;
        background: rgba(11, 15, 22, 0.76) !important;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.36);
        transition: transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;
      }
      .feat-card .feat-grad {
        background: linear-gradient(180deg, rgba(5, 7, 11, 0) 0%, rgba(5, 7, 11, 0.74) 36%, rgba(5, 7, 11, 0.96) 100%) !important;
      }

      .card {
        border-radius: 16px !important;
        background: rgba(12, 16, 24, 0.68) !important;
        border: 1px solid rgba(255, 255, 255, 0.09) !important;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
        transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
      }
      body.lite .card { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(13, 17, 24, 0.92) !important; }
      .card-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .cat-chip {
        background: rgba(255, 255, 255, 0.055);
        border: 1px solid rgba(255, 255, 255, 0.11);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        transition: background 0.18s ease, border-color 0.18s ease, transform 0.15s ease;
      }
      body.lite .cat-chip { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(20, 25, 34, 0.94) !important; }
      .cat-chip.active { box-shadow: 0 0 22px rgba(200, 255, 46, 0.22); }

      #btnHeroMabar {
        display: inline-flex !important;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 44px;
        padding: 0 18px !important;
        border-radius: 999px !important;
        border: 1px solid rgba(200, 255, 46, 0.34) !important;
        background: rgba(200, 255, 46, 0.08) !important;
        color: #dcff70 !important;
        font-weight: 700;
        text-decoration: none;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        transition: background 0.2s ease, border-color 0.2s ease, transform 0.15s ease;
      }
      body.lite #btnHeroMabar { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(200, 255, 46, 0.14) !important; }
      #btnHeroMabar:hover { background: rgba(200, 255, 46, 0.16) !important; border-color: rgba(200, 255, 46, 0.62) !important; }

      @media (hover: hover) and (pointer: fine) {
        .card:hover {
          transform: translateY(-4px);
          border-color: rgba(200, 255, 46, 0.42) !important;
          background: rgba(16, 22, 32, 0.84) !important;
          box-shadow: 0 16px 34px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(200, 255, 46, 0.16);
        }
        .feat-card:hover {
          transform: translateY(-4px);
          border-color: rgba(200, 255, 46, 0.46) !important;
          box-shadow: 0 22px 48px rgba(0, 0, 0, 0.52);
        }
      }

      @media (min-width: 1024px) {
        #heroSection:not(.hidden), #featuredSection:not(.hidden), #katalog {
          max-width: min(1440px, 100%);
          margin-inline: auto;
          padding-inline: clamp(20px, 3vw, 40px);
        }
        #gameGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)) !important; gap: 18px !important; }
        #featuredStrip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
        #spotlightCard { min-height: 360px; }
        #playModal:not(.hidden) #modalShell { width: min(1240px, 94vw); max-height: 94vh; }
        #playModal.is-theater:not(.hidden) #modalShell { width: 98vw; max-height: 96vh; }
      }

      @media (min-width: 560px) and (max-width: 1023px) {
        #heroSection:not(.hidden), #featuredSection:not(.hidden), #katalog { padding-inline: 20px; }
        #gameGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)) !important; gap: 14px !important; }
        #featuredStrip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      }

      @media (max-width: 820px) {
        #topbar { padding-inline: 12px !important; padding-block: 10px !important; }
        #topbar .kdr-topbar-actions {
          display: flex !important; flex-wrap: wrap !important; align-items: center !important;
          justify-content: flex-start !important; gap: 6px !important; width: 100% !important; max-width: 100% !important; overflow: visible !important;
        }
        #topbar .kdr-topbar-actions button, #topbar .kdr-topbar-actions .ctrl-switch {
          flex: 0 0 auto !important; white-space: nowrap !important; max-width: 100%;
        }
        #topbar .kdr-topbar-search { width: 100% !important; max-width: 100% !important; flex: 1 1 100% !important; min-width: 0 !important; }
        #searchInput { font-size: 16px !important; min-height: 42px; width: 100% !important; }
        #heroSection:not(.hidden) { padding-inline: 14px !important; padding-top: 18px !important; gap: 20px !important; }
        #heroSection .kdr-hero-cta { display: flex !important; flex-wrap: wrap !important; align-items: center !important; gap: 8px !important; width: 100% !important; }
        #heroSection .kdr-hero-cta #btnHeroPlay, #heroSection .kdr-hero-cta #btnHeroCatalog { flex: 1 1 140px; justify-content: center; text-align: center; }
        #heroSection .kdr-hero-cta #btnHeroMabar { flex: 1 1 100%; width: 100%; }
        #heroSection .kdr-hero-stats {
          display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          gap: 10px !important; width: 100% !important; padding-top: 14px !important;
          border-top: 1px solid rgba(255, 255, 255, 0.1) !important;
        }
        #spotlightCard { min-height: 235px; aspect-ratio: 16 / 11; width: 100% !important; }
        #featuredSection:not(.hidden), #katalog { padding-inline: 14px !important; }
        #featuredStrip {
          display: flex !important; overflow-x: auto !important; scroll-snap-type: x mandatory;
          gap: 12px !important; padding-bottom: 4px; scrollbar-width: none;
        }
        #featuredStrip::-webkit-scrollbar { display: none; }
        #featuredStrip .feat-card { flex: 0 0 82% !important; min-width: 240px !important; scroll-snap-align: start; }
        #playModal:not(.hidden) { padding: 8px !important; }
        #playModal:not(.hidden) #modalShell { width: 100% !important; max-height: calc(100dvh - 16px) !important; border-radius: 16px !important; }
        #frameBox { min-height: 54dvh; }
      }

      @media (max-width: 559px) {
        #gameGrid { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 10px !important; }
        #gameGrid .card-body { padding: 9px 10px !important; }
        #gameGrid .card-title { font-size: 13px !important; line-height: 1.28 !important; }
        #gameGrid .card-meta { font-size: 10px !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureUpgradedBackground() {
    if (document.getElementById("kadraBgLayer")) return;
    const bg = document.createElement("div");
    bg.id = "kadraBgLayer";
    bg.setAttribute("aria-hidden", "true");
    bg.innerHTML = `
      <div class="kdr-bg-orb kdr-bg-orb-1"></div>
      <div class="kdr-bg-orb kdr-bg-orb-2"></div>
      <div class="kdr-bg-orb kdr-bg-orb-3"></div>
      <div class="kdr-bg-beam"></div>
      <div class="kdr-bg-grid"></div>
      <div class="kdr-bg-noise"></div>
      <div class="kdr-bg-vignette"></div>
    `;
    if (document.body.firstChild) document.body.insertBefore(bg, document.body.firstChild);
    else document.body.appendChild(bg);
  }

  function tagResponsiveWrappers() {
    const topbar = document.getElementById("topbar");
    if (topbar) {
      const actionNodes = [
        document.getElementById("btnMabar"),
        document.getElementById("btnFavorites"),
        document.getElementById("btnHistory"),
        document.getElementById("btnRandom")
      ].filter(Boolean);

      if (actionNodes.length >= 2) {
        let cur = actionNodes[0].parentElement;
        while (cur && cur !== topbar) {
          if (actionNodes.every((n) => cur.contains(n))) {
            if (!cur.querySelector("#searchInput") && !cur.querySelector("#logoHome")) {
              cur.classList.add("kdr-topbar-actions");
            }
            break;
          }
          cur = cur.parentElement;
        }
      }

      const sEl = document.getElementById("searchInput");
      if (sEl && sEl.parentElement && sEl.parentElement !== topbar) {
        sEl.parentElement.classList.add("kdr-topbar-search");
      }
    }

    const hero = document.getElementById("heroSection");
    if (hero) {
      const playBtn = document.getElementById("btnHeroPlay");
      const catBtn = document.getElementById("btnHeroCatalog");
      if (playBtn && catBtn) {
        let cur = playBtn.parentElement;
        while (cur && cur !== hero) {
          if (cur.contains(catBtn)) {
            cur.classList.add("kdr-hero-cta");
            break;
          }
          cur = cur.parentElement;
        }
      }

      const totalEl = document.getElementById("heroTotalCount");
      if (totalEl) {
        let cur = totalEl.parentElement;
        while (cur && cur !== hero) {
          const txt = (cur.textContent || "").toUpperCase();
          if (txt.includes("JUDUL") && txt.includes("ULTRA") && txt.includes("MB")) {
            cur.classList.add("kdr-hero-stats");
            break;
          }
          cur = cur.parentElement;
        }
      }
    }
  }

  function ensureScrollbarHiddenStyle() {
    if (document.getElementById("kadraNoScrollbarStyle")) return;
    const style = document.createElement("style");
    style.id = "kadraNoScrollbarStyle";
    style.textContent = `
      #categoryBar {
        overflow-x: auto;
        scrollbar-width: none;
        -ms-overflow-style: none;
        cursor: grab;
        user-select: none;
        touch-action: pan-x;
      }
      #categoryBar::-webkit-scrollbar { display: none; }
      #categoryBar.is-dragging { cursor: grabbing; }
    `;
    document.head.appendChild(style);
  }

  function setupCategoryDragScroll() {
    const bar = document.getElementById("categoryBar");
    if (!bar || bar.dataset.dragBound) return;
    bar.dataset.dragBound = "1";
    ensureScrollbarHiddenStyle();

    let isDown = false;
    let moved = false;
    let startX = 0;
    let startScrollLeft = 0;

    bar.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      isDown = true;
      moved = false;
      startX = e.clientX;
      startScrollLeft = bar.scrollLeft;
      bar.classList.add("is-dragging");
    });

    bar.addEventListener("pointermove", (e) => {
      if (!isDown) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) moved = true;
      if (moved) bar.scrollLeft = startScrollLeft - dx * 1.15;
    });

    const endDrag = () => {
      if (!isDown) return;
      isDown = false;
      bar.classList.remove("is-dragging");
      if (moved) {
        suppressNextCardClick = true;
        setTimeout(() => { suppressNextCardClick = false; }, 60);
      }
    };

    bar.addEventListener("pointerup", endDrag);
    bar.addEventListener("pointercancel", endDrag);
    bar.addEventListener("mouseleave", endDrag);
    bar.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && bar.scrollWidth > bar.clientWidth) {
          bar.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      },
      { passive: false }
    );
  }

  /* =========================================================
     MABAR ONLINE LOBBY ROOM (WebRTC via PeerJS 1.5.5)
     ========================================================= */

  function sanitizeRoomCode(raw) {
    return String(raw || "")
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 14);
  }

  function roomCodeToPeerId(code) {
    const clean = sanitizeRoomCode(code).replace(/^-+|-+$/g, "");
    if (!clean) return "";
    return `kadra-mabar-${clean}`;
  }

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let suffix = "";
    for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    return `KDR-${suffix}`;
  }

  function sanitizeNick(raw, fallback = "Player") {
    const clean = decodeEntitiesFallback(String(raw || ""))
      .replace(/[\r\n\t]+/g, " ")
      .trim()
      .slice(0, 18);
    return clean || fallback;
  }

  function getSavedNick() {
    try {
      const saved = localStorage.getItem(STORAGE_NICK);
      return saved ? sanitizeNick(saved, "") : "";
    } catch {
      return "";
    }
  }

  function saveNick(nick) {
    try {
      if (nick) localStorage.setItem(STORAGE_NICK, nick);
    } catch {}
  }

  function getCurrentNick(fallback = "Player") {
    const inp = document.getElementById("mabarNick");
    const val = sanitizeNick(inp?.value || getSavedNick(), "");
    const finalNick = val || fallback;
    if (inp && !inp.value.trim()) inp.value = finalNick;
    saveNick(finalNick);
    return finalNick;
  }

  function getAvatarInitial(nick) {
    const clean = String(nick || "?").trim();
    return clean ? clean.charAt(0).toUpperCase() : "?";
  }

  function getAvatarColor(seedStr) {
    let hash = 0;
    const s = String(seedStr || "k");
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
    const h1 = Math.abs(hash) % 360;
    const h2 = (h1 + 42) % 360;
    return `linear-gradient(135deg, hsl(${h1}, 72%, 48%), hsl(${h2}, 68%, 34%))`;
  }

  function formatTimeShort(ts = Date.now()) {
    try {
      const d = new Date(ts);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    } catch {
      return "";
    }
  }

  function pushMabarActivity(text, tone = "info") {
    const clean = String(text || "").trim();
    if (!clean) return;
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: clean.slice(0, 140),
      tone,
      ts: Date.now()
    };
    const prev = mabarNet.activity[0];
    if (prev && prev.text === entry.text && entry.ts - prev.ts < 1200) return;
    mabarNet.activity = [entry, ...mabarNet.activity].slice(0, 10);
  }

  function getMabarGames() {
    const list = state.allGames.filter((g) => matchesCategory(g, "mabar"));
    if (list.length) return list;
    const fallback = CURATED_GAMES.filter((g) => (g.genres || []).includes("mabar"));
    return fallback.length ? fallback : CURATED_GAMES;
  }

  function findGameById(gameId) {
    if (!gameId) return null;
    return (
      state.allGames.find((g) => g.id === gameId) ||
      CURATED_GAMES.find((g) => g.id === gameId) ||
      ORIGINALS.find((g) => g.id === gameId) ||
      null
    );
  }

  function serializeGameMeta(game) {
    if (!game) return null;
    return {
      id: String(game.id || "").slice(0, 80),
      title: decodeEntitiesFallback(String(game.title || "Game Mabar")).slice(0, 80),
      url: String(game.url || "").slice(0, 300),
      meta: decodeEntitiesFallback(String(game.meta || "MULTIPLAYER · WEB")).slice(0, 60),
      badge: String(game.badge || "").slice(0, 24),
      thumb: isRemoteHttpUrl(game.thumb) ? String(game.thumb).slice(0, 400) : "",
      isOriginal: Boolean(game.isOriginal),
      controlsHint: game.controlsHint ? decodeEntitiesFallback(String(game.controlsHint)).slice(0, 140) : ""
    };
  }

  function sanitizeGameMeta(rawMeta) {
    if (!rawMeta || typeof rawMeta !== "object") return null;
    const url = String(rawMeta.url || "").trim();
    if (!url || !isSafeEmbedUrl(url)) return null;
    const title = decodeEntitiesFallback(String(rawMeta.title || "Game Mabar")).slice(0, 80);
    const meta = decodeEntitiesFallback(String(rawMeta.meta || "MULTIPLAYER · WEB")).slice(0, 60);
    const id = String(rawMeta.id || "").slice(0, 80);
    const thumb = isRemoteHttpUrl(rawMeta.thumb) ? rawMeta.thumb : makeFallbackSvg(title, meta, "overlay");
    return {
      id: id || `remote-${Date.now()}`,
      title,
      url,
      meta,
      badge: String(rawMeta.badge || "MABAR").slice(0, 24),
      thumb,
      isOriginal: Boolean(rawMeta.isOriginal || id.startsWith("kadra-")),
      controlsHint: rawMeta.controlsHint ? decodeEntitiesFallback(String(rawMeta.controlsHint)).slice(0, 140) : ""
    };
  }

  function buildRoomInviteUrl(code, gameId = "") {
    const url = new URL(window.location.href);
    url.searchParams.set("room", code);
    if (gameId) url.searchParams.set("game", gameId);
    else url.searchParams.delete("game");
    return url.toString();
  }

  function syncUrlRoom(code, gameId = "") {
    try {
      const url = new URL(window.location.href);
      if (code) {
        url.searchParams.set("room", code);
        if (gameId) url.searchParams.set("game", gameId);
        else url.searchParams.delete("game");
      } else {
        url.searchParams.delete("room");
        url.searchParams.delete("game");
      }
      window.history.replaceState({}, "", url.toString());
    } catch {}
    const legacyInp = document.getElementById("roomCode");
    if (legacyInp) legacyInp.value = code || "";
    state.activeRoom = code || "";
  }

  function ensureFloatingToast() {
    let el = document.getElementById("kdrFloatingToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "kdrFloatingToast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    return el;
  }

  function showMabarToast(text, tone = "ok") {
    const msg = String(text || "").trim();
    if (!msg) return;
    const toast = ensureFloatingToast();
    toast.className = `is-visible tone-${tone}`;
    toast.textContent = msg;
    clearTimeout(showMabarToast._t);
    showMabarToast._t = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 3000);
  }

  function copyMabarText(text, successMsg = "Tersalin!") {
    const fallbackCopy = () => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
      setMabarNotice(successMsg, "ok");
      showMabarToast(successMsg, "ok");
      syncMabarHubUI();
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setMabarNotice(successMsg, "ok");
          showMabarToast(successMsg, "ok");
          syncMabarHubUI();
        })
        .catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.dataset.kadraPeerjs = "1";
      script.onload = () => {
        if (typeof window.Peer === "function") resolve(window.Peer);
        else {
          script.remove();
          reject(new Error("PeerJS gagal diinisialisasi."));
        }
      };
      script.onerror = () => {
        script.remove();
        reject(new Error(`Gagal memuat ${src}`));
      };
      document.head.appendChild(script);
    });
  }

  function loadPeerJs() {
    if (typeof window.Peer === "function") return Promise.resolve(window.Peer);
    if (peerJsLoadPromise) return peerJsLoadPromise;
    peerJsLoadPromise = (async () => {
      for (const cdnUrl of PEERJS_CDNS) {
        try {
          return await loadScriptOnce(cdnUrl);
        } catch {}
      }
      peerJsLoadPromise = null;
      throw new Error("Tidak dapat terhubung ke CDN PeerJS. Cek koneksi internet.");
    })();
    return peerJsLoadPromise;
  }

  function setMabarNotice(message, tone = "info") {
    mabarNet.notice = String(message || "");
    mabarNet.noticeTone = tone;
  }

  function sanitizeRoomPayload(rawRoom) {
    if (!rawRoom || typeof rawRoom !== "object") return null;
    const code = sanitizeRoomCode(rawRoom.code).replace(/^-+|-+$/g, "");
    if (!code) return null;
    const rawMembers = Array.isArray(rawRoom.members) ? rawRoom.members.slice(0, MAX_MABAR_PLAYERS) : [];
    const seen = new Set();
    const members = [];
    for (const m of rawMembers) {
      if (!m || typeof m !== "object") continue;
      const cid = String(m.clientId || "").slice(0, 40);
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      members.push({
        clientId: cid,
        nick: sanitizeNick(m.nick, "Player"),
        isHost: Boolean(m.isHost || cid === rawRoom.hostClientId),
        ready: Boolean(m.ready),
        inGame: Boolean(m.inGame),
        joinedAt: Number(m.joinedAt || Date.now())
      });
    }
    return {
      code,
      gameId: String(rawRoom.gameId || "").slice(0, 80),
      gameMeta: sanitizeGameMeta(rawRoom.gameMeta),
      hostClientId: String(rawRoom.hostClientId || "").slice(0, 40),
      status: rawRoom.status === "playing" ? "playing" : "lobby",
      launchNonce: String(rawRoom.launchNonce || "").slice(0, 40),
      startedAt: Number(rawRoom.startedAt || 0),
      updatedAt: Number(rawRoom.updatedAt || Date.now()),
      members
    };
  }

  function clearConnectTimer() {
    if (mabarNet.connectTimer) {
      clearTimeout(mabarNet.connectTimer);
      mabarNet.connectTimer = null;
    }
  }

  function clearHeartbeatTimer() {
    if (mabarNet.heartbeatTimer) {
      clearInterval(mabarNet.heartbeatTimer);
      mabarNet.heartbeatTimer = null;
    }
  }

  function clearLaunchTimers() {
    if (mabarNet.launchTimer) {
      clearTimeout(mabarNet.launchTimer);
      mabarNet.launchTimer = null;
    }
    if (mabarNet.backupLaunchTimer) {
      clearTimeout(mabarNet.backupLaunchTimer);
      mabarNet.backupLaunchTimer = null;
    }
  }

  function startGuestHeartbeat(conn, myToken) {
    clearHeartbeatTimer();
    mabarNet.lastPongAt = Date.now();
    mabarNet.heartbeatTimer = setInterval(() => {
      if (
        mabarNet.sessionToken !== myToken ||
        mabarNet.role !== "guest" ||
        mabarNet.hostConn !== conn ||
        !conn
      ) {
        clearHeartbeatTimer();
        return;
      }
      if (Date.now() - mabarNet.lastPongAt > MABAR_PONG_TIMEOUT_MS) {
        destroyMabarSession(true, false);
        mabarNet.status = "error";
        setMabarNotice("Koneksi ke host terputus (tidak merespons).", "err");
        showMabarToast("Koneksi ke host terputus.", "err");
        syncMabarHubUI();
        return;
      }
      if (conn.open) {
        try { conn.send({ type: "ping", ts: Date.now() }); } catch {}
      }
    }, MABAR_PING_INTERVAL_MS);
  }

  function destroyMabarSession(silent = false, notifyRemote = false) {
    mabarNet.sessionToken += 1;
    clearConnectTimer();
    clearHeartbeatTimer();
    clearLaunchTimers();
    mabarNet.lastPongAt = 0;
    mabarNet.initialSyncDone = false;
    state.pendingLaunchRoom = null;

    if (notifyRemote) {
      if (mabarNet.role === "host" && mabarNet.connections.size) {
        for (const conn of mabarNet.connections.values()) {
          try { if (conn.open) conn.send({ type: "room-closed" }); } catch {}
        }
      } else if (mabarNet.role === "guest" && mabarNet.hostConn && mabarNet.hostConn.open) {
        try { mabarNet.hostConn.send({ type: "leave", clientId: state.clientId }); } catch {}
      }
    }

    for (const conn of mabarNet.connections.values()) {
      try { conn.close(); } catch {}
    }
    mabarNet.connections.clear();
    mabarNet.peerToClient.clear();

    if (mabarNet.hostConn) {
      try { mabarNet.hostConn.close(); } catch {}
      mabarNet.hostConn = null;
    }

    if (mabarNet.peer) {
      try { mabarNet.peer.destroy(); } catch {}
      mabarNet.peer = null;
    }

    mabarNet.role = "none";
    mabarNet.status = "idle";
    mabarNet.roomCode = "";
    mabarNet.room = null;
    mabarNet.activity = [];
    syncInGameRoomBar();

    if (!silent) {
      syncUrlRoom("", "");
      setMabarNotice("Kamu sudah keluar dari room. Buat room baru atau gabung kode lain.", "info");
      syncMabarHubUI();
    }
  }

  function broadcastFromHost(type = "room-state", eventText = "", eventTone = "info") {
    if (mabarNet.role !== "host" || !mabarNet.room) return;
    mabarNet.room.updatedAt = Date.now();
    const payload = {
      type,
      room: mabarNet.room,
      event: eventText || "",
      eventTone
    };
    for (const [peerId, conn] of mabarNet.connections.entries()) {
      if (!conn || !conn.open) continue;
      try {
        conn.send(payload);
      } catch {
        handleHostPeerDisconnect(peerId);
      }
    }
  }

  function reportLocalInGameState(inGame) {
    if (mabarNet.status !== "online" || !mabarNet.room) return;
    if (mabarNet.role === "host") {
      const me = mabarNet.room.members.find((m) => m.clientId === state.clientId);
      if (me && Boolean(me.inGame) !== Boolean(inGame)) {
        me.inGame = Boolean(inGame);
        broadcastFromHost("room-state", "");
        syncMabarHubUI();
      }
    } else if (mabarNet.role === "guest" && mabarNet.hostConn?.open) {
      try {
        mabarNet.hostConn.send({ type: "player-state", inGame: Boolean(inGame) });
      } catch {}
    }
    syncInGameRoomBar();
  }

  function handleHostPeerDisconnect(peerId) {
    const conn = mabarNet.connections.get(peerId);
    mabarNet.connections.delete(peerId);
    const clientId = mabarNet.peerToClient.get(peerId);
    mabarNet.peerToClient.delete(peerId);
    if (conn) {
      try { conn.close(); } catch {}
    }
    if (!mabarNet.room || !clientId) return;
    const target = mabarNet.room.members.find((m) => m.clientId === clientId);
    if (!target || target.isHost) return;
    mabarNet.room.members = mabarNet.room.members.filter((m) => m.clientId !== clientId);
    const evText = `${target.nick} keluar dari room.`;
    setMabarNotice(evText, "info");
    pushMabarActivity(evText, "info");
    showMabarToast(evText, "info");
    broadcastFromHost("room-state", evText, "info");
    syncMabarHubUI();
  }

  function handleHostIncomingData(conn, msg) {
    if (!msg || typeof msg !== "object" || mabarNet.role !== "host" || !mabarNet.room) return;

    if (msg.type === "join") {
      const clientId = String(msg.clientId || "").slice(0, 40);
      if (!clientId || clientId === state.clientId) return;
      const nick = sanitizeNick(msg.nick, "Player");
      const existingIdx = mabarNet.room.members.findIndex((m) => m.clientId === clientId);

      if (existingIdx === -1 && mabarNet.room.members.length >= MAX_MABAR_PLAYERS) {
        try {
          conn.send({ type: "room-error", message: `Room sudah penuh (maksimal ${MAX_MABAR_PLAYERS} pemain).` });
        } catch {}
        setTimeout(() => { try { conn.close(); } catch {} }, 250);
        return;
      }

      mabarNet.connections.set(conn.peer, conn);
      mabarNet.peerToClient.set(conn.peer, clientId);

      if (existingIdx >= 0) {
        mabarNet.room.members[existingIdx].nick = nick;
      } else {
        mabarNet.room.members.push({
          clientId,
          nick,
          isHost: false,
          ready: false,
          inGame: false,
          joinedAt: Date.now()
        });
      }

      const evText = `${nick} bergabung ke room.`;
      setMabarNotice(evText, "ok");
      pushMabarActivity(evText, "ok");
      showMabarToast(evText, "ok");
      broadcastFromHost("room-state", evText, "ok");
      syncMabarHubUI();
      return;
    }

    const mappedClientId = mabarNet.peerToClient.get(conn.peer);
    if (!mappedClientId) return;
    const member = mabarNet.room.members.find((m) => m.clientId === mappedClientId);

    if (msg.type === "toggle-ready" && member) {
      member.ready = Boolean(msg.ready);
      const evText = member.ready ? `${member.nick} sudah SIAP!` : `${member.nick} membatalkan siap.`;
      setMabarNotice(evText, member.ready ? "ok" : "info");
      pushMabarActivity(evText, member.ready ? "ok" : "info");
      broadcastFromHost("room-state", evText, member.ready ? "ok" : "info");
      syncMabarHubUI();
    } else if (msg.type === "player-state" && member) {
      member.inGame = Boolean(msg.inGame);
      broadcastFromHost("room-state", "");
      syncMabarHubUI();
    } else if (msg.type === "update-nick" && member) {
      const nextNick = sanitizeNick(msg.nick, member.nick);
      if (nextNick && nextNick !== member.nick) {
        const oldNick = member.nick;
        member.nick = nextNick;
        const evText = `${oldNick} ganti nama jadi ${nextNick}.`;
        setMabarNotice(evText, "info");
        pushMabarActivity(evText, "info");
        broadcastFromHost("room-state", evText, "info");
        syncMabarHubUI();
      }
    } else if (msg.type === "leave") {
      handleHostPeerDisconnect(conn.peer);
    } else if (msg.type === "ping") {
      try { conn.send({ type: "pong", ts: Number(msg.ts || 0) }); } catch {}
    }
  }

  function resolveRoomGame(room) {
    if (!room) return null;
    const localGame = findGameById(room.gameId);
    if (localGame) return localGame;
    return sanitizeGameMeta(room.gameMeta);
  }

  function handleRoomLaunch(room, immediate = false) {
    if (!room || !room.gameId) return;
    const nonce = String(room.launchNonce || "");
    if (!immediate && nonce && nonce === state.lastHandledLaunchNonce) return;

    const targetGame = resolveRoomGame(room);
    if (!targetGame) {
      if (!state.catalogLoaded) {
        state.pendingLaunchRoom = room;
        showMabarToast("Menyiapkan game dari Host...", "info");
      } else {
        showMabarToast("Game dari Host tidak ditemukan di katalog.", "err");
      }
      return;
    }

    state.lastHandledLaunchNonce = nonce;
    state.pendingLaunchRoom = null;
    clearLaunchTimers();

    const startNow = () => {
      closeMabar();
      openGame(targetGame.id, targetGame);
    };

    if (immediate) {
      startNow();
    } else {
      showMabarToast(`Host memulai ${targetGame.title}! Masuk otomatis...`, "ok");
      mabarNet.launchTimer = setTimeout(() => {
        mabarNet.launchTimer = null;
        startNow();
      }, 350);
    }
  }

  async function createOnlineRoom(retry = 0) {
    const nick = getCurrentNick("Host");
    const initGameId =
      document.getElementById("mabarInitGameSelect")?.value ||
      document.getElementById("mabarGameSelect")?.value ||
      getMabarGames()[0]?.id ||
      "";
    const initGame = findGameById(initGameId);
    const code = generateRoomCode();
    const peerId = roomCodeToPeerId(code);

    destroyMabarSession(true, false);
    const myToken = mabarNet.sessionToken;
    mabarNet.role = "host";
    mabarNet.status = "connecting";
    mabarNet.roomCode = code;
    setMabarNotice(`Membuat room online ${code}...`, "info");
    syncMabarHubUI();

    let PeerCtor;
    try {
      PeerCtor = await loadPeerJs();
    } catch (err) {
      if (mabarNet.sessionToken !== myToken) return;
      mabarNet.role = "none";
      mabarNet.status = "error";
      setMabarNotice(err.message || "Gagal memuat server Mabar.", "err");
      syncMabarHubUI();
      return;
    }

    if (mabarNet.sessionToken !== myToken) return;

    let peer;
    try {
      peer = new PeerCtor(peerId);
    } catch {
      mabarNet.role = "none";
      mabarNet.status = "error";
      setMabarNotice("Browser gagal membuat koneksi WebRTC.", "err");
      syncMabarHubUI();
      return;
    }

    mabarNet.peer = peer;
    clearConnectTimer();
    mabarNet.connectTimer = setTimeout(() => {
      if (mabarNet.sessionToken !== myToken || mabarNet.status === "online") return;
      destroyMabarSession(true, false);
      mabarNet.status = "error";
      setMabarNotice("Timeout menghubungi server signaling PeerJS. Coba lagi.", "err");
      syncMabarHubUI();
    }, 12000);

    peer.on("open", () => {
      if (mabarNet.sessionToken !== myToken) {
        try { peer.destroy(); } catch {}
        return;
      }
      clearConnectTimer();
      mabarNet.status = "online";
      mabarNet.initialSyncDone = true;
      mabarNet.room = {
        code,
        gameId: initGameId,
        gameMeta: serializeGameMeta(initGame),
        hostClientId: state.clientId,
        status: "lobby",
        launchNonce: "",
        startedAt: 0,
        updatedAt: Date.now(),
        members: [
          {
            clientId: state.clientId,
            nick,
            isHost: true,
            ready: true,
            inGame: false,
            joinedAt: Date.now()
          }
        ]
      };
      mabarNet.activity = [];
      pushMabarActivity(`${nick} membuat room ${code}.`, "ok");
      syncUrlRoom(code, initGameId);
      setMabarNotice(`Room ${code} aktif! Kirim kode atau link invite ke teman.`, "ok");
      syncMabarHubUI();
    });

    peer.on("connection", (conn) => {
      if (mabarNet.sessionToken !== myToken) {
        try { conn.close(); } catch {}
        return;
      }
      conn.on("data", (msg) => handleHostIncomingData(conn, msg));
      conn.on("close", () => handleHostPeerDisconnect(conn.peer));
      conn.on("error", () => handleHostPeerDisconnect(conn.peer));
    });

    peer.on("disconnected", () => {
      if (mabarNet.sessionToken !== myToken || peer.destroyed) return;
      setTimeout(() => {
        if (mabarNet.peer === peer && !peer.destroyed) {
          try { peer.reconnect(); } catch {}
        }
      }, 1500);
    });

    peer.on("error", (err) => {
      if (mabarNet.sessionToken !== myToken) return;
      clearConnectTimer();
      if (err && err.type === "unavailable-id" && retry < 3) {
        createOnlineRoom(retry + 1);
        return;
      }
      const errType = err?.type || "";
      destroyMabarSession(true, false);
      mabarNet.status = "error";
      setMabarNotice(
        errType === "network" || errType === "server-error"
          ? "Gagal terhubung ke server signaling. Cek internet kamu lalu coba lagi."
          : `Koneksi room gagal (${errType || "error"}). Coba buat room ulang.`,
        "err"
      );
      syncMabarHubUI();
    });
  }

  async function joinOnlineRoom(rawCode) {
    const cleanCode = sanitizeRoomCode(rawCode).replace(/^-+|-+$/g, "");
    if (!cleanCode) {
      setMabarNotice("Masukkan kode room teman dulu (contoh: KDR-7X2P).", "err");
      syncMabarHubUI();
      document.getElementById("mabarJoinCode")?.focus();
      return;
    }

    const hostPeerId = roomCodeToPeerId(cleanCode);
    const nick = getCurrentNick("Player-" + Math.floor(Math.random() * 90 + 10));

    destroyMabarSession(true, false);
    const myToken = mabarNet.sessionToken;
    mabarNet.role = "guest";
    mabarNet.status = "connecting";
    mabarNet.roomCode = cleanCode;
    setMabarNotice(`Menyambungkan ke room ${cleanCode}...`, "info");
    syncMabarHubUI();

    let PeerCtor;
    try {
      PeerCtor = await loadPeerJs();
    } catch (err) {
      if (mabarNet.sessionToken !== myToken) return;
      mabarNet.role = "none";
      mabarNet.status = "error";
      setMabarNotice(err.message || "Gagal memuat server Mabar.", "err");
      syncMabarHubUI();
      return;
    }

    if (mabarNet.sessionToken !== myToken) return;

    let peer;
    try {
      peer = new PeerCtor();
    } catch {
      mabarNet.role = "none";
      mabarNet.status = "error";
      setMabarNotice("Browser gagal membuat koneksi WebRTC.", "err");
      syncMabarHubUI();
      return;
    }

    mabarNet.peer = peer;
    clearConnectTimer();
    mabarNet.connectTimer = setTimeout(() => {
      if (mabarNet.sessionToken !== myToken || mabarNet.status === "online") return;
      destroyMabarSession(true, false);
      mabarNet.status = "error";
      setMabarNotice(`Tidak ada balasan dari room ${cleanCode}. Pastikan host sedang membuka web.`, "err");
      syncMabarHubUI();
    }, 12000);

    peer.on("open", () => {
      if (mabarNet.sessionToken !== myToken) {
        try { peer.destroy(); } catch {}
        return;
      }
      const conn = peer.connect(hostPeerId, { reliable: true });
      mabarNet.hostConn = conn;

      conn.on("open", () => {
        if (mabarNet.sessionToken !== myToken) return;
        try {
          conn.send({ type: "join", clientId: state.clientId, nick });
        } catch {}
      });

      conn.on("data", (msg) => {
        if (mabarNet.sessionToken !== myToken || !msg || typeof msg !== "object") return;
        mabarNet.lastPongAt = Date.now();
        if (msg.type === "pong") return;

        if (msg.type === "back-to-lobby") {
          const safeRoom = sanitizeRoomPayload(msg.room);
          if (safeRoom) {
            mabarNet.room = safeRoom;
            mabarNet.roomCode = safeRoom.code;
          }
          clearLaunchTimers();
          state.pendingLaunchRoom = null;
          if (state.activeGame) closeModal(true);
          openMabar();
          const evText = msg.event || "Host memanggil semua anggota kembali ke lobi.";
          setMabarNotice(evText, "info");
          pushMabarActivity(evText, "info");
          showMabarToast(evText, "info");
          syncMabarHubUI();
          return;
        }

        if (msg.type === "room-state" || msg.type === "game-start") {
          const safeRoom = sanitizeRoomPayload(msg.room);
          if (!safeRoom) return;
          const wasSynced = mabarNet.initialSyncDone;
          clearConnectTimer();
          mabarNet.status = "online";
          mabarNet.room = safeRoom;
          mabarNet.roomCode = safeRoom.code;
          mabarNet.initialSyncDone = true;
          if (!mabarNet.heartbeatTimer) startGuestHeartbeat(conn, myToken);
          syncUrlRoom(safeRoom.code, safeRoom.gameId);

          if (msg.event) {
            const tone = msg.eventTone || "ok";
            setMabarNotice(msg.event, tone);
            pushMabarActivity(msg.event, tone);
            if (wasSynced) showMabarToast(msg.event, tone);
          } else if (!wasSynced) {
            const joinNote = `Berhasil masuk room ${safeRoom.code}.`;
            setMabarNotice(joinNote, "ok");
            pushMabarActivity(joinNote, "ok");
          }

          if (!wasSynced && safeRoom.status === "playing" && safeRoom.gameId && msg.type !== "game-start") {
            const runningGame = resolveRoomGame(safeRoom);
            setMabarNotice(
              `Room sedang bermain ${runningGame ? runningGame.title : "game"}. Tekan "Ikut Masuk Game".`,
              "ok"
            );
          }

          syncMabarHubUI();

          const shouldLaunch =
            msg.type === "game-start" ||
            (wasSynced &&
              safeRoom.status === "playing" &&
              Boolean(safeRoom.launchNonce) &&
              safeRoom.launchNonce !== state.lastHandledLaunchNonce);

          if (shouldLaunch) {
            handleRoomLaunch(safeRoom, false);
          }
        } else if (msg.type === "room-closed") {
          destroyMabarSession(true, false);
          syncUrlRoom("", "");
          setMabarNotice("Host telah menutup room.", "err");
          showMabarToast("Host menutup room.", "err");
          syncMabarHubUI();
        } else if (msg.type === "room-error") {
          destroyMabarSession(true, false);
          setMabarNotice(msg.message || "Gagal masuk ke room.", "err");
          showMabarToast(msg.message || "Gagal masuk ke room.", "err");
          syncMabarHubUI();
        }
      });

      conn.on("close", () => {
        if (mabarNet.sessionToken !== myToken) return;
        clearConnectTimer();
        destroyMabarSession(true, false);
        mabarNet.status = "error";
        setMabarNotice("Koneksi ke host terputus.", "err");
        showMabarToast("Koneksi ke host terputus.", "err");
        syncMabarHubUI();
      });

      conn.on("error", () => {
        if (mabarNet.sessionToken !== myToken) return;
        clearConnectTimer();
        destroyMabarSession(true, false);
        mabarNet.status = "error";
        setMabarNotice("Gagal terhubung ke host room.", "err");
        syncMabarHubUI();
      });
    });

    peer.on("error", (err) => {
      if (mabarNet.sessionToken !== myToken) return;
      clearConnectTimer();
      const errType = err?.type || "";
      destroyMabarSession(true, false);
      mabarNet.status = "error";
      if (errType === "peer-unavailable") {
        setMabarNotice(`Room ${cleanCode} tidak ditemukan atau host belum aktif.`, "err");
      } else {
        setMabarNotice(`Gagal bergabung (${errType || "koneksi"}). Pastikan internet aktif.`, "err");
      }
      syncMabarHubUI();
    });
  }

  function getMabarModalCard(modal) {
    const anchor =
      document.getElementById("btnFilterMabar") ||
      document.getElementById("roomCode") ||
      document.getElementById("btnCloseMabar");

    if (anchor && modal.contains(anchor)) {
      let cur = anchor;
      while (cur && cur.parentElement && cur.parentElement !== modal) {
        cur = cur.parentElement;
      }
      if (cur && cur !== modal && cur.id !== "mabarBackdrop") {
        return cur;
      }
    }

    for (const child of Array.from(modal.children)) {
      if (child.id !== "mabarBackdrop" && child.tagName !== "STYLE" && child.tagName !== "SCRIPT") {
        return child;
      }
    }
    return modal;
  }

  function hideLegacyRoomRow(card) {
    const roomInput = document.getElementById("roomCode");
    const copyBtn = document.getElementById("btnCopyRoom");
    if (!roomInput) return;

    const row = roomInput.parentElement;
    const isSafeRow =
      row &&
      row !== card &&
      !row.contains(card) &&
      row.id !== "mabarHubPanel" &&
      !row.querySelector("#mabarHubPanel, #mabarRoomView, #btnFilterMabar, #btnCloseMabar, h1, h2, h3");

    if (isSafeRow) {
      row.classList.add("kdr-legacy-hidden");
    } else {
      roomInput.classList.add("kdr-legacy-hidden");
      if (copyBtn) copyBtn.classList.add("kdr-legacy-hidden");
    }
  }

  function ensureInGameRoomBar() {
    const shell = document.getElementById("modalShell");
    const frameBox = document.getElementById("frameBox");
    if (!shell || !frameBox) return null;
    let bar = document.getElementById("mabarInGameBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "mabarInGameBar";
      bar.className = "kdr-ingame-bar hidden";
      bar.innerHTML = `
        <div class="kdr-ingame-left">
          <span class="kdr-conn-dot online"></span>
          <span id="mabarInGameText">Room Online</span>
        </div>
        <div class="kdr-ingame-actions">
          <button type="button" id="btnInGameLobby" class="kdr-mabar-btn compact">Lobi Room</button>
          <button type="button" id="btnInGameRecall" class="kdr-mabar-btn compact primary kdr-mabar-hidden">Panggil ke Lobi</button>
        </div>
      `;
      shell.insertBefore(bar, frameBox);
      bar.addEventListener("click", (e) => {
        if (e.target.closest("#btnInGameLobby")) {
          openMabar();
        } else if (e.target.closest("#btnInGameRecall")) {
          callRoomBackToLobby();
        }
      });
    }
    return bar;
  }

  function syncInGameRoomBar() {
    const bar = ensureInGameRoomBar();
    if (!bar) return;
    const inRoom = Boolean(mabarNet.status === "online" && mabarNet.room);
    const show = Boolean(inRoom && state.activeGame);
    setElVisible(bar, show, "flex");
    if (!show) return;

    const members = Array.isArray(mabarNet.room.members) ? mabarNet.room.members : [];
    const playingCount = members.filter((m) => m.inGame).length;
    const txt = document.getElementById("mabarInGameText");
    if (txt) {
      txt.textContent = `Room ${mabarNet.room.code} · ${members.length} Pemain${playingCount ? ` · ${playingCount} Main` : ""}`;
    }
    const recallBtn = document.getElementById("btnInGameRecall");
    setElVisible(recallBtn, mabarNet.role === "host", "inline-flex");
  }

  function callRoomBackToLobby() {
    if (mabarNet.role !== "host" || !mabarNet.room) return;
    clearLaunchTimers();
    mabarNet.room.status = "lobby";
    mabarNet.room.launchNonce = "";
    mabarNet.room.members.forEach((m) => { m.inGame = false; });
    const evText = "Host memanggil semua anggota kembali ke lobi room.";
    setMabarNotice(evText, "info");
    pushMabarActivity(evText, "info");
    showMabarToast(evText, "info");
    broadcastFromHost("back-to-lobby", evText, "info");
    if (state.activeGame) closeModal(true);
    openMabar();
    syncMabarHubUI();
  }

  function launchRoomGameFromHost() {
    if (mabarNet.role !== "host" || !mabarNet.room) return;
    const gameId =
      document.getElementById("mabarGameSelect")?.value ||
      mabarNet.room.gameId ||
      getMabarGames()[0]?.id ||
      "";
    const game = findGameById(gameId);
    const launchNonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    mabarNet.room.gameId = gameId;
    mabarNet.room.gameMeta = serializeGameMeta(game);
    mabarNet.room.status = "playing";
    mabarNet.room.launchNonce = launchNonce;
    mabarNet.room.startedAt = Date.now();
    const hostMember = mabarNet.room.members.find((m) => m.clientId === state.clientId);
    if (hostMember) hostMember.inGame = true;

    state.lastHandledLaunchNonce = launchNonce;
    const evText = `Host memulai ${game ? game.title : "game"}!`;
    pushMabarActivity(evText, "ok");
    setMabarNotice(evText, "ok");
    showMabarToast(`${evText} Semua anggota diajak masuk.`, "ok");

    broadcastFromHost("game-start", evText, "ok");
    clearLaunchTimers();
    mabarNet.backupLaunchTimer = setTimeout(() => {
      if (mabarNet.role === "host" && mabarNet.room && mabarNet.room.launchNonce === launchNonce) {
        broadcastFromHost("room-state", "");
      }
    }, 650);

    syncMabarHubUI();
    closeMabar();
    if (gameId) openGame(gameId, game);
    else jumpToCategory("mabar");
  }

  function bindMabarPanelEvents(panel) {
    if (!panel || panel.dataset.eventsBound === "1") return;
    panel.dataset.eventsBound = "1";

    panel.addEventListener("input", (e) => {
      if (e.target.id === "mabarNick") {
        const clean = sanitizeNick(e.target.value, "");
        if (clean) saveNick(clean);
        clearTimeout(mabarNet.nickTimer);
        mabarNet.nickTimer = setTimeout(() => {
          if (mabarNet.status !== "online" || !mabarNet.room || !clean) return;
          if (mabarNet.role === "host") {
            const me = mabarNet.room.members.find((m) => m.clientId === state.clientId);
            if (me && me.nick !== clean) {
              const old = me.nick;
              me.nick = clean;
              const evText = `${old} ganti nama jadi ${clean}.`;
              pushMabarActivity(evText, "info");
              broadcastFromHost("room-state", evText, "info");
              syncMabarHubUI();
            }
          } else if (mabarNet.role === "guest" && mabarNet.hostConn?.open) {
            try { mabarNet.hostConn.send({ type: "update-nick", nick: clean }); } catch {}
          }
        }, 420);
      } else if (e.target.id === "mabarJoinCode") {
        const pos = e.target.selectionStart;
        const clean = sanitizeRoomCode(e.target.value);
        if (e.target.value !== clean) {
          e.target.value = clean;
          try { e.target.setSelectionRange(pos, pos); } catch {}
        }
      }
    });

    panel.addEventListener("keydown", (e) => {
      if (e.target.id === "mabarJoinCode" && e.key === "Enter") {
        e.preventDefault();
        joinOnlineRoom(e.target.value);
      }
    });

    panel.addEventListener("change", (e) => {
      if (e.target.id === "mabarGameSelect") {
        if (mabarNet.role !== "host" || !mabarNet.room) return;
        const nextGameId = e.target.value;
        const game = findGameById(nextGameId);
        mabarNet.room.gameId = nextGameId;
        mabarNet.room.gameMeta = serializeGameMeta(game);
        const evText = `Host memilih game: ${game ? game.title : "Mabar"}.`;
        syncUrlRoom(mabarNet.room.code, nextGameId);
        setMabarNotice(evText, "info");
        pushMabarActivity(evText, "info");
        broadcastFromHost("room-state", evText, "info");
        syncMabarHubUI();
      }
    });

    panel.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      switch (btn.id) {
        case "btnMabarCreate":
          createOnlineRoom(0);
          break;
        case "btnMabarJoin":
          joinOnlineRoom(document.getElementById("mabarJoinCode")?.value || "");
          break;
        case "btnMabarCopyCode":
          if (mabarNet.roomCode) copyMabarText(mabarNet.roomCode, `Kode room ${mabarNet.roomCode} tersalin!`);
          break;
        case "btnMabarCopyLink":
          if (mabarNet.roomCode) {
            copyMabarText(buildRoomInviteUrl(mabarNet.roomCode, mabarNet.room?.gameId || ""), "Link invite room tersalin!");
          }
          break;
        case "btnMabarReady": {
          if (mabarNet.role !== "guest" || !mabarNet.room || !mabarNet.hostConn?.open) return;
          const me = mabarNet.room.members.find((m) => m.clientId === state.clientId);
          const nextReady = !(me && me.ready);
          try { mabarNet.hostConn.send({ type: "toggle-ready", ready: nextReady }); } catch {}
          break;
        }
        case "btnMabarJoinRunning":
          if (mabarNet.room && mabarNet.room.gameId) {
            handleRoomLaunch(mabarNet.room, true);
          }
          break;
        case "btnMabarPlayGame":
          launchRoomGameFromHost();
          break;
        case "btnMabarBackLobby":
          callRoomBackToLobby();
          break;
        case "btnMabarLeave":
          destroyMabarSession(false, true);
          break;
        default:
          break;
      }
    });
  }

  function ensureMabarHubUi() {
    const modal = document.getElementById("mabarModal");
    if (!modal) return null;

    const host = getMabarModalCard(modal);
    if (host && host !== modal) {
      host.classList.add("kdr-mabar-modal-card");
    }
    hideLegacyRoomRow(host);

    const oldStyle = document.getElementById("kadraMabarFixStyle");
    if (oldStyle) oldStyle.remove();

    if (!document.getElementById("kadraMabarFixStyleV3")) {
      const style = document.createElement("style");
      style.id = "kadraMabarFixStyleV3";
      style.textContent = `
        #kdrFloatingToast {
          position: fixed;
          top: 18px;
          left: 50%;
          transform: translate(-50%, -18px);
          z-index: 10080;
          padding: 10px 16px;
          border-radius: 999px;
          font-size: 13px;
          font-weight: 700;
          color: #f4f5f7;
          background: rgba(12, 16, 23, 0.94);
          border: 1px solid rgba(255, 255, 255, 0.16);
          box-shadow: 0 18px 46px rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.22s ease, transform 0.22s ease;
          max-width: min(92vw, 460px);
          text-align: center;
        }
        #kdrFloatingToast.is-visible { opacity: 1; transform: translate(-50%, 0); }
        #kdrFloatingToast.tone-ok { border-color: rgba(54, 230, 121, 0.45); color: #b8ffd2; }
        #kdrFloatingToast.tone-err { border-color: rgba(255, 91, 110, 0.5); color: #ffc5cc; }

        .kdr-ingame-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          padding: 8px 12px;
          background: rgba(14, 22, 18, 0.94);
          border-bottom: 1px solid rgba(200, 255, 46, 0.24);
          color: #e8ffad;
          font-size: 12px;
          font-weight: 700;
        }
        .kdr-ingame-left { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
        .kdr-ingame-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

        #mabarModal:not(.hidden) {
          position: fixed !important;
          inset: 0 !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 12px !important;
          box-sizing: border-box !important;
          z-index: 10050 !important;
        }
        #mabarModal .kdr-mabar-modal-card {
          box-sizing: border-box !important;
          width: min(720px, 100%) !important;
          max-width: 100% !important;
          max-height: calc(100dvh - 24px) !important;
          overflow-y: auto !important;
          overflow-x: hidden !important;
          margin: 0 auto !important;
          padding: 18px !important;
          border-radius: 20px !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 12px !important;
          background: rgba(11, 15, 22, 0.92) !important;
          border: 1px solid rgba(255, 255, 255, 0.14) !important;
          backdrop-filter: blur(22px) saturate(145%) !important;
          -webkit-backdrop-filter: blur(22px) saturate(145%) !important;
          box-shadow: 0 28px 80px rgba(0, 0, 0, 0.72) !important;
        }
        body.lite #mabarModal .kdr-mabar-modal-card {
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
          background: rgba(12, 16, 23, 0.97) !important;
        }
        #mabarModal .kdr-legacy-hidden { display: none !important; }

        #mabarModal #mabarHubPanel,
        #mabarModal #mabarHubPanel * { box-sizing: border-box; min-width: 0; }
        #mabarModal #mabarHubPanel {
          display: flex !important;
          flex-direction: column !important;
          flex: 0 0 auto !important;
          grid-column: 1 / -1 !important;
          gap: 12px;
          width: 100% !important;
          height: auto !important;
          max-height: none !important;
          overflow: visible !important;
          padding: 12px 0 4px;
          border-top: 1px solid rgba(255, 255, 255, 0.12);
          color: #f4f5f7;
        }
        #mabarModal #mabarHubPanel .kdr-mabar-hidden,
        #mabarModal #mabarHubPanel .hidden {
          display: none !important;
        }
        #mabarModal #mabarHubPanel #mabarEntryView.kdr-mabar-active {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          width: 100% !important;
          height: auto !important;
          max-height: none !important;
          visibility: visible !important;
          opacity: 1 !important;
          overflow: visible !important;
          flex: 0 0 auto !important;
        }
        #mabarModal #mabarHubPanel #mabarRoomView.kdr-mabar-active {
          display: flex !important;
          flex-direction: column !important;
          gap: 12px;
          width: 100% !important;
          height: auto !important;
          max-height: none !important;
          visibility: visible !important;
          opacity: 1 !important;
          overflow: visible !important;
          flex: 0 0 auto !important;
        }

        .kdr-mabar-statusbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          padding: 9px 12px;
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.09);
        }
        .kdr-conn-wrap { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; }
        .kdr-conn-dot { width: 9px; height: 9px; border-radius: 999px; background: #7b8496; flex: 0 0 9px; }
        .kdr-conn-dot.online { background: #36e679; box-shadow: 0 0 0 4px rgba(54, 230, 121, 0.18); }
        .kdr-conn-dot.connecting { background: #f5b935; box-shadow: 0 0 0 4px rgba(245, 185, 53, 0.18); }
        .kdr-conn-dot.error { background: #ff5b6e; box-shadow: 0 0 0 4px rgba(255, 91, 110, 0.18); }

        .kdr-role-pill {
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.05em;
          background: rgba(255, 255, 255, 0.09);
          color: rgba(244, 245, 247, 0.9);
        }
        .kdr-role-pill.host { background: #c8ff2e; color: #0c0f14; }
        .kdr-role-pill.guest { background: rgba(54, 230, 121, 0.2); color: #6ff7a2; }

        .kdr-mabar-notice {
          padding: 10px 12px;
          border-radius: 12px;
          font-size: 12.5px;
          line-height: 1.45;
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: rgba(244, 245, 247, 0.92);
          overflow-wrap: anywhere;
        }
        .kdr-mabar-notice.ok { background: rgba(54, 230, 121, 0.11); border-color: rgba(54, 230, 121, 0.3); color: #baf9d1; }
        .kdr-mabar-notice.err { background: rgba(255, 91, 110, 0.12); border-color: rgba(255, 91, 110, 0.32); color: #ffd0d5; }

        .kdr-mabar-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 12px;
          font-weight: 600;
          color: rgba(244, 245, 247, 0.85);
          width: 100%;
        }
        .kdr-mabar-input, .kdr-mabar-select {
          width: 100%;
          min-height: 44px;
          padding: 9px 12px;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(14, 17, 24, 0.95);
          color: #f4f5f7;
          font-size: 14px;
          outline: none;
        }
        .kdr-mabar-input:focus, .kdr-mabar-select:focus { border-color: rgba(200, 255, 46, 0.75); }
        .kdr-mabar-select:disabled { opacity: 0.72; cursor: not-allowed; }

        .kdr-mabar-card {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 13px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }
        .kdr-mabar-card-title { font-size: 13px; font-weight: 800; color: #f4f5f7; }

        .kdr-code-banner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          padding: 12px 14px;
          border-radius: 14px;
          background: linear-gradient(135deg, rgba(200, 255, 46, 0.1), rgba(54, 230, 121, 0.06));
          border: 1px solid rgba(200, 255, 46, 0.34);
        }
        .kdr-code-label { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: rgba(244, 245, 247, 0.72); }
        .kdr-code-value {
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 22px;
          font-weight: 900;
          letter-spacing: 0.08em;
          color: #c8ff2e;
          line-height: 1.2;
        }
        .kdr-code-btns { display: flex; flex-wrap: wrap; gap: 8px; }

        .kdr-game-preview {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 10px 12px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }
        .kdr-game-preview img {
          width: 86px;
          height: 54px;
          object-fit: cover;
          border-radius: 10px;
          flex: 0 0 86px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: #0a0f18;
        }
        .kdr-game-preview-info { display: flex; flex-direction: column; gap: 3px; flex: 1 1 auto; }
        .kdr-game-preview-kicker { font-size: 10px; font-weight: 800; letter-spacing: 0.08em; color: #c8ff2e; text-transform: uppercase; }
        .kdr-game-preview-title { font-size: 14.5px; font-weight: 800; color: #f4f5f7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .kdr-game-preview-meta { font-size: 11px; color: rgba(244, 245, 247, 0.65); }

        .kdr-members-box {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 12px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.09);
        }
        .kdr-members-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12px;
          font-weight: 800;
          color: rgba(244, 245, 247, 0.92);
        }
        .kdr-member-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 9px;
          max-height: 220px;
          overflow-y: auto;
          padding-right: 2px;
        }
        .kdr-player-card {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px;
          border-radius: 13px;
          background: rgba(14, 18, 26, 0.9);
          border: 1px solid rgba(255, 255, 255, 0.1);
          position: relative;
        }
        .kdr-player-card.is-host {
          border-color: rgba(200, 255, 46, 0.45);
          background: linear-gradient(135deg, rgba(200, 255, 46, 0.08), rgba(14, 18, 26, 0.94));
        }
        .kdr-player-card.is-ready:not(.is-host) { border-color: rgba(54, 230, 121, 0.42); }
        .kdr-player-card.is-playing { border-color: rgba(56, 189, 248, 0.52); }
        .kdr-player-avatar-wrap { position: relative; flex: 0 0 42px; width: 42px; height: 42px; }
        .kdr-player-avatar {
          width: 42px;
          height: 42px;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-weight: 900;
          font-size: 16px;
          color: #fff;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32);
        }
        .kdr-player-online {
          position: absolute;
          right: -1px;
          bottom: -1px;
          width: 12px;
          height: 12px;
          border-radius: 999px;
          background: #36e679;
          border: 2px solid #0e121a;
        }
        .kdr-player-online.playing { background: #38bdf8; }
        .kdr-player-crown {
          position: absolute;
          top: -7px;
          left: -4px;
          font-size: 13px;
          line-height: 1;
          filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.65));
        }
        .kdr-player-info { display: flex; flex-direction: column; gap: 2px; flex: 1 1 auto; min-width: 0; }
        .kdr-player-name { font-size: 13px; font-weight: 800; color: #f4f5f7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .kdr-player-sub { font-size: 11px; color: rgba(244, 245, 247, 0.62); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .kdr-member-badge { padding: 4px 8px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: 0.04em; flex: 0 0 auto; }
        .kdr-member-badge.host { background: #c8ff2e; color: #0c0f14; }
        .kdr-member-badge.ready { background: rgba(54, 230, 121, 0.2); color: #74ffa9; }
        .kdr-member-badge.playing { background: rgba(56, 189, 248, 0.22); color: #7dd3fc; }
        .kdr-member-badge.wait { background: rgba(255, 255, 255, 0.09); color: rgba(244, 245, 247, 0.72); }

        .kdr-player-slot-empty {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px;
          border-radius: 13px;
          border: 1px dashed rgba(255, 255, 255, 0.16);
          background: rgba(255, 255, 255, 0.02);
          color: rgba(244, 245, 247, 0.44);
          font-size: 12px;
        }
        .kdr-slot-plus {
          width: 42px;
          height: 42px;
          border-radius: 999px;
          border: 1px dashed rgba(255, 255, 255, 0.2);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 18px;
          font-weight: 700;
          flex: 0 0 42px;
        }

        .kdr-activity-box {
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 10px 12px;
          border-radius: 12px;
          background: rgba(0, 0, 0, 0.26);
          border: 1px solid rgba(255, 255, 255, 0.07);
        }
        .kdr-activity-title { font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: rgba(244, 245, 247, 0.55); }
        .kdr-activity-list { display: flex; flex-direction: column; gap: 4px; max-height: 76px; overflow-y: auto; }
        .kdr-activity-row { font-size: 11.5px; color: rgba(244, 245, 247, 0.82); display: flex; gap: 8px; line-height: 1.35; }
        .kdr-activity-row.ok { color: #b5ffcf; }
        .kdr-activity-row.err { color: #ffb8c0; }
        .kdr-activity-time { color: rgba(244, 245, 247, 0.42); font-family: ui-monospace, Menlo, monospace; font-size: 10.5px; flex: 0 0 auto; }

        .kdr-mabar-actions { display: flex; flex-wrap: wrap; gap: 8px; width: 100%; }
        .kdr-mabar-actions .kdr-mabar-btn { flex: 1 1 140px; }
        .kdr-mabar-btn {
          min-height: 44px;
          padding: 9px 14px;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(255, 255, 255, 0.08);
          color: #f4f5f7;
          cursor: pointer;
          font-weight: 700;
          font-size: 13px;
          line-height: 1.25;
          text-align: center;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          white-space: normal;
          transition: background 0.15s ease, transform 0.1s ease;
        }
        .kdr-mabar-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.14); }
        .kdr-mabar-btn:disabled { opacity: 0.55; cursor: not-allowed; }
        .kdr-mabar-btn.compact { min-height: 36px; padding: 6px 11px; font-size: 12px; }
        .kdr-mabar-btn.primary { background: #c8ff2e; color: #0c0f14; border-color: transparent; font-weight: 800; }
        .kdr-mabar-btn.primary:hover:not(:disabled) { background: #d8ff66; }
        .kdr-mabar-btn.ready-on { background: rgba(54, 230, 121, 0.22); border-color: rgba(54, 230, 121, 0.45); color: #82ffb0; }
        .kdr-mabar-btn.danger { background: rgba(255, 91, 110, 0.12); border-color: rgba(255, 91, 110, 0.34); color: #ff9aa6; }
        .kdr-mabar-btn.danger:hover:not(:disabled) { background: rgba(255, 91, 110, 0.22); }
        .kdr-mabar-hint { font-size: 11px; line-height: 1.45; color: rgba(244, 245, 247, 0.58); margin: 0; }

        @media (max-width: 640px) {
          #mabarModal #mabarHubPanel #mabarEntryView.kdr-mabar-active { grid-template-columns: minmax(0, 1fr); }
          .kdr-member-grid { grid-template-columns: minmax(0, 1fr); }
          .kdr-mabar-input, .kdr-mabar-select { font-size: 16px; }
          .kdr-code-btns { width: 100%; }
          .kdr-code-btns .kdr-mabar-btn { flex: 1 1 120px; }
        }
      `;
      document.head.appendChild(style);
    }

    let panel = document.getElementById("mabarHubPanel");
    const isValidPanel =
      panel &&
      modal.contains(panel) &&
      panel.dataset.kdrHubVer === MABAR_HUB_VER &&
      REQUIRED_MABAR_IDS.every((id) => Boolean(panel.querySelector(`#${id}`)));

    if (!isValidPanel) {
      REQUIRED_MABAR_IDS.forEach((id) => {
        modal.querySelectorAll(`#${id}`).forEach((dup) => {
          if (!panel || !panel.contains(dup)) dup.remove();
        });
      });
      if (panel) panel.remove();

      panel = document.createElement("div");
      panel.id = "mabarHubPanel";
      panel.dataset.kdrHubVer = MABAR_HUB_VER;
      panel.innerHTML = `
        <div class="kdr-mabar-statusbar">
          <div class="kdr-conn-wrap">
            <span id="mabarConnDot" class="kdr-conn-dot"></span>
            <span id="mabarConnText">Belum terhubung</span>
          </div>
          <span id="mabarRoleBadge" class="kdr-role-pill">LOBI</span>
        </div>

        <div id="mabarNotice" class="kdr-mabar-notice"></div>

        <label class="kdr-mabar-field">
          <span>Nickname Kamu</span>
          <input id="mabarNick" class="kdr-mabar-input" type="text" maxlength="18" placeholder="Contoh: Raka" />
        </label>

        <div id="mabarEntryView" class="kdr-mabar-entry-grid kdr-mabar-active">
          <div class="kdr-mabar-card">
            <div class="kdr-mabar-card-title">Buat Room Baru</div>
            <label class="kdr-mabar-field">
              <span>Pilih Game Awal</span>
              <select id="mabarInitGameSelect" class="kdr-mabar-select"></select>
            </label>
            <button type="button" id="btnMabarCreate" class="kdr-mabar-btn primary">Buat Room Online</button>
          </div>

          <div class="kdr-mabar-card">
            <div class="kdr-mabar-card-title">Gabung Room Teman</div>
            <label class="kdr-mabar-field">
              <span>Kode Room</span>
              <input id="mabarJoinCode" class="kdr-mabar-input" type="text" maxlength="14" placeholder="KDR-XXXX" />
            </label>
            <button type="button" id="btnMabarJoin" class="kdr-mabar-btn">Gabung Room</button>
          </div>
        </div>

        <div id="mabarRoomView" class="kdr-mabar-room-view kdr-mabar-hidden" hidden>
          <div class="kdr-code-banner">
            <div>
              <div class="kdr-code-label">Kode Room Aktif</div>
              <div id="mabarRoomCodeText" class="kdr-code-value">KDR-0000</div>
            </div>
            <div class="kdr-code-btns">
              <button type="button" id="btnMabarCopyCode" class="kdr-mabar-btn compact">Salin Kode</button>
              <button type="button" id="btnMabarCopyLink" class="kdr-mabar-btn compact primary">Salin Link Invite</button>
            </div>
          </div>

          <div id="mabarGamePreview" class="kdr-game-preview"></div>

          <label class="kdr-mabar-field">
            <span id="mabarGameLabel">Pilih Game yang Dimainkan</span>
            <select id="mabarGameSelect" class="kdr-mabar-select"></select>
          </label>

          <div class="kdr-members-box">
            <div class="kdr-members-head">
              <span>Pemain di Room</span>
              <span id="mabarMemberCount">0 / ${MAX_MABAR_PLAYERS} Pemain</span>
            </div>
            <div id="mabarMemberList" class="kdr-member-grid"></div>
          </div>

          <div class="kdr-activity-box">
            <div class="kdr-activity-title">Aktivitas Room</div>
            <div id="mabarActivityList" class="kdr-activity-list"></div>
          </div>

          <div class="kdr-mabar-actions">
            <button type="button" id="btnMabarReady" class="kdr-mabar-btn kdr-mabar-hidden">Siap Main</button>
            <button type="button" id="btnMabarJoinRunning" class="kdr-mabar-btn primary kdr-mabar-hidden">▶ Ikut Masuk Game</button>
            <button type="button" id="btnMabarPlayGame" class="kdr-mabar-btn primary">▶ Mulai Game Bersama</button>
            <button type="button" id="btnMabarBackLobby" class="kdr-mabar-btn kdr-mabar-hidden">↺ Panggil ke Lobi</button>
            <button type="button" id="btnMabarLeave" class="kdr-mabar-btn danger">Tutup Room</button>
          </div>
        </div>

        <p class="kdr-mabar-hint">
          Sinkronisasi room lintas HP/laptop aktif lewat WebRTC (PeerJS) · <b>v${CACHE_VER}</b>. Saat Host menekan <b>Mulai Game Bersama</b>, semua anggota otomatis ikut membuka game yang sama.
        </p>
      `;
    }

    const footerRow =
      document.getElementById("btnFilterMabar")?.parentElement ||
      document.getElementById("btnCloseMabar")?.parentElement;

    if (footerRow && footerRow.parentElement === host && footerRow !== host) {
      if (panel.parentElement !== host || panel.nextElementSibling !== footerRow) {
        host.insertBefore(panel, footerRow);
      }
    } else if (panel.parentElement !== host) {
      host.appendChild(panel);
    }

    bindMabarPanelEvents(panel);
    return panel;
  }

  function populateMabarGameSelects(forcedGameId = "", panel = null) {
    const games = getMabarGames();
    const sig = games.map((g) => `${g.id}\u0000${g.title}`).join("\u0001");
    const html = games
      .map((g) => `<option value="${escapeAttr(g.id)}">${escapeHtml(g.title)}</option>`)
      .join("");

    ["mabarInitGameSelect", "mabarGameSelect"].forEach((id) => {
      const sel = (panel && panel.querySelector(`#${id}`)) || document.getElementById(id);
      if (!sel) return;
      const isFocused = document.activeElement === sel;
      const prev = sel.value;

      if (sel.dataset.optionsSig !== sig && (!isFocused || !sel.options.length)) {
        sel.innerHTML = html;
        sel.dataset.optionsSig = sig;
      }

      if (isFocused) return;

      const target =
        id === "mabarGameSelect"
          ? forcedGameId || mabarNet.room?.gameId || prev
          : prev || forcedGameId;
      const desired =
        target && games.some((g) => g.id === target)
          ? target
          : games[0]?.id || "";
      if (desired && sel.value !== desired) {
        sel.value = desired;
      }
    });
  }

  function renderMabarGamePreview(room, panel = null) {
    const box = (panel && panel.querySelector("#mabarGamePreview")) || document.getElementById("mabarGamePreview");
    if (!box || !room) return;
    try {
      const game = resolveRoomGame(room);
      if (!game) {
        box.innerHTML = `
          <div class="kdr-game-preview-info">
            <div class="kdr-game-preview-kicker">Game Dipilih</div>
            <div class="kdr-game-preview-title">Menunggu pilihan Host...</div>
            <div class="kdr-game-preview-meta">Pilih game multiplayer dari dropdown di bawah.</div>
          </div>
        `;
        return;
      }
      const thumb = getOverlayThumb(game);
      const kicker = room.status === "playing" ? "SEDANG DIMAINKAN" : "GAME SIAP DIMULAI";
      box.innerHTML = `
        <img src="${escapeAttr(thumb)}" alt="${escapeAttr(game.title)}" referrerpolicy="no-referrer" />
        <div class="kdr-game-preview-info">
          <div class="kdr-game-preview-kicker">${escapeHtml(kicker)}</div>
          <div class="kdr-game-preview-title">${escapeHtml(game.title)}</div>
          <div class="kdr-game-preview-meta">${escapeHtml(game.meta || "MULTIPLAYER · WEB")}</div>
        </div>
      `;
      const img = box.querySelector("img");
      if (img) {
        img.addEventListener(
          "error",
          () => {
            img.src = makeFallbackSvg(game.title, game.meta, "overlay");
          },
          { once: true }
        );
      }
    } catch {
      box.innerHTML = `<div class="kdr-game-preview-info"><div class="kdr-game-preview-title">Game Mabar Siap</div></div>`;
    }
  }

  function syncMabarHubUI() {
    const panel = ensureMabarHubUi();
    if (!panel) return;

    const nickInp = panel.querySelector("#mabarNick");
    if (nickInp && !nickInp.value && document.activeElement !== nickInp) {
      const saved = getSavedNick();
      if (saved) nickInp.value = saved;
    }

    const dot = panel.querySelector("#mabarConnDot");
    const connText = panel.querySelector("#mabarConnText");
    const roleBadge = panel.querySelector("#mabarRoleBadge");
    const noticeEl = panel.querySelector("#mabarNotice");
    const entryView = panel.querySelector("#mabarEntryView");
    const roomView = panel.querySelector("#mabarRoomView");
    const btnCreate = panel.querySelector("#btnMabarCreate");
    const btnJoin = panel.querySelector("#btnMabarJoin");

    const inRoom = Boolean(mabarNet.status === "online" && mabarNet.room);
    const isHost = inRoom && mabarNet.role === "host";
    const isConnecting = mabarNet.status === "connecting";

    if (dot) {
      dot.className = "kdr-conn-dot";
      if (mabarNet.status === "online") dot.classList.add("online");
      else if (isConnecting) dot.classList.add("connecting");
      else if (mabarNet.status === "error") dot.classList.add("error");
    }

    if (connText) {
      if (mabarNet.status === "online") connText.textContent = isHost ? "Room Online · Host Aktif" : "Terhubung ke Room Host";
      else if (isConnecting) connText.textContent = "Menyambungkan...";
      else if (mabarNet.status === "error") connText.textContent = "Koneksi Gagal";
      else connText.textContent = "Belum di Room";
    }

    if (roleBadge) {
      roleBadge.className = "kdr-role-pill";
      if (isHost) {
        roleBadge.classList.add("host");
        roleBadge.textContent = "HOST";
      } else if (inRoom) {
        roleBadge.classList.add("guest");
        roleBadge.textContent = "ANGGOTA";
      } else {
        roleBadge.textContent = "LOBI";
      }
    }

    if (noticeEl) {
      noticeEl.className = "kdr-mabar-notice";
      if (mabarNet.noticeTone === "ok") noticeEl.classList.add("ok");
      else if (mabarNet.noticeTone === "err") noticeEl.classList.add("err");
      noticeEl.textContent = mabarNet.notice || "Buat room baru atau gabung dengan kode teman.";
    }

    if (btnCreate) {
      btnCreate.disabled = isConnecting;
      btnCreate.textContent = isConnecting && mabarNet.role === "host" ? "Membuat..." : "Buat Room Online";
    }
    if (btnJoin) {
      btnJoin.disabled = isConnecting;
      btnJoin.textContent = isConnecting && mabarNet.role === "guest" ? "Menyambungkan..." : "Gabung Room";
    }

    setElVisible(entryView, !inRoom, "grid");
    setElVisible(roomView, inRoom, "flex");

    populateMabarGameSelects(mabarNet.room?.gameId || "", panel);
    syncInGameRoomBar();

    if (!inRoom) return;

    const room = mabarNet.room;
    const codeText = panel.querySelector("#mabarRoomCodeText");
    const gameLabel = panel.querySelector("#mabarGameLabel");
    const gameSel = panel.querySelector("#mabarGameSelect");
    const countEl = panel.querySelector("#mabarMemberCount");
    const listEl = panel.querySelector("#mabarMemberList");
    const actEl = panel.querySelector("#mabarActivityList");
    const btnReady = panel.querySelector("#btnMabarReady");
    const btnJoinRunning = panel.querySelector("#btnMabarJoinRunning");
    const btnPlay = panel.querySelector("#btnMabarPlayGame");
    const btnBackLobby = panel.querySelector("#btnMabarBackLobby");
    const btnLeave = panel.querySelector("#btnMabarLeave");

    if (codeText) codeText.textContent = room.code;
    if (gameLabel) gameLabel.textContent = isHost ? "Ganti Game Room (Host)" : "Game Pilihan Host";
    if (gameSel) gameSel.disabled = !isHost;

    renderMabarGamePreview(room, panel);

    const rawMembers = Array.isArray(room.members) ? room.members : [];
    const members = rawMembers.length
      ? rawMembers
      : [
          {
            clientId: state.clientId,
            nick: getCurrentNick(isHost ? "Host" : "Player"),
            isHost,
            ready: isHost,
            inGame: Boolean(state.activeGame),
            joinedAt: Date.now()
          }
        ];
    const readyCount = members.filter((m) => m.isHost || m.ready).length;
    if (countEl) countEl.textContent = `${members.length} / ${MAX_MABAR_PLAYERS} Pemain · ${readyCount} Siap`;

    if (listEl) {
      const playerCards = members
        .map((m) => {
          const isMe = m.clientId === state.clientId;
          const statusClass = m.inGame ? "playing" : m.isHost ? "host" : m.ready ? "ready" : "wait";
          const badgeLabel = m.inGame ? "MAIN" : m.isHost ? "HOST" : m.ready ? "SIAP" : "TUNGGU";
          const cardState = [
            "kdr-player-card",
            m.isHost ? "is-host" : "",
            m.ready ? "is-ready" : "",
            m.inGame ? "is-playing" : ""
          ]
            .filter(Boolean)
            .join(" ");
          const subLabel = m.inGame
            ? "Di dalam game"
            : m.isHost
              ? "Pembuat room"
              : m.ready
                ? "Siap mulai"
                : "Menunggu mulai";
          return `
            <div class="${escapeAttr(cardState)}">
              <div class="kdr-player-avatar-wrap">
                ${m.isHost ? `<span class="kdr-player-crown" aria-hidden="true">👑</span>` : ""}
                <div class="kdr-player-avatar" style="background:${escapeAttr(getAvatarColor(m.clientId || m.nick))}">${escapeHtml(getAvatarInitial(m.nick))}</div>
                <span class="kdr-player-online${m.inGame ? " playing" : ""}" aria-hidden="true"></span>
              </div>
              <div class="kdr-player-info">
                <div class="kdr-player-name">${escapeHtml(m.nick)}${isMe ? " (Kamu)" : ""}</div>
                <div class="kdr-player-sub">${escapeHtml(subLabel)}</div>
              </div>
              <span class="kdr-member-badge ${escapeAttr(statusClass)}">${escapeHtml(badgeLabel)}</span>
            </div>
          `;
        })
        .join("");

      const emptyCount =
        members.length < 4
          ? 4 - members.length
          : members.length < MAX_MABAR_PLAYERS
            ? 1
            : 0;
      const emptySlots = Array.from({ length: emptyCount })
        .map(
          () => `
          <div class="kdr-player-slot-empty">
            <span class="kdr-slot-plus">+</span>
            <span>Menunggu pemain...</span>
          </div>
        `
        )
        .join("");

      listEl.innerHTML = playerCards + emptySlots;
    }

    if (actEl) {
      try {
        if (!mabarNet.activity.length) {
          actEl.innerHTML = `<div class="kdr-activity-row"><span class="kdr-activity-time">${escapeHtml(formatTimeShort())}</span><span>Room aktif. Bagikan kode ke temanmu.</span></div>`;
        } else {
          actEl.innerHTML = mabarNet.activity
            .map(
              (ev) => `
              <div class="kdr-activity-row ${escapeAttr(ev.tone || "info")}">
                <span class="kdr-activity-time">${escapeHtml(formatTimeShort(ev.ts))}</span>
                <span>${escapeHtml(ev.text)}</span>
              </div>
            `
            )
            .join("");
        }
      } catch {
        actEl.innerHTML = "";
      }
    }

    const me = members.find((m) => m.clientId === state.clientId);
    const isReady = Boolean(me && me.ready);

    setElVisible(btnReady, !isHost, "inline-flex");
    if (btnReady) {
      btnReady.classList.toggle("ready-on", isReady);
      btnReady.textContent = isReady ? "✓ Siap (Batal)" : "Siap Main";
    }

    const showJoinRunning = !isHost && room.status === "playing" && Boolean(room.gameId);
    setElVisible(btnJoinRunning, showJoinRunning, "inline-flex");

    setElVisible(btnPlay, isHost, "inline-flex");
    if (btnPlay) {
      btnPlay.textContent = room.status === "playing" ? "▶ Mulai Ulang Semua" : "▶ Mulai Game Bersama";
    }

    setElVisible(btnBackLobby, isHost && room.status === "playing", "inline-flex");

    if (btnLeave) {
      setElVisible(btnLeave, true, "inline-flex");
      btnLeave.textContent = isHost ? "Tutup Room" : "Keluar Room";
    }
  }

  let mabarInitDone = false;
  function initMabarLobbyHub() {
    ensureMabarHubUi();
    populateMabarGameSelects();

    if (!mabarInitDone) {
      mabarInitDone = true;
      window.addEventListener("beforeunload", () => {
        if (mabarNet.role === "host" && mabarNet.connections.size) {
          for (const conn of mabarNet.connections.values()) {
            try { if (conn.open) conn.send({ type: "room-closed" }); } catch {}
          }
        } else if (mabarNet.role === "guest" && mabarNet.hostConn?.open) {
          try { mabarNet.hostConn.send({ type: "leave", clientId: state.clientId }); } catch {}
        }
      });

      let paramRoom = "";
      try {
        const params = new URLSearchParams(window.location.search);
        paramRoom = sanitizeRoomCode(params.get("room")).replace(/^-+|-+$/g, "");
      } catch {}

      if (paramRoom) {
        const joinInp = document.getElementById("mabarJoinCode");
        if (joinInp) joinInp.value = paramRoom;
        setMabarNotice(`Kode room ${paramRoom} terdeteksi. Isi nickname lalu klik Gabung Room.`, "ok");
        setTimeout(() => openMabar(paramRoom), 300);
      }
    }

    syncMabarHubUI();
  }

  /* =========================================================
     CATALOG, SPOTLIGHT & ANIMATIONS
     ========================================================= */

  function getLocalDayKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getDailySpotlightIndex(poolLength) {
    if (!poolLength) return 0;
    const dayKey = getLocalDayKey();
    let hash = 0;
    for (let i = 0; i < dayKey.length; i++) hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
    let idx = hash % poolLength;

    try {
      const prev = readJson(STORAGE_DAILY_SPOT, null);
      if (prev && prev.dayKey !== dayKey && prev.idx === idx && poolLength > 1) {
        idx = (idx + 1) % poolLength;
      }
      saveJson(STORAGE_DAILY_SPOT, { dayKey, idx });
    } catch {}

    return idx;
  }

  function getSpotlightPool() {
    const originals = state.allGames.filter((g) => g.isOriginal);
    const curatedWithThumb = state.allGames.filter((g) => !g.isOriginal && isRemoteHttpUrl(g.thumb));
    const pool = [...originals, ...curatedWithThumb.slice(0, 8)];
    return pool.length ? pool : ORIGINALS;
  }

  function readJson(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function normUrlKey(raw) {
    return String(raw || "").trim().replace(/\/+$/, "").toLowerCase();
  }

  function isRemoteHttpUrl(raw) {
    return /^https?:\/\//i.test(String(raw || "").trim());
  }

  function safeUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      const u = new URL(trimmed, window.location.href);
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
      if (
        u.protocol === "file:" &&
        (trimmed.startsWith("./") || trimmed.startsWith("../") || !trimmed.includes(":"))
      ) {
        return trimmed;
      }
      return "";
    } catch {
      return "";
    }
  }

  function makeMonogram(title) {
    const words = String(title || "KG")
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return "KG";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function makeFallbackSvg(title, meta, variant = "card") {
    const safeTitle = String(title || "GAME").replace(/[<>&"']/g, "").slice(0, 18).toUpperCase();
    const safeMeta = String(meta || "ARCADE").replace(/[<>&"']/g, "").slice(0, 22).toUpperCase();
    let hash = 0;
    for (let i = 0; i < safeTitle.length; i++) hash = (hash * 31 + safeTitle.charCodeAt(i)) | 0;
    const h1 = Math.abs(hash) % 360;
    const h2 = (h1 + 58) % 360;
    const h3 = (h1 + 132) % 360;

    if (variant === "overlay") {
      const mono = makeMonogram(title);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="hsl(${h1},48%,15%)"/>
            <stop offset="52%" stop-color="hsl(${h2},42%,8%)"/>
            <stop offset="100%" stop-color="#05070b"/>
          </linearGradient>
          <radialGradient id="glow1" cx="76%" cy="24%" r="52%">
            <stop offset="0%" stop-color="hsl(${h2},88%,56%)" stop-opacity="0.42"/>
            <stop offset="100%" stop-color="hsl(${h2},88%,56%)" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="glow2" cx="20%" cy="32%" r="48%">
            <stop offset="0%" stop-color="hsl(${h3},80%,52%)" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="hsl(${h3},80%,52%)" stop-opacity="0"/>
          </radialGradient>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.065)" stroke-width="1"/>
          </pattern>
        </defs>
        <rect width="640" height="400" fill="url(#bg)"/>
        <rect width="640" height="400" fill="url(#grid)"/>
        <rect width="640" height="400" fill="url(#glow1)"/>
        <rect width="640" height="400" fill="url(#glow2)"/>
        <g opacity="0.28" stroke="hsl(${h2},90%,72%)" fill="none">
          <circle cx="505" cy="108" r="118" stroke-width="1.2"/>
          <circle cx="505" cy="108" r="82" stroke-width="1" stroke-dasharray="6 8"/>
          <circle cx="505" cy="108" r="46" stroke-width="1.2"/>
        </g>
        <g opacity="0.22" stroke="rgba(255,255,255,0.6)">
          <line x1="28" y1="158" x2="612" y2="158" stroke-width="0.7" stroke-dasharray="4 10"/>
        </g>
        <g transform="translate(320,128)">
          <rect x="-46" y="-46" width="92" height="92" rx="26" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" stroke-width="1.4"/>
          <text x="0" y="13" text-anchor="middle" fill="#f4f5f7" font-family="sans-serif" font-size="38" font-weight="900" letter-spacing="-1">${mono}</text>
        </g>
        <circle cx="118" cy="86" r="2.5" fill="#c8ff2e" opacity="0.8"/>
        <circle cx="176" cy="136" r="1.8" fill="#ffffff" opacity="0.5"/>
        <circle cx="428" cy="72" r="2.2" fill="#38bdf8" opacity="0.7"/>
        <circle cx="548" cy="188" r="1.8" fill="#ffffff" opacity="0.45"/>
      </svg>`;
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="hsl(${h1},50%,18%)"/>
          <stop offset="100%" stop-color="hsl(${h2},58%,9%)"/>
        </linearGradient>
        <pattern id="cg" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M 28 0 L 0 0 0 28" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="400" height="250" fill="url(#g)"/>
      <rect width="400" height="250" fill="url(#cg)"/>
      <circle cx="330" cy="52" r="70" fill="hsl(${h2},88%,56%)" opacity="0.22"/>
      <circle cx="330" cy="52" r="46" fill="none" stroke="hsl(${h2},88%,72%)" opacity="0.25" stroke-dasharray="4 6"/>
      <rect x="18" y="18" width="364" height="214" rx="14" fill="none" stroke="rgba(255,255,255,0.09)"/>
      <text x="200" y="122" text-anchor="middle" fill="#f4f5f7" font-family="sans-serif" font-size="25" font-weight="800" letter-spacing="-0.5">${safeTitle}</text>
      <text x="200" y="152" text-anchor="middle" fill="#c8ff2e" font-family="monospace" font-size="11" font-weight="700" letter-spacing="1.5">${safeMeta}</text>
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function getOverlayThumb(item) {
    if (!item) return makeFallbackSvg("KADRA", "ARCADE", "overlay");
    if (isRemoteHttpUrl(item.thumb)) return item.thumb;
    return makeFallbackSvg(item.title, item.meta, "overlay");
  }

  function resolveCuratedThumb(title, url, curatedMap, id = "") {
    if (!curatedMap) return "";
    const byTitle = curatedMap.byTitle || {};
    const byUrl = curatedMap.byUrl || {};
    const tKey = String(title || "").trim().toLowerCase();
    const uKey = normUrlKey(url);
    const idKey = String(id || "").trim().toLowerCase();
    const entry = byTitle[tKey] || byUrl[uKey] || curatedMap[idKey] || curatedMap[tKey] || null;
    if (!entry) return "";
    const candidate = typeof entry === "string" ? entry : entry.thumb;
    return isRemoteHttpUrl(candidate) ? candidate.trim() : "";
  }

  function normThumb(raw, title, meta) {
    const t = String(raw || "").trim();
    if (!t || t.startsWith("./data/thumbs/") || t.startsWith("data/thumbs/")) {
      return makeFallbackSvg(title, meta, "card");
    }
    if (isRemoteHttpUrl(t) || t.startsWith("data:image/")) return t;
    return makeFallbackSvg(title, meta, "card");
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, "&quot;");
  }

  function normalizeGame(raw, idx, curatedMap = null) {
    const title = decodeEntitiesFallback(String(raw.title || raw.name || `Game ${idx + 1}`).trim());
    const url = raw.url || raw.embedUrl || raw.gameUrl || raw.link || raw.src || "";
    const cat = decodeEntitiesFallback(
      String(raw.category || raw.genre || (Array.isArray(raw.genres) ? raw.genres[0] : "") || "Arcade").trim()
    );
    const genres = []
      .concat(raw.genres || [])
      .concat(raw.tags || [])
      .concat(cat)
      .map((x) => decodeEntitiesFallback(String(x)).toLowerCase().trim())
      .filter(Boolean);
    const meta = decodeEntitiesFallback(String(raw.meta || `${cat} · WEB`)).toUpperCase();
    const desc = decodeEntitiesFallback(String(raw.desc || raw.description || ""));
    const searchBlob = `${title} ${cat} ${genres.join(" ")} ${desc}`.toLowerCase();

    let badge = raw.badge || "";
    let badgeClass = raw.badgeClass || "";
    if (!badge && title.toLowerCase() === "miniblox") {
      badge = "VIRAL MABAR";
      badgeClass = "viral";
    }

    const id = String(raw.id || `g-${idx}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
    const curatedThumb = resolveCuratedThumb(title, url, curatedMap, id);
    const rawThumb = curatedThumb || raw.thumb || raw.thumbnail || raw.image || raw.cover || "";

    return {
      id,
      title,
      url,
      thumb: normThumb(rawThumb, title, meta),
      hasCuratedThumb: Boolean(curatedThumb),
      category: cat,
      genres,
      tags: genres,
      meta,
      badge,
      badgeClass,
      featured: Boolean(raw.featured),
      isOriginal: Boolean(raw.isOriginal || id.startsWith("kadra-")),
      desc: desc || `${meta} · Klik untuk main langsung di KADRA. Arcade`,
      controlsHint: raw.controlsHint ? decodeEntitiesFallback(String(raw.controlsHint)) : "",
      popularity: Number(raw.popularity || raw.plays || raw.score || 0),
      searchBlob
    };
  }

  function isLiteMode() {
    return document.body.classList.contains("lite") || state.reduceMotion;
  }

  function destroyLenis() {
    if (lenisTickerFn && window.gsap && window.gsap.ticker) {
      try { window.gsap.ticker.remove(lenisTickerFn); } catch {}
    }
    lenisTickerFn = null;
    if (lenisRafId !== null) {
      cancelAnimationFrame(lenisRafId);
      lenisRafId = null;
    }
    if (state.lenis) {
      try { state.lenis.destroy(); } catch {}
      state.lenis = null;
    }
  }

  let scrollBound = false;
  let heroRevealed = false;
  let marqueeHoverBound = false;

  function initScrollAndAnimations() {
    ensureUiUpgradeStyle();
    ensureUpgradedBackground();
    tagResponsiveWrappers();

    const hasGsap = Boolean(window.gsap);
    const hasScrollTrigger = Boolean(window.ScrollTrigger);
    const hasLenis = Boolean(window.Lenis);

    if (hasGsap && hasScrollTrigger) window.gsap.registerPlugin(window.ScrollTrigger);

    if (!scrollBound) {
      scrollBound = true;
      const topbar = document.getElementById("topbar");
      const updateTopbar = () => topbar && topbar.classList.toggle("is-scrolled", window.scrollY > 28);
      window.addEventListener("scroll", updateTopbar, { passive: true });
      updateTopbar();
    }

    if (hasLenis && !isLiteMode() && !state.lenis) {
      try {
        destroyLenis();
        const lenis = new window.Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.96 });
        state.lenis = lenis;

        if (hasGsap && hasScrollTrigger) {
          lenis.on("scroll", window.ScrollTrigger.update);
          lenisTickerFn = (time) => { lenis.raf(time * 1000); };
          window.gsap.ticker.add(lenisTickerFn);
          window.gsap.ticker.lagSmoothing(0);
        } else {
          const raf = (t) => {
            if (state.lenis !== lenis) return;
            lenis.raf(t);
            lenisRafId = requestAnimationFrame(raf);
          };
          lenisRafId = requestAnimationFrame(raf);
        }

        lenis.on("scroll", (e) => {
          if (state.marqueeTween && !isLiteMode()) {
            const boost = Math.min(3.8, 1 + Math.abs(e.velocity || 0) * 0.085);
            const dir = (e.direction || 1) >= 0 ? 1 : -1;
            window.gsap.to(state.marqueeTween, {
              timeScale: boost * dir,
              duration: 0.28,
              overwrite: true,
              onComplete: () => {
                window.gsap.to(state.marqueeTween, { timeScale: dir, duration: 0.85, overwrite: "auto" });
              }
            });
          }
        });
      } catch {}
    }

    if (hasGsap && !isLiteMode() && !heroRevealed) {
      heroRevealed = true;
      window.gsap.from(".reveal-hero", {
        y: 26,
        opacity: 0,
        duration: 0.82,
        stagger: 0.09,
        ease: "power3.out",
        clearProps: "transform,opacity"
      });

      if (hasScrollTrigger) {
        window.gsap.to(".orb-a", {
          y: 120,
          ease: "none",
          scrollTrigger: { trigger: "body", start: "top top", end: "bottom bottom", scrub: 1 }
        });
        window.gsap.to(".orb-b", {
          y: -140,
          ease: "none",
          scrollTrigger: { trigger: "body", start: "top top", end: "bottom bottom", scrub: 1 }
        });
      }
    }

    setupMarqueeLoop();
    setupMagneticButtons();
    setupSpotlightTilt();
    setupCategoryDragScroll();
  }

  function setupMarqueeLoop() {
    const groupA = document.getElementById("marqueeGroupA");
    const groupB = document.getElementById("marqueeGroupB");
    if (!groupA || !groupB) return;

    const markup = MARQUEE_ITEMS.map(
      (item) =>
        `<button type="button" class="marquee-item" data-marquee-cat="${escapeAttr(item.slug)}">
          <span>${escapeHtml(item.label)}</span>
          <span class="marquee-sep" aria-hidden="true">✦</span>
        </button>`
    ).join("");
    groupA.innerHTML = markup;
    groupB.innerHTML = markup;

    const track = document.getElementById("marqueeTrack");
    if (window.gsap && !isLiteMode() && track) {
      document.body.classList.remove("css-marquee");
      if (state.marqueeTween) state.marqueeTween.kill();
      state.marqueeTween = window.gsap.to(track, { xPercent: -50, duration: 28, ease: "none", repeat: -1 });

      if (!marqueeHoverBound) {
        marqueeHoverBound = true;
        const band = document.querySelector(".marquee-band");
        if (band) {
          band.addEventListener("mouseenter", () => {
            if (state.marqueeTween) window.gsap.to(state.marqueeTween, { timeScale: 0.25, duration: 0.35 });
          });
          band.addEventListener("mouseleave", () => {
            if (state.marqueeTween) window.gsap.to(state.marqueeTween, { timeScale: 1, duration: 0.45 });
          });
        }
      }
    } else if (!isLiteMode()) {
      document.body.classList.add("css-marquee");
    }
  }

  function setupMagneticButtons() {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    document.querySelectorAll(".magnetic").forEach((el) => {
      if (el.dataset.magBound) return;
      el.dataset.magBound = "1";
      el.addEventListener("pointermove", (e) => {
        if (isLiteMode()) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - (r.left + r.width / 2)) * 0.16;
        const y = (e.clientY - (r.top + r.height / 2)) * 0.2;
        if (window.KadraMotion && window.KadraMotion.animate) {
          window.KadraMotion.animate(el, { x, y }, { type: "spring", stiffness: 320, damping: 20 });
        } else if (window.gsap) {
          window.gsap.to(el, { x, y, duration: 0.28, ease: "power3.out" });
        } else {
          el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        }
      });
      el.addEventListener("pointerleave", () => {
        if (window.KadraMotion && window.KadraMotion.animate) {
          window.KadraMotion.animate(el, { x: 0, y: 0 }, { type: "spring", stiffness: 260, damping: 18 });
        } else if (window.gsap) {
          window.gsap.to(el, { x: 0, y: 0, duration: 0.45, ease: "elastic.out(1, 0.5)" });
        } else {
          el.style.transform = "";
        }
      });
    });
  }

  function setupSpotlightTilt() {
    const card = document.getElementById("spotlightCard");
    const glare = document.getElementById("spotGlare");
    if (!card || card.dataset.tiltBound) return;
    card.dataset.tiltBound = "1";

    const reset = () => {
      state.spotlightPaused = false;
      if (window.gsap) window.gsap.to(card, { rotateX: 0, rotateY: 0, duration: 0.65, ease: "elastic.out(1, 0.55)" });
      else card.style.transform = "rotateX(0deg) rotateY(0deg)";
    };

    const openCurrent = () => {
      const list = getSpotlightPool();
      const target = list[state.spotlightIdx % list.length];
      if (target) openGame(target.id);
    };

    card.addEventListener("pointermove", (e) => {
      state.spotlightPaused = true;
      if (isLiteMode() || window.matchMedia("(pointer: coarse)").matches) return;
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      const ry = (px - 0.5) * 11;
      const rx = -(py - 0.5) * 9;

      if (window.gsap) window.gsap.to(card, { rotateX: rx, rotateY: ry, duration: 0.25, ease: "power2.out" });
      else card.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
      if (glare) {
        glare.style.background = `radial-gradient(circle 280px at ${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%, rgba(255,255,255,0.24), transparent 65%)`;
      }
    });
    card.addEventListener("pointerleave", reset);
    card.addEventListener("click", openCurrent);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openCurrent();
      }
    });
  }

  function renderSpotlight(idx, animate = true) {
    const list = getSpotlightPool();
    state.spotlightIdx = (idx + list.length) % list.length;
    const item = list[state.spotlightIdx];
    const img = document.getElementById("spotImg");
    const bottomEl = document.querySelector(".spotlight-bottom");
    const indexEl = document.getElementById("spotIndex");
    const metaEl = document.getElementById("spotMeta");
    const titleEl = document.getElementById("spotTitle");
    const descEl = document.getElementById("spotDesc");
    const badgeEl = document.getElementById("spotBadge");
    const dotsWrap = document.getElementById("spotDots");

    const swap = () => {
      if (img) {
        img.referrerPolicy = "no-referrer";
        img.onerror = () => {
          img.onerror = null;
          img.src = makeFallbackSvg(item.title, item.meta, "overlay");
        };
        img.src = getOverlayThumb(item);
        img.alt = item.title;
      }
      if (indexEl) indexEl.textContent = `${String(state.spotlightIdx + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}`;
      if (metaEl) metaEl.textContent = item.meta;
      if (titleEl) titleEl.textContent = item.title;
      if (descEl) descEl.textContent = item.desc;
      if (badgeEl) badgeEl.textContent = item.badge || (item.isOriginal ? "HD ULTRA" : "HARIAN");
      if (dotsWrap) {
        dotsWrap.innerHTML = list
          .map(
            (o, i) =>
              `<button type="button" class="spot-dot${i === state.spotlightIdx ? " active" : ""}" data-spot-idx="${i}" aria-label="Pilih ${escapeAttr(o.title)}"></button>`
          )
          .join("");
      }
    };

    const animTargets = [img, bottomEl].filter(Boolean);
    if (animate && window.gsap && !isLiteMode() && animTargets.length) {
      window.gsap.killTweensOf(animTargets);
      window.gsap.to(animTargets, {
        opacity: 0.25,
        duration: 0.16,
        onComplete: () => {
          swap();
          window.gsap.to(animTargets, { opacity: 1, duration: 0.34, ease: "power2.out", clearProps: "opacity" });
        }
      });
    } else {
      if (window.gsap && animTargets.length) {
        window.gsap.killTweensOf(animTargets);
        window.gsap.set(animTargets, { clearProps: "opacity" });
      }
      swap();
    }
  }

  function startSpotlightAuto() {
    clearInterval(spotlightTimer);
    spotlightTimer = null;
  }

  function scrollToElement(selector) {
    const el = document.querySelector(selector);
    if (!el) return;
    if (state.lenis && !isLiteMode()) state.lenis.scrollTo(el, { offset: -80, duration: 0.9 });
    else el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrollToTopSmooth() {
    if (state.lenis && !isLiteMode()) state.lenis.scrollTo(0, { duration: 0.85 });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function loadCatalog() {
    let loaded = [];
    let curatedMap = null;

    try {
      const cRes = await fetch(`./data/curated-covers.json?v=${CACHE_VER}`, { cache: "no-store" });
      if (cRes.ok) curatedMap = await cRes.json();
    } catch {}

    try {
      const res = await fetch(`./data/games.json?v=${CACHE_VER}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json)) loaded = json;
        else if (Array.isArray(json.games)) loaded = json.games;
        else if (Array.isArray(json.items)) loaded = json.items;
        else if (Array.isArray(json.data)) loaded = json.data;
      }
    } catch {}

    const byTitle = new Map();
    const order = [];
    const upsertItem = (item, forceOriginal = false) => {
      const g = normalizeGame({ ...item, isOriginal: forceOriginal || item.isOriginal }, order.length, curatedMap);
      const k = g.title.toLowerCase();
      const prev = byTitle.get(k);
      if (!prev) {
        byTitle.set(k, g);
        order.push(k);
        return;
      }
      if (g.hasCuratedThumb) {
        prev.thumb = g.thumb;
        prev.hasCuratedThumb = true;
      } else if (!prev.hasCuratedThumb && !isRemoteHttpUrl(prev.thumb) && isRemoteHttpUrl(g.thumb)) {
        prev.thumb = g.thumb;
      }
      if (g.url && !prev.url) prev.url = g.url;
      if (g.desc && !prev.desc) prev.desc = g.desc;
      if (g.controlsHint && !prev.controlsHint) prev.controlsHint = g.controlsHint;
      if (g.popularity > prev.popularity) prev.popularity = g.popularity;
    };

    ORIGINALS.forEach((o) => upsertItem(o, true));
    CURATED_GAMES.forEach((c) => upsertItem(c, false));
    loaded.forEach((item) => upsertItem(item, false));

    state.allGames = order.map((k) => byTitle.get(k));
    state.catCounts = computeCategoryCounts();
    state.catalogLoaded = true;
    const pool = getSpotlightPool();
    state.spotlightIdx = getDailySpotlightIndex(pool.length);

    updateGlobalCounts();
    renderFooterCats();
    renderSpotlight(state.spotlightIdx, false);
    syncMabarHubUI();
    applyFilter(true, false);

    if (state.pendingLaunchRoom) {
      const pending = state.pendingLaunchRoom;
      state.pendingLaunchRoom = null;
      handleRoomLaunch(pending, true);
    }
  }

  function updateGlobalCounts() {
    const total = state.allGames.length.toLocaleString("id-ID");
    const heroTotal = document.getElementById("heroTotalCount");
    const footerCount = document.getElementById("footerCount");
    if (heroTotal) heroTotal.textContent = total;
    if (footerCount) footerCount.textContent = `${total} judul siap dimainkan`;
    updateFavBadge();
  }

  function updateFavBadge() {
    const b = document.getElementById("favCountBadge");
    if (!b) return;
    const n = state.favorites.size;
    b.textContent = String(n);
    b.classList.toggle("hidden", n === 0);
  }

  function matchesCategory(g, slug) {
    if (slug === "all") return true;
    const catObj = CATEGORIES.find((c) => c.slug === slug);
    if (!catObj) return true;
    if (g.genres.includes(slug)) return true;
    if (slug === "hd-ultra") return g.isOriginal || g.searchBlob.includes("ultra");
    return (catObj.keys || [slug]).some((kw) => g.searchBlob.includes(kw));
  }

  function computeCategoryCounts() {
    const counts = { all: state.allGames.length };
    CATEGORIES.forEach((c) => {
      if (c.slug === "all") return;
      counts[c.slug] = state.allGames.filter((g) => matchesCategory(g, c.slug)).length;
    });
    return counts;
  }

  function applyFilter(resetPage = true, animateCards = true) {
    if (resetPage) {
      state.visibleCount = PAGE_SIZE;
      lastAnimatedCount = 0;
    }

    let pool = state.allGames;
    if (state.viewMode === "favorites") {
      pool = pool.filter((g) => state.favorites.has(g.id));
    } else if (state.viewMode === "history") {
      const histMap = new Map(state.history.map((id, i) => [id, i]));
      pool = pool.filter((g) => histMap.has(g.id)).sort((a, b) => histMap.get(a.id) - histMap.get(b.id));
    }

    if (state.category !== "all" && state.viewMode === "catalog") {
      pool = pool.filter((g) => matchesCategory(g, state.category));
    }

    const q = state.query.trim().toLowerCase();
    if (q) {
      const terms = q.split(/\s+/).filter(Boolean);
      pool = pool.filter((g) => terms.every((t) => g.searchBlob.includes(t)));
    }

    const sorted = [...pool];
    if (state.sort === "az") sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (state.sort === "za") sorted.sort((a, b) => b.title.localeCompare(a.title));
    else if (state.sort === "ultra") sorted.sort((a, b) => Number(b.isOriginal) - Number(a.isOriginal) || a.title.localeCompare(b.title));
    else if (state.viewMode !== "history") sorted.sort((a, b) => Number(b.isOriginal) - Number(a.isOriginal) || b.popularity - a.popularity);

    state.filtered = sorted;
    renderHeader();
    renderCategories();
    renderFeatured();
    renderGrid(animateCards);
  }

  function renderHeader() {
    const eyebrowEl = document.getElementById("catalogEyebrow");
    const titleEl = document.getElementById("sectionTitle");
    const subEl = document.getElementById("sectionSubtitle");
    const countEl = document.getElementById("gameCount");
    const heroEl = document.getElementById("heroSection");

    const showHero = state.viewMode === "catalog" && state.category === "all" && !state.query;
    if (heroEl) heroEl.classList.toggle("hidden", !showHero);

    if (state.viewMode === "favorites") {
      if (eyebrowEl) eyebrowEl.textContent = "KOLEKSI PRIBADI";
      if (titleEl) titleEl.textContent = "Favorit Saya";
      if (subEl) subEl.textContent = "Daftar game yang kamu simpan di browser ini.";
    } else if (state.viewMode === "history") {
      if (eyebrowEl) eyebrowEl.textContent = "TERAKHIR DIMAINKAN";
      if (titleEl) titleEl.textContent = "Riwayat Main";
      if (subEl) subEl.textContent = "Game yang baru-baru ini kamu buka.";
    } else {
      const cat = CATEGORIES.find((c) => c.slug === state.category) || CATEGORIES[0];
      if (eyebrowEl) eyebrowEl.textContent = state.query ? "PENCARIAN KATALOG" : "03 / KATALOG LENGKAP";
      if (titleEl) titleEl.textContent = state.query ? `Hasil: "${state.query}"` : cat.label;
      if (subEl) subEl.textContent = cat.sub;
    }

    if (countEl) countEl.textContent = `${state.filtered.length.toLocaleString("id-ID")} judul`;
    const favBtn = document.getElementById("btnFavorites");
    const histBtn = document.getElementById("btnHistory");
    if (favBtn) favBtn.classList.toggle("active", state.viewMode === "favorites");
    if (histBtn) histBtn.classList.toggle("active", state.viewMode === "history");
    updateFavBadge();
  }

  function renderCategories() {
    const bar = document.getElementById("categoryBar");
    if (!bar) return;
    const prevScroll = bar.scrollLeft;
    const counts = state.catCounts || computeCategoryCounts();
    bar.innerHTML = CATEGORIES.map((c) => {
      const active = state.viewMode === "catalog" && state.category === c.slug;
      const n = counts[c.slug] || 0;
      return `<button type="button" class="cat-chip${active ? " active" : ""}" data-cat="${escapeAttr(c.slug)}">
        <span>${escapeHtml(c.label)}</span>
        <span class="cat-n">${n > 999 ? (n / 1000).toFixed(1) + "k" : n}</span>
      </button>`;
    }).join("");
    bar.scrollLeft = prevScroll;
    setupCategoryDragScroll();
  }

  function renderFooterCats() {
    const wrap = document.getElementById("footerCats");
    if (!wrap) return;
    const picks = ["hd-ultra", "open-world", "mabar", "voxel", "racing", "shooting", "arcade", "girls"];
    wrap.innerHTML = picks
      .map((slug) => {
        const c = CATEGORIES.find((x) => x.slug === slug);
        if (!c) return "";
        return `<button type="button" class="f-chip" data-footer-cat="${escapeAttr(c.slug)}">${escapeHtml(c.label)}</button>`;
      })
      .join("");
  }

  function renderFeatured() {
    const section = document.getElementById("featuredSection");
    const strip = document.getElementById("featuredStrip");
    const show = state.viewMode === "catalog" && state.category === "all" && !state.query;
    if (section) section.classList.toggle("hidden", !show);
    if (!show || !strip) return;

    const feats = state.allGames.filter((g) => g.isOriginal);
    strip.innerHTML = feats
      .map(
        (g, idx) => `
      <article class="feat-card" data-open-id="${escapeAttr(g.id)}">
        <div class="feat-top-row">
          <span class="feat-tag ${g.badgeClass === "openworld" ? "openworld" : ""}">${escapeHtml(g.badge || "HD ULTRA")}</span>
          <span class="feat-num">${String(idx + 1).padStart(2, "0")}</span>
        </div>
        <img src="${escapeAttr(getOverlayThumb(g))}" alt="${escapeAttr(g.title)}" loading="eager" referrerpolicy="no-referrer" data-fallback-title="${escapeAttr(g.title)}" data-fallback-meta="${escapeAttr(g.meta)}" data-fallback-variant="overlay" />
        <div class="feat-grad">
          <h3>${escapeHtml(g.title)}</h3>
          <p>${escapeHtml(g.desc)}</p>
        </div>
      </article>
    `
      )
      .join("");
    bindImgFallbacks(strip);
  }

  function renderGrid(animate = true) {
    const grid = document.getElementById("gameGrid");
    const empty = document.getElementById("emptyState");
    const moreBtn = document.getElementById("btnLoadMore");
    const progMeta = document.getElementById("progressMeta");
    const progWrap = document.getElementById("progressBarWrap");
    const progFill = document.getElementById("progressBarFill");

    const slice = state.filtered.slice(0, state.visibleCount);
    const total = state.filtered.length;
    if (empty) empty.classList.toggle("hidden", slice.length > 0);
    if (moreBtn) moreBtn.classList.toggle("hidden", state.visibleCount >= total);
    if (progMeta) progMeta.classList.toggle("hidden", total === 0);
    if (progWrap) progWrap.classList.toggle("hidden", total === 0);

    if (total > 0) {
      const shown = Math.min(state.visibleCount, total);
      if (progMeta) progMeta.textContent = `Menampilkan ${shown.toLocaleString("id-ID")} dari ${total.toLocaleString("id-ID")} game`;
      if (progFill) progFill.style.width = `${Math.min(100, (shown / total) * 100).toFixed(1)}%`;
    }

    if (moreBtn && state.visibleCount < total) {
      const rem = total - state.visibleCount;
      moreBtn.textContent = `Tampilkan Lebih Banyak (+${Math.min(PAGE_SIZE, rem)} dari ${rem.toLocaleString("id-ID")})`;
    }

    if (!grid) return;
    grid.innerHTML = slice
      .map((g) => {
        const isFav = state.favorites.has(g.id);
        return `
        <article class="card" data-open-id="${escapeAttr(g.id)}">
          <div class="thumb-wrap">
            ${g.badge ? `<span class="badge ${escapeAttr(g.badgeClass)}">${escapeHtml(g.badge)}</span>` : ""}
            <button type="button" class="fav-btn${isFav ? " saved" : ""}" data-fav-id="${escapeAttr(g.id)}" aria-label="Simpan favorit" aria-pressed="${isFav ? "true" : "false"}">${isFav ? "♥" : "♡"}</button>
            <img src="${escapeAttr(g.thumb)}" alt="${escapeAttr(g.title)}" loading="lazy" referrerpolicy="no-referrer" data-fallback-title="${escapeAttr(g.title)}" data-fallback-meta="${escapeAttr(g.meta)}" data-fallback-variant="card" />
            <div class="play-hover"><span>▶ MAIN</span></div>
          </div>
          <div class="card-body">
            <div class="card-meta">${escapeHtml(g.meta)}</div>
            <div class="card-title">${escapeHtml(g.title)}</div>
          </div>
        </article>
      `;
      })
      .join("");
    bindImgFallbacks(grid);

    if (animate && window.gsap && !isLiteMode()) {
      const cards = Array.from(grid.querySelectorAll(".card")).slice(lastAnimatedCount, slice.length);
      if (cards.length) {
        window.gsap.fromTo(
          cards,
          { y: 18, opacity: 0.15 },
          {
            y: 0,
            opacity: 1,
            duration: 0.42,
            stagger: { amount: Math.min(0.45, cards.length * 0.018), from: "start" },
            ease: "power2.out",
            clearProps: "transform,opacity"
          }
        );
      }
      lastAnimatedCount = slice.length;
    }

    if (window.ScrollTrigger) {
      try { window.ScrollTrigger.refresh(); } catch {}
    }
  }

  function bindImgFallbacks(container) {
    container.querySelectorAll("img").forEach((img) => {
      img.addEventListener(
        "error",
        () => {
          if (img.dataset.fellBack) return;
          img.dataset.fellBack = "1";
          const variant = img.dataset.fallbackVariant || "card";
          img.src = makeFallbackSvg(img.dataset.fallbackTitle, img.dataset.fallbackMeta, variant);
        },
        { once: true }
      );
    });
  }

  function lockPageScroll() {
    if (state.lenis) try { state.lenis.stop(); } catch {}
    document.body.style.overflow = "hidden";
  }

  function unlockPageScroll() {
    if (state.lenis) try { state.lenis.start(); } catch {}
    document.body.style.overflow = "";
  }

  function syncBodyScrollLock() {
    const playModal = document.getElementById("playModal");
    const mabarModal = document.getElementById("mabarModal");
    const anyOpen =
      (playModal && !playModal.classList.contains("hidden")) ||
      (mabarModal && !mabarModal.classList.contains("hidden"));
    if (anyOpen) lockPageScroll();
    else unlockPageScroll();
  }

  function openGame(id, fallbackGame = null) {
    const g = findGameById(id) || fallbackGame;
    if (!g) return;
    const playUrl = safeUrl(g.url);
    if (!playUrl) return;
    state.activeGame = g;

    if (findGameById(g.id)) {
      state.history = [g.id, ...state.history.filter((x) => x !== g.id)].slice(0, 40);
      saveJson(STORAGE_HIST, state.history);
    }

    const titleEl = document.getElementById("modalTitle");
    const metaEl = document.getElementById("modalMeta");
    const tabBtn = document.getElementById("btnModalTab");
    const favBtn = document.getElementById("btnModalFav");
    const frameBox = document.getElementById("frameBox");

    if (titleEl) titleEl.textContent = g.title;
    if (metaEl) metaEl.textContent = g.meta;
    if (tabBtn) {
      tabBtn.href = playUrl;
      tabBtn.rel = "noopener noreferrer";
    }
    if (favBtn) favBtn.textContent = state.favorites.has(g.id) ? "♥ Tersimpan" : "♡ Favorit";

    mountGameIframe(frameBox, buildGameFrameUrl(g), !g.isOriginal);
    updateExtCtrlBar();
    syncInGameRoomBar();

    const modal = document.getElementById("playModal");
    if (modal) modal.classList.remove("hidden");
    syncBodyScrollLock();
    reportLocalInGameState(true);

    if (window.gsap && !isLiteMode()) {
      window.gsap.fromTo(
        "#modalShell",
        { scale: 0.96, y: 14, opacity: 0.3 },
        { scale: 1, y: 0, opacity: 1, duration: 0.3, ease: "power3.out", clearProps: "transform,opacity" }
      );
    }
  }

  function closeModal(skipStateSync = false) {
    const frameBox = document.getElementById("frameBox");
    if (frameBox) frameBox.replaceChildren();
    const modal = document.getElementById("playModal");
    if (modal) {
      modal.classList.add("hidden");
      modal.classList.remove("is-theater");
    }
    const theaterBtn = document.getElementById("btnModalTheater");
    if (theaterBtn) theaterBtn.classList.remove("active");
    state.activeGame = null;
    syncInGameRoomBar();
    syncBodyScrollLock();
    if (!skipStateSync) reportLocalInGameState(false);
    if (document.fullscreenElement) try { document.exitFullscreen(); } catch {}
  }

  function closeMabar() {
    const mabar = document.getElementById("mabarModal");
    const toast = document.getElementById("copyToast");
    if (mabar) mabar.classList.add("hidden");
    if (toast) toast.classList.add("hidden");
    syncBodyScrollLock();
  }

  function openMabar(presetCode = "") {
    ensureMabarHubUi();
    if (presetCode && mabarNet.status !== "online") {
      const clean = sanitizeRoomCode(presetCode).replace(/^-+|-+$/g, "");
      const joinInp = document.getElementById("mabarJoinCode");
      if (joinInp && clean) joinInp.value = clean;
    }
    syncMabarHubUI();
    const toast = document.getElementById("copyToast");
    const mabar = document.getElementById("mabarModal");
    if (toast) toast.classList.add("hidden");
    if (mabar) mabar.classList.remove("hidden");
    syncBodyScrollLock();
  }

  function toggleFav(id, btnEl) {
    const wasFav = state.favorites.has(id);
    if (wasFav) state.favorites.delete(id);
    else state.favorites.add(id);
    const isFav = !wasFav;
    saveJson(STORAGE_FAV, [...state.favorites]);

    if (state.activeGame && state.activeGame.id === id) {
      const modalFav = document.getElementById("btnModalFav");
      if (modalFav) modalFav.textContent = isFav ? "♥ Tersimpan" : "♡ Favorit";
    }

    updateFavBadge();

    if (state.viewMode === "favorites") {
      applyFilter(false, false);
      return;
    }

    const escId =
      window.CSS && typeof window.CSS.escape === "function"
        ? window.CSS.escape(id)
        : String(id).replace(/["\\]/g, "\\$&");
    document.querySelectorAll(`[data-fav-id="${escId}"]`).forEach((el) => {
      el.classList.toggle("saved", isFav);
      el.textContent = isFav ? "♥" : "♡";
      el.setAttribute("aria-pressed", isFav ? "true" : "false");
    });

    if (btnEl && window.KadraMotion && window.KadraMotion.animate && !isLiteMode()) {
      window.KadraMotion.animate(btnEl, { scale: [1, 1.32, 1] }, { type: "spring", stiffness: 420, damping: 16 });
    }
  }

  function clearSearchDebounce() {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
  }

  function jumpToCategory(slug) {
    clearSearchDebounce();
    state.viewMode = "catalog";
    state.category = slug;
    state.query = "";
    if (searchInput) searchInput.value = "";
    if (clearSearch) clearSearch.classList.add("hidden");
    if (searchKbd) searchKbd.classList.remove("hidden");
    applyFilter(true, true);
    scrollToElement("#katalog");
  }

  function bindClick(id, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  }

  function goHome(e) {
    if (e) e.preventDefault();
    clearSearchDebounce();
    state.category = "all";
    state.query = "";
    state.viewMode = "catalog";
    if (searchInput) searchInput.value = "";
    if (clearSearch) clearSearch.classList.add("hidden");
    if (searchKbd) searchKbd.classList.remove("hidden");
    applyFilter(true, true);
    scrollToTopSmooth();
  }

  let bootstrapped = false;
  function bootstrap() {
    if (bootstrapped) return;
    bootstrapped = true;

    const categoryBar = document.getElementById("categoryBar");
    if (categoryBar) {
      categoryBar.addEventListener("click", (e) => {
        if (suppressNextCardClick) {
          suppressNextCardClick = false;
          return;
        }
        const btn = e.target.closest(".cat-chip");
        if (!btn) return;
        state.viewMode = "catalog";
        state.category = btn.dataset.cat;
        applyFilter(true, true);
        scrollToElement("#katalog");
      });
    }

    document.addEventListener("click", (e) => {
      const ctrlOpt = e.target.closest(".ctrl-switch .ctrl-opt");
      if (ctrlOpt) {
        setCtrlMode(ctrlOpt.dataset.ctrl);
        return;
      }

      const fav = e.target.closest("[data-fav-id]");
      if (fav) {
        e.stopPropagation();
        toggleFav(fav.dataset.favId, fav);
        return;
      }

      const dot = e.target.closest("[data-spot-idx]");
      if (dot) {
        renderSpotlight(Number(dot.dataset.spotIdx), true);
        return;
      }

      const mCat = e.target.closest("[data-marquee-cat]");
      if (mCat) {
        jumpToCategory(mCat.dataset.marqueeCat);
        return;
      }

      const fCat = e.target.closest("[data-footer-cat]");
      if (fCat) {
        jumpToCategory(fCat.dataset.footerCat);
        return;
      }

      const card = e.target.closest("[data-open-id]");
      if (card) {
        openGame(card.dataset.openId);
      }
    });

    searchInput = document.getElementById("searchInput");
    clearSearch = document.getElementById("clearSearch");
    searchKbd = document.getElementById("searchKbd");

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        state.query = searchInput.value;
        if (clearSearch) clearSearch.classList.toggle("hidden", !state.query);
        if (searchKbd) searchKbd.classList.toggle("hidden", Boolean(state.query));
        if (state.viewMode !== "catalog" && state.query) state.viewMode = "catalog";
        clearSearchDebounce();
        searchDebounceTimer = setTimeout(() => {
          searchDebounceTimer = null;
          applyFilter(true, false);
        }, 160);
      });
      searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          clearSearchDebounce();
          applyFilter(true, false);
        }
      });
    }
    if (clearSearch) {
      clearSearch.addEventListener("click", () => {
        clearSearchDebounce();
        if (searchInput) searchInput.value = "";
        state.query = "";
        clearSearch.classList.add("hidden");
        if (searchKbd) searchKbd.classList.remove("hidden");
        applyFilter(true, true);
      });
    }

    document.addEventListener("keydown", (e) => {
      const playModal = document.getElementById("playModal");
      const mabarModal = document.getElementById("mabarModal");
      const playHidden = !playModal || playModal.classList.contains("hidden");
      const mabarHidden = !mabarModal || mabarModal.classList.contains("hidden");
      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT";

      if (e.key === "/" && !isTyping && playHidden && mabarHidden) {
        e.preventDefault();
        if (searchInput) searchInput.focus();
      } else if (e.key === "Escape") {
        if (!mabarHidden) closeMabar();
        else if (!playHidden) closeModal();
      }
    });

    const sortSelect = document.getElementById("sortSelect");
    if (sortSelect) {
      sortSelect.addEventListener("change", (e) => {
        state.sort = e.target.value;
        applyFilter(true, true);
      });
    }

    const btnLoadMore = document.getElementById("btnLoadMore");
    if (btnLoadMore) {
      btnLoadMore.addEventListener("click", () => {
        state.visibleCount += PAGE_SIZE;
        renderGrid(true);
      });
    }

    bindClick("btnResetFilter", goHome);
    bindClick("logoHome", goHome);
    bindClick("footerLogo", goHome);
    bindClick("btnBackTop", scrollToTopSmooth);

    bindClick("btnFavorites", () => {
      state.viewMode = state.viewMode === "favorites" ? "catalog" : "favorites";
      applyFilter(true, true);
      scrollToElement("#katalog");
    });
    bindClick("btnHistory", () => {
      state.viewMode = state.viewMode === "history" ? "catalog" : "history";
      applyFilter(true, true);
      scrollToElement("#katalog");
    });
    bindClick("btnRandom", () => {
      const pool = state.filtered.length ? state.filtered : state.allGames;
      if (!pool.length) return;
      openGame(pool[Math.floor(Math.random() * pool.length)].id);
    });

    bindClick("btnHeroPlay", () => {
      const list = getSpotlightPool();
      const target = list[state.spotlightIdx % list.length];
      if (target) openGame(target.id);
    });
    bindClick("btnHeroCatalog", (e) => {
      e.preventDefault();
      scrollToElement("#katalog");
    });
    bindClick("btnHeroMabar", () => openMabar());
    bindClick("spotPrev", () => renderSpotlight(state.spotlightIdx - 1, true));
    bindClick("spotNext", () => renderSpotlight(state.spotlightIdx + 1, true));

    const syncFxBtn = () => {
      const lite = document.body.classList.contains("lite");
      const fxLabel = document.getElementById("fxLabel");
      if (fxLabel) fxLabel.textContent = lite ? "Lite FX" : "FX On";
    };
    try {
      if (localStorage.getItem(STORAGE_LITE) === "1") document.body.classList.add("lite");
    } catch {}
    syncFxBtn();

    bindClick("btnVisual", () => {
      document.body.classList.toggle("lite");
      const lite = document.body.classList.contains("lite");
      try { localStorage.setItem(STORAGE_LITE, lite ? "1" : "0"); } catch {}
      syncFxBtn();
      if (lite) {
        if (state.marqueeTween) {
          state.marqueeTween.kill();
          state.marqueeTween = null;
        }
        destroyLenis();
        document.body.classList.remove("css-marquee");
      } else {
        initScrollAndAnimations();
      }
    });

    bindClick("btnMabar", () => openMabar());
    bindClick("btnCloseMabar", closeMabar);
    bindClick("mabarBackdrop", closeMabar);

    bindClick("btnCopyRoom", () => {
      const code = mabarNet.roomCode || sanitizeRoomCode(document.getElementById("roomCode")?.value || "");
      if (!code) return;
      copyMabarText(buildRoomInviteUrl(code, mabarNet.room?.gameId || ""), "Link invite room tersalin!");
    });

    bindClick("btnFilterMabar", () => {
      closeMabar();
      jumpToCategory("mabar");
    });

    bindClick("btnModalClose", () => closeModal(false));
    bindClick("playBackdrop", () => closeModal(false));
    bindClick("btnModalReload", () => {
      const frameBox = document.getElementById("frameBox");
      if (state.activeGame) mountGameIframe(frameBox, buildGameFrameUrl(state.activeGame), !state.activeGame.isOriginal);
    });
    bindClick("btnModalFav", () => {
      if (state.activeGame) toggleFav(state.activeGame.id);
    });
    bindClick("btnModalTheater", (e) => {
      const modal = document.getElementById("playModal");
      if (!modal) return;
      modal.classList.toggle("is-theater");
      e.currentTarget.classList.toggle("active", modal.classList.contains("is-theater"));
    });
    bindClick("btnModalFull", () => {
      const box = document.getElementById("frameBox");
      if (box && box.requestFullscreen) box.requestFullscreen().catch(() => {});
    });

    if (window.location.protocol === "file:") {
      const fileWarn = document.getElementById("fileWarn");
      if (fileWarn) fileWarn.classList.remove("hidden");
    }

    ensureUiUpgradeStyle();
    ensureUpgradedBackground();
    tagResponsiveWrappers();
    syncCtrlButtons();
    setupCategoryDragScroll();
    initMabarLobbyHub();
    renderSpotlight(0, false);
    startSpotlightAuto();
    loadCatalog();
    initScrollAndAnimations();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})();
