/** Eigenes Männchen wählen: Standard in freier Farbe, Spielkarte oder Tier, mit allen Gesichtern als Vorschau und fester Pose auf Wunsch. */
import { useEffect, useRef, useState } from 'react';
import { ANIMALS, ANIMAL_IDS, FACES, type Face, FIGURE_RANKS, FIGURE_SUITS, cleanFigure, type Figure, MOODS, type Mood, PLAIN, RANK_NAME, SUIT_NAME } from '../figure';
import { FigureView } from './FigureView';

type Kind = Figure['kind'];
/** Name und was man beim ersten Wechsel dorthin bekommt. */
const KINDS: Record<Kind, { name: string; first: Figure }> = {
  standard: { name: 'Standard', first: PLAIN },
  karte: { name: 'Karte', first: { kind: 'karte', suit: 'herz', rank: '10' } },
  tier: { name: 'Tier', first: { kind: 'tier', animal: 'fuchs' } },
};
const COLORS: Record<string, string> = { Rot: '#d0312d', Orange: '#f08a24', Gelb: '#ffd400', Grün: '#3fae49', Türkis: '#19b5c9', Blau: '#2f6fe0', Lila: '#7a3cff', Rosa: '#ff5fa2' };
const FACE_NAME: Record<Face, string> = { schlicht: 'Schlicht', comic: 'Comic' };
const PLACES: Record<Mood, string> = { jubel: 'Sieger', froh: 'Zweiter', naja: 'Dritter', traurig: 'Letzter' };
/** Beim Ziehen im Farbwähler kommen viele Farben kurz nacheinander: Erst die, bei der man bleibt, wird gespeichert. */
const SETTLE_MS = 250;

/** `value` null: Standard in der Farbe, die einem am Tisch zufällt. */
export function FigurePick({ value, onPick }: { value: Figure | null; onPick: (f: Figure | null) => void }) {
  const figure = value ?? PLAIN;
  const { kind, pose } = figure;
  // Ohne Gesicht gibt es nur Arme oben und Arme unten.
  const faceless = figure.kind === 'standard' && !figure.face;
  const moods = faceless ? MOODS.slice(0, 2) : MOODS;
  const shown = pose && !moods.includes(pose) ? 'froh' : pose;
  // Beim Hin- und Herwechseln steht dort wieder, was man zuletzt gewählt hatte.
  const last = useRef<Partial<Record<Kind, Figure>>>({});
  const pick = (f: Figure, as: Mood | null = pose ?? null) => {
    last.current[f.kind] = f;
    const { pose: _, ...rest } = f;
    onPick(cleanFigure({ ...rest, pose: as }));
  };
  const change = (to: Kind) => {
    if (to === kind) return;
    last.current[kind] = figure;
    pick(last.current[to] ?? KINDS[to].first);
  };
  return (
    <section aria-label="Männchen" className="fig-pick">
      <h3 className="sub">Männchen</h3>
      <p className="small">So stehst du nach der letzten Runde auf dem Siegertreppchen. Online sehen es alle am Tisch.</p>
      <div className="fig-row" role="group" aria-label="Art des Männchens">
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <button key={k} aria-pressed={k === kind} onClick={() => change(k)}>
            {KINDS[k].name}
          </button>
        ))}
      </div>
      {figure.kind === 'standard' && (
        <>
          <Colors value={figure.color} onPick={(color) => pick({ ...figure, color })} />
          <div className="fig-row" role="group" aria-label="Gesicht">
            {[undefined, ...FACES].map((face) => (
              <button key={face ?? 'ohne'} className="fig-face" aria-pressed={face === figure.face} onClick={() => pick({ ...figure, face })}>
                <FigureView figure={{ kind: 'standard', color: figure.color, face }} alt="" />
                {face ? FACE_NAME[face] : 'Ohne Gesicht'}
              </button>
            ))}
          </div>
        </>
      )}
      {figure.kind === 'karte' && (
        <>
          <div className="fig-row" role="group" aria-label="Farbe der Karte">
            {FIGURE_SUITS.map((suit) => (
              <button key={suit} aria-pressed={suit === figure.suit} onClick={() => pick({ ...figure, suit })}>
                {SUIT_NAME[suit]}
              </button>
            ))}
          </div>
          <div className="fig-row" role="group" aria-label="Wert der Karte">
            {FIGURE_RANKS.map((rank) => (
              <button key={rank} aria-pressed={rank === figure.rank} onClick={() => pick({ ...figure, rank })}>
                {RANK_NAME[rank]}
              </button>
            ))}
          </div>
        </>
      )}
      <h4>Pose auf dem Treppchen</h4>
      <div className="fig-poses" role="group" aria-label="Pose auf dem Treppchen">
        <button aria-pressed={!pose} onClick={() => pick(figure, null)}>
          Je nach Platz
        </button>
        {moods.map((m) => (
          <button key={m} className="fig-pose" aria-pressed={m === shown} aria-label={`Immer wie ${faceless && m === 'froh' ? 'die anderen Plätze' : PLACES[m]}`} onClick={() => pick(figure, m)}>
            <FigureView figure={figure} mood={m} alt="" />
            {faceless && m === 'froh' ? 'Andere Plätze' : PLACES[m]}
          </button>
        ))}
      </div>
      <p className="small">{pose ? 'Du stehst immer so da, egal auf welchem Platz du landest.' : 'So siehst du je nach Platz aus. Wähle ein Bild, wenn du immer so dastehen möchtest.'}</p>
      {figure.kind === 'tier' && (
        <div className="pf-pick" role="group" aria-label="Tier">
          {ANIMAL_IDS.map((animal) => (
            <button key={animal} aria-pressed={animal === figure.animal} onClick={() => pick({ kind: 'tier', animal })}>
              <FigureView figure={{ kind: 'tier', animal }} alt="" />
              {ANIMALS[animal]}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Colors({ value, onPick }: { value: string | null; onPick: (color: string | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = useRef(onPick);
  commit.current = onPick;
  const open = useRef<string | null>(null);
  open.current = draft;
  useEffect(() => {
    if (draft === null) return;
    const t = setTimeout(() => {
      setDraft(null);
      commit.current(draft);
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [draft]);
  // Gleich nach dem Ziehen geschlossen: Die Farbe gilt trotzdem.
  useEffect(() => () => void (open.current !== null && commit.current(open.current)), []);
  const own = value !== null && !Object.values(COLORS).includes(value);
  const choose = (c: string | null) => {
    setDraft(null);
    onPick(c);
  };
  return (
    <div className="fig-row" role="group" aria-label="Farbe des Männchens">
      <button aria-pressed={value === null} onClick={() => choose(null)}>
        Automatisch
      </button>
      {Object.entries(COLORS).map(([name, c]) => (
        <button key={c} className="fig-color" style={{ background: c }} aria-label={name} title={name} aria-pressed={value === c} onClick={() => choose(c)} />
      ))}
      <label className={own ? 'fig-own on' : 'fig-own'}>
        Eigene Farbe
        <input type="color" value={draft ?? value ?? COLORS.Türkis} onChange={(e) => setDraft(e.target.value)} />
      </label>
    </div>
  );
}
