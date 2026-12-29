# Desktop, terminal and files

Stock sources: `default3.handlebars` (desktop, terminal and files pages with their dialogs and menus), `sharing.handlebars`, `player.handlebars`, `agent-desktop-0.0.2.js`, `agent-redir-ws-0.1.1.js`, `agent-redir-rtc-0.1.0.js`, `meshrelay.js`, `meshuser.js`, `meshcore.js`. RDP, VNC, SSH and SFTP are in [direct.md](direct.md), Intel AMT in [amt.md](amt.md), the recordings page and player in [library.md](library.md).

How to read the last column:

- **Tested**: run in a browser against a real MeshCentral 1.3.3 server with a real agent on Debian (X11, 1280 x 800), and checked on the device or in the messages sent.
- **Built, not tested**: written after the stock code. The equipment for it was not there, and the reason is given.
- **Left out**: not here, with the reason.

"Sample" means that only the version with sample data was run.

## Connecting, all three pages

| Stock item | Here | Checked |
| --- | --- | --- |
| Connect, Disconnect | Button on the card and in the toolbar. Cancel while it starts | Tested for desktop, terminal and files. The registry with the test device presented as Windows, so only up to connecting |
| Closing while it is still starting | Nothing is opened afterwards | Tested: closed before the server's pass arrived, at once, and while connecting, for desktop, terminal, files and registry. No relay socket was left open |
| Domains with their own path, such as `/company/` | The device is sent to the address of that domain | Tested: desktop, terminal, files and a 270 MB download in such a domain, with the interface at `/company/next/` |
| Ask for consent, privacy bar, both (values 8 and 64, terminal 16, files 32) | Connection options menu, "Ask first" shells on Windows | Tested: the options sent, the text "Waiting for the user to allow access" and Cancel. Not tested: the person at the device answering, because the test device shows no prompt |
| AutoConnect buttons (only with `?debug=1`) | "Connect automatically next time" on the desktop card, for everyone | Tested. Left out for terminal and files: a debugging aid in the stock page |
| Session time and delay (`rtt`) | Status line | Tested |
| "Server is recording this session" | Status line, session details. The kind of session is part of the address, so recording by kind of session works | Tested with recording for only the root shell, and for only files |
| Messages of the agent (`console`, with text or number) and their time limit | On the card while starting, as a notice later. The reason of an ended session stays on the card | Tested with the consent text and a failing user shell. The other numbers are built, not tested |
| Device offline, or without desktop or terminal | Card with the reason, wake button and the other ways to connect | Tested offline and with accounts without the rights. Not tested with an agent that lacks the feature |
| Power, Actions button | Desktop actions menu, device header | Opens the shared dialogs, see [device.md](device.md) |
| Session kept when another page is opened | The same, with a dot on the tab | Tested |
| Server restarts during a session | The card says that the connection closed. Connecting again works once the page is back | Tested |
| Direct connection (WebRTC, `webrtc0/1/2`, offer, answer, `?webrtc=`) | The same steps, falls back to the server. Input waits until the agent says that it listens on the new path, 4 seconds at most, and a file transfer finishes first | The fallback is tested. The order of the messages is tested against a stand-in for the agent, with and without its answer: nothing is sent too early and nothing is lost. A real direct session was **not** reached. A session the server records is never moved, because that would bypass the recording |
| `?slowrelay=` | The same | Built, not tested |
| Several people in one session (`metadata`, users, start time) | "Also here" in the status line, "Who is connected". A screen size that is already known is not answered, as in stock | Tested with two people, both typing. One window opened and closed it 59 times in a row |
| End a session of someone else | "Who is connected", End | List tested, ending built, not tested here |
| Rights: remote control, view only, limited input, no desktop, no terminal, no files | One place (`src/live/may.ts`) says what a person can do now: rights, server switches, kind of agent and the input switch. Buttons, menus and shortcuts ask it, and the connection asks it again before it sends | Tested with accounts for limited input, view only, and without desktop, terminal and files, and with the test device presented as iPhone, Android, an older Mac and Windows. In view only no input message is sent. Limited input lets through what the stock page does: letters, digits, Enter and Backspace |
| Server switches: no clipboard in or out, no screenshots, remote control off, quality limit | The same | Built, not tested: the test server has them at their defaults |
| Leaving the page or signing out during a session, a transfer or with unsaved text | The browser asks first, and "Sign out" asks as well | Tested for the desktop, a transfer and the editor |
| The server's own buttons (`customUI`) on the desktop, terminal and files pages | The same, next to the toolbar | Tested, see [device.md](device.md) |
| Guest links: desktop, view only, terminal, files | Same viewers without what needs an account. The guest's name is shown readable to others | View-only desktop tested at 390 px, name decoding included. The rest is covered in [public.md](public.md) |

## Desktop

| Stock item | Here | Checked |
| --- | --- | --- |
| Picture (tiles, JPEG, WebP, PNG, TIFF, large messages in parts, size changes, cursor shapes) | The same. TIFF is offered only when the browser can show it | WebP tested. JPEG, PNG and TIFF use the same path and are not tested one by one |
| Display choice, all displays, display map | Display menu and map. A session begins on display 1 where the device would show all of them in one picture (see note 1) | Tested in the browser with an invented device that has several displays. Not on a real one: the test device has one |
| Windows session chooser | A list before connecting, when there are several screens. The device's own screen is asked for without a number, so the picture follows whoever signs in there | Sample. Built, not tested on Windows |
| (not in stock) Change over to another user during a session, sign the shown user out | User menu in the bar. Closes the session, waits until the server says that nobody has it open, then opens the other screen. People without a screen are listed and cannot be chosen. Signing out works as in Tools > People | Sample. Built, not tested on Windows |
| (not in stock) Somebody else is connected already | Said before connecting, because agent and server show everybody the screen of the first. Changing over is off meanwhile | Sample. Built, not tested on Windows |
| Mouse, all buttons, wheel, double click | The same. Held keys go along with drags and the wheel. A button is let go when the window loses the focus. Buttons pressed together arrive one by one, and the browser's Back and Forward buttons of a mouse are not sent, because the agent has none | Tested: buttons pressed together, position, right click, Shift with a drag, Ctrl with the wheel, letting go. The extra double-click message goes to Macs only, like stock, not tested |
| Keyboard, also as text for other layouts, releasing keys when the window loses the focus | The same. Accents and input methods work through a hidden field | Letters, Ctrl+C and arrows tested. "Use the keyboard layout of the device" is built, not tested with a second layout |
| Input on or off | Pointer button, kept in `DeskControl` like stock | Tested: stored on the server, still off after a reload, no key, click, wheel turn or saved text goes out |
| Shortcut list with Send, customise, reorder, restore, separate list for Macs (`deskKeyShortcuts`, `deskKeyShortcutsMac`) | Keys menu and "Key combinations" | Tested on Linux: sent, added, saved in the stock format, restored |
| Ctrl+Alt+Del | Keys menu | Message tested. What Windows does with it is not |
| ESC button | Keys menu, or the key itself | The key itself is built, not tested one by one |
| Type text, saved texts (`deskStrings`), texts prepared by the server | Type menu, "Type text", "Saved text" | Tested, all three |
| Clipboard: get, set, send, fetch | "Clipboard" dialog. Says so only when the device confirmed it. Linux note about 60 seconds | Tested in both directions, with the note |
| Automatic clipboard | "Keep both clipboards the same". What was copied before the session starts is not carried over. An answer that nobody asked for is ignored | Tested in Chromium, also with such an answer. Other browsers do not allow a page to read the clipboard like this, so there it works only from the device to here |
| Files dropped on the picture: `.txt` is typed, `.bat .ps1 .sh .agentconsole` is run | The same, after a dialog. Scripts need the right to run commands, `.agentconsole` the right to use the agent console | `.txt`, `.sh` and `.agentconsole` tested |
| View mode: fit, full size, stretch (`deskAspectRatio`, shared with the stock page) | Middle zoom button. Also zoom in and out | Tested: size, pointer position, rotated, remembered |
| Rotate left and right | Desktop actions | Tested, with the pointer position |
| Full screen, Shift for the browser's full screen | One full screen, that of the browser. The toolbar goes away by itself, and the zoom has keys (see note 2). Typing goes to the device at once. Keeps shortcuts such as Alt+Tab where the browser allows it | Tested with a real desktop, VNC, terminal and SSH session, and with sample data in the engines of Chrome, Safari and Firefox. Keeping Alt+Tab is not tested: the test browser has no real screen |
| Refresh | Desktop actions | Tested |
| Save a screenshot | Camera button, same file name | Tested |
| Record to a file, open the player | Record button. The player is on the Recordings page. A recording is also saved when the session ends by itself | Tested, and the file was played in the stock player |
| Block mouse and keyboard at the device | Desktop actions, shown in the status line | Message tested. The effect needs Windows |
| Num, Caps and Scroll Lock state | Status line | Caps Lock tested, also that typing brings the device in step. Num and Scroll Lock use the same path |
| Wallpaper on and off | Desktop actions | Tested: the Linux agent does not answer, and the page says so. The effect needs Windows |
| Lock, Disconnect and Lock, lock when disconnecting | Desktop actions, Disconnect options with "Lock, then disconnect" and "Disconnect without locking", settings | The choice and the message are tested. The effect needs Windows |
| Open a web address, message, chat, run commands with the server's prepared scripts, guest link | Desktop actions and toolbar | Open the shared dialogs, see [device.md](device.md) |
| Tools: processes with PID, name, user, load, sorting, search, end | Panel next to the picture. Ending a process is confirmed, and checked afterwards | Tested on Linux. Load is sample only, this agent does not send it |
| Tools: services with start, stop, restart, details, sorting by name or state | The same panel. It says "running" or "stopped" only after the device says so | Tested with a made-up service that obeys and one that does not. The container has no services of its own |
| Settings: quality, scaling, frame rate, encoding, pointer, swap buttons, reverse wheel, layout, clipboard, lock (`desktopsettings`) | "Desktop settings", stored under the same names | Picture message and swapped buttons tested. The Linux agent ignores scaling |
| Focus mode and the settings of Intel AMT | In the Intel AMT view, where the stock page uses them | Tested, see [amt.md](amt.md) |
| Android keys: Back, Home, Recents, Apps, Notifications, Quick settings, Lock, Power menu | Keys menu on Android devices | Menu, wheel and text messages tested with the test device presented as Android. No Android device |
| Touch: tap, long press for the right button, on-screen keyboard, held Ctrl, Shift and Alt, trackpad, right-click mode, pinch, two-finger scroll | Bar under the picture on touch screens | Tested with a simulated 390 px phone: tap, long press, keyboard with corrections, held Ctrl, trackpad, pinch. The other modifiers and right-click mode are built, not tested. No real phone |

## Terminal

| Stock item | Here | Checked |
| --- | --- | --- |
| Admin or root shell (1), Admin PowerShell (6), user shell (8), user PowerShell (9), login shell | Shell options, filtered by `shellPolicy` and `linuxshell` like stock | Root and login shell tested, also with `shellPolicy` set to `admin` and to `user`: only what is allowed is offered, and it opens. The user shell fails on the test device, which has nobody signed in, and the reason is shown. Windows shells and `linuxshell` are built, not tested |
| Keys: Ctrl-C, Ctrl-X, Esc, Tab, Backspace, list of special keys | Toolbar and menus, with more Ctrl keys and F1 to F12 | Tested, one of each kind |
| Paste | Button and dialog, Ctrl+V | Tested |
| Size: 80x25, 100x30, window | The same (`_termSize`) | Tested on the device |
| Record to a file | Record button. Saved as well when the shell ends | Tested, and played in the stock player |
| Pictures in the terminal | The server's own add-on | Tested with a sixel picture |
| Colours, UTF-8, titles | xterm | Tested |
| CR or LF, F-key mode, emulation | In the Intel AMT terminal, where the stock page uses them | See [amt.md](amt.md) |

Not in the stock page: copy button and copy on select, save the text to a file, text size, lines to keep, what Backspace sends, clear.

## Files

| Stock item | Here | Checked |
| --- | --- | --- |
| List with name, size, date and drives with free space | The same | Tested on Linux. Drives are sample only |
| Sort by name, size, date in both directions | Column headers | Tested |
| Sizes as readable, bytes, KB, MB, GB | More file actions, "Show sizes in" | Tested |
| Up, folder path, go to a path (double click on the path) | Up button, path with links, button to type a path | Tested |
| Select all, filter | Checkbox, Ctrl+A, filter field | Tested, except Ctrl+A |
| Upload several files, drop files, ask before replacing, progress, cancel | The same, also whole folders. The size on the device is compared afterwards. Names that the device takes for the same file get a number. A part of the same file is continued | Tested: upload, stop, two dropped files, a folder with folders in it, names that differ only in case with the test device presented as Windows |
| Download, progress, cancel | Through the open session, one after the other. Saved only when the whole file came. Several blocks are asked for ahead, so a far server is no longer the limit: 1.5 MB from the test device over a 270 ms connection takes about a second instead of 25. A single file over 256 MB goes straight into a file where the browser can do that, and otherwise through `devicefile.ashx`, where only the browser shows how it goes | Tested with content: 23 downloads of 40 MB checked block by block, stopping and starting again at once, a file that grows, one that is cut short, 270 MB straight into a file (the save window itself was replaced by the test) and 300 MB through the server |
| Rename, delete with folders, new folder, new file | The same. Deleting asks, and "Also delete everything in it" is off at first. Waits until the change is visible on the device, and refuses names that are taken there by then | Tested. The agent follows links inside a folder when it deletes everything, and the dialog says so |
| Edit up to 200 KB: wrap, size, encoding, line break | The same. Encoding and line break are taken from the file instead of the last choice (`editorEncoding`, `editorLineBreak`), so saving does not change them by accident. A file with different line breaks gets a note. "One byte per character" is the stock "RAW". UTF-16 is read and written as such. A file that changed on the device meanwhile is not overwritten without asking | Tested: UTF-8, one byte per character, Windows and mixed line endings compared byte by byte on the device. Wrap and text size are built, not tested |
| Cut, copy, paste | The same. Refused: the same folder, also through another way of writing it, and a file with the same size and date in the target, which may be the very same file. "Done" is said only when the copy is proven | Tested with odd paths, links and a replaced file. A copy the device cannot write is not tested, because the agent runs as root here. The agent copies files, not folders |
| Zip, unzip, cancel | The same. The final name with `.zip` is checked, also when a waiting job gets its turn. Only an unfinished archive of that job is removed. Unzip asks for the folder and warns when it has things in it | Tested, also with a file of that name appearing meanwhile |
| Find by pattern | "Find files". Only `*` and `?` are wildcards. Agents on Windows misread letters such as ü. In a name they are sent as "?" and the results are checked. A folder with such a name is searched from the folder above it, with a note | Tested on Linux and on Windows Server 2022 |
| Open on the device's desktop | "Open on device", after a question | Built, not tested: needs someone signed in |
| Lost connection during a transfer | The transfer ends with a reason, waiting ones do not start. The same upload goes on from the part that is there | Tested by disconnecting in the middle |

## Notes

The stock page has neither of these. The ideas come from [MeshCentral Stylish UI](https://github.com/MeshCentral-org/MeshCentral-Stylish-UI), the code is our own.

1. **Display 1 first.** Asked for once per session, and only when the device reports "all displays" and has more than one. A server can let several people share one session, and they all see the same display, so nothing is changed when somebody else is watching already, for guests, or for the small pictures on the wall. "All displays" can be chosen at any time and stays.
2. **Full screen of a desktop, RDP or VNC session.** The bars lie over the picture. They go away after 5 seconds, and 3 seconds after the mouse has left them. The middle of the top edge brings them back, and so does Ctrl + Shift + F, which also keeps them until it is pressed again. In a desktop session Ctrl + Shift with the wheel, + or - changes the size around the pointer, dragging moves the picture, and Ctrl + Shift + Z puts the size back. These keys work only in full screen, where they are not sent to the device. Outside it they go to the device as before. On touch screens the bars stay.

## Speed

Measured for 45 seconds with a constantly changing 1280 x 800 screen: about 22 pictures a second, 128 to 210 tiles a second, memory steady at 9.6 MB, main thread about 10% busy, no slow frames. One computer, server and device on the same machine.

## Known limits

- Pictures of a device with several displays, everything that only Windows, macOS or Android can do, and answering a consent prompt have to be tried on real devices.
- Agents confirm little. Where they say nothing, this page looks at the result, or says that the device did not answer.
