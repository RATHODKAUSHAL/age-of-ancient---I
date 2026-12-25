import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Game } from '../Game';
import { TRACKS, type TrackName } from '../audio/Music';
import { RESOURCES } from '../sim/defs';
import { CHAPTERS } from '../story/chapters';
import { DEVELOPER } from '../story/developer';
import { SOURCES, TOPICS } from '../story/indus';
import { ICON_CREDITS, PHOTOS } from '../story/photos';
import { CreditLine, Photo } from './Photo';
import { ChapterText, ReadAloud } from './StoryPage';
import { type MenuPage, useHud, useHudFields } from './store';

const PAGES: { id: MenuPage; title: string }[] = [
  { id: 'story', title: 'Story so far' },
  { id: 'settings', title: 'Settings' },
  { id: 'controls', title: 'Controls' },
  { id: 'music', title: 'Music' },
  { id: 'indus', title: 'The Indus civilisation' },
  { id: 'developer', title: 'About the developer' },
];

export function MainMenu({ game, onNewVillage }: { game: Game; onNewVillage: () => void }) {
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
  return (
    <div className="overlay">
      <div className="page book" role="dialog" aria-modal="true" aria-label="Menu">
        <nav aria-label="Menu">
          <button ref={resume} className="main" onClick={() => game.closeMenu()}>Resume <kbd>Esc</kbd></button>
          {PAGES.map((p) => (
            <button key={p.id} aria-current={p.id === page ? 'page' : undefined} onClick={() => game.openMenu(p.id)}>{p.title}</button>
          ))}
        </nav>
        <div className="content" ref={body}>
          {page === 'story' && <Story />}
          {page === 'settings' && <Settings game={game} onNewVillage={onNewVillage} />}
          {page === 'controls' && <Controls />}
          {page === 'music' && <MusicPage game={game} />}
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

function Settings({ game, onNewVillage }: { game: Game; onNewVillage: () => void }) {
  const { muted, volumes, raid, storyOn, showFps, saving } = useHudFields('muted', 'volumes', 'raid', 'storyOn', 'showFps', 'saving');
  const [asking, setAsking] = useState(false);
  return (
    <>
      <h1>Settings</h1>
      <h2>Sound</h2>
      <Switch on={!muted} onChange={() => game.toggleSound()}>All sound <kbd>M</kbd></Switch>
      <Volume value={volumes.effects} onChange={(v) => game.setVolume('effects', v)}>Effects and nature</Volume>
      <Volume value={volumes.music} onChange={(v) => game.setVolume('music', v)}>Music</Volume>
      <h2>Game</h2>
      <Switch on={raid.on} onChange={(on) => game.setRaids(on)}>Raiders attack the village</Switch>
      <Switch on={storyOn} onChange={(on) => game.setStory(on)}>Tell the story as the village grows</Switch>
      <Switch on={showFps} onChange={(on) => game.setShowFps(on)}>Show frames per second</Switch>
      <div className="row">
        <button onClick={() => { game.closeMenu(); game.startTutorial(); }}>Show tutorial</button>
        <button onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>Full screen on or off</button>
      </div>
      <h2>Your village</h2>
      <p className={saving === 'failed' ? 'short' : ''}>
        {{ on: 'It is saved in this browser every few seconds.', failed: 'Saving failed: browser storage is full or off.', off: 'Test map: not saved.' }[saving]}
      </p>
      {saving !== 'off' && (asking ? (
        <div className="row">
          <span>Give up this village?</span>
          <button onClick={onNewVillage}>Start new</button>
          <button onClick={() => setAsking(false)}>Keep playing</button>
        </div>
      ) : <div className="row"><button onClick={() => setAsking(true)}>New village</button></div>)}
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
  [['G'], 'All guards'],
  [['.'], 'Next villager with nothing to do'],
  [['X'], 'Stop'],
  [['1', '0'], 'Village buildings, from first to tenth'],
  [['Shift + 1', 'Shift + 4'], 'Defence buildings'],
  [['T'], 'Welcome a villager'],
  [['U'], 'Rebuild the chosen house'],
  [['H'], 'Back to the village'],
  [['Space'], 'Pause'],
  [['M'], 'Sound on or off'],
  [['Esc'], 'Cancel, or open this menu'],
];

function Controls() {
  return (
    <>
      <h1>Controls</h1>
      <table>
        <tbody>
          {KEYS.map(([keys, what]) => <tr key={what}><th scope="row">{keys.map((k) => <kbd key={k}>{k}</kbd>)}</th><td>{what}</td></tr>)}
        </tbody>
      </table>
    </>
  );
}

function MusicPage({ game }: { game: Game }) {
  const { track, volumes, muted } = useHudFields('track', 'volumes', 'muted');
  return (
    <>
      <h1>Music</h1>
      <p>Clay flutes and rattles have been found in Indus cities, and pictures hint at drums and harps. The music uses these four sounds. The tunes are new and are made up as they play, because no Harappan melody has survived.</p>
      <div className="row" role="group" aria-label="Music">
        {(Object.keys(TRACKS) as TrackName[]).map((name) => (
          <button key={name} aria-pressed={track === name} onClick={() => game.setTrack(name)}>{TRACKS[name].name}</button>
        ))}
      </div>
      <Volume value={volumes.music} onChange={(v) => game.setVolume('music', v)}>Volume</Volume>
      {muted && <p className="short">All sound is off. <button className="small" onClick={() => game.toggleSound()}>Turn it on</button></p>}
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
          <p>All photos come from Wikimedia Commons. They were made smaller, and those used as symbols were cropped.</p>
          <ul>
            {Object.entries(PHOTOS).map(([name, p]) => <li key={name}>{p.title}. <CreditLine credit={p} /></li>)}
            {RESOURCES.map((r) => <li key={r}>Symbol for {r}: {ICON_CREDITS[r].title}. <CreditLine credit={ICON_CREDITS[r]} /></li>)}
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
      <h1>About the developer</h1>
      {name && <h2>{name}</h2>}
      {about && <p>{about}</p>}
      {links.length > 0 && <ul>{links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer">{l.label}</a></li>)}</ul>}
      <h2>About this game</h2>
      <p>Age of Ancients is a village-building game set in the Indus valley about 4,500 years ago. It runs in the browser and was made with TypeScript, React and Three.js. The models, textures, sounds and music are all created in code. The photographs come from Wikimedia Commons.</p>
    </>
  );
}
