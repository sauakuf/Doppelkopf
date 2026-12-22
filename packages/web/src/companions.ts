import { DIALECT_COMPANIONS } from './companions-dialect';
import { pronounce } from './dialect-speech';
import { type Gender, speakLong } from './speech';

/** Stellen im Tutorial, an denen eine Dialekt-Figur einen eigenen Spruch hat. */
export type AsideKey = 'blatt' | 'punkte' | 'truempfe' | 'fehl' | 'stich' | 'partner' | 'abrechnung' | 'sonder' | 'spiel1' | 'spiel2' | 'fertig';

/** Begleitfiguren für das Tutorial. Zeichnungen als SVG (viewBox 0 0 220 220). */
export interface Companion {
  id: string;
  name: string;
  /** Kurzbeschreibung für die Auswahl. */
  tagline: string;
  /** Begrüßung nach der Wahl. */
  hello: string;
  /** Vorlesestimme: Tonhöhe, Tempo, Geschlecht und Land (für die passende Stimme des Geräts). */
  voice: { pitch: number; rate: number; gender: Gender; region?: string };
  svg: string;
  /** Mundart der Figur (nur Dialekt-Figuren). */
  dialect?: string;
  /** Sprüche in Mundart zu den Lektionen und Übungsspielen. */
  asides?: Partial<Record<AsideKey, string>>;
}

const STANDARD_COMPANIONS: readonly Companion[] = [
  {
    id: 'reineke',
    name: 'Reineke, der Fuchs',
    tagline: 'Schlau und verschmitzt. Er ist das Karo Ass und weiß genau, wie oft er gefangen wird.',
    hello: 'Mich fängt man nicht so leicht. Komm, ich zeig dir, wie das Spiel läuft.',
    voice: { pitch: 1.25, rate: 1.08, gender: 'm' },
    svg: `<ellipse cx="110" cy="208" rx="70" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M150 190 C200 180 205 120 175 110 C185 140 170 165 145 170Z" fill="#d9772b"/>
      <path d="M175 110 C190 125 192 140 185 150 C178 135 176 122 175 110Z" fill="#fff6ea"/>
      <path d="M68 205 C62 150 80 120 110 120 C140 120 158 150 152 205Z" fill="#3f5d4a"/>
      <path d="M96 122 L110 160 L124 122Z" fill="#fff6ea"/>
      <path d="M110 150 l9 12 -9 12 -9 -12z" fill="#c8312b"/>
      <circle cx="90" cy="178" r="3" fill="#d8b46a"/><circle cx="90" cy="192" r="3" fill="#d8b46a"/>
      <path d="M60 60 L72 18 L96 52Z" fill="#d9772b"/><path d="M68 52 L73 30 L86 50Z" fill="#5a3213"/>
      <path d="M160 60 L148 18 L124 52Z" fill="#d9772b"/><path d="M152 52 L147 30 L134 50Z" fill="#5a3213"/>
      <path d="M58 62 C58 40 162 40 162 62 C162 92 132 124 110 130 C88 124 58 92 58 62Z" fill="#e5842f"/>
      <path d="M78 92 C90 98 100 104 110 130 C120 104 130 98 142 92 C132 116 120 128 110 130 C100 128 88 116 78 92Z" fill="#fff6ea"/>
      <ellipse cx="88" cy="76" rx="7" ry="8" fill="#2a2318"/><ellipse cx="132" cy="76" rx="7" ry="8" fill="#2a2318"/>
      <circle cx="90" cy="73" r="2.4" fill="#fff"/><circle cx="134" cy="73" r="2.4" fill="#fff"/>
      <path d="M80 64 q8 -6 16 -1" stroke="#5a3213" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M124 63 q8 -5 16 1" stroke="#5a3213" stroke-width="3" fill="none" stroke-linecap="round"/>
      <ellipse cx="110" cy="108" rx="7" ry="5" fill="#2a2318"/>
      <path d="M102 116 q8 6 16 0" stroke="#2a2318" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
  },
  {
    id: 'gertrud',
    name: 'Oma Gertrud',
    tagline: 'Spielt seit 50 Jahren jeden Freitag in der Dorfkneipe. Geduldig, herzlich, trockener Humor.',
    hello: 'Setz dich, Kind. Wir fangen ganz von vorne an, ich hab Zeit.',
    voice: { pitch: 0.9, rate: 0.88, gender: 'w' },
    svg: `<ellipse cx="110" cy="208" rx="70" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M58 205 C56 150 78 128 110 128 C142 128 164 150 162 205Z" fill="#9b4a5a"/>
      <path d="M96 130 L110 175 L124 130Z" fill="#f4ebdc"/>
      <path d="M110 136 L110 205" stroke="#7a3446" stroke-width="2"/>
      <circle cx="104" cy="160" r="2.5" fill="#f4ebdc"/><circle cx="104" cy="180" r="2.5" fill="#f4ebdc"/>
      <circle cx="110" cy="44" r="15" fill="#cfcac2"/>
      <path d="M70 76 C68 40 152 40 150 76 C150 82 146 84 144 80 C140 60 80 60 76 80 C74 84 70 82 70 76Z" fill="#d9d4cc"/>
      <ellipse cx="110" cy="84" rx="36" ry="42" fill="#f1c9a5"/>
      <path d="M74 74 C76 52 144 52 146 74 C136 62 84 62 74 74Z" fill="#d9d4cc"/>
      <circle cx="96" cy="84" r="11" fill="rgba(255,255,255,.35)" stroke="#5a4632" stroke-width="2.5"/>
      <circle cx="124" cy="84" r="11" fill="rgba(255,255,255,.35)" stroke="#5a4632" stroke-width="2.5"/>
      <path d="M107 84 h6" stroke="#5a4632" stroke-width="2.5"/>
      <circle cx="96" cy="85" r="3" fill="#2a2318"/><circle cx="124" cy="85" r="3" fill="#2a2318"/>
      <circle cx="88" cy="102" r="6" fill="#e9a28a" opacity=".6"/><circle cx="132" cy="102" r="6" fill="#e9a28a" opacity=".6"/>
      <path d="M100 108 q10 8 20 0" stroke="#8a4a3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <g transform="translate(148 150) rotate(10)">
        <rect x="-14" y="-22" width="24" height="34" rx="3" fill="#fff" stroke="#bbb" transform="rotate(-20)"/>
        <rect x="-10" y="-24" width="24" height="34" rx="3" fill="#fff" stroke="#bbb"/>
        <path d="M2 -13 l5 6 -5 6 -5 -6z" fill="#c8312b"/>
        <rect x="-4" y="-22" width="24" height="34" rx="3" fill="#fff" stroke="#bbb" transform="rotate(18)"/>
      </g>
      <ellipse cx="146" cy="168" rx="10" ry="8" fill="#f1c9a5"/>`,
  },
  {
    id: 'eule',
    name: 'Professor Eule',
    tagline: 'Gründlich und klar. Erklärt Regeln Schritt für Schritt und trägt die Dulle als Orden.',
    hello: 'Willkommen. Wir gehen die Regeln systematisch durch, eine nach der anderen.',
    voice: { pitch: 0.8, rate: 0.95, gender: 'm' },
    svg: `<ellipse cx="110" cy="208" rx="62" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M70 120 C64 160 76 204 110 204 C144 204 156 160 150 120Z" fill="#8a6a4a"/>
      <path d="M88 140 C86 170 94 196 110 196 C126 196 134 170 132 140 C124 150 96 150 88 140Z" fill="#e8d6b8"/>
      <path d="M96 160 q4 4 8 0 M112 160 q4 4 8 0 M104 176 q4 4 8 0" stroke="#b89a76" stroke-width="2" fill="none"/>
      <path d="M68 130 C52 150 56 180 70 186 C72 166 74 148 80 136Z" fill="#6f5338"/>
      <path d="M152 130 C168 150 164 180 150 186 C148 166 146 148 140 136Z" fill="#6f5338"/>
      <ellipse cx="110" cy="96" rx="50" ry="44" fill="#9a7854"/>
      <circle cx="88" cy="96" r="19" fill="#f4ebdc"/><circle cx="132" cy="96" r="19" fill="#f4ebdc"/>
      <circle cx="88" cy="96" r="20" fill="none" stroke="#2a2318" stroke-width="2.5"/>
      <circle cx="132" cy="96" r="20" fill="none" stroke="#2a2318" stroke-width="2.5"/>
      <path d="M108 96 h4" stroke="#2a2318" stroke-width="2.5"/>
      <circle cx="90" cy="98" r="8" fill="#2a2318"/><circle cx="130" cy="98" r="8" fill="#2a2318"/>
      <circle cx="93" cy="95" r="2.5" fill="#fff"/><circle cx="133" cy="95" r="2.5" fill="#fff"/>
      <path d="M104 112 L110 126 L116 112Z" fill="#e0a030"/>
      <path d="M66 68 L76 54 L84 68Z M154 68 L144 54 L136 68Z" fill="#6f5338"/>
      <path d="M60 52 L110 36 L160 52 L110 66Z" fill="#2a2318"/>
      <rect x="92" y="54" width="36" height="12" fill="#2a2318"/>
      <path d="M150 50 L156 80" stroke="#d8b46a" stroke-width="2.5"/><circle cx="156" cy="82" r="4" fill="#d8b46a"/>
      <path d="M110 158 c-6 -8 -16 -2 -10 6 l10 10 10 -10 c6 -8 -4 -14 -10 -6z" fill="#c8312b"/>`,
  },
  {
    id: 'karlchen',
    name: 'Karlchen',
    tagline: 'Der Kreuz Bube als junger Knappe. Übermütig, lernt selbst noch und macht die Fehler, aus denen man lernt.',
    hello: 'Hey! Ich lerne das auch gerade. Lass uns zusammen loslegen!',
    voice: { pitch: 1.4, rate: 1.12, gender: 'm' },
    svg: `<ellipse cx="110" cy="208" rx="60" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M70 205 C68 156 84 132 110 132 C136 132 152 156 150 205Z" fill="#2f4a78"/>
      <path d="M90 136 L110 150 L130 136 L130 205 L90 205Z" fill="#e8dcc4"/>
      <g fill="#2a2318" transform="translate(110 172)">
        <circle cx="0" cy="-8" r="6"/><circle cx="-7" cy="2" r="6"/><circle cx="7" cy="2" r="6"/><rect x="-1.5" y="2" width="3" height="12"/>
      </g>
      <path d="M70 140 L58 176 L72 180 L82 148Z" fill="#2f4a78"/>
      <ellipse cx="110" cy="92" rx="34" ry="38" fill="#f1c9a5"/>
      <path d="M76 86 C74 56 146 56 144 86 C138 70 124 66 110 68 C96 66 82 70 76 86Z" fill="#b5652a"/>
      <path d="M72 70 C76 40 144 40 148 70 L150 74 C130 62 90 62 70 74Z" fill="#c8312b"/>
      <path d="M146 64 C162 56 170 64 172 76 C164 70 156 70 148 72Z" fill="#d8b46a"/>
      <circle cx="98" cy="94" r="4" fill="#2a2318"/><circle cx="122" cy="94" r="4" fill="#2a2318"/>
      <circle cx="99.5" cy="92.5" r="1.4" fill="#fff"/><circle cx="123.5" cy="92.5" r="1.4" fill="#fff"/>
      <path d="M92 84 q6 -4 12 0 M116 84 q6 -4 12 0" stroke="#7a3f18" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <circle cx="90" cy="106" r="5" fill="#e9a28a" opacity=".6"/><circle cx="130" cy="106" r="5" fill="#e9a28a" opacity=".6"/>
      <path d="M100 110 q10 9 20 0" stroke="#8a4a3a" stroke-width="2.5" fill="#fff" stroke-linecap="round"/>
      <path d="M150 150 L176 112" stroke="#8a8f99" stroke-width="5" stroke-linecap="round"/>
      <path d="M142 156 L160 144" stroke="#d8b46a" stroke-width="5" stroke-linecap="round"/>
      <circle cx="150" cy="152" r="7" fill="#f1c9a5"/>`,
  },
  {
    id: 'rosi',
    name: 'Wirtin Rosi',
    tagline: 'Führt die Kneipe, in der jeden Abend gespielt wird. Schreibt die Punkte auf den Bierdeckel und hat alles schon gesehen.',
    hello: 'Na, Schätzchen, neu hier? Setz dich, ich erklär dir das. Den Bierdeckel führ ich.',
    voice: { pitch: 1.05, rate: 1.0, gender: 'w' },
    svg: `<ellipse cx="110" cy="208" rx="70" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M60 205 C58 154 80 130 110 130 C140 130 162 154 160 205Z" fill="#3d6b5a"/>
      <path d="M84 150 L136 150 L140 205 L80 205Z" fill="#f4ebdc"/>
      <path d="M84 150 C90 140 130 140 136 150" stroke="#f4ebdc" stroke-width="5" fill="none"/>
      <rect x="98" y="168" width="24" height="18" rx="3" fill="none" stroke="#c9b99a" stroke-width="2"/>
      <path d="M62 78 C54 120 66 140 80 136 C74 110 74 92 78 78Z M158 78 C166 120 154 140 140 136 C146 110 146 92 142 78Z" fill="#b8432c"/>
      <ellipse cx="110" cy="90" rx="35" ry="40" fill="#f1c9a5"/>
      <path d="M70 84 C64 42 156 42 150 84 C142 64 128 58 110 60 C96 58 80 64 70 84Z" fill="#c4512f"/>
      <circle cx="98" cy="90" r="4" fill="#2a2318"/><circle cx="122" cy="90" r="4" fill="#2a2318"/>
      <path d="M92 83 l-4 -3 M128 83 l4 -3" stroke="#2a2318" stroke-width="2"/>
      <circle cx="90" cy="104" r="6" fill="#e9a28a" opacity=".7"/><circle cx="130" cy="104" r="6" fill="#e9a28a" opacity=".7"/>
      <path d="M98 108 q12 12 24 0 Z" fill="#8a3a2a"/>
      <circle cx="80" cy="96" r="3" fill="#d8b46a"/><circle cx="140" cy="96" r="3" fill="#d8b46a"/>
      <g transform="translate(160 148) rotate(-12)">
        <circle r="22" fill="#f8f2e6" stroke="#8a5f1c" stroke-width="3"/>
        <path d="M-12 -8 v16 M-7 -8 v16 M-2 -8 v16 M3 -8 v16 M-14 6 L6 -6" stroke="#2a2318" stroke-width="2"/>
        <path d="M9 -8 v16" stroke="#2a2318" stroke-width="2"/>
      </g>
      <ellipse cx="146" cy="164" rx="9" ry="8" fill="#f1c9a5"/>`,
  },
  {
    id: 'clara',
    name: 'Dame Clara',
    tagline: 'Die Kreuz Dame persönlich. Elegant, souverän, ein wenig hochnäsig. Wer sie hat, spielt Re.',
    hello: 'Wie schön, dass du da bist. Ich zeige dir, wie man mit Stil gewinnt.',
    voice: { pitch: 1.1, rate: 0.92, gender: 'w' },
    svg: `<ellipse cx="110" cy="208" rx="66" ry="8" fill="rgba(0,0,0,.08)"/>
      <path d="M56 205 C60 150 80 128 110 128 C140 128 160 150 164 205Z" fill="#4a3a6a"/>
      <path d="M86 132 C96 150 124 150 134 132 C126 128 94 128 86 132Z" fill="#f4ebdc"/>
      <path d="M110 150 L110 205" stroke="#d8b46a" stroke-width="3"/>
      <g fill="#d8b46a" transform="translate(110 178)">
        <circle cx="0" cy="-7" r="5"/><circle cx="-6" cy="1" r="5"/><circle cx="6" cy="1" r="5"/><rect x="-1.2" y="1" width="2.4" height="10"/>
      </g>
      <path d="M70 76 C62 120 70 150 86 146 C80 120 80 96 82 80Z M150 76 C158 120 150 150 134 146 C140 120 140 96 138 80Z" fill="#2e2620"/>
      <ellipse cx="110" cy="92" rx="32" ry="38" fill="#f3d0b0"/>
      <path d="M78 86 C74 58 146 58 142 86 C136 70 122 64 110 66 C98 64 84 70 78 86Z" fill="#2e2620"/>
      <path d="M80 62 L84 34 L96 50 L110 28 L124 50 L136 34 L140 62Z" fill="#d8b46a" stroke="#a8843a" stroke-width="2"/>
      <circle cx="110" cy="46" r="4" fill="#3a6aa8"/><circle cx="92" cy="54" r="3" fill="#c8312b"/><circle cx="128" cy="54" r="3" fill="#c8312b"/>
      <path d="M94 92 q5 3 10 0 M116 92 q5 3 10 0" stroke="#2a2318" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M92 86 l-3 -2 M128 86 l3 -2" stroke="#2a2318" stroke-width="1.5"/>
      <path d="M102 110 q8 5 16 0" stroke="#a33a40" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="88" cy="104" r="5" fill="#e9a28a" opacity=".5"/><circle cx="132" cy="104" r="5" fill="#e9a28a" opacity=".5"/>`,
  },
];

/** Alle Figuren: erst die hochdeutschen, dann die mit Dialekt. */
export const COMPANIONS: readonly Companion[] = [...STANDARD_COMPANIONS, ...DIALECT_COMPANIONS];

const KEY = 'doppelkopf.companion.v1';

export interface CompanionChoice {
  /** Gewählte Figur oder null (ohne Begleiter). */
  id: string | null;
  /** Texte automatisch vorlesen. */
  autoRead: boolean;
}

export function loadCompanion(): CompanionChoice | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CompanionChoice> | null;
    if (!raw || typeof raw !== 'object') return null;
    const id = COMPANIONS.some((c) => c.id === raw.id) ? raw.id! : null;
    return { id, autoRead: raw.autoRead === true };
  } catch {
    return null;
  }
}

export function saveCompanion(c: CompanionChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // egal
  }
}

export const companionById = (id: string | null): Companion | null => COMPANIONS.find((c) => c.id === id) ?? null;

/** Ein Stück Vorlesetext; Mundart bekommt vor dem Sprechen eine Lautschrift. */
export interface SpeechPart {
  text: string;
  dialect?: boolean;
}

/** Text für die Sprachausgabe: nur die Mundart wird umgeschrieben, die Regeln bleiben Hochdeutsch. */
export const speechText = (parts: readonly SpeechPart[], c: Companion | null): string => parts.map((p) => (p.dialect ? pronounce(p.text, c?.dialect) : p.text)).join('\n');

/** Liest Text mit der Stimme der Figur vor; `uri` ist die in den Einstellungen gewählte Stimme. */
export function speak(parts: readonly SpeechPart[], c: Companion | null, uri = ''): void {
  speakLong(speechText(parts, c), { ...c?.voice, uri });
}
