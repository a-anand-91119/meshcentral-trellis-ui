import type { Seat } from '../parts/device/api.ts';

/* Whose screen a Windows device shows. The way a session was opened ends with it, as in "Agent, session 2". */

/** The agent can only show a session that has a screen right now. */
export const hasScreen = (s: Pick<Seat, 'state' | 'station'>) =>
  s.state === 'Active' || s.state === 'Connected' || s.station === 'Console';
export const whereIs = (s: Seat) =>
  !hasScreen(s)
    ? 'not connected'
    : s.station === 'Console'
      ? 'at the device'
      : /^RDP/i.test(s.station)
        ? 'through Remote Desktop'
        : s.station || s.state;
/** The quick list leaves out those who went away without signing out. They come from the slow one. */
export const withAway = (screens: Seat[], people: Seat[] = []) => [
  ...screens,
  ...people.filter(p => !hasScreen(p) && !screens.some(s => s.id === p.id)),
];
/** Without the screen. */
export const plain = (method: string) => method.replace(/, (session \d+|joined)$/, '');
/** The device's own screen gets no number: without one the agent follows whoever signs in there, with one it can stay behind. */
export const onScreen = (method: string, s?: Seat) =>
  plain(method) + (!s || s.station === 'Console' ? '' : `, session ${s.id}`);
/** Undefined for somebody who joined others: the agent does not say whose screen those have open. */
export function screenOf(method: string, screens: Seat[]) {
  if (method.endsWith(', joined')) return;
  const id = /, session (\d+)$/.exec(method)?.[1];
  return screens.find(s => (id ? s.id === Number(id) : s.station === 'Console'));
}
