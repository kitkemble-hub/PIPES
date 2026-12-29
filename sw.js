/* Pipe Works service worker.
 * Network-first for app files so updates show up immediately.
 * Cache is used only when the network is unavailable.
 */
const CACHE = "pipeworks-shell-v2";
const PRECACHE = [
  "/PIPES/",
  "/PIPES/index.html",
  "/PIPES/styles.css",
  "/PIPES/engine.js",
  "/PIPES/game.js",
  "/PIPES/manifest.webmanifest",
  "/PIPES/icons/icon-192.png",
  "/PIPES/icons/icon-512.png",
  "/PIPES/icons/icon-maskable-192.png",
  "/PIPES/icons/icon-maskable-512.png",
  "/PIPES/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/PIPES/")) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === "navigate") return caches.match("/PIPES/index.html");
          return Promise.reject(new Error("offline"));
        })
      )
  );
});
