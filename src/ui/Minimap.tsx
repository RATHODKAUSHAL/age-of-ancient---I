import { type PointerEvent, useEffect, useRef } from 'react';
import type { Game } from '../Game';

const SIZE = 190;

/** The whole valley, turned the same way as the main view. Click or drag to travel. */
export function Minimap({ game }: { game: Game }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current!.getContext('2d')!;
    const draw = () => game.minimap.draw(context);
    draw();
    const timer = setInterval(draw, 200);
    return () => clearInterval(timer);
  }, [game]);
  const travel = (e: PointerEvent) => {
    if (!(e.buttons & 1)) return;
    const r = canvas.current!.getBoundingClientRect();
    game.minimap.travel((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  return (
    <canvas ref={canvas} className="minimap" width={SIZE * 2} height={SIZE * 2} style={{ width: SIZE, height: SIZE }}
      role="img" aria-label="Map of the valley" title="Click to travel" onPointerDown={travel} onPointerMove={travel} />
  );
}
