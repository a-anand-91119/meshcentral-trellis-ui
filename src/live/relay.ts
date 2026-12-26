import { ask, base, send, wsBase, type Msg } from './api.ts';
import { feature, raw } from './core.ts';
import { fetchPage } from './door.ts';
import { nodeId } from './map.ts';

export interface Hooks {
  /** The agent is on the other end and the session has started. */
  open(recorded: boolean): void;
  data(d: Uint8Array): void;
  /** A message meant for the person looking. An empty one clears it, `ms` says when it goes by itself, and `waiting` is set while the device asks the person there. */
  note(text: string, ms?: number, waiting?: boolean): void;
  delay?(ms: number): void;
  /** Who else is in this session (full user id to number of viewers) and since when. Sent by servers that let several people share one session. */
  others?(users: Record<string, number>, since?: number): void;
  /** The data now goes straight to the device instead of through the server. */
  direct?(): void;
  /** True while something runs that the agent keeps with the path it began on. The session moves to a direct connection only after that. */
  busy?(): boolean;
  closed(): void;
}
export interface Tunnel {
  /** False when it could not go out, because the connection is gone. */ send(
    d: string | Uint8Array<ArrayBuffer>,
  ): boolean;
  control(m: Msg): void;
  readonly sent: number;
  readonly received: number;
  readonly direct: boolean;
}
export type Protocol = 1 | 2 | 4 | 5 | 6 | 7 | 8 | 9;

/** For pages opened with a guest link, by device id. Those have no control channel: the server asks the agent itself when the guest connects, and it
    knows the device from the pass. `viewOnly` and `fine` (picture quality above 60%) are what the server allows this guest. */
export const guests = new Map<string, { auth: string; webrtc?: boolean; viewOnly?: boolean; fine?: boolean }>();
/** Whether the server allows a picture quality above 60%. */
export const finePicture = (device: string) => guests.get(device)?.fine ?? (guests.has(device) ? false : feature(512));

/** Texts for the numbers an agent can send instead of words. */
const texts = [
  '',
  'Waiting for the user to allow access',
  'The user said no',
  'The terminal could not be started, {0} ({1})',
  'No answer in time',
  'The device sent invalid data',
  'The screen cannot be captured',
  'The two sides could not agree on a protocol ({0})',
  'Network level authentication is not supported',
  'The device requires TLS',
  'The device does not allow TLS',
  'The device has no certificate for TLS',
  'The device has conflicting settings',
  'The device requires network level authentication',
  'The device requires TLS with user authentication',
];
export function agentText(m: Msg): string {
  const args: unknown[] = Array.isArray(m.msgargs) ? m.msgargs : [];
  return typeof m.msgid === 'number' && texts[m.msgid]
    ? texts[m.msgid].replace(/\{(\d)\}/g, (_, i) => String(args[i] ?? ''))
    : String(m.msg ?? '');
}

/** One id, in the only alphabet the relay accepts everywhere. */
const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 20);

/** Where the agent finds the relay. A domain with its own path ("/company/") has its own address there, one with its own host name does not. */
function relayPath(): string {
  const domain = String(raw.me._id ?? '').split('/')[1];
  return domain && new URL(base).pathname.toLowerCase().endsWith(`/${domain.toLowerCase()}/`) ? `*/${domain}/` : '*/';
}

const query = new URLSearchParams(location.search);
let ice: Promise<RTCConfiguration | undefined> | undefined;
/** The server's own list of helpers for direct connections. It is only written into its page. */
const iceSettings = () =>
  (ice ??= fetchPage('')
    .then(p => (p.vars.webrtcconfiguration ? (JSON.parse(p.vars.webrtcconfiguration) as RTCConfiguration) : undefined))
    .catch(() => undefined));
const wantsDirect = (device: string) =>
  typeof RTCPeerConnection === 'function' &&
  (query.has('webrtc')
    ? query.get('webrtc') === '1'
    : (guests.get(device)?.webrtc ?? (!!raw.server.features && feature(128))));

/** Joins this browser and one agent through the server's relay. The server puts both ends together by the shared id.
    `stop` ends it at any time, also while it is still starting. Nothing is opened after that, and no hook is called any more. */
export async function openTunnel(
  device: string,
  protocol: Protocol,
  options: Msg | null,
  hooks: Hooks,
  stop: AbortSignal,
): Promise<Tunnel> {
  const guest = guests.get(device),
    id = token(),
    nodeid = nodeId(device);
  const { cookie, rcookie } = guest ? { cookie: guest.auth, rcookie: '' } : await ask({ action: 'authcookie' });
  stop.throwIfAborted();
  const slow = query.get('slowrelay');
  const ws = new WebSocket(
    `${wsBase}meshrelay.ashx?browser=1&p=${protocol}${guest ? '' : `&nodeid=${encodeURIComponent(nodeid)}`}&id=${id}&auth=${encodeURIComponent(cookie)}${slow ? '&slowrelay=' + encodeURIComponent(slow) : ''}`,
  );
  ws.binaryType = 'arraybuffer';
  let live = false,
    over = false,
    beat = 0,
    sent = 0,
    received = 0;
  let peer: RTCPeerConnection | undefined,
    channel: RTCDataChannel | undefined,
    theirs = false,
    direct = false,
    moving = false,
    swap = 0,
    held: (string | Uint8Array<ArrayBuffer>)[] = [];
  const control = (m: Msg) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ctrlChannel: '102938', ...m }));
  };
  const drop = () => {
    const p = peer;
    peer = undefined;
    channel = undefined;
    p?.close();
  };
  const shut = () => {
    over = true;
    held = [];
    clearInterval(beat);
    clearTimeout(swap);
    control({ type: 'close' });
    drop();
    ws.close();
  };
  const end = () => {
    if (over) return;
    shut();
    hooks.closed();
  };

  /* A direct connection. The session starts through the server and moves over once both sides are ready.
     The agent only listens on the new path after it has read our word on the old one, so what is sent meanwhile waits for its answer. */
  const move = () => {
    if (over || direct || moving || !theirs || channel?.readyState !== 'open') return;
    if (hooks.busy?.()) {
      clearTimeout(swap);
      swap = window.setTimeout(move, 500);
      return;
    }
    moving = true;
    clearInterval(beat);
    control({ type: 'webrtc0' });
    control({ type: 'webrtc1' });
    clearTimeout(swap);
    swap = window.setTimeout(moved, 4000);
  };
  const moved = () => {
    if (over || !moving) return;
    clearTimeout(swap);
    moving = false;
    direct = true;
    const all = held;
    held = [];
    try {
      for (const d of all) channel?.send(d as string);
    } catch {
      return end();
    }
    hooks.delay?.(0);
    hooks.direct?.();
  };
  const offer = async () => {
    const config = guest ? undefined : await iceSettings();
    if (over) return;
    const p = (peer = new RTCPeerConnection(config)),
      c = (channel = p.createDataChannel('DataChannel'));
    c.binaryType = 'arraybuffer';
    c.onopen = move;
    c.onmessage = e => take(e.data);
    c.onclose = () => {
      if ((direct || moving) && peer === p) end();
    };
    let sdp = '';
    // The agent wants one offer with every address in it.
    p.onicecandidate = e => {
      if (e.candidate) sdp += `a=${e.candidate.candidate}\r\n`;
      else control({ type: 'offer', sdp });
    };
    p.oniceconnectionstatechange = () => {
      if (peer !== p) return;
      if (p.iceConnectionState === 'failed' || p.iceConnectionState === 'disconnected') {
        if (direct || moving) end();
        else drop();
      }
    };
    const o = await p.createOffer();
    sdp = o.sdp ?? '';
    await p.setLocalDescription(o);
  };

  const word = (text: string) => {
    let m: Msg | undefined;
    try {
      m = JSON.parse(text);
    } catch {
      /* plain text */
    }
    if (String(m?.ctrlChannel) !== '102938') return hooks.data(new TextEncoder().encode(text));
    switch (m!.type) {
      case 'console': {
        const t = agentText(m!);
        hooks.note(
          t,
          typeof m!.timeout === 'number' && m!.timeout > 0 ? m!.timeout * 1000 : undefined,
          !!t && (m!.msgid === 1 || /^waiting\b/i.test(t)),
        );
        break;
      }
      case 'metadata':
        hooks.others?.(m!.users ?? {}, m!.startTime);
        break;
      case 'rtt':
        if (typeof m!.time === 'number' && !direct) hooks.delay?.(Date.now() - m!.time);
        break;
      case 'ping':
        control({ type: 'pong' });
        break;
      case 'answer':
        peer?.setRemoteDescription({ type: 'answer', sdp: m!.sdp }).catch(drop);
        break;
      case 'webrtc0':
        theirs = true;
        move();
        break;
      case 'webrtc1':
        control({ type: 'webrtc2' });
        break;
      case 'webrtc2':
        moved();
        break;
      case 'close':
        end();
        break;
    }
  };
  const take = (data: string | ArrayBuffer) => {
    if (typeof data === 'string') return word(data);
    received += data.byteLength;
    hooks.data(new Uint8Array(data));
  };

  // The agent reads this address as it stands, without decoding it. For a guest the server sends it.
  ws.onopen = () => {
    if (guest) return;
    try {
      send({
        action: 'msg',
        type: 'tunnel',
        nodeid,
        value: `${relayPath()}meshrelay.ashx?p=${protocol}&nodeid=${nodeid}&id=${id}&rauth=${rcookie}`,
        usage: protocol,
      });
    } catch {
      end();
    }
  };
  ws.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
    if (over) return;
    if (live) return take(data);
    if (data !== 'c' && data !== 'cr') {
      if (typeof data === 'string' && data[0] === '{') word(data);
      return;
    }
    live = true;
    if (options) control({ ...options, type: 'options' });
    ws.send(String(protocol));
    const tick = () => control({ type: 'rtt', time: Date.now() });
    beat = window.setInterval(tick, 5000);
    tick();
    hooks.open(data === 'cr');
    // A session the server records has to stay with the server.
    if (data !== 'cr' && (protocol === 2 || protocol === 5) && wantsDirect(device)) offer().catch(drop);
  };
  ws.onclose = end;
  stop.addEventListener(
    'abort',
    () => {
      if (!over) shut();
    },
    { once: true },
  );
  return {
    send: d => {
      try {
        if (over) return false;
        if (moving) held.push(d);
        else if (direct && channel) channel.send(d as string);
        else if (ws.readyState === WebSocket.OPEN) ws.send(d);
        else return false;
        sent += d.length;
        return true;
      } catch {
        return false;
      }
    },
    control,
    get sent() {
      return sent;
    },
    get received() {
      return received;
    },
    get direct() {
      return direct;
    },
  };
}
