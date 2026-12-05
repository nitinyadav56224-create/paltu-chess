const CACHE = "paltu-chess-v11";
const ASSETS = [
  "./", "./index.html", "./styles.css", "./manifest.json", "./icon.svg",
  "./src/app.js", "./src/real-chess.js", "./src/physics-chess.js",
  "./src/renderer3d.js", "./src/studio.js", "./src/audio.js", "./src/net-multiplayer.js",
  "./models/P.glb", "./models/R.glb", "./models/N.glb", "./models/B.glb",
  "./models/Q.glb", "./models/K.glb", "./models/player_human.glb"
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(e.request))
  );
});
