import { useEffect, useRef, useState } from 'react';
import { ChevronDown, KeyRound, Trash2 } from 'lucide-react';
import { dateTime, plural, type DateChoice } from '../../format.ts';
import { getPref, savePrefs, usePref } from '../../live/prefs.ts';
import { brandName, safeUrl } from '../brand/brand.ts';
import { NewPassword, noPassword } from '../door/newpass.tsx';
import { problem } from '../door/rules.ts';
import type { Rules } from '../door/api.ts';
import { closeDialog, openDialog, toast } from '../../store.ts';
import { Button, CopyLine, Dialog, Empty, Facts, Field, IconButton, saveText, Tag, Toggle } from '../../ui/kit.tsx';
import { Qr } from '../public/qr.tsx';
import type { Code, Key, NewToken, SignInRecord } from './api.ts';
import { languageName, tags } from './dates.ts';
import { account } from './index.ts';

/** A choice whose value differs from its words. */
export function Pick({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: readonly (readonly [value: string, words: string])[];
  onChange: (v: string) => void;
  label?: string;
}) {
  return (
    <span className="select">
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden />
    </span>
  );
}
export const Wait = () => (
  <p className="muted" role="status">
    <span className="spinner small" /> Loading
  </p>
);
/** Loads once, and says why when that fails. */
export function useLoad<T>(load: () => Promise<T>): [T | undefined, string, () => void, (v: T) => void] {
  const [v, setV] = useState<T>(),
    [why, setWhy] = useState(''),
    on = useRef(true),
    run = useRef(load);
  run.current = load;
  const go = () => {
    setWhy('');
    run.current().then(
      x => on.current && setV(x),
      (e: Error) => on.current && setWhy(e.message),
    );
  };
  useEffect(() => {
    on.current = true;
    go();
    return () => {
      on.current = false;
    };
  }, []);
  return [v, why, go, setV];
}
const CodeInput = ({
  value,
  onChange,
  length = 6,
  focus = true,
}: {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  focus?: boolean;
}) => (
  <input
    className="account-code"
    inputMode="numeric"
    autoComplete="one-time-code"
    required
    maxLength={length}
    autoFocus={focus}
    aria-label="Code"
    placeholder="000000"
    value={value}
    onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
  />
);
const six = (code: string) => {
  if (!/^\d{6}$/.test(code)) throw new Error('Type the six digits of the code.');
};

export function EmailDialog() {
  const me = account.use(),
    [email, setEmail] = useState(me.email);
  return (
    <Dialog
      title="Email address"
      ok="Change"
      onOk={async () => {
        const to = email.trim();
        if (to.toLowerCase() === me.email.toLowerCase()) throw new Error('This is the address you have now.');
        await account.setEmail(to);
        toast(
          me.checksEmail ? 'Email address changed. Open the link in the mail to confirm it.' : 'Email address changed',
          'ok',
        );
      }}
    >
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
      {me.checksEmail && (
        <p className="muted">
          We send a link to the new address.{' '}
          {me.on.includes('email') ? 'Codes by email work again after you open it.' : ''}
        </p>
      )}
    </Dialog>
  );
}
export function VerifyDialog() {
  const me = account.use();
  return (
    <Dialog
      title="Confirm your email address"
      ok="Send"
      onOk={async () => {
        await account.checkEmail();
        toast('The server was asked to send the email. It can take a few minutes.');
      }}
    >
      <p>
        A link is sent to <b>{me.email}</b>. Open it to confirm the address.
      </p>
    </Dialog>
  );
}
export function PasswordDialog() {
  const me = account.use(),
    [old, setOld] = useState(''),
    [p, setP] = useState(noPassword),
    [rules] = useLoad<Rules>(account.rules);
  return (
    <Dialog
      title="Change password"
      ok="Change"
      onOk={async () => {
        const bad = problem(p.password, p.again, me.hints ? p.hint : '', rules ?? {}, old);
        if (bad) throw new Error(bad);
        await account.setPassword(old, p.password, p.hint);
        toast('Password changed', 'ok');
      }}
    >
      <Field label="Current password">
        <input
          type="password"
          required
          maxLength={256}
          autoFocus
          autoComplete="current-password"
          value={old}
          onChange={e => setOld(e.target.value)}
        />
      </Field>
      <NewPassword value={p} onChange={setP} rules={rules ?? {}} hint={me.hints} />
    </Dialog>
  );
}

const PHONE = /^\+?[\d\s.-]{10,}$/;
export function PhoneDialog() {
  const [phone, setPhone] = useState(''),
    [cookie, setCookie] = useState(''),
    [code, setCode] = useState('');
  return (
    <Dialog
      key={cookie ? 'code' : 'number'}
      title="Phone number"
      ok={cookie ? 'Confirm' : 'Send code'}
      onOk={async () => {
        if (!cookie) {
          if (!PHONE.test(phone.trim()))
            throw new Error('Type the whole number, with the country code. At least 10 digits.');
          setCookie(await account.sendPhoneCode(phone.trim()));
          return false;
        }
        six(code);
        await account.confirmPhone(code, cookie);
        toast('Phone number added', 'ok');
      }}
    >
      {cookie ? (
        <>
          <p>Type the code from the text message to {phone}.</p>
          <CodeInput value={code} onChange={setCode} />
        </>
      ) : (
        <Field
          label="Phone number"
          hint="It must be able to receive text messages. It can be used for sign-in codes and other messages from this server."
        >
          <input
            type="tel"
            required
            maxLength={18}
            autoFocus
            autoComplete="tel"
            placeholder="+44 20 5555 0100"
            value={phone}
            onChange={e => setPhone(e.target.value)}
          />
        </Field>
      )}
    </Dialog>
  );
}
export const SLACK = 256;
/** What to do at Slack. Its address is the only one whose place in the service people have to be shown. */
const SlackSteps = () => (
  <ol className="account-steps">
    <li>
      Open{' '}
      <a href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noreferrer noopener">
        Slack's page about incoming webhooks
      </a>
      , make an app there and switch on "Incoming Webhooks".
    </li>
    <li>Press "Add New Webhook to Workspace" and choose the channel, or your own name for messages only you see.</li>
    <li>Copy the webhook address and paste it below. A code then arrives in that channel.</li>
  </ol>
);
const slackHook = (t: string) => {
  try {
    const u = new URL(t);
    return u.protocol === 'https:' && u.hostname === 'hooks.slack.com' && u.pathname.length > 1;
  } catch {
    return false;
  }
};
/** `start` is the service that is chosen first, `only` leaves out the others. */
export function MessagingDialog({ start, only }: { start?: number; only?: boolean }) {
  const me = account.use(),
    all = me.messaging ?? [],
    step = me.steps.here && me.offered.includes('messaging'),
    first = !me.works.some(w => w !== 'messaging'),
    list = only ? all.filter(x => x.service === start) : all,
    [service, setService] = useState(String((list.find(x => x.service === start) ?? list[0])?.service ?? '')),
    [handle, setHandle] = useState(''),
    [cookie, setCookie] = useState(''),
    [code, setCode] = useState(''),
    s = list.find(x => String(x.service) === service),
    slack = s?.service === SLACK;
  if (!list.length)
    return (
      <Dialog title="Messaging">
        <p>This server has no messaging service set up.</p>
      </Dialog>
    );
  return (
    <Dialog
      key={cookie ? 'code' : 'handle'}
      title={only && s ? s.label : 'Messaging'}
      ok={cookie ? 'Confirm' : 'Send code'}
      onOk={async () => {
        if (!cookie) {
          if (slack && !slackHook(handle.trim()))
            throw new Error('This is not a webhook address of Slack. It starts with https://hooks.slack.com/');
          setCookie(await account.sendHandleCode(Number(service), handle.trim()));
          return false;
        }
        six(code);
        await account.confirmHandle(code, cookie);
        toast('Messaging added', 'ok');
      }}
    >
      {cookie ? (
        <>
          <p>
            {slack
              ? 'A message with a code was sent to your Slack channel. Type the code here.'
              : `Type the code you got through ${s?.label}.`}
          </p>
          <CodeInput value={code} onChange={setCode} />
          <p className="muted">
            No code after a minute? Then{' '}
            {slack ? 'the webhook may be mistyped or removed in Slack' : 'the name may be mistyped'}.{' '}
            <button
              type="button"
              className="textlink"
              onClick={() => {
                setCookie('');
                setCode('');
              }}
            >
              Go back and check it
            </button>
          </p>
        </>
      ) : (
        <>
          {list.length > 1 && (
            <Field label="Service">
              <Pick
                value={service}
                onChange={setService}
                options={list.map(x => [String(x.service), x.label] as const)}
              />
            </Field>
          )}
          {slack && <SlackSteps />}
          <Field
            label={slack ? 'Webhook address' : 'Your name or address there'}
            hint={slack ? 'Anyone who has this address can post in the channel. Treat it like a password.' : undefined}
          >
            <input
              required
              maxLength={1024}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder={s?.placeholder}
              value={handle}
              onChange={e => setHandle(e.target.value)}
            />
          </Field>
          {!slack && s?.help && (
            <p className="account-links">
              {s.help.map(h => {
                const url = safeUrl(h.url);
                return (
                  url && (
                    <a key={h.url} href={url} target="_blank" rel="noreferrer noopener">
                      {h.label}
                    </a>
                  )
                );
              })}
            </p>
          )}
          {step && (
            <p className="account-note plain">
              {first
                ? 'On this server it also becomes your second step: from then on, signing in asks for a code that is sent there. Make backup codes on your account page, in case you cannot read it one day.'
                : 'On this server it also becomes one more second step: codes for signing in can be sent there.'}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}

export function AppDialog() {
  const [made, why] = useLoad(account.appSecret),
    [code, setCode] = useState('');
  return (
    <Dialog
      title="Authenticator app"
      ok={made ? 'Turn on' : undefined}
      onOk={async () => {
        six(code);
        await account.addApp(made!.secret, code);
        toast('Authenticator app added', 'ok');
        offerCodes();
      }}
    >
      {why ? (
        <p className="failed" role="alert">
          {why}
        </p>
      ) : !made ? (
        <Wait />
      ) : (
        <div className="account-app">
          <Qr text={made.url} size={156} label="Code to scan with your authenticator app" />
          <div>
            <p>
              Scan this with an authenticator app, or{' '}
              <a href={/^otpauth:/i.test(made.url) ? made.url : undefined}>open it on this device</a>. You can also type
              the secret:
            </p>
            <p className="account-secret">{made.secret.match(/.{1,4}/g)?.join(' ')}</p>
            <Field label="Code the app shows now">
              <CodeInput value={code} onChange={setCode} />
            </Field>
          </div>
        </div>
      )}
    </Dialog>
  );
}
/** After the first second step, the way back in when it is lost. */
export function offerCodes() {
  setTimeout(() => {
    if (wantsCodes()) openDialog(<CodesDialog first />);
  }, 300);
}
let wantsCodes = () => false;
export const watchCodes = (f: () => boolean) => {
  wantsCodes = f;
};

export function CodesDialog({ first }: { first?: boolean }) {
  const [list, why, , setList] = useLoad<Code[]>(() => account.codes('show')),
    [busy, setBusy] = useState(''),
    [failed, setFailed] = useState(''),
    [sure, setSure] = useState<'new' | 'clear' | ''>('');
  const run = (what: 'new' | 'clear') => {
    if (list?.length && sure !== what) {
      setSure(what);
      return;
    }
    setSure('');
    setBusy(what);
    setFailed('');
    account
      .codes(what)
      .then(setList, (e: Error) => setFailed(e.message))
      .finally(() => setBusy(''));
  };
  const left = list?.filter(c => c.left) ?? [],
    text = left.map(c => `${c.text.slice(0, 4)} ${c.text.slice(4)}`).join('\n');
  return (
    <Dialog title="Backup codes">
      {first && !list?.length && (
        <p>
          Your second step is on. Make backup codes now, so you can still sign in if you lose it. Without them nobody
          can let you back in.
        </p>
      )}
      <p className="muted">
        Each code works once instead of your second step. Keep them somewhere safe, not on this device.
      </p>
      {why ? (
        <p className="failed" role="alert">
          {why}
        </p>
      ) : !list ? (
        <Wait />
      ) : list.length ? (
        <ul className="account-codes">
          {list.map(c => (
            <li key={c.text} className={c.left ? '' : 'used'}>
              {c.text.slice(0, 4)} {c.text.slice(4)}
              {!c.left && <span className="account-hidden"> used</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p>No backup codes yet.</p>
      )}
      {sure && (
        <p className="failed" role="alert">
          {sure === 'new'
            ? 'The codes above stop working. Press again to make new ones.'
            : 'All codes stop working. Press again to remove them.'}
        </p>
      )}
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      {list && (
        <div className="row">
          <Button kind={list.length ? 'plain' : 'primary'} disabled={!!busy} onClick={() => run('new')}>
            {busy === 'new' && <span className="spinner small" />}
            {list.length ? 'Make new codes' : 'Make codes'}
          </Button>
          {list.length > 0 && (
            <Button disabled={!!busy} onClick={() => run('clear')}>
              Remove all
            </Button>
          )}
          {left.length > 0 && (
            <>
              <Button
                onClick={() =>
                  navigator.clipboard.writeText(text).then(
                    () => toast('Copied', 'ok'),
                    () => toast('Select the codes to copy them', 'bad'),
                  )
                }
              >
                Copy
              </Button>
              <Button onClick={() => saveText('backup-codes.txt', `${brandName()}, ${location.host}\n\n${text}\n`)}>
                Save as file
              </Button>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}

export function KeysDialog() {
  const me = account.use(),
    [list, why, reload, setList] = useLoad<Key[]>(account.keys),
    [adding, setAdding] = useState<'' | 'key' | 'otp'>(''),
    [name, setName] = useState(''),
    [otp, setOtp] = useState(''),
    [sure, setSure] = useState(-1),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState('');
  const full = me.keys.max !== undefined && (list?.length ?? 0) >= me.keys.max,
    last = me.works.length === 1 && me.works[0] === 'keys' && list?.length === 1;
  const remove = (k: Key) => {
    if (sure !== k.i) {
      setSure(k.i);
      return;
    }
    setBusy(true);
    setFailed('');
    account
      .removeKey(k)
      .then(
        () => {
          setSure(-1);
          toast('Security key removed', 'ok');
          setList(list!.filter(x => x.i !== k.i));
        },
        (e: Error) => setFailed(e.message),
      )
      .finally(() => setBusy(false));
  };
  if (adding)
    return (
      <Dialog
        key="add"
        title={adding === 'key' ? 'Add a security key' : 'Add a YubiKey code'}
        ok="Add"
        onOk={async () => {
          const n = name.trim() || 'My key',
            first = !me.works.length;
          if (adding === 'key') await account.addKey(n);
          else {
            if (otp.trim().length !== 44)
              throw new Error('Click into the box, then touch the YubiKey. It types a code of 44 characters.');
            await account.addYubiKey(n, otp.trim());
          }
          toast('Security key added', 'ok');
          setAdding('');
          setName('');
          setOtp('');
          reload();
          if (first) offerCodes();
          return false;
        }}
      >
        <Field label="Name">
          <input
            maxLength={20}
            autoFocus
            autoComplete="off"
            placeholder="My key"
            value={name}
            onChange={e => setName(e.target.value)}
          />
        </Field>
        {adding === 'otp' ? (
          <Field label="YubiKey code" hint="Click here, then touch the key">
            <input maxLength={64} autoComplete="off" value={otp} onChange={e => setOtp(e.target.value)} />
          </Field>
        ) : (
          <p className="muted">
            After you press Add, the browser asks for the key. This can also be the fingerprint or face check of this
            device.
          </p>
        )}
      </Dialog>
    );
  return (
    <Dialog key="list" title="Security keys">
      {why ? (
        <p className="failed" role="alert">
          {why}
        </p>
      ) : !list ? (
        <Wait />
      ) : !list.length ? (
        <p>No security keys yet.</p>
      ) : (
        <ul className="account-list">
          {list.map(k => (
            <li key={k.i}>
              <div>
                <b>{k.name}</b>
                <small>{k.otp ? 'YubiKey code' : 'Security key or passkey'}</small>
              </div>
              {sure === k.i ? (
                <Button kind="danger" disabled={busy} onClick={() => remove(k)}>
                  {busy && <span className="spinner small" />}Remove it
                </Button>
              ) : (
                <IconButton icon={Trash2} label={`Remove ${k.name}`} disabled={busy} onClick={() => remove(k)} />
              )}
            </li>
          ))}
        </ul>
      )}
      {sure >= 0 && last && (
        <p className="failed" role="alert">
          This is your only second step.{' '}
          {me.steps.required
            ? 'This server requires one, so you have to add another right away.'
            : 'Without it, your password alone opens your account.'}
        </p>
      )}
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      {list &&
        (full ? (
          <p className="muted">This server allows {plural(me.keys.max!, 'key')} per account.</p>
        ) : (
          <div className="row">
            {me.keys.passkeys && (
              <Button kind="primary" icon={KeyRound} onClick={() => setAdding('key')}>
                Add a key
              </Button>
            )}
            {me.keys.yubikeys && <Button onClick={() => setAdding('otp')}>Add a YubiKey code</Button>}
          </div>
        ))}
    </Dialog>
  );
}
export function PushDialog() {
  const list = account.pushDevices(),
    [id, setId] = useState(list[0]?.id ?? '');
  return list.length ? (
    <Dialog
      title="Approve on your phone"
      ok="Add"
      onOk={async () => {
        await account.addPush(id).catch(() => {
          throw new Error('The phone did not confirm. Open the notification on it and try again.');
        });
        toast('Phone added', 'ok');
      }}
    >
      <Field label="Phone" hint="A question appears on the phone. Answer it there to finish.">
        <Pick value={id} onChange={setId} options={list.map(d => [d.id, d.name] as const)} />
      </Field>
    </Dialog>
  ) : (
    <Dialog title="Approve on your phone">
      <p>
        First install the agent app on an Android phone and add the phone to a device group you fully manage. Then come
        back here.
      </p>
    </Dialog>
  );
}

const spans: [string, string][] = [
  ['0', 'Never'],
  ['1', '1 minute'],
  ['5', '5 minutes'],
  ['10', '10 minutes'],
  ['15', '15 minutes'],
  ['30', '30 minutes'],
  ['45', '45 minutes'],
  ['60', '1 hour'],
  ['120', '2 hours'],
  ['240', '4 hours'],
  ['480', '8 hours'],
  ['720', '12 hours'],
  ['960', '16 hours'],
  ['1440', '1 day'],
  ['2880', '2 days'],
  ['5760', '4 days'],
  ['10080', '7 days'],
  ['43200', '1 month'],
  ['86400', '2 months'],
  ['525600', '1 year'],
  ['1051200', '2 years'],
  ['own', 'Other'],
];
export function TokenDialog() {
  const [name, setName] = useState(''),
    [span, setSpan] = useState('10080'),
    [own, setOwn] = useState('90'),
    [made, setMade] = useState<NewToken>();
  if (made)
    return (
      <Dialog key="made" title="Login token made">
        <p>Copy both now. The password cannot be shown again.</p>
        <Field label="Username">
          <CopyLine text={made.user} />
        </Field>
        <Field label="Password">
          <CopyLine text={made.password} />
        </Field>
        <Facts
          rows={[
            ['Name', made.name],
            ['Expires', made.expires ? dateTime(made.expires) : 'Never'],
          ]}
        />
      </Dialog>
    );
  return (
    <Dialog
      key="ask"
      title="New login token"
      ok="Create"
      onOk={async () => {
        const m = span === 'own' ? Math.floor(Number(own)) : Number(span);
        if (span === 'own' && !(m > 0)) throw new Error('Type how many minutes the token is valid.');
        setMade(await account.addToken(name.trim(), m));
        return false;
      }}
    >
      <p className="muted">
        A second username and password for tools that sign in as you. It opens your devices without a second step, so
        give it an end date where you can.
      </p>
      <Field label="Name">
        <input
          required
          maxLength={100}
          autoFocus
          autoComplete="off"
          placeholder="What it is for"
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </Field>
      <Field label="Expires after">
        <Pick value={span} onChange={setSpan} options={spans} />
      </Field>
      {span === 'own' && (
        <Field label="Minutes">
          <input type="number" min={1} required value={own} onChange={e => setOwn(e.target.value)} />
        </Field>
      )}
      {(span === 'own' ? Number(own) : Number(span)) > 34560 && (
        <p className="account-note">
          Fine for tools and scripts. To sign in with it in a browser, choose 7 days or less: this server ends browser
          sessions of longer tokens right away.
        </p>
      )}
    </Dialog>
  );
}
export function SignInsDialog() {
  const [list, why] = useLoad<SignInRecord[]>(account.signIns);
  return (
    <Dialog title="Previous sign-ins" wide>
      {why ? (
        <p className="failed" role="alert">
          {why}
        </p>
      ) : !list ? (
        <Wait />
      ) : !list.length ? (
        <p>No sign-ins recorded yet.</p>
      ) : (
        <ul className="account-list">
          {list.map((e, i) => (
            <li key={i}>
              <div>
                <b>{e.what}</b>
                <small>
                  {[e.address, [e.browser, e.system].filter(Boolean).join(' on ')].filter(Boolean).join(', ')}
                </small>
              </div>
              <span className="row">
                {!e.ok && <Tag tone="bad">Failed</Tag>}
                <small className="num">{dateTime(e.at)}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">Anything here you do not recognise? Change your password.</p>
    </Dialog>
  );
}

export function PictureDialog() {
  const me = account.use(),
    canvas = useRef<HTMLCanvasElement>(null),
    [type, setType] = useState(''),
    [failed, setFailed] = useState('');
  const draw = (src: string, done?: () => void) => {
    const img = new Image();
    img.onload = () => {
      const c = canvas.current?.getContext('2d');
      if (!c) return;
      const min = Math.min(img.width, img.height);
      c.clearRect(0, 0, 256, 256);
      c.imageSmoothingQuality = 'high';
      c.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, 256, 256);
      done?.();
    };
    img.onerror = () => {
      if (done) setFailed('This file is not a picture the browser can open.');
    };
    img.src = src;
  };
  useEffect(() => {
    if (me.picture) draw(me.picture);
  }, []);
  const choose = (f?: File) => {
    if (!f) return;
    setFailed('');
    const url = URL.createObjectURL(f);
    draw(url, () => {
      setType(f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
      URL.revokeObjectURL(url);
    });
  };
  return (
    <Dialog
      title="Picture"
      ok={type ? 'Save' : undefined}
      onOk={async () => {
        await account.setPicture(canvas.current!.toDataURL(type, 0.9));
        toast('Picture saved', 'ok');
      }}
    >
      <canvas ref={canvas} width={256} height={256} className="account-crop" aria-label="Preview" />
      <Field label="Choose a picture" hint="It is cut to a square from the middle">
        <input type="file" accept="image/png,image/jpeg,image/*" onChange={e => choose(e.target.files?.[0])} />
      </Field>
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      {me.picture && !type && (
        <Button
          kind="danger"
          onClick={() =>
            account.setPicture(null).then(
              () => {
                closeDialog();
                toast('Picture removed', 'ok');
              },
              (e: Error) => setFailed(e.message),
            )
          }
        >
          Remove picture
        </Button>
      )}
    </Dialog>
  );
}

/* Words for the choices, with an example of today in each. */
const NOW = new Date();
export const dateWords = () => {
  const t = getPref('loctag'),
    c = getPref('_clock');
  return `${t && t !== '*' ? languageName(t) : 'As your browser'}${c ? `, ${c}-hour clock` : ''}, ${dateTime(NOW)}`;
};
export function LanguageDialog() {
  const me = account.use(),
    [lang, setLang] = useState(me.language ?? '*'),
    [tag, setTag] = useState(getPref('loctag') || '*'),
    [clock, setClock] = useState(getPref('_clock')),
    [first, setFirst] = useState(getPref('_firstDay'));
  const c: DateChoice = {
      locale: tag === '*' ? undefined : tag,
      clock: clock === '12' || clock === '24' ? clock : undefined,
    },
    days: [string, string][] = [
      ['', 'As usual for the date format'],
      ['1', 'Monday'],
      ['0', 'Sunday'],
      ['6', 'Saturday'],
    ];
  return (
    <Dialog
      title="Language and dates"
      ok="Save"
      onOk={async () => {
        if (me.languages.length && lang !== (me.language ?? '*')) await account.setLanguage(lang === '*' ? null : lang);
        await savePrefs({ loctag: tag === '*' ? null : tag, _clock: clock || null, _firstDay: first || null });
        toast('Saved', 'ok');
      }}
    >
      {me.languages.length > 0 && (
        <Field
          label="Language"
          hint="For emails and the pages the server makes itself. This interface is in English for now."
        >
          <Pick
            value={lang}
            onChange={setLang}
            options={[['*', 'As your browser'], ...me.languages.map(l => [l, languageName(l)] as const)]}
          />
        </Field>
      )}
      <Field label="Dates and times">
        <Pick
          value={tag}
          onChange={setTag}
          options={[
            ['*', 'As your browser'],
            ...(tag !== '*' && !tags.includes(tag) ? [[tag, languageName(tag)] as const] : []),
            ...tags.map(t => [t, languageName(t)] as const).sort((a, b) => a[1].localeCompare(b[1])),
          ]}
        />
      </Field>
      <Field label="Clock">
        <Pick
          value={clock}
          onChange={setClock}
          options={[
            ['', 'As usual for the date format'],
            ['24', '24 hours'],
            ['12', '12 hours'],
          ]}
        />
      </Field>
      <Field label="Week starts on">
        <Pick value={first} onChange={setFirst} options={days} />
      </Field>
      <p className="muted" aria-live="polite">
        Example: {dateTime(NOW, { ...c, locale: known(c.locale) })}
      </p>
    </Dialog>
  );
}
const known = (t?: string) => {
  try {
    return t && new Intl.DateTimeFormat(t) ? t : undefined;
  } catch {
    return undefined;
  }
};

const bits: [number, string, string][] = [
  [1, 'Play a sound', 'With every notification'],
  [2, 'Device connects', 'For every device you can see'],
  [4, 'Device disconnects', 'For every device you can see'],
  [8, 'Intel AMT desktop and serial events', 'When someone opens or closes a hardware session'],
  [16, 'Show the group name', 'In front of the device name'],
];
export const noticeWords = (n: number) =>
  [
    n & 1 ? 'Sound on' : 'Sound off',
    n & 2 && 'device connects',
    n & 4 && 'device disconnects',
    n & 8 && 'Intel AMT events',
    n & 16 && 'with group name',
  ]
    .filter(Boolean)
    .join(', ');
export function NoticesDialog() {
  const [n, setN] = useState(Number(getPref('notifications', '0')) || 0);
  return (
    <Dialog
      title="Notifications"
      ok="Save"
      note="One group or device can be set apart on its own page"
      onOk={async () => {
        await savePrefs({ notifications: String(n) });
        toast('Saved', 'ok');
      }}
    >
      {bits.map(([bit, label, hint]) => (
        <Toggle
          key={bit}
          label={label}
          hint={hint}
          value={(n & bit) !== 0}
          onChange={on => setN(on ? n | bit : n & ~bit)}
        />
      ))}
    </Dialog>
  );
}
/** Notifications outside the page. The browser keeps the answer, so it can only be asked here once. */
export function useBrowserNotices() {
  const me = account.use(),
    [now, setNow] = useState(() => ('Notification' in window ? Notification.permission : 'none'));
  usePref('notifications');
  const [pushed, setPushed] = useState(false);
  const check = () => void account.subscribed().then(setPushed, () => setPushed(false));
  useEffect(() => {
    if (now !== 'granted' || !me.push.server) return;
    check();
    const t = setTimeout(check, 4000);
    return () => clearTimeout(t);
  }, [now, me.push.server]);
  const off = getPref('_push') === 'off',
    [busy, setBusy] = useState(false),
    turn = async (f: () => Promise<void>, text: string) => {
      setBusy(true);
      try {
        await f();
        toast(text, 'ok');
      } catch (e) {
        toast((e as Error).message, 'bad');
      }
      check();
      setBusy(false);
    };
  const ask = async () => {
    const p = await Notification.requestPermission();
    setNow(p);
    if (p === 'granted') {
      if (me.push.server) await turn(account.subscribe, 'Browser notifications are on');
      else toast('Browser notifications are on', 'ok');
    } else toast('The browser did not allow notifications', 'bad');
  };
  const words =
    now === 'granted'
      ? pushed
        ? 'On in this browser, also while no window is open'
        : 'On in this browser, while a window is open'
      : now === 'denied'
        ? 'Blocked. Allow notifications for this address in the settings of your browser.'
        : now === 'none'
          ? 'This browser cannot show them here'
          : 'Off in this browser';
  const button = (
    <>
      {now === 'default' && (
        <Button disabled={busy} onClick={() => void ask()}>
          Allow
        </Button>
      )}
      {now === 'granted' &&
        me.push.server &&
        (pushed ? (
          <Button
            disabled={busy}
            onClick={() => void turn(account.unsubscribe, 'Messages come only while a window is open')}
          >
            Only while open
          </Button>
        ) : (
          off && (
            <Button
              disabled={busy}
              onClick={() => void turn(account.subscribe, 'Messages also come while no window is open')}
            >
              Also while closed
            </Button>
          )
        ))}
    </>
  );
  return { now, pushed, words, button };
}
export function BrowserNotices() {
  const { now, words, button } = useBrowserNotices();
  return (
    <div className="setting account-row">
      <div>
        <b>Browser notifications {now === 'granted' && <Tag tone="ok">On</Tag>}</b>
        <small>{words}</small>
      </div>
      {button}
    </div>
  );
}
export function DeleteDialog() {
  const [password, setPassword] = useState(''),
    [again, setAgain] = useState('');
  return (
    <Dialog
      title="Delete your account"
      danger
      ok="Delete account"
      onOk={async () => {
        if (password !== again) throw new Error('The two passwords are not the same.');
        await account.remove(password);
      }}
    >
      <p>
        Your files, settings and login tokens are deleted, and you lose access to every device. Device groups stay for
        the other people in them. This cannot be undone.
      </p>
      <Field label="Password">
        <input
          type="password"
          required
          maxLength={256}
          autoFocus
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
        />
      </Field>
      <Field label="Repeat it">
        <input
          type="password"
          required
          maxLength={256}
          autoComplete="off"
          value={again}
          onChange={e => setAgain(e.target.value)}
        />
      </Field>
    </Dialog>
  );
}
export function GroupDialog() {
  const types = account.groupTypes(),
    relays = account.relays(),
    [name, setName] = useState(''),
    [desc, setDesc] = useState(''),
    [type, setType] = useState(types[0].type),
    [relay, setRelay] = useState(relays[0]?.id ?? ''),
    [kvm, setKvm] = useState({ model: 1, host: '', user: '', password: '' });
  const isKvm = type % 100 === 4,
    t = types.find(x => x.type === type)!,
    k = (key: 'host' | 'user' | 'password') => ({
      value: kvm[key],
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => setKvm({ ...kvm, [key]: e.target.value }),
    });
  return (
    <Dialog
      title="New device group"
      ok="Create"
      onOk={async () => {
        await account.addGroup({
          name: name.trim(),
          desc: desc.trim(),
          type,
          relay: type > 100 ? relay : undefined,
          kvm: isKvm ? kvm : undefined,
        });
        toast('Device group created', 'ok');
      }}
    >
      <Field label="Name">
        <input
          required
          maxLength={128}
          autoFocus
          autoComplete="off"
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </Field>
      <Field label="Kind" hint={t.hint}>
        <Pick
          value={String(type)}
          onChange={v => setType(Number(v))}
          options={types.map(x => [String(x.type), x.label] as const)}
        />
      </Field>
      {type > 100 && (
        <Field label="Relay" hint="This device must stay online">
          <Pick value={relay} onChange={setRelay} options={relays.map(r => [r.id, r.name] as const)} />
        </Field>
      )}
      {isKvm && (
        <>
          <Field label="Model">
            <Pick
              value={String(kvm.model)}
              onChange={v => setKvm({ ...kvm, model: Number(v) })}
              options={[
                ['1', 'Raritan Dominion KX III'],
                ['2', 'Web Power Switch 7'],
              ]}
            />
          </Field>
          <Field label="Host name">
            <input required maxLength={128} autoComplete="off" {...k('host')} />
          </Field>
          <Field label="Username">
            <input maxLength={128} autoComplete="off" {...k('user')} />
          </Field>
          <Field label="Password">
            <input type="password" maxLength={128} autoComplete="new-password" {...k('password')} />
          </Field>
        </>
      )}
      <Field label="Description">
        <textarea maxLength={1024} rows={3} value={desc} onChange={e => setDesc(e.target.value)} />
      </Field>
    </Dialog>
  );
}
export const NoTokens = () => (
  <Empty icon={KeyRound} title="No login tokens">
    <p>Make one for tools that need to sign in as you.</p>
  </Empty>
);
