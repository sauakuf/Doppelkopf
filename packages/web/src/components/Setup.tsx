import { useContext, useState } from 'react';
import { type BotLevel, BOT_LEVELS, type BotStyle, BOT_STYLES, PLAYER_COUNT_RANGE, type RuleSet } from '@doppelkopf/engine';
import { RulesEditor } from './RulesEditor';
import { PRESETS, ruleErrors, sanitizeRules } from '../rules';
import { CIRCLES } from '../more-rounds';
import { LobbyModeCtx } from './LobbyMode';
import { Dialog } from './Dialog';
import { Check, Select, labelled, setAt } from './Field';
import { loadArchive } from '../persist';
import type { RoundOptions } from '../useTable';
import { formatPoints } from '../points';
import { readJson, writeJson } from '../storage';

export const LEVEL_LABEL: Record<BotLevel, string> = {
  random: 'Random',
  'random+': 'Random+',
  leicht: 'Einsteiger',
  mittel: 'Geübt',
  schwer: 'Könner',
  profi: 'Meister',
  gott: 'Halbgott',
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

const STYLE_LABEL: Record<BotStyle, string> = { normal: 'Normal', ansager: 'Ansager', vorsichtig: 'Vorsichtig' };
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
            <b>{STYLE_LABEL[s]}:</b> {STYLE_TEXT[s]} (nur bei Geübt, Könner und Meister)
          </li>
        ))}
      </ul>
    </details>
  );
}

export function LevelSelect({ level, levels = BOT_LEVELS, onChange }: { level: BotLevel; levels?: readonly BotLevel[]; onChange: (l: BotLevel) => void }) {
  return <Select value={level} options={labelled(levels, LEVEL_LABEL)} onChange={onChange} />;
}

export function StyleSelect({ style, label, onChange }: { style: BotStyle; label: string; onChange: (s: BotStyle) => void }) {
  return <Select aria-label={label} value={style} options={labelled(BOT_STYLES, STYLE_LABEL)} onChange={onChange} />;
}

const SEAT_CHOICES: readonly number[] = [4, 5, 6, 7];

/** Wer aussetzt, in einem Satz (ab 5 am Tisch). */
export const sitOutRule = (seats: number): string =>
  `Vier spielen, reihum ${seats === 5 ? 'setzt der Geber' : `setzen der Geber und ${seats === 6 ? 'der Spieler' : 'die zwei Spieler'} rechts von ihm`} aus.`;

/** Auswahl „Spieler am Tisch“ (4–7), gemeinsam für neue Runde und Online-Warteraum. `min`: so viele Menschen sitzen schon da. */
export function SeatsField({ seats, min = 1, onChange }: { seats: number; min?: number; onChange: (n: number) => void }) {
  return (
    <>
      <label className="field">
        Spieler am Tisch
        <Select value={seats} options={SEAT_CHOICES.filter((n) => n >= min).map((n) => [n, String(n)])} onChange={onChange} />
      </label>
      {seats > 4 && <p className="field-note">{sitOutRule(seats)} Das wandert mit dem Geben weiter.</p>}
    </>
  );
}

/** Rundenzahl in Schritten der Tischgröße (zu viert 4, 8, 12 …), damit jeder gleich oft gibt. `value` zählt Umläufe. */
export function RoundsField({ value, seats, onChange }: { value: number; seats: number; onChange: (circles: number) => void }) {
  // Im Turnier heißt Runde etwas anderes: alle Spiele an einem Tisch.
  const turnier = useContext(LobbyModeCtx)?.turnier;
  return (
    <>
      <label className="field">
        {turnier ? 'Spiele je Runde' : 'Runden'}
        <Select value={value} options={CIRCLES.map((n) => [n, String(n * seats)])} onChange={onChange} />
      </label>
      {seats > 4 && <p className="field-note">In {seats}er-Schritten, damit jeder gleich oft gibt.</p>}
    </>
  );
}

const SETUP_KEY = 'doppelkopf.setup.v1';
/** Höchstens so viele Computer sitzen am Tisch. */
const BOTS_MAX = PLAYER_COUNT_RANGE.max - 1;
/** `rounds` zählt Umläufe. */
type SetupChoice = { seats: number; rounds: number; levels: BotLevel[]; styles: BotStyle[]; rules: RuleSet };
/** Zuletzt gewählte Einstellungen eines neuen Spiels. */
export function loadChoice(): SetupChoice {
  const d: SetupChoice = { seats: 4, rounds: 4, levels: Array<BotLevel>(BOTS_MAX).fill('mittel'), styles: Array<BotStyle>(BOTS_MAX).fill('normal'), rules: structuredClone(PRESETS[0]!.rules) };
  const r = readJson<Partial<SetupChoice> & { pflichtsolo?: string }>(SETUP_KEY) ?? {};
  // „profi2“ gibt es nicht mehr: alte Auswahl wird zu Profi.
  if (Array.isArray(r.levels)) r.levels = r.levels.map((l) => ((l as string) === 'profi2' ? 'profi' : l));
  let rules = r.rules ? sanitizeRules(r.rules) : d.rules;
  // Ältere Speicherstände kannten nur die Pflichtsolo-Wahl.
  if (!r.rules && (r.pflichtsolo === 'strafpunkte' || r.pflichtsolo === 'vorfuehrung')) rules = { ...rules, pflichtsolo: true, pflichtsoloMode: r.pflichtsolo };
  // Ältere Speicherstände haben nur drei Computer: Die übrigen bekommen die Standardwerte.
  const pad = <T,>(own: unknown, ok: readonly T[], std: T[]): T[] => (Array.isArray(own) && own.length >= 3 && own.every((x) => ok.includes(x as T)) ? std.map((x, i) => (own[i] as T | undefined) ?? x) : std);
  return {
    seats: SEAT_CHOICES.includes(r.seats ?? 0) ? r.seats! : d.seats,
    rounds: CIRCLES.includes(r.rounds ?? 0) ? r.rounds! : d.rounds,
    levels: pad(r.levels, BOT_LEVELS, d.levels),
    styles: pad(r.styles, BOT_STYLES, d.styles),
    rules,
  };
}

/** Am Tisch geänderte Stärke (`player` ab 1, -1 = alle Computer) auch für die nächste neue Runde merken. */
export function rememberLevel(player: number, level: BotLevel): void {
  const c = loadChoice();
  writeJson(SETUP_KEY, { ...c, levels: player === -1 ? c.levels.map(() => level) : setAt(c.levels, player - 1, level) });
}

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
