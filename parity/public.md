# Public pages and chat

Stock pages: agentinvite, invite, sharing, sharing-mobile, terms, terms-mobile, message, message2, download, download2, error404, error404-mobile, error4042, messenger.
State is one of: tested, built (with why it was not tested), left out (with the reason).

## Invitation page (agentinvite)

| Item | State |
| --- | --- |
| Opens by `c` (invitation) | tested |
| Opens by `m` + `f` + `ag` (signed-in manager) | built, not testable here: the server looks for the group id in lower case, so it answers 404 for the mixed-case ids it makes itself. The stock page has the same limit |
| `key` in the page address, passed on to script and binary downloads | tested by comparing addresses with the stock page |
| `hide` in the address and from the server: 1 header, 4 footer | tested in the address; the server setting is read the same way but was not switched on |
| `hide` 2 (top bar with layout menu) | left out, there is no such bar |
| Layout menu, night mode button | left out, the theme follows the system |
| Expired or wrong invitation: says what to do | tested through next/. The drop-in address gives a plain "Not Found" from the server before any page is drawn |
| Group name in heading and tab title | tested |
| Server title, brand title, text, help, support, footer, picture | tested, except the invitation picture (built) |
| Warning to continue only when the invitation was expected | tested |
| Only the systems the invitation allows (`showagents`) | tested |
| Picks the visitor's system | tested with the browser names of Windows, 32-bit Windows, Mac, Linux, FreeBSD, Android and iPhone |
| Windows 64-bit, 32-bit, ARM downloads, `installflags` | tested: addresses equal to stock, 64-bit file downloaded. Not run on Windows |
| Windows PowerShell command, `installflags`, key, port | tested: equal to stock. Not run on Windows |
| PowerShell without certificate check | tested: equal to stock. Not run on Windows |
| Not in the stock page: no command to paste | `invite.commands: false` in `branding.json` offers the script as a file instead. Tested: no command on the page, the file downloads |
| macOS universal, ARM, Intel downloads | tested: all three download. Not run on a Mac |
| Linux and BSD install command, uninstall command | tested: equal to stock except for two changes made on purpose. The script only runs after it was downloaded (the stock command also runs an old meshinstall.sh when the download fails), and there is no line break at the end, so pasting does not start it. Run in sh and bash with stand-ins for wget and sudo: download fails, works, no sudo. Not run against a real system |
| The same when the server asks for no proxy | tested the same way |
| Commands for a server without HTTPS (`serverhttps` 0) | tested: equal to stock apart from the change above, with the server value replaced in the page |
| Binary installer: 15 system types, installation type, download, copy address, copy command | tested: equal to stock |
| Binary installer: installation type fixed by the invitation | tested: equal to stock |
| Binary installer: notes about chmod and quarantine | tested |
| Android: Google Play, Amazon, APK, pairing link, QR code | tested: equal to stock, APK downloads. Pairing on a phone not testable here |
| iPhone and iPad: App Store, open the app, copy pairing string, QR code | tested: equal to stock. Pairing on a phone not testable here |
| Assistant for Windows with its type | tested: equal to stock, downloads. Not run on Windows |
| Copy buttons | tested: say "Copied" only after it worked, also in a browser without the Clipboard API. When the browser refuses, the text is selected and a message says so |
| Every address and command equal to the stock page, apart from the Linux change above | tested for 14 kinds of invitation |

## Invitation code (invite)

| Item | State |
| --- | --- |
| Code field, `c` in the address fills it in, `key`, `hide` | field tested; `c`, `key` and `hide` built |
| Wrong code message | tested |
| Right code leads to the invitation | tested |
| Codes switched off on the server | tested through next/. The drop-in address gives the "not found" page |

## Guest page (sharing)

There are two ways to this page, and they read different templates. "Drop-in" is the link itself with server/views installed. "Stock template" is next/?page=guest on a server that still has its original sharing page, which names neither the device id nor, in its phone version, the end of the access. The page therefore always asks for the wide version.

| Item | Drop-in | Stock template |
| --- | --- | --- |
| Device name, expiry with countdown | tested | tested |
| System of the device, for keys and shells | tested through next/ with the agent numbers of Windows and a Mac written into the page | tested the same way |
| Tools allowed by the link, tabs | tested | tested with all three |
| One tool only | tested | tested |
| Start tab, not yet valid, broken link | tested | same code, not tried |
| Desktop, terminal and files connect | tested, also mouse and a command | tested, also a command |
| View only: no mouse, keys or lock command leaves the page | tested by reading what is sent | tested |
| Quality above 60% only when the server allows it, for the saved setting and the choices | tested with the setting on and off | tested with it on |
| Recording notice, desktop | tested, wide and phone | tested, wide and phone |
| Recording notice, terminal | tested, wide and phone | tested, wide and phone |
| Recording notice, files | tested, wide and phone | tested, wide and phone |
| Clipboard button hidden (it needs an account) | tested | tested |
| New pass every 30 minutes | tested with the clock moved forward | tested |
| Ends at the time: every session closed, pass forgotten | tested | tested |
| Link withdrawn while in use: the same | tested | tested |
| Page closed or left: the same, and it loads again when the browser brings it back | tested with the browser's events sent by hand | tested the same way |
| Access longer than 24.8 days | tested with 40 days and the clock moved forward | tested |
| `locale` in the address, for dates | tested with files | tested with files |

| Item, both ways | State |
| --- | --- |
| `xterm` in the address | left out. In the stock page it only changes the layout in full screen |
| Terminal emulation, F keys and return key buttons | left out. The stock guest page only shows them for an Intel AMT terminal, which a guest link never opens |
| Desktop: displays, special keys, full screen, screenshot | the same viewer as in the app, see its own list |
| Terminal: other shells | need Windows, not tested |
| Files: upload, download, rename, delete, edit | the same viewer as in the app, see its own list |
| Device user is asked first: waiting, refused, timeout | waiting tested; refused and timeout built, not testable here (the test device shows no question) |
| Web relay links (HTTP, HTTPS) | HTTP tested both ways in, with the drop-in installed; HTTPS built, the test device has no HTTPS page |
| Guest name | left out, the server does not send it to the page |

The recording notice of all three tools was also tested for somebody who is signed in, wide and phone.

## Terms, messages, download, not found

| Item | State |
| --- | --- |
| Terms from terms.txt, default text, third-party notices, signed-in name, sign out, back with `key` | tested; the sign-out link was seen, not pressed |
| Messages 1 to 14 with their titles, sign-in link, confirm button | tested: 6, 8, 11, 12 and 14 from the server itself, all 14 by filling the view with their numbers |
| Maintenance message with the administrator sign-in link | tested by filling the view; maintenance mode itself not switched on |
| Shared file: name, size, download; wrong link; root certificate link | tested, also on a server with `loginKey`, where every link carries the key |
| Page not found: link to the start page, terms, root certificate | tested, except the certificate link: left out on this page |

## Chat (messenger)

| Item | State |
| --- | --- |
| Open for a device, server opens the page on the device | tested up to the address the agent opens. The test device has no browser, so that address was opened in a second one |
| Open for a signed-in user, the other person gets a request and accepts it | tested, also when both ask at the same time |
| Button only with the right and while the device is connected, or with push messages | tested with and without the right; push messages not testable here (needs Firebase and a phone) |
| Waiting, connected, left, asked again | tested. New: messages can be written while waiting, and the window keeps waiting for three minutes |
| Text, links, history while open, clear, save | tested |
| Typing mark | tested |
| Files: pick, drop, several, progress, cancel, save, 100 MB limit | tested with 3 MB both ways and checksums; the 100 MB limit is built |
| File the other side never confirms | tested: "sent but not confirmed", corrected when the confirmation comes late |
| Received files after the chat was closed | tested: the words stay, the files are let go and the entry says so |
| Sound, desktop notification, permission button | notification tested with a stand-in for the browser's own; sound and the permission button built |
| Camera or microphone allowed only after hanging up or after the connection was lost | tested: switched off at once, no new call |
| Audio call, video call, hang up, mute | tested over a real WebRTC connection with a drawn picture and a generated tone. A real camera and microphone were not testable here |
| Screen sharing (new, the stock page has none) | tested the same way, also towards the stock page |
| Direct connection (WebRTC data) and `webrtcconfig` | tested; the server's list reaches both sides, no TURN server was tried |
| Recorded by the server: notice, data stays on the relay | notice tested, all of the above works while recording |
| User picture from the other side | tested, also when it arrives while the window is open |
| Push message state (sent, failed) | built, not testable here (needs Firebase and a phone) |
| `title`, `meshMessengerTitle` with {0} and {1}, `key`, `hide` | tested, except {1} |
| Several chats at once | tested |
| Other chat services of the server (`altmessenging`) for devices and users | on the device page and the people page, see their lists |
| Request to chat: notice, opens the chat | tested. A request in a web push message opens the page of its own; the push itself was not tried |
| The original page on the other side | tested: text, files, calls, screen sharing, hang up |
| The same conversation in a window of its own (new) | tested: no link back to the app window. Push mode (`pmt`) goes along, tested with a device marked as having push; no real push was sent |

## Looks from config.json, without branding.json

Tested on a domain in a folder with `title`, `title2`, `titlePicture`, `meshMessengerPicture`, `meshMessengerTitle` and `pwa.themeColor` set.

| Page | Through next/ | Drop-in view |
| --- | --- | --- |
| Invitation, code, terms, chat | tested: name, logo, colour | tested: the same |
| Guest page | tested: name, logo, colour | tested on the main domain with the title |
| Chat: `meshMessengerPicture` beside the title, unless the other side has a picture of its own | tested | tested |
| Messages | only exist as a drop-in | tested: name, logo, colour |
| Page not found | tested: name, logo, colour | name and logo tested, from the server. The colour is written in by install.mjs from branding.json or the main domain's `pwa.themeColor` (built, not tried) |
| `title2` after the name | tested when there is no title picture | tested |
| `terms.txt` written as HTML | tested: words, lists and safe links are kept, nothing runs | tested |

## Every page

| Item | State |
| --- | --- |
| Sample version of every page, guest view and chat, without any network request | tested |
| Phone width 360 and 390, no sideways scrolling | tested |
| Light and dark | tested by looking at the invitation, guest page, chat, terms and "not found" page |
| Browser set to another language gets the new page | tested in German. The words are English |
| `custom.css` and `customJS` made for the stock pages | left out, they are written for other page parts. branding.json has its own `css` |
