import { type SessionState, asGoodAsMaster, cardLabel, parseCardId } from '@doppelkopf/engine';
import { type Accuracy, type EndEyes, type GameAccuracy, REFERENCES, type SessionAccuracy, accuracyLog, combine, gainText, useSessionAccuracy } from '../accuracy';
import { LEVEL_LABEL } from './Setup';

const number = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');
const percent = (v: number) => `${Math.round(v * 100)} %`;
const label = (id: string) => cardLabel(parseCardId(id));

const Share = ({ a }: { a: Accuracy }) => (
  <>
    <b>{percent(a.good / a.cards)}</b>{' '}
    <span className="nowrap">
      ({a.good} von {a.cards} Karten so gut wie der Meister)
    </span>
  </>
);

/**
 * Genauigkeit in der Abrechnung: Anteil, Augen weniger und jede Karte, bei der der Meister eine andere gelegt
 * hätte. `onShow`: diesen Stich im Replay ansehen.
 */
export function AccuracyLine({ score: a, end, onShow }: { score: GameAccuracy | null | undefined; end: EndEyes; onShow: (trick: number) => void }) {
  if (a === null) return null;
  if (!a) return <p className="accuracy small">Genauigkeit wird gerechnet …</p>;
  // Gerundete Werte summieren, damit die Summe zur Liste passt.
  const eyes = a.moves.reduce((n, x) => n + Math.round(x.eyes ?? 0), 0);
  const equal = a.moves.filter(asGoodAsMaster).length;
  return (
    <div className="accuracy">
      <details>
        <summary>
          Genauigkeit: <Share a={a} />
        </summary>
        <p className="small">
          Verglichen wird mit dem Computer „Meister“, nur mit deinem Wissen in dem Moment. Hattest du keine Wahl, hätte er dasselbe gelegt. Eine andere
          Karte zählt als so gut, wenn sie praktisch keine Spielpunkte kostet. Geschätzt wird das, indem die übrigen Karten vielfach passend
          verteilt und beide Karten zu Ende gespielt werden. Das ist ein
          Schnitt, im einzelnen Spiel kann es anders kommen. Punkte sind die 240 aus den Karten, Spielpunkte die aus der Wertung.
        </p>
        <p className="small">
          Zum Vergleich über viele Spiele: {REFERENCES.map((r) => `${LEVEL_LABEL[r.level]} ${percent(r.share)}`).join(', ')}.
        </p>
      </details>
      <p>
        {a.lost < 0.05 ? (
          'Kein Spielpunkt schlechter als der Meister'
        ) : (
          <>
            Etwa{' '}
            <b>
              {eyes >= 1 && `${eyes} ${eyes === 1 ? 'Punkt' : 'Punkte'} und `}
              {number(a.lost, 1)} Spielpunkte
            </b>{' '}
            weniger als mit den Karten des Meisters
          </>
        )}
      </p>
      {a.moves.length > 0 && (
        <details>
          <summary>
            Was der Meister anders gespielt hätte: {a.moves.length} {a.moves.length === 1 ? 'Karte' : 'Karten'}
            {equal > 0 && `, davon ${equal} gleich gut`}
          </summary>
          <ul>
            {a.moves.map((x) => (
              <li key={x.trick}>
                <button className="link" title="Im Replay ansehen" onClick={() => onShow(x.trick)}>
                  <b>Stich {x.trick}:</b> {label(x.best)} statt {label(x.played)}
                  <span className="gain">{gainText(x, end)}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Tabelle: der Spieler, eingeordnet zwischen den Computerstärken. */
export function AccuracyTable({ accuracy: a, games }: { accuracy: Accuracy; games: number }) {
  const me = { name: 'Du', share: a.good / a.cards, loss: a.lost / games, me: true };
  const rows = [me, ...REFERENCES.map((r) => ({ name: LEVEL_LABEL[r.level], share: r.share, loss: r.loss, me: false }))].sort((p, q) => q.share - p.share);
  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Zum Vergleich</th>
            <th className="num">so gut wie der Meister</th>
            <th className="num">Punkte je Spiel</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className={r.me ? 'own' : undefined}>
              <td>{r.name}</td>
              <td className="num">{percent(r.share)}</td>
              <td className="num">{r.loss < 0.05 ? '0' : `−${number(r.loss, 1)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small">Punkte je Spiel: so viele Spielpunkte verlieren die eigenen Karten im Schnitt gegenüber denen des Meisters, geschätzt.</p>
    </>
  );
}

/** Genauigkeit am Rundenende, über alle Spiele der Partie. */
export function SessionAccuracyView({ x }: { x: SessionAccuracy }) {
  if (x.done < x.games)
    return (
      <p className="accuracy small">
        Genauigkeit wird gerechnet … ({x.done} von {x.games} {x.games === 1 ? 'Spiel' : 'Spielen'})
      </p>
    );
  if (!x.accuracy.cards) return null;
  return (
    <section className="accuracy total" aria-label="Genauigkeit">
      <p>
        Genauigkeit: <Share a={x.accuracy} />
      </p>
      <AccuracyTable accuracy={x.accuracy} games={x.rated} />
    </section>
  );
}

export function FinalAccuracy({ session, me }: { session: SessionState; me: number }) {
  return <SessionAccuracyView x={useSessionAccuracy(session, me)} />;
}

/** Statistik: Genauigkeit über alle gewerteten Spiele auf diesem Gerät. */
export function AccuracyAverage() {
  const log = accuracyLog();
  if (!log.length) return null;
  const a = combine(log);
  return (
    <section className="accuracy total" aria-label="Genauigkeit">
      <h3>Deine Genauigkeit</h3>
      <p>
        <Share a={a} />, {log.length === 1 ? 'ein Spiel' : `${log.length} Spiele`}
      </p>
      <AccuracyTable accuracy={a} games={log.length} />
    </section>
  );
}
