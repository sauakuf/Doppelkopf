/** Bauernskat online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useState } from 'react';
import { type BauernAction, type BauernSeat, otherBauernSeat } from '@doppelkopf/skat-engine';
import { AfterGame } from '../../components/AfterGame';
import { useHouseSetup } from '../../components/LobbyMode';
import { PlayOn } from '../../components/PlayOn';
import { DoneButton } from '../../components/StartPage';
import { MoveTimeField, TipsCheck } from '../../components/TableExtras';
import { useRoundLog, useWatchLog } from '../../erfolge-log';
import { useNoteFinished } from '../../hooks';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { bauernHand, partyRound } from '../saved/from-table';
import { type TableExtras, extrasFrom } from '../table-extras';
import { BauernBoard } from './BauernScreen';
import { BauernGamesField, BauernRulesEditor, loadBauernSetup } from './SkatSetup';
import { BAUERN_PLAYERS, BauernHostCore, type OnlineBauernTable, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from './bauern-online';
import { useSkatPrefs } from './skat-prefs';
import { BAUERN_MORE_GAMES, bauernCanRematch, bauernFinished } from './skat-table';

type Start = { rules: OnlineBauernTable['rules']; games: number } & TableExtras;

function Lobby({ lobby, onStart }: { lobby: LobbyProps; onStart: (o: Start) => void }) {
  const [o, setO] = useState(useHouseSetup<Start>(loadBauernSetup, (h) => ({ rules: sanitizeBauernRules(h.rules), games: sanitizeBauernGames(h.rounds), ...extrasFrom(h) })));
  const { names } = lobby;
  return (
    <LobbyFrame
      lobby={lobby}
      game="bauernskat"
      seats={
        <SeatList names={names} free={0}>
          {names.length < BAUERN_PLAYERS && <li className="small">frei: dein Gegner</li>}
        </SeatList>
      }
      min={BAUERN_PLAYERS}
      blocked={names.length > BAUERN_PLAYERS}
      waitingFor="dein Gegner"
      hidden="verdeckte"
      openOnly
      onStart={() => onStart(o)}
    >
      <BauernGamesField games={o.games} onChange={(games) => setO({ ...o, games })} />
      <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
      <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
      <h3 className="sub">Regeln</h3>
      <BauernRulesEditor rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
    </LobbyFrame>
  );
}

type Props = OnlineTableProps<OnlineBauernTable, BauernAction>;

function PlayerBoard({ t, me: p, act, onNext, onRematch, onMore, nextLabel }: Props) {
  const [{ deck }] = useSkatPrefs();
  const me = p as BauernSeat;
  const opponent = t.players[otherBauernSeat(me)]!.name;
  useRoundLog(t.history.length, opponent);
  return (
    <BauernBoard
      table={t}
      me={me}
      deck={deck}
      act={act}
      onNext={onNext}
      opponent={opponent}
      kontraWait={!!t.kontraWait}
      tips={!!t.tips}
      nextLabel={nextLabel}
      after={<AfterGame hand={bauernHand(t, me, deck, t.players)} round={partyRound(t)} me={me} name={() => opponent} wishes={t.rematch} onRematch={bauernCanRematch(t) ? onRematch : undefined} />}
      end={
        <>
          <div className="row">
            <DoneButton />
          </div>
          <PlayOn players={t.players} me={me} more={t.more} games={BAUERN_MORE_GAMES} onMore={onMore} />
        </>
      }
    />
  );
}

/** Der Tisch für Zuschauer: Teilnehmer 0 sitzt unten. Mehr als die beiden sieht man nicht (`bauernView`). */
function WatchBoard({ t }: Pick<Props, 't'>) {
  const [{ deck }] = useSkatPrefs();
  useWatchLog(t.history.length, true);
  return <BauernBoard table={t} watched={t.players[0]!.name} opponent={t.players[1]!.name} kontraWait={!!t.kontraWait} act={() => {}} onNext={() => {}} deck={deck} />;
}

function Table(online: Props) {
  const [open, setOpen] = useState<'settings' | 'stats' | 'rules' | null>(null);
  const { t, me } = online;
  useNoteFinished(me >= 0 && bauernFinished(t));
  return (
    <OnlineFrame online={online} game="bauernskat" open={open} setOpen={setOpen} stats={false} help={null} openOnly>
      {me < 0 ? <WatchBoard t={t} /> : <PlayerBoard {...online} />}
    </OnlineFrame>
  );
}

const KIT: OnlineKit<OnlineBauernTable, BauernAction> = {
  no: (t) => t.history.length,
  players: (t) => t.players,
  free: (t, gone) => {
    const p = t.standIns.find((i) => gone.includes(i));
    return p === undefined ? undefined : `Du kannst den Platz von ${t.players[p]!.name} übernehmen.`;
  },
  Table,
};

export const BauernSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} onStart={(o) => sendStart(p.s, { rounds: o.games, level: 'mittel', rules: o.rules }, o)} />;
export const BauernOnlineHost = (p: HostProps) => <OnlineHost {...p} game="bauernskat" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} onStart={(o) => open(new BauernHostCore(room, newOnlineBauernTable(room.names(), o)))} />} />;
export const BauernClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
