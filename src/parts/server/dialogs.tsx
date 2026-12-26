import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { dateTime, dateTimeExact } from '../../format.ts';
import { toast } from '../../store.ts';
import { Button, confirmFirst, Dialog, Empty, Toggle } from '../../ui/kit.tsx';
import { Loading, Stale, TextTools, useLoaded } from './bits.tsx';
import { pinned, releases } from './health.ts';
import { server } from './index.ts';
import { awaitServer } from './outcome.tsx';
import { DOTS, pieces } from './secrets.ts';
import { checkVersions, useVersions } from './versions.ts';
import { issueText } from './words.ts';

const about = { stable: 'It has been out for a while.', latest: 'It has the newest features and fixes.' };
export function Versions() {
  const { tags, failed, at } = useVersions(true, 1),
    may = server.may(),
    list = tags ? releases(tags) : [],
    able = may.selfUpdate && !may.token,
    [picked, setPicked] = useState<string>(),
    [checking, setChecking] = useState(false);
  const open = list.filter(r => r.state === 'newer' && !r.blocked),
    choice = open.find(r => r.tag === picked) ?? open.at(-1),
    fixed = tags && pinned(tags);
  const install = () => {
    if (!choice?.version) return;
    const { tag, version } = choice;
    confirmFirst(
      `Install version ${version}?`,
      'Install and restart',
      'Everyone is disconnected while the server installs it and restarts, usually a few minutes. The server cannot go back to an older version by itself, so make a backup first.',
      () => {
        server.send({ action: 'serverupdate', tag, version });
        awaitServer({ what: 'update', version });
      },
    );
    return false as const;
  };
  const again = () => {
    setChecking(true);
    void checkVersions(true).finally(() => setChecking(false));
  };
  return (
    <Dialog title="Server version" ok={choice && able ? `Install ${choice.version}` : undefined} onOk={install}>
      {!tags && !failed && <Loading failed="" />}
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      {tags && (
        <>
          <p>
            This server runs <b>{String(tags.current)}</b>.
            {fixed && ` Its configuration names ${fixed} as the version to install, so it did not look for others.`}
          </p>
          {!failed && (
            <div className="server-releases" role="radiogroup" aria-label="Version to install">
              {list
                .filter(r => !fixed || r.tag === 'latest')
                .map(r => {
                  const off = r.state !== 'newer' || !!r.blocked;
                  return (
                    <label key={r.tag} className={off ? 'off' : ''}>
                      <input
                        type="radio"
                        name="version"
                        disabled={off || !able}
                        checked={!off && choice?.tag === r.tag}
                        onChange={() => setPicked(r.tag)}
                      />
                      <span>
                        <b>
                          {fixed ? 'Chosen' : r.label}
                          {r.version && ` ${r.version}`}
                        </b>
                        <small>
                          {r.state === 'unknown'
                            ? 'The server did not find out which version this is.'
                            : r.state === 'same'
                              ? 'This is what the server runs.'
                              : r.state === 'older'
                                ? 'Older than what the server runs.'
                                : (r.blocked ?? (fixed ? 'Newer than what the server runs.' : about[r.tag]))}
                        </small>
                      </span>
                    </label>
                  );
                })}
            </div>
          )}
          {open.length > 0 && !may.selfUpdate && (
            <p>
              This server is not allowed to change its own files, so it cannot update itself. Update it the way it was
              installed.
            </p>
          )}
          {open.length > 0 && may.token && (
            <p>You are signed in with a login token. The server does not take updates from such a sign-in.</p>
          )}
        </>
      )}
      <p className="row muted">
        {at > 0 && <>Checked {dateTime(at)}</>}
        <button type="button" className="textlink" disabled={checking} onClick={again}>
          {checking ? 'Checking…' : 'Check again'}
        </button>
      </p>
    </Dialog>
  );
}

const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
/** Clearing gets no answer, so the page looks again until it is done. */
async function untilGone(left: () => Promise<boolean>, what: string) {
  for (let i = 0; i < 6; i++) {
    if (!(await left())) return;
    await wait(500);
  }
  throw new Error(`${what} is still there. The server may not be allowed to delete it.`);
}

/** Undefined when the server sends no text: it does not say whether there is no such file or whether it cannot read it. */
const readErrors = async () => ({ text: (await server.call({ action: 'servererrors' })).data as string | undefined });
export function ErrorLog() {
  const { value, failed, again } = useLoaded(readErrors),
    end = useRef<HTMLPreElement>(null),
    text = value?.text;
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight;
  }, [value]);
  const clear = () =>
    confirmFirst(
      'Clear the error log?',
      'Clear',
      'The file on the server is deleted. Download it first if you may need it later.',
      async () => {
        server.send({ action: 'serverclearerrorlog' });
        await untilGone(async () => !!(await readErrors()).text, 'The log');
        toast('Error log cleared', 'ok');
      },
    );
  const refresh = <Button onClick={again}>Refresh</Button>;
  return (
    <Dialog wide title="Error log">
      {!value ? (
        <Loading failed={failed} />
      ) : (
        <>
          <Stale failed={failed} />
          {!text?.trim() ? (
            <Empty icon={ScrollText} title={text === undefined ? 'No error log' : 'The error log is empty'}>
              <p>
                {text === undefined
                  ? 'The server sent none. Either nothing was written since it was last cleared, or the server cannot read the file.'
                  : 'The file is there, but nothing is in it.'}
              </p>
              {refresh}
            </Empty>
          ) : (
            <>
              <pre ref={end} className="output server-text" tabIndex={0}>
                {text}
              </pre>
              <TextTools file="mesherrors.txt" text={text}>
                {refresh}
                <span className="grow" />
                <Button kind="danger" onClick={clear}>
                  Clear log
                </Button>
              </TextTools>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}

export function AgentIssues() {
  const { value, failed, again } = useLoaded(() => server.call({ action: 'serveragentissues' })),
    issues = (value?.issues ?? []) as [number, string, string][];
  const text = issues.map(([time, from, issue]) => `${dateTimeExact(time)}\t${from}\t${issue}`).join('\n');
  const clear = () =>
    confirmFirst(
      'Start again from zero?',
      'Clear',
      'This empties the list and sets the counters of errors with agents on the overview back to zero.',
      async () => {
        const before = (await server.call({ action: 'serveragentissues' })).time;
        server.send({ action: 'serverclearagentissues' });
        // The time it counts from changes with every clearing, also when the list was empty.
        await untilGone(async () => (await server.call({ action: 'serveragentissues' })).time === before, 'The list');
        toast('List and counters cleared', 'ok');
      },
    );
  const tools = (
    <>
      <Button onClick={again}>Refresh</Button>
      <span className="grow" />
      <Button kind="danger" onClick={clear}>
        Clear list and counters
      </Button>
    </>
  );
  return (
    <Dialog wide title="Problems with agents">
      {!value ? (
        <Loading failed={failed} />
      ) : (
        <>
          <Stale failed={failed} />
          <p className="muted">
            Agents the server did not accept since {dateTime(value.time)}. It keeps the last 50. The counters on the
            overview count more than this, such as messages the server did not understand.
          </p>
          {!issues.length ? (
            <>
              <Empty icon={ScrollText} title="The list is empty" />
              <div className="row">{tools}</div>
            </>
          ) : (
            <>
              <div className="scroll server-list">
                <table>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Address</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...issues].reverse().map(([time, from, issue], i) => (
                      <tr key={i}>
                        <td className="num server-when">{dateTimeExact(time)}</td>
                        <td className="mono">{from}</td>
                        <td>
                          {issueText(issue)}
                          <small className="mono server-raw">{issue}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <TextTools file="agent-issues.txt" text={text}>
                {tools}
              </TextTools>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}

/** config.json with everything covered that looks like a secret. Each value can be shown by itself. */
export function Configuration() {
  const { value, failed } = useLoaded(async () => ({
      text: (await server.call({ action: 'serverconfig' })).data as string | undefined,
    })),
    [all, setAll] = useState(false),
    [shown, setShown] = useState<ReadonlySet<number>>(new Set());
  const cut = useMemo(() => {
    try {
      return value?.text ? pieces(value.text) : undefined;
    } catch {
      return undefined;
    }
  }, [value]);
  if (!value?.text)
    return (
      <Dialog wide title="Configuration">
        {value ? (
          <p>The server sent no configuration. Either it has no config.json, or it cannot read the file.</p>
        ) : (
          <Loading failed={failed && `${failed}. It may not allow this for your account.`} />
        )}
      </Dialog>
    );
  const open = (n?: number) => all || (n !== undefined && shown.has(n)),
    text = all ? value.text : cut?.map(p => (p.secret === undefined || open(p.secret) ? p.text : `"${DOTS}"`)).join('');
  return (
    <Dialog wide title="Configuration">
      <Toggle
        label="Show everything"
        hint={
          cut
            ? 'Passwords and keys are covered as far as this page recognizes them, here and in what you copy. Look it over before you pass it on.'
            : 'This file cannot be read as JSON, so nothing in it can be covered'
        }
        value={all}
        onChange={setAll}
      />
      {text !== undefined && (
        <>
          <pre className="output server-text" tabIndex={0}>
            {all || !cut
              ? text
              : cut.map((p, i) =>
                  p.secret === undefined || open(p.secret) ? (
                    p.text
                  ) : (
                    <button
                      key={i}
                      type="button"
                      className="server-secret"
                      title="Show this value"
                      onClick={() => setShown(new Set([...shown, p.secret!]))}
                    >
                      {DOTS} show
                    </button>
                  ),
                )}
          </pre>
          <TextTools file="config.json" text={text} />
        </>
      )}
    </Dialog>
  );
}
