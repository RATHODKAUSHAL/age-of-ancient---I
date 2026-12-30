/** Everything the king can decide: offices, rooms of the palace, taxes, laws, feasts and quarters. Times are in seconds. */
import type { Age } from './ages';
import type { BuildingKind, Cost } from './defs';
import type { Job } from './people';

/**
 * The titles come from Sanskrit books written long after the Indus cities, such as the Arthashastra.
 * How those cities were really ruled, nobody knows. The game says so on the page of the court.
 */
export type Office = 'mantrin' | 'gramika' | 'purohita' | 'senapati' | 'samaharta' | 'sannidhata' | 'pradeshta' | 'duta' | 'gudhapurusha' | 'lipikara' | 'shilpin' | 'karmakara';
export type Room = 'treasury' | 'shrine' | 'lawCourt' | 'envoys' | 'scribes' | 'workshops' | 'chambers' | 'garden';

export const OFFICES: Record<Office, {
  title: string;
  name: string;
  does: string;
  /** 'main' may serve at the main building, 'palace' needs a palace, and the others a room of it. */
  needs: 'main' | 'palace' | Room;
  /** Where they go to look after things, when they are not with the king. */
  visits: BuildingKind[];
  /** What it helps to be good at. */
  good?: Job[];
  soldier?: true;
}> = {
  mantrin: { title: 'Mantrin', name: 'Chief counsellor', does: 'Everyone works 5% faster, and the council meets again sooner.', needs: 'main', visits: ['market', 'granary', 'storehouse'] },
  gramika: { title: 'Gramika', name: 'Village headman', does: 'Finds work for people who stand idle.', needs: 'main', visits: ['farm', 'well', 'house'], good: ['farm'] },
  purohita: { title: 'Purohita', name: 'High priest', does: 'People are happier and get over their grief twice as fast. Feasts cost a quarter less.', needs: 'palace', visits: ['temple', 'greatBath', 'burialGround'] },
  senapati: { title: 'Senapati', name: 'Commander of the army', does: 'Soldiers strike 10% harder and learn half as fast again. Must be a soldier, and goes on fighting.', needs: 'palace', visits: ['camp', 'drillYard', 'guardhouse'], soldier: true },
  samaharta: { title: 'Samaharta', name: 'Collector of taxes', does: 'Taxes bring in a third more.', needs: 'palace', visits: ['market', 'house', 'granary'], good: ['trade'] },
  sannidhata: { title: 'Sannidhata', name: 'Treasurer', does: 'Half as much food spoils, and raiders get away with half as much.', needs: 'treasury', visits: ['granary', 'storehouse'], good: ['trade'] },
  pradeshta: { title: 'Pradeshta', name: 'Chief judge', does: 'People mind taxes and hard laws only half as much.', needs: 'lawCourt', visits: ['market', 'gate'] },
  duta: { title: 'Duta', name: 'Envoy', does: 'Other cities think better of you, and requests pay a tenth more.', needs: 'envoys', visits: ['tradingYard', 'dock', 'market'], good: ['trade'] },
  gudhapurusha: { title: 'Gudhapurusha', name: 'Secret agent', does: 'Raiders are seen twice as early, and plots against the king come to light.', needs: 'scribes', visits: ['gate', 'market', 'tradingYard', 'well'] },
  lipikara: { title: 'Lipikara', name: 'Royal scribe', does: 'Discoveries take a quarter less time.', needs: 'scribes', visits: ['sealCutter', 'market', 'granary'], good: ['sealCutter'] },
  shilpin: { title: 'Shilpin', name: 'Master of crafts', does: 'All workshops are a tenth faster.', needs: 'workshops', visits: ['beadMaker', 'kiln', 'weaver', 'coppersmith', 'brickyard'], good: ['kiln', 'beadMaker', 'weaver', 'coppersmith', 'shellCutter'] },
  karmakara: { title: 'Karmakara', name: 'Master of the builders', does: 'Building and repairs go a quarter faster.', needs: 'workshops', visits: ['brickyard', 'storehouse'], good: ['build'] },
};
export const OFFICE_LIST = Object.keys(OFFICES) as Office[];
/** Gold for each of them, every time taxes are collected. */
export const SALARY = 0.5;

export const ROOMS: Record<Room, { name: string; about: string; cost: Cost; time: number }> = {
  treasury: { name: 'Treasury', about: 'Sealed jars and boxes. Room for a treasurer.', cost: { bricks: 40, pottery: 10 }, time: 20 },
  lawCourt: { name: 'Hall of justice', about: 'Quarrels are heard here. Room for a chief judge, and one more law.', cost: { bricks: 50, wood: 30 }, time: 22 },
  envoys: { name: 'Envoys\' hall', about: 'Guests from other cities stay here. Room for an envoy.', cost: { bricks: 40, cloth: 8 }, time: 20 },
  scribes: { name: 'Scribes\' room', about: 'Room for a scribe, and for somebody who hears everything.', cost: { bricks: 30, wood: 30 }, time: 18 },
  workshops: { name: 'Royal workshops', about: 'Room for a master of crafts and a master of the builders.', cost: { bricks: 40, copper: 15 }, time: 22 },
  shrine: { name: 'Shrine', about: 'A quiet room with a lamp that never goes out. Everybody is a little happier.', cost: { bricks: 30, stone: 30 }, time: 18 },
  chambers: { name: 'Royal chambers', about: 'Bath, beds and balconies. The heir learns half as fast again, and the king\'s wounds heal faster.', cost: { bricks: 50, cloth: 10 }, time: 22 },
  garden: { name: 'Palace garden', about: 'Trees, flowers and a pool, open to all on rest days. People are happier.', cost: { stone: 30, wood: 20 }, time: 15 },
};
export const ROOM_LIST = Object.keys(ROOMS) as Room[];

export type Tax = 'none' | 'light' | 'fair' | 'heavy';
/** Gold and grain from each person, every `TAX_EVERY` seconds, and what it does to the mood. */
export const TAXES: Record<Tax, { name: string; gold: number; food: number; mood: number }> = {
  none: { name: 'No tax', gold: 0, food: 0, mood: 0 },
  light: { name: 'Light', gold: 0.08, food: 0.2, mood: -2 },
  fair: { name: 'Fair', gold: 0.15, food: 0.4, mood: -6 },
  heavy: { name: 'Heavy', gold: 0.28, food: 0.7, mood: -15 },
};
export const TAX_LIST = Object.keys(TAXES) as Tax[];
export const TAX_EVERY = 60;

export type Law = 'smallShares' | 'fullBowls' | 'longDays' | 'restDays' | 'tolls' | 'cleanStreets' | 'fireWatch' | 'openGates' | 'levy';
/** Each law has a good and a bad side. */
export const LAWS: Record<Law, { name: string; good: string; bad: string; mood?: number; pace?: number; not?: Law }> = {
  smallShares: { name: 'Small shares', good: 'Meals use a fifth less food.', bad: 'People are less happy.', mood: -6, not: 'fullBowls' },
  fullBowls: { name: 'Full bowls', good: 'People are happier.', bad: 'Meals use a quarter more food.', mood: 6, not: 'smallShares' },
  longDays: { name: 'Long working days', good: 'Everyone works an eighth faster.', bad: 'People are tired and less happy.', mood: -9, pace: 1.125, not: 'restDays' },
  restDays: { name: 'Days of rest', good: 'People are happier.', bad: 'Work goes a twelfth slower.', mood: 7, pace: 0.92, not: 'longDays' },
  tolls: { name: 'Tolls for traders', good: 'Each caravan pays 4 gold.', bad: 'Caravans come less often.' },
  cleanStreets: { name: 'Clean streets', good: 'Half as many people fall ill.', bad: 'Sweeping takes time: work goes a little slower.', pace: 0.97 },
  fireWatch: { name: 'Fire watch', good: 'Only a quarter as many fires.', bad: 'Two people watch all night: work goes a little slower.', pace: 0.98 },
  openGates: { name: 'Open gates', good: 'Newcomers come sooner, and to a town that is not yet famous.', bad: 'Not everybody means well: thieves come more often.' },
  levy: { name: 'Everyone drills', good: 'Soldiers cost half, and learn a third faster.', bad: 'Families are less happy.', mood: -5 },
};
export const LAW_LIST = Object.keys(LAWS) as Law[];
/** Seconds until the council meets again after a decision. */
export const COUNCIL_REST = 60;

export type Feast = 'harvest' | 'lamps' | 'water';
export const FEASTS: Record<Feast, { name: string; about: string; age: Age; cost: Cost; needs?: BuildingKind; mood: number; lasts: number }> = {
  harvest: { name: 'Harvest feast', about: 'A great fire before the main building, drums, dancing and food for all.', age: 1, cost: { food: 50, wood: 15 }, mood: 8, lasts: 40 },
  lamps: { name: 'Night of lamps', about: 'Everyone carries a little clay lamp through the dark streets. Begins at nightfall.', age: 2, cost: { pottery: 10, ghee: 6 }, mood: 11, lasts: 40 },
  water: { name: 'Procession to the Great Bath', about: 'The whole city walks to the water with music and flowers.', age: 4, cost: { food: 80, cloth: 6 }, needs: 'greatBath', mood: 15, lasts: 55 },
};
export const FEAST_LIST = Object.keys(FEASTS) as Feast[];
/** Seconds to prepare a feast, for the joy to fade, and until people want the next one. */
export const FEASTING = { prepare: 25, joy: 200, rest: 260 };

export type Quarter = 'potters' | 'jewellers' | 'homes' | 'traders';
export const QUARTERS: Record<Quarter, { name: string; about: string; kinds: BuildingKind[] }> = {
  potters: { name: 'Potters\' quarter', about: 'Kilns, brickyards and weavers who help each other work a tenth faster.', kinds: ['kiln', 'brickyard', 'weaver'] },
  jewellers: { name: 'Jewellers\' quarter', about: 'Bead makers, shell cutters, coppersmiths and seal cutters work a tenth faster.', kinds: ['beadMaker', 'shellCutter', 'coppersmith', 'sealCutter'] },
  homes: { name: 'Quiet homes', about: 'Homes, gardens and wells without smoke: people are happier. Kilns, brickyards and coppersmiths spoil it.', kinds: ['house', 'garden', 'well', 'healer'] },
  traders: { name: 'Traders\' quarter', about: 'Market, trading yard, boat landing and storehouses side by side: the market pays 5% more.', kinds: ['market', 'tradingYard', 'dock', 'storehouse'] },
};
export const QUARTER_LIST = Object.keys(QUARTERS) as Quarter[];
/** A quarter counts from so many of its buildings on, within so many steps of its middle. */
export const QUARTER = { least: 3, reach: 9, most: 6, bonus: 1.1 };
export const SMOKY: BuildingKind[] = ['kiln', 'brickyard', 'coppersmith'];

export type Virtue = 'valour' | 'wealth' | 'justice';
export const VIRTUES: Record<Virtue, { name: string; does: string }> = {
  valour: { name: 'Courage', does: 'Soldiers strike 2% harder for each step.' },
  wealth: { name: 'Trade sense', does: 'Taxes and the market bring in 2% more for each step.' },
  justice: { name: 'Justice', does: 'People are happier with each step.' },
};
export const VIRTUE_LIST = Object.keys(VIRTUES) as Virtue[];
export const MOST_VIRTUE = 10;
/** A prince or princess learns from this age on, one step in so many seconds. */
export const TUTOR = { from: 6, step: 90 };
/** Kings are crowned from this age on. Before that the queen or the counsellor rules for them. */
export const CROWN_AGE = 14;
