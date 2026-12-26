import { sampleFiles } from '../../sample/files.ts';
import { shell } from '../../viewers/shell.ts';
import { touched } from '../../live/core.ts';
import { defaults, unavailable, type Access, type DirectApi, type Files, type Options } from './api.ts';
import type { Device } from '../../data/types.ts';

const devices = new Map<string, Access>();
const storage = new Map<string, Files>();
function access(d: Device): Access {
  const current = devices.get(d.id);
  if (current) return { ...current, available: availability(d) };
  const a = {
    ports: { ...defaults },
    saved: { ssh: 0, rdp: 0 },
    edit: true,
    viewOnly: false,
    limited: false,
    remember: true,
    available: availability(d),
  };
  devices.set(d.id, a);
  return a;
}
function availability(d: Device) {
  const shell = d.online && ['mac', 'linux'].includes(d.os);
  return { rdp: d.online && d.os !== 'android', vnc: d.online && d.os !== 'android', ssh: shell, sftp: shell };
}
function remember(d: Device, o: Options, protocol: 'ssh' | 'rdp') {
  if (o.keep) {
    access(d).saved[protocol] = o.method === 'Private key' ? (o.keep === 2 ? 2 : 3) : 1;
    touched();
  }
}
export const sample: DirectApi = {
  access,
  async change(d, ports, clear) {
    const a = access(d);
    Object.assign(a.ports, ports);
    if (clear) a.saved[clear] = 0;
    touched();
  },
  async desktop(d, protocol, _host, o, hooks) {
    if (protocol === 'rdp') remember(d, o, protocol);
    const timer = setTimeout(() => hooks.ready(), 250);
    return {
      close() {
        clearTimeout(timer);
      },
      input: hooks.output,
      clipboard: hooks.clipboard,
      keys: hooks.output,
    };
  },
  terminal(d, o, _size, hooks) {
    remember(d, o, 'ssh');
    const sh = shell(d, 'SSH');
    const timer = setTimeout(() => {
      hooks.ready();
      hooks.output(sh.hello + sh.prompt);
    }, 250);
    let line = '';
    return {
      close() {
        clearTimeout(timer);
      },
      input(text) {
        if (text.startsWith('\x1b')) return;
        for (const c of text) {
          if (c === '\r' || c === '\n') {
            if (line.trim() === 'exit') return hooks.end();
            const out = sh.run(line);
            hooks.output('\r\n' + (out ? out + '\r\n' : '') + sh.prompt);
            line = '';
          } else if (c === '\x03') {
            line = '';
            hooks.output('^C\r\n' + sh.prompt);
          } else if (c === '\x7f' && line) {
            line = line.slice(0, -1);
            hooks.output('\b \b');
          } else if (c >= ' ') {
            line += c;
            hooks.output(c);
          }
        }
      },
    };
  },
  async files(d, o) {
    remember(d, o, 'ssh');
    if (!storage.has(d.id)) storage.set(d.id, Object.assign(sampleFiles(d), { can: unavailable, close() {} }));
    return storage.get(d.id)!;
  },
};
