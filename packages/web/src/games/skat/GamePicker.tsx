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

/** Knopf „Spiel wechseln“ in der Kopfzeile (auf schmalen Bildschirmen nur „Spiel“). */
export function SwitchGameButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="switch-game" onClick={onClick} aria-label="Spiel wechseln" title="Spiel wechseln">
      🃏 <span className="switch-long">Spiel wechseln</span>
      <span className="switch-short">Spiel</span>
    </button>
  );
}
