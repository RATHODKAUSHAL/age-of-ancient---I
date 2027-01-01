import { type Age, ageOf, AGES, type Difficulty, DIFFICULTIES, HOUSE_AGE, LAST_AGE, LEAVING, SKILL, SKILLED, type Step, type TechName, TECHS, VICTORY } from './ages';
import { type BuildingKind, type Cost, type HouseLevel, larder, MARKET, type Resource, VILLAGER } from './defs';
import { type Building, TICKS_PER_SECOND, type World } from './world';

/** What is stored with a village. */
export interface ProgressState {
  difficulty: Difficulty;
  age: Age;
  known: TechName[];
  study: { name: TechName; progress: number } | null;
  /** Goods given to others, in gold, apart from sales at the market. */
  bartered: number;
  /** Seconds of misery so far. */
  misery: number;
  /** Tick of the victory, and whether everyone is gone. */
  won: number | null;
  /** The most people who ever lived here. */
  most: number;
  lost: boolean;
}

export const newProgress = (difficulty: Difficulty = 'normal'): ProgressState => ({ difficulty, age: 1, known: [], study: null, bartered: 0, misery: 0, won: null, most: 0, lost: false });

const valueOf = (goods: Cost) => Object.entries(goods).reduce((sum, [r, n]) => sum + MARKET.worth[r as Resource] * n, 0);

/** Ages, discoveries, and how a village wins or is given up. */
export class Progress {
  state = newProgress();

  constructor(private world: World) {}

  /** A village from before there were ages belongs to the one its buildings come from. */
  static guess(buildings: Building[], trades: number): ProgressState {
    const age = Math.max(1, ...buildings.map((b) => Math.max(ageOf(b.kind), b.kind === 'house' ? HOUSE_AGE[b.level] : 1))) as Age;
    return { ...newProgress(), age, bartered: trades * 6 };
  }

  get rules() {
    return DIFFICULTIES[this.state.difficulty];
  }

  get traded(): number {
    return this.world.sold + this.state.bartered;
  }

  barter(goods: Cost): void {
    this.state.bartered += valueOf(goods);
  }

  knows(tech: TechName): boolean {
    return this.state.known.includes(tech);
  }

  /** How fast a workshop works thanks to what its people have learned. */
  skill(kind: BuildingKind): number {
    const tech = SKILLED[kind];
    return tech && this.knows(tech) ? SKILL : 1;
  }

  canBuild(kind: BuildingKind): boolean {
    return ageOf(kind) <= this.state.age;
  }

  canRaise(level: HouseLevel): boolean {
    return HOUSE_AGE[level] <= this.state.age;
  }

  /** What the next age asks for, or victory in the last one. */
  get goal(): Omit<Step, 'cost'> & { cost?: Cost } {
    const { age } = this.state;
    const needs = age < LAST_AGE ? AGES[(age + 1) as Age].needs! : VICTORY;
    return { ...needs, traded: Math.round((needs.traded * this.rules.trade) / 5) * 5 };
  }

  /** Whether the village has grown enough. The price is another matter. */
  get ripe(): boolean {
    const { people, happiness, traded } = this.goal;
    const { world } = this;
    return world.units.length >= people && Math.round(world.city.state.happiness) >= happiness && this.traded >= traded;
  }

  advance(): void {
    const { state, world } = this;
    const { cost } = this.goal;
    if (state.lost || !cost || !this.ripe || !world.pay(cost)) return;
    state.age = (state.age + 1) as Age;
    world.notify(`Your village is now a ${AGES[state.age].name.toLowerCase()}.`, 'good');
  }

  study(name: TechName): void {
    const { state, world } = this;
    const tech = Object.hasOwn(TECHS, name) ? TECHS[name] : undefined;
    if (!tech || state.study || this.knows(name) || tech.age > state.age || !world.pay(tech.cost)) return;
    state.study = { name, progress: 0 };
  }

  step(): void {
    const { state, world } = this;
    if (state.study) {
      const { name } = state.study;
      state.study.progress += ((world.court.has('lipikara') ? 1.33 : 1) * (world.has('pillaredHall') ? 1.5 : 1)) / (TECHS[name].time * TICKS_PER_SECOND);
      if (state.study.progress >= 1) {
        state.known.push(name);
        state.study = null;
        world.notify(`Learned: ${TECHS[name].name.toLowerCase()}.`, 'good');
      }
    }
    if (world.tick % TICKS_PER_SECOND) return;
    state.most = Math.max(state.most, world.units.length);
    if (state.won === null && state.age === LAST_AGE && this.ripe && world.has('greatBath')) {
      state.won = world.tick;
      world.notify('Your city is the pride of the river.', 'good');
    }
    this.lookForMisery();
  }

  /** People who have had enough go elsewhere, one after the other. */
  private lookForMisery(): void {
    const { state, world, rules } = this;
    if (state.lost) return;
    if (world.city.state.happiness >= rules.leaveBelow) state.misery = 0;
    else {
      state.misery++;
      if (state.misery === 1) world.notify('Your people are so unhappy that they may leave. Click the face to see what they want.', 'bad');
      const over = state.misery - LEAVING.patience;
      const next = over >= 0 && over % LEAVING.every === 0 && world.units.filter((u) => u.kind === 'villager').at(-1);
      if (next) {
        world.removeUnit(next);
        world.notify('Someone has left the village for a better life.', 'bad');
      }
    }
    const alive = world.units.some((u) => u.kind === 'villager') || larder(world.stock) >= VILLAGER.cost.food! || [...world.buildings.values()].some((b) => b.kind === 'center' && b.queue);
    if (!alive) state.lost = true;
  }
}
