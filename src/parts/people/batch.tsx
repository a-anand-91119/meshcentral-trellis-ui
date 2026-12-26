import { useEffect, useState } from 'react';
import { Offline } from '../../live/api.ts';
import { plural } from '../../format.ts';
import { toast } from '../../store.ts';
import { Button, Dialog, Field, saveText, Tag } from '../../ui/kit.tsx';
import { people } from './index.ts';
import { usePeople } from './bits.tsx';
import { readFile, type Row } from './import.ts';
import { shelf } from './jobs.ts';
import { listWords } from './words.ts';

const EXAMPLE =
  'user,pass,email,realname,resetNextLogin,emailVerified\nsam,Example-Password1,sam@example.com,Sam Field,true,false\n';
interface Job {
  file: string;
  rows: (Row & { /** "ok" or the server's reason. */ result?: string })[];
  unused: string[];
  working: boolean;
}
/** Kept outside the dialog, so what was made can still be seen after it was closed. */
const none: Job = { file: '', rows: [], unused: [], working: false },
  job = shelf<Job>(none);
let stop = false;

/** Makes one account after the other, so every line gets its own answer. Goes on where it stopped. */
async function work() {
  stop = false;
  job.set({ ...job.get(), working: true });
  for (const [i, r] of job.get().rows.entries()) {
    if (stop) break;
    if (r.problem || r.result) continue;
    let off = false;
    const result = await people.create(r.account).then(
      () => 'ok',
      (e: Error) => {
        off = e instanceof Offline;
        return e.message;
      },
    );
    job.set({
      ...job.get(),
      rows: job.get().rows.map((x, n) => (n === i ? { ...x, result, account: { ...x.account, password: '' } } : x)),
    }); // the password is not needed any more
    if (off) break;
  }
  const { rows } = job.get(),
    made = rows.filter(r => r.result === 'ok').length;
  job.set({ ...job.get(), working: false });
  if (stop)
    toast(
      waiting(rows)
        ? `Stopped. ${made} of ${plural(rows.length, 'account')} made. Open this import again to see them or to go on.`
        : `${made} of ${plural(rows.length, 'account')} made`,
      'info',
    );
}
const waiting = (rows: Job['rows']) => rows.filter(r => !r.problem && !r.result).length;

export function BatchDialog() {
  const o = usePeople().options,
    { file, rows, unused, working } = job.use(),
    [bad, setBad] = useState(''),
    left = waiting(rows),
    made = rows.filter(r => r.result === 'ok').length,
    started = rows.some(r => r.result);
  // Whoever closes this does not expect more accounts to appear.
  useEffect(
    () => () => {
      stop = true;
      const j = job.get();
      if (!j.working && !j.rows.some(r => r.result)) job.set(none);
    },
    [],
  );
  const read = async (f?: File) => {
    if (!f) return;
    job.set(none);
    setBad('');
    try {
      job.set({ ...none, file: f.name, ...readFile(f.name, await f.arrayBuffer(), o.emailIsName) });
    } catch (e) {
      setBad((e as Error).message);
    }
  };
  return (
    <Dialog
      wide
      title="Create accounts from a file"
      ok={left ? `Create ${started ? 'the other ' : ''}${plural(left, 'account')}` : undefined}
      onOk={() => work().then(() => false)}
      note={
        working
          ? `${made} of ${rows.length} made. Closing this stops it.`
          : started
            ? `${made} of ${rows.length} made`
            : undefined
      }
    >
      <Field
        label="CSV or JSON file"
        hint={
          file && started && !working
            ? `These are the results of ${file}. Choose another file to start again.`
            : undefined
        }
      >
        <input
          type="file"
          className="people-file"
          accept=".csv,.json,text/csv,application/json"
          disabled={working}
          onChange={e => void read(e.target.files?.[0])}
        />
      </Field>
      {bad && (
        <p className="failed" role="alert">
          {bad}
        </p>
      )}
      {unused.length > 0 && <p className="muted">Not used from this file: {listWords(unused)}.</p>}
      {!rows.length ? (
        <div className="people-help">
          <p>
            One account per line. The first line names the columns: <code>user</code> and <code>pass</code> are needed,{' '}
            <code>email</code>, <code>realname</code>, <code>resetNextLogin</code> and <code>emailVerified</code> are
            optional. A JSON file holds a list of objects with the same names. The accounts get what this server gives
            every new account.
          </p>
          <pre>{EXAMPLE}</pre>
          <div>
            <Button onClick={() => saveText('accounts.csv', EXAMPLE)}>Download this example</Button>
          </div>
        </div>
      ) : (
        <div className="people-batch">
          <table>
            <thead>
              <tr>
                <th>Username</th>
                <th className="hide-s">Email address</th>
                <th className="hide-s">Name</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const wrong = r.problem || (r.result !== 'ok' && r.result);
                return (
                  <tr key={r.at}>
                    <td>{r.account.username || <span className="muted">{r.at}</span>}</td>
                    <td className="hide-s">{r.account.email}</td>
                    <td className="hide-s">{r.account.realname}</td>
                    <td className="wrap">
                      {r.result === 'ok' ? (
                        <Tag tone="ok">Made</Tag>
                      ) : wrong ? (
                        <span className="failed">{wrong}</span>
                      ) : (
                        <span className="muted">{working ? 'Waiting' : 'Ready'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
}
