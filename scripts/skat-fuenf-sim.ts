/**
 * Skat zu fünft (alle spielen; zum Vergleich auch {"variant":"normal"}): Computer spielen viele Spiele gegeneinander, je Spiel eine JSON-Zeile. Daraus
 * lässt sich ablesen, wie oft der Alleinspieler je Spielart gewinnt und wie oft alle passen.
 *
 *   npx vite-node scripts/skat-fuenf-sim.ts mittel 1 1000 '{"partner":true,"winAt":81,"suit":6.5,"grand":7}'
 *
 * Stärke, erster Seed, Anzahl; dazu wahlweise mit Partner, andere Gewinngrenze und andere Reizschwellen.
 */
import { FORMATS, ISKO_RULES, PLAYABLE_FIVE, PLAYABLE_PARTNER, type SkatBotLevel, type SkatVariant, applyAction, createGame, createRng, dealCards, defaultConfig, skatBotAction } from '../packages/skat-engine/src/index.js';

const [level, from, count, json] = process.argv.slice(2);
const o = JSON.parse(json ?? '{}') as { variant?: SkatVariant; partner?: boolean; winAt?: number; suit?: number; grand?: number };
const variant = o.variant ?? 'fuenf-alle-spielen';
const players = FORMATS[variant].players;
const rules = { ...ISKO_RULES, partner: !!o.partner, ...(o.winAt ? { [o.partner ? 'partnerWinAt' : 'soloWinAt']: o.winAt } : {}) };
const limits = variant === 'normal' ? null : rules.partner ? PLAYABLE_PARTNER : PLAYABLE_FIVE[variant];
if (limits && o.suit) limits.suit = o.suit;
if (limits && o.grand) limits.grand = o.grand;

for (let seed = Number(from); seed < Number(from) + Number(count); seed++) {
  const { hands, skat } = dealCards(seed, variant);
  let g = createGame(defaultConfig(seed % players, rules, variant), hands, skat);
  const rng = createRng(seed * 7919 + 1);
  while (g.phase !== 'finished') g = applyAction(g, skatBotAction(g, g.turn!, level as SkatBotLevel, rng)!);
  const r = g.result!;
  // Augen der Alleinspieler-Partei.
  const eyes = r.soloist === null ? 0 : r.eyes[r.soloist]! + (r.partner === undefined ? 0 : r.eyes[r.partner]!);
  console.log(JSON.stringify({ seed, type: r.type, kind: r.declaration?.kind, won: r.won, eyes, over: r.ueberreizt, value: r.value, scores: r.scores, solo: r.soloist, partner: r.partner }));
}
