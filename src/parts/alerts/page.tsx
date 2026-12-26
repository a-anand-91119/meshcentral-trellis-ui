import { useState, type ReactNode } from 'react';
import { AppWindow, BellRing, Mail, MessageSquare, Plus, ServerOff, type LucideIcon } from 'lucide-react';
import { useRaw } from '../../live/core.ts';
import { usePref } from '../../live/prefs.ts';
import { openDialog, toast } from '../../store.ts';
import { Button, confirmFirst, Empty, PageHead, Panel, Tag } from '../../ui/kit.tsx';
import {
  EmailDialog,
  MessagingDialog,
  NoticesDialog,
  SLACK,
  useBrowserNotices,
  VerifyDialog,
} from '../account/dialogs.tsx';
import { account } from '../account/index.ts';
import { Act } from '../groups/bits.tsx';
import { groups } from '../groups/service.ts';
import { handleWords } from '../people/api.ts';
import { BIT, type Place, type WayId } from './api.ts';
import { alerts } from './index.ts';
import { PickDevice, Told, type Column } from './told.tsx';

const mask = (way: WayId) => Object.values(BIT[way]).reduce((a, b) => a | b, 0);
type Me = ReturnType<typeof account.use>;

function Way({
  icon: Icon,
  title,
  tag,
  tone,
  children,
  actions,
}: {
  icon: LucideIcon;
  title: string;
  tag: string;
  tone?: 'ok' | 'warn';
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="panel alerts-way" aria-label={title}>
      <header>
        <h3>
          <Icon size={16} aria-hidden />
          {title}
        </h3>
        <Tag tone={tone}>{tag}</Tag>
      </header>
      <div className="alerts-text">{children}</div>
      {actions && <div className="row">{actions}</div>}
    </section>
  );
}
const Off = ({ admin }: { admin: boolean }) =>
  admin ? (
    <p>
      <a href="#server-features">How to switch it on</a>
    </p>
  ) : (
    <p>Only an administrator can turn it on.</p>
  );
const Waiting = () => (
  <p className="alerts-wait">Something is ticked for this below. Nothing is sent until this is set up.</p>
);

function BrowserCards() {
  const b = useBrowserNotices(),
    me = account.use(),
    on = b.now === 'granted';
  return (
    <>
      <Way
        icon={AppWindow}
        title="In the browser"
        tag="Ready"
        tone="ok"
        actions={
          <Button aria-label="Sound and group name" onClick={() => openDialog(<NoticesDialog />)}>
            Sound
          </Button>
        }
      >
        <p>In the bell of this interface, while it is open.</p>
      </Way>
      <Way
        icon={BellRing}
        title="Browser notifications"
        tag={on ? 'Ready' : b.now === 'denied' ? 'Blocked' : b.now === 'none' ? 'Not possible' : 'Not set up'}
        tone={on ? 'ok' : b.now === 'denied' ? 'warn' : undefined}
        actions={b.button}
      >
        <p>
          {on
            ? 'The same alerts, also on your screen while this window is in the background.'
            : b.now === 'default'
              ? 'Shows the same alerts on your screen while this window is in the background.'
              : b.now === 'denied'
                ? 'Allow notifications for this address in the settings of your browser.'
                : b.words}
        </p>
        {on && (
          <p className="muted">
            {me.push.server
              ? `With no window open, ${b.pushed ? 'only' : 'not even'} chat requests and messages from administrators arrive. Alerts about devices do not.`
              : 'With no window open, nothing arrives.'}
          </p>
        )}
      </Way>
    </>
  );
}
function MailCard({ me, on, waits }: { me: Me; on: boolean; waits: boolean }) {
  const own = !me.locked && !me.elsewhere && !me.emailIsName,
    ready = on && !!me.email && me.verified,
    base = { icon: Mail, title: 'Email' };
  if (!on)
    return (
      <Way {...base} tag="Switched off on this server">
        {waits && <Waiting />}
        <Off admin={me.admin} />
      </Way>
    );
  const change = own && (
    <Button onClick={() => openDialog(<EmailDialog />)}>{me.email ? 'Change' : 'Add an address'}</Button>
  );
  if (!me.email)
    return (
      <Way {...base} tag="Not set up" actions={change}>
        <p>Your account has no email address.{!own && ' Ask an administrator to add one.'}</p>
        {waits && <Waiting />}
      </Way>
    );
  if (!ready)
    return (
      <Way
        {...base}
        tag="Needs confirmation"
        tone="warn"
        actions={
          <>
            {me.checksEmail && !me.locked && (
              <Button kind="primary" onClick={() => openDialog(<VerifyDialog />)}>
                Confirm
              </Button>
            )}
            {change}
          </>
        }
      >
        <p className="alerts-name">{me.email}</p>
        <p>
          {me.checksEmail
            ? 'Open the link in the email from this server. Until then nothing else is sent there.'
            : 'This server only writes to confirmed addresses. An administrator can mark yours as confirmed on your page in Users.'}
        </p>
        {waits && <Waiting />}
      </Way>
    );
  return (
    <Way
      {...base}
      tag="Ready"
      tone="ok"
      actions={
        <>
          {alerts.mayTest() && (
            <Act
              run={() =>
                alerts.test('mail').then(() => toast('The server sent the test. It can take a minute to arrive.', 'ok'))
              }
            >
              Send a test
            </Act>
          )}
          {change}
        </>
      }
    >
      <p className="alerts-name">{me.email}</p>
    </Way>
  );
}
/** "Slack" once it is chosen or when there is nothing else, otherwise the word for all of them. */
const serviceName = (me: Me) =>
  me.handle ? handleWords(me.handle).split(',')[0] : me.messaging?.length === 1 ? me.messaging[0].label : 'Messaging';
function MessageCard({ me, on, waits }: { me: Me; on: boolean; waits: boolean }) {
  const list = me.messaging ?? [],
    slack = list.some(x => x.service === SLACK),
    own = !me.locked && !me.steps.frozen,
    others = list.filter(x => x.service !== SLACK).map(x => x.label),
    isSlack = !!me.handle?.startsWith('slack:'),
    base = {
      icon: MessageSquare,
      title: me.handle || !slack ? serviceName(me) : others.length ? 'Slack and others' : 'Slack',
    };
  if (!on || !list.length)
    return (
      <Way {...base} title="Slack and others" tag="Switched off on this server">
        {waits && <Waiting />}
        <Off admin={me.admin} />
      </Way>
    );
  const why = me.locked
    ? undefined
    : me.steps.frozen
      ? 'An administrator has locked second steps, and messaging belongs to them.'
      : undefined;
  if (!me.handle)
    return (
      <Way
        {...base}
        tag="Not set up"
        actions={
          own && (
            <>
              {slack && (
                <Button kind="primary" onClick={() => openDialog(<MessagingDialog start={SLACK} only />)}>
                  Set up Slack
                </Button>
              )}
              {others.length > 0 && (
                <Button onClick={() => openDialog(<MessagingDialog start={slack ? undefined : list[0].service} />)}>
                  {slack ? 'Another service' : `Set up ${others.length > 1 ? 'messaging' : others[0]}`}
                </Button>
              )}
            </>
          )
        }
      >
        <p>
          {slack ? 'Alerts arrive in a Slack channel, or in your own messages there.' : 'Alerts arrive as a message.'}
          {slack && others.length > 0 && ` Also possible: ${others.join(', ')}.`}
        </p>
        {why && <p className="muted">{why}</p>}
        {waits && <Waiting />}
      </Way>
    );
  return (
    <Way
      {...base}
      tag="Ready"
      tone="ok"
      actions={
        <>
          {alerts.mayTest() && (
            <Act
              run={() =>
                alerts
                  .test('msg')
                  .then(() =>
                    toast(
                      isSlack
                        ? 'Handed to Slack. Look in the channel: the server cannot see if it arrived.'
                        : 'The server sent the test message',
                      'ok',
                    ),
                  )
              }
            >
              Send a test
            </Act>
          )}
          {own && (
            <Button onClick={() => openDialog(<MessagingDialog start={isSlack ? SLACK : undefined} only={isSlack} />)}>
              Change
            </Button>
          )}
          {own && (
            <Button
              onClick={() =>
                confirmFirst(
                  `Remove ${serviceName(me)}?`,
                  'Remove',
                  `The server can no longer send you messages there.${me.on.includes('messaging') ? ' It is also one of your second steps for signing in, and that goes too.' : ''}`,
                  async () => {
                    await account.removeHandle();
                    toast('Removed', 'ok');
                  },
                )
              }
            >
              Remove
            </Button>
          )}
        </>
      }
    >
      <p className="alerts-name">{handleWords(me.handle)}</p>
      {me.on.includes('messaging') && <p>Codes for signing in can be sent there too.</p>}
      {isSlack && (
        <p className="muted">
          If this webhook is removed in Slack, the server does not notice, and alerts stop without a word.
          {!alerts.mayTest() && ' To check it, set it up again: the code is the test.'}
        </p>
      )}
    </Way>
  );
}

/** Everything about being told when something happens to a device. Only for the signed-in account. */
export function AlertsPage() {
  const me = account.use(),
    wide = Number(usePref('notifications', '0')) || 0,
    { places, server, locked } = useRaw(() => ({
      places: alerts.places(),
      server: alerts.server(),
      locked: groups.options().settingsLocked,
    }));
  const [added, setAdded] = useState<{ id: string; name: string; group: string }[]>([]);
  const waits = (way: WayId) => places.some(p => !p.missing && p.bits & mask(way)),
    msg = server.msg && !!me.messaging?.length;
  const columns: Column[] = [
    { way: 'web', name: 'In the browser', ready: true },
    ...(server.mail ? [{ way: 'mail' as const, name: 'Email', ready: !!me.email && me.verified }] : []),
    ...(msg ? [{ way: 'msg' as const, name: serviceName(me), ready: !!me.handle }] : []),
  ];
  // Devices that were picked here stay in the table until the page is left, also with nothing ticked.
  const extra = added
    .filter(d => !places.some(p => 'device' in p.on && p.on.device === d.id))
    .map((d): Place => ({
      key: `new ${d.id}`,
      on: { device: d.id },
      name: d.name,
      href: `#device-${d.id}-overview`,
      bits: 0,
      device: true,
      groupName: d.group,
      group: places.find(p => !p.device && p.name === d.group)?.key,
      kind: places.find(p => !p.device && p.name === d.group)?.kind,
    }));
  const taken = [...places, ...extra].flatMap(p => ('device' in p.on ? [p.on.device] : []));
  return (
    <div className="page alerts-page">
      <PageHead
        page="alerts"
        title="Alerts"
        sub="What this server tells you about devices, and where. Only for your account."
      />
      {(locked || me.locked) && (
        <div className="account-note plain" role="status">
          <p>
            {me.locked}
            {locked
              ? ' You can see what is set here, but not change it.'
              : ' You can still choose what you are told about.'}
          </p>
        </div>
      )}
      {!server.mail && !msg && (
        <div className="account-note plain" role="status">
          <p>This server sends no emails and no messages, so alerts only show up in the browser.</p>
        </div>
      )}
      <section className="stack alerts-part" aria-labelledby="alerts-where">
        <h2 id="alerts-where">Where alerts go</h2>
        <div className="alerts-ways">
          <BrowserCards />
          <MailCard me={me} on={server.mail} waits={waits('mail')} />
          <MessageCard me={me} on={server.msg} waits={waits('msg')} />
        </div>
      </section>
      {!places.length ? (
        <Panel title="What I am told about">
          <Empty icon={ServerOff} title="No device groups">
            <p>You are told about devices you have access to. There are none yet.</p>
          </Empty>
        </Panel>
      ) : (
        <Told
          places={[...places, ...extra]}
          columns={columns}
          wide={wide}
          locked={locked}
          action={
            !locked && (
              <Button
                kind="quiet"
                icon={Plus}
                onClick={() => openDialog(<PickDevice taken={taken} onPick={d => setAdded(a => [...a, d])} />)}
              >
                One device
              </Button>
            )
          }
        />
      )}
      <div className="alerts-notes">
        <Panel title="Good to know">
          <ul className="alerts-list">
            <li>
              <b>In the browser</b> you hear about everything at once, also about a break of a few seconds.
            </li>
            {(server.mail || msg) && (
              <li>
                <b>{server.mail ? (msg ? 'Emails and messages' : 'Emails') : 'Messages'}</b> collect what happens:{' '}
                {[
                  server.mail && '5 minutes for an email, unless the administrator chose another time',
                  msg && '1 minute for a message',
                ]
                  .filter(Boolean)
                  .join(', ')}
                . A device that is back by then is not mentioned. A longer break is.
              </li>
            )}
            {(server.mail || msg) && (
              <li>
                <b>Asks for help</b> is sent at once. It comes from the menu of the agent on the computer.
              </li>
            )}
            <li>
              <b>After a restart of the server</b> every device connects anew, and you are told so.
            </li>
            <li>
              <b>Intel AMT</b> means somebody opened or closed a hardware desktop or serial session. It can only be
              switched for all devices together.
            </li>
          </ul>
        </Panel>
        {msg && me.messaging!.some(x => x.service === SLACK) && <Shared me={me} />}
      </div>
    </div>
  );
}
function Shared({ me }: { me: Me }) {
  const codes = me.steps.here && me.offered.includes('messaging'),
    admin = alerts.mayTest();
  return (
    <Panel title="A Slack channel for the whole team">
      <p>One account can hold one webhook. There are two ways to share a channel:</p>
      <ul className="alerts-list">
        <li>
          <b>Everybody on their own.</b> Each person sets up the same webhook here and ticks their own groups. If two
          people tick the same group, the channel gets it twice.
        </li>
        <li>
          <b>One account for the channel</b>, for example "alerts".{' '}
          {admin ? (
            <>
              Make it in <a href="#users">Users</a>, give
            </>
          ) : (
            'An administrator makes it, gives'
          )}{' '}
          it access to the device groups (no rights are needed) and the webhook as its messaging name. Then sign in as
          that account once and tick the events on this page. Nobody else can do that part for it, not even an
          administrator.
        </li>
      </ul>
      {codes && (
        <p className="alerts-wait">
          On this server a messaging name is also a second step for signing in. The codes are sent to the channel, where
          everybody can read them, so choose the second way: then this only concerns the account of the channel. Whoever
          signs in as that account needs to see the channel.
          {me.admin &&
            ' To switch this off for everybody, set "msg2factor" to false under "passwordRequirements" in config.json.'}
        </p>
      )}
    </Panel>
  );
}
