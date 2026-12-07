/* TUP "Brought to you by" line on the daily Texas news (Bart, 2026-12-06: "build the brought to you by line and
   push it"). The perk the News Sponsor ($500) and Presenting Partner tiers sell.

   Where it shows: every article page (under the share bar, above the story) and the home page Breaking band.
   Who it shows: sponsors in /sponsors.js marked news: true (News Sponsor) or news: "partner" (Presenting Partner).
   A Presenting Partner always wins; otherwise News Sponsors take turns, one per day. With none, the spot shows
   "Your business here" and links to the sign-up form, so the slot sells itself.
   Paid placements are labeled "Sponsor" and their links carry rel="sponsored". */
(function () {
  if (window.__tupNewsSponsor) return; window.__tupNewsSponsor = 1;

  function esc(s) { return String(s || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function asset(p) { return /^(https?:)?\//.test(p) ? p : "/" + String(p).replace(/^\.\//, ""); }
  function pick() {
    var all = (window.TUP_SPONSORS || []).filter(function (s) { return s.news && s.url && s.name; });
    var partner = all.filter(function (s) { return s.news === "partner"; });
    var pool = partner.length ? partner : all;
    if (!pool.length) return null;
    var d = new Date(), day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
    return pool[day % pool.length];
  }

  var CSS =
    ".tns{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px;margin:0 0 32px;padding:16px 18px;border:2px solid #e5e7eb;border-left:6px solid #bf0a30;background:#fafafa;text-decoration:none;color:#1a1c1c;transition:border-color .2s}" +
    ".tns:hover{border-color:#bf0a30}" +
    ".tns-k{font:700 14px/1 'Oswald','Public Sans',sans-serif;text-transform:uppercase;letter-spacing:.16em;color:#5d0011}" +
    ".tns-b{display:flex;align-items:center;gap:12px;min-width:0;flex:1 1 260px}" +
    ".tns-logo{height:44px;width:44px;flex:none;object-fit:contain;background:#fff;border:1px solid #e5e7eb}" +
    ".tns-ic{height:44px;width:44px;flex:none;display:flex;align-items:center;justify-content:center;background:#bf0a30;color:#fff;font:700 22px/1 'Oswald',sans-serif}" +
    ".tns-n{display:block;font:700 20px/1.15 'Oswald','Public Sans',sans-serif;text-transform:uppercase;letter-spacing:.02em;color:#1a1c1c}" +
    ".tns-t{display:block;margin-top:3px;font:400 16px/1.35 'EB Garamond',Georgia,serif;color:#4b5563}" +
    ".tns-go{flex:none;font:700 14px/1 'Oswald',sans-serif;text-transform:uppercase;letter-spacing:.12em;color:#bf0a30;white-space:nowrap}" +
    ".tns-ad{font:600 11px/1 'Public Sans',sans-serif;text-transform:uppercase;letter-spacing:.12em;color:#6b7280;border:1px solid #d1d5db;padding:3px 6px;margin-left:8px;vertical-align:middle}" +
    ".tns-bk{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin-left:auto;font:600 14px/1.2 'Oswald',sans-serif;text-transform:uppercase;letter-spacing:.12em;color:rgba(255,255,255,.65)}" +
    ".tup-breaking .tns-bk a{color:#fff;border-bottom:2px solid #bf0a30;padding-bottom:2px}" +
    ".tup-breaking .bk-head{flex-wrap:wrap}" +
    "@media(max-width:639px){.tns-go{flex-basis:100%}.tns-bk{margin-left:0;flex-basis:100%}}";

  function articleBar(s) {
    if (!s) return '<a class="tns" href="/become-a-sponsor.html?tier=news"><span class="tns-k">Brought to you by</span>' +
      '<span class="tns-b"><span class="tns-ic" aria-hidden="true">&#9733;</span><span><span class="tns-n">Your business here</span>' +
      '<span class="tns-t">Put your name on Texas news every morning.</span></span></span><span class="tns-go">Become a News Sponsor &rarr;</span></a>';
    var logo = s.logo ? '<img class="tns-logo" src="' + esc(asset(s.logo)) + '" alt="">' : '<span class="tns-ic" aria-hidden="true">' + esc(s.name.charAt(0)) + '</span>';
    var m = String(s.blurb || "").match(/^.*?[.!?](\s|$)/), tag = m ? m[0].trim() : (s.blurb || s.city || "");
    return '<a class="tns" href="' + esc(s.url) + '" target="_blank" rel="sponsored noopener"><span class="tns-k">Brought to you by</span>' +
      '<span class="tns-b">' + logo + '<span><span class="tns-n">' + esc(s.name) + '<span class="tns-ad">Sponsor</span></span>' +
      '<span class="tns-t">' + esc(tag) + '</span></span></span><span class="tns-go">Visit &rarr;</span></a>';
  }
  function bandLine(s) {
    return s ? '<span class="tns-bk">Brought to you by <a href="' + esc(s.url) + '" target="_blank" rel="sponsored noopener">' + esc(s.name) + '</a></span>'
             : '<span class="tns-bk">Brought to you by <a href="/become-a-sponsor.html?tier=news">your business here &rarr;</a></span>';
  }

  function render() {
    var s = pick();
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    var prose = document.querySelector("article .prose");
    if (prose && !document.querySelector(".tns")) prose.insertAdjacentHTML("beforebegin", articleBar(s));
    var head = document.querySelector(".tup-breaking .bk-head");
    if (head && !head.querySelector(".tns-bk")) head.insertAdjacentHTML("beforeend", bandLine(s));
  }

  function start() {
    if (window.TUP_SPONSORS) return render();
    var sc = document.createElement("script"); sc.src = "/sponsors.js";
    sc.onload = render; sc.onerror = render; document.head.appendChild(sc);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
