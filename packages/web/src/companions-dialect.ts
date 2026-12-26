import type { Companion } from './companions';

/**
 * Begleitfiguren mit Dialekt. Die Lektionen selbst bleiben auf Hochdeutsch, damit die Regeln klar
 * sind; die Figuren begrüßen, kommentieren jede Seite in ihrer Mundart und feuern in den Übungsspielen an.
 */
export const DIALECT_COMPANIONS: readonly Companion[] = [
  {
    id: 'marie',
    name: 'Kölsche Marie',
    dialect: 'Kölsch',
    tagline: 'Funkenmariechen im Ruhestand. Spielt Doppelkopp im Brauhaus und findet alles halb so wild.',
    hello: 'Hallo, Jeckche! Setz dich bei mir, mer spille jetz Doppelkopp. Dat es janz einfach, wirste sinn.',
    voice: { pitch: 1.15, rate: 1.05, gender: 'w' },
    asides: {
      blatt: 'Zwölf Kaate kriss do, un jede Kaat jitt et zweimol. Dröm heiß dat Spill jo och Doppelkopp.',
      punkte: 'Zälle muss mer künne: 240 Punkte sin em Spill, un Re bruch 121 dovun.',
      truempfe: 'De Dulle, de Herz Zehn, es dä jrößte Trumpf. Ävver passop: De zweite Dulle stich de eetste!',
      fehl: 'Wenn de en Farv nit mieh häs, darfste stäche. Dat es de janze Kunst, jläuv et mer.',
      stich: 'Wer de höchste Kaat lääsch, kritt dä Stich. Su einfach es dat.',
      partner: 'Wer met wäm spillt, weiß mer am Aanfang nit. Dat es wie em Karneval: Alles es verkleidt.',
      abrechnung: 'Re oder Kontra sage mäht et dubbelt spannend. Ävver nur, wenn de jod Kaate häs!',
      sonder: 'Dä Fuchs, dat es et Karo Ass. Fängste dä vum Jäjner, jitt et ene Extrapunkt. Fein!',
      spiel1: 'Jetz spille mer ens. Ich luur dir üvver de Scholder.',
      spiel2: 'Jetz weed et eäns. Zeich ens, wat de jeliert häs!',
      vorbehalt: 'Häste jet Besonderes op de Hand? Dann sag et, ih dat et loss jeiht!',
      hochzeit: 'Zwei Kreuz Dame un keiner zom Danze? Dann weed ens jehierod!',
      armut: 'Kei Trumpf? Nit kriesche, Jeckche. Irjendeiner nimmp dich schon met.',
      solo: 'Allein jäjen drei, dat es jet för Moodije. Ävver et zällt och dreifach!',
      schweine: 'Zwei Karo Ass un du bes dä Künning am Desch. Do luurt sujar de Dulle!',
      fertig: 'Dat häste prima jemaht! Jetz bes de ene richtije Doppelkopp-Spiller.',
    },
    svg: `<ellipse cx="110" cy="208" rx="68" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M58 205 C60 152 82 130 110 130 C138 130 160 152 162 205Z" fill="#c8312b"/>
      <path d="M96 132 L110 160 L124 132Z" fill="#f8f2e6"/>
      <path d="M78 150 L78 205 M142 150 L142 205" stroke="#f8f2e6" stroke-width="5"/>
      <circle cx="110" cy="172" r="4" fill="#d8b46a"/><circle cx="110" cy="188" r="4" fill="#d8b46a"/>
      <path d="M70 80 C62 118 70 140 84 136 C78 112 78 94 82 80Z M150 80 C158 118 150 140 136 136 C142 112 142 94 138 80Z" fill="#e3b54a"/>
      <ellipse cx="110" cy="92" rx="33" ry="38" fill="#f3d0b0"/>
      <path d="M78 86 C74 60 146 60 142 86 C136 70 122 66 110 68 C98 66 84 70 78 86Z" fill="#e3b54a"/>
      <path d="M70 62 C80 40 140 40 150 62 C140 56 80 56 70 62Z" fill="#c8312b" stroke="#f8f2e6" stroke-width="3"/>
      <path d="M150 60 C160 52 166 40 162 30" stroke="#f8f2e6" stroke-width="4" fill="none" stroke-linecap="round"/>
      <circle cx="98" cy="92" r="4" fill="#2a2318"/><circle cx="122" cy="92" r="4" fill="#2a2318"/>
      <circle cx="90" cy="106" r="6" fill="#e9a28a" opacity=".7"/><circle cx="130" cy="106" r="6" fill="#e9a28a" opacity=".7"/>
      <path d="M98 110 q12 12 24 0 Z" fill="#8a3a2a"/>
      <rect x="150" y="128" width="14" height="38" rx="2" fill="#f2d27a" stroke="#c9b99a" stroke-width="2"/>
      <rect x="150" y="124" width="14" height="8" rx="2" fill="#fffaf0"/>
      <ellipse cx="148" cy="160" rx="9" ry="8" fill="#f3d0b0"/>`,
  },
  {
    id: 'frauke',
    name: 'Tante Frauke',
    dialect: 'Plattdeutsch',
    tagline: 'Aus Ostfriesland, immer mit Tee und Friesennerz. Sagt wenig, aber jedes Wort sitzt.',
    hello: 'Moin! Ik bün Frauke. Kumm man rin un sett di dal, wi speelt nu Doppelkopp. Dat is gor nich so swoor.',
    voice: { pitch: 0.95, rate: 0.9, gender: 'w' },
    asides: {
      blatt: 'Twalf Korten kriggst du, un jede Kort gifft dat twee Mol. Doröm heet dat ja Doppelkopp.',
      punkte: 'Tellen muttst du könen: 240 Punkten sünd in’t Spill, un Re bruukt 121 dorvun.',
      truempfe: 'De Dulle, de Herz Teihn, is de gröttste Trumpf. Man pass op: De tweete Dulle stickt de eerste!',
      fehl: 'Hest du een Farv nich mehr, denn dröffst du steken. Dat is de ganze Kunst.',
      stich: 'Well de hööchste Kort leggt, kriggt den Stich. So eenfach is dat.',
      partner: 'Well mit wen speelt, weet man to Anfang nich. Dat maakt dat ja so spannend.',
      abrechnung: 'Re oder Kontra seggen maakt dat dubbelt spannend. Man blots mit goode Korten!',
      sonder: 'De Voss, dat is dat Karo Ass. Fangst du em vun de Gegners, gifft dat een Extrapunkt. Fein!',
      spiel1: 'Nu speelt wi mol. Ik kiek di över de Schuller.',
      spiel2: 'Nu warrt dat eernst. Wies mol, wat du lehrt hest!',
      vorbehalt: 'Hest du wat Besünners? Denn segg dat, ehrder dat losgeiht!',
      hochzeit: 'Twee Krüüz Daams un keen Partner? Denn warrt nu Hochtiet fiert!',
      armut: 'Keen Trumpf? Nich blarren, een nimmt di al mit.',
      solo: 'Alleen gegen dree, dat is wat för Modige. Man dat tellt ok dreefach!',
      schweine: 'Twee Karo Ass, un du büst de Baas an’n Disch. Dor kiekt sogor de Dulle!',
      fertig: 'Dat hest du goot maakt! Nu kannst du Doppelkopp, dor kannst du stolt op ween.',
    },
    svg: `<ellipse cx="110" cy="208" rx="68" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M56 205 C58 150 80 128 110 128 C140 128 162 150 164 205Z" fill="#f2c230"/>
      <path d="M110 134 L110 205" stroke="#c99a18" stroke-width="3"/>
      <circle cx="102" cy="160" r="3" fill="#c99a18"/><circle cx="102" cy="180" r="3" fill="#c99a18"/>
      <path d="M78 82 C72 114 80 128 90 124 C86 108 86 94 88 84Z M142 82 C148 114 140 128 130 124 C134 108 134 94 132 84Z" fill="#cfcac2"/>
      <ellipse cx="110" cy="94" rx="32" ry="37" fill="#f1c9a5"/>
      <path d="M62 74 C70 30 150 30 158 74 C146 70 132 62 110 62 C88 62 74 70 62 74Z" fill="#f2c230" stroke="#c99a18" stroke-width="2"/>
      <path d="M58 76 C80 66 140 66 162 76" stroke="#c99a18" stroke-width="3" fill="none"/>
      <path d="M94 92 q5 -4 10 0 M116 92 q5 -4 10 0" stroke="#2a2318" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M90 82 l12 -2 M118 80 l12 2" stroke="#8a8f99" stroke-width="2"/>
      <circle cx="90" cy="106" r="5" fill="#e9a28a" opacity=".6"/><circle cx="130" cy="106" r="5" fill="#e9a28a" opacity=".6"/>
      <path d="M102 112 q8 4 16 0" stroke="#8a4a3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M140 150 h28 v6 c0 12 -6 18 -14 18 c-8 0 -14 -6 -14 -18Z" fill="#f8f2e6" stroke="#3a6aa8" stroke-width="2"/>
      <path d="M168 156 c8 0 8 10 0 10" stroke="#3a6aa8" stroke-width="2" fill="none"/>
      <path d="M146 162 c4 -3 8 3 12 0" stroke="#3a6aa8" stroke-width="1.5" fill="none"/>
      <path d="M150 144 c-3 -6 3 -8 0 -14 M158 144 c-3 -6 3 -8 0 -14" stroke="#c9b99a" stroke-width="1.5" fill="none"/>`,
  },
  {
    id: 'jupp',
    name: 'Kumpel Jupp',
    dialect: 'Ruhrpott',
    tagline: 'Ex-Bergmann aus dem Pott. Hat unter Tage Doppelkopp gelernt und sagt, was Sache ist.',
    hello: 'Glück auf! Ich bin der Jupp. Komma bei mich bei, wir spieln getz Doppelkopp. Dat krisse schomma hin.',
    voice: { pitch: 0.75, rate: 1.0, gender: 'm' },
    asides: {
      blatt: 'Zwölf Kaatn krisse, un jede gibbet zweima. Deswegn heißt dat ja Doppelkopp, woll?',
      punkte: 'Zählen musse können: 240 Punkte sind im Spiel, un Re braucht 121 davon.',
      truempfe: 'Die Dulle, die Herz Zehn, is der dickste Trumpf. Aber pass auf: Die zweite Dulle sticht die erste!',
      fehl: 'Wenne ne Farbe nich mehr has, darfsse stechen. Dat is die ganze Kunst.',
      stich: 'Wer die höchste Kaate legt, kricht den Stich. So einfach is dat.',
      partner: 'Wer mit wem spielt, weiß man am Anfang nich. Dat macht dat ja so spannend.',
      abrechnung: 'Re oder Kontra sagen macht dat doppelt spannend. Aber nur mit gute Kaatn, ne!',
      sonder: 'Der Fuchs, dat is dat Karo Ass. Fängse den vonne Gegner, gibbet en Extrapunkt. Sauber!',
      spiel1: 'Getz spieln wa ma. Ich kuck dir übere Schulter.',
      spiel2: 'Getz wird et ernst. Zeich ma, wat de gelernt has!',
      vorbehalt: 'Hasse wat Besonderes auffe Hand? Dann sach et, bevor et losgeht!',
      hochzeit: 'Zwei Kreuz Damen un kein Partner? Dann wird getz geheiratet!',
      armut: 'Kein Trumpf? Nich heulen, irgendeiner nimmt dich schon mit.',
      solo: 'Allein gegen drei, dat is wat für Mutige. Zählt aber auch dreifach, woll?',
      schweine: 'Zwei Karo Ass, un du bis der Chef am Tisch. Da kuckt sogar die Dulle!',
      fertig: 'Dat hasse aber gut gemacht! Getz bisse ne richtige Kanone am Tisch.',
    },
    svg: `<ellipse cx="110" cy="208" rx="70" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M54 205 C56 150 80 128 110 128 C140 128 164 150 166 205Z" fill="#3a4a5c"/>
      <path d="M92 130 L110 150 L128 130" stroke="#f4ebdc" stroke-width="5" fill="none"/>
      <rect x="84" y="166" width="20" height="14" rx="2" fill="#2e3a48"/>
      <ellipse cx="110" cy="96" rx="34" ry="38" fill="#e8b994"/>
      <path d="M70 76 C70 36 150 36 150 76Z" fill="#f4ebdc" stroke="#c9b99a" stroke-width="2"/>
      <path d="M62 78 L158 78" stroke="#c9b99a" stroke-width="6" stroke-linecap="round"/>
      <rect x="100" y="48" width="20" height="16" rx="4" fill="#d8b46a" stroke="#8a5f1c" stroke-width="2"/>
      <circle cx="110" cy="56" r="5" fill="#fff6c8"/>
      <path d="M92 90 l10 0 M118 90 l10 0" stroke="#2a2318" stroke-width="3" stroke-linecap="round"/>
      <circle cx="98" cy="96" r="3.5" fill="#2a2318"/><circle cx="122" cy="96" r="3.5" fill="#2a2318"/>
      <path d="M88 112 C96 104 104 108 110 110 C116 108 124 104 132 112 C124 116 116 114 110 113 C104 114 96 116 88 112Z" fill="#6b5a48"/>
      <path d="M102 120 q8 6 16 0" stroke="#8a4a3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <circle cx="86" cy="106" r="5" fill="#d9907a" opacity=".5"/><circle cx="134" cy="106" r="5" fill="#d9907a" opacity=".5"/>`,
  },
  {
    id: 'vroni',
    name: 'Vroni',
    dialect: 'Bairisch',
    tagline: 'Bedienung im Biergarten mit Brezn in der Hand. Herzlich, schlagfertig und unschlagbar im Kopfrechnen.',
    hello: 'Servus! Hock di her, mia spuin jetz an Doppelkopf. Des is gar ned so schwaar, wirst scho seng.',
    voice: { pitch: 1.1, rate: 1.0, gender: 'w', region: 'AT' },
    asides: {
      blatt: 'Zwölf Kartn kriagst, und a jede gibt’s zwoamoi. Drum hoaßt’s Doppelkopf, gell.',
      punkte: 'Zähln muasst scho kenna: 240 Punkte san im Spui, und Re braucht 121 davo.',
      truempfe: 'De Dulle, de Herz Zehn, is da gräßte Trumpf. Aber obacht: De zwoate Dulle sticht de erste!',
      fehl: 'Wennst a Farb nimmer hast, derfst stecha. Des is de ganze Kunst.',
      stich: 'Wer de höchste Kartn legt, kriagt an Stich. So einfach is des.',
      partner: 'Wer mit wem spuit, woaß ma am Anfang ned. Des macht’s ja so gspannt.',
      abrechnung: 'A Re oder a Kontra macht’s doppelt gspannt. Aber bloß, wennst a guads Blattl hast!',
      sonder: 'Da Fuchs is des Karo Ass. Fangst’n vo de Gegner, gibt’s an Extrapunkt. Sauber!',
      spiel1: 'Jetz spuin ma amoi. I schau da üba d’Schulter.',
      spiel2: 'Jetz werd’s ernst. Zoag amoi, wos’d glernt hast!',
      vorbehalt: 'Hast was Bsonders auf da Hand? Dann sag’s, bevor’s losgeht!',
      hochzeit: 'Zwoa Kreuz Damen und koa Partner? Dann werd jetz gheirat!',
      armut: 'Koan Trumpf? Ned woana, oana nimmt di scho mit.',
      solo: 'Alloa gega drei, des is was für Mutige. Aber es zählt a dreifach!',
      schweine: 'Zwoa Karo Ass, und du bist da Chef am Tisch. Da schaugt sogar de Dulle!',
      fertig: 'Des hast fei guad gmacht! Jetz bist a richtiga Doppelkopf-Spuier.',
    },
    svg: `<ellipse cx="110" cy="208" rx="68" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M58 205 C60 152 82 130 110 130 C138 130 160 152 162 205Z" fill="#f8f2e6"/>
      <path d="M80 150 L140 150 L148 205 L72 205Z" fill="#3d6b5a"/>
      <path d="M90 150 L130 150 L134 205 L86 205Z" fill="#c8312b" opacity=".85"/>
      <path d="M92 156 L128 168 M92 168 L128 156" stroke="#f8f2e6" stroke-width="2"/>
      <path d="M76 84 C66 112 70 146 64 160 M144 84 C154 112 150 146 156 160" stroke="#6b3f22" stroke-width="10" fill="none" stroke-linecap="round"/>
      <circle cx="64" cy="164" r="5" fill="#c8312b"/><circle cx="156" cy="164" r="5" fill="#c8312b"/>
      <ellipse cx="110" cy="92" rx="33" ry="38" fill="#f3d0b0"/>
      <path d="M76 88 C70 54 150 54 144 88 C138 68 124 62 110 64 C96 62 82 68 76 88Z" fill="#6b3f22"/>
      <g transform="translate(138 62)"><circle r="4" fill="#f2c230"/><circle cx="-6" r="4" fill="#f8f2e6"/><circle cx="6" r="4" fill="#f8f2e6"/><circle cy="-6" r="4" fill="#f8f2e6"/><circle cy="6" r="4" fill="#f8f2e6"/></g>
      <circle cx="98" cy="92" r="4" fill="#2a2318"/><circle cx="122" cy="92" r="4" fill="#2a2318"/>
      <circle cx="90" cy="106" r="6" fill="#e9a28a" opacity=".7"/><circle cx="130" cy="106" r="6" fill="#e9a28a" opacity=".7"/>
      <path d="M98 110 q12 12 24 0 Z" fill="#8a3a2a"/>
      <path d="M150 152 C140 128 176 124 172 146 C170 158 156 158 160 144 C164 134 148 138 158 152 C164 160 176 156 176 146" stroke="#a8642a" stroke-width="7" fill="none" stroke-linecap="round"/>
      <ellipse cx="150" cy="166" rx="9" ry="8" fill="#f3d0b0"/>`,
  },
  {
    id: 'ede',
    name: 'Ede',
    dialect: 'Berlinerisch',
    tagline: 'Betreibt einen Späti in Kreuzberg. Große Klappe, großes Herz, Schiebermütze immer auf.',
    hello: 'Na, wat is? Setz dir hin, ick zeig dir dit mit’m Doppelkopp. Is keene Hexerei, wirste sehn.',
    voice: { pitch: 0.9, rate: 1.12, gender: 'm' },
    asides: {
      blatt: 'Zwölf Karten kriegste, und jede jibt’s zweimal. Deswejen heeßt dit ja Doppelkopp.',
      punkte: 'Zählen musste könn: 240 Punkte sind im Spiel, und Re braucht 121 davon.',
      truempfe: 'Die Dulle, die Herz Zehn, is der jrößte Trumpf. Aber uffjepasst: Die zweete Dulle sticht die erste!',
      fehl: 'Wenn de ’ne Farbe nich mehr hast, darfste stechen. Dit is die janze Kunst.',
      stich: 'Wer die höchste Karte lecht, kriegt den Stich. So einfach is dit.',
      partner: 'Wer mit wem spielt, weeß man am Anfang nich. Dit macht’s ja so spannend.',
      abrechnung: 'Re oder Kontra sagen macht’s doppelt spannend. Aber nur mit juten Karten, wa!',
      sonder: 'Der Fuchs, dit is dit Karo Ass. Fängste den vom Jegner, jibt’s ’n Extrapunkt. Dufte!',
      spiel1: 'Jetze spieln wa ma. Ick kiek dir über die Schulter.',
      spiel2: 'Jetze wird’s ernst. Zeich ma, wat de jelernt hast!',
      vorbehalt: 'Haste wat Besondret uff der Hand? Denn sag’s, bevor’t losjeht!',
      hochzeit: 'Zwee Kreuz Damen und keen Partner? Denn wird jetze jeheiratet!',
      armut: 'Keen Trumpf? Nich heulen, eener nimmt dir schon mit.',
      solo: 'Alleene jejen drei, dit is wat für Mutije. Zählt aber ooch dreifach, wa!',
      schweine: 'Zwee Karo Ass, und du bist der Chef am Tisch. Da kiekt sojar die Dulle!',
      fertig: 'Dit haste knorke jemacht! Jetze biste ’n echter Doppelkopp-Profi.',
    },
    svg: `<ellipse cx="110" cy="208" rx="70" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M54 205 C56 150 80 128 110 128 C140 128 164 150 166 205Z" fill="#7a5a3a"/>
      <path d="M82 132 C96 146 124 146 138 132 L140 150 C124 158 96 158 80 150Z" fill="#c8312b"/>
      <path d="M126 150 L134 180" stroke="#c8312b" stroke-width="10" stroke-linecap="round"/>
      <ellipse cx="110" cy="96" rx="34" ry="38" fill="#eec2a0"/>
      <path d="M72 78 C70 50 150 46 152 72 C152 80 72 86 72 78Z" fill="#6b6f78"/>
      <path d="M118 76 C140 74 162 76 166 84 C150 86 130 84 118 82Z" fill="#555962"/>
      <circle cx="98" cy="96" r="4" fill="#2a2318"/><circle cx="122" cy="96" r="3.5" fill="#2a2318"/>
      <path d="M92 88 l12 -2 M116 86 l12 3" stroke="#2a2318" stroke-width="2.5"/>
      <path d="M96 114 q14 10 26 -4" stroke="#8a4a3a" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M84 104 C86 124 98 132 110 132 C122 132 134 124 136 104" stroke="#8a7a6a" stroke-width="1" stroke-dasharray="1 3" fill="none"/>
      <circle cx="88" cy="106" r="5" fill="#d9907a" opacity=".5"/><circle cx="132" cy="106" r="5" fill="#d9907a" opacity=".5"/>
      <g transform="translate(152 150) rotate(-10)">
        <rect x="-16" y="-6" width="32" height="14" rx="3" fill="#f8f2e6" stroke="#c9b99a" stroke-width="2"/>
        <path d="M-12 -2 h24" stroke="#b8432c" stroke-width="5" stroke-linecap="round" stroke-dasharray="6 2"/>
      </g>
      <ellipse cx="140" cy="164" rx="9" ry="8" fill="#eec2a0"/>`,
  },
  {
    id: 'gitte',
    name: 'Tante Gitte',
    dialect: 'Sächsisch',
    tagline: 'Aus Dresden, mit Dauerwelle und Kaffeekanne. Hat für jede Lage einen Spruch und immer Kuchen dabei.',
    hello: 'Nu gugge ma da! Setz disch hin, mir mach’n jetz Doppelkopp. Das is gar ni so schwer, gloob’s mir.',
    voice: { pitch: 1.2, rate: 0.95, gender: 'w' },
    asides: {
      blatt: 'Zwölf Kaartn griechste, un jede gibbts zweimal. Drum heeßt das ja Doppelkopp, nu.',
      punkte: 'Zähln musste gönn: 240 Bunkte sin im Spiel, un Re brauch 121 dorvon.',
      truempfe: 'De Dulle, de Herz Zehn, is dor greeßte Trumpf. Aber obachd: De zweete Dulle sticht de erschte!',
      fehl: 'Wennde ne Farbe ni mehr hast, darfste stechn. Das is de ganze Gunst.',
      stich: 'Wer de heegste Kaarte legt, griecht den Stich. So eefach is das.',
      partner: 'Wer mit wem spielt, weeß mor am Anfang ni. Das macht’s ja so schbannend.',
      abrechnung: 'Re oder Kontra sachn macht’s doppelt schbannend. Aber nur mit guddn Kaartn, gelle!',
      sonder: 'Dor Fuchs, das is ’s Karo Ass. Fängste den vom Geechner, gibbts n Extrapunkt. Brima!',
      spiel1: 'Nu spiel mor ma. Isch guck dor über de Schulter.',
      spiel2: 'Jetz wird’s ernst. Zeich ma, was de gelernt hast!',
      vorbehalt: 'Haste was Besonderes uff dor Hand? Dann sach’s, bevor’s losgeht!',
      hochzeit: 'Zwee Greuz Dam’n un geen Bartner? Dann wird jetz geheirat’!',
      armut: 'Geen Trumpf? Ni heul’n, eener nimmt disch schon mit.',
      solo: 'Alleene geechn drei, das is was für Mutsche. Zählt aber ooch dreifach, nu!',
      schweine: 'Zwee Karo Ass, un du bist dor Chef am Tisch. Da guckt sogar de Dulle!',
      fertig: 'Das haste brima gemacht! Nu gannste Doppelkopp, das is doch was.',
    },
    svg: `<ellipse cx="110" cy="208" rx="68" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M58 205 C60 152 82 130 110 130 C138 130 160 152 162 205Z" fill="#8a5aa0"/>
      <path d="M100 132 L110 205 L120 132Z" fill="#f4ebdc"/>
      <circle cx="94" cy="166" r="3" fill="#f4ebdc"/><circle cx="126" cy="166" r="3" fill="#f4ebdc"/>
      <ellipse cx="110" cy="96" rx="32" ry="36" fill="#f1c9a5"/>
      <g fill="#b9a6c9"><circle cx="80" cy="76" r="12"/><circle cx="92" cy="62" r="13"/><circle cx="110" cy="56" r="14"/><circle cx="128" cy="62" r="13"/><circle cx="140" cy="76" r="12"/><circle cx="78" cy="94" r="9"/><circle cx="142" cy="94" r="9"/></g>
      <circle cx="98" cy="96" r="9" fill="none" stroke="#5a3a6a" stroke-width="2.5"/><circle cx="122" cy="96" r="9" fill="none" stroke="#5a3a6a" stroke-width="2.5"/>
      <path d="M107 96 h6" stroke="#5a3a6a" stroke-width="2.5"/>
      <circle cx="98" cy="96" r="3.5" fill="#2a2318"/><circle cx="122" cy="96" r="3.5" fill="#2a2318"/>
      <circle cx="88" cy="110" r="5" fill="#e9a28a" opacity=".7"/><circle cx="132" cy="110" r="5" fill="#e9a28a" opacity=".7"/>
      <path d="M100 116 q10 8 20 0" stroke="#a33a40" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M146 140 C140 140 138 146 138 152 L140 178 L168 178 L170 152 C170 146 168 140 162 140Z" fill="#f8f2e6" stroke="#3a6aa8" stroke-width="2"/>
      <path d="M170 150 c10 0 12 16 0 18" stroke="#3a6aa8" stroke-width="2.5" fill="none"/>
      <path d="M138 152 L126 144" stroke="#3a6aa8" stroke-width="3" stroke-linecap="round"/>
      <rect x="146" y="134" width="16" height="6" rx="3" fill="#3a6aa8"/>
      <circle cx="154" cy="160" r="4" fill="#3a6aa8"/>`,
  },
  {
    id: 'gottlob',
    name: 'Gottlob',
    dialect: 'Schwäbisch',
    tagline: 'Tüftler aus Stuttgart, macht die Kehrwoche pünktlich und spielt sparsam: Keine Karte wird verschenkt.',
    hello: 'Griaß Gott! I ben dr Gottlob. Hock di na, mir schpielet jetzt Doppelkopf. Des isch gar net so schwär, glaub mr’s.',
    voice: { pitch: 0.85, rate: 0.95, gender: 'm' },
    asides: {
      blatt: 'Zwölf Karta kriagsch, ond jede gibt’s zwoimol. Drom hoißt des Schpiel jo Doppelkopf.',
      punkte: 'Zähla muasch kenna: 240 Punkte send em Schpiel, ond Re brauchd 121 drvo.',
      truempfe: 'D’Dulle, d’Herz Zehn, isch dr gröschte Trumpf. Aber Obacht: D’zwoite Dulle sticht d’erschte!',
      fehl: 'Wenn de a Farb nemme hosch, derfsch stecha. Des isch dia ganze Kunscht.',
      stich: 'Wer d’hechschte Kart legt, kriagt da Stich. So oifach isch des.',
      partner: 'Wer mit wem schpielt, woiß mr am Afang net. Des macht’s jo so schpannend.',
      abrechnung: 'Re oder Kontra saga macht’s doppelt schpannend. Aber bloß mit guade Karta, gell!',
      sonder: 'Dr Fuchs, des isch’s Karo Ass. Fangsch den vom Gegner, gibt’s en Extrapunkt. Des isch fei net schlecht!',
      spiel1: 'Jetzt schpielet mr amol. I guck dr über d’Schulter.',
      spiel2: 'Jetzt wird’s ernscht. Zeig amol, was de glernt hosch!',
      vorbehalt: 'Hosch ebbes Bsonders uf dr Hand? Dann sag’s, bevor’s losgoht!',
      hochzeit: 'Zwoi Kreuz Dama ond koin Partner? Dann wird jetzt gheiratet!',
      armut: 'Koin Trumpf? Net heula, oiner nemmt di scho mit.',
      solo: 'Alloi gega drei, des isch ebbes für Mutige. Aber’s zählt au dreifach!',
      schweine: 'Zwoi Karo Ass, ond du bisch dr Chef am Tisch. Do guckt sogar d’Dulle!',
      fertig: 'Des hosch guad gmacht! Ond koschtet hot’s nix, des isch des Beschte.',
    },
    svg: `<ellipse cx="110" cy="208" rx="68" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M58 205 C60 152 82 130 110 130 C138 130 160 152 162 205Z" fill="#f4ebdc"/>
      <path d="M72 150 C80 138 96 134 102 134 L104 205 L66 205Z M148 150 C140 138 124 134 118 134 L116 205 L154 205Z" fill="#2e4a6a"/>
      <path d="M104 134 L110 146 L116 134" fill="#c8312b"/>
      <circle cx="92" cy="170" r="2.5" fill="#d8b46a"/><circle cx="128" cy="170" r="2.5" fill="#d8b46a"/>
      <ellipse cx="110" cy="94" rx="33" ry="38" fill="#f1c9a5"/>
      <path d="M77 98 C72 80 76 70 84 66 C82 80 82 90 84 100Z M143 98 C148 80 144 70 136 66 C138 80 138 90 136 100Z" fill="#9a9488"/>
      <path d="M90 62 C100 58 120 58 130 62" stroke="#e8b994" stroke-width="3" fill="none" opacity=".7"/>
      <rect x="88" y="86" width="18" height="13" rx="3" fill="none" stroke="#2a2318" stroke-width="2.5"/>
      <rect x="114" y="86" width="18" height="13" rx="3" fill="none" stroke="#2a2318" stroke-width="2.5"/>
      <path d="M106 91 h8" stroke="#2a2318" stroke-width="2.5"/>
      <circle cx="97" cy="93" r="3" fill="#2a2318"/><circle cx="123" cy="93" r="3" fill="#2a2318"/>
      <circle cx="88" cy="108" r="5" fill="#e9a28a" opacity=".6"/><circle cx="132" cy="108" r="5" fill="#e9a28a" opacity=".6"/>
      <path d="M100 114 q10 7 20 0" stroke="#8a4a3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M166 104 L150 186" stroke="#8a5f1c" stroke-width="5" stroke-linecap="round"/>
      <path d="M140 184 L160 184 L166 204 L134 204Z" fill="#d8b46a" stroke="#a8843a" stroke-width="2"/>
      <path d="M140 190 L138 204 M147 190 L146 204 M154 190 L155 204 M160 190 L162 204" stroke="#a8843a" stroke-width="1.5"/>
      <ellipse cx="156" cy="150" rx="9" ry="8" fill="#f1c9a5"/>`,
  },
];
