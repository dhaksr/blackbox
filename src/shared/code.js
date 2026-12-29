// Turns the recorded game into a block of letters for an email, and back.
var ReportCode = (function () {
  'use strict';
  function sum(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
  }
  function through(bytes, stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()
      .then(function (b) { return new Uint8Array(b); });
  }
  function letters(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function bytesOf(text) {
    var s = atob(text.replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  /** Older browsers cannot compress; their code is longer (0 instead of 1). */
  function encode(data) {
    var plain = new TextEncoder().encode(JSON.stringify(data));
    var pack = Promise.resolve().then(function () { return through(plain, new CompressionStream('deflate-raw')); })
      .then(function (b) { return ['1', letters(b)]; }, function () { return ['0', letters(plain)]; });
    return pack.then(function (p) { return '[[GAME.' + p[0] + '.' + sum(p[1]) + '.' + p[1] + '.END]]'; });
  }

  /** Finds the block in a whole email, also when it was quoted or its lines were broken. */
  function decode(text) {
    var tight = text.replace(/[\s>\u00a0\u200b]/g, '');
    var m = /\[\[GAME\.([01])\.([0-9a-z]+)\.([\w-]+)\.END\]\]/.exec(tight);
    if (!m) {
      return Promise.reject(new Error(tight.indexOf('[[GAME.') >= 0
        ? 'The game code is cut off at the end. Ask the sender to use Copy report and paste it into the email.'
        : 'There is no game code in this text. It starts with [[GAME and ends with END]].'));
    }
    if (sum(m[3]) !== m[2]) return Promise.reject(new Error('The game code was changed on the way, so it cannot be replayed.'));
    return Promise.resolve().then(function () {
      var b = bytesOf(m[3]);
      return m[1] === '1' ? through(b, new DecompressionStream('deflate-raw')) : b;
    }).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
  }
  return { encode: encode, decode: decode };
})();
