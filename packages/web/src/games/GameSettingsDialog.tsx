/** Einstellungen aller Spiele neben Doppelkopf, gleich am eigenen Tisch und online. */
import { useContext } from 'react';
import { Check } from '../components/Field';
import { Settings } from '../components/Settings';
import { OnlyHere } from '../components/SettingsParts';
import { PrefsCtx, usePrefsUpdate } from '../prefs-context';
import { CardSizeRow } from './skat/CardSizeRow';
import { SKAT_DECKS } from './skat/cards';
import { DOG_BOARDS, DOG_CARDS, DOG_PIECES, type DeckChoice, type GameChoice, useSkatPrefs } from './skat/skat-prefs';

const DECK_CHOICES: readonly { id: DeckChoice; name: string }[] = [{ id: 'passend', name: 'Passend zum Spiel' }, ...SKAT_DECKS];

type OtherGame = Exclude<GameChoice, 'doppelkopf'>;

const COMMON = ['theme', 'fourColor', 'cardBack', 'animate', 'vibrate', 'remind', 'sound', 'sounds', 'erfolge', 'push', 'colorProfile', 'suitMarks', 'textScale', 'speech', 'sync', 'stats', 'errors', 'account', 'privacy'];
const KONTRA = ['notify', 'block'];

/** Welche Einstellungen aus Doppelkopf in welchem Spiel wirken. Nur was dort etwas tut, steht im Dialog. */
export const GAME_SETTINGS: Record<OtherGame, { items: readonly string[]; /** Was man außer Kartenlegen noch entscheiden muss (Erinnerung). */ declare?: string; deck: boolean; tips: boolean; /** Gibt es Stiche? */ tricks: boolean }> = {
  skat: { items: [...COMMON, ...KONTRA, 'confirmPlay', 'autoPlay', 'display', 'order'], declare: 'Reizen und Ansagen', deck: true, tips: true, tricks: true },
  bauernskat: { items: [...COMMON, ...KONTRA, 'confirmPlay', 'autoPlay', 'display'], declare: 'Spiel ansagen', deck: true, tips: true, tricks: true },
  schafkopf: { items: [...COMMON, ...KONTRA, 'confirmPlay', 'autoPlay', 'display', 'order'], declare: 'Spiel ansagen', deck: true, tips: true, tricks: true },
  maumau: { items: [...COMMON, 'confirmPlay'], deck: true, tips: true, tricks: false },
  stiche: { items: [...COMMON, 'confirmPlay', 'autoPlay', 'display', 'order'], declare: 'Stiche ansagen', deck: false, tips: true, tricks: true },
  // Das deutsche Blatt hat keine 2 bis 6; abgeworfen wird ohnehin erst mit einem Knopf.
  romme: { items: COMMON, deck: false, tips: true, tricks: false },
  // Getauscht wird bei Schwimmen ohnehin erst mit einem Knopf, eine Bestätigung braucht es dort nicht.
  schwimmen: { items: COMMON, deck: true, tips: true, tricks: false },
  // Gezogen wird erst mit dem zweiten Tipp aufs Brett; das deutsche Blatt hat keine 2 bis 6.
  dog: { items: COMMON, deck: false, tips: true, tricks: false },
};

/** `online`: Tipps regelt dann der Tisch, das Tempo der Computer nur der Gastgeber (`host`). */
export function GameSettingsDialog({ game, online, onClose }: { game: OtherGame; online?: 'host' | 'guest'; onClose: () => void }) {
  const [prefs, update] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const { items, declare, deck, tips, tricks } = GAME_SETTINGS[game];
  // Die eigens gezeichneten Dog-Karten haben keine Kartenfarben.
  const noSuits = game === 'dog' && prefs.dogCards !== 'franzoesisch';
  return (
    <Settings
      prefs={appPrefs}
      update={updateApp}
      only={noSuits ? items.filter((i) => i !== 'fourColor' && i !== 'suitMarks') : items}
      declare={declare}
      tricks={tricks}
      gameKeys="brett holz mondnacht wiese strand murmeln figuren spielsteine karten kartengroesse handkarten gross groesser blatt monitor"
      onClose={onClose}
      game={
        <>
          {deck && (
            <div className="gear-row" role="group" aria-label="Blatt">
              <span className="small">Blatt:</span>
              {DECK_CHOICES.map((d) => (
                <button key={d.id} aria-pressed={prefs.deckChoice === d.id} onClick={() => update({ deck: d.id })}>
                  {d.name}
                </button>
              ))}
              <span className="small muted">Passend: Schafkopf mit dem deutschen Blatt, die anderen mit dem französischen.</span>
              <OnlyHere what="deck" value={prefs.deckChoice} />
            </div>
          )}
          {game === 'dog' && (
            <div className="gear-row" role="group" aria-label="Blatt">
              <span className="small">Blatt:</span>
              {DOG_CARDS.map((d) => (
                <button key={d.id} aria-pressed={prefs.dogCards === d.id} onClick={() => update({ dogCards: d.id })}>
                  {d.name}
                </button>
              ))}
              <span className="small muted">{prefs.dogCards === 'franzoesisch' ? 'Das Ass zählt 1 oder 11, die Dame 12, der König 13, und der Bube ist die Tauschkarte.' : 'Aktionskarten und Hunde zeigen, was man mit der Karte tun kann.'}</span>
            </div>
          )}
          {game === 'dog' && (
            <>
              <div className="gear-row" role="group" aria-label="Brett">
                <span className="small">Brett:</span>
                {DOG_BOARDS.map((b) => (
                  <button key={b.id} aria-pressed={prefs.dogBoard === b.id} onClick={() => update({ dogBoard: b.id })}>
                    <i className="dog-swatch" data-board={b.id} aria-hidden="true" />
                    {b.name}
                  </button>
                ))}
              </div>
              <div className="gear-row" role="group" aria-label="Spielsteine">
                <span className="small">Spielsteine:</span>
                {DOG_PIECES.map((x) => (
                  <button key={x.id} aria-pressed={prefs.dogPieces === x.id} onClick={() => update({ dogPieces: x.id })}>
                    {x.name}
                  </button>
                ))}
              </div>
            </>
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
