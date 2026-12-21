/**
 * Übungsaufgaben mit Profi nachrechnen: Zu jeder Aufgabe passende ganze Spielstände erzeugen (Vorgeschichte mit
 * der einfachen Spielregel, Bedingungen aus dem Aufgabentext), dann bewertet Profi die gezeigten Karten.
 * Aufruf: npx vite-node scripts/puzzle-check.ts [Aufgabe (ab 1)] [Stände je Aufgabe]
 */
import {
  type Card, type GameState, type Seat, DEFAULT_RULES, PROFI_TUNING, BOT_TUNING, applyAction, botAction, cardId, createDeck, createGame,
  createRng, isTrump, legalAnnouncements, legalPlays, parseCardId, simpleBotAction,
} from '../packages/engine/src/index.ts';
import { pimcScores } from '../packages/engine/src/pimc.ts';
import { PUZZLES, face } from '../packages/web/src/puzzles.ts';

type Spec = { voids?: [number, string][]; k: number; party: 're' | 'kontra'; reveal: boolean; ok?: (s: GameState, me: Seat) => boolean };
const ledSuit = (s: GameState, suit: string) => s.tricks.filter((t) => !isTrump(t.plays[0]!.card, 'karo') && t.plays[0]!.card.suit === suit).length;
const playedAny = (s: GameState, f: (c: Card) => boolean) => s.tricks.some((t) => t.plays.some((p) => f(p.card)));
export const SPECS: Spec[] = [
  { k: 6, party: 're', reveal: true },
  { voids: [[3, 'kreuz']], k: 6, party: 'kontra', reveal: true, ok: (s) => ledSuit(s, 'kreuz') === 1 && !playedAny(s, (c) => c.suit === 'karo' && c.rank === 'A') },
  { k: 6, party: 'kontra', reveal: true, ok: (s) => !playedAny(s, (c) => c.suit === 'kreuz' && !isTrump(c, 'karo')) },
  { k: 6, party: 'kontra', reveal: true },
  { k: 7, party: 'kontra', reveal: true },
  { k: 0, party: 'kontra', reveal: false },
  { k: 8, party: 'kontra', reveal: false, ok: (s) => ledSuit(s, 'herz') === 1 && ledSuit(s, 'kreuz') === 0 },
  { k: 9, party: 'kontra', reveal: false },
  { k: 7, party: 're', reveal: true, ok: (s) => playedAny(s, (c) => c.suit === 'herz' && c.rank === '10') },
];

export const REJ: Record<number, number> = {};
const rej = (n: number) => { REJ[n] = (REJ[n] ?? 0) + 1; return null; };
const RULES = { ...DEFAULT_RULES, pflichtsolo: false, maxSchwein: null };
const key = (c: Card) => `${c.suit}-${c.rank}`;

function take(pool: Card[], id: string): Card {
  const i = pool.findIndex((c) => cardId(c) === id) >= 0 ? pool.findIndex((c) => cardId(c) === id) : pool.findIndex((c) => key(c) === face(id));
  if (i < 0) throw new Error('Karte fehlt: ' + id);
  return pool.splice(i, 1)[0]!;
}

/** Ein passender Spielstand oder null. */
function build(pi: number, rng: () => number): { s: GameState; me: Seat } | null {
  const p = PUZZLES[pi]!; const spec = SPECS[pi]!;
  const me = p.trick.length as Seat; // Aufspieler im Stich ist Platz 0
  const roles: ('me' | 'partner' | 'gegner' | null)[] = [null, null, null, null];
  roles[me] = 'me';
  p.trick.forEach(([who], i) => (roles[i] = who.startsWith('Partner') ? 'partner' : 'gegner'));
  const free = [0, 1, 2, 3].filter((i) => roles[i] === null);
  const hasPartner = roles.includes('partner');
  free.sort(() => rng() - 0.5).forEach((i, j) => (roles[i] = !hasPartner && j === 0 ? 'partner' : 'gegner'));
  const party = (i: number) => (roles[i] === 'me' || roles[i] === 'partner' ? spec.party : spec.party === 're' ? 'kontra' : 're');
  const pool = createDeck(true);
  const hands: Card[][] = [[], [], [], []];
  for (const id of p.hand) hands[me]!.push(take(pool, id));
  const reserved: Card[] = [];
  p.trick.forEach(([, id], i) => { const c = take(pool, id); hands[i]!.push(c); reserved[i] = c; });
  // Kreuz Damen nach Parteien
  for (let i = 0; i < 4; i++) {
    const need = party(i) === 're' ? 1 : 0;
    const have = hands[i]!.filter((c) => key(c) === 'kreuz-D').length;
    if (have > need) return rej(57);
    if (have < need) { const j = pool.findIndex((c) => key(c) === 'kreuz-D'); if (j < 0) return rej(58); hands[i]!.push(pool.splice(j, 1)[0]!); }
  }
  if (pool.some((c) => key(c) === 'kreuz-D')) {
    // übrige Kreuz Dame darf niemand aus Kontra bekommen
    return rej(62);
  }
  // Wer im Stich nicht bedient hat, bekommt diese Farbe gar nicht erst.
  const colour = (c: Card) => (isTrump(c, 'karo') ? 'trumpf' : c.suit);
  const voids: (string | null)[] = [null, null, null, null];
  p.trick.forEach(([, id], i) => { if (i > 0 && colour(parseCardId(id)) !== colour(parseCardId(p.trick[0]![1]))) voids[i] = colour(parseCardId(p.trick[0]![1])); });
  for (const [i, c] of spec.voids ?? []) voids[i] = c;
  pool.sort(() => rng() - 0.5);
  const order = [0, 1, 2, 3].sort((a, b) => (voids[b] ? 1 : 0) - (voids[a] ? 1 : 0));
  for (const i of order) while (hands[i]!.length < 12) { const j = pool.findIndex((c) => colour(c) !== voids[i]); if (j < 0) return rej(70); hands[i]!.push(pool.splice(j, 1)[0]!); }
  const shown = new Set(p.hand);
  const myShown = hands[me]!.filter((c) => shown.has(cardId(c)));
  // Wer im Stich 1 aufspielt: bei k=0 Platz 0, sonst zufällig
  const first = (spec.k === 0 ? 0 : Math.floor(rng() * 4)) as Seat;
  let s = createGame({ rules: RULES, dealer: ((first + 3) % 4) as Seat, owesPflichtsolo: [false, false, false, false], forcedSoloist: null }, hands);
  for (let i = 0; i < 4; i++) s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: { type: 'gesund' } });
  if (s.phase !== 'playing') return rej(77);
  const partnerSeat = roles.indexOf('partner') as Seat;
  if (spec.reveal) s = applyAction(s, { type: 'announce', seat: partnerSeat, level: 're-kontra' });
  // Vorgeschichte (Karten aus der Aufgabe bleiben auf der Hand)
  const keep = (seat: Seat, c: Card) => (seat === me ? !myShown.some((x) => cardId(x) === cardId(c)) : cardId(c) !== cardId(reserved[seat] ?? c) || !reserved[seat]);
  while (s.tricks.length < spec.k) {
    const seat = s.turn!;
    const legal = legalPlays(s).filter((c) => keep(seat, c));
    if (!legal.length) return rej(85);
    const a = simpleBotAction(s, seat);
    const card = a?.type === 'play' && legal.some((c) => cardId(c) === a.card) ? a.card : cardId(legal[Math.floor(rng() * legal.length)]!);
    s = applyAction(s, { type: 'play', seat, card });
  }
  if (s.turn !== 0) return rej(90);
  if (spec.ok && !spec.ok(s, me)) return rej(91);
  for (let i = 0; i < p.trick.length; i++) {
    const c = reserved[i]!;
    if (!legalPlays(s).some((x) => cardId(x) === cardId(c))) return rej(94);
    s = applyAction(s, { type: 'play', seat: i as Seat, card: cardId(c) });
  }
  if (s.turn !== me) return rej(97);
  return { s, me };
}

const only = process.argv[2] ? [Number(process.argv[2]) - 1] : PUZZLES.map((_, i) => i);
const N = Number(process.argv[3] ?? 12);
const pimcOpts = { special: BOT_TUNING.special, careful: BOT_TUNING.careful, signals: BOT_TUNING.signals, exact: BOT_TUNING.endgame, exactTricks: PROFI_TUNING.exactTricks, inference: PROFI_TUNING.inference };
for (const pi of only) {
  const p = PUZZLES[pi]!;
  const rng = createRng(1000 + pi);
  const picks: Record<string, number> = {};
  const sums: Record<string, number> = {};
  let n = 0, tries = 0;
  while (n < N && tries < Number(process.env.TRIES ?? 200000)) {
    tries++;
    const b = build(pi, rng);
    if (!b) continue;
    n++;
    let { s } = b;
    const me = b.me;
    let a = botAction(s, me, 'profi', rng);
    while (a && a.type === 'announce') { s = applyAction(s, a); a = botAction(s, me, 'profi', rng); }
    const pick = a?.type === 'play' ? face(a.card) + (p.hand.some((id) => face(id) === face(a.card)) ? '' : '(versteckt)') : String(a?.type);
    picks[pick] = (picks[pick] ?? 0) + 1;
    const legal = legalPlays(s);
    const faces = legal.filter((c, i) => legal.findIndex((d) => key(d) === key(c)) === i && p.hand.some((id) => face(id) === key(c)));
    const sc = pimcScores(s, me, faces, 200, rng, pimcOpts);
    if (sc) faces.forEach((c, i) => (sums[key(c)] = (sums[key(c)] ?? 0) + sc[i]!));
  }
  const avg = Object.entries(sums).map(([k, v]) => [k, v / n] as const).sort((a, b) => b[1] - a[1]);
  console.log(`\n${pi + 1}. ${p.title}  (Stände ${n}, Versuche ${tries})  best=${p.best} ok=${p.ok ?? '-'}`);
  console.log('  Profi spielt:', JSON.stringify(picks));
  console.log('  Abgelehnt:', JSON.stringify(REJ));
  console.log('  Wert:', avg.map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' | '));
}
