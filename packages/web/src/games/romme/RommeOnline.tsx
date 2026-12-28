/** Rommé online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useState } from 'react';
import { AfterGame } from '../../components/AfterGame';
import { useHouseSetup } from '../../components/LobbyMode';
import { PlayOn } from '../../components/PlayOn';
import { DoneButton } from '../../components/StartPage';
import { MoveTimeField, TipsCheck } from '../../components/TableExtras';
import { useWatchLog } from '../../erfolge-log';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { usePartyStats } from '../PartyStats';
import { rommeHand, partyRound } from '../saved/from-table';
import { type TableExtras, extrasFrom, withExtras } from '../table-extras';
import type { RommeAction } from './engine';
import { RommeBoard } from './RommeBoard';
import { RommeRulesHelp } from './RommeRulesHelp';
import { RommeOptionsFields, loadRommeSetup, saveRommeSetup } from './RommeSetup';
import { RommeStats, rommeParty } from './RommeStats';
import { RommeHostCore } from './romme-online';
import { type RommeOptions, type RommeTable, ROMME_MORE_GAMES, rommeCanRematch, newRommeTable, sanitizeRommeOptions } from './romme-table';

type Start = RommeOptions & TableExtras;

function Lobby({ lobby, onStart }: { lobby: LobbyProps; onStart: (o: Start) => void }) {
  const [o, setO] = useState(useHouseSetup<Start>(loadRommeSetup, (h) => ({ ...sanitizeRommeOptions({ ...h, games: h.rounds }), ...extrasFrom(h) })));
  const { names } = lobby;
  const start = () => {
    saveRommeSetup(sanitizeRommeOptions(o));
    onStart(o);
  };
  return (
    <LobbyFrame lobby={lobby} game="romme" seats={<SeatList names={names} free={o.seats - names.length} />} onStart={start}>
      <RommeOptionsFields o={o} humans={Math.max(2, names.length)} onChange={(next) => setO({ ...o, ...next })} />
      <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
      <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
    </LobbyFrame>
  );
}

function Table(online: OnlineTableProps<RommeTable, RommeAction>) {
  const { t, me, watch, act, onNext, onRematch, onMore, nextLabel } = online;
  const [open, setOpen] = useState<'settings' | 'stats' | 'rules' | null>(null);
  const close = () => setOpen(null);
  useWatchLog(t.history.length, me < 0);
  usePartyStats('romme', me >= 0 ? rommeParty(t, me) : null, true);
  return (
    <OnlineFrame
      online={online}
      game="romme"
      open={open}
      setOpen={setOpen}
      dialogs={
        <>
          {open === 'stats' && <RommeStats onClose={close} />}
          {open === 'rules' && <RommeRulesHelp rules={t.rules} onClose={close} />}
        </>
      }
    >
      <RommeBoard
        table={t}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={rommeHand(t, me)} round={partyRound(t)} me={me} name={(p) => t.players[p]!.name} wishes={t.rematch} onRematch={rommeCanRematch(t) ? onRematch : undefined} />}
        nextLabel={nextLabel}
        tips={!!t.tips}
        end={
          <>
            <div className="row">
              <DoneButton />
            </div>
            {me >= 0 && <PlayOn players={t.players} me={me} more={t.more} games={ROMME_MORE_GAMES} onMore={onMore} />}
          </>
        }
      />
    </OnlineFrame>
  );
}

const KIT: OnlineKit<RommeTable, RommeAction> = { no: (t) => t.history.length, players: (t) => t.players, Table };

export const RommeSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} onStart={(o) => sendStart(p.s, { seats: o.seats, rounds: o.games, level: o.level, rules: o.rules }, o)} />;
export const RommeOnlineHost = (p: HostProps) => <OnlineHost {...p} game="romme" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} onStart={(o) => open(new RommeHostCore(room, withExtras(newRommeTable(room.names(), o), o)))} />} />;
export const RommeClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
