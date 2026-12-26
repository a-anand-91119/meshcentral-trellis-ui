/* What the agent's console prints, read back. The texts are those of agents/meshcore.js in MeshCentral 1.3.3. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  toBoot,
  toCards,
  toDns,
  toLog,
  toNames,
  toPrinter,
  toSession,
  toSpotted,
  toUpdates,
} from '../src/parts/device/answers.ts';

test('Windows updates: title, articles and severity', () => {
  const [a, b, ...rest] = toUpdates(
    [
      'Windows Updates:',
      '  [1] 2026-12 Cumulative Update for Windows 11 (KB5070001, KB5070002) [Critical]',
      '  [2] Printer driver [beta] 3.1',
      'done',
    ].join('\r\n'),
  );
  assert.deepEqual(a, {
    title: '2026-12 Cumulative Update for Windows 11',
    kb: ['5070001', '5070002'],
    severity: 'Critical',
  });
  assert.deepEqual(b, { title: 'Printer driver [beta] 3.1', kb: [], severity: undefined });
  assert.equal(rest.length, 0);
});

test('printers: state, faults, waiting jobs, and those of one person', () => {
  assert.deepEqual(toPrinter('Front desk - IP_10.0.0.31 (10.0.0.31) [Idle] [Paper jam, Door open] [3 jobs queued]'), {
    name: 'Front desk',
    port: 'IP_10.0.0.31',
    address: '10.0.0.31',
    status: 'Idle',
    errors: ['Paper jam', 'Door open'],
    jobs: 3,
  });
  assert.equal(toPrinter('PDF [User/AD-GPO] - PORTPROMPT: (source: HKLM)')?.person, 'Everyone');
  assert.equal(toPrinter('something else on the console'), undefined);
});

test('network cards, and nothing when it is the output of something else', () => {
  const cards = toCards(
    [
      'Network interfaces:',
      'eth0: {',
      '0: {',
      'address: "10.0.0.12"',
      'family: "IPv4"',
      'mac: "02:00:00:00:00:01"',
      'gateway: "10.0.0.1"',
      'status: "up"',
      'type: "ethernet"',
      '}',
      '}',
    ].join('\n'),
  );
  assert.equal(cards?.length, 1);
  assert.deepEqual(cards[0].addresses, ['10.0.0.12']);
  assert.equal(cards[0].gateway, '10.0.0.1');
  assert.equal(cards[0].up, true);
  assert.equal(toCards('total 12\nname: value'), undefined);
  assert.deepEqual(toDns('DNS Servers: 10.0.0.1, 10.0.0.2'), ['10.0.0.1', '10.0.0.2']);
});

test('Wi-Fi networks', () => {
  assert.deepEqual(toSpotted('wifiScanner: [02:00:00:00:00:09]: Office (82)'), {
    name: 'Office',
    id: '02:00:00:00:00:09',
    signal: 82,
  });
  assert.equal(toSpotted('wifiScanner: done'), undefined);
});

test('safe mode: how the device runs, and how it starts next', () => {
  assert.deepEqual(toBoot('Current: NORMAL, NextBoot: SAFE_MODE_NETWORK'), { now: 'normal', next: 'network' });
  assert.equal(toBoot('Current: NORMAL, NextBoot: SOMETHING'), undefined);
});

test('people with a session: numbers from the agent, names from "quser"', () => {
  assert.equal(toSession('{"SessionId":2,"State":"Disconnected"}')?.SessionId, 2);
  assert.equal(toSession('{"other":1}'), undefined);
  assert.equal(toSession('no json'), undefined);
  const table = [
    ' USERNAME              SESSIONNAME        ID  STATE   IDLE TIME  LOGON TIME',
    '>operator              rdp-tcp#4           2  Active          .  1/1/2026 9:00 AM',
    ' reception                                 3  Disc         1:20  1/1/2026 8:00 AM',
  ].join('\r\n');
  assert.deepEqual(
    [...toNames(table)],
    [
      [2, 'operator'],
      [3, 'reception'],
    ],
  );
});

test('agent log: only a list of entries counts', () => {
  assert.equal(toLog('[{"t":1767225600000,"m":"started"}]')?.length, 1);
  assert.equal(toLog('[1,2]'), undefined);
  assert.equal(toLog('root@host:~#'), undefined);
});
