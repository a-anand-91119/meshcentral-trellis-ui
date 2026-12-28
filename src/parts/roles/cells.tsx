import { ChevronDown, Plus, X } from 'lucide-react';
import { openDialog } from '../../store.ts';
import { confirmFirst, Menu } from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import { groupsOf, nameOf, type Account, type PeopleData, type Place } from '../people/api.ts';
import { roleOf } from '../people/words.ts';
import { domainPlaces, gapsOf, madeIt, mayAssign, mayManage, placesOf, rolesFor, type Role } from './api.ts';
import { GivePlacesDialog, RoleDialog } from './dialogs.tsx';
import { givePlace, takePlace } from './work.ts';

/* Two cells of the list of accounts: the group, and the device groups. `roles` are all groups with permissions, read once for the list. */
export function RoleCell({ u, d, roles }: { u: Account; d: PeopleData; roles: Role[] }) {
  const mine = rolesFor(d, u),
    // Where rights are set by hand, the group does not say what the account may do on the server. So the page does.
    names = (mine.length ? mine : groupsOf(d, u._id)).map(g => g.name).join(', '),
    words = mine.length || roleOf(u) === 'User' ? names || 'No group' : `${roleOf(u)}, ${names || 'no group'}`,
    off = mine.length > 0 && gapsOf(d, u, mine[0]).length > 0;
  return (
    <>
      {roles.some(r => mayAssign(d, u, r)) ? (
        <button
          type="button"
          className="btn plain roles-pick"
          aria-label={`Group of ${nameOf(u)}: ${words}`}
          title={words}
          onClick={() => openDialog(<RoleDialog u={u} />)}
        >
          <span className="clip">{words}</span>
          <ChevronDown size={14} aria-hidden />
        </button>
      ) : (
        words
      )}
      {off && <small className="people-under roles-off">Not as the group says</small>}
    </>
  );
}
const askTake = (u: Account, p: Place) =>
  confirmFirst(`Take ${p.name} from ${nameOf(u)}?`, 'Take away', 'They can use its devices no longer.', () =>
    takePlace(u, p),
  );
export function PlacesCell({ u, d }: { u: Account; d: PeopleData }) {
  const [r] = rolesFor(d, u);
  if (r?.every) return <span className="muted">All</span>;
  const own = placesOf(d, u),
    through = groupsOf(d, u._id).flatMap(g => placesOf(d, g).map(p => ({ p, g }))),
    others = through.filter((x, i) => !own.includes(x.p) && through.findIndex(y => y.p === x.p) === i),
    may = !!r && mayManage(d) && u._id !== d.me._id,
    free = may ? domainPlaces(d, r).filter(p => !p.links?.[u._id] && !p.links?.[r.g._id]) : [];
  return (
    <div className="roles-chips">
      {others.map(({ p, g }) => (
        <span key={p._id} className="roles-chip" title={`Through ${g.name}`}>
          {p.name}
        </span>
      ))}
      {own.map(p => (
        <span key={p._id} className="roles-chip own" title={madeIt(p, u) ? 'Made by them' : undefined}>
          {p.name}
          {may && (
            <button
              type="button"
              title="Take away"
              aria-label={`Take ${p.name} from ${nameOf(u)}`}
              onClick={() => askTake(u, p)}
            >
              <X size={13} aria-hidden />
            </button>
          )}
        </span>
      ))}
      {free.length > 0 &&
        (free.length > 12 ? (
          <button
            type="button"
            className="btn quiet roles-add"
            aria-label={`Give ${nameOf(u)} a device group`}
            onClick={() => openDialog(<GivePlacesDialog u={u} r={r} />)}
          >
            <Plus size={14} aria-hidden />
            Add
          </button>
        ) : (
          <Menu
            label={`Give ${nameOf(u)} a device group`}
            className="btn quiet roles-add"
            width={230}
            items={free.map(p => ({
              label: p.name,
              run: () => void report(givePlace(u, r, p), `${nameOf(u)} has ${p.name} now`),
            }))}
          >
            <Plus size={14} aria-hidden />
            Add
          </Menu>
        ))}
      {!own.length && !others.length && !free.length && <span className="muted">None</span>}
    </div>
  );
}
