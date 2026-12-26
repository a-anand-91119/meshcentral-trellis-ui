import { useEffect } from 'react';
import { ChevronRight, KeyRound, LogOut, Plus, Trash2 } from 'lucide-react';
import { ago, dateOnly, dateTime, plural } from '../../format.ts';
import { signOut } from '../../live/backend.ts';
import { useRaw } from '../../live/core.ts';
import { usePref } from '../../live/prefs.ts';
import { LIVE } from '../../mode.ts';
import { go, openDialog, setTheme, toast, useStore, type Theme } from '../../store.ts';
import { Button, confirmFirst, IconButton, PageHead, Panel, Segmented, Tag } from '../../ui/kit.tsx';
import {
  BrowserNotices,
  CodesDialog,
  dateWords,
  DeleteDialog,
  EmailDialog,
  GroupDialog,
  LanguageDialog,
  MessagingDialog,
  NoticesDialog,
  noticeWords,
  NoTokens,
  PasswordDialog,
  PhoneDialog,
  PictureDialog,
  SignInsDialog,
  TokenDialog,
  useLoad,
  VerifyDialog,
  Wait,
} from './dialogs.tsx';
import { fixedTheme } from './duties.tsx';
import { account } from './index.ts';
import { Row, Steps } from './security.tsx';
import { handleWords } from '../people/api.ts';
import type { Account as Me, Token } from './api.ts';

const initials = (name: string) =>
  name
    .split(' ')
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
/** "Changed 41 days ago. Must be changed in 3 days." */
function passwordWords(me: Me): string {
  const s = me.passwordSince,
    end = me.passwordEnds,
    now = Date.now() / 1000;
  if (s === -1) return 'Must be changed the next time you sign in';
  const left = end ? end - now : 0,
    when = !end
      ? ''
      : left <= 0
        ? 'Must be changed the next time you sign in'
        : `Must be changed in ${left < 3600 ? plural(Math.max(1, Math.floor(left / 60)), 'minute') : left < 86400 ? plural(Math.floor(left / 3600), 'hour') : plural(Math.floor(left / 86400), 'day')}`;
  return [s ? `Changed ${ago((now - s) / 60)}` : '', when].filter(Boolean).join('. ');
}

/** Everything about the signed-in person: who they are, how they sign in, what they hear about. */
export function Account() {
  const me = account.use(),
    theme = useStore(s => s.theme),
    fixed = useRaw(fixedTheme),
    notices = Number(usePref('notifications', '0')) || 0;
  usePref('loctag');
  usePref('_clock');
  useEffect(() => {
    void account.rules();
  }, []); // brings the password's end date
  const open = !me.locked,
    own = open && !me.elsewhere,
    steps = open && me.steps.here;
  const contact = (id: 'phone' | 'messaging') => open && !me.steps.frozen && !(steps && me.offered.includes(id));
  return (
    <div className="page narrow">
      <div className="account-head">
        {open ? (
          <button
            type="button"
            className="account-picture"
            onClick={() => openDialog(<PictureDialog />)}
            aria-label="Change your picture"
            title="Change your picture"
          >
            {me.picture ? <img src={me.picture} alt="" /> : initials(me.shown)}
          </button>
        ) : (
          <span className="account-picture" style={{ display: 'grid', placeItems: 'center' }}>
            {me.picture ? <img src={me.picture} alt="" /> : initials(me.shown)}
          </span>
        )}
        <PageHead
          title={me.shown || 'Account'}
          sub={[me.shown !== me.name && me.name, me.email].filter(Boolean).join(', ')}
        >
          {me.canSignOut && (
            <Button icon={LogOut} onClick={() => (LIVE ? void signOut() : go('login'))}>
              Sign out
            </Button>
          )}
        </PageHead>
      </div>
      {me.locked && (
        <div className="account-note plain" role="status">
          <p>{me.locked}</p>
        </div>
      )}
      {steps && !me.steps.frozen && !me.works.length && me.offered.length > 0 && (
        <div className="account-note" role="status">
          <p>Only your password protects this account. Add a second step below, such as an authenticator app.</p>
        </div>
      )}
      {steps && !me.steps.frozen && me.steps.warnSingle && me.single && me.codes.offered && !me.codes.left && (
        <div className="account-note" role="status">
          <p>You have one second step and no backup codes. If you lose it, nobody can let you back in.</p>
          <Button onClick={() => openDialog(<CodesDialog />)}>Make backup codes</Button>
        </div>
      )}

      {(own || contact('phone') || contact('messaging') || steps) && (
        <Panel title="Sign-in and security">
          {own ? (
            <>
              <Row
                title="Email address"
                tall={me.checksEmail && !me.verified}
                text={me.email || 'None. You need one to get back in when you forget your password.'}
                tag={
                  me.email && me.checksEmail ? (
                    <Tag tone={me.verified ? 'ok' : 'warn'}>{me.verified ? 'Confirmed' : 'Not confirmed'}</Tag>
                  ) : undefined
                }
              >
                {me.email && me.checksEmail && !me.verified && (
                  <Button onClick={() => openDialog(<VerifyDialog />)}>Confirm</Button>
                )}
                {!me.emailIsName && (
                  <Button onClick={() => openDialog(<EmailDialog />)}>{me.email ? 'Change' : 'Add'}</Button>
                )}
              </Row>
              <Row title="Password" text={passwordWords(me)}>
                <Button onClick={() => openDialog(<PasswordDialog />)}>Change</Button>
              </Row>
            </>
          ) : (
            me.elsewhere && <Row title="Password and email" text={me.elsewhere} />
          )}
          {steps &&
            (me.steps.frozen ? (
              <Row
                title="Second steps"
                text="An administrator has locked these for everyone"
                tag={me.on.length ? <Tag tone="ok">On</Tag> : undefined}
              />
            ) : (
              <Steps me={me} />
            ))}
          {contact('phone') && me.sms && (
            <Row title="Phone number" text={me.phone ?? 'For messages from this server'}>
              {me.phone ? (
                <Button
                  onClick={() =>
                    confirmFirst(
                      'Remove your phone number?',
                      'Remove',
                      'The server can no longer send you text messages.',
                      async () => {
                        await account.removePhone();
                        toast('Removed', 'ok');
                      },
                    )
                  }
                >
                  Remove
                </Button>
              ) : (
                <Button onClick={() => openDialog(<PhoneDialog />)}>Add</Button>
              )}
            </Row>
          )}
          {contact('messaging') && me.messaging && (
            <Row title="Messaging" text={me.handle ? handleWords(me.handle) : 'For messages from this server'}>
              {me.handle ? (
                <Button
                  onClick={() =>
                    confirmFirst(
                      'Remove messaging?',
                      'Remove',
                      'The server can no longer send you messages there.',
                      async () => {
                        await account.removeHandle();
                        toast('Removed', 'ok');
                      },
                    )
                  }
                >
                  Remove
                </Button>
              ) : (
                <Button onClick={() => openDialog(<MessagingDialog />)}>Add</Button>
              )}
            </Row>
          )}
          {steps && (
            <Row title="Previous sign-ins" text="When and from where someone signed in to this account">
              <Button onClick={() => openDialog(<SignInsDialog />)}>View</Button>
            </Row>
          )}
        </Panel>
      )}

      <Panel title="Preferences">
        <Row tall title="Theme" text={fixed ? 'Set for everyone by the administrator' : 'Auto follows your computer'}>
          {!fixed && (
            <Segmented<Theme>
              label="Theme"
              value={theme}
              onChange={setTheme}
              options={[
                { id: 'auto', label: 'Auto' },
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
              ]}
            />
          )}
        </Row>
        {open && (
          <Row title="Language and dates" text={dateWords()}>
            <Button onClick={() => openDialog(<LanguageDialog />)}>Change</Button>
          </Row>
        )}
        {open && (
          <Row title="Notifications" text={noticeWords(notices)}>
            <Button onClick={() => openDialog(<NoticesDialog />)}>Change</Button>
          </Row>
        )}
        <BrowserNotices />
      </Panel>
      {open && me.tokens && <Tokens />}
      <Groups />
      {own && (
        <Panel title="Delete account">
          <Row title="Delete this account" text="Removes your files, settings and access">
            <Button kind="danger" onClick={() => openDialog(<DeleteDialog />)}>
              Delete
            </Button>
          </Row>
        </Panel>
      )}
    </div>
  );
}
function Tokens() {
  const [list, why, reload] = useLoad<Token[]>(account.tokens),
    dialog = useStore(s => s.dialog);
  useEffect(() => account.watchTokens(reload), []);
  useEffect(() => {
    if (!dialog) reload();
  }, [dialog]);
  const words = (t: Token) =>
    [
      t.user,
      t.expires ? `expires ${dateTime(t.expires)}` : 'never expires',
      t.created ? `made ${dateOnly(t.created)}` : '',
    ]
      .filter(Boolean)
      .join(', ');
  return (
    <Panel
      title="Login tokens"
      action={
        <Button kind="quiet" icon={KeyRound} onClick={() => openDialog(<TokenDialog />)}>
          New token
        </Button>
      }
    >
      {why ? (
        <p className="failed" role="alert">
          {why}
        </p>
      ) : !list ? (
        <Wait />
      ) : !list.length ? (
        <NoTokens />
      ) : (
        <ul className="account-list">
          {list.map(t => (
            <li key={t.user}>
              <div>
                <b>{t.name}</b>
                <small>{words(t)}</small>
              </div>
              <IconButton
                icon={Trash2}
                label={`Remove ${t.name}`}
                onClick={() =>
                  confirmFirst(
                    'Remove this login token?',
                    'Remove',
                    `Anything that signs in with "${t.name}" stops working right away.`,
                    async () => {
                      await account.removeToken(t);
                      toast('Login token removed', 'ok');
                    },
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
function Groups() {
  const list = account.useGroups(),
    no = account.noGroups();
  return (
    <Panel
      title="Device groups"
      action={
        !no && (
          <Button kind="quiet" icon={Plus} onClick={() => openDialog(<GroupDialog />)}>
            New group
          </Button>
        )
      }
    >
      {no && <p className="muted">{no}</p>}
      {list.length ? (
        <ul className="account-list">
          {list.map(g => (
            <li key={g.id}>
              <a href={`#group-${g.id}`}>
                <b className="clip">{g.name}</b>
                <small>{[g.rights, plural(g.devices, 'device')].join(', ')}</small>
              </a>
              <ChevronRight size={15} aria-hidden className="muted" />
            </li>
          ))}
        </ul>
      ) : (
        !no && <p className="muted">No device groups yet. Make one to add your first device.</p>
      )}
    </Panel>
  );
}
