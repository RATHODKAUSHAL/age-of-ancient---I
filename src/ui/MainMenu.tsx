import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Game } from '../Game';
import { GRAPHICS, type Graphics } from '../storage';
import { TRACKS, type TrackName } from '../audio/Music';
import { CHAPTERS } from '../story/chapters';
import { DEVELOPER } from '../story/developer';
import { SOURCES, TOPICS } from '../story/indus';
import { PHOTOS, TEXTURE_CREDITS } from '../story/photos';
import { CreditLine, Photo } from './Photo';
import { ChapterText, ReadAloud } from './StoryPage';
import { type Choices, LATER, type MenuPage, useHud, useHudFields } from './store';

const PAGES: { id: MenuPage; title: string }[] = [
  { id: 'story', title: 'Story so far' },
  { id: 'indus', title: 'History' },
  { id: 'settings', title: 'Settings' },
];
/** The parts of the settings. */
const TABS: { id: MenuPage; title: string }[] = [
  { id: 'settings', title: 'Game' },
  { id: 'music', title: 'Sound and music' },
  { id: 'controls', title: 'Controls' },
  { id: 'developer', title: 'About' },
];

/** The book of pages. It opens over a running game, and over the start screen, where there is no game yet. */
export function MainMenu({ game, onRestart, onLeave }: { game: Game | null; onRestart?: () => void; onLeave?: () => void }) {
  const page = useHud((s) => s.menu);
  const body = useRef<HTMLDivElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const open = page !== null;
  useEffect(() => {
    if (open) resume.current?.focus();
  }, [open]);
  // Newer browsers return a promise from scrollTo, which must not become the effect's result.
  useEffect(() => {
    void body.current?.scrollTo(0, 0);
  }, [page]);
  if (!page) return null;
  const close = () => (game ? game.closeMenu() : useHud.setState({ menu: null }));
  const choices = game ?? LATER;
  const show = (id: MenuPage) => (game ? game.openMenu(id) : useHud.setState({ menu: id }));
  const inSettings = TABS.some((t) => t.id === page);
  return (
    <div className="overlay">
      <div className="page book" role="dialog" aria-modal="true" aria-label="Menu">
        <nav aria-label="Menu">
          <button ref={resume} className="main" onClick={close}>{game ? 'Resume' : 'Back'} <kbd>Esc</kbd></button>
          {onLeave && <button onClick={onLeave}>Main menu</button>}
          {PAGES.filter((p) => game || p.id !== 'story').map((p) => (
            <button key={p.id} aria-current={p.id === page || (p.id === 'settings' && inSettings) ? 'page' : undefined} onClick={() => show(p.id)}>{p.title}</button>
          ))}
        </nav>
        <div className="content" ref={body}>
          {inSettings && (
            <div className="topics settings-tabs" role="group" aria-label="Settings">
              {TABS.map((t) => <button key={t.id} aria-pressed={t.id === page} onClick={() => show(t.id)}>{t.title}</button>)}
            </div>
          )}
          {page === 'story' && <Story />}
          {page === 'settings' && <Settings game={game} choices={choices} onRestart={onRestart} />}
          {page === 'controls' && <Controls />}
          {page === 'music' && <MusicPage game={choices} />}
          {page === 'indus' && <Indus onPage={() => body.current?.scrollTo(0, 0)} />}
          {page === 'developer' && <Developer />}
        </div>
      </div>
    </div>
  );
}

function Story() {
  const told = useHud((s) => s.told);
  const chapters = CHAPTERS.filter((c) => told.includes(c.id));
  return (
    <>
      <h1>Story so far</h1>
      <p>{told.length} of {CHAPTERS.length} chapters. {told.length < CHAPTERS.length && 'New chapters open as your village grows.'}</p>
      {chapters.map((c) => <section key={c.id} className="story"><h2>{c.title}</h2><ChapterText chapter={c} /></section>)}
    </>
  );
}

function Switch({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return <label className="setting"><span>{children}</span><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /></label>;
}

function Volume({ value, onChange, children }: { value: number; onChange: (v: number) => void; children: ReactNode }) {
  return (
    <label className="setting">
      <span>{children}</span>
      <input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{Math.round(value * 100)}%</output>
    </label>
  );
}

const GRAPHICS_NAMES: Record<Graphics, [string, string]> = {
  low: ['Low', 'For phones and older computers: a softer picture, simple ground and short shadows.'],
  medium: ['Medium', 'Blended ground, trodden paths and dirt on the walls. Right for most computers.'],
  high: ['High', 'Adds bumps on walls, roofs and ground, and sharper shadows. Best with a graphics card.'],
};

function Settings({ game, choices, onRestart }: { game: Game | null; choices: Choices; onRestart?: () => void }) {
  const { raid, storyOn, showFps, saving, dayAndNight, weather, graphics } = useHudFields('raid', 'storyOn', 'showFps', 'saving', 'dayAndNight', 'weather', 'graphics');
  const [asking, setAsking] = useState(false);
  return (
    <>
      <h1>Settings</h1>
      <h2>Graphics</h2>
      <div className="row" role="group" aria-label="Graphics">
        {GRAPHICS.map((g) => <button key={g} aria-pressed={graphics === g} onClick={() => choices.setGraphics(g)}>{GRAPHICS_NAMES[g][0]}</button>)}
      </div>
      <p>{GRAPHICS_NAMES[graphics][1]}</p>
      <h2>Game</h2>
      <Switch on={dayAndNight} onChange={(on) => choices.setDayAndNight(on)}>Day and night</Switch>
      <Switch on={weather} onChange={(on) => choices.setWeather(on)}>Show seasons and rain</Switch>
      {game && <Switch on={raid.on} onChange={(on) => game.setRaids(on)}>Raiders attack the village</Switch>}
      <Switch on={storyOn} onChange={(on) => choices.setStory(on)}>Tell the story as the village grows</Switch>
      <Switch on={showFps} onChange={(on) => choices.setShowFps(on)}>Show frames per second</Switch>
      <div className="row">
        {game && <button onClick={() => { game.closeMenu(); game.startTutorial(); }}>Show tutorial</button>}
        {/* Not on an iPhone. */}
        {document.fullscreenEnabled && <button onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>Full screen on or off</button>}
      </div>
      {game && (
        <>
          <h2>Your village</h2>
          <p className={saving === 'failed' ? 'short' : ''}>
            {{ on: 'It is saved in this browser every few seconds. Other villages keep their own place.', failed: 'Saving failed: browser storage is full or off.', off: 'Test map: not saved.' }[saving]}
          </p>
          <div className="row"><button onClick={() => game.download()}>Save to a file</button></div>
          <p>You can load the file under “My villages” in the main menu, also on another computer.</p>
          {saving !== 'off' && onRestart && (asking ? (
            <div className="row">
              <span>Give up this village?</span>
              <button onClick={onRestart}>Start again</button>
              <button onClick={() => setAsking(false)}>Keep playing</button>
            </div>
          ) : <div className="row"><button onClick={() => setAsking(true)}>Start this village again</button></div>)}
        </>
      )}
    </>
  );
}

const KEYS: [string[], string][] = [
  [['W', 'A', 'S', 'D'], 'Move the view. The screen edges and the small map work too.'],
  [['Wheel'], 'Zoom in and out'],
  [['Left click'], 'Choose a person, building, animal, tree or rock'],
  [['Drag'], 'Draw a box around people'],
  [['Double click'], 'Choose everyone in view'],
  [['Right click'], 'Walk, gather, hunt, build, repair or attack'],
  [['Shift'], 'Add to those chosen, or keep placing buildings'],
  [['E'], 'All villagers'],
  [['G'], 'All soldiers'],
  [['.'], 'Next villager with nothing to do'],
  [['X'], 'Stop'],
  [['B'], 'Open or close the buildings'],
  [['1', '7'], 'Open a group of buildings. With a group open, choose a building from it.'],
  [['T'], 'Make a villager in the main building. Click the building itself, or an army house, to see everyone it can train.'],
  [['U'], 'Rebuild the chosen house'],
  [['R'], 'Auto mode on or off: the village runs itself. You can still give orders.'],
  [['F'], 'Chosen soldiers hold their place'],
  [['P'], 'Chosen soldiers walk to and fro: then click where to'],
  [['H'], 'Back to the village'],
  [['Z'], 'Small map: the land around, or all of it'],
  [['V'], 'Show water, happiness, streets or flood risk on the ground'],
  [['O'], 'Court: the royal family, the officers and the palace'],
  [['Y'], 'Rule: taxes, laws, feasts and quarters'],
  [['J'], 'People: what they want and where they work'],
  [['I'], 'Economy: goods and trade'],
  [['N'], 'Other cities'],
  [['K'], 'What your people learned'],
  [['L'], 'All messages'],
  [['Space'], 'Pause'],
  [['M'], 'Sound on or off'],
  [['C'], 'Ages and learning'],
  [['Q'], 'Play as the king, or go back above the village. A click on the king works too.'],
  [['O'], 'In the same book, Glory shows titles, challenges, gifts, ruins and the ways to win. Seals is the album.'],
  [['Esc'], 'Cancel, or open this menu'],
];
const KING_KEYS: [string[], string][] = [
  [['W', 'A', 'S', 'D'], 'Walk or ride. The mouse or the arrow keys turn the view.'],
  [['Shift'], 'Run, or gallop'],
  [['Left click', 'Space'], 'Strike or shoot. Hold it to go on.'],
  [['Right click'], 'Hold up the shield. Not with the bow.'],
  [['1', '4'], 'Sword, spear, bow or mace'],
  [['R'], 'Mount or get off the horse, or call it'],
  [['H'], 'Call the horse'],
  [['F'], 'Soldiers follow the king, or stop following'],
  [['C'], 'Walk in disguise and hear what people think. Only on foot.'],
  [['E'], 'Manage a building, send people to work, take meat, listen to somebody, explore a ruin, or do a duty: see the line on the screen'],
  [['Tab'], 'Free the mouse to build and give orders from the ground, and take it back'],
  [['Wheel'], 'Move the view closer or further away'],
];

const FINGERS: [string[], string][] = [
  [['Drag'], 'Move the view'],
  [['Pinch'], 'Zoom in and out'],
  [['Tap'], 'Choose a person, building, animal, tree or rock. With people chosen, it tells them where to go or what to do.'],
  [['Double tap'], 'On a person: choose everyone on the screen'],
  [['Box button'], 'Then drag around the people you want'],
  [['×'], 'On the card of whoever is chosen: choose nobody'],
  [['Building'], 'Tap or drag to move it, then press Build here. Walls, streets and canals: drag a row. Two fingers move the view.'],
  [['King'], 'The left thumb walks, or runs at the edge. Drag elsewhere to look around. The buttons on the right strike and hold up the shield.'],
];

function Controls() {
  const touch = useHud((s) => s.touch);
  const row = ([keys, what]: [string[], string]) => <tr key={what}><th scope="row">{keys.map((k) => <kbd key={k}>{k}</kbd>)}</th><td>{what}</td></tr>;
  return (
    <>
      <h1>Controls</h1>
      {touch && <><h2>With fingers</h2><table><tbody>{FINGERS.map(row)}</tbody></table><h2>With mouse and keyboard</h2></>}
      <table>
        <tbody>
          {KEYS.map(row)}
        </tbody>
      </table>
      <h2>As the king</h2>
      <table><tbody>{KING_KEYS.map(row)}</tbody></table>
    </>
  );
}

function MusicPage({ game }: { game: Choices }) {
  const { track, volumes, muted } = useHudFields('track', 'volumes', 'muted');
  return (
    <>
      <h1>Sound and music</h1>
      <Switch on={!muted} onChange={() => game.toggleSound()}>All sound <kbd>M</kbd></Switch>
      <Volume value={volumes.effects} onChange={(v) => game.setVolume('effects', v)}>Effects and nature</Volume>
      <Volume value={volumes.music} onChange={(v) => game.setVolume('music', v)}>Music</Volume>
      <h2>Tune</h2>
      <p>Clay flutes and rattles have been found in Indus cities, and pictures hint at drums and harps. The music uses these four sounds. The tunes are new and are made up as they play, because no Harappan melody has survived.</p>
      <div className="row" role="group" aria-label="Music">
        {(Object.keys(TRACKS) as TrackName[]).map((name) => (
          <button key={name} aria-pressed={track === name} onClick={() => game.setTrack(name)}>{TRACKS[name].name}</button>
        ))}
      </div>
    </>
  );
}

function Indus({ onPage }: { onPage: () => void }) {
  const [id, setId] = useState(TOPICS[0].id);
  const topic = TOPICS.find((t) => t.id === id);
  const show = (next: string) => {
    setId(next);
    onPage();
  };
  const next = TOPICS[TOPICS.findIndex((t) => t.id === id) + 1];
  return (
    <>
      <h1>The Indus civilisation</h1>
      <div className="topics" role="group" aria-label="Topics">
        {TOPICS.map((t) => <button key={t.id} className="small" aria-pressed={t.id === id} onClick={() => show(t.id)}>{t.title}</button>)}
        <button className="small" aria-pressed={id === 'sources'} onClick={() => show('sources')}>Sources and photos</button>
      </div>
      {topic ? (
        <section>
          <h2>{topic.title}</h2>
          <div className="photos">{topic.photos.map((p) => <Photo key={p} name={p} />)}</div>
          {topic.text.map((p) => <p key={p}>{p}</p>)}
          <div className="row">
            {next && <button className="main" onClick={() => show(next.id)}>Next: {next.title}</button>}
            <ReadAloud key={topic.id} text={topic.text.join(' ')} />
          </div>
        </section>
      ) : (
        <section>
          <h2>Sources</h2>
          <ul>{SOURCES.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
          <h2>Photos</h2>
          <p>All photos come from Wikimedia Commons. They were made smaller.</p>
          <ul>
            {Object.entries(PHOTOS).map(([name, p]) => <li key={name}>{p.title}. <CreditLine credit={p} /></li>)}
          </ul>
          <h2>Surfaces in the game</h2>
          <p>The pictures below were made smaller and changed so that they repeat.</p>
          <ul>
            {TEXTURE_CREDITS.map((c) => <li key={c.page}>{c.title}. <CreditLine credit={c} /></li>)}
            <li>Coasts and rivers of the map: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>, public domain</li>
          </ul>
        </section>
      )}
    </>
  );
}

function Developer() {
  const { name, about, links } = DEVELOPER;
  return (
    <>
      <h1>About</h1>
      {name && <h2>{name}</h2>}
      {about && <p>{about}</p>}
      {links.length > 0 && <ul>{links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer">{l.label}</a></li>)}</ul>}
      <h2>About this game</h2>
      <p>Age of Ancients is a village-building game set in the Indus valley about 4,500 years ago. It runs in the browser and was made with TypeScript, React and Three.js. The models, symbols, sounds and music are created in code. Photographs come from Wikimedia Commons, surfaces from Poly Haven, and coastlines from Natural Earth.</p>
    </>
  );
}
