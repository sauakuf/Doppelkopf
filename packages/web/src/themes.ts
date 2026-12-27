/** Tischhintergründe: zur Auswahl in den Einstellungen und als Hintergrund eines Stammtischs. */

/** Ein Tischhintergrund: Fläche plus passende Text- und Akzentfarben. */
export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  /** CSS-Hintergrund der ganzen Seite. */
  bg: string;
  /** Farbe für die Vorschau in der Auswahl. */
  swatch: string;
  accent: string;
}

const felt = (a: string, b: string, c: string) => `radial-gradient(120% 90% at 50% 40%, ${a} 0%, ${b} 45%, ${c} 100%)`;
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);

/**
 * Holzplatte als kachelbares SVG: Maserung aus gestrecktem Rauschen, Jahresringe und Fugen zwischen den Dielen.
 * base = Grundfarbe, grain = Farbe der Maserung, seam = Fugenfarbe; seed variiert das Muster.
 */
function wood(base: string, grain: string, seam: string, seed: number, strength = 0.55): string {
  const [r, g, b] = hex(grain);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='1280' height='480'>
<filter id='m' x='0' y='0' width='100%' height='100%'>
<feTurbulence type='fractalNoise' baseFrequency='0.0035 0.11' numOctaves='5' seed='${seed}' stitchTiles='stitch'/>
<feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 1.6 0 0 0 -0.55'/>
<feComponentTransfer><feFuncA type='linear' slope='${strength * 1.8}'/></feComponentTransfer>
</filter>
<filter id='r' x='0' y='0' width='100%' height='100%'>
<feTurbulence type='turbulence' baseFrequency='0.0015 0.045' numOctaves='2' seed='${seed + 7}' stitchTiles='stitch'/>
<feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 2.2 0 -0.35'/>
<feComponentTransfer><feFuncA type='linear' slope='${strength}'/></feComponentTransfer>
</filter>
<rect width='1280' height='480' fill='${base}'/>
<rect width='1280' height='480' filter='url(#r)'/>
<rect width='1280' height='480' filter='url(#m)'/>
<g fill='${seam}' opacity='.3'><rect y='0' width='1280' height='1.5'/><rect y='160' width='1280' height='1.5'/><rect y='320' width='1280' height='1.5'/>
<rect x='330' y='0' width='1.5' height='160'/><rect x='1150' y='0' width='1.5' height='160'/><rect x='870' y='160' width='1.5' height='160'/><rect x='560' y='320' width='1.5' height='160'/></g>
<g fill='#fff' opacity='.06'><rect y='1.5' width='1280' height='1'/><rect y='161.5' width='1280' height='1'/><rect y='321.5' width='1280' height='1'/></g>
</svg>`;
  const uri = `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\n/g, ''))}")`;
  return `radial-gradient(120% 100% at 50% 40%, transparent 55%, rgba(0,0,0,0.18) 100%), ${uri} center / 1280px 480px repeat, ${base}`;
}

export const THEMES: readonly Theme[] = [
  { id: 'leinen', name: 'Leinen', dark: false, bg: felt('#faf6ec', '#f1eadb', '#e2d7c0'), swatch: '#efe7d6', accent: '#8a6420' },
  { id: 'salbei', name: 'Salbei', dark: false, bg: felt('#eef4ea', '#dfe9da', '#c6d6c0'), swatch: '#d9e5d3', accent: '#3f6b3a' },
  { id: 'himmel', name: 'Himmel', dark: false, bg: felt('#f0f6fb', '#dfeaf4', '#c4d7e8'), swatch: '#d8e6f2', accent: '#2f5f8c' },
  { id: 'sand', name: 'Sand', dark: false, bg: felt('#fbf1db', '#f1e2bf', '#e0c995'), swatch: '#efdcb2', accent: '#8a5a14' },
  { id: 'rose', name: 'Rosé', dark: false, bg: felt('#fcf0ed', '#f2dfda', '#e3c4bc'), swatch: '#efd8d2', accent: '#94403a' },
  { id: 'ahorn', name: 'Ahornholz', dark: false, bg: wood('#e6c99a', '#a87436', '#7a4f22', 4, 0.45), swatch: '#e2c79c', accent: '#7a4a14' },
  { id: 'filz', name: 'Filzgrün', dark: true, bg: felt('#1d5537', '#174a30', '#10331f'), swatch: '#1d5537', accent: '#d8b46a' },
  { id: 'billard', name: 'Billardblau', dark: true, bg: felt('#1f5378', '#17425f', '#0d2a40'), swatch: '#1f5378', accent: '#e0c27a' },
  { id: 'bordeaux', name: 'Bordeaux', dark: true, bg: felt('#6e2233', '#561a28', '#360e18'), swatch: '#6e2233', accent: '#e6c27c' },
  { id: 'nuss', name: 'Nussholz', dark: true, bg: wood('#5a3920', '#26150a', '#1a0e06', 11, 0.7), swatch: '#4d321d', accent: '#e2b86e' },
];
