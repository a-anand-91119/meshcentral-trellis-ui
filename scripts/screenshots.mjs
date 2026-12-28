/* Takes the pictures in docs/screenshots from the sample version, so there is never a real device, person or address in them.
     npm run build && npm run screenshots            once before: npx playwright install chromium */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const root = join(import.meta.dirname, '..'),
  out = join(root, 'docs/screenshots'),
  server = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0, strictPort: false } }),
  home = server.resolvedUrls.local[0],
  browser = await chromium.launch(),
  wide = { viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5 },
  phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
mkdirSync(out, { recursive: true });

const connect = p => p.getByRole('button', { name: 'Connect', exact: true }).first().click(),
  type = async p => {
    await connect(p);
    for (const line of ['uname -a', 'uptime', 'df -h', 'top']) {
      await p.waitForTimeout(400);
      await p.keyboard.type(line);
      await p.keyboard.press('Enter');
    }
  },
  disks = async p => {
    await p.getByRole('button', { name: 'Check disks' }).click();
    await p.getByText('Checking disks').waitFor({ state: 'visible' });
    await p.getByText('Checking disks').waitFor({ state: 'hidden' });
  },
  brand = async p => {
    await p.getByLabel(/^Name/).first().fill('Acme Support');
    await p.getByRole('button', { name: 'Colour #' }).nth(2).click();
  };
/** Name of the picture, size, colours, address, and what has to be done there first. */
const pictures = [
  ['devices', wide, 'light', '#devices'],
  ['devices-dark', wide, 'dark', '#devices'],
  ['desktop', wide, 'light', '#device-n1-desktop', connect],
  ['terminal', wide, 'dark', '#device-n20-terminal', type],
  ['health', wide, 'light', '#health', disks],
  ['device', wide, 'light', '#device-n1-overview'],
  ['groups', wide, 'light', '#usergroup-ugrp%2F%2Fservice%2Ddesk'],
  ['features', wide, 'light', '#server-features'],
  ['branding', wide, 'light', '#branding', brand],
  ['invite', wide, 'light', '?page=invite'],
  ['phone-devices', phone, 'light', '#devices'],
  ['phone-device', phone, 'dark', '#device-n1-overview'],
];
const only = process.argv.slice(2);
await Promise.all(
  pictures
    .filter(([name]) => !only.length || only.includes(name))
    .map(async ([name, size, colorScheme, address, first]) => {
      const context = await browser.newContext({ ...size, colorScheme, locale: 'en-GB', timezoneId: 'Europe/London' }),
        page = await context.newPage();
      await page.goto(home + address);
      await page.waitForTimeout(1500);
      await first?.(page);
      await page.waitForTimeout(2500);
      await page.screenshot({ path: join(out, `${name}.png`) });
      await context.close();
    }),
);
await browser.close();
await server.close();
process.exit();
