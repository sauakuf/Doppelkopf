/** Die drei Ansichten des Spielerprofils (Spielerpass, Vitrine, Spielzettel), für das eigene und für fremde Profile. */
import { useState } from 'react';
import { ERFOLGE, type Erfolg, RARITY_LABEL } from '../erfolge';
import { signed } from '../format';
import { type FormPoint, type GameStats, type OwnedCard, type ProfileGame, type ProfileLook, type Ranks, PROFILE_GAMES, bestFirst, erfolgOf, gamesTotal, rarityOf, showcase } from '../profile';
import { GAME_NAME, GAME_TEXT, gameCardSrc, gameRows, mainNumber, mainRatio } from '../profile-rows';
import { fmtRating } from './RatingView';
import { ErfolgEmblem } from './ErfolgEmblem';
import { FigureView } from './FigureView';

/** Eine Karte kurz vor der nächsten Stufe. */
export interface Near {
  e: Erfolg;
  tier: number;
  value: number;
  goal: number;
}

export interface ProfileData {
  name: string;
  /** Konto angelegt; null ohne Konto. */
  since: number | null;
  look: Pick<ProfileLook, 'view' | 'emblem' | 'cards' | 'figure'>;
  stats: Partial<Record<ProfileGame, Omit<GameStats, 'form'> & { form?: readonly FormPoint[] }>>;
  ranks: Ranks;
  cards: readonly OwnedCard[];
  /** Karten eines anderen, die für mich noch geheim sind. */
  secret: number;
  /** Nur im eigenen Profil. */
  streak?: number;
  near?: readonly Near[];
}

const month = (t: number) => new Date(t).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const played = (d: ProfileData): ProfileGame[] => PROFILE_GAMES.filter((g) => d.stats[g]).sort((a, b) => d.stats[b]!.tally.spiele! - d.stats[a]!.tally.spiele!);
const num = (n: number) => n.toLocaleString('de-DE');
/** Ohne `g`: alle Spiele zusammen. */
const gamesText = (n: number, g?: ProfileGame) => (g === 'doppelkopf' ? (n === 1 ? '1 Runde' : `${num(n)} Runden`) : n === 1 ? '1 Spiel' : `${num(n)} Spiele`);
const rankOf = (d: ProfileData, g: ProfileGame) => (g === 'doppelkopf' || g === 'skat' ? d.ranks[g] : undefined);
const total = (d: ProfileData) => d.cards.length + d.secret;
const tierText = (c: OwnedCard) => {
  const e = erfolgOf(c.id)!;
  return e.text(e.tiers[c.tier]![0]);
};

export function Emblem({ card }: { card: OwnedCard | null }) {
  return card ? <ErfolgEmblem e={erfolgOf(card.id)!} rarity={rarityOf(card)} /> : <ErfolgEmblem e={ERFOLGE[0]!} rarity={null} secret />;
}

export function ProfileBody({ data }: { data: ProfileData }) {
  const View = { pass: Pass, vitrine: Vitrine, zettel: Zettel }[data.look.view];
  return <View d={data} />;
}

const NoGames = () => <p>Noch keine Spiele gezählt. Nach dem ersten beendeten Spiel stehen hier die Zahlen.</p>;

// ---------- Spielerpass ----------

function Pass({ d }: { d: ProfileData }) {
  const { emblem, cards } = showcase(d.cards, d.look);
  const games = played(d);
  const [open, setOpen] = useState<ProfileGame | null>(games[0] ?? null);
  return (
    <div className="pf pf-pass">
      <section className="pf-id" aria-label="Spielerpass">
        <div className="pf-id-head">
          <span>Spielerpass</span>
          {d.since && <span>seit {month(d.since)}</span>}
        </div>
        <div className="pf-id-main">
          <Emblem card={emblem} />
          <div>
            <h3>{d.name}</h3>
            {emblem ? (
              <>
                <span>Wappen: {erfolgOf(emblem.id)!.name}</span>
                <b className="pf-rar">{RARITY_LABEL[rarityOf(emblem)]}</b>
              </>
            ) : (
              <span>Das Wappen kommt mit dem ersten Erfolg.</span>
            )}
          </div>
          {d.look.figure && <FigureView figure={d.look.figure} />}
        </div>
        <dl className="pf-facts">
          <Fact value={num(gamesTotal(d.stats))} label="Spiele" />
          <Fact value={`${total(d)}/${ERFOLGE.length}`} label="Erfolge" />
          {d.streak !== undefined && <Fact value={num(d.streak)} label="Tage in Folge" />}
        </dl>
      </section>
      {cards.length > 0 && (
        <section aria-label="Top-Erfolge">
          <h3>Top-Erfolge</h3>
          <div className="pf-favs">
            {cards.map((c) => (
              <div key={c.id} className={`pf-fav r-${rarityOf(c)}`} title={tierText(c)}>
                <Emblem card={c} />
                <b>{erfolgOf(c.id)!.name}</b>
                <span>{RARITY_LABEL[rarityOf(c)]}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      <section aria-label="Spiele">
        <h3>Spiele</h3>
        {!games.length && <NoGames />}
        {games.length > 0 && (
          <div className="pf-games">
            {games.map((g) => (
              <div key={g}>
                <button className="pf-game" aria-expanded={open === g} onClick={() => setOpen(open === g ? null : g)}>
                  <img src={gameCardSrc(g)} alt="" />
                  <span>
                    <b>{GAME_NAME[g]}</b>
                    <span>{gamesText(d.stats[g]!.tally.spiele!, g)}</span>
                  </span>
                  <span className="pf-right">
                    <b>{mainNumber(g, d.stats[g]!.tally)}</b>
                    <span>{GAME_TEXT[g].short}</span>
                  </span>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d={open === g ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} />
                  </svg>
                </button>
                {open === g && (
                  <dl className="pf-more">
                    {gameRows(g, d.stats[g]!.tally, rankOf(d, g)).slice(0, 3).map(([label, value]) => (
                      <Fact key={label} value={value} label={label} />
                    ))}
                  </dl>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

// ---------- Vitrine ----------

const SHELF = 5;
const SHELVES = 3;

function Vitrine({ d }: { d: ProfileData }) {
  const { emblem, cards } = showcase(d.cards, d.look);
  const [picked, pick] = useState<OwnedCard | null>(null);
  const shown = picked ?? emblem;
  // Vorn stehen Wappen und Top-Erfolge, dann der Rest nach Seltenheit.
  const front = [...new Set([...(emblem ? [emblem] : []), ...cards])];
  const all = [...front, ...bestFirst(d.cards).filter((c) => !front.includes(c))].slice(0, SHELF * SHELVES);
  const games = played(d);
  return (
    <div className="pf pf-vitrine">
      <div className="pf-hero">
        <Emblem card={shown} />
        {d.look.figure && <FigureView figure={d.look.figure} />}
        <h3>{d.name}</h3>
        <p aria-live="polite" className={shown ? `r-${rarityOf(shown)}` : ''}>
          {shown ? (
            <>
              <b>
                {erfolgOf(shown.id)!.name} · {RARITY_LABEL[rarityOf(shown)]}
              </b>
              <br />
              {tierText(shown)}
            </>
          ) : (
            'Hier steht bald dein erster Erfolg.'
          )}
        </p>
      </div>
      <section aria-label="Vitrine">
        <div className="pf-line">
          <h3>Vitrine</h3>
          <span>
            {total(d)} von {ERFOLGE.length} gesammelt
          </span>
        </div>
        {Array.from({ length: Math.max(1, Math.ceil(all.length / SHELF)) }, (_, i) => (
          <div key={i} className="pf-shelf">
            {all.slice(i * SHELF, (i + 1) * SHELF).map((c) => (
              <button key={c.id} aria-pressed={c.id === shown?.id} aria-label={erfolgOf(c.id)!.name} title={erfolgOf(c.id)!.name} onClick={() => pick(c)}>
                <Emblem card={c} />
              </button>
            ))}
          </div>
        ))}
        {all.length < total(d) && <p>und {total(d) - all.length} weitere</p>}
      </section>
      {!!d.near?.length && (
        <section aria-label="Fast geschafft">
          <h3>Fast geschafft</h3>
          {d.near.map((n) => (
            <div key={n.e.id} className="pf-near">
              <ErfolgEmblem e={n.e} rarity={n.tier < 0 ? null : n.e.tiers[n.tier]![1]} />
              <div>
                <div className="pf-line">
                  <b>{n.e.name}</b>
                  <span>
                    {num(n.value)} von {num(n.goal)}
                  </span>
                </div>
                <div className="pf-bar" aria-hidden="true">
                  <i style={{ width: `${(100 * n.value) / n.goal}%` }} />
                </div>
              </div>
            </div>
          ))}
        </section>
      )}
      <section aria-label="Statistik">
        <h3>Statistik</h3>
        {!games.length && <NoGames />}
        <div className="pf-tiles">
          {games.map((g) => (
            <div key={g}>
              <span>{GAME_NAME[g]}</span>
              <b>{mainNumber(g, d.stats[g]!.tally)}</b>
              <span>{GAME_TEXT[g].short}</span>
              <span>{gamesText(d.stats[g]!.tally.spiele!, g)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------- Spielzettel ----------

const GROUP_OF: Partial<Record<ProfileGame, string>> = { doppelkopf: 'Doppelkopf', skat: 'Skat', dog: 'Dog' };

function Zettel({ d }: { d: ProfileData }) {
  const games = played(d);
  const [picked, setPicked] = useState<ProfileGame | null>(null);
  const g = picked && d.stats[picked] ? picked : games[0];
  const { emblem } = showcase(d.cards, d.look);
  const cards = bestFirst(d.cards);
  // „Hellseher“ zählt nur bei „Stiche ansagen“, steht in der Sammlung aber unter „Alle Spiele“.
  const own = cards.filter((c) => (g === 'stiche' ? c.id === 'hellseher' : g && GROUP_OF[g] && erfolgOf(c.id)!.group === GROUP_OF[g]));
  return (
    <div className="pf pf-zettel">
      <div className="pf-top">
        <div>
          <h3>{d.name}</h3>
          <span>
            {gamesText(gamesTotal(d.stats))}
            {d.since ? `, dabei seit ${month(d.since)}` : ''}
          </span>
        </div>
        {d.look.figure && <FigureView figure={d.look.figure} />}
        <Emblem card={emblem} />
      </div>
      {!g && <NoGames />}
      {g && (
        <>
          <div className="pf-tabs" role="group" aria-label="Spiel">
            {games.map((x) => (
              <button key={x} aria-pressed={x === g} className={x === g ? 'primary' : ''} onClick={() => setPicked(x)}>
                {GAME_NAME[x]}
              </button>
            ))}
          </div>
          <div className="pf-main">
            <div>
              <b>{mainNumber(g, d.stats[g]!.tally)}</b>
              <span>{GAME_TEXT[g].long}</span>
            </div>
            <img src={gameCardSrc(g)} alt="" />
          </div>
          <Form g={g} form={d.stats[g]!.form ?? []} />
          <table className="pf-rows">
            <tbody>
              {[[g === 'doppelkopf' ? 'Runden' : 'Spiele', num(d.stats[g]!.tally.spiele!)] as const, ...gameRows(g, d.stats[g]!.tally, rankOf(d, g))].map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <section aria-label="Erfolge">
        <h3>{own.length ? `Erfolge in ${GAME_NAME[g!]}` : 'Erfolge'}</h3>
        {cards.length ? (
          <div className="pf-favs">
            {(own.length ? own : cards).slice(0, 3).map((c) => (
              <div key={c.id} title={tierText(c)}>
                <Emblem card={c} />
                <b>{erfolgOf(c.id)!.name}</b>
                <span>{RARITY_LABEL[rarityOf(c)]}</span>
              </div>
            ))}
          </div>
        ) : (
          <p>Noch keine Karte gesammelt.</p>
        )}
      </section>
    </div>
  );
}

/** Balken der letzten Ergebnisse, nach oben gewonnen, nach unten verloren. */
function Form({ g, form }: { g: ProfileGame; form: readonly FormPoint[] }) {
  if (form.length < 2) return null;
  const kind = GAME_TEXT[g].form;
  const max = Math.max(1, ...form.map(([, v]) => Math.abs(v)));
  const sum = form.reduce((a, [, v]) => a + v, 0);
  const won = form.filter(([, v]) => v > 0).length;
  const what = `Letzte ${form.length} ${kind === 'spiele' ? (g === 'doppelkopf' ? 'Runden' : 'Spiele') : 'Partien'}`;
  const result = kind === 'siege' ? `${won} gewonnen` : `zusammen ${signed(sum, num)} Punkte`;
  return (
    <div className="pf-form">
      <div className="pf-line">
        <h3>{what}</h3>
        <span>{result}</span>
      </div>
      <div className="pf-bars" role="img" aria-label={`${what}: ${result}, ${won} davon im Plus`}>
        {form.map(([t, v], i) => (
          <span key={`${t}-${i}`} className={v > 0 ? 'up' : v < 0 ? 'down' : ''} style={{ '--h': `${(kind === 'siege' ? 0.5 : Math.abs(v) / max) * 100}%` } as React.CSSProperties} />
        ))}
      </div>
      <div className="pf-legend">
        <span className="up">{kind === 'siege' ? 'gewonnen' : 'Pluspunkte'}</span>
        <span className="down">{kind === 'siege' ? 'nicht gewonnen' : 'Minuspunkte'}</span>
      </div>
    </div>
  );
}

// ---------- Vergleich ----------

/** Meine Zahlen neben denen eines anderen, nur für Spiele, die beide gespielt haben. */
export function Compare({ d, mine }: { d: ProfileData; mine: Pick<ProfileData, 'stats' | 'ranks' | 'cards'> }) {
  const both = played(d).filter((g) => mine.stats[g]);
  const rows: { label: string; a: number | null; b: number | null; show: (n: number) => string }[] = [
    { label: 'Spiele insgesamt', a: gamesTotal(d.stats), b: gamesTotal(mine.stats), show: num },
    { label: 'Erfolge', a: total(d), b: mine.cards.length, show: num },
    ...both.flatMap((g) => [
      { label: `${GAME_NAME[g]}, ${GAME_TEXT[g].short}`, a: mainRatio(g, d.stats[g]!.tally), b: mainRatio(g, mine.stats[g]!.tally), show: (n: number) => `${Math.round(n * 100)} %` },
      ...(g === 'doppelkopf' || g === 'skat' ? [{ label: `${GAME_NAME[g]}, Rangwert`, a: d.ranks[g] ?? null, b: mine.ranks[g] ?? null, show: fmtRating }] : []),
    ]),
  ];
  return (
    <table className="pf-rows pf-compare">
      <thead>
        <tr>
          <th scope="col">Im Vergleich</th>
          <th scope="col">{d.name}</th>
          <th scope="col">Du</th>
        </tr>
      </thead>
      <tbody>
        {rows
          .filter((r) => r.a !== null && r.b !== null)
          .map(({ label, a, b, show }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{a! > b! ? <b>{show(a!)}</b> : show(a!)}</td>
              <td>{b! > a! ? <b>{show(b!)}</b> : show(b!)}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}
