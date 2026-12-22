# Schafkopf-Spiellogik (`@doppelkopf/schafkopf-engine`)

Reines TypeScript, gleiches Muster wie `@doppelkopf/skat-engine` (von dort kommen die Karten): Zustand plus reine Funktionen
(`createGame`, `applyAction`, `legalPlays` …). Vier Spieler, 32 Karten. Farben heißen intern wie im französischen Blatt
(Kreuz = Eichel, Pik = Gras, Karo = Schellen), `D` ist der Ober, `B` der Unter.

- `rules.ts` – Trumpffolgen, Stichgewinner, erlaubte Ansagen und Karten, Regeln fürs gerufene Ass
- `game.ts` – Ablauf: eine Ansagerunde ab dem Ausspieler, Kontra/Re, Stiche
- `scoring.ts` – Abrechnung und Ramsch
- `session.ts` – Spielrunde: Geberwechsel, Stand, Weiterspielen
- `sim.ts`, `bot.ts` – schnelle Probespiele und Computergegner

## Regeln

- **Ansagen:** Jeder ist einmal dran und nennt sein Spiel offen; wer später kommt, muss höher gehen. Rang: Rufspiel < Geier < Wenz
  < Solo < Geier Tout < Wenz Tout < Solo Tout. (Am echten Tisch sagt man oft erst nur „ich spiele“.)
- **Gerufenes Ass:** muss fallen, wenn die Farbe angespielt wird; vorher nicht abwerfen; davonlaufen ab vier Karten der Farbe.
- **Kontra:** Gegner vor ihrer ersten Karte. **Re:** Spieler oder Partner, bis sie danach selbst wieder legen.
- **Tarif:** Rufspiel 10, Wenz und Solo 50 (oder 20), je 10 für Schneider, Schwarz und jeden Laufenden (ab 3, Wenz und Geier ab 2).
  Tout doppelt ohne Schneider und Schwarz, Sie (alle Ober und Unter im Solo) vierfach.
- **Hausregeln (`RuleSet`):** `geier` (aus), `allPass` (neu geben oder Ramsch), `kontra` (an), `soloValue` (50).
  Eingepasste Spiele zählen als Spiel der Runde, der nächste gibt.

## Computer

`schafkopfBotAction(state, seat, level, rng)` kennt nur die eigene Hand und was am Tisch offen ist. Die fremden Karten werden passend
dazu verteilt und nach Faustregeln ausgespielt: `leicht` eine Verteilung, `mittel` 16, `schwer` 160 und die letzten drei Stiche genau.
Gemessen in Duplikatspielen bei gleicher Ansage (zwei gegen zwei, Punkte je Spieler und Spiel, Tarif 10/50): mittel gegen leicht
+4,1 ± 0,6, schwer gegen mittel +3,3 ± 1,5 und +2,1 ± 1,6 (zwei Messreihen).
