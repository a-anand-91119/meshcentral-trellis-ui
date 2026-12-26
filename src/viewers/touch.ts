/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
/** What fingers can do on a remote screen. Positions are in the window's own pixels. */
export interface Hand {
  press(x: number, y: number, right: boolean, down: boolean): void;
  move(x: number, y: number): void;
  wheel(x: number, y: number, dy: number): void;
  /** Moves the picture under the fingers, where it is larger than its frame. Returns false when there is nothing to move. */
  pan(dx: number, dy: number): boolean;
  pinch(by: number, x: number, y: number): void;
  /** Trackpad: moves the pointer by this much. */
  nudge(dx: number, dy: number): void;
  spot(): { x: number; y: number };
}
export interface Mode {
  trackpad: boolean;
  zoomed: boolean;
}
const far = (a: { x: number; y: number }, b: { x: number; y: number }, d: number) =>
  Math.abs(a.x - b.x) > d || Math.abs(a.y - b.y) > d;

/* Direct: tap clicks, two quick taps double click, a long press and lift right clicks, a long press and move drags, two fingers scroll.
   Trackpad: one finger moves the pointer, a tap clicks, a long press right clicks or drags, two fingers scroll.
   In a zoomed picture one finger moves the picture and two fingers zoom. */
export function touches(el: HTMLElement, hand: Hand, mode: () => Mode): () => void {
  let start = { x: 0, y: 0 },
    last = { x: 0, y: 0 },
    began = 0,
    moved = false,
    long = false,
    drag = false,
    two = false,
    spread = 0,
    timer = 0,
    tap = { t: 0, x: 0, y: 0 };
  const at = (t: Touch) => ({ x: t.clientX, y: t.clientY });
  const middle = (e: TouchEvent) => ({
    x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
    y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
  });
  const gap = (e: TouchEvent) =>
    Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const where = () => (mode().trackpad ? hand.spot() : last);
  const release = () => {
    if (!drag) return;
    drag = false;
    const p = where();
    hand.press(p.x, p.y, false, false);
  };
  const down = (e: TouchEvent) => {
    e.preventDefault();
    clearTimeout(timer);
    release(); // a second finger ends a drag, and must not leave the button down
    if (e.touches.length === 2) {
      two = true;
      last = middle(e);
      spread = gap(e);
      return;
    }
    if (e.touches.length > 1) return;
    start = last = at(e.touches[0]);
    began = Date.now();
    moved = long = drag = two = false;
    timer = window.setTimeout(() => {
      if (!moved && !two) {
        long = true;
        navigator.vibrate?.(20);
      }
    }, 500);
  };
  const move = (e: TouchEvent) => {
    e.preventDefault();
    if (two) {
      if (e.touches.length < 2) return;
      const m = middle(e),
        g = gap(e);
      if (mode().zoomed || Math.abs(g - spread) > 40) {
        hand.pinch(g / spread, m.x, m.y);
        hand.pan(m.x - last.x, m.y - last.y);
        spread = g;
        last = m;
      } else if (Math.abs(m.y - last.y) > 1) {
        const p = mode().trackpad ? hand.spot() : m;
        hand.wheel(p.x, p.y, (last.y - m.y) * 3);
        last = m;
      }
      return;
    }
    const p = at(e.touches[0]),
      dx = p.x - last.x,
      dy = p.y - last.y;
    if (!moved && !far(p, start, long ? 4 : 10)) return;
    if (!moved) {
      moved = true;
      clearTimeout(timer);
      if (long) {
        drag = true;
        const s = mode().trackpad ? hand.spot() : start;
        hand.press(s.x, s.y, false, true);
      }
    }
    last = p;
    if (mode().trackpad) hand.nudge(dx * 1.5, dy * 1.5);
    else if (drag || !mode().zoomed || !hand.pan(dx, dy)) hand.move(p.x, p.y);
  };
  const up = (e: TouchEvent) => {
    e.preventDefault();
    clearTimeout(timer);
    if (e.touches.length) return;
    if (two) return;
    const p = where();
    if (drag) return release();
    if (moved) return;
    const click = (q: { x: number; y: number }, right: boolean) => {
      hand.press(q.x, q.y, right, true);
      hand.press(q.x, q.y, right, false);
    };
    if (long) return click(p, true);
    if (mode().trackpad) {
      if (Date.now() - began <= 300) click(p, false);
      return;
    }
    // The second click goes where the first one was: a finger never lands on the same spot, and Windows wants the same spot.
    const again = Date.now() - tap.t < 400 && !far(p, tap, 30);
    click(again ? tap : p, false);
    tap = again ? { t: 0, x: 0, y: 0 } : { t: Date.now(), ...p };
  };
  const stop = () => {
    clearTimeout(timer);
    release();
    long = false;
    moved = true;
  };
  const o = { passive: false } as const;
  el.addEventListener('touchstart', down, o);
  el.addEventListener('touchmove', move, o);
  el.addEventListener('touchend', up, o);
  el.addEventListener('touchcancel', stop);
  return () => {
    stop();
    el.removeEventListener('touchstart', down);
    el.removeEventListener('touchmove', move);
    el.removeEventListener('touchend', up);
    el.removeEventListener('touchcancel', stop);
  };
}
