/* Texas United Patriots app service worker (2026-12-10). Deliberately small: it only answers page loads that fail
   because the phone is offline, with /offline.html. Stories, the member check (/api/…) and everything else always
   come from the network, so nobody gets a stale story or a stale paywall. Bump VERSION to replace the cache. */
const VERSION = "tup-app-v2";
const OFFLINE = "/offline.html";
const PRECACHE = [OFFLINE, "/icons/icon-192.png", "/icons/badge-96.png"];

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

/* Breaking-news alerts (2026-12-10). The server (api/push.js) sends { title, body, url, tag, image }. */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Texas United Patriots", {
    body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png",
    tag: d.tag || "tup-news", renotify: true, image: d.image, data: { url: d.url || "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const c = list.find((w) => new URL(w.url).origin === self.location.origin && "focus" in w);
    if (c && "navigate" in c) return c.navigate(url).then((w) => (w || c).focus()).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
// The push service replaced this phone's subscription: subscribe again and tell the server.
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil((async () => {
    let key = e.oldSubscription && e.oldSubscription.options && e.oldSubscription.options.applicationServerKey;
    if (!key) { const j = await fetch("/api/push").then((r) => r.json()); key = Uint8Array.from(atob(j.publicKey.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)); }
    const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "subscribe", subscription: sub.toJSON() }) });
  })().catch(() => {}));
});
