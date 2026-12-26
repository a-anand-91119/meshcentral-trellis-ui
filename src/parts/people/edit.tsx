import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { closeDialog } from '../../store.ts';
import { Button, Dialog, Field, Toggle } from '../../ui/kit.tsx';
import { NewPassword, noPassword } from '../door/newpass.tsx';
import { problem } from '../door/rules.ts';
import { people } from './index.ts';
import {
  BARS,
  domainOf,
  FULL,
  handleWords,
  mayRealms,
  nameOf,
  POWERS,
  RESTRICTIONS,
  sameValue,
  SERVICES,
  siteBits,
  siteMask,
  toHandle,
  type Account,
  type AccountPatch,
  type Options,
} from './api.ts';
import { Bits, Choice, done, fail, Part, usePeople } from './bits.tsx';
import { useRules } from './create.tsx';
import { listWords } from './words.ts';

const MB = 1024 * 1024;
const megabytes = (bytes?: number | null) => (bytes == null ? '' : String(Math.round((bytes / MB) * 100) / 100));
/** What the server takes. It says nothing when it leaves out a number written in another way. */
const phone = /^\+?[0-9 .-]{10,}$/;

/** A name on a messaging service, stored as "service:name". */
function HandleFields({ value, onChange, o }: { value: string; onChange: (v: string) => void; o: Options }) {
  const [stored] = useState(value),
    known = SERVICES.find(s => value.startsWith(s.id)),
    [service, setService] = useState(known?.id ?? (value ? 'other' : ''));
  const list = SERVICES.filter(s => o.messaging & s.bit || s === known),
    name = known ? value.slice(known.id.length) : value,
    picked = SERVICES.find(s => s.id === service);
  const own = picked && o.help[picked.bit],
    help: [string, string][] = own
      ? [[picked.bit === 4 ? 'Join this Discord server to get messages' : `About ${picked.label}`, own]]
      : (picked?.help ?? []);
  return (
    <div className="two">
      <Choice
        label="Messaging app"
        value={service}
        options={[
          ['', 'None'],
          ...list.map(s => [s.id, s.label] as const),
          ...(service === 'other' ? [['other', 'Other'] as const] : []),
        ]}
        onChange={id => {
          setService(id);
          onChange(id && id !== 'other' ? id : '');
        }}
      />
      {service && (
        <Field label={picked ? (picked.what ?? `${picked.label} name`) : 'Name'}>
          <input
            maxLength={1024}
            autoComplete="off"
            autoCapitalize="none"
            placeholder={picked?.placeholder}
            style={
              value === stored && value !== handleWords(value) && [16, 32, 256].includes(picked?.bit ?? 0)
                ? ({ WebkitTextSecurity: 'disc' } as CSSProperties)
                : undefined
            }
            value={name}
            onChange={e => onChange((picked?.id ?? '') + e.target.value.trim())}
          />
        </Field>
      )}
      {help.length > 0 && (
        <p className="muted people-inline people-wide">
          {picked?.bit === 16 ? 'The person gets this address from CallMeBot:' : ''}
          {help.map(([label, url]) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          ))}
        </p>
      )}
    </div>
  );
}

/** Name, contact details, space and realms. */
export function EditAccountDialog({ u }: { u: Account }) {
  const d = usePeople(),
    o = d.options,
    realms = mayRealms(d, u),
    here = domainOf(u._id) === o.ownDomain,
    fixed = here && o.emailIsName;
  const [realname, setRealname] = useState(u.realname ?? ''),
    [email, setEmail] = useState(u.email ?? ''),
    [verified, setVerified] = useState(!!u.emailVerified);
  const [number, setNumber] = useState(u.phone ?? ''),
    [handle, setHandle] = useState(u.msghandle ?? ''),
    [space, setSpace] = useState(megabytes(u.quota)),
    [groups, setGroups] = useState((u.groups ?? []).join(', '));

  const save = async () => {
    // Only what was edited is sent, so a change somebody else made meanwhile stays.
    const patch: AccountPatch = {},
      checked = verified && email.trim() !== '';
    if (realname.trim() !== (u.realname ?? '')) patch.realname = realname.trim();
    if (!fixed && email.trim().toLowerCase() !== (u.email ?? '')) patch.email = email.trim();
    if (patch.email !== undefined || (o.checksEmail && checked !== !!u.emailVerified)) patch.emailVerified = checked;
    if (number.trim() !== (u.phone ?? '')) {
      if (number.trim() && !phone.test(number.trim()))
        fail('Enter the phone number with at least 10 digits and no brackets, for example +44 20 7946 0000.');
      patch.phone = number.trim();
    }
    if (handle !== (u.msghandle ?? '')) {
      patch.msghandle =
        toHandle(handle) ??
        fail(
          handle.startsWith('callmebot:') && handle !== 'callmebot:'
            ? 'This is not an address from CallMeBot. It starts with https://api.callmebot.com/ and holds the key.'
            : 'Enter the name on the messaging app, or choose None.',
        );
    }
    if (space !== megabytes(u.quota)) patch.quota = space === '' ? null : Math.round(Number(space) * MB);
    if (realms) {
      const list = groups
        .split(',')
        .map(g => g.trim())
        .filter(Boolean);
      if (list.some(g => /["'/<>]/.test(g) || g.length > 64))
        fail('A realm has at most 64 characters and no quotes, slashes or angle brackets.');
      if (
        !sameValue(
          'groups',
          list.map(g => g.toLowerCase()),
          u.groups,
        )
      )
        patch.groups = list;
    }
    if (Object.keys(patch).length)
      await done(people.edit(u, patch, patch.emailVerified === undefined ? [] : ['email']), 'Account saved');
  };

  return (
    <Dialog title={`Edit ${nameOf(u)}`} ok="Save" wide onOk={save}>
      <div className="two">
        <Field label="Name">
          <input maxLength={256} value={realname} placeholder={u.name} onChange={e => setRealname(e.target.value)} />
        </Field>
        <Field
          label="Email address"
          hint={
            fixed
              ? 'People sign in with their email address here, so it cannot change'
              : here
                ? undefined
                : 'Cannot change in a domain where people sign in with their email address'
          }
        >
          <input
            type="email"
            maxLength={1024}
            disabled={fixed}
            value={email}
            onChange={e => {
              setEmail(e.target.value);
              setVerified(!!u.emailVerified && e.target.value.trim().toLowerCase() === u.email);
            }}
          />
        </Field>
        {(o.sms || u.phone) && (
          <Field label="Phone number">
            <input
              type="tel"
              className="people-tel"
              maxLength={64}
              value={number}
              placeholder="None"
              onChange={e => setNumber(e.target.value)}
            />
          </Field>
        )}
        <Field label="Space for files (MB)" hint="Leave empty for the server's usual limit">
          <input type="number" min={0} step="any" value={space} onChange={e => setSpace(e.target.value)} />
        </Field>
      </div>
      {o.checksEmail && email.trim() && (
        <Toggle label="The email address is confirmed" value={verified} onChange={setVerified} />
      )}
      {(o.messaging > 0 || u.msghandle) && <HandleFields value={handle} onChange={setHandle} o={o} />}
      {realms && (
        <Field
          label="Realms"
          hint="Names separated by commas. A manager in a realm only sees and manages accounts of the same realm."
        >
          <input value={groups} placeholder="None" onChange={e => setGroups(e.target.value)} />
        </Field>
      )}
    </Dialog>
  );
}

/** What an account may do on the server itself. */
export function PermissionsDialog({ u }: { u: Account }) {
  const d = usePeople(),
    mask = siteMask(d, u),
    start = siteBits(u),
    [bits, setBits] = useState(start),
    full = bits === FULL;
  return (
    <Dialog
      title={`Permissions of ${nameOf(u)}`}
      ok="Save"
      wide
      onOk={() => done(people.edit(u, { siteadmin: bits }), 'Permissions saved')}
    >
      {mask === FULL && (
        <Toggle
          label="Full administrator"
          hint="Everything on this server, including other administrators"
          value={full}
          onChange={on => setBits(on ? FULL : start === FULL ? 0 : start)}
        />
      )}
      {!full && (
        <>
          <Part title="On this server">
            <Bits list={POWERS} value={bits} onChange={setBits} disabled={b => !(mask & b)} />
          </Part>
          <Part title="Limits">
            <Bits list={BARS} value={bits} onChange={setBits} disabled={b => !(mask & b)} />
          </Part>
          {mask !== FULL && <p className="muted">You can only change permissions you may hand out yourself.</p>}
        </>
      )}
    </Dialog>
  );
}

const NO_REMOTE = 8,
  NO_DESKTOP = 65536,
  VIEW_ONLY = 256,
  NEEDS_REMOTE = NO_DESKTOP | VIEW_ONLY | 512 | 1024 | 4194304 | 8388608;
/** What an account may never do on any device. */
export function LimitsDialog({ u }: { u: Account }) {
  const [bits, setBits] = useState((u.removeRights ?? 0) >>> 0);
  const covered = (b: number) =>
    ((bits & NO_REMOTE) !== 0 && (NEEDS_REMOTE & b) !== 0) || ((bits & NO_DESKTOP) !== 0 && b === VIEW_ONLY);
  return (
    <Dialog
      title={`Limits for ${nameOf(u)}`}
      ok="Save"
      onOk={() => done(people.edit(u, { removeRights: bits }), 'Limits saved')}
    >
      <p className="muted">These apply on every device, whatever a device group or user group allows.</p>
      <Bits list={RESTRICTIONS} value={bits} onChange={setBits} disabled={covered} />
    </Dialog>
  );
}

/** What the server takes away with the second steps, whether it counts as one or not. */
const removed = (u: Account) =>
  [
    u.otpsecret && 'authenticator app',
    u.otphkeys && 'security keys',
    u.otpdev && 'phone app',
    u.otpduo && 'Duo',
    u.otpekey && 'email step',
    u.otpkeys && 'backup codes',
    u.phone && 'phone number',
  ].filter((x): x is string => !!x);
/** `steps` opens it for removing the second steps. */
export function PasswordDialog({ u, steps = false }: { u: Account; steps?: boolean }) {
  const d = usePeople(),
    o = d.options,
    { rules, note } = useRules(),
    waiting = u.passchange === -1,
    gone = removed(u),
    named = !!u.msghandle && o.steps && (o.messagingStep || domainOf(u._id) !== o.ownDomain);
  const [replace, setReplace] = useState(!steps),
    [fresh, setFresh] = useState(noPassword),
    [reset, setReset] = useState(waiting),
    [off, setOff] = useState(steps),
    [nameToo, setNameToo] = useState(true);
  const save = async () => {
    const drop = off && gone.length > 0,
      forget = off && named && nameToo;
    if (replace) {
      const wrong = problem(fresh.password, fresh.again, fresh.hint, rules);
      if (wrong) fail(wrong);
    } else if (reset === waiting && !drop && !forget) fail('Nothing to change yet.');
    if (replace || drop || reset !== waiting)
      await people.setPassword(u, {
        password: replace ? fresh.password : '',
        hint: fresh.hint,
        reset,
        removeSteps: drop,
      });
    if (forget)
      await people
        .edit(u, { msghandle: '' })
        .catch((e: Error) =>
          fail(
            `${replace || drop ? 'The rest was saved, but the' : 'The'} messaging name is still there. ${e.message}`,
          ),
        );
  };
  return (
    <Dialog
      title={`Sign-in of ${nameOf(u)}`}
      ok="Save"
      onOk={() => done(save(), replace ? 'Password changed' : 'Sign-in settings saved')}
    >
      <Toggle label="Set a new password" value={replace} onChange={setReplace} />
      {replace && (
        <>
          {note}
          <NewPassword value={fresh} onChange={setFresh} rules={rules} hint={o.hints} />
        </>
      )}
      <Toggle label="Ask for a new password at the next sign-in" value={reset} onChange={setReset} />
      {(gone.length > 0 || named) && (
        <Toggle
          label="Turn off two-step sign-in"
          hint={`${gone.length ? `Removes the ${listWords(gone)}. ` : ''}For when the person lost them.`}
          value={off}
          onChange={setOff}
        />
      )}
      {off && named && (
        <Toggle
          label="Also remove the messaging name"
          hint={`${handleWords(u.msghandle!)}. If it stays, the server can still ask for a code sent there.`}
          value={nameToo}
          onChange={setNameToo}
        />
      )}
      {!replace && !reset && ((off && gone.length > 0) || waiting) && (
        <p className="muted">The server will count the password as changed today.</p>
      )}
    </Dialog>
  );
}

const SIDE = 256;
/** The picture is cut to a square from the middle, like the one people set themselves. */
export function PictureDialog({ u }: { u: Account }) {
  const old = people.picture(u),
    canvas = useRef<HTMLCanvasElement>(null),
    [type, setType] = useState(''),
    [failed, setFailed] = useState('');
  const draw = (src: string, chosen?: () => void) => {
    const img = new Image();
    img.onload = () => {
      const c = canvas.current?.getContext('2d'),
        side = Math.min(img.width, img.height);
      if (!c) return;
      c.clearRect(0, 0, SIDE, SIDE);
      c.imageSmoothingQuality = 'high';
      c.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
      chosen?.();
    };
    img.onerror = () => {
      if (chosen) setFailed('This file is not a picture the browser can open.');
    };
    img.src = src;
  };
  useEffect(() => {
    if (old) draw(old);
  }, []);
  const choose = (f?: File) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    setFailed('');
    draw(url, () => {
      setType(f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
      URL.revokeObjectURL(url);
    });
  };
  const remove = () =>
    done(people.setPicture(u, null), 'Picture removed').then(closeDialog, (e: Error) => setFailed(e.message));
  return (
    <Dialog
      title={`Picture of ${nameOf(u)}`}
      ok={type ? 'Save' : undefined}
      onOk={() => done(people.setPicture(u, canvas.current!.toDataURL(type, 0.9)), 'Picture saved')}
    >
      <canvas ref={canvas} width={SIDE} height={SIDE} className="people-crop" aria-label="Preview" />
      <Field label="Choose a picture" hint="It is cut to a square from the middle">
        <input
          type="file"
          className="people-file"
          accept="image/png,image/jpeg,image/*"
          onChange={e => choose(e.target.files?.[0])}
        />
      </Field>
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      {old && !type && (
        <div>
          <Button kind="danger" onClick={() => void remove()}>
            Remove picture
          </Button>
        </div>
      )}
    </Dialog>
  );
}
