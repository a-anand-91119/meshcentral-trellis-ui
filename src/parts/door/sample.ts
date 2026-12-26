import type { Door, DoorApi, Result, Sso } from './api.ts';

/* A made-up server for the sample version. Nothing typed here is sent anywhere. Any password works, and any code of six digits. */
const wait = (ms = 450) => new Promise(r => setTimeout(r, ms));
const start: Door = {
  step: 'signin',
  title: '',
  subtitle: '',
  welcome: 'Remote support for the offices in London and Leeds.',
  footer: 'Questions? Ask the <a href="mailto:it@example.com">IT desk</a>.',
  passwords: true,
  hint: '',
  email: '',
  mayCreate: true,
  mayReset: true,
  needsToken: false,
  emailIsName: false,
  rules: { min: 8, numeric: 1, hint: true },
  ways: [],
  autoKey: false,
  rememberDays: 30,
  sso: [
    { id: 'azure', label: 'Continue with Microsoft' },
    { id: 'google', label: 'Continue with Google' },
    { id: 'oidc', label: 'Single sign-on' },
  ],
  timeout: 0,
  state: '',
  terms: undefined,
};
const at = async (more: Partial<Door>): Promise<Result> => {
  await wait();
  return { is: 'door', door: { ...start, ...more } };
};
const code: Partial<Door> = { step: 'code', ways: ['key', 'email', 'sms', 'push'] };
const enter = async (): Promise<Result> => {
  await wait();
  return { is: 'in' };
};

export const sample: DoorApi = {
  look: () => at({}),
  lookAsAdmin: () => at({}),
  signIn: (_, password) =>
    password === 'wrong'
      ? at({ word: { text: 'The username or password is not right.', tone: 'bad' }, hint: 'The street you grew up in' })
      : at(code),
  code: (door, c) =>
    /^\d{6}(\d{2})?$/.test(c)
      ? door.step === 'resetcode'
        ? at({ step: 'newpass' })
        : enter()
      : at({ ...code, step: door.step, word: { text: 'That code is not right. Try again.', tone: 'bad' } }),
  sendCode: (_, way) =>
    way === 'push'
      ? at({ ...code, step: 'push', waitUrl: 'sample' })
      : at({ ...code, word: { text: way === 'email' ? 'Email sent.' : 'Text message sent.', tone: 'ok' } }),
  key: enter,
  duo: enter,
  sso: (_: Sso) => enter(),
  async waitForPhone(_door, _remember, on, stopped) {
    await wait(700);
    on('428190');
    await wait(4000);
    return stopped.aborted ? new Promise(() => undefined) : { is: 'in' };
  },
  create: enter,
  reset: () => at({ word: { text: 'If the address belongs to an account, a reset link is on its way.', tone: 'ok' } }),
  newPassword: enter,
  checkEmail: email => at({ step: 'email', email, word: { text: 'Email sent.', tone: 'ok' } }),
  timeout: () => at({}),
};
