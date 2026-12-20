// Offline cache for the anchorage planner.
// App files: cached on install. Map and elevation tiles: kept as you view them. Forecasts: network first, saved copy when offline.
const V = "anchor-v2";
const APP = ["./", "index.html", "app.js", "data.js", "coast.json", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
const LIBS = ["https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js", "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css", "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js", "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(APP).then(() => Promise.all(LIBS.map(u => fetch(u).then(r => c.put(u, r)).catch(() => {}))))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("anchor-") && k !== V && k !== "anchor-tiles").map(k => caches.delete(k)))).then(() => self.clients.claim())); });
async function trim(cache, max) { const ks = await cache.keys(); for (let i = 0; i < ks.length - max; i++) await cache.delete(ks[i]); }
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.hostname.endsWith("wikimedia.org") && u.hostname !== "commons.wikimedia.org" || u.hostname === "tile.openstreetmap.org" || u.hostname.endsWith("elevation-tiles-prod") || u.pathname.includes("/elevation-tiles-prod/")) {
    e.respondWith(caches.open("anchor-tiles").then(async c => { const hit = await c.match(e.request); if (hit) return hit;
      const r = await fetch(e.request); if (r.ok || r.type === "opaque") { c.put(e.request, r.clone()); trim(c, 4000); } return r; }));
    return;
  }
  if (u.hostname.endsWith("open-meteo.com")) {
    e.respondWith(fetch(e.request).then(r => { const k = r.clone(); caches.open(V).then(c => c.put(e.request, k)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  if (u.hostname === "cdn.jsdelivr.net") { e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(n => { const k = n.clone(); caches.open(V).then(c => c.put(e.request, k)); return n; }))); return; }
  if (u.origin === location.origin) {
    // app files: network first so updates arrive, cache when offline
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(V).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
  }
});
