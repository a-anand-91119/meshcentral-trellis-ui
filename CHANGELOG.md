# Changes

## 0.2.0 (2026-12-26)

- When the interface is the first page of your server, the address bar can show just `https://your-server/`, without `/next/`. Write `"rootRedirect": "/next/index.html"` in `config.json` and restart MeshCentral. Without this change everything stays as it was. See [Make it the first page](https://github.com/a-anand-91119/meshcentral-trellis-ui/blob/main/docs/install.md#make-it-the-first-page).

## 0.1.0 (2026-12-26)

The first version, built for and tested with MeshCentral 1.3.3.

**What is in it**

- Desktop, terminal, files, registry, software, events and details of a device, RDP, VNC and SSH in the browser, Intel AMT, guest links, chat, recordings, reports, users, groups and rights.
- Pages for what MeshCentral can do but hardly shows: Health, Scripts, Alerts, Tools, Sign-ins, allowed features of a device group, features of the server.
- Roles: say once what somebody may do, then give the role to people.
- Branding with a live preview, also for the pages your customers open.
- It can be the first page of your server. MeshCentral's own page stays at `/login?stock=1`.

**Install:** unpack `trellis-for-meshcentral.tar.gz` and run `node server/install.mjs /path/to/server` in its folder. All steps, also for containers, are in the [README](https://github.com/a-anand-91119/meshcentral-trellis-ui#install-it-on-your-server).

**Good to know**

- The words are English only.
- Not tried on real equipment yet: Windows 10 and 11, macOS and Android devices, several displays, Intel AMT hardware, and some ways to sign in, such as Duo or a YubiKey. The [checklists](https://github.com/a-anand-91119/meshcentral-trellis-ui/blob/main/parity/README.md) say for each item how it was tested.
