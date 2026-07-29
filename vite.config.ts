/// <reference types="vitest" />
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PROCESSED = path.join(ROOT, 'data', 'processed');

/**
 * Serves `data/processed/` at `/data/` in dev, and copies it into `dist/data/`
 * on build. The processed dataset therefore exists exactly once in the
 * repository — it is not duplicated into `public/`.
 */
function processedData(): Plugin {
  return {
    name: 'trafalgar-processed-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.startsWith('/data/')) return next();
        const file = path.join(PROCESSED, url.slice('/data/'.length));
        if (!file.startsWith(PROCESSED) || !existsSync(file)) return next();
        res.setHeader('Content-Type', url.endsWith('.geojson') ? 'application/geo+json' : 'application/json');
        res.end(readFileSync(file));
        return undefined;
      });
    },
    closeBundle() {
      const out = path.join(ROOT, 'dist', 'data');
      mkdirSync(out, { recursive: true });
      for (const name of [
        'ships.json',
        'timeline.json',
        'tracks.json',
        'dispatches.json',
        'sources.json',
        'geography.geojson',
      ]) {
        const from = path.join(PROCESSED, name);
        if (existsSync(from)) cpSync(from, path.join(out, name));
      }
    },
  };
}

/**
 * The absolute address the site is served from.
 *
 * Only the link-preview tags need it: Facebook and the rest fetch the page from
 * their own servers and will not resolve a relative image URL. Everything else
 * in the build stays relative, so the app still runs from any subdirectory.
 * Override with SITE_URL when deploying somewhere else.
 */
const SITE_URL = (
  process.env.SITE_URL ?? 'https://files.alexkent.com/files/trafalgar/'
).replace(/\/*$/, '/');

function siteUrl(): Plugin {
  return {
    name: 'trafalgar-site-url',
    transformIndexHtml(html) {
      return html.replaceAll('__SITE_URL__', SITE_URL);
    },
  };
}

/*
 * The version the running application reports.
 *
 * It used to be typed out a second time in `src/app/App.tsx`, which meant the
 * number on the Diagnostics screen could disagree with the number in the
 * offline package manifest — and the whole point of showing it is to tell a
 * viewer which build their phone is actually holding. There is now one source
 * for it, and this is it.
 */
const PKG_VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string })
  .version;

export default defineConfig(({ command }) => ({
  // Production may be installed in any subdirectory, so runtime asset URLs
  // must remain relative to the installation rather than to the domain root.
  base: command === 'build' ? './' : '/',
  define: { __APP_VERSION__: JSON.stringify(PKG_VERSION) },
  plugins: [react(), processedData(), siteUrl()],
  resolve: { alias: { '@': path.join(ROOT, 'src') } },
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          pixi: ['pixi.js'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  server: { port: 5173, host: true },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx', 'tests/integration/**/*.test.tsx'],
    setupFiles: ['tests/setup.ts'],
    css: false,
  },
}));
