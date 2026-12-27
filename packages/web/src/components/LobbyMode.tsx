/**
 * Am Stammtisch dienen die Warteräume der Spiele als Editor für die Hausregeln: Statt zu starten, schlägt man die
 * Einstellungen vor. Diese Bausteine zeigen je nach Lage den Warteraum oder den Editor.
 */
import { type ReactNode, createContext, useContext } from 'react';
import type { TableSetup } from '../net/protocol';

export interface LobbyMode {
  /** Eigene Teilnehmer-Nummer. */
  me: number;
  title: string;
  /** Gespeicherte (oder vorgeschlagene) Einstellungen, mit denen der Editor beginnt. */
  setup?: TableSetup;
  /** Nur ansehen, nicht vorschlagen. */
  readOnly: boolean;
  /** Regeln eines Turniers: Sie gelten für alle gleich, und die Tischgröße steht fest. */
  turnier?: boolean;
  /** Stammtisch ohne Abstimmung: Die Änderung gilt sofort. */
  direct?: boolean;
}

/** `null`: ein gewöhnlicher Warteraum. */
export const LobbyModeCtx = createContext<LobbyMode | null>(null);

/** Anfangswerte des Warteraums: am Stammtisch dessen Hausregeln, sonst die zuletzt benutzten. */
export function useHouseSetup<T>(own: () => T, fromHouse: (s: Partial<TableSetup>) => T): () => T {
  const mode = useContext(LobbyModeCtx);
  return () => (mode ? fromHouse(mode.setup ?? {}) : own());
}

export const useLobbyTitle = (title: string): string => useContext(LobbyModeCtx)?.title ?? title;

/** „(du)“ hinter dem eigenen Namen; im gewöhnlichen Warteraum ist das immer der Erste. */
export const Du = ({ i }: { i: number }) => (i === (useContext(LobbyModeCtx)?.me ?? 0) ? ' (du)' : '');

/** Nur im gewöhnlichen Warteraum, nicht im Editor. */
export const LobbyOnly = ({ children }: { children: ReactNode }) => (useContext(LobbyModeCtx) ? null : children);

/** Was es im Turnier nicht gibt: Hilfen für Einzelne, Tischgröße und Tischform. */
export const NotInTurnier = ({ children }: { children: ReactNode }) => (useContext(LobbyModeCtx)?.turnier ? null : children);

export function LeaveLobby({ onLeave }: { onLeave: () => void }) {
  return <button onClick={onLeave}>{useContext(LobbyModeCtx) ? 'Zurück' : 'Tisch schließen'}</button>;
}

/** `disabled`: Es fehlen noch Mitspieler (für einen Vorschlag egal). `invalid`: Die Regeln passen nicht zusammen. `onStart`: nur beim echten Start, nicht im Editor. */
export function StartButton({ disabled, invalid, onStart, onClick }: { disabled?: boolean; invalid?: boolean; onStart?: () => void; onClick: () => void }) {
  const mode = useContext(LobbyModeCtx);
  if (mode?.readOnly) return null;
  return (
    <button
      className="primary"
      disabled={invalid || (!mode && disabled)}
      onClick={() => {
        if (!mode) onStart?.();
        onClick();
      }}
    >
      {mode?.turnier || mode?.direct ? 'Übernehmen' : mode ? 'Änderung vorschlagen' : 'Spiel starten'}
    </button>
  );
}
