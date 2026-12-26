# Devices list, desktops wall, map, links and keyboard

Stock sources: views/default3.handlebars (list 5304 to 6660, export 7639 to 7760, sort and search 7830 to 8075, right-click menu 8100 to 8420, map 8440 to 9050, start page 5240 to 5300, keys 5418 to 5560), meshuser.js (nodes, lastconnects, getDeviceDetails, changedevice, endDesktopMultiplex, uicustomevent), meshcore.js (endtunnel, localapp), webserver.js (web state, features).

"tested" means run against a real server with Linux devices, in the browser. Anything seen only in sample mode, or built but not run, says so.

| # | Stock item | Here | Status |
| --- | --- | --- | --- |
| **List** | | | |
| L1 | Columns view, list view, view choice kept (`deviceView`) | List, Cards, Desktops, Map. Same setting, same numbers | tested |
| L2 | Sort: group, power, device, tags, group and tags, last seen, last boot (`sort` 0 to 6) | Same seven, same setting. Column headings sort too. The order by last seen is made again when the server sends the times | tested, the late times with an invented answer |
| L3 | Sections by group, power state, tag, group and tag. A device is listed under each of its tags | Same. Devices without tags get their own section instead of disappearing | tested |
| L4 | Section count, "Intel AMT only", "Relayed devices", "Local devices", "Individual devices" | Same, with how many are online | tested for groups, tags and power. The Intel AMT only, relayed, local and individual sections are built, not testable here (no such devices) |
| L5 | Empty groups listed with their add links | Same, "No devices yet" with Add device in the section menu. In the list and in cards | tested in both views |
| L6 | Fold a section, expand all, collapse all, kept in the browser (`_collapse`), `collapseGroups` server default | Same setting and format, in the list and in cards | tested in both views |
| L7 | Columns: agent type, agent version, description, system, tags, antivirus, updates, firewall, last boot, idle time, links, user, IP address, WAN, LAN, connectivity, AMT host, AMT state, last seen (`_deviceViewSettings.devsCols`) | Same names in the same setting. IP address and WAN hold the same value on the stock page and are one column here. Order can be changed. Extra: needs attention, group, power, battery | tested with what the Linux agent reports. Antivirus, updates, firewall, battery and Intel AMT values only with invented records |
| L8 | IP address links to iplocation.com for public addresses | Left out on purpose | left out (it sends addresses of devices to another company) |
| L9 | Links column: HTTP, HTTPS, RDP, SSH, SCP, server's extra links, only where the system and rights fit | Same rules. The ports of RDP, VNC and SSH are changed with "Change ports" in the device menu and on the device page, not by a right click on the link | tested that HTTP, HTTPS and SSH are offered for the Linux device, and that a changed RDP port is saved and read back. Opening the links is built, not testable here (needs MeshCentral Router). The server's extra links are built, not run |
| L10 | Real names of the systems (`showRealNames`), Ctrl + ` | "Show system names", same setting, same key | tested |
| L11 | Device icon (8 kinds), grey when offline | System icon of this interface plus the kind chosen for the device in its label; dimmed when offline | tested with Linux, the others in sample mode |
| L12 | Marker for star, sessions, help, agent messages, battery | Star, sessions, help and messages in the list and in cards. Battery as a marker in cards, like the columns view of the stock page, and as a column in the list | tested, the battery with invented records |
| L13 | Sessions dialog: desktop, multiplexed desktop, terminal, files, registry, TCP, UDP, guests, busy, count | Same | tested with a desktop session of another person. The other kinds are built, not run with another person |
| L14 | End a session (`endtunnel`, `endDesktopMultiplex`), own sessions or full rights | Same, waits until the device reports it. Registry has no button: the agent ignores that request | tested for a desktop session, which was really cut off. The shared desktop is built, not run |
| L15 | Help requests dialog, dismiss (`localapp` `cancelhelp`) | Same | tested: shown, taken away by the device, and an honest message when nobody answers. A successful dismissal is built, not testable here (needs MeshCentral Assistant on the device) |
| L16 | Agent messages dialog (`sessions.msg`, message numbers, icons) | Same | tested |
| L17 | User column: short name, count, lock mark, long names (features3 0x2) | Same | built, not testable here (nobody is signed in on the test device). Seen in sample mode |
| L18 | Live updates: nodeconnect, devicesessions, changenode, addnode, removenode, nodemeshchange, meshchange, deletemesh, usergroupchange, accountchange with nodeListChange | Same | tested for changed, added, connected and disconnected devices, sessions, and groups added, renamed and removed. Moving devices, user groups and changed rights belong to src/live/backend.ts and were not run here |
| L19 | Scroll to top button (features2 0x08000000) | Same | tested |
| L20 | Empty states: no groups, no devices, nothing matches | Same | tested: no groups, empty group, nothing matches |
| L21 | 3,000 devices | Rows far from view are light | tested: 3.5 s from signing in to the list, scrolling at 60 pictures a second, typing 9 to 147 ms |
| **Search and filter** | | | |
| S1 | Search words user:, u:, ip:, group:, g:, tag:, t:, atag:, a:, os:, amt:, desc:, connectivity:, c:, wsc:, *, !, and, or, comma | Same function, compared by machine. Here ip: also finds the local address, which is what the list shows | tested: 6,000 searches on 400 invented devices, no difference before that addition |
| S2 | Server settings: match both names (features2 0x8000), match group names (0x10000000) | Same | tested in the same comparison |
| S3 | Search kept (`_search`), `filter` in the address, clear button | Same, and links made here carry the text of the search. The address filter is applied once the settings of the account are open | tested, also on a first visit that starts with signing in |
| S4 | Search help | Help beside the box, each example can be clicked | tested |
| S5 | Filter: all, online, sessions, starred, Intel AMT, offline, help requested, tagged, untagged | Same rules, plus needs attention, which follows the rules of the page Health (H1). Local and relayed devices are under online, and also under offline while they have no connection | tested, local devices with invented records |
| S6 | Paging with `maxDeviceView`: page buttons, total, name search on the server after 400 ms | Same. Open devices stay open when the page changes. Until the server has answered, nothing in the list can be used; a failed search says so and can be tried again | tested, the failed search with an invented answer |
| S7 | Match count badge | Count beside the box | tested |
| **Selection and actions** | | | |
| A1 | Check boxes, select all, select none, per section | Check boxes, select all, per section, in the list and in cards, plus Shift for a range. Select all leaves out folded sections. One difference: a device that is folded away, filtered out or on another page is no longer selected, where the stock page keeps it | tested |
| A2 | Group action | `bulkItems` of the device area. What a device cannot do now is greyed out | tested that the menu opens for the selection and greyed out actions stay so. The actions belong to the device area |
| A3 | Export CSV and JSON, with or without details, Intel AMT computerlist.json | Same columns and files. Commas are kept, properly quoted | tested for CSV and JSON, both with and without details. The Intel AMT list only in sample mode, not testable here (no Intel AMT) |
| A4 | Custom buttons and dialogs of the server (`customUI` devicesbarbuttons, dialogs, `uicustomevent`) | Same. Buttons without a rule for the selection are above the list and always work, the others are with the selection | tested, both kinds |
| A5 | Add device, invite, new group, MeshCmd, MeshCentral Router links | Buttons open the dialogs of the group area | tested: New group, and the download and sign-in link of MeshCentral Router. Starting Router is not testable here. The rest belongs to the group area |
| A6 | Opening is blocked until the email is verified or two-step sign-in is set up | Same, with a link to the account page. Links straight to a device wait as well | tested for the email address, by click and by both kinds of link. When a second step is required, the page of the account area comes first (tested) |
| A7 | Shift + click or middle click opens a device in a new tab | Same | tested |
| **Right-click menu** | | | |
| R1 | Information, Desktop, Terminal, Files, Events, Details, Console with their rules; Shift opens a new tab; connects at once | Same rules, also for the buttons in a row and for every way to open a page. Events is only there for devices with Intel AMT, as on the stock page. The events of any device are on its own page | tested, Intel AMT with an invented record |
| R2 | Web-RDP, Web-VNC, Web-SSH | Same rules, own page in a new tab | tested that the pages open for the device. No sign-in to RDP or VNC was done |
| R3 | RDP with MeshCentral Router (Windows only) | Same, and "Change ports" for another RDP port | RDP is built, not tested: it needs the Router program on Windows. Changing the port is tested |
| R4 | Plugins (always hidden) | Left out | left out (the stock page always hides it) |
| R5 | Toggle star, for the selection when there is one, 200 at most | Same, stars are taken away before new ones are added. The server keeps about 26, see note 1 | tested, also seen by the stock page, and with 201 devices. The message of note 1 is built, not run |
| R6 | Multi-Desktop for the selection | "Watch desktops" | tested |
| R7 | Group heading: select all, select none | Same, in the list and in cards. On a folded section it opens the section first | tested |
| R8 | Context menu key | Shift + F10 and the menu key, and a button in the row | tested |
| **Desktops wall** | | | |
| W1 | Only online devices with an agent that has a desktop, with control or view rights; only the selected ones when some are | Same. A wall for a selection stays one: when none of the selected devices is in the list, it shows and connects nothing | tested, the selection with invented devices |
| W2 | Connect one, disconnect one | Same | tested |
| W3 | Connect all, asks above 8; disconnect all; connect automatically, off from 32 devices; hidden by features3 0x1 | Same. Every way to connect more than 8 at once asks first, also automatic connection and Watch desktops. No, or Esc, switches automatic connection off, and so do 32 devices | tested with invented devices |
| W4 | Tile size 0 to 2 (`viewsize`), fixed width view | Same | tested |
| W5 | Quality, scaling, frame rate, encoding (`multidesktopsettings`) | Same entry in the browser (`multidesktopsettings`), so both interfaces use the same settings. Applied to open tiles | tested: settings of the stock page are read and written back, and sent to every open tile. The Linux agent ignores the picture size |
| W6 | Clicking the name opens the device's desktop | Clicking the picture or the name | tested |
| W7 | Devices filtered out are disconnected; leaving disconnects | Same | tested |
| W8 | Input goes to the tile under the mouse | The same after turning on "Mouse and keyboard" above the wall. A frame shows which device has the keyboard, and with the mouse elsewhere none has it. Off at first, so a click opens the full session as before | tested: clicks and keys reach the device under the mouse, and nothing is sent when it is off |
| **Map** | | | |
| M1 | Shown only when the server has geolocation on (features 0x8000) | Same | tested |
| M2 | Position from iploc, wifiloc, gpsloc, userloc, last one wins, IP positions spread a little | Same | tested for places set by hand. Places from the server are built, not testable here (no public address). Seen in sample mode |
| M3 | Marker by kind and state, name on hover, click opens | Marker by kind and state, name on hover. Close markers become one with a number, and a click opens a popup | tested with 300 invented devices, none is lost at any zoom |
| M4 | Right-click a marker: modify, save, remove position, information, desktop, terminal, Intel AMT, zoom in, zoom out | In the popup. Without the street map, zooming in ends at the detail the built-in map has | tested: move, save, coordinates, remove, zoom in and out. Intel AMT is built, not testable here |
| M5 | Right-click the map: refresh, fit, centre here, place node here | Same | tested: place a device, show all devices. Refresh and centre here are built, not run |
| M6 | Place node dialog with group and name filter | Same. Only a device that can be seen in the dialog can be placed, and it is checked again before saving | tested |
| M7 | Filter by group | Same, by id, so groups with the same name stay apart | tested |
| M8 | Search for a place (nominatim.openstreetmap.org) | Countries, coordinates and devices without leaving the server; the outside search has to be turned on | tested, the outside search with answers made up by the check |
| M9 | Street map tiles (openstreetmap.org) | Off until turned on, with a note | tested with pictures made up by the check, also that nothing goes outside before it is turned on |
| M10 | Location dialog of the device page (`p10showNodeLocationDialog`) | `LocationDialog` exported from parts/list | tested, the stock page sees the same place |
| **Links and embedding** | | | |
| D1 | node, viewmode, gotonode (also 96 hex characters), gotodevicename, gotodevicername, gotodeviceip, gotomesh, gotouser, gotougrp | Same. `gotouser` with viewmode 31 opens the events of the person. People of another domain are opened by their full id | tested, another domain with invented accounts |
| D2 | hide: 1 header, 2 top bar, 4 footer, 8 title, 16 left bar, 32 back buttons, with the server's own setting | Same bits on the matching parts | tested |
| D3 | filter | Same | tested |
| D4 | key | Sent on with links and new tabs | tested that it is passed on. No key was set on the server |
| D5 | login, user, pass | Handled by the server on its own page | done by the server's own sign-in, not run |
| D6 | locale, debug, webrtc | See note 2 | `webrtc` and `locale` are built in the device and account areas, not run here. `debug` left out, see note 2 |
| **Devices opened last** | | | |
| O1 | None. The idea comes from [MeshCentral Stylish UI](https://github.com/MeshCentral-org/MeshCentral-Stylish-UI) | Strip at the top with the eight devices opened last. It is kept in this browser, for each account by itself, and is there again after a reload. A click goes back to the page of the device that was open last. The mouse or Shift + arrow key changes the order. One can be closed, or all of them with the button at the end. A device with an open session is never pushed out | tested with sample data in the engines of Chrome, Safari and Firefox, and the reload on a real server |
| **Keyboard** | | | |
| K1 | Typing goes to the search, Backspace, Esc | Same | tested |
| K2 | Shift + Esc resets | Same | tested |
| K3 | Enter opens the focused device | Same, plus arrows, Space, Ctrl + A | tested |
| K4 | No help on the stock page | "?" opens a list | tested |

## Beyond the stock interface

The page Health (`#health-attention`, `#health-programs`). It only uses messages the stock page sends too. "Windows stand-in" is a device record written into the database of the test server by hand (security values, restart reasons, disks, an old agent, last seen 40 days ago). "Server stand-in" is a second one with the values a Windows Server gives. These rows were not tried with real Windows, macOS or Android devices.

| # | Feature | How | Status |
| --- | --- | --- | --- |
| H1 | Needs attention: what is wrong on which device, a tile with a count for each problem, by problem or by device, search, group, sorting | The device records of the list (`wsc`, `lsc`, `av`, `defender`, `pr`, `agent`). Nothing is asked for | tested with two Linux devices, both stand-ins and three accounts with fewer rights |
| H2 | Antivirus off or out of date, firewall off, Windows Update, restart pending with its reason | Agents look every 5 minutes and send what changed. The Windows value `UNKNOWN` counts as not reported, and on a Windows Server the values of Defender decide | firewall tested with a real Linux agent, on a device whose `ufw` was replaced by one that says it is off. The Windows ones with the stand-ins |
| H3 | Help requested, battery low | `sessions.help`, `sessions.battery`, online devices only | sample only |
| H4 | Not seen for more than 30 days | Time of the last connection, which the device list has already (`lastconnects`) | tested with the stand-in |
| H5 | Older agent | The build date in `agent.core`, compared only with agents of the same kind here. An agent that is the only one of its kind counts as not known | tested, the older one is the stand-in |
| H6 | "Check disks": disks more than 90% full, disks without encryption. Four devices at a time, with progress and stop | `msg` with `sysinfo`, then `getsysinfo` once the server says `sysinfohash`. For an offline device the server's copy is shown with its date. Only for accounts that may see details. Recovery keys in the answer are dropped at once | tested: Linux live, the Windows disks and their encryption with the stand-in, a device that does not answer, stop, an account without the right. A recovery key put into the record was nowhere on the page. macOS sizes were only built after the agent's source |
| H7 | Not reported is never shown as healthy | Each tile says how many devices did not report. The devices are listed with the reason | tested |
| H8 | Actions for chosen devices, open a device, CSV | The same actions as in the device list | tested up to the open dialog. The actions themselves are tested in the device list. CSV tested |
| H9 | Find a program on all devices, a group or a tag: program, version, publisher, devices for each version. Also the devices without it, and those that gave no answer with the reason | `software` with `installedapps` (and `installedstoreapps` on Windows, if wanted), four devices at a time, with progress and stop. Lists read in the last 10 minutes are used again for the next name | tested with two Linux devices that had different versions, one that was connected but silent (given up after 60 s), offline devices, an account without the right, CSV, and the way to the software page of the device. Store apps in the sample only |
| H10 | Servers that hand out devices in pages (`maxDeviceView`) | The page says which devices it knows about and has buttons for the other pages | tested with 2 devices to a page |
| H11 | The menu: daily pages, device groups, then People, What happened and Setup. Each part folds, the whole menu collapses, and this browser remembers both for each account. More than eight groups can be searched. A number says how many devices need attention, the same as in the device list and on the page Health; it is left out when the server hands out devices in pages | Rights of the account decide what is in it, as before. Parts without an entry are left out | tested with a full administrator, an account that manages users and one without rights. More than eight groups in sample mode |

## Notes

1. **Stars.** The server drops the whole list of stars once it reaches 2048 characters, which is about 26 devices. This interface keeps the server's list below that, says so once, and keeps the rest in this browser.
2. **locale, debug, webrtc.** `webrtc` is read by the device area and `locale` by the account area, both from the address. `debug` is left out: its output belongs to the stock page's own code.
3. **Addresses.** The stock page rewrites the address while somebody moves around. Here the part after `#` does that, and links made for the stock page still open the right place.
