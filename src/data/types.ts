export type Os = 'windows' | 'linux' | 'mac' | 'android';
export type SessionKind = 'desktop' | 'terminal' | 'files' | 'registry';

export interface Device {
  id: string;
  name: string;
  group: string;
  os: Os;
  osName: string;
  desc: string;
  online: boolean;
  /** Minutes since the agent last connected. 0 while online. */
  seen: number;
  /** The same as a clock time in ms, where the server knows it. */
  seenAt?: number;
  /** Hours since boot. */
  uptime?: number;
  users: string[];
  ip: string;
  publicIp: string;
  mac: string;
  tags: string[];
  amt?: { version: string; state: 'Activated' | 'Not activated' };
  antivirus: 'ok' | 'out of date' | 'off' | 'n/a';
  firewall: 'ok' | 'off' | 'n/a';
  updates: 'ok' | 'pending' | 'n/a';
  rebootPending?: boolean;
  help?: string;
  battery?: number;
  /* A server only knows these once the agent has reported them. */
  model?: string;
  serial?: string;
  cpu?: string;
  cpuLoad?: number;
  ram?: number;
  ramUsed?: number;
  disks: {
    name: string;
    /** The name somebody gave the drive. */ label?: string;
    size: number;
    used: number;
    encrypted: boolean;
  }[];
  /** Other people connected to this device right now. */
  watchers: { user: string; kind: SessionKind }[];
  city?: string;
  at?: [lon: number, lat: number];
}

export interface Group {
  id: string;
  name: string;
  desc: string;
  type: 'Agent' | 'Intel AMT only' | 'Local devices';
  consent: string[];
  members: { user: string; rights: string }[];
}

export interface Person {
  id: string;
  name: string;
  email: string;
  role: 'Full administrator' | 'Manager' | 'User';
  groups: string[];
  online: boolean;
  seen: number;
  seenAt?: number;
  locked?: boolean;
}

export type EventKind = 'agent' | 'relay' | 'manual' | 'command' | 'upload' | 'change' | 'remove' | 'account';
export interface LogEvent {
  id: number;
  min: number;
  at?: number;
  kind: EventKind;
  user?: string;
  device?: string;
  text: string;
}

export interface Recording {
  id: string;
  device: string;
  user: string;
  kind: SessionKind;
  min: number;
  length: number;
  size: number;
}
