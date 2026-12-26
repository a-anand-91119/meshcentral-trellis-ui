# More about installing

The short version is in the [README](../README.md#install-it-on-your-server).

## What the script does

`node server/install.mjs <server folder>` copies the built interface to `meshcentral-web/public/next/`. MeshCentral serves that folder by itself, as it does with any file of yours in `meshcentral-web/public`. Nothing in `node_modules/meshcentral` or `meshcentral-data` is touched.

The script remembers which files it wrote, in `mesh-next.json` beside them, and only replaces or removes those:

- Your `branding.json`, your pictures and an edited `manifest.webmanifest` stay.
- If you changed a page or a script of the interface, your copy is kept beside the new one as `<name>.yours`.
- Pages and scripts with the same names that it did not write stop the installation before anything is changed. Other files with such a name are kept.
- New files go first and old ones last, so an update that is cut short leaves a working interface.

MeshCentral has to be restarted when `meshcentral-web/public` did not exist before, and when the pages for your customers changed. A normal update needs no restart. The last line of the script says which it is.

## Without the script

Copy the contents of `dist-live` to `meshcentral-web/public/next/`. The folder `meshcentral-web` sits next to `meshcentral-data`. For an update, empty the folder `next/assets` first, and keep your `branding.json`.

## Pages your customers open

Invitation links, invitation codes, guest links and chat windows open pages that MeshCentral draws itself. To give them the new design:

```sh
node server/install.mjs /path/to/server --pages
```

Then restart the server. This puts the files of `server/views` into `meshcentral-web/views`, for every language the server has. A page you edited there yourself is left as it is. Later updates bring the pages along, also without `--pages`.

Run the command again after you changed `branding.json`, because the "page not found" page has your name, logo and colour written into it.

To get only MeshCentral's own pages back and keep the interface, run `node server/views/install.mjs /path/to/server --remove` and restart.

## Make it the first page

After the installation the interface is at `/next/`, and the main address opens the stock one. To open this one at the main address, add two settings to the domain in `config.json` and restart:

```json
"domains": {
  "": {
    "rootRedirect": "/next/index.html",
    "customFiles": { "trellis": { "js": ["../next/first.js"], "scope": ["all"] } }
  }
}
```

- `rootRedirect` sends the main address to the interface. What stands after the `?` comes along, so links to a device in old emails still work. In a domain with a name, write `/<name>/next/index.html`. The `index.html` tells the interface that it was opened from the main address, and the address bar then shows just `https://your-server/`. With `/next/` alone it shows `https://your-server/next/`. The files stay in the folder `next` either way, because MeshCentral only answers its main address with its own page or with such a redirect.
- `customFiles` sends `/login`, which browsers remember from the stock interface, to the main address. If you have `customFiles` already, add this entry to yours. Leave this setting out if you want to keep the stock interface at `/login`.

Agents, invitations, guest links and chats have addresses of their own and do not change.

The stock interface is still there as your way in when something is wrong: `https://your-server/login?stock=1`. To go back, take both settings out and restart. Do that before you remove the interface, or the main address leads nowhere.

## An address of its own

The interface is at `/next/` of every address your server has. If you want one just for it, such as `next.example.com`:

1. Point the name at the same server and add it to the certificate.
2. List all names in `config.json`, in the domain they belong to, and restart. Without this the server refuses the connection, and the sign-in page says so.

   ```json
   "domains": {
     "": { "allowedOrigin": ["mesh.example.com", "next.example.com"] }
   }
   ```

3. Open `https://next.example.com/next/`. If you have a reverse proxy, it can send `/` there.

To use the interface only there, write that address into [`branding.json`](branding.md#the-file):

```json
{ "address": "https://next.example.com" }
```

Whoever opens `/next/` at another address of the server is then sent to the same page at this one. The stock interface and the pages your customers open stay where they are.

People sign in to each address separately. Agents and invitation links go on using the main address, the `cert` name in `config.json`.

## Several domains on one server

All domains share the common folder, and each gets the looks from its own part of `config.json`. The interface is at `https://your-server/<domain>/next/`.

A domain that has its own folder (`meshcentral-web-<name>/public`) does not see the common one. Run the command once more for it, with `--domain <name>`. That is also the way to give a domain its own `branding.json`.

## After a MeshCentral update

The interface stays where it is, as long as `meshcentral-web` does. In a container that folder has to be a volume (`/opt/meshcentral/meshcentral-web`), otherwise it is gone when the container is made anew. To see whether the new version can say or do something this interface does not know yet:

```sh
node parity/check.mjs /path/to/server/node_modules/meshcentral
```
