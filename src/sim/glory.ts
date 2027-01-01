import { SEALS } from '../story/seals';
import { LAST_AGE, TECH_LIST } from './ages';
import { type Cost, PARTNERS, RESOURCE_NAMES, RESOURCES, type Resource, TICKS_PER_SECOND, YEAR } from './defs';
import { isGreat } from './great';
import { isWalkable, tileAt } from './map';
import type { Point } from './pathfinding';
import { ageOf } from './people';
import { createRng } from './rng';
import type { Unit, World } from './world';

/** So many of something, out of so many. */
type Step = { have: number; need: number };
const ready = (w: World, test: (kind: string) => boolean) => {
  let n = 0;
  for (const b of w.buildings.values()) if (b.progress >= 1 && test(b.kind)) n++;
  return n;
};

// ---- Titles ------------------------------------------------------------------

/** What people call the king once he has earned it, from the easiest to the hardest. */
export const TITLES = [
  { name: 'the Builder', how: 'Finish 15 buildings', step: (w: World): Step => ({ have: ready(w, (k) => !LINES.has(k)), need: 15 }) },
  { name: 'the Just', how: 'Hear 8 matters at court', step: (w: World): Step => ({ have: w.court.state.matters, need: 8 }) },
  { name: 'the Generous', how: 'Answer 6 requests from afar', step: (w: World): Step => ({ have: w.city.state.answered, need: 6 }) },
  { name: 'the Merchant', how: 'Trade goods worth 300 gold', step: (w: World): Step => ({ have: w.progress.traded, need: 300 }) },
  { name: 'the Champion', how: 'Win 3 contests at the games', step: (w: World): Step => ({ have: w.games.state.wins, need: 3 }) },
  { name: 'the Shield', how: 'Beat 4 raids', step: (w: World): Step => ({ have: w.raids.state.beaten, need: 4 }) },
  { name: 'the Joyful', how: 'Hold 5 feasts', step: (w: World): Step => ({ have: w.court.state.feasts, need: 5 }) },
  { name: 'the Wise', how: 'Learn everything there is to learn', step: (w: World): Step => ({ have: w.progress.state.known.length, need: TECH_LIST.length }) },
  { name: 'the Seafarer', how: 'Send 20 ships and carts', step: (w: World): Step => ({ have: w.fleet.voyages, need: 20 }) },
  { name: 'the Beloved', how: 'Reach 90% happiness with 40 people', step: (w: World): Step => ({ have: w.units.length >= 40 ? Math.round(w.city.state.happiness) : 0, need: 90 }) },
  { name: 'the Great', how: 'Finish a great work and win the game', step: (w: World): Step => ({ have: Math.min(1, w.great.finished) + Number(w.progress.state.won !== null), need: 2 }) },
] as const;
/** Laid tile by tile, so they do not count as buildings. */
const LINES = new Set(['road', 'drain', 'canal', 'wall', 'woodWall', 'gate']);

// ---- Ways to win ----------------------------------------------------------------

export type WinWay = 'pride' | 'trade' | 'wonder' | 'wisdom' | 'joy';
export const WIN_WAYS: Record<WinWay, { name: string; about: string; steps: (w: World) => (Step & { name: string })[] }> = {
  pride: { name: 'The pride of the river', about: 'A great, rich and happy city around the Great Bath.', steps: (w) => {
    const last = w.age === LAST_AGE;
    const { goal } = w.progress;
    return [{ name: 'Great city', have: w.age, need: LAST_AGE }, ...(last ? [{ name: 'People', have: w.units.length, need: goal.people }, { name: 'Happiness', have: Math.round(w.city.state.happiness), need: goal.happiness }, { name: 'Gold traded', have: Math.round(w.progress.traded), need: goal.traded }] : []), { name: 'Great Bath', have: Number(w.has('greatBath')), need: 1 }];
  } },
  trade: { name: 'The heart of all trade', about: 'Every partner knows your ships and carts, and your goods are everywhere.', steps: (w) => [
    { name: 'Partners visited 3 times', have: Object.values(w.fleet.state.trust).filter((n) => n >= 3).length, need: Object.keys(PARTNERS).length },
    { name: 'Gold traded', have: Math.round(w.progress.traded), need: Math.round(2000 * w.progress.rules.trade) },
  ] },
  wonder: { name: 'The city of wonders', about: 'The Great Bath and all three great works stand in one city.', steps: (w) => [
    { name: 'Great Bath', have: Number(w.has('greatBath')), need: 1 },
    { name: 'Great works', have: new Set([...w.buildings.values()].filter((b) => b.progress >= 1 && isGreat(b.kind)).map((b) => b.kind)).size, need: 3 },
  ] },
  wisdom: { name: 'The memory of the valley', about: 'Nothing is left to learn, and the old seals are found again.', steps: (w) => [
    { name: 'Things learned', have: w.progress.state.known.length, need: TECH_LIST.length },
    { name: 'Seals found', have: w.glory.state.seals.length, need: 30 },
  ] },
  joy: { name: 'The happiest city', about: 'So many people, and hardly one of them unhappy.', steps: (w) => [
    { name: 'People', have: w.units.length, need: 60 },
    { name: 'Happiness', have: Math.round(w.city.state.happiness), need: 92 },
  ] },
};
export const WIN_LIST = Object.keys(WIN_WAYS) as WinWay[];

// ---- Challenges -------------------------------------------------------------------

export type TaskKind = 'grow' | 'trade' | 'build' | 'requests' | 'fed' | 'happy' | 'noMarket' | 'bricks' | 'voyages' | 'listen';
/** `keep` is broken when it is not true for a moment; the others are counted from the start. */
export const TASKS: Record<TaskKind, { text: (n: number) => string; need: (w: World) => number; now?: (w: World) => number; keep?: (w: World, from: number) => boolean }> = {
  grow: { text: (n) => `Grow by ${n} people`, need: (w) => 4 + w.age, now: (w) => w.units.length },
  trade: { text: (n) => `Trade goods worth ${n} gold`, need: (w) => 20 + w.age * 20, now: (w) => w.progress.traded },
  build: { text: (n) => `Finish ${n} buildings`, need: (w) => 3 + w.age, now: (w) => ready(w, (k) => !LINES.has(k)) },
  requests: { text: (n) => `Answer ${n} requests from afar`, need: () => 2, now: (w) => w.city.state.answered },
  voyages: { text: (n) => `Bring home ${n} ships or carts`, need: () => 2, now: (w) => w.fleet.voyages },
  listen: { text: (n) => `Listen to ${n} people in disguise`, need: () => 5, now: (w) => w.glory.state.listened },
  fed: { text: () => 'Nobody goes hungry for a whole year', need: () => 1, keep: (w) => !w.hungry },
  happy: { text: () => 'Happiness stays above 60% for a whole year', need: () => 1, keep: (w) => w.city.state.happiness > 60 },
  noMarket: { text: () => 'Live for a year without selling at the market', need: () => 1, keep: (w, from) => w.sold <= from + 0.01 },
  bricks: { text: (n) => `Have ${n} bricks in store`, need: (w) => 60 * w.age, now: undefined, keep: undefined },
};
const YEARLY: TaskKind[] = ['grow', 'trade', 'build', 'requests', 'fed', 'happy', 'noMarket', 'voyages'];
const DAILY: TaskKind[] = ['listen', 'trade', 'build', 'bricks', 'requests', 'grow'];

export interface Task {
  kind: TaskKind;
  from: number;
  need: number;
  /** Tick of the start. */
  since: number;
}

// ---- News from the markets -----------------------------------------------------------

const PLACES = ['Ur', 'Dilmun', 'Magan', 'Lothal', 'Dholavira', 'Harappa', 'the hill people'];
const HIGH = [(p: string, g: string) => `A wedding in ${p}: everybody wants ${g}`, (p: string, g: string) => `A ship was lost near ${p}, and ${g} is rare`, (p: string, g: string) => `The ruler of ${p} collects ${g}`];
const LOW = [(p: string, g: string) => `${p} has far too much ${g} this year`, (p: string, g: string) => `Traders from ${p} brought heaps of ${g}`];
export interface News {
  good: Resource;
  by: number;
  text: string;
  until: number;
}

// ---- Ruins ------------------------------------------------------------------------------

export type RuinKind = 'kiln' | 'tomb' | 'store' | 'shrine';
export const RUINS: Record<RuinKind, { name: string; finds: string; gives: Cost }> = {
  kiln: { name: 'The cold kiln', finds: 'Under the fallen roof stood a row of finished pots, as if the potter had only gone to fetch water.', gives: { pottery: 14, bricks: 40 } },
  tomb: { name: 'The quiet mound', finds: 'The king let the grave be closed again with care. At the entrance lay gifts that somebody had once left for travellers.', gives: { gold: 12, beads: 4 } },
  store: { name: 'The sunken store', finds: 'Jars taller than a child, still sealed. Most of them held copper, wrapped in cloth that fell to dust.', gives: { copper: 40 } },
  shrine: { name: 'The forgotten shrine', finds: 'The king cleaned the old stones with his own hands. That evening there was a lamp there again, and nobody would say who had lit it.', gives: { cloth: 6, gold: 6 } },
};
export interface Ruin extends Point {
  kind: RuinKind;
  open: boolean;
}
const RUIN_REACH = 3.2;

export interface GloryState {
  titles: string[];
  seals: number[];
  wins: WinWay[];
  /** What this year offers, and what the king took on. */
  year: { n: number; offers: TaskKind[]; task: Task | null };
  kept: number;
  /** The day of the calendar when the player last came, days in a row, and whether the gift was taken. */
  day: { n: number; row: number; gift: boolean; task: Task | null; done: boolean } | null;
  news: News | null;
  nextNews: number;
  ruins: Ruin[] | null;
  /** The king walks among his people like one of them. */
  hidden: boolean;
  listened: number;
  /** Who told him something lately, and when. */
  heard: [number, number][];
  /** The last words he heard. */
  words: { name: string; text: string; tick: number } | null;
  /** What was won or found last, for the page to celebrate. */
  last: { glyph: 'crown' | 'seal' | 'trophy' | 'star'; title: string; text: string; reward?: Cost; tick: number } | null;
  /** Counts everything that was celebrated. */
  feats: number;
}
export const newGlory = (): GloryState => ({
  titles: [], seals: [], wins: [], year: { n: -1, offers: [], task: null }, kept: 0, day: null, news: null, nextNews: 300 * TICKS_PER_SECOND, ruins: null, hidden: false, listened: 0, heard: [], words: null, last: null, feats: 0,
});

export type GloryOrder = { act: 'accept'; kind: TaskKind } | { act: 'day'; day: number } | { act: 'gift' } | { act: 'explore' } | { act: 'hide'; on: boolean } | { act: 'listen'; id: number };

/** Everything that makes a king famous. Like the goals, it sleeps until a game is played. */
export class Glory {
  state = newGlory();

  constructor(private world: World) {}

  private luck(salt: number): number {
    return createRng(this.world.seed * 29 + this.world.tick * 7 + salt)();
  }

  private feat(glyph: NonNullable<GloryState['last']>['glyph'], title: string, text: string, reward?: Cost): void {
    const { state, world } = this;
    if (reward) world.receive(reward);
    state.feats++;
    state.last = { glyph, title, text, ...(reward && { reward }), tick: world.tick };
    world.notify(`${title}: ${text}.`.replace(/([.!?])\.$/, '$1'), 'good');
  }

  /** Another old seal for the album. Says its name, or nothing when all are found. */
  find(how: string): string | null {
    const { state, world } = this;
    const left = SEALS.map((_, i) => i).filter((i) => !state.seals.includes(i));
    if (!left.length) return null;
    const i = left[Math.floor(this.luck(3 + state.seals.length) * left.length)];
    state.seals.push(i);
    this.feat('seal', 'An old seal was found', `${SEALS[i].name}. ${how}`);
    world.court.cheer('An old seal was found', 2, 90);
    // Every ten seals, scholars from afar send something.
    if (state.seals.length % 10 === 0) this.feat('trophy', 'Scholars from afar honour your city', `${state.seals.length} seals in the album`, { gold: state.seals.length * 2 });
    return SEALS[i].name;
  }

  /** What a good is worth more or less right now. */
  price(r: Resource): number {
    const { news } = this.state;
    return news?.good === r ? news.by : 1;
  }

  get title(): string | null {
    const { titles } = this.state;
    return TITLES.filter((t) => titles.includes(t.name)).at(-1)?.name ?? null;
  }

  step(): void {
    const { state, world } = this;
    if (!world.goals.state.on || world.tick % TICKS_PER_SECOND !== 3) return;
    state.ruins ??= this.lay();
    if (world.progress.state.lost) return;
    this.changePrices();
    if (world.tick % (3 * TICKS_PER_SECOND) !== 3) return;
    const title = TITLES.find((t) => !state.titles.includes(t.name) && t.step(world).have >= t.step(world).need);
    if (title) {
      state.titles.push(title.name);
      this.feat('crown', 'A new royal title', `King ${world.court.king?.name ?? ''} ${title.name}`.replace('  ', ' '), { gold: 6 + state.titles.length * 3 });
      world.court.cheer('The king has a new title', 5, 200);
      return;
    }
    this.watchYear();
    this.watchDay();
    this.watchWins();
    // Whoever digs for clay finds something now and then.
    if (world.tick % (240 * TICKS_PER_SECOND) < 3 * TICKS_PER_SECOND && world.units.some((u) => u.working && u.task.type === 'gather' && u.task.kind === 'clay')) this.find('Somebody dug it out of the clay.');
  }

  private watchWins(): void {
    const { state, world } = this;
    if (world.progress.state.won !== null && !state.wins.length) state.wins.push('pride');
    const way = WIN_LIST.find((k) => k !== 'pride' && !state.wins.includes(k) && WIN_WAYS[k].steps(world).every((s) => s.have >= s.need));
    if (!way) return;
    state.wins.push(way);
    world.progress.state.won ??= world.tick;
    this.feat('star', 'You have won', WIN_WAYS[way].name, { gold: 50 });
  }

  // ---- Tasks for a year or a day ---------------------------------------------------

  private begin(kind: TaskKind): Task {
    const { world } = this;
    const t = TASKS[kind];
    return { kind, from: kind === 'noMarket' ? world.sold : Math.floor(t.now?.(world) ?? 0), need: t.need(world), since: world.tick };
  }

  /** How far a task is: whoever must hold out for a year counts the days. */
  have(t: Task): Step {
    const { world } = this;
    if (TASKS[t.kind].keep) return { have: Math.min(100, Math.floor(((world.tick - t.since) / (YEAR * TICKS_PER_SECOND)) * 100)), need: 100 };
    const now = t.kind === 'bricks' ? world.stock.bricks : TASKS[t.kind].now!(world) - t.from;
    return { have: Math.max(0, Math.min(t.need, Math.floor(now))), need: t.need };
  }

  get yearPrize(): Cost {
    return { gold: 12 + this.world.age * 6 };
  }

  private watchYear(): void {
    const { state, world } = this;
    const n = Math.floor(world.seconds / YEAR);
    const { year } = state;
    const { task } = year;
    if (task) {
      const { have, need } = this.have(task);
      const { keep } = TASKS[task.kind];
      if (keep && !keep(world, task.from)) {
        year.task = null;
        year.offers = [];
        world.notify(`The challenge of the year is lost: ${TASKS[task.kind].text(task.need).toLowerCase()}.`, 'info');
      } else if (have >= need) {
        year.task = null;
        year.offers = [];
        state.kept++;
        this.feat('trophy', 'The challenge of the year is won', TASKS[task.kind].text(task.need), this.yearPrize);
        if (state.kept % 2) this.find('It was a gift of the people.');
      } else if (!keep && world.tick - task.since > YEAR * TICKS_PER_SECOND) {
        year.task = null;
        year.offers = [];
        world.notify('The year is over, and the challenge was not met. There will be another one.', 'info');
      }
      return;
    }
    if (n <= year.n || world.units.length < 8) return;
    const first = Math.floor(this.luck(n) * YEARLY.length);
    state.year = { n, offers: [0, 3, 5].map((k) => YEARLY[(first + k) % YEARLY.length]), task: null };
  }

  private watchDay(): void {
    const { day } = this.state;
    if (!day?.task || day.done) return;
    const { have, need } = this.have(day.task);
    if (have < need) return;
    day.done = true;
    this.feat('star', 'The task of the day is done', TASKS[day.task.kind].text(day.task.need), { gold: 15 });
    this.find('It came with the thanks of the day.');
  }

  get gift(): Cost {
    const row = Math.min(7, this.state.day?.row ?? 1);
    return { food: 30 + row * 10, gold: 3 + row * 3 };
  }

  // ---- News -------------------------------------------------------------------------

  private changePrices(): void {
    const { state, world } = this;
    if (state.news && world.tick >= state.news.until) state.news = null;
    if (state.news || world.tick < state.nextNews) return;
    state.nextNews = world.tick + (200 + Math.floor(this.luck(1) * 160)) * TICKS_PER_SECOND;
    if (!world.has('market') && !world.has('dock') && !world.has('tradingYard')) return;
    const goods = RESOURCES.filter((r) => r !== 'gold' && r !== 'food' && world.stock[r] >= 5);
    if (!goods.length) return;
    const good = goods[Math.floor(this.luck(2) * goods.length)];
    const high = this.luck(4) < 0.68;
    const words = high ? HIGH : LOW;
    const by = high ? 1.4 + Math.round(this.luck(5) * 4) / 10 : 0.6;
    const text = words[Math.floor(this.luck(6) * words.length)](PLACES[Math.floor(this.luck(7) * PLACES.length)], RESOURCE_NAMES[good].toLowerCase());
    state.news = { good, by, text: text[0].toUpperCase() + text.slice(1), until: world.tick + 130 * TICKS_PER_SECOND };
    world.notify(`${state.news.text}. It is worth ${Math.round(Math.abs(by - 1) * 100)}% ${high ? 'more' : 'less'} for a while.`, 'info');
  }

  // ---- Ruins ------------------------------------------------------------------------

  /** Four old places, each in another direction, where the king can go. */
  private lay(): Ruin[] {
    const { map } = this.world;
    const { spawn } = map;
    const home = map.region[tileAt(map, spawn.x, spawn.z)];
    const list: Ruin[] = [];
    const turn = createRng(this.world.seed * 17)() * Math.PI * 2;
    (Object.keys(RUINS) as RuinKind[]).forEach((kind, i) => {
      for (let n = 0; n < 160; n++) {
        const a = turn + (i / 4) * Math.PI * 2 + ((n % 9) - 4) * 0.14;
        const r = 34 + i * 7 + Math.floor(n / 9) * 2;
        const p = { x: Math.floor(spawn.x + Math.sin(a) * r) + 0.5, z: Math.floor(spawn.z + Math.cos(a) * r) + 0.5 };
        let free = tileAt(map, p.x, p.z) >= 0 && map.region[tileAt(map, p.x, p.z)] === home;
        for (let dx = -2; dx <= 2 && free; dx++) for (let dz = -2; dz <= 2 && free; dz++) free = isWalkable(map, p.x + dx, p.z + dz);
        if (!free) continue;
        list.push({ ...p, kind, open: false });
        return;
      }
    });
    return list;
  }

  /** The ruin where the king stands, if nobody has been there yet. */
  get near(): Ruin | null {
    const { state: k } = this.world.king;
    return this.state.ruins?.find((r) => !r.open && Math.hypot(r.x - k.x, r.z - k.z) < RUIN_REACH) ?? null;
  }

  /** Nothing is built on an old place before it was looked at. */
  covers(x: number, z: number, w: number, d: number): boolean {
    return !!this.state.ruins?.some((r) => !r.open && r.x > x - 2 && r.x < x + w + 2 && r.z > z - 2 && r.z < z + d + 2);
  }

  // ---- In disguise ---------------------------------------------------------------------

  /** The closest person who may talk to a stranger. */
  get talker(): Unit | null {
    const { state, world } = this;
    const { state: k } = world.king;
    if (!state.hidden) return null;
    let [best, least]: [Unit | null, number] = [null, 2.4];
    for (const u of world.units) {
      if (u.kind !== 'villager' || !u.life || state.heard.some(([id, tick]) => id === u.id && world.tick - tick < YEAR * TICKS_PER_SECOND)) continue;
      const d = Math.hypot(u.x - k.x, u.z - k.z);
      if (d < least) [best, least] = [u, d];
    }
    return best;
  }

  private listen(u: Unit): void {
    const { state, world } = this;
    state.heard = [...state.heard.filter(([id, tick]) => id !== u.id && world.tick - tick < YEAR * TICKS_PER_SECOND), [u.id, world.tick]];
    state.listened++;
    state.words = { name: u.life!.name, text: this.truth(u), tick: world.tick };
    if (state.listened % 4) return;
    const n = (state.listened / 4) % 3;
    if (n === 1) {
      world.court.grow('justice');
      this.feat('crown', 'The king knows his people', 'He set right what he heard in the street', { gold: 8 });
      world.court.cheer('Somebody listened', 5, 160);
    } else if (n === 2) this.find(`${u.life!.name} showed it to a stranger, who was the king.`);
    else this.feat('star', 'A whisper in the street', 'It led the king to a thief, and to what he had hidden', { gold: 18 });
  }

  /** What somebody thinks, when he does not know who asks. */
  private truth(u: Unit): string {
    const { world } = this;
    const life = u.life!;
    const city = world.city.state;
    const all: string[] = [];
    if (world.hungry) all.push('We went to bed hungry again. Does the king know? I doubt it.');
    if (life.home === null) all.push('I sleep under a tree. A roof, that is all I ask for.');
    if (world.people.state.grief > 1) all.push('It is so quiet since they died. Nobody sings any more.');
    const sorrow = world.court.reasons.filter((r) => r.by < -1).sort((a, b) => a.by - b.by)[0];
    if (sorrow) all.push(`Do you know what people talk about? "${sorrow.text}." Just that, all day.`);
    const joy = world.court.reasons.filter((r) => r.by > 1).sort((a, b) => b.by - a.by)[0];
    if (joy) all.push(`I am glad I live here. "${joy.text}", everybody speaks of it.`);
    if (world.court.state.tax === 'heavy') all.push('Taxes, taxes. The king must eat from golden plates by now.');
    if (ageOf(life, world.tick) > 45) all.push('When I was young, there was only grass here. Look at it now!');
    all.push(city.happiness > 70 ? 'The king? I have never met him. But my children sleep well, so he must be good at something.' : 'The king? A good man, they say. He should walk through our street once.');
    if (world.raids.state.raiders.length || world.raids.state.from) all.unshift('Have you not heard? They are coming! Hide, stranger!');
    return all[Math.floor(this.luck(u.id) * Math.min(3, all.length))];
  }

  // ---- Orders --------------------------------------------------------------------------

  order(o: GloryOrder): void {
    const { state, world } = this;
    const { king } = world;
    if (!world.goals.state.on) return;
    switch (o.act) {
      case 'accept':
        if (!state.year.task && state.year.offers.includes(o.kind)) state.year.task = this.begin(o.kind);
        return;
      case 'day': {
        // The clock of the computer may go back. Then nothing new comes until it has caught up.
        if (!Number.isInteger(o.day) || (state.day && o.day <= state.day.n)) return;
        const row = state.day && o.day === state.day.n + 1 ? state.day.row + 1 : 1;
        state.day = { n: o.day, row, gift: false, task: this.begin(DAILY[o.day % DAILY.length]), done: false };
        return;
      }
      case 'gift':
        if (!state.day || state.day.gift) return;
        state.day.gift = true;
        this.feat('star', 'The gift of the day', state.day.row > 1 ? `Day ${state.day.row} in a row` : 'Come back tomorrow for a larger one', this.gift);
        if (state.day.row % 3 === 0) this.find('It lay among the gifts of the day.');
        return;
      case 'explore': {
        const ruin = king.stands && this.near;
        if (!ruin) return;
        ruin.open = true;
        const { name, finds, gives } = RUINS[ruin.kind];
        this.feat('star', name, finds, gives);
        world.court.grow('valour', 0.5);
        this.find(`It lay in the ruins of ${name.toLowerCase()}.`);
        return;
      }
      case 'hide':
        if (o.on && (!king.stands || king.state.mounted || world.raids.state.raiders.length)) return;
        state.hidden = !!o.on;
        return;
      case 'listen': {
        const u = king.stands && this.talker;
        if (u && u.id === o.id) this.listen(u);
      }
    }
  }
}

