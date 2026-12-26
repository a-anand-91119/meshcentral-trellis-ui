import type { Msg } from '../../live/api.ts';

/* Who may use what a plugin offers. The server looks at the rules of the device first, then of its group, then at the general ones,
   and uses the default when none of them says anything. Within one level "deny" wins. Compared with the server's own function by a test. */
export type Side = 'allowed' | 'denied';
export type Kind = 'users' | 'userGroups' | 'meshes' | 'nodes';
type Entry = Partial<Record<Side, Partial<Record<Kind, string[]>>>>;
type Rule = Entry & { meshOverrides?: Record<string, Entry>; nodeOverrides?: Record<string, Entry> };
export interface Permissions {
  definitions?: Record<string, { title?: string; desc?: string }>;
  defaults?: Record<string, string>;
  permissions?: Record<string, Rule>;
}

/** Where a rule applies: everywhere, or on one device group or device only. */
export type Scope = { level: 'all' } | { level: 'meshOverrides' | 'nodeOverrides'; id: string; mesh?: string };
/** `groups` and `sees` are undefined when this page may not read that account, for example one of another domain. */
export interface Person {
  id: string;
  /** A full administrator may do everything, whatever the rules say. */ full?: boolean;
  groups?: string[];
  /** Whether this person can see a device group. */ sees?: (mesh: string) => boolean | undefined;
}

const at = (p: Permissions, key: string, scope: Scope): Entry | undefined =>
  scope.level === 'all' ? p.permissions?.[key] : p.permissions?.[key]?.[scope.level]?.[scope.id];
export function own(p: Permissions, key: string, scope: Scope, kind: Kind, id: string): Side | undefined {
  const e = at(p, key, scope);
  return e?.denied?.[kind]?.includes(id) ? 'denied' : e?.allowed?.[kind]?.includes(id) ? 'allowed' : undefined;
}
/** Returns a copy with one rule changed. Everything else stays as the server sent it. */
export function change(p: Permissions, key: string, scope: Scope, kind: Kind, id: string, side?: Side): Permissions {
  const next = structuredClone(p),
    rule: Rule = ((next.permissions ??= {})[key] ??= {});
  const entry: Entry = scope.level === 'all' ? rule : ((rule[scope.level] ??= {})[scope.id] ??= {});
  for (const s of ['allowed', 'denied'] as const) {
    const lists = (entry[s] ??= {}),
      rest = (lists[kind] ?? []).filter(x => x !== id);
    lists[kind] = s === side ? [...rest, id] : rest;
  }
  return next;
}
export const setDefault = (p: Permissions, key: string, value: string): Permissions => ({
  ...p,
  defaults: { ...p.defaults, [key]: value },
});

type Found = Side | 'unknown' | undefined;
function level(e: Entry | undefined, who: Person): Found {
  const user = (s: Side) => !!e?.[s]?.users?.includes(who.id),
    group = (s: Side) =>
      e?.[s]?.userGroups?.length ? (who.groups?.some(g => e[s]!.userGroups!.includes(g)) ?? 'unknown') : false;
  const denied = group('denied'),
    allowed = group('allowed');
  if (user('denied') || denied === true) return 'denied';
  if (denied === 'unknown') return 'unknown';
  return user('allowed') || allowed === true ? 'allowed' : allowed === 'unknown' ? 'unknown' : undefined;
}
/** What this person may do in the end, the way the server decides it. "unknown" when that hangs on something this page cannot read. */
export function effective(p: Permissions, key: string, scope: Scope, who: Person): Side | 'unknown' {
  if (who.full) return 'allowed';
  const rule = p.permissions?.[key],
    mesh = scope.level === 'nodeOverrides' ? scope.mesh : scope.level === 'meshOverrides' ? scope.id : undefined;
  const own = scope.level === 'nodeOverrides' ? level(rule?.nodeOverrides?.[scope.id], who) : undefined;
  if (own) return own;
  const ofMesh = mesh ? level(rule?.meshOverrides?.[mesh], who) : undefined;
  // The server skips the rules of a device group for somebody who cannot see that group.
  const sees = ofMesh && who.sees?.(mesh!),
    general = level(rule, who) ?? (p.defaults?.[key] === 'denied' ? 'denied' : 'allowed');
  return !ofMesh || sees === false ? general : sees ? ofMesh : ofMesh === general ? general : 'unknown';
}

const filled = (e?: Entry) =>
  (['allowed', 'denied'] as const).some(s => Object.values(e?.[s] ?? {}).some(l => l?.length));
/** Ids of the device groups or devices that have rules of their own. */
export const withRules = (p: Permissions, where: 'meshOverrides' | 'nodeOverrides'): string[] => [
  ...new Set(
    Object.values(p.permissions ?? {}).flatMap(r =>
      Object.entries(r[where] ?? {})
        .filter(([, e]) => filled(e))
        .map(([id]) => id),
    ),
  ),
];

export type Named = { _id: string; name: string; email?: string; meshid?: string; meshname?: string };
export const asNamed = (list: unknown): Named[] =>
  (Array.isArray(list) ? ((list as Msg[]).filter(x => typeof x?._id === 'string') as Named[]) : []).sort((a, b) =>
    String(a.name).localeCompare(String(b.name)),
  );
