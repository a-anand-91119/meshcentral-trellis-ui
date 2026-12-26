import { useState, type ReactNode } from 'react';
import {
  Download,
  FileUp,
  Lock,
  LockOpen,
  Megaphone,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { bytes, csv, plural } from '../../format.ts';
import { Offline } from '../../live/api.ts';
import { getPrefJson, setPref, usePref } from '../../live/prefs.ts';
import { go, openDialog, toast } from '../../store.ts';
import {
  Button,
  confirmFirst,
  Empty,
  IconButton,
  Menu,
  PageHead,
  Panel,
  saveText,
  Tabs,
  Tag,
  type Item,
} from '../../ui/kit.tsx';
import { people } from './index.ts';
import {
  asksStep,
  countLinks,
  domainOf,
  factors,
  groupRoute,
  groupsOf,
  handleWords,
  isFull,
  isLocked,
  LOCKED,
  managesGroups,
  managesPeople,
  noSecrets,
  mayEdit,
  mayRemoveGroup,
  membersOf,
  nameOf,
  reachOf,
  shortId,
  siteMask,
  userRoute,
  type Account,
  type PeopleData,
} from './api.ts';
import { mayManage, rolesFor, rolesIn, roleOfGroup, textOf } from '../roles/api.ts';
import { PlacesCell, RoleCell } from '../roles/cells.tsx';
import { NewRoleDialog } from '../roles/dialogs.tsx';
import { RolesPanel } from '../roles/page.tsx';
import { BatchDialog } from './batch.tsx';
import { Face, Pick, usePeople, useRecount } from './bits.tsx';
import { NewAccountDialog, NewGroupDialog } from './create.tsx';
import { accountWork, teamWork, type Failure, type shelf, type Work } from './jobs.ts';
import { BroadcastDialog } from './message.tsx';
import {
  barWords,
  date,
  directoryOf,
  domainName,
  lastHere,
  restrictionWords,
  roleOf,
  someOf,
  whenWords,
} from './words.ts';

const FIRST = 100;
type Sort = 'online' | 'name' | 'last';
interface View {
  sort: Sort;
  more: boolean;
  all: boolean;
}
const usual: View = { sort: 'online', more: false, all: false };
/** How the list looks. Kept in this browser. */
function useView(): [View, (p: Partial<View>) => void] {
  usePref('_usersView');
  const view = { ...usual, ...getPrefJson<Partial<View>>('_usersView', {}) };
  return [view, p => setPref('_usersView', JSON.stringify({ ...view, ...p }))];
}

/** "email:" and "name:" (or "e:" and "n:") look in just one place. */
function matches(q: string, u: { name: string; realname?: string; email?: string }): boolean {
  const m = /^\s*(email|e|name|n):(.*)$/i.exec(q),
    words = (m ? m[2] : q).trim().toLowerCase(),
    has = (t?: string) => !!t?.toLowerCase().includes(words);
  if (!words) return true;
  if (!m) return has(u.name) || has(u.realname) || has(u.email);
  return m[1][0].toLowerCase() === 'e' ? has(u.email) : has(u.name) || has(u.realname);
}
const byName = (a: { _id: string; name: string }, b: { _id: string; name: string }) =>
  nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true, sensitivity: 'base' });

/* Downloads */
const iso = (seconds?: number) => (seconds && seconds > 0 ? new Date(seconds * 1000).toISOString() : '');
const record = (d: PeopleData) => (u: Account) => ({
  id: u._id,
  username: u.name,
  name: u.realname ?? '',
  email: u.email ?? '',
  emailConfirmed: !!u.emailVerified,
  phone: u.phone ?? '',
  messaging: u.msghandle ? handleWords(u.msghandle) : '',
  created: iso(u.creation),
  lastSignIn: iso(u.login),
  lastHere: iso(lastHere(u)),
  deviceGroups: reachOf(d, u).length,
  singleDevices: countLinks(u, 'node'),
  userGroups: groupsOf(d, u._id)
    .map(g => g.name)
    .join(', '),
  realms: (u.groups ?? []).join(', '),
  twoStep: factors(u, d.options).join(', '),
  twoStepAsked: asksStep(u, d.options) ?? '',
  role: rolesFor(d, u)
    .map(r => r.name)
    .join(', '),
  onServer: roleOf(u),
  permissions: (u.siteadmin ?? 0) >>> 0,
  limits: barWords(u).join(', '),
  limitsOnDevices: restrictionWords(u.removeRights).join(', '),
  locked: isLocked(u),
  quota: u.quota ?? '',
});
function download(d: PeopleData, kind: 'csv' | 'json') {
  const all = [...d.users].sort(byName),
    rows = all.map(record(d));
  // JSON also has every field as the server keeps it, for programs that know those. Only keys and webhook addresses are cut.
  saveText(
    `users.${kind}`,
    kind === 'json'
      ? JSON.stringify(
          rows.map((r, i) => ({ ...r, record: noSecrets(all[i]) })),
          null,
          2,
        )
      : '\ufeff' + csv([Object.keys(rows[0] ?? {}), ...rows.map(r => Object.values(r))]),
  );
}

/* Selection */
/** Ticked rows, and work on all of them one after the other. Only rows on the screen count. The work and what went wrong stay when the person looks at another page meanwhile. */
function useBulk<T extends { _id: string; name: string }>(shown: T[], shared: ReturnType<typeof shelf<Work>>) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set()),
    work = shared.use(),
    chosen = shown.filter(i => picked.has(i._id));
  const run = async (doing: string, finished: (n: number) => string, action: (x: T) => Promise<void>) => {
    if (shared.get().progress) return;
    const failures: Failure[] = [];
    for (const [i, x] of chosen.entries()) {
      shared.set({ progress: chosen.length > 1 ? `${doing} ${i + 1} of ${chosen.length}` : doing, failures });
      try {
        await action(x);
      } catch (e) {
        failures.push({ id: x._id, name: nameOf(x), why: (e as Error).message });
        if (e instanceof Offline) {
          failures.push(
            ...chosen
              .slice(i + 1)
              .map(r => ({ id: r._id, name: nameOf(r), why: 'Not tried, because the connection was lost.' })),
          );
          break;
        }
      }
    }
    shared.set({ progress: '', failures });
    setPicked(new Set(failures.map(f => f.id))); // what failed stays ticked
    if (chosen.length > failures.length) toast(finished(chosen.length - failures.length), 'ok');
  };
  return {
    ...work,
    picked,
    chosen,
    run,
    names: someOf(chosen.map(nameOf)),
    set: (ids: string[]) => setPicked(new Set(ids)),
    flip: (id: string) =>
      setPicked(old => {
        const next = new Set(old);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    forget: () => shared.set({ progress: '', failures: [] }),
  };
}
interface Selection {
  chosen: unknown[];
  progress: string;
  set: (ids: string[]) => void;
}

function Failures({ list, close }: { list: Failure[]; close: () => void }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  return (
    <div className="callout warn" role="alert">
      <div className="people-failures">
        <b>{list.length === 1 ? 'One was left as it was' : `${list.length} were left as they were`}</b>
        {(all ? list : list.slice(0, 5)).map(f => (
          <p key={f.id}>
            {f.name}
            {shortId(f.id) !== f.name && f.id.startsWith('user/') ? ` (${shortId(f.id)})` : ''}: {f.why}
          </p>
        ))}
        {!all && list.length > 5 && (
          <Button kind="quiet" onClick={() => setAll(true)}>
            Show {list.length - 5} more
          </Button>
        )}
      </div>
      <IconButton icon={X} label="Dismiss" onClick={close} />
    </div>
  );
}
function BulkBar({ bulk, first, items, what }: { bulk: Selection; first?: ReactNode; items: Item[]; what: string }) {
  if (!bulk.chosen.length && !bulk.progress) return null;
  return (
    <div className="bulk" role="region" aria-label={`Actions for selected ${what}`}>
      {bulk.progress ? (
        <span className="people-progress" role="status">
          <span className="spinner small" />
          {bulk.progress}
        </span>
      ) : (
        <>
          <b className="num">{bulk.chosen.length} selected</b>
          {first}
          <Menu className="btn quiet icon" label="More actions" align="right" items={items}>
            <MoreHorizontal size={16} aria-hidden />
          </Menu>
          <IconButton icon={X} label="Clear selection" onClick={() => bulk.set([])} />
        </>
      )}
    </div>
  );
}
/** Header box: ticks everything on the screen that may be changed. */
function TickAll({
  ids,
  picked,
  set,
  label,
}: {
  ids: string[];
  picked: ReadonlySet<string>;
  set: (ids: string[]) => void;
  label: string;
}) {
  const n = ids.filter(id => picked.has(id)).length;
  return (
    <input
      type="checkbox"
      className="check"
      aria-label={label}
      disabled={!ids.length}
      checked={n > 0 && n === ids.length}
      ref={el => {
        if (el) el.indeterminate = n > 0 && n < ids.length;
      }}
      onChange={() => set(n === ids.length ? [] : ids)}
    />
  );
}
/** The whole row opens the page, except its links and boxes. */
const opens = (route: string) => (e: React.MouseEvent) => {
  if (!(e.target as Element).closest('a, button, input, .check')) go(route);
};

function PersonRow({
  u,
  d,
  more,
  roles,
  bulk,
}: {
  u: Account;
  d: PeopleData;
  more: boolean;
  /** Somebody uses roles here, so they are shown instead of single permissions. */ roles: boolean;
  bulk: { picked: ReadonlySet<string>; flip: (id: string) => void };
}) {
  const name = nameOf(u),
    own = u._id === d.me._id,
    may = mayEdit(d, u) && !own,
    route = `user-${userRoute(d, u._id)}`,
    sessions = d.online[u._id] ?? 0,
    steps = factors(u, d.options),
    on = asksStep(u, d.options),
    none = <span className="muted">None</span>;
  const under = [
    u.name !== name && u.name,
    u.email && u.email !== u.name && u.email + (d.options.checksEmail && !u.emailVerified ? ' (not confirmed)' : ''),
    d.options.domains.length > 0 && domainName(domainOf(u._id)),
  ]
    .filter(Boolean)
    .join(', ');
  const limits = barWords(u).filter(w => w !== 'Cannot sign in');
  return (
    <tr className={`link ${bulk.picked.has(u._id) ? 'picked' : ''} ${isLocked(u) ? 'dim' : ''}`} onClick={opens(route)}>
      <td className="check">
        {may && (
          <input
            type="checkbox"
            className="check"
            aria-label={`Select ${name}`}
            checked={bulk.picked.has(u._id)}
            onChange={() => bulk.flip(u._id)}
          />
        )}
      </td>
      <td>
        <div className="dname">
          <Face u={u} />
          <div>
            <span className="people-name">
              <a href={`#${route}`}>{name}</a>
              {own && <Tag>You</Tag>}
              {isLocked(u) && <Tag tone="bad">Locked</Tag>}
            </span>
            {under && <small className="clip">{under}</small>}
          </div>
        </div>
      </td>
      <td title={lastHere(u) ? `Last here: ${date(lastHere(u))}` : undefined}>
        {sessions ? (
          <span className="status">
            <i className="dot ok" />
            {sessions > 1 ? plural(sessions, 'session') : 'Now'}
          </span>
        ) : (
          <span className="muted">{whenWords(u)}</span>
        )}
      </td>
      {roles ? (
        <>
          <td className="hide-s">
            <RoleCell u={u} d={d} />
          </td>
          <td className="hide-m roles-cell">
            <PlacesCell u={u} d={d} />
          </td>
        </>
      ) : (
        <td className="hide-s" title={limits.join(', ') || undefined}>
          {roleOf(u)}
          {limits.length > 0 && <small className="people-under">With limits</small>}
        </td>
      )}
      <td className="hide-m" title={steps.join(', ') || undefined}>
        {on ? 'On' : <span className="muted">{on === undefined ? 'Not known' : 'Off'}</span>}
      </td>
      {!roles && <td className="hide-m num">{reachOf(d, u).length || <span className="muted">0</span>}</td>}
      {more && (
        <>
          <td>
            {groupsOf(d, u._id)
              .map(g => g.name)
              .join(', ') || none}
          </td>
          <td>{steps.join(', ') || none}</td>
          <td>{[u.phone, u.msghandle && handleWords(u.msghandle)].filter(Boolean).join(', ') || none}</td>
          <td className="num">{date(u.login)}</td>
          <td className="num">{u.creation ? date(u.creation) : ''}</td>
          <td className="num">{u.quota == null ? <span className="muted">Usual</span> : bytes(u.quota)}</td>
        </>
      )}
    </tr>
  );
}

function PeopleList() {
  const d = usePeople(),
    [view, setView] = useView(),
    [q, setQ] = useState(''),
    [domain, setDomain] = useState('*'),
    [role, setRole] = useState('*'),
    roles = rolesIn(d),
    // A role can go while it is chosen here.
    only = role === '-' || roles.some(r => r.g._id === role) ? role : '*';
  const inRole = (u: Account, id: string) =>
    id === '*' || (id === '-' ? !rolesFor(d, u).length : rolesFor(d, u).some(r => r.g._id === id));
  const online = (u: Account) => (d.online[u._id] ? 1 : 0);
  const order: Record<Sort, (a: Account, b: Account) => number> = {
    name: byName,
    online: (a, b) => online(b) - online(a) || byName(a, b),
    last: (a, b) => lastHere(b) - lastHere(a) || byName(a, b),
  };
  const found = d.users
      .filter(u => (domain === '*' || domainOf(u._id) === domain) && inRole(u, only) && matches(q, u))
      .sort(order[view.sort]),
    shown = view.all ? found : found.slice(0, FIRST);
  const free = shown.filter(u => mayEdit(d, u) && u._id !== d.me._id),
    bulk = useBulk(free, accountWork),
    n = bulk.chosen.length,
    them = plural(n, 'account');

  const setLock = (lock: boolean) => (u: Account) => {
    if (isFull(u)) return Promise.reject(new Error('A full administrator cannot be locked.'));
    if (!(siteMask(d, u) & LOCKED)) return Promise.reject(new Error('You cannot lock this account.'));
    const old = (u.siteadmin ?? 0) >>> 0;
    return isLocked(u) === lock
      ? Promise.resolve()
      : people.edit(u, { siteadmin: (lock ? old | LOCKED : old & ~LOCKED) >>> 0 });
  };
  // Only for the address on the screen, not for one that came after it.
  const confirmEmail = (yes: boolean) => (u: Account) =>
    u.email
      ? people.edit(u, { emailVerified: yes }, ['email'])
      : Promise.reject(new Error('This account has no email address.'));
  const start = (p: Promise<void>) => {
    void p;
  }; // the bar shows how far it is, so the dialog need not stay
  const lock = () =>
    confirmFirst(
      `Lock ${them}?`,
      n === 1 ? 'Lock account' : 'Lock accounts',
      `${bulk.names}. They are signed out at once and cannot sign in until you unlock them. Nothing is deleted.`,
      () => start(bulk.run('Locking', x => `${plural(x, 'account')} locked`, setLock(true))),
    );
  const remove = () =>
    confirmFirst(
      `Delete ${them}?`,
      n === 1 ? 'Delete account' : 'Delete accounts',
      `${bulk.names}. Their files on the server, settings and access are removed for good.${d.options.guests ? ' Guest links they made keep working until somebody ends them.' : ''}`,
      () =>
        start(
          bulk.run(
            'Deleting',
            x => `${plural(x, 'account')} deleted`,
            u => people.remove(u),
          ),
        ),
    );
  const actions: Item[] = [
    ...(d.options.checksEmail
      ? [
          {
            label: 'Mark email as confirmed',
            run: () => void bulk.run('Saving', x => `${plural(x, 'account')} saved`, confirmEmail(true)),
          },
          {
            label: 'Mark email as not confirmed',
            run: () => void bulk.run('Saving', x => `${plural(x, 'account')} saved`, confirmEmail(false)),
          },
          'line' as const,
        ]
      : []),
    { label: n === 1 ? 'Delete account' : 'Delete accounts', danger: true, run: remove },
  ];

  let body: ReactNode;
  if (!found.length)
    body = (
      <Empty icon={Search} title="Nobody matches">
        <Button
          onClick={() => {
            setQ('');
            setDomain('*');
            setRole('*');
          }}
        >
          Show all accounts
        </Button>
      </Empty>
    );
  else
    body = (
      <table>
        <thead>
          <tr>
            <th className="check">
              <TickAll ids={free.map(u => u._id)} picked={bulk.picked} set={bulk.set} label="Select all accounts" />
            </th>
            <th>Name</th>
            <th>Signed in</th>
            <th className="hide-s">{roles.length ? 'Role' : 'Permissions'}</th>
            {roles.length > 0 && <th className="hide-m">Device groups</th>}
            <th className="hide-m">Two-step sign-in</th>
            {!roles.length && <th className="hide-m">Device groups</th>}
            {view.more && (
              <>
                <th>User groups</th>
                <th>Second steps</th>
                <th>Phone and messaging</th>
                <th>Last sign-in</th>
                <th>Created</th>
                <th>Space for files</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {shown.map(u => (
            <PersonRow key={u._id} u={u} d={d} more={view.more} roles={roles.length > 0} bulk={bulk} />
          ))}
        </tbody>
      </table>
    );
  return (
    <>
      <div className="toolbar">
        <span className="search">
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label="Search accounts"
            placeholder="Search name or email"
            title="Start with name: or email: to look in one place"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </span>
        <Pick
          name="Sort by"
          value={view.sort}
          options={[
            ['online', 'Signed in first'],
            ['name', 'By name'],
            ['last', 'Last here first'],
          ]}
          onChange={sort => setView({ sort })}
        />
        {roles.length > 0 && (
          <Pick
            name="Role"
            value={only}
            options={[
              ['*', 'Every role'],
              ...roles.map(r => [r.g._id, `${r.name} (${d.users.filter(u => inRole(u, r.g._id)).length})`] as const),
              ['-', 'No role'],
            ]}
            onChange={setRole}
          />
        )}
        {d.options.domains.length > 0 && (
          <Pick
            name="Domain"
            value={domain}
            options={[['*', 'All domains'], ...d.options.domains.map(x => [x, domainName(x)] as const)]}
            onChange={setDomain}
          />
        )}
        <span className="grow" />
        <Menu
          align="right"
          label="View"
          className="btn plain icon"
          items={[
            { label: 'More columns', checked: view.more, run: () => setView({ more: !view.more }) },
            { label: `Only the first ${FIRST}`, checked: !view.all, run: () => setView({ all: !view.all }) },
          ]}
        >
          <SlidersHorizontal size={15} aria-hidden />
        </Menu>
      </div>
      <Failures list={bulk.failures} close={bulk.forget} />
      <div className={`panel flush people-list ${view.more ? 'more' : ''} ${roles.length ? 'roles-list' : ''}`}>
        {body}
      </div>
      {found.length > shown.length && (
        <div className="people-rest">
          <Button onClick={() => setView({ all: true })}>Show all {found.length} accounts</Button>
        </div>
      )}
      {d.users.length === 1 && !q && !d.options.external && (
        <Empty icon={UserPlus} title="It is just you so far">
          <p>Make accounts for the people who work with these devices.</p>
          <Button kind="primary" icon={Plus} onClick={() => openDialog(<NewAccountDialog />)}>
            New account
          </Button>
        </Empty>
      )}
      <BulkBar
        what="accounts"
        bulk={bulk}
        items={actions}
        first={
          <>
            <Button kind="quiet" icon={Lock} onClick={lock}>
              Lock
            </Button>
            <Button
              kind="quiet"
              icon={LockOpen}
              onClick={() => void bulk.run('Unlocking', x => `${plural(x, 'account')} unlocked`, setLock(false))}
            >
              Unlock
            </Button>
          </>
        }
      />
    </>
  );
}

function GroupList() {
  const d = usePeople(),
    [q, setQ] = useState(''),
    may = managesGroups(d),
    plain = d.groups.filter(g => !roleOfGroup(g)),
    roles = d.groups.length - plain.length;
  const found = plain.filter(g => `${g.name} ${textOf(g)}`.toLowerCase().includes(q.trim().toLowerCase())).sort(byName),
    free = found.filter(g => mayRemoveGroup(d, g)),
    bulk = useBulk(free, teamWork),
    n = bulk.chosen.length;
  const remove = () =>
    confirmFirst(
      `Delete ${plural(n, 'user group')}?`,
      'Delete',
      `${bulk.names}. The members keep their accounts but lose the access these groups give them.`,
      () => {
        void bulk.run(
          'Deleting',
          x => `${plural(x, 'user group')} deleted`,
          g => people.removeGroup(g),
        );
      },
    );
  if (!plain.length && roles) return null;
  if (!plain.length)
    return (
      <Panel>
        <Empty icon={Users} title="No user groups yet">
          <p>
            A user group gives several people the same access. Add people to it, then give the group access to devices.
          </p>
          {may && (
            <Button kind="primary" icon={Plus} onClick={() => openDialog(<NewGroupDialog />)}>
              New user group
            </Button>
          )}
        </Empty>
      </Panel>
    );
  return (
    <>
      {roles > 0 && (
        <div className="roles-other">
          <h2>Other user groups</h2>
          <p className="muted">Without a role. What they give is set on each device group.</p>
        </div>
      )}
      <div className="toolbar">
        <span className="search">
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label="Search user groups"
            placeholder="Search user groups"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </span>
      </div>
      <Failures list={bulk.failures} close={bulk.forget} />
      <div className="panel flush people-list">
        {!found.length ? (
          <Empty icon={Search} title="No user group matches">
            <Button onClick={() => setQ('')}>Clear search</Button>
          </Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th className="check">
                  <TickAll
                    ids={free.map(g => g._id)}
                    picked={bulk.picked}
                    set={bulk.set}
                    label="Select all user groups"
                  />
                </th>
                <th>Name</th>
                <th>Members</th>
                <th className="hide-s">Device groups</th>
                <th className="hide-m">Single devices</th>
              </tr>
            </thead>
            <tbody>
              {found.map(g => {
                const route = `usergroup-${groupRoute(g._id)}`,
                  from = directoryOf(g.membershipType),
                  under = [d.options.domains.length > 0 && domainName(domainOf(g._id)), textOf(g)]
                    .filter(Boolean)
                    .join(', ');
                return (
                  <tr key={g._id} className={`link ${bulk.picked.has(g._id) ? 'picked' : ''}`} onClick={opens(route)}>
                    <td className="check">
                      {mayRemoveGroup(d, g) && (
                        <input
                          type="checkbox"
                          className="check"
                          aria-label={`Select ${g.name}`}
                          checked={bulk.picked.has(g._id)}
                          onChange={() => bulk.flip(g._id)}
                        />
                      )}
                    </td>
                    <td>
                      <div className="dname">
                        <span className="avatar people-face" aria-hidden>
                          <Users size={14} />
                        </span>
                        <div>
                          <span className="people-name">
                            <a href={`#${route}`}>{g.name}</a>
                            {from && <Tag>From {from}</Tag>}
                          </span>
                          {under && <small className="clip">{under}</small>}
                        </div>
                      </div>
                    </td>
                    <td className="num">{membersOf(d, g).size}</td>
                    <td className="hide-s num">{countLinks(g, 'mesh')}</td>
                    <td className="hide-m num">{countLinks(g, 'node')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <BulkBar
        what="user groups"
        bulk={bulk}
        items={[{ label: 'Clear selection', run: () => bulk.set([]) }]}
        first={
          <Button kind="quiet" onClick={remove}>
            Delete
          </Button>
        }
      />
    </>
  );
}

export function UsersPage({ tab }: { tab?: string }) {
  useRecount();
  const d = usePeople(),
    canPeople = managesPeople(d),
    canGroups = managesGroups(d),
    at = canPeople && (tab !== 'groups' || !canGroups) ? 'people' : 'groups',
    here = Object.values(d.online).filter(Boolean).length,
    roles = rolesIn(d).length;
  if (!canPeople && !canGroups)
    return (
      <div className="page">
        <Empty icon={Users} title="You do not manage accounts">
          <p>Ask an administrator if you need to.</p>
        </Empty>
      </div>
    );
  const items: Item[] = [
    { label: 'Message everyone', icon: Megaphone, run: () => openDialog(<BroadcastDialog />) },
    ...(d.options.external
      ? []
      : [{ label: 'Create accounts from a file', icon: FileUp, run: () => openDialog(<BatchDialog />) }]),
    'line',
    { label: 'Download as CSV', icon: Download, run: () => download(d, 'csv') },
    { label: 'Download as JSON', icon: Download, run: () => download(d, 'json') },
  ];
  return (
    <div className="page people-page">
      <PageHead
        page={at === 'people' ? 'users' : 'users-groups'}
        title={at === 'people' ? 'Users' : 'Roles and groups'}
        sub={
          at === 'people'
            ? `${plural(d.users.length, 'account')}, ${here} signed in now`
            : [roles && plural(roles, 'role'), plural(d.groups.length - roles, 'user group')].filter(Boolean).join(', ')
        }
      >
        {at === 'people' && (
          <Menu align="right" label="More" className="btn plain icon" items={items}>
            <MoreHorizontal size={16} aria-hidden />
          </Menu>
        )}
        {at === 'people'
          ? !d.options.external &&
            d.users.length > 1 && (
              <Button kind="primary" icon={Plus} onClick={() => openDialog(<NewAccountDialog />)}>
                New account
              </Button>
            )
          : canGroups &&
            d.groups.length > 0 && (
              <Button kind={roles ? 'plain' : 'primary'} icon={Plus} onClick={() => openDialog(<NewGroupDialog />)}>
                New user group
              </Button>
            )}
        {at === 'groups' && roles > 0 && mayManage(d) && (
          <Button kind="primary" icon={Plus} onClick={() => openDialog(<NewRoleDialog />)}>
            New role
          </Button>
        )}
      </PageHead>
      {canPeople && canGroups && (
        <div className="people-tabs">
          <Tabs
            label="Accounts and user groups"
            tabs={[
              { id: 'people', label: 'People' },
              { id: 'groups', label: 'Roles and groups' },
            ]}
            value={at}
            onChange={t => go(t === 'groups' ? 'users-groups' : 'users')}
          />
        </div>
      )}
      {at === 'people' ? (
        <PeopleList />
      ) : (
        <>
          <RolesPanel />
          <GroupList />
        </>
      )}
    </div>
  );
}
