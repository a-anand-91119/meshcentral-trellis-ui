import { useEffect, useState } from 'react';
import { inPlace } from '../../mode.ts';
import { contrast } from './brand.ts';

/** On which ground a picture can be seen. Title pictures made for the stock page's dark blue bar are often white. */
export type Tone = 'any' | 'dark' | 'light';
const known = new Map<string, Promise<Tone>>();
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');

async function look(src: string): Promise<Tone> {
  const img = new Image();
  img.src = inPlace(src);
  await img.decode();
  const w = 96,
    h = Math.max(8, Math.min(96, Math.round((w * (img.naturalHeight || 24)) / (img.naturalWidth || 96)))),
    c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const pen = c.getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(img, 0, 0, w, h);
  const { data } = pen.getImageData(0, 0, w, h);
  let ink = 0,
    onWhite = 0,
    onDark = 0,
    solid = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    solid++;
    const p = hex(data[i], data[i + 1], data[i + 2]);
    ink++;
    if (contrast(p, '#ffffff') < 2) onWhite++;
    if (contrast(p, '#17191b') < 3) onDark++;
  }
  // A picture that fills its own rectangle brings its own ground.
  if (!ink || solid > (data.length / 4) * 0.97) return 'any';
  return Math.max(onWhite, onDark) < ink * 0.15 ? 'any' : onWhite > onDark ? 'dark' : 'light';
}
/** undefined until the picture was looked at. */
export function useTone(src?: string): Tone | undefined {
  const [tone, setTone] = useState<Tone>();
  useEffect(() => {
    let on = true;
    setTone(undefined);
    if (!src) return;
    let p = known.get(src);
    if (!p) known.set(src, (p = look(src).catch((): Tone => 'light')));
    void p.then(t => {
      if (on) setTone(t);
    });
    return () => {
      on = false;
    };
  }, [src]);
  return tone;
}
