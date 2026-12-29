# Doppelkopf

Doppelkopf für Browser, Android und iOS: gegen Computergegner in sieben Stärken, online mit anderen
(direkt oder über den eigenen Server), mit Tutorial, Übungen, Statistik und Rangliste.

Aufbau:

- `packages/engine` – Spiellogik Doppelkopf mit Tests und Computergegnern
- `packages/skat-engine` – Spiellogik Skat und Bauernskat
- `packages/schafkopf-engine` – Spiellogik Schafkopf mit Tests und Computergegnern
- `packages/stiche-engine` – Spiellogik „Stiche ansagen“ mit Computergegnern
- `packages/core` – spielunabhängige Bausteine (Zufall, Rangliste, Fehler)
- `packages/web` – Oberfläche (Vite + React), zugleich die Capacitor-Apps für Android und iOS
- `server/` – Cloudflare Worker: Online-Tische, Server-Tische, Spielerkonten und Ligen, Push, Statistik
- `scripts/` – Messwerkzeuge für die Computergegner (Duplikat-Arenen, Eichungen), Aufruf mit `npx vite-node`

Nebenprojekt in derselben App: **Skat** (zu dritt bis zu fünft) und **Bauernskat** (zu zweit) gegen den Computer oder online,
erreichbar über Zahnrad → „Spiel wechseln“. Spiellogik in `packages/skat-engine` (eigenes README),
Oberfläche in `packages/web/src/games/skat`, gemeinsame Bausteine in `packages/core`. Nach dem Ende der Liste oder
Partie geht es mit „Doch weiterspielen“ weiter; Skat online stimmt ab wie Doppelkopf (`src/more-rounds.ts`).

**Bauernskat online** (`bauern-online.ts`, `BauernOnline.tsx`): genau zwei Menschen, über alle drei Wege (direkt, eigener
Server, Server-Tisch). Verdeckte Karten der Stapel verlassen den Gastgeber nicht, auch die eigenen nicht (`bauernView`).
Nach der Ansage wartet die erste Karte 4 Sekunden (`KONTRA_MS`), damit der Gegner Kontra sagen kann. Ein Computer
zieht nur, wenn jemand die Verbindung verliert und der andere ihn vertreten lässt. Zählt nicht für die Rangliste.

**Schafkopf** (zu viert, gegen Computer oder online): Spiellogik in `packages/schafkopf-engine` (eigenes README), Oberfläche in
`packages/web/src/games/schafkopf`. Blatt, Tempo und Tipp-Knopf teilt es sich mit Skat (`skat-prefs.ts`), der Online-Tisch
nutzt denselben Kern (`TableHost`). Zählt nicht für die Rangliste.

**Einstellungen der Spiele neben Doppelkopf** (`games/GameSettingsDialog.tsx`): derselbe Dialog am eigenen Tisch und online im
Zahnrad. `GAME_SETTINGS` legt je Spiel fest, was darin steht. Aufgenommen wird nur, was dort auch wirkt. Erinnerung, Vibrieren,
Meldung und kurze Kartensperre bei Kontra und Re sowie das Vorlesen stecken in `games/table-feel.ts` und gelten für alle Tische.
Blatt, Kartengröße, Tempo und Reizhilfen liegen in `skat-prefs.ts`, alles andere teilen sie sich mit Doppelkopf (`prefs.ts`).

**Aussehen je Spiel** (`src/look.ts`): Hintergrund, Kartenbild, Rückseite (`card-backs.ts`), Blatt und Kartengröße gelten für alle Spiele, bis man
darunter „Nur für …“ ankreuzt; dann steht der eigene Wert des Spiels in `doppelkopf.look.v1`. `usePrefs` und `useSkatPrefs` liefern immer, was im
gezeigten Spiel gilt (`useShowGame`), und schreiben Änderungen an die richtige Stelle. Das Blatt steht auf „Passend zum Spiel“ (`usualDeck`:
Schafkopf deutsch, sonst französisch).

**Aufhören, ohne neu zu starten** (`components/StartPage.tsx`): Am Ende einer Partie führt „Fertig“ in jedem Spiel zur Startansicht, online
verlässt es dabei den Tisch. Dort läuft nichts, und es stehen dieselben Punkte da wie im Zahnrad-Menü (`MenuItems`). Gegen Computer steht nach
jedem einzelnen Spiel „Später weiterspielen“; die Startansicht bietet dann „Weiterspielen“ an. Sie bleibt auch nach dem Neuladen offen
(`doppelkopf.start.v1`). Im Turnier führt der Weg weiter zurück zum Turnier.

**Etwas anderes spielen** (`components/AfterRound.tsx`): Abrechnung und Rundenende verdecken beim Doppelkopf die Kopfzeile. Deshalb führen auch
dort Knöpfe zu Spielwechsel, Blatt des Tages, Online, gespeicherten Blättern, Übungsmodus, Übungen und Einstellungen (`elsewhere` in `App.tsx`).
In der Abrechnung öffnet sie ein Knopf direkt neben „Nächste Runde“, am Rundenende stehen sie offen da.

**Töne je Ereignis** (`SOUND_EVENTS` in `src/notify.ts`): Du bist dran, Karte gelegt, Stich für dich oder andere, Spielende, Warteraum und Ansagen,
jeweils mit eigenem Ton oder „aus“. Jeder Tisch meldet seinen Stand an `useTableSounds`. Alles außer Ansagen und Warteraum ist zunächst aus.

**Emojis am Online-Tisch** (`src/emojis.ts`, Einstellung `emojis`): Jeder wählt 1 bis 16 aus der Liste `EMOJIS` für sein Menü. Der Tisch
verschickt nur Emojis aus dieser Liste; neue kommen erst an, wenn auch der Server die neue Version hat.

**Re und Kontra am Namen** (`PartyMark.tsx`, Einstellung `partyStyle`): farbiges Namensschild (Standard) oder rundes Siegel. Ausgefüllt heißt angesagt,
umrandet nicht angesagt; solange die Partei offen ist, steht nur der Name da. Wer am Zug ist, leuchtet in der Farbe der Partei, in Sonnengelb oder einer eigenen Farbe (`turnColor`). Absagen hängen als Mini-Siegel am Siegel, mit `partyCall` (Standard aus) auch „Re“ und „Kontra“ selbst. Von mehreren Absagen steht nur die höchste am Namen, alle stehen in der Liste „Ansagen“.

**Vorbehalte am Tisch** (`ReservationSummary.tsx`, `ReservationBadge` in `Seats.tsx`): Hat der Letzte gemeldet, ertönt ein Harfenakkord (mit dem Ton für
Ansagen abschaltbar), und die Meldungen stehen bis zur ersten Karte, mindestens 5 Sekunden (`REVEAL_MS`), in der Tischmitte; Computer warten so lange.
Danach behält jeder das ganze Spiel über sein Schild. Aufgedeckt wird nur der gespielte Vorbehalt, ein überstimmter bleibt „Vorbehalt“.
Nach dem Findungsstich einer Hochzeit wird erst gefragt, wenn alle gemeldet haben und sie wirklich gespielt wird (Phase `hochzeit-stich`, Aktion
`hochzeit-finding`); die Oberfläche meldet dafür `{ type: 'hochzeit', ask: true }`. Computer und ältere Spiele nennen ihn gleich mit der Meldung.

**Einstellungen im Spielerkonto** (`src/settings-sync.ts`, Server: `server/settings.ts`, Anfrage `/liga/einstellungen`): Jedes Gerät schickt nur, was
sich dort geändert hat, je Einstellung gilt die letzte Änderung. Meldet sich ein Gerät neu an, gilt der Stand des Kontos. Je Gerät bleiben Stimme,
Benachrichtigungen und Datenschutz, dazu Schrift- und Kartengröße, Tisch und Handkarten, wenn man sie nicht mit abgleicht. Neue Felder in `Prefs`
und `SkatPrefs` gehen von selbst mit; was am Gerät hängt, gehört in `NEVER` oder `SIZES`.

**Eigene Hausregel-Sets** (`src/rule-sets.ts`, `components/RuleSetBar.tsx`): In jedem Spiel lassen sich die Regeln unter einem Namen speichern
(höchstens 20 je Spiel) und bei „Neues Spiel“ und im Warteraum mit einem Tipp übernehmen, danach auch überschreiben, umbenennen und löschen. Am
Stammtisch schlägt ein Tipp das Set zur Abstimmung vor (`withRuleSet`), sein Name steht dann beim Tisch (`rulesName` in `TableSetup`). Ein Set
enthält nur Regeln, keine Runden, Plätze oder Computer. Mit Spielerkonto gehen die Sets einzeln mit den Einstellungen mit
(`regeln.<Spiel>.<Kennung>`). Ein neues Spiel bindet `RuleSetBar` mit seiner Prüffunktion für die Regeln ein.

**Zeitlimit, Tipps und Revanche in den Spielen neben Doppelkopf**: Online stellt der Gastgeber im Warteraum ein Zeitlimit je Zug
ein (`games/table-extras.ts`, `moveTime`, Standard aus). Danach zieht der Computer einmal (`TableHost.onTimeout`), sagt für einen
Menschen aber nie Kontra; allein gegen Computer läuft keine Uhr. „💡 Tipp“ gibt es auch in Bauernskat, Mau-Mau, Schwimmen, Rommé und Dog
(`games/TipBar.tsx`), nur mit Tischwissen. Die Hausregel Revanche (aus; `rematch` in den Regeln jedes Spiels) gibt nach dem Spiel
dieselben Karten noch einmal, jedem das Blatt seines rechten Nachbarn; online müssen alle Menschen zustimmen
(`TableHost.wishRematch`). Sie zählt als nächstes Spiel, bei „Stiche ansagen“ als zusätzliches. In Mau-Mau, Rommé und Schwimmen wird der
Stapel neu gemischt, und im Schwimmen geht sie nur, solange dabei niemand ausgeschieden ist. Skat mit Computern zählt nach einer
Revanche nicht mehr für die Rangliste (`ratedSession`).

**Mau-Mau** (`packages/web/src/games/maumau`): zu zweit bis zu sechst (ab fünf mit zwei Blättern), gegen Computer oder online
über alle drei Wege. 7: zwei ziehen, 8: aussetzen, Bube: Farbe wünschen; weitere Regeln einstellbar (`MauRules`). `engine.ts`
und `bot.ts` sind reine Spiellogik (Leicht zufällig, Mittel Faustregeln, Schwer 100 Probespiele je Karte, Profi 1000, und er merkt sich abgelegte Karten auch nach
dem Mischen; Messung mit `scripts/maumau-arena.ts`: Profi gewinnt gegen Schwer zu zweit 51,6 ± 0,7 % statt 50 %, gegen zwei Schwere
36,4 ± 0,7 % statt 33,3 %), `mau-table.ts` ist die
Partie mit Minuspunkten, `mau-online.ts` der Online-Tisch (`mauView`: fremde Karten und Stapel verlassen den Gastgeber
nicht). Zählt nicht für die Rangliste.

**Stiche ansagen** (frei bekannt als „Oh Hell“): 3 bis 6 Spieler, 52 Karten (2 bis 6 als eigene Bilder aus den Siebenern
gebaut). Jeder sagt seine Stiche an, Punkte gibt es fürs genaue Treffen. Spiellogik in `packages/stiche-engine`
(`game.ts` ein Spiel, `match.ts` die Partie, `bot.ts` Computer), Oberfläche in `packages/web/src/games/stiche`. Online über
alle drei Wege mit Computern auf freien Plätzen, fremde Hände sind Platzhalter (`stViewFor`). Einstellbar: Wertung,
„Ansagen dürfen nicht aufgehen“, Trumpf, Kartenzahl je Spiel. Zählt nicht für die Rangliste.
Computer: `leicht` nach Faustregel, `mittel` mit 6 und `schwer` mit 120 Probespielen je Zug, `profi` mit bis zu 1000 und einem
Suchbaum über alle Verteilungen, alle nur mit Tischwissen.
Messung mit `scripts/stiche-arena.ts`, Punkte je Spiel mehr als die Stufe darunter (3/4/6 Spieler, 80–90 Blätter):
Mittel +1,3/+0,6/+1,7, Schwer +1,3/+0,8/+0,6 (Messfehler 0,2–0,4). Profi +0,3/+0,3/+0,1 (100 Blätter, Messfehler 0,1–0,3), also nur
ein kleiner Vorsprung.

**Schwimmen (31)** (zu zweit bis zu neunt, gegen Computer oder online): alles in `packages/web/src/games/schwimmen`.
`engine.ts` hat die Regeln als reine Funktionen (nach [pagat.com](https://www.pagat.com/commerce/schwimmen.html); bei Gleichstand verlieren alle
mit dem niedrigsten Wert ein Leben, die Farbe zählt nicht), `bot.ts` die vier Computerstärken (Großmeister schließt aus Tauschen und Klopfen auf fremde Karten; er verliert je 100 Runden zu zweit
5,1 ± 1,1 und zu dritt 1,0 ± 0,5 Leben weniger als Schwer), `online.ts` den Tisch beim
Gastgeber oder am Server. Messen: `npx vite-node scripts/schwimmen-arena.ts schwer mittel 3 400`. Zählt nicht für die Rangliste.

**Rommé** (zu zweit bis zu sechst, gegen Computer oder online): alles in `packages/web/src/games/romme`. Zwei Blätter mit 52 Karten und
2, 4 oder 6 Jokern, 13 Karten für jeden. `melds.ts` kennt Sätze und Folgen (`readMeld` prüft, `arrange` verteilt eine Auswahl restlos,
`bestPlan` sucht das Beste in einer Hand), `engine.ts` die Regeln als reine Funktionen (nach den
[Richtlinien des Skatverbands](https://www.pagat.com/docs/2012-01-07_Richtlinien_Romme.pdf); anders als dort zählen nur die Karten auf
der Hand, und einen eingetauschten Joker darf man behalten). Einstellbar: Punkte fürs erste Auslegen, Joker, Ablage erst nach dem
Auslegen, doppelte Minuspunkte bei allem in einem Zug. `romme-table.ts` ist die Partie mit Minuspunkten, `romme-online.ts` der
Online-Tisch (`rommeView`: fremde Karten und Stapel verlassen den Gastgeber nicht). Zählt nicht für die Rangliste.
Computer (`bot.ts`, unter 1 ms je Zug): Mittel gewinnt gegen Leicht zu zweit 78,1 ± 1,3 % und zu dritt 56,1 ± 1,6 % der Spiele, Schwer zählt
die noch möglichen Karten und wartet auf „alles in einem Zug“: gegen Mittel zu zweit 53,9 ± 0,9 %, gegen drei Mittlere 26,0 ± 0,7 % und
2,7 ± 0,5 Minuspunkte je Spiel weniger. Messen: `PLAYERS=3 npx vite-node scripts/romme-arena.ts schwer mittel 400 0`.

**Dog** (zu zweit bis zu sechst, gegen Computer oder online): Brettspiel wie Mensch ärgere Dich nicht mit Karten statt Würfel, alles in
`packages/web/src/games/dog`. Zwei Blätter mit 52 Karten und sechs Joker (Karten aus `romme/melds.ts`). `engine.ts` hat die Regeln als
reine Funktionen, nach der [Anleitung von Schmidt](https://www.schmidtspiele.de/files/Produkte/4/49201%20-%20DOG%C2%AE/49201_DOG_DE-FR-IT-GB.pdf):
zu viert spielen die Gegenübersitzenden zusammen, zu zweit, dritt und fünft jeder für sich mit fünf Figuren. Eigene Festlegungen, weil die
Anleitung nichts dazu sagt: zu sechst drei Paare, 16 Felder von Start zu Start (zu zweit 32 auf dem Brett für vier), zu viert und sechst
abschaltbar jeder für sich. Bei der 7 zieht jede Figur höchstens einmal. `board.ts` rechnet das Brett als Stern mit einem Arm je Spieler
aus; die Bahn knickt alle vier Felder, damit man in Viererschritten zählen kann. `DogBoardView.tsx` zeichnet es als SVG schräg von oben mit
stehenden Figuren, nach Tiefe sortiert. In den Einstellungen wählt man das Brett (Holz,
Mondnacht, Wiese, Strand: Farben in `dog.css` bei `data-board`, Schmuck in `board-look.tsx`) und Figuren oder Murmeln. Es gibt zwei eigens gezeichnete Kartensets ohne Kartenfarben, denn die zählen bei
Dog nicht: Aktionskarten (`action-cards.ts`, Standard) und Hunde (`hound-cards.ts`), dazu das französische Blatt.
Auf den Karten und in allen Texten steht, was sie zählen (`RANK_NAME`): Ass 1/11, Dame 12, König 13, Bube Tauschkarte. Gemeinsames steht in
`card-draw.ts`, die Ziffern als Umrisse in `card-glyphs.ts`. Die Zeichnungen sind eigene und keine Nachbildung des Originals von Schmidt.
Hausregeln (`Rules` in `engine.ts`, `DogHouseRules.tsx`, mit eigenen Regelsets): mit oder ohne Partner, 4, 3 oder 2 Figuren und ebenso viele
Zielfelder (`goalsOf`), mit Partner auf Wunsch eine Figur schon auf dem Start, Karte weitergeben oder nicht. Alles geht auch online und am
Stammtisch. Bei älteren gespeicherten Partien fehlt `rules`, dann gilt der Standard.
Computer (`bot.ts`, nur mit Tischwissen): Mittel gewinnt gegen Leicht alle 60 Partien zu viert, Schwer gegen Mittel zu viert in Paaren
75,0 ± 4,8 % (gleich stark: 50 %) und zu sechst 40,0 ± 7,7 % (33 %). Messen: `npx vite-node scripts/dog-arena.ts schwer mittel 4 80 paare`.
Online (`online.ts`, `DogOnline.tsx`) ist bei Dog als einzigem Spiel Teilnehmer nicht gleich Platz: `place` sagt je Teilnehmer, wo er sitzt,
damit im Warteraum wählbar ist, wer mit wem spielt (`mate`, auch ein Computer; steht mit `teams` in den Regeln des Stammtischs). Für fremde
Karten, den Stapel und noch verdeckt weitergegebene Karten schickt der Tisch nur `HIDDEN`; Computer und Tipp mischen deshalb alles, was nicht
auf der eigenen Hand oder in der Ablage liegt (`unseen`). Weitergegeben wird gleichzeitig. Am Stammtisch zählt jede Partie einzeln wie bei
Schwimmen, Partner gewinnen beide. Für Statistik und Erfolge zählt `counts.ts` im Spielstand je Platz mit (nur echte Züge, keine Probespiele),
`dogParty` in `DogStats.tsx` macht daraus am Ende einen Eintrag. Besondere Siege stehen nur bei ganzen Partien darin, verkürzte tragen `kurz`. Wer auf einen Computerplatz wartet, steigt schon beim nächsten Geben mitten in der Partie ein (`dealOf`).

**Rechnen im Hintergrund:** Die stärkste Stufe von Bauernskat, Mau-Mau, Schwimmen und „Stiche ansagen“ rechnet im Web Worker
(`games/computer-move.ts`: `isSlowTable`, `runComputerMove`; Aufruf über `computerMove` in `bot-client.ts`), damit der Tisch nicht
stockt. Ohne Worker (Server, Tests) wird direkt gerechnet. Die Rechenmenge ist in Probespielen und Stellungen begrenzt, nicht in
Zeit: Dieselben Karten ergeben auf jedem Gerät denselben Zug.

**Einführung in die neuen Spiele:** Schafkopf, Mau-Mau, Schwimmen, Rommé und Stiche ansagen haben je ein Übungsspiel (`practice.ts` im Ordner
des Spiels mit festem Blatt und den Erklärungen, `…Practice.tsx` am normalen Tisch, gemeinsame Bausteine in `games/PracticeParts.tsx`),
erreichbar über die Regeln und das Zahnrad-Menü. Außer bei Schafkopf spielen die Mitspieler dort nach einer eigenen einfachen Regel in
`practice.ts`, damit Änderungen an den Computergegnern den Ablauf nicht verschieben. Ändert sich eine Regel oder das Mischen, zeigt
`test/practice.test.tsx`, ob das Blatt noch zum Unterricht passt. Die Regeltexte von Mau-Mau, Schwimmen, Rommé
und Stiche ansagen richten sich nach den eingestellten Regeln; sie kommen beim ersten Öffnen und stehen aufklappbar bei „Neue Partie“
und im Warteraum. Dog hat statt eines ganzen Spiels ein Tutorial aus zehn kurzen Lektionen (`dog/practice.ts`: feste Stellung, Aufgabe,
Prüfung des Zuges; `DogPractice.tsx`), geprüft in `test/dog-practice.test.ts`. Wer dort eine Regel ergänzt, ergänzt auch `MauRulesText`, `SchwimmenRulesText`, `RommeRulesText` oder `StRulesText`.

## Spiellogik (`@doppelkopf/engine`)

Reines TypeScript ohne Laufzeitabhängigkeiten, läuft im Browser, in Node und in
React Native / Capacitor. Regeln: **DDV-Turnierspielregeln mit Neunen** (48 Karten).

- `cards.ts` – Karten, Augen, Bilddateinamen (`Kreuz Dame 1.png`)
- `rules.ts` – Trumpfreihenfolgen aller Spielarten, Stichgewinner, Bedienpflicht
- `game.ts` – Spielablauf als reine Funktionen: `createGame`, `applyAction`, `legalPlays`, `legalAnnouncements`
- `scoring.ts` – Abrechnung nach TSR 7 (Plus-Minus-Wertung, Sonderpunkte, Solo dreifach)
- `report.ts` – Spielbericht (JSON) mit allen Aktionen, exakt nachspielbar mit `replayReport`
- `session.ts` – Spielrunde: Geberwechsel, Pflichtsolo, Lustsolo, Vorführung, Punktestand,
  vorzeitiges Ende (Aufhören-Wunsch, Abstimmung „sofort“ oder „nach vollem Umlauf“), nach dem Rundenende
  „Doch weiterspielen“ (`extendSession`; gewertet werden dann nur die neuen Spiele, `unbookedPart`)
  In der Abrechnung des letzten Spiels wählt man „Zur Siegerehrung“ oder noch einen Umlauf („4 weitere Runden“); online
  müssen alle zustimmen. Die Partie wird auch dann erst beendet und gewertet, danach geht es gleich weiter (`canAddCircle`, `advanceOnline`)
- `settings.ts` – Tisch-Einstellungen mit Standardwerten und Prüfung
- `rating.ts` – Rangliste: Start 120 Rangpunkte, neu berechnet einmal je beendeter Spielrunde (in Tills Worten:
  je Spiel, gleich ob 12, 16 oder 24 Runden) aus den Endständen. Die Formel steckt allein in `ratingChange`
  (Platzhalter: paarweise Elo gegen jeden am Tisch, Stellschrauben in `RATING_TUNING`). Gespeichert wird auf dem Gerät
  (`doppelkopf.rating.v2`, „Du“ und die Computer je Stärke) und je Gruppe
  und Jahr in der Liga auf dem Server (`server/league.ts`). Anzeige mit Verlaufsdiagramm
  in der Statistik unter „Rangliste“.

### Spielstärke einschätzen

Statistik → „Einschätzung“ (`src/strength.ts`, `components/StrengthView.tsx`): Ab 10 gewerteten Doppelkopf-Spielen (`GAMES_NEEDED`) schätzt man
sich erst selbst ein, von „Schlechter als Random“ bis „Halbgott“, danach steht daneben, auf welcher Computerstufe man spielt, mit
einem Bereich, in dem man zu 90 % liegt. Er rechnet nach jedem Spiel neu und wird dabei kleiner. Grundlage sind die letzten 200 Spiele
(`accuracyLog`): Anteil der Karten so gut wie der Meister minus 0,1 je verlorenem Spielpunkt (`skill`). Gemessen wird höchstens bis
„Meister“: Der Halbgott kennt alle Karten und legt deshalb nur rund 67 % so gut wie der Meister. Noch einmal selbst schätzen geht nach 20
neuen Spielen. Alles bleibt auf dem Gerät.

So oft trifft die Einschätzung genau die richtige Stufe (Random / Einsteiger / Geübt / Könner / Meister; Ziehungen aus 300 bzw. beim Punktestand
rund 650 Spielen je Stufe gegen drei „Geübt“, bei den ersten drei Spalten geeicht an der einen Hälfte der Blätter und geprüft an der anderen,
Dezember 2026; Unterschiede von ein bis zwei Punkten im Schnitt sind Zufall):

| Spiele | Anteil guter Karten | verlorene Spielpunkte | Mischung (eingebaut) | Punktestand |
| --- | --- | --- | --- | --- |
| 10 | 94 / 84 / 52 / 62 / 100 % | 77 / 64 / 41 / 49 / 100 % | 92 / 80 / 56 / 60 / 100 % | 67 / 27 / 18 / 9 / 54 % |
| 30 | 99 / 97 / 68 / 74 / 100 % | 90 / 85 / 59 / 63 / 100 % | 99 / 97 / 66 / 69 / 100 % | 76 / 48 / 31 / 17 / 61 % |
| 100 | 100 / 100 / 79 / 74 / 100 % | 99 / 97 / 61 / 78 / 100 % | 100 / 100 / 72 / 83 / 100 % | 90 / 78 / 50 / 28 / 68 % |

Die Mischung sortiert die Stufen also so gut wie der Anteil allein. Sie steht hier, weil sie mehr über die Punkte sagt: Je Spiel hängt der Anteil mit
0,21 am Ergebnis gegenüber dem Meister auf demselben Blatt, die Mischung mit 0,28, die verlorenen Punkte allein mit 0,34 (Korrelation, 1200
Spiele). Mehr als eine Stufe daneben liegt sie nach 10 Spielen in höchstens 1,3 % der Fälle, nach 30 praktisch nie. Ändert sich der Meister, sind
die Werte in `REFERENCES` und der für Random in `strength.ts` neu zu messen.

### Einstellbare Regeln (`RuleSet`, Standard in Klammern)

- mit oder ohne Neunen (mit; ohne: 40 Karten, 10 Stiche, Ansagefristen 2 Karten früher)
- zweite Dulle sticht die erste (an), außer im letzten Stich (an)
- maximales Schwein (Wildsau) und Karte je Stufe; Stufen bauen aufeinander auf (an: keine Wildsau ohne Schwein, Super- und Hyperschwein) (Schwein Asse, Superschwein Zehnen, Hyperschwein Könige, Wildsau Neunen)
- Soli einzeln an/aus (Standard: Solo, Farbsolo, reines Farbsolo, Damen, Buben, Fleischloser).
  Schweine gelten im Normalspiel, bei Hochzeit und Armut und im normalen Solo, nicht im Farbsolo Karo.
  Eine höhere Stufe gilt erst, wenn ihre erste Karte im selben Stich auf das erste (nicht das zweite) Schwein der
  Stufe darunter gelegt wird.
  Keine zusammengesetzten Schweine: Auf allen Stufen zählt ein Paar nur, wenn sein Halter beide Karten schon beim
  Geben hatte, nicht wenn sie erst durch die Armut (hin oder zurück) zu ihm kommen.
- Hochzeit, Armut mit 3, Armut mit 4 (alle an); bei Armut mit 4 gibt der Partner 4 Trümpfe zurück. Beim Vorbehalt steht unter „Armut“ die Zahl der Trümpfe, in der Übersicht der Vorbehalte für alle „mit 3 Trümpfen“ (mit Auffüllen: „mit höchstens 3 Trümpfen“)
- Schmeißen: 7 Volle (an), 5 Neunen (an), nichts über Herz Bube (aus). Beim Vorbehalt steht unter „Schmeißen“ der Grund, z. B. „5 Neunen und 7 Volle“
- Pflichtsolo (an), Modus: Strafpunkte (Standard: −1 je mitgespieltem Umlauf, die anderen erhalten anteilig Pluspunkte), angehängt, Vorführung. Ein Pflichtsolo zählt als Spiel der Runde, danach gibt derselbe noch einmal
- Ansagen: 1 Punkt je Re/Kontra (an, DDV: 2), Ansagen verdoppeln den Spielwert (aus)
- Ansagefristen bei Hochzeit (aus; `hochzeitShiftsFromFirst`): Jeder Findungsstich verschiebt die Fristen um eine Karte, auch
  der erste (1, 2 oder 3 Karten). Aus gilt TSR 6.4.2: 0, 1 oder 2 Karten.
- Sonderpunkte je „aus“, „ohne Soli“ oder „alle“: Doppelkopf (alle), Karlchen, Karlchen gefangen,
  Fuchs gefangen, Fuchs am Schwanz (jeweils ohne Soli)
- Bonn spezial (aus; `bonnSpezial`): Macht die zweite gespielte Pik Dame ihren Stich, spielt ihr Spieler ab da allein als Re
  gegen die anderen drei, auch in einem fremden Solo (`GameState.bonn`). Macht sie keinen Stich, bleiben die Parteien. Schon
  gemachte Ansagen wandern mit ihrem Spieler in die neue Partei (`AnnouncementRecord.saidAs` merkt sich die alte), für jede
  Partei zählt die höchste. Abgerechnet wird wie ein Solo (dreifach, Sonderpunkte „ohne Soli“ entfallen). Eine noch offene
  Hochzeit ist damit aufgelöst; ein gekipptes Pflichtsolo gilt als gespielt.
- Revanche (aus; `rematch`): Nach dem Spiel können alle, die mitgespielt haben, dieselben Karten noch einmal verlangen, jeder mit
  dem Blatt seines rechten Nachbarn (`rematchHands`). Die Revanche zählt als nächstes Spiel der Runde. Saßen Computer am Tisch,
  zählt die Runde nicht für die Rangliste (`ratedSession`).
- Falsch bedienen erlaubt (aus; `revoke`): Die Bedienpflicht wird nicht erzwungen, `GameState.revokes` merkt sich geheim,
  wer wo falsch bedient hat. Wer es bemerkt, ruft „Falsch bedient!“ (Aktion `accuse` mit Spieler und Farbe; die Farbe der
  falsch gelegten Karte oder die des Stichs zählt), bis zum Ende der Abrechnung. Stimmt es, endet das Spiel und der Schuldige
  zahlt 3×W, die anderen bekommen je W (`revokePenalty`: verloren = Spielwert wie verloren + 1, fest = 1, fest-weiter = 1 und
  das Spiel geht weiter, ddv = 4 + Absagen der Gegner). Ein falscher Ruf kostet −3 (je +1 für die anderen), danach ruft man in
  diesem Spiel nicht mehr. Computer bedienen nie falsch und rufen, sobald es beweisbar ist (`botAccusation`): Leicht nie,
  Mittel in der Hälfte der Fälle, Schwer immer. Persönlich: Einstellung „Falsch bedienen sperren“ (Standard ja).
- `DDV_RULES` liefert die reinen Turnierregeln

### Mehr als vier am Tisch (5–7)

Vier spielen, die übrigen setzen reihum aus: zu fünft der Geber, zu sechst der Geber und der Spieler rechts von ihm, zu siebt
der Geber und die zwei rechts von ihm (`sittingOut`, `dealerOf`). Freie Plätze füllen Computer auf (`createSession`, Option
`seats`). Am Bildschirm ist eine Runde einmal Geben; `rounds` zählt im Code und in Gespeichertem Umläufe (jeder gibt einmal). Die Auswahl (`RoundsField`) geht deshalb in Schritten der Tischgröße, zu viert 4, 8, 12 bis 64. Im Turnier ist eine Runde alles an einem Tisch, dort heißt einmal Geben „Spiel“ (`useDealWord`). Auswahl „Spieler am Tisch“ in „Neues Spiel“ und im
Online-Warteraum; online zählen mindestens die Menschen im Raum. Wer aussetzt, hat `Table.human` = -1 (`isWatching`), sieht nur,
was am Tisch offen liegt, und kann gegen Computer bis zum Ergebnis vorspulen. Online wartet „Nächstes Spiel“ nur auf die, die
mitgespielt haben (`readyNeeded`).

**Statistik** für Schafkopf, Mau-Mau, „Stiche ansagen“, Schwimmen, Rommé und Dog (Zahnrad → „Mein Profil“ → „Statistik“, gegen Computer und online): `games/party-stats.ts`
speichert je Partie einen Eintrag mit Zählern je Teilnehmer auf dem Gerät (`<spiel>.archive.v1`, höchstens 500 Partien) und erneuert ihn nach jedem
eingetragenen Spiel. Erkannt wird die Partie an `id` im Tisch. Was gezählt und angezeigt wird, steht je Spiel in `*Stats.tsx`, der Dialog in
`games/PartyStats.tsx`. Zuschauer sammeln nichts.

### Link zum Tisch

„Link teilen“ im Warteraum verschickt `…/?tisch=CODE` (`src/table-link.ts`), bei „direkt“ mit `&weg=direkt`. Wer ihn öffnet, gibt
höchstens seinen Namen ein (`JoinByLink` in `Online.tsx`); ist der Gastgeber gerade kurz weg, wartet die Seite bis zu zwei
Minuten. Läuft das Spiel schon, wartet man auf einen Computerplatz oder fragt den Tisch (nächster Abschnitt); geht beides nicht, bietet der Hinweis „Zuschauen“ an (`mayWatch` in `bye`). Der Tisch bleibt in der Adresse, bis man ihn verlässt, so führt Neuladen zurück an den Platz. Das Beta-Passwort steht
nie im Link; nach der Anmeldung geht es dort weiter (`safeNext` im Worker). In der Android-/iOS-App öffnet ein Link den Browser,
man kann ihn aber statt des Codes einfügen. Am Server-Tisch hält der Warteraum bei einem Abbruch den Platz frei: 30 Sekunden, für
den Eröffnenden 10 Minuten (`SEAT_HOLD_MS`, `OPENER_HOLD_MS` in `room.ts`); geht er, schließt der Tisch.

### Am laufenden Tisch einsteigen

Wer mit Code oder Link kommt, während gespielt wird, ist für den ersten freien Computerplatz vorgemerkt (`HostRoom.joiners`, Nachricht
`waiting`) und steigt beim nächsten Geben ein (`HostRoom.dealt`, das ruft jedes Spiel nach jeder Änderung auf). Im Raum sitzen die
Menschen immer vor den Computern, deshalb ist es stets der erste Computer. „Sofort mitspielen“ fragt die anderen; stimmen alle
verbundenen Menschen zu, übernimmt der Neue mitten im Spiel. Hat bis dahin kein Mensch mehr getan als anzusagen, geht das Spiel vor
die erste Meldung des Computers zurück (`rewindTo` in `net/take-over.ts`; Doppelkopf, Skat, Schafkopf, Stiche ansagen): Der Neue sagt
selbst an, und wer nach dem Computer schon dran war, noch einmal. Sonst bleibt alles stehen, auch eine Ansage des Computers. Wer in
diesem Spiel schon zugeschaut hat, kennt Karten und kommt erst beim nächsten Geben. Der Neue übernimmt den Punktestand; für die
Rangliste zählen die Spiele des Computers als vertreten (`takeOverPlayer`, bei Skat `standInGames`), und ein fehlendes Pflichtsolo
kostet ihn nichts.

Beim Doppelkopf geht es auch, wenn kein Computer mehr am Tisch sitzt, bis höchstens sieben: Dann stimmt der Tisch ab, ob der Neue
zusätzlich mitspielt (`extra` in `HostRoom`, `seat` ist `EXTRA_SEAT`). Sagen alle verbundenen Menschen ja, bekommt er beim nächsten
Geben einen Platz ganz hinten (`addSeat`, `addPlayer`), und ab fünf setzt reihum jemand aus. Ein Nein gilt bis zum nächsten Geben. Er
beginnt bei 0 Punkten und schuldet kein Pflichtsolo. Jede restliche Runde wird um seine Gabe länger; was er verpasst hat, steht in
`joined.missed`, damit Rundenzahl und vorzeitiges Ende stimmen. In der Rangliste zählt nur sein Anteil (`ownShares`). In einer
Revanche stehen die Karten fest, dann kommt er ein Spiel später dazu.

Bei Bauernskat gibt es keine Computerplätze. Frei wird dort der Platz von jemandem ohne Verbindung, sobald ein Computer ihn vertritt
(`SeatInfo.vacant`, `HostRoom.openSeats`). Kommt er vor dem nächsten Geben zurück, behält er ihn (`trimJoiners`), danach kann er nur noch
zuschauen. Das Ansagen beginnt nie neu, weil nach der Ansage alle offenen Karten liegen.

### Stammtisch (fester Tisch einer Gruppe)

Jede Liga-Gruppe ist zugleich ein Stammtisch: Der Gruppen-Code ist der Tischcode, Link und Code gelten dauerhaft. Einstellungen →
„Stammtische“ zeigt die eigenen Tische mit Namen und wie viele gerade da sind (`components/Stammtische.tsx`), dazu die Statistik,
die man je Tisch ein- und ausblenden kann (gemerkt auf dem Gerät). Umbenennen darf dort jedes Mitglied (`gruppe-name`); ein offener
Tisch übernimmt den neuen Namen, sobald jemand kommt oder geht oder eine Runde beginnt oder endet (Antwort auf `here`). Der Tisch öffnet sich beim ersten Betreten von selbst
(`openStammtisch` im Worker) und kehrt nach jeder Runde in den Warteraum zurück (`again`). Starten darf jeder.

Jedes Mitglied kann dem Tisch ein Aussehen geben: Wappen, Farbe und Tischhintergrund (`net/table-look.ts`, `TableLookDialog.tsx`, Nachricht
`tablelook` oder `stammtisch-aussehen`). Alle am Tisch sehen es, auch Gäste; die Seite erfährt es über `at-table.ts`. Den Hintergrund zeigt
`shownTheme` (`prefs.ts`) nur ohne Farbprofil und ohne hohen Kontrast am Gerät, und jeder kann ihn für sich abwählen (`tableTheme`).

Unter „Mitglieder“ in der Übersicht (`components/Mitglieder.tsx`, `server/mitglieder.ts`) entfernen Mitglieder jemanden per Abstimmung:
mehr als die Hälfte der übrigen, mindestens zwei (`removalVotes`), nicht unbedingt gleichzeitig; eine Stimme gilt 14 Tage. Wer entfernt
wurde, kommt mit dem Code erst wieder in die Gruppe, wenn ihn ein Mitglied zulässt; als Gast mitspielen geht, solange der Stammtisch
nicht geschlossen ist. Ein Stammtisch gehört dem, der ihn angelegt hat, bis er ihn übergibt: an ein Mitglied oder an alle gemeinsam
(`groups.owner` leer). Geht der Besitzer, ohne ihn zu übergeben, gehört er allen. Der Besitzer legt die Startwerte der Rangliste fest;
gehört er allen, darf das jedes Mitglied.

Spiel und Hausregeln ändern nur Mitglieder per Abstimmung (`net/stammtisch.ts`, Nachrichten `propose` und `proposevote`): Alle
anwesenden Mitglieder müssen zustimmen, mindestens zwei; hat die Gruppe nur ein Mitglied, reicht dessen Stimme. Gäste mit Link
spielen mit, stimmen aber nicht ab. Zum Einstellen dienen die normalen Warteräume der Spiele (`components/LobbyMode.tsx`).
`server/stammtisch.ts` speichert Hausregeln und jede zu Ende gespielte Runde aller Spiele, auch mit Gästen und Computern. Die
Gruppenwertung der Liga läuft unverändert daneben.

„Tagesrückblick“ (Übersicht und Warteraum, nur für Mitglieder; `src/stammtisch-day.ts`, `components/StammtischDay.tsx`, Anfrage
`stammtisch-runden`) fasst alle Runden eines Tages zusammen, auch verschiedene Spiele in wechselnder Besetzung. Ein Tag geht bis
5 Uhr deutscher Zeit, und Runden, die höchstens drei Stunden auf die vorige folgen, gehören noch dazu. Verglichen wird mit
Tagespunkten: je Runde einer für jeden Menschen, den man hinter sich lässt.

„Bestenliste“ (Übersicht und Warteraum, nur für Mitglieder; `src/stammtisch-rekorde.ts`, `components/StammtischRekorde.tsx`, Anfrage
`stammtisch-rekorde`) zeigt die ewigen Rekorde je dort gespieltem Spiel und über alle Spiele, je drei Plätze, bei vier Mitgliedern vier: höchster Sieg (Vorsprung auf den Zweiten), längste
Siegesserie, Siege, Siegquote (ab 10 Partien), Soli, wertvollstes einzelnes Spiel, bestes Duo (Siegquote ab 10 gemeinsamen Spielen, Dog 3)
und Partien. Der Server rechnet sie bei jeder Anfrage aus allen Partien; solche mit nur einem Menschen zählen nicht. Soli, einzelne Spiele
und Duos fasst der Tisch am Ende der Partie zusammen (`net/round-details.ts`, Tabellen `stammtisch_soli` und `stammtisch_duos`); für
Partien von vorher gibt es sie nicht.

**Konto** (`components/Konto.tsx`): In jedem Spiel unter „Mein Profil“ → „Konto“: Anmeldecode zeigen, abmelden, löschen, oder ohne Konto
anlegen und anmelden. `AccountPanel` steht auch in der Online-Rangliste.

**Konto vorschlagen** (`src/konto-frage.ts`, `components/KontoFrage.tsx`): Gäste ohne Spielerkonto werden im Warteraum eines Stammtischs
gefragt, sonst beim Verlassen eines Tisches, an dem eine Online-Partie zu Ende gespielt wurde (`useNoteFinished`, `usePartyStats`), nie
während eines Spiels. Beide Stellen teilen sich die Antwort: in 30 Tagen wieder oder nie. Am Stammtisch wird man nach dem Anlegen gleich
Mitglied; `LiveLink.renew` tauscht dafür die Verbindung gegen eine mit Konto, der Platz bleibt. Runden, die man vorher als Gast
gespielt hat, bleiben in der Statistik des Stammtischs unter „(Gast)“.

Mit dem Schalter „Änderungen ohne Abstimmung“ im Warteraum (`TableSwitch` `free`, Nachricht `switch`, Tabelle `stammtisch_schalter`)
ändert jedes Mitglied Spiel und Hausregeln sofort. Einschalten geht nur per Abstimmung (`turnOn` im Vorschlag), Ausschalten kann
jedes Mitglied allein. Weitere Schalter, über die abgestimmt wird, kommen in `TABLE_SWITCHES` dazu.

Mit dem Schalter „Stammtisch geschlossen“ im Warteraum (jedes Mitglied, ohne Abstimmung, Nachricht `close`) kommt niemand Neues
dazu, weder an den Tisch oder zum Zuschauen (`admits`) noch in die Gruppe (`joinGroup`). Mitglieder kommen weiter herein, und wer
schon am Tisch sitzt, bleibt. Der Zustand ist bei der Gruppe gespeichert und gilt, bis ihn jemand ändert.

### Turnier

Zahnrad → „Mit anderen spielen“ → „Turniere“: Doppelkopf, Skat oder Schafkopf über 1 bis 10 Runden, 2 bis 64 Spieler mit Konto, beliebig viele Tische. Man tritt mit
Code oder Link bei (`…/?turnier=CODE`). Wer das Turnier angelegt hat, leitet es: Setzliste (von Hand, ausgelost, nach Rangliste),
Regeln, Start. `src/turnier.ts` hat Auslosung und Tabelle als reine Funktionen: Runde 1 in Schlangenlinie nach Setzliste, danach je nach
`TurnierMode` möglichst neue Gegner, nach Zwischenstand oder neue Gegner mit Finalrunde. Freie Plätze füllen Computer,
gleichmäßig auf die Tische verteilt. Es zählen die Spielpunkte, dann gewonnene Tische, dann die beste Runde.

`server/turnier.ts` speichert das Turnier als ein Dokument und lost die nächste Runde aus, sobald alle Tische fertig sind. Jeder Tisch ist
ein Server-Tisch, der sich von selbst öffnet (`openFixed` im Worker). `net/turnier-table.ts` lässt nur die Gesetzten Platz nehmen, erkannt am
Konto; es geht los, wenn alle da sind, nach 3 Minuten (`TURNIER_WAIT_MS`) auf Wunsch auch ohne die Fehlenden. Wer später kommt,
übernimmt einen Computerplatz. Wer gar nicht kommt, bekommt so viel wie der Schlechteste am Tisch, höchstens 0. Einen Tisch,
der nicht weiterkommt, kann die Leitung ohne Ergebnis beenden. Das Siegerbild zeichnet `turnier-image.ts`.

### Zuschauer am Online-Tisch

Mit dem Tischcode kann man statt „Beitreten“ auch „Zuschauen“ wählen, auch wenn das Spiel schon läuft (höchstens 10). Zuschauer
sind keine Teilnehmer: `HostRoom.watchers`, beim Client `player`/`me` = -1 und `Table.look` (`isSpectator`). Sie sehen alle Karten
oder genau die Sicht einer Person (`viewForWatcher`, bei Skat `skatViewForWatcher`, dort mit Skat und gedrückten Karten; in den anderen Spielen `…WatchView`, verdeckte Stapel bleiben zu; der
Gastgeber bzw. Server schickt nur diese Karten). Gegen Verrat: Alle am Tisch sehen, wer zuschaut und wessen Karten er sieht,
Zuschauer können weder chatten noch Emojis schicken, wer einen Platz hat, bleibt Mitspieler, und wer den Tisch eröffnet hat,
kann das Zuschauen jederzeit ausschalten. Bei Bauernskat gibt es keine Auswahl: Verdeckte Karten kennt dort auch ihr Besitzer nicht,
Zuschauer bekommen deshalb genau die Sicht der beiden Spieler (`bauernView`).

### Tisch-Einstellungen (`TableSettings`)

Spieleranzahl 1–7 (4; bei 1–3 Computergegner), Runden 4–32 (16; eine Runde = jeder gibt einmal), Anzeige: Rundenpunkte (aus),
höchste Karte im Stich einrahmen (an, siehe `currentWinningPlayIndex`), bisherige Spielpunkte (an).

Abgedeckt: Normalspiel, Hochzeit, stille Hochzeit, Armut (mit 3 bzw. 4 Trümpfen),
Schmeißen, 18 Soli (normales Solo, Farbsolo, reines Farbsolo, Damen, Buben, Buben-Damen, Köhler,
Fleischloser, Asse, Zehnen, Könige, Neunen), Schweine bis Wildsau, Vorbehaltsrangfolge
(Pflichtsolo > Lustsolo > Schmeißen > Armut > Hochzeit), Re/Kontra und Absagen mit Fristen,
Fuchs, Doppelkopf, Karlchen, „gegen die Kreuz Damen", Spielrunde mit 1–7 Spielern.

`simpleBotAction` (simple-bot.ts) ist die schnelle Spielregel, auf der die Stufen aufbauen: meldet gesund,
spielt Fehl-Asse vor, schmiert dem Partner, sticht billig und sagt bei sehr starker Hand Re/Kontra an.
Er sieht nur, was ein Spieler am Tisch sieht; `knownParty` sagt, welche Parteien schon bekannt sind.

`botAction(state, seat, level)` (smart-bot.ts, pimc.ts) bietet sieben Stärken, alle außer `gott` (in der App „Halbgott“) nur mit Tischwissen
(eigene Hand, gespielte Karten, Ansagen, offen bekannte Parteien):
`random` (zufällige erlaubte Karte), `random+` (beliebige Karte, darf falsch bedienen; nur wenn
`GameConfig.revokeAllowed` es dem Sitz erlaubt), `leicht` (`beginnerAction`: nimmt den Stich billig, wenn es geht), `mittel`, `schwer`, `profi` und `gott` (kennt alle Karten; siehe unten).
Mittel und schwer verteilen die unbekannten Karten mehrfach zufällig passend zum Tischwissen
(wer nicht bedient hat, hat die Farbe nicht; offene Re/Kontra und Kreuz Damen) und spielen jede eigene
Karte schnell zu Ende (30 bzw. 80 Stichproben). Bewertet werden Augen, das Erreichen der Gewinngrenze und
Sonderpunkte (Fuchs, Karlchen, Doppelkopf; `BOT_TUNING.special` Augen je Punkt). In den Probespielen holt der
Ausspieler zuerst sichere Stiche ab (Fehl vor Trumpf), der Solist zieht mit dem höchsten Trumpf und hebt Trümpfe
zum Stechen auf, niemand schmiert in unsichere Stiche, Fuchs und Karlchen werden geschont.
Schwer meldet ein Solo nach erwarteten Spielpunkten (`gameEstimate`: übrige Karten verteilen und mit offenen
Karten durchspielen, Punkte mit unter 90/60/30 und gegen die Alten, im Solo dreifach). Alle erlaubten Soli
werden grob mit 8 Verteilungen geprüft, die besten zwei und das gesunde Spiel mit 30. Lustsolo nur mit mindestens
1 Punkt Vorsprung vor gesund, offenes Pflichtsolo bis 1,5 Punkte schlechter, in den letzten 8 Spielen bis 4 (Profi: siehe unten).
Gegen ein Solo warten die Gegner mit Kontra bis zum letzten erlaubten Moment (früher nur als Zeichen, dass sie den
ersten Stich holen) und sagen an, wenn ihre Probespiele zu mindestens 75 % einen Sieg ergeben (`soloDefenseChance`).
Dabei zählen nur Verteilungen, in denen der Solist ein Blatt hat, das das Solo hergibt (`soloValue` ab 8, schrittweise
gelockert, wenn kaum eine Verteilung passt). Wer einen Trumpf des Solisten nur unterbedient, hat nichts Höheres.
Bei einem Pflichtsolo im letzten Viertel der Runde und bei einer Vorführung wird kein starkes Blatt unterstellt.
Die Probeverteilungen (`dealEvenly` in `pimc.ts`) machen jede erlaubte Verteilung gleich wahrscheinlich: Bedient
jemand Trumpf oder eine Farbe nicht, bekommt er davon nichts, und die übrigen Karten verteilen sich gleichmäßig auf die
anderen. Bei einer Armut (`armutKnowledge`) hat der Arme höchstens den zurückgegebenen Trumpf, der Mitnehmer ein starkes
Blatt, und beide kennen die Karten, die sie selbst weitergegeben haben. Gegen ein freiwilliges Solo gelten auch beim
Ausspielen bevorzugt Verteilungen, in denen der Solist ein Blatt dafür hat.
Geeicht mit `scripts/kontra-calib.ts` an echten Spielausgängen: Bei einer Schätzung ab 75 % gewinnen die Gegner in
rund 80 % der Fälle (ohne die Bedingung lag die Schätzung fast immer über 95 %, gewonnen wurden zwei Drittel).
`scripts/hand-ev.ts` spielt eine feste Hand viele Male gesund und als Solo (alle schwer, andere dürfen selbst
melden) und liefert Punkte je Spiel für Mittelwert und Median. Dazu Hochzeit, Armut und sichere
Absagen. Re/Kontra nach tills Faustregel: mindestens 7 Trümpfe, Dulle oder Pik Dame (bzw. zweite Kreuz Dame
oder Schwein) und Asse in zwei Fehlfarben.
Messung mit `npx vite-node scripts/bot-arena.ts A B Spiele` (Duplikat: jedes Blatt zweimal mit getauschten Plätzen;
`TUNE_A`/`TUNE_B` für getrennte Stellschrauben), Punkte je Spieler und Spiel: leicht +0,59 gegen random,
random+ +0,21 gegen random, mittel +0,23 gegen leicht, schwer +0,5 gegen mittel (mittel nutzt dieselben
verbesserten Probespiele). Die neue Ausspielweise bringt +0,07 gegenüber der alten. Soli von schwer: etwa 8 %
der Spiele, davon rund 74 % gewonnen. tills Beispielhände (Dezember 2026, Punkte Solo minus gesund): A reines Pik-Solo +3,2,
B Kreuz-Solo +5,4, C Kreuz-Solo +0,3 (gleichauf; Pik −4,6, Karo −2,3), D Bubensolo +4,8.

**Profi** (`botAction(…, 'profi')`, Stellschrauben in `PROFI_TUNING`) ist die sechste Stufe, die stärkste ohne Schummeln. Sie nutzt alles von
„Schwer“ und ändert, was in Duplikatspielen gegen „Schwer“ gemessen besser war (`scripts/profi-run.sh`, alle Messungen
in `scripts/profi-results.txt`, Werte dort relativ zu „Schwer“ als Ausgangspunkt):

- Nur noch die Faustregeln zu Fuchs und Ausspielen filtern vorab (`rulesOff`): Die Regeln „als Letzter“ und „Bedienen“
  nahmen den Probespielen oft die beste Karte weg (je allein abgeschaltet +0,09 bzw. +0,10, alle Regeln aus +0,13 bis
  +0,16). Fuchs- und Ausspielregeln zu behalten kostet nichts Messbares und hält das Spiel nachvollziehbar.
- 160 statt 80 Stichproben (80/120/160/200: +0,13/+0,20/+0,22/+0,25 gegenüber Schwer), knappe Entscheidungen zwischen
  den zwei besten Karten werden mit 120 weiteren nachgerechnet.
- Rückschluss aus dem Spielverlauf (`inference`, nach „Policy Based Inference“, Rebstock u. a. 2019): Jede fremde Karte,
  die die schnelle Spielregel in einer Verteilung nicht gelegt hätte, macht die Verteilung unwahrscheinlicher (Faktor
  0,65). Gilt auch für die Gewinnchancen bei Ansagen. Bei 120 Stichproben: 0,4 → +0,18, 0,5 → +0,20, 0,65 → +0,23,
  0,8 → +0,22, aus → +0,20. Mit nur 80 Stichproben schadet ein starker Rückschluss eher.
- Re/Kontra nach Gewinnchance aus Probespielen (ab 70 %), entschieden im letzten erlaubten Moment (Kleine Dokoschule).
  Am fertigen Profi mit der alten Faustregel statt dessen: +0,12 statt rund +0,19, die Ansage bringt also etwa +0,07.
- Mit höchstens fünf Handkarten rechnen die Probespiele genau zu Ende statt mit der schnellen Spielregel (`deepTricks`,
  dafür 40 Verteilungen, begrenzt durch `deepWork`). Vorher ließ Profi den Fuchs des Partners liegen, obwohl er ihn sicher holen konnte (till,
  Armut, Stich 8). Ein Profi damit unter drei ohne, gespielt ab dem 8. Stich: +0,066 ± 0,021 Punkte je
  Spiel (520 Blätter), auf neuen Blättern +0,043 ± 0,021 (600 Blätter). Rechenzeit je Zug mit höchstens fünf Karten
  im Schnitt 35 statt 27 ms, in 95 % der Fälle unter 0,14 s, einzelne Züge bis gut 2 s (danach noch enger begrenzt).
- Statt der eigenen Herz 10 in die zweite hinein spielt Profi die Kreuz Dame vor, wenn seine Partei schon offen ist
  (`queenForDulle`; till, Armut, Stich 4). In 353 Lagen, in denen Profi sonst die Herz 10 gewählt hätte: +0,21 ± 0,09 Punkte
  gegen Computer, +0,27 ± 0,07 gegen Gegner, die sofort mit der zweiten Herz 10 stechen.
- Armut-Rückgabe (`armutReturnVoids`): in möglichst vielen Farben frei werden, Asse bleiben lieber. Wer selbst zum ersten
  Stich ausspielt, behält ein Fehl-Ass auch dann, wenn er dafür eine Farbe mehr auf der Hand hat, und spielt es auf (till):
  +0,42 ± 0,16 Punkte und +4,3 ± 1,1 Augen je Spiel (404 Fälle). Ohne eigenes Aufspiel kostet dasselbe etwa 0,5 Punkte.
  Statt des Asses einen Trumpf mehr abzugeben, lohnt sich nicht (−0,36 ± 0,15).
- Armut (`armutPartner`, alle Stufen mit Faustregeln): Kontra übertrumpft eine hohe Dame oder die Herz 10 des Partners
  nicht, wenn nur noch der Arme kommt (till). In Lagen, in denen Profi sonst übernahm: +0,33 ± 0,13 Punkte und
  +5,2 ± 1,0 Augen (264 Fälle aus 4.683 Armut-Spielen). In den letzten fünf Stichen brachte es nichts, dort gilt sie nicht.
  Gemessen und nicht eingebaut: in Stichen ab 14 Augen stechen statt abwerfen (erst +0,92, auf neuen Blättern
  −0,17 ± 0,22) und dem Armen nur niedrige Trümpfe zutrauen (+0,00 ± 0,09).
- Fuchs-Faustregeln aus (Fuchs nur in sichere Stiche, Fuchs schmieren, vorletzter Stich, Fuchs nicht ausspielen): Ein
  Profi ohne sie unter drei mit ihnen holt +0,068 ± 0,020 Punkte je Spiel (`scripts/fuchs-rule-arena.ts`, 600 Blätter).
- Solo-Wahl (`solo-choice.ts`; till, Herz-Solo): `gameEstimate` überschätzt Soli stark, weil in den Probespielen alle offen spielen. An 626
  wirklich gespielten Soli geeicht (`scripts/solo-truth.ts`): geschätzte 41 % Gewinnchance waren 22 %, 73 % waren 53 %. Profi rechnet die
  Schätzung herunter, vergleicht bei zwei Kreuz Damen mit der Hochzeit und spielt ein Lustsolo ab 0,3 wirklich erwarteten Punkten
  Vorsprung. Ein offenes Pflichtsolo spielt er, wenn Warten mehr kostet (`pflichtCost`: übrige Spiele, Strafpunkte); in kurzen Runden
  nimmt er mit lauter schwachen Blättern auch die Strafpunkte. Messung über ganze Runden: `scripts/solo-session.ts` (neue Wahl gegen alte, Punkte je Spieler und
  ganzer Partie: vier Runden +1,6 ± 0,6 an 112 neuen Partien, 16 Runden +2,7 ± 1,7 an 30).
- Re als Solist nach Gewinnchance (`soloReWin`) statt nach der Faustregel „8 Trümpfe, 3 hohe“, die nur 57 % der angesagten Soli gewann und in
  Buben- und Damensoli kaum je ansagte: +0,8 ± 0,4 Punkte je Solo (176 Soli, vor allem Pflichtsoli).
- Ohne messbaren Nutzen für den Solisten (je rund 220 Soli): mehr Stichproben, kein Rückschluss, Gegner oder Solist in den Probespielen ohne
  Kartenkenntnis, andere Gewichte für Augen und Sieg, kein genaues Endspiel.
- Hinweise auf Partner (`signals`) zählen nur noch aus fremden Karten: Wer selbst eine Zehn in einen Stich gab, hielt
  dessen Besitzer sonst für seinen Partner (gilt für alle Stufen mit Probespielen). Ein Profi mit dieser Korrektur unter
  drei ohne: +0,005 ± 0,007 Punkte je Spiel (651 Blätter), also kein messbarer Unterschied in der Spielstärke.
- Gemessen und wieder ausgebaut, weil ohne Nutzen oder schädlich: Schadensbegrenzung unter 10 % Gewinnchance (till; allein
  +0,08, am fertigen Profi eher schlechter), Risiko nach Lage, Ansage vor dem Ausspielen eines frischen Asses, Absagen
  nach Wahrscheinlichkeit (−0,07; die Probespiele mit offenen Karten sind zu optimistisch), Bewertung nach
  Spielpunkten, Stichproben nach Spielphase, Rückschluss aus fremden Ansagen.
- Das exakte Endspiel (`endgame.ts`) rechnet mit Alpha-Beta-Schnitt, Bitmasken und gemerkten Stellungen (gleiches
  Ergebnis wie einfaches Minimax, bei fünf Stichen rund 15-mal so schnell wie zuvor); `trumpIndex` nutzt
  eine Nachschlagetabelle (Probespiele rund 10 % schneller). Beides gilt für alle Stufen und ändert keinen Zug.

Ergebnis (Endeinstellung, auf neuen, beim Abstimmen nicht benutzten Blättern): Profi gegen Schwer **+0,26 ± 0,02** Punkte
je Spieler und Spiel (4.800 Spiele), gegen Mittel **+0,48 ± 0,04** (2.400 Spiele); Schwer gegen Mittel schafft rund +0,20.
Auf den Abstimm-Blättern: gegen Schwer +0,22 ± 0,03. Rechenzeit je Zug im Schnitt rund 60 ms, höchstens etwa
0,3 s (Schwer: 17 ms / 0,17 s, gemessen auf einem ausgelasteten Server-Kern).

Gemischter Tisch (`ONE=1 scripts/profi-run.sh …`): Ein Profi unter drei Schwer holt je Spiel +0,30 ± 0,04 Punkte mehr
als ein Schwer auf demselben Platz, unter drei Mittel +0,73 ± 0,04 mehr als ein Mittel.

Weitere Versuche am fertigen Profi, ebenfalls ausgebaut (Basis +0,22 auf den Abstimm-Blättern): klügeres Bedienen in den
Probespielen (+0,18 / +0,19), Rechenzeit auf knappe Karten (+0,21), exaktes Endspiel ab 4 Stichen (+0,23, langsamer),
doppelte Rechenzeit für Vorbehalte (+0,23), Absage mit Nachprüfung durch frische Stichproben (+0,22), Baumsuche über
Informationsmengen (je tiefer, desto schwächer: 2 Karten +0,18, 4 Karten +0,12) und ein gelernter Rückschluss (auf den
Abstimm-Blättern +0,27, auf 2.400 neuen Blättern aber +0,25 wie ohne). Der Code dieser Versuche steht im Git-Verlauf
bis `b47dd1a`; die Namen der Schalter in `scripts/profi-results.txt` beziehen sich darauf. Die Eichung
(`scripts/profi-calib.ts`, 3.300 Schätzungen) zeigt: Gewinnchance und Augen-Schätzung treffen gut (95 % → 94 %).

**Profi 2** (entfernt) war Profi mit zwei Stellschrauben, die in simulierten Spielen gegen Profi abgestimmt wurden: Solo erst ab 1,5 statt 1 Punkt erwartetem Vorsprung
(`soloMargin`) und Antwort auf eine gegnerische Ansage schon ab 50 % statt 60 % Gewinnchance (`replyWin`).
Runde 1 drehte 8 Stellschrauben je einen Schritt hoch und runter (je 600 Blätter gegen Profi, Messfehler ±0,01–0,03):
klar schlechter waren Rückschluss 0,5 (−0,05), Sonderpunkt-Wert 15 (−0,06) und Risiko unter 30 % (−0,05); Ansage-Schwelle,
Signale und Punktwert brachten nichts. Runde 2 kombinierte die leicht positiven: Solo 1,5 + Antwort 0,5 +0,022 ± 0,010,
dazu Verfeinerungs-Schwelle 10 +0,030 ± 0,024, alle fünf zusammen nur +0,002. Auf 1.200 frischen Blättern blieb davon
wenig: Solo 1,5 + Antwort 0,5 +0,013 ± 0,013, mit Verfeinerungs-Schwelle 10 −0,005 ± 0,023. Profi 2 ist also höchstens
knapp stärker. Auf 2.400 weiteren frischen Blättern lag er bei −0,003 ± 0,006, also gleich stark wie Profi; deshalb
wurde er wieder herausgenommen (alte Spielstände und Einstellungen mit `profi2` spielen als Profi).

Abstand jeder Stufe zur nächstschwächeren (Duplikat, neue Blätter, Punkte je Spieler und Spiel): Leicht–Zufall
+0,76 ± 0,03, Mittel–Leicht +0,52 ± 0,03, Schwer–Mittel +0,24 ± 0,04, Profi–Schwer +0,26 ± 0,02, Gott–Profi +0,66 ± 0,09.
Gerundet stehen diese Werte in der App, wenn man am Computer mit der Maus über eine Stärke fährt (`LEVEL_GAIN` in `components/Setup.tsx`);
nach einer Änderung an der Spielstärke dort mit anpassen.

**Halbgott** (`botAction(…, 'gott')`, bis Dezember 2026 „Gott“; bei Skat heißt die Stufe weiter so, Stellschrauben in `GOTT_TUNING`) schummelt: Er kennt die Karten aller Spieler. Er spielt mit einer
Baumsuche über die echten Hände (`openSearch`: im Schnitt 5.000 Durchläufe je erlaubter Karte, die letzten 3 Stiche exakt). Die Suche rechnet
mit Nummern statt Objekten, ein Probespiel dauert so rund 8 statt 93 µs; nur „Bonn spezial“ läuft noch über die langsame Fassung
(300 Durchläufe, 4 Karten tief). In den Probespielen macht jeder Fehler (`slips`: 20 % irgendeine erlaubte Karte), denn am Tisch
kennen die anderen die Karten nicht. Soli spielt er mit den echten Händen durch und meldet eines ab 70 % Gewinnchance und einem halben Punkt
Vorsprung. Re/Kontra sagt er an, wenn 70 % von 100 Probespielen aufgehen, Absagen ab 90 %. Gegen die Fassung davor
+0,53 ± 0,09 (168 Blätter im Duplikat, je Spieler und Spiel), gegen Profi +0,66 ± 0,09 (201 Blätter).
An 536 Lagen aus Stich 1–7: 5.000 Durchläufe ohne Tiefengrenze +0,081 ± 0,028 je Lage gegenüber der alten Suche mit 100, 1.000 nur +0,054 ± 0,028.
Nichts brachten: nach Spielpunkten statt Augen werten (0,000 ± 0,079) und 7 statt 5 exakte Stiche (+0,037 ± 0,041, aber bis 43 s je Zug). Ein erster Versuch, Soli nur nach dem offenen Probespiel zu wählen,
spielte in 39 % der Spiele Solo und verlor deutlich (−0,42).
Mit einem Partner, der die Karten nicht kennt (Mensch oder andere Stufe, `GameConfig.seesCards`), nimmt die Suche in der Hälfte der Fälle an, dass er
nur nach Tischwissen spielt (`blindCard`): +0,16 ± 0,08 Punkte je Spiel (498 Spiele mit „schwer“ als Partner, abweichende Karten je zweimal zu Ende gespielt).
Immer blind brachte nichts (+0,03 ± 0,13), und mit einem Halbgott als Partner war kein Gewinn messbar (−0,08 ± 0,26, 140 Spiele), dort bleibt es beim Alten.

Legeempfehlung (Tipp-Knopf): kommt standardmäßig von Profi (Einstellung „Tipps vom Computer ‚Profi‘“, aus: Schwer).

Tutorial-Prüfung (`packages/web/test/tutorial-tree.test.ts`): Die Computer im Tutorial spielen deterministisch.
Alle Wege mit bis zu zwei Abweichungen vom Tipp werden nachgespielt; jede Aussage wie „Damit holst du den Stich“
oder „Partner liegt sicher vorn“ muss stimmen, und jeder Tipp darf höchstens 10 Punkte schlechter sein als die
beste Karte bei Kenntnis aller Hände.

`randomBotAction` (bot.ts) spielt zufällig, aber regelkonform, für Tests und als Platzhalter-Computergegner.

```ts
import { createGame, dealHands, defaultConfig, applyAction, legalPlays, cardId } from '@doppelkopf/engine';

let game = createGame(defaultConfig(0), dealHands(123));
game = applyAction(game, { type: 'declare', seat: 1, reservation: { type: 'gesund' } });
// ...
game = applyAction(game, { type: 'play', seat: game.turn!, card: cardId(legalPlays(game)[0]!) });
```

## Oberfläche (`@doppelkopf/web`)

Vite + React + TypeScript, statischer Build mit relativen Pfaden (`base: './'`), damit derselbe
Build im Browser, als PWA und in Capacitor (Android/iOS) läuft.

- `src/useTable.ts` – Spielrunde (Session) und Spiel halten, Computergegner mit Pause ziehen lassen;
  reine Hilfen `advance`, `botDelay`, `announcementTracker` (getestet)
- `src/App.tsx` – setzt den Tisch zusammen; Bausteine in `src/components/` (Sitze, Stich, Ansagen,
  Log, Chat, Abrechnung, Einstellungen, Dialoge)
- Gemeinsam für Doppelkopf und Skat: `src/components/Lobby.tsx` (Online-Warteraum, Link teilen),
  `src/components/AwayBar.tsx` (Verbindungshinweise, Abstimmung „Computer übernimmt“), `src/components/RatingView.tsx`
  (`RatingTable`, `RatingChart`), `src/online-choice.ts` (Name und Server aus „Online spielen“),
  `src/components/Field.tsx` (Auswahllisten und Häkchen in Formularen), `src/format.ts` (Zahlen und Daten),
  `src/storage.ts` (Speichern im Browser). Die Online-Tische von Skat und Bauernskat teilen sich den Kern
  `src/games/skat/host-core.ts` (`TableHost`: Bereitmelden, Abstimmungen, Vertretung durch Computer)
- `src/chat-size.ts` – Chat neben dem Tisch an der oberen linken Ecke größer ziehen (je Gerät gemerkt); breiter als die Spalte legt er sich über den
  Tisch, der stehen bleibt, und reicht höchstens bis an die eigenen Karten. Mit `reportChat` (Standard aus) steht er online auch
  in Abrechnung, Endstand und Abstimmung (`DialogChat`)
- `src/hooks.ts` – Ansage-Meldung (Einblendung/Ton) und Erinnerung bei langem Zögern
- `src/table-info.ts` – Namen, Geber und Aufspieler, Bildpfade
- `src/persist.ts` – Spielstand im Browser: Spielrunde plus laufendes Spiel als Ausgangsblatt und
  Aktionsliste, beim Laden mit der Spiellogik nachgespielt; Archiv beendeter Runden
- `src/prefs.ts` – Einstellungen im Browser gemerkt: 10 Hintergründe (Standard „Leinen“, hell), Stiche/Augen/Punktestand ein- und ausblenden
  (`armutBack`: bei einer Armut zurückbekommene Karten mit Reiter „neu“ oder als eigene Zeile, bis zur ersten eigenen Karte)
- `src/sort.ts`, `src/drag.ts` – eigene Sortierung im Normalspiel (Einstellungen) und Umsortieren der Hand per Ziehen (Maus und Touch)
- `src/tutorial.ts`, `src/components/Tutorial.tsx` – Tutorial für Neulinge: Lektionen zu Karten, Augen,
  Trümpfen, Stich und Parteien; Übungsspiel 1 mit festem Blatt, offenen Karten und Tipps (Vorschlag
  leuchtet); Sonderregeln und ein Lehrbeispiel zu Fuchs und Karlchen; Übungsspiel 2 mit Sonderpunkten
  und Warnungen; Kapitel „Sonderspiele“ (`src/components/SpecialGames.tsx`): Vorbehalt, Hochzeit, Armut, Solo, Schweine und
  Aufgaben „Was meldest du?“ (`src/special-quiz.ts`, geprüft mit der Spiellogik), auch einzeln über „Lernen und üben“. Wird beim ersten Besuch angeboten, später über „Tutorial“ in der Kopfleiste.
- `src/components/StatsView.tsx` (Engine: `src/stats.ts`) – persönliche Statistik aus den Spielberichten: Spiele,
  Siege, Punkte, Spiele mit eigener Ansage bzw. Absage und wie oft sie schiefgingen, „Mitgezogen“/„Runtergezogen“
  (Punkte der Partner, wenn der Spieler für seine Partei als Erster angesagt hat). Filter nach Spielart: Normalspiel,
  Hochzeit, Solo selbst/als Gegner, Armut selbst/angenommen/als Gegner. „Dieses Spiel“ oder „Alle Spiele“ (beim
  Rundenende in `doppelkopf.stats.v1` gesammelt, je Spielername). Aufruf über „Statistik“ in der Seitenleiste.
  Reiter „Verlauf“ (`src/components/HistoryView.tsx`): Punktekurve über alle archivierten Runden (bis 100) und je Runde
  Punkte, Platz, Siegquote, Ansagen und Soli (Kurzform je Spiel in `ArchivedRound.me`).
- Jahresrückblick (Statistik → „Jahresrückblick“, `src/year.ts`, `src/year-stats.ts`, `src/components/YearView.tsx`): je Spieler Pflicht- und
  Lustsoli, Soli nach Art, Verteilung/Siege/Ø/Median je Runde einer Partie (von vorn oder vom Ende gezählt), Ansagen je Stufe und alle
  Paarungen. `logSession` hält jede Partie auf dem Gerät fest (`doppelkopf.year.v1`), lokal und online, nach jedem Spiel und ohne Karten.
  Ältere Partien kommen aus dem Archiv (`archivedToYear`: Runde, Solospieler, Partner und Pflichtsolo aus den Punkten erschlossen, `est`)
  und aus Spielberichten des alten Programms, die sich dort auch gesammelt einlesen lassen. `mergeRounds` verhindert Doppelzählungen.
- Siegerehrung (`src/ceremony.ts`, `src/components/Ceremony.tsx`): Nach der letzten Runde finden suchende Scheinwerfer nacheinander die Plätze auf
  dem Treppchen, zuletzt den Sieger; danach öffnet sich der Endstand von selbst (Klick oder Escape überspringt). `useCeremony` zeigt sie nur, wenn die
  Partie gerade zu Ende gegangen ist, nicht nach dem Neuladen, in Übungen, bei ausgeschalteten Animationen oder reduzierter Bewegung.
- Männchen (`src/figure.ts`, gezeichnet in `src/figure-draw.ts`): Im Profil unter „Bearbeiten“ wählt man Standard in freier Farbe (`face`: ohne Gesicht, schlicht oder Comic), eine Spielkarte oder
  eines der Tiere aus `BOT_NAMES` (`FigurePick.tsx`); Computergegner stehen als das Tier aus ihrem Namen auf dem Treppchen. Karten und Tiere schauen je
  nach Platz (`moodOf`) oder immer gleich, wenn man eine feste Pose wählt (`pose`). Die Wahl liegt im Profil (`ProfileLook.figure`), geht mit `hello` und bei Änderungen mit `figure` an den Online-Tisch und kommt im
  Spielstand als `figures` zu allen. Ein neues Tier braucht einen Namen in `BOT_NAMES` und `ANIMALS` und eine Zeichnung in `LOOKS`.
- Rückblick auf den Abend (Knopf am Rundenende, `src/evening.ts`, `src/components/EveningView.tsx`): Punktekurve aller Teilnehmer mit bis zu
  drei nummerierten Wendepunkten (ein Tipp öffnet das Replay) und genau ein Titel je Teilnehmer. `turningPoints` gewichtet, ob ohne das Spiel
  jemand anderes gewonnen hätte, die Übernahme der Führung und den Ausschlag; `eveningTitles` verteilt die Titel aus `TITLES`, keinen doppelt.
  „Schlagzeile als Bild“ zeichnet daraus ein PNG zum Teilen oder Speichern: Schlagzeile (`src/evening-headline.ts`), Punktekurve, Endstand und
  Titel (`src/headline-image.ts`, `src/components/HeadlineView.tsx`). `eveningStories` sammelt alles Auffällige (Aufholjagd, Zweikampf,
  verspielte Führung, Füchse, Soli …) mit Schwellen passend zur Länge der Partie; gewählt wird nach Gewicht und mit festem Zufall aus dem
  Punkteverlauf, also für dieselbe Partie immer gleich. Mitglieder eines Stammtischs mit mindestens zehn früheren Doppelkopf-Partien sehen
  auch Schlagzeilen im Vergleich zu sonst (Bestform, Ende einer Durststrecke; `src/stammtisch-form.ts`, Anfrage `stammtisch-runden`). Darauf steht nie „Du“, sondern der Name aus dem Spielerkonto
  oder von „Online spielen“ (`ownName`), sonst „Spieler 1“. Geteilt wird im Browser
  über `navigator.share`, in den Apps über `@capacitor/share`.
- Blatt des Tages (Zahnrad → „Üben“ → „Blatt des Tages“, `src/daily.ts`, `src/daily-store.ts`, `src/components/Daily.tsx`): ein Spiel am Tag, für alle
  dieselben Karten, derselbe Platz und dieselben Computer („Könner“). Alles folgt aus dem Datum (deutsche Zeit), die Computer rechnen
  mit festem Zufall (`botSeed`). Hausregeln ohne Pflichtsolo; Blätter mit Armut oder Schmeißen werden übersprungen. Ein Versuch, keine
  Tipps, kein Zurücknehmen; zählt nicht in Statistik und Rangliste. Mit Spielerkonto geht das Ergebnis an den Server
  (`/liga/tages-ergebnis`, `/liga/tages-liste`), der die Züge nachspielt und selbst abrechnet; Vergleich mit allen oder einer Gruppe,
  auch für die sechs Tage davor. Ob die Computerzüge echt sind, prüft der Server nicht.
- Blatt des Tages für Skat, Schafkopf und „Stiche ansagen“ (dort: Zahnrad → „Üben“ → „Blatt des Tages“; `src/games/DailyTable.tsx` als
  gemeinsamer Rahmen, je Spiel `daily-*.ts` und `*Daily.tsx`): genauso, mit eigener Liste (dieselben Anfragen mit `game`, auf dem
  Server `DAILY_OTHERS` in `league.ts`). Skat: Turnierregeln mit Ramsch, wenn alle passen, gegen zwei „Könner“. Schafkopf: normale
  Regeln, ebenfalls mit Ramsch, gegen drei „Könner“. Bei gleichen Punkten steht dort oben, wer mehr Augen hat (Ramsch: weniger).
  Stiche ansagen: 10 Karten, Wertung mit Abzug, gegen drei Computer „Schwer“; bei gleichen Punkten zählt, wie wenig die Computer haben.
- Die Computer dieser drei Spiele sind für das Blatt des Tages eingefroren (`tagescomputer.js`, erzeugt mit
  `npx vite-node scripts/tagescomputer.ts skat|schafkopf|stiche`): Änderungen an den Computern der Engines wirken hier nicht, damit an
  einem Tag alle gegen dieselben spielen. Sollen sie neu werden, die neue Fassung erst ab einem späteren Datum verwenden und die alte
  bis dahin behalten.
- Die Blätter des Tages sind verbunden (`components/DailyNav.tsx`, Reihenfolge `DAILY_GAMES` in `daily-store.ts`): Einführung und
  Ergebnis zeigen alle Spiele mit dem eigenen Stand von heute, nach dem Spiel steht das nächste offene als „Weiter mit …“ darüber.
  `App.tsx` legt das Blatt des Tages (`DailyApp`) über das eigentliche Spiel, zurück geht es immer an dessen Tisch.
- Gespeicherte Blätter (`src/saved-hands.ts`, `src/saved-hands-store.ts`, `src/components/SavedHands.tsx`, Server: `server/saved-hands.ts`):
  „Blatt speichern“ in der Abrechnung merkt sich das genaue Spiel, noch einmal tippen nimmt es wieder heraus (`removeHand`; wer es
  danach wieder speichert, bekommt auch die Versuche zurück, solange die App offen ist). Es liegt mit Spielerkonto auf dem Server
  (höchstens 50 Blätter, je 10 Versuche), sonst auf dem Gerät. Zahnrad → „Üben“ → „Gespeicherte Blätter“ → „Nochmal spielen“: Solange man dieselben Karten legt, spielen
  die anderen wie damals (`scriptedMove`), danach entscheiden Computer mit festem Zufall. Am Ende steht der Vergleich mit damals
  (`compareGames`). Zählt nicht in Statistik und Rangliste. Bis die erste Karte liegt, merkt das Lesezeichen neben dem eigenen Namen
  das Blatt vor (`src/hand-mark.ts`, nur Doppelkopf); gespeichert wird es von selbst nach dem Spiel, geschmissene Spiele nicht.
  Die anderen sechs Spiele speichern in `src/games/saved` dasselbe in einem gemeinsamen Format (`GameHand`, immer so gedreht, dass
  man auf Platz 0 sitzt): `from-table.ts` macht es aus dem Tisch, `hand.ts` prüft, spielt nach und vergleicht (`KITS` je Spiel),
  `GameHands.tsx` ist die Ansicht. Jedes Spiel hat seine eigene Liste mit 50 Blättern. Nicht speichern lassen sich eingepasste Spiele
  und solche, in denen man nicht am Zug war.
- Übungsmodus (`src/practice.ts`, `src/practice-store.ts`, `src/components/Practice.tsx`, Zahnrad → „Üben“ → „Übungsmodus“): Man sucht sich das
  Blatt aus (Solo, eigene Armut, angebotene Armut von einem bestimmten Platz, ein zufälliges gespeichertes oder irgendeins) und spielt
  danach ein neues oder dieselben Karten nochmal, mit anderer Vorhand (`withLead`) oder vom Platz eines anderen (`withSeat`).
  `searchDeal` spielt die Vorbehalte vorab mit demselben festen Zufall durch wie später der Tisch, das gewünschte Spiel kommt also
  zustande. Gesucht wird in Stücken von 250 ms in einem eigenen Worker, das nächste Blatt schon während des Spiels. Armut-Blätter
  werden gezielt gegeben (`dealWithTrumps`). Computer unter „Könner“ sagen eine Armut sonst nie an, hier schon (`practiceMove`).
  Gewinnchance eines Solos: `gameEstimate` mit `realistic`, dieselbe Zahl wie bei der Spielwahl.
  Zählt nicht in Statistik, Erfolge und Rangliste.
- Angezeigte Gewinnchance: Die Probespiele der Computer (`gameEstimate`) sind bei Soli zu optimistisch, weil die Gegner sich darin nach einer Faustregel und damit schlecht
  wehren. Für alles, was Menschen als Gewinnchance sehen (Spielwahl, Übungsmodus, Spielbericht), rechnet `gameEstimate` deshalb mit
  `realistic`: Gegner des Solisten spielen in 80 % ihrer Züge wie mit offenen Karten (`counterCard`), und im Normalspiel meldet Hochzeit,
  wer beide Kreuz Damen bekommt. An 953 Soli von vier Meistern (gewonnen 30 %) sagte die alte Rechnung 40 %, die neue 32 %; je
  Stufe alt → neu gegen echt: 49 % sind 35 → 39 %, 69 % sind 51 → 61 %, 90 % sind 76 → 78 %. Im Normalspiel kommen im Schnitt aller
  Plätze 48 % statt 57 % heraus. Nachmessen: `scripts/solo-chance.ts`. Die Spielwahl der Computer nutzt weiter die alte Rechnung.
- Spiel ansehen (`src/games/saved/replay.ts`, `GameReplay.tsx`, bei allen Spielen außer Doppelkopf): Knopf nach dem Spiel, auch online,
  und „Ansehen“ bei den gespeicherten Blättern. Alle Karten liegen offen, man klickt Zug für Zug oder springt von Stich zu Stich
  (Mau-Mau, Schwimmen und Rommé: von einem eigenen Zug zum nächsten), auch mit den Pfeiltasten. Grundlage ist dasselbe `GameHand` wie beim
  Speichern; `replayFrames` macht daraus ein Bild je Zug. Skat nutzt seine ältere `SkatReplay.tsx`, die auch in der Spielliste steckt.
- Replay beim Doppelkopf (`src/components/Replay.tsx`): Nach einer Armut sind vor dem ersten Stich die getauschten Karten violett umrandet,
  die abgegebenen Trümpfe beim Mitnehmer und die zurückgegebenen Karten beim Armen (`armutSwap`).
- Hilfen gegen Computer: „💡 Tipp“ (Einstellung „Tipp-Knopf“, Standard aus; einmal oder „Immer“, rechnet wie „Schwer“
  nur mit Tischwissen), „↶ Karte zurücknehmen“ solange der Stich offen ist (`undoLastPlay`, Regel `undoAllowed`),
  am Spielende „Was hätte ich besser spielen können?“ (teure Karten aus der Genauigkeit, siehe unten; `reviewReservation`: ob ein, ein anderes oder kein Solo im Schnitt klar mehr Spielpunkte gebracht hätte,
  geschätzt nur mit dem eigenen Blatt; `reviewArmutReturn`: ob bei einer mitgenommenen Armut die Rückgabe der starken
  Computer, also möglichst frei werden, klar besser gewesen wäre). Gemessen mit `scripts/armut-review.ts` an 250
  schlechteren Rückgaben, ausgespielt von „Mittel“: Ab 20 Augen-Wert Vorsprung (die Schwelle) brachte der Vorschlag
  +2,1 ± 0,3 Punkte je Spiel, zwischen 10 und 20 nur +0,2 ± 0,3.
  `reviewAnnouncements` bewertet die Ansagen, ebenfalls nur mit dem eigenen Wissen in dem Moment: Hätte „Meister“ Re oder Kontra
  gesagt, obwohl die eigene Partei es nie tat, und welche eigenen Ansagen waren zu mutig? Gemessen mit
  `scripts/announce-review.ts` an 390 Blättern, ausgespielt von „Mittel“: Bei Re und Kontra gingen Schätzungen unter 50 % nur in
  29 % der Fälle auf (rund −0,4 Punkte), ab 70 % in 70 bis 91 % (+0,4 bis +0,8). Eine verfehlte Absage verliert das ganze Spiel,
  „keine 90“ lohnte sich deshalb erst ab etwa 70 % (zwischen 60 und 70 % noch −0,8 ± 0,4). Soli sind nicht eigens gemessen.
- Genauigkeit in der Abrechnung (`components/Accuracy.tsx`, `src/accuracy.ts`; Engine: `accuracy.ts`): wie viele der eigenen Karten so gut
  waren wie die von „Meister“ (`profi`) mit demselben Wissen, gezählt nur über Karten mit einer Wahl (`goodChoices`). Als so gut zählen dieselbe
  Karte (je Stelle wird er bis zu dreimal gefragt, weil er bei fast gleich guten Karten schwankt) und Karten, die unter 0,05
  Spielpunkte kosten (`asGoodAsMaster`). Dazu, wie viele Punkte (Augen) die andere Karte im Schnitt
  mehr gebracht hätte, und ob das vom tatsächlichen Endergebnis aus eine Stufe wie „keine 90“ erreicht (`gainText`), und die Summe der verlorenen Spielpunkte (`compareWithMaster`, `pimcPoints`: beide Karten
  über 640 Verteilungen zu Ende gespielt; zwei unabhängige Rechnungen korrelieren zu 0,98; in den letzten fünf Stichen wie beim Meister genau, mit höchstens 160 Verteilungen) und jede Abweichung mit Sprung ins
  Replay. Ab 0,2 Punkten (`COSTLY`) erscheint sie auch bei „Was hätte ich besser spielen können?“. Am Rundenende steht dasselbe über
  alle Spiele, eingeordnet zwischen den Computerstärken (`REFERENCES`, gemessen mit `scripts/accuracy-refs.ts` an 300 Spielen je
  Stufe: Meister 98 % und 0,04 Punkte je Spiel, Schwer 84 % und 0,6, Mittel 81 % und 0,7, Leicht 68 % und 1,6, Unsicherheit etwa ± 1
  Prozentpunkt und ± 0,1 Punkte; ändert sich der Meister, neu messen). Gerechnet wird in einem eigenen Worker, die Ergebnisse merkt sich das Gerät
  (`doppelkopf.accuracy.v2`). In der Abrechnung ist sie ein Dropdown unter „Was hätte ich besser spielen können?“.
- Langzeitschnitt der Genauigkeit (Statistik → „Alle Spiele“, `AccuracyAverage`): Jedes gewertete Spiel kommt mit seinen Summen in
  `doppelkopf.accuracy-log.v1` (`accuracyLog`, höchstens 500 Spiele), ohne Tutorial, Blatt des Tages und nachgespielte Blätter.
- Hausregeln: Bockrunden (`bock`, Standard aus: verlorenes Solo, 120:120 oder Re und Kontra bringen je Spieler ein
  Bockspiel mit doppelten Punkten) und online ein Zeitlimit je Zug (`moveTimeSec`, Standard aus; danach zieht
  „Mittel“ für den Säumigen, nur mit mindestens zwei Menschen).
- Letzte Karte: Hat ein Mensch nur noch eine Karte und legt sie 2 Sekunden lang nicht, wird sie von selbst gelegt
  (`LAST_CARD_MS`, `lastCardPlay`; bei Skat und Bauernskat `skatLastCard` und `bauernLastCard`; gegen Computer und online, nicht im Tutorial; am eigenen Gerät nicht, solange ein Dialog offen ist).
- Nur eine Karte spielbar (`autoPlay`, Standard aus): Passt nur eine Karte, legt das eigene Gerät sie nach einer zufälligen
  Zeit von selbst (`auto-play.ts`; Spanne `autoPlaySec`, Standard 3 bis 17, einstellbar von 1 bis 20 Sekunden). Gilt für
  Doppelkopf, Skat, Bauernskat, Schafkopf und Stiche ansagen, gegen Computer und online, nicht im Tutorial. Mitspieler sehen einen normalen Zug.
- Online: Spielstärke der Computer per Abstimmung ändern. In den Einstellungen („Spielstärke“, für alle oder einzeln)
  schlägt man eine neue Stärke vor; sie gilt ab dem nächsten Zug, sobald alle verbundenen Menschen zustimmen. Ein Nein
  beendet die Abstimmung (`HostRoom.levelVoteFrom`, `applyLevelVote`). Vertretungen für Spieler ohne Verbindung bleiben „Mittel“.
- Die Stärke der Computer bleibt für das nächste neue Spiel: Am Tisch geändert, steht sie auch in „Neues Spiel“ (`rememberLevel` und
  Verwandte; bei Mau-Mau, Rommé und Stiche ansagen, sobald alle Computer gleich stark sind). Der Online-Warteraum beginnt mit der zuletzt gespielten (`online-level.ts`).
- Spielweise der Computer (`botStyles`): Normal, Ansager (sagt mutiger an) oder Vorsichtig, je Computer im Setup.
- Smartphone-App (PWA): `public/manifest.webmanifest`, Symbole in `public/icons/` (Dulle und Kreuz Dame), Schriften
  selbst gehostet in `public/fonts/` (Alegreya, SIL Open Font License), `src/pwa.ts` meldet den Service Worker an,
  bietet „Als App installieren“ unten in den Einstellungen (auf dem iPhone mit Anleitung). Der Service
  Worker entsteht beim Build aus `src/sw-template.js` (Plugin in `vite.config.ts`): alle Dateien werden vorab
  gespeichert, das Spiel läuft danach ohne Internet. Er wird nur auf einer eigenen https-Seite aktiv, nicht im Artifact.
  Handy quer: eigene Anordnung für niedrige Bildschirme (Gegner seitlich, Hand unten, alles ohne Scrollen).
  Liegt eine neue Version bereit (Prüfung alle 10 Minuten und beim Zurückkehren zur Seite), steht neben der Rundenanzeige
  der Knopf „Update“ (`UpdateHint.tsx`). Am Online-Tisch lädt er nicht neu, weil ein Neuladen beim Gastgeber das Spiel beendet.
- Kopfleiste im Spiel: Das Zahnrad öffnet in jedem Spiel dasselbe Menü (`MenuItems` in `components/HeaderTools.tsx`): Neues Spiel,
  „Mit anderen spielen“, „Üben“, „Mein Profil“, „Einstellungen“, „Hilfe und mehr“. Die Gruppen klappen im Menü auf, immer nur eine.
  Abgesetzt darunter „Ich möchte aufhören“, solange eine Partie läuft, oder am Online-Tisch das Verlassen. Ein Spiel gibt nur seine Punkte an (`MenuParts`).
  Die Einstellungen stehen auf einer Seite: oben „Häufig“ (Tempo, Spielstärke, Ton, Schriftgröße),
  darunter die Themen zum Aufklappen mit einer Zeile, was gerade eingestellt ist. Die Suche klappt passende Themen auf
  und zeigt bei Tippfehlern die ähnlichste Einstellung (`search` in `src/setting-search.ts`);
  „Tutorial“ bleibt sichtbar, bis die erste Runde zu Ende gespielt ist.
- Pause (`usePause` in `components/Pause.tsx`): Knopf neben dem Ton-Knopf in allen Spielen gegen Computer, auch Blatt des Tages,
  gespeicherte Blätter und Übungsspiele. Computer, Erinnerungen und die letzte Karte warten bis „Weiterspielen“. Verdeckt ist nur der Tisch,
  Kopfzeile und Zahnrad-Menü gehen wie sonst; ein neues Spiel beendet die Pause. Nicht im Tutorial und nicht online.
- Einstellung „Tisch“: Standard oder Kompakt (Gegnerkarten klein und eng gestapelt, kleinerer Stich, mehr Platz für die Hand).
- `src/speech.ts` – Sprachausgabe des Geräts: sucht die beste deutsche Stimme (oder die in den Einstellungen gewählte).
- `src/dialect-speech.ts` – Lautschrift je Dialekt, nur fürs Vorlesen; neue Mundart-Sprüche hier mit ergänzen.
- `src/companions.ts`, `src/companions-dialect.ts` – Begleitfiguren fürs Tutorial (SVG, Stimme fürs Vorlesen):
  sechs hochdeutsche und hinter dem Knopf „Figuren mit Dialekt“ sieben mit Mundart (Kölsch, Plattdeutsch,
  Ruhrpott, Bairisch, Berlinerisch, Sächsisch, Schwäbisch). Die Regeln bleiben Hochdeutsch, die Dialekt-Figuren
  kommentieren jede Lektion und jedes Übungsspiel mit einem eigenen Spruch.
- `src/labels.ts` – deutsche Bezeichnungen für Spielarten, Ansagen und Wertungspunkte
- `public/cards/` – Kartenbilder als WebP (aus den PNGs im Projektordner, Dateiname = Karten-ID,
  z. B. `kreuz-D-1.webp`; Rückseite `back.webp` aus „LO TR 1.png“)

```sh
npm test -w @doppelkopf/web        # Vitest: Sortierung, Einstellungen, ganze Spielrunde
npm run dev -w @doppelkopf/web     # Entwicklungsserver
npm run build -w @doppelkopf/web   # Build nach packages/web/dist
```

## Karten neu laden (online)

Der Knopf ↻ in der Kopfzeile (`components/ReloadCards.tsx`) holt den ganzen Stand neu. Mitspieler schicken `sync`
und bekommen den letzten Stand noch einmal; bleibt die Antwort 4 Sekunden aus, wird neu verbunden (`net/reconnect.ts`).
Dieselbe Prüfung läuft von selbst, wenn nach einem eigenen Zug kein neuer Stand kommt und wenn die App wieder nach vorn
kommt: Eine Verbindung kann tot sein, ohne dass das Gerät es merkt. Der Gastgeber erneuert seine Verbindung zum Server
(`HostEndpoint.refresh`, gleicher Schlüssel) und schickt allen den Stand noch einmal.

Auch Chatnachrichten gehen nicht still verloren: Eine eigene Nachricht steht als „wird gesendet“ im Chat, bis der Tisch sie bestätigt
(`chatPending` in `useClientGame.ts`), und geht nach dem Neuverbinden noch einmal hinaus. Nach 10 Sekunden steht „Noch einmal senden“ dabei.
Doppelte erkennt der Tisch am Kennzeichen `n`. Die Nummer einer Chatzeile ist die Uhrzeit, damit sie nach einem Neustart des Servers weiter steigt.

## Benachrichtigungen (online, standardmäßig aus)

Einstellungen → „Benachrichtigungen (online)“. Gemeldet wird, wenn man am Online-Tisch gebraucht wird
(am Zug, „Weiter“ nach dem Spiel, Abstimmung übers Aufhören, Spielbeginn) und die Seite/App seit 15 s im
Hintergrund liegt oder die Verbindung weg ist; danach erst wieder, wenn man zurück am Tisch war.

- **Browser:** Web Push. `src/push.ts` meldet das Gerät beim eigenen Server an (`/push/register`) und gibt am
  Tisch nur eine Abo-Nummer weiter. `server/push.ts` verschlüsselt (RFC 8291) und signiert (VAPID, RFC 8292)
  mit WebCrypto; das VAPID-Schlüsselpaar legt das Durable Object `PushStore` beim ersten Aufruf selbst an.
  Der Server verschickt nur feste Texte (`src/net/push-texts.ts`), höchstens eine Meldung je Gerät alle 20 s.
  iPhone/iPad: nur, wenn die Seite zum Home-Bildschirm hinzugefügt ist.
- **Android-App:** `@capacitor/local-notifications`. Der Tisch schickt `{t:'nudge'}` über die bestehende
  Verbindung, die App zeigt die Meldung selbst. Bei ganz geschlossener App kommt (noch) nichts; dafür bräuchte
  es Firebase Cloud Messaging.
- Wer gebraucht wird, rechnet `attentionOf` (table-logic.ts); `HostRoom` (net/room.ts) wartet, prüft und löst
  aus, am Server-Tisch und beim Gastgeber am eigenen Gerät gleich.

## Erfolge als Sammelkarten

Zahnrad → „Mein Profil“ → „Erfolge“ in jedem Spiel. Alle Karten mit Namen, Bedingung und Stufen (gewöhnlich bis legendär) stehen in `ERFOLGE`
(`src/erfolge.ts`); umbenennen geht dort in einer Zeile, nur `id` muss bleiben. `src/erfolge-log.ts` zählt nach jedem Spiel mit,
gegen Computer und online (Doppelkopf über `roundFacts` in der Engine, Skat über die Spielberichte, die anderen Spiele über
`usePartyStats`). Beim ersten Start zählt mit, was Jahresrückblick und Statistik des Geräts hergeben. Nicht mit zählen Tutorial, Blatt
des Tages, nachgespielte Blätter und Spiele, in denen online (auch) ein Computer für einen gespielt hat (Doppelkopf: `standInGames`,
sonst `away` am Tisch, siehe `games/away.ts`). „Zaungast“ zählt online ganz
gesehene Runden (`useWatchLog`). Karten mit `hidden` stehen bis zur ersten Stufe nur als „???“ in der Sammlung.

Damit Erfolge nicht geschenkt sind: Runden mit eigenem Falschbedienen und Revanchen zählen nur als gespielte Runde. Punkte vergleicht
`plainScores` ohne Bock, Verdopplung und Strafen. „In einem Spiel“ heißt höchstens 16 Runden am Stück. Siege gegen die stärksten
Computer brauchen 16 Runden (Skat 12 Spiele) ohne Tipps und Zurücknehmen (`noteFoes`, `noteHelp`), Aufholjagden 10 und kein vorzeitiges
Ende. Wer eine Runde Doppelkopf abbricht, verliert seinen Lauf (`abandonRound`). Neue Bedingungen gelten ab dann, Erreichtes bleibt.
Kommen bei einer Karte unten Stufen dazu, zählt `added` sie, damit die alten im Stand ihre Nummern behalten.

Gezählt wird erst, wenn eine Runde abgerechnet ist, die Einblendung „Erfolg freigeschaltet“ (`ErfolgToast`) verrät also nichts
Geheimes. Antippen öffnet die Karte groß (`ErfolgDetail`). Am Ende der Partie öffnet ein Knopf die neuen Karten (`NeueErfolge`). Die Klänge je Seltenheit erzeugt
`src/erfolge-sound.ts` im Gerät; Schalter und Probehören stehen in den Einstellungen unter „Neue Erfolge“. Rahmen und Farben der
Karten: `components/ErfolgEmblem.tsx`, die Wappenmotive: `components/erfolg-motifs.tsx` (je `id` eins, neue Erfolge brauchen dort
auch eins), für Dog `components/dog-motifs.tsx`. Die Dog-Erfolge zählen am Ende der Partie aus der Dog-Statistik (`countDog`); Siege
in verkürzten Partien zählen nicht.

`src/erfolge-store.ts` speichert auf dem Gerät und gleicht mit Spielerkonto über `/liga/erfolge` ab (`server/erfolge.ts`). Zähler stehen
je Gerät getrennt, deshalb zählt beim Zusammenführen nichts doppelt (`merge`). Für „Gute Gesellschaft“ melden angemeldete Geräte dem Online-Tisch
ein Kürzel ihrer Konto-Nummer (`tag`, siehe `src/table-accounts.ts`); im Stand stehen nur diese Kürzel. Den Tagessieger
bestimmt der Server: meiste Punkte, mindestens drei Teilnehmer, und erst, wenn keine Ergebnisse mehr nachkommen können. „Gestatten!“
gibt es fürs Spielerkonto: beim Anlegen sofort, für schon bestehende Konten beim nächsten Abgleich, in fremden Profilen auch ohne ihn.

## Spielerprofil

Zahnrad → „Mein Profil“ in jedem Spiel: Wappen, Top-Erfolge und Zahlen aller Spiele in einer von drei Ansichten (`ProfileViews.tsx`:
Spielerpass, Vitrine, Spielzettel). „Bearbeiten“ (`Profile.tsx`) wählt Ansicht, Wappen, bis zu drei Top-Erfolge und wer das Profil sieht.
Fremde Profile erscheinen in der Ansicht, die ihr Besitzer gewählt hat, dazu ein Vergleich mit den eigenen Zahlen.

- `src/profile.ts`: Datenform, Prüfung und Addition, auch für den Server. `src/profile-rows.ts`: Hauptzahl und Zeilen je Spiel; ein neues
  Spiel braucht dort und in `PROFILE_GAMES` einen Eintrag.
- `src/profile-store.ts` rechnet die Zahlen aus dem, was das Gerät ohnehin aufzeichnet: Doppelkopf aus dem Jahresrückblick (gegen Computer und
  online, ohne vertretene Spiele), Skat aus dem Archiv, die anderen aus `games/party-stats.ts`. An den Server (`/liga/profil`,
  `server/profiles.ts`) geht nach jedem Spiel die Summe des Geräts und ersetzt dessen vorige. Meldet sich ein anderes Konto an, zählt für
  es nur, was ab da gespielt wird.
- Sichtbar ist ein Profil nur für einen selbst (Standard, auch für Konten von vor dem Profil), für Freunde und Gruppenmitglieder oder auch
  für alle am selben Online-Tisch. Gewählt wird beim Anlegen des Kontos und unter „Bearbeiten“. Für den Tisch
  meldet die App alle vier Minuten den Tischcode (`/liga/profil-tisch`). Der Server gibt nie Verlauf, Zeitpunkte oder Mitspieler heraus, und
  versteckte Erfolge, die der Betrachter selbst nicht hat, nur als Anzahl.

## Konto anlegen

`AccountSetup.tsx` erscheint überall, wo ein Spielerkonto nötig ist. Beim Anlegen wählt man Name, Wappen (aus den schon erreichten Erfolgen) und
wer das Profil sieht. Danach steht der Anmeldecode groß da, mit „Kopieren“ und „Teilen“. Die letzte Seite lässt sich überspringen: Abgleich der
Einstellungen, Benachrichtigungen und der Einladungscode eines Stammtischs.

### Anmeldecode verloren

„Anmeldecode verloren?“ in `AccountSetup.tsx` fragt mit Kontoname und Stammtisch-Code einen neuen an (`components/NewCode.tsx`,
`src/new-code.ts`, Regeln in `net/new-code-rules.ts`, Server: `server/neuer-code.ts`). Damit daraus keine Kontoübernahme wird:

- Mehr als die Hälfte der stimmberechtigten Mitglieder muss zustimmen, mindestens zwei. Stimmen darf, wer bei der Anfrage schon 7 Tage dabei
  war; auch das Konto selbst muss so lange Mitglied sein. Ein Stammtisch mit weniger als drei Mitgliedern kann also keinen Code freigeben.
- Zustimmen geht nur mit der Kennzahl, die das anfragende Gerät zeigt; man muss die Person also fragen.
- Frühestens 3 Tage nach der Anfrage gibt es den Code. Solange zeigt jedes Gerät, auf dem das Konto noch angemeldet ist, einen Hinweis
  (`NewCodeWarning`, dazu Web Push) und kann ablehnen. Danach geht 30 Tage lang keine neue Anfrage.
- Je Konto höchstens 3 Anfragen in 14 Tagen, so lange gilt auch eine Anfrage; je IP-Adresse dieselbe knappe Grenze wie für neue Konten.
- Den Code bekommt nur das anfragende Gerät (Abholschein, auf dem Server nur als Hash). Der alte Code gilt ab dann nicht mehr.

## Freunde einladen

Im Warteraum jedes Spiels öffnet „Freunde einladen“ die Freundesliste; ein Tippen auf einen Namen schickt eine
Benachrichtigung mit dem Link zum Tisch. Beide brauchen ein Spielerkonto auf demselben Server. Ist die App offen oder wird sie
innerhalb einer Stunde geöffnet, steht die Einladung oben als Leiste (`InviteBar`), auch ohne eingeschaltete Benachrichtigungen
und in der Android-/iOS-App. Verwaltet wird die Liste unter „Online spielen“ → „Freunde“ (`components/Friends.tsx`, `src/friends.ts`).
Gesucht wird nach dem genauen Kontonamen, Groß- und Kleinschreibung ist egal. Gibt es kein solches Konto, bietet die App eine
Anleitung zum Verschicken an (`accountHelp`).

Schutz vor Belästigung (`server/friends.ts`): Einladen können nur bestätigte Freunde und Mitglieder derselben Gruppe. Eine
Freundschaftsanfrage löst nie eine Benachrichtigung aus, und nach Ablehnen oder Entfernen kommt vom selben Konto keine neue an. Jede Person
lässt sich stummschalten, ohne dass sie es erfährt. Höchstens alle 3 Minuten eine Einladung und 10 am Tag je Empfänger, 40 am
Tag je Absender. Text und Link baut der Server; über `/push/notify` lässt sich keine Einladung verschicken.

## Entwicklung

```sh
npm install
npm test          # Vitest
npm run typecheck
npm run e2e -w @doppelkopf/web  # Browser-Tests mit Playwright (Desktop und Handy), vorher: npx playwright install chromium
npm run coverage  # Testabdeckung (Spiellogik ~99 %, Oberfläche ~77 % der Anweisungen)
```

## Android- und iOS-App (Capacitor)

`packages/web` ist zugleich ein Capacitor-Projekt (`capacitor.config.ts`, Ordner `android/` und `ios/`). Die Apps
enthalten denselben Build wie die Webseite und laufen ohne Internet. Voraussetzungen laut Capacitor 9: Node 24,
Android Studio 2026.1.4 oder neuer (bringt JDK und SDK mit), für iOS ein Mac mit Xcode 27.

- `npm run app:android --workspace @doppelkopf/web`: baut die Webseite, kopiert sie in die Projekte und öffnet
  Android Studio. Dort „Run“ auf ein Handy oder den Emulator.
- `npm run app:ios --workspace @doppelkopf/web`: dasselbe für Xcode (Pakete über Swift Package Manager).
- Symbole und Startbilder kommen aus `packages/web/assets/` (Dulle und Kreuz Dame auf grünem Filz).
- `.github/workflows/ci.yml` baut bei jedem Push eine Test-APK (siehe „GitHub Actions“).
- Die App-Kennung `app.doppelkopf.spiel` ist vorläufig und muss vor dem ersten Store-Upload festgelegt werden.
  Für die Stores braucht es außerdem Entwicklerkonten (Google Play einmalig, Apple jährlich) und Signierschlüssel.

## GitHub Actions (`.github/workflows/ci.yml`)

- **Tests:** bei jedem Push und Pull Request `npm run typecheck` (auch `server/`, mit Cloudflare-Typen) und `npm test`.
- **Android-Test-APK:** bei jedem Push nach bestandenen Tests eine Debug-APK. Download im Reiter
  „Actions“ → Lauf anklicken → unten unter „Artifacts“ (`doppelkopf-debug-apk-…`, 30 Tage aufbewahrt).
  Die ZIP-Datei entpacken und die APK auf dem Handy installieren („Unbekannte Quellen“ erlauben).
- **Cloudflare:** bei jedem Push auf `main` nach bestandenen Tests `npm run deploy` (Web-App bauen,
  Worker mit Wrangler bereitstellen). Läuft nur, wenn die Repo-Secrets `CLOUDFLARE_API_TOKEN` und
  `CLOUDFLARE_ACCOUNT_ID` gesetzt sind, sonst wird der Schritt mit einem Hinweis übersprungen.
  Das Beta-Passwort bleibt ein Worker-Secret bei Cloudflare (`npx wrangler secret put BETA_PASSWORD`
  im Ordner `server/`) und gehört nicht ins Repo; ein Deploy lässt es unverändert.
  Ebenso der Admin-Schlüssel für die Übersichten `/stats`, `/errors` und `/feedback` (`npx wrangler secret put ADMIN_KEY`);
  ohne ihn sind sie gesperrt. Online-Tische überstehen ein Deploy: Server-Tische speichern ihren
  Stand im Tisch-Objekt, auch schon im Warteraum, bei Weiterleitungs-Tischen wartet der Server 2 Minuten auf den Gastgeber, und die
  Apps verbinden sich von selbst neu.
- **Datenschutz und Kontolöschung** (`server/legal.ts`, ohne Beta-Passwort erreichbar): `/datenschutz` und `/konto-loeschen`, beides verlangt
  Google Play. Die App verlinkt sie unter Einstellungen → Datenschutz und löscht dort auch selbst (`/liga/konto-loeschen`, `deleteAccount` in
  `server/league.ts`). Geleert wird jede Tabelle der Kontendatenbank mit einer Spalte `account`; andere Spalten mit Konto-Nummern und andere
  Speicher brauchen einen eigenen Eintrag. Wer Neues über Spieler speichert, ergänzt die Erklärung. Name, Anschrift, E-Mail und Aufsichtsbehörde
  stehen nicht im Repo, sondern als Worker-Secrets `OPERATOR_NAME`, `OPERATOR_ADDRESS`, `OPERATOR_EMAIL` und `OPERATOR_AUTHORITY`.
- **Begrenzung:** `[[ratelimits]]` in `server/wrangler.toml` (je IP-Adresse und Minute: 120 Anfragen für
  Tische, Fehlerberichte, Liga und Push, 10 für Anmeldungen, neue Konten sowie Meldungen und Wünsche).
- **Fehler und Wünsche der Spieler:** Zahnrad → „Hilfe und mehr“ → „Fehler oder Wunsch melden“ in jedem Spiel (`src/feedback.ts`,
  `components/Feedback.tsx`), auch nach einem Absturz. Bei Doppelkopf lässt sich das laufende Spiel als Spielcode beilegen.
  Der Server sammelt alles in `server/feedback.ts`; lesen, abhaken und löschen unter `/feedback` mit dem Admin-Schlüssel.
  Solange das Secret `BETA_PASSWORD` gesetzt ist, gibt es keine Grenze, danach je Spieler (Gerät oder Konto) 5 am Tag und 15 in der
  Woche, zusammen gezählt.
