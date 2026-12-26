import { place } from '../mode.ts';
import { publicPage } from '../parts/public/names.ts';
import { base, type Msg } from './api.ts';

/** A server with "loginKey" set only answers when its key is in the address. Whoever opened this page has it there. */
export const loginKey = new URLSearchParams(location.search).get('key');
/** True on the pages that work without an account: invitation, guest, chat, terms. */
export const forAnyone = publicPage() !== null || !!document.getElementById('mesh-vars');
/** Sign-in details in the address (?login=…, ?user=…&pass=…), as the server's own page takes them. They are taken out of the address bar at once, on every page, and used once. */
export let asked: URLSearchParams | null = (() => {
  const all = new URLSearchParams(location.search),
    mine = new URLSearchParams();
  for (const k of ['login', 'user', 'pass']) {
    const x = all.get(k);
    if (x) mine.set(k, x);
    if (all.has(k)) all.delete(k);
    else continue;
  }
  if (all.toString() !== new URLSearchParams(location.search).toString())
    history.replaceState(history.state, '', location.pathname + (all.size ? `?${all}` : '') + location.hash);
  return !forAnyone && (mine.has('login') || (mine.has('user') && mine.has('pass'))) ? mine : null;
})();
export const takeAsked = () => {
  const a = asked;
  asked = null;
  return a;
};
/** Adds that key to an address of the server. */
export function withKey(path: string): string {
  const u = new URL(path, base);
  if (loginKey && !u.searchParams.has('key')) u.searchParams.set('key', loginKey);
  return u.href;
}
/** Some settings of the server's own main page, from the last time it was loaded while signed in. The page also carries keys for signing in and for relays: those are not kept. */
export let mainVars: Record<string, string> = {};
const useful = ['logoutControls', 'passRequirements', 'serverFeatures', 'sessionTime'];
export const forgetMain = () => {
  mainVars = {};
};
/** Whether the server's main page was made for this account. All windows of a browser share one sign-in, so it may belong to somebody who signed in elsewhere since.
    Undefined when the page does not say. It only has the name and the domain: two people from a sign-in service with the same name look the same here. */
export function madeFor(vars: Record<string, string>, me: Msg): boolean | undefined {
  let who: { name?: unknown; logoutUrl?: unknown };
  try {
    who = JSON.parse(vars.logoutControls);
  } catch {
    return undefined;
  }
  if (vars.domain == null || me._id == null || !who) return undefined;
  if (vars.domain !== String(me._id).split('/')[1]) return false;
  // A server without accounts signs everybody in as the same person and names nobody.
  return who.name == null ? (who.logoutUrl == null ? true : undefined) : who.name === me.name;
}
/** Whether this is the server's sign-in page. Any other page, such as "under maintenance" or one from a proxy, says nothing about who is signed in. */
export const isDoor = (vars: Record<string, string>) => 'loginMode' in vars;
/** False for a server that signs everyone in by itself: there is nothing to sign out of. */
export const canSignOut = () => {
  try {
    return !mainVars.logoutControls || !!JSON.parse(mainVars.logoutControls).logoutUrl;
  } catch {
    return true;
  }
};

/** The footer the server shows to signed-in people, as the HTML in its settings. Draw it only through <Rich>. */
let footer = '';
const watching = new Set<() => void>();
export const serverFooter = () => footer;
export const watchFooter = (f: () => void) => {
  watching.add(f);
  return () => {
    watching.delete(f);
  };
};
function learnFooter(html: string) {
  const f = /<div class="footer1">([\s\S]*?)<\/div>\s*<div class="footer2">/.exec(html)?.[1].trim();
  if (f !== undefined && f !== footer) {
    footer = f;
    watching.forEach(w => w());
  }
}

/* The pages MeshCentral draws itself (sign-in, invitation, guest) carry their settings as script variables:
     var newAccount = '1';   var welcomeText = decodeURIComponent('Hello%20there');   var messageid = parseInt('112');
   This reads them without running the page. */

const unquote = (s: string) =>
  s.replace(/\\(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g, (_, u, x, c) =>
    u || x ? String.fromCharCode(parseInt(u ?? x, 16)) : c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c,
  );
const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Every `var name = …` of the page's scripts that holds one piece of text, as plain text. The first one of a name wins, starting with the longest script:
    a footer or welcome text may hold a script, or words that look like one. */
export function pageVars(html: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null),
    scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
      .map(m => m[1])
      .sort((a, b) => b.length - a.length);
  for (const m of (scripts.length ? scripts.join('\n;\n') : html).matchAll(
    /\bvar\s+(\w+)\s*=\s*([^'"\n;]{0,60}?)(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g,
  )) {
    const [, name, before, one, two] = m;
    if (
      name in out ||
      !/^[\s(]*((decodeURIComponent|parseInt|parseFloat|JSON\.parse|unescape|format)\([\s(]*)*$/.test(before)
    )
      continue;
    const text = unquote(one ?? two ?? '');
    out[name] = /decodeURIComponent|unescape/.test(before) ? decode(text) : text;
  }
  return out;
}

export interface FetchedPage {
  ok: boolean;
  status: number;
  url: string;
  html: string;
  vars: Record<string, string>;
  /** The page's <title>, as text. */ title: string;
}
/** The server's main page for people who are signed in, its sign-in page for others. This address works where the plain one does not:
    with "rootRedirect" or "unknownUserRootRedirect", which may lead to another site, and for administrators during maintenance. */
const main = 'login?loginscreen=1';
/** Asks for one of the server's pages. When something is wrong with the account, such as a lock, the server leads to its first page and says there what it is.
    With "rootRedirect" the first page is another one, often this interface itself. The words then still wait on the sign-in page, so that one is asked once more. */
async function ask(path: string, init: RequestInit): Promise<Response> {
  if (!/^login\b/.test(path) || init.redirect) return fetch(withKey(path), init);
  const r = await fetch(withKey(path), { ...init, redirect: 'manual' });
  if (r.type !== 'opaqueredirect') return r;
  return init.method
    ? fetch(withKey('login'), { ...init, method: undefined, body: undefined })
    : fetch(withKey(path), init);
}
/** Loads one of the server's own pages. `path` is relative to the server's address, for example "agentinvite?c=…". Empty for the main page. */
export async function fetchPage(path: string, init?: RequestInit): Promise<FetchedPage> {
  const r = await ask(path || main, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
      ...init,
    }),
    html = await r.text();
  const title = new DOMParser().parseFromString(
    /<title[^>]*>[\s\S]*?<\/title>/i.exec(html)?.[0] ?? '',
    'text/html',
  ).title;
  const vars = pageVars(html);
  if ('webState' in vars) {
    mainVars = Object.fromEntries(useful.filter(k => k in vars).map(k => [k, vars[k]]));
    learnFooter(html);
  }
  return { ok: r.ok, status: r.status, url: r.url, html, vars, title };
}

/* Whether somebody was signed in here at the last visit. Only a hint for what to load first. */
const HERE = '_next-in:' + place;
export const wasIn = () => {
  try {
    return localStorage.getItem(HERE) === '1';
  } catch {
    return false;
  }
};
export const noteIn = (yes: boolean) => {
  try {
    if (yes) localStorage.setItem(HERE, '1');
    else localStorage.removeItem(HERE);
  } catch {
    /* private window */
  }
};

/** The sign-in page, asked for while the connection is still being made. It is used once, and not when it has become old. */
let ahead: { page: Promise<FetchedPage>; at: number } | undefined;
export function lookAhead(): Promise<FetchedPage> {
  const page = fetchPage('login');
  page.catch(() => undefined);
  ahead = { page, at: Date.now() };
  return page;
}
export function takeAhead(): Promise<FetchedPage> | undefined {
  const a = ahead;
  ahead = undefined;
  return a && Date.now() - a.at < 20000 ? a.page.catch(() => fetchPage('login')) : undefined;
}
