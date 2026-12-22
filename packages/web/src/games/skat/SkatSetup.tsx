import { useState } from 'react';
import { WinLimit, WinLimitReference } from './WinLimit';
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
import { Dialog } from '../../components/Dialog';
import { BAUERN_GAMES, BOT_NAMES, type SkatTableOptions } from './skat-table';
import { sanitizeSkatLevel } from './skat-online';

/** Tischformen zur Auswahl. */
export const SKAT_VARIANTS: { id: SkatVariant; name: string; text: string }[] = [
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
const SKAT_LEVEL_TEXT: Record<SkatBotLevel, string> = {
  random: 'legt irgendeine erlaubte Karte',
  leicht: 'reizt nach Gefühl und spielt nach Faustregeln',
  geuebt: 'denkt beim Ausspielen kurz an eine mögliche Kartenverteilung',
  mittel: 'probiert viele mögliche Kartenverteilungen durch',
  schwer: 'reizt nach Gewinnchance, probiert vor dem Drücken viele mögliche Gegnerblätter durch und rechnet das Endspiel genau aus',
  profi: 'reizt nach Gewinnchance, rechnet ab der ersten Karte ganze Spiele durch und schließt aus dem Reizen auf die Karten der anderen (Ramsch und zu fünft wie Meister)',
  gott: 'schummelt: kennt alle Karten und den Skat (bei Ramsch und zu fünft mit einfacheren Probespielen)',
};
export const BAUERN_LEVEL_LABEL: Record<BauernBotLevel, string> = { leicht: 'Leicht', mittel: 'Mittel' };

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
export function loadSetup(): SkatTableOptions {
  const d: SkatTableOptions = { rules: ISKO_RULES, rounds: 4, levels: ['mittel', 'mittel', 'mittel', 'mittel'], variant: 'normal' };
  try {
    const r = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '{}') as Partial<SkatTableOptions>;
    return {
      rules: { ...ISKO_RULES, ...(r.rules ?? {}), bockTriggers: { ...ISKO_RULES.bockTriggers, ...(r.rules?.bockTriggers ?? {}) } },
      rounds: [2, 4, 8, 12].includes(r.rounds ?? 0) ? r.rounds! : d.rounds,
      levels: d.levels.map((_, i) => sanitizeSkatLevel(Array.isArray(r.levels) ? (r.levels[i] ?? r.levels[0]) : undefined)),
      variant: VARIANT_IDS.includes(r.variant as SkatVariant) ? r.variant : 'normal',
    };
  } catch {
    return d;
  }
}

function Check({ label, checked, onChange, disabled, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="small"> ({hint})</span>}
      </span>
    </label>
  );
}

export function SkatRulesEditor({ rules, onChange, variant = 'normal' }: { variant?: SkatVariant; rules: RuleSet; onChange: (r: RuleSet) => void }) {
  const set = (p: Partial<RuleSet>) => onChange({ ...rules, ...p });
  // Die Regeln nur für Skat zu fünft gehören zu keiner Vorlage und bleiben beim Umschalten stehen.
  const five = { partner: rules.partner, soloWinAt: rules.soloWinAt ?? ISKO_RULES.soloWinAt!, partnerWinAt: rules.partnerWinAt ?? ISKO_RULES.partnerWinAt! };
  const seeger = rules.scoring === 'seeger-fabian';
  const preset = PRESETS.find((p) => JSON.stringify({ ...p.rules, ...five }) === JSON.stringify({ ...rules, ...five }));
  return (
    <>
      <div className="choices" role="group" aria-label="Regelvorlage">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className="choice" aria-pressed={preset?.id === p.id} onClick={() => onChange({ ...(JSON.parse(JSON.stringify(p.rules)) as RuleSet), ...five })}>
            <b>{p.name}</b>
            <span className="small">{p.text}</span>
          </button>
        ))}
      </div>
      {!preset && <p className="small">Eigene Regeln (Hausregeln).</p>}
      {variant === 'fuenf-alle-spielen' && (
        <>
          <h4 className="sub">Partner</h4>
          <Check label="Mit Partner" hint="Alleinspieler darf ein Ass rufen, dessen Besitzer heimlich mit ihm spielt; sonst einer gegen vier" checked={rules.partner} onChange={(v) => set({ partner: v })} />
          <h4 className="sub">Ab wann ist gewonnen?</h4>
          <WinLimit kind="solo" limit={five.soloWinAt} seeger={seeger} onChange={(soloWinAt) => set({ soloWinAt })} />
          {rules.partner && <WinLimit kind="partner" limit={five.partnerWinAt} seeger={seeger} onChange={(partnerWinAt) => set({ partnerWinAt })} />}
          <WinLimitReference seeger={seeger} />
        </>
      )}
      <label className="field">
        Wertung
        <select value={rules.scoring} onChange={(e) => set({ scoring: e.target.value as RuleSet['scoring'] })}>
          <option value="seeger-fabian">Seeger-Fabian (±50, Gegenspieler-Prämie)</option>
          <option value="einfach">Nur Spielwert</option>
        </select>
      </label>
      <h4 className="sub">Ramsch</h4>
      <Check label="Ramsch, wenn alle passen" hint="sonst neu geben" checked={rules.ramsch} onChange={(v) => set({ ramsch: v })} />
      <Check label="Schieberamsch" hint="Skat aufnehmen und zwei Karten weiterschieben, jedes Schieben verdoppelt" checked={rules.schieberamsch} disabled={!rules.ramsch} onChange={(v) => set({ schieberamsch: v })} />
      <Check label="Buben dürfen geschoben werden" checked={rules.schiebenBuben} disabled={!rules.ramsch || !rules.schieberamsch} onChange={(v) => set({ schiebenBuben: v })} />
      <Check label="Jungfrau verdoppelt" hint="wer keinen Stich macht" checked={rules.ramschJungfrau} disabled={!rules.ramsch} onChange={(v) => set({ ramschJungfrau: v })} />
       <Check label="Durchmarsch" hint="alle Stiche: alle Augen als Pluspunkte" checked={rules.ramschDurchmarsch} disabled={!rules.ramsch} onChange={(v) => set({ ramschDurchmarsch: v })} />
      <h4 className="sub">Kontra und Re</h4>
      <Check label="Kontra/Re erlaubt" checked={rules.kontra} onChange={(v) => set({ kontra: v })} />
      {rules.kontra && (
        <>
          <label className="field">
            Wer darf Kontra sagen?
            <select value={rules.kontraWho} onChange={(e) => set({ kontraWho: e.target.value as RuleSet['kontraWho'] })}>
              <option value="gereizt">Nur wer mitgereizt hat (mindestens 18, zu fünft 16)</option>
              <option value="alle">Jeder Gegenspieler</option>
            </select>
          </label>
          <label className="field">
            Bis wann?
            <select value={rules.kontraUntil} onChange={(e) => set({ kontraUntil: e.target.value as RuleSet['kontraUntil'] })}>
              <option value="erste-karte">Bis zur ersten Karte</option>
              <option value="eigene-karte">Bis zur eigenen ersten Karte</option>
            </select>
          </label>
          <label className="field">
            Stufen
            <select value={rules.kontraMax} onChange={(e) => set({ kontraMax: e.target.value as RuleSet['kontraMax'] })}>
              <option value="re">Kontra und Re</option>
              <option value="hirsch">Auch Bock und Hirsch</option>
            </select>
          </label>
        </>
      )}
      <h4 className="sub">Bockrunden</h4>
      <Check label="Bockrunden" hint="jeder gibt einmal, alles zählt doppelt" checked={rules.bock} onChange={(v) => set({ bock: v })} />
      {rules.bock && (
        <>
          <p className="small">Eine Bockrunde gibt es nach:</p>
          {BOCK_TRIGGERS.map((t) => (
            <Check key={t} label={BOCK_LABEL[t]} checked={rules.bockTriggers[t]} onChange={(v) => set({ bockTriggers: { ...rules.bockTriggers, [t]: v } })} />
          ))}
          <label className="field">
            Mehrere Bockrunden
            <select value={rules.bockStacking} onChange={(e) => set({ bockStacking: e.target.value as RuleSet['bockStacking'] })}>
              <option value="nacheinander">nacheinander spielen</option>
              <option value="gleichzeitig">gleichzeitig zählen (×4, ×8 …)</option>
            </select>
          </label>
          <Check label="Nach jeder Bockrunde eine Ramschrunde" checked={rules.ramschAfterBock} disabled={!rules.ramsch} onChange={(v) => set({ ramschAfterBock: v })} />
        </>
      )}
    </>
  );
}

export function SkatSetup({ onStart, onCancel }: { onStart: (o: SkatTableOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadSetup);
  const places = tablePlaces(o.variant ?? 'normal');
  return (
    <Dialog title="Neue Skatliste" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            localStorage.setItem(SETUP_KEY, JSON.stringify(o));
          } catch {
            // egal
          }
          onStart(o);
        }}
      >
        <div className="choices" role="group" aria-label="Tisch">
          {SKAT_VARIANTS.map((v) => (
            <button key={v.id} type="button" className="choice" aria-pressed={(o.variant ?? 'normal') === v.id} onClick={() => setO({ ...o, variant: v.id })}>
              <b>{v.name}</b>
              <span className="small">{v.text}</span>
            </button>
          ))}
        </div>
        <p>
          {places === 3 ? 'Du spielst zu dritt gegen zwei Computer.' : 'Ihr seid zu fünft: du und vier Computer.'} Eine Runde heißt: jeder gibt einmal.
        </p>
        <label className="field">
          Runden
          <select value={o.rounds} onChange={(e) => setO({ ...o, rounds: Number(e.target.value) })}>
            {[2, 4, 8, 12].map((n) => (
              <option key={n} value={n}>
                {n} ({n * places} Spiele)
              </option>
            ))}
          </select>
        </label>
        <h3 className="sub">Computergegner</h3>
        {o.levels.slice(0, places - 1).map((l, i) => (
          <label key={i} className="field">
            {BOT_NAMES[i]}
            <select value={l} onChange={(e) => setO({ ...o, levels: o.levels.map((x, j) => (j === i ? (e.target.value as SkatBotLevel) : x)) })}>
              {SKAT_BOT_LEVELS.map((b) => (
                <option key={b} value={b}>
                  {SKAT_LEVEL_LABEL[b]}
                </option>
              ))}
            </select>
          </label>
        ))}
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
        <h3 className="sub">Regeln</h3>
        <SkatRulesEditor variant={o.variant} rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
        <p className="small">Die laufende Liste wird dabei beendet.</p>
        <div className="row end sticky-foot">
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
  try {
    const r = JSON.parse(localStorage.getItem(BAUERN_SETUP_KEY) ?? '{}') as Partial<BauernOptions>;
    return {
      rules: { ...BAUERN_RULES, ...(r.rules ?? {}) },
      level: BAUERN_BOT_LEVELS.includes(r.level as BauernBotLevel) ? r.level! : d.level,
      games: (BAUERN_GAMES as readonly number[]).includes(r.games ?? -1) ? r.games! : d.games,
    };
  } catch {
    return d;
  }
}

/** Spiele je Partie (Setup und Online-Warteraum). */
export function BauernGamesField({ games, onChange }: { games: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      Spiele
      <select value={games} onChange={(e) => onChange(Number(e.target.value))}>
        {BAUERN_GAMES.map((n) => (
          <option key={n} value={n}>
            {n === 0 ? 'ohne Ende' : n}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Regeln von Bauernskat (Setup und Online-Warteraum). */
export function BauernRulesEditor({ rules, onChange }: { rules: BauernRules; onChange: (r: BauernRules) => void }) {
  const set = (p: Partial<BauernRules>) => onChange({ ...rules, ...p });
  return (
    <>
      <label className="field">
        Wertung
        <select value={rules.scoring} onChange={(e) => set({ scoring: e.target.value as BauernRules['scoring'] })}>
          <option value="spielwert">Spielwert wie beim Skat</option>
          <option value="einfach">Einfach (2, 3 oder 4 Punkte)</option>
        </select>
      </label>
      <Check label="Kontra und Re" checked={rules.kontra} onChange={(v) => set({ kontra: v })} />
      <Check label="Null als Ansage" checked={rules.nullspiel} onChange={(v) => set({ nullspiel: v })} />
      <Check label="Passen erlaubt" hint="dann sagt der Geber an" checked={rules.passen} onChange={(v) => set({ passen: v, ramsch: v && rules.ramsch })} />
      <Check label="Ramsch, wenn beide passen" checked={rules.ramsch} disabled={!rules.passen} onChange={(v) => set({ ramsch: v })} />
    </>
  );
}

export function BauernSetup({ onStart, onCancel }: { onStart: (o: BauernOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadBauernSetup);
  return (
    <Dialog title="Neue Partie Bauernskat" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            localStorage.setItem(BAUERN_SETUP_KEY, JSON.stringify(o));
          } catch {
            // egal
          }
          onStart(o);
        }}
      >
        <p>Du spielst zu zweit gegen den Computer. Jeder hat acht Stapel: eine Karte verdeckt, eine offen darauf.</p>
        <BauernGamesField games={o.games} onChange={(games) => setO({ ...o, games })} />
        <label className="field">
          Computer
          <select value={o.level} onChange={(e) => setO({ ...o, level: e.target.value as BauernBotLevel })}>
            {BAUERN_BOT_LEVELS.map((b) => (
              <option key={b} value={b}>
                {BAUERN_LEVEL_LABEL[b]}
              </option>
            ))}
          </select>
        </label>
        <h3 className="sub">Regeln</h3>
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
