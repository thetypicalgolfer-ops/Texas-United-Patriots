// Every Texas United Patriots ad, newest first (Bart, 2026-12-12: "a page where all the ads will accumulate on the
// website and also help drive traffic"). ONE list feeds the homepage/members player (via /api/ads), the Watch page
// (/watch), each ad's own page (/watch/<slug>) and the video sitemap.
//
// An ad is invisible everywhere until its `live` time: before that /api/ads leaves it out, /watch/<slug> redirects to
// /watch, and the video sitemap skips it. Ad 2 goes live Monday 2026-12-14 00:00 CST (= 06:00 UTC) on Bart's word.
//
// To add an ad: put its files at the site root (16:9 + 9:16 mp4, two posters, a 1200x630 share card), add an entry
// at the TOP of this list, set `live`, push. Nothing else changes.
export const ADS = [
  {
    slug: "wear-the-star",
    live: "2026-12-14T06:00:00Z",
    kicker: "Star Day · January 12",
    title: "You Were Never the Only One",
    head: ["You were never", "the only one."],
    blurb: "They need every one of you to think you're the only one. Look around. You never were. On January 12, wear the star.",
    description: "Texas United Patriots: \"You Were Never the Only One.\" Fed-up Texans who thought they were alone spot a small silver star on strangers. Star Day is January 12: wear the star. Watch the 40-second video, then try Texas United Patriots free for 7 days.",
    cardAlt: "A man and a woman in a crowded office elevator, each wearing a small silver star, beside the words You were never the only one, with a red play button",
    length: "0:40", duration: "PT40S",
    wide: "/tup-ad-wear-the-star-wide.mp4", tall: "/tup-ad-wear-the-star-tall.mp4",
    posterWide: "/tup-ad-wear-the-star-poster-wide.jpg", posterTall: "/tup-ad-wear-the-star-poster-tall.jpg",
    card: "/tup-ad-wear-the-star-share.jpg",
  },
  {
    slug: "texas-news-told-by-texans",
    live: "2026-12-09T07:30:00Z",
    kicker: "Texas only · No Washington spin",
    title: "Texas News, Told by Texans",
    head: ["Texas news, told", "by Texans."],
    blurb: "January 12, the Texas Legislature goes back to work: 140 days and thousands of bills. Two new Texas stories every morning, straight talk and no Washington spin.",
    description: "January 12, the Texas Legislature goes back to work: 140 days, thousands of bills. Texas United Patriots gives you two new Texas stories every morning. Texas only, straight talk, no Washington spin. Try it free for 7 days.",
    cardAlt: "A smiling Texas rancher on his porch at sunrise beside the words Texas News, Told by Texans, with a red play button",
    length: "0:40", duration: "PT40S",
    wide: "/tup-ad-texas-news-told-by-texans-wide.mp4", tall: "/tup-ad-texas-news-told-by-texans-tall.mp4",
    posterWide: "/tup-ad-poster-wide.jpg", posterTall: "/tup-ad-poster-tall.jpg",
    card: "/tup-watch-card.jpg",
  },
];

export const SITE = "https://texasunitedpatriots.org";

export function liveAds(now = Date.now()) {
  return ADS.filter((a) => Date.parse(a.live) <= now).sort((a, b) => Date.parse(b.live) - Date.parse(a.live));
}

// Seconds until the next ad goes live (caps edge caching so a premiere shows up on time), or null.
export function secondsToNextLive(now = Date.now()) {
  const next = ADS.map((a) => Date.parse(a.live)).filter((t) => t > now).sort((a, b) => a - b)[0];
  return next ? Math.max(1, Math.ceil((next - now) / 1000)) : null;
}

export function cacheHeader(maxAge = 300, now = Date.now()) {
  const wait = secondsToNextLive(now);
  const s = wait ? Math.min(maxAge, wait) : maxAge;
  return `public, max-age=0, s-maxage=${s}, stale-while-revalidate=${wait ? 0 : 60}`;
}
