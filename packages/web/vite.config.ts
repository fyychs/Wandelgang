import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { lingui } from '@lingui/vite-plugin';
import { transformSync } from 'esbuild';
import { defineConfig, type Plugin } from 'vite';
import { SOURCE_CODE_URL } from '../shared/src/data/project.ts';
import { formatLicenseNotices, packageRootsOf, readPackageNotice, type PackageNotice } from './build/licenseNotices.ts';

const webRoot = import.meta.dirname;
const repoRoot = path.resolve(webRoot, '../..');

function readRootVersion(): string {
  const versionPath = path.resolve(repoRoot, 'VERSION');
  if (fs.existsSync(versionPath)) {
    const value = fs.readFileSync(versionPath, 'utf8').trim();
    if (value.length > 0) return value;
  }
  return '0.1.0';
}

function minifyJs(code: string): string {
  return transformSync(code, { loader: 'js', minify: true, legalComments: 'none' }).code;
}

/**
 * Serves and emits the synchronous anti-flash theme bootstrap script (`/theme-init.js`) minified so dark and
 * pure-black modes never flash white on first paint (S11, S33) while staying compatible with strict CSP (`script-src 'self'`)
 * and leaving no readable source in the shipped bundle (S32).
 */
function themeInitPlugin(): Plugin {
  const sourcePath = path.resolve(webRoot, 'src/sw/theme-init.source.js');
  return {
    name: 'wandelgang-theme-init',
    transformIndexHtml(html) {
      return html.replace('</head>', '    <script src="/theme-init.js"></script>\n  </head>');
    },
    configureServer(server) {
      server.middlewares.use('/theme-init.js', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.end(fs.readFileSync(sourcePath, 'utf8'));
      });
    },
    writeBundle(options) {
      const outDir = options.dir ?? path.resolve(webRoot, 'dist');
      const source = fs.readFileSync(sourcePath, 'utf8');
      fs.writeFileSync(path.join(outDir, 'theme-init.js'), minifyJs(source), 'utf8');
    },
  };
}

/**
 * Generates and minifies `dist/sw.js` with a version hash derived from built `index.html` and the precache asset list (S32).
 */
function serviceWorkerPlugin(): Plugin {
  const templatePath = path.resolve(webRoot, 'src/sw/sw.template.js');
  return {
    name: 'wandelgang-service-worker',
    apply: 'build',
    writeBundle(options, bundle) {
      const outDir = options.dir ?? path.resolve(webRoot, 'dist');
      const indexAsset = bundle['index.html'];
      const html = indexAsset?.type === 'asset' ? String(indexAsset.source) : '';
      const referenced = [...html.matchAll(/(?:src|href)="(\/(?:assets\/[^"]+|icon\.svg|favicon\.svg|manifest\.json|theme-init\.js))"/g)]
        .map((m) => m[1])
        .filter((item): item is string => typeof item === 'string');
      // Every emitted asset, not only what index.html names: the language files are loaded later with import(), before
      // the worker controls the first page, so without this the app had no language file offline and started blank
      const emitted = Object.keys(bundle)
        .filter((file) => file.startsWith('assets/'))
        .map((file) => `/${file}`);
      const precache = Array.from(
        new Set(['/', '/manifest.json', '/icon.svg', '/favicon.svg', '/theme-init.js', ...referenced, ...emitted])
      );
      const version = crypto.createHash('sha256').update(html).digest('hex').slice(0, 12);
      const template = fs.readFileSync(templatePath, 'utf8');
      const populated = template.replace('__WANDELGANG_VERSION__', version).replace('__WANDELGANG_PRECACHE__', JSON.stringify(precache));
      fs.writeFileSync(path.join(outDir, 'sw.js'), minifyJs(populated), 'utf8');
    },
  };
}

/**
 * Serves and emits the stylesheets of the standalone legal pages (privacy.html, the server's imprint.html; S47) from the
 * one copy in src/styles: `/amsy.css` is the AMSY copy with the app's green roles (ADR 0002), `/legal.css` AMSY's legal
 * page form, loaded after it. Minified in the build like the bundle (S32).
 */
function legalStylesPlugin(): Plugin {
  const styles = path.resolve(webRoot, 'src/styles');
  const sheets: Record<string, string[]> = {
    'amsy.css': ['amsy.css', 'lmu-theme.css'],
    'legal.css': ['legal.css'],
  };
  const read = (name: string): string => (sheets[name] ?? []).map((file) => fs.readFileSync(path.join(styles, file), 'utf8')).join('\n');
  return {
    name: 'wandelgang-legal-styles',
    configureServer(server) {
      for (const name of Object.keys(sheets)) {
        server.middlewares.use(`/${name}`, (_req, res) => {
          res.setHeader('Content-Type', 'text/css; charset=utf-8');
          res.end(read(name));
        });
      }
    },
    generateBundle() {
      for (const name of Object.keys(sheets)) {
        const source = transformSync(read(name), { loader: 'css', minify: true, legalComments: 'none' }).code;
        this.emitFile({ type: 'asset', fileName: name, source });
      }
    },
  };
}

/**
 * Emits `licenses.txt` next to the bundle with the license notice of every npm package the bundle includes (AGPL
 * section 13 aside, MIT, ISC, BSD and Apache-2.0 ask that their notices travel with the code); Settings links it.
 */
function licensesPlugin(): Plugin {
  return {
    name: 'wandelgang-licenses',
    apply: 'build',
    generateBundle() {
      const notices = [...packageRootsOf(this.getModuleIds())]
        .map((root) => readPackageNotice(root))
        .filter((notice): notice is PackageNotice => notice !== null);
      const header = [
        `Wandelgang ${readRootVersion()}`,
        '',
        `Wandelgang is free software under the GNU Affero General Public License, version 3 or later. Source code: ${SOURCE_CODE_URL}`,
        '',
        'The app includes code from the npm packages below. Their licenses ask that these notices travel with the code.',
      ].join('\n');
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: formatLicenseNotices(notices, header) });
    },
  };
}

export default defineConfig({
  root: webRoot,
  plugins: [
    lingui({ macroTransform: true }),
    react(),
    tailwindcss(),
    themeInitPlugin(),
    serviceWorkerPlugin(),
    licensesPlugin(),
    legalStylesPlugin(),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(readRootVersion()),
  },
  resolve: {
    alias: {
      '@wandelgang/shared': path.resolve(webRoot, '../shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      // The server renders the imprint from its IMPRINT_* settings (ADR 0007); the links at the foot of each tab reach it
      '/imprint.html': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: path.resolve(webRoot, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
});
