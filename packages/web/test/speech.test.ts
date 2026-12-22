// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPANIONS, companionById, speechText } from '../src/companions';
import { PRONUNCIATION, pronounce } from '../src/dialect-speech';
import { pageParts } from '../src/components/Tutorial';
import { isSpeaking, pickVoice, rankVoices, sentences, speak } from '../src/speech';

const voice = (name: string, lang = 'de-DE', localService = true) => ({ name, lang, localService, voiceURI: name });
const names = (v: { name: string }[]) => v.map((x) => x.name);

describe('Stimme aussuchen', () => {
  it('nimmt gute Stimmen vor gewöhnlichen und Roboterstimmen zuletzt, andere Sprachen nie', () => {
    const list = [voice('Eddy (Deutsch (Deutschland))'), voice('Samantha', 'en-US'), voice('Anna'), voice('Anna (Premium)'), voice('Petra (Erweitert)')];
    expect(names(rankVoices(list))).toEqual(['Anna (Premium)', 'Petra (Erweitert)', 'Anna', 'Eddy (Deutsch (Deutschland))']);
    expect(pickVoice([voice('Samantha', 'en-US')])).toBeNull();
  });
  it('richtet sich nach Geschlecht und Land der Figur', () => {
    const edge = [
      voice('Microsoft Katja Online (Natural) - German (Germany)', 'de-DE', false),
      voice('Microsoft Conrad Online (Natural) - German (Germany)', 'de-DE', false),
      voice('Microsoft Ingrid Online (Natural) - German (Austria)', 'de-AT', false),
      voice('Microsoft Hedda - German (Germany)'),
    ];
    const of = (id: string) => pickVoice(edge, companionById(id)!.voice)!.name;
    expect(of('marie')).toContain('Katja');
    expect(of('jupp')).toContain('Conrad');
    expect(of('vroni')).toContain('Ingrid');
    // Am Tisch zählt zuerst, dass die Stimme auf dem Gerät liegt.
    expect(pickVoice(edge, { local: true })!.name).toContain('Hedda');
  });
  it('die gewählte Stimme gewinnt; fehlt sie, gilt die Automatik. Doppelte zählen einmal, Android schreibt de_DE', () => {
    const list = [voice('Anna'), voice('Anna'), voice('Deutsch Deutschland', 'de_DE')];
    expect(rankVoices(list)).toHaveLength(2);
    expect(pickVoice(list, { uri: 'Deutsch Deutschland' })!.name).toBe('Deutsch Deutschland');
    expect(pickVoice(list, { uri: 'weg' })!.name).toBe('Anna');
  });
});

describe('Text zum Vorlesen', () => {
  it('teilt in Sätze und lässt Anführungszeichen weg', () => {
    expect(sentences('Daher der Name „Doppel“kopf. Re braucht 121 Punkte!\nWer beginnt? „Du.“')).toEqual(['Daher der Name Doppelkopf.', 'Re braucht 121 Punkte!', 'Wer beginnt?', 'Du.']);
  });
  it('schreibt nur die Mundart um, nicht die Regeln', () => {
    expect(speechText([{ text: 'Dat es et.', dialect: true }, { text: 'Es ist et.' }], companionById('marie'))).toBe('Datt ess ett.\nEs ist et.');
    expect(pronounce('Dat gibt’s')).toBe("Dat gibt's");
  });
  it('trennt auf der Seite Spruch und Lektion, ohne Kartennummern und Knöpfe', () => {
    const page = document.createElement('div');
    page.innerHTML = '<p class="hello">Dat es et</p><h2>Trümpfe</h2><div>1.\n2.\nText</div><div class="row"><button>Weiter</button></div>';
    expect(pageParts(page)).toEqual([
      { text: 'Dat es et', dialect: true },
      { text: 'Trümpfe', dialect: false },
      { text: 'Text', dialect: false },
    ]);
  });
});

describe('Lautschrift der Dialekte', () => {
  for (const c of COMPANIONS.filter((x) => x.dialect)) {
    const said = [c.hello, ...Object.values(c.asides ?? {})].join(' ').replace(/’/g, "'").toLowerCase();
    it(`${c.dialect}: jeder Eintrag wird gebraucht und ändert etwas`, () => {
      const lex = PRONUNCIATION[c.dialect!]!;
      const words = new Set(said.match(/[\p{L}\d']+/gu));
      for (const [k, v] of Object.entries(lex)) {
        expect(words.has(k), k).toBe(true);
        expect(v).not.toBe(k);
      }
    });
    it(`${c.dialect}: nichts, was eine Sprachausgabe buchstabieren würde`, () => {
      for (const w of pronounce(said, c.dialect).match(/[\p{L}]+(?:'[\p{L}]+)*/gu) ?? []) {
        expect(w, 'Vokal').toMatch(/[aeiouyäöü]/);
        expect(w, 'Anlaut').not.toMatch(/^(schp|scht|schb|gsch|gsp|gm|jr|jl)/);
      }
    });
  }
});

describe('Vorlesen am Tisch', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('ein abgebrochener Satz, der sein Ende spät meldet, zählt nicht mehr: Der Tisch wartet auf den neuen', () => {
    const said: { text: string; onend: () => void }[] = [];
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: vi.fn(), speak: (u: never) => said.push(u) });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(public text: string) {}
      },
    );
    expect(isSpeaking()).toBe(false);
    speak('Alt');
    speak('Neu', 1, true);
    said[0]!.onend();
    expect(isSpeaking()).toBe(true);
    said[1]!.onend();
    expect(isSpeaking()).toBe(false);
  });
});

describe('Vorlesen im Tutorial', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('spricht Satz für Satz mit passender Stimme und nur leicht verstellter Tonhöhe', async () => {
    const said: { text: string; voice?: { name: string }; pitch: number; rate: number }[] = [];
    const list = [voice('Markus'), voice('Anna')];
    vi.stubGlobal('speechSynthesis', { getVoices: () => list, cancel: vi.fn(), speak: (u: never) => said.push(u) });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(public text: string) {}
      },
    );
    const { speak } = await import('../src/companions');
    const jupp = companionById('jupp')!;
    speak([{ text: 'Dat is et. Et is woll.', dialect: true }], jupp);
    expect(said.map((u) => u.text)).toEqual(['Datt iss ett.', 'Ett iss woll.']);
    expect(said[0]!.voice!.name).toBe('Markus');
    expect(said[0]!.pitch).toBeGreaterThan(0.9);
    said.length = 0;
    speak([{ text: 'Hallo.' }], jupp, 'Anna');
    expect(said[0]!.voice!.name).toBe('Anna');
  });
});
