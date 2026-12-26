import { Suspense, lazy, useEffect, useState } from 'react';
import {
  CircleHelp,
  Download,
  Eye,
  Folder,
  Info as InfoIcon,
  Lock,
  MapPin,
  MessageSquare,
  Monitor,
  Pencil,
  ScrollText,
  SquareTerminal,
  TriangleAlert,
} from 'lucide-react';
import { backend, type PowerDay } from '../../backend.ts';
import type { Device } from '../../data/types.ts';
import { useProblems } from '../health/problems.ts';
import { dateTime, gb, hours, plural } from '../../format.ts';
import { LIVE } from '../../mode.ts';
import { openDevice, openDialog, set, useStore } from '../../store.ts';
import { ConsentDialog, consentWords } from '../../ui/consent.tsx';
import { Button, Facts, IconButton, Meter, Panel, Tag } from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import { canEditPorts, ForgetCredentialsDialog, ports, PortsDialog, savedCredentials } from '../direct/index.tsx';
import { AccessDialog } from '../groups/access.tsx';
import { groups } from '../groups/service.ts';
import { NotifySettingsDialog, notifyWords } from '../groups/notify.tsx';
import { EventList } from '../library/events.tsx';
import { EditDialog, RunDialog, TagList } from './actions.tsx';
import type { Info, Load } from './api.ts';
import { follow, said } from './bits.tsx';
import { device } from './index.ts';
import { useShown } from './shown.ts';
import { wait } from './info.ts';
import { openRouter, openWeb } from './links.tsx';
import { HelpButton, Sessions, seen } from './tools.tsx';

const Place = lazy(() => import('./place.tsx'));
export const openPlace = (id: string) =>
  openDialog(
    <Suspense fallback={null}>
      <Place id={id} />
    </Suspense>,
  );

/** Last seven days of power state as hour blocks. */
function PowerWeek({ d }: { d: Device }) {
  const [days, setDays] = useState<PowerDay[]>(),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    device.week(d).then(
      w => {
        if (on) setDays(w);
      },
      () => {
        if (on) setFailed(true);
      },
    );
    return () => {
      on = false;
    };
  }, [d.id, d.online]);
  if (!days)
    return failed ? (
      <p className="muted">The server keeps no power history for this device.</p>
    ) : (
      <span className="spinner" />
    );
  const word = { on: 'On', sleep: 'Asleep', off: 'Off or unreachable', '': '' },
    all = days.flatMap(x => x.parts),
    sum = (l: typeof all) => Math.round(l.reduce((n, x) => n + x.to - x.from, 0) / 36e5);
  return (
    <div
      className="week"
      role="img"
      aria-label={`Power state for the last seven days, on for ${sum(all.filter(x => x.state === 'on'))} of ${sum(all)} hours`}
    >
      {days.map(({ name, parts }) => (
        <div key={name}>
          <span>{name}</span>
          <div>
            {parts.map(x => (
              <i
                key={x.from}
                className={x.state}
                style={{ left: `${x.at * 100}%`, width: `calc(max(3px, ${x.size * 100}%) - 1px)` }}
                title={`${word[x.state]} from ${dateTime(x.from)} to ${dateTime(x.to)}`}
              />
            ))}
          </div>
        </div>
      ))}
      <footer>
        <span />
        <div>
          <span>00</span>
          <span>06</span>
          <span>12</span>
          <span>18</span>
          <span>24</span>
        </div>
      </footer>
      <p className="legend">
        <i className="on" />
        On
        <i className="sleep" />
        Asleep
        <i />
        Off
      </p>
    </div>
  );
}
/** Everyone who sees the device may read the notes. Writing them takes a right of its own. */
function NoteBox({ id, edit }: { id: string; edit: boolean }) {
  const rich = device.place().markdown,
    [t, setT] = useState(''),
    [saved, setSaved] = useState<string>(),
    [failed, setFailed] = useState(''),
    [html, setHtml] = useState('');
  useEffect(() => {
    let on = true;
    setSaved(undefined);
    device.notes(id).then(
      n => {
        if (on) {
          setT(n);
          setSaved(n);
        }
      },
      (e: Error) => {
        if (on) setFailed(e.message);
      },
    );
    return () => {
      on = false;
    };
  }, [id]);
  useEffect(() => {
    let on = true;
    if (rich && saved)
      device.formatted(saved).then(
        h => {
          if (on) setHtml(h);
        },
        () => undefined,
      );
    else setHtml('');
    return () => {
      on = false;
    };
  }, [rich, saved]);
  const save = () => {
      void report(
        device.saveNotes(id, t).then(() => setSaved(t)),
        'Notes saved',
      );
    },
    changed = saved !== undefined && t !== saved;
  return (
    <Panel title="Notes" action={changed && <Button onClick={save}>Save</Button>}>
      {html && !changed && <div className="device-note" dangerouslySetInnerHTML={{ __html: html }} />}
      {edit ? (
        <>
          <textarea
            rows={3}
            value={t}
            disabled={saved === undefined}
            onChange={e => setT(e.target.value)}
            placeholder={failed || 'Anything the next person should know'}
            aria-label="Device notes"
          />
          {rich && <small>Markdown works here</small>}
        </>
      ) : failed ? (
        <p className="muted">{failed}</p>
      ) : (
        !html && (
          <p className={saved ? 'device-plain' : 'muted'}>
            {saved ?? 'Reading'}
            {saved === '' && 'None'}
          </p>
        )
      )}
    </Panel>
  );
}
function Usage({ d, hidden }: { d: Device; hidden: boolean }) {
  const [use, setUse] = useState<Load>(),
    shown = useShown(hidden);
  useEffect(() => {
    if (!d.online) setUse(undefined);
    return d.online && shown ? device.load(d.id, setUse) : undefined;
  }, [d.id, d.online, shown]);
  return (
    <div className="meters">
      {!d.online ? (
        <p className="muted">Live usage appears when the device is online.</p>
      ) : !use ? (
        <p className="muted">Asking the agent</p>
      ) : (
        <>
          {use.cpu !== undefined && <Meter label="Processor" value={use.cpu} />}
          {use.memory !== undefined && (
            <Meter
              label="Memory"
              value={use.memory}
              text={d.ram ? `${(d.ram * use.memory).toFixed(1)} of ${d.ram} GB` : undefined}
            />
          )}
        </>
      )}
      {d.disks.map(x => (
        <Meter
          key={x.name}
          label={x.label ? `${x.label} (${x.name})` : `Disk ${x.name}`}
          value={x.used}
          text={`${gb(x.size * x.used)} of ${gb(x.size)}`}
        />
      ))}
    </div>
  );
}

export function Overview({ d, i, hidden }: { d: Device; i: Info; hidden: boolean }) {
  const group = useStore(s => s.groups.find(g => g.id === d.group)),
    bad = useProblems()
      .of(d.id)
      .filter(f => f.kind !== 'help')
      .map(f => f.text),
    { may } = i,
    tab = (t: Info['tabs'][number]) => i.tabs.includes(t);
  useEffect(() => {
    if (LIVE && may.details) void backend.details(d.id);
  }, [d.id, may.details]); // fills in the model, memory and disks
  const rules = groups.access(d.id),
    port = ports(d),
    kept = savedCredentials(d),
    router = device.routerLinks(d.id),
    consent = consentWords(i.consent | i.consentAll),
    log = device.tool('powerlog', d.id);
  const open = (n: React.ReactNode) => () => openDialog(n);
  return (
    <div className="overview">
      <div className="stack">
        {i.help.map(h => (
          <div key={h.app} className="callout warn">
            <CircleHelp size={18} aria-hidden />
            <div>
              <b>{d.users[0]?.split('\\').pop() ?? 'The user'} asked for help</b>
              <p>{h.text}</p>
            </div>
            {may.chat && (
              <Button icon={MessageSquare} onClick={() => set({ chat: d.id })}>
                Reply
              </Button>
            )}
            <HelpButton i={i} app={h.app} />
          </div>
        ))}
        {i.messages.map((m, n) => (
          <div key={n} className="callout">
            <InfoIcon size={18} aria-hidden />
            <div>{m.text}</div>
          </div>
        ))}
        {bad.length > 0 && (
          <div className="callout">
            <TriangleAlert size={18} aria-hidden />
            <div>
              <b>{bad.join(', ')}</b>
              {i.reboot && <p>Restart needed by {i.reboot}</p>}
            </div>
          </div>
        )}
        {i.open.length > 0 && (
          <Panel title="Connected right now">
            <Sessions i={i} />
          </Panel>
        )}
        <div className="quick">
          {(
            [
              ['desktop', 'Desktop', Monitor],
              ['terminal', 'Terminal', SquareTerminal],
              ['files', 'Files', Folder],
            ] as const
          )
            .filter(([v]) => tab(v))
            .map(([v, l, I]) => (
              <button type="button" key={v} onClick={() => openDevice(d.id, v)}>
                <I size={20} aria-hidden />
                <b>{l}</b>
              </button>
            ))}
          {(may.run || may.shellConsole) && (
            <button type="button" onClick={open(<RunDialog ids={[d.id]} />)}>
              <ScrollText size={20} aria-hidden />
              <b>Run commands</b>
            </button>
          )}
          {may.kvm && (
            <button
              type="button"
              onClick={() => {
                const u = device.kvmPage(d.id);
                if (u) window.open(u, '_blank', 'noopener');
              }}
            >
              <Eye size={20} aria-hidden />
              <b>Remote control</b>
            </button>
          )}
        </div>
        {i.kind === 2 && (
          <Panel title="Usage now">
            <Usage d={d} hidden={hidden} />
          </Panel>
        )}
        {i.kind !== 3 && device.place().powerLine && (
          <Panel
            title="Power, last seven days"
            action={
              log && <IconButton icon={Download} label="Download the power history" onClick={() => follow(log)} />
            }
          >
            <PowerWeek d={d} />
          </Panel>
        )}
        <Panel
          flush
          title="Recent events"
          action={
            <Button kind="quiet" onClick={() => openDevice(d.id, 'events')}>
              See all
            </Button>
          }
        >
          <EventList device={d.id} limit={5} />
        </Panel>
      </div>
      <div className="stack">
        <Panel
          title="Device"
          action={
            may.edit && (
              <Button kind="quiet" icon={Pencil} onClick={open(<EditDialog d={d} />)}>
                Edit
              </Button>
            )
          }
        >
          <Facts
            rows={[
              ['Description', i.desc],
              ['Name in the system', i.rname],
              ['Address', i.host],
              ['Port', i.port && [i.port.type, i.port.number].filter(Boolean).join(' ')],
              ['Operating system', i.os ?? (i.agent ? d.osName : undefined)],
              [
                'Signed in',
                i.kind === 2 ? (
                  i.users.length ? (
                    <span className="device-people">
                      {i.users.map(u => (
                        <span key={u.name}>
                          {u.name}
                          {u.other && <small>{u.other}</small>}
                          {u.locked && (
                            <span className="status muted" title="The screen is locked">
                              <Lock size={12} aria-hidden />
                              Locked
                            </span>
                          )}
                        </span>
                      ))}
                    </span>
                  ) : (
                    'Nobody'
                  )
                ) : undefined,
              ],
              ['Idle for', i.idle && wait(i.idle)],
              ['Local address', d.ip && <span className="num">{d.ip}</span>],
              ['Public address', d.publicIp && <span className="num">{d.publicIp}</span>],
              [
                'Running for',
                d.online && d.uptime !== undefined ? (d.uptime ? hours(d.uptime) : 'Less than an hour') : undefined,
              ],
              ['Power', i.power],
              ['Last seen', seen(i)],
              ['First seen', i.firstSeen && dateTime(i.firstSeen)],
              ['Model', d.model],
              ['Serial number', d.serial],
              ['Battery', i.battery && `${i.battery.level}%, ${i.battery.plugged ? 'plugged in' : 'on battery'}`],
              ['Tags', i.tags.length ? <TagList tags={i.tags} /> : 'None'],
              [
                'Location',
                may.location && (i.spots.length || may.edit) ? (
                  <button type="button" className="textlink device-spot" onClick={() => openPlace(d.id)}>
                    <MapPin size={13} aria-hidden />
                    {i.spots.length ? `${i.spots[0].lat.toFixed(2)}, ${i.spots[0].lon.toFixed(2)}` : 'Set'}
                  </button>
                ) : undefined,
              ],
            ]}
          />
        </Panel>
        {i.checks.length > 0 && (
          <Panel
            title="Security"
            action={
              d.online &&
              i.windows &&
              tab('tools') && (
                <Button kind="quiet" onClick={() => openDevice(d.id, 'updates')}>
                  See updates
                </Button>
              )
            }
          >
            <Facts
              rows={[
                ...i.checks.map((c): [string, React.ReactNode] => [c.label, <Tag tone={c.tone}>{c.text}</Tag>]),
                [
                  'Encryption',
                  d.os === 'windows' &&
                    d.disks.length > 0 &&
                    (d.disks.every(x => x.encrypted) ? 'All disks' : 'Not all disks'),
                ],
              ].filter((r): r is [string, React.ReactNode] => !!r[1])}
            />
          </Panel>
        )}
        <Panel title="Connection">
          <Facts
            rows={[
              [
                'Reached by',
                i.reach.length ? (
                  <span className="tags">
                    {i.reach.map(r => (
                      <span key={r.label} className="tag" title={r.hint}>
                        {r.label}
                      </span>
                    ))}
                  </span>
                ) : i.kind === 3 ? (
                  'Its address'
                ) : (
                  'Not connected'
                ),
              ],
              [
                'Agent',
                i.kind !== 3 && i.agent ? (
                  <>
                    {i.agent.type}
                    {i.agent.restricted && <small className="device-under">Runs without administrator rights</small>}
                  </>
                ) : undefined,
              ],
              ['Agent core', i.agent?.core],
              ['Agent tag', i.agent?.tag && <Mailable text={i.agent.tag} />],
              [
                i.amt?.name ?? 'Intel AMT',
                i.amt && (
                  <>
                    {i.amt.text}
                    {i.amt.tls ? ', TLS' : ''}
                    {i.amt.warn && <small className="device-under">{i.amt.warn}</small>}
                  </>
                ),
              ],
              ['Intel AMT tag', i.amt?.tag],
              [
                'Relay for',
                i.relayFor.length
                  ? i.relayFor.map((g, n) => (
                      <span key={g.id}>
                        {n > 0 && ', '}
                        <a href={`#group-${g.id}`}>{g.name}</a>
                      </span>
                    ))
                  : undefined,
              ],
              [
                'Web page',
                may.relay ? (
                  <span className="device-links">
                    <button type="button" className="textlink" onClick={() => void openWeb(d.id, false)}>
                      HTTP
                    </button>
                    <button type="button" className="textlink" onClick={() => void openWeb(d.id, true)}>
                      HTTPS
                    </button>
                  </span>
                ) : undefined,
              ],
              [
                'Router',
                may.router && router.length ? (
                  <span className="device-links">
                    {router.map((l, n) => (
                      <button key={n} type="button" className="textlink" onClick={() => void openRouter(d.id, l)}>
                        {l.label}
                      </button>
                    ))}
                  </span>
                ) : undefined,
              ],
              [
                'Ports',
                i.kind < 4 && i.agent && may.router ? (
                  <span className="device-links">
                    <span className="num">
                      RDP {port.rdp}, VNC {port.vnc}, SSH {port.ssh}
                    </span>
                    {canEditPorts(d) && (
                      <button type="button" className="textlink" onClick={open(<PortsDialog d={d} />)}>
                        Edit
                      </button>
                    )}
                  </span>
                ) : undefined,
              ],
              [
                'Saved sign-in, SSH',
                kept.ssh ? (
                  <Kept
                    text={
                      ['', 'User name and password', 'User name, key and password', 'User name and key'][kept.ssh] ??
                      'Saved'
                    }
                    run={may.edit ? open(<ForgetCredentialsDialog d={d} kind="ssh" />) : undefined}
                  />
                ) : undefined,
              ],
              [
                'Saved sign-in, RDP',
                kept.rdp ? (
                  <Kept
                    text="User name and password"
                    run={may.edit ? open(<ForgetCredentialsDialog d={d} kind="rdp" />) : undefined}
                  />
                ) : undefined,
              ],
            ]}
          />
        </Panel>
        <Panel title="Access">
          <Facts
            rows={[
              ['Device group', group && <a href={`#group-${group.id}`}>{group.name}</a>],
              [
                'User consent',
                i.consentApplies ? (
                  <Setting
                    text={consent.join('. ') || 'Nothing set on this device or its group'}
                    run={
                      may.consent
                        ? open(
                            <ConsentDialog
                              title={`User consent, ${d.name}`}
                              value={i.consent}
                              inherited={i.consentAll}
                              note="Rules of the person who connects come on top"
                              onSave={bits => said(device.change(d.id, { consent: bits }), 'Consent saved')}
                            />,
                          )
                        : undefined
                    }
                  />
                ) : undefined,
              ],
              [
                'My notifications',
                rules && (
                  <Setting text={notifyWords(rules.notify)} run={open(<NotifySettingsDialog deviceId={d.id} />)} />
                ),
              ],
              [
                'People',
                rules && (
                  <Setting
                    text={
                      rules.members.length
                        ? `${plural(rules.members.length, 'person', 'people')} added to this device`
                        : 'Only through the group'
                    }
                    run={open(<AccessDialog deviceId={d.id} />)}
                    label="View"
                  />
                ),
              ],
            ]}
          />
        </Panel>
        <NoteBox id={d.id} edit={may.notes} />
      </div>
    </div>
  );
}
const Setting = ({ text, run, label = 'Edit' }: { text: string; run?: () => void; label?: string }) => (
  <span className="device-links">
    <span>{text}</span>
    {run && (
      <button type="button" className="textlink" onClick={run}>
        {label}
      </button>
    )}
  </span>
);
const Kept = ({ text, run }: { text: string; run?: () => void }) => (
  <span className="device-links">
    <span>{text}</span>
    {run && (
      <button type="button" className="textlink" onClick={run}>
        Forget
      </button>
    )}
  </span>
);
const Mailable = ({ text }: { text: string }) => {
  const mail = /^mailto:([^\s?&]+)$/i.exec(text)?.[1] ?? (/^[^\s@]+@[^\s@]+$/.test(text) ? text : '');
  return mail ? <a href={`mailto:${encodeURIComponent(mail).replace('%40', '@')}`}>{mail}</a> : <>{text}</>;
};
