import { Copy, CopyPlus, MoreHorizontal, Pencil, Send, ShieldCheck, Trash2, Users } from 'lucide-react';
import { plural } from '../../format.ts';
import { go, openDialog } from '../../store.ts';
import { ConsentDialog } from '../../ui/consent.tsx';
import { Button, confirmFirst, Empty, Facts, IconButton, Menu, Panel, Tag, type Item } from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import { mayManage, mayWords, roleOfGroup, textOf, type Role } from '../roles/api.ts';
import { askRemove, EditRoleDialog, NewRoleDialog, NOTHING, PlacesDialog } from '../roles/dialogs.tsx';
import { whereWords } from '../roles/words.ts';
import { people } from './index.ts';
import {
  domainOf,
  managesGroups,
  managesPeople,
  mayEditGroup,
  mayRemoveGroup,
  membersOf,
  type UserGroup,
} from './api.ts';
import { MembersPanel, ReachPanel } from './access.tsx';
import { copy, done, usePeople, useRecount } from './bits.tsx';
import { EditGroupDialog, NewGroupDialog } from './create.tsx';
import { BroadcastDialog } from './message.tsx';
import { EditButton, Setting } from './user.tsx';
import { consentWords, directoryOf, domainName } from './words.ts';

export const removeGroup = (g: UserGroup, then: () => void) =>
  confirmFirst(
    `Delete ${g.name}?`,
    'Delete group',
    'The members keep their accounts but lose the access this group gives them.',
    () => done(people.removeGroup(g).then(then), 'User group deleted'),
  );

function SettingsPanel({ g }: { g: UserGroup }) {
  const d = usePeople(),
    may = mayEditGroup(d, g),
    recorded = ((g.flags ?? 0) & 2) !== 0,
    always = domainOf(g._id) === d.options.ownDomain ? d.options.consent : 0,
    bits = (g.consent ?? 0) | always;
  const consent = () =>
    openDialog(
      <ConsentDialog
        title={`What users see when members of ${g.name} connect`}
        value={g.consent ?? 0}
        inherited={always}
        onSave={v => done(people.editGroup(g, { consent: v }), 'Saved')}
      />,
    );
  const record = () =>
    void report(
      people.editGroup(g, { flags: (g.flags ?? 0) ^ 2 }),
      recorded ? 'Recording is off for this user group' : 'Recording is on for this user group',
    );
  return (
    <Panel title="Settings for members">
      <Setting title="Asking the user" text={consentWords(bits)}>
        {may && <EditButton what="user consent" run={consent} />}
      </Setting>
      {d.options.recordGroups && (
        <Setting
          title="Record sessions"
          text={
            recorded
              ? 'On, for the kinds of session this server records'
              : 'Off for this user group. A device group or the account itself can still turn it on.'
          }
        >
          {may && (
            <EditButton what="recording" run={record}>
              {recorded ? 'Turn off' : 'Turn on'}
            </EditButton>
          )}
        </Setting>
      )}
      <p className="muted">Members who also have access of their own to a device or its group are left out there.</p>
      {!may && managesGroups(d) && (
        <p className="muted">These can only be changed from inside the domain of this group.</p>
      )}
    </Panel>
  );
}

/** What a role allows, and where. Instead of rights that are set by hand. */
function RolePanel({ r, may }: { r: Role; may: boolean }) {
  const d = usePeople(),
    can = may && mayManage(d);
  return (
    <Panel title="What this role allows">
      <Setting title="May use" text={mayWords(r) || NOTHING}>
        {can && !r.all && <EditButton what="permissions" run={() => go('users-groups')} />}
      </Setting>
      <Setting title="Where" text={whereWords(d, r)}>
        {can && !r.all && <EditButton what="device groups" run={() => openDialog(<PlacesDialog r={r} />)} />}
      </Setting>
    </Panel>
  );
}

function GroupDetail({ g }: { g: UserGroup }) {
  const d = usePeople(),
    may = mayEditGroup(d, g),
    directory = directoryOf(g.membershipType),
    size = membersOf(d, g).size,
    role = roleOfGroup(g),
    text = textOf(g),
    edit = () => openDialog(role ? <EditRoleDialog r={role} /> : <EditGroupDialog g={g} />);
  const items: Item[] = [
    ...(managesGroups(d)
      ? [{ label: 'Make a copy', icon: CopyPlus, run: () => openDialog(<NewGroupDialog from={g} />) }]
      : []),
    ...(!role && may && mayManage(d) && !g.membershipType
      ? [{ label: 'Use as a role', icon: ShieldCheck, run: () => openDialog(<NewRoleDialog from={g} />) }]
      : []),
    { label: 'Copy ID', icon: Copy, run: () => void copy(g._id, 'ID copied') },
    ...(role && mayManage(d) && !membersOf(d, g).has(d.me._id)
      ? [
          'line' as const,
          { label: 'Delete role', icon: Trash2, danger: true, run: () => askRemove(d, role, () => go('users-groups')) },
        ]
      : []),
    ...(mayRemoveGroup(d, g) && !role
      ? [
          'line' as const,
          { label: 'Delete group', icon: Trash2, danger: true, run: () => removeGroup(g, () => go('users-groups')) },
        ]
      : []),
  ];
  return (
    <div className="page people-page">
      <header className="people-head">
        <span className="avatar people-face big" aria-hidden>
          <Users size={24} />
        </span>
        <div className="people-title">
          <h1>{g.name}</h1>
          <p>
            <span>{plural(size, 'member')}</span>
            {directory && <Tag>From {directory}</Tag>}
            {role && <Tag>Role</Tag>}
            {text && <span className="people-desc">{text}</span>}
          </p>
        </div>
        <div className="row">
          {managesPeople(d) && domainOf(g._id) === d.options.ownDomain && (
            <Button icon={Send} onClick={() => openDialog(<BroadcastDialog group={g} />)}>
              Message
            </Button>
          )}
          {may && (
            <Button icon={Pencil} onClick={edit}>
              Edit
            </Button>
          )}
          <Menu align="right" label="More actions" className="btn plain icon" items={items}>
            <MoreHorizontal size={16} aria-hidden />
          </Menu>
        </div>
      </header>
      <div className="overview">
        <div className="stack">
          <MembersPanel g={g} role={role} />
          {role ? <RolePanel r={role} may={may} /> : <ReachPanel who={g} on="group" />}
          <ReachPanel who={g} on="device" />
        </div>
        <div className="stack">
          <SettingsPanel g={g} />
          <Panel title="About">
            <Facts
              rows={[
                ['Description', text || <span className="muted">None</span>],
                ['Members', directory ? `Follow ${directory}` : 'Added by hand'],
                ['Domain', d.options.domains.length ? domainName(domainOf(g._id)) : ''],
                [
                  'ID',
                  <span className="people-inline">
                    <code>{g._id}</code>
                    <IconButton icon={Copy} label="Copy ID" onClick={() => void copy(g._id, 'ID copied')} />
                  </span>,
                ],
              ]}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}
export function UserGroupPage({ id }: { id: string }) {
  const d = usePeople(),
    g = d.groups.find(x => {
      try {
        return x._id === decodeURIComponent(id);
      } catch {
        return false;
      }
    });
  useRecount(id);
  if (!g)
    return (
      <div className="page">
        <Empty icon={Users} title="This user group is not here">
          <p>It was deleted, or you may not see it.</p>
          <Button onClick={() => go('users-groups')}>All user groups</Button>
        </Empty>
      </div>
    );
  return <GroupDetail g={g} />;
}
