const CACHE_NAME = "kadra-arcade-v20261222c";
const PRECACHE = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./kadra-ultra.js",
  "./manifest.json",
  "./icon.svg",
  "./icon-maskable.svg",
  "./games/apex-horizon.html",
  "./games/vice-district.html",
  "./games/skyfall-arena.html",
  "./games/orbit-rift.html"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(new Request(u, { cache: "reload" })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (e.request.headers.has("range")) return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/sw.js")) return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic" && !res.redirected) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const exact = await caches.match(e.request);
        if (exact) return exact;
        if (e.request.mode === "navigate") {
          return (await caches.match("./index.html")) || (await caches.match("./")) || new Response("Offline", { status: 503 });
        }
        return (await caches.match(e.request, { ignoreSearch: true })) || new Response("", { status: 503, statusText: "Offline" });
      })
  );
});
