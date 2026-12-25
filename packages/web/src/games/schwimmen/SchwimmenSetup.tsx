/** Neue Partie Schwimmen: Spieler, Computer und Regeln, gleich für den eigenen Tisch und den Online-Warteraum. */
import { useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { RematchCheck } from '../../components/Rematch';
import { RuleSetBar } from '../../components/RuleSetBar';
import { Check, Select, labelled } from '../../components/Field';
import { type Level, type Rules, BOT_LEVELS, LIVES, PLAYER_RANGE } from './engine';
import { useSkatPrefs } from '../skat/skat-prefs';
import { SchwimmenRulesText } from './SchwimmenRules';
import { type Setup, loadSetup, sanitizeRules, saveSetup } from './table';

export const LEVEL_LABEL: Record<Level, string> = { leicht: 'Einsteiger', mittel: 'Könner', schwer: 'Meister', profi: 'Großmeister' };

export function SetupFields({ o, onChange, humans = 1 }: { o: Setup; onChange: (o: Setup) => void; humans?: number }) {
  const [{ deck }] = useSkatPrefs();
  const min = Math.max(PLAYER_RANGE.min, humans);
  const seats = Math.max(min, o.seats);
  const rules = (p: Partial<Rules>) => onChange({ ...o, rules: { ...o.rules, ...p } });
  return (
    <>
      <label className="field">
        Spieler am Tisch
        <Select value={seats} options={Array.from({ length: PLAYER_RANGE.max - min + 1 }, (_, i) => [min + i, String(min + i)])} onChange={(n) => onChange({ ...o, seats: n })} />
      </label>
      {seats > humans && (
        <label className="field">
          Computer
          <Select value={o.level} options={labelled(BOT_LEVELS, LEVEL_LABEL)} onChange={(level) => onChange({ ...o, level })} />
        </label>
      )}
      <h3 className="sub">Regeln</h3>
      <RuleSetBar game="schwimmen" rules={o.rules} clean={sanitizeRules} onApply={rules} />
      <label className="field">
        Leben
        <Select value={o.rules.lives} options={LIVES.map((n) => [n, `${n}, danach schwimmt man`])} onChange={(lives) => rules({ lives })} />
      </label>
      <Check hint="das andere kommt offen in die Mitte" checked={o.rules.dealerChoice} onChange={(dealerChoice) => rules({ dealerChoice })}>
        Geber darf ein zweites Päckchen nehmen
      </Check>
      <Check hint="drei Asse: alle anderen verlieren sofort ein Leben" checked={o.rules.fire} onChange={(fire) => rules({ fire })}>
        Feuer
      </Check>
      <Check hint="sonst nur, wer am wenigsten hat" checked={o.rules.allLoseAt31} onChange={(allLoseAt31) => rules({ allLoseAt31 })}>
        Bei 31 verlieren alle anderen ein Leben
      </Check>
      <RematchCheck checked={o.rules.rematch} more="Es geht nur, solange dabei niemand ausgeschieden ist, und der Stapel wird neu gemischt" onChange={(rematch) => rules({ rematch })} />
      <details className="rules-help">
        <summary>So geht Schwimmen</summary>
        <SchwimmenRulesText rules={o.rules} deck={deck} />
      </details>
    </>
  );
}

export function SchwimmenSetup({ onStart, onCancel }: { onStart: (o: Setup) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadSetup);
  return (
    <Dialog title="Neue Partie Schwimmen" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveSetup(o);
          onStart(o);
        }}
      >
        <p>Du spielst gegen Computer. Wer zuletzt übrig bleibt, gewinnt.</p>
        <SetupFields o={o} onChange={setO} />
        <div className="row end sticky-foot">
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit">
            Austeilen
          </button>
        </div>
      </form>
    </Dialog>
  );
}
