import { useMemo, useState } from 'react';
import { ChevronDown, Search, ShieldCheck, User, Users } from 'lucide-react';
import type { Msg } from '../../live/api.ts';
import { FULL, raw, useRaw } from '../../live/core.ts';
import { toast } from '../../store.ts';
import { Dialog, Empty, Segmented, Toggle } from '../../ui/kit.tsx';
import { Choice, Loading, useLoaded } from './bits.tsx';
import { server } from './index.ts';
import {
  asNamed,
  change,
  effective,
  own,
  setDefault,
  withRules,
  type Kind,
  type Named,
  type Permissions,
  type Person,
  type Scope,
  type Side,
} from './rules.ts';

const MOST = 200;
const levels = [
  { id: 'all', label: 'Everywhere' },
  { id: 'meshOverrides', label: 'One device group' },
  { id: 'nodeOverrides', label: 'One device' },
] as const;
type Level = (typeof levels)[number]['id'];
interface Row {
  kind: Kind;
  id: string;
  name: string;
  note?: string;
  who?: Person;
}

const account = (id: string): Msg | undefined => raw.users.find(u => u._id === id);
/** Groups and rights are only known for accounts in the list this account may read. The plugin's own list has more, from every domain. */
function person(id: string): Person {
  const a = account(id);
  if (!a) return { id };
  const links = Object.keys(a.links ?? {}),
    groups = links.filter(l => l.startsWith('ugrp/')),
    records = groups.map(g => raw.ugroups[g]);
  return {
    id,
    groups,
    full: (a.siteadmin ?? 0) >>> 0 === FULL,
    sees: mesh =>
      links.includes(mesh) || records.some(g => g?.links?.[mesh]) || (records.every(g => g?.links) ? false : undefined),
  };
}
const domainOf = (id: string) => id.split('/')[1] ?? '';

/** One row per person, one column per permission. */
export function PermissionsDialog({ plugin }: { plugin: Msg }) {
  const { value, failed } = useLoaded(async () => {
    const [p, l] = await Promise.all([
      server.call({ action: 'getpluginpermissions', plugin: plugin.shortName }, 'pluginPermissions', {
        match: m => m.plugin === plugin.shortName,
      }),
      server.call({ action: 'getpluginpermissionlist' }, 'pluginPermissionList'),
    ]);
    return {
      rules: (p.permissions ?? {}) as Permissions,
      users: asNamed(l.list?.users),
      userGroups: asNamed(l.list?.userGroups),
      meshes: asNamed(l.list?.meshes),
      nodes: asNamed(l.list?.nodes),
    };
  });
  const [edited, setEdited] = useState<Permissions>(),
    rules = edited ?? value?.rules,
    columns = Object.entries(rules?.definitions ?? {});
  const save = async () => {
    const r = await server.call(
      {
        action: 'setpluginpermissions',
        plugin: plugin.shortName,
        data: { permissions: edited!.permissions ?? {}, defaults: edited!.defaults ?? {} },
      },
      'pluginPermissionsSet',
      { match: m => m.plugin === plugin.shortName },
    );
    if (!r.success) throw new Error(r.error ?? 'The server did not save this');
    toast('Permissions saved', 'ok');
  };
  return (
    <Dialog wide title={`Who may use ${plugin.name}`} ok={edited ? 'Save' : undefined} onOk={save}>
      {!value || !rules ? (
        <Loading failed={failed} />
      ) : !columns.length ? (
        <Empty icon={ShieldCheck} title="Nothing to set">
          <p>This plugin does not have permissions of its own. Everyone who can open it can use all of it.</p>
        </Empty>
      ) : (
        <Matrix rules={rules} lists={value} columns={columns} onChange={setEdited} />
      )}
    </Dialog>
  );
}

function Matrix({
  rules,
  lists,
  columns,
  onChange,
}: {
  rules: Permissions;
  lists: Record<'users' | 'userGroups' | 'meshes' | 'nodes', Named[]>;
  columns: [string, { title?: string; desc?: string }][];
  onChange: (p: Permissions) => void;
}) {
  const [level, setLevel] = useState<Level>('all'),
    [target, setTarget] = useState(''),
    [search, setSearch] = useState(''),
    [all, setAll] = useState(false);
  const places = level === 'meshOverrides' ? lists.meshes : lists.nodes,
    place = places.find(p => p._id === target),
    scope: Scope | undefined = level === 'all' ? { level } : place && { level, id: place._id, mesh: place.meshid };
  const special =
    level === 'all'
      ? []
      : withRules(rules, level)
          .map(id => places.find(p => p._id === id))
          .filter(p => p !== undefined);

  const rev = useRaw(() => raw.users),
    several = useMemo(
      () =>
        new Set([...lists.users, ...lists.userGroups, ...lists.meshes, ...lists.nodes].map(x => domainOf(x._id))).size >
        1,
      [lists],
    );
  // Accounts of different domains can have the same name.
  const named = (id: string, ...notes: (string | undefined)[]) =>
    [...notes, several && (domainOf(id) ? `Domain ${domainOf(id)}` : 'Main domain')].filter(Boolean).join(', ');
  const rows = useMemo(() => {
    const out: Row[] = [
      ...lists.userGroups.map((g): Row => ({
        kind: 'userGroups',
        id: g._id,
        name: g.name,
        note: named(g._id, 'User group'),
      })),
      ...lists.users.map((u): Row => {
        const who = person(u._id),
          login = u._id.split('/')[2];
        return {
          kind: 'users',
          id: u._id,
          name: u.name,
          note: named(
            u._id,
            who.full ? 'Full administrator' : u.email,
            login !== u.name.toLowerCase() ? login : undefined,
          ),
          who,
        };
      }),
      ...(all
        ? [
            ...lists.meshes.map((m): Row => ({
              kind: 'meshes',
              id: m._id,
              name: m.name,
              note: named(m._id, 'Device group'),
            })),
            ...lists.nodes.map((n): Row => ({
              kind: 'nodes',
              id: n._id,
              name: n.name,
              note: named(n._id, 'Device', n.meshname),
            })),
          ]
        : []),
    ];
    const wanted = search.trim().toLowerCase();
    return wanted ? out.filter(r => `${r.name} ${r.note ?? ''}`.toLowerCase().includes(wanted)) : out;
  }, [lists, search, all, rev]);
  const pick = (l: Level) => {
    setLevel(l);
    setTarget(l === 'all' ? '' : (withRules(rules, l)[0] ?? ''));
  };

  return (
    <>
      <p className="muted">
        These rules count for the whole server{several ? ', in all its domains' : ''}. A rule for one device counts
        before a rule for its group, and that before a rule for everywhere. If two rules at the same place disagree,
        deny wins. A rule for a group only counts for people who can see that group. Full administrators may always do
        everything.
      </p>
      <div className="toolbar server-filters">
        <Segmented label="Where the rules apply" options={[...levels]} value={level} onChange={pick} />
        {level !== 'all' && (
          <Choice
            label={level === 'meshOverrides' ? 'Device group' : 'Device'}
            value={target}
            onChange={setTarget}
            options={[
              { id: '', label: 'Choose one' },
              ...places.map(p => ({
                id: p._id,
                label: [p.name, level === 'nodeOverrides' && p.meshname, several && (domainOf(p._id) || 'main domain')]
                  .filter(Boolean)
                  .join(', '),
              })),
            ]}
          />
        )}
        <div className="search slim">
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label="Search people and groups"
            placeholder="Search"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>
      {special.length > 0 && (
        <p className="server-special">
          With rules of their own:{' '}
          {special.map(p => (
            <button key={p._id} type="button" className="textlink" onClick={() => setTarget(p._id)}>
              {p.name}
            </button>
          ))}
        </p>
      )}
      {!scope ? (
        <p className="muted">
          Choose a {level === 'meshOverrides' ? 'device group' : 'device'} to set rules that only count there.
        </p>
      ) : (
        <>
          <div className="scroll server-matrix">
            <table>
              <thead>
                <tr>
                  <th>Who</th>
                  {columns.map(([key, d]) => (
                    <th key={key} title={d.desc}>
                      {d.title ?? key}
                      {d.desc && <small>{d.desc}</small>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {level === 'all' && !search && (
                  <tr className="server-default">
                    <td>
                      <b>Everyone else</b>
                      <small>When no rule below applies</small>
                    </td>
                    {columns.map(([key, d]) => (
                      <td key={key}>
                        <Cell
                          label={`${d.title ?? key} for everyone else`}
                          value={
                            rules.defaults?.[key] === 'denied'
                              ? 'denied'
                              : rules.defaults?.[key] === 'allowed'
                                ? 'allowed'
                                : undefined
                          }
                          fallback="Not set, allowed"
                          onChange={v => onChange(setDefault(rules, key, v ?? 'inherited'))}
                        />
                      </td>
                    ))}
                  </tr>
                )}
                {rows.slice(0, MOST).map(r => (
                  <tr key={r.id}>
                    <td>
                      <span className="server-who">
                        {r.kind === 'users' ? <User size={15} aria-hidden /> : <Users size={15} aria-hidden />}
                        <span>
                          <span>{r.name}</span>
                          {r.note && <small>{r.note}</small>}
                        </span>
                      </span>
                    </td>
                    {columns.map(([key, d]) => {
                      const rule = own(rules, key, scope, r.kind, r.id),
                        end = r.who && effective(rules, key, scope, r.who);
                      return (
                        <td key={key}>
                          <Cell
                            label={`${d.title ?? key} for ${r.name}`}
                            value={rule}
                            fallback={end ? `Not set, ${end === 'unknown' ? 'not known' : end}` : 'Not set'}
                            onChange={v => onChange(change(rules, key, scope, r.kind, r.id, v))}
                          />
                          {rule && end && end !== rule && (
                            <small className="server-anyway">
                              {end === 'unknown'
                                ? 'Not known if this counts'
                                : r.who!.full
                                  ? 'Allowed anyway'
                                  : `${end === 'denied' ? 'Denied' : 'Allowed'} in the end`}
                            </small>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="muted server-none">Nobody has this name.</p>}
          </div>
          {rows.length > MOST && (
            <p className="muted">
              The first {MOST} of {rows.length}. Search to find the others.
            </p>
          )}
          <Toggle
            label="Also list device groups and devices"
            hint="The server keeps rules about them, but does not check them itself. Only some plugins do."
            value={all}
            onChange={setAll}
          />
        </>
      )}
    </>
  );
}

/** A select, so it works with keys and on a phone. The colour repeats what the words say. */
function Cell({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value?: Side;
  fallback: string;
  onChange: (v?: Side) => void;
}) {
  return (
    <span className={`select server-cell ${value ?? ''}`}>
      <select
        aria-label={label}
        value={value ?? ''}
        onChange={e => onChange((e.target.value || undefined) as Side | undefined)}
      >
        <option value="">{fallback}</option>
        <option value="allowed">Allow</option>
        <option value="denied">Deny</option>
      </select>
      <ChevronDown size={14} aria-hidden />
    </span>
  );
}
