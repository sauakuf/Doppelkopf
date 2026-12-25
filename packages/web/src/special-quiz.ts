/**
 * Aufgaben „Was meldest du?“ zum Kapitel Sonderspiele im Tutorial. Gerechnet wird mit den Standardregeln.
 * `test/special-quiz.test.ts` prüft mit der Spiellogik, was die Lösungen behaupten (was man melden darf,
 * wann das Superschwein gilt); welche Wahl sich lohnt, zeigt `npx vite-node scripts/special-quiz-check.ts`.
 */
export interface SpecialTask {
  id: 'hochzeit' | 'armut' | 'keine-armut' | 'solo' | 'schweine' | 'superschwein' | 'armut-mitnehmen' | 'armut-rueckgabe';
  title: string;
  situation: string;
  /** Bereits gelegte oder angebotene Karten: wer, Karte. */
  shown?: [string, string][];
  hand: string[];
  options: string[];
  /** Index der richtigen Antwort. */
  best: number;
  explain: string;
}

export const SPECIAL_TASKS: SpecialTask[] = [
  {
    id: 'hochzeit',
    title: 'Beide Kreuz Damen',
    situation: 'Du bist an der Reihe: gesund oder Vorbehalt? Was meldest du?',
    hand: ['kreuz-D-1', 'kreuz-D-2', 'herz-D-1', 'pik-B-1', 'karo-B-1', 'karo-K-1', 'karo-9-1', 'kreuz-10-1', 'kreuz-9-1', 'pik-K-1', 'herz-A-1', 'herz-9-1'],
    options: ['Gesund', 'Hochzeit', 'Armut'],
    best: 1,
    explain: 'Du hast beide Kreuz Damen, darfst also Hochzeit melden und bekommst einen Partner. Mit „Gesund“ würdest du eine stille Hochzeit spielen, allein gegen drei. Dafür ist das Blatt zu schwach: Außer den Kreuz Damen hast du nur eine weitere Dame.',
  },
  {
    id: 'armut',
    title: 'Kaum Trumpf',
    situation: 'So ein Pech, fast nur Fehlfarben. Was meldest du?',
    hand: ['herz-B-1', 'karo-10-1', 'karo-9-1', 'kreuz-A-1', 'kreuz-K-1', 'kreuz-9-1', 'pik-A-1', 'pik-10-1', 'pik-K-1', 'herz-A-1', 'herz-K-1', 'herz-9-1'],
    options: ['Gesund', 'Schmeißen', 'Armut'],
    best: 2,
    explain: 'Du hast nur drei Trümpfe: Herz Bube, Karo 10 und Karo 9. Das ist eine Armut. „Gesund“ wäre erlaubt, aber dann spielst du mit drei schwachen Trümpfen. Schmeißen darfst du nicht, denn dafür bräuchtest du sieben Asse und Zehnen (du hast fünf) oder fünf Neunen (du hast drei).',
  },
  {
    id: 'keine-armut',
    title: 'Vier Trümpfe',
    situation: 'Diesmal hast du vier Trümpfe. Was darfst du melden?',
    hand: ['pik-D-1', 'karo-D-1', 'kreuz-B-1', 'herz-B-1', 'kreuz-10-1', 'kreuz-K-1', 'kreuz-9-1', 'pik-A-1', 'pik-K-1', 'pik-9-1', 'herz-K-1', 'herz-9-1'],
    options: ['Gesund', 'Armut'],
    best: 0,
    explain: 'Bei vier Trümpfen ist es nur dann eine Armut, wenn mindestens einer davon ein Karo Ass, eine Karo 10, ein Karo König oder eine Karo 9 ist. Du hast nur Damen und Buben. Also bleibt „Gesund“, und du hilfst deinem Partner mit deinen vier Trümpfen, so gut es geht.',
  },
  {
    id: 'solo',
    title: 'Fünf Buben',
    situation: 'Du musst kein Pflichtsolo mehr spielen. Trotzdem lohnt sich ein genauer Blick. Was meldest du?',
    hand: ['kreuz-B-1', 'kreuz-B-2', 'pik-B-1', 'pik-B-2', 'herz-B-1', 'kreuz-A-1', 'kreuz-A-2', 'kreuz-K-1', 'pik-A-1', 'pik-A-2', 'pik-K-1', 'herz-A-1'],
    options: ['Gesund', 'Damensolo', 'Bubensolo'],
    best: 2,
    explain: 'Im Bubensolo sind nur die acht Buben Trumpf. Du hast fünf davon, darunter die vier höchsten. Damit ziehst du den anderen die Buben aus der Hand, danach holen deine Asse Stich um Stich. Im Damensolo hättest du keinen einzigen Trumpf, und im Normalspiel nur fünf mittlere.',
  },
  {
    id: 'schweine',
    title: 'Beide Karo Asse',
    situation: 'Ein gutes Blatt mit beiden Karo Assen. Was meldest du?',
    hand: ['karo-A-1', 'karo-A-2', 'herz-10-1', 'pik-D-1', 'karo-D-1', 'kreuz-B-1', 'karo-K-1', 'kreuz-A-1', 'kreuz-9-1', 'pik-10-1', 'pik-9-1', 'herz-K-1'],
    options: ['Gesund', 'Einen Vorbehalt, weil du Schweine hast'],
    best: 0,
    explain: 'Schweine sind kein Vorbehalt. Du sagst „Gesund“, und die anderen merken nichts. Erst wenn du dein erstes Karo Ass legst, erscheint „Schweine!“ am Tisch.',
  },
  {
    id: 'superschwein',
    title: 'Jetzt oder nie',
    situation: 'Ein Gegner spielt sein erstes Karo Ass aus, und am Tisch steht „Schweine!“. Du bist dran und hast beide Karo Zehnen. Was tust du?',
    shown: [['Gegner', 'karo-A-1']],
    hand: ['karo-10-1', 'karo-10-2', 'herz-10-1', 'pik-D-1', 'kreuz-B-1', 'karo-9-1'],
    options: ['Die Dulle legen', 'Die Karo 9 legen und die Zehnen aufheben', 'Eine Karo 10 legen'],
    best: 2,
    explain: 'Die Karo 10 auf das erste Schwein ist das Superschwein: Sie sticht es ab, und auch deine zweite Karo 10 steht jetzt über den Schweinen. Diese Gelegenheit gibt es nur in diesem Stich. Wartest du, bleiben beide Zehnen kleine Trümpfe. Die Dulle hilft nicht, Schweine sind höher.',
  },
  {
    id: 'armut-mitnehmen',
    title: 'Nimmst du mit?',
    situation: 'Ein Mitspieler hat Armut und gibt drei Karten ab. Welche, siehst du noch nicht. Du wirst als Erster gefragt.',
    hand: ['herz-10-1', 'herz-10-2', 'kreuz-D-1', 'pik-D-1', 'pik-D-2', 'herz-D-1', 'kreuz-B-1', 'karo-A-1', 'kreuz-A-1', 'kreuz-9-1', 'pik-9-1', 'herz-K-1'],
    options: ['Mitnehmen', 'Ablehnen'],
    best: 0,
    explain: 'Du hast acht Trümpfe, darunter beide Dullen und vier Damen. Mit den Trümpfen aus der Armut werden es noch mehr, und du wirst schwache Fehlkarten los. Dein Partner hat danach kaum Trumpf, die Stiche musst du also fast allein machen. Mit diesem Blatt kannst du das.',
  },
  {
    id: 'armut-rueckgabe',
    title: 'Welche drei gibst du zurück?',
    situation: 'Du hast mitgenommen und Pik Bube, Karo König und Karo 9 bekommen. Jetzt gibst du drei Karten zurück.',
    shown: [
      ['aus der Armut', 'pik-B-1'],
      ['aus der Armut', 'karo-K-1'],
      ['aus der Armut', 'karo-9-1'],
    ],
    hand: ['herz-10-1', 'herz-10-2', 'kreuz-D-1', 'pik-D-1', 'pik-D-2', 'herz-D-1', 'kreuz-B-1', 'karo-A-1', 'kreuz-A-1', 'kreuz-9-1', 'pik-9-1', 'herz-K-1'],
    options: ['Pik Bube, Karo König und Karo 9', 'Kreuz 9, Pik 9 und Herz König', 'Kreuz Ass, Kreuz 9 und Karo Ass'],
    best: 1,
    explain: 'So hast du kein Pik und kein Herz mehr und darfst beides sofort stechen. In Kreuz bleibt dir nur das Ass, das selbst einen Stich holen kann. Die Trümpfe behältst du: Bei deinem Partner allein würden sie wenig ausrichten.',
  },
];
