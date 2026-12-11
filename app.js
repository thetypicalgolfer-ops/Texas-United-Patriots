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
  /* Breaking-news alerts (2026-12-10: "add alerts that's most important"). iPhone: only inside the installed app
     (Apple's rule); Android and computers: the app or the browser. The phone asks permission only after a tap. */
  var AL_ON = "tup_alerts_seen", AL_NOT_NOW = "tup_alerts_notnow";
  var b64ToBytes = function (s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); };
  var sameKey = function (sub, key) {
    try { var a = new Uint8Array(sub.options.applicationServerKey), k = b64ToBytes(key); return a.length === k.length && a.every(function (v, i) { return v === k[i]; }); } catch (e) { return true; }
  };
  var post = function (body) {
    return fetch("/api/push", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || "Alerts are unavailable right now."); return j; }); });
  };
  var supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  App.alerts = {
    supported: supported,
    // iPhone/iPad Safari tab: alerts exist only after "Add to Home Screen".
    needsInstall: isIOS && !standalone,
    available: function () { return supported && !(isIOS && !standalone); },
    state: function () {
      if (!App.alerts.available()) return Promise.resolve(isIOS && !standalone ? "install" : "unsupported");
      if (Notification.permission === "denied") return Promise.resolve("blocked");
      return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
        .then(function (sub) { return sub && Notification.permission === "granted" ? "on" : "off"; }, function () { return "off"; });
    },
    enable: function () { // call from a tap
      if (!App.alerts.available()) return Promise.resolve(isIOS ? "install" : "unsupported");
      return Promise.resolve(Notification.requestPermission()).then(function (perm) {
        if (perm !== "granted") return perm === "denied" ? "blocked" : "off";
        return Promise.all([navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(function () { return navigator.serviceWorker.ready; }),
          fetch("/api/push", { cache: "no-store" }).then(function (r) { return r.json(); })])
          .then(function (x) {
            var reg = x[0], key = x[1].publicKey;
            return reg.pushManager.getSubscription().then(function (old) {
              if (old && sameKey(old, key)) return old;
              return (old ? old.unsubscribe() : Promise.resolve()).then(function () { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }); });
            });
          })
          .then(function (sub) { return post({ action: "subscribe", subscription: sub.toJSON(), app: standalone }); })
          .then(function () { try { localStorage.setItem(AL_ON, String(Date.now())); } catch (e) {} return "on"; });
      });
    },
    disable: function () {
      return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
        if (!sub) return "off";
        return post({ action: "unsubscribe", endpoint: sub.endpoint }).catch(function () {}).then(function () { return sub.unsubscribe(); }).then(function () { return "off"; });
      });
    },
  };
  // Keep the server's copy fresh (it drops phones that stop answering): re-save a live subscription once a week.
  if (supported && "Notification" in window && Notification.permission === "granted") {
    window.addEventListener("load", function () {
      var last = 0; try { last = +localStorage.getItem(AL_ON) || 0; } catch (e) {}
      if (Date.now() - last < 7 * 86400000) return;
      navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
        if (sub) return post({ action: "subscribe", subscription: sub.toJSON(), app: standalone }).then(function () { try { localStorage.setItem(AL_ON, String(Date.now())); } catch (e) {} });
      }).catch(function () {});
    });
  }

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
      "padding:6px 12px;border-radius:4px;cursor:pointer;flex:none}" +
      "#tup-alerts-ask{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2350;background:#fff;" +
      "border-top:6px solid #bf0a30;box-shadow:0 10px 40px rgba(0,20,60,.35);padding:18px 18px 16px;max-width:460px;margin:0 auto;" +
      'font:400 16px/1.45 "Public Sans",system-ui,sans-serif;color:#334155}' +
      '#tup-alerts-ask h3{margin:0 0 6px;font:700 20px/1.15 Oswald,"Arial Narrow",sans-serif;text-transform:uppercase;color:#002868}' +
      "#tup-alerts-ask p{margin:0 0 14px}#tup-alerts-ask .row{display:flex;gap:10px;align-items:center}" +
      '#tup-alerts-ask .on{background:#bf0a30;color:#fff;border:0;font:700 15px/1 Oswald,"Arial Narrow",sans-serif;text-transform:uppercase;' +
      "letter-spacing:.12em;padding:14px 20px;cursor:pointer}" +
      '#tup-alerts-ask .no{background:none;border:0;color:#64748b;font:600 15px/1 "Public Sans",sans-serif;padding:14px 8px;cursor:pointer}' +
      "#tup-alerts-ask .msg{margin:10px 0 0;color:#a81817;font-size:14px}";
    (document.head || root).appendChild(st);

    // 5c. Ask once about breaking-news alerts (after a tap, as iPhone requires). "Not now" waits 14 days.
    var askAlerts = function () {
      if (!App.alerts.available() || Notification.permission !== "default") return;
      if (/\/(sign-in|member-welcome|members-admin)\.html$/.test(location.pathname) || document.getElementById("tup-app-pending")) return;
      var nn = 0; try { nn = +localStorage.getItem(AL_NOT_NOW) || 0; } catch (e) {}
      if (Date.now() - nn < 14 * 86400000 || document.getElementById("tup-alerts-ask") || !document.body) return;
      var card = document.createElement("div"); card.id = "tup-alerts-ask"; card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "Breaking news alerts");
      card.innerHTML = "<h3>Get breaking Texas news</h3><p>We'll send you the day's top story and big breaking news. No spam, and you can turn it off any time.</p>" +
        '<div class="row"><button type="button" class="on">Turn on alerts</button><button type="button" class="no">Not now</button></div>';
      var msg = function (t) { var m = card.querySelector(".msg") || card.appendChild(Object.assign(document.createElement("p"), { className: "msg" })); m.textContent = t; };
      card.querySelector(".on").addEventListener("click", function () {
        var btn = this; btn.disabled = true; btn.textContent = "Turning on…";
        App.alerts.enable().then(function (s) {
          if (s === "on") { card.innerHTML = "<h3>Alerts are on</h3><p>You'll get Texas United Patriots breaking news on this phone.</p>"; setTimeout(function () { card.remove(); }, 2600); }
          else if (s === "blocked") { msg("Alerts are blocked for this app. Turn them on in your phone's Settings → Notifications → TX Patriots."); btn.disabled = false; btn.textContent = "Turn on alerts"; }
          else { card.remove(); }
        }, function (e) { msg((e && e.message) || "That didn't work. Try again in a minute."); btn.disabled = false; btn.textContent = "Turn on alerts"; });
      });
      card.querySelector(".no").addEventListener("click", function () { try { localStorage.setItem(AL_NOT_NOW, String(Date.now())); } catch (e) {} card.remove(); });
      document.body.appendChild(card);
    };
    var later = function () { setTimeout(askAlerts, 3500); };
    if (document.readyState === "complete") later(); else window.addEventListener("load", later);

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
    // 6. Website (not inside the app): "Get the App" where people look (Bart, 2026-12-10: "i dont see the apps on the
    //    website"): the red header bar on big screens, the ☰ menu on phones/tablets, the footer, and on phones a slim
    //    bottom banner ("Not now" hides it for 30 days). Never on /app itself or during sign-in/checkout.
    var addLink = function () {
      if (/\/app\.html$/.test(location.pathname)) return;
      var mk = function (cls, text) { var a = document.createElement("a"); a.href = "/app.html"; a.className = cls; a.textContent = text; return a; };
      var css = document.createElement("style");
      css.textContent =
        ".tup-getapp{color:#fff!important;text-decoration:none;white-space:nowrap;font-weight:800;display:inline-flex;align-items:center;gap:7px;" +
        "border-bottom:2px solid rgba(255,255,255,.5);padding-bottom:2px;line-height:1}.tup-getapp:hover{border-bottom-color:#fff}" +
        ".tup-getapp svg,.tup-mgetapp svg{width:1em;height:1em;fill:currentColor;flex:none}" +
        '.tup-mgetapp{display:flex;align-items:center;justify-content:center;gap:10px;min-height:52px;margin-bottom:12px;background:#bf0a30;color:#fff!important;' +
        "font:700 18px/1 Oswald,'Arial Narrow',sans-serif;letter-spacing:.1em;text-transform:uppercase;text-decoration:none}" +
        "#tup-appbar{position:fixed;left:0;right:0;bottom:0;z-index:60;display:flex;align-items:center;gap:12px;background:#002868;color:#fff;" +
        "border-top:4px solid #bf0a30;padding:10px 12px calc(10px + env(safe-area-inset-bottom));box-shadow:0 -6px 24px rgba(0,16,48,.3)}" +
        "#tup-appbar img{width:44px;height:44px;border-radius:10px;flex:none;box-shadow:0 0 0 1.5px rgba(255,255,255,.55)}#tup-appbar .t{flex:1;min-width:0;font:400 14px/1.3 'Public Sans',system-ui,sans-serif}" +
        "#tup-appbar b{display:block;font:700 16px/1.15 Oswald,'Arial Narrow',sans-serif;text-transform:uppercase;letter-spacing:.04em}" +
        "#tup-appbar .go{background:#bf0a30;color:#fff;text-decoration:none;font:700 15px/1 Oswald,'Arial Narrow',sans-serif;text-transform:uppercase;" +
        "letter-spacing:.1em;padding:12px 14px;flex:none}#tup-appbar .x{background:none;border:0;color:rgba(255,255,255,.7);font-size:26px;line-height:1;padding:4px 2px;cursor:pointer;flex:none}" +
        "@media (min-width:1280px){#tup-appbar{display:none}}html.tup-locked #tup-appbar,html.tup-gated #tup-appbar{display:none}";
      (document.head || document.documentElement).appendChild(css);
      var phone = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 1h10a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm0 3v15h10V4H7zm5 16.2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>';
      // a. big screens: red header bar, before "Sign in"
      var acts = document.querySelector(".tup-acts");
      if (acts && !acts.querySelector(".tup-getapp")) { var d = mk("tup-getapp", "Get the App"); d.insertAdjacentHTML("afterbegin", phone); acts.insertBefore(d, acts.firstChild); }
      // b. phones/tablets: ☰ menu, above "Sign in"
      var ms = document.querySelector("#mobileMenu .tup-msignin");
      if (ms && !document.querySelector(".tup-mgetapp")) { var m = mk("tup-mgetapp", "Get the App"); m.insertAdjacentHTML("afterbegin", phone); ms.parentNode.insertBefore(m, ms); }
      // c. footer
      var nav = document.querySelector(".tf-nav");
      if (nav && !nav.querySelector('a[href="/app.html"]')) nav.appendChild(mk("", "Get the App"));
      // d. phones: slim bottom banner
      if (/\/(sign-in|member-welcome|members-admin)\.html$/.test(location.pathname) || !(isIOS || isAndroid) || !document.body) return;
      var hid = 0; try { hid = +localStorage.getItem("tup_appbar_hide") || 0; } catch (e) {}
      if (Date.now() - hid < 30 * 86400000 || document.getElementById("tup-appbar")) return;
      var bar = document.createElement("div"); bar.id = "tup-appbar"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "Get the app");
      bar.innerHTML = '<img src="/icons/icon-192.png" alt=""><div class="t"><b>Get the TUP App</b>Daily Texas news and breaking news alerts on your phone.</div>' +
        '<a class="go" href="/app.html">Get it</a><button type="button" class="x" aria-label="Not now">&times;</button>';
      bar.querySelector(".x").addEventListener("click", function () { try { localStorage.setItem("tup_appbar_hide", String(Date.now())); } catch (e) {} bar.remove(); });
      document.body.appendChild(bar);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addLink); else addLink();
  }
})();
