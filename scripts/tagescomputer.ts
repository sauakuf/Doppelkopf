/**
 * Friert die Computer für das Blatt des Tages eines Spiels ein: bündelt ihre Stufe samt Kartenregeln in eine eigene
 * Datei. Alle sollen an einem Tag gegen dieselben Computer spielen, auch wenn die Computer in der Engine an diesem
 * Tag geändert werden oder jemand noch die App von gestern offen hat.
 *
 *   npx vite-node scripts/tagescomputer.ts skat|schafkopf|stiche
 *
 * Nur ausführen, wenn die Computer des Tages wirklich neu werden sollen (siehe README, „Blatt des Tages“).
 */
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const GAMES = {
  skat: { name: 'Skat', bot: '../packages/skat-engine/src/skat-bot.ts', action: 'skatBotAction', frozen: 'frozenSkatAction', level: 'mittel' },
  schafkopf: { name: 'Schafkopf', bot: '../packages/schafkopf-engine/src/bot.ts', action: 'schafkopfBotAction', frozen: 'frozenSchafkopfAction', level: 'mittel' },
  stiche: { name: 'Stiche ansagen', bot: '../packages/stiche-engine/src/bot.ts', action: 'botAction', frozen: 'frozenStAction', level: 'schwer' },
};
const id = process.argv[2] as keyof typeof GAMES;
const game = GAMES[id];
if (!game) throw new Error(`Welches Spiel? ${Object.keys(GAMES).join(', ')}`);

const ENTRY = '\0tagescomputer';
const STUB = '\0nicht-gebraucht';
/** Nur für „Meister“ und stärker beim Skat: bleibt draußen, sonst käme das ganze gelernte Netz mit. */
const UNUSED = /skat-(pro|god|dd)\.js$/;
const NO_PRO = ['proAction', 'proSetup', 'proCard', 'godAction', 'ddAtLeast', 'bidAdvice', 'bidAtStake', 'swing'];

await build({
  input: ENTRY,
  logLevel: 'warn',
  // Nur mitnehmen, was die Computer wirklich brauchen.
  treeshake: { moduleSideEffects: false },
  plugins: [
    {
      name: 'tagescomputer',
      resolveId(source) {
        if (source === ENTRY) return source;
        return UNUSED.test(source) ? STUB : undefined;
      },
      load(source) {
        if (source === STUB) return `const no = () => { throw new Error('nicht eingefroren'); };\nexport { ${NO_PRO.map((n) => `no as ${n}`).join(', ')} };`;
        if (source === ENTRY)
          return `import { createRng } from ${JSON.stringify(path('../packages/core/src/index.ts'))};
import { ${game.action} } from ${JSON.stringify(path(game.bot))};
export const ${game.frozen} = (state, seat, seed) => ${game.action}(state, seat, '${game.level}', createRng(seed));`;
        return undefined;
      },
    },
  ],
  output: {
    file: path(`../packages/web/src/games/${id}/tagescomputer.js`),
    format: 'esm',
    codeSplitting: false,
    comments: false,
    banner: `// Eingefrorene Computer für das Blatt des Tages (${game.name}). Erzeugt von scripts/tagescomputer.ts, nicht von Hand ändern.`,
  },
});
