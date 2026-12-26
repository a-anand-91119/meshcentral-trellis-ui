/* The interface at an address of its own. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moved, site } from '../src/parts/brand/address.ts';

test('only a full web address counts, and only its host', () => {
  assert.equal(site('https://next.example.com'), 'https://next.example.com');
  assert.equal(site(' https://Next.Example.com:8443/next/?a=1 '), 'https://next.example.com:8443');
  for (const v of ['next.example.com', '/next/', 'javascript:alert(1)', 'data:text/html,x', '', undefined, 7, {}])
    assert.equal(site(v), undefined, String(v));
});

test('another address leads to the same page at the right one', () => {
  const own = 'https://next.example.com';
  assert.equal(moved(own, 'https://mesh.example.com/next/#device-1'), 'https://next.example.com/next/#device-1');
  assert.equal(moved(own, 'https://mesh.example.com/a/next/?key=k'), 'https://next.example.com/a/next/?key=k');
  assert.equal(moved(own, 'https://next.example.com/next/#devices'), undefined);
  assert.equal(moved(undefined, 'https://mesh.example.com/next/'), undefined);
});
