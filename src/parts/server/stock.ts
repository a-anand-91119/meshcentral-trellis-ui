import { fetchPage, type FetchedPage } from '../../live/door.ts';
import { listen } from '../../live/api.ts';
import { get, watch } from '../../store.ts';

/* The server's own main page, read as text. It says which parts of the Server section are on and which plugins add something to pages.
   It is read once and again after a new connection or a change to the plugins. */
let page: Promise<FetchedPage> | undefined,
  turn = 0,
  link = get().link;
const watching = new Set<() => void>();
export function forgetStock() {
  page = undefined;
  turn++;
  watching.forEach(f => f());
}
watch(() => {
  const now = get().link;
  if (now !== link) {
    link = now;
    if (now === 'in') forgetStock();
  }
});
listen(m => {
  const action = m.action === 'event' ? m.event?.action : m.action;
  if (action === 'pluginStateChange') forgetStock();
});

export const stockTurn = () => turn;
export const watchStock = (f: () => void) => {
  watching.add(f);
  return () => {
    watching.delete(f);
  };
};
export function stockPage(): Promise<FetchedPage> {
  return (page ??= fetchPage('')
    .then(p => {
      if (!p.ok || !('serverFeatures' in p.vars)) throw new Error('The server did not say which sections it offers');
      return p;
    })
    .catch(e => {
      page = undefined;
      throw e;
    }));
}

/** The code of the plugins in that page. Undefined when plugins are off, an empty list when none is on. */
export function pagePlugins(html: string): { name: string; active: boolean }[] | undefined {
  const code = /var pluginHandlerBuilder = function\(\) \{([\s\S]*?)obj\.callHook = function/.exec(html)?.[1];
  // Only functions a plugin hands to the page can do something there.
  return code === undefined
    ? undefined
    : [...code.matchAll(/^ {4}obj\.(\w+) = \{\};/gm)].map(([, name]) => ({
        name,
        active: code.includes(`        obj.${name}.`),
      }));
}
