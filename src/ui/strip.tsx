import { useRef, useState } from 'react';
import { ListX, Menu as MenuIcon, X } from 'lucide-react';
import { DeviceIcon } from '../parts/brand/device.tsx';
import { forget, forgetAll, keepOrder, lastView, move } from '../parts/list/recent.ts';
import { openDevice, set, useStore } from '../store.ts';
import { IconButton } from './kit.tsx';

/** The devices opened last. They stay over a reload, and can be put in another order by dragging, or with Shift and the arrow keys. */
export function Strip({ page, arg }: { page: string; arg: string }) {
  const { tabs, sessions, devices } = useStore(s => s),
    box = useRef<HTMLDivElement>(null),
    [held, setHeld] = useState(''),
    dragged = useRef(false);
  const shown = tabs.filter(id => devices.some(d => d.id === id)),
    here = page === 'device' ? arg : '',
    more = shown.some(id => id !== here && !Object.keys(sessions[id] ?? {}).length);
  const drag = (e: React.PointerEvent, id: string) => {
    dragged.current = false;
    if (e.button !== 0 || e.pointerType === 'touch' || (e.target as Element).closest('.icon')) return; // fingers scroll the strip
    const from = e.clientX;
    let on = false;
    const go = (m: PointerEvent) => {
      if (!on && Math.abs(m.clientX - from) < 7) return;
      if (!on) {
        on = dragged.current = true;
        setHeld(id);
      }
      const all = [...box.current!.querySelectorAll<HTMLElement>('.dtab')],
        mine = all.findIndex(x => x.dataset.id === id),
        over = all.findIndex(x => {
          const r = x.getBoundingClientRect();
          return m.clientX >= r.left && m.clientX < r.right;
        });
      if (mine < 0 || over < 0 || over === mine) return;
      // Only past the middle, or two tabs of different width would change places all the time.
      const r = all[over].getBoundingClientRect(),
        middle = r.left + r.width / 2;
      if (over > mine ? m.clientX > middle : m.clientX < middle) move(id, over);
    };
    const end = () => {
      removeEventListener('pointermove', go);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (on) {
        setHeld('');
        keepOrder();
      }
    };
    addEventListener('pointermove', go);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };
  const keys = (e: React.KeyboardEvent, id: string) => {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!by || !e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    move(id, tabs.indexOf(id) + by);
    keepOrder();
  };
  return (
    <div className="strip" ref={box}>
      <IconButton icon={MenuIcon} className="burger" label="Open menu" onClick={() => set({ navOpen: true })} />
      {shown.map(id => {
        const d = devices.find(x => x.id === id)!,
          live = Object.keys(sessions[id] ?? {}),
          on = here === id;
        return (
          <div
            key={id}
            data-id={id}
            className={`dtab ${on ? 'on' : ''} ${held === id ? 'held' : ''}`}
            onPointerDown={e => drag(e, id)}
          >
            <button
              type="button"
              aria-current={on ? 'page' : undefined}
              aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight"
              onKeyDown={e => keys(e, id)}
              title={live.length ? `${d.name}. Open: ${live.join(', ')}` : d.name}
              onClick={() => {
                if (dragged.current) {
                  dragged.current = false;
                  return;
                }
                openDevice(id, on ? 'overview' : (live[0] ?? lastView(id) ?? 'overview'));
              }}
            >
              {live.length ? <i className="dot live" /> : <DeviceIcon d={d} size={13} />}
              <span className="clip">{d.name}</span>
            </button>
            <IconButton
              icon={X}
              label={live.length ? `Disconnect and close ${d.name}` : `Close ${d.name}`}
              onClick={() => forget(id)}
            />
          </div>
        );
      })}
      {shown.length > 1 && more && (
        <IconButton
          icon={ListX}
          className="strip-clear"
          label="Clear the recent devices. Open sessions stay."
          onClick={() => forgetAll(here)}
        />
      )}
    </div>
  );
}
