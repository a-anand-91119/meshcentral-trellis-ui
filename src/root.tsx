import { Suspense, lazy, useEffect } from 'react';
import { LIVE } from './mode.ts';
import { Login } from './parts/door/login.tsx';
import { useStore } from './store.ts';
import { Guard } from './ui/guard.tsx';

/* What stands before the app: the wait for the connection, and the sign-in page. Both are part of the first download, and the app itself is not,
   so that somebody who has to sign in does not wait for all of it. */
const load = () => import('./app.tsx').then(m => ({ default: m.App }));
const App = lazy(load);
/** Fetches the app before it is needed. */
export const fetchApp = () => {
  void load().catch(() => undefined);
};
const wait = (
  <main className="login">
    <span className="spinner" />
  </main>
);

export function Root() {
  const { link, unsure, halted, theme, dialog, toasts } = useStore(s => s),
    door = LIVE && !unsure && !halted,
    out = door && link === 'out';
  useEffect(() => {
    theme === 'auto'
      ? document.documentElement.removeAttribute('data-theme')
      : document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
  useEffect(() => {
    if (out) {
      const t = setTimeout(fetchApp, 600);
      return () => clearTimeout(t);
    }
  }, [out]); // while the name and password are typed
  if (door && link === 'starting') return wait;
  if (out)
    return (
      <>
        <Guard>
          <Login />
        </Guard>
        <Guard quiet>{dialog}</Guard>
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
  return (
    <Guard wait={wait}>
      <Suspense fallback={wait}>
        <App />
      </Suspense>
    </Guard>
  );
}
