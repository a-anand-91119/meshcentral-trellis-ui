import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Columns3,
  Download,
  List,
  Map as MapIcon,
  Monitor,
  MonitorPlay,
  MoreHorizontal,
  Plus,
  Search,
  TableProperties,
  X,
} from 'lucide-react';
import { forServer, matcher } from '../filter.ts';
import { plural } from '../format.ts';
import { groupRights, raw, useRaw } from '../live/core.ts';
import { meshId, tail } from '../live/map.ts';
import { LIVE } from '../mode.ts';
import { bulkItems } from '../parts/device/actions.tsx';
import { AddAgentDialog, AddGroupDialog } from '../parts/groups/index.ts';
import { MeshCmdDialog, openGroups, toolsAllowed } from '../parts/groups/agents.tsx';
import { go, openDialog, toast, useStore } from '../store.ts';
import { Button, Empty, IconButton, Menu, PageHead, Segmented, Select, type Item } from '../ui/kit.tsx';
import { report } from '../ui/soon.tsx';
import { PopupMenu } from '../viewers/popup.tsx';
import type { Extras, Row } from '../parts/list/api.ts';
import { Cards } from '../parts/list/cards.tsx';
import type { About } from '../parts/list/columns.tsx';
import {
  ColumnsDialog,
  customButton,
  ExportDialog,
  fits,
  HelpDialog,
  KeysDialog,
  MessagesDialog,
  SearchHelp,
  SessionsDialog,
} from '../parts/list/dialogs.tsx';
import { list } from '../parts/list/index.ts';
import { useKeys } from '../parts/list/keys.ts';
import { openRow, rowItems, starAll, still } from '../parts/list/open.tsx';
import { learnRelay } from '../parts/list/routes.tsx';
import { RouterDialog } from '../parts/list/router.tsx';
import { useProblems } from '../parts/health/problems.ts';
import { inView, passes, sectionsOf } from '../parts/list/sections.ts';
import {
  FILTERS,
  foldKnown,
  setFilter,
  setFolded,
  setRealNames,
  setSearch,
  setSort,
  setView,
  SORTS,
  useCols,
  usualCols,
  useFilter,
  useFolded,
  useRealNames,
  useSearch,
  useSort,
  useView,
  type View,
} from '../parts/list/settings.ts';
import { Table, type TableEvents } from '../parts/list/table.tsx';
import { Wall, watchable } from '../parts/list/wall.tsx';

const DeviceMap = lazy(() => import('./map.tsx'));
const rowOf = new WeakMap<object, Row>(),
  SETTLE = 400;
const views: { id: View; label: string; icon: typeof List }[] = [
  { id: 'list', label: 'List', icon: List },
  { id: 'cards', label: 'Cards', icon: Columns3 },
  { id: 'screens', label: 'Desktops', icon: MonitorPlay },
  { id: 'map', label: 'Map', icon: MapIcon },
];

export function Devices({ group }: { group?: string }) {
  const devices = useStore(s => s.devices),
    groups = useStore(s => s.groups),
    stars = useStore(s => s.starred),
    sessions = useStore(s => s.sessions),
    link = useStore(s => s.link);
  const wanted = useView(),
    filter = useFilter(),
    sort = useSort(),
    q = useSearch(),
    real = useRealNames(),
    chosenCols = useCols(),
    folded = useFolded(),
    late = useDeferredValue(q);
  const flags = useRaw(() => list.flags()),
    page = useRaw(() => list.page()),
    meshes = useRaw(() => groups.map(g => list.mesh(meshId(g.id))?.name).join('\n')),
    view = wanted === 'map' && !flags.geo ? 'list' : wanted;
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set()),
    [menu, setMenu] = useState<{ at: { x: number; y: number }; make: () => Item[] }>(),
    [extras, setExtras] = useState<Extras>(),
    [auto, setAuto] = useState(false),
    [far, setFar] = useState(false),
    [only, setOnly] = useState<ReadonlySet<string>>(),
    [turning, setTurning] = useState(false),
    [trouble, setTrouble] = useState(''),
    [again, setAgain] = useState(0),
    back = useRef<Element>(null);

  /* What the list holds. A row stays the same object until its device changes, so only that one is drawn again. */
  const rows = useMemo(
    () =>
      devices.flatMap((d): Row[] => {
        const n = list.record(d);
        if (!n._id || n.away) return [];
        const old = rowOf.get(d);
        if (old?.n === n) return [old];
        const r = { d, n };
        rowOf.set(d, r);
        return [r];
      }),
    [devices],
  );
  const starred = useMemo(() => new Set(stars), [stars]),
    live = useMemo(
      () =>
        new Set(
          Object.entries(sessions)
            .filter(([, s]) => Object.keys(s).length)
            .map(([id]) => id),
        ),
      [sessions],
    );
  const inGroup = useMemo(() => (group ? rows.filter(r => r.d.group === group) : rows), [rows, group]);
  const { bothNames, groupNames, longUsers } = flags,
    problems = useProblems(),
    byServer = !!page?.filter;
  const found = useMemo(() => {
    const match = matcher(late, {
        mesh: id => list.mesh(id),
        starred: id => starred.has(tail(id)),
        bothNames,
        groupNames,
        realNames: real,
        byServer,
      }),
      pass = passes(filter, starred, id => problems.of(id).length > 0);
    return inGroup.filter(r => match(r.n) && pass(r));
  }, [inGroup, late, filter, starred, problems, real, bothNames, groupNames, byServer, meshes]);
  const plain = !late.trim() && filter === 0;
  const sections = useMemo(
    () =>
      sectionsOf(found, {
        sort: group && (sort === 0 || sort === 4) ? (sort === 4 ? 3 : 2) : sort,
        real,
        mesh: id => list.mesh(id),
        empty: plain && !group && !page ? groups.map(g => meshId(g.id)) : [],
      }),
    [found, sort, real, group, plain, groups, meshes, !page],
  );
  // Rights decide which buttons a row has, so rows are drawn again when they change.
  const me = useRaw(() => raw.me),
    rights = useRaw(() => groups.map(g => groupRights(meshId(g.id))).join()),
    about = useMemo<About>(() => ({ longUsers, problems }), [longUsers, problems, me, rights]);
  const cols = useMemo(() => {
      const need = sort === 5 ? 'lastseen' : sort === 6 ? 'lastbootuptime' : '';
      return need && !chosenCols.includes(need) ? [...chosenCols, need] : chosenCols;
    }, [chosenCols, sort]),
    usual = usualCols(chosenCols);
  // The server may ask for everything to start folded. That counts until somebody folds something.
  const shut = useMemo(
    () => (extras?.folded && !foldKnown() ? Object.fromEntries(sections.map(s => [s.key, true as const])) : folded),
    [extras, folded, sections],
  );
  // In pages, the server searches the names. Until it has answered, the list is still the one from before.
  const search = useRaw(() => (list.paged() ? forServer(q) : '')),
    unanswered = search !== (page?.filter ?? '') && list.paged(),
    held = unanswered || turning;
  /* Only devices that can be seen may be selected. One that is folded away, filtered out or on another page is dropped, so nothing happens to it and it does not come back selected. */
  const everyone = useMemo(() => inView(sections, shut), [sections, shut]),
    visible = useMemo(() => new Set(everyone), [everyone]);
  const chosen = useMemo(
      () => (held ? [] : found.filter(r => picked.has(r.d.id) && visible.has(r.d.id))),
      [found, picked, visible, held],
    ),
    ids = useMemo(() => chosen.map(r => r.d.id), [chosen]);
  useEffect(() => {
    setPicked(old => {
      const left = [...old].filter(id => visible.has(id));
      return left.length === old.size ? old : new Set(left);
    });
  }, [visible]);

  useEffect(() => {
    let on = true;
    list.extras().then(
      x => {
        if (!on) return;
        learnRelay(x.relayPort);
        setExtras(x);
      },
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, []);
  useEffect(() => {
    if (link !== 'lost') list.lastConnects().catch(() => undefined);
  }, [page?.skip, page?.filter, link]);
  // Asked once typing stops.
  useEffect(() => {
    setTrouble('');
    if (!unanswered || link === 'lost') return;
    let on = true;
    const t = setTimeout(() => {
      list.load({ skip: 0, filter: search }).catch((e: Error) => {
        if (on) setTrouble(e.message);
      });
    }, SETTLE);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [search, unanswered, again, link]);
  useEffect(() => {
    if (!flags.toTop) return;
    const b = document.querySelector('.body')!,
      f = () => setFar(b.scrollTop > 500);
    b.addEventListener('scroll', f, { passive: true });
    return () => b.removeEventListener('scroll', f);
  }, [flags.toTop]);

  const fold = useCallback(
    (keys: string[], on: boolean) => {
      const next = { ...shut };
      for (const k of keys)
        if (on) next[k] = true;
        else delete next[k];
      setFolded(next);
    },
    [shut],
  );
  const pick = (which: string[], on: boolean) =>
    setPicked(old => {
      const next = new Set(old);
      for (const id of which)
        if (on) next.add(id);
        else next.delete(id);
      return next;
    });
  const clear = () => setPicked(new Set());
  const watchThem = (which: string[]) => {
    const now = still(which).map(r => r.d.id);
    if (!now.length) return toast('These devices are not in the list any more', 'bad');
    setPicked(new Set(now));
    setOnly(new Set(now));
    setAuto(true);
    setView('screens');
  };
  const change = (v: View) => {
    if (v === view) return;
    setAuto(false);
    setOnly(v === 'screens' && ids.length ? new Set(ids) : undefined);
    setView(v);
  };
  /** Made again whenever the page is drawn, so an open menu follows the list. */
  const show = (at: { x: number; y: number }, make: () => Item[]) => {
    back.current = document.activeElement;
    setMenu({ at, make });
  };
  const mark: TableEvents['mark'] = (r, m) =>
    openDialog(
      m === 'sessions' ? (
        <SessionsDialog id={r.d.id} />
      ) : m === 'help' ? (
        <HelpDialog id={r.d.id} />
      ) : (
        <MessagesDialog id={r.d.id} />
      ),
    );
  const sectionItems = (k: string): Item[] => {
    const s = sections.find(x => x.key === k);
    if (!s) return [{ label: 'This section is gone', disabled: true }];
    const all = s.rows.map(r => r.d.id),
      g = s.mesh ? tail(s.mesh) : undefined;
    return [
      {
        label: 'Select all',
        disabled: !all.length,
        /* only what can be seen is selected, so the section opens */ run: () => {
          if (shut[k]) fold([k], false);
          pick(all, true);
        },
      },
      { label: 'Select none', disabled: !all.some(id => picked.has(id)), run: () => pick(all, false) },
      'line',
      {
        label: 'Expand all',
        run: () =>
          fold(
            sections.map(x => x.key),
            false,
          ),
      },
      {
        label: 'Collapse all',
        run: () =>
          fold(
            sections.map(x => x.key),
            true,
          ),
      },
      ...(g && groups.some(x => x.id === g)
        ? [
            'line' as const,
            { label: 'Open group', run: () => go(`group-${g}`) },
            { label: 'Settings and access', run: () => go(`group-${g}-manage`) },
            ...(openGroups().some(x => x.id === g)
              ? [{ label: 'Add device', run: () => openDialog(<AddAgentDialog group={g} />) }]
              : []),
          ]
        : []),
    ];
  };
  const deviceItems = (id: string): Item[] => {
    const [r] = still([id]);
    return !r
      ? [{ label: 'This device is gone', disabled: true }]
      : rowItems(r, ids, watchThem, {
          sessions: () => mark(r, 'sessions'),
          help: () => mark(r, 'help'),
          messages: () => mark(r, 'messages'),
        });
  };
  // The rows keep one set of functions, so they are not drawn again when something else on the page changes.
  const latest = useRef<TableEvents & { itemsOf(id: string): Item[]; itemsIn(key: string): Item[] }>(null!);
  latest.current = {
    open: (r, v, tab) => openRow(r, v, { tab, start: v !== 'overview' }),
    mark,
    menu: (r, at) => show(at, () => latest.current.itemsOf(r.d.id)),
    sectionMenu: (s, at) => show(at, () => latest.current.itemsIn(s.key)),
    itemsOf: deviceItems,
    itemsIn: sectionItems,
    pick,
    star: r => starAll([r.d.id]),
    fold,
  };
  const on = useMemo<TableEvents>(
    () => ({
      open: (...a) => latest.current.open(...a),
      mark: (...a) => latest.current.mark(...a),
      menu: (...a) => latest.current.menu(...a),
      sectionMenu: (...a) => latest.current.sectionMenu(...a),
      pick: (...a) => latest.current.pick(...a),
      star: r => latest.current.star(r),
      fold: (...a) => latest.current.fold(...a),
    }),
    [],
  );
  useKeys({
    escape: () => (picked.size ? clear() : setSearch('')),
    names: () => setRealNames(!real),
    help: () => openDialog(<KeysDialog />),
  });

  const all = inGroup.length,
    up = inGroup.filter(r => r.d.online || r.n.mtype === 3).length,
    attention = useMemo(() => inGroup.filter(r => problems.of(r.d.id).length).length, [inGroup, problems]),
    shown = group ? groups.find(g => g.id === group) : undefined;
  const addTo = useRaw(openGroups),
    mayAdd = addTo.length > 0 && (!group || addTo.some(g => g.id === group)),
    exportThem = () => openDialog(<ExportDialog rows={chosen.length ? chosen : found} some={chosen.length > 0} />);
  const more: Item[] = [
    { label: 'Export', icon: Download, run: exportThem, disabled: !found.length || held },
    ...(view === 'list'
      ? [{ label: 'Choose columns', icon: TableProperties, run: () => openDialog(<ColumnsDialog />) }]
      : []),
    ...(view === 'list' || view === 'cards'
      ? [
          'line' as const,
          {
            label: 'Expand all',
            run: () =>
              fold(
                sections.map(s => s.key),
                false,
              ),
          },
          {
            label: 'Collapse all',
            run: () =>
              fold(
                sections.map(s => s.key),
                true,
              ),
          },
        ]
      : []),
    'line',
    { label: 'Show system names', checked: real, run: () => setRealNames(!real) },
    { label: 'Keyboard shortcuts', run: () => openDialog(<KeysDialog />) },
    ...(LIVE && toolsAllowed()
      ? [
          'line' as const,
          { label: 'MeshCentral Router', run: () => openDialog(<RouterDialog />) },
          { label: 'MeshCmd', run: () => openDialog(<MeshCmdDialog />) },
        ]
      : []),
  ];
  const none = (
      <Empty icon={Search} title="No devices match">
        <Button
          onClick={() => {
            setSearch('');
            setFilter(0);
          }}
        >
          {q ? 'Clear search' : 'Show all devices'}
        </Button>
      </Empty>
    ),
    empty = !all && !page?.filter;

  let body: ReactNode;
  if (empty && (group || !groups.length || view !== 'list' || !plain))
    body =
      !groups.length && !group ? (
        <Empty icon={Monitor} title={flags.newGroups ? 'Start with a device group' : 'No devices yet'}>
          <p>
            {flags.newGroups
              ? 'Devices live in groups. Make one, then add devices to it.'
              : 'An administrator has to give you access to devices first.'}
          </p>
          {flags.newGroups && (
            <Button kind="primary" onClick={() => openDialog(<AddGroupDialog />)}>
              New group
            </Button>
          )}
        </Empty>
      ) : (
        <Empty icon={Monitor} title="No devices yet">
          <p>Devices appear here once an agent connects to this server.</p>
          {mayAdd && (
            <Button kind="primary" icon={Plus} onClick={() => openDialog(<AddAgentDialog group={group} />)}>
              Add device
            </Button>
          )}
        </Empty>
      );
  else if (view === 'map')
    body = (
      <Suspense fallback={<div className="mapbox" />}>
        <DeviceMap rows={found} real={real} inGroup={!!group} />
      </Suspense>
    );
  else if (!found.length && !(plain && sections.length)) body = none;
  else if (view === 'cards')
    body = (
      <Cards
        sections={sections}
        real={real}
        picked={picked}
        starred={starred}
        live={live}
        problems={problems}
        folded={shut}
        everyone={everyone}
        on={on}
      />
    );
  else if (view === 'screens')
    body = (
      <Wall
        sections={sections}
        only={only}
        everything={() => {
          setAuto(false);
          setOnly(undefined);
          clear();
        }}
        real={real}
        auto={auto}
        setAuto={setAuto}
        held={held}
      />
    );
  else
    body = (
      <Table
        sections={sections}
        cols={cols}
        fit={usual}
        real={real}
        about={about}
        sort={sort}
        picked={picked}
        starred={starred}
        live={live}
        folded={shut}
        everyone={everyone}
        on={on}
      />
    );
  const buttons = Object.entries(extras?.buttons ?? {}).filter(([, b]) => b?.name && fits(b, 0));

  return (
    <div className="page list-page">
      <PageHead
        page={group ? undefined : 'devices'}
        title={shown?.name ?? 'Devices'}
        sub={
          shown?.desc ? (
            shown.desc
          ) : (
            <>
              {page ? `${plural(page.total, 'device')}, ${up} of ${all} on this page online` : `${up} of ${all} online`}
              {attention > 0 && (
                <>
                  ,{' '}
                  <button type="button" className="textlink" onClick={() => setFilter(9)}>
                    {plural(attention, 'needs', 'need')} attention
                  </button>
                </>
              )}
            </>
          )
        }
      >
        {!group && flags.newGroups && <Button onClick={() => openDialog(<AddGroupDialog />)}>New group</Button>}
        {mayAdd && (
          <Button kind="primary" icon={Plus} onClick={() => openDialog(<AddAgentDialog group={group} />)}>
            Add device
          </Button>
        )}
        <Menu className="btn plain icon" label="More" align="right" items={more}>
          <MoreHorizontal size={16} />
        </Menu>
      </PageHead>
      <div className="toolbar">
        <span className="search">
          <Search size={15} aria-hidden />
          <input
            type="search"
            data-typing={view === 'map' ? undefined : ''}
            value={q}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name, user:, ip:, tag:, os:"
            aria-label="Search devices"
          />
        </span>
        <IconButton icon={CircleHelp} label="Search help" onClick={() => openDialog(<SearchHelp />)} />
        <Select
          label="Show"
          value={FILTERS.find(f => f[0] === filter)?.[1] ?? 'All'}
          onChange={v => setFilter(FILTERS.find(f => f[1] === v)![0])}
          options={FILTERS.map(f => f[1])}
        />
        {view !== 'map' && (
          <Select
            label="Sort"
            value={SORTS[sort]}
            onChange={v => setSort(SORTS.indexOf(v as (typeof SORTS)[number]))}
            options={SORTS}
          />
        )}
        <span className="grow" />
        <span className="muted num" role="status">
          {unanswered && !trouble
            ? 'Searching'
            : found.length === all
              ? plural(all, 'device')
              : `${found.length} of ${all}`}
        </span>
        <Segmented
          label="View"
          value={view}
          onChange={change}
          options={views.filter(v => v.id !== 'map' || flags.geo)}
        />
      </div>
      {buttons.length > 0 && (
        <div className="toolbar" role="group" aria-label="Actions of this server">
          {buttons.map(([id, b]) => (
            <Button key={id} disabled={held} onClick={() => customButton(extras!, id, ids, clear)}>
              {String(b.name)}
            </Button>
          ))}
        </div>
      )}
      {trouble && (
        <div className="list-trouble" role="alert">
          <span>
            <b>The search failed.</b> {trouble.replace(/[.\s]*$/, '.')} The list below is the one from before.
          </span>
          <Button
            onClick={() => {
              setTrouble('');
              setAgain(n => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      )}
      <div className="list-main" inert={held} aria-busy={held}>
        {body}
      </div>
      {page && <Pager page={page} busy={held} setBusy={setTurning} />}
      {view !== 'screens' && view !== 'map' && chosen.length > 0 && (
        <Bulk rows={chosen} clear={clear} extras={extras} watch={() => watchThem(ids)} save={exportThem} />
      )}
      {far && (
        <button
          type="button"
          className="btn plain list-top"
          onClick={() => document.querySelector('.body')!.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp size={15} aria-hidden />
          Back to top
        </button>
      )}
      {menu && (
        <PopupMenu
          at={menu.at}
          items={menu.make()}
          onClose={() => {
            setMenu(undefined);
            (back.current as HTMLElement | null)?.focus?.({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}

/** What can be done with several devices. The first few are buttons. */
function Bulk({
  rows,
  clear,
  extras,
  watch,
  save,
}: {
  rows: Row[];
  clear: () => void;
  extras?: Extras;
  watch: () => void;
  save: () => void;
}) {
  const ids = rows.map(r => r.d.id),
    items = bulkItems(ids),
    has = (label: string) => items.some(i => typeof i === 'object' && 'label' in i && i.label.startsWith(label)),
    first = innerWidth < 620 ? [] : items.slice(0, 3),
    own = Object.entries(extras?.buttons ?? {}).filter(([, b]) => b?.name && !fits(b, 0) && fits(b, rows.length));
  const rest: Item[] = [
    ...items.slice(first.length),
    'line',
    ...(rows.some(watchable) ? [{ label: 'Watch desktops', run: watch }] : []),
    { label: 'Change stars', run: () => starAll(ids) },
    ...(has('Export') ? [] : [{ label: 'Export', run: save }]),
    ...(own.length
      ? [
          'line' as const,
          ...own.map(([id, b]) => ({ label: String(b.name), run: () => customButton(extras!, id, ids, clear) })),
        ]
      : []),
  ];
  return (
    <div className="bulk" role="region" aria-label="Actions for selected devices">
      <b className="num">{rows.length} selected</b>
      {first.map(
        i =>
          typeof i === 'object' &&
          'label' in i && (
            <Button key={i.label} kind="quiet" disabled={i.disabled} onClick={i.run}>
              {i.label}
            </Button>
          ),
      )}
      <Menu className="btn quiet icon" label="More actions" align="right" items={rest}>
        <MoreHorizontal size={16} />
      </Menu>
      <IconButton icon={X} label="Clear selection" onClick={clear} />
    </div>
  );
}
function Pager({
  page: { total, skip, limit, filter },
  busy,
  setBusy,
}: {
  page: { total: number; skip: number; limit: number; filter: string };
  busy: boolean;
  setBusy: (on: boolean) => void;
}) {
  const at = Math.floor(skip / limit),
    count = Math.max(1, Math.ceil(total / limit));
  const to = (n: number) => {
    setBusy(true);
    void report(list.load({ skip: n * limit })).finally(() => {
      setBusy(false);
      document.querySelector('.body')?.scrollTo({ top: 0 });
    });
  };
  if (count < 2) return null;
  return (
    <nav className="list-pager" aria-label="Pages" aria-busy={busy}>
      <span className="muted num">
        {skip + 1} to {Math.min(total, skip + limit)} of {total}
        {filter && ' found'}
      </span>
      <IconButton icon={ChevronLeft} label="Previous page" disabled={busy || at === 0} onClick={() => to(at - 1)} />
      <Select
        label="Page"
        value={`Page ${at + 1}`}
        onChange={v => to(Number(v.slice(5)) - 1)}
        options={Array.from({ length: count }, (_, i) => `Page ${i + 1}`)}
      />
      <IconButton icon={ChevronRight} label="Next page" disabled={busy || at >= count - 1} onClick={() => to(at + 1)} />
    </nav>
  );
}
