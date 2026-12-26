import { useEffect, useRef, useState } from 'react';
import { Bell as BellIcon, BellOff, X } from 'lucide-react';
import { ago, dateTime } from '../format.ts';
import { go } from '../store.ts';
import { IconButton } from './kit.tsx';
import { forget, forgetAll, heading, openNotice, useNotices } from './notices.ts';

/** Bell with a count. The list opens beside it and closes on Escape or a click elsewhere. */
export function Bell() {
  const list = useNotices(),
    [open, setOpen] = useState(false),
    box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
        if (!box.current?.contains(e.target as Node)) setOpen(false);
      },
      key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setOpen(false);
          box.current?.querySelector('button')?.focus();
        }
      };
    addEventListener('pointerdown', out);
    addEventListener('keydown', key);
    return () => {
      removeEventListener('pointerdown', out);
      removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="bell" ref={box}>
      <IconButton
        icon={BellIcon}
        label={list.length ? `Notifications, ${list.length}` : 'Notifications'}
        aria-expanded={open}
        on={open}
        onClick={() => setOpen(!open)}
      />
      {list.length > 0 && (
        <span className="bell-count num" aria-hidden>
          {list.length > 99 ? '99+' : list.length}
        </span>
      )}
      {open && (
        <section className="bell-list" aria-label="Notifications">
          <header>
            <h2>Notifications</h2>
            {list.length > 1 && (
              <button
                type="button"
                className="textlink"
                onClick={() => {
                  forgetAll();
                  setOpen(false);
                }}
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              className="textlink"
              onClick={() => {
                setOpen(false);
                go('account');
              }}
            >
              Settings
            </button>
          </header>
          {list.length ? (
            <ul>
              {list.map(n => (
                <li key={n.id}>
                  <button
                    type="button"
                    className="bell-item"
                    onClick={() => {
                      setOpen(false);
                      openNotice(n);
                    }}
                  >
                    {heading(n) && <b className="clip">{heading(n)}</b>}
                    <span>{n.text}</span>
                    <small title={dateTime(n.time)}>{ago((Date.now() - n.time) / 60000)}</small>
                  </button>
                  <IconButton icon={X} label="Clear this notification" onClick={() => forget(n.id)} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="bell-none">
              <BellOff size={18} aria-hidden />
              <p>Nothing new. Choose what you hear about in your account settings.</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
