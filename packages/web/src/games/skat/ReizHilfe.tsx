import { type SkatFormat, type Suit, BASE_VALUE, bidValuesOf, nullValue } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import { type SkatDeck, jackName, suitIcon, suitName } from './cards';
import { kindName } from './labels';

/** Höchste Reizstufe in der Zahlenreihe; darüber wird praktisch nie gereizt. */
const LAST_STEP = 120;

/** Zeilen der Reiztabelle: je Spielart die Werte für mit/ohne 1 bis zur Zahl der Buben (ohne weitere Stufen). */
export function bidTable(f: SkatFormat): { kind: Suit | 'grand'; base: number; values: number[] }[] {
  const kinds: (Suit | 'grand')[] = [...[...f.suits].reverse(), 'grand'];
  return kinds.map((kind) => ({ kind, base: BASE_VALUE[kind], values: f.suits.map((_, i) => BASE_VALUE[kind] * (i + 2)) }));
}

/** Reizhilfe wie auf der Rückseite der Deckkarte, passend zum Blatt am Tisch (vier oder sechs Farben). */
export function ReizHilfe({ format: f, deck, onClose }: { format: SkatFormat; deck: SkatDeck; onClose: () => void }) {
  const five = f.suits.length === 6;
  const steps = bidValuesOf(f).filter((v) => v <= LAST_STEP);
  const nulls = [
    { name: 'Null', value: nullValue({ hand: false, ouvert: false }) },
    { name: 'Null Hand', value: nullValue({ hand: true, ouvert: false }) },
    { name: 'Null ouvert', value: nullValue({ hand: false, ouvert: true }) },
    { name: 'Null ouvert Hand', value: nullValue({ hand: true, ouvert: true }) },
  ];
  const ace = deck === 'deutsch' ? 'Daus' : 'Ass';
  return (
    <Dialog title={five ? 'Reizhilfe zu fünft' : 'Reizhilfe'} wide onClose={onClose}>
      <table className="reiz-table">
        <thead>
          <tr>
            <th scope="col">mit oder ohne</th>
            {f.suits.map((s, i) => (
              <th key={s} scope="col">
                {i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bidTable(f).map((r) => (
            <tr key={r.kind}>
              <th scope="row">
                {r.kind === 'grand' ? <span className="suit-icon" /> : <img className="suit-icon" src={suitIcon(r.kind, deck)} alt="" />}
                {kindName(r.kind, deck)} <span className="base">{r.base}</span>
              </th>
              {r.values.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <b>Mit</b> oder <b>ohne:</b> Zähle die {jackName(deck)} von oben ({f.suits.map((s) => suitName(s, deck)).join(', ')}), die du lückenlos hast oder die dir lückenlos fehlen. Bei allen {f.suits.length} zählt im Farbspiel der Trumpf ab {ace} weiter.
      </p>
      <p>
        <b>Je eine Stufe mehr</b> (noch einmal der Grundwert): Hand, Schneider, Schneider angesagt, Schwarz, Schwarz angesagt, ouvert. Schneider heißt hier: mindestens {f.totalEyes - f.schneiderAt} von {f.totalEyes} Augen.
      </p>
      <dl className="reiz-null">
        {nulls.map((n) => (
          <div key={n.name}>
            <dt>{n.name}</dt>
            <dd>{n.value}</dd>
          </div>
        ))}
      </dl>
      <p>
        <b>Reizstufen:</b> <span className="reiz-steps">{steps.join(' · ')} …</span>
      </p>
      <div className="row end sticky-foot">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}
