import { type ReactNode, useMemo, useState } from 'react';
import { decimal, percent, shortDate, signed } from '../format';
import { SOLO_LABEL } from '../labels';
import { computerLabel } from '../level-names';
import { type LegacyReport, dateFromLegacyFilename, legacyToArchived, parseLegacy } from '../legacy-report';
import { type YearRound, allRounds, archivedToYear, mergeRounds, putYearRounds } from '../year';
import { type Company, type Entry, ME, type RoundCount, type Summary, announced, announcementRows, byMonth, byRound, entriesOf, highlights, pairings, playersOf, soloKinds, summarize, yearsOf } from '../year-stats';
import { Check, Select } from './Field';
import { TextShareButton } from './Share';

const tenth = (n: number) => Math.round(n * 10) / 10;
const pts = (n: number) => signed(tenth(n), decimal);
const tone = (n: number) => (tenth(n) > 0 ? 'plus' : tenth(n) < 0 ? 'minus' : '');
const winRate = (s: Summary) => percent(s.won, s.decided);
const plural = (n: number, one: string, many: string) => `${decimal(n)} ${n === 1 ? one : many}`;

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const LEVEL = { re: 'Re', kontra: 'Kontra', 1: 'keine 90', 2: 'keine 60', 3: 'keine 30', 4: 'schwarz', [-1]: 'Stufe nicht aufgezeichnet' } as Record<string | number, string>;

/** Welche Spiele die Tabelle „Nach Umlauf“ zählt. */
const TOPICS = {
  soli: { label: 'Alle Soli', pick: (e: Entry) => e.solo },
  pflicht: { label: 'Pflichtsoli', pick: (e: Entry) => e.solo && !!e.game.pflicht },
  lust: { label: 'Lustsoli', pick: (e: Entry) => e.solo && !e.game.pflicht },
  ansagen: { label: 'Spiele mit eigener Ansage', pick: announced },
  spiele: { label: 'Alle Spiele', pick: () => true },
} as const;
type Topic = keyof typeof TOPICS;

/** Spaltenköpfe und Zellen der Kennzahlen, in jeder Tabelle gleich. */
const HEAD = (
  <>
    <th className="num" title="Anteil gewonnener Spiele">Siege</th>
    <th className="num" title="Punkte im Durchschnitt je Spiel">Ø Pkt.</th>
    <th className="num" title="Mittlerer Wert: Die Hälfte der Spiele brachte mehr, die Hälfte weniger">Median</th>
  </>
);
function Cells({ s }: { s: Summary }) {
  if (!s.n) return <><td className="num">–</td><td className="num">–</td><td className="num">–</td></>;
  return (
    <>
      <td className="num">{winRate(s)}</td>
      <td className={`num ${tone(s.avg)}`}>{pts(s.avg)}</td>
      <td className={`num ${tone(s.median)}`}>{pts(s.median)}</td>
    </>
  );
}

/** Anzahl mit Balken: Anteil an der längsten Zeile, daneben Zahl und Prozent. */
function Bar({ n, max, total }: { n: number; max: number; total: number }) {
  return (
    <td className="year-bar">
      <span className="track" aria-hidden="true">{n > 0 && <i style={{ width: `${(n / max) * 100}%` }} />}</span>
      <span className="num">{n ? `${n} (${percent(n, total)})` : '0'}</span>
    </td>
  );
}

function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="stats-scroll">
      <table>
        <thead>
          <tr>{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Jahresrückblick: Soli, Runden, Paarungen und Ansagen eines Jahres, für jeden Spieler einzeln wählbar. */
export function YearView({ rounds: given, now = new Date() }: { rounds?: readonly YearRound[]; now?: Date }) {
  const [rounds, setRounds] = useState(() => given ?? allRounds());
  const years = useMemo(() => yearsOf(rounds), [rounds]);
  const [pickedYear, setYear] = useState<number | null>(null);
  const year = pickedYear ?? years[0] ?? now.getFullYear();
  const [company, setCompany] = useState<Company>('alle');
  const [picked, setPlayer] = useState(ME);
  const [topic, setTopic] = useState<Topic>('soli');
  const [count, setCount] = useState<RoundCount>('vorn');
  const [defenders, setDefenders] = useState(false);

  const all = useMemo(() => entriesOf(rounds, year, company), [rounds, year, company]);
  const players = useMemo(() => playersOf(all), [all]);
  // Der gewählte Spieler kann im anderen Jahr oder an den anderen Tischen fehlen.
  const player = players.some((p) => p.key === picked) ? picked : (players[0]?.key ?? ME);
  const mine = useMemo(() => all.filter((e) => e.key === player), [all, player]);
  const pairs = useMemo(() => pairings(all, defenders), [all, defenders]);
  const importer = <ReportsImport onDone={() => setRounds(given ?? allRounds())} />;

  if (!years.length)
    return (
      <div className="stats year">
        <p>Noch keine Spiele aufgezeichnet. Ab jetzt zählt jedes Spiel, gegen Computer und online.</p>
        {importer}
      </div>
    );

  const total = summarize(mine);
  const soli = mine.filter((e) => e.solo);
  const solo = summarize(soli);
  const kinds = soloKinds(soli);
  const pflicht = summarize(soli.filter((e) => e.game.pflicht));
  const lust = summarize(soli.filter((e) => !e.game.pflicht));
  const h = highlights(mine);
  const perRound = byRound(mine, TOPICS[topic].pick, count);
  const perRoundTotal = perRound.reduce((a, r) => a + r.s.n, 0);
  const perRoundMax = Math.max(1, ...perRound.map((r) => r.s.n));
  const annKnown = mine.filter((e) => e.ann !== undefined);
  const said = annKnown.filter(announced);
  const months = byMonth(mine);
  const who = player === ME ? 'Du' : computerLabel(player);
  const sources = [...new Set(all.map((e) => e.round))];
  const since = all.reduce((m, e) => Math.min(m, e.time), Infinity);
  const est = sources.filter((r) => r.est).length;

  const shareText = () =>
    [
      `Doppelkopf ${year}${player === ME ? '' : `, ${who}`}: ${plural(total.n, 'Spiel', 'Spiele')} in ${plural(h.rounds, 'Partie', 'Partien')}, ${winRate(total)} gewonnen, ${pts(total.sum)} Punkte.`,
      ...(solo.n ? [`Soli: ${solo.n} (${pflicht.n} Pflicht, ${lust.n} Lust), ${winRate(solo)} gewonnen, im Schnitt ${pts(solo.avg)}. Am häufigsten: ${kinds[0]!.kind ? SOLO_LABEL[kinds[0]!.kind] : 'unbekannt'} (${percent(kinds[0]!.s.n, solo.n)}).`] : []),
      ...(said.length ? [`Ansagen: in ${percent(said.length, annKnown.length)} der Spiele, ${winRate(summarize(said))} davon gewonnen.`] : []),
      ...(h.streak > 1 ? [`Längste Siegesserie: ${h.streak} Spiele.`] : []),
    ].join('\n');

  return (
    <div className="stats year">
      <div className="year-filters">
        <label className="field">
          Jahr
          <Select value={year} options={years.map((y) => [y, y])} onChange={setYear} />
        </label>
        <label className="field">
          Gespielt
          <Select<Company> value={company} options={[['alle', 'alle Partien'], ['freunde', 'mit anderen Menschen'], ['computer', 'nur gegen Computer']]} onChange={setCompany} />
        </label>
        {players.length > 0 && (
          <label className="field">
            Spieler
            <Select value={player} options={players.map((p) => [p.key, `${p.key === ME ? 'Du' : computerLabel(p.key)} (${p.games})`])} onChange={setPlayer} />
          </label>
        )}
      </div>

      {total.n === 0 ? (
        <p>Keine Spiele in dieser Auswahl.</p>
      ) : (
        <>
          <p className="small">
            Grundlage: {plural(sources.length, 'Partie', 'Partien')} auf diesem Gerät seit {shortDate(new Date(since).toISOString())}.
            {est > 0 && ` ${est === 1 ? 'Eine davon ist' : `${est} davon sind`} nur in Kurzform gespeichert, siehe „Was die Zahlen bedeuten“.`}
          </p>

          <dl className="year-tiles">
            <Tile label="Spiele" value={decimal(total.n)} note={`in ${plural(h.rounds, 'Partie', 'Partien')}`} />
            <Tile label="Gewonnen" value={winRate(total)} note={h.finished ? `${h.first} von ${plural(h.finished, 'Partie', 'Partien')} als Erster` : undefined} />
            <Tile label="Punkte" value={pts(total.sum)} note={`Ø ${pts(total.avg)}, Median ${pts(total.median)}`} />
            <Tile label="Soli" value={decimal(solo.n)} note={solo.n ? `${winRate(solo)} gewonnen` : undefined} />
          </dl>

          <h3>Soli</h3>
          {solo.n === 0 ? (
            <p className="small">{who === 'Du' ? 'Du hast' : `${who} hat`} in dieser Auswahl kein Solo gespielt.</p>
          ) : (
            <>
              <Table head={<><th>Solo</th><th>Anzahl</th>{HEAD}</>}>
                <SoloRow name="Pflichtsolo" s={pflicht} total={solo.n} max={solo.n} />
                <SoloRow name="Lustsolo" s={lust} total={solo.n} max={solo.n} />
                <SoloRow name="Zusammen" s={solo} total={solo.n} max={solo.n} strong />
              </Table>
              <h4>Welche Soli</h4>
              <Table head={<><th>Art</th><th>Anteil</th>{HEAD}</>}>
                {kinds.map(({ kind, s }) => (
                  <SoloRow key={kind ?? '?'} name={kind ? SOLO_LABEL[kind] : 'Art nicht aufgezeichnet'} s={s} total={solo.n} max={kinds[0]!.s.n} />
                ))}
              </Table>
            </>
          )}

          <h3>Nach Umlauf</h3>
          <div className="year-filters">
            <label className="field">
              Zählt
              <Select<Topic> value={topic} options={(Object.keys(TOPICS) as Topic[]).map((t) => [t, TOPICS[t].label])} onChange={setTopic} />
            </label>
            <label className="field">
              Umläufe
              <Select<RoundCount> value={count} options={[['vorn', 'von vorn gezählt'], ['hinten', 'vom Ende gezählt']]} onChange={setCount} />
            </label>
          </div>
          {perRoundTotal === 0 ? (
            <p className="small">Dazu gibt es in dieser Auswahl keine Spiele.</p>
          ) : (
            <Table head={<><th>Umlauf</th><th>Verteilung</th>{HEAD}</>}>
              {perRound.map(({ round, s }) => (
                <tr key={round}>
                  <td>{count === 'vorn' ? round : round === 1 ? 'letzte' : round === 2 ? 'vorletzte' : `${round}. von hinten`}</td>
                  <Bar n={s.n} max={perRoundMax} total={perRoundTotal} />
                  <Cells s={s} />
                </tr>
              ))}
            </Table>
          )}
          <p className="small">
            In einem Umlauf gibt jeder am Tisch einmal.{count === 'hinten' && ' Vom Ende gezählt fehlen Partien, die nicht zu Ende gespielt wurden.'}
          </p>

          <h3>Ansagen</h3>
          {annKnown.length === 0 ? (
            <p className="small">Für diese Spiele sind keine Ansagen aufgezeichnet.</p>
          ) : (
            <>
              <Table head={<><th>Höchste Ansage</th><th>Anzahl</th>{HEAD}</>}>
                {announcementRows(annKnown).map(({ level, s }) => (
                  <SoloRow key={level} name={LEVEL[level]!} s={s} total={annKnown.length} max={annKnown.length} />
                ))}
                <SoloRow name="Mit Ansage" s={summarize(said)} total={annKnown.length} max={annKnown.length} strong />
                <SoloRow name="Ohne Ansage" s={summarize(annKnown.filter((e) => !announced(e)))} total={annKnown.length} max={annKnown.length} strong />
              </Table>
              <p className="small">
                Anteile an den {annKnown.length} Spielen mit aufgezeichneten Ansagen. Gewonnen heißt: Die Partei hat das Spiel samt Absage gewonnen.
              </p>
            </>
          )}

          <h3>Paarungen</h3>
          {pairs.length === 0 ? (
            <p className="small">Noch keine Spiele, in denen zwei zusammen in einer Partei waren.</p>
          ) : (
            <Table head={<><th>Paar</th><th className="num">Spiele</th>{HEAD}</>}>
              {pairs.map(({ a, b, s }) => (
                <tr key={`${a}|${b}`} className={a === player || b === player ? 'mine' : ''}>
                  <td>{computerLabel(a)} und {computerLabel(b)}</td>
                  <td className="num">{s.n}</td>
                  <Cells s={s} />
                </tr>
              ))}
            </Table>
          )}
          <Check checked={defenders} onChange={setDefenders}>Auch zusammen gegen ein Solo</Check>
          <p className="small">Spiele, in denen beide in derselben Partei waren, Punkte je Spieler. Fett: Paare mit dem gewählten Spieler.</p>

          <h3>Höhepunkte</h3>
          <ul className="year-list">
            {h.best && <li>Bestes Spiel: <b>{pts(h.best.points)}</b>, {gameName(h.best)} am {day(h.best.time)}</li>}
            {h.worst && <li>Teuerstes Spiel: <b>{pts(h.worst.points)}</b>, {gameName(h.worst)} am {day(h.worst.time)}</li>}
            {h.streak > 1 && <li>Längste Siegesserie: <b>{h.streak} Spiele</b> hintereinander</li>}
            {h.bestRound && <li>Beste Partie: <b>{pts(h.bestRound.points)}</b> am {day(h.bestRound.time)}</li>}
            {h.busiestDay && <li>Meiste Spiele an einem Tag: <b>{h.busiestDay.games}</b> am {day(h.busiestDay.time)}</li>}
          </ul>
          {months.length > 1 && (
            <Table head={<><th>Monat</th><th>Spiele</th>{HEAD}</>}>
              {months.map(({ month, s }) => (
                <SoloRow key={month} name={MONTHS[month]!} s={s} total={total.n} max={Math.max(...months.map((m) => m.s.n))} />
              ))}
            </Table>
          )}
          <div className="row">
            <TextShareButton title="Jahresrückblick" shareTitle={`Doppelkopf ${year}`} label="Kurzfassung teilen" text={shareText} />
          </div>

          <details>
            <summary>Was die Zahlen bedeuten</summary>
            <ul className="small">
              <li>Der Median ist der mittlere Wert: Die Hälfte der Spiele brachte mehr Punkte, die Hälfte weniger. Einzelne sehr teure Spiele verschieben ihn kaum.</li>
              <li>Vollständig aufgezeichnet wird seit dieser Version, nach jedem Spiel, auch wenn eine Partie abgebrochen wird. Jedes Gerät zählt für sich.</li>
              <li>Online-Partien wurden vorher nicht gespeichert und fehlen, wenn du sie nicht als Spielbericht einliest.</li>
              <li>Ältere Partien gegen Computer: Ansagen gibt es nur für dich und ohne Stufe, die Stärke der Computer fehlt. Bei den ältesten fehlt auch die Art des Solos.</li>
              <li>Ältere Partien und Spielberichte: Umlauf, Solospieler und Partner sind aus den Punkten erschlossen. Das erste Solo eines Spielers in einer Partie zählt als Pflichtsolo. In Spielberichten stehen keine Ansagen.</li>
              <li>Eine stille Hochzeit zählt nicht als Solo. Hat ein Computer für jemanden gespielt, zählt das Spiel für diese Person nicht.</li>
            </ul>
          </details>
        </>
      )}
      {importer}
    </div>
  );
}

const day = (t: number) => shortDate(new Date(t).toISOString());

/** Spielart in Worten, aus Sicht des Spielers. */
function gameName({ game, player }: Entry): string {
  if (game.k === 'solo') return `${game.solo ? SOLO_LABEL[game.solo] : 'Solo'}${game.by === player ? '' : ' (als Gegner)'}`;
  return { normal: 'Normalspiel', hochzeit: 'Hochzeit', armut: 'Armut', stille: 'stille Hochzeit', kein: '' }[game.k];
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <b>{value}</b>
        {note && <span className="small">{note}</span>}
      </dd>
    </div>
  );
}

function SoloRow({ name, s, total, max, strong }: { name: string; s: Summary; total: number; max: number; strong?: boolean }) {
  return (
    <tr className={strong ? 'mine' : ''}>
      <td>{name}</td>
      <Bar n={s.n} max={max} total={total} />
      <Cells s={s} />
    </tr>
  );
}

/** Mehrere Spielberichte des alten Programms auf einmal einlesen, nur für den Rückblick. */
function ReportsImport({ onDone }: { onDone: () => void }) {
  const [files, setFiles] = useState<{ report: LegacyReport; when: Date; online: boolean }[]>([]);
  const [bad, setBad] = useState<string[]>([]);
  const [me, setMe] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  // Namen aus allen Berichten, der häufigste zuerst (das ist meist man selbst).
  const names = useMemo(() => {
    const n = new Map<string, number>();
    for (const f of files) for (const p of f.report.players) n.set(p, (n.get(p) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }, [files]);
  const mine = names.some(([n]) => n === me) ? me : (names[0]?.[0] ?? '');
  const fitting = files.filter((f) => f.report.players.includes(mine));

  const read = async (list: FileList | null) => {
    setMsg(null);
    const ok: typeof files = [];
    const failed: string[] = [];
    for (const f of list ?? []) {
      try {
        ok.push({ report: parseLegacy(await f.text()), when: dateFromLegacyFilename(f.name) ?? new Date(f.lastModified || Date.now()), online: /-Internet\.txt$/i.test(f.name) });
      } catch {
        failed.push(f.name);
      }
    }
    setFiles(ok);
    setBad(failed);
  };
  const take = () => {
    const known = allRounds();
    const archived = fitting.map((f) => legacyToArchived(f.report, f.report.players.indexOf(mine), f.when, f.online));
    const ids = new Set(mergeRounds(known, archived).map((r) => r.id));
    const old = new Set(known.map((r) => r.id));
    // Dieselbe Datei zweimal gewählt zählt einmal.
    const fresh = [...new Map(archived.map(archivedToYear).map((r) => [r.id, r])).values()].filter((r) => ids.has(r.id) && !old.has(r.id));
    if (!putYearRounds(fresh)) return setMsg('Der Speicher des Geräts ist voll, es wurden nicht alle Berichte übernommen.');
    const twice = fitting.length - fresh.length;
    setMsg(`${plural(fresh.length, 'Bericht', 'Berichte')} übernommen${twice ? `, ${twice} schon vorhanden` : ''}.`);
    setFiles([]);
    onDone();
  };
  return (
    <details className="legacy-import">
      <summary>Ältere Spielberichte einlesen</summary>
      <p className="small">Textdateien des alten Programms (Spielbericht-….txt), auch viele auf einmal. Sie zählen nur für den Jahresrückblick. Das Datum kommt aus dem Dateinamen.</p>
      <label className="field">
        Dateien (.txt)
        <input type="file" multiple accept=".txt,text/plain" onChange={(e) => void read(e.target.files)} />
      </label>
      {bad.length > 0 && <p className="small" role="alert">Kein Spielbericht: {bad.join(', ')}</p>}
      {files.length > 0 && (
        <>
          <label className="field">
            Wer davon bist du?
            <Select value={mine} options={names.map(([n, c]) => [n, `${n} (${c})`])} onChange={setMe} />
          </label>
          {fitting.length < files.length && (
            <p className="small">
              In {plural(files.length - fitting.length, 'Bericht', 'Berichten')} kommt {mine} nicht vor. Übernimm sie danach mit dem Namen, unter dem du dort gespielt hast.
            </p>
          )}
          <div className="row end">
            <button className="primary" onClick={take}>
              {plural(fitting.length, 'Bericht', 'Berichte')} übernehmen
            </button>
          </div>
        </>
      )}
      {msg && <p className="small" role="status">{msg}</p>}
    </details>
  );
}
