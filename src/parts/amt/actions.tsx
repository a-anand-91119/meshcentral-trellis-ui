import { ImageFile } from './file.tsx';
import { useEffect, useState } from 'react';
import type { Device } from '../../data/types.ts';
import { get, openDialog, toast } from '../../store.ts';
import { Button, Dialog, Field, Select, Toggle, confirmFirst, type Item } from '../../ui/kit.tsx';
import { commands, targets, type Session } from './api.ts';
import { amt } from './service.ts';

export function AmtCredentialsDialog({ deviceId, resume }: { deviceId: string; resume?: () => void }) {
  const device = get().devices.find(x => x.id === deviceId);
  const access = device && amt.access(device);
  const [user, setUser] = useState<string>(access?.info.user || 'admin'),
    [pass, setPass] = useState('');
  const [tls, setTls] = useState(access?.info.tls === 1),
    [clear, setClear] = useState(false);
  if (!device || !access?.edit)
    return (
      <Dialog title="Intel AMT credentials">
        <p>{access?.manager ? 'The server manages these credentials.' : 'You cannot change these credentials.'}</p>
      </Dialog>
    );
  return (
    <Dialog
      title="Intel AMT credentials"
      danger={clear}
      ok={clear ? 'Remove' : 'Save'}
      onOk={async () => {
        if (
          !clear &&
          !(pass.length >= 8 && /\d/.test(pass) && /[A-Z]/.test(pass) && /[a-z]/.test(pass) && /\W/.test(pass))
        )
          throw Error('Use at least eight characters with uppercase and lowercase letters, a number and a symbol.');
        const requestedTls = clear || access.manager ? undefined : Number(tls);
        const changeTls = requestedTls != null && requestedTls !== (access.info.tls ?? 0);
        await amt.credentials(
          device,
          clear ? '' : user.trim() || 'admin',
          clear ? '' : pass,
          changeTls ? requestedTls : undefined,
        );
        toast(clear ? 'Credentials removed' : 'Credentials saved', 'ok');
        if (requestedTls != null && (amt.access(device).info.tls ?? 0) !== requestedTls) {
          toast(tls ? 'The server did not enable TLS.' : 'The server kept TLS enabled.', 'bad');
          if (tls) return; // Do not start an unencrypted session when TLS was requested.
        }
        if (!clear) resume?.();
      }}
    >
      <p>
        Use the firmware account for {device.name}. Changing the stored password does not change the device password.
      </p>
      {!clear && (
        <>
          <Field label="Username">
            <input
              autoComplete="off"
              maxLength={32}
              value={user}
              onChange={e => setUser(e.target.value)}
              placeholder="admin"
            />
          </Field>
          <Field label="Password">
            <input
              autoComplete="new-password"
              type="password"
              maxLength={32}
              required
              value={pass}
              onChange={e => setPass(e.target.value)}
            />
          </Field>
          {!access.manager && <Toggle label="Require TLS" value={tls} onChange={setTls} />}
        </>
      )}
      {access.info.user && <Toggle label="Remove stored credentials" value={clear} onChange={setClear} />}
    </Dialog>
  );
}

export function OneClickRecoveryDialog({ deviceId }: { deviceId: string }) {
  const d = get().devices.find(x => x.id === deviceId);
  const [mode, setMode] = useState('This computer'),
    [file, setFile] = useState<File | string>(),
    [paths, setPaths] = useState<string[]>(),
    [error, setError] = useState('');
  const server = mode === 'Server files';
  useEffect(() => {
    if (server) amt.recoveryFiles().then(setPaths, e => setError(e.message));
  }, [server]);
  if (!d || !amt.access(d).recovery)
    return <Dialog title="Recovery unavailable">Check device permissions and firmware version.</Dialog>;
  return (
    <Dialog
      title="One click recovery"
      danger
      ok="Start recovery"
      onOk={async () => {
        if (!file || !/\.efi$/i.test(typeof file === 'string' ? file : file.name)) throw Error('Choose an EFI image.');
        await amt.recover(d, file);
        toast('Recovery requested');
      }}
    >
      <p>{d.name} may restart immediately. Unsaved work may be lost. Use a trusted EFI boot image.</p>
      <Field label="Image location">
        <Select
          value={mode}
          options={['This computer', 'Server files']}
          onChange={v => {
            setMode(v);
            setFile(undefined);
          }}
        />
      </Field>
      {!server ? (
        <ImageFile label="EFI image" accept=".efi" value={file} choose={setFile} />
      ) : paths?.length ? (
        <Field label="EFI image">
          <Select
            value={String(file || 'Choose an image')}
            options={['Choose an image', ...paths]}
            onChange={setFile}
          />
        </Field>
      ) : (
        <p>{error || (paths ? 'No EFI images found.' : 'Loading images…')}</p>
      )}
    </Dialog>
  );
}
export const amtPowerItems = (d: Device): Item[] => {
  const a = amt.access(d);
  if (!a.path || a.info.state !== 2) return [];
  const power: Record<string, number> = {
    'Power on': 302,
    Reset: 310,
    'Power off': 308,
    'Reset to BIOS': 312,
    'Power on to BIOS': 311,
    'Reset to BIOS with SOL': 314,
    'Power on to BIOS with SOL': 313,
    'Reset to PXE': 316,
    'Power on to PXE': 315,
  };
  const items: Item[] = Object.entries(power)
    .filter(([, code]) => (code === 302 ? a.wake : a.reset))
    .map(([label, code]) => ({
      label: 'Intel AMT ' + label.toLowerCase(),
      run: () =>
        confirmFirst(
          label + '?',
          label,
          code === 302 ? 'Wake ' + d.name + ' through Intel AMT?' : d.name + ' may lose unsaved work.',
          async () => {
            amt.power(d, code);
            toast('Power action requested');
          },
        ),
    }));
  if (a.recovery)
    items.push({ label: 'One click recovery', run: () => openDialog(<OneClickRecoveryDialog deviceId={d.id} />) });
  return items;
};

export function PowerDialog({ d, session, refresh }: { d: Device; session: Session; refresh: () => void }) {
  const a = amt.access(d);
  const options = Object.keys(commands).filter(x => (x === 'Power on' ? a.wake : a.reset));
  const [action, setAction] = useState(options[0]),
    [target, setTarget] = useState(targets[0]),
    [sol, setSol] = useState(false),
    [url, setUrl] = useState('');
  const command = commands[action as keyof typeof commands],
    boot = a.reset && [2, 5, 10, 999].includes(command);
  return (
    <Dialog
      title="Power and boot"
      ok="Apply"
      danger={command !== 2}
      onOk={async () => {
        let link = '';
        if (boot && target === 'UEFI HTTPS') {
          const u = new URL(url);
          if (u.protocol !== 'https:' || u.username || u.password)
            throw Error('Enter an HTTPS URL without credentials.');
          link = u.href;
        }
        await session.change('power', { command, target: boot ? target : 'Default', sol: boot && sol, url: link });
        toast('Power command accepted', 'ok');
        refresh();
      }}
    >
      <p>Control {d.name} through the firmware. A reset or power loss can discard unsaved work.</p>
      <Field label="Command">
        <Select options={options} value={action} onChange={setAction} />
      </Field>
      {boot && (
        <>
          <Field label="Boot target">
            <Select
              options={targets.filter(t => t !== 'UEFI HTTPS' || parseInt(a.info.ver) >= 15)}
              value={target}
              onChange={setTarget}
            />
          </Field>
          {target === 'UEFI HTTPS' && (
            <Field label="HTTPS boot URL">
              <input
                type="text"
                inputMode="url"
                maxLength={2048}
                required
                value={url}
                onChange={e => setUrl(e.target.value)}
              />
            </Field>
          )}
          {target.startsWith('IDE-R') && <p>Keep the matching disk image attached during boot.</p>}
          {a.terminal && <Toggle label="Redirect serial output" value={sol} onChange={setSol} />}
        </>
      )}
    </Dialog>
  );
}

export function Consent({ session, done }: { session: Session; done?: () => void }) {
  const [code, setCode] = useState(''),
    [busy, setBusy] = useState(false);
  const run = async (action: 'start' | 'code' | 'cancel') => {
    setBusy(true);
    try {
      await session.change(action, { code });
      setCode('');
      toast(action === 'code' ? 'Code accepted' : action === 'start' ? 'Code requested' : 'Request canceled', 'ok');
      if (action === 'code') done?.();
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="amt-row">
      <Button disabled={busy} onClick={() => run('start')}>
        Request consent
      </Button>
      <input
        aria-label="Consent code"
        placeholder="6-digit code"
        inputMode="numeric"
        maxLength={6}
        value={code}
        onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
      />
      <Button disabled={busy || code.length !== 6} onClick={() => run('code')}>
        Send code
      </Button>
      <Button kind="quiet" disabled={busy} onClick={() => run('cancel')}>
        Cancel request
      </Button>
    </div>
  );
}
