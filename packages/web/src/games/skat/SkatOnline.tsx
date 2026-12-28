/** Skat online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useContext, useEffect, useRef, useState } from 'react';
import { type GameAction, SKAT_BOT_LEVELS, type SkatBotLevel, formatOf, tablePlaces } from '@doppelkopf/skat-engine';
import { AfterGame } from '../../components/AfterGame';
import { useHouseSetup } from '../../components/LobbyMode';
import { MoveTimeField, TipsCheck } from '../../components/TableExtras';
import { AccountsContext } from '../../table-accounts';
import { awayGames } from '../away';
import { logSkatErfolge, useWatchLog } from '../../erfolge-log';
import { useNoteFinished } from '../../hooks';
import { onlineLevel, rememberOnlineLevel } from '../../online-level';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { skatHand, skatRound } from '../saved/from-table';
import { type TableExtras, extrasFrom } from '../table-extras';
import { ReizHilfe } from './ReizHilfe';
import { ScoreSheet } from './ScoreSheet';
import { SkatBoard } from './SkatScreen';
import { ROUND_CHOICES, RoundsField, SkatLevelSelect, SkatRulesEditor, VariantChoice, loadSetup } from './SkatSetup';
import { SkatStats } from './SkatStats';
import { type OnlineSkatTable, SkatHostCore, maxHumans, newOnlineSkatTable, sanitizeSkatLevel, sanitizeSkatRules, sanitizeSkatVariant } from './skat-online';
import { useSkatPrefs } from './skat-prefs';
import { listId, recordSkatList } from './skat-stats';
import { skatCanRematch } from './skat-table';

type Start = ReturnType<typeof loadSetup> & { level: SkatBotLevel } & TableExtras;

function Lobby({ lobby, min, onStart }: { lobby: LobbyProps; min: number; onStart: (o: Start) => void }) {
  const [o, setO] = useState<Start>(
    useHouseSetup<Start>(
      () => ({ ...loadSetup(), level: onlineLevel('skat', SKAT_BOT_LEVELS) }),
      (h) => ({ ...loadSetup(), rules: sanitizeSkatRules(h.rules), rounds: ROUND_CHOICES.includes(h.rounds ?? 0) ? h.rounds! : 4, variant: sanitizeSkatVariant(h.variant), level: sanitizeSkatLevel(h.level), ...extrasFrom(h) }),
    ),
  );
  const { names } = lobby;
  const variant = o.variant ?? 'normal';
  const places = tablePlaces(variant);
  const tooMany = names.length > maxHumans(variant);
  return (
    <LobbyFrame
      lobby={lobby}
      game="skat"
      seats={
        <>
          <VariantChoice variant={variant} onChange={(v) => setO({ ...o, variant: v })} />
          <SeatList names={names} free={places - names.length}>
            {variant === 'normal' && names.length === 3 && <li className="small">frei: noch ein Mensch (zu viert setzt der Geber aus)</li>}
          </SeatList>
          {tooMany && <p className="small re">Zu dritt spielen höchstens vier Menschen. Wählt „Zu fünft“ oder einer geht.</p>}
        </>
      }
      min={min}
      blocked={tooMany}
      onRemember={() => rememberOnlineLevel('skat', o.level)}
      onStart={() => onStart({ ...o, variant })}
    >
      <RoundsField rounds={o.rounds} seats={Math.max(places, names.length)} onChange={(rounds) => setO({ ...o, rounds })} />
      {names.length < places && (
        <label className="field">
          Computer
          <SkatLevelSelect level={o.level} onChange={(level) => setO({ ...o, level })} />
        </label>
      )}
      <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
      <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
      <h3 className="sub">Regeln</h3>
      <SkatRulesEditor variant={variant} rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
    </LobbyFrame>
  );
}

/** Erfolge nach jedem Spiel zählen, die beendete Online-Liste in die eigene Statistik übernehmen (einmal je Liste; Zuschauer haben nicht mitgespielt). */
function useRecordList(t: OnlineSkatTable, me: number, code: string) {
  const first = useRef(true);
  const accounts = useContext(AccountsContext);
  useEffect(() => {
    if (me >= 0) logSkatErfolge(t.session, me, t.levels, first.current, true, { accounts, away: awayGames(t, me) });
    first.current = false;
  }, [t.session.games.length, t.session.finished]);
  useEffect(() => {
    if (t.session.finished && me >= 0) recordSkatList(t.session, me, t.levels, true, `online:${code}:${listId(t.session)}`);
  }, [t.session.finished]);
  useNoteFinished(t.session.finished && me >= 0);
}

function Table(online: OnlineTableProps<OnlineSkatTable, GameAction>) {
  const { t, me, players, watch, code, act, onNext, onRematch, onMore, nextLabel } = online;
  const [prefs] = useSkatPrefs();
  const [open, setOpen] = useState<'settings' | 'sheet' | 'help' | 'rules' | 'stats' | null>(null);
  const close = () => setOpen(null);
  useRecordList(t, me, code);
  useWatchLog(t.session.games.length, me < 0);
  return (
    <OnlineFrame
      online={online}
      game="skat"
      open={open}
      setOpen={setOpen}
      tools={<button onClick={() => setOpen('sheet')}>Spielliste</button>}
      help={<button onClick={() => setOpen('help')}>Reizhilfe</button>}
      dialogs={
        <>
          {open === 'help' && <ReizHilfe format={formatOf(t.game)} deck={prefs.deck} onClose={close} />}
          {open === 'sheet' && <ScoreSheet session={t.session} deck={prefs.deck} onClose={close} />}
          {open === 'stats' && <SkatStats onClose={close} />}
        </>
      }
    >
      <SkatBoard
        table={t}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={skatHand(t, me, prefs.deck)} round={skatRound(t)} me={me} name={(p) => players[p]!.name} wishes={t.rematch} onRematch={skatCanRematch(t) && t.next.seatPlayers.includes(me) ? onRematch : undefined} />}
        onMore={onMore}
        nextLabel={nextLabel}
        deck={prefs.deck}
        onSheet={() => setOpen('sheet')}
        onHelp={() => setOpen('help')}
        tips={!!t.tips}
      />
    </OnlineFrame>
  );
}

const KIT: OnlineKit<OnlineSkatTable, GameAction> = {
  no: (t) => t.session.games.length,
  players: (t) => t.session.players,
  out: (t) => t.session.players.flatMap((_, i) => (t.next.seatPlayers.includes(i) ? [] : [i])),
  Table,
};

export const SkatSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} min={1} onStart={(o) => sendStart(p.s, { rounds: o.rounds, level: o.level, rules: o.rules, variant: o.variant }, o)} />;
export const SkatOnlineHost = (p: HostProps) => <OnlineHost {...p} game="skat" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} min={2} onStart={(o) => open(new SkatHostCore(room, newOnlineSkatTable(room.names(), o)))} />} />;
export const SkatClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
