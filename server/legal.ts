/**
 * Öffentliche Seiten ohne Beta-Passwort: Datenschutzerklärung (/datenschutz) und Kontolöschung (/konto-loeschen).
 * Google Play verlangt beide als frei erreichbare Webadresse, die App verlinkt sie in den Einstellungen.
 *
 * Name, Anschrift und E-Mail des Betreibers stehen nicht im Repo, sondern als Worker-Secrets (`Operator`).
 * Wer etwas Neues über Spieler speichert, ergänzt hier den passenden Abschnitt und `POLICY_DATE`.
 */
import { adminPage, esc } from './shared';

/** Angaben zum Betreiber (Worker-Secrets, Zeilenumbrüche erlaubt). */
export interface Operator {
  OPERATOR_NAME?: string;
  OPERATOR_ADDRESS?: string;
  OPERATOR_EMAIL?: string;
  /** Zuständige Datenschutz-Aufsichtsbehörde (hängt vom Bundesland ab). */
  OPERATOR_AUTHORITY?: string;
}

export const POLICY_DATE = '27. Dezember 2026';

const CSS = `h2{font:700 21px/1.2 'Alegreya SC',Georgia,serif;color:#8a6420;margin:28px 0 6px}a{color:#1d5537}p,ul{margin:8px 0}li{margin:4px 0}
.box{background:#f6efdf;border-radius:12px;padding:14px 16px;margin:14px 0;box-shadow:0 2px 8px rgba(60,45,20,.12)}
.wide{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:6px 8px;border-bottom:1px solid rgba(34,29,20,.2)}
label{display:block;margin:12px 0}input[type=text]{display:block;width:100%;box-sizing:border-box;margin-top:4px;font:inherit;padding:11px 12px;border-radius:10px;border:1px solid rgba(34,29,20,.4);background:#fff;color:#221d14}
button{font:inherit;font-weight:700;padding:11px 18px;border-radius:10px;border:0;background:#a5321f;color:#fff;cursor:pointer}.err{color:#a5321f;font-weight:700}`;

const lines = (s: string) => esc(s.trim()).replace(/\r?\n/g, '<br>');
const mail = (o: Operator) => (o.OPERATOR_EMAIL ? `<a href="mailto:${esc(o.OPERATOR_EMAIL)}">${esc(o.OPERATOR_EMAIL)}</a>` : '');

function operatorBlock(o: Operator): string {
  if (!o.OPERATOR_NAME || !o.OPERATOR_ADDRESS || !o.OPERATOR_EMAIL) return '<p class="err">Name, Anschrift und E-Mail-Adresse des Betreibers werden noch ergänzt.</p>';
  return `<p>${lines(o.OPERATOR_NAME)}<br>${lines(o.OPERATOR_ADDRESS)}<br>E-Mail: ${mail(o)}</p>`;
}

/** Was eine Löschung entfernt und was bleibt (auf beiden Seiten gleich). */
const DELETED = `<ul>
<li><b>Gelöscht werden sofort:</b> Kontoname und Anmeldecode, Rangpunkte mit Verlauf, Ergebnisse beim Blatt des Tages, Erfolge, Spielerprofil mit Statistik, gespeicherte Blätter und Einstellungen auf dem Server, Freundschaften, Anfragen und Einladungen, Mitgliedschaften in Gruppen und Stammtischen, Anfragen nach einem neuen Anmeldecode, Anmeldungen zu Turnieren, die noch nicht begonnen haben.</li>
<li><b>Gruppen, die dir gehören,</b> gehen an das Mitglied über, das am längsten dabei ist. Ohne weitere Mitglieder werden sie mit allen Runden gelöscht.</li>
<li><b>Ohne Namen bleiben:</b> die Punkte gemeinsamer Stammtisch-Runden und Turniere, damit Statistik und Tabelle der anderen stimmen. Dort steht dann „Gelöschtes Konto“. Ebenso bleibt der Text von Meldungen und Wünschen, die du uns geschickt hast.</li>
<li><b>Auf deinem Gerät bleiben</b> Einstellungen, Spiele und Statistik, bis du sie dort löschst.</li>
<li><b>Sicherungskopien</b> der Datenbank bei unserem Hoster Cloudflare überschreiben sich nach höchstens 30 Tagen von selbst.</li>
</ul>`;

export function privacyPage(o: Operator, origin: string): Response {
  const contact = mail(o) || 'die oben genannte E-Mail-Adresse';
  return adminPage(
    'Datenschutzerklärung',
    760,
    CSS,
    `<h1>Datenschutzerklärung</h1><p>Stand: ${POLICY_DATE}</p>

<h2>1. Verantwortlicher</h2>
<p>Verantwortlich für die Datenverarbeitung im Spiel „Doppelkopf“ (Webseite ${esc(origin)} und die Apps für Android und iOS) ist:</p>
${operatorBlock(o)}

<h2>2. Das Wichtigste in Kürze</h2>
<ul>
<li>Du kannst ohne Konto, ohne E-Mail-Adresse und ohne Passwort spielen. Spiele gegen den Computer laufen auf deinem Gerät.</li>
<li>Es gibt keine Werbung, kein Tracking und keine Analyse-Dienste von Dritten. Schriften und Bilder liefern wir selbst aus.</li>
<li>Auf dem Server liegt nur, was du dort nutzt: ein Spielerkonto mit selbst gewähltem Namen, Tische und Stammtische, deine Meldungen an uns, dazu Fehlerberichte und, wenn du sie einschaltest, Benachrichtigungen und anonyme Zähler.</li>
<li>Dein Konto löschst du jederzeit selbst, <a href="#loeschen">in der App oder im Browser</a>.</li>
</ul>

<h2>3. Hosting bei Cloudflare</h2>
<p>Webseite und Spielserver laufen bei der Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, USA. Beim Aufruf verarbeitet Cloudflare technisch notwendige Verbindungsdaten, vor allem IP-Adresse, Uhrzeit, aufgerufene Adresse und Browserkennung, um die Seite auszuliefern und vor Angriffen zu schützen. Der Server nutzt die IP-Adresse kurz, um zu viele Anfragen in einer Minute abzuweisen. Wir selbst speichern sie nicht.</p>
<p>Mit Cloudflare besteht ein Auftragsverarbeitungsvertrag (Data Processing Addendum). Die Übermittlung in die USA stützt sich auf das EU-US Data Privacy Framework und ergänzend auf die Standardvertragsklauseln der EU-Kommission. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem sicheren und zuverlässigen Betrieb).</p>

<h2>4. Speicher auf deinem Gerät</h2>
<p>Einstellungen, eigene Regeln, laufende Spiele, Spielverlauf, Statistik, Erfolge und gespeicherte Blätter legt die App im Speicher deines Browsers oder der App ab. Ohne Spielerkonto bleiben sie dort. Mit Spielerkonto gleicht die App einen Teil davon mit dem Server ab (Abschnitt 6). Hast du auf einem Android-Gerät die Google-Sicherung eingeschaltet, kann Android die App-Daten in deinem Google-Konto sichern.</p>
<p>Du löschst alles, indem du die Websitedaten im Browser oder die App-Daten in den Einstellungen des Geräts löschst. Der Speicher ist für die Funktionen nötig, die du nutzt (§ 25 Abs. 2 Nr. 2 TDDDG).</p>

<h2>5. Online spielen</h2>
<p><b>Server-Tisch („Server spielt“):</b> Der Server verarbeitet den Tischcode, die eingegebenen Namen, Karten und Züge, Chat-Nachrichten und Emojis. Damit ein Spiel ein Update übersteht, speichert er den Stand des Tisches, bei angemeldeten Spielern samt Anmeldecode, bis der Tisch schließt, spätestens etwa 30 Minuten nachdem der Letzte gegangen ist. Chat-Nachrichten liegen nur im Arbeitsspeicher.</p>
<p><b>Über den Server, ein Mitspieler ist Gastgeber:</b> Der Server reicht die Nachrichten nur weiter und speichert sie nicht. Das Spiel läuft auf dem Gerät des Gastgebers.</p>
<p><b>Direkt:</b> Die Geräte verbinden sich miteinander (WebRTC). Dabei sehen die Mitspieler technisch bedingt die IP-Adressen der anderen. Zum Aufbau nutzt die App den öffentlichen Vermittlungsserver des Projekts PeerJS (0.peerjs.com), der deine IP-Adresse und eine Verbindungskennung verarbeitet, und STUN-Server von Google (stun.l.google.com) und Cloudflare (stun.cloudflare.com), die deine öffentliche IP-Adresse zurückmelden. Wer das nicht möchte, spielt über den Server.</p>
<p><b>Mit Spielerkonto:</b> Dein Gerät schickt den anderen am Tisch ein Kürzel deiner Konto-Nummer, damit der Erfolg „Gute Gesellschaft“ zählen kann. Dein Anmeldecode ist nicht darin enthalten.</p>
<p>Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (du möchtest online spielen).</p>

<h2>6. Spielerkonto (freiwillig)</h2>
<p>Ein Spielerkonto braucht weder E-Mail-Adresse noch Passwort. Wir speichern:</p>
<ul>
<li>deinen selbst gewählten Namen, eine zufällige Konto-Nummer, den Zeitpunkt der Anlage und den Anmeldecode als Prüfwert (Hash),</li>
<li><b>Verlorener Anmeldecode:</b> Fragst du über deinen Stammtisch einen neuen an, speichern wir Konto, Stammtisch, Zeitpunkt, eine Kennzahl, einen Prüfwert für das anfragende Gerät (ohne Angaben zum Gerät), wer zugestimmt hat und das Ergebnis. Die Mitglieder sehen, dass du einen neuen Code brauchst und wer zugestimmt hat, den Code selbst nie. Geräte, auf denen das Konto noch angemeldet ist, bekommen einen Hinweis und können ablehnen. Anfragen gelten 14 Tage und werden gelöscht, sobald sie seit 30 Tagen erledigt sind und jemand eine neue stellt,</li>
<li><b>Ranglisten:</b> Rangpunkte, Zahl der gewerteten Runden und Verlauf; dein Ergebnis beim Blatt des Tages,</li>
<li><b>Gruppen und Stammtische:</b> Mitgliedschaft, Startwert, Stimme zum Saisonende und zum Entfernen von Mitgliedern, ob du entfernt wurdest, wer gerade am Tisch ist, und die Punkte jeder dort gespielten Runde mit den Namen aller Teilnehmer, auch von Gästen ohne Konto, dazu für die Bestenliste je Runde Soli, das beste einzelne Spiel und wer mit wem gewonnen hat,</li>
<li><b>Turniere:</b> Name des Turniers, Teilnehmer mit Setzliste, Regeln, wer in welcher Runde an welchem Tisch saß und die Punkte,</li>
<li><b>Freunde und Einladungen:</b> Freundschaften, offene und abgelehnte Anfragen, Stummschaltungen und Einladungen mit Tischcode, Spiel und Zeitpunkt. Einladungen gelten eine Stunde und werden gelöscht, sobald sie älter als ein Tag sind und jemand eine neue verschickt,</li>
<li><b>Erfolge:</b> Zähler und erreichte Stufen; Mitspieler nur als Kürzel, aus dem kein Name hervorgeht,</li>
<li><b>Spielerprofil:</b> je Gerät die Summen deiner Statistik je Spiel (zum Beispiel Spiele, Siege, Punkte), Punkte und Zeitpunkt der letzten 20 Ergebnisse je Spiel, gewählte Ansicht, Männchen, Wappen und Top-Erfolge und wer das Profil sehen darf; außerdem, an welchem Online-Tisch du gerade sitzt. Das verfällt nach zehn Minuten und wird gelöscht, sobald du den Tisch verlässt oder sich danach jemand anderes an einen Tisch setzt,</li>
<li><b>gespeicherte Blätter</b> mit Karten, Zügen und Namen am Tisch,</li>
<li><b>Einstellungen,</b> damit sie auf deinen Geräten gleich sind.</li>
</ul>
<p>Deinen Kontonamen sehen alle, die Rangliste oder Blatt des Tages aufrufen; ein Spitzname ist also eine gute Wahl. Was in einer Gruppe oder am Stammtisch passiert, sehen deren Mitglieder; ein Turnier sehen alle, die seinen Code kennen. Dein Spielerprofil mit Erfolgen, Rangwert und den Summen je Spiel siehst zunächst nur du. Beim Anlegen des Kontos und unter „Mein Profil“ → „Bearbeiten“ kannst du es für bestätigte Freunde und Mitglieder deiner Gruppen freigeben, auf Wunsch auch für alle, mit denen du gerade an einem Online-Tisch sitzt. Die letzten Ergebnisse, Blätter und Einstellungen sieht nur dein Konto. Wer deinen Anmeldecode kennt, kann unter deinem Namen spielen; gib ihn nicht weiter.</p>
<p>Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, für die Punkte und Namen von Gästen am Stammtisch Art. 6 Abs. 1 lit. f DSGVO (Interesse der Gruppe an einer vollständigen Statistik). Die Daten bleiben, bis du dein Konto löschst oder die Gruppe keine Mitglieder mehr hat. Ein Turnier bleibt, bis die Turnierleitung es löscht oder alle Teilnehmer ihr Konto gelöscht haben.</p>

<h2 id="loeschen">7. Spielerkonto löschen</h2>
<p>In der App: Zahnrad → Einstellungen → Datenschutz → „Spielerkonto löschen“. Im Browser, auch ohne App: <a href="/konto-loeschen">Spielerkonto löschen</a>.</p>
${DELETED}

<h2>8. Fehlerberichte</h2>
<p>Stürzt die App ab, schickt sie einen Bericht an unseren Server: Art und Text der Fehlermeldung, Stelle im Programm, geöffnete Ansicht, Browserkennung (Browser, Betriebssystem, Gerätetyp) und online den Tischcode. Karten, Namen und IP-Adressen gehören nicht dazu. Wir nutzen die Berichte nur, um Fehler zu beheben, und bewahren höchstens die letzten 500 auf.</p>
<p>Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer funktionierenden App). Du kannst jederzeit widersprechen: Einstellungen → Datenschutz → „Fehlerberichte senden“ ausschalten.</p>

<h2>9. Fehler melden und Wünsche</h2>
<p>Schickst du uns selbst eine Meldung oder einen Wunsch, speichern wir deinen Text, den Zeitpunkt, deinen Namen, falls du ihn angibst oder angemeldet bist, das geöffnete Spiel (online mit Tischcode), Browserkennung, Fenstergröße und eine zufällige Gerätekennung, die nur die Zahl der Meldungen je Tag begrenzt. Auf Wunsch geht das aktuelle Spiel mit allen Karten und Zügen mit. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (Interesse, das Spiel zu verbessern). Aufbewahrt werden höchstens die letzten 5.000 Meldungen; auf Anfrage löschen wir deine früher.</p>

<h2>10. Nutzungsstatistik (standardmäßig aus)</h2>
<p>Schaltest du die Statistik ein, meldet die App „gestartet“ mit der Art des Geräts und ob es der erste Start am Tag, in der Woche oder im Monat ist, sowie „Spiel beendet“ mit Art des Tisches und Spielart. Der Server erhöht damit nur Zahlen je Tag, ohne Gerätekennung, Namen oder IP-Adresse. Auf deinem Gerät merkt sich die App, wann sie sich zuletzt gemeldet hat. Unabhängig davon zählt der Server, wie viele Runden an Server-Tischen zu Ende gehen, ohne jeden Bezug zu Personen.</p>
<p>Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG), die du mit demselben Schalter widerrufst. Die Zähler werden nach 400 Tagen gelöscht.</p>

<h2>11. Benachrichtigungen (standardmäßig aus)</h2>
<ul>
<li><b>Apps:</b> Die Meldungen erzeugt die App selbst auf deinem Gerät.</li>
<li><b>Browser:</b> Dein Browser erzeugt ein Abo bei seinem Push-Dienst (Google bei Chrome, Mozilla bei Firefox, Apple bei Safari). Wir speichern die Adresse des Abos, zwei technische Schlüssel, die Zeitpunkte der Anmeldung und der letzten Meldung und, für Einladungen von Freunden, zu welchem Konto das Gerät gehört. Meldungen enthalten höchstens Tischcode, Spiel und den Namen dessen, der einlädt, oder den Hinweis, dass jemand einen neuen Anmeldecode für dein Konto möchte, und gehen verschlüsselt an den Push-Dienst.</li>
</ul>
<p>Das Abo wird gelöscht, sobald du Benachrichtigungen ausschaltest oder der Push-Dienst es als ungültig meldet. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du durch Ausschalten widerrufst.</p>

<h2>12. Beta-Zugang</h2>
<p>Solange das Spiel im Test ist, schützt es ein Passwort. Im Browser setzt der Server nach der Eingabe das Cookie <code>dk_beta</code> (ein Jahr gültig), die App merkt sich einen Prüfwert des Passworts. Das ist für den Zugang nötig (§ 25 Abs. 2 Nr. 2 TDDDG).</p>

<h2>13. Speicherdauer im Überblick</h2>
<div class="wide"><table><tr><th>Daten</th><th>Wo</th><th>Wie lange</th></tr>
<tr><td>Einstellungen, Spiele, Statistik</td><td>dein Gerät</td><td>bis du sie löschst</td></tr>
<tr><td>Spielstand am Server-Tisch</td><td>Server</td><td>bis der Tisch schließt</td></tr>
<tr><td>An welchem Online-Tisch du sitzt</td><td>Server</td><td>gültig 10 Minuten, siehe Abschnitt 6</td></tr>
<tr><td>Spielerkonto und alles daran</td><td>Server</td><td>bis du es löschst</td></tr>
<tr><td>Runden am Stammtisch</td><td>Server</td><td>bis die Gruppe keine Mitglieder mehr hat</td></tr>
<tr><td>Turniere</td><td>Server</td><td>bis die Turnierleitung sie löscht oder kein Teilnehmer mehr ein Konto hat</td></tr>
<tr><td>Fehlerberichte</td><td>Server</td><td>die letzten 500</td></tr>
<tr><td>Meldungen und Wünsche</td><td>Server</td><td>die letzten 5.000</td></tr>
<tr><td>Zähler der Statistik</td><td>Server</td><td>400 Tage</td></tr>
<tr><td>Push-Abo</td><td>Server</td><td>bis zum Ausschalten</td></tr>
<tr><td>Sicherungskopien der Datenbank</td><td>Cloudflare</td><td>höchstens 30 Tage</td></tr>
<tr><td>Verbindungsdaten</td><td>Cloudflare</td><td>nach Cloudflares Fristen</td></tr></table></div>

<h2>14. Empfänger</h2>
<p>Wir verkaufen keine Daten und geben sie nicht zu Werbezwecken weiter. Empfänger sind nur die genannten Dienste: Cloudflare als Hoster, bei Benachrichtigungen im Browser dessen Push-Dienst, beim direkten Spiel PeerJS und die STUN-Server, dazu deine Mitspieler wie oben beschrieben.</p>

<h2>15. Deine Rechte</h2>
<p>Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Eine Einwilligung kannst du jederzeit für die Zukunft widerrufen (Art. 7 Abs. 3). Schreib dazu an ${contact}. Weil wir keine E-Mail-Adressen speichern, brauchen wir bei Anfragen zum Konto deinen Kontonamen und einen Nachweis, dass es deins ist.</p>
<p>Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, etwa an deinem Wohnort${o.OPERATOR_AUTHORITY ? ` oder bei der für uns zuständigen:</p><p>${lines(o.OPERATOR_AUTHORITY)}` : '.'}</p>

<h2>16. Kinder</h2>
<p>Das Spiel richtet sich nicht gezielt an Kinder. Ein Spielerkonto sollten Kinder unter 16 Jahren nur mit Zustimmung ihrer Eltern anlegen.</p>

<h2>17. Sicherheit</h2>
<p>Alle Verbindungen zu unserem Server sind verschlüsselt. In der Kontendatenbank steht der Anmeldecode nur als Hash. Fehlerberichte, Meldungen und Statistik sind nur über einen geschützten Zugang einsehbar.</p>

<h2>18. Änderungen</h2>
<p>Ändert sich das Spiel, passen wir diese Erklärung an. Es gilt die Fassung unter ${esc(origin)}/datenschutz.</p>`,
  );
}

const withStatus = (r: Response, status: number) => new Response(r.body, { status, headers: r.headers });

function deletePage(o: Operator, error?: { status: number; text: string }): Response {
  const page = adminPage(
    'Spielerkonto löschen',
    640,
    CSS,
    `<h1>Spielerkonto löschen</h1>
<p>Hier löschst du dein Spielerkonto im Spiel „Doppelkopf“, auch ohne die App. Das lässt sich nicht rückgängig machen.</p>
<form class="box" method="post" action="/konto-loeschen">
${error ? `<p class="err" role="alert">${esc(error.text)}</p>` : ''}
<label>Anmeldecode deines Kontos<input type="text" name="code" required minlength="8" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH-JKLM-NPQR"></label>
<label><input type="checkbox" name="sicher" value="ja" required> Ja, mein Konto mit allen Daten endgültig löschen</label>
<button>Konto löschen</button></form>
<p>Den Anmeldecode zeigt die App unter „Mein Profil“ → „Konto“ → „Anmeldecode zeigen“. Bist du dort noch angemeldet, geht es auch ohne Code: Zahnrad → Einstellungen → Datenschutz.</p>
${o.OPERATOR_EMAIL ? `<p>Code verloren und nirgends mehr angemeldet? Schreib mit deinem Kontonamen an ${mail(o)}.</p>` : ''}
<p>Bist du in einem Stammtisch, können dir dessen Mitglieder einen neuen Code freigeben: in der App dort, wo du dich anmeldest, unter „Anmeldecode verloren?“.</p>
<h2>Was passiert mit den Daten?</h2>${DELETED}
<p><a href="/datenschutz">Zur Datenschutzerklärung</a></p>`,
  );
  return error ? withStatus(page, error.status) : page;
}

/** GET und POST /konto-loeschen. `remove` löscht das Konto zum Anmeldecode (Antwort von /liga/konto-loeschen). */
export async function deleteAccountPage(req: Request, o: Operator, remove: (secret: string) => Promise<Response>): Promise<Response> {
  if (req.method !== 'POST') return deletePage(o);
  const form = await req.formData().catch(() => null);
  if (form?.get('sicher') !== 'ja') return deletePage(o, { status: 400, text: 'Bitte bestätige das Löschen mit dem Häkchen.' });
  const r = await remove(String(form.get('code') ?? ''));
  const j = (await r.json().catch(() => null)) as { name?: string; error?: string } | null;
  if (!r.ok || !j?.name) return deletePage(o, { status: r.ok ? 500 : r.status, text: j?.error ?? 'Das hat nicht geklappt. Bitte versuch es noch einmal.' });
  return adminPage('Spielerkonto gelöscht', 640, CSS, `<h1>Konto gelöscht</h1><p role="status">Das Spielerkonto „${esc(j.name)}“ und seine Daten sind gelöscht.</p><p>Ist die App noch damit angemeldet, melde es dort ab: „Mein Profil“ → „Konto“.</p>`);
}
