import { useEffect, useState } from 'react';
import type { Msg } from '../../live/api.ts';
import { useRaw } from '../../live/core.ts';
import { useStore } from '../../store.ts';
import type { May } from './api.ts';
import { noPlan, readPlan, type Plan } from './health.ts';
import { server } from './index.ts';
import { readSetup, type Setup } from './setup.ts';

/** What the "info" command of the server console tells. Only full administrators get an answer. */
export interface Info {
  version?: string;
  node?: string;
  system?: string;
  mode?: string;
  database?: string;
  uptime?: number;
  /** When the server program started, by the clock here. */
  started?: number;
  /** Memory of the server program, in bytes. */
  memory?: number;
  /** Seconds of processor time the server program has used. */
  worked?: number;
  /** Everything the server complained about since it started. */
  warnings?: Msg[];
  /** Short names of the plugins that are running. */
  plugins?: string[];
}
export async function readInfo(): Promise<Info> {
  const i = JSON.parse(await server.answer('info')) as Msg,
    cpu = i.cpuUsage;
  return {
    version: typeof i.meshVersion === 'string' ? i.meshVersion.replace(/^v/, '') : undefined,
    node: i.nodeVersion?.replace(/^v/, ''),
    system: [i.platform, i.arch].filter(Boolean).join(', '),
    mode: i.runMode,
    database: i.database,
    memory: i.memoryUsage?.rss,
    uptime: i.uptime,
    started: typeof i.uptime === 'number' ? Date.now() - i.uptime * 1000 : undefined,
    worked: cpu ? (cpu.user + cpu.system) / 1e6 : undefined,
    warnings: Array.isArray(i.warnings) ? i.warnings : undefined,
    plugins: Array.isArray(i.plugins) ? i.plugins : undefined,
  };
}

/** What the Server pages know, kept while moving between their tabs. */
export interface Now {
  ready: boolean;
  failed: string;
  may: May;
  stats: Msg | null;
  /** The live numbers since the page was opened, one set every 10 seconds, newest last. */
  history: Msg[];
  /** The state of Google Drive backups, only when the server is set up for them. */
  drive: Msg | null;
  info: Info;
  /** Share of a processor core the server program used lately. */
  recent?: number;
  /** What config.json says about backups, and about everything else without its secrets. Undefined when this account may not read it. */
  plan: Plan;
  setup?: Setup;
  /** Whether only full administrators can sign in for now. Undefined when that is not known. */
  maintenance?: boolean;
  /** Switches it, and fails when the server does not say that it did. */
  setMaintenance: (on: boolean) => Promise<void>;
  /** Undefined as long as the server has not said whether there are any. */
  warnings?: Msg[];
  /** Goes up each time the connection comes back, for example after a restart. */
  visit: number;
}

/** "Maintenance mode: Enabled" */
const readMaintenance = (text: string) => {
  const m = /^Maintenance mode: (Enabled|Disabled)/.exec(text);
  return m ? m[1] === 'Enabled' : undefined;
};
const quietly = (m: Msg) => {
  try {
    server.send(m);
  } catch {
    /* The connection is gone, and with it the request. */
  }
};

export function useServer(): Now {
  const connected = useStore(s => s.link === 'in');
  const [ready, setReady] = useState(false),
    [failed, setFailed] = useState(''),
    [visit, setVisit] = useState(0);
  const [stats, setStats] = useState<Msg | null>(null),
    [history, setHistory] = useState<Msg[]>([]),
    [drive, setDrive] = useState<Msg | null>(null);
  const [info, setInfo] = useState<Info>({}),
    [recent, setRecent] = useState<number>();
  const [config, setConfig] = useState<{ plan: Plan; setup?: Setup }>({ plan: noPlan }),
    [maintenance, setClosed] = useState<boolean>();
  const may = useRaw(server.may),
    first = useRaw(server.warnings);

  useEffect(() => {
    if (!connected) return;
    let here = true;
    setVisit(v => v + 1);
    const add = (m: Msg) => {
      setStats(m);
      setHistory(old => [...old, { ...m, time: Date.now() }].slice(-360));
    };
    const stop = server.listen(m => {
      if (m.action === 'serverstats') add(m);
      if (m.action === 'serverBackup') setDrive(m);
    });
    server.open().then(
      () => {
        if (!here) return;
        setReady(true);
        setFailed('');
        if (!server.may().page) return;
        // A second timer on the server would never be stopped, so the old one goes first.
        quietly({ action: 'serverstats', interval: 0 });
        server.call({ action: 'serverstats', interval: 10000 }).catch((e: Error) => {
          if (here) setFailed(e.message);
        });
      },
      (e: Error) => {
        if (here) setFailed(e.message);
      },
    );
    return () => {
      here = false;
      stop();
      quietly({ action: 'serverstats', interval: 0 });
    };
  }, [connected]);

  useEffect(() => {
    if (!connected || !may.console) return;
    let here = true,
      before: Info | undefined;
    setInfo({});
    setClosed(undefined);
    const read = () => {
      void server.answer('maintenance').then(
        text => {
          if (here) setClosed(readMaintenance(text));
        },
        () => undefined,
      );
      void readInfo().then(
        i => {
          if (!here) return;
          setInfo(i);
          if (
            before?.worked !== undefined &&
            i.worked !== undefined &&
            before.uptime !== undefined &&
            i.uptime! > before.uptime
          )
            setRecent((i.worked - before.worked) / (i.uptime! - before.uptime));
          before = i;
        },
        () => undefined,
      );
    };
    read();
    const again = setInterval(read, 30000);
    return () => {
      here = false;
      clearInterval(again);
    };
  }, [connected, may.console, visit]);

  // The file is read once per visit. Everything the pages do not show is dropped at once, passwords first.
  useEffect(() => {
    if (!connected || !may.config) return;
    let here = true;
    server.call({ action: 'serverconfig' }).then(
      r => {
        if (here && typeof r.data === 'string')
          setConfig({ plan: readPlan(r.data), setup: readSetup(r.data, server.me().split('/')[1] ?? '') });
      },
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [connected, may.config, visit]);

  const setMaintenance = async (on: boolean) => {
    const text = await server.answer(`maintenance ${on ? 'enabled' : 'disabled'}`),
      state = readMaintenance(text);
    if (state !== on) throw new Error(text.trim() || 'The server did not say whether it worked.');
    setClosed(state);
  };
  return {
    ready,
    failed,
    may,
    ...config,
    maintenance,
    setMaintenance,
    stats,
    history,
    drive,
    info,
    recent,
    warnings: may.admin ? (info.warnings ?? first) : undefined,
    visit,
  };
}
