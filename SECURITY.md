# Security

Please do not open a public issue for a security problem. [Report it privately on GitHub](https://github.com/a-anand-91119/meshcentral-trellis-ui/security/advisories/new) instead, so that only the maintainers can read it. You need a GitHub account for that. The same form is in the repository there under **Security**, **Report a vulnerability**.

Say what somebody could do, which versions you used (both are at the top of the page **Server**), and how to repeat it. Leave out real names, addresses, passwords and tokens.

Only the newest version gets fixes.

## What belongs where

This interface runs in the browser. It has the rights of the account that is signed in, and MeshCentral checks each of them on the server. A problem that also exists in the stock interface, or without any interface, belongs to [MeshCentral](https://github.com/Ylianst/MeshCentral/security).

Examples of what belongs here: text from a device or a user that runs as code, a link that makes a signed-in person do something they did not choose, sign-in details that end up in a place where others can read them, or the installer writing outside its folder.
