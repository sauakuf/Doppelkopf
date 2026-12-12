import { useState } from 'react';
import { type Card, cardLabel } from '@doppelkopf/engine';
import { type Prefs, COLOR_PROFILES, SPEECH_RATES, TEXT_SCALES, REPORT_DELAYS, THEMES, REMIND_STEPS, HAND_LAYOUTS, type HandLayout, TABLE_LAYOUTS, type TableLayout } from '../prefs';
import { REMINDER_SOUNDS, playAnnounceSound, playReminderSound } from '../notify';
import { DEFAULT_NORMAL_ORDER } from '../sort';
import { useDragReorder } from '../drag';
import { BASE, faceSrc } from '../table-info';
import { useTick } from '../hooks';
import { Dialog } from './Dialog';
import { CardMark } from './CardMark';
import { speak, speechSupported } from '../speech';
import { pushServerGuess, usePush } from '../push';

export function Settings({ prefs, update, onClose }: { prefs: Prefs; update: (p: Partial<Prefs>) => void; onClose: () => void }) {
  const toggles: { key: 'showTotals' | 'highlightHighest'; label: string }[] = [
    { key: 'showTotals', label: 'Punktestand anzeigen' },
    { key: 'highlightHighest', label: 'Höchste Karte im Stich einrahmen' },
  ];
  return (
    <Dialog title="Einstellungen" wide onClose={onClose}>
      <h3 className="sub">Hintergrund</h3>
      <div className="themes">
        {THEMES.map((th) => (
          <button key={th.id} aria-pressed={prefs.theme === th.id} onClick={() => update({ theme: th.id })}>
            <i style={{ background: th.bg }} />
            {th.name}
          </button>
        ))}
      </div>
      <Accessibility prefs={prefs} update={update} />
      <h3 className="sub">Tisch</h3>
      <div className="choices">
        {TABLE_LAYOUTS.map((l) => (
          <button key={l.id} className="choice" aria-pressed={prefs.tableLayout === l.id} onClick={() => update({ tableLayout: l.id })}>
            <DemoTable layout={l.id} />
            <b>{l.name}</b>
            <span className="small">{l.text}</span>
          </button>
        ))}
      </div>
      <h3 className="sub">Handkarten</h3>
      <div className="choices three">
        {HAND_LAYOUTS.map((l) => (
          <button key={l.id} className="choice" aria-pressed={prefs.handLayout === l.id} onClick={() => update({ handLayout: l.id })}>
            <DemoHand layout={l.id} />
            <b>{l.name}</b>
            <span className="small">{l.text}</span>
          </button>
        ))}
      </div>
      <h3 className="sub">Karten</h3>
      <div className="choices">
        {[false, true].map((on) => (
          <button key={String(on)} className="choice" aria-pressed={prefs.fourColor === on} onClick={() => update({ fourColor: on })}>
            <span className="demo-cards">
              {['karo-A', 'herz-A', 'kreuz-A', 'pik-A'].map((f) => (
                <img key={f} src={on ? `${BASE}${f.startsWith('karo') || f.startsWith('kreuz') ? 'cards4' : 'cards'}/${f}-1.webp` : `${BASE}cards/${f}-1.webp`} alt="" />
              ))}
            </span>
            <b>{on ? 'Vier Farben' : 'Klassisch'}</b>
            <span className="small">{on ? 'Karo blau, Kreuz grün: leichter zu unterscheiden, auch bei Farbschwäche' : 'Karo und Herz rot, Kreuz und Pik schwarz'}</span>
          </button>
        ))}
      </div>
      <div className="choices">
        {[false, true].map((on) => (
          <button key={String(on)} className="choice" aria-pressed={prefs.confirmPlay === on} onClick={() => update({ confirmPlay: on })}>
            <b>{on ? 'Mit Bestätigung' : 'Ein Tipp'}</b>
            <span className="small">{on ? 'Erster Tipp hebt die Karte an, zweiter legt sie' : 'Karte wird sofort gelegt'}</span>
          </button>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={prefs.tips} onChange={(e) => update({ tips: e.target.checked })} />
        <span>
          Tipp-Knopf beim Spielen
          <span className="small"> (zeigt, welche Karte der Computer „Schwer“ legen würde; einmal oder dauerhaft)</span>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.vibrate} onChange={(e) => update({ vibrate: e.target.checked })} />
        Vibrieren, wenn du am Zug bist und wenn du einen Stich bekommst (Android)
      </label>
      <h3 className="sub">Gelegte Karten</h3>
      <div className="choices">
        {[true, false].map((on) => (
          <button key={String(on)} className="choice" aria-pressed={prefs.animate === on} onClick={() => update({ animate: on })}>
            <DemoTrick animate={on} />
            {on ? 'Mit Legeanimation' : 'Karte liegt sofort'}
          </button>
        ))}
      </div>
      <h3 className="sub">An- und Absagen</h3>
      <div className="choices">
        {(['klappe', 'zeile'] as const).map((m) => (
          <button key={m} className="choice" aria-pressed={prefs.announceMode === m} onClick={() => update({ announceMode: m })}>
            <DemoAnnounce mode={m} />
            {m === 'klappe' ? 'Aufklappen über Knopf' : 'Immer als Zeile'}
          </button>
        ))}
      </div>
      <h3 className="sub">Nach dem letzten Stich</h3>
      <label className="field">
        Abrechnung öffnen nach
        <select value={prefs.reportDelaySec} onChange={(e) => update({ reportDelaySec: Number(e.target.value) })}>
          {REPORT_DELAYS.map((s) => (
            <option key={s} value={s}>
              {s} Sekunde{s === 1 ? '' : 'n'}
            </option>
          ))}
        </select>
      </label>
      <h3 className="sub">Nach einer Ansage</h3>
      <label className="field">
        Karten sperren für
        <select value={prefs.blockSeconds} onChange={(e) => update({ blockSeconds: Number(e.target.value) })}>
          {[0, 1, 2, 3, 4, 5].map((s) => (
            <option key={s} value={s}>
              {s === 0 ? 'gar nicht' : `${s} Sekunde${s === 1 ? '' : 'n'}`}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.notifyVisual} onChange={(e) => update({ notifyVisual: e.target.checked })} />
        Große Einblendung
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.notifySound} onChange={(e) => update({ notifySound: e.target.checked })} />
        Ton
      </label>
      <p className="small">Je höher die Ansage und je mehr schon angesagt ist, desto stärker die Meldung. Probieren:</p>
      <DemoNotify visual={prefs.notifyVisual} sound={prefs.notifySound} />
      <h3 className="sub">Erinnerung, wenn du lange nicht reagierst</h3>
      {(
        [
          ['remindDeclareSec', 'Vorbehalt und Armut'],
          ['remindPlaySec', 'Karte legen'],
        ] as const
      ).map(([key, label]) => (
        <label key={key} className="field">
          {label}
          <select value={prefs[key]} onChange={(e) => update({ [key]: Number(e.target.value) })}>
            {REMIND_STEPS.map((s) => (
              <option key={s} value={s}>
                {s === 0 ? 'aus' : s < 60 ? `nach ${s} Sekunden` : `nach ${s / 60} Minute${s === 60 ? '' : 'n'}`}
              </option>
            ))}
          </select>
        </label>
      ))}
      <p className="small">Signal (antippen zum Auswählen, „Anhören“ zum Probehören):</p>
      <div className="sounds">
        {REMINDER_SOUNDS.map((s) => (
          <div key={s.id} className={`sound ${prefs.reminderSound === s.id ? 'on' : ''}`}>
            <button aria-pressed={prefs.reminderSound === s.id} onClick={() => { update({ reminderSound: s.id }); playReminderSound(s.id); }}>
              {s.name}
            </button>
            <button className="listen" onClick={() => playReminderSound(s.id)} aria-label={`${s.name} anhören`}>
              Anhören
            </button>
          </div>
        ))}
      </div>
      <PushSettings />
      <h3 className="sub">Sortierung im Normalspiel</h3>
      <p className="small">Karten ziehen, um die Reihenfolge zu ändern. Gilt auch für Hochzeit und Armut; Schweine stehen immer vorn.</p>
      <OrderEditor order={prefs.normalOrder} onChange={(normalOrder) => update({ normalOrder })} />
      <h3 className="sub">Anzeige</h3>
      {toggles.map((x) => (
        <label key={x.key} className="check">
          <input type="checkbox" checked={prefs[x.key]} onChange={(e) => update({ [x.key]: e.target.checked })} />
          {x.label}
        </label>
      ))}
      <div className="row end sticky-foot">
        <span className="small">Änderungen gelten sofort.</span>
        <button className="primary" autoFocus onClick={onClose}>
          Fertig
        </button>
      </div>
    </Dialog>
  );
}

export const DEMO_CARDS = ['kreuz-D-1', 'herz-10-1', 'karo-A-1'];

/** Kleine Vorschau: Karten fallen nacheinander in den Stich, mit oder ohne Animation. */
export function DemoTrick({ animate }: { animate: boolean }) {
  const n = useTick(900) % (DEMO_CARDS.length + 2);
  return (
    <span className={`demo ${animate ? '' : 'still'}`} aria-hidden="true">
      {DEMO_CARDS.slice(0, Math.min(n, DEMO_CARDS.length)).map((id, i) => (
        <img key={id} src={faceSrc(id)} alt="" style={{ left: `${14 + i * 26}%`, rotate: `${(i - 1) * 6}deg` }} />
      ))}
    </span>
  );
}

/** Kleine Vorschau der beiden Ansage-Varianten. */
export function DemoAnnounce({ mode }: { mode: Prefs['announceMode'] }) {
  const tick = useTick(1400);
  const open = mode === 'zeile' || tick % 2 === 1;
  return (
    <span className="demo ann-demo" aria-hidden="true">
      {open ? (
        <>
          <i className="pill re">Re</i>
          <i className="pill">keine 90</i>
          {mode === 'klappe' && <i className="pill">Abbrechen</i>}
        </>
      ) : (
        <i className="pill">An- und Absagen</i>
      )}
    </span>
  );
}

/** Probe der Ansage-Meldungen in vier Stärken. */
export function DemoNotify({ visual, sound }: { visual: boolean; sound: boolean }) {
  const [shown, setShown] = useState<{ key: number; i: number; text: string } | null>(null);
  const samples: { text: string; i: number }[] = [
    { text: 'Re!', i: 0 },
    { text: 'Kontra!', i: 1 },
    { text: 'keine 90!', i: 3 },
    { text: 'schwarz!', i: 5 },
  ];
  return (
    <div className="demo-notify">
      <div className="row">
        {samples.map((s) => (
          <button
            key={s.text}
            onClick={() => {
              if (sound) playAnnounceSound(s.i);
              setShown({ key: Date.now(), i: s.i, text: s.text });
            }}
          >
            {s.text.replace('!', '')}
          </button>
        ))}
      </div>
      <span className="demo stage" aria-hidden="true">
        {visual && shown && (
          <span key={shown.key} className={`banner ${shown.text === 'Kontra!' ? 'kontra' : 're'} i${shown.i}`}>
            {shown.text}
          </span>
        )}
        {!visual && <span className="small">Einblendung ist aus</span>}
      </span>
    </div>
  );
}

/** Eigene Sortierung festlegen: alle 24 Kartenbilder per Ziehen ordnen. */
export function OrderEditor({ order, onChange }: { order: string[]; onChange: (o: string[]) => void }) {
  const drag = useDragReorder(order, onChange);
  const changed = order.join() !== DEFAULT_NORMAL_ORDER.join();
  return (
    <div>
      <div className="order">
        {order.map((f) => (
          <span key={f} className="ordercard" {...drag.handlers(f)}>
            <img src={faceSrc(`${f}-1`)} alt={cardLabel({ ...(parseFace(f)), copy: 1 })} draggable={false} />
          </span>
        ))}
      </div>
      <div className="row">
        <button disabled={!changed} onClick={() => onChange([...DEFAULT_NORMAL_ORDER])}>
          Standardsortierung
        </button>
      </div>
    </div>
  );
}

export const parseFace = (f: string) => {
  const [suit, rank] = f.split('-') as [Card['suit'], Card['rank']];
  return { suit, rank };
};

/** Kleine Vorschau der Handkarten-Darstellung. */
/** Skizze des Tisches für die Auswahl. */
function DemoTable({ layout }: { layout: TableLayout }) {
  const k = layout === 'kompakt';
  const back = (x: number, y: number, w: number, h: number, key: string) => <rect key={key} x={x} y={y} width={w} height={h} rx="1" fill="#6b4a2a" stroke="#f4ebdc" strokeWidth="0.6" />;
  const row = (x0: number, y: number, n: number, step: number, w: number, h: number, id: string) => Array.from({ length: n }, (_, i) => back(x0 + i * step, y, w, h, `${id}${i}`));
  const col = (x: number, y0: number, n: number, step: number, w: number, h: number, id: string) => Array.from({ length: n }, (_, i) => back(x, y0 + i * step, w, h, `${id}${i}`));
  return (
    <svg className="demotable" viewBox="0 0 120 80" aria-hidden="true">
      <rect width="120" height="80" rx="4" fill="rgba(0,0,0,.06)" />
      {row(k ? 48 : 44, 4, 12, k ? 2 : 2.6, 6, 9, 't')}
      {k ? col(10, 22, 12, 1.6, 8, 5, 'l') : col(8, 16, 12, 2.6, 9, 6, 'l')}
      {k ? col(102, 22, 12, 1.6, 8, 5, 'r') : col(103, 16, 12, 2.6, 9, 6, 'r')}
      <rect x={k ? 54 : 52} y={k ? 30 : 26} width={k ? 6 : 8} height={k ? 9 : 12} rx="1" fill="#fff" stroke="#999" strokeWidth=".5" />
      <rect x={k ? 61 : 61} y={k ? 31 : 28} width={k ? 6 : 8} height={k ? 9 : 12} rx="1" fill="#fff" stroke="#999" strokeWidth=".5" />
      {Array.from({ length: k ? 6 : 12 }, (_, i) => (
        <rect key={`h${i}`} x={k ? 30 + i * 10 : 24 + i * 6} y={k ? 50 : 58} width={k ? 9 : 8} height={k ? 13 : 12} rx="1" fill="#fff" stroke="#999" strokeWidth=".5" />
      ))}
      {k && Array.from({ length: 6 }, (_, i) => <rect key={`g${i}`} x={30 + i * 10} y={65} width={9} height={13} rx="1" fill="#fff" stroke="#999" strokeWidth=".5" />)}
    </svg>
  );
}

function DemoHand({ layout }: { layout: HandLayout }) {
  const two = layout === 'zwei' || layout === 'versetzt';
  const n = two ? [6, 6] : [12];
  const w = layout === 'reihe' ? 14 : layout === 'gross' ? 20 : 15;
  return (
    <div className="demohand" aria-hidden="true">
      {n.map((k, r) => (
        <div key={r} className="demorow" style={{ marginTop: r ? (layout === 'versetzt' ? -w * 0.75 : 2) : 0 }}>
          {Array.from({ length: k }, (_, i) => {
            const dim = layout !== 'reihe' && (r * 6 + i) % 3 !== 0;
            const step = layout === 'reihe' ? w * 0.78 : layout === 'gross' ? (dim ? w * 0.3 : w * 0.58) : w + 2;
            return <i key={i} className={dim ? 'dim' : ''} style={{ width: w, height: w * 1.42, marginRight: step - w }} />;
          })}
        </div>
      ))}
    </div>
  );
}

const MARK_DEMO = ['kreuz-D-1', 'pik-A-1', 'herz-10-1', 'karo-K-1'];

/** Einstellungen für Menschen mit Seh- oder anderen Einschränkungen. */
function Accessibility({ prefs, update }: { prefs: Prefs; update: (p: Partial<Prefs>) => void }) {
  const canSpeak = speechSupported();
  return (
    <section aria-labelledby="a11y-head">
      <h3 className="sub" id="a11y-head">
        Barrierefreiheit
      </h3>
      <p className="small">Farbprofil</p>
      <div className="choices three">
        {COLOR_PROFILES.map((c) => (
          <button
            key={c.id}
            className="choice"
            aria-pressed={prefs.colorProfile === c.id}
            // Ein besonderes Profil schaltet die Farbzeichen und das Vierfarbenblatt gleich mit ein; beides lässt sich danach wieder abwählen.
            onClick={() => update(c.id === 'standard' ? { colorProfile: c.id } : { colorProfile: c.id, suitMarks: true, fourColor: true })}
          >
            <span className={`profile-demo ${c.id}`} aria-hidden="true">
              <span className="pd-re">{c.id === 'standard' ? '' : '▲ '}Re</span>
              <span className="pd-kontra">{c.id === 'standard' ? '' : '● '}Kontra</span>
            </span>
            <b>{c.name}</b>
            <span className="small">{c.text}</span>
          </button>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={prefs.suitMarks} onChange={(e) => update({ suitMarks: e.target.checked })} />
        <span>
          Farbzeichen groß auf den Karten
          <span className="small"> (♣ ♠ ♥ ♦ und Wert in der Ecke: Farben an der Form erkennbar, nicht nur an der Farbe)</span>
        </span>
      </label>
      <span className={`marks-demo ${prefs.suitMarks ? 'suitmarks' : ''}`} aria-hidden="true">
        {MARK_DEMO.map((id) => {
          const [suit, rank] = id.split('-') as [string, string];
          return (
            <span key={id} className="mark-demo">
              <img src={faceSrc(id)} alt="" />
              <CardMark card={{ suit, rank, copy: 1 } as Card} />
            </span>
          );
        })}
      </span>
      <p className="small">Schriftgröße</p>
      <div className="choices four" role="group" aria-label="Schriftgröße">
        {TEXT_SCALES.map((t) => (
          <button key={t} className="choice textscale" aria-pressed={prefs.textScale === t} onClick={() => update({ textScale: t })}>
            <span style={{ fontSize: `${t}%` }} aria-hidden="true">
              Aa
            </span>
            {t} %
          </button>
        ))}
      </div>
      <p className="small">Gelegte Karten und Ansagen vorlesen</p>
      {canSpeak ? (
        <>
          <label className="check">
            <input type="checkbox" checked={prefs.speech} onChange={(e) => update({ speech: e.target.checked })} />
            <span>
              Sprachausgabe
              <span className="small"> (liest Ansagen, Vorbehalte, wer den Stich bekommt und „Du bist am Zug“ vor)</span>
            </span>
          </label>
          {prefs.speech && (
            <div className="subopts">
              <label className="check">
                <input type="checkbox" checked={prefs.speechCards} onChange={(e) => update({ speechCards: e.target.checked })} />
                Auch jede gelegte Karte der anderen vorlesen
              </label>
              <label className="check">
                <input type="checkbox" checked={prefs.speechWait} onChange={(e) => update({ speechWait: e.target.checked })} />
                Computer warten, bis fertig vorgelesen ist
              </label>
              <label className="field">
                Sprechtempo
                <select value={prefs.speechRate} onChange={(e) => update({ speechRate: Number(e.target.value) })}>
                  {SPEECH_RATES.map((r) => (
                    <option key={r.rate} value={r.rate}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <button onClick={() => speak('Flauschiger Fuchs legt Kreuz Dame. Du bekommst den Stich, 25 Augen. Du bist am Zug.', prefs.speechRate, true)}>Probe anhören</button>
            </div>
          )}
        </>
      ) : (
        <p className="small">Dieses Gerät bietet keine eingebaute Sprachausgabe an. Ein Bildschirmleser liest trotzdem alles vor.</p>
      )}
      <p className="small">
        Mit Bildschirmleser (TalkBack, VoiceOver, NVDA) werden gelegte Karten, Stiche und Ansagen auch ohne Sprachausgabe angesagt. Tastatur: <kbd>H</kbd> springt
        in die Hand, <kbd>←</kbd> <kbd>→</kbd> wählen die Karte, <kbd>Eingabe</kbd> legt sie, <kbd>T</kbd> sagt den Stich an, <kbd>W</kbd> wiederholt die letzte Meldung.
      </p>
    </section>
  );
}

/** Benachrichtigungen beim Online-Spiel (standardmäßig aus). */
function PushSettings() {
  const p = usePush(pushServerGuess());
  return (
    <>
      <h3 className="sub">Benachrichtigungen (online)</h3>
      <label className="check">
        <input type="checkbox" checked={p.on} disabled={p.busy || (!p.mode && !p.on)} onChange={(e) => void p.toggle(e.target.checked)} />
        Benachrichtigen, wenn ich am Tisch gebraucht werde
      </label>
      <p className="small">
        {p.mode === 'app'
          ? 'Die App meldet sich, wenn du online am Zug bist, „Weiter“ drücken oder abstimmen sollst und sie gerade im Hintergrund liegt. Bei ganz geschlossener App kommt noch nichts.'
          : p.mode === 'web'
            ? 'Der Browser meldet sich, wenn du online am Zug bist, „Weiter“ drücken oder abstimmen sollst und die Seite im Hintergrund liegt oder geschlossen ist. Gemeldet wird nach 15 Sekunden und dann erst wieder, wenn du zurück warst.'
            : 'Dieser Browser kann keine Benachrichtigungen (auf dem iPhone erst, wenn die Seite zum Home-Bildschirm hinzugefügt ist).'}
      </p>
      {p.busy && <p className="small">Einen Moment …</p>}
      {p.note && <p className="small share-error">{p.note}</p>}
    </>
  );
}
