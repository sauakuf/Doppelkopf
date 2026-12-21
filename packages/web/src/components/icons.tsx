/** Kreuz-Zeichen in derselben Größe wie das Herz (Breite −27…27, Höhe −19…37). */
export const CLUB =
  'M-13 -6 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M-27 12 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M1 12 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 Z M3 6 L-3 6 C-4 22 -7 31 -12 37 L12 37 C7 31 4 22 3 6 Z';

/** Zahnrad mit acht Zähnen (Umriss, 24er-Raster). */
const GEAR = 'M12.54 1.01 L14.67 1.33 L15.76 4.04 L17.24 4.93 L20.15 4.61 L21.44 6.34 L20.29 9.04 L20.70 10.71 L22.99 12.54 L22.67 14.67 L19.96 15.76 L19.07 17.24 L19.39 20.15 L17.66 21.44 L14.96 20.29 L13.29 20.70 L11.46 22.99 L9.33 22.67 L8.24 19.96 L6.76 19.07 L3.85 19.39 L2.56 17.66 L3.71 14.96 L3.30 13.29 L1.01 11.46 L1.33 9.33 L4.04 8.24 L4.93 6.76 L4.61 3.85 L6.34 2.56 L9.04 3.71 L10.71 3.30 Z';

/** Symbol für Menü und Einstellungen: Zahnrad mit Kreuz-Zeichen in der Mitte. */
export function GearIcon() {
  return (
    <svg className="gear-icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path d={GEAR} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d={CLUB} fill="currentColor" transform="translate(12 10.6) scale(0.15)" />
    </svg>
  );
}
