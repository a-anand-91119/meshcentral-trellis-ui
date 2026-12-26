/* For servers that open this interface at their main address, see "Make it the first page" in docs/install.md.
   MeshCentral's own page is then still at /login, and browsers remember that address. This script sends whoever opens it here.
   /login?stock=1 opens MeshCentral's page, for as long as the tab is open. */
(() => {
  const { pathname, search, hash } = location;
  // Frames and small windows are opened by this interface itself, which needs the server's page in them.
  if (window.top !== window.self || window.opener) return;
  // Only /login and /domain/login. With two slashes at the start this would lead to another site.
  const folder = /^(\/(?:[\w.-]+\/)?)login$/.exec(pathname)?.[1];
  if (!folder) return;
  try {
    if (new URLSearchParams(search).has('stock')) sessionStorage.setItem('_next-stock', '1');
    if (sessionStorage.getItem('_next-stock')) return;
  } catch {
    if (new URLSearchParams(search).has('stock')) return; // a browser that keeps nothing
  }
  // That address leads to this interface, see "rootRedirect" there.
  location.replace(`${folder}${search}${hash}`);
})();
