/* TUP ad player: phones (<768px wide) get the 9:16 cut, everything else 16:9. Nothing downloads until play. */
(function () {
  var SRC = {
    wide: { video: '/tup-ad-texas-news-told-by-texans-wide.mp4', poster: '/tup-ad-poster-wide.jpg' },
    tall: { video: '/tup-ad-texas-news-told-by-texans-tall.mp4', poster: '/tup-ad-poster-tall.jpg' }
  };
  var phone = window.matchMedia('(max-width: 767px)');
  document.querySelectorAll('[data-tup-ad]').forEach(function (box) {
    var v = box.querySelector('video'), btn = box.querySelector('.ta-play');
    var shape = function () { return phone.matches ? 'tall' : 'wide'; };
    var current = '';
    function setShape() {
      if (box.classList.contains('is-playing')) return;      // never swap a video someone is watching
      var s = shape(); if (s === current) return; current = s;
      box.classList.toggle('is-tall', s === 'tall');
      v.poster = SRC[s].poster; v.removeAttribute('src'); v.load();
    }
    setShape();
    if (phone.addEventListener) phone.addEventListener('change', setShape);
    btn.addEventListener('click', function () {
      v.src = SRC[current].video; v.controls = true;
      box.classList.add('is-playing');
      var p = v.play(); if (p && p.catch) p.catch(function () {});
    });
    v.addEventListener('ended', function () { v.controls = false; box.classList.remove('is-playing'); });
  });
})();
