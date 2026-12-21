/**
 * Jede Faustregel des Profi (Meister) einzeln prüfen, nur dort, wo sie eingreift: Profi spielt ein Blatt mit allen
 * vier Sitzen (fester Zufall je Entscheidung). Für jede Regel und jeden Sitz wird vermerkt, ob die Regel bei einem
 * seiner Züge die Auswahl geändert hätte. Nur dann wird das Blatt noch einmal gespielt, mit diesem einen Sitz
 * umgeschaltet (aktive Regel aus bzw. abgeschaltete Regel an), und seine Spielpunkte werden verglichen. Greift die
 * Regel nie, verliefe das Spiel gleich (Unterschied genau 0).
 * Aufruf: npx vite-node scripts/rule-check.ts [Blätter] [Start] [Regeln, Komma] → JSON-Zeile
 */
import {
  DEFAULT_RULES, PROFI_TUNING, type GameState, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, legalPlays,
  tableRules, visibleSchweine,
} from '../packages/engine/src/index.ts';

const [n = '20', start = '0', list] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const BASE_OFF = [...PROFI_TUNING.rulesOff];
const RULES = (list ?? 'aces,noTrump10Lead,topLead,soloNoTrumpLead,lastNoValue,lastLow,ruffLast,dulleHome,soloSmear,dulle,partner,noSmear,aceKeep,karo10,ruffHigh').split(',');
/** Regelsatz, wenn Regel r umgeschaltet ist. */
const toggled = (r: string) => (BASE_OFF.includes(r) ? BASE_OFF.filter((x) => x !== r) : [...BASE_OFF, r]);
const actor = (s: GameState) => (s.turn ?? (s.contract?.type === 'armut' ? (s.phase === 'armut-geben' ? s.contract.poor : s.contract.partner) : 0)) as Seat;
const key = (cs: { suit: string; rank: string }[]) => cs.map((c) => c.suit + c.rank).sort().join(',');

function play(seed: number, offFor: (seat: Seat) => string[], watch?: (s: GameState, seat: Seat) => void): GameState {
  let s = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(seed, rules));
  while (s.phase !== 'finished') {
    const seat = actor(s);
    if (watch && s.phase === 'playing' && s.turn === seat) watch(s, seat);
    PROFI_TUNING.rulesOff = offFor(seat);
    const a = botAction(s, seat, 'profi', createRng(seed * 1009 + s.actions.length * 7919 + seat));
    PROFI_TUNING.rulesOff = BASE_OFF;
    s = applyAction(s, a!);
  }
  return s;
}

const res: Record<string, { binds: number; diffs: number[] }> = Object.fromEntries(RULES.map((r) => [r, { binds: 0, diffs: [] }]));
for (let d = 0; d < Number(n); d++) {
  const seed = Number(start) + d + 1;
  const binding = new Map<string, Set<Seat>>(RULES.map((r) => [r, new Set()]));
  const base = play(seed, () => BASE_OFF, (s, seat) => {
    const legal = legalPlays(s);
    const faces = legal.filter((c, i) => legal.findIndex((x) => x.suit === c.suit && x.rank === c.rank) === i);
    if (faces.length < 2) return;
    const view = visibleSchweine(s, seat);
    const now = key(tableRules(view, seat, faces, BASE_OFF));
    const pick = (off: string[]) => {
      PROFI_TUNING.rulesOff = off;
      const a = botAction(s, seat, 'profi', createRng(seed * 1009 + s.actions.length * 7919 + seat));
      PROFI_TUNING.rulesOff = BASE_OFF;
      return a?.type === 'play' ? a.card.slice(0, -2) : JSON.stringify(a);
    };
    let mine: string | null = null;
    for (const r of RULES) {
      if (binding.get(r)!.has(seat) || key(tableRules(view, seat, faces, toggled(r))) === now) continue;
      // Nur wenn sich die gewählte Karte wirklich ändert, verläuft das Spiel anders.
      mine ??= pick(BASE_OFF);
      if (pick(toggled(r)) !== mine) binding.get(r)!.add(seat);
    }
  }).result!.scores;
  for (const r of RULES)
    for (const k of binding.get(r)!) {
      res[r]!.binds++;
      const g = play(seed, (x) => (x === k ? toggled(r) : BASE_OFF));
      res[r]!.diffs.push(g.result!.scores[k]! - base[k]!);
    }
}
console.log(JSON.stringify({ deals: Number(n), active: RULES.filter((r) => !BASE_OFF.includes(r)), res }));
