/* A release needs the same version in three places. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('package.json, CITATION.cff and CHANGELOG.md name the same version and day', () => {
  const { version } = JSON.parse(read('package.json')),
    cite = read('CITATION.cff'),
    [, newest, day] = /^## (\S+) \((\S+)\)$/m.exec(read('CHANGELOG.md'));
  assert.equal(newest, version);
  assert.equal(/^version: (.+)$/m.exec(cite)[1], version);
  assert.equal(/^date-released: '(.+)'$/m.exec(cite)[1], day);
});
