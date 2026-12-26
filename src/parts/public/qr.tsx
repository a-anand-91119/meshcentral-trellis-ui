import { useEffect, useRef, useState } from 'react';
import { base } from '../../live/api.ts';
import { LIVE } from '../../mode.ts';

type Maker = new (
  el: HTMLElement,
  o: { text: string; width: number; height: number; colorDark: string; colorLight: string; correctLevel: number },
) => unknown;
let loading: Promise<Maker> | undefined;
/** The server's own copy of the library its pages use. */
const maker = () =>
  (loading ??= new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = base + 'scripts/qrcode.min.js';
    s.onerror = () => {
      loading = undefined;
      fail(new Error('The code could not be drawn'));
    };
    s.onload = () => done((window as unknown as { QRCode: Maker }).QRCode);
    document.head.append(s);
  }));

/** QR code on white, so phones read it in the dark theme too. The sample has no server to draw one, so it shows a plain pattern. */
export function Qr({ text, size = 200, label }: { text: string; size?: number; label: string }) {
  const box = useRef<HTMLDivElement>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!LIVE) return;
    let on = true;
    setFailed(false);
    maker()
      .then(Q => {
        if (!on || !box.current) return;
        box.current.replaceChildren();
        new Q(box.current, {
          text,
          width: size * 2,
          height: size * 2,
          colorDark: '#000000',
          colorLight: '#ffffff',
          correctLevel: 0,
        });
        box.current.removeAttribute('title');
        box.current.querySelectorAll('img').forEach(i => {
          i.alt = '';
        });
      })
      .catch(() => on && setFailed(true));
    return () => {
      on = false;
    };
  }, [text, size]);
  if (failed) return null;
  return (
    <div className="qr" role="img" aria-label={label} style={{ width: size + 24, height: size + 24 }}>
      <div ref={box}>{!LIVE && <Pattern />}</div>
    </div>
  );
}
function Pattern() {
  const n = 29,
    eye = (x: number, y: number) =>
      [
        [0, 0],
        [n - 7, 0],
        [0, n - 7],
      ].some(([a, b]) => {
        const i = x - a,
          j = y - b;
        return i >= 0 && j >= 0 && i < 7 && j < 7;
      });
  const cells = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (!eye(x, y) && (x * 7 + y * 13 + x * y * 3) % 5 < 2) cells.push(`M${x} ${y}h1v1h-1z`);
  return (
    <svg viewBox={`0 0 ${n} ${n}`}>
      <path d={cells.join('')} />
      {[
        [0, 0],
        [n - 7, 0],
        [0, n - 7],
      ].map(([x, y]) => (
        <path
          key={x + '.' + y}
          fillRule="evenodd"
          d={`M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}h5v5h-5zM${x + 2} ${y + 2}h3v3h-3z`}
        />
      ))}
    </svg>
  );
}
