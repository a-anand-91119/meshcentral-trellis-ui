import type { Msg } from '../../live/api.ts';
import type { PowerDay, RegValue } from '../../backend.ts';
import type { Device } from '../../data/types.ts';

/** 1 Intel AMT only, 2 agent, 3 local device without an agent, 4 a port of an IP-KVM or power switch. */
export type Kind = 1 | 2 | 3 | 4;
export type Tab = 'desktop' | 'terminal' | 'files' | 'registry' | 'software' | 'tools' | 'details' | 'console' | 'amt';

export interface Open {
  kind: string;
  label: string;
  /** Full user id, with the guest part if there is one. */ user: string;
  name: string;
  count: number;
  mayEnd: boolean;
}
export interface Spot {
  from: 'typed' | 'gps' | 'wifi' | 'address';
  label: string;
  lat: number;
  lon: number;
  /** ms */ at?: number;
}
export type Check = { label: string; text: string; tone: 'ok' | 'warn' | 'bad' };
/** What this account may do with a device, after its rights, the server's settings and what the agent can do. */
export interface May {
  edit: boolean;
  rename: boolean;
  consent: boolean;
  move: boolean;
  remove: boolean;
  uninstall: boolean;
  full: boolean;
  wake: boolean;
  reset: boolean;
  amtPower: boolean;
  amtRecover: boolean;
  phone: boolean;
  run: boolean;
  shellConsole: boolean;
  message: boolean;
  push: boolean;
  chat: boolean;
  openUrl: boolean;
  share: boolean;
  /** Notes can always be read. This is about changing them. */ notes: boolean;
  event: boolean;
  /** Desktop rights are limited to looking. */ onlyView: boolean;
  noDesktop: boolean;
  noTerminal: boolean;
  noFiles: boolean;
  /** May change things on the device: services, web addresses. */ control: boolean;
  console: boolean;
  core: boolean;
  coreFile: boolean;
  upload: boolean;
  uninstallApps: boolean;
  details: boolean;
  location: boolean;
  relay: boolean;
  router: boolean;
  meshCmd: boolean;
  mqtt: boolean;
  mqttLogin: boolean;
  pushConsole: boolean;
  kvm: boolean;
  portOn: boolean;
  portOff: boolean;
}
export interface Info {
  id: string;
  full: string;
  name: string;
  kind: Kind;
  windows: boolean;
  /** Shells the server accepts for this agent. Its list is shorter than that of the Windows agents. */ shells: Shell[];
  /** Batch upload reads the Windows folder for this agent. For the newest Windows agents the server reads the other one. */ winUpload: boolean;
  /** What the agent itself can do, without Intel AMT. */ can: { desktop: boolean; terminal: boolean; files: boolean };
  agent?: { id: number; type: string; core?: string; restricted: boolean; tag?: string };
  /** 1 agent, 2 Intel AMT through CIRA, 4 Intel AMT on the network, 8 through another agent, 16 MQTT. */
  conn: number;
  reach: { label: string; hint: string }[];
  power: string;
  group: string;
  rname?: string;
  host?: string;
  desc: string;
  icon: number;
  tags: string[];
  port?: { number?: string; type?: string };
  amt?: { name: string; text: string; tls: boolean; warn?: string; tag?: string };
  os?: string;
  checks: Check[];
  reboot?: string;
  users: { name: string; other?: string; locked: boolean }[];
  idle?: number;
  /** The device's own consent bits, and those its group or the server requires. */
  consent: number;
  consentAll: number;
  consentApplies: boolean;
  notify: string[];
  web: { http: number; https: number };
  relayFor: { id: string; name: string }[];
  lastSeen?: number;
  firstSeen?: number;
  battery?: { level: number; plugged: boolean };
  open: Open[];
  help: { app: string; text: string }[];
  messages: { text: string; tone: 'info' | 'warn' | 'bad' }[];
  spots: Spot[];
  may: May;
  tabs: Tab[];
}

export interface Patch {
  name?: string;
  host?: string;
  desc?: string;
  tags?: string;
  icon?: number;
  consent?: number;
  httpport?: number;
  httpsport?: number;
  userloc?: number[];
}
export type PowerOp =
  | 'wake'
  | 'sleep'
  | 'reset'
  | 'off'
  | 'amt-on'
  | 'amt-off'
  | 'amt-reset'
  | 'amt-on-bios'
  | 'amt-reset-bios'
  | 'amt-on-pxe'
  | 'amt-reset-pxe'
  | 'flash'
  | 'vibrate'
  | 'hibernate'
  | 'lock'
  | 'screen-off'
  | 'screen-on'
  | 'safe'
  | 'normal';

/** 1 command prompt, 2 PowerShell, 3 Unix shell, 4 agent console. */
export type Shell = 1 | 2 | 3 | 4;
export interface Job {
  shell: Shell;
  as: 0 | 1 | 2;
  text?: string;
  serverFile?: string;
  /** Position of a saved script. The server then decides about the shell and the account. */ saved?: number;
}
/** `heard` is what the shared agent console said for a while. Nobody can tell whether a command there has ended. `ran` are the commands the server took from its own files. */
export interface Result {
  state: 'running' | 'done' | 'heard' | 'failed';
  text: string;
  ran?: string;
}
export interface Miss {
  id: string;
  name: string;
  why: string;
}
/** `asked`: the server took the request and says nothing more. `passed`: it reached the agent. `done`: somebody confirmed the result. */
export type How = 'asked' | 'passed' | 'done';
export interface Outcome {
  how: How;
  ok: string[];
  bad: Miss[];
  note?: string;
}
/** `unclear` when nobody can say how a removal ended. */
export interface Removal {
  state: 'done' | 'failed' | 'unclear';
  text: string;
}
export interface Notice {
  kind: 'toast' | 'box' | 'alert' | 'push';
  title: string;
  text: string;
  /** 0 stays until dismissed. */ minutes: number;
}
export type AgentAction = 'default' | 'clear' | 'recovery' | 'tiny' | 'update' | 'restart' | 'soft' | 'hard';
export interface UploadOptions {
  windows: string;
  unix: string;
  make: boolean;
  overwrite: boolean;
}

export const SHARE = { terminal: 1, desktop: 2, files: 4, http: 8, https: 16 } as const;
export interface NewShare {
  guest: string;
  what: number;
  viewOnly: boolean;
  consent: number;
  port?: number;
  /** Minutes from now, 0 for no end. With `start` and `repeat`, how long each time lasts. */
  minutes?: number;
  /** ms */ start?: number;
  end?: number;
  repeat?: 1 | 2;
}
export interface Share {
  id: string;
  guest: string;
  what: number;
  port?: number;
  viewOnly: boolean;
  consent: number;
  start?: number;
  end?: number;
  minutes?: number;
  repeat?: 1 | 2;
  url?: string;
  /** Made on the device itself, by its user. */ own: boolean;
}

export interface Place {
  /** Address of the web relay is known, so web pages on the device can be opened. */
  webRelay: boolean;
  shares: boolean;
  /** Longest guest session in minutes. */ shareMax?: number;
  geo: boolean;
  tools: boolean;
  serverFiles: boolean;
  mail: boolean;
  mqtt: boolean;
  scripts: { index: number; name: string; shell: Shell }[];
  chats: { index: number; name: string }[];
  title: string;
  /** Notes are written in Markdown on this server. */ markdown: boolean;
  /** The server shows the power history. */ powerLine: boolean;
}
export interface RouterLink {
  label: string;
  protocol: number;
  port: number;
  host?: string;
  localPort?: number;
}
export interface Program {
  name: string;
  version?: string;
  publisher?: string;
  date?: string;
  location?: string;
  arch?: string;
  scope?: string;
  store: boolean;
  remove?: string;
}
export type Row = { label: string; value: string; /** Shown only when asked for. */ secret?: string; href?: string };
export interface Block {
  title: string;
  parts: { name?: string; rows: Row[] }[];
}
export interface Report {
  blocks: Block[];
  /** ms */ at?: number;
  raw: Msg;
  /** Parts that could not be read, with the reason. */ gaps: string[];
}
export interface Load {
  cpu?: number;
  memory?: number;
  heat: { name: string; degrees: number }[];
}
export type Line = { from: 'me' | 'agent' | 'mqtt' | 'push' | 'note'; text: string };
export type Through = 'agent' | 'mqtt' | 'push';
export interface Talk {
  greeting: string;
  send(command: string, through: Through): void;
  stop(): void;
}
export interface MqttLogin {
  user: string;
  pass: string;
  [k: string]: unknown;
}
export interface ProcessFacts {
  rows: [string, string][];
}
export interface ServiceFacts {
  name: string;
  state: string;
  running: boolean;
  rows: [string, string][];
}

export type RegType = 'REG_SZ' | 'REG_EXPAND_SZ' | 'REG_MULTI_SZ' | 'REG_DWORD' | 'REG_QWORD' | 'REG_BINARY';
export type RegItem = { kind: 'key' | 'value'; path: string[]; name: string };
/** `raw` is the name the device uses, empty for the default value. */
export interface RegEntry extends RegValue {
  raw: string;
}
/** Paths start with the hive's full name. */
export interface RegistryEditor {
  list(path: string[]): Promise<{ keys: string[]; values: RegEntry[] }>;
  /** The value as it really is, for changing it. The list can lose letters in values with several lines. */
  exact(path: string[], v: RegEntry): Promise<RegEntry>;
  makeKey(path: string[], name: string): Promise<unknown>;
  setValue(path: string[], name: string, type: string, data: string): Promise<unknown>;
  rename(item: RegItem, name: string): Promise<unknown>;
  remove(items: RegItem[]): Promise<unknown>;
  export(path: string[]): Promise<string>;
}

/* What the agent can do on request, but no interface shows: it only answers in its console. */
export interface Update {
  title: string;
  kb: string[];
  severity?: string;
}
export type UpdateList = 'pending' | 'installed' | 'history';
export interface Printer {
  name: string;
  port: string;
  address?: string;
  /** Empty for a printer that only one person has: Windows says nothing about those. */ status: string;
  errors: string[];
  jobs: number;
  person?: string;
}
export interface Card {
  name: string;
  about?: string;
  mac?: string;
  up?: boolean;
  wireless: boolean;
  /** Bits per second. */ speed?: number;
  addresses: string[];
  gateway?: string;
}
export interface Network {
  cards: Card[];
  dns: string[];
}
export interface Spotted {
  name: string;
  id: string;
  signal?: number;
}
/** `network` is safe mode with a network, the only one the agent runs in. */
export type Boot = 'normal' | 'safe' | 'network';
export interface WindowsSettings {
  rdp?: number;
  /** Where Windows asks for administrator rights: on the normal desktop or on one that cannot always be seen remotely. */ uac?:
    'desktop' | 'secure';
  boot?: { now: Boot; next: Boot };
  /** Whether programs of the signed-in person draw with the graphics card. */ drawing?: 'on' | 'off' | 'default';
  /** What could not be read, with the reason. */ gaps: string[];
}
export type WindowsChange = { rdp: number } | { uac: 'desktop' | 'secure' } | { drawing: 'on' | 'off' | 'default' };
export interface AgentEntry {
  /** ms */ at?: number;
  text: string;
  place?: string;
}
export interface Seat {
  id: number;
  /** Empty when the device does not say who it is. */ user: string;
  state: string;
  station: string;
}
export interface Toolbox {
  updates(id: string, which: UpdateList): Promise<Update[]>;
  printers(id: string): Promise<Printer[]>;
  network(id: string): Promise<Network>;
  /** Takes about ten seconds: the agent does not say when it has heard everything. */
  wifi(id: string): Promise<Spotted[]>;
  /** The domain controllers Windows knows, as rows. Empty when it knows none. */
  controllers(id: string): Promise<[string, string][][]>;
  /** Sends a wake packet from this device. Resolves to the number of network cards it went out on. */
  wakeFrom(id: string, mac: string): Promise<number>;
  windows(id: string): Promise<WindowsSettings>;
  setWindows(id: string, change: WindowsChange): Promise<unknown>;
  agentLog(id: string): Promise<AgentEntry[]>;
  /** The screens of a Windows device that can be shown now, one of them may be waiting for a sign-in. Undefined when the device does not say. */
  screens(id: string): Promise<Seat[] | undefined>;
  /** People with a session on Windows, also those who only locked it or left. */
  seats(id: string): Promise<Seat[]>;
  signOut(id: string, seat: Seat): Promise<unknown>;
  openFile(ids: string[], path: string): Promise<Outcome>;
}

export interface DeviceApi extends Toolbox {
  info(id: string): Info | undefined;
  place(): Place;
  /** Reads what the server only says inside its own page. */
  prepare(): Promise<void>;
  /** Reads a device again that the server sends no news about, because it is not on the current page of the list. */
  refresh(id: string): Promise<unknown>;
  change(id: string, patch: Patch): Promise<unknown>;
  tag(ids: string[], action: 'add' | 'set' | 'remove', tags: string[]): Promise<Outcome>;
  move(ids: string[], group: string): Promise<Outcome>;
  /** True when this account may put devices into the group. */
  takes(group: string): boolean;
  remove(ids: string[]): Promise<Outcome>;
  notes(id: string): Promise<string>;
  saveNotes(id: string, text: string): Promise<unknown>;
  addEvent(ids: string[], text: string): Promise<Outcome>;
  week(d: Device): Promise<PowerDay[]>;

  power(ids: string[], op: PowerOp, ms?: number): Promise<Outcome>;
  /** Calls back per device as answers arrive. The returned function stops listening, it does not stop the commands. */
  run(ids: string[], job: Job, on: (id: string, r: Result) => void): () => void;
  notify(ids: string[], n: Notice): Promise<Outcome>;
  openUrl(ids: string[], url: string): Promise<Outcome>;
  /** `ok` are the devices whose agent went away after the request. The server never says more. */
  uninstallAgent(ids: string[]): Promise<Outcome>;
  agent(ids: string[], action: AgentAction): Promise<Outcome>;
  coreFile(ids: string[], from: File): Promise<Outcome>;
  /** Reads a file of the server, by the path the server file picker gives. */
  serverFile(path: string): Promise<File>;
  upload(ids: string[], files: File[], o: UploadOptions): Promise<Outcome>;
  mqtt(ids: string[], topic: string, text: string): Promise<Outcome>;
  mqttLogin(id: string): Promise<MqttLogin>;
  /** Opens another chat program for this device. Returns the address for this side. */
  chat(id: string, index: number): string;

  end(id: string, s: Open): Promise<unknown>;
  dismissHelp(id: string, app: string): Promise<unknown>;

  shares(id: string): Promise<Share[]>;
  share(id: string, s: NewShare): Promise<string>;
  unshare(id: string, share: string): Promise<unknown>;
  watchShares(id: string, on: () => void): () => void;
  qr(text: string): Promise<boolean[][]>;

  webPage(id: string, o: { https: boolean; port: number; host?: string }): Promise<string>;
  routerLinks(id: string): RouterLink[];
  router(id: string, l: RouterLink): Promise<string>;
  /** Addresses of the programs and files this server hands out. Undefined in the sample. */
  tool(
    name: 'router-windows' | 'router-mac' | 'powerlog' | 'action' | `meshcmd-${number}`,
    id?: string,
  ): string | undefined;
  /** The page that controls a port of an IP-KVM. */
  kvmPage(id: string): string | undefined;

  /** Notes as clean HTML. */
  formatted(text: string): Promise<string>;
  report(id: string): Promise<Report>;
  /** Asks the agent to look again. */
  refreshReport(id: string): Promise<unknown>;
  load(id: string, on: (l: Load) => void): () => void;
  programs(id: string, store: boolean): Promise<Program[]>;
  /** One at a time per device: the agent's answers do not say which program they are about. */
  uninstallApp(id: string, p: Program): Promise<Removal>;
  talk(id: string, on: (l: Line) => void): Talk;
  /** Null while the session is still being opened. */
  registry(id: string): RegistryEditor | null;
  process(id: string, pid: number): Promise<ProcessFacts>;
  service(id: string, name: string): Promise<ServiceFacts>;
  /** Resolves to the service as it is afterwards. */
  serviceDo(id: string, name: string, action: 'Start' | 'Stop' | 'Restart'): Promise<ServiceFacts>;
}
