(function () {
  'use strict';
  var GAMES = /*GAMES*/;
  // Never written out in full, in the page or in its links, to keep it from spammers.
  var HOST = ['/*EMAIL_HOST*/'].join('.');
  var EMAIL = '/*EMAIL_NAME*/' + String.fromCharCode(64) + HOST;

  function $(id) { return document.getElementById(id); }

  // The page that led here is in the address, such as report.html?from=2048.
  var from = (/[?&]from=([\w-]+)/.exec(location.search) || [])[1];
  if (Object.prototype.hasOwnProperty.call(GAMES, from)) {
    $('back').href = from + '.html';
    $('back-name').textContent = GAMES[from];
    if ($('game')) $('game').value = GAMES[from];
  }

  function report() {
    return 'What happened:\n' + $('what').value.trim() + '\n\n' +
      'Where: ' + $('game').value + '\n' +
      'Version: /*VERSION*/\n' +
      'Browser: ' + navigator.userAgent + '\n' +
      'Window: ' + innerWidth + ' x ' + innerHeight + '\n';
  }

  if ($('send')) {
    $('send').addEventListener('click', function () {
      var link = this;
      link.href = 'mailto:' + EMAIL + '?subject=' + ($('what')
        ? encodeURIComponent('Bug report: ' + $('game').value) + '&body=' + encodeURIComponent(report().replace(/\n/g, '\r\n'))
        : encodeURIComponent('Offline Games'));
      setTimeout(function () { link.href = '#send'; }, 0);
    });
  }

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
    $('copy').focus();
    return done;
  }
  function say(done) {
    $('status').textContent = done ? 'Copied.' : 'Copying is blocked here. Please select the text and copy it.';
  }

  if ($('copy')) {
    $('copy').addEventListener('click', function () {
      var text = $('what') ? report() : EMAIL;
      if (!navigator.clipboard) return say(copyOldWay(text));
      navigator.clipboard.writeText(text).then(function () { say(true); }, function () { say(copyOldWay(text)); });
    });
  }
})();
