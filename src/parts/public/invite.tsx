import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Apple,
  Check,
  Copy,
  Download,
  ExternalLink,
  LifeBuoy,
  Link2Off,
  LogIn,
  ServerOff,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { LIVE } from '../../mode.ts';
import { toast } from '../../store.ts';
import { copyText } from '../../ui/copy.ts';
import { Button, Field, OsIcon } from '../../ui/kit.tsx';
import { safeUrl, useBrand, useBrandName } from '../brand/brand.ts';
import { base } from '../../live/api.ts';
import { at, fileName, load, type Refused } from './invite/data.ts';
import * as l from './invite/links.ts';
import { here, type Here } from './invite/system.ts';
import { Qr } from './qr.tsx';
import { Loading, Note, Shell } from './shell.tsx';

const names: Record<l.System, string> = {
  windows: 'Windows',
  mac: 'Mac',
  linux: 'Linux and BSD',
  android: 'Android',
  ios: 'iPhone and iPad',
  assistant: 'Help on request',
};
const Icon = ({ s, size = 18 }: { s: l.System; size?: number }) =>
  s === 'windows' ? (
    <OsIcon os="windows" size={size} />
  ) : s === 'mac' ? (
    <Apple size={size} aria-hidden />
  ) : s === 'linux' ? (
    <Terminal size={size} aria-hidden />
  ) : s === 'assistant' ? (
    <LifeBuoy size={size} aria-hidden />
  ) : (
    <Smartphone size={size} aria-hidden />
  );

/** The page someone opens from an invitation. Made for people who have never done this before: one button, then what happens next. */
export function Invite() {
  const [v, setV] = useState<l.Invitation | Refused>(),
    [me, setMe] = useState<Here>(),
    [pick, setPick] = useState<l.System>();
  const read = () => {
    setV(undefined);
    void load().then(setV);
  };
  useEffect(() => {
    read();
    void here().then(setMe);
  }, []);
  if (!v || !me) return <Loading />;
  if (typeof v === 'string') return <Closed why={v} retry={read} />;
  const all = l.systems(v),
    mine = me.system && all.includes(me.system) ? me.system : undefined,
    on = pick ?? mine ?? all[0];
  return (
    <Shell title={v.group ? `${v.group}, set up remote support` : 'Set up remote support'} hide={v.hide}>
      <Intro v={v} />
      {!mine && !pick && all.length > 0 && <Elsewhere me={me} all={all} />}
      {on && (
        <section className="pub-card inv-main" key={on} aria-label={names[on]}>
          <Body s={on} v={v} me={me} />
        </section>
      )}
      {all.length > 1 && (
        <section className="inv-others">
          <h2>Other systems</h2>
          <div>
            {all.map(s => (
              <button
                type="button"
                key={s}
                aria-pressed={s === on}
                onClick={() => {
                  setPick(s);
                  requestAnimationFrame(() =>
                    document.querySelector('.inv-main')?.scrollIntoView({
                      block: 'start',
                      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                    }),
                  );
                }}
              >
                <Icon s={s} />
                <span>{names[s]}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <Help />
    </Shell>
  );
}

function Intro({ v }: { v: l.Invitation }) {
  const { invite } = useBrand(),
    name = useBrandName(),
    picture = safeUrl(invite?.picture, 'image');
  return (
    <section className="inv-intro">
      {picture && <img src={picture} alt="" />}
      <h1>{invite?.title ?? 'Set up remote support'}</h1>
      {v.group && (
        <p className="inv-for">
          For <b>{v.group}</b>
        </p>
      )}
      <p>
        {invite?.text ??
          `${name} invites you to install a small app. It lets their support team see and control this device, including its files, so they can help you.`}
      </p>
      <p className="inv-care">Continue only if you expected this invitation and know who will connect.</p>
    </section>
  );
}
function Help() {
  const { invite, support } = useBrand(),
    url = safeUrl(support?.url);
  return invite?.help || url ? (
    <section className="inv-help">
      <LifeBuoy size={18} aria-hidden />
      <p>
        {invite?.help ?? 'Stuck on a step?'}{' '}
        {url && (
          <a href={url} target="_blank" rel="noreferrer noopener">
            {support!.label}
          </a>
        )}
      </p>
    </section>
  ) : null;
}

function Elsewhere({ me, all }: { me: Here; all: l.System[] }) {
  const phone = me.system === 'android' || me.system === 'ios';
  return (
    <p className="inv-elsewhere" role="note">
      {me.system
        ? `This invitation is not for ${me.name}. It is for ${all.map(s => names[s]).join(', ')}.`
        : 'Choose the system of the device you want to set up.'}{' '}
      {(phone || me.system) && 'Open this page on that device, or pick its system below.'}{' '}
      <button type="button" className="textlink" onClick={() => copy(location.href, 'Link copied')}>
        Copy the link to this page
      </button>
    </p>
  );
}
function Closed({ why, retry }: { why: Refused; retry: () => void }) {
  const { support } = useBrand(),
    url = safeUrl(support?.url);
  if (why === 'unreachable')
    return (
      <Shell title="No connection" centre>
        <Note icon={ServerOff} title="The server could not be reached" tone="warn">
          <p>Check your internet connection, then try again.</p>
          <Button kind="primary" onClick={retry}>
            Try again
          </Button>
        </Note>
      </Shell>
    );
  if (why === 'signin')
    return (
      <Shell title="Sign in" centre>
        <Note icon={LogIn} title="Sign in to use this link">
          <p>Only people who manage this device group can open it. Sign in, then open the link again.</p>
          <a className="btn primary" href={LIVE ? base : undefined}>
            Go to sign-in
          </a>
        </Note>
      </Shell>
    );
  return (
    <Shell title="Invitation" centre>
      <Note icon={Link2Off} title="This invitation no longer works" tone="warn">
        <p>It has expired, was withdrawn, or part of the link is missing.</p>
        <ul className="plain">
          <li>If you copied the link, check that you copied all of it.</li>
          <li>Otherwise ask the person who sent it for a new one.</li>
        </ul>
        {url && (
          <a className="btn primary" href={url} target="_blank" rel="noreferrer noopener">
            {support!.label}
          </a>
        )}
      </Note>
    </Shell>
  );
}

const copy = (text: string, done = 'Copied') =>
  copyText(text).then(ok => {
    toast(ok ? done : 'Your browser did not copy it. Select the text and copy it yourself.', ok ? 'ok' : 'bad');
    return ok;
  });
/** A command to paste elsewhere. Scrolls inside its own box, so the page never does. */
function Command({ text, label, main }: { text: string; label: string; main?: boolean }) {
  const [done, setDone] = useState(false),
    box = useRef<HTMLPreElement>(null);
  const run = async () => {
    if (await copy(text)) {
      setDone(true);
      setTimeout(() => setDone(false), 2500);
    } else if (box.current) getSelection()?.selectAllChildren(box.current);
  };
  return (
    <div className="inv-cmd">
      <pre ref={box} tabIndex={0} aria-label={label}>
        <code>{text.trimEnd()}</code>
      </pre>
      <Button kind={main ? 'primary' : 'plain'} icon={done ? Check : Copy} onClick={() => void run()}>
        {done ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}
const Get = ({ path, children, onClick }: { path: string; children: ReactNode; onClick?: () => void }) => (
  <a
    className="btn primary inv-get"
    href={at(path)}
    data-get={path}
    onClick={() => {
      onClick?.();
      if (!LIVE) toast('The sample has no file to download');
    }}
  >
    <Download size={18} aria-hidden />
    {children}
  </a>
);
const More = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="inv-more">
    <summary>{title}</summary>
    <div>{children}</div>
  </details>
);
const Files = ({ list }: { list: { href: string; name: string }[] }) => (
  <ul className="inv-files">
    {list.map(a => (
      <li key={a.href}>
        <a href={at(a.href)} data-get={a.href}>
          <Download size={15} aria-hidden />
          {a.name}
        </a>
      </li>
    ))}
  </ul>
);
const Steps = ({ children }: { children: ReactNode }) => <ol className="inv-steps">{children}</ol>;
const Step = ({ title, children }: { title: string; children?: ReactNode }) => (
  <li>
    <div>
      <h3>{title}</h3>
      {children}
    </div>
  </li>
);

/** What the file is called, and whether this server hands it out at all without signing in. */
function useFile(path?: string) {
  const [name, setName] = useState<string | 'refused'>();
  useEffect(() => {
    let on = true;
    setName(undefined);
    if (path) void fileName(path).then(n => on && setName(n));
    return () => {
      on = false;
    };
  }, [path]);
  return name;
}
const Refusal = () => (
  <p className="inv-elsewhere" role="note">
    This server only hands out the app to people who are signed in. <a href={LIVE ? base : undefined}>Sign in</a>, then
    open this page again.
  </p>
);

function Body({ s, v, me }: { s: l.System; v: l.Invitation; me: Here }) {
  const Part = { windows: Windows, mac: Mac, linux: Linux, android: Android, ios: Ios, assistant: Assistant }[s];
  return <Part v={v} me={me} />;
}
interface P {
  v: l.Invitation;
  me: Here;
}

function Windows({ v, me }: P) {
  const all = l.windows(v),
    main = all.find(a => a.id === me.agent) ?? all[0],
    file = useFile(main.href),
    [skip, setSkip] = useState(false),
    once = v.flags === 1,
    brand = useBrand(),
    agent = brand.agent?.name ?? 'Mesh Agent';
  return (
    <>
      <h2>
        <Icon s="windows" size={22} />
        {main.name.replace(', 64-bit', '')}
      </h2>
      {file === 'refused' && <Refusal />}
      <Get path={main.href}>Download for Windows</Get>
      <Steps>
        <Step title="Open the file you downloaded">
          <p>
            It is in your Downloads folder
            {file && file !== 'refused' && (
              <>
                {' '}
                and is called <b className="inv-name">{file}</b>
              </>
            )}
            .
          </p>
        </Step>
        <Step title="Let Windows run it">
          <p>
            If Windows says it protected your PC, choose <b>More info</b>, then <b>Run anyway</b>. When it asks whether
            the app may make changes, choose <b>Yes</b>.
          </p>
        </Step>
        <Step title={once ? 'Choose Connect' : v.flags === 2 ? 'Choose Install' : 'Choose Install or Connect'}>
          <p>
            {once ? (
              'The support team can help until you close the window.'
            ) : v.flags === 2 ? (
              'The app then runs in the background, also after a restart.'
            ) : (
              <>
                <b>Install</b> keeps support available, also after a restart. <b>Connect</b> helps you this one time and
                ends when you close the window.
              </>
            )}
          </p>
        </Step>
        <Step title="Check that it worked">
          <p>
            {once ? (
              <>The window of {agent} stays open and shows that it is connected.</>
            ) : (
              <>
                After Install, open the file again. The status in the window of {agent} says <b>Running</b>.
              </>
            )}
          </p>
        </Step>
      </Steps>
      <More title="Other versions of Windows">
        <Files list={all.filter(a => a !== main)} />
      </More>
      {brand.invite?.commands === false ? (
        <More title="Script for IT administrators">
          <p>
            For installing on many computers. Read the script before you use it. Everybody else needs only the download
            above.
          </p>
          <a className="btn plain" href={at(l.script(v))} download="install.ps1">
            <Download size={15} aria-hidden />
            Download the PowerShell script
          </a>
        </More>
      ) : (
        <More title="Install with a command">
          <p>Paste this in PowerShell, opened as administrator, and press Enter.</p>
          <Command label="PowerShell command" text={l.powershell(v, skip)} />
          <label className="inv-check">
            <input type="checkbox" checked={skip} onChange={e => setSkip(e.target.checked)} />
            <span>
              Skip the certificate check<small>Not safe. Only for a server you know, on a network you trust.</small>
            </span>
          </label>
        </More>
      )}
    </>
  );
}
function Mac({ v }: P) {
  const [main, ...rest] = l.mac(v),
    file = useFile(main.href);
  return (
    <>
      <h2>
        <Icon s="mac" size={22} />
        Mac
      </h2>
      {file === 'refused' && <Refusal />}
      <Get path={main.href}>Download for Mac</Get>
      <Steps>
        <Step title="Open the file you downloaded">
          <p>
            It is in your Downloads folder
            {file && file !== 'refused' && (
              <>
                {' '}
                and is called <b className="inv-name">{file}</b>
              </>
            )}
            . If it is a zip file, open it to find the installer inside.
          </p>
        </Step>
        <Step title="Let macOS open the installer">
          <p>
            Hold <b>Control</b>, click the installer and choose <b>Open</b>. If macOS still refuses, open{' '}
            <b>System Settings</b>, then <b>Privacy & Security</b>, scroll down and choose <b>Open Anyway</b>.
          </p>
        </Step>
        <Step title="Follow the installer">
          <p>It asks for the password you use to sign in to this Mac.</p>
        </Step>
        <Step title="Allow the screen to be seen">
          <p>
            In <b>Privacy & Security</b>, switch the app on under <b>Screen Recording</b> and <b>Accessibility</b>.
            Without this the support team cannot see or control the screen.
          </p>
        </Step>
        <Step title="Check that it worked">
          <p>The installer says that the installation was successful. The support team can now see this Mac.</p>
        </Step>
      </Steps>
      <More title="Versions for one type of Mac">
        <Files list={rest} />
      </More>
      <More title="Remove the app">
        <p>
          The zip file also holds <b>Uninstall.command</b>. Open it to remove the app.
        </p>
      </More>
    </>
  );
}
function Linux({ v, me }: P) {
  const list = l.binaries,
    bsd = me.agent === 30 || me.agent === 37,
    [id, setId] = useState(bsd ? me.agent! : 6),
    [kind, setKind] = useState(0),
    b = l.binary(v, id, kind);
  const single = (
    <>
      <p>One file that installs itself, for systems with a desktop. Choose the system first.</p>
      <div className="inv-pick">
        <Field label="System">
          <span className="select">
            <select value={id} onChange={e => setId(Number(e.target.value))}>
              {list.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </span>
        </Field>
        {!v.flags && (
          <Field label="How it runs">
            <span className="select">
              <select value={kind} onChange={e => setKind(Number(e.target.value))}>
                {l.kinds.map(k => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </span>
          </Field>
        )}
      </div>
      <div className="row">
        <a className="btn plain" href={at(b.href)} data-get={b.href}>
          <Download size={15} aria-hidden />
          Download
        </a>
        <Button icon={Copy} data-copy={b.address} onClick={() => copy(b.address, 'Address copied')}>
          Copy the address
        </Button>
      </div>
      <p>Or download it with this command.</p>
      <Command label="Download command" text={b.command} />
      <p>Then allow it to run and open it:</p>
      <Command label="Run command" text={'chmod +x meshagent && ./meshagent'} />
      <p className="muted">On a Mac, first lift the quarantine:</p>
      <Command label="Quarantine command" text="xattr -r -d com.apple.quarantine meshagent" />
    </>
  );
  return (
    <>
      <h2>
        <Icon s="linux" size={22} />
        {bsd ? me.name : 'Linux and BSD'}
      </h2>
      <Steps>
        <Step title="Open a terminal">
          <p>
            On most systems you find it among the apps, or press <b>Ctrl + Alt + T</b>.
          </p>
        </Step>
        <Step title="Copy this command, paste it and press Enter">
          <Command main label="Install command" text={l.linuxScript(v, false)} />
        </Step>
        <Step title="Enter your password if asked">
          <p>Installing needs administrator rights. Nothing shows while you type the password.</p>
        </Step>
        <Step title="Check that it worked">
          <p>
            The terminal says that the agent was downloaded and shows no error. The support team can now see this
            computer.
          </p>
        </Step>
      </Steps>
      <More title="Install from a single file">{single}</More>
      <More title="Remove the app">
        <p>Paste this in a terminal and press Enter.</p>
        <Command label="Uninstall command" text={l.linuxScript(v, true)} />
      </More>
    </>
  );
}
function Android({ v, me }: P) {
  const here = me.system === 'android',
    apk = l.android(v);
  return (
    <>
      <h2>
        <Icon s="android" size={22} />
        Android
      </h2>
      <Steps>
        <Step title="Install the app">
          <p>The app is called MeshCentral Agent.</p>
          <div className="row">
            <a
              className={`btn ${here ? 'primary' : 'plain'}`}
              href={l.stores.play}
              target="_blank"
              rel="noreferrer noopener"
            >
              Google Play
              <ExternalLink size={14} aria-hidden />
            </a>
            <a className="btn plain" href={l.stores.amazon} target="_blank" rel="noreferrer noopener">
              Amazon Appstore
              <ExternalLink size={14} aria-hidden />
            </a>
          </div>
        </Step>
        <Step title="Connect it to the support team">
          {here ? (
            <>
              <p>Come back to this page and press the button. The app opens and asks to set up the connection.</p>
              <a className="btn plain" href={v.pairing} rel="noreferrer noopener" data-pair>
                Open the app
              </a>
            </>
          ) : (
            <>
              <p>Open the app on the phone and scan this code.</p>
              <Qr text={v.pairing} label="Code for pairing the app" />
            </>
          )}
        </Step>
        <Step title="Allow what the app asks for">
          <p>It asks before the screen or files can be seen. The app shows when it is connected.</p>
        </Step>
      </Steps>
      <More title="Without an app store">
        <p>Download the app as a file. Android asks you to allow apps from this source.</p>
        <Files list={[{ href: apk, name: 'Android app file (APK)' }]} />
      </More>
      <More title={here ? 'Set up another phone' : 'Pairing link'}>
        {here ? (
          <>
            <p>Scan this code with the app on the other phone.</p>
            <Qr text={v.pairing} label="Code for pairing the app" />
          </>
        ) : (
          <p>
            On the phone itself,{' '}
            <a href={v.pairing} rel="noreferrer noopener" data-pair>
              open the app with this link
            </a>
            .
          </p>
        )}
      </More>
    </>
  );
}
function Ios({ v, me }: P) {
  const here = me.system === 'ios';
  return (
    <>
      <h2>
        <Icon s="ios" size={22} />
        iPhone and iPad
      </h2>
      <Steps>
        <Step title="Install the app">
          <p>It is called Mesh Agent. If you already have it, check for an update.</p>
          <a
            className={`btn ${here ? 'primary' : 'plain'}`}
            href={l.stores.apple}
            target="_blank"
            rel="noreferrer noopener"
          >
            App Store
            <ExternalLink size={14} aria-hidden />
          </a>
        </Step>
        <Step title="Open it from this page">
          {here ? (
            <>
              <p>
                Press the button, then tap <b>Connect</b> in the app.
              </p>
              <a className="btn plain" href={l.pairOnIos(v)} data-pair>
                Open the app
              </a>
            </>
          ) : (
            <>
              <p>
                Scan this code with the iPhone or iPad, then tap <b>Connect</b> in the app.
              </p>
              <Qr text={v.pairing} size={180} label="Code for pairing the app" />
            </>
          )}
        </Step>
        <Step title="Check that it worked">
          <p>The app shows that it is connected.</p>
        </Step>
      </Steps>
      <More title="If the app does not open">
        <p>
          Copy the pairing text and paste it under Manual Entry in the app
          {here ? ', or scan the code from another screen' : ''}.
        </p>
        <Command label="Pairing text" text={v.pairing} />
        {here ? (
          <Qr text={v.pairing} size={180} label="Code for pairing the app" />
        ) : (
          <p>
            On the iPhone or iPad itself,{' '}
            <a href={l.pairOnIos(v)} data-pair>
              open the app with this link
            </a>
            .
          </p>
        )}
      </More>
    </>
  );
}
function Assistant({ v }: P) {
  const path = l.assistant(v),
    file = useFile(path);
  return (
    <>
      <h2>
        <Icon s="assistant" size={22} />
        Help on request, for Windows
      </h2>
      <p>
        A small app beside the clock. Nobody can connect until you ask for help with it. It does not run in the
        background like the normal app.
      </p>
      {file === 'refused' && <Refusal />}
      <Get path={path}>Download the assistant</Get>
      <Steps>
        <Step title="Open the file you downloaded">
          <p>
            It is in your Downloads folder. If Windows says it protected your PC, choose <b>More info</b>, then{' '}
            <b>Run anyway</b>.
          </p>
        </Step>
        <Step title="Ask for help when you need it">
          <p>Click its icon beside the clock, choose to request help and describe the problem.</p>
        </Step>
        <Step title="Check that it worked">
          <p>The app shows that it is connected and that your request was sent.</p>
        </Step>
      </Steps>
    </>
  );
}
