/* Puts the built interface on a MeshCentral server.
     npm run build:live
     node server/install.mjs /path/to/server              the folder that holds node_modules/meshcentral, or meshcentral in the official container
     node server/install.mjs /path/to/server --pages      also gives invitation, guest, chat and message pages the new design
                                                          (once is enough, later updates bring them along)
     node server/install.mjs /path/to/server --remove     takes everything away again
     … --domain customer                                  for a domain that has its own folder, meshcentral-web-customer/public
   Only files this installer wrote are ever replaced or removed. Your branding.json, your pictures and a manifest you edited stay
   as they are. The server's own files are never changed. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alone, openers, owned, program, stop, webFolders } from './owned.mjs';

const [root, ...flags] = process.argv.slice(2),
  here = dirname(fileURLToPath(import.meta.url)),
  build = join(here, '../dist-live');
const d = flags.indexOf('--domain'),
  domain = d < 0 ? '' : flags.splice(d, 2)[1],
  usage = 'Usage: node server/install.mjs <server folder> [--pages | --remove] [--domain <name>]';
if (
  !root ||
  flags.length > 1 ||
  flags.some(f => f !== '--pages' && f !== '--remove') ||
  (d >= 0 && !/^[\w.-]+$/.test(domain ?? ''))
)
  stop(usage);
if (!program(root))
  stop(
    `No MeshCentral found in ${root}. Give the folder that holds meshcentral-data and node_modules/meshcentral (in the official container /opt/meshcentral).`,
  );
alone(root);
const web = join(root, domain ? `meshcentral-web-${domain}` : 'meshcentral-web'),
  app = join(web, 'public/next'),
  fresh = !existsSync(join(web, 'public'));
if (domain && fresh)
  stop(`${join(web, 'public')} does not exist, so this domain uses the common folder. Run this without --domain.`);
const files = owned(app, n => /^([\w-]+\/)?[\w.-]+$/.test(n));
const views = (...more) => {
  const r = spawnSync(
    process.execPath,
    [join(here, 'views/install.mjs'), root, ...more, ...(domain ? ['--domain', domain] : [])],
    { stdio: 'inherit' },
  );
  if (r.status !== 0)
    stop(r.error ? `The pages could not be done: ${r.error.message}` : 'The pages could not be done.');
};
/** Edited pages and scripts of an older version do not work with the new one, so a new version replaces them and keeps yours beside it. */
const code = name => /\.(html|js|css)$/.test(name);

if (flags.includes('--remove')) {
  views('--remove');
  // Domains without a web folder of their own use the common one.
  const need = webFolders(root)
    .filter(w => (domain ? w.domain === domain || !w.domain : !w.domain || !existsSync(join(w.folder, 'public'))))
    .flatMap(w => openers(w.folder));
  if (need.length && files.known())
    stop(
      `These pages were edited or put there by hand, and they need the interface. So it stays for now:\n  ${need.join('\n  ')}\nMove them away, then run this again.`,
    );
  if (!files.known()) console.log('The interface was not installed.');
  else {
    files.names().forEach(files.state); // Anything unusual ends this before the first file is gone.
    files.sweep();
    const kept = files.names().filter(n => files.drop(n) === 'changed');
    files.done();
    const rest = existsSync(app) ? readdirSync(app) : [];
    console.log(
      rest.length
        ? `Removed the interface. Your own files stay in ${app}:\n  ${[...new Set([...rest, ...kept])].join('\n  ')}`
        : `Removed ${app}.`,
    );
  }
} else {
  if (!existsSync(join(build, 'index.html'))) stop('Run "npm run build:live" first.');
  const all = readdirSync(build, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile())
    .map(f =>
      join(f.parentPath ?? f.path, f.name)
        .slice(build.length + 1)
        .split('\\')
        .join('/'),
    )
    .map(n => [n, readFileSync(join(build, ...n.split('/')))]);
  const states = new Map(all.map(([n]) => [n, files.state(n)])),
    taken = [...states].filter(([n, s]) => s === 'theirs' && code(n)).map(([n]) => n);
  if (taken.length)
    stop(
      `${app} holds files with the same names that this installer did not write:\n  ${taken.join('\n  ')}\nMove them away first.`,
    );
  files.names().forEach(files.state);
  files.sweep();
  // Yours stay in place, except pages and scripts of ours that you changed.
  const kept = all.map(([n]) => n).filter(n => ['theirs', 'changed'].includes(states.get(n)) && !code(n)),
    put = all.filter(([n]) => !kept.includes(n)),
    moved = put.filter(([n]) => states.get(n) === 'changed').map(([n]) => [n, files.aside(n)]);
  // New files first, the page that names them last, and only then the old ones go. Whenever this is cut short, there is a complete interface.
  const turn = n => (n === 'index.html' ? 2 : n.includes('/') ? 0 : 1);
  put.sort(([a], [b]) => turn(a) - turn(b));
  files.plan(put);
  for (const [n, data] of put) files.write(n, data);
  for (const n of files.names()) if (!states.has(n)) files.drop(n);
  files.settle(put);
  console.log(`Installed in ${app}.`);
  if (kept.length) console.log(`Kept your ${kept.join(', ')}.`);
  for (const [n, to] of moved) console.log(`You had changed ${n}. Your copy is now ${to}.`);
  // Pages that were put there before belong to the old version, so an update brings them along. The list holds a fingerprint of each.
  const list = join(web, 'views/mesh-next.json'),
    pages = () => (existsSync(list) ? readFileSync(list, 'utf8') : ''),
    before = pages();
  if (flags.includes('--pages') || before) views();
  console.log(
    `${fresh || pages() !== before ? 'Restart MeshCentral, then open' : 'Open'} https://your-server/${domain ? '…/' : ''}next/`,
  );
}
