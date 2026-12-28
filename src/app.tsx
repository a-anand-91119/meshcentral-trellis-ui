import { lazy, useEffect, useRef, useSyncExternalStore } from 'react';
import { site, useRaw } from './live/core.ts';
import { LIVE } from './mode.ts';
import { go, set, useStore } from './store.ts';
import { usePageTitle } from './parts/brand/title.ts';
import { Duties, useDates } from './parts/account/duties.tsx';
import { Idle } from './parts/door/idle.tsx';
import { mustAddStep } from './parts/account/steps.ts';
import { Devices } from './pages/devices.tsx';
import { fetchOne, useLinks } from './parts/list/links.ts';
import { opened, restore } from './parts/list/recent.ts';
import { Finder } from './ui/finder.tsx';
import { Guard } from './ui/guard.tsx';
import { Sidebar } from './ui/sidebar.tsx';
import { Strip } from './ui/strip.tsx';
import { Tabs } from './ui/kit.tsx';
import { fetchTerminal } from './viewers/later.tsx';

/* Each area loads when it is first opened. A fault in one stays in that one. */
const devicePage = () => import('./parts/device/page.tsx').then(m => ({ default: m.DevicePage })),
  DevicePage = lazy(devicePage);
const Login = lazy(() => import('./parts/door/login.tsx').then(m => ({ default: m.Login })));
const NotSure = lazy(() => import('./parts/door/left.tsx').then(m => ({ default: m.NotSure })));
const Halted = lazy(() => import('./parts/door/left.tsx').then(m => ({ default: m.Halted })));
const Guest = lazy(() => import('./parts/public/guest.tsx').then(m => ({ default: m.Guest })));
const Chat = lazy(() => import('./parts/public/chat.tsx').then(m => ({ default: m.Chat })));
const Events = lazy(() => import('./parts/library/events.tsx').then(m => ({ default: m.Events })));
const MyFiles = lazy(() => import('./parts/library/files.tsx').then(m => ({ default: m.MyFiles })));
const Recordings = lazy(() => import('./parts/library/recordings.tsx').then(m => ({ default: m.Recordings })));
const Player = lazy(() => import('./parts/library/player.tsx').then(m => ({ default: m.Player })));
const HealthPage = lazy(() => import('./parts/health/page.tsx').then(m => ({ default: m.HealthPage })));
const ScriptsPage = lazy(() => import('./parts/scripts/page.tsx').then(m => ({ default: m.ScriptsPage })));
const AlertsPage = lazy(() => import('./parts/alerts/page.tsx').then(m => ({ default: m.AlertsPage })));
const Reports = lazy(() => import('./parts/library/reports.tsx').then(m => ({ default: m.Reports })));
const UsersPage = lazy(() => import('./parts/people/page.tsx').then(m => ({ default: m.UsersPage })));
const UserGroupPage = lazy(() => import('./parts/people/page.tsx').then(m => ({ default: m.UserGroupPage })));
const UserPage = lazy(() => import('./parts/people/page.tsx').then(m => ({ default: m.UserPage })));
const Allowed = lazy(() => import('./parts/groups/allowed.tsx').then(m => ({ default: m.Allowed })));
const GroupSettings = lazy(() => import('./parts/groups/page.tsx').then(m => ({ default: m.GroupSettings })));
const ServerPage = lazy(() => import('./parts/server/page.tsx').then(m => ({ default: m.ServerPage })));
const Account = lazy(() => import('./parts/account/page.tsx').then(m => ({ default: m.Account })));
const Gate = lazy(() => import('./parts/account/gate.tsx').then(m => ({ default: m.Gate })));
const Branding = lazy(() => import('./parts/brand/page.tsx').then(m => ({ default: m.Branding })));

const useRoute = () =>
  useSyncExternalStore(
    f => {
      addEventListener('hashchange', f);
      return () => removeEventListener('hashchange', f);
    },
    () => location.hash.slice(1) || 'devices',
  );

export function App() {
  const route = useRoute(),
    [page, arg = '', view = 'overview'] = route.split('-');
  const shut = useLinks();
  const { devices, groups, people, recordings, tabs, dialog, toasts, finder, link, unsure, halted } = useStore(s => s),
    dates = useDates(),
    needsStep = useRaw(mustAddStep);
  const device = shut ? undefined : devices.find(d => d.id === arg);
  usePageTitle(page, device?.name ?? groups.find(g => g.id === arg)?.name ?? people.find(p => p.id === arg)?.name);

  // The strip first: the device in the address may be in it already.
  useEffect(() => {
    if (link === 'in') void restore(fetchOne);
  }, [link]);
  useEffect(() => {
    set({ navOpen: false });
  }, [page, arg]);
  useEffect(() => {
    if (page === 'device' && device && link !== 'starting') opened(arg, view);
  }, [page, arg, view, !device]);
  /** Pages of devices stay on the page once they were opened, so that sessions go on. Those in the strip from last time only load when somebody goes there. */
  const visited = useRef(new Set<string>()).current;
  visited.forEach(id => {
    if (!tabs.includes(id)) visited.delete(id);
  });
  if (page === 'device' && device) visited.add(arg);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        set(s => ({ finder: !s.finder }));
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  // Device pages are what people open next. They are fetched once the list stands, so that they open at once, also after the files on the server were replaced.
  useEffect(() => {
    if (link !== 'in') return;
    const t = setTimeout(() => {
      void devicePage().then(fetchTerminal, () => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [link]);

  const group = groups.find(g => g.id === arg),
    person = people.find(p => p.id === arg),
    rec = recordings.find(r => r.id === arg);
  const overlays = (
    <>
      <Guard quiet>{dialog}</Guard>
      {finder && <Finder />}
      <Guard quiet>
        <Chat />
      </Guard>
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
  if (LIVE && unsure)
    return (
      <Guard>
        <NotSure />
      </Guard>
    );
  if (LIVE && halted)
    return (
      <>
        <Idle />
        <Guard>
          <Halted {...halted} />
        </Guard>
      </>
    );
  if (!LIVE && page === 'login')
    return (
      <>
        <Guard>
          <Login />
        </Guard>
        {overlays}
      </>
    );
  if (LIVE && needsStep)
    return (
      <>
        <Duties />
        <Guard>
          <Gate />
        </Guard>
        {overlays}
      </>
    );
  if (!LIVE && page === 'guest' && device)
    return (
      <>
        <Guard>
          <Guest d={device} />
        </Guard>
        {overlays}
      </>
    );

  const body =
    page === 'device' && device ? null : page === 'group' && group ? (
      <GroupPage key={group.id} id={group.id} tab={view} />
    ) : page === 'usergroup' && (!LIVE || site('userGroups')) ? (
      <UserGroupPage key={arg} id={arg} tab={view} />
    ) : page === 'user' ? (
      <UserPage key={arg} p={person} id={arg} tab={view} />
    ) : page === 'player' && arg ? (
      <Player key={arg} r={rec ?? { id: arg, device: '', user: '', kind: 'desktop', min: 0, length: 0, size: 0 }} />
    ) : page === 'health' ? (
      <HealthPage tab={arg || 'attention'} />
    ) : page === 'scripts' ? (
      <ScriptsPage tab={arg || 'scripts'} />
    ) : page === 'alerts' ? (
      <AlertsPage />
    ) : page === 'events' ? (
      <Events />
    ) : page === 'files' ? (
      <MyFiles />
    ) : page === 'users' ? (
      <UsersPage tab={arg || 'people'} />
    ) : page === 'recordings' ? (
      <Recordings />
    ) : page === 'reports' ? (
      <Reports />
    ) : page === 'server' ? (
      <ServerPage tab={arg || 'overview'} />
    ) : page === 'account' ? (
      <Account />
    ) : page === 'branding' ? (
      <Branding />
    ) : (
      <Devices />
    );
  return (
    <div className="app">
      <Duties />
      <Sidebar page={page} arg={arg} />
      <main>
        <Strip page={page} arg={arg} />
        {link === 'lost' && (
          <div className="lost" role="status">
            <span className="spinner small" />
            Lost the connection to the server. Trying again.
          </div>
        )}
        <div className="body">
          <Guard key={page + arg + dates}>{body}</Guard>
          {tabs
            .filter(id => visited.has(id))
            .map(id => {
              const d = devices.find(x => x.id === id);
              return (
                d && (
                  <Guard key={id}>
                    <DevicePage d={d} view={id === arg ? view : ''} hidden={page !== 'device' || id !== arg} />
                  </Guard>
                )
              );
            })}
        </div>
      </main>
      {overlays}
    </div>
  );
}
function GroupPage({ id, tab }: { id: string; tab: string }) {
  const g = useStore(s => s.groups.find(x => x.id === id))!,
    on = tab === 'manage' || tab === 'allowed' ? tab : 'overview';
  return (
    <div className="grouped">
      <div className="grouptabs">
        <Tabs
          label="Group sections"
          value={on}
          onChange={t => go(`group-${id}-${t}`)}
          tabs={[
            { id: 'overview', label: 'Devices' },
            { id: 'manage', label: 'Summary and access' },
            { id: 'allowed', label: 'Allowed features' },
          ]}
        />
      </div>
      {on !== 'overview' ? (
        <div className="page">
          <header className="page-head">
            <div>
              <h1>{g.name}</h1>
              <p>{g.desc}</p>
            </div>
          </header>
          {on === 'allowed' ? <Allowed id={id} /> : <GroupSettings g={g} />}
        </div>
      ) : (
        <Devices group={id} />
      )}
    </div>
  );
}
