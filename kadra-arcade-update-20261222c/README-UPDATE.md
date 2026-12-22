# Update KADRA. Arcade (v20261222c)

## Isi Paket
- `kadra-ultra.js` (inti perbaikan UI, mini player, search, gamepad, XP/stats, tema, backup)
- `sw.js` (service worker precache reload + aman audio/video range & redirect)
- `manifest.json` (identity PWA stabil dengan `id: "./"`)
- `icon-maskable.svg` (ikon K tepat di tengah safe zone)
- `.github/workflows/auto-build.yml` (validasi JSON, strip BOM, cache-bust otomatis, deploy Pages)

## Cara Pakai Cepat
1. Ekstrak semua isi ZIP ini ke folder root repo `kadra-arcade` (pilih **Replace / Timpa** file lama).
   - Catatan: folder `.github` bersifat tersembunyi di beberapa file manager HP (di ZArchiver aktifkan *Tampilkan file tersembunyi* jika ingin melihat `.github/workflows/auto-build.yml`).
2. `index.html` tetap pakai yang lama. Pastikan bagian bawah memuat `kadra-ultra.js` tepat setelah `app.js` dan iframe tanpa `pointer-lock` di atribut `allow`.
3. Commit & Push ke branch `main`.
4. Di browser, lakukan Hard Refresh (`Ctrl + Shift + R` di laptop, atau tutup-buka ulang tab di HP).
