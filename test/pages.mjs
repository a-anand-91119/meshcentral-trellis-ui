/* Opens every page of the sample version in a browser, on a desktop and on a phone. A page fails when it breaks, is empty, scrolls
   sideways, or asks for anything outside this computer. Then it uses the menu.
     npm run build && npm run test:pages            once before: npx playwright install chromium */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const root = join(import.meta.dirname, '..');
if (!existsSync(join(root, 'dist/index.html'))) {
  console.error('Run "npm run build" first.');
  process.exit(2);
}
/* An address nobody knows shows the list of devices, so each one comes with words that only its own page has: headline, then open tab. */
const inside = {
    login: ['Sign in'],
    'guest-n1': ['HQ-RECEPTION'],
    devices: ['Devices'],
    health: ['Health', 'Needs attention'],
    'health-programs': ['Health', 'Find a program'],
    scripts: ['Scripts', 'Scripts'],
    'scripts-texts': ['Scripts', 'Texts'],
    alerts: ['Alerts'],
    events: ['Events'],
    files: ['Files'],
    users: ['Users', 'People'],
    'users-groups': ['User groups', 'User groups'],
    'user-priya': ['Priya Raman', 'Overview'],
    'user-priya-access': ['Priya Raman', 'Access'],
    recordings: ['Recordings'],
    'player-r1': ['HQ-RECEPTION'],
    reports: ['Reports'],
    server: ['Server', 'Overview'],
    'server-stats': ['Server', 'Statistics'],
    'server-features': ['Server', 'Features'],
    'server-signins': ['Server', 'Sign-ins'],
    'server-console': ['Server', 'Console'],
    'server-trace': ['Server', 'Trace'],
    'server-plugins': ['Server', 'Plugins'],
    account: ['Priya Raman'],
    branding: ['Branding'],
    'group-g1-manage': ['Head office', 'Summary and access'],
    'group-g1-allowed': ['Head office', 'Allowed features'],
    ...Object.fromEntries(
      Object.entries({
        overview: 'Overview',
        desktop: 'Desktop',
        terminal: 'Terminal',
        files: 'Files',
        registry: 'Registry',
        software: 'Software',
        details: 'Details',
        events: 'Events',
        amt: 'Intel AMT',
        console: 'Console',
        tools: 'Tools',
        updates: 'Tools',
        printers: 'Tools',
        people: 'Tools',
        network: 'Tools',
        windows: 'Tools',
        agentlog: 'Tools',
      }).map(([tab, label]) => [`device-n1-${tab}`, ['HQ-RECEPTION', label]]),
    ),
  },
  outside = 'invite code guest messenger terms message download notfound'.split(' ');

const server = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0, strictPort: false } }),
  home = server.resolvedUrls.local[0],
  browser = await chromium.launch(),
  bad = [];

async function look(name, options, work) {
  const context = await browser.newContext(options),
    page = await context.newPage();
  page.setDefaultTimeout(5000);
  let at = '';
  const say = text => bad.push(`${name}, ${at}: ${text}`);
  page.on('pageerror', e => say(e.message));
  page.on('console', m => m.type() === 'error' && say(m.text()));
  await page.route(
    url => !url.href.startsWith(home) && !/^(data|blob):/.test(url.href),
    r => {
      say(`asked for ${r.request().url()}`);
      return r.abort();
    },
  );
  /** Parts of the interface load when they are first opened, so the words may take a moment. */
  const wait = (where, problem) =>
    where
      .filter({ visible: true })
      .first()
      .waitFor()
      .catch(() => say(problem));
  const check = async words => {
    await page.waitForFunction(() => (document.querySelector('#root')?.innerText.trim().length ?? 0) > 20);
    const [title, tab] = words ?? [];
    if (title) await wait(page.getByText(title), `no "${title}"`);
    if (tab) await wait(page.locator('[role=tab][aria-selected=true]', { hasText: tab }), `"${tab}" is not open`);
    await page.waitForTimeout(150);
    if (await page.getByText('This page ran into a problem').count()) say('the page broke');
    // Pages scroll inside ".body", so the document itself is never too wide.
    const wide = await page.evaluate(() =>
      Math.max(
        document.documentElement.scrollWidth - innerWidth,
        ...[...document.querySelectorAll('.body')].map(e => e.scrollWidth - e.clientWidth),
      ),
    );
    if (wide > 0) say(`${wide} px wider than the window`);
  };
  for (const [next, open, words] of work(page)) {
    at = next;
    try {
      await open();
      await check(words);
    } catch (e) {
      say(e.message.split('\n')[0]);
    }
  }
  await context.close();
}

/** What the menu shows, what it remembers, and that its number is the one on the pages. */
async function menu() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }),
    page = await context.newPage();
  page.setDefaultTimeout(5000);
  const is = (what, got, want) => {
      if (JSON.stringify(got) !== JSON.stringify(want))
        bad.push(`menu, ${what}: ${JSON.stringify(got)} and not ${JSON.stringify(want)}`);
    },
    side = page.locator('.side'),
    names = part => side.getByRole('navigation', { name: part }).locator('a > span').allInnerTexts(),
    here = async want => {
      await side
        .locator(`[aria-current=page][href='${want}']`)
        .waitFor()
        .catch(() => undefined);
      return side.locator('[aria-current=page]').getAttribute('href');
    },
    fold = part => side.getByRole('button', { name: part, exact: true }).click();
  try {
    await page.goto(home);
    await side.getByRole('link', { name: /^Health/ }).waitFor();
    is('daily pages', await names('Main'), ['Devices', 'Health', 'Scripts', 'Files']);
    is('People', await names('People'), ['Users', 'User groups']);
    is('What happened', await names('What happened'), ['Events', 'Recordings', 'Reports']);
    is('Setup', await names('Setup'), ['Alerts', 'Branding', 'Server']);
    is('groups', (await names('Device groups')).length, 5);

    const count = await side.locator('.side-count').innerText();
    await page.getByText(`${count} need attention`).click();
    await page.getByText(`${count} of 25`, { exact: true }).waitFor();
    await page.evaluate(() => void (location.hash = 'health'));
    is('number on the page Health', await page.locator('.health-tile b').first().innerText(), count);

    for (const [address, entry] of [
      ['device-n1-overview', '#devices'],
      ['usergroup-1', '#users-groups'],
      ['player-r1', '#recordings'],
      ['group-g2', '#group-g2'],
      ['server-trace', '#server'],
    ]) {
      await page.evaluate(h => void (location.hash = h), address);
      is(`entry of #${address}`, await here(entry), entry);
    }
    const [entry, middle] = [
      await side.locator('[aria-current=page]').boundingBox(),
      await side.locator('.side-mid').boundingBox(),
    ];
    is('the open entry is in view', entry.y + entry.height <= middle.y + middle.height, true);

    await fold('Setup');
    await fold('People');
    await page.reload();
    await side.getByRole('link', { name: 'Events' }).waitFor();
    is('a folded part keeps the open page', await names('Setup'), ['Server']);
    is('a folded part stays folded', await names('People'), []);

    await page.getByRole('button', { name: 'Collapse menu' }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Expand menu' }).waitFor();
    is('collapsed it still has every page', await side.locator('.side-mid a').count(), 17);
    await side.getByRole('link', { name: 'Users' }).click();
    is('a click in the collapsed menu', await here('#users'), '#users');
  } catch (e) {
    bad.push(`menu: ${e.message.split('\n')[0]}`);
  }
  await context.close();
}

const sizes = {
  desktop: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
  phone: { viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true, isMobile: true },
};
await Promise.all([
  menu(),
  ...Object.entries(sizes).flatMap(([name, options]) => [
    look(name, options, page => [
      ['start', () => page.goto(home)],
      ...Object.entries(inside).map(([r, words]) => [
        `#${r}`,
        () => page.evaluate(h => void (location.hash = h), r),
        words,
      ]),
    ]),
    look(name, options, page => outside.map(p => [`?page=${p}`, () => page.goto(`${home}?page=${p}`)])),
  ]),
]);
await browser.close();
await server.close();
console.log(
  bad.length ? bad.join('\n') : `${Object.keys(inside).length + outside.length} pages in 2 sizes, nothing wrong.`,
);
process.exit(bad.length ? 1 : 0);
