import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { deskPrefs } from '../viewers/prefs.ts';
import { touches } from '../viewers/touch.ts';
import { handsFree } from '../ui/leave.ts';
import { desktopOf } from './links.ts';
import type { DesktopLink } from './desktop.ts';

const none = () => () => undefined;
/** Re-renders when the session's displays, delay or lock state change. */
export function useDesktop(id: string): DesktopLink | undefined {
  const link = desktopOf(id);
  useSyncExternalStore(link?.subscribe ?? none, () => link?.version ?? 0);
  return link;
}
export interface TouchOptions {
  trackpad: boolean;
  keyboard: boolean;
}

/** The remote picture. Several can show the same session: the device page and the wall of desktops, for example. */
/** A size, the whole picture in its own shape, or stretched over the whole window. */
export type Zoom = number | 'fit' | 'fill';
export function LiveScreen({
  id,
  input,
  quiet,
  zoom = 'fit',
  rotate = 0,
  touch,
  onZoom,
  onKeyboard,
}: {
  id: string;
  input?: boolean;
  /** One of several: the keyboard goes along with the mouse, and to none of them when the mouse is elsewhere. */ quiet?: boolean;
  zoom?: Zoom;
  rotate?: number;
  touch?: TouchOptions;
  onZoom?: (z: number) => void;
  onKeyboard?: (on: boolean) => void;
}) {
  const link = useDesktop(id),
    box = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    keys = useRef<HTMLTextAreaElement>(null),
    dot = useRef<HTMLDivElement>(null),
    [fit, setFit] = useState([0, 0]);
  const w = link?.canvas.width ?? 0,
    h = link?.canvas.height ?? 0,
    turned = rotate % 180 !== 0,
    active = !!input && !!link && !link.viewOnly;
  const whole = Math.min(1.5, ...fit),
    across = zoom === 'fill' ? fit[0] : zoom === 'fit' ? whole : zoom,
    down = zoom === 'fill' ? fit[1] : across; // how much larger it is in the window
  const now = useRef({ across, down, zoom, touch, onZoom, rotate });
  now.current = { across, down, zoom, touch, onZoom, rotate };
  const pad = useRef({ x: -1, y: -1 }),
    typedSoFar = useRef('');

  useEffect(() => {
    if (!link || !w) return;
    const draw = canvas.current!.getContext('2d', { alpha: false })!;
    let frame = 0;
    const paint = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        draw.drawImage(link.canvas, 0, 0);
      });
    };
    paint();
    const stop = link.onFrame(paint);
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, [link, w, h]);
  useEffect(() => {
    const el = box.current!;
    let seen = true;
    const ro = new ResizeObserver(() => {
      const now = !!el.clientWidth;
      if (!quiet && now && !seen && document.activeElement === document.body)
        keys.current?.focus({ preventScroll: true });
      seen = now;
      if (w && el.clientWidth && el.clientHeight)
        setFit([el.clientWidth / (turned ? h : w), el.clientHeight / (turned ? w : h)]);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h, turned]);
  useEffect(() => {
    if (!active) return;
    const el = canvas.current!,
      wheel = (e: WheelEvent) => {
        e.preventDefault();
        link.wheel(spot(e), e.deltaMode ? e.deltaY * 40 : e.deltaY, e);
      },
      away = () => {
        link.releaseAll();
        if (quiet) keys.current?.blur();
      };
    if (!quiet && handsFree()) keys.current!.focus({ preventScroll: true });
    el.addEventListener('wheel', wheel, { passive: false });
    addEventListener('blur', away);
    return () => {
      el.removeEventListener('wheel', wheel);
      removeEventListener('blur', away);
      link.releaseAll();
    };
  }, [active, link, w]);

  /** The remote pixel under a point of the window, whatever the zoom and rotation. */
  const under = (x: number, y: number) => {
    const r = canvas.current!.getBoundingClientRect(),
      a = (-now.current.rotate * Math.PI) / 180,
      dx = (x - r.left - r.width / 2) / now.current.across,
      dy = (y - r.top - r.height / 2) / now.current.down;
    return {
      x: Math.max(0, Math.min(w - 1, Math.round(dx * Math.cos(a) - dy * Math.sin(a) + w / 2))),
      y: Math.max(0, Math.min(h - 1, Math.round(dx * Math.sin(a) + dy * Math.cos(a) + h / 2))),
    };
  };
  const spot = (e: MouseEvent) => under(e.clientX, e.clientY);

  /* Fingers. The mouse handlers below ignore them. */
  const place = () => {
    const d = dot.current,
      b = box.current;
    if (!d || !b) return;
    const r = b.getBoundingClientRect();
    d.style.transform = `translate(${pad.current.x - r.left}px, ${pad.current.y - r.top}px)`;
  };
  useEffect(() => {
    if (touch?.trackpad && w) {
      const r = canvas.current!.getBoundingClientRect();
      pad.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      place();
    }
  }, [touch?.trackpad, w]);
  useEffect(() => {
    if (!link || !w || !onZoom) return;
    const el = box.current!,
      can = () => active;
    return touches(
      el,
      {
        press: (x, y, right, down) => {
          if (can()) link.mouse(under(x, y), right ? 8 : 2, down);
        },
        move: (x, y) => {
          if (can()) link.mouse(under(x, y));
        },
        wheel: (x, y, dy) => {
          if (can()) link.wheel(under(x, y), dy);
        },
        pan: (dx, dy) => {
          const x = el.scrollLeft,
            y = el.scrollTop;
          el.scrollBy(-dx, -dy);
          return (
            el.scrollWidth > el.clientWidth + 1 ||
            el.scrollHeight > el.clientHeight + 1 ||
            x !== el.scrollLeft ||
            y !== el.scrollTop
          );
        },
        pinch: by => {
          const z = Math.max(0.25, Math.min(4, now.current.across * by));
          now.current.onZoom?.(z);
        },
        nudge: (dx, dy) => {
          const r = canvas.current!.getBoundingClientRect(),
            b = el.getBoundingClientRect(),
            p = pad.current,
            x = Math.max(r.left, Math.min(r.right - 1, p.x + dx)),
            y = Math.max(r.top, Math.min(r.bottom - 1, p.y + dy));
          // At the edge of a zoomed picture the picture moves instead of the pointer.
          const over = {
            x: x < b.left + 24 ? x - b.left - 24 : x > b.right - 24 ? x - b.right + 24 : 0,
            y: y < b.top + 24 ? y - b.top - 24 : y > b.bottom - 24 ? y - b.bottom + 24 : 0,
          };
          el.scrollBy(over.x, over.y);
          pad.current = {
            x: Math.max(b.left, Math.min(b.right - 1, x)),
            y: Math.max(b.top, Math.min(b.bottom - 1, y)),
          };
          place();
          if (can()) link.mouse(under(pad.current.x, pad.current.y));
        },
        spot: () => pad.current,
      },
      () => ({ trackpad: !!now.current.touch?.trackpad, zoomed: typeof now.current.zoom === 'number' }),
    );
  }, [link, w, h, active, rotate, !onZoom]);
  useEffect(() => {
    const k = keys.current;
    if (!k || !active) return;
    k.value = typedSoFar.current = '';
    if (touch?.keyboard) {
      k.blur();
      k.focus({ preventScroll: true });
    }
  }, [touch?.keyboard, active]);

  /* The browser tells of the first button that goes down and of the last one that comes up. What the others do in between only shows in `buttons` of a move. */
  const hand = useRef<number | null>(null),
    drop = () => {
      hand.current = null;
      link?.letGo();
    };
  const pointer = (e: React.PointerEvent) => {
    if (!active || e.pointerType === 'touch') return;
    const at = spot(e.nativeEvent),
      down = e.type === 'pointerdown';
    if (
      quiet &&
      !down &&
      document.activeElement !== keys.current &&
      document.hasFocus() &&
      (handsFree() || document.activeElement?.matches('.desk-keys'))
    )
      keys.current!.focus({ preventScroll: true });
    if (down) {
      e.preventDefault();
      keys.current!.focus({ preventScroll: true });
      canvas.current!.setPointerCapture(e.pointerId);
      hand.current ??= 0;
    } else if (e.type === 'pointerup') e.preventDefault();
    const was = hand.current,
      now = e.buttons & 7;
    if (was === null || was === now) {
      if (!down) link.mouse(at, 0, false, e.nativeEvent);
    } // a button pressed outside the picture is not for the device
    else {
      for (const [bit, b] of [
        [1, 2],
        [2, 8],
        [4, 32],
      ])
        if ((was ^ now) & bit) link.mouse(at, b, !!(now & bit), e.nativeEvent);
      hand.current = now;
    }
    if (e.type === 'pointerup') hand.current = null;
  };
  /* The hidden field has the focus, so the browser builds accents, Alt codes and other input methods by itself. */
  const typed = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget,
      ev = e.nativeEvent as InputEvent;
    if (!active) {
      el.value = '';
      return;
    }
    if (touch?.keyboard) {
      // On-screen keyboards correct words as they go, so what changed is worked out and sent.
      const was = typedSoFar.current,
        is = el.value;
      let same = 0;
      while (same < was.length && was[same] === is[same]) same++;
      for (let i = same; i < was.length; i++) link.tapKey(8);
      const add = is.slice(same);
      if (add === '\n') link.tapKey(13);
      else if (add) link.text(add);
      if (!was && !is && ev.inputType.startsWith('delete')) link.tapKey(8);
      typedSoFar.current = is;
      if (is.length > 200 || add === '\n') typedSoFar.current = el.value = '';
      return;
    }
    if (ev.isComposing) return;
    if (ev.inputType === 'insertText' && ev.data) link.text(ev.data);
    el.value = '';
  };
  const showMouse = deskPrefs().showmouse;
  return (
    <div className={`screen ${typeof zoom === 'number' ? 'free' : ''}`} ref={box}>
      {!w && <span className="spinner" />}
      <div className="screen-size" style={{ width: (turned ? h : w) * across, height: (turned ? w : h) * down }}>
        <canvas
          ref={canvas}
          className="live-screen"
          width={w}
          height={h}
          role="img"
          aria-label="Remote screen"
          style={{
            transform: `translate(-50%, -50%) scale(${across}, ${down}) rotate(${rotate}deg)`,
            cursor: !active ? 'default' : showMouse ? link.cursor : 'none',
          }}
          onPointerMove={pointer}
          onPointerDown={pointer}
          onPointerUp={pointer}
          onPointerCancel={drop}
          onLostPointerCapture={drop}
          onPointerLeave={() => {
            if (quiet && hand.current === null) keys.current?.blur();
          }}
          onMouseUp={e => {
            if (active && e.button > 2) e.preventDefault();
          }}
          onContextMenu={e => active && e.preventDefault()}
        />
      </div>
      {touch?.trackpad && (
        <div className="desk-pointer" ref={dot} aria-hidden>
          <svg width="18" height="23" viewBox="0 0 14 18">
            <path d="M1 1v13l3.5-3 2.3 5.4 2.4-1L6.9 10H12z" fill="#fff" stroke="#000" />
          </svg>
        </div>
      )}
      {active && (
        <textarea
          ref={keys}
          className="desk-keys"
          aria-label="Keyboard input for the remote screen"
          inputMode={touch?.keyboard ? 'text' : 'none'}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onKeyDown={e => {
            e.stopPropagation();
            if (!link.keyDown(e.nativeEvent)) e.preventDefault();
          }}
          onKeyUp={e => {
            e.stopPropagation();
            e.preventDefault();
            link.keyUp(e.nativeEvent);
          }}
          onInput={typed}
          onCompositionEnd={e => {
            if (touch?.keyboard) return;
            if (e.data) link.text(e.data);
            e.currentTarget.value = '';
          }}
          onPaste={e => e.preventDefault()}
          onBlur={() => {
            link.releaseAll();
            setTimeout(() => {
              if (document.activeElement !== keys.current) onKeyboard?.(false);
            }, 150);
          }}
        />
      )}
    </div>
  );
}
