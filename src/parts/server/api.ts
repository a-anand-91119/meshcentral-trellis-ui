import type { Msg } from '../../live/api.ts';

/** What this account may do here: its own permissions together with what the server has switched on. */
export interface May {
  /** The Server pages themselves. */
  page: boolean;
  backup: boolean;
  restore: boolean;
  versions: boolean;
  /** False when the server cannot write to its own folder, so it cannot update itself. */
  selfUpdate: boolean;
  /** The error log and the devices the server turned away. */
  logs: boolean;
  config: boolean;
  console: boolean;
  trace: boolean;
  plugins: boolean;
  /** Setting up copies to Google Drive. */
  drive: boolean;
  /** Updating agents and everything else that needs a full administrator. */
  admin: boolean;
  /** Signed in with a login token. The server then ignores its console, updates and Google Drive without a word. */
  token: boolean;
  /** "myServer" is set to true as a whole. The server then offers backup, restore and the configuration, but refuses them. */
  refuses: boolean;
}

/** A backup as it arrived. None of this says that the backup is good. */
export interface Received {
  file: Blob;
  name: string;
  /** When the server finished the file, by its own clock. */
  made?: number;
  /** True when that was before it was asked for a backup. */
  old: boolean;
}

/** A device that is not connected, in a group where the server removes such devices after `limit` days. */
export interface Idle {
  /** As the pages use it. */ id: string;
  name: string;
  group: string;
  days: number;
  limit: number;
}

/** How much of what is switched on is really used. Undefined when this account cannot see it. */
export interface Uses {
  groups: number;
  people?: number;
  /** Groups, people and groups of people with recording switched on for them. */
  recorded: number;
  recordedPeople?: number;
  recordedTeams?: number;
  invited: number;
  removing: number;
  kvm: number;
  amt: number;
  placed: number;
  phones?: number;
  messaging?: number;
  twoStep?: number;
  browsers?: number;
}

/** Things that are switched for each device group. */
export type GroupUse = 'recording' | 'invites' | 'removal';

export interface How {
  /** How long to wait for the answer. */
  ms?: number;
  /** Tells the answer to this request from others of its kind. */
  match?: (answer: Msg) => boolean;
  /** Set when the server answers with an event to everybody instead of a reply. */
  event?: boolean;
}

export interface ServerApi {
  /** Sends a request and waits for the answer with the action `reply`. Requests of one kind wait for each other. Fails with the server's own reason. */
  call(message: Msg, reply?: string, how?: How): Promise<Msg>;
  send(message: Msg): void;
  /** Everything the server sends. Also hands over what it only says when a connection opens. */
  listen(handler: (message: Msg) => void): () => void;

  /** Reads which sections the server offers. Call it again after a restart. */
  open(): Promise<void>;
  may(): May;
  /** What the server complained about when the connection opened. Undefined when that is not known. */
  warnings(): Msg[] | undefined;

  /** Runs a command of the server console and hands over each thing it prints. Returns a function that stops listening. */
  command(value: string, print: (text: string) => void): () => void;
  /** The same for a command that prints once. */
  answer(value: string, ms?: number): Promise<string>;
  /** Sends what somebody typed on the console page. What comes back goes to `printed`. */
  type(value: string): void;
  /** Hears what typed commands print, and what the server prints without saying for which command. */
  printed(print: (text: string) => void): () => void;

  /** What the server says about itself: its name, ports and certificate. */
  about(): Msg;
  /** Undefined when the server did not say what it traces. */
  traceSources(): string[] | undefined;
  /** Makes a backup and hands over the file. */
  backup(password: string, useServerPassword: boolean): Promise<Received>;
  /** Resolves when the server accepted the file. It restarts right after. */
  restore(file: File, password: string, useServerPassword: boolean): Promise<void>;
  /** Backup and restore share one password on the server, so only one of them runs at a time in this browser. */
  alone<T>(work: () => Promise<T>): Promise<T>;
  /** The settings page a plugin brings along. */
  pluginPage(shortName: string): string | undefined;
  /** The devices this page knows. `rights` is true when this account may send them something. `more` is set when the server shows devices in pages, so there are others. */
  devices(): { list: { id: string; online: boolean; rights: boolean }[]; more: boolean };
  /** The signed-in account by its full id, "user/domain/name". */
  me(): string;
  uses(): Uses;
  /** The device groups that have it on, by the id the pages use. For the removal of devices the number is the days. */
  usedBy(what: GroupUse): Record<string, number>;
  /** Whether the server removes devices by itself after some days without a connection, at least in one group. */
  removes(): boolean;
  /** The devices that are waiting for that. `more` as above. */
  idle(): Promise<{ list: Idle[]; more: boolean }>;
}
