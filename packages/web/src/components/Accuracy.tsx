import { useEffect, useMemo, useState } from 'react';
import { type GameState, type MasterCompare, type Seat, cardLabel, choiceMoves, parseCardId } from '@doppelkopf/engine';
import { computeCompare } from '../bot-client';

/** undefined: wird gerechnet, null: nichts zu zeigen, sonst alle eigenen Karten, bei denen es eine Wahl gab. */
export type AccuracyScore = MasterCompare[] | null | undefined;

/**
 * Vergleicht die eigenen Karten mit denen des Computers „Meister“. Gerechnet wird Karte für Karte im Hintergrund,
 * damit Computerzüge des nächsten Spiels nicht warten müssen; beim Schließen hört es auf. `game` null: nicht rechnen.
 */
export function useAccuracy(game: GameState | null, seat: number): AccuracyScore {
  const [score, setScore] = useState<AccuracyScore>(undefined);
  // Online kommt derselbe Spielstand öfter als neues Objekt an: Nur ein anderes Spiel rechnet neu.
  const key = useMemo(() => game && JSON.stringify([seat, game.initialHands, game.actions.length]), [game, seat]);
  useEffect(() => {
    if (!game) return;
    let stopped = false;
    setScore(undefined);
    void (async () => {
      const out: MasterCompare[] = [];
      for (const m of choiceMoves(game, seat as Seat)) {
        // Ohne Web Worker rechnet der Browser selbst: Dazwischen darf die Oberfläche reagieren.
        await new Promise((r) => setTimeout(r));
        if (stopped) return;
        const x = await computeCompare(m, seat as Seat);
        if (!x) throw new Error('kein Ergebnis');
        out.push(x);
      }
      if (!stopped) setScore(out.length ? out : null);
    })().catch(() => {
      if (!stopped) setScore(null);
    });
    return () => {
      stopped = true;
    };
  }, [key]);
  return game ? score : null;
}

const number = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');
const label = (id: string) => cardLabel(parseCardId(id));

/** Ab so vielen Spielpunkten wird die teuerste Karte genannt; darunter ist der Unterschied kaum größer als die Unschärfe. */
const COSTLY = 0.2;

/** Genauigkeit in der Abrechnung; aufgeklappt steht, was sie bedeutet. `onShow`: teuerste Karte im Replay ansehen. */
export function AccuracyLine({ score, onShow }: { score: AccuracyScore; onShow: (trick: number) => void }) {
  if (score === null) return null;
  if (!score) return <p className="accuracy small">Genauigkeit wird gerechnet …</p>;
  const total = score.length;
  const same = score.filter((x) => !x.best).length;
  const lost = score.reduce((a, x) => a + x.loss, 0);
  const worst = score.reduce((a, x) => (x.loss > a.loss ? x : a));
  return (
    <div className="accuracy">
      <details>
        <summary>
          Genauigkeit: <b>{Math.round((same / total) * 100)} %</b>{' '}
          <span className="nowrap">
            ({same} von {total} {total === 1 ? 'Karte' : 'Karten'} wie der Meister)
          </span>
        </summary>
        <p className="small">
          Verglichen wird mit dem Computer „Meister“, nur mit deinem Wissen in dem Moment. Es zählen nur Karten, bei denen du eine Wahl hattest.
          Bei fast gleich guten Karten schwankt auch der Meister, er selbst kommt im Schnitt auf etwa 90 %. Die Spielpunkte sind geschätzt:
          Die übrigen Karten werden vielfach passend verteilt und beide Karten zu Ende gespielt. Der Schnitt gilt für alle {total}, gleiche Karten zählen 0.
        </p>
      </details>
      <p>
        {lost / total < 0.005 ? (
          'Im Schnitt so gut wie der Meister'
        ) : (
          <>
            Im Schnitt <b>{number(lost / total, 2)} Spielpunkte</b> je Karte schlechter als der Meister, <span className="nowrap">zusammen etwa {number(lost, 1)}</span>
          </>
        )}
      </p>
      {worst.best && worst.loss >= COSTLY && (
        <p>
          <button className="link" title="Im Replay ansehen" onClick={() => onShow(worst.trick)}>
            Teuerste Karte: Stich {worst.trick}, {label(worst.played)} statt {label(worst.best)} <span className="nowrap">(etwa {number(worst.loss, 1)} Spielpunkte)</span>
          </button>
        </p>
      )}
    </div>
  );
}
