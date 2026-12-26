import { useState } from 'react';
import { Dialog, Toggle } from './kit.tsx';

/* User consent, as MeshCentral stores it: one number per account, group or device. */
export const CONSENT: [bit: number, label: string][] = [
  [1, 'Tell the user when a desktop session starts'],
  [8, 'Ask the user before a desktop session'],
  [0x40, 'Show a privacy bar during desktop sessions'],
  [2, 'Tell the user when a terminal session starts'],
  [0x10, 'Ask the user before a terminal session'],
  [4, 'Tell the user when a files session starts'],
  [0x20, 'Ask the user before a files session'],
];
export const consentWords = (bits = 0) => CONSENT.filter(([b]) => bits & b).map(([, l]) => l);

/** `inherited` are bits already set higher up (account, group or server). They show as on and cannot be turned off here. */
export function ConsentDialog({
  title,
  value,
  inherited = 0,
  note,
  onSave,
}: {
  title: string;
  value: number;
  inherited?: number;
  note?: string;
  onSave: (bits: number) => Promise<unknown>;
}) {
  const [bits, setBits] = useState(value),
    known = CONSENT.reduce((a, [b]) => a | b, 0);
  return (
    <Dialog title={title} ok="Save" note={note} onOk={() => onSave((value & ~known) | bits)}>
      {CONSENT.map(([b, label]) => (
        <Toggle
          key={b}
          label={label}
          hint={inherited & b ? 'Already required by a higher setting' : undefined}
          value={!!((bits | inherited) & b)}
          onChange={v => {
            if (!(inherited & b)) setBits(v ? bits | b : bits & ~b);
          }}
        />
      ))}
    </Dialog>
  );
}
