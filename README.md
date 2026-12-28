# Trellis for MeshCentral

A modern web interface for [MeshCentral](https://github.com/Ylianst/MeshCentral), the self-hosted server for remote control of computers. It is a project of its own, not made or endorsed by the makers of MeshCentral. It runs beside the interface you already have: same server, same accounts, same devices. Nothing of MeshCentral itself is changed, and you can take it away again with one command.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/devices-dark.png" />
  <img src="docs/screenshots/devices.png" alt="The list of devices, in groups, with who is signed in and what needs attention" />
</picture>

## What you get

- **All the daily work.** Desktop, terminal, files, registry, software and events of a device, RDP, VNC and SSH in the browser, Intel AMT, guest links, chat, recordings, reports, users and rights.
- **Groups with permissions.** Make a group, switch on what its members may do, choose its device groups, and add people. The names and the permissions are yours, and it stays easy to use with hundreds of groups.
- **What MeshCentral can do but its own pages hardly show.** The health of all devices on one page, a program found on every device, Windows updates and printers, a script library, alerts for each group, what each person may use, and who is signed in.
- **Your brand.** Name, logo, colours, words and pictures, set in the interface with a live preview. What your `config.json` already sets applies by itself.
- **Pages your customers open.** The invitation, guest, chat and message pages can have the same design.
- **Phones, dark mode, keyboard.** Every page works at 390 pixels, follows the theme of the system, and can be searched with Ctrl + K.

It was built for and tested with **MeshCentral 1.3.3**. The words are English only for now. What is the same, different or missing compared with the stock interface is written down line by line in [parity](parity/README.md), with how each item was tested.

| | |
| --- | --- |
| ![Remote desktop of a Windows computer](docs/screenshots/desktop.png) Desktop | ![Terminal of a Linux server](docs/screenshots/terminal.png) Terminal |
| ![Overview of one device](docs/screenshots/device.png) One device | ![Health of all devices](docs/screenshots/health.png) Health |
| ![The page of one group, with a switch for each permission](docs/screenshots/groups.png) Permissions of a group | ![Features of the server and how to switch them on](docs/screenshots/features.png) Features of the server |
| ![Branding with a live preview](docs/screenshots/branding.png) Your brand | ![The page a customer opens to install the agent](docs/screenshots/invite.png) Invitation |

<p align="center">
  <img src="docs/screenshots/phone-devices.png" alt="The list of devices on a phone" width="280" />
  &nbsp;
  <img src="docs/screenshots/phone-device.png" alt="One device on a phone, in dark mode" width="280" />
</p>

All pictures show invented sample data.

## Try it first

You need [Node.js](https://nodejs.org) 22.18 or newer. Download or clone this repository, open a terminal in its folder, and run:

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:5180>. This is the whole interface with sample data. It talks to no server, so you can click everything.

To try it with your own server, without installing anything there, create a file `.env.live.local` with one line:

```sh
MESH_SERVER=https://mesh.example.com
```

Then run `npm run live`, open <http://127.0.0.1:5181> and sign in with your MeshCentral account. From here on everything is real. The file [.env.live](.env.live) has two more settings, for test servers with a self-signed certificate or without a name of their own.

## Install it on your server

Get the ready-made package of the [newest release](https://github.com/a-anand-91119/meshcentral-trellis-ui/releases/latest):

```sh
curl -LO https://github.com/a-anand-91119/meshcentral-trellis-ui/releases/latest/download/trellis-for-meshcentral.tar.gz
tar -xzf trellis-for-meshcentral.tar.gz
cd trellis-for-meshcentral
```

Or build it yourself in a copy of this repository, with `npm ci` and `npm run build:live`. Both give you the folders `server` and `dist-live`, and the commands below work in either place.

**MeshCentral installed with npm.** Give the folder that holds `node_modules/meshcentral` and `meshcentral-data`:

```sh
node server/install.mjs /path/to/server
```

If they are on another computer, copy the folders `server` and `dist-live` over and run the command there.

**MeshCentral in the official container.** Replace `meshcentral` with the name of your container:

```sh
docker exec meshcentral rm -rf /tmp/trellis-ui
docker exec meshcentral mkdir -p /tmp/trellis-ui
docker cp server meshcentral:/tmp/trellis-ui/
docker cp dist-live meshcentral:/tmp/trellis-ui/
docker exec meshcentral node /tmp/trellis-ui/server/install.mjs /opt/meshcentral
```

The files go to `/opt/meshcentral/meshcentral-web`. Make sure that this folder is a volume of yours, otherwise the interface and your branding are gone when the container is made anew.

Restart MeshCentral when the script says so, which is usually only the first time. This ends open remote sessions.

The new interface is now at `https://your-server/next/`. The stock one stays at `https://your-server/`, until you [make this one the first page](docs/install.md#make-it-the-first-page).

| To | Run |
| --- | --- |
| Update | get the new version, then the same commands again. Your branding and your own files stay |
| Give the pages your customers open the new design | the install command with `--pages`, then restart. Once is enough, updates bring them along |
| Remove everything | the install command with `--remove`, then restart |

More about this, such as several domains, an address of its own and what to do when something is in the way, is in [docs/install.md](docs/install.md).

## Make it yours

Title, logo, texts and colours from your MeshCentral `config.json` are used without any work. To go further, sign in as a full administrator and open **Branding** in the menu, under **Setup**. You see every change at once, only in your browser. **Download file** then gives you one `branding.json`. Put it next to `index.html` in `meshcentral-web/public/next/`, and everybody has it after a reload. The stock interface keeps its own looks.

Everything you can set, and how it fits with `config.json`, is in [docs/branding.md](docs/branding.md).

## Good to know

- **It only does what MeshCentral allows.** There is no plugin, no change to the server and no change to the agent. Accounts and rights are checked by the server, as always.
- **No requests to other websites.** Fonts, icons and the world map are included. The street map of openstreetmap.org is off until somebody turns it on, and says what it sends. One thing is as in MeshCentral itself: for direct connections in the chat, and in remote sessions if you switched them on, browsers ask public servers of Google and Cloudflare for their own address. `webrtcConfig` in the settings of `config.json` names others.
- **Some features are off in MeshCentral until you switch them on**, for example session recording, Slack alerts or email. **Server > Features** lists all of them and shows the exact lines for your `config.json`.
- **People can be limited, the agent cannot.** MeshCentral has no setting that takes the registry, files or terminal away from its agent. A group limits what its members may use everywhere. **Allowed features** on the page of a device group does it for one group.
- **Browsers:** Chrome and Edge 123, Firefox 121, Safari 17.5, or newer.
- **Keep the stock interface.** It is your way in when a new MeshCentral version changes something this one does not know yet.

<details>
<summary><b>For AI agents: install and set up</b></summary>

<br />

Follow this when somebody asks you to install this interface on a MeshCentral server. To work on the code itself, read [AGENTS.md](AGENTS.md).

**Ask first, if you do not know it yet**

1. Where does MeshCentral run, and how: with npm, or in the official container? You need the server folder (it holds `meshcentral-data` and `node_modules/meshcentral`) or the name of the container.
2. May MeshCentral be restarted now? It ends every open remote session.
3. Should the pages that customers open get the new design as well (`--pages`)? If nobody decided that, leave it out and say that it exists.

**Rules**

- Never edit anything in `node_modules/meshcentral`, and do not change `config.json` without being asked. Nothing here needs it, except an additional address (step 5).
- Do not restart without a clear yes.
- Do not delete files the installer refuses to replace. Show them to the person and ask.
- Do not ask for, write down or pass on passwords, login tokens or invitation links. The installation needs none of them.

**Steps**

1. Check the tools and the server. All of it only reads.

   ```sh
   node --version                          # 18.17 or newer to install, 22.18 or newer to build
   ls /path/to/server/meshcentral-data/config.json
   grep '"version"' /path/to/server/node_modules/meshcentral/package.json      # built for 1.3.3
   curl -sk -o /dev/null -w '%{http_code}\n' https://mesh.example.com/         # 200
   ```

   In the container the folder is `/opt/meshcentral`, and MeshCentral itself is in `/opt/meshcentral/meshcentral`. With another version than 1.3.3, say so before you go on.

2. Get the package of the newest release, and compare its checksum.

   ```sh
   at=https://github.com/a-anand-91119/meshcentral-trellis-ui/releases/latest/download
   curl -fLO $at/trellis-for-meshcentral.tar.gz && curl -fLO $at/trellis-for-meshcentral.tar.gz.sha256
   sha256sum -c trellis-for-meshcentral.tar.gz.sha256        # macOS: shasum -a 256 -c
   tar -xzf trellis-for-meshcentral.tar.gz && cd trellis-for-meshcentral && test -f dist-live/index.html && echo ready
   ```

   To build it from the code instead: `npm ci && npm run build:live` in the repository, which needs Node.js 22.18.

3. Install. Run it as the account that owns the server folder, or as root. Expect `Installed in …/meshcentral-web/public/next.`

   ```sh
   node server/install.mjs /path/to/server            # npm
   ```

   For a container, use the `docker` commands under "Install it on your server" above. They work with `podman` too. First make sure that `/opt/meshcentral/meshcentral-web` is a volume the person knows about (`docker inspect -f '{{ json .Mounts }}' <container>`). If it is not, say that the interface will be gone when the container is made anew.

   If the customer pages were decided on, add `--pages`.

4. Restart only if the last line says `Restart MeshCentral, then open …`. Use the way this server is normally restarted (`systemctl restart meshcentral`, `docker restart …`). If the line begins with `Open`, no restart is needed, unless an earlier run asked for one that has not happened yet.

5. Check. All three have to be right:

   ```sh
   at=https://mesh.example.com
   curl -sk $at/next/ | grep -c 'mesh-next'                                    # 1
   start=$(curl -sk $at/next/ | grep -o 'assets/start[^"]*\.js' | head -1)
   curl -sk -o /dev/null -w '%{http_code}\n' "$at/next/$start"                 # 200
   curl -sk -o /dev/null -w '%{http_code}\n' $at/                              # 200, the stock interface is still there
   ```

   Then open `https://mesh.example.com/next/` in a browser, if you have one, and look for the sign-in page without an error message. Leave the signing in to the person. With `--pages`, open `https://mesh.example.com/terms` too: it has to show "Terms of use" in the new design.

**When something is wrong**

| You see | Do this |
| --- | --- |
| 404 at `/next/` | The folder `meshcentral-web/public` is new and MeshCentral was not restarted yet. Or this address belongs to a domain with its own folder: run the installer again with `--domain <name>` |
| "The server does not accept connections from …" on the sign-in page | The address is not the `cert` name of the server. Add the host name to `allowedOrigin` of that domain in `config.json`, for example `"allowedOrigin": ["mesh.example.com", "next.example.com"]`, and restart. Ask first. Do not set it to `true`, which switches the protection off |
| "holds files with the same names that this installer did not write" | Somebody copied files there by hand. Ask, move them away, run it again |
| "Another installation is busy" | Check that no installer is running, then delete the lock file it names |
| Old pages for customers after `--pages` | Restart MeshCentral. It may keep the old ones in memory until then |

**Branding without the interface.** Write `meshcentral-web/public/next/branding.json`. Every field is optional, colours are `#rrggbb`, and mistakes are ignored field by field. All fields are in [src/parts/brand/brand.ts](src/parts/brand/brand.ts).

What stays empty comes from `config.json`: a second title or a welcome text there is still shown, until `tagline` and `signIn.text` replace it. The stock interface at `/` is not changed by this file. If the customer pages are installed, run the install command again afterwards, because the "page not found" page has the name, logo and colour written into it.

```json
{
  "name": "Acme Support",
  "accent": "#0f7b6c",
  "support": { "label": "Help", "url": "https://example.com/help" }
}
```

**Undo.** `node server/install.mjs /path/to/server --remove`, then restart. It takes away exactly the files it wrote. `branding.json` and other files of the owner stay.

**Tell the person at the end:** the address, whether you restarted, whether the customer pages were changed, and the command that removes everything.

</details>

## Take part

Problems and ideas are welcome as issues. [CONTRIBUTING.md](CONTRIBUTING.md) explains the code and the checks. For a security problem, please follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## Licence

[Apache License 2.0](LICENSE). Some files were adapted from MeshCentral, which has the same licence. They say so at the top. [public/NOTICE.txt](public/NOTICE.txt) names everything else that is included. The conveniences that [MeshCentral Stylish UI](https://github.com/MeshCentral-org/MeshCentral-Stylish-UI) adds to the stock interface gave ideas for some of ours, no code was taken.

This project is not affiliated with or endorsed by MeshCentral. Names and logos of others belong to their owners.
