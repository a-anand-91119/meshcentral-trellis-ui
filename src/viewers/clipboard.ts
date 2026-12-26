/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { useEffect } from 'react';
import { listen, send } from '../live/api.ts';
import { nodeId } from '../live/map.ts';
import { toast } from '../store.ts';

/* Only Chromium lets a page read the clipboard without asking each time, so the other browsers only receive. */
const readable = /Chrom/.test(navigator.userAgent);

/** Keeps both clipboards the same while the remote screen has the focus. */
export function useClipboardSync(device: string, on: { out: boolean; in: boolean } | null, focused: () => boolean) {
  const out = !!on?.out,
    back = !!on?.in;
  useEffect(() => {
    if (!out && !back) return;
    let here: string | undefined,
      there: string | undefined,
      beats = 0,
      asked = 0,
      blocked = false,
      over = false;
    const nodeid = nodeId(device),
      local = navigator.clipboard;
    const block = () => {
      if (!blocked) toast('The browser blocks the clipboard, so it is not kept in step', 'bad');
      blocked = true;
    };
    if (!local) {
      block();
      return;
    }
    // What is on either side already stays there. Only what is copied from now on goes over.
    if (readable)
      void local.readText().then(
        t => {
          here ??= t;
        },
        () => {
          here ??= '';
        },
      );
    else here = '';
    const stop = listen(m => {
      if (m.action !== 'msg' || m.type !== 'getclip' || m.nodeid !== nodeid || m.tag !== 3 || over || !back) return;
      // Only the answer to a question asked from here a moment ago counts, and only once. Anybody could send one.
      const due = asked && Date.now() - asked < 10000;
      asked = 0;
      if (!due || !document.hasFocus() || !focused()) return;
      const t = String(m.data ?? ''),
        old = there === undefined && beats < 2;
      if (!t || t === there) return;
      there = t;
      if (old || t === here) return;
      here = t;
      local.writeText(t).catch(block);
    });
    const beat = setInterval(async () => {
      if (blocked || here === undefined || document.hidden || !focused()) return;
      try {
        if (out && readable) {
          const t = await local.readText().catch(() => {
            block();
            return here!;
          });
          if (over) return;
          if (t && t !== here) {
            here = there = t;
            send({ action: 'msg', type: 'setclip', nodeid, data: t });
            return;
          }
        }
        if (back) {
          beats++;
          asked = Date.now();
          send({ action: 'msg', type: 'getclip', nodeid, tag: 3 });
        }
      } catch {
        /* the server is away for a moment */
      }
    }, 1000);
    return () => {
      over = true;
      stop();
      clearInterval(beat);
    };
  }, [device, out, back]);
}
