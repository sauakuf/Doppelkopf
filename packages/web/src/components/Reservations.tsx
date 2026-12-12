import { useEffect, useState } from 'react';
import { HOCHZEIT_FINDINGS, SEATS, type SoloKind, legalReservations } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { SOLO_LABEL, reservationLabel } from '../labels';
import { nameOf } from '../table-info';
import { computeChances } from '../bot-client';
import type { Chances, ChoiceKind } from '../win-chance';

type Res = ReturnType<typeof legalReservations>[number];

const FINDING_PICK = { erster: 'irgendeinen Stich', fehl: 'einen Fehlstich', trumpf: 'einen Trumpfstich' } as const;

/** Die häufigen Soli als Kacheln; alles andere steht unter „Mehr“. FE0E: als Schriftzeichen, nicht als Emoji. */
const TILES: { kind: SoloKind; icon: string; name: string; red?: boolean }[] = [
  { kind: 'kreuz', icon: '♣︎', name: 'Kreuz' },
  { kind: 'pik', icon: '♠︎', name: 'Pik' },
  { kind: 'herz', icon: '♥︎', name: 'Herz', red: true },
  { kind: 'karo', icon: '♦︎', name: 'Karo', red: true },
  { kind: 'damen', icon: 'D', name: 'Damen' },
  { kind: 'buben', icon: 'B', name: 'Buben' },
  { kind: 'fleischlos', icon: 'Ø', name: 'Fleisch­los' },
];

/** Kurznamen für „Mehr“, damit das Fenster die Hand nicht verdeckt. */
const shortName = (k: SoloKind) =>
  k === 'normal' ? 'Normale Trümpfe' : k.startsWith('rein-') ? `Rein ${k[5]!.toUpperCase()}${k.slice(6)}` : SOLO_LABEL[k].replace(/-?[Ss]olo$/, '');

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
  const [pop, setPop] = useState<'solo' | 'hochzeit' | null>(forced ? 'solo' : null);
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

  const buttons: { key: string; label: string; act: () => void; open?: boolean; chance?: string | null }[] = [];
  if (gesund) buttons.push({ key: 'gesund', label: 'Gesund', act: () => onPick(gesund) });
  if (soli.length) buttons.push({ key: 'solo', label: owes ? 'Solo (Pflicht)' : 'Solo', act: () => setPop(pop === 'solo' ? null : 'solo'), open: pop === 'solo', chance: showChance ? (bestSolo === null ? '…' : pct(bestSolo)) : undefined });
  for (const r of others) buttons.push({ key: r.type, label: reservationLabel(r), act: () => onPick(r) });
  if (hochzeit) buttons.push({ key: 'hochzeit', label: 'Hochzeit', act: () => setPop(pop === 'hochzeit' ? null : 'hochzeit'), open: pop === 'hochzeit' });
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
          onGesund={gesund ? () => onPick(gesund) : undefined}
          onClose={forced ? undefined : () => setPop(null)}
        />
      )}
      {pop === 'hochzeit' && (
        <div className="res-pop" role="dialog" aria-label="Hochzeit">
          <Close onClose={() => setPop(null)} />
          <h2>Hochzeit</h2>
          <p className="small">Partner wird, wer zuerst gewinnt:</p>
          <div className="res-grid1">
            {HOCHZEIT_FINDINGS.map((f) => (
              <button key={f} onClick={() => onPick({ type: 'hochzeit', finding: f })}>
                {FINDING_PICK[f]}
              </button>
            ))}
          </div>
        </div>
      )}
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
  onGesund,
  onClose,
}: {
  chances: Chances | null;
  soli: SoloKind[];
  showChance: boolean;
  onPick: (k: SoloKind) => void;
  onGesund?: () => void;
  onClose?: () => void;
}) {
  const tiles = TILES.filter((t) => soli.includes(t.kind));
  const more = soli.filter((k) => !TILES.some((t) => t.kind === k));
  const [showMore, setShowMore] = useState(false);
  const [picked, setPicked] = useState<SoloKind | null>(null);
  const best = chances ? soli.reduce<SoloKind | null>((b, k) => (b === null || (chances[k] ?? 0) > (chances[b] ?? 0) ? k : b), null) : null;
  const chip = (k: SoloKind) =>
    showChance && <span className="chance">{chances ? pct(chances[k]) : '…'}</span>;
  // Mit Gewinnchance erst wählen, dann ansagen; sonst sagt eine Kachel direkt an.
  const choose = (k: SoloKind) => (showChance ? setPicked(k) : onPick(k));
  const tileClass = (k: SoloKind) => [k === picked && 'on', showChance && k === best && 'best'].filter(Boolean).join(' ') || undefined;

  return (
    <div className="res-pop" role="dialog" aria-label="Solo wählen">
      {onClose && <Close onClose={onClose} />}
      <h2>Solo</h2>
      {showChance && (
        <p className="small">
          Geschätzte Gewinnchance, nur aus deinen Karten{onGesund && chances?.gesund !== undefined ? ` · gesund: ${pct(chances.gesund)}` : ''}
        </p>
      )}
      <div className="solo-grid">
        {tiles.map((t) => (
          <button key={t.kind} className={tileClass(t.kind)} aria-pressed={showChance ? t.kind === picked : undefined} onClick={() => choose(t.kind)} aria-label={SOLO_LABEL[t.kind]}>
            <i className={t.red ? 'red' : undefined} aria-hidden="true">
              {t.icon}
            </i>
            <span>{t.name}</span>
            {chip(t.kind)}
          </button>
        ))}
        {more.length > 0 && (
          <button onClick={() => setShowMore(!showMore)} aria-expanded={showMore} className={showMore ? 'on' : undefined}>
            <i aria-hidden="true">…</i>
            <span>Mehr</span>
          </button>
        )}
      </div>
      {showMore && (
        <div className="solo-more">
          {more.map((k) => (
            <button key={k} className={tileClass(k)} aria-pressed={showChance ? k === picked : undefined} onClick={() => choose(k)} aria-label={SOLO_LABEL[k]}>
              <span>{shortName(k)}</span>
              {chip(k)}
            </button>
          ))}
        </div>
      )}
      {showChance && (
        <button className="primary solo-go" disabled={!picked} onClick={() => picked && onPick(picked)}>
          {picked ? `${SOLO_LABEL[picked]} ansagen` : 'Solo wählen'}
        </button>
      )}
      {onGesund && (
        <button className="solo-back" onClick={onGesund}>
          ← Doch gesund
        </button>
      )}
    </div>
  );
}
