import { base, wsBase } from '../../live/api.ts';
import { fetchPage, pageVars, takeAhead, takeAsked, withKey, type FetchedPage } from '../../live/door.ts';
import type { Door, DoorApi, Result, Sso, Step, Way, Word } from './api.ts';
import { canUseKeys, askKey } from './passkey.ts';
import { readRules } from './rules.ts';

/* The sign-in page of the server is a set of forms. This posts the same forms and reads the page that comes back. */
const steps: Record<string, Step> = {
  2: 'create',
  3: 'reset',
  4: 'code',
  5: 'resetcode',
  6: 'newpass',
  7: 'email',
  8: 'push',
};
const good = [
  '',
  'If the address belongs to an account, a reset link is on its way.',
  'Email sent.',
  'Check your mailbox and open the link to confirm your address.',
  'Text message sent.',
  'Sending a request to your phone.',
  'Message sent.',
];
const bad = [
  'The account could not be created.',
  'This server has no room for more accounts.',
  'An account with this email address exists already.',
  'That creation password is not right.',
  'That username is taken.',
  'The server did not accept this password. Choose a different one.',
  'That email address is not valid.',
  'No such account.',
  'That code is not right. Try again.',
  'The email could not be sent.',
  'This account is locked.',
  'Access denied.',
  'The username or password is not right.',
  /* the page says it */ '',
  'Too many tries from this address. Wait a while, then try again.',
  'The server is under maintenance.',
  'The request could not be sent to your phone.',
  'The security check failed. Try again.',
];
const names: Record<string, string> = {
  google: 'Google',
  azure: 'Microsoft',
  github: 'GitHub',
  twitter: 'X',
  oidc: 'single sign-on',
  'oidc-azure': 'Microsoft',
  'oidc-google': 'Google',
  jumpcloud: 'JumpCloud',
  intel: 'Intel',
  saml: 'single sign-on',
};

function word(p: FetchedPage): Word | undefined {
  let told: string[] = [];
  try {
    told = (JSON.parse(p.vars.flashErrors || '[]') as unknown[]).filter((x): x is string => typeof x === 'string');
  } catch {
    /* none */
  }
  if (told.length) return { text: told.join('\n'), tone: 'bad' };
  const id = Number(p.vars.messageid);
  if (!id) return undefined;
  const text = id < 100 ? good[id] : bad[id - 100];
  return text ? { text, tone: id < 100 ? 'ok' : 'bad' } : undefined;
}
/** "?passlogin=1" shows the password fields where the server hides them, and 0 hides them. */
const shown = new URLSearchParams(location.search).get('passlogin');
export function read(p: FetchedPage): Result {
  const v = p.vars;
  if (!('loginMode' in v)) {
    if ('webState' in v || 'authCookie' in v) return { is: 'in' };
    if (v.titleid === '3')
      return { is: 'closed', title: 'The server is under maintenance', text: 'Try again later.', admins: true };
    if (p.status === 404)
      return {
        is: 'closed',
        title: 'This address does not work',
        text: 'The server did not answer here. Some servers only open with the full address, including the key at the end. Ask your administrator for it.',
      };
    if (p.status === 401 || p.status === 403)
      return { is: 'closed', title: 'Access denied', text: 'The server does not allow sign-in from here.' };
    return {
      is: 'closed',
      title: 'The sign-in page could not be opened',
      text: p.ok
        ? 'The server answered with a page this interface does not know.'
        : `The server answered with error ${p.status}.`,
    };
  }
  const doc = new DOMParser().parseFromString(p.html, 'text/html'),
    yes = (n: string) => v[n] === 'true',
    step = steps[v.loginMode] ?? 'signin',
    src = (img: Element | null) => {
      const s = img?.getAttribute('src');
      return s && !/^\w+:/.test(s) ? withKey(s) : undefined;
    };
  let challenge: { type?: string } | undefined;
  try {
    challenge = v.hardwareKeyChallenge ? JSON.parse(v.hardwareKeyChallenge) : undefined;
  } catch {
    /* no key */
  }
  const code = step === 'code' || step === 'resetcode',
    ways: Way[] = code
      ? [
          ...(challenge?.type === 'webAuthn' && canUseKeys() ? ['key' as const] : []),
          ...(yes('otpemail') && step === 'code' ? ['email' as const] : []),
          ...(yes('otpsms') ? ['sms' as const] : []),
          ...(yes('otpmsg') ? ['msg' as const] : []),
          ...(yes('otppush') && step === 'code' ? ['push' as const] : []),
          ...(yes('otpduo') && step === 'code' ? ['duo' as const] : []),
        ]
      : [];
  const captcha = v.newAccountCaptcha,
    title = p.title.replace(/ - [^-]*$/, '').trim(),
    foot =
      [...doc.querySelectorAll('#flink')].find(x => !x.querySelector('a[href="terms"]')) ??
      doc.querySelector('#footer .footer1');
  return {
    is: 'door',
    door: {
      step,
      word: word(p),
      title: title === 'MeshCentral' ? '' : title,
      subtitle: doc.querySelector('sup')?.textContent?.trim() ?? '',
      welcome: v.welcomeText ?? '',
      footer: (foot?.innerHTML ?? '').replace(/&nbsp;/g, ' ').trim(),
      logo: /decodeURIComponent\('true'\) == 'true'\) \{ Q\('loginPicture'\)/.test(p.html)
        ? withKey('loginlogo.png')
        : undefined,
      picture: yes('welcomePictureFullScreen') ? withKey('welcome.jpg') : undefined,
      passwords: shown === '1' || (shown !== '0' && v.passlogin !== 'false'),
      hint:
        step === 'signin' && v.passhint !== 'null'
          ? (new DOMParser().parseFromString(v.passhint ?? '', 'text/html').body.textContent ?? '')
          : '',
      email:
        step === 'email' ? (new DOMParser().parseFromString(v.passhint ?? '', 'text/html').body.textContent ?? '') : '',
      mayCreate: yes('newAccount') || v.newAccount === '1',
      mayReset: yes('emailCheck'),
      needsToken: Number(v.newAccountPass) === 1,
      emailIsName: (Number(v.features) & 0x200000) !== 0,
      captcha:
        captcha && captcha !== 'null'
          ? {
              args: captcha,
              picture:
                src(doc.querySelector('img[src*="aptcha.ashx"]')) ??
                withKey(`newAccountCaptcha.ashx?x=${encodeURIComponent(captcha)}`),
            }
          : undefined,
      rules: readRules(v.passRequirements),
      ways,
      challenge,
      autoKey: yes('autofido'),
      rememberDays: Number(v.twoFactorCookieDays) || 0,
      sso: (v.authStrategies ?? '')
        .split(',')
        .filter(s => Object.hasOwn(names, s))
        .map((id): Sso => ({
          id,
          label: id.startsWith('oidc') && v.oidcButtonText ? v.oidcButtonText : `Continue with ${names[id]}`,
          icon: id.startsWith('oidc')
            ? src(doc.querySelector(`#auth-${id} img`))
            : withKey(`images/login/${id === 'saml' ? 'generic' : id}64.png`),
        })),
      timeout: Number(v.tokenTimeout) || 0,
      state: doc.querySelector<HTMLInputElement>('input[name=hwstate]')?.getAttribute('value') ?? '',
      waitUrl: step === 'push' ? v.passhint : undefined,
      terms: withKey('terms'),
      certificate: doc.querySelector('a[href*="MeshServerRootCert"]') ? withKey('MeshServerRootCert.cer') : undefined,
    },
  };
}

const readable = (p: Promise<FetchedPage>) =>
  p.then(read, () => {
    throw new Error('The server could not be reached.');
  });
const page = (path: string, init?: RequestInit) => readable(fetchPage(path, init));
const post = (fields: Record<string, string>) =>
  page('login', {
    method: 'POST',
    body: new URLSearchParams({ ...fields, urlargs: new URL(withKey('login')).search }),
  });
/** The server looks for the half finished sign-in only when the form has a "token" field, even an empty one. */
const kept = (door: Door, remember: boolean): Record<string, string> => ({
  token: '',
  hwstate: door.state,
  ...(remember ? { remembertoken: 'on' } : {}),
});
const action = (door: Door) => (door.step === 'resetcode' ? 'resetaccount' : 'tokenlogin');

/** Follows a sign-in at another site in its own window, because the server sends people back to its own page afterwards. */
function outside(win: Window): Promise<Result> {
  return new Promise((done, fail) => {
    const t = setInterval(() => {
      if (win.closed) {
        clearInterval(t);
        live.look().then(done, fail);
        return;
      }
      try {
        if (
          win.location.origin !== new URL(base).origin ||
          /\/(auth-|login$|add-duo)/.test(win.location.pathname) ||
          win.document.readyState === 'loading'
        )
          return;
      } catch {
        return; /* still at the other site */
      }
      clearInterval(t);
      const html = win.document.documentElement.outerHTML,
        url = win.location.href;
      win.close();
      const r = read({
        ok: true,
        status: 200,
        url,
        html,
        vars: pageVars(html),
        title: new DOMParser().parseFromString(html, 'text/html').title,
      });
      // With "rootRedirect" the first page of the server is another one, which says nothing about the sign-in.
      if (r.is === 'closed') live.look().then(done, fail);
      else done(r);
    }, 400);
  });
}
const small = (url: string, name: string) =>
  window.open(
    url,
    name,
    `popup,width=520,height=720,left=${Math.max(0, screenX + (outerWidth - 520) / 2)},top=${Math.max(0, screenY + (outerHeight - 720) / 2)}`,
  );

export const live: DoorApi = {
  async look() {
    const args = takeAsked() ?? new URLSearchParams(),
      screen = new URLSearchParams(location.search).get('loginscreen');
    if (screen) args.set('loginscreen', screen);
    const ahead = takeAhead();
    return args.size ? page(`login?${args}`) : ahead ? readable(ahead) : page('login');
  },
  lookAsAdmin: () => page('login?loginscreen=1'),
  signIn: (username, password) => post({ action: 'login', username, password }),
  code: (door, token, remember) => post({ action: action(door), ...kept(door, remember), token }),
  sendCode: (door, way) => post({ action: action(door), hwtoken: `**${way}**`, ...kept(door, false) }),
  async key(door, remember) {
    return post({ action: action(door), hwtoken: await askKey(door.challenge), ...kept(door, remember) });
  },
  duo(door, remember) {
    const win = small('', 'mesh-duo'),
      f = document.createElement('form');
    f.method = 'post';
    f.action = withKey('login');
    if (win) f.target = 'mesh-duo';
    for (const [k, x] of Object.entries({
      action: 'tokenlogin',
      hwtoken: '**duo**',
      ...kept(door, remember),
      urlargs: '',
    })) {
      const i = document.createElement('input');
      i.type = 'hidden';
      i.name = k;
      i.value = x;
      f.append(i);
    }
    document.body.append(f);
    f.submit();
    f.remove();
    return win ? outside(win) : new Promise(() => undefined);
  },
  sso(which) {
    const url = withKey(`auth-${which.id.startsWith('oidc') ? 'oidc' : which.id}`),
      win = small(url, 'mesh-sso');
    if (!win) {
      location.href = url;
      return new Promise(() => undefined);
    }
    return outside(win);
  },
  waitForPhone(door, remember, on, stopped) {
    return new Promise((done, fail) => {
      const search = door.waitUrl ? new URL(door.waitUrl).search : '',
        ws = new WebSocket(`${wsBase}2fahold.ashx${search}`);
      let over = false;
      const end = (f: () => void) => {
        if (over) return;
        over = true;
        ws.onclose = null;
        ws.close();
        f();
      };
      stopped.addEventListener('abort', () => end(() => undefined));
      ws.onmessage = e => {
        const m = JSON.parse(String(e.data));
        if (m.sent === true) on(String(m.code));
        else if (m.sent === false) end(() => fail(new Error('The request could not be sent to your phone.')));
        else if (m.approved === true)
          end(() =>
            post({ action: 'pushlogin', hwstate: m.token, ...(remember() ? { remembertoken: 'on' } : {}) }).then(
              done,
              fail,
            ),
          );
        else if (m.approved === false) end(() => fail(new Error('The sign-in was refused on your phone.')));
      };
      ws.onclose = () => end(() => fail(new Error('No answer from your phone.')));
    });
  },
  // The server's own form calls the creation password "anewaccountpass", but the server reads "newaccountspass".
  create: n =>
    post({
      action: 'createaccount',
      username: n.username,
      email: n.email,
      password1: n.password,
      password2: n.password,
      apasswordhint: n.hint,
      anewaccountpass: n.token,
      newaccountspass: n.token,
      anewaccountcaptcha: n.captcha,
      captchaargs: n.args,
    }),
  reset: email => post({ action: 'resetaccount', email }),
  newPassword: (password, hint) =>
    post({
      action: 'resetpassword',
      rpassword1: password,
      rpassword2: password,
      rpasswordhint: hint,
      apasswordhint: hint,
    }),
  checkEmail: email => post({ action: 'checkemail', email }),
  timeout: door => post({ action: action(door), hwtoken: '**timeout**', ...kept(door, false) }),
};
