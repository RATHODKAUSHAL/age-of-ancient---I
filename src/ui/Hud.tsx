import { type ReactNode, useEffect, useState } from 'react';
import { type Game, SPEEDS } from '../Game';
import { SEASON_NAMES } from '../sim/climate';
import {
  BOATS, type BoatKind, BUILD_MENUS, type BuildMenuName, BUILDINGS, type BuildingKind, COPPER_TOOLS, CROPS, type Cost, FIGHTERS, FINE_GOODS, type FighterKind, FLOOD, GUARD_KINDS, GUARDS, HERD, HOMES, type HouseLevel, HOUSES,
  isLine, MENU_NAMES, RECIPES, RESOURCE_NAMES, RESOURCES, type Resource, shortOf, type Stock, VILLAGER, WORKPLACE_SLOTS, YEAR,
} from '../sim/defs';
import { SITES } from '../story/sites';
import { LESSONS } from '../tutorial';
import { ageOf, AGES, HOUSE_AGE } from '../sim/ages';
import { AgeButton, AgesWindow, MomentPage } from './Ages';
import { Mood, Needs, Requests } from './City';
import { anyIconUrl, iconUrl, menuIconUrl, peopleIconUrl, skyIconUrl } from './icons';
import { MainMenu } from './MainMenu';
import { Market } from './Market';
import { Partners, Voyages } from './Partners';
import { Minimap } from './Minimap';
import { Rings } from './Rings';
import { StoryPage } from './StoryPage';
import { type BuildingInfo, useHud, useHudFields } from './store';

const affordable = (stock: Stock, cost: Cost) => !shortOf(stock, cost).length;

/** The symbol that stands for a material. It is named for screen readers and on hover. */
function Icon({ resource }: { resource: Resource }) {
  return <img className="icon" src={iconUrl(resource)} alt={RESOURCE_NAMES[resource]} title={RESOURCE_NAMES[resource]} />;
}

/** The parts of a price the village cannot pay, such as "wood,stone". */
const missing = (stock: Stock, cost: Cost) => shortOf(stock, cost).join();

export function Price({ cost, short }: { cost: Cost; short: string }) {
  return (
    <span className="price">
      {RESOURCES.filter((r) => cost[r]).map((r) => (
        <span key={r} className={short.split(',').includes(r) ? 'short' : ''}>
          <Icon resource={r} />
          {cost[r]}
        </span>
      ))}
    </span>
  );
}

/** A button that shows its price and is disabled when it cannot be paid. */
function Action(props: { onClick: () => void; cost?: Cost; hotkey?: string; disabled?: boolean; children: ReactNode }) {
  const { onClick, cost, hotkey, disabled, children } = props;
  const short = useHud((s) => (cost ? missing(s.stock, cost) : ''));
  return (
    <button onClick={onClick} disabled={disabled || !!short}>
      <span>{children} {hotkey && <kbd>{hotkey}</kbd>}</span>
      {cost && <Price cost={cost} short={short} />}
    </button>
  );
}

export function Hud({ game, onRestart, onLeave }: { game: Game; onRestart: () => void; onLeave: () => void }) {
  return (
    // Keep keyboard focus on the game when buttons are clicked with the mouse. Pages with text and sliders behave as usual.
    <div className="hud" onMouseDown={(e) => (e.target as Element).closest('.overlay') || e.preventDefault()}>
      <div className="left">
        <Badge game={game} />
        <Requests game={game} />
        <Guide game={game} />
        <RaidButton game={game} />
        <TradersButton game={game} />
        <Voyages game={game} />
        <Notices />
      </div>
      <Goods />
      <div className="right">
        <Clock />
        <Catalogue game={game} />
      </div>
      <div className="corner">
        <Speeds game={game} />
        <Minimap game={game} />
      </div>
      <div className="bottom">
        <Panel game={game} />
        <Toolbar game={game} />
      </div>
      <MarketWindow game={game} />
      <Partners game={game} />
      <TrainBar game={game} />
      <AgesWindow game={game} />
      <StoryPage game={game} />
      <MomentPage game={game} onRestart={onRestart} onLeave={onLeave} />
      <MainMenu game={game} onRestart={onRestart} onLeave={onLeave} />
    </div>
  );
}

function Badge({ game }: { game: Game }) {
  const { place, people, guards, housing, idle } = useHudFields('place', 'people', 'guards', 'housing', 'idle');
  return (
    <header className="badge">
      <img className="portrait" src={game.thumbnails.center} alt="" />
      <div>
        <div className="title"><h1>{place === 'valley' ? 'Valley village' : SITES[place].name}</h1><Mood /></div>
        <p className={people >= housing ? 'short' : ''} title="People and homes"><img className="icon" src={peopleIconUrl('villager')} alt="" />{people} of {housing} homes filled</p>
        <div className="row">
          <button className="small" onClick={() => game.openMenu(useHud.getState().saving === 'off' ? 'settings' : 'story')}>☰ Menu</button>
          <button className="small" onClick={() => game.nextIdle()} disabled={!idle}>{idle} idle <kbd>.</kbd></button>
          {guards > 0 && <button className="small" onClick={() => game.selectGuards()}>{guards} {guards === 1 ? 'soldier' : 'soldiers'} <kbd>G</kbd></button>}
        </div>
      </div>
      <AgeButton />
    </header>
  );
}

/** Fine goods take up room only when there are some. */
const isShown = (r: Resource, amount: number) => amount > 0 || !(FINE_GOODS as readonly Resource[]).includes(r);

function Goods() {
  const { stock, hungry } = useHudFields('stock', 'hungry');
  return (
    <div className="goods-strip" role="group" aria-label="Goods in store">
      {RESOURCES.filter((r) => isShown(r, stock[r])).map((r) => (
        <span key={r} className={r === 'food' && hungry ? 'stat short' : 'stat'} title={RESOURCE_NAMES[r]}>
          <Icon resource={r} />
          <b>{stock[r]}</b>
        </span>
      ))}
    </div>
  );
}

/** Season, time of day and the next flood. */
function Clock() {
  const { seconds, season, hour, wet, weather, dayAndNight } = useHudFields('seconds', 'season', 'hour', 'wet', 'weather', 'dayAndNight');
  const t = seconds % YEAR;
  const flooding = t >= FLOOD.rise && t < FLOOD.end;
  const wait = Math.ceil(FLOOD.rise - t + (t >= FLOOD.end ? YEAR : 0));
  const night = dayAndNight && (hour < 0.24 || hour > 0.76);
  const raining = weather && wet > 0.1;
  const sign = raining ? 'rain' : night ? 'moon' : season === 'winter' || season === 'summer' || season === 'autumn' ? season : 'sun';
  return (
    <div className="clock">
      <img src={skyIconUrl(sign)} alt="" />
      <div>
        <b>{SEASON_NAMES[season]}{raining && season !== 'rains' ? ', rain' : ''}</b>
        <small>Year {Math.floor(seconds / YEAR) + 1}, {night ? 'night' : 'day'} {Math.floor(seconds / 120 + 0.3) + 1}</small>
      </div>
      <div className="flood">
        <small>{flooding ? 'River in flood' : `Flood in ${wait} s`}</small>
        <span className="river"><i style={{ width: `${(t / YEAR) * 100}%` }} /><u style={{ left: `${(FLOOD.rise / YEAR) * 100}%`, width: `${((FLOOD.end - FLOOD.rise) / YEAR) * 100}%` }} /></span>
      </div>
      <Fps />
    </div>
  );
}

function Speeds({ game }: { game: Game }) {
  const speed = useHud((s) => s.speed);
  return (
    <span className="speeds" role="group" aria-label="Game speed">
      {SPEEDS.map((s) => (
        <button key={s} className="small" aria-pressed={speed === s} aria-label={s ? `${s} times speed` : 'Pause'} onClick={() => game.setSpeed(s)}>
          {s ? `${s}×` : '❚❚'}
        </button>
      ))}
    </span>
  );
}

function Fps() {
  const { fps, showFps } = useHudFields('fps', 'showFps');
  return showFps && <span className="fps">{fps} fps</span>;
}

function RaidButton({ game }: { game: Game }) {
  const { phase, side, seconds, raiders } = useHud((s) => s.raid);
  if (phase === 'quiet') return null;
  return (
    <button className="raid" onClick={() => game.showRaid()}>
      {phase === 'here' ? `${raiders} raider${raiders > 1 ? 's' : ''} attacking` : `Raid from the ${side} in ${seconds}s`}
    </button>
  );
}

function TradersButton({ game }: { game: Game }) {
  const caravan = useHud((s) => s.caravan);
  if (caravan?.phase !== 'trading') return null;
  return <button className="traders" onClick={() => game.showTraders()}>Traders are here: {caravan.secondsLeft}s</button>;
}

/** The tutorial for new players, and after that the goals. */
function Guide({ game }: { game: Game }) {
  const step = useHud((s) => s.lesson);
  const asking = useHud((s) => s.needsOpen);
  if (asking) return <Needs />;
  if (step === null) return <Goals />;
  const { title, text, done } = LESSONS[step];
  return (
    <aside className="lesson" aria-live="polite">
      <small>Lesson {step + 1} of {LESSONS.length}</small>
      <h2>{title}</h2>
      <p>{text}</p>
      <button className="small" onClick={() => game.stopTutorial()}>{done ? 'Skip tutorial' : 'Start playing'}</button>
    </aside>
  );
}

function Goals() {
  const { goals, place } = useHudFields('goals', 'place');
  const won = goals.length > 0 && goals.every((g) => g.done);
  return (
    <aside className="goals">
      <h2>{won ? 'You reached every goal' : `${place === 'valley' ? 'Goals' : 'Objectives'}: ${goals.filter((g) => g.done).length} of ${goals.length}`}</h2>
      <ul>
        {(won ? goals : goals.filter((g) => !g.done).slice(0, 4)).map((g) => (
          <li key={g.text} className={g.done ? 'done' : ''}><span aria-hidden>{g.done ? '✓' : '○'}</span> {g.text}</li>
        ))}
      </ul>
    </aside>
  );
}

/** Each message stays for a few seconds of real time. */
function Notices() {
  const notices = useHud((s) => s.notices);
  const latest = notices.at(-1)?.id ?? 0;
  const [hiddenUpTo, setHidden] = useState(latest); // Skip old messages of a loaded game.
  useEffect(() => {
    const timer = setTimeout(() => setHidden((h) => Math.max(h, latest)), 7000);
    return () => clearTimeout(timer);
  }, [latest]);
  return (
    <div className="notices" role="status">
      {notices.filter((n) => n.id > hiddenUpTo).map((n) => <p key={n.id} className={n.tone}>{n.text}</p>)}
    </div>
  );
}

/** Appears only when there is something to do with what is chosen. */
function Panel({ game }: { game: Game }) {
  const { selected, title, doing, building, placing, placingNote } = useHudFields('selected', 'title', 'doing', 'building', 'placing', 'placingNote');
  if (placing) {
    return (
      <section className="panel" aria-label="Selection">
        <div className="info">
          <h2>Place: {BUILDINGS[placing].name}</h2>
          <p className={placingNote ? 'note' : ''}>{placingNote || BUILDINGS[placing].about}</p>
          <p>{isLine(placing) ? 'Click to add one at a time, or drag to draw a row.' : <>Click to build. <kbd>Shift</kbd> keeps going.</>} Right-click ends.</p>
        </div>
      </section>
    );
  }
  // The market has a window of its own.
  if (building?.building.kind === 'market' && building.building.progress >= 1) return null;
  if (building) return <section className="panel" aria-label="Selection"><BuildingPanel game={game} info={building} /></section>;
  if (!selected) return null;
  return (
    <section className="panel" aria-label="Selection">
      <div className="info">
        <h2>{title}</h2>
        <p>{doing}</p>
        <div className="row"><Action onClick={() => game.stopSelected()} hotkey="X">Stop</Action></div>
      </div>
    </section>
  );
}

/** The groups of buildings. One is open at a time. */
function Toolbar({ game }: { game: Game }) {
  const { category, lesson } = useHudFields('category', 'lesson');
  const hint = lesson === null ? undefined : LESSONS[lesson].build;
  return (
    <nav className="toolbar" aria-label="Build">
      {(Object.keys(BUILD_MENUS) as BuildMenuName[]).map((name) => (
        <button key={name} aria-pressed={category === name} className={hint && !category && (BUILD_MENUS[name] as BuildingKind[]).includes(hint) ? 'hint' : ''}
          onClick={() => game.openCategory(category === name ? null : name)}>
          <img src={menuIconUrl(name)} alt="" />
          {MENU_NAMES[name]}
        </button>
      ))}
    </nav>
  );
}

/** The buildings of the open group, with a picture and the price. */
function Catalogue({ game }: { game: Game }) {
  const { category, lesson } = useHudFields('category', 'lesson');
  if (!category) return null;
  const hint = lesson === null ? undefined : LESSONS[lesson].build;
  return (
    <section className="catalogue" aria-label={MENU_NAMES[category]}>
      <header>
        <h2>{MENU_NAMES[category]}</h2>
        <button className="close" aria-label="Close" onClick={() => game.openCategory(null)}>×</button>
      </header>
      <Rings />
      <div className="cards">
        {BUILD_MENUS[category].map((kind, i) => <Card key={kind} game={game} kind={kind} hotkey={String(i + 1)} hint={kind === hint} />)}
      </div>
    </section>
  );
}

function Card({ game, kind, hotkey, hint }: { game: Game; kind: BuildingKind; hotkey: string; hint: boolean }) {
  const def = BUILDINGS[kind];
  const short = useHud((s) => missing(s.stock, def.cost));
  const active = useHud((s) => s.placing === kind);
  const locked = useHud((s) => s.age < ageOf(kind));
  return (
    <button className={hint ? 'card hint' : locked ? 'card locked' : 'card'} aria-pressed={active} disabled={!!short || locked} onClick={() => game.startPlacing(kind)}>
      <img src={game.thumbnails[kind]} alt="" />
      <span className="name">{def.name}</span>
      <kbd>{hotkey}</kbd>
      {locked ? <span className="price"><img className="icon" src={anyIconUrl('learn-locked')} alt="" />Needs: {AGES[ageOf(kind)].name}</span> : <Price cost={def.cost} short={short} />}
      <small>{def.about}</small>
    </button>
  );
}

/** Floats above the main building or the army house. Every tap adds one more person to the queue. */
function TrainBar({ game }: { game: Game }) {
  const { building, people, housing } = useHudFields('building', 'people', 'housing');
  const b = building?.building;
  if (!b || b.progress < 1 || (b.kind !== 'center' && b.kind !== 'guardhouse')) return null;
  const now = b.kind === 'center' ? 'villager' : b.drafts[0];
  const full = b.queue >= (b.kind === 'center' ? VILLAGER.queue : GUARDS.queue);
  const waiting = b.arriving >= 1 && people >= housing;
  return (
    <div className="train-bar" ref={(el) => { game.trainBar = el; }} role="group" aria-label={b.kind === 'center' ? 'Make villagers' : 'Train soldiers'}>
      <div className="train-buttons">
        {b.kind === 'center'
          ? <TrainButton kind="villager" cost={VILLAGER.cost} time={VILLAGER.time} count={b.queue} progress={b.queue ? b.arriving : 0} full={full} onClick={() => game.train()} />
          : GUARD_KINDS.map((kind) => (
            <TrainButton key={kind} kind={kind} cost={FIGHTERS[kind].cost!} time={FIGHTERS[kind].time!} count={b.drafts.filter((k) => k === kind).length}
              progress={now === kind ? b.arriving : 0} full={full} onClick={() => game.draft(kind)} />
          ))}
      </div>
      {waiting && <p>No free home. Build a house{b.kind === 'guardhouse' ? ' or an army house' : ''}.</p>}
    </div>
  );
}

function TrainButton(props: { kind: FighterKind; cost: Cost; time: number; count: number; progress: number; full: boolean; onClick: () => void }) {
  const { kind, cost, time, count, progress, full, onClick } = props;
  const short = useHud((s) => missing(s.stock, cost));
  const { name, strong } = FIGHTERS[kind];
  return (
    <button className="train" onClick={onClick} disabled={full || !!short}
      title={`${name}: ${time < 1 ? 'under 1' : time} s${strong ? `, strong against ${FIGHTERS[strong].plural}` : ', works and can fight'}`}>
      <img src={peopleIconUrl(kind)} alt="" />
      <span>{name}</span>
      <Price cost={cost} short={short} />
      {count > 0 && <b className="count">{count}</b>}
      <i style={{ transform: `scaleX(${Math.min(1, progress)})` }} />
    </button>
  );
}

function BuildingPanel({ game, info }: { game: Game; info: BuildingInfo }) {
  const { people, housing, copperTools, caravan, age } = useHudFields('people', 'housing', 'copperTools', 'caravan', 'age');
  const { building: b, workers, hasWater, floodZone, dry, boats } = info;
  const def = BUILDINGS[b.kind];
  const ready = b.progress >= 1;
  const name = b.kind === 'house' ? HOUSES[b.level].name : def.name;
  const next = b.kind === 'house' && b.level < 4 ? HOUSES[(b.level + 1) as HouseLevel] : null;
  const nextAge = next ? HOUSE_AGE[(b.level + 1) as HouseLevel] : 1;
  const crop = CROPS[b.kind];
  const lines: string[] = [];
  if (!ready) lines.push(`Under construction: ${Math.floor(b.progress * 100)}%`);
  else if (b.hp < 100) lines.push(`Damaged: ${Math.floor(b.hp)}% sound. Right-click it with villagers to repair.`);
  if (ready && b.kind === 'house') lines.push(`Home for ${HOUSES[b.level].homes}.`);
  if (ready && HOMES[b.kind]) lines.push(`Home for ${HOMES[b.kind]}.`);
  if (ready && b.crop && crop) {
    lines.push({
      sow: `Being sown: ${Math.floor(b.crop.progress * 100)}%.`,
      grow: `Growing: ${Math.floor(b.crop.progress * 100)}%.`,
      ripe: `Ripe: ${b.crop.food} of ${crop.food} ${crop.gives ? RESOURCE_NAMES[crop.gives] : 'grain'} left.`,
    }[b.crop.stage]);
    if (dry) lines.push('Too dry to grow. Dig a canal from the river to bring water.');
    if (b.fertile) lines.push('Flood soil: grows faster.');
  }
  if (ready && b.herd !== undefined) lines.push(`${b.herd} of ${HERD.most} animals.${b.herd === 0 ? ' Herders will bring a new one.' : ''}`);
  if (ready && (crop || RECIPES[b.kind])) lines.push(`${workers} of ${crop?.slots ?? WORKPLACE_SLOTS} workers.`);
  if (ready && b.kind === 'dock') {
    const fishing = boats.fishing - (b.hull?.kind === 'fishing' ? 1 : 0);
    lines.push(`${b.ships ?? 0} trade ${b.ships === 1 ? 'ship' : 'ships'}, ${fishing} fishing ${fishing === 1 ? 'boat' : 'boats'}, ${workers} at work.`);
    if (b.hull) lines.push(`${BOATS[b.hull.kind].name} being built: ${Math.floor(b.hull.progress * 100)}%`);
    else if (boats.fishing > workers) lines.push('Right-click the landing with villagers: each sends out one boat.');
  }
  if (floodZone && !crop && !def.floodproof) lines.push('Stands on flood land.');
  if (b.queue) {
    lines.push(b.arriving >= 1 && people >= housing
      ? `${b.queue} waiting for a home. Build more houses.`
      : `${b.queue} on the way: ${Math.floor(Math.min(1, b.arriving) * 100)}%`);
  }
  if (b.upgrading !== null) lines.push(`Rebuilding as a ${next?.name.toLowerCase()}: ${Math.floor(b.upgrading * 100)}%`);
  if (ready && b.kind === 'tradingYard') lines.push(caravan ? `${caravan.name} ${{ coming: 'are on their way.', trading: `trade for ${caravan.secondsLeft}s more.`, leaving: 'are heading home.' }[caravan.phase]}` : 'Waiting for the next caravan.');
  return (
    <>
      <div className="info">
        <h2>{name}</h2>
        <p>{lines.join(' ') || def.about}</p>
      </div>
      <div className="row">
        {ready && b.kind === 'center' && !copperTools && <Action onClick={() => game.makeTools()} cost={COPPER_TOOLS.cost}>Copper tools</Action>}
        {ready && b.kind === 'tradingYard' && caravan?.phase === 'trading' && <Offers game={game} />}
        {ready && b.kind === 'dock' && (Object.keys(BOATS) as BoatKind[]).map((kind) => (
          <Action key={kind} onClick={() => game.buildBoat(kind)} cost={BOATS[kind].cost} disabled={!!b.hull || boats[kind] >= BOATS[kind].most}>{BOATS[kind].name} {boats[kind]}/{BOATS[kind].most}</Action>
        ))}
        {ready && (b.kind === 'dock' || b.kind === 'tradingYard') && <Action onClick={() => game.showPartners(true, b.kind === 'dock' ? 'river' : 'khetri')}>{b.kind === 'dock' ? 'Send a ship' : 'Send a cart'}</Action>}
        {ready && !!b.herd && <Action onClick={() => game.slaughter()}>Take one for <Icon resource="meat" />{HERD.meat}</Action>}
        {ready && next && b.upgrading === null && (
          <Action onClick={() => game.upgrade()} cost={next.cost} hotkey="U" disabled={!hasWater || nextAge > age}>
            {nextAge > age ? `${next.name}: needs the age ${AGES[nextAge].name}` : hasWater ? `Rebuild as ${next.name.toLowerCase()}` : 'Needs a well nearby'}
          </Action>
        )}
        <Action onClick={() => game.demolish()}>{ready ? 'Tear down' : 'Cancel and refund'}</Action>
      </div>
    </>
  );
}

function Offers({ game }: { game: Game }) {
  const stock = useHud((s) => s.stock);
  const offers = useHud((s) => s.caravan?.offers) ?? [];
  const list = (goods: Cost) => RESOURCES.filter((r) => goods[r]).map((r) => (
    <b key={r} className="goods"><Icon resource={r} />{goods[r]}</b>
  ));
  return offers.map((o, i) => (
    <button key={i} onClick={() => game.trade(i)} disabled={!o.left || !affordable(stock, o.give)}>
      <span className={affordable(stock, o.give) ? '' : 'short'}>Give {list(o.give)}</span>
      <span>Get {list(o.get)}</span>
      <span className="price">{o.left ? `${o.left} more` : 'All traded'}</span>
    </button>
  ));
}

function MarketWindow({ game }: { game: Game }) {
  const { building, placing } = useHudFields('building', 'placing');
  if (placing || !building || building.building.kind !== 'market' || building.building.progress < 1) return null;
  return <Market key={building.building.id} game={game} info={building} />;
}
