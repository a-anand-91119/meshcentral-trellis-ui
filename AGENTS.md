# For coding agents

This is a web interface for an unchanged MeshCentral server (1.3.3). To install it for somebody, follow "For AI agents: install and set up" in [README.md](README.md). To change the code, read [CONTRIBUTING.md](CONTRIBUTING.md) first: it has the layout, the commands and the rules. The most important points:

- Before you say that something is done, run `npm run check`. It needs `npx playwright install chromium` once. For a small change, `npm run lint && npm test && npm run build` is enough while you work.
- Work with the sample version (`npm run dev`, port 5180). `npm run live` talks to a real server with real devices: do not start it, restart devices, run commands or change accounts there unless the person asked for exactly that.
- An area has the same functions in `live.ts` and `sample.ts`. Change both, and the matching line in `parity`.
- MeshCentral's messages are untyped, and it often answers "ok" before anything happened. Look at `meshuser.js`, `webserver.js` and `agents/meshcore.js` of the server instead of guessing a message.
- Style sheets are listed in `src/styles/all.css`. A page does not import its own.
- Never put real host names, people, addresses, tokens or pictures of real servers into code, tests, documents or commits. `.env.live.local` and `public/branding.json` stay on the computer they were made on.
