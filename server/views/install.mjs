/* Puts the drop-in views on a MeshCentral server, so its own addresses (agentinvite, sharing, messenger…) open the new pages.
     node install.mjs /path/to/server            the folder that holds node_modules/meshcentral, or meshcentral in the official container
     node install.mjs /path/to/server --remove   back to the original pages
     … --domain customer                         only for a domain that has its own folder, meshcentral-web-customer
   The interface itself must already be in meshcentral-web/public/next. Restart the server afterwards.
   Browsers set to another language get "<page>_<language>" files first, so every language the server has is covered too. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alone as only, owned, program, stop, webFolders } from '../owned.mjs';

const args = process.argv.slice(2),
  d = args.indexOf('--domain'),
  domain = d < 0 ? '' : args.splice(d, 2)[1],
  [root, flag] = args,
  here = dirname(fileURLToPath(import.meta.url)),
  stock = join(program(root ?? '') ?? '', 'views');
if (
  !root ||
  !program(root) ||
  args.length > 2 ||
  (flag && flag !== '--remove') ||
  (d >= 0 && !/^[\w.-]+$/.test(domain ?? ''))
)
  stop(
    `Usage: node install.mjs <server folder> [--remove] [--domain <name>]${root && program(root) ? '' : `\nNo MeshCentral found in ${root ?? 'the given folder'}.`}`,
  );
const alongside = !!process.env.MESH_NEXT; // started by ../install.mjs, which says itself what to do next
only(root);
const web = join(root, domain ? `meshcentral-web-${domain}` : 'meshcentral-web'),
  views = join(web, 'views'),
  app = join(web, 'public/next');
if (flag !== '--remove' && !existsSync(join(app, 'page.js')))
  stop('Install the interface first: node server/install.mjs <server folder>');
// A domain with its own public folder does not see the common one, but it does use the common pages. They would stay empty there.
const alone =
  flag === '--remove' || domain
    ? []
    : webFolders(root).filter(
        w => w.domain && existsSync(join(w.folder, 'public')) && !existsSync(join(w.folder, 'public/next/page.js')),
      );
if (alone.length)
  stop(
    `The new pages were not put in place. They would stay empty for ${alone.map(w => w.domain).join(', ')}, which ${alone.length > 1 ? 'have their own public folders' : 'has its own public folder'}. Put the interface there first:\n${alone.map(w => `  node server/install.mjs ${root} --domain ${w.domain}`).join('\n')}`,
  );

/** The "not found" page may load nothing, so your name, logo and colour are written into it. */
function branded(html) {
  const read = f => {
      try {
        return JSON.parse(readFileSync(f, 'utf8'));
      } catch {
        return {};
      }
    },
    part = (o, k) => Object.entries(o ?? {}).find(([n]) => n.toLowerCase() === k)?.[1];
  // The title and title picture in config.json come from the server itself. Its colour has to be looked up.
  const b = read(join(app, 'branding.json'));
  b.accent ??= part(
    part(part(part(read(join(root, 'meshcentral-data/config.json')), 'domains'), domain.toLowerCase()), 'pwa'),
    'themecolor',
  );
  const safe = s => String(s).replace(/[&<>"'{}]/g, c => `&#${c.charCodeAt(0)};`),
    own = typeof b.logo === 'string' && /^[\w./-]+$/.test(b.logo) && !b.logo.startsWith('//');
  if (typeof b.accent === 'string' && /^#[0-9a-f]{6}$/i.test(b.accent)) {
    const [r, g, l] = [1, 3, 5].map(i => parseInt(b.accent.slice(i, i + 2), 16)),
      ink = (r * 299 + g * 587 + l * 114) / 1000 > 150 ? '#141618' : '#fff';
    html = html.replace(/--accent: #\w+; --on-accent: #\w+;/g, `--accent: ${b.accent}; --on-accent: ${ink};`);
  }
  const head = own
    ? `<img src="${b.logo.startsWith('/') ? '' : '{{{domainurl}}}next/'}${b.logo}" alt="${safe(b.name ?? '')}" />`
    : b.name
      ? safe(b.name)
      : null;
  return head ? html.replace(/<header>.*?<\/header>/, () => `<header>${head}</header>`) : html;
}
const files = owned(views, n => /^(translations\/)?[\w.-]+\.handlebars$/.test(n)),
  languages = existsSync(join(stock, 'translations')) ? readdirSync(join(stock, 'translations')) : [];
let kept = [];
if (flag === '--remove') {
  const all = files.names();
  all.forEach(files.state);
  files.sweep();
  kept = all.filter(n => files.drop(n) === 'changed');
  if (all.length) {
    files.done();
    console.log(`Removed ${all.length - kept.length} files from ${views}. Restart the server.`);
  }
} else {
  const all = [];
  for (const f of readdirSync(here).filter(f => f.endsWith('.handlebars'))) {
    const page = f.slice(0, -11),
      raw = readFileSync(join(here, f), 'utf8'),
      html = /content="notfound"/.test(raw) ? branded(raw) : raw;
    // "minify" in config.json makes the server look for these names.
    for (const n of [page, `${page}-min`]) {
      all.push([`${n}.handlebars`, html]);
      for (const t of languages) if (t.startsWith(`${n}_`)) all.push([`translations/${t}`, html]);
    }
  }
  const put = all.filter(([n]) => {
    const s = files.state(n);
    if (s === 'none' || s === 'ours') return true;
    kept.push(n);
    return false;
  });
  files.names().forEach(files.state);
  files.sweep();
  files.plan(put);
  for (const [n, html] of put) files.write(n, html);
  for (const n of files.names()) if (!all.some(([x]) => x === n)) files.drop(n);
  files.settle(put);
  console.log(`Installed ${put.length} files in ${views}.${alongside ? '' : ' Restart the server.'}`);
}
// One page has a file for every language, so the list can be over a hundred long.
const rest = kept.length > 12 ? kept.length - 10 : 0;
if (kept.length)
  console.log(
    `Left alone, because they were changed or made by somebody else:\n  ${kept.slice(0, rest ? 10 : kept.length).join('\n  ')}${rest ? `\n  and ${rest} more in ${views}` : ''}${flag === '--remove' ? '' : '\nTo get the new version of one, move your copy away and run this again.'}`,
  );
