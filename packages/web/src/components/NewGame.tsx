/** Dialog „Neues Spiel“: Tischgröße, Runden, Computergegner und Regeln. */
import { useState } from 'react';
import { loadArchive } from '../persist';
import { formatPoints } from '../points';
import { ruleErrors } from '../rules';
import { writeJson } from '../storage';
import type { RoundOptions } from '../useTable';
import { Dialog } from './Dialog';
import { Check, setAt } from './Field';
import { RulesEditor } from './RulesEditor';
import { LevelHelp, LevelSelect, RoundsField, SETUP_KEY, SeatsField, StyleSelect, loadChoice } from './Setup';

export function Setup({ onStart, onCancel }: { onStart: (name: string, rounds: number, opts: RoundOptions) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState(loadChoice);
  const [archive] = useState(loadArchive);
  return (
    <Dialog title="Neues Spiel" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          writeJson(SETUP_KEY, choice);
          onStart('Du', choice.rounds, { seats: choice.seats, levels: choice.levels, styles: choice.styles, rules: choice.rules });
        }}
      >
        <p>Du spielst gegen Computergegner. In jeder Runde wird einmal gegeben.</p>
        <SeatsField seats={choice.seats} onChange={(seats) => setChoice({ ...choice, seats })} />
        <RoundsField value={choice.rounds} seats={choice.seats} onChange={(rounds) => setChoice({ ...choice, rounds })} />
        <h3 className="sub">Computergegner</h3>
        {choice.levels.slice(0, choice.seats - 1).map((l, i) => (
          <label key={i} className="field">
            Computer {i + 1}
            <LevelSelect level={l} onChange={(x) => setChoice({ ...choice, levels: setAt(choice.levels, i, x) })} />
            <StyleSelect label={`Spielweise Computer ${i + 1}`} style={choice.styles[i]!} onChange={(x) => setChoice({ ...choice, styles: setAt(choice.styles, i, x) })} />
          </label>
        ))}
        <LevelHelp />
        <h3 className="sub">Regeln</h3>
        <RulesEditor rules={choice.rules} onChange={(rules) => setChoice({ ...choice, rules })} />
        <Check checked={(choice.rules.winChancePlayers ?? []).includes(0)} hint="geschätzt nur aus den eigenen Karten" onChange={(on) => setChoice({ ...choice, rules: { ...choice.rules, winChancePlayers: on ? [0] : [] } })}>
          Bei der Solowahl meine Gewinnchance zeigen
        </Check>
        <p className="small">Das laufende Spiel wird dabei beendet. Gespeichert wird automatisch.</p>
        {archive.length > 0 && (
          <details>
            <summary>Frühere Spiele ({archive.length})</summary>
            <ol className="archive">
              {archive.map((a, i) => (
                <li key={i}>
                  <span className="small">
                    {new Date(a.endedAt).toLocaleDateString('de-DE')} · {a.games} {a.games === 1 ? 'Runde' : 'Runden'}{a.endedEarly ? ', vorzeitig' : ''}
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
