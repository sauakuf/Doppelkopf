import { Dialog } from '../../components/Dialog';
import { type SkatDeck, jackName, skatCardLabel } from '../skat/cards';
import { CardImg } from '../skat/SkatScreen';
import type { MauCard, MauRules } from './engine';

function Cards({ cards, deck }: { cards: MauCard[]; deck: SkatDeck }) {
  return (
    <div className="lesson-cards">
      {cards.map((c) => (
        <span key={c.suit + c.rank} role="img" aria-label={skatCardLabel(c, deck)}>
          <CardImg card={c} deck={deck} />
        </span>
      ))}
    </div>
  );
}

/** Die Regeln, so wie sie eingestellt sind; auch zum Aufklappen bei „Neue Partie“ und im Warteraum. */
export function MauRulesText({ rules: r, deck }: { rules: MauRules; deck: SkatDeck }) {
  const jack = deck === 'deutsch' ? 'Unter' : 'Bube';
  const aJack = deck === 'deutsch' ? 'einen Unter' : 'einen Buben';
  return (
    <>
      <p>
        Gespielt wird mit 32 Karten, ab fünf Spielern mit zwei Blättern. Jeder bekommt {r.handSize} Karten. Du legst eine Karte auf die Ablage, die in <b>Farbe oder Wert</b> passt. Auf Herz 9 passt also jedes Herz und jede 9:
      </p>
      <Cards deck={deck} cards={[{ suit: 'herz', rank: '9' }, { suit: 'herz', rank: 'K' }, { suit: 'pik', rank: '9' }]} />
      <p>
        Passt nichts, ziehst du eine Karte. {r.playDrawn ? 'Passt danach etwas, darfst du es gleich legen.' : 'Danach ist der Nächste dran.'} Wer zuerst keine Karten mehr hat, gewinnt.
      </p>
      <h3 className="sub">Sonderkarten</h3>
      <Cards deck={deck} cards={[{ suit: 'pik', rank: '7' }, { suit: 'karo', rank: '8' }, { suit: 'kreuz', rank: 'B' }, ...(r.nineReverses ? [{ suit: 'herz', rank: '9' } as const] : []), ...(r.aceAgain ? [{ suit: 'pik', rank: 'A' } as const] : [])]} />
      <ul>
        <li>
          <b>7:</b> Der Nächste zieht zwei Karten{r.playAfterSeven ? '.' : ' und ist dann nicht mehr dran.'} {r.stackSevens && 'Hat er selbst eine 7, darf er sie legen. Dann zieht der Übernächste vier und so weiter.'}
        </li>
        <li>
          <b>8:</b> Der Nächste setzt aus. Zu zweit bist du gleich noch einmal dran.
        </li>
        <li>
          <b>{jack}:</b> Du wünschst dir eine Farbe. Er passt auf alles{r.jackOnJack ? '' : `, nur nicht auf ${aJack}`}, aber nicht, wenn du wegen einer 7 ziehen musst.
        </li>
        {r.nineReverses && (
          <li>
            <b>9:</b> Die Richtung wechselt. Zu zweit ändert das nichts.
          </li>
        )}
        {r.aceAgain && (
          <li>
            <b>Ass:</b> Du bist noch einmal dran.
          </li>
        )}
      </ul>
      {r.sayMau && (
        <p>
          Legst du deine vorletzte Karte, drückst du vorher oder gleich danach auf <b>„Mau!“</b>. Ist der Nächste schneller, ziehst du eine Strafkarte.
        </p>
      )}
      <h3 className="sub">Minuspunkte</h3>
      <p>Für übrige Karten: 7, 8, 9 und 10 zählen ihren Wert, Ass 11, König 4, {deck === 'deutsch' ? 'Ober' : 'Dame'} 3, {jackName(deck)} 20. Wer am Ende die wenigsten Minuspunkte hat, gewinnt die Partie.</p>
    </>
  );
}

export function MauRulesHelp({ rules, deck, onClose, onPractice }: { rules: MauRules; deck: SkatDeck; onClose: () => void; onPractice?: () => void }) {
  return (
    <Dialog title="So geht Mau-Mau" onClose={onClose}>
      <MauRulesText rules={rules} deck={deck} />
      <div className="row end sticky-foot">
        {onPractice && <button onClick={onPractice}>Übungsspiel starten</button>}
        <button className="primary" onClick={onClose}>
          Verstanden
        </button>
      </div>
    </Dialog>
  );
}
