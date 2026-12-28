import { useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight, Folder, Monitor, Plus, Search, Users } from 'lucide-react';
import { plural } from '../../format.ts';
import { RIGHT } from '../../live/core.ts';
import { openDialog } from '../../store.ts';
import { Button, confirmFirst, Dialog, Panel, Tag } from '../../ui/kit.tsx';
import { RightsFields, rightsWords, settle, sideEffects, startRights, within } from '../../ui/rights.tsx';
import { mayAssign, mayManage, roleOfGroup, rolesFor, rolesIn, textOf, type Role } from '../roles/api.ts';
import { RoleDialog } from '../roles/dialogs.tsx';
import { assign, unassign } from '../roles/work.ts';
import { people } from './index.ts';
import {
  domainOf,
  FULL,
  groupRoute,
  groupsOf,
  managesGroups,
  mayFill,
  membersOf,
  nameOf,
  shortId,
  userRoute,
  type Account,
  type GuestShare,
  type On,
  type PeopleData,
  type Place,
  type UserGroup,
} from './api.ts';
import { done, Face, fail, Picker, useLoad, usePeople, Waiting } from './bits.tsx';
import { listWords, someOf } from './words.ts';

/* What an account or a user group can reach. */
const LIMITS =
  RIGHT.viewOnly |
  RIGHT.limitedInput |
  RIGHT.noDesktop |
  RIGHT.noTerminal |
  RIGHT.noFiles |
  RIGHT.noRegistry |
  RIGHT.noSoftware |
  RIGHT.noAmt |
  RIGHT.limitEvents;
const ON_DEVICE = ~(RIGHT.editGroup | RIGHT.manageUsers | RIGHT.manageDevices);
/** The signed-in account's own rights there. They are the most it can give. */
const mineOn = (on: On, id: string) => people.rights(on, id) >>> 0;
const sameDomain = (a: string, b: string) => domainOf(a) === domainOf(b);
/** Devices can share a name, so their group is shown with it. */
const meshName = (d: PeopleData, p: Place) => d.meshes.find(m => m._id === p.meshid)?.name;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true });

/** The server lets nobody change their own entry on a device group, and only full rights may touch full rights or lift limits. */
const mayEditLink = (on: On, place: string, who: string, me: string, rights: number) => {
  const mine = mineOn(on, place);
  return (
    (mine & RIGHT.manageUsers) !== 0 && (on === 'device' || who !== me) && (mine === FULL || rights >>> 0 !== FULL)
  );
};
const mayRemoveLink = (on: On, place: string, who: string, me: string, rights: number) =>
  mayEditLink(on, place, who, me, rights) && (mineOn(on, place) === FULL || !(rights & LIMITS));

export function Row({
  icon,
  name,
  href,
  tags,
  text,
  children,
}: {
  icon: ReactNode;
  name: string;
  href?: string;
  tags?: ReactNode;
  text?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="people-row">
      {icon}
      <div>
        <span className="people-name">
          {href ? <a href={href}>{name}</a> : <b>{name}</b>}
          {tags}
        </span>
        {text && <small>{text}</small>}
      </div>
      {children && <span className="people-acts">{children}</span>}
    </div>
  );
}
const Sign = ({ icon: Icon }: { icon: typeof Users }) => (
  <span className="avatar" aria-hidden>
    <Icon size={14} />
  </span>
);
const kinds = {
  group: { icon: Folder, one: 'device group', route: 'group' },
  device: { icon: Monitor, one: 'device', route: 'device' },
} as const;

/** Some lists are long. The rest comes when asked for. */
function Long<T>({ items, row, first = 10 }: { items: T[]; row: (x: T) => ReactNode; first?: number }) {
  const [all, setAll] = useState(false),
    rest = items.length - first;
  return (
    <>
      {(all ? items : items.slice(0, first)).map(row)}
      {!all && rest > 0 && (
        <Button kind="quiet" onClick={() => setAll(true)}>
          Show {rest} more
        </Button>
      )}
    </>
  );
}

/** User groups whose own settings, asking the user and recording, stop counting for an account that gets a link of its own there. The server only looks at them for people who have none. */
function silenced(d: PeopleData, u: Account, on: On, p: Place): UserGroup[] {
  const mesh = d.meshes.find(m => m._id === (on === 'group' ? p._id : p.meshid));
  if (mesh?.links?.[u._id]) return [];
  const reaches = (t: string) =>
    p.links?.[t] ||
    mesh?.links?.[t] ||
    (on === 'group' && d.nodes.some(n => n.meshid === p._id && n.links?.[t] && !n.links?.[u._id]));
  return groupsOf(d, u._id).filter(
    t => reaches(t._id) && (!managesGroups(d) || t.consent || (d.options.recordGroups && (t.flags ?? 0) & 2)),
  );
}
function GiveDialog({ who, on }: { who: Account | UserGroup; on: On }) {
  const d = usePeople(),
    kind = kinds[on],
    [picked, setPicked] = useState<string[]>([]),
    [rights, setRights] = useState(() => startRights(FULL)),
    [agreed, setAgreed] = useState(''),
    all = on === 'group' ? d.meshes : d.nodes;
  const places = all
      .filter(p => sameDomain(p._id, who._id) && !p.links?.[who._id] && mineOn(on, p._id) & RIGHT.manageUsers)
      .sort(byName),
    nameAt = (id: string) => all.find(p => p._id === id)?.name ?? 'This one';
  // Several places at once: only what may be given on all of them. What is saved is what is ticked, nothing that was hidden meanwhile.
  const mine = picked.reduce((most, id) => (mineOn(on, id) === FULL ? most : most & mineOn(on, id)), FULL) >>> 0,
    value = settle(rights & (mine | LIMITS) & (on === 'device' ? ON_DEVICE : FULL)),
    chosen = within(value, mine);
  const plan = picked.map(id => ({ id, rights: within(chosen, mineOn(on, id)) })),
    tighter = plan.filter(p => p.rights !== chosen),
    extra = tighter.reduce((a, p) => a | (p.rights & ~chosen), 0);
  const quiet = who._id.startsWith('ugrp/')
      ? []
      : [
          ...new Set(
            picked
              .flatMap(id => {
                const p = all.find(x => x._id === id);
                return p ? silenced(d, who as Account, on, p) : [];
              })
              .map(t => t.name),
          ),
        ],
    sure = managesGroups(d),
    about = quiet.join('\n'); // a yes counts for the user groups it was given for
  const save = async () => {
    if (!picked.length) fail(`Choose at least one ${kind.one}.`);
    if (quiet.length && sure && agreed !== about)
      fail('Tick the box first, or put the account in a user group instead.');
    for (const [i, p] of plan.entries()) {
      try {
        await people.give(on, p.id, who, p.rights);
      } catch (e) {
        setPicked(picked.slice(i)); // what is saved leaves the list, the rest can be tried again
        fail(`${nameAt(p.id)}: ${(e as Error).message}${i ? ` ${plural(i, 'other')} saved.` : ''}`);
      }
    }
  };
  return (
    <Dialog
      wide
      title={`Give ${nameOf(who)} access`}
      ok={picked.length > 1 ? `Give access to ${picked.length}` : 'Give access'}
      onOk={() => done(save(), 'Access saved')}
    >
      {quiet.length > 0 && (
        <div className="people-warn" role="note">
          {sure ? (
            <p>
              With access of their own, what <b>{listWords(quiet)}</b> {quiet.length === 1 ? 'sets' : 'set'} for asking
              the user and recording no longer applies to {nameOf(who)} there.
            </p>
          ) : (
            <p>
              If <b>{listWords(quiet)}</b> {quiet.length === 1 ? 'asks' : 'ask'} the user or{' '}
              {quiet.length === 1 ? 'records' : 'record'} sessions, that no longer applies to {nameOf(who)} once they
              have access of their own.
            </p>
          )}
          {sure && (
            <label className="people-agree">
              <input
                type="checkbox"
                checked={agreed === about}
                onChange={e => setAgreed(e.target.checked ? about : '')}
              />
              Give access anyway
            </label>
          )}
        </div>
      )}
      <div className="people-split">
        <Picker
          label={`Search ${kind.one}s`}
          none={`There is no other ${kind.one} you can give access to.`}
          picked={picked}
          onChange={setPicked}
          find={on === 'device' && d.paged ? q => people.findDevices(q) : undefined}
          items={places.map(p => ({
            id: p._id,
            name: p.name,
            hint:
              on === 'device' ? [meshName(d, p), p.conn ? 'online' : 'offline'].filter(Boolean).join(', ') : undefined,
          }))}
        />
        <div className="stack">
          <RightsFields value={value} onChange={setRights} on={on} mine={mine} />
          {extra !== 0 && (
            <p className="muted">
              Your own limits are added on {listWords(tighter.map(p => nameAt(p.id)))}: {rightsWords(extra, on)}.
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
function EditLinkDialog({ who, on, place, was }: { who: Account | UserGroup; on: On; place: Place; was: number }) {
  const mine = mineOn(on, place._id),
    [rights, setRights] = useState(() => within(was, mine, was)),
    [agreed, setAgreed] = useState(false);
  // The server drops every right this account does not hold, whatever is chosen here. That needs a yes first.
  const { lost, added } = sideEffects(was, mine),
    name = nameOf(who);
  const save = async () => {
    if ((lost || added) && !agreed) fail('Tick the box first, or ask somebody with full rights to make this change.');
    await done(
      people.give(on, place._id, who, within(on === 'device' ? rights & ON_DEVICE : rights, mine, was), was),
      'Rights saved',
    );
  };
  return (
    <Dialog wide title={`${name} on ${place.name}`} ok="Save" onOk={save}>
      {(lost || added) > 0 && (
        <div className="people-warn" role="note">
          {lost > 0 && (
            <p>
              You do not have every right {name} has, and you cannot pass on what you do not have. Saving takes away:{' '}
              <b>{rightsWords(lost, on) || 'rights this page has no name for'}</b>.
            </p>
          )}
          {added > 0 && (
            <p>
              Your own limits are added: <b>{rightsWords(added, on)}</b>.
            </p>
          )}
          <label className="people-agree">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
            Save this for {name} anyway
          </label>
        </div>
      )}
      <RightsFields value={rights} onChange={setRights} on={on} mine={mine} was={was} />
    </Dialog>
  );
}

/** Device groups or devices, with the rights on each. For an account also the ones it reaches through a user group. */
export function ReachPanel({ who, on }: { who: Account | UserGroup; on: On }) {
  const d = usePeople(),
    kind = kinds[on],
    me = d.me._id,
    isGroup = who._id.startsWith('ugrp/'),
    places = [...(on === 'group' ? d.meshes : d.nodes)].sort(byName);
  const teams = isGroup ? [] : groupsOf(d, who._id);
  const rows = places.flatMap(p => {
    const own = p.links?.[who._id],
      through = teams.filter(t => p.links?.[t._id]);
    return [
      ...(own ? [{ p, rights: own.rights, team: undefined as UserGroup | undefined }] : []),
      ...through.map(team => ({ p, rights: p.links![team._id]!.rights, team: team as UserGroup | undefined })),
    ];
  });
  const linksOf = (x: Account | UserGroup) =>
      Object.keys(x.links ?? {}).filter(l => l.startsWith(on === 'group' ? 'mesh/' : 'node/')),
    unseen = linksOf(who).filter(l => !places.some(p => p._id === l)).length;
  // While the server hands out the device list in pages, the devices linked here are asked for one by one.
  const wanted = on === 'device' && d.paged ? [...new Set([who, ...teams].flatMap(linksOf))].sort() : [],
    far = useLoad(() => people.readFar(wanted), wanted.join());
  const mayAdd =
    places.some(p => sameDomain(p._id, who._id) && mineOn(on, p._id) & RIGHT.manageUsers) &&
    !(on === 'group' && who._id === me);
  const remove = (p: Place) =>
    confirmFirst(
      `Remove access to ${p.name}?`,
      'Remove',
      isGroup ? 'The members lose what this group gives them there.' : 'They keep what a group gives them.',
      () => done(people.take(on, p._id, who), 'Access removed'),
    );
  const title = on === 'group' ? 'Device groups' : 'Single devices';
  return (
    <Panel
      title={title}
      action={
        mayAdd ? (
          <Button
            kind="quiet"
            icon={Plus}
            aria-label={`Add ${kind.one}`}
            onClick={() => openDialog(<GiveDialog who={who} on={on} />)}
          >
            Add
          </Button>
        ) : undefined
      }
    >
      <Long
        items={rows}
        row={({ p, rights, team }) => (
          <Row
            key={p._id + (team?._id ?? '')}
            icon={<Sign icon={kind.icon} />}
            name={p.name}
            href={`#${kind.route}-${shortId(p._id)}`}
            text={rightsWords(rights, on)}
            tags={
              <>
                {on === 'device' && meshName(d, p) && <Tag>{meshName(d, p)}</Tag>}
                {team && <Tag>Through {team.name}</Tag>}
              </>
            }
          >
            {!team && mayEditLink(on, p._id, who._id, me, rights) && (
              <Button
                kind="quiet"
                aria-label={`Edit rights on ${p.name}`}
                onClick={() => openDialog(<EditLinkDialog who={who} on={on} place={p} was={rights >>> 0} />)}
              >
                Edit
              </Button>
            )}
            {!team && mayRemoveLink(on, p._id, who._id, me, rights) && (
              <Button kind="quiet" aria-label={`Remove access to ${p.name}`} onClick={() => remove(p)}>
                Remove
              </Button>
            )}
          </Row>
        )}
      />
      {unseen > 0 && wanted.length > 0 && (far.busy || far.error) ? (
        <Waiting error={far.error} />
      ) : (
        <>
          {!rows.length && !unseen && (
            <p className="muted">
              {on === 'group'
                ? isGroup
                  ? 'This group gives no access to device groups yet.'
                  : 'No access to device groups yet. Add one here, or put the account in a group.'
                : 'No single devices. Those are only needed for access outside a device group.'}
            </p>
          )}
          {unseen > 0 && (
            <p className="muted people-more">{plural(unseen, `more ${kind.one}`)} that you cannot see yourself.</p>
          )}
        </>
      )}
    </Panel>
  );
}

function JoinDialog({ u }: { u: Account }) {
  const d = usePeople(),
    [picked, setPicked] = useState<string[]>([]),
    open = d.groups
      // A group with permissions replaces the one somebody is in. It is chosen in its own dialog.
      .filter(g => mayFill(d, g) && sameDomain(g._id, u._id) && !roleOfGroup(g) && !groupsOf(d, u._id).includes(g))
      .sort(byName);
  const save = async () => {
    if (!picked.length) fail('Choose at least one group.');
    for (const [i, id] of picked.entries()) {
      const g = open.find(x => x._id === id);
      try {
        if (!g) fail('This group no longer exists.');
        else if (!(await people.addMembers(g, [u])).added) fail('The server did not add this account.');
      } catch (e) {
        setPicked(picked.slice(i));
        fail(`${g ? `${g.name}: ` : ''}${(e as Error).message}${i ? ` Added to ${plural(i, 'other')}.` : ''}`);
      }
    }
  };
  return (
    <Dialog title={`Add ${nameOf(u)} to groups`} ok="Add" onOk={() => done(save(), 'Added')}>
      {rolesIn(d).length > 0 && (
        <p className="muted">
          In these groups rights are set by hand, and somebody can be in several of them. Limits of all their groups
          count together.
        </p>
      )}
      <Picker
        label="Search groups"
        none="There is no other group with rights set by hand."
        items={open.map(g => ({ id: g._id, name: g.name, hint: textOf(g) }))}
        picked={picked}
        onChange={setPicked}
      />
    </Dialog>
  );
}
const leave = (g: UserGroup, u: Account, role?: Role) =>
  confirmFirst(
    `Remove ${nameOf(u)} from ${g.name}?`,
    'Remove',
    role
      ? 'They lose what this group gives them, and every permission on the server. Device groups they were given themselves stay, with the same limits.'
      : 'They lose the access this group gives them.',
    () => done(role ? unassign(u, role) : people.removeMember(g, u), 'Removed'),
  );

/** The groups an account is in. */
export function MembershipPanel({ u }: { u: Account }) {
  const d = usePeople(),
    mine = groupsOf(d, u._id).sort(byName),
    can = managesGroups(d);
  return (
    <Panel
      title="Groups"
      action={
        can && d.groups.some(g => mayFill(d, g) && !roleOfGroup(g)) ? (
          <Button kind="quiet" icon={Plus} aria-label="Add to a group" onClick={() => openDialog(<JoinDialog u={u} />)}>
            Add
          </Button>
        ) : undefined
      }
    >
      <Long
        items={mine}
        row={g => (
          <Row
            key={g._id}
            icon={<Sign icon={Users} />}
            name={g.name}
            href={can ? `#usergroup-${groupRoute(g._id)}` : undefined}
            text={textOf(g)}
            tags={!roleOfGroup(g) && <Tag>Rights set by hand</Tag>}
          >
            {roleOfGroup(g) && rolesIn(d).some(r => mayAssign(d, u, r)) && (
              <Button
                kind="quiet"
                aria-label={`Change the group ${g.name}`}
                onClick={() => openDialog(<RoleDialog u={u} />)}
              >
                Change
              </Button>
            )}
            {mayFill(d, g) && !roleOfGroup(g) && (
              <Button kind="quiet" aria-label={`Remove from ${g.name}`} onClick={() => leave(g, u)}>
                Remove
              </Button>
            )}
          </Row>
        )}
      />
      {!mine.length && <p className="muted">Not in a group.</p>}
    </Panel>
  );
}

function AddMembersDialog({ g, role }: { g: UserGroup; role?: Role }) {
  const d = usePeople(),
    [seen] = useState(d.users),
    [picked, setPicked] = useState<string[]>([]),
    already = membersOf(d, g),
    open = d.users
      .filter(u => sameDomain(u._id, g._id) && !already.has(u._id) && (!role || mayAssign(d, u, role)))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const leaves = (u: Account) => {
    const [old] = rolesFor(d, u);
    return old && `moves here from ${old.name}`;
  };
  const save = async () => {
    if (!picked.length) fail('Choose or type at least one account.');
    if (role) {
      for (const [i, id] of picked.entries()) {
        const u = d.users.find(x => x._id === id || x.name === id);
        try {
          if (!u) fail('No account has this username.');
          else if (!mayAssign(d, u, role))
            fail('Only a full administrator can add people here, and nobody themselves.');
          else await assign(u, role);
        } catch (e) {
          setPicked(picked.slice(i));
          fail(`${u ? nameOf(u) : id}: ${(e as Error).message}`);
        }
      }
      return;
    }
    const r = await people.addMembers(
      g,
      picked.map(id => seen.find(u => u._id === id) ?? d.users.find(u => u._id === id) ?? id),
    );
    if (r.failed)
      fail(
        r.added
          ? `${plural(r.added, 'account')} added. ${r.failed} not found: check the usernames.`
          : 'No account has this username.',
      );
  };
  return (
    <Dialog
      title={`Add members to ${g.name}`}
      ok={picked.length > 1 ? `Add ${picked.length}` : 'Add'}
      onOk={() => done(save(), 'Members added')}
    >
      <Picker
        typed
        label={d.users.length ? 'Search, or type usernames with commas' : 'Type usernames, separated by commas'}
        none={
          d.users.length
            ? 'Everybody is in this group already.'
            : 'You cannot see the list of accounts. Type usernames to add them.'
        }
        items={open.map(u => ({
          id: u._id,
          name: nameOf(u),
          hint: [u.name !== nameOf(u) && u.name, u.email, role && leaves(u)].filter(Boolean).join(', '),
        }))}
        picked={picked}
        onChange={setPicked}
      />
      {role && <p className="muted">Everybody is in one group with permissions, so they leave the one they are in.</p>}
    </Dialog>
  );
}
export function MembersPanel({ g, role }: { g: UserGroup; role?: Role }) {
  const d = usePeople(),
    [q, setQ] = useState(''),
    can = mayFill(d, g) && (!role || mayManage(d)),
    list = [...membersOf(d, g)]
      .map(id => d.users.find(u => u._id === id) ?? ({ _id: id, name: shortId(id) } as Account))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b))),
    known = (u: Account) => d.users.includes(u),
    found = list.filter(u =>
      `${u.name} ${u.realname ?? ''} ${u.email ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()),
    );
  return (
    <Panel
      title={list.length ? `Members (${list.length})` : 'Members'}
      action={
        can ? (
          <Button
            kind="quiet"
            icon={Plus}
            aria-label="Add members"
            onClick={() => openDialog(<AddMembersDialog g={g} role={role} />)}
          >
            Add
          </Button>
        ) : undefined
      }
    >
      {list.length > 10 && (
        <span className="search people-find">
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label="Search members"
            placeholder="Search members"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </span>
      )}
      <Long
        items={found}
        first={50}
        row={u => (
          <Row
            key={u._id}
            icon={<Face u={u} />}
            name={nameOf(u)}
            href={known(u) ? `#user-${userRoute(d, u._id)}` : undefined}
            text={[u.name !== nameOf(u) && u.name, u.email].filter(Boolean).join(', ')}
            tags={
              <>
                {u._id === d.me._id && <Tag>You</Tag>}
                {d.online[u._id] > 0 && <Tag tone="ok">Signed in</Tag>}
              </>
            }
          >
            {can && (!role || (known(u) && u._id !== d.me._id)) && (
              <Button kind="quiet" aria-label={`Remove ${nameOf(u)}`} onClick={() => leave(g, u, role)}>
                Remove
              </Button>
            )}
          </Row>
        )}
      />
      {list.length > 0 && !found.length && <p className="muted">Nobody matches.</p>}
      {!list.length && (
        <p className="muted">
          Nobody is in this group yet.{g.membershipType ? ' Members come from the directory.' : ''}
        </p>
      )}
    </Panel>
  );
}

/** Guest links the account made. Shown for the devices the signed-in account can see. */
export function SharesPanel({ u }: { u: Account }) {
  const { value, error, busy, reload } = useLoad(() => people.shares(u));
  // Several things happen at once when a link changes. One look afterwards is enough.
  useEffect(() => {
    let later: ReturnType<typeof setTimeout>;
    const stop = people.onShares(() => {
      clearTimeout(later);
      later = setTimeout(reload, 400);
    });
    return () => {
      clearTimeout(later);
      stop();
    };
  }, []);
  const mayEnd = (s: GuestShare) => {
    const r = mineOn('device', s.node),
      needs = RIGHT.remote | RIGHT.guestSharing;
    return r === FULL || ((r & needs) === needs && !(r & RIGHT.limitedInput));
  };
  const end = (s: GuestShare) =>
    confirmFirst(`End the guest link for ${s.guest}?`, 'End link', 'The link stops working at once.', () =>
      done(people.endShare(s).finally(reload), 'Guest link ended'),
    );
  return (
    <Panel
      title="Guest links"
      action={
        value ? (
          <Button kind="quiet" disabled={busy} onClick={reload}>
            Refresh
          </Button>
        ) : undefined
      }
    >
      {!value ? (
        <Waiting error={error} />
      ) : (
        <>
          <Long
            items={value.shares}
            row={s => (
              <Row
                key={s.node + s.id}
                icon={<Sign icon={ArrowUpRight} />}
                name={s.guest}
                tags={s.notes.map(n => (
                  <Tag key={n}>{n}</Tag>
                ))}
                text={
                  <>
                    {s.what} on <a href={`#device-${shortId(s.node)}`}>{s.device}</a>. {s.when}
                  </>
                }
              >
                {mayEnd(s) && (
                  <Button kind="quiet" aria-label={`End the link for ${s.guest}`} onClick={() => end(s)}>
                    End
                  </Button>
                )}
              </Row>
            )}
          />
          {!value.shares.length && !value.unread.length && (
            <p className="muted">No guest links made by this account.</p>
          )}
          {value.unread.length > 0 && (
            <p className="muted people-more">
              {value.shares.length ? 'There may be more' : 'None found'}. The server did not show you the links on{' '}
              {someOf(value.unread, 4)}.
            </p>
          )}
          {error && (
            <p className="failed" role="alert">
              This may be out of date. {error}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
