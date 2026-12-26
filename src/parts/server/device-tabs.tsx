import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Device } from '../../data/types.ts';
import { base, type Msg } from '../../live/api.ts';
import { withKey } from '../../live/door.ts';
import { LIVE } from '../../mode.ts';
import { Button, Panel } from '../../ui/kit.tsx';
import { pagePlugins, stockPage, stockTurn, watchStock } from './stock.ts';

/* Plugins draw into MeshCentral's own device page and nowhere else. So that page is loaded in a frame, and everything but the plugin is hidden.
   A plugin runs as part of the server and of this page. The frame is no wall around it: whoever installs a plugin trusts it with everything. */
interface FrameTab {
  id: string;
  label: string;
}
type StockWindow = Window & {
  currentNode?: Msg;
  pluginHandler?: { callPluginPage(id: string, element: Element): void };
};
const tail = (id: string) => id.split('/').at(-1)!;
const TRIES = 60;

/** Moves the plugin's panel out of the page around it and hides the rest. Dialogs a plugin opens stay visible. */
function showOnly(doc: Document) {
  const root = doc.createElement('div'),
    panel = doc.getElementById('p19'),
    style = doc.createElement('style');
  root.id = 'server-plugin-root';
  if (panel) root.append(panel);
  style.textContent =
    'body > :not(#server-plugin-root):not(script):not(style):not(.modal):not(.modal-backdrop) { display: none !important }' +
    '#p19headers, #p19title { display: none !important } body { padding: 0 !important } #p19 { display: block !important }';
  doc.body.append(root);
  doc.head.append(style);
}

/** With `discover` it stays invisible and reports which tabs the plugins add. With `tabId` it shows that one. It gives up after 15 seconds. */
function PluginFrame({
  device,
  tabId,
  discover,
  onFail,
}: {
  device: Device;
  tabId?: string;
  discover?: (tabs: FrameTab[]) => void;
  onFail?: (why: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null),
    [failed, setFailed] = useState(''),
    report = useRef({ discover, onFail });
  report.current = { discover, onFail };
  useEffect(() => {
    let tries = 0;
    const fail = (why: string) => {
      clearInterval(timer);
      setFailed(why);
      report.current.onFail?.(why);
    };
    const look = () => {
      const w = frame.current?.contentWindow as StockWindow | null,
        doc = frame.current?.contentDocument,
        last = ++tries >= TRIES;
      if (!doc || !w?.currentNode || tail(w.currentNode._id) !== tail(device.id)) {
        if (last)
          fail('The plugins of this device did not load. The server may allow only one open window for each account.');
        return;
      }
      const tabs = [...doc.querySelectorAll('#p19headers > span')].map(el => ({
          id: el.id.replace(/^p19ph-/, ''),
          label: el.textContent ?? '',
        })),
        tab = tabId && doc.getElementById(`p19ph-${tabId}`);
      if (tabId ? !tab : !tabs.length) {
        if (!last) return;
        if (tabId) return fail('The plugin did not show its page for this device.');
      }
      clearInterval(timer);
      report.current.discover?.(tabs);
      if (tabId && tab) {
        w.pluginHandler?.callPluginPage(tabId, tab);
        showOnly(doc);
      }
    };
    const timer = setInterval(() => {
      try {
        look();
      } catch {
        fail('The server does not allow its own page to be shown here.');
      }
    }, 250);
    return () => clearInterval(timer);
  }, [device.id, tabId]);
  return (
    <>
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      <iframe
        ref={frame}
        hidden={!!discover || !!failed}
        className="server-frame"
        title={tabId ? 'Plugin' : 'Looking for plugins'}
        sandbox="allow-scripts allow-forms allow-same-origin allow-downloads allow-modals allow-popups"
        src={withKey(`${base}?node=${encodeURIComponent(tail(device.id))}&viewmode=19&hide=31`)}
      />
    </>
  );
}

/** The id becomes part of the address, which is cut at every dash. */
const routeId = (id: string) => `plugin.${encodeURIComponent(id).replaceAll('-', '%2D')}`;

/** What was found for each device, until the plugins change or the connection is a new one. */
let found = new Map<string, FrameTab[]>(),
  foundAt = -1;

/** Call it on every draw of a device page. While it still looks, it gives one entry called "plugins" that has to be on the page but not in the tab bar. */
export function usePluginTabs(d: Device): { id: string; label: string; view: ReactNode }[] {
  const turn = useSyncExternalStore(watchStock, stockTurn);
  if (turn !== foundAt) {
    found = new Map();
    foundAt = turn;
  }
  const [now, setNow] = useState<{ device: string; tabs: FrameTab[]; look?: boolean; failed?: string }>({
      device: '',
      tabs: [],
    }),
    [again, setAgain] = useState(0),
    mine = now.device === d.id ? now : undefined;
  useEffect(() => {
    if (!LIVE) return;
    const known = found.get(d.id);
    if (known) {
      setNow({ device: d.id, tabs: known });
      return;
    }
    let here = true;
    const put = (patch: { look?: boolean; failed?: string; tabs?: FrameTab[] }) => {
      if (here) setNow(old => ({ device: d.id, tabs: old.device === d.id ? old.tabs : [], ...patch }));
    };
    // The frame loads a whole page and opens a connection of its own, so it is only used when a plugin that is on can add something.
    stockPage().then(
      p =>
        put(pagePlugins(p.html)?.some(x => x.active) ? { look: true, failed: undefined } : { tabs: [], look: false }),
      () => put({ look: false, failed: 'The server did not say which plugins it has.' }),
    );
    return () => {
      here = false;
    };
  }, [d.id, turn, again]);
  if (!LIVE)
    return [
      {
        id: routeId('sample'),
        label: 'Scripts',
        view: (
          <Panel title="Script library">
            <p>On a real server, a plugin shows its own page for {d.name} here.</p>
          </Panel>
        ),
      },
    ];
  const done = (tabs: FrameTab[]) => {
    if (turn === foundAt) found.set(d.id, tabs);
    setNow({ device: d.id, tabs });
  };
  return [
    ...(mine?.tabs ?? []).map(t => ({
      id: routeId(t.id),
      label: t.label,
      view: <PluginFrame device={d} tabId={t.id} />,
    })),
    ...(mine?.look
      ? [
          {
            id: 'plugins',
            label: 'Plugins',
            view: (
              <PluginFrame
                key={`${d.id} ${turn} ${again}`}
                device={d}
                discover={done}
                onFail={failed => setNow(old => ({ ...old, look: false, failed }))}
              />
            ),
          },
        ]
      : []),
    ...(mine?.failed
      ? [
          {
            id: 'plugin.failed',
            label: 'Plugins',
            view: (
              <Panel title="Plugins">
                <p className="failed" role="alert">
                  {mine.failed}
                </p>
                <div className="row">
                  <Button onClick={() => setAgain(n => n + 1)}>Try again</Button>
                </div>
              </Panel>
            ),
          },
        ]
      : []),
  ];
}
