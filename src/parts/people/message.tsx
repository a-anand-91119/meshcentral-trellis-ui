import { useState } from 'react';
import { Mail, MessageSquareOff } from 'lucide-react';
import { toast } from '../../store.ts';
import { Dialog, Empty, Field } from '../../ui/kit.tsx';
import { people } from './index.ts';
import {
  domainOf,
  handleWords,
  inRealm,
  nameOf,
  type Account,
  type PeopleData,
  type UserGroup,
  type Way,
} from './api.ts';
import { Choice, fail, usePeople } from './bits.tsx';
import { domainName } from './words.ts';

const stay: [number, string][] = [
  [0, 'Until it is dismissed'],
  [10, '10 seconds'],
  [60, '1 minute'],
  [300, '5 minutes'],
];
const longest: Record<Way, number> = { screen: 4096, push: 4096, email: 10000, sms: 160, app: 160 };

/** The ways this server can reach the person right now. The addresses are those of the record that was passed in. */
export function waysTo(d: PeopleData, u: Account): (readonly [Way, string])[] {
  const o = d.options,
    here = d.online[u._id] > 0,
    notice = inRealm(d, u);
  return [
    ...(!notice
      ? []
      : here
        ? [['screen', 'Notice on their screen'] as const]
        : o.push && u.webpush
          ? [['push', 'Push notification'] as const]
          : []),
    ...(o.mail && u.email && u.emailVerified ? [['email', `Email to ${u.email}`] as const] : []),
    ...(o.sms && u.phone ? [['sms', `Text message to ${u.phone}`] as const] : []),
    ...(o.messaging && u.msghandle ? [['app', `Message on ${handleWords(u.msghandle)}`] as const] : []),
  ];
}

const gone: Record<Way, string> = {
  screen: 'They have signed out.',
  push: 'They are signed in now.',
  email: 'There is no confirmed address any more.',
  sms: 'There is no phone number any more.',
  app: 'There is no messaging name any more.',
};
export function MessageDialog({ u, start }: { u: Account; start?: Way }) {
  const d = usePeople(),
    ways = waysTo(d, u),
    [way, setWay] = useState<Way | undefined>(start ?? ways[0]?.[0]),
    open = ways.some(([w]) => w === way);
  const [text, setText] = useState(''),
    [subject, setSubject] = useState(''),
    [url, setUrl] = useState(''),
    [seconds, setSeconds] = useState(0),
    who = nameOf(u);
  if (!way)
    return (
      <Dialog title={`Message ${who}`}>
        <Empty icon={MessageSquareOff} title={`${who} cannot be reached`}>
          <p>
            They are not signed in, and there is no confirmed email address or phone number this server could write to.
          </p>
        </Empty>
      </Dialog>
    );
  // What was meant for one screen must not go out as an email by itself, so the way only changes when somebody chooses another one.
  const choices = open ? ways : [[way, 'Choose another way'] as const, ...ways];

  const send = async () => {
    if (!text.trim()) fail('Write a message first.');
    if (!open)
      fail(
        `${gone[way]} ${ways.length ? 'Choose another way to send this.' : 'There is no other way to reach them right now.'}`,
      );
    if (way === 'email' && !subject.trim()) fail('Enter a subject.');
    if (url.trim() && !/^https?:\/\//i.test(url.trim())) fail('A link starts with https:// or http://.');
    const words = await people.tell(u, way, {
      text,
      subject: subject.trim(),
      url: way === 'screen' || way === 'push' ? url.trim() || undefined : undefined,
      seconds: way === 'screen' ? seconds : 0,
    });
    if (words) toast(words, 'ok');
  };
  return (
    <Dialog title={`Message ${who}`} unsaved={!!text.trim()} ok="Send" onOk={send}>
      {choices.length > 1 || !open ? (
        <Choice label="Send as" hint={open ? undefined : gone[way]} value={way} options={choices} onChange={setWay} />
      ) : (
        <p className="muted people-way">
          <Mail size={14} aria-hidden />
          {ways[0][1]}
        </p>
      )}
      {way === 'email' && (
        <Field label="Subject">
          <input required maxLength={1000} value={subject} onChange={e => setSubject(e.target.value)} />
        </Field>
      )}
      <Field label="Message" hint={longest[way] <= 160 ? `${longest[way] - text.length} characters left` : undefined}>
        <textarea
          required
          rows={way === 'email' ? 8 : 4}
          maxLength={longest[way]}
          value={text}
          onChange={e => setText(e.target.value)}
        />
      </Field>
      {(way === 'screen' || way === 'push') && (
        <>
          <Field label="Link (optional)" hint="Opens when they click the notice">
            <input
              type="text"
              inputMode="url"
              maxLength={2048}
              placeholder="https://"
              value={url}
              onChange={e => setUrl(e.target.value)}
            />
          </Field>
          {way === 'screen' && <Choice label="Show it" value={seconds} options={stay} onChange={setSeconds} />}
        </>
      )}
    </Dialog>
  );
}

/** To everyone who is signed in, or to the members of one user group who are. */
export function BroadcastDialog({ group }: { group?: UserGroup }) {
  const d = usePeople(),
    [text, setText] = useState(''),
    [seconds, setSeconds] = useState(0);
  // The server sends it to its own domain, and to the realms of the signed-in account if it has any.
  const here = d.users.filter(
    u =>
      d.online[u._id] && domainOf(u._id) === d.options.ownDomain && inRealm(d, u) && (!group || u.links?.[group._id]),
  ).length;
  const where = [
    group && 'in this group',
    d.options.domains.length > 0 && `in ${domainName(d.options.ownDomain).replace(/^Default/, 'the default')}`,
    d.me.groups?.length && 'in your realms',
  ]
    .filter(Boolean)
    .map(w => ` ${w}`)
    .join('');
  const send = async () => {
    if (!text.trim()) fail('Write a message first.');
    await people.broadcast({ text, seconds }, group?._id);
    toast('Message sent', 'ok');
  };
  return (
    <Dialog title={group ? `Message ${group.name}` : 'Message everyone'} unsaved={!!text.trim()} ok="Send" onOk={send}>
      <p className="muted">
        {here
          ? `Appears on the screen of everyone${where} who is signed in now: ${here === 1 ? '1 person' : `${here} people`}.`
          : `Nobody${where} is signed in right now. The message only reaches people who are.`}
      </p>
      <Field label="Message">
        <textarea required rows={4} maxLength={512} value={text} onChange={e => setText(e.target.value)} />
      </Field>
      <Choice label="Show it" value={seconds} options={stay} onChange={setSeconds} />
    </Dialog>
  );
}
