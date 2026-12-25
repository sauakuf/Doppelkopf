import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Card, cardLabel, parseCardId } from '@doppelkopf/engine';
import { PUZZLES, face } from '../puzzles';
import { type Prefs } from '../prefs';
import { actorOf, useTable } from '../useTable';
import { cardSrc, nameOf } from '../table-info';
import { type ProTip, hintFor, proTip, tutorialTable } from '../tutorial';
import { computeBotAction } from '../bot-client';
import { GameScreen } from './GameScreen';
import { Cards, type Lesson } from './LessonCards';
import { LESSONS_SPECIAL_GAMES, SpecialQuiz } from './SpecialGames';
import { SpeakerIcon } from './SpeakerIcon';
import { SettingsButton } from './Settings';
import { COMPANIONS, type Companion, type CompanionChoice, type SpeechPart, companionById, loadCompanion, saveCompanion, speak } from '../companions';
import { speechSupported as canSpeak, stopSpeaking } from '../speech';
import { Check } from './Field';

/** Zeichnung einer Begleitfigur. Die SVG-Inhalte sind feste Daten aus companions.ts. */
export function Avatar({ c, className }: { c: Companion; className?: string }) {
  return <svg className={`avatar ${className ?? ''}`} viewBox="0 0 220 220" role="img" aria-label={c.name} dangerouslySetInnerHTML={{ __html: c.svg }} />;
}

/** Vorlesen-Knopf; liest den Text mit der Stimme der Figur. */
function ReadButton({ text, c, voice }: { text: () => SpeechPart[]; c: Companion | null; voice: string }) {
  if (!canSpeak()) return null;
  return (
    <button type="button" className="read" onClick={() => speak(text(), c, voice)} title="Vorlesen">
      <SpeakerIcon className="read-icon" /> Vorlesen
    </button>
  );
}

/** Auswahl der Begleitfigur beim Start des Tutorials. */
function CompanionPicker({ choice, onPick }: { choice: CompanionChoice | null; onPick: (c: CompanionChoice) => void }) {
  const autoRead = choice?.autoRead ?? false;
  const [auto, setAuto] = useState(autoRead);
  // Die Dialekt-Figuren stehen auf einer eigenen Seite der Auswahl, damit es übersichtlich bleibt.
  const [dialects, setDialects] = useState(() => !!companionById(choice?.id ?? null)?.dialect);
  const shown = COMPANIONS.filter((c) => !!c.dialect === dialects);
  return (
    <>
      <h2>{dialects ? 'Wer soll dich begleiten? Mit Mundart' : 'Wer soll dich begleiten?'}</h2>
      <p>
        {dialects
          ? 'Diese Figuren sprechen Dialekt. Die Regeln stehen weiter auf Hochdeutsch da, dazu gibt es auf jeder Seite einen Spruch in Mundart.'
          : 'Such dir eine Figur aus. Sie erklärt dir die Lektionen und gibt dir in den Übungsspielen Tipps.'}{' '}
        Du kannst sie jederzeit wechseln, indem du hierher zurückgehst.
      </p>
      <div className="companions">
        {shown.map((c) => (
          <button key={c.id} className={`companion ${choice?.id === c.id ? 'chosen' : ''}`} onClick={() => onPick({ id: c.id, autoRead: auto })}>
            <Avatar c={c} />
            <b>{c.name}</b>
            {c.dialect && <span className="dialect">{c.dialect}</span>}
            <span className="small">{c.tagline}</span>
          </button>
        ))}
      </div>
      <div className="row end companion-foot">
        {canSpeak() && (
          <Check checked={auto} onChange={setAuto}>
            Texte automatisch vorlesen
          </Check>
        )}
        <button onClick={() => setDialects((d) => !d)}>{dialects ? 'Hochdeutsche Figuren' : 'Figuren mit Dialekt'}</button>
        <button onClick={() => onPick({ id: null, autoRead: false })}>Ohne Begleiter</button>
      </div>
    </>
  );
}

/** Vorlesetext einer Seite: Sprüche der Figur getrennt vom Hochdeutschen, ohne Knöpfe und bloße Kartennummern. */
export function pageParts(page: HTMLElement | null): SpeechPart[] {
  return [...(page?.children ?? [])]
    .filter((el) => !el.classList.contains('row'))
    .map((el) => ({
      text: ((el as HTMLElement).innerText ?? el.textContent ?? '')
        .split('\n')
        .filter((l) => !/^\s*\d+\.\s*$/.test(l))
        .join('\n'),
      dialect: el.classList.contains('hello'),
    }));
}

export { TutorialOffer, tutorialOffered } from './TutorialOffer';

const TRUMPS = ['herz-10-1', 'kreuz-D-1', 'pik-D-1', 'herz-D-1', 'karo-D-1', 'kreuz-B-1', 'pik-B-1', 'herz-B-1', 'karo-B-1', 'karo-A-1', 'karo-10-1', 'karo-K-1', 'karo-9-1'];

const LESSONS_BASICS: Lesson[] = [
  {
    title: 'Willkommen beim Doppelkopf',
    body: (
      <>
        <p>Doppelkopf spielen vier Personen, meist zwei gegen zwei. Wer zusammenspielt, ist am Anfang geheim. Das macht den Reiz aus.</p>
        <p>Du lernst zuerst die Karten kennen, spielst dann ein Übungsspiel mit offenen Karten und Tipps, lernst die Sonderpunkte und spielst ein zweites Übungsspiel. Zum Schluss kommen die Sonderspiele: Hochzeit, Armut, Solo und Schweine.</p>
      </>
    ),
  },
  {
    title: 'Das Blatt',
    aside: 'blatt',
    body: (
      <>
        <p>
          Es gibt 48 Karten in vier Farben: <b>Kreuz, Pik, Herz und Karo</b>. Jede Farbe hat sechs Werte: Ass, 10, König, Dame, Bube und Neun. Jede Karte gibt es
          <b> zweimal</b>, daher der Name „Doppel“kopf.
        </p>
        <Cards ids={['kreuz-A-1', 'pik-10-1', 'herz-K-1', 'karo-D-1', 'kreuz-B-1', 'herz-9-1']} labels={['Ass', '10', 'König', 'Dame', 'Bube', 'Neun']} />
        <p>Jeder bekommt 12 Karten. Gespielt werden 12 Stiche.</p>
      </>
    ),
  },
  {
    title: 'Punkte: was die Karten wert sind',
    aside: 'punkte',
    body: (
      <>
        <Cards ids={['pik-A-1', 'pik-10-1', 'pik-K-1', 'pik-D-1', 'pik-B-1', 'pik-9-1']} labels={['11 Punkte', '10 Punkte', '4 Punkte', '3 Punkte', '2 Punkte', '0 Punkte']} />
        <p>
          Alle Karten zusammen haben <b>240 Punkte</b>. Die Partei Re braucht <b>mindestens 121 Punkte</b> in den gewonnenen Stichen. Die Gegenseite
          (Kontra) gewinnt schon mit 120. Trotzdem ist Re im Vorteil, denn Re hat die beiden Kreuz Damen, die zweithöchsten Karten im Spiel.
          Wer eine Kreuz Dame hat, gehört zu Re, die anderen zu Kontra.
        </p>
        <p>Merke: Asse und Zehnen sind die wertvollen Karten. Sie heißen auch „Volle“.</p>
      </>
    ),
  },
  {
    title: 'Trümpfe: die stärksten Karten',
    aside: 'truempfe',
    body: (
      <>
        <p>Diese 13 Karten (jeweils doppelt, also 26) sind <b>Trumpf</b>. Ein Trumpf schlägt jede andere Karte. Untereinander gilt diese Reihenfolge, links ist am höchsten:</p>
        <Cards ids={TRUMPS} labels={TRUMPS.map((_, i) => `${i + 1}.`)} />
        <p>
          Ganz oben steht die <b>Herz 10</b>, die „Dulle“. Dann kommen die Damen in der Reihenfolge Kreuz, Pik, Herz, Karo und danach die Buben in derselben Reihenfolge. Am Ende folgen die
          übrigen Karo-Karten: Ass, 10, König, Neun.
        </p>
        <p>Liegen zwei gleiche Karten in einem Stich, ist die zuerst gelegte höher.</p>
        <p>
          <b>Ausnahme Dulle:</b> Hier sticht die zweite Dulle die erste. Warum? Sonst wäre die Dulle ein sicherer Stich: Wer sie legt, hätte gewonnen, und mehr gäbe es
          nicht zu überlegen. So muss jeder abwägen, ob die zweite Dulle noch kommt. Wer zuerst legt, riskiert etwas, wer abwartet, kann gezielt zurückschlagen.
        </p>
      </>
    ),
  },
  {
    title: 'Fehlfarben',
    aside: 'fehl',
    body: (
      <>
        <p>Alle anderen Karten heißen <b>Fehlfarben</b>. Innerhalb einer Farbe gilt: Ass vor 10 vor König vor Neun.</p>
        <Cards ids={['kreuz-A-1', 'kreuz-10-1', 'kreuz-K-1', 'kreuz-9-1']} labels={['Kreuz Ass', 'Kreuz 10', 'Kreuz König', 'Kreuz 9']} />
        <Cards ids={['pik-A-1', 'pik-10-1', 'pik-K-1', 'pik-9-1']} labels={['Pik Ass', 'Pik 10', 'Pik König', 'Pik 9']} />
        <Cards ids={['herz-A-1', 'herz-K-1', 'herz-9-1']} labels={['Herz Ass', 'Herz König', 'Herz 9']} />
        <p>
          Herz hat als Fehlfarbe keine 10, weil die Herz 10 ein Trumpf ist. Es gibt also nur 6 Herz-Karten, aber je 8 in Kreuz und Pik. Deshalb hat beim ersten Herz-Stich
          deutlich häufiger schon jemand kein Herz mehr und kann mit Trumpf stechen als bei Kreuz oder Pik. Ein Kreuz Ass oder Pik Ass ist beim ersten Mal also die
          sicherere Wahl.
        </p>
      </>
    ),
  },
  {
    title: 'Ein Stich',
    aside: 'stich',
    body: (
      <>
        <p>Wer aufspielt, legt die erste Karte. Dann folgen die anderen im Uhrzeigersinn. In der App ist das von dir aus nach links.</p>
        <ul>
          <li>
            <b>Bedienen:</b> Du musst dieselbe Farbe legen, wenn du sie hast. Achtung: <b>Trumpf ist eine eigene Farbe</b>. Wird Karo 9 gespielt, ist das Trumpf, und du musst Trumpf
            legen.
          </li>
          <li>
            <b>Nicht bedienen können:</b> Dann darfst du jede Karte legen. Mit einem Trumpf <b>stichst</b> du, mit einer anderen Karte <b>wirfst du ab</b>.
          </li>
          <li>Die höchste Karte gewinnt den Stich. Der Gewinner bekommt alle vier Karten und spielt im nächsten Stich auf.</li>
        </ul>
      </>
    ),
  },
  {
    title: 'Wer spielt mit wem?',
    aside: 'partner',
    body: (
      <>
        <Cards ids={['kreuz-D-1', 'kreuz-D-2']} labels={['Kreuz Dame', 'Kreuz Dame']} />
        <p>
          Zur Erinnerung: Wer eine <b>Kreuz Dame</b> hat, gehört zur Partei <b>Re</b>. Die beiden anderen spielen <b>Kontra</b>. Wer dein Partner ist, weißt du erst, wenn er seine Kreuz Dame
          spielt oder sich mit einer Ansage zu erkennen gibt. Was Ansagen sind, erklären wir später.
        </p>
        <p>
          Jetzt geht es los mit dem <b>Übungsspiel 1</b>. Alle Karten liegen offen, und unter dem Stich bekommst du Tipps. Die Karte schlägt dir der stärkste
          Computer vor, der „Meister“. Sie leuchtet, du musst ihr aber nicht folgen.
        </p>
      </>
    ),
  },
];

const LESSONS_SPECIALS: Lesson[] = [
  {
    title: 'Abrechnung und Ansagen',
    aside: 'abrechnung',
    body: (
      <>
        <p>
          Nach jedem Spiel gibt es <b>Spielpunkte</b> für den Punktestand: die Gewinner bekommen sie gutgeschrieben, die Verlierer genauso viele abgezogen. Einen Spielpunkt
          gibt es fürs Gewinnen, je einen weiteren, wenn die Gegner unter 90, 60 oder 30 Punkten bleiben.
        </p>
        <p>
          Wer sich sicher ist, kann <b>„Re“</b> oder <b>„Kontra“</b> ansagen. Das geht, solange man noch mindestens 11 Karten hat. Es bringt einen zusätzlichen Spielpunkt, zeigt aber
          allen, zu welcher Partei du gehörst. Später kannst du noch <b>„keine 90“</b>, „keine 60“ und so weiter absagen. Das bringt mehr Spielpunkte, ist aber riskant.
          Sagt im Übungsspiel jemand an, erklärt dir der Tipp, was das bedeutet.
        </p>
      </>
    ),
  },
  {
    title: 'Sonderpunkte',
    aside: 'sonder',
    body: (
      <>
        <Cards ids={['karo-A-1', 'kreuz-B-1']} labels={['Fuchs', 'Karlchen']} />
        <ul>
          <li>
            <b>Fuchs gefangen:</b> Das Karo Ass heißt Fuchs. Gewinnt die Gegenpartei den Stich, in dem dein Fuchs liegt, bekommt sie einen Sonderpunkt.
          </li>
          <li>
            <b>Fuchs am Schwanz</b> (Hausregel): Wird der Fuchs erst im <b>letzten</b> Stich gefangen, gibt es dafür sogar zwei Punkte.
          </li>
          <li>
            <b>Karlchen:</b> Gewinnt ein Kreuz Bube den <b>letzten</b> Stich, gibt es einen Punkt. Wird er im letzten Stich von den Gegnern gefangen, bekommen die den Punkt.
          </li>
          <li>
            <b>Doppelkopf:</b> Ein Stich mit mindestens 40 Punkten bringt einen Sonderpunkt.
          </li>
          <li>
            <b>Gegen die Kreuz Damen:</b> Gewinnt Kontra, bekommt Kontra einen Punkt dazu.
          </li>
        </ul>
        <p>Noch eine Feinheit zur Dulle: Im <b>letzten Stich</b> gewinnt doch die erste Dulle.</p>
        <p>Auf der nächsten Seite siehst du einen typischen Anfängerfehler.</p>
      </>
    ),
  },
];

/** Lehrbeispiel: Fuchs und Karlchen bis zum Schluss behalten. */
const EXAMPLE: { title: string; trick: [string, string][]; text: string }[] = [
  {
    title: 'Die Lage vor Stich 11',
    trick: [
      ['Du (Re)', 'herz-10-1'],
      ['Du (Re)', 'pik-D-1'],
      ['Gieriger Geier (Kontra)', 'karo-A-1'],
      ['Gieriger Geier (Kontra)', 'kreuz-B-1'],
    ],
    text: 'Der gierige Geier spielt Kontra und hat sich Fuchs und Karlchen bis zum Schluss aufgehoben. Du hast noch die Dulle und eine Pik Dame, also zwei hohe Trümpfe.',
  },
  {
    title: 'Stich 11',
    trick: [
      ['Du', 'herz-10-1'],
      ['Gieriger Geier', 'karo-A-1'],
      ['Flinker Flamingo', 'kreuz-D-2'],
      ['Müder Mops', 'herz-B-1'],
    ],
    text: 'Du spielst die Dulle auf. Der Geier muss Trumpf bedienen und hat nur noch Fuchs und Karlchen. Er gibt den Fuchs. Die Dulle gewinnt: Fuchs gefangen, +1 für Re.',
  },
  {
    title: 'Stich 12',
    trick: [
      ['Du', 'pik-D-1'],
      ['Gieriger Geier', 'kreuz-B-1'],
      ['Flinker Flamingo', 'karo-D-2'],
      ['Müder Mops', 'karo-10-1'],
    ],
    text: 'Jetzt bleibt dem Geier nur noch der Karlchen. Gegen deine Pik Dame hat er keine Chance: Karlchen gefangen, noch einmal +1 für Re.',
  },
  {
    title: 'Was er besser gemacht hätte',
    trick: [],
    text: 'Fuchs und Karlchen sind niedrige Trümpfe. Den letzten Stich holt man damit fast nie. Leg den Fuchs früh in einen Stich, den dein Partner sicher gewinnt, zum Beispiel wenn er eine Dulle gelegt hat. Den Karlchen wirfst du ab, solange er niemandem schadet. Im zweiten Übungsspiel hast du selbst Fuchs und Karlchen. Die Tipps erinnern dich gegen Ende daran.',
  },
];

function ExampleViewer({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const step = EXAMPLE[i]!;
  return (
    <>
      <h3 className="sub">
        Lehrbeispiel {i + 1}/{EXAMPLE.length}: {step.title}
      </h3>
      {step.trick.length > 0 && (
        <div className="lesson-cards">
          {step.trick.map(([who, id], k) => (
            <figure key={k} className={i > 0 && k === 0 ? 'win' : ''}>
              <img src={cardSrc(parseCardId(id))} alt={id} />
              <figcaption>{who}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <p>{step.text}</p>
      <div className="row end">
        <button disabled={i === 0} onClick={() => setI(i - 1)}>
          Zurück
        </button>
        {i < EXAMPLE.length - 1 ? (
          <button className="primary" onClick={() => setI(i + 1)}>
            Weiter
          </button>
        ) : (
          <button className="primary" onClick={onDone}>
            Zum Übungsspiel 2
          </button>
        )}
      </div>
    </>
  );
}

/** Übungsaufgaben: Lage ansehen, Karte antippen, Erklärung lesen. */
function PuzzleViewer({ onDone, doneLabel }: { onDone: () => void; doneLabel: string }) {
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const p = PUZZLES[i]!;
  const verdict = pick == null ? null : p.best.includes(face(pick)) ? 'best' : p.ok?.includes(face(pick)) ? 'ok' : 'wrong';
  const choose = (id: string) => {
    if (pick) return;
    setPick(id);
    if (p.best.includes(face(id))) setScore((x) => x + 1);
  };
  const go = () => {
    setPick(null);
    setI(i + 1);
  };
  return (
    <>
      <h3 className="sub">
        Aufgabe {i + 1}/{PUZZLES.length}: {p.title}
      </h3>
      <p>{p.situation}</p>
      {p.trick.length > 0 && (
        <div className="lesson-cards">
          {p.trick.map(([who, id], k) => (
            <figure key={k}>
              <img src={cardSrc(parseCardId(id))} alt={cardLabel(parseCardId(id))} />
              <figcaption>{who}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <p className="small">{pick ? 'Deine Wahl:' : 'Welche Karte legst du? Tipp sie an.'}</p>
      <div className="lesson-cards puzzle-hand">
        {p.hand.map((id) => {
          const f = face(id);
          const mark = pick == null ? '' : p.best.includes(f) ? 'best' : p.ok?.includes(f) ? 'ok' : id === pick ? 'wrong' : 'dim';
          return (
            <button key={id} className={`puzzle-card ${mark} ${id === pick ? 'picked' : ''}`} onClick={() => choose(id)} aria-label={cardLabel(parseCardId(id))} disabled={!!pick}>
              <img src={cardSrc(parseCardId(id))} alt="" />
            </button>
          );
        })}
      </div>
      {verdict && (
        <div className={`puzzle-verdict ${verdict}`} role="status">
          <b>{verdict === 'best' ? 'Richtig!' : verdict === 'ok' ? 'Vertretbar, aber es geht besser.' : 'Nicht ganz.'}</b>{' '}
          {p.best.length > 1 && <>Gleich gut sind hier {p.best.map((f) => cardLabel(parseCardId(`${f}-1`))).join(' und ')}. </>}
          {p.explain}
        </div>
      )}
      <div className="row end">
        {pick && i < PUZZLES.length - 1 && (
          <button className="primary" autoFocus onClick={go}>
            Nächste Aufgabe
          </button>
        )}
        {pick && i === PUZZLES.length - 1 && (
          <>
            <span className="small">
              {score} von {PUZZLES.length} richtig
            </span>
            <button
              onClick={() => {
                setI(0);
                setPick(null);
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
        {!pick && <button onClick={onDone}>Überspringen</button>}
      </div>
    </>
  );
}

type Step = { kind: 'pick' } | { kind: 'lesson'; lesson: Lesson } | { kind: 'game'; stage: 1 | 2 } | { kind: 'example' } | { kind: 'quiz' } | { kind: 'puzzles' } | { kind: 'done' };

/** Kapitel „Sonderspiele“, auch einzeln über „Lernen und üben“ aufrufbar. */
const SPECIAL_STEPS: Step[] = [...LESSONS_SPECIAL_GAMES.map((lesson) => ({ kind: 'lesson', lesson }) as Step), { kind: 'quiz' }];

const STEPS: Step[] = [
  { kind: 'pick' },
  ...LESSONS_BASICS.map((lesson) => ({ kind: 'lesson', lesson }) as Step),
  { kind: 'game', stage: 1 },
  ...LESSONS_SPECIALS.map((lesson) => ({ kind: 'lesson', lesson }) as Step),
  { kind: 'example' },
  { kind: 'game', stage: 2 },
  ...SPECIAL_STEPS,
  { kind: 'puzzles' },
  { kind: 'done' },
];

/** Ein Übungsspiel: fester Tisch, wird nicht gespeichert, mit Tipps. */
function TutorialGame({ stage, prefs, paused, tools, onDone, companion, autoRead }: { stage: 1 | 2; prefs: Prefs; paused: boolean; tools: ReactNode; onDone: () => void; companion: Companion | null; autoRead: boolean }) {
  const [open, setOpen] = useState(stage === 1);
  const [showTips, setShowTips] = useState(true);
  // Nach jedem Stich warten die Computer, bis du die Erklärung gelesen hast.
  const [readTricks, setReadTricks] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const ctl = useTable(() => tutorialTable(stage), { blockMs: stage === 2 ? prefs.blockSeconds * 1000 : 0, paused: paused || waiting, persist: false, autoLastCard: false });
  const { table, act } = ctl;
  const g = table.game;
  const mustRead = showTips && g.phase === 'playing' && g.tricks.length > readTricks && (g.currentTrick?.plays.length ?? 0) === 0 && g.turn !== table.human;
  useEffect(() => setWaiting(mustRead), [mustRead]);
  // Wartet der Tisch lange auf „Weiter“, macht der Knopf dezent auf sich aufmerksam: erst nach genug Lesezeit
  // (etwa drei Wörter je Sekunde, mindestens 10 Sekunden), damit niemand gedrängt wird.
  const [nudgeWeiter, setNudgeWeiter] = useState(false);
  // Im Tutorial sind alle „gesund“: Die Vorbehalte kommen später.
  useEffect(() => {
    if (g.phase === 'reservations' && actorOf(g) === table.human) act({ type: 'declare', seat: table.human, reservation: { type: 'gesund' } });
  }, [g, table.human, act]);
  // Vorschlag vom Computer „Meister“: im Hintergrund gerechnet, sobald du am Zug bist.
  const myTurn = showTips && g.phase === 'playing' && g.turn === table.human;
  const proKey = `${stage}:${g.actions.length}`;
  const [pro, setPro] = useState<{ key: string; tip: ProTip | null } | null>(null);
  useEffect(() => {
    if (!myTurn) return;
    let live = true;
    void proTip(g, table.human, (s, seat) => computeBotAction(s, seat, 'profi'))
      .catch(() => null)
      .then((tip) => live && setPro({ key: proKey, tip }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, proKey]);
  const hint = hintFor(g, table.human, (s) => nameOf(table, s), stage, pro?.key === proKey ? pro.tip : undefined);
  const start = g.tricks.length === 0 && (g.currentTrick?.plays.length ?? 0) === 0;
  const cheer = start ? companion?.asides?.[stage === 1 ? 'spiel1' : 'spiel2'] : undefined;
  const intro =
    (cheer ? `${cheer} ` : '') +
    (start
      ? stage === 1
        ? `Du hast eine Kreuz Dame, also bist du Re. ${nameOf(table, 2)} hat die andere Kreuz Dame: Ihr spielt zusammen. Bei offenen Karten siehst du das. `
        : 'Jetzt mit Sonderpunkten. Die Karten der anderen sind verdeckt, du kannst sie aber aufdecken. Ansagen sind erlaubt. '
      : '');
  const tipText = showTips ? intro + hint.text : '';
  const tipParts = (): SpeechPart[] => [{ text: cheer ?? '', dialect: true }, { text: tipText.slice(cheer?.length ?? 0) }];
  useEffect(() => {
    setNudgeWeiter(false);
    if (!mustRead) return;
    const words = tipText.split(/\s+/).length;
    const t = setTimeout(() => setNudgeWeiter(true), Math.max(10, words / 3 + 4) * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mustRead, g.tricks.length]);
  const thinking = myTurn && pro?.key !== proKey;
  useEffect(() => {
    if (autoRead && tipText && !thinking) speak(tipParts(), companion, prefs.speechVoice);
    // tipParts gehört zu tipText.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRead, tipText, thinking, companion, prefs.speechVoice]);
  return (
    <GameScreen
      ctl={ctl}
      prefs={prefs}
      paused={paused}
      onNewRound={onDone}
      tools={
        <>
          <Check className="small-check" checked={open} onChange={setOpen}>
            Karten offen
          </Check>
          <Check className="small-check" checked={showTips} onChange={setShowTips}>
            Tipps
          </Check>
        </>
      }
      menu={tools}
      tutorial={{
        title: `Tutorial: Übungsspiel ${stage}`,
        openCards: open,
        allowAnnounce: stage === 2,
        hint:
          showTips && (intro || hint.text) ? (
            <>
              <div className={companion ? 'says' : ''}>
                {companion && <Avatar c={companion} className="mini" />}
                <p>{intro + hint.text}</p>
              </div>
              <div className="row end">
                <ReadButton text={tipParts} c={companion} voice={prefs.speechVoice} />
                {mustRead && (
                  <button className={`primary${nudgeWeiter ? ' nudge-weiter' : ''}`} autoFocus onClick={() => setReadTricks(g.tricks.length)}>
                    Weiter
                  </button>
                )}
              </div>
            </>
          ) : null,
        suggest: showTips ? hint.suggest : null,
        endLabel: stage === 1 ? 'Weiter zu den Sonderregeln' : 'Weiter zu den Sonderspielen',
        onGameEnd: onDone,
      }}
    />
  );
}

const PUZZLE_STEP = STEPS.findIndex((s) => s.kind === 'puzzles');

/** Das Tutorial: Lektionen, zwei Übungsspiele, ein Lehrbeispiel und die Sonderspiele. `start` öffnet nur einen Teil davon. */
export function Tutorial({ prefs, paused, tools, onExit, start }: { prefs: Prefs; paused: boolean; tools: ReactNode; onExit: () => void; start?: 'puzzles' | 'specials' }) {
  const [choice, setChoice] = useState<CompanionChoice | null>(loadCompanion);
  // Wer schon gewählt hat, startet direkt mit der ersten Lektion (oder gleich bei den Übungsaufgaben).
  const [index, setIndex] = useState(() => (start === 'puzzles' ? PUZZLE_STEP : start !== 'specials' && loadCompanion() ? 1 : 0));
  const steps = start === 'specials' ? SPECIAL_STEPS : STEPS;
  const step = steps[index]!;
  const companion = companionById(choice?.id ?? null);
  const autoRead = !!choice?.autoRead;
  const pageRef = useRef<HTMLDivElement>(null);
  const pageText = () => pageParts(pageRef.current);
  useEffect(() => {
    stopSpeaking();
    if (autoRead && (step.kind === 'lesson' || step.kind === 'done')) speak(pageText(), companion, prefs.speechVoice);
    return stopSpeaking;
  }, [index, autoRead, companion, step.kind, prefs.speechVoice]);
  // Neue Seite von oben zeigen: Auf dem Handy steht „Weiter“ oft weit unten.
  // Mit Klammern: Neuere Browser geben hier ein Promise zurück, das React als Aufräumfunktion aufrufen würde.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [index]);
  const next = () => setIndex((i) => Math.min(i + 1, steps.length - 1));
  const back = () => setIndex((i) => Math.max(i - 1, 0));
  const exit = <button onClick={onExit}>Tutorial beenden</button>;

  if (step.kind === 'game')
    return (
      <TutorialGame
        key={step.stage}
        stage={step.stage}
        prefs={prefs}
        paused={paused}
        onDone={next}
        companion={companion}
        autoRead={autoRead}
        tools={
          <>
            {tools}
            {exit}
          </>
        }
      />
    );

  return (
    <div className="app">
      <header className="bar">
        <h1>Doppelkopf</h1>
        <div className="info">
          <span>
            {start === 'specials' ? 'Sonderspiele' : 'Tutorial'}, Schritt {index + 1} von {steps.length}
          </span>
        </div>
        <div className="tools">
          {tools}
          {exit}
          <SettingsButton prefs={prefs} />
        </div>
      </header>
      <main className="lesson">
        <div className="progress" aria-hidden="true">
          <i style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
        </div>
        <article className={`lesson-page ${companion && step.kind !== 'pick' ? 'with-companion' : ''}`}>
          {companion && step.kind !== 'pick' && (
            <aside className="companion-side">
              <Avatar c={companion} />
              <span className="small">{companion.name}</span>
            </aside>
          )}
          <div className="lesson-main">
          {step.kind === 'pick' && (
            <CompanionPicker
              choice={choice}
              onPick={(c) => {
                saveCompanion(c);
                setChoice(c);
                const fig = companionById(c.id);
                if (fig && c.autoRead) speak([{ text: fig.hello, dialect: true }], fig, prefs.speechVoice);
                next();
              }}
            />
          )}
          {step.kind === 'lesson' && (
            <>
              <div ref={pageRef}>
                {step.lesson === LESSONS_BASICS[0] && companion && <p className="hello">„{companion.hello}“</p>}
                <h2>{step.lesson.title}</h2>
                {step.lesson.aside && companion?.asides?.[step.lesson.aside] && <p className="hello">„{companion.asides[step.lesson.aside]}“</p>}
                {step.lesson.body}
              </div>
              <div className="row end">
                <ReadButton text={pageText} c={companion} voice={prefs.speechVoice} />
                <button disabled={index === 0} onClick={back}>
                  Zurück
                </button>
                <button className="primary" autoFocus onClick={next}>
                  {steps[index + 1]?.kind === 'game' ? 'Übungsspiel starten' : 'Weiter'}
                </button>
              </div>
            </>
          )}
          {step.kind === 'example' && (
            <>
              <h2>Ein typischer Fehler</h2>
              <ExampleViewer onDone={next} />
            </>
          )}
          {step.kind === 'quiz' && (
            <>
              <h2>Aufgaben zu den Sonderspielen</h2>
              <SpecialQuiz onDone={start === 'specials' ? onExit : next} doneLabel={start === 'specials' ? 'Zurück zum Spiel' : 'Weiter'} />
            </>
          )}
          {step.kind === 'puzzles' && (
            <>
              <h2>Übungsaufgaben</h2>
              <PuzzleViewer onDone={start === 'puzzles' ? onExit : next} doneLabel={start === 'puzzles' ? 'Zurück zum Spiel' : 'Weiter'} />
            </>
          )}
          {step.kind === 'done' && (
            <div ref={pageRef}>
              <h2>Geschafft!</h2>
              {companion?.asides?.fertig && <p className="hello">„{companion.asides.fertig}“</p>}
              <p>Du kennst jetzt die Grundregeln, die Trümpfe, die wichtigsten Sonderpunkte und die Sonderspiele Hochzeit, Armut und Solo. Auch Schweine bringen dich nicht mehr aus der Ruhe.</p>
              <p>Zum Nachlesen: Im Zahnrad-Menü findest du unter „Lernen und üben“ die Sonderspiele und die Übungsaufgaben jederzeit einzeln.</p>
              <p>Viel Spaß!</p>
              <div className="row end">
                <ReadButton text={pageText} c={companion} voice={prefs.speechVoice} />
                <button onClick={() => setIndex(0)}>Noch einmal von vorn</button>
                <button onClick={() => setIndex(PUZZLE_STEP)}>Übungsaufgaben</button>
                <button className="primary" autoFocus onClick={onExit}>
                  Zum richtigen Spiel
                </button>
              </div>
            </div>
          )}
          </div>
        </article>
      </main>
    </div>
  );
}

export type { Card };
