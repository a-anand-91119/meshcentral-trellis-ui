# Server

Stock reference: MeshCentral 1.3.3 `default3.handlebars`, panels 6, 40, 41, 42, 43 and 115, and the server commands of `meshuser.js`, `webserver.js` and `pluginHandler.js`.

"Tested" means done in a browser on a test server, with the effect checked in the server's log, its files or its answers. "Stand-in" means a small program on the same machine played the other side, and the row says which. "Sample" means only tried with the built-in sample data. "Built" means written but not tried on a server.

## Who sees what

| Stock item | Message / setting | Status |
|---|---|---|
| Backup right, restore right, update right, backup and update together | siteadmin 1, 4, 16, 17 | Tested with one account each. The other parts are not offered, and the console stays closed when its address is typed |
| Full administrator only: console, trace, plugins, update agents | siteadmin | Tested |
| Signed in with a login token | features2 0x100 | Tested with a token of a full administrator. The server ignores restart, updates, console and Google Drive from such a sign-in, so they are not offered and the page says why |
| Parts switched off for a domain | domain.myServer | Tested with only backup and trace on, and with everything off |
| `myServer` set to `true` as a whole | domain.myServer | Tested. The server then offers backup, restore and configuration but refuses them. They are not offered, and the page says what to change |
| Server that may not change its own files | features 0x800 | Built. The page then says that it cannot update itself |

## Overview (stock panel 6)

| Stock item | Message | Status |
|---|---|---|
| Accounts, groups, devices, people, sessions, Intel AMT | serverstats, ServerState | Tested |
| Errors with agents, agents connected but not let in, and every other counter | serverstats, AgentErrorCounters and the rest | Tested with an agent of an unknown group. The other reasons only have their wording |
| Processor load, memory | cpuavg, totalmem, availablemem, freemem | Tested. No memory bar where the system does not report free memory, such as macOS |
| Warnings of the server | serverwarnings, console `info` | Tested with an unsafe setting and with none. Other accounts are told that only full administrators see them. The words for "not said yet" were not seen on a server: the answer comes too fast |
| Certificate, fingerprints, folders, Let's Encrypt | serverinfo, console commands | Tested. Let's Encrypt itself was off |
| Schedule and place of the automatic backup | serverconfig | Tested. Read once per visit, because nothing else tells it, and only the schedule is kept. The server does not say when it last made one or whether it went well |

## Backup

| Stock item | Message | Status |
|---|---|---|
| Download, without a password, with your own, with the server's | backup.zip, serverbackuppassword | Tested. The page reads the table of contents of the file, says what is in it, and tries the password on it. It does not check every file in it |
| Server skips the backup and sends an older file | backup.zip, Last-Modified | Tested by taking away the free disk space. The page says that the file is older, and shows the server's reason. Without any older file the reason is shown as an error |
| A password that was not used stays on the server | serverbackuppassword | Tested. The page takes it back, and the next automatic backup did not have it |
| One backup or restore at a time | | Tested in one window and in two windows of one browser. The server has room for one password only, so an automatic backup or somebody else can still take it. The windows say so |
| Restore, with the password of the file or the server's own | restoreserver.ashx | Tested both. The page cannot check the server's own password. An account made after the backup was gone afterwards. The window cannot be closed during the upload |
| Restore with a wrong or incomplete file, or a wrong password | | Tested. Refused in the browser, nothing was sent |
| Upload that breaks off | restoreserver.ashx | Tested by cutting it off in the browser. The reason stays in the window |
| How a restore ended | | The server does not report it. The page says that the server is back and to check the data |
| Back up now | console, autobackup | Tested. Says first which copies go out and which old ones may go. Tells the end also when the window was closed |
| Copy to WebDAV, and removing old copies there | settings.autoBackup.webdav | Tested against a stand-in WebDAV server, with a stand-in for the `webdav` package the server uses. A copy that failed was tested too |
| Copy to S3 | settings.autoBackup.s3 | Built: named in the schedule. Needs an S3 account. Set up in `config.json`, as in the stock interface |
| Google Drive: set up, code, stop | serverBackup, googleDrive | Sample. Needs a Google account |

## Maintenance

| Stock item | Message | Status |
|---|---|---|
| Current, stable and latest version | serverversion | Tested with a stand-in for npm, also with an older stable version and with one the server did not find |
| Version set in the configuration | selfUpdate | Built |
| Version that needs a newer Node.js | serverversion, UpdateOk | Tested with the same stand-in. It cannot be chosen |
| Install a version and restart | serverupdate | Tested with the stand-in: one update that did not install, which the page notices, and one that did. A real new version was not installed |
| Restart | console, resetserver | Tested. The page only says so when the server reports a later start |
| Error log: read, clear | servererrors, serverclearerrorlog | Tested |
| Problems with agents: list, clear, counters | serveragentissues, serverclearagentissues | Tested, also clearing when the list is empty |
| Configuration: read, copy, download | serverconfig | Tested. Passwords and keys are covered by name and by how they look, also in copies. Each can be shown by itself. A test over the server's list of settings found no uncovered one, but a secret under an unknown name and with a plain look would be missed |
| Update agents | updateAgents | Sent to the server. What it does on a device was not checked: the test device had the current agent |

## Statistics (stock panel 40)

| Stock item | Message | Status |
|---|---|---|
| 3 and 8 hours, 1, 7 and 30 days | servertimelinestats | Tested with 30 days of written records. "Live" is new here |
| New measurement while the page is open | event servertimelinestats | Built. It comes every 5 minutes |
| Connections: all 6 | conn | Tested. The two for Intel AMT were zero on the test server |
| Memory: all 4 | mem | Tested |
| Processor | cpu | History only in the sample: with the built-in database (NeDB) the server leaves it out, and the page says so and offers the live numbers |
| Data in and out: agents, web, Intel AMT, 7 kinds of session, shared desktop | traffic | Tested with agents, web, desktop and files. The others are drawn the same way |
| Time the server was off | first | Tested. Shaded, and no line is drawn over it |
| Switching the period quickly | | Tested with answers held back. The page shows the period that was chosen last |
| Choice of server in a cluster | record.s | Tested with written records of two servers. A real cluster needs MongoDB and was not set up |
| Logarithmic scale, download as CSV | | Tested. One file with everything, as in the stock interface, or only what is shown. A table and reading with the pointer or the arrow keys are there as well |

## Console and trace (stock panels 115 and 41)

| Stock item | Message | Status |
|---|---|---|
| Commands, history, copy, download, clear | serverconsole | Tested, also answers that do not name their command. Clear removes the earlier commands too. Tab completion is there as well |
| Choose sources, stop | traceinfo | Tested with all 18 sources the stock page offers |
| Lines, limit, clear, download | trace | Tested. They are collected from the first visit to the Server page on, also while another page is shown. Search, one source only, holding lines back and details are new here |
| Cookies, passwords and keys in the lines | trace | Tested with 583 lines from sign-ins, an entry key and a terminal session. No real cookie, password or token was left in the exported file. The server itself sends them in full to every full administrator |
| `webrelaydata`, `swarm`, `swarmcmd` | | Left out: commented out in the stock page |

## Plugins (stock panels 42 and 43)

Tested with three small plugins made for the test, one of which does not start. No plugin from the internet was used.

| Stock item | Message | Status |
|---|---|---|
| List with state, version and links | plugins | Tested. The links were not opened |
| Add by address, with a warning | addplugin | Tested. An address with http needs an extra yes |
| Turn on, turn off, remove | installplugin, disableplugin, removeplugin | Tested. One that is on is turned off before it is removed. Turning on always gets the newest version, and the page says so |
| Plugin that does not start | console `info` | Tested. The server reports success, the page looks whether it runs and says that it does not |
| New version, update | pluginLatestCheck, installplugin | Tested |
| New version that needs a newer server | meshCentralCompat | Built |
| Go back to an older version | getpluginversions, installplugin | Tested. For a plugin that is off the page says that this turns it on |
| Load one or all again | reloadplugin | Tested |
| Send the new agent core to devices | distributeCore | Sent to the server. The test plugin has no part that runs on a device, so nothing could be seen there |
| Settings page of a plugin | pluginadmin.ashx | Tested, in a frame of its own |
| Tab a plugin adds to a device | stock page, viewmode 19 | Tested. Without a plugin that is on, no stock page is loaded for it. Dialogs of the plugin work in its frame |
| What a plugin adds to other places of the stock page (`goPageEnd`, `onDesktopDisconnect` and similar) | None | Left out: those scripts change the stock page's own elements. They still work there |
| Permissions: default, everywhere, one device group, one device | getpluginpermissions, setpluginpermissions | Tested. All levels were saved and read back, and a rule the page did not touch stayed. Two plugins opened quickly after one another, with answers held back, were not mixed up |
| Who is allowed in the end | checkPluginPermission | Tested. The page and the server's own functions agreed on 75,000 random cases, among them people who cannot see the device group. For accounts it may not read the page says "not known" |
| Rules about device groups and devices as such | meshes, nodes | An existing one stays when others are saved. The server keeps them but does not check them |

## Icons

| Stock item | Message | Status |
|---|---|---|
| Own icons in the sidebar, per browser | customiconupload.ashx | Replaced by the Branding page, "Main pages", which sets them for everyone. See [branding.md](branding.md) |

## Beyond the stock interface

What the server offers but the stock page does not show, or only as a console command. Everything that needs the console is only there for full administrators who are not signed in with a login token.

### Sign-ins (`#server-signins`)

| What | Command or message | Status |
|---|---|---|
| Who is signed in now, from where, with how many windows | console `usersessions` | Tested with several people, one with a space in the name. Looks again every 15 seconds, only while the tab is open and visible. The server does not say which session is this window. It is only named when there is no other |
| Disconnect a person | console `closeusersessions` | Tested, also with a terminal open: the session ended. Their window says that an administrator ended the connection. The sign-in stays valid, so a reload brings them back without a password. The question says so and leads to the lock of the account. Not offered for oneself |
| Addresses refused after wrong passwords, and unblocking | console `badlogins`, `badlogins reset` | Tested with invented addresses through the trusted proxy setting, and with the own address. The server can only empty the whole list. A refused address also keeps out people who are signed in as soon as they reload, administrators included, so the page warns when it is the own one |
| Addresses refused after wrong second steps | console `bad2fa`, `bad2fa reset` | Tested. The server leaves out the address once it is refused, so the page says that it is not named |
| Failed sign-ins of the last 1, 7 or 30 days | report type 3, event `authfail` | Tested. New ones appear by themselves. The report has no sign-ins that ended in "denied" |
| Freeze second steps | console `2falock`, serverinfochange | Tested: set, cleared, after a reload, changed elsewhere, and set by `lock2factor` in the configuration |

### Overview and Statistics

| What | Command or message | Status |
|---|---|---|
| Maintenance mode, with a notice on every tab of the Server page | console `maintenance` | Tested: only full administrators can sign in, through "Sign in as an administrator". Whoever is signed in goes on in this interface, also after a reload. The stock page sends them away on a reload. Ends with a restart |
| Duplicate devices | console `dupagents` | Tested with two containers that share one identity. Below 5 times it is not called a problem, because a short break in the network counts as well. The server only gives names and addresses, so the page does not link to a device |
| Devices that never come back | lastconnects, removedevices | Tested with ages written into the test database: of three that were due two were removed, one that connected while the question was open stayed. The console command `removeinactivedevices` is not used: it cannot only show, and it removes at once in every domain of the server, also what this account does not see. So the page works out the list by the server's rule and removes exactly the devices in it. Only offered when a number of days is set somewhere |
| Data moved since the server started | trafficstats | Tested with agents and web pages. The kinds of remote sessions were only seen in the sample |

### Features (`#server-features`)

| What | Command or message | Status |
|---|---|---|
| 61 features with their state | serverinfo, serverconfig | Tested with everything off, with 54 switched on at once and the rest one by one, and without the right to read the configuration, which gives "Not known". Only names, yes or no and a few numbers are kept of the configuration. "On" and "Off" come from the running server. Where it says nothing about itself the page says "Set" or "Not set", from the file, which counts after the next restart: tested by changing the file without one |
| Asked for in config.json but not running | the two compared | Tested with Telegram and XMPP that could not be reached, and with an incomplete MQTT setting |
| How to switch it on | None, the server cannot write config.json | Every text was put into the test server's config.json as shown, and the server restarted. No connection left the computer, so none of the outside services was used: Slack, Discord, Telegram, Twilio, Duo, YubiKey and the like were only accepted by the server and shown as on where it can tell. Discord was left out of the big run because the server stops when it cannot be reached |
| Company directory, single sign-on | `auth`, `authStrategies` | Stand-in: signed in through a small directory server, and the passwords kept here were refused. For single sign-on only the button on the sign-in page was seen |
| Full control of Intel AMT | `amtAcmActivation` | Tested up to the certificates, with ones made for the test. No computer with Intel AMT |
| Second step for everybody, secret word, known addresses for people and devices | `force2factor`, `loginKey`, `userAllowedIP`, `agentAllowedIP` | Tested: each one kept out whom it should |
| Links to where a feature is set, filter, search, copy | None | Tested, every link and all copy buttons |
