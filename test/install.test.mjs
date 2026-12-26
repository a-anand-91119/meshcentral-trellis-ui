/* The installer, on an invented server in a temporary folder. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';

const home = join(import.meta.dirname, '..'),
  temp = mkdtempSync(join(tmpdir(), 'trellis-ui-')),
  // A copy of the installer with a small build of its own, so that this neither needs nor touches dist-live.
  tool = join(temp, 'tool'),
  build = join(tool, 'dist-live');
let server, app, views;

const put = (folder, files) => {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(folder, name, '..'), { recursive: true });
      writeFileSync(join(folder, name), text);
    }
  },
  read = (folder, name) => readFileSync(join(folder, name), 'utf8'),
  run = (...flags) => {
    const r = spawnSync(process.execPath, [join(tool, 'server/install.mjs'), server, ...flags], { encoding: 'utf8' });
    return { ok: r.status === 0, text: r.stdout + r.stderr };
  },
  pages = ['agentinvite', 'invite', 'sharing', 'terms', 'message', 'messenger', 'download', 'error404'];

cpSync(join(home, 'server'), join(tool, 'server'), { recursive: true });
let n = 0;
beforeEach(() => {
  rmSync(build, { recursive: true, force: true });
  put(build, {
    'index.html': '<script type="module" src="./assets/start-1.js"></script>',
    'assets/start-1.js': 'one',
    'page.js': 'page',
    'manifest.webmanifest': '{}',
  });
  server = join(temp, `server${++n}`);
  app = join(server, 'meshcentral-web/public/next');
  views = join(server, 'meshcentral-web/views');
  put(server, {
    'meshcentral-data/config.json': '{"domains":{"":{}}}',
    ...Object.fromEntries(pages.map(p => [`node_modules/meshcentral/views/${p}.handlebars`, 'stock'])),
  });
});
after(() => rmSync(temp, { recursive: true, force: true }));

test('installs, updates without leaving old files behind, and removes itself', () => {
  assert.ok(run().ok);
  assert.equal(read(app, 'assets/start-1.js'), 'one');

  rmSync(join(build, 'assets/start-1.js'));
  put(build, { 'index.html': '<script type="module" src="./assets/start-2.js"></script>', 'assets/start-2.js': 'two' });
  assert.ok(run().ok);
  assert.deepEqual(readdirSync(join(app, 'assets')), ['start-2.js']);

  assert.ok(run('--remove').ok);
  assert.equal(existsSync(app), false);
});

test('keeps branding, an edited manifest, and a copy of an edited page', () => {
  assert.ok(run().ok);
  put(app, { 'branding.json': '{"name":"Example"}', 'manifest.webmanifest': '{"name":"Example"}', 'page.js': 'mine' });
  const again = run();
  assert.ok(again.ok, again.text);
  assert.equal(read(app, 'branding.json'), '{"name":"Example"}');
  assert.equal(read(app, 'manifest.webmanifest'), '{"name":"Example"}');
  assert.equal(read(app, 'page.js'), 'page');
  assert.equal(read(app, 'page.js.yours'), 'mine');

  assert.ok(run('--remove').ok);
  assert.equal(read(app, 'branding.json'), '{"name":"Example"}');
  assert.equal(existsSync(join(app, 'index.html')), false);
});

test('never writes over files it did not make', () => {
  put(app, { 'index.html': 'somebody else' });
  const r = run();
  assert.equal(r.ok, false);
  assert.match(r.text, /did not write/);
  assert.equal(read(app, 'index.html'), 'somebody else');
});

test('leaves the files of MeshCentral alone, also with the public pages', () => {
  assert.ok(run('--pages').ok);
  assert.match(read(views, 'agentinvite.handlebars'), /mesh-page/);
  for (const p of pages) assert.equal(read(server, `node_modules/meshcentral/views/${p}.handlebars`), 'stock');
  assert.ok(run('--remove').ok);
  assert.equal(existsSync(join(views, 'agentinvite.handlebars')), false);
});

test('an update brings the public pages along, and asks for a restart only when that is needed', () => {
  assert.match(run().text, /Restart MeshCentral/); // there was no public folder yet
  assert.doesNotMatch(run().text, /Restart/);
  assert.equal(existsSync(views), false);
  assert.match(run('--pages').text, /Restart MeshCentral/);
  assert.doesNotMatch(run().text, /Restart/);

  const page = join(tool, 'server/views/invite.handlebars'),
    old = readFileSync(page, 'utf8');
  writeFileSync(page, old + '<!-- newer -->');
  try {
    assert.match(run().text, /Restart MeshCentral/);
    assert.match(read(views, 'invite.handlebars'), /newer/);
  } finally {
    writeFileSync(page, old);
  }
});

test('knows the layout of the official container', () => {
  cpSync(join(server, 'node_modules/meshcentral'), join(server, 'meshcentral'), { recursive: true });
  rmSync(join(server, 'node_modules'), { recursive: true });
  const r = run('--pages');
  assert.ok(r.ok, r.text);
  assert.ok(existsSync(join(app, 'index.html')));
  assert.match(read(views, 'invite.handlebars'), /mesh-page/);
});

test('refuses a folder without MeshCentral and options it does not know', () => {
  assert.equal(run('--force').ok, false);
  rmSync(join(server, 'node_modules'), { recursive: true });
  const r = run();
  assert.equal(r.ok, false);
  assert.match(r.text, /No MeshCentral found/);
});
