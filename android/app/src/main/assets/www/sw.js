const CACHE = "paltu-chess-v4";
const ASSETS = ["/", "/index.html", "/styles.css", "/src/app.js", "/src/real-chess.js", "/src/physics-chess.js", "/src/renderer3d.js", "/src/audio.js", "/icon.svg", "/models/P.glb", "/models/R.glb", "/models/N.glb", "/models/B.glb", "/models/Q.glb", "/models/K.glb", "/manifest.json"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("fetch", (e) => {
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
