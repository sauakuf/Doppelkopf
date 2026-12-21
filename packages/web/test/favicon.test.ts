import { describe, expect, it } from 'vitest';
import { darken, faviconSvg } from '../src/favicon';

describe('Tab-Symbol', () => {
  it('dunkelt Farben ab', () => {
    expect(darken('#ffffff', 0.5)).toBe('#808080');
    expect(darken('#1d5537', 0)).toBe('#1d5537');
    expect(darken('kaputt', 0.5)).toBe('kaputt');
  });
  it('nimmt die Hintergrundfarbe in den Kreis', () => {
    expect(faviconSvg('#1d5537')).toContain('<circle cx="256" cy="256" r="230" fill="#1d5537"/>');
  });
});
