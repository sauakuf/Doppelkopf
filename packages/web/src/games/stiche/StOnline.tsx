/** „Stiche ansagen“ online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useState } from 'react';
import { type Action, MAX_PLAYERS, canRematch, matchFinished } from '@doppelkopf/stiche-engine';
import { AfterGame } from '../../components/AfterGame';
import { useHouseSetup } from '../../components/LobbyMode';
import { PlayOn } from '../../components/PlayOn';
import { DoneButton } from '../../components/StartPage';
import { MoveTimeField } from '../../components/TableExtras';
import { useWatchLog } from '../../erfolge-log';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { usePartyStats } from '../PartyStats';
import { partyRound, stHand } from '../saved/from-table';
import { type TableExtras, extrasFrom, withExtras } from '../table-extras';
import { StBoard } from './StBoard';
import { OptionsFields, StSheet } from './StDialogs';
import { StRules } from './StRules';
import { StStats, stParty } from './StStats';
import { StHostCore } from './st-online';
import { MORE_GAMES, type StOptions, type StTable, loadOptions, newStTable, sanitizeOptions, saveOptions } from './st-table';

function Lobby({ lobby, onStart }: { lobby: LobbyProps; onStart: (o: StOptions, extras: TableExtras) => void }) {
  const [o, setO] = useState(useHouseSetup(loadOptions, (h) => sanitizeOptions(h.rules)));
  const [extras, setExtras] = useState(useHouseSetup<TableExtras>(() => ({}), extrasFrom));
  const { names } = lobby;
  const start = () => {
    saveOptions(o);
    onStart(o, extras);
  };
  return (
    <LobbyFrame lobby={lobby} game="stiche" table="Tisch „Stiche ansagen“" seats={<SeatList names={names} free={o.seats - names.length} />} blocked={names.length > MAX_PLAYERS} onStart={start}>
      <OptionsFields o={o} humans={names.length} onChange={setO} />
      <MoveTimeField value={extras.moveTime ?? 0} onChange={(moveTime) => setExtras({ moveTime })} />
    </LobbyFrame>
  );
}

function Table(online: OnlineTableProps<StTable, Action>) {
  const { t, me, watch, act, onNext, onRematch, onMore, nextLabel } = online;
  const [open, setOpen] = useState<'settings' | 'sheet' | 'rules' | 'stats' | null>(null);
  const close = () => setOpen(null);
  useWatchLog(t.history.length, me < 0);
  usePartyStats('stiche', me >= 0 ? stParty(t, me) : null, true);
  return (
    <OnlineFrame
      online={online}
      game="stiche"
      open={open}
      setOpen={setOpen}
      top={<button onClick={() => setOpen('sheet')}>Punkteblatt</button>}
      dialogs={
        <>
          {open === 'sheet' && <StSheet table={t} me={me} onClose={close} />}
          {open === 'stats' && <StStats onClose={close} />}
          {open === 'rules' && <StRules rules={t.rules} plan={t.plan} onClose={close} />}
        </>
      }
    >
      <StBoard
        table={t}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={stHand(t, me)} round={partyRound(t)} me={me} name={(p) => t.players[p]!.name} wishes={t.rematch} onRematch={canRematch(t) ? onRematch : undefined} />}
        onSheet={() => setOpen('sheet')}
        nextLabel={matchFinished(t) ? undefined : nextLabel}
        end={
          <>
            <div className="row">
              <DoneButton />
            </div>
            {me >= 0 && <PlayOn compact players={t.players} me={me} more={t.more} games={MORE_GAMES} onMore={onMore} />}
          </>
        }
      />
    </OnlineFrame>
  );
}

const KIT: OnlineKit<StTable, Action> = { no: (t) => t.history.length, players: (t) => t.players, Table };

export const StSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} onStart={(o, extras) => sendStart(p.s, { rounds: 0, level: o.level, rules: o }, extras)} />;
export const StOnlineHost = (p: HostProps) => <OnlineHost {...p} game="stiche" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} onStart={(o, extras) => open(new StHostCore(room, withExtras(newStTable(room.names(), o), extras)))} />} />;
export const StClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
