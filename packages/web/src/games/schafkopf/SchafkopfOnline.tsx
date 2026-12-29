/** Schafkopf online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useState } from 'react';
import { type GameAction, SCHAFKOPF_LEVELS, type SchafkopfLevel } from '@doppelkopf/schafkopf-engine';
import { AfterGame } from '../../components/AfterGame';
import { useHouseSetup } from '../../components/LobbyMode';
import { MoveTimeField, TipsCheck } from '../../components/TableExtras';
import { useWatchLog } from '../../erfolge-log';
import { onlineLevel, rememberOnlineLevel } from '../../online-level';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { usePartyStats } from '../PartyStats';
import { schafkopfHand } from '../saved/from-table';
import { useSkatPrefs } from '../skat/skat-prefs';
import { type TableExtras, extrasFrom } from '../table-extras';
import { LevelSelect, RoundsField, RulesDialog, RulesFields, SheetDialog } from './SchafkopfDialogs';
import { SchafkopfBoard } from './SchafkopfScreen';
import { SchafkopfStats, schafkopfParty } from './SchafkopfStats';
import { type OnlineSchafkopfTable, SCHAFKOPF_PLAYERS, SchafkopfHostCore, newOnlineTable } from './online';
import { type SchafkopfOptions, canRematch, loadSetup, sanitizeLevel, sanitizeRounds, sanitizeRules } from './table';

type Start = Pick<SchafkopfOptions, 'rules' | 'rounds'> & { level: SchafkopfLevel } & TableExtras;

function Lobby({ lobby, min, onStart }: { lobby: LobbyProps; min: number; onStart: (o: Start) => void }) {
  const [o, setO] = useState<Start>(
    useHouseSetup<Start>(
      () => {
        const { rules, rounds } = loadSetup();
        return { rules, rounds, level: onlineLevel('schafkopf', SCHAFKOPF_LEVELS) };
      },
      (h) => ({ rules: sanitizeRules(h.rules), rounds: sanitizeRounds(h.rounds), level: sanitizeLevel(h.level), ...extrasFrom(h) }),
    ),
  );
  const free = SCHAFKOPF_PLAYERS - lobby.names.length;
  return (
    <LobbyFrame
      lobby={lobby}
      game="schafkopf"
      seats={<SeatList names={lobby.names} free={free} />}
      min={min}
      onRemember={() => rememberOnlineLevel('schafkopf', o.level)}
      onStart={() => onStart(o)}
      rules={<RulesFields rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />}
    >
      <RoundsField rounds={o.rounds} onChange={(rounds) => setO({ ...o, rounds })} />
      {free > 0 && (
        <label className="field">
          Computer
          <LevelSelect level={o.level} onChange={(level) => setO({ ...o, level })} />
        </label>
      )}
      <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
      <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
    </LobbyFrame>
  );
}

function Table(online: OnlineTableProps<OnlineSchafkopfTable, GameAction>) {
  const { t, me, players, watch, act, onNext, onRematch, onMore, nextLabel } = online;
  const [prefs] = useSkatPrefs();
  const [open, setOpen] = useState<'settings' | 'sheet' | 'rules' | 'stats' | null>(null);
  const close = () => setOpen(null);
  const { games } = t.session;
  useWatchLog(games.length, me < 0);
  usePartyStats('schafkopf', me >= 0 ? schafkopfParty(t, me) : null, true);
  return (
    <OnlineFrame
      online={online}
      game="schafkopf"
      open={open}
      setOpen={setOpen}
      tools={<button onClick={() => setOpen('sheet')}>Spielliste</button>}
      dialogs={
        <>
          {open === 'sheet' && <SheetDialog session={t.session} me={me} deck={prefs.deck} onClose={close} />}
          {open === 'stats' && <SchafkopfStats onClose={close} />}
          {open === 'rules' && <RulesDialog deck={prefs.deck} onClose={close} />}
        </>
      }
    >
      <SchafkopfBoard
        table={t}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        act={act}
        onNext={onNext}
        onMore={onMore}
        after={<AfterGame hand={schafkopfHand(t, me, prefs.deck)} round={{ party: t.id, no: games.length + 1 }} me={me} name={(p) => players[p]!.name} wishes={t.rematch} onRematch={canRematch(t) ? onRematch : undefined} />}
        deck={prefs.deck}
        tips={!!t.tips}
        nextLabel={nextLabel}
        onSheet={() => setOpen('sheet')}
      />
    </OnlineFrame>
  );
}

const KIT: OnlineKit<OnlineSchafkopfTable, GameAction> = { no: (t) => t.session.games.length, players: (t) => t.session.players, Table };

export const SchafkopfSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} min={1} onStart={(o) => sendStart(p.s, { rounds: o.rounds, level: o.level, rules: o.rules }, o)} />;
export const SchafkopfOnlineHost = (p: HostProps) => <OnlineHost {...p} game="schafkopf" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} min={2} onStart={(o) => open(new SchafkopfHostCore(room, newOnlineTable(room.names(), o)))} />} />;
export const SchafkopfClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
