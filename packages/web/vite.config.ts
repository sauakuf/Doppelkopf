import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { type Plugin, type UserConfig, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Service Worker für die Offline-Nutzung (PWA): Nach dem Build werden alle Dateien aus dist/ in sw.js
 * als Liste zum Vorab-Speichern eingetragen. Die Version ist ein Hash über alle Inhalte, so dass jede
 * Änderung einen neuen Cache anlegt und alte Caches gelöscht werden.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'doppelkopf-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f);
          if (statSync(p).isDirectory()) walk(p);
          else if (f !== 'sw.js' && f !== 'icon.svg') files.push(relative(outDir, p).split('\\').join('/'));
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      const template = readFileSync(new URL('./src/sw-template.js', import.meta.url), 'utf8');
      // Vierfarbenblatt (cards4/) nur bei Bedarf: Der Service Worker speichert es erst beim ersten Gebrauch.
      const urls = ['./', ...files.filter((f) => !f.startsWith('cards4/')).map((f) => `./${f}`)];
      writeFileSync(join(outDir, 'sw.js'), template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(urls)));
    },
  };
}

// Relative Pfade (base './'), damit derselbe Build im Browser, als Artifact und später in Capacitor läuft.
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  build: { target: 'es2020' },
  // Vitest: die Browser-Tests in e2e/ laufen mit Playwright, nicht mit Vitest.
  test: { exclude: ['**/node_modules/**', 'e2e/**'] },
} as UserConfig);
