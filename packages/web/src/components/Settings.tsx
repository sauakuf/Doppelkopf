import { type ReactNode, useState } from 'react';
import { type Card, cardLabel } from '@doppelkopf/engine';
import { type Prefs, COLOR_PROFILES, SPEECH_RATES, TEXT_SCALES, REPORT_DELAYS, THEMES, REMIND_STEPS, HAND_LAYOUTS, type HandLayout, TABLE_LAYOUTS, type TableLayout } from '../prefs';
import { REMINDER_SOUNDS, playAnnounceSound, playReminderSound } from '../notify';
import { DEFAULT_NORMAL_ORDER, SIDE_SORTS } from '../sort';
import { useDragReorder } from '../drag';
import { BASE, faceSrc } from '../table-info';
import { useTick } from '../hooks';
import { Dialog } from './Dialog';
import { CardMark } from './CardMark';
import { speak, speechSupported } from '../speech';
import { pushServerGuess, usePush } from '../push';
import { usePrefsUpdate } from '../prefs-context';
import { setStatsEnabled, statsEnabled } from '../usage-stats';
import { errorReportsEnabled, setErrorReportsEnabled } from '../error-report';

type Update = (p: Partial<Prefs>) => void;

/** Themen der Einstellungen, in dieser Reihenfolge auf der Startseite. */
export const SETTING_GROUPS = [
  { id: 'aussehen', name: 'Aussehen', text: 'Hintergrund, Tisch, Handkarten, Kartenbild' },
  { id: 'bedienung', name: 'Bedienung', text: 'Karte legen, Ansage-Knopf, Tipps, Sortierung' },
  { id: 'ansagen', name: 'Ansagen und Töne', text: 'Einblendung, Ton, Sperre, Vibrieren' },
  { id: 'erinnerungen', name: 'Erinnerungen', text: 'Erinnerung, Signal, Benachrichtigungen' },
  { id: 'barrierefreiheit', name: 'Barrierefreiheit', text: 'Farbprofil, Schriftgröße, Vorlesen' },
  { id: 'datenschutz', name: 'Datenschutz', text: 'Nutzungsstatistik, Fehlerberichte' },
] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number]['id'];

/** Eine einzelne Einstellung: gehört zu einem Thema und wird über Titel und Stichwörter gefunden. */
export interface SettingItem {
  id: string;
  group: SettingGroup;
  title: string;
  /** Weitere Suchwörter (Synonyme), werden nicht angezeigt. */
  keys?: string;
  body: ReactNode;
}

/** Für die Suche: klein, ohne Umlaute und Satzzeichen. */
export const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ');

/** Passt eine Einstellung zur Suche? Jedes Wort der Suche muss irgendwo vorkommen. */
export function matches(item: { title: string; keys?: string; group?: SettingGroup }, query: string): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const group = SETTING_GROUPS.find((g) => g.id === item.group);
  const hay = norm(`${item.title} ${item.keys ?? ''} ${group?.name ?? ''}`);
  return words.every((w) => hay.includes(w));
}

const COMMON_SEARCH = { title: 'Häufig', keys: 'ton toene sound schrift schriftgroesse text gross' };
const GAME_SEARCH = { title: 'Dieses Spiel', keys: 'tempo schnell langsam spielstaerke staerke computer gegner schwierigkeit level leicht mittel schwer profi gott' };

const onOff = (on: boolean) => (on ? 'an' : 'aus');
const secs = (s: number) => (s === 0 ? 'aus' : s < 60 ? `${s} s` : `${s / 60} min`);

/** Eine Zeile je Thema: was gerade eingestellt ist (zugeklappt sichtbar). */
export function groupSummary(g: SettingGroup, p: Prefs): string {
  const name = <T extends { id: string; name: string }>(list: readonly T[], id: string) => list.find((x) => x.id === id)?.name ?? id;
  switch (g) {
    case 'aussehen':
      return [name(THEMES, p.theme), `Tisch ${name(TABLE_LAYOUTS, p.tableLayout)}`, `Hand ${name(HAND_LAYOUTS, p.handLayout)}`, p.fourColor ? 'Vier Farben' : 'Klassisch'].join(' · ');
    case 'bedienung':
      return [p.confirmPlay ? 'Mit Bestätigung' : 'Ein Tipp', p.announceMode === 'zeile' ? 'Ansagen als Zeile' : 'Ansagen über Knopf', `Tipp-Knopf ${onOff(p.tips)}`, `Sortierung ${name(SIDE_SORTS, p.sideSort)}`, ...(p.revokeLock ? [] : ['Falsch bedienen möglich'])].join(' · ');
    case 'ansagen':
      return [`Einblendung ${onOff(p.notifyVisual)}`, `Ton ${onOff(p.notifySound)}`, p.blockSeconds ? `${p.blockSeconds} s Sperre` : 'keine Sperre', ...(p.vibrate ? ['Vibrieren'] : [])].join(' · ');
    case 'erinnerungen':
      return [`Karte legen ${secs(p.remindPlaySec)}`, `Vorbehalt ${secs(p.remindDeclareSec)}`, name(REMINDER_SOUNDS, p.reminderSound)].join(' · ');
    case 'barrierefreiheit':
      return [name(COLOR_PROFILES, p.colorProfile), `Schrift ${p.textScale} %`, `Vorlesen ${onOff(p.speech)}`].join(' · ');
    case 'datenschutz':
      return `Nutzungsstatistik ${onOff(statsEnabled())} · Fehlerberichte ${onOff(errorReportsEnabled())}`;
  }
}

/** Einstellungen auf einer Seite: oben „Häufig“, darunter die Themen zum Aufklappen; die Suche klappt passende Themen auf. */
export function Settings({ prefs, update, onClose, game }: { prefs: Prefs; update: Update; onClose: () => void; game?: ReactNode }) {
  const [open, setOpen] = useState<SettingGroup | null>(null);
  const [query, setQuery] = useState('');
  const items = settingItems(prefs, update);
  const searching = query.trim() !== '';
  const hits = searching ? items.filter((it) => matches(it, query)) : items;
  const gameHit = !searching || (!!game && matches(GAME_SEARCH, query)) || matches(COMMON_SEARCH, query);
  return (
    <Dialog title="Einstellungen" wide onClose={onClose}>
      <input
        type="search"
        className="settings-search"
        placeholder="Einstellung suchen …"
        aria-label="Einstellung suchen"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {gameHit && (
        <section className="settings-card" aria-labelledby="common-head">
          <h3 className="card-head" id="common-head">
            Häufig
          </h3>
          {game}
          <label className="check">
            <input type="checkbox" checked={prefs.notifySound} onChange={(e) => update({ notifySound: e.target.checked })} />
            <span>Ton bei Ansagen</span>
          </label>
          <label className="field">
            Schriftgröße
            <select value={prefs.textScale} onChange={(e) => update({ textScale: Number(e.target.value) })}>
              {TEXT_SCALES.map((t) => (
                <option key={t} value={t}>
                  {t} %
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
      {searching && hits.length === 0 && !gameHit && <p className="small">Nichts gefunden. Versuch es mit einem anderen Wort, z. B. „Ton“, „Karten“ oder „Farbe“.</p>}
      {SETTING_GROUPS.map((g) => {
        const mine = hits.filter((it) => it.group === g.id);
        const expanded = searching ? mine.length > 0 : open === g.id;
        const empty = searching && mine.length === 0;
        return (
          <section key={g.id} className={`acc ${expanded ? 'open' : ''} ${empty ? 'dim' : ''}`}>
            <button
              className="acc-head"
              aria-expanded={expanded}
              disabled={empty}
              onClick={() => {
                if (searching) setQuery('');
                setOpen(expanded && !searching ? null : g.id);
              }}
            >
              <span className="gt">
                <b>{g.name}</b>
                <span className="small">{searching ? (empty ? 'kein Treffer' : `${mine.length} Treffer`) : groupSummary(g.id, prefs)}</span>
              </span>
              <span className="chev" aria-hidden="true">
                {expanded ? '▴' : '▾'}
              </span>
            </button>
            {expanded && (
              <div className="acc-body">
                {mine.map((it) => (
                  <section key={it.id} className="setting-item">
                    <h3 className="sub">{it.title}</h3>
                    {it.body}
                  </section>
                ))}
              </div>
            )}
          </section>
        );
      })}
      <div className="row end sticky-foot">
        <span className="small">Änderungen gelten sofort.</span>
        <button className="primary" onClick={onClose}>
          Fertig
        </button>
      </div>
    </Dialog>
  );
}

/** Alle Einstellungen als Liste; die Reihenfolge innerhalb eines Themas ist die Anzeigereihenfolge. */
export function settingItems(prefs: Prefs, update: Update): SettingItem[] {
  const check = (key: keyof Prefs, label: ReactNode) => (
    <label className="check">
      <input type="checkbox" checked={prefs[key] as boolean} onChange={(e) => update({ [key]: e.target.checked })} />
      <span>{label}</span>
    </label>
  );
  const canSpeak = speechSupported();
  return [
    // ---- Aussehen
    {
      id: 'theme',
      group: 'aussehen',
      title: 'Hintergrund',
      keys: 'farbe tisch filz holz hell dunkel thema design',
      body: (
        <div className="themes">
          {THEMES.map((th) => (
            <button key={th.id} aria-pressed={prefs.theme === th.id} onClick={() => update({ theme: th.id })}>
              <i style={{ background: th.bg }} />
              {th.name}
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'table',
      group: 'aussehen',
      title: 'Tisch',
      keys: 'kompakt standard gegner layout anordnung handy klein',
      body: (
        <div className="choices">
          {TABLE_LAYOUTS.map((l) => (
            <button key={l.id} className="choice" aria-pressed={prefs.tableLayout === l.id} onClick={() => update({ tableLayout: l.id })}>
              <DemoTable layout={l.id} />
              <b>{l.name}</b>
              <span className="small">{l.text}</span>
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'hand',
      group: 'aussehen',
      title: 'Handkarten',
      keys: 'karten hand reihe zwei gross klein ueberlappend groesse',
      body: (
        <div className="choices three">
          {HAND_LAYOUTS.map((l) => (
            <button key={l.id} className="choice" aria-pressed={prefs.handLayout === l.id} onClick={() => update({ handLayout: l.id })}>
              <DemoHand layout={l.id} />
              <b>{l.name}</b>
              <span className="small">{l.text}</span>
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'fourColor',
      group: 'aussehen',
      title: 'Kartenbild',
      keys: 'karten vier farben vierfarbenblatt klassisch farbschwaeche karo kreuz',
      body: (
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
      ),
    },
    {
      id: 'animate',
      group: 'aussehen',
      title: 'Gelegte Karten',
      keys: 'animation legeanimation bewegung stich karten',
      body: (
        <div className="choices">
          {[true, false].map((on) => (
            <button key={String(on)} className="choice" aria-pressed={prefs.animate === on} onClick={() => update({ animate: on })}>
              <DemoTrick animate={on} />
              {on ? 'Mit Legeanimation' : 'Karte liegt sofort'}
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'display',
      group: 'aussehen',
      title: 'Anzeige am Tisch',
      keys: 'punktestand punkte hoechste karte einrahmen stich markieren',
      body: (
        <>
          {check('showTotals', 'Punktestand anzeigen')}
          {check('highlightHighest', 'Höchste Karte im Stich einrahmen')}
        </>
      ),
    },
    // ---- Bedienung
    {
      id: 'confirmPlay',
      group: 'bedienung',
      title: 'Karte legen',
      keys: 'bestaetigung tippen antippen versehentlich doppelt klick karten',
      body: (
        <div className="choices">
          {[false, true].map((on) => (
            <button key={String(on)} className="choice" aria-pressed={prefs.confirmPlay === on} onClick={() => update({ confirmPlay: on })}>
              <b>{on ? 'Mit Bestätigung' : 'Ein Tipp'}</b>
              <span className="small">{on ? 'Erster Tipp hebt die Karte an, zweiter legt sie' : 'Karte wird sofort gelegt'}</span>
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'announceMode',
      group: 'bedienung',
      title: 'An- und Absagen',
      keys: 'ansage absage re kontra keine 90 knopf zeile aufklappen',
      body: (
        <div className="choices">
          {(['klappe', 'zeile'] as const).map((m) => (
            <button key={m} className="choice" aria-pressed={prefs.announceMode === m} onClick={() => update({ announceMode: m })}>
              <DemoAnnounce mode={m} />
              {m === 'klappe' ? 'Aufklappen über Knopf' : 'Immer als Zeile'}
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'revokeLock',
      group: 'bedienung',
      title: 'Falsch bedienen sperren',
      keys: 'falsch bedienen bedienpflicht farbe vertippen versehentlich schummeln mogeln sperren',
      body: (
        <>
          <div className="choices">
            {[true, false].map((on) => (
              <button key={String(on)} className="choice" aria-pressed={prefs.revokeLock === on} onClick={() => update({ revokeLock: on })}>
                <b>{on ? 'Ja' : 'Nein'}</b>
                <span className="small">{on ? 'Nur erlaubte Karten lassen sich legen, so vertippst du dich nicht' : 'An Tischen, die es erlauben, kannst du jede Karte legen'}</span>
              </button>
            ))}
          </div>
          <p className="small">Gilt nur an Tischen mit der Regel „Falsch bedienen erlaubt“. Sonst gilt immer die Bedienpflicht.</p>
        </>
      ),
    },
    {
      id: 'tips',
      group: 'bedienung',
      title: 'Tipps beim Spielen',
      keys: 'tipp hilfe vorschlag legeempfehlung computer schwer profi karte lernen',
      body: (
        <>
          {check(
            'tips',
            <>
              Tipp-Knopf beim Spielen
              <span className="small"> (zeigt, welche Karte der Computer legen würde; einmal oder dauerhaft)</span>
            </>,
          )}
          {check(
            'tipsProfi',
            <>
              Tipps vom Computer „Profi“
              <span className="small"> (stärker; aus: „Schwer“, etwas schneller)</span>
            </>,
          )}
        </>
      ),
    },
    {
      id: 'order',
      group: 'bedienung',
      title: 'Sortierung der Handkarten',
      keys: 'sortieren reihenfolge karten hand ordnen trumpf wert wertigkeit farbe asse zehnen fehl fehlkarten',
      body: (
        <>
          <div className="choices">
            {SIDE_SORTS.map((o) => (
              <button key={o.id} className="choice" aria-pressed={prefs.sideSort === o.id} onClick={() => update({ sideSort: o.id })}>
                <DemoSideSort mode={o.id} />
                {o.name}
                <span className="small">{o.text}</span>
              </button>
            ))}
          </div>
          <p className="small">Trümpfe stehen immer vorn. Gilt im Normalspiel und in jedem Solo.</p>
          <p className="small"><b>Normalspiel:</b></p>
          <p className="small">Karten ziehen, um die Reihenfolge zu ändern. Gilt auch für Hochzeit und Armut; Schweine stehen immer vorn.</p>
          <OrderEditor order={prefs.normalOrder} onChange={(normalOrder) => update({ normalOrder })} />
        </>
      ),
    },
    {
      id: 'reportDelay',
      group: 'bedienung',
      title: 'Nach dem letzten Stich',
      keys: 'abrechnung ergebnis sekunden warten spielende',
      body: (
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
      ),
    },
    // ---- Ansagen und Töne
    {
      id: 'notify',
      group: 'ansagen',
      title: 'Meldung bei einer Ansage',
      keys: 'ton toene sound geraeusch einblendung banner gross re kontra laut',
      body: (
        <>
          {check('notifyVisual', 'Große Einblendung')}
          {check('notifySound', 'Ton')}
          <p className="small">Je höher die Ansage und je mehr schon angesagt ist, desto stärker die Meldung. Probieren:</p>
          <DemoNotify visual={prefs.notifyVisual} sound={prefs.notifySound} />
          <p className="small">Alle Töne kurz aus: der Lautsprecher-Knopf oben am Tisch.</p>
        </>
      ),
    },
    {
      id: 'block',
      group: 'ansagen',
      title: 'Nach einer Ansage',
      keys: 'karten sperren sperre warten sekunden versehentlich',
      body: (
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
      ),
    },
    {
      id: 'vibrate',
      group: 'ansagen',
      title: 'Vibrieren',
      keys: 'vibration handy android am zug stich',
      body: check('vibrate', 'Vibrieren, wenn du am Zug bist und wenn du einen Stich bekommst (Android)'),
    },
    // ---- Erinnerungen
    {
      id: 'remind',
      group: 'erinnerungen',
      title: 'Erinnerung, wenn du lange nicht reagierst',
      keys: 'erinnern warten vorbehalt armut karte legen zeit minuten sekunden',
      body: (
        <>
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
        </>
      ),
    },
    {
      id: 'sound',
      group: 'erinnerungen',
      title: 'Signal der Erinnerung',
      keys: 'ton toene sound klang gong anhoeren',
      body: (
        <>
          <p className="small">Antippen zum Auswählen, „Anhören“ zum Probehören:</p>
          <div className="sounds">
            {REMINDER_SOUNDS.map((s) => (
              <div key={s.id} className={`sound ${prefs.reminderSound === s.id ? 'on' : ''}`}>
                <button
                  aria-pressed={prefs.reminderSound === s.id}
                  onClick={() => {
                    update({ reminderSound: s.id });
                    playReminderSound(s.id);
                  }}
                >
                  {s.name}
                </button>
                <button className="listen" onClick={() => playReminderSound(s.id)} aria-label={`${s.name} anhören`}>
                  Anhören
                </button>
              </div>
            ))}
          </div>
        </>
      ),
    },
    {
      id: 'push',
      group: 'erinnerungen',
      title: 'Benachrichtigungen (online)',
      keys: 'push mitteilung benachrichtigen online am zug hintergrund app browser',
      body: <PushSettings />,
    },
    // ---- Barrierefreiheit
    {
      id: 'colorProfile',
      group: 'barrierefreiheit',
      title: 'Farbprofil',
      keys: 'farben farbenblind farbschwaeche kontrast re kontra rot gruen',
      body: (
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
      ),
    },
    {
      id: 'suitMarks',
      group: 'barrierefreiheit',
      title: 'Farbzeichen',
      keys: 'symbole karten ecke kreuz pik herz karo form farbenblind',
      body: (
        <>
          {check(
            'suitMarks',
            <>
              Farbzeichen groß auf den Karten
              <span className="small"> (♣ ♠ ♥ ♦ und Wert in der Ecke: Farben an der Form erkennbar, nicht nur an der Farbe)</span>
            </>,
          )}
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
        </>
      ),
    },
    {
      id: 'textScale',
      group: 'barrierefreiheit',
      title: 'Schriftgröße',
      keys: 'schrift text gross groesser lesen zoom',
      body: (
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
      ),
    },
    {
      id: 'speech',
      group: 'barrierefreiheit',
      title: 'Vorlesen',
      keys: 'sprachausgabe sprache sprechen stimme ton tempo blind bildschirmleser',
      body: canSpeak ? (
        <>
          {check(
            'speech',
            <>
              Sprachausgabe
              <span className="small"> (liest Ansagen, Vorbehalte, wer den Stich bekommt und „Du bist am Zug“ vor)</span>
            </>,
          )}
          {prefs.speech && (
            <div className="subopts">
              {check('speechCards', 'Auch jede gelegte Karte der anderen vorlesen')}
              {check('speechWait', 'Computer warten, bis fertig vorgelesen ist')}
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
      ),
    },
    {
      id: 'keyboard',
      group: 'barrierefreiheit',
      title: 'Bildschirmleser und Tastatur',
      keys: 'talkback voiceover nvda tastatur tasten kuerzel blind',
      body: (
        <p className="small">
          Mit Bildschirmleser (TalkBack, VoiceOver, NVDA) werden gelegte Karten, Stiche und Ansagen auch ohne Sprachausgabe angesagt. Tastatur: <kbd>H</kbd> springt in die
          Hand, <kbd>←</kbd> <kbd>→</kbd> wählen die Karte, <kbd>Eingabe</kbd> legt sie, <kbd>T</kbd> sagt den Stich an, <kbd>W</kbd> wiederholt die letzte Meldung.
        </p>
      ),
    },
    // ---- Datenschutz
    {
      id: 'stats',
      group: 'datenschutz',
      title: 'Anonyme Nutzungsstatistik',
      keys: 'statistik daten datenschutz senden zustimmung anonym tracking',
      body: <StatsToggle />,
    },
    {
      id: 'errors',
      group: 'datenschutz',
      title: 'Fehlerberichte',
      keys: 'fehler absturz bericht datenschutz senden widerspruch',
      body: <ErrorsToggle />,
    },
  ];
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

const SIDE_SORT_DEMO: Record<'farbe' | 'wert', string[]> = {
  farbe: ['kreuz-A', 'kreuz-10', 'pik-A', 'pik-K', 'herz-A', 'herz-K'],
  wert: ['kreuz-A', 'pik-A', 'herz-A', 'kreuz-10', 'pik-K', 'herz-K'],
};

/** Kleine Vorschau: Fehlkarten nach Farbe oder nach Wert. */
function DemoSideSort({ mode }: { mode: 'farbe' | 'wert' }) {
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

/** Benachrichtigungen beim Online-Spiel (standardmäßig aus). */
function PushSettings() {
  const p = usePush(pushServerGuess());
  return (
    <>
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

/** Zahnrad, das die Einstellungen öffnet (für Seiten ohne Spieltisch, z. B. Tutorial-Lektionen). */
export function SettingsButton({ prefs }: { prefs: Prefs }) {
  const [open, setOpen] = useState(false);
  const update = usePrefsUpdate();
  return (
    <>
      <button className="icon-btn" aria-label="Einstellungen" title="Einstellungen" onClick={() => setOpen(true)}>
        ⚙
      </button>
      {open && <Settings prefs={prefs} update={update} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Anonyme Nutzungsstatistik: standardmäßig aus, nur der Spieler selbst schaltet sie ein (gespeichert auf dem Gerät). */
function StatsToggle() {
  const [on, setOn] = useState(statsEnabled);
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setStatsEnabled(e.target.checked);
            setOn(e.target.checked);
          }}
        />
        Anonyme Nutzungsstatistik senden
      </label>
      <p className="small">
        Freiwillig und standardmäßig aus. Wenn du es einschaltest, wird nur gezählt, dass die App gestartet und ein Spiel beendet wurde (mit Art des Tisches und
        Spielart), ohne Namen, Karten oder Gerätekennung. Du kannst es jederzeit wieder ausschalten.
      </p>
    </>
  );
}

/** Fehlerberichte bei Abstürzen: standardmäßig an, der Spieler kann widersprechen. */
function ErrorsToggle() {
  const [on, setOn] = useState(errorReportsEnabled);
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setErrorReportsEnabled(e.target.checked);
            setOn(e.target.checked);
          }}
        />
        Fehlerberichte senden
      </label>
      <p className="small">
        Stürzt das Spiel ab, geht eine kurze technische Fehlermeldung (Fehlertext, Stelle im Programm, Browser) an unseren Server, damit wir den Fehler beheben können. Ohne
        Namen und ohne Karten. Du kannst das hier jederzeit ausschalten.
      </p>
    </>
  );
}
