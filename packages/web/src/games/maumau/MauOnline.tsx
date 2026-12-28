/** Mau-Mau online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useState } from 'react';
import { AfterGame } from '../../components/AfterGame';
import { useHouseSetup } from '../../components/LobbyMode';
import { PlayOn } from '../../components/PlayOn';
import { DoneButton } from '../../components/StartPage';
import { MoveTimeField, TipsCheck } from '../../components/TableExtras';
import { useWatchLog } from '../../erfolge-log';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { usePartyStats } from '../PartyStats';
import { mauHand, partyRound } from '../saved/from-table';
import { useSkatPrefs } from '../skat/skat-prefs';
import { type TableExtras, extrasFrom, withExtras } from '../table-extras';
import type { MauAction } from './engine';
import { MauBoard } from './MauBoard';
import { MauRulesHelp } from './MauRulesHelp';
import { MauOptionsFields, loadMauSetup, saveMauSetup } from './MauSetup';
import { MauStats, mauParty } from './MauStats';
import { MauHostCore } from './mau-online';
import { type MauOptions, type MauTable, MAU_MORE_GAMES, mauCanRematch, newMauTable, sanitizeMauOptions } from './mau-table';

type Start = MauOptions & TableExtras;

function Lobby({ lobby, onStart }: { lobby: LobbyProps; onStart: (o: Start) => void }) {
  const [o, setO] = useState(useHouseSetup<Start>(loadMauSetup, (h) => ({ ...sanitizeMauOptions({ ...h, games: h.rounds }), ...extrasFrom(h) })));
  const { names } = lobby;
  const start = () => {
    saveMauSetup(sanitizeMauOptions(o));
    onStart(o);
  };
  return (
    <LobbyFrame lobby={lobby} game="maumau" seats={<SeatList names={names} free={o.seats - names.length} />} onStart={start}>
      <MauOptionsFields o={o} humans={Math.max(2, names.length)} onChange={(next) => setO({ ...o, ...next })} />
      <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
      <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
    </LobbyFrame>
  );
}

function Table(online: OnlineTableProps<MauTable, MauAction>) {
  const { t, me, watch, act, onNext, onRematch, onMore, nextLabel } = online;
  const [prefs] = useSkatPrefs();
  const [open, setOpen] = useState<'settings' | 'stats' | 'rules' | null>(null);
  const close = () => setOpen(null);
  useWatchLog(t.history.length, me < 0);
  usePartyStats('maumau', me >= 0 ? mauParty(t, me) : null, true);
  return (
    <OnlineFrame
      online={online}
      game="maumau"
      open={open}
      setOpen={setOpen}
      dialogs={
        <>
          {open === 'stats' && <MauStats onClose={close} />}
          {open === 'rules' && <MauRulesHelp rules={t.rules} deck={prefs.deck} onClose={close} />}
        </>
      }
    >
      <MauBoard
        table={t}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={mauHand(t, me, prefs.deck)} round={partyRound(t)} me={me} name={(p) => t.players[p]!.name} wishes={t.rematch} onRematch={mauCanRematch(t) ? onRematch : undefined} />}
        nextLabel={nextLabel}
        deck={prefs.deck}
        tips={!!t.tips}
        end={
          <>
            <div className="row">
              <DoneButton />
            </div>
            {me >= 0 && <PlayOn players={t.players} me={me} more={t.more} games={MAU_MORE_GAMES} onMore={onMore} />}
          </>
        }
      />
    </OnlineFrame>
  );
}

const KIT: OnlineKit<MauTable, MauAction> = { no: (t) => t.history.length, players: (t) => t.players, Table };

export const MauSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} onStart={(o) => sendStart(p.s, { seats: o.seats, rounds: o.games, level: o.level, rules: o.rules }, o)} />;
export const MauOnlineHost = (p: HostProps) => <OnlineHost {...p} game="maumau" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} onStart={(o) => open(new MauHostCore(room, withExtras(newMauTable(room.names(), o), o)))} />} />;
export const MauClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
