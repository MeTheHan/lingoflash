import { build } from 'vite';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
const publicDir = resolve(rootDir, 'public');
const isWatch = process.argv.includes('--watch');

function copyStaticAssets() {
  if (!existsSync(distDir)) {
    mkdirSync(distDir, { recursive: true });
  }
  if (existsSync(publicDir)) {
    cpSync(publicDir, distDir, { recursive: true });
  }
}

async function runBuild() {
  if (!isWatch && existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }
  mkdirSync(distDir, { recursive: true });

  // 1. Build popup, options, and background service worker (ESM)
  await build({
    root: resolve(rootDir, 'src'),
    base: './',
    publicDir: false,
    logLevel: 'info',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: 'esbuild',
      target: 'es2022',
      watch: isWatch ? {} : null,
      rollupOptions: {
        input: {
          'popup/index': resolve(rootDir, 'src/popup/index.html'),
          'options/index': resolve(rootDir, 'src/options/index.html'),
          background: resolve(rootDir, 'src/background/service-worker.ts'),
        },
        output: {
          entryFileNames: (chunkInfo) => {
            if (chunkInfo.name === 'background') return 'background.js';
            return '[name].js';
          },
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
  });

  // 2. Build content script as a single self-contained IIFE bundle (required for MV3 content_scripts)
  await build({
    root: rootDir,
    publicDir: false,
    logLevel: 'info',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: 'esbuild',
      target: 'es2022',
      watch: isWatch ? {} : null,
      lib: {
        entry: resolve(rootDir, 'src/content/index.ts'),
        name: 'LingoFlashContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          extend: true,
        },
      },
    },
  });

  // 3. Copy manifest.json and icons
  copyStaticAssets();
  console.log('\n[LingoFlash] Build complete -> dist/\n');
}

runBuild().catch((err) => {
  console.error('[LingoFlash] Build failed:', err);
  process.exit(1);
});
