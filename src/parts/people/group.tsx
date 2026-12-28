import { ChevronLeft, Copy, Send, ShieldCheck, Users } from 'lucide-react';
import { go, openDialog } from '../../store.ts';
import { ConsentDialog } from '../../ui/consent.tsx';
import { Button, confirmFirst, Empty, Facts, IconButton, Panel, Tabs, Tag } from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import { mayManage, placesOf, roleOfGroup, textOf, type Role } from '../roles/api.ts';
import { askRemove, CopyRoleDialog, EditRoleDialog, NewRoleDialog } from '../roles/dialogs.tsx';
import { Differences, Failed } from '../roles/notices.tsx';
import { PermissionsTab, PlacesTab } from '../roles/tabs.tsx';
import { toPlainGroup } from '../roles/work.ts';
import { people } from './index.ts';
import {
  domainOf,
  groupRoute,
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
    () => done(people.removeGroup(g).then(then), 'Group deleted'),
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
      recorded ? 'Recording is off for this group' : 'Recording is on for this group',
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
              : 'Off for this group. A device group or the account itself can still turn it on.'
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

/** Rights on each device group, for a group without permissions of its own. */
function ByHand({ g, may }: { g: UserGroup; may: boolean }) {
  const d = usePeople(),
    directory = directoryOf(g.membershipType);
  return (
    <Panel>
      <Empty icon={ShieldCheck} title="Rights are set by hand">
        <p>
          {directory
            ? `Members of this group follow ${directory}, so it cannot have permissions of its own. What they may do is set on each device group.`
            : 'This group has no permissions of its own. What its members may do is set on each device group.'}
        </p>
        <span className="row">
          {may && mayManage(d) && !directory && (
            <Button kind="primary" onClick={() => openDialog(<NewRoleDialog from={g} />)}>
              Set permissions
            </Button>
          )}
          <Button onClick={() => go(`${routeOf(g)}-devices`)}>Rights on device groups</Button>
        </span>
      </Empty>
    </Panel>
  );
}

function SettingsTab({ g, role, may }: { g: UserGroup; role?: Role; may: boolean }) {
  const d = usePeople(),
    directory = directoryOf(g.membershipType),
    text = textOf(g),
    full = mayManage(d),
    inside = membersOf(d, g).has(d.me._id),
    away = () => go('users-groups');
  return (
    <div className="overview">
      <div className="stack">
        <Panel
          title="About"
          action={
            may ? (
              <EditButton
                what="name and description"
                run={() => openDialog(role ? <EditRoleDialog r={role} /> : <EditGroupDialog g={g} />)}
              />
            ) : undefined
          }
        >
          <Facts
            rows={[
              ['Name', g.name],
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
        {managesGroups(d) && (
          <Panel title="This group">
            <Setting
              title="Make a copy"
              text={
                role && full
                  ? 'The same permissions and device groups, without the members'
                  : 'The same members and access to device groups'
              }
            >
              <EditButton
                what={g.name}
                run={() => openDialog(role && full ? <CopyRoleDialog r={role} /> : <NewGroupDialog from={g} />)}
              >
                Copy
              </EditButton>
            </Setting>
            {role && may && full && (
              <Setting
                title="Set rights by hand"
                text="Everybody keeps the rights they have now. From then on each right is set on its own."
              >
                <EditButton
                  what={`setting rights by hand for ${g.name}`}
                  run={() =>
                    confirmFirst(
                      `Set the rights of ${g.name} by hand?`,
                      'Set by hand',
                      'Everybody keeps the rights they have now. The group no longer has permissions of its own.',
                      () => done(toPlainGroup(role), `Rights of ${g.name} are set by hand now`),
                    )
                  }
                >
                  Change
                </EditButton>
              </Setting>
            )}
            {(role ? full && !inside : mayRemoveGroup(d, g)) && (
              <Setting title="Delete this group" text="The accounts stay, but lose what this group gives them">
                <Button kind="danger" onClick={() => (role ? askRemove(d, role, away) : removeGroup(g, away))}>
                  Delete group
                </Button>
              </Setting>
            )}
          </Panel>
        )}
      </div>
      <SettingsPanel g={g} />
    </div>
  );
}

const routeOf = (g: UserGroup) => `usergroup-${groupRoute(g._id)}`;
function GroupDetail({ g, tab }: { g: UserGroup; tab: string }) {
  const d = usePeople(),
    may = mayEditGroup(d, g),
    directory = directoryOf(g.membershipType),
    role = roleOfGroup(g),
    text = textOf(g);
  const tabs = [
      { id: 'permissions', label: 'Permissions' },
      { id: 'members', label: 'Members', count: membersOf(d, g).size },
      { id: 'devices', label: 'Device groups', count: role?.every ? 'All' : placesOf(d, g).length },
      { id: 'settings', label: 'Settings' },
    ],
    at = tabs.some(t => t.id === tab) ? tab : 'permissions';
  return (
    <div className="page people-page">
      <a className="roles-back" href="#users-groups">
        <ChevronLeft size={15} aria-hidden />
        Groups
      </a>
      <header className="people-head">
        <div className="people-title">
          <h1>{g.name}</h1>
          {(text || directory) && (
            <p>
              {directory && <Tag>From {directory}</Tag>}
              {text && <span className="people-desc">{text}</span>}
            </p>
          )}
        </div>
        {managesPeople(d) && domainOf(g._id) === d.options.ownDomain && (
          <div className="row">
            <Button icon={Send} onClick={() => openDialog(<BroadcastDialog group={g} />)}>
              Message
            </Button>
          </div>
        )}
      </header>
      <div className="people-tabs">
        <Tabs
          label="Sections of this group"
          tabs={tabs}
          value={at}
          onChange={t => go(t === 'permissions' ? routeOf(g) : `${routeOf(g)}-${t}`)}
        />
      </div>
      {role && (
        <>
          <Failed />
          <Differences roles={[role]} />
        </>
      )}
      {at === 'permissions' && (role ? <PermissionsTab r={role} /> : <ByHand g={g} may={may} />)}
      {at === 'members' && <MembersPanel g={g} role={role} />}
      {at === 'devices' && (
        <>
          {role ? <PlacesTab r={role} /> : <ReachPanel who={g} on="group" />}
          <ReachPanel who={g} on="device" />
        </>
      )}
      {at === 'settings' && <SettingsTab g={g} role={role} may={may} />}
    </div>
  );
}
export function UserGroupPage({ id, tab }: { id: string; tab: string }) {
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
        <Empty icon={Users} title="This group is not here">
          <p>It was deleted, or you may not see it.</p>
          <Button onClick={() => go('users-groups')}>All groups</Button>
        </Empty>
      </div>
    );
  return <GroupDetail g={g} tab={tab} />;
}
