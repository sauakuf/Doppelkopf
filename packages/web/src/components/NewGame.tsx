/** Dialog „Neues Spiel“: Tischgröße, Runden, Computergegner und Regeln. */
import { useState } from 'react';
import { BOT_LEVELS, BOT_STYLES } from '@doppelkopf/engine';
import { useBroad } from '../hooks';
import { loadArchive } from '../persist';
import { formatPoints } from '../points';
import { ruleErrors } from '../rules';
import { writeJson } from '../storage';
import type { RoundOptions } from '../useTable';
import { BotPicks, spreadCommon } from './BotPicks';
import { BroadHead } from './BroadHead';
import { Dialog } from './Dialog';
import { Check, labelled } from './Field';
import { RulesEditor } from './RulesEditor';
import { LEVEL_HINT, LEVEL_LABEL, LevelHelp, RoundsField, SETUP_KEY, STYLE_LABEL, SeatsField, loadChoice } from './Setup';

export function Setup({ onStart, onCancel }: { onStart: (name: string, rounds: number, opts: RoundOptions) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState(loadChoice);
  const bots = choice.seats - 1;
  const [archive] = useState(loadArchive);
  // Am Computer stehen Tisch, Computergegner und Regeln nebeneinander.
  const broad = useBroad();
  const winChance = (
    <Check checked={(choice.rules.winChancePlayers ?? []).includes(0)} hint="geschätzt nur aus den eigenen Karten" onChange={(on) => setChoice({ ...choice, rules: { ...choice.rules, winChancePlayers: on ? [0] : [] } })}>
      Bei der Solowahl meine Gewinnchance zeigen
    </Check>
  );
  const ends = <p className="small">Das laufende Spiel wird dabei beendet. Gespeichert wird automatisch.</p>;
  return (
    <Dialog title="Neues Spiel" wide={broad && 'broad'} onClose={onCancel}>
      <form
        className="wide-form"
        onSubmit={(e) => {
          e.preventDefault();
          writeJson(SETUP_KEY, choice);
          onStart('Du', choice.rounds, { seats: choice.seats, levels: choice.levels, styles: choice.styles, rules: choice.rules });
        }}
      >
        <p>Du spielst gegen Computergegner. In jeder Runde wird einmal gegeben.</p>
        <section>
          <BroadHead>Tisch</BroadHead>
          <SeatsField seats={choice.seats} onChange={(seats) => setChoice({ ...choice, seats, levels: spreadCommon(choice.levels, bots), styles: spreadCommon(choice.styles, bots) })} />
          <RoundsField value={choice.rounds} seats={choice.seats} onChange={(rounds) => setChoice({ ...choice, rounds })} />
        </section>
        <section>
          <h3 className="sub">Computergegner</h3>
          <BotPicks
            names={Array.from({ length: bots }, (_, i) => `Computer ${i + 1}`)}
            level={{ values: choice.levels, options: labelled(BOT_LEVELS, LEVEL_LABEL, LEVEL_HINT), onChange: (levels) => setChoice({ ...choice, levels }) }}
            style={{ values: choice.styles, options: labelled(BOT_STYLES, STYLE_LABEL), onChange: (styles) => setChoice({ ...choice, styles }) }}
          />
          <LevelHelp />
        </section>
        <h3 className="sub rules-head">Regeln</h3>
        <RulesEditor rules={choice.rules} onChange={(rules) => setChoice({ ...choice, rules })}>
          {broad && winChance}
        </RulesEditor>
        {!broad && winChance}
        {!broad && ends}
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
          {broad && ends}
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
