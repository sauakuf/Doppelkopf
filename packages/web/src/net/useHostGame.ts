import { useEffect, useMemo, useRef, useState } from 'react';
import { type BotLevel, type QuitChoice, setQuitRequest } from '@doppelkopf/engine';
import { type Table, type TableControl, useTable } from '../useTable';
import { PLAY_ON_MS, addSeat, advanceOnline, applyLevelVote, attentionOf, canAddCircle, canAddSeat, extraSeats, humansOf, levelTargets, moreAgreed, playOn, readyNeeded, resolveVote, seatInfos, takeOverSeat, voteMore, wishRematch, withComputer, withdrawQuit } from '../table-logic';
import { viewFor, viewForWatcher } from './redact';
import type { HostRoom } from './room';

/**
 * Online als Gastgeber: Die Partie läuft hier. Züge der Mitspieler kommen über den Raum, der Stand
 * geht nach jeder Änderung an alle. Weiter geht es, wenn alle Menschen „Nächstes Spiel“ gedrückt
 * haben; abgestimmt wird über das Aufhören, wenn alle ihre Stimme abgegeben haben. Wer die Verbindung
 * verliert, wird bis zur Rückkehr von einem Computer vertreten.
 */
export function useHostGame(room: HostRoom, initial: () => Table, opts: { blockMs: number; reveal?: boolean; paused: boolean }): TableControl {
  const ctl = useTable(initial, { ...opts, persist: false });
  const { table } = ctl;
  const ref = useRef(table);
  ref.current = table;
  const gameKey = table.session.games.length;
  const [ready, setReady] = useState<number[]>([]);
  const [votes, setVotes] = useState<Record<number, QuitChoice>>({});
  const playOnAt = useRef(0);
  const [, setPresenceTick] = useState(0);
  useEffect(() => setReady([]), [gameKey, table.session.finished]);
  const markReady = (p: number) => setReady((r) => (r.includes(p) ? r : [...r, p]));
  useEffect(() => {
    if (!table.pendingVote) setVotes({});
  }, [table.pendingVote]);

  useEffect(() => {
    room.setHandlers({
      act: (p, action) => {
        const t = ref.current;
        // Wer vertreten wird („kurz weg“), zieht nicht selbst.
        if (action.seat !== t.next.seatPlayers.indexOf(p) || t.session.players[p]?.computer) return;
        ctl.actRemote(action);
      },
      ready: (p, game) => {
        if (game === ref.current.session.games.length) goOn(p);
      },
      rematch: (p, game, on) => {
        if (game === ref.current.session.games.length) wantRematch(p, on);
      },
      quit: (p, wanted) => {
        // Nach dem Spiel zählt „Ich möchte aufhören“ zugleich als „weiter“.
        if (wanted && ref.current.game.phase === 'finished' && !ref.current.pendingVote) markReady(p);
        ctl.update((t) => ({ ...t, session: setQuitRequest(t.session, p, wanted) }));
      },
      vote: (p, choice) => setVotes((v) => ({ ...v, [p]: choice })),
      withdraw: (p) => withdraw(p),
      more: (p, rounds) => wantMore(p, rounds),
      // Wer geht, behält seinen Platz (der Tisch wartet); ein Computer übernimmt erst nach der Abstimmung.
      presence: (p, online) => {
        if (online && ref.current.session.players[p]?.computer) ctl.update((t) => withComputer(t, p, false));
        setPresenceTick((n) => n + 1);
      },
      replace: (p) => ctl.update((t) => withComputer(t, p, true)),
      computers: () => levelTargets(ref.current),
      setLevel: (target, level) => ctl.update((t) => applyLevelVote(t, target, level)),
      seats: () => seatInfos(ref.current),
      take: (p, name) => ctl.update((t) => takeOverSeat(t, p, name)),
      extra: () => extraSeats(ref.current),
      mayAdd: () => canAddSeat(ref.current),
      add: (name) => ctl.update((t) => addSeat(t, name)),
    });
  });

  // Der Wunsch zählt zugleich als „Weiter“; sind alle bereit, entscheidet `advance`, ob es die Revanche gibt.
  const wantRematch = (p: number, on: boolean) => {
    if (ref.current.game.phase !== 'finished') return;
    ctl.update((t) => wishRematch(t, p, on));
    markReady(p);
  };
  // Beim letzten Spiel heißt „weiter“: zur Siegerehrung, also doch keine weiteren Runden.
  const goOn = (p: number) => {
    if (!ref.current.session.finished && ref.current.session.more) ctl.update((t) => voteMore(t, p, 0));
    markReady(p);
  };
  // In der Abrechnung des letzten Spiels zählt der Wunsch nach weiteren Runden zugleich als „weiter“.
  const wantMore = (p: number, rounds: number) => {
    if (rounds > 0 && canAddCircle(ref.current)) markReady(p);
    ctl.update((t) => voteMore(t, p, rounds));
  };
  const withdraw = (p: number) => ctl.update((t) => withdrawQuit(t, p));

  // Alle bereit: nächstes Spiel geben.
  // Wer gerade nicht verbunden ist, hält „Weiter“ und das Abstimmen über das Aufhören nicht auf.
  const humans = humansOf(table).filter((h) => room.isOnline(h));
  const allReady = table.game.phase === 'finished' && !table.pendingVote && readyNeeded(table, humans).every((h) => ready.includes(h));
  useEffect(() => {
    if (!allReady) return;
    playOnAt.current = Date.now() + PLAY_ON_MS;
    ctl.update((t) => advanceOnline(t, humans));
  }, [allReady]);
  // Alle haben abgestimmt: auswerten.
  const allVoted = !!table.pendingVote && humans.every((h) => votes[h]);
  useEffect(() => {
    if (allVoted) ctl.update((t) => resolveVote(t, humansOf(t).filter((h) => room.isOnline(h)).map((h) => votes[h]!)));
  }, [allVoted]);

  // Nach dem Rundenende: Alle möchten weiterspielen.
  const allMore = moreAgreed(table, humans);
  useEffect(() => {
    if (!allMore) return;
    const go = () => ctl.update((t) => (t.session.more ? playOn(t, t.session.more.rounds) : t));
    // Gleich nach dem letzten Spiel kurz warten, damit alle das Rundenende sehen und die Partie als beendet zählen.
    const wait = playOnAt.current - Date.now();
    if (wait <= 0) return go();
    const id = window.setTimeout(go, wait);
    return () => window.clearTimeout(id);
  }, [allMore]);

  // Stand an alle schicken.
  useEffect(() => {
    // Frisch gegeben: Wer auf einen Platz wartet, steigt jetzt ein; der neue Stand folgt gleich.
    if (room.dealt(table.game.phase === 'finished')) return;
    const voted = Object.keys(votes).map(Number);
    room.sendState((p) => viewFor(table, p), ready, voted, attentionOf(table, ready, voted), (look) => viewForWatcher(table, look));
  }, [table, ready, votes]);

  const names = (ps: number[]) => ps.map((p) => table.session.players[p]!.name).join(', ');
  const waitingFor = readyNeeded(table, humans).filter((h) => !ready.includes(h));
  const myQuit = table.session.quitRequested?.[0] ?? false;
  return useMemo(
    () => ({
      ...ctl,
      continueSession: () => goOn(0),
      rematch: (on: boolean) => wantRematch(0, on),
      vote: (choice: QuitChoice) => setVotes((v) => ({ ...v, 0: choice })),
      withdraw: () => withdraw(0),
      more: (rounds: number) => wantMore(0, rounds),
      playingOn: allMore,
      toggleQuitRequest: () => ctl.update((t) => ({ ...t, session: setQuitRequest(t.session, 0, !myQuit) })),
      nextLabel: ready.includes(0) && waitingFor.length ? `Warte auf ${names(waitingFor)}` : undefined,
      proposeLevel: (target: number, level: BotLevel) => room.levelVoteFrom(0, target, level, true),
      levelVote: room.levelVote,
      voteWaiting: votes[0] ? `Deine Stimme ist abgegeben. Warte auf ${names(humans.filter((h) => !votes[h]))}.` : undefined,
    }),
    [ctl, ready, votes, myQuit, table, allMore, room.levelVote],
  );
}
