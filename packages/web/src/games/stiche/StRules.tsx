/** Regeln von „Stiche ansagen“, so wie sie eingestellt sind: als Dialog und zum Aufklappen bei „Neue Partie“ und im Warteraum. */
import { type Card, type Play, type Rules, type Scoring, SCORINGS, cardLabel, scoreOf, winningIndex } from '@doppelkopf/stiche-engine';
import { Dialog } from '../../components/Dialog';
import { signed } from '../../format';
import { CardImg } from './StBoard';

const TRICK: Play[] = (
  [
    { suit: 'herz', rank: 'K' },
    { suit: 'herz', rank: '4' },
    { suit: 'kreuz', rank: '2' },
    { suit: 'karo', rank: 'A' },
  ] satisfies Card[]
).map((card, seat) => ({ seat, card }));

/** Wie sich die Kartenzahl ändert, aus dem Plan der Partie gelesen (der nach dem Weiterspielen länger sein kann). */
export function courseText(plan: readonly number[]): string {
  const top = Math.max(...plan);
  const cards = (n: number) => (n === 1 ? 'eine Karte' : `${n} Karten`);
  if (plan[0] === top && top > 1) return `Im ersten Spiel bekommt jeder ${cards(top)}, dann von Spiel zu Spiel eine weniger bis zu einer Karte.`;
  const back = plan[plan.indexOf(top) + 1] === top - 1;
  return `Im ersten Spiel bekommt jeder eine Karte, dann von Spiel zu Spiel eine mehr bis zu ${cards(top)}${back ? ' und danach wieder weniger' : ''}.`;
}

const SCORING_TEXT: Record<Scoring, string> = {
  genau: 'Genau getroffen gibt 10 Punkte und 1 Punkt je Stich. Daneben gibt es nichts.',
  stiche: 'Jeder Stich gibt 1 Punkt. Genau getroffen gibt 10 Punkte dazu.',
  abzug: 'Genau getroffen gibt 10 Punkte und 1 Punkt je Stich. Daneben kostet jeder Stich zu viel oder zu wenig 2 Punkte.',
};

const CASES = [
  [2, 2],
  [0, 0],
  [2, 3],
  [2, 0],
] as const;

export function StRulesText({ rules, plan }: { rules: Rules; plan: readonly number[] }) {
  const best = winningIndex(TRICK, rules.trump ? 'kreuz' : null);
  return (
    <>
      <p>
        <b>Ziel:</b> Sag vorher, wie viele Stiche du machst, und triff die Zahl genau. Zu viele Stiche sind genauso daneben wie zu wenige.
      </p>
      <ol>
        <li>
          <b>Geben:</b> Gespielt wird mit 52 Karten. {courseText(plan)}
        </li>
        <li>
          <b>Trumpf:</b> {rules.trump ? 'Nach dem Geben wird eine Karte aufgedeckt. Ihre Farbe ist Trumpf und sticht alle anderen.' : 'Gibt es in dieser Partie nicht.'}
        </li>
        <li>
          <b>Ansagen:</b> Reihum sagt jeder seine Stiche an, der Geber zuletzt. {rules.mustMiss ? 'Er darf die Summe nicht passend machen. Deshalb liegt immer mindestens einer daneben.' : 'Die Ansagen dürfen zusammen auch genau aufgehen.'}
        </li>
        <li>
          <b>Spielen:</b> Links vom Geber geht es los. Wer die ausgespielte Farbe hat, muss sie bedienen. Wer sie nicht hat, legt, was er will. Das Ass ist am höchsten, die Zwei am niedrigsten. Wer den Stich macht, spielt als Nächster aus.
        </li>
      </ol>
      <h3 className="sub">Ein Stich als Beispiel</h3>
      <div className="lesson-cards">
        {TRICK.map(({ card }, i) => (
          <figure key={i} className={i === best ? 'win' : ''} role="img" aria-label={`${cardLabel(card)}${i === best ? ', gewinnt den Stich' : ''}`}>
            <CardImg card={card} />
            <figcaption>{i === best ? 'gewinnt' : `${i + 1}. Karte`}</figcaption>
          </figure>
        ))}
      </div>
      <p>
        {rules.trump
          ? 'Herz wurde ausgespielt, Kreuz ist Trumpf. Der Dritte hat kein Herz und sticht mit der Kreuz 2. Das Karo Ass nützt nichts, weil Karo weder ausgespielt noch Trumpf ist.'
          : 'Herz wurde ausgespielt. Die höchste Herz-Karte gewinnt. Das Karo Ass nützt nichts, weil Karo nicht ausgespielt wurde.'}
      </p>
      <h3 className="sub">Punkte</h3>
      <p>{SCORING_TEXT[rules.scoring]}</p>
      <table className="mini-table">
        <thead>
          <tr>
            <th scope="col">Angesagt</th>
            <th scope="col">Gemacht</th>
            <th scope="col">Punkte</th>
          </tr>
        </thead>
        <tbody>
          {CASES.map(([bid, won]) => (
            <tr key={`${bid}-${won}`}>
              <td>{bid}</td>
              <td>{won}</td>
              <td>{signed(scoreOf(rules, bid, won))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function StRules({ rules, plan, onClose, onPractice }: { rules: Rules; plan: readonly number[]; onClose: () => void; onPractice?: () => void }) {
  return (
    <Dialog title="So geht Stiche ansagen" onClose={onClose}>
      <StRulesText rules={rules} plan={plan} />
      <p className="small">Wertung ({SCORINGS.length} Arten), Trumpf und Kartenzahl stellt man vor der Partie ein.</p>
      <div className="row end sticky-foot">
        {onPractice && <button onClick={onPractice}>Übungsspiel starten</button>}
        <button className="primary" autoFocus onClick={onClose}>
          Los geht’s
        </button>
      </div>
    </Dialog>
  );
}
