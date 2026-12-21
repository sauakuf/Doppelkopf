import { Dialog } from '../../components/Dialog';
import { type GameChoice, GAMES } from './skat-prefs';

/** Auswahl des Spiels. Jedes Spiel behält seinen eigenen Spielstand. */
export function GamePicker({ current, onPick, onClose }: { current: GameChoice; onPick: (g: GameChoice) => void; onClose: () => void }) {
  return (
    <Dialog title="Spiel wählen" onClose={onClose}>
      <p className="small">Jedes Spiel merkt sich seinen eigenen Spielstand.</p>
      <div className="game-pick" role="group" aria-label="Spiele">
        {GAMES.map((g) => (
          <button key={g.id} className="choice" aria-pressed={current === g.id} onClick={() => onPick(g.id)}>
            <b>{g.name}</b>
            <span className="small">{g.text}</span>
          </button>
        ))}
      </div>
      <div className="row end">
        <button onClick={onClose}>Abbrechen</button>
      </div>
    </Dialog>
  );
}

/** Kreuz-Zeichen in derselben Größe wie das Herz (Breite −27…27, Höhe −19…37). */
const CLUB =
  'M-13 -6 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M-27 12 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M1 12 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M3 6 L-3 6 C-4 22 -7 31 -12 37 L12 37 C7 31 4 22 3 6 Z';

/** Kleine Spielkarte fürs Symbol: Buchstabe oben links, Farbzeichen in der Mitte. */
function MiniCard({ x, y, rot, mark, red }: { x: number; y: number; rot: number; mark: string; red: boolean }) {
  const ink = red ? '#c8312b' : '#1f1a14';
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x="-40" y="-58" width="80" height="116" rx="9" fill="#fffaf0" stroke="#8a7a5e" strokeWidth="3" />
      <text x="-30" y="-30" fontFamily="Georgia, serif" fontWeight="700" fontSize="30" fill={ink}>
        {mark}
      </text>
      {red ? (
        <path d="M0 -8 C-8 -24 -32 -21 -32 -3 C-32 14 -10 25 0 38 C10 25 32 14 32 -3 C32 -21 8 -24 0 -8Z" fill={ink} />
      ) : (
        <path d={CLUB} fill={ink} />
      )}
    </g>
  );
}

/** Symbol für Skat: französischer Kreuz-Bube. */
export function SkatIcon() {
  return (
    <svg className="game-icon" viewBox="8 0 104 132" aria-hidden="true">
      <MiniCard x={60} y={66} rot={8} mark="B" red={false} />
    </svg>
  );
}

/** Symbol für Doppelkopf: Herz-Zehn und Kreuz-Dame wie im Browser-Tab. */
export function DoppelkopfIcon() {
  return (
    <svg className="game-icon" viewBox="0 0 170 140" aria-hidden="true">
      <MiniCard x={58} y={74} rot={-14} mark="10" red />
      <MiniCard x={112} y={68} rot={10} mark="D" red={false} />
    </svg>
  );
}

/**
 * Knopf „Spiel wechseln“ in der Kopfzeile (auf schmalen Bildschirmen nur „Spiel“). Das Symbol zeigt das andere
 * Spiel: bei Doppelkopf den Kreuz-Buben für Skat, bei Skat die Doppelkopf-Karten.
 */
export function SwitchGameButton({ onClick, to }: { onClick: () => void; to: 'skat' | 'doppelkopf' }) {
  return (
    <button className="switch-game" onClick={onClick} aria-label="Spiel wechseln" title="Spiel wechseln">
      {to === 'skat' ? <SkatIcon /> : <DoppelkopfIcon />}
      <span className="switch-long">Spiel wechseln</span>
      <span className="switch-short">Spiel</span>
    </button>
  );
}
