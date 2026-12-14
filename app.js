/* Texas United Patriots — the installable app (Bart, 2026-12-10: "make the site installable apps … do not build the
   copyright back way in, just make sure people can be charged and also have a way to sign in").
   Loaded on every page (added by _drafts/seo_extras.py). It:
     1. marks <html class="tup-app"> when running as the installed home-screen app;
     2. registers /sw.js (offline page; installability);
     3. keeps Android's install prompt for /app.html (TUPApp.install());
     4. TUPApp.checkoutUrl(): a checkout started in the app carries a random "app-…" code to Stripe, so the app can
        finish the membership itself even if Stripe's return page opened in a separate in-app browser (iPhone);
     5. in the app: no © back way in, and a pending checkout is claimed when she comes back from Stripe;
     6. on the website: a "Get the App" link in the footer;
     7. inside the App Store app (Capacitor, 2026-12-10): native Apple alerts, the native share sheet, and
        "Save story" so stories read offline (the app's own offline page lists them). */
(function () {
  "use strict";
  var KEY = "tup_app_checkout";
  var standalone = false;
  try { standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch (e) {}
  // The App Store app loads this same site inside a native shell; it behaves like the installed app.
  var cap = window.Capacitor;
  var native = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform() && typeof cap.nativePromise === "function");
  if (native) standalone = true;
  var ua = navigator.userAgent || "";
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/.test(ua);
  var root = document.documentElement;
  if (standalone) root.classList.add("tup-app");
  if (native) root.classList.add("tup-native");

  var App = window.TUPApp = {
    standalone: standalone, native: native, isIOS: isIOS, isAndroid: isAndroid, prompt: null,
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
  /* 7a. App Store app: Apple's own push service. The phone's APNs token is saved with /api/push (subscribe_native);
     tapping an alert opens its story. Same App.alerts interface, so /app.html and the ask card work unchanged. */
  var NT = "tup_native_token";
  var nCall = function (plugin, method, opts) { return cap.nativePromise(plugin, method, opts || {}); };
  var nListen = function (plugin, eventName, fn) { try { cap.nativeCallback(plugin, "addListener", { eventName: eventName }, fn); } catch (e) {} };
  var nToken = null;
  var nRegistered = function () {
    return new Promise(function (resolve, reject) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; reject(new Error("The phone didn't answer. Try again in a minute.")); } }, 20000);
      nListen("PushNotifications", "registration", function (d) { if (done) return; done = true; clearTimeout(t); resolve(d && d.value); });
      nListen("PushNotifications", "registrationError", function (e) { if (done) return; done = true; clearTimeout(t); reject(new Error((e && e.error) || "Alerts are unavailable right now.")); });
      nCall("PushNotifications", "register").catch(function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
    });
  };
  var nSave = function (token) {
    return post({ action: "subscribe_native", platform: "ios", token: token }).then(function () {
      nToken = token; try { localStorage.setItem(NT, token); localStorage.setItem(AL_ON, String(Date.now())); } catch (e) {}
    });
  };
  if (native) {
    supported = true;
    App.alerts = {
      supported: true, needsInstall: false,
      available: function () { return true; },
      askable: function () { return nCall("PushNotifications", "checkPermissions").then(function (p) { return /^prompt/.test(p && p.receive); }, function () { return false; }); },
      state: function () {
        return nCall("PushNotifications", "checkPermissions").then(function (p) {
          var r = p && p.receive;
          if (r === "denied") return "blocked";
          var tok = null; try { tok = localStorage.getItem(NT); } catch (e) {}
          return r === "granted" && tok ? "on" : "off";
        }, function () { return "off"; });
      },
      enable: function () {
        return nCall("PushNotifications", "requestPermissions").then(function (p) {
          var r = p && p.receive;
          if (r !== "granted") return r === "denied" ? "blocked" : "off";
          return nRegistered().then(nSave).then(function () { return "on"; });
        });
      },
      disable: function () {
        var tok = null; try { tok = localStorage.getItem(NT); localStorage.removeItem(NT); } catch (e) {}
        return (tok ? post({ action: "unsubscribe_native", token: tok }).catch(function () {}) : Promise.resolve())
          .then(function () { return nCall("PushNotifications", "unregister").catch(function () {}); })
          .then(function () { return "off"; });
      },
    };
    // Tapping an alert opens its story (only ever a page on this site).
    nListen("PushNotifications", "pushNotificationActionPerformed", function (a) {
      var u = a && a.notification && a.notification.data && a.notification.data.url;
      if (typeof u === "string" && /^\/[A-Za-z0-9/_.\-?=&#%]*$/.test(u) && u !== location.pathname) location.href = u;
    });
    // Apple can change a phone's token: when alerts are on, re-register at launch and re-save if it changed or weekly.
    window.addEventListener("load", function () {
      var tok = null, last = 0; try { tok = localStorage.getItem(NT); last = +localStorage.getItem(AL_ON) || 0; } catch (e) {}
      if (!tok) return;
      nCall("PushNotifications", "checkPermissions").then(function (p) {
        if (!p || p.receive !== "granted") return;
        return nRegistered().then(function (t) { if (t && (t !== tok || Date.now() - last > 7 * 86400000)) return nSave(t); });
      }).catch(function () {});
    });
  }
  // Keep the server's copy fresh (it drops phones that stop answering): re-save a live subscription once a week.
  if (!native && supported && "Notification" in window && Notification.permission === "granted") {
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
      if (!App.alerts.available()) return;
      if (native) { if (!askAlerts.ok) { App.alerts.askable().then(function (yes) { if (yes) { askAlerts.ok = true; askAlerts(); } }); return; } }
      else if (Notification.permission !== "default") return;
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
    // Official store badges. Until the apps are live in the stores these two links are empty: the badges then say
    // "Coming soon" and open /app (the home-screen app that works today). Paste each store link here when it's live.
    var STORE = { ios: "", android: "" };
    var BADGE_CSS =
      ".tup-stores{display:flex;flex-direction:column;align-items:center;gap:10px;margin:22px 0 4px;text-align:center}" +
      ".tup-stores .lbl{font:600 12px/1 Oswald,'Arial Narrow',sans-serif;letter-spacing:.22em;text-transform:uppercase;color:rgba(255,255,255,.75)}" +
      ".tup-stores .row{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}" +
      ".tup-stores a,.tup-stores span.b{display:block;line-height:0;border-radius:9px;transition:transform .15s ease,opacity .15s}" +
      ".tup-stores a:hover{transform:translateY(-1px)}.tup-stores img{height:46px;width:auto;display:block}" +
      "#mobileMenu .tup-stores{margin:0 0 14px}#mobileMenu .tup-stores .lbl{color:inherit;opacity:.7}" +
      ".ga-hero .tup-stores{margin-top:26px}.ga-hero .tup-stores img{width:auto;height:46px;margin:0;border-radius:0;box-shadow:none}";
    var storeBadges = function (box) {
      if (!box || box.querySelector(".row")) return;
      var soon = !STORE.ios || !STORE.android, here = /\/app\.html$/.test(location.pathname);
      box.className = "tup-stores";
      if (!document.getElementById("tup-badge-css")) { var bc = document.createElement("style"); bc.id = "tup-badge-css"; bc.textContent = BADGE_CSS; (document.head || document.documentElement).appendChild(bc); }
      var badge = function (url, src, alt, w) {
        var el = document.createElement(url || !here ? "a" : "span");
        if (el.tagName === "A") { el.href = url || "/app.html"; if (url) { el.target = "_blank"; el.rel = "noopener"; } } else el.className = "b";
        el.innerHTML = '<img src="' + src + '" alt="' + alt + '" width="' + w + '" height="46" loading="lazy">';
        return el;
      };
      box.innerHTML = '<span class="lbl">' + (soon ? "Coming soon to iPhone &amp; Android" : "Get the TX Patriots app") + '</span><div class="row"></div>';
      var row = box.querySelector(".row");
      row.appendChild(badge(STORE.ios, "/icons/badges/app-store.svg", "Download on the App Store", 138));
      row.appendChild(badge(STORE.android, "/icons/badges/google-play.png", "Get it on Google Play", 154));
    };
    // 6. Website (not inside the app): "Get the App" where people look (Bart, 2026-12-10: "i dont see the apps on the
    //    website"): the red header bar on big screens, the ☰ menu on phones/tablets, the footer, and on phones a slim
    //    bottom banner ("Not now" hides it for 30 days). Never on /app itself or during sign-in/checkout.
    var addLink = function () {
      if (/\/app\.html$/.test(location.pathname)) { storeBadges(document.getElementById("ga-stores")); return; }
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
        "@media (min-width:1280px){#tup-appbar{display:none}}html.tup-locked #tup-appbar,html.tup-gated #tup-appbar{display:none}" +
        BADGE_CSS;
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
      // c2. footer + ☰ menu: the App Store and Google Play badges (Bart, 2026-12-11: "those little apple and android logos")
      var top = document.querySelector(".tf-top");
      if (top && !document.querySelector(".tf .tup-stores")) { var fs = document.createElement("div"); top.parentNode.insertBefore(fs, top.nextSibling); storeBadges(fs); }
      var mga = document.querySelector(".tup-mgetapp");
      if (mga && !document.querySelector("#mobileMenu .tup-stores")) { var mst = document.createElement("div"); mga.parentNode.insertBefore(mst, mga.nextSibling); storeBadges(mst); }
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

  if (native) {
    // 7b. The native share sheet for every share button on the site (and anything that calls navigator.share).
    var nShare = function (d) { return nCall("Share", "share", { title: d.title || document.title, text: d.text || undefined, url: d.url || location.href, dialogTitle: "Share" }).catch(function () {}); };
    try { navigator.share = function (d) { return nShare(d || {}); }; navigator.canShare = function () { return true; }; } catch (e) {}
    document.addEventListener("click", function (e) {
      var b = e.target && e.target.closest && e.target.closest(".share-bar .share-btn");
      if (!b || b.getAttribute("data-share") === "copy") return;
      e.preventDefault(); e.stopImmediatePropagation();
      var h = document.querySelector("h1");
      nShare({ title: h ? h.textContent.trim() : document.title, url: location.origin + location.pathname });
    }, true);

    // 7c. "Save story" on article pages: kept on the phone (Preferences "tup_saved"), read offline in the app.
    var SV = "tup_saved", MAX = 50;
    var loadSaved = function () { return nCall("Preferences", "get", { key: SV }).then(function (r) { try { var a = JSON.parse((r && r.value) || "[]"); return Array.isArray(a) ? a : []; } catch (x) { return []; } }, function () { return []; }); };
    var storeSaved = function (a) { return nCall("Preferences", "set", { key: SV, value: JSON.stringify(a.slice(0, MAX)) }); };
    var addSave = function () {
      var bar = document.querySelector(".share-bar"), prose = document.querySelector(".prose");
      if (!bar || !prose || !/^\/articles\//.test(location.pathname) || document.getElementById("tup-save")) return;
      var url = location.origin + location.pathname;
      var st = document.createElement("style");
      st.textContent = "#tup-save{display:inline-flex;align-items:center;gap:8px;margin-top:14px;background:#002868;color:#fff;border:0;" +
        "font:700 15px/1 Oswald,'Arial Narrow',sans-serif;letter-spacing:.1em;text-transform:uppercase;padding:12px 16px;cursor:pointer}" +
        "#tup-save.on{background:#fff;color:#002868;box-shadow:inset 0 0 0 2px #002868}#tup-save svg{width:16px;height:16px;fill:currentColor}" +
        "#tup-save-msg{display:block;margin-top:8px;font:400 14px/1.4 'Public Sans',sans-serif;color:#a81817}";
      document.head.appendChild(st);
      var btn = document.createElement("button"); btn.type = "button"; btn.id = "tup-save";
      var icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12a1 1 0 0 1 1 1v19l-7-4-7 4V3a1 1 0 0 1 1-1z"/></svg>';
      var paint = function (on) { btn.className = on ? "on" : ""; btn.innerHTML = icon + (on ? "Saved for offline" : "Save story"); };
      var msg = document.createElement("span"); msg.id = "tup-save-msg"; msg.hidden = true;
      bar.parentNode.appendChild(btn); bar.parentNode.appendChild(msg);
      loadSaved().then(function (a) { paint(a.some(function (x) { return x.url === url; })); });
      btn.addEventListener("click", function () {
        msg.hidden = true;
        loadSaved().then(function (a) {
          var i = -1; a.forEach(function (x, j) { if (x.url === url) i = j; });
          if (i >= 0) { a.splice(i, 1); return storeSaved(a).then(function () { paint(false); }); }
          // Only what she can read right now: a story behind the members wall can't be saved past it.
          if (root.classList.contains("tup-locked") || document.querySelector(".prose .tup-gated")) {
            msg.textContent = "Members can save stories to read offline. Join free for 7 days."; msg.hidden = false; return;
          }
          var paras = [];
          Array.prototype.forEach.call(prose.querySelectorAll("p, h2, h3, li, blockquote"), function (el) {
            if (el.closest("li") && el.tagName !== "LI") return;
            var t = (el.textContent || "").replace(/\s+/g, " ").trim(); if (t) paras.push(/^H[23]$/.test(el.tagName) ? "## " + t : t);
          });
          var h = document.querySelector("h1"), tm = document.querySelector("time[data-pubdate]");
          a.unshift({ url: url, title: h ? h.textContent.trim() : document.title, date: tm ? tm.textContent.trim() : "", savedAt: Date.now(), paras: paras });
          return storeSaved(a).then(function () { paint(true); });
        }).catch(function () { msg.textContent = "Couldn't save that. Try again."; msg.hidden = false; });
      });
    };
    if (document.readyState === "complete") addSave(); else window.addEventListener("load", addSave);
  }

  // 8. Members get their own site (Bart, 2026-12-14: "if Rick signs in, then it should say, welcome, Rick… it should
  //    look like his own personal website… we don't want to see any ads to join… turn into welcome, thank you for
  //    being a part of this… tell your friends"; and on the article's blue join box: "This blue needs to go, it needs
  //    to be turned into an ad"). The truth is /api/membership (the signed pass). html.tup-member shows the member
  //    versions (.tup-m-only) and hides the join pitches (.tup-nm-only); the localStorage hint only stops a flash
  //    while the check runs. Her first name comes once from /api/membership?account=1 and is kept on the device.
  (function () {
    var HINT = "tup_signed_in", NAME = "tup_member_name", SITE = "https://texasunitedpatriots.org";
    var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; };
    var paint = function (on) { root.classList.toggle("tup-member", !!on); };
    paint(ls(HINT) === "1");
    var esc = function (t) { return String(t || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var first = function () { var n = ls(NAME); try { n = n ? JSON.parse(n).n : ""; } catch (e) { n = ""; } return n || ""; };
    // ", Rick" when we know her name, nothing when we don't (.tup-nn holds the no-name wording, e.g. " back").
    var NM = '<span class="tup-nm"></span>', NN = function (t) { return '<span class="tup-nn">' + t + "</span>"; };
    var fillNames = function () {
      var n = first();
      Array.prototype.forEach.call(document.querySelectorAll(".tup-nm"), function (el) { el.textContent = n ? ", " + n : ""; });
      Array.prototype.forEach.call(document.querySelectorAll(".tup-nn"), function (el) { el.style.display = n ? "none" : ""; });
    };
    var star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.6 7L12 17.5 5.8 21.2l1.6-7L2 9.5l7.1-.6z"/></svg>';

    // ── Tell a friend: the phone's own share sheet, else a small box with Text / Email / Facebook / X / Copy ──
    var shareInfo = function (story) {
      if (story) return { title: document.title, text: "Read this on Texas United Patriots, Texas news told by Texans:", url: SITE + location.pathname };
      return { title: "Texas United Patriots", text: "I'm a member of Texas United Patriots: Texas news, told by Texans. Two new stories every morning. Check it out:", url: SITE + "/" };
    };
    var shareBox = function (d) {
      var old = document.getElementById("tup-sharebox"); if (old) old.remove();
      var u = encodeURIComponent(d.url), body = encodeURIComponent(d.text + " " + d.url);
      var box = document.createElement("div"); box.id = "tup-sharebox"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Tell a friend");
      box.innerHTML = '<div class="sb-card"><button type="button" class="sb-x" aria-label="Close">&times;</button>' +
        '<span class="sb-k">Tell a friend</span><h3>Bring a Texan in.</h3><p>Send Texas United Patriots to someone who should be reading it.</p>' +
        '<div class="sb-row"><a href="sms:?&body=' + body + '">Text</a><a href="mailto:?subject=' + encodeURIComponent(d.title) + "&body=" + body + '">Email</a>' +
        '<a href="https://www.facebook.com/sharer/sharer.php?u=' + u + '" target="_blank" rel="noopener">Facebook</a>' +
        '<a href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(d.text) + "&url=" + u + '" target="_blank" rel="noopener">X</a>' +
        '<button type="button" class="sb-copy">Copy link</button></div><p class="sb-msg" aria-live="polite"></p></div>';
      box.addEventListener("click", function (e) { if (e.target === box || e.target.classList.contains("sb-x")) box.remove(); });
      box.querySelector(".sb-copy").addEventListener("click", function () {
        var msg = box.querySelector(".sb-msg");
        (navigator.clipboard ? navigator.clipboard.writeText(d.url) : Promise.reject()).then(function () { msg.textContent = "Link copied. Paste it to a friend."; }, function () { msg.textContent = d.url; });
      });
      document.body.appendChild(box);
    };
    var share = function (story) {
      var d = shareInfo(story);
      if (navigator.share) { navigator.share(d).catch(function () {}); return; }
      shareBox(d);
    };
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-tup-share]");
      if (!b) return; e.preventDefault(); share(b.getAttribute("data-tup-share") === "story");
    });

    // ── The member versions, placed beside the join pitches they replace ──
    var mk = function (tag, cls, html) { var el = document.createElement(tag); el.className = cls + " tup-m-only"; el.innerHTML = html; return el; };
    var hide = function (el) { if (el) el.classList.add("tup-nm-only"); return el; };
    var after = function (ref, el) { ref.parentNode.insertBefore(el, ref.nextSibling); return el; };
    var sponsorAd = function (slot) {
      var draw = function () {
        var all = (window.TUP_SPONSORS || []).filter(function (s) { return s.name && s.url; });
        var s = all.filter(function (x) { return x.news === "partner"; })[0] || all.filter(function (x) { return x.featured; })[0] || all[0];
        slot.innerHTML = s
          ? '<span class="ad-k">Sponsor</span>' + (s.logo ? '<img src="' + esc(/^(https?:)?\//.test(s.logo) ? s.logo : "/" + s.logo) + '" alt="' + esc(s.name) + '" loading="lazy">' : "") +
            "<h2>" + esc(s.name) + "</h2>" + (s.city ? '<span class="ad-city">' + esc(s.city) + ", Texas</span>" : "") + "<p>" + esc(s.blurb) + "</p>" +
            '<a class="ad-btn" href="' + esc(s.url) + '" target="_blank" rel="sponsored noopener">Visit ' + esc(s.name) + "</a>" +
            '<a class="ad-more" href="/sponsors.html">See all our sponsors</a>'
          : '<span class="ad-k">Advertise</span><h2>Your business here.</h2><p>Put your business in front of Texas United Patriots members every morning.</p>' +
            '<a class="ad-btn" href="/become-a-sponsor.html">Become a sponsor</a>';
      };
      if (window.TUP_SPONSORS) return draw();
      draw(); // placeholder until the list loads
      var sc = document.createElement("script"); sc.src = "/sponsors.js"; sc.onload = draw; document.head.appendChild(sc);
    };
    var build = function () {
      if (document.getElementById("tup-member-css")) return;
      var css = document.createElement("style");
      css.id = "tup-member-css";
      css.textContent =
        "html:not(.tup-member) .tup-m-only{display:none!important}html.tup-member .tup-nm-only{display:none!important}" +
        "@media (min-width:1400px){html.tup-member .tup-red>span:first-child{white-space:nowrap}}" +
        ".tup-welcome{display:inline-flex;align-items:center;gap:clamp(12px,1.2vw,20px);white-space:nowrap}" +
        ".tup-welcome .hi{display:inline-flex;align-items:center;gap:7px;line-height:1}" +
        ".tup-welcome svg,.tup-mwelcome svg,.tup-mtag svg{width:1em;height:1em;fill:currentColor;flex:none}" +
        ".tup-welcome a{background:#fff;color:#bf0a30!important;padding:7px 22px;font-weight:800;text-decoration:none;white-space:nowrap}" +
        ".tup-welcome a:hover{background:#002868;color:#fff!important}" +
        "#mobileMenu .tup-mwelcome{display:flex;align-items:center;justify-content:center;gap:10px;min-height:52px;border:2px solid rgba(255,255,255,.3);" +
        "color:#fff!important;font:600 18px/1 Oswald,'Arial Narrow',sans-serif;letter-spacing:.1em;text-transform:uppercase;text-decoration:none}" +
        // the article rail: a sponsor ad, not the blue join box
        ".tup-railad{background:#fff;color:#1a1c1c;border:1px solid #e3e6ea;border-top:4px solid #bf0a30;padding:1.5rem;box-shadow:0 10px 30px rgba(0,0,0,.08)}" +
        "@media (min-width:1024px){.tup-railad{position:sticky;top:96px}}" +
        ".tup-railad .ad-k{display:inline-block;font:700 .66rem/1 'Public Sans',Helvetica,Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#6b7280;border:1px solid #d1d5db;padding:4px 7px}" +
        ".tup-railad img{display:block;max-width:100%;max-height:90px;margin:1rem 0 0}" +
        ".tup-railad h2{font-family:'Playfair Display',Georgia,serif;font-weight:900;font-size:1.55rem;line-height:1.1;margin:.8rem 0 .3rem;color:#002868}" +
        ".tup-railad .ad-city{display:block;font:700 .78rem/1.3 'Public Sans',Helvetica,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#bf0a30}" +
        ".tup-railad p{font:400 .95rem/1.55 'Public Sans',Helvetica,Arial,sans-serif;color:#374151;margin:.8rem 0 1.1rem}" +
        ".tup-railad .ad-btn{display:block;text-align:center;background:#bf0a30;color:#fff;font:900 .9rem/1.2 'Public Sans',Helvetica,Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:.95rem 1rem;text-decoration:none}" +
        ".tup-railad .ad-btn:hover{background:#002868}" +
        ".tup-railad .ad-more{display:block;text-align:center;margin-top:.7rem;font:600 .82rem 'Public Sans',Helvetica,Arial,sans-serif;color:#4b5563;text-decoration:underline}" +
        // share box
        "#tup-sharebox{position:fixed;inset:0;z-index:2000;background:rgba(5,12,28,.6);display:flex;align-items:center;justify-content:center;padding:16px}" +
        "#tup-sharebox .sb-card{position:relative;background:#fff;color:#0b1b33;max-width:420px;width:100%;padding:26px 22px 20px;border-top:5px solid #bf0a30;box-shadow:0 24px 60px rgba(0,0,0,.4)}" +
        "#tup-sharebox .sb-x{position:absolute;top:6px;right:10px;background:none;border:0;font-size:30px;line-height:1;color:#6b7280;cursor:pointer}" +
        "#tup-sharebox .sb-k{font:700 12px/1 Oswald,'Arial Narrow',sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#bf0a30}" +
        "#tup-sharebox h3{font:700 26px/1.1 Oswald,'Arial Narrow',sans-serif;text-transform:uppercase;margin:8px 0 6px}" +
        "#tup-sharebox p{font:400 16px/1.45 'Public Sans',system-ui,sans-serif;color:#374151;margin:0 0 16px}" +
        "#tup-sharebox .sb-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}" +
        "#tup-sharebox .sb-row a,#tup-sharebox .sb-row button{display:flex;align-items:center;justify-content:center;min-height:48px;background:#002868;color:#fff;border:0;cursor:pointer;" +
        "font:700 15px/1 Oswald,'Arial Narrow',sans-serif;letter-spacing:.1em;text-transform:uppercase;text-decoration:none}" +
        "#tup-sharebox .sb-row .sb-copy{background:#bf0a30;grid-column:1/-1}#tup-sharebox .sb-msg{margin:10px 0 0;font-size:14px;word-break:break-all}" +
        // the homepage "thank you" box (replaces Join Our Patriot Team)
        ".tup-thanks .tt-btns{display:flex;flex-wrap:wrap;gap:10px;margin-top:6px}" +
        ".tup-thanks .tt-btn{display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:0 24px;background:#bf0a30;color:#fff;border:0;cursor:pointer;" +
        "font:700 17px/1 Oswald,'Arial Narrow',sans-serif;letter-spacing:.1em;text-transform:uppercase;text-decoration:none}" +
        ".tup-thanks .tt-btn.alt{background:#002868}" +
        ".tup-mtag{display:inline-flex;align-items:center;gap:8px}";
      (document.head || document.documentElement).appendChild(css);

      // a. header: Welcome, Rick · My Account (Get the App stays)
      var acts = document.querySelector(".tup-acts");
      if (acts) {
        hide(acts.querySelector(".tup-signin")); hide(acts.querySelector(".tup-join"));
        acts.appendChild(mk("span", "tup-welcome", '<span class="hi">' + star + "<span>Welcome" + NN(" back") + NM + '</span></span><a href="/sign-in.html">My Account</a>'));
      }
      // b. phone menu
      var ms = document.querySelector("#mobileMenu .tup-msignin");
      if (ms) { hide(ms); after(ms, mk("a", "tup-mwelcome", star + "<span>Welcome" + NN(" back") + NM + " · My Account</span>")).href = "/sign-in.html"; }
      // c. article rail: the blue join box becomes an ad
      var rail = document.querySelector(".tup-rail > .tup-join");
      if (rail) { hide(rail); sponsorAd(after(rail, mk("div", "tup-railad", ""))); }
      // d. end-of-article "Don't just get mad. Get in." → thank you + send this story to a friend
      var sol = document.querySelector("[data-tup-solution]");
      if (sol) {
        hide(sol);
        after(sol, mk("div", sol.className.replace(/\btup-nm-only\b/, ""),
          '<h3 class="font-headline font-black text-3xl md:text-4xl uppercase tracking-tight mb-4">Thank you' + NM + ".</h3>" +
          '<p class="font-body text-white/85 text-lg mb-7 max-w-2xl mx-auto">You&#x27;re one of the Texans keeping independent Texas news alive. Know someone who should read this story? Send it to them.</p>' +
          '<a href="#" class="tup-sol-btn" data-tup-share="story">Send this story to a friend</a>' +
          '<p class="font-body text-white/70 text-sm mt-4">Every Texan you bring in makes the movement louder.</p>'));
      }
      // e. homepage "Join Our Patriot Team" box → thank you + tell your friends
      var jb = document.querySelector("section.tup-joinbox#join");
      if (jb) {
        hide(jb);
        after(jb, mk("section", "tup-joinbox tup-thanks",
          '<div class="container mx-auto px-6 md:px-12"><div class="tj-grid"><div class="tj-copy"><span class="tj-kick">Member</span>' +
          "<h2>Thank you for standing with us" + NM + ".</h2>" +
          "<p>Your membership keeps independent Texas news coming every morning and puts the movement in every county. We couldn&#x27;t do it without you.</p>" +
          '<ul class="tj-perks"><li>Every story unlocked</li><li>First word on the bills that matter</li><li>Meetups and town halls near you</li></ul></div>' +
          '<div class="tj-card"><h3>Tell your friends</h3><p style="margin:0 0 14px;font-size:16px;line-height:1.45;color:#374151">The movement grows one Texan at a time. Send Texas United Patriots to a friend who should be reading it.</p>' +
          '<div class="tt-btns"><a href="#" class="tt-btn" data-tup-share="site">Tell a friend</a><a href="/sign-in.html" class="tt-btn alt">My Account</a></div></div></div></div>'));
      }
      // f. homepage "Are you in?" banner → thank you
      var aside = document.querySelector('aside[aria-label="Join Texas United Patriots"]');
      if (aside) {
        var c = aside.cloneNode(true); hide(aside);
        c.classList.add("tup-m-only"); c.setAttribute("aria-label", "Thank you for being a member");
        var pp = c.querySelector("p"); if (pp) pp.innerHTML = "50,000+ Texans in all 254 counties, and you&#x27;re one of them. Thank you" + NM + ".";
        var ja = c.querySelector('a[href$="members.html"]'); if (ja) { ja.setAttribute("href", "#"); ja.setAttribute("data-tup-share", "site"); ja.textContent = "Tell a friend"; }
        after(aside, c);
      }
      // g. homepage hero: the eyebrow greets her, the Join button becomes Tell a Friend
      var h1 = document.querySelector("main h1, section h1, h1");
      var eb = h1 && h1.previousElementSibling;
      if (eb && /movement of the people/i.test(eb.textContent) && /\/(index\.html)?$/.test(location.pathname)) {
        var e2 = eb.cloneNode(false); e2.classList.add("tup-m-only");
        e2.innerHTML = '<span class="tup-mtag">' + star + "<span>Welcome" + NN(" back") + NM + "</span></span>";
        hide(eb); after(eb, e2);
      }
      // h. members page: "Become a Member." → "Thank you, Rick."
      if (/\/members(\.html)?$/.test(location.pathname)) {
        var mh = document.querySelector("header h1");
        if (mh) {
          var hc = mh.className; hide(mh);
          after(mh, mk("h1", hc, "Thank you" + NM + "."));
          var mp = mh.parentNode.querySelector("p");
          if (mp) { var pc = mp.className; hide(mp); after(mp, mk("p", pc, 'You already have every story. Know a Texan who should be reading? <a href="#" data-tup-share="site" style="color:#fff;text-decoration:underline">Tell a friend</a>.')); }
        }
      }
      // i. any other "Join" button that goes to the members page (hero, About, Issues…) → Tell a Friend
      Array.prototype.forEach.call(document.querySelectorAll('a[href*="members.html"]'), function (a) {
        if (a.closest("nav, #mobileMenu, footer, .tf, .tup-acts, .tup-rail, [data-tup-solution], .tup-joinbox, aside, .tup-m-only, .tup-nm-only")) return;
        if (!/join|become a member|get in|get involved|sign up/i.test(a.textContent)) return;
        var t = a.cloneNode(true); t.classList.add("tup-m-only"); t.setAttribute("href", "#"); t.setAttribute("data-tup-share", "site");
        var txt = Array.prototype.filter.call(t.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); })[0];
        if (txt) txt.textContent = " Tell a Friend "; else t.textContent = "Tell a Friend";
        hide(a); after(a, t);
      });
      fillNames();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();

    var getName = function () {
      var raw = ls(NAME), c = null; try { c = raw && JSON.parse(raw); } catch (e) {}
      if (c && (c.n || Date.now() - (c.at || 0) < 7 * 864e5)) return; // have it, or Stripe had none and we asked this week
      fetch("/api/membership?account=1", { credentials: "same-origin", cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.member) { ls(NAME, JSON.stringify({ n: String(j.name || "").slice(0, 40), at: Date.now() })); fillNames(); } }, function () {});
    };
    fetch("/api/membership", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || (j.ok === false && !j.member)) return; // check unavailable: keep whatever we showed
        if (j.member) { ls(HINT, "1"); getName(); } else { ls(HINT, null); ls(NAME, null); }
        paint(j.member);
      }, function () {});
  })();
})();
