import { type SessionState, asGoodAsMaster, cardLabel, parseCardId } from '@doppelkopf/engine';
import { type Accuracy, type EndEyes, type GameAccuracy, REFERENCES, type SessionAccuracy, accuracyLog, combine, gainText, goodChoices, useSessionAccuracy } from '../accuracy';
import { LEVEL_LABEL } from './Setup';

const number = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');
const percent = (v: number) => `${Math.round(v * 100)} %`;
const label = (id: string) => cardLabel(parseCardId(id));

const Share = ({ a }: { a: Accuracy }) => (
  <>
    <b>{percent(goodChoices(a) / a.choices)}</b>{' '}
    <span className="nowrap">
      ({goodChoices(a)} von {a.choices} Karten so gut wie der Meister)
    </span>
  </>
);

interface AccuracyLineProps {
  score: GameAccuracy | null | undefined;
  end: EndEyes;
  /** Aufgeklappt; von außen gehalten, damit es nach dem Replay so bleibt. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Diesen Stich im Replay ansehen. */
  onShow: (trick: number) => void;
}

/** Genauigkeit in der Abrechnung: der Anteil, aufgeklappt auch der Unterschied in Punkten und jede Karte, bei der der Meister eine andere gelegt hätte. */
export function AccuracyLine({ score: a, end, open, onOpen, onShow }: AccuracyLineProps) {
  if (a === null) return null;
  if (!a) return <p className="accuracy small">Genauigkeit wird gerechnet …</p>;
  // Gerundete Werte summieren, damit die Summe zur Liste passt.
  const eyes = a.moves.reduce((n, x) => n + Math.round(x.eyes ?? 0), 0);
  const equal = a.moves.filter(asGoodAsMaster).length;
  return (
    <details className="accuracy" open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
      <summary>
        Genauigkeit: <Share a={a} />
      </summary>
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
        <>
          <p>
            Was der Meister anders gespielt hätte: {a.moves.length} {a.moves.length === 1 ? 'Karte' : 'Karten'}
            {equal > 0 && `, davon ${equal} gleich gut`}
          </p>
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
        </>
      )}
      <p className="small">
        Gezählt werden nur Karten, bei denen du eine Wahl hattest. Verglichen wird mit dem Computer „Meister“, nur mit deinem Wissen in dem Moment. Eine
        andere Karte zählt als so gut, wenn sie praktisch keine Spielpunkte kostet. Geschätzt wird das, indem die übrigen Karten vielfach passend verteilt
        und beide Karten zu Ende gespielt werden. Das ist ein Schnitt, in der einzelnen Runde kann es anders kommen. Punkte sind die 240 aus den Karten,
        Spielpunkte die aus der Wertung.
      </p>
      <p className="small">
        Zum Vergleich über viele Runden: {REFERENCES.map((r) => `${LEVEL_LABEL[r.level]} ${percent(r.share)}`).join(', ')}.
      </p>
    </details>
  );
}

/** Tabelle: der Spieler, eingeordnet zwischen den Computerstärken. */
export function AccuracyTable({ accuracy: a, games }: { accuracy: Accuracy; games: number }) {
  const me = { name: 'Du', share: goodChoices(a) / a.choices, loss: a.lost / games, me: true };
  const rows = [me, ...REFERENCES.map((r) => ({ name: LEVEL_LABEL[r.level], share: r.share, loss: r.loss, me: false }))].sort((p, q) => q.share - p.share);
  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Zum Vergleich</th>
            <th className="num">so gut wie der Meister</th>
            <th className="num">Punkte je Runde</th>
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
      <p className="small">Punkte je Runde: so viele Spielpunkte verlieren die eigenen Karten im Schnitt gegenüber denen des Meisters, geschätzt. Beim Anteil zählen nur Karten, bei denen es eine Wahl gab.</p>
    </>
  );
}

/** Genauigkeit am Rundenende, über alle Spiele der Partie. */
export function SessionAccuracyView({ x, folded }: { x: SessionAccuracy; /** Die Vergleichstabelle zugeklappt. */ folded?: boolean }) {
  if (x.done < x.games)
    return (
      <p className="accuracy small">
        Genauigkeit wird gerechnet … ({x.done} von {x.games} {x.games === 1 ? 'Runde' : 'Runden'})
      </p>
    );
  if (!x.accuracy.choices) return null;
  if (folded)
    return (
      <details className="accuracy total">
        <summary>
          Genauigkeit: <Share a={x.accuracy} />
        </summary>
        <AccuracyTable accuracy={x.accuracy} games={x.rated} />
      </details>
    );
  return (
    <section className="accuracy total" aria-label="Genauigkeit">
      <p>
        Genauigkeit: <Share a={x.accuracy} />
      </p>
      <AccuracyTable accuracy={x.accuracy} games={x.rated} />
    </section>
  );
}

export function FinalAccuracy({ session, me, folded }: { session: SessionState; me: number; folded?: boolean }) {
  return <SessionAccuracyView x={useSessionAccuracy(session, me)} folded={folded} />;
}

/** Statistik: Genauigkeit über alle gewerteten Spiele auf diesem Gerät. */
export function AccuracyAverage() {
  const log = accuracyLog();
  const a = combine(log);
  if (!a.choices) return null;
  return (
    <section className="accuracy total" aria-label="Genauigkeit">
      <h3>Deine Genauigkeit</h3>
      <p>
        <Share a={a} />, {log.length === 1 ? 'eine Runde' : `${log.length} Runden`}
      </p>
      <AccuracyTable accuracy={a} games={log.length} />
    </section>
  );
}
