import { useEffect, useRef, useState } from 'react';
import type { Device } from '../../data/types.ts';
import { closeDialog, get, openDialog } from '../../store.ts';
import { Button, Dialog, Field, Select, Toggle } from '../../ui/kit.tsx';
import { defaults, type Options, type Ports, type Protocol } from './api.ts';
import { direct, ports } from './service.ts';

const sizes = [
  'Fit to window',
  'Browser',
  'Screen',
  '640x480',
  '1024x768',
  '1280x800',
  '1440x900',
  '1600x900',
  '1680x1050',
  '1920x1080',
];
const locales = [
  '',
  'ar',
  'bg',
  'cs',
  'da',
  'de',
  'de-CH',
  'el',
  'en-US',
  'en-GB',
  'en-IE',
  'es',
  'fi',
  'fr',
  'fr-BE',
  'fr-CA',
  'fr-CH',
  'he',
  'hu',
  'is',
  'it',
  'ja',
  'ko',
  'no',
  'nl',
  'nl-BE',
  'zh',
];
const names = new Intl.DisplayNames(['en'], { type: 'language' });
const layouts = locales.map(l => (l ? names.of(l) || l : 'Browser default'));
const flags: [number, string][] = [
  [1, 'Disable wallpaper'],
  [2, 'Disable full window drag'],
  [4, 'Disable menu animations'],
  [8, 'Disable themes'],
  [32, 'Disable cursor shadow'],
  [64, 'Disable cursor settings'],
  [128, 'Font smoothing'],
  [256, 'Desktop composition'],
];
const initial = { size: sizes[0], layout: '', flags: 47, swap: false, reverse: false, auto: false };
function preferences() {
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem('_next-direct-rdp') || '{}') } as typeof initial;
  } catch {
    return initial;
  }
}
function Port({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange(n: number): void;
  disabled?: boolean;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={65535}
        required
        disabled={disabled}
        value={value || ''}
        onChange={e => onChange(Number(e.target.value))}
      />
    </Field>
  );
}

export function PortsDialog({ d }: { d: Device }) {
  const [values, set] = useState(() => ports(d));
  return (
    <Dialog title={'Service ports on ' + d.name} ok="Save" onOk={() => direct.change(d, values)}>
      {(Object.keys(defaults) as (keyof Ports)[]).map(k => (
        <Port
          key={k}
          label={k === 'ssh' ? 'SSH and SFTP' : k.toUpperCase()}
          value={values[k]}
          onChange={n => set({ ...values, [k]: n })}
        />
      ))}
      <Button onClick={() => set(defaults)}>Restore default ports</Button>
    </Dialog>
  );
}

export function ForgetCredentialsDialog({ d, kind }: { d: Device; kind: 'ssh' | 'rdp' }) {
  return (
    <Dialog
      title={'Forget ' + kind.toUpperCase() + ' credentials?'}
      danger
      ok="Forget"
      onOk={() => direct.change(d, {}, kind)}
    >
      <p>
        Remove your saved sign-in for {d.name} from the server. You will need to enter it again
        {kind === 'ssh' ? ' for both SSH and SFTP' : ''}.
      </p>
    </Dialog>
  );
}

export function askOptions(d: Device, protocol: Protocol, signal?: AbortSignal): Promise<Options | null> {
  return new Promise(resolve => {
    const dialog = <SignIn d={d} protocol={protocol} done={resolve} />;
    const abort = () => {
      if (get().dialog === dialog) closeDialog();
      resolve(null);
    };
    signal?.addEventListener('abort', abort, { once: true });
    openDialog(dialog);
  });
}

function SignIn({ d, protocol, done }: { d: Device; protocol: Protocol; done(o: Options | null): void }) {
  const rdp = protocol === 'rdp',
    vnc = protocol === 'vnc',
    ssh = !rdp && !vnc;
  const kind = ssh ? 'ssh' : 'rdp',
    portKey = ssh ? 'ssh' : (protocol as keyof Ports);
  const [access] = useState(() => direct.access(d));
  const [saved, setSaved] = useState(vnc ? 0 : access.saved[kind]);
  const [forget, setForget] = useState(false);
  const [port, setPort] = useState(access.ports[portKey]);
  const methods: Options['method'][] = ssh ? ['Password', 'Private key'] : ['Password'];
  // With complete credentials the files relay starts the session before accepting any messages.
  const automatic = protocol === 'sftp' && (saved === 1 || saved === 2);
  if (automatic) methods.length = 0;
  if (saved) methods.unshift(saved === 3 ? 'Saved key' : 'Saved credentials');
  const [method, setMethod] = useState(methods[0]);
  const [username, user] = useState(''),
    [password, pass] = useState(''),
    [domain, changeDomain] = useState('');
  const [keypass, phrase] = useState(''),
    [key, setKey] = useState<File>();
  const [remember, keep] = useState(false),
    [rememberPhrase, keepPhrase] = useState(false);
  const [prefs, setPrefs] = useState(preferences);
  const [alternateShell, shell] = useState(''),
    [workingDir, dir] = useState('');
  const locked = access.viewOnly || (vnc && access.limited);
  const [viewOnly, view] = useState(locked);
  const existing = method.startsWith('Saved'),
    privateKey = method === 'Private key';
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) done(null);
      });
    };
  }, [done]);
  async function submit() {
    if (forget) {
      await direct.change(d, {}, kind);
      setSaved(0);
      setForget(false);
      setMethod('Password');
      return false;
    }
    const current = direct.access(d);
    if (!current.available[protocol])
      throw new Error('This session is unavailable. Check the device and your permissions.');
    let content: string | undefined;
    if (privateKey) {
      if (!key || key.size >= 8000) throw new Error('Choose an OpenSSH or RSA private key smaller than 8,000 bytes.');
      content = await key.text();
      if (!/-----BEGIN (OPENSSH|RSA) PRIVATE KEY-----[\s\S]+-----END \1 PRIVATE KEY-----/.test(content))
        throw new Error('Choose an OpenSSH or RSA private key.');
    }
    if (protocol === 'sftp' && !existing && [1, 2].includes(direct.access(d).saved.ssh)) {
      throw new Error('Forget your saved SSH sign-in before using different credentials for SFTP.');
    }
    if (ssh && port !== access.ports.ssh) await direct.change(d, { ssh: port });
    if (rdp)
      try {
        localStorage.setItem('_next-direct-rdp', JSON.stringify(prefs));
      } catch {
        /* private browsing */
      }
    if (mounted.current)
      done({
        ...prefs,
        port,
        method,
        username: existing ? '' : username,
        password: method === 'Password' ? password : '',
        domain: existing ? '' : domain,
        key: content,
        keypass: privateKey || method === 'Saved key' ? keypass : '',
        keep: !existing && remember ? (privateKey && rememberPhrase ? 2 : 1) : 0,
        alternateShell,
        workingDir,
        viewOnly: viewOnly || current.viewOnly || (vnc && current.limited),
        auto: rdp && !viewOnly && !current.viewOnly && !current.limited && prefs.auto,
      });
  }
  const title = protocol.toUpperCase() + ' to ' + d.name;
  if (forget)
    return (
      <Dialog title="Forget saved credentials?" ok="Forget" danger onOk={submit}>
        <p>
          Remove your {ssh ? 'SSH and SFTP' : 'RDP'} sign-in for {d.name} from the server.
        </p>
      </Dialog>
    );
  return (
    <Dialog title={title} ok="Connect" onOk={submit}>
      <div className="direct-fields">
        {methods.length > 1 && (
          <Field label="Sign-in">
            <Select
              label="Sign-in"
              value={method}
              options={methods}
              onChange={v => {
                setMethod(v as Options['method']);
                keep(false);
                keepPhrase(false);
                setKey(undefined);
              }}
            />
          </Field>
        )}
        <Port label="Port" value={port} onChange={setPort} disabled={ssh && !access.edit} />
      </div>
      {ssh && port !== access.ports.ssh && <small>This changes the device port for SSH and SFTP.</small>}
      {existing && (
        <div className="direct-saved">
          <span>{['', 'Password', 'Key and passphrase', 'Private key'][saved]} stored on the server</span>
          {access.edit && (
            <Button kind="quiet" onClick={() => setForget(true)}>
              Forget
            </Button>
          )}
        </div>
      )}
      {automatic && <small>SFTP automatically uses your saved SSH sign-in.</small>}
      {!existing && (
        <>
          {rdp && (
            <Field label="Domain">
              <input
                maxLength={128}
                value={domain}
                onChange={e => changeDomain(e.target.value)}
                placeholder="Optional"
              />
            </Field>
          )}
          <Field label="Username">
            <input
              autoFocus={!vnc}
              required={!vnc}
              maxLength={ssh ? 64 : 128}
              value={username}
              onChange={e => user(e.target.value)}
              autoComplete="off"
              placeholder={vnc ? 'Optional' : ''}
            />
          </Field>
          {!privateKey && (
            <Field label="Password">
              <input
                type="password"
                required={ssh}
                maxLength={ssh ? 64 : 128}
                autoComplete="off"
                value={password}
                onChange={e => pass(e.target.value)}
                placeholder={vnc ? 'Leave blank if none' : ''}
              />
            </Field>
          )}
          {privateKey && (
            <Field label="Private key" hint="OpenSSH or RSA, under 8,000 bytes">
              <input type="file" className="direct-key" required onChange={e => setKey(e.target.files?.[0])} />
            </Field>
          )}
        </>
      )}
      {(privateKey || method === 'Saved key') && (
        <Field label="Key passphrase">
          <input
            type="password"
            autoComplete="off"
            maxLength={128}
            value={keypass}
            onChange={e => phrase(e.target.value)}
            placeholder="Leave blank for an unencrypted key"
          />
        </Field>
      )}
      {!existing && !vnc && access.remember && (
        <>
          <Toggle
            label={privateKey ? 'Remember username and key' : 'Remember credentials'}
            hint="Stored on the server for your account"
            value={remember}
            onChange={keep}
          />
          {privateKey && remember && (
            <Toggle label="Remember passphrase" value={rememberPhrase} onChange={keepPhrase} />
          )}
        </>
      )}
      {rdp && (
        <>
          <div className="direct-fields">
            <Field label="Display size">
              <Select
                label="Display size"
                options={sizes}
                value={prefs.size}
                onChange={size => setPrefs({ ...prefs, size })}
              />
            </Field>
            <Field label="Keyboard layout">
              <Select
                label="Keyboard layout"
                options={layouts}
                value={layouts[locales.indexOf(prefs.layout)]}
                onChange={l => setPrefs({ ...prefs, layout: locales[layouts.indexOf(l)] })}
              />
            </Field>
          </div>
          <details className="direct-more">
            <summary>Display and input</summary>
            {flags.map(([bit, label]) => (
              <Toggle
                key={bit}
                label={label}
                value={!!(prefs.flags & bit)}
                onChange={() => setPrefs({ ...prefs, flags: prefs.flags ^ bit })}
              />
            ))}
            {!locked && (
              <>
                <Toggle label="Swap mouse buttons" value={prefs.swap} onChange={swap => setPrefs({ ...prefs, swap })} />
                <Toggle
                  label="Reverse mouse wheel"
                  value={prefs.reverse}
                  onChange={reverse => setPrefs({ ...prefs, reverse })}
                />
                {!access.limited && navigator.clipboard && (
                  <Toggle
                    label="Automatic clipboard"
                    hint="Share clipboard text both ways while this viewer is active."
                    value={prefs.auto}
                    onChange={auto => setPrefs({ ...prefs, auto })}
                  />
                )}
              </>
            )}
          </details>
          <details className="direct-more">
            <summary>Startup program</summary>
            <Field label="Alternate shell">
              <input maxLength={2048} value={alternateShell} onChange={e => shell(e.target.value)} />
            </Field>
            <Field label="Working directory">
              <input maxLength={2048} value={workingDir} onChange={e => dir(e.target.value)} />
            </Field>
          </details>
        </>
      )}
      {!ssh &&
        (locked ? (
          <small>Your access is view only.</small>
        ) : (
          <Toggle label="View only" value={viewOnly} onChange={view} />
        ))}
    </Dialog>
  );
}
