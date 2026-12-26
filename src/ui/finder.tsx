import { useState } from 'react';
import { Search, ShieldCheck, Users as UsersIcon } from 'lucide-react';
import { closeDialog, go, set, useStore } from '../store.ts';
import { DeviceIcon } from '../parts/brand/device.tsx';
import { Status } from './kit.tsx';

/* Finder (Ctrl or Cmd + K) */
export function Finder() {
  const { devices, people } = useStore(s => s),
    [q, setQ] = useState(''),
    [at, setAt] = useState(0);
  const pages: [string, string][] = [
    ['Devices', 'devices'],
    ['Health', 'health'],
    ['Find a program', 'health-programs'],
    ['Events', 'events'],
    ['Files', 'files'],
    ['Scripts', 'scripts'],
    ['Users', 'users'],
    ['Roles and groups', 'users-groups'],
    ['Recordings', 'recordings'],
    ['Reports', 'reports'],
    ['Alerts', 'alerts'],
    ['Server statistics', 'server-stats'],
    ['Server sign-ins', 'server-signins'],
    ['Server features', 'server-features'],
    ['Account', 'account'],
    ['Branding', 'branding'],
  ];
  const has = (s: string) => s.toLowerCase().includes(q.toLowerCase().trim());
  const hits = [
    ...devices
      .filter(d => has(d.name + ' ' + d.desc + ' ' + d.users.join()))
      .slice(0, 6)
      .flatMap(d => {
        const base = {
          key: d.id,
          node: (
            <>
              <Status d={d} />
              <DeviceIcon d={d} />
              <span className="grow clip">{d.name}</span>
              <small>{d.desc}</small>
            </>
          ),
          to: `device-${d.id}-overview`,
        };
        return q && d.online
          ? [
              base,
              {
                key: d.id + 'd',
                node: (
                  <>
                    <span className="indent" />
                    Open desktop of {d.name}
                  </>
                ),
                to: `device-${d.id}-desktop`,
              },
            ]
          : [base];
      }),
    ...pages.filter(p => has(p[0])).map(p => ({ key: p[1], node: <span>{p[0]}</span>, to: p[1] })),
    ...people
      .filter(p => q && has(p.name))
      .map(p => ({
        key: p.id,
        node: (
          <>
            <UsersIcon size={15} />
            {p.name}
          </>
        ),
        to: `user-${p.id}`,
      })),
  ].slice(0, 12);
  const run = (to: string) => {
    go(to);
    set({ finder: false });
    closeDialog();
  };
  return (
    <div
      className="finder-bg"
      onPointerDown={e => {
        if (e.target === e.currentTarget) set({ finder: false });
      }}
    >
      <div className="finder" role="dialog" aria-label="Find anything">
        <div>
          <Search size={17} aria-hidden />
          <input
            autoFocus
            aria-label="Find a device, person or page"
            placeholder="Find a device, person or page"
            value={q}
            onChange={e => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={e => {
              if (e.key === 'Escape') set({ finder: false });
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setAt((at + 1) % hits.length);
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setAt((at + hits.length - 1) % hits.length);
              }
              if (e.key === 'Enter' && hits[at]) run(hits[at].to);
            }}
          />
        </div>
        <ul>
          {hits.map((h, i) => (
            <li key={h.key}>
              <button
                type="button"
                className={i === at ? 'on' : ''}
                onPointerEnter={() => setAt(i)}
                onClick={() => run(h.to)}
              >
                {h.node}
              </button>
            </li>
          ))}
          {!hits.length && <li className="muted none">Nothing matches.</li>}
        </ul>
      </div>
    </div>
  );
}
export const SecureNote = () => (
  <span className="status muted">
    <ShieldCheck size={15} />
    Encrypted connection
  </span>
);
