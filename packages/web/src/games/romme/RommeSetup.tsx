/** Einstellungen einer Rommé-Partie: fürs Spiel gegen Computer und für den Online-Warteraum. */
import { useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { Check, Select, labelled } from '../../components/Field';
import { RematchCheck } from '../../components/Rematch';
import { RuleSetBar } from '../../components/RuleSetBar';
import { readJson, writeJson } from '../../storage';
import { RommeRulesText } from './RommeRulesHelp';
import { type RommeLevel, ROMME_LEVELS } from './bot';
import { FIRST_MELDS, JOKERS, ROMME_PLAYERS, type RommeRules } from './engine';
import { commonLevel } from '../common-level';
import { type RommeOptions, type RommeTable, ROMME_GAMES, sanitizeRommeOptions, sanitizeRommeRules } from './romme-table';

export const ROMME_LEVEL_LABEL: Record<RommeLevel, string> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer' };

const SETUP_KEY = 'romme.setup.v1';
export const loadRommeSetup = (): RommeOptions => sanitizeRommeOptions(readJson(SETUP_KEY));
export const saveRommeSetup = (o: RommeOptions): void => writeJson(SETUP_KEY, o);
/** Am Tisch geänderte Stärken auch für die nächste neue Partie merken. Dort gibt es eine für alle: erst, wenn sich alle Computer einig sind. */
export function rememberRommeLevel(t: RommeTable): void {
  const level = commonLevel(t.players.map((p, i) => (p.computer ? (t.pendingLevels?.[i] ?? t.levels[i]) : undefined)));
  if (level) saveRommeSetup({ ...loadRommeSetup(), level });
}

/** Spieler, Spiele, Computerstärke und Regeln. `humans`: Menschen am Tisch (mindestens so viele Plätze). */
export function RommeOptionsFields({ o, humans, onChange }: { o: RommeOptions; humans: number; onChange: (o: RommeOptions) => void }) {
  const seats = Math.max(o.seats, humans);
  const set = (p: Partial<RommeOptions>) => onChange({ ...o, ...p });
  const rule = (p: Partial<RommeRules>) => set({ rules: { ...o.rules, ...p } });
  const r = o.rules;
  const counts = Array.from({ length: ROMME_PLAYERS.max - ROMME_PLAYERS.min + 1 }, (_, i) => ROMME_PLAYERS.min + i).filter((n) => n >= humans);
  return (
    <>
      <label className="field">
        Spieler am Tisch
        <Select value={seats} options={counts.map((n) => [n, String(n)])} onChange={(n) => set({ seats: n })} />
      </label>
      {seats > humans && (
        <label className="field">
          Computer
          <Select value={o.level} options={labelled(ROMME_LEVELS, ROMME_LEVEL_LABEL)} onChange={(level) => set({ level })} />
        </label>
      )}
      <label className="field">
        Spiele
        <Select value={o.games} options={ROMME_GAMES.map((n) => [n, n === 0 ? 'ohne Ende' : String(n)])} onChange={(games) => set({ games })} />
      </label>
      <h3 className="sub">Regeln</h3>
      <RuleSetBar game="romme" rules={r} clean={sanitizeRommeRules} onApply={(rules) => set({ rules })} />
      <label className="field">
        Punkte fürs erste Auslegen
        <Select value={r.first} options={FIRST_MELDS.map((n) => [n, n === 0 ? 'beliebig' : `mindestens ${n}`])} onChange={(first) => rule({ first })} />
      </label>
      <label className="field">
        Joker im Spiel
        <Select value={r.jokers} options={JOKERS.map((n) => [n, String(n)])} onChange={(jokers) => rule({ jokers })} />
      </label>
      <Check hint="sonst nur, wer schon ausgelegt hat" checked={r.takeEarly} onChange={(v) => rule({ takeEarly: v })}>Von der Ablage darf jeder nehmen</Check>
      <Check hint="die Minuspunkte der anderen" checked={r.handDouble} onChange={(v) => rule({ handDouble: v })}>Alles in einem Zug auslegen zählt doppelt</Check>
      <RematchCheck checked={r.rematch} more="Der Stapel wird neu gemischt" onChange={(rematch) => rule({ rematch })} />
      <details className="rules-help">
        <summary>So geht Rommé</summary>
        <RommeRulesText rules={r} />
      </details>
    </>
  );
}

export function RommeSetup({ onStart, onCancel }: { onStart: (o: RommeOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadRommeSetup);
  return (
    <Dialog title="Neue Partie Rommé" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveRommeSetup(o);
          onStart(o);
        }}
      >
        <p>Bilde Sätze und Folgen und lege sie aus. Wer zuerst keine Karten mehr hat, gewinnt das Spiel, die anderen bekommen Minuspunkte.</p>
        <RommeOptionsFields o={o} humans={1} onChange={setO} />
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
