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
  /** `soli` (gewonnene Arten), `dog-zahl` (Spielerzahlen mit Sieg), `tage` (JJJJ-MM-TT), `konten` (Kürzel der Konten von Mitspielern; früher `freunde` nach Namen), `tagessiege` (setzt der Server). */
  sets: Record<string, string[]>;
  /** Erreichte Stufen („karte:0“ …) mit dem Zeitpunkt. Einmal erreicht, bleibt sie. */
  got: Record<string, number>;
}

export const emptyData = (): ErfolgeData => ({ counts: {}, best: {}, sets: {}, got: {} });

export type Group = 'Doppelkopf' | 'Skat' | 'Dog' | 'Alle Spiele' | 'Zum Schmunzeln';
export const GROUPS: readonly Group[] = ['Doppelkopf', 'Skat', 'Dog', 'Alle Spiele', 'Zum Schmunzeln'];

export interface Erfolg {
  id: string;
  name: string;
  group: Group;
  /** Was für die Stufe mit Schwelle `n` nötig ist. */
  text: (n: number) => string;
  value: (d: ErfolgeData) => number;
  /** Schwellen, aufsteigend, mit ihrer Seltenheit. */
  tiers: readonly (readonly [n: number, rarity: Rarity])[];
  /** So viele Stufen kamen später vorn dazu: Die alten behalten im Stand ihre Nummern (siehe `tierKey`). */
  added?: number;
  /** Bis zur ersten Stufe steht in der Sammlung nur „???“. */
  hidden?: true;
  /** Die Schwellen sind Stufen und keine Zahlen: kein „2 von 3“ anzeigen. */
  steps?: true;
  /** Erklärung unter den Stufen. */
  note?: string;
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

/** Eigene Schweine: ab wie vielen welche Karte erreicht ist. Zum Anpassen nur die Zahl ändern. */
const SCHWEINE = [
  ['schwein', 'Schwein', 'Ein eigenes', 5, 'common'],
  ['superschwein', 'Superschwein', 'Ein eigenes', 1, 'rare'],
  ['hyperschwein', 'Hyperschwein', 'Ein eigenes', 1, 'epic'],
  ['wildsau-gehabt', 'Wildsau', 'Eine eigene', 1, 'legendary'],
] as const;
const STUFE_DARUNTER = 'Es zählt, sobald die Stufe im Spiel gilt, aber nur, wenn nach euren Regeln jede Stufe auf der darunter aufbaut: Dafür musst du deren erste Karte im selben Stich abstechen.';

const DOG_GANZ = 'Es zählen nur Partien, in denen vier Figuren ins Ziel müssen.';
const DOG_KOENNER = `${DOG_GANZ} Computer als Gegner müssen mindestens „Könner“ sein.`;
const AM_STUECK = 'Dauert das Spiel länger als 16 Runden, zählen die besten 16 am Stück.';
const GANZ = 'Zählt nur in Spielen mit mindestens 10 Runden, die nicht vorzeitig beendet wurden.';
const STARK = (min: string) => `Das Spiel braucht mindestens ${min}. Die Computer müssen von Anfang an so stark sein, und du darfst weder Tipps holen noch Karten zurücknehmen.`;
const ZU_FUENFT = 'Beim Skat zu fünft brauchst du dafür mindestens 61 Augen, mit gerufenem Partner 91, auch wenn nach euren Regeln weniger reichen.';
const ZAHLWORT = ['', 'einen', 'zwei', 'drei', 'vier', 'fünf'];

const ERWIDERT = ['„Re“ oder „Kontra“', ...KLAPPE.slice(0, 4)];

/** Karte fürs Spielerkonto. Sie hat jedes Konto, auch die von vor ihrer Einführung (siehe `withAccount`). */
export const ACCOUNT_CARD = 'gestatten';
/** Stand von jemandem, der ein Spielerkonto hat. */
export const withAccount = (d: ErfolgeData): ErfolgeData => (d.best.konto ? d : { ...d, best: { ...d.best, konto: 1 } });

export const ERFOLGE: readonly Erfolg[] = [
  { id: 'treibjagd', name: 'Treibjagd', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Einen Fuchs in einem Spiel gefangen' : `${n} Füchse in einem Spiel gefangen`), value: best('fuechse'), tiers: tiers(1, 2, 3, 5, 7).from('common'), note: AM_STUECK },
  { id: 'jaeger', name: 'Jäger', group: 'Doppelkopf', text: times('Beide Füchse in einer Runde', 'gefangen'), value: count('beideFuechse'), tiers: tiers(1, 5, 20, 50).from('uncommon') },
  { id: 'fuchssammler', name: 'Gotta catch ’em all', group: 'Doppelkopf', text: (n) => `${n} Füchse insgesamt gefangen`, value: count('fuechse'), tiers: tiers(10, 25, 50, 75, 100).from('common') },
  { id: 'karlchen', name: 'Karlchens Liebling', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Den letzten Stich mit dem Kreuz Buben geholt' : `${n}‑mal in einem Spiel den letzten Stich mit dem Kreuz Buben geholt`), value: best('karlchen'), tiers: tiers(1, 2, 3, 4, 5).from('common'), note: AM_STUECK },
  { id: 'lauf', name: 'Lauf', group: 'Doppelkopf', text: (n) => `${n} Runden in Folge gewonnen`, value: best('lauf'), tiers: tiers(3, 4, 5, 7, 10).from('common'), note: 'Brichst du eine laufende Runde ab, beginnt der Lauf wieder bei null.' },
  { id: 'solist', name: 'Solist', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Ein Solo gewonnen' : `${n} Soli in einem Spiel gewonnen`), value: best('solist'), tiers: tiers(1, 2, 3, 4, 5).from('common'), note: AM_STUECK },
  { id: 'eiskalt', name: 'Eiskalt', group: 'Doppelkopf', hidden: true, text: times('Ein Solo mit genau 121 Punkten', 'gewonnen'), value: count('eiskalt'), tiers: tiers(1, 3, 10).from('rare') },
  { id: 'doppelkopf', name: 'Doppelkopf!', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Einen Stich mit mindestens 40 Punkten geholt' : `${n} Stiche mit mindestens 40 Punkten geholt`), value: count('doppelkopf'), tiers: tiers(1, 10, 50, 200, 500).from('common') },
  ...SCHWEINE.map(([id, pig, own, n, rarity]): Erfolg => ({ id, name: `${pig} gehabt`, group: 'Doppelkopf', text: times(`${own} ${pig}`, 'gehabt'), value: count(id), tiers: [[n, rarity]], ...(id !== 'schwein' && { note: STUFE_DARUNTER }) })),
  { id: 'wildsau', name: 'Wildsau', group: 'Doppelkopf', hidden: true, text: times('Alle vier Schweinestufen in einer Runde', 'erlebt'), value: count('wildsau'), tiers: tiers(1, 3).from('epic'), note: 'Zählt nur, wenn nach euren Regeln jede Stufe auf der darunter aufbaut.' },
  { id: 'gans', name: 'Fuchs, du hast die Gans gestohlen', group: 'Doppelkopf', hidden: true, text: times('Den letzten Stich mit dem eigenen Fuchs', 'geholt'), value: count('gans'), tiers: tiers(1, 5, 20).from('rare') },
  { id: 'solosammler', name: 'Solosammler', group: 'Doppelkopf', text: (n) => (n === 18 ? 'Jede Soloart gewonnen, auch die seltenen' : n === 12 ? '12 verschiedene Soloarten gewonnen, so viele wie in den Hausregeln' : `${n} verschiedene Soloarten gewonnen`), value: size('soli'), tiers: tiers(3, 6, 9, 12, 18).from('common') },
  { id: 'meisterkoch', name: 'Meisterkoch', group: 'Doppelkopf', text: times('Einen Köhler', 'gewonnen'), value: count('koehler'), tiers: tiers(1, 5, 20).from('rare') },
  { id: 'stille-wasser', name: 'Stille Wasser', group: 'Doppelkopf', hidden: true, text: times('Eine stille Hochzeit', 'gewonnen'), value: count('stille'), tiers: tiers(1, 5, 20).from('rare') },
  { id: 'grosse-klappe', name: 'Große Klappe', group: 'Doppelkopf', text: (n) => `${KLAPPE[n - 1]} angesagt und geschafft`, value: best('klappe'), steps: true, tiers: tiers(1, 2, 3, 4, 5).from('common') },
  { id: 'erst-recht', name: 'Jetzt erst recht', group: 'Doppelkopf', text: (n) => `Auf ${ERWIDERT[n - 1]} der Gegner mit „Re“ oder „Kontra“ geantwortet und gewonnen`, value: best('erwidert'), steps: true, tiers: tiers(1, 2, 3, 4, 5).from('common') },
  { id: 'spielverderber', name: 'Spielverderber', group: 'Doppelkopf', text: times('Gegen eine Absage der Gegner', 'gewonnen'), value: count('spielverderber'), tiers: tiers(1, 5, 20).from('rare'), note: 'Absagen sind „keine 90“, „keine 60“, „keine 30“ und „schwarz“. Ob du selbst etwas angesagt hast, ist egal.' },
  { id: 'zahltag', name: 'Zahltag', group: 'Doppelkopf', text: (n) => `Mindestens ${n} Punkte in einer Runde geholt, allein gegen drei ${3 * n}`, value: best('zahltag'), tiers: tiers(4, 6, 7, 8, 9).from('common'), note: 'Wer allein gegen drei spielt, etwa im Solo, bekommt die dreifachen Punkte und braucht deshalb auch dreimal so viele. Bock, Verdopplungen und Strafpunkte zählen nicht mit, und „Re“ und „Kontra“ bringen je einen Punkt.' },
  { id: 'hochzeit', name: 'Ja, ich will', group: 'Doppelkopf', text: times('Eine Hochzeit', 'gewonnen'), value: count('hochzeit'), tiers: tiers(1, 10, 50, 200, 500).from('common'), note: 'Es zählt für beide: für den, der die Hochzeit angemeldet hat, und für den Partner.' },
  { id: 'samariter', name: 'Samariter', group: 'Doppelkopf', text: times('Die Armut eines anderen mitgenommen und', 'gewonnen'), value: count('samariter'), tiers: tiers(1, 5, 20, 50).from('uncommon') },
  { id: 'hausverbot', name: 'Hausverbot', group: 'Doppelkopf', text: times('Karlchen im letzten Stich', 'gefangen'), value: count('hausverbot'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: 'Zählt, wenn es dafür nach euren Regeln einen Sonderpunkt gibt.' },
  { id: 'punktlandung', name: 'Punktlandung', group: 'Doppelkopf', text: times('Mit genau 120 oder 121 Punkten oder mit einer ganz knapp geschafften Absage', 'gewonnen'), value: count('punktlandung'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: 'Knapp geschafft sind „keine 90“ mit genau 151 Punkten, „keine 60“ mit genau 181 und „keine 30“ mit genau 211. Es zählt auch, wenn dein Partner abgesagt hat.' },
  { id: 'dullenfaenger', name: 'Dullenfänger', group: 'Doppelkopf', text: times('Mit der eigenen Herz 10 die Herz 10 eines Gegners', 'gestochen'), value: count('dullen'), tiers: tiers(1, 10, 50, 200).from('uncommon'), note: 'Geht nur, wenn nach euren Regeln die zweite Herz 10 die erste sticht.' },
  { id: 'undercover', name: 'Undercover', group: 'Doppelkopf', text: (n) => `${n === 1 ? 'Als Re gewonnen' : `${n}‑mal als Re gewonnen`} und die Kreuz Dame erst im letzten Stich gezeigt`, value: count('undercover'), tiers: tiers(1, 5, 20).from('rare'), note: 'Zählt nur in normalen Spielen, also nicht bei Solo, Hochzeit oder Armut, und nur, wenn du selbst nichts angesagt hast.' },
  { id: 'volles-haus', name: 'Volles Haus', group: 'Doppelkopf', text: (n) => (n === 1 ? 'Einen Stich aus vier Assen geholt' : `${n} Stiche aus vier Assen geholt`), value: count('vierAsse'), tiers: tiers(1, 3, 10).from('rare'), note: 'Im Asse-Solo zählt es nicht.' },
  { id: 'nullnummer', name: 'Nullnummer', group: 'Doppelkopf', hidden: true, text: (n) => (n === 1 ? 'Einen Stich mit 0 Punkten geholt' : `${n} Stiche mit 0 Punkten geholt`), value: count('nullStiche'), tiers: tiers(1, 5, 20).from('rare'), note: 'Im Neunen-Solo zählt es nicht.' },
  { id: 'bonn', name: 'Bonn Voyage', group: 'Doppelkopf', hidden: true, text: times('Mit der zweiten Pik Dame zum Alleinspieler geworden und', 'gewonnen'), value: count('bonn'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
  { id: 'reisende', name: 'Reisende soll man nicht aufhalten', group: 'Doppelkopf', hidden: true, text: times('Die zweite Pik Dame des Partners', 'nicht überstochen, obwohl es ging, und ihn so allein weiterspielen lassen'), value: count('ziehenLassen'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“ und nur, wenn schon sicher war, dass ihr zusammenspielt. Wer am Ende gewinnt, ist egal.' },
  { id: 'play-alone', name: 'You’ll never play alone', group: 'Doppelkopf', text: times('Die zweite Pik Dame des Partners', 'überstochen und ihn so nicht allein spielen lassen'), value: count('zurueckgehalten'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: 'Geht nur mit der Regel „Bonn spezial“ und nur, wenn schon sicher war, dass ihr zusammenspielt, und du auch eine Karte hattest, die sie nicht übersticht.' },
  { id: 'dodged', name: 'Dodged a bullet', group: 'Doppelkopf', text: times('Die zweite Pik Dame', 'gelegt und den Stich nicht bekommen'), value: count('dodged'), tiers: tiers(1, 10, 50, 200, 500).from('common'), note: 'Geht nur mit der Regel „Bonn spezial“ und nicht, wenn du schon vorher allein gespielt hast.' },
  { id: 'spendenaffaere', name: 'Spendenaffäre', group: 'Doppelkopf', text: times('Eine Armut mitgenommen, mit der zweiten Pik Dame zum Alleinspieler geworden und', 'gewonnen'), value: count('armutGeklaut'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
  { id: 'ausschuss', name: 'Untersuchungsausschuss', group: 'Doppelkopf', text: times('Gegen einen Alleinspieler, der sich mit einer mitgenommenen Armut abgesetzt hat,', 'gewonnen'), value: count('armutAufgedeckt'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“: Wer die Armut mitgenommen hat, muss durch die zweite Pik Dame allein spielen. Es zählt für alle drei Gegner, auch für den mit der Armut.' },
  { id: 'koalitionsbruch', name: 'Koalitionsbruch', group: 'Doppelkopf', text: times('Trotz „Re“ oder „Kontra“ des Partners mit der zweiten Pik Dame zum Alleinspieler geworden und', 'gewonnen'), value: count('koalition'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“. Dein Partner muss es angesagt haben, bevor du die Pik Dame legst.' },
  { id: 'misstrauensvotum', name: 'Misstrauensvotum', group: 'Doppelkopf', text: times('Einem Solospieler mit der zweiten Pik Dame das Solo abgenommen und', 'gewonnen'), value: count('soloGekippt'), tiers: tiers(1, 3).from('epic'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
  { id: 'palastrevolution', name: 'Palastrevolution', group: 'Doppelkopf', text: times('Einem anderen mit der zweiten Pik Dame das Damensolo abgenommen und', 'gewonnen'), value: count('damensoloGekippt'), tiers: tiers(1).from('legendary'), note: 'Geht nur mit der Regel „Bonn spezial“. Es zählt auch als Misstrauensvotum.' },
  { id: 'geplant', name: 'Von langer Hand geplant', group: 'Doppelkopf', text: times('Beide Pik Damen gehabt, selbst etwas angesagt und danach', 'mit der zweiten zum Alleinspieler geworden'), value: count('geplant'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“. Wer am Ende gewinnt, ist egal.' },
  { id: 'betrug', name: 'Vorsätzlicher Betrug', group: 'Doppelkopf', text: times('Beide Pik Damen gehabt, angesagt, mit der zweiten zum Alleinspieler geworden und', 'dabei den Fuchs des Partners gestohlen'), value: count('betrug'), tiers: tiers(1, 3).from('epic'), note: 'Geht nur mit der Regel „Bonn spezial“. Der Fuchs muss in einem deiner Stiche liegen, egal ob vor oder nach der zweiten Pik Dame. Es zählt auch als „Von langer Hand geplant“.' },
  { id: 'rosenkrieg', name: 'Rosenkrieg', group: 'Doppelkopf', text: times('Gegen den eigenen Hochzeitspartner', 'gewonnen, der mit der zweiten Pik Dame zum Alleinspieler geworden ist'), value: count('rosenkrieg'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“. Es zählt für beide: für den, der die Hochzeit angemeldet hat, und für den Partner.' },
  { id: 'rache', name: 'Rache ist süß', group: 'Doppelkopf', text: times('Ein Spiel verloren und die Revanche', 'gewonnen'), value: count('revanche'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: 'Geht nur, wenn nach euren Regeln eine Revanche erlaubt ist.' },
  { id: 'kehraus', name: 'Kehraus', group: 'Doppelkopf', text: times('Die letzten fünf Stiche', 'hintereinander selbst geholt'), value: count('kehraus'), tiers: tiers(1, 5, 20).from('rare') },
  { id: 'trittbrettfahrer', name: 'Trittbrettfahrer', group: 'Doppelkopf', hidden: true, text: times('Ohne einen einzigen eigenen Stich', 'gewonnen'), value: count('trittbrett'), tiers: tiers(1, 5, 20, 50).from('uncommon') },
  // Halbgott ist bei Doppelkopf die stärkste Stufe (intern `gott`), siehe LEVEL_LABEL.
  { id: 'gottgleich', name: 'Gottgleich', group: 'Doppelkopf', text: times('Ein ganzes Spiel gegen lauter Computer der Stufe „Halbgott“', 'gewonnen'), value: count('halbgott'), tiers: tiers(1, 5).from('epic'), note: STARK('16 Runden') },

  { id: 'handarbeit', name: 'Handarbeit', group: 'Skat', text: times('Ein Handspiel', 'gewonnen'), value: count('hand'), tiers: tiers(1, 10, 50, 200, 500).from('common'), note: ZU_FUENFT },
  { id: 'ouvertuere', name: 'Ouvertüre', group: 'Skat', text: times('Null ouvert', 'gewonnen'), value: count('ouvert'), tiers: tiers(1, 5, 20, 50).from('uncommon') },
  { id: 'hoch-gepokert', name: 'Hoch gepokert', group: 'Skat', text: (n) => `Ab ${n} gereizt und gewonnen`, value: best('gereizt'), tiers: tiers(40, 60, 80, 100, 120).from('common'), note: ZU_FUENFT },
  { id: 'grandios', name: 'Grandios', group: 'Skat', text: times('Einen Grand mit vier Buben', 'gewonnen'), value: count('grand4'), tiers: tiers(1, 5, 20).from('rare'), note: ZU_FUENFT },
  { id: 'schneiderlehre', name: 'Schneiderlehre', group: 'Skat', text: times('Schneider angesagt und', 'geschafft'), value: count('schneider'), tiers: tiers(1, 5, 20).from('rare') },
  { id: 'blasphemie', name: 'Blasphemie', group: 'Skat', hidden: true, text: times('Ein ganzes Spiel gegen lauter Computer der Stufe „Gott“', 'gewonnen'), value: count('skatGott'), tiers: tiers(1, 5).from('epic'), note: STARK('12 Spiele') },

  { id: 'koerbchen', name: 'Husch, ins Körbchen!', group: 'Dog', text: (n) => `${n.toLocaleString('de-DE')} gegnerische Figuren heimgeschickt`, value: count('dog-geschlagen'), tiers: tiers(25, 100, 250, 500, 1000).from('common') },
  { id: 'heisse-pfoten', name: 'Heiße Pfoten', group: 'Dog', text: (n) => `Mit einer einzigen 7 ${ZAHLWORT[n]} Gegner heimgeschickt`, value: best('dog-sieben'), tiers: [[1, 'common'], [2, 'rare'], [3, 'epic'], [4, 'legendary']] },
  { id: 'rudeltier', name: 'Rudeltier', group: 'Dog', text: times('Eine Partie mit Partner', 'gewonnen'), value: count('dog-team'), tiers: tiers(1, 10, 50, 200, 500).from('common'), note: DOG_GANZ },
  { id: 'einsamer-wolf', name: 'Einsamer Wolf', group: 'Dog', text: times('Ohne Partner gegen mindestens zwei Gegner', 'gewonnen'), value: count('dog-allein'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: DOG_KOENNER },
  { id: 'bunter-hund', name: 'Bunter Hund', group: 'Dog', text: (n) => (n === 5 ? 'Mit jeder Spielerzahl gewonnen, von zu zweit bis zu sechst' : `Mit ${ZAHLWORT[n]} verschiedenen Spielerzahlen gewonnen`), value: size('dog-zahl'), tiers: tiers(2, 3, 4, 5).from('common'), note: `Dog geht zu zweit bis zu sechst. ${DOG_GANZ}` },
  { id: 'alphatier', name: 'Alphatier', group: 'Dog', text: times('Gegen lauter Computer der Stufe „Meister“', 'gewonnen'), value: count('dog-meister'), tiers: tiers(1, 5, 20).from('rare'), note: `${DOG_GANZ} Du brauchst mindestens zwei Gegner.` },
  { id: 'stubenrein', name: 'Stubenrein', group: 'Dog', text: times('Ohne ein einziges Mal heimgeschickt zu werden', 'gewonnen'), value: count('dog-unberuehrt'), tiers: tiers(1, 5, 20).from('rare'), note: DOG_KOENNER },
  { id: 'schnauzenlaenge', name: 'Um Schnauzenlänge', group: 'Dog', text: (n) => `${n === 1 ? 'Gewonnen' : `${n}‑mal gewonnen`}, als der Gegenseite nur noch eine Figur im Ziel fehlte`, value: count('dog-haarscharf'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: DOG_KOENNER },
  { id: 'einparken', name: 'Rückwärts einparken', group: 'Dog', text: (n) => `${n.toLocaleString('de-DE')}‑mal mit einer 4 rückwärts über den eigenen Start gezogen`, value: count('dog-rueckwaerts'), tiers: tiers(10, 50, 200, 500, 1000).from('common') },
  { id: 'assistenzhund', name: 'Assistenzhund', group: 'Dog', text: (n) => (n === 1 ? 'Eine Figur des Partners ins Ziel gebracht' : `${n} Figuren des Partners ins Ziel gebracht`), value: count('dog-geholfen'), tiers: tiers(1, 10, 50, 200).from('uncommon') },
  { id: 'begossener-pudel', name: 'Begossener Pudel', group: 'Dog', hidden: true, text: times('Höchstens vier Felder vor dem eigenen Start', 'heimgeschickt worden'), value: count('dog-knappHeim'), tiers: tiers(1, 10, 50).from('common') },
  { id: 'schwanz-gebissen', name: 'In den Schwanz gebissen', group: 'Dog', hidden: true, text: (n) => (n === 1 ? 'Eine eigene Figur oder eine des Partners heimgeschickt' : `${n} eigene Figuren oder Figuren des Partners heimgeschickt`), value: count('dog-eigene'), tiers: tiers(1, 5, 20).from('uncommon') },

  { id: ACCOUNT_CARD, name: 'Gestatten!', group: 'Alle Spiele', text: () => 'Ein Spielerkonto angelegt', value: best('konto'), tiers: tiers(1).from('common') },
  { id: 'superhuman', name: 'Superhuman', group: 'Alle Spiele', text: times('Ein ganzes Spiel gegen lauter Meister (Doppelkopf) oder Großmeister (Skat)', 'gewonnen'), value: count('superhuman'), tiers: tiers(1, 5, 20).from('rare'), note: STARK('16 Runden oder 12 Spiele Skat') },
  { id: 'stammgast', name: 'Stammgast', group: 'Alle Spiele', text: (n) => `An ${n} Tagen in Folge gespielt`, value: best('serie'), tiers: tiers(7, 14, 30, 100).from('uncommon') },
  { id: 'gesellschaft', name: 'Gute Gesellschaft', group: 'Alle Spiele', text: (n) => `Mit ${n} verschiedenen Mitspielern mit Spielerkonto gespielt`, value: size('konten'), tiers: tiers(3, 10, 20, 40).from('uncommon'), added: 1 },
  { id: 'von-unten', name: 'Von ganz unten', group: 'Alle Spiele', text: times('Zur Halbzeit des Spiels Letzter und noch', 'gewonnen'), value: count('unten'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: GANZ },
  { id: 'phoenix', name: 'Phönix', group: 'Alle Spiele', text: (n) => `${n} Punkte Rückstand aufgeholt und das Spiel gewonnen`, value: best('phoenix'), tiers: tiers(10, 15, 20, 30, 40).from('common'), note: `${GANZ} Es zählt der größte Rückstand auf den Führenden im Lauf des Spiels, beim Doppelkopf wie bei „Zahltag“ ohne Bock, Verdopplungen und Strafpunkte. Die Zahlen gelten für Doppelkopf, sonst zählt entsprechend mehr: „Stiche ansagen“ 5‑mal, Schafkopf, Mau‑Mau und Rommé 10‑mal und Skat 20‑mal so viel. Schwimmen und Dog zählen nicht.` },
  { id: 'hellseher', name: 'Hellseher', group: 'Alle Spiele', text: (n) => `Bei „Stiche ansagen“ ${n} Ansagen in Folge genau getroffen`, value: best('hellseher'), tiers: tiers(3, 4, 5, 7, 10).from('common') },
  { id: 'nachteule', name: 'Nachteule', group: 'Zum Schmunzeln', hidden: true, text: times('Ein ganzes Spiel zwischen 3 und 5 Uhr nachts', 'beendet'), value: count('nachteule'), tiers: tiers(1, 5, 20).from('rare') },
  { id: 'zaungast', name: 'Zaungast', group: 'Alle Spiele', hidden: true, text: (n) => (n === 1 ? 'Online eine ganze Runde zugeschaut' : `Online ${n} ganze Runden zugeschaut`), value: count('zaungast'), tiers: tiers(1, 10, 50).from('common') },
  { id: 'hundert', name: 'Hundert voll', group: 'Alle Spiele', text: (n) => `${n.toLocaleString('de-DE')} Runden beendet`, value: count('runden'), tiers: tiers(100, 500, 1000, 2500, 5000).from('common') },
  { id: 'tagessieger', name: 'Tagessieger', group: 'Alle Spiele', text: times('Beim Blatt des Tages die meisten Punkte', 'geholt'), value: size('tagessiege'), tiers: tiers(1, 5, 20).from('rare'), note: 'Zählt, wenn mindestens drei mitgespielt haben. Der Sieger steht einen Tag später fest, weil Ergebnisse so lange nachkommen können. Dafür brauchst du ein Spielerkonto.' },

  { id: 'armer-schlucker', name: 'Armer Schlucker', group: 'Zum Schmunzeln', hidden: true, text: times('Die eigene Armut wurde mitgenommen und trotzdem', 'verloren'), value: count('armut'), tiers: tiers(1, 5, 20).from('uncommon') },
  { id: 'knapp-daneben', name: 'Knapp daneben', group: 'Zum Schmunzeln', hidden: true, text: times('Mit genau 120 Punkten', 'verloren'), value: count('daneben'), tiers: tiers(1, 5, 20).from('uncommon') },
  { id: 'familienkrach', name: 'Familienkrach', group: 'Zum Schmunzeln', text: times('Die Herz 10 des eigenen Partners', 'gestochen'), value: count('partnerDullen'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: 'Es zählt mit der zweiten Herz 10, wenn sie nach euren Regeln die erste sticht, und mit einem Schwein.' },
  { id: 'zu-frueh-gefreut', name: 'Zu früh gefreut', group: 'Zum Schmunzeln', text: times('Selbst eine Absage gemacht und', 'verloren'), value: count('absageVerloren'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: 'Absagen sind „keine 90“, „keine 60“, „keine 30“ und „schwarz“.' },
  { id: 'spesen', name: 'Außer Spesen nichts gewesen', group: 'Zum Schmunzeln', text: times('Mit der zweiten Pik Dame zum Alleinspieler geworden und', 'verloren'), value: count('bonnVerloren'), tiers: tiers(1, 5, 20, 50).from('uncommon'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
  { id: 'danke-fuer-nichts', name: 'Danke für nichts', group: 'Zum Schmunzeln', text: times('Der Partner deiner Armut ist mit der zweiten Pik Dame zum Alleinspieler geworden, und du hast', 'verloren'), value: count('armutWeg'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
  { id: 'karma', name: 'Karma', group: 'Zum Schmunzeln', text: times('Eine Armut mitgenommen, mit der zweiten Pik Dame zum Alleinspieler geworden und', 'verloren'), value: count('armutUmsonst'), tiers: tiers(1, 5, 20).from('rare'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
  { id: 'koenigin', name: 'Königin für einen Tag', group: 'Zum Schmunzeln', text: times('Einem anderen mit der zweiten Pik Dame das Damensolo abgenommen und', 'verloren'), value: count('damensoloUmsonst'), tiers: tiers(1, 3).from('epic'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
  { id: 'gerupft', name: 'Gerupft', group: 'Zum Schmunzeln', hidden: true, text: times('Beide Füchse der eigenen Partei in einer Runde', 'an die Gegner verloren'), value: count('gerupft'), tiers: tiers(1, 5, 20, 50).from('uncommon') },
  { id: 'altar', name: 'Vor dem Altar stehen gelassen', group: 'Zum Schmunzeln', hidden: true, text: times('Die eigene Hochzeit wurde', 'durch die zweite Pik Dame eines anderen aufgelöst, bevor ein Partner gefunden war'), value: count('altar'), tiers: tiers(1).from('legendary'), note: 'Geht nur mit der Regel „Bonn spezial“.' },
];

/** Unter diesem Schlüssel steht die Stufe `i` in `got`; später vorn dazugekommene zählen ins Minus. */
const tierKey = (e: Erfolg, i: number) => `${e.id}:${i - (e.added ?? 0)}`;
/** Wann die Stufe `i` erreicht war; undefined: noch nicht. Mit einer höheren gelten auch alle darunter. */
export function gotAt(d: ErfolgeData, e: Erfolg, i: number): number | undefined {
  for (let k = i; k < e.tiers.length; k++) if (d.got[tierKey(e, k)] !== undefined) return d.got[tierKey(e, k)];
  return undefined;
}
/** Erreichte Stufen einer Karte (0 = noch keine). */
export const reached = (d: ErfolgeData, e: Erfolg): number => e.tiers.filter((_, i) => gotAt(d, e, i) !== undefined).length;

/** Neu erreichte Stufen eintragen. Liefert den neuen Stand und je Karte die höchste neue Stufe. */
export function award(d: ErfolgeData, now: number): { data: ErfolgeData; fresh: { id: string; tier: number }[] } {
  const got = { ...d.got };
  const fresh: { id: string; tier: number }[] = [];
  for (const e of ERFOLGE) {
    const value = e.value(d);
    let top = -1;
    e.tiers.forEach(([n], i) => {
      if (value < n || gotAt(d, e, i) !== undefined) return;
      got[tierKey(e, i)] = now;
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
