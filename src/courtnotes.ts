import { type Cost, TICKS_PER_SECOND } from './sim/defs';
import type { Duty } from './sim/court';
import {
  COUNCIL_REST, type Feast, FEAST_LIST, FEASTS, type Law, type Office, OFFICE_LIST, type Quarter, type Room, type Tax, TAX_EVERY, TUTOR, type Virtue,
} from './sim/courtdefs';
import { EVENTS } from './sim/events';
import { rankOf, RANKS } from './sim/army';
import { ageOf, bestJob, JOBS } from './sim/people';
import type { World } from './sim/world';

/** Something the king has to decide, as the card shows it. */
export interface MatterNote {
  id: number;
  title: string;
  text: string;
  seconds: number;
  /** An earlier decision comes back. */
  later: boolean;
  choices: { text: string; hint: string; cost: Cost | null; blocked: string | null }[];
}
export interface DutyNote {
  id: number;
  kind: Duty['kind'];
  text: string;
  seconds: number;
  /** The heir is on the way. */
  sent: boolean;
  heirMayGo: boolean;
}
export interface FeastNote {
  kind: Feast;
  /** Seconds until it begins, or 0 once it goes on. */
  begins: number;
  left: number;
}
/** What the cards at the side need, whatever is open. */
export interface CourtNote {
  matter: MatterNote | null;
  duty: DutyNote | null;
  feast: FeastNote | null;
  fires: number;
  /** An office could be filled, or a room built, and nobody has looked yet. */
  palace: boolean;
}

const left = (world: World, tick: number) => Math.max(0, Math.ceil((tick - world.tick) / TICKS_PER_SECOND));

export function courtNote(world: World): CourtNote {
  const { court } = world;
  const { matter, duty, party } = court.state;
  const story = matter && EVENTS[matter.kind];
  return {
    matter: matter && story && {
      id: matter.id, title: story.title, text: story.text(matter.args), seconds: left(world, matter.until), later: !!story.later,
      choices: story.choices.map((c) => ({ text: c.text, hint: c.hint, cost: (typeof c.cost === 'function' ? c.cost(world, matter.args) : c.cost) ?? null, blocked: c.blocked?.(world, matter.args) ?? null })),
    },
    duty: duty && { id: duty.id, kind: duty.kind, text: duty.text, seconds: left(world, duty.heir ?? duty.until), sent: duty.heir !== undefined, heirMayGo: court.heirMayGo },
    feast: party && { kind: party.kind, begins: left(world, party.from), left: left(world, party.until) },
    fires: world.hazards.burning.length,
    palace: !!court.palace,
  };
}

export interface RoyalNote {
  id: number;
  name: string;
  title: string;
  age: number;
  woman: boolean;
  role: 'king' | 'queen' | 'child' | 'elder';
  heir: boolean;
  /** May be named heir. */
  mayFollow: boolean;
  learns: boolean;
  virtues: Record<Virtue, number>;
}
export interface OfficeNote {
  office: Office;
  closed: string | null;
  holder: { id: number; name: string } | null;
}
/** Everything on the page of the court. */
export interface CourtPage {
  dynasty: string;
  reigns: number;
  regent: string | null;
  lesson: Virtue;
  family: RoyalNote[];
  offices: OfficeNote[];
  /** Who could take the office that is being looked at, the best first. */
  candidates: { id: number; name: string; age: number; what: string }[];
  palace: number | null;
  rooms: Room[];
  works: { room: Room; progress: number } | null;
  chronicle: string[];
}

export function courtPage(world: World, office: Office | null): CourtPage {
  const { court } = world;
  const { state } = court;
  const name = (id: number | undefined) => (id === undefined ? undefined : world.getUnit(id)?.life?.name);
  return {
    dynasty: court.dynasty, reigns: state.reigns, regent: state.regent, lesson: state.lesson,
    family: state.royals.map((r) => {
      const age = court.years(r);
      return {
        id: r.id, name: r.name, title: court.titleOf(r), age, woman: r.woman, role: r.role, heir: r.id === state.heir, mayFollow: r.role === 'child' && r.id !== state.heir,
        learns: r.id === state.heir && age >= TUTOR.from, virtues: { ...r.virtues },
      };
    }).sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || b.age - a.age),
    offices: OFFICE_LIST.map((o) => {
      const id = state.offices[o];
      return { office: o, closed: court.closed(o), holder: name(id) ? { id: id!, name: name(id)! } : null };
    }),
    candidates: !office || court.closed(office) ? [] : world.units.filter((u) => court.suits(office, u)).sort((a, b) => court.fitness(office, b) - court.fitness(office, a)).slice(0, 5).map((u) => {
      const best = bestJob(u.life!);
      return { id: u.id, name: u.life!.name, age: ageOf(u.life!, world.tick), what: u.kind !== 'villager' ? RANKS[rankOf(u.drill)].name : best ? JOBS[best] : 'Villager' };
    }),
    palace: court.palace?.id ?? null, rooms: [...state.rooms], works: state.works && { ...state.works, progress: Math.round(state.works.progress * 50) / 50 },
    chronicle: state.chronicle.slice(-10).reverse().map((c) => c.text),
  };
}
const ORDER = ['king', 'queen', 'child', 'elder'];

/** Everything on the page of taxes, laws, feasts and quarters. */
export interface RulePage {
  tax: Tax;
  due: { gold: number; food: number; wages: number };
  next: number;
  unpaid: number;
  laws: Law[];
  lawRoom: number;
  /** Seconds until the council meets again, and out of how many. */
  rests: number;
  elders: string[];
  feasts: { kind: Feast; problem: string | null; cost: Cost }[];
  quarters: { id: number; kind: Quarter; x: number; z: number; count: number; works: boolean; spoiled: boolean }[];
  reasons: { text: string; by: number }[];
}

const tenth = (n: number) => Math.round(n * 10) / 10;
export function rulePage(world: World): RulePage {
  const { court } = world;
  const { state } = court;
  const { gold, food, wages } = court.due;
  return {
    tax: state.tax, due: { gold: tenth(gold), food: Math.floor(food), wages: tenth(wages) }, next: ((30 - (Math.floor(world.seconds) % TAX_EVERY) + TAX_EVERY) % TAX_EVERY) || TAX_EVERY, unpaid: state.unpaid,
    laws: [...state.laws], lawRoom: court.lawRoom, rests: Math.min(COUNCIL_REST, left(world, state.council)), elders: court.elders.map((u) => u.life!.name),
    feasts: FEAST_LIST.map((kind) => ({ kind, problem: court.notNow(kind), cost: court.price(FEASTS[kind].cost) })),
    quarters: state.quarters.map((q) => ({ id: q.id, kind: q.kind, x: q.x, z: q.z, count: court.counts(q).count, works: court.counts(q).works, spoiled: court.counts(q).spoiled })),
    reasons: court.reasons.sort((a, b) => Math.abs(b.by) - Math.abs(a.by)),
  };
}
