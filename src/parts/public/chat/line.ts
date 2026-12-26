/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { useSyncExternalStore } from 'react';
import type { Msg } from '../../../live/api.ts';
import { dateTimeExact } from '../../../format.ts';

/* One conversation, in the language of MeshCentral's own messenger page, so either side can be that page.
   Everything starts through the server's relay. Text and files move to a direct connection when there is one. */

export const MAX_FILE = 100 * 1024 * 1024,
  MAX_FILES = 10;
const BLOCK = 16000,
  MAX_BLOCK = 65536;

export interface FileItem {
  id: number;
  name: string;
  size: number;
  out: boolean;
  moved: number;
  /** unsure: all of it went out, and the other side never said that it arrived. */ state:
    'queued' | 'moving' | 'done' | 'unsure' | 'stopped';
  blob?: Blob;
  /** Received, and let go of when the chat was closed. */ gone?: boolean;
}
export interface Entry {
  key: number;
  at: number;
  who: 'me' | 'them' | 'note';
  text: string;
  file?: FileItem;
  /** Written before the other side was there. */ held?: boolean;
}
/** quiet: stopped waiting. refused: the server turns this conversation away at once, because the link is too old or two others are in it already. */
export type LineState = 'waiting' | 'open' | 'quiet' | 'refused' | 'closed';
export interface Door {
  url(): Promise<string>;
  ice(): Promise<RTCConfiguration | undefined>;
}
export type News = 'text' | 'file' | 'call' | 'joined';

interface Out {
  item: FileItem;
  file: File;
  data?: Uint8Array;
  acks: number;
  blocks: number;
  ended: boolean;
  late?: number;
}
interface In {
  item: FileItem;
  parts: Uint8Array<ArrayBuffer>[];
}
interface Peer {
  pc: RTCPeerConnection;
  ice: RTCIceCandidateInit[];
  hold?: number;
}

let keys = 1;
const flip = (id: number) => (id === 0 ? 0 : 3 - id);
const fileId = (id: unknown): id is number => typeof id === 'number' && isFinite(id) && id >= 0 && id < 1;
const text = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return s;
};
const bytes = (s: string) => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
};
const whyNot = (e: Error, what: string) =>
  e.name === 'NotAllowedError'
    ? `Your browser was not allowed to use the ${what}.`
    : e.name === 'NotFoundError'
      ? `No ${what} found on this computer.`
      : `The ${what} could not be started.`;

export class Line {
  entries: Entry[] = [];
  state: LineState = 'waiting';
  typing = false;
  recording = false;
  picture = '';
  /** Text and files no longer pass through the server. */
  direct = false;
  /** Counts up whenever a call ends. A camera allowed only after that belongs to no call any more. */
  private turn = 0;
  mine: MediaStream | null = null;
  theirs: MediaStream | null = null;
  muted = false;
  sharing = false;
  asking = false;
  onNews?: (what: News, text: string) => void;

  protected ws: WebSocket | null = null;
  protected heard = false;
  private peers = new Map<number, Peer>();
  private channel: RTCDataChannel | null = null;
  private ready = false;
  private theyReady = false;
  private queue: string[] | null = null;
  private config?: RTCConfiguration;
  private dice = 0;
  private since = Date.now();
  private quick = 0;
  private timer = 0;
  private settle = 0;
  private drafting = false;
  private outs: Out[] = [];
  private unsure: Out[] = [];
  private ins = new Map<number, In>();
  private rev = 0;
  private watching = new Set<() => void>();

  /** `push`: messages reach the other side's phone even while nobody has the chat open. `patience`: how long to wait, in ms. */
  constructor(
    readonly name: string,
    protected door: Door,
    readonly push = false,
    private patience = 180000,
  ) {}
  watch = (f: () => void) => {
    this.watching.add(f);
    return () => {
      this.watching.delete(f);
    };
  };
  version = () => this.rev;
  protected changed() {
    this.rev++;
    this.watching.forEach(f => f());
  }
  protected add(who: Entry['who'], t: string, more: Partial<Entry> = {}) {
    this.entries = [...this.entries, { key: keys++, at: Date.now(), who, text: t, ...more }];
    this.changed();
  }
  note(t: string) {
    this.add('note', t);
  }

  /* Relay */
  start() {
    this.since = Date.now();
    this.quick = 0;
    this.state = 'waiting';
    this.changed();
    void this.dial();
  }
  private async dial() {
    clearTimeout(this.timer);
    if (this.ws || this.state === 'closed') return;
    let ws: WebSocket;
    const from = Date.now();
    try {
      this.config = await this.door.ice().catch(() => undefined);
      const url = await this.door.url();
      if (this.ws || (this.state as LineState) === 'closed') return;
      ws = this.ws = new WebSocket(url);
    } catch {
      this.timer = window.setTimeout(() => void this.dial(), 3000);
      return;
    }
    let joined = false;
    ws.onmessage = ({ data }) => {
      if (this.ws !== ws || typeof data !== 'string') return;
      if (!joined && (data === 'c' || data === 'cr')) {
        joined = true;
        this.join(data === 'cr');
      } else if (data[0] === '{') this.take(data);
    };
    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
        this.quick = !joined && Date.now() - from < 6000 ? this.quick + 1 : 0;
        this.left();
      }
    };
  }
  protected join(recording: boolean) {
    this.recording = recording;
    this.heard = false;
    this.dice = Math.random();
    this.relay({ action: 'random', random: this.dice });
    // An earlier connection of our own may still be waiting at the server and answer for a moment. A real other side speaks at once.
    this.settle = window.setTimeout(() => this.arrive(), 1500);
  }
  protected arrive() {
    clearTimeout(this.settle);
    if (this.heard || (!this.ws && !this.simulated)) return;
    this.heard = true;
    this.state = 'open';
    this.note(this.name ? `${this.name} joined the chat` : 'Connected');
    const held = this.entries.filter(e => e.held);
    if (held.length) {
      this.entries = this.entries.map(e => (e.held ? { ...e, held: false } : e));
      held.forEach(e => this.post({ action: 'chat', msg: e.text }));
      this.changed();
    }
    this.onNews?.('joined', '');
  }
  protected simulated = false;
  private left() {
    clearTimeout(this.settle);
    const was = this.heard;
    this.reset();
    if (this.state === 'closed') return;
    if (was) {
      this.note(this.name ? `${this.name} left the chat` : 'The other side left the chat');
      this.since = Date.now();
    }
    this.state =
      this.quick >= 4 ? 'refused' : !this.push && Date.now() - this.since > this.patience ? 'quiet' : 'waiting';
    this.changed();
    if (this.state === 'waiting') this.timer = window.setTimeout(() => void this.dial(), this.quick ? 1500 : 500);
  }
  private reset() {
    this.heard = this.typing = this.recording = this.drafting = false;
    this.picture = '';
    [...this.ins.values(), ...this.outs].forEach(f => {
      if (f.item.state !== 'done') f.item.state = 'stopped';
    });
    this.outs.forEach(o => clearTimeout(o.late));
    this.outs = [];
    this.unsure = [];
    this.ins.clear();
    this.over();
    [0, 1, 2].forEach(i => this.hang(i, false));
  }
  close() {
    if (this.state === 'closed') return;
    this.state = 'closed';
    clearTimeout(this.timer);
    clearTimeout(this.settle);
    const ws = this.ws;
    this.ws = null;
    this.reset();
    ws?.close();
    this.changed();
  }

  /* Sending */
  private relay(m: Msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
  protected post(m: Msg) {
    const s = JSON.stringify(m);
    if (this.direct && this.channel?.readyState === 'open') this.channel.send(s);
    else if (this.queue) this.queue.push(s);
    else if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(s);
  }
  say(t: string) {
    if (!t.trim()) return;
    const now = this.state === 'open' || (this.push && this.ws?.readyState === WebSocket.OPEN);
    this.drafting = false;
    this.add('me', t, now ? {} : { held: true });
    if (now) this.post({ action: 'chat', msg: t });
  }
  draft(t: string) {
    const on = !!t;
    if (this.state !== 'open' || on === this.drafting) return;
    this.drafting = on;
    this.post({ action: 'outtext', value: on });
  }
  clear() {
    [...this.outs, ...this.ins.values()].forEach(f => this.stopFile(f.item));
    this.unsure = [];
    this.entries = [];
    this.changed();
  }
  transcript() {
    return (
      this.entries
        .map(
          e =>
            `${dateTimeExact(e.at)}  ${e.who === 'me' ? 'You' : e.who === 'them' ? this.name || 'Other side' : '-'}: ${e.file ? `${e.file.out ? 'Sent' : 'Received'} file ${e.file.name} (${e.file.size} bytes)${e.file.state === 'stopped' ? ', cancelled' : e.file.state === 'unsure' ? ', not confirmed' : ''}` : e.text}`,
        )
        .join('\r\n') + '\r\n'
    );
  }

  /* Receiving */
  protected take(data: unknown) {
    let m: Msg;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;
    if (String(m.ctrlChannel) === '102938') {
      if (
        m.type === 'image' &&
        typeof m.image === 'string' &&
        /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(m.image)
      ) {
        this.picture = m.image;
        this.changed();
      } else if (m.type === 'ping') this.post({ ctrlChannel: '102938', type: 'pong' });
      return;
    }
    if (m.action === 'ctrl') {
      if (m.value === 1) this.note('Sent to the phone as a notification.');
      else if (m.value === 2) this.note('The notification could not be sent to the phone.');
      if (typeof m.msg === 'string') this.note(m.msg);
      return;
    }
    if (!this.heard) this.arrive();
    switch (m.action) {
      case 'chat':
        if (m.msg == null) break;
        this.typing = false;
        this.add('them', String(m.msg));
        this.onNews?.('text', String(m.msg));
        break;
      case 'outtext':
        this.typing = !!m.value;
        this.changed();
        break;
      case 'random':
        if (this.dice > m.random) this.wire(this.peer(0)?.pc.createDataChannel('DataChannel'));
        break;
      case 'webRtcSdp':
        void this.described(flip(m.id), m.sdp);
        break;
      case 'webRtcIce': {
        const p = this.peers.get(flip(m.id));
        if (!p || !m.ice) break;
        if (p.pc.remoteDescription) p.pc.addIceCandidate(m.ice).catch(() => undefined);
        else p.ice.push(m.ice);
        break;
      }
      case 'videoStop':
        this.hang(flip(m.id), false);
        break;
      case 'rtcSwitch':
        if (m.v === 0) {
          this.theyReady = true;
          this.move();
        } else if (m.v === 1) this.relay({ action: 'rtcSwitch', v: 2 });
        else if (m.v === 2 && this.queue) {
          const q = this.queue;
          this.queue = null;
          this.direct = this.channel?.readyState === 'open';
          q.forEach(s => (this.direct ? this.channel! : this.ws)?.send(s));
          this.changed();
        }
        break;
      case 'file':
        this.offered(m);
        break;
      case 'fileUploadStart': {
        const f = this.ins.get(m.id);
        if (!f) {
          if (fileId(m.id)) this.post({ action: 'fileUploadCancel', id: m.id });
          break;
        }
        f.parts = [];
        f.item.moved = 0;
        f.item.state = 'moving';
        this.changed();
        for (let i = 0; i < 2; i++) this.post({ action: 'fileUploadAck', id: m.id });
        break;
      }
      case 'fileData': {
        const f = this.ins.get(m.id);
        if (
          !f ||
          f.item.state !== 'moving' ||
          typeof m.data !== 'string' ||
          m.data.length > MAX_BLOCK ||
          f.item.moved + m.data.length > f.item.size
        ) {
          this.refuse(m.id);
          break;
        }
        f.parts.push(bytes(m.data));
        f.item.moved += m.data.length;
        this.post({ action: 'fileUploadAck', id: m.id });
        this.changed();
        break;
      }
      case 'fileUploadEnd': {
        const f = this.ins.get(m.id);
        if (!f || f.item.state !== 'moving' || f.item.moved !== f.item.size) {
          this.refuse(m.id);
          break;
        }
        f.item.blob = new Blob(f.parts);
        f.item.state = 'done';
        this.ins.delete(m.id);
        this.post({ action: 'fileUploadAck', id: m.id });
        this.changed();
        this.onNews?.('file', f.item.name);
        break;
      }
      case 'fileUploadAck':
        this.acked(m.id);
        break;
      case 'fileUploadCancel': {
        const f = this.ins.get(m.id) ?? [...this.outs, ...this.unsure].find(o => o.item.id === m.id);
        if (f) this.stopFile(f.item, false);
        break;
      }
    }
  }

  /* Files. One goes out at a time, in blocks the other side confirms. */
  private offered(m: Msg) {
    if (
      !fileId(m.id) ||
      this.ins.has(m.id) ||
      typeof m.name !== 'string' ||
      !m.name ||
      m.name.length > 1024 ||
      typeof m.size !== 'number' ||
      !(m.size > 0) ||
      m.size > MAX_FILE ||
      this.ins.size >= MAX_FILES
    ) {
      if (fileId(m.id) && !this.ins.has(m.id)) this.post({ action: 'fileUploadCancel', id: m.id });
      return;
    }
    const item: FileItem = { id: m.id, name: m.name, size: m.size, out: false, moved: 0, state: 'queued' };
    this.ins.set(m.id, { item, parts: [] });
    this.add('them', '', { file: item });
  }
  private refuse(id: unknown) {
    if (!fileId(id)) return;
    this.post({ action: 'fileUploadCancel', id });
    const f = this.ins.get(id);
    if (f) this.stopFile(f.item, false);
  }
  sendFiles(files: File[]) {
    if (this.state !== 'open') return;
    if (files.length > MAX_FILES) return this.note(`Send up to ${MAX_FILES} files at a time.`);
    for (const file of files) {
      if (!file.size) {
        this.note(`${file.name} is empty and was not sent.`);
        continue;
      }
      if (file.size > MAX_FILE) {
        this.note(`${file.name} is larger than 100 MB and was not sent.`);
        continue;
      }
      const item: FileItem = {
        id: Math.random(),
        name: file.name,
        size: file.size,
        out: true,
        moved: 0,
        state: 'queued',
      };
      this.outs.push({ item, file, acks: 0, blocks: 0, ended: false });
      this.add('me', '', { file: item });
      this.post({ action: 'file', size: file.size, id: item.id, type: file.type, name: file.name });
      if (this.outs.length === 1) void this.nextFile();
    }
  }
  private async nextFile() {
    const o = this.outs[0];
    if (!o) return;
    try {
      o.data = new Uint8Array(await o.file.arrayBuffer());
    } catch {
      this.note(`${o.item.name} could not be read.`);
      this.stopFile(o.item);
      return;
    }
    if (this.outs[0] !== o) return;
    o.item.state = 'moving';
    this.changed();
    this.post({ action: 'fileUploadStart', size: o.item.size, id: o.item.id, type: o.file.type, name: o.item.name });
    this.expect(o, 30000);
  }
  private expect(o: Out, ms: number) {
    clearTimeout(o.late);
    o.late = window.setTimeout(() => {
      if (o.ended) this.sent(o, false);
      else {
        this.note(`The other side did not take ${o.item.name}.`);
        this.stopFile(o.item);
      }
    }, ms);
  }
  private acked(id: unknown) {
    const slow = this.unsure.find(x => x.item.id === id);
    if (slow) {
      if (++slow.acks >= slow.blocks + 3) this.sent(slow);
      return;
    }
    const o = this.outs[0];
    if (!o?.data || o.item.id !== id) return;
    o.acks++;
    if (o.ended) {
      if (o.acks >= o.blocks + 3) this.sent(o);
      return;
    }
    const at = o.item.moved;
    if (at < o.item.size) {
      const part = o.data.subarray(at, at + BLOCK);
      this.post({ action: 'fileData', id, data: text(part) });
      o.blocks++;
      o.item.moved += part.length;
    }
    // Two confirmations answer the start, one each block and one the end. When some are missing the next file still goes, and this one is marked.
    if (o.item.moved >= o.item.size) {
      o.ended = true;
      this.post({ action: 'fileUploadEnd', size: o.item.size, id, type: o.file.type, name: o.item.name });
      this.expect(o, 5000);
    } else this.expect(o, 30000);
    this.changed();
  }
  private sent(o: Out, sure = true) {
    const first = this.outs[0] === o;
    clearTimeout(o.late);
    o.item.state = sure ? 'done' : 'unsure';
    o.data = undefined;
    this.outs = this.outs.filter(x => x !== o);
    this.unsure = this.unsure.filter(x => x !== o);
    if (!sure) this.unsure.push(o);
    this.changed();
    if (first) void this.nextFile();
  }
  stopFile(item: FileItem, tell = true) {
    if (item.state === 'done' || item.state === 'stopped') return;
    item.state = 'stopped';
    if (tell) this.post({ action: 'fileUploadCancel', id: item.id });
    const first = this.outs[0]?.item === item;
    this.outs.forEach(o => {
      if (o.item === item) clearTimeout(o.late);
    });
    this.outs = this.outs.filter(o => o.item !== item);
    this.unsure = this.unsure.filter(o => o.item !== item);
    if (this.ins.get(item.id)?.item === item) this.ins.delete(item.id);
    this.changed();
    if (first) void this.nextFile();
  }

  /* Direct connections: 0 carries text and files, 1 what we show and say, 2 what they do. */
  private peer(id: number): Peer | undefined {
    const old = this.peers.get(id);
    if (old) return old;
    if (typeof RTCPeerConnection !== 'function') return undefined;
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection(this.config);
    } catch {
      return undefined;
    }
    const p: Peer = { pc, ice: [] };
    this.peers.set(id, p);
    pc.onicecandidate = e => {
      if (e.candidate) this.relay({ action: 'webRtcIce', ice: e.candidate, id });
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState !== 'failed') return;
      if (id === 1) this.note('No direct connection to the other side, so the call ended.');
      this.hang(id, id !== 0);
    };
    pc.ondatachannel = e => this.wire(e.channel);
    // A short pause lets several tracks go out in one offer.
    pc.onnegotiationneeded = () => {
      clearTimeout(p.hold);
      p.hold = window.setTimeout(
        () =>
          void (async () => {
            try {
              await pc.setLocalDescription(await pc.createOffer());
              this.relay({ action: 'webRtcSdp', sdp: pc.localDescription, id });
            } catch {
              if (this.peers.get(id) === p) this.hang(id);
            }
          })(),
        20,
      );
    };
    pc.ontrack = e => {
      const first = !this.theirs;
      this.theirs = e.streams[0] ?? new MediaStream([e.track]);
      e.track.onmute = e.track.onunmute = e.track.onended = () => this.changed();
      if (this.theirs) this.theirs.onremovetrack = () => this.changed();
      this.changed();
      if (first) {
        this.note(this.name ? `${this.name} is calling` : 'The other side is calling');
        this.onNews?.('call', '');
      }
    };
    return p;
  }
  private async described(id: number, sdp: RTCSessionDescriptionInit) {
    if (!sdp || ![0, 1, 2].includes(id)) return;
    const p = this.peer(id);
    if (!p) return;
    try {
      await p.pc.setRemoteDescription(sdp);
      p.ice.splice(0).forEach(c => p.pc.addIceCandidate(c).catch(() => undefined));
      if (sdp.type === 'offer') {
        await p.pc.setLocalDescription(await p.pc.createAnswer());
        this.relay({ action: 'webRtcSdp', sdp: p.pc.localDescription, id });
      }
    } catch {
      if (this.peers.get(id) === p) this.hang(id);
    }
  }
  private wire(c?: RTCDataChannel) {
    if (!c) return;
    this.channel = c;
    c.onmessage = e => this.take(e.data);
    c.onopen = () => {
      if (this.channel !== c) return;
      this.ready = true;
      if (!this.recording) {
        this.relay({ action: 'rtcSwitch', v: 0 });
        this.move();
      }
      this.changed();
    };
    c.onclose = () => {
      if (this.channel !== c) return;
      if (this.ready) {
        const ws = this.ws;
        this.ws = null;
        ws?.close();
        this.left();
      } else this.hang(0, false);
    };
  }
  /** Both ends are ready: say that nothing more comes through the relay, and hold back until the other side has seen that. */
  private move() {
    if (!this.recording && this.ready && this.theyReady && !this.direct && !this.queue) {
      this.queue = [];
      this.relay({ action: 'rtcSwitch', v: 1 });
    }
  }
  private hang(id: number, tell = true) {
    if (id === 0) {
      const c = this.channel;
      this.channel = null;
      this.ready = this.theyReady = this.direct = false;
      const q = this.queue;
      this.queue = null;
      q?.forEach(s => {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(s);
      });
      c?.close();
    }
    if (id === 1 || (id === 2 && !this.mine)) this.over();
    if (id === 1) {
      if (this.mine) this.note('Call ended');
      this.mine?.getTracks().forEach(t => {
        t.onended = null;
        t.stop();
      });
      this.mine = null;
      this.muted = this.sharing = false;
    }
    if (id === 2) {
      if (this.theirs && !this.mine && this.state !== 'closed') this.note('Call ended');
      this.theirs = null;
    }
    const p = this.peers.get(id);
    this.peers.delete(id);
    if (p) {
      clearTimeout(p.hold);
      p.pc.onicecandidate =
        p.pc.oniceconnectionstatechange =
        p.pc.onnegotiationneeded =
        p.pc.ontrack =
        p.pc.ondatachannel =
          null;
      p.pc.close();
    }
    if (tell) this.post({ action: 'videoStop', id });
    this.changed();
  }

  /* Calls */
  /** From here on, whatever the browser still asks about belongs to an old call. */
  private over() {
    this.turn++;
    this.asking = false;
  }
  /** Calls need a direct connection, and the one for text shows that it works here. */
  get canCall() {
    return this.state === 'open' && (this.ready || this.simulated) && !!navigator.mediaDevices;
  }
  async call(kind: 'voice' | 'video' | 'screen') {
    if (!this.canCall || this.asking) return;
    this.asking = true;
    this.changed();
    let got: MediaStream;
    const turn = this.turn,
      stale = () => turn !== this.turn;
    const voice = !!this.mine?.getAudioTracks().length;
    try {
      got = await this.media(kind, voice);
    } catch (e) {
      if (stale()) return;
      if (kind !== 'screen' || (e as Error).name !== 'NotAllowedError')
        this.note(
          whyNot(
            e as Error,
            kind === 'voice' ? 'microphone' : kind === 'video' ? (voice ? 'camera' : 'camera or microphone') : 'screen',
          ),
        );
      return;
    } finally {
      if (!stale()) {
        this.asking = false;
        this.changed();
      }
    }
    if (stale() || !this.canCall) {
      got.getTracks().forEach(t => t.stop());
      return;
    }
    const fresh = !this.mine,
      stream = (this.mine ??= new MediaStream()),
      pc = this.simulated ? undefined : this.peer(1)?.pc;
    for (const t of got.getTracks()) {
      const old = t.kind === 'video' ? stream.getVideoTracks()[0] : undefined,
        by = old && pc?.getSenders().find(s => s.track === old);
      if (old) {
        old.onended = null;
        old.stop();
        stream.removeTrack(old);
      }
      stream.addTrack(t);
      if (by) await by.replaceTrack(t).catch(() => undefined);
      else pc?.addTrack(t, stream);
      if (stale()) {
        got.getTracks().forEach(x => x.stop());
        return;
      }
      t.onended = () => this.dropTrack(t);
    }
    if (kind !== 'voice') this.sharing = kind === 'screen';
    if (fresh)
      this.note(
        { voice: 'Voice call started', video: 'Video call started', screen: 'You are sharing your screen' }[kind],
      );
    this.changed();
  }
  protected media(kind: 'voice' | 'video' | 'screen', voice: boolean): Promise<MediaStream> {
    return kind === 'screen'
      ? navigator.mediaDevices.getDisplayMedia({ video: true })
      : navigator.mediaDevices.getUserMedia({ audio: !voice, video: kind === 'video' });
  }
  private dropTrack(t: MediaStreamTrack) {
    if (!this.mine) return;
    t.onended = null;
    t.stop();
    this.mine.removeTrack(t);
    if (t.kind === 'video') this.sharing = false;
    if (!this.mine.getTracks().length) return this.hang(1);
    const pc = this.peers.get(1)?.pc,
      s = pc?.getSenders().find(x => x.track === t);
    if (pc && s) pc.removeTrack(s);
    this.changed();
  }
  stopVideo() {
    const t = this.mine?.getVideoTracks()[0];
    if (t) this.dropTrack(t);
  }
  mute() {
    this.muted = !this.muted;
    this.mine?.getAudioTracks().forEach(t => {
      t.enabled = !this.muted;
    });
    this.changed();
  }
  /** Ends both directions, theirs too. */
  endCall() {
    const theirs = !!this.theirs;
    this.over();
    if (this.mine) this.hang(1);
    if (theirs) this.hang(2);
  }
}
/** Draws the component again whenever something in the conversation changes. */
export const useLine = (l: Line) => useSyncExternalStore(l.watch, l.version);
