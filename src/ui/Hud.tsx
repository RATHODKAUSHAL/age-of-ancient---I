import { type ReactNode, useEffect, useState } from 'react';
import { type Game, SPEEDS } from '../Game';
import { RESOURCE_COLORS } from '../render/UnitView';
import {
  BUILD_MENUS, type BuildMenuName, BUILDINGS, type BuildingKind, COPPER_TOOLS, type Cost, FIGHTERS, FLOOD, GUARD_KINDS, GUARDS, type HouseLevel, HOUSES, RECIPES, RESOURCES, type Resource, type Stock,
  VILLAGER, WORKPLACE_SLOTS, YEAR,
} from '../sim/defs';
import { type BuildingInfo, useHud } from './store';

const affordable = (stock: Stock, cost: Cost) => RESOURCES.every((r) => stock[r] >= (cost[r] ?? 0));

function Dot({ resource }: { resource: Resource }) {
  return <i className="dot" style={{ background: RESOURCE_COLORS[resource] }} />;
}

function Price({ cost, stock }: { cost: Cost; stock: Stock }) {
  return (
    <span className="price">
      {RESOURCES.filter((r) => cost[r]).map((r) => (
        <span key={r} className={stock[r] < cost[r]! ? 'short' : ''}>
          <Dot resource={r} />
          {cost[r]} {r}
        </span>
      ))}
    </span>
  );
}

/** A button that shows its price and is disabled when it cannot be paid. */
function Action(props: { onClick: () => void; cost?: Cost; hotkey?: string; disabled?: boolean; children: ReactNode }) {
  const stock = useHud((s) => s.stock);
  const { onClick, cost, hotkey, disabled, children } = props;
  return (
    <button onClick={onClick} disabled={disabled || (cost && !affordable(stock, cost))}>
      <span>{children} {hotkey && <kbd>{hotkey}</kbd>}</span>
      {cost && <Price cost={cost} stock={stock} />}
    </button>
  );
}

export function Hud({ game, onNewVillage }: { game: Game; onNewVillage: () => void }) {
  return (
    // Keep keyboard focus on the game when buttons are clicked with the mouse.
    <div onMouseDown={(e) => e.preventDefault()}>
      <TopBar game={game} />
      <div className="side">
        <RaidButton game={game} />
        <TradersButton game={game} />
        <Goals />
        <Menu game={game} onNewVillage={onNewVillage} />
        <Help />
      </div>
      <Notices />
      <section className="panel" aria-label="Selection"><Panel game={game} /></section>
    </div>
  );
}

function TopBar({ game }: { game: Game }) {
  const { stock, people, guards, housing, idle, hungry, seconds, speed } = useHud();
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
  const [asking, setAsking] = useState(false);
  return (
    <div className="menu">
      <span className={saving === 'failed' ? 'short' : ''}>
        {{ on: 'Saves by itself', failed: 'Saving failed: browser storage is full or off', off: 'Test map: not saved' }[saving]}
      </span>
      <span className="fps">{fps} fps</span>
      <button className="small" aria-pressed={raidsOn} onClick={() => game.setRaids(!raidsOn)}>Raids: {raidsOn ? 'on' : 'off'}</button>
      {saving !== 'off' && (asking ? (
        <span className="row">
          <span>Give up this village?</span>
          <button className="small" onClick={onNewVillage}>Start new</button>
          <button className="small" onClick={() => setAsking(false)}>Keep playing</button>
        </span>
      ) : (
        <button className="small" onClick={() => setAsking(true)}>New village</button>
      ))}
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
  const { selected, workers, title, doing, building, node, placing, placingNote } = useHud();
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
  if (node) {
    return (
      <div className="info">
        <h2>{node.name}</h2>
        <p>{node.amount} {node.resource} left. Select villagers, then right-click it.</p>
      </div>
    );
  }
  return (
    <>
      <div className="info">
        <h2>{selected ? title : 'Build'}</h2>
        <p>{selected ? doing : 'Drag a box around villagers, then right-click a tree, clay bank, animal or building.'}</p>
        {selected > 0 && <div className="row"><Action onClick={() => game.stopSelected()} hotkey="X">Stop</Action></div>}
      </div>
      {(!selected || workers > 0) && <BuildMenu game={game} />}
    </>
  );
}

function BuildMenu({ game }: { game: Game }) {
  const stock = useHud((s) => s.stock);
  const menu = useHud((s) => s.menu);
  const kinds: readonly BuildingKind[] = BUILD_MENUS[menu];
  return (
    <div className="build">
      <span className="tabs" role="group" aria-label="Build menu">
        {(Object.keys(BUILD_MENUS) as BuildMenuName[]).map((name) => (
          <button key={name} className="small" aria-pressed={menu === name} onClick={() => useHud.setState({ menu: name })}>
            {name === 'village' ? 'Village' : 'Defence'}
          </button>
        ))}
        <kbd>B</kbd>
      </span>
      {kinds.map((kind, i) => {
        const def = BUILDINGS[kind];
        return (
          <button key={kind} title={def.about} disabled={!affordable(stock, def.cost)} onClick={() => game.startPlacing(kind)}>
            <span><kbd>{i + 1}</kbd> {def.name}</span>
            <Price cost={def.cost} stock={stock} />
          </button>
        );
      })}
    </div>
  );
}

function BuildingPanel({ game, info }: { game: Game; info: BuildingInfo }) {
  const { people, housing, copperTools, caravan } = useHud();
  const { building: b, workers, hasWater, floodZone } = info;
  const def = BUILDINGS[b.kind];
  const ready = b.progress >= 1;
  const name = b.kind === 'house' ? HOUSES[b.level].name : def.name;
  const next = b.kind === 'house' && b.level < 3 ? HOUSES[(b.level + 1) as HouseLevel] : null;
  const lines: string[] = [];
  if (!ready) lines.push(`Under construction: ${Math.floor(b.progress * 100)}%`);
  else if (b.hp < 100) lines.push(`Damaged: ${Math.floor(b.hp)}% sound. Right-click it with villagers to repair.`);
  if (ready && b.kind === 'house') lines.push(`Home for ${HOUSES[b.level].homes}.`);
  if (ready && b.kind === 'farm') lines.push(b.fertile ? 'Fresh flood soil: richer harvest.' : 'Ordinary soil.');
  if (ready && (b.kind === 'farm' || RECIPES[b.kind])) lines.push(`${workers} of ${WORKPLACE_SLOTS} workers.`);
  if (floodZone && b.kind !== 'farm' && !def.floodproof) lines.push('Stands on flood land.');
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

function Help() {
  return (
    <details className="keys">
      <summary>Controls</summary>
      <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or screen edge: pan</span>
      <span>Wheel: zoom</span>
      <span>Right-click: move, gather, build, repair or attack</span>
      <span><kbd>H</kbd> home, <kbd>E</kbd> all villagers, <kbd>G</kbd> all guards</span>
      <span><kbd>Shift</kbd> add to selection</span>
      <span><kbd>Space</kbd> pause, <kbd>Esc</kbd> deselect</span>
    </details>
  );
}
