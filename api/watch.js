// GET /watch/<slug> (rewrite → /api/watch?slug=<slug>): one ad's own page, with its own preview card for sharing
// (Bart, 2026-12-12: "a page where all the ads will accumulate on the website and also help drive traffic").
// An ad that isn't live yet (or doesn't exist) sends people to /watch, so nothing shows before its `live` time.
// Page chrome = api/_watch-template.html (made from watch.html); share buttons = api/_share-bar.html.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { liveAds, cacheHeader, SITE } from "./_ads.js";

const DIR = join(process.cwd(), "api");
const TEMPLATE = readFileSync(join(DIR, "_watch-template.html"), "utf8");
const SHARE = readFileSync(join(DIR, "_share-bar.html"), "utf8");
const e = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

function card(a, isNew) {
  return `<a class="ta-card" href="/watch/${e(a.slug)}"><div class="im"><img src="${e(a.posterWide)}" alt="${e(a.title)}" loading="lazy" width="1280" height="720" /><span class="pl">${PLAY}</span><span class="ln">${e(a.length)}</span>${isNew ? '<span class="nw">New</span>' : ""}</div><div class="tx"><div class="k">${e(a.kicker)}</div><h3>${e(a.title)}</h3><span class="go">Watch &rarr;</span></div></a>`;
}

export function renderPage(ad, live) {
  const url = `${SITE}/watch/${ad.slug}`;
  const title = `Watch: ${ad.title} (Video) | Texas United Patriots`;
  const ogTitle = `${ad.title} ▶ Watch (${ad.length})`;
  const head = `    <title>${e(title)}</title>
    <meta name="description" content="${e(ad.description)}" />
    <link rel="canonical" href="${url}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <meta property="og:type" content="video.other" />
    <meta property="og:site_name" content="Texas United Patriots" />
    <meta property="og:title" content="${e(ogTitle)}" />
    <meta property="og:description" content="${e(ad.blurb)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${SITE}${ad.card}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${e(ad.cardAlt)}" />
<meta property="og:video" content="${SITE}${ad.wide}" />
<meta property="og:video:secure_url" content="${SITE}${ad.wide}" />
<meta property="og:video:type" content="video/mp4" />
<meta property="og:video:width" content="1920" />
<meta property="og:video:height" content="1080" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${e(ogTitle)}" />
    <meta name="twitter:description" content="${e(ad.blurb)}" />
    <meta name="twitter:image" content="${SITE}${ad.card}" />
`;
  const ld = {
    "@context": "https://schema.org", "@type": "VideoObject", name: `${ad.title}: Texas United Patriots`,
    description: ad.description, thumbnailUrl: `${SITE}${ad.posterWide}`, contentUrl: `${SITE}${ad.wide}`,
    embedUrl: url, uploadDate: ad.live, duration: ad.duration,
    publisher: { "@type": "Organization", name: "Texas United Patriots", url: SITE },
  };
  const others = live.filter((a) => a.slug !== ad.slug);
  const main = `        <section class="tup-adband" style="padding-top:120px" aria-label="${e(ad.title)}">
            <div class="container mx-auto px-6 md:px-12">
                <div class="ta-grid">
                    <div class="ta-copy">
                        <span class="ta-kick">${e(ad.kicker)}</span>
                        <h1>${e(ad.head[0])} <span class="ta-nb">${e(ad.head[1])}</span></h1>
                        <p>${e(ad.blurb)}</p>
                        <a class="ta-btn" href="/members.html#join">Try it free for 7 days</a>
                    </div>
                    <div class="ta-media">
                    <div class="tup-ad" data-tup-ad="${e(ad.slug)}">
                        <video muted loop playsinline preload="metadata" poster="${e(ad.posterWide)}" title="Texas United Patriots: ${e(ad.title)}"></video>
                        <button class="ta-play" type="button" aria-label="Watch the video with sound"><span>${PLAY}Watch with sound</span></button>
                        <span class="ta-len">${e(ad.length)}</span>
                    </div>
                    <div class="ta-under"><button class="ta-share" type="button" data-tup-ad-share aria-label="Share this video"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M12 3v13"/><path d="m7 8 5-5 5 5"/></svg><span>Share</span></button></div>
                    </div>
                </div>
            </div>
        </section>
        <section class="ta-sharewrap" aria-label="Share">
            <div class="container mx-auto px-6 md:px-12"><div class="ta-libin">
                ${SHARE.replace("{label}", "Share this video")}
                <a class="ta-all" href="/watch">Every TUP video &rarr;</a>
            </div></div>
        </section>${others.length ? `
        <section class="ta-libwrap" aria-label="More Texas United Patriots videos">
            <div class="container mx-auto px-6 md:px-12"><div class="ta-libin">
                <h2>More videos</h2>
                <div class="ta-lib">${others.map((a) => card(a, false)).join("")}</div>
            </div></div>
        </section>` : ""}`;
  return TEMPLATE.replace("{{HEAD}}", () => head)
    .replace("{{LDJSON}}", () => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`)
    .replace("{{MAIN}}", () => main);
}

export default function handler(req, res) {
  const slug = String(req.query.slug || "").toLowerCase().replace(/\.html$/, "");
  const live = liveAds();
  const ad = live.find((a) => a.slug === slug);
  if (!ad) {
    // Unknown, or not live yet: no page, no early peek. Short cache so a premiere appears right on time.
    res.setHeader("Cache-Control", cacheHeader(60));
    res.setHeader("Location", "/watch");
    return res.status(302).end();
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", cacheHeader(600));
  res.status(200).send(renderPage(ad, live));
}
