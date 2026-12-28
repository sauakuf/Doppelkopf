// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Seat, type SoloKind, applyAction, createDeck, simpleBotAction } from '@doppelkopf/engine';
import { Reservations } from '../src/components/Reservations';
import { type Table, actorOf, newTable } from '../src/useTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Tisch, an dem der Mensch gerade nach dem Vorbehalt gefragt wird. */
function asked(extra: SoloKind[] = []): Table {
  for (let seed = 1; ; seed++) {
    const t = newTable('Du', 4, seed);
    let game = t.game;
    while (game.phase === 'reservations' && actorOf(game) !== t.human) game = applyAction(game, simpleBotAction(game, actorOf(game) as Seat)!);
    if (game.phase !== 'reservations') continue;
    const rules = { ...game.config.rules, soli: { ...game.config.rules.soli, ...Object.fromEntries(extra.map((k) => [k, true])) } };
    return { ...t, game: { ...game, config: { ...game.config, rules } } };
  }
}

describe('Solo-Auswahl in zwei Schritten', () => {
  let root: Root;
  let box: HTMLElement;
  const onPick = vi.fn();
  const names = (sel: string) => [...box.querySelectorAll(`${sel} button > span`)].map((e) => e.textContent!.replaceAll('\u00AD', ''));
  const click = (text: string) => {
    const b = [...box.querySelectorAll('button')].filter((e) => [e.textContent, e.querySelector('span')?.textContent].some((x) => x?.replaceAll('\u00AD', '') === text));
    expect(b, text).toHaveLength(1);
    act(() => b[0]!.click());
  };
  const open = (t: Table) => {
    act(() => root.render(<Reservations table={t} onPick={onPick} />));
    act(() => [...box.querySelectorAll<HTMLElement>('.res-choice button')].find((b) => b.textContent!.startsWith('Solo'))!.click());
  };

  beforeEach(() => {
    onPick.mockClear();
    box = document.body.appendChild(document.createElement('div'));
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    box.remove();
  });

  it('zeigt zuerst sechs Knöpfe, „Mehr“ gibt es nicht', () => {
    open(asked());
    expect(names('.solo-grid')).toEqual(['Farbsolo', 'Reines Farbsolo', 'Normales Solo', 'Bubensolo', 'Damensolo', 'Fleischloser']);
    expect(box.querySelector('.solo-more')).toBeNull();
    click('Normales Solo');
    expect(onPick).toHaveBeenCalledExactlyOnceWith({ type: 'solo', kind: 'normal' });
  });

  it.each([
    ['Farbsolo', 'ersetzt Karo als Trumpf', 'kreuz'],
    ['Reines Farbsolo', 'Nur deine Farbe ist Trumpf', 'rein-kreuz'],
  ])('%s: Farbe wählen, die Erklärung steht dabei', (name, text, kind) => {
    open(asked());
    click(name);
    expect(onPick).not.toHaveBeenCalled();
    expect(box.querySelector('.res-pop h2')!.textContent).toBe(name);
    expect(names('.solo-grid')).toEqual(['Kreuz', 'Pik', 'Herz', 'Karo']);
    expect(box.querySelector('.solo-text')!.textContent).toContain(text);
    click('Kreuz');
    expect(onPick).toHaveBeenCalledExactlyOnceWith({ type: 'solo', kind });
  });

  it('„Zurück“ sagt nichts an: erst zur Übersicht, dann zum Vorbehalt', () => {
    open(asked());
    click('Farbsolo');
    click('← Zur Solo-Übersicht');
    expect(names('.solo-grid')).toHaveLength(6);
    click('← Zurück');
    expect(box.querySelector('.res-pop')).toBeNull();
    expect(box.querySelector('.res-choice')).not.toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('unter „Solo“ steht, ob es für einen selbst ein Pflicht- oder Lustsolo wäre, aber nur mit der Regel Pflichtsolo', () => {
    const t = asked();
    const note = (pflichtsolo: boolean, owes: boolean) => {
      // Die anderen drei stehen jeweils andersherum: Es zählt nur der eigene Platz.
      const owesPflichtsolo = [0, 1, 2, 3].map((s) => (s === t.human) === owes) as typeof t.game.config.owesPflichtsolo;
      const game = { ...t.game, config: { ...t.game.config, owesPflichtsolo, rules: { ...t.game.config.rules, pflichtsolo } } };
      act(() => root.render(<Reservations table={{ ...t, game }} onPick={onPick} />));
      return [...box.querySelectorAll('.res-choice small')].map((e) => `${e.parentElement!.firstChild!.textContent}: ${e.textContent}`).filter((x) => !x.startsWith('Armut'));
    };
    expect(note(true, true)).toEqual(['Solo: Pflichtsolo']);
    expect(note(true, false)).toEqual(['Solo: Lustsolo']);
    expect(note(false, true)).toEqual([]);
  });

  it.each([
    ['5 Neunen', 5, 6, {}],
    ['7 Volle', 4, 7, {}],
    ['5 Neunen und 7 Volle', 5, 7, {}],
    ['7 Volle', 5, 7, { schmeissenNeunen: false }],
    ['6 Neunen und nichts über Herz Bube', 6, 5, { schmeissenNichtsUeberHerzBube: true }],
  ])('unter „Schmeißen“ steht der Grund: %s (%i Neunen, %i Volle, %o)', (text, neunen, volle, extra) => {
    const t = asked();
    // Ohne Herz 10, sonst wäre eine Dulle dabei. Aufgefüllt wird mit Königen.
    const deck = createDeck(true).filter((c) => !(c.suit === 'herz' && c.rank === '10'));
    const hand = [
      ...deck.filter((c) => c.rank === '9').slice(0, neunen),
      ...deck.filter((c) => c.rank === 'A' || c.rank === '10').slice(0, volle),
      ...deck.filter((c) => c.rank === 'K').slice(0, 12 - neunen - volle),
    ];
    const hands = t.game.hands.map((x, s) => (s === t.human ? hand : x));
    const game = { ...t.game, hands, config: { ...t.game.config, rules: { ...t.game.config.rules, ...extra } } };
    act(() => root.render(<Reservations table={{ ...t, game }} onPick={onPick} />));
    const button = [...box.querySelectorAll('.res-choice button')].find((b) => b.firstChild!.textContent === 'Schmeißen')!;
    expect(button.querySelector('small')!.textContent).toBe(text);
  });

  it.each([
    ['0 Trümpfe', 0],
    ['1 Trumpf', 1],
    ['3 Trümpfe', 3],
    ['4 Trümpfe', 4],
  ])('unter „Armut“ steht die Zahl der Trümpfe: %s', (text, n) => {
    const t = asked();
    const deck = createDeck(true);
    // Karo 9 und Karo König sind Trumpf, Kreuz, Pik und Herz ohne Dullen, Damen und Buben nicht.
    const trumps = deck.filter((c) => c.suit === 'karo' && (c.rank === '9' || c.rank === 'K')).slice(0, n);
    const plain = deck.filter((c) => c.suit !== 'karo' && (c.rank === 'A' || c.rank === 'K' || c.rank === '9')).slice(0, 12 - n);
    const hands = t.game.hands.map((x, s) => (s === t.human ? [...trumps, ...plain] : x));
    act(() => root.render(<Reservations table={{ ...t, game: { ...t.game, hands } }} onPick={onPick} />));
    const button = [...box.querySelectorAll('.res-choice button')].find((b) => b.firstChild!.textContent === 'Armut')!;
    expect(button.querySelector('small')!.textContent).toBe(text);
  });

  it('seltene Soli aus den Hausregeln stehen darunter', () => {
    open(asked(['koehler', 'asse']));
    expect(names('.solo-more')).toEqual(['Köhler', 'Assesolo']);
    click('Köhler');
    expect(onPick).toHaveBeenCalledExactlyOnceWith({ type: 'solo', kind: 'koehler' });
  });
});
