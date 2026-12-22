(() => {
  "use strict";

  const ULTRA_VER = "20261222c";
  const STORE_CFG = "kadra_ultra_cfg_v1";
  const STORE_STATS = "kadra_ultra_stats_v1";
  const STORE_LISTS = "kadra_ultra_playlists_v1";
  const STORE_FAV = "kadra_favorites_v2";
  const STORE_HIST = "kadra_history_v2";
  const STORE_NICK = "kadra_mabar_nick_v1";
  const CARD_SEL = "#featuredStrip .feat-card, #featuredStrip [data-open-id], #gameGrid .card, #gameGrid .game-card, #gameGrid [data-open-id]";

  const THEMES = {
    volt: { name: "Volt Cyber", accent: "#c8ff2e", accent2: "#36e679", glow: "rgba(200,255,46,0.34)", ink: "#0a0e12", bg1: "rgba(200,255,46,0.18)", bg2: "rgba(6,182,212,0.15)", base: "#05070a" },
    cyan: { name: "Midnight Cyan", accent: "#38bdf8", accent2: "#818cf8", glow: "rgba(56,189,248,0.34)", ink: "#06101a", bg1: "rgba(56,189,248,0.20)", bg2: "rgba(99,102,241,0.16)", base: "#05080f" },
    crimson: { name: "Crimson Arcade", accent: "#ff4d6d", accent2: "#ff9f1c", glow: "rgba(255,77,109,0.34)", ink: "#120609", bg1: "rgba(255,77,109,0.19)", bg2: "rgba(255,159,28,0.13)", base: "#0a0507" },
    oled: { name: "OLED Black", accent: "#e2f963", accent2: "#94a3b8", glow: "rgba(226,249,99,0.22)", ink: "#000000", bg1: "rgba(226,249,99,0.07)", bg2: "rgba(255,255,255,0.04)", base: "#000000" }
  };

  const DEFAULT_CFG = { theme: "volt", blur: 18, alpha: 0.78, sfx: true, fps: true, wakeLock: true, ambient: true, gamepad: true };
  const BAD_KEYS = new Set(["__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty"]);

  const cfg = sanitizeCfg(readJson(STORE_CFG, {}));
  const stats = sanitizeStats(readJson(STORE_STATS, {}));
  let playlists = sanitizePlaylists(readJson(STORE_LISTS, [
    { id: "pl-gabut", name: "Game Gabut", ids: [] },
    { id: "pl-mabar", name: "Mabar Wajib", ids: [] }
  ]));

  let catalogCache = [];
  let audioCtx = null;
  let activeSession = null;
  let sessionTimer = null;
  let wasModalOpen = false;
  let isMini = false;
  let wakeLockRef = null;
  let fpsRafId = null;
  let fpsFrames = 0;
  let fpsLastTs = 0;
  let gpRafId = null;
  let gpLastMove = 0;
  let gpFocusIdx = -1;
  let gpPrevBtns = [];
  let cmdIndex = 0;
  let cmdResults = [];
  let cmdDebounceTimer = null;
  let currentGameForPl = null;
  let lastClickedCard = null;
  let ambientTimer = null;
  let modalSyncTimer = null;
  let domSyncTimer = null;
  let toastTimer = null;
  let contHiddenAt = 0;

  /* ================= HELPERS & SANITIZERS ================= */
  function hasOwn(obj, k) { return Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, k); }
  function readJson(k, fb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; } }
  function saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  function escHtml(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function escAttr(s) { return escHtml(s).replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function clampNum(v, fb, min, max) { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb; }
  function normId(s) { return String(s || "game").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "game"; }
  function safeGameId(raw) {
    const id = normId(raw).slice(0, 100);
    return BAD_KEYS.has(id) ? `g-${id}` : id;
  }
  function extractHistId(entry) {
    if (typeof entry === "string" || typeof entry === "number") return String(entry).trim();
    if (entry && typeof entry === "object" && (typeof entry.id === "string" || typeof entry.id === "number")) return String(entry.id).trim();
    return "";
  }
  function safeImgUrl(u) {
    const raw = String(u || "").trim();
    if (!raw) return "";
    if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(raw)) return raw;
    try {
      const p = new URL(raw, location.href);
      return (p.protocol === "http:" || p.protocol === "https:") ? p.href : "";
    } catch { return ""; }
  }
  function sanitizeCfg(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const theme = (typeof src.theme === "string" && hasOwn(THEMES, src.theme)) ? src.theme : DEFAULT_CFG.theme;
    return {
      theme,
      blur: clampNum(src.blur, DEFAULT_CFG.blur, 0, 30),
      alpha: clampNum(src.alpha, DEFAULT_CFG.alpha, 0.4, 0.94),
      sfx: typeof src.sfx === "boolean" ? src.sfx : DEFAULT_CFG.sfx,
      fps: typeof src.fps === "boolean" ? src.fps : DEFAULT_CFG.fps,
      wakeLock: typeof src.wakeLock === "boolean" ? src.wakeLock : DEFAULT_CFG.wakeLock,
      ambient: typeof src.ambient === "boolean" ? src.ambient : DEFAULT_CFG.ambient,
      gamepad: typeof src.gamepad === "boolean" ? src.gamepad : DEFAULT_CFG.gamepad
    };
  }
  function sanitizeStats(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const openedIds = Array.isArray(src.openedIds)
      ? Array.from(new Set(src.openedIds.filter((x) => typeof x === "string" && x.trim()).map((x) => safeGameId(x)))).slice(0, 2000)
      : [];
    const byGame = {};
    if (src.byGame && typeof src.byGame === "object" && !Array.isArray(src.byGame)) {
      Object.keys(src.byGame).slice(0, 2000).forEach((k) => {
        if (BAD_KEYS.has(k)) return;
        const g = src.byGame[k];
        if (!g || typeof g !== "object") return;
        const sk = safeGameId(k);
        byGame[sk] = {
          title: typeof g.title === "string" ? g.title.slice(0, 120) : sk,
          sec: clampNum(g.sec, 0, 0, 1e8),
          plays: clampNum(g.plays, 0, 0, 1e6),
          lastPlayed: clampNum(g.lastPlayed, 0, 0, 1e14)
        };
      });
    }
    return {
      xp: clampNum(src.xp, 0, 0, 1e8),
      totalSec: clampNum(src.totalSec, 0, 0, 1e9),
      sessions: clampNum(src.sessions, 0, 0, 1e7),
      streak: clampNum(src.streak, 0, 0, 1e5),
      lastDay: typeof src.lastDay === "string" ? src.lastDay.slice(0, 10) : "",
      openedIds,
      byGame
    };
  }
  function sanitizePlaylists(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 50)
      .filter((p) => p && typeof p === "object" && typeof p.name === "string" && p.name.trim())
      .map((p, i) => ({
        id: typeof p.id === "string" && p.id.trim() ? p.id.slice(0, 60) : `pl-${Date.now()}-${i}`,
        name: p.name.trim().slice(0, 26),
        ids: Array.isArray(p.ids) ? Array.from(new Set(p.ids.map(extractHistId).filter(Boolean).map(safeGameId))).slice(0, 200) : []
      }));
  }
  function todayKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function yesterdayKey() {
    const n = new Date();
    return todayKey(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1));
  }
  function getLevel(xp) { return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 60)) + 1); }
  function getLevelRange(lvl) { return { cur: Math.pow(lvl - 1, 2) * 60, next: Math.pow(lvl, 2) * 60 }; }
  function formatDur(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    if (s < 60) return `${s} dtk`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} mnt`;
    const h = Math.floor(m / 60);
    return `${h} jam ${m % 60} mnt`;
  }
  function getFavList() {
    const f = readJson(STORE_FAV, []);
    return Array.isArray(f) ? f : [];
  }
  function getBadges() {
    const favCount = getFavList().length;
    return [
      { id: "first", icon: "🎮", label: "Mulai Gas", desc: "Buka game pertama", ok: stats.sessions >= 1 },
      { id: "explorer", icon: "🧭", label: "Penjelajah", desc: "Coba 5 game beda", ok: stats.openedIds.length >= 5 },
      { id: "veteran", icon: "🔥", label: "Maraton", desc: "Main total 30 menit", ok: stats.totalSec >= 1800 },
      { id: "collector", icon: "♥", label: "Kolektor", desc: "Simpan 3 favorit", ok: favCount >= 3 },
      { id: "streak3", icon: "⚡", label: "Rutin 3 Hari", desc: "Streak 3 hari", ok: stats.streak >= 3 },
      { id: "lvl5", icon: "👑", label: "Pro Player", desc: "Capai Level 5", ok: getLevel(stats.xp) >= 5 }
    ];
  }
  function toast(msg, tone = "ok") {
    let el = document.getElementById("kdrFloatingToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "kdrFloatingToast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.className = `is-visible tone-${tone}`;
    el.textContent = String(msg || "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600);
  }
  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.style.display = "none";
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
  }
  function exitFullscreenIfActive() {
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch {}
  }

  /* ================= MICRO-SFX (0 KB Web Audio) ================= */
  function playSfx(type = "tap") {
    if (!cfg.sfx) return;
    try {
      if (!audioCtx || audioCtx.state === "closed") {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      if (type === "open") {
        osc.type = "triangle"; osc.frequency.setValueAtTime(340, now); osc.frequency.exponentialRampToValueAtTime(680, now + 0.08);
        gain.gain.setValueAtTime(0.05, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.start(now); osc.stop(now + 0.12);
      } else if (type === "ok") {
        osc.type = "sine"; osc.frequency.setValueAtTime(520, now); osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);
        gain.gain.setValueAtTime(0.045, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.start(now); osc.stop(now + 0.14);
      } else if (type === "nav") {
        osc.type = "sine"; osc.frequency.setValueAtTime(290, now);
        gain.gain.setValueAtTime(0.025, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.start(now); osc.stop(now + 0.05);
      } else {
        osc.type = "triangle"; osc.frequency.setValueAtTime(430, now); osc.frequency.exponentialRampToValueAtTime(280, now + 0.04);
        gain.gain.setValueAtTime(0.03, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.start(now); osc.stop(now + 0.055);
      }
    } catch {}
  }

  /* ================= STYLES ================= */
  function injectStyles() {
    if (document.getElementById("kadraUltraStyle")) return;
    const s = document.createElement("style");
    s.id = "kadraUltraStyle";
    s.textContent = `
      :root {
        --kdr-accent: #c8ff2e;
        --kdr-accent2: #36e679;
        --kdr-accent-glow: rgba(200,255,46,0.34);
        --kdr-accent-ink: #0a0e12;
        --kdr-bg1: rgba(200,255,46,0.18);
        --kdr-bg2: rgba(6,182,212,0.15);
        --kdr-base: #05070a;
        --kdr-glass-blur: 18px;
        --kdr-glass-alpha: 0.78;
        --kdr-dyn-glow: transparent;
      }
      html { background-color: var(--kdr-base) !important; }
      #kdrAmbientOverlay {
        position: fixed; inset: 0; pointer-events: none; z-index: 0;
        background:
          radial-gradient(ellipse 68% 46% at 50% 8%, var(--kdr-dyn-glow) 0%, transparent 66%),
          radial-gradient(ellipse 85% 58% at 50% -10%, var(--kdr-bg1) 0%, transparent 62%),
          radial-gradient(ellipse 72% 52% at 100% 10%, var(--kdr-bg2) 0%, transparent 60%);
        transition: background 0.45s ease, opacity 0.3s ease;
      }
      body > main, body > footer { position: relative; z-index: 1; }
      .bg-orb.orb-a { background: radial-gradient(circle, var(--kdr-bg1) 0%, transparent 72%) !important; }
      .bg-orb.orb-b { background: radial-gradient(circle, var(--kdr-bg2) 0%, transparent 72%) !important; }
      body.lite #kdrAmbientOverlay { opacity: 0 !important; }

      .logo-mark, .nav-pill.volt, .btn-primary, .kdr-mabar-btn.primary, .cat-chip.active, .cat-pill.active, .kdr-accent-btn {
        background: var(--kdr-accent) !important;
        color: var(--kdr-accent-ink) !important;
        border-color: transparent !important;
      }
      .nav-pill.volt:hover, .btn-primary:hover, .kdr-mabar-btn.primary:hover, .kdr-accent-btn:hover { filter: brightness(1.07); }
      .accent-line, .logo .dot, .section-eyebrow, .spot-meta, .card-meta, .kdr-code-value { color: var(--kdr-accent) !important; }
      .cat-chip.active, .cat-pill.active { box-shadow: 0 0 22px var(--kdr-accent-glow) !important; }

      /* Blur hanya di permukaan floating glass agar scroll HP ringan */
      #topbar, #spotlightCard, #kdrBottomDock, .kdr-u-card {
        backdrop-filter: blur(var(--kdr-glass-blur)) saturate(145%) !important;
        -webkit-backdrop-filter: blur(var(--kdr-glass-blur)) saturate(145%) !important;
      }
      body.lite #topbar, body.lite #spotlightCard, body.lite #kdrBottomDock, body.lite .kdr-u-card {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      .card, .game-card, .feat-card { background: rgba(11,15,22,var(--kdr-glass-alpha)) !important; }
      .kdr-gp-focus {
        outline: 2.5px solid var(--kdr-accent) !important;
        outline-offset: 3px;
        transform: translateY(-4px) scale(1.02) !important;
      }

      /* Toast */
      #kdrFloatingToast {
        position: fixed; left: 50%; bottom: calc(26px + env(safe-area-inset-bottom));
        transform: translate(-50%, 16px); opacity: 0; pointer-events: none;
        z-index: 10150; max-width: min(92vw, 440px); padding: 10px 16px; border-radius: 999px;
        background: rgba(11,15,22,0.95); color: #f4f5f7; font-size: 12.5px; font-weight: 700;
        border: 1px solid var(--kdr-accent); box-shadow: 0 16px 40px rgba(0,0,0,0.62);
        transition: opacity 0.2s ease, transform 0.22s ease; text-align: center;
      }
      #kdrFloatingToast.tone-err { border-color: #ff4d6d; color: #ffd6de; }
      #kdrFloatingToast.is-visible { opacity: 1; transform: translate(-50%, 0); }
      @media (max-width: 820px) {
        #kdrFloatingToast { bottom: calc(84px + env(safe-area-inset-bottom)); }
      }

      /* Topbar helper pills */
      .kdr-u-chip-btn {
        display: inline-flex; align-items: center; gap: 5px; padding: 7px 10px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.06);
        color: #f4f5f7; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;
      }
      .kdr-u-chip-btn:hover { border-color: var(--kdr-accent); color: var(--kdr-accent); }

      /* Continue Playing Strip */
      #kdrContinueSection { padding-block: 14px 4px; max-width: min(1440px,100%); margin-inline: auto; padding-inline: clamp(16px,3vw,40px); }
      #kdrContinueSection.hidden { display: none !important; }
      .kdr-cont-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; gap: 10px; }
      .kdr-cont-title { font-size: 15px; font-weight: 800; color: #f4f5f7; display: flex; align-items: center; gap: 8px; }
      .kdr-cont-title span { color: var(--kdr-accent); font-family: "JetBrains Mono", monospace; font-size: 11px; }
      .kdr-cont-strip { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 6px; scrollbar-width: none; }
      .kdr-cont-strip::-webkit-scrollbar { display: none; }
      .kdr-cont-card {
        flex: 0 0 214px; display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 14px;
        border: 1px solid rgba(255,255,255,0.11); background: rgba(12,16,24,var(--kdr-glass-alpha));
        color: #f4f5f7; cursor: pointer; text-align: left; transition: transform 0.18s ease, border-color 0.18s ease;
      }
      .kdr-cont-card:hover { transform: translateY(-2px); border-color: var(--kdr-accent); }
      .kdr-cont-card img { width: 52px; height: 42px; object-fit: cover; border-radius: 9px; flex: 0 0 52px; background: #0b1018; }
      .kdr-cont-fb { width: 52px; height: 42px; border-radius: 9px; background: rgba(255,255,255,0.08); display: grid; place-items: center; font-weight: 900; flex: 0 0 52px; font-size: 13px; color: var(--kdr-accent); }
      .kdr-cont-info { min-width: 0; flex: 1 1 auto; }
      .kdr-cont-name { font-size: 12.5px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .kdr-cont-meta { font-size: 10.5px; color: rgba(244,245,247,0.58); font-family: "JetBrains Mono", monospace; }

      /* External white-screen rescue bar */
      #kdrEmbedRescue {
        display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
        padding: 7px 14px; background: rgba(10,14,20,0.92); border-top: 1px solid rgba(255,255,255,0.09);
        font-size: 11.5px; color: rgba(244,245,247,0.74);
      }
      #kdrEmbedRescue.hidden { display: none !important; }
      #kdrEmbedRescue a { color: var(--kdr-accent); font-weight: 800; text-decoration: none; }

      /* Play modal bar compact wrapping + FPS Pill */
      #playModal .modal-btns { flex-wrap: wrap; gap: 6px; }
      #kdrFpsBadge {
        display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 999px;
        font-family: "JetBrains Mono", monospace; font-size: 10.5px; font-weight: 700;
        background: rgba(255,255,255,0.08); color: var(--kdr-accent); border: 1px solid rgba(255,255,255,0.12);
      }
      #kdrFpsBadge.hidden { display: none !important; }

      /* Mini Floating Player */
      html.kdr-mini-active, body.kdr-mini-active { overflow: auto !important; }
      #playModal.kdr-mini {
        position: fixed !important; inset: auto 14px calc(16px + env(safe-area-inset-bottom)) auto !important;
        width: min(340px, calc(100vw - 28px)) !important; height: auto !important; padding: 0 !important;
        background: transparent !important; z-index: 10040 !important; pointer-events: none;
        display: block !important; transition: opacity 0.18s ease;
      }
      body.kdr-modal-open #playModal.kdr-mini { opacity: 0 !important; pointer-events: none !important; visibility: hidden !important; }
      #playModal.kdr-mini #playBackdrop, #playModal.kdr-mini .modal-ctrl, #playModal.kdr-mini #kdrEmbedRescue, #playModal.kdr-mini #extCtrlBar, #playModal.kdr-mini #btnModalFav, #playModal.kdr-mini #btnModalReload, #playModal.kdr-mini #btnModalTheater, #playModal.kdr-mini #btnModalTab, #playModal.kdr-mini #btnModalFull, #playModal.kdr-mini #btnKdrAddPl, #playModal.kdr-mini #modalMeta { display: none !important; }
      #playModal.kdr-mini #modalShell {
        pointer-events: auto; width: 100% !important; max-width: 100% !important; height: auto !important; max-height: none !important;
        border-radius: 16px !important; overflow: hidden !important; transform: none !important; margin: 0 !important;
        border: 1px solid var(--kdr-accent) !important; box-shadow: 0 20px 52px rgba(0,0,0,0.72) !important;
      }
      #playModal.kdr-mini .modal-bar { padding: 6px 8px !important; gap: 6px !important; flex-wrap: nowrap !important; overflow: hidden !important; }
      #playModal.kdr-mini .modal-info { min-width: 0; flex: 1 1 auto; overflow: hidden; display: flex; align-items: center; gap: 6px; }
      #playModal.kdr-mini #modalTitle { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px !important; min-width: 0; }
      #playModal.kdr-mini .modal-btns { flex-wrap: nowrap !important; gap: 4px !important; flex: 0 0 auto; }
      #playModal.kdr-mini .m-btn { padding: 4px 8px !important; font-size: 11px !important; flex-shrink: 0; white-space: nowrap; }
      #playModal.kdr-mini .frame-stage { padding: 0 !important; flex: none !important; min-height: 0 !important; height: 192px !important; }
      #playModal.kdr-mini #frameBox { width: 100% !important; height: 192px !important; min-height: 192px !important; aspect-ratio: auto !important; border-radius: 0 !important; }
      #playModal.kdr-mini #gameFrame { width: 100% !important; height: 100% !important; }
      @media (max-width: 820px) {
        #playModal.kdr-mini { bottom: calc(82px + env(safe-area-inset-bottom)) !important; }
      }

      /* Modals: Command Palette & Profile/Settings */
      .kdr-u-modal {
        position: fixed; inset: 0; z-index: 10090; display: flex; align-items: center; justify-content: center;
        padding: 14px; background: rgba(2,5,9,0.74); backdrop-filter: blur(8px);
      }
      .kdr-u-modal.hidden { display: none !important; }
      .kdr-u-card {
        width: min(620px, 100%); max-height: calc(100dvh - 28px); overflow-y: auto; overscroll-behavior: contain;
        border-radius: 22px; padding: 18px; color: #f4f5f7;
        background: rgba(11,15,22,0.94); border: 1px solid rgba(255,255,255,0.14);
        box-shadow: 0 28px 80px rgba(0,0,0,0.76); display: flex; flex-direction: column; gap: 14px;
      }
      .kdr-u-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .kdr-u-head h3 { margin: 0; font-size: 18px; font-weight: 800; }
      .kdr-u-close {
        width: 34px; height: 34px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.14);
        background: rgba(255,255,255,0.06); color: #f4f5f7; cursor: pointer; font-weight: 800;
      }
      .kdr-cmd-input {
        width: 100%; min-height: 48px; padding: 10px 14px; border-radius: 14px;
        border: 1px solid rgba(255,255,255,0.16); background: rgba(6,9,14,0.96);
        color: #f4f5f7; font-size: 15px; outline: none; box-sizing: border-box;
      }
      .kdr-cmd-input:focus { border-color: var(--kdr-accent); }
      .kdr-cmd-list { display: flex; flex-direction: column; gap: 5px; max-height: 330px; overflow-y: auto; overscroll-behavior: contain; }
      .kdr-cmd-item {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%;
        padding: 10px 12px; border-radius: 12px; border: 1px solid transparent;
        background: rgba(255,255,255,0.04); color: #f4f5f7; cursor: pointer; text-align: left;
      }
      .kdr-cmd-item.active, .kdr-cmd-item:hover { background: rgba(255,255,255,0.10); border-color: var(--kdr-accent); }
      .kdr-cmd-tag { font-size: 10px; font-family: "JetBrains Mono", monospace; padding: 3px 7px; border-radius: 999px; background: rgba(255,255,255,0.09); color: var(--kdr-accent); flex: 0 0 auto; }

      /* Tabs inside Profile Hub */
      .kdr-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
      .kdr-tab {
        padding: 7px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.12);
        background: rgba(255,255,255,0.05); color: rgba(244,245,247,0.78); cursor: pointer; font-size: 12px; font-weight: 700;
      }
      .kdr-tab.active { background: var(--kdr-accent); color: var(--kdr-accent-ink); border-color: transparent; }
      .kdr-u-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .kdr-u-statbox { padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.045); border: 1px solid rgba(255,255,255,0.09); }
      .kdr-u-statbox strong { display: block; font-size: 20px; color: var(--kdr-accent); }
      .kdr-u-statbox span { font-size: 11px; color: rgba(244,245,247,0.65); }
      .kdr-xp-bar { height: 9px; border-radius: 999px; background: rgba(255,255,255,0.09); overflow: hidden; margin-top: 6px; }
      .kdr-xp-fill { height: 100%; background: linear-gradient(90deg, var(--kdr-accent), var(--kdr-accent2)); border-radius: 999px; }
      .kdr-badge-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      .kdr-badge { padding: 10px 8px; border-radius: 12px; text-align: center; background: rgba(255,255,255,0.03); border: 1px dashed rgba(255,255,255,0.12); opacity: 0.45; }
      .kdr-badge.unlocked { opacity: 1; border-style: solid; border-color: var(--kdr-accent); background: rgba(255,255,255,0.06); }
      .kdr-badge .ic { font-size: 20px; }
      .kdr-badge .lb { font-size: 11px; font-weight: 800; margin-top: 3px; }
      .kdr-badge .ds { font-size: 9.5px; color: rgba(244,245,247,0.6); }
      .kdr-theme-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .kdr-theme-opt {
        display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px;
        border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04);
        color: #f4f5f7; cursor: pointer; font-weight: 700; font-size: 12.5px;
      }
      .kdr-theme-opt.active { border-color: var(--kdr-accent); background: rgba(255,255,255,0.09); }
      .kdr-theme-swatch { width: 18px; height: 18px; border-radius: 999px; flex: 0 0 18px; }
      .kdr-slider-row { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: rgba(244,245,247,0.82); }
      .kdr-slider-row input[type="range"] { width: 100%; accent-color: var(--kdr-accent); }
      .kdr-toggle-row { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-radius: 11px; background: rgba(255,255,255,0.04); font-size: 12.5px; cursor: pointer; }
      .kdr-u-btn {
        min-height: 40px; padding: 8px 13px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.14);
        background: rgba(255,255,255,0.07); color: #f4f5f7; font-size: 12.5px; font-weight: 700; cursor: pointer;
      }
      .kdr-u-btn-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .kdr-pl-item { padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.09); display: flex; flex-direction: column; gap: 6px; }
      .kdr-pl-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 800; font-size: 13px; }
      .kdr-pl-games { display: flex; flex-wrap: wrap; gap: 6px; }
      .kdr-pl-chip { display: inline-flex; align-items: center; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden; }
      .kdr-pl-pill { font-size: 11px; padding: 4px 8px; background: transparent; color: #f4f5f7; border: none; cursor: pointer; }
      .kdr-pl-rm { font-size: 11px; padding: 4px 7px; background: rgba(255,77,109,0.18); color: #ff9aa6; border: none; cursor: pointer; }

      /* Mobile Floating Liquid Glass Bottom Dock */
      #kdrBottomDock {
        display: none; position: fixed; left: 50%; bottom: calc(10px + env(safe-area-inset-bottom));
        transform: translateX(-50%); z-index: 900; width: min(94vw, 440px); padding: 6px;
        border-radius: 999px; background: rgba(9,13,19,0.88);
        border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 18px 46px rgba(0,0,0,0.65);
        align-items: center; justify-content: space-around; gap: 4px;
      }
      #kdrBottomDock button {
        flex: 1 1 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 2px; min-height: 48px; border: none; border-radius: 999px; background: transparent;
        color: rgba(244,245,247,0.72); font-size: 10px; font-weight: 700; cursor: pointer; padding: 4px;
      }
      #kdrBottomDock button .di { font-size: 16px; line-height: 1; }
      #kdrBottomDock button.active { background: var(--kdr-accent); color: var(--kdr-accent-ink); }
      #kdrGamepadBanner {
        position: fixed; bottom: calc(74px + env(safe-area-inset-bottom)); left: 14px; z-index: 890;
        padding: 5px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;
        background: rgba(10,14,20,0.92); border: 1px solid var(--kdr-accent); color: var(--kdr-accent);
      }
      #kdrGamepadBanner.hidden { display: none !important; }
      body.kdr-modal-open #kdrBottomDock, body.kdr-modal-open #kdrGamepadBanner { display: none !important; }

      @media (prefers-reduced-motion: reduce) {
        #kdrAmbientOverlay, .kdr-cont-card, #kdrFloatingToast { transition: none !important; }
      }
      @media (max-width: 820px) {
        #kdrBottomDock { display: flex; }
        #btnKdrCmd, #btnKdrProf { display: none !important; }
        body { padding-bottom: calc(84px + env(safe-area-inset-bottom)) !important; }
        .kdr-badge-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (max-width: 520px) {
        .kdr-u-grid2, .kdr-theme-grid { grid-template-columns: minmax(0, 1fr); }
      }
    `;
    document.head.appendChild(s);
  }

  /* ================= THEME ENGINE & AMBIENT ================= */
  function applyTheme() {
    const t = THEMES[cfg.theme] || THEMES.volt;
    const r = document.documentElement.style;
    r.setProperty("--kdr-accent", t.accent);
    r.setProperty("--kdr-accent2", t.accent2);
    r.setProperty("--kdr-accent-glow", t.glow);
    r.setProperty("--kdr-accent-ink", t.ink);
    r.setProperty("--kdr-bg1", t.bg1);
    r.setProperty("--kdr-bg2", t.bg2);
    r.setProperty("--kdr-base", t.base);
    r.setProperty("--kdr-glass-blur", `${clampNum(cfg.blur, 18, 0, 30)}px`);
    r.setProperty("--kdr-glass-alpha", String(clampNum(cfg.alpha, 0.78, 0.4, 0.94)));
    saveJson(STORE_CFG, cfg);
  }
  function ensureAmbientOverlay() {
    if (document.getElementById("kdrAmbientOverlay")) return;
    const ov = document.createElement("div");
    ov.id = "kdrAmbientOverlay";
    ov.setAttribute("aria-hidden", "true");
    document.body.insertBefore(ov, document.body.firstChild);
  }
  function setDynamicGlowFromTitle(title) {
    if (!cfg.ambient || document.body.classList.contains("lite") || !title) {
      document.documentElement.style.setProperty("--kdr-dyn-glow", "transparent");
      return;
    }
    let h = 0; const str = String(title);
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    document.documentElement.style.setProperty("--kdr-dyn-glow", `hsla(${Math.abs(h) % 360}, 82%, 52%, 0.14)`);
  }

  /* ================= CATALOG CACHE & TYPO-TOLERANT SEARCH ================= */
  async function loadCatalogCache() {
    if (location.protocol !== "file:") {
      try {
        const res = await fetch(`./data/games.json?v=${encodeURIComponent(ULTRA_VER)}`, { cache: "no-store" });
        if (res.ok) {
          const j = await res.json();
          const arr = Array.isArray(j) ? j : Array.isArray(j?.games) ? j.games : Array.isArray(j?.items) ? j.items : [];
          catalogCache = arr
            .filter((g) => g && typeof g === "object")
            .map((g, i) => ({
              id: safeGameId(g.id || g.title || g.name || `g-${i}`),
              rawId: String(g.id || `g-${i}`),
              title: String(g.title || g.name || `Game ${i + 1}`),
              category: String(g.category || g.genre || (Array.isArray(g.genres) ? g.genres[0] : "") || "Arcade"),
              thumb: safeImgUrl(g.thumb || g.thumbnail || g.image || g.cover || "")
            }));
        }
      } catch {}
    }
    syncDomCardsIntoCache();
    renderContinueStrip();
  }

  function syncDomCardsIntoCache() {
    const byId = new Map(catalogCache.map((g) => [g.id, g]));
    document.querySelectorAll(CARD_SEL).forEach((el) => {
      const rawId = el.dataset.openId || el.dataset.gameId;
      if (!rawId) return;
      const id = safeGameId(rawId);
      const title = (el.querySelector(".card-title, .feat-title, h3, h4")?.textContent || el.getAttribute("alt") || "").trim();
      const rawThumb = el.matches("img") ? el.getAttribute("src") : el.querySelector("img")?.getAttribute("src") || "";
      const thumb = safeImgUrl(rawThumb);
      const meta = (el.querySelector(".card-meta, .feat-tag")?.textContent || "").trim();
      if (!title) return;
      const prev = byId.get(id);
      if (prev) {
        if (!prev.thumb && thumb) prev.thumb = thumb;
        prev.title = title;
        prev.rawId = rawId;
      } else {
        byId.set(id, { id, rawId, title, category: meta || "ARCADE", thumb });
      }
    });
    catalogCache = Array.from(byId.values());
  }

  function damerauDist(a, b, maxD = 2) {
    if (Math.abs(a.length - b.length) > maxD) return maxD + 1;
    const n = a.length, m = b.length;
    const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 0; i <= n; i++) d[i][0] = i;
    for (let j = 0; j <= m; j++) d[0][j] = j;
    for (let i = 1; i <= n; i++) {
      let rowMin = Infinity;
      for (let j = 1; j <= m; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, d[i - 2][j - 2] + 1);
        }
        d[i][j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxD) return maxD + 1;
    }
    return d[n][m];
  }

  function fuzzyScore(text, query) {
    const t = String(text || "").toLowerCase();
    const q = String(query || "").toLowerCase().trim();
    if (!q) return 1;
    const idx = t.indexOf(q);
    if (idx === 0) return 220;
    if (idx > 0) return Math.max(80, 180 - idx);
    const words = t.split(/[^a-z0-9]+/).filter(Boolean);
    const qWords = q.split(/[^a-z0-9]+/).filter(Boolean);
    if (qWords.length) {
      let total = 0, okAll = true;
      for (const qw of qWords) {
        const maxD = qw.length <= 2 ? 0 : qw.length <= 4 ? 1 : qw.length <= 7 ? 2 : 3;
        let best = 0;
        for (const w of words) {
          if (w.includes(qw)) { best = Math.max(best, 72); continue; }
          if (maxD > 0) {
            const dist = damerauDist(w.slice(0, qw.length + maxD), qw, maxD);
            if (dist <= maxD) best = Math.max(best, 56 - dist * 12);
          }
        }
        if (best <= 0) { okAll = false; break; }
        total += best;
      }
      if (okAll) return total;
    }
    if (q.length <= 2) return 0;
    let qi = 0, score = 0, streak = 0;
    for (let i = 0; i < t.length && qi < q.length; i++) {
      if (t[i] === q[qi]) { qi++; streak++; score += 3 + streak * 2; }
      else streak = 0;
    }
    return qi === q.length ? score : 0;
  }

  function findCardElById(id) {
    const sk = safeGameId(id);
    return Array.from(document.querySelectorAll(CARD_SEL)).find((el) => {
      const eid = el.dataset.openId || el.dataset.gameId || "";
      return eid === id || safeGameId(eid) === sk;
    }) || null;
  }

  function openGameById(id, titleHint = "") {
    playSfx("open");
    setMiniMode(false);
    const direct = findCardElById(id);
    if (direct) { direct.click(); return; }
    const catHit = catalogCache.find((g) => g.id === safeGameId(id) || g.rawId === id);
    const hint = (titleHint || catHit?.title || "").trim();
    const si = document.getElementById("searchInput");
    if (!si || !hint) { toast("Game belum muncul di katalog aktif.", "err"); return; }

    si.value = hint;
    si.dispatchEvent(new Event("input", { bubbles: true }));
    setTimeout(() => {
      const hit = findCardElById(id);
      if (hit) { hit.click(); return; }
      const resetBtn = document.getElementById("btnResetFilter") ||
        Array.from(document.querySelectorAll("#categoryBar button")).find((b) => /semua|all/i.test(b.textContent || ""));
      if (resetBtn) {
        resetBtn.click();
        setTimeout(() => {
          si.value = hint;
          si.dispatchEvent(new Event("input", { bubbles: true }));
          setTimeout(() => {
            const hit2 = findCardElById(id);
            if (hit2) hit2.click();
            else toast("Hasil sudah difilter di katalog — klik kartu gamenya.");
          }, 220);
        }, 120);
      } else {
        toast("Hasil sudah difilter di katalog — klik kartu gamenya.");
      }
    }, 260);
  }

  /* ================= CONTINUE PLAYING STRIP ================= */
  function renderContinueStrip() {
    let sec = document.getElementById("kdrContinueSection");
    const katalog = document.getElementById("katalog");
    if (!katalog) return;
    if (!sec) {
      sec = document.createElement("section");
      sec.id = "kdrContinueSection";
      sec.className = "hidden";
      try { katalog.parentNode?.insertBefore(sec, katalog); } catch { katalog.prepend(sec); }
    }
    const byId = new Map(catalogCache.map((g) => [g.id, g]));
    const fromStats = Object.keys(stats.byGame)
      .filter((id) => hasOwn(stats.byGame, id) && stats.byGame[id]?.lastPlayed > contHiddenAt)
      .sort((a, b) => (stats.byGame[b].lastPlayed || 0) - (stats.byGame[a].lastPlayed || 0))
      .slice(0, 8)
      .map((id) => {
        const meta = stats.byGame[id];
        const g = byId.get(id);
        return { id, title: g?.title || meta.title || id, thumb: safeImgUrl(g?.thumb || ""), sec: meta.sec || 0, plays: meta.plays || 1 };
      });

    let items = fromStats;
    if (!items.length && !contHiddenAt) {
      const hist = readJson(STORE_HIST, []);
      if (Array.isArray(hist) && hist.length) {
        const seen = new Set();
        items = hist.map(extractHistId).filter(Boolean).map(safeGameId).filter((id) => {
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        }).slice(0, 8).map((id) => {
          const meta = hasOwn(stats.byGame, id) ? stats.byGame[id] : {};
          const g = byId.get(id);
          return { id, title: g?.title || meta.title || id, thumb: safeImgUrl(g?.thumb || ""), sec: meta.sec || 0, plays: meta.plays || 1 };
        });
      }
    }

    if (!items.length) { sec.classList.add("hidden"); return; }
    sec.classList.remove("hidden");
    sec.innerHTML = `
      <div class="kdr-cont-head">
        <div class="kdr-cont-title">Lanjutkan Main <span>// ${items.length} TERAKHIR</span></div>
        <button type="button" class="kdr-u-chip-btn" id="btnContClear">Sembunyikan</button>
      </div>
      <div class="kdr-cont-strip">
        ${items.map((it) => `
          <button type="button" class="kdr-cont-card" data-kdr-cont-id="${escAttr(it.id)}" data-kdr-cont-title="${escAttr(it.title)}">
            ${it.thumb ? `<img src="${escAttr(it.thumb)}" alt="${escAttr(it.title)}" loading="lazy" />` : `<div class="kdr-cont-fb">${escHtml(it.title.slice(0, 2).toUpperCase())}</div>`}
            <div class="kdr-cont-info">
              <div class="kdr-cont-name">${escHtml(it.title)}</div>
              <div class="kdr-cont-meta">${it.plays}x · ${escHtml(formatDur(it.sec))}</div>
            </div>
          </button>
        `).join("")}
      </div>
    `;
    sec.querySelector("#btnContClear")?.addEventListener("click", () => {
      contHiddenAt = Date.now();
      renderContinueStrip();
      toast("Baris Lanjutkan Main disembunyikan sementara.");
    });
    sec.querySelectorAll("[data-kdr-cont-id]").forEach((btn) => {
      btn.addEventListener("click", () => openGameById(btn.dataset.kdrContId, btn.dataset.kdrContTitle));
    });
  }

  /* ================= SESSION TRACKER, XP, FPS & WAKELOCK ================= */
  function resolveActiveGame() {
    const title = (document.getElementById("modalTitle")?.textContent || "").trim();
    const lcTitle = title.toLowerCase();
    if (lastClickedCard && (Date.now() - lastClickedCard.ts < 3000)) {
      const clickLc = lastClickedCard.title.toLowerCase();
      if (!lcTitle || lcTitle === "game" || clickLc === lcTitle || lcTitle.includes(clickLc)) {
        return { id: safeGameId(lastClickedCard.id), title: (title && lcTitle !== "game") ? title : lastClickedCard.title };
      }
    }
    const found = catalogCache.find((g) => g.title.toLowerCase() === lcTitle);
    if (found) return { id: safeGameId(found.id), title: found.title };
    return { id: safeGameId(title || "game"), title: title || "Game" };
  }

  function startPlaySession() {
    const g = resolveActiveGame();
    currentGameForPl = g;
    const now = Date.now();
    activeSession = { id: g.id, title: g.title, startedAt: now, lastTickAt: now, secAccum: 0, bonusXpGiven: 0, hidden: document.hidden };

    const tk = todayKey();
    if (stats.lastDay !== tk) {
      stats.streak = stats.lastDay === yesterdayKey() ? (stats.streak || 0) + 1 : 1;
      stats.lastDay = tk;
    }
    if (!stats.openedIds.includes(g.id)) stats.openedIds.push(g.id);
    stats.sessions = (stats.sessions || 0) + 1;
    stats.xp = (stats.xp || 0) + 15;
    if (!hasOwn(stats.byGame, g.id)) stats.byGame[g.id] = { title: g.title, sec: 0, plays: 0, lastPlayed: 0 };
    stats.byGame[g.id].title = g.title;
    stats.byGame[g.id].plays = (stats.byGame[g.id].plays || 0) + 1;
    stats.byGame[g.id].lastPlayed = now;
    contHiddenAt = 0;
    saveJson(STORE_STATS, stats);

    clearInterval(sessionTimer);
    sessionTimer = setInterval(flushPlaySession, 15000);
    if (cfg.wakeLock) requestWakeLock();
    if (cfg.fps) startFps();
    syncEmbedRescue();
  }

  function flushPlaySession() {
    if (!activeSession) return;
    const now = Date.now();
    if (!activeSession.hidden) {
      const delta = Math.min(90, Math.max(0, Math.round((now - activeSession.lastTickAt) / 1000)));
      if (delta > 0) {
        stats.totalSec = (stats.totalSec || 0) + delta;
        if (hasOwn(stats.byGame, activeSession.id)) {
          stats.byGame[activeSession.id].sec = (stats.byGame[activeSession.id].sec || 0) + delta;
        }
        activeSession.secAccum += delta;
        if (activeSession.secAccum >= 15 && activeSession.bonusXpGiven < 240) {
          const chunks = Math.floor(activeSession.secAccum / 15);
          const grant = Math.min(240 - activeSession.bonusXpGiven, chunks * 3);
          stats.xp = (stats.xp || 0) + grant;
          activeSession.bonusXpGiven += grant;
          activeSession.secAccum -= chunks * 15;
        }
        saveJson(STORE_STATS, stats);
      }
    }
    activeSession.lastTickAt = now;
  }

  function finishPlaySession() {
    if (!activeSession) return;
    flushPlaySession();
    clearInterval(sessionTimer);
    sessionTimer = null;
    activeSession = null;
    stopFps();
    releaseWakeLock();
    setMiniMode(false);
    setTimeout(renderContinueStrip, 120);
  }

  async function requestWakeLock() {
    try {
      if ("wakeLock" in navigator && !wakeLockRef && !document.hidden) {
        wakeLockRef = await navigator.wakeLock.request("screen");
        wakeLockRef.addEventListener("release", () => { wakeLockRef = null; });
      }
    } catch {}
  }
  function releaseWakeLock() {
    try { if (wakeLockRef) { wakeLockRef.release(); wakeLockRef = null; } } catch { wakeLockRef = null; }
  }

  function startFps() {
    const b = document.getElementById("kdrFpsBadge");
    if (!b || fpsRafId || document.hidden) return;
    b.classList.remove("hidden");
    fpsFrames = 0; fpsLastTs = performance.now();
    const tick = (now) => {
      if (!activeSession || !cfg.fps || document.hidden) { b.classList.add("hidden"); fpsRafId = null; return; }
      fpsFrames++;
      if (now - fpsLastTs >= 650) {
        b.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsLastTs))} FPS`;
        fpsFrames = 0; fpsLastTs = now;
      }
      fpsRafId = requestAnimationFrame(tick);
    };
    fpsRafId = requestAnimationFrame(tick);
  }
  function stopFps() {
    if (fpsRafId) { cancelAnimationFrame(fpsRafId); fpsRafId = null; }
    document.getElementById("kdrFpsBadge")?.classList.add("hidden");
  }

  function syncModalBodyState() {
    const pm = document.getElementById("playModal");
    const mm = document.getElementById("mabarModal");
    const pmOpen = Boolean(pm && !pm.classList.contains("hidden"));
    const mmOpen = Boolean(mm && !mm.classList.contains("hidden"));
    document.body.classList.toggle("kdr-modal-open", (pmOpen && !isMini) || mmOpen);
    if (pm) pm.setAttribute("aria-modal", isMini ? "false" : "true");
  }

  function setMiniMode(on) {
    const pm = document.getElementById("playModal");
    if (!pm) return;
    isMini = Boolean(on && !pm.classList.contains("hidden"));
    pm.classList.toggle("kdr-mini", isMini);
    document.documentElement.classList.toggle("kdr-mini-active", isMini);
    document.body.classList.toggle("kdr-mini-active", isMini);
    const btn = document.getElementById("btnKdrMini");
    if (btn) btn.textContent = isMini ? "⤢ Buka" : "◳ Mini";
    syncEmbedRescue();
    syncModalBodyState();
  }

  function getRawModalHref() {
    const raw = (document.getElementById("btnModalTab")?.getAttribute("href") || "").trim();
    if (!raw || raw === "#" || /^(about|javascript):/i.test(raw)) return "";
    return raw;
  }

  function syncEmbedRescue() {
    const bar = document.getElementById("kdrEmbedRescue");
    if (!bar) return;
    const raw = getRawModalHref();
    let parsed = null;
    if (raw) { try { parsed = new URL(raw, location.href); } catch {} }
    const isValidHttp = Boolean(parsed && (parsed.protocol === "http:" || parsed.protocol === "https:"));
    const isLocal = !isValidHttp || parsed.origin === location.origin || parsed.pathname.includes("/games/");
    bar.classList.toggle("hidden", !isValidHttp || isLocal || isMini);
    const a = bar.querySelector("a");
    if (a && isValidHttp) a.href = parsed.href;
  }

  function wirePlayModalTools() {
    const modalBar = document.querySelector("#playModal .modal-bar");
    const modalBtns = document.querySelector("#playModal .modal-btns");
    if (modalBar && !document.getElementById("kdrFpsBadge")) {
      const fps = document.createElement("span");
      fps.id = "kdrFpsBadge"; fps.className = "hidden"; fps.textContent = "60 FPS";
      modalBar.querySelector(".modal-info")?.appendChild(fps);
    }
    if (modalBtns && !document.getElementById("btnKdrMini")) {
      const bMini = document.createElement("button");
      bMini.type = "button"; bMini.id = "btnKdrMini"; bMini.className = "m-btn"; bMini.textContent = "◳ Mini";
      bMini.addEventListener("click", () => { playSfx("tap"); setMiniMode(!isMini); });
      modalBtns.insertBefore(bMini, modalBtns.firstChild);

      const bPl = document.createElement("button");
      bPl.type = "button"; bPl.id = "btnKdrAddPl"; bPl.className = "m-btn"; bPl.textContent = "+ Playlist";
      bPl.addEventListener("click", () => openProfileModal("playlist", currentGameForPl || resolveActiveGame()));
      modalBtns.insertBefore(bPl, modalBtns.firstChild);
    }
    document.getElementById("btnModalFull")?.addEventListener("click", () => { if (isMini) setMiniMode(false); }, true);

    const stage = document.querySelector("#playModal .frame-stage");
    if (stage && !document.getElementById("kdrEmbedRescue")) {
      const rescue = document.createElement("div");
      rescue.id = "kdrEmbedRescue"; rescue.className = "hidden";
      rescue.innerHTML = `<span>Layar putih atau ditolak situs game?</span><a href="#" target="_blank" rel="noopener noreferrer">↗ Buka Full Tab</a>`;
      stage.appendChild(rescue);
    }

    const pm = document.getElementById("playModal");
    if (pm && !pm.dataset.kdrObserved) {
      pm.dataset.kdrObserved = "1";
      new MutationObserver(() => {
        const isOpen = !pm.classList.contains("hidden");
        if (isOpen && !wasModalOpen) {
          wasModalOpen = true;
          clearTimeout(modalSyncTimer);
          modalSyncTimer = setTimeout(() => { if (!pm.classList.contains("hidden")) startPlaySession(); }, 80);
        } else if (!isOpen && wasModalOpen) {
          wasModalOpen = false;
          clearTimeout(modalSyncTimer);
          finishPlaySession();
        }
        syncModalBodyState();
      }).observe(pm, { attributes: true, attributeFilter: ["class"] });

      const tabEl = document.getElementById("btnModalTab");
      if (tabEl) {
        new MutationObserver(() => {
          if (!pm.classList.contains("hidden")) syncEmbedRescue();
        }).observe(tabEl, { attributes: true, attributeFilter: ["href"] });
      }
      const titleEl = document.getElementById("modalTitle");
      if (titleEl) {
        new MutationObserver(() => {
          if (pm.classList.contains("hidden") || !activeSession) return;
          clearTimeout(modalSyncTimer);
          modalSyncTimer = setTimeout(() => {
            const newTitle = (titleEl.textContent || "").trim();
            if (!newTitle || newTitle === activeSession?.title) return;
            // Koreksi placeholder "Game" tanpa double XP/play
            if (activeSession.title.toLowerCase() === "game" && newTitle.toLowerCase() !== "game" && (Date.now() - activeSession.startedAt < 2500)) {
              const oldId = activeSession.id;
              const g = resolveActiveGame();
              activeSession.id = g.id;
              activeSession.title = g.title;
              currentGameForPl = g;
              if (oldId === "game" && oldId !== g.id && hasOwn(stats.byGame, "game") && stats.byGame["game"].plays <= 1) {
                delete stats.byGame["game"];
                stats.openedIds = stats.openedIds.filter((x) => x !== "game");
              }
              if (!stats.openedIds.includes(g.id)) stats.openedIds.push(g.id);
              if (!hasOwn(stats.byGame, g.id)) stats.byGame[g.id] = { title: g.title, sec: 0, plays: 0, lastPlayed: 0 };
              stats.byGame[g.id].title = g.title;
              if (oldId !== g.id) stats.byGame[g.id].plays = (stats.byGame[g.id].plays || 0) + 1;
              stats.byGame[g.id].lastPlayed = Date.now();
              saveJson(STORE_STATS, stats);
              return;
            }
            if (isMini) setMiniMode(false);
            flushPlaySession();
            startPlaySession();
          }, 90);
        }).observe(titleEl, { childList: true, characterData: true, subtree: true });
      }
    }

    const mm = document.getElementById("mabarModal");
    if (mm && !mm.dataset.kdrObserved) {
      mm.dataset.kdrObserved = "1";
      new MutationObserver(syncModalBodyState).observe(mm, { attributes: true, attributeFilter: ["class"] });
    }
    syncModalBodyState();
  }

  /* ================= COMMAND PALETTE (Ctrl + K) ================= */
  function ensureCmdModal() {
    let m = document.getElementById("kdrCmdModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "kdrCmdModal"; m.className = "kdr-u-modal hidden";
    m.setAttribute("data-lenis-prevent", "");
    m.innerHTML = `
      <div class="kdr-u-card" role="dialog" aria-modal="true" aria-label="Command Palette" data-lenis-prevent>
        <div class="kdr-u-head">
          <h3>Command Palette <span style="font-size:12px;color:var(--kdr-accent);font-family:monospace;">Ctrl+K</span></h3>
          <button type="button" class="kdr-u-close" id="kdrCmdClose" aria-label="Tutup">✕</button>
        </div>
        <input id="kdrCmdInput" class="kdr-cmd-input" type="text" placeholder="Cari game (typo aman) atau ketik >acak, >mabar, >tema, >profil..." autocomplete="off" />
        <div id="kdrCmdList" class="kdr-cmd-list" data-lenis-prevent></div>
      </div>
    `;
    document.body.appendChild(m);
    m.addEventListener("click", (e) => { if (e.target === m || e.target.id === "kdrCmdClose") closeCmd(); });
    const inp = m.querySelector("#kdrCmdInput");
    inp.addEventListener("input", () => {
      clearTimeout(cmdDebounceTimer);
      cmdDebounceTimer = setTimeout(() => { cmdDebounceTimer = null; renderCmdList(inp.value); }, 60);
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { if (!cmdResults.length) return; e.preventDefault(); cmdIndex = Math.min(cmdResults.length - 1, cmdIndex + 1); highlightCmd(); playSfx("nav"); }
      else if (e.key === "ArrowUp") { if (!cmdResults.length) return; e.preventDefault(); cmdIndex = Math.max(0, cmdIndex - 1); highlightCmd(); playSfx("nav"); }
      else if (e.key === "Enter") {
        if (cmdDebounceTimer) { clearTimeout(cmdDebounceTimer); cmdDebounceTimer = null; renderCmdList(inp.value); }
        if (!cmdResults.length) return;
        e.preventDefault();
        cmdResults[cmdIndex]?.run();
      }
    });
    return m;
  }

  function renderCmdList(raw) {
    const q = String(raw || "").trim();
    const listEl = document.getElementById("kdrCmdList");
    if (!listEl) return;
    const actions = [
      { label: "Acak Game", tag: ">acak", run: () => { closeCmd(); lastClickedCard = null; document.getElementById("btnRandom")?.click(); } },
      { label: "Buka Lobi Mabar", tag: ">mabar", run: () => { closeCmd(); document.getElementById("btnMabar")?.click(); } },
      { label: "Profil Gamer & Badge", tag: ">profil", run: () => { closeCmd(); openProfileModal("profil"); } },
      { label: "Ganti Tema Liquid Glass", tag: ">tema", run: () => { closeCmd(); openProfileModal("tema"); } },
      { label: "Playlist Custom", tag: ">playlist", run: () => { closeCmd(); openProfileModal("playlist"); } },
      { label: "Export / Import Backup Save", tag: ">backup", run: () => { closeCmd(); openProfileModal("backup"); } },
      { label: "Toggle FX On / Lite", tag: ">fx", run: () => { closeCmd(); document.getElementById("btnVisual")?.click(); } },
      { label: "Buka Favorit Saya", tag: ">favorit", run: () => { closeCmd(); syncDockActive("fav"); document.getElementById("btnFavorites")?.click(); } },
      { label: "Buka Riwayat Main", tag: ">riwayat", run: () => { closeCmd(); document.getElementById("btnHistory")?.click(); } },
      { label: "Kembali ke Atas", tag: ">top", run: () => { closeCmd(); window.scrollTo({ top: 0, behavior: "smooth" }); } }
    ];
    let out = [];
    if (q.startsWith(">")) {
      const k = q.slice(1).toLowerCase();
      out = actions.filter((a) => !k || a.label.toLowerCase().includes(k) || a.tag.includes(k));
    } else {
      const matchedActions = q ? actions.filter((a) => fuzzyScore(a.label, q) > 0 || a.tag.includes(q.toLowerCase())) : actions.slice(0, 5);
      const matchedGames = catalogCache
        .map((g) => ({ g, sc: fuzzyScore(`${g.title} ${g.category}`, q) }))
        .filter((x) => x.sc > 0)
        .sort((a, b) => b.sc - a.sc)
        .slice(0, q ? 14 : 6)
        .map(({ g }) => ({ label: g.title, tag: g.category || "GAME", run: () => { closeCmd(); openGameById(g.rawId || g.id, g.title); } }));
      out = [...matchedGames, ...matchedActions];
    }
    cmdResults = out; cmdIndex = 0;
    listEl.innerHTML = out.length
      ? out.map((r, i) => `<button type="button" class="kdr-cmd-item${i === 0 ? " active" : ""}" data-cmd-i="${i}"><span>${escHtml(r.label)}</span><span class="kdr-cmd-tag">${escHtml(r.tag)}</span></button>`).join("")
      : `<div style="padding:14px;text-align:center;color:rgba(244,245,247,0.55);font-size:13px;">Tidak ada perintah atau game yang cocok.</div>`;
    listEl.querySelectorAll("[data-cmd-i]").forEach((btn) => {
      btn.addEventListener("click", () => cmdResults[Number(btn.dataset.cmdI)]?.run());
    });
  }
  function highlightCmd() {
    document.querySelectorAll("#kdrCmdList .kdr-cmd-item").forEach((el, i) => {
      el.classList.toggle("active", i === cmdIndex);
      if (i === cmdIndex) el.scrollIntoView({ block: "nearest" });
    });
  }
  function openCmd() {
    exitFullscreenIfActive();
    document.getElementById("kdrProfileModal")?.classList.add("hidden");
    syncDomCardsIntoCache();
    playSfx("tap");
    const m = ensureCmdModal();
    m.classList.remove("hidden");
    const inp = m.querySelector("#kdrCmdInput");
    inp.value = "";
    renderCmdList("");
    setTimeout(() => inp.focus(), 30);
  }
  function closeCmd() {
    clearTimeout(cmdDebounceTimer);
    cmdDebounceTimer = null;
    document.getElementById("kdrCmdModal")?.classList.add("hidden");
  }

  /* ================= PROFILE / THEME / PLAYLIST / BACKUP / GAMER CARD ================= */
  function ensureProfileModal() {
    let m = document.getElementById("kdrProfileModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "kdrProfileModal"; m.className = "kdr-u-modal hidden";
    m.setAttribute("data-lenis-prevent", "");
    m.innerHTML = `
      <div class="kdr-u-card" role="dialog" aria-modal="true" aria-label="Profil & Pengaturan" data-lenis-prevent>
        <div class="kdr-u-head">
          <h3>Hub Gamer &amp; Tema</h3>
          <button type="button" class="kdr-u-close" id="kdrProfClose" aria-label="Tutup">✕</button>
        </div>
        <div class="kdr-tabs">
          <button type="button" class="kdr-tab" data-tab="profil">Profil &amp; Badge</button>
          <button type="button" class="kdr-tab" data-tab="tema">Tema &amp; FX</button>
          <button type="button" class="kdr-tab" data-tab="playlist">Playlist</button>
          <button type="button" class="kdr-tab" data-tab="backup">Backup Save</button>
        </div>
        <div id="kdrProfBody"></div>
      </div>
    `;
    document.body.appendChild(m);
    m.addEventListener("click", (e) => {
      if (e.target === m || e.target.id === "kdrProfClose") m.classList.add("hidden");
      const tab = e.target.closest(".kdr-tab");
      if (tab) { playSfx("tap"); renderProfileTab(tab.dataset.tab); }
    });
    return m;
  }

  function openProfileModal(tab = "profil", gameToAdd = null) {
    exitFullscreenIfActive();
    closeCmd();
    syncDomCardsIntoCache();
    playSfx("tap");
    const m = ensureProfileModal();
    m.dataset.addGameId = gameToAdd?.id ? safeGameId(gameToAdd.id) : "";
    m.dataset.addGameTitle = gameToAdd?.title || "";
    m.classList.remove("hidden");
    renderProfileTab(tab);
  }

  function renderProfileTab(tab) {
    const m = ensureProfileModal();
    m.querySelectorAll(".kdr-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    const body = m.querySelector("#kdrProfBody");
    const nick = (localStorage.getItem(STORE_NICK) || "Player KADRA").trim();
    if (tab === "profil") {
      const lvl = getLevel(stats.xp);
      const rg = getLevelRange(lvl);
      const pct = Math.min(100, Math.round(((stats.xp - rg.cur) / Math.max(1, rg.next - rg.cur)) * 100));
      const badges = getBadges();
      body.innerHTML = `
        <div class="kdr-u-statbox" style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong style="font-size:17px;">${escHtml(nick)} · LVL ${lvl}</strong>
            <span style="font-family:monospace;font-size:11px;color:var(--kdr-accent);">${stats.xp} XP (${pct}%)</span>
          </div>
          <div class="kdr-xp-bar"><div class="kdr-xp-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="kdr-u-grid2" style="margin-bottom:12px;">
          <div class="kdr-u-statbox"><strong>${escHtml(formatDur(stats.totalSec))}</strong><span>Total Durasi Main</span></div>
          <div class="kdr-u-statbox"><strong>${stats.streak || 0} Hari</strong><span>Streak Harian</span></div>
          <div class="kdr-u-statbox"><strong>${stats.sessions || 0}x</strong><span>Total Sesi Main</span></div>
          <div class="kdr-u-statbox"><strong>${stats.openedIds.length}</strong><span>Game Berbeda Dicoba</span></div>
        </div>
        <div style="font-size:12px;font-weight:800;margin-bottom:6px;">Badge Pencapaian</div>
        <div class="kdr-badge-grid" style="margin-bottom:12px;">
          ${badges.map((b) => `<div class="kdr-badge${b.ok ? " unlocked" : ""}"><div class="ic">${b.icon}</div><div class="lb">${escHtml(b.label)}</div><div class="ds">${escHtml(b.desc)}</div></div>`).join("")}
        </div>
        <div class="kdr-u-btn-row">
          <button type="button" class="kdr-u-btn kdr-accent-btn" id="btnGenGamerCard">🖼️ Bagikan Kartu Gamer (PNG)</button>
        </div>
      `;
      body.querySelector("#btnGenGamerCard")?.addEventListener("click", generateGamerCard);
    } else if (tab === "tema") {
      body.innerHTML = `
        <div style="font-size:12px;font-weight:800;margin-bottom:8px;">Preset Tema Liquid Glass</div>
        <div class="kdr-theme-grid" style="margin-bottom:12px;">
          ${Object.entries(THEMES).map(([k, t]) => `<button type="button" class="kdr-theme-opt${cfg.theme === k ? " active" : ""}" data-set-theme="${k}"><span class="kdr-theme-swatch" style="background:${t.accent}"></span><span>${escHtml(t.name)}</span></button>`).join("")}
        </div>
        <div class="kdr-slider-row" style="margin-bottom:10px;">
          <span>Tingkat Blur Kaca: <b id="lblBlur">${cfg.blur}px</b></span>
          <input type="range" id="rngBlur" min="0" max="30" value="${cfg.blur}" />
        </div>
        <div class="kdr-slider-row" style="margin-bottom:12px;">
          <span>Opasitas Kartu: <b id="lblAlpha">${Math.round(cfg.alpha * 100)}%</b></span>
          <input type="range" id="rngAlpha" min="40" max="94" value="${Math.round(cfg.alpha * 100)}" />
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <label class="kdr-toggle-row"><span>Micro-SFX Web Audio (0 KB)</span><input type="checkbox" id="chkSfx" ${cfg.sfx ? "checked" : ""} /></label>
          <label class="kdr-toggle-row"><span>Cahaya Ambient Dinamis</span><input type="checkbox" id="chkAmbient" ${cfg.ambient ? "checked" : ""} /></label>
          <label class="kdr-toggle-row"><span>Tampilkan FPS Monitor di Game</span><input type="checkbox" id="chkFps" ${cfg.fps ? "checked" : ""} /></label>
          <label class="kdr-toggle-row"><span>Screen Wake Lock (HP tak mati)</span><input type="checkbox" id="chkWake" ${cfg.wakeLock ? "checked" : ""} /></label>
          <label class="kdr-toggle-row"><span>Mode Navigasi Stik (Gamepad API)</span><input type="checkbox" id="chkGamepad" ${cfg.gamepad ? "checked" : ""} /></label>
        </div>
      `;
      body.querySelectorAll("[data-set-theme]").forEach((btn) => {
        btn.addEventListener("click", () => { cfg.theme = btn.dataset.setTheme; applyTheme(); playSfx("ok"); renderProfileTab("tema"); });
      });
      body.querySelector("#rngBlur")?.addEventListener("input", (e) => { cfg.blur = clampNum(e.target.value, 18, 0, 30); body.querySelector("#lblBlur").textContent = `${cfg.blur}px`; applyTheme(); });
      body.querySelector("#rngAlpha")?.addEventListener("input", (e) => { cfg.alpha = clampNum(Number(e.target.value) / 100, 0.78, 0.4, 0.94); body.querySelector("#lblAlpha").textContent = `${e.target.value}%`; applyTheme(); });
      body.querySelector("#chkSfx")?.addEventListener("change", (e) => { cfg.sfx = e.target.checked; applyTheme(); if (cfg.sfx) playSfx("ok"); });
      body.querySelector("#chkAmbient")?.addEventListener("change", (e) => { cfg.ambient = e.target.checked; applyTheme(); if (!cfg.ambient) setDynamicGlowFromTitle(""); });
      body.querySelector("#chkFps")?.addEventListener("change", (e) => { cfg.fps = e.target.checked; applyTheme(); if (activeSession && cfg.fps) startFps(); else if (!cfg.fps) stopFps(); });
      body.querySelector("#chkWake")?.addEventListener("change", (e) => { cfg.wakeLock = e.target.checked; applyTheme(); if (activeSession && cfg.wakeLock) requestWakeLock(); else if (!cfg.wakeLock) releaseWakeLock(); });
      body.querySelector("#chkGamepad")?.addEventListener("change", (e) => {
        cfg.gamepad = e.target.checked; applyTheme();
        if (!cfg.gamepad) document.querySelectorAll(".kdr-gp-focus").forEach((el) => el.classList.remove("kdr-gp-focus"));
      });
    } else if (tab === "playlist") {
      const addId = m.dataset.addGameId;
      const addTitle = m.dataset.addGameTitle;
      const byId = new Map(catalogCache.map((g) => [g.id, g.title]));
      body.innerHTML = `
        ${addId ? `<div class="kdr-u-statbox" style="margin-bottom:10px;border-color:var(--kdr-accent);font-size:12px;">Menambahkan: <b>${escHtml(addTitle || addId)}</b> — klik <b>+ Masukkan</b> di playlist tujuan.</div>` : ""}
        <div style="display:flex;gap:8px;margin-bottom:12px;">
          <input id="inpNewPl" class="kdr-cmd-input" style="min-height:40px;font-size:13px;" type="text" maxlength="26" placeholder="Nama playlist baru (contoh: FPS Santai)" />
          <button type="button" class="kdr-u-btn kdr-accent-btn" id="btnAddPl">+ Buat</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${playlists.length ? playlists.map((pl) => {
            const exists = addId && pl.ids.includes(addId);
            return `
            <div class="kdr-pl-item">
              <div class="kdr-pl-head">
                <span>${escHtml(pl.name)} (${pl.ids.length})</span>
                <div style="display:flex;gap:6px;">
                  ${addId ? `<button type="button" class="kdr-u-btn" style="min-height:30px;padding:4px 8px;font-size:11px;" data-pl-add="${escAttr(pl.id)}">${exists ? "✓ Ada" : "+ Masukkan"}</button>` : ""}
                  <button type="button" class="kdr-u-btn" style="min-height:30px;padding:4px 8px;font-size:11px;color:#ff9aa6;" data-pl-del="${escAttr(pl.id)}">Hapus</button>
                </div>
              </div>
              <div class="kdr-pl-games">
                ${pl.ids.length ? pl.ids.map((id) => {
                  const lbl = byId.get(id) || (hasOwn(stats.byGame, id) ? stats.byGame[id].title : id);
                  return `<span class="kdr-pl-chip"><button type="button" class="kdr-pl-pill" data-pl-open="${escAttr(id)}" data-pl-title="${escAttr(lbl)}">▶ ${escHtml(lbl)}</button><button type="button" class="kdr-pl-rm" title="Keluarkan" data-pl-rm="${escAttr(pl.id)}" data-pl-rmid="${escAttr(id)}">×</button></span>`;
                }).join("") : `<span style="font-size:11px;color:rgba(244,245,247,0.48);">Belum ada game di playlist ini.</span>`}
              </div>
            </div>`;
          }).join("") : `<div style="font-size:12.5px;color:rgba(244,245,247,0.55);text-align:center;padding:12px;">Belum ada playlist. Buat di atas!</div>`}
        </div>
      `;
      const addPl = () => {
        const name = (body.querySelector("#inpNewPl")?.value || "").trim().slice(0, 26);
        if (!name) return;
        playlists.unshift({ id: `pl-${Date.now()}`, name, ids: addId ? [addId] : [] });
        saveJson(STORE_LISTS, playlists); playSfx("ok"); renderProfileTab("playlist");
      };
      body.querySelector("#btnAddPl")?.addEventListener("click", addPl);
      body.querySelector("#inpNewPl")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addPl(); } });
      body.querySelectorAll("[data-pl-add]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const pl = playlists.find((p) => p.id === btn.dataset.plAdd);
          if (!pl || !addId) return;
          if (pl.ids.includes(addId)) { toast(`Sudah ada di ${pl.name}.`); return; }
          pl.ids.push(addId); saveJson(STORE_LISTS, playlists); toast(`Ditambahkan ke ${pl.name}!`); playSfx("ok"); renderProfileTab("playlist");
        });
      });
      body.querySelectorAll("[data-pl-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          playlists = playlists.filter((p) => p.id !== btn.dataset.plDel);
          saveJson(STORE_LISTS, playlists); renderProfileTab("playlist");
        });
      });
      body.querySelectorAll("[data-pl-rm]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const pl = playlists.find((p) => p.id === btn.dataset.plRm);
          if (!pl) return;
          pl.ids = pl.ids.filter((x) => x !== btn.dataset.plRmid);
          saveJson(STORE_LISTS, playlists); renderProfileTab("playlist");
        });
      });
      body.querySelectorAll("[data-pl-open]").forEach((btn) => {
        btn.addEventListener("click", () => { m.classList.add("hidden"); openGameById(btn.dataset.plOpen, btn.dataset.plTitle); });
      });
    } else if (tab === "backup") {
      body.innerHTML = `
        <p style="margin:0 0 12px;font-size:12.5px;color:rgba(244,245,247,0.75);line-height:1.5;">
          Semua data profil, XP, favorit, riwayat, playlist, dan tema disimpan lokal di browser. Simpan file backup <code>.json</code> sebelum pindah HP/laptop atau hapus cache.
        </p>
        <div class="kdr-u-btn-row">
          <button type="button" class="kdr-u-btn kdr-accent-btn" id="btnExportSave">⬇ Export Backup (.json)</button>
          <label class="kdr-u-btn" style="display:inline-flex;align-items:center;cursor:pointer;">
            ⬆ Import Backup (.json)
            <input type="file" id="inpImportSave" accept=".json,application/json" style="display:none;" />
          </label>
        </div>
      `;
      body.querySelector("#btnExportSave")?.addEventListener("click", () => {
        const payload = {
          app: "KADRA. Arcade", ver: ULTRA_VER, exportedAt: new Date().toISOString(),
          cfg, stats, playlists,
          favorites: getFavList(), history: readJson(STORE_HIST, []),
          nick: localStorage.getItem(STORE_NICK) || ""
        };
        triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `kadra-backup-${todayKey()}.json`);
        playSfx("ok"); toast("Backup berhasil didownload!");
      });
      body.querySelector("#inpImportSave")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const data = JSON.parse(await file.text());
          if (!data || typeof data !== "object") throw new Error("invalid");
          if (data.cfg) { Object.assign(cfg, sanitizeCfg(data.cfg)); applyTheme(); }
          if (data.stats) { Object.assign(stats, sanitizeStats(data.stats)); saveJson(STORE_STATS, stats); }
          if (Array.isArray(data.playlists)) { playlists = sanitizePlaylists(data.playlists); saveJson(STORE_LISTS, playlists); }
          if (Array.isArray(data.favorites)) saveJson(STORE_FAV, data.favorites.filter((x) => typeof x === "string" || typeof x === "number").slice(0, 1000));
          if (Array.isArray(data.history)) saveJson(STORE_HIST, data.history.slice(0, 500));
          if (typeof data.nick === "string" && data.nick.trim()) localStorage.setItem(STORE_NICK, data.nick.trim().slice(0, 18));
          contHiddenAt = 0;
          renderContinueStrip();
          playSfx("ok");
          toast("Backup berhasil dipulihkan! Refresh halaman untuk sinkron penuh.");
        } catch {
          toast("File backup tidak valid atau rusak.", "err");
        } finally {
          e.target.value = "";
        }
      });
    }
  }

  function generateGamerCard() {
    const t = THEMES[cfg.theme] || THEMES.volt;
    const nick = (localStorage.getItem(STORE_NICK) || "PLAYER KADRA").trim().slice(0, 18);
    const lvl = getLevel(stats.xp);
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 600;
    const ctx = c.getContext("2d");
    if (!ctx) return toast("Canvas tidak didukung di browser ini.", "err");
    ctx.scale(1.5, 1.5);
    const g = ctx.createLinearGradient(0, 0, 720, 400);
    g.addColorStop(0, "#0b1118"); g.addColorStop(1, t.base);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 720, 400);
    const glow = ctx.createRadialGradient(600, 80, 10, 600, 80, 260);
    glow.addColorStop(0, t.glow); glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 720, 400);
    ctx.strokeStyle = t.accent; ctx.lineWidth = 3; ctx.strokeRect(20, 20, 680, 360);
    ctx.fillStyle = t.accent; ctx.font = "bold 22px monospace"; ctx.fillText("KADRA. ARCADE // GAMER CARD", 48, 68, 624);
    ctx.fillStyle = "#f4f5f7"; ctx.font = "bold 46px sans-serif"; ctx.fillText(nick, 48, 140, 624);
    ctx.fillStyle = t.accent; ctx.font = "bold 26px monospace"; ctx.fillText(`LEVEL ${lvl}  ·  ${stats.xp} XP`, 48, 186, 624);
    ctx.fillStyle = "rgba(255,255,255,0.88)"; ctx.font = "bold 20px sans-serif";
    ctx.fillText(`Durasi Main : ${formatDur(stats.totalSec)}`, 48, 250, 624);
    ctx.fillText(`Game Dicoba : ${stats.openedIds.length} Judul`, 48, 286, 624);
    ctx.fillText(`Streak      : ${stats.streak || 0} Hari`, 48, 322, 624);
    ctx.fillStyle = "rgba(255,255,255,0.48)"; ctx.font = "16px monospace";
    ctx.fillText("moontonalok50-sketch.github.io/kadra-arcade", 48, 360, 624);
    c.toBlob(async (blob) => {
      if (!blob) return toast("Gagal membuat gambar.", "err");
      try {
        const file = new File([blob], "kadra-gamer-card.png", { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: "Kartu Gamer KADRA. Arcade", files: [file] });
          return;
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
      triggerDownload(blob, "kadra-gamer-card.png");
      toast("Kartu Gamer PNG tersimpan!");
    }, "image/png");
  }

  /* ================= GAMEPAD API (2D Spatial Row Navigation) ================= */
  function findSpatialRowNeighbor(cards, idx, dir) {
    if (!cards.length) return -1;
    if (idx < 0) return 0;
    if (dir === "left") return Math.max(0, idx - 1);
    if (dir === "right") return Math.min(cards.length - 1, idx + 1);
    const cur = cards[idx].getBoundingClientRect();
    const curCx = cur.left + cur.width / 2;
    const isUp = dir === "up";
    const candidates = [];
    for (let i = 0; i < cards.length; i++) {
      if (i === idx) continue;
      const r = cards[i].getBoundingClientRect();
      const cy = r.top + r.height / 2;
      if (isUp ? cy < cur.top - 4 : cy > cur.bottom + 4) {
        const dy = isUp ? (cur.top - cy) : (cy - cur.bottom);
        candidates.push({ i, dy, dx: Math.abs((r.left + r.width / 2) - curCx) });
      }
    }
    if (!candidates.length) return idx;
    candidates.sort((a, b) => a.dy - b.dy);
    const closestRowDy = candidates[0].dy;
    const sameRow = candidates.filter((c) => Math.abs(c.dy - closestRowDy) < 36);
    sameRow.sort((a, b) => a.dx - b.dx);
    return sameRow[0].i;
  }

  function initGamepad() {
    const banner = document.createElement("div");
    banner.id = "kdrGamepadBanner"; banner.className = "hidden";
    banner.textContent = "🎮 Stik Aktif (D-Pad · A Buka · B Tutup · Y Cari)";
    document.body.appendChild(banner);
    const clearFocus = () => document.querySelectorAll(".kdr-gp-focus").forEach((el) => el.classList.remove("kdr-gp-focus"));

    const poll = (now) => {
      let pads = [];
      try { pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : []; } catch { pads = []; }
      if (!pads.length) { banner.classList.add("hidden"); clearFocus(); gpRafId = null; gpPrevBtns = []; return; }

      const gp = pads[0];
      const justPressed = (i) => Boolean(gp.buttons[i]?.pressed) && !gpPrevBtns[i];
      const pm = document.getElementById("playModal");
      const playingFull = Boolean(pm && !pm.classList.contains("hidden") && !isMini);
      const mmOpen = Boolean(document.getElementById("mabarModal") && !document.getElementById("mabarModal").classList.contains("hidden"));
      const cmdOpen = Boolean(document.getElementById("kdrCmdModal") && !document.getElementById("kdrCmdModal").classList.contains("hidden"));
      const profOpen = Boolean(document.getElementById("kdrProfileModal") && !document.getElementById("kdrProfileModal").classList.contains("hidden"));

      banner.classList.toggle("hidden", !cfg.gamepad || playingFull || mmOpen);
      if (!cfg.gamepad || playingFull || mmOpen) clearFocus();

      if (cfg.gamepad && !document.hidden && !playingFull) {
        if (justPressed(1)) {
          if (cmdOpen) closeCmd();
          else if (profOpen) document.getElementById("kdrProfileModal").classList.add("hidden");
          else if (mmOpen) document.getElementById("btnCloseMabar")?.click();
        } else if (!mmOpen && !cmdOpen && !profOpen) {
          const cards = Array.from(document.querySelectorAll(CARD_SEL)).filter((el) => el.getClientRects().length > 0);
          if (gpFocusIdx >= cards.length) gpFocusIdx = cards.length - 1;
          const axX = gp.axes[0] || 0, axY = gp.axes[1] || 0;
          const dir = (gp.buttons[14]?.pressed || axX < -0.6) ? "left"
            : (gp.buttons[15]?.pressed || axX > 0.6) ? "right"
            : (gp.buttons[12]?.pressed || axY < -0.6) ? "up"
            : (gp.buttons[13]?.pressed || axY > 0.6) ? "down" : "";
          if (dir && cards.length && now - gpLastMove > 180) {
            gpLastMove = now; clearFocus();
            gpFocusIdx = findSpatialRowNeighbor(cards, gpFocusIdx, dir);
            cards[gpFocusIdx].classList.add("kdr-gp-focus");
            cards[gpFocusIdx].scrollIntoView({ behavior: "smooth", block: "center" });
            playSfx("nav");
          } else if (justPressed(0) && gpFocusIdx >= 0 && cards[gpFocusIdx]) {
            cards[gpFocusIdx].click();
          } else if (justPressed(3)) {
            openCmd();
          }
        }
      }
      gpPrevBtns = gp.buttons.map((b) => Boolean(b?.pressed));
      gpRafId = requestAnimationFrame(poll);
    };

    const startIfReady = () => {
      try {
        const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
        if (pads.length && !gpRafId) gpRafId = requestAnimationFrame(poll);
      } catch {}
    };
    window.addEventListener("gamepadconnected", () => { toast("🎮 Gamepad terhubung!"); startIfReady(); });
    window.addEventListener("gamepaddisconnected", () => {
      try {
        const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
        if (!pads.length) { banner.classList.add("hidden"); clearFocus(); gpPrevBtns = []; }
      } catch {}
    });
    startIfReady();
  }

  /* ================= TOPBAR BUTTONS & MOBILE DOCK ================= */
  function syncDockActive(key) {
    document.querySelectorAll("#kdrBottomDock button").forEach((x) => x.classList.toggle("active", x.dataset.d === key));
  }

  function injectNavigation() {
    const topNav = document.querySelector("#topbar .top-actions");
    if (topNav && !document.getElementById("btnKdrCmd")) {
      const bc = document.createElement("button");
      bc.type = "button"; bc.id = "btnKdrCmd"; bc.className = "kdr-u-chip-btn"; bc.textContent = "⌘ Cari";
      bc.title = "Command Palette (Ctrl+K)";
      bc.addEventListener("click", openCmd);
      topNav.insertBefore(bc, topNav.firstChild);

      const bp = document.createElement("button");
      bp.type = "button"; bp.id = "btnKdrProf"; bp.className = "kdr-u-chip-btn"; bp.textContent = "★ Hub";
      bp.title = "Profil, Tema, Playlist & Backup";
      bp.addEventListener("click", () => openProfileModal("profil"));
      topNav.appendChild(bp);
    }
    if (!document.getElementById("kdrBottomDock")) {
      const dock = document.createElement("nav");
      dock.id = "kdrBottomDock"; dock.setAttribute("aria-label", "Navigasi bawah");
      dock.innerHTML = `
        <button type="button" data-d="home" class="active"><span class="di">⌂</span><span>Home</span></button>
        <button type="button" data-d="cmd"><span class="di">⌕</span><span>Cari</span></button>
        <button type="button" data-d="mabar"><span class="di">◎</span><span>Mabar</span></button>
        <button type="button" data-d="fav"><span class="di">♥</span><span>Favorit</span></button>
        <button type="button" data-d="prof"><span class="di">★</span><span>Hub</span></button>
      `;
      document.body.appendChild(dock);
      dock.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        playSfx("tap");
        const act = b.dataset.d;
        if (act === "home" || act === "fav") syncDockActive(act);
        if (act === "home") { document.getElementById("logoHome")?.click(); window.scrollTo({ top: 0, behavior: "smooth" }); }
        else if (act === "cmd") openCmd();
        else if (act === "mabar") document.getElementById("btnMabar")?.click();
        else if (act === "fav") document.getElementById("btnFavorites")?.click();
        else if (act === "prof") openProfileModal("profil");
      });
    }
    document.getElementById("logoHome")?.addEventListener("click", () => syncDockActive("home"));
    document.getElementById("btnResetFilter")?.addEventListener("click", () => syncDockActive("home"));
    document.getElementById("btnFavorites")?.addEventListener("click", () => syncDockActive("fav"));
  }

  /* ================= OBSERVE DYNAMIC CATALOG RENDER ================= */
  function observeCatalogRender() {
    const schedule = () => {
      clearTimeout(domSyncTimer);
      domSyncTimer = setTimeout(() => { syncDomCardsIntoCache(); renderContinueStrip(); }, 250);
    };
    ["featuredStrip", "gameGrid"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(schedule).observe(el, { childList: true });
    });
  }

  /* ================= PWA REGISTER (On Load agar Hero tak terlambat) ================= */
  function registerSw() {
    if (!("serviceWorker" in navigator)) return;
    if (!(location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) return;
    const go = () => navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {});
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
  }

  /* ================= BOOT ================= */
  function boot() {
    injectStyles();
    ensureAmbientOverlay();
    applyTheme();
    injectNavigation();
    wirePlayModalTools();
    observeCatalogRender();
    initGamepad();
    loadCatalogCache();
    registerSw();

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const cmd = document.getElementById("kdrCmdModal");
        if (cmd && !cmd.classList.contains("hidden")) {
          e.preventDefault(); e.stopImmediatePropagation(); closeCmd(); return;
        }
        const prof = document.getElementById("kdrProfileModal");
        if (prof && !prof.classList.contains("hidden")) {
          e.preventDefault(); e.stopImmediatePropagation(); prof.classList.add("hidden"); return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (document.getElementById("kdrCmdModal")?.classList.contains("hidden") !== false) openCmd();
        else closeCmd();
      }
    }, true);

    document.addEventListener("click", (e) => {
      const card = e.target.closest(CARD_SEL);
      if (card) {
        const id = card.dataset.openId || card.dataset.gameId;
        if (id) {
          const title = (card.querySelector(".card-title, .feat-title, h3, h4")?.textContent || id).trim();
          lastClickedCard = { id: safeGameId(id), title, ts: Date.now() };
        }
        if (isMini) setMiniMode(false);
        return;
      }
      if (e.target.closest("#btnHeroPlay, #spotlightCard, #btnRandom, #btnMabarPlayGame, #btnMabarJoinRunning")) {
        lastClickedCard = null;
        if (isMini) setMiniMode(false);
      }
    }, true);

    document.addEventListener("pointerover", (e) => {
      if (e.pointerType === "touch") return;
      const card = e.target.closest(CARD_SEL);
      if (!card) return;
      clearTimeout(ambientTimer);
      ambientTimer = setTimeout(() => {
        const t = (card.querySelector(".card-title, .feat-title, h3, h4")?.textContent || "").trim();
        if (t) setDynamicGlowFromTitle(t);
      }, 90);
    }, { passive: true });

    document.addEventListener("visibilitychange", () => {
      if (!activeSession) return;
      if (document.hidden) {
        flushPlaySession();
        activeSession.hidden = true;
        stopFps();
      } else {
        activeSession.hidden = false;
        activeSession.lastTickAt = Date.now();
        if (cfg.wakeLock) requestWakeLock();
        if (cfg.fps) startFps();
      }
    });

    window.addEventListener("pagehide", flushPlaySession);
    window.addEventListener("beforeunload", finishPlaySession);

    window.KadraUltra = { ver: ULTRA_VER, openCmd, openProfileModal, renderContinueStrip, playSfx, toast };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
