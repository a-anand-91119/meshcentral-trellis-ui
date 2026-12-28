import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  BellRing,
  ChevronDown,
  CircleHelp,
  FileChartColumn,
  Film,
  Folder,
  HeartPulse,
  Monitor,
  Palette,
  PanelLeft,
  Plus,
  ScrollText,
  Search,
  Server,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { plural } from '../format.ts';
import { signOut } from '../live/backend.ts';
import { feature, fullAdmin, site, useRaw } from '../live/core.ts';
import { canSignOut, loginKey, mainVars } from '../live/door.ts';
import { getPrefJson, setPref, usePref } from '../live/prefs.ts';
import { LIVE } from '../mode.ts';
import { fixedTheme } from '../parts/account/duties.tsx';
import { account } from '../parts/account/index.ts';
import { useBrand } from '../parts/brand/brand.ts';
import { AppFooter, Logo, Mark } from '../parts/brand/logo.tsx';
import { AddGroupDialog } from '../parts/groups/index.ts';
import { useProblems } from '../parts/health/problems.ts';
import { list } from '../parts/list/index.ts';
import { go, openDialog, set, setTheme, useStore } from '../store.ts';
import { Bell } from './bell.tsx';
import { Avatar, IconButton, Menu } from './kit.tsx';

const MyNotes = lazy(() => import('../parts/account/notes.tsx').then(m => ({ default: m.MyNotes })));

type Entry = [id: string, label: string, icon: LucideIcon, allowed: () => boolean];
const always = () => true;
const daily: Entry[] = [
  ['devices', 'Devices', Monitor, always],
  ['health', 'Health', HeartPulse, always],
  ['scripts', 'Scripts', ScrollText, always],
  ['files', 'Files', Folder, () => site('files')],
];
/** The device groups stand between the daily pages and these. The names of the sections are kept in the browser, see `shut`. */
const sections: [title: string, entries: Entry[]][] = [
  [
    'People',
    [
      ['users', 'Users', Users, () => site('users')],
      ['users-groups', 'Groups', UsersRound, () => site('userGroups')],
    ],
  ],
  [
    'What happened',
    [
      ['events', 'Events', Activity, always],
      ['recordings', 'Recordings', Film, () => site('recordings') && feature(0x08000000)],
      ['reports', 'Reports', FileChartColumn, () => site('users') || site('allEvents')],
    ],
  ],
  [
    'Setup',
    [
      ['alerts', 'Alerts', BellRing, () => !site('lockSettings')],
      ['branding', 'Branding', Palette, fullAdmin],
      [
        'server',
        'Server',
        Server,
        () =>
          (fullAdmin() || site('backup') || site('restore') || site('update')) &&
          (mainVars.serverFeatures == null || (Number(mainVars.serverFeatures) & 64) !== 0),
      ],
    ],
  ],
];
/** The entry a page belongs to. */
const entryOf = (page: string, arg: string) =>
  ({
    device: 'devices',
    user: 'users',
    usergroup: 'users-groups',
    player: 'recordings',
    users: arg === 'groups' ? 'users-groups' : 'users',
  })[page] ?? page;

/** From here on the groups can be searched, and only the first ones are shown until somebody asks for all. */
const MANY = 8;
const initials = (name: string) => {
  const words = name.split(/[\s_-]+/).filter(Boolean),
    letters = words.length > 1 ? [...words[0]].slice(0, 1).concat([...words[1]].slice(0, 1)) : [...name].slice(0, 2);
  return letters.join('').toUpperCase();
};
const useShut = () => {
  usePref('_menuShut');
  const shut = getPrefJson<string[]>('_menuShut', []),
    all = Array.isArray(shut) ? shut : [];
  return {
    shut: (title: string) => all.includes(title),
    fold(title: string) {
      const next = all.includes(title) ? all.filter(t => t !== title) : [...all, title];
      setPref('_menuShut', next.length ? JSON.stringify(next) : null);
    },
  };
};

function Heading({
  title,
  shut,
  fold,
  children,
}: {
  title: string;
  shut: boolean;
  fold(): void;
  children?: ReactNode;
}) {
  return (
    <div className="side-head">
      <h2>
        <button type="button" aria-expanded={!shut} onClick={fold}>
          {title}
          <ChevronDown size={13} aria-hidden />
        </button>
      </h2>
      {children}
    </div>
  );
}

function Groups({ at, slim }: { at?: string; slim: boolean }) {
  const { groups, devices } = useStore(s => s),
    { newGroups } = useRaw(() => list.flags()),
    { shut, fold } = useShut(),
    [q, setQ] = useState(''),
    [every, setEvery] = useState(false);
  if (!groups.length && !newGroups) return null;
  const title = 'Device groups',
    folded = shut(title) && !slim,
    many = groups.length > MANY,
    word = many && !folded && !slim ? q.trim().toLowerCase() : '';
  const all = groups.map(g => {
    const own = devices.filter(d => d.group === g.id);
    return { ...g, total: own.length, up: own.filter(d => d.online).length, help: own.some(d => d.help) };
  });
  // The open group is always there, and so is one where somebody waits for help.
  const shown = all.filter((g, i) =>
    word ? g.name.toLowerCase().includes(word) : g.id === at || g.help || (!folded && (i < MANY || (every && !slim))),
  );
  return (
    <nav aria-label={title} className="groups">
      <Heading title={title} shut={folded} fold={() => fold(title)}>
        {newGroups && (
          <IconButton icon={Plus} label="New device group" onClick={() => openDialog(<AddGroupDialog />)} />
        )}
      </Heading>
      {many && !folded && !slim && (
        <label className="side-filter">
          <Search size={13} aria-hidden />
          <input
            type="search"
            placeholder={`Search ${groups.length} groups`}
            aria-label="Search device groups"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </label>
      )}
      {shown.map(g => (
        <a
          key={g.id}
          href={`#group-${g.id}`}
          aria-current={g.id === at ? 'page' : undefined}
          aria-label={slim ? g.name : undefined}
          title={slim ? `${g.name}, ${g.up} of ${g.total} online${g.help ? ', help requested' : ''}` : undefined}
        >
          {slim ? (
            <i className="side-short" aria-hidden>
              {initials(g.name)}
            </i>
          ) : (
            <span className="clip">{g.name}</span>
          )}
          {g.help &&
            (slim ? (
              <i className="side-mark" />
            ) : (
              <CircleHelp size={14} className="help" aria-label="Help requested" />
            ))}
          {!slim && (
            <small className="num" title={`${g.up} of ${g.total} online`}>
              {g.up}/{g.total}
            </small>
          )}
        </a>
      ))}
      {word && !shown.length && <p className="side-none">No group with this name</p>}
      {many && !folded && !slim && !word && (
        <button type="button" className="side-more" onClick={() => setEvery(!every)}>
          {every ? 'Show fewer' : `Show all ${groups.length}`}
        </button>
      )}
    </nav>
  );
}

export function Sidebar({ page, arg }: { page: string; arg: string }) {
  const { navOpen, theme, me, server, link } = useStore(s => s),
    collapsed = usePref('_menuSlim') === '1',
    slim = collapsed && !navOpen,
    words = useBrand().pages,
    { shut, fold } = useShut(),
    { count } = useProblems(),
    paged = useRaw(() => list.paged()),
    at = entryOf(page, arg),
    middle = useRef<HTMLDivElement>(null);
  /** The pages this account may open. Sample mode shows them all. */
  const [first, ...rest] = useRaw(() =>
    [daily, ...sections.map(s => s[1])].map(all =>
      all
        .filter(e => !LIVE || e[3]())
        .map(([id, label, Icon]) => ({ id, label: words?.[id]?.title ?? label, Icon, picture: words?.[id]?.icon })),
    ),
  );
  // Whoever has not been seen for a long time counts as a problem. The pages with devices ask for this themselves.
  useEffect(() => {
    if (link === 'in' && !['devices', 'group', 'health'].includes(page)) list.lastConnects().catch(() => undefined);
  }, [link]);
  // A page may be opened from elsewhere while its entry is out of view.
  useEffect(() => {
    const box = middle.current,
      here = box?.querySelector('[aria-current]');
    if (!box || !here) return;
    const a = here.getBoundingClientRect(),
      b = box.getBoundingClientRect();
    if (a.top < b.top) box.scrollTop -= b.top - a.top + 30;
    else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom + 12;
  }, [page, arg, navOpen]);

  const entry = ({ id, label, Icon, picture }: (typeof first)[number]) => {
    // With the list in pages only one page of the devices is known, so there is no number for all of them.
    const bad = id === 'health' && !paged ? count : 0,
      says = `${plural(bad, 'device needs', 'devices need')} attention`;
    return (
      <a
        key={id}
        href={`#${id}`}
        aria-current={at === id ? 'page' : undefined}
        aria-label={bad ? `${label}, ${says}` : slim ? label : undefined}
        title={slim ? (bad ? `${label}, ${says}` : label) : undefined}
      >
        {picture ? <img src={picture} alt="" className="nav-pic" /> : <Icon size={17} aria-hidden />}
        <span>{label}</span>
        {bad > 0 &&
          (slim ? (
            <i className="side-mark" />
          ) : (
            <b className="side-count num" title={says}>
              {bad}
            </b>
          ))}
      </a>
    );
  };
  return (
    <>
      <div className={`shade ${navOpen ? 'on' : ''}`} onClick={() => set({ navOpen: false })} />
      <aside className={`side ${navOpen ? 'open' : ''} ${slim ? 'slim' : ''}`}>
        <div className="brand">
          {slim ? <Mark /> : <Logo height={30} />}
          <IconButton
            icon={PanelLeft}
            label={navOpen ? 'Close menu' : slim ? 'Expand menu' : 'Collapse menu'}
            onClick={() => (navOpen ? set({ navOpen: false }) : setPref('_menuSlim', slim ? null : '1'))}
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
        <div className="side-mid" ref={middle}>
          <nav aria-label="Main">{first.map(entry)}</nav>
          <Groups at={page === 'group' ? arg : undefined} slim={slim} />
          {sections.map(([title], i) => {
            const folded = shut(title) && !slim,
              // The page that is open stays in view.
              entries = folded ? rest[i].filter(e => e.id === at) : rest[i];
            return (
              rest[i].length > 0 && (
                <nav key={title} aria-label={title}>
                  <Heading title={title} shut={folded} fold={() => fold(title)} />
                  {entries.map(entry)}
                </nav>
              )
            );
          })}
          {!slim && <AppFooter />}
        </div>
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
