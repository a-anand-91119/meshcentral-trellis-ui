import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Download, Plus, Upload } from 'lucide-react';
import type { Group, LogEvent } from '../../data/types.ts';
import { ago, csv, dateTime, plural, since } from '../../format.ts';
import { useRaw } from '../../live/core.ts';
import { get, openDialog, useStore } from '../../store.ts';
import { ConsentDialog, consentWords } from '../../ui/consent.tsx';
import { Button, confirmFirst, Facts, IconButton, Panel, Tag } from '../../ui/kit.tsx';
import { AddPeopleDialog, GroupPeople } from './access.tsx';
import { AddAgentDialog, fullRights, tabsFor } from './agents.tsx';
import { has, kindText, type GroupInfo, type Share } from './api.ts';
import { copy, done, saveFile } from './bits.tsx';
import {
  CodesDialog,
  DeleteGroupDialog,
  EditGroupDialog,
  FeaturesDialog,
  featureWords,
  NotesDialog,
  PolicyDialog,
  policyWords,
  RelayDialog,
} from './dialogs.tsx';
import { NotifySettingsDialog, notifyWords } from './notify.tsx';
import { groups } from './service.ts';
import { Summary } from './summary.tsx';

const Setting = ({
  title,
  value,
  action,
  run,
}: {
  title: string;
  value: ReactNode;
  action?: string;
  run?: () => void;
}) => (
  <div className="setting">
    <div>
      <b>{title}</b>
      <small className="muted">{value}</small>
    </div>
    {action && (
      <Button kind="quiet" aria-label={`${action} ${title.toLowerCase()}`} onClick={run}>
        {action}
      </Button>
    )}
  </div>
);

/** Reads a list from the server, and again whenever `watch` says it changed. */
function useList<T>(id: string, load: (id: string) => Promise<T[]>, what: 'shares' | 'events') {
  const [list, setList] = useState<T[]>(),
    [bad, setBad] = useState(''),
    rev = useStore(s => (what === 'events' ? 0 : s.devices.length));
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let on = true,
      timer = 0;
    const read = () =>
      load(id).then(
        l => {
          if (on) {
            setList(l);
            setBad('');
          }
        },
        (e: Error) => {
          if (on) setBad(e.message);
        },
      );
    void read();
    const stop = groups.watch(id, w => {
      if (w === what) {
        clearTimeout(timer);
        timer = window.setTimeout(read, 600);
      }
    });
    return () => {
      on = false;
      clearTimeout(timer);
      stop();
    };
  }, [id, rev, again]);
  return { list, bad, drop: (gone: T) => setList(l => l?.filter(x => x !== gone)), reload: () => setAgain(n => n + 1) };
}
const Waiting = ({ bad }: { bad: string }) =>
  bad ? (
    <p className="failed" role="alert">
      {bad}
    </p>
  ) : (
    <span className="spinner small" />
  );

function Shares({ g }: { g: GroupInfo }) {
  const { list, bad, drop, reload } = useList<Share>(g.id, groups.shares, 'shares');
  return (
    <Panel title="Guest links">
      {!list ? (
        <Waiting bad={bad} />
      ) : !list.length ? (
        <p className="muted">No guest has access to a device in this group.</p>
      ) : (
        list.map(s => (
          <div className="groups-member" key={s.device + s.id}>
            <div>
              <span className="groups-name">
                <b>{s.guest || 'Guest'}</b>
                {s.notes.map(n => (
                  <Tag key={n}>{n}</Tag>
                ))}
              </span>
              <small className="muted">
                {s.what} on <a href={`#device-${s.device}-overview`}>{s.deviceName}</a>. {s.when}
              </small>
            </div>
            {s.url && (
              <IconButton
                icon={Copy}
                label={`Copy the link for ${s.guest || 'guest'}`}
                onClick={() => void copy(s.url!, 'Link copied')}
              />
            )}
            {groups.mayEndShare(s, g.id) && (
              <Button
                kind="quiet"
                aria-label={`End the link for ${s.guest || 'guest'}`}
                onClick={() =>
                  confirmFirst('End this guest link?', 'End link', 'The link stops working at once.', () =>
                    done(
                      groups.endShare(s).then(
                        () => drop(s),
                        e => {
                          reload();
                          throw e;
                        },
                      ),
                      'Guest link ended',
                    ),
                  )
                }
              >
                End
              </Button>
            )}
          </div>
        ))
      )}
    </Panel>
  );
}
function GroupEvents({ g }: { g: GroupInfo }) {
  const { list, bad } = useList<LogEvent>(g.id, groups.events, 'events'),
    { people, devices } = useStore(s => s),
    [more, setMore] = useState(false);
  return (
    <Panel title="Recent events" flush>
      {!list ? (
        <div className="groups-pad">
          <Waiting bad={bad} />
        </div>
      ) : !list.length ? (
        <p className="muted groups-pad">Nothing in the latest events of this server.</p>
      ) : (
        <>
          <table className="events">
            <tbody>
              {list.slice(0, more ? 50 : 8).map(e => {
                const d = devices.find(x => x.id === e.device);
                return (
                  <tr key={e.id}>
                    <td className="when muted num">{ago(since(e))}</td>
                    <td>
                      {d && <a href={`#device-${d.id}-overview`}>{d.name}</a>}
                      {e.text}
                    </td>
                    <td className="hide-s muted">
                      {people.find(p => p.id === e.user)?.name ?? (e.user && decodeURIComponent(e.user))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {list.length > 8 && !more && (
            <div className="groups-pad">
              <Button kind="quiet" onClick={() => setMore(true)}>
                Show {list.length - 8} more
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
const safeName = (n: string) => n.replace(/[\\/:*?"<>|]/g, '_');
function exportCsv(g: GroupInfo) {
  const rows = get()
    .devices.filter(d => d.group === g.id)
    .map(d => [
      d.name,
      d.desc,
      d.osName,
      d.online ? 'Online' : 'Offline',
      d.seenAt ? new Date(d.seenAt).toISOString() : '',
      d.ip || d.publicIp,
      d.tags.join(' '),
      d.id,
    ]);
  saveFile(
    `${safeName(g.name)}.csv`,
    '\ufeff' + csv([['Name', 'Description', 'System', 'State', 'Last seen', 'Address', 'Tags', 'Id'], ...rows]),
    'text/csv',
  );
}

/** "Summary and access" of a device group. */
export function GroupSettings({ g: { id } }: { g: Group }) {
  const g = useRaw(() => groups.info(id)),
    devices = useStore(s => s.devices.filter(d => d.group === id).length),
    relay = useStore(s => s.devices.find(d => d.id === g?.relay)?.name);
  if (!g) return null;
  const o = groups.options(),
    edit = has(g, 'editGroup'),
    ways = tabsFor(g),
    open = (node: ReactNode) => () => openDialog(node),
    words = featureWords(g);
  return (
    <div className="stack groups-page">
      <Summary g={g} />
      <div className="groups-halves">
        <div className="stack">
          <Panel
            title="People with access"
            action={
              has(g, 'manageUsers') ? (
                <Button kind="quiet" icon={Plus} onClick={open(<AddPeopleDialog group={id} />)}>
                  Add
                </Button>
              ) : undefined
            }
          >
            <GroupPeople group={id} members={g.members} rights={g.rights} />
          </Panel>
          <Panel title="Devices">
            <p className="muted">
              {devices ? `${plural(devices, 'device')} in this group.` : 'No devices in this group yet.'}
            </p>
            <div className="row groups-acts">
              {ways.length > 0 && (
                <Button kind="primary" icon={Plus} onClick={open(<AddAgentDialog group={id} />)}>
                  Add devices
                </Button>
              )}
              {ways.some(t => t.id === 'import') && (
                <Button icon={Upload} onClick={open(<AddAgentDialog group={id} tab="import" />)}>
                  Import a list
                </Button>
              )}
              {devices > 0 && (
                <Button icon={Download} onClick={() => exportCsv(g)}>
                  Export as CSV
                </Button>
              )}
              {devices > 0 && g.kind === 1 && (
                <Button
                  icon={Download}
                  onClick={() =>
                    saveFile(
                      `${safeName(g.name)}.json`,
                      JSON.stringify(groups.exportAmt(id), null, 2),
                      'application/json',
                    )
                  }
                >
                  Export for MeshCommander
                </Button>
              )}
            </div>
          </Panel>
          {o.guestLinks && g.kind !== 4 && <Shares g={g} />}
        </div>
        <div className="stack">
          <Panel title="Settings">
            {g.kind !== 3 && (
              <Setting
                title="Features"
                value={words.length ? words.join('. ') : 'None turned on'}
                action={edit ? 'Edit' : undefined}
                run={open(<FeaturesDialog g={g} />)}
              />
            )}
            {g.kind === 2 && (
              <Setting
                title="User consent"
                value={consentWords(g.consent | o.consent).join('. ') || 'Not needed'}
                action={edit ? 'Edit' : undefined}
                run={open(
                  <ConsentDialog
                    title={`User consent for ${g.name}`}
                    value={g.consent}
                    inherited={o.consent}
                    note="Applies to every device in the group"
                    onSave={consent => done(groups.edit(id, { consent }), 'User consent saved')}
                  />,
                )}
              />
            )}
            {g.kind !== 3 && !o.settingsLocked && (
              <Setting
                title="My notifications"
                value={notifyWords(g.notify)}
                action="Edit"
                run={open(<NotifySettingsDialog groupId={id} />)}
              />
            )}
            {g.kind === 2 && o.inviteCodes && (edit || g.invite) && (
              <Setting
                title="Invitation codes"
                value={g.invite?.codes.join(', ') || 'Off'}
                action={edit ? 'Edit' : 'Show'}
                run={open(<CodesDialog g={g} edit={edit} />)}
              />
            )}
            {g.kind < 3 && o.amtManager && (
              <Setting
                title="Intel AMT policy"
                value={policyWords(g)}
                action={edit ? 'Edit' : undefined}
                run={open(<PolicyDialog g={g} />)}
              />
            )}
            {g.relay && (
              <Setting
                title="Relay device"
                value={relay ? <a href={`#device-${g.relay}-overview`}>{relay}</a> : 'A device you cannot see'}
                action={edit ? 'Change' : undefined}
                run={open(<RelayDialog g={g} />)}
              />
            )}
            {edit && (
              <Setting
                title="Notes"
                value="For the people who manage this group"
                action="Open"
                run={open(<NotesDialog g={g} />)}
              />
            )}
          </Panel>
          <Panel
            title="About"
            action={
              edit ? (
                <Button kind="quiet" onClick={open(<EditGroupDialog g={g} />)}>
                  Edit name and description
                </Button>
              ) : undefined
            }
          >
            <Facts
              rows={[
                ['Description', g.desc],
                ['Kind', kindText(g)],
                ['Address', g.kvm?.host],
                ['Username', g.kvm?.user],
                [
                  'Made by',
                  g.creator && (g.creator.href ? <a href={g.creator.href}>{g.creator.name}</a> : g.creator.name),
                ],
                ['Made on', g.created && dateTime(g.created)],
                [
                  'Id',
                  <span className="groups-id" key="id">
                    <code>{g.full.split('/').slice(2).join('/')}</code>
                    <IconButton
                      icon={Copy}
                      label="Copy the group id"
                      onClick={() => void copy(g.full.split('/').slice(2).join('/'), 'Group id copied')}
                    />
                  </span>,
                ],
              ]}
            />
          </Panel>
        </div>
      </div>
      <GroupEvents g={g} />
      {fullRights(g) && (
        <Panel title="Delete this group">
          <div className="setting">
            <div>
              <small className="muted">Removes the group and its devices from this server.</small>
            </div>
            <Button kind="danger" onClick={open(<DeleteGroupDialog g={g} />)}>
              Delete group
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}
