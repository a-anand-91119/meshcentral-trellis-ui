import type { Msg } from '../../live/api.ts';

/* config.json holds passwords next to everything else. The pages only need to know what is there, so this keeps the names,
   the yes and no, and the few numbers that are shown. Every other value becomes "true" and is dropped at once. */
export type Shape = boolean | number | null | number[] | { [name: string]: Shape };
const numbers = new Set([
  'autoremoveinactivedevices',
  'maxrecordings',
  'maxrecordingdays',
  'maxrecordingsizemegabytes',
  'protocols',
  'min',
  'upper',
  'lower',
  'numeric',
  'nonalpha',
  'reset',
  'time',
  'count',
  'coolofftime',
  'usersessionidletimeout',
  'relayport',
  'mpsport',
  'prometheus',
  'agents',
  'minutes',
  'maxsessiontime',
]);

function shape(value: unknown, name = ''): Shape {
  if (value === null || typeof value === 'boolean') return value;
  if (
    numbers.has(name) &&
    (typeof value === 'number' || (Array.isArray(value) && value.every(v => typeof v === 'number')))
  )
    return value as number | number[];
  // The accounts that may have login tokens: only that it is a list, and how long.
  if (name === 'logintokens' && Array.isArray(value)) return value.map(() => 1);
  if (Array.isArray(value)) return value.length > 0;
  // The server reads names without regard to capitals. Names that start with "_" mean nothing to it: that is how its examples switch things off.
  if (typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value as Msg)
        .filter(([k]) => !k.startsWith('_'))
        .map(([k, v]) => [k.toLowerCase(), shape(v, k.toLowerCase())]),
    );
  return value !== '' && value !== undefined;
}

/** What config.json says now. The server reads it when it starts, so a change since then does not count yet. */
export interface Setup {
  top: Record<string, Shape>;
  settings: Record<string, Shape>;
  domain: Record<string, Shape>;
}
const part = (v: Shape | undefined): Record<string, Shape> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v : {};
/** Undefined when the text is no JSON. `domain` is the one this account belongs to. */
export function readSetup(text: string, domain: string): Setup | undefined {
  let all: Shape;
  try {
    all = shape(JSON.parse(text));
  } catch {
    return undefined;
  }
  const top = part(all),
    own = { ...part(part(top.domains)[domain.toLowerCase()]) };
  for (const [name, value] of Object.entries(part(top.domaindefaults))) own[name] ??= value;
  return { top, settings: part(top.settings), domain: own };
}
/** `at(setup.domain, 'passwordrequirements', 'min')` */
export function at(from: Record<string, Shape>, ...path: string[]): Shape | undefined {
  let v: Shape | undefined = from;
  for (const name of path) v = part(v)[name];
  return v;
}
