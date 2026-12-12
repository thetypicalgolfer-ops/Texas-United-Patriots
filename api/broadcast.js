// Email people who already signed up (Bart, 2026-12-11: "a way to mass email existing signups to tell them membership
// is now open and have them sign up"). Admin only (x-admin-key = ADMIN_KEY), from the back end's "Email sign-ups".
//
//   POST {action:"audience", lists[], campaign}  → who would get it, after leaving out: paying members (Stripe), free
//                                                  memberships, anyone who unsubscribed, and anyone this campaign
//                                                  already reached. Nobody is emailed twice for the same campaign.
//   ...and with to + toName: just that one person (the back end's per-person "Email" button, Bart 2026-12-11: "mass
//   email and individual as well"). Only an unsubscribe stops it; it isn't limited by the campaign's "already sent".
//   POST {action:"preview", subject, message, address} → the rendered email (HTML), for the back end's preview.
//   POST {action:"send", lists[], campaign, subject, message, address, test?}
//        test = one email address: sends just that one copy (not recorded, no unsubscribe check).
//        Otherwise sends to the audience, 100 per Resend batch call, needs confirm = the audience count the page
//        showed (so a list that changed in between can't send to people Bart didn't see).
//
// CAN-SPAM: every email carries the sender's postal address (required, from the form) and a one-click unsubscribe
// link (List-Unsubscribe + a link in the footer) → /api/unsubscribe. Unsubscribes: private blobs unsub/<hash>.json.
// Sent markers: broadcast-sent/<campaign>/<hash>.json. A log of each send: broadcasts/<time>.json.
import crypto from "node:crypto";
import { get, list, put } from "@vercel/blob";

const SITE = "https://texasunitedpatriots.org";
const FROM = process.env.BROADCAST_FROM || "Texas United Patriots <hello@texasunitedpatriots.org>";
const LISTS = { readers: "readers/", directory: "members/", cards: "cards/", sponsors: "sponsor-apps/" };
const isAdmin = (req) => {
  const k = String(req.headers["x-admin-key"] || ""), want = process.env.ADMIN_KEY || "";
  return want.length > 0 && k.length === want.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(want));
};
export const emailKey = (email) => crypto.createHash("sha256").update(String(email).toLowerCase()).digest("hex").slice(0, 32);
const sign = (body) => crypto.createHmac("sha256", process.env.TUP_MEMBER_SECRET || "").update(body).digest("base64url");
const unsubLink = (email) => { const body = Buffer.from(JSON.stringify({ t: "unsub", e: email })).toString("base64url"); return `${SITE}/api/unsubscribe?t=${body}.${sign(body)}`; };
const esc = (t) => String(t || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const okEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "announcement";

async function readJson(url) {
  try { const r = await get(url, { access: "private", useCache: false }); if (!r || r.statusCode !== 200) return null; return JSON.parse(await new Response(r.stream).text()); }
  catch { return null; }
}
async function listAll(prefix) {
  const out = []; let cursor;
  do { const r = await list({ prefix, cursor, limit: 1000 }); out.push(...r.blobs); cursor = r.hasMore ? r.cursor : undefined; } while (cursor);
  return out;
}
const exists = async (prefix) => (await list({ prefix, limit: 1 })).blobs.some((b) => b.pathname === prefix);

async function stripeEmailPays(email) {
  const key = process.env.STRIPE_SECRET_KEY; if (!key) return false;
  const h = { Authorization: `Bearer ${key}` };
  const c = await fetch(`https://api.stripe.com/v1/customers?email=${encodeURIComponent(email)}&limit=10`, { headers: h, signal: AbortSignal.timeout(8000) }).then((r) => r.json());
  for (const cu of c.data || []) {
    const s = await fetch(`https://api.stripe.com/v1/subscriptions?customer=${cu.id}&status=all&limit=20`, { headers: h, signal: AbortSignal.timeout(8000) }).then((r) => r.json());
    if ((s.data || []).some((x) => ["active", "trialing", "past_due"].includes(x.status))) return true;
  }
  return false;
}

async function audience(lists, campaign, to, toName) {
  if (to) {
    const email = String(to).trim().toLowerCase();
    if (!okEmail(email)) return { send: [], skipped: { member: 0, free: 0, unsubscribed: 0, already: 0 } };
    if (await exists(`unsub/${emailKey(email)}.json`)) return { send: [], skipped: { member: 0, free: 0, unsubscribed: 1, already: 0 } };
    return { send: [{ email, name: String(toName || "").slice(0, 80), from: [] }], skipped: { member: 0, free: 0, unsubscribed: 0, already: 0 } };
  }
  const people = new Map(); // email → { email, name, from[] }
  for (const l of lists) {
    if (!LISTS[l]) continue;
    for (const b of await listAll(LISTS[l])) {
      const r = await readJson(b.url); if (!r) continue;
      const email = String(r.email || "").trim().toLowerCase(); if (!okEmail(email)) continue;
      const name = String(r.name || r.firstName || r.contact || "").trim();
      const p = people.get(email) || { email, name, from: [] };
      if (!p.name && name) p.name = name;
      if (!p.from.includes(l)) p.from.push(l);
      people.set(email, p);
    }
  }
  const comps = new Set((await Promise.all((await listAll("comps/")).map((b) => readJson(b.url)))).filter(Boolean).filter((x) => !x.until || Date.now() < x.until).map((x) => x.email));
  const send = [], skipped = { member: 0, free: 0, unsubscribed: 0, already: 0 };
  const all = [...people.values()];
  for (let i = 0; i < all.length; i += 8) {
    await Promise.all(all.slice(i, i + 8).map(async (p) => {
      const k = emailKey(p.email);
      if (comps.has(p.email)) return skipped.free++;
      if (await exists(`unsub/${k}.json`)) return skipped.unsubscribed++;
      if (await exists(`broadcast-sent/${campaign}/${k}.json`)) return skipped.already++;
      if (await stripeEmailPays(p.email).catch(() => false)) return skipped.member++;
      send.push(p);
    }));
  }
  send.sort((a, b) => a.email.localeCompare(b.email));
  return { send, skipped };
}

function render({ subject, message, address, name, email }) {
  const first = String(name || "").split(/\s+/)[0];
  const hi = first ? `Hi ${first},` : "Hi there,";
  const paras = String(message || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const unsub = email ? unsubLink(email) : `${SITE}/api/unsubscribe`;
  const text = `${hi}\n\n${paras.join("\n\n")}\n\nBecome a member: ${SITE}/members.html\n\n--\nTexas United Patriots · ${address}\nDon't want these emails? Unsubscribe: ${unsub}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5fb;font-family:Arial,Helvetica,sans-serif;color:#0b1b33">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-top:5px solid #bf0a30">
<tr><td style="background:#002868;color:#fff;padding:18px 24px;font:900 20px Georgia,serif;letter-spacing:.02em;text-transform:uppercase">&#9733; Texas United Patriots</td></tr>
<tr><td style="padding:28px 24px 8px"><h1 style="margin:0 0 16px;font:900 26px/1.2 Georgia,serif;color:#002868">${esc(subject)}</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.6">${esc(hi)}</p>
${paras.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6">${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n")}
<p style="margin:22px 0 26px"><a href="${SITE}/members.html" style="display:inline-block;background:#bf0a30;color:#fff;text-decoration:none;font-weight:bold;font-size:15px;letter-spacing:.08em;text-transform:uppercase;padding:15px 28px">Become a member</a></p></td></tr>
<tr><td style="padding:16px 24px 22px;font-size:12px;line-height:1.6;color:#64748b;border-top:1px solid #e2e8f0">Texas United Patriots &middot; Faith &middot; Family &middot; Freedom<br>${esc(address)}<br>You're getting this because you signed up at texasunitedpatriots.org. <a href="${unsub}" style="color:#64748b">Unsubscribe</a></td></tr>
</table></td></tr></table></body></html>`;
  return { text, html, unsub };
}

async function resend(path, body) {
  const r = await fetch(`https://api.resend.com/${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
  return r.json().catch(() => ({}));
}
const mail = (to, name, f) => { const m = render({ ...f, name, email: to }); return { from: FROM, reply_to: "hello@texasunitedpatriots.org", to: [to], subject: f.subject, text: m.text, html: m.html, headers: { "List-Unsubscribe": `<${m.unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }; };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: "Wrong admin key." });
  try {
    const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const lists = (Array.isArray(b.lists) ? b.lists : []).filter((l) => LISTS[l]);
    const campaign = slug(b.campaign);
    const f = { subject: String(b.subject || "").trim().slice(0, 150), message: String(b.message || "").trim().slice(0, 5000), address: String(b.address || "").trim().slice(0, 200) };

    if (b.action === "audience") {
      if (!lists.length && !b.to) return res.json({ ok: true, count: 0, people: [], skipped: { member: 0, free: 0, unsubscribed: 0, already: 0 } });
      const a = await audience(lists, campaign, b.to, b.toName);
      return res.json({ ok: true, count: a.send.length, people: a.send, skipped: a.skipped });
    }
    if (b.action === "preview") return res.json({ ok: true, from: FROM, html: render({ ...f, name: String(b.previewName || "").slice(0, 80) || "Rick", email: b.previewEmail && okEmail(String(b.previewEmail)) ? String(b.previewEmail) : "" }).html });
    if (b.action !== "send") return res.status(400).json({ ok: false, error: "Unknown request." });

    if (!process.env.RESEND_API_KEY) return res.status(503).json({ ok: false, error: "Email isn't set up (no Resend key)." });
    if (!f.subject) return res.status(400).json({ ok: false, error: "Add a subject." });
    if (f.message.length < 20) return res.status(400).json({ ok: false, error: "Write the message." });
    if (f.address.length < 10) return res.status(400).json({ ok: false, error: "Add your mailing address. The law requires one in every promotional email." });

    if (b.test) {
      const to = String(b.test).trim().toLowerCase();
      if (!okEmail(to)) return res.status(400).json({ ok: false, error: "Enter an email for the test." });
      await resend("emails", { ...mail(to, "Rick", f), subject: `[TEST] ${f.subject}` });
      return res.json({ ok: true, test: true, sent: 1 });
    }
    if (!lists.length && !b.to) return res.status(400).json({ ok: false, error: "Pick who to send to." });
    const a = await audience(lists, campaign, b.to, b.toName);
    if (Number(b.confirm) !== a.send.length) return res.status(409).json({ ok: false, changed: true, count: a.send.length, error: `The list changed: it's ${a.send.length} people now. Check it and send again.` });
    let sent = 0; const failed = [];
    for (let i = 0; i < a.send.length; i += 100) {
      const chunk = a.send.slice(i, i + 100);
      try {
        await resend("emails/batch", chunk.map((p) => mail(p.email, p.name, f)));
        await Promise.all(chunk.map((p) => put(`broadcast-sent/${campaign}/${emailKey(p.email)}.json`, JSON.stringify({ at: new Date().toISOString() }), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true })));
        sent += chunk.length;
      } catch (e) { console.error("tup broadcast:", e.message); failed.push(...chunk.map((p) => p.email)); }
    }
    await put(`broadcasts/${Date.now()}.json`, JSON.stringify({ at: new Date().toISOString(), campaign, lists, subject: f.subject, sent, failed }), { access: "private", contentType: "application/json", addRandomSuffix: false });
    return res.json({ ok: failed.length === 0, sent, failed: failed.length, error: failed.length ? `${failed.length} didn't send. Press Send again to retry just those.` : undefined });
  } catch (err) {
    console.error("tup broadcast:", err);
    return res.status(500).json({ ok: false, error: "Something went wrong. Try again." });
  }
}
