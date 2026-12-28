import { useState } from 'react';
import { plural } from '../../format.ts';
import { go, toast } from '../../store.ts';
import { confirmFirst, Dialog, Field } from '../../ui/kit.tsx';
import { groupRoute, groupsOf, nameOf, type Account, type PeopleData, type UserGroup } from '../people/api.ts';
import { done, fail, Picker, PickOne, usePeople } from '../people/bits.tsx';
import { listWords, someOf } from '../people/words.ts';
import {
  allowedFrom,
  descWith,
  domainPlaces,
  gapsOf,
  mayAssign,
  mayWords,
  peopleIn,
  placesOf,
  roleOfGroup,
  rolesFor,
  rolesIn,
  shortWords,
  STARTS,
  textOf,
  type Allowed,
  type Gap,
  type Role,
} from './api.ts';
import { assign, copyOf, create, givePlace, remove, repair, save, unassign } from './work.ts';
import { gapWords, whereWords, small } from './words.ts';

export const NOTHING = 'Nothing yet';
/** Differences between the server and a group, one line each. */
export const Gaps = ({ list, u }: { list: Gap[]; u?: Account }) => (
  <ul className="roles-gaps">
    {list.map((g, i) => {
      const [what, now, then] = gapWords(g, u);
      return (
        <li key={i}>
          <b>{what}</b>
          <span>
            Now: {now}. <br />
            Then: {then}.
          </span>
        </li>
      );
    })}
  </ul>
);

export function askRemove(d: PeopleData, r: Role, then?: () => void) {
  const n = peopleIn(d, r).length;
  confirmFirst(
    `Delete ${r.name}?`,
    'Delete group',
    `${n ? `${plural(n, 'person', 'people')} ${n === 1 ? 'loses' : 'lose'} what this group gives them, and every permission on the server. ` : ''}The accounts stay.`,
    () => done(remove(r).then(then), 'Group deleted'),
  );
}

/** Puts somebody into a group, another one, or none. */
export function RoleDialog({ u }: { u: Account }) {
  const d = usePeople(),
    now = rolesFor(d, u),
    roles = rolesIn(d).filter(r => mayAssign(d, u, r) || now.some(m => m.g._id === r.g._id)),
    [id, setId] = useState(now[0]?.g._id ?? ''),
    to = roles.find(r => r.g._id === id),
    gaps = to ? gapsOf(d, u, to) : [],
    others = groupsOf(d, u._id).filter(g => !roleOfGroup(g)),
    name = nameOf(u);
  const run = async () => {
    if (to) {
      if (!mayAssign(d, u, to)) fail('Nobody can change their own rights. Ask another administrator.');
      await assign(u, to);
    } else if (!now.length) fail('Choose a group.');
    else for (const r of now) await unassign(u, r);
  };
  return (
    <Dialog
      title={`Group of ${name}`}
      ok={to || !now.length ? 'Save' : 'Take out of the group'}
      onOk={() => done(run(), to ? `${name} is in ${to.name} now` : `${name} is in no group now`)}
    >
      <PickOne
        label={`Search ${plural(roles.length, 'group')}`}
        none="There is no group yet."
        items={[
          ...roles.map(r => ({ id: r.g._id, name: r.name, hint: shortWords(r) || NOTHING })),
          ...(now.length && u._id !== d.me._id ? [{ id: '', name: 'No group', hint: 'No permissions' }] : []),
        ]}
        value={id}
        onChange={setId}
      />
      {to ? (
        <>
          <dl className="facts">
            <div>
              <dt>May use</dt>
              <dd>{mayWords(to) || NOTHING}</dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>{whereWords(d, to)}</dd>
            </div>
          </dl>
          {to.all && (
            <div className="callout warn" role="note">
              <div>{name} can then do everything on this server, also change and delete other administrators.</div>
            </div>
          )}
          {gaps.length > 0 && (
            <details className="roles-what">
              <summary>{plural(gaps.length, 'change')} on the server</summary>
              <Gaps list={gaps} u={u} />
            </details>
          )}
        </>
      ) : (
        now.length > 0 && (
          <p className="muted">
            They lose what the group gives them, and every permission on the server. Device groups they were given
            themselves stay, with the same limits.
          </p>
        )
      )}
      {others.length > 0 && (
        <p className="muted">
          They stay in {listWords(others.map(g => g.name))}, where rights are set by hand. Limits of all their groups
          count together.
        </p>
      )}
    </Dialog>
  );
}

/** More device groups for one person. */
export function GivePlacesDialog({ u, r }: { u: Account; r: Role }) {
  const d = usePeople(),
    [ids, setIds] = useState<string[]>([]),
    open = domainPlaces(d, r).filter(p => !p.links?.[u._id] && !p.links?.[r.g._id]);
  const run = async () => {
    if (!ids.length) fail('Choose at least one device group.');
    for (const p of open.filter(x => ids.includes(x._id))) await givePlace(u, r, p);
  };
  return (
    <Dialog
      title={`Device groups for ${nameOf(u)}`}
      ok="Give access"
      onOk={() => done(run(), `Saved for ${nameOf(u)}`)}
    >
      <p className="muted">
        There they may use what the group {r.name} allows: {small(mayWords(r, 'devices') || NOTHING)}.
      </p>
      <Picker
        label="Search device groups"
        none="They have every device group already."
        items={open.map(p => ({ id: p._id, name: p.name }))}
        picked={ids}
        onChange={setIds}
      />
    </Dialog>
  );
}

const routeOf = (g: UserGroup) => `usergroup-${groupRoute(g._id)}`;
/** A new group, or one with rights set by hand that gets permissions, with the people who are in it. */
export function NewRoleDialog({ from }: { from?: UserGroup }) {
  const d = usePeople(),
    first = from && placesOf(d, from)[0]?.links?.[from._id]?.rights,
    [name, setName] = useState(''),
    [text, setText] = useState(''),
    [id, setId] = useState(from ? 'now' : 'desktop');
  const starts: { id: string; name: string; text: string; allowed: Allowed }[] = [
    ...(from
      ? [
          {
            id: 'now',
            name: 'As it is now',
            text: first === undefined ? 'It has no device groups yet, so nothing is allowed' : '',
            allowed: allowedFrom(first ?? 0),
          },
        ]
      : []),
    ...STARTS.map(s => ({ ...s, allowed: { all: !!s.all, every: !!s.all, may: s.may } })),
  ];
  const { allowed } = starts.find(s => s.id === id)!,
    // Only what the dialog shows is announced: these are permissions in the making, not ones the server knows.
    role = from && { ...allowed, g: from, name: from.name, text: textOf(from) },
    inside = role ? peopleIn(d, role) : [],
    own = inside.some(u => u._id === d.me._id && !allowed.all);
  const run = async () => {
    if (!from) {
      if (!name.trim()) fail('Enter a name.');
      if (descWith(text, allowed).length > 1024) fail('The description is too long for the server.');
      const r = await create(name, text, allowed);
      toast(`Group ${r.name} made`, 'ok');
      go(routeOf(r.g));
      return;
    }
    if (own) fail('You are in this group, and nobody can change their own rights. Leave it first.');
    if (!(await save(from, { text: textOf(from), allowed }))) toast(`${from.name} has its own permissions now`, 'ok');
  };
  return (
    <Dialog
      title={from ? `Permissions for ${from.name}` : 'New group'}
      ok={from ? 'Set permissions' : 'Create group'}
      onOk={run}
    >
      {!from && (
        <>
          <Field label="Name">
            <input required maxLength={64} autoComplete="off" value={name} onChange={e => setName(e.target.value)} />
          </Field>
          <Field label="Description (optional)">
            <input maxLength={400} autoComplete="off" value={text} onChange={e => setText(e.target.value)} />
          </Field>
        </>
      )}
      <fieldset className="roles-starts">
        <legend>Start with</legend>
        {starts.map(s => (
          <label key={s.id}>
            <input type="radio" name="start" checked={s.id === id} onChange={() => setId(s.id)} />
            <span>
              <b>{s.name}</b>
              <small>{s.text || mayWords(s.allowed) || NOTHING}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="muted">
        {from
          ? 'You can switch every permission on or off afterwards.'
          : 'Next you switch single permissions on or off, choose device groups and add members.'}
      </p>
      {from && (
        <div className="callout" role="note">
          <div>
            {inside.length ? (
              <>
                <b>{someOf(inside.map(nameOf))}</b> {inside.length === 1 ? 'gets' : 'get'} these permissions, on the
                server too. What was set for them by hand is replaced, and they leave any other group with permissions.
              </>
            ) : (
              'Nobody is in this group, so nobody is affected yet.'
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
export function CopyRoleDialog({ r }: { r: Role }) {
  const [name, setName] = useState(`${r.name} copy`.slice(0, 64));
  const run = async () => {
    if (!name.trim()) fail('Enter a name.');
    const made = await copyOf(r, name);
    toast(`Group ${made.name} made`, 'ok');
    go(routeOf(made.g));
  };
  return (
    <Dialog title={`Copy ${r.name}`} ok="Create group" onOk={run}>
      <Field label="Name">
        <input required maxLength={64} autoComplete="off" value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <p className="muted">The copy has the same permissions and device groups, and no members.</p>
    </Dialog>
  );
}
export function EditRoleDialog({ r }: { r: Role }) {
  const [name, setName] = useState(r.name),
    [text, setText] = useState(r.text);
  const run = async () => {
    if (!name.trim()) fail('Enter a name.');
    const bad = await save(r.g, { name, text, allowed: r });
    if (!bad) toast('Group saved', 'ok');
  };
  return (
    <Dialog title={`Edit ${r.name}`} ok="Save" onOk={run}>
      <Field label="Name">
        <input required maxLength={64} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label="Description">
        <textarea rows={3} maxLength={400} value={text} onChange={e => setText(e.target.value)} />
      </Field>
    </Dialog>
  );
}
/** Everything that is not as the groups say, before it is set right. */
export function RepairDialog({ list }: { list: { r: Role; people: { u: Account; gaps: Gap[] }[]; groups: Gap[] }[] }) {
  return (
    <Dialog
      title="Set rights as the groups say"
      ok="Set them"
      wide
      onOk={async () => {
        if (!(await repair(list.map(x => x.r)))) toast('All rights are as the groups say', 'ok');
      }}
    >
      {list.map(({ r, people, groups }) => (
        <section key={r.g._id} className="roles-repair">
          <h3>{r.name}</h3>
          {people.map(({ u, gaps }) => (
            <div key={u._id}>
              <p>{nameOf(u)}</p>
              <Gaps list={gaps} u={u} />
            </div>
          ))}
          {groups.length > 0 && (
            <div>
              <p>Everybody in this group</p>
              <Gaps list={groups} />
            </div>
          )}
        </section>
      ))}
    </Dialog>
  );
}
