import { useEffect, useState, type ReactNode } from 'react';
import { CircleCheck, Server, TriangleAlert } from 'lucide-react';
import { ago, bytes, dateTime, plural } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import { useRaw } from '../../live/core.ts';
import { confirmFirst, Button, Facts, Meter, Panel } from '../../ui/kit.tsx';
import { go, openDialog, toast, useStore } from '../../store.ts';
import { BackupNow, DownloadBackup, GoogleDrive, lastBackup, Restore } from './backup.tsx';
import { Action, run } from './bits.tsx';
import { AgentIssues, Configuration, ErrorLog, Versions } from './dialogs.tsx';
import { certificate, copiesOf, howLong, listed, pinned, planText, releases, type Plan, type Tone } from './health.ts';
import { server } from './index.ts';
import { Duplicates, IdleDevices, readDuplicates } from './leftovers.tsx';
import { awaitServer } from './outcome.tsx';
import { isCopy } from './signins.ts';
import type { Info, Now } from './state.ts';
import { checkVersions, useVersions } from './versions.ts';
import { warningText } from './warnings.ts';
import { asText, connected, totals, words } from './words.ts';

/** How many devices seem to be two computers with one identity. Looked up once per visit. */
function useCopies(now: Now): number {
  const [copies, setCopies] = useState(0);
  useEffect(() => {
    if (!now.may.console) return;
    let here = true;
    readDuplicates().then(
      all => {
        if (here) setCopies(all.filter(isCopy).length);
      },
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [now.may.console, now.visit]);
  return copies;
}

interface Problem {
  text: string;
  bad?: boolean;
  button?: string;
  open?: () => void;
}

const sum = (counters: unknown) =>
  Object.values((counters ?? {}) as Record<string, number>).reduce((all, n) => all + (Number(n) || 0), 0);

export function Overview({ now }: { now: Now }) {
  const { may, stats, warnings, info, recent, plan } = now,
    copies = useCopies(now),
    versions = useVersions(may.versions, now.visit);
  const about = useRaw(server.about),
    storeVersion = useStore(s => s.server.version),
    offers = versions.tags ? releases(versions.tags) : [],
    updates = offers.filter(r => r.state === 'newer');
  const version = info.version ?? (versions.tags?.current as string | undefined) ?? storeVersion;
  // The kept answer can be from before an update.
  const outdated = !!info.version && !!versions.tags?.current && versions.tags.current !== info.version;
  useEffect(() => {
    if (outdated) void checkVersions(true);
  }, [outdated]);

  const expires = about.certExpire as number | undefined,
    cert = expires ? certificate(expires) : undefined;
  const errors = sum(stats?.values?.AgentErrorCounters),
    held = sum(stats?.values?.AgentsOnHold),
    backupWarning = !!warnings?.some(w => /backup/i.test(warningText(w)));
  const look = may.logs ? { button: 'See more', open: () => openDialog(<AgentIssues />) } : {};
  const problems: Problem[] = [
    ...(cert && cert.tone !== 'ok'
      ? [
          {
            text: `The certificate ${expires! < Date.now() ? 'has expired' : `runs out in ${cert.note.replace(' left', '')}`}`,
            bad: cert.tone === 'bad',
          },
        ]
      : []),
    ...(plan.known && (!plan.on || !plan.every)
      ? [
          {
            text: plan.on
              ? 'The configuration says that no backup is made by itself'
              : 'Automatic backups are switched off in the configuration',
          },
        ]
      : []),
    ...(errors ? [{ text: `The server counted ${plural(errors, 'error')} with agents`, ...look }] : []),
    ...(held ? [{ text: `${plural(held, 'agent is', 'agents are')} connected but not let in`, ...look }] : []),
    ...(copies
      ? [
          {
            text: `${plural(copies, 'device')} may be two computers with one identity`,
            button: 'See more',
            open: () => openDialog(<Duplicates />),
          },
        ]
      : []),
    ...(warnings ?? []).map(w => ({ text: warningText(w), bad: /fail|unable|error/i.test(warningText(w)) })),
  ];
  const count = (n: number) => (n === 1 ? 'One thing needs attention' : `${n} things need attention`);

  return (
    <>
      <section className="panel server-health">
        <header>
          {problems.length ? (
            <TriangleAlert className={problems.some(p => p.bad) ? 'bad' : 'warn'} aria-hidden />
          ) : warnings ? (
            <CircleCheck className="ok" aria-hidden />
          ) : (
            <Server aria-hidden />
          )}
          <div>
            <h2>
              {problems.length
                ? count(problems.length)
                : warnings
                  ? 'The server reports no problems'
                  : 'The server is running'}
            </h2>
            {info.uptime !== undefined && (
              <p className="muted">
                Running for {howLong(info.uptime)}, since {dateTime(Date.now() - info.uptime * 1000)}
              </p>
            )}
            {!may.admin ? (
              <p className="muted">Whether the server has warnings is only shown to full administrators.</p>
            ) : (
              !warnings && <p className="muted">It has not said whether it has warnings.</p>
            )}
          </div>
        </header>
        {problems.length > 0 && (
          <ul className="server-problems">
            {problems.map((p, i) => (
              <li key={i}>
                <i className={`dot ${p.bad ? 'bad' : 'warn'}`} />
                <span>{p.text}</span>
                {p.open && (
                  <button type="button" className="textlink" onClick={p.open}>
                    {p.button}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="server-tiles">
          {version && (
            <Tile label="Version" value={version}>
              {!may.versions ? null : versions.failed ? (
                <>
                  Could not check for updates.{' '}
                  <button type="button" className="textlink" onClick={() => run(checkVersions(true))}>
                    Try again
                  </button>
                </>
              ) : !versions.tags ? (
                'Checking for updates'
              ) : updates.length ? (
                <button type="button" className="textlink" onClick={() => openDialog(<Versions />)}>
                  {updates.at(-1)!.version} is available
                </button>
              ) : pinned(versions.tags) ? (
                'Set in the configuration'
              ) : offers.every(r => r.state !== 'unknown') ? (
                'Nothing newer found'
              ) : (
                `Nothing newer found. ${offers
                  .filter(r => r.state === 'unknown')
                  .map(r => r.label)
                  .join(' and ')} is not known`
              )}
            </Tile>
          )}
          {cert && (
            <Tile label="Certificate expires" value={cert.value} tone={cert.tone}>
              {cert.note}
            </Tile>
          )}
          {(plan.known || may.backup) && <BackupTile plan={plan} drive={now.drive} warned={backupWarning} />}
        </div>
      </section>

      <div className="overview server-now">
        <Panel title="Connected now">
          {stats ? (
            <Numbers values={stats.values?.ServerState ?? {}} />
          ) : (
            <p className="muted" role="status">
              Waiting for the first numbers…
            </p>
          )}
        </Panel>
        <Panel title="Processor and memory">
          {stats ? (
            <Load now={now} info={info} recent={recent} />
          ) : (
            <p className="muted" role="status">
              Waiting for the first numbers…
            </p>
          )}
        </Panel>
      </div>

      <Maintenance now={now} plan={plan} update={updates.at(-1)?.version ?? ''} />
      <More now={now} info={info} about={about} />
    </>
  );
}

function Tile({ label, value, tone, children }: { label: string; value: string; tone?: Tone; children?: ReactNode }) {
  return (
    <div>
      <span>{label}</span>
      <b>{value}</b>
      {children && (
        <p>
          {tone && <i className={`dot ${tone}`} />}
          <span>{children}</span>
        </p>
      )}
    </div>
  );
}

/** Only what the configuration asks for. The server does not say when it last made a backup or whether that went well. */
function BackupTile({ plan, drive, warned }: { plan: Plan; drive: Msg | null; warned: boolean }) {
  const last = lastBackup(),
    minutes = last ? (Date.now() - last.time) / 60000 : 0,
    copies = copiesOf(plan, drive).map(c => c.name);
  const made =
    last &&
    `You ${last.kind === 'file' ? 'downloaded' : 'started'} one here ${minutes < 1 ? 'just now' : ago(minutes)}`;
  if (!plan.known)
    return (
      <Tile label="Backups" value="Not reported">
        {made ? `${made}.` : 'The page cannot read when the server makes them.'}
      </Tile>
    );
  const kept = plan.on
    ? `Kept for ${plural(plan.keep, 'day')}${plan.locked ? ', with a password' : ''}${copies.length ? `, copied to ${listed(copies)}` : ''}, says the configuration. `
    : '';
  return (
    <Tile
      label="Automatic backup"
      value={planText(plan)}
      tone={warned ? 'bad' : plan.on && plan.every ? undefined : 'warn'}
    >
      {warned ? 'The server has a warning about backups. ' : kept}
      {made && `${made}.`}
    </Tile>
  );
}

function Numbers({ values }: { values: Msg }) {
  const shown = [...connected, ...totals].filter(([key]) => typeof values[key] === 'number');
  return (
    <dl className="server-numbers">
      {shown.map(([key, label]) => (
        <div key={key}>
          <dd>{(values[key] as number).toLocaleString()}</dd>
          <dt>{label}</dt>
        </div>
      ))}
    </dl>
  );
}

function Load({ now, info, recent }: { now: Now; info: Info; recent?: number }) {
  const s = now.stats!,
    free = (s.availablemem ?? s.freemem) as number,
    used = s.totalmem - free,
    load = s.cpuavg as number[] | undefined;
  const share = recent ?? (info.worked !== undefined && info.uptime ? info.worked / info.uptime : undefined);
  // Only Linux and Windows report memory that is really free. Elsewhere files kept for reuse count as used, so a bar would always look full.
  const vague = s.availablemem === undefined && !info.system?.startsWith('win32');
  return (
    <div className="stack server-load">
      {vague ? (
        <div className="meter">
          <div>
            <span>Memory</span>
            <b>
              {bytes(s.totalmem)}, {bytes(free)} never used
            </b>
          </div>
        </div>
      ) : (
        Number.isFinite(used) && (
          <Meter label="Memory" value={used / s.totalmem} text={`${bytes(used)} of ${bytes(s.totalmem)}`} />
        )
      )}
      {share !== undefined && (
        <Meter
          label="Processor, server program"
          value={Math.min(1, share)}
          text={`${share < 0.1 ? (share * 100).toFixed(1) : Math.round(share * 100)}% of one core`}
        />
      )}
      <div>
        {load && (
          <p title="A load of 1 keeps one processor core busy">
            Processor load <b className="num">{load[0].toFixed(2)}</b>
            <span className="muted">
              , {load[1].toFixed(2)} over 5 minutes, {load[2].toFixed(2)} over 15
            </span>
          </p>
        )}
        {info.memory !== undefined && (
          <p>
            Memory of the server program <b className="num">{bytes(info.memory)}</b>
          </p>
        )}
        <p className="muted">
          <a href="#server-stats">See how this changes over time</a>
        </p>
      </div>
    </div>
  );
}

function Maintenance({ now, plan, update }: { now: Now; plan: Plan; update: string }) {
  const { may, drive } = now,
    open = (d: ReactNode) => () => openDialog(d),
    { list, more } = useRaw(server.devices),
    removes = useRaw(server.removes),
    able = list.filter(d => d.online && d.rights),
    copies = copiesOf(plan, drive).map(c => c.name);
  const close = () =>
    confirmFirst(
      'Switch maintenance mode on?',
      'Switch on',
      <>
        Only full administrators can sign in then. Everybody else is told that the server is under maintenance, and
        nobody can create an account.
        <br />
        <br />
        Whoever is signed in already is not sent away and can go on working. Devices stay connected.
        <br />
        <br />
        It ends when you switch it off or when the server restarts.
      </>,
      () => now.setMaintenance(true).then(() => toast('Maintenance mode is on', 'ok')),
    );
  const reopen = () => run(now.setMaintenance(false).then(() => toast('Maintenance mode is off', 'ok')));
  const restart = () =>
    confirmFirst(
      'Restart the server?',
      'Restart',
      'Everyone is disconnected until the server is back, usually within a minute. Open remote sessions end. Devices reconnect by themselves.',
      () => {
        server.command('resetserver', text => toast(text));
        awaitServer({ what: 'restart' });
      },
    );
  const updateAgents = () =>
    confirmFirst(
      'Update the agents?',
      'Send request',
      <>
        This asks {able.length === 1 ? 'the one device' : `the ${able.length} devices`} that{' '}
        {able.length === 1 ? 'is' : 'are'} online and that you may control to install the agent that comes with this
        server. A device may disconnect for a moment.
        {more && ' Only the devices on the current page of the device list are asked. There are more.'} The server does
        not report what becomes of it.
      </>,
      () => {
        server.send({ action: 'updateAgents', nodeids: able.map(d => d.id) });
        toast(`Request sent for ${plural(able.length, 'device')}`);
      },
    );
  const groups: [string, ReactNode[]][] = [
    [
      'Backup and restore',
      [
        may.refuses && (
          <p key="refuses" className="muted server-refuses">
            The configuration has "myServer" set to true. With that, this server refuses backups, restores and reading
            its configuration. To allow them, list each one there by name.
          </p>
        ),
        may.backup && (
          <Action
            key="download"
            title="Download a backup"
            text="Makes a new backup and saves it on this computer as one ZIP file."
          >
            <Button onClick={open(<DownloadBackup />)}>Download</Button>
          </Action>
        ),
        may.console && may.backup && (plan.on || !plan.known) && (
          <Action
            key="now"
            title="Back up now"
            text={`Runs the automatic backup right away and keeps the file on the server${copies.length ? `, with a copy to ${listed(copies)}` : ''}.`}
          >
            <Button onClick={open(<BackupNow plan={plan} drive={drive} />)}>Back up</Button>
          </Action>
        ),
        drive && may.drive && (
          <Action
            key="drive"
            title="Google Drive"
            text={
              drive.state === 3
                ? 'The server copies its automatic backups to Google Drive.'
                : 'Copies every automatic backup to Google Drive. Not set up yet.'
            }
          >
            <Button onClick={open(<GoogleDrive state={drive} />)}>{drive.state === 3 ? 'Change' : 'Set up'}</Button>
          </Action>
        ),
        may.restore && (
          <Action
            key="restore"
            title="Restore from a backup"
            text="Replaces the data and settings of this server with those in a backup, then restarts it."
          >
            <Button kind="danger" onClick={open(<Restore />)}>
              Restore
            </Button>
          </Action>
        ),
      ],
    ],
    [
      'Updates',
      [
        may.versions && (
          <Action
            key="server"
            title="Server"
            text={
              update
                ? `Version ${update} is available. Installing it restarts the server.`
                : 'Shows the versions you can move to.'
            }
          >
            <Button onClick={open(<Versions />)}>{update ? 'See update' : 'Check'}</Button>
          </Action>
        ),
        may.admin && (
          <Action
            key="agents"
            title="Agents"
            text="Asks the devices that are online to install the agent that comes with this server."
          >
            <Button disabled={!able.length} onClick={updateAgents}>
              Update
            </Button>
          </Action>
        ),
      ],
    ],
    [
      'Devices',
      [
        may.console && (
          <Action
            key="copies"
            title="Duplicate devices"
            text="Computers that use the same agent identity, usually after a disk was copied."
          >
            <Button onClick={open(<Duplicates />)}>Open</Button>
          </Action>
        ),
        may.console && removes && (
          <Action
            key="idle"
            title="Devices that never come back"
            text="The server removes devices after a number of days without a connection. See which ones are next."
          >
            <Button onClick={open(<IdleDevices />)}>Open</Button>
          </Action>
        ),
      ],
    ],
    [
      'Logs and configuration',
      [
        may.logs && (
          <Action key="errors" title="Error log" text="What the server wrote down when something went wrong.">
            <Button onClick={open(<ErrorLog />)}>Open</Button>
          </Action>
        ),
        may.logs && (
          <Action
            key="agents"
            title="Problems with agents"
            text="Agents the server did not accept, and why. Sets the error counters back to zero."
          >
            <Button onClick={open(<AgentIssues />)}>Open</Button>
          </Action>
        ),
        may.config && (
          <Action
            key="config"
            title="Configuration"
            text="The server's config.json, to read. Changes are made on the server itself."
          >
            <Button onClick={open(<Configuration />)}>Open</Button>
          </Action>
        ),
        may.admin && (
          <Action key="branding" title="Branding" text="Name, logo, colours and texts of this interface.">
            <Button onClick={() => go('branding')}>Open</Button>
          </Action>
        ),
      ],
    ],
    [
      'Maintenance and restart',
      [
        may.token && may.admin && (
          <p key="token" className="muted server-refuses">
            You are signed in with a login token. The server takes no restarts, updates, console commands or Google
            Drive changes from such a sign-in. Sign in with your password for those.
          </p>
        ),
        may.console && (
          <Action
            key="closed"
            title="Maintenance mode"
            text={
              now.maintenance
                ? 'It is on. Only full administrators can sign in.'
                : 'Lets only full administrators sign in while you work on the server.'
            }
          >
            <Button disabled={now.maintenance === undefined} onClick={now.maintenance ? reopen : close}>
              {now.maintenance ? 'Switch off' : 'Switch on'}
            </Button>
          </Action>
        ),
        may.console && (
          <Action
            key="restart"
            title="Restart the server"
            text="Needed after changing the configuration. Everyone is disconnected for a moment."
          >
            <Button kind="danger" onClick={restart}>
              Restart
            </Button>
          </Action>
        ),
      ],
    ],
  ];
  const shown = groups.map(([title, rows]) => [title, rows.filter(Boolean)] as const).filter(([, rows]) => rows.length);
  return shown.length ? (
    <div className="server-maintenance">
      {shown.map(([title, rows]) => (
        <Panel key={title} title={title}>
          {rows}
        </Panel>
      ))}
    </div>
  ) : null;
}

const folderNames: Record<string, string> = {
  Parent: 'Installed in',
  Data: 'Data and settings',
  Files: "People's files",
  Backup: 'Backups',
  Record: 'Recordings',
  WebPublic: 'Web files',
  WebViews: 'Web pages',
  WebEmails: 'Email texts',
  XWebPublic: 'Your own web files',
  XWebViews: 'Your own web pages',
  XWebEmails: 'Your own email texts',
};
/** Everything that is only needed now and then. Read from the server when it is opened. */
function More({ now, info, about }: { now: Now; info: Info; about: Msg }) {
  const [opened, setOpened] = useState(false),
    [said, setSaid] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!opened || !now.may.console) return;
    for (const command of ['certexpire', 'le', 'showpaths'])
      server.answer(command).then(
        text => setSaid(old => ({ ...old, [command]: text.trim() })),
        () => undefined,
      );
  }, [opened, now.may.console, now.visit]);
  const values = (now.stats?.values ?? {}) as Record<string, Msg>,
    main = new Set([...connected, ...totals].map(([key]) => key));
  const rest = Object.entries(values).flatMap(([group, v]) =>
    Object.entries(v)
      .filter(([key]) => group !== 'ServerState' || !main.has(key))
      .map(([key, n]): [string, ReactNode] => [
        group === 'AgentsOnHold' ? `Waiting: ${words(key)}` : words(key),
        <span className="num">{asText(n)}</span>,
      ]),
  );
  const certificates = said.certexpire
    ?.split(/\r?\n/)
    .map(l => l.replace(/^\[Default\], /, 'Main address, '))
    .join('\n');
  const folders = (said.showpaths ?? '').split(/\r?\n/).flatMap((l): [string, ReactNode][] => {
    const m = /^(\w+):\s*(.+)$/.exec(l);
    return m ? [[folderNames[m[1]] ?? words(m[1]), <code>{m[2]}</code>]] : [];
  });
  const text = (v?: string) => v && <span className="server-lines">{v}</span>;
  return (
    <details className="panel server-more" onToggle={e => setOpened(e.currentTarget.open)}>
      <summary>More about this server</summary>
      <div className="cols">
        <div>
          <h3>Address</h3>
          <Facts
            rows={[
              ['Name', about.name],
              ['Domain', about.domain || undefined],
              ['Web port', about.port],
              ['Redirect port', about.redirport || undefined],
              ['Intel AMT', about.mpsname && about.mpsport ? `${about.mpsname}, port ${about.mpsport}` : undefined],
              ['Certificates', text(certificates)],
              ["Let's Encrypt", text(said.le?.replace(/^Let's Encrypt not in use\.?$/, 'Not in use'))],
              ['Agent fingerprint', about.agentCertHash && <code>{asText(about.agentCertHash)}</code>],
              ['Web fingerprint', about.tlshash && <code>{asText(about.tlshash)}</code>],
            ]}
          />
        </div>
        <div>
          <h3>System</h3>
          <Facts
            rows={[
              ['System', info.system],
              ['Node.js', info.node],
              ['Database', info.database],
              ['Mode', info.mode?.replace(/ mode$/, '')],
            ]}
          />
        </div>
        {folders.length > 0 && (
          <div className="server-folders">
            <h3>Folders on the server</h3>
            <Facts rows={folders} />
          </div>
        )}
        {rest.length > 0 && (
          <div>
            <h3>Other counters</h3>
            <Facts rows={rest} />
          </div>
        )}
      </div>
    </details>
  );
}
