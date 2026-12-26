import { useEffect, useRef, type ReactNode } from 'react';
import { ExternalLink, MessageSquare, MoreHorizontal, Pencil, Power, Share2, Star } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { nodeOf, useRaw } from '../../live/core.ts';
import { openDevice, openDialog, set, toast, toggleStar, useStore } from '../../store.ts';
import { Button, IconButton, Menu, Panel, Status, Tabs, type Item } from '../../ui/kit.tsx';
import { Desktop } from '../../viewers/desktop.tsx';
import { Files } from '../../viewers/files.tsx';
import { Terminal } from '../../viewers/later.tsx';
import { Amt } from '../amt/page.tsx';
import { DeviceIcon } from '../brand/device.tsx';
import { EventList } from '../library/events.tsx';
import type { Place } from '../list/api.ts';
import { CustomButtons } from '../list/custom.tsx';
import { usePluginTabs } from '../server/plugins.tsx';
import { bulkItems, canPower, EditDialog, PowerDialog, ShareDialog } from './actions.tsx';
import { copy } from './bits.tsx';
import { Console } from './console.tsx';
import { Details } from './details.tsx';
import { device, useInfo } from './index.ts';
import { MeshCmdDialog, MqttLoginDialog, RouterDialog, WebPageDialog } from './links.tsx';
import { openPlace, Overview } from './overview.tsx';
import { Registry } from './registry.tsx';
import { Software } from './software.tsx';
import { isTool, Tools } from './toolbox.tsx';

const order = [
  ['overview', 'Overview'],
  ['desktop', 'Desktop'],
  ['terminal', 'Terminal'],
  ['files', 'Files'],
  ['registry', 'Registry'],
  ['software', 'Software'],
  ['tools', 'Tools'],
  ['details', 'Details'],
  ['events', 'Events'],
  ['amt', 'Intel AMT'],
  ['console', 'Console'],
] as const;

const owned: Record<string, Place> = {
  overview: 'devicebuttons',
  desktop: 'desktopbuttons',
  terminal: 'terminalbuttons',
  files: 'filesbuttons',
};

export function DevicePage({ d, view, hidden }: { d: Device; view: string; hidden: boolean }) {
  const starred = useStore(s => s.starred.includes(d.id)),
    sessions = useStore(s => s.sessions[d.id]),
    i = useInfo(d.id),
    plugins = usePluginTabs(d),
    away = useRaw(() => nodeOf(d.id).away === true);
  const head = useRef<HTMLElement>(null);
  useEffect(() => {
    void device.prepare();
  }, []);
  // The server sends no news about a device that is not on the current page of the list, so it is read again when someone comes back to it.
  useEffect(() => {
    if (away && !hidden) device.refresh(d.id).catch((e: Error) => toast(`${d.name}: ${e.message}`, 'bad'));
  }, [d.id, away, hidden]);
  useEffect(() => {
    if (!hidden)
      head.current?.parentElement
        ?.querySelector('.tabs [aria-selected=true]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [view, hidden]); // the tabs scroll sideways on a phone
  if (!i) return null;
  const { may } = i,
    own = order
      .filter(([id]) => id === 'overview' || id === 'events' || i.tabs.includes(id))
      .map(([id, label]) => ({ id: id as string, label: label as string, live: !!sessions?.[id as 'desktop'] }));
  // A plugin list that is still being read has one entry without a name for the reader. Its content has to be on the page, its tab does not.
  const tabs = [
      ...own,
      ...plugins.filter(p => p.id !== 'plugins').map(p => ({ id: p.id, label: p.label, live: false })),
    ],
    tab = isTool(view) ? 'tools' : view,
    now = tabs.some(t => t.id === tab) ? tab : 'overview';
  const viewer = ['desktop', 'terminal', 'files', 'registry', 'console'].includes(now),
    can = (id: string) => tabs.some(t => t.id === id),
    chats = may.openUrl ? device.place().chats : [];
  const keep = (v: string, el: ReactNode) =>
    can(v) &&
    (now === v || sessions?.[v as 'desktop']) && (
      <div className="pane" hidden={now !== v}>
        {el}
      </div>
    );
  const go = (n: ReactNode) => () => openDialog(n),
    link = `${location.origin}${location.pathname}${location.search}#device-${d.id}-${now === 'tools' ? view : now}`;
  const chat = (n: number) => {
    const url = device.chat(d.id, n);
    if (url) window.open(url, '_blank', 'noopener,width=400,height=560');
  };
  const narrow = matchMedia('(max-width: 600px)').matches; // the header has no room for these there
  const ways: Item[] = [
    ...(narrow
      ? [
          ...(may.share ? [{ label: 'Share with a guest', run: go(<ShareDialog d={d} />) }] : []),
          ...(may.edit ? [{ label: 'Edit device', run: go(<EditDialog d={d} />) }] : []),
          { label: starred ? 'Remove star' : 'Star', run: () => toggleStar(d.id) },
        ]
      : []),
    ...(may.chat ? [{ label: 'Chat with the user', run: () => set({ chat: d.id }) }] : []),
    ...chats.map(c => ({ label: c.name, run: () => chat(c.index) })),
    ...(may.relay ? [{ label: 'Open a web page', run: go(<WebPageDialog d={d} />) }] : []),
    ...(may.router ? [{ label: 'MeshCentral Router', run: go(<RouterDialog d={d} />) }] : []),
    ...(may.meshCmd ? [{ label: 'MeshCmd', run: go(<MeshCmdDialog d={d} />) }] : []),
    ...(may.mqttLogin ? [{ label: 'MQTT sign-in', run: go(<MqttLoginDialog d={d} />) }] : []),
    ...(may.location && (may.edit || i.spots.length) ? [{ label: 'Location', run: () => openPlace(d.id) }] : []),
    { label: 'Copy link to this device', run: () => void copy(link, 'Link copied') },
    {
      label: 'Open in a new tab',
      icon: ExternalLink,
      run: () => {
        window.open(link, '_blank', 'noopener');
      },
    },
  ];
  // Offline devices keep the greyed out entries, so it is clear what comes back with the connection.
  const actions = bulkItems([d.id])
    .slice(1)
    .filter(x => !((d.online || i.kind !== 2) && typeof x === 'object' && 'label' in x && x.disabled));
  return (
    <div className={`page device ${viewer ? 'viewing' : ''}`} hidden={hidden}>
      <header className="dev-head" ref={head}>
        <DeviceIcon d={d} size={22} />
        <div className="grow">
          <h1 className="clip">{d.name}</h1>
          <p>
            <Status d={d} text />
            <span className="clip muted hide-s">{d.desc}</span>
          </p>
        </div>
        <div className="row device-acts">
          <IconButton
            icon={Star}
            on={starred}
            className="star device-wide"
            label={starred ? 'Remove star' : 'Star'}
            onClick={() => toggleStar(d.id)}
          />
          {may.chat && (
            <IconButton icon={MessageSquare} className="device-wide" label="Chat" onClick={() => set({ chat: d.id })} />
          )}
          {may.share && (
            <IconButton
              icon={Share2}
              className="device-wide"
              label="Share with a guest"
              onClick={go(<ShareDialog d={d} />)}
            />
          )}
          {may.edit && (
            <IconButton icon={Pencil} className="device-wide" label="Edit device" onClick={go(<EditDialog d={d} />)} />
          )}
          {canPower([d.id]) && (
            <Button icon={Power} onClick={go(<PowerDialog ids={[d.id]} />)}>
              Power
            </Button>
          )}
          <Menu className="btn plain icon" label="More actions" align="right" items={[...actions, 'line', ...ways]}>
            <MoreHorizontal size={16} />
          </Menu>
        </div>
      </header>
      <Tabs label="Device sections" value={now} onChange={v => openDevice(d.id, v)} tabs={tabs} />
      <div className="dev-body">
        {owned[now] && <CustomButtons key={now} d={d} place={owned[now]} />}
        {now === 'overview' && <Overview d={d} i={i} hidden={hidden} />}
        {keep('desktop', <Desktop d={d} />)}
        {keep('terminal', <Terminal d={d} />)}
        {keep('files', <Files d={d} />)}
        {keep('registry', <Registry d={d} />)}
        {now === 'software' && <Software d={d} i={i} />}
        {now === 'tools' && <Tools d={d} i={i} view={view} />}
        {now === 'details' && <Details d={d} hidden={hidden} />}
        {now === 'events' && (
          <Panel flush>
            <EventList device={d.id} tools />
          </Panel>
        )}
        {now === 'amt' && <Amt d={d} />}
        {now === 'console' && <Console d={d} />}
        {plugins.map(p =>
          p.id === 'plugins' ? (
            <div key={p.id} hidden>
              {p.view}
            </div>
          ) : (
            p.id === now && (
              <div key={p.id} className="device-plugin">
                {p.view}
              </div>
            )
          ),
        )}
      </div>
    </div>
  );
}
