import { type BuildingKind, type Cost, FOODS, MARKET, NEEDS, type NeedName, RECIPES, REQUESTERS, REQUESTS, RESOURCE_NAMES, type Resource, SEAL } from './defs';
import { createRng } from './rng';
import { type Building, TICKS_PER_SECOND, type World } from './world';

/** Someone far away asks for goods, and says what they give for them. */
export interface Request {
  id: number;
  /** Which of the REQUESTERS asks. */
  who: number;
  want: Resource;
  amount: number;
  reward: Cost;
  /** The tick when they stop waiting. */
  until: number;
}

/** What is stored with a village. */
export interface CityState {
  happiness: number;
  /** Whether there were pots and cloth for everyone last time. */
  pots: boolean;
  cloth: boolean;
  requests: Request[];
  nextRequest: number | null;
  /** Requests answered so far, in all and for each partner. */
  answered: number;
  friends: number[];
  asked: number;
}

export interface Need {
  name: NeedName;
  /** From 0 to 1. */
  met: number;
  weight: number;
}

export const newCity = (): CityState => ({ happiness: 60, pots: false, cloth: false, requests: [], nextRequest: null, answered: 0, friends: REQUESTERS.map(() => 0), asked: 0 });

/** What people need to be happy, and what faraway cities ask for. */
export class City {
  state = newCity();
  /** The last reckoning, for the page that explains it. */
  needs: Need[] = [];

  constructor(private world: World) {}

  /** Happy people work faster. Unhappy people slow down a little. */
  get pace(): number {
    const { happiness: h } = this.state;
    const { content, slowest, fastest } = NEEDS_PACE;
    return h < content ? slowest + ((1 - slowest) * h) / content : 1 + ((fastest - 1) * (h - content)) / (100 - content);
  }

  step(): void {
    const { world, state } = this;
    if (world.tick % (NEEDS.every * TICKS_PER_SECOND) === 0) this.handOut();
    if (world.tick % TICKS_PER_SECOND === 0) {
      this.needs = this.reckon();
      const all = this.needs.reduce((sum, n) => sum + n.weight, 0);
      const mood = (100 * this.needs.reduce((sum, n) => sum + n.weight * n.met, 0)) / all;
      // Nothing else matters to those who go hungry.
      const goal = Math.min(100, (world.hungry ? mood * 0.4 : mood) + (world.progress.knows('festivals') ? 10 : 0) + world.court.mood) - world.people.gloom;
      // Moods change slowly.
      const step = NEEDS.drift;
      state.happiness = Math.max(0, state.happiness + Math.max(-step, Math.min(step, goal - state.happiness)));
      this.runRequests();
    }
    if (world.tick % (NEEDS.newcomer * TICKS_PER_SECOND) === 0 || (world.court.law('openGates') && world.tick % (NEEDS.newcomer * TICKS_PER_SECOND) === 15 * TICKS_PER_SECOND)) this.welcome();
  }

  /** How many pots, and how many pieces of cloth, the village uses each time. */
  private get share(): number {
    return Math.ceil(this.world.units.length / NEEDS.people);
  }

  /** Everyone gets their share of pots and cloth. Small villages make their own. */
  private handOut(): void {
    const { stock, units } = this.world;
    for (const [need, resource] of [['pots', 'pottery'], ['cloth', 'cloth']] as const) {
      if (units.length < NEEDS.from[need]) {
        this.state[need] = false;
        continue;
      }
      const enough = stock[resource] >= this.share;
      if (enough) stock[resource] -= this.share;
      this.state[need] = enough;
    }
  }

  /** Whether a street, or one with a drain, runs past a home. */
  beside(b: Building, drained: boolean): boolean {
    for (let z = b.z - 2; z <= b.z + b.d + 1; z++) for (let x = b.x - 2; x <= b.x + b.w + 1; x++) if (this.world.streetAt(x, z) >= (drained ? 2 : 1)) return true;
    return false;
  }

  /** How content the people of one home are, from 0 to 1. */
  comfort(home: Building): number {
    const own: Partial<Record<NeedName, boolean>> = { water: this.world.hasWater(home), streets: this.beside(home, false), drains: this.beside(home, true) };
    let [sum, all] = [0, 0];
    for (const { name, met, weight } of this.needs) {
      sum += weight * (own[name] === undefined ? met : Number(own[name]));
      all += weight;
    }
    return all ? sum / all : 1;
  }

  private reckon(): Need[] {
    const { world, state } = this;
    const people = world.units.length;
    const all = [...world.buildings.values()].filter((b) => b.progress >= 1);
    const homes = all.filter((b) => b.kind === 'house');
    const share = (test: (b: Building) => boolean) => (homes.length ? homes.filter(test).length / homes.length : 1);
    const kinds = FOODS.filter((r) => world.stock[r] > 0).length;
    const met: Record<NeedName, () => number> = {
      water: () => share((b) => world.hasWater(b)),
      food: () => (world.hungry ? 0 : Math.min(1, kinds / 3)),
      // What lies ready for the next time counts too, so a full store helps at once.
      pots: () => (state.pots || world.stock.pottery >= this.share ? 1 : 0),
      cloth: () => (state.cloth || world.stock.cloth >= this.share ? 1 : 0),
      streets: () => share((b) => this.beside(b, false)),
      drains: () => share((b) => this.beside(b, true)),
      beauty: () => Math.min(1, (all.some((b) => b.kind === 'temple') ? 0.5 : 0) + (all.some((b) => b.kind === 'greatBath') ? 0.5 : 0) + all.filter((b) => b.kind === 'garden').length * 0.125),
    };
    return (Object.keys(NEEDS.from) as NeedName[]).filter((n) => people >= NEEDS.from[n]).map((name) => ({ name, met: met[name](), weight: NEEDS.weight[name] }));
  }

  /** Word of a happy town gets around. */
  private welcome(): void {
    const { world, state } = this;
    if (state.happiness < NEEDS.famous - (world.court.law('openGates') ? 12 : 0) || world.units.length < NEEDS.from.pots || world.units.length >= world.housing || world.hungry) return;
    const center = [...world.buildings.values()].find((b) => b.kind === 'center' && b.progress >= 1);
    if (!center) return;
    const spot = world.pickSpot({ x: center.x + center.w / 2, z: center.z + center.d }, center, false);
    if (spot < 0) return;
    const { x, z } = world.center(spot);
    world.addVillager(x, z);
    world.notify('Someone heard how good life is here, and has come to stay.', 'good');
  }

  // ---- Requests ------------------------------------------------------------

  private runRequests(): void {
    const { world, state } = this;
    const late = state.requests.filter((r) => world.tick >= r.until);
    for (const r of late) world.notify(`${REQUESTERS[r.who].name} could not wait any longer for ${RESOURCE_NAMES[r.want]}.`, 'info');
    if (late.length) state.requests = state.requests.filter((r) => world.tick < r.until);
    if (!world.has('market') && !world.has('tradingYard')) {
      state.nextRequest = null;
      return;
    }
    if (state.nextRequest === null) state.nextRequest = world.tick + REQUESTS.first * TICKS_PER_SECOND;
    if (world.tick < state.nextRequest || state.requests.length >= REQUESTS.most + (world.progress.knows('sails') ? 1 : 0)) return;
    state.nextRequest = world.tick + REQUESTS.between * (world.progress.knows('sails') ? 0.6 : 1) * TICKS_PER_SECOND;
    this.ask();
  }

  private ask(): void {
    const { world, state } = this;
    const n = state.asked++;
    const rng = createRng(world.seed * 53 + n * 7 + 11);
    const free = REQUESTERS.map((_, i) => i).filter((i) => !state.requests.some((r) => r.who === i));
    const who = free[Math.floor(rng() * free.length)];
    const { wants, gives } = REQUESTERS[who];
    // They ask for what this village can make, or else for simple things.
    const makers = (r: Resource) => (Object.keys(RECIPES) as BuildingKind[]).some((k) => RECIPES[k]!.makes[r] && world.has(k));
    const known = wants.filter((r) => makers(r) || world.stock[r] > 0);
    const want = known.length ? known[Math.floor(rng() * known.length)] : 'food';
    const value = (REQUESTS.value + world.units.length * REQUESTS.perPerson) * (0.8 + rng() * 0.5);
    const round = (v: number) => (v < 12 ? Math.max(2, Math.round(v)) : Math.round(v / 5) * 5);
    const amount = round(value / MARKET.worth[want]);
    const pays = gives[Math.floor(rng() * gives.length)];
    const worth = amount * MARKET.worth[want] * (REQUESTS.generous + Math.min(REQUESTS.friendMost, state.friends[who] * REQUESTS.friend)) * world.progress.rules.reward * (world.progress.knows('signs') ? 1.2 : 1) * (world.court.has('duta') ? 1.1 : 1);
    state.requests.push({ id: n + 1, who, want, amount, reward: { [pays]: Math.max(1, Math.round(worth / MARKET.worth[pays])) }, until: world.tick + REQUESTS.patience * TICKS_PER_SECOND });
  }

  answer(id: number): void {
    const { world, state } = this;
    const r = state.requests.find((q) => q.id === id);
    if (!r || !world.pay({ [r.want]: r.amount })) return;
    state.requests = state.requests.filter((q) => q !== r);
    state.answered++;
    state.friends[r.who]++;
    world.progress.barter({ [r.want]: r.amount });
    world.receive(this.sealed(r.reward));
    world.notify(`${REQUESTERS[r.who].name} thanks you.`, 'good');
  }

  /** A seal on the bundle shows that nobody has opened it, so the partner pays more. It is used up. */
  sealed(goods: Cost): Cost {
    const { stock } = this.world;
    if (stock.seals < 1) return goods;
    stock.seals--;
    return Object.fromEntries(Object.entries(goods).map(([r, n]) => [r, Math.round(n * SEAL.bonus)]));
  }
}

const NEEDS_PACE = { content: 40, slowest: 0.9, fastest: 1.2 };
