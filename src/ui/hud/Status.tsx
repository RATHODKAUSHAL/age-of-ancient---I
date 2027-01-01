import { type ReactNode, useState } from 'react';
import { type Game, SPEEDS } from '../../Game';
import { AGES } from '../../sim/ages';
import { SEASON_NAMES } from '../../sim/climate';
import { FLOOD, isFood, RESOURCE_NAMES, RESOURCES, type Resource, YEAR } from '../../sim/defs';
import { SITES } from '../../story/sites';
import { LESSONS } from '../../tutorial';
import { useNextAge } from '../Ages';
import { Glyph, type GlyphName } from '../Glyph';
import { moodIconUrl, skyIconUrl } from '../icons';
import { Icon, Price } from '../Price';
import { toggleSheet, useHud, useHudFields } from '../store';

/** Hides the cards below the name of the village. On a small screen they are a sheet that is asked for. */
const useFolded = () => useHud((s) => (s.small ? s.sheet !== 'city' : s.folded));

/** The name of the village, its people and their mood. */
export function Profile({ game }: { game: Game }) {
  const { place, people, housing, guards, happiness, age } = useHudFields('place', 'people', 'housing', 'guards', 'happiness', 'age');
  const title = useHud((s) => s.glory.title);
  const folded = useFolded();
  const face = happiness >= 70 ? 'happy' : happiness >= 40 ? 'calm' : 'worried';
  return (
    <header className="card profile">
      <img className="portrait" src={game.thumbnails.center} alt="" />
      <div>
        <h1>{place === 'valley' ? 'Valley village' : SITES[place].name}</h1>
        <p className="muted">{AGES[age].name}{title ? ` of King ${game.world.court.king?.name ?? ''} ${title}` : ', Indus Valley'}</p>
        <p className="facts">
          <span className={people >= housing ? 'short' : ''} title="People and homes"><Glyph name="hut" />{people} / {housing}</span>
          {guards > 0 && <button className="plain" title="Choose all soldiers (G)" onClick={() => game.selectGuards()}><Glyph name="shield" />{guards}</button>}
        </p>
      </div>
      <button className="plain mood" title="Happiness. Happy people work faster." onClick={() => game.openBook('people')}><img src={moodIconUrl(face)} alt="Happiness" />{happiness}%</button>
      <Fold folded={folded} label="Overview and goals" onClick={() => (useHud.getState().small ? toggleSheet('city') : useHud.setState({ folded: !folded }))} />
    </header>
  );
}

function Fold({ folded, label, onClick }: { folded: boolean; label: string; onClick: () => void }) {
  return <button className="plain fold" aria-expanded={!folded} aria-label={label} onClick={onClick}><Glyph name="chevron" /></button>;
}

/** A card with a title that folds away. */
function Card({ title, glyph, children }: { title: string; glyph: GlyphName; children: ReactNode }) {
  const [folded, setFolded] = useState(false);
  return (
    <section className="card list" aria-label={title}>
      <header><Glyph name={glyph} /><h2>{title}</h2><Fold folded={folded} label={title} onClick={() => setFolded(!folded)} /></header>
      {!folded && children}
    </section>
  );
}

function Line({ glyph, name, tone, title, onClick, children }: { glyph: GlyphName; name: string; tone?: 'good' | 'fair' | 'low'; title?: string; onClick?: () => void; children: ReactNode }) {
  const inside = <><Glyph name={glyph} /><span>{name}</span><b className={tone}>{children}</b></>;
  return onClick ? <button className="plain line" title={title} onClick={onClick}>{inside}</button> : <p className="line" title={title}>{inside}</p>;
}

const WORDS = { good: 'Good', fair: 'Fair', low: 'Low' };

/** How the city does, at a glance. */
export function Overview({ game }: { game: Game }) {
  const { stock, rates, hungry, needs, happiness, people, housing, guards, idle, ill } = useHudFields('stock', 'rates', 'hungry', 'needs', 'happiness', 'people', 'housing', 'guards', 'idle', 'ill');
  const next = useNextAge();
  const small = useHud((s) => s.small);
  const date = useHud((s) => dateOf(s.seconds, s.hour, s.dayAndNight));
  if (useFolded()) return null;
  const foods = RESOURCES.filter(isFood);
  const eaten = foods.reduce((sum, r) => sum + rates[r].out, 0);
  const lasts = eaten ? foods.reduce((sum, r) => sum + stock[r], 0) / eaten : Infinity;
  const food = hungry || lasts < 1 ? 'low' : lasts < 3 ? 'fair' : 'good';
  const met = needs.find((n) => n.name === 'water')?.met ?? 1;
  const water = met >= 0.9 ? 'good' : met >= 0.5 ? 'fair' : 'low';
  const villagers = Math.max(1, people - guards);
  const working = Math.round((1 - idle / villagers) * 100);
  const homes = Math.round((people / Math.max(1, housing)) * 100);
  return (
    <Card title="City overview" glyph="chart">
      {small && <Line glyph="sun" name="Date">{date}</Line>}
      <p className="line"><Glyph name="face" /><span>Happiness</span><span className="bar"><i className={happiness < 40 ? 'low' : ''} style={{ width: `${happiness}%` }} /></span><b>{happiness}%</b></p>
      <Line glyph="grain" name="Food supply" tone={food} title="How long the food in store lasts if nothing comes in">{hungry ? 'Hungry' : WORDS[food]}{Number.isFinite(lasts) && !hungry && <small> ({lasts < 1 ? '<1' : lasts > 99 ? '99+' : Math.floor(lasts)}m)</small>}</Line>
      <Line glyph="drop" name="Water supply" tone={water} title="Homes with water nearby">{WORDS[water]}</Line>
      {ill > 0 && <Line glyph="leaf" name="Health" tone={ill > people / 10 ? 'low' : 'fair'} title="Show the families" onClick={() => game.openBook('families')}>{ill} ill</Line>}
      {idle > 0
        ? <Line glyph="people" name="Employment" title="Show the next villager with nothing to do (.)" onClick={() => game.nextIdle()}><small>{idle} idle </small>{working}%</Line>
        : <Line glyph="people" name="Employment">{working}%</Line>}
      <Line glyph="hut" name="Housing" tone={homes >= 100 ? 'low' : undefined} title={homes >= 100 ? 'All homes are full. Build more.' : 'Homes that are filled'}>{homes}%</Line>
      {next && (next.ready
        ? <button className="main ripe" onClick={() => useHud.setState({ agesOpen: true, book: null })}><Glyph name="star" />Become a {next.name.toLowerCase()}!</button>
        : <Line glyph="star" name={`Way to ${next.name.toLowerCase()}`} title="Ages and learning (C)" onClick={() => useHud.setState({ agesOpen: true, book: null })}>{next.far}%</Line>)}
    </Card>
  );
}

/** The tutorial for new players, and after that the goals. */
export function Guide({ game }: { game: Game }) {
  const step = useHud((s) => s.lesson);
  const folded = useFolded();
  const fingers = useHud((s) => s.touch);
  const small = useHud((s) => s.small);
  // On a small screen a lesson that was read can make room; the next one opens again.
  const [read, setRead] = useState<number | null>(null);
  if (step === null) return folded ? null : <Goals />;
  const { title, text, touch, done } = LESSONS[step];
  return (
    <aside className="card lesson" aria-live="polite">
      <small className="muted">Lesson {step + 1} of {LESSONS.length}</small>
      {small && <Fold folded={read === step} label={title} onClick={() => setRead(read === step ? null : step)} />}
      <h2>{title}</h2>
      {(!small || read !== step) && (
        <>
          <p>{(fingers && touch) || text}</p>
          <button className="small" onClick={() => game.stopTutorial()}>{done ? 'Skip tutorial' : 'Start playing'}</button>
        </>
      )}
    </aside>
  );
}

function Goals() {
  const { goals, goalsDone, goalsAll } = useHudFields('goals', 'goalsDone', 'goalsAll');
  return (
    <Card title="Goals" glyph="trophy">
      {goals.map((g) => (
        <div key={g.text} className="goal-line">
          <p className="line"><i className="dot" /><span>{g.text}</span>{g.need > 1 && <b>{g.have} / {g.need}</b>}</p>
          <Price cost={g.reward} short="" />
        </div>
      ))}
      <p className="line muted"><Glyph name="check" /><span>Reached</span><b>{goalsDone} / {goalsAll}</b></p>
    </Card>
  );
}

/** What every village needs is always shown, other goods only when there are some. */
const BASIC: readonly Resource[] = ['food', 'wood', 'stone', 'clay', 'bricks', 'gold'];
const amount = new Intl.NumberFormat('en');
/** Short enough for a small screen, and never more than there is. */
const brief = (n: number) => (n < 1000 ? `${n}` : n < 100_000 ? `${Math.floor(n / 100) / 10}k` : `${Math.floor(n / 1000)}k`);

/** What lies in the stores, and how it changed in the last minute. */
export function Goods() {
  const { stock, rates, hungry, small } = useHudFields('stock', 'rates', 'hungry', 'small');
  return (
    <div className="card goods-strip" role="group" aria-label="Goods in store">
      {RESOURCES.filter((r) => stock[r] > 0 || BASIC.includes(r)).map((r) => {
        const change = rates[r].in - rates[r].out;
        return (
          <span key={r} className={r === 'food' && hungry ? 'stat short' : 'stat'} title={`${RESOURCE_NAMES[r]}: ${change < 0 ? '−' : '+'}${Math.abs(change)} in the last minute`}>
            <Icon resource={r} />
            <b>{small ? brief(stock[r]) : amount.format(stock[r])}</b>
            <small className={change < 0 ? 'low' : change ? 'good' : ''}>{change < 0 ? '−' : '+'}{Math.abs(change)}</small>
          </span>
        );
      })}
    </div>
  );
}

/** The year and the day, such as "Year 2, Night 3". */
function dateOf(seconds: number, hour: number, dayAndNight: boolean): string {
  const night = dayAndNight && (hour < 0.24 || hour > 0.76);
  return `Year ${Math.floor(seconds / YEAR) + 1}, ${night ? 'Night' : 'Day'} ${Math.floor(seconds / 120 + 0.3) + 1}`;
}

/** Season, day and the speed of the game. */
export function Clock({ game }: { game: Game }) {
  const { seconds, season, hour, wet, weather, dayAndNight, speed, fps, showFps } = useHudFields('seconds', 'season', 'hour', 'wet', 'weather', 'dayAndNight', 'speed', 'fps', 'showFps');
  const night = dayAndNight && (hour < 0.24 || hour > 0.76);
  const raining = weather && wet > 0.1;
  const sign = raining ? 'rain' : night ? 'moon' : season === 'winter' || season === 'summer' || season === 'autumn' ? season : 'sun';
  const faster = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] || 1;
  return (
    <div className="card clock">
      <img src={skyIconUrl(sign)} alt="" />
      <div>
        <b>{SEASON_NAMES[season]}{raining && season !== 'rains' ? ', rain' : ''}</b>
        <small>{dateOf(seconds, hour, dayAndNight)}{showFps && `, ${fps} fps`}</small>
      </div>
      <button className="round" aria-pressed={!speed} aria-label={speed ? 'Pause' : 'Go on'} title={`${speed ? 'Pause' : 'Go on'} (Space)`} onClick={() => game.setSpeed(speed ? 0 : 1)}><Glyph name={speed ? 'pause' : 'play'} /></button>
      <button className="round" aria-pressed={speed > 1} aria-label={`Speed ${speed}, change to ${faster}`} title="Faster" onClick={() => game.setSpeed(faster)}><Glyph name="forward" />{speed > 1 && <em>{speed}×</em>}</button>
    </div>
  );
}

/** Seconds until the river rises, or 0 while it is in flood. */
export function floodIn(seconds: number): number {
  const t = seconds % YEAR;
  return t >= FLOOD.rise && t < FLOOD.end ? 0 : Math.ceil(FLOOD.rise - t + (t >= FLOOD.end ? YEAR : 0));
}
