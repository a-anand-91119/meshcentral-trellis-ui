import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  FolderOpen,
  Lock,
  Monitor,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { inPlace, LIVE } from '../../mode.ts';
import { fullAdmin, useRaw } from '../../live/core.ts';
import { toast } from '../../store.ts';
import {
  Button,
  Dialog,
  Empty,
  Field,
  IconButton,
  PageHead,
  Panel,
  Segmented,
  Select,
  Tag,
  confirmFirst,
  saveText,
} from '../../ui/kit.tsx';
import { openDialog } from '../../store.ts';
import { report } from '../../ui/soon.tsx';
import {
  apply,
  clean,
  contrast,
  draft,
  getInherited,
  getMine,
  isColour,
  merge,
  published,
  readable,
  safeUrl,
  shades,
  type Brand,
  type Link,
} from './brand.ts';
import { useTone } from './tone.ts';

const presets = ['#1a5cff', '#6219b5', '#0f7b6c', '#13804a', '#b4560b', '#c02a2a', '#b0246b', '#334155'];
const corners = [
  { id: '2', label: 'Square' },
  { id: '6', label: 'Slight' },
  { id: '8', label: 'Soft' },
  { id: '12', label: 'Round' },
] as const;
const pages: [string, string][] = [
  ['devices', 'Devices'],
  ['health', 'Health'],
  ['scripts', 'Scripts'],
  ['files', 'Files'],
  ['users', 'Users'],
  ['users-groups', 'Roles and groups'],
  ['events', 'Events'],
  ['recordings', 'Recordings'],
  ['reports', 'Reports'],
  ['alerts', 'Alerts'],
  ['branding', 'Branding'],
  ['server', 'Server'],
];
const kinds = ['Desktop', 'Laptop', 'Phone', 'Server', 'Storage', 'Router', 'Small board', 'Virtual machine'];
const same = (a: Brand, b: Brand) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));

const places = ['As set on the server', 'Beside the form', 'Across the whole page'];
const MAX = 600 * 1024;
/** Pictures and fonts are put inside branding.json, so there is one file to publish and nothing else to host. */
function embed(f: File, kind: 'image' | 'font'): Promise<string> {
  if (
    kind === 'image'
      ? !/^image\/(svg\+xml|png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon)$/.test(f.type)
      : !/\.(woff2?|ttf|otf)$/i.test(f.name)
  )
    return Promise.reject(
      new Error(
        kind === 'image'
          ? 'Choose an SVG, PNG, JPEG, WebP, GIF or ICO picture'
          : 'Choose a WOFF2, WOFF, TTF or OTF font',
      ),
    );
  if (f.size > MAX) return Promise.reject(new Error('This file is larger than 600 KB. Make it smaller first.'));
  return new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      done(kind === 'font' ? s.replace(/^data:[^;,]*/, `data:font/${/\.(\w+)$/.exec(f.name)![1].toLowerCase()}`) : s);
    };
    r.onerror = () => fail(new Error('This file could not be read'));
    r.readAsDataURL(f);
  });
}

/** `from` is the picture the server's config.json already gives, shown until you choose one. */
function Picture({
  label,
  hint,
  value,
  from,
  dark,
  wide,
  onChange,
}: {
  label: string;
  hint?: string;
  value?: string;
  from?: string;
  dark?: boolean;
  wide?: boolean;
  onChange: (v?: string) => void;
}) {
  const tone = useTone(value ?? from),
    pick = useRef<HTMLInputElement>(null),
    [over, setOver] = useState(false),
    take = (f?: File) => {
      if (f) report(embed(f, 'image').then(onChange));
    };
  return (
    <div
      className={`brand-pic ${over ? 'over' : ''}`}
      onDragOver={e => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
    >
      <button
        type="button"
        className={`brand-drop ${wide ? 'wide' : ''} ${(dark && tone !== 'light') || tone === 'dark' ? 'dark' : 'light'}`}
        aria-label={`${value ? 'Replace' : 'Choose'} ${label.toLowerCase()}`}
        onClick={() => pick.current?.click()}
      >
        {(value ?? from) ? <img src={inPlace((value ?? from)!)} alt="" /> : <Upload size={16} aria-hidden />}
      </button>
      <div className="grow">
        <b>{label}</b>
        {!value && from ? <small>From your server's settings</small> : hint && <small>{hint}</small>}
        <div className="row">
          <Button kind="quiet" onClick={() => pick.current?.click()}>
            {value ? 'Replace' : 'Choose a file'}
          </Button>
          {value && (
            <IconButton icon={Trash2} label={`Remove ${label.toLowerCase()}`} onClick={() => onChange(undefined)} />
          )}
        </div>
      </div>
      <input
        ref={pick}
        type="file"
        hidden
        accept="image/svg+xml,image/png,image/jpeg,image/webp,image/gif,image/x-icon"
        onChange={e => {
          take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function SmallPicture({
  label,
  value,
  from,
  onChange,
}: {
  label: string;
  value?: string;
  from?: string;
  onChange: (v?: string) => void;
}) {
  const pick = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className="brand-dot"
        aria-label={value ? `Remove the icon of ${label}` : `Choose an icon for ${label}`}
        title={value ? 'Remove this icon' : 'Choose an icon'}
        onClick={() => (value ? onChange(undefined) : pick.current?.click())}
      >
        {(value ?? from) ? <img src={inPlace((value ?? from)!)} alt="" /> : <Upload size={14} aria-hidden />}
      </button>
      <input
        ref={pick}
        type="file"
        hidden
        accept="image/svg+xml,image/png,image/jpeg,image/webp"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) report(embed(f, 'image').then(onChange));
          e.target.value = '';
        }}
      />
    </>
  );
}

function Colour({
  label,
  hint,
  value,
  auto,
  onChange,
}: {
  label: string;
  hint?: string;
  value?: string;
  auto: string;
  onChange: (v?: string) => void;
}) {
  const [typed, setTyped] = useState(value ?? '');
  useEffect(() => {
    setTyped(value ?? '');
  }, [value]);
  const type = (t: string) => {
    setTyped(t);
    const c = t.startsWith('#') ? t : `#${t}`;
    if (!t.trim()) onChange(undefined);
    else if (isColour(c)) onChange(c.toLowerCase());
  };
  return (
    <Field label={label} hint={hint}>
      <span className="brand-colour">
        <input
          type="color"
          aria-label={`${label}, picker`}
          value={value ?? auto}
          onChange={e => onChange(e.target.value)}
        />
        <input
          value={typed}
          placeholder={auto}
          spellCheck={false}
          maxLength={7}
          aria-invalid={!!typed && !isColour(typed.startsWith('#') ? typed : `#${typed}`)}
          onChange={e => type(e.target.value)}
        />
        {value && (
          <IconButton icon={RotateCcw} label={`Reset ${label.toLowerCase()}`} onClick={() => onChange(undefined)} />
        )}
      </span>
    </Field>
  );
}

function LinkFields({ value, onChange }: { value: Partial<Link>[]; onChange: (v: Partial<Link>[]) => void }) {
  const put = (i: number, p: Partial<Link>) => onChange(value.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <div className="stack tight">
      {value.map((l, i) => (
        <div key={i} className="brand-link">
          <input
            aria-label={`Link ${i + 1}, text`}
            placeholder="Text"
            value={l.label ?? ''}
            onChange={e => put(i, { label: e.target.value })}
          />
          <input
            aria-label={`Link ${i + 1}, address`}
            placeholder="https://"
            value={l.url ?? ''}
            aria-invalid={!!l.url && !safeUrl(l.url)}
            onChange={e => put(i, { url: e.target.value })}
          />
          <IconButton
            icon={Trash2}
            label={`Remove link ${i + 1}`}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      {value.length < 8 && (
        <Button kind="quiet" icon={Plus} onClick={() => onChange([...value, {}])}>
          Add a link
        </Button>
      )}
    </div>
  );
}

/** Small copies of the real pages, drawn with the same styles, once per theme. */
function Preview({ b, name, theme }: { b: Brand; name: string; theme: 'light' | 'dark' }) {
  const vars = {
    ...shades(b),
    ...(b.corners !== undefined ? { '--r': `${b.corners}px` } : {}),
    ...(b.font ? { fontFamily: `'${b.font}', ui-sans-serif, system-ui, sans-serif` } : {}),
  } as React.CSSProperties;
  const logo = theme === 'dark' ? (b.logoDark ?? b.logo) : b.logo,
    icon = theme === 'dark' ? (b.iconDark ?? b.icon) : b.icon,
    tone = useTone(b.logoDark ? undefined : b.logo),
    plate =
      tone === 'light' && theme === 'dark'
        ? 'brand-plate'
        : tone === 'dark' && theme === 'light'
          ? 'brand-plate dark'
          : '';
  const mark = icon ? (
    <img src={inPlace(icon)} alt="" className="brand-mini-icon" />
  ) : (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="6" fill="var(--accent)" />
      <path
        d="M6 17V8l6 5 6-5v9"
        fill="none"
        stroke="var(--on-accent)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
  const head = (h: number) =>
    logo ? (
      <span className={plate}>
        <img
          src={inPlace(logo)}
          alt=""
          style={{ height: h, maxWidth: '100%', objectFit: 'contain', display: 'block' }}
        />
      </span>
    ) : (
      <>
        {mark}
        <b className="clip">{name}</b>
      </>
    );
  return (
    <div className={`brand-mini ${theme}`} style={vars} aria-label={`Preview, ${theme} theme`} role="img">
      <div className="brand-mini-app">
        <aside>
          <div className="brand-mini-head">{head(20)}</div>
          {pages.slice(0, 4).map(([id, l], i) => (
            <span key={id} className={i === 0 ? 'on' : ''}>
              {b.pages?.[id]?.title || l}
            </span>
          ))}
        </aside>
        <section>
          <div className="brand-mini-title">
            <b>{b.pages?.devices?.title || 'Devices'}</b>
            <i>Add device</i>
          </div>
          {b.pages?.devices?.text && <small className="clip">{b.pages.devices.text}</small>}
          {['RECEPTION-01', 'WAREHOUSE-02', 'print-server'].map((d, i) => (
            <div key={d} className="brand-mini-row">
              <em className={i === 2 ? 'off' : ''} />
              <span>{d}</span>
            </div>
          ))}
        </section>
      </div>
      <div className="brand-mini-pair">
        <div className="brand-mini-card">
          <div className="brand-mini-head">{head(20)}</div>
          <b>{b.signIn?.title || 'Sign in'}</b>
          {b.signIn?.text && <small>{b.signIn.text}</small>}
          <u />
          <u />
          <i>Sign in</i>
        </div>
        <div className="brand-mini-card">
          <div className="brand-mini-head">{head(20)}</div>
          <b>{b.invite?.title || 'Connect this computer'}</b>
          <small>
            {b.invite?.text || `Install ${b.agent?.name || 'the remote support app'} so your support team can help.`}
          </small>
          <i>
            <Download size={12} aria-hidden />
            Download
          </i>
          {b.support && <small className="brand-mini-link">{b.support.label}</small>}
        </div>
      </div>
    </div>
  );
}

export function Branding() {
  const allowed = useRaw(() => !LIVE || fullAdmin());
  return allowed ? (
    <Editor />
  ) : (
    <div className="page">
      <Empty icon={Lock} title="Only full administrators can change the branding" />
    </div>
  );
}
/** Lets an administrator try a brand on this browser first, then publish it for everyone as one file. */
function Editor() {
  const [b, setB] = useState<Brand>(getMine),
    [live, setLive] = useState<Brand>({}),
    [links, setLinks] = useState<Partial<Link>[]>(getMine().footer?.links ?? []),
    [support, setSupport] = useState<Partial<Link>>(getMine().support ?? {}),
    given = getInherited(),
    fromServer = Object.keys(given).length > 0;
  const file = useRef<HTMLInputElement>(null),
    font = useRef<HTMLInputElement>(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    published().then(setLive, () => undefined);
  }, []);
  // The address is kept as it is on the server. One in somebody else's file would send everybody to their server.
  const now = useMemo(
      () => clean({ ...b, support, footer: { ...b.footer, links }, address: live.address }),
      [b, links, support, live.address],
    ),
    changed = !same(now, live);
  // What is typed shows on the whole interface at once, in this browser only.
  useEffect(() => {
    apply(now);
    draft.set(changed ? now : null);
  }, [now, changed]);
  const put = (p: Partial<Brand>) => setB(x => ({ ...x, ...p })),
    start = (x: Brand) => {
      setB(x);
      setLinks(x.footer?.links ?? []);
      setSupport(x.support ?? {});
    };
  const text = JSON.stringify(now, null, 2) + '\n',
    seen = useMemo(() => merge(given, now), [given, now]),
    accent = seen.accent ?? '#141618',
    name = seen.name || 'MeshCentral';
  const low = b.accent && contrast(b.accent, '#ffffff') < 3;
  const save = async () => {
    setBusy(true);
    try {
      const r = await fetch(inPlace('branding.json'), {
        method: 'PUT',
        body: text,
        headers: { 'content-type': 'application/json' },
      });
      if (!r.ok) throw new Error('The file could not be saved');
      setLive(now);
      draft.set(null);
      toast('Saved. Everyone who opens this address sees it now.', 'ok');
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };
  const take = async (f?: File) => {
    if (!f) return;
    let v: unknown;
    try {
      v = JSON.parse(await f.text());
    } catch {
      throw new Error('This is not a branding file');
    }
    const c = clean(v);
    if (!Object.keys(c).length) throw new Error('This file sets no branding');
    const { css, ...rest } = c;
    start(rest);
    toast(`Loaded ${f.name}`);
    if (css)
      openDialog(
        <Dialog title="Use the style rules in this file?" ok="Use them" onOk={() => put({ css })}>
          <p>
            This file also has its own style rules. They can change or hide any part of the interface, so only use them
            from someone you trust.
          </p>
          <pre className="output">{css}</pre>
        </Dialog>,
      );
  };
  const words = (
    k: 'signIn' | 'invite',
    p: Partial<NonNullable<Brand['invite']>> & Partial<NonNullable<Brand['signIn']>>,
  ) => put({ [k]: { ...b[k], ...p } });

  return (
    <div className="page brand-page">
      <PageHead page="branding" title="Branding" sub="Your name, logo, colours and words, in one file">
        <Button icon={FolderOpen} onClick={() => file.current?.click()}>
          Open a file
        </Button>{' '}
        {import.meta.env.DEV ? (
          <Button kind="primary" icon={Check} disabled={!changed || busy} onClick={() => void save()}>
            Save
          </Button>
        ) : (
          <Button
            kind="primary"
            icon={Download}
            onClick={() => {
              saveText('branding.json', text);
              openDialog(<HowTo />);
            }}
          >
            Download file
          </Button>
        )}
      </PageHead>
      <input
        ref={file}
        type="file"
        hidden
        accept="application/json,.json"
        onChange={e => {
          report(take(e.target.files?.[0]));
          e.target.value = '';
        }}
      />
      {changed && (
        <div className="callout live">
          <Monitor size={18} aria-hidden />
          <div>
            <b>You are trying this out</b>
            <p>
              Only this browser shows these changes until the file is {import.meta.env.DEV ? 'saved' : 'published'}.
            </p>
          </div>
          <Button
            onClick={() =>
              confirmFirst('Discard your changes?', 'Discard', 'The interface goes back to what is published.', () =>
                start(live),
              )
            }
          >
            Discard
          </Button>
        </div>
      )}
      <p className="muted brand-given">
        {!LIVE
          ? 'On a real server, everything you leave empty comes from the MeshCentral settings.'
          : fromServer
            ? 'Everything you leave empty comes from your MeshCentral settings (config.json), as it does in the standard interface.'
            : 'Your MeshCentral settings (config.json) set no branding yet. What you set there also shows here.'}
      </p>
      <div className="brand-cols">
        <div className="stack">
          <Panel title="Name and logo">
            <Field label="Name" hint="In the menu, the browser tab and on every page people open">
              <input
                value={b.name ?? ''}
                placeholder={given.name ?? 'MeshCentral'}
                maxLength={80}
                onChange={e => put({ name: e.target.value })}
              />
            </Field>
            <Field label="Line below the name" hint="Where the name is written out, without a logo">
              <input
                value={b.tagline ?? ''}
                placeholder={given.tagline ?? 'Support desk'}
                maxLength={80}
                onChange={e => put({ tagline: e.target.value })}
              />
            </Field>
            <div className="brand-pics">
              <Picture
                wide
                label="Logo"
                hint="Wide, SVG is best"
                value={b.logo}
                from={given.logo}
                onChange={logo => put({ logo })}
              />
              <Picture
                wide
                dark
                label="Logo for the dark theme"
                hint="Without one, a dark logo gets a white plate"
                value={b.logoDark}
                onChange={logoDark => put({ logoDark })}
              />
              <Picture
                label="Icon"
                hint="Square, for the browser tab"
                value={b.icon}
                from={given.icon}
                onChange={icon => put({ icon })}
              />
              <Picture
                dark
                label="Icon for the dark theme"
                value={b.iconDark}
                onChange={iconDark => put({ iconDark })}
              />
            </div>
          </Panel>
          <Panel title="Colour and shape">
            <div className="brand-swatches" role="group" aria-label="Colours to start from">
              <button
                type="button"
                aria-pressed={!seen.accent || seen.accent === '#141618'}
                title="Black and white"
                style={{ background: 'linear-gradient(135deg, #141618 50%, #fff 50%)' }}
                onClick={() => put({ accent: given.accent ? '#141618' : undefined, accentDark: undefined })}
              />
              {presets.map(c => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${c}`}
                  aria-pressed={seen.accent === c}
                  style={{ background: c }}
                  onClick={() => put({ accent: c, accentDark: undefined })}
                />
              ))}
            </div>
            <div className="two">
              <Colour
                label="Accent colour"
                hint={!b.accent && given.accent ? "From your server's settings" : undefined}
                value={b.accent}
                auto={given.accent ?? '#141618'}
                onChange={accent => put({ accent })}
              />
              <Colour
                label="In the dark theme"
                hint={b.accentDark ? undefined : 'Chosen for you so it stays readable'}
                value={b.accentDark}
                auto={readable(accent, '#17191b', 3)}
                onChange={accentDark => put({ accentDark })}
              />
            </div>
            {low && (
              <p className="brand-note">
                <TriangleAlert size={15} aria-hidden />
                This colour is very light. Text in it is drawn darker on white so people can read it.
              </p>
            )}
            <Field label="Corners">
              <Segmented
                label="Corners"
                value={String(b.corners ?? 8)}
                onChange={v => put({ corners: v === '8' ? undefined : Number(v) })}
                options={corners.map(c => ({ ...c }))}
              />
            </Field>
            <div className="two">
              <Field label="Font" hint="Leave empty for the built-in one">
                <input
                  value={b.font ?? ''}
                  placeholder="Geist"
                  maxLength={80}
                  onChange={e => put({ font: e.target.value })}
                />
              </Field>
              <div className="field">
                <span>Font file</span>
                <div className="row">
                  <Button onClick={() => font.current?.click()}>{b.fontFile ? 'Replace' : 'Choose a file'}</Button>
                  {b.fontFile && (
                    <>
                      <Tag tone="ok">Included</Tag>
                      <IconButton icon={Trash2} label="Remove font file" onClick={() => put({ fontFile: undefined })} />
                    </>
                  )}
                </div>
                <input
                  ref={font}
                  type="file"
                  hidden
                  accept=".woff2,.woff,.ttf,.otf"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f)
                      report(
                        embed(f, 'font').then(fontFile =>
                          put({ fontFile, font: b.font || f.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ') }),
                        ),
                      );
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
          </Panel>
          <Panel title="Sign-in page">
            <Field label="Heading">
              <input
                value={b.signIn?.title ?? ''}
                placeholder="Sign in"
                maxLength={120}
                onChange={e => words('signIn', { title: e.target.value })}
              />
            </Field>
            <Field label="Text">
              <textarea
                rows={2}
                value={b.signIn?.text ?? ''}
                placeholder="The server's welcome text"
                maxLength={600}
                onChange={e => words('signIn', { text: e.target.value })}
              />
            </Field>
            <div className="brand-pics">
              <Picture
                wide
                label="Logo for this page"
                hint="Only when it differs"
                value={b.signIn?.logo}
                from={b.logo ? undefined : given.signIn?.logo}
                onChange={logo => words('signIn', { logo })}
              />
              <Picture
                wide
                label="Picture"
                hint="Beside the form on wide screens"
                value={b.signIn?.picture}
                from={given.signIn?.picture}
                onChange={picture => words('signIn', { picture })}
              />
            </div>
            {(b.signIn?.picture ?? given.signIn?.picture) && (
              <Field label="Where the picture goes">
                <Select
                  label="Where the picture goes"
                  value={b.signIn?.fullScreen === undefined ? places[0] : places[b.signIn.fullScreen ? 2 : 1]}
                  options={places}
                  onChange={v => words('signIn', { fullScreen: v === places[0] ? undefined : v === places[2] })}
                />
              </Field>
            )}
          </Panel>
          <Panel title="Invitation page">
            <p className="muted">What people see when you send them a link to install the agent.</p>
            <Field label="Heading">
              <input
                value={b.invite?.title ?? ''}
                placeholder="Connect this computer"
                maxLength={120}
                onChange={e => words('invite', { title: e.target.value })}
              />
            </Field>
            <Field label="Text">
              <textarea
                rows={2}
                value={b.invite?.text ?? ''}
                maxLength={600}
                onChange={e => words('invite', { text: e.target.value })}
              />
            </Field>
            <Field label="Help line" hint="For people who get stuck">
              <input
                value={b.invite?.help ?? ''}
                placeholder="Call us and we will walk you through it."
                maxLength={600}
                onChange={e => words('invite', { help: e.target.value })}
              />
            </Field>
            <Field
              label="Name of the agent"
              hint="As people will see it. The program itself is renamed in the server's agentCustomization setting."
            >
              <input
                value={b.agent?.name ?? ''}
                placeholder="Mesh Agent"
                maxLength={80}
                onChange={e => put({ agent: { name: e.target.value } })}
              />
            </Field>
            <Field
              label="Windows, for administrators"
              hint="People should not get used to pasting commands from a page"
            >
              <Select
                label="Windows, for administrators"
                value={b.invite?.commands === false ? 'Script to download' : 'Command to paste'}
                options={['Command to paste', 'Script to download']}
                onChange={x => words('invite', { commands: x === 'Script to download' ? false : undefined })}
              />
            </Field>
            <Picture
              wide
              label="Picture"
              value={b.invite?.picture}
              onChange={picture => words('invite', { picture })}
            />
          </Panel>
          <Panel title="Help and small print">
            <div className="field">
              <span>Support link</span>
              <div className="brand-link">
                <input
                  aria-label="Support link, text"
                  placeholder="Contact support"
                  value={support.label ?? ''}
                  onChange={e => setSupport({ ...support, label: e.target.value })}
                />
                <input
                  aria-label="Support link, address"
                  placeholder="https:// or mailto: or tel:"
                  value={support.url ?? ''}
                  aria-invalid={!!support.url && !safeUrl(support.url)}
                  onChange={e => setSupport({ ...support, url: e.target.value })}
                />
              </div>
            </div>
            <Field label="Text for guests" hint="On the page a guest opens from a share link, and in the chat window">
              <input
                value={b.guest?.text ?? ''}
                maxLength={600}
                onChange={e => put({ guest: { text: e.target.value } })}
              />
            </Field>
            <Field label="Footer text">
              <input
                value={b.footer?.text ?? ''}
                maxLength={600}
                onChange={e => put({ footer: { ...b.footer, text: e.target.value } })}
              />
            </Field>
            <div className="brand-pics">
              <Picture
                label="Chat window"
                hint="At the top, next to the name"
                value={b.chat?.picture}
                from={given.chat?.picture}
                onChange={picture => put({ chat: { picture } })}
              />
              <Picture
                label="Server page"
                hint="A picture of this server"
                value={b.server?.picture}
                from={given.server?.picture}
                onChange={picture => put({ server: { picture } })}
              />
            </div>
            <div className="field">
              <span>Footer links</span>
              <LinkFields value={links} onChange={setLinks} />
            </div>
          </Panel>
          <Panel title="Main pages">
            <p className="muted">Use the words and icons your team knows. Leave empty for the standard ones.</p>
            {pages.map(([id, l]) => (
              <div key={id} className="brand-link">
                <SmallPicture
                  label={l}
                  value={b.pages?.[id]?.icon}
                  onChange={icon => put({ pages: { ...b.pages, [id]: { ...b.pages?.[id], icon } } })}
                />
                <input
                  aria-label={`${l}, name`}
                  placeholder={l}
                  maxLength={60}
                  value={b.pages?.[id]?.title ?? ''}
                  onChange={e => put({ pages: { ...b.pages, [id]: { ...b.pages?.[id], title: e.target.value } } })}
                />
                <input
                  aria-label={`${l}, line below`}
                  placeholder="Line below the heading"
                  maxLength={200}
                  value={b.pages?.[id]?.text ?? ''}
                  onChange={e => put({ pages: { ...b.pages, [id]: { ...b.pages?.[id], text: e.target.value } } })}
                />
              </div>
            ))}
          </Panel>
          <Panel title="Device pictures">
            <p className="muted">
              Shown in place of the system's sign, by the type set for a device. Leave empty for the standard ones.
            </p>
            <div className="brand-kinds">
              {kinds.map((l, i) => (
                <div key={l}>
                  <SmallPicture
                    label={l}
                    value={b.devices?.[i + 1]}
                    from={given.devices?.[i + 1]}
                    onChange={v => {
                      const devices = { ...b.devices };
                      if (v) devices[i + 1] = v;
                      else delete devices[i + 1];
                      put({ devices });
                    }}
                  />
                  <span>{l}</span>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Extra styles">
            <Field
              label="CSS"
              hint="Added after everything else, for small adjustments. If a rule hides too much, open this page with ?css=off at the end of the address, before the #."
            >
              <textarea
                rows={4}
                className="mono"
                spellCheck={false}
                value={b.css ?? ''}
                onChange={e => put({ css: e.target.value })}
              />
            </Field>
          </Panel>
        </div>
        <aside className="brand-side">
          <Preview b={seen} name={name} theme="light" />
          <Preview b={seen} name={name} theme="dark" />
          <p className="muted">
            <ArrowRight size={14} aria-hidden /> The page around you changes as you type.
          </p>
        </aside>
      </div>
    </div>
  );
}

const HowTo = () => (
  <Dialog title="Publish your branding" ok="Done">
    <ol className="brand-steps">
      <li>
        Copy <code>branding.json</code> into the folder this app is in on your server, next to <code>index.html</code>.
        That is usually <code>meshcentral-web/public/next/</code>.
      </li>
      <li>Reload the page. A restart is not needed.</li>
    </ol>
    <p className="muted">
      The file holds your pictures too, so there is nothing else to copy. Keep it when you update the app.
    </p>
  </Dialog>
);
