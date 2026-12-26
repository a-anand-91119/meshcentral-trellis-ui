import { useEffect, useRef, useState, type ReactNode } from 'react';
import { plural } from '../../format.ts';
import { FULL, useRaw } from '../../live/core.ts';
import { go, toast } from '../../store.ts';
import { CopyLine, Dialog, Field, Segmented, Tabs, Tag, Toggle } from '../../ui/kit.tsx';
import {
  amtComputers,
  amtHosts,
  amtPassword,
  amtPasswordHint,
  has,
  inviteAgents,
  installTypes,
  kvmModels,
  mailOk,
  type Found,
  type GroupInfo,
  type Kind,
} from './api.ts';
import { Act, Choice, done, fail, FileRow, saveFile, Tick } from './bits.tsx';
import * as links from './links.ts';
import { groups } from './service.ts';

/* Everything that brings devices into a group, in one dialog. What it offers depends on the kind of group and on the server. */
export type AddTab = 'install' | 'link' | 'mail' | 'hand' | 'scan' | 'import' | 'setup' | 'bin' | 'local';
interface Pane {
  g: GroupInfo;
  frame: {
    switched: boolean;
    all: GroupInfo[];
    pick: (id: string) => void;
    tabs: { id: AddTab; label: string }[];
    tab: AddTab;
    go: (t: AddTab) => void;
  };
}

/** Whether this account may download MeshCmd and Router. */
export const toolsAllowed = () => groups.options().tools;
/** Every way has the rights the server asks for. Enrolling an agent needs either right, importing a whole file needs the right to edit the group. */
export function tabsFor(g: GroupInfo): { id: AddTab; label: string }[] {
  const o = groups.options(),
    edit = has(g, 'editGroup'),
    manage = has(g, 'manageDevices'),
    either = edit || manage,
    agent = g.kind === 2 && either,
    near = g.kind === 1 && manage && !o.wanOnly,
    policy = g.policy?.type ?? 0;
  if (!o.newDevices) return [];
  const t: [AddTab, string, boolean][] = [
    ['install', 'Install the agent', agent],
    ['link', 'Invite by link', agent && !o.lanOnly],
    ['mail', 'Invite by email', agent && o.mail],
    ['hand', 'By address', near],
    ['scan', 'Scan the network', near],
    ['import', 'Import a list', (g.kind === 1 && edit) || near],
    ['setup', 'Setup command', g.kind === 1 && policy > 0 && either],
    ['bin', 'Setup file', g.kind < 3 && policy > 2 && either],
    ['local', 'By address', g.kind === 3 && manage],
  ];
  return t.filter(x => x[2]).map(([id, label]) => ({ id, label }));
}
/** Groups this account may add devices to, in at least one way. */
export const openGroups = () => groups.list().filter(g => tabsFor(g).length > 0);
/** `group` is an id. Without one the person starts at their first group. */
export function AddAgentDialog({ group, tab }: { group?: string; tab?: AddTab }) {
  const all = useRaw(openGroups),
    [id, setId] = useState(() => group ?? all[0]?.id),
    [want, setWant] = useState<AddTab | undefined>(tab),
    g = all.find(x => x.id === id),
    named = useRaw(() => (id ? groups.info(id)?.name : undefined));
  // Changing the tab replaces the dialog, and the browser then forgets which button opened it.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(
    () => () => {
      if (document.activeElement === document.body && opener?.isConnected) opener.focus();
    },
    [opener],
  );
  // Another group is never chosen in place of the one that was asked for: devices would end up in the wrong group.
  if (!g)
    return (
      <Dialog title="Add devices">
        <p>
          {!id
            ? 'You may not add devices to any group.'
            : named
              ? `You may not add devices to ${named}.`
              : 'This device group is no longer available.'}
          {(!id || named) && ' Ask an administrator for the right to manage devices.'}
        </p>
      </Dialog>
    );
  const tabs = tabsFor(g),
    at = tabs.find(t => t.id === want)?.id ?? tabs[0].id,
    frame = { switched: want !== tab, all, pick: setId, tabs, tab: at, go: setWant },
    View = panes[at];
  return <View key={g.id} g={g} frame={frame} />;
}
function Frame({
  g,
  frame,
  children,
  ok,
  onOk,
}: Pane & { children: ReactNode; ok?: string; onOk?: () => Promise<unknown> }) {
  const strip = useRef<HTMLDivElement>(null);
  // Each way of adding is a dialog of its own, so the focus has to follow the tab that was chosen.
  useEffect(() => {
    if (frame.switched) strip.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
    strip.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);
  return (
    <Dialog wide title={`Add devices to ${g.name}`} ok={ok} onOk={onOk}>
      {frame.all.length > 1 && (
        <Choice label="Device group" value={g.id} onChange={frame.pick} options={frame.all.map(x => [x.id, x.name])} />
      )}
      {frame.tabs.length > 1 && (
        <div ref={strip} className="groups-tabs">
          <Tabs label="Ways to add devices" value={frame.tab} onChange={t => frame.go(t as AddTab)} tabs={frame.tabs} />
        </div>
      )}
      {children}
    </Dialog>
  );
}

/* Installing the agent */
const systems = [
  ['windows', 'Windows'],
  ['linux', 'Linux and BSD'],
  ['mac', 'macOS'],
  ['phone', 'Android and iOS'],
  ['assistant', 'MeshCentral Assistant'],
  ['single', 'Single file for Linux, BSD and macOS'],
  ['tool', 'MeshCmd command line tool'],
] as const;
type System = (typeof systems)[number][0];
function Install({ g, frame }: Pane) {
  const o = groups.options(),
    p = groups.place(),
    [os, setOs] = useState<System>('windows'),
    [gone, setGone] = useState(false),
    removable = os === 'windows' || os === 'linux' || os === 'mac',
    off = removable && gone;
  const body = {
    windows: <Windows p={p} id={g.id} off={off} debug={o.debug} />,
    linux: <Linux p={p} id={g.id} off={off} />,
    mac: <Mac p={p} id={g.id} off={off} />,
    phone: <Phone p={p} id={g.id} />,
    assistant: <Assistant p={p} id={g.id} />,
    single: <Single p={p} id={g.id} />,
    tool: <MeshCmd />,
  }[os];
  return (
    <Frame g={g} frame={frame}>
      <div className="two">
        <Choice
          label="System"
          value={os}
          onChange={setOs}
          options={systems.filter(([s]) => (s !== 'phone' || !o.lanOnly) && (s !== 'tool' || o.tools))}
        />
        {removable && (
          <div className="field">
            <span>What to do</span>
            <Segmented
              label="What to do"
              value={gone ? 'off' : 'on'}
              onChange={v => setGone(v === 'off')}
              options={[
                { id: 'on', label: 'Install' },
                { id: 'off', label: 'Uninstall' },
              ]}
            />
          </div>
        )}
      </div>
      {body}
    </Frame>
  );
}
type S = { p: links.Place; id: string; off?: boolean };
function Windows({ p, id, off, debug }: S & { debug: boolean }) {
  const [flags, setFlags] = useState(0),
    [ask, setAsk] = useState(false),
    [skip, setSkip] = useState(false);
  if (off)
    return (
      <>
        <p>
          Open the settings of the device, find Mesh Agent in the list of programs and uninstall it. You can also run
          the installer again and choose Uninstall.
        </p>
        <Files list={links.windowsAgents.map(([a, l]) => [l, links.windowsAgent(p, id, a)])} />
      </>
    );
  return (
    <>
      <Choice
        label="Installation"
        value={flags}
        onChange={setFlags}
        options={installTypes}
        hint={
          [
            'Runs as a service from startup, and can also be used once without installing.',
            'Can only be used once without installing. Nobody can connect after it is closed.',
            'Runs as a service from startup.',
          ][flags]
        }
      />
      <p>Download the installer and run it on the device. It is already set up for this group.</p>
      <Files list={links.windowsAgents.map(([a, l]) => [l, links.windowsAgent(p, id, a, flags)])} />
      <h3>Or use PowerShell</h3>
      <p className="muted">Run this on the device. For a background installation, run it as administrator.</p>
      <CopyLine text={links.powershell(p, id, flags, ask, skip)} />
      <div className="groups-ticks">
        <Tick label="Ask on the device whether to install or only connect" value={ask} onChange={setAsk} />
        <Tick label="Do not check the server's certificate" value={skip} onChange={setSkip} />
      </div>
      {skip && (
        <p className="muted">
          Only for a server with a certificate the device does not trust. Somebody on the network could then replace the
          installer.
        </p>
      )}
      {debug && <Files list={[['Settings file (.msh)', links.settingsFile(p, id, flags)]]} />}
    </>
  );
}
const Linux = ({ p, id, off }: S) => (
  <>
    <p>
      {off
        ? 'Run this on the device to remove the agent.'
        : 'Run this on the device. It finds out which agent the system needs.'}
    </p>
    <CopyLine text={links.shell(p, id, off)} />
    <p className="muted">
      On BSD, run this first: <code>pkg install wget sudo bash</code>
    </p>
  </>
);
const Mac = ({ p, id, off }: S) =>
  off ? (
    <>
      <p>Download this file, unzip it and open Uninstall.command.</p>
      <Files list={[['macOS universal', links.macAgent(p, id, 10005)]]} />
    </>
  ) : (
    <>
      <p>Download the package, unzip it and open the installer.</p>
      <Files list={links.macAgents.map(([a, l]) => [l, links.macAgent(p, id, a)])} />
    </>
  );
function Phone({ p, id }: S) {
  const code = links.phoneCode(p, id),
    stores = [
      ['Google Play', 'https://play.google.com/store/apps/details?id=com.meshcentral.agent2'],
      ['Amazon Appstore', 'https://www.amazon.co.uk/gp/product/B097Z4Q7SK/'],
      ['Apple App Store', 'https://apps.apple.com/app/id6757406184'],
    ];
  return (
    <>
      <p>Install the MeshCentral app on the phone, then scan this code with it.</p>
      <div className="groups-phone">
        <Qr text={code} />
        <div className="stack">
          <div className="row">
            {stores.map(([n, to]) => (
              <a key={n} className="btn plain" href={to} target="_blank" rel="noreferrer noopener">
                {n}
              </a>
            ))}
          </div>
          <Files list={[['Android app (APK)', links.androidAgent(p, id)]]} />
          <p className="muted">
            Without a camera, open <a href={code}>this link</a> on the phone, or paste the code into the app.
          </p>
        </div>
      </div>
      <CopyLine text={code} />
    </>
  );
}
function Qr({ text }: { text: string }) {
  const [cells, setCells] = useState<boolean[][]>(),
    [bad, setBad] = useState('');
  useEffect(() => {
    let on = true;
    groups.qr(text).then(
      c => {
        if (on) setCells(c);
      },
      (e: Error) => {
        if (on) setBad(e.message);
      },
    );
    return () => {
      on = false;
    };
  }, [text]);
  if (bad)
    return (
      <p className="failed" role="alert">
        {bad}
      </p>
    );
  if (!cells)
    return (
      <div className="groups-qr">
        <span className="spinner" />
      </div>
    );
  return (
    <svg
      className="groups-qr"
      viewBox={`-3 -3 ${cells.length + 6} ${cells.length + 6}`}
      role="img"
      aria-label="Code for the phone app"
      shapeRendering="crispEdges"
    >
      <path fill="#000" d={cells.flatMap((r, y) => r.flatMap((c, x) => (c ? [`M${x} ${y}h1v1h-1z`] : []))).join('')} />
    </svg>
  );
}
function Assistant({ p, id }: S) {
  const [how, setHow] = useState(0);
  return (
    <>
      <p>A small Windows program for the person at the device. They see when somebody connects and can ask for help.</p>
      <Choice
        label="How it connects"
        value={how}
        onChange={setHow}
        options={[
          [0, 'In the system tray, connects when the user asks'],
          [1, 'In the system tray, always connected'],
          [4, 'In the system tray, shows what the installed agent does'],
          [2, 'In a window, connects when the user asks'],
          [3, 'In a window, always connected'],
        ]}
      />
      <Files list={[['MeshCentral Assistant', links.assistant(p, id, how)]]} />
    </>
  );
}
function Single({ p, id }: S) {
  const [flags, setFlags] = useState(0),
    [system, setSystem] = useState(6),
    mac = [10005, 16, 29].includes(system);
  return (
    <>
      <p>
        One file that already holds the settings of this group. For systems without a desktop, or where the script does
        not work.
      </p>
      <div className="two">
        <Choice label="System" value={system} onChange={setSystem} options={links.singleFile} />
        <Choice label="Installation" value={flags} onChange={setFlags} options={installTypes} />
      </div>
      <Files list={[[links.singleFile.find(s => s[0] === system)![1], links.installer(p, id, system, flags)]]} />
      <h3>Or on the command line</h3>
      <CopyLine text={links.installerCommand(p, id, system, flags)} />
      <p className="muted">
        Then make it a program and start it: <code>chmod +x meshagent</code>
        {mac && (
          <>
            . macOS may also need <code>xattr -r -d com.apple.quarantine meshagent</code>
          </>
        )}
      </p>
    </>
  );
}
const Files = ({ list }: { list: [string, links.Link][] }) => (
  <div>
    {list.map(([l, link]) => (
      <FileRow key={l} label={l} link={link} />
    ))}
  </div>
);
function MeshCmd() {
  const p = groups.place(),
    [system, setSystem] = useState(4);
  return (
    <>
      <p>MeshCmd is a command line tool for Intel AMT and for forwarding ports to devices.</p>
      <Choice label="System" value={system} onChange={setSystem} options={links.toolSystems} />
      <Files
        list={[
          [`MeshCmd for ${links.toolSystems.find(s => s[0] === system)![1]}`, links.meshCmd(p, system)],
          ['Settings (meshaction.txt)', links.meshAction(p)],
        ]}
      />
      <p className="muted">
        Put both files in one folder and run <code>meshcmd</code>. The settings hold no password.
      </p>
    </>
  );
}
/** MeshCmd on its own, with general settings. The device page has one for a single device. */
export const MeshCmdDialog = () => (
  <Dialog title="MeshCmd">
    <MeshCmd />
  </Dialog>
);

/* Invitations */
const lasts: [number, string][] = [
  [1, '1 hour'],
  [8, '8 hours'],
  [24, '1 day'],
  [168, '1 week'],
  [720, '1 month'],
  [0, 'Forever'],
];
function InviteLink(f: Pane) {
  const [hours, setHours] = useState(8),
    [agents, setAgents] = useState(0),
    [flags, setFlags] = useState(0),
    [url, setUrl] = useState(''),
    change =
      <T,>(set: (v: T) => void) =>
      (v: T) => {
        set(v);
        setUrl('');
      };
  return (
    <Frame
      {...f}
      ok="Make link"
      onOk={() =>
        groups.invite(f.g.id, { hours, agents, flags: agents < 2 ? flags : 0 }).then(u => {
          setUrl(u);
          return false;
        })
      }
    >
      <p>The link opens a public page with the installer for this group. Nobody needs an account to use it.</p>
      <div className="two">
        <Choice label="Works for" value={hours} onChange={change(setHours)} options={lasts} />
        <Choice label="Systems" value={agents} onChange={change(setAgents)} options={inviteAgents} />
        {agents < 2 && <Choice label="Installation" value={flags} onChange={change(setFlags)} options={installTypes} />}
      </div>
      {url && (
        <div role="status">
          <CopyLine text={url} />
        </div>
      )}
    </Frame>
  );
}
function InviteMail(f: Pane) {
  const [email, setEmail] = useState(''),
    [name, setName] = useState(''),
    [os, setOs] = useState(groups.options().lanOnly ? 0 : 4),
    [hours, setHours] = useState(24),
    [flags, setFlags] = useState(0),
    [message, setMessage] = useState('');
  return (
    <Frame
      {...f}
      ok="Send"
      onOk={async () =>
        mailOk(email.trim())
          ? done(
              groups.inviteByMail(f.g.id, {
                email: email.trim(),
                name: name.trim(),
                os,
                flags: os < 2 ? flags : 0,
                hours,
                message: message.trim(),
              }),
              'Invitation handed to the mail server',
            )
          : fail('Enter a complete email address.')
      }
    >
      <div className="two groups-pair">
        <Field label="Email">
          <input
            type="email"
            maxLength={256}
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </Field>
        <Field label="Name (optional)">
          <input maxLength={64} value={name} onChange={e => setName(e.target.value)} />
        </Field>
        <Choice
          label="What to send"
          value={os}
          onChange={setOs}
          options={
            [
              [4, 'A link to the installation page'],
              [0, 'Installers for all systems'],
              [1, 'Windows'],
              [3, 'macOS'],
              [2, 'Linux'],
              [5, 'MeshCentral Assistant'],
            ].filter(([v]) => v !== 4 || !groups.options().lanOnly) as [number, string][]
          }
        />
        {os === 4 && <Choice label="Works for" value={hours} onChange={setHours} options={lasts} />}
        {os < 2 && <Choice label="Installation" value={flags} onChange={setFlags} options={installTypes} />}
      </div>
      <Field label="Message (optional)">
        <textarea rows={3} maxLength={1024} value={message} onChange={e => setMessage(e.target.value)} />
      </Field>
    </Frame>
  );
}

/* Intel AMT without an agent */
function AmtByHand(f: Pane) {
  const [d, setD] = useState({ name: '', host: '', user: '', pass: '', tls: false }),
    put = (p: Partial<typeof d>) => setD({ ...d, ...p });
  const save = async () => {
    if (!d.name.trim()) fail('Give the device a name.');
    if (!amtPassword(d.pass)) fail(`The password needs ${amtPasswordHint}.`);
    return done(
      groups.addAmt(f.g.id, { ...d, name: d.name.trim(), host: d.host.trim(), user: d.user.trim() || 'admin' }),
      'Device added',
    );
  };
  return (
    <Frame {...f} ok="Add" onOk={save}>
      <div className="two groups-pair">
        <Field label="Name">
          <input maxLength={32} value={d.name} onChange={e => put({ name: e.target.value })} />
        </Field>
        <Field label="Hostname or address" hint="Empty: same as the name">
          <input maxLength={256} value={d.host} onChange={e => put({ host: e.target.value })} />
        </Field>
        <Field label="Intel AMT username">
          <input
            maxLength={16}
            autoComplete="off"
            placeholder="admin"
            value={d.user}
            onChange={e => put({ user: e.target.value })}
          />
        </Field>
        <Field label="Intel AMT password" hint={amtPasswordHint}>
          <input
            type="password"
            maxLength={16}
            autoComplete="new-password"
            value={d.pass}
            onChange={e => put({ pass: e.target.value })}
          />
        </Field>
      </div>
      <Toggle label="Connect with TLS" value={d.tls} onChange={tls => put({ tls })} />
    </Frame>
  );
}
const shortName = (f: Found) => {
  const n = f.name === f.host ? f.name : f.name.split('.')[0];
  return n[0].toUpperCase() + n.slice(1);
};
function Scan(f: Pane) {
  const [range, setRange] = useState(''),
    [found, setFound] = useState<Found[] | null>(),
    [picked, setPicked] = useState<string[]>([]),
    flip = (h: string) => setPicked(p => (p.includes(h) ? p.filter(x => x !== h) : [...p, h]));
  const scan = async () => {
    if (!range.trim()) fail('Enter an address or a range.');
    setFound(undefined);
    setPicked([]);
    setFound(await groups.scan(range.trim()));
  };
  const add = async () => {
    if (!picked.length) fail('Choose at least one device.');
    for (const h of picked) {
      const d = found!.find(x => x.host === h)!;
      await groups.addAmt(f.g.id, { name: shortName(d), host: d.name, user: '', pass: '', tls: d.tls });
    }
    toast(`${plural(picked.length, 'device')} added`, 'ok');
  };
  return (
    <Frame
      {...f}
      ok={found?.length ? `Add ${picked.length || ''}`.trim() : 'Scan'}
      onOk={found?.length ? add : () => scan().then(() => false)}
    >
      <Field label="Addresses" hint="For example 192.168.0.100, 192.168.1.0/24 or 192.168.0.1-192.168.0.100">
        <input
          value={range}
          onChange={e => {
            setRange(e.target.value);
            setFound(undefined);
          }}
          placeholder="192.168.1.0/24"
        />
      </Field>
      <p className="muted">The server looks for Intel AMT on its own network. This takes a few seconds.</p>
      {found === null && (
        <p className="failed" role="alert">
          The server cannot scan these addresses. A range may hold at most 32,768.
        </p>
      )}
      {found && !found.length && <p role="status">No Intel AMT devices answered.</p>}
      {!!found?.length && (
        <>
          <Tick
            label={<b>{plural(found.length, 'device')} found</b>}
            value={picked.length === found.length}
            onChange={v => setPicked(v ? found.map(x => x.host) : [])}
          />
          <div className="groups-list" role="group" aria-label="Devices found">
            {found.map(d => (
              <label key={d.host}>
                <input type="checkbox" checked={picked.includes(d.host)} onChange={() => flip(d.host)} />
                <span className="grow">
                  <b>{d.name}</b>{' '}
                  <small className="muted">
                    {[d.name !== d.host && d.host, d.version && `version ${d.version}`].filter(Boolean).join(', ')}
                  </small>
                </span>
                {d.tls && <Tag>TLS</Tag>}
                {d.active ? <Tag tone="ok">Activated</Tag> : <Tag>Not activated</Tag>}
              </label>
            ))}
          </div>
          <Act kind="quiet" run={scan}>
            Scan again
          </Act>
        </>
      )}
    </Frame>
  );
}
function Import(f: Pane) {
  const bulk = has(f.g, 'editGroup'),
    hostsIn = (x: unknown) => (bulk ? amtHosts(x) : amtComputers(x).map(c => String(c.host))),
    [file, setFile] = useState<unknown>(),
    [bad, setBad] = useState(''),
    [turn, setTurn] = useState(0),
    hosts = file ? hostsIn(file) : [];
  const read = async (x?: File) => {
    setFile(undefined);
    setBad('');
    if (!x) return;
    try {
      const j = JSON.parse(await x.text());
      if (hostsIn(j).length) setFile(j);
      else
        setBad(
          bulk || !amtHosts(j).length
            ? 'No devices were found in this file.'
            : 'You can import lists from MeshCommander here. Other lists need the right to edit the group.',
        );
    } catch {
      setBad('This is not a JSON file.');
    }
  };
  const save = async () => {
    if (!file) fail('Choose a file first.');
    const { added, missing } = await groups.importAmt(f.g.id, file, bulk);
    // The server adds a device again when the same list is sent twice, so the file has to be chosen anew.
    if (missing.length) {
      setFile(undefined);
      setTurn(turn + 1);
      fail(
        `${plural(added, 'device')} added. Not added: ${missing.join(', ')}. Add these by themselves, the whole list would add the others twice.`,
      );
    }
    toast(`${plural(added, 'device')} added`, 'ok');
  };
  return (
    <Frame {...f} ok="Import" onOk={save}>
      <p>
        {bulk ? (
          <>
            Reads device lists from MeshCommander, from Intel's migration tool, and simple JSON lists such as{' '}
            <code>
              [{'{'}"fqdn": "pc1.example.com"{'}'}]
            </code>
            .
          </>
        ) : (
          'Reads device lists from MeshCommander.'
        )}
      </p>
      <Field label="File">
        <input key={turn} type="file" accept=".json,application/json" onChange={e => void read(e.target.files?.[0])} />
      </Field>
      {bad && (
        <p className="failed" role="alert">
          {bad}
        </p>
      )}
      {hosts.length > 0 && (
        <p role="status">
          {plural(hosts.length, 'device')}:{' '}
          <span className="muted">
            {hosts.slice(0, 12).join(', ')}
            {hosts.length > 12 && ` and ${hosts.length - 12} more`}
          </span>
        </p>
      )}
    </Frame>
  );
}
const DomainList = () => {
  const n = groups.options().acmNames;
  return n.length ? (
    <p className="muted">Admin control mode works on networks with one of these domain names: {n.join(', ')}</p>
  ) : null;
};
const Setup = (f: Pane) => (
  <Frame {...f}>
    <p>
      Run this command on the device, as administrator, in the folder with <code>meshcmd</code>. It adds the device and
      activates Intel AMT the way the policy of this group says. Repeat it from time to time to keep the device up to
      date.
    </p>
    <CopyLine text={links.amtSetup(groups.place(), f.g.id)} />
    <DomainList />
    {groups.options().tools && <MeshCmd />}
  </Frame>
);
function SetupFile(f: Pane) {
  const [old, setOld] = useState('admin'),
    [pass, setPass] = useState(''),
    [again, setAgain] = useState(''),
    [bare, setBare] = useState(false),
    can = f.g.kind === 1 && groups.options().bareMetal === f.g.id;
  const save = async () => {
    if (old !== 'admin' && !amtPassword(old))
      fail('The current password is "admin" on a new device, or one that follows the rules.');
    if (!amtPassword(pass)) fail(`The new password needs ${amtPasswordHint}.`);
    if (pass !== again) fail('The two new passwords are not the same.');
    saveFile('setup.bin', await groups.setupBin(old, pass, can && bare));
    return false;
  };
  return (
    <Frame {...f} ok="Download setup.bin" onOk={save}>
      <p>
        Put the file on an empty USB stick (FAT32) and start the device from it. It sets the password of the management
        engine (MEBx) and lets this server activate Intel AMT in admin control mode.
      </p>
      <Field label="Current MEBx password" hint={'"admin" on a new device'}>
        <input autoComplete="off" maxLength={16} value={old} onChange={e => setOld(e.target.value)} />
      </Field>
      <div className="two">
        <Field label="New MEBx password" hint={amtPasswordHint}>
          <input
            type="password"
            autoComplete="new-password"
            maxLength={16}
            value={pass}
            onChange={e => setPass(e.target.value)}
          />
        </Field>
        <Field label="New password again">
          <input
            type="password"
            autoComplete="new-password"
            maxLength={16}
            value={again}
            onChange={e => setAgain(e.target.value)}
          />
        </Field>
      </div>
      {can && (
        <Tick
          label="For devices without an operating system, activated over the network"
          value={bare}
          onChange={setBare}
        />
      )}
      <DomainList />
    </Frame>
  );
}

/* Devices on the server's own network, without an agent */
function Local(f: Pane) {
  const [name, setName] = useState(''),
    [host, setHost] = useState(''),
    [type, setType] = useState(4);
  return (
    <Frame
      {...f}
      ok="Add"
      onOk={async () =>
        name.trim()
          ? done(groups.addLocal(f.g.id, { name: name.trim(), host: host.trim(), type }), 'Device added')
          : fail('Give the device a name.')
      }
    >
      <div className="two">
        <Field label="Name">
          <input maxLength={32} value={name} onChange={e => setName(e.target.value)} />
        </Field>
        <Field label="Hostname or address" hint="Empty: same as the name">
          <input maxLength={256} value={host} onChange={e => setHost(e.target.value)} />
        </Field>
        <Choice
          label="System"
          value={type}
          onChange={setType}
          options={[
            [4, 'Windows (RDP)'],
            [6, 'Linux (SSH, SCP, VNC)'],
            [29, 'macOS (SSH, SCP, VNC)'],
          ]}
        />
      </div>
      <p className="muted">
        {f.g.relay
          ? 'The relay device has to reach it at this address.'
          : 'The server has to reach it at this address.'}
      </p>
    </Frame>
  );
}
const panes: Record<AddTab, (p: Pane) => ReactNode> = {
  install: Install,
  link: InviteLink,
  mail: InviteMail,
  hand: AmtByHand,
  scan: Scan,
  import: Import,
  setup: Setup,
  bin: SetupFile,
  local: Local,
};

/* New group */
const about: Record<Kind, string> = {
  2: 'For computers and phones with the agent installed.',
  1: 'For computers managed through Intel AMT, without an agent.',
  3: 'For devices without an agent that are reached with RDP, SSH or VNC.',
  4: 'For the ports of an IP-KVM or a network power switch.',
};
export function AddGroupDialog() {
  const o = groups.options(),
    relays = useRaw(() => (o.lanOnly ? [] : groups.relays())),
    [kind, setKind] = useState<Kind>(2),
    [name, setName] = useState(''),
    [desc, setDesc] = useState(''),
    [through, setThrough] = useState(''),
    [kvm, setKvm] = useState({ model: 1, host: '', user: '', pass: '' });
  if (!o.newGroups || o.blocked)
    return (
      <Dialog title="New device group">
        <p>{o.newGroups ? o.blocked : 'You may not make device groups.'}</p>
      </Dialog>
    );
  const direct = !o.wanOnly,
    relay = through || (direct ? '' : (relays[0]?.id ?? ''));
  const save = async () => {
    if (!name.trim()) fail('Give the group a name.');
    if (kind === 4 && !(kvm.host.trim() && kvm.user.trim() && kvm.pass))
      fail('Enter the address, username and password of the IP-KVM or power switch.');
    const id = await groups.create({
      name: name.trim(),
      desc: desc.trim(),
      kind,
      relay: kind > 2 && relay ? relay : undefined,
      kvm: kind === 4 ? { ...kvm, host: kvm.host.trim(), user: kvm.user.trim() } : undefined,
    });
    toast('Group created', 'ok');
    go(`group-${id}`);
  };
  return (
    <Dialog title="New device group" ok="Create" onOk={save}>
      <Field label="Name">
        <input autoFocus maxLength={128} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Choice
        label="Kind of devices"
        value={kind}
        onChange={setKind}
        hint={about[kind]}
        options={(
          [
            [2, 'With the agent'],
            [1, 'Intel AMT only, no agent'],
            [3, 'Local devices, no agent'],
            [4, 'IP-KVM or power switch'],
          ] as [Kind, string][]
        ).filter(([k]) => k < 3 || ((k === 3 || o.kvm) && (!o.wanOnly || relays.length > 0)))}
      />
      {kind > 2 &&
        (relays.length > 0 ? (
          <Choice
            label="Reached by"
            value={relay}
            onChange={setThrough}
            options={[
              ...(direct ? [['', 'This server, on its own network'] as const] : []),
              ...relays.map(d => [d.id, `Agent on ${d.name}, ${d.group}`] as const),
            ]}
          />
        ) : (
          <p className="muted">The server reaches these devices on its own network.</p>
        ))}
      {kind === 4 && (
        <>
          <Choice
            label="Model"
            value={kvm.model}
            onChange={model => setKvm({ ...kvm, model })}
            options={Object.entries(kvmModels).map(([k, v]) => [Number(k), v])}
          />
          <Field label="Hostname or address">
            <input maxLength={128} value={kvm.host} onChange={e => setKvm({ ...kvm, host: e.target.value })} />
          </Field>
          <div className="two">
            <Field label="Username">
              <input
                maxLength={128}
                autoComplete="off"
                value={kvm.user}
                onChange={e => setKvm({ ...kvm, user: e.target.value })}
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                maxLength={128}
                autoComplete="new-password"
                value={kvm.pass}
                onChange={e => setKvm({ ...kvm, pass: e.target.value })}
              />
            </Field>
          </div>
        </>
      )}
      <Field label="Description (optional)">
        <textarea rows={2} maxLength={1024} value={desc} onChange={e => setDesc(e.target.value)} />
      </Field>
    </Dialog>
  );
}
export const fullRights = (g: GroupInfo) => g.rights === FULL;
