import { Suspense, lazy, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Activity,
  BellRing,
  CircleHelp,
  FileChartColumn,
  Film,
  Folder,
  HeartPulse,
  Monitor,
  PanelLeft,
  ScrollText,
  Search,
  Server,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { signOut } from './live/backend.ts';
import { feature, fullAdmin, site, useRaw } from './live/core.ts';
import { LIVE } from './mode.ts';
import { go, openDialog, set, setTheme, useStore } from './store.ts';
import { usePageTitle } from './parts/brand/title.ts';
import { AppFooter, Logo, Mark } from './parts/brand/logo.tsx';
import { useBrand } from './parts/brand/brand.ts';
import { canSignOut, loginKey, mainVars } from './live/door.ts';
import { Duties, fixedTheme, useDates } from './parts/account/duties.tsx';
import { Idle } from './parts/door/idle.tsx';
import { account } from './parts/account/index.ts';
import { mustAddStep } from './parts/account/steps.ts';
import { Devices } from './pages/devices.tsx';
import { fetchOne, useLinks } from './parts/list/links.ts';
import { opened, restore } from './parts/list/recent.ts';
import { Finder } from './ui/finder.tsx';
import { Guard } from './ui/guard.tsx';
import { Bell } from './ui/bell.tsx';
import { Strip } from './ui/strip.tsx';
import { Avatar, IconButton, Menu, Tabs } from './ui/kit.tsx';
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
const MyNotes = lazy(() => import('./parts/account/notes.tsx').then(m => ({ default: m.MyNotes })));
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

const nav: [id: string, label: string, icon: LucideIcon, allowed: () => boolean][] = [
  ['devices', 'Devices', Monitor, () => true],
  ['health', 'Health', HeartPulse, () => true],
  ['events', 'Events', Activity, () => true],
  ['files', 'Files', Folder, () => site('files')],
  ['scripts', 'Scripts', ScrollText, () => true],
  ['users', 'Users', Users, () => site('users') || site('userGroups')],
  ['recordings', 'Recordings', Film, () => site('recordings') && feature(0x08000000)],
  ['reports', 'Reports', FileChartColumn, () => site('users') || site('allEvents')],
  ['alerts', 'Alerts', BellRing, () => !site('lockSettings')],
  [
    'server',
    'Server',
    Server,
    () =>
      (fullAdmin() || site('backup') || site('restore') || site('update')) &&
      (mainVars.serverFeatures == null || (Number(mainVars.serverFeatures) & 64) !== 0),
  ],
];
/** The pages this account may open. Sample mode shows them all. */
export const useNav = () => {
  const words = useBrand().pages;
  return useRaw(() =>
    nav
      .filter(n => !LIVE || n[3]())
      .map(([id, label, Icon]) => ({ id, label: words?.[id]?.title ?? label, Icon, picture: words?.[id]?.icon })),
  );
};

function Sidebar({ page, arg }: { page: string; arg: string }) {
  const { groups, devices, navOpen, navSlim, theme, me, server } = useStore(s => s),
    nav = useNav();
  const at =
    page === 'device'
      ? 'devices'
      : page === 'user'
        ? 'users'
        : page === 'usergroup'
          ? 'users'
          : page === 'player'
            ? 'recordings'
            : page === 'branding'
              ? 'server'
              : page;
  return (
    <>
      <div className={`shade ${navOpen ? 'on' : ''}`} onClick={() => set({ navOpen: false })} />
      <aside className={`side ${navOpen ? 'open' : ''} ${navSlim ? 'slim' : ''}`}>
        <div className="brand">
          {navSlim && !navOpen ? <Mark /> : <Logo height={30} />}
          <IconButton
            icon={PanelLeft}
            label={navSlim ? 'Expand menu' : 'Collapse menu'}
            onClick={() => (navOpen ? set({ navOpen: false }) : set({ navSlim: !navSlim }))}
          />
        </div>
        <button
          type="button"
          className="find"
          onClick={() => set({ finder: true, navOpen: false })}
          aria-label="Find anything"
        >
          <Search size={15} />
          <span>Find anything</span>
          <kbd>{/Mac/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <nav aria-label="Main">
          {nav.map(({ id, label, Icon, picture }) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={at === id ? 'page' : undefined}
              title={navSlim ? label : undefined}
            >
              {picture ? <img src={picture} alt="" className="nav-pic" /> : <Icon size={17} aria-hidden />}
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <nav aria-label="Device groups" className="groups">
          <h2>Device groups</h2>
          {groups.map(g => {
            const list = devices.filter(d => d.group === g.id),
              help = list.some(d => d.help);
            return (
              <a
                key={g.id}
                href={`#group-${g.id}`}
                aria-current={page === 'group' && arg === g.id ? 'page' : undefined}
              >
                <span className="clip">{g.name}</span>
                {help && <CircleHelp size={14} className="help" aria-label="Help requested" />}
                <small className="num">
                  {list.filter(d => d.online).length}/{list.length}
                </small>
              </a>
            );
          })}
        </nav>
        {!navSlim && <AppFooter />}
        <div className="foot">
          <Menu
            className="me"
            label="Your account"
            width={220}
            items={[
              ...(LIVE && fixedTheme()
                ? []
                : [
                    { title: 'Theme' },
                    ...(['auto', 'light', 'dark'] as const).map(t => ({
                      label: t[0].toUpperCase() + t.slice(1),
                      checked: theme === t,
                      run: () => setTheme(t),
                    })),
                    'line' as const,
                  ]),
              { label: 'Account settings', run: () => go('account') },
              {
                label: 'My notes',
                run: () =>
                  openDialog(
                    <Suspense fallback={null}>
                      <MyNotes />
                    </Suspense>,
                  ),
              },
              {
                label: 'Terms and privacy',
                run: () =>
                  void open(
                    `?page=terms${loginKey ? `&key=${encodeURIComponent(loginKey)}` : ''}`,
                    '_blank',
                    'noopener',
                  ),
              },
              ...(!LIVE || fullAdmin() ? [{ label: 'Branding', run: () => go('branding') }] : []),
              ...(LIVE
                ? canSignOut()
                  ? [{ label: 'Sign out', run: () => void signOut() }]
                  : []
                : [
                    { label: 'Sign-in page', run: () => go('login') },
                    { label: 'Guest page', run: () => go('guest-n1') },
                  ]),
            ]}
          >
            <Avatar name={me.name} src={account.use().picture} />
            <span>
              <b>{me.name}</b>
              <small className="clip">{server.name}</small>
            </span>
          </Menu>
          <Bell />
        </div>
      </aside>
    </>
  );
}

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
      <UserGroupPage key={arg} id={arg} />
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
