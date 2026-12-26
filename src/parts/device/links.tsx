import { useState } from 'react';
import { Download } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { toast } from '../../store.ts';
import { Button, CopyLine, Dialog, Field } from '../../ui/kit.tsx';
import { toolSystems } from '../groups/links.ts';
import type { MqttLogin } from './api.ts';
import { Choice, fail, follow, openLater } from './bits.tsx';
import { device } from './index.ts';

/* Ways to reach something on the device, or behind it, from this computer. */
const number = (t: string, what = 'The port') => {
  const n = Number(t);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : fail(`${what} is a number from 1 to 65535`);
};

export const openWeb = (id: string, secure: boolean) =>
  openLater(device.webPage(id, { https: secure, port: device.info(id)!.web[secure ? 'https' : 'http'] })).catch(
    (e: Error) => toast(e.message, 'bad'),
  );
export function WebPageDialog({ d }: { d: Device }) {
  const web = device.info(d.id)!.web,
    [secure, setSecure] = useState(false),
    [port, setPort] = useState(String(web.http)),
    [host, setHost] = useState('');
  return (
    <Dialog
      title="Open a web page"
      ok="Open"
      onOk={async () => {
        const h = host.trim();
        if (h && !/^[A-Za-z0-9.:_-]+$/.test(h)) fail('Enter only a host name or an IP address');
        await openLater(device.webPage(d.id, { https: secure, port: number(port), host: h || undefined }));
      }}
    >
      <p className="muted">
        Opens a page served by {d.name}, or by a machine on its network, in a new tab. The traffic goes through this
        server.
      </p>
      <div className="two">
        <Choice
          label="Kind"
          value={secure ? 1 : 0}
          onChange={v => {
            setSecure(v === 1);
            setPort(String(v ? web.https : web.http));
          }}
          options={[
            [0, 'HTTP'],
            [1, 'HTTPS'],
          ]}
        />
        <Field label="Port">
          <input inputMode="numeric" value={port} onChange={e => setPort(e.target.value)} />
        </Field>
      </div>
      <Field label="Another machine" hint="Leave empty for the device itself">
        <input value={host} onChange={e => setHost(e.target.value)} placeholder="Host name or IP address" />
      </Field>
    </Dialog>
  );
}

export const openRouter = (id: string, l: { protocol: number; port: number; host?: string; localPort?: number }) =>
  device.router(id, { label: '', ...l }).then(
    url => {
      follow(url);
      toast('Opening MeshCentral Router. Install it first if nothing happens.');
    },
    (e: Error) => toast(e.message, 'bad'),
  );
export function RouterDialog({ d }: { d: Device }) {
  const links = device.routerLinks(d.id),
    all: [number, string, number][] = [
      ...(d.os === 'windows' ? [[3, 'Remote Desktop', 3389] as [number, string, number]] : []),
      [4, 'SSH, with PuTTY', 22],
      [5, 'SCP, with WinSCP', 22],
      [1, 'HTTP', 80],
      [2, 'HTTPS', 443],
      [6, 'Desktop in the router', 0],
      [7, 'Files in the router', 0],
      [0, 'Any TCP port', 5900],
    ];
  const [app, setApp] = useState(0),
    [port, setPort] = useState('5900'),
    [host, setHost] = useState(''),
    [local, setLocal] = useState(''),
    kind = device.info(d.id)?.kind;
  return (
    <Dialog
      title="MeshCentral Router"
      ok="Open"
      onOk={async () => {
        const url = await device.router(d.id, {
          label: '',
          protocol: app,
          port: app > 5 ? 0 : number(port),
          host: host.trim() || undefined,
          localPort: local ? number(local, 'The port on this computer') : undefined,
        });
        follow(url);
      }}
    >
      <p className="muted">
        MeshCentral Router is a program for Windows and macOS. It connects a port on this computer to a port on the
        device, so other programs can use it.
      </p>
      {links.length > 0 && (
        <div className="row">
          {links.map((l, i) => (
            <Button key={i} onClick={() => void openRouter(d.id, l)}>
              {l.label}
            </Button>
          ))}
        </div>
      )}
      <div className="two">
        <Choice
          label="Use it for"
          value={app}
          onChange={a => {
            setApp(a);
            setPort(String(links.find(l => l.protocol === a)?.port ?? all.find(x => x[0] === a)![2]));
          }}
          options={all.filter(a => kind !== 3 || a[0] < 6).map(a => [a[0], a[1]] as const)}
        />
        {app < 6 && (
          <Field label="Port on the device">
            <input inputMode="numeric" value={port} onChange={e => setPort(e.target.value)} />
          </Field>
        )}
      </div>
      {app < 6 && (
        <div className="two">
          {kind !== 3 && (
            <Field label="Another machine" hint="Leave empty for the device itself">
              <input value={host} onChange={e => setHost(e.target.value)} placeholder="Host name or IP address" />
            </Field>
          )}
          <Field label="Port on this computer" hint="Leave empty for any free one">
            <input inputMode="numeric" value={local} onChange={e => setLocal(e.target.value)} />
          </Field>
        </div>
      )}
      <div className="row">
        <span className="muted">Install it</span>
        <Get href={device.tool('router-windows')}>For Windows</Get>
        <Get href={device.tool('router-mac')}>For macOS</Get>
      </div>
    </Dialog>
  );
}
const Get = ({ href, children }: { href?: string; children: string }) =>
  href ? (
    <a className="btn plain" href={href} download>
      <Download size={15} aria-hidden />
      {children}
    </a>
  ) : (
    <Button icon={Download} onClick={() => toast('Downloads work in the live version')}>
      {children}
    </Button>
  );

export function MeshCmdDialog({ d }: { d: Device }) {
  const [id, setId] = useState(4);
  return (
    <Dialog title="MeshCmd">
      <p className="muted">
        MeshCmd is a command line program that connects a port on this computer to this device. Download the program and
        the settings file into the same folder, then start the program there.
      </p>
      <Choice label="This computer runs" value={id} onChange={setId} options={toolSystems} />
      <div className="row">
        <Get href={device.tool(`meshcmd-${id}`)}>Program</Get>
        <Get href={device.tool('action', d.id)}>Settings for this device</Get>
      </div>
      <CopyLine text="meshcmd route --pass YourPassword" />
    </Dialog>
  );
}
export function MqttLoginDialog({ d }: { d: Device }) {
  const [login, setLogin] = useState<MqttLogin>(),
    words: [string, string][] = [
      ['wsUrl', 'WebSocket address'],
      ['mpsUrl', 'MQTT address'],
      ['user', 'Username'],
      ['pass', 'Password'],
      ['mpsCertHashSha384', 'Certificate hash, SHA384'],
      ['mpsCertHashSha1', 'Certificate hash, SHA1'],
    ];
  return (
    <Dialog
      title="MQTT sign-in"
      wide
      ok={login ? undefined : 'Create'}
      onOk={() =>
        device.mqttLogin(d.id).then(l => {
          setLogin(l);
          return false;
        })
      }
    >
      {!login ? (
        <p>
          This makes a user name and password a program can use to connect to the server over MQTT as {d.name}. Keep
          them safe.
        </p>
      ) : (
        <>
          {words
            .filter(([k]) => login[k])
            .map(([k, label]) => (
              <Field key={k} label={label}>
                <CopyLine text={String(login[k])} />
              </Field>
            ))}
          {login.wsTrustedCert === false && (
            <p className="muted">The WebSocket certificate of this server is not publicly trusted.</p>
          )}
        </>
      )}
    </Dialog>
  );
}
