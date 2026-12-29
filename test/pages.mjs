/* Opens every page of the sample version in a browser, on a desktop and on a phone. A page fails when it breaks, is empty, scrolls
   sideways, or asks for anything outside this computer. Then it uses the menu.
     npm run build && npm run test:pages            once before: npx playwright install chromium
     node test/pages.mjs groups                     only one part: pages, menu, groups or seats */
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
    users: ['Users', 'Users'],
    'users-groups': ['Groups', 'Groups'],
    'usergroup-ugrp%2F%2Fstore%2Dleads': ['Store leads', 'Permissions'],
    'usergroup-ugrp%2F%2Fstore%2Dleads-members': ['Store leads', 'Members'],
    'usergroup-ugrp%2F%2Fstore%2Dleads-devices': ['Store leads', 'Device groups'],
    'usergroup-ugrp%2F%2Fstore%2Dleads-settings': ['Store leads', 'Settings'],
    'usergroup-ugrp%2F%2Fwarehouse%2Dleads': ['Warehouse leads'],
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
    is('People', await names('People'), ['Users', 'Groups']);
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

/** A group from its permissions to the people and device groups they count for, and back when somebody changed rights by hand. */
async function groups() {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } }),
    page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => bad.push(`groups: ${e.message}`));
  let at = 'start';
  const go = async h => {
      at = `#${h}`;
      await page.evaluate(x => void (location.hash = x), h);
    },
    button = (name, where = page) => where.getByRole('button', { name, exact: true }),
    toggle = name => page.getByRole('switch', { name, exact: true }),
    tab = name => page.getByRole('tab', { name }),
    dialog = page.getByRole('dialog'),
    row = name => page.getByRole('row', { name }),
    shows = async (what, where) => {
      at = what;
      await where.first().waitFor();
    },
    gone = async (what, where) => {
      at = what;
      await where.first().waitFor({ state: 'detached' });
    },
    pick = async (name, from) => {
      await from.click();
      await page.getByRole('menuitem', { name, exact: true }).click();
    },
    leads = 'usergroup-ugrp%2F%2Fstore%2Dleads';
  try {
    await page.goto(`${home}#users-groups`);
    await shows('what a group allows, in a few words', row(/Store leads/).getByText('Desktop (view only), details'));
    await page.getByLabel('Permission').selectOption({ label: 'Can: registry' });
    await gone('the filter leaves out groups without it', row(/Store leads/));
    await shows('and keeps the others', row(/Service desk/));
    await page.getByLabel('Permission').selectOption({ label: 'Any permission' });
    await page.getByLabel('Search groups').fill('tills');
    await gone('the search looks at the description', row(/Service desk/));
    await page.getByRole('link', { name: 'Store leads' }).click();

    at = 'a switch';
    await toggle('Terminal').click();
    await shows('what is not saved', page.getByText('1 change, for 2 people'));
    await go('users-groups');
    await shows('the list says so', row(/Store leads/).getByText('Not saved yet'));
    await go(leads);
    await shows('it is still there after another page', page.getByText('1 change, for 2 people'));
    await button('Save').click();
    await shows('saved', page.getByText('Saved for 2 people'));
    if (await page.getByText('Some rights are not as the groups say').count())
      bad.push('groups: saving left differences');

    await tab(/^Device groups/).click();
    at = 'a device group for everybody';
    await page.getByRole('checkbox', { name: 'Servers' }).check();
    await button('Save').click();
    await shows('the tab counts it', tab('Device groups 1'));
    await go('group-g4-allowed');
    await shows(
      'the device group knows',
      page.locator('.roles-block', { hasText: 'Store leads' }).getByText('Everybody'),
    );
    await go(`${leads}-devices`);
    await page.getByRole('checkbox', { name: 'Servers' }).uncheck();
    await button('Save').click();
    await shows('and it is taken back', tab('Device groups 0'));

    await go('group-g3-allowed');
    const part = page.locator('.roles-block', { hasText: 'Store leads' });
    await shows('the device group knows the new permission', part.getByText('Desktop, terminal, details'));
    await shows('and the people', part.getByRole('link', { name: 'Eirik Dahl' }));

    await go('group-g1-manage');
    at = 'giving access starts with the desktop and the details';
    await button('Add').click();
    const ticked = await dialog
      .locator('.ticks input:checked')
      .evaluateAll(l => l.map(x => x.parentElement.textContent).join(', '));
    if (
      ticked !==
      'Remote control, See device details, No terminal, No files, No registry, No software list, No Intel AMT, Only their own events'
    )
      bad.push(`groups: giving access starts with ${ticked}`);
    await button('Cancel', dialog).click();

    await go('users');
    await row(/Lena Vos/)
      .getByRole('button', { name: /^Group of Lena Vos/ })
      .click();
    await dialog.getByLabel('Search 3 groups').fill('store');
    await dialog.getByRole('radio', { name: /^Store leads/ }).check();
    await button('Save', dialog).click();
    await shows('somebody is put into a group', page.getByText('Lena Vos is in Store leads now'));
    await pick('Servers', button('Give Lena Vos a device group'));
    await shows('a device group is given', button('Take Servers from Lena Vos'));
    await button('Take Servers from Lena Vos').click();
    await button('Take away', dialog).click();
    await gone('a device group is taken', button('Take Servers from Lena Vos'));

    await button('New account').click();
    at = 'a new account in a group';
    await dialog.getByRole('textbox', { name: 'Username' }).fill('noor');
    await dialog.getByText('Random password').click();
    await button('Create account', dialog).click();
    await shows(
      'no account without a choice',
      dialog.getByText('Choose a group, or one of the entries below the groups.'),
    );
    await dialog.getByLabel(/^Group/).selectOption({ label: 'Store leads' });
    await dialog.getByRole('checkbox', { name: 'Stores' }).check();
    await button('Create account', dialog).click();
    await shows('the account is ready', page.getByText('noor is ready, in the group Store leads'));
    await shows('with its device group', button('Take Stores from noor'));

    await go('group-g3-manage');
    await button('Edit the rights of Eirik Dahl').click();
    await dialog.getByRole('checkbox', { name: 'Run commands' }).check();
    await button('Save', dialog).click();
    await dialog.waitFor({ state: 'detached' });
    await go('users-groups');
    await shows('a change by hand is noticed', page.getByText('Store leads: Eirik Dahl'));
    await button('See and set right').click();
    await button('Set them', dialog).click();
    await shows('and set right', page.getByText('All rights are as the groups say'));
    await gone('nothing differs any more', page.getByText('Some rights are not as the groups say'));

    await button('New group').click();
    at = 'a new group';
    await dialog.getByLabel('Name', { exact: true }).fill('Night shift');
    await dialog.getByRole('radio', { name: /^Support/ }).check();
    await button('Create group', dialog).click();
    await shows('its page opens', page.getByRole('heading', { name: 'Night shift' }));
    if (!(await toggle('Files').isChecked())) bad.push('groups: a new group does not start as chosen');
    await tab(/^Members/).click();
    await button('Add members').click();
    if (await dialog.getByText('Priya Raman').count()) bad.push('groups: people can add themselves');
    await dialog.getByRole('checkbox', { name: /^Sofia Marin.*moves here from Store leads/ }).check();
    await button('Add', dialog).click();
    await shows('somebody moves here', tab('Members 1'));
    await go(`${leads}-members`);
    await gone('and is in one group only', page.getByRole('link', { name: 'Sofia Marin' }));

    await go('usergroup-ugrp%2F%2Fservice%2Ddesk-settings');
    await button('Copy Service desk').click();
    await button('Create group', dialog).click();
    await shows('a copy', page.getByRole('heading', { name: 'Service desk copy' }));
    await shows('with the device groups', tab('Device groups 3'));
    await shows('and nobody in it', tab('Members 0'));
    await tab('Settings').click();
    await button('Delete group').click();
    await button('Delete group', dialog).click();
    await shows('the copy is deleted', page.getByText('Group deleted'));
    await shows('and the list opens', row(/Service desk/));
    if (await row(/Service desk copy/).count()) bad.push('groups: a deleted group is still listed');

    await go('usergroup-ugrp%2F%2Fwarehouse%2Dleads');
    await button('Set permissions').click();
    await button('Set permissions', dialog).click();
    await shows(
      'a group with rights set by hand gets permissions',
      page.getByRole('switch', { name: /^Full administrator/ }),
    );

    await go('usergroup-ugrp%2F%2Fplatform%2Dteam');
    await shows('nobody changes their own rights', page.getByText('You are in this group, and nobody can change'));
    if (await page.getByRole('switch', { name: /^Full administrator/ }).isEnabled())
      bad.push('groups: the own group can be changed');
  } catch (e) {
    bad.push(`groups, ${at}: ${e.message.split('\n')[0]}`);
  }
  await context.close();
}

/** Several people on one Windows device: choosing one, changing over, signing one out. */
async function seats() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }),
    page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => bad.push(`seats: ${e.message}`));
  let at = 'start';
  const button = (name, where = page) => where.getByRole('button', { name, exact: true }),
    shows = async (what, where) => {
      at = what;
      await where.first().waitFor();
    },
    is = (what, got, want) => {
      if (JSON.stringify(got) !== JSON.stringify(want))
        bad.push(`seats, ${what}: ${JSON.stringify(got)} and not ${JSON.stringify(want)}`);
    },
    open = async name => {
      await page.goto(`${home}#devices`);
      await page.getByText(name, { exact: true }).first().click();
      await page.getByRole('tab', { name: /^Desktop/ }).click();
      await button('Connect').click();
    },
    who = button('Whose screen'),
    item = name => page.getByRole('menuitem', { name });
  try {
    await open('SRV-FILES');
    const list = page.getByRole('combobox', { name: 'Whose screen' });
    await list.locator('option:disabled', { hasText: 'noor' }).waitFor({ state: 'attached' });
    is('who can be chosen', await list.locator('option:enabled').allInnerTexts(), [
      'LONDON\\grace, at the device',
      'LONDON\\tomas, through Remote Desktop',
    ]);
    is('chosen at first', await list.locator('option:checked').innerText(), 'LONDON\\grace, at the device');
    await list.selectOption({ label: 'LONDON\\tomas, through Remote Desktop' });
    await button('Connect').click();
    await shows('the chosen one in the bar', who.filter({ hasText: 'tomas' }));

    await who.click();
    await shows('everybody in the menu', item(/noor.*not connected/));
    is('nobody without a screen can be opened', await item(/noor/).isDisabled(), true);
    is('Windows cannot switch in Remote Desktop', await item(/^Switch user/).count(), 0);
    await item(/grace/).click();
    await shows('the other one after changing over', who.filter({ hasText: 'grace' }));

    await who.click();
    await shows('switching in Windows', item(/^Switch user in Windows/));
    await item(/^Sign out/).click();
    await button('Sign out', page.getByRole('dialog')).click();
    await shows('the question again after signing out', list);
    is('the sign-in screen is offered', await list.locator('option:enabled').allInnerTexts(), [
      'Nobody signed in, at the device',
      'LONDON\\tomas, through Remote Desktop',
    ]);

    await open('SRV-DC01');
    await shows('a colleague is there', page.getByText('Already connected: Marcus'));
    await button('Join').click();
    await shows('nobody is named, since the agent does not say', who.filter({ hasText: 'Users' }));
    await who.click();
    await shows('why it cannot be changed', page.getByText('Others are connected too'));
    is('nothing to change to', await item(/tomas/).isDisabled(), true);
  } catch (e) {
    bad.push(`seats, ${at}: ${e.message.split('\n')[0]}`);
  }
  await context.close();
}

const sizes = {
  desktop: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
  phone: { viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true, isMobile: true },
};
const only = process.argv[2],
  parts = {
    menu: () => [menu()],
    groups: () => [groups()],
    seats: () => [seats()],
    pages: () =>
      Object.entries(sizes).flatMap(([name, options]) => [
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
  };
await Promise.all(
  Object.entries(parts)
    .filter(([name]) => !only || name === only)
    .flatMap(([, run]) => run()),
);
await browser.close();
await server.close();
console.log(
  bad.length
    ? bad.join('\n')
    : only && only !== 'pages'
      ? `${only}: nothing wrong.`
      : `${Object.keys(inside).length + outside.length} pages in 2 sizes, nothing wrong.`,
);
process.exit(bad.length ? 1 : 0);
