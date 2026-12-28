/**
 * Eigenes Spielerprofil auf diesem Gerät und der Abgleich mit dem Spielerkonto. Die Zahlen kommen aus den Aufzeichnungen,
 * die es ohnehin gibt (Jahresrückblick, Skat-Archiv, Statistik der anderen Spiele). An den Server geht je Gerät nur die
 * Summe, die den vorigen Stand dieses Geräts ersetzt; so zählt nichts doppelt.
 */
import { type Account, liga, onAccountChange } from './account';
import { type Figure } from './figure';
import { ERFOLGE, type ErfolgeData, reached } from './erfolge';
import { erfolgeAccount, onErfolgeSynced } from './erfolge-store';
import { ME, addTally, loadParties, type StatGame, type Tally } from './games/party-stats';
import { loadSkatArchive, loadSkatRatings, skatStats } from './games/skat/skat-stats';
import { loadOnline } from './online-choice';
import { loadRatings } from './persist';
import { type FormPoint, type OwnProfile, type OwnedCard, type ProfileList, type ProfileLook, type PublicProfile, type Ranks, type Stats, DEFAULT_LOOK, FORM_MAX, cleanLook, cleanStats, statsSince } from './profile';
import { readJson, savedStore, writeJson } from './storage';
import { allRounds } from './year';

/** Spielerkonto auf dem Server dieser App, sonst null. */
export const profileAccount = erfolgeAccount;

/** Der eigene Name: aus dem Spielerkonto, sonst der unter „Online spielen“ eingetragene; '' ohne beides. */
export const ownName = (): string => profileAccount()?.name ?? loadOnline().name.trim();

// ---------- Zahlen dieses Geräts ----------

const latest = (form: FormPoint[]) => form.sort((a, b) => a[0] - b[0]).slice(-FORM_MAX);

function dokoStats(): Stats[keyof Stats] {
  const tally: Tally = { spiele: 0, siege: 0, entschieden: 0, punkte: 0, ansagen: 0, ansagenFalsch: 0, bekannt: 0, soli: 0, soliPlus: 0 };
  const add = (f: string, n = 1) => (tally[f] = tally[f]! + n);
  const form: FormPoint[] = [];
  for (const r of allRounds()) {
    // Eingelesene Spielberichte des alten Programms sind keine Spiele in dieser App.
    if (r.est === 'bericht') continue;
    for (const g of r.games) {
      const points = g.pts[r.me];
      if (g.k === 'kein' || points == null || g.bot?.includes(r.me)) continue;
      const won = g.re && g.win !== undefined ? (g.win === 're') === g.re.includes(r.me) && g.win !== null : null;
      add('spiele');
      add('punkte', points);
      add('bekannt');
      if (won !== null) add('entschieden');
      if (won) add('siege');
      if (g.ann?.some(([p]) => p === r.me)) {
        add('ansagen');
        if (won === false) add('ansagenFalsch');
      }
      if (g.k === 'solo' && g.by === r.me) {
        add('soli');
        if (won) add('soliPlus');
      }
      form.push([Date.parse(r.t) + g.s * 1000, points]);
    }
  }
  return { tally, form: latest(form) };
}

function skatOwn(): Stats[keyof Stats] {
  const archive = loadSkatArchive();
  const s = skatStats(archive).find((x) => x.key === ME);
  if (!s) return undefined;
  const { farbe, grand, null: nul } = s.byKind;
  const tally: Tally = { spiele: s.games, listen: s.lists, erster: s.listWins, punkte: s.points, allein: s.solo, alleinPlus: s.soloWon, farbe: farbe.n, farbePlus: farbe.won, grand: grand.n, grandPlus: grand.won, null: nul.n, nullPlus: nul.won };
  const form = archive.flatMap((l) => {
    const me = l.keys.indexOf(ME);
    // Das Archiv kennt nur das Ende der Liste; Millisekunden halten die Spiele in ihrer Reihenfolge.
    return l.games.flatMap((g, i): FormPoint[] => (g.type !== 'eingepasst' && g.seats.includes(me) ? [[Date.parse(l.t) + i - l.games.length, g.scores[me] ?? 0]] : []));
  });
  return { tally, form: latest(form) };
}

function partyOwn(game: StatGame): Stats[keyof Stats] {
  let tally: Tally = {};
  const form: FormPoint[] = [];
  for (const p of loadParties(game)) {
    const mine = p.tally[p.keys.indexOf(ME)];
    if (!mine) continue;
    tally = addTally(tally, mine);
    if (p.done) form.push([Date.parse(p.t), game === 'maumau' || game === 'schwimmen' || game === 'romme' || game === 'dog' ? (mine.erster ? 1 : -1) : (mine.punkte ?? 0)]);
  }
  return { tally, form: latest(form) };
}

/** Alles, was dieses Gerät aufgezeichnet hat. */
export const deviceStats = (): Stats =>
  cleanStats({ doppelkopf: dokoStats(), skat: skatOwn(), schafkopf: partyOwn('schafkopf'), maumau: partyOwn('maumau'), stiche: partyOwn('stiche'), schwimmen: partyOwn('schwimmen'), romme: partyOwn('romme'), dog: partyOwn('dog') });

const localRanks = (): Ranks => ({ doppelkopf: loadRatings().ratings[ME], skat: loadSkatRatings().ratings[ME] });

export const ownedCards = (d: ErfolgeData): OwnedCard[] => ERFOLGE.flatMap((e) => (reached(d, e) ? [{ id: e.id, tier: reached(d, e) - 1 }] : []));

// ---------- Gespeicherter Stand ----------

interface Saved {
  look: ProfileLook;
  /** Hier geändert und noch nicht beim Server. */
  dirty: boolean;
  /** Konto, für das dieses Gerät zählt (null: noch keins, dann gehört ihm später alles bisher Gezählte). */
  account: string | null;
  /** Kennzeichen dieses Geräts für das Konto; bei jedem Wechsel ein neues. */
  dev: string;
  /** Stand beim Wechsel des Kontos: Was davor war, gehört jemand anderem. */
  base: Stats;
  since: number;
  /** Letzte Antwort des Servers. */
  server: Omit<OwnProfile, 'look'> | null;
}

const newDev = () => Math.random().toString(36).slice(2, 10);
const KEY = 'doppelkopf.profil.v1';
const saved = savedStore<Saved>(KEY, (raw) => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Saved>;
  const s = r.server;
  return {
    look: cleanLook(r.look),
    dirty: r.dirty === true,
    account: typeof r.account === 'string' ? r.account : null,
    dev: typeof r.dev === 'string' ? r.dev : newDev(),
    base: cleanStats(r.base),
    since: typeof r.since === 'number' ? r.since : 0,
    server: s && typeof s === 'object' ? { since: Number(s.since) || 0, others: cleanStats(s.others), ranks: s.ranks ?? {} } : null,
  };
});

/** Stand für das angemeldete Konto; ein anderes Konto fängt hier bei null an. */
function current(a: Account | null): Saved {
  const s = saved.get();
  if (!a || s.account === a.id) return s;
  const next: Saved = s.account === null ? { ...s, account: a.id } : { look: DEFAULT_LOOK, dirty: false, account: a.id, dev: newDev(), base: deviceStats(), since: Date.now(), server: null };
  saved.set(next);
  return next;
}

/** Eigenes Profil, wie es sich ohne Anfrage zeigen lässt. */
export function ownProfile(): { look: ProfileLook; stats: Stats[]; ranks: Ranks; since: number | null; /** Erst ab hier (ms) gehört Gespieltes auf diesem Gerät zu diesem Konto. */ from: number } {
  const a = profileAccount();
  const s = current(a);
  const all = deviceStats();
  if (!a) return { look: s.look, stats: [all], ranks: localRanks(), since: null, from: 0 };
  const local = localRanks();
  const ranks = { doppelkopf: s.server?.ranks.doppelkopf ?? local.doppelkopf, skat: s.server?.ranks.skat ?? local.skat };
  return { look: s.look, stats: [s.server?.others ?? {}, statsSince(all, s.base, s.since)], ranks, since: s.server?.since || null, from: s.since };
}

/** Vor dem Anmelden mit einem neuen Konto: was beim Anlegen gewählt wurde. Geht mit dem ersten Abgleich an den Server. */
export function startProfile(a: Account, change: Partial<ProfileLook>): void {
  const s = current(a);
  saved.set({ ...s, look: cleanLook({ ...s.look, ...change }), dirty: true });
}

export function setLook(change: Partial<ProfileLook>): void {
  const s = current(profileAccount());
  saved.set({ ...s, look: cleanLook({ ...s.look, ...change }), dirty: true });
}

/** Eigene Figur; geht beim Hinsetzen an den Online-Tisch. */
export const ownFigure = (): Figure | null => current(profileAccount()).look.figure;

/** Meldet jede neue Figur, auch wenn sie beim Abgleich vom Konto kommt. */
export function onFigureChange(cb: () => void): () => void {
  let last = JSON.stringify(ownFigure());
  return saved.subscribe(() => {
    const now = JSON.stringify(ownFigure());
    if (now === last) return;
    last = now;
    cb();
  });
}

// ---------- Server ----------

const ask = <T>(a: Account, op: string, body: Record<string, unknown> = {}) => liga<T>(a.server, op, { secret: a.secret, ...body });

/** Zahlen und Aussehen mit dem Konto abgleichen. Liefert eine Fehlermeldung oder null. */
export async function syncProfile(): Promise<string | null> {
  const a = profileAccount();
  if (!a) return null;
  const s = current(a);
  try {
    const { look, ...server } = await ask<OwnProfile>(a, 'profil', { dev: s.dev, stats: statsSince(deviceStats(), s.base, s.since), ...(s.dirty ? { look: s.look } : {}) });
    const now = saved.get();
    if (profileAccount()?.id !== a.id || now.account !== a.id) return null;
    // Während der Anfrage noch einmal geändert: Das hier Gewählte bleibt und geht beim nächsten Mal mit.
    const changed = JSON.stringify(now.look) !== JSON.stringify(s.look);
    saved.set({ ...now, server, ...(changed ? {} : { look: cleanLook(look), dirty: false }) });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Profile, die ich ansehen darf. */
export const loadProfiles = (a: Account): Promise<ProfileList> => ask(a, 'profil-liste');
export const loadProfile = (a: Account, id: string): Promise<PublicProfile> => ask(a, 'profil-von', { id });

/** Beim Start, nach dem Anmelden und nach jedem Spiel (zusammen mit den Erfolgen). */
export function setupProfileSync(): void {
  const sync = () => void syncProfile();
  onErfolgeSynced(sync);
  onAccountChange((now) => now && sync());
  sync();
}

/** Konto gelöscht: Was hier gezählt wurde, geht in ein später angelegtes Konto über; wer es sehen darf, wird dort neu gewählt. */
export function releaseProfile(account: string): void {
  const s = saved.get();
  if (readJson<Saved>(KEY)?.account === account) writeJson(KEY, { ...s, look: { ...s.look, audience: DEFAULT_LOOK.audience }, account: null, dev: newDev(), server: null, dirty: true });
}

const HERE_MS = 4 * 60_000;
/** Dem Server sagen, an welchem Online-Tisch ich sitze: So findet er Mitspieler, die ihr Profil dort zeigen. */
export function atTable(code: string | null): (() => void) | undefined {
  if (!code) return undefined;
  const tell = (now: string | null) => {
    const a = profileAccount();
    if (a) void ask(a, 'profil-tisch', { code: now }).catch(() => undefined);
  };
  tell(code);
  const timer = setInterval(() => tell(code), HERE_MS);
  return () => {
    clearInterval(timer);
    tell(null);
  };
}
