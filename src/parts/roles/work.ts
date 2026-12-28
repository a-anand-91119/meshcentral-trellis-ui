import { Offline } from '../../live/api.ts';
import { plural } from '../../format.ts';
import { askWhile } from '../../ui/leave.ts';
import { people } from '../people/index.ts';
import {
  nameOf,
  still,
  type Account,
  type AccountPatch,
  type PeopleData,
  type Place,
  type UserGroup,
} from '../people/api.ts';
import { shelf, type Failure, type Work } from '../people/jobs.ts';
import {
  descWith,
  domainPlaces,
  gapsOf,
  groupGaps,
  placesOf,
  peopleIn,
  rightsOf,
  roleOfGroup,
  rolesFor,
  samePermissions,
  siteWithout,
  type Allowed,
  type Role,
} from './api.ts';

/*
 * What has to happen on the server for a group with permissions. Everything is made of the same steps the pages for accounts and user groups use, so the
 * server checks and confirms each of them. When something stops half way, the rest shows up as a difference and can be done again.
 */
const fail = (text: string): never => {
  throw new Error(text);
};
const account = (u: Account) =>
  still(
    u,
    people.data().users.find(x => x._id === u._id),
  );
const groupNow = (g: UserGroup) =>
  people.data().groups.find(x => x._id === g._id) ?? fail('This user group no longer exists.');
const roleNow = (r: Role) => roleOfGroup(groupNow(r.g)) ?? fail(`${r.name} has no permissions of its own any more.`);

/** Makes the rights of a person those of the role. The limits of the account come first: whatever fails after that, nobody can do more than the role allows. */
async function settle(u: Account, r: Role): Promise<void> {
  const d = people.data(),
    gaps = gapsOf(d, account(u), r),
    patch: AccountPatch = {};
  for (const g of gaps) {
    if (g.kind === 'site') patch.siteadmin = g.want;
    if (g.kind === 'cap') patch.removeRights = g.want;
  }
  if (Object.keys(patch).length) {
    if (u._id === d.me._id) fail('Nobody can change their own rights. Ask another administrator.');
    await people.edit(account(u), patch);
  }
  for (const g of gaps) if (g.kind === 'rights') await people.give('group', g.place._id, account(u), g.want, g.was);
}
/** Puts somebody into this group, and takes them out of any other one with permissions. */
export async function assign(u: Account, to: Role): Promise<void> {
  const r = roleNow(to);
  await settle(u, r);
  if (!rolesFor(people.data(), u).some(x => x.g._id === r.g._id))
    if (!(await people.addMembers(r.g, [account(u)])).added) fail('The server did not add this account to the group.');
  for (const x of rolesFor(people.data(), u))
    if (x.g._id !== r.g._id) await people.removeMember(groupNow(x.g), account(u));
}
/** Somebody without a group has no power over the server any more. Limits, and device groups they were given, stay. */
export async function unassign(u: Account, from: Role): Promise<void> {
  const now = account(u),
    site = siteWithout(now.siteadmin);
  if (site !== (now.siteadmin ?? 0)) {
    if (u._id === people.data().me._id) fail('Nobody can change their own rights. Ask another administrator.');
    await people.edit(now, { siteadmin: site });
  }
  await people.removeMember(groupNow(from.g), account(u));
}
export const givePlace = (u: Account, r: Role, place: Place) =>
  people.give('group', place._id, account(u), rightsOf(roleNow(r)));
export const takePlace = (u: Account, place: Place) => people.take('group', place._id, account(u));

/** Work on many people goes on while the page shows something else. */
export const roleWork = shelf<Work>({ progress: '', failures: [] });
/** One step after the other. What went wrong is collected, and only a lost connection ends it early. */
async function each(
  doing: string,
  steps: { id: string; name: string; run: () => Promise<unknown> }[],
): Promise<number> {
  if (roleWork.get().progress) fail('Another change of groups is still being saved.');
  const failures: Failure[] = [];
  for (const [i, s] of steps.entries()) {
    roleWork.set({ progress: steps.length > 1 ? `${doing}, ${i + 1} of ${steps.length}` : doing, failures });
    try {
      await s.run();
    } catch (e) {
      failures.push({ id: s.id, name: s.name, why: (e as Error).message });
      if (e instanceof Offline) {
        failures.push(...steps.slice(i + 1).map(x => ({ id: x.id, name: x.name, why: 'Not tried.' })));
        break;
      }
    }
  }
  roleWork.set({ progress: '', failures });
  return failures.length;
}
const onGroups = (r: Role) =>
  groupGaps(people.data(), r).flatMap(g =>
    g.kind === 'rights' || g.kind === 'missing'
      ? [
          {
            id: g.place._id,
            name: `${r.name} on ${g.place.name}`,
            run: () =>
              people.give('group', g.place._id, groupNow(r.g), g.want, g.kind === 'rights' ? g.was : undefined),
          },
        ]
      : [],
  );
const onPeople = (r: Role) => {
  const d = people.data();
  return peopleIn(d, r)
    .filter(u => gapsOf(d, u, r).length)
    .map(u => ({ id: u._id, name: nameOf(u), run: () => assign(u, r) }));
};
/** Everything on the server that is not as these groups say. Resolves to how much of it failed. */
export const repair = (roles: Role[]) => {
  const now = roles.map(roleNow);
  return each('Setting rights', [...now.flatMap(onPeople), ...now.flatMap(onGroups)]);
};

/** `seen` is the user group the change started from, so what somebody else saved meanwhile is not lost. */
export async function save(seen: UserGroup, next: { name?: string; text: string; allowed: Allowed }): Promise<number> {
  const name = next.name?.trim(),
    desc = descWith(next.text, next.allowed);
  if (desc.length > 1024) fail('The description is too long for the server.');
  await people.editGroup(seen, { ...(name && name !== seen.name ? { name } : {}), desc });
  return repair([roleOfGroup(groupNow(seen)) ?? fail('The server did not save these permissions.')]);
}
export async function create(name: string, text: string, allowed: Allowed): Promise<Role> {
  const before = new Set(people.data().groups.map(g => g._id)),
    desc = descWith(text, allowed);
  await people.createGroup({ name: name.trim(), desc });
  const made = people.data().groups.find(g => !before.has(g._id) && g.name === name.trim() && g.desc === desc),
    r = made && roleOfGroup(made);
  if (!r) return fail('The group was made, but does not show up here yet. Load the page again.');
  if (r.every) await repair([r]);
  return r;
}
/** The device groups everybody in the group has. */
export async function setPlaces(r: Role, every: boolean, ids: string[]): Promise<number> {
  if (every !== r.every) await people.editGroup(r.g, { desc: descWith(r.text, { ...r, every }) });
  const d = people.data(),
    now = roleNow(r),
    has = placesOf(d, now.g),
    want = every ? domainPlaces(d, now).map(p => p._id) : ids;
  return each('Setting device groups', [
    ...has
      .filter(p => !want.includes(p._id))
      .map(p => ({ id: p._id, name: p.name, run: () => people.take('group', p._id, groupNow(r.g)) })),
    ...d.meshes
      .filter(p => want.includes(p._id) && !has.includes(p))
      .map(p => ({
        id: p._id,
        name: p.name,
        run: () => people.give('group', p._id, groupNow(r.g), rightsOf(now)),
      })),
  ]);
}
/** The same permissions and device groups, with nobody in it. */
export async function copyOf(r: Role, name: string): Promise<Role> {
  const made = await create(name, r.text, r);
  if (!r.every)
    await setPlaces(
      made,
      false,
      placesOf(people.data(), r.g).map(p => p._id),
    );
  return made;
}
/** Nobody keeps power over the server from a group that is gone. */
export async function remove(r: Role): Promise<void> {
  const d = people.data(),
    list = peopleIn(d, r).filter(u => u._id !== d.me._id);
  const bad = await each(
    `Deleting ${r.name}`,
    list.map(u => ({ id: u._id, name: nameOf(u), run: () => unassign(u, roleNow(r)) })),
  );
  if (bad) fail(`The group is still there, because ${plural(bad, 'person', 'people')} could not be taken out of it.`);
  await people.removeGroup(groupNow(r.g));
  forget(r);
}
/** Leaves everybody's rights as they are. */
export const toPlainGroup = (r: Role) => people.editGroup(r.g, { desc: r.text }).then(() => forget(r));

/** Switches that were changed and not saved yet, by user group. They survive a look at another page. */
export interface Draft {
  seen: UserGroup;
  allowed: Allowed;
}
export const drafts = shelf<Record<string, Draft>>({});
/** Device groups that were ticked or unticked and not saved yet. Only what was touched, so the rest stays as it is on the server. */
export interface PlaceDraft {
  every?: boolean;
  on: Record<string, boolean>;
}
export const placeDrafts = shelf<Record<string, PlaceDraft>>({});
const drop = <T>(all: ReturnType<typeof shelf<Record<string, T>>>, id: string) => {
  const { [id]: _, ...rest } = all.get();
  all.set(rest);
};
export const dropDraft = (r: Role) => drop(drafts, r.g._id);
export const dropPlaces = (r: Role) => drop(placeDrafts, r.g._id);
function forget(r: Role) {
  dropDraft(r);
  dropPlaces(r);
}
askWhile(
  () => Object.keys(drafts.get()).length + Object.keys(placeDrafts.get()).length > 0 || !!roleWork.get().progress,
);
export function setDraft(r: Role, allowed: Allowed) {
  const { [r.g._id]: old, ...rest } = drafts.get();
  drafts.set(samePermissions(allowed, r) ? rest : { ...rest, [r.g._id]: { seen: old?.seen ?? r.g, allowed } });
}
/** What device groups a group has once this is saved. */
export function placesWith(d: PeopleData, r: Role, draft: PlaceDraft = { on: {} }) {
  const list = domainPlaces(d, r),
    every = draft.every ?? r.every,
    has = (p: Place) => !!p.links?.[r.g._id],
    on = (p: Place) => every || (draft.on[p._id] ?? has(p));
  return {
    list,
    every,
    on,
    changes: every !== r.every ? 1 : every ? 0 : list.filter(p => on(p) !== has(p)).length,
  };
}
export function setPlaceDraft(d: PeopleData, r: Role, next: PlaceDraft) {
  if (placesWith(d, r, next).changes) placeDrafts.set({ ...placeDrafts.get(), [r.g._id]: next });
  else dropPlaces(r);
}
