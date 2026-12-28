import { FULL, POWERS, BARS, type Account, type PeopleData } from '../people/api.ts';
import { listWords, restrictionWords } from '../people/words.ts';
import { rightsWords } from '../../ui/rights.tsx';
import { placesOf, type Gap, type Role } from './api.ts';

export const small = (words: string) => words.toLowerCase().replaceAll('intel amt', 'Intel AMT');
/** The number for an account's permissions on the server, in words. */
const siteWords = (n = 0) =>
  n >>> 0 === FULL
    ? 'full administrator'
    : [...POWERS, ...BARS]
        .filter(([b]) => n & b)
        .map(x => x[1].toLowerCase())
        .join(', ') || 'nothing beyond their own account';
/** What is there now and what the group says, for one difference. */
export function gapWords(g: Gap, u?: Account): [what: string, now: string, then: string] {
  if (g.kind === 'site') return ['On the server', siteWords(u?.siteadmin), siteWords(g.want)];
  if (g.kind === 'cap') {
    const words = (n?: number) => small(restrictionWords(n).join(', ')) || 'none';
    return ['Limits on every device', words(u?.removeRights), words(g.want)];
  }
  if (g.kind === 'other') return ['Another group', g.role.name, 'none'];
  return [g.place.name, g.kind === 'missing' ? 'no access' : small(rightsWords(g.was)), small(rightsWords(g.want))];
}
/** Where a group counts, in a few words. */
export function whereWords(d: PeopleData, r: Role): string {
  if (r.every) return 'All device groups';
  const n = placesOf(d, r.g).map(p => p.name);
  return n.length ? `${listWords(n)}, and what each person is given` : 'What each person is given';
}
