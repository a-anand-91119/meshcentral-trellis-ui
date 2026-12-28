/* What the permissions of a group mean on the server. The numbers are MeshCentral's own, and wrong ones would give people more than was chosen. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowedBy,
  allowedFrom,
  allowsIn,
  capOf,
  changesOf,
  descWith,
  gapsOf,
  groupGaps,
  lineOf,
  mayAssign,
  mayWords,
  PERMISSIONS,
  rightsOf,
  rolesFor,
  rolesIn,
  samePermissions,
  shortWords,
  siteOf,
  siteWithout,
  STARTS,
  textOf,
} from '../src/parts/roles/api.ts';

const FULL = 0xffffffff,
  role = (...may) => ({ all: false, every: false, may }),
  admin = { all: true, every: true, may: [] },
  start = id => {
    const s = STARTS.find(x => x.id === id);
    return { all: !!s.all, every: !!s.all, may: s.may };
  },
  // The bits as MeshCentral's meshuser.js and webserver.js use them.
  R = {
    edit: 1,
    users: 2,
    devices: 4,
    remote: 8,
    console: 16,
    wake: 64,
    notes: 128,
    viewOnly: 256,
    noTerminal: 512,
    noFiles: 1024,
    noAmt: 2048,
    ownEvents: 8192,
    chat: 16384,
    uninstall: 32768,
    noDesktop: 65536,
    commands: 131072,
    power: 262144,
    details: 1048576,
    noRegistry: 4194304,
    noSoftware: 8388608,
  },
  noTools = R.noTerminal | R.noFiles | R.noRegistry | R.noSoftware;

test('"Desktop only" is the desktop and nothing else, also in device groups somebody makes', () => {
  const a = start('desktop');
  assert.equal(rightsOf(a), R.remote | R.details | noTools | R.noAmt | R.ownEvents);
  assert.equal(capOf(a), noTools | R.console | R.commands | R.wake | R.power | R.uninstall);
  assert.equal(siteOf(a), 64 | 128 | 4096);
});
test('"Device group owner" may make device groups and add devices, but gets no terminal or files there', () => {
  const a = start('owner');
  assert.equal(
    rightsOf(a),
    R.edit | R.users | R.devices | R.remote | R.wake | R.power | R.notes | R.chat | R.details | noTools | R.noAmt,
  );
  assert.equal(capOf(a), noTools | R.console | R.commands | R.uninstall);
  assert.equal(siteOf(a), 128);
});
test('an administrator has everything and no limits', () => {
  assert.deepEqual([rightsOf(admin), capOf(admin), siteOf(admin)], [FULL, 0, FULL]);
});
test('watching is a limit, and means nothing without the desktop', () => {
  assert.ok(rightsOf(role('desktop')) & R.viewOnly);
  assert.ok(capOf(role('desktop')) & R.viewOnly);
  assert.ok(!(rightsOf(role('desktop', 'control')) & R.viewOnly));
  assert.equal(rightsOf(role('control')), R.ownEvents);
  assert.equal(rightsOf(role('terminal')) & (R.noDesktop | R.viewOnly), R.noDesktop);
});
test('without anything that needs remote control there is none, on the account either', () => {
  const a = role('details', 'power');
  assert.equal(rightsOf(a), R.details | R.power | R.ownEvents);
  assert.equal(capOf(a), R.remote | R.console | R.commands | R.wake | R.uninstall);
});
test('no role gives a right that its switch does not name', () => {
  const none = rightsOf(role());
  assert.equal(none, R.ownEvents);
  for (const p of PERMISSIONS) {
    const got = rightsOf(role(p.id)),
      limits = PERMISSIONS.reduce((a, x) => a | (x.no ?? 0), 0);
    assert.equal(got & ~limits & ~(p.give ?? 0) & ~R.remote, 0, p.id);
    if (!p.remote) assert.equal(got & R.remote, 0, p.id);
  }
});
test('a new role never unlocks an account, and leaving one takes every power', () => {
  assert.equal(siteOf(role('account', 'tools', 'create', 'devices'), 32), 32);
  assert.equal(siteOf(role(), FULL) & 32, 0);
  assert.equal(siteOf(role('account', 'tools', 'create', 'devices'), 2 | 256 | 64), 0);
  assert.equal(siteWithout(FULL), 0);
  assert.equal(siteWithout(2 | 256 | 64 | 32), 64 | 32);
});

test('the line in the description says the same when it is read again', () => {
  for (const a of [admin, role(), role('desktop', 'details'), { ...start('support'), every: true }]) {
    const d = descWith('First line.\nSecond line.', a);
    assert.deepEqual(allowedBy(d), a);
    assert.equal(textOf({ desc: d }), 'First line.\nSecond line.');
  }
  assert.equal(lineOf(role('desktop', 'details')), 'Role permissions: desktop, details');
  assert.equal(allowedBy('Looks after the tills'), undefined);
  assert.equal(allowedBy(undefined), undefined);
  assert.equal(textOf({}), '');
});
test('words nobody knows give nothing and stay in the line', () => {
  const a = allowedBy('Role permissions: desktop, teleport');
  assert.equal(rightsOf(a), rightsOf(role('desktop')));
  assert.match(lineOf(a), /teleport/);
  assert.equal(allowedBy('Role permissions: Everything').all, false);
});
test('the longest role fits into a description', () => {
  const a = { all: false, every: true, may: PERMISSIONS.map(p => p.id) };
  assert.ok(descWith('x'.repeat(400), a).length <= 1024);
});
test('rights that were set by hand become the nearest role', () => {
  const a = start('desktop');
  assert.equal(rightsOf(allowedFrom(rightsOf(a))), rightsOf(a));
  assert.equal(allowedFrom(0, FULL).all, true);
  assert.equal(allowedFrom(FULL).may.includes('terminal'), true);
  assert.equal(mayWords(role('desktop', 'details', 'account')), 'Desktop, details');
  assert.deepEqual(
    changesOf(role('desktop'), role('desktop', 'files')).map(p => p.id),
    ['files'],
  );
});

test('a few words for the list of groups', () => {
  assert.equal(shortWords(admin), 'Everything');
  assert.equal(shortWords(role()), '');
  assert.equal(shortWords(role('desktop', 'details', 'account')), 'Desktop (view only), details');
  assert.equal(shortWords(role('desktop', 'control', 'terminal', 'files', 'wake')), 'Desktop, terminal +2');
  assert.equal(shortWords(role('control', 'details')), 'Details'); // without the desktop it means nothing
});
test('single permissions make no difference for a full administrator', () => {
  assert.ok(samePermissions(admin, { ...admin, may: ['desktop'] }));
  assert.ok(!samePermissions(admin, { all: false, every: true, may: [] }));
  assert.ok(!samePermissions(role('desktop'), role('files')));
});

/* People, groups and what differs */
const link = rights => ({ rights }),
  group = (id, desc, more) => ({ _id: `ugrp//${id}`, name: id, desc, links: {}, ...more }),
  user = (id, more) => ({ _id: `user//${id}`, name: id, links: {}, ...more }),
  viewer = role('desktop', 'details', 'account'),
  data = () => {
    const boss = user('boss', { siteadmin: FULL, links: { 'ugrp//admins': link(1) } }),
      ann = user('ann', {
        siteadmin: siteOf(viewer),
        removeRights: capOf(viewer),
        links: { 'ugrp//viewers': link(1), 'mesh//shop': link(rightsOf(viewer)) },
      }),
      ben = user('ben');
    return {
      users: [boss, ann, ben],
      groups: [
        group('admins', descWith('', admin)),
        group('viewers', descWith('Only watch', viewer)),
        group('old', 'No role'),
        group('directory', descWith('', viewer), { membershipType: 'ldap' }),
      ],
      meshes: [
        {
          _id: 'mesh//shop',
          name: 'Shop',
          creatorid: 'user//boss',
          links: {
            'user//boss': link(FULL),
            'user//ann': link(rightsOf(viewer)),
            'ugrp//admins': link(FULL),
          },
        },
      ],
      nodes: [],
      me: boss,
      options: { ownDomain: '', domains: [] },
      online: {},
      paged: false,
    };
  },
  kinds = list => list.map(g => g.kind).join();

test('only user groups with the line have permissions, and never those of a directory', () => {
  assert.deepEqual(
    rolesIn(data()).map(r => r.name),
    ['admins', 'viewers'],
  );
});
test('nothing differs until somebody changes rights by hand', () => {
  const d = data(),
    [admins, viewers] = rolesIn(d),
    [boss, ann, ben] = d.users;
  assert.equal(kinds(gapsOf(d, boss, admins)) + kinds(gapsOf(d, ann, viewers)) + kinds(groupGaps(d, admins)), '');
  assert.equal(kinds(gapsOf(d, ben, viewers)), 'site,cap');
  ann.removeRights = 0;
  d.meshes[0].links['user//ann'] = link(FULL);
  assert.equal(kinds(gapsOf(d, ann, viewers)), 'cap,rights');
  d.meshes[0].creatorid = 'user//ann'; // whoever makes a device group has full rights there, and the account's limits still count
  assert.equal(kinds(gapsOf(d, ann, viewers)), 'cap');
  ann.links['ugrp//admins'] = link(1);
  assert.equal(rolesFor(d, ann).length, 2);
  assert.equal(kinds(gapsOf(d, ann, viewers)), 'cap,other');
});
test('the list finds groups by what they allow, also where rights are set by hand', () => {
  const d = data(),
    may = id => d.groups.filter(g => allowsIn(d, g, id)).map(g => g.name);
  d.meshes[0].links['ugrp//old'] = link(R.remote | R.noFiles | R.commands);
  assert.deepEqual(may('desktop'), ['admins', 'viewers', 'old']);
  assert.deepEqual(may('files'), ['admins']);
  assert.deepEqual(may('commands'), ['admins', 'old']);
  assert.deepEqual(may('users'), ['admins']);
});
test('a group for all device groups notices a new one', () => {
  const d = data();
  d.meshes.push({ _id: 'mesh//new', name: 'New', links: { 'user//boss': link(FULL) } });
  assert.equal(kinds(groupGaps(d, rolesIn(d)[0])), 'missing');
  assert.equal(kinds(groupGaps(d, rolesIn(d)[1])), '');
});
test('nobody changes their own rights, and only a full administrator gives roles', () => {
  const d = data(),
    [admins, viewers] = rolesIn(d),
    [boss, ann, ben] = d.users;
  assert.equal(mayAssign(d, ben, viewers), true);
  assert.equal(mayAssign(d, boss, viewers), false);
  assert.equal(mayAssign(d, boss, admins), true);
  d.me = { ...ann, siteadmin: 2 | 256 };
  assert.equal(mayAssign(d, ben, viewers), false);
});
