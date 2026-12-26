import { useEffect, useState } from 'react';
import { plural } from '../../format.ts';
import { useRaw } from '../../live/core.ts';
import { go } from '../../store.ts';
import { CopyLine, Dialog, Field, Toggle } from '../../ui/kit.tsx';
import { amtHint, amtPassword, installTypes, inviteAgents, type GroupInfo } from './api.ts';
import { Choice, done, fail, Tick } from './bits.tsx';
import { codesPage } from './links.ts';
import { groups } from './service.ts';

/* Dialogs for the settings of one device group. */
type P = { g: GroupInfo };

export function EditGroupDialog({ g }: P) {
  const [name, setName] = useState(g.name),
    [desc, setDesc] = useState(g.desc);
  return (
    <Dialog
      title="Edit the group"
      ok="Save"
      onOk={async () =>
        name.trim()
          ? done(
              groups.edit(g.id, {
                ...(name.trim() !== g.name ? { name: name.trim() } : {}),
                ...(desc !== g.desc ? { desc } : {}),
              }),
              'Group saved',
            )
          : fail('Give the group a name.')
      }
    >
      <Field label="Name">
        <input autoFocus maxLength={128} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label="Description">
        <textarea rows={3} maxLength={1024} value={desc} onChange={e => setDesc(e.target.value)} />
      </Field>
    </Dialog>
  );
}
export const featureWords = (g: GroupInfo) =>
  [
    g.flags & 1 && 'Devices are removed when they disconnect',
    g.flags & 2 && (g.kind === 4 ? 'Device names follow the port names' : 'Device names follow the hostnames'),
    g.flags & 2 && g.flags & 8 && 'The --agentName value comes first',
    g.flags & 2 && g.flags & 16 && 'Names can be changed until the next connection',
    g.flags & 4 && 'Sessions are recorded',
    !(g.flags & 1) && g.expireDays > 0 && `Removed after ${plural(g.expireDays, 'day')} without a connection`,
  ].filter((x): x is string => !!x);

export function FeaturesDialog({ g }: P) {
  const o = groups.options(),
    [flags, setFlags] = useState(g.flags),
    [expire, setExpire] = useState(g.expireDays > 0),
    [days, setDays] = useState(String(g.expireDays || 30)),
    syncs = g.kind === 2 || g.kind === 4;
  const flip = (bits: number, on: boolean) => setFlags(on ? flags | bits : flags & ~bits),
    n = Number(days);
  const save = async () =>
    expire && !(flags & 1) && !(Number.isInteger(n) && n >= 1 && n <= 2000)
      ? fail('Enter 1 to 2000 days.')
      : done(groups.edit(g.id, { flags, expireDays: expire && !(flags & 1) ? n : 0 }), 'Settings saved');
  return (
    <Dialog title="Group settings" ok="Save" onOk={save}>
      <div>
        {o.recording && g.kind !== 4 && (
          <Toggle label="Record sessions" value={!!(flags & 4)} onChange={v => flip(4, v)} />
        )}
        {syncs && (
          <Toggle
            label={g.kind === 4 ? 'Name devices after their port' : 'Name devices after their hostname'}
            hint="Replaces the name shown here each time a device connects"
            value={!!(flags & 2)}
            onChange={v => flip(g.kind === 2 ? 26 : 2, v)}
          />
        )}
        {g.kind === 2 && !!(flags & 2) && (
          <div className="groups-indent">
            <Toggle
              label="Use the --agentName value when there is one"
              value={!!(flags & 8)}
              onChange={v => flip(8, v)}
            />
            <Toggle
              label="Allow other names until the next connection"
              value={!!(flags & 16)}
              onChange={v => flip(16, v)}
            />
          </div>
        )}
        {syncs && (
          <Toggle label="Remove devices when they disconnect" value={!!(flags & 1)} onChange={v => flip(1, v)} />
        )}
        {!(flags & 1) && <Toggle label="Remove devices that stay away" value={expire} onChange={setExpire} />}
        {!(flags & 1) && expire && (
          <div className="groups-indent">
            <Field label="Days without a connection">
              <input type="number" value={days} onChange={e => setDays(e.target.value)} />
            </Field>
          </div>
        )}
      </div>
      {o.expireDays > 0 && !expire && !(flags & 1) && (
        <p className="muted">
          This server removes devices after {plural(o.expireDays, 'day')} without a connection, unless the group has its
          own number.
        </p>
      )}
    </Dialog>
  );
}
export function RelayDialog({ g }: P) {
  const list = groups.relays(),
    [relay, setRelay] = useState(list.some(d => d.id === g.relay) ? g.relay! : (list[0]?.id ?? ''));
  if (!list.length)
    return (
      <Dialog title="Relay device">
        <p>There is no device to relay through. It needs an agent, and you need full rights to it.</p>
      </Dialog>
    );
  return (
    <Dialog title="Relay device" ok="Save" onOk={() => done(groups.edit(g.id, { relay }), 'Relay device saved')}>
      <p className="muted">The server reaches the devices of this group through the agent on this device.</p>
      <Choice
        label="Device"
        value={relay}
        onChange={setRelay}
        options={list.map(d => [d.id, `${d.name}, ${d.group}`])}
      />
    </Dialog>
  );
}

export function CodesDialog({ g, edit }: P & { edit: boolean }) {
  const [on, setOn] = useState(!!g.invite),
    [codes, setCodes] = useState(g.invite?.codes.join(', ') ?? ''),
    [agents, setAgents] = useState(g.invite?.agents ?? 0),
    [flags, setFlags] = useState((g.invite?.flags ?? 0) & 3);
  const link = codesPage(groups.place()),
    intro = (
      <>
        <p>Anyone with one of the codes can add their device to this group on this public page.</p>
        <CopyLine text={link} />
      </>
    );
  if (!edit)
    return (
      <Dialog title="Invitation codes">
        {intro}
        <p>
          <b>Codes:</b> {g.invite?.codes.join(', ')}
        </p>
      </Dialog>
    );
  const save = async () => {
    const list = [
      ...new Set(
        codes
          .split(',')
          .map(c => c.trim())
          .filter(Boolean),
      ),
    ];
    if (on && !list.length) fail('Enter at least one code.');
    if (on && list.some(c => c.length > 20)) fail('A code can have at most 20 characters.');
    return done(
      groups.edit(g.id, { invite: on ? { codes: list, flags: agents < 2 ? flags : 0, agents } : null }),
      on ? 'Codes saved' : 'Codes turned off',
    );
  };
  return (
    <Dialog title="Invitation codes" ok="Save" onOk={save}>
      <Toggle label="Allow adding devices with a code" value={on} onChange={setOn} />
      {on && (
        <>
          {intro}
          <Field label="Codes" hint="Up to 20 characters each. Separate several with commas.">
            <input autoFocus maxLength={1024} value={codes} onChange={e => setCodes(e.target.value)} />
          </Field>
          <Choice label="Systems" value={agents} onChange={setAgents} options={inviteAgents.slice(0, 5)} />
          {agents < 2 && <Choice label="Installation" value={flags} onChange={setFlags} options={installTypes} />}
        </>
      )}
    </Dialog>
  );
}

const policies: [number, string][] = [
  [0, 'No policy'],
  [1, 'Deactivate'],
  [2, 'Simple client control mode (CCM)'],
  [3, 'Simple admin control mode (ACM)'],
  [4, 'Fully automatic'],
];
export const policyWords = (g: GroupInfo) => policies[g.policy?.type ?? 0]?.[1] ?? 'No policy';
export function PolicyDialog({ g }: P) {
  const o = groups.options(),
    p = g.policy,
    [type, setType] = useState(p?.type ?? 0),
    [how, setHow] = useState(p?.hasPassword ? 1 : 0),
    [pass, setPass] = useState(''),
    [again, setAgain] = useState('');
  const [bad, setBad] = useState(p?.badpass ?? 0),
    [ccm, setCcm] = useState(p?.ccm ?? 0),
    [cira, setCira] = useState(p?.cirasetup ?? 0),
    own = type === 2 || type === 3;
  const save = async () => {
    if (own && how === 2 && !amtPassword(pass, 32)) fail(`The password needs ${amtHint(32)}.`);
    if (own && how === 2 && pass !== again) fail('The two passwords are not the same.');
    return done(
      groups.setPolicy(
        g.id,
        own
          ? {
              type,
              password: how === 0 ? '' : how === 1 ? null : pass,
              badpass: bad,
              cirasetup: o.cira ? cira : 1,
              ...(type === 3 ? { ccm } : {}),
            }
          : { type },
      ),
      'Policy saved',
    );
  };
  return (
    <Dialog title="Intel AMT policy" ok="Save" onOk={save}>
      <Choice
        label="Policy"
        value={type}
        onChange={setType}
        options={policies.filter(([t]) => t !== 3 || o.acm || p?.type === 3)}
        hint={
          [
            'This server leaves Intel AMT alone. You can still activate and use it by hand.',
            'Turns off Intel AMT on devices in client control mode. On the others the connection to this server (CIRA) is cleared.',
            'Activates Intel AMT, and asks the user before remote control. Devices in admin control mode are left alone.',
            'Activates Intel AMT with full control. Needs an activation certificate on the server.',
            'Recommended. The server activates and sets up Intel AMT as well as each device allows.',
          ][type]
        }
      />
      {own && (
        <>
          <Choice
            label="Password"
            value={how}
            onChange={setHow}
            options={[
              [0, 'A random one for each device'],
              ...(p?.hasPassword ? [[1, 'Keep the current one'] as const] : []),
              [2, 'Set a new one'],
            ]}
          />
          {how === 2 && (
            <div className="two">
              <Field label="New password" hint={amtHint(32)}>
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={32}
                  value={pass}
                  onChange={e => setPass(e.target.value)}
                />
              </Field>
              <Field label="Again">
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={32}
                  value={again}
                  onChange={e => setAgain(e.target.value)}
                />
              </Field>
            </div>
          )}
          {type === 3 && (
            <Choice
              label="Client control mode"
              value={ccm}
              onChange={setCcm}
              options={[
                [0, 'Leave them'],
                [1, 'Deactivate client control mode'],
                [2, 'Use client control mode when admin control mode fails'],
              ]}
            />
          )}
          {!(type === 3 && ccm === 1) && (
            <Choice
              label="When the password is not known"
              value={bad}
              onChange={setBad}
              options={[
                [0, 'Do nothing'],
                [1, 'Activate again if in client control mode'],
              ]}
            />
          )}
          {o.cira && (
            <Choice
              label="Connection to this server (CIRA)"
              value={cira}
              onChange={setCira}
              options={[
                [0, 'Leave as it is'],
                [1, 'Do not connect'],
                [2, 'Connect'],
              ]}
            />
          )}
        </>
      )}
    </Dialog>
  );
}

export function NotesDialog({ g }: P) {
  const [text, setText] = useState<string>(),
    [was, setWas] = useState(''),
    [bad, setBad] = useState('');
  useEffect(() => {
    let on = true;
    groups.notes(g.id).then(
      t => {
        if (on) {
          setText(t);
          setWas(t);
        }
      },
      (e: Error) => {
        if (on) setBad(e.message);
      },
    );
    return () => {
      on = false;
    };
  }, [g.id]);
  return (
    <Dialog
      title={`Notes for ${g.name}`}
      unsaved={text !== undefined && text !== was}
      ok={text === undefined ? undefined : 'Save'}
      onOk={() => done(groups.saveNotes(g.id, text ?? ''), 'Notes saved')}
    >
      {bad ? (
        <p className="failed" role="alert">
          {bad}
        </p>
      ) : text === undefined ? (
        <span className="spinner" />
      ) : (
        <Field label="Notes" hint="Other people who may edit this group can read and change them">
          <textarea autoFocus rows={9} value={text} onChange={e => setText(e.target.value)} />
        </Field>
      )}
    </Dialog>
  );
}
export function DeleteGroupDialog({ g }: P) {
  const [agreed, setAgreed] = useState(-1),
    n = useRaw(() => groups.devices(g.id).length),
    sure = agreed === n; // a yes counts for the number that was shown
  return (
    <Dialog
      title={`Delete ${g.name}?`}
      ok="Delete group"
      danger
      onOk={async () =>
        sure ? done(groups.remove(g.id), 'Group deleted').then(() => go('devices')) : fail('Tick the box first.')
      }
    >
      <p>
        {n
          ? `The group and its ${plural(n, 'device')} disappear from this server, with their notes and history.`
          : 'The group has no devices.'}
        {g.kind !== 2 && ' This cannot be undone.'}
      </p>
      {g.kind === 2 && (
        <p>
          Agents stay installed. When one of them connects again, the group comes back with that device and with the
          people who had access, but without the notes and history. To remove the group for good, uninstall the agents
          first, then delete it.
        </p>
      )}
      <Tick
        label={n ? `Delete the group and ${plural(n, 'device')}` : 'Delete the group'}
        value={sure}
        onChange={y => setAgreed(y ? n : -1)}
      />
    </Dialog>
  );
}
