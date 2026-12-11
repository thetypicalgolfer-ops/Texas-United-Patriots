/* Texas United Patriots — the installable app (Bart, 2026-12-10: "make the site installable apps … do not build the
   copyright back way in, just make sure people can be charged and also have a way to sign in").
   Loaded on every page (added by _drafts/seo_extras.py). It:
     1. marks <html class="tup-app"> when running as the installed home-screen app;
     2. registers /sw.js (offline page; installability);
     3. keeps Android's install prompt for /app.html (TUPApp.install());
     4. TUPApp.checkoutUrl(): a checkout started in the app carries a random "app-…" code to Stripe, so the app can
        finish the membership itself even if Stripe's return page opened in a separate in-app browser (iPhone);
     5. in the app: no © back way in, and a pending checkout is claimed when she comes back from Stripe;
     6. on the website: a "Get the App" link in the footer. */
(function () {
  "use strict";
  var KEY = "tup_app_checkout";
  var standalone = false;
  try { standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch (e) {}
  var ua = navigator.userAgent || "";
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/.test(ua);
  var root = document.documentElement;
  if (standalone) root.classList.add("tup-app");

  var App = window.TUPApp = {
    standalone: standalone, isIOS: isIOS, isAndroid: isAndroid, prompt: null,
    checkoutUrl: function (link, email) {
      var url = link + "?prefilled_email=" + encodeURIComponent(email || "");
      if (!standalone) return url;
      var ref = "app-" + randomCode();
      try { localStorage.setItem(KEY, JSON.stringify({ ref: ref, at: Date.now() })); } catch (e) {}
      return url + "&client_reference_id=" + ref;
    },
    install: function () {
      if (!App.prompt) return Promise.resolve(false);
      var p = App.prompt; App.prompt = null;
      p.prompt();
      return p.userChoice.then(function (c) { return c && c.outcome === "accepted"; }, function () { return false; });
    },
  };
  function randomCode() {
    var a = new Uint8Array(18);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }

  // 2. Service worker (offline page). Never blocks the page.
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {}); });
  }

  // 3. Android/desktop Chrome: hold the install prompt so the Get the App button can show it.
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); App.prompt = e;
    try { document.dispatchEvent(new CustomEvent("tup-installable")); } catch (x) {}
  });
  window.addEventListener("appinstalled", function () {
    App.prompt = null;
    try { document.dispatchEvent(new CustomEvent("tup-installed")); } catch (x) {}
  });

  if (standalone) {
    // 5a. No © back way in inside the app: the footer © is plain text and wall.js skips its mark.
    var st = document.createElement("style");
    st.textContent = 'html.tup-app a[href$="members-admin.html"]{pointer-events:none;cursor:default;color:inherit;text-decoration:none}' +
      "html.tup-app #tup-backmark{display:none!important}" +
      "#tup-app-pending{position:fixed;left:0;right:0;bottom:0;z-index:2400;background:#002868;color:#fff;" +
      'font:600 15px/1.35 "Public Sans",system-ui,sans-serif;padding:12px 16px calc(12px + env(safe-area-inset-bottom));' +
      "display:flex;gap:12px;align-items:center;justify-content:space-between;box-shadow:0 -4px 18px rgba(0,0,0,.25)}" +
      "#tup-app-pending button{background:transparent;border:1px solid rgba(255,255,255,.6);color:#fff;font:inherit;" +
      "padding:6px 12px;border-radius:4px;cursor:pointer;flex:none}";
    (document.head || root).appendChild(st);

    // 5b. Finish a checkout started in the app (see api/membership.js "app_claim").
    var busy = false, timer = null;
    var pending = function () {
      try {
        var p = JSON.parse(localStorage.getItem(KEY) || "null");
        if (!p || !p.ref) return null;
        if (Date.now() - p.at > 2 * 86400000) { localStorage.removeItem(KEY); return null; }
        return p;
      } catch (e) { return null; }
    };
    var done = function () { try { localStorage.removeItem(KEY); } catch (e) {} bar(false); if (timer) { clearInterval(timer); timer = null; } };
    var bar = function (show) {
      var el = document.getElementById("tup-app-pending");
      if (!show) { if (el) el.remove(); return; }
      if (el || !document.body || /\/member-welcome\.html$/.test(location.pathname)) return;
      el = document.createElement("div"); el.id = "tup-app-pending"; el.setAttribute("role", "status");
      el.innerHTML = "<span>Finishing your membership… Once your payment goes through, you'll be signed in here.</span>";
      var b = document.createElement("button"); b.type = "button"; b.textContent = "Dismiss";
      b.addEventListener("click", done);
      el.appendChild(b); document.body.appendChild(el);
    };
    var claim = function () {
      var p = pending();
      if (!p) { bar(false); return; }
      if (busy || /\/member-welcome\.html$/.test(location.pathname)) return;
      busy = true; bar(true);
      fetch("/api/membership", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "app_claim", ref: p.ref }) })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (j) {
          busy = false;
          if (j.pending) return;                                  // not paid yet: keep waiting
          if (j.ok && j.member) { done(); if (!j.already) location.href = "/sign-in.html?welcome=1"; return; }
          if (j.full || j.signin || j.limit) { done(); location.href = "/sign-in.html"; return; }
        }, function () { busy = false; });
    };
    var start = function () {
      claim();
      // Coming back from Stripe's sheet may not fire any page event, so check every 6 s for 30 minutes after a checkout starts.
      var p = pending();
      if (p && !timer && Date.now() - p.at < 30 * 60000) {
        timer = setInterval(function () { var q = pending(); if (!q || Date.now() - q.at > 30 * 60000) { clearInterval(timer); timer = null; return; } claim(); }, 6000);
      }
    };
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") start(); });
    window.addEventListener("focus", start);
    window.addEventListener("pageshow", start);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  } else {
    // 6. Website footer: a "Get the App" link (not shown inside the app).
    var addLink = function () {
      if (/\/app\.html$/.test(location.pathname)) return;
      var nav = document.querySelector(".tf-nav");
      if (!nav || nav.querySelector('a[href="/app.html"]')) return;
      var a = document.createElement("a"); a.href = "/app.html"; a.textContent = "Get the App";
      nav.appendChild(a);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addLink); else addLink();
  }
})();
