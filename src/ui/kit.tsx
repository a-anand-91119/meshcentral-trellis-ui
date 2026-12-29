import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Command, Copy, Smartphone, Terminal, X, type LucideIcon } from 'lucide-react';
import type { Device, Os } from '../data/types.ts';
import { closeDialog, openDialog, toast } from '../store.ts';
import { useBrand } from '../parts/brand/brand.ts';
import { copyText } from './copy.ts';
import { askWhile } from './leave.ts';

type Btn = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon;
  kind?: 'primary' | 'plain' | 'quiet' | 'danger';
  on?: boolean;
};

export function Button({ icon: Icon, kind = 'plain', on, className = '', children, ...rest }: Btn) {
  return (
    <button type="button" className={`btn ${kind} ${on ? 'on' : ''} ${className}`} aria-pressed={on} {...rest}>
      {Icon && <Icon size={15} aria-hidden />}
      {children}
    </button>
  );
}
/** Icon-only button. `label` is both the tooltip and the accessible name. */
export function IconButton({
  label,
  icon: Icon,
  on,
  className = '',
  ...rest
}: Btn & { label: string; icon: LucideIcon }) {
  return (
    <button
      type="button"
      className={`btn quiet icon ${on ? 'on' : ''} ${className}`}
      title={label}
      aria-label={label}
      aria-pressed={on}
      {...rest}
    >
      <Icon size={16} aria-hidden />
    </button>
  );
}

export type Item =
  | {
      label: string;
      icon?: LucideIcon;
      run?: () => void;
      hint?: string;
      danger?: boolean;
      checked?: boolean;
      disabled?: boolean;
    }
  | 'line'
  | { title: string };

export function Menu({
  items,
  children,
  align = 'left',
  label,
  className = 'btn plain',
  width = 210,
  onOpen,
}: {
  items: Item[];
  children: ReactNode;
  align?: 'left' | 'right';
  label?: string;
  className?: string;
  width?: number;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const trigger = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open || !trigger.current || !list.current) return;
    const r = trigger.current.getBoundingClientRect(),
      h = list.current.offsetHeight,
      w = list.current.offsetWidth;
    const left = align === 'right' ? r.right - w : r.left;
    setPos({
      left: Math.max(8, Math.min(left, innerWidth - w - 8)),
      top:
        r.bottom + h + 8 > innerHeight && r.top > h + 8
          ? r.top - h - 4
          : Math.min(r.bottom + 4, Math.max(8, innerHeight - h - 8)),
      visibility: 'visible',
    });
    list.current.style.visibility = 'visible'; // a hidden item cannot take the focus
    list.current.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open, align]);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (!list.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener('pointerdown', off);
    addEventListener('resize', off);
    return () => {
      removeEventListener('pointerdown', off);
      removeEventListener('resize', off);
    };
  }, [open]);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...list.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    all[
      (all.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length
    ]?.focus();
  };
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`${className} ${open ? 'on' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={e => {
          e.stopPropagation();
          if (!open) onOpen?.();
          setOpen(!open);
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={list}
            className="menu"
            role="menu"
            style={{ minWidth: width, visibility: 'hidden', ...pos }}
            onKeyDown={keys}
            onClick={e => e.stopPropagation()}
          >
            {items.map((it, i) => {
              if (it === 'line') return <hr key={i} />;
              if ('title' in it)
                return (
                  <div key={i} className="menu-title">
                    {it.title}
                  </div>
                );
              const Icon = it.icon;
              return (
                <button
                  key={i}
                  type="button"
                  role="menuitem"
                  disabled={it.disabled}
                  className={it.danger ? 'danger' : ''}
                  onClick={() => {
                    setOpen(false);
                    trigger.current?.focus();
                    it.run?.();
                  }}
                >
                  {it.checked !== undefined ? (
                    <span className="tick">{it.checked && <Check size={14} />}</span>
                  ) : Icon ? (
                    <Icon size={15} aria-hidden />
                  ) : null}
                  <span>{it.label}</span>
                  {it.hint && <kbd>{it.hint}</kbd>}
                </button>
              );
            })}
          </div>,
          document.fullscreenElement ?? document.body,
        )}
    </>
  );
}

/** Main action with a menu of variants, such as Connect / Connect with consent prompt. */
export function Split({
  children,
  icon,
  kind = 'primary',
  onClick,
  items,
  label,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  kind?: 'primary' | 'plain';
  onClick: () => void;
  items: Item[];
  label: string;
}) {
  return (
    <span className="split">
      <Button kind={kind} icon={icon} onClick={onClick}>
        {children}
      </Button>
      <Menu items={items} label={label} className={`btn ${kind} icon`}>
        <ChevronDown size={14} aria-hidden />
      </Menu>
    </span>
  );
}

export function Dialog({
  title,
  children,
  ok,
  onOk,
  danger,
  wide,
  note,
  unsaved = false,
  busy: locked = false,
}: {
  title: string;
  children: ReactNode;
  ok?: string;
  danger?: boolean;
  wide?: boolean;
  note?: string;
  /** There is text in it that would be lost. Closing it, or the page, then asks first. */
  unsaved?: boolean;
  /** While something runs that cannot be called back any more. The dialog then stays open whatever is pressed. */
  busy?: boolean;
  /** Return false to stay open. With a promise the dialog waits, closes when it succeeds and shows the reason when it fails. */
  onOk?: () => void | false | Promise<unknown>;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(''),
    [asks, setAsks] = useState(false),
    now = useRef({ busy, unsaved }),
    pressed = useRef(false);
  now.current = { busy, unsaved };
  const submit = () => {
    const r = onOk?.();
    if (!(r instanceof Promise)) {
      if (r !== false) closeDialog();
      return;
    }
    setBusy(true);
    setFailed('');
    // Somebody who closed the dialog meanwhile still hears when it did not work.
    r.then(
      v => {
        if (v !== false && ref.current) closeDialog();
      },
      (e: Error) => {
        if (ref.current) setFailed(e.message);
        else toast(e.message, 'bad');
      },
    ).finally(() => setBusy(false));
  };
  const again = () => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }; // some browsers close it at the second Esc, whatever the page says
  const close = () => {
    if (locked) again();
    else if (unsaved) {
      again();
      setAsks(true);
    } else closeDialog();
  };
  useEffect(() => askWhile(() => now.current.unsaved), []);
  // What is typed while it is being saved would be lost when the dialog closes.
  useEffect(() => {
    const el = ref.current!,
      stop = (e: Event) => {
        if (now.current.busy) e.preventDefault();
      };
    el.addEventListener('beforeinput', stop, true);
    return () => el.removeEventListener('beforeinput', stop, true);
  }, []);
  useEffect(() => {
    ref.current?.showModal();
    ref.current
      ?.querySelector<HTMLElement>(
        '.dialog-body :is(input:not([type=checkbox], [type=radio], [type=file]), select, textarea):not(:disabled)',
      )
      ?.focus();
  }, []); // otherwise the Close button has the focus
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onClose={close}
      onCancel={e => {
        if (e.target === ref.current && (locked || unsaved)) {
          e.preventDefault();
          close();
        }
      }}
      onPointerDown={e => {
        pressed.current = e.target === ref.current;
      }}
      onClick={e => {
        if (e.target === ref.current && pressed.current) close();
      }}
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!busy && !locked) submit();
        }}
      >
        <header>
          <h2>{title}</h2>
          <IconButton icon={X} label="Close" disabled={locked} onClick={close} />
        </header>
        <div className="dialog-body" aria-busy={busy || undefined}>
          {children}
          {failed && (
            <p className="failed" role="alert">
              {failed}
            </p>
          )}
        </div>
        <footer>
          {asks && unsaved ? (
            <>
              <span className="muted" role="alert">
                {busy
                  ? 'This is still being saved. If that fails, what you typed is lost.'
                  : 'What you typed is lost when you close this.'}
              </span>
              <Button autoFocus onClick={() => setAsks(false)}>
                Keep editing
              </Button>
              <Button kind="danger" onClick={closeDialog}>
                {busy ? 'Close anyway' : 'Discard'}
              </Button>
            </>
          ) : (
            <>
              {note && <span className="muted">{note}</span>}
              <Button disabled={locked} onClick={close}>
                {ok ? 'Cancel' : 'Close'}
              </Button>
              {ok && (
                <Button type="submit" kind={danger ? 'danger' : 'primary'} disabled={busy || locked}>
                  {(busy || locked) && <span className="spinner small" />}
                  {ok}
                </Button>
              )}
            </>
          )}
        </footer>
      </form>
    </dialog>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Select({
  value,
  options,
  onChange,
  label,
}: {
  value?: string;
  options: readonly string[];
  onChange?: (v: string) => void;
  label?: string;
}) {
  const [own, setOwn] = useState(value ?? options[0]);
  return (
    <span className="select">
      <select
        aria-label={label}
        value={onChange ? value : own}
        onChange={e => {
          setOwn(e.target.value);
          onChange?.(e.target.value);
        }}
      >
        {options.map(o => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden />
    </span>
  );
}
export function Toggle({
  label,
  value,
  onChange,
  hint,
  disabled,
}: {
  label: string;
  value?: boolean;
  onChange?: (v: boolean) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const [own, setOwn] = useState(value ?? false);
  const id = useId();
  const on = onChange ? !!value : own;
  return (
    <div className="toggle">
      <label htmlFor={id}>
        {label}
        {hint && <small>{hint}</small>}
      </label>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled}
        onChange={e => {
          setOwn(e.target.checked);
          onChange?.(e.target.checked);
        }}
      />
    </div>
  );
}
export function Tabs({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: readonly { id: string; label: string; live?: boolean; count?: number | string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map(t => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <small className="num">{t.count}</small>}
          {t.live && <i className="dot live" title="Session open" />}
        </button>
      ))}
    </div>
  );
}
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(({ id, label: text, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)} title={text}>
          {Icon && <Icon size={15} aria-hidden />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}
export function Tag({ children, tone }: { children: ReactNode; tone?: 'ok' | 'warn' | 'bad' | 'live' }) {
  return <span className={`tag ${tone ?? ''}`}>{children}</span>;
}
export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon size={26} aria-hidden />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Panel({
  title,
  action,
  children,
  flush,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  flush?: boolean;
}) {
  return (
    <section className={`panel ${flush ? 'flush' : ''}`}>
      {(title || action) && (
        <header>
          <h2>{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {rows
        .filter(r => r[1] !== undefined && r[1] !== '')
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
/** `page` is the name of a main page. Its heading and line may be replaced on the Branding page. */
export function PageHead({
  page = '',
  title,
  sub,
  children,
}: {
  page?: string;
  title: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  const own = useBrand().pages?.[page],
    line = own?.text ?? sub;
  return (
    <header className="page-head">
      <div>
        <h1>{own?.title ?? title}</h1>
        {line && <p>{line}</p>}
      </div>
      <div className="row">{children}</div>
    </header>
  );
}
/** Usage meter. Turns amber above 75% and red above 90%, always with the number beside it. */
export function Meter({ value, label, text }: { value: number; label: string; text?: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="meter">
      <div>
        <span>{label}</span>
        <b>{text ?? pct + '%'}</b>
      </div>
      <div className="track" role="meter" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <i className={pct > 90 ? 'bad' : pct > 75 ? 'warn' : ''} style={{ width: pct + '%' }} />
      </div>
    </div>
  );
}

export function OsIcon({ os, size = 16 }: { os: Os; size?: number }) {
  if (os === 'windows')
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-label="Windows" role="img">
        <path d="M1 1h6.5v6.5H1zM8.5 1H15v6.5H8.5zM1 8.5h6.5V15H1zM8.5 8.5H15V15H8.5z" />
      </svg>
    );
  const Icon = os === 'mac' ? Command : os === 'android' ? Smartphone : Terminal;
  return <Icon size={size} aria-label={{ mac: 'macOS', android: 'Android', linux: 'Linux' }[os]} role="img" />;
}
export function Status({ d, text }: { d: Device; text?: boolean }) {
  const label = d.online ? 'Online' : 'Offline';
  return (
    <span className="status">
      <i className={`dot ${d.online ? 'ok' : 'off'}`} title={label} />
      {text && label}
    </span>
  );
}
/** Download that works in a normal browser tab and reports honestly where a frame blocks it. */
export function saveText(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function CopyLine({ text }: { text: string }) {
  return (
    <div className="copyline">
      <code>{text}</code>
      <Button
        icon={Copy}
        onClick={() =>
          void copyText(text).then(done => toast(done ? 'Copied' : 'Select the text to copy it', done ? 'ok' : 'bad'))
        }
      >
        Copy
      </Button>
    </div>
  );
}
export const Avatar = ({ name, src }: { name: string; src?: string }) =>
  src ? (
    <img className="avatar" src={src} alt="" />
  ) : (
    <span className="avatar" aria-hidden>
      {name
        .split(' ')
        .map(w => w[0])
        .slice(0, 2)
        .join('')}
    </span>
  );
/** Asks before doing something that cannot be undone. */
export const confirmFirst = (title: string, ok: string, text: ReactNode, run: () => void | Promise<unknown>) =>
  openDialog(
    <Dialog title={title} danger ok={ok} onOk={run}>
      <p>{text}</p>
    </Dialog>,
  );
