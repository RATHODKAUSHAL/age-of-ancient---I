import { type BuildingKind, type Cost, type HouseLevel } from './defs';

export type Age = 1 | 2 | 3 | 4;
export const LAST_AGE = 4;

export interface Step {
  people: number;
  happiness: number;
  /** Goods given in trade so far, in gold. */
  traded: number;
  cost: Cost;
}
/** What a village must have reached before it can enter an age. War plays no part in it. */
export const AGES: Record<Age, { name: string; needs: Step | null }> = {
  1: { name: 'Village', needs: null },
  2: { name: 'Town', needs: { people: 12, happiness: 55, traded: 30, cost: { food: 60, wood: 60 } } },
  3: { name: 'City', needs: { people: 22, happiness: 65, traded: 150, cost: { bricks: 80, pottery: 20 } } },
  4: { name: 'Great City', needs: { people: 32, happiness: 75, traded: 400, cost: { cloth: 20, gold: 40 } } },
};
/** The game is won with the Great Bath and all of this. */
export const VICTORY: Omit<Step, 'cost'> = { people: 60, happiness: 80, traded: 1000 };

/** The age a building belongs to. All others can be built from the start. */
export const FROM_AGE: Partial<Record<BuildingKind, Age>> = {
  cottonField: 2, weaver: 2, shellCutter: 2, granary: 2, reservoir: 2, drain: 2, wall: 2, tower: 2, palace: 2, armoury: 2, dairy: 2,
  beadMaker: 3, coppersmith: 3, sealCutter: 3, temple: 3, windmill: 3, greatGranary: 3, pillaredHall: 3, greatDock: 3,
  greatBath: 4,
};
export const ageOf = (kind: BuildingKind): Age => FROM_AGE[kind] ?? 1;
export const HOUSE_AGE: Record<HouseLevel, Age> = { 1: 1, 2: 1, 3: 2, 4: 3 };

interface TechDef {
  name: string;
  age: Age;
  cost: Cost;
  /** Seconds. One thing is learned at a time. */
  time: number;
  about: string;
}
export const TECHS = {
  furrows: { name: 'Crossed furrows', age: 1, cost: { food: 30, wood: 30 }, time: 25, about: 'Plough both ways, as in the old field at Kalibangan. Fields grow a fifth faster.' },
  baskets: { name: 'Bigger baskets', age: 1, cost: { wood: 50, food: 20 }, time: 25, about: 'Everyone carries 15 instead of 10.' },
  moulds: { name: 'Brick moulds', age: 1, cost: { wood: 40, clay: 30 }, time: 25, about: 'Every brick is 1 by 2 by 4. Brickyards work a third faster.' },
  wheel: { name: 'Fast wheel', age: 2, cost: { wood: 60, stone: 30 }, time: 30, about: 'Potters work a third faster.' },
  weights: { name: 'Stone weights', age: 2, cost: { stone: 60, pottery: 8 }, time: 30, about: 'Exact cubes that everyone trusts. The market keeps 5% instead of 15%.' },
  carts: { name: 'Better ox carts', age: 2, cost: { wood: 100, meat: 20 }, time: 35, about: 'Caravans come sooner and make each swap 5 times, not 3. Your own cart holds half as much again.' },
  wells: { name: 'Brick-lined wells', age: 2, cost: { bricks: 60 }, time: 30, about: 'Wedge-shaped bricks hold a deep shaft. A well serves homes 15 steps away, not 10.' },
  banks: { name: 'Flood banks', age: 2, cost: { clay: 60, bricks: 50 }, time: 35, about: 'The flood does only half the damage.' },
  drill: { name: 'Bow drill', age: 3, cost: { wood: 60, copper: 20, cloth: 5 }, time: 40, about: 'Beads, bangles and seals are made a third faster.' },
  furnace: { name: 'Hotter furnaces', age: 3, cost: { bricks: 80, clay: 40 }, time: 40, about: 'Coppersmiths work a third faster.' },
  signs: { name: 'Signs on seals', age: 3, cost: { seals: 4, gold: 10 }, time: 45, about: 'Bundles can be told apart. Requests pay a fifth more.' },
  sails: { name: 'Ships with the monsoon', age: 3, cost: { wood: 150, cloth: 20 }, time: 45, about: 'Your ships return a quarter sooner. Three requests can wait at a time, and new ones come sooner.' },
  festivals: { name: 'Festivals', age: 4, cost: { food: 150, cloth: 10, gold: 15 }, time: 40, about: 'Music, dice and food for all. Everyone is 10% happier.' },
} satisfies Record<string, TechDef>;
export type TechName = keyof typeof TECHS;
export const TECH_LIST = Object.entries(TECHS) as [TechName, TechDef][];
/** What a craft gains from its discovery. */
export const SKILL = 1.33;
export const SKILLED: Partial<Record<BuildingKind, TechName>> = {
  brickyard: 'moulds', kiln: 'wheel', beadMaker: 'drill', shellCutter: 'drill', sealCutter: 'drill', coppersmith: 'furnace',
};

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Record<Difficulty, {
  name: string;
  about: string;
  /** Raiders: how many, and how much time between raids, compared to normal. */
  raiders: number;
  peace: number;
  /** Below this happiness people pack up and go. 0 means never. */
  leaveBelow: number;
  /** How easily people fall ill and die of it. */
  sickness: number;
  /** Trade needed for an age, compared to normal, and what requests pay. */
  trade: number;
  reward: number;
  extra: Cost;
}> = {
  easy: { name: 'Easy', about: 'Fewer raiders, more to begin with, and nobody ever leaves. You cannot lose.', raiders: 0.6, peace: 1.4, leaveBelow: 0, sickness: 0.5, trade: 0.7, reward: 1.15, extra: { food: 100, wood: 80, stone: 30 } },
  normal: { name: 'Normal', about: 'Unhappy or hungry people pack up and go.', raiders: 1, peace: 1, leaveBelow: 20, sickness: 1, trade: 1, reward: 1, extra: {} },
  hard: { name: 'Hard', about: 'More raiders, poorer trade, and people who soon lose patience.', raiders: 1.4, peace: 0.8, leaveBelow: 35, sickness: 1.4, trade: 1.4, reward: 0.85, extra: {} },
};
/** People put up with a bad time for `patience` seconds. Then one goes every `every` seconds. */
export const LEAVING = { patience: 45, every: 20 };
