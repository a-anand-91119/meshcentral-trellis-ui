/* Lists what the stock interface of a MeshCentral version can say, open and react to, and which of it this interface never mentions.
   Useful after a MeshCentral update:  node parity/check.mjs /path/to/node_modules/meshcentral
   A name that is found is not proof that it works. The tables in this folder say how each item was tested. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const home = join(dirname(fileURLToPath(import.meta.url)), '..'),
  server = process.argv[2];
if (!server) {
  console.error('Usage: node parity/check.mjs <folder of the meshcentral package>');
  process.exit(2);
}
const walk = dir =>
  readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const read = f => readFileSync(f, 'utf8'),
  all = (text, re) => new Set([...text.matchAll(re)].map(m => m[1]));
const page = read(join(server, 'views/default3.handlebars')),
  own = walk(join(home, 'src'))
    .filter(f => /\.tsx?$/.test(f))
    .map(read)
    .join('\n');
const words = new Set(own.match(/\w+/g)),
  name = `['"](\\w+)['"]`;
/* Sent another way here, or belongs to the stock layout only. */
const known = {
  adduserbatch: 'each account is created and confirmed by itself',
  serviceStart: 'built as "service" + action',
  serviceStop: 'the same',
  serviceRestart: 'the same',
  doughnut: 'chart library',
  userGroup: 'search result type',
  'amtimport.ashx': 'commented out in the stock page',
  'devicefile.ashx': 'files come through the open session',
  'uploadnodefile.ashx': 'unused form in the stock page',
  'customiconupload.ashx': 'menu pictures are part of branding.json',
  'customicondelete.ashx': 'the same',
  'sshterminalrelay.ashx': 'address is put together in parts/direct',
  'sshfilesrelay.ashx': 'the same',
  customIcons: 'menu pictures are part of branding.json',
  _ReportSettings: 'the last report is kept under a name of its own',
  _curPluginPage: 'the open tab is part of the address',
  _usersViewSettings: 'kept under a name of its own',
  devFilterSelect: 'the same',
  editorEncoding: 'found out for each file',
  editorLineBreak: 'the same',
};
for (const k of ['uiMode', 'uiViewMode', 'webPageFullScreen', 'webPageStackMenu', 'footerBar', 'lastThemes'])
  known[k] = 'layout of the stock page';
const report = (title, found, has) => {
  const missing = [...found].filter(x => !has(x)).sort(),
    open = missing.filter(x => !known[x]);
  console.log(`${title}: ${found.size}, ${open.length ? `not found: ${open.join(', ')}` : 'all accounted for'}`);
  for (const x of missing.filter(x => known[x])) console.log(`    ${x}: ${known[x]}`);
  return open.length;
};
const bits = n => new Set([...page.matchAll(new RegExp(`\\b${n}\\s*&\\s*(0x[0-9a-f]+)`, 'gi'))].map(m => Number(m[1])));
let open = report('Messages it sends', all(page, new RegExp(`\\baction['"]?\\s*:\\s*${name}`, 'g')), x => words.has(x));
open += report('Kinds of device messages', all(page, new RegExp(`\\btype['"]?\\s*:\\s*${name}`, 'g')), x =>
  words.has(x),
);
open += report('Server addresses', all(page, /([\w-]+\.ashx)/g), x => own.includes(x));
open += report('Address options', all(page, /\b(?:urlargs|args)\.(\w+)/g), x => words.has(x));
open += report(
  'Stored settings',
  all(page, /(?:get|put)store\(['"](\w+)['"]/g),
  x => words.has(x) || words.has('_' + x),
);
for (const n of ['features', 'features2', 'features3'])
  console.log(`Switches in ${n}: ${[...bits(n)].map(b => '0x' + b.toString(16)).join(' ')}`);
/* src/parts/device/answers.ts and toolbox.ts read what the agent prints for people. These are the texts they look for. */
const core = read(join(server, 'agents/meshcore.js')),
  texts = [
    'Pending Updates (',
    'No pending updates.',
    'Installed Updates (',
    'No installed updates found.',
    'Update History (',
    'No update history found.',
    'win-updates error: ',
    ' queued]',
    ' [User/AD-GPO]',
    ' (source: ',
    'DNS Servers: ',
    'wifiScanner: ',
    'End of results...',
    'Domain Controller: No results',
    'There is already an outstanding Domain Controller Query',
    'Sending wake-on-lan on ',
    'Current: ',
    ', NextBoot: ',
    'SAFE_MODE_NETWORK',
    'safemode not supported',
    'UAC mode: ',
    'UAC mode changed to: ',
    'Unable to change UAC',
    'Current RDP Port Set To: ',
    'RDP Port Set To ',
    'WPF Hardware Acceleration: ',
    'Setting Display To ',
    "'Success.'",
    "'Failed.'",
    'Command returned an exception error: ',
    'Unknown command ',
  ];
const gone = texts.filter(t => !core.includes(t) && !core.includes(t.replaceAll('"', '\\"')));
open += gone.length;
console.log(
  `Texts of the agent console: ${texts.length}, ${gone.length ? `not found: ${gone.map(t => JSON.stringify(t)).join(', ')}` : 'all still there'}`,
);
process.exitCode = open ? 1 : 0;
