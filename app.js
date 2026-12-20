(() => {
  "use strict";

  const CACHE_VER = "20261220m";
  const PAGE_SIZE = 40;
  const STORAGE_FAV = "kadra_favorites_v2";
  const STORAGE_HIST = "kadra_history_v2";
  const STORAGE_LITE = "kadra_lite_v2";
  const STORAGE_CTRL = "kadra_ctrl_mode_v3";
  const STORAGE_DAILY_SPOT = "kadra_daily_spotlight_v1";
  const STORAGE_ROOM = "kadra_mabar_room_v1";
  const STORAGE_MABAR_ROOMS = "kadra_mabar_rooms_v1";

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
    ouml: "\u00f6",
  };

  function decodeEntitiesFallback(input) {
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
    { id:"cur-bloxd", thumb:"", title:"Bloxd.io", url:"https://bloxd.io/", category:"Voxel", genres:["mabar","voxel","adventure"], meta:"VOXEL · MULTIPLAYER", badge:"VIRAL MABAR", badgeClass:"viral" },
    { id:"cur-miniblox", title:"Miniblox", url:"https://miniblox.io/", category:"Voxel", genres:["mabar","voxel","adventure","action"], meta:"VOXEL · MULTIPLAYER", badge:"VIRAL MABAR", badgeClass:"viral" },
    { id:"cur-minefun", title:"MineFun.io", url:"https://minefun.io/", category:"Voxel", genres:["mabar","voxel","adventure"], meta:"VOXEL · MULTIPLAYER", badge:"VIRAL MABAR", badgeClass:"viral" },
    { id:"cur-voxiom", title:"Voxiom.io", url:"https://voxiom.io/", category:"Shooting", genres:["mabar","voxel","shooting","action"], meta:"VOXEL · FPS", badge:"VIRAL MABAR", badgeClass:"viral" },
    { id:"cur-smashkarts", title:"Smash Karts", url:"https://smashkarts.io/", category:"Racing", genres:["mabar","racing","arcade","action"], meta:"MULTIPLAYER · ARENA", badge:"VIRAL MABAR", badgeClass:"viral" },
    { id:"cur-shell", title:"Shell Shockers", url:"https://shellshock.io/", category:"Shooting", genres:["mabar","shooting","action"], meta:"MULTIPLAYER · FPS", badge:"VIRAL MABAR", badgeClass:"viral" },
    { id:"cur-krunker", title:"Krunker.io", url:"https://krunker.io/", category:"Shooting", genres:["mabar","shooting","action"], meta:"MULTIPLAYER · FPS", badge:"VIRAL MABAR", badgeClass:"viral" },
    { id:"cur-deadshot", title:"DEADSHOT.io", url:"https://deadshot.io/", category:"Shooting", genres:["mabar","shooting","action"], meta:"MULTIPLAYER", badge:"MABAR", badgeClass:"" },
    { id:"cur-kirka", title:"Kirka.io", url:"https://kirka.io/", category:"Shooting", genres:["mabar","voxel","shooting","action"], meta:"VOXEL · FPS", badge:"FPS", badgeClass:"" },
    { id:"cur-skribbl", title:"Skribbl.io", url:"https://skribbl.io/", category:"Puzzles", genres:["mabar","puzzles","hypercasual"], meta:"PARTY · MULTIPLAYER", badge:"PARTY MABAR", badgeClass:"" },
    { id:"cur-gartic", title:"Gartic Phone", url:"https://garticphone.com/", category:"Puzzles", genres:["mabar","puzzles","hypercasual"], meta:"PARTY · MABAR", badge:"PARTY MABAR", badgeClass:"" },
    { id:"cur-mcclassic", title:"Minecraft Classic", url:"https://classic.minecraft.net/", category:"Voxel", genres:["voxel","adventure"], meta:"SANDBOX · RETRO", badge:"RETRO", badgeClass:"" }
  ];

  const CATEGORIES = [
    { slug: "all", label: "Semua Game", sub: "Kurasi HD Ultra, Open World & ribuan game web gratis." },
    { slug: "hd-ultra", label: "HD Ultra", sub: "Koleksi 3D WebGL original dengan grafis HD & ULTRA.", keys: ["hd-ultra","hd ultra","ultra","kadra original"] },
    { slug: "open-world", label: "Open World", sub: "Eksplorasi dunia terbuka ala GTA V & free roam.", keys: ["open world","open-world","sandbox","gta","free roam","freeroam"] },
    { slug: "mabar", label: "Mabar / Multiplayer", sub: "Game seru buat main bareng teman secara online.", keys: ["mabar","multiplayer","io",".io","co-op","coop","party","pvp","online"] },
    { slug: "voxel", label: "Voxel & ala Minecraft", sub: "Bangun blok, survival & parkour bergaya kotak.", keys: ["voxel","minecraft","block","blok","craft","bloxd","miniblox","minefun","voxiom","kirka"] },
    { slug: "puzzles", label: "Puzzles", sub: "Asah otak, teka-teki, logika & party quiz.", keys: ["puzzle","puzzles","logic","brain","quiz","match","tetris","mahjong","chess","sudoku","word","draw","skribbl","gartic"] },
    { slug: "hypercasual", label: "Hypercasual", sub: "Ringan, cepat, langsung main dalam hitungan detik.", keys: ["hypercasual","casual","clicker","idle","tap","runner","stack","merge","simple"] },
    { slug: "arcade", label: "Arcade", sub: "Skor tinggi, refleks cepat & klasik retro.", keys: ["arcade","retro","classic","platform","snake","flappy","run","jump","obby"] },
    { slug: "adventure", label: "Adventure", sub: "Petualangan, eksplorasi & misi bertahan hidup.", keys: ["adventure","petualangan","survival","quest","explore","rpg","escape","story","dino"] },
    { slug: "racing", label: "Racing", sub: "Balap mobil, drift, motor & sirkuit.", keys: ["racing","race","balap","car","drift","kart","drive","driving","highway","moto","bike","rally","formula"] },
    { slug: "shooting", label: "Shooting", sub: "FPS, sniper, arena tempur & aksi tembak.", keys: ["shoot","shooting","shooter","fps","gun","sniper","combat","battle","war","army","krunker","shell","deadshot"] },
    { slug: "sports", label: "Sports", sub: "Sepak bola, basket, tenis & olahraga lainnya.", keys: ["sport","sports","soccer","football","basketball","basket","tennis","golf","pool","billiard","volleyball"] },
    { slug: "girls", label: "Girls", sub: "Fashion, masak, makeup, dekorasi & kreatif.", keys: ["girl","girls","dress","fashion","makeup","cook","cooking","salon","hair","nail","princess","doll","decor"] },
    { slug: "action", label: "Action", sub: "Laga cepat, pertarungan, ninja & superhero.", keys: ["action","aksi","fight","fighting","ninja","stickman","zombie","hero","parkour","arena"] }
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
    visibleCount: PAGE_SIZE,
    category: "all",
    query: "",
    sort: "featured",
    viewMode: "catalog",
    activeGame: null,
    activeRoom: "",
    lastHandledLaunchNonce: "",
    clientId: "kdr-" + Math.random().toString(36).slice(2, 10),
    spotlightIdx: 0,
    spotlightPaused: false,
    favorites: new Set(readJson(STORAGE_FAV, [])),
    history: readJson(STORAGE_HIST, []),
    lenis: null,
    marqueeTween: null,
    reduceMotion: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  };

  let spotlightTimer = null;
  let lastAnimatedCount = 0;
  let suppressNextCardClick = false;
  let mabarChannel = null;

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
      #categoryBar::-webkit-scrollbar {
        display: none;
      }
      #categoryBar.is-dragging {
        cursor: grabbing;
      }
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
      if (moved) {
        bar.scrollLeft = startScrollLeft - dx * 1.15;
      }
    });

    const endDrag = () => {
      if (!isDown) return;
      isDown = false;
      bar.classList.remove("is-dragging");
      if (moved) {
        suppressNextCardClick = true;
        setTimeout(() => {
          suppressNextCardClick = false;
        }, 60);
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

  function sanitizeRoomCode(raw) {
    return String(raw || "")
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 12);
  }

  function buildRoomInviteUrl(code, gameId = "") {
    const url = new URL(window.location.href);
    url.searchParams.set("room", code);
    if (gameId) url.searchParams.set("game", gameId);
    else url.searchParams.delete("game");
    return url.toString();
  }

  function setActiveRoom(code, broadcast = true) {
    const clean = sanitizeRoomCode(code);
    if (!clean) return;
    state.activeRoom = clean;
    try {
      localStorage.setItem(STORAGE_ROOM, JSON.stringify(clean));
      const url = new URL(window.location.href);
      url.searchParams.set("room", clean);
      window.history.replaceState({}, "", url.toString());
    } catch {}

    const inp = document.getElementById("roomCode");
    if (inp && inp.value !== clean) inp.value = clean;

    if (broadcast && mabarChannel) {
      try {
        mabarChannel.postMessage({
          type: "room-update",
          senderId: state.clientId,
          code: clean,
          gameId: state.activeGame?.id || ""
        });
      } catch {}
    }
  }

  function handleIncomingRoomSync(room) {
    if (!room || !room.code) return;
    const rooms = readMabarRooms();
    rooms[room.code] = room;
    writeMabarRooms(rooms);
    state.activeRoom = room.code;
    syncMabarHubUI(room.code);

    const nonce = String(room.launchNonce || "");
    const isFreshLaunch =
      room.status === "playing" &&
      nonce &&
      nonce !== state.lastHandledLaunchNonce &&
      room.launchedBy !== state.clientId &&
      Date.now() - Number(room.startedAt || 0) < 2 * 60 * 1000;

    if (isFreshLaunch) {
      state.lastHandledLaunchNonce = nonce;
      closeMabar();
      if (room.gameId) {
        openGame(room.gameId);
      } else {
        jumpToCategory("mabar");
      }
    }
  }

  function initMabarSync() {
    try {
      if ("BroadcastChannel" in window) {
        mabarChannel = new BroadcastChannel("kadra_mabar_sync_v1");
        mabarChannel.onmessage = (ev) => {
          const data = ev.data || {};
          if (data.senderId && data.senderId === state.clientId) return;
          if (data.type === "room-sync" && data.room) {
            handleIncomingRoomSync(data.room);
          } else if (data.type === "game-start" && data.room) {
            handleIncomingRoomSync({ ...data.room, status: "playing" });
          } else if (data.type === "room-update" && data.code) {
            state.activeRoom = sanitizeRoomCode(data.code);
            const inp = document.getElementById("roomCode");
            if (inp) inp.value = state.activeRoom;
            syncMabarHubUI(state.activeRoom);
          }
        };
      }
    } catch {}

    window.addEventListener("storage", (ev) => {
      if (ev.key !== STORAGE_MABAR_ROOMS || !ev.newValue) return;
      try {
        const rooms = JSON.parse(ev.newValue);
        const code = state.activeRoom || sanitizeRoomCode(document.getElementById("roomCode")?.value || "");
        if (code && rooms && rooms[code]) {
          handleIncomingRoomSync(rooms[code]);
        }
      } catch {}
    });

    let initialRoom = "";
    try {
      const params = new URLSearchParams(window.location.search);
      initialRoom = sanitizeRoomCode(params.get("room"));
    } catch {}

    if (!initialRoom) {
      initialRoom = sanitizeRoomCode(readJson(STORAGE_ROOM, ""));
    }

    if (initialRoom) {
      state.activeRoom = initialRoom;
      const inp = document.getElementById("roomCode");
      if (inp) inp.value = initialRoom;
      if (new URLSearchParams(window.location.search).get("room")) {
        setTimeout(() => openMabar(initialRoom), 250);
      }
    }
  }

  function readMabarRooms() {
    const data = readJson(STORAGE_MABAR_ROOMS, {});
    return data && typeof data === "object" ? data : {};
  }

  function writeMabarRooms(rooms) {
    saveJson(STORAGE_MABAR_ROOMS, rooms);
  }

  function getMabarGames() {
    const list = state.allGames.filter((g) => matchesCategory(g, "mabar"));
    if (list.length) return list;
    const fallback = CURATED_GAMES.filter((g) => (g.genres || []).includes("mabar"));
    return fallback.length ? fallback : CURATED_GAMES;
  }

  function generateRoomCode() {
    return "KDR-" + Math.random().toString(36).slice(2, 6).toUpperCase();
  }

  function getMabarModalCard(modal) {
    const roomInput = document.getElementById("roomCode");
    return (
      roomInput?.closest(".modal-card, .mabar-card, .modal-box, .modal-dialog, .dialog, .panel") ||
      modal.querySelector(".modal-card, .mabar-card, .modal-box, .modal-shell, .dialog") ||
      roomInput?.parentElement?.closest("div") ||
      modal.firstElementChild ||
      modal
    );
  }

  function normalizeRoomRowLayout() {
    const roomInput = document.getElementById("roomCode");
    const copyBtn = document.getElementById("btnCopyRoom");
    if (!roomInput || !copyBtn) return;
    const row = roomInput.parentElement;
    if (!row || row.id === "mabarHubPanel") return;
    row.classList.add("kdr-room-row");
  }

  function ensureMabarHubUi() {
    const modal = document.getElementById("mabarModal");
    if (!modal) return null;

    const host = getMabarModalCard(modal);
    normalizeRoomRowLayout();
    let panel = document.getElementById("mabarHubPanel");

    if (!document.getElementById("kadraMabarFixStyle")) {
      const style = document.createElement("style");
      style.id = "kadraMabarFixStyle";
      style.textContent = `
        #mabarModal:not(.hidden) {
          position: fixed;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          box-sizing: border-box;
          z-index: 9999;
        }
        #mabarModal .modal-card,
        #mabarModal .mabar-card,
        #mabarModal .modal-box,
        #mabarModal .modal-shell {
          box-sizing: border-box;
          width: min(760px, 100%);
          max-height: calc(100dvh - 32px);
          overflow-y: auto;
          overflow-x: hidden;
          margin: 0 auto;
          padding: 20px;
          border-radius: 18px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        #mabarModal .kdr-room-row {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: stretch;
          width: 100%;
        }
        #mabarModal .kdr-room-row #roomCode {
          flex: 1 1 220px;
          min-width: 0;
          width: auto;
        }
        #mabarModal .kdr-room-row #btnCopyRoom {
          flex: 0 0 auto;
          min-width: 110px;
        }
        #mabarHubPanel,
        #mabarHubPanel * {
          box-sizing: border-box;
          min-width: 0;
        }
        #mabarHubPanel {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding-top: 14px;
          border-top: 1px solid rgba(255,255,255,0.12);
          width: 100%;
        }
        .kdr-mabar-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          width: 100%;
          align-items: end;
        }
        .kdr-mabar-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 12px;
          font-weight: 600;
          color: rgba(244,245,247,0.88);
          width: 100%;
        }
        .kdr-mabar-input,
        .kdr-mabar-select {
          width: 100%;
          padding: 11px 12px;
          border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.16);
          background: rgba(15,18,24,0.92);
          color: #f4f5f7;
          font-size: 13px;
        }
        .kdr-mabar-row-btns {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          width: 100%;
        }
        .kdr-mabar-actions {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
          width: 100%;
        }
        .kdr-mabar-btn {
          width: 100%;
          min-height: 42px;
          padding: 10px 12px;
          border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.16);
          background: rgba(255,255,255,0.08);
          color: #f4f5f7;
          cursor: pointer;
          font-weight: 700;
          font-size: 13px;
          line-height: 1.25;
          text-align: center;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .kdr-mabar-btn.primary {
          background: #c8ff2e;
          color: #0c0f14;
          border-color: transparent;
        }
        .kdr-mabar-status {
          width: 100%;
          padding: 10px 12px;
          border-radius: 12px;
          background: rgba(255,255,255,0.06);
          color: #f4f5f7;
          font-size: 12px;
          line-height: 1.5;
          overflow-wrap: anywhere;
        }
        @media (max-width: 680px) {
          .kdr-mabar-grid,
          .kdr-mabar-actions {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      `;
      document.head.appendChild(style);
    }

    if (!panel) {
      panel = document.createElement("div");
      panel.id = "mabarHubPanel";
      panel.innerHTML = `
        <div class="kdr-mabar-grid">
          <label class="kdr-mabar-field">
            <span>Nickname</span>
            <input id="mabarNick" class="kdr-mabar-input" type="text" maxlength="18" placeholder="Contoh: Raka" />
          </label>
          <label class="kdr-mabar-field">
            <span>Pilih Game Mabar</span>
            <select id="mabarGameSelect" class="kdr-mabar-select"></select>
          </label>
        </div>
        <div class="kdr-mabar-grid">
          <label class="kdr-mabar-field">
            <span>Masukkan / Edit Kode Room</span>
            <input id="mabarJoinCode" class="kdr-mabar-input" type="text" maxlength="12" placeholder="KDR-A1B2" />
          </label>
          <div class="kdr-mabar-field">
            <span>Aksi Room</span>
            <div class="kdr-mabar-row-btns">
              <button type="button" id="btnMabarCreate" class="kdr-mabar-btn primary">Buat Room</button>
              <button type="button" id="btnMabarJoin" class="kdr-mabar-btn">Gabung Kode</button>
            </div>
          </div>
        </div>
        <div class="kdr-mabar-actions">
          <button type="button" id="btnMabarCopyCode" class="kdr-mabar-btn">Salin Kode</button>
          <button type="button" id="btnMabarCopyLink" class="kdr-mabar-btn">Salin Link Invite</button>
          <button type="button" id="btnMabarPlayGame" class="kdr-mabar-btn primary">Mainkan Game Room</button>
        </div>
        <div id="mabarHubStatus" class="kdr-mabar-status">Belum ada room aktif.</div>
      `;
      host.appendChild(panel);
    } else if (panel.parentElement !== host) {
      host.appendChild(panel);
    }

    return panel;
  }

  function populateMabarGameSelect(selectedId = "") {
    const sel = document.getElementById("mabarGameSelect");
    if (!sel) return;
    const games = getMabarGames();
    const current = selectedId || sel.value || "";
    sel.innerHTML = games
      .map((g) => `<option value="${escapeAttr(g.id)}">${escapeHtml(g.title)}</option>`)
      .join("");
    if (current && games.some((g) => g.id === current)) {
      sel.value = current;
    }
  }

  function syncMabarHubUI(roomOverride = null) {
    ensureMabarHubUi();
    const rooms = readMabarRooms();
    const code = sanitizeRoomCode(roomOverride || state.activeRoom || document.getElementById("roomCode")?.value || "");
    const room = code ? rooms[code] : null;

    populateMabarGameSelect(room?.gameId || "");

    const codeInp = document.getElementById("roomCode");
    const joinInp = document.getElementById("mabarJoinCode");
    const nickInp = document.getElementById("mabarNick");
    const statusEl = document.getElementById("mabarHubStatus");

    if (code) {
      if (codeInp) codeInp.value = code;
      if (joinInp) joinInp.value = code;
    }
    if (nickInp && room?.host && !nickInp.value) nickInp.value = room.host;

    if (statusEl) {
      if (!code) {
        statusEl.textContent = "Klik Buat Room atau masukkan kode teman untuk bergabung.";
      } else {
        const game = state.allGames.find((g) => g.id === room?.gameId) || CURATED_GAMES.find((g) => g.id === room?.gameId);
        const players = Array.isArray(room?.players) && room.players.length ? room.players.join(", ") : "Host";
        const stateText = room?.status === "playing" ? "Sedang bermain (anggota ikut masuk)" : "Menunggu host memulai";
        statusEl.textContent = `Room ${code} · ${stateText} · Game: ${game ? game.title : "Kategori Mabar"} · Pemain: ${players}`;
      }
    }
  }

  function saveAndBroadcastRoom(code, gameId, nick, isJoin = false, startGame = false) {
    const cleanCode = sanitizeRoomCode(code) || generateRoomCode();
    const cleanNick = decodeEntitiesFallback(String(nick || "Player")).slice(0, 18) || "Player";
    const rooms = readMabarRooms();
    const prev = rooms[cleanCode] || { code: cleanCode, host: cleanNick, players: [], status: "lobby" };
    const players = Array.from(new Set([...(prev.players || []), cleanNick]));
    const launchNonce = startGame ? `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` : prev.launchNonce || "";

    const nextRoom = {
      code: cleanCode,
      gameId: gameId || prev.gameId || getMabarGames()[0]?.id || "",
      host: isJoin ? prev.host || cleanNick : cleanNick,
      players,
      status: startGame ? "playing" : prev.status || "lobby",
      launchNonce,
      launchedBy: startGame ? state.clientId : prev.launchedBy || "",
      startedAt: startGame ? Date.now() : prev.startedAt || 0,
      updatedAt: Date.now()
    };

    rooms[cleanCode] = nextRoom;
    writeMabarRooms(rooms);
    state.activeRoom = cleanCode;
    if (startGame && launchNonce) {
      state.lastHandledLaunchNonce = launchNonce;
    }

    try {
      localStorage.setItem(STORAGE_ROOM, JSON.stringify(cleanCode));
      const url = new URL(window.location.href);
      url.searchParams.set("room", cleanCode);
      if (nextRoom.gameId) url.searchParams.set("game", nextRoom.gameId);
      window.history.replaceState({}, "", url.toString());
    } catch {}

    if (mabarChannel) {
      try {
        mabarChannel.postMessage({
          type: startGame ? "game-start" : "room-sync",
          senderId: state.clientId,
          room: nextRoom
        });
      } catch {}
    }

    syncMabarHubUI(cleanCode);
    return nextRoom;
  }

  function copyMabarText(text) {
    const showToast = () => {
      const toast = document.getElementById("copyToast");
      if (toast) {
        toast.textContent = "Tersalin!";
        toast.classList.remove("hidden");
      }
    };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(showToast).catch(showToast);
    else showToast();
  }

  function initMabarLobbyHub() {
    initMabarSync();
    ensureMabarHubUi();
    populateMabarGameSelect();

    bindClick("btnMabarCreate", () => {
      const nick = document.getElementById("mabarNick")?.value;
      const gameId = document.getElementById("mabarGameSelect")?.value;
      const code = generateRoomCode();
      saveAndBroadcastRoom(code, gameId, nick, false, false);
    });

    bindClick("btnMabarJoin", () => {
      const code = sanitizeRoomCode(document.getElementById("mabarJoinCode")?.value || document.getElementById("roomCode")?.value);
      if (!code) return;
      const nick = document.getElementById("mabarNick")?.value || "Guest";
      const rooms = readMabarRooms();
      const prev = rooms[code];
      const gameId = prev?.gameId || document.getElementById("mabarGameSelect")?.value;
      const saved = saveAndBroadcastRoom(code, gameId, nick, true, false);
      if (saved.status === "playing" && saved.launchNonce && saved.launchNonce !== state.lastHandledLaunchNonce) {
        state.lastHandledLaunchNonce = saved.launchNonce;
        closeMabar();
        if (saved.gameId) openGame(saved.gameId);
      }
    });

    bindClick("btnMabarCopyCode", () => {
      const code = sanitizeRoomCode(document.getElementById("roomCode")?.value || state.activeRoom);
      if (code) copyMabarText(code);
    });

    bindClick("btnMabarCopyLink", () => {
      const code = sanitizeRoomCode(document.getElementById("roomCode")?.value || state.activeRoom);
      const gameId = document.getElementById("mabarGameSelect")?.value || "";
      if (!code) return;
      saveAndBroadcastRoom(code, gameId, document.getElementById("mabarNick")?.value, false, false);
      copyMabarText(buildRoomInviteUrl(code, gameId));
    });

    bindClick("btnMabarPlayGame", () => {
      const code = sanitizeRoomCode(document.getElementById("roomCode")?.value || state.activeRoom);
      const gameId = document.getElementById("mabarGameSelect")?.value || getMabarGames()[0]?.id || "";
      const room = saveAndBroadcastRoom(code, gameId, document.getElementById("mabarNick")?.value, false, true);
      closeMabar();
      if (room.gameId) openGame(room.gameId);
      else jumpToCategory("mabar");
    });

    let paramRoom = "";
    let paramGame = "";
    try {
      const params = new URLSearchParams(window.location.search);
      paramRoom = sanitizeRoomCode(params.get("room"));
      paramGame = params.get("game") || "";
    } catch {}

    if (paramRoom) {
      const rooms = readMabarRooms();
      const existing = rooms[paramRoom];
      rooms[paramRoom] = {
        code: paramRoom,
        gameId: paramGame || existing?.gameId || getMabarGames()[0]?.id || "",
        host: existing?.host || "Host",
        players: existing?.players || ["Host"],
        status: existing?.status || "lobby",
        launchNonce: existing?.launchNonce || "",
        launchedBy: existing?.launchedBy || "",
        startedAt: existing?.startedAt || 0,
        updatedAt: Date.now()
      };
      writeMabarRooms(rooms);
      state.activeRoom = paramRoom;
    }

    syncMabarHubUI(paramRoom);
  }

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
    for (let i = 0; i < dayKey.length; i++) {
      hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
    }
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
    const curatedWithThumb = state.allGames.filter(
      (g) => !g.isOriginal && isRemoteHttpUrl(g.thumb)
    );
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
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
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

  function makeFallbackSvg(title, meta) {
    const safeTitle = String(title || "GAME").replace(/[<>&"']/g, "").slice(0, 18).toUpperCase();
    const safeMeta = String(meta || "ARCADE").replace(/[<>&"']/g, "").slice(0, 22).toUpperCase();
    let hash = 0;
    for (let i = 0; i < safeTitle.length; i++) hash = (hash * 31 + safeTitle.charCodeAt(i)) | 0;
    const h1 = Math.abs(hash) % 360;
    const h2 = (h1 + 52) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="hsl(${h1},50%,18%)"/><stop offset="100%" stop-color="hsl(${h2},62%,9%)"/>
      </linearGradient></defs>
      <rect width="400" height="250" fill="url(#g)"/>
      <circle cx="330" cy="52" r="64" fill="hsl(${h2},85%,56%)" opacity="0.16"/>
      <rect x="20" y="20" width="360" height="210" rx="14" fill="none" stroke="rgba(255,255,255,0.08)"/>
      <text x="200" y="122" text-anchor="middle" fill="#f4f5f7" font-family="sans-serif" font-size="27" font-weight="800" letter-spacing="-0.5">${safeTitle}</text>
      <text x="200" y="152" text-anchor="middle" fill="#c8ff2e" font-family="monospace" font-size="11" font-weight="700" letter-spacing="1.5">${safeMeta}</text>
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function resolveCuratedThumb(title, url, curatedMap, id = "") {
    if (!curatedMap) return "";
    const byTitle = curatedMap.byTitle || {};
    const byUrl = curatedMap.byUrl || {};
    const tKey = String(title || "").trim().toLowerCase();
    const uKey = normUrlKey(url);
    const idKey = String(id || "").trim().toLowerCase();
    const entry =
      byTitle[tKey] ||
      byUrl[uKey] ||
      curatedMap[idKey] ||
      curatedMap[tKey] ||
      null;
    if (!entry) return "";
    const candidate = typeof entry === "string" ? entry : entry.thumb;
    return isRemoteHttpUrl(candidate) ? candidate.trim() : "";
  }

  function normThumb(raw, title, meta) {
    const t = String(raw || "").trim();
    if (!t || t.startsWith("./data/thumbs/") || t.startsWith("data/thumbs/")) {
      return makeFallbackSvg(title, meta);
    }
    if (isRemoteHttpUrl(t) || t.startsWith("data:image/")) return t;
    return makeFallbackSvg(title, meta);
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

  let scrollBound = false;
  let heroRevealed = false;
  let marqueeHoverBound = false;

  function initScrollAndAnimations() {
    const hasGsap = Boolean(window.gsap);
    const hasScrollTrigger = Boolean(window.ScrollTrigger);
    const hasLenis = Boolean(window.Lenis);

    if (hasGsap && hasScrollTrigger) {
      window.gsap.registerPlugin(window.ScrollTrigger);
    }

    if (!scrollBound) {
      scrollBound = true;
      const topbar = document.getElementById("topbar");
      const updateTopbar = () => topbar && topbar.classList.toggle("is-scrolled", window.scrollY > 28);
      window.addEventListener("scroll", updateTopbar, { passive: true });
      updateTopbar();
    }

    if (hasLenis && !isLiteMode() && !state.lenis) {
      try {
        const lenis = new window.Lenis({
          lerp: 0.085,
          smoothWheel: true,
          wheelMultiplier: 0.96
        });
        state.lenis = lenis;

        if (hasGsap && hasScrollTrigger) {
          lenis.on("scroll", window.ScrollTrigger.update);
          window.gsap.ticker.add((time) => {
            lenis.raf(time * 1000);
          });
          window.gsap.ticker.lagSmoothing(0);
        } else {
          const raf = (t) => {
            lenis.raf(t);
            requestAnimationFrame(raf);
          };
          requestAnimationFrame(raf);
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
                window.gsap.to(state.marqueeTween, {
                  timeScale: dir,
                  duration: 0.85,
                  overwrite: "auto"
                });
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

    const markup = MARQUEE_ITEMS.map((item) =>
      `<button type="button" class="marquee-item" data-marquee-cat="${item.slug}">
        <span>${item.label}</span>
        <span class="marquee-sep" aria-hidden="true">✦</span>
      </button>`
    ).join("");
    groupA.innerHTML = markup;
    groupB.innerHTML = markup;

    const track = document.getElementById("marqueeTrack");
    if (window.gsap && !isLiteMode() && track) {
      document.body.classList.remove("css-marquee");
      if (state.marqueeTween) state.marqueeTween.kill();
      state.marqueeTween = window.gsap.to(track, {
        xPercent: -50,
        duration: 28,
        ease: "none",
        repeat: -1
      });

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
      if (window.gsap) {
        window.gsap.to(card, { rotateX: 0, rotateY: 0, duration: 0.65, ease: "elastic.out(1, 0.55)" });
      } else {
        card.style.transform = "rotateX(0deg) rotateY(0deg)";
      }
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

      if (window.gsap) {
        window.gsap.to(card, { rotateX: rx, rotateY: ry, duration: 0.25, ease: "power2.out" });
      } else {
        card.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
      }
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
          img.src = makeFallbackSvg(item.title, item.meta);
        };
        img.src = item.thumb || makeFallbackSvg(item.title, item.meta);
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

    if (animate && window.gsap && !isLiteMode()) {
      window.gsap.to([img, ".spotlight-bottom"], {
        opacity: 0.25,
        duration: 0.16,
        onComplete: () => {
          swap();
          window.gsap.to([img, ".spotlight-bottom"], { opacity: 1, duration: 0.34, ease: "power2.out" });
        }
      });
    } else {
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
    if (state.lenis && !isLiteMode()) {
      state.lenis.scrollTo(el, { offset: -80, duration: 0.9 });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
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
      if (isRemoteHttpUrl(g.thumb)) prev.thumb = g.thumb;
      if (g.url && !prev.url) prev.url = g.url;
      if (g.desc && !prev.desc) prev.desc = g.desc;
      if (g.popularity > prev.popularity) prev.popularity = g.popularity;
    };

    ORIGINALS.forEach((o) => upsertItem(o, true));
    CURATED_GAMES.forEach((c) => upsertItem(c, false));
    loaded.forEach((item) => upsertItem(item, false));

    state.allGames = order.map((k) => byTitle.get(k));
    const pool = getSpotlightPool();
    state.spotlightIdx = getDailySpotlightIndex(pool.length);

    updateGlobalCounts();
    renderFooterCats();
    renderSpotlight(state.spotlightIdx, false);
    syncMabarHubUI(state.activeRoom);
    applyFilter(true, false);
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
    else if (state.sort === "ultra") {
      sorted.sort((a, b) => Number(b.isOriginal) - Number(a.isOriginal) || a.title.localeCompare(b.title));
    } else if (state.viewMode !== "history") {
      sorted.sort((a, b) => Number(b.isOriginal) - Number(a.isOriginal) || b.popularity - a.popularity);
    }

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
    const counts = computeCategoryCounts();
    bar.innerHTML = CATEGORIES.map((c) => {
      const active = state.viewMode === "catalog" && state.category === c.slug;
      const n = counts[c.slug] || 0;
      return `<button type="button" class="cat-chip${active ? " active" : ""}" data-cat="${c.slug}">
        <span>${c.label}</span>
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
        return `<button type="button" class="f-chip" data-footer-cat="${c.slug}">${c.label}</button>`;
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
      <article class="feat-card" data-open-id="${g.id}">
        <div class="feat-top-row">
          <span class="feat-tag ${g.badgeClass === "openworld" ? "openworld" : ""}">${escapeHtml(g.badge || "HD ULTRA")}</span>
          <span class="feat-num">${String(idx + 1).padStart(2, "0")}</span>
        </div>
        <img src="${escapeAttr(g.thumb)}" alt="${escapeAttr(g.title)}" loading="eager" referrerpolicy="no-referrer" data-fallback-title="${escapeAttr(g.title)}" data-fallback-meta="${escapeAttr(g.meta)}" />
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
        <article class="card" data-open-id="${g.id}">
          <div class="thumb-wrap">
            ${g.badge ? `<span class="badge ${g.badgeClass}">${escapeHtml(g.badge)}</span>` : ""}
            <button type="button" class="fav-btn${isFav ? " saved" : ""}" data-fav-id="${g.id}" aria-label="Simpan favorit">${isFav ? "♥" : "♡"}</button>
            <img src="${escapeAttr(g.thumb)}" alt="${escapeAttr(g.title)}" loading="lazy" referrerpolicy="no-referrer" data-fallback-title="${escapeAttr(g.title)}" data-fallback-meta="${escapeAttr(g.meta)}" />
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
      try {
        window.ScrollTrigger.refresh();
      } catch {}
    }
  }

  function bindImgFallbacks(container) {
    container.querySelectorAll("img").forEach((img) => {
      img.addEventListener(
        "error",
        () => {
          if (img.dataset.fellBack) return;
          img.dataset.fellBack = "1";
          img.src = makeFallbackSvg(img.dataset.fallbackTitle, img.dataset.fallbackMeta);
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

  function openGame(id) {
    const g = state.allGames.find((x) => x.id === id) || CURATED_GAMES.find((x) => x.id === id);
    if (!g) return;
    const playUrl = safeUrl(g.url);
    if (!playUrl) return;
    state.activeGame = g;

    state.history = [g.id, ...state.history.filter((x) => x !== g.id)].slice(0, 40);
    saveJson(STORAGE_HIST, state.history);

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

    const modal = document.getElementById("playModal");
    if (modal) modal.classList.remove("hidden");
    lockPageScroll();

    if (window.gsap && !isLiteMode()) {
      window.gsap.fromTo(
        "#modalShell",
        { scale: 0.96, y: 14, opacity: 0.3 },
        { scale: 1, y: 0, opacity: 1, duration: 0.3, ease: "power3.out", clearProps: "transform,opacity" }
      );
    }
  }

  function closeModal() {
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
    unlockPageScroll();
    if (document.fullscreenElement) try { document.exitFullscreen(); } catch {}
  }

  function closeMabar() {
    const mabar = document.getElementById("mabarModal");
    const toast = document.getElementById("copyToast");
    if (mabar) mabar.classList.add("hidden");
    if (toast) toast.classList.add("hidden");
    unlockPageScroll();
  }

  function openMabar(presetCode = "") {
    const code = sanitizeRoomCode(presetCode) || state.activeRoom || generateRoomCode();
    setActiveRoom(code, true);
    syncMabarHubUI(code);
    const toast = document.getElementById("copyToast");
    const mabar = document.getElementById("mabarModal");
    if (toast) toast.classList.add("hidden");
    if (mabar) mabar.classList.remove("hidden");
    lockPageScroll();
  }

  function toggleFav(id, btnEl) {
    const wasFav = state.favorites.has(id);
    if (wasFav) state.favorites.delete(id);
    else state.favorites.add(id);
    saveJson(STORAGE_FAV, [...state.favorites]);

    if (state.activeGame && state.activeGame.id === id) {
      const modalFav = document.getElementById("btnModalFav");
      if (modalFav) modalFav.textContent = state.favorites.has(id) ? "♥ Tersimpan" : "♡ Favorit";
    }

    if (btnEl && window.KadraMotion && window.KadraMotion.animate && !isLiteMode()) {
      window.KadraMotion.animate(btnEl, { scale: [1, 1.32, 1] }, { type: "spring", stiffness: 420, damping: 16 });
    }
    applyFilter(false, false);
  }

  function jumpToCategory(slug) {
    state.viewMode = "catalog";
    state.category = slug;
    state.query = "";
    if (searchInput) searchInput.value = "";
    if (clearSearch) clearSearch.classList.add("hidden");
    if (searchKbd) searchKbd.classList.remove("hidden");
    applyFilter(true, true);
    scrollToElement("#katalog");
  }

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

  const searchInput = document.getElementById("searchInput");
  const clearSearch = document.getElementById("clearSearch");
  const searchKbd = document.getElementById("searchKbd");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value;
      if (clearSearch) clearSearch.classList.toggle("hidden", !state.query);
      if (searchKbd) searchKbd.classList.toggle("hidden", Boolean(state.query));
      if (state.viewMode !== "catalog" && state.query) state.viewMode = "catalog";
      applyFilter(true, false);
    });
  }
  if (clearSearch) {
    clearSearch.addEventListener("click", () => {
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

    if (e.key === "/" && document.activeElement !== searchInput && playHidden) {
      e.preventDefault();
      if (searchInput) searchInput.focus();
    } else if (e.key === "Escape") {
      if (!playHidden) closeModal();
      else if (!mabarHidden) closeMabar();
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

  const goHome = (e) => {
    if (e) e.preventDefault();
    state.category = "all";
    state.query = "";
    state.viewMode = "catalog";
    if (searchInput) searchInput.value = "";
    if (clearSearch) clearSearch.classList.add("hidden");
    if (searchKbd) searchKbd.classList.remove("hidden");
    applyFilter(true, true);
    scrollToTopSmooth();
  };

  const bindClick = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };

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
  if (localStorage.getItem(STORAGE_LITE) === "1") document.body.classList.add("lite");
  syncFxBtn();

  bindClick("btnVisual", () => {
    document.body.classList.toggle("lite");
    const lite = document.body.classList.contains("lite");
    localStorage.setItem(STORAGE_LITE, lite ? "1" : "0");
    syncFxBtn();
    if (lite) {
      if (state.marqueeTween) {
        state.marqueeTween.kill();
        state.marqueeTween = null;
      }
      if (state.lenis) {
        try { state.lenis.destroy(); } catch {}
        state.lenis = null;
      }
      document.body.classList.remove("css-marquee");
    } else {
      initScrollAndAnimations();
    }
  });

  bindClick("btnMabar", () => openMabar());
  bindClick("btnCloseMabar", closeMabar);
  bindClick("mabarBackdrop", closeMabar);

  const roomInput = document.getElementById("roomCode");
  if (roomInput) {
    roomInput.addEventListener("input", () => {
      const clean = sanitizeRoomCode(roomInput.value);
      if (clean) {
        setActiveRoom(clean, true);
        syncMabarHubUI(clean);
      }
    });
  }

  bindClick("btnCopyRoom", () => {
    const inp = document.getElementById("roomCode");
    if (!inp) return;
    const code = sanitizeRoomCode(inp.value) || state.activeRoom;
    const gameId = document.getElementById("mabarGameSelect")?.value || "";
    setActiveRoom(code, true);
    const inviteUrl = buildRoomInviteUrl(code, gameId);
    const showToast = () => {
      const toast = document.getElementById("copyToast");
      if (toast) toast.classList.remove("hidden");
    };
    if (navigator.clipboard) navigator.clipboard.writeText(inviteUrl).then(showToast).catch(showToast);
    else {
      inp.value = inviteUrl;
      inp.select();
      try { document.execCommand("copy"); } catch {}
      inp.value = code;
      showToast();
    }
  });
  bindClick("btnFilterMabar", () => {
    closeMabar();
    jumpToCategory("mabar");
  });

  bindClick("btnModalClose", closeModal);
  bindClick("playBackdrop", closeModal);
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

  syncCtrlButtons();
  setupCategoryDragScroll();
  initMabarLobbyHub();
  renderSpotlight(0, false);
  startSpotlightAuto();
  loadCatalog();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initScrollAndAnimations);
  } else {
    initScrollAndAnimations();
  }
})();