# Skat-Spiellogik (`@doppelkopf/skat-engine`)

Reines TypeScript ohne Laufzeitabhängigkeiten, gleiches Muster wie `@doppelkopf/engine`: Zustand plus reine
Funktionen (`createGame`, `applyAction`, `legalPlays` …), jede Aktion liefert einen neuen Zustand, unerlaubte
Aktionen werfen `IllegalActionError`. Standard sind die Regeln der Internationalen Skatordnung (ISkO),
Hausregeln sind einzeln schaltbar.

- `cards.ts` – 32 Karten (französisches Blatt), Augen, Karten-IDs (`kreuz-B`)
- `rules.ts` – Grundwerte, Reizwerte (18 … 264), Trumpffolgen, Stichgewinner, Bedienpflicht, Spitzen, Handsortierung
- `game.ts` – Spielablauf: Reizen (Mittelhand sagt Vorhand, Hinterhand sagt dem Gewinner; nach zweimal Passe
  darf Vorhand selbst spielen), Skat aufnehmen oder Hand, Drücken, Ansage (Farbe, Grand, Null; Hand, Schneider,
  Schwarz, Ouvert), Kontra/Re, Stiche. Null endet beim ersten Stich des Alleinspielers.
- `scoring.ts` – Abrechnung: Spitzen mit/ohne, Gewinnstufen, Überreizt (kleinstes Vielfaches des Grundwerts),
  verlorene Spiele doppelt, Seeger-Fabian (±50, 40 bzw. 30 je Gegenspieler) oder einfache Wertung, Ramsch
  (Jungfrau, Durchmarsch, Skat an den letzten Stich), Kontra/Re- und Bock-Faktor, Bockrunden-Ereignisse
- `report.ts` – Spielbericht (JSON), exakt nachspielbar mit `replayReport`
- `session.ts` – Spielrunde mit 1–4 Menschen (Computer füllen auf 3 auf, bei 4 setzt der Geber aus),
  Bockrunden nacheinander oder gleichzeitig, Ramschrunde nach einer Bockrunde
- `bauernskat.ts` – Bauernskat (Offiziersskat, Skat zu zweit): je 8 Stapel aus verdeckter und offener Karte,
  Vorhand sieht vor der Ansage 4 offene Karten und sagt Farbe oder Grand an, gespielt wird nur offen, freigespielte
  Karten werden nach dem Stich aufgedeckt. Optionen (`BauernRules`): Passen (dann sagt der Geber an), Ramsch wenn
  beide passen, Nullspiel (23), Kontra/Re (an), Wertung nach Spielwert ((Spitzen + 1) × Grundwert, Schneider ×2,
  Schwarz ×4, verloren doppelt) oder einfach (2/3/4, 60:60 je 1). Eigener Spielbericht und Zufallsbot.
- `skat-bot.ts` – Computergegner `skatBotAction(state, seat, level, rng)`: `random`, `leicht` (Faustregeln:
  Handbewertung fürs Reizen, Drücken von blanken Zehnen und kurzen Farben, Trumpf ziehen, schmieren), `geuebt`, `mittel`
  und `schwer` (Kartenspiel mit 1, 16 bzw. 48 Stichproben passend zum Tischwissen, `schwer` rechnet das Endspiel genau).
- `skat-pro.ts` – der stärkste Computer `profi` („Großmeister“) für normales Skat: reizt, drückt und sagt an nach
  gelernter Gewinnchance, löst angenommene Verteilungen ab der ersten Karte und bevorzugt solche, die zum Reizen der
  anderen passen. Ramsch und Skat zu fünft spielt er wie `schwer`. Messung (`bench/duplicate.ts`, 1.500 Spiele,
  Seeger-Fabian): je Spiel 10,1 ± 2,2 Punkte mehr als `schwer`, verglichen mit dem Schnitt der Mitspieler (Kneipenregeln:
  12,3 ± 2,9).
- `skat-eval.ts` – Gewinnchance eines Blatts vor der ersten Karte: `outcome` (Spielart und Gedrücktes bekannt),
  `plansFor` (bestes Drücken je Spielart), `forecast` (nur zehn Karten, über viele mögliche Skats). Die Netze in
  `skat-net.ts` sind aus rund 110.000 Computerspielen gelernt (`bench/eval-data.ts`, `bench/eval-train.py`).
- `skat-solver.ts` – schneller Löser für offene Karten (Bitmasken, Farbspiel, Grand und Null, drei bis fünf Spieler);
  `skat-dd.ts` ist die Hülle für Kartenobjekte.
- `bot.ts` – `randomBotAction`: zufällig, aber regelkonform (Tests, Platzhalter-Computergegner)

## Regeln (`RuleSet`, Standard ISkO)

| Regel | Standard | Möglichkeiten |
| --- | --- | --- |
| `scoring` | Seeger-Fabian | `einfach` (nur Spielwert) |
| `ramsch` | aus | Ramsch, wenn alle passen; `ramschJungfrau`, `ramschDurchmarsch` (beide an) |
| `schieberamsch` | aus | reihum ab Vorhand Skat aufnehmen und zwei Karten weiterschieben (jedes Schieben verdoppelt) oder ungesehen weitergeben; `schiebenBuben` (aus): Buben dürfen mitgeschoben werden |
| `partner` | aus | nur `fuenf-alle-spielen`: Der Alleinspieler darf bei Farbspiel und Grand (nicht Hand) nach dem Drücken ein fremdes Nebenfarben-Ass rufen (`Declaration.ruf`). Der Besitzer ist heimlich Partner, bis das Ass fällt (`knownPartner`). Augen und Stiche zählen zusammen, Spitzen nur beim Alleinspieler; der Partner bekommt die halben Punkte, die drei Gegner je 30 |
| `soloWinAt`, `partnerWinAt` | 61, 91 | nur `fuenf-alle-spielen`: Augen (von 180), ab denen man allein bzw. mit Partner gewinnt (`winAtOf`, Bereich `WIN_AT_RANGE`). Fehlen sie (alte Spielstände), gilt 91 |
| `kontra` | aus | `kontraWho`: `gereizt` (nur wer 18 gereizt hat) oder `alle`; `kontraUntil`: `erste-karte` oder `eigene-karte`; `kontraMax`: `re` oder `hirsch` (mit Bock/Supra ×8 und Hirsch/Zippe ×16) |
| `bock` | aus | Auslöser einzeln: verlorenes Kontra-Spiel, Re, 60:60, Schneider, Schwarz, Grand Hand, überreizt; `bockStacking` nacheinander oder gleichzeitig; `ramschAfterBock` |

Vorlagen: `ISKO_RULES` (= `DEFAULT_RULES`) und `KNEIPE_RULES` (Ramsch, Kontra/Re, Bockrunden).

```ts
import { createGame, dealCards, defaultConfig, applyAction } from '@doppelkopf/skat-engine';

const { hands, skat } = dealCards(123);
let game = createGame(defaultConfig(2), hands, skat); // Geber 2: Vorhand 0, Mittelhand 1, Hinterhand 2
game = applyAction(game, { type: 'bid', seat: 1, value: 18 });
game = applyAction(game, { type: 'hold', seat: 0 });
// ...
```

```sh
npm test -w @doppelkopf/skat-engine
```

Noch offen: Harlekin- und Admiralsskat (bei Bedarf).

## Computer für Bauernskat

`bauernBotAction(state, seat, level, rng)` kennt nur die offenen Karten und was gespielt ist, auch die eigenen verdeckten Karten nicht.
`leicht` und `mittel` spielen nach Faustregeln (`bauern-bot.ts`). `schwer` und `profi` (`bauern-pro.ts`) verteilen die verdeckten Karten
20- bzw. 60-mal, spielen sie aus und rechnen das Endspiel genau, Profi schon ab der Spielmitte (`bauern-sim.ts`: Bitmasken und
Alpha-Beta-Löser). Spielart, Null, Ramsch und Kontra entscheiden sie genauso. Stellschrauben: `BAUERN_TUNING`.

Messung mit `scripts/bauern-arena.ts` (jedes Blatt mit getauschten Plätzen, Seeger-Fabian, je 120 frische Blätter): Schwer gegen Mittel
+51,8 ± 4,9 Punkte je Spiel (77 % gewonnen), Profi gegen Schwer +16,1 ± 4,8 (62 % gewonnen).

## Skat zu fünft: Messung

`scripts/skat-fuenf-sim.ts` lässt fünf Computer (Könner) gegeneinander spielen, alle spielen mit, je 9 Karten:

| Fassung | Spiele | alle passen | Alleinspieler gewinnt |
| --- | --- | --- | --- |
| allein, ab 61 Augen (Standard) | 12.400 | 16 % | 86 % |
| allein, ab 91 Augen | 12.400 | 16 % | 66 % |
| mit Partner, ab 91 Augen (Standard) | 11.600 | 5 % | 86 % |
| zum Vergleich: normales Skat zu dritt | 12.000 | 13 % | 85 % |

Die Regler in der App rechnen mit den gleichen Spielen (`packages/web/src/games/skat/win-limit-data.ts`). Die
Computer reizen unabhängig von der eingestellten Grenze gleich mutig. Gegen echte Läufe mit Grenze 80 und 91 lagen
die Regler höchstens 1 Prozentpunkt und 2 Punkte je Spiel daneben.

Abstände der Stufen (`bench/five-duplicate.ts`, Turnierregeln, gleiche Karten, Plätze getauscht): Punkte je Spiel, die
eine Stufe vor der nächstschwächeren liegt, im Vergleich zum Schnitt der anderen am Tisch.

| Stufe | Geber setzt aus | alle spielen | mit Partner |
| --- | --- | --- | --- |
| `geuebt` vor `leicht` | 2,7 ± 0,7 | 2,3 ± 0,5 | 3,2 ± 0,6 |
| `mittel` vor `geuebt` | 4,1 ± 1,1 | 1,4 ± 0,8 | 1,9 ± 1,0 |
| `schwer` vor `mittel` | 2,7 ± 2,0 | 5,6 ± 1,2 | 7,2 ± 1,4 |
| `profi` vor `schwer` | 5,0 ± 2,5 | 5,0 ± 2,8 | 8,3 ± 3,4 |

`profi` wurde dabei mit verringerter Rechenzeit gemessen (60.000 Suchknoten, höchstens 20.000 je Frage). `geuebt` nimmt zu
fünft vier Stichproben. `schwer` reizt, drückt und sagt an wie `profi`, reizt aber erst ab einem Vorsprung an erwarteten
Punkten (`carefulPass`); ohne ihn läge er fast gleichauf mit `profi`.
