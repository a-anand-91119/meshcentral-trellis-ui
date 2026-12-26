import { handsFree } from '../../ui/leave.ts';
import { base, wsBase, type Msg } from '../../live/api.ts';
import type { Connection, Hooks, Options } from './api.ts';

const key = new URLSearchParams(location.search).get('key');
const suffix = key && /^[a-z0-9]+$/i.test(key) ? 'key=' + encodeURIComponent(key) : '';

export async function vnc(
  host: HTMLElement,
  cookie: string,
  local: boolean,
  o: Options,
  hooks: Hooks,
  signal: AbortSignal,
): Promise<Connection> {
  const url = base + 'novnc/core/rfb.js';
  const { default: RFB } = await import(/* @vite-ignore */ url);
  signal.throwIfAborted();
  const endpoint = wsBase + (local ? 'local' : 'mesh') + 'relay.ashx?auth=' + encodeURIComponent(cookie);
  const rfb = new RFB(host, endpoint + (suffix ? '&' + suffix : ''), {
    credentials: { password: o.password || undefined, username: o.username || undefined },
  });
  rfb.scaleViewport = true;
  rfb.showDotCursor = true;
  rfb.viewOnly = o.viewOnly;
  let connected = false;
  rfb.addEventListener(
    'connect',
    () => {
      connected = true;
      hooks.ready();
      if (handsFree()) rfb.focus();
    },
    { signal },
  );
  rfb.addEventListener(
    'disconnect',
    (e: CustomEvent) =>
      hooks.end(connected && e.detail.clean ? undefined : 'VNC disconnected. Check the service, port and password.'),
    { signal },
  );
  rfb.addEventListener('securityfailure', (e: CustomEvent) => hooks.end(e.detail.reason || 'VNC sign-in failed.'), {
    signal,
  });
  rfb.addEventListener(
    'credentialsrequired',
    (e: CustomEvent) => hooks.end('VNC requires ' + e.detail.types.join(' and ') + '.'),
    { signal },
  );
  rfb.addEventListener('clipboard', (e: CustomEvent) => hooks.clipboard(e.detail.text), { signal });
  return {
    close: () => rfb.disconnect(),
    input: text => rfb.clipboardPasteFrom(text),
    clipboard: text => rfb.clipboardPasteFrom(text),
    keys() {
      rfb.sendCtrlAltDel();
      rfb.focus();
    },
    scale(fit) {
      rfb.scaleViewport = fit;
    },
    viewOnly(on) {
      rfb.viewOnly = on;
    },
    picture: () => host.querySelector('canvas'),
  };
}

/* No Windows key here: the server passes 57435 and 57436 on without marking them as extended keys (apprelays.js), so the computer ignores them and
   "Win+R" would type a plain "r" into whatever is open. Ctrl+Esc opens the Start menu too, and Ctrl+Alt+Del offers to lock the computer. */
export const shortcuts: Record<string, number[]> = {
  'Ctrl+Alt+Del': [29, 56, 57427],
  'Start menu': [29, 1],
  'Ctrl+Shift+Esc': [29, 42, 1],
  'Alt+Tab': [56, 15],
  'Alt+F4': [56, 62],
  'Ctrl+W': [29, 17],
  'Print screen': [57399],
};
const negotiation = [
  'RDP negotiation failed.',
  'The host requires TLS.',
  'The host does not allow TLS.',
  'The host has no TLS certificate.',
  'The host rejected the security settings.',
  'The host requires network level authentication.',
  'The host requires TLS with user authentication.',
];
function reason(name: string, code?: number) {
  if (name === 'NODE_RDP_PROTOCOL_X224_NEG_FAILURE') return negotiation[code ?? 0] || negotiation[0];
  if (name === 'NODE_RDP_PROTOCOL_X224_NLA_NOT_SUPPORTED')
    return 'Network level authentication is unavailable on this connection.';
  if (/LOGON|AUTHENTICATION|PASSWORD/i.test(name))
    return 'RDP sign-in failed. Check the username, domain and password.';
  return 'RDP connection failed. ' + name + (code ? ' (' + code + ')' : '');
}

interface Mstsc {
  Canvas: { create(canvas: HTMLCanvasElement): { update(bitmap: Msg): void } };
  scancode(e: KeyboardEvent): number;
}
let loading: Promise<void> | undefined;
async function loadTools() {
  for (const name of ['mstsc', 'keyboard', 'rle', 'client', 'canvas']) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = base + 'mstsc/' + name + '.js';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('The server could not load its RDP viewer.'));
      document.head.append(script);
    });
  }
}

export async function rdp(
  host: HTMLElement,
  cookie: string,
  o: Options,
  hooks: Hooks,
  signal: AbortSignal,
): Promise<Connection> {
  await (loading ??= loadTools().catch(e => {
    loading = undefined;
    throw e;
  }));
  signal.throwIfAborted();
  const { Mstsc, MstscClient } = window as unknown as {
    Mstsc: Mstsc;
    MstscClient: { sendWheel(client: object, e: WheelEvent, x: number, y: number, reverse: boolean): void };
  };
  const canvas = document.createElement('canvas');
  const [w, h] =
    o.size === 'Fit to window'
      ? [host.clientWidth, host.clientHeight]
      : o.size === 'Browser'
        ? [innerWidth, innerHeight]
        : o.size === 'Screen'
          ? [screen.width, screen.height]
          : o.size.split('x').map(Number);
  const width = (canvas.width = Math.max(320, Math.min(4096, Math.floor(w / 4) * 4)));
  const height = (canvas.height = Math.max(240, Math.min(4096, h)));
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'RDP desktop');
  canvas.className = 'direct-canvas';
  host.append(canvas);
  let fitting = true;
  function scale(fit: boolean) {
    fitting = fit;
    const factor = fit ? Math.min(host.clientWidth / width, host.clientHeight / height) : 1;
    canvas.style.width = Math.floor(width * factor) + 'px';
    canvas.style.height = Math.floor(height * factor) + 'px';
  }
  const resize = new ResizeObserver(() => scale(fitting));
  resize.observe(host);
  scale(true);
  const render = Mstsc.Canvas.create(canvas);
  const ws = new WebSocket(wsBase + 'mstscrelay.ashx' + (suffix ? '?' + suffix : ''));
  ws.binaryType = 'arraybuffer';
  const wheel = { socket: ws };
  let bytes: ArrayBuffer | undefined,
    ready = false,
    viewOnly = o.viewOnly;
  function send(...message: unknown[]) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }
  ws.onopen = () =>
    send('infos', {
      ip: cookie,
      port: o.port,
      screen: { width, height },
      locale: o.layout || navigator.language,
      domain: o.domain,
      username: o.username,
      password: o.password,
      options: {
        flags: o.flags,
        savepass: !!o.keep,
        useServerCreds: o.method === 'Saved credentials',
        alternateShell: o.alternateShell,
        workingDir: o.workingDir,
      },
    });
  ws.onclose = () =>
    hooks.end(ready ? 'The connection was lost' : 'Could not reach RDP. Check the host, port and security settings.');
  ws.onmessage = ({ data }) => {
    if (typeof data !== 'string') {
      bytes = data;
      return;
    }
    try {
      const [action, value, code] = JSON.parse(data);
      switch (action) {
        case 'rdp-connect':
          ready = true;
          hooks.ready();
          if (handsFree()) canvas.focus();
          break;
        case 'rdp-bitmap':
          if (bytes) render.update({ ...value, data: bytes });
          bytes = undefined;
          break;
        case 'rdp-pointer':
          if (
            /^[a-z-]+$/.test(value) ||
            /^url\(["']?data:image\/(png|x-icon);base64,[a-z0-9+/=]+["']?\) *(\d+ +\d+)? *, *[a-z-]+$/i.test(value)
          )
            canvas.style.cursor = value;
          break;
        case 'rdp-clipboard':
          hooks.clipboard(value);
          break;
        case 'rdp-error':
          hooks.end(reason(value, code));
          break;
        case 'rdp-close':
          hooks.end(
            ready
              ? 'The connection was lost'
              : 'The RDP host closed the connection during setup. Check the host’s RDP settings.',
          );
          break;
        case 'ping':
          send('pong');
          break;
      }
    } catch {
      hooks.end('The RDP viewer could not read the remote display.');
    }
  };
  function position(e: MouseEvent) {
    const r = canvas.getBoundingClientRect();
    return [
      Math.max(0, Math.min(width - 1, Math.floor(((e.clientX - r.left) * width) / r.width))),
      Math.max(0, Math.min(height - 1, Math.floor(((e.clientY - r.top) * height) / r.height))),
    ];
  }
  const pressed = new Map<number, { button: number; point: number[] }>();
  function releasePointer(id: number, point?: number[]) {
    const press = pressed.get(id);
    if (!press) return;
    pressed.delete(id);
    send('mouse', ...(point ?? press.point), press.button, false);
  }
  function pointer(e: PointerEvent) {
    if (viewOnly || !ready) return;
    e.preventDefault();
    const point = position(e);
    if (e.type === 'pointerup') return releasePointer(e.pointerId, point);
    if (e.type === 'pointerdown') {
      const button = (o.swap ? [2, 3, 1] : [1, 3, 2])[e.button];
      if (!button) return;
      canvas.setPointerCapture(e.pointerId);
      canvas.focus();
      pressed.set(e.pointerId, { button, point });
      send('mouse', ...point, button, true);
    } else {
      const press = pressed.get(e.pointerId);
      if (press) press.point = point;
      send('mouse', ...point, 0, false);
    }
  }
  canvas.onpointerdown = canvas.onpointerup = canvas.onpointermove = pointer;
  canvas.onpointercancel = canvas.onlostpointercapture = e => releasePointer(e.pointerId);
  canvas.oncontextmenu = e => e.preventDefault();
  canvas.onwheel = e => {
    if (ready && !viewOnly) {
      const [x, y] = position(e);
      MstscClient.sendWheel(wheel, e, x, y, o.reverse);
    }
  };
  const held = new Set<number>();
  const release = () => {
    for (const id of pressed.keys()) releasePointer(id);
    for (const k of held) send('scancode', k, false);
    held.clear();
    win = undefined;
  };
  window.addEventListener('blur', release, { signal });
  canvas.onblur = release;
  // The Windows key (Command on a Mac) alone opens the Start menu. Nothing pressed together with it is sent, because it would arrive as a plain letter.
  let win: 'alone' | 'with' | undefined;
  canvas.onkeydown = canvas.onkeyup = e => {
    if (viewOnly || !ready) return;
    e.preventDefault();
    e.stopPropagation();
    const down = e.type === 'keydown';
    if (e.code === 'MetaLeft' || e.code === 'MetaRight') {
      if (down) win ??= held.size ? 'with' : 'alone';
      else {
        if (win === 'alone') press(shortcuts['Start menu']);
        win = undefined;
      }
      return;
    }
    if (down && (win || e.metaKey)) {
      if (win) win = 'with';
      return;
    }
    const k = Mstsc.scancode(e);
    if (!k || (!down && !held.has(k))) return;
    if (down) held.add(k);
    else held.delete(k);
    send('scancode', k, down);
  };
  function press(keys: number[]) {
    for (const k of keys) send('scancode', k, true);
    for (const k of [...keys].reverse()) send('scancode', k, false);
  }
  return {
    close() {
      release();
      resize.disconnect();
      ws.onmessage = ws.onclose = null;
      send('disconnect');
      ws.close();
      canvas.remove();
    },
    input(text) {
      if (!viewOnly) send('utype', text);
    },
    clipboard(text) {
      if (!viewOnly) send('clipboard', text);
    },
    keys(name) {
      if (viewOnly) return;
      press(shortcuts[name]);
      canvas.focus();
    },
    viewOnly(on) {
      release();
      viewOnly = on;
    },
    picture: () => canvas,
    scale,
  };
}
