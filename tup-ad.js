/* TUP ad player, same rules as the Rockstarr casting film (Bart, 2026-12-09: "I want it to perform like how I have my
   video on RSM… if you scroll it stops playing and all the other rules that follow"):
   1. Plays muted on a loop while it's on screen (35% in view); pauses off screen (saves data on phones).
   2. "Watch with sound" restarts it from the top with sound and player controls.
   3. With sound on, scrolling down past it (it leaves through the top) turns the sound off, back to the quiet loop,
      paused; scrolling back up past it leaves the sound alone. Not while it's full screen.
   4. Leaving full screen puts it back to the quiet loop, still playing.
   5. Full screen shows the whole video with black bars (tup-ad.css).
   6. Share sends only the link /watch (the phone's share sheet, or copy the link); no extra text, so Messages/iMessage show just the preview card.
   Phones (<768 px wide) get the 9:16 cut, everything else 16:9. */
(function () {
  var SRC = {
    wide: { video: '/tup-ad-texas-news-told-by-texans-wide.mp4', poster: '/tup-ad-poster-wide.jpg' },
    tall: { video: '/tup-ad-texas-news-told-by-texans-tall.mp4', poster: '/tup-ad-poster-tall.jpg' }
  };
  var phone = window.matchMedia('(max-width: 767px)');
  var fsEl = function () { return document.fullscreenElement || document.webkitFullscreenElement; };

  document.querySelectorAll('[data-tup-ad]').forEach(function (box) {
    var v = box.querySelector('video'), btn = box.querySelector('.ta-play');
    var soundOn = false, visible = false, current = '';

    function setShape() {
      if (soundOn) return;                                   // never swap a video someone is listening to
      var s = phone.matches ? 'tall' : 'wide'; if (s === current) return; current = s;
      box.classList.toggle('is-tall', s === 'tall');
      v.poster = SRC[s].poster; v.src = SRC[s].video; v.load();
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
        if (!e.isIntersecting && e.boundingClientRect.top < 0 && !fsEl()) { quiet(); v.pause(); }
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
  });

  document.querySelectorAll('[data-tup-ad-share]').forEach(function (b) {
    var label = b.querySelector('span');
    b.addEventListener('click', function () {
      var url = location.origin + '/watch';   // link only: chat apps then show just the card, no URL text
      if (navigator.share) { navigator.share({ url: url }).catch(function () {}); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () {
        label.textContent = 'Link copied'; setTimeout(function () { label.textContent = 'Share'; }, 1800);
      }).catch(function () { window.prompt('Copy this link:', url); });
      else window.prompt('Copy this link:', url);
    });
  });
})();
