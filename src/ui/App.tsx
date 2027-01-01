import { lazy, Suspense, useEffect, useState } from 'react';
import type { GameOptions } from '../Game';
import { DIFFICULTIES, type Difficulty } from '../sim/ages';
import { LANDS, SITE_IDS, VALLEY } from '../sim/sites';
import { type Place, readSave, writeSetting } from '../storage';
import { Loading } from './Loading';
import { nameOf, StartScreen } from './StartScreen';
import type { Visit } from './Village';

const fetchVillage = () => import('./Village');
const Village = lazy(fetchVillage);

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

/** Whether this browser had a village in the valley when the last game was started. */
let everPlayed = false;

export function App() {
  const [visit, setVisit] = useState<Visit | null>(() => {
    const test = testOptions();
    return test && { place: 'valley', fresh: true, round: 0, again: false, test };
  });
  // While the player looks at the menu, the game itself comes in.
  useEffect(() => {
    const timer = setTimeout(() => void fetchVillage().catch(() => {}), 600);
    return () => clearTimeout(timer);
  }, []);
  if (!visit) {
    return <StartScreen onPlay={(place, fresh) => {
      everPlayed = place === 'valley' && readSave(place) !== null;
      writeSetting('place', place);
      setVisit({ place, fresh, round: 0, again: everPlayed });
    }} />;
  }
  const restart = () => {
    everPlayed = true;
    setVisit({ ...visit, fresh: true, again: true, arrives: undefined, round: visit.round + 1 });
  };
  const travel = (place: Place, arrives: Visit['arrives']) => {
    // A test game goes on as one, so that it never touches real villages.
    const test = visit.test && { ...visit.test, saved: null, site: place === 'valley' ? undefined : place, seed: place === 'valley' ? VALLEY.seed : LANDS[place].seed, arrives };
    if (!test) writeSetting('place', place);
    setVisit({ place, fresh: false, again: everPlayed, round: visit.round + 1, test, arrives });
  };
  return (
    <Suspense fallback={<Loading name={nameOf(visit.test?.site ?? visit.place)} part={0} />}>
      <Village key={visit.round} visit={visit} onRestart={restart} onLeave={() => setVisit(null)} onTravel={travel} />
    </Suspense>
  );
}
