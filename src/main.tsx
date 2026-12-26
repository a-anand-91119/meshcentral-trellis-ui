import { createRoot } from 'react-dom/client';
import { Root, fetchApp } from './root.tsx';
import { loadBrand } from './parts/brand/load.ts';
import { PublicPage } from './parts/public/entry.tsx';
import { publicPage } from './parts/public/names.ts';
import { provide } from './backend.ts';
import { boot, live } from './live/backend.ts';
import { asked, wasIn } from './live/door.ts';
import { openPrefs } from './live/prefs.ts';
import { LIVE } from './mode.ts';
import { sample } from './sample/backend.ts';
import { get, set } from './store.ts';
import { askWhile } from './ui/leave.ts';
import './styles/all.css';

provide(LIVE ? live : sample);
// The small pictures on the wall of desktops only show something, unless they are used for control.
askWhile(
  () =>
    LIVE &&
    Object.values(get().sessions).some(
      s => s.terminal || (s.desktop && !s.desktop.method.includes('view only, small picture')),
    ),
);
const page = publicPage();
// The connection does not wait for the brand. Sign-in details in the address come before a session that is already there: the sign-in page uses them.
if (LIVE && !page) {
  if (asked) set({ link: 'out' });
  else void boot();
}
if (!page && (!LIVE || wasIn())) fetchApp();
if (await loadBrand()) {
  if (LIVE && page) openPrefs('guest');
  createRoot(document.getElementById('root')!).render(page ? <PublicPage page={page} /> : <Root />);
}
