import type { ReactNode } from 'react';
import { type BotVote, EXTRA_SEAT, type JoinInfo, type JoinVote, type LevelVote } from '../net/protocol';
import type { HostRoom } from '../net/room';
import type { ClientStatus } from '../net/useClientGame';
import type { OnlineSession } from './Online';
import { LEVEL_LABEL } from './Setup';

/** Wer am laufenden Tisch einsteigen möchte, und was man selbst dazu tun kann. */
export interface JoinProps {
  info?: JoinInfo;
  onVote: (yes: boolean) => void;
  /** Nur Zuschauer: schon fürs nächste Geben vorgemerkt? Fehlt, wenn kein Platz frei ist. */
  joining?: boolean;
  /** Nur Zuschauer: Kein Platz ist frei, die anderen müssen zustimmen (`nein`: haben sie diesmal nicht). */
  extra?: 'fragen' | 'nein';
  /** Welcher Platz frei ist, wenn es kein Computerplatz ist (Bauernskat). */
  free?: string;
  onJoin?: (on: boolean) => void;
}

/** Beim Gastgeber am eigenen Gerät. */
export const hostJoins = (room: HostRoom): JoinProps => ({ info: room.joinInfo(), onVote: (yes) => room.joinVoteFrom(0, yes) });

/** Bei Mitspielern und Zuschauern. */
export const clientJoins = (s: Extract<OnlineSession, { kind: 'client' }>, st: Pick<ClientStatus, 'joins' | 'joining' | 'joinExtra'>): JoinProps => ({
  info: st.joins,
  onVote: (yes) => s.link.send({ t: 'joinvote', yes }),
  joining: st.joining,
  extra: st.joinExtra,
  onJoin: (on) => s.link.send({ t: 'join', on }),
});

/**
 * Hinweis, wenn Mitspieler die Verbindung verloren haben. Standard: Der Tisch wartet auf sie. Wer will,
 * startet eine Abstimmung, den Spieler durch einen Computer zu ersetzen; stimmen alle anderen zu,
 * zieht ein Computer, bis er zurück ist. Ebenso, wenn jemand selbst kurz weg muss („Kurz weg“ im Menü):
 * Die anderen stimmen zu, ein Computer spielt, bis er „Ich bin zurück“ drückt.
 */
export function AwayBar({
  names,
  me,
  gone,
  isReplaced,
  brb = [],
  readOnly = false,
  botVote,
  onVote,
  onBrb,
  levelVote,
  onLevelVote,
  joins,
}: {
  names: string[];
  me: number;
  /** Wer keine Verbindung hat. */
  gone: number[];
  /** Zieht für diesen Teilnehmer gerade ein Computer? Sonst wartet der Tisch auf ihn. */
  isReplaced: (p: number) => boolean;
  /** Verbunden, aber „kurz weg“: Ein Computer spielt auf eigenen Wunsch für sie. */
  brb?: number[];
  /** Zuschauer: nur die Hinweise, wer weg ist, ohne Abstimmungen. */
  readOnly?: boolean;
  botVote: BotVote | null | undefined;
  onVote: (target: number, yes: boolean) => void;
  /** „Kurz weg“ zurückziehen bzw. „Ich bin zurück“ (false). */
  onBrb?: (on: boolean) => void;
  /** Laufende Abstimmung über die Spielstärke eines Computers. */
  levelVote?: LevelVote | null;
  onLevelVote?: (yes: boolean) => void;
  joins?: JoinProps;
}) {
  const away = gone.filter((p) => !isReplaced(p));
  const replaced = gone.filter(isReplaced);
  const selfVote = botVote?.self && !readOnly ? botVote : null;
  const shownLevelVote = readOnly ? null : levelVote;
  const joinVote = joins?.info?.vote;
  const mayJoin = readOnly && joins?.joining !== undefined;
  const next = joins?.info?.next ?? [];
  // Bin ich der Einzige, steht unten schon „Du bist beim nächsten Geben dabei“.
  const joinNext = mayJoin && joins.joining && !joins.extra && next.length === 1 ? [] : next;
  if (!away.length && !replaced.length && !brb.length && !selfVote && !shownLevelVote && !joinVote && !joinNext.length && !mayJoin && !(readOnly && joins?.extra)) return null;
  const list = listOf(names);
  const vote = !readOnly && botVote && !botVote.self && away.includes(botVote.target) ? botVote : null;
  const others = brb.filter((p) => p !== me);
  const back = () => onBrb?.(false);
  return (
    <div className="net-note away-bar" role="status">
      {joinVote && <JoinVoteRow names={names} me={me} vote={joinVote} readOnly={readOnly} onVote={joins.onVote} />}
      {joinNext.map((j) => (
        <div key={j.name}>{j.seat === EXTRA_SEAT ? `${j.name} spielt ab dem nächsten Geben mit.` : `${j.name} steigt beim nächsten Geben für ${names[j.seat]} ein.`}</div>
      ))}
      {mayJoin && (
        <div className="away-row">
          <span>{joins.extra ? (joins.joining ? 'Du hast gefragt, ob du ab dem nächsten Geben mitspielen darfst.' : 'Mitspielen geht, wenn alle am Tisch zustimmen.') : joins.joining ? 'Du bist beim nächsten Geben dabei.' : (joins.free ?? 'Ein Computerplatz ist frei.')}</span>
          <button onClick={() => joins.onJoin?.(!joins.joining)}>{joins.joining ? 'Doch nur zuschauen' : joins.extra ? 'Fragen, ob du mitspielen darfst' : 'Ab dem nächsten Geben mitspielen'}</button>
        </div>
      )}
      {readOnly && joins?.extra === 'nein' && <div>Diesmal waren nicht alle einverstanden, dass du mitspielst. Nach dem nächsten Geben kannst du noch einmal fragen.</div>}
      {brb.includes(me) && (
        <div className="away-row">
          <span>Ein Computer spielt für dich, solange du weg bist.</span>
          <button className="primary" onClick={back}>
            Ich bin zurück
          </button>
        </div>
      )}
      {others.length > 0 && (
        <div>
          {list(others)} {others.length === 1 ? 'ist' : 'sind'} kurz weg, ein Computer spielt solange.
        </div>
      )}
      {selfVote && <BrbVoteRow names={names} me={me} vote={selfVote} onVote={onVote} onWithdraw={back} />}
      {replaced.length > 0 && <div>{list(replaced)} {replaced.length === 1 ? 'ist' : 'sind'} nicht verbunden, ein Computer spielt solange.</div>}
      {away
        .filter((p) => p !== vote?.target)
        .map((p) => (
          <div key={p} className="away-row">
            <span>
              {names[p]} hat die Verbindung verloren. Wir warten auf die Rückkehr.
            </span>
            {!vote && !readOnly && (
              <button onClick={() => onVote(p, true)} title="Alle anderen müssen zustimmen. Kommt der Spieler zurück, übernimmt er wieder.">
                Durch Computer ersetzen?
              </button>
            )}
          </div>
        ))}
      {vote && (
        <div className="away-row">
          <span>
            Abstimmung: {names[vote.target]} durch einen Computer ersetzen, bis er zurück ist. Dafür: {list(vote.yes)}
            {stillOpen(names, vote)}
          </span>
          {vote.yes.includes(me) ? (
            <button onClick={() => onVote(vote.target, false)}>Abbrechen</button>
          ) : (
            <VoteButtons onVote={(yes) => onVote(vote.target, yes)} />
          )}
        </div>
      )}
      {shownLevelVote && <LevelVoteRow names={names} me={me} vote={shownLevelVote} onVote={onLevelVote ?? (() => {})} />}
    </div>
  );
}

const listOf = (names: string[]) => (ps: number[]) => ps.map((p) => names[p] ?? `Spieler ${p + 1}`).join(', ');

const openOf = (vote: { needed: number[]; yes: number[] }) => vote.needed.filter((p) => !vote.yes.includes(p));

/** Wer noch abstimmen muss, als Zusatz zum Satz. */
const stillOpen = (names: string[], vote: { needed: number[]; yes: number[] }) => (openOf(vote).length > 0 ? ` · offen: ${listOf(names)(openOf(vote))}` : '');

function VoteButtons({ yes = 'Dafür', no = 'Dagegen', onVote }: { yes?: string; no?: string; onVote: (yes: boolean) => void }) {
  return (
    <span className="away-buttons">
      <button className="primary" onClick={() => onVote(true)}>
        {yes}
      </button>
      <button onClick={() => onVote(false)}>{no}</button>
    </span>
  );
}

/** „Kurz weg“: Ein Spieler bittet, dass ein Computer für ihn spielt; alle anderen verbundenen Menschen stimmen zu. */
function BrbVoteRow({ names, me, vote, onVote, onWithdraw }: { names: string[]; me: number; vote: BotVote; onVote: (target: number, yes: boolean) => void; onWithdraw: () => void }) {
  const list = listOf(names);
  const open = openOf(vote);
  if (vote.target === me)
    return (
      <div className="away-row">
        <span>
          Du hast gefragt, ob ein Computer kurz für dich spielen darf.{open.length > 0 && ` Warte auf ${list(open)}.`}
        </span>
        <button onClick={onWithdraw}>Zurückziehen</button>
      </div>
    );
  return (
    <div className="away-row">
      <span>
        {names[vote.target]} muss kurz weg und fragt, ob solange ein Computer für {names[vote.target]} spielen darf.
        {vote.yes.length > 0 && ` Dafür: ${list(vote.yes)}`}
        {stillOpen(names, vote)}
      </span>
      {!vote.yes.includes(me) && <VoteButtons yes="Einverstanden" no="Nein" onVote={(yes) => onVote(vote.target, yes)} />}
    </div>
  );
}

/** So viele am Tisch, und wer dann aussetzt: „zu fünft, und reihum setzt einer aus“. */
export const tableOf = (n: number): string => `zu ${['fünft', 'sechst', 'siebt'][n - 5] ?? n}, und reihum ${n === 5 ? 'setzt einer' : `setzen ${n === 6 ? 'zwei' : 'drei'}`} aus`;

/** Jemand möchte einsteigen, mitten im Spiel oder auf einem zusätzlichen Platz; alle verbundenen Menschen am Tisch stimmen ab. */
function JoinVoteRow({ names, me, vote, readOnly, onVote }: { names: string[]; me: number; vote: JoinVote; readOnly: boolean; onVote: (yes: boolean) => void }) {
  const bot = names[vote.seat];
  const extra = vote.seat === EXTRA_SEAT;
  return (
    <div className="away-row">
      <span>
        {extra ? (
          `${vote.name} möchte ab dem nächsten Geben mitspielen. Dann ${readOnly ? 'sind sie' : 'seid ihr'} ${tableOf(names.length + 1)}. ${vote.name} fängt bei 0 Punkten an.`
        ) : (
          <>
            {vote.name} möchte sofort für {bot} ({vote.vacant ? 'nicht verbunden' : 'Computer'}) einsteigen.{' '}
            {vote.again ? `Dann sagt ${vote.name} selbst an, und wer nach ${bot} schon dran war, sagt noch einmal an.` : `${vote.name} spielt dann ab dem jetzigen Stand weiter.`}
          </>
        )}
        {vote.yes.length > 0 && ` Dafür: ${listOf(names)(vote.yes)}`}
        {vote.yes.length > 0 && stillOpen(names, vote)}
      </span>
      {!readOnly && !vote.yes.includes(me) && <VoteButtons yes={extra ? 'Einverstanden' : 'Ja, sofort'} no={extra ? 'Nein' : 'Später'} onVote={onVote} />}
    </div>
  );
}

/** Abstimmung: Spielstärke eines Computers (oder aller) ändern; gilt, wenn alle verbundenen Menschen zustimmen. */
function LevelVoteRow({ names, me, vote, onVote }: { names: string[]; me: number; vote: LevelVote; onVote: (yes: boolean) => void }) {
  const who = vote.target === -1 ? 'alle Computer' : (names[vote.target] ?? 'Computer');
  return (
    <div className="away-row">
      <span>
        Abstimmung: {who} auf „{LEVEL_LABEL[vote.level]}“ stellen (Vorschlag von {vote.by === me ? 'dir' : names[vote.by]}). Dafür: {listOf(names)(vote.yes)}
        {stillOpen(names, vote)}
      </span>
      {vote.yes.includes(me) ? (
        <button onClick={() => onVote(false)}>{vote.by === me ? 'Zurückziehen' : 'Abbrechen'}</button>
      ) : (
        <VoteButtons onVote={onVote} />
      )}
    </div>
  );
}

/** Für Mitspieler: Hinweis bei eigener Verbindungsstörung oder fehlendem Gastgeber, sonst `children` (die AwayBar). */
export function ClientNetNote({ reconnecting, hostGone, children }: { reconnecting: boolean; hostGone: boolean; children: ReactNode }) {
  if (reconnecting) return <NetNote>Verbindung unterbrochen, verbinde neu … Du behältst deinen Platz und deine Karten.</NetNote>;
  if (hostGone) return <NetNote>Der Gastgeber ist gerade nicht verbunden. Sobald er zurück ist, geht es weiter.</NetNote>;
  return <>{children}</>;
}

/** Für den Gastgeber: Störung der Verbindung, sonst `children` (die AwayBar). */
export function HostNetNote({ error, children }: { error: string | null; children: ReactNode }) {
  return error ? <NetNote>{error}</NetNote> : <>{children}</>;
}

/** Hinweiszeile am Tisch. */
export function NetNote({ children }: { children: ReactNode }) {
  return (
    <div className="net-note" role="status">
      {children}
    </div>
  );
}
