import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Item } from '../ui/kit.tsx';

/** A menu at the pointer, for right clicks. It offers nothing that is not also a button. */
export function PopupMenu({
  at,
  items,
  onClose,
}: {
  at: { x: number; y: number };
  items: Item[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(at.x, innerWidth - r.width - 8)),
      top: Math.max(8, Math.min(at.y, innerHeight - r.height - 8)),
    });
    ref.current!.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }, [at]);
  useEffect(() => {
    const off = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    addEventListener('pointerdown', off);
    addEventListener('resize', off);
    addEventListener('blur', off);
    return () => {
      removeEventListener('pointerdown', off);
      removeEventListener('resize', off);
      removeEventListener('blur', off);
    };
  }, []);
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      return onClose();
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    all[
      (all.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length
    ]?.focus();
  };
  return createPortal(
    <div
      ref={ref}
      className="menu"
      role="menu"
      style={{ minWidth: 200, ...pos }}
      onKeyDown={keys}
      onContextMenu={e => e.preventDefault()}
    >
      {items.map((it, i) =>
        it === 'line' ? (
          <hr key={i} />
        ) : 'title' in it ? (
          <div key={i} className="menu-title">
            {it.title}
          </div>
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            className={it.danger ? 'danger' : ''}
            onClick={() => {
              onClose();
              it.run?.();
            }}
          >
            {it.icon && <it.icon size={15} aria-hidden />}
            <span>{it.label}</span>
          </button>
        ),
      )}
    </div>,
    document.fullscreenElement ?? document.body,
  );
}
