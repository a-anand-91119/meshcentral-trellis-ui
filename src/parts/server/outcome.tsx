import { useEffect, useRef, useSyncExternalStore } from 'react';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { timeOnly } from '../../format.ts';
import { get, watch } from '../../store.ts';
import { Button } from '../../ui/kit.tsx';
import type { Now } from './state.ts';
import { checkVersions, useVersions } from './versions.ts';

/* How a restart, an update or a restore that was asked for here ended. It has ended when the connection was gone, is back, and the server says that it started after the request. */
type Asked = { what: 'restart' | 'restore' | 'update'; version?: string };
interface Awaited extends Asked {
  at: number;
  connection: number;
  slow?: boolean;
  done?: { text: string; good?: boolean };
}
let awaited: Awaited | null = null,
  connections = 0,
  link = get().link,
  late: ReturnType<typeof setTimeout> | undefined;
const watching = new Set<() => void>();
const put = (a: Awaited | null) => {
  awaited = a;
  watching.forEach(f => f());
};
watch(() => {
  const now = get().link;
  if (now === link) return;
  link = now;
  if (now === 'in') {
    connections++;
    watching.forEach(f => f());
  }
});

const limit = { restart: 3, restore: 5, update: 10 };
export function awaitServer(asked: Asked) {
  clearTimeout(late);
  put({ ...asked, at: Date.now(), connection: connections });
  late = setTimeout(() => {
    if (awaited && !awaited.done) put({ ...awaited, slow: true });
  }, limit[asked.what] * 60000);
}
const finish = (text: string, good?: boolean) => {
  clearTimeout(late);
  if (awaited) put({ ...awaited, done: { text, good } });
};

export function Outcome({ now }: { now: Now }) {
  const subscribe = (f: () => void) => {
    watching.add(f);
    return () => {
      watching.delete(f);
    };
  };
  const a = useSyncExternalStore(subscribe, () => awaited),
    back = useSyncExternalStore(subscribe, () => !!awaited && connections > awaited.connection),
    { info, may } = now,
    { tags, at } = useVersions(false, 0);
  const box = useRef<HTMLDivElement>(null);
  // The buttons that lead here are further down the page.
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'center' });
  }, [a?.at]);
  useEffect(() => {
    if (!a || a.done || !back || !now.ready) return;
    const judge = (version: string) =>
      a.version === version
        ? finish(`The server now runs ${version}.`, true)
        : finish(
            `The server is back, but still runs ${version}. The update did not install. The server's own log may say why.`,
          );
    if (may.console) {
      // A connection can also drop without a restart. Then the server has been running since before the request.
      if (!info.started || !info.version || info.started < a.at - 2000) return;
      if (a.what === 'update') judge(info.version);
      else if (a.what === 'restore')
        finish('The server is back. It does not report whether the restore worked, so check that your data is there.');
      else finish('The server has restarted.', true);
    } else if (a.what === 'update' && may.versions) {
      if (at > a.at && tags?.current) judge(String(tags.current));
      else void checkVersions(true);
    } else
      finish(
        `The connection is back. Your account cannot see whether the server restarted${a.what === 'restore' ? ' or whether the restore worked, so check that your data is there' : ''}.`,
      );
  }, [a, back, now.ready, info, may.console, may.versions, tags, at]);

  if (!a) return null;
  const what = { restart: 'A restart', restore: 'A restore', update: `The update to ${a.version}` }[a.what];
  return (
    <div
      ref={box}
      className={`callout server-outcome ${a.done?.good ? 'ok' : a.done || a.slow ? 'warn' : ''}`}
      role="status"
    >
      {a.done?.good ? (
        <CircleCheck size={18} aria-hidden />
      ) : a.done || a.slow ? (
        <TriangleAlert size={18} aria-hidden />
      ) : (
        <span className="spinner small" />
      )}
      <div>
        {a.done?.text ?? (
          <>
            {what} was requested at {timeOnly(a.at)}.{' '}
            {!a.slow
              ? 'Waiting for the server to come back.'
              : back || link === 'in'
                ? 'The server has not restarted since. It may have refused, or still be busy. Its own log may say why.'
                : 'The server has not come back yet. Look at the machine it runs on if this goes on.'}
          </>
        )}
      </div>
      {(a.done || a.slow) && (
        <Button
          kind="quiet"
          onClick={() => {
            clearTimeout(late);
            put(null);
          }}
        >
          Close
        </Button>
      )}
    </div>
  );
}
