import { useEffect, useRef, useState } from 'react';
import { Game } from '../Game';
import { loadTextures } from '../render/photoTextures';
import { readSave, setAsideSave } from '../storage';
import { Hud } from './Hud';

/** ?seed= picks a map and ?villagers= a crowd size (up to 500). Such test games are never saved. */
function testOptions() {
  const query = new URLSearchParams(location.search);
  if (!query.has('seed') && !query.has('villagers')) return null;
  const integer = (name: string, fallback: number, max: number) => {
    const n = Number.parseInt(query.get(name) ?? '', 10);
    return n > 0 ? Math.min(n, max) : fallback;
  };
  return { seed: integer('seed', 2600, 2 ** 31 - 1), villagers: integer('villagers', 6, 500), saved: null, autosave: false };
}

const FIRST_SEED = 2600;

function startGame(host: HTMLElement, fresh: boolean): Game {
  const test = testOptions();
  if (test) return new Game(host, test);
  const saved = fresh ? null : readSave();
  if (saved) {
    try {
      return new Game(host, { seed: saved.world.seed, villagers: 0, saved, autosave: true });
    } catch (e) {
      console.error('The saved village could not be loaded', e);
      setAsideSave();
      host.replaceChildren();
    }
  }
  // Every new village after the first gets a different piece of the valley.
  const seed = fresh ? 1 + Math.floor(Math.random() * 1e6) : FIRST_SEED;
  return new Game(host, { seed, villagers: 6, saved: null, autosave: true });
}

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState(false);
  /** Goes up each time the player asks for a new village. */
  const [round, setRound] = useState(0);

  useEffect(() => {
    let instance: Game | null = null;
    let left = false;
    void loadTextures().then(() => {
      if (left) return;
      try {
        instance = startGame(host.current!, round > 0);
      } catch (e) {
        console.error(e);
        setError(true);
        return;
      }
      setGame(instance);
      if (import.meta.env.DEV) Object.assign(window, { game: instance });
    });
    return () => {
      left = true;
      setGame(null);
      instance?.dispose();
    };
  }, [round]);

  return (
    <>
      <div ref={host} className="game-host" />
      {error ? (
        <div className="error" role="alert">
          <h1>The game could not start</h1>
          <p>It needs WebGL 2. Turn on hardware acceleration in your browser, or try another browser.</p>
        </div>
      ) : (
        game ? <Hud key={round} game={game} onNewVillage={() => setRound(round + 1)} /> : <p className="loading" role="status">Loading the valley…</p>
      )}
    </>
  );
}
