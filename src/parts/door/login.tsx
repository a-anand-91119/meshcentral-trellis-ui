import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, KeyRound, LogIn, Mail, MessageCircle, MessageSquare, Shield, type LucideIcon } from 'lucide-react';
import { boot } from '../../live/backend.ts';
import { plural } from '../../format.ts';
import { LIVE } from '../../mode.ts';
import { get, go, set, useStore } from '../../store.ts';
import { Button, Field, Toggle } from '../../ui/kit.tsx';
import { serverTitle, useBrand } from '../brand/brand.ts';
import { BrandFooter, Logo, Mark } from '../brand/logo.tsx';
import type { Door, Result, Step, Way } from './api.ts';
import { door as api } from './index.ts';
import { NewPassword, noPassword } from './newpass.tsx';
import { hasWords, Rich } from './rich.tsx';
import { problem } from './rules.ts';

const ways: Record<Way, [label: string, icon: LucideIcon]> = {
  key: ['Use a security key', KeyRound],
  email: ['Send a code by email', Mail],
  sms: ['Send a code to my phone', MessageSquare],
  msg: ['Send a code as a message', MessageCircle],
  push: ['Approve on my phone', Bell],
  duo: ['Use Duo', Shield],
};
const titles: Record<Step, string> = {
  signin: 'Sign in',
  create: 'Create account',
  reset: 'Reset password',
  code: 'Enter your code',
  resetcode: 'Enter your code',
  newpass: 'Choose a new password',
  email: 'Check your email',
  push: 'Approve on your phone',
};

/** Everything before the first page: signing in with every second step the server asks for, new accounts and lost passwords. */
export function Login() {
  const [now, setNow] = useState<Result | null>(null),
    [side, setSide] = useState<Step | null>(null),
    [busy, setBusy] = useState(''),
    [failed, setFailed] = useState(''),
    ended = useStore(s => s.ended),
    whole = useBrand(),
    brand = whole.signIn;
  const [name, setName] = useState(''),
    [password, setPassword] = useState(''),
    alive = useRef(true);
  const take = useCallback(async (r: Result, first?: boolean) => {
    if (r.is === 'in') {
      if (!LIVE) return go('devices');
      await boot();
      if (get().link === 'out') setSide(null);
      if (get().link === 'out' && !first && !get().ended)
        setFailed('The server accepted the sign-in but did not start a session. Check that cookies are allowed.');
      else if (get().link === 'out')
        setNow(n => n ?? { is: 'closed', title: 'Signed in, but the connection was refused', text: get().ended ?? '' });
      return;
    }
    if (r.is === 'door') serverTitle(r.door.title);
    setNow(r);
    setSide(null);
  }, []);
  /** One request at a time. `what` marks the button that is waiting. */
  const run = useCallback(
    async (what: string, p: () => Promise<Result>) => {
      setBusy(what);
      setFailed('');
      if (get().ended) set({ ended: undefined });
      try {
        const r = await p();
        if (alive.current) await take(r);
      } catch (e) {
        if (alive.current) setFailed((e as Error).message);
      } finally {
        if (alive.current) setBusy('');
      }
    },
    [take],
  );
  useEffect(() => {
    alive.current = true;
    api.look().then(
      r => {
        if (alive.current) return take(r, true);
      },
      (e: Error) =>
        alive.current && setNow({ is: 'closed', title: e.message, text: 'Check your connection, then try again.' }),
    );
    return () => {
      alive.current = false;
    };
  }, [take]);

  if (!now || now.is === 'in')
    return (
      <main className="login">
        <span className="spinner" />
      </main>
    );
  if (now.is === 'closed')
    return (
      <main className="login door">
        <section>
          <Mark size={34} />
          <form
            onSubmit={e => {
              e.preventDefault();
              void run('look', api.look);
            }}
          >
            <h1>{now.title}</h1>
            <p className="muted">{now.text}</p>
            {failed && (
              <p className="failed" role="alert">
                {failed}
              </p>
            )}
            <Button type="submit" kind="primary" disabled={!!busy}>
              {busy === 'look' && <span className="spinner small" />}Try again
            </Button>
            {now.admins && (
              <button type="button" className="textlink" onClick={() => void run('look', api.lookAsAdmin)}>
                Sign in as an administrator
              </button>
            )}
          </form>
        </section>
        <BrandFooter />
      </main>
    );

  const d = now.door,
    step = side ?? d.step,
    picture = brand?.picture ?? d.picture,
    full = brand?.fullScreen ?? !!d.picture,
    logo = brand?.logo ?? whole.logo ?? d.logo,
    word = failed
      ? { text: failed, tone: 'bad' as const }
      : side
        ? undefined
        : ended
          ? { text: ended, tone: 'bad' as const }
          : d.word;
  const show = (s: Step | null) => {
      setSide(s);
      setFailed('');
      if (ended) set({ ended: undefined });
    },
    back = (
      <button
        type="button"
        className="textlink"
        onClick={() =>
          d.step === 'signin'
            ? show(null)
            : d.step === 'create' || d.step === 'reset'
              ? show('signin')
              : void run('back', api.look)
        }
      >
        Back to sign in
      </button>
    );
  const P = {
    d,
    busy,
    run,
    back,
    word: word && (
      <p className={`door-word ${word.tone}`} role={word.tone === 'bad' ? 'alert' : 'status'}>
        {word.text}
      </p>
    ),
    title: titles[step],
  };
  return (
    <main className={`login door ${picture ? (full ? 'pictured' : 'beside') : ''}`}>
      {picture && <img className="door-picture" src={picture} alt="" />}
      <section>
        <header>
          {logo ? <Logo height={44} src={logo === whole.logo ? undefined : logo} /> : <Mark size={34} />}
          {(brand?.title || (!logo && (whole.name ?? d.title))) && (
            <p className="door-title">
              {brand?.title || (whole.name ?? d.title)}
              {!brand?.title && (whole.tagline ?? (whole.name === d.title && d.subtitle)) && (
                <small>{whole.tagline ?? d.subtitle}</small>
              )}
            </p>
          )}
        </header>
        {step === 'signin' &&
          (brand?.text ? (
            <p className="door-welcome">{brand.text}</p>
          ) : (
            hasWords(d.welcome) && (
              <div className="door-welcome">
                <Rich html={d.welcome} />
              </div>
            )
          ))}
        {step === 'signin' ? (
          <SignIn {...P} name={name} setName={setName} password={password} setPassword={setPassword} show={show} />
        ) : step === 'create' ? (
          <Create {...P} />
        ) : step === 'reset' ? (
          <Reset {...P} />
        ) : step === 'code' || step === 'resetcode' ? (
          <Code {...P} />
        ) : step === 'newpass' ? (
          <Renew {...P} />
        ) : step === 'email' ? (
          <Mailed {...P} />
        ) : (
          <Phone key={d.waitUrl} {...P} failed={!!failed} setFailed={setFailed} />
        )}
      </section>
      <footer className="small-print">
        {!whole.footer && d.footer && hasWords(d.footer) && (
          <span>
            <Rich html={d.footer} />
          </span>
        )}
        {d.terms && (
          <a href={d.terms} target="_blank" rel="noreferrer noopener">
            Terms and privacy
          </a>
        )}
        {d.certificate && <a href={d.certificate}>Root certificate</a>}
      </footer>
      <BrandFooter />
      {!LIVE && <p className="muted sample">Sample version. Nothing you type is sent anywhere.</p>}
    </main>
  );
}

interface Part {
  d: Door;
  busy: string;
  run: (what: string, p: () => Promise<Result>) => Promise<void>;
  back: React.ReactNode;
  word: React.ReactNode;
  title: string;
}
const Go = ({
  busy,
  what,
  children,
  off,
}: {
  busy: string;
  what: string;
  children: React.ReactNode;
  off?: boolean;
}) => (
  <Button type="submit" kind="primary" disabled={!!busy || off}>
    {busy === what && <span className="spinner small" />}
    {children}
  </Button>
);

function SignIn({
  d,
  busy,
  run,
  word,
  title,
  name,
  setName,
  password,
  setPassword,
  show,
}: Part & {
  name: string;
  setName: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  show: (s: Step) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  // After a wrong password only the password is typed again. One that was typed while the answer was on its way stays.
  const tried = useRef('');
  useEffect(() => {
    if (d.word?.tone === 'bad') {
      if (password === tried.current) setPassword('');
      field.current?.focus();
    }
  }, [d]);
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        tried.current = password;
        if (!busy) void run('signin', () => api.signIn(name.trim(), password));
      }}
    >
      <h1>{title}</h1>
      {word}
      {d.passwords && (
        <>
          <Field label={d.emailIsName ? 'Email' : 'Username'}>
            <input
              required
              maxLength={64}
              autoFocus
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="Username"
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </Field>
          <Field label="Password">
            <input
              ref={field}
              type="password"
              required
              maxLength={256}
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </Field>
          {d.hint && <p className="muted">Your hint: {d.hint}</p>}
          <Go busy={busy} what="signin">
            Sign in
          </Go>
          {(d.mayReset || d.mayCreate) && (
            <div className="door-links">
              {d.mayReset && (
                <button type="button" className="textlink" onClick={() => show('reset')}>
                  Forgot password
                </button>
              )}
              {d.mayCreate && (
                <button type="button" className="textlink" onClick={() => show('create')}>
                  Create account
                </button>
              )}
            </div>
          )}
        </>
      )}
      {d.sso.length > 0 && (
        <>
          {d.passwords && <span className="door-or">or</span>}
          <div className="door-list">
            {d.sso.map(s => (
              <Button key={s.id} disabled={!!busy} onClick={() => void run(s.id, () => api.sso(s))}>
                {busy === s.id ? (
                  <span className="spinner small" />
                ) : s.icon ? (
                  <img src={s.icon} alt="" />
                ) : (
                  <LogIn size={15} aria-hidden />
                )}
                {s.label}
              </Button>
            ))}
          </div>
          {d.sso.some(s => s.id === busy) && (
            <p className="muted" role="status">
              Finish signing in in the window that opened.
            </p>
          )}
        </>
      )}
      {!d.passwords && !d.sso.length && <p className="muted">The server does not offer a way to sign in here.</p>}
    </form>
  );
}

function Code({ d, busy, run, back, word, title }: Part) {
  const [code, setCode] = useState(''),
    [keep, setKeep] = useState(false),
    [sent, setSent] = useState<Way[]>([]),
    tried = useRef(false),
    box = useRef<HTMLInputElement>(null),
    long = /[^\d]/.test(code) || code.length > 8;
  // While recovering a password the server would take the timeout for a wrong code, so there it only starts over.
  useEffect(() => {
    if (!d.timeout) return;
    const t = setTimeout(() => void run('back', () => (d.step === 'code' ? api.timeout(d) : api.look())), d.timeout);
    return () => clearTimeout(t);
  }, [d, run]);
  useEffect(() => {
    if (d.word?.tone === 'bad') setCode('');
    if (d.word) box.current?.focus();
  }, [d]);
  useEffect(() => {
    if (d.autoKey && d.ways.includes('key') && !tried.current) {
      tried.current = true;
      void run('key', () => api.key(d, false));
    }
  }, [d, run]);
  const use = (w: Way) =>
    run(w, () =>
      w === 'key' ? api.key(d, keep) : w === 'duo' ? api.duo(d, keep) : (setSent(s => [...s, w]), api.sendCode(d, w)),
    );
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (!busy && code) void run('code', () => api.code(d, code, keep));
      }}
    >
      <h1>{title}</h1>
      {word ?? (
        <p className="muted">
          From your authenticator app, or one of your backup codes. With a YubiKey, touch the key.
        </p>
      )}
      <input
        ref={box}
        className={`code-in ${long ? 'long' : ''}`}
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="numeric"
        maxLength={50}
        autoFocus
        value={code}
        onChange={e => setCode(e.target.value.replace(/[^\da-z]/gi, ''))}
        aria-label="Code"
        placeholder="000000"
      />
      {d.step === 'code' && d.rememberDays > 0 && (
        <Toggle label={`Remember this browser for ${plural(d.rememberDays, 'day')}`} value={keep} onChange={setKeep} />
      )}
      <Go busy={busy} what="code" off={![6, 8, 44].includes(code.length)}>
        {d.step === 'code' ? 'Sign in' : 'Continue'}
      </Go>
      {d.ways.length > 0 && (
        <>
          <span className="door-or">or</span>
          <div className="door-list">
            {d.ways.map(w => {
              const [label, Icon] = ways[w];
              return (
                <Button key={w} icon={busy === w ? undefined : Icon} disabled={!!busy} onClick={() => void use(w)}>
                  {busy === w && <span className="spinner small" />}
                  {sent.includes(w) && w !== 'push' ? label.replace('Send a', 'Send another') : label}
                </Button>
              );
            })}
          </div>
        </>
      )}
      {back}
    </form>
  );
}
function Phone({
  d,
  back,
  title,
  word,
  run,
  busy,
  failed,
  setFailed,
}: Part & { failed: boolean; setFailed: (t: string) => void }) {
  const [number, setNumber] = useState(''),
    [keep, setKeep] = useState(false),
    kept = useRef(false);
  kept.current = keep;
  useEffect(() => {
    const stop = new AbortController();
    api
      .waitForPhone(d, () => kept.current, setNumber, stop.signal)
      .then(
        r => run('push', () => Promise.resolve(r)),
        (e: Error) => setFailed(e.message),
      );
    return () => stop.abort();
  }, [d]);
  const over = failed;
  return (
    <form onSubmit={e => e.preventDefault()}>
      <h1>{title}</h1>
      {number ? (
        <>
          <p className="muted">Open the request on your phone and check that it shows this number.</p>
          <p className="door-number" aria-live="polite">
            {number}
          </p>
        </>
      ) : (
        <p className="muted" role="status">
          {over || busy ? '' : 'Sending a request to your phone'}
        </p>
      )}
      {(over || d.word?.tone === 'bad') && word}
      {!over && d.rememberDays > 0 && (
        <Toggle label={`Remember this browser for ${plural(d.rememberDays, 'day')}`} value={keep} onChange={setKeep} />
      )}
      {back}
    </form>
  );
}
function Create({ d, busy, run, back, word, title }: Part) {
  const [v, setV] = useState({ username: '', email: '', token: '', captcha: '' }),
    [p, setP] = useState(noPassword),
    [wrong, setWrong] = useState('');
  const field = (k: keyof typeof v) => ({
    value: v[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }),
  });
  const submit = () => {
    const bad =
      !d.emailIsName && (/[\s"',]/.test(v.username.trim()) || v.username.trim().startsWith('~'))
        ? 'A username has no spaces, quotes or commas and does not start with ~.'
        : problem(p.password, p.again, p.hint, d.rules);
    setWrong(bad ?? '');
    if (!bad)
      void run('create', () =>
        api.create({
          ...v,
          username: d.emailIsName ? v.email.trim() : v.username.trim(),
          email: v.email.trim(),
          password: p.password,
          hint: p.hint,
          args: d.captcha?.args ?? '',
        }),
      );
  };
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (!busy) submit();
      }}
    >
      <h1>{title}</h1>
      {wrong ? (
        <p className="door-word bad" role="alert">
          {wrong}
        </p>
      ) : (
        word
      )}
      {!d.emailIsName && (
        <Field label="Username">
          <input
            required
            maxLength={64}
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            {...field('username')}
          />
        </Field>
      )}
      <Field label="Email">
        <input
          type="email"
          required
          maxLength={256}
          autoFocus={d.emailIsName}
          autoComplete="email"
          {...field('email')}
        />
      </Field>
      <NewPassword label="Password" value={p} onChange={setP} rules={d.rules} />
      {d.needsToken && (
        <Field label="Creation password" hint="You get this from whoever runs this server">
          <input type="password" required maxLength={256} autoComplete="off" {...field('token')} />
        </Field>
      )}
      {d.captcha && (
        <>
          <img className="door-captcha" src={d.captcha.picture} alt="Characters to type below" />
          <Field label="Characters in the picture">
            <input
              required
              maxLength={256}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              {...field('captcha')}
            />
          </Field>
        </>
      )}
      <Go busy={busy} what="create">
        Create account
      </Go>
      {back}
    </form>
  );
}
function Reset({ busy, run, back, word, title }: Part) {
  const [email, setEmail] = useState('');
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (!busy) void run('reset', () => api.reset(email.trim()));
      }}
    >
      <h1>{title}</h1>
      {word ?? (
        <p className="muted">
          Type the email address of your account. You may be asked for a code before the link is sent.
        </p>
      )}
      <Field label="Email">
        <input
          type="email"
          required
          maxLength={256}
          autoFocus
          autoComplete="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
      </Field>
      <Go busy={busy} what="reset">
        Send link
      </Go>
      {back}
    </form>
  );
}
function Renew({ d, busy, run, back, word, title }: Part) {
  const [p, setP] = useState(noPassword),
    [wrong, setWrong] = useState('');
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (busy) return;
        const bad = problem(p.password, p.again, p.hint, d.rules);
        setWrong(bad ?? '');
        if (!bad) void run('newpass', () => api.newPassword(p.password, p.hint));
      }}
    >
      <h1>{title}</h1>
      {wrong ? (
        <p className="door-word bad" role="alert">
          {wrong}
        </p>
      ) : (
        (word ?? <p className="muted">The server asks for a new password before you go on.</p>)
      )}
      <NewPassword focus value={p} onChange={setP} rules={d.rules} />
      <Go busy={busy} what="newpass">
        Save and continue
      </Go>
      {back}
    </form>
  );
}
function Mailed({ d, busy, run, back, word, title }: Part) {
  const [email, setEmail] = useState(d.email);
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (!busy) void run('email', () => api.checkEmail(email.trim()));
      }}
    >
      <h1>{title}</h1>
      {word}
      <p className="muted">Open the link in the email, then sign in. If the address is wrong, change it here.</p>
      <Field label="Email">
        <input
          type="email"
          required
          maxLength={256}
          autoComplete="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
      </Field>
      <Go busy={busy} what="email">
        {email.trim() === d.email ? 'Send it again' : 'Change and send'}
      </Go>
      {back}
    </form>
  );
}
