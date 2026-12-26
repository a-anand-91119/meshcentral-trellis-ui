import type { Rules } from '../door/api.ts';
import type { StepId } from './steps.ts';

/** The signed-in person's own account and what the server lets them change. */
export interface Account {
  id: string;
  name: string;
  shown: string;
  email: string;
  verified: boolean;
  phone?: string;
  handle?: string;
  /** Address of the picture, when there is one. */
  picture?: string;
  admin: boolean;
  /** Why nothing here can be changed, in words. */
  locked?: string;
  /** Why password, email and deletion are not here. */
  elsewhere?: string;
  /** Seconds since 1970, or -1 when the password must be changed at the next sign-in. */
  passwordSince?: number;
  passwordEnds?: number;
  hints: boolean;
  emailIsName: boolean;
  /** The server sends a link to check email addresses. */
  checksEmail: boolean;
  /** Second steps that are on. */
  on: StepId[];
  /** The ones among `on` that count when signing in. The server skips an email address that is not confirmed, and approving on a phone alone. */
  works: StepId[];
  /** Only one step, and it is not a second security key: losing it locks this person out. */
  single: boolean;
  /** False when the server signs everyone in by itself. */
  canSignOut: boolean;
  /** Second steps this server offers. */
  offered: StepId[];
  /** Second steps exist here, the server requires one, or an administrator froze them. */
  steps: { here: boolean; required: boolean; frozen: boolean; warnSingle: boolean };
  keys: { count: number; max?: number; passkeys: boolean; yubikeys: boolean };
  /** The server only tells whether some are left. */
  codes: { offered: boolean; left: boolean };
  /** Text messages and other messages may be used without being a second step. */
  sms: boolean;
  messaging?: { service: number; label: string; placeholder: string; help?: { label: string; url: string }[] }[];
  tokens: boolean;
  languages: string[];
  language?: string;
  push: { server: boolean; count: number };
}
export interface Key {
  i: number;
  name: string;
  otp: boolean;
}
export interface Code {
  text: string;
  left: boolean;
}
export interface Token {
  name: string;
  user: string;
  created: number;
  expires: number;
}
export interface NewToken extends Token {
  password: string;
}
export interface SignInRecord {
  at: number;
  ok: boolean;
  what: string;
  address: string;
  browser: string;
  system: string;
}
export interface OwnGroup {
  id: string;
  name: string;
  desc: string;
  rights: 'Full administrator' | 'Partial rights' | 'No rights';
  devices: number;
}
/** The number is MeshCentral's own group type. 100 is added when an agent passes the traffic on. */
export interface NewGroup {
  name: string;
  desc: string;
  type: number;
  relay?: string;
  kvm?: { model: number; host: string; user: string; password: string };
}

export interface AccountApi {
  use(): Account;
  useGroups(): OwnGroup[];
  rules(): Promise<Rules>;
  setEmail(email: string): Promise<void>;
  /** Sends the check again. */
  checkEmail(): Promise<void>;
  setPicture(data: string | null): Promise<void>;
  setPassword(old: string, fresh: string, hint: string): Promise<void>;
  /** Sends a code and gives back what `confirm…` needs. */
  sendPhoneCode(phone: string): Promise<string>;
  confirmPhone(code: string, cookie: string): Promise<void>;
  removePhone(): Promise<void>;
  sendHandleCode(service: number, handle: string): Promise<string>;
  confirmHandle(code: string, cookie: string): Promise<void>;
  removeHandle(): Promise<void>;
  setEmailStep(on: boolean): Promise<void>;
  appSecret(): Promise<{ secret: string; url: string }>;
  addApp(secret: string, code: string): Promise<void>;
  removeApp(): Promise<void>;
  addDuo(): Promise<void>;
  removeDuo(): Promise<void>;
  pushDevices(): { id: string; name: string }[];
  addPush(device: string): Promise<void>;
  removePush(): Promise<void>;
  keys(): Promise<Key[]>;
  addKey(name: string): Promise<void>;
  addYubiKey(name: string, otp: string): Promise<void>;
  removeKey(k: Key): Promise<void>;
  codes(what: 'show' | 'new' | 'clear'): Promise<Code[]>;
  /** Notes only this person can read. */
  notes(): Promise<string>;
  /** `was` is what they said when they were read. */
  saveNotes(text: string, was: string): Promise<void>;
  tokens(): Promise<Token[]>;
  addToken(name: string, minutes: number): Promise<NewToken>;
  removeToken(t: Token): Promise<void>;
  /** Calls back when the list changed in another window. */
  watchTokens(f: () => void): () => void;
  signIns(): Promise<SignInRecord[]>;
  setLanguage(code: string | null): Promise<void>;
  /** Lets the server reach this browser while no window is open. */
  subscribe(): Promise<void>;
  /** Whether this browser gets them while no window is open. */
  subscribed(): Promise<boolean>;
  /** Stops the messages to this browser. They stay off until they are turned on again. */
  unsubscribe(): Promise<void>;
  remove(password: string): Promise<void>;
  /** Why this account cannot make device groups, or nothing. */
  noGroups(): string | undefined;
  groupTypes(): { type: number; label: string; hint: string }[];
  relays(): { id: string; name: string }[];
  addGroup(g: NewGroup): Promise<void>;
}
