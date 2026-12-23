/**
 * Erfolge als Sammelkarten: welche es gibt, ab wann welche Stufe erreicht ist und wie sich Stände mehrerer Geräte
 * zusammenführen lassen. Reine Funktionen, die auch der Server nutzt (server/erfolge.ts). Gezählt wird in
 * `erfolge-log.ts`, gespeichert und abgeglichen in `erfolge-store.ts`.
 */

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const RARITY_LABEL: Record<Rarity, string> = { common: 'Gewöhnlich', uncommon: 'Ungewöhnlich', rare: 'Selten', epic: 'Episch', legendary: 'Legendär' };

/**
 * Stand eines Spielers. Alles lässt sich in beliebiger Reihenfolge zusammenführen, ohne dass etwas doppelt zählt:
 * Zähler stehen je Gerät getrennt, Höchstwerte und Mengen vertragen Wiederholungen.
 */
export interface ErfolgeData {
  /** Je Gerät die dort gezählten Ereignisse. */
  counts: Record<string, Record<string, number>>;
  best: Record<string, number>;
  /** `soli` (gewonnene Arten), `tage` (JJJJ-MM-TT), `freunde` (Kürzel der Namen), `tagessiege` (setzt der Server). */
  sets: Record<string, string[]>;
  /** Erreichte Stufen („karte:0“ …) mit dem Zeitpunkt. Einmal erreicht, bleibt sie. */
  got: Record<string, number>;
}

export const emptyData = (): ErfolgeData => ({ counts: {}, best: {}, sets: {}, got: {} });

export type Group = 'Doppelkopf' | 'Skat' | 'Alle Spiele' | 'Zum Schmunzeln';
export const GROUPS: readonly Group[] = ['Doppelkopf', 'Skat', 'Alle Spiele', 'Zum Schmunzeln'];

export interface Erfolg {
  id: string;
  name: string;
  group: Group;
  /** Was für die Stufe mit Schwelle `n` nötig ist. */
  text: (n: number) => string;
  value: (d: ErfolgeData) => number;
  /** Schwellen, aufsteigend, mit ihrer Seltenheit. */
  tiers: readonly (readonly [n: number, rarity: Rarity])[];
  /** Bis zur ersten Stufe steht in der Sammlung nur „???“. */
  hidden?: true;
  /** Die Schwellen sind Stufen und keine Zahlen: kein „2 von 3“ anzeigen. */
  steps?: true;
  /** Erklärung unter den Stufen. */
  note?: string;
  /** Bild der Karte: Spielkarten oder eine große Zahl. */
  art: readonly string[] | string;
}

/** Summe eines Zählers über alle Geräte. */
export const total = (d: ErfolgeData, key: string): number => Object.values(d.counts).reduce((a, c) => a + (c[key] ?? 0), 0);

const count = (key: string) => (d: ErfolgeData) => total(d, key);
const size = (key: string) => (d: ErfolgeData) => d.sets[key]?.length ?? 0;
const best = (key: string) => (d: ErfolgeData) => d.best[key] ?? 0;
/** Satz für ein Mal, sonst mit „n-mal“. */
const times = (what: string, done: string) => (n: number) => (n === 1 ? `${what} ${done}` : `${what} ${n}‑mal ${done}`);
const tiers = (...ns: number[]) => ({ from: (first: Rarity) => ns.map((n, i) => [n, RARITIES[RARITIES.indexOf(first) + i]!] as const) });

const KLAPPE = ['„Keine 90“', '„Keine 60“', '„Keine 30“', '„Schwarz“', '„Schwarz“ im Solo'];

export const ERFOLGE: readonly Erfolg[] = [
  { id: 'treibjagd', name: 'Treibjagd', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Einen Fuchs in einem Spiel gefangen' : `${n} Füchse in einem Spiel gefangen`), value: best('fuechse'), tiers: tiers(1, 2, 3, 5, 7).from('common'), art: ['karo-A', 'karo-A'] },
  { id: 'jaeger', name: 'Jäger', group: 'Doppelkopf', text: times('Beide Füchse in einer Runde', 'gefangen'), value: count('beideFuechse'), tiers: tiers(1, 5, 20, 50).from('uncommon'), art: ['karo-A', 'karo-A'] },
  { id: 'fuchssammler', name: 'Gotta catch ’em all', group: 'Doppelkopf', text: (n) => `${n} Füchse insgesamt gefangen`, value: count('fuechse'), tiers: tiers(10, 25, 50, 75, 100).from('common'), art: ['karo-A', 'karo-A', 'karo-A', 'karo-A', 'karo-A'] },
  { id: 'karlchen', name: 'Karlchens Liebling', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Den letzten Stich mit dem Kreuz Buben geholt' : `${n}‑mal in einem Spiel den letzten Stich mit dem Kreuz Buben geholt`), value: best('karlchen'), tiers: tiers(1, 2, 3, 4, 5).from('common'), art: ['kreuz-B'] },
  { id: 'lauf', name: 'Lauf', group: 'Doppelkopf', text: (n) => `${n} Runden in Folge gewonnen`, value: best('lauf'), tiers: tiers(3, 4, 5, 7, 10).from('common'), art: ['karo-9', 'karo-10', 'karo-K', 'karo-A'] },
  { id: 'solist', name: 'Solist', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Ein Solo gewonnen' : `${n} Soli in einem Spiel gewonnen`), value: best('solist'), tiers: tiers(1, 2, 3, 4, 5).from('common'), art: ['kreuz-D'] },
  { id: 'eiskalt', name: 'Eiskalt', group: 'Doppelkopf', hidden: true, text: times('Ein Solo mit genau 121 Augen', 'gewonnen'), value: count('eiskalt'), tiers: tiers(1, 3, 10).from('rare'), art: '121' },
  { id: 'doppelkopf', name: 'Doppelkopf!', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Einen Stich mit mindestens 40 Augen geholt' : `${n} Stiche mit mindestens 40 Augen geholt`), value: count('doppelkopf'), tiers: tiers(1, 10, 50, 200, 500).from('common'), art: ['kreuz-A', 'pik-A', 'herz-A', 'herz-10'] },
  { id: 'schwein', name: 'Schwein gehabt!', group: 'Doppelkopf', text: times('Mit einem eigenen Schwein', 'gewonnen'), value: count('schwein'), tiers: tiers(1, 10, 50, 200, 500).from('common'), art: ['karo-10', 'karo-A'] },
  { id: 'wildsau', name: 'Wildsau', group: 'Doppelkopf', hidden: true, text: times('Alle vier Schweinestufen in einer Runde', 'erlebt'), value: count('wildsau'), tiers: tiers(1, 3).from('epic'), art: ['karo-A', 'karo-10', 'karo-K', 'karo-9'] },
  { id: 'solosammler', name: 'Solosammler', group: 'Doppelkopf', text: (n) => (n === 18 ? 'Jede Soloart gewonnen, auch die seltenen' : n === 12 ? '12 verschiedene Soloarten gewonnen, so viele wie in den Hausregeln' : `${n} verschiedene Soloarten gewonnen`), value: size('soli'), tiers: tiers(3, 6, 9, 12, 18).from('common'), art: ['kreuz-D', 'pik-B', 'herz-K'] },
  { id: 'meisterkoch', name: 'Meisterkoch', group: 'Doppelkopf', text: times('Einen Köhler', 'gewonnen'), value: count('koehler'), tiers: tiers(1, 5, 20).from('rare'), art: ['kreuz-K', 'kreuz-D', 'kreuz-B'] },
  { id: 'stille-wasser', name: 'Stille Wasser', group: 'Doppelkopf', hidden: true, text: times('Eine stille Hochzeit', 'gewonnen'), value: count('stille'), tiers: tiers(1, 5, 20).from('rare'), art: ['kreuz-D', 'kreuz-D'] },
  { id: 'grosse-klappe', name: 'Große Klappe', group: 'Doppelkopf', text: (n) => `${KLAPPE[n - 1]} angesagt und geschafft`, value: best('klappe'), steps: true, tiers: tiers(1, 2, 3, 4, 5).from('common'), art: ['pik-A', 'herz-B', 'karo-A'] },
  { id: 'punktlandung', name: 'Punktlandung', group: 'Doppelkopf', text: times('Mit genau 120 oder 121 Augen', 'gewonnen'), value: count('punktlandung'), tiers: tiers(1, 5, 20, 50).from('uncommon'), art: '121' },
  // Halbgott ist bei Doppelkopf die stärkste Stufe (intern `gott`), siehe LEVEL_LABEL.
  { id: 'gottgleich', name: 'Gottgleich', group: 'Doppelkopf', text: times('Ein ganzes Spiel gegen lauter Computer der Stufe „Halbgott“', 'gewonnen'), value: count('halbgott'), tiers: tiers(1, 5).from('epic'), art: ['herz-10', 'kreuz-D', 'herz-10'] },

  { id: 'handarbeit', name: 'Handarbeit', group: 'Skat', text: times('Ein Handspiel', 'gewonnen'), value: count('hand'), tiers: tiers(1, 10, 50, 200, 500).from('common'), art: ['herz-A', 'herz-10', 'herz-K', 'herz-D'] },
  { id: 'ouvertuere', name: 'Ouvertüre', group: 'Skat', text: times('Null ouvert', 'gewonnen'), value: count('ouvert'), tiers: tiers(1, 5, 20, 50).from('uncommon'), art: ['pik-7', 'pik-8', 'pik-9'] },
  { id: 'hoch-gepokert', name: 'Hoch gepokert', group: 'Skat', text: (n) => `Ab ${n} gereizt und gewonnen`, value: best('gereizt'), tiers: tiers(40, 60, 80, 100, 120).from('common'), art: ['kreuz-B', 'pik-B'] },
  { id: 'grandios', name: 'Grandios', group: 'Skat', text: times('Einen Grand mit vier Buben', 'gewonnen'), value: count('grand4'), tiers: tiers(1, 5, 20).from('rare'), art: ['kreuz-B', 'pik-B', 'herz-B', 'karo-B'] },
  { id: 'schneiderlehre', name: 'Schneiderlehre', group: 'Skat', text: times('Schneider angesagt und', 'geschafft'), value: count('schneider'), tiers: tiers(1, 5, 20).from('rare'), art: '90' },
  { id: 'blasphemie', name: 'Blasphemie', group: 'Skat', hidden: true, text: times('Ein ganzes Spiel gegen lauter Computer der Stufe „Gott“', 'gewonnen'), value: count('skatGott'), tiers: tiers(1, 5).from('epic'), art: ['pik-A', 'kreuz-B', 'herz-A'] },

  { id: 'superhuman', name: 'Superhuman', group: 'Alle Spiele', text: times('Ein ganzes Spiel gegen lauter Meister (Doppelkopf) oder Großmeister (Skat)', 'gewonnen'), value: count('superhuman'), tiers: tiers(1, 5, 20).from('rare'), art: ['kreuz-B', 'herz-A', 'pik-B'] },
  { id: 'stammgast', name: 'Stammgast', group: 'Alle Spiele', text: (n) => `An ${n} Tagen in Folge gespielt`, value: best('serie'), tiers: tiers(7, 14, 30, 100).from('uncommon'), art: '7' },
  { id: 'gesellschaft', name: 'Gute Gesellschaft', group: 'Alle Spiele', text: (n) => `Mit ${n} verschiedenen Freunden gespielt`, value: size('freunde'), tiers: tiers(10, 20, 40).from('rare'), art: ['kreuz-K', 'pik-D', 'herz-K', 'karo-D'] },
  { id: 'von-unten', name: 'Von ganz unten', group: 'Alle Spiele', text: times('Zur Halbzeit des Spiels Letzter und noch', 'gewonnen'), value: count('unten'), tiers: tiers(1, 5, 20, 50).from('uncommon'), art: ['karo-9', 'herz-10'] },
  { id: 'phoenix', name: 'Phönix', group: 'Alle Spiele', text: (n) => `${n} Punkte Rückstand aufgeholt und das Spiel gewonnen`, value: best('phoenix'), tiers: tiers(10, 15, 20, 30, 40).from('common'), note: 'Es zählt der größte Rückstand auf den Führenden im Lauf des Spiels. Die Zahlen gelten für Doppelkopf, sonst zählt entsprechend mehr: „Stiche ansagen“ 5‑mal, Schafkopf und Mau‑Mau 10‑mal und Skat 20‑mal so viel. Schwimmen zählt nicht.', art: ['herz-7', 'herz-A'] },
  { id: 'hellseher', name: 'Hellseher', group: 'Alle Spiele', text: (n) => `Bei „Stiche ansagen“ ${n} Ansagen in Folge genau getroffen`, value: best('hellseher'), tiers: tiers(3, 4, 5, 7, 10).from('common'), art: ['pik-D'] },
  { id: 'nachteule', name: 'Nachteule', group: 'Zum Schmunzeln', hidden: true, text: times('Ein ganzes Spiel zwischen 3 und 5 Uhr nachts', 'beendet'), value: count('nachteule'), tiers: tiers(1, 5, 20).from('rare'), art: '3:00' },
  { id: 'zaungast', name: 'Zaungast', group: 'Alle Spiele', hidden: true, text: (n) => (n === 1 ? 'Online eine ganze Runde zugeschaut' : `Online ${n} ganze Runden zugeschaut`), value: count('zaungast'), tiers: tiers(1, 10, 50).from('common'), art: ['back', 'back', 'back'] },
  { id: 'hundert', name: 'Hundert voll', group: 'Alle Spiele', text: (n) => `${n.toLocaleString('de-DE')} Runden beendet`, value: count('runden'), tiers: tiers(100, 500, 1000, 2500, 5000).from('common'), art: '100' },
  { id: 'tagessieger', name: 'Tagessieger', group: 'Alle Spiele', text: times('Beim Blatt des Tages die meisten Punkte', 'geholt'), value: size('tagessiege'), tiers: tiers(1, 5, 20).from('rare'), note: 'Zählt, wenn mindestens drei mitgespielt haben. Der Sieger steht einen Tag später fest, weil Ergebnisse so lange nachkommen können. Dafür brauchst du ein Spielerkonto.', art: '1.' },

  { id: 'armer-schlucker', name: 'Armer Schlucker', group: 'Zum Schmunzeln', hidden: true, text: times('Die eigene Armut wurde mitgenommen und trotzdem', 'verloren'), value: count('armut'), tiers: tiers(1, 5, 20).from('uncommon'), art: ['karo-9', 'herz-9', 'pik-9'] },
  { id: 'knapp-daneben', name: 'Knapp daneben', group: 'Zum Schmunzeln', hidden: true, text: times('Mit genau 120 Augen', 'verloren'), value: count('daneben'), tiers: tiers(1, 5, 20).from('uncommon'), art: '120' },
];

/** Erreichte Stufen einer Karte (0 = noch keine). */
export const reached = (d: ErfolgeData, e: Erfolg): number => e.tiers.filter((_, i) => d.got[`${e.id}:${i}`] !== undefined).length;

/** Neu erreichte Stufen eintragen. Liefert den neuen Stand und je Karte die höchste neue Stufe. */
export function award(d: ErfolgeData, now: number): { data: ErfolgeData; fresh: { id: string; tier: number }[] } {
  const got = { ...d.got };
  const fresh: { id: string; tier: number }[] = [];
  for (const e of ERFOLGE) {
    const value = e.value(d);
    let top = -1;
    e.tiers.forEach(([n], i) => {
      if (value < n || got[`${e.id}:${i}`] !== undefined) return;
      got[`${e.id}:${i}`] = now;
      top = i;
    });
    if (top >= 0) fresh.push({ id: e.id, tier: top });
  }
  return { data: fresh.length ? { ...d, got } : d, fresh };
}

/** Längste Folge aufeinanderfolgender Tage. */
export function longestStreak(days: readonly string[]): number {
  let max = 0;
  let run = 0;
  let last = NaN;
  for (const t of [...new Set(days)].map((d) => Date.parse(`${d}T00:00:00Z`) / 86_400_000).sort((a, b) => a - b)) {
    run = t === last + 1 ? run + 1 : 1;
    last = t;
    max = Math.max(max, run);
  }
  return max;
}

const DAYS_MAX = 400;
const SET_MAX = 1000;
const union = (key: string, a: readonly string[] = [], b: readonly string[] = []) => [...new Set([...a, ...b])].sort().slice(key === 'tage' ? -DAYS_MAX : -SET_MAX);

/** Zu einer Menge dazulegen; bei Tagen zählt die längste Folge gleich mit. */
export function addTo(d: ErfolgeData, key: string, values: readonly string[]): ErfolgeData {
  const set = union(key, d.sets[key], values);
  const sets = { ...d.sets, [key]: set };
  return key === 'tage' ? { ...d, sets, best: { ...d.best, serie: Math.max(d.best.serie ?? 0, longestStreak(set)) } } : { ...d, sets };
}

const mergeBy = (a: Record<string, number>, b: Record<string, number>, pick: (x: number, y: number) => number) => {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = k in out ? pick(out[k]!, n) : n;
  return out;
};

export function merge(a: ErfolgeData, b: ErfolgeData): ErfolgeData {
  const counts = { ...a.counts };
  // Zähler eines Geräts wachsen nur: Der größere Stand ist der neuere.
  for (const [dev, c] of Object.entries(b.counts)) counts[dev] = mergeBy(counts[dev] ?? {}, c, Math.max);
  let out: ErfolgeData = { counts, best: mergeBy(a.best, b.best, Math.max), sets: a.sets, got: mergeBy(a.got, b.got, Math.min) };
  for (const [key, values] of Object.entries(b.sets)) out = addTo(out, key, values);
  return out;
}

const KEY = /^[\w:-]{1,40}$/;
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const entries = (x: unknown, max: number) => (isRecord(x) ? Object.entries(x).filter(([k]) => KEY.test(k) && k !== '__proto__').slice(0, max) : []);
const numbers = (x: unknown) => Object.fromEntries(entries(x, 200).filter((e): e is [string, number] => Number.isFinite(e[1]) && (e[1] as number) >= 0));

/** Fremde oder gespeicherte Daten prüfen; was nicht passt, fällt weg. */
export function cleanData(raw: unknown): ErfolgeData {
  const r = isRecord(raw) ? raw : {};
  return {
    counts: Object.fromEntries(entries(r.counts, 100).map(([dev, c]) => [dev, numbers(c)])),
    best: numbers(r.best),
    sets: Object.fromEntries(entries(r.sets, 20).map(([k, v]) => [k, union(k, Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 40) : [])])),
    got: numbers(r.got),
  };
}
