import { useState } from 'react';
import { type Card, type Rank, type Suit } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import { type SkatDeck, skatCardLabel } from './cards';
import { CardImg } from './SkatScreen';

const c = (suit: Suit, rank: Rank): Card => ({ suit, rank });

function Cards({ cards, deck }: { cards: Card[]; deck: SkatDeck }) {
  return (
    <div className={cards.length > 6 ? 'lesson-cards fan' : 'lesson-cards'}>
      {cards.map((x) => (
        <span key={`${x.suit}-${x.rank}`} role="img" aria-label={skatCardLabel(x, deck)}>
          <CardImg card={x} deck={deck} />
        </span>
      ))}
    </div>
  );
}

interface Page {
  title: string;
  body: (deck: SkatDeck) => React.ReactNode;
}

const PAGES: Page[] = [
  {
    title: 'Das Blatt',
    body: (deck) => (
      <>
        <p>Skat wird mit 32 Karten gespielt: vier Farben mit je Ass, Zehn, König, Dame, Bube, Neun, Acht und Sieben. Jeder bekommt zehn Karten, zwei liegen verdeckt als <b>Skat</b> in der Mitte.</p>
        <Cards deck={deck} cards={[c('herz', 'A'), c('herz', '10'), c('herz', 'K'), c('herz', 'D'), c('herz', 'B'), c('herz', '9'), c('herz', '8'), c('herz', '7')]} />
        <p>
          Die Augen: Ass 11, Zehn 10, König 4, Dame 3, Bube 2, Neun, Acht und Sieben 0. Zusammen sind es <b>120 Augen</b>.
          {deck === 'deutsch' && ' Im deutschen Blatt heißen die Farben Eichel, Grün, Rot und Schellen, Dame und Bube heißen Ober und Unter.'}
        </p>
      </>
    ),
  },
  {
    title: 'Wer gegen wen?',
    body: () => (
      <>
        <p>In jedem Spiel spielt einer, der <b>Alleinspieler</b>, gegen die beiden anderen. Wer Alleinspieler wird, entscheidet das <b>Reizen</b>.</p>
        <p>Der Alleinspieler gewinnt mit <b>mindestens 61 Augen</b>. Bekommen die Gegner höchstens 30 Augen, sind sie <b>Schneider</b>; machen sie keinen Stich, sind sie <b>schwarz</b>. Beides erhöht den Spielwert.</p>
      </>
    ),
  },
  {
    title: 'Trumpf und Bedienen',
    body: (deck) => (
      <>
        <p>Beim <b>Farbspiel</b> sind die vier Buben die höchsten Trümpfe (Kreuz, Pik, Herz, Karo), danach kommt die gewählte Trumpffarbe von Ass bis Sieben. Das sind 11 Trümpfe.</p>
        <Cards deck={deck} cards={[c('kreuz', 'B'), c('pik', 'B'), c('herz', 'B'), c('karo', 'B'), c('herz', 'A'), c('herz', '10')]} />
        <p>Beim <b>Grand</b> sind nur die Buben Trumpf. Beim <b>Null</b> gibt es keinen Trumpf, die Reihenfolge ist Ass, König, Dame, Bube, Zehn, Neun, Acht, Sieben, und der Alleinspieler darf keinen einzigen Stich bekommen.</p>
        <p>Es herrscht <b>Bedienpflicht</b>: Wer die ausgespielte Farbe (oder Trumpf) hat, muss sie zugeben. Sonst darf man stechen oder abwerfen.</p>
      </>
    ),
  },
  {
    title: 'Reizen',
    body: () => (
      <>
        <p>
          Links vom Geber sitzt <b>Vorhand</b>, dann <b>Mittelhand</b>, dann <b>Hinterhand</b> (der Geber). Mittelhand sagt Vorhand Zahlen: 18, 20, 22, 23, 24, 27, 30 … Vorhand antwortet mit „Ja“ (halten) oder passt. Wer übrig bleibt, wird von Hinterhand weitergereizt.
        </p>
        <p>Man reizt höchstens so weit, wie das eigene Spiel wert ist. Der Gewinner des Reizens wird Alleinspieler. Passen alle, wird neu gegeben (oder, als Hausregel, Ramsch gespielt).</p>
        <p className="small">Im Spiel zeigt dir eine Schätzung, wie weit dein Blatt etwa reicht.</p>
      </>
    ),
  },
  {
    title: 'Skat und Drücken',
    body: () => (
      <>
        <p>Der Alleinspieler darf den <b>Skat aufnehmen</b> und danach zwei beliebige Karten <b>drücken</b> (verdeckt ablegen). Die Augen der gedrückten Karten zählen für ihn.</p>
        <p>Er kann den Skat auch liegen lassen und <b>Hand</b> spielen. Das erhöht den Spielwert, und nur beim Handspiel darf er Schneider oder Schwarz ansagen oder offen (ouvert) spielen.</p>
      </>
    ),
  },
  {
    title: 'Spielwert',
    body: (deck) => (
      <>
        <p>
          Spielwert = <b>Grundwert × Stufen</b>. Grundwerte: Karo 9, Herz 10, Pik 11, Kreuz 12, Grand 24.
        </p>
        <p>Stufen: die Spitzen (wie viele Buben und Trümpfe von oben man lückenlos hat oder nicht hat: „mit 2“, „ohne 3“), plus 1 für das Spiel, plus je 1 für Hand, Schneider, Schneider angesagt, Schwarz, Schwarz angesagt und ouvert.</p>
        <Cards deck={deck} cards={[c('kreuz', 'B'), c('pik', 'B')]} />
        <p>Beispiel: Kreuz- und Pik-Bube, Herz gespielt: mit 2, Spiel 3, also 3 × 10 = 30. Nullspiele haben feste Werte: Null 23, Null Hand 35, Null ouvert 46, Null ouvert Hand 59.</p>
        <p>Ist der Spielwert am Ende kleiner als der gereizte Wert, ist der Alleinspieler <b>überreizt</b> und verliert.</p>
      </>
    ),
  },
  {
    title: 'Abrechnung',
    body: () => (
      <>
        <p>
          Gewinnt der Alleinspieler, bekommt er den Spielwert gutgeschrieben; verliert er, wird ihm der <b>doppelte</b> Spielwert abgezogen.
        </p>
        <p>
          Bei der Turnierwertung <b>Seeger-Fabian</b> kommen 50 Punkte für jedes gewonnene Spiel dazu und 50 für jedes verlorene weg. Verliert der Alleinspieler, bekommen die beiden Gegenspieler je 40 Punkte (am Vierertisch 30). Die Spielliste zeigt das alles.
        </p>
      </>
    ),
  },
  {
    title: 'Hausregeln',
    body: () => (
      <>
        <p>
          <b>Ramsch:</b> Passen alle, spielt jeder für sich, Buben sind Trumpf. Wer die meisten Augen hat, verliert sie. Beim <b>Schieberamsch</b> nimmt jeder reihum den Skat auf und schiebt zwei Karten weiter, jedes Schieben verdoppelt.
        </p>
        <p>
          <b>Kontra und Re:</b> Ein Gegenspieler kann Kontra sagen (verdoppelt), der Alleinspieler darauf Re. <b>Bockrunden:</b> Nach bestimmten Spielen zählt eine Runde lang alles doppelt.
        </p>
        <p className="small">Alles einstellbar unter „Neue Liste“. Standard ist die Internationale Skatordnung ohne Hausregeln.</p>
      </>
    ),
  },
  {
    title: 'Skat zu fünft',
    body: (deck) => (
      <>
        <p>
          Für fünf Leute kommen zwei Farben dazu: <b>Voll</b> (schwarzer Kreis, Grundwert 13, über Kreuz) und <b>Leer</b> (roter leerer Kreis, Grundwert 8, unter Karo). Das sind 48 Karten und <b>180 Augen</b>.
        </p>
        <Cards deck={deck} cards={[c('voll', 'B'), c('kreuz', 'B'), c('pik', 'B'), c('herz', 'B'), c('karo', 'B'), c('leer', 'B')]} />
        <p>
          Es gibt sechs Buben, der Voll-Bube ist der höchste. Spitzen zählen wie gewohnt, nur gibt es mehr davon. Gereizt wird ab <b>16</b> (Leer mit oder ohne 1). Setzt der Geber aus, gewinnt der Alleinspieler ab <b>91 Augen</b>. Spielen alle fünf, gewinnt er allein ab <b>61</b> und mit Partner ab <b>91</b>; das könnt ihr beim Anlegen des Tischs ändern. Schneider ist bei 45 Augen.
        </p>
        <p>
          <b>Geber setzt aus:</b> Vier spielen mit je 11 Karten, 4 liegen im Skat. <b>Alle spielen:</b> Alle fünf spielen mit je 9 Karten, 3 liegen im Skat. Gedrückt werden so viele Karten, wie im Skat lagen. Bei Seeger-Fabian bekommt jeder Gegenspieler für ein verlorenes Spiel 30 Punkte, wenn vier spielen, und 20, wenn fünf spielen.
        </p>
        <p>
          <b>Mit Partner</b> (einschaltbar, wenn alle spielen): Wer das Spiel macht, ruft nach dem Drücken ein Ass, das ihm fehlt. Wer es hat, ist heimlich sein Partner, bis das Ass fällt. Beide zählen ihre Augen zusammen, der Partner bekommt oder verliert halb so viele Punkte. Hand und Null spielt man immer allein.
        </p>
        <p className="small">Feste Regeln gibt es dafür nicht. Diese Fassung überträgt die Skatordnung auf sechs Farben, ähnlich dem Spiel SCHALK.</p>
      </>
    ),
  },
  {
    title: 'Bauernskat',
    body: () => (
      <>
        <p>
          Bauernskat spielt man zu zweit. Jeder bekommt acht <b>Stapel</b>: eine Karte verdeckt, eine offen darauf. Vorhand sieht beim Ansagen erst die ersten vier offenen Karten und sagt Farbe oder Grand an.
        </p>
        <p>Gespielt wird nur mit offenen Karten. Ist die obere Karte eines Stapels weg, wird die untere nach dem Stich aufgedeckt. Es gibt 16 Stiche, Trumpf und Bedienen sind wie beim Skat, gewonnen ist mit 61 Augen.</p>
      </>
    ),
  },
];

export function SkatTutorial({ deck, onClose, start = 0 }: { deck: SkatDeck; onClose: () => void; start?: number }) {
  const [i, setI] = useState(start);
  const page = PAGES[i]!;
  return (
    <Dialog title={`Skat lernen: ${page.title}`} wide onClose={onClose}>
      <div className="lesson-page">
        <h3 className="sub">
          {page.title} <span className="small">({i + 1} von {PAGES.length})</span>
        </h3>
        {page.body(deck)}
      </div>
      <div className="row end">
        <button onClick={onClose}>Schließen</button>
        <button disabled={i === 0} onClick={() => setI(i - 1)}>
          Zurück
        </button>
        {i < PAGES.length - 1 ? (
          <button className="primary" autoFocus onClick={() => setI(i + 1)}>
            Weiter
          </button>
        ) : (
          <button className="primary" onClick={onClose}>
            Los geht’s
          </button>
        )}
      </div>
    </Dialog>
  );
}

export const BAUERN_TUTORIAL_PAGE = PAGES.length - 1;
