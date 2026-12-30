import { useState } from 'react';
import { FACTS } from '../story/facts';
import { Rings } from './Rings';
import { Scene } from './Scene';

/** `part` goes from 0 to 1. */
export function Loading({ name, part }: { name: string; part: number }) {
  const [fact] = useState(() => FACTS[Math.floor(Math.random() * FACTS.length)]);
  return (
    <div className="loading">
      <Scene live={false} />
      <section>
        <h1>{name}</h1>
        <p role="status">{part < 1 ? 'Loading the land…' : 'Raising the first houses…'}</p>
        <div className="load-bar" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 90)}><i style={{ transform: `scaleX(${part * 0.9})` }} /></div>
        <Rings />
        <p><b>Did you know?</b> {fact}</p>
      </section>
    </div>
  );
}
