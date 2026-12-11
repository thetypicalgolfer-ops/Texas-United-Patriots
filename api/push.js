// Breaking-news alerts for the Texas United Patriots app (Bart, 2026-12-10: "Yes add alerts that's most important").
// Standard Web Push: works in the installed iPhone app (iOS 16.4+) and on Android/desktop browsers.
//
//   GET                                    → { publicKey } (the VAPID public key the phone subscribes with)
//   POST {action:"subscribe", subscription, app?}   → save this phone (upsert; one private blob per phone)
//   POST {action:"unsubscribe", endpoint}           → forget this phone
//   POST {action:"subscribe_native", platform:"ios", token}  → the App Store app (APNs device token, 2026-12-10)
//   POST {action:"unsubscribe_native", token}                → forget that iPhone
//   POST {action:"send", title, body, url, tag?, image?, only?} + x-push-key
//                                          → send to every phone (or only the one endpoint, for tests). Phones that
//                                            turned alerts off or uninstalled (404/410) are removed.
//
// Keys (Vercel env): VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (identify TUP to Apple/Google/Mozilla), PUSH_SEND_KEY (only
// the daily news job and _drafts/send_alert.py know it; local copy ~/.config/jarvis/tup-push.key, never in git).
// Subscriptions: private blobs push/subs/<sha256(endpoint)>.json = { endpoint, keys, app, created, seen }.
// App Store iPhone app: push/subs/<sha256("apns:"+token)>.json = { type:"apns", token, created, seen }, sent through
// Apple's push service with an APNs auth key: Vercel env APNS_KEY_P8 (the .p8 text), APNS_KEY_ID, APNS_TEAM_ID,
// optional APNS_BUNDLE_ID (default org.texasunitedpatriots.app). Until those exist, iPhone-app phones are counted as
// "skipped", never as failures, so the daily job keeps working.
import crypto from "node:crypto";
import http2 from "node:http2";
import webpush from "web-push";
import { get, put, list, del } from "@vercel/blob";

const SITE = "https://texasunitedpatriots.org";
const PREFIX = "push/subs/";
// Only real push services (an endpoint is a URL we will POST to, so never accept an arbitrary host).
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|notify\.windows\.com)$/;
const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;
const APNS_TOKEN = /^[0-9a-f]{64,200}$/;
const opts = (extra) => ({ access: "private", contentType: "application/json", addRandomSuffix: false, ...extra });
const pathFor = (endpoint) => PREFIX + crypto.createHash("sha256").update(endpoint).digest("hex").slice(0, 40) + ".json";

function cleanSub(s) {
  if (!s || typeof s !== "object") return null;
  const endpoint = String(s.endpoint || "");
  let u; try { u = new URL(endpoint); } catch { return null; }
  if (u.protocol !== "https:" || !PUSH_HOSTS.test(u.hostname) || endpoint.length > 1000) return null;
  const p256dh = String(s.keys?.p256dh || ""), auth = String(s.keys?.auth || "");
  if (!B64URL.test(p256dh) || p256dh.length < 80 || p256dh.length > 100) return null;
  if (!B64URL.test(auth) || auth.length < 16 || auth.length > 32) return null;
  return { endpoint, keys: { p256dh, auth } };
}
const pathForToken = (token) => pathFor("apns:" + token);
const cleanToken = (t) => { t = String(t || "").trim().toLowerCase(); return APNS_TOKEN.test(t) ? t : null; };

/* Apple Push Notification service (HTTP/2 + a short-lived ES256 token signed with the .p8 key). */
function apnsConfig() {
  const key = (process.env.APNS_KEY_P8 || "").replace(/\\n/g, "\n").trim();
  const keyId = process.env.APNS_KEY_ID || "", team = process.env.APNS_TEAM_ID || "";
  if (!key || !keyId || !team) return null;
  return {
    key, keyId, team, topic: process.env.APNS_BUNDLE_ID || "org.texasunitedpatriots.app",
    host: process.env.APNS_HOST || (process.env.APNS_SANDBOX === "1" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com"),
  };
}
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
let apnsJwt = { token: "", at: 0, kid: "" };
export function apnsBearer(cfg, now = Date.now()) {
  // Apple wants a token refreshed at most every 20 min and at least every 60 min.
  if (apnsJwt.token && apnsJwt.kid === cfg.keyId && now - apnsJwt.at < 40 * 60000) return apnsJwt.token;
  const head = b64url(JSON.stringify({ alg: "ES256", kid: cfg.keyId }));
  const claims = b64url(JSON.stringify({ iss: cfg.team, iat: Math.floor(now / 1000) }));
  const sig = crypto.sign("sha256", Buffer.from(head + "." + claims), { key: cfg.key, dsaEncoding: "ieee-p1363" });
  apnsJwt = { token: head + "." + claims + "." + b64url(sig), at: now, kid: cfg.keyId };
  return apnsJwt.token;
}
function apnsSend(session, cfg, token, msg) {
  const body = JSON.stringify({
    aps: { alert: { title: msg.title, body: msg.body || undefined }, sound: "default", "thread-id": msg.tag },
    url: msg.url,
  });
  return new Promise((resolve) => {
    let status = 0, data = "";
    const req = session.request({
      ":method": "POST", ":path": "/3/device/" + token,
      authorization: "bearer " + apnsBearer(cfg), "apns-topic": cfg.topic, "apns-push-type": "alert",
      "apns-priority": "10", "apns-expiration": String(Math.floor(Date.now() / 1000) + 12 * 3600),
      "apns-collapse-id": String(msg.tag || "tup-news").slice(0, 64), "content-type": "application/json",
    });
    req.setTimeout(15000, () => req.close(http2.constants.NGHTTP2_CANCEL));
    req.on("response", (h) => { status = Number(h[":status"]) || 0; });
    req.setEncoding("utf8");
    req.on("data", (c) => { data += c; });
    req.on("end", () => { let reason = ""; try { reason = JSON.parse(data || "{}").reason || ""; } catch {} resolve({ status, reason }); });
    req.on("error", (e) => resolve({ status: 0, reason: String(e?.message || e) }));
    req.end(body);
  });
}
// Apple says this phone is gone for good (app deleted, alerts off, or a token from another app).
const apnsGone = (r) => r.status === 410 || (r.status === 400 && /^(BadDeviceToken|DeviceTokenNotForTopic)$/.test(r.reason));

const okEndpoint = (e) => { try { const u = new URL(String(e)); return u.protocol === "https:" && PUSH_HOSTS.test(u.hostname); } catch { return false; } };
const isSender = (req) => {
  const k = String(req.headers["x-push-key"] || ""), want = process.env.PUSH_SEND_KEY || "";
  return want.length > 0 && k.length === want.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(want));
};
async function readSub(pathname) {
  try {
    const r = await get(pathname, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text());
  } catch (e) {
    if (e?.name === "BlobNotFoundError" || /not.?found/i.test(String(e?.message))) return null;
    throw e;
  }
}
async function allSubPaths() {
  const out = []; let cursor;
  do { const r = await list({ prefix: PREFIX, cursor, limit: 1000 }); out.push(...r.blobs.map((b) => b.pathname)); cursor = r.hasMore ? r.cursor : undefined; } while (cursor);
  return out;
}
async function pool(items, n, fn) { // run fn over items, n at a time
  let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}
const short = (v, n) => { v = String(v || "").trim(); return v.length > n ? v.slice(0, n - 1).trimEnd() + "…" : v; };
function cleanUrl(v) {
  v = String(v || "/");
  if (v.startsWith(SITE)) v = v.slice(SITE.length) || "/";
  return /^\/[A-Za-z0-9/_.\-?=&#%]*$/.test(v) ? v : "/";
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return res.status(503).json({ ok: false, error: "Alerts aren't set up yet." });
  try {
    if (req.method === "GET") return res.json({ ok: true, publicKey: pub });
    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).end(); }
    const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const action = String(b.action || "");

    if (action === "subscribe") {
      const sub = cleanSub(b.subscription);
      if (!sub) return res.status(400).json({ ok: false, error: "That alert subscription isn't valid." });
      const path = pathFor(sub.endpoint), now = new Date().toISOString();
      const old = await readSub(path);
      await put(path, JSON.stringify({ ...sub, app: b.app === true, created: old?.created || now, seen: now }), opts({ allowOverwrite: true }));
      return res.json({ ok: true, on: true });
    }
    if (action === "subscribe_native") {
      const token = cleanToken(b.token);
      if (!token || b.platform !== "ios") return res.status(400).json({ ok: false, error: "That alert subscription isn't valid." });
      const path = pathForToken(token), now = new Date().toISOString();
      const old = await readSub(path);
      await put(path, JSON.stringify({ type: "apns", token, app: true, created: old?.created || now, seen: now }), opts({ allowOverwrite: true }));
      return res.json({ ok: true, on: true });
    }
    if (action === "unsubscribe_native") {
      const token = cleanToken(b.token);
      if (!token) return res.status(400).json({ ok: false, error: "That isn't valid." });
      await del(pathForToken(token)).catch(() => {});
      return res.json({ ok: true, on: false });
    }
    if (action === "unsubscribe") {
      if (!okEndpoint(b.endpoint)) return res.status(400).json({ ok: false, error: "That isn't valid." });
      await del(pathFor(String(b.endpoint))).catch(() => {});
      return res.json({ ok: true, on: false });
    }
    if (action === "send") {
      if (!isSender(req)) return res.status(401).json({ ok: false, error: "Not allowed." });
      const title = short(b.title, 110);
      if (!title) return res.status(400).json({ ok: false, error: "A title is required." });
      const msg = {
        title, body: short(b.body, 220), url: cleanUrl(b.url), tag: short(b.tag || "tup-news", 60),
        image: /^https:\/\/texasunitedpatriots\.org\/[A-Za-z0-9/_.\-]+\.(jpg|jpeg|png|webp)$/.test(String(b.image || "")) ? b.image : undefined,
      };
      const payload = JSON.stringify(msg);
      webpush.setVapidDetails(SITE, pub, priv);
      let paths;
      if (b.only) {
        const t = cleanToken(b.only);
        if (t) paths = [pathForToken(t)];
        else if (okEndpoint(b.only)) paths = [pathFor(String(b.only))];
        else return res.status(400).json({ ok: false, error: "That isn't valid." });
      } else paths = await allSubPaths();
      const tally = { total: paths.length, sent: 0, removed: 0, failed: 0, skipped: 0 };
      const apns = apnsConfig();
      let session = null;
      const apnsSession = () => {
        if (!session || session.closed || session.destroyed) { session = http2.connect(apns.host); session.on("error", () => {}); }
        return session;
      };
      await pool(paths, 25, async (p) => {
        const sub = await readSub(p).catch(() => null);
        if (!sub) { tally.failed++; return; }
        if (sub.type === "apns") {
          if (!apns) { tally.skipped++; return; }
          const r = await apnsSend(apnsSession(), apns, sub.token, msg);
          if (r.status === 200) tally.sent++;
          else if (apnsGone(r)) { tally.removed++; await del(p).catch(() => {}); }
          else { tally.failed++; console.error("tup apns:", r.status, r.reason); }
          return;
        }
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, { TTL: 12 * 3600, urgency: "high" });
          tally.sent++;
        } catch (e) {
          if (e?.statusCode === 404 || e?.statusCode === 410) { tally.removed++; await del(p).catch(() => {}); }
          else { tally.failed++; console.error("tup push:", e?.statusCode, String(e?.body || e?.message).slice(0, 200)); }
        }
      });
      if (session) session.close();
      return res.json({ ok: true, ...tally });
    }
    return res.status(400).json({ ok: false, error: "Unknown request." });
  } catch (err) {
    console.error("tup push:", err);
    return res.status(502).json({ ok: false, error: "Alerts are unavailable right now. Try again in a minute." });
  }
}
