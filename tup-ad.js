/* TUP ad player, same rules as the Rockstarr casting film (Bart, 2026-12-09: "I want it to perform like how I have my
   video on RSM… if you scroll it stops playing and all the other rules that follow"):
   1. Plays muted on a loop while it's on screen (35% in view); pauses off screen (saves data on phones).
   2. "Watch with sound" restarts it from the top with sound and player controls.
   3. With sound on, scrolling it off screen in EITHER direction (up or down) turns the sound off, back to the quiet
      loop, paused (Bart, 2026-12-10: "I need to kill the video on the scroll up also"). Not while it's full screen.
   4. Leaving full screen puts it back to the quiet loop, still playing.
   5. Full screen shows the whole video with black bars (tup-ad.css).
   6. Share sends only the link (the phone's share sheet, or copy the link); no extra text, so Messages/iMessage show
      just the preview card.
   Phones (<768 px wide) get the 9:16 cut, everything else 16:9.

   2026-12-12 (Bart: "a page where all the ads will accumulate… run it this monday morning at 12am"): which ad plays
   comes from /api/ads (the live list in api/_ads.js). A box with data-tup-ad="" plays the NEWEST live ad and, inside a
   .tup-adband, also takes that ad's kicker/title/blurb; data-tup-ad="<slug>" plays that one ad. If /api/ads can't be
   reached the built-in first ad plays, so the band never goes blank. /watch renders its library from the same list. */
(function () {
  var FALLBACK = [{
    slug: 'texas-news-told-by-texans', title: 'Texas News, Told by Texans', length: '0:40',
    kicker: 'Texas only · No Washington spin', head: ['Texas news, told', 'by Texans.'],
    wide: '/tup-ad-texas-news-told-by-texans-wide.mp4', tall: '/tup-ad-texas-news-told-by-texans-tall.mp4',
    posterWide: '/tup-ad-poster-wide.jpg', posterTall: '/tup-ad-poster-tall.jpg'
  }];
  var phone = window.matchMedia('(max-width: 767px)');
  var fsEl = function () { return document.fullscreenElement || document.webkitFullscreenElement; };
  var bands = [];                                  // bands whose words follow the newest ad: hide them until we know which
  document.querySelectorAll('.tup-adband').forEach(function (b) { if (b.querySelector('[data-tup-ad=""]')) bands.push(b); });
  for (var i = 0; i < bands.length; i++) bands[i].classList.add('ta-loading');

  var adsPromise = (window.fetch ? fetch('/api/ads', { credentials: 'omit' }).then(function (r) {
    if (!r.ok) throw new Error('ads ' + r.status);
    return r.json();
  }).then(function (d) { return d && d.ads && d.ads.length ? d.ads : FALLBACK; }) : Promise.resolve(FALLBACK))
    .catch(function () { return FALLBACK; });
  var timeout = new Promise(function (ok) { setTimeout(function () { ok(null); }, 2500); });

  Promise.race([adsPromise, timeout]).then(function (ads) {
    ads = ads || FALLBACK;
    window.TUP_ADS = ads;
    document.querySelectorAll('[data-tup-ad]').forEach(function (box) {
      var want = box.getAttribute('data-tup-ad');
      var ad = want ? ads.filter(function (a) { return a.slug === want; })[0] : ads[0];
      if (!ad) ad = ads[0];
      var band = box.closest('.tup-adband');
      if (band && !want) fillCopy(band, ad);
      setup(box, ad);
    });
    document.querySelectorAll('[data-tup-ad-share]').forEach(function (b) {
      var media = b.closest('.ta-media'), box = media && media.querySelector('[data-tup-ad]');
      b.dataset.slug = (box && box.dataset.slug) || ads[0].slug;
    });
    for (var j = 0; j < bands.length; j++) bands[j].classList.remove('ta-loading');
    document.dispatchEvent(new CustomEvent('tup-ads', { detail: ads }));
  });

  function fillCopy(band, ad) {
    var k = band.querySelector('.ta-kick'), h = band.querySelector('h1, h2'), p = band.querySelector('.ta-copy p');
    if (k && ad.kicker) k.textContent = ad.kicker;
    if (h && ad.head) {
      h.textContent = ad.head[0] + ' ';
      var nb = document.createElement('span'); nb.className = 'ta-nb'; nb.textContent = ad.head[1]; h.appendChild(nb);
    }
    if (p && ad.blurb) p.textContent = ad.blurb;
  }

  function setup(box, ad) {
    var v = box.querySelector('video'), btn = box.querySelector('.ta-play'), len = box.querySelector('.ta-len');
    var soundOn = false, visible = false, current = '';
    box.dataset.slug = ad.slug;
    v.title = 'Texas United Patriots: ' + ad.title;
    if (len && ad.length) len.textContent = ad.length;

    function setShape() {
      if (soundOn) return;                                   // never swap a video someone is listening to
      var s = phone.matches ? 'tall' : 'wide'; if (s === current) return; current = s;
      box.classList.toggle('is-tall', s === 'tall');
      v.poster = s === 'tall' ? ad.posterTall : ad.posterWide; v.src = s === 'tall' ? ad.tall : ad.wide; v.load();
      if (visible) v.play().catch(function () {});
    }
    function quiet() {                                       // back to the default: muted, looping, no controls
      soundOn = false; v.muted = true; v.loop = true; v.controls = false;
      box.classList.remove('is-playing');
    }
    v.muted = true; v.loop = true; v.playsInline = true;
    setShape();
    if (phone.addEventListener) phone.addEventListener('change', setShape);

    new IntersectionObserver(function (en) {
      var e = en[0]; visible = e.isIntersecting;
      if (soundOn) {
        if (!e.isIntersecting && !fsEl()) { quiet(); v.pause(); }
        return;
      }
      if (e.isIntersecting) v.play().catch(function () {}); else v.pause();
    }, { threshold: 0.35 }).observe(v);

    btn.addEventListener('click', function () {             // "Watch with sound": from the top, with music + controls
      v.currentTime = 0; v.muted = false; v.loop = true; v.controls = true; soundOn = true;
      box.classList.add('is-playing');
      v.play().catch(function () {});
    });

    var wasFs = false;
    function fsChange() {
      var el = fsEl();
      if (el === v) wasFs = true;
      else if (wasFs && !el) { wasFs = false; quiet(); v.play().catch(function () {}); }
    }
    document.addEventListener('fullscreenchange', fsChange);
    document.addEventListener('webkitfullscreenchange', fsChange);
    v.addEventListener('webkitendfullscreen', function () { quiet(); v.play().catch(function () {}); });   // iPhone
  }

  document.querySelectorAll('[data-tup-ad-share]').forEach(function (b) {
    var label = b.querySelector('span');
    b.addEventListener('click', function () {
      // Each ad's own page carries its own preview card (/watch/<slug>); link only, so chat apps show just the card.
      var url = location.origin + '/watch/' + (b.dataset.slug || 'texas-news-told-by-texans');
      if (navigator.share) { navigator.share({ url: url }).catch(function () {}); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () {
        label.textContent = 'Link copied'; setTimeout(function () { label.textContent = 'Share'; }, 1800);
      }).catch(function () { window.prompt('Copy this link:', url); });
      else window.prompt('Copy this link:', url);
    });
  });
})();
