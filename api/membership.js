// Texas United Patriots paid membership, checked against Stripe (Bart, 2026-12-02: "make it all LIVE right away").
// Member sign-in on up to 2 devices (Bart, 2026-12-09: "members can already sign in… if they use different devices…
// limit each member to 3 devices to avoid sharing… we don't want them sending out free… to every Tom, Dick and
// Harry"). Rick and Samantha, same day: 2 devices, not 3. Every membership has an account: the email she joined
// with, a password, and at most 2 devices. A 3rd device must replace one of them, and at most 5 new devices can join
// one membership in any 30 days (her first 2 plus 3 changes), so one login can't be passed around by signing out and in. A device nobody has used for 60 days
// frees its spot by itself.
//
//   GET                         → is this browser a member? (the wall). The pass is re-checked with Stripe daily
//                                 and against her device list every 15 minutes, so a removed device closes fast.
//   GET  ?account=1             → her account on this device: email, password set?, devices (this one marked).
//   POST {session_id, inApp?}   → Stripe sends her back from checkout; this device joins her account. A checkout the
//                                 home-screen app started only joins inside the app (see finishCheckout).
//   POST {action:"app_claim", ref} → the installed app finishing the checkout it started (2026-12-10).
//   POST {action:"signin", email, password}         → sign in on this device.
//   POST {action:"replace", ticket, remove}         → her 3 spots are full: swap one out for this device.
//   POST {action:"set_password", password, current?} → create (first time, on a signed-in device) or change it.
//   POST {action:"remove", id}  → sign another device out.     POST {action:"signout"} → sign this device out.
//   POST {action:"signout_all"} → sign out EVERY device, this one too (Bart, 2026-12-11: "a way to sign out of all
//                                 devices since the new app counts as a sign in").
//   POST {action:"replace_all", ticket} → her 2 spots are full: sign out both and this device takes a spot.
//   POST {action:"claim", email} → ONLY for a membership with no password and no signed-in device (joined before
//                                  2026-12-09, or reset by Membership Help): the one-time setup by email, and she
//                                  creates a password right away.
//   POST {action:"admin", email, reset?} + x-admin-key → look up a member's sign-in, or reset it (Membership Help).
//   POST {action:"forgot", email}            → email a password-reset link (Bart, 2026-12-11: "there's no way to
//                                               recover your password if you forgot"). Same answer whether or not the
//                                               email is a member's, so the form can't be used to find members.
//   POST {action:"reset_check", token}       → is this reset link still good? (shows her email on the page)
//   POST {action:"reset", token, password}   → save the new password and sign this device in (device rules unchanged).
//   POST {action:"comp_grant", email, name, months, note, sendEmail} + x-admin-key → a FREE membership (Bart,
//        2026-12-11: "a way to give someone a free membership from back here"). It's an account with no Stripe
//        customer: id comp_<random>, acct.comp = {by:"admin", at, until (null = no end), note}. months 0 = no end.
//        sendEmail mails her a 7-day link to choose her password (same sealed link as a reset).
//   POST {action:"comp_list"} / {action:"comp_revoke", email} + x-admin-key → see / end free memberships. Ending
//        one signs out her devices; the index of free memberships is comps/<email hash>.json.
//   POST {action:"admin_stats"} + x-admin-key → paying members (Stripe active + trialing) and free memberships.
//
// Reset links: sealed {t:"reset", c, n, x}, good for 30 minutes and once (n must match the account's current reset).
// At most 3 reset emails per membership per hour. Sent through Resend (RESEND_API_KEY, Rick's account; from
// RESEND_FROM or no-reply@texasunitedpatriots.org). Without the key, "forgot" says to contact Membership Help.
//
// The pass is an HttpOnly cookie signed with TUP_MEMBER_SECRET: { c: Stripe customer, d: device id, v: last Stripe
// check, k: last device check }. Accounts are private blobs: accounts/<customer>.json, and account-email/<hash>.json
// points an email at its customer. STRIPE_SECRET_KEY is Rick's restricted key, read-only on Customers, Subscriptions
// and Checkout Sessions.
import crypto from "node:crypto";
import { del, get, list, put } from "@vercel/blob";

const COOKIE = "tup_m";
const MAX_AGE = 400 * 86400; // the pass lives long; it's re-verified
const RECHECK_MS = 86400 * 1000; // Stripe: once a day
const DEVICE_CHECK_MS = 15 * 60 * 1000; // her device list: every 15 minutes
export const MAX_DEVICES = 2; // Rick and Samantha, 2026-12-09: 2 devices (was 3)
export const MAX_NEW = MAX_DEVICES + 3; // new devices per 30 days: her first 2 plus 3 changes
const NEW_WINDOW = 30 * 86400 * 1000;
const STALE_MS = 60 * 86400 * 1000; // unused this long: the spot frees itself
const LOCK_FAILS = 8, LOCK_MS = 15 * 60 * 1000; // wrong passwords before a 15-minute pause
const LIVE = new Set(["active", "trialing", "past_due"]); // past_due: Stripe is still retrying her card
const RESET_MS = 30 * 60 * 1000, RESET_MAX = 3, RESET_WINDOW = 60 * 60 * 1000; // link life; emails per hour
const SITE = "https://texasunitedpatriots.org"; // fixed, never taken from the request (no host-header tricks)

const secret = () => process.env.TUP_MEMBER_SECRET || "";
const sign = (body) => crypto.createHmac("sha256", secret()).update(body).digest("base64url");
const seal = (obj) => { const body = Buffer.from(JSON.stringify(obj)).toString("base64url"); return `${body}.${sign(body)}`; };
function unseal(token) {
  if (!token || !secret()) return null;
  const [body, mac] = String(token).split(".");
  if (!body || !mac) return null;
  const want = sign(body);
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return null; }
}
function readPass(req) {
  const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  const p = m ? unseal(m[1]) : null;
  return p && typeof p.c === "string" ? p : null;
}
const setPass = (res, p) =>
  res.setHeader("Set-Cookie", `${COOKIE}=${seal({ c: p.c, d: p.d, v: p.v ?? Date.now(), k: p.k ?? Date.now() })}; Max-Age=${MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Lax`);
const clearPass = (res) => res.setHeader("Set-Cookie", `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);

/* ── Stripe ───────────────────────────────────────────────────────────────────────── */
async function stripe(path) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j?.error?.message || `Stripe ${r.status}`); e.status = r.status; throw e; }
  return j;
}
// Is the key itself working? (2026-12-02: Stripe expired the first key when a new one was made, and every check
// failed while the wall stayed up.) Checked at most every 10 minutes per server instance; a dead key opens the
// stories (the wall treats an error as open) instead of trapping a reader who just paid.
let keyCheck = { at: 0, ok: true };
async function keyWorks() {
  if (Date.now() - keyCheck.at < 10 * 60 * 1000) return keyCheck.ok;
  try { await stripe("customers?limit=1"); keyCheck = { at: Date.now(), ok: true }; }
  catch (e) { keyCheck = { at: Date.now(), ok: !(e.status === 401 || e.status === 403) }; if (!keyCheck.ok) console.error("tup membership: Stripe key rejected:", e.message); }
  return keyCheck.ok;
}
// Free memberships (see comp_grant): live until their end date, unless ended from the back end.
const isComp = (c) => /^comp_/.test(String(c || ""));
const compActive = (a) => !!a?.comp && !a.comp.revoked && (!a.comp.until || now() < a.comp.until);
async function customerIsMember(customer) {
  if (isComp(customer)) { const cur = await loadAccount(customer); return compActive(cur?.acct); }
  const subs = await stripe(`subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=20`);
  return (subs.data || []).some((s) => LIVE.has(s.status));
}
async function memberCustomerForEmail(email) {
  const own = await customerForEmail(email);
  if (isComp(own) && (await customerIsMember(own))) return own;
  const found = await stripe(`customers?email=${encodeURIComponent(email)}&limit=10`);
  for (const c of found.data || []) if (await customerIsMember(c.id)) return c.id;
  return null;
}

/* ── Accounts (private blobs) ─────────────────────────────────────────────────────── */
const emailKey = (email) => crypto.createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 32);
const acctPath = (c) => `accounts/${c.replace(/[^A-Za-z0-9_]/g, "")}.json`;
const opts = (extra) => ({ access: "private", contentType: "application/json", addRandomSuffix: false, ...extra });
async function readBlob(path) {
  try {
    const r = await get(path, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag };
  } catch (e) {
    if (e?.name === "BlobNotFoundError" || /not.?found/i.test(String(e?.message))) return null;
    throw e;
  }
}
async function loadAccount(c) { const r = await readBlob(acctPath(c)); return r ? { acct: r.data, etag: r.etag } : null; }
async function saveAccount(acct, etag) {
  await put(acctPath(acct.c), JSON.stringify(acct), opts(etag ? { ifMatch: etag } : { allowOverwrite: true }));
  await put(`account-email/${emailKey(acct.email)}.json`, JSON.stringify({ c: acct.c }), opts({ allowOverwrite: true }));
}
async function customerForEmail(email) { const r = await readBlob(`account-email/${emailKey(email)}.json`); return r?.data?.c || null; }
// Change an account safely: read, change, write only if nobody else wrote in between (one retry).
async function update(c, fn) {
  for (let i = 0; i < 2; i++) {
    const cur = await loadAccount(c);
    if (!cur) return null;
    const out = await fn(cur.acct);
    try { await saveAccount(cur.acct, cur.etag); return { acct: cur.acct, out }; }
    catch (e) { if (i === 1 || !/precondition|etag|match/i.test(String(e?.message) + e?.name)) throw e; }
  }
}
async function emailForCustomer(c) { const cu = await stripe(`customers/${encodeURIComponent(c)}`); return String(cu.email || "").toLowerCase(); }
async function ensureAccount(c, email) {
  const cur = await loadAccount(c);
  if (cur) return cur.acct;
  const acct = { c, email: email || (await emailForCustomer(c)), pw: null, devices: [], adds: [], fails: [], created: new Date().toISOString() };
  await saveAccount(acct, null);
  return acct;
}

/* ── Devices ──────────────────────────────────────────────────────────────────────── */
function deviceName(ua) {
  ua = String(ua || "");
  // The TX Patriots app (Capacitor, appends "TUPApp/1") is its own device: name it so members recognise it.
  if (/TUPApp\//.test(ua)) return `TX Patriots app · ${/iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : "iPhone"}`;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android phone" : "Android tablet")
    : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows computer" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux computer" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? `${os} · ${br}` : os;
}
const now = () => Date.now();
function prune(acct) { // forget devices unused for 60 days and old swap/fail records
  const t = now();
  acct.devices = (acct.devices || []).filter((d) => t - Date.parse(d.seen || d.added) < STALE_MS);
  // Over the limit (it went from 3 to 2 on 2026-12-09): keep the most recently used ones.
  if (acct.devices.length > MAX_DEVICES) acct.devices = acct.devices.sort((a, b) => String(b.seen).localeCompare(String(a.seen))).slice(0, MAX_DEVICES);
  acct.adds = (acct.adds || []).filter((s) => t - Date.parse(s) < NEW_WINDOW);
  acct.fails = (acct.fails || []).filter((s) => t - Date.parse(s) < LOCK_MS);
  acct.resets = (acct.resets || []).filter((s) => t - Date.parse(s) < RESET_WINDOW);
  if (acct.reset && t > acct.reset.x) acct.reset = null;
}
function addDevice(acct, req) {
  const id = crypto.randomBytes(12).toString("base64url");
  const iso = new Date().toISOString();
  acct.adds.push(iso);
  acct.devices.push({ id, name: deviceName(req.headers["user-agent"]), added: iso, seen: iso });
  return id;
}
const publicDevices = (acct, mine) => (acct.devices || []).map((d) => ({ id: d.id, name: d.name, added: d.added, seen: d.seen, current: d.id === mine }));
const swapsLeft = (acct) => Math.max(0, MAX_NEW - (acct.adds || []).length);
const LIMIT = `This membership has switched to a new device ${MAX_NEW} times in the last 30 days, which is the limit. Use one of your signed-in devices, or contact Membership Help and we'll sort it out.`;
// Room on her account for this device? "full" = 2 devices signed in; "limit" = too many new devices this month.
const room = (acct) => (acct.devices.length >= MAX_DEVICES ? "full" : acct.adds.length >= MAX_NEW ? "limit" : null);
const fullTicket = (c) => seal({ t: "full", c, x: now() + 10 * 60 * 1000 });
const full = (res, acct) => res.status(409).json({ ok: false, full: true, devices: publicDevices(acct, null), swapsLeft: swapsLeft(acct), ticket: fullTicket(acct.c),
  error: `You're already signed in on ${MAX_DEVICES} devices (the TX Patriots app counts as one). Pick one to sign out, or sign out of all of them, and this device takes a spot.` });
// Put this device on her account (or report that her spots are full), then give it a pass.
async function joinDevice(req, res, c, extra = {}) {
  const r = await update(c, (acct) => { prune(acct); return room(acct) || addDevice(acct, req); });
  if (r.out === "full") return full(res, r.acct);
  if (r.out === "limit") return res.status(403).json({ ok: false, limit: true, error: LIMIT });
  setPass(res, { c, d: r.out });
  return res.json({ ok: true, member: true, needsPassword: !r.acct.pw, email: r.acct.email, ...extra });
}

/* ── Checkout finished (from Stripe's return page, or claimed by the installed app) ─────────────────────────
   The home-screen app (Bart, 2026-12-10: "make sure people can be charged and also have a way to sign in"): on an
   iPhone, Stripe's checkout and its return page can open in a separate in-app browser with its own cookies. If that
   browser joined the membership it would burn one of her 2 device spots and the app would still be locked. So a
   checkout the app started (client_reference_id "app-…", a random code only that app knows) never joins from
   outside the app: that page just says "go back to the app", and the app claims it (action "app_claim"). The claim
   only works while the membership is brand new (no password, no device), the same rule as "claim" below, so the
   code showing up in a Stripe URL can't take over an account that's in use. */
const APP_REF = /^app-[A-Za-z0-9_-]{20,80}$/;
async function finishCheckout(req, res, s, { inApp = false, claim = false } = {}) {
  const customer = typeof s.customer === "string" ? s.customer : s.customer?.id;
  if (s.status !== "complete" || !customer) return res.status(402).json({ ok: false, error: "That checkout isn't finished." });
  if (!(await customerIsMember(customer))) return res.status(402).json({ ok: false, error: "We couldn't find an active membership for that checkout." });
  const p = readPass(req);
  if (p?.c === customer && p.d) { const cur = await loadAccount(customer); if (cur?.acct.devices.some((d) => d.id === p.d)) return res.json({ ok: true, member: true, already: true, needsPassword: !cur.acct.pw, email: cur.acct.email }); }
  const acct = await ensureAccount(customer, String(s.customer_details?.email || "").toLowerCase());
  if (APP_REF.test(String(s.client_reference_id || "")) && !inApp) return res.json({ ok: true, member: false, app: true });
  if (claim) { prune(acct); if (acct.pw || acct.devices.length) return res.status(409).json({ ok: false, signin: true, error: "Your membership is ready. Sign in with your email and password." }); }
  return joinDevice(req, res, customer);
}

/* ── Passwords ────────────────────────────────────────────────────────────────────── */
const hashPw = (pw, salt = crypto.randomBytes(16).toString("base64url")) =>
  new Promise((ok, no) => crypto.scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(`s1$${salt}$${k.toString("base64url")}`))));
async function pwMatches(pw, stored) {
  if (!stored) return false;
  const [, salt, want] = stored.split("$");
  const got = (await hashPw(pw, salt)).split("$")[2];
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
const pwProblem = (pw) => (typeof pw !== "string" || pw.length < 8 ? "Use at least 8 characters for your password." : pw.length > 200 ? "That password is too long." : null);

const isAdmin = (req) => {
  const k = String(req.headers["x-admin-key"] || ""), want = process.env.ADMIN_KEY || "";
  return want.length > 0 && k.length === want.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(want));
};
/* ── Password reset by email ──────────────────────────────────────────────────────── */
const SENT = "If that email belongs to a member, we just sent a link to reset the password. It works for 30 minutes. Check your spam folder too.";
const BAD_LINK = "This reset link has expired or was already used. Ask for a new one below.";
function resetEmail(link) {
  const text = `Texas United Patriots\n\nSomeone asked to reset the password for your membership. If it was you, open this link to choose a new password. It works for 30 minutes, one time:\n\n${link}\n\nIf you didn't ask, you can ignore this email. Your password stays the same.\n\nTexas United Patriots · texasunitedpatriots.org`;
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5fb;font-family:Arial,Helvetica,sans-serif;color:#0b1b33">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-top:5px solid #bf0a30">
<tr><td style="background:#002868;color:#fff;padding:18px 24px;font:900 20px Georgia,serif;letter-spacing:.02em;text-transform:uppercase">&#9733; Texas United Patriots</td></tr>
<tr><td style="padding:28px 24px 8px"><h1 style="margin:0 0 12px;font:900 26px Georgia,serif;color:#002868">Reset your password</h1>
<p style="margin:0 0 22px;font-size:16px;line-height:1.55">Someone asked to reset the password for your membership. If it was you, tap the button to choose a new one. The link works for 30 minutes, one time.</p>
<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#bf0a30;color:#fff;text-decoration:none;font-weight:bold;font-size:15px;letter-spacing:.08em;text-transform:uppercase;padding:15px 26px">Choose a new password</a></p>
<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#475569">If you didn't ask, you can ignore this email. Your password stays the same.</p></td></tr>
<tr><td style="padding:16px 24px 22px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0">Texas United Patriots &middot; Faith &middot; Family &middot; Freedom &middot; texasunitedpatriots.org</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}
async function sendReset(to, link) {
  const { text, html } = resetEmail(link);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM || "Texas United Patriots <no-reply@texasunitedpatriots.org>", to: [to], subject: "Reset your Texas United Patriots password", text, html }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
}
/* ── Free memberships (comps) ─────────────────────────────────────────────────────── */
const WELCOME_MS = 7 * 86400 * 1000; // the set-your-password link in the welcome email
const compPath = (email) => `comps/${emailKey(email)}.json`;
async function listComps() {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix: "comps/", cursor, limit: 1000 });
    for (const bl of r.blobs) { const x = await readBlob(bl.pathname).catch(() => null); if (x?.data) out.push(x.data); }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  const t = now();
  return out.map((x) => ({ ...x, active: !x.until || t < x.until })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
async function payingCount() { // Stripe subscriptions that are live (active, trialing, past_due)
  let n = 0;
  for (const status of ["active", "trialing", "past_due"]) {
    let after = "";
    for (let page = 0; page < 20; page++) {
      const r = await stripe(`subscriptions?status=${status}&limit=100${after ? `&starting_after=${after}` : ""}`);
      n += (r.data || []).length;
      if (!r.has_more || !r.data?.length) break;
      after = r.data[r.data.length - 1].id;
    }
  }
  return n;
}
async function sendWelcome(to, name, link, until) {
  const first = esc(name.split(/\s+/)[0] || "there");
  const term = until ? `through ${new Date(until).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Chicago" })}` : "with no end date";
  const text = `Texas United Patriots\n\nHi ${name.split(/\s+/)[0] || "there"},\n\nYou've been given a free membership to Texas United Patriots, ${term}. Every story, every morning, no charge.\n\nOpen this link to choose your password (it works for 7 days):\n\n${link}\n\nAfter that, sign in any time at texasunitedpatriots.org/sign-in.html with this email and your password, on up to 2 devices at a time. The TX Patriots app counts as one.\n\nTexas United Patriots · texasunitedpatriots.org`;
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5fb;font-family:Arial,Helvetica,sans-serif;color:#0b1b33">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-top:5px solid #bf0a30">
<tr><td style="background:#002868;color:#fff;padding:18px 24px;font:900 20px Georgia,serif;letter-spacing:.02em;text-transform:uppercase">&#9733; Texas United Patriots</td></tr>
<tr><td style="padding:28px 24px 8px"><h1 style="margin:0 0 12px;font:900 26px Georgia,serif;color:#002868">Your free membership is ready</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.55">Hi ${first}, you've been given a free membership to Texas United Patriots, ${esc(term)}. Every story, every morning, no charge.</p>
<p style="margin:0 0 22px;font-size:16px;line-height:1.55">Tap the button to choose your password. The link works for 7 days.</p>
<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#bf0a30;color:#fff;text-decoration:none;font-weight:bold;font-size:15px;letter-spacing:.08em;text-transform:uppercase;padding:15px 26px">Choose my password</a></p>
<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#475569">After that, sign in any time with this email and your password, on up to 2 devices at a time. The TX Patriots app counts as one.</p></td></tr>
<tr><td style="padding:16px 24px 22px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0">Texas United Patriots &middot; Faith &middot; Family &middot; Freedom &middot; texasunitedpatriots.org</td></tr>
</table></td></tr></table></body></html>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM || "Texas United Patriots <no-reply@texasunitedpatriots.org>", reply_to: "hello@texasunitedpatriots.org", to: [to], subject: "Your free Texas United Patriots membership", text, html }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
}
const esc = (t) => String(t || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

function readReset(token) {
  const tk = unseal(token);
  return tk && tk.t === "reset" && typeof tk.c === "string" && typeof tk.n === "string" && now() <= tk.x ? tk : null;
}
const resetValid = (acct, tk) => !!acct?.reset && acct.reset.n === tk.n && now() <= acct.reset.x;

const cleanEmail = (v) => String(v || "").trim().toLowerCase().slice(0, 160);
const okEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.STRIPE_SECRET_KEY || !secret()) return res.status(503).json({ ok: false, member: false, error: "Membership isn't set up yet." });
  try {
    if (req.method === "GET") {
      const p = readPass(req);
      const wantAccount = /[?&]account=1/.test(req.url || "");
      if (!p) return (await keyWorks()) ? res.json({ ok: true, member: false }) : res.status(503).json({ ok: false, member: false, error: "Membership check unavailable." });
      const t = now();
      // A pass from before sign-in existed (no device): this device joins her account if there's room.
      if (!p.d) {
        await ensureAccount(p.c);
        const r = await update(p.c, (acct) => { prune(acct); return room(acct) || addDevice(acct, req); });
        if (r.out === "full" || r.out === "limit") { clearPass(res); return res.json({ ok: true, member: false, signin: true }); }
        p.d = r.out; p.k = t; setPass(res, p);
      } else if (wantAccount || t - (p.k || 0) >= DEVICE_CHECK_MS) {
        const cur = await loadAccount(p.c);
        if (cur) prune(cur.acct);
        const dev = cur?.acct.devices?.find((d) => d.id === p.d);
        if (!dev) { clearPass(res); return res.json({ ok: true, member: false, signin: true, signedOut: true }); }
        if (t - Date.parse(dev.seen) > 86400 * 1000) await update(p.c, (acct) => { const d = acct.devices.find((x) => x.id === p.d); if (d) d.seen = new Date().toISOString(); });
        p.k = t; setPass(res, p);
      }
      if (t - (p.v || 0) >= RECHECK_MS) {
        if (!(await customerIsMember(p.c))) { clearPass(res); return res.json({ ok: true, member: false, ended: true }); }
        p.v = t; setPass(res, p);
      }
      if (!wantAccount) return res.json({ ok: true, member: true });
      let { acct } = await loadAccount(p.c);
      prune(acct);
      // Her first name for the header greeting ("Welcome, Rick", Bart 2026-12-14). Free memberships store it; for a
      // paying member it's the name on her Stripe customer, looked up once and saved ("" = Stripe had none).
      if (typeof acct.name !== "string") {
        let nm = "";
        try { nm = String((await stripe(`customers/${encodeURIComponent(p.c)}`)).name || "").trim().slice(0, 80); } catch (e) { nm = null; }
        if (nm !== null) {
          try { const u = await update(p.c, (a) => { if (typeof a.name !== "string") a.name = nm; }); if (u?.acct) acct = u.acct; } catch (e) { /* greeting only: never fail the account page */ }
          if (typeof acct.name !== "string") acct.name = nm;
        }
      }
      const first = String(acct.name || "").split(/\s+/)[0] || "";
      return res.json({ ok: true, member: true, email: acct.email, name: first, hasPassword: !!acct.pw, devices: publicDevices(acct, p.d), max: MAX_DEVICES, swapsLeft: swapsLeft(acct) });
    }
    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).end(); }
    const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const action = String(b.action || (b.session_id ? "checkout" : b.email ? "legacy" : ""));

    if (action === "checkout") {
      const sessionId = String(b.session_id || "");
      if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(sessionId)) return res.status(400).json({ ok: false, error: "That link isn't valid." });
      const s = await stripe(`checkout/sessions/${encodeURIComponent(sessionId)}`).catch((e) => { if (e.status === 404) return null; throw e; });
      if (!s) return res.status(400).json({ ok: false, error: "That checkout link isn't valid." });
      return finishCheckout(req, res, s, { inApp: b.inApp === true });
    }

    if (action === "app_claim") {
      // The installed app finishing a checkout it started (see finishCheckout). Its random ref rode on the Stripe
      // link as client_reference_id; find that completed checkout from the last 2 days.
      const ref = String(b.ref || "");
      if (!APP_REF.test(ref)) return res.status(400).json({ ok: false, error: "That isn't valid." });
      const since = Math.floor(now() / 1000) - 2 * 86400;
      const list = await stripe(`checkout/sessions?status=complete&created%5Bgte%5D=${since}&limit=100`);
      const s = (list.data || []).find((x) => x.client_reference_id === ref);
      if (!s) return res.json({ ok: false, pending: true });
      return finishCheckout(req, res, s, { inApp: true, claim: true });
    }

    if (action === "signin") {
      const email = cleanEmail(b.email), password = String(b.password || "");
      if (!okEmail(email)) return res.status(400).json({ ok: false, error: "Enter the email you joined with." });
      if (!password) return res.status(400).json({ ok: false, error: "Enter your password." });
      const c = await customerForEmail(email);
      if (!c) {
        // No account yet: a membership from before sign-in existed can set itself up once (see "claim").
        const mc = await memberCustomerForEmail(email);
        if (mc && !(await loadAccount(mc))) return res.status(409).json({ ok: false, claim: true, error: "Your membership doesn't have a password yet. Let's set one up now." });
        return res.status(401).json({ ok: false, error: "That email and password don't match a membership." });
      }
      const cur = await loadAccount(c);
      if (!cur) return res.status(401).json({ ok: false, error: "That email and password don't match a membership." });
      prune(cur.acct);
      if (cur.acct.fails.length >= LOCK_FAILS) return res.status(429).json({ ok: false, error: "Too many tries. Wait 15 minutes, then try again." });
      if (!cur.acct.pw && !cur.acct.devices.length) return res.status(409).json({ ok: false, claim: true, error: "Your membership doesn't have a password yet. Let's set one up now." });
      if (!cur.acct.pw) return res.status(409).json({ ok: false, noPassword: true, error: "This membership doesn't have a password yet. Open Texas United Patriots on the device where you joined to create one, or contact Membership Help." });
      if (!(await pwMatches(password, cur.acct.pw))) {
        await update(c, (acct) => { prune(acct); acct.fails.push(new Date().toISOString()); });
        return res.status(401).json({ ok: false, error: "That email and password don't match a membership." });
      }
      if (!(await customerIsMember(c))) return res.status(402).json({ ok: false, ended: true, error: "This membership isn't active anymore. Join again to keep reading." });
      await update(c, (acct) => { acct.fails = []; });
      return joinDevice(req, res, c);
    }

    if (action === "replace" || action === "replace_all") {
      const tk = unseal(b.ticket);
      if (!tk || tk.t !== "full" || typeof tk.c !== "string" || now() > tk.x) return res.status(400).json({ ok: false, error: "That took too long. Sign in again." });
      const remove = String(b.remove || "");
      const r = await update(tk.c, (acct) => {
        prune(acct);
        if (acct.adds.length >= MAX_NEW) return { err: LIMIT };
        if (action === "replace_all") { acct.devices = []; return addDevice(acct, req); } // every other device signs out
        if (acct.devices.length < MAX_DEVICES) return addDevice(acct, req); // a spot opened up meanwhile
        if (!acct.devices.some((d) => d.id === remove)) return { err: "Pick one of your devices." };
        acct.devices = acct.devices.filter((d) => d.id !== remove);
        return addDevice(acct, req);
      });
      if (!r) return res.status(400).json({ ok: false, error: "Sign in again." });
      if (r.out?.err) return res.status(403).json({ ok: false, error: r.out.err });
      setPass(res, { c: tk.c, d: r.out });
      return res.json({ ok: true, member: true, needsPassword: !r.acct.pw, email: r.acct.email });
    }

    if (action === "claim") {
      // One-time setup for a membership with no password and no signed-in device: from before 2026-12-09, or reset
      // by Membership Help. Once she has a device or a password, the email alone never opens anything again.
      const email = cleanEmail(b.email);
      if (!okEmail(email)) return res.status(400).json({ ok: false, error: "Enter the email you joined with." });
      const mc = await memberCustomerForEmail(email);
      if (!mc) return res.status(404).json({ ok: false, error: "We couldn't find an active membership for that email. Use the email you joined with." });
      const have = await loadAccount(mc);
      if (have) { prune(have.acct); if (have.acct.pw || have.acct.devices.length) return res.status(409).json({ ok: false, error: "This membership is already set up. Sign in with your email and password, or contact Membership Help." }); }
      else await ensureAccount(mc, email);
      return joinDevice(req, res, mc);
    }

    if (action === "forgot") {
      if (!process.env.RESEND_API_KEY) return res.status(503).json({ ok: false, noEmail: true, error: "Password reset by email isn't switched on yet. Contact Membership Help and we'll reset it for you." });
      const email = cleanEmail(b.email);
      if (!okEmail(email)) return res.status(400).json({ ok: false, error: "Enter the email you joined with." });
      const c = (await customerForEmail(email)) || (await memberCustomerForEmail(email));
      if (c && (await customerIsMember(c))) {
        await ensureAccount(c, email);
        const r = await update(c, (acct) => {
          prune(acct);
          if (acct.resets.length >= RESET_MAX) return null; // quietly: same answer, no email
          acct.resets.push(new Date().toISOString());
          acct.reset = { n: crypto.randomBytes(12).toString("base64url"), x: now() + RESET_MS };
          return acct.reset;
        });
        if (r?.out) {
          const link = `${SITE}/sign-in.html?reset=${encodeURIComponent(seal({ t: "reset", c, n: r.out.n, x: r.out.x }))}`;
          await sendReset(r.acct.email || email, link);
        }
      }
      return res.json({ ok: true, sent: true, message: SENT });
    }

    if (action === "reset_check" || action === "reset") {
      const tk = readReset(b.token);
      const cur = tk ? await loadAccount(tk.c) : null;
      if (!tk || !cur || !resetValid(cur.acct, tk)) return res.status(400).json({ ok: false, expired: true, error: BAD_LINK });
      if (action === "reset_check") return res.json({ ok: true, email: cur.acct.email });
      const problem = pwProblem(b.password);
      if (problem) return res.status(400).json({ ok: false, error: problem });
      if (!(await customerIsMember(tk.c))) return res.status(402).json({ ok: false, ended: true, error: "This membership isn't active anymore. Join again to keep reading." });
      const pw = await hashPw(b.password);
      const r = await update(tk.c, (acct) => {
        if (!resetValid(acct, tk)) return "used"; // two tabs racing: only the first wins
        acct.pw = pw; acct.reset = null; acct.fails = [];
      });
      if (r?.out === "used") return res.status(400).json({ ok: false, expired: true, error: BAD_LINK });
      // Already signed in here? Stay; otherwise this device joins, under the usual 2-device rules.
      const p = readPass(req);
      if (p?.c === tk.c && p.d && r.acct.devices.some((d) => d.id === p.d)) return res.json({ ok: true, member: true, email: r.acct.email, reset: true });
      return joinDevice(req, res, tk.c, { reset: true });
    }

    if (action === "comp_grant" || action === "comp_list" || action === "comp_revoke" || action === "admin_stats") {
      if (!isAdmin(req)) return res.status(401).json({ ok: false, error: "Not allowed." });
      if (action === "comp_list") return res.json({ ok: true, comps: await listComps() });
      if (action === "admin_stats") {
        const [paying, comps] = await Promise.all([payingCount().catch(() => null), listComps()]);
        return res.json({ ok: true, paying, comps: comps.filter((x) => x.active).length });
      }
      const email = cleanEmail(b.email);
      if (!okEmail(email)) return res.status(400).json({ ok: false, error: "Enter a real email address." });
      const existing = await customerForEmail(email);
      if (action === "comp_revoke") {
        if (!isComp(existing)) return res.status(404).json({ ok: false, error: "That email doesn't have a free membership." });
        await update(existing, (acct) => { if (acct.comp) acct.comp.revoked = new Date().toISOString(); acct.devices = []; acct.reset = null; });
        await del(compPath(email)).catch(() => {});
        return res.json({ ok: true });
      }
      // comp_grant
      const name = String(b.name || "").trim().slice(0, 80);
      if (!name) return res.status(400).json({ ok: false, error: "Enter their name." });
      const months = [0, 1, 3, 6, 12].includes(Number(b.months)) ? Number(b.months) : 12;
      const note = String(b.note || "").trim().slice(0, 200);
      const paying = (existing && !isComp(existing) && (await customerIsMember(existing).catch(() => false))) ? existing : await (async () => {
        const found = await stripe(`customers?email=${encodeURIComponent(email)}&limit=10`);
        for (const cu of found.data || []) if (await customerIsMember(cu.id)) return cu.id;
        return null;
      })();
      if (paying) return res.status(409).json({ ok: false, error: "That email already has a paid membership, so it doesn't need a free one." });
      const at = new Date().toISOString(), until = months ? now() + months * 30 * 86400 * 1000 : null;
      const comp = { by: "admin", at, until, note };
      const c = isComp(existing) ? existing : `comp_${crypto.randomBytes(10).toString("hex")}`;
      const send = b.sendEmail !== false && !!process.env.RESEND_API_KEY;
      const welcome = send ? { n: crypto.randomBytes(12).toString("base64url"), x: now() + WELCOME_MS } : null;
      const cur = await loadAccount(c);
      let acct;
      if (cur) {
        acct = (await update(c, (a) => { a.comp = comp; a.name = name; if (welcome && !a.pw) a.reset = welcome; })).acct;
      } else {
        acct = { c, email, name, pw: null, devices: [], adds: [], fails: [], created: at, comp, reset: welcome };
        await saveAccount(acct, null);
      }
      await put(compPath(email), JSON.stringify({ c, email, name, at, until, note }), opts({ allowOverwrite: true }));
      let emailed = false;
      if (welcome && !acct.pw) {
        const link = `${SITE}/sign-in.html?reset=${encodeURIComponent(seal({ t: "reset", c, n: welcome.n, x: welcome.x }))}`;
        try { await sendWelcome(email, name, link, until); emailed = true; } catch (e) { console.error("tup comp welcome:", e.message); }
      }
      return res.json({ ok: true, email, name, until, emailed, hadPassword: !!acct.pw });
    }

    if (action === "admin") {
      if (!isAdmin(req)) return res.status(401).json({ ok: false, error: "Not allowed." });
      const email = cleanEmail(b.email);
      const c = (await customerForEmail(email)) || (await memberCustomerForEmail(email).catch(() => null));
      const cur = c ? await loadAccount(c) : null;
      if (!cur) return res.json({ ok: true, found: false, member: !!c });
      if (b.reset) await update(c, (acct) => { acct.pw = null; acct.devices = []; acct.adds = []; acct.fails = []; });
      const after = (await loadAccount(c)).acct; prune(after);
      return res.json({ ok: true, found: true, email: after.email, hasPassword: !!after.pw, devices: publicDevices(after, null), swapsLeft: swapsLeft(after), reset: !!b.reset });
    }

    // Everything below needs this device to be signed in.
    const p = readPass(req);
    const cur = p?.d ? await loadAccount(p.c) : null;
    if (!p || !cur || !cur.acct.devices.some((d) => d.id === p.d)) {
      if (action === "legacy") return res.status(410).json({ ok: false, signin: true, error: "Sign in with your email and password." });
      if (action === "signout") { clearPass(res); return res.json({ ok: true }); }
      return res.status(401).json({ ok: false, signin: true, error: "Sign in first." });
    }

    if (action === "set_password") {
      const problem = pwProblem(b.password);
      if (problem) return res.status(400).json({ ok: false, error: problem });
      if (cur.acct.pw && !(await pwMatches(String(b.current || ""), cur.acct.pw))) return res.status(403).json({ ok: false, error: "Your current password isn't right." });
      const pw = await hashPw(b.password);
      await update(p.c, (acct) => { acct.pw = pw; });
      return res.json({ ok: true, email: cur.acct.email });
    }
    if (action === "signout_all") {
      // Every device, this one included. They close within 15 minutes (the device check); this one closes now.
      await update(p.c, (acct) => { acct.devices = []; });
      clearPass(res);
      return res.json({ ok: true, swapsLeft: swapsLeft(cur.acct) });
    }
    if (action === "remove" || action === "signout") {
      const id = action === "signout" ? p.d : String(b.id || "");
      const r = await update(p.c, (acct) => {
        prune(acct);
        if (!acct.devices.some((d) => d.id === id)) return { err: "That device is already signed out." };
        acct.devices = acct.devices.filter((d) => d.id !== id);
        return {};
      });
      if (r.out.err) return res.status(404).json({ ok: false, error: r.out.err });
      if (action === "signout") clearPass(res);
      return res.json({ ok: true, devices: publicDevices(r.acct, p.d), swapsLeft: swapsLeft(r.acct) });
    }
    if (action === "legacy") return res.json({ ok: true, member: true }); // already signed in here
    return res.status(400).json({ ok: false, error: "Unknown request." });
  } catch (err) {
    console.error("tup membership:", err);
    return res.status(502).json({ ok: false, member: false, error: "We couldn't reach the membership system. Try again in a minute." });
  }
}
