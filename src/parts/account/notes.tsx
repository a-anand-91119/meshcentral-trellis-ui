import { useEffect, useState } from 'react';
import { toast } from '../../store.ts';
import { Dialog, Field } from '../../ui/kit.tsx';
import { device } from '../device/index.ts';
import { account } from './index.ts';

/** Notes that nobody else can read. */
export function MyNotes() {
  const [was, setWas] = useState<string>(),
    [text, setText] = useState(''),
    [bad, setBad] = useState(''),
    [html, setHtml] = useState(''),
    rich = device.place().markdown,
    changed = text !== was;
  useEffect(() => {
    let on = true;
    account.notes().then(
      t => {
        if (on) {
          setWas(t);
          setText(t);
        }
      },
      (e: Error) => {
        if (on) setBad(e.message);
      },
    );
    return () => {
      on = false;
    };
  }, []);
  useEffect(() => {
    let on = true;
    if (rich && was)
      device.formatted(was).then(
        h => {
          if (on) setHtml(h);
        },
        () => undefined,
      );
    return () => {
      on = false;
    };
  }, [rich, was]);
  return (
    <Dialog
      wide
      unsaved={was !== undefined && changed}
      title="My notes"
      ok={was === undefined ? undefined : 'Save'}
      onOk={async () => {
        if (changed) {
          await account.saveNotes(text, was!);
          toast('Notes saved', 'ok');
        }
      }}
    >
      {bad ? (
        <p className="failed" role="alert">
          {bad}
        </p>
      ) : was === undefined ? (
        <span className="spinner" />
      ) : (
        <>
          {html && !changed && <div className="device-note" dangerouslySetInnerHTML={{ __html: html }} />}
          <Field label="Notes" hint={`Only you can read them.${rich ? ' Markdown works here.' : ''}`}>
            <textarea autoFocus rows={12} value={text} onChange={e => setText(e.target.value)} />
          </Field>
        </>
      )}
    </Dialog>
  );
}
