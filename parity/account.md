# Sign-in and account

Reference: MeshCentral 1.3.3, `views/login2.handlebars`, panel 2 of `views/default3.handlebars`, and the matching parts of `webserver.js` and `meshuser.js`. Code: `src/parts/door/`, `src/parts/account/`, `src/live/door.ts`, date helpers in `src/format.ts`, `public/push-worker.js`.

Checked on an unchanged server with a mail, text message and messaging receiver on the same computer, a virtual security key, a full administrator, new limited accounts, a settings-locked account and four extra domains with different settings. "tested" means it was used in a browser against that server and the effect was checked. "built, not testable here" says why.

## Sign-in page

| Item | Server side | Status |
|---|---|---|
| Title, second title, welcome text | `title`, `title2`, `welcomeText` | tested |
| Logo, picture beside or behind the form | `loginPicture`, `titlePicture`, `welcomePicture`, `welcomePictureFullScreen` | comes from the branding part, see `branding.md` |
| Footer as safe HTML | `loginfooter` | tested, a script in it does not run |
| Terms, root certificate | `terms`, `MeshServerRootCert.cer` | links tested as shown, the pages belong to the server |
| Username and password, wrong password | POST `login` `action=login`, message 112 | tested |
| Password hint after a wrong password | `passhint` | tested, HTML in it is shown as text |
| Email as username | `userNameIsEmail` | tested: label, creation, no email change |
| Password sign-in switched off | `showPasswordLogin` | tested |
| Locked account | message 110 | tested |
| Too many tries | `maxInvalidLogin`, message 114 | tested |
| Access denied by address | message 111, status 401 | built, not testable here: the test server has only one address |
| `rootRedirect` leading to this interface, and `/login` with `first.js` | With `/next/index.html` the address bar shows the main address, with `/next/` that folder. [docs/install.md](../docs/install.md#make-it-the-first-page). What the server says about an account still waits at `login` and is read there | tested: signing in and out, a wrong password, device links and chats opened without being signed in, the stock page with `?stock=1`. For a locked account the server's answers were checked, not the page |
| Maintenance, and the way in for administrators | `maintenanceMode`, `?loginscreen=1` | tested |
| Login key | `loginKey`, `?key=` on every request | tested, with and without the key |
| Domains in a subfolder | `/name/next/` | tested |
| Remote sign-in buttons: X, Google, GitHub, Microsoft, Intel, JumpCloud, SAML, OpenID Connect | `authStrategies`, `auth-…` | buttons, window and closing it tested with a changed page. The sign-in itself: built, not testable here (needs a real provider) |
| Sign-out for people who came through another site | `logout` as a page visit, so the server can send them on to that site's own sign-out | built, not testable here (needs a real provider) |
| No sign-out button where the server signs everyone in by itself | `logoutControls` without an address | built, not testable here (needs Windows sign-in or a fixed account) |
| Windows sign-in, LDAP | `auth: sspi`, `ldap` | built, not testable here (needs Windows or a directory server) |
| Language chooser | `?lang=` | left out: this interface is in English only. The stock page has 29 more |
| Faint background picture | `backgroundImage` | left out: the branding picture takes its place |

## Second step

| Item | Server side | Status |
|---|---|---|
| Code from an authenticator app, wrong code | `action=tokenlogin`, message 108 | tested |
| Backup code, used once | same | tested |
| Security key | `hwtoken`, `hardwareKeyChallenge` | tested with a virtual key |
| Security key asked for right away | `autofido2fa` | tested with a virtual key |
| YubiKey one-time code (44 characters) | `token` | built, not testable here (needs the Yubico service) |
| Code by email | `hwtoken=**email**` | tested |
| Code by text message | `**sms**` | tested |
| Code by messaging | `**msg**` | tested with an ntfy receiver on this computer |
| Approve on a phone, with "remember this browser" and the reason when it fails | `**push**`, `2fahold.ashx`, `action=pushlogin` | built, not testable here (needs Firebase and an Android phone) |
| Duo | `**duo**`, `auth-duo` | built, not testable here (needs a Duo account) |
| Remember this browser | `remembertoken`, `twoFactorCookieDurationDays` | tested |
| Code page times out | `tokenTimeout`, `**timeout**`. While recovering a password it starts over without telling the server, which would count it as a wrong code | built, not run: the time is longer than a check |

## New accounts and lost passwords

| Item | Server side | Status |
|---|---|---|
| Create account, name taken, email taken | `action=createaccount`, messages 100 to 107 | name taken and creation tested, the other messages built |
| Password rules and strength | `passRequirements` | tested |
| Password hint at creation | `passRequirements.hint` | built. The server never sends this rule, so it does not appear, as on the stock page |
| Creation password | `newAccountsPass` | tested, wrong and right |
| Characters in a picture | `newAccountsCaptcha` | tested, wrong and right |
| Forgotten password: link by email | `action=resetaccount`, message 1 | tested. The page behind the link belongs to the server |
| Forgotten password with a second step | mode 5, `resetaccount` with `token` | tested, wrong and right code |
| Forced new password, same password refused | mode 6, `action=resetpassword` | tested |
| Check your email: send again, change address | mode 7, `action=checkemail` | tested, both |

## Sessions

| Item | Server side | Status |
|---|---|---|
| Sign out | `logout` | tested: the page loads again, so nothing of the last person stays in memory, and the next account starts with its own settings |
| Sign out while the server does not answer | | tested: everything is cleared, and the page says that the session may still be open |
| Idle: warning, then sign-out with the reason | `userSessionIdleTimeout` | tested in one window. Work in another window of the same account counts too: built |
| Idle: only remote sessions close | `logoutOnIdleSessionTimeout: false` | staying signed in tested, closing sessions built |
| Keep the session while working | `refresh.ashx`, `sessionTime` | renewed when the page opens: tested. After that at 80% of the time the server gives: built, not run, it takes most of an hour |
| Connection lost while loading | | tested: never more than one connection at a time |
| Ended by the server, with the reason | `close` with a cause | account deleted by an administrator tested, other causes built |
| Sign-in in the address | `?user=&pass=`, `?login=` | tested, also with somebody else signed in: the address wins, as on the stock page. Both are taken out of the address bar before anything else happens |
| `?passlogin=` | | tested with 1 |
| `?locale=` | | tested |

## Account page

| Item | Message, event | Status |
|---|---|---|
| Name, email, picture at the top and in the menu | `userinfo`, `accountchange` | tested |
| Change email, address in use | `changeemail` | tested |
| Confirm email | `verifyemail`, `checkmail` | tested, the page follows by itself |
| Picture: choose, cut to a square, remove, not a picture | `updateUserImage`, `userimage.ashx` | tested |
| Change password: wrong, same, hint | `changepassword` | tested |
| When the password was changed and ends | `passchange` | changed tested. The end is never sent by the server, as on the stock page |
| Authenticator app: picture, secret, wrong code, remove | `otpauth-request`, `otpauth-setup`, `otpauth-clear` | tested |
| Security keys: add, list | `webauthn-startregister`, `webauthn-endregister`, `otp-hkey-get` | tested with a virtual key |
| Security keys: remove | `otp-hkey-remove` | tested |
| YubiKey one-time codes: add | `otp-hkey-yubikey-add` | built, not testable here (needs the Yubico service) |
| Codes by email on and off | `otpemail` | tested |
| Phone number: check, add, remove | `verifyPhone`, `confirmPhone`, `removePhone` | tested, with a bad number, wrong and right code |
| Messaging: add, remove | `verifyMessaging`, `confirmMessaging`, `removeMessaging` | tested with ntfy. The other services are the same dialog, not tried |
| Approve on a phone: add, remove | `otpdev-set`, `otpdev-clear` | built, not testable here (needs Firebase and an Android phone) |
| Duo: add, remove | `otpduo`, `add-duo` | built, not testable here (needs a Duo account) |
| Backup codes: make, view | `otpauth-getpasswords` | tested |
| Backup codes: remove, copy, save as file | same | tested |
| Warning before removing the last step | counts like the server does: an address that is not confirmed and approving on a phone alone do not protect the account | tested |
| Reminder: no second step, only one step | `twoFactor…` features | tested |
| Second step required for everyone | `force2factor` | tested: nothing else opens until one is added, and again after removing it |
| Second steps locked | `lock2factor` | tested |
| Previous sign-ins | `previousLogins` | tested, also when empty |
| Login tokens: make, list, remove, own end date | `createLoginToken`, `loginTokens` | tested |
| Signed in with a login token: no account changes | `loginToken` session | tested |
| Login tokens switched off | `loginTokens: false` | tested |
| Settings locked for this account | site right 1024 | tested |
| Notifications: sound, connect, disconnect, Intel AMT, group name | `notifications` in `userWebState` | sound and disconnect tested as saved and read back, the others use the same number |
| Browser notifications | `Notification`, service worker | tested in Chromium, a message handed to the worker is shown |
| Notifications while no window is open, on and off, gone after signing out, never shared with the next account | `webpush`, `vapidpublickey` | tested with a stand-in for the browser maker's push service. Real delivery: not testable here |
| Language for emails and server pages | `changelang` | tested |
| My notes (`setNotes` with the own account) | "My notes" in the account menu | tested: saved, and there again after a reload |
| Date format, same choices as stock | `loctag` | tested |
| 12 or 24 hours, first day of the week | stays in this browser | clock tested, first day saved. An addition |
| Theme, kept on the server | `nightMode` in `userWebState` | tested |
| Theme set for everyone | `nightMode` in the domain | tested, dark and light |
| Device groups with rights and number of devices | `meshes` | tested |
| New device group: agent, Intel AMT, local, relayed, KVM, KVM through a relay | `createmesh` | all six tested, the stored type, relay and model were read back |
| No new groups before the email is confirmed | | tested |
| No new groups for this account | site right 64 | tested |
| Delete account, wrong password | POST `deleteaccount` | tested |
| Bootstrap theme chooser | `account_showThemesSwitcher` | left out: branding and light or dark take its place |
| Icon customisation | `accountCustomIconsSpan` | left out: belongs to branding |
| Link to the translator | `translator.htm` | left out: it edits texts of the stock pages |

## Beyond the stock interface

The page "Alerts" (`#alerts`) puts together what the stock interface spreads over the account page, the group page and the device page. Code: `src/parts/alerts/`, dialogs in `src/parts/account/dialogs.tsx`. No message here is new to the server.

Checked on an unchanged server with one Linux agent and several accounts. Slack was a stand-in on the same computer that answers like hooks.slack.com, nothing was sent to the real Slack. Mail arrived in a mail folder, with a waiting time of 20 seconds set for the test. "sample" means it was only seen with sample data.

| Item | Server side | Status |
|---|---|---|
| Cards that say where alerts go and whether that works: browser, browser notifications, email, Slack and others | `userinfo`, features in `serverinfo` | tested: ready, not set up, not confirmed, switched off on the server, locked account, locked second steps |
| Allow browser notifications from here | `Notification` | the button and its result: sample, with a stand-in for the browser's question. Live only the refused state |
| Email: change, confirm, card turns ready by itself | `changeemail`, `verifyemail` | tested with the link from the mail |
| Slack with steps, address check, code from the channel | `verifyMessaging` service 256, `confirmMessaging` | tested with the stand-in: wrong address, wrong code, right code. Real Slack: not tested |
| The other messaging services through the same dialog | same | offered when the server has them. Seen with ntfy, nothing was sent to it |
| Webhook address never shown again, only its last four characters | `msghandle` | tested: the full address is nowhere on the page |
| Warning that a messaging name is also a second step for signing in, and that the codes go to the channel | `msg2factor` | tested: signed in with a code from the channel. With `msg2factor` false there is no code and no warning |
| Test message, for administrators | `emailuser`, `msguser` | tested, both arrived |
| Table of all groups by event and way, saved at once | `changemeshnotify`, `changenotify` | tested: stored and read back, also after a reload and after a change from elsewhere |
| Switch a whole column for every group, with a mixed state | one message per group | tested |
| Settings for one device, and clearing them | `changeusernotify` | tested |
| Older settings that came with a user group are cleared first, or the server would keep using them | `changemeshnotify` with 0 | tested |
| How long alerts take | server timers | tested: messages after 1 minute, a short break is not mentioned, the browser shows it at once, a restart of the server is reported. Emails follow the server's setting (20 seconds in the test). The normal 5 minutes are from the source |
| Help request in the browser, by email and in Slack at once | message 98 of the agent | tested, sent from the agent console. The menu on the computer itself was not used |
| How to share one Slack channel, with an account of its own that has no rights | any access to the group is enough | tested: such an account gets the alerts and can open nothing |
| Server without email and messaging | features | tested: says so, leaves out the columns, links administrators to the server's features, tells others who can change it |
| Settings locked | site right 1024 | tested: everything is visible, nothing can be changed |
| Intel AMT only for all devices together | `notifications` bit 8 | from the source, no such device here |

What the server does, version 1.3.3:

- It counts any answer from Slack as success. If the webhook is removed in Slack, alerts stop without a word. The card says so. Tested with a stand-in that answers 404.
- "Lock second steps" hides messaging here, as in the stock interface.
- Alerts about devices are never sent as push notifications to a closed browser, only chat requests and messages from administrators are.
- An alert only says which devices came or went. There are no texts to change.

## What to know about the server, version 1.3.3

- A login token that is valid for more than 24 days cannot be used in a browser, here or in the stock interface. So a new token gets 7 days unless changed, longer ones carry a note, and a session that is cut off right away does not try again by itself.
- Deleting one's own account uses the address `deleteaccount`, not the sign-in form.

## Layout

Every sign-in page and every account dialog was opened in the sample version, light at 1280 px and dark at 390 px: no sideways scroll, every field and button has a name, and Escape closes each dialog. Signing in with a password and a code was done with the keyboard alone.
