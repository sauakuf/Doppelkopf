/** Dog online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { useState } from 'react';
import { Select } from '../../components/Field';
import { useHouseSetup } from '../../components/LobbyMode';
import { DoneButton } from '../../components/StartPage';
import { MoveTimeField, TipsCheck } from '../../components/TableExtras';
import { useWatchLog } from '../../erfolge-log';
import { type ClientProps, type HostProps, LobbyFrame, type LobbyProps, OnlineClient, OnlineFrame, OnlineHost, type OnlineKit, type OnlineTableProps, SeatList, type SecretLobbyProps, secretLobby, sendStart } from '../OnlineTable';
import { usePartyStats } from '../PartyStats';
import { type TableExtras, extrasFrom } from '../table-extras';
import { DogBoard } from './DogBoard';
import { DogRules } from './DogRules';
import { SetupFields } from './DogSetup';
import { DogStats, dogParty } from './DogStats';
import type { Action } from './engine';
import { BOT_MATE, DogHostCore, type OnlineDog, type OnlineSetup, mateOf, newOnlineDog, onlineSetup, participants, seatOf } from './online';
import { houseRules, loadSetup, sanitizeSetup, saveSetup } from './table';
import './dog.css';

type Start = OnlineSetup & TableExtras;

function Lobby({ lobby, onStart }: { lobby: LobbyProps; onStart: (o: Start) => void }) {
  const [o, setO] = useState(useHouseSetup<Start>(() => ({ ...loadSetup(), mate: 1 }), (h) => ({ ...onlineSetup(h), ...extrasFrom(h) })));
  const { names } = lobby;
  const seats = Math.max(o.seats, names.length);
  const mate = mateOf(o.mate, names.length, seats);
  const start = () => {
    saveSetup(sanitizeSetup(o));
    onStart({ ...o, seats });
  };
  return (
    <LobbyFrame lobby={lobby} game="dog" seats={<SeatList names={names} free={seats - names.length} />} onStart={start}>
      <SetupFields
        o={o}
        onChange={(next) => setO({ ...o, ...next })}
        humans={names.length}
        mate={
          names.length > 1 && (
            <label className="field">
              {`Partner von ${names[0]}`}
              <Select
                value={mate < names.length ? mate : BOT_MATE}
                options={[...names.slice(1).map((n, i) => [i + 1, n] as const), ...(seats > names.length ? [[BOT_MATE, 'ein Computer'] as const] : [])]}
                onChange={(next) => setO({ ...o, mate: next })}
              />
            </label>
          )
        }
      />
      <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
      <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
    </LobbyFrame>
  );
}

function Table(online: OnlineTableProps<OnlineDog, Action>) {
  const { t, me, watch, act, onNext, nextLabel } = online;
  const [open, setOpen] = useState<null | 'rules' | 'settings' | 'stats'>(null);
  const close = () => setOpen(null);
  useWatchLog(t.phase === 'finished' ? t.no : t.no - 1, me < 0);
  usePartyStats('dog', me >= 0 ? dogParty(t, seatOf(t, me)) : null, true);
  return (
    <OnlineFrame
      online={online}
      game="dog"
      open={open}
      setOpen={setOpen}
      dialogs={
        <>
          {open === 'stats' && <DogStats onClose={close} />}
          {open === 'rules' && <DogRules teams={t.teams} rules={t.rules} onClose={close} />}
        </>
      }
    >
      <DogBoard
        s={t}
        me={seatOf(t, me)}
        look={typeof watch.look === 'number' ? seatOf(t, watch.look) : watch.look}
        lookPicker={watch.lookPicker}
        no={t.no}
        tips={!!t.tips}
        paused={open !== null}
        act={act}
        end={
          <>
            {me >= 0 && (
              <button className="primary" disabled={!!nextLabel} onClick={onNext}>
                {nextLabel ?? 'Nächste Partie'}
              </button>
            )}
            <DoneButton />
          </>
        }
      />
    </OnlineFrame>
  );
}

const KIT: OnlineKit<OnlineDog, Action> = { no: (t) => t.no, players: participants, Table };

export const DogSecretLobby = (p: SecretLobbyProps) => <Lobby lobby={secretLobby(p)} onStart={(o) => sendStart(p.s, { seats: o.seats, rounds: 1, level: o.level, rules: { ...houseRules(o), mate: o.mate } }, o)} />;
export const DogOnlineHost = (p: HostProps) => <OnlineHost {...p} game="dog" kit={KIT} lobby={(lobby, room, open) => <Lobby lobby={lobby} onStart={(o) => open(new DogHostCore(room, newOnlineDog(room.names(), o)))} />} />;
export const DogClientGame = (p: ClientProps) => <OnlineClient {...p} kit={KIT} />;
