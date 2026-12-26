import { useState, type ReactNode } from 'react';
import { toast } from '../../store.ts';
import { Button, Dialog, Field, Segmented, Toggle } from '../../ui/kit.tsx';
import type { Rules } from '../door/api.ts';
import { NewPassword, noPassword } from '../door/newpass.tsx';
import { problem } from '../door/rules.ts';
import { people } from './index.ts';
import {
  BARS,
  domainOf,
  FULL,
  mayEditGroup,
  POWERS,
  siteMask,
  type GroupPatch,
  type NewAccount,
  type PeopleData,
  type UserGroup,
} from './api.ts';
import { Bits, Choice, done, fail, Part, useLoad, usePeople } from './bits.tsx';
import { domainName, givenWords } from './words.ts';

/** The rules for passwords on this server, and what to show when they cannot be read. The server checks again anyway. */
export function useRules(): { rules: Rules; note?: ReactNode } {
  const { value, error, busy, reload } = useLoad(() => people.rules());
  return {
    rules: value ?? {},
    note:
      error || (busy && !value) ? (
        <p className="muted people-inline" role="status">
          {error ? (
            <>
              {error} The server still checks them.
              <Button kind="quiet" onClick={reload}>
                Try again
              </Button>
            </>
          ) : (
            'Reading the rules for passwords'
          )}
        </p>
      ) : undefined,
  };
}
const domainChoices = (d: PeopleData) => d.options.domains.map(x => [x, domainName(x)] as const);

type Role = 'default' | 'plain' | 'full' | 'chosen';
export function NewAccountDialog() {
  const d = usePeople(),
    o = d.options,
    { rules, note } = useRules(),
    mask = siteMask(d);
  const [v, setV] = useState({ domain: o.ownDomain, username: '', realname: '', email: '' }),
    put = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const [how, setHow] = useState<'typed' | 'random'>('typed'),
    [fresh, setFresh] = useState(noPassword),
    [change, setChange] = useState(true);
  const [verified, setVerified] = useState(false),
    [invite, setInvite] = useState(false),
    [clean, setClean] = useState(false),
    [role, setRole] = useState<Role>('default'),
    [bits, setBits] = useState(0);
  const email = v.email.trim(),
    username = o.emailIsName ? email : v.username.trim(),
    inviting = invite && o.mail && email !== '';

  const create = async () => {
    if (o.emailIsName && !email) fail('Enter an email address. People sign in with it here.');
    if (!username) fail('Enter a username.');
    if (/[\s,/\\"<>]/.test(username) || username.startsWith('~'))
      fail('A username has no spaces, commas, quotes or slashes and does not start with "~".');
    if (how === 'typed') {
      const wrong = problem(fresh.password, fresh.again, '', rules);
      if (wrong) fail(wrong.replace('new password', 'password'));
    }
    const account: NewAccount = {
      username,
      realname: v.realname.trim(),
      email,
      randomPassword: how === 'random',
      password: fresh.password,
      resetNextLogin: inviting || change,
      emailVerified: inviting || (verified && email !== ''),
      invite: inviting,
      removeEvents: clean,
      ...(o.domains.length ? { domain: v.domain } : {}),
      ...(role === 'default' ? {} : { siteadmin: role === 'full' ? FULL : role === 'plain' ? 0 : bits }),
    };
    const made = await people.create(account),
      given = made ? givenWords(people.data(), role === 'default' ? made : { ...made, siteadmin: 0 }) : '';
    toast(
      [
        'Account made',
        given && `This server gave it: ${given}`,
        inviting && `It was asked to email ${email}, but does not say whether that worked`,
      ]
        .filter(Boolean)
        .join('. '),
      'ok',
    );
  };

  return (
    <Dialog title="New account" ok="Create account" wide onOk={create}>
      <Part title="Person">
        {o.domains.length > 0 && (
          <Choice label="Domain" value={v.domain} options={domainChoices(d)} onChange={domain => put({ domain })} />
        )}
        <div className="two">
          {!o.emailIsName && (
            <Field label="Username">
              <input
                required
                maxLength={64}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={v.username}
                onChange={e => put({ username: e.target.value })}
              />
            </Field>
          )}
          <Field label="Name (optional)">
            <input
              maxLength={256}
              autoComplete="off"
              value={v.realname}
              onChange={e => put({ realname: e.target.value })}
            />
          </Field>
          <Field
            label={o.emailIsName ? 'Email address' : 'Email address (optional)'}
            hint={
              o.emailIsName
                ? 'This is also the username'
                : o.checksEmail && !email
                  ? 'Without one, the person is asked for it at the first sign-in'
                  : undefined
            }
          >
            <input
              type="email"
              required={o.emailIsName}
              maxLength={256}
              autoComplete="off"
              value={v.email}
              onChange={e => put({ email: e.target.value })}
            />
          </Field>
        </div>
      </Part>
      <Part title="Sign-in">
        <Segmented
          label="Who chooses the password"
          value={how}
          onChange={setHow}
          options={[
            { id: 'typed', label: 'Set a password' },
            { id: 'random', label: 'Random password' },
          ]}
        />
        {how === 'typed' ? (
          <>
            {note}
            <NewPassword value={fresh} onChange={setFresh} rules={rules} hint={false} label="Password" />
          </>
        ) : (
          <p className="muted">
            The server makes one up and does not show it.{' '}
            {o.mail
              ? 'Send an invitation so the person gets it, or set another one later.'
              : 'Set another one later, on the page of the account.'}
          </p>
        )}
        {o.mail && email && (
          <Toggle
            label="Send an invitation"
            hint={`An email to ${email} with the username and password. The person chooses a new password at the first sign-in.`}
            value={invite}
            onChange={setInvite}
          />
        )}
        {!inviting && (
          <Toggle label="Ask for a new password at the first sign-in" value={change} onChange={setChange} />
        )}
        {!inviting && o.checksEmail && email && (
          <Toggle
            label="The email address is confirmed"
            hint="Leave off to have the person confirm it before the first sign-in"
            value={verified}
            onChange={setVerified}
          />
        )}
      </Part>
      <Part title="Permissions">
        <Choice
          label="On this server"
          value={role}
          onChange={setRole}
          hint={
            role === 'default'
              ? 'The server can be set to give new accounts permissions and user groups. You see what it gave when the account is made.'
              : role === 'plain'
                ? 'Access to devices is given separately, by device group or user group'
                : undefined
          }
          options={[
            ['default', 'Usual for new accounts'],
            ['plain', 'Normal user, no permissions'],
            ...(mask === FULL ? [['full', 'Full administrator'] as const] : []),
            ['chosen', mask === FULL ? 'Choose permissions' : 'Choose limits'],
          ]}
        />
        {role === 'chosen' && mask === FULL && <Bits list={POWERS} value={bits} onChange={setBits} />}
        {role === 'chosen' && (
          <>
            <p className="people-sub">Limits</p>
            <Bits list={BARS} value={bits} onChange={setBits} disabled={b => !(mask & b)} />
          </>
        )}
      </Part>
      <Part title="History">
        <Toggle
          label="Forget earlier events of this username"
          hint="For when somebody else had it before"
          value={clean}
          onChange={setClean}
        />
      </Part>
    </Dialog>
  );
}

/** `from` copies the members and device groups of another user group. */
export function NewGroupDialog({ from }: { from?: UserGroup }) {
  const d = usePeople(),
    [name, setName] = useState(from ? `${from.name} copy`.slice(0, 64) : ''),
    [desc, setDesc] = useState(from?.desc ?? ''),
    [clone, setClone] = useState(from?._id ?? ''),
    [domain, setDomain] = useState(from ? domainOf(from._id) : d.options.ownDomain);
  const sources = d.groups.filter(g => domainOf(g._id) === domain).sort((a, b) => a.name.localeCompare(b.name));
  const create = async () => {
    if (!name.trim()) fail('Enter a name.');
    await done(
      people.createGroup({
        name: name.trim(),
        desc,
        clone: clone || undefined,
        ...(d.options.domains.length ? { domain } : {}),
      }),
      'User group made',
    );
  };
  return (
    <Dialog title={from ? `Copy ${from.name}` : 'New user group'} ok="Create group" onOk={create}>
      {d.options.domains.length > 0 && !from && (
        <Choice
          label="Domain"
          value={domain}
          options={domainChoices(d)}
          onChange={x => {
            setDomain(x);
            setClone('');
          }}
        />
      )}
      <Field label="Name">
        <input required maxLength={64} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label="Description (optional)">
        <textarea rows={2} maxLength={1024} value={desc} onChange={e => setDesc(e.target.value)} />
      </Field>
      {from ? (
        <p className="muted">The copy gets the same members and access to the same device groups.</p>
      ) : (
        sources.length > 0 && (
          <Choice
            label="Start from"
            hint={clone ? 'Copies its members and its access to device groups' : undefined}
            value={clone}
            options={[['', 'An empty group'], ...sources.map(g => [g._id, g.name] as const)]}
            onChange={setClone}
          />
        )
      )}
    </Dialog>
  );
}
export function EditGroupDialog({ g }: { g: UserGroup }) {
  const d = usePeople(),
    [name, setName] = useState(g.name),
    [desc, setDesc] = useState(g.desc ?? '');
  const save = async () => {
    if (!name.trim()) fail('Enter a name.');
    if (!mayEditGroup(d, g)) fail('You can only change user groups of your own domain.');
    const patch: GroupPatch = {
      ...(g.membershipType || name.trim() === g.name ? {} : { name: name.trim() }),
      ...(desc === (g.desc ?? '') ? {} : { desc }),
    };
    if (Object.keys(patch).length) await done(people.editGroup(g, patch), 'User group saved');
  };
  return (
    <Dialog title="Edit user group" ok="Save" onOk={save}>
      <Field label="Name" hint={g.membershipType ? 'The name follows the directory this group comes from' : undefined}>
        <input
          required
          maxLength={64}
          disabled={!!g.membershipType}
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </Field>
      <Field label="Description">
        <textarea rows={3} maxLength={1024} value={desc} onChange={e => setDesc(e.target.value)} />
      </Field>
    </Dialog>
  );
}
