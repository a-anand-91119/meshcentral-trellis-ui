/* The device search has to find what the search of the stock page finds. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forServer, links, matcher } from '../src/filter.ts';
import { csv, csvCell } from '../src/format.ts';

const mesh = { m1: { name: 'Head office' }, m2: { name: 'Stores' } },
  devices = [
    {
      _id: 'a',
      name: 'DESK-01',
      rname: 'WIN-7',
      meshid: 'm1',
      ip: '10.0.0.5',
      tags: ['finance'],
      osdesc: 'Windows 11',
      conn: 1,
      mtype: 2,
      users: ['OFFICE\\amira'],
    },
    { _id: 'b', name: 'TILL-01', meshid: 'm2', tags: ['pos', 'finance'], osdesc: 'Debian 13', conn: 0, mtype: 2 },
    { _id: 'c', name: 'TILL-02', meshid: 'm2', osdesc: 'Windows 11', conn: 1, mtype: 2, desc: 'Second till' },
  ],
  context = { mesh: id => mesh[id], starred: id => id === 'c' },
  find = (q, more) =>
    devices
      .filter(matcher(q, { ...context, ...more }))
      .map(d => d._id)
      .join('');

test('names, prefixes and the words between them', () => {
  assert.equal(find(''), 'abc');
  assert.equal(find('till'), 'bc');
  assert.equal(find('desk, till-02'), 'ac');
  assert.equal(find('os:windows and g:stores'), 'c');
  assert.equal(find('t:finance and !desk'), 'b');
  assert.equal(find('t:'), 'abc'); // as on the stock page
  assert.equal(find('ip:10.0'), 'a');
  assert.equal(find('u:amira'), 'a');
  assert.equal(find('desc:second'), 'c');
  assert.equal(find('c:agent'), 'ac');
  assert.equal(find('*'), 'c');
});

test('settings of the server change what a name search looks at', () => {
  assert.equal(find('win-7'), '');
  assert.equal(find('win-7', { bothNames: true }), 'a');
  assert.equal(find('stores', { groupNames: true }), 'bc');
});

test('only plain names are sent to a server that hands out devices in pages', () => {
  assert.equal(forServer(' TILL '), 'till');
  assert.equal(forServer('os:windows'), '');
  assert.equal(forServer('a or b'), '');
});

test('ways to reach a device', () => {
  assert.deepEqual(links({ conn: 5, mtype: 2 }), ['agent', 'amt']);
  assert.deepEqual(links({ conn: 0, mtype: 3 }, {}), ['local']);
});

test('CSV files keep commas and quotes, and a name cannot become a formula', () => {
  assert.equal(csv([['a', 'b,c'], ['d"e']]), '"a","b,c"\r\n"d""e"');
  assert.doesNotMatch(csvCell('=1+1'), /^"?=/);
});
