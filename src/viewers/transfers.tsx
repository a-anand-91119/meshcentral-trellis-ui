import { useSyncExternalStore } from 'react';
import { Archive, Download, Upload, X } from 'lucide-react';
import type { Progress } from '../backend.ts';
import { bytes, plural } from '../format.ts';
import { stopped } from '../live/files.ts';
import { toast } from '../store.ts';
import { Button, IconButton } from '../ui/kit.tsx';

interface Job {
  id: number;
  name: string;
  size: number;
  part: number;
  kind: 'up' | 'down' | 'pack';
  text?: string;
  note?: string;
  failed?: string;
  over: boolean;
  stop?: AbortController;
}
let serial = 0;

/** What is being copied. Kept apart from the file list, which would otherwise be drawn again for every block that arrives. */
export class Transfers {
  jobs: Job[] = [];
  version = 0;
  private hear = new Set<() => void>();
  private timer = 0;
  /** Names that a job still running or waiting is going to write, so that a second one does not take them too. */
  readonly names = new Map<string, number>();
  claim(name: string) {
    this.names.set(name, (this.names.get(name) ?? 0) + 1);
    return () => {
      const n = (this.names.get(name) ?? 1) - 1;
      if (n) this.names.set(name, n);
      else this.names.delete(name);
    };
  }
  subscribe = (f: () => void) => {
    this.hear.add(f);
    return () => {
      this.hear.delete(f);
    };
  };
  private draw(now = false) {
    const go = () => {
      this.timer = 0;
      this.version++;
      this.hear.forEach(f => f());
    };
    if (now) {
      clearTimeout(this.timer);
      go();
    } else this.timer ||= window.setTimeout(go, 120);
  }
  /** Resolves to false when it failed or was stopped. */
  async run(
    name: string,
    size: number,
    kind: Job['kind'],
    stops: boolean,
    job: (p: Progress, signal: AbortSignal) => Promise<unknown>,
  ): Promise<boolean> {
    const stop = new AbortController(),
      j: Job = { id: ++serial, name, size, part: 0, kind, over: false, stop: stops ? stop : undefined };
    this.jobs = [...this.jobs, j];
    this.draw(true);
    try {
      const r = await job((part, text) => {
        j.part = part;
        j.text = text;
        this.draw();
      }, stop.signal);
      j.part = 1;
      if (r === 'same') j.note = 'Already there';
      else if (typeof r === 'number') j.size = r;
      else if (r === 'browser') j.note = 'In browser';
      return true;
    } catch (e) {
      j.failed = (e as Error).message || 'Failed';
      const note = (e as { note?: string }).note;
      if (j.failed !== stopped) toast(j.failed, 'bad');
      else if (note) toast(note);
      return false;
    } finally {
      j.over = true;
      j.text = undefined;
      this.draw(true);
    }
  }
  get busy() {
    return this.jobs.some(j => !j.over);
  }
  clear() {
    this.jobs = this.jobs.filter(j => !j.over);
    this.draw(true);
  }
  stop(j?: Job) {
    for (const x of j ? [j] : this.jobs) if (!x.over) x.stop?.abort();
  }
}

export function TransferList({ of }: { of: Transfers }) {
  useSyncExternalStore(of.subscribe, () => of.version);
  const { jobs } = of;
  if (!jobs.length) return null;
  const going = jobs.filter(j => !j.over),
    shown = [...going.slice(0, 4), ...jobs.filter(j => j.over).slice(-Math.max(2, 5 - going.length))];
  const Icon = { up: Upload, down: Download, pack: Archive };
  return (
    <section className="jobs files-jobs" aria-label="Transfers">
      <header>
        <b role="status">
          {going.length
            ? `${jobs.length - going.length} of ${plural(jobs.length, 'transfer')} done`
            : 'Transfers finished'}
        </b>
        <span className="grow" />
        {going.some(j => j.stop) && going.length > 1 && (
          <Button kind="quiet" onClick={() => of.stop()}>
            Stop all
          </Button>
        )}
        {going.length < jobs.length && (
          <Button kind="quiet" onClick={() => of.clear()}>
            Clear
          </Button>
        )}
      </header>
      {shown.map(j => {
        const I = Icon[j.kind];
        return (
          <div key={j.id} title={j.failed ?? j.name}>
            <span className="clip">
              <I size={13} aria-hidden /> {j.name}
              {j.text && <span className="muted"> {j.text}</span>}
            </span>
            <span className="track">
              <i style={{ width: (j.failed ? 0 : j.part * 100) + '%' }} />
            </span>
            <span className={`num ${j.failed && j.failed !== stopped ? 'failed' : 'muted'}`}>
              {j.failed
                ? j.failed === stopped
                  ? 'Stopped'
                  : 'Failed'
                : (j.note ?? (j.over ? (j.size ? bytes(j.size) : 'Done') : Math.round(j.part * 100) + '%'))}
            </span>
            {!j.over && j.stop ? <IconButton icon={X} label={`Stop ${j.name}`} onClick={() => of.stop(j)} /> : <span />}
          </div>
        );
      })}
    </section>
  );
}
