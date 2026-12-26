# What the stock interface can do, and where it is here

Written against MeshCentral 1.3.3. Each table goes through one area of the stock interface item by item, says where the item is in this one, and how it was checked.

| Word | Meaning |
| --- | --- |
| Tested | Used in a browser against an unchanged MeshCentral server, with the effect seen on the server or on the device |
| Stand-in, fixture, simulated | The other side was a small program or a record made for the test, because the real thing was not at hand. It proves the messages and the page, not the behaviour of the real thing |
| Sample | Tried with the built-in sample data only |
| Built | Written after the stock code, but not tried, usually with the reason |
| Left out | Not here, with the reason |

"Stock" is the interface that comes with MeshCentral.

What was at hand: unchanged servers (installed with npm, and the official container), Linux devices with an agent, local devices without one, and a Windows Server 2022 for RDP, sign-out, restart, safe mode and the tab Tools. Not at hand: Windows 10 and 11, macOS and Android devices, Intel AMT hardware, a device with several displays, and the outside services for messages.

| Table | What is in it |
| --- | --- |
| [account.md](account.md) | Signing in, second steps, new accounts, lost passwords, session, account settings |
| [list.md](list.md) | Devices list, search, live desktops, map, links to pages, keyboard |
| [device.md](device.md) | Device page: overview, actions, guest links, console, details, software, registry |
| [viewers.md](viewers.md) | Desktop, terminal and files through the agent |
| [direct.md](direct.md) | RDP, VNC, SSH and SFTP in the browser |
| [amt.md](amt.md) | Intel AMT: hardware page, desktop, terminal, power, IDE-R |
| [groups.md](groups.md) | Device groups, access, policies, adding devices |
| [people.md](people.md) | Accounts, user groups, permissions, messages |
| [library.md](library.md) | Server files, recordings and their player, reports, events |
| [server.md](server.md) | Server overview, statistics, console, trace, backup, updates, plugins |
| [public.md](public.md) | Invitation, guest sharing, chat, terms and the other pages without an account |
| [branding.md](branding.md) | Everything the server's `config.json` changes about its looks |

After a MeshCentral update, `node parity/check.mjs /path/to/node_modules/meshcentral` lists messages, addresses, options and settings of the new stock page that this interface never mentions. That a name is found does not prove that it works.
