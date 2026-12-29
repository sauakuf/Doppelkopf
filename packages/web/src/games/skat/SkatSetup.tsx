import { useState } from 'react';
import {
  type BauernBotLevel,
  type BauernRules,
  type BockTrigger,
  type RuleSet,
  type SkatBotLevel,
  type SkatVariant,
  BAUERN_BOT_LEVELS,
  BAUERN_RULES,
  BOCK_TRIGGERS,
  ISKO_RULES,
  KNEIPE_RULES,
  SKAT_BOT_LEVELS,
  tablePlaces,
} from '@doppelkopf/skat-engine';
import { BroadHead } from '../../components/BroadHead';
import { BotPicks, spreadCommon } from '../../components/BotPicks';
import { Dialog } from '../../components/Dialog';
import { RematchCheck } from '../../components/Rematch';
import { RuleSetBar } from '../../components/RuleSetBar';
import { Check, Select, labelled, setAt } from '../../components/Field';
import { useBroad } from '../../hooks';
import { readJson, writeJson } from '../../storage';
import { WinLimit, WinLimitReference } from './WinLimit';
import { BAUERN_GAMES, BOT_NAMES, type SkatTableOptions } from './skat-table';
import { sanitizeBauernRules } from './bauern-online';
import { sanitizeSkatLevel, sanitizeSkatRules } from './skat-online';

/** Tischformen zur Auswahl. */
const SKAT_VARIANTS: { id: SkatVariant; name: string; text: string }[] = [
  { id: 'normal', name: 'Zu dritt', text: 'Normales Skat mit 32 Karten.' },
  {
    id: 'fuenf-geber-setzt-aus',
    name: 'Zu fünft, Geber setzt aus',
    text: 'Mit Voll (13, über Kreuz) und Leer (8, unter Karo), 48 Karten. Vier spielen mit je 11 Karten, 4 liegen im Skat.',
  },
  {
    id: 'fuenf-alle-spielen',
    name: 'Zu fünft, alle spielen',
    text: 'Mit Voll und Leer, 48 Karten. Alle fünf spielen mit je 9 Karten, 3 liegen im Skat.',
  },
];
const VARIANT_IDS = SKAT_VARIANTS.map((v) => v.id);

export const SKAT_LEVEL_LABEL: Record<SkatBotLevel, string> = { random: 'Zufall', leicht: 'Einsteiger', geuebt: 'Geübt', mittel: 'Könner', schwer: 'Meister', profi: 'Großmeister', gott: 'Gott' };
export const SKAT_LEVEL_TEXT: Record<SkatBotLevel, string> = {
  random: 'legt irgendeine erlaubte Karte',
  leicht: 'reizt nach Gefühl und spielt nach Faustregeln',
  geuebt: 'denkt beim Ausspielen kurz an eine mögliche Kartenverteilung (zu fünft an vier)',
  mittel: 'probiert viele mögliche Kartenverteilungen durch',
  schwer: 'reizt nach Gewinnchance, probiert vor dem Drücken viele mögliche Gegnerblätter durch und rechnet das Endspiel genau aus (zu fünft reizt er vorsichtiger als der Großmeister und rechnet einfacher)',
  profi: 'reizt nach Gewinnchance, rechnet ab der ersten Karte ganze Spiele durch und schließt aus dem Reizen auf die Karten der anderen (Ramsch wie Meister)',
  gott: 'schummelt: kennt alle Karten und den Skat (bei Ramsch und zu fünft mit einfacheren Probespielen)',
};
export const BAUERN_LEVEL_LABEL: Record<BauernBotLevel, string> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer', profi: 'Profi' };

const BOCK_LABEL: Record<BockTrigger, string> = {
  'kontra-verloren': 'verlorenes Kontra-Spiel',
  re: 'Re gesagt',
  sechzig: '60:60',
  schneider: 'Schneider',
  schwarz: 'Schwarz',
  'grand-hand': 'Grand Hand',
  ueberreizt: 'überreizt',
};

const PRESETS: { id: string; name: string; text: string; rules: RuleSet }[] = [
  { id: 'isko', name: 'Turnier (ISkO)', text: 'Internationale Skatordnung: Seeger-Fabian, kein Ramsch, kein Kontra.', rules: ISKO_RULES },
  { id: 'kneipe', name: 'Kneipe', text: 'Mit Ramsch, Kontra/Re und Bockrunden.', rules: KNEIPE_RULES },
];

const SETUP_KEY = 'skat.setup.v1';
export const ROUND_CHOICES: readonly number[] = [2, 4, 8, 12];
export function loadSetup(): SkatTableOptions {
  const d: SkatTableOptions = { rules: ISKO_RULES, rounds: 4, levels: ['mittel', 'mittel', 'mittel', 'mittel'], variant: 'normal' };
  const r = readJson<Partial<SkatTableOptions>>(SETUP_KEY) ?? {};
  return {
    rules: { ...ISKO_RULES, ...(r.rules ?? {}), bockTriggers: { ...ISKO_RULES.bockTriggers, ...(r.rules?.bockTriggers ?? {}) } },
    rounds: ROUND_CHOICES.includes(r.rounds ?? 0) ? r.rounds! : d.rounds,
    levels: d.levels.map((_, i) => sanitizeSkatLevel(Array.isArray(r.levels) ? (r.levels[i] ?? r.levels[0]) : undefined)),
    variant: VARIANT_IDS.includes(r.variant as SkatVariant) ? r.variant : 'normal',
  };
}

/** Am Tisch geänderte Stärke (Tischspieler `player`, ab 1) auch für die nächste neue Liste merken. */
export function rememberSkatLevel(player: number, level: SkatBotLevel): void {
  const o = loadSetup();
  writeJson(SETUP_KEY, { ...o, levels: setAt(o.levels, player - 1, level) });
}

/** Auswahl der Tischform (neue Liste und Online-Warteraum). */
export function VariantChoice({ variant = 'normal', onChange }: { variant?: SkatVariant; onChange: (v: SkatVariant) => void }) {
  return (
    <div className="choices" role="group" aria-label="Tisch">
      {SKAT_VARIANTS.map((v) => (
        <button key={v.id} type="button" className="choice" aria-pressed={variant === v.id} onClick={() => onChange(v.id)}>
          <b>{v.name}</b>
          <span className="small">{v.text}</span>
        </button>
      ))}
    </div>
  );
}

/** Runden je Liste, mit der Zahl der Spiele bei `seats` Teilnehmern. */
export function RoundsField({ rounds, seats, onChange }: { rounds: number; seats: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      Runden
      <Select value={rounds} options={ROUND_CHOICES.map((n) => [n, `${n} (${n * seats} Spiele)`])} onChange={onChange} />
    </label>
  );
}

export function SkatLevelSelect({ level, onChange }: { level: SkatBotLevel; onChange: (l: SkatBotLevel) => void }) {
  return <Select value={level} options={labelled(SKAT_BOT_LEVELS, SKAT_LEVEL_LABEL, SKAT_LEVEL_TEXT)} onChange={onChange} />;
}

export function SkatRulesEditor({ rules, onChange, variant = 'normal' }: { variant?: SkatVariant; rules: RuleSet; onChange: (r: RuleSet) => void }) {
  const set = (p: Partial<RuleSet>) => onChange({ ...rules, ...p });
  // Die Revanche und die Regeln nur für Skat zu fünft gehören zu keiner Vorlage und bleiben beim Umschalten stehen.
  const five = { ...(rules.rematch ? { rematch: true } : {}), partner: rules.partner, soloWinAt: rules.soloWinAt ?? ISKO_RULES.soloWinAt!, partnerWinAt: rules.partnerWinAt ?? ISKO_RULES.partnerWinAt! };
  const seeger = rules.scoring === 'seeger-fabian';
  const preset = PRESETS.find((p) => JSON.stringify({ ...p.rules, ...five }) === JSON.stringify({ ...rules, ...five }));
  return (
    <div className="rule-form">
      <div className="rules-main">
        <div className="choices" role="group" aria-label="Regelvorlage">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className="choice" aria-pressed={preset?.id === p.id} onClick={() => onChange({ ...structuredClone(p.rules), ...five })}>
              <b>{p.name}</b>
              <span className="small">{p.text}</span>
            </button>
          ))}
        </div>
        <RuleSetBar game="skat" rules={rules} clean={sanitizeSkatRules} onApply={onChange} />
        <label className="field">
          Wertung
          <Select value={rules.scoring} options={[['seeger-fabian', 'Seeger-Fabian (±50, Gegenspieler-Prämie)'], ['einfach', 'Nur Spielwert']]} onChange={(scoring) => set({ scoring })} />
        </label>
      </div>
      {variant === 'fuenf-alle-spielen' && (
        <div className="rule-five">
          <h4 className="sub">Partner</h4>
          <Check hint="Alleinspieler darf ein Ass rufen, dessen Besitzer heimlich mit ihm spielt; sonst einer gegen vier" checked={rules.partner} onChange={(v) => set({ partner: v })}>Mit Partner</Check>
          <h4 className="sub">Ab wann ist gewonnen?</h4>
          <WinLimit kind="solo" limit={five.soloWinAt} seeger={seeger} onChange={(soloWinAt) => set({ soloWinAt })} />
          {rules.partner && <WinLimit kind="partner" limit={five.partnerWinAt} seeger={seeger} onChange={(partnerWinAt) => set({ partnerWinAt })} />}
          <WinLimitReference seeger={seeger} />
        </div>
      )}
      <div className="rule-cols">
        <div className="rule-group">
          <h4 className="sub">Ramsch</h4>
          <Check hint="sonst neu geben" checked={rules.ramsch} onChange={(v) => set({ ramsch: v })}>Ramsch, wenn alle passen</Check>
          <Check hint="Skat aufnehmen und zwei Karten weiterschieben, jedes Schieben verdoppelt" checked={rules.schieberamsch} disabled={!rules.ramsch} onChange={(v) => set({ schieberamsch: v })}>Schieberamsch</Check>
          <Check checked={rules.schiebenBuben} disabled={!rules.ramsch || !rules.schieberamsch} onChange={(v) => set({ schiebenBuben: v })}>Buben dürfen geschoben werden</Check>
          <Check hint="wer keinen Stich macht" checked={rules.ramschJungfrau} disabled={!rules.ramsch} onChange={(v) => set({ ramschJungfrau: v })}>Jungfrau verdoppelt</Check>
          <Check hint="alle Stiche: alle Augen als Pluspunkte" checked={rules.ramschDurchmarsch} disabled={!rules.ramsch} onChange={(v) => set({ ramschDurchmarsch: v })}>Durchmarsch</Check>
        </div>
        <div className="rule-group">
          <h4 className="sub">Kontra und Re</h4>
          <Check checked={rules.kontra} onChange={(v) => set({ kontra: v })}>Kontra/Re erlaubt</Check>
          {rules.kontra && (
            <>
              <label className="field">
                Wer darf Kontra sagen?
                <Select value={rules.kontraWho} options={[['gereizt', 'Nur wer mitgereizt hat (mindestens 18, zu fünft 16)'], ['alle', 'Jeder Gegenspieler']]} onChange={(kontraWho) => set({ kontraWho })} />
              </label>
              <label className="field">
                Bis wann?
                <Select value={rules.kontraUntil} options={[['erste-karte', 'Bis zur ersten Karte'], ['eigene-karte', 'Bis zur eigenen ersten Karte']]} onChange={(kontraUntil) => set({ kontraUntil })} />
              </label>
              <label className="field">
                Stufen
                <Select value={rules.kontraMax} options={[['re', 'Kontra und Re'], ['hirsch', 'Auch Bock und Hirsch']]} onChange={(kontraMax) => set({ kontraMax })} />
              </label>
            </>
          )}
        </div>
        <div className="rule-group">
          <h4 className="sub">Bockrunden</h4>
          <Check hint="jeder gibt einmal, alles zählt doppelt" checked={rules.bock} onChange={(v) => set({ bock: v })}>Bockrunden</Check>
          {rules.bock && (
            <>
              <p className="small">Eine Bockrunde gibt es nach:</p>
              {BOCK_TRIGGERS.map((t) => (
                <Check key={t} checked={rules.bockTriggers[t]} onChange={(v) => set({ bockTriggers: { ...rules.bockTriggers, [t]: v } })}>{BOCK_LABEL[t]}</Check>
              ))}
              <label className="field">
                Mehrere Bockrunden
                <Select value={rules.bockStacking} options={[['nacheinander', 'nacheinander spielen'], ['gleichzeitig', 'gleichzeitig zählen (×4, ×8 …)']]} onChange={(bockStacking) => set({ bockStacking })} />
              </label>
              <Check checked={rules.ramschAfterBock} disabled={!rules.ramsch} onChange={(v) => set({ ramschAfterBock: v })}>Nach jeder Bockrunde eine Ramschrunde</Check>
            </>
          )}
        </div>
        <div className="rule-group">
          <h4 className="sub">Revanche</h4>
          <RematchCheck checked={rules.rematch} more="Mit Computern am Tisch zählt eine solche Liste nicht für die Rangliste, weil ihr die Karten dann schon kennt" onChange={(rematch) => set({ rematch })} />
        </div>
      </div>
    </div>
  );
}

export function SkatSetup({ onStart, onCancel }: { onStart: (o: SkatTableOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadSetup);
  const places = tablePlaces(o.variant ?? 'normal');
  const broad = useBroad();
  const ends = <p className="small">Die laufende Liste wird dabei beendet.</p>;
  return (
    <Dialog title="Neue Skatliste" wide={broad && 'broad'} onClose={onCancel}>
      <form
        className="wide-form"
        onSubmit={(e) => {
          e.preventDefault();
          writeJson(SETUP_KEY, o);
          onStart(o);
        }}
      >
        <VariantChoice variant={o.variant} onChange={(variant) => setO({ ...o, variant, levels: spreadCommon(o.levels, places - 1) })} />
        <section>
          <BroadHead>Tisch</BroadHead>
          <p>
            {places === 3 ? 'Du spielst zu dritt gegen zwei Computer.' : 'Ihr seid zu fünft: du und vier Computer.'} Eine Runde heißt: jeder gibt einmal.
          </p>
          <RoundsField rounds={o.rounds} seats={places} onChange={(rounds) => setO({ ...o, rounds })} />
        </section>
        <section>
          <h3 className="sub">Computergegner</h3>
          <BotPicks names={BOT_NAMES.slice(0, places - 1)} level={{ values: o.levels, options: labelled(SKAT_BOT_LEVELS, SKAT_LEVEL_LABEL, SKAT_LEVEL_TEXT), onChange: (levels) => setO({ ...o, levels }) }} />
          <details className="levels-help">
            <summary>Was bedeuten die Stärken?</summary>
            <ul className="small levels">
              {SKAT_BOT_LEVELS.map((b) => (
                <li key={b}>
                  <b>{SKAT_LEVEL_LABEL[b]}:</b> {SKAT_LEVEL_TEXT[b]}
                </li>
              ))}
            </ul>
          </details>
        </section>
        <h3 className="sub rules-head">Regeln</h3>
        <SkatRulesEditor variant={o.variant} rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
        {!broad && ends}
        <div className="row end sticky-foot">
          {broad && ends}
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit">
            Mischen und geben
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export interface BauernOptions {
  rules: BauernRules;
  level: BauernBotLevel;
  games: number;
}
const BAUERN_SETUP_KEY = 'skat.bauern.setup.v1';
export function loadBauernSetup(): BauernOptions {
  const d: BauernOptions = { rules: BAUERN_RULES, level: 'mittel', games: 10 };
  const r = readJson<Partial<BauernOptions>>(BAUERN_SETUP_KEY) ?? {};
  return {
    rules: { ...BAUERN_RULES, ...(r.rules ?? {}) },
    level: BAUERN_BOT_LEVELS.includes(r.level as BauernBotLevel) ? r.level! : d.level,
    games: (BAUERN_GAMES as readonly number[]).includes(r.games ?? -1) ? r.games! : d.games,
  };
}

/** Am Tisch geänderte Stärke auch für die nächste neue Partie merken. */
export const rememberBauernLevel = (level: BauernBotLevel): void => writeJson(BAUERN_SETUP_KEY, { ...loadBauernSetup(), level });

/** Spiele je Partie (Setup und Online-Warteraum). */
export function BauernGamesField({ games, onChange }: { games: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      Spiele
      <Select value={games} options={BAUERN_GAMES.map((n) => [n, n === 0 ? 'ohne Ende' : String(n)])} onChange={onChange} />
    </label>
  );
}

/** Regeln von Bauernskat (Setup und Online-Warteraum). */
export function BauernRulesEditor({ rules, onChange }: { rules: BauernRules; onChange: (r: BauernRules) => void }) {
  const set = (p: Partial<BauernRules>) => onChange({ ...rules, ...p });
  return (
    <div className="rule-form">
      <div className="rules-main">
        <RuleSetBar game="bauernskat" rules={rules} clean={sanitizeBauernRules} onApply={onChange} />
        <label className="field">
          Wertung
          <Select value={rules.scoring} options={[['spielwert', 'Spielwert wie beim Skat'], ['einfach', 'Einfach (2, 3 oder 4 Punkte)']]} onChange={(scoring) => set({ scoring })} />
        </label>
        <Check checked={rules.kontra} onChange={(v) => set({ kontra: v })}>Kontra und Re</Check>
        <Check checked={rules.nullspiel} onChange={(v) => set({ nullspiel: v })}>Null als Ansage</Check>
        <Check hint="dann sagt der Geber an" checked={rules.passen} onChange={(v) => set({ passen: v, ramsch: v && rules.ramsch })}>Passen erlaubt</Check>
        <Check checked={rules.ramsch} disabled={!rules.passen} onChange={(v) => set({ ramsch: v })}>Ramsch, wenn beide passen</Check>
        <RematchCheck checked={rules.rematch} who="diesmal mit der Auslage des anderen" onChange={(rematch) => set({ rematch })} />
      </div>
    </div>
  );
}

export function BauernSetup({ onStart, onCancel }: { onStart: (o: BauernOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadBauernSetup);
  const broad = useBroad();
  return (
    <Dialog title="Neue Partie Bauernskat" wide={broad && 'broad'} onClose={onCancel}>
      <form
        className="wide-form"
        onSubmit={(e) => {
          e.preventDefault();
          writeJson(BAUERN_SETUP_KEY, o);
          onStart(o);
        }}
      >
        <p>Du spielst zu zweit gegen den Computer. Jeder hat acht Stapel: eine Karte verdeckt, eine offen darauf.</p>
        <section>
          <BroadHead>Tisch</BroadHead>
          <BauernGamesField games={o.games} onChange={(games) => setO({ ...o, games })} />
        </section>
        <section>
          <BroadHead>Computergegner</BroadHead>
          <label className="field">
            Computer
            <Select value={o.level} options={labelled(BAUERN_BOT_LEVELS, BAUERN_LEVEL_LABEL)} onChange={(level) => setO({ ...o, level })} />
          </label>
        </section>
        <h3 className="sub rules-head">Regeln</h3>
        <BauernRulesEditor rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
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
