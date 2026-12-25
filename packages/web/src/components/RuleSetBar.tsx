/** „Meine Regeln“ über den Regeln eines Spiels: eigene Sets mit einem Tipp übernehmen, speichern, umbenennen und löschen. */
import { useContext, useState } from 'react';
import type { TableGame } from '../net/protocol';
import { type RuleSetEntry, SETS_MAX, SET_NAME_MAX, addRuleSet, changeRuleSet, matchingSet, removeRuleSet, suggestedName, useRuleSets } from '../rule-sets';
import { LobbyModeCtx } from './LobbyMode';

/** Ein Knopf je Set; `active` ist hervorgehoben. */
export function RuleSetChips({ sets, active, label, onPick }: { sets: readonly RuleSetEntry[]; active: RuleSetEntry | null; label: string; onPick: (s: RuleSetEntry) => void }) {
  return (
    <div className="set-chips" role="group" aria-label={label}>
      {sets.map((s) => (
        <button key={s.id} type="button" aria-pressed={s.id === active?.id} onClick={() => onPick(s)}>
          {s.name}
        </button>
      ))}
    </div>
  );
}

/**
 * `rules`: was gerade eingestellt ist. `clean` macht daraus (und aus einem gespeicherten Set) genau das, was ein Set enthält.
 * `preset`: Es gilt eine Vorlage, da gibt es nichts zu speichern. `invalid`: Die Regeln passen nicht zusammen.
 */
export function RuleSetBar<T>({ game, rules, clean, onApply, preset = false, invalid = false }: { game: TableGame; rules: unknown; clean: (raw: unknown) => T; onApply: (rules: T) => void; preset?: boolean; invalid?: boolean }) {
  const sets = useRuleSets(game);
  // Nur Ansehen (Stammtisch): Die Regeln lassen sich speichern, aber nicht umstellen.
  const readOnly = useContext(LobbyModeCtx)?.readOnly ?? false;
  /** Zuletzt gewähltes Set: Dessen Regeln kann man nach dem Ändern überschreiben. */
  const [base, setBase] = useState<string | null>(null);
  const [naming, setNaming] = useState<null | { id: string | null; name: string }>(null);
  const now = clean(rules);
  // Ein Set aus einer älteren Version kennt neuere Regeln noch nicht, deshalb wird auch beim Vergleichen geprüft.
  const active = preset ? null : matchingSet(game, now, sets.map((s) => ({ ...s, rules: clean(s.rules) })), base);
  const from = preset ? null : (active?.id ?? base);
  if (from !== base) setBase(from);
  const changed = active || readOnly ? undefined : sets.find((s) => s.id === base);

  const save = () => {
    if (!naming) return;
    if (naming.id) changeRuleSet(game, naming.id, { name: naming.name });
    else setBase(addRuleSet(game, naming.name, now).id);
    setNaming(null);
  };
  return (
    <div className="rule-sets">
      {sets.length > 0 && !readOnly && (
        <>
          <h4 className="sub">Meine Regeln</h4>
          <RuleSetChips
            sets={sets}
            active={active}
            label="Meine Regeln"
            onPick={(s) => {
              setBase(s.id);
              setNaming(null);
              onApply(clean(s.rules));
            }}
          />
        </>
      )}
      {naming ? (
        <div className="row">
          <input
            type="text"
            maxLength={SET_NAME_MAX}
            autoFocus
            aria-label="Name des Regelsets"
            value={naming.name}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setNaming({ ...naming, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              // Sonst startet die Eingabetaste gleich die neue Runde.
              e.preventDefault();
              save();
            }}
          />
          <button type="button" className="primary" onClick={save}>
            Speichern
          </button>
          <button type="button" onClick={() => setNaming(null)}>
            Abbrechen
          </button>
        </div>
      ) : active ? (
        readOnly ? (
          <p className="small">Bei dir gespeichert als „{active.name}“.</p>
        ) : (
          <div className="row">
            <button type="button" onClick={() => setNaming({ id: active.id, name: active.name })}>
              Umbenennen
            </button>
            <button
              type="button"
              onClick={() => {
                setBase(null);
                removeRuleSet(game, active.id);
              }}
            >
              Löschen
            </button>
          </div>
        )
      ) : (
        !preset &&
        !invalid && (
          <div className="row">
            {changed && (
              <button type="button" onClick={() => changeRuleSet(game, changed.id, { rules: now })}>
                Änderung in „{changed.name}“ speichern
              </button>
            )}
            {sets.length < SETS_MAX ? (
              <button type="button" onClick={() => setNaming({ id: null, name: suggestedName(game) })}>
                Als eigene Regeln speichern
              </button>
            ) : (
              <span className="small">Mehr als {SETS_MAX} eigene Regelsets passen nicht. Lösch erst ein altes.</span>
            )}
          </div>
        )
      )}
    </div>
  );
}
