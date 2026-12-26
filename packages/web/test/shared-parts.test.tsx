import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LobbyModeCtx } from '../src/components/LobbyMode';
import { renderToStaticMarkup } from 'react-dom/server';
import { type Seat, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { actorOf, newTable } from '../src/useTable';
import { TrickTable, TrickTableAcross } from '../src/components/TrickTable';
import { DokoLobbySettings, onlineSetup } from '../src/components/Lobby';
import { RatingTable } from '../src/components/RatingView';
import { PRESETS } from '../src/rules';
import { loadOnline, onlineServer, presetOnlineServer, savedServerUrl } from '../src/online-choice';

/** Bausteine, die Doppelkopf und Skat gemeinsam nutzen. */
class MemoryStorage {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
}
beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const names = ['Du', 'Anna', 'Ben', 'Cleo'];
const name = (s: number) => names[s]!;

describe('TrickTable', () => {
  let g = newTable('Du', 4, 1).game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);

  it('mit Gewinner: Spalte „Bekommt“, Augen und Rahmen um die gewinnende Karte', () => {
    const out = renderToStaticMarkup(<TrickTable tricks={g.tricks} human={0} name={name} />);
    expect(out).toContain('Bekommt');
    expect(out.match(/<tr>/g)!.length).toBe(g.tricks.length + 1);
    expect(out.match(/class="win"/g)!.length).toBe(g.tricks.length);
    expect(out).toContain(`${g.tricks[0]!.eyes} Punkte`);
  });

  it('ohne Gewinner (laufendes Spiel beim Ruf „Falsch bedient!“): keine Spalte „Bekommt“', () => {
    const out = renderToStaticMarkup(<TrickTable tricks={g.tricks.slice(0, 2).map((t) => ({ plays: t.plays }))} human={2} name={name} />);
    expect(out).not.toContain('Bekommt');
    expect(out).not.toContain('class="win"');
    // Spalten ab dem eigenen Platz im Uhrzeigersinn
    expect(out.indexOf('>Ben<')).toBeLessThan(out.indexOf('>Cleo<'));
    expect(out.indexOf('>Cleo<')).toBeLessThan(out.indexOf('>Du<'));
  });

  it('quer: eine Zeile je Spieler, eine Spalte je Stich, die bessere Karte steht unter ihrem Stich', () => {
    const across = (better: Map<number, string>) => renderToStaticMarkup(<TrickTableAcross tricks={g.tricks} human={0} name={name} better={better} />);
    const out = across(new Map([[3, 'Kreuz Ass']]));
    expect(out.match(/scope="col"/g)!.length).toBe(g.tricks.length + 1);
    expect(out.match(/<img/g)!.length).toBe(4 * g.tricks.length);
    expect(out.match(/class="win"/g)!.length).toBe(g.tricks.length);
    expect(out.match(/class="lead"/g)!.length).toBe(g.tricks.length);
    expect(out).toContain('<th scope="row">Besser</th><td></td><td></td><td>Kreuz Ass</td><td></td>');
    expect(across(new Map())).not.toContain('Besser');
  });
});

describe('DokoLobbySettings', () => {
  const choice = { seats: 4, rounds: 4, level: 'mittel' as const, style: 'normal' as const, winChance: ['Anna'], tips: [], rules: structuredClone(PRESETS[0]!.rules), moveTime: 0 };
  it('freie Plätze bekommen Computer, die Stufen lassen sich einschränken', () => {
    const out = renderToStaticMarkup(<DokoLobbySettings names={['Du', 'Anna']} choice={choice} onChange={() => {}} levels={['leicht', 'mittel']} />);
    expect(out.match(/frei: Computer/g)!.length).toBe(2);
    expect(out).toContain('Spielweise der Computer');
    expect(out).not.toContain('value="random"');
  });
  it('voller Tisch: keine Auswahl für Computer', () => {
    const out = renderToStaticMarkup(<DokoLobbySettings names={names} choice={choice} onChange={() => {}} />);
    expect(out).not.toContain('frei: Computer');
    expect(out).not.toContain('Spielweise der Computer');
  });
  it('Runden zu viert in Viererschritten, im Turnier heißen sie Spiele', () => {
    const lobby = <DokoLobbySettings names={names} choice={choice} onChange={() => {}} />;
    const out = renderToStaticMarkup(lobby);
    const shown = out.match(/>Runden<select>(.*?)<\/select>/)![1]!.match(/(?<=>)\d+/g)!.map(Number);
    expect(shown).toEqual(Array.from({ length: 16 }, (_, i) => 4 * (i + 1)));
    // Vier Umläufe bleiben die 16 Runden, die sie immer waren.
    expect(out).toContain('<option value="4" selected="">16</option>');
    const turnier = renderToStaticMarkup(<LobbyModeCtx.Provider value={{ me: 0, title: '', readOnly: false, turnier: true }}>{lobby}</LobbyModeCtx.Provider>);
    expect(turnier).toContain('>Spiele je Runde<select>');
  });
  it('ab fünf am Tisch: Hinweis aufs Aussetzen, Spielzahl passt, mehr Menschen als gewählt zählen', () => {
    const six = renderToStaticMarkup(<DokoLobbySettings names={['Du', 'Anna']} choice={{ ...choice, seats: 6 }} onChange={() => {}} />);
    expect(six.match(/frei: Computer/g)!.length).toBe(4);
    expect(six).toContain('<option value="4" selected="">24</option>');
    expect(six).toContain('setzen der Geber und der Spieler rechts von ihm aus');
    const five = renderToStaticMarkup(<DokoLobbySettings names={[...names, 'Emil']} choice={choice} onChange={() => {}} />);
    expect(five).toContain('<option value="4" selected="">20</option>');
    expect(five).toContain('setzt der Geber aus');
    expect(five).not.toContain('frei: Computer');
  });
});

describe('onlineSetup', () => {
  it('Gewinnchance und Tipps bleiben bei der Person, auch wenn im Warteraum jemand geht', () => {
    const choice = { seats: 4, rounds: 4, level: 'mittel' as const, style: 'normal' as const, winChance: ['Ben'], tips: ['Anna', 'Cleo'], rules: structuredClone(PRESETS[0]!.rules), moveTime: 0 };
    expect(onlineSetup(choice, names)).toMatchObject({ winChance: [2], tips: [1, 3] });
    expect(onlineSetup(choice, ['Du', 'Ben', 'Cleo'])).toMatchObject({ winChance: [1], tips: [2] });
  });
});

describe('RatingTable', () => {
  it('zeigt Computer mit Stufennamen und markiert die eigene Zeile', () => {
    const out = renderToStaticMarkup(
      <RatingTable
        rows={[
          { id: 'Du', name: 'Du', rating: 131.25, games: 3 },
          { id: 'Computer (profi2)', name: 'Computer (profi2)', rating: 118, games: 3 },
        ]}
        mine="Du"
      />,
    );
    expect(out).toContain('class="mine"');
    expect(out).toContain('Computer (Meister)');
    expect(out).toContain('131,3');
  });
  it('Skat zählt Listen', () => {
    expect(renderToStaticMarkup(<RatingTable rows={[]} mine="Du" game="skat" unit="Listen" />)).toContain('Listen');
  });
});

describe('online-choice', () => {
  it('liest Name und Server an einer Stelle', () => {
    expect(savedServerUrl()).toBe('');
    expect(onlineServer()).toBeNull();
    localStorage.setItem('doppelkopf.online.v1', JSON.stringify({ name: 'Till', way: 'server', serverUrl: ' https://x.example/ ' }));
    expect(savedServerUrl()).toBe('https://x.example/');
    expect(onlineServer()).toEqual({ name: 'Till', serverUrl: 'https://x.example/' });
    expect(loadOnline().way).toBe('server');
  });
  it('trägt einen Server nur ein, wenn noch keiner steht', () => {
    presetOnlineServer('https://a.example');
    expect(savedServerUrl()).toBe('https://a.example');
    presetOnlineServer('https://b.example');
    expect(savedServerUrl()).toBe('https://a.example');
  });
  it('kaputter Speicher ergibt Standardwerte', () => {
    localStorage.setItem('doppelkopf.online.v1', '{kaputt');
    expect(loadOnline()).toMatchObject({ name: '', way: 'p2p', serverUrl: '', secret: false });
  });
});
