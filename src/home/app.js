// Offline use needs a web address; a copy opened as a file is offline already.
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () { /* online only */ });
  });
}

(function () {
  'use strict';
  var LAST = 'home.last';
  var tiles = Array.prototype.slice.call(document.querySelectorAll('a.game'));
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var timer = 0, rolled = null;

  function $(id) { return document.getElementById(id); }
  function name(tile) { return tile.querySelector('b').textContent; }
  function last() {
    var href = null;
    try { href = localStorage.getItem(LAST); } catch (e) { /* not remembered */ }
    return tiles.filter(function (t) { return t.getAttribute('href') === href; })[0];
  }
  function remember(tile) {
    try { localStorage.setItem(LAST, tile.getAttribute('href')); } catch (e) { /* not remembered */ }
  }
  tiles.forEach(function (t) { t.addEventListener('click', function () { remember(t); }); });

  /** Also when the person comes back to a page that the browser had kept. */
  function show() {
    var t = last();
    clearTimeout(timer);
    timer = 0;
    tiles.forEach(function (x) { x.classList.remove('lit', 'won'); });
    $('chosen').textContent = '';
    $('last').hidden = !t;
    if (t) {
      $('last').href = t.getAttribute('href');
      $('last-name').textContent = name(t);
      $('last-icon').replaceChildren(t.querySelector('svg').cloneNode(true));
    }
    $('quick').hidden = false;
  }
  window.addEventListener('pageshow', show);

  // The light hops from game to game, slows down, and opens the one it stops at.
  $('roll').addEventListener('click', function () {
    if (timer) return;
    var not = rolled || last(), hops = calm.matches ? 1 : 12, lit = null;
    function other(list) {
      var rest = tiles.filter(function (t) { return list.indexOf(t) < 0; });
      return rest[Math.floor(Math.random() * rest.length)];
    }
    var goal = rolled = other([not]);
    (function hop() {
      hops--;
      if (lit) lit.classList.remove('lit');
      lit = hops ? other([lit, goal]) : goal;
      lit.classList.add('lit');
      if (hops) { timer = setTimeout(hop, 60 + 18 * (12 - hops)); return; }
      lit.classList.add('won');
      if (lit.scrollIntoView) lit.scrollIntoView({ block: 'nearest' });
      $('chosen').textContent = name(goal);
      timer = setTimeout(function () { remember(goal); location.href = goal.getAttribute('href'); }, 700);
    })();
  });
})();
