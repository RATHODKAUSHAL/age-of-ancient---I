import { LAST_AGE } from './ages';
import { type BuildingKind, BUILDINGS, type Cost, TICKS_PER_SECOND } from './defs';
import { hourOf } from './climate';
import { type AskArgs, EVENTS, type EventKind, EVENT_LIST } from './events';
import {
  COUNCIL_REST, CROWN_AGE, type Feast, FEASTING, FEASTS, type Law, LAWS, MOST_VIRTUE, type Office, OFFICE_LIST, OFFICES, type Quarter, QUARTER, QUARTERS, type Room, ROOMS,
  SALARY, SMOKY, type Tax, TAX_EVERY, TAXES, TUTOR, type Virtue, VIRTUES,
} from './courtdefs';
import { isWalkable, tileAt } from './map';
import { findPath, type Point } from './pathfinding';
import { ageOf, LIFE, MEN, WOMEN } from './people';
import { createRng, noise } from './rng';
import { type Building, distanceTo, type Task, type Unit, type Walker, type World } from './world';

/** Somebody of the royal house. They are not counted among the people, and need no home or food from the store. */
export interface Royal extends Walker {
  id: number;
  name: string;
  woman: boolean;
  born: number;
  ends: number;
  role: 'king' | 'queen' | 'child' | 'elder';
  parents: number[];
  mate: number | null;
  virtues: Record<Virtue, number>;
  indoors: boolean;
}

/** What the king is asked to decide. */
export interface Matter {
  id: number;
  kind: EventKind;
  args: AskArgs;
  until: number;
}

export type DutyKind = 'inspect' | 'open' | 'quarrel' | 'hunt' | 'review';
/** Something the king can see to in person, or send his heir for. */
export interface Duty extends Point {
  id: number;
  kind: DutyKind;
  text: string;
  /** The building it is about, or for a hunt how many beasts the king had beaten before. */
  about: number;
  until: number;
  /** The heir is on the way, and back at this tick. */
  heir?: number;
}

export interface Party {
  kind: Feast;
  /** Ticks when it begins and ends. */
  from: number;
  until: number;
  at: Point;
}

export interface CourtState {
  royals: Royal[];
  king: number;
  /** Kings so far. */
  reigns: number;
  /** Somebody rules until the heir is old enough. */
  regent: string | null;
  lesson: Virtue;
  heir: number | null;
  offices: Partial<Record<Office, number>>;
  /** Times in a row the wages could not be paid. */
  unpaid: number;
  rooms: Room[];
  works: { room: Room; progress: number } | null;
  tax: Tax;
  /** What the last collection brought. */
  taken: { gold: number; food: number };
  /** Parts of a gold piece that are left over. */
  change: number;
  laws: Law[];
  council: number;
  party: Party | null;
  feasted: number | null;
  feasts: number;
  /** Things that lift or press the mood for a while. */
  moods: { text: string; by: number; until: number }[];
  /** Work that goes better for a while, everywhere or in one building. */
  boons: { kind: 'crops' | 'work'; about: number; until: number }[];
  matter: Matter | null;
  nextMatter: number | null;
  matters: number;
  /** Stories that go on: what comes up, about whom, and when. */
  threads: { kind: EventKind; args: AskArgs; at: number }[];
  /** Stories that begin only once, and have begun. */
  told: EventKind[];
  duty: Duty | null;
  nextDuty: number | null;
  duties: number;
  /** Great buildings that were already opened. */
  opened: number[];
  quarters: { id: number; kind: Quarter; x: number; z: number }[];
  /** What happened in the royal house, the newest last. */
  chronicle: { tick: number; text: string }[];
}

export type CourtOrder =
  | { act: 'office'; office: Office; unitId: number | null }
  | { act: 'room'; room: Room }
  | { act: 'tax'; tax: Tax }
  | { act: 'law'; law: Law; on: boolean }
  | { act: 'feast'; feast: Feast }
  | { act: 'lesson'; virtue: Virtue }
  | { act: 'heir'; id: number }
  | { act: 'choose'; id: number; choice: number }
  | { act: 'duty'; heir?: boolean }
  | { act: 'quarter'; kind: Quarter; x: number; z: number }
  | { act: 'dropQuarter'; id: number };

const newCourt = (): CourtState => ({
  royals: [], king: 0, reigns: 0, regent: null, lesson: 'justice', heir: null, offices: {}, unpaid: 0, rooms: [], works: null, tax: 'none', taken: { gold: 0, food: 0 }, change: 0,
  laws: [], council: 0, party: null, feasted: null, feasts: 0, moods: [], boons: [], matter: null, nextMatter: null, matters: 0, threads: [], told: [], duty: null, nextDuty: null, duties: 0, opened: [], quarters: [], chronicle: [],
});

/** Royals have numbers of their own, far from those of the people. */
const ROYAL_ID = 910_000;
/** Ticks in a year of life. Asked for each time: the files about people and about the court load each other. */
const year = () => LIFE.year * TICKS_PER_SECOND;
const MATTERS = { from: 10, first: 60, between: 150, patience: 75 };
const DUTIES = { first: 90, between: 110, patience: 180, near: 4.5, heir: 25 };
const middle = (b: { x: number; z: number; w: number; d: number }): Point => ({ x: b.x + b.w / 2, z: b.z + b.d / 2 });

/** The royal house, its officers, and everything that is decided at court. */
export class Court {
  state = newCourt();

  constructor(private world: World) {}

  // ---- What the court does for the city -------------------------------------------

  /** The person who holds an office, if they are really doing it now. */
  holder(office: Office): Unit | undefined {
    const id = this.state.offices[office];
    const u = id === undefined ? undefined : this.world.getUnit(id);
    if (!u) return undefined;
    return OFFICES[office].soldier || u.task.type === 'serve' || u.after?.type === 'serve' || u.task.type === 'feast' ? u : undefined;
  }

  has(office: Office): boolean {
    return !!this.holder(office);
  }

  law(name: Law): boolean {
    return this.state.laws.includes(name);
  }

  room(name: Room): boolean {
    return this.state.rooms.includes(name) && !!this.palace;
  }

  get palace(): Building | undefined {
    for (const b of this.world.buildings.values()) if (b.kind === 'palace' && b.progress >= 1) return b;
    return undefined;
  }

  /** Where the king holds court: the palace, or the main building as long as there is none. */
  get seat(): Building | undefined {
    const palace = this.palace;
    if (palace) return palace;
    for (const b of this.world.buildings.values()) if (b.kind === 'center' && b.progress >= 1) return b;
    return undefined;
  }

  get king(): Royal | undefined {
    return this.state.royals.find((r) => r.id === this.state.king);
  }

  get heir(): Royal | undefined {
    return this.state.royals.find((r) => r.id === this.state.heir);
  }

  virtue(name: Virtue): number {
    return this.state.regent ? 0 : this.king?.virtues[name] ?? 0;
  }

  get pace(): number {
    let pace = this.has('mantrin') ? 1.05 : 1;
    for (const l of this.state.laws) pace *= LAWS[l].pace ?? 1;
    return pace;
  }

  get mood(): number {
    const { state, world } = this;
    const judge = this.has('pradeshta') ? 0.5 : 1;
    let mood = TAXES[state.tax].mood * judge + this.virtue('justice') * 0.6 + (this.has('purohita') ? 3 : 0) + (this.room('shrine') ? 2 : 0) + (this.room('garden') ? 3 : 0) + (state.regent ? -4 : 0);
    for (const l of state.laws) {
      const by = LAWS[l].mood ?? 0;
      mood += by < 0 ? by * judge : by;
    }
    for (const m of state.moods) if (m.until > world.tick) mood += m.by;
    for (const q of state.quarters) if (q.kind === 'homes') mood += this.counts(q).spoiled ? -2 : this.counts(q).works ? 4 : 0;
    return mood;
  }

  /** Reasons for the mood, for the page that explains it. */
  get reasons(): { text: string; by: number }[] {
    const { state, world } = this;
    const judge = this.has('pradeshta') ? 0.5 : 1;
    const list = [
      { text: `Taxes: ${TAXES[state.tax].name.toLowerCase()}`, by: TAXES[state.tax].mood * judge }, { text: 'A just king', by: this.virtue('justice') * 0.6 }, { text: 'High priest', by: this.has('purohita') ? 3 : 0 },
      { text: 'Shrine in the palace', by: this.room('shrine') ? 2 : 0 }, { text: 'Palace garden', by: this.room('garden') ? 3 : 0 }, { text: 'No grown king', by: state.regent ? -4 : 0 },
      ...state.laws.map((l) => ({ text: LAWS[l].name, by: (LAWS[l].mood ?? 0) * ((LAWS[l].mood ?? 0) < 0 ? judge : 1) })),
      ...state.moods.filter((m) => m.until > world.tick),
      { text: 'Quiet homes', by: state.quarters.filter((q) => q.kind === 'homes').reduce((n, q) => n + (this.counts(q).spoiled ? -2 : this.counts(q).works ? 4 : 0), 0) },
    ];
    return list.filter((m) => Math.abs(m.by) >= 0.5).map(({ text, by }) => ({ text, by: Math.round(by) }));
  }

  get valour(): number {
    return (1 + this.virtue('valour') * 0.02) * (this.has('senapati') ? 1.1 : 1);
  }

  get training(): number {
    return (this.has('senapati') ? 1.5 : 1) * (this.law('levy') ? 1.33 : 1);
  }

  get fireRisk(): number {
    return this.law('fireWatch') ? 0.25 : 1;
  }

  /** How much food spoils, and how much raiders carry off, compared to normal. */
  get storage(): number {
    return this.has('sannidhata') ? 0.5 : 1;
  }

  /** How much food a meal takes. */
  get helpings(): number {
    return this.law('smallShares') ? 0.8 : this.law('fullBowls') ? 1.25 : 1;
  }

  get prices(): number {
    return (1 + this.virtue('wealth') * 0.02) * (this.state.quarters.some((q) => q.kind === 'traders' && this.counts(q).works) ? 1.05 : 1);
  }

  get builders(): number {
    return this.has('karmakara') ? 1.25 : 1;
  }

  /** How fast one workshop works. */
  craft(b: Building): number {
    const { state, world } = this;
    const own = b.kind in WORKS && state.quarters.some((q) => QUARTERS[q.kind].kinds.includes(b.kind) && this.within(q, b) && this.counts(q).works);
    return (this.has('shilpin') ? 1.1 : 1) * (own ? QUARTER.bonus : 1) * (state.boons.some((o) => o.kind === 'work' && o.about === b.id && o.until > world.tick) ? 1.25 : 1);
  }

  get crops(): number {
    return this.state.boons.some((o) => o.kind === 'crops' && o.until > this.world.tick) ? 1.2 : 1;
  }

  /** People are at a feast now. */
  get feasting(): boolean {
    const { party } = this.state;
    return !!party && this.world.tick >= party.from;
  }

  get lawRoom(): number {
    return this.world.age + (this.room('lawCourt') ? 1 : 0) + (this.world.has('pillaredHall') ? 1 : 0);
  }

  price(cost: Cost): Cost {
    const less = this.has('purohita') ? 0.75 : 1;
    const known = this.world.progress.knows('festivals') ? 0.5 : 1;
    return Object.fromEntries(Object.entries(cost).map(([r, n]) => [r, Math.ceil(n * less * known)]));
  }

  // ---- Orders ----------------------------------------------------------------------

  order(o: CourtOrder): void {
    const { state, world } = this;
    switch (o.act) {
      case 'office': return this.appoint(o.office, o.unitId);
      case 'room': {
        const room = Object.hasOwn(ROOMS, o.room) ? ROOMS[o.room] : undefined;
        if (!room || !this.palace || state.works || state.rooms.includes(o.room) || !world.pay(room.cost)) return;
        state.works = { room: o.room, progress: 0 };
        return;
      }
      case 'tax': {
        if (!Object.hasOwn(TAXES, o.tax) || o.tax === state.tax) return;
        const { mood, name } = TAXES[o.tax];
        const eased = mood > TAXES[state.tax].mood;
        state.tax = o.tax;
        world.notify(o.tax === 'none' ? 'The king asks for no more taxes.' : `Taxes are now ${name.toLowerCase()}.`, eased ? 'good' : 'info');
        return;
      }
      case 'law': return this.decide(o.law, o.on);
      case 'feast': return this.prepare(o.feast);
      case 'lesson':
        if (Object.hasOwn(VIRTUES, o.virtue)) state.lesson = o.virtue;
        return;
      case 'heir': {
        const child = state.royals.find((r) => r.id === o.id && r.role === 'child');
        if (child) state.heir = child.id;
        return;
      }
      case 'choose': return this.choose(o.id, o.choice);
      case 'duty': return this.see(!!o.heir);
      case 'quarter':
        if (!Object.hasOwn(QUARTERS, o.kind) || !Number.isFinite(o.x) || !Number.isFinite(o.z) || state.quarters.length >= QUARTER.most) return;
        state.quarters.push({ id: world.takeId(), kind: o.kind, x: Math.round(o.x), z: Math.round(o.z) });
        return;
      case 'dropQuarter':
        state.quarters = state.quarters.filter((q) => q.id !== o.id);
    }
  }

  step(): void {
    const { world } = this;
    const { tick } = world;
    this.stroll();
    if (tick % TICKS_PER_SECOND !== 15) return;
    const { state } = this;
    state.moods = state.moods.filter((m) => m.until > tick);
    state.boons = state.boons.filter((m) => m.until > tick);
    this.live();
    this.runOffices();
    this.runParty();
    this.runWorks();
    this.runMatters();
    this.runDuties();
    if (Math.floor(world.seconds) % TAX_EVERY === 30) this.collect();
    if (Math.floor(world.seconds) % 20 === 6 && this.has('gramika')) this.findWork();
    if (Math.floor(world.seconds) % 20 === 12 && this.has('duta')) for (const c of world.rivals.cities) if (c.met && c.feel[0] < 45) c.feel[0] += 0.8;
  }

  cheer(text: string, by: number, seconds: number): void {
    const { state, world } = this;
    state.moods = state.moods.filter((m) => m.text !== text);
    state.moods.push({ text, by, until: world.tick + seconds * TICKS_PER_SECOND });
  }

  boon(kind: 'crops' | 'work', seconds: number, about = 0): void {
    this.state.boons.push({ kind, about, until: this.world.tick + seconds * TICKS_PER_SECOND });
  }

  grow(virtue: Virtue, by = 1): void {
    const { king, heir } = this;
    if (king) king.virtues[virtue] = Math.min(MOST_VIRTUE, king.virtues[virtue] + by);
    // The heir watches.
    if (heir && this.years(heir) >= TUTOR.from) heir.virtues[virtue] = Math.min(MOST_VIRTUE, heir.virtues[virtue] + by / 2);
  }

  private tell(text: string, tone?: 'good' | 'bad' | 'info', at?: Point): void {
    const { chronicle } = this.state;
    chronicle.push({ tick: this.world.tick, text });
    if (chronicle.length > 20) chronicle.shift();
    if (tone) this.world.notify(text, tone, at);
  }

  // ---- The royal house ---------------------------------------------------------------

  start(): void {
    const { state } = this;
    if (state.royals.length) return;
    this.found(34);
  }

  restore(s: CourtState): void {
    this.state = { ...newCourt(), ...s };
    // JSON has no Infinity and stores it as null.
    for (const r of this.state.royals) r.closest ??= Infinity;
  }

  years(r: Royal): number {
    return ageOf(r, this.world.tick);
  }

  get dynasty(): string {
    return this.world.age === LAST_AGE ? 'Samrat' : 'Raja';
  }

  titleOf(r: Royal): string {
    const { state } = this;
    if (r.id === state.king) return r.woman ? (this.world.age === LAST_AGE ? 'Samrajni' : 'Rani') : this.dynasty;
    if (r.id === state.heir) return r.woman ? 'Yuvarani' : 'Yuvaraja';
    return r.role === 'queen' ? 'Queen' : r.role === 'elder' ? 'Elder of the house' : r.woman ? 'Princess' : 'Prince';
  }

  /** A new house begins: a king, his wife and two children. */
  private found(age: number, name?: string): void {
    const king = this.royal(false, 'king', age, name);
    const queen = this.royal(true, 'queen', age - 4);
    king.mate = queen.id;
    queen.mate = king.id;
    this.state.king = king.id;
    this.state.reigns++;
    for (const [woman, years] of [[false, 8], [true, 4]] as const) this.royal(woman, 'child', years).parents = [king.id, queen.id];
    this.state.heir = this.state.royals.find((r) => r.role === 'child' && !r.woman)!.id;
  }

  private royal(woman: boolean, role: Royal['role'], age: number, name?: string): Royal {
    const { state, world } = this;
    const id = Math.max(ROYAL_ID, ...state.royals.map((r) => r.id), state.king) + 1;
    const names = woman ? WOMEN : MEN;
    const used = new Set(state.royals.map((r) => r.name));
    let at = Math.floor(noise(id, 7, world.seed + 77) * names.length);
    while (used.has(names[at])) at = (at + 1) % names.length;
    const [a, b] = LIFE.ends;
    const born = world.tick - Math.round((age + noise(id, 8, world.seed + 77) * 0.9) * year());
    const p = world.map.spawn;
    const r: Royal = {
      id, name: name ?? names[at], woman, role, born, ends: born + Math.round((a + 2 + noise(id, 9, world.seed + 77) * (b - a)) * year()), parents: [], mate: null, virtues: { valour: 0, wealth: 0, justice: 0 },
      x: p.x, z: p.z, prevX: p.x, prevZ: p.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0, pace: 0.6, indoors: true,
    };
    state.royals.push(r);
    return r;
  }

  /** One second in the life of the royal house. */
  private live(): void {
    const { state, world } = this;
    const { king, heir } = this;
    for (const r of [...state.royals]) if (world.tick >= r.ends) this.die(r);
    if (heir && this.years(heir) >= TUTOR.from) heir.virtues[state.lesson] = Math.min(MOST_VIRTUE, heir.virtues[state.lesson] + (this.room('chambers') ? 1.5 : 1) / TUTOR.step);
    if (state.regent) {
      if (heir && this.years(heir) >= CROWN_AGE) this.crown(heir);
      return;
    }
    if (!king) return;
    if (!heir) state.heir = state.royals.filter((r) => r.role === 'child').sort((a, b) => a.born - b.born)[0]?.id ?? null;
    // Children, and a wife or husband for a king who has none.
    if (Math.floor(world.seconds) % 10) return;
    const luck = createRng(world.seed * 83 + world.tick);
    const mate = state.royals.find((r) => r.id === king.mate);
    if (!mate) {
      if (this.years(king) < 55 && this.years(king) >= LIFE.marry && luck() < 0.05) this.wed(king);
      return;
    }
    const mother = king.woman ? king : mate;
    const small = state.royals.filter((r) => r.parents.includes(king.id));
    if (small.length < 4 && this.years(mother) < LIFE.mothers[1] && small.every((r) => this.years(r) >= 3) && luck() < 0.03) {
      const woman = luck() < 0.5;
      const child = this.royal(woman, 'child', 0);
      child.born = world.tick;
      child.parents = [king.id, mate.id];
      this.tell(`A ${woman ? 'princess' : 'prince'} is born: ${child.name}.`, 'good');
      this.cheer('A royal birth', 3, 90);
    }
  }

  wed(r: Royal, name?: string): Royal {
    const mate = this.royal(!r.woman, r.id === this.state.king ? 'queen' : 'elder', Math.max(LIFE.marry, this.years(r) - 3), name);
    mate.mate = r.id;
    r.mate = mate.id;
    this.tell(`${this.titleOf(r)} ${r.name} has married ${mate.name}.`, 'good');
    this.cheer('A royal wedding', 6, 150);
    return mate;
  }

  private die(r: Royal): void {
    const { state, world } = this;
    const title = this.titleOf(r);
    const age = this.years(r);
    state.royals = state.royals.filter((o) => o !== r);
    for (const o of state.royals) if (o.mate === r.id) o.mate = null;
    if (r.id === state.heir) state.heir = null;
    if (r.id !== state.king) {
      if (r.role !== 'child') this.tell(`${title} ${r.name} has died, ${age} years old.`, 'info');
      return;
    }
    world.people.state.grief = Math.min(25, world.people.state.grief + 5);
    const next = this.heir ?? state.royals.filter((o) => o.role === 'child').sort((a, b) => a.born - b.born)[0];
    if (next && this.years(next) >= CROWN_AGE) {
      this.tell(`${title} ${r.name} has died, ${age} years old. The whole city mourns.`, 'info');
      this.crown(next);
    } else if (next) {
      state.heir = next.id;
      const guide = this.has('mantrin') ? this.holder('mantrin')!.life?.name : state.royals.find((o) => o.role === 'queen')?.name;
      state.regent = guide ?? 'The council';
      this.tell(`${title} ${r.name} has died, ${age} years old. ${next.name} is too young to rule, so ${guide ? `${guide} rules` : 'the council rules'} until then.`, 'bad');
    } else {
      // Nobody is left: the council chooses the wisest of the people.
      const wise = world.units.filter((u) => u.life && !u.life.woman).sort((a, b) => a.life!.born - b.life!.born).find((u) => ageOf(u.life!, world.tick) < 45);
      this.found(wise ? Math.max(24, ageOf(wise.life!, world.tick)) : 30, wise?.life?.name);
      this.tell(`${title} ${r.name} has died without an heir. The council of elders chose a new king from the people: ${this.king!.name}.`, 'info');
      this.renew();
    }
  }

  private crown(r: Royal): void {
    const { state } = this;
    for (const o of state.royals) if (o.role === 'queen') o.role = 'elder';
    for (const o of state.royals) if (o.role === 'child' && o !== r && o.parents[0] !== r.id) o.role = this.years(o) >= CROWN_AGE ? 'elder' : 'child';
    r.role = 'king';
    state.king = r.id;
    state.regent = null;
    state.reigns++;
    state.heir = state.royals.filter((o) => o.role === 'child').sort((a, b) => a.born - b.born)[0]?.id ?? null;
    const mate = state.royals.find((o) => o.id === r.mate);
    if (mate) mate.role = 'queen';
    this.tell(`${this.titleOf(r)} ${r.name} has been crowned. ${r.woman ? 'She' : 'He'} is the ${ordinal(state.reigns)} to rule.`, 'good');
    this.cheer('A new king', 6, 120);
    this.renew();
  }

  /** The one who leads the soldiers is now somebody young and healthy. */
  private renew(): void {
    this.world.king.renew();
  }

  /** The family walks about near the palace by day. */
  private stroll(): void {
    const { state, world } = this;
    const { tick } = world;
    for (const r of state.royals) {
      r.prevX = r.x;
      r.prevZ = r.z;
      // The king himself is on the map as the one the player leads.
      if (r.id === state.king) continue;
      if (!r.indoors) world.advance(r);
      if ((tick + r.id * 31) % (9 * TICKS_PER_SECOND)) continue;
      const home = this.seat;
      const hour = hourOf(world.seconds);
      const stay = !home || this.years(r) < 3 || hour < 0.28 || hour > 0.8 || world.raids.state.raiders.length > 0;
      if (stay || (r.path.length === 0 && !isWalkable(world.map, r.x, r.z))) {
        r.indoors = true;
        r.path = [];
        continue;
      }
      const luck = createRng(world.seed * 61 + r.id * 19 + tick);
      if (r.indoors) {
        const door = luck() < 0.6 ? world.pickSpot({ x: home.x + home.w / 2, z: home.z + home.d }, home, false) : -1;
        if (door >= 0) {
          const at = world.center(door);
          Object.assign(r, at, { prevX: at.x, prevZ: at.z, indoors: false });
        }
        continue;
      }
      if (r.path.length || luck() < 0.4) continue;
      if (luck() < 0.15) {
        r.indoors = true;
        continue;
      }
      const front = { x: home.x + home.w / 2 + (luck() - 0.5) * (home.w + 4), z: home.z + home.d + 0.5 + luck() * 4 };
      const [spot] = world.spotsAround(front, 1, world.map, world.map.region[tileAt(world.map, r.x, r.z)]);
      const path = spot && findPath(world.map, r, spot);
      if (path) world.follow(r, path);
    }
  }

  // ---- Offices -------------------------------------------------------------------------

  /** Why nobody can hold an office now, or null when somebody can. */
  closed(office: Office): string | null {
    const { needs } = OFFICES[office];
    if (needs === 'main') return null;
    if (!this.palace) return 'Needs a palace';
    return needs === 'palace' || this.state.rooms.includes(needs) ? null : `Needs a room in the palace: ${ROOMS[needs].name.toLowerCase()}`;
  }

  suits(office: Office, u: Unit): boolean {
    return !!u.life && (u.kind !== 'villager') === !!OFFICES[office].soldier && !this.officeOf(u.id);
  }

  officeOf(id: number): Office | undefined {
    return OFFICE_LIST.find((o) => this.state.offices[o] === id);
  }

  /** How well somebody would do, for the list to choose from. */
  fitness(office: Office, u: Unit): number {
    const { good } = OFFICES[office];
    const age = ageOf(u.life!, this.world.tick);
    return (good ? Math.max(...good.map((j) => u.life!.skills[j] ?? 0)) : 0) + (office === 'senapati' ? (u.drill ?? 0) * 2 : 0) + Math.min(40, age) * 4 - (u.life!.ill ? 400 : 0) - (age > 58 ? 300 : 0);
  }

  private appoint(office: Office, id: number | null): void {
    const { state, world } = this;
    if (!Object.hasOwn(OFFICES, office)) return;
    const u = id === null ? undefined : world.getUnit(id);
    if (id !== null && (!u || this.closed(office) || !this.suits(office, u))) return;
    this.dismiss(office);
    if (!u) return;
    state.offices[office] = u.id;
    if (!OFFICES[office].soldier) {
      delete u.after;
      delete u.sent;
      world.setTask(u, { type: 'serve', id: this.seat?.id ?? 0 });
    }
    this.tell(`${u.life!.name} is now ${OFFICES[office].title}: ${OFFICES[office].name.toLowerCase()}.`, 'good', u);
  }

  private dismiss(office: Office): void {
    const { state, world } = this;
    const u = world.getUnit(state.offices[office] ?? -1);
    delete state.offices[office];
    if (u?.task.type === 'serve') world.rest(u);
    if (u?.after?.type === 'serve') delete u.after;
  }

  private runOffices(): void {
    const { state, world } = this;
    for (const office of OFFICE_LIST) {
      const id = state.offices[office];
      if (id === undefined) continue;
      const u = world.getUnit(id);
      const { title, soldier } = OFFICES[office];
      if (!u || (soldier && u.kind === 'villager') || this.closed(office)) {
        this.dismiss(office);
        if (!u) this.tell(`The office of the ${title} is empty.`, 'info');
        continue;
      }
      // Back to their duties as soon as they have nothing else to do.
      if (!soldier && u.task.type === 'idle' && !u.after && !u.sent && !world.raids.state.raiders.length) world.setTask(u, { type: 'serve', id: this.seat?.id ?? 0 });
    }
  }

  /** Half the time at court, and half out among the people. */
  serve(u: Unit, task: Extract<Task, { type: 'serve' }>): void {
    const { world } = this;
    const office = this.officeOf(u.id);
    const seat = this.seat;
    if (!office || !seat) {
      world.rest(u);
      return;
    }
    const round = Math.floor(world.seconds / 32 + u.id * 0.37);
    let place = seat;
    if (round % 2) {
      const all = [...world.buildings.values()].filter((b) => b.progress >= 1 && OFFICES[office].visits.includes(b.kind) && distanceTo(b, seat.x, seat.z) < 40);
      place = all[(round >> 1) % Math.max(1, all.length)] ?? seat;
    }
    if (task.id !== place.id) {
      task.id = place.id;
      u.tries = 0;
    }
    if (!world.atWork(u, place, false)) return;
    // They talk and look on, and carry nothing.
    u.working = false;
    u.carry = null;
  }

  private findWork(): void {
    const { world } = this;
    for (const u of world.units) {
      if (u.kind !== 'villager' || u.task.type !== 'idle' || u.sent || u.after || u.life?.ill || this.officeOf(u.id)) continue;
      const field = [...world.buildings.values()].filter((b) => (b.crop || b.kind === 'brickyard' || b.kind === 'kiln') && b.progress >= 1 && world.freeSlots(b) > 0 && distanceTo(b, u.x, u.z) < 40).sort((a, b) => distanceTo(a, u.x, u.z) - distanceTo(b, u.x, u.z))[0];
      if (field) world.issue({ type: 'work', unitIds: [u.id], target: 'building', id: field.id });
      else {
        const { wood, stone } = world.stock;
        const node = world.findNode(stone < wood / 2 ? 'stone' : 'tree', u, 40);
        if (node) world.issue({ type: 'work', unitIds: [u.id], target: 'node', id: node.id });
      }
      return;
    }
  }

  // ---- Taxes and laws --------------------------------------------------------------------

  /** What the next collection will bring. */
  get due(): { gold: number; food: number; wages: number } {
    const { state, world } = this;
    const { gold, food } = TAXES[state.tax];
    const people = world.units.length + world.people.state.children.length / 2;
    const more = (this.has('samaharta') ? 1.33 : 1) * (1 + this.virtue('wealth') * 0.02);
    return { gold: people * gold * more, food: people * food * more, wages: OFFICE_LIST.filter((o) => state.offices[o] !== undefined).length * SALARY };
  }

  private collect(): void {
    const { state, world } = this;
    const { gold, food, wages } = this.due;
    state.taken = { gold: Math.round(gold * 10) / 10, food: Math.floor(food) };
    state.change += gold - wages;
    world.stock.food += Math.floor(food);
    const whole = Math.trunc(state.change);
    state.change -= whole;
    if (world.stock.gold + whole >= 0) {
      world.stock.gold += whole;
      state.unpaid = 0;
      return;
    }
    // Not enough for the wages.
    world.stock.gold = 0;
    state.change = 0;
    state.unpaid++;
    if (state.unpaid === 1) world.notify('There is no gold for the officers of the court. Raise a tax or sell goods, or they will leave their offices.', 'bad');
    else if (state.unpaid >= 3) {
      const last = OFFICE_LIST.filter((o) => state.offices[o] !== undefined).at(-1);
      if (!last) return;
      const who = world.getUnit(state.offices[last]!)?.life?.name;
      this.dismiss(last);
      this.tell(`${who ?? 'Somebody'} was not paid, and is no longer ${OFFICES[last].title}.`, 'bad');
    }
  }

  /** The oldest of the people sit in the council. */
  get elders(): Unit[] {
    return this.world.units.filter((u) => u.kind === 'villager' && u.life).sort((a, b) => a.life!.born - b.life!.born).slice(0, 4);
  }

  private decide(law: Law, on: boolean): void {
    const { state, world } = this;
    if (!Object.hasOwn(LAWS, law) || on === this.law(law) || world.tick < state.council) return;
    const { not, name } = LAWS[law];
    const others = state.laws.filter((l) => l !== law && l !== not);
    if (on && others.length >= this.lawRoom) return;
    state.laws = on ? [...others, law] : others.concat(state.laws.filter((l) => l === not));
    state.council = world.tick + COUNCIL_REST * (this.has('mantrin') ? 0.5 : 1) * TICKS_PER_SECOND;
    world.notify(on ? `A new law: ${name.toLowerCase()}.` : `The council has ended a law: ${name.toLowerCase()}.`, 'info');
  }

  // ---- Quarters ----------------------------------------------------------------------------

  private within(q: Point, b: Building): boolean {
    const m = middle(b);
    return Math.hypot(m.x - q.x, m.z - q.z) <= QUARTER.reach;
  }

  private cache = new Map<number, { tick: number; count: number; works: boolean; spoiled: boolean }>();

  counts(q: CourtState['quarters'][number]): { count: number; works: boolean; spoiled: boolean } {
    const { world } = this;
    const now = Math.floor(world.tick / 40);
    const known = this.cache.get(q.id);
    if (known?.tick === now) return known;
    let count = 0;
    let spoiled = false;
    for (const b of world.buildings.values()) {
      if (b.progress < 1 || !this.within(q, b)) continue;
      if (QUARTERS[q.kind].kinds.includes(b.kind)) count++;
      if (q.kind === 'homes' && SMOKY.includes(b.kind)) spoiled = true;
    }
    const found = { tick: now, count, works: count >= QUARTER.least && !spoiled, spoiled };
    this.cache.set(q.id, found);
    return found;
  }

  // ---- The palace --------------------------------------------------------------------------

  private runWorks(): void {
    const { state } = this;
    if (!state.works || !this.palace) return;
    const { room } = state.works;
    state.works.progress += this.builders / ROOMS[room].time;
    if (state.works.progress < 1) return;
    state.rooms.push(room);
    state.works = null;
    this.tell(`${ROOMS[room].name} finished in the palace.`, 'good', middle(this.palace));
  }

  // ---- Feasts --------------------------------------------------------------------------------

  /** Why a feast cannot be held now. */
  notNow(kind: Feast): string | null {
    const { state, world } = this;
    const f = FEASTS[kind];
    if (state.party) return 'A feast is already being prepared';
    if (world.age < f.age) return 'Comes with a later age';
    if (f.needs && !world.has(f.needs)) return `Needs: ${BUILDINGS[f.needs].name}`;
    const wait = state.feasted === null ? 0 : state.feasted + FEASTING.rest * TICKS_PER_SECOND - world.tick;
    if (wait > 0) return `People are still tired from the last feast (${Math.ceil(wait / TICKS_PER_SECOND)} s)`;
    if (world.raids.state.raiders.length) return 'Not while raiders are here';
    return null;
  }

  private prepare(kind: Feast): void {
    const { state, world } = this;
    if (!Object.hasOwn(FEASTS, kind) || this.notNow(kind) || !world.pay(this.price(FEASTS[kind].cost))) return;
    let from = world.tick + FEASTING.prepare * TICKS_PER_SECOND;
    // Lamps are for the dark.
    if (kind === 'lamps') while (hourOf(from / TICKS_PER_SECOND) < 0.77 || hourOf(from / TICKS_PER_SECOND) > 0.9) from += TICKS_PER_SECOND;
    const place = [...world.buildings.values()].find((b) => b.kind === (kind === 'water' ? 'greatBath' : 'center') && b.progress >= 1);
    if (!place) return;
    state.party = { kind, from, until: from + FEASTS[kind].lasts * TICKS_PER_SECOND, at: world.openGround({ x: place.x + place.w / 2, z: place.z + place.d + 3.5 }) };
    world.notify(`People prepare a feast: ${FEASTS[kind].name.toLowerCase()}.`, 'good', state.party.at);
  }

  private runParty(): void {
    const { state, world } = this;
    const { party } = state;
    if (!party || world.tick < party.from) return;
    const { name, mood } = FEASTS[party.kind];
    const raid = world.raids.state.raiders.length > 0;
    if (world.tick >= party.until || raid) {
      state.party = null;
      state.feasted = world.tick;
      if (!raid) {
        state.feasts++;
        this.cheer(name, mood, FEASTING.joy);
        world.notify(`${name}: people will talk about it for a long time.`, 'good', party.at);
      }
      for (const u of world.units) if (u.task.type === 'feast') world.rest(u);
      return;
    }
    if (world.tick - party.from < TICKS_PER_SECOND) world.notify(`${name} begins.`, 'good', party.at);
    // Everybody comes who has the time. Only the healers and those who build stay at work.
    for (const u of world.units) {
      if (u.kind !== 'villager' || u.after || u.sent || u.carry || u.patient !== undefined || u.life?.ill || !['idle', 'gather', 'farm', 'craft', 'serve'].includes(u.task.type)) continue;
      const { task } = u;
      world.setTask(u, { type: 'feast', id: party.from });
      if (task.type !== 'idle') u.after = task;
    }
  }

  /** Everyone at the feast has a place in rings around the fire, or before the steps of the bath. */
  feastSpot(n: number, party: Party): Point {
    const ring = n < 10 ? 0 : n < 26 ? 1 : 2;
    const k = n - [0, 10, 26][ring];
    const a = (k / [10, 16, 24][ring]) * Math.PI * 2 + ring * 0.3;
    const r = 2.3 + ring * 1.3;
    return { x: party.at.x + Math.sin(a) * r * 1.25, z: party.at.z + 1 + Math.cos(a) * r };
  }

  celebrate(u: Unit): void {
    const { world } = this;
    const { party } = this.state;
    if (!party || !this.feasting) {
      world.rest(u);
      return;
    }
    const guests = world.units.filter((o) => o.task.type === 'feast');
    const n = guests.indexOf(u);
    const past = (world.tick - party.from) / TICKS_PER_SECOND;
    // The procession first gathers at the main building, and then goes off one behind the other.
    const seat = party.kind === 'water' ? this.gathering : undefined;
    const waits = seat && past < 14 + n * 0.55;
    const to = waits ? this.feastSpot(n % 50, { ...party, at: seat }) : this.feastSpot(n % 50, party);
    if (Math.hypot(u.x - to.x, u.z - to.z) < 1.1) {
      u.working = !waits;
      u.focus = waits ? seat : party.at;
      return;
    }
    if ((world.tick + u.id) % 10) return;
    const [spot] = world.spotsAround(to, 1, world.map, world.map.region[tileAt(world.map, u.x, u.z)]);
    if (spot && Math.hypot(u.x - spot.x, u.z - spot.z) < 0.8) {
      u.working = !waits;
      u.focus = party.at;
      return;
    }
    const path = spot && ++u.tries < 8 ? findPath(world.map, u, spot) : null;
    if (path) {
      u.spot = tileAt(world.map, spot.x, spot.z);
      world.follow(u, path);
    }
  }

  private get gathering(): Point | undefined {
    return this.world.hearth;
  }

  // ---- Matters to decide ------------------------------------------------------------------------

  private runMatters(): void {
    const { state, world } = this;
    const { matter } = state;
    if (matter) {
      if (world.tick >= matter.until) this.settle(matter, EVENTS[matter.kind].mild);
      return;
    }
    if (world.units.length < MATTERS.from || world.progress.state.lost) return;
    state.nextMatter ??= world.tick + MATTERS.first * TICKS_PER_SECOND;
    if (world.raids.state.raiders.length || this.feasting) return;
    const due = state.threads.find((t) => t.at <= world.tick);
    if (due && world.tick >= state.nextMatter - (MATTERS.between - MATTERS.patience) * TICKS_PER_SECOND) {
      state.threads = state.threads.filter((t) => t !== due);
      // A little quiet after it, before something new comes up.
      state.nextMatter = world.tick + MATTERS.between * TICKS_PER_SECOND;
      this.ask(due.kind, undefined, due.args);
      return;
    }
    if (world.tick < state.nextMatter) return;
    state.nextMatter = world.tick + MATTERS.between * TICKS_PER_SECOND;
    const luck = createRng(world.seed * 89 + state.matters * 13 + 5);
    const open = EVENT_LIST.filter((k) => k !== this.last && (EVENTS[k].when?.(world) ?? true));
    if (!open.length) return;
    const all = open.reduce((sum, k) => sum + (EVENTS[k].often?.(world) ?? 1), 0);
    let at = luck() * all;
    const kind = open.find((k) => (at -= EVENTS[k].often?.(world) ?? 1) <= 0) ?? open[0];
    this.ask(kind, luck);
  }

  private last: EventKind | null = null;

  /** What was decided has consequences: another part of the story comes up later. */
  plan(kind: EventKind, args: AskArgs, seconds: number): void {
    const { state, world } = this;
    state.threads = state.threads.filter((t) => t.kind !== kind);
    state.threads.push({ kind, args, at: world.tick + seconds * TICKS_PER_SECOND });
  }

  /** Puts a matter before the king. `args` belong to a story that goes on. */
  ask(kind: EventKind, luck: () => number = createRng(this.world.seed * 97 + this.world.tick), args?: AskArgs): void {
    const { state, world } = this;
    this.last = kind;
    state.matters++;
    if (ONCE.includes(kind)) state.told.push(kind);
    state.matter = { id: world.takeId(), kind, args: args ?? EVENTS[kind].args?.(world, luck) ?? {}, until: world.tick + MATTERS.patience * TICKS_PER_SECOND };
  }

  private choose(id: number, choice: number): void {
    const { matter } = this.state;
    if (matter?.id === id) this.settle(matter, choice);
  }

  private settle(matter: Matter, index: number): void {
    const { state, world } = this;
    const choice = EVENTS[matter.kind].choices[index];
    if (!choice || choice.blocked?.(world, matter.args)) return;
    if (choice.cost && !world.pay(typeof choice.cost === 'function' ? choice.cost(world, matter.args) : choice.cost)) return;
    state.matter = null;
    const text = choice.does(world, matter.args);
    world.notify(text, 'info');
    this.tell(text);
  }

  // ---- Duties of the king ------------------------------------------------------------------------

  private runDuties(): void {
    const { state, world } = this;
    const { duty } = state;
    if (duty) {
      if (duty.heir !== undefined) {
        if (world.tick >= duty.heir) this.fulfil(duty, true);
        return;
      }
      if (duty.kind === 'hunt' && world.king.state.beasts > duty.about) this.fulfil(duty, false);
      else if (world.tick >= duty.until || (duty.kind !== 'hunt' && duty.kind !== 'quarrel' && !world.buildings.has(duty.about))) state.duty = null;
      return;
    }
    if (world.units.length < 8) return;
    state.nextDuty ??= world.tick + DUTIES.first * TICKS_PER_SECOND;
    if (world.tick < state.nextDuty) return;
    state.nextDuty = world.tick + DUTIES.between * TICKS_PER_SECOND;
    state.duty = this.findDuty();
  }

  private findDuty(): Duty | null {
    const { world, state } = this;
    const luck = createRng(world.seed * 101 + state.duties * 7 + Math.floor(world.seconds));
    const until = world.tick + DUTIES.patience * TICKS_PER_SECOND;
    const make = (kind: DutyKind, text: string, at: Point, about: number): Duty => ({ id: world.takeId(), kind, text, about, x: at.x, z: at.z, until });
    const front = (b: Building) => ({ x: b.x + b.w / 2, z: b.z + b.d + 0.6 });
    const ready = [...world.buildings.values()].filter((b) => b.progress >= 1);
    const options: (() => Duty | null)[] = [
      () => {
        const b = ready.filter((o) => o.kind in WORKS && world.workersAt(o.id));
        const one = b[Math.floor(luck() * b.length)];
        return one ? make('inspect', `Look at the work of the ${BUILDINGS[one.kind].name.toLowerCase()}.`, front(one), one.id) : null;
      },
      () => {
        const b = ready.filter((o) => GRAND.includes(o.kind) && !state.opened.includes(o.id)).at(-1);
        if (!b) return null;
        state.opened.push(b.id);
        return make('open', `Open the new ${BUILDINGS[b.kind].name.toLowerCase()} before the people.`, front(b), b.id);
      },
      () => {
        const homes = ready.filter((o) => o.kind === 'house');
        const b = homes[Math.floor(luck() * homes.length)];
        return b ? make('quarrel', 'Two neighbours quarrel over a wall. Hear them both.', front(b), b.id) : null;
      },
      () => {
        const beast = [...world.wildlife.animals.values()].filter((a) => !a.dead && (a.kind === 'tiger' || a.kind === 'lion') && Math.hypot(a.x - world.map.spawn.x, a.z - world.map.spawn.z) < 60)[0];
        return beast ? make('hunt', `A ${beast.kind} was seen near the fields. Lead the hunt.`, { x: beast.x, z: beast.z }, world.king.state.beasts) : null;
      },
      () => {
        const b = ready.find((o) => o.kind === 'camp' && world.army.membersOf(o.id).length > 3);
        return b ? make('review', 'The soldiers wait for their king to look at their ranks.', front(b), b.id) : null;
      },
    ];
    const from = Math.floor(luck() * options.length);
    for (let i = 0; i < options.length; i++) {
      const duty = options[(from + i) % options.length]();
      if (duty) return duty;
    }
    return null;
  }

  /** Whether the king stands where he is needed. */
  get atDuty(): boolean {
    const { duty } = this.state;
    const { king } = this.world;
    return !!duty && duty.heir === undefined && duty.kind !== 'hunt' && king.stands && Math.hypot(king.state.x - duty.x, king.state.z - duty.z) < DUTIES.near;
  }

  get heirMayGo(): boolean {
    const { heir, state } = this;
    return !!heir && this.years(heir) >= CROWN_AGE - 2 && !!state.duty && state.duty.heir === undefined && state.duty.kind !== 'hunt';
  }

  private see(heir: boolean): void {
    const { duty } = this.state;
    if (!duty) return;
    if (heir) {
      if (this.heirMayGo) duty.heir = this.world.tick + DUTIES.heir * TICKS_PER_SECOND;
    } else if (this.atDuty) this.fulfil(duty, false);
  }

  private fulfil(duty: Duty, byHeir: boolean): void {
    const { state, world, heir } = this;
    state.duty = null;
    state.duties++;
    const { virtue, mood, seconds, text } = DEEDS[duty.kind];
    if (byHeir && heir) heir.virtues[virtue] = Math.min(MOST_VIRTUE, heir.virtues[virtue] + 1);
    else this.grow(virtue);
    this.cheer(text, byHeir ? mood / 2 : mood, seconds);
    if (duty.kind === 'inspect') this.boon('work', 150, duty.about);
    if (duty.kind === 'review') for (const u of world.army.membersOf(duty.about)) u.drill = (u.drill ?? 0) + 15;
    if (duty.kind === 'hunt') world.stock.meat += 20;
    this.tell(`${text}. ${byHeir ? `${heir?.name ?? 'The heir'} did well, and has learned something` : `The king has grown in ${VIRTUES[virtue].name.toLowerCase()}`}.`, 'good', duty);
  }
}

/** Great stories begin only once in a village. */
const ONCE: EventKind[] = ['foundling', 'brother'];
const DEEDS: Record<DutyKind, { virtue: Virtue; mood: number; seconds: number; text: string }> = {
  inspect: { virtue: 'wealth', mood: 2, seconds: 90, text: 'The craftsmen were praised' },
  open: { virtue: 'justice', mood: 5, seconds: 150, text: 'A new building was opened' },
  quarrel: { virtue: 'justice', mood: 4, seconds: 120, text: 'A quarrel was settled fairly' },
  hunt: { virtue: 'valour', mood: 5, seconds: 120, text: 'The beast near the fields is dead' },
  review: { virtue: 'valour', mood: 2, seconds: 90, text: 'The army was reviewed' },
};
/** Workshops that a visit of the king spurs on, and that gain from a quarter of their own. */
const WORKS: Partial<Record<BuildingKind, true>> = { kiln: true, brickyard: true, weaver: true, beadMaker: true, shellCutter: true, coppersmith: true, sealCutter: true };
const GRAND: BuildingKind[] = ['greatGranary', 'pillaredHall', 'greatDock', 'temple', 'greatBath', 'granary', 'market', 'reservoir', 'dock', 'palace', 'tradingYard', 'windmill'];
const ordinal = (n: number) => ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n - 1] ?? `${n}th`;
