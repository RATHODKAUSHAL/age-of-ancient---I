import { useEffect, useRef, useState } from 'react';
import { Game, type GameOptions } from '../Game';
import { loadTextures } from '../render/photoTextures';
import { DIFFICULTIES, type Difficulty } from '../sim/ages';
import { LANDS, SITE_IDS, VALLEY } from '../sim/sites';
import { type Place, readSave, savedDifficulty, savedGraphics, setAsideSave, writeSetting } from '../storage';
import { Hud } from './hud/Hud';
import { Loading } from './Loading';
import { nameOf, StartScreen } from './StartScreen';
import { useHud } from './store';

/** ?seed= picks a map, ?site= a place and ?villagers= a crowd size (up to 500). Such test games start at once and are never saved. */
function testOptions(): GameOptions | null {
  const query = new URLSearchParams(location.search);
  if (!query.has('seed') && !query.has('villagers') && !query.has('site')) return null;
  const integer = (name: string, fallback: number, max: number) => {
    const n = Number.parseInt(query.get(name) ?? '', 10);
    return n > 0 ? Math.min(n, max) : fallback;
  };
  const site = SITE_IDS.find((id) => id === query.get('site'));
  return { seed: integer('seed', site ? LANDS[site].seed : VALLEY.seed, 2 ** 31 - 1), villagers: integer('villagers', 6, 500), saved: null, autosave: false, site, difficulty: (Object.keys(DIFFICULTIES) as Difficulty[]).find((d) => d === query.get('difficulty')) };
}

interface Visit {
  place: Place;
  fresh: boolean;
  /** Goes up with every start, so that starting again builds everything anew. */
  round: number;
  test?: GameOptions;
  /** The king rides in from another land. */
  arrives?: GameOptions['arrives'];
}

function startGame(host: HTMLElement, { place, fresh, test, arrives }: Visit): Game {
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
  const seed = everPlayed && fresh ? 1 + Math.floor(Math.random() * 1e6) : VALLEY.seed;
  return new Game(host, { seed, villagers: 6, saved: null, autosave: true, difficulty: savedDifficulty(), arrives });
}
/** Whether this browser had a village in the valley when the last game was started. */
let everPlayed = false;

export function App() {
  const [visit, setVisit] = useState<Visit | null>(() => {
    const test = testOptions();
    return test && { place: 'valley', fresh: true, round: 0, test };
  });
  if (!visit) {
    return <StartScreen onPlay={(place, fresh) => {
      everPlayed = place === 'valley' && readSave(place) !== null;
      writeSetting('place', place);
      setVisit({ place, fresh, round: 0 });
    }} />;
  }
  const restart = () => {
    everPlayed = true;
    setVisit({ ...visit, fresh: true, arrives: undefined, round: visit.round + 1 });
  };
  const travel = (place: Place, arrives: Visit['arrives']) => {
    // A test game goes on as one, so that it never touches real villages.
    const test = visit.test && { ...visit.test, saved: null, site: place === 'valley' ? undefined : place, seed: place === 'valley' ? VALLEY.seed : LANDS[place].seed, arrives };
    if (!test) writeSetting('place', place);
    setVisit({ place, fresh: false, round: visit.round + 1, test, arrives });
  };
  return <Village key={visit.round} visit={visit} onRestart={restart} onLeave={() => setVisit(null)} onTravel={travel} />;
}

function Village({ visit, onRestart, onLeave, onTravel }: { visit: Visit; onRestart: () => void; onLeave: () => void; onTravel: (to: Place, arrives: Visit['arrives']) => void }) {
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
