import { useState } from 'react';
import { type Accusation, type AccuseSuit, type GameState, type Seat, ACCUSE_SUITS, cardLabel } from '@doppelkopf/engine';
import { cardSrc } from '../table-info';
import { Dialog } from './Dialog';

export const SUIT_NAME: Record<AccuseSuit, string> = { kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo', trumpf: 'Trumpf' };
const SUIT_SIGN: Record<AccuseSuit, string> = { kreuz: '♣', pik: '♠', herz: '♥', karo: '♦', trumpf: '★' };

/**
 * „Falsch bedient!“ rufen: Spieler und Farbe wählen. Die Farbe stimmt, wenn sie zur falsch gelegten Karte oder zum
 * Stich passt. Zum Nachsehen lassen sich alle bisherigen Stiche aufklappen.
 */
export function AccuseDialog({ game: g, human, name, onAccuse, onClose }: { game: GameState; human: Seat; name: (s: number) => string; onAccuse: (accused: Seat, suit: AccuseSuit) => void; onClose: () => void }) {
  const [who, setWho] = useState<Seat | null>(null);
  const [suit, setSuit] = useState<AccuseSuit | null>(null);
  const order = [0, 1, 2, 3].map((i) => ((human + i) % 4) as Seat);
  const others = order.filter((s) => s !== human);
  const tricks = [...g.tricks.map((t) => t.plays), ...(g.currentTrick?.plays.length ? [g.currentTrick.plays] : [])];
  return (
    <Dialog title="Falsch bedient!" wide onClose={onClose}>
      <p>Wer hat nicht bedient, und in welcher Farbe? Du kannst die Farbe der falsch gelegten Karte oder die Farbe des Stichs nennen.</p>
      <p className="small">Stimmt es, wird sofort aufgedeckt. Liegst du falsch, bekommst du −3 und die anderen je +1. Danach kannst du in diesem Spiel nicht mehr rufen.</p>
      <div className="choices accuse-who" role="group" aria-label="Spieler">
        {others.map((s) => (
          <button key={s} className="choice" aria-pressed={who === s} onClick={() => setWho(s)}>
            <b>{name(s)}</b>
          </button>
        ))}
      </div>
      <div className="choices accuse-suit" role="group" aria-label="Farbe">
        {ACCUSE_SUITS.map((x) => (
          <button key={x} className={`choice suit-${x}`} aria-pressed={suit === x} onClick={() => setSuit(x)}>
            <b>
              <span aria-hidden="true">{SUIT_SIGN[x]}</span> {SUIT_NAME[x]}
            </b>
          </button>
        ))}
      </div>
      {tricks.length > 0 && (
        <details>
          <summary>Bisherige Stiche ansehen</summary>
          <div className="accuse-scroll">
            <table className="alltricks">
              <thead>
                <tr>
                  <th className="tn">Stich</th>
                  {order.map((s) => (
                    <th key={s} className={s === human ? 'me' : ''}>
                      {name(s)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tricks.map((plays, i) => (
                  <tr key={i}>
                    <td className="tn">{i + 1}</td>
                    {order.map((s) => {
                      const pl = plays.find((p) => p.seat === s);
                      if (!pl) return <td key={s} />;
                      const lead = plays[0]!.seat === s;
                      return (
                        <td key={s} className={lead ? 'lead' : ''}>
                          {lead && <span className="raus">raus</span>}
                          <img src={cardSrc(pl.card)} alt={`${name(s)}: ${cardLabel(pl.card)}${lead ? ' (aufgespielt)' : ''}`} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <div className="row end">
        <button onClick={onClose}>Abbrechen</button>
        <button className="primary" disabled={who === null || !suit} onClick={() => who !== null && suit && onAccuse(who, suit)}>
          {who !== null && suit ? `${name(who)}: ${SUIT_NAME[suit]} nicht bedient` : 'Spieler und Farbe wählen'}
        </button>
      </div>
    </Dialog>
  );
}

/** Ein Ruf als Satz, z. B. „Anna rief „Falsch bedient!“ gegen Ben (Pik): Stimmt, Stich 3. Ben zahlt 3, alle anderen bekommen je 1.“ */
export function accusationText(a: Accusation, name: (s: number) => string): string {
  const caller = name(a.seat);
  const accused = name(a.accused) === 'Du' ? 'dich' : name(a.accused);
  const head = `${caller} ${caller === 'Du' ? 'riefst' : 'rief'} „Falsch bedient!“ gegen ${accused} (${SUIT_NAME[a.suit]})`;
  const culprit = name(a.culprit);
  const pay = `${culprit} ${culprit === 'Du' ? 'zahlst' : 'zahlt'} ${3 * a.value}, alle anderen bekommen je ${a.value}.`;
  return a.correct ? `${head}: Stimmt, in Stich ${a.trick}. ${pay}` : `${head}: Stimmt nicht. ${pay}`;
}
