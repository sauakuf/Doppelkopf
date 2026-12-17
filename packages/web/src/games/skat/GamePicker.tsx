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
