/* The interface at an address of its own. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moved, shown, site, urls } from '../src/parts/brand/address.ts';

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

test('sent here from the main address of the server, the address bar shows that one', () => {
  const at = 'https://mesh.example.com';
  assert.equal(shown(`${at}/next/index.html`, '/next/'), '/');
  assert.equal(shown(`${at}/next/index.html?gotonode=a&key=k#device-1`, '/next/'), '/?gotonode=a&key=k#device-1');
  assert.equal(shown(`${at}/customer/next/index.html`, '/customer/next/'), '/customer/');
  // Opened by its own address, on a page of the server that uses the interface, or in a folder with a similar name.
  for (const x of ['/next/', '/next/?a=index.html', '/agentinvite?c=x', '/', '/next/index.html/'])
    assert.equal(shown(at + x, '/next/'), undefined, x);
});

test('addresses in extra style rules keep leading to the folder of the interface', () => {
  const full = x => `https://mesh.example.com/next/${x}`;
  assert.equal(
    urls('a{background:url(back.png)}', full),
    'a{background:url("https://mesh.example.com/next/back.png")}',
  );
  assert.equal(
    urls("a{background:URL( 'x/b.png' ) no-repeat}", full),
    'a{background:url("https://mesh.example.com/next/x/b.png") no-repeat}',
  );
  for (const x of [
    'url(/images/a.png)',
    'url(https://example.com/a.png)',
    'url("data:image/svg+xml,<svg a=\'(b)\'/>")',
    'url(#f)',
    'curl(a)',
  ])
    assert.equal(urls(x, full), x);
});
