// Anonymous visit counts (GoatCounter: no cookies). Sends the section only, never which page in it; off on localhost.
(function () {
  if (/^(localhost|127\.|\[::1\]$)/.test(location.hostname)) return;
  var section = location.pathname.replace(/[^/]*$/, '');
  window.goatcounter = { path: section, title: section, referrer: function (r) { return r.indexOf(location.origin) === 0 ? '' : r; } };
  var e = document.createElement('script');
  e.async = true; e.dataset.goatcounter = 'https://mendbej.goatcounter.com/count'; e.src = 'https://gc.zgo.at/count.js';
  document.head.appendChild(e);
})();
