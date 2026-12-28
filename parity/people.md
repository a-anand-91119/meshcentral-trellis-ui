# People

Stock reference: MeshCentral 1.3.3 `default3.handlebars`, panels 4, 30, 31, 50 and 51, functions updateUsers to p30removeMeshFromUserEx (20082 to 22000), and the account and user group commands of `meshuser.js`.

"Tested" means done in a browser on a test server, with the effect checked in the server's own records or on the receiving side, not only on the screen. Where the receiving side did not exist, a stand-in on the same machine took its place, and the row says so. "Fixture" means the record was written into the test database, because the real thing cannot be set up there. "Unit check" means only the function was run, outside the browser.

## Accounts, list (stock panel 4)

| Stock item | Message / event | Status |
|---|---|---|
| Account list, live updates | users, accountcreate, accountchange, accountremove | Tested |
| Signed-in and signed-out people, session counts | wssessioncount | Tested with several people signed in at once. Counts of other domains are not announced by the server, so they are asked for when a page opens |
| Name, username, email, confirmed or not | users | Tested |
| Locked, administrator, manager, partial rights, limits | siteadmin | Tested. Full administrator is only the value 0xFFFFFFFF, as on the server. `-1` sets the same bits, but the server does not treat it as one, so it is shown as a manager with every permission (fixture). For the own account, `-1` still counts as full administrator here |
| Last access and last sign-in | access, login | Tested |
| Device groups and groups | links, usergroups | Tested. Names the device groups. Those reached through a user group are included, the same in the downloads |
| Two-step methods: authenticator app, email, backup codes, text message, messaging app | otpsecret, otpekey, otpkeys, phone, msghandle | Tested. What is set up and what is asked for at sign-in are two things: an unconfirmed address, or a method this server has switched off, is shown as "Set up, but not asked for at sign-in" |
| Two-step methods: security key, Duo, phone app | otphkeys, otpduo, otpdev | Display tested with a fixture. Enrolling them needs a hardware key, a Duo account and a push service |
| Phone, messaging name, space for files | phone, msghandle, quota | Tested |
| Domain label and domain filter | crossDomain | Tested with three domains |
| Search by name, username or email, `name:` `n:` `email:` `e:` | local | Tested, every spelling |
| Sorting: signed in first, by name, last here | local | Tested |
| View limit of 100, show all | local | Tested with about 160 accounts |
| More columns | local | Tested. The choice is kept in the browser |
| Selection, select all, own account and protected accounts left out | local | Tested, also as a limited manager. Only rows on the screen count: a search or filter leaves the others out, and confirmations name the accounts |
| Lock and unlock selected | edituser siteadmin | Tested |
| Confirm and unconfirm email of selected | edituser emailVerified | Tested. An address that somebody changed after the list was read is refused, not confirmed |
| Delete selected, with confirmation | deleteuser | Tested. What the server refuses stays selected, with the reason for every account. The report survives another page. When the connection breaks, accounts that were not tried are named (tested) |
| Download CSV and JSON | local | Tested. Holds user groups, limits, realms, second steps and device groups. The JSON also has the full record as the server sends it. Names that look like formulas are made harmless in the CSV. Not opened in a spreadsheet program |
| Message everyone, also for a limited time | userbroadcast | Tested on two other sessions and a second browser. Reaches the own domain and, for a manager with realms, only those realms: the dialog counts the same people (tested). With several servers in a cluster only sessions on this one get it. The browser cannot see that, so the dialog does not say it |

## New accounts

| Stock item | Message / event | Status |
|---|---|---|
| Username, name, email, confirmed address | adduser | Tested, also names that are taken or not allowed |
| Email as username | feature 0x200000 | Tested in a domain that uses it |
| Domain | adduser domain | Tested |
| Password, repeat, rules in words | pass, passRequirements | Tested with length, longest, capital, small, digits and symbols. When the rules cannot be read, the dialog says so and offers another try (tested) |
| Random password | randomPassword | Tested. The password fields disappear |
| New password at first sign-in | resetNextLogin | Tested up to the changed password |
| Invitation email | emailInvitation | Tested. The mail arrived and its password works. The server does not say whether sending worked, so the page only says it was asked to |
| Forget earlier events of the username | removeEvents | Tested (3 events before, 1 after) |
| Server permissions | siteadmin | Tested, every bit and full administrator. "Usual for new accounts" leaves the choice to the server, "Normal user, no permissions" sends 0 |
| Permissions and user groups the server gives by itself | newAccountsRights, newAccountsUserGroups | Tested in a domain that has both. The client is not told about these settings, so the account is read back and the page says what it got |
| Import from CSV or JSON, with help and an example | adduser per line | Tested: byte order mark, quotes, commas, both line ends, empty lines, missing and wrong values, unusable files. Nothing is changed or left out silently: every problem is shown at its row before anything is made. Sent one by one instead of as `adduserbatch`, so every line gets its own answer |
| Close an import while it runs | own | Tested: stops after the current account, the results stay, and the rest can be made later. A reload of the page loses them |

## Account page (stock panels 30 and 31)

| Stock item | Message / event | Status |
|---|---|---|
| Name, email, confirmed address, phone | edituser | Tested. A changed address counts as not confirmed. The same is sent where the dialog does not show that choice, for example when the manager signed in through a provider: built, not testable here (no identity provider). The server answers "ok" to values it ignores, so every field is read back and a refused one is named (tested) |
| Messaging name | edituser msghandle | Tested with ntfy. Help links for the other services as in the stock page. The CallMeBot address is turned into the name the server wants (unit check only). The other services are not tested against the real thing |
| Space for files, usual limit | edituser quota | Tested. The server reports the new limit, and other edits keep it |
| Realms | edituser groups | Tested, also what a manager inside a realm sees. A full administrator of all domains who has realms can edit, lock and delete everybody, but passwords, notices, chat and notes only work inside their realms, and are only offered there (tested) |
| Created, last sign-in, sessions now | creation, login, wssessioncount | Tested |
| Picture: set, change, remove | updateUserImage, userimage.ashx | Tested. The server only gives out pictures of its own domain. Without the right to manage accounts it would change the picture of the person who asks, so the right is checked again right before sending (tested) |
| Password with rules and hint, new password at next sign-in | changeuserpass | Tested by signing in. "New password at next sign-in" is only sent when it was changed in the dialog, so one that somebody else asked for meanwhile stays (tested) |
| Turn off two-step sign-in | changeuserpass removeMultiFactor | Tested. The server removes all methods of somebody else at once, and the phone number with them, but keeps the messaging name, which can also be a second step. The dialog names what goes and offers to remove the messaging name too |
| Server permissions and limits, full administrator | edituser siteadmin | Tested, also what a limited manager may give. Read back, because the server says "ok" to changes it ignored |
| Limits on every device | edituser removeRights | Tested, every bit. Enforcement tested with running commands |
| Asking the user | edituser consent | Tested. What the server always does stays on and says why |
| Record sessions of an account | edituser flags | Tested: no recording while off, one while on. The setting only picks accounts for servers that record selected ones. Which kinds of session, and recording by device group or user group, are decided elsewhere, and the page says so |
| Notes | getNotes, setNotes | Tested. Own domain only, as on the server. Notes that somebody else changed meanwhile are not overwritten (tested) |
| Lock, unlock, delete | edituser, deleteuser | Tested. Locking ends the session and refuses the next sign-in. Deleting an account does not end the guest links it made: the link still opened its page and was still listed afterwards, so the confirmation says it (tested; no session was started through it) |
| Notice with link and duration | notifyuser | Tested on a second browser. The server answers "ok" also when nobody is there, so "shown" is only said while the account has a session. When the person signs out during writing, the message is not sent another way by itself (tested) |
| Notice while away | notifyuser, web push | Tested up to the push service, with a stand-in for it. The page only says it was passed on. Real delivery: not testable here |
| Email | emailuser | Tested with the mail sink. Refused when the address changed while the dialog was open (tested) |
| Text message | smsuser | Tested with the text message sink |
| Messaging app | msguser | Tested with a local stand-in for ntfy, delivery and refusal. Telegram, Discord, Signal and the others: built, not testable here (need accounts at these services) |
| Chat | meshmessenger | Tested, both sides write. With the same username in another domain: tested up to the request, which reaches the right person |
| Other chat services | altmessenging, notifyuser | Tested: address filled in and the other person told |
| Previous sign-ins, with failures | previousLogins | Tested |
| Own login tokens | loginTokens | Tested: link to the account page, where they are managed. The server does not show tokens of other accounts |
| Events with filters and download | events | Tested: shared event list at full width, by full account ID. Hidden for accounts of other domains, the server does not give those out |
| Copy ID | clipboard | Tested |
| Settings of an account in another domain | own | Tested. The client only knows the settings of its own domain, so the page names the stored value and says that the other domain decides what it means. An address that cannot change there is refused, and the page says it |
| Accounts from another sign-in service | id starting with `~` | Display tested with a fixture. Signing in that way: not testable here (no identity provider). Shown as text, not as a logo |

## Access

| Stock item | Message / event | Status |
|---|---|---|
| Device groups: give, edit, remove | addmeshuser, removemeshuser | Tested for accounts and user groups, several at once. What is saved is what is ticked, for every chosen group |
| Single devices: give, edit, remove | adddeviceuser | Tested for accounts and user groups. Where the server sends the devices in pages, linked devices from other pages are read one by one and others are found by name (tested with pages of four) |
| Nobody gives more than they have, limits are passed on | rights masks | Tested as a manager with limits and one without. When saving takes away rights the manager lacks, or adds their own limits, the dialog names them, and the groups they apply to, and asks first (tested) |
| Access of their own beside a user group | server rule | Tested: with access of their own, consent and recording of the user group do not apply there. The dialog names the user groups and only saves after a tick |
| Changed by somebody else while a dialog is open | own check, the server has none | Tested for account details, permissions, limits, consent, realms, notes, device rights, bulk confirmation, and an account that was deleted and made again under the same name: refused, the other change stays. The check runs right before sending. Two changes in the same moment can still cross, only the server could prevent that |
| Entries with limits or full rights | server rule | A limited manager can edit an entry with limits, which keep applying, but not remove it. Entries with full rights cannot be touched. Tested |
| User groups of an account: join, leave | addusertousergroup, removeuserfromusergroup | Tested |
| Access through a user group is shown | links | Tested |
| Guest links of an account: list, end | deviceMeshShares, deviceShares, removeDeviceShare | Tested with a link made by another account, with one that had already ended, and on a device reached directly. The list follows changes while it is open. Places the server does not show are named, the others stay listed (tested) |

## User groups (stock panels 50 and 51)

| Stock item | Message / event | Status |
|---|---|---|
| List, description, members, search, empty list | usergroups | Tested |
| Selection, delete selected | deleteusergroup | Tested |
| Somebody who may only manage user groups | siteadmin 256 | Tested: no list of accounts, members are typed by username. The server sends them no changes, so the groups are read again when the list or a group is opened (tested) |
| Create, also in another domain | createusergroup | Tested |
| Copy with members and access | createusergroup clone | Tested, also in another domain |
| Name and description | editusergroup | Tested. Own domain only, as on the server |
| Asking the user | editusergroup consent | Tested |
| Record sessions of members | editusergroup flags | Tested: no recording while off, one while on. Does not reach members who have access of their own, and the page says so |
| Members from the list or typed with commas, remove | addusertousergroup, removeuserfromusergroup | Tested. Unknown names are reported by name. The server says "ok" for a user group that is gone, so the counts are checked (tested) |
| Message to members | userbroadcast target | Tested. Members get it, others do not |
| Delete | deleteusergroup | Tested |
| Groups from a directory | membershipType | Tested with a fixture: name and members fixed, description and consent editable, only an empty one can be deleted. Filling them from LDAP or OpenID Connect: not testable here (no directory) |
| Windows and LDAP sign-in modes | domainauth | Built, not testable here (no directory). Making accounts and changing passwords is hidden |

## Groups with permissions, beyond the stock interface

A group with permissions is an ordinary user group. The last line of its description says what its members may do, for example `Role permissions: desktop, control, details`. The line starts with "Role" because the pages called these groups roles before. It stays that way, so that groups made with an earlier version go on working. In a user group without such a line rights are set by hand on each device group, and nothing is changed about it. The names are free and none is built in. The code is in `src/parts/roles`, the list on `#users-groups`, and the permissions on `#usergroup-ID`.

MeshCentral has no permissions on a user group. It has rights on a device group, permissions on the server, and limits of an account that count everywhere. A group sets all three together, with the same messages as the other pages. "Tested" here means on a MeshCentral 1.3.3 with one Linux agent: after each step the numbers on the server were compared, and desktop, terminal, files and registry were asked for directly from the server, past the interface. That was done with the earlier pages, which send the same messages. The pages as they are now were tested in the sample version only.

| Item | Message / event | Status |
|---|---|---|
| New group from a starting point (full administrator, device group owner, support, desktop only, view only, nothing yet) | createusergroup | Tested with three of them |
| Copy with permissions and device groups, without members | createusergroup, addmeshuser | Tested in the sample version |
| Give permissions to a group whose rights were set by hand, and the other way round | editusergroup desc | Tested in the sample version |
| New account in a group, with device groups | adduser, edituser, addmeshuser, addusertousergroup | Tested |
| Put somebody into a group, another one, or none | edituser, addmeshuser, addusertousergroup, removeuserfromusergroup | Tested. Limits are set first, so nobody can do more than the group allows when a later step fails. Without a group, permissions on the server end, and limits and device groups stay |
| Switch a permission for everybody in the group | editusergroup, then edituser and addmeshuser for each person | Tested, on and off again |
| Make a group full administrator, or end that | the same | Tested in the sample version |
| Device groups for one person, or for everybody in the group | addmeshuser, removemeshuser | Tested, also "all device groups". A new device group is not added by itself, the page says so |
| Rights that were changed elsewhere are shown, and set right on request | users, meshes | Tested with limits taken away past the interface |
| Find groups by name, permission or device group | local | Tested in the sample version, with 300 groups and 1000 accounts |
| Delete a group | edituser, removeuserfromusergroup, deleteusergroup | Tested: nobody stays administrator through it |
| Who may do it | siteadmin | Only a full administrator can change permissions and who has them. Others see them. Nobody can change their own rights, as on the server |

What the server does, version 1.3.3:

- Whoever makes a device group always keeps the rights to change it, to give others access, to write notes, to send messages and to make guest links there. All other limits of the group count there too (tested).
- A full administrator does not see every device group by that alone. A group that is full administrator has all device groups, and adds each one. The setting `manageAllDeviceGroups` does it on the server for the accounts and user groups it names by their full ID.
- The rights of all groups of a person are added up, and so are the limits (`GetMeshRights` in `webserver.js`). In two groups with permissions, each would take away what the other one allows. So everybody is in one of them.
- Groups that come from a directory cannot have permissions here, because their members are not decided here.

## Everything else

| Item | Status |
|---|---|
| Stock addresses `viewmode`, `gotouser`, `gotousergroup` | Replaced by `#users`, `#users-groups`, `#user-ID`, `#user-ID-access`, `#user-ID-events` and `#usergroup-ID`. With several domains the whole ID is used |
| Compared with the stock page | An account with everything set shows the same values on both |
| Light, dark, 390 px | Screenshots looked at with 1 and about 170 accounts, no user groups, long names, a locked account, one with everything set, and the dialogs for access, two-step sign-in, account details and import. Nothing is wider than the window |
| Sample version | Tested from start to end without a server |
