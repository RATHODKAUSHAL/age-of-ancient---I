import { useEffect, useRef, useState } from 'react';
import { Game, type GameOptions } from '../Game';
import { loadTextures } from '../render/photoTextures';
import { VALLEY, LANDS } from '../sim/sites';
import { type Place, readSave, savedDifficulty, savedGraphics, setAsideSave, writeSetting } from '../storage';
import { Hud } from './hud/Hud';
import { Loading } from './Loading';
import { nameOf } from './StartScreen';
import { useHud } from './store';

export interface Visit {
  place: Place;
  fresh: boolean;
  /** Goes up with every start, so that starting again builds everything anew. */
  round: number;
  /** This browser had a village in the valley before. */
  again: boolean;
  test?: GameOptions;
  /** The king rides in from another land. */
  arrives?: GameOptions['arrives'];
}

function startGame(host: HTMLElement, { place, fresh, test, arrives, again }: Visit): Game {
  if (test) return new Game(host, test);
  const saved = fresh ? null : readSave(place);
  if (saved) {
    try {
      return new Game(host, { seed: saved.world.seed, villagers: 0, saved, autosave: true, arrives });
    } catch (e) {
      console.error('The saved village could not be loaded', e);
      setAsideSave(place);
      host.replaceChildren();
    }
  }
  if (place !== 'valley') return new Game(host, { seed: LANDS[place].seed, villagers: 6, saved: null, autosave: true, site: place, difficulty: savedDifficulty(), arrives });
  // Every new village in the valley after the first gets a different piece of it.
  const seed = again && fresh ? 1 + Math.floor(Math.random() * 1e6) : VALLEY.seed;
  return new Game(host, { seed, villagers: 6, saved: null, autosave: true, difficulty: savedDifficulty(), arrives });
}

/** The running game. It is most of the program, so the menu does without it and it is fetched meanwhile. */
export default function Village({ visit, onRestart, onLeave, onTravel }: { visit: Visit; onRestart: () => void; onLeave: () => void; onTravel: (to: Place, arrives: Visit['arrives']) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState(false);
  const [part, setPart] = useState(0);

  useEffect(() => {
    let instance: Game | null = null;
    let left = false;
    const pictures = loadTextures(savedGraphics(), (p) => left || setPart(p));
    void pictures.then(async () => {
      if (left) return;
      // Building the world keeps the browser busy, so let it show the last step first.
      setPart(1);
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (left) return;
      try {
        instance = startGame(host.current!, visit);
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
    // `visit` never changes during the life of this component: a new round gets a new key.
  }, []);

  const again = () => {
    // The new village is as hard as the old one.
    if (game && !visit.test) writeSetting('difficulty', game.world.progress.state.difficulty);
    useHud.setState({ menu: null, chapter: null, moment: null, agesOpen: false });
    onRestart();
  };
  const leave = () => {
    game?.save();
    useHud.setState({ menu: null, chapter: null, moment: null, agesOpen: false });
    onLeave();
  };
  const travel = (to: Place) => {
    if (!game) return;
    game.save();
    const { weapon, hp, foes, beasts } = game.world.king.state;
    useHud.setState({ travelling: false });
    onTravel(to, { weapon, hp, foes, beasts });
  };
  return (
    <>
      <div ref={host} className="game-host" />
      {error ? (
        <div className="error" role="alert">
          <h1>The game could not start</h1>
          <p>It needs WebGL 2. Turn on hardware acceleration in your browser, or try another browser.</p>
          <button onClick={leave}>Main menu</button>
        </div>
      ) : (
        game ? <Hud game={game} onRestart={again} onLeave={leave} onTravel={travel} /> : <Loading name={nameOf(visit.test?.site ?? visit.place)} part={part} />
      )}
    </>
  );
}
