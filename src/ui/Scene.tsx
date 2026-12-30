import { useEffect, useRef, useState } from 'react';
import { playScene } from './liveScene';
import { SCENE_FILES } from './sceneFiles';

/** Specks of dust in the evening light: place across, seconds to rise, seconds of delay, size. */
const DUST = Array.from({ length: 16 }, (_, i) => ({ left: (i * 37.7) % 100, time: 13 + ((i * 7) % 11), delay: -((i * 5.3) % 20), size: 2 + (i % 3) }));

/** The city at sunset. `live` adds moving water, clouds, lamps and a passing boat; without it only the still picture shows. */
export function Scene({ live = true }: { live?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => (canvas.current ? playScene(canvas.current, () => setReady(true)) : undefined), []);
  return (
    <div className="scene" aria-hidden>
      <img src={SCENE_FILES.still} alt="" />
      {live && <canvas ref={canvas} className={ready ? 'ready' : ''} />}
      {DUST.map((d) => <i key={d.left} style={{ left: `${d.left}%`, width: d.size, height: d.size, animationDuration: `${d.time}s`, animationDelay: `${d.delay}s` }} />)}
    </div>
  );
}
