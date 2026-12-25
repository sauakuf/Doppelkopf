import type { SessionState } from '@doppelkopf/engine';
import { cardLabel, parseCardId } from '@doppelkopf/engine';
import { type Accuracy, REFERENCES, type SessionAccuracy, useSessionAccuracy } from '../accuracy';
import { LEVEL_LABEL } from './Setup';

const number = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');
const percent = (v: number) => `${Math.round(v * 100)} %`;
const label = (id: string) => cardLabel(parseCardId(id));

/** Ab so vielen Spielpunkten wird die teuerste Karte genannt; darunter ist der Unterschied kaum größer als die Unschärfe. */
const COSTLY = 0.2;

const Share = ({ a }: { a: Accuracy }) => (
  <>
    <b>{percent(a.same / a.total)}</b>{' '}
    <span className="nowrap">
      ({a.same} von {a.total} {a.total === 1 ? 'Karte' : 'Karten'} wie der Meister)
    </span>
  </>
);

const Lost = ({ a }: { a: Accuracy }) =>
  a.lost / a.total < 0.005 ? (
    <>Im Schnitt so gut wie der Meister</>
  ) : (
    <>
      Im Schnitt <b>{number(a.lost / a.total, 2)} Spielpunkte</b> je Karte schlechter als der Meister, <span className="nowrap">zusammen etwa {number(a.lost, 1)}</span>
    </>
  );

function Worst({ a }: { a: Accuracy }) {
  const w = a.worst!;
  return (
    <>
      Teuerste Karte: {w.game && `Spiel ${w.game}, `}Stich {w.trick}, {label(w.played)} statt {label(w.best!)} <span className="nowrap">(etwa {number(w.loss, 1)} Spielpunkte)</span>
    </>
  );
}

const costly = (a: Accuracy) => !!a.worst?.best && a.worst.loss >= COSTLY;

/** Genauigkeit in der Abrechnung; aufgeklappt steht, was sie bedeutet. `onShow`: teuerste Karte im Replay ansehen. */
export function AccuracyLine({ score, onShow }: { score: Accuracy | null | undefined; onShow: (trick: number) => void }) {
  if (score === null) return null;
  if (!score) return <p className="accuracy small">Genauigkeit wird gerechnet …</p>;
  return (
    <div className="accuracy">
      <details>
        <summary>
          Genauigkeit: <Share a={score} />
        </summary>
        <p className="small">
          Verglichen wird mit dem Computer „Meister“, nur mit deinem Wissen in dem Moment. Es zählen nur Karten, bei denen du eine Wahl hattest. Die
          Spielpunkte sind geschätzt: Die übrigen Karten werden vielfach passend verteilt und beide Karten zu Ende gespielt.
        </p>
        <p className="small">
          Zum Vergleich über viele Spiele: {REFERENCES.map((r) => `${LEVEL_LABEL[r.level]} ${percent(r.share)}`).join(', ')}. Bei fast gleich guten
          Karten schwankt auch der Meister.
        </p>
      </details>
      <p>
        <Lost a={score} />
      </p>
      {costly(score) && (
        <p>
          <button className="link" title="Im Replay ansehen" onClick={() => onShow(score.worst!.trick)}>
            <Worst a={score} />
          </button>
        </p>
      )}
    </div>
  );
}

/** Genauigkeit am Rundenende: über alle Spiele, eingeordnet zwischen den Computerstärken. */
export function SessionAccuracyView({ x }: { x: SessionAccuracy }) {
  const a = x.accuracy;
  if (x.done < x.games)
    return (
      <p className="accuracy small">
        Genauigkeit wird gerechnet … ({x.done} von {x.games} {x.games === 1 ? 'Spiel' : 'Spielen'})
      </p>
    );
  if (!a.total) return null;
  const me = { name: 'Du', share: a.same / a.total, loss: a.lost / a.total, me: true };
  const rows = [me, ...REFERENCES.map((r) => ({ name: LEVEL_LABEL[r.level], share: r.share, loss: r.loss, me: false }))].sort((p, q) => q.share - p.share);
  return (
    <section className="accuracy total" aria-label="Genauigkeit">
      <p>
        Genauigkeit: <Share a={a} />
      </p>
      <table>
        <thead>
          <tr>
            <th>Zum Vergleich</th>
            <th className="num">wie der Meister</th>
            <th className="num">Punkte je Karte</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className={r.me ? 'own' : undefined}>
              <td>{r.name}</td>
              <td className="num">{percent(r.share)}</td>
              <td className="num">{r.loss < 0.005 ? '0' : `−${number(r.loss, 2)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {costly(a) && (
        <p className="small">
          <Worst a={a} />
        </p>
      )}
      <p className="small">Punkte je Karte: so viele Spielpunkte schlechter als die Karte des Meisters, geschätzt. Es zählen nur Karten mit einer Wahl.</p>
    </section>
  );
}

export function FinalAccuracy({ session, me }: { session: SessionState; me: number }) {
  return <SessionAccuracyView x={useSessionAccuracy(session, me)} />;
}
