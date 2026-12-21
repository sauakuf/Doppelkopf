/** Bausteine des Online-Warteraums, gemeinsam für Doppelkopf und Skat. */
import { type ReactNode, useState } from 'react';
import { type BotLevel, BOT_LEVELS, type BotStyle, BOT_STYLES, type RuleSet, tableSize } from '@doppelkopf/engine';
import { LEVEL_LABEL, LevelHelp, STYLE_LABEL, SeatsField } from './Setup';
import { RulesEditor } from './RulesEditor';
import { PRESETS } from '../rules';

/** Einladung teilen: auf Handys über das Teilen-Menü, sonst in die Zwischenablage. */
async function shareInvite(text: string): Promise<void> {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
    else await navigator.clipboard.writeText(text);
  } catch {
    // abgebrochen
  }
}

/** Kopf des Warteraums: Code zum Weitergeben und Knopf „Einladung teilen“. */
export function RoomCode({ code, invite, children }: { code: string; invite: string; children?: ReactNode }) {
  return (
    <>
      <p>Gib deinen Mitspielern diesen Code:</p>
      <p className="room-code" aria-label="Spielcode">
        {code}
      </p>
      <div className="row">
        <button onClick={() => void shareInvite(invite)}>Einladung teilen</button>
      </div>
      {children}
    </>
  );
}

/** Was der Gastgeber eines Doppelkopf-Tischs vor dem Start einstellt. */
export interface DokoLobbyChoice {
  /** Teilnehmer am Tisch, 4–7; sitzen mehr Menschen im Warteraum, zählen die. */
  seats: number;
  rounds: number;
  level: BotLevel;
  style: BotStyle;
  winChance: number[];
  tips: number[];
  rules: RuleSet;
  moveTime: number;
}

export function useDokoLobbyChoice() {
  return useState<DokoLobbyChoice>(() => ({
    seats: 4,
    rounds: 4,
    level: 'mittel',
    style: 'normal',
    winChance: [],
    tips: [],
    rules: structuredClone(PRESETS[0]!.rules),
    moveTime: 0,
  }));
}

const toggle = (list: number[], i: number, on: boolean) => (on ? [...list, i] : list.filter((x) => x !== i));

/** Am Tisch, Zeitlimit, Runden, Computer und Regeln eines Doppelkopf-Warteraums. */
export function DokoLobbySettings({ names, choice, onChange, levels = BOT_LEVELS }: { names: string[]; choice: DokoLobbyChoice; onChange: (c: DokoLobbyChoice) => void; levels?: readonly BotLevel[] }) {
  const set = (part: Partial<DokoLobbyChoice>) => onChange({ ...choice, ...part });
  const seats = tableSize(names.length, choice.seats);
  return (
    <>
      <h3 className="sub">Am Tisch</h3>
      <ol className="lobby">
        {names.map((n, i) => (
          <li key={n + i} className="lobby-player">
            <span>
              {n}
              {i === 0 ? ' (du)' : ''}
            </span>
            <label className="check small">
              <input type="checkbox" checked={choice.winChance.includes(i)} onChange={(e) => set({ winChance: toggle(choice.winChance, i, e.target.checked) })} />
              Gewinnchance
            </label>
            <label className="check small">
              <input type="checkbox" checked={choice.tips.includes(i)} onChange={(e) => set({ tips: toggle(choice.tips, i, e.target.checked) })} />
              Tipps
            </label>
          </li>
        ))}
        {Array.from({ length: seats - names.length }, (_, i) => (
          <li key={'c' + i} className="small">
            frei: Computer
          </li>
        ))}
      </ol>
      <p className="small">Gewinnchance: zeigt diesem Spieler bei der Solowahl, wie gut seine Karten für jedes Solo sind. Tipps: Dieser Spieler bekommt den Knopf „💡 Tipp“.</p>
      <SeatsField seats={seats} min={names.length} onChange={(n) => set({ seats: n })} />
      <label className="field">
        Zeitlimit je Zug
        <select value={choice.moveTime} onChange={(e) => set({ moveTime: Number(e.target.value) })}>
          {[0, 30, 60, 120].map((x) => (
            <option key={x} value={x}>
              {x === 0 ? 'aus' : `${x} s, dann zieht der Computer`}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Runden
        <select value={choice.rounds} onChange={(e) => set({ rounds: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5, 6, 8, 10].map((r) => (
            <option key={r} value={r}>
              {r} ({r * seats} Spiele)
            </option>
          ))}
        </select>
      </label>
      {names.length < seats && (
        <>
          <label className="field">
            Computer
            <select value={choice.level} onChange={(e) => set({ level: e.target.value as BotLevel })}>
              {levels.map((b) => (
                <option key={b} value={b}>
                  {LEVEL_LABEL[b]}
                </option>
              ))}
            </select>
            <select aria-label="Spielweise der Computer" value={choice.style} onChange={(e) => set({ style: e.target.value as BotStyle })}>
              {BOT_STYLES.map((x) => (
                <option key={x} value={x}>
                  {STYLE_LABEL[x]}
                </option>
              ))}
            </select>
          </label>
          <LevelHelp levels={levels} />
        </>
      )}
      <h3 className="sub">Regeln</h3>
      <RulesEditor rules={choice.rules} onChange={(rules) => set({ rules })} />
    </>
  );
}
