import { type Card, type Rank, type Suit, cardId } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import type { Rules } from './engine';
import { type SkatDeck, skatCardLabel, skatCardSrc } from '../skat/cards';

const c = (suit: Suit, rank: Rank): Card => ({ suit, rank });

function Example({ cards, deck, children }: { cards: Card[]; deck: SkatDeck; children: React.ReactNode }) {
  return (
    <div className="sw-example">
      <div className="lesson-cards">
        {cards.map((x) => (
          <img key={cardId(x)} src={skatCardSrc(x, deck)} alt={skatCardLabel(x, deck)} />
        ))}
      </div>
      <p>{children}</p>
    </div>
  );
}

/** Die Regeln, so wie sie eingestellt sind; auch zum Aufklappen bei „Neue Partie“ und im Warteraum. */
export function SchwimmenRulesText({ rules: r, deck }: { rules: Rules; deck: SkatDeck }) {
  return (
    <>
      <p>
        Jeder hat drei Karten, drei liegen offen in der Mitte. Sammle <b>drei Karten einer Farbe</b> mit möglichst vielen Punkten. Es zählt nur deine beste Farbe.
      </p>
      <Example deck={deck} cards={[c('herz', 'A'), c('herz', 'K'), c('pik', '9')]}>
        <b>21 Punkte:</b> Ass 11 und König 10 in Herz. {deck === 'deutsch' ? 'Zehn, König, Ober und Unter' : 'Zehn, König, Dame und Bube'} zählen 10, die übrigen ihre Zahl.
      </Example>
      <Example deck={deck} cards={[c('kreuz', '8'), c('karo', '8'), c('pik', '8')]}>
        <b>30,5 Punkte:</b> drei gleiche{r.fire ? '' : ', auch drei Asse'}.
      </Example>
      <Example deck={deck} cards={[c('kreuz', 'A'), c('kreuz', '10'), c('kreuz', 'D')]}>
        <b>31 Punkte:</b> mehr geht in einer Farbe nicht. Das Spiel endet sofort{r.allLoseAt31 ? ', und alle anderen verlieren ein Leben' : ''}.
      </Example>
      {r.fire && (
        <Example deck={deck} cards={[c('kreuz', 'A'), c('herz', 'A'), c('karo', 'A')]}>
          <b>Feuer:</b> drei Asse. Das Spiel endet sofort, und alle anderen verlieren ein Leben.
        </Example>
      )}
      {r.dealerChoice && (
        <>
          <h3 className="sub">Vor dem ersten Zug</h3>
          <p>Der Geber schaut sein Blatt an und behält es, oder er nimmt dafür ungesehen ein zweites Päckchen. Das andere kommt offen in die Mitte.</p>
        </>
      )}
      <h3 className="sub">Wenn du dran bist</h3>
      <ul>
        <li>
          <b>Tauschen:</b> eine Karte gegen eine aus der Mitte, oder alle drei. Zwei geht nicht.
        </li>
        <li>
          <b>Schieben:</b> nichts tun. Schieben alle nacheinander, kommen drei neue Karten in die Mitte.
        </li>
        <li>
          <b>Klopfen:</b> auch gleich nach dem Tauschen. Alle anderen kommen noch einmal dran, dann wird aufgedeckt.
        </li>
      </ul>
      <h3 className="sub">Leben</h3>
      <p>
        Jeder beginnt mit {r.lives === 1 ? 'einem Leben' : `${r.lives} Leben`}. Wer beim Aufdecken am wenigsten Punkte hat, verliert eins, bei Gleichstand alle mit diesem Wert. Ohne Leben schwimmst du und darfst weiterspielen. Verlierst du dann noch einmal, bist du raus. Wer zuletzt übrig bleibt, gewinnt.
      </p>
    </>
  );
}

export function SchwimmenRules({ rules, deck, onClose, onPractice }: { rules: Rules; deck: SkatDeck; onClose: () => void; onPractice?: () => void }) {
  return (
    <Dialog title="So geht Schwimmen" onClose={onClose}>
      <SchwimmenRulesText rules={rules} deck={deck} />
      <div className="row end sticky-foot">
        {onPractice && <button onClick={onPractice}>Übungsspiel starten</button>}
        <button className="primary" onClick={onClose}>
          Alles klar
        </button>
      </div>
    </Dialog>
  );
}
