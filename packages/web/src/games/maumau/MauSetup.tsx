/** Einstellungen einer Mau-Mau-Partie: fürs Spiel gegen Computer und für den Online-Warteraum. */
import { useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { RematchCheck } from '../../components/Rematch';
import { RuleSetBar } from '../../components/RuleSetBar';
import { Check, Select, labelled } from '../../components/Field';
import { readJson, writeJson } from '../../storage';
import { useSkatPrefs } from '../skat/skat-prefs';
import { MauRulesText } from './MauRulesHelp';
import { MAU_HANDS, MAU_PLAYERS, type MauRules, mauPacks } from './engine';
import { type MauLevel, MAU_LEVELS } from './bot';
import { commonLevel } from '../common-level';
import { type MauOptions, type MauTable, MAU_GAMES, sanitizeMauOptions, sanitizeMauRules } from './mau-table';

export const MAU_LEVEL_LABEL: Record<MauLevel, string> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer', profi: 'Profi' };

const SETUP_KEY = 'maumau.setup.v1';
export const loadMauSetup = (): MauOptions => sanitizeMauOptions(readJson(SETUP_KEY));
export const saveMauSetup = (o: MauOptions): void => writeJson(SETUP_KEY, o);
/** Am Tisch geänderte Stärken auch für die nächste neue Partie merken. Dort gibt es eine für alle: erst, wenn sich alle Computer einig sind. */
export function rememberMauLevel(t: MauTable): void {
  const level = commonLevel(t.players.map((p, i) => (p.computer ? (t.pendingLevels?.[i] ?? t.levels[i]) : undefined)));
  if (level) saveMauSetup({ ...loadMauSetup(), level });
}

/** Spieler, Spiele, Computerstärke und Regeln. `humans`: Menschen am Tisch (mindestens so viele Plätze). */
export function MauOptionsFields({ o, humans, onChange }: { o: MauOptions; humans: number; onChange: (o: MauOptions) => void }) {
  const [{ deck }] = useSkatPrefs();
  const seats = Math.max(o.seats, humans);
  const set = (p: Partial<MauOptions>) => onChange({ ...o, ...p });
  const rule = (p: Partial<MauRules>) => set({ rules: { ...o.rules, ...p } });
  const r = o.rules;
  const counts = Array.from({ length: MAU_PLAYERS.max - MAU_PLAYERS.min + 1 }, (_, i) => MAU_PLAYERS.min + i).filter((n) => n >= humans);
  return (
    <>
      <label className="field">
        Spieler am Tisch
        <Select value={seats} options={counts.map((n) => [n, `${n}${mauPacks(n) > 1 ? ' (mit zwei Blättern)' : ''}`])} onChange={(n) => set({ seats: n })} />
      </label>
      {seats > humans && (
        <label className="field">
          Computer
          <Select value={o.level} options={labelled(MAU_LEVELS, MAU_LEVEL_LABEL)} onChange={(level) => set({ level })} />
        </label>
      )}
      <label className="field">
        Spiele
        <Select value={o.games} options={MAU_GAMES.map((n) => [n, n === 0 ? 'ohne Ende' : String(n)])} onChange={(games) => set({ games })} />
      </label>
      <h3 className="sub">Regeln</h3>
      <RuleSetBar game="maumau" rules={r} clean={sanitizeMauRules} onApply={(rules) => set({ rules })} />
      <p className="small">7: zwei Karten ziehen. 8: aussetzen. Bube: Farbe wünschen.</p>
      <label className="field">
        Karten je Spieler
        <Select value={r.handSize} options={MAU_HANDS.map((n) => [n, String(n)])} onChange={(handSize) => rule({ handSize })} />
      </label>
      <Check hint="der Nächste zieht dann vier, sechs …" checked={r.stackSevens} onChange={(v) => rule({ stackSevens: v })}>Auf eine 7 darf eine 7</Check>
      <Check hint="sonst ist der Nächste dran" checked={r.playAfterSeven} onChange={(v) => rule({ playAfterSeven: v })}>Nach dem Ziehen wegen einer 7 noch legen</Check>
      <Check hint="sonst ist nach dem Ziehen der Nächste dran" checked={r.playDrawn} onChange={(v) => rule({ playDrawn: v })}>Wer eine Karte zieht, darf noch legen</Check>
      <Check checked={r.jackOnJack} onChange={(v) => rule({ jackOnJack: v })}>Bube auf Bube erlaubt</Check>
      <Check hint="wer es vergisst, zieht eine Karte" checked={r.sayMau} onChange={(v) => rule({ sayMau: v })}>„Mau“ sagen bei der vorletzten Karte</Check>
      <Check checked={r.nineReverses} onChange={(v) => rule({ nineReverses: v })}>9 wechselt die Richtung</Check>
      <Check checked={r.aceAgain} onChange={(v) => rule({ aceAgain: v })}>Nach einem Ass noch einmal legen</Check>
      <RematchCheck checked={r.rematch} more="Der Stapel wird neu gemischt" onChange={(rematch) => rule({ rematch })} />
      <details className="rules-help">
        <summary>So geht Mau-Mau</summary>
        <MauRulesText rules={r} deck={deck} />
      </details>
    </>
  );
}

export function MauSetup({ onStart, onCancel }: { onStart: (o: MauOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadMauSetup);
  return (
    <Dialog title="Neue Partie Mau-Mau" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMauSetup(o);
          onStart(o);
        }}
      >
        <p>Wer zuerst keine Karten mehr hat, gewinnt das Spiel. Die anderen bekommen Minuspunkte für ihre übrigen Karten.</p>
        <MauOptionsFields o={o} humans={1} onChange={setO} />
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
