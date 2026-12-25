import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type Seat, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { SeatInfo } from '../src/components/Seats';
import { DEFAULT_PREFS, type PartyStyle, sanitizePrefs, turnColorOf } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { type Table, actorOf, newTable } from '../src/useTable';

const html = (t: Table, seat: Seat, partyStyle: PartyStyle = 'schild') =>
  renderToStaticMarkup(
    <PrefsCtx.Provider value={{ ...DEFAULT_PREFS, partyStyle }}>
      <SeatInfo table={t} seat={seat} active={false} />
    </PrefsCtx.Provider>,
  );

/** Normalspiel direkt nach den Vorbehalten. */
function start(): { table: Table; before: Table } {
  for (let seed = 1; ; seed++) {
    const before = newTable('Du', 4, seed);
    let game = before.game;
    while (game.phase === 'reservations') game = applyAction(game, simpleBotAction(game, actorOf(game) as Seat)!);
    if (game.phase === 'playing' && game.contract?.type === 'normal') return { table: { ...before, game: { ...game, announcements: [] } }, before };
  }
}

describe('Re und Kontra am Namen', () => {
  const { table, before } = start();
  const me = table.human;
  const other = ([0, 1, 2, 3] as Seat[]).find((s) => s !== me && table.game.parties[s] === 're')!;
  const say = (levels: ('re-kontra' | 'keine90' | 'keine60')[], seat = other, party: 're' | 'kontra' = 're'): Table => ({
    ...table,
    game: { ...table.game, announcements: levels.map((level) => ({ seat, party, level, handSize: 12, trickNumber: 1, reply: false })) as Table['game']['announcements'] },
  });

  it('zeigt während der Vorbehalte noch nichts', () => {
    expect(html(before, me)).not.toContain('class="party"');
  });

  it('eigene Partei umrandet, bei offener Partei weder Feld noch Fragezeichen', () => {
    const mine = html(table, me);
    expect(mine).toContain(`pty schild ${table.game.parties[me]}"`);
    for (const look of ['schild', 'siegel'] as const) {
      const open = html(table, other, look);
      expect(open).toContain(`pty ${look} offen`);
      expect(open).not.toContain('class="party"');
      expect(open).not.toContain('?');
    }
  });

  it('nach der Ansage ausgefüllt, ohne Ausrufezeichen und nur mit der höchsten Absage', () => {
    const re = html(say(['re-kontra']), other);
    expect(re).toContain('pty schild re said');
    expect(re).toContain('aria-label="Re, angesagt"');
    const more = html(say(['re-kontra', 'keine90', 'keine60']), other);
    expect(more).toContain('keine 60');
    expect(more).not.toContain('keine 90');
    expect(re + more).not.toContain('!');
  });

  it('Siegel kürzt Kontra ab, der Name für die Sprachausgabe bleibt ganz', () => {
    const out = html(say(['re-kontra'], other, 'kontra'), other, 'siegel');
    // Die Partei am Sitz bestimmt die Ansage, nicht das Blatt.
    expect(out).toContain('<b>Ko</b>');
    expect(out).toContain('aria-label="Kontra, angesagt"');
  });

  it('ältere oder ungültige Einstellungen fallen auf das Schild zurück', () => {
    expect(sanitizePrefs({}).partyStyle).toBe('schild');
    expect(sanitizePrefs({ partyStyle: 'x' }).partyStyle).toBe('schild');
    expect(sanitizePrefs({ partyStyle: 'siegel' }).partyStyle).toBe('siegel');
  });

  it('Farbe für „am Zug“: Partei als Standard, Gelb je nach Tisch, eigene Farbe nur als gültiger Farbwert', () => {
    expect(turnColorOf(sanitizePrefs({}), false)).toBeNull();
    expect(turnColorOf(sanitizePrefs({ turnColor: 'gelb' }), false)).not.toBe(turnColorOf(sanitizePrefs({ turnColor: 'gelb' }), true));
    expect(turnColorOf(sanitizePrefs({ turnColor: 'eigen', turnCustom: '#12AB34' }), false)).toBe('#12ab34');
    expect(sanitizePrefs({ turnColor: 'eigen', turnCustom: 'red;x' }).turnCustom).toBe(DEFAULT_PREFS.turnCustom);
  });
});
