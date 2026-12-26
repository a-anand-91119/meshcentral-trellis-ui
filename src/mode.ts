import { shown } from './parts/brand/address.ts';

/** True when the app talks to a MeshCentral server ("npm run live"), false when it shows sample data. Fixed at build time. */
export const LIVE = import.meta.env.MODE === 'live';
export const VERSION: string = import.meta.env.VITE_VERSION;
const folder = new URL('.', document.baseURI);
/** The folder this app is in, such as /next/ or /customer/next/. Several domains can share one address, so what is kept in the browser carries it. */
export const place = folder.pathname;
/** The full address of a file in that folder. The address bar can show another one, so a relative address would lead elsewhere. */
export const inPlace = (file: string) => new URL(file, folder).href;

const main = LIVE ? shown(location.href, place) : undefined;
if (main) {
  for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel="manifest"], link[rel="apple-touch-icon"]'))
    l.href = String(l.href); // reads the full address, writes it down
  history.replaceState(history.state, '', main);
}
