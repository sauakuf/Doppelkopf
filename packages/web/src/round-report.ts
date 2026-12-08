import type { SessionState } from '@doppelkopf/engine';
import { contractLabel } from './labels';

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
/** „Ich hat geschmissen“, „mit Ich“ → richtiges Deutsch, wenn der eigene Name „Ich“ ist. */
const ich = (t: string, myName: string) =>
  myName !== 'Ich' ? t : t.replace(/\bIch hat\b/g, 'Ich habe').replace(/\bmit Ich\b/g, 'mit mir').replace(/\bvon Ich\b/g, 'von mir');
const fmt = (n: number) => signed(Math.round(n * 100) / 100).replace('.', ',');

/** Gesamtbericht einer Runde als Text: Endstand, dann jedes Spiel mit Ergebnis und Zwischenstand. */
export function roundReportText(s: SessionState, myName = 'Du', me = 0, now = new Date()): string {
  const name = (p: number) => (p === me ? myName : s.players[p]!.name);
  const lines: string[] = [];
  lines.push(`Doppelkopf: Rundenbericht vom ${now.toLocaleDateString('de-DE')}`);
  lines.push(`${s.games.length} ${s.games.length === 1 ? 'Spiel' : 'Spiele'}${s.endedEarly ? ', vorzeitig beendet' : ''}.`);
  lines.push('');
  lines.push('Endstand:');
  s.players
    .map((_, p) => p)
    .sort((a, b) => s.totals[b]! - s.totals[a]!)
    .forEach((p, i) => lines.push(`${i + 1}. ${name(p)}: ${fmt(s.totals[p]!)}`));
  const running = s.players.map(() => 0);
  lines.push('');
  lines.push('Spiele:');
  s.games.forEach((g, i) => {
    const r = g.report.result;
    const seatName = (seat: number) => name(g.seatPlayers[seat]!);
    const what = ich(contractLabel(g.report.contract, seatName), myName);
    const outcome =
      r.scoring === 'kein-spiel'
        ? 'kein Spiel'
        : `${r.winner === 're' ? 'Re' : r.winner === 'kontra' ? 'Kontra' : 'Niemand'} gewinnt, Re ${r.eyes.re} : Kontra ${r.eyes.kontra} Augen`;
    g.seatPlayers.forEach((p, seat) => (running[p]! += r.scores[seat]!));
    const pts = g.seatPlayers.map((p, seat) => `${name(p)} ${signed(r.scores[seat]!)}`).join(', ');
    lines.push(`${i + 1}. ${what}: ${outcome}. ${pts}. Stand: ${s.players.map((_, p) => `${name(p)} ${signed(running[p]!)}`).join(', ')}`);
  });
  if (s.penalties.length) {
    lines.push('');
    lines.push('Pflichtsolo-Ausgleich:');
    const sum = s.players.map(() => 0);
    for (const p of s.penalties) sum[p.player]! += p.points;
    lines.push(s.players.map((_, p) => `${name(p)} ${fmt(sum[p]!)}`).join(', '));
  }
  return lines.join('\n');
}

/** Dieselben Spiele als Tabelle (CSV mit Semikolon, öffnet sich direkt in Excel/Numbers). */
export function roundReportCsv(s: SessionState, myName = 'Du', me = 0): string {
  const name = (p: number) => (p === me ? myName : s.players[p]!.name);
  const esc = (v: string | number) => {
    const t = typeof v === 'number' ? String(v).replace('.', ',') : v;
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const head = ['Spiel', 'Spielart', 'Gewinner', 'Augen Re', 'Augen Kontra', ...s.players.map((_, p) => name(p))];
  const rows: (string | number)[][] = [head];
  const running = s.players.map(() => 0);
  s.games.forEach((g, i) => {
    const r = g.report.result;
    const what = ich(contractLabel(g.report.contract, (seat) => name(g.seatPlayers[seat]!)), myName);
    const per = s.players.map(() => 0);
    g.seatPlayers.forEach((p, seat) => {
      per[p] = r.scores[seat]!;
      running[p]! += r.scores[seat]!;
    });
    rows.push([i + 1, what, r.winner === 're' ? 'Re' : r.winner === 'kontra' ? 'Kontra' : '', r.eyes.re, r.eyes.kontra, ...per]);
  });
  if (s.penalties.length) {
    const sum = s.players.map(() => 0);
    for (const p of s.penalties) sum[p.player]! += p.points;
    rows.push(['', 'Pflichtsolo-Ausgleich', '', '', '', ...sum.map((v) => Math.round(v * 100) / 100)]);
  }
  rows.push(['', 'Endstand', '', '', '', ...s.totals.map((v) => Math.round(v * 100) / 100)]);
  return rows.map((r) => r.map(esc).join(';')).join('\n');
}
