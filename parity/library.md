# Files, recordings, reports, events, scripts

Source: MeshCentral 1.3.3 default3.handlebars panels 3, 5, 52, 60, d3 picker, eventsMessageId, eventsShortMessageId; player.handlebars; meshuser.js files/fileoperation/events/recordings/report; webserver.js uploadfile.ashx/downloadfile.ashx/userfiles/recordings.ashx.

"Built" means written but not tried on a server, unless the section "What was tested" below says otherwise.

| Area | Stock item / control / message | Implementation | Verification |
| --- | --- | --- | --- |
| Files | Root, My Files, each accessible device group's files | Native files.filetree; server-derived names and paths | Tested |
| Files | Folder navigation, up, breadcrumbs | Shared FileManager | Tested |
| Files | Name, size, modification date | Native n/s/d fields | Tested |
| Files | Sort name, size, date; reverse order | Shared FileManager | Tested |
| Files | Select one, select all, selected count and bytes | Shared FileManager | Tested |
| Files | Quota used, maximum, remaining | Source recursively sums file sizes; quota meter | Built |
| Files | New folder dialog, filename validation | fileoperation/createfolder, verify returned tree | Tested |
| Files | Rename dialog | fileoperation/rename, verify new and old paths | Tested |
| Files | Delete files and folders, recursive option and confirmation | FileManager destructive confirmation; recursive delete | Tested |
| Files | Upload picker, multi-file, overwrite confirmation | FileManager + multipart uploadfile.ashx | Tested |
| Files | Drag/drop, upload progress, failure reason | XMLHttpRequest progress and read-back size check | Tested |
| Files | Download selected files | downloadfile.ashx?link= native path | Tested |
| Files | Cut, copy, paste across folders | fileoperation move/copy with scpath/path/names | Tested |
| Files | Clipboard count, clear clipboard | Shared FileManager clipboard | Built |
| Files | View/edit small text, wrap, line endings, save | fileoperation get/set; UTF-8; 200 KB limit; byte-safe encoding and content read-back | Tested |
| Files | Public folder, display/copy public URL, ?download=1 | publicLink returns native userfiles URL only in own Public tree | Tested |
| Files | Live files changes | Server transforms updatefiles dispatch into files response; subscribe ignores own refreshes | Tested |
| Files | Site right 8 and feature disable bit 8 | Permission and feature guard; server restricts roots | Tested |
| Files | fileoperation get/set response tag | Unique tag identifies short-file replies | Built |
| Picker | ServerFilePicker ext restriction, folders, up, selection | Returns native full server path for command/core/device uploads | Tested on a page made for the test |
| Picker | Local/server mode | Caller supplies local upload mode; exported picker supplies server mode | Built |
| Recordings | List read error 1 / database error 2 | Clear server-derived failures | Built |
| Recordings | Device, group, users, protocol, start, duration, size, presence | Native recording event records, details dialog | Tested |
| Recordings | Protocol 1/2/5/6/8/9/100/101/200, additional web protocols | Plain-English protocol labels | Built |
| Recordings | Device and user links | Native node/user route keys | Tested |
| Recordings | Present / missing on server | Presence tag; play/download disabled when missing | Tested |
| Recordings | Metadata dialog, multiplex flag | Readable recording metadata retained; internal identifiers omitted from display | Tested |
| Recordings | Refresh, 1000 stock limit | Configurable 100/1000/5000/all limit | Tested |
| Recordings | Filter, sort, page, multi-select | Search, protocol, sort, 50-row pages, selected downloads | Tested |
| Recordings | Download, open player | recordings.ashx?file= and own player route | Tested |
| Recordings | Delete | No recording delete operation exists in this unchanged server or stock panel | Left out: requires server API change |
| Recordings | Running recordings | Unavailable from the unchanged server listing | Left out: recording events are listed after the session closes; a missing duration is displayed as Unknown, not invented live state |
| Recordings | Live refresh | Debounced event subscription | Tested |
| Recordings | Site recordings right 512 | Guard and server enforcement | Tested |
| Player | Server and local .mcrec sources | Native download and file picker/drop | Tested |
| Player | Header magic/version, block type/flags/size/time | Own big-endian parser; 64-bit timestamps; bounds validation | Tested |
| Player | MCRec/MCNDX trailer, extra metadata/index | Validates trailer/index pointer; merges index metadata; indexes all blocks | Tested |
| Player | Desktop JPEG/PNG/WebP, resize, cursor | Runtime server agent-desktop decoder on own canvas | Tested: real desktop tiles and resize; PNG/WebP/cursor variants not separately recorded |
| Player | Terminal | xterm; binary output; termsize/options | Tested |
| Player | User shell, PowerShell, SSH | Same display, other protocol numbers | Built, not testable here: the test device is Linux, and the server does not record SSH sessions opened from the web page |
| Player | AMT redirection handshake and midstream KVM | Runtime server amt-desktop/zlib decoders | Built, not testable here: no AMT hardware |
| Player | File session commands, directory responses, upload/download control | Timed plain-English command/response log | Tested |
| Player | RDP / messenger / other unsupported protocols | Clearly labelled compatible-server-player fallback | Left out of native decoder: stock player has no RDP decoder to reuse |
| Player | Play, pause, restart, +/-10 seconds | Own transport controls | Tested |
| Player | Seek/index | Rebuilds decoder state by replaying blocks to requested time | Tested |
| Player | 0.25/0.5/1/2/4/10 speed; skip idle | Own animation clock; skip gaps >5 seconds | Built |
| Player | Metadata: user, time, node, addresses, device | Native metadata fields | Tested |
| Player | Screenshot and full screen | Canvas PNG download and browser fullscreen | Built |
| Player | Broken/truncated/unknown files | Explicit parser errors and decode errors | Tested |
| Player | WebM conversion | Own canvas MediaRecorder export at normal speed; video only | Tested |
| Player | Branding/themes/phone | Existing player shell, own controls and scoped CSS | Tested |
| Reports | Remote sessions / user traffic / user sign-ins / database | Native report type 1/2/3/4 | Tested |
| Reports | Database full-admin restriction | Hidden unless full administrator | Tested |
| Reports | Group by user/device/day | type-specific options; groupBy 1/2/3 | Tested |
| Reports | Last day / 7 days / 30 days / custom | start/end seconds and browser datetime controls | Tested |
| Reports | Time zone and offset, language | tz/tf/l native arguments; editable zone | Tested |
| Reports | Device group / show traffic | devGroup/showTraffic arguments | Tested |
| Reports | Returned dynamic columns and groups | Safe React text; all native column ids retained | Tested |
| Reports | datetime/time/protocol/seconds/node/mesh/nodemesh/user/msg/2fa/records formats | Native plain-text formatter | Tested |
| Reports | Sorting, totals by sumBy and format | Header sorting and totals rows | Tested |
| Reports | Download CSV, print | Correct CSV escaping; print-only report stylesheet | Tested |
| Reports | Persist report settings | localStorage persists report type, grouping and period | Tested |
| Events | All, device, user scope | Native events arguments and dedicated scoped results | Tested |
| Events | Limit 60/100/120/250/500/1000/all | Server query limit; no-limit omits limit | Tested |
| Events | Agent/session/manual/commands/upload/change/removal filters | Native action filter values | Tested |
| Events | Text filter, date range | Filters returned events with explicit controls | Tested |
| Events | Details | Readable time, type, person, device, address and guest details | Tested |
| Events | All/device/user CSV and JSON | Correct scoped list; all CSV fields escaped | Tested |
| Events | Device/user links; time; type | Native ids and mapped labels | Tested |
| Events | Manual event entry | Existing backend addEvent from device scope | Tested |
| Events | Every stock event message id 1–164 | Complete stock eventsMessageId table, stock short args, DATETIME formatting | Tested |
| Events | Message args arrays / missing args / unknown ids | Short-name mapping, safe text replacement; raw msg only for unknown ids | Tested |
| Events | Live updates and permission restriction | Debounced native fetch; server applies per-user/per-device rights | Tested |
| Events | Shared toEvent mapping | live/map.ts imports library/messages.ts | Tested |
| Sample | Files | In-memory mutable tree behind same FileSource | Tested |
| Sample | Recordings/player | Existing sample records and example timed sessions | Tested |
| Sample | Reports | API returns example report data, selectable options | Tested |
| Sample | Events | Existing sample events, filters, details, export | Tested |

## Beyond the stock interface

The page Scripts (`#scripts-scripts`, `#scripts-texts`). Scripts are plain files in a folder "Scripts" of the server's storage, so the Files page and the stock page show them too. MeshCentral has no scheduler and the page says so.

| Area | Feature | Implementation | Verification |
| --- | --- | --- | --- |
| Scripts | List with name, description, shell, place, size and change; search, place and kind | `files` tree of My Files and of every device group whose files the account may use. The ending decides the shell: .bat, .ps1, .sh, .agentconsole. The description is the first comment of the file | Tested live, also after a reload |
| Scripts | New, edit, with line numbers and a warning before unsaved text is lost | `fileoperation` get and set. The folder is made with the first script | Tested live, content compared on the server's disk, with umlauts and Windows line ends |
| Scripts | Somebody else changed the script in the meantime | Size and time are compared before saving, and saving needs a second click | Tested live |
| Scripts | Rename, duplicate, copy to another place, download, delete, upload | `fileoperation` rename, set and delete. Upload refuses other endings, text that is not UTF-8 and more than 65,535 bytes, and drops a byte order mark | Tested live |
| Scripts | Quota and refusals in words | The server ignores the quota for `set` and refuses without an answer. So the page checks the quota first and says so when no answer comes | Tested live with a quota of 3,000 bytes, a group right taken away while the editor was open, and the file right taken away. In each case the page noticed before it sent anything, so the sentence for a missing answer was not provoked. The app closes an open dialog when the rights of the account itself change |
| Scripts | Run on chosen devices | Device picker (group, tag, search, online only), then the existing dialog for commands with the file | Tested live on one Linux device with a shell script. PowerShell, command prompt and agent console not run |
| Scripts | Saved scripts of the server's configuration | Read only, marked, run with `presetcmd`. The commands that ran are shown with the result | Tested live with a shell script |
| Scripts | Account that may not run commands or keep files | No Run button, no buttons for files, and a sentence that says why | Tested live |
| Texts | Short texts to type on a remote desktop: add, edit, delete, order | The same list as "Saved text" in the desktop viewer and in the stock page (`deskStrings` of the account). `texts()`, `useTexts()` and `saveTexts()` in parts/scripts/texts.ts. Saved only once the server confirms it | Tested live, also after a reload. That the viewer offers them was seen in the sample only, the test device has no desktop |
| Texts | Texts of the server's configuration, locked accounts | Read only. An account with locked settings sees no buttons and a sentence that says why | Tested live |
| Sample | Scripts, Texts | The same tree as the Files page, in memory | Tested in light, dark, 1440 and 390 px |

## What was tested

- **Recordings:** desktop, terminal and file sessions recorded through the stock page and played here: picture, size, controls, seek, all six speeds, skipping of idle time. A file that was cut short is refused. Sort orders, limits, details and selection of a page.
- **Player:** a recording from the disk, export to WebM, picture as PNG. The headless browser refused full screen, which was handled.
- **Reports:** all four types, by person, device and day, own period, with traffic, CSV read back. Printing by making a PDF.
- **Events:** all eight filters, all limits, dates, search, details, CSV and JSON. The texts of all 164 message numbers have no placeholder left. An event added by hand appears at once.
- **Files:** new folder, upload by button and by dragging, edit, rename, copy, move to a device group, download compared byte for byte, delete with folders inside, always checked on the server's disk. A file in the public folder can be fetched without signing in. A folder made in another window appears by itself.
- **Limited account:** files and recordings refused, no report from the database, own events shown.
- **Looks:** light, dark and 390 px, without sideways scrolling.

## Limits

- Intel AMT recordings were not at hand. The stock player cannot play RDP and chat recordings, so there is nothing to take over: this player offers the one of the server instead and says so.
- Recordings cannot be deleted, the server has no command for it. Those still running are not in its list.
- A recording is loaded completely into the memory of the browser, and a jump draws the picture from the start. That is exact, but slow for long ones.
- WebM export has no sound track and 10 pictures a second.
- Not provoked: errors of the database.
