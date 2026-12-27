/** Bausteine der Einstellungen: kleine Vorschauen, Reihenfolge-Editor, Schalter (aus Settings.tsx ausgelagert). */
import { type CSSProperties, useState } from 'react';
import { type Card, cardLabel } from '@doppelkopf/engine';
import { useAtTable } from '../at-table';
import { type ArmutBack, type Prefs, type HandLayout, type PartyStyle, type TableLayout, THEMES, allowsTableTheme } from '../prefs';
import { ANNOUNCE_STYLES, type AnnounceStyle, type EventSounds, SOUND_EVENTS, playAnnounceSound, playReminderSound, playSound } from '../notify';
import { type Look, type LookKey, setOwnLook, useLooks, useShownGame } from '../look';
import { GAMES } from '../games/skat/skat-prefs';
import { settingsAccount, setSyncOptions, useSyncState } from '../settings-sync';
import { DEFAULT_NORMAL_ORDER } from '../sort';
import { useDragReorder } from '../drag';
import { faceSrc } from '../table-info';
import { useTick } from '../hooks';
import { pushServerGuess, usePush } from '../push';
import { setStatsEnabled, statsEnabled } from '../usage-stats';
import { rankVoices, speak, useVoices } from '../speech';
import { errorReportsEnabled, setErrorReportsEnabled } from '../error-report';
import { Check, Select } from './Field';
import { PartyMark, partyClass } from './PartyMark';

const DEMO_CARDS = ['kreuz-D-1', 'herz-10-1', 'karo-A-1'];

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
export function DemoAnnounce({ mode, nextOnly = false }: { mode: Prefs['announceMode']; nextOnly?: boolean }) {
  const tick = useTick(1400);
  const open = mode === 'zeile' || tick % 2 === 1;
  return (
    <span className="demo ann-demo" aria-hidden="true">
      {open ? (
        <>
          <i className="pill re">Re</i>
          {!nextOnly && <i className="pill">keine 90</i>}
          {mode === 'klappe' && <i className="pill">Abbrechen</i>}
        </>
      ) : (
        <i className="pill">An- und Absagen</i>
      )}
    </span>
  );
}

/** Probe der Ansage-Meldungen in vier Stärken; `short`: nur Kontra und Re (alle Spiele außer Doppelkopf). */
export function DemoNotify({ visual, sound, style, short = false }: { visual: boolean; sound: boolean; style: AnnounceStyle; short?: boolean }) {
  const [shown, setShown] = useState<{ key: number; i: number; text: string } | null>(null);
  const samples: { text: string; i: number }[] = short ? [{ text: 'Kontra!', i: 1 }, { text: 'Re!', i: 2 }] : [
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
              if (sound) playAnnounceSound(s.i, style);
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

const SIDE_SORT_DEMO: Record<'farbe' | 'wert', string[]> = {
  farbe: ['kreuz-A', 'kreuz-10', 'pik-A', 'pik-K', 'herz-A', 'herz-K'],
  wert: ['kreuz-A', 'pik-A', 'herz-A', 'kreuz-10', 'pik-K', 'herz-K'],
};

/** Kleine Vorschau: Fehlkarten nach Farbe oder nach Wert. */
export function DemoSideSort({ mode }: { mode: 'farbe' | 'wert' }) {
  return (
    <span className="demo sidesort" aria-hidden="true">
      {SIDE_SORT_DEMO[mode].map((f) => (
        <img key={f} src={faceSrc(`${f}-1`)} alt="" draggable={false} />
      ))}
    </span>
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

const parseFace = (f: string) => {
  const [suit, rank] = f.split('-') as [Card['suit'], Card['rank']];
  return { suit, rank };
};

/** Skizze des Tisches für die Auswahl. */
export function DemoTable({ layout }: { layout: TableLayout }) {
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

/**
 * Zwei Namensschilder als Vorschau der Parteianzeige: Re angesagt, Kontra nur bekannt.
 * `turn`: beide am Zug, mit Schein in dieser Farbe (null = Farbe der Partei).
 */
export function DemoParty({ look, showCall, turn }: { look: PartyStyle; showCall?: boolean; turn?: string | null }) {
  return (
    <span className="demoparty" aria-hidden="true" style={turn === undefined ? undefined : ({ '--turn-set': turn ?? 'initial' } as CSSProperties)}>
      {([['re', true, 'Anna'], ['kontra', false, 'Ben']] as const).map(([party, said, name]) => (
        <span key={party} className={`seatinfo ${partyClass(look, party, said)}${turn === undefined ? '' : ' active'}`}>
          <PartyMark look={look} party={party} said={said} showCall={showCall} />
          <span className="seat-body">
            <strong>{name}</strong>
          </span>
        </span>
      ))}
    </span>
  );
}

/** Kleine Vorschau: drei von acht Handkarten kamen bei der Armut zurück. */
export function DemoArmut({ look }: { look: ArmutBack }) {
  const back = [0, 3, 4];
  return (
    <div className="demohand demoarmut" aria-hidden="true">
      {look === 'zeile' && <div className="demorow">{back.map((i) => <i key={i} style={{ width: 11, height: 16, marginRight: 3 }} />)}</div>}
      <div className="demorow">
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} className={look === 'reiter' && back.includes(i) ? 'back' : ''} style={{ width: 22, height: 31, marginRight: -6 }} />
        ))}
      </div>
    </div>
  );
}

/** Kleine Vorschau der Handkarten-Darstellung. */
export function DemoHand({ layout }: { layout: HandLayout }) {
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

export const MARK_DEMO = ['kreuz-D-1', 'pik-A-1', 'herz-10-1', 'karo-K-1'];

/** Benachrichtigungen beim Online-Spiel (standardmäßig aus). */
export function PushSettings() {
  const p = usePush(pushServerGuess());
  return (
    <>
      <Check checked={p.on} disabled={p.busy || (!p.mode && !p.on)} onChange={(on) => void p.toggle(on)}>
        Benachrichtigen, wenn ich am Tisch gebraucht werde oder Freunde mich einladen
      </Check>
      <p className="small">
        {p.mode === 'app'
          ? 'Die App meldet sich, wenn du online am Zug bist, „Weiter“ drücken oder abstimmen sollst und sie gerade im Hintergrund liegt. Bei ganz geschlossener App kommt noch nichts, und Einladungen von Freunden siehst du beim Öffnen der App.'
          : p.mode === 'web'
            ? 'Der Browser meldet sich, wenn du online am Zug bist, „Weiter“ drücken oder abstimmen sollst und die Seite im Hintergrund liegt oder geschlossen ist. Gemeldet wird nach 15 Sekunden und dann erst wieder, wenn du zurück warst. Einladungen kommen nur von Freunden und Mitgliedern deiner Gruppen und brauchen ein Spielerkonto.'
            : 'Dieser Browser kann keine Benachrichtigungen (auf dem iPhone erst, wenn die Seite zum Home-Bildschirm hinzugefügt ist).'}
      </p>
      {p.busy && <p className="small">Einen Moment …</p>}
      {p.note && <p className="small share-error">{p.note}</p>}
    </>
  );
}

/** Anonyme Nutzungsstatistik: standardmäßig aus, nur der Spieler selbst schaltet sie ein (gespeichert auf dem Gerät). */
export function StatsToggle() {
  const [on, setOn] = useState(statsEnabled);
  return (
    <>
      <Check
        checked={on}
        onChange={(v) => {
          setStatsEnabled(v);
          setOn(v);
        }}
      >
        Anonyme Nutzungsstatistik senden
      </Check>
      <p className="small">
        Freiwillig und standardmäßig aus. Wenn du es einschaltest, wird nur gezählt, dass die App gestartet und ein Spiel beendet wurde (mit Art des Tisches und
        Spielart), ohne Namen, Karten oder Gerätekennung. Du kannst es jederzeit wieder ausschalten.
      </p>
    </>
  );
}

/** Fehlerberichte bei Abstürzen: standardmäßig an, der Spieler kann widersprechen. */
export function ErrorsToggle() {
  const [on, setOn] = useState(errorReportsEnabled);
  return (
    <>
      <Check
        checked={on}
        onChange={(v) => {
          setErrorReportsEnabled(v);
          setOn(v);
        }}
      >
        Fehlerberichte senden
      </Check>
      <p className="small">
        Stürzt das Spiel ab, geht eine kurze technische Fehlermeldung (Fehlertext, Stelle im Programm, Browser) an unseren Server, damit wir den Fehler beheben können. Ohne
        Namen und ohne Karten. Du kannst das hier jederzeit ausschalten.
      </p>
    </>
  );
}

/** Auswahl der Vorlesestimme aus den deutschen Stimmen des Geräts, beste zuerst. Gilt am Tisch und im Tutorial. */
export function VoicePicker({ prefs, update }: { prefs: Prefs; update: (p: Partial<Prefs>) => void }) {
  const voices = rankVoices(useVoices());
  // Eine auf einem anderen Gerät gewählte Stimme gibt es hier vielleicht nicht: dann gilt „Automatisch“.
  const chosen = voices.some((v) => v.voiceURI === prefs.speechVoice) ? prefs.speechVoice : '';
  return (
    <>
      <label className="field">
        Stimme
        <Select
          value={chosen}
          options={[['', 'Automatisch, passend zur Figur'], ...voices.map((v) => [v.voiceURI, `${v.name}${v.localService ? '' : ' (online)'}`] as const)]}
          onChange={(speechVoice) => update({ speechVoice })}
          style={{ minWidth: 0, maxWidth: '65%' }}
        />
      </label>
      <p className="field-note">
        {voices.length === 0 ? 'Auf diesem Gerät ist keine deutsche Stimme zu finden. ' : ''}
        Gilt am Tisch und im Tutorial.{voices.some((v) => !v.localService) ? ' Bei „online“ geht der vorgelesene Text zum Sprechen an den Anbieter des Browsers.' : ''}
      </p>
      <button onClick={() => speak('Flauschiger Fuchs legt Kreuz Dame. Du bekommst den Stich, 25 Punkte. Du bist am Zug.', prefs.speechRate, true, prefs.speechVoice)}>Probe anhören</button>
    </>
  );
}

const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;

/** Häkchen unter einer Einstellung des Aussehens: gilt sie nur im gezeigten Spiel? `value`: was hier gerade gilt. */
export function OnlyHere({ what, value }: { what: LookKey; value: string | boolean }) {
  const game = useShownGame();
  const looks = useLooks();
  const has = (look: Look | undefined) => look?.[what] !== undefined;
  const others = GAMES.filter((g) => g.id !== game && has(looks[g.id]));
  return (
    <div className="only-here">
      <Check checked={has(looks[game])} onChange={(on) => setOwnLook(what, on ? value : undefined)}>
        Nur für {gameName(game)}
      </Check>
      {!has(looks[game]) && others.length > 0 && (
        <span className="small">
          Gilt für alle Spiele außer {others.map((g) => g.name).join(', ')}: Dort ist etwas Eigenes eingestellt.
        </span>
      )}
    </div>
  );
}

/** Warum der gewählte Hintergrund gerade nicht zu sehen ist oder der des Stammtischs nicht gilt. */
export function TableThemeNote({ prefs }: { prefs: Prefs }) {
  const theme = useAtTable()?.look?.theme;
  const table = THEMES.find((t) => t.id === theme);
  if (prefs.colorProfile !== 'standard') return <p className="small">Mit deinem Farbprofil bleibt auch am Stammtisch dein eigener Hintergrund.</p>;
  if (!table || !allowsTableTheme(prefs)) return null;
  return <p className="small">Gerade siehst du den Hintergrund des Stammtischs ({table.name}). Deine Auswahl gilt überall sonst.</p>;
}

/** Ton je Ereignis: Auswahlliste und „Anhören“. `tricks`/`calls`: Gibt es im Spiel Stiche und Ansagen? */
export function EventSoundRows({ prefs, update, tricks, calls }: { prefs: Prefs; update: (p: Partial<Prefs>) => void; tricks: boolean; calls: boolean }) {
  const set = (id: keyof EventSounds, sound: string) => {
    update({ sounds: { ...prefs.sounds, [id]: sound } });
    hear(sound);
  };
  const hear = (sound: string) => (sound === 'erinnerung' ? playReminderSound(prefs.reminderSound) : playSound(sound));
  return (
    <>
      {SOUND_EVENTS.filter((e) => tricks || !e.trick).map((e) => (
        <SoundRow
          key={e.id}
          name={e.name}
          value={prefs.sounds[e.id]}
          options={[...(e.id === 'warteraum' ? [['erinnerung', 'Wie die Erinnerung'] as const] : []), ...e.sounds.map((s) => [s.id, s.name] as const)]}
          onChange={(id) => set(e.id, id)}
          onHear={() => hear(prefs.sounds[e.id])}
        />
      ))}
      {calls && (
        <SoundRow
          name={'An- und Absagen'}
          value={prefs.notifySound ? prefs.announceSound : 'aus'}
          options={ANNOUNCE_STYLES.map((s) => [s.id, s.name] as const)}
          onChange={(id) => {
            const style = ANNOUNCE_STYLES.find((s) => s.id === id)?.id;
            update(style ? { notifySound: true, announceSound: style } : { notifySound: false });
            if (style) playAnnounceSound(1, style);
          }}
          onHear={() => playAnnounceSound(1, prefs.announceSound)}
        />
      )}
    </>
  );
}

function SoundRow({ name, value, options, onChange, onHear }: { name: string; value: string; options: readonly (readonly [string, string])[]; onChange: (id: string) => void; onHear: () => void }) {
  return (
    <div className="sound-row">
      <label className="field">
        {name}
        <Select value={value} options={[['aus', 'aus'], ...options]} onChange={onChange} />
      </label>
      <button disabled={value === 'aus'} onClick={onHear} aria-label={`${name} anhören`}>
        Anhören
      </button>
    </div>
  );
}

/** Abgleich der Einstellungen über das Spielerkonto. */
export function SyncSettings() {
  const { off, sizes, error } = useSyncState();
  const account = settingsAccount();
  if (!account) return <p className="small">Deine Einstellungen liegen nur auf diesem Gerät. Mit einem Spielerkonto (Statistik → Rangliste → Online) sind sie auf allen Geräten gleich.</p>;
  return (
    <>
      <Check checked={!off} onChange={(on) => setSyncOptions({ off: !on })}>
        Dieselben Einstellungen auf allen Geräten
      </Check>
      <Check checked={sizes} disabled={off} onChange={(on) => setSyncOptions({ sizes: on })}>
        Auch Schrift- und Kartengröße, Tisch und Handkarten
      </Check>
      <p className="small">
        {error
          ? `Der Abgleich mit deinem Spielerkonto hat nicht geklappt: ${error}`
          : off
            ? 'Dieses Gerät behält seine eigenen Einstellungen.'
            : `Gespeichert im Spielerkonto „${account.name}“, auch deine eigenen Hausregeln. Stimme, Benachrichtigungen und Datenschutz stellst du auf jedem Gerät selbst ein.`}
      </p>
    </>
  );
}
