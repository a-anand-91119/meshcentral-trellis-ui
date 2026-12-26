/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { base, wsBase, type Msg } from '../../live/api.ts';
import { nodeId } from '../../live/map.ts';
import { handsFree } from '../../ui/leave.ts';
import type { AmtApi } from './api.ts';

export function storageRequest(data: ArrayBuffer) {
  if (![71, 68].includes(new Uint8Array(data)[0])) return data;
  const headers = new TextDecoder().decode(data).split('\r\n\r\n')[0];
  if (!/^(GET|DELETE) \/amt-storage\//.test(headers)) return data;
  // The browser script emits two final chunks on empty storage requests.
  return new TextEncoder().encode(headers.replace(/Transfer-Encoding: chunked/i, 'Content-Length: 0') + '\r\n\r\n')
    .buffer;
}

// Each session gets its own document for the stock keyboard handlers and relay paths.
export async function runtime(kind: 'desktop' | 'terminal' | 'wsman' | 'ider', target?: HTMLElement) {
  const frame = document.createElement('iframe');
  frame.hidden = !target;
  frame.title = kind === 'desktop' ? 'Hardware desktop' : 'Serial over LAN';
  (target ?? document.body).append(frame);
  const w = frame.contentWindow as Msg,
    doc = frame.contentDocument!;
  const sockets = new Set<WebSocket>();
  const close = () => {
    for (const socket of sockets) {
      socket.onclose = null;
      socket.close();
    }
    frame.remove();
  };
  w.urlvars = {};
  w.WebSocket = class extends WebSocket {
    send(data: ArrayBuffer) {
      super.send(kind === 'wsman' ? storageRequest(data) : data);
    }
    constructor(url: string) {
      super(wsBase + 'webrelay.ashx?' + url.split('?')[1]);
      sockets.add(this);
      this.addEventListener('close', () => sockets.delete(this));
    }
  };
  const scripts = ['common-0.0.1', 'amt-0.2.0'];
  if (kind === 'wsman') scripts.push('amt-wsman-ws-0.2.0', 'amt-wsman-0.2.0');
  else {
    scripts.push('amt-redir-ws-0.1.0');
    if (kind === 'desktop') scripts.push('zlib', 'zlib-inflate', 'zlib-adler32', 'zlib-crc32', 'amt-desktop-0.0.2');
    else scripts.push(kind === 'terminal' ? 'amt-terminal-0.0.2' : 'amt-ider-ws-0.0.1');
  }
  try {
    await Promise.all(
      scripts.map(
        name =>
          new Promise<void>((done, fail) => {
            const script = doc.createElement('script');
            script.async = false;
            script.onload = () => done();
            script.onerror = () => fail(Error('Could not load ' + name + ' from this server.'));
            script.src = base + 'scripts/' + name + '.js';
            doc.head.append(script);
          }),
      ),
    );
  } catch (e) {
    close();
    throw e;
  }
  return { w, doc, close };
}

export const connect: AmtApi['connect'] = async (d, target, kind, o, state) => {
  const rt = await runtime(kind, target);
  const { w, doc } = rt,
    kvm = kind === 'desktop';
  const screen = doc.createElement(kvm ? 'canvas' : 'div');
  screen.id = 'output';
  screen.tabIndex = 0;
  screen.setAttribute('aria-label', kvm ? 'Remote desktop' : 'Serial terminal');
  doc.body.style.cssText = 'margin:0;background:#101112;color:white;font-family:monospace';
  doc.body.append(screen);
  // The driver draws the focus tool by moving an element with this name.
  const focus = doc.createElement('div');
  focus.id = 'DeskFocus';
  focus.style.cssText = 'display:none;position:absolute;border:3px dashed #e66;border-radius:4px;pointer-events:none';
  if (kvm) doc.body.append(focus);
  const m = kvm
    ? w.CreateAmtRemoteDesktop(screen.id)
    : w.CreateAmtRemoteTerminal(screen.id, o.size === '80 × 25' ? { cols: 80, rows: 25 } : { cols: 100, rows: 30 });
  let observer: ResizeObserver | undefined;
  if (kvm) {
    // It places that element from a global `pos` that it never sets (MeshCentral 1.3.3).
    Object.defineProperty(w, 'pos', { get: () => m.getPositionOfControl(screen) });
    Object.assign(m, {
      bpp: o.encoding.includes('8-bit') ? 1 : 2,
      useRLE: o.encoding.includes('ZRLE'),
      localKeyMap: o.local,
      ReverseMouseWheel: o.reverse,
      showmouse: o.cursor,
    });
    screen.style.cssText = 'display:block;margin:auto;max-width:100%';
    observer = new ResizeObserver(() => {
      const frame = doc.defaultView?.frameElement as HTMLIFrameElement | null;
      if (frame) frame.style.height = Math.min(screen.offsetHeight, window.innerHeight * 0.75) + 'px';
    });
    observer.observe(screen);
    screen.oncontextmenu = e => e.preventDefault();
    if (o.input) {
      m.GrabMouseInput();
      m.GrabKeyInput();
    }
  } else {
    screen.style.cssText = 'width:max-content;line-height:1.15';
    if (o.input) {
      screen.onkeydown = e => {
        m.TermHandleKeyDown(e);
        if (
          [
            'ArrowUp',
            'ArrowDown',
            'ArrowLeft',
            'ArrowRight',
            'PageUp',
            'PageDown',
            'Home',
            'End',
            'Insert',
            'Delete',
          ].includes(e.key) ||
          /^F\d+$/.test(e.key)
        )
          e.preventDefault();
      };
      screen.onkeyup = m.TermHandleKeyUp;
      screen.onkeypress = m.TermHandleKeys;
    }
    const process = m.ProcessData;
    m.ProcessData = (text: string) => {
      const lf = m.lineFeed;
      process(text);
      m.lineFeed = lf;
    };
  }
  m.screen = screen;
  const redir = w.CreateAmtRedirect(m);
  redir.onStateChanged = (_: unknown, code: number) => {
    state(
      ['Connection closed', 'Connecting', 'Signing in', 'Connected'][code] +
        (redir.serverIsRecording ? ' · Server recording' : ''),
      code === 3,
    );
    if (code === 3 && handsFree()) screen.focus();
  };
  redir.Start(encodeURIComponent(nodeId(d.id)), 16994, '*', '*', 0);
  return {
    module: m,
    stop: () => {
      observer?.disconnect();
      redir.onStateChanged = null;
      redir.tlsv1only = 1;
      redir.Stop();
      rt.close();
    },
  };
};

function serverSocket(id: string) {
  const socket = new WebSocket(
    wsBase +
      'webider.ashx?' +
      new URLSearchParams({ host: nodeId(id), port: '16994', tls: '0', serverauth: '1', tls1only: '0' }),
  );
  socket.onopen = () => socket.send(JSON.stringify({ action: 'start' }));
  return socket;
}
export const images: AmtApi['images'] = d =>
  new Promise((done, fail) => {
    const socket = serverSocket(d.id);
    const timeout = setTimeout(() => socket.close(), 12000);
    socket.onclose = () => {
      clearTimeout(timeout);
      fail(Error('Could not list server images.'));
    };
    socket.onmessage = e => {
      const message = JSON.parse(e.data);
      if (message.action !== 'dialog') return;
      // Read only encoded option values. Never run the supplied HTML or script.
      const files: string[] = [];
      for (const m of String(message.args.html).matchAll(/<option value='([^']+\.(?:iso|img))'/gi)) {
        try {
          files.push(decodeURIComponent(m[1]));
        } catch {
          /* malformed name */
        }
      }
      done(files);
      socket.close();
    };
  });
export const mount: AmtApi['mount'] = async (d, media, status) => {
  if (media.server) {
    const socket = serverSocket(d.id);
    socket.onmessage = e => {
      const msg = JSON.parse(e.data);
      if (msg.action === 'dialog')
        socket.send(
          JSON.stringify({
            action: 'dialogResponse',
            args: {
              ider: 1,
              floppyPath: encodeURIComponent(String(media.disk || '')),
              cdromPath: encodeURIComponent(String(media.cd || '')),
              iderStart: media.start,
            },
          }),
        );
      if (msg.action === 'error') status('Image error ' + msg.code);
      if (msg.action === 'state') status(['Disconnected', 'Connecting', 'Connected', 'Connected'][msg.state]);
      if (msg.action === 'stats') status('Connected · ' + msg.toAmt + ' bytes sent · ' + msg.fromAmt + ' received');
    };
    socket.onclose = () => status('Disconnected');
    return () => {
      socket.onclose = null;
      socket.close();
    };
  }
  const rt = await runtime('ider');
  const m = rt.w.CreateAmtRemoteIder(),
    redir = rt.w.CreateAmtRedirect(m);
  Object.assign(m, { floppy: media.disk || null, cdrom: media.cd || null, iderStart: media.start });
  m.sectorStats = (_: number, dev: number, total: number, start: number, length: number) =>
    status(
      'Connected · ' +
        (dev ? 'CD/DVD' : 'Floppy') +
        ' · ' +
        (start + length) +
        ' / ' +
        total +
        ' sectors · ' +
        m.bytesToAmt +
        ' bytes sent',
    );
  redir.onStateChanged = (_: unknown, code: number) =>
    status(['Disconnected', 'Connecting', 'Signing in', 'Connected'][code]);
  // The legacy transport passes ArrayBuffer to a string conversion meant for Uint8Array.
  m.ProcessBinaryData = (data: ArrayBuffer) => m.ProcessData(String.fromCharCode(...new Uint8Array(data)));
  const sendData = m.SendDataToHost;
  m.SendDataToHost = (device: number, completed: boolean, data: string, dma: number) => {
    sendData(device, completed, data, dma);
    status('Connected · ' + (device === 0xb0 ? 'CD/DVD' : 'Floppy') + ' · ' + m.bytesToAmt + ' bytes sent');
  };
  redir.Start(encodeURIComponent(nodeId(d.id)), 16994, '*', '*', 0);
  return () => {
    redir.onStateChanged = null;
    redir.tlsv1only = 1;
    redir.Stop();
    rt.close();
  };
};
