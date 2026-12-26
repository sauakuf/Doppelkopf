/** Aussehen des Dog-Bretts: die Kulisse je Brett und die Murmeln. Die Farben der Bretter stehen in `dog.css` bei `data-board`. */
import { memo } from 'react';
import type { DogBoardLook } from '../skat/skat-prefs';
import { TILT } from './board';

/** Streut Punkte gleichmäßig unregelmäßig über das Brett, jedes Mal dieselben. Auch neben dem Brett: Es wird am Rand beschnitten. */
const scatter = (n: number, seed: number) =>
  Array.from({ length: n }, (_, i) => {
    // Zwei irrationale Schritte füllen die Fläche ohne Klumpen.
    const x = ((seed + i * 0.7548776662) % 1) * 44 - 22;
    const y = (((seed * 7 + i * 0.5698402910) % 1) * 28 - 14) * TILT;
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), k: i };
  });

const STAR = 'M0 -.3L.07 -.07L.3 0L.07 .07L0 .3L-.07 .07L-.3 0L-.07 -.07Z';

const Night = () => (
  <>
    {scatter(320, 0.13).map(({ x, y, k }) => (k % 6 ? <circle key={k} cx={x} cy={y} r={k % 3 ? 0.045 : 0.075} fill="#fff" opacity={k % 2 ? 0.75 : 0.45} /> : <path key={k} transform={`translate(${x} ${y}) scale(${k % 4 ? 0.8 : 1.1})`} d={STAR} fill="#ffe9a8" />))}
  </>
);
const Moon = () => (
  <g transform="rotate(-20)">
    <circle r="1.75" fill="#ffe9a8" opacity=".1" />
    <path d="M.35 -1.2A1.25 1.25 0 1 0 .35 1.2A1.02 1.02 0 1 1 .35 -1.2Z" fill="#ffe9a8" />
  </g>
);

const Flower = ({ color, heart }: { color: string; heart: string }) => (
  <>
    {[0, 72, 144, 216, 288].map((a) => (
      <ellipse key={a} transform={`rotate(${a})`} cy="-.17" rx=".11" ry=".17" fill={color} />
    ))}
    <circle r=".1" fill={heart} />
  </>
);
const Meadow = () => (
  <>
    {scatter(230, 0.41).map(({ x, y, k }) => (
      <g key={k} transform={`translate(${x} ${y})`}>
        {k % 4 ? <path d="M-.16 .1Q-.14 -.12 -.22 -.24M0 .1V-.32M.16 .1Q.14 -.12 .22 -.24" fill="none" stroke="#5c8f3c" strokeWidth=".07" strokeLinecap="round" /> : <Flower color={['#ffffff', '#ffd9ec', '#fff3a6'][k % 3]!} heart={k % 3 === 2 ? '#d98a1f' : '#f2b90f'} />}
      </g>
    ))}
  </>
);
const Daisy = () => (
  <g transform={`scale(1 ${TILT})`}>
    {Array.from({ length: 12 }, (_, i) => (
      <ellipse key={i} transform={`rotate(${i * 30})`} cy="-.82" rx=".22" ry=".5" fill="#fff" stroke="#d5dfb4" strokeWidth=".04" />
    ))}
    <circle r=".42" fill="#f2c230" stroke="#d99a14" strokeWidth=".06" />
  </g>
);

const Beach = () => (
  <>
    {scatter(320, 0.27).map(({ x, y, k }) =>
      k % 9 ? (
        <circle key={k} cx={x} cy={y} r={k % 2 ? 0.05 : 0.08} fill="#c79a5b" opacity=".55" />
      ) : (
        <g key={k} transform={`translate(${x} ${y}) rotate(${(k * 47) % 360})`}>
          <path d="M0 .24C-.34 .1 -.32 -.24 0 -.26C.32 -.24 .34 .1 0 .24Z" fill={k % 2 ? '#ffe3d6' : '#fff6ea'} stroke="#c98d6f" strokeWidth=".04" />
          <path d="M0 .2V-.22M0 .2L-.16 -.17M0 .2L.16 -.17" stroke="#c98d6f" strokeWidth=".035" />
        </g>
      ),
    )}
  </>
);
const Starfish = () => (
  <g transform={`scale(1 ${TILT}) rotate(12)`}>
    <path d="M0 -1.3L.36 -.5L1.24 -.4L.59 .19L.76 1.05L0 .62L-.76 1.05L-.59 .19L-1.24 -.4L-.36 -.5Z" fill="#ee8f5e" stroke="#ee8f5e" strokeWidth=".34" strokeLinejoin="round" />
    {[0, 72, 144, 216, 288].map((a) => (
      <path key={a} transform={`rotate(${a})`} d="M0 -.3V-1.05" stroke="#fbd0b0" strokeWidth=".12" strokeLinecap="round" strokeDasharray=".01 .24" />
    ))}
  </g>
);

const SCENES: Partial<Record<DogBoardLook, { around: () => React.JSX.Element; middle: () => React.JSX.Element }>> = {
  mondnacht: { around: Night, middle: Moon },
  wiese: { around: Meadow, middle: Daisy },
  strand: { around: Beach, middle: Starfish },
};

/** Was rings um die Bahn (`around`) und in der Mitte zu sehen ist; nur Schmuck. */
export const Scenery = memo(function Scenery({ board, part }: { board: DogBoardLook; part: 'around' | 'middle' }) {
  const Part = SCENES[board]?.[part];
  return Part ? (
    <g className="dog-scenery" aria-hidden="true">
      <Part />
    </g>
  ) : null;
});

/** Verläufe für die Murmeln, einmal je Brett. */
export const MarbleDefs = () => (
  <defs>
    <radialGradient id="dog-marble" cx=".36" cy=".3" r=".75">
      <stop offset="0" stopColor="#fff" stopOpacity=".75" />
      <stop offset=".28" stopColor="#fff" stopOpacity=".18" />
      <stop offset=".6" stopColor="#000" stopOpacity="0" />
      <stop offset="1" stopColor="#000" stopOpacity=".45" />
    </radialGradient>
  </defs>
);

/** Glasmurmel auf dem Feld (0, 0). `mark`: Zeichen des Platzes, nur in den Farbprofilen zu sehen. */
export const Marble = ({ seat, mark }: { seat: number; mark: string }) => (
  <>
    <ellipse className="dog-shadow" cx=".1" cy=".1" rx=".46" ry=".3" />
    <g transform="translate(0 -.17)">
      <circle r=".42" className={`dog-pawn-body s${seat}`} />
      <circle r=".42" fill="url(#dog-marble)" />
      <path d={mark} className={`dog-pawn-mark s${seat}`} />
      <ellipse className="dog-marble-light" cx="-.15" cy="-.19" rx=".1" ry=".06" transform="rotate(-35 -.15 -.19)" />
    </g>
  </>
);
