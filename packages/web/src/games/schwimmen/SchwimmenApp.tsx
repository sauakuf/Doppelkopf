/** Schwimmen gegen den Computer, mit eigener Kopfzeile; „Spiel wechseln“ führt zur Auswahl. */
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { ErfolgeButton } from '../../components/ErfolgeButton';
import { StammtischButton } from '../../components/StammtischButton';
import { GearMenu } from '../../components/HeaderTools';
import { Settings } from '../../components/Settings';
import { PrefsCtx, usePrefsUpdate } from '../../prefs-context';
import { seenBefore, writeFlag } from '../../storage';
import { randomSeed } from '../../table-logic';
import { usePartyStats } from '../PartyStats';
import { SKAT_DECKS } from '../skat/cards';
import { SwitchGameButton } from '../skat/GamePicker';
import { type SkatPrefs, TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { useBotLoop } from '../skat/useBotLoop';
import { type Match, applyAction, isAlive, nextRound } from './engine';
import { SchwimmenBoard } from './SchwimmenBoard';
import { SchwimmenRules } from './SchwimmenRules';
import { SchwimmenSetup } from './SchwimmenSetup';
import { SchwimmenStats, schwimmenParty } from './SchwimmenStats';
import { botDelay, botMove, fastForward, loadMatch, loadSetup, newMatch, saveMatch } from './table';
import './schwimmen.css';

const RULES_SEEN = 'schwimmen.rules.v1';
const SETTINGS = ['theme', 'fourColor', 'animate', 'colorProfile', 'textScale', 'stats', 'errors'] as const;

export function DeckRow({ deck, onChange }: { deck: SkatPrefs['deck']; onChange: (d: SkatPrefs['deck']) => void }) {
  return (
    <div className="gear-row" role="group" aria-label="Blatt">
      <span className="small">Blatt:</span>
      {SKAT_DECKS.map((d) => (
        <button key={d.id} aria-pressed={deck === d.id} onClick={() => onChange(d.id)}>
          {d.name}
        </button>
      ))}
    </div>
  );
}

/** Kopfzeile und Rahmen, gleich für lokal und online. */
export function Frame({ notes, tools, menu, children }: { /** Hinweise in der Kopfzeile, z. B. wer zuschaut. */ notes?: ReactNode; tools: ReactNode; menu: ReactNode; children: ReactNode }) {
  return (
    <div className="app skat-app">
      <header className="bar">
        <h1>Schwimmen</h1>
        <div className="info">{notes}</div>
        <div className="tools">
          {tools}
          <GearMenu>{menu}</GearMenu>
        </div>
      </header>
      {children}
    </div>
  );
}

export function SchwimmenApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [prefs, updatePrefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const [m, setM] = useState<Match | null>(loadMatch);
  useEffect(() => saveMatch(m), [m]);
  usePartyStats('schwimmen', m && schwimmenParty(m), false);
  const [dialog, setDialog] = useState<null | 'setup' | 'settings' | 'rules' | 'stats'>(() => (seenBefore(RULES_SEEN) ? null : 'rules'));
  const setup = dialog === 'setup' || (!m && dialog === null);
  useBotLoop(m, paused || dialog !== null, botMove, (a) => m && setM(applyAction(m, a)), (s) => botDelay(s) * TEMPO_FACTOR[prefs.tempo]);
  const out = !!m && m.winner === null && !isAlive(m.players[0]!);
  return (
    <Frame
      tools={<SwitchGameButton to="doppelkopf" onClick={onSwitch} />}
      menu={
        <>
          <button onClick={() => setDialog('settings')}>Einstellungen</button>
          <button onClick={() => setDialog('setup')}>Neue Partie</button>
          <button onClick={onOnline}>Online spielen</button>
          <StammtischButton />
          <ErfolgeButton />
          <button onClick={() => setDialog('stats')}>Statistik</button>
          <button onClick={() => setDialog('rules')}>Regeln lernen</button>
        </>
      }
    >
      {m && (
        <SchwimmenBoard
          m={m}
          me={0}
          deck={prefs.deck}
          act={(a) => setM(applyAction(m, a))}
          onNext={() => setM(nextRound(m, randomSeed()))}
          extra={out ? <button onClick={() => setM(fastForward(m))}>Bis zum Ende vorspulen</button> : m.winner !== null ? <button onClick={() => setDialog('setup')}>Neue Partie</button> : null}
        />
      )}
      {setup && (
        <SchwimmenSetup
          onCancel={() => (m ? setDialog(null) : onSwitch())}
          onStart={(o) => {
            setM(newMatch(['Du'], o));
            setDialog(null);
          }}
        />
      )}
      {dialog === 'rules' && (
        <SchwimmenRules
          rules={m?.rules ?? loadSetup().rules}
          deck={prefs.deck}
          onClose={() => {
            writeFlag(RULES_SEEN, true);
            setDialog(null);
          }}
        />
      )}
      {dialog === 'stats' && <SchwimmenStats onClose={() => setDialog(null)} />}
      {dialog === 'settings' && (
        <Settings
          prefs={appPrefs}
          update={updateApp}
          only={SETTINGS}
          onClose={() => setDialog(null)}
          game={
            <>
              <DeckRow deck={prefs.deck} onChange={(deck) => updatePrefs({ deck })} />
              <div className="gear-row" role="group" aria-label="Tempo der Computer">
                <span className="small">Tempo:</span>
                {(['ruhig', 'normal', 'schnell'] as const).map((t) => (
                  <button key={t} aria-pressed={prefs.tempo === t} onClick={() => updatePrefs({ tempo: t })}>
                    {t[0]!.toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            </>
          }
        />
      )}
    </Frame>
  );
}
