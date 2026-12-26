/* Starts the interface inside a page the MeshCentral server drew itself (see server/views). The built files have a new name
   after every change, so this file, whose name never changes, looks them up in index.html. */
(function () {
  var me = document.currentScript.src;
  function sorry() {
    var r = document.getElementById('root');
    if (r && !r.firstChild) r.textContent = 'This page could not be loaded. Try again later.';
  }
  fetch(new URL('index.html', me), { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw r.status;
      return r.text();
    })
    .then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('link[rel="stylesheet"][href], script[type="module"][src]').forEach(function (old) {
        var name = old.localName === 'link' ? 'href' : 'src',
          url = new URL(old.getAttribute(name), me);
        if (url.origin !== new URL(me).origin) return;
        var el = document.createElement(old.localName);
        if (name === 'href') el.rel = 'stylesheet';
        else el.type = 'module';
        el.onerror = sorry;
        el[name] = url.href;
        document.head.appendChild(el);
      });
    })
    .catch(sorry);
})();
