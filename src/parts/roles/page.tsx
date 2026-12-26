import { Fragment, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { plural } from '../../format.ts';
import { go, openDialog, toast } from '../../store.ts';
import { Button, confirmFirst, Empty, IconButton, Menu, Panel, type Item } from '../../ui/kit.tsx';
import { groupRoute, nameOf, type PeopleData } from '../people/api.ts';
import { done, usePeople } from '../people/bits.tsx';
import { listWords, someOf } from '../people/words.ts';
import {
  changesOf,
  gapsOf,
  groupGaps,
  mayChange,
  mayManage,
  peopleIn,
  PERMISSIONS,
  placesOf,
  rolesIn,
  textOf,
  type Permission,
  type Role,
} from './api.ts';
import { askRemove, EditRoleDialog, NewRoleDialog, PlacesDialog, RepairDialog } from './dialogs.tsx';
import { drafts, roleWork, save, setDraft, toPlainGroup } from './work.ts';
import { whereWords } from './words.ts';

const PARTS: [Permission['part'], string][] = [
  ['devices', 'On the devices of their device groups'],
  ['manage', 'Managing device groups'],
  ['server', 'On this server'],
];

/** Everything that is not as the roles say, role by role. */
export const differences = (d: PeopleData, roles: Role[]) =>
  roles
    .map(r => ({
      r,
      people: peopleIn(d, r)
        .map(u => ({ u, gaps: gapsOf(d, u, r) }))
        .filter(x => x.gaps.length),
      groups: groupGaps(d, r),
    }))
    .filter(x => x.people.length || x.groups.length);

function Differences({ roles }: { roles: Role[] }) {
  const d = usePeople(),
    work = roleWork.use(),
    list = differences(d, roles);
  if (!list.length || work.progress) return null;
  return (
    <div className="callout warn" role="status">
      <TriangleAlert size={17} aria-hidden />
      <div>
        <b>Some rights are not as the roles say</b>
        {list.slice(0, 4).map(({ r, people, groups }) => {
          const missing = groups.filter(g => g.kind === 'missing').length;
          return (
            <p key={r.g._id}>
              {r.name}:{' '}
              {[
                people.length && someOf(people.map(x => nameOf(x.u))),
                missing && `${plural(missing, 'device group')} not added yet`,
                groups.length - missing && `other rights on ${plural(groups.length - missing, 'device group')}`,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
          );
        })}
      </div>
      {mayManage(d) && <Button onClick={() => openDialog(<RepairDialog list={list} />)}>See and set right</Button>}
    </div>
  );
}
function Failed() {
  const { failures } = roleWork.use();
  if (!failures.length) return null;
  return (
    <div className="callout warn" role="alert">
      <TriangleAlert size={17} aria-hidden />
      <div>
        <b>{failures.length === 1 ? 'One change was not made' : `${failures.length} changes were not made`}</b>
        {failures.slice(0, 6).map((f, i) => (
          <p key={i}>
            {f.name}: {f.why}
          </p>
        ))}
      </div>
      <IconButton icon={X} label="Dismiss" onClick={() => roleWork.set({ progress: '', failures: [] })} />
    </div>
  );
}

function RoleMenu({ r }: { r: Role }) {
  const d = usePeople(),
    own = peopleIn(d, r).some(u => u._id === d.me._id);
  const items: Item[] = [
    { label: 'Name and description', icon: Pencil, run: () => openDialog(<EditRoleDialog r={r} />) },
    ...(r.all ? [] : [{ label: 'Device groups', run: () => openDialog(<PlacesDialog r={r} />) }]),
    { label: 'People in this role', run: () => go(`usergroup-${groupRoute(r.g._id)}`) },
    'line',
    {
      label: 'Turn into a plain user group',
      run: () =>
        confirmFirst(
          `Turn ${r.name} into a user group?`,
          'Turn into a user group',
          'Everybody keeps the rights they have now. From then on each right is set by hand.',
          () => done(toPlainGroup(r), `${r.name} is a user group now`),
        ),
    },
    {
      label: 'Delete role',
      icon: Trash2,
      danger: true,
      disabled: own,
      run: () => askRemove(d, r),
    },
  ];
  return (
    <Menu items={items} label={`More for ${r.name}`} align="right" className="btn quiet icon" width={230}>
      <Ellipsis size={16} aria-hidden />
    </Menu>
  );
}

function Matrix({ roles }: { roles: Role[] }) {
  const d = usePeople(),
    may = mayManage(d),
    changed = drafts.use(),
    { progress } = roleWork.use(),
    [open, setOpen] = useState<Permission['part'][]>(['devices', 'manage']);
  const now = (r: Role) => changed[r.g._id]?.allowed ?? r,
    has = (r: Role, id: string) => now(r).all || now(r).may.includes(id);
  const flip = (r: Role, id: string) => {
    const a = now(r);
    setDraft(r, {
      all: a.all,
      every: a.every,
      may: a.may.includes(id) ? a.may.filter(x => x !== id) : [...a.may, id],
    });
  };
  const cell = (r: Role, p: Permission) => {
    const idle = !!p.needs && !has(r, p.needs),
      before = !changed[r.g._id] || r.may.includes(p.id) === has(r, p.id);
    if (now(r).all) return <Check size={17} className="roles-yes" aria-label="Always" />;
    return (
      <input
        type="checkbox"
        role="switch"
        className={before ? '' : 'roles-new'}
        aria-label={`${p.label} for ${r.name}`}
        checked={has(r, p.id) && !idle}
        disabled={!mayChange(d, r) || idle || !!progress}
        title={idle ? 'Needs the desktop' : undefined}
        onChange={() => flip(r, p.id)}
      />
    );
  };
  return (
    <div className="panel flush roles-matrix">
      <div className="roles-scroll">
        <table>
          <caption className="account-hidden">What each role may do</caption>
          <thead>
            <tr>
              <th scope="col">What they may do</th>
              {roles.map(r => (
                <th key={r.g._id} scope="col" title={r.text || undefined}>
                  <div>
                    <a href={`#usergroup-${groupRoute(r.g._id)}`}>{r.name}</a>
                    {may && mayChange(d, r) && <RoleMenu r={r} />}
                  </div>
                  <small>{plural(peopleIn(d, r).length, 'person', 'people')}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="roles-where">
              <th scope="row">
                Device groups
                <small>For everybody with the role</small>
              </th>
              {roles.map(r => {
                const n = placesOf(d, r.g).length,
                  words = r.every ? 'All' : n ? plural(n, 'group') : 'Per person';
                return (
                  <td key={r.g._id} title={whereWords(d, r)}>
                    {r.all || !mayChange(d, r) ? (
                      words
                    ) : (
                      <button
                        type="button"
                        className="textlink"
                        aria-label={`Device groups of ${r.name}: ${words}`}
                        onClick={() => openDialog(<PlacesDialog r={r} />)}
                      >
                        {words}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
            {PARTS.map(([part, title]) => {
              const list = PERMISSIONS.filter(p => p.part === part),
                shown = open.includes(part);
              return (
                <Fragment key={part}>
                  <tr className="roles-part">
                    <th scope="colgroup">
                      <button
                        type="button"
                        aria-expanded={shown}
                        onClick={() => setOpen(shown ? open.filter(x => x !== part) : [...open, part])}
                      >
                        {shown ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                        {title}
                      </button>
                    </th>
                    {roles.map(r => (
                      <td key={r.g._id}>
                        {!shown && (now(r).all ? 'All' : `${list.filter(p => has(r, p.id)).length} on`)}
                      </td>
                    ))}
                  </tr>
                  {shown &&
                    list.map(p => (
                      <tr key={p.id}>
                        <th scope="row">
                          {p.label}
                          {p.hint && <small>{p.hint}</small>}
                        </th>
                        {roles.map(r => (
                          <td key={r.g._id}>{cell(r, p)}</td>
                        ))}
                      </tr>
                    ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** What was switched and not saved yet, and how far saving is. */
function SaveBar({ roles }: { roles: Role[] }) {
  const d = usePeople(),
    changed = drafts.use(),
    { progress } = roleWork.use(),
    list = roles.flatMap(r => (changed[r.g._id] ? [{ r, ...changed[r.g._id] }] : []));
  if (progress)
    return (
      <div className="bulk" role="status">
        <span className="people-progress">
          <span className="spinner small" />
          {progress}
        </span>
      </div>
    );
  if (!list.length) return null;
  const n = list.reduce((a, x) => a + changesOf(x.r, x.allowed).length, 0),
    who = new Set(list.flatMap(x => peopleIn(d, x.r).map(u => u._id))).size;
  const run = async () => {
    let bad = 0;
    for (const x of list) {
      try {
        bad += await save(x.seen, { text: textOf(x.seen), allowed: x.allowed });
        const { [x.r.g._id]: _, ...rest } = drafts.get();
        drafts.set(rest);
      } catch (e) {
        bad++;
        toast(`${x.r.name}: ${(e as Error).message}`, 'bad');
      }
    }
    if (!bad) toast(who ? `Saved for ${plural(who, 'person', 'people')}` : 'Saved', 'ok');
  };
  return (
    <div className="bulk" role="region" aria-label="Changes of roles">
      <b>
        {plural(n, 'change')} to {listWords(list.map(x => x.r.name))}
        {who ? `, for ${plural(who, 'person', 'people')}` : ''}
      </b>
      <Button kind="quiet" onClick={() => drafts.set({})}>
        Discard
      </Button>
      <Button kind="quiet" icon={Check} onClick={() => void run()}>
        Save
      </Button>
    </div>
  );
}

export function RolesPanel() {
  const d = usePeople(),
    roles = rolesIn(d);
  if (!roles.length)
    return mayManage(d) ? (
      <Panel>
        <Empty icon={ShieldCheck} title="No roles yet">
          <p>
            A role says what somebody may do. Make one for each kind of person, such as support or viewers, and give it
            to them on the page Users. You can go on with user groups alone too.
          </p>
          <Button kind="primary" icon={Plus} onClick={() => openDialog(<NewRoleDialog />)}>
            New role
          </Button>
        </Empty>
      </Panel>
    ) : null;
  return (
    <>
      <Failed />
      <Differences roles={roles} />
      <Matrix roles={roles} />
      <ul className="roles-notes muted">
        <li>
          Whoever makes a device group can always change it, give others access, write notes, send messages and make
          guest links there. All other limits of the role count there too.
        </li>
        <li>
          Desktop, terminal and files all need remote control, which also opens RDP, VNC and other ports of a device
          through MeshCentral. What runs there asks for its own password.
        </li>
        {!mayManage(d) && <li>Only a full administrator can change roles.</li>}
      </ul>
      <SaveBar roles={roles} />
    </>
  );
}
