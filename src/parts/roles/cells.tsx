import { ChevronDown, Plus, X } from 'lucide-react';
import { openDialog } from '../../store.ts';
import { confirmFirst, Menu } from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import { groupsOf, nameOf, type Account, type PeopleData, type Place } from '../people/api.ts';
import { roleOf } from '../people/words.ts';
import { domainPlaces, gapsOf, madeIt, mayAssign, mayManage, placesOf, rolesFor, rolesIn } from './api.ts';
import { GivePlacesDialog, RoleDialog } from './dialogs.tsx';
import { givePlace, takePlace } from './work.ts';

/* Two cells of the list of accounts: the role, and the device groups. */
export function RoleCell({ u, d }: { u: Account; d: PeopleData }) {
  const mine = rolesFor(d, u),
    roles = rolesIn(d),
    // Without a role the page says what the account may do on the server, as it does where nobody uses roles.
    words = mine.map(r => r.name).join(', ') || (roleOf(u) === 'User' ? 'No role' : `${roleOf(u)}, no role`),
    off = mine.length > 0 && gapsOf(d, u, mine[0]).length > 0;
  return (
    <>
      {roles.some(r => mayAssign(d, u, r)) ? (
        <Menu
          label={`Role of ${nameOf(u)}: ${words}`}
          className="btn plain roles-pick"
          items={[
            ...roles.map(r => ({
              label: r.name,
              checked: mine.includes(r) || mine.some(m => m.g._id === r.g._id),
              disabled: !mayAssign(d, u, r),
              run: () => openDialog(<RoleDialog u={u} start={r.g._id} />),
            })),
            ...(mine.length && u._id !== d.me._id
              ? ['line' as const, { label: 'No role', run: () => openDialog(<RoleDialog u={u} start="" />) }]
              : []),
          ]}
        >
          <span className="clip">{words}</span>
          <ChevronDown size={14} aria-hidden />
        </Menu>
      ) : (
        words
      )}
      {off && <small className="people-under roles-off">Not as the role says</small>}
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
