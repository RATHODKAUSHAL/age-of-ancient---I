import { type ReactNode, useEffect, useState } from 'react';
import { type Game, SPEEDS } from '../Game';
import { RESOURCE_COLORS } from '../render/UnitView';
import {
  BUILD_MENUS, type BuildMenuName, BUILDINGS, type BuildingKind, COPPER_TOOLS, CROPS, type Cost, FIGHTERS, FLOOD, GUARD_KINDS, GUARDS, type HouseLevel, HOUSES, RECIPES, RESOURCES, type Resource, type Stock,
  VILLAGER, WORKPLACE_SLOTS, YEAR,
} from '../sim/defs';
import { LESSONS } from '../tutorial';
import { type BuildingInfo, useHud, useHudFields } from './store';

const affordable = (stock: Stock, cost: Cost) => RESOURCES.every((r) => stock[r] >= (cost[r] ?? 0));

function Dot({ resource }: { resource: Resource }) {
  return <i className="dot" style={{ background: RESOURCE_COLORS[resource] }} />;
}

/** The parts of a price the village cannot pay, such as "wood,stone". */
const missing = (stock: Stock, cost: Cost) => RESOURCES.filter((r) => stock[r] < (cost[r] ?? 0)).join();

function Price({ cost, short }: { cost: Cost; short: string }) {
  return (
    <span className="price">
      {RESOURCES.filter((r) => cost[r]).map((r) => (
        <span key={r} className={short.split(',').includes(r) ? 'short' : ''}>
          <Dot resource={r} />
          {cost[r]} {r}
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

export function Hud({ game, onNewVillage }: { game: Game; onNewVillage: () => void }) {
  return (
    // Keep keyboard focus on the game when buttons are clicked with the mouse.
    <div onMouseDown={(e) => e.preventDefault()}>
      <TopBar game={game} />
      <div className="left">
        <Guide game={game} />
        <RaidButton game={game} />
        <TradersButton game={game} />
        <Notices />
      </div>
      <div className="right">
        <Menu game={game} onNewVillage={onNewVillage} />
        <Catalogue game={game} />
      </div>
      <section className="panel" aria-label="Selection"><Panel game={game} /></section>
    </div>
  );
}

function TopBar({ game }: { game: Game }) {
  const { stock, people, guards, housing, idle, hungry, seconds, speed } = useHudFields('stock', 'people', 'guards', 'housing', 'idle', 'hungry', 'seconds', 'speed');
  const t = seconds % YEAR;
  const flooding = t >= FLOOD.rise && t < FLOOD.end;
  const wait = Math.ceil(FLOOD.rise - t + (t >= FLOOD.end ? YEAR : 0));
  return (
    <header className="topbar">
      {RESOURCES.map((r) => (
        <span key={r} className={r === 'food' && hungry ? 'stat short' : 'stat'}>
          <Dot resource={r} />
          <b>{stock[r]}</b> {r}
        </span>
      ))}
      <span className={people >= housing ? 'stat short' : 'stat'} title="Villagers and homes"><b>{people}/{housing}</b> people</span>
      {guards > 0 && <button className="small" onClick={() => game.selectGuards()}>{guards} guards <kbd>G</kbd></button>}
      <button className="small" onClick={() => game.nextIdle()} disabled={!idle}>{idle} idle <kbd>.</kbd></button>
      <span className="year">
        Year {Math.floor(seconds / YEAR) + 1}
        <span className="river"><i style={{ width: `${(t / YEAR) * 100}%` }} /><u style={{ left: `${(FLOOD.rise / YEAR) * 100}%`, width: `${((FLOOD.end - FLOOD.rise) / YEAR) * 100}%` }} /></span>
        <span className="flood-text">{flooding ? 'River in flood' : `Flood in ${wait}s`}</span>
      </span>
      <span className="speeds" role="group" aria-label="Game speed">
        {SPEEDS.map((s) => (
          <button key={s} className="small" aria-pressed={speed === s} aria-label={s ? `${s} times speed` : 'Pause'} onClick={() => game.setSpeed(s)}>
            {s ? `${s}×` : 'Pause'}
          </button>
        ))}
      </span>
    </header>
  );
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
  const goals = useHud((s) => s.goals);
  const won = goals.length > 0 && goals.every((g) => g.done);
  return (
    <aside className="goals">
      <h2>{won ? 'Your village is now a city' : `Goals: ${goals.filter((g) => g.done).length} of ${goals.length}`}</h2>
      <ul>
        {(won ? goals : goals.filter((g) => !g.done).slice(0, 4)).map((g) => (
          <li key={g.text} className={g.done ? 'done' : ''}><span aria-hidden>{g.done ? '✓' : '○'}</span> {g.text}</li>
        ))}
      </ul>
    </aside>
  );
}

/** Saving is automatic; starting over asks first, because it replaces the saved village. */
function Menu({ game, onNewVillage }: { game: Game; onNewVillage: () => void }) {
  const raidsOn = useHud((s) => s.raid.on);
  const fps = useHud((s) => s.fps);
  const saving = useHud((s) => s.saving);
  const muted = useHud((s) => s.muted);
  const [asking, setAsking] = useState(false);
  return (
    <div className="menu">
      <div className="row">
        {saving === 'failed' && <span className="short">Saving failed: browser storage is full or off</span>}
        <span className="fps">{fps} fps</span>
        <button className="small" aria-pressed={!muted} onClick={() => game.toggleSound()}>Sound: {muted ? 'off' : 'on'} <kbd>M</kbd></button>
      </div>
      <details>
        <summary>Menu and controls</summary>
        <span>{{ on: 'Your village saves by itself.', failed: 'Your village is not being saved.', off: 'Test map: not saved.' }[saving]}</span>
        <div className="row">
          <button className="small" aria-pressed={raidsOn} onClick={() => game.setRaids(!raidsOn)}>Raids: {raidsOn ? 'on' : 'off'}</button>
          <button className="small" onClick={() => game.startTutorial()}>Show tutorial</button>
          {saving !== 'off' && !asking && <button className="small" onClick={() => setAsking(true)}>New village</button>}
        </div>
        {asking && (
          <div className="row">
            <span>Give up this village?</span>
            <button className="small" onClick={onNewVillage}>Start new</button>
            <button className="small" onClick={() => setAsking(false)}>Keep playing</button>
          </div>
        )}
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or screen edge: pan. Wheel: zoom</span>
        <span>Right-click: move, gather, hunt, build, repair or attack</span>
        <span><kbd>H</kbd> home, <kbd>E</kbd> all villagers, <kbd>G</kbd> all guards</span>
        <span><kbd>Shift</kbd> add to selection, <kbd>Esc</kbd> deselect</span>
        <span><kbd>Space</kbd> pause</span>
      </details>
    </div>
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

function Panel({ game }: { game: Game }) {
  const { selected, title, doing, building, thing, placing, placingNote } = useHudFields('selected', 'title', 'doing', 'building', 'thing', 'placing', 'placingNote');
  if (placing) {
    return (
      <div className="info">
        <h2>Place: {BUILDINGS[placing].name}</h2>
        <p className={placingNote ? 'note' : ''}>{placingNote || BUILDINGS[placing].about}</p>
        <p>{placing === 'wall' ? 'Hold and drag to draw.' : 'Click to build.'} <kbd>Shift</kbd> keeps going. Right-click cancels.</p>
      </div>
    );
  }
  if (building) return <BuildingPanel game={game} info={building} />;
  if (thing) {
    return (
      <div className="info">
        <h2>{thing.name}</h2>
        <p>{thing.text}</p>
      </div>
    );
  }
  return (
    <div className="info">
        <h2>{selected ? title : 'Nothing selected'}</h2>
        <p>{selected ? doing : 'Drag a box around villagers, then right-click a tree, rock, animal or building.'}</p>
        {selected > 0 && <div className="row"><Action onClick={() => game.stopSelected()} hotkey="X">Stop</Action></div>}
    </div>
  );
}

/** Everything that can be built, with a picture and the price. */
function Catalogue({ game }: { game: Game }) {
  const lesson = useHud((s) => s.lesson);
  const hint = lesson === null ? undefined : LESSONS[lesson].build;
  return (
    <details className="catalogue" open>
      <summary>Build</summary>
      {(Object.keys(BUILD_MENUS) as BuildMenuName[]).map((name) => (
        <section key={name} aria-label={name === 'village' ? 'Village' : 'Defence'}>
          <h3>{name === 'village' ? 'Village' : 'Defence'}</h3>
          <div className="cards">
            {BUILD_MENUS[name].map((kind, i) => (
              <Card key={kind} game={game} kind={kind} hotkey={`${name === 'defence' ? '⇧' : ''}${(i + 1) % 10}`} hint={kind === hint} />
            ))}
          </div>
        </section>
      ))}
    </details>
  );
}

function Card({ game, kind, hotkey, hint }: { game: Game; kind: BuildingKind; hotkey: string; hint: boolean }) {
  const def = BUILDINGS[kind];
  const short = useHud((s) => missing(s.stock, def.cost));
  const active = useHud((s) => s.placing === kind);
  return (
    <button title={def.about} className={hint ? 'card hint' : 'card'} aria-pressed={active} disabled={!!short} onClick={() => game.startPlacing(kind)}>
      <img src={game.thumbnails[kind]} alt="" />
      <span className="name">{def.name}</span>
      <kbd>{hotkey}</kbd>
      <Price cost={def.cost} short={short} />
    </button>
  );
}

function BuildingPanel({ game, info }: { game: Game; info: BuildingInfo }) {
  const { people, housing, copperTools, caravan } = useHudFields('people', 'housing', 'copperTools', 'caravan');
  const { building: b, workers, hasWater, floodZone } = info;
  const def = BUILDINGS[b.kind];
  const ready = b.progress >= 1;
  const name = b.kind === 'house' ? HOUSES[b.level].name : def.name;
  const next = b.kind === 'house' && b.level < 3 ? HOUSES[(b.level + 1) as HouseLevel] : null;
  const crop = CROPS[b.kind];
  const lines: string[] = [];
  if (!ready) lines.push(`Under construction: ${Math.floor(b.progress * 100)}%`);
  else if (b.hp < 100) lines.push(`Damaged: ${Math.floor(b.hp)}% sound. Right-click it with villagers to repair.`);
  if (ready && b.kind === 'house') lines.push(`Home for ${HOUSES[b.level].homes}.`);
  if (ready && b.crop && crop) {
    lines.push({
      sow: `Being sown: ${Math.floor(b.crop.progress * 100)}%.`,
      grow: `Growing: ${Math.floor(b.crop.progress * 100)}%.`,
      ripe: `Ripe: ${b.crop.food} of ${crop.food} food left.`,
    }[b.crop.stage]);
    if (b.fertile) lines.push('Flood soil: grows faster.');
  }
  if (ready && (crop || RECIPES[b.kind])) lines.push(`${workers} of ${crop?.slots ?? WORKPLACE_SLOTS} workers.`);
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
        {ready && b.kind === 'storehouse' && (
          <>
            <Action onClick={() => game.train()} cost={VILLAGER.cost} hotkey="T" disabled={b.queue >= VILLAGER.queue}>Welcome villager</Action>
            {!copperTools && <Action onClick={() => game.makeTools()} cost={COPPER_TOOLS.cost}>Copper tools</Action>}
          </>
        )}
        {ready && b.kind === 'guardhouse' && GUARD_KINDS.map((kind) => (
          <Action key={kind} onClick={() => game.draft(kind)} cost={FIGHTERS[kind].cost} disabled={b.queue >= GUARDS.queue}>
            {FIGHTERS[kind].name} <small>beats {FIGHTERS[FIGHTERS[kind].strong!].plural}</small>
          </Action>
        ))}
        {ready && b.kind === 'tradingYard' && caravan?.phase === 'trading' && <Offers game={game} />}
        {ready && next && b.upgrading === null && (
          <Action onClick={() => game.upgrade()} cost={next.cost} hotkey="U" disabled={!hasWater}>
            {hasWater ? `Rebuild as ${next.name.toLowerCase()}` : 'Needs a well nearby'}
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
    <b key={r} className="goods"><Dot resource={r} />{goods[r]} {r}</b>
  ));
  return offers.map((o, i) => (
    <button key={i} onClick={() => game.trade(i)} disabled={!o.left || !affordable(stock, o.give)}>
      <span className={affordable(stock, o.give) ? '' : 'short'}>Give {list(o.give)}</span>
      <span>Get {list(o.get)}</span>
      <span className="price">{o.left ? `${o.left} more` : 'All traded'}</span>
    </button>
  ));
}
