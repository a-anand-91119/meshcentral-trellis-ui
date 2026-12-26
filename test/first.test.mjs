/* The script that sends visitors of MeshCentral's own sign-in page to this interface. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../public/first.js', import.meta.url), 'utf8');
/** Opens an address with the script on the page. Returns where it leads, or nothing when it stays. */
function visit(address, { tab = new Map(), frame = false, opener = null } = {}) {
  const u = new URL(address, 'https://mesh.example.com');
  let to;
  const window = { opener };
  window.self = window;
  window.top = frame ? {} : window;
  runInNewContext(script, {
    window,
    URLSearchParams,
    location: { pathname: u.pathname, search: u.search, hash: u.hash, replace: x => (to = x) },
    sessionStorage: { getItem: k => tab.get(k) ?? null, setItem: (k, v) => tab.set(k, v) },
  });
  return to && new URL(to, u).href;
}

test('the sign-in page leads to the interface, with everything after it', () => {
  assert.equal(visit('/login'), 'https://mesh.example.com/next/');
  assert.equal(visit('/login?key=a&gotonode=b#c'), 'https://mesh.example.com/next/?key=a&gotonode=b#c');
  assert.equal(visit('/customer/login'), 'https://mesh.example.com/customer/next/');
});
test('other pages, frames and small windows stay', () => {
  for (const x of ['/', '/agentinvite?c=login', '/sharing', '/next/', '/a/b/login']) assert.equal(visit(x), undefined);
  assert.equal(visit('/login', { frame: true }), undefined);
  assert.equal(visit('/login', { opener: {} }), undefined);
});
test('never leads to another site', () => {
  for (const x of ['//evil.example/login', '//login', '///evil.example/login'])
    assert.equal(visit(`https://mesh.example.com${x}`), undefined);
});
test('the stock page stays open for that tab when asked for', () => {
  const tab = new Map();
  assert.equal(visit('/login?stock=1', { tab }), undefined);
  assert.equal(visit('/login', { tab }), undefined);
  assert.equal(visit('/login'), 'https://mesh.example.com/next/');
});
