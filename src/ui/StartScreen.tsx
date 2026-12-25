import { useEffect, useRef, useState } from 'react';
import { DIFFICULTIES, type Difficulty } from '../sim/ages';
import { YEAR } from '../sim/defs';
import { TICKS_PER_SECOND } from '../sim/world';
import { ROUTES, SITES } from '../story/sites';
import { type Place, PLACES, readSetting, savedDifficulty, villages, writeSetting } from '../storage';
import { iconUrl, peopleIconUrl } from './icons';
import type { Resource } from '../sim/defs';
import { IndusMap, type MapView } from './IndusMap';
import { MainMenu } from './MainMenu';
import { Photo } from './Photo';
import { Rings } from './Rings';
import { ReadAloud } from './StoryPage';
import { type MenuPage, useHud } from './store';

const VALLEY = {
  name: 'Open valley', line: 'A village of your own', age: 'About 2600 BCE',
  intro: ['Six people, a wide river and nobody to tell you what to do. A short tutorial shows the first steps.', 'This is the best place to begin.'],
  objectives: ['Plant a farm by the river', 'Raise a courtyard house', 'Become a town, then a city', 'Build the Great Bath'],
  hint: 'The land is made up. If you start again, you get a new one.',
};
const LINKS: [MenuPage, string][] = [['indus', 'The Indus civilisation'], ['settings', 'Settings'], ['controls', 'Controls'], ['music', 'Music'], ['developer', 'About the developer']];

const nameOf = (place: Place) => (place === 'valley' ? VALLEY.name : SITES[place].name);
const lastPlace = (): Place => PLACES.find((p) => p === readSetting('place')) ?? 'valley';

/** The first thing a player sees: the map, their villages, and the history of each place. */
export function StartScreen({ onPlay }: { onPlay: (place: Place, fresh: boolean) => void }) {
  const [mine] = useState(villages);
  const [place, setPlace] = useState<Place>(lastPlace);
  const [view, setView] = useState<MapView>('villages');
  const [route, setRoute] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [asking, setAsking] = useState(false);
  const menu = useHud((s) => s.menu);
  const last = mine[lastPlace()] ? lastPlace() : PLACES.find((p) => mine[p]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (useHud.getState().menu) useHud.setState({ menu: null });
      else if (reading) setReading(false);
      else setView('villages');
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [reading]);

  const choose = (next: Place) => {
    setPlace(next);
    setAsking(false);
  };
  const site = place === 'valley' ? null : SITES[place];
  const about = site ?? VALLEY;
  const saved = mine[place];
  const picked = ROUTES.find((r) => r.id === route);
  return (
    <main className="start">
      <IndusMap view={view} chosen={place} mine={mine} route={route} onSite={choose} onRoute={setRoute} />
      {view === 'villages' ? (
        <>
          <section className="start-menu">
            <h1>Age of Ancients</h1>
            <p className="motto">Build a village on the Indus, 4,500 years ago</p>
            <Rings />
            {last && <button className="main" onClick={() => onPlay(last, false)}>Continue: {nameOf(last)}</button>}
            <button aria-pressed={place === 'valley'} onClick={() => choose('valley')}>Open valley</button>
            <button onClick={() => setView('trade')}>Trade routes</button>
            {LINKS.map(([id, title]) => <button key={id} onClick={() => useHud.setState({ menu: id })}>{title}</button>)}
          </section>
          <section className="site-card" aria-live="polite">
            <small>{site ? site.modern : 'Free village'}</small>
            <h2>{about.name}</h2>
            <p className="age">{about.line}. {about.age}</p>
            <Rings />
            {about.intro.map((p) => <p key={p}>{p}</p>)}
            {site && <button onClick={() => setReading(true)}>History of this place</button>}
            <h3>Objectives</h3>
            <ul className="objectives">
              {(site ? site.objectives.map((o) => o.text) : VALLEY.objectives).map((text) => {
                const done = !!saved?.done?.includes(text);
                return <li key={text} className={done ? 'done' : ''}><span aria-hidden>{done ? '✓' : '○'}</span> {text}</li>;
              })}
            </ul>
            <h3>Hint</h3>
            <p>{about.hint}</p>
            {saved && (
              <p className="saved"><img className="icon" src={peopleIconUrl('villager')} alt="" />Your village: {saved.people} people, year {Math.floor(saved.tick / TICKS_PER_SECOND / YEAR) + 1}</p>
            )}
            {asking ? (
              <>
              <DifficultyChoice />
              <div className="row">
                <span>Give up the old village?</span>
                <button onClick={() => onPlay(place, true)}>Start again</button>
                <button onClick={() => setAsking(false)}>Keep it</button>
              </div>
              </>
            ) : (
              <>
              {!saved && <DifficultyChoice />}
              <div className="row">
                <button className="main begin" onClick={() => onPlay(place, !saved)}>{saved ? 'Continue' : 'Begin'}</button>
                {saved && <button onClick={() => setAsking(true)}>Start again</button>}
              </div>
              </>
            )}
          </section>
        </>
      ) : (
        <>
          <button className="back" onClick={() => setView('villages')}>← Back</button>
          <section className="site-card">
            <small>About 2600 to 1900 BCE</small>
            <h2>Trade routes</h2>
            <p>Traders from the Indus cities travelled by ox cart, by river boat and across the sea. Choose a route.</p>
            <ul className="routes">
              {ROUTES.map((r) => (
                <li key={r.id}>
                  <button aria-pressed={r.id === route} onClick={() => setRoute(r.id)}><img className="icon" src={iconUrl(r.icon as Resource)} alt="" /><b>{r.to}</b><small>{r.goods}</small></button>
                  {r === picked && <p>{r.about}</p>}
                </li>
              ))}
            </ul>
            <p className="key"><i /> by land or river <i className="sea" /> by sea. The lines show who was in contact. The exact ways are not known.</p>
          </section>
        </>
      )}
      {reading && site && <History site={site} onClose={() => setReading(false)} />}
      {menu && <MainMenu game={null} />}
    </main>
  );
}

/** How hard a new village will be. */
function DifficultyChoice() {
  const [chosen, setChosen] = useState(savedDifficulty);
  return (
    <div className="difficulty">
      <h3 id="difficulty">Difficulty</h3>
      <div className="row" role="group" aria-labelledby="difficulty">
        {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
          <button key={d} className="small" aria-pressed={chosen === d} onClick={() => {
            writeSetting('difficulty', d);
            setChosen(d);
          }}>{DIFFICULTIES[d].name}</button>
        ))}
      </div>
      <p>{DIFFICULTIES[chosen].about}</p>
    </div>
  );
}

function History({ site, onClose }: { site: (typeof SITES)[keyof typeof SITES]; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <div className="overlay">
      <article className="history" role="dialog" aria-modal="true" aria-label={`${site.name}: ${site.line}`}>
        <button ref={button} className="close" aria-label="Close" onClick={onClose}>×</button>
        <h1>{site.name}: {site.line.toLowerCase()}</h1>
        <p className="age">{site.age}. {site.modern}</p>
        <Rings />
        <h2>History</h2>
        {site.photo && <Photo name={site.photo} />}
        {site.history.map((p) => <p key={p}>{p}</p>)}
        <h2>In the game</h2>
        {site.game.map((p) => <p key={p}>{p}</p>)}
        <p className="sources">Read more: {site.sources.map((s, i) => <span key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></span>)}</p>
        <ReadAloud text={site.history.join(' ')} />
      </article>
    </div>
  );
}
