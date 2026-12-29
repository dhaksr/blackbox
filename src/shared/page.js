(function () {
  'use strict';
  var GAMES = /*GAMES*/;
  // Never written out in full, in the page or in its links, to keep it from spammers.
  var HOST = ['/*EMAIL_HOST*/'].join('.');
  var EMAIL = '/*EMAIL_NAME*/' + String.fromCharCode(64) + HOST;

  var VERSION = '/*VERSION*/';

  function $(id) { return document.getElementById(id); }

  // The page that led here is in the address, such as report.html?from=2048.
  var from = (/[?&]from=([\w-]+)/.exec(location.search) || [])[1];
  if (Object.prototype.hasOwnProperty.call(GAMES, from)) {
    $('back').href = from + '.html';
    $('back-name').textContent = GAMES[from];
    if ($('game')) $('game').value = GAMES[from];
  }

  // ------------------------------------------------------------ The report

  var kept = null, code = '';

  /** What src/shared/recorder.js has kept for the chosen game. */
  function look() {
    var id = Object.keys(GAMES).filter(function (g) { return GAMES[g] === $('game').value; })[0];
    kept = null;
    code = '';
    try { kept = JSON.parse(localStorage.getItem('report.' + id)); } catch (e) { /* the browser blocks storage */ }
    show();
    if (!kept) return;
    var mine = kept;
    ReportCode.encode({ v: 1, game: kept.game, version: VERSION, parts: kept.parts, end: kept.end, w: kept.w, h: kept.h })
      .then(function (c) { if (kept === mine) { code = c; show(); } });
  }
  function subject() { return 'Bug report: ' + $('game').value; }
  function report(withCode) {
    return 'What happened:\n' + ($('what').value.trim() || '(not filled in)') + '\n\n' +
      'Where: ' + $('game').value + '\n' +
      'Version: ' + VERSION + '\n' +
      'Browser: ' + navigator.userAgent + '\n' +
      'Window: ' + (kept ? kept.w + ' x ' + kept.h : innerWidth + ' x ' + innerHeight) + '\n' +
      (kept && kept.errors.length ? 'Errors: ' + kept.errors.join('; ') + '\n' : '') +
      (kept && kept.labels.length ? '\nLast moves, newest at the end:\n' + kept.labels.map(function (l) { return '- ' + l; }).join('\n') + '\n' : '') +
      (!code ? '' : withCode === false ? '\nGame code: please paste it here. It has been copied for you.\n'
        : '\nGame code, so that we can replay what happened:\n' + code + '\n');
  }
  function show() {
    $('preview').textContent = 'To: ' + $('preview').dataset.to + '\nSubject: ' + subject() + '\n\n' + report();
    $('replay').hidden = !code;
    $('replay').href = 'replay.html#' + code;
  }
  if ($('what')) {
    $('what').addEventListener('input', show);
    $('game').addEventListener('change', look);
    window.addEventListener('pageshow', look);
    look();
  }

  /**
   * The address of a new email. Too long an address opens nothing at all (Chrome
   * on Windows stops at 2,000 letters), so then the report is copied, to be pasted.
   */
  function compose(start, limit) {
    function url(text) { return start + encodeURIComponent(text.replace(/\n/g, '\r\n')); }
    if (url(report()).length <= limit) return url(report());
    var short = url(report(false));
    if (code && short.length <= limit) { copy(code); return short; }
    copy(report());
    return url('Please paste the report here. It has been copied for you.');
  }
  function mailto() {
    var start = 'mailto:' + EMAIL + '?subject=';
    if (!$('what')) return start + encodeURIComponent('Offline Games');
    return compose(start + encodeURIComponent(subject()) + '&body=', /Windows/.test(navigator.userAgent) ? 1900 : 30000);
  }
  function gmail() {
    return compose('https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(EMAIL) + '&su=' + encodeURIComponent(subject()) + '&body=', 7000);
  }
  [['send', mailto], ['gmail', gmail]].forEach(function (way) {
    var link = $(way[0]);
    if (!link) return;
    link.addEventListener('click', function () {
      link.href = way[1]();
      setTimeout(function () { link.href = '#' + way[0]; }, 0);
    });
  });

  /** For browsers that keep the clipboard from pages opened as a file. */
  function copyOldWay(text) {
    var box = document.createElement('textarea'), done = false;
    box.value = text;
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.append(box);
    box.select();
    try { done = document.execCommand('copy'); } catch (e) { /* not copied */ }
    box.remove();
    return done;
  }
  function say(done) {
    $('status').textContent = done ? 'Copied.' : 'Copying is blocked here. Please select the text and copy it.';
  }

  function copy(text) {
    if (!navigator.clipboard) return say(copyOldWay(text));
    navigator.clipboard.writeText(text).then(function () { say(true); }, function () { say(copyOldWay(text)); });
  }
  if ($('copy')) {
    $('copy').addEventListener('click', function () {
      copy($('what') ? report() : EMAIL);
      $('copy').focus();
    });
  }
})();
