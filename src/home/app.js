// Offline use needs a web address; a copy opened as a file is offline already.
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () { /* online only */ });
  });
}
