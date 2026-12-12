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
- `bot.ts` – `randomBotAction`: zufällig, aber regelkonform (Tests, Platzhalter-Computergegner)

## Regeln (`RuleSet`, Standard ISkO)

| Regel | Standard | Möglichkeiten |
| --- | --- | --- |
| `scoring` | Seeger-Fabian | `einfach` (nur Spielwert) |
| `ramsch` | aus | Ramsch, wenn alle passen; `ramschJungfrau`, `ramschDurchmarsch` (beide an) |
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

Noch offen: Schieberamsch, Bauernskat (2 Spieler), bessere Computergegner.
