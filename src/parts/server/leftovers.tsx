import { useMemo } from 'react';
import { Copy as CopyIcon, MonitorCheck } from 'lucide-react';
import { plural } from '../../format.ts';
import { closeDialog, toast } from '../../store.ts';
import { Button, confirmFirst, Dialog, Empty, Tag } from '../../ui/kit.tsx';
import { device } from '../device/index.ts';
import { Loading, Stale, useLoaded } from './bits.tsx';
import { server } from './index.ts';
import { isCopy, readTwins, type Twin } from './signins.ts';

export const readDuplicates = async () => readTwins(await server.answer('dupagents'));

/** Devices that connected while another connection with the same identity was still open. The server gives their names, not their ids. A name can fit another device just as well, so there is no link. */
export function Duplicates() {
  const { value, failed, again } = useLoaded(readDuplicates),
    sure = value?.filter(isCopy) ?? [],
    rest = value?.filter(t => !isCopy(t)) ?? [];
  const list = (all: Twin[]) => (
    <ul className="server-people server-boxed">
      {all.map((t, i) => (
        <li key={i}>
          <div className="server-grow">
            <p>
              <b>{t.name}</b>
              {t.group && <Tag>{t.group}</Tag>}
            </p>
            <small className="num">{t.from.join(', ')}</small>
          </div>
          <span className="num muted">{plural(t.times, 'time')}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <Dialog wide title="Duplicate devices">
      {!value ? (
        <Loading failed={failed} />
      ) : (
        <>
          <Stale failed={failed} />
          {!value.length ? (
            <Empty icon={CopyIcon} title="None since the server started">
              <p>If two computers use the same agent identity, they appear here.</p>
            </Empty>
          ) : (
            <>
              {sure.length > 0 && (
                <>
                  <h3>Probably two computers with one identity</h3>
                  <p>
                    This happens when a disk with the agent on it was copied. The computers push each other out, so only
                    one of them can be reached at a time. Uninstall the agent on the copy and install it again. It then
                    appears as a device of its own.
                  </p>
                  {list(sure)}
                </>
              )}
              {rest.length > 0 && (
                <>
                  <h3>{sure.length ? 'Only a few times' : 'Nothing to worry about yet'}</h3>
                  <p>
                    After a break in the network a device can be back before the server noticed that it was gone. It
                    matters when the number keeps growing.
                  </p>
                  {list(rest)}
                </>
              )}
              <p className="muted">
                The server only gives names and addresses here. Compare the address with the one on the page of a device
                before you uninstall anything. Counted since the server started. Clearing the list under "Problems with
                agents" empties this one too.
              </p>
            </>
          )}
          <div className="row">
            <Button onClick={again}>Refresh</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

/** What the server would remove. Its own command for this cannot only look: it removes at once, in every domain of the server and also what this account does not see. So the list is worked out here, by the same rule, and exactly the devices in it are deleted one by one. */
export function IdleDevices() {
  const { value, failed, again } = useLoaded(server.idle),
    all = useMemo(() => [...(value?.list ?? [])].sort((a, b) => a.limit - a.days - (b.limit - b.days)), [value]),
    due = all.filter(d => d.days > d.limit),
    later = all.filter(d => d.days <= d.limit);
  const remove = () =>
    confirmFirst(
      `Remove ${plural(due.length, 'device')}?`,
      'Remove',
      `${due.length === 1 ? 'It is deleted with its' : 'Only the devices in this list are deleted, with their'} notes and history. A device that connects again later appears as a new one, without its history.`,
      async () => {
        // One that connected in the meantime stays, like with the server's own rule.
        const now = new Set((await server.idle()).list.filter(d => d.days > d.limit).map(d => d.id)),
          ids = due.filter(d => now.has(d.id)).map(d => d.id),
          back = due.length - ids.length,
          o = ids.length ? await device.remove(ids) : { ok: [], bad: [] };
        again();
        const stayed = back ? `${plural(back, 'device')} connected again and ${back === 1 ? 'stays' : 'stay'}` : '',
          bad = o.bad.length
            ? `${o.bad.length > 3 ? plural(o.bad.length, 'device') : o.bad.map(b => b.name).join(', ')} could not be removed. ${o.bad[0].why}`
            : '';
        if (bad)
          throw new Error(
            [o.ok.length && `${plural(o.ok.length, 'device')} removed`, bad, stayed].filter(Boolean).join('. '),
          );
        toast(
          [o.ok.length ? `${plural(o.ok.length, 'device')} removed` : 'Nothing removed', stayed]
            .filter(Boolean)
            .join('. '),
          'ok',
        );
      },
    );
  const rows = (list: typeof all) => (
    <ul className="server-people server-boxed">
      {list.slice(0, 100).map(d => {
        const left = d.limit - d.days + 1;
        return (
          <li key={d.id}>
            <div className="server-grow">
              <p>
                <b>
                  <a href={`#device-${d.id}`} onClick={closeDialog}>
                    {d.name}
                  </a>
                </b>
                {d.group && <Tag>{d.group}</Tag>}
              </p>
              <small>
                Last connected {d.days ? `${plural(d.days, 'day')} ago` : 'less than a day ago'}, allowed{' '}
                {plural(d.limit, 'day')}
              </small>
            </div>
            <span className={`num ${left <= 0 ? 'bad' : 'muted'}`}>
              {left <= 0 ? 'Due now' : `in ${plural(left, 'day')}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <Dialog wide title="Devices that never come back">
      {!value ? (
        <Loading failed={failed} />
      ) : (
        <>
          <Stale failed={failed} />
          <p>
            Where a number of days is set, the server looks every hour and removes devices that were away for longer,
            without asking.
          </p>
          {!all.length ? (
            <Empty icon={MonitorCheck} title="Nothing is waiting to be removed">
              <p>In the groups with such a rule every device is connected.</p>
            </Empty>
          ) : (
            <>
              {due.length > 0 && (
                <>
                  {rows(due)}
                  {due.length > 100 && <p className="muted">And {due.length - 100} more.</p>}
                  <div>
                    <Button kind="danger" onClick={remove}>
                      Remove {due.length === 1 ? 'it' : 'them'} now
                    </Button>
                  </div>
                </>
              )}
              {later.length > 0 && (
                <>
                  {due.length > 0 && <h3>Later, if they do not connect</h3>}
                  {rows(later)}
                  {later.length > 100 && <p className="muted">And {later.length - 100} more.</p>}
                </>
              )}
            </>
          )}
          <p className="muted">
            {value.more && 'Only the devices on the current page of the device list are looked at here. '}The days are
            set in the settings of a device group, or for all of them with "autoRemoveInactiveDevices" in config.json.
          </p>
          <div className="row">
            <Button onClick={again}>Refresh</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
