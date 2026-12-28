import { useState, type ReactNode } from 'react';
import { ChevronDown, Ellipsis, ShieldOff, Users } from 'lucide-react';
import { plural } from '../../format.ts';
import { allows, FULL, RIGHT, useRaw } from '../../live/core.ts';
import { openDialog, toast } from '../../store.ts';
import { consentWords } from '../../ui/consent.tsx';
import { Avatar, Button, Dialog, Empty, Field, Menu, Panel, Segmented, Tag, type Item } from '../../ui/kit.tsx';
import { DEVICE_FULL, RIGHTS, rightsWords, sideEffects, within } from '../../ui/rights.tsx';
import { people } from '../people/index.ts';
import { AccessByRole, byRole } from '../roles/access.tsx';
import type { Kind, Member, Reach, Target } from './api.ts';
import { Choice, done, Tick } from './bits.tsx';
import { groups } from './service.ts';

/* What people may use on the devices of a group. Four things are allowed with "remote control" until a limit takes them away, the others are rights of their own. */
interface Feature {
  id: string;
  label: string;
  no?: number;
  give?: number;
  kinds: Kind[];
}
const FEATURES: Feature[] = [
  { id: 'desktop', label: 'Desktop', no: RIGHT.noDesktop, kinds: [2, 3] },
  { id: 'terminal', label: 'Terminal', no: RIGHT.noTerminal, kinds: [2, 3] },
  { id: 'files', label: 'Files', no: RIGHT.noFiles, kinds: [2, 3] },
  { id: 'registry', label: 'Registry', no: RIGHT.noRegistry, kinds: [2] },
  { id: 'software', label: 'Software list', no: RIGHT.noSoftware, kinds: [2] },
  { id: 'commands', label: 'Run commands', give: RIGHT.commands, kinds: [2] },
  { id: 'console', label: 'Agent console', give: RIGHT.console, kinds: [2] },
  { id: 'power', label: 'Restart and power', give: RIGHT.resetOff, kinds: [2] },
];
const byId = (id: string) => FEATURES.find(f => f.id === id)!,
  words = (list: Feature[]) => list.map(f => f.label).join(', '),
  join = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : (l[0] ?? ''));
const ALL = RIGHTS.reduce((a, [b]) => a | b, 0),
  MANAGE = RIGHT.editGroup | RIGHT.manageUsers | RIGHT.manageDevices,
  LIMITS = FEATURES.reduce((a, f) => a | (f.no ?? 0), 0);
const isOn = (r: number, f: Feature) =>
  r >>> 0 === FULL ||
  (f.no ? !!(r & RIGHT.remote) && !(r & f.no) : !!(r & f.give!) && (f.id !== 'console' || !!(r & RIGHT.remote)));
/** Changes one feature and nothing else. Without remote control there was none of the first five, so they are all limited before it is given. */
function set(r: number, f: Feature, on: boolean): number {
  if (on && !(r & RIGHT.remote) && (f.no || f.id === 'console')) r |= RIGHT.remote | LIMITS;
  return (f.no ? (on ? r & ~f.no : r | f.no) : on ? r | f.give! : r & ~f.give!) >>> 0;
}
/** What the account's own limits, which count on every device, leave of it. */
const offEverywhere = (off: number, f: Feature) =>
  !!(off & (f.no ?? f.give!)) || (!!(off & RIGHT.remote) && (!!f.no || f.id === 'console'));

type Level = 'group' | 'device';
const levelOf = (on: Target): Level => ('group' in on ? 'group' : 'device');
/** Why nobody can change this line here. The rules are the server's. */
const fixed = (m: Member, mine: number) =>
  m.me
    ? 'You cannot change your own access'
    : m.rights === FULL && mine !== FULL
      ? 'Only somebody with full rights can change this'
      : '';
/** Whether a feature can be switched to `on`, given what the person choosing may pass on. */
const can = (m: Member, mine: number, f: Feature, on: boolean) =>
  !fixed(m, mine) && isOn(within(set(m.rights, f, on), mine, m.rights), f) === on;
const change = (on: Target, m: Member, v: number) => groups.give(on, { ids: [m.id], names: [], was: m.rights }, v);

interface Line {
  m: Member;
  on: Target;
  mine: number;
  reach?: Reach;
  features: Feature[];
}
const about = (l: Line) =>
  l.m.group ? (
    <p className="muted">
      {l.reach?.people
        ? l.reach.people.length
          ? `This is for everybody in the user group: ${some(l.reach.people)}.`
          : 'Nobody is in this user group now.'
        : 'This is for everybody in the user group.'}
    </p>
  ) : null;
const some = (l: string[]) => join(l.length > 7 ? [...l.slice(0, 6), `${l.length - 6} more`] : l);
/** A save by somebody without full rights takes away what they do not have themselves, whatever they choose. */
function Effects({ l }: { l: Line }) {
  const { lost, added } = sideEffects(l.m.rights, l.mine);
  if (!lost && !added) return null;
  return (
    <div className="groups-warn" role="note">
      {lost > 0 && (
        <p>
          You cannot pass on what you do not have yourself. Saving also takes away:{' '}
          <b>{rightsWords(lost, levelOf(l.on))}</b>.
        </p>
      )}
      {added > 0 && (
        <p>
          Your own limits are added: <b>{rightsWords(added, levelOf(l.on))}</b>.
        </p>
      )}
    </div>
  );
}

/** The signed-in account has full rights through this user group and no other way that shows here. */
const lostToo = (l: Line) =>
  !!l.reach?.mine &&
  'group' in l.on &&
  !groups
    .info(l.on.group)
    ?.members.some(m => m.rights === FULL && m.id !== l.m.id && (m.me || groups.reach(l.on)[m.id]?.mine));
/** Turns full rights, which know no limits, into a list of rights with limits. */
function LimitDialog({ l, start }: { l: Line; start?: string }) {
  const [use, setUse] = useState(() => l.features.filter(f => f.id !== start).map(f => f.id)),
    [keep, setKeep] = useState(RIGHT.editGroup | RIGHT.manageUsers),
    all = FEATURES.reduce((r, f) => set(r, f, use.includes(f.id) || !l.features.includes(f)), ALL & ~MANAGE),
    left = (all | keep) >>> 0,
    flip = (b: number) => (v: boolean) => setKeep(v ? keep | b : keep & ~b);
  return (
    <Dialog
      title={`Limit ${l.m.name}`}
      ok="Limit"
      onOk={() => done(change(l.on, l.m, left), `${l.m.name} no longer has full rights`)}
    >
      <p>Full rights know no limits. To switch something off, they are turned into a list of rights.</p>
      {about(l)}
      {lostToo(l) && (
        <div className="groups-warn" role="note">
          <p>
            You are in this user group, and your own full rights come from it. You lose them too, and cannot bring them
            back yourself.
          </p>
        </div>
      )}
      <h3>They may use</h3>
      <div className="ticks">
        {l.features.map(f => (
          <Tick
            key={f.id}
            label={f.label}
            value={use.includes(f.id)}
            onChange={v => setUse(v ? [...use, f.id] : use.filter(x => x !== f.id))}
          />
        ))}
      </div>
      <h3>They may still manage</h3>
      <div className="groups-ticks">
        <Tick label="The settings of the group" value={!!(keep & RIGHT.editGroup)} onChange={flip(RIGHT.editGroup)} />
        <Tick
          label="Who has access. They can only pass on what they have, with their own limits"
          value={!!(keep & RIGHT.manageUsers)}
          onChange={flip(RIGHT.manageUsers)}
        />
        <Tick
          label="Devices: add, rename, move and remove. Somebody who can move a device to a group of their own gets around every limit"
          value={!!(keep & RIGHT.manageDevices)}
          onChange={flip(RIGHT.manageDevices)}
        />
      </div>
      <p className="muted">
        They lose in any case: deleting the group, uninstalling programs, BitLocker recovery passwords, lifting limits,
        and changing people with full rights.
      </p>
      {(l.reach?.also ?? []).some(a => a.rights === FULL) && (
        <div className="groups-warn" role="note">
          <p>
            They also have full rights through {join(l.reach!.also.filter(a => a.rights === FULL).map(a => a.name))}. As
            long as that is so, nothing changes for them.
          </p>
        </div>
      )}
    </Dialog>
  );
}

/* Three starting points for one line. Rights to manage only stay with the first. */
const PRESETS: { id: string; label: string; text: string; rights: (r: number, level: Level) => number }[] = [
  {
    id: 'look',
    label: 'Look after devices, no changes',
    text: 'They see the desktop without touching it, the details and the installed programs, and can wake devices and write to the user.',
    rights: r =>
      (r & RIGHT.limitEvents) |
      RIGHT.chatNotify |
      RIGHT.wake |
      RIGHT.details |
      RIGHT.remote |
      RIGHT.viewOnly |
      RIGHT.noTerminal |
      RIGHT.noFiles |
      RIGHT.noRegistry |
      RIGHT.noAmt,
  },
  {
    id: 'desktop',
    label: 'Desktop only',
    text: 'They use the desktop like somebody sitting there, and see the details.',
    rights: r =>
      (r & RIGHT.limitEvents) |
      RIGHT.details |
      RIGHT.remote |
      RIGHT.noTerminal |
      RIGHT.noFiles |
      RIGHT.noRegistry |
      RIGHT.noSoftware |
      RIGHT.noAmt,
  },
  {
    id: 'all',
    label: 'Everything on the devices',
    text: 'They can use every feature. Rights to manage the group stay as they are.',
    rights: (r, level) =>
      level === 'group'
        ? (r & (MANAGE | RIGHT.serverFiles | RIGHT.limitEvents)) | DEVICE_FULL
        : (r & RIGHT.limitEvents) | DEVICE_FULL,
  },
];
function PresetDialog({ l, id }: { l: Line; id: string }) {
  const p = PRESETS.find(x => x.id === id)!,
    level = levelOf(l.on),
    v = within(p.rights(l.m.rights, level) >>> 0, l.mine, l.m.rights),
    was = l.m.rights === FULL ? ALL : l.m.rights,
    on = l.features.filter(f => isOn(v, f)),
    off = l.features.filter(f => !isOn(v, f)),
    lost = was & ALL & ~v & ~FEATURES.reduce((a, f) => a | (f.give ?? 0), RIGHT.remote as number);
  return (
    <Dialog
      title={`${p.label}: ${l.m.name}`}
      ok="Save"
      onOk={() => done(change(l.on, l.m, v), `Saved for ${l.m.name}`)}
    >
      <p>{p.text}</p>
      {about(l)}
      {l.m.rights === FULL && lostToo(l) && (
        <div className="groups-warn" role="note">
          <p>
            You are in this user group, and your own full rights come from it. You lose them too, and cannot bring them
            back yourself.
          </p>
        </div>
      )}
      <dl className="facts">
        <div>
          <dt>May use</dt>
          <dd>
            {words(on) || 'Nothing'}
            {v & RIGHT.viewOnly && isOn(v, byId('desktop')) ? '. The desktop is view only' : ''}
          </dd>
        </div>
        {off.length > 0 && (
          <div>
            <dt>May not use</dt>
            <dd>{words(off)}</dd>
          </div>
        )}
        {(lost > 0 || l.m.rights === FULL) && (
          <div>
            <dt>Also loses</dt>
            <dd>
              {[l.m.rights === FULL && 'Full rights', lost > 0 && rightsWords(lost, level)].filter(Boolean).join(', ')}
            </dd>
          </div>
        )}
      </dl>
      <Effects l={l} />
    </Dialog>
  );
}

/** One feature for everybody who can be changed, after saying who that is and who is left out. */
function EverybodyDialog({ lines, start }: { lines: () => Line[]; start?: string }) {
  const list = useRaw(lines),
    [id, setId] = useState(start ?? 'terminal'),
    [to, setTo] = useState<'off' | 'on'>('off'),
    [result, setResult] = useState<{ ok: string[]; bad: string[] }>(),
    f = byId(id),
    on = to === 'on';
  const why = (l: Line) =>
    l.m.me
      ? 'your own access'
      : l.m.rights === FULL
        ? l.mine === FULL
          ? 'full rights know no limits. Limit them first'
          : 'full rights'
        : l.reach?.mine && !on
          ? 'you are in this user group. Use the switch in the line'
          : on && !(l.m.rights & RIGHT.remote)
            ? 'no remote control until now. Use the switch in the line'
            : !can(l.m, l.mine, f, on)
              ? on && within(l.m.rights, l.mine, l.m.rights) & (f.no ?? 0)
                ? 'only somebody with full rights can lift a limit'
                : 'you cannot pass this on'
              : sideEffects(l.m.rights, l.mine).lost || sideEffects(l.m.rights, l.mine).added
                ? 'saving would change other rights too. Use the switch in the line'
                : '';
  const same = list.filter(l => isOn(l.m.rights, f) === on),
    rest = list.filter(l => !same.includes(l)),
    out = rest.filter(l => why(l)),
    go = rest.filter(l => !why(l)),
    features = list[0]?.features ?? [];
  if (result)
    return (
      <Dialog key="result" title={`${f.label} for everybody`}>
        {result.ok.length > 0 && (
          <p>
            Switched {to} for {join(result.ok)}.
          </p>
        )}
        {result.bad.map(b => (
          <p className="failed" role="alert" key={b}>
            {b}
          </p>
        ))}
      </Dialog>
    );
  const run = async () => {
    const ok: string[] = [],
      bad: string[] = [];
    for (const l of go) {
      try {
        await change(l.on, l.m, within(set(l.m.rights, f, on), l.mine, l.m.rights));
        ok.push(l.m.name);
      } catch (e) {
        bad.push(`${l.m.name}: ${(e as Error).message}`);
      }
    }
    if (!bad.length) {
      toast(`${f.label} is ${to} for ${ok.length === 1 ? ok[0] : ok.length}`, 'ok');
      return;
    }
    setResult({ ok, bad });
    return false;
  };
  return (
    <Dialog
      key="ask"
      title="Switch for everybody"
      ok={go.length ? `Switch ${to} for ${go.length}` : undefined}
      onOk={run}
    >
      <div className="row">
        <Choice label="Feature" value={id} onChange={setId} options={features.map(x => [x.id, x.label] as const)} />
        <Field label="Switch it">
          <Segmented<'off' | 'on'>
            label="Switch it"
            value={to}
            onChange={setTo}
            options={[
              { id: 'off', label: 'Off' },
              { id: 'on', label: 'On' },
            ]}
          />
        </Field>
      </div>
      <dl className="facts">
        <div>
          <dt>Changes for</dt>
          <dd>{join(go.map(l => l.m.name)) || 'Nobody'}</dd>
        </div>
        {same.length > 0 && (
          <div>
            <dt>Already {to} for</dt>
            <dd>{join(same.map(l => l.m.name))}</dd>
          </div>
        )}
      </dl>
      {out.length > 0 && (
        <>
          <h3>Left out</h3>
          <ul className="groups-out">
            {out.map(l => (
              <li key={l.m.id}>
                <b>{l.m.name}</b>: {why(l)}.
              </li>
            ))}
          </ul>
        </>
      )}
      {go.some(l => l.m.group) && <p className="muted">A user group stands for everybody in it.</p>}
    </Dialog>
  );
}

function Row({
  l,
  busy,
  save,
}: {
  l: Line;
  busy?: { id: string; on: boolean };
  save: (l: Line, f: Feature, on: boolean) => void;
}) {
  const { m, mine, reach, features } = l,
    full = m.rights === FULL,
    manage = allows(mine, 'manageUsers'),
    stuck = !manage ? 'You may not change who has access' : fixed(m, mine),
    others = reach?.also ?? [],
    fullBy = full ? [] : others.filter(a => a.rights === FULL),
    off = reach?.off ?? 0;
  // Every way somebody gets access adds rights, and a limit in one of them counts for all. Full rights in one of them end every limit.
  const sum = others.reduce((a, x) => a | x.rights, m.rights) >>> 0,
    gone = features.filter(f => offEverywhere(off, f) || (f.id === 'console' && off && sum === FULL)),
    counts = fullBy.length || full ? [] : features.filter(f => !gone.includes(f)),
    more = counts.filter(f => !isOn(m.rights, f) && isOn(sum, f)),
    less = counts.filter(f => isOn(m.rights, f) && !isOn(sum, f));
  const end = (id: string) => {
      const f = byId(id);
      return !gone.includes(f) && (fullBy.length > 0 || isOn(sum, f));
    },
    around =
      (features.length > 3 && !end('files') !== !end('registry')) || (!end('files') && !end('registry'))
        ? (['terminal', 'commands', 'console'] as const).filter(end)
        : [],
    person = m.href && <a href={m.href}>{m.name}</a>;
  const items: Item[] = [
    ...PRESETS.map(p => ({
      label: p.label,
      run: () => openDialog(<PresetDialog l={l} id={p.id} />),
      disabled: p.id === 'all' && full,
    })),
    ...(full
      ? [
          'line' as const,
          {
            label: m.group ? 'Limit this user group' : 'Limit this person',
            icon: ShieldOff,
            run: () => openDialog(<LimitDialog l={l} />),
          },
        ]
      : []),
  ];
  return (
    <tr>
      <th scope="row">
        <div className="groups-who">
          {m.group ? (
            <span className="avatar" aria-hidden>
              <Users size={14} />
            </span>
          ) : (
            <Avatar name={m.name} />
          )}
          <div>
            <span className="groups-name">
              {person || <b>{m.name}</b>}
              {m.me && <Tag>You</Tag>}
              {full && <Tag tone="warn">Full rights</Tag>}
              {busy && <span className="spinner small" role="status" aria-label="Saving" />}
            </span>
            {m.group && (
              <small>User group{reach?.people ? `, ${plural(reach.people.length, 'person', 'people')}` : ''}</small>
            )}
            {full && (
              <small>
                Nothing is limited.{' '}
                {!stuck && l.on && (
                  <button type="button" className="textlink" onClick={() => openDialog(<LimitDialog l={l} />)}>
                    {m.group ? 'Limit this user group' : 'Limit this person'}
                  </button>
                )}
              </small>
            )}
            {fullBy.length > 0 && (
              <small className="groups-hint">
                Has full rights through {join(fullBy.map(a => a.name))}, so what is off here is on anyway.
              </small>
            )}
            {more.length > 0 && (
              <small className="groups-hint">
                On through{' '}
                {join([
                  ...new Set(
                    others.filter(a => more.some(f => isOn(a.rights, f) || a.rights & RIGHT.remote)).map(a => a.name),
                  ),
                ])}
                : {words(more)}.
              </small>
            )}
            {less.length > 0 && (
              <small className="groups-hint">
                Off through{' '}
                {join([...new Set(others.filter(a => less.some(f => f.no && a.rights & f.no)).map(a => a.name))])}:{' '}
                {words(less)}.
              </small>
            )}
            {gone.length > 0 && (
              <small className="groups-hint">
                Off for this account everywhere: {words(gone)}.
                {m.href && (
                  <>
                    {' '}
                    <a href={m.href}>Limits of {m.name}</a>
                  </>
                )}
              </small>
            )}
            {!full && around.length > 0 && (
              <small>
                Can still reach files{features.length > 3 ? ' and the registry' : ''} with: {words(around.map(byId))}.
              </small>
            )}
          </div>
        </div>
      </th>
      {features.map(f => {
        const now = busy?.id === f.id ? busy.on : isOn(m.rights, f),
          away = gone.includes(f),
          locked =
            stuck ||
            (!full && !can(m, mine, f, !now)
              ? now
                ? 'You cannot change this'
                : f.no && m.rights & f.no
                  ? 'Only somebody with full rights can lift a limit'
                  : 'You do not have this right yourself'
              : '');
        return (
          <td key={f.id} data-label={f.label}>
            {away ? (
              <small className="muted" title={`${m.name} may not use this on any device`}>
                Off everywhere
              </small>
            ) : (
              <>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={`${f.label} for ${m.name}`}
                  checked={now}
                  disabled={!!locked || !!busy}
                  title={locked || undefined}
                  onChange={() => save(l, f, !now)}
                />
                {f.id === 'desktop' && now && !full && !fullBy.length && !!(sum & RIGHT.viewOnly) && (
                  <small className="muted">View only</small>
                )}
              </>
            )}
          </td>
        );
      })}
      <td className="groups-more">
        {!stuck && features.length > 3 && (
          <Menu items={items} label={`Presets for ${m.name}`} align="right" className="btn quiet icon" width={250}>
            <Ellipsis size={16} aria-hidden />
          </Menu>
        )}
      </td>
    </tr>
  );
}
function Table({ lines, head, caption }: { lines: Line[]; head?: (l: Line) => ReactNode; caption: string }) {
  const [busy, setBusy] = useState<Record<string, { id: string; on: boolean }>>({}),
    features = lines[0]?.features ?? [],
    key = (l: Line) => ('device' in l.on ? l.on.device : '') + l.m.id;
  const write = (l: Line, f: Feature, on: boolean) => {
    setBusy(b => ({ ...b, [key(l)]: { id: f.id, on } }));
    return change(l.on, l.m, within(set(l.m.rights, f, on), l.mine, l.m.rights)).finally(() =>
      setBusy(({ [key(l)]: _, ...rest }) => rest),
    );
  };
  const save = (l: Line, f: Feature, on: boolean) => {
    if (l.m.rights === FULL) return openDialog(<LimitDialog l={l} start={f.id} />);
    const { lost, added } = sideEffects(l.m.rights, l.mine),
      text = `${f.label} is ${on ? 'on' : 'off'} for ${l.m.name}`;
    if (lost || added || (l.reach?.mine && !on))
      return openDialog(
        <Dialog
          title={`${f.label} ${on ? 'on' : 'off'} for ${l.m.name}?`}
          ok={on ? 'Switch on' : 'Switch off'}
          onOk={() => done(write(l, f, on), text)}
        >
          {about(l)}
          {l.reach?.mine && !on && <p>You are in this user group yourself.</p>}
          <Effects l={l} />
        </Dialog>,
      );
    void write(l, f, on).then(
      () => toast(text, 'ok'),
      (e: Error) => toast(e.message, 'bad'),
    );
  };
  const bulk = !head && lines.some(l => !fixed(l.m, l.mine)) && allows(lines[0].mine, 'manageUsers');
  return (
    <div className="groups-allowed">
      <div className="scroll">
        <table>
          <caption className="account-hidden">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Person or user group</th>
              {features.map(f => (
                <th key={f.id} scope="col">
                  {bulk ? (
                    <button
                      type="button"
                      title={`Switch ${f.label.toLowerCase()} for everybody`}
                      aria-label={`${f.label}, switch for everybody`}
                      onClick={() =>
                        openDialog(
                          <EverybodyDialog
                            lines={() => linesOf(('group' in lines[0].on && lines[0].on.group) || '')}
                            start={f.id}
                          />,
                        )
                      }
                    >
                      {f.label}
                      <ChevronDown size={12} aria-hidden />
                    </button>
                  ) : (
                    f.label
                  )}
                </th>
              ))}
              <td />
            </tr>
          </thead>
          <tbody>
            {lines.flatMap((l, i) => [
              head &&
              (i === 0 || (l.on as { device: string }).device !== (lines[i - 1].on as { device: string }).device) ? (
                <tr key={'h' + key(l)} className="groups-dev">
                  <td colSpan={features.length + 2}>{head(l)}</td>
                </tr>
              ) : null,
              <Row key={key(l)} l={l} busy={busy[key(l)]} save={save} />,
            ])}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const linesOf = (id: string): Line[] => {
  const g = groups.info(id);
  if (!g) return [];
  const on = { group: id },
    reach = groups.reach(on),
    features = FEATURES.filter(f => f.kinds.includes(g.kind)),
    // Somebody whose group explains everything is shown with the group, and only there.
    roles = byRole(people.data(), id);
  return g.members
    .filter(m => !roles.use || !roles.covers(m.id))
    .map(m => ({ m, on, mine: g.rights >>> 0, reach: reach[m.id], features }));
};

/** The tab "Allowed features" of a device group. */
export function Allowed({ id }: { id: string }) {
  const { g, lines, single, consent, roles } = useRaw(() => {
    const g = groups.info(id),
      roles = byRole(people.data(), id),
      features = FEATURES.filter(f => g && f.kinds.includes(g.kind));
    return {
      g,
      roles: roles.use,
      lines: linesOf(id),
      consent: g ? consentWords(g.consent | groups.options().consent) : [],
      single: groups.single(id).flatMap(d => {
        const on = { device: d.id },
          reach = groups.reach(on);
        return d.members.map((m): Line & { name: string } => ({
          m,
          on,
          mine: d.rights >>> 0,
          reach: reach[m.id],
          features,
          name: d.name,
        }));
      }),
    };
  });
  if (!g) return null;
  if (g.kind === 1 || g.kind === 4)
    return (
      <Panel>
        <Empty icon={ShieldOff} title="Nothing to switch here">
          <p>
            These devices have no agent, so there is no terminal and there are no files to allow. Who may use them is
            set in <a href={`#group-${id}-manage`}>Summary and access</a>.
          </p>
        </Empty>
      </Panel>
    );
  const manage = allows(g.rights, 'manageUsers'),
    names = new Map(single.map(s => [(s.on as { device: string }).device, s.name]));
  return (
    <div className="stack groups-page">
      <p className="groups-lead">
        {roles && !lines.length && !single.length ? (
          <>
            Everybody here has access through a group, and the group says what they may use. For single exceptions, add
            somebody who is in no group in <a href={`#group-${id}-manage`}>Summary and access</a>.
          </>
        ) : (
          <>
            What people may use on the devices of this group.{' '}
            {manage
              ? 'A switch is saved at once.'
              : 'You can see this, but not change it: you may not manage who has access.'}{' '}
            Who has access at all is set in <a href={`#group-${id}-manage`}>Summary and access</a>.
          </>
        )}
      </p>
      {roles && <AccessByRole id={id} />}
      {(!roles || lines.length > 0) && (
        <Panel
          title={roles ? 'Others, set one by one' : 'People and user groups'}
          flush
          action={
            manage && lines.some(l => !fixed(l.m, l.mine)) ? (
              <Button kind="quiet" onClick={() => openDialog(<EverybodyDialog lines={() => linesOf(id)} />)}>
                Switch for everybody
              </Button>
            ) : undefined
          }
        >
          {lines.length ? (
            <Table lines={lines} caption={`Allowed features in ${g.name}`} />
          ) : (
            <p className="muted groups-pad">Nobody has access to this group.</p>
          )}
        </Panel>
      )}
      {single.length > 0 && (
        <Panel title="Access to single devices" flush>
          <Table
            lines={single}
            caption="Allowed features on single devices"
            head={l => {
              const d = (l.on as { device: string }).device;
              return <a href={`#device-${d}-overview`}>{names.get(d)}</a>;
            }}
          />
        </Panel>
      )}
      <Panel title="Good to know">
        <ul className="groups-know">
          {g.kind === 2 && (
            <li>
              <b>Terminal, run commands and the agent console reach files and the registry too.</b> Switching off only
              Files or Registry does not stop somebody who still has one of those.
            </li>
          )}
          <li>
            <b>Any switch of the first {g.kind === 2 ? 'five' : 'three'} needs remote control</b>, and that also opens
            the network ports of a device through MeshCentral Router. What runs there still asks for its own password.
            To close it, take away "Remote control" and "Relay to other addresses" in Summary and access.
          </li>
          <li>
            <b>The agent itself always can do everything.</b> These switches decide what people may use. MeshCentral has
            no setting that takes an ability away from the agent on a computer.
          </li>
          <li>
            <b>A session that is open</b> stays open until it is closed. The switch counts for the next one.
          </li>
          <li>
            <b>For one person on every device</b>, set limits on their page
            {groups.info(id)?.members.some(m => !m.group && m.href) ? (
              <>
                : <a href="#users">Users</a>
              </>
            ) : (
              ''
            )}
            , "Limits on every device".
          </li>
          {g.kind === 2 && (
            <li>
              <b>Ask or tell the user first</b> is the other way: <a href={`#group-${id}-manage`}>User consent</a>. Now:{' '}
              {consent.join('. ') || 'not needed'}.
            </li>
          )}
        </ul>
      </Panel>
    </div>
  );
}
