import { useSyncExternalStore } from 'react';
import { Rich, hasWords } from '../door/rich.tsx';
import { serverFooter, watchFooter } from '../../live/door.ts';
import { safeUrl, useBrand, useBrandName, type Link } from './brand.ts';
import { useTone } from './tone.ts';

/** Square mark: your icon, or a neutral one in the text colour. */
export function Mark({ size = 24 }: { size?: number }) {
  const b = useBrand();
  if (b.icon)
    return <Themed light={b.icon} dark={b.iconDark} style={{ width: size, height: size }} className="mark" alt="" />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="6" fill={b.accent ? 'var(--accent)' : 'var(--ink)'} />
      <path
        d="M6 17V8l6 5 6-5v9"
        fill="none"
        stroke={b.accent ? 'var(--on-accent)' : 'var(--panel)'}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
/** One picture for both themes, or a separate one for the dark theme. */
function Themed({
  light,
  dark,
  className = '',
  alt,
  style,
}: {
  light: string;
  dark?: string;
  className?: string;
  alt: string;
  style?: React.CSSProperties;
}) {
  return dark ? (
    <>
      <img src={light} alt={alt} style={style} className={`${className} only-light`} />
      <img src={dark} alt={alt} style={style} className={`${className} only-dark`} />
    </>
  ) : (
    <img src={light} alt={alt} style={style} className={className} />
  );
}
/** Wide logo, or the mark and the name side by side. A logo that would vanish on one of the themes sits on a plate there. */
export function Logo({ height = 28, src }: { height?: number; /** A different picture for one page. */ src?: string }) {
  const b = useBrand(),
    name = useBrandName(),
    light = src ?? b.logo,
    dark = src ? undefined : b.logoDark,
    tone = useTone(dark ? undefined : light);
  if (light)
    return (
      <span className={`logo ${tone === 'light' ? 'plate' : tone === 'dark' ? 'plate-dark' : ''}`}>
        <Themed light={light} dark={dark} alt={name} style={{ height }} />
      </span>
    );
  return (
    <span className="logo">
      <Mark size={height} />
      <b>
        {name}
        {b.tagline && height >= 24 && <small>{b.tagline}</small>}
      </b>
    </span>
  );
}
const Out = ({ l }: { l: Link }) => {
  const url = safeUrl(l.url);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer noopener">
      {l.label}
    </a>
  ) : null;
};
/** Small print under the sign-in, invitation and guest pages. Nothing when none is set. */
export function BrandFooter() {
  const { footer, support } = useBrand(),
    links = [...(support ? [support] : []), ...(footer?.links ?? [])];
  return footer?.text || links.length ? (
    <footer className="small-print">
      {footer?.text && <span>{footer.text}</span>}
      {links.map(l => (
        <Out key={l.url + l.label} l={l} />
      ))}
    </footer>
  ) : null;
}
/** The footer for signed-in people: yours, or the one in the server's config.json. */
export function AppFooter() {
  const { footer } = useBrand(),
    html = useSyncExternalStore(watchFooter, serverFooter);
  if (footer?.text || footer?.links)
    return (
      <footer className="app-footer brand-footer">
        {footer.text && <span>{footer.text}</span>}
        {footer.links?.map(l => (
          <Out key={l.url + l.label} l={l} />
        ))}
      </footer>
    );
  return hasWords(html) ? (
    <footer className="app-footer brand-footer">
      <span>
        <Rich html={html} />
      </span>
    </footer>
  ) : null;
}
/** The heading and line of a main page, in your words where branding.json has them. */
export function usePageWords(id: string, title: string, sub?: React.ReactNode) {
  const p = useBrand().pages?.[id];
  return { title: p?.title ?? title, sub: p?.text ?? sub };
}
