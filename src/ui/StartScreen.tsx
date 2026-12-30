import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { playMenuMusic } from '../audio/menuMusic';
import { AGES, DIFFICULTIES, type Difficulty } from '../sim/ages';
import { type Resource, RESOURCE_NAMES, YEAR } from '../sim/defs';
import { LANDS, type SiteId, VALLEY as OPEN_LAND } from '../sim/sites';
import { TICKS_PER_SECOND, World } from '../sim/world';
import { PHOTOS, photoUrl } from '../story/photos';
import { type Challenge, ROUTES, SITES } from '../story/sites';
import { deleteVillage, downloadSave, openSaveFile, type Place, PLACES, readSave, readSetting, savedDifficulty, type SavedGame, type VillageNote, villages, writeSave, writeSetting } from '../storage';
import { Glyph, type GlyphName } from './Glyph';
import { iconUrl, peopleIconUrl } from './icons';
import { IndusMap } from './IndusMap';
import { MainMenu } from './MainMenu';
import { CreditLine, Photo } from './Photo';
import { Rings } from './Rings';
import { Scene } from './Scene';
import { SCENE_FILES } from './sceneFiles';
import { ReadAloud } from './StoryPage';
import { useHud } from './store';

const VALLEY = {
  name: 'Open valley', line: 'A village of your own', age: 'About 2600 BCE',
  intro: ['Six people, a wide river and nobody to tell you what to do. A short tutorial shows the first steps.'],
  objectives: ['Plant a farm by the river', 'Raise a courtyard house', 'Become a town, then a city', 'Build the Great Bath'],
  hint: 'The land is made up. If you start again, you get a new one.',
};
const SHORT: Record<Challenge, string> = { gentle: 'Easy', medium: 'Medium', hard: 'Hard' };
const WATER: Record<'river' | 'streams' | 'coast', [GlyphName, string]> = { river: ['waves', 'River'], streams: ['drop', 'Seasonal streams'], coast: ['ship', 'Sea coast'] };
const landOf = (place: Place) => (place === 'valley' ? OPEN_LAND : LANDS[place]);
const soilOf = (dry: number) => (dry > 0.1 ? 'Dry land' : dry < -0.05 ? 'Green land' : 'Mild land');
const DIFFICULTY_GLYPHS: Record<Difficulty, GlyphName> = { easy: 'leaf', normal: 'sun', hard: 'spears' };

type Screen = 'title' | 'place' | 'difficulty' | 'villages' | 'trade';
type Villages = Partial<Record<Place, VillageNote>>;

export const nameOf = (place: Place) => (place === 'valley' ? VALLEY.name : SITES[place].name);
const challengeOf = (place: Place): Challenge => (place === 'valley' ? 'gentle' : SITES[place].challenge);
const pictureOf = (place: Place) => {
  const photo = place === 'valley' ? undefined : SITES[place].photo;
  return photo ? photoUrl(photo) : SCENE_FILES.still;
};
const lastPlace = (): Place => PLACES.find((p) => p === readSetting('place')) ?? 'valley';
const summary = (v: VillageNote) => `${AGES[v.age ?? 1].name}, ${v.people} people, year ${Math.floor(v.tick / TICKS_PER_SECOND / YEAR) + 1}`;

/** The first thing a player sees. From the title they go on to a new village, their old ones, or the trade map. */
export function StartScreen({ onPlay }: { onPlay: (place: Place, fresh: boolean) => void }) {
  const [mine, setMine] = useState<Villages>(villages);
  const [screen, setScreen] = useState<Screen>('title');
  const [place, setPlace] = useState<Place>(lastPlace);
  const [hovered, setHovered] = useState<Place | null>(null);
  const [route, setRoute] = useState<string | null>(null);
  const [reading, setReading] = useState<SiteId | null>(null);
  const menu = useHud((s) => s.menu);
  useEffect(playMenuMusic, []);

  const back = () => setScreen((s) => (s === 'difficulty' ? 'place' : 'title'));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (useHud.getState().menu) useHud.setState({ menu: null });
      else if (reading) setReading(null);
      else back();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [reading]);

  const last = mine[lastPlace()] ? lastPlace() : PLACES.find((p) => mine[p]);
  const again = (p: Place) => {
    setPlace(p);
    setScreen('difficulty');
  };
  const pick = (p: Place) => {
    setPlace(p);
    // In a small window the details lie below the cards, out of sight.
    if (matchMedia('(max-width: 1000px)').matches) setTimeout(() => document.querySelector('.details')?.scrollIntoView({ behavior: 'smooth' }));
  };
  const onMap = screen === 'place' || screen === 'difficulty' || screen === 'trade';
  return (
    <main className={`start ${screen}`}>
      {onMap ? (
        <IndusMap view={screen === 'trade' ? 'trade' : 'villages'} chosen={place} mine={mine} route={route} hovered={hovered} onHover={setHovered}
          onSite={(p) => screen === 'place' && setPlace(p)} onRoute={setRoute} />
      ) : <Scene />}

      {screen === 'title' && (
        <section className="title-menu" onPointerMove={carryLamp}>
          <i className="lamplight" aria-hidden />
          <h1>Age of Ancients</h1>
          <p className="motto">Build a village on the Indus, 4,500 years ago</p>
          <Rings />
          {last && (
            <button className="continue" onClick={() => onPlay(last, false)}>
              <img src={pictureOf(last)} alt="" />
              <span><small>Continue</small><b>{nameOf(last)}</b><small>{summary(mine[last]!)}</small></span>
            </button>
          )}
          <MenuButton icon="hut" main={!last} onClick={() => setScreen('place')}>New village</MenuButton>
          <MenuButton icon="village" onClick={() => setScreen('villages')}>My villages</MenuButton>
          <MenuButton icon="ship" onClick={() => setScreen('trade')}>Trade routes</MenuButton>
          <MenuButton icon="seal" onClick={() => useHud.setState({ menu: 'indus' })}>History</MenuButton>
          <MenuButton icon="tools" onClick={() => useHud.setState({ menu: 'settings' })}>Settings</MenuButton>
        </section>
      )}

      {screen === 'place' && (
        <>
          <Panel className="places" title="Choose a place" step={1} onBack={back}>
            <div className="place-list">
              {PLACES.map((p) => (
                <button key={p} className={`place-row${p === hovered ? ' hovered' : ''}`} aria-pressed={p === place} onClick={() => pick(p)} onPointerEnter={() => setHovered(p)} onPointerLeave={() => setHovered(null)}>
                  <img src={pictureOf(p)} alt="" />
                  <span><b>{nameOf(p)}</b><small>{(p === 'valley' ? VALLEY : SITES[p]).line}</small></span>
                  {mine[p] ? <em className="yours"><Glyph name="hut" />Yours</em> : <em className={challengeOf(p)}>{SHORT[challengeOf(p)]}</em>}
                </button>
              ))}
            </div>
          </Panel>
          <PlaceDetails key={place} place={place} saved={mine[place]} onRead={setReading} onNext={() => setScreen('difficulty')} onContinue={() => onPlay(place, false)} />
        </>
      )}

      {screen === 'difficulty' && <DifficultyStep place={place} saved={mine[place]} onBack={back} onBegin={() => onPlay(place, true)} />}

      {screen === 'villages' && (
        <Villages mine={mine} onBack={back} onContinue={(p) => onPlay(p, false)} onAgain={again} onNew={() => setScreen('place')} onLoaded={() => setMine(villages())}
          onDelete={(p) => {
            if (deleteVillage(p)) setMine(villages());
          }} />
      )}

      {screen === 'trade' && (
        <Panel className="trade-panel" title="Trade routes" onBack={back}>
          <p>Traders from the Indus cities travelled by ox cart, by river boat and across the sea, about 2600 to 1900 BCE. Choose a route.</p>
          <ul className="routes">
            {ROUTES.map((r) => (
              <li key={r.id}>
                <button aria-pressed={r.id === route} onClick={() => setRoute(r.id)}><img className="icon" src={iconUrl(r.icon as Resource)} alt="" /><b>{r.to}</b><small>{r.goods}</small></button>
                {r.id === route && <p>{r.about}</p>}
              </li>
            ))}
          </ul>
          <p className="key"><i /> by land or river <i className="sea" /> by sea. The lines show who was in contact. The exact ways are not known.</p>
        </Panel>
      )}

      {reading && <History site={SITES[reading]} onClose={() => setReading(null)} />}
      {menu && <MainMenu game={null} />}
    </main>
  );
}

/** The light of a lamp follows the mouse over the stone. */
function carryLamp(e: PointerEvent<HTMLElement>) {
  const lamp = e.currentTarget.querySelector<HTMLElement>('.lamplight')!;
  const box = e.currentTarget.getBoundingClientRect();
  lamp.style.transform = `translate(${e.clientX - box.left}px, ${e.clientY - box.top + e.currentTarget.scrollTop}px)`;
}

function MenuButton({ icon, main, onClick, children }: { icon: GlyphName; main?: boolean; onClick: () => void; children: ReactNode }) {
  return <button className={main ? 'menu-button main' : 'menu-button'} onClick={onClick}><Glyph name={icon} />{children}</button>;
}

/** A panel with a way back. Its heading takes the focus, so the keyboard and screen readers follow along. */
function Panel({ className, title, step, onBack, children }: { className: string; title: string; step?: 1 | 2; onBack: () => void; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <section className={`start-panel ${className}`}>
      <header>
        <button className="small back" onClick={onBack}><Glyph name="chevron" />Back</button>
        {step && <ol className="steps" aria-label="Steps">{['Place', 'Difficulty'].map((s, i) => <li key={s} aria-current={i + 1 === step ? 'step' : undefined}>{i + 1}. {s}</li>)}</ol>}
      </header>
      <h2 ref={heading} tabIndex={-1}>{title}</h2>
      {children}
    </section>
  );
}

function PlaceDetails({ place, saved, onRead, onNext, onContinue }: { place: Place; saved?: VillageNote; onRead: (site: SiteId) => void; onNext: () => void; onContinue: () => void }) {
  const site = place === 'valley' ? null : SITES[place];
  const about = site ?? VALLEY;
  const land = landOf(place);
  const challenge = challengeOf(place);
  const objectives = site ? site.objectives.map((o) => o.text) : VALLEY.objectives;
  const [water, waterName] = WATER[land.water];
  return (
    <section className="start-panel details" aria-live="polite">
      <div className="cover">
        <img src={pictureOf(place)} alt={site?.photo ? PHOTOS[site.photo].alt : ''} />
        {place !== 'valley' && <button className="small" onClick={() => onRead(place)}><Glyph name="tablet" />History</button>}
        <div><h2>{about.name}</h2><p>{about.line}</p></div>
      </div>
      {site?.photo && <CreditLine credit={PHOTOS[site.photo]} />}
      <ul className="facts">
        <li className={challenge}><Glyph name="star" />{SHORT[challenge]}</li>
        <li><Glyph name="tablet" />{about.age.replace(/^About /, '').replace(/^From about /, 'From ')}</li>
        <li><Glyph name={water} />{waterName}</li>
        <li><Glyph name="leaf" />{soilOf(land.dry)}</li>
      </ul>
      <p>{about.intro[0]}</p>
      <h3>Objectives</h3>
      <ul className="objectives">
        {objectives.map((text) => {
          const done = !!saved?.done?.includes(text);
          return <li key={text} className={done ? 'done' : ''}><i>{done && <Glyph name="check" />}</i>{text}</li>;
        })}
      </ul>
      {Object.entries(land.extra).map(([r, n]) => <p key={r} className="tip"><img className="icon" src={iconUrl(r as Resource)} alt="" /><span>You start with {n} extra {RESOURCE_NAMES[r as Resource].toLowerCase()}.</span></p>)}
      <p className="tip"><Glyph name="lamp" /><span>{about.hint}</span></p>
      <footer>
        {saved && <p className="saved"><img className="icon" src={peopleIconUrl('villager')} alt="" />Your village: {summary(saved)}</p>}
        <div className="row">
          {saved && <button className="main begin" onClick={onContinue}>Continue</button>}
          <button className={saved ? '' : 'main begin'} onClick={onNext}>{saved ? 'Start again' : 'Choose difficulty'}</button>
        </div>
      </footer>
    </section>
  );
}

function DifficultyStep({ place, saved, onBack, onBegin }: { place: Place; saved?: VillageNote; onBack: () => void; onBegin: () => void }) {
  const [chosen, setChosen] = useState(savedDifficulty);
  return (
    <Panel className="difficulty-panel" title="How hard should it be?" step={2} onBack={onBack}>
      <div className="difficulty-cards" role="group" aria-label="Difficulty">
        {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
          <button key={d} aria-pressed={chosen === d} onClick={() => {
            writeSetting('difficulty', d);
            setChosen(d);
          }}>
            <Glyph name={DIFFICULTY_GLYPHS[d]} />
            <b>{DIFFICULTIES[d].name}</b>
            <small>{DIFFICULTIES[d].about}</small>
          </button>
        ))}
      </div>
      <footer>
        {saved && <p className="warning">You already have a village here ({summary(saved)}). Starting again replaces it.</p>}
        <button className="main begin" onClick={onBegin}>{saved ? 'Replace it and begin' : `Begin in ${place === 'valley' ? 'the open valley' : nameOf(place)}`}</button>
      </footer>
    </Panel>
  );
}

function Villages(props: { mine: Villages; onBack: () => void; onContinue: (p: Place) => void; onAgain: (p: Place) => void; onDelete: (p: Place) => void; onNew: () => void; onLoaded: () => void }) {
  const { mine, onBack, onContinue, onAgain, onDelete, onNew, onLoaded } = props;
  const [asking, setAsking] = useState<Place | null>(null);
  // The last one played comes first.
  const list = PLACES.filter((p) => mine[p]).sort((a, b) => mine[b]!.at - mine[a]!.at);
  return (
    <Panel className="villages-panel" title="My villages" onBack={onBack}>
      {!list.length && <p>You have no villages yet.</p>}
      <ul className="village-list">
        {list.map((p) => {
          const v = mine[p]!;
          return (
            <li key={p}>
              <img src={pictureOf(p)} alt="" />
              <div>
                <h3>{nameOf(p)}</h3>
                <p>{summary(v)}</p>
                {v.at > 0 && <small>Last played {new Date(v.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</small>}
              </div>
              {asking === p ? (
                <div className="row" role="group" aria-label={`Delete ${nameOf(p)}`}>
                  <span className="short">Delete it for good?</span>
                  <button className="danger" onClick={() => onDelete(p)}>Delete</button>
                  <button autoFocus onClick={() => setAsking(null)}>Keep it</button>
                </div>
              ) : (
                <div className="row">
                  <button className="main" aria-label={`Continue ${nameOf(p)}`} onClick={() => onContinue(p)}>Continue</button>
                  <button aria-label={`Start ${nameOf(p)} again`} onClick={() => onAgain(p)}>Start again</button>
                  <button aria-label={`Save ${nameOf(p)} to a file`} onClick={() => { const saved = readSave(p); if (saved) downloadSave(saved); }}>Save to a file</button>
                  <button aria-label={`Delete ${nameOf(p)}`} onClick={() => setAsking(p)}>Delete</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <LoadFile mine={mine} onLoaded={onLoaded} />
      <footer><button onClick={onNew}>New village</button></footer>
    </Panel>
  );
}

/** Brings a village back from a file. It never replaces another one without asking. */
function LoadFile({ mine, onLoaded }: { mine: Villages; onLoaded: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ text: string; bad?: boolean; saved?: SavedGame }>({ text: '' });
  const keep = (saved: SavedGame) => {
    const place = saved.world.site ?? 'valley';
    const ok = writeSave(saved);
    setState(ok ? { text: `${nameOf(place)} is loaded.` } : { text: 'Loading failed: browser storage is full or off.', bad: true });
    if (ok) onLoaded();
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    setState({ text: 'Reading the file…' });
    try {
      const saved = await openSaveFile(file, (world) => void World.load(structuredClone(world)));
      const place = saved.world.site ?? 'valley';
      if (mine[place]) setState({ text: `You already have a village in ${nameOf(place)} (${summary(mine[place])}).`, saved });
      else keep(saved);
    } catch (e) {
      setState({ text: (e as Error).message, bad: true });
    }
  };
  return (
    <div className="load-file">
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
      <button onClick={() => input.current?.click()}>Load a village from a file</button>
      <p role="status" className={state.bad ? 'short' : ''}>{state.text}</p>
      {state.saved && <div className="row"><button className="danger" onClick={() => keep(state.saved!)}>Replace it</button><button onClick={() => setState({ text: '' })}>Keep mine</button></div>}
    </div>
  );
}

function History({ site, onClose }: { site: (typeof SITES)[SiteId]; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <div className="overlay">
      <article className="history" role="dialog" aria-modal="true" aria-label={`${site.name}: ${site.line}`}>
        <button ref={button} className="close" aria-label="Close" onClick={onClose}>×</button>
        <h1>{site.name}: {site.line.toLowerCase()}</h1>
        <p className="age">{site.age}. {site.modern}</p>
        <Rings />
        {site.intro.map((p) => <p key={p}>{p}</p>)}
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
