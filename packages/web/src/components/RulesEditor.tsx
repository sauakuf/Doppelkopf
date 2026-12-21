import { type PflichtsoloMode, type Rank, type RuleSet, SCHWEIN_LEVELS, SOLO_KINDS, type SpecialKey, type SpecialScope } from '@doppelkopf/engine';
import { SOLO_LABEL } from '../labels';
import { useState } from 'react';
import { PFLICHT_LABEL, PRESETS, REVOKE_PENALTY_LABEL, SCHWEIN_LABEL, SCOPE_LABEL, SPECIAL_LABEL, presetOf, ruleErrors, withRevoke } from '../rules';
import { addOwnRules, loadOwnRules, ownRulesOf, saveOwnRules, type OwnRules } from '../own-rules';

const RANK_LABEL: Partial<Record<Rank, string>> = { A: 'Karo Ass', '10': 'Karo 10', K: 'Karo König', '9': 'Karo 9' };
const SCHWEIN_RANKS: Rank[] = ['A', '10', 'K', '9'];

/** Regelwahl beim Anlegen einer Runde: Vorlage plus aufklappbarer Editor. */
export function RulesEditor({ rules, onChange }: { rules: RuleSet; onChange: (r: RuleSet) => void }) {
  const preset = presetOf(rules);
  // Eigene Regelsets (auf diesem Gerät gespeichert).
  const [own, setOwn] = useState<OwnRules[]>(loadOwnRules);
  const mine = preset ? null : ownRulesOf(rules, own);
  const [naming, setNaming] = useState<null | { mode: 'neu' | 'umbenennen'; name: string }>(null);
  const keep = { winChancePlayers: rules.winChancePlayers ?? [], tipsPlayers: rules.tipsPlayers ?? [] };
  const store = (list: OwnRules[]) => {
    setOwn(list);
    saveOwnRules(list);
  };
  const set = <K extends keyof RuleSet>(key: K, value: RuleSet[K]) => onChange({ ...rules, [key]: value });
  const check = (key: keyof RuleSet, label: string, disabled = false, note?: string) => (
    <label className={`check${disabled ? ' off' : ''}`}>
      <input type="checkbox" checked={rules[key] as boolean} disabled={disabled} onChange={(e) => set(key, e.target.checked as never)} />
      <span>
        {label}
        {note && <span className="small"> {note}</span>}
      </span>
    </label>
  );
  const pflicht: 'aus' | PflichtsoloMode = rules.pflichtsolo ? rules.pflichtsoloMode : 'aus';
  const errors = ruleErrors(rules);
  const activeLevels = rules.maxSchwein ? SCHWEIN_LEVELS.slice(0, SCHWEIN_LEVELS.indexOf(rules.maxSchwein) + 1) : [];

  return (
    <div className="rules">
      <label className="field">
        Vorlage
        <select
          value={preset ?? (mine ? `own-${mine.n}` : 'eigene')}
          onChange={(e) => {
            const p = PRESETS.find((x) => x.id === e.target.value);
            const o = own.find((x) => `own-${x.n}` === e.target.value);
            const src = p?.rules ?? o?.rules;
            if (src) onChange({ ...(JSON.parse(JSON.stringify(src)) as RuleSet), ...keep });
            setNaming(null);
          }}
        >
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {own.length > 0 && (
            <optgroup label="Meine Regeln">
              {own.map((o) => (
                <option key={o.n} value={`own-${o.n}`}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          )}
          {!preset && !mine && <option value="eigene">Abgewandelt (nicht gespeichert)</option>}
        </select>
      </label>
      <p className="small">
        {preset
          ? PRESETS.find((p) => p.id === preset)!.text
          : mine
            ? `Dein gespeichertes Regelset Nr. ${mine.n}. Andere sehen es online als „… Hausregeln ${mine.n}“.`
            : 'Abgewandelt. Speichere es als eigenes Regelset oder wähle eine Vorlage, um zu ihr zurückzukehren.'}
      </p>
      {naming ? (
        <div className="row own-rules">
          <input
            type="text"
            maxLength={40}
            autoFocus
            aria-label="Name des Regelsets"
            value={naming.name}
            onChange={(e) => setNaming({ ...naming, name: e.target.value })}
          />
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (naming.mode === 'neu') store(addOwnRules(own, naming.name, rules));
              else if (mine) store(own.map((x) => (x.n === mine.n ? { ...x, name: naming.name.trim().slice(0, 40) || x.name } : x)));
              setNaming(null);
            }}
          >
            Speichern
          </button>
          <button type="button" onClick={() => setNaming(null)}>
            Abbrechen
          </button>
        </div>
      ) : (
        <div className="row own-rules">
          {!mine && errors.length === 0 && (
            <button type="button" onClick={() => setNaming({ mode: 'neu', name: `Meine Hausregeln ${Math.max(0, ...own.map((x) => x.n)) + 1}` })}>
              Als eigene Regeln speichern
            </button>
          )}
          {mine && (
            <>
              <button type="button" onClick={() => setNaming({ mode: 'umbenennen', name: mine.name })}>
                Umbenennen
              </button>
              <button type="button" onClick={() => store(own.filter((x) => x.n !== mine.n))}>
                Löschen
              </button>
            </>
          )}
        </div>
      )}
      <label className="field">
        Pflichtsolo
        <select
          value={pflicht}
          onChange={(e) => {
            const v = e.target.value as typeof pflicht;
            onChange(v === 'aus' ? { ...rules, pflichtsolo: false } : { ...rules, pflichtsolo: true, pflichtsoloMode: v });
          }}
        >
          {(Object.keys(PFLICHT_LABEL) as (keyof typeof PFLICHT_LABEL)[]).map((k) => (
            <option key={k} value={k}>
              {PFLICHT_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      {pflicht === 'strafpunkte' && (
        <label className="field">
          Strafpunkte je gespielter Runde
          <input
            type="number"
            min={0}
            max={10}
            value={rules.pflichtsoloPenaltyPerRound}
            onChange={(e) => set('pflichtsoloPenaltyPerRound', Math.max(0, Math.min(10, Math.round(Number(e.target.value) || 0))))}
          />
        </label>
      )}

      <details className="rule-details">
        <summary>Regeln anpassen</summary>

        <fieldset>
          <legend>Karten und Dulle</legend>
          {check('withNines', 'Mit Neunen', false, rules.withNines ? '(12 Karten je Spieler)' : '(10 Karten je Spieler)')}
          {check('secondDulleBeatsFirst', 'Zweite Dulle (Herz 10) sticht die erste')}
          {check('dulleExceptLastTrick', 'außer im letzten Stich', !rules.secondDulleBeatsFirst)}
        </fieldset>

        <fieldset>
          <legend>Schweine</legend>
          <p className="small">Wer beide Exemplare einer Karte hat, hat das Schwein: die Karte wird höchster Trumpf. Karten, die erst durch eine Armut zusammenkommen, werden nicht zum Schwein.</p>
          <label className="field">
            Erlaubt bis
            <select value={rules.maxSchwein ?? 'aus'} onChange={(e) => set('maxSchwein', e.target.value === 'aus' ? null : (e.target.value as RuleSet['maxSchwein']))}>
              <option value="aus">ohne Schweine</option>
              {SCHWEIN_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {SCHWEIN_LABEL[l]}
                </option>
              ))}
            </select>
          </label>
          {activeLevels.map((l) => (
            <label key={l} className="field indent">
              {SCHWEIN_LABEL[l]}
              <select value={rules.schweinRanks[l]} onChange={(e) => {
                  // Werte tauschen, damit jede Stufe eine eigene Karte behält.
                  const r = e.target.value as Rank;
                  const other = SCHWEIN_LEVELS.find((x) => x !== l && rules.schweinRanks[x] === r);
                  set('schweinRanks', { ...rules.schweinRanks, [l]: r, ...(other ? { [other]: rules.schweinRanks[l] } : {}) });
                }}>
                {SCHWEIN_RANKS.map((r) => (
                  <option key={r} value={r} disabled={r === '9' && !rules.withNines}>
                    beide {RANK_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {activeLevels.length > 1 && check('schweineStacked', 'Stufen bauen aufeinander auf', false, '(z. B. Superschwein nur, wenn es ein Schwein gibt)')}
          {activeLevels.length > 1 && (
            <p className="small indent">
              Eine höhere Stufe gilt erst, wenn ihr Besitzer mit der ersten seiner beiden Karten das erste Schwein der Stufe darunter im selben Stich absticht (nicht das zweite). Legt er sie anders, bleiben beide normale Karo-Karten.
            </p>
          )}
        </fieldset>

        <fieldset>
          <legend>Ansagen</legend>
          {check('announcementsDouble', 'Re und Kontra verdoppeln den Spielwert')}
          {check('onePointPerAnnouncement', 'Re und Kontra zählen je 1 Punkt statt 2', rules.announcementsDouble)}
        </fieldset>

        <fieldset>
          <legend>Sonderpunkte</legend>
          {(Object.keys(SPECIAL_LABEL) as SpecialKey[]).map((k) => (
            <label key={k} className="field">
              <span>{SPECIAL_LABEL[k]}</span>
              <select value={rules.specials[k]} onChange={(e) => set('specials', { ...rules.specials, [k]: e.target.value as SpecialScope })}>
                {(Object.keys(SCOPE_LABEL) as SpecialScope[]).map((s) => (
                  <option key={s} value={s}>
                    {SCOPE_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>Vorbehalte</legend>
          {check('hochzeit', 'Hochzeit', false, '(beide Kreuz Damen)')}
          {check('armut3', 'Armut mit höchstens 3 Trümpfen')}
          {check('armutShowTrumpBack', 'Anzeigen, ob mit oder ohne Trumpf zurückgegeben wurde', !rules.armut3 && !rules.armut4)}
          {check('armutFill', 'Armut auf 3 Karten auffüllen', !rules.armut3, '(sonst gehen nur die Trümpfe weiter, und genauso viele kommen zurück)')}
          {check('armut4', 'Armut mit 4 Trümpfen', false, '(mindestens einer Karo Ass oder niedriger, Schweine zählen dabei nicht; mindestens ein Trumpf kommt zurück)')}
          {check('schmeissenVolle', 'Schmeißen bei 7 Vollen', false, '(Asse und Zehnen)')}
          {check('schmeissenNeunen', 'Schmeißen bei 5 Neunen', !rules.withNines)}
          {check('schmeissenNichtsUeberHerzBube', 'Schmeißen, wenn kein Trumpf höher als Herz Bube')}
        </fieldset>

        <fieldset>
          <legend>Falsch bedienen</legend>
          <label className="check">
            <input type="checkbox" checked={!!rules.revoke} onChange={(e) => onChange(withRevoke(rules, e.target.checked))} />
            <span>
              Falsch bedienen erlaubt
              <span className="small">
                {' '}
                (die Bedienpflicht wird nicht erzwungen. Wer es bemerkt, ruft „Falsch bedient!“ und nennt Spieler und Farbe, die der Karte oder die des Stichs; das geht bis
                zum Ende der Abrechnung. Wer zu Unrecht ruft, bekommt −3, die anderen je +1, und kann in diesem Spiel nicht mehr rufen. Computer bedienen nie falsch;
                Geübt bemerkt es in der Hälfte der Fälle, Könner immer.)
              </span>
            </span>
          </label>
          <label className={`field${rules.revoke ? '' : ' off'}`}>
            <span>Strafe für den Erwischten</span>
            <select value={rules.revokePenalty ?? 'verloren'} disabled={!rules.revoke} onChange={(e) => onChange(withRevoke(rules, true, e.target.value as NonNullable<RuleSet['revokePenalty']>))}>
              {(Object.keys(REVOKE_PENALTY_LABEL) as (keyof typeof REVOKE_PENALTY_LABEL)[]).map((k) => (
                <option key={k} value={k}>
                  {REVOKE_PENALTY_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        <fieldset>
          <legend>Anzeige am Tisch</legend>
          {check('showTrickCount', 'Anzahl der gewonnenen Stiche anzeigen')}
          {check('bock', 'Bockrunden', false, '(nach verlorenem Solo, 120:120 oder Re und Kontra im selben Spiel zählt eine Runde doppelt)')}
          {check('undoAllowed', 'Gegen Computer die letzte eigene Karte zurücknehmen', false, '(solange der Stich nicht voll ist)')}
          {check('showLiveEyes', 'Gesammelte Punkte im laufenden Spiel anzeigen', false, '(sonst erst in der Abrechnung)')}
        </fieldset>

        <fieldset>
          <legend>Erlaubte Soli</legend>
          <div className="soli-grid">
            {SOLO_KINDS.map((k) => {
              const off = k === 'neunen' && !rules.withNines;
              return (
                <label key={k} className={`check${off ? ' off' : ''}`}>
                  <input type="checkbox" checked={rules.soli[k]} disabled={off} onChange={(e) => set('soli', { ...rules.soli, [k]: e.target.checked })} />
                  <span>{SOLO_LABEL[k]}</span>
                </label>
              );
            })}
          </div>
          <div className="row">
            <button type="button" className="small-btn" onClick={() => set('soli', Object.fromEntries(SOLO_KINDS.map((k) => [k, true])) as RuleSet['soli'])}>
              alle
            </button>
            <button type="button" className="small-btn" onClick={() => set('soli', Object.fromEntries(SOLO_KINDS.map((k) => [k, false])) as RuleSet['soli'])}>
              keine
            </button>
          </div>
        </fieldset>
      </details>

      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
