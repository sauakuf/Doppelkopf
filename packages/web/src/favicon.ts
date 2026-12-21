/**
 * Tab-Symbol in der Hintergrundfarbe des gewählten Farbschemas.
 *
 * Das Symbol ist dasselbe wie icons/icon.svg (Herz-Zehn und Kreuz-Dame), nur der
 * runde Hintergrund und die Ecken nehmen die Farbe des Tisches an. Es wird auf eine
 * kleine Leinwand gezeichnet und als PNG gesetzt, weil nicht jeder Browser
 * SVG-Tab-Symbole anzeigt (Safari).
 */

/** Dunkelt eine Hex-Farbe (#rrggbb) um den Anteil `amount` (0..1) ab. */
export function darken(hex: string, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount)).toString(16).padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** Das Symbol als SVG mit `color` als Hintergrund (Kreis) und etwas dunkleren Ecken. */
export function faviconSvg(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="64" height="64">
  <rect width="512" height="512" fill="${darken(color, 0.08)}"/>
  <circle cx="256" cy="256" r="230" fill="${color}"/>
  <g transform="translate(256 270)">
    <g transform="rotate(-14) translate(-62 0)">
      <rect x="-80" y="-120" width="160" height="230" rx="16" fill="#f8f2e6" stroke="#7d6a4c" stroke-width="4"/>
      <text x="-60" y="-78" font-family="Georgia, serif" font-weight="700" font-size="44" fill="#b8232c">10</text>
      <path d="M0 -22 C-14 -50 -58 -44 -58 -10 C-58 22 -18 42 0 66 C18 42 58 22 58 -10 C58 -44 14 -50 0 -22Z" fill="#c8312b"/>
    </g>
    <g transform="rotate(10) translate(56 -8)">
      <rect x="-80" y="-120" width="160" height="230" rx="16" fill="#fffaf0" stroke="#7d6a4c" stroke-width="4"/>
      <text x="-62" y="-78" font-family="Georgia, serif" font-weight="700" font-size="44" fill="#1f1a14">D</text>
      <path d="M-13 -6 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M-27 12 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M1 12 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M3 6 L-3 6 C-4 22 -7 31 -12 37 L12 37 C7 31 4 22 3 6 Z" fill="#1f1a14" transform="translate(0 -8) scale(2)"/>
    </g>
  </g>
</svg>`;
}

let current = '';

/** Setzt das Tab-Symbol auf die Farbe `color`. Fehler (z. B. ohne Leinwand) lassen das alte Symbol stehen. */
export function setFaviconColor(color: string): void {
  if (typeof document === 'undefined' || color === current) return;
  current = color;
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(faviconSvg(color))}`;
  const img = new Image();
  img.onload = () => {
    if (current !== color) return; // inzwischen eine andere Farbe gewählt
    let href = svgUrl;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 64, 64);
        href = canvas.toDataURL('image/png');
      }
    } catch {
      // Dann eben das SVG selbst.
    }
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.type = href.startsWith('data:image/png') ? 'image/png' : 'image/svg+xml';
    link.href = href;
  };
  img.src = svgUrl;
}
