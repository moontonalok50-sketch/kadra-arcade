(() => {
  "use strict";

  const CACHE_VER = "20261220t";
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
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
    ndash: "\u2013", mdash: "\u2014", lsquo: "\u2018", rsquo: "\u2019",
    ldquo: "\u201c", rdquo: "\u201d", hellip: "\u2026", ouml: "\u00f6"
  };

  const REQUIRED_MABAR_IDS = [
    "mabarConnDot", "mabarConnText", "mabarRoleBadge", "mabarNotice", "mabarNick",
    "mabarEntryView", "mabarInitGameSelect", "btnMabarCreate", "mabarJoinCode", "btnMabarJoin",
    "mabarRoomView", "mabarRoomCodeText", "btnMabarCopyCode", "btnMabarCopyLink",
    "mabarGamePreview", "mabarGameLabel", "mabarGameSelect", "mabarMemberCount",
    "mabarMemberList", "mabarActivityList", "btnMabarReady", "btnMabarJoinRunning",
    "btnMabarPlayGame", "btnMabarBackLobby", "btnMabarLeave"
  ];

  function decodeEntitiesFallback(input) {
    if (typeof input !== "string" || !input.includes("&")) return input || "";
    let text = input;
    for (let pass = 0; pass < 2; pass++) {
      const next = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
        if (entity.startsWith("#x") || entity.startsWith("#X")) {
          const code = Number.parseInt(entity.slice(2), 16);
          return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
        }
        if (entity.startsWith("#")) {
          const code = Number.parseInt(entity.slice(1), 10);
          return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
        }
        const key = entity.toLowerCase();
        return Object.prototype.hasOwnProperty.call(KADRA_NAMED_ENTITIES, key) ? KADRA_NAMED_ENTITIES[key] : match;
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
      ) return true;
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
    const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches;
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
    try { localStorage.setItem(STORAGE_CTRL, mode); } catch {}
    syncCtrlButtons();
    const frame = document.getElementById("gameFrame");
    if (frame && frame.contentWindow && state.activeGame && state.activeGame.isOriginal) {
      try {
        frame.contentWindow.postMessage({ type: "kadra:control-mode", mode: resolvedCtrlMode(mode), rawMode: mode }, "*");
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
        extCtrlText.textContent = decodeEntitiesFallback(g.controlsHint || "Mode HP aktif — Game web ini memakai kontrol sentuh bawaannya.");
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
    { id: "kadra-apex-horizon", title: "Apex Horizon Ultra", url: "./games/apex-horizon.html", thumb: "", category: "Racing", genres: ["hd-ultra", "racing", "open-world", "action"], tags: ["hd ultra", "racing", "open world", "circuit", "3d", "mobil terbuka"], meta: "HD ULTRA · RACING 3D", badge: "HD ULTRA", badgeClass: "ultra", featured: true, desc: "6/6 mobil langsung terbuka · Dunia Terbuka & Sirkuit 3 Lap" },
    { id: "kadra-vice-district", title: "Vice District Ultra", url: "./games/vice-district.html", thumb: "", category: "Open World", genres: ["hd-ultra", "open-world", "action", "shooting", "adventure"], tags: ["hd ultra", "open world", "gta", "sandbox", "3d", "polisi", "mobil"], meta: "OPEN WORLD · GTA STYLE", badge: "OPEN WORLD", badgeClass: "openworld", featured: true, desc: "Bebas jelajah kota ala GTA V · 6 kendaraan, senjata & Wanted ★5" },
    { id: "kadra-skyfall-arena", title: "Skyfall Arena Ultra", url: "./games/skyfall-arena.html", thumb: "", category: "Shooting", genres: ["hd-ultra", "shooting", "action", "arcade"], tags: ["hd ultra", "fps", "shooting", "arena", "3d", "railgun"], meta: "HD ULTRA · FPS 3D", badge: "HD ULTRA", badgeClass: "ultra", featured: true, desc: "3 senjata terbuka · Jump pad, dash & wave drone" },
    { id: "kadra-orbit-rift", title: "Orbit Rift Ultra", url: "./games/orbit-rift.html", thumb: "", category: "Action", genres: ["hd-ultra", "action", "shooting", "arcade", "adventure"], tags: ["hd ultra", "space", "dogfight", "3d", "boss cruiser"], meta: "HD ULTRA · SPACE 3D", badge: "HD ULTRA", badgeClass: "ultra", featured: true, desc: "3 pesawat tempur terbuka · Rudal homing & Boss Cruiser" }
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
    { slug: "arcade", label: "ARCADE" }, { slug: "racing", label: "RACING" },
    { slug: "open-world", label: "OPEN WORLD" }, { slug: "hd-ultra", label: "HD ULTRA" },
    { slug: "shooting", label: "SHOOTING" }, { slug: "voxel", label: "VOXEL" },
    { slug: "mabar", label: "MULTIPLAYER" }, { slug: "puzzles", label: "PUZZLES" },
    { slug: "adventure", label: "ADVENTURE" }, { slug: "sports", label: "SPORTS" },
    { slug: "action", label: "ACTION" }, { slug: "girls", label: "GIRLS" }
  ];

  const state = {
    allGames: [], filtered: [], catCounts: null, catalogLoaded: false,
    visibleCount: PAGE_SIZE, category: "all", query: "", sort: "featured", viewMode: "catalog",
    activeGame: null, activeRoom: "", lastHandledLaunchNonce: "", pendingLaunchRoom: null,
    clientId: "kdr-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36).slice(-4),
    spotlightIdx: 0, spotlightPaused: false,
    favorites: new Set(readJson(STORAGE_FAV, [])),
    history: readJson(STORAGE_HIST, []),
    lenis: null, marqueeTween: null,
    reduceMotion: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  };

  const mabarNet = {
    peer: null, hostConn: null, connections: new Map(), peerToClient: new Map(),
    role: "none", status: "idle", roomCode: "", room: null, activity: [],
    initialSyncDone: false,
    notice: "Buat room baru untuk jadi Host, atau masukkan kode room dari teman.",
    noticeTone: "info", sessionToken: 0, connectTimer: null, heartbeatTimer: null,
    launchTimer: null, backupLaunchTimer: null, lastPongAt: 0, nickTimer: null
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
     BACKGROUND, LIQUID GLASS & RESPONSIVE
     ========================================================= */

  function ensureUiUpgradeStyle() {
    if (document.getElementById("kadraUiUpgradeStyle")) return;
    const style = document.createElement("style");
    style.id = "kadraUiUpgradeStyle";
    style.textContent = `
      @keyframes kdrAuroraDriftA { 0%, 100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(6vw,4vh,0) scale(1.08); } }
      @keyframes kdrAuroraDriftB { 0%, 100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(-5vw,-5vh,0) scale(1.1); } }
      @keyframes kdrBeamSweep { 0%, 100% { opacity: 0.42; transform: translate3d(-2%,0,0) rotate(-14deg); } 50% { opacity: 0.68; transform: translate3d(3%,2%,0) rotate(-12deg); } }
      html { background-color: #05070a !important; max-width: 100%; overflow-x: clip; scrollbar-width: thin; scrollbar-color: rgba(200,255,46,0.34) #070a0f; }
      body { background: transparent !important; max-width: 100%; min-height: 100dvh; overflow-x: clip; -webkit-tap-highlight-color: transparent; }
      *, *::before, *::after { box-sizing: border-box; }
      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-track { background: #06090e; }
      ::-webkit-scrollbar-thumb { background: rgba(200,255,46,0.28); border-radius: 999px; border: 2px solid #06090e; }
      ::-webkit-scrollbar-thumb:hover { background: rgba(200,255,46,0.52); }
      #kadraBgLayer {
        position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden;
        background:
          radial-gradient(ellipse 90% 60% at 50% -10%, rgba(16,42,34,0.65) 0%, transparent 62%),
          radial-gradient(ellipse 75% 55% at 100% 10%, rgba(14,38,60,0.5) 0%, transparent 60%),
          linear-gradient(180deg, #070b10 0%, #05070b 52%, #040609 100%);
      }
      #kadraBgLayer .kdr-bg-grid {
        position: absolute; inset: 0;
        background-image: linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px);
        background-size: clamp(38px, 4.2vw, 58px) clamp(38px, 4.2vw, 58px);
        -webkit-mask-image: radial-gradient(ellipse 92% 72% at 50% 22%, #000 32%, transparent 96%);
        mask-image: radial-gradient(ellipse 92% 72% at 50% 22%, #000 32%, transparent 96%);
        opacity: 0.72;
      }
      #kadraBgLayer .kdr-bg-orb { position: absolute; border-radius: 999px; filter: blur(clamp(64px,8vw,110px)); will-change: transform; }
      #kadraBgLayer .kdr-bg-orb-1 { width: clamp(280px,46vw,680px); height: clamp(280px,46vw,680px); top: -12%; left: -14%; background: radial-gradient(circle, rgba(200,255,46,0.22) 0%, rgba(34,197,94,0.14) 48%, transparent 72%); animation: kdrAuroraDriftA 18s ease-in-out infinite; }
      #kadraBgLayer .kdr-bg-orb-2 { width: clamp(260px,42vw,640px); height: clamp(260px,42vw,640px); top: 18%; right: -16%; background: radial-gradient(circle, rgba(6,182,212,0.18) 0%, rgba(59,130,246,0.12) 52%, transparent 72%); animation: kdrAuroraDriftB 22s ease-in-out infinite; }
      #kadraBgLayer .kdr-bg-orb-3 { width: clamp(260px,40vw,620px); height: clamp(260px,40vw,620px); bottom: -16%; left: 22%; background: radial-gradient(circle, rgba(99,102,241,0.14) 0%, rgba(16,185,129,0.11) 50%, transparent 74%); animation: kdrAuroraDriftA 25s ease-in-out infinite reverse; }
      #kadraBgLayer .kdr-bg-beam { position: absolute; top: -18%; left: -10%; width: 120%; height: clamp(200px,30vh,360px); background: linear-gradient(90deg, transparent 0%, rgba(200,255,46,0.05) 36%, rgba(56,189,248,0.07) 58%, transparent 100%); filter: blur(42px); animation: kdrBeamSweep 16s ease-in-out infinite; }
      #kadraBgLayer .kdr-bg-vignette { position: absolute; inset: 0; background: radial-gradient(ellipse 88% 82% at 50% 45%, transparent 45%, rgba(2,4,7,0.62) 100%); }
      .orb-a, .orb-b { opacity: 0.24 !important; }
      body.lite #kadraBgLayer .kdr-bg-orb, body.lite #kadraBgLayer .kdr-bg-beam { animation: none !important; }
      #topbar { background: rgba(8,12,18,0.58) !important; backdrop-filter: blur(18px) saturate(145%); -webkit-backdrop-filter: blur(18px) saturate(145%); border-bottom: 1px solid rgba(255,255,255,0.07) !important; max-width: 100%; }
      #topbar.is-scrolled { background: rgba(6,9,14,0.82) !important; border-bottom-color: rgba(200,255,46,0.16) !important; box-shadow: 0 12px 32px rgba(0,0,0,0.42); }
      #spotlightCard { position: relative; overflow: hidden !important; border-radius: 22px !important; border: 1px solid rgba(255,255,255,0.14) !important; background: rgba(10,14,20,0.72) !important; box-shadow: 0 24px 60px rgba(0,0,0,0.52) !important; }
      #spotImg { width: 100% !important; height: 100% !important; object-fit: cover !important; display: block; }
      .spotlight-bottom { background: linear-gradient(180deg, rgba(5,7,11,0) 0%, rgba(5,7,11,0.68) 28%, rgba(5,7,11,0.92) 72%, rgba(5,7,11,0.98) 100%) !important; padding: clamp(28px,6vw,48px) clamp(14px,2.2vw,22px) clamp(14px,2.2vw,20px) !important; }
      .feat-card { position: relative; overflow: hidden; border-radius: 18px !important; border: 1px solid rgba(255,255,255,0.12) !important; background: rgba(11,15,22,0.76) !important; box-shadow: 0 14px 36px rgba(0,0,0,0.36); transition: transform 0.22s ease, border-color 0.22s ease; }
      .feat-card .feat-grad { background: linear-gradient(180deg, rgba(5,7,11,0) 0%, rgba(5,7,11,0.74) 36%, rgba(5,7,11,0.96) 100%) !important; }
      .card { border-radius: 16px !important; background: rgba(12,16,24,0.68) !important; border: 1px solid rgba(255,255,255,0.09) !important; transition: transform 0.2s ease, border-color 0.2s ease; }
      .card-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .cat-chip { background: rgba(255,255,255,0.055); border: 1px solid rgba(255,255,255,0.11); }
      .cat-chip.active { box-shadow: 0 0 22px rgba(200,255,46,0.22); }
      #btnHeroMabar { display: inline-flex !important; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 18px !important; border-radius: 999px !important; border: 1px solid rgba(200,255,46,0.34) !important; background: rgba(200,255,46,0.08) !important; color: #dcff70 !important; font-weight: 700; text-decoration: none; }
      @media (min-width: 1024px) {
        #heroSection:not(.hidden), #featuredSection:not(.hidden), #katalog { max-width: min(1440px,100%); margin-inline: auto; padding-inline: clamp(20px,3vw,40px); }
        #gameGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px,1fr)) !important; gap: 18px !important; }
        #featuredStrip { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 16px; }
        #spotlightCard { min-height: 360px; }
      }
      @media (min-width: 560px) and (max-width: 1023px) {
        #heroSection:not(.hidden), #featuredSection:not(.hidden), #katalog { padding-inline: 20px; }
        #gameGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px,1fr)) !important; gap: 14px !important; }
        #featuredStrip { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
      }
      @media (max-width: 820px) {
        #topbar { padding-inline: 12px !important; padding-block: 10px !important; }
        #topbar .kdr-topbar-actions { display: flex !important; flex-wrap: wrap !important; gap: 6px !important; width: 100% !important; }
        #topbar .kdr-topbar-search { width: 100% !important; flex: 1 1 100% !important; }
        #searchInput { font-size: 16px !important; min-height: 42px; width: 100% !important; }
        #spotlightCard { min-height: 235px; aspect-ratio: 16 / 11; width: 100% !important; }
        #featuredStrip { display: flex !important; overflow-x: auto !important; gap: 12px !important; }
        #featuredStrip .feat-card { flex: 0 0 82% !important; min-width: 240px !important; }
      }
      @media (max-width: 559px) {
        #gameGrid { display: grid !important; grid-template-columns: repeat(2, minmax(0,1fr)) !important; gap: 10px !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureUpgradedBackground() {
    if (document.getElementById("kadraBgLayer")) return;
    const bg = document.createElement("div");
    bg.id = "kadraBgLayer";
    bg.setAttribute("aria-hidden", "true");
    bg.innerHTML = `<div class="kdr-bg-orb kdr-bg-orb-1"></div><div class="kdr-bg-orb kdr-bg-orb-2"></div><div class="kdr-bg-orb kdr-bg-orb-3"></div><div class="kdr-bg-beam"></div><div class="kdr-bg-grid"></div><div class="kdr-bg-vignette"></div>`;
    if (document.body.firstChild) document.body.insertBefore(bg, document.body.firstChild);
    else document.body.appendChild(bg);
  }

  function tagResponsiveWrappers() {
    const topbar = document.getElementById("topbar");
    if (topbar) {
      const actionNodes = [document.getElementById("btnMabar"), document.getElementById("btnFavorites"), document.getElementById("btnHistory"), document.getElementById("btnRandom")].filter(Boolean);
      if (actionNodes.length >= 2) {
        let cur = actionNodes[0].parentElement;
        while (cur && cur !== topbar) {
          if (actionNodes.every((n) => cur.contains(n))) {
            if (!cur.querySelector("#searchInput") && !cur.querySelector("#logoHome")) cur.classList.add("kdr-topbar-actions");
            break;
          }
          cur = cur.parentElement;
        }
      }
      const sEl = document.getElementById("searchInput");
      if (sEl && sEl.parentElement && sEl.parentElement !== topbar) sEl.parentElement.classList.add("kdr-topbar-search");
    }
  }

  function ensureScrollbarHiddenStyle() {
    if (document.getElementById("kadraNoScrollbarStyle")) return;
    const style = document.createElement("style");
    style.id = "kadraNoScrollbarStyle";
    style.textContent = `#categoryBar{overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;cursor:grab;user-select:none;touch-action:pan-x;}#categoryBar::-webkit-scrollbar{display:none;}#categoryBar.is-dragging{cursor:grabbing;}`;
    document.head.appendChild(style);
  }

  function setupCategoryDragScroll() {
    const bar = document.getElementById("categoryBar");
    if (!bar || bar.dataset.dragBound) return;
    bar.dataset.dragBound = "1";
    ensureScrollbarHiddenStyle();
    let isDown = false, moved = false, startX = 0, startScrollLeft = 0;
    bar.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      isDown = true; moved = false; startX = e.clientX; startScrollLeft = bar.scrollLeft;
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
      isDown = false; bar.classList.remove("is-dragging");
      if (moved) { suppressNextCardClick = true; setTimeout(() => { suppressNextCardClick = false; }, 60); }
    };
    bar.addEventListener("pointerup", endDrag);
    bar.addEventListener("pointercancel", endDrag);
    bar.addEventListener("mouseleave", endDrag);
  }

  /* =========================================================
     MABAR ONLINE LOBBY ROOM (WebRTC via PeerJS 1.5.5)
     ========================================================= */

  function sanitizeRoomCode(raw) { return String(raw || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 14); }
  function roomCodeToPeerId(code) { const clean = sanitizeRoomCode(code).replace(/^-+|-+$/g, ""); return clean ? `kadra-mabar-${clean}` : ""; }
  function generateRoomCode() { const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = ""; for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)]; return `KDR-${s}`; }
  function sanitizeNick(raw, fallback = "Player") { const c = decodeEntitiesFallback(String(raw || "")).replace(/[\r\n\t]+/g, " ").trim().slice(0, 18); return c || fallback; }
  function getSavedNick() { try { const s = localStorage.getItem(STORAGE_NICK); return s ? sanitizeNick(s, "") : ""; } catch { return ""; } }
  function saveNick(nick) { try { if (nick) localStorage.setItem(STORAGE_NICK, nick); } catch {} }
  function getCurrentNick(fallback = "Player") {
    const inp = document.getElementById("mabarNick");
    const finalNick = sanitizeNick(inp?.value || getSavedNick(), "") || fallback;
    if (inp && !inp.value.trim()) inp.value = finalNick;
    saveNick(finalNick);
    return finalNick;
  }
  function getAvatarInitial(nick) { const c = String(nick || "?").trim(); return c ? c.charAt(0).toUpperCase() : "?"; }
  function getAvatarColor(seedStr) { let h = 0; const s = String(seedStr || "k"); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; const h1 = Math.abs(h) % 360; return `linear-gradient(135deg, hsl(${h1},72%,48%), hsl(${(h1 + 42) % 360},68%,34%))`; }
  function formatTimeShort(ts = Date.now()) { try { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; } catch { return ""; } }

  function pushMabarActivity(text, tone = "info") {
    const clean = String(text || "").trim();
    if (!clean) return;
    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: clean.slice(0, 140), tone, ts: Date.now() };
    const prev = mabarNet.activity[0];
    if (prev && prev.text === entry.text && entry.ts - prev.ts < 1200) return;
    mabarNet.activity = [entry, ...mabarNet.activity].slice(0, 10);
  }

  function getMabarGames() {
    const list = state.allGames.filter((g) => matchesCategory(g, "mabar"));
    if (list.length) return list;
    return CURATED_GAMES.filter((g) => (g.genres || []).includes("mabar"));
  }

  function findGameById(gameId) {
    if (!gameId) return null;
    return state.allGames.find((g) => g.id === gameId) || CURATED_GAMES.find((g) => g.id === gameId) || ORIGINALS.find((g) => g.id === gameId) || null;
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
    return {
      id: id || `remote-${Date.now()}`, title, url, meta,
      badge: String(rawMeta.badge || "MABAR").slice(0, 24),
      thumb: isRemoteHttpUrl(rawMeta.thumb) ? rawMeta.thumb : makeFallbackSvg(title, meta, "overlay"),
      isOriginal: Boolean(rawMeta.isOriginal || id.startsWith("kadra-")),
      controlsHint: rawMeta.controlsHint ? decodeEntitiesFallback(String(rawMeta.controlsHint)).slice(0, 140) : ""
    };
  }

  function buildRoomInviteUrl(code, gameId = "") {
    const url = new URL(window.location.href);
    url.searchParams.set("room", code);
    if (gameId) url.searchParams.set("game", gameId); else url.searchParams.delete("game");
    return url.toString();
  }

  function syncUrlRoom(code, gameId = "") {
    try {
      const url = new URL(window.location.href);
      if (code) { url.searchParams.set("room", code); if (gameId) url.searchParams.set("game", gameId); else url.searchParams.delete("game"); }
      else { url.searchParams.delete("room"); url.searchParams.delete("game"); }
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
    showMabarToast._t = setTimeout(() => { toast.classList.remove("is-visible"); }, 3000);
  }

  function copyMabarText(text, successMsg = "Tersalin!") {
    const fallbackCopy = () => {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
      setMabarNotice(successMsg, "ok"); showMabarToast(successMsg, "ok"); syncMabarHubUI();
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => {
        setMabarNotice(successMsg, "ok"); showMabarToast(successMsg, "ok"); syncMabarHubUI();
      }).catch(fallbackCopy);
    } else fallbackCopy();
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src; script.async = true; script.dataset.kadraPeerjs = "1";
      script.onload = () => typeof window.Peer === "function" ? resolve(window.Peer) : (script.remove(), reject(new Error("PeerJS gagal diinisialisasi.")));
      script.onerror = () => { script.remove(); reject(new Error(`Gagal memuat ${src}`)); };
      document.head.appendChild(script);
    });
  }

  function loadPeerJs() {
    if (typeof window.Peer === "function") return Promise.resolve(window.Peer);
    if (peerJsLoadPromise) return peerJsLoadPromise;
    peerJsLoadPromise = (async () => {
      for (const cdnUrl of PEERJS_CDNS) {
        try { return await loadScriptOnce(cdnUrl); } catch {}
      }
      peerJsLoadPromise = null;
      throw new Error("Tidak dapat terhubung ke CDN PeerJS. Cek koneksi internet.");
    })();
    return peerJsLoadPromise;
  }

  function setMabarNotice(message, tone = "info") { mabarNet.notice = String(message || ""); mabarNet.noticeTone = tone; }

  function sanitizeRoomPayload(rawRoom) {
    if (!rawRoom || typeof rawRoom !== "object") return null;
    const code = sanitizeRoomCode(rawRoom.code).replace(/^-+|-+$/g, "");
    if (!code) return null;
    const rawMembers = Array.isArray(rawRoom.members) ? rawRoom.members.slice(0, MAX_MABAR_PLAYERS) : [];
    const seen = new Set(), members = [];
    for (const m of rawMembers) {
      if (!m || typeof m !== "object") continue;
      const cid = String(m.clientId || "").slice(0, 40);
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      members.push({ clientId: cid, nick: sanitizeNick(m.nick, "Player"), isHost: Boolean(m.isHost || cid === rawRoom.hostClientId), ready: Boolean(m.ready), inGame: Boolean(m.inGame), joinedAt: Number(m.joinedAt || Date.now()) });
    }
    return {
      code, gameId: String(rawRoom.gameId || "").slice(0, 80), gameMeta: sanitizeGameMeta(rawRoom.gameMeta),
      hostClientId: String(rawRoom.hostClientId || "").slice(0, 40),
      status: rawRoom.status === "playing" ? "playing" : "lobby",
      launchNonce: String(rawRoom.launchNonce || "").slice(0, 40),
      startedAt: Number(rawRoom.startedAt || 0), updatedAt: Number(rawRoom.updatedAt || Date.now()), members
    };
  }

  function clearConnectTimer() { if (mabarNet.connectTimer) { clearTimeout(mabarNet.connectTimer); mabarNet.connectTimer = null; } }
  function clearHeartbeatTimer() { if (mabarNet.heartbeatTimer) { clearInterval(mabarNet.heartbeatTimer); mabarNet.heartbeatTimer = null; } }
  function clearLaunchTimers() {
    if (mabarNet.launchTimer) { clearTimeout(mabarNet.launchTimer); mabarNet.launchTimer = null; }
    if (mabarNet.backupLaunchTimer) { clearTimeout(mabarNet.backupLaunchTimer); mabarNet.backupLaunchTimer = null; }
  }

  function startGuestHeartbeat(conn, myToken) {
    clearHeartbeatTimer();
    mabarNet.lastPongAt = Date.now();
    mabarNet.heartbeatTimer = setInterval(() => {
      if (mabarNet.sessionToken !== myToken || mabarNet.role !== "guest" || mabarNet.hostConn !== conn || !conn) { clearHeartbeatTimer(); return; }
      if (Date.now() - mabarNet.lastPongAt > MABAR_PONG_TIMEOUT_MS) {
        destroyMabarSession(true, false); mabarNet.status = "error";
        setMabarNotice("Koneksi ke host terputus (tidak merespons).", "err");
        showMabarToast("Koneksi ke host terputus.", "err"); syncMabarHubUI(); return;
      }
      if (conn.open) { try { conn.send({ type: "ping", ts: Date.now() }); } catch {} }
    }, MABAR_PING_INTERVAL_MS);
  }

  function destroyMabarSession(silent = false, notifyRemote = false) {
    mabarNet.sessionToken += 1;
    clearConnectTimer(); clearHeartbeatTimer(); clearLaunchTimers();
    mabarNet.lastPongAt = 0; mabarNet.initialSyncDone = false; state.pendingLaunchRoom = null;
    if (notifyRemote) {
      if (mabarNet.role === "host") { for (const c of mabarNet.connections.values()) { try { if (c.open) c.send({ type: "room-closed" }); } catch {} } }
      else if (mabarNet.role === "guest" && mabarNet.hostConn?.open) { try { mabarNet.hostConn.send({ type: "leave", clientId: state.clientId }); } catch {} }
    }
    for (const c of mabarNet.connections.values()) { try { c.close(); } catch {} }
    mabarNet.connections.clear(); mabarNet.peerToClient.clear();
    if (mabarNet.hostConn) { try { mabarNet.hostConn.close(); } catch {} mabarNet.hostConn = null; }
    if (mabarNet.peer) { try { mabarNet.peer.destroy(); } catch {} mabarNet.peer = null; }
    mabarNet.role = "none"; mabarNet.status = "idle"; mabarNet.roomCode = ""; mabarNet.room = null; mabarNet.activity = [];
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
    const payload = { type, room: mabarNet.room, event: eventText || "", eventTone };
    for (const [peerId, conn] of mabarNet.connections.entries()) {
      if (!conn || !conn.open) continue;
      try { conn.send(payload); } catch { handleHostPeerDisconnect(peerId); }
    }
  }

  function reportLocalInGameState(inGame) {
    if (mabarNet.status !== "online" || !mabarNet.room) return;
    if (mabarNet.role === "host") {
      const me = mabarNet.room.members.find((m) => m.clientId === state.clientId);
      if (me && Boolean(me.inGame) !== Boolean(inGame)) { me.inGame = Boolean(inGame); broadcastFromHost("room-state", ""); syncMabarHubUI(); }
    } else if (mabarNet.role === "guest" && mabarNet.hostConn?.open) {
      try { mabarNet.hostConn.send({ type: "player-state", inGame: Boolean(inGame) }); } catch {}
    }
    syncInGameRoomBar();
  }

  function handleHostPeerDisconnect(peerId) {
    const conn = mabarNet.connections.get(peerId); mabarNet.connections.delete(peerId);
    const clientId = mabarNet.peerToClient.get(peerId); mabarNet.peerToClient.delete(peerId);
    if (conn) { try { conn.close(); } catch {} }
    if (!mabarNet.room || !clientId) return;
    const target = mabarNet.room.members.find((m) => m.clientId === clientId);
    if (!target || target.isHost) return;
    mabarNet.room.members = mabarNet.room.members.filter((m) => m.clientId !== clientId);
    const evText = `${target.nick} keluar dari room.`;
    setMabarNotice(evText, "info"); pushMabarActivity(evText, "info"); showMabarToast(evText, "info");
    broadcastFromHost("room-state", evText, "info"); syncMabarHubUI();
  }

  function handleHostIncomingData(conn, msg) {
    if (!msg || typeof msg !== "object" || mabarNet.role !== "host" || !mabarNet.room) return;
    if (msg.type === "join") {
      const clientId = String(msg.clientId || "").slice(0, 40);
      if (!clientId || clientId === state.clientId) return;
      const nick = sanitizeNick(msg.nick, "Player");
      const idx = mabarNet.room.members.findIndex((m) => m.clientId === clientId);
      if (idx === -1 && mabarNet.room.members.length >= MAX_MABAR_PLAYERS) {
        try { conn.send({ type: "room-error", message: `Room sudah penuh (maksimal ${MAX_MABAR_PLAYERS} pemain).` }); } catch {}
        setTimeout(() => { try { conn.close(); } catch {} }, 250); return;
      }
      mabarNet.connections.set(conn.peer, conn);
      mabarNet.peerToClient.set(conn.peer, clientId);
      if (idx >= 0) mabarNet.room.members[idx].nick = nick;
      else mabarNet.room.members.push({ clientId, nick, isHost: false, ready: false, inGame: false, joinedAt: Date.now() });
      const evText = `${nick} bergabung ke room.`;
      setMabarNotice(evText, "ok"); pushMabarActivity(evText, "ok"); showMabarToast(evText, "ok");
      broadcastFromHost("room-state", evText, "ok"); syncMabarHubUI(); return;
    }
    const mappedClientId = mabarNet.peerToClient.get(conn.peer);
    if (!mappedClientId) return;
    const member = mabarNet.room.members.find((m) => m.clientId === mappedClientId);
    if (msg.type === "toggle-ready" && member) {
      member.ready = Boolean(msg.ready);
      const evText = member.ready ? `${member.nick} sudah SIAP!` : `${member.nick} membatalkan siap.`;
      setMabarNotice(evText, member.ready ? "ok" : "info"); pushMabarActivity(evText, member.ready ? "ok" : "info");
      broadcastFromHost("room-state", evText, member.ready ? "ok" : "info"); syncMabarHubUI();
    } else if (msg.type === "player-state" && member) {
      member.inGame = Boolean(msg.inGame); broadcastFromHost("room-state", ""); syncMabarHubUI();
    } else if (msg.type === "update-nick" && member) {
      const nextNick = sanitizeNick(msg.nick, member.nick);
      if (nextNick && nextNick !== member.nick) {
        const old = member.nick; member.nick = nextNick;
        const evText = `${old} ganti nama jadi ${nextNick}.`;
        setMabarNotice(evText, "info"); pushMabarActivity(evText, "info");
        broadcastFromHost("room-state", evText, "info"); syncMabarHubUI();
      }
    } else if (msg.type === "leave") handleHostPeerDisconnect(conn.peer);
    else if (msg.type === "ping") { try { conn.send({ type: "pong", ts: Number(msg.ts || 0) }); } catch {} }
  }

  function resolveRoomGame(room) {
    if (!room) return null;
    return findGameById(room.gameId) || sanitizeGameMeta(room.gameMeta);
  }

  function handleRoomLaunch(room, immediate = false) {
    if (!room || !room.gameId) return;
    const nonce = String(room.launchNonce || "");
    if (!immediate && nonce && nonce === state.lastHandledLaunchNonce) return;
    const targetGame = resolveRoomGame(room);
    if (!targetGame) {
      if (!state.catalogLoaded) { state.pendingLaunchRoom = room; showMabarToast("Menyiapkan game dari Host...", "info"); }
      else showMabarToast("Game dari Host tidak ditemukan di katalog.", "err");
      return;
    }
    state.lastHandledLaunchNonce = nonce; state.pendingLaunchRoom = null; clearLaunchTimers();
    const startNow = () => { closeMabar(); openGame(targetGame.id, targetGame); };
    if (immediate) startNow();
    else { showMabarToast(`Host memulai ${targetGame.title}! Masuk otomatis...`, "ok"); mabarNet.launchTimer = setTimeout(() => { mabarNet.launchTimer = null; startNow(); }, 350); }
  }

  async function createOnlineRoom(retry = 0) {
    const nick = getCurrentNick("Host");
    const initGameId = document.getElementById("mabarInitGameSelect")?.value || document.getElementById("mabarGameSelect")?.value || getMabarGames()[0]?.id || "";
    const initGame = findGameById(initGameId);
    const code = generateRoomCode();
    const peerId = roomCodeToPeerId(code);
    destroyMabarSession(true, false);
    const myToken = mabarNet.sessionToken;
    mabarNet.role = "host"; mabarNet.status = "connecting"; mabarNet.roomCode = code;
    setMabarNotice(`Membuat room online ${code}...`, "info"); syncMabarHubUI();
    let PeerCtor;
    try { PeerCtor = await loadPeerJs(); } catch (err) {
      if (mabarNet.sessionToken !== myToken) return;
      mabarNet.role = "none"; mabarNet.status = "error"; setMabarNotice(err.message || "Gagal memuat server Mabar.", "err"); syncMabarHubUI(); return;
    }
    if (mabarNet.sessionToken !== myToken) return;
    let peer;
    try { peer = new PeerCtor(peerId); } catch {
      mabarNet.role = "none"; mabarNet.status = "error"; setMabarNotice("Browser gagal membuat koneksi WebRTC.", "err"); syncMabarHubUI(); return;
    }
    mabarNet.peer = peer;
    clearConnectTimer();
    mabarNet.connectTimer = setTimeout(() => {
      if (mabarNet.sessionToken !== myToken || mabarNet.status === "online") return;
      destroyMabarSession(true, false); mabarNet.status = "error";
      setMabarNotice("Timeout menghubungi server signaling PeerJS. Coba lagi.", "err"); syncMabarHubUI();
    }, 12000);
    peer.on("open", () => {
      if (mabarNet.sessionToken !== myToken) { try { peer.destroy(); } catch {} return; }
      clearConnectTimer(); mabarNet.status = "online"; mabarNet.initialSyncDone = true;
      mabarNet.room = {
        code, gameId: initGameId, gameMeta: serializeGameMeta(initGame),
        hostClientId: state.clientId, status: "lobby", launchNonce: "", startedAt: 0, updatedAt: Date.now(),
        members: [{ clientId: state.clientId, nick, isHost: true, ready: true, inGame: false, joinedAt: Date.now() }]
      };
      mabarNet.activity = [];
      pushMabarActivity(`${nick} membuat room ${code}.`, "ok");
      syncUrlRoom(code, initGameId);
      setMabarNotice(`Room ${code} aktif! Kirim kode atau link invite ke teman.`, "ok");
      syncMabarHubUI();
    });
    peer.on("connection", (conn) => {
      if (mabarNet.sessionToken !== myToken) { try { conn.close(); } catch {} return; }
      conn.on("data", (msg) => handleHostIncomingData(conn, msg));
      conn.on("close", () => handleHostPeerDisconnect(conn.peer));
      conn.on("error", () => handleHostPeerDisconnect(conn.peer));
    });
    peer.on("disconnected", () => {
      if (mabarNet.sessionToken !== myToken || peer.destroyed) return;
      setTimeout(() => { if (mabarNet.peer === peer && !peer.destroyed) { try { peer.reconnect(); } catch {} } }, 1500);
    });
    peer.on("error", (err) => {
      if (mabarNet.sessionToken !== myToken) return;
      clearConnectTimer();
      if (err && err.type === "unavailable-id" && retry < 3) { createOnlineRoom(retry + 1); return; }
      destroyMabarSession(true, false); mabarNet.status = "error";
      setMabarNotice(`Koneksi room gagal (${err?.type || "error"}). Coba buat room ulang.`, "err"); syncMabarHubUI();
    });
  }

  async function joinOnlineRoom(rawCode) {
    const cleanCode = sanitizeRoomCode(rawCode).replace(/^-+|-+$/g, "");
    if (!cleanCode) {
      setMabarNotice("Masukkan kode room teman dulu (contoh: KDR-7X2P).", "err");
      syncMabarHubUI(); document.getElementById("mabarJoinCode")?.focus(); return;
    }
    const hostPeerId = roomCodeToPeerId(cleanCode);
    const nick = getCurrentNick("Player-" + Math.floor(Math.random() * 90 + 10));
    destroyMabarSession(true, false);
    const myToken = mabarNet.sessionToken;
    mabarNet.role = "guest"; mabarNet.status = "connecting"; mabarNet.roomCode = cleanCode;
    setMabarNotice(`Menyambungkan ke room ${cleanCode}...`, "info"); syncMabarHubUI();
    let PeerCtor;
    try { PeerCtor = await loadPeerJs(); } catch (err) {
      if (mabarNet.sessionToken !== myToken) return;
      mabarNet.role = "none"; mabarNet.status = "error"; setMabarNotice(err.message || "Gagal memuat server Mabar.", "err"); syncMabarHubUI(); return;
    }
    if (mabarNet.sessionToken !== myToken) return;
    let peer;
    try { peer = new PeerCtor(); } catch {
      mabarNet.role = "none"; mabarNet.status = "error"; setMabarNotice("Browser gagal membuat koneksi WebRTC.", "err"); syncMabarHubUI(); return;
    }
    mabarNet.peer = peer;
    clearConnectTimer();
    mabarNet.connectTimer = setTimeout(() => {
      if (mabarNet.sessionToken !== myToken || mabarNet.status === "online") return;
      destroyMabarSession(true, false); mabarNet.status = "error";
      setMabarNotice(`Tidak ada balasan dari room ${cleanCode}. Pastikan host sedang membuka web.`, "err"); syncMabarHubUI();
    }, 12000);
    peer.on("open", () => {
      if (mabarNet.sessionToken !== myToken) { try { peer.destroy(); } catch {} return; }
      const conn = peer.connect(hostPeerId, { reliable: true });
      mabarNet.hostConn = conn;
      conn.on("open", () => { if (mabarNet.sessionToken !== myToken) return; try { conn.send({ type: "join", clientId: state.clientId, nick }); } catch {} });
      conn.on("data", (msg) => {
        if (mabarNet.sessionToken !== myToken || !msg || typeof msg !== "object") return;
        mabarNet.lastPongAt = Date.now();
        if (msg.type === "pong") return;
        if (msg.type === "back-to-lobby") {
          const safeRoom = sanitizeRoomPayload(msg.room);
          if (safeRoom) { mabarNet.room = safeRoom; mabarNet.roomCode = safeRoom.code; }
          clearLaunchTimers(); state.pendingLaunchRoom = null;
          if (state.activeGame) closeModal(true);
          openMabar();
          const evText = msg.event || "Host memanggil semua anggota kembali ke lobi.";
          setMabarNotice(evText, "info"); pushMabarActivity(evText, "info"); showMabarToast(evText, "info"); syncMabarHubUI(); return;
        }
        if (msg.type === "room-state" || msg.type === "game-start") {
          const safeRoom = sanitizeRoomPayload(msg.room);
          if (!safeRoom) return;
          const wasSynced = mabarNet.initialSyncDone;
          clearConnectTimer(); mabarNet.status = "online"; mabarNet.room = safeRoom; mabarNet.roomCode = safeRoom.code; mabarNet.initialSyncDone = true;
          if (!mabarNet.heartbeatTimer) startGuestHeartbeat(conn, myToken);
          syncUrlRoom(safeRoom.code, safeRoom.gameId);
          if (msg.event) {
            setMabarNotice(msg.event, msg.eventTone || "ok");
            pushMabarActivity(msg.event, msg.eventTone || "ok");
            if (wasSynced) showMabarToast(msg.event, msg.eventTone || "ok");
          } else if (!wasSynced) {
            const jn = `Berhasil masuk room ${safeRoom.code}.`;
            setMabarNotice(jn, "ok"); pushMabarActivity(jn, "ok");
          }
          if (!wasSynced && safeRoom.status === "playing" && safeRoom.gameId && msg.type !== "game-start") {
            const rg = resolveRoomGame(safeRoom);
            setMabarNotice(`Room sedang bermain ${rg ? rg.title : "game"}. Tekan "Ikut Masuk Game".`, "ok");
          }
          syncMabarHubUI();
          const shouldLaunch = msg.type === "game-start" || (wasSynced && safeRoom.status === "playing" && Boolean(safeRoom.launchNonce) && safeRoom.launchNonce !== state.lastHandledLaunchNonce);
          if (shouldLaunch) handleRoomLaunch(safeRoom, false);
        } else if (msg.type === "room-closed") {
          destroyMabarSession(true, false); syncUrlRoom("", "");
          setMabarNotice("Host telah menutup room.", "err"); showMabarToast("Host menutup room.", "err"); syncMabarHubUI();
        } else if (msg.type === "room-error") {
          destroyMabarSession(true, false);
          setMabarNotice(msg.message || "Gagal masuk ke room.", "err"); showMabarToast(msg.message || "Gagal masuk ke room.", "err"); syncMabarHubUI();
        }
      });
      conn.on("close", () => { if (mabarNet.sessionToken !== myToken) return; clearConnectTimer(); destroyMabarSession(true, false); mabarNet.status = "error"; setMabarNotice("Koneksi ke host terputus.", "err"); syncMabarHubUI(); });
      conn.on("error", () => { if (mabarNet.sessionToken !== myToken) return; clearConnectTimer(); destroyMabarSession(true, false); mabarNet.status = "error"; setMabarNotice("Gagal terhubung ke host room.", "err"); syncMabarHubUI(); });
    });
    peer.on("error", (err) => {
      if (mabarNet.sessionToken !== myToken) return;
      clearConnectTimer(); destroyMabarSession(true, false); mabarNet.status = "error";
      setMabarNotice(err?.type === "peer-unavailable" ? `Room ${cleanCode} tidak ditemukan atau host belum aktif.` : `Gagal bergabung (${err?.type || "koneksi"}).`, "err");
      syncMabarHubUI();
    });
  }

  function getMabarModalCard(modal) {
    const anchor = document.getElementById("btnFilterMabar") || document.getElementById("roomCode") || document.getElementById("btnCloseMabar");
    if (anchor && modal.contains(anchor)) {
      let cur = anchor;
      while (cur && cur.parentElement && cur.parentElement !== modal) cur = cur.parentElement;
      if (cur && cur !== modal && cur.id !== "mabarBackdrop") return cur;
    }
    for (const child of Array.from(modal.children)) {
      if (child.id !== "mabarBackdrop" && child.tagName !== "STYLE" && child.tagName !== "SCRIPT") return child;
    }
    return modal;
  }

  function hideLegacyRoomRow(card) {
    const roomInput = document.getElementById("roomCode");
    const copyBtn = document.getElementById("btnCopyRoom");
    if (!roomInput) return;
    const row = roomInput.parentElement;
    if (row && row !== card && !row.contains(card) && row.id !== "mabarHubPanel" && !row.querySelector("#mabarHubPanel, #mabarRoomView, #btnFilterMabar, #btnCloseMabar, h1, h2, h3")) {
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
      bar.innerHTML = `<div class="kdr-ingame-left"><span class="kdr-conn-dot online"></span><span id="mabarInGameText">Room Online</span></div><div class="kdr-ingame-actions"><button type="button" id="btnInGameLobby" class="kdr-mabar-btn compact">Lobi Room</button><button type="button" id="btnInGameRecall" class="kdr-mabar-btn compact primary kdr-mabar-hidden">Panggil ke Lobi</button></div>`;
      shell.insertBefore(bar, frameBox);
      bar.addEventListener("click", (e) => {
        if (e.target.closest("#btnInGameLobby")) openMabar();
        else if (e.target.closest("#btnInGameRecall")) callRoomBackToLobby();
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
    if (txt) txt.textContent = `Room ${mabarNet.room.code} · ${members.length} Pemain${playingCount ? ` · ${playingCount} Main` : ""}`;
    setElVisible(document.getElementById("btnInGameRecall"), mabarNet.role === "host", "inline-flex");
  }

  function callRoomBackToLobby() {
    if (mabarNet.role !== "host" || !mabarNet.room) return;
    clearLaunchTimers();
    mabarNet.room.status = "lobby"; mabarNet.room.launchNonce = "";
    mabarNet.room.members.forEach((m) => { m.inGame = false; });
    const evText = "Host memanggil semua anggota kembali ke lobi room.";
    setMabarNotice(evText, "info"); pushMabarActivity(evText, "info"); showMabarToast(evText, "info");
    broadcastFromHost("back-to-lobby", evText, "info");
    if (state.activeGame) closeModal(true);
    openMabar(); syncMabarHubUI();
  }

  function launchRoomGameFromHost() {
    if (mabarNet.role !== "host" || !mabarNet.room) return;
    const gameId = document.getElementById("mabarGameSelect")?.value || mabarNet.room.gameId || getMabarGames()[0]?.id || "";
    const game = findGameById(gameId);
    const launchNonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    mabarNet.room.gameId = gameId; mabarNet.room.gameMeta = serializeGameMeta(game);
    mabarNet.room.status = "playing"; mabarNet.room.launchNonce = launchNonce; mabarNet.room.startedAt = Date.now();
    const hm = mabarNet.room.members.find((m) => m.clientId === state.clientId);
    if (hm) hm.inGame = true;
    state.lastHandledLaunchNonce = launchNonce;
    const evText = `Host memulai ${game ? game.title : "game"}!`;
    pushMabarActivity(evText, "ok"); setMabarNotice(evText, "ok"); showMabarToast(`${evText} Semua anggota diajak masuk.`, "ok");
    broadcastFromHost("game-start", evText, "ok");
    clearLaunchTimers();
    mabarNet.backupLaunchTimer = setTimeout(() => {
      if (mabarNet.role === "host" && mabarNet.room && mabarNet.room.launchNonce === launchNonce) broadcastFromHost("room-state", "");
    }, 650);
    syncMabarHubUI(); closeMabar();
    if (gameId) openGame(gameId, game); else jumpToCategory("mabar");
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
              const old = me.nick; me.nick = clean;
              const evText = `${old} ganti nama jadi ${clean}.`;
              pushMabarActivity(evText, "info"); broadcastFromHost("room-state", evText, "info"); syncMabarHubUI();
            }
          } else if (mabarNet.role === "guest" && mabarNet.hostConn?.open) {
            try { mabarNet.hostConn.send({ type: "update-nick", nick: clean }); } catch {}
          }
        }, 420);
      } else if (e.target.id === "mabarJoinCode") {
        const pos = e.target.selectionStart, clean = sanitizeRoomCode(e.target.value);
        if (e.target.value !== clean) { e.target.value = clean; try { e.target.setSelectionRange(pos, pos); } catch {} }
      }
    });
    panel.addEventListener("keydown", (e) => { if (e.target.id === "mabarJoinCode" && e.key === "Enter") { e.preventDefault(); joinOnlineRoom(e.target.value); } });
    panel.addEventListener("change", (e) => {
      if (e.target.id === "mabarGameSelect") {
        if (mabarNet.role !== "host" || !mabarNet.room) return;
        const nextGameId = e.target.value, game = findGameById(nextGameId);
        mabarNet.room.gameId = nextGameId; mabarNet.room.gameMeta = serializeGameMeta(game);
        const evText = `Host memilih game: ${game ? game.title : "Mabar"}.`;
        syncUrlRoom(mabarNet.room.code, nextGameId); setMabarNotice(evText, "info"); pushMabarActivity(evText, "info");
        broadcastFromHost("room-state", evText, "info"); syncMabarHubUI();
      }
    });
    panel.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      switch (btn.id) {
        case "btnMabarCreate": createOnlineRoom(0); break;
        case "btnMabarJoin": joinOnlineRoom(document.getElementById("mabarJoinCode")?.value || ""); break;
        case "btnMabarCopyCode": if (mabarNet.roomCode) copyMabarText(mabarNet.roomCode, `Kode room ${mabarNet.roomCode} tersalin!`); break;
        case "btnMabarCopyLink": if (mabarNet.roomCode) copyMabarText(buildRoomInviteUrl(mabarNet.roomCode, mabarNet.room?.gameId || ""), "Link invite room tersalin!"); break;
        case "btnMabarReady": {
          if (mabarNet.role !== "guest" || !mabarNet.room || !mabarNet.hostConn?.open) return;
          const me = mabarNet.room.members.find((m) => m.clientId === state.clientId);
          try { mabarNet.hostConn.send({ type: "toggle-ready", ready: !(me && me.ready) }); } catch {}
          break;
        }
        case "btnMabarJoinRunning": if (mabarNet.room?.gameId) handleRoomLaunch(mabarNet.room, true); break;
        case "btnMabarPlayGame": launchRoomGameFromHost(); break;
        case "btnMabarBackLobby": callRoomBackToLobby(); break;
        case "btnMabarLeave": destroyMabarSession(false, true); break;
        default: break;
      }
    });
  }

  function ensureMabarHubUi() {
    const modal = document.getElementById("mabarModal");
    if (!modal) return null;
    const host = getMabarModalCard(modal);
    if (host && host !== modal) host.classList.add("kdr-mabar-modal-card");
    hideLegacyRoomRow(host);
    const oldStyle = document.getElementById("kadraMabarFixStyle");
    if (oldStyle) oldStyle.remove();
    if (!document.getElementById("kadraMabarFixStyleV3")) {
      const style = document.createElement("style");
      style.id = "kadraMabarFixStyleV3";
      style.textContent = `
        #kdrFloatingToast{position:fixed;top:18px;left:50%;transform:translate(-50%,-18px);z-index:10080;padding:10px 16px;border-radius:999px;font-size:13px;font-weight:700;color:#f4f5f7;background:rgba(12,16,23,.94);border:1px solid rgba(255,255,255,.16);box-shadow:0 18px 46px rgba(0,0,0,.55);opacity:0;pointer-events:none;transition:opacity .22s ease,transform .22s ease;max-width:min(92vw,460px);text-align:center;}
        #kdrFloatingToast.is-visible{opacity:1;transform:translate(-50%,0);}
        #kdrFloatingToast.tone-ok{border-color:rgba(54,230,121,.45);color:#b8ffd2;}
        #kdrFloatingToast.tone-err{border-color:rgba(255,91,110,.5);color:#ffc5cc;}
        .kdr-ingame-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 12px;background:rgba(14,22,18,.94);border-bottom:1px solid rgba(200,255,46,.24);color:#e8ffad;font-size:12px;font-weight:700;}
        .kdr-ingame-left{display:inline-flex;align-items:center;gap:8px;}
        .kdr-ingame-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
        #mabarModal:not(.hidden){position:fixed!important;inset:0!important;display:flex!important;align-items:center!important;justify-content:center!important;padding:12px!important;z-index:10050!important;}
        #mabarModal .kdr-mabar-modal-card{width:min(720px,100%)!important;max-height:calc(100dvh - 24px)!important;overflow-y:auto!important;margin:0 auto!important;padding:18px!important;border-radius:20px!important;display:flex!important;flex-direction:column!important;gap:12px!important;background:rgba(11,15,22,.94)!important;border:1px solid rgba(255,255,255,.14)!important;box-shadow:0 28px 80px rgba(0,0,0,.72)!important;}
        #mabarModal .kdr-legacy-hidden{display:none!important;}
        #mabarModal #mabarHubPanel,#mabarModal #mabarHubPanel *{box-sizing:border-box;min-width:0;}
        #mabarModal #mabarHubPanel{display:flex!important;flex-direction:column!important;flex:0 0 auto!important;grid-column:1/-1!important;gap:12px;width:100%!important;padding:12px 0 4px;border-top:1px solid rgba(255,255,255,.12);color:#f4f5f7;}
        #mabarModal #mabarHubPanel .kdr-mabar-hidden,#mabarModal #mabarHubPanel .hidden{display:none!important;}
        #mabarModal #mabarHubPanel #mabarEntryView.kdr-mabar-active{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;width:100%!important;}
        #mabarModal #mabarHubPanel #mabarRoomView.kdr-mabar-active{display:flex!important;flex-direction:column!important;gap:12px;width:100%!important;}
        .kdr-mabar-statusbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);}
        .kdr-conn-wrap{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:700;}
        .kdr-conn-dot{width:9px;height:9px;border-radius:999px;background:#7b8496;flex:0 0 9px;}
        .kdr-conn-dot.online{background:#36e679;box-shadow:0 0 0 4px rgba(54,230,121,.18);}
        .kdr-conn-dot.connecting{background:#f5b935;box-shadow:0 0 0 4px rgba(245,185,53,.18);}
        .kdr-conn-dot.error{background:#ff5b6e;box-shadow:0 0 0 4px rgba(255,91,110,.18);}
        .kdr-role-pill{padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.05em;background:rgba(255,255,255,.09);color:#f4f5f7;}
        .kdr-role-pill.host{background:#c8ff2e;color:#0c0f14;}
        .kdr-role-pill.guest{background:rgba(54,230,121,.2);color:#6ff7a2;}
        .kdr-mabar-notice{padding:10px 12px;border-radius:12px;font-size:12.5px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);color:#f4f5f7;}
        .kdr-mabar-notice.ok{background:rgba(54,230,121,.11);border-color:rgba(54,230,121,.3);color:#baf9d1;}
        .kdr-mabar-notice.err{background:rgba(255,91,110,.12);border-color:rgba(255,91,110,.32);color:#ffd0d5;}
        .kdr-mabar-field{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:600;color:rgba(244,245,247,.85);width:100%;}
        .kdr-mabar-input,.kdr-mabar-select{width:100%;min-height:44px;padding:9px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(14,17,24,.95);color:#f4f5f7;font-size:14px;outline:none;}
        .kdr-mabar-card{display:flex;flex-direction:column;gap:10px;padding:13px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);}
        .kdr-mabar-card-title{font-size:13px;font-weight:800;color:#f4f5f7;}
        .kdr-code-banner{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,rgba(200,255,46,.1),rgba(54,230,121,.06));border:1px solid rgba(200,255,46,.34);}
        .kdr-code-label{font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;color:rgba(244,245,247,.72);}
        .kdr-code-value{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:22px;font-weight:900;letter-spacing:.08em;color:#c8ff2e;}
        .kdr-code-btns{display:flex;flex-wrap:wrap;gap:8px;}
        .kdr-game-preview{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.1);}
        .kdr-game-preview img{width:86px;height:54px;object-fit:cover;border-radius:10px;flex:0 0 86px;background:#0a0f18;}
        .kdr-game-preview-info{display:flex;flex-direction:column;gap:3px;flex:1 1 auto;}
        .kdr-game-preview-kicker{font-size:10px;font-weight:800;letter-spacing:.08em;color:#c8ff2e;text-transform:uppercase;}
        .kdr-game-preview-title{font-size:14.5px;font-weight:800;color:#f4f5f7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .kdr-game-preview-meta{font-size:11px;color:rgba(244,245,247,.65);}
        .kdr-members-box{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);}
        .kdr-members-head{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:800;}
        .kdr-member-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;max-height:220px;overflow-y:auto;}
        .kdr-player-card{display:flex;align-items:center;gap:10px;padding:10px;border-radius:13px;background:rgba(14,18,26,.9);border:1px solid rgba(255,255,255,.1);}
        .kdr-player-card.is-host{border-color:rgba(200,255,46,.45);}
        .kdr-player-card.is-ready:not(.is-host){border-color:rgba(54,230,121,.42);}
        .kdr-player-avatar-wrap{position:relative;flex:0 0 42px;width:42px;height:42px;}
        .kdr-player-avatar{width:42px;height:42px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:16px;color:#fff;}
        .kdr-player-online{position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:999px;background:#36e679;border:2px solid #0e121a;}
        .kdr-player-online.playing{background:#38bdf8;}
        .kdr-player-crown{position:absolute;top:-7px;left:-4px;font-size:13px;}
        .kdr-player-info{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0;}
        .kdr-player-name{font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .kdr-player-sub{font-size:11px;color:rgba(244,245,247,.62);}
        .kdr-member-badge{padding:4px 8px;border-radius:999px;font-size:10px;font-weight:800;flex:0 0 auto;}
        .kdr-member-badge.host{background:#c8ff2e;color:#0c0f14;}
        .kdr-member-badge.ready{background:rgba(54,230,121,.2);color:#74ffa9;}
        .kdr-member-badge.playing{background:rgba(56,189,248,.22);color:#7dd3fc;}
        .kdr-member-badge.wait{background:rgba(255,255,255,.09);color:rgba(244,245,247,.72);}
        .kdr-player-slot-empty{display:flex;align-items:center;gap:10px;padding:10px;border-radius:13px;border:1px dashed rgba(255,255,255,.16);color:rgba(244,245,247,.44);font-size:12px;}
        .kdr-slot-plus{width:42px;height:42px;border-radius:999px;border:1px dashed rgba(255,255,255,.2);display:inline-flex;align-items:center;justify-content:center;font-size:18px;flex:0 0 42px;}
        .kdr-activity-box{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:12px;background:rgba(0,0,0,.26);border:1px solid rgba(255,255,255,.07);}
        .kdr-activity-title{font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:rgba(244,245,247,.55);}
        .kdr-activity-list{display:flex;flex-direction:column;gap:4px;max-height:76px;overflow-y:auto;}
        .kdr-activity-row{font-size:11.5px;color:rgba(244,245,247,.82);display:flex;gap:8px;}
        .kdr-activity-row.ok{color:#b5ffcf;}
        .kdr-activity-time{color:rgba(244,245,247,.42);font-family:ui-monospace,Menlo,monospace;font-size:10.5px;}
        .kdr-mabar-actions{display:flex;flex-wrap:wrap;gap:8px;width:100%;}
        .kdr-mabar-actions .kdr-mabar-btn{flex:1 1 140px;}
        .kdr-mabar-btn{min-height:44px;padding:9px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f4f5f7;cursor:pointer;font-weight:700;font-size:13px;display:inline-flex;align-items:center;justify-content:center;gap:6px;}
        .kdr-mabar-btn.compact{min-height:36px;padding:6px 11px;font-size:12px;}
        .kdr-mabar-btn.primary{background:#c8ff2e;color:#0c0f14;border-color:transparent;font-weight:800;}
        .kdr-mabar-btn.ready-on{background:rgba(54,230,121,.22);border-color:rgba(54,230,121,.45);color:#82ffb0;}
        .kdr-mabar-btn.danger{background:rgba(255,91,110,.12);border-color:rgba(255,91,110,.34);color:#ff9aa6;}
        .kdr-mabar-hint{font-size:11px;line-height:1.45;color:rgba(244,245,247,.58);margin:0;}
        @media (max-width:640px){#mabarModal #mabarHubPanel #mabarEntryView.kdr-mabar-active,.kdr-member-grid{grid-template-columns:minmax(0,1fr);}.kdr-mabar-input,.kdr-mabar-select{font-size:16px;}}
      `;
      document.head.appendChild(style);
    }

    let panel = document.getElementById("mabarHubPanel");
    const isValidPanel = panel && modal.contains(panel) && panel.dataset.kdrHubVer === MABAR_HUB_VER && REQUIRED_MABAR_IDS.every((id) => Boolean(panel.querySelector(`#${id}`)));
    if (!isValidPanel) {
      REQUIRED_MABAR_IDS.forEach((id) => modal.querySelectorAll(`#${id}`).forEach((dup) => { if (!panel || !panel.contains(dup)) dup.remove(); }));
      if (panel) panel.remove();
      panel = document.createElement("div");
      panel.id = "mabarHubPanel";
      panel.dataset.kdrHubVer = MABAR_HUB_VER;
      panel.innerHTML = `
        <div class="kdr-mabar-statusbar"><div class="kdr-conn-wrap"><span id="mabarConnDot" class="kdr-conn-dot"></span><span id="mabarConnText">Belum terhubung</span></div><span id="mabarRoleBadge" class="kdr-role-pill">LOBI</span></div>
        <div id="mabarNotice" class="kdr-mabar-notice"></div>
        <label class="kdr-mabar-field"><span>Nickname Kamu</span><input id="mabarNick" class="kdr-mabar-input" type="text" maxlength="18" placeholder="Contoh: Raka" /></label>
        <div id="mabarEntryView" class="kdr-mabar-entry-grid kdr-mabar-active">
          <div class="kdr-mabar-card"><div class="kdr-mabar-card-title">Buat Room Baru</div><label class="kdr-mabar-field"><span>Pilih Game Awal</span><select id="mabarInitGameSelect" class="kdr-mabar-select"></select></label><button type="button" id="btnMabarCreate" class="kdr-mabar-btn primary">Buat Room Online</button></div>
          <div class="kdr-mabar-card"><div class="kdr-mabar-card-title">Gabung Room Teman</div><label class="kdr-mabar-field"><span>Kode Room</span><input id="mabarJoinCode" class="kdr-mabar-input" type="text" maxlength="14" placeholder="KDR-XXXX" /></label><button type="button" id="btnMabarJoin" class="kdr-mabar-btn">Gabung Room</button></div>
        </div>
        <div id="mabarRoomView" class="kdr-mabar-room-view kdr-mabar-hidden" hidden>
          <div class="kdr-code-banner"><div><div class="kdr-code-label">Kode Room Aktif</div><div id="mabarRoomCodeText" class="kdr-code-value">KDR-0000</div></div><div class="kdr-code-btns"><button type="button" id="btnMabarCopyCode" class="kdr-mabar-btn compact">Salin Kode</button><button type="button" id="btnMabarCopyLink" class="kdr-mabar-btn compact primary">Salin Link Invite</button></div></div>
          <div id="mabarGamePreview" class="kdr-game-preview"></div>
          <label class="kdr-mabar-field"><span id="mabarGameLabel">Pilih Game yang Dimainkan</span><select id="mabarGameSelect" class="kdr-mabar-select"></select></label>
          <div class="kdr-members-box"><div class="kdr-members-head"><span>Pemain di Room</span><span id="mabarMemberCount">0 / ${MAX_MABAR_PLAYERS} Pemain</span></div><div id="mabarMemberList" class="kdr-member-grid"></div></div>
          <div class="kdr-activity-box"><div class="kdr-activity-title">Aktivitas Room</div><div id="mabarActivityList" class="kdr-activity-list"></div></div>
          <div class="kdr-mabar-actions">
            <button type="button" id="btnMabarReady" class="kdr-mabar-btn kdr-mabar-hidden">Siap Main</button>
            <button type="button" id="btnMabarJoinRunning" class="kdr-mabar-btn primary kdr-mabar-hidden">▶ Ikut Masuk Game</button>
            <button type="button" id="btnMabarPlayGame" class="kdr-mabar-btn primary">▶ Mulai Game Bersama</button>
            <button type="button" id="btnMabarBackLobby" class="kdr-mabar-btn kdr-mabar-hidden">↺ Panggil ke Lobi</button>
            <button type="button" id="btnMabarLeave" class="kdr-mabar-btn danger">Tutup Room</button>
          </div>
        </div>
        <p class="kdr-mabar-hint">Sinkronisasi room lintas HP/laptop aktif lewat WebRTC (PeerJS) · <b>v${CACHE_VER}</b>. Saat Host menekan <b>Mulai Game Bersama</b>, semua anggota otomatis ikut membuka game yang sama.</p>
      `;
    }
    const footerRow = document.getElementById("btnFilterMabar")?.parentElement || document.getElementById("btnCloseMabar")?.parentElement;
    if (footerRow && footerRow.parentElement === host && footerRow !== host) {
      if (panel.parentElement !== host || panel.nextElementSibling !== footerRow) host.insertBefore(panel, footerRow);
    } else if (panel.parentElement !== host) host.appendChild(panel);
    bindMabarPanelEvents(panel);
    return panel;
  }

  function populateMabarGameSelects(forcedGameId = "", panel = null) {
    const games = getMabarGames();
    const sig = games.map((g) => `${g.id}\u0000${g.title}`).join("\u0001");
    const html = games.map((g) => `<option value="${escapeAttr(g.id)}">${escapeHtml(g.title)}</option>`).join("");
    ["mabarInitGameSelect", "mabarGameSelect"].forEach((id) => {
      const sel = (panel && panel.querySelector(`#${id}`)) || document.getElementById(id);
      if (!sel) return;
      if (sel.dataset.optionsSig !== sig && document.activeElement !== sel) { sel.innerHTML = html; sel.dataset.optionsSig = sig; }
      const target = id === "mabarGameSelect" ? forcedGameId || mabarNet.room?.gameId || sel.value : sel.value || forcedGameId;
      const desired = target && games.some((g) => g.id === target) ? target : games[0]?.id || "";
      if (desired && sel.value !== desired && document.activeElement !== sel) sel.value = desired;
    });
  }

  function renderMabarGamePreview(room, panel = null) {
    const box = (panel && panel.querySelector("#mabarGamePreview")) || document.getElementById("mabarGamePreview");
    if (!box || !room) return;
    const game = resolveRoomGame(room);
    if (!game) { box.innerHTML = `<div class="kdr-game-preview-info"><div class="kdr-game-preview-title">Pilih game multiplayer dari dropdown di bawah.</div></div>`; return; }
    const thumb = getOverlayThumb(game);
    box.innerHTML = `<img src="${escapeAttr(thumb)}" alt="${escapeAttr(game.title)}" referrerpolicy="no-referrer" /><div class="kdr-game-preview-info"><div class="kdr-game-preview-kicker">${escapeHtml(room.status === "playing" ? "SEDANG DIMAINKAN" : "GAME SIAP DIMULAI")}</div><div class="kdr-game-preview-title">${escapeHtml(game.title)}</div><div class="kdr-game-preview-meta">${escapeHtml(game.meta || "MULTIPLAYER · WEB")}</div></div>`;
  }

  function syncMabarHubUI() {
    const panel = ensureMabarHubUi();
    if (!panel) return;
    const nickInp = panel.querySelector("#mabarNick");
    if (nickInp && !nickInp.value && document.activeElement !== nickInp) { const s = getSavedNick(); if (s) nickInp.value = s; }
    const inRoom = Boolean(mabarNet.status === "online" && mabarNet.room);
    const isHost = inRoom && mabarNet.role === "host";
    const isConnecting = mabarNet.status === "connecting";
    const dot = panel.querySelector("#mabarConnDot");
    if (dot) dot.className = `kdr-conn-dot ${mabarNet.status === "online" ? "online" : isConnecting ? "connecting" : mabarNet.status === "error" ? "error" : ""}`;
    const connText = panel.querySelector("#mabarConnText");
    if (connText) connText.textContent = mabarNet.status === "online" ? (isHost ? "Room Online · Host Aktif" : "Terhubung ke Room Host") : isConnecting ? "Menyambungkan..." : mabarNet.status === "error" ? "Koneksi Gagal" : "Belum di Room";
    const roleBadge = panel.querySelector("#mabarRoleBadge");
    if (roleBadge) { roleBadge.className = `kdr-role-pill ${isHost ? "host" : inRoom ? "guest" : ""}`; roleBadge.textContent = isHost ? "HOST" : inRoom ? "ANGGOTA" : "LOBI"; }
    const noticeEl = panel.querySelector("#mabarNotice");
    if (noticeEl) { noticeEl.className = `kdr-mabar-notice ${mabarNet.noticeTone === "ok" ? "ok" : mabarNet.noticeTone === "err" ? "err" : ""}`; noticeEl.textContent = mabarNet.notice || "Buat room baru atau gabung dengan kode teman."; }
    const btnCreate = panel.querySelector("#btnMabarCreate");
    if (btnCreate) { btnCreate.disabled = isConnecting; btnCreate.textContent = isConnecting && mabarNet.role === "host" ? "Membuat..." : "Buat Room Online"; }
    const btnJoin = panel.querySelector("#btnMabarJoin");
    if (btnJoin) { btnJoin.disabled = isConnecting; btnJoin.textContent = isConnecting && mabarNet.role === "guest" ? "Menyambungkan..." : "Gabung Room"; }
    setElVisible(panel.querySelector("#mabarEntryView"), !inRoom, "grid");
    setElVisible(panel.querySelector("#mabarRoomView"), inRoom, "flex");
    populateMabarGameSelects(mabarNet.room?.gameId || "", panel);
    syncInGameRoomBar();
    if (!inRoom) return;
    const room = mabarNet.room;
    const codeText = panel.querySelector("#mabarRoomCodeText");
    if (codeText) codeText.textContent = room.code;
    const gameLabel = panel.querySelector("#mabarGameLabel");
    if (gameLabel) gameLabel.textContent = isHost ? "Ganti Game Room (Host)" : "Game Pilihan Host";
    const gameSel = panel.querySelector("#mabarGameSelect");
    if (gameSel) gameSel.disabled = !isHost;
    renderMabarGamePreview(room, panel);
    const members = Array.isArray(room.members) && room.members.length ? room.members : [{ clientId: state.clientId, nick: getCurrentNick(isHost ? "Host" : "Player"), isHost, ready: isHost, inGame: Boolean(state.activeGame), joinedAt: Date.now() }];
    const countEl = panel.querySelector("#mabarMemberCount");
    if (countEl) countEl.textContent = `${members.length} / ${MAX_MABAR_PLAYERS} Pemain · ${members.filter((m) => m.isHost || m.ready).length} Siap`;
    const listEl = panel.querySelector("#mabarMemberList");
    if (listEl) {
      const cards = members.map((m) => {
        const sc = m.inGame ? "playing" : m.isHost ? "host" : m.ready ? "ready" : "wait";
        const bl = m.inGame ? "MAIN" : m.isHost ? "HOST" : m.ready ? "SIAP" : "TUNGGU";
        return `<div class="kdr-player-card ${m.isHost ? "is-host" : ""} ${m.ready ? "is-ready" : ""}"><div class="kdr-player-avatar-wrap">${m.isHost ? `<span class="kdr-player-crown">👑</span>` : ""}<div class="kdr-player-avatar" style="background:${escapeAttr(getAvatarColor(m.clientId || m.nick))}">${escapeHtml(getAvatarInitial(m.nick))}</div><span class="kdr-player-online${m.inGame ? " playing" : ""}"></span></div><div class="kdr-player-info"><div class="kdr-player-name">${escapeHtml(m.nick)}${m.clientId === state.clientId ? " (Kamu)" : ""}</div><div class="kdr-player-sub">${escapeHtml(m.inGame ? "Di dalam game" : m.isHost ? "Pembuat room" : m.ready ? "Siap mulai" : "Menunggu mulai")}</div></div><span class="kdr-member-badge ${sc}">${bl}</span></div>`;
      }).join("");
      const emptyCount = members.length < 4 ? 4 - members.length : members.length < MAX_MABAR_PLAYERS ? 1 : 0;
      listEl.innerHTML = cards + Array.from({ length: emptyCount }).map(() => `<div class="kdr-player-slot-empty"><span class="kdr-slot-plus">+</span><span>Menunggu pemain...</span></div>`).join("");
    }
    const actEl = panel.querySelector("#mabarActivityList");
    if (actEl) {
      actEl.innerHTML = (mabarNet.activity.length ? mabarNet.activity : [{ text: "Room aktif. Bagikan kode ke temanmu.", tone: "info", ts: Date.now() }])
        .map((ev) => `<div class="kdr-activity-row ${escapeAttr(ev.tone || "info")}"><span class="kdr-activity-time">${escapeHtml(formatTimeShort(ev.ts))}</span><span>${escapeHtml(ev.text)}</span></div>`).join("");
    }
    const me = members.find((m) => m.clientId === state.clientId);
    const btnReady = panel.querySelector("#btnMabarReady");
    setElVisible(btnReady, !isHost, "inline-flex");
    if (btnReady) { btnReady.classList.toggle("ready-on", Boolean(me?.ready)); btnReady.textContent = me?.ready ? "✓ Siap (Batal)" : "Siap Main"; }
    setElVisible(panel.querySelector("#btnMabarJoinRunning"), !isHost && room.status === "playing" && Boolean(room.gameId), "inline-flex");
    const btnPlay = panel.querySelector("#btnMabarPlayGame");
    setElVisible(btnPlay, isHost, "inline-flex");
    if (btnPlay) btnPlay.textContent = room.status === "playing" ? "▶ Mulai Ulang Semua" : "▶ Mulai Game Bersama";
    setElVisible(panel.querySelector("#btnMabarBackLobby"), isHost && room.status === "playing", "inline-flex");
    const btnLeave = panel.querySelector("#btnMabarLeave");
    if (btnLeave) { setElVisible(btnLeave, true, "inline-flex"); btnLeave.textContent = isHost ? "Tutup Room" : "Keluar Room"; }
  }

  let mabarInitDone = false;
  function initMabarLobbyHub() {
    ensureMabarHubUi(); populateMabarGameSelects();
    if (!mabarInitDone) {
      mabarInitDone = true;
      window.addEventListener("beforeunload", () => {
        if (mabarNet.role === "host") { for (const c of mabarNet.connections.values()) { try { if (c.open) c.send({ type: "room-closed" }); } catch {} } }
        else if (mabarNet.role === "guest" && mabarNet.hostConn?.open) { try { mabarNet.hostConn.send({ type: "leave", clientId: state.clientId }); } catch {} }
      });
      try {
        const paramRoom = sanitizeRoomCode(new URLSearchParams(window.location.search).get("room")).replace(/^-+|-+$/g, "");
        if (paramRoom) {
          const joinInp = document.getElementById("mabarJoinCode");
          if (joinInp) joinInp.value = paramRoom;
          setMabarNotice(`Kode room ${paramRoom} terdeteksi. Isi nickname lalu klik Gabung Room.`, "ok");
          setTimeout(() => openMabar(paramRoom), 300);
        }
      } catch {}
    }
    syncMabarHubUI();
  }

  /* =========================================================
     CATALOG, SPOTLIGHT & ANIMATIONS
     ========================================================= */

  function getLocalDayKey(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  function getDailySpotlightIndex(len) {
    if (!len) return 0;
    const dayKey = getLocalDayKey();
    let hash = 0; for (let i = 0; i < dayKey.length; i++) hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
    let idx = hash % len;
    try { const prev = readJson(STORAGE_DAILY_SPOT, null); if (prev && prev.dayKey !== dayKey && prev.idx === idx && len > 1) idx = (idx + 1) % len; saveJson(STORAGE_DAILY_SPOT, { dayKey, idx }); } catch {}
    return idx;
  }
  function getSpotlightPool() {
    const originals = state.allGames.filter((g) => g.isOriginal);
    const curatedWithThumb = state.allGames.filter((g) => !g.isOriginal && isRemoteHttpUrl(g.thumb));
    const pool = [...originals, ...curatedWithThumb.slice(0, 8)];
    return pool.length ? pool : ORIGINALS;
  }
  function readJson(k, f) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch { return f; } }
  function saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  function normUrlKey(r) { return String(r || "").trim().replace(/\/+$/, "").toLowerCase(); }
  function isRemoteHttpUrl(r) { return /^https?:\/\//i.test(String(r || "").trim()); }
  function safeUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      const u = new URL(trimmed, window.location.href);
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
      if (u.protocol === "file:" && (trimmed.startsWith("./") || trimmed.startsWith("../") || !trimmed.includes(":"))) return trimmed;
      return "";
    } catch { return ""; }
  }
  function makeMonogram(t) { const w = String(t || "KG").replace(/[^a-zA-Z0-9\s]/g, "").trim().split(/\s+/).filter(Boolean); return !w.length ? "KG" : w.length === 1 ? w[0].slice(0, 2).toUpperCase() : (w[0][0] + w[1][0]).toUpperCase(); }
  function makeFallbackSvg(title, meta, variant = "card") {
    const safeTitle = String(title || "GAME").replace(/[<>&"']/g, "").slice(0, 18).toUpperCase();
    const safeMeta = String(meta || "ARCADE").replace(/[<>&"']/g, "").slice(0, 22).toUpperCase();
    let hash = 0; for (let i = 0; i < safeTitle.length; i++) hash = (hash * 31 + safeTitle.charCodeAt(i)) | 0;
    const h1 = Math.abs(hash) % 360, h2 = (h1 + 58) % 360;
    if (variant === "overlay") {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="hsl(${h1},48%,18%)"/><stop offset="100%" stop-color="#06090e"/></linearGradient></defs><rect width="640" height="400" fill="url(#bg)"/><circle cx="500" cy="110" r="120" fill="hsl(${h2},85%,52%)" opacity="0.24"/><rect x="274" y="82" width="92" height="92" rx="26" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)"/><text x="320" y="142" text-anchor="middle" fill="#f4f5f7" font-family="sans-serif" font-size="38" font-weight="900">${makeMonogram(title)}</text></svg>`;
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="hsl(${h1},50%,18%)"/><stop offset="100%" stop-color="hsl(${h2},58%,9%)"/></linearGradient></defs><rect width="400" height="250" fill="url(#g)"/><text x="200" y="122" text-anchor="middle" fill="#f4f5f7" font-family="sans-serif" font-size="25" font-weight="800">${safeTitle}</text><text x="200" y="152" text-anchor="middle" fill="#c8ff2e" font-family="monospace" font-size="11" font-weight="700">${safeMeta}</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }
  function getOverlayThumb(item) { return !item ? makeFallbackSvg("KADRA", "ARCADE", "overlay") : isRemoteHttpUrl(item.thumb) ? item.thumb : makeFallbackSvg(item.title, item.meta, "overlay"); }
  function resolveCuratedThumb(title, url, curatedMap, id = "") {
    if (!curatedMap) return "";
    const entry = (curatedMap.byTitle || {})[String(title || "").trim().toLowerCase()] || (curatedMap.byUrl || {})[normUrlKey(url)] || curatedMap[String(id || "").trim().toLowerCase()] || null;
    if (!entry) return "";
    const c = typeof entry === "string" ? entry : entry.thumb;
    return isRemoteHttpUrl(c) ? c.trim() : "";
  }
  function normThumb(raw, title, meta) {
    const t = String(raw || "").trim();
    if (!t || t.startsWith("./data/thumbs/") || t.startsWith("data/thumbs/")) return makeFallbackSvg(title, meta, "card");
    return (isRemoteHttpUrl(t) || t.startsWith("data:image/")) ? t : makeFallbackSvg(title, meta, "card");
  }
  function escapeHtml(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function escapeAttr(s) { return escapeHtml(s).replace(/"/g, "&quot;"); }

  function normalizeGame(raw, idx, curatedMap = null) {
    const title = decodeEntitiesFallback(String(raw.title || raw.name || `Game ${idx + 1}`).trim());
    const url = raw.url || raw.embedUrl || raw.gameUrl || raw.link || raw.src || "";
    const cat = decodeEntitiesFallback(String(raw.category || raw.genre || (Array.isArray(raw.genres) ? raw.genres[0] : "") || "Arcade").trim());
    const genres = [].concat(raw.genres || []).concat(raw.tags || []).concat(cat).map((x) => decodeEntitiesFallback(String(x)).toLowerCase().trim()).filter(Boolean);
    const meta = decodeEntitiesFallback(String(raw.meta || `${cat} · WEB`)).toUpperCase();
    const desc = decodeEntitiesFallback(String(raw.desc || raw.description || ""));
    const id = String(raw.id || `g-${idx}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
    const curatedThumb = resolveCuratedThumb(title, url, curatedMap, id);
    const rawThumb = curatedThumb || raw.thumb || raw.thumbnail || raw.image || raw.cover || "";
    return {
      id, title, url, thumb: normThumb(rawThumb, title, meta), hasCuratedThumb: Boolean(curatedThumb),
      category: cat, genres, tags: genres, meta,
      badge: raw.badge || (title.toLowerCase() === "miniblox" ? "VIRAL MABAR" : ""),
      badgeClass: raw.badgeClass || (title.toLowerCase() === "miniblox" ? "viral" : ""),
      featured: Boolean(raw.featured),
      isOriginal: Boolean(raw.isOriginal || id.startsWith("kadra-")),
      desc: desc || `${meta} · Klik untuk main langsung di KADRA. Arcade`,
      controlsHint: raw.controlsHint ? decodeEntitiesFallback(String(raw.controlsHint)) : "",
      popularity: Number(raw.popularity || raw.plays || raw.score || 0),
      searchBlob: `${title} ${cat} ${genres.join(" ")} ${desc}`.toLowerCase()
    };
  }

  function buildMergedCatalog(loaded = [], curatedMap = null) {
    const byTitle = new Map(), order = [];
    const upsertItem = (item, forceOriginal = false) => {
      if (!item || typeof item !== "object") return;
      const g = normalizeGame({ ...item, isOriginal: forceOriginal || item.isOriginal }, order.length, curatedMap);
      const k = g.title.toLowerCase();
      const prev = byTitle.get(k);
      if (!prev) { byTitle.set(k, g); order.push(k); return; }
      if (g.hasCuratedThumb) { prev.thumb = g.thumb; prev.hasCuratedThumb = true; }
      else if (!prev.hasCuratedThumb && !isRemoteHttpUrl(prev.thumb) && isRemoteHttpUrl(g.thumb)) prev.thumb = g.thumb;
      if (g.url && !prev.url) prev.url = g.url;
      if (g.desc && !prev.desc) prev.desc = g.desc;
      if (g.controlsHint && !prev.controlsHint) prev.controlsHint = g.controlsHint;
      if (g.popularity > prev.popularity) prev.popularity = g.popularity;
    };
    ORIGINALS.forEach((o) => upsertItem(o, true));
    CURATED_GAMES.forEach((c) => upsertItem(c, false));
    if (Array.isArray(loaded)) loaded.forEach((item) => upsertItem(item, false));
    return order.map((k) => byTitle.get(k));
  }

  function safeRenderAll(animateCards = false) {
    try { updateGlobalCounts(); } catch (e) { console.error("updateGlobalCounts:", e); }
    try { renderFooterCats(); } catch (e) { console.error("renderFooterCats:", e); }
    try { renderSpotlight(state.spotlightIdx, false); } catch (e) { console.error("renderSpotlight:", e); }
    try { syncMabarHubUI(); } catch (e) { console.error("syncMabarHubUI:", e); }
    try { applyFilter(true, animateCards); } catch (e) { console.error("applyFilter:", e); }
  }

  async function loadCatalog() {
    let loaded = [], curatedMap = null;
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
    state.allGames = buildMergedCatalog(loaded, curatedMap);
    state.catCounts = computeCategoryCounts();
    state.catalogLoaded = true;
    state.spotlightIdx = getDailySpotlightIndex(getSpotlightPool().length);
    safeRenderAll(false);
    if (state.pendingLaunchRoom) {
      const pending = state.pendingLaunchRoom;
      state.pendingLaunchRoom = null;
      handleRoomLaunch(pending, true);
    }
  }

  function isLiteMode() { return document.body.classList.contains("lite") || state.reduceMotion; }
  function destroyLenis() {
    if (lenisTickerFn && window.gsap?.ticker) { try { window.gsap.ticker.remove(lenisTickerFn); } catch {} }
    lenisTickerFn = null;
    if (lenisRafId !== null) { cancelAnimationFrame(lenisRafId); lenisRafId = null; }
    if (state.lenis) { try { state.lenis.destroy(); } catch {} state.lenis = null; }
  }

  let scrollBound = false, heroRevealed = false, marqueeHoverBound = false;
  function initScrollAndAnimations() {
    ensureUiUpgradeStyle(); ensureUpgradedBackground(); tagResponsiveWrappers();
    const hasGsap = Boolean(window.gsap), hasST = Boolean(window.ScrollTrigger), hasLenis = Boolean(window.Lenis);
    if (hasGsap && hasST) window.gsap.registerPlugin(window.ScrollTrigger);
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
        if (hasGsap && hasST) {
          lenis.on("scroll", window.ScrollTrigger.update);
          lenisTickerFn = (time) => lenis.raf(time * 1000);
          window.gsap.ticker.add(lenisTickerFn); window.gsap.ticker.lagSmoothing(0);
        } else {
          const raf = (t) => { if (state.lenis !== lenis) return; lenis.raf(t); lenisRafId = requestAnimationFrame(raf); };
          lenisRafId = requestAnimationFrame(raf);
        }
      } catch {}
    }
    if (hasGsap && !isLiteMode() && !heroRevealed) {
      heroRevealed = true;
      window.gsap.from(".reveal-hero", { y: 26, opacity: 0, duration: 0.82, stagger: 0.09, ease: "power3.out", clearProps: "transform,opacity" });
    }
    setupMarqueeLoop(); setupSpotlightTilt(); setupCategoryDragScroll();
  }

  function setupMarqueeLoop() {
    const gA = document.getElementById("marqueeGroupA"), gB = document.getElementById("marqueeGroupB");
    if (!gA || !gB) return;
    const html = MARQUEE_ITEMS.map((i) => `<button type="button" class="marquee-item" data-marquee-cat="${escapeAttr(i.slug)}"><span>${escapeHtml(i.label)}</span><span class="marquee-sep" aria-hidden="true">✦</span></button>`).join("");
    gA.innerHTML = html; gB.innerHTML = html;
    const track = document.getElementById("marqueeTrack");
    if (window.gsap && !isLiteMode() && track) {
      if (state.marqueeTween) state.marqueeTween.kill();
      state.marqueeTween = window.gsap.to(track, { xPercent: -50, duration: 28, ease: "none", repeat: -1 });
      if (!marqueeHoverBound) {
        marqueeHoverBound = true;
        const band = document.querySelector(".marquee-band");
        if (band) {
          band.addEventListener("mouseenter", () => state.marqueeTween && window.gsap.to(state.marqueeTween, { timeScale: 0.25, duration: 0.35 }));
          band.addEventListener("mouseleave", () => state.marqueeTween && window.gsap.to(state.marqueeTween, { timeScale: 1, duration: 0.45 }));
        }
      }
    }
  }

  function setupSpotlightTilt() {
    const card = document.getElementById("spotlightCard");
    if (!card || card.dataset.tiltBound) return;
    card.dataset.tiltBound = "1";
    card.addEventListener("click", () => {
      const list = getSpotlightPool();
      const target = list[state.spotlightIdx % list.length];
      if (target) openGame(target.id);
    });
  }

  function renderSpotlight(idx, animate = true) {
    const list = getSpotlightPool();
    state.spotlightIdx = (idx + list.length) % list.length;
    const item = list[state.spotlightIdx];
    const img = document.getElementById("spotImg");
    if (img) {
      img.referrerPolicy = "no-referrer";
      img.onerror = () => { img.onerror = null; img.src = makeFallbackSvg(item.title, item.meta, "overlay"); };
      img.src = getOverlayThumb(item); img.alt = item.title;
    }
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setText("spotIndex", `${String(state.spotlightIdx + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}`);
    setText("spotMeta", item.meta); setText("spotTitle", item.title); setText("spotDesc", item.desc);
    setText("spotBadge", item.badge || (item.isOriginal ? "HD ULTRA" : "HARIAN"));
    const dots = document.getElementById("spotDots");
    if (dots) dots.innerHTML = list.map((o, i) => `<button type="button" class="spot-dot${i === state.spotlightIdx ? " active" : ""}" data-spot-idx="${i}" aria-label="Pilih ${escapeAttr(o.title)}"></button>`).join("");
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
    b.textContent = String(n); b.classList.toggle("hidden", n === 0);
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
    CATEGORIES.forEach((c) => { if (c.slug !== "all") counts[c.slug] = state.allGames.filter((g) => matchesCategory(g, c.slug)).length; });
    return counts;
  }

  function applyFilter(resetPage = true, animateCards = true) {
    if (resetPage) { state.visibleCount = PAGE_SIZE; lastAnimatedCount = 0; }
    let pool = state.allGames;
    if (state.viewMode === "favorites") pool = pool.filter((g) => state.favorites.has(g.id));
    else if (state.viewMode === "history") {
      const hm = new Map(state.history.map((id, i) => [id, i]));
      pool = pool.filter((g) => hm.has(g.id)).sort((a, b) => hm.get(a.id) - hm.get(b.id));
    }
    if (state.category !== "all" && state.viewMode === "catalog") pool = pool.filter((g) => matchesCategory(g, state.category));
    const q = state.query.trim().toLowerCase();
    if (q) { const terms = q.split(/\s+/).filter(Boolean); pool = pool.filter((g) => terms.every((t) => g.searchBlob.includes(t))); }
    const sorted = [...pool];
    if (state.sort === "az") sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (state.sort === "za") sorted.sort((a, b) => b.title.localeCompare(a.title));
    else if (state.sort === "ultra") sorted.sort((a, b) => Number(b.isOriginal) - Number(a.isOriginal) || a.title.localeCompare(b.title));
    else if (state.viewMode !== "history") sorted.sort((a, b) => Number(b.isOriginal) - Number(a.isOriginal) || b.popularity - a.popularity);
    state.filtered = sorted;
    renderHeader(); renderCategories(); renderFeatured(); renderGrid(animateCards);
  }

  function renderHeader() {
    const eyebrowEl = document.getElementById("catalogEyebrow"), titleEl = document.getElementById("sectionTitle");
    const subEl = document.getElementById("sectionSubtitle"), countEl = document.getElementById("gameCount"), heroEl = document.getElementById("heroSection");
    if (heroEl) heroEl.classList.toggle("hidden", !(state.viewMode === "catalog" && state.category === "all" && !state.query));
    if (state.viewMode === "favorites") {
      if (eyebrowEl) eyebrowEl.textContent = "KOLEKSI PRIBADI"; if (titleEl) titleEl.textContent = "Favorit Saya";
      if (subEl) subEl.textContent = "Daftar game yang kamu simpan di browser ini.";
    } else if (state.viewMode === "history") {
      if (eyebrowEl) eyebrowEl.textContent = "TERAKHIR DIMAINKAN"; if (titleEl) titleEl.textContent = "Riwayat Main";
      if (subEl) subEl.textContent = "Game yang baru-baru ini kamu buka.";
    } else {
      const cat = CATEGORIES.find((c) => c.slug === state.category) || CATEGORIES[0];
      if (eyebrowEl) eyebrowEl.textContent = state.query ? "PENCARIAN KATALOG" : "03 / KATALOG LENGKAP";
      if (titleEl) titleEl.textContent = state.query ? `Hasil: "${state.query}"` : cat.label;
      if (subEl) subEl.textContent = cat.sub;
    }
    if (countEl) countEl.textContent = `${state.filtered.length.toLocaleString("id-ID")} judul`;
    document.getElementById("btnFavorites")?.classList.toggle("active", state.viewMode === "favorites");
    document.getElementById("btnHistory")?.classList.toggle("active", state.viewMode === "history");
    updateFavBadge();
  }

  function renderCategories() {
    const bar = document.getElementById("categoryBar");
    if (!bar) return;
    const prev = bar.scrollLeft, counts = state.catCounts || computeCategoryCounts();
    bar.innerHTML = CATEGORIES.map((c) => {
      const active = state.viewMode === "catalog" && state.category === c.slug;
      const n = counts[c.slug] || 0;
      return `<button type="button" class="cat-chip${active ? " active" : ""}" data-cat="${escapeAttr(c.slug)}"><span>${escapeHtml(c.label)}</span><span class="cat-n">${n > 999 ? (n / 1000).toFixed(1) + "k" : n}</span></button>`;
    }).join("");
    bar.scrollLeft = prev; setupCategoryDragScroll();
  }

  function renderFooterCats() {
    const wrap = document.getElementById("footerCats");
    if (!wrap) return;
    wrap.innerHTML = ["hd-ultra", "open-world", "mabar", "voxel", "racing", "shooting", "arcade", "girls"]
      .map((slug) => { const c = CATEGORIES.find((x) => x.slug === slug); return c ? `<button type="button" class="f-chip" data-footer-cat="${escapeAttr(c.slug)}">${escapeHtml(c.label)}</button>` : ""; }).join("");
  }

  function renderFeatured() {
    const section = document.getElementById("featuredSection"), strip = document.getElementById("featuredStrip");
    const show = state.viewMode === "catalog" && state.category === "all" && !state.query;
    if (section) section.classList.toggle("hidden", !show);
    if (!show || !strip) return;
    const feats = state.allGames.filter((g) => g.isOriginal);
    strip.innerHTML = feats.map((g, idx) => `<article class="feat-card" data-open-id="${escapeAttr(g.id)}"><div class="feat-top-row"><span class="feat-tag ${g.badgeClass === "openworld" ? "openworld" : ""}">${escapeHtml(g.badge || "HD ULTRA")}</span><span class="feat-num">${String(idx + 1).padStart(2, "0")}</span></div><img src="${escapeAttr(getOverlayThumb(g))}" alt="${escapeAttr(g.title)}" loading="eager" referrerpolicy="no-referrer" data-fallback-title="${escapeAttr(g.title)}" data-fallback-meta="${escapeAttr(g.meta)}" data-fallback-variant="overlay" /><div class="feat-grad"><h3>${escapeHtml(g.title)}</h3><p>${escapeHtml(g.desc)}</p></div></article>`).join("");
    bindImgFallbacks(strip);
  }

  function renderGrid(animate = true) {
    const grid = document.getElementById("gameGrid"), empty = document.getElementById("emptyState");
    const moreBtn = document.getElementById("btnLoadMore"), progMeta = document.getElementById("progressMeta");
    const progWrap = document.getElementById("progressBarWrap"), progFill = document.getElementById("progressBarFill");
    const slice = state.filtered.slice(0, state.visibleCount), total = state.filtered.length;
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
    grid.innerHTML = slice.map((g) => {
      const isFav = state.favorites.has(g.id);
      return `<article class="card" data-open-id="${escapeAttr(g.id)}"><div class="thumb-wrap">${g.badge ? `<span class="badge ${escapeAttr(g.badgeClass)}">${escapeHtml(g.badge)}</span>` : ""}<button type="button" class="fav-btn${isFav ? " saved" : ""}" data-fav-id="${escapeAttr(g.id)}" aria-label="Simpan favorit" aria-pressed="${isFav ? "true" : "false"}">${isFav ? "♥" : "♡"}</button><img src="${escapeAttr(g.thumb)}" alt="${escapeAttr(g.title)}" loading="lazy" referrerpolicy="no-referrer" data-fallback-title="${escapeAttr(g.title)}" data-fallback-meta="${escapeAttr(g.meta)}" data-fallback-variant="card" /><div class="play-hover"><span>▶ MAIN</span></div></div><div class="card-body"><div class="card-meta">${escapeHtml(g.meta)}</div><div class="card-title">${escapeHtml(g.title)}</div></div></article>`;
    }).join("");
    bindImgFallbacks(grid);
    if (animate && window.gsap && !isLiteMode()) {
      const cards = Array.from(grid.querySelectorAll(".card")).slice(lastAnimatedCount, slice.length);
      if (cards.length) window.gsap.fromTo(cards, { y: 18, opacity: 0.15 }, { y: 0, opacity: 1, duration: 0.42, stagger: { amount: Math.min(0.45, cards.length * 0.018), from: "start" }, ease: "power2.out", clearProps: "transform,opacity" });
      lastAnimatedCount = slice.length;
    }
    if (window.ScrollTrigger) { try { window.ScrollTrigger.refresh(); } catch {} }
  }

  function bindImgFallbacks(container) {
    container.querySelectorAll("img").forEach((img) => {
      img.addEventListener("error", () => {
        if (img.dataset.fellBack) return;
        img.dataset.fellBack = "1";
        img.src = makeFallbackSvg(img.dataset.fallbackTitle, img.dataset.fallbackMeta, img.dataset.fallbackVariant || "card");
      }, { once: true });
    });
  }

  function syncBodyScrollLock() {
    const pm = document.getElementById("playModal"), mm = document.getElementById("mabarModal");
    const open = (pm && !pm.classList.contains("hidden")) || (mm && !mm.classList.contains("hidden"));
    if (open) { if (state.lenis) try { state.lenis.stop(); } catch {} document.body.style.overflow = "hidden"; }
    else { if (state.lenis) try { state.lenis.start(); } catch {} document.body.style.overflow = ""; }
  }

  function openGame(id, fallbackGame = null) {
    const g = findGameById(id) || fallbackGame;
    if (!g) return;
    const playUrl = safeUrl(g.url);
    if (!playUrl) return;
    state.activeGame = g;
    if (findGameById(g.id)) { state.history = [g.id, ...state.history.filter((x) => x !== g.id)].slice(0, 40); saveJson(STORAGE_HIST, state.history); }
    const titleEl = document.getElementById("modalTitle"), metaEl = document.getElementById("modalMeta");
    const tabBtn = document.getElementById("btnModalTab"), favBtn = document.getElementById("btnModalFav");
    if (titleEl) titleEl.textContent = g.title;
    if (metaEl) metaEl.textContent = g.meta;
    if (tabBtn) { tabBtn.href = playUrl; tabBtn.rel = "noopener noreferrer"; }
    if (favBtn) favBtn.textContent = state.favorites.has(g.id) ? "♥ Tersimpan" : "♡ Favorit";
    mountGameIframe(document.getElementById("frameBox"), buildGameFrameUrl(g), !g.isOriginal);
    updateExtCtrlBar(); syncInGameRoomBar();
    document.getElementById("playModal")?.classList.remove("hidden");
    syncBodyScrollLock(); reportLocalInGameState(true);
  }

  function closeModal(skipStateSync = false) {
    document.getElementById("frameBox")?.replaceChildren();
    const modal = document.getElementById("playModal");
    if (modal) { modal.classList.add("hidden"); modal.classList.remove("is-theater"); }
    document.getElementById("btnModalTheater")?.classList.remove("active");
    state.activeGame = null; syncInGameRoomBar(); syncBodyScrollLock();
    if (!skipStateSync) reportLocalInGameState(false);
    if (document.fullscreenElement) try { document.exitFullscreen(); } catch {}
  }

  function closeMabar() {
    document.getElementById("mabarModal")?.classList.add("hidden");
    document.getElementById("copyToast")?.classList.add("hidden");
    syncBodyScrollLock();
  }

  function openMabar(presetCode = "") {
    ensureMabarHubUi();
    if (presetCode && mabarNet.status !== "online") {
      const joinInp = document.getElementById("mabarJoinCode");
      if (joinInp) joinInp.value = sanitizeRoomCode(presetCode).replace(/^-+|-+$/g, "");
    }
    syncMabarHubUI();
    document.getElementById("copyToast")?.classList.add("hidden");
    document.getElementById("mabarModal")?.classList.remove("hidden");
    syncBodyScrollLock();
  }

  function toggleFav(id) {
    const isFav = !state.favorites.has(id);
    if (isFav) state.favorites.add(id); else state.favorites.delete(id);
    saveJson(STORAGE_FAV, [...state.favorites]);
    if (state.activeGame && state.activeGame.id === id) {
      const mf = document.getElementById("btnModalFav");
      if (mf) mf.textContent = isFav ? "♥ Tersimpan" : "♡ Favorit";
    }
    updateFavBadge();
    if (state.viewMode === "favorites") { applyFilter(false, false); return; }
    const escId = window.CSS?.escape ? window.CSS.escape(id) : String(id).replace(/["\\]/g, "\\$&");
    document.querySelectorAll(`[data-fav-id="${escId}"]`).forEach((el) => { el.classList.toggle("saved", isFav); el.textContent = isFav ? "♥" : "♡"; el.setAttribute("aria-pressed", isFav ? "true" : "false"); });
  }

  function clearSearchDebounce() { if (searchDebounceTimer) { clearTimeout(searchDebounceTimer); searchDebounceTimer = null; } }
  function scrollToElement(sel) { const el = document.querySelector(sel); if (!el) return; if (state.lenis && !isLiteMode()) state.lenis.scrollTo(el, { offset: -80, duration: 0.9 }); else el.scrollIntoView({ behavior: "smooth", block: "start" }); }
  function scrollToTopSmooth() { if (state.lenis && !isLiteMode()) state.lenis.scrollTo(0, { duration: 0.85 }); else window.scrollTo({ top: 0, behavior: "smooth" }); }
  function jumpToCategory(slug) {
    clearSearchDebounce(); state.viewMode = "catalog"; state.category = slug; state.query = "";
    if (searchInput) searchInput.value = "";
    if (clearSearch) clearSearch.classList.add("hidden");
    if (searchKbd) searchKbd.classList.remove("hidden");
    applyFilter(true, true); scrollToElement("#katalog");
  }
  function bindClick(id, fn) { document.getElementById(id)?.addEventListener("click", fn); }
  function goHome(e) {
    if (e) e.preventDefault();
    clearSearchDebounce(); state.category = "all"; state.query = ""; state.viewMode = "catalog";
    if (searchInput) searchInput.value = "";
    if (clearSearch) clearSearch.classList.add("hidden");
    if (searchKbd) searchKbd.classList.remove("hidden");
    applyFilter(true, true); scrollToTopSmooth();
  }

  let bootstrapped = false;
  function bootstrap() {
    if (bootstrapped) return;
    bootstrapped = true;

    // Render instan dari ORIGINALS + CURATED_GAMES supaya tidak pernah kosong/0 judul
    state.allGames = buildMergedCatalog([], null);
    state.catCounts = computeCategoryCounts();
    state.spotlightIdx = getDailySpotlightIndex(getSpotlightPool().length);

    document.getElementById("categoryBar")?.addEventListener("click", (e) => {
      if (suppressNextCardClick) { suppressNextCardClick = false; return; }
      const btn = e.target.closest(".cat-chip");
      if (!btn) return;
      state.viewMode = "catalog"; state.category = btn.dataset.cat;
      applyFilter(true, true); scrollToElement("#katalog");
    });

    document.addEventListener("click", (e) => {
      const ctrlOpt = e.target.closest(".ctrl-switch .ctrl-opt"); if (ctrlOpt) { setCtrlMode(ctrlOpt.dataset.ctrl); return; }
      const fav = e.target.closest("[data-fav-id]"); if (fav) { e.stopPropagation(); toggleFav(fav.dataset.favId); return; }
      const dot = e.target.closest("[data-spot-idx]"); if (dot) { renderSpotlight(Number(dot.dataset.spotIdx), true); return; }
      const mCat = e.target.closest("[data-marquee-cat]"); if (mCat) { jumpToCategory(mCat.dataset.marqueeCat); return; }
      const fCat = e.target.closest("[data-footer-cat]"); if (fCat) { jumpToCategory(fCat.dataset.footerCat); return; }
      const card = e.target.closest("[data-open-id]"); if (card) openGame(card.dataset.openId);
    });

    searchInput = document.getElementById("searchInput");
    clearSearch = document.getElementById("clearSearch");
    searchKbd = document.getElementById("searchKbd");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        state.query = searchInput.value;
        clearSearch?.classList.toggle("hidden", !state.query);
        searchKbd?.classList.toggle("hidden", Boolean(state.query));
        if (state.viewMode !== "catalog" && state.query) state.viewMode = "catalog";
        clearSearchDebounce();
        searchDebounceTimer = setTimeout(() => { searchDebounceTimer = null; applyFilter(true, false); }, 160);
      });
    }
    clearSearch?.addEventListener("click", () => {
      clearSearchDebounce(); if (searchInput) searchInput.value = ""; state.query = "";
      clearSearch.classList.add("hidden"); searchKbd?.classList.remove("hidden"); applyFilter(true, true);
    });

    document.addEventListener("keydown", (e) => {
      const pm = document.getElementById("playModal"), mm = document.getElementById("mabarModal");
      const pH = !pm || pm.classList.contains("hidden"), mH = !mm || mm.classList.contains("hidden");
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
      if (e.key === "/" && !typing && pH && mH) { e.preventDefault(); searchInput?.focus(); }
      else if (e.key === "Escape") { if (!mH) closeMabar(); else if (!pH) closeModal(); }
    });

    document.getElementById("sortSelect")?.addEventListener("change", (e) => { state.sort = e.target.value; applyFilter(true, true); });
    document.getElementById("btnLoadMore")?.addEventListener("click", () => { state.visibleCount += PAGE_SIZE; renderGrid(true); });

    bindClick("btnResetFilter", goHome); bindClick("logoHome", goHome); bindClick("footerLogo", goHome); bindClick("btnBackTop", scrollToTopSmooth);
    bindClick("btnFavorites", () => { state.viewMode = state.viewMode === "favorites" ? "catalog" : "favorites"; applyFilter(true, true); scrollToElement("#katalog"); });
    bindClick("btnHistory", () => { state.viewMode = state.viewMode === "history" ? "catalog" : "history"; applyFilter(true, true); scrollToElement("#katalog"); });
    bindClick("btnRandom", () => { const pool = state.filtered.length ? state.filtered : state.allGames; if (pool.length) openGame(pool[Math.floor(Math.random() * pool.length)].id); });
    bindClick("btnHeroPlay", () => { const list = getSpotlightPool(); const t = list[state.spotlightIdx % list.length]; if (t) openGame(t.id); });
    bindClick("btnHeroCatalog", (e) => { e.preventDefault(); scrollToElement("#katalog"); });
    bindClick("btnHeroMabar", () => openMabar());
    bindClick("spotPrev", () => renderSpotlight(state.spotlightIdx - 1, true));
    bindClick("spotNext", () => renderSpotlight(state.spotlightIdx + 1, true));

    const syncFxBtn = () => { const fx = document.getElementById("fxLabel"); if (fx) fx.textContent = document.body.classList.contains("lite") ? "Lite FX" : "FX On"; };
    try { if (localStorage.getItem(STORAGE_LITE) === "1") document.body.classList.add("lite"); } catch {}
    syncFxBtn();
    bindClick("btnVisual", () => {
      document.body.classList.toggle("lite");
      const lite = document.body.classList.contains("lite");
      try { localStorage.setItem(STORAGE_LITE, lite ? "1" : "0"); } catch {}
      syncFxBtn();
      if (lite) { state.marqueeTween?.kill(); state.marqueeTween = null; destroyLenis(); }
      else initScrollAndAnimations();
    });

    bindClick("btnMabar", () => openMabar()); bindClick("btnCloseMabar", closeMabar); bindClick("mabarBackdrop", closeMabar);
    bindClick("btnCopyRoom", () => { const code = mabarNet.roomCode || sanitizeRoomCode(document.getElementById("roomCode")?.value || ""); if (code) copyMabarText(buildRoomInviteUrl(code, mabarNet.room?.gameId || ""), "Link invite room tersalin!"); });
    bindClick("btnFilterMabar", () => { closeMabar(); jumpToCategory("mabar"); });
    bindClick("btnModalClose", () => closeModal(false)); bindClick("playBackdrop", () => closeModal(false));
    bindClick("btnModalReload", () => { if (state.activeGame) mountGameIframe(document.getElementById("frameBox"), buildGameFrameUrl(state.activeGame), !state.activeGame.isOriginal); });
    bindClick("btnModalFav", () => { if (state.activeGame) toggleFav(state.activeGame.id); });
    bindClick("btnModalTheater", (e) => { const pm = document.getElementById("playModal"); if (pm) { pm.classList.toggle("is-theater"); e.currentTarget.classList.toggle("active", pm.classList.contains("is-theater")); } });
    bindClick("btnModalFull", () => { document.getElementById("frameBox")?.requestFullscreen?.().catch(() => {}); });

    if (window.location.protocol === "file:") document.getElementById("fileWarn")?.classList.remove("hidden");

    ensureUiUpgradeStyle(); ensureUpgradedBackground(); tagResponsiveWrappers();
    syncCtrlButtons(); setupCategoryDragScroll(); initMabarLobbyHub();
    safeRenderAll(false);
    initScrollAndAnimations();
    loadCatalog();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  else bootstrap();
})();
