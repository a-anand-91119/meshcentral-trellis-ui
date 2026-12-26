import { Check, X } from 'lucide-react';
import { Field } from '../../ui/kit.tsx';
import type { Rules } from './api.ts';
import { checks, strength } from './rules.ts';

export interface Fresh {
  password: string;
  again: string;
  hint: string;
}
export const noPassword: Fresh = { password: '', again: '', hint: '' };

/** A new password, typed twice, with the server's rules or a strength meter, and a hint where the server uses them. */
export function NewPassword({
  value: v,
  onChange,
  rules,
  focus,
  hint = rules.hint === true,
  label = 'New password',
}: {
  value: Fresh;
  onChange: (v: Fresh) => void;
  rules: Rules;
  focus?: boolean;
  hint?: boolean;
  label?: string;
}) {
  const list = checks(v.password, rules),
    s = strength(v.password),
    word = s >= 80 ? 'Strong' : s >= 60 ? 'Good' : 'Weak',
    apart = v.again.length > 0 && v.again !== v.password;
  return (
    <>
      <Field label={label}>
        <input
          type="password"
          required
          maxLength={256}
          autoComplete="new-password"
          autoFocus={focus}
          value={v.password}
          onChange={e => onChange({ ...v, password: e.target.value })}
          aria-describedby="door-rules"
        />
      </Field>
      <div id="door-rules" className="door-rules">
        {list.length > 0 && (
          <ul>
            {list.map(c => (
              <li key={c.text} className={c.ok ? 'ok' : ''}>
                {c.ok ? <Check size={13} aria-label="Done" /> : <X size={13} aria-label="Missing" />}
                {c.text}
              </li>
            ))}
          </ul>
        )}
        {v.password && (
          <div className="door-strength">
            <div className={`track ${word.toLowerCase()}`} aria-hidden>
              <i style={{ width: `${Math.min(100, Math.max(6, s))}%` }} />
            </div>
            <small aria-live="polite">{word}</small>
          </div>
        )}
      </div>
      <Field label="Repeat it" hint={apart ? 'Not the same yet' : undefined}>
        <input
          type="password"
          required
          maxLength={256}
          autoComplete="new-password"
          value={v.again}
          onChange={e => onChange({ ...v, again: e.target.value })}
        />
      </Field>
      {hint && (
        <Field label="Password hint (optional)" hint="Shown to anyone who types your username with a wrong password">
          <input
            maxLength={250}
            autoComplete="off"
            value={v.hint}
            onChange={e => onChange({ ...v, hint: e.target.value })}
          />
        </Field>
      )}
    </>
  );
}
