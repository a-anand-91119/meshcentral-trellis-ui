import { useSyncExternalStore } from 'react';
import { inPlace, place } from '../../mode.ts';
import { site, urls } from './address.ts';

/* Your name, logo, colours and words. They come from two places: what the server's own config.json sets (server.ts) applies by itself,
   and branding.json next to the app replaces or adds to it. Every field is optional. */
export interface Link {
  label: string;
  url: string;
}
export interface Brand {
  name?: string;
  /** A few small words after the name, where the name is written out. */
  tagline?: string;
  /** Wide logo for the menu, sign-in and invitation pages. An address on this server or an embedded picture ("data:image/…"). */
  logo?: string;
  logoDark?: string;
  /** Square picture for the browser tab, the collapsed menu and phones. */
  icon?: string;
  iconDark?: string;
  /** Main colour for buttons, the current page and links, as #rrggbb. The dark theme gets a lighter one unless you set it. */
  accent?: string;
  accentDark?: string;
  /** Corner radius in pixels, 0 to 16. */
  corners?: number;
  /** A font name. Add fontFile unless it is installed on every computer. */
  font?: string;
  fontFile?: string;
  /** The logo here is for a separate one on this page. The picture stands beside the form, or fills the page. */
  signIn?: { title?: string; text?: string; logo?: string; picture?: string; fullScreen?: boolean };
  /** The page people open to install the agent. */
  invite?: {
    title?: string;
    text?: string;
    help?: string;
    picture?: string;
    /** False: people are not asked to paste a command into PowerShell. The script is there as a file instead. */
    commands?: boolean;
  };
  /** The page a guest opens from a share link, and the chat window. */
  guest?: { text?: string };
  /** Picture at the top of the chat window, and on the server page. */
  chat?: { picture?: string };
  server?: { picture?: string };
  /** Pictures for device types, by MeshCentral's number: 1 desktop, 2 laptop, 3 phone, 4 server, 5 storage, 6 router, 7 small board, 8 virtual machine. */
  devices?: Record<string, string>;
  /** What the agent is called on the invitation page. */
  agent?: { name?: string };
  support?: Link;
  footer?: { text?: string; links?: Link[] };
  /** Other words and pictures for the main pages: { "devices": { "title": "Computers", "text": "…", "icon": "…" } }. */
  pages?: Record<string, { title?: string; text?: string; icon?: string }>;
  /** Extra style rules, added last. */
  css?: string;
  /** The only address the interface is used at, such as "https://next.example.com", when the server has several. Opened at another one, it goes there. */
  address?: string;
}

/** Lets through web, mail and phone addresses, addresses on this server and embedded pictures or fonts. Nothing that runs code. */
export const safeUrl = (u: unknown, embed?: 'image' | 'font'): string | undefined => {
  if (typeof u !== 'string' || !u.trim()) return undefined;
  const s = u.trim();
  if (/^data:/i.test(s))
    return embed && new RegExp(`^data:(${embed}|application)/[\\w.+-]+(;charset=[\\w-]+)?(;base64)?,`, 'i').test(s)
      ? s
      : undefined;
  // As the browser reads it, which leaves out line breaks and tabs: "java\nscript:" is a script.
  try {
    return /^(https?|mailto|tel):$/.test(new URL(s, document.baseURI).protocol) ? s : undefined;
  } catch {
    return undefined;
  }
};
export const isColour = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const text = (v: unknown, max = 600) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const link = (v: unknown): Link | undefined => {
  const l = v as Partial<Link> | null,
    url = safeUrl(l?.url),
    label = text(l?.label, 80);
  return url && label ? { url, label } : undefined;
};
type Loose = Record<string, unknown>;
const part = (v: unknown): Loose => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : {});

/** Keeps the fields this version knows and drops anything malformed, so a mistake in the file never breaks a page. */
export function clean(v: unknown): Brand {
  const b = part(v),
    signIn = part(b.signIn),
    invite = part(b.invite),
    footer = part(b.footer);
  const out: Brand = {
    name: text(b.name, 80),
    tagline: text(b.tagline, 80),
    logo: safeUrl(b.logo, 'image'),
    logoDark: safeUrl(b.logoDark, 'image'),
    icon: safeUrl(b.icon, 'image'),
    iconDark: safeUrl(b.iconDark, 'image'),
    accent: isColour(b.accent) ? b.accent : undefined,
    accentDark: isColour(b.accentDark) ? b.accentDark : undefined,
    corners: typeof b.corners === 'number' && b.corners >= 0 && b.corners <= 16 ? b.corners : undefined,
    font: text(b.font, 80)?.replace(/["'\\;{}<>]/g, ''),
    fontFile: safeUrl(b.fontFile, 'font'),
    signIn: {
      title: text(signIn.title, 120),
      text: text(signIn.text),
      logo: safeUrl(signIn.logo, 'image'),
      picture: safeUrl(signIn.picture, 'image'),
      fullScreen: typeof signIn.fullScreen === 'boolean' ? signIn.fullScreen : undefined,
    },
    invite: {
      title: text(invite.title, 120),
      text: text(invite.text),
      help: text(invite.help),
      picture: safeUrl(invite.picture, 'image'),
      commands: typeof invite.commands === 'boolean' ? invite.commands : undefined,
    },
    guest: { text: text(part(b.guest).text) },
    chat: { picture: safeUrl(part(b.chat).picture, 'image') },
    server: { picture: safeUrl(part(b.server).picture, 'image') },
    devices: Object.fromEntries(
      Object.entries(part(b.devices))
        .filter(([k]) => /^[1-8]$/.test(k))
        .map(([k, p]) => [k, safeUrl(p, 'image')]),
    ) as Record<string, string>,
    agent: { name: text(part(b.agent).name, 80) },
    support: link(b.support),
    footer: {
      text: text(footer.text),
      links: Array.isArray(footer.links)
        ? footer.links
            .map(link)
            .filter(l => l !== undefined)
            .slice(0, 8)
        : undefined,
    },
    pages: Object.fromEntries(
      Object.entries(part(b.pages)).map(([k, p]) => [
        k,
        { title: text(part(p).title, 60), text: text(part(p).text, 200), icon: safeUrl(part(p).icon, 'image') },
      ]),
    ),
    css: typeof b.css === 'string' ? b.css.slice(0, 20000) : undefined,
    address: site(b.address),
  };
  return prune(out) ?? {};
}
/** Leaves out empty values, so the saved file holds only what was set. */
function prune<T>(v: T): T | undefined {
  if (Array.isArray(v)) return (v.length ? v : undefined) as T | undefined;
  if (v && typeof v === 'object') {
    const e = Object.entries(v)
      .map(([k, x]) => [k, prune(x)])
      .filter(([, x]) => x !== undefined);
    return (e.length ? Object.fromEntries(e) : undefined) as T | undefined;
  }
  return v === '' ? undefined : v;
}

/* Colour. The accent is moved in lightness until text on it, and text in it, can be read on both themes. */
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const hex = (c: Rgb) =>
  '#' +
  c
    .map(v =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const light = (h: string) => {
  const [r, g, b] = rgb(h).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
function toLab(h: string): Rgb {
  const [r, g, b] = rgb(h).map(lin),
    l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function fromLab([L, a, b]: Rgb): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return hex(
    [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map(v => gam(Math.max(0, v))) as Rgb,
  );
}
/** The nearest shade of `c` that reaches this contrast against `on`. Keeps the hue and eases off the strength near white and black. */
export function readable(c: string, on: string, want: number): string {
  if (contrast(c, on) >= want) return c;
  const [L, a, b] = toLab(c),
    up = light(on) < 0.18;
  for (let i = 1; i <= 50; i++) {
    const t = i / 50,
      l = up ? L + (1 - L) * t : L * (1 - t),
      k = 1 - t * 0.55,
      x = fromLab([l, a * k, b * k]);
    if (contrast(x, on) >= want) return x;
  }
  return up ? '#ffffff' : '#000000';
}
const onto = (c: string) =>
  contrast(c, '#ffffff') >= 4.5 || contrast(c, '#ffffff') >= contrast(c, '#141618') ? '#ffffff' : '#141618';
const paper = { light: '#ffffff', dark: '#17191b' };
/** The style values for one accent colour. Exported for the preview on the Branding page. */
export function shades(b: Brand): Record<string, string> {
  if (!b.accent) return {};
  const fill = { light: b.accent, dark: b.accentDark ?? readable(b.accent, paper.dark, 3) },
    ink = { light: readable(b.accent, paper.light, 4.5), dark: readable(b.accentDark ?? b.accent, paper.dark, 4.5) };
  const both = (l: string, d: string) => `light-dark(${l}, ${d})`;
  return {
    '--accent': both(fill.light, fill.dark),
    '--on-accent': both(onto(fill.light), onto(fill.dark)),
    '--accent-ink': both(ink.light, ink.dark),
    '--focus': both(ink.light, ink.dark),
    '--accent-hover': both(
      `color-mix(in oklab, ${fill.light} 86%, #000)`,
      `color-mix(in oklab, ${fill.dark} 86%, #fff)`,
    ),
    '--accent-soft': both(
      `color-mix(in oklab, ${ink.light} 9%, #fff)`,
      `color-mix(in oklab, ${ink.dark} 18%, #0f1112)`,
    ),
  };
}

/** What branding.json sets, on top of what the server sets, field by field. A logo, icon or colour of yours also replaces the server's other versions of it. */
export function merge(server: Brand, mine: Brand): Brand {
  const s: Brand = { ...server, signIn: { ...server.signIn } };
  if (mine.logo) {
    delete s.logoDark;
    delete s.signIn!.logo;
  }
  if (mine.icon) delete s.iconDark;
  if (mine.accent) delete s.accentDark;
  return clean({ ...s, ...mine, signIn: { ...s.signIn, ...mine.signIn }, devices: { ...s.devices, ...mine.devices } });
}
/** With full addresses. What branding.json names can lie next to it, and the address bar may show another folder. */
const full = (b: Brand): Brand =>
  JSON.parse(JSON.stringify(b), (k, v) =>
    typeof v !== 'string'
      ? v
      : k === 'css'
        ? urls(v, inPlace)
        : /^(logo|logoDark|icon|iconDark|fontFile|picture|url|[1-8])$/.test(k)
          ? inPlace(v)
          : v,
  );
let brand: Brand = {},
  mine: Brand = {},
  inherited: Brand = {},
  title = 'MeshCentral';
const watching = new Set<() => void>(),
  tell = () => watching.forEach(f => f());
/** What shows: the server's settings with branding.json on top. */
export const getBrand = () => brand;
/** Only what branding.json, or the draft, sets. */
export const getMine = () => mine;
export const getInherited = () => inherited;
/** Called once the server's own settings are known. */
export function inherit(b: Brand) {
  if (JSON.stringify(b) !== JSON.stringify(inherited)) {
    inherited = b;
    apply(mine);
  }
}
export const useBrand = () =>
  useSyncExternalStore(f => {
    watching.add(f);
    return () => watching.delete(f);
  }, getBrand);
/** The name to show: yours, or the title the MeshCentral server is set up with. */
export const brandName = () => brand.name ?? title;
export const useBrandName = () =>
  useSyncExternalStore(f => {
    watching.add(f);
    return () => watching.delete(f);
  }, brandName);
/** Called with the title found on the server's own pages. Used only where branding.json sets no name. */
export function serverTitle(t: string) {
  if (t && t !== title) {
    title = t;
    apply(mine);
  }
}

const neutralIcon = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><rect width='24' height='24' rx='6' fill='#16181b'/><path d='M6 17V8l6 5 6-5v9' fill='none' stroke='#fff' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/></svg>")}`;
let used: string[] = [];
/** "?css=off" at the end of the address leaves out the extra style rules, in case one of them hides too much. */
export const plain = new URLSearchParams(location.search).get('css') === 'off';
/** Puts a brand on the page: colours, corners, font, tab name and icon. */
export function apply(own: Brand) {
  mine = own;
  const b = (brand = full(merge(inherited, own)));
  const root = document.documentElement.style,
    vars = {
      ...shades(b),
      ...(b.corners !== undefined ? { '--r': `${b.corners}px` } : {}),
      ...(b.font ? { '--sans': `'${b.font}', ui-sans-serif, system-ui, sans-serif` } : {}),
    };
  used.forEach(k => root.removeProperty(k));
  used = Object.keys(vars);
  for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
  const tag = (id: string, css: string) => {
    let s = document.getElementById(id);
    if (!css) {
      s?.remove();
      return;
    }
    if (!s) {
      s = document.createElement('style');
      s.id = id;
      document.head.append(s);
    }
    s.textContent = css;
  };
  tag(
    'brand-font',
    b.font && b.fontFile
      ? `@font-face{font-family:'${b.font}';src:url(${JSON.stringify(b.fontFile)});font-weight:100 900;font-display:swap}`
      : '',
  );
  tag('brand-css', plain ? '' : (b.css ?? ''));
  document.title = brandName();
  let icon = document.querySelector<HTMLLinkElement>('link[rel=icon]');
  if (!icon) {
    icon = document.createElement('link');
    icon.rel = 'icon';
    document.head.append(icon);
  }
  icon.href = b.icon ?? neutralIcon;
  // Name and picture on the home screen of a phone.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]'),
    touch = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (meta) meta.content = brandName();
  if (touch && b.icon) touch.href = b.icon;
  tell();
}

const DRAFT = '_next-brand-draft:' + place;
/** A brand being tried out in this browser only, before it is published for everyone. */
export const draft = {
  get: (): Brand | null => {
    try {
      const v = localStorage.getItem(DRAFT);
      return v ? clean(JSON.parse(v)) : null;
    } catch {
      return null;
    }
  },
  set: (b: Brand | null) => {
    try {
      if (b) localStorage.setItem(DRAFT, JSON.stringify(b));
      else localStorage.removeItem(DRAFT);
    } catch {
      /* private window, or too large to keep */
    }
  },
};
/** What is published for everyone. */
export async function published(): Promise<Brand> {
  const r = await fetch(inPlace('branding.json'), { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
  return r.ok && /json/.test(r.headers.get('content-type') ?? '') ? clean(await r.json()) : {};
}
