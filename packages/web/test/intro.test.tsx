import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { cardId, createRng } from '@doppelkopf/skat-engine';
import { type GameAction, callableSuits, isTrump, legalPlays, schafkopfBotAction, trumpsOf } from '@doppelkopf/schafkopf-engine';
import { DEFAULT_RULES as ST_RULES, coursePlan } from '@doppelkopf/stiche-engine';
import { SchafkopfPractice } from '../src/games/schafkopf/SchafkopfPractice';
import { mustRead, practiceEnd, practiceHint, practiceTable } from '../src/games/schafkopf/practice';
import { type SchafkopfTable, act, botJob, runBotJob } from '../src/games/schafkopf/table';
import { MAU_RULES } from '../src/games/maumau/engine';
import { MauRulesText } from '../src/games/maumau/MauRulesHelp';
import { ROMME_RULES } from '../src/games/romme/engine';
import { RommeRulesText } from '../src/games/romme/RommeRulesHelp';
import { DEFAULT_RULES as SW_RULES } from '../src/games/schwimmen/engine';
import { SchwimmenRulesText } from '../src/games/schwimmen/SchwimmenRules';
import { StRulesText, courseText } from '../src/games/stiche/StRules';

const text = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Spielt das Übungsspiel zu Ende; `mine` wählt meine Züge, `seen` bekommt jeden Stand mit dem Vorschlag des Meisters. */
function play(mine: (t: SchafkopfTable, pro: GameAction) => GameAction, seen: (t: SchafkopfTable, pro: GameAction | null) => void = () => undefined) {
  let t = practiceTable();
  while (t.game.phase !== 'finished') {
    const job = botJob(t);
    const pro = job ? null : schafkopfBotAction(t.game, 0, 'schwer', createRng(1 + t.game.actions.length))!;
    seen(t, pro);
    t = act(t, job ? runBotJob(job)! : mine(t, pro!));
  }
  return t;
}

describe('Übungsspiel Schafkopf', () => {
  it('baut sich auf', () => {
    expect(text(<SchafkopfPractice deck="franzoesisch" tempo={1} paused={false} onExit={() => undefined} />)).toContain('„Ruf Karo Ass“');
  });

  it('das Blatt passt zum Text beim Ansagen', () => {
    const g = practiceTable().game;
    const hand = g.hands[0]!;
    expect(g.turn).toBe(0);
    expect(hand.filter((c) => isTrump(c, 'herz'))).toHaveLength(5);
    expect(trumpsOf('herz').slice(0, 2).every((x) => hand.some((c) => cardId(c) === cardId(x)))).toBe(true);
    expect(callableSuits(hand)).toEqual(['karo']);
    expect(hand.map(cardId)).toContain('pik-A');
    expect(hand.filter((c) => c.suit === 'kreuz' && !isTrump(c, 'herz'))).toEqual([]);
  });

  it('wer den Vorschlägen folgt, ruft, findet den Partner und gewinnt', () => {
    const texts: string[] = [];
    const t = play(
      (_, pro) => pro,
      (t, pro) => {
        const h = practiceHint(t, 'deutsch', pro);
        expect(h.text).not.toMatch(/undefined|null|NaN/);
        if (t.game.phase === 'playing' && t.game.turn === 0) expect(legalPlays(t.game).map(cardId)).toContain(h.card);
        texts.push(h.text);
      },
    );
    const r = t.game.result!;
    expect(r).toMatchObject({ declarer: 0, contract: { type: 'ruf', suit: 'karo' }, partner: 3, won: true });
    expect(texts[0]).toContain('„Ruf Schellen-Sau“');
    expect(texts.join(' ')).toContain('Vroni hat Schellen-Sau gelegt und spielt also mit dir.');
    // Vorher verrät kein Text den Partner.
    const found = texts.findIndex((x) => x.includes('Vroni hat Schellen-Sau'));
    expect(texts.slice(0, found).join(' ')).not.toContain('Vroni spielt mit dir');
    expect(practiceEnd(t, 'deutsch')).toContain('Dein Partner war Vroni.');
  });

  it('erklärt auch jeden anderen Spielverlauf', () => {
    for (let seed = 0; seed < 60; seed++) {
      const rng = createRng(seed + 1);
      const t = play(
        (t, pro) => {
          if (t.game.phase === 'bidding') return seed % 3 === 0 ? { type: 'pass', seat: 0 } : seed % 3 === 1 ? pro : { type: 'declare', seat: 0, contract: { type: 'solo', suit: 'herz' } };
          const legal = legalPlays(t.game);
          return { type: 'play', seat: 0, card: cardId(legal[Math.floor(rng() * legal.length)]!) };
        },
        (t, pro) => {
          expect(practiceHint(t, 'franzoesisch', pro).text).toMatch(/[.…]$/);
          if (mustRead(t.game)) expect(practiceHint(t, 'franzoesisch', pro).text).toMatch(/Augen/);
        },
      );
      expect(practiceEnd(t, 'franzoesisch')).not.toMatch(/undefined|null|NaN/);
    }
  }, 60_000);
});

describe('Regelseiten folgen den Einstellungen', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('Stiche ansagen: Ablauf, Trumpf, Summe und Wertung', () => {
    expect(courseText(coursePlan('hoch-runter', 7))).toContain('bis zu 7 Karten und danach wieder weniger');
    expect(courseText([...coursePlan('hoch', 5), 1, 2, 3])).toMatch(/bis zu 5 Karten\.$/);
    expect(courseText(coursePlan('runter', 5))).toContain('bekommt jeder 5 Karten');
    const plan = coursePlan('hoch', 5);
    const standard = text(<StRulesText rules={ST_RULES} plan={plan} />);
    expect(standard).toContain('sticht mit der Kreuz 2');
    expect(standard).toContain('nicht passend machen');
    const other = text(<StRulesText rules={{ scoring: 'abzug', trump: false, mustMiss: false }} plan={plan} />);
    expect(other).toContain('Gibt es in dieser Partie nicht');
    expect(other).toContain('auch genau aufgehen');
    expect(other).toContain('kostet jeder Stich');
  });

  it('Rommé: erstes Auslegen, Joker, Ablage und doppelt', () => {
    const standard = text(<RommeRulesText rules={ROMME_RULES} />);
    const other = text(<RommeRulesText rules={{ first: 0, jokers: 2, takeEarly: false, handDouble: false }} />);
    expect(standard).toContain('40 Punkte');
    expect(standard).toMatch(/doppelt/);
    expect(other).not.toContain('40 Punkte');
    expect(other).not.toMatch(/zählen .*doppelt/);
    expect(standard + other).not.toMatch(/undefined|NaN/);
  });

  it('Schwimmen: Leben, Feuer, zweites Päckchen und 31', () => {
    const standard = text(<SchwimmenRulesText rules={SW_RULES} deck="franzoesisch" />);
    expect(standard).toContain('Feuer:');
    expect(standard).toContain('zweites Päckchen');
    expect(standard).toContain('beginnt mit 3 Leben');
    const other = text(<SchwimmenRulesText rules={{ lives: 1, fire: false, dealerChoice: false, allLoseAt31: true }} deck="deutsch" />);
    expect(other).not.toContain('Feuer');
    expect(other).not.toContain('Päckchen');
    expect(other).toContain('beginnt mit einem Leben');
    expect(other).toContain('sofort, und alle anderen verlieren ein Leben');
  });

  it('Mau-Mau: Kartenzahl und Sonderkarten', () => {
    const standard = text(<MauRulesText rules={MAU_RULES} deck="franzoesisch" />);
    expect(standard).not.toContain('Richtung');
    expect(standard).toContain('„Mau!“');
    const other = text(<MauRulesText rules={{ ...MAU_RULES, handSize: 7, nineReverses: true, sayMau: false }} deck="franzoesisch" />);
    expect(other).toContain('bekommt 7 Karten');
    expect(other).toContain('Die Richtung wechselt');
    expect(other).not.toContain('„Mau!“');
  });
});
