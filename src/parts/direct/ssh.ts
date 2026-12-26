import { wsBase, type Msg } from '../../live/api.ts';
import { nodeId } from '../../live/map.ts';
import type { Device } from '../../data/types.ts';
import type { DirectApi, Hooks, Options, Size } from './api.ts';
import { sftp } from './sftp.ts';

const errors: Record<string, string> = {
  autherror: 'SSH sign-in failed. Check your username, password or key.',
  connectionerror: 'Cannot reach the SSH service. Check the host and port.',
  sessionerror: 'Your session expired. Sign in again.',
  sessiontimeout: 'The SSH service took too long to respond.',
};

function connect(d: Device, opts: Options, size: Size | undefined, hooks: Hooks) {
  const endpoint = size ? 'sshterminalrelay' : 'sshfilesrelay';
  const ws = new WebSocket(wsBase + endpoint + '.ashx?nodeid=' + encodeURIComponent(nodeId(d.id)));
  ws.binaryType = 'arraybuffer';
  let ready = false,
    closed = false,
    sent = false;
  const timer = window.setTimeout(() => fail(errors.sessiontimeout), 35000);
  function close() {
    closed = true;
    clearTimeout(timer);
    ws.close();
  }
  function fail(why?: string) {
    if (!closed) {
      close();
      hooks.end(why);
    }
  }
  const send = (m: Msg) => ws.send(JSON.stringify(m));
  ws.onclose = () => fail(ready ? 'The connection was lost' : errors.connectionerror);
  ws.onmessage = ({ data }) => {
    if (closed) return;
    if (data === 'c' || data === 'cr') {
      if (!size && !sent && !opts.method.startsWith('Saved')) {
        return fail('The server selected a saved SSH sign-in. Forget it before using different credentials.');
      }
      ready = true;
      clearTimeout(timer);
      hooks.ready();
      return;
    }
    if (typeof data === 'string' && data.startsWith('~')) return hooks.output(data.slice(1));
    if (data instanceof ArrayBuffer && (data.byteLength > 512 || new Uint8Array(data)[0] !== 123)) return;
    let m: Msg;
    try {
      m = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data));
    } catch {
      return;
    }
    if (String(m.ctrlChannel) === '102938' && m.type === 'ping') return send({ ctrlChannel: '102938', type: 'pong' });
    if (m.action === 'close') return fail(m.msg || errors.sessionerror);
    if (errors[m.action]) return fail(errors[m.action]);
    if (m.action !== 'sshauth' && m.action !== 'sshautoauth') return;
    if (sent) return fail('The key could not be opened. Check the file and passphrase.');
    sent = true;
    if (opts.method === 'Saved credentials' || opts.method === 'Saved key') {
      if (m.action === 'sshautoauth') return send({ action: 'sshautoauth', ...size });
      if (m.askkeypass && opts.method === 'Saved key')
        return send({ action: 'sshkeyauth', keypass: opts.keypass, ...size });
      return fail(
        m.askkeypass
          ? 'The saved key needs a passphrase.'
          : 'Saved credentials are unavailable. Enter new credentials.',
      );
    }
    const credentials =
      opts.method === 'Private key' ? { key: opts.key, keypass: opts.keypass } : { password: opts.password };
    send({ action: 'sshauth', username: opts.username, ...credentials, keep: opts.keep, ...size });
  };
  return {
    ws,
    close,
    input(text: string) {
      if (ready && !closed) ws.send('~' + text);
    },
    resize(s: Size) {
      size = s;
      if (ready && !closed) send({ action: 'resize', ...s });
    },
  };
}

export const terminal: DirectApi['terminal'] = (d, opts, size, hooks) => connect(d, opts, size, hooks);
export const files: DirectApi['files'] = (d, opts, onEnd) =>
  new Promise((resolve, reject) => {
    let started = false;
    const link = connect(d, opts, undefined, {
      ready() {
        started = true;
        resolve(sftp(link.ws, link.close));
      },
      end(reason) {
        if (started) onEnd(reason || 'SFTP disconnected.');
        else reject(new Error(reason));
      },
      output() {},
      clipboard() {},
    });
  });
