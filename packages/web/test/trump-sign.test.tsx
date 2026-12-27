import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { GameKind } from '@doppelkopf/skat-engine';
import type { SkatDeck } from '../src/games/skat/cards';
import { TrumpSign } from '../src/games/skat/TrumpSign';

const text = (kind: GameKind, deck: SkatDeck = 'franzoesisch') => renderToStaticMarkup(<TrumpSign kind={kind} deck={deck} />).replace(/<[^>]*>/g, '');

describe('Trumpf-Zeichen am Skat-Tisch', () => {
  it('nennt bei Farbspielen die Trumpffarbe im gewählten Blatt', () => {
    expect(text('herz')).toBe('Trumpf Herz');
    expect(text('kreuz', 'deutsch')).toBe('Trumpf Eichel');
    expect(text('voll')).toBe('Trumpf Voll');
  });
  it('nennt bei Grand, Ramsch und Null das Spiel und was Trumpf ist', () => {
    expect(text('grand')).toBe('Grand Nur Buben Trumpf');
    expect(text('grand', 'deutsch')).toBe('Grand Nur Unter Trumpf');
    expect(text('ramsch')).toBe('Ramsch Nur Buben Trumpf');
    expect(text('null')).toBe('Null Kein Trumpf');
  });
});
