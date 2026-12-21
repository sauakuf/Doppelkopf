import { useState } from 'react';
import { type BotLevel, BOT_LEVELS, type BotStyle, BOT_STYLES, type RuleSet } from '@doppelkopf/engine';
import { RulesEditor } from './RulesEditor';
import { PRESETS, ruleErrors, sanitizeRules } from '../rules';
import { Dialog } from './Dialog';
import { loadArchive } from '../persist';
import type { RoundOptions } from '../useTable';
import { formatPoints } from '../points';

export const LEVEL_LABEL: Record<BotLevel, string> = {
  random: 'Random',
  'random+': 'Random+',
  leicht: 'Einsteiger',
  mittel: 'Fortgeschritten',
  schwer: 'Könner',
  profi: 'Meister',
  gott: 'Gott',
};
const LEVEL_TEXT: Record<BotLevel, string> = {
  random: 'legt eine zufällige erlaubte Karte',
  'random+': 'legt irgendeine Karte, bedient auch falsch',
  leicht: 'Anfänger: zählt nicht mit, geht drüber, wenn er kann',
  mittel: 'zählt Karten, merkt sich Fehlfarben, rechnet kurz nach, sagt Hochzeit an, Solo nur mit sehr klarer Hand',
  schwer: 'denkt gründlich voraus, spielt Soli, Hochzeit, Armut und sagt ab',
  profi: 'wie Könner, liest dazu aus den gespielten Karten, wer was haben dürfte, und wägt Risiko nach Spielstand ab',
  gott: 'schummelt: kennt die Karten aller Spieler und rechnet damit voraus',
};

export const STYLE_LABEL: Record<BotStyle, string> = { normal: 'Normal', ansager: 'Ansager', vorsichtig: 'Vorsichtig' };
const STYLE_TEXT: Record<BotStyle, string> = {
  normal: 'sagt an, wenn die Hand es hergibt',
  ansager: 'sagt früher und mutiger an',
  vorsichtig: 'sagt erst mit sehr klarer Hand an',
};

/** Erklärung der Stärken und Spielweisen, zum Ausklappen. */
export function LevelHelp({ levels = BOT_LEVELS }: { levels?: readonly BotLevel[] }) {
  return (
    <details className="levels-help">
      <summary>Was bedeuten Stärke und Spielweise?</summary>
      <ul className="small levels">
        {levels.map((b) => (
          <li key={b}>
            <b>{LEVEL_LABEL[b]}:</b> {LEVEL_TEXT[b]}
          </li>
        ))}
        {BOT_STYLES.map((s) => (
          <li key={s}>
            <b>{STYLE_LABEL[s]}:</b> {STYLE_TEXT[s]} (nur bei Fortgeschritten, Könner und Meister)
          </li>
        ))}
      </ul>
    </details>
  );
}

const SETUP_KEY = 'doppelkopf.setup.v1';
type SetupChoice = { rounds: number; levels: BotLevel[]; styles: BotStyle[]; rules: RuleSet };
function loadChoice(): SetupChoice {
  const d: SetupChoice = { rounds: 4, levels: ['mittel', 'mittel', 'mittel'], styles: ['normal', 'normal', 'normal'], rules: JSON.parse(JSON.stringify(PRESETS[0]!.rules)) as RuleSet };
  try {
    const r = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '{}') as Partial<SetupChoice> & { pflichtsolo?: string };
    // „profi2“ gibt es nicht mehr: alte Auswahl wird zu Profi.
    if (Array.isArray(r.levels)) r.levels = r.levels.map((l) => ((l as string) === 'profi2' ? 'profi' : l));
    let rules = r.rules ? sanitizeRules(r.rules) : d.rules;
    // Ältere Speicherstände kannten nur die Pflichtsolo-Wahl.
    if (!r.rules && (r.pflichtsolo === 'strafpunkte' || r.pflichtsolo === 'vorfuehrung')) rules = { ...rules, pflichtsolo: true, pflichtsoloMode: r.pflichtsolo };
    return {
      rounds: [4, 8, 16].includes(r.rounds ?? 0) ? r.rounds! : d.rounds,
      levels: Array.isArray(r.levels) && r.levels.length === 3 && r.levels.every((l) => BOT_LEVELS.includes(l)) ? r.levels : d.levels,
      styles: Array.isArray(r.styles) && r.styles.length === 3 && r.styles.every((s) => BOT_STYLES.includes(s)) ? r.styles : d.styles,
      rules,
    };
  } catch {
    return d;
  }
}

export function Setup({ onStart, onCancel }: { onStart: (name: string, rounds: number, opts: RoundOptions) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState(loadChoice);
  const rounds = choice.rounds;
  const setRounds = (n: number) => setChoice({ ...choice, rounds: n });
  const [archive] = useState(loadArchive);
  return (
    <Dialog title="Neue Runde" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            localStorage.setItem(SETUP_KEY, JSON.stringify(choice));
          } catch {
            // egal
          }
          onStart('Du', rounds, { levels: choice.levels, styles: choice.styles, rules: choice.rules });
        }}
      >
        <p>Du spielst gegen drei Computergegner. Eine Runde heißt: jeder gibt einmal, also 4 Spiele je Runde.</p>
        <label className="field">
          Runden
          <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
            {[4, 8, 16].map((n) => (
              <option key={n} value={n}>
                {n} ({n * 4} Spiele)
              </option>
            ))}
          </select>
        </label>
        <h3 className="sub">Computergegner</h3>
        {choice.levels.map((l, i) => (
          <label key={i} className="field">
            Computer {i + 1}
            <select
              value={l}
              onChange={(e) => setChoice({ ...choice, levels: choice.levels.map((x, j) => (j === i ? (e.target.value as BotLevel) : x)) })}
            >
              {BOT_LEVELS.map((b) => (
                <option key={b} value={b}>
                  {LEVEL_LABEL[b]}
                </option>
              ))}
            </select>
            <select
              aria-label={`Spielweise Computer ${i + 1}`}
              value={choice.styles[i]}
              onChange={(e) => setChoice({ ...choice, styles: choice.styles.map((x, j) => (j === i ? (e.target.value as BotStyle) : x)) })}
            >
              {BOT_STYLES.map((s) => (
                <option key={s} value={s}>
                  {STYLE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        ))}
        <LevelHelp />
        <h3 className="sub">Regeln</h3>
        <RulesEditor rules={choice.rules} onChange={(rules) => setChoice({ ...choice, rules })} />
        <label className="check">
          <input
            type="checkbox"
            checked={(choice.rules.winChancePlayers ?? []).includes(0)}
            onChange={(e) => setChoice({ ...choice, rules: { ...choice.rules, winChancePlayers: e.target.checked ? [0] : [] } })}
          />
          <span>
            Bei der Solowahl meine Gewinnchance zeigen
            <span className="small"> (geschätzt nur aus den eigenen Karten)</span>
          </span>
        </label>
        <p className="small">Die laufende Runde wird dabei beendet. Gespeichert wird automatisch.</p>
        {archive.length > 0 && (
          <details>
            <summary>Frühere Runden ({archive.length})</summary>
            <ol className="archive">
              {archive.map((a, i) => (
                <li key={i}>
                  <span className="small">
                    {new Date(a.endedAt).toLocaleDateString('de-DE')} · {a.games} Spiele{a.endedEarly ? ', vorzeitig' : ''}
                  </span>
                  <span>
                    {a.players.map((p) => `${p.name} ${formatPoints(p.total)}`).join(' · ')}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        )}
        <div className="row end sticky-foot">
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit" disabled={ruleErrors(choice.rules).length > 0}>
            Mischen und geben
          </button>
        </div>
      </form>
    </Dialog>
  );
}
