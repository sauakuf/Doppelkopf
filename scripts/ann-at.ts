/** Würde „schwer“ an dieser Stelle (vor actions[idx]) ansagen? Aufruf: <Datei> <idx> <Sitz> [Läufe] */
import { type Seat, applyActions, botAction, createRng } from '../packages/engine/src/index.ts';
import { loadShared, startOf } from './lib.ts';

const [file, idx, seat, runs = '5'] = process.argv.slice(2);
const g = await loadShared(file!);
const s = applyActions(startOf(g), g.actions.slice(0, Number(idx)));
const out = Array.from({ length: Number(runs) }, (_, i) => {
  const a = botAction(s, Number(seat) as Seat, 'schwer', createRng(i + 1));
  return a?.type === 'announce' ? a.level : a?.type === 'play' ? 'spielt ' + a.card : String(a);
});
console.log(out);
