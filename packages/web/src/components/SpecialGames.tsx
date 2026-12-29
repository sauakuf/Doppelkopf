import { useState } from 'react';
import { cardLabel, parseCardId } from '@doppelkopf/engine';
import { SPECIAL_TASKS } from '../special-quiz';
import { cardSrc } from '../table-info';
import { Cards, type Lesson } from './LessonCards';

/** Tutorial-Kapitel „Sonderspiele“: Vorbehalt, Hochzeit, Armut, Solo und Schweine nach den Standardregeln. */
export const LESSONS_SPECIAL_GAMES: Lesson[] = [
  {
    title: 'Gesund oder Vorbehalt?',
    aside: 'vorbehalt',
    body: (
      <>
        <p>
          Bevor die erste Karte fällt, wird reihum gefragt, angefangen links vom Geber. Wer normal spielen will, sagt <b>„Gesund“</b>. Wer etwas Besonderes hat, meldet einen{' '}
          <b>Vorbehalt</b>. Die anderen sehen zuerst nur, dass es einen gibt, aber nicht welchen.
        </p>
        <p>Haben mehrere einen Vorbehalt, gilt der wichtigste. Die Reihenfolge, oben sticht unten:</p>
        <ol>
          <li>
            <b>Solo:</b> Einer spielt allein gegen drei. Ein Pflichtsolo geht dabei vor.
          </li>
          <li>
            <b>Schmeißen:</b> Mit mindestens sieben Assen und Zehnen oder mindestens fünf Neunen darfst du neu geben lassen.
          </li>
          <li>
            <b>Armut:</b> Du hast fast keinen Trumpf und gibst ihn ab.
          </li>
          <li>
            <b>Hochzeit:</b> Du hast beide Kreuz Damen und suchst einen Partner.
          </li>
        </ol>
        <p>Melden zwei das Gleiche, darf der, der zuerst gefragt wurde. Du musst nichts melden: „Gesund“ ist immer erlaubt, außer du wirst zu deinem Pflichtsolo aufgerufen.</p>
        <p className="small">Auf den nächsten Seiten stehen die Standardregeln der App. An jedem Tisch lassen sie sich ändern, frag vor einem neuen Spiel also kurz nach.</p>
      </>
    ),
  },
  {
    title: 'Hochzeit: Partner gesucht',
    aside: 'hochzeit',
    body: (
      <>
        <Cards ids={['kreuz-D-1', 'kreuz-D-2']} labels={['Kreuz Dame', 'Kreuz Dame']} />
        <p>
          Mit beiden Kreuz Damen wärst du allein Re. Meldest du <b>Hochzeit</b>, bekommst du einen Partner: Mit dir spielt, wer als Erster einen passenden Stich gewinnt. Welcher Stich
          passt, wählst du, sobald alle gemeldet haben und deine Hochzeit gespielt wird:
        </p>
        <ul>
          <li>
            <b>Irgendein Stich:</b> der erste, den nicht du selbst gewinnst.
          </li>
          <li>
            <b>Fehlstich:</b> Es zählt nur ein Stich, in dem eine Fehlfarbe ausgespielt wurde. Den holt oft jemand mit einem Ass.
          </li>
          <li>
            <b>Trumpfstich:</b> Es zählt nur ein Stich, in dem Trumpf ausgespielt wurde. So findest du eher jemanden mit hohen Trümpfen.
          </li>
        </ul>
        <p>Ein Beispiel, erster Stich mit „irgendein Stich“:</p>
        <Cards ids={['pik-A-1', 'pik-K-1', 'pik-9-1', 'pik-10-1']} labels={['Anna', 'Ben', 'Cleo', 'Du']} win={0} />
        <p>Annas Pik Ass gewinnt. Ab jetzt seid ihr beide Re, Ben und Cleo sind Kontra. Deine Pik 10 zählt gleich für euch mit.</p>
        <p>
          <b>Achtung:</b> Die Suche dauert höchstens drei Stiche. Findet sich bis dahin niemand, zum Beispiel weil du alle drei selbst gewinnst, spielst du allein, und das Spiel wird wie ein Solo
          abgerechnet. Re und Kontra kann man erst ansagen, wenn die Partner feststehen.
        </p>
        <p>
          <b>Stille Hochzeit:</b> Mit einem sehr starken Blatt darfst du auch „Gesund“ sagen. Dann spielst du heimlich allein gegen drei, und es zählt wie ein Solo. Die anderen merken es
          erst, wenn deine zweite Kreuz Dame fällt.
        </p>
      </>
    ),
  },
  {
    title: 'Armut: Trümpfe abgeben',
    aside: 'armut',
    body: (
      <>
        <p>
          Mit <b>höchstens drei Trümpfen</b> darfst du Armut melden. Auch mit <b>genau vier</b> geht es, wenn mindestens einer davon ein kleiner ist, also Karo Ass, 10, König oder 9. Hast du
          beide Karo Asse, zählen die dabei nicht als kleine, denn sie sind Schweine.
        </p>
        <p>So läuft es ab:</p>
        <ol>
          <li>
            Du gibst <b>alle Trümpfe</b> verdeckt ab.
          </li>
          <li>Reihum wird gefragt, wer sie mitnimmt. Man erfährt dabei nur, wie viele Karten es sind.</li>
          <li>
            Wer mitnimmt, ist <b>dein Partner</b>. Ihr beide seid Re, die anderen Kontra, egal wer die Kreuz Damen hat.
          </li>
          <li>Dein Partner gibt dir genauso viele Karten zurück. Welche, sucht er sich aus. Bei vier Karten muss mindestens ein Trumpf dabei sein.</li>
        </ol>
        <p>Ein Beispiel. Das gibst du ab:</p>
        <Cards ids={['herz-B-1', 'karo-10-1', 'karo-9-1']} />
        <p>Und das kommt zurück:</p>
        <Cards ids={['kreuz-9-1', 'pik-9-1', 'herz-K-1']} />
        <p>
          Dein Partner hat gleich zwei Vorteile: mehr Trümpfe und weniger Fehlfarben. Hat er eine Farbe gar nicht mehr, darf er sie sofort stechen. Deine Aufgabe ist dann, ihm Punkte in seine
          Stiche zu legen.
        </p>
        <p>
          Nimmt niemand mit, gibt derselbe Geber noch einmal. <b>Mitnehmen</b> lohnt sich nur mit vielen und hohen Trümpfen, denn von deinem Partner kommt kaum Hilfe. Gezählt wird wie im
          normalen Spiel. Am Tisch sehen alle, ob Trumpf zurückgegeben wurde.
        </p>
      </>
    ),
  },
  {
    title: 'Solo: allein gegen drei',
    aside: 'solo',
    body: (
      <>
        <p>
          Im Solo bist du allein <b>Re</b> und brauchst wie immer 121 Punkte. Dafür bestimmst du, was Trumpf ist. Welche Soli es gibt, steht auf der nächsten Seite.
        </p>
        <p>
          <b>Es zählt dreifach:</b> Du rechnest mit jedem der drei Gegner einzeln ab. Ist das Spiel einen Punkt wert, bekommst du drei, und jeder Gegner verliert einen. Verlierst du, ist es umgekehrt.
          Fuchs und Karlchen geben im Solo keine Sonderpunkte, ein Doppelkopf schon.
        </p>
        <ul>
          <li>
            <b>Pflichtsolo:</b> Jeder muss in einem Spiel einmal Solo spielen, sonst gibt es am Ende Strafpunkte. Bei diesem Solo spielst du selbst die erste Karte aus. Das ist ein großer
            Vorteil. Danach gibt derselbe Geber noch einmal.
          </li>
          <li>
            <b>Lustsolo:</b> Jedes weitere Solo ist freiwillig. Hier spielt wie sonst der Spieler links vom Geber aus.
          </li>
        </ul>
        <p>
          <b>Wann lohnt es sich?</b> Wenn du viele der höchsten Trümpfe hast und daneben Asse oder ganz fehlende Farben. Erst ziehst du den anderen die Trümpfe aus der Hand, dann holen deine
          Asse ihre Stiche. Heb dir das Pflichtsolo nicht bis zuletzt auf: Sonst musst du es mit einem schlechten Blatt spielen.
        </p>
        <p>
          <b>Als Gegner</b> spielt ihr zu dritt zusammen. Gebt viele Punkte in jeden Stich, den einer von euch sicher gewinnt.
        </p>
      </>
    ),
  },
  {
    title: 'Welche Soli gibt es?',
    body: (
      <>
        <p>
          <b>Farbsolo:</b> Dullen, Damen und Buben bleiben Trumpf. Statt Karo kommt deine Farbe dazu, hier im Kreuz-Solo. Karo ist dann eine Fehlfarbe. Du kannst auch Karo wählen.
        </p>
        <Cards ids={['herz-10-1', 'kreuz-D-1', 'karo-B-1', 'kreuz-A-1', 'kreuz-10-1', 'kreuz-K-1', 'kreuz-9-1']} labels={['Dulle', 'alle Damen', 'alle Buben', 'Ass', '10', 'König', '9']} />
        <p>
          <b>Damensolo:</b> Nur die acht Damen sind Trumpf, in der Reihenfolge Kreuz, Pik, Herz, Karo.
        </p>
        <Cards ids={['kreuz-D-1', 'pik-D-1', 'herz-D-1', 'karo-D-1']} />
        <p>
          <b>Bubensolo:</b> Nur die acht Buben sind Trumpf, in derselben Reihenfolge.
        </p>
        <Cards ids={['kreuz-B-1', 'pik-B-1', 'herz-B-1', 'karo-B-1']} />
        <p>
          <b>Fleischloser:</b> Es gibt gar keinen Trumpf. Die höchste Karte der ausgespielten Farbe gewinnt, Asse sind also Gold wert.
        </p>
        <Cards ids={['kreuz-A-1', 'pik-A-1', 'herz-A-1', 'karo-A-1']} />
        <p>
          <b>Vorsicht:</b> Im Damensolo, im Bubensolo und beim Fleischlosen ist die Herz 10 keine Dulle mehr, sondern eine normale Herz-Karte unter dem Herz Ass. Auch Karo ist dann eine
          gewöhnliche Farbe. Was kein Trumpf ist, ordnet sich so: Ass, 10, König, Dame, Bube, 9.
        </p>
        <p>
          Außerdem gibt es das <b>reine Farbsolo</b>, bei dem nur die zwölf Karten einer Farbe Trumpf sind, und das <b>normale Solo</b> mit denselben Trümpfen wie im Normalspiel.
        </p>
      </>
    ),
  },
  {
    title: 'Schweine: der Fuchs wird zum Chef',
    aside: 'schweine',
    body: (
      <>
        <Cards ids={['karo-A-1', 'karo-A-2', 'herz-10-1']} labels={['Schwein', 'Schwein', 'Dulle']} />
        <p>
          Bekommt ein Spieler <b>beide Karo Asse</b>, sind das keine Füchse mehr, sondern <b>Schweine</b>: die höchsten Trümpfe, sogar über der Dulle.
        </p>
        <ul>
          <li>
            Du musst nichts melden. Sobald du das erste Schwein legst, steht <b>„Schweine!“</b> am Tisch.
          </li>
          <li>Es müssen beide schon beim Geben bei dir gewesen sein. Kommt das zweite Karo Ass erst durch eine Armut dazu, bleiben es zwei Füchse.</li>
          <li>Schweine gibt es im normalen Spiel, bei Hochzeit und Armut. Im Solo gibt es sie nur mit normalen Trümpfen, nicht im Karo-Solo.</li>
        </ul>
        <p>
          <b>Tipp:</b> Ein Schwein holt fast jeden Stich sicher. Nimm es für einen Stich mit vielen Punkten. Und wenn du nur ein Karo Ass hast und die Dulle legst: Denk daran, dass jemand
          Schweine haben könnte, solange du nicht weißt, wo das andere ist.
        </p>
      </>
    ),
  },
  {
    title: 'Superschwein und noch höher',
    body: (
      <>
        <p>Über den Schweinen gibt es noch drei Stufen. Jede besteht aus zwei gleichen Karo-Karten in einer Hand:</p>
        <Cards ids={['karo-9-1', 'karo-K-1', 'karo-10-1', 'karo-A-1']} labels={['Wildsau', 'Hyper­schwein', 'Super­schwein', 'Schwein']} />
        <p>
          Der Haken: Eine höhere Stufe gilt nur, wenn ihr Besitzer das <b>erste</b> Schwein der Stufe darunter <b>im selben Stich</b> absticht. Ein Beispiel:
        </p>
        <Cards ids={['karo-A-1', 'karo-10-1', 'karo-9-2', 'karo-D-1']} labels={['Anna', 'Ben', 'Cleo', 'Du']} win={1} />
        <p>
          Anna legt ihr erstes Schwein. Ben hat beide Karo Zehnen und legt gleich eine darauf: <b>Superschwein!</b> Er gewinnt den Stich, und auch seine zweite Karo 10 ist jetzt höher als
          Annas zweites Schwein.
        </p>
        <p>
          Hätte Ben eine Karo 10 schon vorher gespielt oder erst auf Annas zweites Schwein gewartet, wären beide Zehnen gewöhnliche kleine Trümpfe geblieben. Genauso sticht das Hyperschwein das erste
          Superschwein und die Wildsau das erste Hyperschwein.
        </p>
        <p>Jetzt bist du dran: Zum Schluss kommen ein paar Aufgaben, in denen du selbst entscheidest.</p>
      </>
    ),
  },
];

/** Aufgaben „Was meldest du?“: Blatt ansehen, Antwort wählen, Erklärung lesen. */
export function SpecialQuiz({ onDone, doneLabel }: { onDone: () => void; doneLabel: string }) {
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const t = SPECIAL_TASKS[i]!;
  const last = i === SPECIAL_TASKS.length - 1;
  const choose = (k: number) => {
    setPick(k);
    if (k === t.best) setScore((x) => x + 1);
  };
  const go = (to: number) => {
    setPick(null);
    setI(to);
  };
  const mark = (k: number) => (pick === null ? '' : k === t.best ? 'best' : k === pick ? 'wrong' : 'dim');
  return (
    <>
      <h3 className="sub">
        Aufgabe {i + 1}/{SPECIAL_TASKS.length}: {t.title}
      </h3>
      <p>{t.situation}</p>
      {t.shown && <Cards ids={t.shown.map(([, id]) => id)} labels={t.shown.map(([who]) => who)} />}
      <p className="small">Deine Karten:</p>
      <div className="lesson-cards quiz-hand">
        {t.hand.map((id) => (
          <img key={id} src={cardSrc(parseCardId(id))} alt={cardLabel(parseCardId(id))} />
        ))}
      </div>
      <div className="quiz-options">
        {t.options.map((o, k) => (
          <button key={o} className={mark(k)} aria-pressed={pick === null ? undefined : k === pick} disabled={pick !== null} onClick={() => choose(k)}>
            {o}
          </button>
        ))}
      </div>
      {pick !== null && (
        <div className={`puzzle-verdict ${pick === t.best ? 'best' : 'wrong'}`} role="status">
          <b>{pick === t.best ? 'Richtig!' : `Nicht ganz. Besser: ${t.options[t.best]}.`}</b> {t.explain}
        </div>
      )}
      <div className="row end">
        {pick === null && <button onClick={onDone}>Überspringen</button>}
        {pick !== null && !last && (
          <button className="primary" autoFocus onClick={() => go(i + 1)}>
            Nächste Aufgabe
          </button>
        )}
        {pick !== null && last && (
          <>
            <span className="small">
              {score} von {SPECIAL_TASKS.length} richtig
            </span>
            <button
              onClick={() => {
                go(0);
                setScore(0);
              }}
            >
              Noch einmal
            </button>
            <button className="primary" autoFocus onClick={onDone}>
              {doneLabel}
            </button>
          </>
        )}
      </div>
    </>
  );
}
