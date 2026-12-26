import { readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import { version } from './package.json';

const own = (req: IncomingMessage) => {
  const host = req.headers.host ?? '',
    from = req.headers.origin,
    site = req.headers['sec-fetch-site'];
  return (
    /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) &&
    (!from || from === `http://${host}`) &&
    (!site || site === 'same-origin' || site === 'none')
  );
};

/** Lets the Branding page save public/branding.json while developing. Only for pages this server handed out itself. */
const branding = (): Plugin => ({
  name: 'branding',
  apply: 'serve',
  configureServer: server => {
    server.middlewares.use('/branding.json', (req, res, next) => {
      // Vite only knows the public files that were there when it started, so this one is answered here.
      if (req.method === 'GET') {
        readFile(`${server.config.publicDir}/branding.json`).then(
          d => {
            res.setHeader('content-type', 'application/json');
            res.setHeader('cache-control', 'no-cache');
            res.end(d);
          },
          () => {
            res.statusCode = 404;
            res.end();
          },
        );
        return;
      }
      if (req.method !== 'PUT') return next();
      const end = (code: number) => {
        res.statusCode = code;
        res.end();
      };
      if (!own(req) || !req.headers.origin || !/^application\/json/.test(req.headers['content-type'] ?? ''))
        return end(403);
      const parts: Buffer[] = [];
      let size = 0;
      req.on('data', (d: Buffer) => {
        size += d.length;
        if (size > 8e6) {
          end(413);
          req.destroy();
        } else parts.push(d);
      });
      req.on('end', () => {
        try {
          const text = Buffer.concat(parts).toString('utf8');
          JSON.parse(text);
          writeFile(`${server.config.publicDir}/branding.json`, text).then(
            () => end(204),
            () => end(500),
          );
        } catch {
          end(400);
        }
      });
    });
  },
});

/**
 * "npm run live" passes everything under /mesh to a real MeshCentral server, so the browser only ever talks to this computer.
 * MeshCentral refuses pages from other origins. The proxy presents the server's own origin, so it has to do that check itself:
 * only pages it served, opened on this computer, get through.
 */
function mesh(env: Record<string, string>): ProxyOptions {
  const target = env.MESH_SERVER.replace(/\/$/, ''),
    origin = env.MESH_ORIGIN || target;
  return {
    target,
    ws: true,
    changeOrigin: true,
    secure: env.MESH_SELF_SIGNED !== '1',
    headers: { host: new URL(origin).host },
    rewrite: path => path.replace(/^\/mesh/, ''),
    bypass: req => (own(req) ? undefined : false),
    configure: proxy => {
      const asServer = (out: { setHeader(k: string, v: string): unknown; removeHeader(k: string): void }) => {
        out.setHeader('origin', origin);
        out.removeHeader('referer');
      };
      proxy.on('proxyReq', out => asServer(out));
      proxy.on('proxyReqWs', (out, req, socket) => {
        if (!own(req)) {
          out.destroy();
          socket.destroy();
          return;
        }
        asServer(out);
      });
      // The session cookie is marked Secure. This hop is plain http on the loopback address, which Safari would refuse.
      proxy.on('proxyRes', res => {
        const c = res.headers['set-cookie'];
        if (c) res.headers['set-cookie'] = c.map(x => x.replace(/;\s*secure/i, ''));
      });
    },
  };
}

const SAMPLE = /\/src\/(data\/(seed|files)|sample\/[^/]+|parts\/(.+\/)?sample)\.ts$/;

/** Stops a build for a real server that has invented data in it. */
const noSample = (): Plugin => ({
  name: 'no-sample',
  apply: (config, { command }) => command === 'build' && config.mode === 'live',
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle))
      if (file.type === 'chunk')
        for (const [id, m] of Object.entries(file.modules))
          if (SAMPLE.test(id) && m.renderedLength) this.error(`${id} is sample data and must not be in this build`);
  },
});

/**
 * MeshCentral sends files over HTTP/1.1, uncompressed, and the browser asks about every one of them again on every visit. So few files matter more here
 * than small ones. `start` is what the sign-in page needs, `app` the pages around the device list, `device` a device page. Everything else loads when it is opened.
 */
const files = (): {
  plugin: Plugin;
  groups: {
    name: string;
    priority: number;
    test?: (id: string) => boolean;
    tags?: ['$initial'];
    minShareCount?: number;
  }[];
} => {
  const parts: Record<string, Set<string>> = { app: new Set(), device: new Set() };
  return {
    plugin: {
      name: 'files',
      apply: 'build',
      renderStart() {
        const walk = (id: string, seen: Set<string>) => {
          if (seen.has(id)) return;
          seen.add(id);
          this.getModuleInfo(id)?.importedIds.forEach(x => walk(x, seen));
        };
        for (const id of this.getModuleIds()) {
          if (id.endsWith('/src/app.tsx')) walk(id, parts.app);
          if (id.endsWith('/src/parts/device/page.tsx')) walk(id, parts.device);
        }
        if (!parts.app.size || !parts.device.size)
          throw new Error('vite.config.ts: app.tsx or parts/device/page.tsx is gone, so the files cannot be grouped');
      },
      // Whoever gets the built files gets the licence with them.
      async generateBundle() {
        const source = await readFile(new URL('./LICENSE', import.meta.url), 'utf8');
        this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source });
      },
    },
    groups: [
      { name: 'start', priority: 9, tags: ['$initial'] },
      { name: 'xterm', priority: 8, test: id => /\/@xterm\/.*\.m?js$/.test(id) },
      {
        name: 'world',
        priority: 8,
        test: id => /\/(world-atlas|d3-geo|topojson-client|d3-array|internmap)\//.test(id),
      },
      { name: 'app', priority: 7, test: id => parts.app.has(id) },
      { name: 'device', priority: 6, test: id => parts.device.has(id) },
      { name: 'more', priority: 1, minShareCount: 2 },
    ],
  };
};

// base './' keeps every asset path relative, so the build works from any folder,
// including meshcentral-web/public/next/ on a MeshCentral server.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'MESH_'),
    grouped = files();
  return {
    base: './',
    plugins: [react(), branding(), grouped.plugin, noSample()],
    define: { 'import.meta.env.VITE_VERSION': JSON.stringify(version) },
    // The styles use light-dark() and :has(), which these browsers and everything newer have.
    build: {
      target: 'es2022',
      cssTarget: ['chrome123', 'edge123', 'firefox121', 'safari17.5'],
      chunkSizeWarningLimit: 900,
      license: { fileName: 'licenses.md' },
      rolldownOptions: {
        // The sample data prepares itself when it is loaded. A build for a real server uses none of it, so none of it goes in.
        treeshake: { moduleSideEffects: [{ test: SAMPLE, sideEffects: mode !== 'live' }] },
        output: { codeSplitting: { groups: grouped.groups } },
        // The groups above decide what is in which file, so an import() that saves nothing by itself is no mistake.
        checks: { ineffectiveDynamicImport: false },
      },
    },
    server: {
      watch: { ignored: ['**/public/branding.json'] },
      ...(mode === 'live' ? { proxy: { '/mesh/': mesh(env) } } : {}),
    },
  };
});
