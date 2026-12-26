import { useState } from 'react';
import { ArrowDown, ArrowUp, Keyboard, Pencil, Plus, Trash2 } from 'lucide-react';
import { LIVE } from '../../mode.ts';
import { raw, site, useRaw } from '../../live/core.ts';
import { openDialog, toast } from '../../store.ts';
import { Button, confirmFirst, Dialog, Empty, Field, IconButton, Panel } from '../../ui/kit.tsx';
import { serverTexts } from './sample.ts';
import { LONG, NAME, ROOM, room, saveTexts, texts, useTexts, type Text } from './texts.ts';

/** Texts that everybody on this server has. Only its configuration file can change them. */
const fromServer = (): Text[] =>
  ((LIVE ? (raw.server.preConfiguredRemoteInput ?? []) : serverTexts) as { name?: unknown; value?: unknown }[]).map(
    x => ({ n: String(x.name ?? ''), v: String(x.value ?? '') }),
  );

function TextDialog({ old }: { old?: Text }) {
  const [n, setN] = useState(old?.n ?? ''),
    [v, setV] = useState(old?.v ?? ''),
    [stale, setStale] = useState(false);
  const save = async () => {
    const name = n.trim(),
      list = texts(),
      at = old ? list.findIndex(t => t.n === old.n) : -1;
    if (!name) throw new Error('Give it a name first');
    if (!v) throw new Error('There is no text yet');
    if (list.some((t, i) => i !== at && t.n === name)) throw new Error('There is already a text with this name');
    if (old && !stale && list[at]?.v !== old.v) {
      setStale(true);
      return false;
    }
    const fresh = { n: name, v };
    await saveTexts(at < 0 ? [...list, fresh] : list.map((t, i) => (i === at ? fresh : t)));
    toast(`${name} saved`, 'ok');
  };
  return (
    <Dialog
      title={old ? 'Edit text' : 'New text'}
      ok={stale ? 'Save anyway' : 'Save'}
      danger={stale}
      onOk={save}
      unsaved={n !== (old?.n ?? '') || v !== (old?.v ?? '')}
      note={`${v.length} of ${LONG} characters`}
    >
      <Field label="Name">
        <input value={n} maxLength={NAME} onChange={e => setN(e.target.value)} />
      </Field>
      <Field label="Text" hint="Typed on the device exactly like this, also the line breaks">
        <textarea rows={5} value={v} maxLength={LONG} onChange={e => setV(e.target.value)} />
      </Field>
      {stale && (
        <p className="failed" role="alert">
          This text was changed or deleted in another window since you opened it. Saving puts yours in its place.
        </p>
      )}
      <p className="muted">
        Do not keep passwords here. Texts are stored as they are and shown to whoever uses your screen.
      </p>
    </Dialog>
  );
}
export function Texts() {
  const list = useTexts(),
    own = useRaw(fromServer),
    locked = useRaw(() => site('lockSettings')),
    [busy, setBusy] = useState(false),
    full = room(list) / ROOM;
  const put = async (next: Text[], said?: string) => {
    setBusy(true);
    try {
      await saveTexts(next);
      if (said) toast(said, 'ok');
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };
  const move = (i: number, by: number) => {
      const l = [...list];
      [l[i], l[i + by]] = [l[i + by], l[i]];
      void put(l);
    },
    add = () => openDialog(<TextDialog />);
  return (
    <>
      <p className="muted">
        You find them in the desktop of a device, under Type. They stay with your account. Do not keep passwords here.
      </p>
      {locked && (
        <p className="muted" role="note">
          An administrator has locked the settings of your account, so you cannot change these.
        </p>
      )}
      {!list.length ? (
        <Panel>
          <Empty icon={Keyboard} title="No texts yet">
            <p>Keep what you type again and again on other desktops, such as an address or a standard answer.</p>
            {!locked && (
              <Button kind="primary" icon={Plus} onClick={add}>
                New text
              </Button>
            )}
          </Empty>
        </Panel>
      ) : (
        <Panel
          flush
          title="Your texts"
          action={
            !locked && (
              <Button icon={Plus} disabled={busy} onClick={add}>
                New text
              </Button>
            )
          }
        >
          <ol className="scripts-texts">
            {list.map((t, i) => (
              <li key={t.n}>
                <div>
                  <b>{t.n}</b>
                  <small>{t.v}</small>
                </div>
                {!locked && (
                  <span>
                    <IconButton
                      icon={ArrowUp}
                      label={`Move ${t.n} up`}
                      disabled={busy || !i}
                      onClick={() => move(i, -1)}
                    />
                    <IconButton
                      icon={ArrowDown}
                      label={`Move ${t.n} down`}
                      disabled={busy || i === list.length - 1}
                      onClick={() => move(i, 1)}
                    />
                    <IconButton
                      icon={Pencil}
                      label={`Edit ${t.n}`}
                      disabled={busy}
                      onClick={() => openDialog(<TextDialog old={t} />)}
                    />
                    <IconButton
                      icon={Trash2}
                      label={`Delete ${t.n}`}
                      disabled={busy}
                      onClick={() =>
                        confirmFirst(`Delete ${t.n}?`, 'Delete', 'This cannot be undone.', () =>
                          saveTexts(texts().filter(x => x.n !== t.n)).then(() => toast(`${t.n} deleted`, 'ok')),
                        )
                      }
                    />
                  </span>
                )}
              </li>
            ))}
          </ol>
        </Panel>
      )}
      {full > 0.7 && <p className="muted">{Math.round(full * 100)}% of the room for texts is used.</p>}
      {own.length > 0 && (
        <Panel flush title="From the server’s configuration">
          <ul className="scripts-texts">
            {own.map((t, i) => (
              <li key={i}>
                <div>
                  <b>{t.n}</b>
                  <small>{t.v}</small>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
