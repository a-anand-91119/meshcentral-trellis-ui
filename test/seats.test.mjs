/* Whose screen a Windows device shows. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasScreen, onScreen, plain, screenOf, whereIs, withAway } from '../src/viewers/seats.ts';

const desk = { id: 1, user: 'LONDON\\grace', state: 'Active', station: 'Console' },
  remote = { id: 2, user: 'LONDON\\tomas', state: 'Active', station: 'RDP-Tcp#1' },
  away = { id: 3, user: 'LONDON\\noor', state: 'Disconnected', station: '' };

test('only a session with a screen can be shown', () => {
  assert.deepEqual([desk, remote, away].map(hasScreen), [true, true, false]);
  assert.deepEqual([desk, remote, away].map(whereIs), ['at the device', 'through Remote Desktop', 'not connected']);
  // The sign-in screen: nobody is there, and it is the way to sign in as somebody else.
  assert.ok(hasScreen({ state: 'Connected', station: 'Console' }));
});

test('people who went away are added once, and not when they are back', () => {
  assert.deepEqual(withAway([desk, remote], [desk, remote, away]), [desk, remote, away]);
  assert.deepEqual(withAway([{ ...away, state: 'Active', station: 'Console' }], [away]).length, 1);
  assert.deepEqual(withAway([desk]), [desk]);
});

test('the way a session was opened names the screen, and the own screen of the device has no number', () => {
  assert.equal(onScreen('Agent, consent', remote), 'Agent, consent, session 2');
  assert.equal(onScreen('Agent, consent, session 2', desk), 'Agent, consent');
  assert.equal(onScreen('Agent, view only, joined', remote), 'Agent, view only, session 2');
  assert.equal(plain('Agent, consent and privacy bar'), 'Agent, consent and privacy bar');
});

test('whose screen is open', () => {
  const list = [remote, desk];
  assert.equal(screenOf('Agent, session 2', list), remote);
  assert.equal(screenOf('Agent, view only', list), desk);
  assert.equal(screenOf('Agent, joined', list), undefined);
  assert.equal(screenOf('Agent, session 9', list), undefined);
});
