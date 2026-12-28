import { TriangleAlert, X } from 'lucide-react';
import { plural } from '../../format.ts';
import { openDialog } from '../../store.ts';
import { Button, IconButton } from '../../ui/kit.tsx';
import { groupRoute, nameOf, type PeopleData } from '../people/api.ts';
import { usePeople } from '../people/bits.tsx';
import { someOf } from '../people/words.ts';
import { gapsOf, groupGaps, mayManage, peopleIn, type Role } from './api.ts';
import { RepairDialog } from './dialogs.tsx';
import { roleWork } from './work.ts';

/** Everything that is not as the groups say, group by group. */
const differences = (d: PeopleData, roles: Role[]) =>
  roles
    .map(r => ({
      r,
      people: peopleIn(d, r)
        .map(u => ({ u, gaps: gapsOf(d, u, r) }))
        .filter(x => x.gaps.length),
      groups: groupGaps(d, r),
    }))
    .filter(x => x.people.length || x.groups.length);

const SOME = 4;
export function Differences({ roles }: { roles: Role[] }) {
  const d = usePeople(),
    work = roleWork.use(),
    list = work.progress ? [] : differences(d, roles);
  if (!list.length) return null;
  return (
    <div className="callout warn" role="status">
      <TriangleAlert size={17} aria-hidden />
      <div>
        <b>Some rights are not as the groups say</b>
        {list.slice(0, SOME).map(({ r, people, groups }) => {
          const missing = groups.filter(g => g.kind === 'missing').length;
          return (
            <p key={r.g._id}>
              <a href={`#usergroup-${groupRoute(r.g._id)}`}>{r.name}</a>:{' '}
              {[
                people.length && someOf(people.map(x => nameOf(x.u))),
                missing && `${plural(missing, 'device group')} not added yet`,
                groups.length - missing && `other rights on ${plural(groups.length - missing, 'device group')}`,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
          );
        })}
        {list.length > SOME && <p>And {plural(list.length - SOME, 'more group')}</p>}
      </div>
      {mayManage(d) && <Button onClick={() => openDialog(<RepairDialog list={list} />)}>See and set right</Button>}
    </div>
  );
}
export function Failed() {
  const { failures } = roleWork.use();
  if (!failures.length) return null;
  return (
    <div className="callout warn" role="alert">
      <TriangleAlert size={17} aria-hidden />
      <div>
        <b>{failures.length === 1 ? 'One change was not made' : `${failures.length} changes were not made`}</b>
        {failures.slice(0, 6).map((f, i) => (
          <p key={i}>
            {f.name}: {f.why}
          </p>
        ))}
        {failures.length > 6 && <p>And {failures.length - 6} more</p>}
      </div>
      <IconButton icon={X} label="Dismiss" onClick={() => roleWork.set({ progress: '', failures: [] })} />
    </div>
  );
}
/** How far saving is. It goes on while the person looks at another page. */
export function Progress() {
  const { progress } = roleWork.use();
  if (!progress) return null;
  return (
    <span className="people-progress" role="status">
      <span className="spinner small" />
      {progress}
    </span>
  );
}
