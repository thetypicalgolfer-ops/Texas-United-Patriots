// Sponsor sign-ups from /become-a-sponsor.html (Bart, 2026-12-06: "the form that they fill out… who they are, what
// they do… and a sponsor tier list… because we're going to charge people money"). One private blob per application
// in the same store as readers and members, listed in the back office (members-admin.html).
//   POST /api/sponsors           → save an application
//   GET  /api/sponsors?admin=1   → every application, newest first (x-admin-key)
import { del, get, list, put } from "@vercel/blob";
import crypto from "node:crypto";

const PREFIX = "sponsor-apps/";
const TIERS = new Set(["listing", "featured", "news", "partner"]);
const CATS = new Set(["guns", "gear", "church", "club", "local"]);
const isAdmin = (req) => {
  const k = String(req.headers["x-admin-key"] || "");
  const want = process.env.ADMIN_KEY || "";
  return want.length > 0 && k.length === want.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(want));
};
const clean = (v, n) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

async function readAll() {
  const blobs = [];
  let cursor;
  do {
    const r = await list({ prefix: PREFIX, cursor, limit: 1000 });
    blobs.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  const rows = await Promise.all(
    blobs.map(async (b) => {
      try {
        const r = await get(b.url, { access: "private" });
        if (!r || r.statusCode !== 200) return null;
        return { ...JSON.parse(await new Response(r.stream).text()), _key: b.pathname.slice(PREFIX.length) };
      } catch {
        return null;
      }
    }),
  );
  return rows.filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "DELETE") { // back end Delete button (Bart, 2026-12-11: "there needs to be a way to delete")
      if (!isAdmin(req)) return res.status(401).json({ ok: false, error: "Wrong admin key." });
      const key = String(req.query?.key || "");
      if (!/^[a-z0-9-]+\.json$/i.test(key)) return res.status(400).json({ ok: false, error: "Bad id." });
      const { blobs } = await list({ prefix: PREFIX + key });
      const hit = blobs.filter((x) => x.pathname === PREFIX + key);
      if (hit.length) await del(hit.map((x) => x.url));
      return res.json({ ok: true, deleted: hit.length });
    }
    if (req.method === "GET") {
      if (!isAdmin(req)) return res.status(401).json({ ok: false, error: "Wrong admin key." });
      return res.json({ ok: true, sponsors: await readAll() });
    }
    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ ok: false }); }
    const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    if (clean(b.company_site, 100)) return res.json({ ok: true }); // honeypot: bots fill the hidden field

    const row = {
      tier: clean(b.tier, 20),
      business: clean(b.business, 100),
      category: clean(b.category, 20),
      city: clean(b.city, 80),
      website: clean(b.website, 200),
      about: clean(b.about, 600),
      contact: clean(b.contact, 100),
      email: clean(b.email, 160).toLowerCase(),
      phone: clean(b.phone, 30),
      notes: clean(b.notes, 600),
    };
    if (!TIERS.has(row.tier)) return res.status(400).json({ ok: false, error: "Pick a sponsorship tier." });
    if (!row.business) return res.status(400).json({ ok: false, error: "Enter your business name." });
    if (!CATS.has(row.category)) return res.status(400).json({ ok: false, error: "Pick the kind of business." });
    if (!row.city) return res.status(400).json({ ok: false, error: "Enter your city." });
    if (row.about.length < 10) return res.status(400).json({ ok: false, error: "Tell us what your business does." });
    if (!row.contact) return res.status(400).json({ ok: false, error: "Enter your name." });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) return res.status(400).json({ ok: false, error: "Enter a valid email address." });
    if (row.phone.replace(/\D/g, "").length < 10) return res.status(400).json({ ok: false, error: "Enter a phone number we can reach you at." });
    if (row.website && !/^https?:\/\//i.test(row.website)) row.website = "https://" + row.website;
    if (b.agree !== true) return res.status(400).json({ ok: false, error: "Please agree to the sponsorship terms." });

    row.id = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
    row.at = new Date().toISOString();
    row.status = "new";
    await put(`${PREFIX}${row.id}.json`, JSON.stringify(row), { access: "private", contentType: "application/json", addRandomSuffix: false });
    return res.json({ ok: true, id: row.id });
  } catch (err) {
    console.error("sponsors:", err);
    return res.status(500).json({ ok: false, error: "Something went wrong. Please try again." });
  }
}
