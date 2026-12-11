/* Texas United Patriots app service worker (2026-12-10). Deliberately small: it only answers page loads that fail
   because the phone is offline, with /offline.html. Stories, the member check (/api/…) and everything else always
   come from the network, so nobody gets a stale story or a stale paywall. Bump VERSION to replace the cache. */
const VERSION = "tup-app-v1";
const OFFLINE = "/offline.html";
const PRECACHE = [OFFLINE, "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.mode !== "navigate") return; // everything else: the browser as normal
  e.respondWith(fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || new Response("You're offline.", { status: 503, headers: { "Content-Type": "text/plain" } }))));
});
