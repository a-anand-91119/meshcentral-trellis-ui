import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useRaw } from '../../live/core.ts';
import { closeDialog, openDialog, useStore } from '../../store.ts';
import { Button, Dialog, Empty, Panel, Segmented, Tag } from '../../ui/kit.tsx';
import type { GroupUse } from './api.ts';
import { features, groups, statusOf, type Feature, type Goal, type Known, type Status } from './features.ts';
import { copiesOf, planText } from './health.ts';
import { HowTo } from './how.tsx';
import { server } from './index.ts';
import type { Now } from './state.ts';

const marks: Record<Status, { word: string; dot: string }> = {
  on: { word: 'On', dot: 'ok' },
  off: { word: 'Off', dot: 'off' },
  waiting: { word: 'Not running', dot: 'warn' },
  unknown: { word: 'Not known', dot: '' },
};
const filters = [
  { id: 'all', label: 'All' },
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
] as const;

export function Features({ now }: { now: Now }) {
  const [text, setText] = useState(''),
    [only, setOnly] = useState<(typeof filters)[number]['id']>('all'),
    about = useRaw(server.about),
    uses = useRaw(server.uses);
  const k: Known = {
    about,
    uses,
    setup: now.setup,
    plugins: now.info.plugins,
    pluginsOn: now.may.plugins,
    backups: now.plan.known ? `${planText(now.plan)}${now.plan.on ? `, kept for ${now.plan.keep} days` : ''}.` : '',
    copies: copiesOf(now.plan, now.drive).map(c => c.name),
  };
  const all = features.map(f => ({ f, status: statusOf(f, k) })),
    q = text.trim().toLowerCase();
  const fits = ({ f, status }: (typeof all)[number]) =>
    (only === 'all' || (only === 'on' ? status === 'on' : status === 'off' || status === 'waiting')) &&
    (!q || q.split(/\s+/).every(w => `${f.name} ${f.text} ${f.group} ${f.also ?? ''}`.toLowerCase().includes(w)));
  const shown = all.filter(fits),
    on = all.filter(x => x.status === 'on').length,
    unknown = all.filter(x => x.status === 'unknown').length;
  return (
    <>
      <div className="toolbar">
        <div className="search">
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label="Search features"
            placeholder="Search features"
            value={text}
            onChange={e => setText(e.target.value)}
          />
        </div>
        <Segmented label="Show" options={[...filters]} value={only} onChange={setOnly} />
        <span className="grow" />
        <span className="muted hide-s">
          {on} of {all.length} on{unknown ? `, ${unknown} not known` : ''}
        </span>
      </div>
      <p className="muted server-notes">
        {now.setup
          ? 'What is off is switched on in the file config.json on the server. Everything after that is set in this interface. "On" is what the server says about itself. "Set" is what the file says: if the file was changed, it counts after the next restart.'
          : 'The configuration of the server cannot be read here, so for some of these the page cannot tell whether they are on.'}
      </p>
      {!shown.length && (
        <Panel>
          <Empty icon={Search} title="Nothing fits">
            <Button
              onClick={() => {
                setText('');
                setOnly('all');
              }}
            >
              Show all
            </Button>
          </Empty>
        </Panel>
      )}
      {groups.map(g => {
        const rows = shown.filter(x => x.f.group === g);
        return (
          rows.length > 0 && (
            <Panel flush key={g} title={g}>
              <ul className="server-features">
                {rows.map(({ f, status }) => (
                  <Row key={f.id} f={f} status={status} k={k} now={now} />
                ))}
              </ul>
            </Panel>
          )
        );
      })}
    </>
  );
}

function Row({ f, status, k, now }: { f: Feature; status: Status; k: Known; now: Now }) {
  const mark =
      f.on.file && (status === 'on' || status === 'off')
        ? { ...marks[status], word: status === 'on' ? 'Set' : 'Not set' }
        : marks[status],
    note = status === 'on' ? f.note?.(k) : undefined,
    how = () => openDialog(<HowTo id={f.id} now={now} waiting={status === 'waiting'} />);
  return (
    <li>
      <span className="server-mark">
        <i className={`dot ${mark.dot}`} />
        {mark.word}
      </span>
      <div>
        <b>{f.name}</b>
        <p>{f.text}</p>
        {note && <small>{note}</small>}
      </div>
      <div className="server-goals">
        {status === 'on' ? (
          f.goals?.map(g => <GoalLink key={g.label} goal={g} />)
        ) : (
          <button
            type="button"
            className="textlink"
            onClick={how}
            aria-label={`${status === 'waiting' ? 'What to do' : 'How to switch it on'}: ${f.name}`}
          >
            {status === 'waiting' ? 'What to do' : 'How to switch it on'}
          </button>
        )}
      </div>
    </li>
  );
}
function GoalLink({ goal }: { goal: Goal }) {
  if ('to' in goal) return <a href={`#${goal.to}`}>{goal.label}</a>;
  return (
    <button type="button" className="textlink" onClick={() => openDialog(<GroupList what={goal.groups} />)}>
      {goal.label}
    </button>
  );
}

const lists: Record<GroupUse, { title: string; text: string; on: (days?: number) => string; none: string }> = {
  recording: {
    title: 'Recording by device group',
    text: 'You switch it in the settings of a group. Accounts and groups of people have a switch of their own, under Users.',
    on: () => 'Recorded',
    none: 'Not recorded',
  },
  invites: {
    title: 'Invitation codes by device group',
    text: 'You set the codes in the settings of a group.',
    on: () => 'Has a code',
    none: 'No code',
  },
  removal: {
    title: 'Removing devices by device group',
    text: 'You set the number of days in the settings of a group.',
    on: days => `After ${days} ${days === 1 ? 'day' : 'days'}`,
    none: 'Never',
  },
};
/** Things that are set per device group: where they are on, and the way to each group. */
function GroupList({ what }: { what: GroupUse }) {
  const uses = useRaw(() => server.usedBy(what)),
    names = useStore(s => s.groups),
    l = lists[what],
    useless = what === 'recording' && !server.about().devGroupSessionRecording,
    list = useMemo(() => [...names].sort((a, b) => a.name.localeCompare(b.name)), [names]);
  return (
    <Dialog title={l.title}>
      <p>
        {!useless
          ? l.text
          : server.about().usersSessionRecording || server.about().userGroupsSessionRecording
            ? 'This server only records chosen people, whatever device they use. You choose them under Users. To choose device groups as well, add "onlySelectedDeviceGroups": true to "sessionRecording" in config.json.'
            : 'This server records every session. To choose device groups, add "onlySelectedDeviceGroups": true to "sessionRecording" in config.json.'}
      </p>
      {useless ? null : !list.length ? (
        <p className="muted">You see no device groups.</p>
      ) : (
        <ul className="server-people server-boxed">
          {list.map(g => {
            const use = uses[g.id];
            return (
              <li key={g.id}>
                <div className="server-grow">
                  <a href={`#group-${g.id}-manage`} onClick={closeDialog}>
                    {g.name}
                  </a>
                </div>
                {use ? <Tag tone="ok">{l.on(use)}</Tag> : <span className="muted">{l.none}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
