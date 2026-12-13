// GET /video-sitemap.xml (rewrite) → a Google video sitemap of every LIVE ad page (see api/_ads.js).
import { liveAds, cacheHeader, SITE } from "./_ads.js";

const x = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export default function handler(req, res) {
  const urls = liveAds().map((a) => `  <url>
    <loc>${SITE}/watch/${a.slug}</loc>
    <lastmod>${a.live.slice(0, 10)}</lastmod>
    <video:video>
      <video:thumbnail_loc>${SITE}${a.posterWide}</video:thumbnail_loc>
      <video:title>${x(a.title)}</video:title>
      <video:description>${x(a.description)}</video:description>
      <video:content_loc>${SITE}${a.wide}</video:content_loc>
      <video:player_loc>${SITE}/watch/${a.slug}</video:player_loc>
      <video:duration>${parseInt(a.duration.replace(/\D/g, ""), 10)}</video:duration>
      <video:publication_date>${a.live}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
    </video:video>
  </url>`).join("\n");
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", cacheHeader(3600));
  res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urls}
</urlset>
`);
}
