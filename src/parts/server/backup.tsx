import { useEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { bytes, dateTime, plural } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import { raw } from '../../live/core.ts';
import { place } from '../../mode.ts';
import { toast } from '../../store.ts';
import { Dialog, Field, Toggle } from '../../ui/kit.tsx';
import type { Received } from './api.ts';
import { contents, isServerBackup, readArchive, type Archive } from './archive.ts';
import { safeUrl, useLoaded } from './bits.tsx';
import { copiesOf, listed, type Copies, type Plan } from './health.ts';
import { server } from './index.ts';
import { awaitServer } from './outcome.tsx';
import { readInfo } from './state.ts';
import { warningText } from './warnings.ts';

/* When this account last made a backup in this browser. The server keeps that time to itself. */
const slot = () => `_next-last-backup ${place} ${raw.me._id ?? ''}`;
export function lastBackup(): { time: number; kind: 'file' | 'server' } | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(slot()) ?? '');
    return typeof v.time === 'number' ? v : undefined;
  } catch {
    return undefined;
  }
}
const madeBackup = (kind: 'file' | 'server') => {
  try {
    localStorage.setItem(slot(), JSON.stringify({ time: Date.now(), kind }));
  } catch {
    /* private window */
  }
};

/** Whether the server has a backup password of its own in config.json. */
const useServerPassword = (dialog: 'backup' | 'restore') =>
  !!useLoaded(() =>
    server.call({ action: 'serverbackuppassword', check: true, dialog }, 'backuprestore', {
      match: m => m.dialog === dialog,
    }),
  ).value?.data;

function Password({
  value,
  onChange,
  own,
  useOwn,
  onUseOwn,
  label,
  hint,
  off,
}: {
  value: string;
  onChange: (v: string) => void;
  own: boolean;
  useOwn: boolean;
  onUseOwn: (v: boolean) => void;
  label: string;
  hint: string;
  off?: boolean;
}) {
  return (
    <fieldset className="server-plain" disabled={off}>
      {own && (
        <Toggle
          label="Use the server's backup password"
          hint="The one in its configuration"
          value={useOwn}
          onChange={onUseOwn}
        />
      )}
      {!useOwn && (
        <Field label={label} hint={hint}>
          <input
            type="password"
            autoComplete="new-password"
            maxLength={256}
            value={value}
            onChange={e => onChange(e.target.value)}
          />
        </Field>
      )}
    </fieldset>
  );
}

interface Point {
  tone: 'ok' | 'warn' | 'bad';
  text: string;
}
const Points = ({ list }: { list: Point[] }) => (
  <ul className="server-points">
    {list.map(p => (
      <li key={p.text}>
        <i className={`dot ${p.tone}`} />
        <span>{p.text}</span>
      </li>
    ))}
  </ul>
);

/** Looks into the file and says what can be known about it, and no more. */
async function judge(got: Received, password: string, useOwn: boolean): Promise<Point[]> {
  const other = got.old ? '' : ' Another backup may have run at the same moment.';
  const a = await readArchive(got.file),
    { has, misses } = contents(a),
    wanted = useOwn || !!password,
    opens = wanted && !useOwn ? await a.opens(password) : undefined;
  return [
    got.old
      ? { tone: 'bad', text: `This is an older backup, from ${dateTime(got.made)}. The server did not make a new one.` }
      : got.made
        ? { tone: 'ok', text: `The server finished it at ${dateTime(got.made)}.` }
        : { tone: 'warn', text: 'The server did not say when it made this file.' },
    {
      tone: isServerBackup(a) ? 'ok' : 'warn',
      text: `The file is complete and holds ${has.length ? listed(has) : 'no server data that this page knows'}.${misses.length ? ` Not in it: ${listed(misses)}.` : ''}`,
    },
    !wanted && !a.locked
      ? { tone: 'warn', text: 'It has no password, so whoever gets this file can read it.' }
      : !wanted
        ? { tone: 'warn', text: `It has a password, although you asked for none.${other}` }
        : !a.locked
          ? {
              tone: 'bad',
              text: `It has no password, although you asked for one.${other} Whoever gets this file can read it.`,
            }
          : opens === false
            ? { tone: 'bad', text: `It opens with another password than the one you typed.${other}` }
            : { tone: 'ok', text: opens ? 'It opens with the password you typed.' : 'It has a password.' },
  ];
}
/** Everything the server complained about backups since it started. It only adds to this list. Undefined when it does not say. */
async function complaints(): Promise<string[] | undefined> {
  return server.may().console
    ? (await readInfo().catch(() => undefined))?.warnings?.map(warningText).filter(t => /backup/i.test(t))
    : undefined;
}

export function DownloadBackup() {
  const [password, setPassword] = useState(''),
    [useOwn, setUseOwn] = useState(false),
    [busy, setBusy] = useState(false),
    own = useServerPassword('backup');
  const [got, setGot] = useState<{ name: string; size: number; points: Point[]; said: string[]; bad: boolean }>(),
    open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const make = async () => {
    setBusy(true);
    try {
      const before = await complaints(),
        since = async () => (before ? ((await complaints())?.slice(before.length) ?? []) : []);
      const file = await server
        .alone(() => server.backup(password, useOwn))
        .catch(async (e: Error) => {
          const short = e.message.replace(/\.$/, ''); // the server repeats it in its warnings
          throw new Error(
            [short, ...(await since()).filter(t => !t.includes(short)).map(t => t.replace(/\.$/, ''))].join('. '),
          );
        });
      const points = await judge(file, password, useOwn).catch((e: Error) => {
        throw new Error(`${e.message}, so it was not saved. The server's own log may say why.`);
      });
      const said = await since(),
        bad = points.some(p => p.tone === 'bad') || said.length > 0;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file.file);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      if (!file.old) madeBackup('file');
      if (open.current) setGot({ name: file.name, size: file.file.size, points, said, bad });
      else
        toast(
          bad
            ? `${file.name} arrived, but something is wrong with it: ${points.find(p => p.tone === 'bad')?.text ?? said[0]}`
            : `${file.name} arrived`,
          bad ? 'bad' : 'ok',
        );
      return false as const;
    } finally {
      setBusy(false);
    }
  };
  if (got)
    return (
      <Dialog key="got" title={got.bad ? 'Check this backup' : 'Backup received'}>
        <p>
          <b className="server-name">{got.name}</b>, {bytes(got.size)}. Your browser saves it like any other download.
        </p>
        <Points list={got.points} />
        {got.said.length > 0 && (
          <div className="callout warn">
            <TriangleAlert size={18} aria-hidden />
            <div>
              While making it, the server complained:
              {got.said.map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </div>
          </div>
        )}
        <p className="muted">
          Only the table of contents was checked, not every file in it. The one sure test is to restore it on another
          machine.
        </p>
      </Dialog>
    );
  return (
    <Dialog title="Download a backup" ok="Make backup" onOk={make}>
      <p>The file holds the accounts, devices, settings and keys of this server. Keep it somewhere safe.</p>
      <Password
        value={password}
        onChange={setPassword}
        own={own}
        useOwn={useOwn}
        onUseOwn={setUseOwn}
        off={busy}
        label="Password (optional)"
        hint={`Without one, whoever gets the file can read it${own ? ', also when the server has a password of its own' : ''}. With one, nobody can restore it without that password, so write it down.`}
      />
      <p className="muted">
        The server has room for one backup password at a time. If it starts an automatic backup at the same moment, that
        one can take yours. The page checks this afterwards.
      </p>
      {busy && (
        <p role="status">
          The server is making the backup. This can take a few minutes. You can close this, the download starts by
          itself.
        </p>
      )}
    </Dialog>
  );
}

type Copy = 'waiting' | 'running' | 'done' | 'failed';
const steps: Record<Copies['id'], [start: RegExp, done: RegExp, failed: RegExp]> = {
  webdav: [/^entering webdav/i, /^webdav upload completed/i, /^webdav error/i],
  s3: [/ (to|from) s3/i, /^uploaded file: .* to s3/i, /^error managing files in s3/i],
  drive: [/google drive upload|to google drive/i, /^google drive upload completed/i, /^googledrive .*error/i],
};
const copyState = (lines: string[], id: Copies['id']): Copy => {
  const [start, done, failed] = steps[id],
    said = (r: RegExp) => lines.some(l => r.test(l));
  return said(failed) ? 'failed' : said(done) ? 'done' : said(start) ? 'running' : 'waiting';
};

function progress(lines: string[], copies: Copies[]) {
  const said = (words: RegExp) => lines.some(l => words.test(l)),
    made = said(/completed and tested/i),
    failed = !made && said(/fail|error|abort|disabled|skipped|already in progress/i);
  const states = copies.map(c => ({ ...c, state: copyState(lines, c.id) }));
  return {
    made,
    failed,
    states,
    over: failed || (made && states.every(c => c.state === 'done' || c.state === 'failed')),
  };
}

/** Says first what the automatic backup does, then starts it and shows what the server says about it. */
export function BackupNow({ plan, drive }: { plan: Plan; drive: Msg | null }) {
  const [lines, setLines] = useState<string[]>([]),
    [started, setStarted] = useState(false),
    [refused, setRefused] = useState(''),
    [quiet, setQuiet] = useState(false),
    open = useRef(true);
  const copies = copiesOf(plan, drive),
    { made, failed, states } = progress(lines, copies);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  // The listening goes on when the dialog is closed, so that the end is still told and nothing else starts before the file is made.
  const start = () => {
    setStarted(true);
    void server
      .alone(
        () =>
          new Promise<void>(done => {
            const all: string[] = [],
              still = setTimeout(() => setQuiet(true), 15000);
            const end = () => {
                clearTimeout(longest);
                done();
                setTimeout(stop, 10000);
              },
              longest = setTimeout(() => end(), 60 * 60000);
            const stop = server.command('autobackup', text => {
              const before = progress(all, copies);
              all.push(...text.trim().split(/\r?\n/));
              const now = progress(all, copies);
              clearTimeout(still);
              setQuiet(false);
              setLines([...all]);
              if (now.made && !before.made) {
                madeBackup('server');
                done();
              } // the copies no longer need the password
              if (!now.over || before.over) return;
              end();
              const lost = now.states.filter(c => c.state === 'failed').map(c => c.name);
              if (!open.current)
                toast(
                  !now.made
                    ? 'The server did not finish the backup'
                    : lost.length
                      ? `The backup is on the server, but copying it to ${listed(lost)} failed`
                      : 'The backup is on the server',
                  now.made && !lost.length ? 'ok' : 'bad',
                );
            });
          }),
      )
      .catch((e: Error) => setRefused(e.message));
    return false as const;
  };

  if (!started)
    return (
      <Dialog title="Back up now" ok="Back up" onOk={start}>
        <p>
          This runs the automatic backup right away
          {plan.locked ? ', with the password from the configuration' : plan.known ? '. The file gets no password' : ''}
          .
        </p>
        <ul className="server-points">
          <li>The new file stays on the server.</li>
          {plan.known ? (
            <li>Backups on the server that are more than {plural(plan.keep, 'day')} old are deleted.</li>
          ) : (
            <li>
              Older backups may be deleted. Your account cannot read the settings, so this page does not know which.
            </li>
          )}
          {copies.map(c => (
            <li key={c.id}>
              A copy goes to {c.name}.
              {c.most
                ? ` Only the newest ${c.most === 1 ? 'one is' : `${c.most} are`} kept there, so older ones may be deleted.`
                : ''}
            </li>
          ))}
        </ul>
      </Dialog>
    );
  const missing = lines.find(l => /could not read .* item/i.test(l)),
    kept = lines.filter(l => /^error removing/i.test(l)).length;
  return (
    <Dialog title="Back up now">
      <p className="server-state" role="status">
        {refused ? (
          <>
            <i className="dot bad" />
            <span>{refused}</span>
          </>
        ) : failed ? (
          <>
            <i className="dot bad" />
            <span>The server did not finish the backup. This is what it said:</span>
          </>
        ) : !made ? (
          <>
            <span className="spinner small" />
            <span>The server is making a backup. You can close this, it goes on.</span>
          </>
        ) : (
          <>
            <i className="dot ok" />
            <span>The backup is on the server. It opened the file again, but did not check everything in it.</span>
          </>
        )}
      </p>
      {quiet && <p className="muted">The server has not answered yet.</p>}
      {made && (states.length > 0 || missing || kept > 0) && (
        <ul className="server-points">
          {missing && (
            <li>
              <i className="dot warn" />
              <span>Some files could not be read and are missing from it.</span>
            </li>
          )}
          {states.map(c => (
            <li key={c.id}>
              {c.state === 'done' || c.state === 'failed' ? (
                <i className={`dot ${c.state === 'done' ? 'ok' : 'bad'}`} />
              ) : (
                <span className="spinner small" />
              )}
              <span>
                {
                  {
                    waiting: `${c.name}: nothing heard yet`,
                    running: `Copying it to ${c.name}`,
                    done: `${c.name} has a copy`,
                    failed: `Copying to ${c.name} failed`,
                  }[c.state]
                }
              </span>
            </li>
          ))}
          {kept > 0 && (
            <li>
              <i className="dot warn" />
              <span>{plural(kept, 'old backup')} could not be deleted.</span>
            </li>
          )}
        </ul>
      )}
      {lines.length > 0 && <pre className="output server-text">{lines.join('\n')}</pre>}
    </Dialog>
  );
}

export function Restore() {
  const [file, setFile] = useState<File>(),
    [found, setFound] = useState<{ archive?: Archive; failed?: string }>(),
    [password, setPassword] = useState(''),
    [useOwn, setUseOwn] = useState(false),
    [typed, setTyped] = useState(''),
    [busy, setBusy] = useState(false),
    own = useServerPassword('restore');
  useEffect(() => {
    let here = true;
    setFound(undefined);
    if (file)
      readArchive(file).then(
        archive => {
          if (here)
            setFound(
              isServerBackup(archive)
                ? { archive }
                : { failed: 'This file holds no data of a server like this one. Restoring it could break the server.' },
            );
        },
        (e: Error) => {
          if (here) setFound({ failed: `${e.message}. Nothing was sent to the server.` });
        },
      );
    return () => {
      here = false;
    };
  }, [file]);
  const a = found?.archive,
    inside = a && contents(a);
  const start = async () => {
    if (!file) throw new Error('Choose a backup file first');
    if (!a) throw new Error(found ? 'Choose another file first' : 'The file is still being read');
    if (a.locked && !useOwn && (await a.opens(password)) === false)
      throw new Error(password ? 'This password does not open the file' : 'This file has a password. Type it first');
    if (typed.trim().toUpperCase() !== 'RESTORE') throw new Error('Type RESTORE to go on');
    setBusy(true);
    try {
      await server.alone(() => server.restore(file, password, useOwn));
      awaitServer({ what: 'restore' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Restore from a backup" danger ok="Restore and restart" busy={busy} onOk={start}>
      <div className="callout warn">
        <TriangleAlert size={18} aria-hidden />
        <div>
          This replaces every account, device and setting on this server. It cannot be undone. Download a backup of the
          server as it is now first.
        </div>
      </div>
      <Field label="Backup file">
        <input type="file" disabled={busy} accept=".zip,application/zip" onChange={e => setFile(e.target.files?.[0])} />
      </Field>
      {found?.failed && (
        <p className="failed" role="alert">
          {found.failed}
        </p>
      )}
      {inside && (
        <p className="muted">
          It holds {listed(inside.has)}
          {a.locked ? ', protected with a password' : ''}.
          {inside.misses.length > 0 && ` Not in it, so left as it is on the server: ${listed(inside.misses)}.`}
        </p>
      )}
      {a?.locked && (
        <Password
          value={password}
          onChange={setPassword}
          own={own}
          useOwn={useOwn}
          onUseOwn={setUseOwn}
          off={busy}
          label="Password of the backup"
          hint="It is checked here before anything is sent."
        />
      )}
      {a?.locked && useOwn && (
        <p className="muted">
          This page cannot check the server's own password. If it is not the right one, the server restarts without
          restoring anything.
        </p>
      )}
      <Field label="Type RESTORE to confirm">
        <input
          value={typed}
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          onChange={e => setTyped(e.target.value)}
        />
      </Field>
      {busy ? (
        <p role="status">
          Uploading the backup. This cannot be stopped any more: the server replaces its data and restarts when it has
          the whole file. Keep this window open.
        </p>
      ) : (
        a?.locked && (
          <p className="muted">
            Do this at a time without an automatic backup. One that starts at the same moment can take the password, and
            then nothing is restored.
          </p>
        )
      )}
    </Dialog>
  );
}

export function GoogleDrive({ state }: { state: Msg }) {
  const [now, setNow] = useState(state),
    [id, setId] = useState(''),
    [secret, setSecret] = useState(''),
    [code, setCode] = useState('');
  const ask = (m: Msg, state: number) =>
    server.call({ action: 'serverBackup', service: 'googleDrive', ...m }, 'serverBackup', {
      ms: 30000,
      match: r => r.state === state,
    });
  if (now.state === 3) {
    return (
      <Dialog
        title="Google Drive backup"
        danger
        ok="Stop copying"
        onOk={async () => {
          await ask({ state: 0 }, 1);
          toast('Backups are no longer copied to Google Drive', 'ok');
        }}
      >
        <p>
          The server copies its automatic backups to Google Drive. Stopping removes the access this server has. Files
          that are already there stay.
        </p>
      </Dialog>
    );
  }
  if (now.state === 2) {
    const url = safeUrl(now.url);
    return (
      <Dialog
        key="code"
        title="Google Drive backup"
        ok="Finish"
        onOk={async () => {
          if (!code.trim()) throw new Error('Paste the code from Google first');
          // The server stays silent when Google refuses a code.
          await ask({ state: 2, code: code.trim() }, 3).catch(() => {
            throw new Error('Google did not accept this code, or the server could not reach Google');
          });
          toast('The server has access. The next automatic backup is copied to Google Drive.', 'ok');
        }}
      >
        <p>Open Google in a new tab, allow access, then paste the code you get back here.</p>
        {url ? (
          <p>
            <a href={url} target="_blank" rel="noreferrer">
              Open Google
            </a>
          </p>
        ) : (
          <p className="failed">The server did not send an address to open.</p>
        )}
        <Field label="Code">
          <input value={code} autoComplete="off" onChange={e => setCode(e.target.value)} />
        </Field>
      </Dialog>
    );
  }
  const make = 'https://console.developers.google.com/apis/api/drive.googleapis.com/credentials';
  return (
    <Dialog
      key="app"
      title="Google Drive backup"
      ok="Next"
      onOk={async () => {
        if (!id.trim() || !secret.trim()) throw new Error('Fill in both fields');
        setNow(await ask({ state: 1, clientid: id.trim(), clientsecret: secret.trim() }, 2));
        return false;
      }}
    >
      <p>
        Create an OAuth client for a desktop app in the{' '}
        <a href={make} target="_blank" rel="noreferrer">
          Google developer console
        </a>
        , then copy its two values here.
      </p>
      <Field label="Client ID">
        <input value={id} autoComplete="off" onChange={e => setId(e.target.value)} />
      </Field>
      <Field label="Client secret">
        <input type="password" value={secret} autoComplete="off" onChange={e => setSecret(e.target.value)} />
      </Field>
    </Dialog>
  );
}
