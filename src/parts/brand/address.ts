/* The interface can have an address of its own when the server answers to several names. "address" in branding.json sets it. */

/** "https://next.example.com" out of what was written there. Nothing when that is not a full web address. */
export function site(v: unknown): string | undefined {
  try {
    const u = new URL(typeof v === 'string' ? v.trim() : '');
    return /^https?:$/.test(u.protocol) ? u.origin : undefined;
  } catch {
    return undefined;
  }
}
/** The same page at the interface's own address, when it was opened at another one. */
export function moved(own: string | undefined, here: string): string | undefined {
  const u = new URL(here);
  return own && own !== u.origin ? own + u.pathname + u.search + u.hash : undefined;
}
/** A server that opens this interface at its main address sends browsers to index.html in our folder ("rootRedirect"). Nobody has to see that:
    the address bar shows the main address, and loading the page again leads back here. Nothing when it was opened in another way. */
export function shown(here: string, place: string): string | undefined {
  const u = new URL(here);
  return u.pathname === `${place}index.html` ? new URL(place + '..', u).pathname + u.search + u.hash : undefined;
}
/** Extra style rules with the addresses in them written out by `full`. Those of other places, of the page itself and embedded files stay. */
export const urls = (css: string, full: (address: string) => string): string =>
  css.replace(/\burl\(\s*(["']?)([^"'()\s]+)\1\s*\)/gi, (all, _, to: string) =>
    /^(#|\/|[a-z][\w+.-]*:)/i.test(to) ? all : `url("${full(to)}")`,
  );
