import type { ReactNode } from 'react';
import { plural } from '../../format.ts';
import { openDialog, toast } from '../../store.ts';
import { Button, confirmFirst, Tag } from '../../ui/kit.tsx';
import { handleWords } from '../people/api.ts';
import type { Account } from './api.ts';
import {
  AppDialog,
  CodesDialog,
  KeysDialog,
  MessagingDialog,
  offerCodes,
  PhoneDialog,
  PushDialog,
  watchCodes,
} from './dialogs.tsx';
import { account } from './index.ts';
import type { StepId } from './steps.ts';

export const Row = ({
  title,
  text,
  tag,
  children,
  tall,
}: {
  title: string;
  text?: ReactNode;
  tag?: ReactNode;
  children?: ReactNode;
  tall?: boolean;
}) => (
  <div className={`setting account-row ${tall ? 'tall' : ''}`}>
    <div>
      <b>
        {title} {tag}
      </b>
      {text && <small>{text}</small>}
    </div>
    {children && <div className="row">{children}</div>}
  </div>
);
const words: Record<StepId, [title: string, text: string]> = {
  app: ['Authenticator app', 'A code from an app on your phone'],
  keys: ['Security keys', 'A key you plug in, or the fingerprint or face check of this device'],
  email: ['Codes by email', 'A code is sent to your email address when you sign in'],
  phone: ['Phone number', 'A code by text message when you sign in'],
  messaging: ['Messaging', 'A code through a messaging service when you sign in'],
  push: ['Approve on your phone', 'Answer a question on an Android phone with the agent app'],
  duo: ['Duo', 'Approve the sign-in with Duo'],
};

/** Turning a step off, with a warning when it is the last one. */
const off = (me: Account, id: StepId, title: string, run: () => Promise<void>, text = '') =>
  confirmFirst(
    title,
    'Remove',
    [
      text,
      me.works.length === 1 && me.works[0] === id
        ? `This is the only second step that counts when you sign in. ${me.steps.required ? 'This server requires one, so you have to add another right away.' : 'Without it, your password alone opens your account.'}`
        : 'You can add it again at any time.',
    ]
      .filter(Boolean)
      .join(' '),
    async () => {
      await run();
      toast('Removed', 'ok');
    },
  );

/** Every way to prove a sign-in is yours. Also shown on its own when the server requires one. */
export function Steps({ me, only }: { me: Account; only?: boolean }) {
  watchCodes(() => {
    const s = me.codes;
    return s.offered && !s.left;
  });
  const on = (id: StepId) => me.on.includes(id),
    tag = (id: StepId) =>
      on(id) ? (
        id === 'email' && !me.works.includes(id) ? (
          <Tag tone="warn">Paused</Tag>
        ) : (
          <Tag tone="ok">On</Tag>
        )
      ) : undefined;
  const row = (id: StepId, control: ReactNode, text = words[id][1]) =>
    me.offered.includes(id) && (
      <Row key={id} title={words[id][0]} text={text} tag={tag(id)}>
        {control}
      </Row>
    );
  const none = !me.works.length;
  return (
    <>
      {row(
        'app',
        on('app') ? (
          <Button onClick={() => off(me, 'app', 'Remove the authenticator app?', account.removeApp)}>Remove</Button>
        ) : (
          <Button onClick={() => openDialog(<AppDialog />)}>Add</Button>
        ),
      )}
      {row(
        'keys',
        <Button onClick={() => openDialog(<KeysDialog />)}>{me.keys.count ? 'Manage' : 'Add'}</Button>,
        me.keys.count ? plural(me.keys.count, 'key') : undefined,
      )}
      {row(
        'email',
        on('email') || (me.verified && me.email) ? (
          <Button
            onClick={() =>
              on('email')
                ? off(me, 'email', 'Stop codes by email?', () => account.setEmailStep(false))
                : void account.setEmailStep(true).then(
                    () => {
                      toast('Codes by email are on', 'ok');
                      if (none) offerCodes();
                    },
                    (e: Error) => toast(e.message, 'bad'),
                  )
            }
          >
            {on('email') ? 'Turn off' : 'Turn on'}
          </Button>
        ) : undefined,
        on('email') && !me.verified
          ? 'The server skips this until you confirm your email address'
          : !me.email
            ? 'Add an email address first'
            : !me.verified
              ? 'Confirm your email address first'
              : undefined,
      )}
      {row(
        'phone',
        me.phone ? (
          <Button onClick={() => off(me, 'phone', 'Remove your phone number?', account.removePhone)}>Remove</Button>
        ) : (
          <Button onClick={() => openDialog(<PhoneDialog />)}>Add</Button>
        ),
        me.phone,
      )}
      {row(
        'messaging',
        me.handle ? (
          <Button onClick={() => off(me, 'messaging', 'Remove messaging?', account.removeHandle)}>Remove</Button>
        ) : (
          <Button onClick={() => openDialog(<MessagingDialog />)}>Add</Button>
        ),
        me.handle && handleWords(me.handle),
      )}
      {(!none || on('push')) &&
        row(
          'push',
          on('push') ? (
            <Button onClick={() => off(me, 'push', 'Remove your phone?', account.removePush)}>Remove</Button>
          ) : (
            <Button onClick={() => openDialog(<PushDialog />)}>Add</Button>
          ),
        )}
      {row(
        'duo',
        on('duo') ? (
          <Button onClick={() => off(me, 'duo', 'Stop using Duo?', account.removeDuo)}>Remove</Button>
        ) : (
          <Button
            onClick={() =>
              void account.addDuo().then(
                () => toast('Duo added', 'ok'),
                (e: Error) => toast(e.message, 'bad'),
              )
            }
          >
            Add
          </Button>
        ),
      )}
      {!only && !none && me.codes.offered && (
        <Row
          title="Backup codes"
          tag={me.codes.left ? <Tag tone="ok">Ready</Tag> : undefined}
          text={
            me.codes.left
              ? 'For when you cannot use your other steps'
              : 'None yet. If you lose your second step, nobody can let you back in.'
          }
        >
          <Button kind={me.codes.left ? 'plain' : 'primary'} onClick={() => openDialog(<CodesDialog />)}>
            {me.codes.left ? 'View' : 'Make codes'}
          </Button>
        </Row>
      )}
    </>
  );
}
