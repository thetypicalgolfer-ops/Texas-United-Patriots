// Texas United Patriots paid membership, checked against Stripe (Bart, 2026-12-02: "make it all LIVE right away").
// The membership is Rick's Stripe Payment Link: 7 days free (was 30 until 2026-12-04), then $2.99/month. This is the server half of the wall:
//   POST {session_id}  → Stripe sends her back from checkout to /member-welcome.html?session_id=…; the session must be
//                        complete with an active or trialing subscription. This browser gets a signed member pass.
//   POST {email}       → "Already a member? Restore access": any active or trialing subscription on that email.
//   GET                → is this browser a member? The pass is re-checked with Stripe once a day, so a cancelled
//                        membership closes within a day.
// The pass is an HttpOnly cookie signed with TUP_MEMBER_SECRET: { c: Stripe customer id, v: last verified (ms) }.
// STRIPE_SECRET_KEY is Rick's restricted key, read-only on Customers, Subscriptions and Checkout Sessions.
import crypto from "node:crypto";

const COOKIE = "tup_m";
const MAX_AGE = 400 * 86400; // the pass lives long; it's re-verified daily
const RECHECK_MS = 86400 * 1000;
const LIVE = new Set(["active", "trialing", "past_due"]); // past_due: Stripe is still retrying her card

const secret = () => process.env.TUP_MEMBER_SECRET || "";
const sign = (body) => crypto.createHmac("sha256", secret()).update(body).digest("base64url");
function makePass(customer) {
  const body = Buffer.from(JSON.stringify({ c: customer, v: Date.now() })).toString("base64url");
  return `${body}.${sign(body)}`;
}
function readPass(req) {
  const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  if (!m || !secret()) return null;
  const [body, mac] = m[1].split(".");
  if (!body || !mac) return null;
  const want = sign(body);
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try { const p = JSON.parse(Buffer.from(body, "base64url").toString()); return typeof p.c === "string" ? p : null; } catch { return null; }
}
const setPass = (res, customer) =>
  res.setHeader("Set-Cookie", `${COOKIE}=${makePass(customer)}; Max-Age=${MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Lax`);
const clearPass = (res) => res.setHeader("Set-Cookie", `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);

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
async function customerIsMember(customer) {
  const subs = await stripe(`subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=20`);
  return (subs.data || []).some((s) => LIVE.has(s.status));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.STRIPE_SECRET_KEY || !secret()) return res.status(503).json({ ok: false, member: false, error: "Membership isn't set up yet." });
  try {
    if (req.method === "GET") {
      const p = readPass(req);
      if (!p) return (await keyWorks()) ? res.json({ ok: true, member: false }) : res.status(503).json({ ok: false, member: false, error: "Membership check unavailable." });
      if (Date.now() - (p.v || 0) < RECHECK_MS) return res.json({ ok: true, member: true });
      if (await customerIsMember(p.c)) { setPass(res, p.c); return res.json({ ok: true, member: true }); }
      clearPass(res);
      return res.json({ ok: true, member: false, ended: true });
    }
    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).end(); }
    const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

    const sessionId = String(b.session_id || "");
    if (sessionId) {
      if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(sessionId)) return res.status(400).json({ ok: false, error: "That link isn't valid." });
      const s = await stripe(`checkout/sessions/${encodeURIComponent(sessionId)}`).catch((e) => { if (e.status === 404) return null; throw e; });
      if (!s) return res.status(400).json({ ok: false, error: "That checkout link isn't valid." });
      const customer = typeof s.customer === "string" ? s.customer : s.customer?.id;
      if (s.status !== "complete" || !customer) return res.status(402).json({ ok: false, error: "That checkout isn't finished." });
      if (!(await customerIsMember(customer))) return res.status(402).json({ ok: false, error: "We couldn't find an active membership for that checkout." });
      setPass(res, customer);
      return res.json({ ok: true, member: true, email: s.customer_details?.email || "" });
    }

    const email = String(b.email || "").trim().toLowerCase().slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ ok: false, error: "Enter the email you joined with." });
    const found = await stripe(`customers?email=${encodeURIComponent(email)}&limit=10`);
    for (const c of found.data || []) {
      if (await customerIsMember(c.id)) { setPass(res, c.id); return res.json({ ok: true, member: true }); }
    }
    return res.status(404).json({ ok: false, error: "We couldn't find an active membership for that email. Use the email you joined with." });
  } catch (err) {
    console.error("tup membership:", err);
    return res.status(502).json({ ok: false, member: false, error: "We couldn't reach the membership system. Try again in a minute." });
  }
}
