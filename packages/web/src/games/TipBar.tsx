/** „💡 Tipp“ mit der Antwort daneben, bei Bauernskat, Mau-Mau, Schwimmen und Rommé gleich. */
import { useEffect, useState } from 'react';

export interface Tip<A> {
  action: A;
  /** Vollendet „Ich würde …“. */
  text: string;
  /** Karten, die der Tipp meint (werden hervorgehoben). */
  cards: string[];
}

/** Der gerade gezeigte Tipp; mit dem nächsten Schritt am Tisch (`step`) verschwindet er. */
export function useTip<A>(step: string): [Tip<A> | null, (t: Tip<A> | null) => void] {
  const [shown, setShown] = useState<{ step: string; tip: Tip<A> | null } | null>(null);
  useEffect(() => setShown(null), [step]);
  return [shown?.step === step ? shown.tip : null, (tip) => setShown({ step, tip })];
}

export function TipBar<A>({ tip, onAsk }: { tip: Tip<A> | null; onAsk: () => void }) {
  return (
    <div className="tipbar">
      <button onClick={onAsk}>💡 Tipp</button>
      {tip && (
        <span className="small" role="status">
          Ich würde {tip.text}.
        </span>
      )}
    </div>
  );
}
