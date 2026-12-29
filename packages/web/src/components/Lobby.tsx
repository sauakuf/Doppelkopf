/** Bausteine des Online-Warteraums, gemeinsam für Doppelkopf und Skat. */
import { type ReactNode, useContext, useState } from 'react';
import { type BotLevel, BOT_LEVELS, BOT_STYLES, type RuleSet, tableSize } from '@doppelkopf/engine';
import { useBroad } from '../hooks';
import type { NetConfig } from '../net/transport';
import { friendsServer } from '../friends';
import { CARD_GAMES, type CardGame } from '../net/protocol';
import { BroadHead } from './BroadHead';
import { FriendsDialog } from './Friends';
import { tableLink } from '../table-link';
import { onlineLevel } from '../online-level';
import { withOwnTag } from '../own-rules';
import type { OnlineSetup } from '../table-logic';
import type { OnlineSession } from './Online';
import { Du, LobbyModeCtx, NotInTurnier, useHouseSetup } from './LobbyMode';
import { Check } from './Field';
import { MoveTimeField } from './TableExtras';
import { LevelHelp, LevelSelect, RoundsField, SeatsField, StyleSelect } from './Setup';
import { RulesEditor } from './RulesEditor';
import { TextShareButton } from './Share';
import { PRESETS, sanitizeRules } from '../rules';

/** Einladungstext: der Link zum Tisch, dazu der Code. Ohne Webadresse: wo man klickt, und am eigenen Server dessen Adresse. */
const inviteText = (game: string, code: string, cfg: NetConfig, link: string | null) =>
  link ? `Komm an meinen ${game}-Tisch! ${link}\nOder unter „Online spielen“ den Code ${code} eingeben.` : `Komm an meinen ${game}-Tisch! Zahnrad → „Mit anderen spielen“ → „Online spielen“ → ${cfg.way === 'server' ? `„Über eigenen Server“ mit der Adresse ${cfg.serverUrl.trim()} → ` : ''}Code ${code}`;

/** Kopf des Warteraums: Code zum Weitergeben und Knopf „Link teilen“. */
export function RoomCode({ s, game, children }: { s: Pick<OnlineSession, 'code' | 'cfg'>; game: string; children?: ReactNode }) {
  const link = tableLink(s.code, s.cfg);
  const friendsAt = friendsServer(s.cfg);
  const [inviting, setInviting] = useState(false);
  const inEditor = useContext(LobbyModeCtx);
  const kind = (Object.keys(CARD_GAMES) as CardGame[]).find((g) => CARD_GAMES[g].name === game);
  if (inEditor) return null;
  return (
    <>
      <p>{link ? 'Schick deinen Mitspielern den Link, oder gib ihnen diesen Code:' : 'Gib deinen Mitspielern diesen Code:'}</p>
      <p className="room-code" aria-label="Spielcode">
        {s.code}
      </p>
      <div className="row">
        <TextShareButton title={`${game}-Tisch`} label={link ? 'Link teilen' : 'Einladung teilen'} text={() => inviteText(game, s.code, s.cfg, link)} />
        {friendsAt && <button onClick={() => setInviting(true)}>Freunde einladen</button>}
      </div>
      {inviting && friendsAt && <FriendsDialog server={friendsAt} table={{ code: s.code, way: s.cfg.way, ...(kind ? { game: kind } : {}) }} onClose={() => setInviting(false)} />}
      {children}
    </>
  );
}

/**
 * Was der Gastgeber eines Doppelkopf-Tischs vor dem Start einstellt. Gewinnchance und Tipps hängen am Namen (im Raum
 * eindeutig), denn im Warteraum rücken die Plätze nach, wenn jemand geht.
 */
export interface DokoLobbyChoice extends Required<Omit<OnlineSetup, 'winChance' | 'tips'>> {
  winChance: string[];
  tips: string[];
  rules: RuleSet;
}

export function useDokoLobbyChoice() {
  const own = (): DokoLobbyChoice => ({
    seats: 4,
    rounds: 4,
    level: onlineLevel('doppelkopf', BOT_LEVELS),
    style: 'normal',
    winChance: [],
    tips: [],
    rules: structuredClone(PRESETS[0]!.rules),
    moveTime: 0,
  });
  return useState<DokoLobbyChoice>(
    useHouseSetup(own, (h) => ({
      seats: h.seats ?? 4,
      rounds: h.rounds ?? 4,
      level: BOT_LEVELS.find((l) => l === h.level) ?? 'mittel',
      style: BOT_STYLES.find((x) => x === h.style) ?? 'normal',
      winChance: h.winChance ?? [],
      tips: h.tips ?? [],
      rules: sanitizeRules(h.rules),
      moveTime: h.moveTime ?? 0,
    })),
  );
}

/** Auswahl für den Start: Namen werden zu Teilnehmer-Nummern. */
export function onlineSetup(c: DokoLobbyChoice, names: readonly string[]): OnlineSetup & { rules: RuleSet } {
  const players = (picked: readonly string[]) => names.flatMap((n, i) => (picked.includes(n) ? [i] : []));
  return { ...c, winChance: players(c.winChance), tips: players(c.tips), rules: withOwnTag(c.rules) };
}

const toggle = (list: string[], name: string, on: boolean) => (on ? [...list, name] : list.filter((x) => x !== name));

/** Inhalt eines Warteraums. Am Computer: wer da ist, Einstellungen und Regeln nebeneinander; sonst alles untereinander. */
export function LobbyColumns({ room, seats, rules, watch, children }: { room?: ReactNode; seats: ReactNode; rules?: ReactNode; watch?: ReactNode; children: ReactNode }) {
  const broad = useBroad();
  return (
    <div className={`wide-form lobby-form${rules ? '' : ' two'}`}>
      <section>
        {room}
        {seats}
        {broad && !rules && watch}
      </section>
      <section>
        <BroadHead>Einstellungen</BroadHead>
        {children}
        {broad && rules && watch}
      </section>
      {rules && (
        <>
          <h3 className="sub rules-head">Regeln</h3>
          {rules}
        </>
      )}
      {!broad && watch}
    </div>
  );
}

/** Am Tisch, Zeitlimit, Runden, Computer und Regeln eines Doppelkopf-Warteraums. */
export function DokoLobbySettings({ names, choice, onChange, room, watch, levels = BOT_LEVELS }: { room?: ReactNode; watch?: ReactNode; names: string[]; choice: DokoLobbyChoice; onChange: (c: DokoLobbyChoice) => void; levels?: readonly BotLevel[] }) {
  const set = (part: Partial<DokoLobbyChoice>) => onChange({ ...choice, ...part });
  const seats = tableSize(names.length, choice.seats);
  return (
    <LobbyColumns
      room={room}
      watch={watch}
      rules={<RulesEditor rules={choice.rules} onChange={(rules) => set({ rules })} />}
      seats={
        <NotInTurnier>
          <h3 className="sub">Am Tisch</h3>
          <ol className="lobby">
            {names.map((n, i) => (
              <li key={n + i} className="lobby-player">
                <span>
                  {n}
                  <Du i={i} />
                </span>
                <Check className="small" checked={choice.winChance.includes(n)} onChange={(on) => set({ winChance: toggle(choice.winChance, n, on) })}>
                  Gewinnchance
                </Check>
                <Check className="small" checked={choice.tips.includes(n)} onChange={(on) => set({ tips: toggle(choice.tips, n, on) })}>
                  Tipps
                </Check>
              </li>
            ))}
            {Array.from({ length: seats - names.length }, (_, i) => (
              <li key={'c' + i} className="small">
                frei: Computer
              </li>
            ))}
          </ol>
          <p className="small">Gewinnchance: zeigt diesem Spieler bei der Solowahl, wie gut seine Karten für jedes Solo sind. Tipps: Dieser Spieler bekommt den Knopf „💡 Tipp“.</p>
        </NotInTurnier>
      }
    >
      <NotInTurnier>
        <SeatsField seats={seats} min={names.length} onChange={(n) => set({ seats: n })} />
      </NotInTurnier>
      <MoveTimeField value={choice.moveTime} onChange={(moveTime) => set({ moveTime })} />
      <RoundsField value={choice.rounds} seats={seats} onChange={(rounds) => set({ rounds })} />
      {names.length < seats && (
        <>
          <label className="field">
            Computer
            <LevelSelect level={choice.level} levels={levels} onChange={(level) => set({ level })} />
            <StyleSelect label="Spielweise der Computer" style={choice.style} onChange={(style) => set({ style })} />
          </label>
          <LevelHelp levels={levels} />
        </>
      )}
    </LobbyColumns>
  );
}
