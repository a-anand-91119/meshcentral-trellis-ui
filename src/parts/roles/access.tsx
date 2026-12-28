import { Plus, X } from 'lucide-react';
import { confirmFirst, IconButton, Menu, Panel, Tag } from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import {
  groupRoute,
  managesGroups,
  managesPeople,
  nameOf,
  shortId,
  userRoute,
  type PeopleData,
} from '../people/api.ts';
import { Face, usePeople } from '../people/bits.tsx';
import { gapsOf, groupGaps, madeIt, mayManage, mayWords, peopleIn, rolesFor, rolesIn } from './api.ts';
import { NOTHING } from './dialogs.tsx';
import { givePlace, takePlace } from './work.ts';

const placeOf = (d: PeopleData, id: string) => d.meshes.find(m => shortId(m._id) === id);
/** Whether groups with permissions are in use, and the lines of a device group they explain completely. Everything else is still shown one by one. */
export function byRole(d: PeopleData, id: string): { use: boolean; covers: (who: string) => boolean } {
  const place = placeOf(d, id),
    roles = managesPeople(d) && managesGroups(d) ? rolesIn(d) : [];
  return {
    use: !!place && roles.length > 0,
    covers: who => {
      const r = roles.find(x => x.g._id === who);
      if (r) return !groupGaps(d, r).some(g => 'place' in g && g.place === place);
      const u = d.users.find(x => x._id === who),
        [mine] = u ? rolesFor(d, u) : [];
      // What is different on another device group does not matter here.
      return !!u && !!mine && !gapsOf(d, u, mine).some(g => !('place' in g) || g.place === place);
    },
  };
}
/** Who can use the devices of a device group because of the group they are in. */
export function AccessByRole({ id }: { id: string }) {
  const d = usePeople(),
    place = placeOf(d, id),
    roles = rolesIn(d);
  if (!place) return null;
  const may = mayManage(d),
    list = roles.map(r => {
      const all = !!place.links?.[r.g._id];
      return { r, all, here: peopleIn(d, r).filter(u => all || place.links?.[u._id] || r.all) };
    }),
    used = list.filter(x => x.all || x.here.length),
    away = roles
      .filter(r => !r.every && !place.links?.[r.g._id])
      .flatMap(r => peopleIn(d, r).flatMap(u => (place.links?.[u._id] || u._id === d.me._id ? [] : [{ u, r }])));
  return (
    <Panel
      title="Through their group"
      flush
      action={
        may && away.length > 0 && away.length <= 20 ? (
          <Menu
            label="Give somebody access"
            align="right"
            width={240}
            items={away.map(({ u, r }) => ({
              label: nameOf(u),
              hint: r.name,
              run: () => void report(givePlace(u, r, place), `${nameOf(u)} has ${place.name} now`),
            }))}
          >
            <Plus size={15} aria-hidden />
            Give access
          </Menu>
        ) : undefined
      }
    >
      {used.map(({ r, all, here }) => (
        <div key={r.g._id} className="roles-block">
          <div>
            <h3>
              {r.name}
              {(all || r.all) && <Tag>Everybody</Tag>}
            </h3>
            <p className="muted">{mayWords(r) || NOTHING}</p>
            <a className="textlink" href={`#usergroup-${groupRoute(r.g._id)}`}>
              {may ? 'Change permissions' : 'Open this group'}
            </a>
          </div>
          <ul>
            {here.map(u => (
              <li key={u._id}>
                <Face u={u} />
                <span>
                  <a href={`#user-${userRoute(d, u._id)}`}>{nameOf(u)}</a>
                  {madeIt(place, u) && <small className="muted">Made this device group</small>}
                </span>
                {may && !all && !r.all && place.links?.[u._id] && (
                  <IconButton
                    icon={X}
                    label={`Take access from ${nameOf(u)}`}
                    onClick={() =>
                      confirmFirst(
                        `Take ${place.name} from ${nameOf(u)}?`,
                        'Take away',
                        'They can use its devices no longer.',
                        () => takePlace(u, place),
                      )
                    }
                  />
                )}
              </li>
            ))}
            {!here.length && (
              <li className="muted">
                Nobody is in this group. <a href={`#usergroup-${groupRoute(r.g._id)}-members`}>Add members</a>
              </li>
            )}
          </ul>
        </div>
      ))}
      {!used.length && <p className="muted groups-pad">No group gives access to this device group.</p>}
      {may && away.length > 20 && (
        <p className="muted groups-pad">
          Give more people access on the page <a href="#users">Users</a>.
        </p>
      )}
    </Panel>
  );
}
