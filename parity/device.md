# Parity: device page and agent tools

Stock source: views/default3.handlebars, panels 10 (General), 15 (Console), 17 (Details), 19 (Plugins), Software and Registry, the device dialogs and the functions named below; server side meshuser.js, meshagent.js, apprelays.js, webserver.js; device side agents/meshcore.js and win-registry-remote.js.
Where: `#device-ID-overview`, `-registry`, `-software`, `-details`, `-console`. Code in src/parts/device and src/live/registry.ts. Desktop, terminal and files are described by their own areas.

How it was checked: a test server (1.3.3) with three Linux devices, one offline device, three local devices without an agent, and accounts with full and with limited rights. "Tested" means used in the browser and the effect seen on the server or on the device.
Where the stock page and the server disagree, this interface follows the server; the section "Where the stock page and the server differ" lists those cases.
**Stand-in** means: tested against a stand-in, not on Windows (or not on a phone). The stand-in speaks the agent protocol and runs MeshCentral's own win-registry-remote.js on a pretend registry. It proves the messages and the page, not the behaviour of a real Windows device.

## Overview: facts

| Item in the stock interface | Here | Checked |
|---|---|---|
| Group, link to the group | Access, Device group | tested |
| Name, click to edit (right 4; not when the group copies the hostname, mesh.flags) | Edit device | tested. The lock by mesh.flags is built, not run |
| Description | Same | tested, markup stays text |
| OS Name (the name in the system, when it differs) | Name in the system | tested |
| Hostname, click to edit (right 4; hidden on WAN only servers except for local devices) | Address, in Edit device | tested, also for a local device |
| Port number and port type (IP-KVM, power switch) | Port | built, not testable here (needs such a device) |
| Device type of a local device (Windows, Linux, macOS) | Operating system | tested, all three |
| Mesh Agent: type, version, "Restricted" | Agent, Agent core, "Runs without administrator rights" | tested. Restricted is built, not run |
| Operating System | Same | tested |
| Intel AMT, ME or SM: version, not activated, CCM, ACM, TLS, credentials missing, wrong or being tried | Connection, Intel AMT | built, not testable here (needs Intel AMT). See amt.md |
| Edit Intel AMT credentials | In the Intel AMT area | see amt.md |
| Agent tag, Intel AMT tag, mail link in the tag | Same | built, not run |
| Windows Security: antivirus, updates, firewall | Security | stand-in |
| Windows Defender: real-time, tamper protection, signature version | Security | stand-in |
| Linux Security; Antivirus list with on, off, out of date | Security | built, not testable here (needs an antivirus on the device) |
| Pending Reboot | Notice at the top, with the reason | stand-in |
| Active users, with the account name (UPN) and "Locked" | Signed in | stand-in. "Nobody" tested on Linux |
| Idle time | Idle for | stand-in |
| User Consent, seven rules (changedevice consent, right 4); the ones the server or group requires are shown and locked on | Access, User consent | tested: stored, a desktop session then waits for the user, and a rule of the group and one of the server show as already required |
| Notifications for this device: connect, disconnect, Intel AMT, help; web, email, messaging | Access, My notifications | tested: the dialog. Saving is described in groups.md |
| Connectivity: agent, CIRA, AMT, relay, MQTT, switch port, IP-KVM port | Reached by | tested: agent, MQTT, and "its address" for local devices. The others are built, not testable here |
| Tags | Same | tested |
| Saved SSH and RDP credentials, forget | Connection, Saved sign-in | see direct.md |
| Relay for: groups that use this device | Relay for | built, not run |
| Power state, last seen | Power, Last seen | tested |
| Battery | Battery | stand-in |
| Star | Star | tested |
| Current sessions of all kinds, "device is busy", end a session | Connected right now | tested, also ending one. Registry sessions have no End: the agent has no way to end them |
| Help request, dismiss it; agent messages | Notices at the top | stand-in, dismissing too |
| Power timeline of seven days; download as CSV (powerlog); hidden for local devices and by hidePowerTimeline | Power, last seven days | tested, also hidden. The bars show each state to the minute |
| Not in the stock page: usage, model, serial number, first seen, public address, recent events | Overview | tested |

## Overview: buttons and links

| Item in the stock interface | Here | Checked |
|---|---|---|
| Actions (power) | Power | see below |
| Notes: anyone who sees the device reads them, right 128 writes; Markdown panel with showNotesPanel | Notes, on the page | tested, also read only, and that scripts in Markdown do not run |
| Log Event (any right on the device) | Add an event | tested, shown under Events. A text too long in its encoded form is refused with a reason |
| Run | Run commands | see below |
| Message (rights 8 and 16384) | Send a message | see below |
| Chat | Chat | tested: opens. The chat itself belongs to another area |
| Chat by push to a phone (pmt=1) | Same button | built, not testable here (needs Firebase) |
| Other chat programs (altmessenging, with its texts for the address) | "Chat with NAME" | tested: the device opened its address, the administrator gets theirs |
| Share (right 524288, not with guestdevicesharing false) | Share with a guest | see below |
| Turn on, Turn off (power switch port) | Power. Turn on waits for the event of the port, because the server sends no answer | built, not testable here (needs a power switch) |
| Remote Control of an IP-KVM port (ipkvm.ashx) | Remote control | built, not testable here (needs an IP-KVM) |
| Own buttons from `customUI` (`devicebuttons`, and those of desktop, terminal and files) | The same buttons with their dialogs, on Overview, Desktop, Terminal and Files. They send the server the same `uicustomevent` | tested: with and without a dialog. Buttons that call a function of `custom.js` do nothing here, because that script is written for the stock page and is not loaded |
| Open a web page on the device (openUrl; full control, not view only) | Open a web address | tested, also a refused address. Stand-in: opened, and a device that could not open it |
| Toast | "Notification" in Send a message | tested |
| Change Group (changeDeviceMesh); rights 1 and 4 on the new group | Move to a group | tested, there and back, several at once with one refused, and an account with only right 4 on the new group |
| Delete Device (removedevices) | Remove | tested, also several at once. A running agent adds itself again, the dialog says so |
| Not in the stock page: uninstall the agent first | Switch in Remove | stand-in. A device whose agent stays connected is not removed, and the result names it |
| Interfaces | Network, in Details | tested |
| Location: from the agent, WiFi, IP address, GPS, set by a person; set and clear (userloc) | Location | tested: coordinates typed, click on the map, clear. Agent, WiFi and GPS are built, not testable here |
| Web-VNC, Web-RDP, Web-SSH | In the desktop and terminal | see direct.md |
| HTTP, HTTPS through the web relay, alternate port | Web page: HTTP, HTTPS; Open a web page | tested: overview link, other port, another machine behind the device, bad host refused. HTTPS opens the same way, not run against an HTTPS page |
| Ports for RDP, VNC and SSH | Connection, Ports | tested |
| MeshCentral Router links: RDP, SSH, SCP | Connection, Router | tested up to the mcrouter:// address (SSH, SCP). The program was not started |
| Router links from the server settings (deviceMeshRouterLinks, extralinks, with tag, group and system filters) | Same | tested, also one limited by a tag, and two links started at once |
| Router with own port, host and local port | MeshCentral Router | tested up to the address |
| Router download, Windows and macOS | Same dialog | tested: both arrive |
| MeshCmd, program for each system and settings file (siteadmin 128 hides it) | MeshCmd | tested: both arrive, the settings are right. The program was not started |
| XTerm link | None | left out: only appears with an address option of the stock page. The terminal here already is that terminal |
| MQTT Login (full rights, features 0x400000) | MQTT sign-in | tested: a client signed in with it |
| Address options gotonode, viewmode | `#device-ID-TAB`; Copy link, Open in a new tab | tested. The old names are handled outside this area |

## Edit device

| Item in the stock interface | Here | Checked |
|---|---|---|
| Name, hostname, description, tags (changedevice) | Same | tested, stored in the database |
| Icon, eight choices | Same, with the server's own pictures when there are any | tested with the built-in signs. Own pictures: built, not run |
| Alternate HTTP and HTTPS port (httpport, httpsport) | Web port, HTTP and HTTPS | tested, a bad port is refused |
| Tags for several devices: add, remove, set, clear | Edit tags | tested |

## Power

| Item in the stock interface | Here | Checked |
|---|---|---|
| Wake-up (right 64), for one and many (wakedevices) | Wake | tested: packets sent by nearby devices. No computer was actually woken |
| Sleep 4, Reset 3, Power off 2 (right 262144) | Same | tested: restart reached the agent. Sleep and power off use the same path, not run. The page says "Asked", the server confirms no more than that |
| Send MQTT Message | Send an MQTT message | tested: received by a client |
| Uninstall Agent (right 32768) | Uninstall the agent. Reported only when the agent stays away; after 30 seconds the page says it is still connected | stand-in, both ways. The Linux devices here have no installed service to remove |
| Intel AMT: power on 302, off 308, reset 310, to BIOS 311 and 312, to PXE 315 and 316 | Several devices: in the list. One device: the Intel AMT part of the dialog | built, not testable here (needs Intel AMT) |
| Intel AMT One Click Recovery | In the Intel AMT area | see amt.md |
| Flash 400, Vibrate 401 with 1, 5 or 10 seconds (Android) | Flash the light, Vibrate | stand-in: the command arrives |

## Run commands

| Item in the stock interface | Here | Checked |
|---|---|---|
| Windows Command Prompt 1, PowerShell 2 (agent types 1 to 4, 42, 43) | Same | stand-in, types 4 and 43 |
| Linux, BSD, macOS shell 3 | Same | tested with output |
| Agent console 4 (rights 8 and 16) | Same. The console is one stream for everyone, so its output is collected for 12 seconds and not called finished | tested |
| Run as agent | Same | tested |
| Run as user, agent if no user; must run as user | Same | tested without a signed-in user: no answer comes, and the dialog says so. Stand-in: "No user logged in" and a failed start show as failed. With a real user: not testable here |
| Text, 65535 characters; empty text refused | Same | tested |
| From a file on this computer; .bat, .ps1, .sh and .agentconsole choose the shell | Same. A file for another shell than the chosen one is refused | tested |
| From a file on the server (cmdpath) | Same, with the server file picker | tested with My files |
| Scripts prepared on the server (preconfiguredScripts), text and file, filtered by system | Commands from: A saved script. The dialog first shows the shell and the devices, then runs | tested, both kinds, also a device that does not fit. The commands that ran are shown. See "Server faults" for the numbering |
| Last choice is remembered (runopt) | Same | tested |
| Results | One result per device, with failures | tested with three devices |

## Messages

| Item in the stock interface | Here | Checked |
|---|---|---|
| Message box with title and duration; alert box; toast (toast, up to 256 devices) | Notification, Message box, Alert box | tested: accepted by the Linux agent and logged. For the boxes the page says that the message reached the device, for a notification only that it was asked. Seeing them on a Windows screen: not testable here |
| Push message to a phone | Push message | built, not testable here (needs Firebase) |
| Open page on many devices | Open a web address | tested |

## Share with a guest

| Item in the stock interface | Here | Checked |
|---|---|---|
| Kinds: desktop, view only, terminal, files, and their combinations, HTTP, HTTPS with port; only what the agent itself can do | All nine | tested: desktop view only, terminal, all three together, HTTP. The others are built, not each one run. Stand-in: an agent without desktop offers neither desktop nor the choice to ask |
| Guest name required | Same | tested |
| Durations 1 minute to 4 days, no end | All sixteen | tested: 5 minutes, 2 hours, no end |
| Start now, between two times, every day, every week (up to 12 hours) | Same | tested: now, two times, weekly. Daily is built, not run |
| User consent: ask, notify, nothing; privacy bar | Same | tested: the stored rules |
| Link, copy, QR code | Same | tested, the link opens |
| List of active shares, remove | Same dialog | tested, also a link that somebody else removed meanwhile |

## Agent actions

| Item in the stock interface | Here | Checked |
|---|---|---|
| Load default core, clear core, recovery core, tiny core (uploadagentcore) | Load the server core, Remove the core, Load the recovery core, Load the tiny core | tested, the core reported by the agent changed |
| Load core from a file on this computer | Load a core from a file, on the main domain only: the server refuses it elsewhere | tested. A second domain was not run |
| Load core from a file on the server | Load a core from a file, File from: The server. The browser reads the file and uploads it, because 1.3.3 never carries out the message for it (the stock dialog says nothing) | tested |
| Update the agent (console agentupdate) | Update the agent | tested up to sending. No newer agent exists here |
| Restart the agent service | Same | stand-in: the command arrives |
| Soft and hard disconnect (agentdisconnect 1, 2) | Disconnect, Drop the connection | tested, the agents came back |
| Shift, Alt, Ctrl click shortcuts on the core button | None | left out: the choices are in the dialog, nothing is hidden behind a key |
| Refresh the details | Refresh details; Look again | tested |
| Upload files to many: folders for Windows and Linux, create folder, overwrite (uploadfilebatch.ashx) | Upload files | tested on Linux: created, kept, replaced. Windows: stand-in, types 4 and 43 |
| Agent errors (agentlog events) | Events | see library.md |
| All of the above for several devices | The same dialogs from the device list. Each lists its devices with group and id, and the ones left out with the reason. Afterwards it lists the ones that failed and why | tested: run, tags, move, message, upload, remove, uninstall, power |

## Console

| Item in the stock interface | Here | Checked |
|---|---|---|
| Commands and answers through the agent (rights 8 and 16); the output stays when leaving the tab | Same, up to 2,000 lines per device | tested |
| Longest command | 65,535 characters, 4,096 through MQTT, 3,000 through push | agent tested, MQTT and push built |
| Through MQTT | Send through: MQTT | tested both ways |
| Through push | Send through: push | built, not testable here (needs Firebase) |
| History with the arrow keys, Esc clears | Same, longer history | tested |
| Not in the stock page: Tab completes a command | Tab | tested |
| Clear, copy, download, core version, Agent action menu | Same | tested |

## Details

| Item in the stock interface | Here | Checked |
|---|---|---|
| Operating system, agent, network, firmware, board, processor, memory, storage, volumes | Same | tested on Linux, with what a container reports. Windows: stand-in |
| Domain state, TPM, BitLocker with recovery password, battery | Same. The password is shown only on request | stand-in |
| Mobile device | Same | built, not testable here (needs a phone) |
| Intel AMT | Same | built, not testable here |
| Processor and memory graphs, temperatures | Usage now | tested. Temperatures: stand-in |
| Copy, download as text and as JSON, refresh | Same | tested |
| Not in the stock page: which part could not be read | Notice above the details | built, not run |

## Software

| Item in the stock interface | Here | Checked |
|---|---|---|
| Tab for every agent except type 46, with remote control and without the "no software" right | Same | tested, also Android type 14 (stand-in) |
| Installed programs: name, version, publisher, date, location | Same | tested on Linux. Windows: stand-in |
| Store apps | Store apps switch | stand-in |
| Uninstall, for full rights | Same, asks first and shows the outcome. One removal per device at a time | stand-in: success, failure, program without an uninstaller |
| Uninstall a Store app | Same. Lists every app the device will remove, because it goes by a part of the name, and needs a tick when there is more than one | stand-in: two apps with one name, and an app that could not be removed |
| Search, refresh | Same, and a CSV file | tested |

## Registry (Windows)

Every row is tested against a stand-in. Renaming values and editing REG_MULTI_SZ are also tested on a real Windows device.

| Item in the stock interface | Here | Checked |
|---|---|---|
| Tab for Windows agents only, right 8, hidden by the "no registry" right (4194304) | Same | stand-in |
| Connect, disconnect, time | Same | stand-in |
| Five hives, tree of keys, long lists in parts | Same | stand-in, 620 keys |
| Path field, go to a key, one up, refresh | Same, short names such as HKLM work | stand-in |
| Values: name, type, data, default value | Same | stand-in |
| New value: REG_SZ, EXPAND_SZ, MULTI_SZ, DWORD, QWORD, BINARY; number as decimal or hexadecimal | Same | stand-in, all six; wrong data refused |
| Edit a value; types that cannot be edited are read only | Same. REG_MULTI_SZ is read from an export of the key first, because the agent's list loses letters such as ü | stand-in; REG_MULTI_SZ on Windows |
| Rename a value; the default value cannot be renamed | Same. The value is copied under the new name, compared, and only then removed under the old one | stand-in; on Windows |
| Delete one or several values | Same, asks first | stand-in |
| New key, rename key, delete key with everything below; hives cannot be deleted | Same | stand-in |
| Export as .reg | Same | stand-in |
| Reason when the device refuses | Same | stand-in |

## Processes and services

| Item in the stock interface | Here | Checked |
|---|---|---|
| Details of a process (psinfo) | Click on its name | stand-in, also a late answer about another process. An answer that cannot be read is reported as such. On Linux the agent has nothing to add, and the dialog says so |
| Details of a service; start, stop, restart | Info button. Stop and restart ask first, and the page waits until the service has the new state | stand-in, also a late answer about another service |

## Plugins

| Item in the stock interface | Here | Checked |
|---|---|---|
| Tabs added by plugins (panel 19) | One tab each on the device page | tested in the sample version only. The live hook is described in server.md |

## Rights

| Account | Seen | Checked |
|---|---|---|
| View only desktop, chat | Overview, Desktop, Events. No edit, share, power, message or run | tested |
| Remote control without files, with chat, wake and remote commands | Overview, Desktop, Terminal, Software, Events, and Registry on Windows. Run works, without the agent console as a shell | tested |
| No rights on the device | Overview and Events, nothing to press except the link | tested |
| A tab the account may not open, by address | Falls back to Overview | tested |

## Long device lists (maxDeviceView)

| Item in the stock interface | Here | Checked |
|---|---|---|
| The server sends no events about devices outside the current page of the list | An open device page is read again when it is opened and before every action. When the group, the rights or the connection have changed, the action stops once and says so | tested: renamed, moved and removed from elsewhere, changed here, agent uninstalled (stand-in) |

## Where the stock page and the server differ

| Matter | Stock page | Server | Here |
|---|---|---|---|
| Edit user consent | link with right 1 | needs right 4 | right 4 |
| Move to a group | asks for right 4 on the new group | also needs right 1 there | both |
| Message with view only and chat | hidden | allowed | offered |
| Web address with view only | offered | refused | hidden |
| HTTP and HTTPS links for guests | only with full rights | allowed with the share right | offered with the share right |
| Windows shells for agent types 21, 22 and 34 | offered | refused | not offered |
| Batch upload to agent types 42 and 43 | folder is not used | counted as not Windows | the Windows folder is sent in the field the server reads |
| Load a core from a file outside the main domain | offered | refused | hidden |

## Beyond the stock interface

The agent can do these things, but the stock interface has no page for them. They are asked for in the agent console, so an account needs remote control and the agent console right. The answers are text for people: `src/parts/device/answers.ts` reads them, written for MeshCentral 1.3.3. Every question adds a line to the events of the device, so answers are kept until someone asks again.

What a shell on the device prints is printed into the same console, for everybody, and the server does not mark which answer belongs to which question. So every answer has to have the exact form of that answer, "no errors" has to be said twice, and a change is read back. Tested with foreign output in between.

"Known answers" means tested in the browser with the exact texts that `agents/meshcore.js` writes, because most of it cannot be provoked on a real device. Updates, printers, people, network and Windows settings were also opened on a real Windows Server 2022. "Agent" means tested with a real agent on Linux.

| Item | Agent command | Checked |
|---|---|---|
| Tools > Updates: waiting, installed, history, with links to the articles | `winupdates`, `winupdatesinstalled`, `winupdateshistory` | known answers, also none, an error and a search in a long list |
| Tools > Printers: state, faults, waiting jobs, address, printers of one person | `printers`, then `args` to mark the end: without printers there is no answer | known answers |
| Tools > People: everyone with a session, sign out | agent console `users`, because message `userSessions` leaves out people who went away without signing out. The agent has no name for those, so Windows is asked with `quser`. Then `logoff` as a command. `power 1` of the agent would end the session of the service instead | known answers, taken from a real Windows Server 2022: signed out, list read again, no names |
| Tools > Network: cards, addresses, speed, name servers | `netinfo`, `dnsinfo` | agent, known answers |
| Wi-Fi networks nearby, when there is a Wi-Fi card | `scanwifi`. It never says that it is done, so it is heard for 12 seconds | known answers |
| Domain controllers | `domaininfo` | known answers |
| Wake something nearby by its network address | `wakeonlan` | agent |
| Windows settings: Remote Desktop port, where permission prompts show up, drawing of program windows | `rdpport`, `uac`, `wpfhwacceleration` | known answers, also with nobody signed in |
| Restart in safe mode and back | `safemode`, read back before the restart | tried on a real Windows Server 2022, agent of 1.3.3: the setting is made, read back and undone, and Windows starts in safe mode. There the network works and the agent runs, but it never gets past signing in to the server, so the device stays offline until somebody undoes it at its screen. The dialog says so and asks for a confirmation |
| Agent log | `errorlog` | agent |
| Power: hibernate | agent console `power 5`. The server answers `poweraction` 5 with "ok" and drops it | tested: refused by a real Windows Server 2022 where it is turned off, passed on by a Linux agent. Not tried on a computer that can do it |
| Power: lock the screen | `lock`, which gives no answer | agent took it, no screen there |
| Power: turn the screen off and on | `display sleep`, `display awake` | known answers |
| Open a file or folder on the screen, also on several devices | `openfile` | agent: refused with nobody signed in. Known answers: asked. The agent only says that it started the program for opening things, so the page says "asked", not "opened" |
| The console shows what the page asked by itself | | agent |

Left to the Console tab: commands for looking into the agent itself (`dbget`, `coredump`, `fdsnapshot`, `timerinfo`, `eval` and so on), `cs` (newer Windows versions ignore that setting), `privacybar` (forgotten when the agent restarts), `taskbar`, and `assistant install` (MeshCentral only downloads the program and does not install it yet).

## Server faults found on the way

- "Load core from a server file" (uploadagentcore, type custom): the server checks for an error the wrong way round and drops the request without an answer.
- The `webrelay` message always answers "WebRelay Disabled" unless relayDNS is set. The page address is therefore built the way the stock page does it.
- Batch upload: the agent creates only the last folder of a path. The dialog says so.
- Router and web relay addresses in the content security policy are written as host:port:port when the server name has a port. Browsers ignore that entry and log a warning.
- Saved scripts: the server leaves faulty entries out of the list it sends (for example a name over 32 characters), but counts them when a script is started. Another script can then run. The dialog says so next to the script and shows the commands that ran. When the shell of what ran is not the shell of the chosen script, it is reported as failed. Repair the entry in the server settings to be safe.
- Store apps: the device removes every app with the given text in its name, for all users.
- Power and notifications: the server answers "ok" before it looks at the devices. Uninstall, loading a core and push messages get no answer at all.
- removedevices and changeDeviceMesh do not name the device in their answer, so each device gets its own request.
- A guest link that is already gone: the server first answers as if it had been removed, with an empty record.
- Asking for one device (`nodes` with an id) makes the server forget which page of a long list is open. The page is asked for again afterwards.
- Registry: the agent's own rename empties binary values and garbles REG_MULTI_SZ, so it is not used for values. Its list also loses letters such as ü in REG_MULTI_SZ.
