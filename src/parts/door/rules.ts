/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { plural } from '../../format.ts';
import type { Rules } from './api.ts';

const count = (text: string, what: RegExp) => [...text].filter(c => what.test(c)).length;
/** Every rule the server set, and whether this password follows it. The server checks again. */
export function checks(password: string, r: Rules): { text: string; ok: boolean }[] {
  const n = password.length,
    of = (min: number | undefined, what: RegExp, one: string, many?: string) =>
      min ? [{ text: `At least ${plural(min, one, many)}`, ok: count(password, what) >= min }] : [];
  return [
    ...(r.min ? [{ text: `At least ${plural(r.min, 'character')}`, ok: n >= r.min }] : []),
    ...(r.max ? [{ text: `At most ${plural(r.max, 'character')}`, ok: n > 0 && n <= r.max }] : []),
    ...of(r.upper, /[A-Z]/, 'capital letter'),
    ...of(r.lower, /[a-z]/, 'small letter'),
    ...of(r.numeric, /\d/, 'digit'),
    ...of(r.nonalpha, /\W/, 'symbol'),
  ];
}
/** 0 to 100 and up. 60 is good, 80 is strong. */
export function strength(password: string): number {
  if (!password) return 0;
  const seen: Record<string, number> = Object.create(null);
  let r = 0;
  for (const c of password) {
    seen[c] = (seen[c] ?? 0) + 1;
    r += 5 / seen[c];
  }
  return Math.floor(r + ([/\d/, /[a-z]/, /[A-Z]/, /\W/].filter(x => x.test(password)).length - 1) * 10);
}
/** Why this password cannot be sent yet, or nothing. */
export function problem(password: string, again: string, hint: string, rules: Rules, old?: string): string | undefined {
  if (checks(password, rules).some(c => !c.ok)) return 'The new password does not follow the rules yet.';
  if (password !== again) return 'The two passwords are not the same.';
  if (hint && hint === password) return 'The hint may not be the password itself.';
  if (old !== undefined && old === password) return 'Choose a password that differs from the current one.';
}
export function readRules(text: string | undefined): Rules {
  if (!text) return {};
  try {
    const r = JSON.parse(text.startsWith('%') ? decodeURIComponent(text) : text);
    return r && typeof r === 'object' ? r : {};
  } catch {
    return {};
  }
}
