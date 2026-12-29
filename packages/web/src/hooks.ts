import { type RefObject, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { type Contract, type GameState, type Party, type SchweinLevel, allPlays } from '@doppelkopf/engine';
import { type Table, actorOf, allDeclared, announcementTracker, declaredTracker, gameKeyOf } from './useTable';
import { type Prefs } from './prefs';
import { PrefsCtx } from './prefs-context';
import { type EventSounds, intensityOf, playAnnounceSound, playDeclaredSound, playReminderSound, playSound } from './notify';
import { SOLO_LABEL, announcementLabel } from './labels';

import { noteOnlineFinished } from './konto-frage';
import { nameOf } from './table-info';

/** Merkt sich eine zu Ende gespielte Online-Partie, siehe konto-frage.ts. */
export function useNoteFinished(finished: boolean): void {
  useEffect(() => {
    if (finished) noteOnlineFinished();
  }, [finished]);
}

const FINDING_WIN = { erster: 'den ersten fremden Stich', fehl: 'den ersten Fehlstich', trumpf: 'den ersten Trumpfstich' } as const;

/** Erinnert per Ton (und Hervorhebung), wenn der Mensch lange nicht reagiert. */
export function useReminder(table: Table, prefs: Prefs, paused = false): boolean {
  const g = table.game;
  const mine = !paused && actorOf(g) === table.human && g.phase !== 'finished';
  return useNudge(g, !mine ? 0 : g.phase === 'playing' ? prefs.remindPlaySec : prefs.remindDeclareSec, prefs);
}

/** Alle `seconds` Sekunden (0 = nie) Signal und Vibration, bis sich `step` ändert. Liefert, ob schon erinnert wurde. */
export function useNudge(step: unknown, seconds: number, prefs: Pick<Prefs, 'reminderSound' | 'vibrate'>): boolean {
  const sound = prefs.reminderSound;
  const [nudge, setNudge] = useState(false);
  useEffect(() => {
    setNudge(false);
    if (seconds <= 0) return;
    const id = window.setInterval(() => {
      setNudge(true);
      playReminderSound(sound);
      if (prefs.vibrate) buzz(200);
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [step, seconds, sound, prefs.vibrate]);
  return nudge;
}

/** So viele Menschen braucht ein Tisch ohne Computer. */
const LOBBY_MIN = { doppelkopf: 4, skat: 3, bauernskat: 2, schafkopf: 4, maumau: 2, stiche: 3, schwimmen: 2, romme: 2, dog: 2 } as const;

/**
 * Warteraum: Erinnerungssignal, sobald genug Menschen für das Spiel da sind, und bei jedem weiteren.
 * Wer selbst gerade dazukommt, hört nichts: Die erste Liste ist nur der Ausgangspunkt.
 */
export function useLobbySound(names: readonly string[], game: keyof typeof LOBBY_MIN, waiting: boolean): void {
  const { reminderSound, sounds } = useContext(PrefsCtx);
  const count = names.length;
  const before = useRef(0);
  useEffect(() => {
    const prev = before.current;
    before.current = count;
    if (waiting && prev > 0 && count > prev && count >= LOBBY_MIN[game]) {
      if (sounds.warteraum === 'erinnerung') playReminderSound(reminderSound);
      else playSound(sounds.warteraum);
    }
  }, [count, game, waiting, reminderSound, sounds.warteraum]);
}

/** Kurz vibrieren, wo das Gerät es kann (Android; iPhones haben keine Vibration für Webseiten). */
function buzz(pattern: number | number[]): void {
  try {
    // Erst nach einer Berührung erlaubt; vorher würde der Browser nur warnen.
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
    if (active) navigator.vibrate?.(pattern);
  } catch {
    // ohne Vibration weiter
  }
}

/** Vibration, wenn du an den Zug kommst und wenn du einen Stich bekommst. */
export function useVibration(table: Table, prefs: Prefs, paused = false): void {
  const g = table.game;
  useTurnBuzz(!paused && actorOf(g) === table.human && g.phase !== 'finished', g.tricks.filter((t) => t.winner === table.human).length, prefs.vibrate);
}

/** Vibration, sobald `mine` wahr wird und sobald `won` (eigene Stiche) steigt. */
export function useTurnBuzz(mine: boolean, won: number, on: boolean): void {
  const wasMine = useRef(mine);
  const before = useRef(won);
  useEffect(() => {
    if (on && mine && !wasMine.current) buzz(35);
    wasMine.current = mine;
  }, [mine, on]);
  useEffect(() => {
    if (on && won > before.current) buzz([25, 70, 25]);
    before.current = won;
  }, [won, on]);
}

/** Was am Tisch zu hören ist: `game` kennzeichnet das Spiel, die Zahlen steigen im Lauf des Spiels. */
export interface TableEvents {
  game: number | string;
  /** Gelegte Karten. */
  laid: number;
  /** Fertige Stiche. */
  tricks?: number;
  /** Eigene Stiche. */
  won?: number;
  mine: boolean;
  over: boolean;
}

/** Töne für Karte, Stich, „Du bist dran“ und Spielende, je nach Einstellung. Beim Öffnen des Tisches bleibt es still. */
export function useTableSounds({ game, laid, tricks = 0, won = 0, mine, over }: TableEvents, sounds: EventSounds): void {
  const before = useRef<Required<TableEvents> | null>(null);
  useEffect(() => {
    const prev = before.current;
    before.current = { game, laid, tricks, won, mine, over };
    if (!prev) return;
    const same = prev.game === game;
    let at = 0;
    if (same && laid > prev.laid) {
      playSound(sounds.karte);
      at = 0.25;
    }
    if (same && tricks > prev.tricks) {
      playSound(won > prev.won ? sounds.stich : sounds.stichAndere, at);
      at += 0.35;
    }
    if (same && over && !prev.over) playSound(sounds.ende, at);
    else if (mine && !over && !(same && prev.mine)) playSound(sounds.dran, at);
  }, [game, laid, tricks, won, mine, over]);
}

export interface Banner {
  key: number;
  text: string;
  party: Party | 'info' | 'pig';
  intensity: number;
  /** Höchste neu gefallene Schwein-Stufe, für das Bild in der Einblendung. */
  pig?: SchweinLevel;
}

const PIG_LABEL = { schwein: 'Schweine', superschwein: 'Superschweine', hyperschwein: 'Hyperschweine', wildsau: 'Wildsau' } as const;
const RANK_LABEL: Record<string, string> = { A: 'Ass', '10': '10', K: 'König', D: 'Dame', B: 'Bube', '9': '9' };

/** Schweine gelten erst als angesagt, wenn ihr Halter die erste solche Karte legt. */
export function revealedSchweine(g: GameState): GameState['schweine'] {
  const plays = allPlays(g);
  return g.schweine.filter((p) => plays.some((x) => x.seat === p.holder && x.card.suit === p.suit && x.card.rank === p.rank));
}

/** Text für die Einblendung der Schweine, z. B. „Computer 2: Schweine! (Karo Ass)“. */
export function schweineNews(g: GameState, name: (seat: number) => string): string | null {
  const shown = revealedSchweine(g);
  if (shown.length === 0) return null;
  return shown.map((p) => `${name(p.holder)}: ${PIG_LABEL[p.level]}! (${p.suit === 'karo' ? 'Karo' : p.suit} ${RANK_LABEL[p.rank] ?? p.rank})`).join(' · ');
}

/** Text für die große Einblendung, wenn ein Vorbehalt feststeht oder eine Hochzeit geklärt ist. */
export function contractNews(c: Contract | null, name: (seat: number) => string): string | null {
  if (!c) return null;
  // „Du“ braucht die zweite Person und im Satz den passenden Fall: „Du hast …“, „… heiratet dich“, „von dir“.
  const does = (seat: number, du: string, other: string) => `${name(seat)} ${name(seat) === 'Du' ? du : other}`;
  const obj = (seat: number, du: string) => (name(seat) === 'Du' ? du : name(seat));
  switch (c.type) {
    case 'hochzeit':
      // Der Findungsstich wird noch gewählt; danach kommt die Meldung vollständig.
      if (c.finding === null) return null;
      if (c.clarifiedAtTrick === null) return `${name(c.hochzeiter)}: Hochzeit! Partner wird, wer ${FINDING_WIN[c.finding ?? 'erster']} gewinnt.`;
      // Die Meldung zu „Bonn spezial“ sagt schon, wer jetzt allein spielt.
      if (c.dissolved) return null;
      return c.partner === null
        ? `Kein Partner gefunden: ${does(c.hochzeiter, 'spielst', 'spielt')} allein.`
        : `${does(c.partner, 'heiratest', 'heiratet')} ${obj(c.hochzeiter, 'dich')}!`;
    case 'solo':
      return `${name(c.soloist)}: ${SOLO_LABEL[c.kind]}${c.pflicht ? ' (Pflicht)' : ''}!`;
    case 'armut':
      return c.partner === null ? `${name(c.poor)}: Armut!` : `${does(c.partner, 'nimmst', 'nimmt')} die Armut von ${obj(c.poor, 'dir')}.`;
    case 'geschmissen':
      return c.reason === 'schmeissen' ? `${does(c.seat, 'hast', 'hat')} geschmissen.` : 'Niemand nimmt die Armut: neu geben.';
    default:
      return null;
  }
}

/** Was gerade für die Parteien gilt: der Vertrag oder, sobald sie gestochen hat, die zweite Pik Dame („Bonn spezial“). */
export const gameNews = (g: GameState, name: (seat: number) => string): string | null => {
  if (!g.bonn) return contractNews(g.contract, name);
  const who = name(g.bonn.seat);
  return `Zweite Pik Dame: ${who} ${who === 'Du' ? 'spielst' : 'spielt'} jetzt allein!`;
};

/**
 * Meldet neue An- und Absagen: Einblendung (zurückgegeben) und Ton, je nach Einstellung.
 * `summary`: Was nach der Abfrage gespielt wird, zeigt die Übersicht in der Tischmitte; dazu kommt nur ein Signal.
 */
export function useAnnounceBanner(table: Table, prefs: Prefs, summary = false): Banner | null {
  const anns = table.game.announcements;
  const tracker = useRef(announcementTracker());
  const [banner, setBanner] = useState<Banner | null>(null);
  useEffect(() => {
    if (!tracker.current(gameKeyOf(table), anns.length)) return;
    const a = anns[anns.length - 1]!;
    const intensity = intensityOf(a.level, anns.length);
    const who = nameOf(table, a.seat);
    const label = announcementLabel(a.level, a.party);
    setBanner({ key: Date.now(), text: who === 'Du' ? `Du sagst ${label}!` : `${who}: ${label}!`, party: a.party, intensity });
    if (prefs.notifySound) playAnnounceSound(intensity, prefs.announceSound);
  }, [anns, table, prefs.notifySound, prefs.announceSound]);
  // Vorbehalte, Klärung der Hochzeit und Schweine
  const name = (seat: number) => nameOf(table, seat);
  const news = gameNews(table.game, name);
  const pigs = schweineNews(table.game, name);
  // Der Letzte hat gemeldet: ein Harfenakkord, auch wenn alle gesund sind.
  const key = gameKeyOf(table);
  const done = allDeclared(table.game);
  const declared = useRef(declaredTracker());
  useEffect(() => {
    if (declared.current(key, done) && summary && prefs.notifySound) playDeclaredSound();
  }, [key, done, summary, prefs.notifySound]);
  const lastNews = useRef<{ key: number; text: string | null; pigs: string | null; levels: SchweinLevel[] } | null>(null);
  useEffect(() => {
    const key = gameKeyOf(table);
    const prev = lastNews.current;
    const levels = revealedSchweine(table.game).map((p) => p.level);
    lastNews.current = { key, text: news, pigs, levels };
    // Beim ersten Anzeigen eines laufenden Spiels nichts nachmelden.
    if (!prev) return;
    const same = prev.key === key;
    // Die zweite Pik Dame („Bonn spezial“) kommt erst im Spiel, die Übersicht zeigt sie nicht.
    const opening = summary && !table.game.bonn && allDeclared(table.game) && !(same && prev.text);
    const newText = news && !opening && !(same && prev.text === news) ? news : null;
    const newPigs = pigs && !(same && prev.pigs === pigs) ? pigs : null;
    if (!newText && !newPigs) return;
    setBanner({
      key: Date.now(),
      text: [newText, newPigs].filter(Boolean).join(' '),
      party: newPigs && !newText ? 'pig' : 'info',
      intensity: newPigs ? 2 : 1,
      pig: newPigs ? levels.find((l) => !(same && prev.levels.includes(l))) : undefined,
    });
    if (prefs.notifySound) playAnnounceSound(newPigs ? 2 : 1, prefs.announceSound);
  }, [news, pigs, table, summary, prefs.notifySound, prefs.announceSound]);
  const hideAfter = Math.max(1600, prefs.blockSeconds * 1000);
  useEffect(() => {
    if (!banner) return;
    // Vorbehalte (Hochzeit, Solo, Armut) bleiben 3 Sekunden länger stehen: Da gibt es mehr zu lesen.
    const id = window.setTimeout(() => setBanner(null), hideAfter + (banner.party === 'info' || banner.party === 'pig' ? 3000 : 0));
    return () => window.clearTimeout(id);
  }, [banner, hideAfter]);
  return banner;
}

/** Aufgeklapptes Menü schließen, wenn man daneben tippt oder Escape drückt. */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
}

/** Kurze Rückmeldung, die nach `ms` von selbst verschwindet. */
export function useFlash(ms: number): [string | null, (text: string) => void] {
  const [shown, setShown] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!shown) return;
    const id = window.setTimeout(() => setShown(null), ms);
    return () => window.clearTimeout(id);
  }, [shown, ms]);
  return [shown?.text ?? null, (text) => setShown({ text })];
}

/** Takt für die Vorschauen in den Einstellungen. */
export function useTick(ms: number): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setN((x) => x + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return n;
}

/** Platz für breite Dialoge am Computer; größere Schrift braucht entsprechend mehr. */
export function useBroad(): boolean {
  const { textScale } = useContext(PrefsCtx);
  const query = `(min-width: ${11 * textScale}px)`;
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia?.(query);
      m?.addEventListener('change', changed);
      return () => m?.removeEventListener('change', changed);
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}

/**
 * Siegerehrung vor dem Endstand: nur, wenn die Partie gerade eben zu Ende gegangen ist, nicht beim Wiederöffnen eines alten Endstands.
 * Wird danach doch weitergespielt, gibt es am neuen Ende wieder eine.
 */
export function useCeremony(finished: boolean, allowed: boolean): { plays: boolean; end: () => void; possible: boolean } {
  const [due, setDue] = useState(!finished);
  if (!finished && !due) setDue(true);
  const { animate } = useContext(PrefsCtx);
  const possible = allowed && animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const plays = finished && due && possible;
  // Abgelehnt bleibt abgelehnt: Wer im Endstand die Animationen einschaltet, bekommt sie erst beim nächsten Mal.
  if (finished && due && !plays) setDue(false);
  return { plays, end: () => setDue(false), possible };
}
