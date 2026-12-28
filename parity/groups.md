# Parity: device groups and adding devices

Stock source: views/default3.handlebars panels 20 (General) and 21 (Summary) and the functions named below; server side meshuser.js.
Where: the group page is `#group-ID-manage` ("Summary and access"). Dialogs are in src/parts/groups.

## Creating a group

| Item in the stock interface | Here | Checked |
|---|---|---|
| "Add Device Group" link in My Devices and My Account, hidden for accounts with "no new groups" (siteadmin 64) | "New group" on the device list, same rule | tested |
| Refusals before the form: no right, email not verified (serverinfo.emailcheck), two-step sign-in required (features 0x40000) | Explained in the dialog, form hidden | built, not testable here (such accounts did not get past sign-in on the test server) |
| Name (128), description (1024) | Same limits | tested |
| Type: software agent (2) | Yes | tested |
| Type: Intel AMT only (1) | Yes | tested |
| Type: local devices (3), hidden on WAN only servers (features 1) | Yes | tested |
| Type: devices relayed through an agent (103), hidden on LAN only servers (features 2) and without a device you fully control | Yes | tested |
| Type: IP-KVM or power switch (4), only with features2 0x10000 | Yes | tested |
| Type: IP-KVM or power switch relayed through an agent (104) | Yes | tested |
| Relay device list (agent devices with full rights, sorted, with group name) | Yes | tested |
| Model: Raritan Dominion KX III, Web Power Switch 7; hostname, username, password (128) | Yes. All three are required; the stock page only checks that not all are empty and the server then refuses silently | tested: both models are saved, direct and relayed. No such device to connect to |
| createmesh message and its errors | With responseid, the server's reason is shown | tested for creation and for empty fields. A refusal by the server was not provoked |

## Group page, General (panel 20)

| Item in the stock interface | Here | Checked |
|---|---|---|
| Name, click to edit (right 1) | Edit button | tested |
| Description, click to edit | Edit button | tested |
| Type text for all seven kinds, with KVM model | Yes | tested |
| Relay device, click to change (editmesh relayid), "No relay devices available" | Yes | tested |
| IP-KVM hostname and username | Yes | tested |
| Creator, link to the user; creation time | Yes | tested |
| Features summary: auto-remove, hostname sync, prefer --agentName, allow override, record sessions, remove inactive | Yes | tested |
| Features dialog: record sessions (only with devGroupSessionRecording, not for KVM) | Yes | tested |
| Features dialog: sync device name to hostname or port name; turning it on also turns on the two options below it | Yes | tested |
| Features dialog: prefer value of --agentName; allow to override server device name until next connection | Yes | tested: the --agentName value is saved. The override option is built, not run |
| Features dialog: remove device on disconnect (agent and KVM groups) | Yes | tested |
| Features dialog: remove inactive devices after 1 to 2000 days, off while "remove on disconnect" is on | Yes | tested |
| Features dialog: the server's default (autoremoveinactivedevices) as a note | Yes | tested |
| Features hidden for local device groups | Same | tested |
| User consent summary and dialog, seven options, server-wide ones locked on (agent groups) | src/ui/consent.tsx | tested, also with one the server requires |
| Notifications summary and dialog: web, email (features2 0x4000 and verified address), messaging (msghandle and features2 0x2000000); connect, disconnect, Intel AMT events, help requests | Yes, without the box for Intel AMT events: only the one for the whole account has an effect, also in the stock interface, as a table of what by how | tested: the browser column. Email is built, not run. Messaging: built, not testable here (no messaging service) |
| Notifications hidden for local device groups and accounts with locked settings (siteadmin 1024) | Same | tested |
| Invite codes (features 0x1000000, agent groups): enable, codes, agents, installation type, public link; duplicate code refused | Yes | tested |
| Invite codes for people without edit rights: view only | Yes | tested |
| Intel AMT policy (features2 1, types 1 and 2): none, deactivate, simple CCM, simple ACM (features 0x100000), fully automatic | Yes | tested: none, client control and fully automatic, and admin control with a certificate made for the test. The settings are saved; no Intel AMT device to apply them to. "Deactivate" is built, not run |
| Policy options: password random, keep, new with rules; CCM mode; unknown password; CIRA setup (hidden with features 0x400) | Yes. A password may have 32 characters | tested: password, unknown password, CIRA setup are saved. Not applied to a device |
| Notes button (right 1), getNotes and setNotes | Yes, read back after saving | tested |
| Notes panel shown on the page with Markdown (showNotesPanel option) | Left out here: that option is about the device page | left out (device page) |
| Add users: names separated by commas with suggestions, rights | People picker with search, several at once, typed names allowed | tested |
| Add user group | Same picker | tested |
| Hint that people must sign in once first (features 0x80000, LDAP or SSPI) | Yes | built, not testable here (needs LDAP or Windows sign-in) |
| Rights list: all 24 rights, dependencies between them, full administrator only from full administrators | src/ui/rights.tsx. Before an edit that takes away rights the editor does not hold, the dialog names them and asks. Limits that are already set are locked for people without full rights | tested as a limited manager: warning, locked limits, and the stored rights are compared with the chosen ones. Not each of the 24 one by one |
| Guest sharing right hidden when guestdevicesharing is false | Same | tested |
| List of people and user groups, sorted, own entry not editable, links to user and user group pages | Yes | tested |
| Edit rights, remove with confirmation, only as allowed | Yes | tested |
| Dialog with one person's permissions when they cannot be edited | The rights are written out in the list | tested |
| Leave the group | The server refuses it ("Can't remove self", "Can't change self") and the stock page has no button | left out (server refuses) |
| Active device sharing list: device, guest, kind, times, recurring, view only, consent, link, remove | Guest links panel. "End" is only there for people who may use it | tested: name, kind, times, view only, consent, link, end, and a link that had already ended. A repeating link is built, not run |
| "Agent self-share" name for shares made on the device | Yes | built, not testable here (needs the Assistant on Windows) |
| Import (Intel AMT groups, right 1): JSON in simple, MeshCommander or Intel migration tool format | Yes. Devices the server did not add are named | tested with an account that may only edit the group, also while somebody else adds devices |
| Setup (Intel AMT policy set): meshcmd amtconfig command, trusted FQDN list | Yes, for people with "Edit the group" or "Manage devices". The stock group page shows it to everybody who sees the group | tested: same command as the stock page, also in a second domain |
| Add agent, invite, add device buttons, hidden for siteadmin 4096 | "Add devices", one dialog for all kinds. Each way asks for the rights the server wants: agents and invitations need "Edit the group" or "Manage devices" | tested with accounts that have one right each |
| ACM button: setup.bin with old and new MEBx password, bare-metal LAN option | Yes, for people with "Edit the group" or "Manage devices" | tested: the file is made and downloaded. The option for devices without a system: built, not testable here (needs the bare-metal service) |
| Device list of the group with power and system | The "Devices" tab of the same page | tested |
| Download device list, MeshCommander format (Intel AMT groups) | Yes, plus a CSV list for every kind of group | tested, both files |
| Import device list, MeshCommander format, one addamtdevice per device, hidden on WAN only servers | Accounts with "Manage devices" only add a MeshCommander list one by one. With "Edit the group" the whole file goes to the server, which reads the same format | tested with an account that may only manage devices |
| Delete group (full rights) with a confirmation tick | Yes. It says that a deleted group comes back when one of its agents connects again | tested: deleted, and came back when the agent was restarted |
| Group id (in the address bar as gotomesh, and in a commented line) | Shown with a copy button | tested |
| Url arguments viewmode=20 and gotomesh | `#group-ID-manage` | tested |
| Events meshchange, deletemesh, accountchange, deviceShareUpdate update the page | Yes | tested |
| Events of the group | Not on the stock page. Added: recent events of the group and its devices | tested |

## Group page, Summary (panel 21)

| Item in the stock interface | Here | Checked |
|---|---|---|
| Hidden for IP-KVM groups | Same | tested |
| Power states chart and table | Bars with counts | tested |
| Agent types chart and table (types 2 and 3) | Bars with counts | tested |
| Connectivity chart and table: not connected, agent, Intel AMT, both | Bars with counts | tested for agent and not connected. Intel AMT: built, not testable here (no such device) |
| Security chart and table: OK, antivirus, updates, firewall, multiple issues | Bars. The stock table leaves out "multiple issues" by mistake | built, not tried with real Windows devices. Looked at in sample mode |
| Links from security rows to the device list (wsc:ok, noav, noupdate, nofirewall, any) | Every row that the search can express opens the filtered list | tested for the connection rows: the list shows the same number. Security rows: built, not tried with real Windows devices |
| Agent versions | Not on the stock page. Added from the agent's core date | tested |
| "No devices in this device group" | Yes | tested |

## Adding devices with the agent (addAgentToMesh)

| Item in the stock interface | Here | Checked |
|---|---|---|
| Windows x86-32, x86-64, ARM-64 download and address, installation type 0, 2, 1 | Yes | tested: same addresses as the stock page. Not run on Windows |
| PowerShell command, "ask to install or connect", "skip certificate check" | Yes | tested: same commands as the stock page, all option combinations. Not run on Windows |
| Settings file (.msh), only with ?debug=1 | Yes, under "More downloads" | tested: same address as the stock page |
| Linux and BSD command, with and without proxy (features 0x2000), untrusted certificate (0x80000000), BSD note | Yes | tested: same command as the stock page, with and without proxy, and in a second domain with a path. Run in fresh Linux containers, where curl stood in for wget: the device joined. BSD not run |
| Linux, BSD and macOS binary installer: 15 systems, installation type, address and wget command, chmod and quarantine notes | Yes | tested: same addresses and commands as the stock page. The files were not run |
| macOS x86-64, ARM-64, universal | Yes | tested: same addresses as the stock page. Not run on macOS |
| Mobile: QR code and pairing link, Google Play, Amazon, APK; hidden on LAN only servers | Yes, plus the App Store link from the invitation page | tested: same code and addresses as the stock page. No phone to scan with |
| MeshCentral Assistant with five connection types | Yes | tested: same addresses as the stock page. Not run on Windows |
| Windows uninstall, Linux and BSD uninstall, macOS uninstall | Yes | tested: same as the stock page. The Linux command was run and removed the agent. In a container without a service manager it has to run from another folder than the installation did, because the file is in use |
| Login key (?key=) added to every address | Yes | tested |
| Server name fallback to the page's host name | Yes | built, not run |
| Domains with a path of their own (/team/) | Yes | tested: every address and command compared in a second domain, 0 differences |
| Signed and customised agents | The server does this for the same addresses | left to the server, nothing to build |
| MeshCmd: nine systems, action file (p10showMeshCmdDialog), hidden with siteadmin 128 | Yes. The device page has its own for one device (mode 1) | tested: same addresses as the stock page, hidden with siteadmin 128. The version for one device is on the device page |
| MeshCentral Router (p10showMeshRouterDialog) | Left out here: belongs to the direct connections area | left out (other area) |

## Invitations (inviteAgentToMesh)

| Item in the stock interface | Here | Checked |
|---|---|---|
| Link: expiry 1 hour, 8 hours, 1 day, 1 week, 1 month, unlimited | Yes. The stock page's "1 month" sends 5040 hours, which is 30 weeks; here it is 720 hours | tested: a link for 8 hours opens the public page. The other times were not run |
| Link: agents all, Windows, Linux, macOS, Assistant, Android, iOS; installation type | Yes | tested: all systems, and a change of system |
| Link hidden on LAN only servers | Same | tested |
| Copy link | Yes | built, not run (the copy button is the one used for commands) |
| Email (features 64): name, address check, system or link, expiry for links, installation type, message (1024) | Yes | tested: the invitation with a link arrived in a mail folder, with the message as text. The versions for one system were not run |

## Intel AMT and local devices

| Item in the stock interface | Here | Checked |
|---|---|---|
| Add one Intel AMT device: name, hostname, username, password rules, TLS; hidden on WAN only servers | Yes. Username and password are limited to 16 characters, as the server requires | tested: saved on the server, hidden in WAN only mode. No device to connect to |
| Scan: range, sample values, results with version, TLS, activation; select all; add chosen | Yes | tested with a stand-in that answers like Intel AMT |
| Scan message when a range cannot be scanned | Yes | tested |
| Import a file | Yes | tested |
| Local device: name, hostname, Windows (RDP), Linux (SSH, SCP, VNC), macOS (SSH, SCP, VNC) | Yes | tested |

## Dialogs for the device page

| Item in the stock interface | Here | Checked |
|---|---|---|
| Users with rights on one device: add people, add user group, edit, remove (adddeviceuser) | AccessDialog({ deviceId }) | tested with a person. A user group on a device is built, not run |
| Rights 1, 2 and 4 cannot be given on a device, the server refuses them | Not offered | tested |
| "Server files" right on a device | Not offered: server files belong to groups, the right does nothing on a device. An existing one is kept | tested |
| Notifications for one device (changeusernotify) | NotifySettingsDialog({ deviceId }) | tested |

## Beyond the stock interface

The tab "Allowed features" (`#group-ID-allowed`, `src/parts/groups/allowed.tsx`) shows the rights of a group as switches: desktop, terminal, files, registry, software list, run commands, agent console, restart and power. It only sets rights that MeshCentral has. There is nothing new on the server or the agent. People who get their rights from a group with permissions are listed apart, by group: what they may do is set on the page of that group (see [people](people.md)).

Checked on an unchanged server with one Linux agent and accounts with different rights. "Refused" means that the session or command was asked for directly from the server, past the interface, and did not work.

| Feature | Command | Checked |
|---|---|---|
| Table of people and user groups by eight features, each switch saved at once | addmeshuser | tested for people and for a user group: stored, right after a reload, changes by somebody else show up |
| Desktop, terminal, files, registry and software list off | rights 65536, 512, 1024, 4194304, 8388608 | tested one by one: refused when off, open when on. The tabs go away for that person |
| Run commands and agent console off | rights 131072 and 16 | tested: "Access denied" when off, works when on |
| Restart and power off | right 262144 | tested: the request reaches the agent only when on. The test device is a container and cannot restart |
| Access to a single device, with the same switches | adddeviceuser | tested with files: refused on that device, desktop still open |
| "Limit this person" and "Limit this user group": full rights become a list of rights | addmeshuser | tested for both, with the refusals that follow |
| Starting points: look after devices, desktop only, everything on the devices | addmeshuser | all three tested |
| Giving access starts with the desktop and the details, everything else is ticked on purpose | addmeshuser | tested as somebody without full rights, by username: stored as shown |
| Switch for everybody, with a question that names who changes, who is left out and why | addmeshuser, one for each line | tested: full rights and people without remote control stay as they are. An error half way through was not provoked |
| Off through limits that count on every device (removeRights), with a link to them | shown from the account | tested |
| Full rights or a feature through a user group are named in the line, because the switch alone does not help then | shown from the groups | tested |
| What this account may not change is locked, with the reason: itself, full rights, limits it has itself | same rules as the server | tested with an account that may manage people, and with one that may not |
| Notes: terminal, commands and console also reach files and registry; the agent itself always can do everything; an open session goes on; network ports through MeshCentral Router | none | the open session and the ports were tested, the rest is from the source |
| Groups without an agent | none | tested: local devices have three features, stored on the server, without a device to connect to. Intel AMT only and IP-KVM show a sentence instead of the table |

What the server does, version 1.3.3:

- Rights from all ways of access are added up, and so are limits: terminal off in a user group is off for its people even when their own line says on. Run commands, agent console and power are the other way round, one place that gives them is enough. Full rights from any place end every limit except those that count on every device.
- Somebody whose access has a limit can only be taken out of a device group, or off a device, by a person with full rights there. A person with limits on their account never has full rights, not even in a device group they made. They can still take away the single rights. Tested, and the form says so.
- A limit counts for the next session. One that is open goes on.
- Remote control also opens the network ports of a device through MeshCentral Router, whatever is switched off here.
- Somebody who may manage devices can move a device to a group of their own, where they have full rights.
