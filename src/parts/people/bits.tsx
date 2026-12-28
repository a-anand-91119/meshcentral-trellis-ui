import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Search, UserPlus } from 'lucide-react';
import { useRaw } from '../../live/core.ts';
import { toast, useStore } from '../../store.ts';
import { copyText } from '../../ui/copy.ts';
import { Button, Field } from '../../ui/kit.tsx';
import { people } from './index.ts';
import { nameOf, type Account, type PeopleData } from './api.ts';

/** Accounts, user groups and what they are linked to. Draws again on every change. */
export function usePeople(): PeopleData {
  useStore(s => s.people);
  return useRaw(() => people.data());
}
/** What the server does not announce is asked for when a page opens. */
export const useRecount = (page?: string) =>
  useEffect(() => {
    void people.recount().catch(() => undefined);
  }, [page]);
export const fail = (text: string): never => {
  throw new Error(text);
};
/** Resolves after telling the person, so a dialog can wait for it. */
export const done = (p: Promise<unknown>, text: string) => p.then(() => toast(text, 'ok'));
export const copy = async (text: string, what: string) => {
  if (await copyText(text)) toast(what, 'ok');
  else toast('The browser did not allow copying. Select the text instead.', 'bad');
};

/** Loads when `key` changes, and again when asked. What was there stays while it loads. An answer that comes late does not replace a newer one. */
export function useLoad<T>(
  load: () => Promise<T>,
  key = '',
): { value?: T; error: string; busy: boolean; reload: () => void } {
  const [value, setValue] = useState<T>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    turn = useRef(0);
  const reload = () => {
    const mine = ++turn.current,
      last = () => mine === turn.current;
    setBusy(true);
    setError('');
    load()
      .then(
        v => {
          if (last()) setValue(v);
        },
        (e: Error) => {
          if (last()) setError(e.message);
        },
      )
      .finally(() => {
        if (last()) setBusy(false);
      });
  };
  useEffect(() => {
    reload();
    return () => {
      turn.current++;
    };
  }, [key]);
  return { value, error, busy, reload };
}
export const Waiting = ({ error }: { error?: string }) =>
  error ? (
    <p className="failed" role="alert">
      {error}
    </p>
  ) : (
    <p className="muted" role="status">
      <span className="spinner small" /> Loading
    </p>
  );

/** A select whose choices have a value of their own. Without `label` around it, `name` is what a screen reader says. */
export function Pick<T extends string | number>({
  value,
  options,
  onChange,
  name,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  name?: string;
}) {
  return (
    <span className="select">
      <select
        aria-label={name}
        value={String(value)}
        onChange={e => onChange(options.find(([v]) => String(v) === e.target.value)![0])}
      >
        {options.map(([v, words]) => (
          <option key={v} value={String(v)}>
            {words}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden />
    </span>
  );
}
export const Choice = <T extends string | number>({
  label,
  hint,
  ...rest
}: {
  label: string;
  hint?: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) => (
  <Field label={label} hint={hint}>
    <Pick {...rest} />
  </Field>
);

/** Checkboxes for the bits of one number. */
export function Bits({
  list,
  value,
  onChange,
  disabled = () => false,
}: {
  list: [bit: number, label: string][];
  value: number;
  onChange: (v: number) => void;
  disabled?: (bit: number) => boolean;
}) {
  return (
    <div className="ticks">
      {list.map(([bit, label]) => (
        <label key={bit} className={disabled(bit) ? 'muted' : ''}>
          <input
            type="checkbox"
            checked={(value & bit) !== 0}
            disabled={disabled(bit)}
            onChange={e => onChange((e.target.checked ? value | bit : value & ~bit) >>> 0)}
          />
          {label}
        </label>
      ))}
    </div>
  );
}
/** A titled part of a long dialog. */
export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="people-part">
    <legend>{title}</legend>
    {children}
  </fieldset>
);

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
/** Picture or initials. A picture that does not load falls back to the initials. */
export function Face({ u, big }: { u: Account; big?: boolean }) {
  const src = people.picture(u),
    [broken, setBroken] = useState('');
  return (
    <span className={`avatar people-face ${big ? 'big' : ''}`} aria-hidden>
      {src && broken !== src ? (
        <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} />
      ) : (
        initials(nameOf(u))
      )}
    </span>
  );
}

export interface Pickable {
  id: string;
  name: string;
  hint?: string;
}
const SHOWN = 100;
/** Search a list and choose one. What is chosen when it opens stands first, so it is in view among hundreds. */
export function PickOne({
  items,
  value,
  onChange,
  label,
  none,
}: {
  items: Pickable[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  none: string;
}) {
  const [q, setQ] = useState(''),
    [first] = useState(value),
    name = useId(),
    words = q.trim().toLowerCase(),
    hits = words
      ? items.filter(i => `${i.name} ${i.hint ?? ''}`.toLowerCase().includes(words))
      : [...items.filter(i => i.id === first), ...items.filter(i => i.id !== first)];
  return (
    <div className="people-picker">
      <span className="search">
        <Search size={15} aria-hidden />
        <input
          type="search"
          value={q}
          aria-label={label}
          placeholder={label}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter' || !words) return;
            e.preventDefault();
            if (hits.length) onChange(hits[0].id);
          }}
        />
      </span>
      <div className="people-options" role="radiogroup" aria-label="Choices">
        {hits.slice(0, SHOWN).map(i => (
          <label key={i.id}>
            <input type="radio" name={name} checked={value === i.id} onChange={() => onChange(i.id)} />
            <span>
              <b>{i.name}</b>
              {i.hint && <small>{i.hint}</small>}
            </span>
          </label>
        ))}
        {hits.length > SHOWN && <p className="muted">{hits.length - SHOWN} more. Type to narrow the list.</p>}
        {!hits.length && <p className="muted">{words ? 'Nothing matches.' : none}</p>}
      </div>
    </div>
  );
}
/** Search a list and tick several. With `typed`, names that are not in the list can be added by hand. With `find`, the server is asked as well, for lists that are not here as a whole. */
export function Picker({
  items,
  picked,
  onChange,
  label,
  typed,
  none,
  find,
}: {
  items: Pickable[];
  picked: string[];
  onChange: (p: string[]) => void;
  label: string;
  typed?: boolean;
  none: string;
  find?: (q: string) => Promise<unknown>;
}) {
  const [q, setQ] = useState(''),
    words = q.trim().toLowerCase(),
    hits = items.filter(i => `${i.name} ${i.hint ?? ''}`.toLowerCase().includes(words)),
    [asking, setAsking] = useState(false),
    [failed, setFailed] = useState('');
  const extra = typed
      ? q
          .split(',')
          .map(t => t.trim())
          .filter(t => t && !/[/\s]/.test(t) && !picked.includes(t))
      : [],
    offerTyped = extra.length > 0 && (!hits.length || q.includes(','));
  const flip = (id: string) => onChange(picked.includes(id) ? picked.filter(p => p !== id) : [...picked, id]);
  const enter = () => {
    if (offerTyped) onChange([...picked, ...extra]);
    else if (words && hits.length) flip(hits[0].id);
    else return;
    setQ('');
  };
  useEffect(() => {
    if (!find || !words) {
      setAsking(false);
      setFailed('');
      return;
    }
    let mine = true;
    setAsking(true);
    setFailed('');
    const later = setTimeout(
      () =>
        find(words)
          .catch((e: Error) => {
            if (mine) setFailed(e.message);
          })
          .finally(() => {
            if (mine) setAsking(false);
          }),
      350,
    );
    return () => {
      mine = false;
      clearTimeout(later);
    };
  }, [words]);
  return (
    <div className="people-picker">
      <span className="search">
        <Search size={15} aria-hidden />
        <input
          type="search"
          value={q}
          aria-label={label}
          placeholder={label}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              enter();
            }
          }}
        />
      </span>
      {picked.length > 0 && (
        <div className="tags">
          {picked.map(id => {
            const name = items.find(i => i.id === id)?.name ?? id;
            return (
              <button key={id} type="button" className="tag" aria-label={`Leave out ${name}`} onClick={() => flip(id)}>
                <span className="clip">{name}</span> ×
              </button>
            );
          })}
        </div>
      )}
      <div className="people-options" role="group" aria-label="Choices">
        {hits.slice(0, SHOWN).map(i => (
          <label key={i.id}>
            <input type="checkbox" checked={picked.includes(i.id)} onChange={() => flip(i.id)} />
            <span>
              <b>{i.name}</b>
              {i.hint && <small>{i.hint}</small>}
            </span>
          </label>
        ))}
        {hits.length > SHOWN && <p className="muted">{hits.length - SHOWN} more. Type to narrow the list.</p>}
        {offerTyped ? (
          <Button icon={UserPlus} onClick={enter}>
            Add {extra.join(', ')}
          </Button>
        ) : asking ? (
          <p className="muted" role="status">
            Searching
          </p>
        ) : failed ? (
          <p className="failed" role="alert">
            {failed}
          </p>
        ) : (
          !hits.length && <p className="muted">{words ? 'Nothing matches.' : none}</p>
        )}
        {find && !words && <p className="muted">Not every device is listed here. Type a name to search all of them.</p>}
      </div>
    </div>
  );
}
