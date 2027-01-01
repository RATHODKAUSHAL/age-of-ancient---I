import { isBarracks } from './army';
import type { BuildingKind } from './defs';
import { HOMES, HOUSES, FLOOD, NEEDS, RECIPES, TICKS_PER_SECOND } from './defs';
import { hourOf, seasonAt } from './climate';
import { findPath, type Point } from './pathfinding';
import { isWalkable, tileAt } from './map';
import { createRng, noise } from './rng';
import type { Building, Unit, Walker, World } from './world';

/** Ages are in years of a life, times in seconds. A life passes six times as fast as the seasons, so that a player sees children grow up. */
export const LIFE = {
  year: 40,
  grown: 14, old: 55,
  /** The years within which a long life ends. */
  ends: [62, 80],
  /** Newcomers are this old. */
  young: [17, 28],
  marry: 17, mothers: [17, 42], apart: 12,
  /** Years between two children of one mother, the most who are small at once, and the chance in each look (every 5 s). */
  rest: 3, brood: 3, birth: 0.07,
  /** Happiness below which nobody wants children. */
  content: 45,
  /** Children may fill the homes to this much more than their size. */
  crowd: 1.2,
};
export const ILL = {
  /** Smaller villages stay healthy. */
  from: 10,
  /** The chance to fall ill in each look: at home without water, without a drain from the day people ask for drains, and otherwise. */
  water: 0.0022, drains: 0.0012, clean: 0.0002, town: NEEDS.from.drains,
  /** One who is ill passes it on to those of the same home. */
  spread: 0.01,
  /** Seconds until it is over by itself, and how long nobody falls ill again. */
  lasts: 110, safe: 300,
  /** The chance to die when nobody helps. */
  dies: 0.08, diesOld: 0.3,
  /** Seconds a healer needs, and how far one goes. */
  heal: 5, reach: 60,
};
export type Illness = 'stomach' | 'fever';
export const ILLNESSES: Record<Illness, { name: string; why: string }> = {
  stomach: { name: 'Sick stomach', why: 'Comes from dirty water. A well near the home and streets with drains prevent it.' },
  fever: { name: 'Fever', why: 'Comes with the rains and standing water. Streets with drains keep it away.' },
};

/** What somebody can be good at: kinds of work outside, or a kind of workshop. */
export type Job = 'farm' | 'wood' | 'mine' | 'forage' | 'build' | 'hunt' | 'trade' | 'fish' | 'herd' | 'heal' | 'brickyard' | 'kiln' | 'weaver' | 'beadMaker' | 'shellCutter' | 'coppersmith' | 'sealCutter';
export const JOBS: Record<Job, string> = {
  farm: 'Farmer', wood: 'Woodcutter', mine: 'Miner', forage: 'Gatherer', build: 'Builder', hunt: 'Hunter', trade: 'Seller', fish: 'Fisher', herd: 'Herder', heal: 'Healer',
  brickyard: 'Brick maker', kiln: 'Potter', weaver: 'Weaver', beadMaker: 'Bead maker', shellCutter: 'Shell cutter', coppersmith: 'Coppersmith', sealCutter: 'Seal cutter',
};
/** Seconds of practice for each step, and how much quicker the work goes. */
export const SKILLS = [
  { name: 'Beginner', from: 0, pace: 1 },
  { name: 'Skilled', from: 150, pace: 1.08 },
  { name: 'Expert', from: 450, pace: 1.16 },
  { name: 'Master', from: 1000, pace: 1.25 },
] as const;
export const stepOf = (practice = 0) => SKILLS.reduce((best, s, i) => (practice >= s.from ? i : best), 0);

/** Animals on the seals. Here each stands for a family. */
export const FAMILIES = ['Unicorn', 'Bull', 'Elephant', 'Tiger', 'Fish', 'Rhinoceros', 'Buffalo', 'Goat', 'Crocodile', 'Hare'] as const;
/** The writing of the Indus people cannot be read, so nobody knows their names. These are made up. */
export const WOMEN = ['Valli', 'Nila', 'Mina', 'Tara', 'Kani', 'Amma', 'Poni', 'Sela', 'Malai', 'Iru', 'Veni', 'Koda', 'Nari', 'Suri', 'Alli', 'Mullai', 'Tani', 'Ela', 'Puvi', 'Kayal', 'Oli', 'Nanda', 'Mara', 'Seyi', 'Runa', 'Yali', 'Kumu', 'Devi', 'Anni', 'Lali'];
export const MEN = ['Aran', 'Velan', 'Maran', 'Kovan', 'Senan', 'Karu', 'Ilan', 'Tavan', 'Oran', 'Palan', 'Suran', 'Minan', 'Iravan', 'Eran', 'Ugan', 'Anbu', 'Tiran', 'Nakan', 'Adan', 'Vetan', 'Kuran', 'Paran', 'Mutan', 'Ezhil', 'Neman', 'Chelan', 'Bodan', 'Irul', 'Garan', 'Taman'];
const FIRST = ['Pa', 'Mu', 'Ke', 'Ti', 'Vi', 'So', 'Ne', 'Ka', 'Ila', 'Eri', 'Una', 'Che', 'Ma', 'Tho', 'Ra', 'Yo', 'Anu', 'Pe'];

export interface Life {
  name: string;
  family: number;
  woman: boolean;
  /** Ticks. Those who were here from the start were born before it. */
  born: number;
  ends: number;
  /** The building they live in. */
  home: number | null;
  mate: number | null;
  /** Mother and father. */
  parents: { id: number; name: string }[];
  /** Seconds of practice in each kind of work. */
  skills: Partial<Record<Job, number>>;
  ill?: { kind: Illness; since: number };
  /** Nobody falls ill twice in a row. */
  safeUntil?: number;
  lastChild?: number;
}

/** Children play around their home. They grow up to be villagers. */
export interface Child extends Walker {
  id: number;
  life: Life;
  indoors: boolean;
}

export interface PeopleState {
  children: Child[];
  /** How sad everybody is about the dead. It fades. */
  grief: number;
  births: number;
  deaths: number;
  cured: number;
  /** The latest from the families, the newest last. */
  news: { tick: number; text: string }[];
  /** When the player was last told about an illness. */
  warned?: number;
}
export const newPeople = (): PeopleState => ({ children: [], grief: 0, births: 0, deaths: 0, cured: 0, news: [] });

export const ageOf = (life: Pick<Life, 'born'>, tick: number) => Math.max(0, Math.floor((tick - life.born) / (LIFE.year * TICKS_PER_SECOND)));
const years = (n: number) => Math.round(n * LIFE.year * TICKS_PER_SECOND);

/** The kind of work a task is. */
export function jobOf(world: World, u: Unit): Job | null {
  if (u.kind !== 'villager') return null;
  const { task } = u;
  switch (task.type) {
    case 'gather': return task.kind === 'tree' ? 'wood' : task.kind === 'bush' ? 'forage' : 'mine';
    case 'farm': return 'farm';
    case 'build': return 'build';
    case 'hunt': return 'hunt';
    case 'craft': return jobAt(world.buildings.get(task.id)?.kind);
    default: return null;
  }
}
export function jobAt(kind?: BuildingKind): Job | null {
  if (!kind) return null;
  if (kind === 'market') return 'trade';
  if (kind === 'dock') return 'fish';
  if (kind === 'cattleShed') return 'herd';
  if (kind === 'healer') return 'heal';
  if (kind === 'dryingYard') return 'fish';
  if (kind === 'dairy') return 'herd';
  if (kind === 'farm' || kind === 'garden' || kind === 'cottonField') return 'farm';
  return kind in RECIPES ? (kind as Job) : null;
}
/** What somebody has done most. */
export function bestJob(life: Life): Job | null {
  let best: Job | null = null;
  for (const [job, n] of Object.entries(life.skills) as [Job, number][]) if (!best || n > life.skills[best]!) best = job;
  return best;
}

/** Names, families, homes, skills, sickness and old age. */
export class People {
  state = newPeople();

  constructor(private world: World) {}

  /** Somebody new, as a grown-up. */
  newLife(id: number, woman: boolean, family = Math.floor(noise(id, 5, this.world.seed + 901) * FAMILIES.length)): Life {
    const { world } = this;
    const [from, to] = LIFE.young;
    const age = from + noise(id, 1, world.seed + 901) * (to - from);
    return this.life(id, woman, family, world.tick - years(age));
  }

  private life(id: number, woman: boolean, family: number, born: number): Life {
    const [a, b] = LIFE.ends;
    return { name: this.nameFor(id, woman), family, woman, born, ends: born + years(a + noise(id, 2, this.world.seed + 901) * (b - a)), home: null, mate: null, parents: [], skills: {} };
  }

  /** A name that nobody else has, as long as there are any left. */
  private nameFor(id: number, woman: boolean): string {
    const names = woman ? WOMEN : MEN;
    const used = new Set([...this.world.units.map((u) => u.life?.name), ...this.state.children.map((c) => c.life.name)]);
    const start = Math.floor(noise(id, 3, this.world.seed + 901) * names.length);
    for (let i = 0; i < names.length; i++) {
      const name = names[(start + i) % names.length];
      if (!used.has(name)) return name;
    }
    // A big city needs more of them.
    for (let i = 0; i < FIRST.length * 5; i++) {
      const n = (start * 7 + i * 11) % (FIRST.length * 5);
      const name = FIRST[Math.floor(n / 5)] + (woman ? ['li', 'na', 'ri', 'mi', 'va'] : ['ran', 'van', 'dan', 'mar', 'kan'])[n % 5];
      if (!used.has(name)) return name;
    }
    return names[start];
  }

  /** How fast somebody works, compared to a healthy beginner. */
  pace(u: Unit): number {
    const job = jobOf(this.world, u);
    return (job ? this.skill(u, job) : 1) * (u.life?.ill ? 0.5 : u.old ? 0.9 : 1);
  }

  skill(u: Unit, job: Job): number {
    return SKILLS[stepOf(u.life?.skills[job])].pace;
  }

  get ill(): number {
    let n = 0;
    for (const u of this.world.units) if (u.life?.ill) n++;
    return n;
  }

  /** What sickness and grief take away from the mood. */
  get gloom(): number {
    const { units } = this.world;
    return this.state.grief + (units.length ? (25 * this.ill) / units.length : 0);
  }

  step(): void {
    const { world, state } = this;
    const { tick } = world;
    for (const c of state.children) {
      c.prevX = c.x;
      c.prevZ = c.z;
      if (!c.indoors) world.advance(c);
    }
    if (tick % 5 === 2) this.guideHealers();
    if (tick % TICKS_PER_SECOND === 13) this.second();
    if (tick % (5 * TICKS_PER_SECOND) === 27) this.look();
  }

  /** Once a second: practice, age and play. */
  private second(): void {
    const { world, state } = this;
    state.grief = Math.max(0, state.grief - (world.court.has('purohita') ? 0.08 : 0.04));
    for (const u of [...world.units]) {
      const { life } = u;
      if (!life) continue;
      const job = u.working ? jobOf(world, u) : null;
      // Grinding herbs teaches nobody how to heal.
      if (job && (job !== 'heal' || u.patient !== undefined)) this.practise(u, life, job);
      if (!u.old && ageOf(life, world.tick) >= LIFE.old) u.old = true;
      const slow = life.ill ? 0.6 : u.old ? 0.75 : 1;
      if (slow < 1) u.slow = slow;
      else delete u.slow;
      if (world.tick >= life.ends) this.bury(u, `${life.name} has died of old age, ${ageOf(life, world.tick)} years old.`, 'info');
    }
    for (const c of [...state.children]) this.raise(c);
  }

  private practise(u: Unit, life: Life, job: Job): void {
    const before = stepOf(life.skills[job]);
    life.skills[job] = (life.skills[job] ?? 0) + 1;
    const now = stepOf(life.skills[job]);
    if (now > before && now === SKILLS.length - 1) this.world.notify(`${life.name} is now a master: ${JOBS[job].toLowerCase()}.`, 'good', u);
    else if (now > before) this.tell(`${life.name} is getting better: ${SKILLS[now].name.toLowerCase()} ${JOBS[job].toLowerCase()}.`);
  }

  private tell(text: string): void {
    const { news } = this.state;
    news.push({ tick: this.world.tick, text });
    if (news.length > 24) news.shift();
  }

  /** Everybody is told while the village is small. Later it stands with the news of the families. */
  private announce(text: string, tone: 'good' | 'info', at?: Point): void {
    this.tell(text);
    if (this.world.units.length < 16) this.world.notify(text, tone, at);
  }

  /** Every five seconds: homes, weddings, births and sickness. */
  private look(): void {
    this.settle();
    this.marry();
    this.bear();
    this.sicken();
  }

  // ---- Homes and families ----------------------------------------------------

  private roomIn(b: Building): number {
    if (b.progress < 1 || b.hp <= FLOOD.damage) return 0;
    return b.kind === 'house' ? HOUSES[b.level].homes : HOMES[b.kind] ?? 0;
  }

  private settle(): void {
    const { world } = this;
    const free = new Map<number, number>();
    for (const b of world.buildings.values()) {
      const room = this.roomIn(b);
      if (room) free.set(b.id, room);
    }
    const homeless: Unit[] = [];
    for (const u of world.units) {
      const { life } = u;
      if (!life) continue;
      if (life.mate !== null && world.getUnit(life.mate)?.life?.mate !== u.id) life.mate = null;
      if (life.home !== null && !free.has(life.home)) life.home = null;
      if (life.home === null) homeless.push(u);
      else free.set(life.home, free.get(life.home)! - 1);
    }
    const take = (life: Life, id: number) => {
      if (life.home !== null) free.set(life.home, free.get(life.home)! + 1);
      life.home = id;
      free.set(id, free.get(id)! - 1);
    };
    for (const u of homeless) {
      const life = u.life!;
      const mate = life.mate === null ? null : world.getUnit(life.mate)?.life?.home ?? null;
      if (mate !== null && free.get(mate)! > 0 && world.buildings.get(mate)?.kind !== 'camp') {
        take(life, mate);
        continue;
      }
      let best: Building | undefined;
      let least = Infinity;
      for (const [id, room] of free) {
        if (room < 1) continue;
        const b = world.buildings.get(id)!;
        if (b.kind === 'camp' && u.kind === 'villager') continue;
        // Soldiers sleep at the army house, all others prefer a house of their own.
        const score = Math.hypot(b.x - u.x, b.z - u.z) + (isBarracks(b.kind) === (u.kind !== 'villager') ? 0 : 500) + (u.station === b.id ? -400 : 0) + (b.kind === 'center' ? 60 : 0);
        if (score < least) [best, least] = [b, score];
      }
      if (best) take(life, best.id);
    }
    // Couples who live apart move together as soon as there is room.
    for (const u of world.units) {
      const life = u.life!;
      const other = life.mate === null || !life.woman ? undefined : world.getUnit(life.mate)?.life;
      if (!other || other.home === life.home) continue;
      if (life.home !== null && free.get(life.home)! > 0) take(other, life.home);
      else if (other.home !== null && free.get(other.home)! > 0) take(life, other.home);
    }
    for (const c of this.state.children) c.life.home = this.familyHome(c) ?? (c.life.home !== null && free.has(c.life.home) ? c.life.home : null);
  }

  private familyHome(c: Child): number | null {
    for (const p of c.life.parents) {
      const home = this.world.getUnit(p.id)?.life?.home;
      if (home != null) return home;
    }
    return null;
  }

  private marry(): void {
    const { world } = this;
    const free = world.units.filter((u) => u.kind === 'villager' && u.life && u.life.mate === null && !u.life.ill && ageOf(u.life, world.tick) >= LIFE.marry && ageOf(u.life, world.tick) < LIFE.old);
    for (const w of free) {
      const her = w.life!;
      if (!her.woman) continue;
      const m = free.find(({ life: his }) => !his!.woman && his!.mate === null && Math.abs(his!.born - her.born) < years(LIFE.apart) && !his!.parents.some((p) => her.parents.some((q) => q.id === p.id)));
      if (!m) continue;
      her.mate = m.id;
      m.life!.mate = w.id;
      this.tell(`${her.name} and ${m.life!.name} have become a couple.`);
      // One wedding at a time.
      return;
    }
  }

  private bear(): void {
    const { world, state } = this;
    if (world.hungry || world.city.state.happiness < LIFE.content || world.progress.state.lost) return;
    if (world.units.length + state.children.length >= world.housing * LIFE.crowd) return;
    for (const u of world.units) {
      const life = u.life!;
      if (!life.woman || life.mate === null || life.ill || life.home === null) continue;
      const father = world.getUnit(life.mate);
      if (!father?.life || father.life.home !== life.home) continue;
      const age = ageOf(life, world.tick);
      if (age < LIFE.mothers[0] || age > LIFE.mothers[1] || world.tick - (life.lastChild ?? -Infinity) < years(LIFE.rest)) continue;
      if (createRng(world.seed * 41 + u.id * 131 + world.tick)() > LIFE.birth) continue;
      if (state.children.filter((c) => c.life.parents.some((p) => p.id === u.id)).length >= LIFE.brood) continue;
      life.lastChild = world.tick;
      this.born(u, father);
      return;
    }
  }

  private born(mother: Unit, father: Unit): void {
    const { world, state } = this;
    const id = world.takeId();
    const home = world.buildings.get(mother.life!.home!)!;
    const spot = world.pickSpot({ x: home.x + home.w / 2, z: home.z + home.d }, home, false);
    const at = spot < 0 ? { x: mother.x, z: mother.z } : world.center(spot);
    // The same rule as for everyone else, so they look the same when they are grown.
    const woman = id % 2 === 0;
    const life = this.life(id, woman, mother.life!.family, world.tick);
    life.home = home.id;
    life.parents = [mother, father].map((p) => ({ id: p.id, name: p.life!.name }));
    state.children.push({ ...at, prevX: at.x, prevZ: at.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0, pace: 0.8, id, life, indoors: true });
    state.births++;
    this.announce(`${mother.life!.name} and ${father.life!.name} have a ${woman ? 'daughter' : 'son'}: ${life.name}.`, 'good', at);
  }

  /** One second in the life of a child. */
  private raise(c: Child): void {
    const { world } = this;
    const age = ageOf(c.life, world.tick);
    const home = c.life.home === null ? undefined : world.buildings.get(c.life.home);
    if (age >= LIFE.grown) {
      this.growUp(c, home);
      return;
    }
    const hour = hourOf(world.seconds);
    const stay = age < 3 || hour < 0.24 || hour > 0.82 || world.raids.state.raiders.length > 0;
    if (c.indoors) {
      if (stay || !home || (world.tick + c.id * 37) % (9 * TICKS_PER_SECOND) >= TICKS_PER_SECOND) return;
      const door = world.pickSpot({ x: home.x + home.w / 2, z: home.z + home.d }, home, false);
      if (door < 0) return;
      const at = world.center(door);
      Object.assign(c, at, { prevX: at.x, prevZ: at.z, indoors: false });
      return;
    }
    if (!isWalkable(world.map, c.x, c.z)) {
      // A wall went up where they played.
      c.path = [];
      c.indoors = true;
      return;
    }
    if (stay) {
      if (home && Math.hypot(home.x + home.w / 2 - c.x, home.z + home.d / 2 - c.z) > Math.max(home.w, home.d) / 2 + 1.6) {
        if (!c.path.length) {
          const door = world.pickSpot(c, home, false, c);
          const path = door < 0 ? null : findPath(world.map, c, world.center(door));
          if (path) world.follow(c, path);
          else c.indoors = true;
        }
      } else {
        c.path = [];
        c.indoors = true;
      }
      return;
    }
    if (c.path.length || (world.tick + c.id * 53) % (7 * TICKS_PER_SECOND) >= TICKS_PER_SECOND) return;
    const luck = createRng(world.seed * 59 + c.id * 17 + world.tick);
    // They run after each other, not far from home.
    const near = home ? { x: home.x + home.w / 2, z: home.z + home.d + 1 } : c;
    const friend = this.state.children.find((o) => o !== c && !o.indoors && Math.hypot(o.x - near.x, o.z - near.z) < 9);
    const to = friend && luck() < 0.5 ? friend : near;
    const [spot] = world.spotsAround({ x: to.x + (luck() - 0.5) * 8, z: to.z + (luck() - 0.5) * 8 }, 1, world.map, world.map.region[tileAt(world.map, c.x, c.z)]);
    const path = spot && Math.hypot(spot.x - c.x, spot.z - c.z) < 16 ? findPath(world.map, c, spot) : null;
    if (path) world.follow(c, path);
  }

  private growUp(c: Child, home?: Building): void {
    const { world, state } = this;
    let at: Point = c;
    if (!isWalkable(world.map, c.x, c.z)) {
      const spot = home ? world.pickSpot(c, home, false) : -1;
      at = spot >= 0 ? world.center(spot) : world.spotsAround(world.map.spawn, 1, world.map)[0] ?? c;
    }
    state.children = state.children.filter((o) => o !== c);
    const u = world.addUnit('villager', at.x, at.z, { id: c.id, life: c.life });
    // They have learned from watching, and go to work with their mother or father.
    const elders = c.life.parents.map((p) => world.getUnit(p.id)).filter((p): p is Unit => !!p?.life);
    for (const p of elders) {
      const job = bestJob(p.life!);
      if (job) c.life.skills[job] = Math.max(c.life.skills[job] ?? 0, Math.round(p.life!.skills[job]! * 0.25));
    }
    const model = elders.find((p) => ['gather', 'farm', 'craft'].includes(p.task.type));
    if (model) world.setTask(u, { ...model.task });
    this.announce(`${c.life.name} has grown up${model ? ` and works with ${model.life!.name}` : ''}.`, 'good', u);
  }

  // ---- Sickness and death ------------------------------------------------------

  private sicken(): void {
    const { world, state } = this;
    const { units, tick } = world;
    const sickness = world.progress.rules.sickness * (world.court.law('cleanStreets') ? 0.5 : 1) * (world.has('greatBath') ? 0.5 : 1);
    if (units.length < ILL.from) return;
    const town = units.length >= ILL.town;
    const wet = seasonAt(world.seconds) === 'rains' ? 1.6 : 1;
    const flood = world.flood > 0.3;
    const dirt = new Map<number | null, { risk: number; kind: Illness }>([[null, { risk: ILL.drains, kind: 'fever' }]]);
    const infected = new Map<number, Illness>();
    for (const { life } of units) if (life?.ill && life.home !== null) infected.set(life.home, life.ill.kind);
    const stateOf = (id: number | null) => {
      const known = dirt.get(id);
      if (known) return known;
      const home = world.buildings.get(id!);
      const thirsty = !!home && !world.hasWater(home);
      const filthy = !!home && town && home.kind === 'house' && !world.city.beside(home, true);
      const risk = ((thirsty ? ILL.water : 0) + (filthy ? ILL.drains * wet : 0) + ILL.clean) * (flood && home && world.inFloodZone(home) ? 2 : 1);
      const found = { risk, kind: (thirsty || wet === 1 ? 'stomach' : 'fever') as Illness };
      dirt.set(id, found);
      return found;
    };
    const luck = createRng(world.seed * 67 + tick);
    for (const u of [...units]) {
      const life = u.life!;
      if (life.ill) {
        if (tick - life.ill.since < ILL.lasts * TICKS_PER_SECOND) continue;
        if (luck() < (u.old ? ILL.diesOld : ILL.dies) * sickness) this.bury(u, `${life.name} has died of a ${ILLNESSES[life.ill.kind].name.toLowerCase()}. Nobody was there to help.`, 'bad');
        else this.cure(u);
        continue;
      }
      if (life.safeUntil && tick < life.safeUntil) continue;
      const home = stateOf(life.home);
      const caught = life.home === null ? undefined : infected.get(life.home);
      const risk = (home.risk + (caught ? (home.risk > ILL.clean * 2 ? ILL.spread : ILL.spread / 4) : 0)) * (u.old ? 1.5 : 1) * sickness;
      if (luck() >= risk) continue;
      life.ill = { kind: caught ?? home.kind, since: tick };
      this.tell(`${life.name} has fallen ill: ${ILLNESSES[life.ill.kind].name.toLowerCase()}.`);
      if (state.warned !== undefined && tick - state.warned < 180 * TICKS_PER_SECOND) continue;
      state.warned = tick;
      const help = !world.has('healer') ? ' Build a healer\'s house.' : [...world.buildings.values()].some((b) => b.kind === 'healer' && world.workersAt(b.id)) ? ' A healer is on the way.' : ' Send someone to work at the healer\'s house.';
      world.notify(`${life.name} is ill: ${ILLNESSES[life.ill.kind].name.toLowerCase()}. ${home.risk > ILL.clean * 2 ? 'The water or the streets are dirty.' : ''}${help}`.replace(/ {2,}/g, ' '), 'bad', u);
    }
  }

  private cure(u: Unit): void {
    const life = u.life!;
    delete life.ill;
    delete u.slow;
    life.safeUntil = this.world.tick + ILL.safe * TICKS_PER_SECOND;
  }

  /** For somebody who is gone: the others mourn. A burial ground helps them. */
  mourn(name: string | undefined): void {
    const { world, state } = this;
    state.deaths++;
    let ground: Building | undefined;
    for (const b of world.buildings.values()) if (b.kind === 'burialGround' && b.progress >= 1 && (!ground || (b.graves ?? 0) < (ground.graves ?? 0))) ground = b;
    if (ground) ground.graves = (ground.graves ?? 0) + 1;
    state.grief = Math.min(25, state.grief + (ground ? 1.5 : 6));
    if (ground && name) this.tell(`${name} rests at the burial ground.`);
  }

  private bury(u: Unit, text: string, tone: 'info' | 'bad'): void {
    const { world } = this;
    this.mourn(u.life?.name);
    this.tell(text);
    const lost = !world.has('burialGround') ? ' There is no burial ground, and people grieve.' : '';
    if (tone === 'bad' || lost || world.units.length < 16) world.notify(text + lost, tone, u);
    world.removeUnit(u);
  }

  // ---- Healers -------------------------------------------------------------------

  /** Healers stop beside whom they came for, who waits for them. */
  private guideHealers(): void {
    const { world } = this;
    for (const u of world.units) {
      if (u.patient === undefined) continue;
      const p = world.getUnit(u.patient);
      if (!p?.life?.ill || jobOf(world, u) !== 'heal') {
        delete u.patient;
        if (jobOf(world, u) === 'heal') world.follow(u, null);
        continue;
      }
      const gap = Math.hypot(p.x - u.x, p.z - u.z);
      if (gap < 4) p.tended = world.tick;
      if (gap < 1.7 && u.path.length) world.follow(u, null);
    }
  }

  /** What a healer does. True while there is somebody to look after. */
  heal(u: Unit): boolean {
    const { world } = this;
    let p = u.patient === undefined ? undefined : world.getUnit(u.patient);
    if (!p?.life?.ill) {
      p = this.nextPatient(u);
      if (!p) {
        delete u.patient;
        return false;
      }
      u.patient = p.id;
      u.work = 0;
      u.tries = 0;
    }
    if (Math.hypot(p.x - u.x, p.z - u.z) > 1.7) {
      const [spot] = world.spotsAround(p, 1, world.map, world.map.region[tileAt(world.map, u.x, u.z)]);
      const path = spot && ++u.tries < 12 ? findPath(world.map, u, spot) : null;
      if (path?.length) world.follow(u, path);
      else {
        delete u.patient;
        world.rest(u);
      }
      return true;
    }
    u.working = true;
    u.tries = 0;
    u.focus = { x: p.x, z: p.z };
    p.tended = world.tick;
    u.work += world.pace(u) / (ILL.heal * TICKS_PER_SECOND);
    if (u.work < 1) return true;
    u.work = 0;
    delete u.patient;
    this.cure(p);
    this.state.cured++;
    this.tell(`${u.life!.name} has cured ${p.life!.name}.`);
    return true;
  }

  private nextPatient(u: Unit): Unit | undefined {
    const { world } = this;
    const taken = new Set(world.units.filter((o) => o !== u).map((o) => o.patient));
    const region = world.map.region[tileAt(world.map, u.x, u.z)];
    let best: Unit | undefined;
    let least = ILL.reach;
    for (const p of world.units) {
      if (p === u || !p.life?.ill || taken.has(p.id) || world.map.region[tileAt(world.map, p.x, p.z)] !== region) continue;
      const away = Math.hypot(p.x - u.x, p.z - u.z);
      if (away < least) [best, least] = [p, away];
    }
    return best;
  }
}
