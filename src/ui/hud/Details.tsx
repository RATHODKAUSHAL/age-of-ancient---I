import type { ReactNode } from 'react';
import type { Game } from '../../Game';
import { AGES, HOUSE_AGE } from '../../sim/ages';
import {
  BOATS, type BoatKind, BUILDINGS, COPPER_TOOLS, CROPS, type Cost, FIGHTERS, type FighterKind, GUARD_KINDS, GREAT, GUARDS, HERD, HOMES, type HouseLevel, HOUSES, RECIPES, RESOURCE_NAMES, RESOURCES, shortOf, VILLAGER,
} from '../../sim/defs';
import type { PersonCard, Relative } from '../../persons';
import { ILLNESSES } from '../../sim/people';
import { isGreat } from '../../sim/great';
import { slotsOf } from '../../sim/world';
import { GEAR_LIST, isBarracks } from '../../sim/army';
import { Glyph, type GlyphName } from '../Glyph';
import { peopleIconUrl } from '../icons';
import { Icon, missing, Price } from '../Price';
import { type BuildingInfo, useHud, useHudFields } from '../store';

/** A button that shows its price and is disabled when it cannot be paid. */
function Action(props: { onClick: () => void; glyph?: GlyphName; tone?: 'blue' | 'danger'; cost?: Cost; hotkey?: string; disabled?: boolean; title?: string; children: ReactNode }) {
  const { onClick, glyph, tone, cost, hotkey, disabled, title, children } = props;
  const short = useHud((s) => (cost ? missing(s.stock, cost) : ''));
  return (
    <button className={tone} onClick={onClick} disabled={disabled || !!short} title={title ?? (hotkey && `Key ${hotkey}`)}>
      <span>{glyph && <Glyph name={glyph} />}{children}</span>
      {cost && <Price cost={cost} short={short} />}
    </button>
  );
}

/** Appears only when something is chosen: a building or people. */
export function Details({ game }: { game: Game }) {
  const { selected, building, placing, person } = useHudFields('selected', 'building', 'placing', 'person');
  if (placing) return null;
  if (building) {
    // The market has a window of its own.
    if (building.building.kind === 'market' && building.building.progress >= 1) return null;
    return <BuildingDetails game={game} info={building} />;
  }
  if (person) return <PersonDetails game={game} person={person} />;
  return selected ? <PeopleDetails game={game} /> : null;
}

function Panel({ game, title, children }: { game: Game; title: string; children: ReactNode }) {
  return (
    <section className="card details-card" aria-label={title}>
      <header><h2>{title}</h2><button className="plain close" aria-label="Close" onClick={() => game.clearSelection()}>×</button></header>
      {children}
    </section>
  );
}

const PATROL = { mouse: 'Click where they should walk to and back. Right-click ends.', touch: 'Tap where they should walk to and back.' };
const STAGES = { child: 'Child', grown: '', old: 'Elder' };

/** Everything about one person: family, home, skills and health. */
function PersonDetails({ game, person: p }: { game: Game; person: PersonCard }) {
  const { doing, following, patrolling, camps, touch } = useHudFields('doing', 'following', 'patrolling', 'camps', 'touch');
  const along = following === p.id;
  const link = (r: Relative) => (r.gone ? <span key={r.id} className="muted">{r.name}</span> : <button key={r.id} className="plain link" onClick={() => game.showPerson(r.id)}>{r.name}</button>);
  const folks: [string, Relative[]][] = [['Partner', p.mate ? [p.mate] : []], ['Parents', p.parents], ['Children', p.children]];
  return (
    <Panel game={game} title={p.name}>
      <p className="who">{p.family} family, {p.age} {p.age === 1 ? 'year' : 'years'} old</p>
      {p.office && <p className="line"><Glyph name="throne" /><span>{p.office.name}</span><b><button className="plain link" onClick={() => { game.lookAtOffice(p.office!.id); game.openBook('court'); }}>{p.office.title}</button></b></p>}
      {p.rank && <div className="skill" title="Drill in a camp or on a training ground makes soldiers stronger"><span>Training</span><b>{p.rank.name}</b><span className="bar"><i style={{ width: `${p.rank.share * 100}%` }} /></span></div>}
      <p className={patrolling ? 'note' : 'muted'}>{patrolling ? PATROL[touch ? 'touch' : 'mouse'] : `${STAGES[p.stage] || p.work}. ${doing}.`}</p>
      {p.ill && <p className="sick"><Glyph name="leaf" /><span><b>{ILLNESSES[p.ill].name}</b>Works at half pace. {ILLNESSES[p.ill].why}</span></p>}
      <p className="line"><Glyph name="hut" /><span>Home</span><b>{p.home ? <button className="plain link" onClick={() => game.inspect(p.home!.id)}>{p.home.name}</button> : 'None'}</b></p>
      {folks.map(([name, list]) => !!list.length && <p key={name} className="line kin"><Glyph name="people" /><span>{name}</span><b>{list.map(link)}</b></p>)}
      {p.skills.map((s) => (
        <div key={s.job} className="skill" title={s.faster ? `Works ${s.faster}% faster` : 'Practice makes people faster'}>
          <span>{s.job}</span><b>{s.step}</b>
          <span className="bar"><i style={{ width: `${s.share * 100}%` }} /></span>
        </div>
      ))}
      <div className="actions">
        <Action glyph="expand" onClick={() => game.follow(along ? null : p.id)}>{along ? 'Stop following' : 'Follow'}</Action>
        {p.soldier && (
          <>
            <Action onClick={() => game.holdSelected()} hotkey="F">Hold</Action>
            <Action onClick={() => game.startPatrol(!patrolling)} hotkey="P">Patrol</Action>
            <Action onClick={() => game.openBook('cities')} hotkey="N">March</Action>
            {camps > 0 && <Action glyph="tent" onClick={() => game.toCamp()}>To the camp</Action>}
          </>
        )}
        {p.stage !== 'child' && <Action onClick={() => game.stopSelected()} hotkey="X">Stop</Action>}
      </div>
    </Panel>
  );
}

function PeopleDetails({ game }: { game: Game }) {
  const { selected, workers, title, doing, patrolling, camps, touch } = useHudFields('selected', 'workers', 'title', 'doing', 'patrolling', 'camps', 'touch');
  return (
    <Panel game={game} title={title}>
      <p className={patrolling ? 'note' : 'muted'}>{patrolling ? PATROL[touch ? 'touch' : 'mouse'] : doing}</p>
      <div className="actions">
        {selected > workers && (
          <>
            <Action onClick={() => game.holdSelected()} hotkey="F">Hold</Action>
            <Action onClick={() => game.startPatrol(!patrolling)} hotkey="P">Patrol</Action>
            <Action onClick={() => game.openBook('cities')} hotkey="N">March</Action>
            {camps > 0 && <Action glyph="tent" onClick={() => game.toCamp()}>To the camp</Action>}
          </>
        )}
        <Action onClick={() => game.stopSelected()} hotkey="X">Stop</Action>
      </div>
    </Panel>
  );
}

const percent = (share: number) => `${Math.floor(Math.min(1, share) * 100)}%`;

/** The numbers of a building, and what the player should know about it. */
function describe({ building: b, workers, floodZone, dry, boats, waterFlow, men }: BuildingInfo, crowded: boolean) {
  const facts: [GlyphName, string, string | number][] = [];
  const notes: string[] = [];
  const crop = CROPS[b.kind];
  const homes = b.kind === 'house' ? HOUSES[b.level].homes : HOMES[b.kind];
  if (b.progress < 1) facts.push(['hammer', 'Built', percent(b.progress)]);
  else {
    if (b.hp < 100) facts.push(['wrench', 'Condition', percent(b.hp / 100)]);
    if (b.fire) notes.push('It burns! People carry water from the nearest well or river.');
    if (b.kind === 'camp') {
      facts.push(['tent', 'Soldiers', `${men} / ${homes}`]);
      notes.push(men ? 'They drill here by day, and sleep in the tents.' : 'Nobody lives here yet. Train soldiers here, or send for those you have.');
    } else if (homes) facts.push(['hut', 'Homes', homes]);
    if (b.crop && crop) {
      facts.push(b.crop.stage === 'ripe' ? ['grain', `Ripe ${crop.gives ? RESOURCE_NAMES[crop.gives] : 'grain'}`, `${b.crop.food} / ${crop.food}`] : ['grain', b.crop.stage === 'sow' ? 'Sown' : 'Grown', percent(b.crop.progress)]);
      if (dry) notes.push('Too dry to grow. Dig a canal from the river to bring water.');
      if (b.fertile) notes.push('Flood soil: grows faster.');
    }
    if (b.herd !== undefined) {
      facts.push(['leaf', 'Animals', `${b.herd} / ${HERD.most}`]);
      if (!b.herd) notes.push('Herders will bring a new one.');
    }
    if (b.graves !== undefined) facts.push(['people', 'Rest here', b.graves]);
    if (b.kind === 'healer') facts.push(['people', 'Healers', `${workers} / ${slotsOf(b.kind)}`]);
    if (b.kind === 'healer' && !workers) notes.push('Nobody works here. Send a villager here.');
    if (crop || RECIPES[b.kind]) facts.push(['people', 'Workers', `${workers} / ${crop?.slots ?? slotsOf(b.kind)}`]);
    if (b.kind === 'dock') {
      const fishing = boats.fishing - (b.hull?.kind === 'fishing' ? 1 : 0);
      facts.push(['ship', 'Trade ships', b.ships ?? 0], ['waves', 'Fishing boats', fishing], ['people', 'Workers', workers]);
      if (b.hull) facts.push(['hammer', BOATS[b.hull.kind].name, percent(b.hull.progress)]);
      else if (boats.fishing > workers) notes.push('Send villagers to the landing: each takes out one boat.');
    }
    if (b.water !== undefined) {
      facts.push(['drop', 'Water', `${Math.round(b.water * 100)}%${waterFlow > 0 ? ' ▲' : waterFlow < 0 ? ' ▼' : ''}`]);
      notes.push(b.water ? 'Homes within 12 steps and fields within 6 have water.' : 'It fills with rain, floods, the river or a canal beside it.');
    }
  }
  if (floodZone && !crop && !BUILDINGS[b.kind].floodproof) notes.push('Stands on flood land.');
  if (b.queue) {
    const waiting = b.arriving >= 1 && crowded;
    facts.push(['people', waiting ? 'Waiting for a home' : 'On the way', waiting ? b.queue : `${b.queue}, ${percent(b.arriving)}`]);
  }
  if (b.upgrading !== null) facts.push(['arrow', 'Rebuilding', percent(b.upgrading)]);
  return { facts, notes };
}

function BuildingDetails({ game, info }: { game: Game; info: BuildingInfo }) {
  const { people, housing, copperTools, caravan, age, guards, gear, court, stock } = useHudFields('people', 'housing', 'copperTools', 'caravan', 'age', 'guards', 'gear', 'court', 'stock');
  const { building: b, hasWater, boats } = info;
  const ready = b.progress >= 1;
  const level = (b.level + 1) as HouseLevel;
  const next = b.kind === 'house' && b.level < 4 ? HOUSES[level] : null;
  const early = !!next && HOUSE_AGE[level] > age;
  const { facts, notes } = describe(info, people >= housing);
  if (ready && b.kind === 'tradingYard') {
    notes.push(caravan ? `${caravan.name} ${{ coming: 'are on their way.', trading: `trade for ${caravan.secondsLeft}s more.`, leaving: 'are heading home.' }[caravan.phase]}` : 'Waiting for the next caravan.');
  }
  if (isGreat(b.kind)) {
    const { stages } = GREAT[b.kind];
    const paid = b.paid ?? 1;
    if (!ready) facts.push(['hammer', `Stage ${paid} of ${stages.length}`, stages[paid - 1].name]);
    if (!ready) notes.push(b.waits ? 'The builders wait for the goods for the next stage.' : GREAT[b.kind].power);
  }
  const stage = !ready && isGreat(b.kind) ? GREAT[b.kind].stages[b.paid ?? 1] : undefined;
  if (next && early) notes.push(`${next.name}: needs the age ${AGES[HOUSE_AGE[level]].name}.`);
  else if (next && !hasWater) notes.push(`${next.name}: needs a well nearby.`);
  return (
    <Panel game={game} title={b.kind === 'house' ? HOUSES[b.level].name : BUILDINGS[b.kind].name}>
      <img className="picture" src={game.thumbnails[b.kind]} alt="" />
      <p className="muted">{notes.join(' ') || BUILDINGS[b.kind].about}</p>
      {facts.map(([glyph, name, value]) => <p key={name} className="line"><Glyph name={glyph} /><span>{name}</span><b>{value}</b></p>)}
      {stage && <p className="line stage"><Glyph name="arrow" /><span>Next: {stage.name.toLowerCase()}</span><Price cost={stage.cost} short={missing(stock, stage.cost)} /></p>}
      <div className="actions">
        {ready && b.kind === 'center' && !copperTools && <Action glyph="tools" onClick={() => game.makeTools()} cost={COPPER_TOOLS.cost}>Copper tools</Action>}
        {ready && b.kind === 'tradingYard' && caravan?.phase === 'trading' && <Offers game={game} />}
        {ready && b.kind === 'dock' && (Object.keys(BOATS) as BoatKind[]).map((kind) => (
          <Action key={kind} onClick={() => game.buildBoat(kind)} cost={BOATS[kind].cost} disabled={!!b.hull || boats[kind] >= BOATS[kind].most}>{BOATS[kind].name} {boats[kind]}/{BOATS[kind].most}</Action>
        ))}
        {ready && (b.kind === 'dock' || b.kind === 'tradingYard') && <Action glyph="ship" tone="blue" onClick={() => game.showPartners(true, b.kind === 'dock' ? 'river' : 'khetri')}>{b.kind === 'dock' ? 'Send a ship' : 'Send a cart'}</Action>}
        {ready && !!b.herd && <Action onClick={() => game.slaughter()}>Take one for <Icon resource="meat" />{HERD.meat}</Action>}
        {ready && next && b.upgrading === null && <Action glyph="arrow" tone="blue" onClick={() => game.upgrade()} cost={next.cost} hotkey="U" disabled={!hasWater || early}>Upgrade</Action>}
        {ready && b.kind === 'palace' && <Action glyph="throne" tone="blue" onClick={() => game.openBook('court')}>Rooms and officers</Action>}
        {ready && b.kind === 'palace' && <Action glyph="scales" onClick={() => game.openBook('rule')}>Taxes and laws</Action>}
        {ready && b.kind === 'center' && !court.palace && <Action glyph="throne" onClick={() => game.openBook('court')}>Court</Action>}
        {ready && b.kind === 'camp' && <Action glyph="tent" tone="blue" disabled={!guards} onClick={() => game.toCamp()}>Call the soldiers here</Action>}
        {ready && b.kind === 'armoury' && GEAR_LIST.map(([id, g]) => (gear.includes(id)
          ? <p key={id} className="line made" title={g.about}><Glyph name="check" /><span>{g.name}</span></p>
          : <Action key={id} title={g.about} onClick={() => game.equip(id)} cost={g.cost}>{g.name}</Action>))}
        {ready && !!b.fire && <Action glyph="drop" tone="blue" onClick={() => game.repair()}>Bring water</Action>}
        {ready && b.hp < 100 && !b.fire && <Action glyph="wrench" onClick={() => game.repair()}>Repair</Action>}
        <Action glyph="bin" tone="danger" onClick={() => game.demolish()}>{ready ? 'Demolish' : 'Cancel'}</Action>
      </div>
    </Panel>
  );
}

function Offers({ game }: { game: Game }) {
  const stock = useHud((s) => s.stock);
  const offers = useHud((s) => s.caravan?.offers) ?? [];
  const list = (goods: Cost) => RESOURCES.filter((r) => goods[r]).map((r) => <span key={r}><Icon resource={r} />{goods[r]}</span>);
  return offers.map((o, i) => {
    const poor = !!shortOf(stock, o.give).length;
    return (
      <button key={i} className="offer" onClick={() => game.trade(i)} disabled={!o.left || poor} title={o.left ? `${o.left} more` : 'All traded'}>
        <span className={poor ? 'short' : ''}>{list(o.give)}</span><Glyph name="chevron" /><span>{list(o.get)}</span><small>{o.left ? `×${o.left}` : 'Gone'}</small>
      </button>
    );
  });
}

/** Floats above the main building or the army house. Every tap adds one more person to the queue. */
export function TrainBar({ game }: { game: Game }) {
  const { building, people, housing, levy } = useHudFields('building', 'people', 'housing', 'levy');
  const b = building?.building;
  if (!b || b.progress < 1 || (b.kind !== 'center' && !isBarracks(b.kind))) return null;
  const now = b.kind === 'center' ? 'villager' : b.drafts[0];
  const full = b.queue >= (b.kind === 'center' ? VILLAGER.queue : GUARDS.queue);
  const waiting = b.arriving >= 1 && people >= housing;
  return (
    <div className="train-bar" ref={(el) => { game.trainBar = el; }} role="group" aria-label={b.kind === 'center' ? 'Make villagers' : 'Train soldiers'}>
      <div className="card train-buttons">
        {b.kind === 'center'
          ? <TrainButton kind="villager" cost={VILLAGER.cost} time={VILLAGER.time} count={b.queue} progress={b.queue ? b.arriving : 0} full={full} onClick={() => game.train()} />
          : GUARD_KINDS.map((kind) => (
            <TrainButton key={kind} kind={kind} cost={levy ? half(FIGHTERS[kind].cost!) : FIGHTERS[kind].cost!} time={FIGHTERS[kind].time!} count={b.drafts.filter((k) => k === kind).length}
              progress={now === kind ? b.arriving : 0} full={full} onClick={() => game.draft(kind)} />
          ))}
      </div>
      {waiting && <p>No free home. Build a house{isBarracks(b.kind) ? ' or an army camp' : ''}.</p>}
    </div>
  );
}

/** The same rule as in the simulation. */
const half = (cost: Cost): Cost => Object.fromEntries(Object.entries(cost).map(([r, n]) => [r, Math.ceil(n / 2)]));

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
