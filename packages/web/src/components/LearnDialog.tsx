import { Dialog } from './Dialog';

/** „Lernen und üben“ aus dem Zahnrad-Menü (unter „Üben“): ganzes Tutorial, nur die Sonderspiele oder nur die Übungsaufgaben. */
export function LearnDialog({ onPick, onClose }: { onPick: (what: 'tutorial' | 'specials' | 'puzzles') => void; onClose: () => void }) {
  return (
    <Dialog title="Lernen und üben" onClose={onClose}>
      <div className="choices three">
        <button className="choice" onClick={() => onPick('tutorial')}>
          <b>Tutorial</b>
          <span className="small">Regeln Schritt für Schritt, mit zwei Übungsspielen</span>
        </button>
        <button className="choice" onClick={() => onPick('specials')}>
          <b>Sonderspiele</b>
          <span className="small">Hochzeit, Armut, Solo und Schweine genau erklärt</span>
        </button>
        <button className="choice" onClick={() => onPick('puzzles')}>
          <b>Übungsaufgaben</b>
          <span className="small">Kurze Lagen: Welche Karte legst du?</span>
        </button>
      </div>
      <div className="row end">
        <button onClick={onClose}>Abbrechen</button>
      </div>
    </Dialog>
  );
}
