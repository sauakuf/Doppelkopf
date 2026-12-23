/** Einstellungen aller Spiele neben Doppelkopf, gleich am eigenen Tisch und online. */
import { useContext } from 'react';
import { Check } from '../components/Field';
import { Settings } from '../components/Settings';
import { PrefsCtx, usePrefsUpdate } from '../prefs-context';
import { CardSizeRow } from './skat/CardSizeRow';
import { SKAT_DECKS } from './skat/cards';
import { type GameChoice, useSkatPrefs } from './skat/skat-prefs';

type OtherGame = Exclude<GameChoice, 'doppelkopf'>;

const COMMON = ['theme', 'fourColor', 'animate', 'vibrate', 'remind', 'sound', 'erfolge', 'push', 'colorProfile', 'suitMarks', 'textScale', 'speech', 'stats', 'errors', 'account', 'privacy'];
const KONTRA = ['notify', 'block'];

/** Welche Einstellungen aus Doppelkopf in welchem Spiel wirken. Nur was dort etwas tut, steht im Dialog. */
export const GAME_SETTINGS: Record<OtherGame, { items: readonly string[]; /** Was man außer Kartenlegen noch entscheiden muss (Erinnerung). */ declare?: string; deck: boolean; tips: boolean }> = {
  skat: { items: [...COMMON, ...KONTRA, 'confirmPlay', 'display', 'order'], declare: 'Reizen und Ansagen', deck: true, tips: true },
  bauernskat: { items: [...COMMON, ...KONTRA, 'confirmPlay', 'display'], declare: 'Spiel ansagen', deck: true, tips: false },
  schafkopf: { items: [...COMMON, ...KONTRA, 'confirmPlay', 'display', 'order'], declare: 'Spiel ansagen', deck: true, tips: true },
  maumau: { items: [...COMMON, 'confirmPlay'], deck: true, tips: false },
  stiche: { items: [...COMMON, 'confirmPlay', 'display', 'order'], declare: 'Stiche ansagen', deck: false, tips: true },
  // Getauscht wird bei Schwimmen ohnehin erst mit einem Knopf, eine Bestätigung braucht es dort nicht.
  schwimmen: { items: COMMON, deck: true, tips: false },
};

/** `online`: Tipps regelt dann der Tisch, das Tempo der Computer nur der Gastgeber (`host`). */
export function GameSettingsDialog({ game, online, onClose }: { game: OtherGame; online?: 'host' | 'guest'; onClose: () => void }) {
  const [prefs, update] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const { items, declare, deck, tips } = GAME_SETTINGS[game];
  return (
    <Settings
      prefs={appPrefs}
      update={updateApp}
      only={items}
      declare={declare}
      gameKeys="karten kartengroesse handkarten gross groesser blatt monitor"
      onClose={onClose}
      game={
        <>
          {deck && (
            <div className="gear-row" role="group" aria-label="Blatt">
              <span className="small">Blatt:</span>
              {SKAT_DECKS.map((d) => (
                <button key={d.id} aria-pressed={prefs.deck === d.id} onClick={() => update({ deck: d.id })}>
                  {d.name}
                </button>
              ))}
            </div>
          )}
          <CardSizeRow prefs={prefs} update={update} />
          {tips && !online && (
            <Check checked={prefs.tips} onChange={(on) => update({ tips: on })}>Knopf „💡 Tipp“ zeigen</Check>
          )}
          {game === 'skat' && (
            <>
              <Check checked={prefs.bidInput} onChange={(bidInput) => update({ bidInput })}>Beim Reizen Zahl eintippen</Check>
              <Check checked={prefs.bidAdvice} hint={online ? 'nur wenn der Tisch Tipps erlaubt; nicht zu fünft' : 'weiter reizen oder passen, mit Gewinnchance; nicht zu fünft'} onChange={(bidAdvice) => update({ bidAdvice })}>
                Reizempfehlung zeigen
              </Check>
            </>
          )}
          {online !== 'guest' && (
            <div className="gear-row" role="group" aria-label="Tempo der Computer">
              <span className="small">Tempo:</span>
              {(['ruhig', 'normal', 'schnell'] as const).map((t) => (
                <button key={t} aria-pressed={prefs.tempo === t} onClick={() => update({ tempo: t })}>
                  {t[0]!.toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          )}
        </>
      }
    />
  );
}
