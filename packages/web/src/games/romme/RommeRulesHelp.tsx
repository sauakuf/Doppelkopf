import { Dialog } from '../../components/Dialog';
import { CardImg } from './card-src';
import type { RommeRules } from './engine';
import { cardId, label, parseCard } from './melds';

function Cards({ ids }: { ids: string }) {
  return (
    <div className="lesson-cards">
      {ids.split(' ').map(parseCard).map((c) => (
        <span key={cardId(c)} role="img" aria-label={label(c)}>
          <CardImg card={c} />
        </span>
      ))}
    </div>
  );
}

/** Die Regeln, so wie sie eingestellt sind; auch zum Aufklappen bei „Neue Partie“ und im Warteraum. */
export function RommeRulesText({ rules: r }: { rules: RommeRules }) {
  return (
    <>
      <p>
        Gespielt wird mit zwei Blättern zu 52 Karten und {r.jokers} Jokern. Jeder bekommt 13 Karten. Du sammelst <b>Sätze</b> und <b>Folgen</b> und legst sie offen aus.
      </p>
      <p>
        <b>Satz:</b> drei oder vier Karten mit demselben Wert, jede in einer anderen Farbe.
      </p>
      <Cards ids="kreuz-9 herz-9 pik-9" />
      <p>
        <b>Folge:</b> mindestens drei Karten einer Farbe hintereinander. Das Ass steht vor der 2 oder hinter dem König, aber nicht dazwischen.
      </p>
      <Cards ids="herz-10 herz-B herz-D herz-K" />
      <h3 className="sub">Dein Zug</h3>
      <ol>
        <li>
          <b>Ziehen:</b> eine Karte vom Stapel oder die oberste von der Ablage{r.takeEarly ? '' : '. Die Ablage darfst du erst nehmen, wenn du ausgelegt hast'}.
        </li>
        <li>
          <b>Auslegen</b>, wenn du möchtest.{' '}
          {r.first ? `Beim ersten Mal brauchst du zusammen mindestens ${r.first} Punkte, danach ist jeder Satz und jede Folge erlaubt.` : 'Jeder Satz und jede Folge ist erlaubt.'} Hast du ausgelegt, darfst du auch im selben Zug Karten bei allen anlegen.
        </li>
        <li>
          <b>Abwerfen:</b> Zum Schluss legst du eine Karte offen ab. Eine eben genommene Karte darfst du nicht gleich wieder abwerfen.
        </li>
      </ol>
      <p>Wer seine letzte Karte abwirft, gewinnt. Eine Karte musst du dafür immer behalten.</p>
      <h3 className="sub">Joker</h3>
      <Cards ids="karo-5 joker-1 karo-7" />
      <p>
        Ein Joker ersetzt jede Karte, hier die Karo 6. In einer Folge liegen nie zwei Joker nebeneinander, und es sind nie mehr Joker als echte Karten. Hast du ausgelegt und die Karte, für die ein Joker liegt, darfst du sie
        gegen ihn tauschen. Den Joker darfst du behalten oder gleich wieder verwenden.
      </p>
      <h3 className="sub">Punkte</h3>
      <p>
        2 bis 10 zählen ihren Wert, Bube, Dame und König 10, das Ass 11 (vor der 2 nur 1). Ein ausgelegter Joker zählt wie die Karte, die er ersetzt, auf der Hand 20. Am Ende bekommt jeder Minuspunkte für seine übrigen Karten
        {r.handDouble ? '. Legt der Sieger alles in einem einzigen Zug aus, zählen sie doppelt' : ''}. Wer am Ende der Partie die wenigsten hat, gewinnt.
      </p>
    </>
  );
}

export function RommeRulesHelp({ rules, onClose, onPractice }: { rules: RommeRules; onClose: () => void; onPractice?: () => void }) {
  return (
    <Dialog title="So geht Rommé" onClose={onClose}>
      <RommeRulesText rules={rules} />
      <div className="row end sticky-foot">
        {onPractice && <button onClick={onPractice}>Übungsspiel starten</button>}
        <button className="primary" onClick={onClose}>
          Verstanden
        </button>
      </div>
    </Dialog>
  );
}
