import { useState } from 'react';
import { plural } from '../../format.ts';
import { toast } from '../../store.ts';
import { confirmFirst, Dialog, Field, Segmented } from '../../ui/kit.tsx';
import { nameOf, type Account, type PeopleData, type UserGroup } from '../people/api.ts';
import { Choice, done, fail, Picker, usePeople } from '../people/bits.tsx';
import { someOf } from '../people/words.ts';
import {
  allowedFrom,
  descWith,
  domainPlaces,
  gapsOf,
  mayAssign,
  mayWords,
  peopleIn,
  placesOf,
  rolesFor,
  rolesIn,
  STARTS,
  textOf,
  type Allowed,
  type Gap,
  type Role,
} from './api.ts';
import { assign, create, givePlace, remove, repair, save, setPlaces, unassign } from './work.ts';
import { gapWords, whereWords, small } from './words.ts';

export const NOTHING = 'Nothing yet';
/** Differences between the server and a role, one line each. */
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
    'Delete role',
    `${n ? `${plural(n, 'person', 'people')} ${n === 1 ? 'loses' : 'lose'} what this role gives them, and every permission on the server. ` : ''}The accounts stay.`,
    () => done(remove(r).then(then), 'Role deleted'),
  );
}

/** Gives somebody a role, another one, or none. */
export function RoleDialog({ u, start }: { u: Account; start?: string }) {
  const d = usePeople(),
    roles = rolesIn(d),
    now = rolesFor(d, u),
    [id, setId] = useState(start ?? now[0]?.g._id ?? roles[0]?.g._id ?? ''),
    to = roles.find(r => r.g._id === id),
    gaps = to ? gapsOf(d, u, to) : [],
    name = nameOf(u);
  const run = async () => {
    if (to) {
      if (!mayAssign(d, u, to)) fail('Nobody can change their own rights. Ask another administrator.');
      await assign(u, to);
    } else for (const r of now) await unassign(u, r);
  };
  return (
    <Dialog
      title={`Role of ${name}`}
      ok={to ? 'Give role' : 'Take role away'}
      onOk={() => done(run(), to ? `${name} has the role ${to.name}` : `${name} has no role now`)}
    >
      <Choice
        label="Role"
        value={id}
        onChange={setId}
        options={[...roles.map(r => [r.g._id, r.name] as const), ...(now.length ? [['', 'No role'] as const] : [])]}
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
        <p className="muted">
          They lose what the role gives them, and every permission on the server. Device groups they were given
          themselves stay, with the same limits.
        </p>
      )}
    </Dialog>
  );
}

/** The device groups everybody in a role has. */
export function PlacesDialog({ r }: { r: Role }) {
  const d = usePeople(),
    [every, setEvery] = useState(r.every ? 'every' : 'some'),
    [ids, setIds] = useState(() => (r.every ? [] : placesOf(d, r.g).map(p => p._id)));
  const run = async () => {
    const bad = await setPlaces(r, every === 'every', ids);
    if (!bad) toast(`Device groups of ${r.name} saved`, 'ok');
  };
  return (
    <Dialog title={`Device groups of ${r.name}`} ok="Save" onOk={run}>
      <Segmented
        label="Which device groups"
        value={every}
        onChange={setEvery}
        options={[
          { id: 'every', label: 'All of them' },
          { id: 'some', label: 'Only some' },
        ]}
      />
      {every === 'every' ? (
        <p className="muted">
          Everybody with this role has every device group. When a new one is made, this page reminds you to add it.
        </p>
      ) : (
        <>
          <p className="muted">
            Everybody with this role has the ones you tick. Leave it empty to choose for each person, on the page Users.
            Both together work too.
          </p>
          <Picker
            label="Search device groups"
            none="There are no device groups yet."
            items={domainPlaces(d, r).map(p => ({ id: p._id, name: p.name }))}
            picked={ids}
            onChange={setIds}
          />
        </>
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
        There they may use what the role {r.name} allows: {small(mayWords(r, 'devices') || NOTHING)}.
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

/** A new role, or a user group that becomes one with the people who are in it. */
export function NewRoleDialog({ from }: { from?: UserGroup }) {
  const d = usePeople(),
    first = from && placesOf(d, from)[0]?.links?.[from._id]?.rights,
    [name, setName] = useState(from?.name ?? ''),
    [text, setText] = useState(from ? textOf(from) : ''),
    [id, setId] = useState(from ? 'now' : 'desktop'),
    copies = rolesIn(d);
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
    ...copies.map(r => ({
      id: r.g._id,
      name: `Like ${r.name}`,
      text: r.text || 'A copy of its permissions',
      allowed: { ...r, every: r.all },
    })),
  ];
  const start = starts.find(s => s.id === id)!,
    allowed = { all: start.allowed.all, every: start.allowed.every, may: start.allowed.may },
    // Only what the dialog shows is announced: this is a role in the making, not one the server knows.
    role = from && { ...allowed, g: from, name, text },
    inside = role ? peopleIn(d, role) : [],
    own = inside.some(u => u._id === d.me._id && !allowed.all);
  const run = async () => {
    if (!name.trim()) fail('Enter a name.');
    if (descWith(text, allowed).length > 1024) fail('The description is too long for the server.');
    if (own) fail('You are in this user group, and nobody can change their own rights. Leave it first.');
    if (!from) {
      const r = await create(name, text, allowed);
      toast(`Role ${r.name} made`, 'ok');
    } else if (!(await save(from, { name, text, allowed }))) toast(`${name.trim()} is a role now`, 'ok');
  };
  return (
    <Dialog
      title={from ? `Use ${from.name} as a role` : 'New role'}
      ok={from ? 'Make it a role' : 'Create role'}
      wide
      onOk={run}
    >
      <div className="two">
        <Field label="Name">
          <input required maxLength={64} autoComplete="off" value={name} onChange={e => setName(e.target.value)} />
        </Field>
        <Field label="Description (optional)">
          <input maxLength={400} autoComplete="off" value={text} onChange={e => setText(e.target.value)} />
        </Field>
      </div>
      <fieldset className="roles-starts">
        <legend>Start with</legend>
        {starts.map(s => (
          <label key={s.id} className={s.id === id ? 'on' : ''}>
            <input type="radio" name="start" checked={s.id === id} onChange={() => setId(s.id)} />
            <span>
              <b>{s.name}</b>
              <small>{s.text || mayWords(s.allowed) || NOTHING}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="muted">You can switch every permission on or off afterwards.</p>
      {from && (
        <div className="callout" role="note">
          <div>
            {inside.length ? (
              <>
                <b>{someOf(inside.map(nameOf))}</b> {inside.length === 1 ? 'gets' : 'get'} these permissions, on the
                server too. What was set for them by hand is replaced.
              </>
            ) : (
              'Nobody is in this user group, so nobody is affected yet.'
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
export function EditRoleDialog({ r }: { r: Role }) {
  const [name, setName] = useState(r.name),
    [text, setText] = useState(r.text);
  const run = async () => {
    if (!name.trim()) fail('Enter a name.');
    const bad = await save(r.g, { name, text, allowed: r });
    if (!bad) toast('Role saved', 'ok');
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
/** Everything that is not as the roles say, before it is set right. */
export function RepairDialog({ list }: { list: { r: Role; people: { u: Account; gaps: Gap[] }[]; groups: Gap[] }[] }) {
  return (
    <Dialog
      title="Set rights as the roles say"
      ok="Set them"
      wide
      onOk={async () => {
        if (!(await repair(list.map(x => x.r)))) toast('All rights are as the roles say', 'ok');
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
              <p>Everybody with this role</p>
              <Gaps list={groups} />
            </div>
          )}
        </section>
      ))}
    </Dialog>
  );
}
