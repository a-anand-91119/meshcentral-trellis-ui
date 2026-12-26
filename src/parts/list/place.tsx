import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import { dateTime } from '../../format.ts';
import { can } from '../../live/core.ts';
import { LIVE } from '../../mode.ts';
import { closeDialog, get, toast, useStore } from '../../store.ts';
import { Button, Dialog, Field, Status } from '../../ui/kit.tsx';
import type { Row } from './api.ts';
import { list } from './index.ts';
import { still } from './open.tsx';
import { usePref } from '../../live/prefs.ts';
import { readPlace, sources, spotOf } from './spots.ts';
import { World, type WorldRef } from './world.tsx';
import { DeviceIcon } from '../brand/device.tsx';

export const mayPlace = (id: string) => !LIVE || can(id, 'manageDevices');
/** Saves only when the device is still there and may still be placed. */
export async function savePlace(id: string, at: { lat: number; lon: number } | null) {
  if (!get().devices.some(d => d.id === id)) throw new Error('This device is gone.');
  if (!mayPlace(id)) throw new Error('Your account may not change this device any more.');
  await list.place(id, at);
}
/** Groups are told apart by id, because two can have the same name. Empty means all of them. */
export function GroupPick({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (id: string) => void;
  label?: string;
}) {
  const groups = useStore(s => s.groups);
  return (
    <span className="select">
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">All groups</option>
        {groups.map(g => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden />
    </span>
  );
}
/** The chosen group while it exists. */
export function useGroupPick() {
  const [group, setGroup] = useState(''),
    there = useStore(s => s.groups.some(g => g.id === group));
  return [there ? group : '', setGroup] as const;
}
const written = (lat: number, lon: number) => `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

/** Shows and changes where one device is. Used by the map and by the device page. */
export function LocationDialog({ id, at }: { id: string; at?: { lat: number; lon: number } }) {
  useStore(s => s.rev);
  const d = useStore(s => s.devices.find(x => x.id === id)),
    now = d && spotOf(list.record(d)),
    first = at ?? now,
    streets = usePref('_mapOutside') === '1';
  const [text, setText] = useState(first ? written(first.lat, first.lon) : ''),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(''),
    place = readPlace(text),
    may = mayPlace(id),
    map = useRef<WorldRef>(null);
  if (!d)
    return (
      <Dialog title="Location">
        <p>This device is gone.</p>
      </Dialog>
    );
  const clear = () => {
    setBusy(true);
    setFailed('');
    savePlace(id, null)
      .then(
        () => {
          toast('Location removed', 'ok');
          closeDialog();
        },
        (e: Error) => setFailed(e.message),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Dialog
      wide
      title={`Location of ${d.name}`}
      ok={may ? 'Save' : undefined}
      onOk={async () => {
        if (!place) throw new Error('Enter a latitude and a longitude, such as 50.85, 4.35.');
        await savePlace(id, place);
        toast('Location saved', 'ok');
      }}
    >
      <p className="muted">
        {now ? `${sources[now.from]}${now.at ? `, ${dateTime(now.at)}` : ''}.` : 'The location is not known.'}
        {may && ' Click the map or enter the coordinates.'}
      </p>
      <div className="list-minimap">
        <World
          ref={map}
          label="Map"
          streets={streets}
          placing={may}
          onPlace={(lat, lon) => setText(written(lat, lon))}
          start={first ? [first] : []}
        >
          {f => {
            if (!place) return null;
            const p = f.at(place.lat, place.lon);
            return (
              <span className="list-pinpoint" style={{ left: p.x, top: p.y }}>
                <MapPin size={26} aria-hidden />
              </span>
            );
          }}
        </World>
      </div>
      <Field label="Latitude and longitude" hint={text && !place ? 'For example 50.85, 4.35' : undefined}>
        <input
          value={text}
          readOnly={!may}
          onChange={e => {
            setText(e.target.value);
            const to = readPlace(e.target.value);
            if (to) map.current?.show([to], 6);
          }}
          placeholder="50.85, 4.35"
        />
      </Field>
      {may && now?.from === 'hand' && (
        <div>
          <Button disabled={busy} onClick={clear}>
            Remove the location set by hand
          </Button>
        </div>
      )}
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
    </Dialog>
  );
}
/** Chooses which device belongs at a point of the map. */
export function PlaceDialog({ rows, at }: { rows: Row[]; at: { lat: number; lon: number } }) {
  const devices = useStore(s => s.devices),
    rev = useStore(s => s.rev),
    [group, setGroup] = useGroupPick(),
    [q, setQ] = useState(''),
    [id, setId] = useState('');
  const mine = useMemo(() => still(rows.map(r => r.d.id)).filter(r => mayPlace(r.d.id)), [rows, devices, rev]);
  const hits = useMemo(
      () =>
        mine.filter(r => (!group || r.d.group === group) && r.d.name.toLowerCase().includes(q.toLowerCase().trim())),
      [mine, group, q],
    ),
    shown = hits.slice(0, 200),
    there = shown.some(r => r.d.id === id);
  // Only a device that can be seen may be chosen.
  useEffect(() => {
    if (id && !there) setId('');
  }, [id, there]);
  return (
    <Dialog
      title="Place a device here"
      ok="Place"
      onOk={async () => {
        if (!there) throw new Error('Choose a device first.');
        await savePlace(id, at);
        toast('Location saved', 'ok');
      }}
    >
      <p className="muted num">{written(at.lat, at.lon)}</p>
      <div className="two">
        <Field label="Name">
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Part of the name" />
        </Field>
        <Field label="Device group">
          <GroupPick value={group} onChange={setGroup} />
        </Field>
      </div>
      <div className="list-choose" role="radiogroup" aria-label="Device">
        {shown.map(({ d }) => (
          <label key={d.id}>
            <input type="radio" name="list-place" checked={id === d.id} onChange={() => setId(d.id)} />
            <Status d={d} />
            <DeviceIcon d={d} />
            <span className="clip">{d.name}</span>
          </label>
        ))}
        {!hits.length && <p className="muted">No device matches.</p>}
        {hits.length > shown.length && <p className="muted">Type part of a name to see the rest.</p>}
      </div>
    </Dialog>
  );
}
