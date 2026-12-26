import { Recorder } from '../parts/record/recorder.ts';
import { raw } from './core.ts';
import { openTunnel, type Protocol, type Tunnel } from './relay.ts';

const shells: Record<string, { protocol: Protocol; login?: boolean }> = {
  'Root shell': { protocol: 1 },
  'Admin shell': { protocol: 1 },
  'Admin PowerShell': { protocol: 6 },
  'User shell': { protocol: 8 },
  'User PowerShell': { protocol: 9 },
  'Login shell': { protocol: 1, login: true },
};

/** A shell on the device. Keeps what arrived before the screen was ready. */
export class TerminalLink {
  delay = 0;
  recorded = false;
  recorder?: Recorder;
  cols = 80;
  rows = 25;
  version = 0;
  private tunnel?: Tunnel;
  /** What came while no view was there to show it. Bounded, since a program can print for hours. */
  private early: Uint8Array[] = [];
  private held = 0;
  private cut = false;
  private screens = new Set<(d: Uint8Array) => void>();
  private keep?: (b: Blob) => void;
  private changes = new Set<() => void>();
  private slow = 0;
  private asked = false;
  private stop = new AbortController();
  constructor(
    readonly device: string,
    private windows: boolean,
    private on: { ready(): void; note(t: string, ms?: number, waiting?: boolean): void; closed(): void },
  ) {}
  subscribe = (f: () => void) => {
    this.changes.add(f);
    return () => {
      this.changes.delete(f);
    };
  };
  private changed() {
    this.version++;
    this.changes.forEach(f => f());
  }

  async start(method: string) {
    const ask = method.includes('consent'),
      kind = method.replace(/, .*/, ''),
      login = { ...(shells[kind] ?? { protocol: 1 }) };
    if (kind === 'Login shell' && raw.server.shellPolicy === 'user') login.protocol = 8;
    // A shell may stay silent at first, so the screen opens after a moment unless the device says it waits for someone.
    const late = () =>
      setTimeout(() => {
        if (!this.asked && !this.stop.signal.aborted) this.on.ready();
      }, 1200);
    this.tunnel = await openTunnel(
      this.device,
      login.protocol,
      {
        cols: this.cols,
        rows: this.rows,
        ...(this.windows ? {} : { xterm: true }),
        ...(login.login ? { requireLogin: true } : {}),
        ...(ask ? { consent: 16 } : {}),
      },
      {
        open: recorded => {
          this.recorded = recorded;
          late();
        },
        note: (t, ms, waiting) => {
          this.asked = !!waiting;
          this.on.note(t, ms, waiting);
          if (!t) late();
        },
        delay: ms => {
          this.delay = ms;
          this.changed();
        },
        closed: () => {
          clearTimeout(this.slow);
          this.keepRecord();
          this.on.closed();
        },
        data: d => {
          this.recorder?.data(d);
          if (this.screens.size) return this.screens.forEach(f => f(d));
          this.early.push(d);
          this.held += d.length;
          while (this.held > 2 ** 20 && this.early.length > 1) {
            this.held -= this.early.shift()!.length;
            this.cut = true;
          }
          if (!this.asked) this.on.ready();
        },
      },
      this.stop.signal,
    );
  }
  /** Several views can show one shell. The first one also gets what came before it. */
  attach(screen: (d: Uint8Array) => void) {
    if (this.cut) screen(new TextEncoder().encode('\r\n[Earlier text was left out]\r\n'));
    this.early.forEach(screen);
    this.early = [];
    this.held = 0;
    this.cut = false;
    this.screens.add(screen);
    return () => {
      this.screens.delete(screen);
    };
  }
  send(text: string) {
    this.tunnel?.send(new TextEncoder().encode(text));
  }
  size(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    clearTimeout(this.slow);
    this.slow = window.setTimeout(() => {
      this.tunnel?.control({ type: 'termsize', cols, rows });
      this.recorder?.note({ type: 'termsize', cols, rows });
      this.changed();
    }, 200); // while a window is dragged, only the last size matters
  }
  /** `keep` gets the file when the recording ends: by hand, or because the session did. */
  record(name: string, shown: string, keep: (b: Blob) => void) {
    if (this.recorder) return;
    this.keep = keep;
    this.recorder = new Recorder(1, name);
    this.recorder.note({ type: 'termsize', cols: this.cols, rows: this.rows });
    if (shown) this.recorder.data(new TextEncoder().encode(shown));
    this.changed();
  }
  keepRecord() {
    const r = this.recorder,
      keep = this.keep;
    this.recorder = this.keep = undefined;
    if (r) keep?.(r.finish());
    this.changed();
  }
  close() {
    clearTimeout(this.slow);
    this.keepRecord();
    this.stop.abort();
  }
}
