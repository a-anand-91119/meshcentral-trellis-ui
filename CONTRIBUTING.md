# Taking part

## Start

You need Node.js 22.18 or newer.

```sh
npm ci
npm run dev                          # sample data, http://127.0.0.1:5180
npm run live                         # a real server, see "Try it first" in the README
npx playwright install chromium      # once, for the page test and the pictures
npm run check                        # everything the automatic checks run
```

| Command | What it does |
| --- | --- |
| `npm run lint` | Formatting and common mistakes. `npm run format` puts the formatting right |
| `npm test` | Texts of the agent, search, installer. No browser, a few seconds |
| `npm run build` | Types, then the sample version in `dist` |
| `npm run test:pages` | Every page of the sample version, as on a desktop and on a phone |
| `npm run build:live` | The version for a server, in `dist-live` |
| `npm run screenshots` | The pictures in `docs/screenshots`, always from sample data |

## How it is built

- `src/parts/<area>` holds one area each. `api.ts` says what the area can ask for, `live.ts` answers from a server, `sample.ts` from memory. Pages only use the api, so the sample version shows everything the real one can. A build for a real server must not contain sample data: `vite.config.ts` leaves it out and stops the build if some is left.
- `src/live` is the connection to the server: sign-in, control channel, relays to devices, rights.
- `src/viewers` are desktop, terminal and files.
- `src/styles/all.css` lists every style sheet, in a fixed order. Pages do not import their own.
- `server` holds the installer and the pages for customers.
- `parity` lists what the stock interface can do, where it is here, and how it was tested. Change the line when you change the feature.

**Few, large files.** MeshCentral sends files one by one and uncompressed, and the browser asks about each of them again on every visit. So the build makes a few large files: `start` is all that the sign-in page needs, `app` and `device` follow, everything else loads when it is opened. `vite.config.ts` decides what goes where. Something that `src/main.tsx` or `src/root.tsx` imports, directly or through others, makes the sign-in page slower.

**Dependencies of effects are chosen by hand.** Some effects leave a value out on purpose, for example to ask the server once for each device and not on every change of it. So the lint rule for them is off. Take care when you change one.

## Rules

1. **Nothing is added to MeshCentral.** No plugin, no server code, no changed agent. If the server cannot do it, this interface cannot either, and says so.
2. **The server decides.** Rights are checked there. Here they only decide what is shown.
3. **Never say that something happened unless the server or the device confirmed it.** Say "asked" or "sent" where that is all we know.
4. **Texts from devices, users and the server are untrusted.** They are shown as text, never as HTML.
5. **No requests to other servers** unless the person turned it on, as for the street map. Fonts, icons and the world map are included. Direct connections (WebRTC) use the servers from MeshCentral's own settings.
6. **Only invented data** in samples, tests, pictures and issues: `example.com`, and addresses from the ranges for documentation.
7. If you adapt code from MeshCentral, say so at the top of the file, as the others do.

## Making a release

1. Write what changed in `CHANGELOG.md`, and put the new version and the day there, in `package.json`, `package-lock.json` (`npm install --package-lock-only`) and `CITATION.cff`. A test compares them.
2. Push that, wait for the checks, then push a tag with the same version: `git tag -a v0.2.0 -m "Trellis for MeshCentral 0.2.0"` and `git push origin v0.2.0`.
3. GitHub builds the package and publishes the release, see [release.yml](.github/workflows/release.yml).
