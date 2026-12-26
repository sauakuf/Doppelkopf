import { createRng } from '@doppelkopf/core';
import { applyAction, createGame } from './game.js';
import { partyWinChance } from './pimc.js';
import { partyLevel } from './scoring.js';
import { BOT_TUNING, PROFI_TUNING, chooseAnnouncement, soloDefenseChance, visibleSchweine } from './smart-bot.js';
import type { AnnouncementLevel, GameState, Party, Seat } from './types.js';

/** Hinweis zu einer An- oder Absage. */
export interface AnnouncementReview {
  /** `missed`: „Meister“ hätte angesagt, die eigene Partei tat es nie; `bold`: angesagt, obwohl die Aussicht zu schlecht war. */
  kind: 'missed' | 'bold';
  /** Stichnummer (ab 1). */
  trick: number;
  /** Wie viele Karten im ganzen Spiel davor schon lagen. */
  cardsBefore: number;
  level: AnnouncementLevel;
  party: Party;
  /** Geschätzte Chance (0–1), das Spiel mit dieser Ansage zu gewinnen. */
  chance: number;
}

/**
 * Ab dieser Aussicht lohnt sich eine Ansage. Re und Kontra erhöhen nur den Einsatz; eine verfehlte Absage verliert
 * dagegen das ganze Spiel. Gemessen mit `scripts/announce-review.ts`, siehe README.
 */
export const announcementWorth = (level: AnnouncementLevel): number => (level === 're-kontra' ? 0.5 : 0.7);

/** So oft muss `profi` hintereinander ansagen wollen, damit eine fehlende Ansage erwähnt wird (er schätzt mit Zufall). */
const MASTER_TRIES = 3;

/** Gewinnchance der eigenen Partei mit den bisherigen Ansagen, nur mit dem Wissen von `seat`, wie bei den Computern geschätzt. */
function winChance(state: GameState, seat: Seat, samples: number): number | null {
  const c = state.contract;
  if (c?.type === 'solo' && c.soloist !== seat && !state.bonn) {
    // `soloDefenseChance` rechnet mit fester Stichprobe: mehrere Läufe mitteln.
    const runs = Array.from({ length: Math.ceil(samples / BOT_TUNING.soloKontraSamples) }, (_, i) => soloDefenseChance(state, seat, createRng(4711 + i))).filter((x) => x !== null);
    return runs.length ? runs.reduce((a, x) => a + x, 0) / runs.length : null;
  }
  return partyWinChance(state, seat, samples, createRng(4711), undefined, samples * 3, PROFI_TUNING.search.inference);
}

/**
 * Spielbericht: Wo hätte „Meister“ (`profi`) Re oder Kontra angesagt, und welche eigenen Ansagen waren zu mutig? Blind
 * gerechnet, nur mit dem Wissen des Spielers in dem Moment. Fehlende Absagen kommen nicht vor: Die Computer sagen nur
 * ab, was rechnerisch schon sicher ist, und so früh ist es das praktisch nie.
 */
export function reviewAnnouncements(game: GameState, seat: Seat, samples = 400): AnnouncementReview[] {
  let s = createGame(game.config, game.initialHands);
  const out: AnnouncementReview[] = [];
  let cardsBefore = 0;
  let missed = false;
  for (const a of game.actions) {
    if (s.phase === 'playing' && a.type !== 'declare' && a.seat === seat) {
      const party = s.parties[seat];
      const view = visibleSchweine(s, seat);
      const add = (kind: AnnouncementReview['kind'], level: AnnouncementLevel, chance: number) => out.push({ kind, trick: s.tricks.length + 1, cardsBefore, level, party: party!, chance });
      if (a.type === 'announce') {
        const chance = winChance(applyAction(view, a), seat, samples);
        if (chance !== null && chance < announcementWorth(a.level)) add('bold', a.level, chance);
      } else if (a.type === 'play' && party && !missed && partyLevel(game, party) < 0) {
        // Der Mensch hat keine Spielweise; sie könnte noch vom Computer stammen, dessen Platz er übernahm.
        const plain = { ...view, config: { ...view.config, botStyles: undefined } };
        const wants = () => Array.from({ length: MASTER_TRIES }, (_, i) => i).every((i) => {
          const x = chooseAnnouncement(plain, seat, 'profi', createRng(815 + i));
          return x?.type === 'announce' && x.level === 're-kontra';
        });
        if (wants()) {
          const chance = winChance(applyAction(view, { type: 'announce', seat, level: 're-kontra' }), seat, samples);
          if (chance !== null && chance >= BOT_TUNING.replyWin) {
            add('missed', 're-kontra', chance);
            missed = true;
          }
        }
      }
    }
    s = applyAction(s, a);
    if (a.type === 'play') cardsBefore++;
  }
  return out;
}
