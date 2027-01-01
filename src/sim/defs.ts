/** All balance numbers live here. Times are in seconds, rates in units per second. */
export const RESOURCES = ['food', 'fish', 'meat', 'milk', 'dried', 'ghee', 'wood', 'stone', 'clay', 'bricks', 'pottery', 'copper', 'gold', 'cotton', 'cloth', 'beads', 'bangles', 'vessels', 'seals'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Stock = Record<Resource, number>;
export type Cost = Partial<Stock>;
/** What people eat. A price in food can be paid with any of these. What keeps longest comes first, so meals start with the last. */
export const FOODS = ['food', 'dried', 'ghee', 'fish', 'meat', 'milk'] as const satisfies readonly Resource[];
export const isFood = (r: Resource) => (FOODS as readonly Resource[]).includes(r);
export const RESOURCE_NAMES: Record<Resource, string> = {
  food: 'grain and fruit', fish: 'fish', meat: 'meat', milk: 'milk', dried: 'dried fish and meat', ghee: 'ghee', wood: 'wood', stone: 'stone', clay: 'clay', bricks: 'bricks', pottery: 'pottery', copper: 'copper', gold: 'gold',
  cotton: 'cotton', cloth: 'cloth', beads: 'beads', bangles: 'shell bangles', vessels: 'copper pots', seals: 'seals',
};
/** Made by craftsmen. The list of goods shows them once there are some. */
export const FINE_GOODS = ['cotton', 'cloth', 'beads', 'bangles', 'vessels', 'seals'] as const satisfies readonly Resource[];
export const larder = (stock: Stock) => FOODS.reduce((sum, r) => sum + stock[r], 0);
/** The parts of a price that cannot be paid. */
export function shortOf(stock: Stock, cost: Cost): Resource[] {
  const others = FOODS.reduce((sum, r) => sum + (r === 'food' ? 0 : cost[r] ?? 0), 0);
  return RESOURCES.filter((r) => (r === 'food' ? !!cost.food && larder(stock) - others < cost.food : stock[r] < (cost[r] ?? 0)));
}

/** Everything in nature comes in three sizes, and the size decides how much it holds. */
export type Size = 0 | 1 | 2;
export type NodeKind = 'tree' | 'bush' | 'stone' | 'clay' | 'copper' | 'gold';
export const NODES: Record<NodeKind, {
  name: string;
  resource: Resource;
  amounts: readonly [number, number, number];
  rate: number;
  /** Trees must be cut down first: seconds of chopping for one villager. */
  fell?: readonly [number, number, number];
}> = {
  tree: { name: 'tree', resource: 'wood', amounts: [30, 60, 100], rate: 0.65, fell: [4, 7, 11] },
  bush: { name: 'jujube bush', resource: 'food', amounts: [20, 40, 60], rate: 0.7 },
  stone: { name: 'rock', resource: 'stone', amounts: [30, 60, 100], rate: 0.55 },
  clay: { name: 'clay bank', resource: 'clay', amounts: [100, 160, 240], rate: 0.7 },
  copper: { name: 'copper rock', resource: 'copper', amounts: [30, 60, 100], rate: 0.5 },
  gold: { name: 'gold rock', resource: 'gold', amounts: [15, 30, 50], rate: 0.3 },
};

export type AnimalKind = 'goat' | 'pig' | 'tiger' | 'lion' | 'elephant' | 'crocodile' | 'fish' | 'bigFish';
export const ANIMALS: Record<AnimalKind, {
  name: string;
  size: Size;
  food: number;
  hp: number;
  /** Animals with a bite fight back when hunted. */
  damage: number;
  every: number;
  pace: number;
  /** Lives in the river. Villagers hunt it from the bank. */
  swims?: true;
  /** Chases goats and pigs. */
  hunts?: true;
}> = {
  goat: { name: 'Wild goat', size: 0, food: 20, hp: 9, damage: 0, every: 1, pace: 0.45 },
  pig: { name: 'Wild pig', size: 0, food: 20, hp: 9, damage: 0, every: 1, pace: 0.4 },
  tiger: { name: 'Tiger', size: 1, food: 50, hp: 36, damage: 4, every: 1.6, pace: 0.6, hunts: true },
  lion: { name: 'Lion', size: 1, food: 50, hp: 36, damage: 4, every: 1.6, pace: 0.55, hunts: true },
  elephant: { name: 'Elephant', size: 2, food: 85, hp: 80, damage: 6, every: 2.2, pace: 0.35 },
  crocodile: { name: 'Crocodile', size: 1, food: 30, hp: 40, damage: 5, every: 1.8, pace: 0.4, swims: true },
  fish: { name: 'Small fish', size: 0, food: 10, hp: 3, damage: 0, every: 1, pace: 0.45, swims: true },
  bigFish: { name: 'Big fish', size: 1, food: 20, hp: 6, damage: 0, every: 1, pace: 0.35, swims: true },
};
/** How tigers and lions hunt, in tiles and seconds. `chase` and `flee` are speeds compared to a walking villager. */
export const PREDATORS = { sight: 11, chase: 1.9, flee: 1.1, startle: 4, eats: 1, rest: 150 };
export const HUNT_RATE = 1;
export const NEW_ANIMAL_EVERY = 75;
export const NEW_FISH_EVERY = 20;

export type BuildingKind = 'center' | 'bridge' | 'woodWall' | 'woodTower' | 'storehouse' | 'house' | 'farm' | 'garden' | 'brickyard' | 'kiln' | 'tradingYard' | 'well' | 'granary' | 'greatBath'
  | 'guardhouse' | 'tower' | 'wall' | 'gate' | 'market' | 'cattleShed' | 'temple' | 'windmill'
  | 'cottonField' | 'weaver' | 'beadMaker' | 'shellCutter' | 'coppersmith' | 'sealCutter' | 'road' | 'drain' | 'canal' | 'dock' | 'reservoir' | 'healer' | 'burialGround'
  | 'dryingYard' | 'dairy' | 'palace' | 'camp' | 'drillYard' | 'armoury' | 'greatGranary' | 'pillaredHall' | 'greatDock';
/** Great works, which are built in stages. */
export type GreatKind = 'greatGranary' | 'pillaredHall' | 'greatDock';
export interface BuildingDef {
  name: string;
  w: number;
  d: number;
  cost: Cost;
  /** Seconds of work for one villager. */
  work: number;
  stores?: readonly Resource[];
  /** Baked brick stands up to the flood; mud and reed do not. */
  floodproof?: boolean;
  /** Damage it takes before it falls to raiders. */
  strength?: number;
  about: string;
}
/** Each stage is paid for when it begins. */
export const GREAT: Record<GreatKind, { stages: { name: string; cost: Cost }[]; power: string }> = {
  greatGranary: { power: 'Meals take 15% less food, and nothing in store ever spoils.', stages: [
    { name: 'The platform', cost: { bricks: 90, stone: 30 } }, { name: 'Walls and air shafts', cost: { bricks: 80, wood: 80 } }, { name: 'The roof and the loading bays', cost: { wood: 90, copper: 15, gold: 10 } },
  ] },
  pillaredHall: { power: 'People learn half as fast again, and one more law can hold.', stages: [
    { name: 'The platform', cost: { bricks: 80, stone: 40 } }, { name: 'Twenty pillars', cost: { wood: 120, bricks: 60 } }, { name: 'The roof and the colours', cost: { wood: 60, cloth: 12, gold: 15 } },
  ] },
  greatDock: { power: 'Ships come home a quarter sooner, and partners across the water pay a quarter more.', stages: [
    { name: 'The basin', cost: { wood: 60, stone: 50 } }, { name: 'Walls of baked brick', cost: { bricks: 160, clay: 40 } }, { name: 'The wharf and the warehouse', cost: { wood: 90, copper: 15, gold: 15 } },
  ] },
};
export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  center: { name: 'Main building', w: 5, d: 4, cost: { wood: 120, stone: 60 }, work: 70, strength: 900, stores: RESOURCES, floodproof: true, about: 'The heart of the village. New villagers come from here, and goods are stored here.' },
  bridge: { name: 'Bridge', w: 8, d: 2, cost: { wood: 40 }, work: 24, floodproof: true, about: 'Crosses the river, so everyone can reach the other side.' },
  house: { name: 'Small house', w: 3, d: 2, cost: { wood: 30, stone: 10 }, work: 12, about: 'Homes for 3. Can be rebuilt in mud brick, then as a courtyard house.' },
  farm: { name: 'Farm', w: 4, d: 4, cost: { wood: 20 }, work: 12, about: 'Gives 50 grain. One farmer ploughs with oxen, two sow. Needs moist ground: near the river or a canal. Flood soil makes it grow faster.' },
  canal: { name: 'Canal', w: 1, d: 1, cost: { wood: 1 }, work: 3, floodproof: true, about: 'Brings river water anywhere. Drag from the river to dry land: fields and homes within 4 steps get water. People can step across.' },
  reservoir: { name: 'Reservoir', w: 6, d: 5, cost: { stone: 70, clay: 20 }, work: 55, strength: 500, floodproof: true, about: 'A stone-lined tank, as in Dholavira. It keeps rain and river water for the dry months: homes within 12 steps and fields within 6 have enough.' },
  garden: { name: 'Garden', w: 2, d: 2, cost: { wood: 10 }, work: 7, about: 'Flowers and fruit: 30 food, then it is planted again. Grows anywhere.' },
  cottonField: { name: 'Cotton field', w: 3, d: 3, cost: { wood: 15 }, work: 9, about: 'Gives 30 cotton for the weaver, then it is sown again. Needs moist ground: near the river or a canal.' },
  weaver: { name: 'Weaver', w: 3, d: 2, cost: { bricks: 15, wood: 30 }, work: 20, about: 'Up to 4 weavers turn 2 cotton into 1 cloth. Towns of 25 people and more want cloth.' },
  beadMaker: { name: 'Bead maker', w: 3, d: 2, cost: { bricks: 20, wood: 25 }, work: 20, about: 'Heats, chips and drills stone into beads, the most wanted goods of all.' },
  shellCutter: { name: 'Shell cutter', w: 3, d: 2, cost: { wood: 30, stone: 15 }, work: 18, about: 'Saws sea shells into bangles. Only close to the water, where the shells are.' },
  coppersmith: { name: 'Coppersmith', w: 3, d: 2, cost: { bricks: 25, wood: 20 }, work: 22, about: 'Beats 3 copper into 1 pot worth twice as much.' },
  sealCutter: { name: 'Seal cutter', w: 2, d: 2, cost: { bricks: 20, wood: 15, copper: 5 }, work: 20, about: 'Carves seals. Each one makes a trade or a request pay a quarter more.' },
  road: { name: 'Street', w: 1, d: 1, cost: { bricks: 1 }, work: 1.5, floodproof: true, about: 'Everyone walks a third faster here. Drag to draw a line. Houses like to stand beside it.' },
  drain: { name: 'Street with drain', w: 1, d: 1, cost: { bricks: 2 }, work: 2.5, floodproof: true, about: 'A street with a covered drain, as in Mohenjo-daro. Keeps the town clean. Can replace a street.' },
  dryingYard: { name: 'Drying yard', w: 3, d: 3, cost: { wood: 30 }, work: 14, about: 'Racks in the sun and salt from the river. Up to 3 people dry fish or meat, which then never spoils.' },
  dairy: { name: 'Dairy', w: 3, d: 2, cost: { wood: 25, stone: 10 }, work: 16, about: 'Up to 2 people churn milk into butter and boil it down to ghee. It never spoils, and lamps burn it.' },
  storehouse: { name: 'Storehouse', w: 3, d: 3, cost: { wood: 60, stone: 10 }, work: 25, strength: 260, stores: RESOURCES, about: 'A second place to drop goods. Put it close to trees or rocks.' },
  brickyard: { name: 'Brickyard', w: 3, d: 3, cost: { wood: 40 }, work: 18, about: 'Up to 4 workers turn clay into bricks.' },
  kiln: { name: 'Potter\'s kiln', w: 3, d: 3, cost: { bricks: 20, wood: 30 }, work: 22, about: 'Up to 4 potters turn clay and firewood into pottery.' },
  tradingYard: { name: 'Trading yard', w: 4, d: 3, cost: { bricks: 25, wood: 50 }, work: 30, about: 'Caravans from distant lands come here to barter.' },
  dock: { name: 'Boat landing', w: 5, d: 3, cost: { wood: 70 }, work: 32, floodproof: true, about: 'Stands half in the water. Build fishing boats and trade ships here. Each worker sends out one fishing boat.' },
  well: { name: 'Well', w: 1, d: 1, cost: { stone: 15 }, work: 10, floodproof: true, about: 'Gives water to homes that are far from the river.' },
  healer: { name: 'Healer\'s house', w: 3, d: 2, cost: { wood: 35, stone: 10 }, work: 18, about: 'Up to 2 healers go to whoever is ill and cure them with herbs. Clean water and drains keep people healthy in the first place.' },
  burialGround: { name: 'Burial ground', w: 5, d: 4, cost: { wood: 10, stone: 15 }, work: 16, floodproof: true, about: 'The dead rest here with their pots, as at Harappa. With a place to say farewell, people grieve much less.' },
  granary: { name: 'Granary', w: 6, d: 5, cost: { bricks: 50, wood: 40 }, work: 50, stores: ['food'], floodproof: true, about: 'Baked brick, safe from floods. Takes in food. Your people eat a quarter less.' },
  greatBath: { name: 'Great Bath', w: 7, d: 6, cost: { bricks: 150, wood: 80, stone: 40, copper: 60 }, work: 150, floodproof: true, strength: 700, about: 'The pride of the city. Clean water for all: people fall ill half as often. Needed to win.' },
  greatGranary: { name: 'Great Granary', w: 8, d: 6, cost: GREAT.greatGranary.stages[0].cost, work: 170, stores: ['food'], floodproof: true, strength: 800, about: `A great work in 3 stages, like the vast hall beside the Great Bath of Mohenjo-daro. ${GREAT.greatGranary.power}` },
  pillaredHall: { name: 'Pillared Hall', w: 8, d: 6, cost: GREAT.pillaredHall.stages[0].cost, work: 170, floodproof: true, strength: 800, about: `A great work in 3 stages, after the hall with twenty pillars in Mohenjo-daro. ${GREAT.pillaredHall.power}` },
  greatDock: { name: 'Great Dock', w: 10, d: 6, cost: GREAT.greatDock.stages[0].cost, work: 180, floodproof: true, strength: 800, about: `A great work in 3 stages, like the basin of Lothal. Must lie close to the river. ${GREAT.greatDock.power}` },
  palace: { name: 'Palace', w: 9, d: 7, cost: { bricks: 90, wood: 80, stone: 40 }, work: 110, floodproof: true, strength: 1000, about: 'The house of the king and his family, on a high platform. Officers serve here. It grows room by room.' },
  market: { name: 'Market house', w: 4, d: 3, cost: { bricks: 20, wood: 40 }, work: 26, about: 'Sell your goods for gold, food or anything else, at any time. Villagers sent here keep selling for you.' },
  cattleShed: { name: 'Cattle shed', w: 4, d: 4, cost: { wood: 45, stone: 10 }, work: 22, about: 'Humped cattle live here. Up to 4 herders milk them, and the herd grows. One animal can be taken for meat.' },
  temple: { name: 'Temple', w: 5, d: 5, cost: { bricks: 80, wood: 60, gold: 20 }, work: 80, floodproof: true, strength: 500, about: 'A place to gather and give thanks. It lifts every heart: all villagers work a tenth faster.' },
  windmill: { name: 'Windmill', w: 2, d: 2, cost: { wood: 60, stone: 40, gold: 8 }, work: 35, floodproof: true, about: 'The wind lifts water. Fields within 12 steps grow a third faster.' },
  guardhouse: { name: 'Army house', w: 4, d: 3, cost: { food: 20, wood: 10 }, work: 20, floodproof: true, strength: 400, about: 'Trains soldiers, and is home to 10 of them.' },
  camp: { name: 'Army camp', w: 10, d: 7, cost: { wood: 80, food: 30 }, work: 36, floodproof: true, strength: 400, about: 'Tents for 24 soldiers around an open ground. They live and train here, and march out by themselves when raiders come. New soldiers can be trained here too.' },
  drillYard: { name: 'Training ground', w: 8, d: 6, cost: { wood: 40, stone: 10 }, work: 22, floodproof: true, strength: 200, about: 'Straw men, targets and room to fight in pairs. Soldiers from the camp learn more than twice as fast here.' },
  armoury: { name: 'Armoury', w: 4, d: 3, cost: { bricks: 40, wood: 30, copper: 10 }, work: 30, floodproof: true, strength: 400, about: 'Better blades, shields and bows for the whole army are made here.' },
  tower: { name: 'Stone tower', w: 1, d: 1, cost: { stone: 25, wood: 10 }, work: 18, floodproof: true, strength: 320, about: 'Shoots arrows at raiders. Can replace a piece of wall.' },
  woodTower: { name: 'Wooden tower', w: 1, d: 1, cost: { wood: 30 }, work: 12, floodproof: true, strength: 160, about: 'Shoots arrows at raiders. Can replace a piece of wall.' },
  wall: { name: 'Stone wall', w: 1, d: 1, cost: { stone: 5 }, work: 4, floodproof: true, strength: 260, about: 'One block of wall. Click to add blocks one by one, or drag to draw a row.' },
  woodWall: { name: 'Wooden wall', w: 1, d: 1, cost: { wood: 5 }, work: 3, floodproof: true, strength: 120, about: 'One block of palisade. Weaker than stone. Click, or drag to draw a row.' },
  gate: { name: 'Gate', w: 1, d: 1, cost: { wood: 15 }, work: 8, floodproof: true, strength: 200, about: 'Your people and traders walk through. Raiders cannot.' },
};
export const BUILD_MENUS = {
  homes: ['house', 'well', 'healer', 'burialGround', 'center'],
  food: ['farm', 'garden', 'cattleShed', 'granary', 'dryingYard', 'dairy', 'windmill', 'cottonField'],
  crafts: ['brickyard', 'kiln', 'storehouse', 'weaver', 'beadMaker', 'shellCutter', 'coppersmith', 'sealCutter'],
  trade: ['market', 'tradingYard', 'dock'],
  ways: ['road', 'drain', 'canal', 'reservoir', 'bridge'],
  defence: ['guardhouse', 'camp', 'drillYard', 'armoury', 'woodWall', 'wall', 'woodTower', 'tower', 'gate'],
  city: ['palace', 'temple', 'greatGranary', 'pillaredHall', 'greatDock', 'greatBath'],
} satisfies Record<string, BuildingKind[]>;
export type BuildMenuName = keyof typeof BUILD_MENUS;

export const MENU_NAMES: Record<BuildMenuName, string> = { homes: 'Homes', food: 'Farming', crafts: 'Crafts', trade: 'Trade', ways: 'Roads and water', defence: 'Defence', city: 'Culture' };

export type HouseLevel = 1 | 2 | 3 | 4;
/** What it takes to reach each house level, and how many people live there. */
export const HOUSES: Record<HouseLevel, { name: string; homes: number; cost: Cost; time: number }> = {
  1: { name: 'Small house', homes: 3, cost: {}, time: 0 },
  2: { name: 'Mud-brick house', homes: 6, cost: { bricks: 30 }, time: 10 },
  3: { name: 'Courtyard house', homes: 9, cost: { bricks: 40, pottery: 12 }, time: 15 },
  4: { name: 'Great house', homes: 14, cost: { bricks: 60, gold: 12 }, time: 20 },
};
export const COPPER_TOOLS = { cost: { copper: 40, wood: 40 } as Cost, bonus: 1.3 };
export const VILLAGER = { cost: { food: 10 } as Cost, time: 0.8, queue: 20 };
export const START: Stock = { food: 120, wood: 120, stone: 30, clay: 0, bricks: 0, pottery: 0, copper: 0, gold: 0, fish: 0, meat: 0, milk: 0, dried: 0, ghee: 0, cotton: 0, cloth: 0, beads: 0, bangles: 0, vessels: 0, seals: 0 };

/** People who can live in buildings other than houses. */
export const HOMES: Partial<Record<BuildingKind, number>> = { center: 8, guardhouse: 10, camp: 24 };
export const isWall = (kind: BuildingKind) => kind === 'wall' || kind === 'woodWall';
export const isStreet = (kind: BuildingKind) => kind === 'road' || kind === 'drain';
/** Open ground that people walk across, though it is a building. */
export const isYard = (kind: BuildingKind) => kind === 'drillYard';
/** Part of the ground: nobody has to walk around it, and raiders leave it alone. */
export const isLow = (kind: BuildingKind) => isStreet(kind) || kind === 'canal';
/** Drawn as a line, one tile after the other. */
export const isLine = (kind: BuildingKind) => isWall(kind) || isLow(kind);
/** Walking on a street, compared to open ground. */
export const STREET_PACE = 1.35;
export const CARRY = 10;
/** Fields are sown, grow by themselves, are harvested, and must then be sown again. */
export const CROPS: Partial<Record<BuildingKind, { food: number; gives?: Resource; slots: number; sow: number; grow: number }>> = {
  farm: { food: 50, slots: 3, sow: 18, grow: 12 },
  garden: { food: 30, slots: 1, sow: 4, grow: 24 },
  cottonField: { food: 30, gives: 'cotton', slots: 2, sow: 10, grow: 20 },
};
export const HARVEST_RATE = 1;
export const FERTILE_BONUS = 1.6;
export const WORKPLACE_SLOTS = 4;
/** What workshops make. Time is for one worker and one batch. */
export const RECIPES: Partial<Record<BuildingKind, { uses: Cost; makes: Cost; time: number; doing: string;
  /** What else will do in place of the usual goods. */
  or?: Cost;
  slots?: number }>> = {
  brickyard: { uses: { clay: 2 }, makes: { bricks: 2 }, time: 3, doing: 'Making bricks' },
  kiln: { uses: { clay: 2, wood: 1 }, makes: { pottery: 1 }, time: 4, doing: 'Making pottery' },
  weaver: { uses: { cotton: 2 }, makes: { cloth: 1 }, time: 4, doing: 'Weaving cloth' },
  beadMaker: { uses: { stone: 2, wood: 1 }, makes: { beads: 1 }, time: 7, doing: 'Making beads' },
  shellCutter: { uses: { stone: 1 }, makes: { bangles: 1 }, time: 6, doing: 'Cutting bangles' },
  coppersmith: { uses: { copper: 3, wood: 1 }, makes: { vessels: 1 }, time: 6, doing: 'Beating copper' },
  sealCutter: { uses: { stone: 1 }, makes: { seals: 1 }, time: 10, doing: 'Carving seals' },
  dryingYard: { uses: { fish: 3 }, or: { meat: 3 }, makes: { dried: 3 }, time: 4, doing: 'Drying fish and meat', slots: 3 },
  dairy: { uses: { milk: 4 }, makes: { ghee: 3 }, time: 5, doing: 'Making ghee', slots: 2 },
  // The time is for a herd of HERD.usual animals.
  cattleShed: { uses: {}, makes: { milk: 2 }, time: 5, doing: 'Milking' },
};
/** Cattle in a shed. They have calves while someone looks after them. */
export const HERD = { first: 2, usual: 4, most: 6, calf: 40, meat: 30 };
export const MARKET = {
  /** What one of each is worth in gold. */
  worth: { food: 0.1, fish: 0.15, meat: 0.2, milk: 0.15, dried: 0.2, ghee: 0.45, wood: 0.1, stone: 0.12, clay: 0.06, bricks: 0.2, pottery: 1, copper: 0.5, gold: 1, cotton: 0.15, cloth: 1.2, beads: 2, bangles: 1.5, vessels: 3, seals: 2.2 } as Stock,
  /** The buyers keep this share. */
  fee: 0.15,
  /** Selling goods worth this much gold at once brings the price down by a tenth. It recovers with time. */
  depth: 12,
  lowest: 0.5,
  recovers: 0.1 / 25,
  /** One seller sells this many, this often. */
  batch: 5,
  every: 4,
};
export const TEMPLE_BONUS = 1.1;
export const WINDMILL = { reach: 12, bonus: 1.33 };
/** Oxen are strong, not fast. */
export const PLOUGH_PACE = 0.4;

export interface Offer {
  give: Cost;
  get: Cost;
  /** How many more times the traders will make this swap. */
  left: number;
}
export const TRADE = { firstVisit: 15, between: 80, stay: 75, deals: 3 };
/** Each partner is short of some things and rich in others. */
export const TRADERS: { name: string; offers: { give: Cost; get: Cost }[] }[] = [
  { name: 'Miners from the Aravalli hills', offers: [
    { give: { pottery: 6 }, get: { copper: 30 } },
    { give: { food: 50 }, get: { copper: 20 } },
    { give: { bricks: 25 }, get: { copper: 15 } },
  ] },
  { name: 'Herders from the hills of Baluchistan', offers: [
    { give: { pottery: 5 }, get: { food: 70 } },
    { give: { copper: 10 }, get: { food: 60 } },
    { give: { bricks: 20 }, get: { wood: 35 } },
  ] },
  { name: 'Timber cutters from the Himalayan foothills', offers: [
    { give: { pottery: 6 }, get: { wood: 80 } },
    { give: { food: 40 }, get: { wood: 50 } },
    { give: { copper: 12 }, get: { wood: 65 } },
  ] },
  { name: 'Coast people from Makran', offers: [
    { give: { pottery: 7 }, get: { bricks: 45 } },
    { give: { wood: 45 }, get: { food: 50 } },
    { give: { copper: 15 }, get: { bricks: 40 } },
  ] },
  { name: 'Captains from Magan', offers: [
    { give: { cloth: 6 }, get: { copper: 28 } },
    { give: { beads: 4 }, get: { copper: 32 } },
    { give: { food: 50 }, get: { copper: 20 } },
  ] },
  { name: 'Merchants from Dilmun', offers: [
    { give: { beads: 6 }, get: { gold: 17 } },
    { give: { vessels: 4 }, get: { gold: 17 } },
    { give: { pottery: 10 }, get: { gold: 14 } },
  ] },
];

/** Fields and homes this close to a canal with water in it have enough of it. */
export const CANAL_REACH = 4;

/** Reservoirs. `reach` is for homes and `fields` for fields, in tiles; the rest is what fills or empties a tank in a second. */
export const RESERVOIR = { reach: 12, fields: 6, bank: 12, rain: 0.02, stream: 0.006, flood: 0.03, sun: 0.0007, user: 0.0004 };

export type BoatKind = 'fishing' | 'ship';
/** `most` is for one landing. */
export const BOATS: Record<BoatKind, { name: string; cost: Cost; time: number; pace: number; most: number }> = {
  fishing: { name: 'Fishing boat', cost: { wood: 45 }, time: 12, pace: 1, most: 3 },
  ship: { name: 'Trade ship', cost: { wood: 110 }, time: 24, pace: 1.5, most: 2 },
};
/** `fish` for one trip of a fishing boat, which casts its net for `cast` seconds. A ship and a cart hold goods worth so much gold. */
export const VOYAGE = { fish: 18, cast: 14, ship: 30, cart: 15, trust: 0.05, trustMost: 0.5, bold: 1.4, hurry: 0.75 };

export type PartnerName = 'river' | 'khetri' | 'timber' | 'coast' | 'magan' | 'dilmun' | 'gulf';
/** Places the village can send its own goods to. The names are those of ROUTES in story/sites.ts, `asks` is the same place in REQUESTERS. */
export const PARTNERS: Record<PartnerName, {
  name: string;
  bySea: boolean;
  age: 1 | 2 | 3;
  /** Seconds beyond the map. */
  time: number;
  /** Compared to what things are worth. */
  pays: number;
  wants: Resource[];
  gives: Resource[];
  asks?: number;
}> = {
  river: { name: 'the towns along the Indus', bySea: true, age: 1, time: 35, pays: 1.25, wants: ['bricks', 'fish', 'pottery', 'wood', 'bangles', 'vessels'], gives: ['food', 'cotton', 'clay', 'gold'], asks: 6 },
  khetri: { name: 'the Aravalli hills', bySea: false, age: 1, time: 40, pays: 1.35, wants: ['food', 'pottery', 'cloth', 'bangles'], gives: ['copper', 'stone'], asks: 3 },
  timber: { name: 'the Himalayan foothills', bySea: false, age: 2, time: 50, pays: 1.45, wants: ['food', 'fish', 'pottery', 'cloth', 'bangles'], gives: ['wood', 'gold'], asks: 4 },
  coast: { name: 'the Makran coast', bySea: true, age: 2, time: 45, pays: 1.35, wants: ['food', 'pottery', 'cloth', 'copper'], gives: ['bangles', 'fish'] },
  magan: { name: 'Magan', bySea: true, age: 2, time: 60, pays: 1.5, wants: ['cloth', 'beads', 'pottery', 'food', 'bangles'], gives: ['copper'], asks: 1 },
  dilmun: { name: 'Dilmun', bySea: true, age: 2, time: 75, pays: 1.6, wants: ['pottery', 'cloth', 'beads', 'vessels'], gives: ['gold'], asks: 0 },
  gulf: { name: 'Ur', bySea: true, age: 3, time: 110, pays: 2, wants: ['beads', 'cloth', 'wood', 'vessels'], gives: ['gold'], asks: 2 },
};

/** What people want, from the day the village has so many of them. `weight` is how much each counts. */
export const NEEDS = {
  from: { water: 0, food: 0, pots: 15, cloth: 25, streets: 20, drains: 35, beauty: 30 },
  weight: { water: 20, food: 20, pots: 15, cloth: 15, streets: 10, drains: 10, beauty: 10 },
  /** Pots and cloth are handed out this often, in seconds: one of each for so many people. */
  every: 60,
  people: 12,
  /** The most the mood changes in a second. */
  drift: 0.5,
  /** At this happiness, someone new comes to live here every `newcomer` seconds. */
  famous: 80,
  newcomer: 45,
};
export type NeedName = keyof typeof NEEDS.from;
export const SEAL = { bonus: 1.25 };
/** `value` is what a request is worth in gold, and `generous` how much better than the market it pays. */
export const REQUESTS = { first: 40, between: 100, patience: 240, most: 2, value: 7, perPerson: 0.35, generous: 1.5, friend: 0.1, friendMost: 0.5 };
/** Places that ask for goods. See ROUTES in story/sites.ts. */
export const REQUESTERS: { name: string; wants: Resource[]; gives: Resource[] }[] = [
  { name: 'Dilmun', wants: ['pottery', 'cloth', 'beads', 'vessels'], gives: ['gold'] },
  { name: 'Magan', wants: ['cloth', 'beads', 'pottery', 'food', 'bangles'], gives: ['copper'] },
  { name: 'Ur in Mesopotamia', wants: ['beads', 'cloth', 'wood', 'vessels'], gives: ['gold'] },
  { name: 'The Aravalli miners', wants: ['food', 'pottery', 'cloth', 'bangles'], gives: ['copper'] },
  { name: 'The foothill people', wants: ['food', 'fish', 'cloth', 'bangles', 'pottery'], gives: ['wood', 'gold'] },
  { name: 'The hill herders', wants: ['food', 'pottery', 'cloth', 'copper'], gives: ['meat', 'milk', 'stone'] },
  { name: 'A town up the river', wants: ['bricks', 'fish', 'pottery', 'bangles', 'vessels'], gives: ['food', 'gold', 'cotton'] },
];
export const REPAIR_TIME = 15;
export const MEAL_EVERY = 20;
export const HUNGRY_PACE = 0.5;
export const WATER_REACH = 10;

export type GuardKind = 'swordsman' | 'spearman' | 'horseman' | 'archer' | 'slinger';
export type RaiderKind = 'bandit' | 'bowman' | 'brute';
export type FighterKind = 'villager' | 'king' | GuardKind | RaiderKind;
export interface FighterDef {
  article: 'A' | 'An' | 'The';
  name: string;
  plural: string;
  hp: number;
  damage: number;
  range: number;
  /** Seconds between blows. */
  every: number;
  /** Deals BONUS times the damage to this kind. */
  strong?: FighterKind;
  pace: number;
  /** Raiders: how close a defender must be before they turn on it. */
  sight: number;
  /** Raiders: damage multiplier against buildings. */
  siege: number;
  cost?: Cost;
  /** Seconds of training. */
  time?: number;
}
export const BONUS = 2;
export const FIGHTERS: Record<FighterKind, FighterDef> = {
  villager: { article: 'A', name: 'Villager', plural: 'villagers', hp: 30, damage: 3, range: 1.2, every: 1.2, pace: 1, sight: 0, siege: 0 },
  king: { article: 'The', name: 'King', plural: 'kings', hp: 220, damage: 16, range: 1.9, every: 0.5, pace: 1.15, sight: 0, siege: 0 },
  swordsman: { article: 'A', name: 'Swordsman', plural: 'swordsmen', hp: 60, damage: 8, range: 1.3, every: 1.1, strong: 'bandit', pace: 1.1, sight: 0, siege: 0, cost: { food: 10, wood: 10 }, time: 5 },
  horseman: { article: 'A', name: 'Horseman', plural: 'horsemen', hp: 95, damage: 10, range: 1.6, every: 1.2, strong: 'bowman', pace: 1.8, sight: 0, siege: 0, cost: { food: 20, wood: 20 }, time: 10 },
  spearman: { article: 'A', name: 'Spearman', plural: 'spearmen', hp: 70, damage: 8, range: 1.5, every: 1.2, strong: 'brute', pace: 1.05, sight: 0, siege: 0, cost: { food: 10, wood: 15 }, time: 6 },
  archer: { article: 'An', name: 'Archer', plural: 'archers', hp: 40, damage: 6, range: 6.5, every: 1.5, strong: 'bandit', pace: 1.05, sight: 0, siege: 0, cost: { food: 15, wood: 20 }, time: 7 },
  slinger: { article: 'A', name: 'Slinger', plural: 'slingers', hp: 45, damage: 5, range: 6, every: 1.3, strong: 'bowman', pace: 1.1, sight: 0, siege: 0, cost: { food: 10, clay: 10 }, time: 5 },
  bandit: { article: 'A', name: 'Bandit', plural: 'bandits', hp: 45, damage: 6, range: 1.2, every: 1.1, strong: 'slinger', pace: 1.12, sight: 3, siege: 0.15 },
  bowman: { article: 'A', name: 'Raider bowman', plural: 'raider bowmen', hp: 35, damage: 6, range: 6, every: 1.6, strong: 'spearman', pace: 1, sight: 8, siege: 0.4 },
  brute: { article: 'A', name: 'Brute', plural: 'brutes', hp: 110, damage: 10, range: 1.3, every: 1.5, strong: 'archer', pace: 0.8, sight: 3.5, siege: 2.5 },
};
export type KingWeapon = 'sword' | 'spear' | 'bow' | 'mace';
/** What the king can fight with. `arc` is how far to each side a blow reaches, as an angle. */
export const KING_WEAPONS: Record<KingWeapon, { name: string; about: string; damage: number; range: number; every: number; arc: number; sweeps?: boolean; shoots?: boolean }> = {
  sword: { name: 'Sword', about: 'Quick, and strikes everyone in front', damage: 16, range: 1.9, every: 0.5, arc: 1.15, sweeps: true },
  spear: { name: 'Spear', about: 'Long reach, good from the saddle', damage: 22, range: 2.9, every: 0.7, arc: 0.6 },
  bow: { name: 'Bow', about: 'Strikes from far away', damage: 20, range: 17, every: 0.9, arc: 0.2, shoots: true },
  mace: { name: 'Mace', about: 'Slow and very heavy', damage: 38, range: 1.8, every: 1, arc: 0.8 },
};
export const GUARD_KINDS: GuardKind[] = ['swordsman', 'spearman', 'horseman', 'archer', 'slinger'];
export const GUARDS = { queue: 20 };
export const TOWERS: Partial<Record<BuildingKind, { range: number; damage: number; every: number }>> = {
  tower: { range: 9, damage: 9, every: 1.2 },
  woodTower: { range: 8, damage: 6, every: 1.2 },
};
export const RAIDS = { first: 380, between: 190, warning: 30, stay: 125, loot: 25, lootTime: 4 };

/** The simulation goes on in steps of this length. */
export const TICKS_PER_SECOND = 20;
/** One year, with the flood near its end. */
export const YEAR = 240;
export const FLOOD = { warning: 170, rise: 195, peak: 205, fall: 218, end: 230, damage: 50 };

export function floodLevel(seconds: number): number {
  const t = seconds % YEAR;
  if (t < FLOOD.rise || t >= FLOOD.end) return 0;
  if (t < FLOOD.peak) return (t - FLOOD.rise) / (FLOOD.peak - FLOOD.rise);
  if (t < FLOOD.fall) return 1;
  return (FLOOD.end - t) / (FLOOD.end - FLOOD.fall);
}
