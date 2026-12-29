(function () {
  'use strict';
  var GAMES = /*GAMES*/, LIVE = /*LIVE*/, VERSION = '/*VERSION*/';
  var report, steps, at, frame, playing = false, busy = true, timer = 0, atEnd = false, notes = [];

  function $(id) { return document.getElementById(id); }
  function send(what) { frame.contentWindow.postMessage(what, '*'); }

  function open(start) {
    clearTimeout(timer);
    busy = true;
    notes = [];
    if (frame) frame.remove();
    frame = document.createElement('iframe');
    frame.title = GAMES[report.game] + ', replayed';
    // The same size as the player's window, made smaller to fit here.
    frame.width = report.w;
    frame.height = report.h;
    frame.src = report.game + '.html#replay=' + encodeURIComponent(JSON.stringify(start));
    $('stage').replaceChildren(frame);
    fit();
  }
  function fit() {
    if (!frame) return;
    var scale = Math.min(1, $('stage').clientWidth / report.w, Math.max(320, innerHeight - 140) / report.h);
    frame.style.transform = 'scale(' + scale + ')';
    $('stage').style.height = report.h * scale + 'px';
  }

  function restart() {
    var first = report.parts[0];
    at = 0;
    atEnd = false;
    open({ s: first.s, r: first.r, going: first.going });
    say('At the start.');
  }
  function showEnd() {
    playing = false;
    atEnd = true;
    // An arcade game that is over keeps no save; its last game can only be started again.
    open({ s: report.end, r: report.parts[0].r, going: true });
    say('The game as it was saved when the report was made.');
  }
  function say(text) {
    $('status').textContent = [text].concat(notes).join(' ');
    $('play').textContent = playing ? 'Pause' : 'Play';
    $('play').disabled = $('next').disabled = atEnd || at >= steps.length;
  }

  /** One press is everything up to the next click, finger or key. */
  function next() {
    if (busy || atEnd || at >= steps.length) return;
    busy = true;
    send({ replay: 'step', entry: steps[at] });
  }
  function done(name) {
    var was = steps[at++], more = steps[at];
    busy = false;
    var middle = more && 'vuqK'.indexOf(more[0]) >= 0 || more && more[0] === 'c' && was[0] === 'u';
    if (name) say('Press ' + at + ' of ' + steps.length + ': ' + name);
    if (at >= steps.length) {
      playing = false;
      // The last press may still be moving pieces.
      timer = setTimeout(function () { send({ replay: 'state' }); }, 600);
    } else if (middle) next();
    else if (playing) timer = setTimeout(next, Math.max(120, more[1] * 100));
    if (at < steps.length) say($('status').textContent.replace(/ (Error|Not found).*/, ''));
  }

  window.addEventListener('message', function (e) {
    if (!frame || e.source !== frame.contentWindow || !e.data) return;
    if (e.data.replay === 'ready') {
      busy = false;
      if (playing) next();
    } else if (e.data.replay === 'done') {
      if (e.data.missing) notes = ['Not found: a button that was pressed here.'];
      done(e.data.name);
    } else if (e.data.replay === 'error') {
      notes = ['Error in the game: ' + e.data.text];
      say($('status').textContent);
    } else if (e.data.replay === 'state' && at >= steps.length) {
      var same = Object.keys(report.end).every(function (k) { return report.end[k] === e.data.saves[k]; });
      say(same ? 'Done. The game ended exactly as in the report.' : 'Done, but the game ended differently from the report. Compare with "Show how it ended".');
    }
  });

  function fail(e) {
    $('result').hidden = true;
    $('problem').textContent = e.message;
  }
  function load(text) {
    playing = false;
    return ReportCode.decode(text).then(function (r) {
      if (r.v !== 1 || !Object.prototype.hasOwnProperty.call(GAMES, r.game) || !Array.isArray(r.parts) || !r.parts.length || !r.parts.every(function (p) { return p && p.s && Array.isArray(p.log); }) || !r.end) {
        throw new Error('This game code is not one that this page knows.');
      }
      report = r;
      report.w = Math.min(4000, Math.max(200, Number(r.w) || 390));
      report.h = Math.min(4000, Math.max(200, Number(r.h) || 844));
      var live = LIVE.indexOf(r.game) >= 0;
      steps = live ? [] : r.parts.reduce(function (all, p) { return all.concat(p.log); }, []);
      $('problem').textContent = '';
      $('result').hidden = false;
      $('title').textContent = GAMES[r.game];
      $('about').textContent = (r.version === VERSION ? 'Same version of the games as here.' : 'Reported on version ' + String(r.version).slice(0, 20) + '; this is ' + VERSION + ', so it may behave differently.') +
        (live ? ' This game never stands still, so it opens at the start of the wave or night it had reached. Its presses are listed in the email.' : '');
      ['play', 'next', 'again'].forEach(function (id) { $(id).hidden = live; });
      if (live) showEnd(); else restart();
    }).catch(fail);
  }

  $('load').addEventListener('click', function () { load($('text').value); });
  $('play').addEventListener('click', function () {
    playing = !playing;
    clearTimeout(timer);
    say($('status').textContent);
    next();
  });
  $('next').addEventListener('click', function () { playing = false; clearTimeout(timer); next(); });
  $('again').addEventListener('click', function () { playing = false; restart(); });
  $('end').addEventListener('click', showEnd);
  window.addEventListener('resize', fit);

  if (location.hash.length > 1) {
    $('text').value = decodeURIComponent(location.hash.slice(1));
    load($('text').value);
  }
})();
