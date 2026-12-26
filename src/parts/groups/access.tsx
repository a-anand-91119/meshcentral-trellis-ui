import { useState } from 'react';
import { ArrowLeft, Search, UserPlus, Users } from 'lucide-react';
import { allows, FULL, RIGHT, useRaw } from '../../live/core.ts';
import { openDialog, toast } from '../../store.ts';
import { Avatar, Button, confirmFirst, Dialog, IconButton, Tag } from '../../ui/kit.tsx';
import { RightsFields, rightsWords, sideEffects, within } from '../../ui/rights.tsx';
import type { Member, Target } from './api.ts';
import { done, fail, Tick } from './bits.tsx';
import { groups } from './service.ts';

const LIMIT_BITS =
  RIGHT.viewOnly |
  RIGHT.limitedInput |
  RIGHT.noDesktop |
  RIGHT.noTerminal |
  RIGHT.noFiles |
  RIGHT.noRegistry |
  RIGHT.noSoftware |
  RIGHT.noAmt |
  RIGHT.limitEvents;
const start = RIGHT.remote | RIGHT.wake | RIGHT.resetOff | RIGHT.notes | RIGHT.chatNotify | RIGHT.details;
const level = (on: Target) => ('group' in on ? 'group' : 'device');
const people = (n: number) => (n === 1 ? 'Access saved' : `Access saved for ${n}`);
/** The server lets nobody change their own entry, and only full administrators may touch other full administrators or lift limits. */
const mayEdit = (m: Member, mine: number) =>
  !m.me && allows(mine, 'manageUsers') && (mine >>> 0 === FULL || m.rights !== FULL);
const mayRemove = (m: Member, mine: number) => mayEdit(m, mine) && (mine >>> 0 === FULL || !(m.rights & LIMIT_BITS));

/** Search and pick several people or user groups. Names the list does not know can be typed, the server looks them up. */
function PeoplePicker({
  taken,
  picked,
  onChange,
}: {
  taken: string[];
  picked: string[];
  onChange: (p: string[]) => void;
}) {
  const [q, setQ] = useState(''),
    everyone = useRaw(() => groups.contacts()),
    all = everyone.filter(c => !taken.includes(c.id)),
    words = q.toLowerCase().trim();
  const hits = all.filter(c => `${c.name} ${c.hint}`.toLowerCase().includes(words)),
    typed = q
      .split(',')
      .map(t => t.trim())
      .filter(t => t && !/[/\s]/.test(t) && !picked.includes(t)),
    seen = everyone.some(c => !c.group),
    known = hits.length > 0 && !q.includes(',');
  const flip = (id: string) => onChange(picked.includes(id) ? picked.filter(p => p !== id) : [...picked, id]),
    label = (id: string) => all.find(c => c.id === id)?.name ?? id;
  const addTyped = () => {
    if (typed.length) {
      onChange([...picked, ...typed]);
      setQ('');
    }
  };
  return (
    <div className="groups-picker">
      <span className="search">
        <Search size={15} aria-hidden />
        <input
          autoFocus
          type="search"
          value={q}
          aria-label="Search people and user groups"
          placeholder={seen ? 'Search people and user groups' : 'Type usernames, separated by commas'}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (known && seen && words) {
              flip(hits[0].id);
              setQ('');
            } else addTyped();
          }}
        />
      </span>
      {picked.length > 0 && (
        <div className="tags">
          {picked.map(id => (
            <button
              key={id}
              type="button"
              className="tag"
              title="Remove"
              aria-label={`Remove ${label(id)}`}
              onClick={() => flip(id)}
            >
              {label(id)} ×
            </button>
          ))}
        </div>
      )}
      <div className="groups-list" role="group" aria-label="People and user groups">
        {hits.slice(0, 100).map(c => (
          <label key={c.id}>
            <input type="checkbox" checked={picked.includes(c.id)} onChange={() => flip(c.id)} />
            <span>
              <b>{c.name}</b>{' '}
              <small className="muted">
                {c.group ? `User group${c.hint && c.hint !== 'User group' ? `, ${c.hint}` : ''}` : c.hint}
              </small>
            </span>
          </label>
        ))}
        {hits.length > 100 && <p className="muted">{hits.length - 100} more. Type to narrow the list.</p>}
        {(!known || !seen) && typed.length > 0 ? (
          <Button icon={UserPlus} onClick={addTyped}>
            Add {typed.join(', ')}
          </Button>
        ) : !seen ? (
          <p className="muted">You cannot see the list of accounts. Type the usernames of people to add them.</p>
        ) : (
          !hits.length && <p className="muted">{words ? 'Nobody matches.' : 'There is nobody else to add.'}</p>
        )}
      </div>
      {groups.options().signInFirst && (
        <p className="muted">People need to sign in to this server once before they can be added.</p>
      )}
    </div>
  );
}
const split = (picked: string[]) => ({
  ids: picked.filter(p => p.includes('/')),
  names: picked.filter(p => !p.includes('/')),
});

/** Adding people to a device group. */
export function AddPeopleDialog({ group }: { group: string }) {
  const g = useRaw(() => groups.info(group)),
    [picked, setPicked] = useState<string[]>([]),
    [rights, setRights] = useState(() => within(start, g?.rights ?? 0));
  if (!g) return null;
  return (
    <Dialog
      wide
      title={`Give access to ${g.name}`}
      ok={picked.length > 1 ? `Add ${picked.length}` : 'Add'}
      onOk={async () =>
        picked.length
          ? done(groups.give({ group }, split(picked), rights), people(picked.length))
          : fail('Choose at least one person or user group.')
      }
    >
      <div className="groups-split">
        <PeoplePicker taken={g.members.map(m => m.id)} picked={picked} onChange={setPicked} />
        <div className="stack">
          <RightsFields value={rights} onChange={setRights} mine={g.rights} />
        </div>
      </div>
    </Dialog>
  );
}
/** The server drops every right the editor does not hold, even ones they did not touch. That needs a yes first. */
function SideEffects({
  m,
  on,
  mine,
  agreed,
  onAgree,
}: {
  m: Member;
  on: Target;
  mine: number;
  agreed: boolean;
  onAgree: (v: boolean) => void;
}) {
  const { lost, added } = sideEffects(m.rights, mine);
  if (!lost && !added) return null;
  return (
    <div className="groups-warn" role="note">
      {lost > 0 && (
        <p>
          You do not have every right {m.name} has, and you cannot pass on what you do not have. Saving takes away:{' '}
          <b>{rightsWords(lost, level(on))}</b>.
        </p>
      )}
      {added > 0 && (
        <p>
          Your own limits are added: <b>{rightsWords(added, level(on))}</b>.
        </p>
      )}
      <Tick label={`Save this for ${m.name} anyway`} value={agreed} onChange={onAgree} />
    </div>
  );
}
const checked = (m: Member, mine: number, agreed: boolean) => {
  const { lost, added } = sideEffects(m.rights, mine);
  if ((lost || added) && !agreed) fail('Tick the box first, or ask somebody with full rights to make this change.');
};
function EditDialog({ on, m, mine }: { on: Target; m: Member; mine: number }) {
  const [v, setV] = useState(() => within(m.rights, mine, m.rights)),
    [agreed, setAgreed] = useState(false);
  return (
    <Dialog
      wide
      title={`Rights of ${m.name}`}
      ok="Save"
      onOk={async () => {
        checked(m, mine, agreed);
        return done(groups.give(on, { ids: [m.id], names: [], was: m.rights }, v), 'Rights saved');
      }}
    >
      <SideEffects m={m} on={on} mine={mine} agreed={agreed} onAgree={setAgreed} />
      <RightsFields value={v} onChange={setV} on={level(on)} mine={mine} was={m.rights} />
    </Dialog>
  );
}

export function MemberRow({
  m,
  on,
  mine,
  edit,
  remove,
}: {
  m: Member;
  on: Target;
  mine: number;
  edit: () => void;
  remove: () => void;
}) {
  return (
    <div className="groups-member">
      {m.group ? (
        <span className="avatar" aria-hidden>
          <Users size={14} />
        </span>
      ) : (
        <Avatar name={m.name} />
      )}
      <div>
        <span className="groups-name">
          {m.href ? <a href={m.href}>{m.name}</a> : <b>{m.name}</b>}
          {m.group && <Tag>User group</Tag>}
          {m.me && <Tag>You</Tag>}
        </span>
        <small className="muted">{rightsWords(m.rights, level(on))}</small>
      </div>
      {mayEdit(m, mine) && (
        <Button kind="quiet" aria-label={`Edit the rights of ${m.name}`} onClick={edit}>
          Edit
        </Button>
      )}
      {mayRemove(m, mine) && (
        <Button kind="quiet" aria-label={`Remove ${m.name}`} onClick={remove}>
          Remove
        </Button>
      )}
    </div>
  );
}
/** The people of a device group, on its page. */
export function GroupPeople({ group, members, rights }: { group: string; members: Member[]; rights: number }) {
  const on = { group };
  return (
    <div>
      {members.map(m => (
        <MemberRow
          key={m.id}
          m={m}
          on={on}
          mine={rights}
          edit={() => openDialog(<EditDialog on={on} m={m} mine={rights} />)}
          remove={() =>
            confirmFirst(
              `Remove ${m.name}?`,
              'Remove',
              m.group
                ? 'Its members lose the access this user group gives to these devices.'
                : 'They lose access to these devices, unless a user group or a single device still gives it.',
              () => done(groups.take(on, m.id), 'Access removed'),
            )
          }
        />
      ))}
      {!members.length && <p className="muted">Nobody has access.</p>}
    </div>
  );
}

/** Who has access to one device on top of its device group. Everything happens inside one dialog. */
export function AccessDialog({ deviceId }: { deviceId: string }) {
  const d = useRaw(() => groups.access(deviceId)),
    on = { device: deviceId },
    [view, setView] = useState<'list' | 'add' | { edit: Member } | { remove: Member }>('list');
  const [picked, setPicked] = useState<string[]>([]),
    [rights, setRights] = useState(0),
    [agreed, setAgreed] = useState(false),
    back = () => {
      setView('list');
      return false as const;
    };
  if (!d)
    return (
      <Dialog title="Access">
        <p>This device is no longer available.</p>
      </Dialog>
    );
  const mine = d.rights,
    save = (p: Promise<unknown>, text: string) =>
      p.then(() => {
        toast(text, 'ok');
        return back();
      });
  const head = (text: string) => (
    <div className="groups-back">
      <IconButton icon={ArrowLeft} label="Back to the list" onClick={back} />
      <h3>{text}</h3>
    </div>
  );
  // The key makes each step a dialog of its own, so an old error does not stay behind.
  if (view === 'add')
    return (
      <Dialog
        key="add"
        wide
        title={`Access to ${d.name}`}
        ok={picked.length > 1 ? `Add ${picked.length}` : 'Add'}
        onOk={async () =>
          picked.length
            ? save(groups.give(on, split(picked), rights), people(picked.length))
            : fail('Choose at least one person or user group.')
        }
      >
        {head('Give access')}
        <div className="groups-split">
          <PeoplePicker taken={d.members.map(m => m.id)} picked={picked} onChange={setPicked} />
          <div className="stack">
            <RightsFields value={rights} onChange={setRights} on="device" mine={mine} />
          </div>
        </div>
      </Dialog>
    );
  if (typeof view === 'object' && 'edit' in view)
    return (
      <Dialog
        key="edit"
        wide
        title={`Access to ${d.name}`}
        ok="Save"
        onOk={async () => {
          checked(view.edit, mine, agreed);
          return save(
            groups.give(on, { ids: [view.edit.id], names: [], was: view.edit.rights }, rights),
            'Rights saved',
          );
        }}
      >
        {head(`Rights of ${view.edit.name}`)}
        <SideEffects m={view.edit} on={on} mine={mine} agreed={agreed} onAgree={setAgreed} />
        <RightsFields value={rights} onChange={setRights} on="device" mine={mine} was={view.edit.rights} />
      </Dialog>
    );
  if (typeof view === 'object')
    return (
      <Dialog
        key="remove"
        danger
        title={`Access to ${d.name}`}
        ok="Remove"
        onOk={() => save(groups.take(on, view.remove.id), 'Access removed')}
      >
        {head(`Remove ${view.remove.name}?`)}
        <p>They keep the access the device group gives them.</p>
      </Dialog>
    );
  return (
    <Dialog key="list" title={`Access to ${d.name}`}>
      <p className="muted">
        People and user groups with access to this device only, on top of the ones in its device group.
      </p>
      <div>
        {d.members.map(m => (
          <MemberRow
            key={m.id}
            m={m}
            on={on}
            mine={mine}
            edit={() => {
              setRights(within(m.rights, mine, m.rights));
              setAgreed(false);
              setView({ edit: m });
            }}
            remove={() => setView({ remove: m })}
          />
        ))}
        {!d.members.length && <p>Nobody has been added to this device.</p>}
      </div>
      {allows(mine, 'manageUsers') && (
        <div>
          <Button
            icon={UserPlus}
            onClick={() => {
              setPicked([]);
              setRights(within(start, mine));
              setView('add');
            }}
          >
            Give access
          </Button>
        </div>
      )}
    </Dialog>
  );
}
