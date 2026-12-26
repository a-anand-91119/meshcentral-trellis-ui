import { useState } from 'react';
import { Dialog } from '../../ui/kit.tsx';
import { useRaw } from '../../live/core.ts';
import { done } from './bits.tsx';
import { groups } from './service.ts';
import type { Target } from './api.ts';

/* The bits are MeshCentral's: web 2, 4; email 16, 32, 64; messaging 128, 256, 512. Web 8 is for Intel AMT. The stock page offers it here too, but only the setting for the whole account counts. */
const ways: [string, number, number, number][] = [
  ['In the browser', 2, 4, 0],
  ['By email', 16, 32, 64],
  ['By message', 128, 256, 512],
];
const events = ['A device connects', 'A device disconnects', 'Someone asks for help'];
export const notifyWords = (bits: number) =>
  ways
    .flatMap(([way, ...b]) => {
      const on = b.flatMap((x, i) => (bits & x ? [['connects', 'disconnects', 'help requests'][i]] : []));
      return on.length ? [`${way}: ${on.join(', ')}`] : [];
    })
    .join('. ') || 'Off';

/** The signed-in person's own notifications about a device group or one device. */
export function NotifySettingsDialog({ deviceId, groupId }: { deviceId?: string; groupId?: string }) {
  const on: Target = groupId ? { group: groupId } : { device: deviceId! },
    o = groups.options();
  const about = useRaw(() => {
    const g = groupId ? groups.info(groupId) : undefined,
      d = deviceId ? groups.access(deviceId) : undefined;
    return g ? { name: g.name, notify: g.notify } : d && { name: d.name, notify: d.notify };
  });
  const [bits, setBits] = useState(about?.notify ?? 0),
    shown = ways.filter((_, i) => i === 0 || (i === 1 ? o.notifyMail : o.notifyMessage));
  const rows = events.map((label, i) => ({ label, cells: shown.map(w => ({ way: w[0], bit: w[i + 1] as number })) }));
  if (!about)
    return (
      <Dialog title="Notifications">
        <p>This is no longer available.</p>
      </Dialog>
    );
  return (
    <Dialog
      title={`My notifications for ${about.name}`}
      ok="Save"
      onOk={() => done(groups.notify(on, bits), 'Notifications saved')}
    >
      <p className="muted">
        Only for you.{' '}
        {deviceId ? 'They come on top of the ones for its device group.' : 'They cover every device in this group.'}
      </p>
      <table className="groups-notify">
        <thead>
          <tr>
            <th>Tell me when</th>
            {shown.map(w => (
              <th key={w[0]}>{w[0]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.label}>
              <td>{r.label}</td>
              {r.cells.map(c => (
                <td key={c.way}>
                  {c.bit ? (
                    <input
                      type="checkbox"
                      aria-label={`${r.label}, ${c.way.toLowerCase()}`}
                      checked={!!(bits & c.bit)}
                      onChange={e => setBits(e.target.checked ? bits | c.bit : bits & ~c.bit)}
                    />
                  ) : (
                    <span className="muted" aria-label="Not available">
                      -
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  );
}
