/**
 * Startet den Testserver (server/dev-server.ts) für die Browser-Tests. Vite übersetzt dabei TypeScript
 * und die Pakete im Repo. Aufruf: node e2e/dev-server-runner.mjs [Port]
 */
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const vite = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const m = await vite.ssrLoadModule('/server/dev-server.ts');
const s = await m.startDevServer(Number(process.argv[2] ?? 8799));
console.log(`Testserver auf Port ${s.port}`);
