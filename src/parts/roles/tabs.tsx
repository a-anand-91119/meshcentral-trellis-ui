import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { plural } from '../../format.ts';
import { toast } from '../../store.ts';
import { Button, Panel, Toggle } from '../../ui/kit.tsx';
import { Pick, usePeople } from '../people/bits.tsx';
import {
  changesOf,
  isOn,
  mayChange,
  mayManage,
  peopleIn,
  PERMISSIONS,
  STARTS,
  textOf,
  type Permission,
  type Role,
} from './api.ts';
import { Progress } from './notices.tsx';
import {
  drafts,
  dropDraft,
  dropPlaces,
  placeDrafts,
  placesWith,
  roleWork,
  save,
  setDraft,
  setPlaceDraft,
  setPlaces,
} from './work.ts';

/* Two tabs of the page of a group: what its members may do, and where. Both wait for "Save". */

/** Stays at the top while the page scrolls, so that "Save" is always in view. */
function SaveBar({
  r,
  changes,
  children,
  rest,
  discard,
  run,
}: {
  r: Role;
  changes: number;
  children?: ReactNode;
  /** Shown while nothing was changed. */ rest: string;
  discard: () => void;
  /** Resolves to how much of it failed. */ run: () => Promise<number>;
}) {
  const d = usePeople(),
    { progress } = roleWork.use(),
    who = peopleIn(d, r).length;
  const start = async () => {
    try {
      const bad = await run();
      discard();
      if (!bad) toast(who ? `Saved for ${plural(who, 'person', 'people')}` : 'Saved', 'ok');
    } catch (e) {
      toast((e as Error).message, 'bad');
    }
  };
  return (
    <div className="toolbar roles-bar" role="region" aria-label="Changes">
      {children}
      <span className="row">
        {progress ? (
          <Progress />
        ) : changes ? (
          <>
            <span className="muted" role="status">
              {plural(changes, 'change')}
              {who > 0 && `, for ${plural(who, 'person', 'people')}`}
            </span>
            <Button kind="quiet" onClick={discard}>
              Discard
            </Button>
            <Button kind="primary" onClick={() => void start()}>
              Save
            </Button>
          </>
        ) : (
          <span className="muted">{rest}</span>
        )}
      </span>
    </div>
  );
}

const PARTS: [part: Permission['part'], title: string][] = [
  ['devices', 'On their devices'],
  ['manage', 'Managing device groups'],
  ['server', 'On this server'],
];
export function PermissionsTab({ r }: { r: Role }) {
  const d = usePeople(),
    now = drafts.use()[r.g._id]?.allowed ?? r,
    { progress } = roleWork.use(),
    own = peopleIn(d, r).some(u => u._id === d.me._id),
    fixed = !mayChange(d, r) || own,
    still = fixed || !!progress,
    changes = now.all !== r.all ? 1 : now.all ? 0 : changesOf(r, now).length;
  const put = (all: boolean, may: string[]) => setDraft(r, { all, every: all || r.every, may });
  return (
    <>
      <SaveBar
        r={r}
        changes={changes}
        rest={
          now.all
            ? 'Everything is on'
            : `${PERMISSIONS.filter(p => isOn(now, p.id)).length} of ${PERMISSIONS.length} on`
        }
        discard={() => dropDraft(r)}
        run={() => {
          const { seen, allowed } = drafts.get()[r.g._id];
          return save(seen, { text: textOf(seen), allowed });
        }}
      >
        {!fixed && !now.all && (
          <Pick
            name="Start from a preset"
            value=""
            options={[['', 'Start from a preset'], ...STARTS.filter(s => !s.all).map(s => [s.id, s.name] as const)]}
            onChange={id => {
              const start = STARTS.find(s => s.id === id);
              if (start && !progress) put(false, start.may);
            }}
          />
        )}
      </SaveBar>
      {fixed && (
        <p className="muted">
          {!mayManage(d)
            ? 'Only a full administrator can change permissions.'
            : own
              ? 'You are in this group, and nobody can change their own rights. Another administrator can.'
              : 'These can only be changed from inside the domain of this group.'}
        </p>
      )}
      <Panel>
        <Toggle
          label="Full administrator"
          hint="Everything, on every device group and on this server"
          value={now.all}
          disabled={still}
          onChange={all => put(all, now.may)}
        />
        {now.all && !r.all && (
          <p className="roles-warn">
            Every member can then do everything on this server, also change and delete other administrators.
          </p>
        )}
      </Panel>
      {!now.all &&
        PARTS.map(([part, title]) => {
          const list = PERMISSIONS.filter(p => p.part === part),
            ids = list.map(p => p.id),
            on = list.filter(p => isOn(now, p.id)).length;
          return (
            <Panel
              key={part}
              flush
              title={title}
              action={
                <span className="row">
                  <small className="num">
                    {on} of {list.length} on
                  </small>
                  {/* Nobody gets the whole server by one click. That is what the full administrator is for. */}
                  {!fixed && part !== 'server' && (
                    <Button
                      kind="quiet"
                      disabled={still}
                      aria-label={`${title}: ${on === list.length ? 'all off' : 'all on'}`}
                      onClick={() =>
                        put(
                          false,
                          on === list.length
                            ? now.may.filter(id => !ids.includes(id))
                            : [...new Set([...now.may, ...ids])],
                        )
                      }
                    >
                      {on === list.length ? 'All off' : 'All on'}
                    </Button>
                  )}
                </span>
              }
            >
              <div className="roles-grid">
                {list.map(p => {
                  const idle = !!p.needs && !isOn(now, p.needs),
                    hint = idle ? 'Needs the desktop' : p.hint;
                  return (
                    <label key={p.id} className={idle ? 'muted' : ''}>
                      <span>
                        {p.label}
                        {hint && <small>{hint}</small>}
                      </span>
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label={p.label}
                        className={!r.all && r.may.includes(p.id) !== now.may.includes(p.id) ? 'roles-new' : ''}
                        checked={isOn(now, p.id)}
                        disabled={still || idle}
                        onChange={e =>
                          put(false, e.target.checked ? [...now.may, p.id] : now.may.filter(x => x !== p.id))
                        }
                      />
                    </label>
                  );
                })}
              </div>
            </Panel>
          );
        })}
      <ul className="roles-notes muted">
        <li>
          Whoever makes a device group can always change it, give others access, write notes, send messages and make
          guest links there. All other limits of the group count there too.
        </li>
        <li>
          Desktop, terminal and files all need remote control, which also opens RDP, VNC and other ports of a device
          through MeshCentral. What runs there asks for its own password.
        </li>
      </ul>
    </>
  );
}

const FIRST = 100;
export function PlacesTab({ r }: { r: Role }) {
  const d = usePeople(),
    draft = placeDrafts.use()[r.g._id],
    { progress } = roleWork.use(),
    [q, setQ] = useState(''),
    fixed = !mayChange(d, r) || r.all,
    still = fixed || !!progress,
    { list, every, on, changes } = placesWith(d, r, draft),
    found = list
      .filter(p => p.name.toLowerCase().includes(q.trim().toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    n = list.filter(on).length;
  return (
    <>
      <SaveBar
        r={r}
        changes={changes}
        rest={every ? 'All device groups' : `${n} of ${plural(list.length, 'device group')}`}
        discard={() => dropPlaces(r)}
        run={() => {
          const next = placesWith(d, r, placeDrafts.get()[r.g._id]);
          return setPlaces(
            r,
            next.every,
            next.list.filter(next.on).map(p => p._id),
          );
        }}
      >
        {!every && list.length > 8 && (
          <span className="search">
            <Search size={15} aria-hidden />
            <input
              type="search"
              aria-label="Search device groups"
              placeholder={`Search ${list.length} device groups`}
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </span>
        )}
      </SaveBar>
      <Panel>
        <Toggle
          label="All device groups"
          hint={
            r.all
              ? 'Always, for a full administrator'
              : 'When a new one is made, the page Groups reminds you to add it here too'
          }
          value={every}
          disabled={still}
          onChange={x => setPlaceDraft(d, r, { every: x, on: draft?.on ?? {} })}
        />
      </Panel>
      {!every && (
        <Panel title="Only these" flush>
          <div className="roles-places">
            {found.slice(0, FIRST).map(p => (
              <label key={p._id}>
                <input
                  type="checkbox"
                  checked={on(p)}
                  disabled={still}
                  onChange={e =>
                    setPlaceDraft(d, r, { every: draft?.every, on: { ...draft?.on, [p._id]: e.target.checked } })
                  }
                />
                <span>{p.name}</span>
              </label>
            ))}
            {found.length > FIRST && (
              <p className="muted">{found.length - FIRST} more. Type above to narrow the list.</p>
            )}
            {!found.length && (
              <p className="muted">{list.length ? 'No device group matches.' : 'There are no device groups yet.'}</p>
            )}
          </div>
        </Panel>
      )}
      {!r.all && !every && (
        <p className="muted">
          One person can get more device groups on the page <a href="#users">Users</a>, with the same permissions.
        </p>
      )}
    </>
  );
}
