import { useEffect, useRef, useState } from 'react';
import { plural } from '../../format.ts';
import { signOut } from '../../live/backend.ts';
import { raw, useRaw } from '../../live/core.ts';
import { canSignOut, mainVars, withKey } from '../../live/door.ts';
import type { SessionKind } from '../../data/types.ts';
import { disconnect, get, toast } from '../../store.ts';
import { Button } from '../../ui/kit.tsx';

/** Windows of this browser share one session, so work in one of them counts for all. Kept apart for each account and domain. */
const slot = () => `_next-active:${raw.me._id}`;
const lastUse = () => {
  try {
    return Number(localStorage.getItem(slot())) || 0;
  } catch {
    return 0;
  }
};

/** Follows the server's rule for idle people, and keeps the session from running out while someone works. */
export function Idle() {
  const limit = useRaw(() => Number(raw.server.timeout) || 0),
    out = useRaw(() => raw.server.logoutonidlesessiontimeout !== false && canSignOut()),
    minutes = useRaw(() => Number(mainVars.sessionTime) || 0),
    [left, setLeft] = useState(Infinity),
    used = useRef(Date.now()),
    told = useRef(0);
  /** Other windows hear about it at most every three seconds. */
  const touch = useRef((now = Date.now()) => {
    used.current = now;
    if (now - told.current < 3000) return;
    told.current = now;
    try {
      localStorage.setItem(slot(), String(now));
    } catch {
      /* only this window then */
    }
  });
  useEffect(() => {
    if (!limit) return;
    /* After hours asleep the first movement of the mouse comes before the timer, and must not count as work. */ const over =
        () => limit <= Date.now() - Math.max(used.current, lastUse()),
      on = () => {
        if (!over()) touch.current();
        else if (!gone) {
          clearTimeout(t);
          look();
        }
      },
      all = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    touch.current();
    let t = 0,
      gone = false;
    all.forEach(e => addEventListener(e, on, { passive: true, capture: true }));
    // Pages of plugins and of the server in frames count too. Adding the same listener again does nothing, and a page that was loaded meanwhile gets it now.
    const frames = () => {
      for (const f of document.querySelectorAll('iframe'))
        try {
          all.forEach(e => f.contentWindow?.addEventListener(e, on, { passive: true, capture: true }));
        } catch {
          /* another site */
        }
    };
    const look = () => {
      frames();
      const rest = limit - (Date.now() - Math.max(used.current, lastUse()));
      if (rest <= 0) {
        const time = plural(Math.max(1, Math.round(limit / 60000)), 'minute');
        if (out) {
          gone = true;
          void signOut(`You were signed out because nothing happened for ${time}.`);
          return;
        }
        const open = Object.entries(get().sessions).flatMap(([id, s]) =>
          Object.keys(s).map(k => [id, k as SessionKind] as const),
        );
        open.forEach(([id, k]) => disconnect(id, k));
        if (open.length) toast(`Remote sessions were closed because nothing happened for ${time}`);
        used.current = Date.now();
      }
      setLeft(rest);
      t = window.setTimeout(look, rest < 310000 ? 1000 : 10000);
    };
    look();
    return () => {
      clearTimeout(t);
      all.forEach(e => removeEventListener(e, on, { capture: true }));
    };
  }, [limit, out]);
  // The session on the server is renewed right away, because it may be old already, and then well before it ends. Until the server said how long it lasts, often.
  useEffect(() => {
    const renew = () => void fetch(withKey('refresh.ashx'), { cache: 'no-store' }).catch(() => undefined),
      t = setInterval(renew, (minutes || 10) * 48000);
    renew();
    return () => clearInterval(t);
  }, [minutes]);
  const busy = out || Object.values(get().sessions).some(s => Object.keys(s).length > 0);
  if (!limit || !busy || left > 300000 || left > limit - 5000) return null;
  const s = Math.max(0, Math.ceil(left / 1000));
  return (
    <div className="door-idle" role="status">
      <span>
        {out ? 'Signing you out' : 'Closing remote sessions'} in{' '}
        {s <= 60 ? plural(s, 'second') : plural(Math.round(s / 60), 'minute')}, because nothing is happening.
      </span>
      <Button
        kind="primary"
        onClick={() => {
          told.current = 0;
          touch.current();
          setLeft(limit);
        }}
      >
        {out ? 'Stay signed in' : 'Keep them open'}
      </Button>
    </div>
  );
}
