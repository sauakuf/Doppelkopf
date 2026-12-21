/**
 * Übungsaufgaben: kurze Lagen aus dem Normalspiel (Karo ist Trumpf) mit der Frage „Welche Karte?“.
 * `best` sind die richtigen Antworten (Kartenbilder ohne Exemplar), `ok` vertretbare.
 * Nachgerechnet mit dem Computer „Meister“ (Profi): `npx vite-node scripts/puzzle-check.ts` erzeugt zu jeder
 * Aufgabe passende ganze Spielstände und bewertet die gezeigten Karten mit seiner Vorausschau.
 */
export interface Puzzle {
  title: string;
  situation: string;
  /** Bereits gelegte Karten in diesem Stich: wer, Karte. */
  trick: [string, string][];
  hand: string[];
  best: string[];
  ok?: string[];
  explain: string;
}

export const PUZZLES: Puzzle[] = [
  {
    title: 'Der sichere Stich des Partners',
    situation: 'Dein Partner hat Re angesagt. Pik wird ausgespielt, dein Partner sticht mit der Kreuz Dame. Du sitzt hinten und hast kein Pik.',
    trick: [
      ['Gegner', 'pik-A-1'],
      ['Partner (Re)', 'kreuz-D-2'],
      ['Gegner', 'pik-9-1'],
    ],
    hand: ['herz-10-1', 'pik-D-1', 'karo-B-1', 'kreuz-A-1', 'kreuz-10-1', 'herz-9-1'],
    best: ['kreuz-A', 'kreuz-10'],
    ok: ['herz-9'],
    explain: 'Nach dir kommt niemand mehr, der Stich gehört sicher deinem Partner. Also nicht drüberstechen, sondern schmieren. Hier gibt es zwei gleich gute Wege, der Meister rechnet sie fast gleich: Das Kreuz Ass bringt sofort 11 Augen. Die Kreuz 10 bringt 10 Augen, und du behältst das Ass, das später selbst einen Kreuz-Stich holen kann. Deine Trümpfe brauchst du noch.',
  },
  {
    title: 'Abstechen, aber hoch genug',
    situation: 'Kreuz ist schon einmal gelaufen. Jetzt spielt ein Gegner Kreuz Ass aus, dein Partner bedient. Du hast kein Kreuz mehr. Hinter dir sitzt noch ein Gegner, der beim ersten Kreuz schon nicht bedient hat, also auch frei ist. Beide Füchse sind noch im Spiel.',
    trick: [
      ['Gegner', 'kreuz-A-1'],
      ['Partner', 'kreuz-9-1'],
    ],
    hand: ['karo-9-1', 'karo-K-1', 'karo-B-1', 'herz-D-1', 'pik-A-1', 'herz-K-1'],
    best: ['herz-D', 'karo-B'],
    ok: ['herz-K'],
    explain: 'Der Gegner hinter dir ist frei und sticht über, wenn er kann. Mit Karo 9 oder König geht er einfach mit dem Fuchs drüber, bekommt das Ass und bringt seinen Fuchs nach Hause. Karo Bube und Herz Dame halten fast immer, der Meister rechnet beide etwa gleich gut: Der Bube spart dir die Dame für später, die Dame ist noch ein Stück sicherer. Gar nicht zu stechen und den Herz König abzuwerfen ist auch nicht schlimm, kostet aber die Augen im Stich.',
  },
  {
    title: 'Erster Kreuz-Durchgang: Fuchs oder Neun?',
    situation: 'Ein Gegner spielt im ersten Kreuz-Durchgang das Kreuz Ass aus, dein Partner bedient. Du hast kein Kreuz. Bisher hat niemand Kreuz abgeworfen, und hinter dir sitzt noch ein Gegner.',
    trick: [
      ['Gegner', 'kreuz-A-1'],
      ['Partner', 'kreuz-9-1'],
    ],
    hand: ['karo-A-1', 'karo-9-1', 'karo-B-1', 'herz-D-1', 'pik-A-1', 'herz-K-1'],
    best: ['karo-A', 'karo-9'],
    ok: ['karo-B', 'herz-D'],
    explain: 'Hier ist nicht klar, was besser ist. Für den Fuchs spricht: Im ersten Kreuz-Durchgang muss der Gegner hinter dir fast immer noch bedienen und kann nicht überstechen. Dann holt dein Fuchs das Ass mit 11 Augen plus seine eigenen 11 nach Hause, und du bist ihn los. Für die Karo 9 spricht: Sie gewinnt den Stich genauso, und hat der Gegner doch kein Kreuz mehr, verlierst du nur eine Neun statt des Fuchses und eines Sonderpunkts. Der Meister rechnet den Fuchs etwas besser, legt aber selbst lieber die Neun. Bube oder Dame gewinnen auch, kosten dich aber einen hohen Trumpf.',
  },
  {
    title: 'Den Fuchs nicht verschenken',
    situation: 'Dein Partner spielt Karo Dame aus, der erste Gegner gibt eine Karo 9. Hinter dir sitzt noch ein Gegner, von dem du nicht weißt, was er hat.',
    trick: [
      ['Partner', 'karo-D-1'],
      ['Gegner', 'karo-9-2'],
    ],
    hand: ['karo-A-1', 'karo-K-1', 'pik-B-1', 'herz-10-1', 'kreuz-K-1', 'pik-9-1'],
    best: ['karo-K'],
    ok: ['pik-B'],
    explain: 'Trumpf muss bedient werden. Der Fuchs wäre hier riskant: Hat der Gegner hinter dir eine höhere Dame oder die Dulle, ist er weg und zählt für die Gegner. Dein Pik Bube kann den Stich auch nicht mehr retten, er ist kleiner als die Dame. Also gib den König: Er bringt deinem Partner 4 Augen, und den Buben hebst du auf, weil er später noch einen Stich holen kann.',
  },
  {
    title: 'Den Fuchs sicher nach Hause bringen',
    situation: 'Du sitzt als Letzter. Ein Gegner spielt Karo 9, dein Partner legt Karo 10, der zweite Gegner Karo König.',
    trick: [
      ['Gegner', 'karo-9-1'],
      ['Partner', 'karo-10-1'],
      ['Gegner', 'karo-K-2'],
    ],
    hand: ['karo-A-1', 'kreuz-B-1', 'herz-D-1', 'pik-K-1', 'herz-9-1'],
    best: ['karo-A'],
    explain: 'Als Letzter kann dir niemand mehr dazwischenkommen. Der Fuchs gewinnt den Stich selbst und ist in Sicherheit. Später wäre er ein leichtes Opfer.',
  },
  {
    title: 'Das erste Ausspiel',
    situation: 'Du kommst im ersten Stich raus. Wer mit wem spielt, weißt du noch nicht.',
    trick: [],
    hand: ['kreuz-A-1', 'kreuz-K-1', 'pik-10-1', 'herz-9-1', 'karo-9-1', 'pik-B-1', 'herz-D-1'],
    best: ['kreuz-A'],
    explain: 'Ein Fehl-Ass im ersten Durchgang seiner Farbe geht meistens durch: Kreuz hat acht Karten, da ist selten schon jemand blank. Trumpf auszuspielen hilft dagegen meist der Partei mit den stärkeren Trümpfen.',
  },
  {
    title: 'Herz im zweiten Durchgang',
    situation: 'Herz ist schon einmal gelaufen. Du kommst raus.',
    trick: [],
    hand: ['herz-A-2', 'kreuz-A-1', 'pik-9-1', 'karo-K-1'],
    best: ['kreuz-A'],
    explain: 'Herz hat nur sechs Karten (die Herz 10 ist Trumpf). Nach einem Durchgang ist fast immer jemand frei und sticht dein Ass ab. Das Kreuz Ass dagegen ist noch in seinem ersten Durchgang.',
  },
  {
    title: 'Pik bedienen',
    situation: 'Ein Gegner spielt Pik König aus.',
    trick: [['Gegner', 'pik-K-1']],
    hand: ['pik-D-1', 'pik-9-1', 'herz-10-1'],
    best: ['pik-9'],
    explain: 'Wer die ausgespielte Farbe hat, muss sie bedienen. Die Pik Dame zählt aber nicht zu Pik, sie ist Trumpf. Deine einzige Pik-Karte ist die Neun.',
  },
  {
    title: 'Wenig Augen in einen verlorenen Stich',
    situation: 'Ein Gegner spielt die Dulle (Herz 10) aus, dein Partner gibt eine Karo 9. Die zweite Dulle ist schon gespielt.',
    trick: [
      ['Gegner', 'herz-10-1'],
      ['Partner', 'karo-9-1'],
    ],
    hand: ['karo-K-1', 'karo-10-1', 'pik-B-1', 'kreuz-D-1', 'pik-A-1'],
    best: ['karo-K', 'pik-B'],
    explain: 'Den Stich kann niemand mehr holen. Dann gib wenig Augen und behalte deine starken Trümpfe. Bube (2 Augen) und König (4 Augen) sind beide gut: Der Bube spart 2 Augen, der König lässt dir den höheren Trumpf für einen späteren Stich. Die Zehn verschenkt 10 Augen, und die Kreuz Dame wäre verschwendet.',
  },
];

/** Kartenbild ohne Exemplar, z. B. "kreuz-A". */
export const face = (id: string) => id.split('-').slice(0, 2).join('-');
