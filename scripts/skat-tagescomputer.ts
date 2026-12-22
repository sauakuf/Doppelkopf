/**
 * Friert die Computer für das Skat-Blatt des Tages ein: bündelt „Könner“ (`mittel`) samt Kartenregeln in eine eigene
 * Datei. Alle sollen an einem Tag gegen dieselben Computer spielen, auch wenn die Skat-Computer in der Engine an
 * diesem Tag geändert werden oder jemand noch die App von gestern offen hat.
 *
 *   npx vite-node scripts/skat-tagescomputer.ts
 *
 * Nur ausführen, wenn die Computer des Tages wirklich neu werden sollen (siehe README, „Blatt des Tages für Skat“).
 */
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const ENTRY = '\0tagescomputer';
const STUB = '\0nicht-gebraucht';
/** Nur für „Meister“ und stärker: bleibt draußen, sonst käme das ganze gelernte Netz mit. */
const UNUSED = /skat-(pro|god|dd)\.js$/;

await build({
  input: ENTRY,
  logLevel: 'warn',
  plugins: [
    {
      name: 'tagescomputer',
      resolveId(id) {
        if (id === ENTRY) return id;
        return UNUSED.test(id) ? STUB : undefined;
      },
      load(id) {
        if (id === STUB) return `const no = () => { throw new Error('nicht eingefroren'); };\nexport { no as proAction, no as proSetup, no as godAction, no as ddAtLeast };`;
        if (id === ENTRY)
          return `import { createRng } from ${JSON.stringify(path('../packages/core/src/index.ts'))};
import { skatBotAction } from ${JSON.stringify(path('../packages/skat-engine/src/skat-bot.ts'))};
export const frozenSkatAction = (state, seat, seed) => skatBotAction(state, seat, 'mittel', createRng(seed));`;
        return undefined;
      },
    },
  ],
  output: {
    file: path('../packages/web/src/games/skat/tagescomputer.js'),
    format: 'esm',
    codeSplitting: false,
    comments: false,
    banner: '// Eingefrorene Computer für das Skat-Blatt des Tages. Erzeugt von scripts/skat-tagescomputer.ts, nicht von Hand ändern.',
  },
});
