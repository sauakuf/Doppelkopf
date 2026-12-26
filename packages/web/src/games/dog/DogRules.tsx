/** Die Regeln von Dog, passend zu Partie mit oder ohne Partner. */
import { Dialog } from '../../components/Dialog';
import { DogCard } from './DogCard';
import { DEFAULT_RULES, type Rules } from './engine';

/** Zahlwort für zwei bis fünf Figuren. */
export const count = (n: number): string => ['zwei', 'drei', 'vier', 'fünf'][n - 2]!;

const CARDS: readonly [name: string, text: string, picture: string][] = [
  ['1/11', 'eine Figur herausbringen, oder 1 oder 11 vor', 'herz-A'],
  ['13', 'eine Figur herausbringen oder 13 vor', 'herz-K'],
  ['12', '12 vor', 'herz-D'],
  ['Tauschkarte', 'eine eigene Figur mit einer fremden tauschen', 'herz-B'],
  ['7', '7 Felder, auch auf mehrere Figuren verteilt; wer überholt wird, muss heim', 'herz-7'],
  ['4', '4 vor oder 4 zurück', 'herz-4'],
  ['2, 3, 5, 6, 8, 9, 10', 'so viele Felder vor', 'herz-5'],
  ['Joker', 'jede beliebige Karte', 'joker-1'],
];

export function DogRulesText({ teams, rules = DEFAULT_RULES }: { teams: boolean; rules?: Rules }) {
  const n = rules.goals;
  return (
    <>
      <p>
        Wie Mensch ärgere Dich nicht, aber mit <b>Karten statt Würfel</b>: Bring {teams ? `deine ${count(n)} Figuren und die deines Partners` : `${count(n)} deiner ${count(n + 1)} Figuren`} im Uhrzeigersinn einmal ums Brett in die Zielfelder.
      </p>
      <h3 className="sub">Karten</h3>
      <table className="dog-cards">
        <tbody>
          {CARDS.map(([card, text, picture]) => (
            <tr key={card}>
              <td className="dog-cards-pic">
                <DogCard card={picture} />
              </td>
              <th scope="row">{card}</th>
              <td>{text}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="sub">Ablauf</h3>
      <ul>
        <li>Es gibt reihum 6, 5, 4, 3 und 2 Karten, dann wieder 6. Nachgezogen wird nicht.</li>
        {rules.pass && <li>Vor dem ersten Zug gibt jeder eine Karte verdeckt {teams ? 'seinem Partner' : 'nach links weiter'}.</li>}
        {(rules.out || !teams) && <li>Eine Figur steht schon zu Beginn auf dem Start.</li>}
        <li>Wer ziehen kann, muss, auch wenn es ihm schadet.</li>
        <li>{teams ? 'Wer mit keiner Karte ziehen kann, gibt alle ab und wartet bis zum nächsten Geben.' : 'Wer mit keiner Karte ziehen kann, tauscht eine gegen eine neue. Geht es dann immer noch nicht, wirft er eine ab.'}</li>
      </ul>
      <h3 className="sub">Auf dem Brett</h3>
      <ul>
        <li>Wer genau auf eine andere Figur trifft, schickt sie heim, auch eigene{teams ? ' und die des Partners' : ''}.</li>
        <li>Auf dem <b>eigenen Startfeld</b> mit dem Dreieck ist eine Figur geschützt. Niemand kommt an ihr vorbei, auch die eigenen nicht.</li>
        <li>Ins Ziel geht es vorwärts über den eigenen Start und nur mit genau passender Zahl. Direkt vom Startfeld aus geht es nicht hinein, aber zum Beispiel nach einer 4 zurück.</li>
        <li>Im Ziel wird niemand übersprungen, geschlagen oder getauscht.</li>
        <li>Die 7 muss ganz aufgehen. Sie schickt alle heim, die sie überholt, auch eigene Figuren.</li>
        <li>Die Tauschkarte tauscht nicht mit Figuren im Zwinger, im Ziel oder auf ihrem eigenen Start.</li>
      </ul>
      {teams && <p>Sind deine {count(n)} Figuren im Ziel, ziehst du für deinen Partner weiter. Das Paar gewinnt, wenn alle Figuren beider im Ziel sind.</p>}
    </>
  );
}

export function DogRules({ teams, rules, onClose, onPractice }: { teams: boolean; rules?: Rules; onClose: () => void; onPractice?: () => void }) {
  return (
    <Dialog title="So geht Dog" onClose={onClose}>
      <DogRulesText teams={teams} rules={rules} />
      <div className="row end sticky-foot">
        {onPractice && <button onClick={onPractice}>Tutorial starten</button>}
        <button className="primary" onClick={onClose}>
          Alles klar
        </button>
      </div>
    </Dialog>
  );
}
