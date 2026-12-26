import { useEffect, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useStore } from '../../store.ts';
import { useBrandName } from '../brand/brand.ts';
import { BrandFooter, Logo } from '../brand/logo.tsx';

/** Dialogs, short messages and the theme, which app.tsx looks after for signed-in people. */
export function Overlays() {
  const { dialog, toasts, theme } = useStore(s => s);
  useEffect(() => {
    theme === 'auto'
      ? document.documentElement.removeAttribute('data-theme')
      : document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
  return (
    <>
      {dialog}
      <div className="toasts" role="status">
        {toasts.map(t => (
          <div key={t.id}>
            {t.tone !== 'info' && <i className={`dot ${t.tone}`} />}
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
export function useTitle(what?: string) {
  const brand = useBrandName();
  useEffect(() => {
    document.title = what ? `${what} · ${brand}` : brand;
  }, [what, brand]);
}

/** Frame of the pages people see without an account. `hide`: 1 header, 4 footer. */
export function Shell({
  title,
  hide = 0,
  centre,
  children,
}: {
  title?: string;
  hide?: number;
  centre?: boolean;
  children: ReactNode;
}) {
  useTitle(title);
  return (
    <div className="pub">
      {!(hide & 1) && (
        <header className="pub-head">
          <Logo height={30} />
        </header>
      )}
      <main className={centre ? 'pub-main centre' : 'pub-main'}>{children}</main>
      {!(hide & 4) && <BrandFooter />}
      <Overlays />
    </div>
  );
}
export const Loading = ({ hide }: { hide?: number }) => (
  <Shell centre hide={hide}>
    <span className="spinner" role="status" aria-label="Loading" />
  </Shell>
);
/** One message with what to do next. */
export function Note({
  icon: Icon,
  title,
  tone,
  children,
}: {
  icon: LucideIcon;
  title: string;
  tone?: 'ok' | 'warn' | 'bad';
  children?: ReactNode;
}) {
  return (
    <section className="pub-card pub-note">
      <span className={`pub-mark ${tone ?? ''}`}>
        <Icon size={22} aria-hidden />
      </span>
      <h1>{title}</h1>
      {children}
    </section>
  );
}
