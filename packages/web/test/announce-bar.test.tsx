import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AnnounceBar } from '../src/components/AnnounceBar';
import { sanitizePrefs } from '../src/prefs';

const noop = () => {};

describe('Ansagen: nur die nächste Stufe', () => {
  it('ist standardmäßig an und lässt sich abschalten', () => {
    expect(sanitizePrefs({}).announceNextOnly).toBe(true);
    expect(sanitizePrefs({ announceNextOnly: false }).announceNextOnly).toBe(false);
  });

  it('zeigt als Zeile alle Stufen oder nur die nächste', () => {
    const all = renderToStaticMarkup(<AnnounceBar mode="zeile" levels={['re-kontra', 'keine90', 'keine60']} party="re" onAnnounce={noop} />);
    expect(all).toContain('Re');
    expect(all).toContain('keine 90');
    expect(all).toContain('keine 60');
    const next = renderToStaticMarkup(<AnnounceBar mode="zeile" nextOnly levels={['re-kontra', 'keine90', 'keine60']} party="re" onAnnounce={noop} />);
    expect(next).toContain('Re');
    expect(next).not.toContain('keine 90');
    const later = renderToStaticMarkup(<AnnounceBar mode="zeile" nextOnly levels={['keine90', 'keine60', 'keine30']} party="kontra" onAnnounce={noop} />);
    expect(later).toContain('keine 90');
    expect(later).not.toContain('keine 60');
  });

  it('bleibt in der Klappe-Variante zunächst hinter dem Knopf', () => {
    const html = renderToStaticMarkup(<AnnounceBar mode="klappe" nextOnly levels={['re-kontra', 'keine90']} party="re" onAnnounce={noop} />);
    expect(html).toContain('An- und Absagen');
    expect(html).not.toContain('keine 90');
  });
});
