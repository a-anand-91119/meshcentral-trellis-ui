import { base } from '../../live/api.ts';
import { fetchPage, forAnyone, withKey } from '../../live/door.ts';
import { clean, type Brand } from './brand.ts';

/* What this server's own config.json says about its looks. It applies by itself, and branding.json only replaces what it sets.
   The settings themselves cannot be read from a browser, so this looks at the pages and pictures they lead to:
     title, title2, titleHtml, titlePicture      name, line after the name, logo
     loginPicture, welcomePicture (FullScreen)   logo and picture of the sign-in page
     pwa, pwaLogo, favicon.ico                   icon and accent colour
     meshMessengerPicture, server.png            pictures of the chat window and the server page
     images/icons256-N-1.png                     pictures of device types
   welcomeText, loginfooter, nightMode, hide and customUI arrive with the pages that use them. */

/** Sizes of the pictures MeshCentral comes with that can only be replaced in place, so there is no original left to compare with. */
const FAVICON = 3638,
  DEVICES = [58356, 53821, 55889, 33418, 28335, 28355, 47554, 58462];

const size = (path: string) =>
  fetch(withKey(path), { method: 'HEAD', cache: 'no-cache', signal: AbortSignal.timeout(5000) }).then(
    r => (r.ok && /^image\//.test(r.headers.get('content-type') ?? '') ? Number(r.headers.get('content-length')) : 0),
    () => 0,
  );
/** The address of a picture, when it is not one of those MeshCentral comes with. */
async function own(path: string, ...standard: (string | number)[]): Promise<string | undefined> {
  const [mine, ...others] = await Promise.all([
    size(path),
    ...standard.map(s => (typeof s === 'number' ? s : size(s))),
  ]);
  return mine && others.every(o => o && o !== mine) ? withKey(path) : undefined;
}
/** Colours in config.json can be written in any way a web page knows. */
function colour(c: unknown): string | undefined {
  const pen = document.createElement('canvas').getContext('2d');
  if (typeof c !== 'string' || !pen) return undefined;
  pen.fillStyle = '#010203';
  pen.fillStyle = c;
  const hex = String(pen.fillStyle);
  return hex === '#010203' || hex === '#ffffff' || hex === '#000000' ? undefined : hex;
}
const here = (src?: string | null) => {
  if (!src) return undefined;
  if (/^data:image\//i.test(src)) return src;
  const u = new URL(src, base);
  return u.origin === new URL(base).origin ? u.href : undefined;
};

/** `first` gets what the sign-in page shows as soon as that is known: name, logo, colour and picture. `rest` says when the other pictures may be asked for, which nothing waits for. */
export async function readServer(first: (b: Brand) => void, rest: () => Promise<unknown>): Promise<Brand> {
  const [page, app, title, login, welcome] = await Promise.all([
    // MeshCentral ends a session of another domain when this page is asked for with its cookie. Somebody who only opens an invitation keeps theirs.
    fetchPage('terms?mobile=0', forAnyone ? { credentials: 'omit' } : undefined),
    fetch(withKey('manifest.json')).then(
      r => (r.ok ? r.json() : {}),
      () => ({}),
    ) as Promise<{ theme_color?: string; icons?: { src?: string }[] }>,
    own('logo.png', 'images/logoback.png'),
    own('loginlogo.png'),
    own('welcome.jpg', 'images/mainwelcome.jpg', 'images/login/back.png'),
  ]);
  if (!page.ok) throw new Error('No answer about the name'); // what was remembered stays
  // Parsing it this way runs no scripts and loads nothing.
  const head = new DOMParser().parseFromString(page.html, 'text/html').querySelector('#masthead'),
    words = [...(head?.querySelectorAll('font') ?? [])].map(f => f.textContent?.trim());
  const app0 = app.icons?.[0]?.src,
    appIcon = app0 && app0 !== 'pwalogo.png' ? here(app0) : undefined;
  const name = page.vars.title ?? page.title.replace(/ - [^-]*$/, '').trim();
  const front: Brand = {
    name: name === 'MeshCentral' ? undefined : name,
    tagline: words[1],
    logo: here(head?.querySelector('img')?.getAttribute('src')) ?? title,
    icon: appIcon,
    accent: colour(app.theme_color),
    signIn: { logo: login, picture: welcome },
  };
  first(clean(front));
  await rest();
  const [icon, phone, chat, server, ...devices] = await Promise.all([
    own('favicon.ico', FAVICON),
    own('pwalogo.png', 'android-chrome-512x512.png'),
    own('messenger.png', 'images/messenger.png'),
    own('serverpic.ashx', 'images/server-256.png'),
    ...DEVICES.map((d, i) => own(`images/icons256-${i + 1}-1.png`, d)),
  ]);
  return clean({
    ...front,
    icon: phone ?? appIcon ?? icon,
    chat: { picture: chat },
    server: { picture: server },
    devices: Object.fromEntries(devices.map((d, i) => [i + 1, d])),
  });
}
