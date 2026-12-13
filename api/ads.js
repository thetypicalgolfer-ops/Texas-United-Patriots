// GET /api/ads → the ads that are live right now, newest first (see api/_ads.js). Read by tup-ad.js and /watch.
import { liveAds, cacheHeader } from "./_ads.js";

export default function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", cacheHeader(300));
  res.setHeader("X-Robots-Tag", "noindex");
  res.status(200).json({ ads: liveAds() });
}
