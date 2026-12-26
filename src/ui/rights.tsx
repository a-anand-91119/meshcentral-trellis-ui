import { useState } from 'react';
import { FULL, raw, RIGHT } from '../live/core.ts';
import { Dialog, Toggle } from './kit.tsx';

/* Rights on a device group or on one device, as MeshCentral stores them. */
export const RIGHTS: [bit: number, label: string, where?: 'group'][] = [
  // The server refuses the first three on a single device, and its files belong to groups.
  [RIGHT.editGroup, 'Edit the group', 'group'],
  [RIGHT.manageUsers, 'Manage who has access', 'group'],
  [RIGHT.manageDevices, 'Manage devices', 'group'],
  [RIGHT.serverFiles, 'Group files on the server', 'group'],
  [RIGHT.remote, 'Remote control'],
  [RIGHT.console, 'Agent console'],
  [RIGHT.wake, 'Wake devices'],
  [RIGHT.resetOff, 'Restart, power off and sleep'],
  [RIGHT.commands, 'Run commands'],
  [RIGHT.uninstall, 'Uninstall the agent'],
  [RIGHT.notes, 'Edit notes'],
  [RIGHT.chatNotify, 'Chat and notify'],
  [RIGHT.guestSharing, 'Make guest links'],
  [RIGHT.details, 'See device details'],
  [RIGHT.relay, 'Relay to other addresses'],
];
export const LIMITS: [bit: number, label: string][] = [
  [RIGHT.viewOnly, 'Desktop view only'],
  [RIGHT.limitedInput, 'Limited desktop input'],
  [RIGHT.noDesktop, 'No desktop'],
  [RIGHT.noTerminal, 'No terminal'],
  [RIGHT.noFiles, 'No files'],
  [RIGHT.noRegistry, 'No registry'],
  [RIGHT.noSoftware, 'No software list'],
  [RIGHT.noAmt, 'No Intel AMT'],
  [RIGHT.limitEvents, 'Only their own events'],
];
const sum = (list: [number, ...unknown[]][]) => list.reduce((a, [b]) => a | b, 0);
const limits = sum(LIMITS),
  remoteLimits = limits & ~RIGHT.limitEvents;
/** Everything that can be given on one device. The server does not accept "full rights" there. */
export const DEVICE_FULL = sum(RIGHTS.filter(r => !r[2]));
const isFull = (v: number) => v >>> 0 === FULL || ((v & DEVICE_FULL) === DEVICE_FULL && !(v & limits));

export function rightsWords(r: number, on: 'group' | 'device' = 'group'): string {
  const v = r >>> 0;
  return v === FULL || (on === 'device' && isFull(v))
    ? 'Full rights'
    : v === 0
      ? 'No rights'
      : [...RIGHTS, ...LIMITS]
          .filter(([b]) => v & b)
          .map(x => x[1])
          .join(', ');
}
/** What the server will store when somebody holding `mine` gives `v` to somebody who has `was`: only rights they hold themselves, always their own limits, and every limit that was there. */
export const within = (v: number, mine: number, was = 0): number =>
  mine >>> 0 === FULL ? v >>> 0 : ((v & mine & ~limits) | ((v | mine | was) & limits)) >>> 0;
/** What any save by somebody holding `mine` does to `was`, whatever they choose: rights they cannot pass on are lost, and their own limits are added. */
export const sideEffects = (was: number, mine: number) =>
  mine >>> 0 === FULL
    ? { lost: 0, added: 0 }
    : { lost: (was & ~mine & ~limits) >>> 0, added: (mine & ~was & limits) >>> 0 };
/** Clears what has no meaning on its own: limits without remote control, limited input in a view only session, guest links that could not be made. */
export function settle(n: number): number {
  if (!(n & RIGHT.remote)) n &= ~(remoteLimits | RIGHT.guestSharing);
  if (n & RIGHT.viewOnly) n &= ~RIGHT.limitedInput;
  if (n & RIGHT.limitedInput) n &= ~RIGHT.guestSharing;
  return n >>> 0;
}

/** Where giving access starts: the desktop and the details. Everything else is added on purpose. */
const START =
  RIGHT.remote |
  RIGHT.details |
  RIGHT.noTerminal |
  RIGHT.noFiles |
  RIGHT.noRegistry |
  RIGHT.noSoftware |
  RIGHT.noAmt |
  RIGHT.limitEvents;
export const startRights = (mine: number) => settle(within(START, mine));

/** `mine` are the rights of the person choosing. They can only pass on what they hold. `was` are the rights before an edit: only full administrators may lift a limit. */
export function RightsFields({
  value,
  onChange,
  on = 'group',
  mine = FULL,
  was = 0,
}: {
  value: number;
  onChange: (v: number) => void;
  on?: 'group' | 'device';
  mine?: number;
  was?: number;
}) {
  const v = value >>> 0,
    all = mine >>> 0 === FULL,
    full = on === 'device' ? isFull(v) : v === FULL,
    remote = !!(v & RIGHT.remote),
    forced = all ? 0 : (mine | was) & limits,
    noGuests = raw.server.guestdevicesharing === false;
  const flip = (b: number, yes: boolean) => onChange(settle(yes ? v | b : v & ~b));
  const off = (b: number) =>
    (!all && !(mine & b)) || (b === RIGHT.guestSharing && (!remote || !!((v | forced) & RIGHT.limitedInput)));
  const tick = (b: number, label: string, disabled: boolean) => (
    <label key={b} className={disabled ? 'muted' : ''}>
      <input
        type="checkbox"
        checked={!!((v | forced) & b)}
        disabled={disabled}
        onChange={e => flip(b, e.target.checked)}
      />
      {label}
    </label>
  );
  return (
    <>
      {all && (
        <Toggle
          label="Full rights"
          hint={
            on === 'group' ? 'Everything, including deleting the group' : 'Everything that can be given on one device'
          }
          value={full}
          onChange={y => onChange(y ? (on === 'group' ? FULL : DEVICE_FULL) : 0)}
        />
      )}
      {!(full && all) && (
        <div className="ticks">
          {RIGHTS.filter(r => (on === 'group' || !r[2]) && !(noGuests && r[0] === RIGHT.guestSharing)).map(([b, l]) =>
            tick(b, l, off(b)),
          )}
        </div>
      )}
      {!(full && all) && (
        <>
          <p className="muted">Limits</p>
          <div className="ticks">
            {LIMITS.map(([b, l]) =>
              tick(
                b,
                l,
                !!(forced & b) ||
                  (b !== RIGHT.limitEvents && !remote) ||
                  (b === RIGHT.limitedInput && !!((v | forced) & RIGHT.viewOnly)),
              ),
            )}
          </div>
        </>
      )}
      {!all && (
        <p className="muted">
          You can only give rights you have yourself. Your own limits apply to the people you add.
          {!was && (v | forced) & limits
            ? ' Once somebody has a limit, only a person with full rights here can take their access away again.'
            : ''}
          {was & limits ? ' Limits that are already set can only be lifted by somebody with full rights.' : ''}
        </p>
      )}
    </>
  );
}
export function RightsDialog({
  title,
  value,
  on,
  mine,
  onSave,
}: {
  title: string;
  value: number;
  on?: 'group' | 'device';
  mine?: number;
  onSave: (v: number) => Promise<unknown>;
}) {
  const [v, setV] = useState(value >>> 0);
  return (
    <Dialog title={title} ok="Save" wide onOk={() => onSave(v)}>
      <RightsFields value={v} onChange={setV} on={on} mine={mine} was={value} />
    </Dialog>
  );
}
