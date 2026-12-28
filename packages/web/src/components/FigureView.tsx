import { useEffect, useRef } from 'react';
import { type Figure, type Mood, figureName } from '../figure';
import { drawFigure } from '../figure-draw';
import { SERIES_STYLES } from './LineChart';

/** Ausschnitt in Einheiten der Figur: Platz für erhobene Arme und den hellen Rand. */
const W = 116;
const H = 122;
/** Pixel je Einheit; angezeigt wird höchstens in dieser Größe. */
const SCALE = 2;

/** Eine Spielfigur als Bild; die Größe bestimmt das CSS. `alt` leer: Der Name steht schon daneben. */
export function FigureView({ figure, mood = figure.pose ?? 'froh', alt }: { figure: Figure; mood?: Mood; alt?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(figure);
  useEffect(() => {
    const g = canvas.current!.getContext('2d');
    if (!g) return;
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.clearRect(0, 0, W, H);
    g.translate(W / 2, H - 6);
    drawFigure(g, figure, mood, mood === 'jubel' ? 1 : 0, SERIES_STYLES[0].color);
  }, [key, mood]);
  const label = alt ?? `Männchen: ${figureName(figure)}`;
  return <canvas ref={canvas} className="figure" width={W * SCALE} height={H * SCALE} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />;
}
