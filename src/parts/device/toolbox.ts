/* Asks the agent for things that no message of the server covers. The agent only answers these in its console, as text for people. */
import { askAgent, listen } from '../../live/api.ts';
import { nodeOf, request } from '../../live/core.ts';
import { nodeId } from '../../live/map.ts';
import { windowsSessions } from '../../live/sessions.ts';
import type { Boot, DeviceApi, How, PowerOp, Seat, Toolbox, WindowsSettings } from './api.ts';
import { toBoot, toCards, toDns, toLog, toNames, toPrinter, toSession, toSpotted, toUpdates } from './answers.ts';
import { current, pause, tally, toAgent } from './records.ts';

/** Commands this page sent by itself, for the console to show next to their answers. */
export const heard = new Set<(id: string, command: string) => void>();
const tellAll = (id: string, command: string) => {
  heard.forEach(f => f(id, command));
  return command;
};
const turns = new Map<string, Promise<unknown>>();
/** Sends one command after the other to a device and hands every line to `take`, until that gives a result. The answers do not say what they are about, so nothing else may ask in between. */
function tell<T>(
  id: string,
  commands: string[],
  take: (text: string) => T | undefined,
  ms = 20000,
  late: (() => T) | undefined = undefined,
): Promise<T> {
  const go = async () => {
    await current(id);
    if (!((nodeOf(id).conn ?? 0) & 1)) throw new Error('The device is offline');
    const nodeid = nodeId(id);
    let end = () => {};
    const answer = new Promise<T>((done, fail) => {
      const timer = setTimeout(() => {
        end();
        if (late) done(late());
        else fail(new Error('The device gave no answer in time. It may be busy'));
      }, ms);
      const stop = listen(m => {
        if (m.action !== 'msg' || m.type !== 'console' || m.nodeid !== nodeid || m.source === 'MQTT') return;
        const text = String(m.value ?? '')
            .replace(/\r/g, '')
            .trimEnd(),
          wrong = /^Command returned an exception error: (?:Error: )?([\s\S]+)/.exec(text);
        const unknown = /^Unknown command "(.+?)"/.exec(text);
        if (unknown && commands.some(c => c.toLowerCase().startsWith(unknown[1]))) {
          end();
          return fail(new Error('This device does not know how to do that'));
        }
        if (wrong) {
          end();
          return fail(new Error(`The device answered with an error: ${wrong[1].slice(0, 200)}`));
        }
        try {
          const v = take(text);
          if (v !== undefined) {
            end();
            done(v);
          }
        } catch (e) {
          end();
          fail(e as Error);
        }
      });
      end = () => {
        clearTimeout(timer);
        stop();
      };
    });
    answer.catch(() => undefined); // sending can fail first
    try {
      for (const value of commands) {
        await toAgent(id, 'console', { value: tellAll(id, value) });
      }
    } catch (e) {
      end();
      throw e;
    }
    return answer;
  };
  const mine = (turns.get(id) ?? Promise.resolve()).then(go);
  turns.set(
    id,
    mine.catch(() => undefined),
  );
  return mine;
}
/** For a command that answers with one text. */
const line = (id: string, command: string, fits: RegExp, ms?: number) =>
  tell(id, [command], t => (fits.test(t) ? t : undefined), ms);

/** Safe mode is a setting of the next start. The agent changes it without a word, so it is read back before anything is restarted. */
async function nextBoot(id: string, next: Extract<Boot, 'normal' | 'network'>) {
  const now = await tell(id, [`safemode ${next === 'normal' ? 'OFF' : 'ON'}`, 'safemode STATUS'], readBoot, 40000);
  if (now.next !== next) throw new Error('Windows did not accept the change, so it was not restarted');
  await request({ action: 'poweraction', nodeids: [nodeId(id)], actiontype: 3 });
}
const readBoot = (t: string) => {
  if (/^safemode (not|only) supported/.test(t))
    throw new Error('This 32-bit agent cannot change how a 64-bit Windows starts');
  return toBoot(t);
};
/** The power actions the server knows nothing about. */
export const stepAside: Partial<Record<PowerOp, (id: string) => Promise<How | void>>> = {
  lock: id => toAgent(id, 'console', { value: tellAll(id, 'lock') }).then(() => undefined),
  'screen-off': id => line(id, 'display sleep', /^Setting Display To/).then(() => undefined),
  'screen-on': id => line(id, 'display awake', /^Setting Display To/).then(() => undefined),
  // The server says "ok" to the message for this and then drops it, so the agent is told directly. A device that is asleep already cannot answer any more.
  hibernate: async id => {
    if (
      !(await tell(
        id,
        ['power 5'],
        t => {
          const m = /^Power action executed with return code: (-?\d+)/.exec(t);
          return m ? Number(m[1]) : /^Power command not supported/.test(t) ? 0 : undefined;
        },
        8000,
        () => 1,
      ))
    )
      throw new Error('The device refused. Hibernation is probably turned off there');
  },
  safe: id => nextBoot(id, 'network'),
  normal: id => nextBoot(id, 'normal'),
};

const lists = {
  pending: ['winupdates', /^Pending Updates \(\d+\):|^No pending updates\./],
  installed: ['winupdatesinstalled', /^Installed Updates \(\d+\):|^No installed updates found\./],
  history: ['winupdateshistory', /^Update History \(\d+\):|^No update history found\./],
} as const;

/** Everybody with a session, also people who went away without signing out. The agent's quick list leaves those out, so its console is asked. It has no name for them. */
async function sessions(id: string): Promise<Seat[]> {
  const rows: Record<string, unknown>[] = [];
  await tell(
    id,
    ['users'],
    t => {
      const s = toSession(t);
      if (s) rows.push(s);
      return /^Active users(: | are unknown)/i.test(t) || undefined;
    },
    10000,
  ).catch((e: Error) => {
    if (/offline|could not be reached/.test(e.message)) throw e;
  });
  if (!rows.length)
    rows.push(
      ...(Object.values((await askAgent(nodeId(id), 'userSessions', { tag: 2 }, 8000)).data ?? {}) as Record<
        string,
        unknown
      >[]),
    );
  return rows
    .filter(s => s && s.StationName !== 'Services' && (s.Username || s.State === 'Disconnected'))
    .map(s => ({
      id: Number.parseInt(String(s.SessionId)),
      user: [s.Domain, s.Username].filter(Boolean).join('\\'),
      state: String(s.State ?? ''),
      station: String(s.StationName ?? ''),
    }))
    .filter(s => s.id > 0 && s.id < 65536)
    .sort((a, b) => a.id - b.id);
}

export const toolbox = (run: DeviceApi['run']): Toolbox => ({
  screens: windowsSessions,
  // Windows knows the names the agent leaves out. Without the right to run commands, or on a Windows without this program, they stay unknown.
  async seats(id) {
    const all = await sessions(id);
    if (all.every(s => s.user)) return all;
    let stop = () => {};
    const names = await Promise.race([
      new Promise<string>(done => {
        stop = run([id], { shell: 1, as: 0, text: 'quser' }, (_, r) => {
          if (r.state !== 'running') done(r.state === 'done' ? r.text : '');
        });
      }),
      pause(8000).then(() => ''),
    ]).then(toNames);
    stop();
    return all.map(s => (s.user ? s : { ...s, user: names.get(s.id) ?? '' }));
  },
  updates: (id, which) => {
    const [command, fits] = lists[which];
    return tell(
      id,
      [command],
      t => {
        const e = /^(?:Error|win-updates error): (?:Error: )?(.+)/.exec(t);
        if (e) throw new Error(`Windows Update answered with an error: ${e[1].slice(0, 200)}`);
        return fits.test(t) ? toUpdates(t) : undefined;
      },
      180000,
    );
  },
  // One message per printer and none when there are none. The agent does one thing after the other, so the answer to a second command marks the end.
  printers: id => {
    const all: NonNullable<ReturnType<typeof toPrinter>>[] = [];
    return tell(
      id,
      ['printers', 'args end-of-printers'],
      t => {
        const p = toPrinter(t);
        if (p) all.push(p);
        return /^args [\s\S]*end-of-printers/.test(t) ? all : undefined;
      },
      60000,
    );
  },
  async network(id) {
    const cards = await tell(id, ['netinfo'], t => (/^\{\n/.test(t) ? toCards(t) : undefined)),
      dns = await line(id, 'dnsinfo', /^DNS Servers: /).then(toDns, () => []);
    return { cards, dns };
  },
  wifi: id => {
    const all = new Map<string, NonNullable<ReturnType<typeof toSpotted>>>(),
      list = () => [...all.values()].sort((a, b) => (b.signal ?? -999) - (a.signal ?? -999));
    return tell(
      id,
      ['scanwifi'],
      t => {
        if (/^Wifi (absent|module not present)/.test(t)) throw new Error('This device has no Wi-Fi');
        const s = toSpotted(t);
        if (s) all.set(s.id, s);
        return undefined;
      },
      12000,
      list,
    );
  },
  controllers: id => {
    let rows: [string, string][][] = [];
    return tell(
      id,
      ['domaininfo'],
      t => {
        if (/^There is already an outstanding/.test(t))
          throw new Error('The device is still looking since the last time. Try again in a minute');
        if (/^Domain Controller: No results/.test(t) || /^End of results/.test(t)) return rows;
        if (t[0] === '[')
          try {
            rows = (JSON.parse(t) as Record<string, string>[]).map(c =>
              (
                [
                  ['Domain', c.DomainName],
                  ['Controller', c.DomainControllerName],
                  ['Address', c.DomainControllerAddress],
                ] as [string, string][]
              ).filter(r => r[1]),
            );
          } catch {
            /* the output of something else */
          }
        return undefined;
      },
      70000,
    );
  },
  wakeFrom: async (id, mac) => {
    const hex = mac.replace(/[^\da-f]/gi, '');
    if (hex.length !== 12) throw new Error('A network address has 12 letters and digits, such as 00:1A:2B:3C:4D:5E');
    return Number(/(\d+)/.exec(await line(id, `wakeonlan ${hex}`, /^Sending wake-on-lan on \d+/))![1]);
  },
  async windows(id) {
    const out: WindowsSettings = { gaps: [] },
      part = async (what: string, get: () => Promise<void>) => {
        try {
          await get();
        } catch (e) {
          out.gaps.push(`${what}: ${(e as Error).message}`);
          if (/offline|could not be reached/.test((e as Error).message)) throw e;
        }
      };
    await part('Start mode', async () => {
      out.boot = await tell(id, ['safemode STATUS'], readBoot, 30000);
    });
    await part('Permission prompts', async () => {
      out.uac = /Interactive/.test(await line(id, 'uac get', /^UAC mode: /)) ? 'desktop' : 'secure';
    });
    await part('Remote Desktop port', async () => {
      const n = Number(/(\d+)\s*$/.exec(await line(id, 'rdpport get', /^Current RDP Port Set To: /))?.[1]);
      if (!n) throw new Error('the device did not say');
      out.rdp = n;
    });
    await part('Program windows', async () => {
      const t = await line(id, 'wpfhwacceleration STATUS', /^WPF Hardware Acceleration: /).catch((e: Error) => {
        throw /answered with an error/.test(e.message) ? new Error('somebody has to be signed in') : e;
      });
      out.drawing = /ENABLED/.test(t) ? 'on' : /DISABLED/.test(t) ? 'off' : 'default';
    });
    return out;
  },
  async setWindows(id, change) {
    if ('rdp' in change) {
      const t = await line(id, `rdpport ${change.rdp}`, /^(RDP Port Set To \d|Unable to Set RDP Port|RDP Port Must)/);
      if (!t.startsWith(`RDP Port Set To ${change.rdp},`)) throw new Error('Windows did not accept this port');
    } else if ('uac' in change) {
      const t = await line(
        id,
        `uac ${change.uac === 'desktop' ? 'interactive' : 'secure'}`,
        /^(UAC mode changed to|Unable to change UAC)/,
      );
      if (/^Unable/.test(t)) throw new Error('Windows did not accept the change');
    } else {
      // "OK" says little, so the setting is read back
      const t = await tell(id, [`wpfhwacceleration ${change.drawing.toUpperCase()}`, 'wpfhwacceleration STATUS'], t =>
        /^WPF Hardware Acceleration: /.test(t) ? t : undefined,
      ).catch((e: Error) => {
        throw /answered with an error/.test(e.message)
          ? new Error('Windows did not accept the change. Somebody has to be signed in')
          : e;
      });
      if ((/ENABLED/.test(t) ? 'on' : /DISABLED/.test(t) ? 'off' : 'default') !== change.drawing)
        throw new Error('Windows did not accept the change. Somebody has to be signed in');
    }
  },
  // "[]" can come from anything that runs on the device just now, so "no errors" is only believed when it is said twice.
  agentLog: async id => {
    const ask = () => tell(id, ['errorlog'], t => (t[0] === '[' ? toLog(t) : undefined)),
      first = await ask();
    return first.length ? first : ask();
  },
  // The agent's own way to sign out ends the session it runs in, which is that of the service. So Windows is asked to end the right one.
  async signOut(id, seat) {
    const name = (u: string) => u.split('\\').pop()!.toLowerCase(),
      open = async () =>
        (await sessions(id)).some(s => s.id === seat.id && (!s.user || !seat.user || name(s.user) === name(seat.user)));
    if (!(await open())) return;
    let said = '';
    let stop = () => {};
    const end = Date.now() + 50000;
    // The answer is lost when the connection breaks in between. Whether the session is gone is what counts.
    try {
      await Promise.race([
        new Promise<void>((done, fail) => {
          stop = run([id], { shell: 1, as: 0, text: `logoff ${seat.id}` }, (_, r) => {
            if (r.state === 'failed') fail(new Error(r.text));
            else if (r.state !== 'running') {
              said = r.text;
              done();
            }
          });
        }),
        pause(20000),
      ]);
    } finally {
      stop();
    }
    for (let i = 0; i < 8 && Date.now() < end; i++) {
      if (
        !(await open().catch(() => {
          throw new Error('Windows was asked, but the device stopped answering. Look again in a minute');
        }))
      )
        return;
      await pause(3000);
    }
    const why = said
      .split('\n')
      .map(l => l.trim())
      .filter(l => l && !/^Microsoft Windows|^\(c\)|>|^exit$/i.test(l))[0];
    throw new Error(
      why
        ? `Windows said: ${why.slice(0, 200)}`
        : 'Asked, but the session is still open. A program may be waiting for an answer',
    );
  },
  // "Success." means that the program for opening things was started. What came of it, nobody says.
  openFile: (ids, path) =>
    tally(ids, 'passed', async id => {
      if ((await line(id, `openfile "${path}"`, /^(Success|Failed)\.$/, 40000)) !== 'Success.')
        throw new Error('The device could not open it. Check the path, and that somebody is signed in there');
    }),
});
