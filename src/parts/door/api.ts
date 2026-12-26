/* What the sign-in page needs to know. The live side reads it from MeshCentral's own sign-in page, the sample side makes it up. */
export type Step = 'signin' | 'create' | 'reset' | 'code' | 'resetcode' | 'newpass' | 'email' | 'push';
/** Ways to prove it is you, besides typing a code. */
export type Way = 'key' | 'email' | 'sms' | 'msg' | 'push' | 'duo';
export interface Rules {
  min?: number;
  max?: number;
  upper?: number;
  lower?: number;
  numeric?: number;
  nonalpha?: number;
  reset?: number;
  hint?: boolean;
}
export interface Sso {
  id: string;
  label: string;
  icon?: string;
}
export interface Word {
  text: string;
  tone: 'ok' | 'bad';
}

export interface Door {
  step: Step;
  /** What the server said about the last try. */
  word?: Word;
  title: string;
  subtitle: string;
  /** Written by the server's administrator as HTML. Only drawn through <Rich>. */
  welcome: string;
  footer: string;
  logo?: string;
  picture?: string;
  /** False when the server only allows single sign-on. */
  passwords: boolean;
  /** The person's own password hint, given after a wrong password. */
  hint: string;
  /** Step "email": the address the check was sent to. */
  email: string;
  mayCreate: boolean;
  mayReset: boolean;
  needsToken: boolean;
  emailIsName: boolean;
  captcha?: { picture: string; args: string };
  rules: Rules;
  ways: Way[];
  challenge?: unknown;
  autoKey: boolean;
  /** 0 when the server does not remember browsers. */
  rememberDays: number;
  sso: Sso[];
  /** Milliseconds until the server forgets a half finished sign-in. 0 for never. */
  timeout: number;
  /** Goes back to the server with the code. */
  state: string;
  /** Where to wait for the answer from the phone. */
  waitUrl?: string;
  terms?: string;
  certificate?: string;
}
/** "in" once the session exists. "closed" when the server shows no sign-in page at all. */
export type Result =
  { is: 'door'; door: Door } | { is: 'in' } | { is: 'closed'; title: string; text: string; admins?: boolean };
export interface NewAccount {
  username: string;
  email: string;
  password: string;
  hint: string;
  token: string;
  captcha: string;
  args: string;
}

export interface DoorApi {
  look(): Promise<Result>;
  /** During maintenance only administrators get in, through this. */
  lookAsAdmin(): Promise<Result>;
  signIn(name: string, password: string): Promise<Result>;
  code(door: Door, code: string, remember: boolean): Promise<Result>;
  /** Asks the server to send a code, or to start the phone or Duo check. */
  sendCode(door: Door, way: Exclude<Way, 'key' | 'duo'>): Promise<Result>;
  key(door: Door, remember: boolean): Promise<Result>;
  duo(door: Door, remember: boolean): Promise<Result>;
  sso(which: Sso): Promise<Result>;
  /** Waits for the phone. `on` reports the number to compare. `remember` is asked when the phone approves. */
  waitForPhone(
    door: Door,
    remember: () => boolean,
    on: (number: string) => void,
    stopped: AbortSignal,
  ): Promise<Result>;
  create(n: NewAccount): Promise<Result>;
  reset(email: string): Promise<Result>;
  newPassword(password: string, hint: string): Promise<Result>;
  checkEmail(email: string): Promise<Result>;
  /** The half finished sign-in took too long. */
  timeout(door: Door): Promise<Result>;
}
