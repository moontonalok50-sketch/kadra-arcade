=========================================================
KADRA. ARCADE — DARK EDITORIAL LIQUID GLASS + HD ULTRA v2
=========================================================

PEMBARUAN TAMPILAN (DIKEMBALIKAN KE GAYA AWAL):
- Gaya Dark Editorial Arcade + Liquid Glass (#070709, volt #c8ff2e, danger #ff3b5c)
- Font Instrument Sans (Display), Space Grotesk (UI) & JetBrains Mono (Meta)
- Tekstur grain overlay halus & ambient grid/glow (bisa dimatikan lewat tombol FX On/Lite FX)
- Floating liquid-glass topbar dengan shortcut cari "/" & badge jumlah favorit
- Asymmetric Hero ("MAIN TANPA INSTALL. GAS LANGSUNG.") + statistik live
- Interactive Spotlight Card 3D tilt + parallax glare untuk 4 game HD Ultra
- Kinetic Velocity Marquee (merespons kecepatan scroll & bisa diklik untuk filter)
- Sticky liquid-glass filter bar + jumlah game per kategori
- Theater Mode modal (tombol Theater + Fullscreen + Tab Baru) & Footer editorial
- Integrasi GSAP 3.15.1 + ScrollTrigger + Lenis + Motion (dengan fallback aman saat offline)

PERBAIKAN & ISI GAME TETAP UTUH:
- 4 game 3D HD/Ultra lokal di games/:
  1. games/apex-horizon.html   — Racing 3D (6/6 mobil terbuka, Open World & Circuit)
  2. games/vice-district.html  — Open World ala GTA V (6 mobil, 3 senjata, Wanted ★1–★5)
  3. games/skyfall-arena.html  — FPS 3D (3 senjata, jump pad, dash, wave drone)
  4. games/orbit-rift.html     — Space Dogfight 3D (3 pesawat, homing missile, boss)
- 5 cover SVG tajam di data/thumbs/ (termasuk perbaikan Miniblox)
- Membaca data/games.json lamamu secara otomatis (TIDAK menimpa data/games.json)
- LocalStorage favorit, riwayat, & mode FX tetap memakai key v2 agar data lama aman

CARA PASANG:
1. Ekstrak seluruh isi ZIP ke folder proyek kadra-arcade milikmu
   (Replace/Timpa index.html, style.css, app.js).
2. Jalankan server lokal di folder tersebut:
      python -m http.server 8000
   (atau npx serve / klik "Go Live" di Live Server VS Code).
3. Buka http://localhost:8000 lalu tekan Ctrl + Shift + R untuk memuat ulang cache.
