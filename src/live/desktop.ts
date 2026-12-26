/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { Recorder } from '../parts/record/recorder.ts';
import { ALT, CAD, codeOf, CTRL, extended, keyFor, SHIFT, WIN } from '../viewers/keys.ts';
import { deskPrefs, type DeskPrefs } from '../viewers/prefs.ts';
import { get } from '../store.ts';
import { may, mayNow, type May } from './may.ts';
import { guests, openTunnel, type Tunnel } from './relay.ts';

/* MeshCentral's remote desktop: the agent sends JPEG or WebP tiles, this end draws them and sends mouse and keys.
   Every message is a command number, its size, then its fields, all 16-bit big-endian. */

const isMac = /Mac/.test(navigator.platform),
  isWindows = /^Win/.test(navigator.platform);
type Mod = 'shift' | 'ctrl' | 'alt' | 'meta' | 'altgr';
type Code = [code: number, ext: boolean];
const modKeys: Record<string, [Mod, number, boolean]> = {
  ShiftLeft: ['shift', 16, false],
  ShiftRight: ['shift', 161, false],
  ControlLeft: ['ctrl', 17, false],
  ControlRight: ['ctrl', 17, true],
  AltLeft: ['alt', 18, false],
  AltRight: ['alt', 18, true],
  MetaLeft: ['meta', 91, false],
  MetaRight: ['meta', 92, false],
};
const modCodes: Record<Mod, Code> = {
  shift: [16, false],
  ctrl: [17, false],
  alt: [18, false],
  meta: [91, false],
  altgr: [225, false],
};
const cursors = [
  'default',
  'progress',
  'crosshair',
  'pointer',
  'help',
  'text',
  'no-drop',
  'move',
  'nesw-resize',
  'ns-resize',
  'nwse-resize',
  'w-resize',
  'alias',
  'wait',
  'none',
  'not-allowed',
  'col-resize',
  'row-resize',
  'copy',
  'zoom-in',
  'zoom-out',
];

export interface Pointer {
  x: number;
  y: number;
}
export interface Shown {
  id: number;
  label: string;
  at?: { x: number; y: number; w: number; h: number };
}
export interface Remote {
  windows: boolean;
  mac: boolean;
  android: boolean;
}
interface Keys {
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  getModifierState?(k: string): boolean;
}

export class DesktopLink {
  readonly canvas = document.createElement('canvas');
  displays: Shown[] = [];
  display = 0;
  delay = 0;
  tiles = 0;
  recorded = false;
  remoteLocked = false;
  /** Lock keys that are on at the device: 1 Num Lock, 2 Scroll Lock, 4 Caps Lock. */
  locks = 0;
  /** What the agent can do with keys: 1 knows the right-hand ones, 2 applies held ones itself. */
  keyCaps = 0;
  cursor = 'default';
  others: Record<string, number> = {};
  sharedSince?: number;
  recorder?: Recorder;
  /** Swaps left and right for the next clicks. For touch screens. */
  rightClicks = false;
  /** Ctrl, Shift and Alt held by the on-screen buttons until the next key. */
  readonly sticky = new Set<'ctrl' | 'shift' | 'alt'>();
  /** Counts up on every change that the toolbar or status line shows. */
  version = 0;
  private draw = this.canvas.getContext('2d', { alpha: false })!;
  private tunnel?: Tunnel;
  private frames = new Set<() => void>();
  private changes = new Set<() => void>();
  private part: { need: number; have: number; cmd: number; bits: Uint8Array[] } | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private waiting: [number, Uint8Array][] | null = null;
  private held = new Map<string, Code>();
  private mods = new Map<Mod, Code>();
  private side = new Map<Mod, Code>();
  private alone = '';
  private lockDue = true;
  private moveTimer = 0;
  private moveTo?: Pointer;
  private lastDown = { t: 0, x: 0, y: 0 };
  private doubled = false;
  /** Mouse buttons that are down: which one the device was told, and where. */
  private pressed = new Map<number, { as: number; p: Pointer }>();
  private hand?: Keys & { buttons: number };
  private wakes: number[] = [];
  private refreshed = 0;
  private size = '';
  private keep?: (b: Blob) => void;
  private rights?: { rev: number; may: May };
  private over = false;
  private stop = new AbortController();
  /** Whether the display to begin with was looked at. */
  private chosen = false;

  /** `viewOnly` is fixed for the whole session: nothing that could touch the device is ever sent. `look` replaces the picture settings, for small previews. */
  constructor(
    readonly device: string,
    readonly remote: Remote,
    readonly viewOnly: boolean,
    private on: { ready(): void; note(t: string, ms?: number, waiting?: boolean): void; closed(): void },
    private look?: Partial<DeskPrefs>,
  ) {
    this.canvas.width = 0;
    this.canvas.height = 0;
  }

  private get prefs() {
    return { ...deskPrefs(this.device), ...this.look };
  }
  /** What may go to the device right now. Everything below asks this before it sends, whatever button or key it came from. */
  get now() {
    const rev = get().rev;
    if (this.rights?.rev !== rev) this.rights = { rev, may: may(this.device) };
    return mayNow(this.rights.may, this.viewOnly, this.keyCaps, this.look ? true : undefined);
  } // the wall has a switch of its own
  get limited() {
    return this.now.limited;
  }
  get direct() {
    return !!this.tunnel?.direct;
  }
  get received() {
    return this.tunnel?.received ?? 0;
  }
  get sent() {
    return this.tunnel?.sent ?? 0;
  }

  async start(consent?: number, tsid?: number) {
    this.tunnel = await openTunnel(
      this.device,
      2,
      {
        ...(consent ? { consent } : {}),
        ...(tsid !== undefined ? { tsid } : {}),
        ...(this.prefs.autolock && !this.viewOnly && !this.look ? { autolock: true } : {}),
      },
      {
        open: recorded => {
          this.recorded = recorded;
          this.rouse();
        },
        data: d => this.read(d),
        note: this.on.note,
        delay: ms => {
          this.delay = ms;
          this.changed();
        },
        direct: () => this.changed(),
        others: (users, since) => {
          this.others = users;
          this.sharedSince = since;
          this.changed();
        },
        closed: () => {
          this.end();
          this.on.closed();
        },
      },
      this.stop.signal,
    );
  }
  private end() {
    if (this.over) return;
    this.over = true;
    clearTimeout(this.moveTimer);
    this.wakes.forEach(clearTimeout);
    this.keepRecord();
    this.changed();
  }
  close() {
    this.releaseAll();
    this.end();
    this.stop.abort();
  }
  /** Agents can miss the first request for a picture, on phones and slow links above all. Asks a few more times until one comes, without touching the mouse. */
  private rouse() {
    this.wakes = [300, 800, 1600, 2600, 5000, 9000].map(ms =>
      window.setTimeout(() => {
        if (!this.tiles && !this.over) this.wake();
      }, ms),
    );
  }
  onFrame(f: () => void) {
    this.frames.add(f);
    return () => {
      this.frames.delete(f);
    };
  }
  subscribe = (f: () => void) => {
    this.changes.add(f);
    return () => {
      this.changes.delete(f);
    };
  };
  changed() {
    this.version++;
    this.changes.forEach(f => f());
  }

  /* Reading */
  private read(d: Uint8Array) {
    if (this.part) {
      this.part.bits.push(d);
      this.part.have += d.length;
      if (this.part.have < this.part.need) return;
      const all = new Uint8Array(this.part.have),
        { cmd, bits, need } = this.part;
      let at = 0;
      for (const b of bits) {
        all.set(b, at);
        at += b.length;
      }
      this.part = null;
      return this.command(cmd, all.subarray(0, need));
    }
    if (d.length < 4) return;
    let cmd = (d[0] << 8) | d[1],
      size = (d[2] << 8) | d[3];
    if (cmd === 27 && size === 8 && d.length >= 10) {
      cmd = (d[8] << 8) | d[9];
      size = d[4] * 0x1000000 + ((d[5] << 16) | (d[6] << 8) | d[7]);
      d = d.subarray(8);
    } // more than 64 KB
    if (size > d.length) this.part = { need: size, have: d.length, cmd, bits: [d] };
    else this.command(cmd, d.subarray(0, size));
  }
  private command(cmd: number, d: Uint8Array) {
    const u16 = (i: number) => (d[i] << 8) | d[i + 1];
    if (this.waiting) this.waiting.push([cmd, d.slice()]);
    else this.recorder?.screen(cmd, d);
    switch (cmd) {
      case 3:
        this.tile(u16(4), u16(6), d.slice(8));
        break;
      case 4: {
        const v = [4, 6, 8, 10, 12, 14].map(u16);
        this.queue = this.queue.then(() => {
          this.draw.drawImage(this.canvas, v[0], v[1], v[4], v[5], v[2], v[3], v[4], v[5]);
          this.painted();
        });
        break;
      }
      case 7: {
        // The agent sends this to everybody who is watching whenever one of them starts the picture. Answering a size that is known would
        // start it again, and two people watching would keep that going until the agent fails.
        const w = u16(4),
          h = u16(6),
          known = this.size === `${w} ${h}`;
        this.size = `${w} ${h}`;
        this.queue = this.queue.then(() => {
          if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
          }
          this.on.ready();
          this.changed();
          this.painted();
        });
        if (known) break;
        this.applyPicture();
        this.wake(false);
        this.out(0, 87, 0, 5, 2);
        if (!this.viewOnly) for (const k of [16, 17, 18, 91, 92]) this.key([k, false], false); // in case a key was left down by someone else
        break;
      }
      case 11: {
        const n = u16(4),
          old = this.displays;
        this.displays = Array.from({ length: n }, (_, i) => u16(6 + i * 2)).map(id => ({
          id,
          label: id === 65535 ? 'All displays' : `Display ${id}`,
          at: old.find(x => x.id === id)?.at,
        }));
        if (n) this.display = u16(6 + n * 2);
        if (n && !this.chosen) {
          this.chosen = true;
          this.wakes.push(window.setTimeout(() => this.beginWithOne(), 300));
        }
        this.changed();
        break;
      }
      case 18:
        if (d.length === 5) {
          if ((d[4] & 5) !== (this.locks & 5)) this.lockDue = true;
          this.locks = d[4];
          this.changed();
        }
        break;
      case 65: {
        const t = new TextDecoder().decode(d.subarray(4));
        if (t[0] !== '.') this.on.note(t);
        break;
      }
      case 82:
        for (let i = 4; i + 10 <= d.length; i += 10) {
          const x = this.displays.find(v => v.id === u16(i));
          if (x) x.at = { x: (u16(i + 2) << 16) >> 16, y: (u16(i + 4) << 16) >> 16, w: u16(i + 6), h: u16(i + 8) };
        }
        this.changed();
        break;
      case 86:
        if (d.length >= 6) {
          this.keyCaps = u16(4);
          this.changed();
        }
        break;
      case 87:
        if (d.length >= 5) {
          this.remoteLocked = d[4] !== 0;
          this.changed();
        }
        break;
      case 88:
        if (d.length >= 5) {
          this.cursor = cursors[d[4]] ?? 'default';
          this.changed();
        }
        break;
    }
  }
  private tile(x: number, y: number, image: Uint8Array<ArrayBuffer>) {
    const ready = createImageBitmap(new Blob([image])).catch(() => null); // decoded side by side, drawn in order
    this.queue = this.queue
      .then(() => ready)
      .then(b => {
        // A phone sends only what changed, so a piece that cannot be read would leave a hole until the next full picture.
        if (!b) {
          if (this.remote.android && !this.over && Date.now() - this.refreshed >= 2000) {
            this.refreshed = Date.now();
            this.refresh();
          }
          return;
        }
        if (!this.over) {
          this.draw.drawImage(b, x, y);
          this.tiles++;
          this.painted();
        }
        b.close();
      });
  }
  private painted() {
    this.frames.forEach(f => f());
  }

  /* Recording in the browser */
  get recording() {
    return !!this.recorder || !!this.waiting;
  }
  /** `keep` gets the file when the recording ends: by hand, or because the session did. */
  async record(name: string, keep: (b: Blob) => void): Promise<boolean> {
    if (this.recording || this.over) return false;
    const missed: [number, Uint8Array][] = (this.waiting = []);
    this.keep = keep;
    this.changed();
    await this.queue;
    const r = new Recorder(2, name);
    await r.picture(this.canvas);
    if (this.waiting !== missed) return false; // stopped before it began
    for (const [cmd, d] of missed) r.screen(cmd, d);
    this.waiting = null;
    this.recorder = r;
    this.changed();
    return true;
  }
  keepRecord() {
    const r = this.recorder,
      keep = this.keep;
    this.recorder = this.keep = undefined;
    this.waiting = null;
    if (r) keep?.(r.finish());
    this.changed();
  }

  /* Sending */
  private out(...b: number[]) {
    this.tunnel?.send(new Uint8Array(b));
  }
  /** Changes the picture of this link only, for the wall of desktops. */
  setLook(look: Partial<DeskPrefs>) {
    this.look = look;
    this.applyPicture();
  }
  applyPicture() {
    const p = this.prefs;
    this.out(
      0,
      5,
      0,
      10,
      p.agentencoding,
      p.quality,
      p.scaling >> 8,
      p.scaling & 255,
      p.framerate >> 8,
      p.framerate & 255,
    );
  }
  refresh() {
    this.out(0, 6, 0, 4);
  }
  /** Starts the picture without touching the device. Agents can miss the first request on slow links. */
  wake(again = true) {
    this.out(0, 8, 0, 5, 0);
    if (again) this.refresh();
  }
  show(display: number) {
    this.out(0, 12, 0, 6, display >> 8, display & 255);
    this.display = display;
    this.changed();
  }
  /** A session starts on display 1 where the device would show all of them in one picture. Everybody who watches a device sees the same display,
      so it is left as it is when somebody else is there already, for guests, and for the small pictures on the wall. */
  private beginWithOne() {
    if (
      this.over ||
      this.look ||
      this.display !== 65535 ||
      guests.has(this.device) ||
      Object.values(this.others).reduce((a, b) => a + b, 0) > 1
    )
      return;
    if (this.displays.filter(x => x.id !== 65535).length > 1 && this.displays.some(x => x.id === 1)) this.show(1);
  }
  lockInput(on: boolean) {
    if (this.now.full) this.out(0, 87, 0, 5, on ? 1 : 0);
  }
  lockNow() {
    if (this.now.full) this.tunnel?.control({ type: 'lock' });
  }
  lockOnClose(on: boolean) {
    if (!this.viewOnly) this.tunnel?.control({ type: 'autolock', value: on });
  }

  /* `key`, `tap`, `unicode` and `click` are the plain messages. Whether they may go out is decided before, so that what is held can always be let go. */
  private key([code, ext]: Code, down: boolean) {
    if (!this.viewOnly) this.out(0, 1, 0, 6, ext && this.remote.windows ? (down ? 4 : 3) : down ? 0 : 1, code);
  }
  private tap(k: Code) {
    this.key(k, true);
    this.key(k, false);
  }
  private unicode(text: string) {
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      for (const up of [0, 1]) this.out(0, 85, 0, 7, up, c >> 8, c & 255);
    }
  }
  /** Characters from the local keyboard. Shift and AltGr are already part of them. */
  private typed(text: string) {
    const now = this.now;
    if (!now.input) return;
    if (now.limited) text = text.replace(/[^\p{L}\p{N} ]/gu, '');
    if (this.sticky.size) {
      for (const ch of text) {
        const k = keyFor(ch);
        if (k) this.tap([k.code, false]);
        else this.unicode(ch);
      }
      return this.unstick();
    }
    this.releaseMods();
    this.unicode(text);
  }
  /** Types a whole text, for the "Type text" and saved text buttons. */
  type(text: string) {
    if (!this.now.text) return;
    if (this.remote.android) {
      const d = new TextEncoder().encode(
        'android-text:' + encodeURIComponent(text.slice(0, 4096).replace(/[\uD800-\uDBFF]$/, '')),
      );
      const m = new Uint8Array(d.length + 4);
      m.set([0, 17, m.length >> 8, m.length & 255]);
      m.set(d, 4);
      this.tunnel?.send(m);
      return;
    }
    let shift = false;
    const hold = (on: boolean) => {
      if (on !== shift) {
        this.key([16, false], on);
        shift = on;
      }
    };
    for (const ch of text.replace(/\r\n?/g, '\n')) {
      const k = ch === '\n' || ch === '\t' || this.prefs.remotekeymap ? keyFor(ch) : undefined;
      if (k) {
        hold(k.shift);
        this.tap([k.code, false]);
      } else {
        hold(false);
        this.unicode(ch);
      }
    }
    hold(false);
  }
  /** Presses a shortcut stored as one number, see viewers/keys.ts. */
  press(k: number) {
    if (!this.now.combos) return;
    if (k === CAD) return this.out(0, 10, 0, 4);
    const all: Code[] = [];
    if (k & SHIFT) all.push([16, false]);
    if (k & ALT) all.push([18, false]);
    if (k & CTRL) all.push([17, true]);
    if (k & WIN) all.push([91, true]);
    if (k & 0xffff) all.push([k & 0xff, false]);
    all.forEach(c => this.key(c, true));
    all.reverse().forEach(c => this.key(c, false));
  }
  stick(m: 'ctrl' | 'shift' | 'alt') {
    if (!this.now.combos) return;
    const on = !this.sticky.has(m);
    if (on) this.sticky.add(m);
    else this.sticky.delete(m);
    this.key(modCodes[m], on);
    this.changed();
  }
  private unstick() {
    if (!this.sticky.size) return;
    this.sticky.forEach(m => this.key(modCodes[m], false));
    this.sticky.clear();
    this.changed();
  }

  /* A key press goes out as text (the character the local layout made) or as a key, never both. Held keys such as Shift are sent
     only when a key or click needs them, and are taken from the event's own state. */
  private get asText() {
    return this.remote.android || !this.prefs.remotekeymap;
  }
  private get early() {
    return this.remote.mac && !(this.keyCaps & 2);
  }
  private codeFor([, code, ext]: [Mod, number, boolean]): Code {
    if (code === 161 && !this.remote.windows && !(this.keyCaps & 1)) return [16, false];
    if (code === 18 && ext) return !this.prefs.remotekeymap ? [18, false] : this.keyCaps & 1 ? [165, true] : [18, true];
    return [code, ext];
  }
  private wanted(e: Keys): Record<Mod, boolean> {
    const g = !!e.getModifierState?.('AltGraph');
    return { shift: e.shiftKey, ctrl: e.ctrlKey && !g, alt: e.altKey && !g, meta: e.metaKey, altgr: g };
  }
  private syncMods(e: Keys, press: boolean) {
    const want = this.wanted(e);
    for (const [m, c] of [...this.mods])
      if (!want[m]) {
        if (m === 'meta') this.releaseKeys();
        this.key(c, false);
        this.mods.delete(m);
      } // a Mac browser reports no key-up while Cmd is held
    if (press)
      for (const m of Object.keys(want) as Mod[])
        if (want[m] && !this.mods.has(m)) {
          const c: Code = m === 'altgr' && this.keyCaps & 1 ? [165, true] : (this.side.get(m) ?? modCodes[m]);
          this.key(c, true);
          this.mods.set(m, c);
        }
  }
  private releaseKeys() {
    this.held.forEach(k => this.key(k, false));
    this.held.clear();
  }
  private releaseMods() {
    this.mods.forEach(k => this.key(k, false));
    this.mods.clear();
  }
  /** Lets go of a mouse button that no longer has a hand on it. */
  letGo() {
    if (this.moveTo) {
      this.click(0, this.moveTo);
      this.moveTo = undefined;
    }
    this.pressed.forEach(x => this.click(x.as * 2, x.p));
    this.pressed.clear();
    this.doubled = false;
  }
  /** A key or a turn of the wheel was used here and not sent. The held Ctrl or Shift does not count as pressed by itself then. */
  usedHere() {
    this.alone = '';
  }
  releaseAll() {
    this.letGo();
    this.releaseKeys();
    this.releaseMods();
    this.unstick();
    this.alone = '';
    this.lockDue = true;
  }
  /** Sets the device's lock keys to the local ones when someone begins to type. A browser reports its own only with a key press. */
  private syncLocks(e: Keys) {
    if (this.viewOnly) return;
    this.lockDue = false;
    for (const [name, bit, code] of [
      ['CapsLock', 4, 20],
      ['NumLock', 1, 144],
    ] as const) {
      if ((bit === 1 && (isMac || this.remote.mac)) || !!e.getModifierState?.(name) === !!(this.locks & bit)) continue;
      this.tap([code, bit === 1]);
      this.locks ^= bit;
    }
  }
  private isLock(e: KeyboardEvent) {
    return e.code === 'CapsLock' || (e.code === 'NumLock' && !isMac && !this.remote.mac);
  }
  /** The same keys MeshCentral's own page lets through for these people. The agent does not check them. */
  private barred(e: KeyboardEvent) {
    return (
      e.altKey || e.ctrlKey || e.metaKey || (e.keyCode < 32 && e.keyCode !== 8 && e.keyCode !== 13) || e.keyCode > 90
    );
  }

  /** True when the browser should go on and build the text itself. It then arrives through `text`. */
  keyDown(e: KeyboardEvent): boolean {
    const now = this.now;
    if (!now.input || (now.limited && this.barred(e))) return false;
    if (this.isLock(e)) {
      if (isMac) this.syncLocks(e);
      return false;
    }
    if (this.lockDue) this.syncLocks(e);
    const m = modKeys[e.code];
    if (m) {
      this.side.set(m[0], this.codeFor(m));
      this.alone = this.early || e.repeat ? '' : e.code;
      this.syncMods(e, this.early);
      return false;
    }
    this.alone = '';
    if (this.asText && (['Dead', 'Process', 'Unidentified'].includes(e.key) || e.isComposing || e.keyCode === 229)) {
      this.syncMods(e, false);
      return true;
    }
    const w = this.wanted(e);
    // Alt and digits on the number pad make one character in Windows. The browser hands it over when Alt goes up, so the keys themselves stay here.
    if (this.asText && isWindows && w.alt && !w.ctrl && !w.meta && /^Numpad\d$/.test(e.code) && /^\d$/.test(e.key))
      return false;
    if (this.asText && [...e.key].length === 1 && !w.ctrl && !w.meta && (!w.alt || isMac)) {
      this.releaseMods();
      return true;
    }
    if (isMac && this.early && w.meta && !w.ctrl && !w.alt && e.key.length === 1) {
      this.syncMods(e, true);
      return false;
    } // such an agent would type the letter instead
    this.syncMods(e, true);
    const place = codeOf(e.code),
      letter = /^[a-z0-9]$/i.test(e.key) && !e.code.startsWith('Numpad');
    const code =
      !this.prefs.remotekeymap && letter
        ? e.key.toUpperCase().charCodeAt(0)
        : this.prefs.remotekeymap && this.remote.mac
          ? place
          : !e.keyCode || e.keyCode === 229
            ? place
            : ({ 59: 186, 173: 189, 61: 187 }[e.keyCode] ?? e.keyCode);
    if (code) {
      const k: Code = [code & 255, extended.has(e.code)];
      this.held.set(e.code, k);
      this.key(k, true);
      if (this.sticky.size) {
        this.key(k, false);
        this.held.delete(e.code);
        this.unstick();
      }
    }
    return false;
  }
  keyUp(e: KeyboardEvent) {
    const now = this.now;
    if (!now.input) return this.releaseAll();
    if (this.isLock(e)) {
      if (!now.limited) this.syncLocks(e);
      return;
    }
    const k = this.held.get(e.code);
    if (k) {
      this.held.delete(e.code);
      this.key(k, false);
    }
    const m = modKeys[e.code];
    if (m && this.alone === e.code) {
      this.syncMods(e, true);
      this.tap(this.codeFor(m));
    } else this.syncMods(e, false); // Windows alone opens the Start menu
    this.alone = '';
  }
  text(t: string) {
    if (this.asText) this.typed(t);
  }
  /** Keys without a character from an on-screen keyboard. */
  tapKey(code: number) {
    const now = this.now;
    if (!now.input || (now.limited && code !== 8 && code !== 13)) return;
    this.tap([code, false]);
    this.unstick();
  }

  /** Held keys go along with clicks, drags, moves and the wheel. Option is left out of plain moves: pressed and let go by itself, it opens the menu bar in Windows. */
  private along(e?: Keys & { buttons: number }) {
    if (!e || this.limited || (isMac && e.altKey && !e.buttons)) return;
    this.alone = '';
    this.syncMods(e, true);
  }
  private flush() {
    if (!this.moveTo) return;
    this.click(0, this.moveTo);
    this.moveTo = undefined;
    this.along(this.hand);
    this.hand = undefined;
  }
  mouse(p: Pointer, button = 0, down = false, e?: MouseEvent) {
    if (!this.now.input) {
      if (this.pressed.size) this.letGo();
      return;
    }
    if (!button) {
      // At most one move per screen refresh. The last one always goes out, so the pointer ends where the hand stopped.
      this.moveTo = p;
      this.hand = e;
      this.pressed.forEach(x => {
        x.p = p;
      });
      this.moveTimer ||= window.setTimeout(() => {
        this.moveTimer = 0;
        this.flush();
      }, 15);
      return;
    }
    this.flush();
    this.along(e);
    const was = this.pressed.get(button);
    this.pressed.delete(button);
    if (!down && !was) {
      this.doubled = false;
      return;
    } // it was let go already
    let b = button;
    if (this.prefs.swapmouse !== this.rightClicks && (b === 2 || b === 8)) b = b === 2 ? 8 : 2;
    if (!down) b = was!.as;
    // A Mac pairs two clicks only when the second is sent as a double click, which also lets the button go.
    if (this.remote.mac && b === 2 && down) {
      const t = Date.now(),
        l = this.lastDown;
      this.doubled = t - l.t < 400 && Math.abs(l.x - p.x) < 5 && Math.abs(l.y - p.y) < 5;
      this.lastDown = { t: this.doubled ? 0 : t, ...p };
      if (this.doubled) return this.click(0x88, p);
    }
    if (down) this.pressed.set(button, { as: b, p });
    this.click(down ? b : b * 2, p);
  }
  private click(b: number, p: Pointer) {
    this.out(0, 2, 0, 10, 0, b, p.x >> 8, p.x & 255, p.y >> 8, p.y & 255);
  }
  wheel(p: Pointer, deltaY: number, e?: MouseEvent) {
    if (!deltaY || !this.now.input) return;
    this.flush();
    this.along(e);
    const way = this.prefs.rmw ? -1 : 1,
      n = this.remote.android
        ? (deltaY > 0 ? -120 : 120) * way
        : Math.max(-3000, Math.min(3000, Math.round(-deltaY * 3 * way)));
    const d = (n < 0 && !this.remote.android ? ~-n : n) & 0xffff; // MeshCentral writes the size of a turn towards the hand with its bits turned over, except for Android
    this.out(0, 2, 0, 12, 0, 0, p.x >> 8, p.x & 255, p.y >> 8, p.y & 255, d >> 8, d & 255);
  }
}
