import { useEffect, type ReactNode } from 'react';
import {
  CalendarClock,
  CalendarX,
  CircleAlert,
  CircleCheck,
  Download,
  FileX,
  KeyRound,
  SearchX,
  Wrench,
} from 'lucide-react';
import { base } from '../../live/api.ts';
import { bytes } from '../../format.ts';
import { LIVE } from '../../mode.ts';
import { CopyLine } from '../../ui/kit.tsx';
import { serverTitle, useBrand } from '../brand/brand.ts';
import { withKey } from '../../live/door.ts';
import { dropIn, loginKey, query, serverPage } from './source.ts';
import { Note, Shell } from './shell.tsx';
import { useServerPage } from './use.ts';

const plain = (s = '') => new DOMParser().parseFromString(s, 'text/html').body.textContent ?? '';
const signIn = () => {
  const k = loginKey();
  return LIVE ? base + (k ? `?key=${k}` : '') : undefined;
};
const SignIn = () => (
  <a className="btn primary" href={signIn()}>
    Go to sign-in
  </a>
);
const Ask = () => {
  const { support } = useBrand();
  return support ? (
    <a className="btn plain" href={support.url} target="_blank" rel="noreferrer noopener">
      {support.label}
    </a>
  ) : null;
};

/** The short messages the server shows after a link in an email or a link to a device. The numbers are MeshCentral's. */
export function Say({ id, one, two }: { id: number; one: string; two: string }): ReactNode {
  const mail = <b>{one}</b>,
    user = <b>{two}</b>,
    bad = (title: string, text: ReactNode) => (
      <Note icon={CircleAlert} title={title} tone="bad">
        <p>{text}</p>
        <SignIn />
      </Note>
    );
  switch (id) {
    case 1:
    case 9:
    case 10:
      return bad(
        'This link does not work',
        id === 10
          ? 'It has expired. Links in these emails work for 30 minutes. Ask for a new email from the sign-in page.'
          : 'It was already used or part of it is missing. Ask for a new email from the sign-in page.',
      );
    case 2:
      return bad('This account does not exist', <>There is no account named {mail}.</>);
    case 3:
      return bad(
        'This link does not match the account',
        <>
          {mail} is not the address of the account {user}.
        </>,
      );
    case 4:
      return (
        <Note icon={CircleCheck} title="Already confirmed" tone="ok">
          <p>
            {mail} was confirmed for the account {user} before.
          </p>
          <SignIn />
        </Note>
      );
    case 5:
      return bad(
        'This address is already in use',
        <>Another account uses {mail}. Change the address in your account and try again.</>,
      );
    case 6:
      return (
        <Note icon={CircleCheck} title="Email address confirmed" tone="ok">
          <p>
            {mail} now belongs to the account {user}.
          </p>
          <SignIn />
        </Note>
      );
    case 7:
      return bad(
        'Email address not confirmed',
        <>
          <b>{plain(one)}</b> could not be confirmed for the account <b>{plain(two)}</b>.
        </>,
      );
    case 8:
      return (
        <Note icon={KeyRound} title="Your new password" tone="ok">
          <p>
            The password of <b>{plain(one)}</b> is now:
          </p>
          <CopyLine text={plain(two)} />
          <p>Copy it, sign in and set your own. It is not shown again.</p>
          <SignIn />
        </Note>
      );
    case 11:
      return (
        <Note icon={CalendarClock} title="This link does not work yet">
          <p>The time for it has not come. Try again later, or ask the person who sent it when it starts.</p>
          <Ask />
        </Note>
      );
    case 12:
      return (
        <Note icon={CalendarX} title="This link no longer works" tone="warn">
          <p>It has expired or was withdrawn. Ask the person who sent it for a new one.</p>
          <Ask />
        </Note>
      );
    case 13:
      return (
        <Note icon={Wrench} title="Down for maintenance" tone="warn">
          <p>The service will be back soon. Try again in a while.</p>
          <p className="muted">
            Administrators can{' '}
            <a href={LIVE ? `${base}?loginscreen=1${loginKey() ? `&key=${loginKey()}` : ''}` : undefined}>
              sign in here
            </a>
            .
          </p>
        </Note>
      );
    case 14:
      return (
        <Note icon={KeyRound} title="Reset your password">
          <p>Press the button to get a new password. The old one stops working.</p>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              const u = new URL(location.href);
              u.searchParams.set('confirm', '1');
              location.assign(u);
            }}
          >
            Reset my password
          </button>
        </Note>
      );
    default:
      return (
        <Note icon={CircleAlert} title="Something went wrong" tone="warn">
          <p>The server sent a message this page does not know.</p>
          <SignIn />
        </Note>
      );
  }
}
const titles: Record<number, string> = { 1: 'Account', 2: 'Shared device', 3: 'Maintenance', 4: 'Shared device' };
export function Message() {
  const q = query(),
    v = useServerPage(() => (LIVE ? serverPage('') : null));
  useHome();
  if (LIVE && (!dropIn || !v)) return null;
  const n = (k: string) => Number(LIVE ? v!.vars[k] : q.get(k)) || 0;
  return (
    <Shell title={titles[n('titleid')]} centre>
      <Say
        id={n('msgid') || (LIVE ? 0 : 6)}
        one={LIVE ? (v!.vars.arg1 ?? '') : 'grace@example.com'}
        two={LIVE ? (v!.vars.arg2 ?? '') : 'grace'}
      />
    </Shell>
  );
}
/** These pages only make sense where the server put something in them. */
function useHome() {
  useEffect(() => {
    if (LIVE && !dropIn) location.replace(base);
  }, []);
}

/** A file someone shared from their public folder. */
export function SharedFile() {
  const v = useServerPage(() => (LIVE ? serverPage('') : null));
  useHome();
  if (LIVE && (!dropIn || !v)) return null;
  const f = LIVE
    ? {
        ok: v!.vars.messageid === '1',
        url: withKey(v!.vars.fileurl ?? ''),
        name: v!.vars.filename,
        size: Number(v!.vars.filesize),
        cert: v!.vars.rootCert === '1',
      }
    : {
        ok: query().get('state') !== 'missing',
        url: undefined,
        name: 'Printer driver 4.2.zip',
        size: 18432000,
        cert: true,
      };
  const foot = (
    <p className="muted pub-foot">
      {f.cert && <a href={LIVE ? withKey('MeshServerRootCert.cer') : undefined}>Root certificate of this server</a>}
      <a href={LIVE ? withKey('terms') : '?page=terms'}>Terms and privacy</a>
    </p>
  );
  return (
    <Shell title={f.ok ? f.name : 'Shared file'} centre>
      {f.ok ? (
        <Note icon={Download} title={f.name}>
          <p>{Number.isFinite(f.size) ? bytes(f.size) : ''}</p>
          <a className="btn primary" href={f.url} download={LIVE ? '' : undefined}>
            <Download size={16} aria-hidden />
            Download
          </a>
          <p className="muted">Open files only from people you know.</p>
        </Note>
      ) : (
        <Note icon={FileX} title="This file is not here" tone="warn">
          <p>It was removed, or the link is not complete. Ask the person who shared it for a new link.</p>
        </Note>
      )}
      {foot}
    </Shell>
  );
}
/** The server's own "not found" page allows no scripts, so server/views has a plain copy of this for it. */
export const NotFound = () => {
  useEffect(() => {
    if (LIVE) serverTitle('');
  }, []);
  return (
    <Shell title="Page not found" centre>
      <Note icon={SearchX} title="This page does not exist">
        <p>Check the address, or start again from the beginning.</p>
        <a className="btn primary" href={LIVE ? base : '.'}>
          Go to the start page
        </a>
      </Note>
    </Shell>
  );
};
