import { type ReactNode, useState } from 'react';
import { type Card } from '@doppelkopf/engine';
import { type Prefs, ARMUT_BACKS, AUTO_PLAY_MAX, AUTO_PLAY_MIN, COLOR_PROFILES, SPEECH_RATES, TEXT_SCALES, REPORT_DELAYS, THEMES, REMIND_STEPS, HAND_LAYOUTS, PARTY_STYLES, TABLE_LAYOUTS, TURN_COLORS, turnColorOf } from '../prefs';
import { REMINDER_SOUNDS, playReminderSound } from '../notify';
import { RARITIES, RARITY_LABEL } from '../erfolge';
import { playErfolgSound } from '../erfolge-sound';
import { DEFAULT_EMOJIS, EMOJIS, EMOJI_MAX, toggleEmoji } from '../emojis';
import { CARD_BACKS, backOf } from '../card-backs';
import { SIDE_SORTS } from '../sort';
import { BASE, faceSrc } from '../table-info';
import { Dialog } from './Dialog';
import { CardMark } from './CardMark';
import { speechSupported } from '../speech';
import { usePrefsUpdate } from '../prefs-context';
import { statsEnabled } from '../usage-stats';
import { errorReportsEnabled } from '../error-report';
import { DemoAnnounce, DemoArmut, DemoHand, DemoNotify, DemoParty, DemoSideSort, DemoTable, DemoTrick, ErrorsToggle, EventSoundRows, MARK_DEMO, OnlyHere, OrderEditor, PushSettings, StatsToggle, SyncSettings, TableThemeNote, VoicePicker } from './SettingsParts';
import { settingsAccount, syncOptions } from '../settings-sync';
import { GearIcon } from './icons';
import { AccountPrivacy, PrivacyLink } from './AccountPrivacy';
import { usePwa } from '../pwa';
import { search } from '../setting-search';
import { Check, Select } from './Field';

type Update = (p: Partial<Prefs>) => void;

/** Themen der Einstellungen, in dieser Reihenfolge auf der Startseite. */
export const SETTING_GROUPS = [
  { id: 'aussehen', name: 'Aussehen', text: 'Hintergrund, Tisch, Handkarten, Kartenbild, Rückseite' },
  { id: 'bedienung', name: 'Bedienung', text: 'Karte legen, Ansage-Knopf, Tipps, Sortierung' },
  { id: 'ansagen', name: 'Ansagen und Töne', text: 'Einblendung, Töne, Sperre, Vibrieren' },
  { id: 'erinnerungen', name: 'Erinnerungen', text: 'Erinnerung, Signal, Benachrichtigungen' },
  { id: 'barrierefreiheit', name: 'Barrierefreiheit', text: 'Farbprofil, Schriftgröße, Vorlesen' },
  { id: 'geraete', name: 'Deine Geräte', text: 'Gleiche Einstellungen über das Spielerkonto' },
  { id: 'datenschutz', name: 'Datenschutz', text: 'Nutzungsstatistik, Fehlerberichte, Konto löschen' },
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

/** Worin die Suche bei einer Einstellung nachsieht. */
export function searchText(item: { title: string; keys?: string; group?: SettingGroup }): string {
  const group = SETTING_GROUPS.find((g) => g.id === item.group);
  return `${item.title} ${item.keys ?? ''} ${group?.name ?? ''}`;
}

const COMMON_SEARCH = { title: 'Häufig', keys: 'ton toene sound schrift schriftgroesse text gross' };
const GAME_SEARCH = { title: 'Dieses Spiel', keys: 'tempo schnell langsam spielstaerke staerke computer gegner schwierigkeit level leicht mittel schwer profi halbgott gott' };

const INSTALL_SEARCH = { title: 'Als App installieren', keys: 'app installation startbildschirm home bildschirm offline handy' };

const onOff = (on: boolean) => (on ? 'an' : 'aus');
const secs = (s: number) => (s === 0 ? 'aus' : s < 60 ? `${s} s` : `${s / 60} min`);

/** Eine Zeile je Thema: was gerade eingestellt ist (zugeklappt sichtbar). */
export function groupSummary(g: SettingGroup, p: Prefs, tipsBlocked = false): string {
  const name = <T extends { id: string; name: string }>(list: readonly T[], id: string) => list.find((x) => x.id === id)?.name ?? id;
  switch (g) {
    case 'aussehen':
      return [name(THEMES, p.theme), `Tisch ${name(TABLE_LAYOUTS, p.tableLayout)}`, `Hand ${name(HAND_LAYOUTS, p.handLayout)}`, p.fourColor ? 'Vier Farben' : 'Klassisch', `Rückseite ${backOf(p.cardBack).name}`].join(' · ');
    case 'bedienung':
      return [p.confirmPlay ? 'Mit Bestätigung' : 'Ohne Bestätigung', ...(p.autoPlay ? [`Einzige Karte von selbst (${p.autoPlaySec.join('–')} s)`] : []), p.announceMode === 'zeile' ? 'Ansagen als Zeile' : 'Ansagen über Knopf', ...(p.announceNextOnly ? ['nur nächste Stufe'] : []), tipsBlocked ? 'Tipps am Tisch aus' : `Tipp-Knopf ${onOff(p.tips)}`, `Sortierung ${name(SIDE_SORTS, p.sideSort)}`, ...(p.revokeLock ? [] : ['Falsch bedienen möglich'])].join(' · ');
    case 'ansagen':
      return [`Einblendung ${onOff(p.notifyVisual)}`, `Ton ${onOff(p.notifySound)}`, p.blockSeconds ? `${p.blockSeconds} s Sperre` : 'keine Sperre', ...(p.vibrate ? ['Vibrieren'] : [])].join(' · ');
    case 'erinnerungen':
      return [`Karte legen ${secs(p.remindPlaySec)}`, `Vorbehalt ${secs(p.remindDeclareSec)}`, name(REMINDER_SOUNDS, p.reminderSound)].join(' · ');
    case 'barrierefreiheit':
      return [name(COLOR_PROFILES, p.colorProfile), `Schrift ${p.textScale} %`, `Vorlesen ${onOff(p.speech)}`].join(' · ');
    case 'geraete':
      return !settingsAccount() ? 'Nur auf diesem Gerät' : syncOptions().off ? 'Dieses Gerät für sich' : 'Auf allen Geräten gleich';
    case 'datenschutz':
      return `Nutzungsstatistik ${onOff(statsEnabled())} · Fehlerberichte ${onOff(errorReportsEnabled())}`;
  }
}

/**
 * Einstellungen auf einer Seite: oben „Häufig“, darunter die Themen zum Aufklappen; die Suche klappt passende Themen auf.
 * `only`: nur diese Einstellungen zeigen (Skat nutzt die, die dort wirken: Hintergrund, Kartenbild, Schrift …).
 * Dann fehlen auch die Doppelkopf-Zeilen unter „Häufig“, dort steht nur `game`.
 * `gameKeys`: weitere Suchwörter für die Zeilen in `game`.
 * `declare`: Worauf man dort außer dem Kartenlegen noch reagieren muss, für die Erinnerung (z. B. „Reizen und Ansagen“).
 * `tricks`: Gibt es dort Stiche (für die Töne)?
 * `tipsBlocked`: Der Online-Tisch gibt einem keine Tipps; die Tipp-Einstellungen sind dann ausgegraut.
 */
export function Settings({ prefs, update, onClose, game, gameKeys = '', only, declare, tricks = true, tipsBlocked = false }: { prefs: Prefs; update: Update; onClose: () => void; game?: ReactNode; gameKeys?: string; only?: readonly string[]; declare?: string; tricks?: boolean; tipsBlocked?: boolean }) {
  const [open, setOpen] = useState<SettingGroup | null>(null);
  const [query, setQuery] = useState('');
  const items = settingItems(prefs, update, tipsBlocked, only ? { declare, tricks, calls: only.includes('notify') } : undefined).filter((it) => !only || only.includes(it.id));
  const searching = query.trim() !== '';
  // „Häufig“ und die Zeilen des laufenden Spiels stehen in einer Karte und suchen mit.
  const common = [searchText(COMMON_SEARCH), ...(game ? [searchText({ ...GAME_SEARCH, keys: `${GAME_SEARCH.keys} ${gameKeys}` })] : [])];
  const pwa = usePwa();
  const canInstall = pwa.canInstall || pwa.iosHint;
  const found = search([...common, ...items.map(searchText), ...(canInstall ? [searchText(INSTALL_SEARCH)] : [])], query);
  const hits = searching ? items.filter((_, i) => found.hits[common.length + i]) : items;
  const installHit = canInstall && (!searching || found.hits[common.length + items.length]!);
  const gameHit = !searching || common.some((_, i) => found.hits[i]);
  // Unten auf der Seite; als Treffer der Suche oben, damit man ihn ohne Scrollen sieht.
  const installCard = installHit && (
    <section className="settings-card" aria-labelledby="install-head">
      <h3 className="card-head" id="install-head">
        Als App installieren
      </h3>
      <p className="small">Doppelkopf startet dann wie eine App, ohne Browserleiste, und läuft auch ohne Internet.</p>
      {pwa.canInstall ? (
        <button onClick={() => void pwa.install()}>Installieren</button>
      ) : (
        <p className="small">
          Auf dem iPhone oder iPad in Safari unten <b>Teilen</b> (Quadrat mit Pfeil nach oben) und dann <b>„Zum Home-Bildschirm“</b> wählen.
        </p>
      )}
    </section>
  );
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
      <div role="status">
        {searching && found.similar && <p className="small">Nichts Genaues zu „{query.trim()}“ gefunden. Das ist am ähnlichsten:</p>}
        {searching && hits.length === 0 && !gameHit && !installHit && <p className="small">Nichts gefunden. Versuch es mit einem anderen Wort, z. B. „Ton“, „Karten“ oder „Farbe“.</p>}
      </div>
      {gameHit && (
        <section className="settings-card" aria-labelledby="common-head">
          <h3 className="card-head" id="common-head">
            Häufig
          </h3>
          {game}
          {!only && (
            <Check checked={prefs.notifySound} onChange={(notifySound) => update({ notifySound })}>Ton bei Ansagen</Check>
          )}
          <label className="field">
            Schriftgröße
            <Select value={prefs.textScale} options={TEXT_SCALES.map((t) => [t, `${t} %`])} onChange={(textScale) => update({ textScale })} />
          </label>
        </section>
      )}
      {searching && installCard}
      {SETTING_GROUPS.map((g) => {
        const mine = hits.filter((it) => it.group === g.id);
        if (only && !items.some((it) => it.group === g.id)) return null;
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
                <span className="small">{searching ? (empty ? 'kein Treffer' : found.similar ? 'ähnlich' : `${mine.length} Treffer`) : only ? items.filter((it) => it.group === g.id).map((it) => it.title).join(' · ') : groupSummary(g.id, prefs, tipsBlocked)}</span>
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
      {!searching && installCard}
      <div className="row end sticky-foot">
        <span className="small">Änderungen gelten sofort.</span>
        <button className="primary" onClick={onClose}>
          Fertig
        </button>
      </div>
    </Dialog>
  );
}

/**
 * Alle Einstellungen als Liste; die Reihenfolge innerhalb eines Themas ist die Anzeigereihenfolge.
 * `other`: für die Spiele neben Doppelkopf, ohne die Zeilen, die nur dort gelten.
 */
export function settingItems(prefs: Prefs, update: Update, tipsBlocked = false, other?: { declare?: string; tricks?: boolean; calls?: boolean }): SettingItem[] {
  const check = (key: keyof Prefs, label: ReactNode, disabled = false) => (
    <label className={disabled ? 'check off' : 'check'}>
      <input type="checkbox" disabled={disabled} checked={prefs[key] as boolean} onChange={(e) => update({ [key]: e.target.checked })} />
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
      keys: 'stammtisch farbe tisch filz holz hell dunkel thema design',
      body: (
        <>
        <div className="themes">
          {THEMES.map((th) => (
            <button key={th.id} aria-pressed={prefs.theme === th.id} onClick={() => update({ theme: th.id })}>
              <i style={{ background: th.bg }} />
              {th.name}
            </button>
          ))}
        </div>
        <OnlyHere what="theme" value={prefs.theme} />
        {check('tableTheme', 'Am Stammtisch dessen Hintergrund zeigen, wenn er einen hat', prefs.colorProfile !== 'standard')}
        <TableThemeNote prefs={prefs} />
        </>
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
      id: 'partyStyle',
      group: 'aussehen',
      title: 'Re und Kontra am Namen',
      keys: 'partei parteien anzeige schild siegel mini ansage angesagt spieler partner farbe',
      body: (
        <>
          <div className="choices">
            {PARTY_STYLES.map((l) => (
              <button key={l.id} className="choice" aria-pressed={prefs.partyStyle === l.id} onClick={() => update({ partyStyle: l.id })}>
                <DemoParty look={l.id} showCall={prefs.partyCall} />
                <b>{l.name}</b>
                <span className="small">{l.text}</span>
              </button>
            ))}
          </div>
          {check('partyCall', 'Beim Siegel: Mini-Siegel auch bei Re und Kontra, nicht nur bei Absagen', prefs.partyStyle !== 'siegel')}
          <p className="small">Ausgefüllt heißt angesagt, nur umrandet heißt nicht angesagt. Solange die Partei offen ist, steht nur der Name da.</p>
        </>
      ),
    },
    {
      id: 'turnColor',
      group: 'aussehen',
      title: 'Farbe für „am Zug“',
      keys: 'am zug dran reihe schein rand leuchten gelb gold eigene benutzerdefiniert farbe auswaehlen partei spieler name',
      body: (
        <>
          <div className="choices three">
            {TURN_COLORS.map((c) => (
              <button key={c.id} className="choice" aria-pressed={prefs.turnColor === c.id} onClick={() => update({ turnColor: c.id })}>
                <DemoParty look={prefs.partyStyle} showCall={prefs.partyCall} turn={turnColorOf({ ...prefs, turnColor: c.id }, false)} />
                <b>{c.name}</b>
                <span className="small">{c.text}</span>
              </button>
            ))}
          </div>
          <label className="color-pick">
            <input type="color" value={prefs.turnCustom} onChange={(e) => update({ turnColor: 'eigen', turnCustom: e.target.value })} />
            Eigene Farbe aussuchen
          </label>
        </>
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
      id: 'armutBack',
      group: 'aussehen',
      title: 'Bei einer Armut zurückbekommen',
      keys: 'armut karten zurueck zurueckgegeben rueckgabe neu reiter zeile hochgeschoben anzeige',
      body: (
        <>
          <div className="choices">
            {ARMUT_BACKS.map((l) => (
              <button key={l.id} className="choice" aria-pressed={prefs.armutBack === l.id} onClick={() => update({ armutBack: l.id })}>
                <DemoArmut look={l.id} />
                <b>{l.name}</b>
                <span className="small">{l.text}</span>
              </button>
            ))}
          </div>
          <p className="small">Zu sehen, bis du deine erste Karte legst.</p>
        </>
      ),
    },
    {
      id: 'fourColor',
      group: 'aussehen',
      title: 'Kartenbild',
      keys: 'karten vier farben vierfarbenblatt klassisch farbschwaeche karo kreuz',
      body: (
        <>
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
        <OnlyHere what="fourColor" value={prefs.fourColor} />
        </>
      ),
    },
    {
      id: 'cardBack',
      group: 'aussehen',
      title: 'Kartenrückseite',
      keys: 'karten rueckseite hinten muster verdeckt design',
      body: (
        <>
          <div className="backs-pick">
            {CARD_BACKS.map((b) => (
              <button key={b.id} className="choice" aria-pressed={prefs.cardBack === b.id} onClick={() => update({ cardBack: b.id })}>
                <img src={b.src} alt="" />
                {b.name}
              </button>
            ))}
          </div>
          <OnlyHere what="cardBack" value={prefs.cardBack} />
        </>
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
      keys: `${other ? '' : 'punktestand punkte '}hoechste karte einrahmen stich markieren`,
      body: (
        <>
          {!other && check('showTotals', 'Punktestand anzeigen')}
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
              <b>{on ? 'Mit Bestätigung' : 'Ohne Bestätigung'}</b>
              <span className="small">{on ? 'Die erste Wahl hebt die Karte an, die zweite legt sie' : 'Karte wird sofort gelegt'}</span>
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'autoPlay',
      group: 'bedienung',
      title: 'Nur eine Karte spielbar',
      keys: 'autoplay automatisch automatik von selbst legen einzige karte auswahl zufall zufaellig dauer spanne range sekunden zeit',
      body: (
        <>
          {check('autoPlay', 'Karte von selbst legen, wenn nur eine passt')}
          <div className="range-pick">
            {(['von', 'bis'] as const).map((end, i) => (
              <label key={end} className="field">
                {end}
                <Select
                  value={prefs.autoPlaySec[i]!}
                  disabled={!prefs.autoPlay}
                  aria-label={`Wartezeit ${end}`}
                  options={Array.from({ length: AUTO_PLAY_MAX - AUTO_PLAY_MIN }, (_, n) => n + AUTO_PLAY_MIN + i).map((s) => [s, `${s} Sekunde${s === 1 ? '' : 'n'}`])}
                  // „bis“ bleibt über „von“: Die andere Grenze rückt mit, wenn es nötig ist.
                  onChange={(s) => update({ autoPlaySec: i === 0 ? [s, Math.max(s + 1, prefs.autoPlaySec[1])] : [Math.min(prefs.autoPlaySec[0], s - 1), s] })}
                />
              </label>
            ))}
          </div>
          <p className="small">Die Wartezeit wird jedes Mal neu aus dieser Spanne gewürfelt, damit niemand an der Dauer merkt, dass du keine Auswahl hattest. Du kannst die Karte jederzeit vorher selbst legen.</p>
        </>
      ),
    },
    {
      id: 'announceMode',
      group: 'bedienung',
      title: 'An- und Absagen',
      keys: 'ansage absage re kontra keine 90 knopf zeile aufklappen naechste stufe nur eine',
      body: (
        <>
          <div className="choices">
            {(['klappe', 'zeile'] as const).map((m) => (
              <button key={m} className="choice" aria-pressed={prefs.announceMode === m} onClick={() => update({ announceMode: m })}>
                <DemoAnnounce mode={m} nextOnly={prefs.announceNextOnly} />
                {m === 'klappe' ? 'Aufklappen über Knopf' : 'Immer als Zeile'}
              </button>
            ))}
          </div>
          {check('announceNextOnly', 'Nur die nächste Stufe zeigen (erst „Re“ oder „Kontra“, danach „keine 90“ und so weiter)')}
        </>
      ),
    },
    {
      id: 'emojis',
      group: 'bedienung',
      title: 'Emojis am Online-Tisch',
      keys: 'emoji emote emotes smiley smileys gesicht reaktion schicken senden menue auswaehlen eigene mitspieler',
      body: (
        <>
          <p className="small">Tippe an, was in deinem Menü stehen soll ({prefs.emojis.length} von höchstens {EMOJI_MAX}). Neue kommen ans Ende.</p>
          <div className="emoji-choice" role="group" aria-label="Emojis zur Auswahl">
            {EMOJIS.map((e) => {
              const on = prefs.emojis.includes(e);
              return (
                <button key={e} aria-pressed={on} disabled={on ? prefs.emojis.length === 1 : prefs.emojis.length >= EMOJI_MAX} onClick={() => update({ emojis: toggleEmoji(prefs.emojis, e) })}>
                  {e}
                </button>
              );
            })}
          </div>
          <p className="small">So steht es im Menü:</p>
          <div className="emoji-menu-demo" role="img" aria-label={`Dein Menü: ${prefs.emojis.join(' ')}`}>
            {prefs.emojis.map((e) => (
              <span key={e}>{e}</span>
            ))}
          </div>
          <button disabled={prefs.emojis.join() === DEFAULT_EMOJIS.join()} onClick={() => update({ emojis: DEFAULT_EMOJIS })}>
            Standard-Emojis
          </button>
        </>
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
          {tipsBlocked && <p className="small">An diesem Tisch sind Tipps für dich ausgeschaltet. Beim Blatt des Tages gibt es keine; sonst wurde das beim Eröffnen des Tisches festgelegt.</p>}
          {check(
            'tips',
            <>
              Tipp-Knopf beim Spielen
              <span className="small"> (zeigt, welche Karte der Computer legen würde; einmal oder dauerhaft)</span>
            </>,
            tipsBlocked,
          )}
          {check(
            'tipsProfi',
            <>
              Tipps vom Computer „Meister“
              <span className="small"> (mit Häkchen: bessere Tipps, dauern etwas länger; ohne Häkchen: Tipps von der schwächeren Stufe „Könner“, dafür schneller)</span>
            </>,
            tipsBlocked,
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
          {other ? (
            <p className="small">Trümpfe stehen immer vorn.</p>
          ) : (
            <>
              <p className="small">Trümpfe stehen immer vorn. Gilt im Normalspiel und in jedem Solo.</p>
              <p className="small"><b>Normalspiel:</b></p>
              <p className="small">Karten ziehen, um die Reihenfolge zu ändern. Gilt auch für Hochzeit und Armut; Schweine stehen immer vorn.</p>
              <OrderEditor order={prefs.normalOrder} onChange={(normalOrder) => update({ normalOrder })} />
            </>
          )}
        </>
      ),
    },
    {
      id: 'reportDelay',
      group: 'bedienung',
      title: 'Nach dem letzten Stich',
      keys: 'abrechnung ergebnis sekunden warten spielende chat schreiben nachricht endstand uebersicht',
      body: (
        <>
          <label className="field">
            Abrechnung öffnen nach
            <Select value={prefs.reportDelaySec} options={REPORT_DELAYS.map((s) => [s, `${s} Sekunde${s === 1 ? '' : 'n'}`])} onChange={(reportDelaySec) => update({ reportDelaySec })} />
          </label>
          {check('reportChat', 'Online: Chat auch in der Abrechnung und beim Endstand zeigen')}
        </>
      ),
    },
    // ---- Ansagen und Töne
    {
      id: 'notify',
      group: 'ansagen',
      title: other ? 'Meldung bei Kontra und Re' : 'Meldung bei einer Ansage',
      keys: 'ton toene sound geraeusch einblendung banner gross re kontra laut',
      body: (
        <>
          {check('notifyVisual', 'Große Einblendung')}
          {check('notifySound', 'Ton')}
          <p className="small">{other ? 'Probieren:' : 'Je höher die Ansage und je mehr schon angesagt ist, desto stärker die Meldung. Probieren:'}</p>
          <DemoNotify visual={prefs.notifyVisual} sound={prefs.notifySound} style={prefs.announceSound} short={!!other} />
          <p className="small">Alle Töne kurz aus: der Lautsprecher-Knopf oben am Tisch.</p>
        </>
      ),
    },
    {
      id: 'sounds',
      group: 'ansagen',
      title: 'Ton je Ereignis',
      keys: 'toene sound klang geraeusch karte legen stich dran am zug spielende warteraum ansage anhoeren aus',
      body: <EventSoundRows prefs={prefs} update={update} tricks={other?.tricks ?? true} calls={other?.calls ?? true} />,
    },
    {
      id: 'erfolge',
      group: 'ansagen',
      title: 'Neue Erfolge',
      keys: 'ton toene sound klang erfolg freigeschaltet achievement karte anhoeren',
      body: (
        <>
          {check('erfolgSound', 'Klang, wenn ein Erfolg freigeschaltet wird')}
          <p className="small">Je seltener die Karte, desto größer der Klang. Anhören:</p>
          <div className="row">
            {RARITIES.map((r) => (
              <button key={r} onClick={() => playErfolgSound(r)}>
                {RARITY_LABEL[r]}
              </button>
            ))}
          </div>
        </>
      ),
    },
    {
      id: 'block',
      group: 'ansagen',
      title: other ? 'Nach Kontra und Re' : 'Nach einer Ansage',
      keys: `karten sperren sperre warten sekunden versehentlich${other ? '' : ' weitere ansagen absagen'}`,
      body: (
        <>
          <label className="field">
            Karten sperren für
            <Select value={prefs.blockSeconds} options={[0, 1, 2, 3, 4, 5].map((s) => [s, s === 0 ? 'gar nicht' : `${s} Sekunde${s === 1 ? '' : 'n'}`])} onChange={(blockSeconds) => update({ blockSeconds })} />
          </label>
          {!other && check('blockAnnounce', 'So lange auch keine weiteren An- und Absagen zulassen', prefs.blockSeconds === 0)}
        </>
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
      keys: `erinnern warten ${other ? 'reizen ansagen' : 'vorbehalt armut'} karte legen zeit minuten sekunden`,
      body: (
        <>
          {(
            [
              ['remindDeclareSec', other ? other.declare : 'Vorbehalt und Armut'],
              ['remindPlaySec', other && !other.declare ? 'Wenn du dran bist' : 'Karte legen'],
            ] as const
          ).map(([key, label]) => label && (
            <label key={key} className="field">
              {label}
              <Select value={prefs[key]} options={REMIND_STEPS.map((s) => [s, s === 0 ? 'aus' : s < 60 ? `nach ${s} Sekunden` : `nach ${s / 60} Minute${s === 60 ? '' : 'n'}`])} onChange={(s) => update({ [key]: s })} />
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
          <p className="small">Kommt auch im Online-Warteraum, sobald genug Mitspieler da sind, wenn du unter „Ton je Ereignis“ nichts anderes wählst. Wähle einen Ton aus, mit „Anhören“ kannst du ihn probehören:</p>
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
              <span className="small"> {other ? '(liest vor, was am Tisch passiert, und sagt, wenn du dran bist)' : '(liest Ansagen, Vorbehalte, wer den Stich bekommt und „Du bist am Zug“ vor)'}</span>
            </>,
          )}
          {prefs.speech && (
            <div className="subopts">
              {check('speechCards', 'Auch jede gelegte Karte der anderen vorlesen')}
              {check('speechWait', 'Computer warten, bis fertig vorgelesen ist')}
              <label className="field">
                Sprechtempo
                <Select value={prefs.speechRate} options={SPEECH_RATES.map((r) => [r.rate, r.name])} onChange={(speechRate) => update({ speechRate })} />
              </label>
            </div>
          )}
          <VoicePicker prefs={prefs} update={update} />
        </>
      ) : (
        <p className="small">Dieses Gerät bietet keine eingebaute Sprachausgabe an. Ein Bildschirmleser liest trotzdem alles vor.</p>
      ),
    },
    {
      id: 'keyboard',
      group: 'barrierefreiheit',
      title: 'Bildschirmleser und Tastatur',
      keys: 'talkback voiceover nvda tastatur tasten kuerzel blind tab tabulator',
      body: (
        <>
          <p className="small">
          Mit Bildschirmleser (TalkBack, VoiceOver, NVDA) werden gelegte Karten, Stiche und Ansagen auch ohne Sprachausgabe angesagt. Tastatur: <kbd>H</kbd> springt in die
          Hand, <kbd>←</kbd> <kbd>→</kbd> wählen die Karte, <kbd>Eingabe</kbd> legt sie, <kbd>T</kbd> sagt den Stich an, <kbd>W</kbd> wiederholt die letzte Meldung.
          </p>
          {check('tabEachCard', 'Tab springt jede Handkarte einzeln an (sonst ist die Hand ein Tab-Stopp, Karten wählst du mit den Pfeiltasten)')}
        </>
      ),
    },
    // ---- Deine Geräte
    {
      id: 'sync',
      group: 'geraete',
      title: 'Einstellungen im Spielerkonto',
      keys: 'abgleich synchronisieren sync konto geraete handy computer gleich uebertragen speichern',
      body: <SyncSettings />,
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
    {
      id: 'account',
      group: 'datenschutz',
      title: 'Spielerkonto löschen',
      keys: 'konto account loeschen abmelden entfernen daten kuendigen',
      body: <AccountPrivacy />,
    },
    {
      id: 'privacy',
      group: 'datenschutz',
      title: 'Datenschutzerklärung',
      keys: 'datenschutz privacy dsgvo impressum betreiber verantwortlicher',
      body: <PrivacyLink />,
    },
  ];
}

/** Zahnrad, das die Einstellungen öffnet (für Seiten ohne Spieltisch, z. B. Tutorial-Lektionen). */
export function SettingsButton({ prefs }: { prefs: Prefs }) {
  const [open, setOpen] = useState(false);
  const update = usePrefsUpdate();
  return (
    <>
      <button className="icon-btn" aria-label="Einstellungen" title="Einstellungen" onClick={() => setOpen(true)}>
        <GearIcon />
      </button>
      {open && <Settings prefs={prefs} update={update} onClose={() => setOpen(false)} />}
    </>
  );
}
