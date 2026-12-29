import type { ReactNode } from 'react';
import { type PflichtsoloMode, type Rank, type RuleSet, SCHWEIN_LEVELS, SOLO_KINDS } from '@doppelkopf/engine';
import { SOLO_LABEL } from '../labels';
import { Check, Select, labelled } from './Field';
import { PFLICHT_LABEL, PRESETS, REVOKE_PENALTY_LABEL, SCHWEIN_LABEL, SCOPE_LABEL, SPECIAL_LABEL, presetOf, ruleErrors, withBonnSpezial, withHochzeitShift, withRematch, withRevoke } from '../rules';
import { rulesForSet } from '../own-rules';
import { RuleSetBar } from './RuleSetBar';

const RANK_LABEL: Partial<Record<Rank, string>> = { A: 'Karo Ass', '10': 'Karo 10', K: 'Karo König', '9': 'Karo 9' };
const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[];
const SCHWEIN_RANKS: Rank[] = ['A', '10', 'K', '9'];

/** Regelwahl beim Anlegen einer Runde: Vorlage plus aufklappbarer Editor. `children` steht noch vor dem Editor. */
export function RulesEditor({ rules, onChange, children }: { rules: RuleSet; onChange: (r: RuleSet) => void; children?: ReactNode }) {
  const preset = presetOf(rules);
  const errors = ruleErrors(rules);
  /** Andere Regeln übernehmen; wer Gewinnchance und Tipps sieht, bleibt. */
  const use = (r: RuleSet) => onChange({ ...structuredClone(r), winChancePlayers: rules.winChancePlayers ?? [], tipsPlayers: rules.tipsPlayers ?? [] });
  const set = <K extends keyof RuleSet>(key: K, value: RuleSet[K]) => onChange({ ...rules, [key]: value });
  const check = (key: keyof RuleSet, label: string, disabled = false, hint?: string) => (
    <Check checked={rules[key] as boolean} disabled={disabled} hint={hint} onChange={(on) => set(key, on as never)}>
      {label}
    </Check>
  );
  const setAllSoli = (on: boolean) => set('soli', Object.fromEntries(SOLO_KINDS.map((k) => [k, on])) as RuleSet['soli']);
  const pflicht: 'aus' | PflichtsoloMode = rules.pflichtsolo ? rules.pflichtsoloMode : 'aus';
  const activeLevels = rules.maxSchwein ? SCHWEIN_LEVELS.slice(0, SCHWEIN_LEVELS.indexOf(rules.maxSchwein) + 1) : [];

  return (
    <div className="rules rule-form">
      <div className="rules-main">
        <label className="field">
          Vorlage
          <select
            value={preset ?? 'eigene'}
            onChange={(e) => {
              const p = PRESETS.find((x) => x.id === e.target.value);
              if (p) use(p.rules);
            }}
          >
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            {!preset && <option value="eigene">Eigene Regeln</option>}
          </select>
        </label>
        {preset && <p className="small">{PRESETS.find((p) => p.id === preset)!.text}</p>}
        <RuleSetBar game="doppelkopf" rules={rules} clean={(raw) => rulesForSet(raw as RuleSet)} onApply={use} preset={!!preset} invalid={errors.length > 0} />
        <label className="field">
          Pflichtsolo
          <Select value={pflicht} options={labelled(keysOf(PFLICHT_LABEL), PFLICHT_LABEL)} onChange={(v) => onChange(v === 'aus' ? { ...rules, pflichtsolo: false } : { ...rules, pflichtsolo: true, pflichtsoloMode: v })} />
        </label>
        {pflicht === 'strafpunkte' && (
          <label className="field">
            Strafpunkte je Umlauf (jeder gibt einmal)
            <input
              type="number"
              min={0}
              max={10}
              value={rules.pflichtsoloPenaltyPerRound}
              onChange={(e) => set('pflichtsoloPenaltyPerRound', Math.max(0, Math.min(10, Math.round(Number(e.target.value) || 0))))}
            />
          </label>
        )}
        {children}
      </div>

      <details className="rule-details">
        <summary>Regeln anpassen</summary>

        {/* Am Computer stehen die Gruppen nebeneinander, sonst untereinander. */}
        <div className="rule-cols five">
          <div>
            <fieldset>
              <legend>Karten und Dulle</legend>
              {check('withNines', 'Mit Neunen', false, rules.withNines ? '12 Karten je Spieler' : '10 Karten je Spieler')}
              {check('secondDulleBeatsFirst', 'Zweite Dulle (Herz 10) sticht die erste')}
              {check('dulleExceptLastTrick', 'außer im letzten Stich', !rules.secondDulleBeatsFirst)}
            </fieldset>

            <fieldset>
              <legend>Schweine</legend>
              <p className="small">Wer beide Exemplare einer Karte hat, hat das Schwein: die Karte wird höchster Trumpf. Karten, die erst durch eine Armut zusammenkommen, werden nicht zum Schwein.</p>
              <label className="field">
                Erlaubt bis
                <Select<RuleSet['maxSchwein']> value={rules.maxSchwein} options={[[null, 'ohne Schweine'], ...labelled(SCHWEIN_LEVELS, SCHWEIN_LABEL)]} onChange={(l) => set('maxSchwein', l)} />
              </label>
              {activeLevels.map((l) => (
                <label key={l} className="field indent">
                  {SCHWEIN_LABEL[l]}
                  <Select
                    value={rules.schweinRanks[l]}
                    options={SCHWEIN_RANKS.map((r) => [r, `beide ${RANK_LABEL[r]}`, r === '9' && !rules.withNines])}
                    onChange={(r) => {
                      // Werte tauschen, damit jede Stufe eine eigene Karte behält.
                      const other = SCHWEIN_LEVELS.find((x) => x !== l && rules.schweinRanks[x] === r);
                      set('schweinRanks', { ...rules.schweinRanks, [l]: r, ...(other ? { [other]: rules.schweinRanks[l] } : {}) });
                    }}
                  />
                </label>
              ))}
              {activeLevels.length > 1 && check('schweineStacked', 'Stufen bauen aufeinander auf', false, 'z. B. Superschwein nur, wenn es ein Schwein gibt')}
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
          </div>
          <div>
            <fieldset>
              <legend>Sonderpunkte</legend>
              {keysOf(SPECIAL_LABEL).map((k) => (
                <label key={k} className="field">
                  <span>{SPECIAL_LABEL[k]}</span>
                  <Select value={rules.specials[k]} options={labelled(keysOf(SCOPE_LABEL), SCOPE_LABEL)} onChange={(scope) => set('specials', { ...rules.specials, [k]: scope })} />
                </label>
              ))}
            </fieldset>
          </div>
          <div>
            <fieldset>
              <legend>Vorbehalte</legend>
              {check('hochzeit', 'Hochzeit', false, 'beide Kreuz Damen')}
              <Check
                checked={!!rules.hochzeitShiftsFromFirst}
                disabled={!rules.hochzeit}
                onChange={(on) => onChange(withHochzeitShift(rules, on))}
                hint={`wird der Partner im 1., 2. oder 3. Stich gefunden, darf man alles 1, 2 oder 3 Karten später ansagen, Re und Kontra also noch mit ${[1, 2, 3].map((n) => (rules.withNines ? 11 : 9) - n).join(', ').replace(/, (\d+)$/, ' oder $1')} Karten. Sonst gilt die Turnierregel: Der 1. Stich verschiebt nichts, der 2. um 1 Karte, der 3. um 2`}
              >
                Bei Hochzeit verschiebt auch der 1. Findungsstich die Ansagen
              </Check>
              {check('armut3', 'Armut mit höchstens 3 Trümpfen')}
              {check('armutShowTrumpBack', 'Anzeigen, ob mit oder ohne Trumpf zurückgegeben wurde', !rules.armut3 && !rules.armut4)}
              {check('armutFill', 'Armut auf 3 Karten auffüllen', !rules.armut3, 'sonst gehen nur die Trümpfe weiter, und genauso viele kommen zurück')}
              {check('armut4', 'Armut mit 4 Trümpfen', false, 'mindestens einer Karo Ass oder niedriger, Schweine zählen dabei nicht; mindestens ein Trumpf kommt zurück')}
              {check('schmeissenVolle', 'Schmeißen bei 7 Vollen', false, 'Asse und Zehnen')}
              {check('schmeissenNeunen', 'Schmeißen bei 5 Neunen', !rules.withNines)}
              {check('schmeissenNichtsUeberHerzBube', 'Schmeißen, wenn kein Trumpf höher als Herz Bube')}
            </fieldset>
          </div>
          <div>
            <fieldset>
              <legend>Bonn spezial</legend>
              <Check
                checked={!!rules.bonnSpezial}
                onChange={(on) => onChange(withBonnSpezial(rules, on))}
                hint="wer die zweite Pik Dame legt und damit den Stich macht, spielt ab da allein als Re gegen die anderen drei, auch wenn jemand anderes ein Solo spielt. Macht sie keinen Stich, bleiben die Parteien. Ansagen wechseln mit ihrem Spieler die Partei, und für jede Partei zählt die höchste. Abgerechnet wird wie ein Solo."
              >
                Zweite Pik Dame spielt allein, wenn sie einen Stich macht
              </Check>
            </fieldset>

            <fieldset>
              <legend>Revanche</legend>
              <Check
                checked={!!rules.rematch}
                onChange={(on) => onChange(withRematch(rules, on))}
                hint="nach der Runde noch einmal dieselben Karten, jeder mit dem Blatt seines rechten Nachbarn. Alle Mitspieler müssen zustimmen, und die Revanche zählt als nächste Runde. Mit Computern am Tisch zählt ein solches Spiel nicht für die Rangliste, weil ihr die Karten dann schon kennt."
              >
                Revanche mit gleichem Blatt erlauben
              </Check>
            </fieldset>

            <fieldset>
              <legend>Falsch bedienen</legend>
              <Check
                checked={!!rules.revoke}
                onChange={(on) => onChange(withRevoke(rules, on))}
                hint="die Bedienpflicht wird nicht erzwungen. Wer es bemerkt, ruft „Falsch bedient!“ und nennt Spieler und Farbe, die der Karte oder die des Stichs; das geht bis zum Ende der Abrechnung. Wer zu Unrecht ruft, bekommt −3, die anderen je +1, und kann in diesem Spiel nicht mehr rufen. Computer bedienen nie falsch; Geübt bemerkt es in der Hälfte der Fälle, Könner immer."
              >
                Falsch bedienen erlaubt
              </Check>
              <label className={`field${rules.revoke ? '' : ' off'}`}>
                <span>Strafe für den Erwischten</span>
                <Select value={rules.revokePenalty ?? 'verloren'} disabled={!rules.revoke} options={labelled(keysOf(REVOKE_PENALTY_LABEL), REVOKE_PENALTY_LABEL)} onChange={(p) => onChange(withRevoke(rules, true, p))} />
              </label>
            </fieldset>
          </div>
          <div>
            <fieldset>
              <legend>Anzeige am Tisch</legend>
              {check('showTrickCount', 'Anzahl der gewonnenen Stiche anzeigen')}
              {check('bock', 'Bockrunden', false, 'nach verlorenem Solo, 120:120 oder Re und Kontra in derselben Runde zählt ein Umlauf doppelt')}
              {check('undoAllowed', 'Gegen Computer die letzte eigene Karte zurücknehmen', false, 'solange der Stich nicht voll ist')}
              {check('showLiveEyes', 'Gesammelte Punkte im laufenden Spiel anzeigen', false, 'sonst erst in der Abrechnung')}
            </fieldset>
          </div>
        </div>

        <fieldset className="soli">
          <legend>Erlaubte Soli</legend>
          <div className="soli-grid">
            {SOLO_KINDS.map((k) => (
              <Check key={k} checked={rules.soli[k]} disabled={k === 'neunen' && !rules.withNines} onChange={(on) => set('soli', { ...rules.soli, [k]: on })}>
                {SOLO_LABEL[k]}
              </Check>
            ))}
          </div>
          <div className="row">
            <button type="button" className="small-btn" onClick={() => setAllSoli(true)}>
              alle
            </button>
            <button type="button" className="small-btn" onClick={() => setAllSoli(false)}>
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
