import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'rolldown';
import { expect, it } from 'vitest';

/**
 * Der Worker wird bei Cloudflare ohne Vite gebündelt: `import.meta.env` gibt es dort nicht. Die übrigen Tests
 * laufen mit Vite und merken das nicht, deshalb hier bündeln und in einem eigenen Node-Prozess laden.
 */
it('Worker startet ohne Vite-Umgebung', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'worker-'));
  try {
    const file = join(dir, 'worker.mjs');
    await build({ input: fileURLToPath(new URL('../../../server/worker.ts', import.meta.url)), platform: 'browser', treeshake: false, logLevel: 'silent', output: { file, format: 'esm', codeSplitting: false } });
    const script = `import(${JSON.stringify(pathToFileURL(file).href)}).then((m) => console.log(typeof m.default.fetch))`;
    expect(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }).trim()).toBe('function');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
