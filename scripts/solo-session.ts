/**
 * Misst die Solo-Wahl des Profis über ganze Runden mit Pflichtsolo und Strafpunkten: Je zwei Plätze melden wie „Profi“
 * und wie „Schwer“ (die frühere Wahl des Profis), alle spielen die Karten als Profi (weniger Stichproben). Jede Runde
 * zweimal mit getauschten Plätzen. Ausgabe je Runde (JSON): Punkte je Spieler und Runde für „Profi“, Soli und Siege.
 * Aufruf: npx vite-node scripts/solo-session.ts [Runden] [Sekunden] [Start]
 */
import { type GameState, type Seat, PROFI_TUNING, applyAction, botAction, createGame, createRng, createSession, dealHands, nextGame, recordGame, resolveTableSettings } from '../packages/engine/src/index.ts';
import { actorOf } from './lib.ts';

const [rounds = '4', seconds = '60', start = '1'] = process.argv.slice(2);
Object.assign(PROFI_TUNING, { samples: 60, deepSamples: 20, search: { ...PROFI_TUNING.search, refine: 0 } });
const settings = resolveTableSettings({ playerCount: 4, rounds: Number(rounds) });

function session(seed: number, isNew: (player: number) => boolean) {
  let s = createSession(['A', 'B', 'C', 'D'], settings);
  const soli = { neu: [0, 0, 0], alt: [0, 0, 0] };
  for (let next = nextGame(s), deal = 0; next; next = nextGame(s), deal++) {
    let g: GameState = createGame(next.config, dealHands(seed * 1000 + deal, settings.rules));
    for (let k = 0; g.phase !== 'finished'; k++) {
      const seat: Seat = actorOf(g);
      const old = g.phase === 'reservations' && !isNew(next.seatPlayers[seat]!);
      g = applyAction(g, botAction(g, seat, old ? 'schwer' : 'profi', createRng(seed * 100003 + deal * 1009 + k))!);
    }
    const c = g.contract;
    if (c?.type === 'solo') {
      const t = soli[isNew(next.seatPlayers[c.soloist]!) ? 'neu' : 'alt'];
      const pts = g.result!.scores[c.soloist]!;
      t[0]!++;
      if (pts > 0) t[1]!++;
      t[2]! += pts;
    }
    s = recordGame(s, g, next);
  }
  return { totals: s.totals, soli, fines: s.penalties.filter((p) => p.points < 0).map((p) => isNew(p.player)) };
}

const end = Date.now() + Number(seconds) * 1000;
for (let seed = Number(start); Date.now() < end; seed++) {
  let diff = 0;
  const soli = { neu: [0, 0, 0], alt: [0, 0, 0] };
  const fines = { neu: 0, alt: 0 };
  for (const swap of [0, 1]) {
    const isNew = (p: number) => p % 2 === swap;
    const r = session(seed, isNew);
    r.totals.forEach((t, p) => (diff += isNew(p) ? t / 4 : 0));
    for (const k of ['neu', 'alt'] as const) r.soli[k].forEach((x, i) => (soli[k][i]! += x));
    for (const f of r.fines) fines[f ? 'neu' : 'alt']++;
  }
  console.log(JSON.stringify({ seed, diff, soli, fines }));
}
