import { useEffect, useState, type ReactNode } from 'react';
import {
  Copy,
  History,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LockOpen,
  MessageCircle,
  MoreHorizontal,
  Send,
  Trash2,
  UserX,
} from 'lucide-react';
import type { Person } from '../../data/types.ts';
import { bytes, dateTime, plural } from '../../format.ts';
import { go, openDialog } from '../../store.ts';
import { ConsentDialog } from '../../ui/consent.tsx';
import {
  Button,
  confirmFirst,
  Dialog,
  Empty,
  Facts,
  Field,
  IconButton,
  Menu,
  Panel,
  Tabs,
  Tag,
  type Item,
} from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import { userKey } from '../../live/map.ts';
import type { SignInRecord } from '../account/api.ts';
import { EventList } from '../library/events.tsx';
import { gapsOf, mayAssign, mayWords, rolesFor, rolesIn } from '../roles/api.ts';
import { Gaps, NOTHING, RoleDialog } from '../roles/dialogs.tsx';
import { assign } from '../roles/work.ts';
import { people } from './index.ts';
import {
  countLinks,
  domainOf,
  factors,
  groupsOf,
  handleWords,
  inRealm,
  isFull,
  isLocked,
  LOCKED,
  managesPeople,
  mayEdit,
  mayReadNotes,
  maySetPassword,
  nameOf,
  reachOf,
  shortId,
  siteMask,
  userRoute,
  type Account,
} from './api.ts';
import { MembershipPanel, ReachPanel, SharesPanel } from './access.tsx';
import { copy, done, Face, useLoad, usePeople, useRecount, Waiting } from './bits.tsx';
import { EditAccountDialog, LimitsDialog, PasswordDialog, PermissionsDialog, PictureDialog } from './edit.tsx';
import { MessageDialog } from './message.tsx';
import {
  barWords,
  consentWords,
  date,
  domainName,
  passwordWords,
  powerWords,
  providerOf,
  restrictionWords,
  roleOf,
  stateWords,
  stepWords,
} from './words.ts';

const open = (dialog: ReactNode) => () => openDialog(dialog);
/** One line with a quiet button behind it, as on the account page. */
export const Setting = ({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) => (
  <div className="setting">
    <div>
      <b>{title}</b>
      <small className="muted">{text}</small>
    </div>
    {children}
  </div>
);
export const EditButton = ({ what, run, children = 'Edit' }: { what: string; run: () => void; children?: string }) => (
  <Button kind="quiet" aria-label={`${children} ${what}`} onClick={run}>
    {children}
  </Button>
);

function NotesDialog({ u, text, saved }: { u: Account; text: string; saved: () => void }) {
  const [v, setV] = useState(text);
  return (
    <Dialog
      title={`Notes about ${nameOf(u)}`}
      unsaved={v !== text}
      ok="Save"
      onOk={() => done(people.saveNotes(u, v, text).finally(saved), 'Notes saved')}
    >
      <Field label="Notes" hint="Only people who manage accounts can read this">
        <textarea rows={9} value={v} onChange={e => setV(e.target.value)} />
      </Field>
    </Dialog>
  );
}
function NotesPanel({ u, may }: { u: Account; may: boolean }) {
  const { value, error, reload } = useLoad(() => people.notes(u._id));
  return (
    <Panel
      title="Notes"
      action={
        may && value !== undefined ? (
          <Button
            kind="quiet"
            aria-label={value ? 'Edit notes' : 'Write notes'}
            onClick={open(<NotesDialog u={u} text={value} saved={reload} />)}
          >
            {value ? 'Edit' : 'Write'}
          </Button>
        ) : undefined
      }
    >
      {value === undefined ? (
        <Waiting error={error} />
      ) : value ? (
        <p className="people-notes">{value}</p>
      ) : (
        <p className="muted">No notes.</p>
      )}
    </Panel>
  );
}

function SignInsDialog({ u }: { u: Account }) {
  const { value, error } = useLoad<SignInRecord[]>(() => people.signIns(u._id));
  const from = (e: SignInRecord) =>
    [e.address, [e.browser, e.system].filter(Boolean).join(' on ')].filter(Boolean).join(', ');
  return (
    <Dialog title={`Sign-ins of ${nameOf(u)}`} wide>
      {!value ? (
        <Waiting error={error} />
      ) : !value.length ? (
        <Empty icon={History} title="No sign-ins recorded yet" />
      ) : (
        <div className="people-lines">
          {value.map((e, i) => (
            <div className="people-row" key={i}>
              <div>
                <b>{e.what}</b>
                <small>{from(e)}</small>
              </div>
              {!e.ok && <Tag tone="bad">Failed</Tag>}
              <small className="num">{dateTime(e.at)}</small>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}

function AccountPanel({ u, may }: { u: Account; may: boolean }) {
  const { options: o } = usePeople(),
    none = <span className="muted">None</span>,
    other = domainOf(u._id) !== o.ownDomain;
  return (
    <Panel
      title="Account"
      action={may ? <EditButton what="account" run={open(<EditAccountDialog u={u} />)} /> : undefined}
    >
      <Facts
        rows={[
          ['Name', u.realname || none],
          ['Username', u.name],
          [
            'Email address',
            u.email ? (
              <span className="people-inline">
                <a href={`mailto:${encodeURIComponent(u.email)}`}>{u.email}</a>
                {o.checksEmail && (
                  <Tag tone={u.emailVerified ? 'ok' : 'warn'}>{u.emailVerified ? 'Confirmed' : 'Not confirmed'}</Tag>
                )}
              </span>
            ) : (
              none
            ),
          ],
          ['Phone number', u.phone || (o.sms ? none : '')],
          ['Messaging app', u.msghandle ? handleWords(u.msghandle) : o.messaging ? none : ''],
          ['Domain', o.domains.length || other ? domainName(domainOf(u._id)) : ''],
          [
            'Realms',
            u.groups?.length ? (
              <span className="tags">
                {u.groups.map(g => (
                  <Tag key={g}>{g}</Tag>
                ))}
              </span>
            ) : (
              ''
            ),
          ],
          ['Space for files', u.quota == null ? 'Usual limit of the server' : bytes(u.quota)],
          ['Created', u.creation ? date(u.creation) : ''],
          [
            'ID',
            <span className="people-inline">
              <code>{u._id}</code>
              <IconButton icon={Copy} label="Copy ID" onClick={() => void copy(u._id, 'ID copied')} />
            </span>,
          ],
        ]}
      />
    </Panel>
  );
}

function SignInPanel({ u, may, own }: { u: Account; may: boolean; own: boolean }) {
  const d = usePeople(),
    provider = providerOf(u),
    steps = factors(u, d.options),
    sessions = d.online[u._id] ?? 0,
    mayReset = maySetPassword(d, u) && !provider;
  return (
    <Panel title="Sign-in">
      <Setting
        title={isLocked(u) ? 'Locked' : sessions ? stateWords(u, sessions) : 'Not signed in'}
        text={`Last sign-in: ${date(u.login)}`}
      >
        {(may || own) && (
          <EditButton what="previous sign-ins" run={open(<SignInsDialog u={u} />)}>
            History
          </EditButton>
        )}
      </Setting>
      {provider ? (
        <Setting title="Password" text={`Signs in through ${provider}`} />
      ) : (
        <Setting title="Password" text={passwordWords(u)}>
          {mayReset && (
            <EditButton what="password" run={open(<PasswordDialog u={u} />)}>
              Change
            </EditButton>
          )}
        </Setting>
      )}
      <Setting title="Two-step sign-in" text={stepWords(u, d.options)}>
        {mayReset && steps.length > 0 && (
          <EditButton what="two-step sign-in" run={open(<PasswordDialog u={u} steps />)}>
            Reset
          </EditButton>
        )}
      </Setting>
      {own && d.options.tokens && (
        <Setting title="Login tokens" text="For tools that sign in as you">
          <EditButton what="login tokens" run={() => go('account')}>
            Manage
          </EditButton>
        </Setting>
      )}
    </Panel>
  );
}

function PermissionsPanel({ u, may }: { u: Account; may: boolean }) {
  const d = usePeople(),
    limits = barWords(u).filter(w => w !== 'Cannot sign in'),
    powers = powerWords(u),
    recorded = ((u.flags ?? 0) & 2) !== 0,
    mine = rolesFor(d, u),
    [role] = mine,
    gaps = role ? gapsOf(d, u, role) : [],
    changes = rolesIn(d).some(r => mayAssign(d, u, r)),
    // The group decides about these two. Changed by hand they would only be a difference.
    byRole = role && !gaps.length ? '. Set by the group' : '';
  // What this server always does is only known for its own domain.
  const here = domainOf(u._id) === d.options.ownDomain,
    always = here ? d.options.consent : 0,
    bits = (u.consent ?? 0) | always,
    there = `the settings of ${domainName(domainOf(u._id)).replace(/^Default/, 'the default')} decide whether this counts`;
  const consent = open(
    <ConsentDialog
      title={`What users see when ${nameOf(u)} connects`}
      value={u.consent ?? 0}
      inherited={always}
      onSave={v => done(people.edit(u, { consent: v }), 'Saved')}
    />,
  );
  const record = () =>
    void report(
      people.edit(u, { flags: (u.flags ?? 0) ^ 2 }),
      recorded ? 'Recording is off for this account' : 'Recording is on for this account',
    );
  return (
    <Panel title="Permissions">
      {(mine.length > 0 || changes) && (
        <Setting
          title="Group"
          text={role ? `${mine.map(r => r.name).join(', ')}: ${(mayWords(role) || NOTHING).toLowerCase()}` : 'None'}
        >
          {changes && <EditButton what="group" run={open(<RoleDialog u={u} />)} />}
        </Setting>
      )}
      {gaps.length > 0 && (
        <div className="callout warn" role="status">
          <div>
            <b>Not as the group says</b>
            <Gaps list={gaps} u={u} />
          </div>
          {mayAssign(d, u, role) && (
            <Button onClick={() => void report(assign(u, role), 'Set as the group says')}>Set right</Button>
          )}
        </div>
      )}
      <Setting
        title="On this server"
        text={[powers.join(', ') || 'Nothing beyond their own account', ...limits].join('. ') + byRole}
      >
        {may && !byRole && siteMask(d, u) !== 0 && (
          <EditButton what="server permissions" run={open(<PermissionsDialog u={u} />)} />
        )}
      </Setting>
      <Setting title="Limits on every device" text={(restrictionWords(u.removeRights).join(', ') || 'None') + byRole}>
        {may && !byRole && <EditButton what="limits on every device" run={open(<LimitsDialog u={u} />)} />}
      </Setting>
      <Setting title="Asking the user" text={consentWords(bits)}>
        {may && <EditButton what="user consent" run={consent} />}
      </Setting>
      {(d.options.recordPeople || !here) && (
        <Setting
          title="Record sessions"
          text={
            !here
              ? `${recorded ? 'On' : 'Off'}, ${there}`
              : recorded
                ? 'On, for the kinds of session this server records'
                : 'Off for this account. A device group or user group can still turn it on.'
          }
        >
          {may && (
            <EditButton what="recording" run={record}>
              {recorded ? 'Turn off' : 'Turn on'}
            </EditButton>
          )}
        </Setting>
      )}
    </Panel>
  );
}

function ReachSummary({ u, more }: { u: Account; more: () => void }) {
  const d = usePeople(),
    teams = groupsOf(d, u._id),
    all = reachOf(d, u),
    names = all
      .flatMap(id => d.meshes.find(m => m._id === id)?.name ?? [])
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    hidden = all.length - names.length,
    devices = countLinks(u, 'node');
  const some = (list: string[]) =>
    list.length > 4 ? `${list.slice(0, 4).join(', ')} and ${list.length - 4} more` : list.join(', ');
  return (
    <Panel
      title="What they can reach"
      action={
        <EditButton what="access" run={more}>
          Open
        </EditButton>
      }
    >
      <Facts
        rows={[
          ['Groups', some(teams.map(t => t.name)) || <span className="muted">None</span>],
          [
            'Device groups',
            isFull(u) && !all.length ? (
              <span className="muted">None yet, can give themselves access</span>
            ) : (
              [some(names), hidden ? `${hidden} you cannot see` : ''].filter(Boolean).join(', ') || (
                <span className="muted">None</span>
              )
            ),
          ],
          ['Single devices', devices ? plural(devices, 'device') : ''],
        ]}
      />
    </Panel>
  );
}

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'access', label: 'Access' },
  { id: 'events', label: 'Events' },
];
function UserDetail({ u, tab }: { u: Account; tab: string }) {
  const d = usePeople(),
    o = d.options,
    may = mayEdit(d, u),
    own = u._id === d.me._id,
    name = nameOf(u),
    sessions = d.online[u._id] ?? 0,
    locked = isLocked(u),
    route = `user-${userRoute(d, u._id)}`;
  // The server only hands out events of its own domain.
  const shown = domainOf(u._id) === o.ownDomain ? tabs : tabs.filter(t => t.id !== 'events'),
    at = shown.some(t => t.id === tab) ? tab : 'overview',
    reachable = !own && managesPeople(d) && inRealm(d, u) && (sessions > 0 || (o.push && !!u.webpush)),
    mayLock = may && !own && !isFull(u) && (siteMask(d, u) & LOCKED) !== 0;
  const lock = () => people.edit(u, { siteadmin: ((u.siteadmin ?? 0) ^ LOCKED) >>> 0 });
  const items: Item[] = [
    ...(reachable
      ? o.chats.map(c => ({ label: c.name, icon: MessageCircle, run: () => people.otherChat(u, c.index) }))
      : []),
    ...(maySetPassword(d, u) && !providerOf(u)
      ? [{ label: 'Change password', icon: KeyRound, run: open(<PasswordDialog u={u} />) }]
      : []),
    ...(may && domainOf(u._id) === o.ownDomain
      ? [{ label: 'Change picture', icon: ImageIcon, run: open(<PictureDialog u={u} />) }]
      : []),
    { label: 'Previous sign-ins', icon: History, run: open(<SignInsDialog u={u} />) },
    { label: 'Copy ID', icon: Copy, run: () => void copy(u._id, 'ID copied') },
    ...(mayLock
      ? [
          'line' as const,
          locked
            ? { label: 'Unlock account', icon: LockOpen, run: () => void report(lock(), 'Account unlocked') }
            : {
                label: 'Lock account',
                icon: Lock,
                run: () =>
                  confirmFirst(
                    `Lock ${name}?`,
                    'Lock account',
                    'They are signed out at once and cannot sign in until you unlock the account. Nothing is deleted.',
                    () => done(lock(), 'Account locked'),
                  ),
              },
        ]
      : []),
    ...(may && !own
      ? [
          ...(mayLock ? [] : ['line' as const]),
          {
            label: 'Delete account',
            icon: Trash2,
            danger: true,
            run: () =>
              confirmFirst(
                `Delete ${name}?`,
                'Delete account',
                `Their files on the server, settings and access are removed for good.${o.guests && domainOf(u._id) === o.ownDomain ? ' Guest links they made keep working until somebody ends them.' : ''}`,
                () =>
                  done(
                    people.remove(u).then(() => go('users')),
                    'Account deleted',
                  ),
              ),
          },
        ]
      : []),
  ];
  return (
    <div className="page people-page">
      <header className="people-head">
        {may && domainOf(u._id) === o.ownDomain ? (
          <button
            type="button"
            className="people-picture"
            aria-label="Change picture"
            title="Change picture"
            onClick={open(<PictureDialog u={u} />)}
          >
            <Face u={u} big />
          </button>
        ) : (
          <Face u={u} big />
        )}
        <div className="people-title">
          <h1>{name}</h1>
          <p>
            <span className="status">
              <i className={`dot ${locked ? 'bad' : sessions ? 'ok' : 'off'}`} />
              {stateWords(u, sessions)}
            </span>
            <span>
              {rolesFor(d, u)
                .map(r => r.name)
                .join(', ') || roleOf(u)}
            </span>
            {u.name !== name && <span>{u.name}</span>}
            {own && <Tag>You</Tag>}
          </p>
        </div>
        <div className="row">
          {reachable && (
            <Button icon={MessageCircle} onClick={() => people.chat(u)}>
              Chat
            </Button>
          )}
          {managesPeople(d) && (
            <Button icon={Send} onClick={open(<MessageDialog u={u} />)}>
              Message
            </Button>
          )}
          <Menu align="right" label="More actions" className="btn plain icon" items={items}>
            <MoreHorizontal size={16} aria-hidden />
          </Menu>
        </div>
      </header>
      <div className="people-tabs">
        <Tabs
          label="Account sections"
          tabs={shown}
          value={at}
          onChange={t => go(t === 'overview' ? route : `${route}-${t}`)}
        />
      </div>
      {at === 'overview' && (
        <div className="overview">
          <div className="stack">
            <AccountPanel u={u} may={may} />
            <ReachSummary u={u} more={() => go(`${route}-access`)} />
          </div>
          <div className="stack">
            <SignInPanel u={u} may={may} own={own} />
            <PermissionsPanel u={u} may={may} />
            {mayReadNotes(d, u) && <NotesPanel u={u} may={may} />}
          </div>
        </div>
      )}
      {at === 'access' && (
        <div className="people-halves">
          <div className="stack">
            <ReachPanel who={u} on="group" />
            <ReachPanel who={u} on="device" />
          </div>
          <div className="stack">
            <MembershipPanel u={u} />
            {o.guests && domainOf(u._id) === o.ownDomain && <SharesPanel u={u} />}
          </div>
        </div>
      )}
      {at === 'events' &&
        (domainOf(u._id) === o.ownDomain ? (
          <Panel flush>
            <EventList user={userKey(u._id)} tools />
          </Panel>
        ) : (
          <Panel>
            <Empty icon={History} title="These events are not available">
              <p>The server only hands out the events of accounts in your own domain.</p>
            </Empty>
          </Panel>
        ))}
    </div>
  );
}

const plain = (id = '') => {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
};
export function UserPage({ p, id, tab = '' }: { p?: Person; id?: string; tab?: string }) {
  const d = usePeople(),
    wanted = plain(id ?? p?.id),
    u =
      d.users.find(x => x._id === wanted) ??
      d.users.find(x => shortId(x._id) === wanted && domainOf(x._id) === d.options.ownDomain);
  useRecount(wanted);
  useEffect(() => {
    document.querySelector('.body')?.scrollTo?.(0, 0);
  }, [tab]);
  if (!u)
    return (
      <div className="page">
        <Empty icon={UserX} title="This account is not here">
          <p>It was deleted, or you may not see it.</p>
          <Button onClick={() => go('users')}>All accounts</Button>
        </Empty>
      </div>
    );
  return <UserDetail key={`${u._id} ${u.creation}`} u={u} tab={tab} />;
}
