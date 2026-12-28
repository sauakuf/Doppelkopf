import { useEffect, useState } from 'react';
import { type GameAction, cardId, cardLabel } from '@doppelkopf/engine';
import { computeBotAction } from '../bot-client';
import { announcementLabel } from '../labels';
import type { Prefs } from '../prefs';
import { usePrefsUpdate } from '../prefs-context';
import type { Table } from '../table-logic';
import { gameKeyOf } from '../useTable';

/**
 * Tipp-Knopf: Was würde „Profi“ (oder „Schwer“, Einstellung) hier tun? Einmal auf Knopfdruck oder dauerhaft.
 * `turn`: Man ist am Zug, und der Tisch erlaubt Tipps. `onAsk`: gleich bei jedem Tipp.
 */
export function useTips(table: Table, prefs: Prefs, turn: boolean, onAsk: () => void = () => {}) {
  const g = table.game;
  const h = table.human;
  const [hint, setHint] = useState<{ key: string; action: GameAction | null; done?: boolean } | null>(null);
  const [always, setAlways] = useState(false);
  // Der Tisch erlaubt Tipps, die eigene Einstellung „Tipp-Knopf“ ist aber aus: Der Knopf bleibt, erklärt das aber nur.
  const off = !prefs.tips;
  const key = `${gameKeyOf(table)}:${g.actions.length}`;
  const ask = () => {
    onAsk();
    setHint({ key, action: null });
    void computeBotAction(g, h, prefs.tipsProfi ? 'profi' : 'schwer')
      .catch(() => null)
      .then((action) => setHint((x) => (x?.key === key ? { key, action, done: true } : x)));
  };
  useEffect(() => {
    if (always && turn && !off && hint?.key !== key) ask();
  }, [always, turn, off, key]);
  const now = turn && !off && hint?.key === key ? hint : null;
  const action = now?.action;
  const card = action?.type === 'play' ? action.card : null;
  const held = (g.hands[h] ?? []).find((c) => cardId(c) === card);
  let text: string | null = null;
  if (now && !action) text = now.done ? 'Kein Tipp verfügbar' : 'Tipp wird gerechnet …';
  else if (action?.type === 'announce') text = `Tipp: ${announcementLabel(action.level, g.parties[h] ?? 're')} ansagen`;
  else if (held) text = `Tipp: ${cardLabel(held)}`;
  return { turn, off, ask, always, setAlways, card, text };
}

export function TipBar({ tips }: { tips: ReturnType<typeof useTips> }) {
  const updatePrefs = usePrefsUpdate();
  const [offAsked, setOffAsked] = useState(false);
  if (!tips.turn) return null;
  if (tips.off)
    return (
      <div className="tipbar">
        <button aria-expanded={offAsked} onClick={() => setOffAsked(!offAsked)}>💡 Tipp</button>
        {offAsked && (
          <>
            <span className="small" role="status">Tipps sind in deinen Einstellungen ausgeschaltet.</span>
            <button
              onClick={() => {
                setOffAsked(false);
                updatePrefs({ tips: true });
              }}
            >
              Einschalten
            </button>
          </>
        )}
      </div>
    );
  return (
    <div className="tipbar">
      <button onClick={tips.ask}>💡 Tipp</button>
      <button className={tips.always ? 'on' : undefined} aria-pressed={tips.always} onClick={() => tips.setAlways(!tips.always)} title="Tipps dauerhaft zeigen">
        {tips.always ? 'Immer an' : 'Immer'}
      </button>
      {tips.text && <span className="small">{tips.text}</span>}
    </div>
  );
}
