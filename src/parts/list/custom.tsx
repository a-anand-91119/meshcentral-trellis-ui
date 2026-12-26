import { useEffect, useState } from 'react';
import type { Device } from '../../data/types.ts';
import { meshId, nodeId } from '../../live/map.ts';
import { openDialog, toast } from '../../store.ts';
import { Button } from '../../ui/kit.tsx';
import type { Extras, Place } from './api.ts';
import { CustomDialog } from './dialogs.tsx';
import { list } from './index.ts';

/** Buttons the server administrator added to one part of the device page, in the server's configuration. Plugins and other programs hear of them as events. */
export function CustomButtons({ d, place }: { d: Device; place: Place }) {
  const [x, setX] = useState<Extras>();
  useEffect(() => {
    let on = true;
    list.extras().then(
      v => {
        if (on) setX(v);
      },
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, []);
  const all = Object.entries(x?.onDevice[place] ?? {}).filter(
    ([, b]) =>
      b?.name &&
      (place !== 'devicebuttons' || b.showif == null || b.showif === meshId(d.group) || b.showif === nodeId(d.id)),
  );
  if (!all.length) return null;
  const press = (id: string, b: (typeof all)[number][1]) => {
    const from = { section: place, element: id, selectedDevices: [nodeId(d.id)] },
      dialog = /^dialog:(.+)$/.exec(b.action ?? '')?.[1];
    if (dialog && x!.dialogs[dialog])
      return openDialog(
        <CustomDialog of={x!.dialogs[dialog]} name={dialog} from={() => from} done={() => undefined} />,
      );
    if (b.action !== 'event') return toast(`The server gives “${b.name}” nothing to do`, 'bad');
    try {
      list.customEvent({ ...from, logmsg: b.logmsg });
      toast(`${b.name} sent`, 'ok');
    } catch (e) {
      toast((e as Error).message, 'bad');
    }
  };
  return (
    <div className="list-own" role="group" aria-label="Actions of this server">
      {all.map(([id, b]) => (
        <Button key={id} onClick={() => press(id, b)}>
          {String(b.name)}
        </Button>
      ))}
    </div>
  );
}
