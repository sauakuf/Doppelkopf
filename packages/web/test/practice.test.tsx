import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRng } from '@doppelkopf/skat-engine';
import { type Action as StAction, cardId, legalBids, legalPlays } from '@doppelkopf/stiche-engine';
import { MauPractice } from '../src/games/maumau/MauPractice';
import { type MauAction, canDraw, canPass, canSayMau, legalMauPlays, mauId } from '../src/games/maumau/engine';
import { type MauTable, mauAct } from '../src/games/maumau/mau-table';
import { mauMustRead, mauPracticeEnd, mauPracticeHint, mauPracticeMove, mauPracticeTable } from '../src/games/maumau/practice';
import { RommePractice } from '../src/games/romme/RommePractice';
import { rommeBotAction } from '../src/games/romme/bot';
import { type RommeAction } from '../src/games/romme/engine';
import { rommePracticeEnd, rommePracticeHint, rommePracticeMove, rommePracticeTable } from '../src/games/romme/practice';
import { type RommeTable, rommeAct } from '../src/games/romme/romme-table';
import { SchwimmenPractice } from '../src/games/schwimmen/SchwimmenPractice';
import { type Action, type Match, applyAction } from '../src/games/schwimmen/engine';
import { schwimmenPracticeEnd, schwimmenPracticeHint, schwimmenPracticeMatch, schwimmenPracticeMove } from '../src/games/schwimmen/practice';
import { StPractice } from '../src/games/stiche/StPractice';
import { stMustRead, stPracticeEnd, stPracticeHint, stPracticeMove, stPracticeTable } from '../src/games/stiche/practice';
import { type StTable, stAct } from '../src/games/stiche/st-table';

const text = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const props = { tempo: 1, paused: false, onExit: () => undefined };
const BROKEN = /undefined|null |NaN/;
const pick = <T,>(list: readonly T[], rng: () => number): T => list[Math.floor(rng() * list.length)]!;
/** Die verdeckten Hände der anderen tauschen die Plätze: Die Erklärung darf davon nicht abhängen. */
const swapHidden = <H,>(hands: H[]): H[] => [hands[0]!, ...hands.slice(1).reverse()];

describe('Übungsspiel Mau-Mau', () => {
  function play(mine: (t: MauTable, tip: MauAction) => MauAction, seen: (t: MauTable, text: string) => void = () => undefined) {
    let t = mauPracticeTable();
    for (let i = 0; i < 2000 && t.game.winner === null; i++) {
      const h = mauPracticeHint(t, 'deutsch');
      seen(t, h.text);
      t = mauAct(t, t.game.turn === 0 ? mine(t, h.move!) : mauPracticeMove(t)!);
    }
    return t;
  }

  it('baut sich auf', () => expect(text(<MauPractice {...props} deck="franzoesisch" />)).toContain('Mein Vorschlag: Herz 9.'));

  it('wer den Vorschlägen folgt, lernt jede Sonderkarte kennen und gewinnt', () => {
    const texts: string[] = [];
    const t = play(
      (_, tip) => tip,
      (_, x) => texts.push(x),
    );
    const all = texts.join('\n');
    for (const part of ['Eine 7 liegt: Du musst 2 Karten ziehen', 'außer du legst selbst eine 7', 'Wegen der 8 musstest du aussetzen', 'setzt Herbert aus', 'Gewünscht ist Rot', 'Wünsch dir Schellen', 'Du hast gezogen, und jetzt passt etwas', 'Gisela hat „Mau“ vergessen', 'Tippe vorher auf „Mau!“', 'damit gewinnst du']) expect(all).toContain(part);
    expect(t.game.winner).toBe(0);
    expect(mauPracticeEnd(t, 'deutsch').join(' ')).toContain('der Unter mit 20');
  });

  it('ohne „Mau“ wartet der Tisch auf dich', () => {
    let waited = false;
    play(
      (_, tip) => (tip.type === 'mau' && !waited ? { type: 'play', seat: 0, card: 'herz-B', wish: 'karo' } : tip),
      (t, x) => {
        if (!mauMustRead(t.game)) return;
        waited = true;
        expect(x).toContain('Tippe jetzt auf „Mau!“');
      },
    );
    expect(waited).toBe(true);
  });

  it('erklärt jeden anderen Spielverlauf, ohne fremde Karten zu verraten', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed);
      const t = play(
        ({ game: g }) => {
          const moves: MauAction[] = legalMauPlays(g, 0).map((c) => ({ type: 'play', seat: 0, card: mauId(c), ...(c.rank === 'B' ? { wish: pick(['kreuz', 'pik', 'herz', 'karo'] as const, rng) } : {}) }));
          if (canDraw(g, 0)) moves.push({ type: 'draw', seat: 0 });
          if (canPass(g, 0)) moves.push({ type: 'pass', seat: 0 });
          if (canSayMau(g, 0)) moves.push({ type: 'mau', seat: 0 });
          return pick(moves, rng);
        },
        (t, x) => {
          expect(x).toMatch(/\.$/);
          expect(x).not.toMatch(BROKEN);
          expect(mauPracticeHint({ ...t, game: { ...t.game, stock: [...t.game.stock].reverse() } }, 'deutsch').text).toBe(x);
        },
      );
      expect(t.game.winner).not.toBeNull();
      expect(mauPracticeEnd(t, 'franzoesisch').join(' ')).not.toMatch(BROKEN);
    }
  });
});

describe('Übungsspiel Rommé', () => {
  function play(mine: (t: RommeTable, tip: RommeAction) => RommeAction, seen: (t: RommeTable, text: string) => void = () => undefined) {
    let t = rommePracticeTable();
    for (let i = 0; i < 3000 && t.game.winner === null; i++) {
      const h = rommePracticeHint(t);
      seen(t, h.text);
      t = rommeAct(t, t.game.turn === 0 ? mine(t, h.move!) : rommePracticeMove(t)!);
    }
    return t;
  }

  it('baut sich auf', () => expect(text(<RommePractice {...props} />)).toContain('Du sammelst Sätze'));

  it('wer den Vorschlägen folgt, legt aus, legt an, tauscht einen Joker und gewinnt', () => {
    const texts: string[] = [];
    const t = play(
      (_, tip) => tip,
      (_, x) => texts.push(x),
    );
    const all = texts.join('\n');
    for (const part of ['Jeder Zug beginnt mit Ziehen', 'Tippe auf die Ablage', 'fürs erste Auslegen brauchst du 40', 'darfst du überall anlegen', 'Du bekommst den Joker', 'damit gewinnst du']) expect(all).toContain(part);
    expect(t.game.winner).toBe(0);
    expect(rommePracticeEnd(t).join(' ')).toContain('Du hast zuerst alle Karten abgelegt');
  });

  it('erklärt jeden anderen Spielverlauf, ohne fremde Karten zu verraten', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const rng = createRng(seed);
      const t = play(
        ({ game: g }) => rommeBotAction(g, 0, 'leicht', rng)!,
        (t, x) => {
          expect(x).toMatch(/\.$/);
          expect(x).not.toMatch(BROKEN);
          expect(rommePracticeHint({ ...t, game: { ...t.game, hands: swapHidden(t.game.hands), stock: [...t.game.stock].reverse() } }).text).toBe(x);
        },
      );
      expect(t.game.winner).not.toBeNull();
      expect(rommePracticeEnd(t).join(' ')).not.toMatch(BROKEN);
    }
  });
});

describe('Übungsspiel Schwimmen', () => {
  function play(mine: (m: Match, tip: Action) => Action, seen: (m: Match, text: string) => void = () => undefined) {
    let m = schwimmenPracticeMatch();
    for (let i = 0; i < 2000 && m.round.phase !== 'finished'; i++) {
      const h = schwimmenPracticeHint(m, 'franzoesisch');
      seen(m, h.text);
      m = applyAction(m, m.round.turn === 0 ? mine(m, h.move!) : schwimmenPracticeMove(m)!);
    }
    return m;
  }

  it('baut sich auf', () => expect(text(<SchwimmenPractice {...props} deck="franzoesisch" />)).toContain('Tippe auf „Zweites Päckchen“'));

  it('wer den Vorschlägen folgt, wählt, tauscht, schiebt, klopft und verliert nichts', () => {
    const texts: string[] = [];
    const m = play(
      (_, tip) => tip,
      (_, x) => texts.push(x),
    );
    const all = texts.join('\n');
    for (const part of ['Dein altes Blatt liegt jetzt offen', 'Tausche Pik 8 gegen Herz Dame, dann hast du 20 Punkte in Herz', 'Tippe auf „Schieben“', 'drei neue Karten in der Mitte', '„Tauschen und klopfen“', 'Du hast geklopft']) expect(all).toContain(part);
    expect(m.round.result).toMatchObject({ kind: 'klopfen', by: 0, losers: [2] });
    expect(schwimmenPracticeEnd(m).join(' ')).toContain('Du hast 28 Punkte.');
  });

  it('erklärt jeden anderen Spielverlauf, ohne fremde Karten zu verraten', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed);
      const m = play(
        (m) => {
          const r = m.round;
          if (r.phase === 'choose') return { type: pick(['keep', 'other'] as const, rng), seat: 0 };
          const moves: Action[] = [{ type: 'pass', seat: 0 }, { type: 'all', seat: 0 }, ...r.hands[0]!.flatMap((h) => r.middle.map((t): Action => ({ type: 'swap', seat: 0, hand: cardId(h as never), middle: cardId(t as never) })))];
          if (r.knockedBy === null && r.log.length > 9) moves.push({ type: 'knock', seat: 0 });
          return pick(moves, rng);
        },
        (m, x) => {
          expect(x).toMatch(/\.$/);
          expect(x).not.toMatch(BROKEN);
          expect(schwimmenPracticeHint({ ...m, round: { ...m.round, hands: swapHidden(m.round.hands) } }, 'franzoesisch').text).toBe(x);
        },
      );
      expect(m.round.phase).toBe('finished');
      expect(schwimmenPracticeEnd(m).join(' ')).not.toMatch(BROKEN);
    }
  });
});

describe('Übungsspiel Stiche ansagen', () => {
  function play(mine: (t: StTable, tip: StAction) => StAction, seen: (t: StTable, text: string) => void = () => undefined) {
    let t = stPracticeTable();
    while (t.game.phase !== 'finished') {
      const h = stPracticeHint(t);
      seen(t, h.text);
      t = stAct(t, t.game.turn === 0 ? mine(t, h.move!) : stPracticeMove(t)!);
    }
    return t;
  }

  it('baut sich auf', () => expect(text(<StPractice {...props} />)).toContain('Du gibst, deshalb bist du zuletzt dran.'));

  it('wer den Vorschlägen folgt, sagt zwei Stiche an und trifft genau', () => {
    const texts: string[] = [];
    const t = play(
      (_, tip) => tip,
      (_, x) => texts.push(x),
    );
    const all = texts.join('\n');
    for (const part of ['Bei dir sind das Pik Ass und Herz Ass', '4 darfst du nicht sagen', 'mit Trumpf kannst du stechen', 'Du musst bedienen', 'So wirst du eine hohe Karte los', 'Du hast deine Ansage erreicht']) expect(all).toContain(part);
    expect([t.game.bids[0], t.game.won[0], t.game.scores![0]]).toEqual([2, 2, 12]);
    expect(stPracticeEnd(t).join(' ')).toContain('hier also 12');
  });

  it('erklärt jeden anderen Spielverlauf, ohne fremde Karten zu verraten', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed);
      const t = play(
        ({ game: g }) => (g.phase === 'bidding' ? { type: 'bid', seat: 0, tricks: pick(legalBids(g), rng) } : { type: 'play', seat: 0, card: cardId(pick(legalPlays(g), rng)) }),
        (t, x) => {
          expect(x).toMatch(/\.$/);
          expect(x).not.toMatch(BROKEN);
          if (stMustRead(t.game)) expect(x).toMatch(/gewinnt|sticht/);
          expect(stPracticeHint({ ...t, game: { ...t.game, hands: swapHidden(t.game.hands) } }).text).toBe(x);
        },
      );
      expect(stPracticeEnd(t).join(' ')).not.toMatch(BROKEN);
    }
  });
});
