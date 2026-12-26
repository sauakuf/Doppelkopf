// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { accuracyLog, logAccuracy } from '../src/accuracy';
import { AccuracyAverage } from '../src/components/Accuracy';

const game = (good: number, lost: number) => ({ cards: 12, choices: 9, same: good - 3, good, lost });
const text = () => renderToStaticMarkup(<AccuracyAverage />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

beforeEach(() => localStorage.clear());

it('merkt jedes Spiel einmal und zeigt den Schnitt über alle', () => {
  expect(text().trim()).toBe('');
  logAccuracy('a', game(12, 0), 1);
  logAccuracy('b', game(6, 3), 2);
  logAccuracy('b', game(6, 3), 3);
  expect(accuracyLog().map((e) => [e.key, e.at, e.good])).toEqual([['a', 1, 12], ['b', 2, 6]]);
  expect(text()).toContain('75 % (18 von 24 Karten so gut wie der Meister) , 2 Spiele');
  expect(text()).toContain('Du 75 % −1,5');
});

it('behält die letzten 500 Spiele und übergeht Kaputtes', () => {
  for (let i = 0; i < 503; i++) logAccuracy(`k${i}`, game(10, 1), i);
  expect(accuracyLog()).toHaveLength(500);
  expect(accuracyLog()[0]!.key).toBe('k3');
  localStorage.setItem('doppelkopf.accuracy-log.v1', '[{"key":"x"},null,5]');
  expect(accuracyLog()).toEqual([]);
});
