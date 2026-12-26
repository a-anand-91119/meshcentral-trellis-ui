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
