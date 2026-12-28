/** Schwimmen online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useState } from 'react';
import { AfterGame } from '../../components/AfterGame';
import { useHouseSetup } from '../../components/LobbyMode';
import { MoveTimeField, TipsCheck } from '../../components/TableExtras';
import { useWatchLog } from '../../erfolge-log';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { usePartyStats } from '../PartyStats';
import { schwimmenHand } from '../saved/from-table';
import { useSkatPrefs } from '../skat/skat-prefs';
import { type TableExtras, extrasFrom } from '../table-extras';
import { type Action, canRematch, isAlive } from './engine';
import { SchwimmenBoard } from './SchwimmenBoard';
import { SchwimmenRules } from './SchwimmenRules';
import { SetupFields } from './SchwimmenSetup';
import { SchwimmenStats, schwimmenParty } from './SchwimmenStats';
import { type OnlineMatch, SchwimmenHostCore, newOnlineMatch } from './online';
import { type Setup, loadSetup, sanitizeLevel, sanitizeRules, sanitizeSeats, saveSetup } from './table';
import './schwimmen.css';

type Start = Setup & TableExtras;

function Lobby({ lobby, onStart }: { lobby: LobbyProps; onStart: (o: Start) => void }) {
  const [o, setO] = useState(useHouseSetup<Start>(loadSetup, (h) => ({ seats: sanitizeSeats(h.seats), level: sanitizeLevel(h.level), rules: sanitizeRules(h.rules), ...extrasFrom(h) })));
  const { names } = lobby;
  const seats = Math.max(o.seats, names.length);
  const start = () => {
    saveSetup({ seats: o.seats, level: o.level, rules: o.rules });
    onStart({ ...o, seats });
  };
  return (
    <LobbyFrame lobby={lobby} game="schwimmen" seats={<SeatList names={names} free={seats - names.length} />} onStart={start}>
      <SetupFields o={o} onChange={(next) => setO({ ...o, ...next })} humans={names.length} />
      <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
      <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
    </LobbyFrame>
  );
}

function Table(online: OnlineTableProps<OnlineMatch, Action>) {
  const { t: m, me, watch, act, onNext, onRematch, nextLabel } = online;
  const [prefs] = useSkatPrefs();
  const [open, setOpen] = useState<'settings' | 'rules' | 'stats' | null>(null);
  const close = () => setOpen(null);
  useWatchLog(m.round.phase === 'finished' ? m.no : m.no - 1, me < 0);
  usePartyStats('schwimmen', me >= 0 ? schwimmenParty(m, me) : null, true);
  const humanLeft = m.players.some((p, i) => isAlive(p) && (!p.computer || m.standIns.includes(i)));
  return (
    <OnlineFrame
      online={online}
      game="schwimmen"
      open={open}
      setOpen={setOpen}
      dialogs={
        <>
          {open === 'stats' && <SchwimmenStats onClose={close} />}
          {open === 'rules' && <SchwimmenRules rules={m.rules} deck={prefs.deck} onClose={close} />}
        </>
      }
    >
      <SchwimmenBoard
        m={m}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        deck={prefs.deck}
        tips={!!m.tips}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={schwimmenHand(m, me, prefs.deck)} round={{ party: m.id, no: m.no }} me={me} name={(p) => m.players[p]!.name} wishes={m.rematch} onRematch={canRematch(m) && me >= 0 && isAlive(m.players[me]!) ? onRematch : undefined} />}
        canNext={me >= 0 && (m.winner !== null || isAlive(m.players[me]!) || !humanLeft)}
        nextLabel={nextLabel}
      />
    </OnlineFrame>
  );
}

const KIT: OnlineKit<OnlineMatch, Action> = {
  no: (m) => m.no,
  players: (m) => m.players,
  // Wer ausgeschieden ist, hält die Partie nicht auf.
  waits: (m, here) => {
    const playing = here.filter((i) => isAlive(m.players[i]!));
    return m.winner === null && playing.length ? playing : here;
  },
  Table,
};

export const SchwimmenSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} onStart={(o) => sendStart(p.s, { seats: o.seats, rounds: 1, level: o.level, rules: o.rules }, o)} />;
export const SchwimmenOnlineHost = (p: HostProps) => <OnlineHost {...p} game="schwimmen" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} onStart={(o) => open(new SchwimmenHostCore(room, newOnlineMatch(room.names(), o)))} />} />;
export const SchwimmenClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
