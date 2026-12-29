import { type ReactNode, useEffect, useState } from 'react';
import { HOCHZEIT_FINDINGS, type HochzeitFinding, SEATS, type SoloKind, legalReservations } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { SOLO_LABEL, SUIT_NAME, SUIT_SYMBOL, armutGrund, reservationLabel, schmeissGrund, soloDuty } from '../labels';
import { nameOf } from '../table-info';
import { computeChances } from '../bot-client';
import type { Chances, ChoiceKind } from '../win-chance';

type Res = ReturnType<typeof legalReservations>[number];

const FINDING_PICK = { erster: 'irgendeinen Stich', fehl: 'einen Fehlstich', trumpf: 'einen Trumpfstich' } as const;

type Suit = keyof typeof SUIT_NAME;
type SuitGroup = 'farbe' | 'rein';
interface Tile {
  icon: ReactNode;
  name: string;
  hint: string;
}

/** FE0E: als Schriftzeichen, nicht als Emoji. */
const SUITS: { suit: Suit; icon: string }[] = (['kreuz', 'pik', 'herz', 'karo'] as const).map((suit) => ({ suit, icon: `${SUIT_SYMBOL[suit]}\uFE0E` }));
const isRed = (s: Suit) => s === 'herz' || s === 'karo';
/** Alle vier Farben nebeneinander: Die Farbe wählt man erst im zweiten Schritt. */
const ALL_SUITS = SUITS.map(({ suit, icon }) => (
  <b key={suit} className={isRed(suit) ? 'red' : undefined}>
    {icon}
  </b>
));
const suitKind = (g: SuitGroup, suit: Suit): SoloKind => (g === 'rein' ? `rein-${suit}` : suit);

/** Farbsolo und reines Farbsolo: Die Farbe kommt im zweiten Schritt, dort steht, was Trumpf ist. */
const SUIT_GROUPS: Record<SuitGroup, Tile & { text: string; suitHint: (s: Suit) => string }> = {
  farbe: {
    icon: ALL_SUITS,
    name: 'Farbsolo',
    hint: 'Farbe statt Karo',
    text: 'Deine Farbe ersetzt Karo als Trumpf. Dullen, Damen und Buben bleiben Trumpf.',
    suitHint: (s) => (s === 'karo' ? 'bleibt Trumpf' : 'statt Karo'),
  },
  rein: {
    icon: ALL_SUITS,
    name: 'Reines Farbsolo',
    hint: 'nur eine Farbe',
    text: 'Nur deine Farbe ist Trumpf. Dullen, Damen und Buben der anderen Farben sind kein Trumpf.',
    suitHint: () => 'nur diese Farbe',
  },
};

/** Der erste Schritt: immer dieselben sechs Knöpfe. Seltene Soli aus den Hausregeln stehen klein darunter. */
const TILES: ({ group: SuitGroup } | (Tile & { kind: SoloKind }))[] = [
  { group: 'farbe' },
  { group: 'rein' },
  { kind: 'normal', icon: '♦︎', name: 'Normales Solo', hint: 'wie im Normalspiel' },
  { kind: 'buben', icon: 'B', name: 'Buben\u00ADsolo', hint: 'nur Buben' },
  { kind: 'damen', icon: 'D', name: 'Damen\u00ADsolo', hint: 'nur Damen' },
  { kind: 'fleischlos', icon: 'Ø', name: 'Fleisch\u00ADloser', hint: 'kein Trumpf' },
];
const TILE_KINDS: SoloKind[] = TILES.flatMap((t) => ('kind' in t ? [t.kind] : SUITS.map((x) => suitKind(t.group, x.suit))));

const pct = (x: number | undefined) => (x === undefined ? null : `${Math.round(x * 100)} %`);

export function Reservations({ table, onPick }: { table: Table; onPick: (r: Res) => void }) {
  const g = table.game;
  const h = table.human;
  const options = legalReservations(g, h);
  const gesund = options.find((r) => r.type === 'gesund');
  const others = options.filter((r) => r.type === 'schmeissen' || r.type === 'armut');
  const hochzeit = options.some((r) => r.type === 'hochzeit');
  const soli = options.filter((r): r is Extract<Res, { type: 'solo' }> => r.type === 'solo');
  const before = SEATS.filter((s) => g.reservations[s] !== null);
  const forced = !gesund && others.length === 0 && !hochzeit && soli.length > 0;
  const owes = g.config.rules.pflichtsolo && g.config.owesPflichtsolo[h];
  const [pop, setPop] = useState<'solo' | null>(forced ? 'solo' : null);
  // Freigegeben wird je Spieler der Runde, nicht je Sitz (die Sitze wechseln von Spiel zu Spiel).
  const player = table.next?.seatPlayers?.[h] ?? h;
  const showChance = (g.config.rules.winChancePlayers ?? []).includes(player);

  // Gewinnchancen einmal beim Öffnen des Vorbehalts rechnen; der Solo-Knopf zeigt die beste.
  const [chances, setChances] = useState<Chances | null>(null);
  useEffect(() => {
    if (!showChance || soli.length === 0) return;
    let live = true;
    const kinds: ChoiceKind[] = [...(gesund ? (['gesund'] as const) : []), ...soli.map((r) => r.kind)];
    void computeChances(g, h, kinds).then((c) => live && setChances(c));
    return () => {
      live = false;
    };
    // Die Karten ändern sich in dieser Phase nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showChance]);
  const bestSolo = chances ? Math.max(...soli.map((r) => chances[r.kind] ?? 0)) : null;

  const buttons: { key: string; label: string; act: () => void; open?: boolean; note?: string | null; chance?: string | null }[] = [];
  if (gesund) buttons.push({ key: 'gesund', label: 'Gesund', act: () => onPick(gesund) });
  if (soli.length) buttons.push({ key: 'solo', label: 'Solo', note: soloDuty(g.config.rules, owes), act: () => setPop(pop === 'solo' ? null : 'solo'), open: pop === 'solo', chance: showChance ? (bestSolo === null ? '…' : pct(bestSolo)) : undefined });
  for (const r of others) buttons.push({ key: r.type, label: reservationLabel(r), note: r.type === 'schmeissen' ? schmeissGrund(g.hands[h]!, g.config.rules) : armutGrund(g.hands[h]!), act: () => onPick(r) });
  if (hochzeit) buttons.push({ key: 'hochzeit', label: 'Hochzeit', act: () => onPick({ type: 'hochzeit', ask: true }) });
  // Bis zu drei Knöpfe in einer Zeile; sonst oben Gesund und Solo groß, darunter die übrigen kleiner.
  const rows = buttons.length <= 3 ? [buttons] : [buttons.slice(0, 2), buttons.slice(2)];

  return (
    <div className="panel res-panel" role="dialog" aria-label="Vorbehalt">
      <h2>{forced ? 'Vorführung: Wähle dein Pflichtsolo' : 'Gesund oder Vorbehalt?'}</h2>
      {owes && !forced && <p className="small">Du musst in dieser Runde noch ein Pflichtsolo spielen.</p>}
      {before.length > 0 && (
        <p className="small">
          {before.map((s, i) => (
            <span key={s}>
              {i > 0 && ' · '}
              {nameOf(table, s)}: {g.reservations[s]!.type === 'gesund' ? 'gesund' : <b className="vorbehalt">Vorbehalt</b>}
            </span>
          ))}
        </p>
      )}
      {!forced && (
        <div className="res-choice">
          {rows.map((row, i) => (
            <div key={i} className={i > 0 ? 'res-row small-row' : 'res-row'} style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
              {row.map((b) => (
                <button key={b.key} onClick={b.act} aria-expanded={b.open === undefined ? undefined : b.open} className={b.open ? 'on' : undefined}>
                  {b.label}
                  {b.note && <small>{b.note}</small>}
                  {b.chance !== undefined && <span className="chance">{b.chance}</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      {pop === 'solo' && (
        <SoloPop
          chances={chances}
          soli={soli.map((r) => r.kind)}
          showChance={showChance}
          onPick={(kind) => onPick({ type: 'solo', kind })}
          onClose={forced ? undefined : () => setPop(null)}
        />
      )}
    </div>
  );
}

/** Hochzeit wird gespielt: Erst jetzt wählt der Hochzeiter, welcher Stich über den Partner entscheidet. */
export function FindingChoice({ onPick }: { onPick: (f: HochzeitFinding) => void }) {
  return (
    <div className="panel" role="dialog" aria-label="Hochzeit">
      <h2>Hochzeit</h2>
      <p className="small">Partner wird, wer zuerst gewinnt:</p>
      <div className="res-grid1">
        {HOCHZEIT_FINDINGS.map((f) => (
          <button key={f} onClick={() => onPick(f)}>
            {FINDING_PICK[f]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Close({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <button className="res-close" aria-label="Schließen" onClick={onClose}>
      ✕
    </button>
  );
}

function SoloPop({
  chances,
  soli,
  showChance,
  onPick,
  onClose,
}: {
  chances: Chances | null;
  soli: SoloKind[];
  showChance: boolean;
  onPick: (k: SoloKind) => void;
  onClose?: () => void;
}) {
  const more = soli.filter((k) => !TILE_KINDS.includes(k));
  const [group, setGroup] = useState<SuitGroup | null>(null);
  // Wohin der Tastaturfokus nach „Zurück“ gehört.
  const [cameFrom, setCameFrom] = useState<SuitGroup | null>(null);
  const [picked, setPicked] = useState<SoloKind | null>(null);
  const kindsOf = (g: SuitGroup) => SUITS.map((x) => suitKind(g, x.suit)).filter((k) => soli.includes(k));
  const bestOf = (kinds: SoloKind[]) => Math.max(...kinds.map((k) => chances?.[k] ?? 0));
  const best = chances ? bestOf(soli) : null;
  const chip = (kinds: SoloKind[]) => showChance && <span className="chance">{chances ? pct(bestOf(kinds)) : '…'}</span>;
  // Mit Gewinnchance erst wählen, dann ansagen; sonst sagt eine Kachel direkt an.
  const choose = (k: SoloKind) => (showChance ? setPicked(k) : onPick(k));
  const tileClass = (kinds: SoloKind[]) =>
    [picked && kinds.includes(picked) && 'on', showChance && best !== null && bestOf(kinds) === best && 'best'].filter(Boolean).join(' ') || undefined;
  const open = (g: SuitGroup) => {
    setPicked(null);
    setGroup(g);
  };
  const back = () => {
    setPicked(null);
    setCameFrom(group);
    setGroup(null);
  };
  const kindButton = (k: SoloKind, content: ReactNode) => (
    <button key={k} className={tileClass([k])} aria-pressed={showChance ? k === picked : undefined} onClick={() => choose(k)} aria-label={SOLO_LABEL[k]}>
      {content}
      {chip([k])}
    </button>
  );
  const face = (t: Tile, red = false) => (
    <>
      <i className={[red && 'red', t.icon === ALL_SUITS && 'four'].filter(Boolean).join(' ') || undefined} aria-hidden="true">
        {t.icon}
      </i>
      <span>{t.name}</span>
      <small>{t.hint}</small>
    </>
  );

  return (
    <div className="res-pop" role="dialog" aria-label={group ? `${SUIT_GROUPS[group].name}: Farbe wählen` : 'Solo wählen'}>
      {onClose && <Close onClose={onClose} />}
      <h2>{group ? SUIT_GROUPS[group].name : 'Solo'}</h2>
      {showChance && (
        <p className="small">
          Geschätzte Gewinnchance, nur aus deinen Karten{chances?.gesund !== undefined ? ` · gesund: ${pct(chances.gesund)}` : ''}
        </p>
      )}
      {group ? (
        <div className="solo-grid suits">
          {SUITS.filter((x) => soli.includes(suitKind(group, x.suit))).map(({ suit, icon }) =>
            kindButton(suitKind(group, suit), face({ icon, name: SUIT_NAME[suit], hint: SUIT_GROUPS[group].suitHint(suit) }, isRed(suit))),
          )}
        </div>
      ) : (
        <div className="solo-grid">
          {TILES.map((t) => {
            if ('kind' in t) return soli.includes(t.kind) && kindButton(t.kind, face(t, t.kind === 'normal'));
            const kinds = kindsOf(t.group);
            return (
              kinds.length > 0 && (
                <button key={t.group} className={tileClass(kinds)} onClick={() => open(t.group)} autoFocus={t.group === cameFrom}>
                  {face(SUIT_GROUPS[t.group])}
                  {chip(kinds)}
                </button>
              )
            );
          })}
        </div>
      )}
      {group && <p className="solo-text">{SUIT_GROUPS[group].text}</p>}
      {!group && more.length > 0 && <div className="solo-more">{more.map((k) => kindButton(k, <span>{SOLO_LABEL[k]}</span>))}</div>}
      {showChance && (
        <button className="primary solo-go" disabled={!picked} onClick={() => picked && onPick(picked)}>
          {picked ? `${SOLO_LABEL[picked]} ansagen` : group ? 'Farbe wählen' : 'Solo wählen'}
        </button>
      )}
      {group ? (
        <button className="solo-back" onClick={back} autoFocus>
          ← Zur Solo-Übersicht
        </button>
      ) : (
        onClose && (
          <button className="solo-back" onClick={onClose}>
            ← Zurück
          </button>
        )
      )}
    </div>
  );
}
