import { LIVE, place } from '../../mode.ts';
import { get, watch } from '../../store.ts';
import { moved } from './address.ts';
import { apply, clean, draft, inherit, published, type Brand } from './brand.ts';
import { readServer } from './server.ts';

const KEPT = '_next-brand-server:' + place;
const remembered = (): Brand | null => {
  try {
    const v = localStorage.getItem(KEPT);
    return v ? clean(JSON.parse(v)) : null;
  } catch {
    return null;
  }
};
/** Once the page stands: signed in or at the sign-in page, and a moment later. The browser only makes a few connections to a server at a time, and these requests can wait. */
const standing = () =>
  new Promise<void>(done => {
    const soon = () => {
        stop();
        setTimeout(done, 1200);
      },
      stop = watch(() => {
        if (get().link !== 'starting') soon();
      });
    if (get().link !== 'starting') soon();
    setTimeout(done, 5000);
  });
/** Runs before anything is drawn, so nobody sees another brand flash by. The server's own looks are remembered from the last visit and checked again each time.
    False when the interface has an address of its own and the browser is on its way there. */
export async function loadBrand(): Promise<boolean> {
  const last = LIVE ? remembered() : null,
    file = published().catch((): Brand => ({})),
    // The pages for customers belong to the server's main address and stay there.
    leaves = file.then(b => {
      const to =
        LIVE && import.meta.env.PROD && !document.querySelector('meta[name="mesh-page"]')
          ? moved(b.address, location.href)
          : undefined;
      if (to) location.replace(to);
      return !!to;
    });
  if (LIVE) {
    const front = new Promise<void>(shown => {
      (last ? standing() : Promise.resolve())
        .then(() =>
          readServer(
            b => {
              if (!last) inherit(b);
              shown();
            },
            last ? () => Promise.resolve() : standing,
          ),
        )
        .then(b => {
          inherit(b);
          try {
            localStorage.setItem(KEPT, JSON.stringify(b));
          } catch {
            /* private window */
          }
        })
        .catch(() => shown());
    });
    if (last) inherit(last);
    else await Promise.race([front, new Promise(r => setTimeout(r, 3000))]);
  }
  if (await leaves) return false;
  apply(draft.get() ?? (await file));
  return true;
}
