/** Reiter „Einschätzung“ in der Statistik: erst schätzt man sich selbst ein, dann steht daneben, wie man wirklich spielt. */
import { useState } from 'react';
import { decimal, percent } from '../format';
import { type Estimate, GAMES_NEEDED, GAMES_USED, type Rated, STRENGTHS, type Strength, TOP_MEASURED, levelsBetween, rate, strengthState } from '../strength';
import { LEVEL_LABEL } from './Setup';

const NAME: Record<Strength, string> = { ...LEVEL_LABEL, darunter: 'Schlechter als Random' };
const TEXT: Record<Strength, string> = {
  darunter: 'Selbst blind gelegte Karten wären besser.',
  random: 'Ich lege irgendeine erlaubte Karte.',
  leicht: 'Ich kenne die Regeln und steche, wenn ich kann.',
  mittel: 'Ich zähle Trümpfe und merke mir, wer was nicht hat.',
  schwer: 'Ich plane voraus und weiß meist, wo die Karten sitzen.',
  profi: 'Ich lese aus jeder Karte, was die anderen haben.',
  gott: 'Ich spiele, als lägen alle Karten offen.',
};

const BEST_FIRST = [...STRENGTHS].reverse();

export function StrengthView() {
  const [state, setState] = useState(strengthState);
  const [asking, setAsking] = useState(false);
  if (state.kind === 'zu-wenig') return <TooFew games={state.games} />;
  if (state.kind === 'bereit' || asking)
    return (
      <Ask
        onRate={(guess) => {
          rate(guess);
          setAsking(false);
          setState(strengthState());
        }}
      />
    );
  return <Result rated={state.rated} now={state.now} wait={state.wait} onAgain={() => setAsking(true)} />;
}

function TooFew({ games }: { games: number }) {
  const left = GAMES_NEEDED - games;
  return (
    <section className="strength">
      <h3>Wie gut spielst du?</h3>
      <p>
        Nach {GAMES_NEEDED} Spielen kannst du dich selbst einschätzen und siehst dann, auf welcher Computerstufe du wirklich spielst, erst grob und mit jedem Spiel genauer. {left === 1 ? 'Ein Spiel fehlt' : `${left} Spiele fehlen`} noch.
      </p>
      <progress max={GAMES_NEEDED} value={games} aria-label="Gewertete Spiele" />
      <p className="small">
        {games} von {GAMES_NEEDED} Spielen. Es zählen Doppelkopf-Spiele auf diesem Gerät, gegen Computer und online, sobald deine Genauigkeit in der Abrechnung ausgerechnet ist.
      </p>
    </section>
  );
}

function Ask({ onRate }: { onRate: (guess: Strength) => void }) {
  const [guess, setGuess] = useState<Strength | null>(null);
  return (
    <section className="strength">
      <h3>Wie gut spielst du?</h3>
      <p>Schätz dich zuerst selbst ein. Danach siehst du, was deine Spiele sagen.</p>
      <div className="strength-pick" role="group" aria-label="Deine Einschätzung">
        {BEST_FIRST.map((s) => (
          <button key={s} className="choice" aria-pressed={guess === s} onClick={() => setGuess(s)}>
            <b>{NAME[s]}</b>
            <span className="small">{TEXT[s]}</span>
          </button>
        ))}
      </div>
      <div className="row end">
        <button className="primary" disabled={!guess} onClick={() => guess && onRate(guess)}>
          Auswerten
        </button>
      </div>
    </section>
  );
}

/** „wie Geübt“ oder „zwischen Geübt und Könner“. */
function rangeText(e: Pick<Estimate, 'low' | 'high'>): string {
  const levels = levelsBetween(e);
  return levels.length > 1 ? `zwischen ${NAME[levels[0]!]} und ${NAME[levels.at(-1)!]}` : `wie ${NAME[levels[0]!]}`;
}

function verdict(guess: Strength, e: Estimate): string {
  if (guess === 'gott' && STRENGTHS.indexOf(e.level) === TOP_MEASURED) return 'Mehr geht nicht: Der Halbgott sieht alle Karten, höher als Meister lässt sich hier niemand messen.';
  const d = STRENGTHS.indexOf(e.level) - STRENGTHS.indexOf(guess);
  if (d === 0) return 'Du hast dich genau richtig eingeschätzt.';
  if (levelsBetween(e).includes(guess)) return 'Deine Schätzung kann stimmen, sie liegt in deinem Bereich.';
  const steps = Math.abs(d) === 1 ? 'eine Stufe' : `${Math.abs(d)} Stufen`;
  return d > 0 ? `Du spielst ${steps} besser, als du dachtest.` : `Du spielst ${steps} schwächer, als du dachtest.`;
}

function Result({ rated, now: e, wait, onAgain }: { rated: Rated; now: Estimate; wait: number; onAgain: () => void }) {
  const top = STRENGTHS.length - 1;
  const at = (place: number) => `${((top - place + 0.5) / STRENGTHS.length) * 100}%`;
  const levels = levelsBetween(e);
  const before = rangeText(rated);
  return (
    <section className="strength">
      <h3>Du spielst {rangeText(e)}</h3>
      <p>
        {levels.length > 1 && `Am ehesten wie ${NAME[e.level]}. `}
        {verdict(rated.guess, e)}
      </p>
      <div className="strength-scale">
        <i className="strength-range" style={{ top: at(e.high), bottom: `calc(100% - ${at(e.low)})` }} />
        <i className="strength-dot" style={{ top: at(e.place) }} />
        <ol>
          {BEST_FIRST.map((s) => (
            <li key={s} className={levels.includes(s) ? 'in-range' : undefined} aria-current={s === e.level ? 'true' : undefined}>
              <b>{NAME[s]}</b>
              {s === e.level && <span className="strength-tag mine">{levels.length > 1 ? 'Am ehesten' : 'So spielst du'}</span>}
              {s === rated.guess && <span className="strength-tag">Deine Schätzung</span>}
            </li>
          ))}
        </ol>
      </div>
      <p>
        Der grüne Bereich zeigt, wo du nach {e.games} Spielen zu 90&nbsp;% liegst. {e.games < GAMES_USED && 'Mit mehr Spielen wird er kleiner. '}
        {rated.games < e.games && before !== rangeText(e) && `Bei deiner Schätzung nach ${rated.games} Spielen lag er noch ${before}.`}
      </p>
      <details>
        <summary>Wie wird das gerechnet?</summary>
        <p className="small">
          Jede deiner Karten, bei der du eine Wahl hattest, wird mit der vom Meister verglichen, nur mit deinem Wissen in dem Moment. Zwei Dinge zählen: wie viele so gut waren (bei dir{' '}
          {percent(e.share, 1)}) und wie viele Spielpunkte die anderen gekostet haben (bei dir im Schnitt {decimal(e.lost)} je Spiel). Ein teurer Fehler wiegt also schwerer als ein kleiner. Die
          Computerstufen sind genauso gemessen, daher die Skala. Es zählen deine letzten {GAMES_USED} Spiele. Dein Punktestand zählt nicht, denn der hängt zu sehr vom Blatt ab. Ansagen und
          Spielwahl sind nicht dabei. Karten nach einem Tipp zählen mit. Der Halbgott steht nur zum Vergleich da: Er kennt alle Karten, das lässt sich so nicht messen.
        </p>
      </details>
      {wait ? (
        <p className="small">Nach {wait === 1 ? 'einem weiteren Spiel' : `${wait} weiteren Spielen`} kannst du dich noch einmal selbst einschätzen.</p>
      ) : (
        <div className="row end">
          <button onClick={onAgain}>Noch einmal einschätzen</button>
        </div>
      )}
    </section>
  );
}
