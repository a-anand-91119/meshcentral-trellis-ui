import { serverTitle } from '../brand/brand.ts';
import { fetchPage, pageVars, type FetchedPage } from '../../live/door.ts';

/* A public page gets its facts from the page MeshCentral draws for the same address. Opened as index.html?page=… it asks the server
   for that page. Opened through a drop-in view (server/views) this document is that page, and the facts are in <script id="mesh-vars">. */
const own = document.getElementById('mesh-vars');
export const dropIn = !!own;

/** What was in the address, without our own `page`. */
export function query(): URLSearchParams {
  const q = new URLSearchParams(location.search);
  q.delete('page');
  return q;
}
export async function serverPage(name: string, init?: RequestInit): Promise<FetchedPage> {
  if (own && !init) {
    const html = own.textContent ?? '';
    return { ok: true, status: 200, url: location.href, html, vars: pageVars(html), title: document.title };
  }
  const ask = query();
  if (name === 'sharing') ask.set('mobile', '0'); // the original page for phones leaves out when the access ends
  const q = String(ask);
  return fetchPage(name + (q ? '?' + q : ''), init ?? { redirect: name === 'sharing' ? 'manual' : 'follow' });
}
/** The page the server drew holds the guest's pass. This takes it out of the document. */
export const forgetPage = () => {
  if (own) own.textContent = '';
};
/** Parts to leave out: 1 header, 2 top bar, 4 footer. The address and the server can each ask. */
export const hidden = (vars: Record<string, string>) =>
  (parseInt(query().get('hide') ?? '') || 0) | (parseInt(vars.hide ?? vars.globalHide ?? '') || 0);
/** The sign-in key some servers want in every address. Stock pages drop anything but letters and digits. */
export const loginKey = () => {
  const k = query().get('key');
  return k && /^[a-z0-9]+$/i.test(k) ? k : undefined;
};
/** A refused address comes back without the server's name. The terms page always has it. */
export const learnName = () =>
  fetchPage('terms', { credentials: 'omit' }).then(
    p => {
      if (p.vars.title) serverTitle(p.vars.title);
    },
    () => undefined,
  );
