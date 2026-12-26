import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Zoom } from '../live/screen.tsx';

/* Full screen. The bars above and below the remote screen lie over it there and move out of the way. The middle of the top edge brings them back,
   and so does Ctrl + Shift + F. With Ctrl and Shift held, the wheel, + and - change the size and dragging moves the picture.
   Everything here is taken before it reaches the remote screen, and only in full screen. On touch screens the bars stay where they are. */

const fingers = matchMedia('(pointer: coarse)').matches;
const FIRST = 5000,
  AFTER = 3000,
  EDGE = 6;

export interface ZoomControl {
  zoom: Zoom;
  set: (z: Zoom) => void;
  /** The remote screen, as it is turned now. */
  width: number;
  /** Keys and turns that were used here, so the device does not take the held Ctrl or Shift for a key press. */
  used?: () => void;
}
export interface Full {
  full: boolean;
  away: boolean;
  hint: boolean;
  note: string;
}

export function useFull(view: RefObject<HTMLElement | null>, open: boolean, z?: ZoomControl): Full {
  const [full, setFull] = useState(false),
    [away, setAway] = useState(false),
    [hint, setHint] = useState(false),
    [note, setNote] = useState('');
  const now = useRef({ away, z });
  now.current = { away, z };
  /** The point of the picture that stays where it is while the size changes. */
  const fixed = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null),
    before = useRef<Zoom | null>(null),
    fade = useRef(0);

  useEffect(() => {
    const look = () => setFull(!!view.current && document.fullscreenElement === view.current);
    look();
    document.addEventListener('fullscreenchange', look);
    return () => document.removeEventListener('fullscreenchange', look);
  }, [view]);

  /* The bars */
  useEffect(() => {
    if (!full || !open || fingers) return;
    const el = view.current!,
      bars = () => [...el.querySelectorAll<HTMLElement>(':scope > .vbar, :scope > .vfoot')];
    let timer = 0,
      pinned = false,
      typing = false,
      at = { x: innerWidth / 2, y: innerHeight / 2 };
    const over = () =>
      bars().some(b => {
        const r = b.getBoundingClientRect();
        return at.y >= r.top && at.y <= r.bottom;
      });
    const inUse = () =>
      pinned ||
      over() ||
      !!document.querySelector('dialog[open]') ||
      bars().some(b => b.querySelector('[aria-expanded=true]') || (typing && b.matches(':focus-within')));
    /** What is typed goes to the remote screen, also after a click on "Full screen" or another button that is out of sight now. */
    const typeThere = () => {
      const now = document.activeElement;
      if (!now || now === document.body || bars().some(b => b.contains(now)))
        el.querySelector<HTMLElement>('.desk-keys, .direct-screen canvas')?.focus({ preventScroll: true });
    };
    const show = () => {
        clearTimeout(timer);
        timer = 0;
        setAway(false);
      },
      hide = () => {
        clearTimeout(timer);
        timer = 0;
        typeThere();
        setAway(true);
        setHint(false);
      };
    const later = (ms: number) => {
      timer ||= window.setTimeout(() => {
        timer = 0;
        if (inUse()) later(1000);
        else hide();
      }, ms);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      typing = false;
      at = { x: e.clientX, y: e.clientY };
      if (!now.current.away) {
        if (over()) {
          clearTimeout(timer);
          timer = 0;
        } else later(AFTER);
        return;
      }
      if (at.y <= EDGE && Math.abs(at.x - innerWidth / 2) < Math.max(110, innerWidth * 0.08) && !e.buttons) show();
    };
    const key = (e: KeyboardEvent) => {
      typing = true; // somebody who goes through the toolbar with the keyboard keeps it, until the mouse moves
      if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.key.toLowerCase() !== 'f') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      now.current.z?.used?.();
      if (e.repeat) return;
      pinned = now.current.away;
      if (pinned) show();
      else hide();
    };
    typeThere();
    setAway(false);
    setHint(true);
    later(FIRST);
    el.addEventListener('pointermove', move, true);
    addEventListener('keydown', key, true);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('pointermove', move, true);
      removeEventListener('keydown', key, true);
      setAway(false);
      setHint(false);
    };
  }, [full, open, view]);

  /* The size */
  const zooms = !!z;
  useEffect(() => {
    if (!full || !open || !zooms) return;
    const el = view.current!,
      mac = /Mac/.test(navigator.platform);
    let grab: { x: number; y: number; left: number; top: number } | null = null;
    before.current = null;
    const box = () => el.querySelector<HTMLElement>('.screen'),
      picture = () => el.querySelector<HTMLElement>('.screen-size')?.getBoundingClientRect(),
      held = (e: KeyboardEvent | MouseEvent) => e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey;
    const take = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      now.current.z!.used?.();
    };
    const tell = (text: string) => {
      setNote(text);
      clearTimeout(fade.current);
      fade.current = window.setTimeout(() => setNote(''), 1200);
    };
    const by = (times: number, x = innerWidth / 2, y = innerHeight / 2) => {
      const c = now.current.z!,
        r = picture();
      if (!r?.width || !c.width) return;
      const is = r.width / c.width,
        to = Math.max(0.2, Math.min(4, is * times));
      before.current ??= c.zoom;
      fixed.current = {
        fx: Math.max(0, Math.min(1, (x - r.left) / r.width)),
        fy: Math.max(0, Math.min(1, (y - r.top) / r.height)),
        x,
        y,
      };
      c.set(to);
      tell(`${Math.round(to * 100)}%`);
    };
    const wheel = (e: WheelEvent) => {
      if (!held(e) || !el.querySelector('.stage')?.contains(e.target as Node)) return;
      take(e);
      const d = (e.deltaY || e.deltaX) * (e.deltaMode ? 33 : 1); // with Shift some browsers turn it into a sideways turn
      if (d) by(Math.max(0.8, Math.min(1.25, Math.exp(-d * 0.0012))), e.clientX, e.clientY);
    };
    const key = (e: KeyboardEvent) => {
      if (!held(e)) return;
      const k = e.key.toLowerCase();
      if (k === '+' || k === '=' || (k === '*' && e.code === 'BracketRight')) {
        take(e);
        by(1.1);
      } else if (k === '-' || k === '_') {
        take(e);
        by(1 / 1.1);
      }
      // Elsewhere this is "redo", so it only counts here while there is something to put back.
      else if (k === 'z' && before.current !== null) {
        take(e);
        now.current.z!.set(before.current);
        before.current = null;
        tell('Zoom reset');
      }
    };
    const down = (e: PointerEvent) => {
      const b = box();
      if (
        !held(e) ||
        e.pointerType === 'touch' ||
        (e.button !== 0 && !(mac && e.button === 2)) ||
        !b?.contains(e.target as Node) ||
        (b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight)
      )
        return;
      take(e);
      grab = { x: e.clientX, y: e.clientY, left: b.scrollLeft, top: b.scrollTop };
      b.classList.add('grabbed');
    };
    const move = (e: PointerEvent) => {
      if (grab) {
        const b = box();
        e.stopImmediatePropagation();
        if (!e.buttons) return up(e);
        if (b) {
          b.scrollLeft = grab.left - (e.clientX - grab.x);
          b.scrollTop = grab.top - (e.clientY - grab.y);
        }
      } else if (held(e) && !e.buttons) e.stopPropagation(); // the device would get Ctrl and Shift along with the move
    };
    const up = (e: Event) => {
      if (!grab) return;
      grab = null;
      e.stopImmediatePropagation();
      box()?.classList.remove('grabbed');
    };
    const menu = (e: MouseEvent) => {
      if (grab || (held(e) && mac)) take(e);
    };
    el.addEventListener('wheel', wheel, { capture: true, passive: false });
    addEventListener('keydown', key, true);
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointercancel', up, true);
    el.addEventListener('contextmenu', menu, true);
    return () => {
      el.removeEventListener('wheel', wheel, true);
      removeEventListener('keydown', key, true);
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', up, true);
      el.removeEventListener('pointercancel', up, true);
      el.removeEventListener('contextmenu', menu, true);
      box()?.classList.remove('grabbed');
      clearTimeout(fade.current);
      setNote('');
      if (before.current !== null) {
        now.current.z?.set(before.current);
        before.current = null;
      } // the window goes back to how it was
    };
  }, [full, open, zooms, view]);
  useLayoutEffect(() => {
    const f = fixed.current,
      b = view.current?.querySelector('.screen'),
      r = view.current?.querySelector('.screen-size')?.getBoundingClientRect();
    fixed.current = null;
    if (f && b && r)
      b.scrollBy({ left: r.left + f.fx * r.width - f.x, top: r.top + f.fy * r.height - f.y, behavior: 'instant' });
  }, [z?.zoom, view]);

  return { full: full && open && !fingers, away: full && open && !fingers && away, hint, note };
}
/** What to put on the viewer itself. */
export const fullClass = (f: Full) => (f.full ? `over-full ${f.away ? 'bars-away' : ''}` : '');
export function FullNotes({ f, zooms }: { f: Full; zooms?: boolean }) {
  if (!f.full) return null;
  return (
    <div className="full-notes" role="status">
      {f.hint && (
        <p>
          The toolbar goes away by itself. Move the pointer to the middle of the top edge, or press{' '}
          <span>
            <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F</kbd>,
          </span>{' '}
          to get it back.
          {zooms && (
            <>
              <br />
              Zoom with{' '}
              <span>
                <kbd>Ctrl</kbd> <kbd>Shift</kbd>
              </span>{' '}
              and the wheel, <kbd>+</kbd> or <kbd>−</kbd>, or drag to move the picture.
            </>
          )}
        </p>
      )}
      {f.note && <b>{f.note}</b>}
    </div>
  );
}
