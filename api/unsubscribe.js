// Unsubscribe from Texas United Patriots emails sent from the back end (api/broadcast.js). The link carries the email,
// signed with TUP_MEMBER_SECRET so nobody can unsubscribe someone else. GET shows a confirmation page; POST is the
// one-click unsubscribe mail apps use (List-Unsubscribe-Post). Saved as a private blob unsub/<hash>.json, which every
// later send checks. Membership sign-in and password emails are not affected.
import crypto from "node:crypto";
import { put } from "@vercel/blob";

const emailKey = (email) => crypto.createHash("sha256").update(String(email).toLowerCase()).digest("hex").slice(0, 32);
const sign = (body) => crypto.createHmac("sha256", process.env.TUP_MEMBER_SECRET || "").update(body).digest("base64url");
function readToken(t) {
  const [body, mac] = String(t || "").split(".");
  if (!body || !mac || !process.env.TUP_MEMBER_SECRET) return null;
  const want = sign(body);
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try { const o = JSON.parse(Buffer.from(body, "base64url").toString()); return o.t === "unsub" && typeof o.e === "string" ? o.e : null; } catch { return null; }
}
const page = (title, text) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Texas United Patriots</title></head>
<body style="margin:0;background:#f1f5fb;font-family:Arial,Helvetica,sans-serif;color:#0b1b33;display:grid;place-items:center;min-height:100vh;padding:20px;box-sizing:border-box">
<div style="max-width:460px;background:#fff;border-top:5px solid #bf0a30;box-shadow:0 10px 30px rgba(0,0,0,.08)"><div style="background:#002868;color:#fff;padding:16px 22px;font:900 18px Georgia,serif;text-transform:uppercase">&#9733; Texas United Patriots</div>
<div style="padding:24px 22px"><h1 style="margin:0 0 10px;font:900 24px Georgia,serif;color:#002868">${title}</h1><p style="margin:0 0 18px;font-size:16px;line-height:1.55">${text}</p><a href="/" style="color:#bf0a30;font-weight:bold">Go to texasunitedpatriots.org</a></div></div></body></html>`;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const email = readToken(req.query?.t);
  if (!email) { res.status(400).setHeader("Content-Type", "text/html; charset=utf-8"); return res.end(page("Link not valid", "This unsubscribe link isn't valid. Email hello@texasunitedpatriots.org and we'll take you off the list.")); }
  try {
    await put(`unsub/${emailKey(email)}.json`, JSON.stringify({ at: new Date().toISOString() }), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
  } catch (e) {
    console.error("tup unsubscribe:", e);
    res.status(500).setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(page("Something went wrong", "We couldn't save that. Try the link again, or email hello@texasunitedpatriots.org."));
  }
  if (req.method === "POST") return res.status(200).json({ ok: true });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.end(page("You're unsubscribed", "You won't get these emails from Texas United Patriots anymore. Your membership and sign-in, if you have one, aren't affected."));
}
