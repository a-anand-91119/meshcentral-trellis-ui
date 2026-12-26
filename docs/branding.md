# Branding

## From your MeshCentral settings

What `config.json` sets applies by itself, on every page: title and second title, title picture or title HTML, sign-in picture, welcome text and picture, both footers, forced day or night mode, the chat window's title and picture, the phone app's icon and theme colour, hidden parts, custom buttons, `server.png`, `terms.txt` and replaced device pictures. The installers you hand out keep your `agentCustomization`. The full list is in [parity/branding.md](../parity/branding.md).

## The Branding page

![Branding with a live preview](screenshots/branding.png)

Full administrators find it in the menu, under **Setup**. You can set:

- name, line below the name, logos and icons for the light and the dark theme
- accent colour, corners and font
- words and pictures of the sign-in, invitation and guest pages, and of the chat
- whether the invitation page offers Windows administrators a command to paste or a script to download
- a support link and the footer
- pictures of devices, names, headings and icons of the main pages
- extra CSS

Everything you leave empty stays as the server has it. Your own logo, icon or colour also replaces the server's other versions of it, such as a separate sign-in logo.

You see every change at once, in your browser only. **Download file** gives you one `branding.json`, pictures included. Put it next to `index.html` in `meshcentral-web/public/next/`, and everyone sees it after a reload. It stays when you update the interface.

Two things to know:

- It counts for the new interface and the customer pages. The stock interface keeps the looks from `config.json`.
- If you installed the customer pages, run the install command again after every change of `branding.json`. The "page not found" page may not load anything, so your name, logo and colour are written into it.

## The file

You can also write `branding.json` yourself. Every field is optional, and a mistake in one field never breaks a page. The format is described in [src/parts/brand/brand.ts](../src/parts/brand/brand.ts).

```json
{
  "name": "Acme Support",
  "tagline": "IT for everyone",
  "logo": "logo.svg",
  "accent": "#0f7b6c",
  "corners": 8,
  "signIn": { "title": "Welcome", "text": "Sign in with your work account." },
  "support": { "label": "Help", "url": "https://example.com/help" }
}
```

`address` is not about looks: it names the one address the interface is used at, see [install.md](install.md#an-address-of-its-own). The Branding page keeps it as it is on the server, and does not take it from a file you open.

Pictures can be addresses, files next to `branding.json`, or embedded as `data:image/…`.

## Special cases

- **Several domains** share this file. For a separate one, give the domain its own copy of the interface, see [install.md](install.md#several-domains-on-one-server).
- **On a phone's home screen**, the name comes from `manifest.webmanifest`, also next to `index.html`, and the picture is the server's `pwaLogo`. Edit that file if you use `pwa.icons` or want something else there.
- **If an extra style rule hides too much**, add `?css=off` to the address, before the `#`, to open the interface without them.
