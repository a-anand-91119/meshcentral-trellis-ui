# Branding from the MeshCentral settings

Source: https://docs.meshcentral.com/meshcentral/customization/ and `meshcentral-config-schema.json` of 1.3.3. "Applies by itself" means: set it in `config.json`, and this interface shows it without any further step. `branding.json` replaces only what it sets.

| Setting | In this interface | Checked |
| --- | --- | --- |
| `title` | Name in the menu, browser tab, sign-in and public pages | applies by itself, tested |
| `title2` | Small words after the name, where no logo replaces it (as in the standard interface), placeholders filled in by the server | applies by itself, tested |
| `titlePicture` | Logo. A white one gets a dark plate in the light theme, a dark one a white plate in the dark theme | applies by itself, tested |
| `titleHtml` | Its first picture becomes the logo. Other markup is written for the standard page's bar and is left out | applies by itself, tested |
| `loginPicture` | Logo of the sign-in page. Shown with every `siteStyle` | applies by itself, tested |
| `welcomeText` | Above the sign-in form. Bold, links and line breaks are kept, nothing in it can run | applies by itself, tested |
| `welcomePicture` | Beside the sign-in form on wide screens | applies by itself, tested |
| `welcomePictureFullScreen` | The picture fills the sign-in page | applies by itself, tested |
| `siteStyle` | Left out: it chooses between the standard page's layouts, this interface has one | |
| `nightMode` 1 and 2 | Forces the dark or light theme and removes the choice from the menu. The server does not tell its sign-in page, so the very first visit follows the computer; after that it is remembered | applies by itself after sign-in, both tested |
| `footer` | At the bottom of the menu | applies by itself, tested |
| `loginfooter` | Under the sign-in form | applies by itself, tested |
| `hide` | See parity/list.md | |
| `meshMessengerTitle`, `meshMessengerPicture` | Chat window, see parity/public.md | |
| `pwaLogo` | Icon in the menu, browser tab and on a phone's home screen | applies by itself, tested |
| `pwa.icons` | Icon in the menu and browser tab. The home screen icon comes from `manifest.webmanifest`, which a browser only accepts as a fixed file, so change it there | menu and tab by themselves, home screen by hand |
| `pwa.themeColor` | Accent colour, lightened or darkened where text would be hard to read | applies by itself, tested |
| `pwa.name` and the rest of `pwa` | Left out: they belong to the standard interface's app. This one has `manifest.webmanifest` | |
| `customUI` | Buttons of the device list, desktop, terminal and files, see parity/list.md and parity/viewers.md | |
| `customFiles`, `custom.css`, `custom.js`, `themePack` | Left out: written for the standard page's structure, scripts as well as styles. Use "Extra styles" on the Branding page | |
| `agentCustomization`, `assistantCustomization`, `androidCustomization` | The server builds the programs, so installers from this interface carry them. The invitation page's own words are on the Branding page | see parity/public.md |
| `consentMessages`, `notificationMessages`, `desktopPrivacyBarText` | Shown by the agent on the device, unchanged | |
| `terms.txt` | Terms page, see parity/public.md | |
| `server.png` in meshcentral-data | Picture on the server page | see parity/server.md |
| `meshcentral-web/public/images/icons256-N-1.png` | Device pictures in place of the system's sign | applies by itself, see parity/list.md |
| `meshcentral-web/public/favicon.ico` | Icon, when no `pwaLogo` is set | applies by itself |
| `meshcentral-web/views` | Overrides of the standard pages do not affect this interface | |
| Own sidebar icons ("Customize UI" in the stock menu: upload or address per icon, up to 10 MB, kept in that one browser) | Names, headings and pictures of the main pages on the Branding page. They are part of `branding.json`, so everyone sees them | for everyone instead of one browser |
| Several domains | Each domain's own settings apply at its address, for example `/customer/next/`. What is remembered in the browser is kept apart for each | tested with two domains with different names, pictures, footers and themes, and a new account in the second. Also a separate `branding.json` for the second, with its own copy of the interface in `meshcentral-web-<domain>/public/next/` |
