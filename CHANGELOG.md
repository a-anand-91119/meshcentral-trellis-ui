# Changes

## 0.4.0 (2026-12-29)

- Several people on one Windows device: before it connects, the desktop asks whose screen you want. It chooses the one at the device by itself.
- The new user menu in the bar of the desktop shows who is signed in, and changes over to somebody else during a session. People who went away without signing out are listed, but Windows has no screen to show for them. "Switch user in Windows" is the way to them.
- The person whose screen you see can be signed out from the same menu. Then the desktop asks again whose screen you want.
- When somebody else is connected already, the desktop says so before you join. MeshCentral shows everybody the same screen of a device, so a choice would change nothing.
- When a Windows device does not say who is signed in, the desktop tells you and waits for "Connect anyway". Before, it connected without a word. Very old agents never say it.

Changing over and signing out were tried with sample data only, not on a real Windows device yet.

## 0.3.0 (2026-12-28)

- Roles and user groups are one thing now: groups. A group has permissions, members and device groups, each on its own tab. The roles you made are groups with the same permissions and people. Nothing changes on the server.
- The page Groups is a list with one line for each group, to search and to filter by permission and device group. The table with a column for each role is gone.
- Everybody is in one group with permissions. Who is added to another one leaves the first, and the page says so before.
- A group can be made a full administrator, or stop being one, on its page. It can be copied with its permissions and device groups.
- The page Users opens at once with hundreds of groups. Before, it could stand still.
- In the CSV and JSON of all accounts, the field `role` is called `group`.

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
