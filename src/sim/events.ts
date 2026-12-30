import type { Cost, Resource } from './defs';
import { RESOURCE_NAMES } from './defs';
import { ageOf, type Job, JOBS, LIFE, MEN, WOMEN } from './people';
import type { Unit, World } from './world';

/** Names, numbers and words that fill in a story. They are saved with the matter, so it reads the same after loading. */
export type AskArgs = Record<string, string | number>;
export type EventKind = 'craftsman' | 'quarrel' | 'envoy' | 'demand' | 'thief' | 'offering' | 'marriage' | 'reward' | 'petition' | 'plot' | 'merchant' | 'refugees' | 'singers' | 'elephant';

interface Choice {
  text: string;
  /** What the player can expect. */
  hint: string;
  cost?: Cost | ((world: World, a: AskArgs) => Cost);
  /** Why it cannot be chosen, if so. */
  blocked?: (world: World, a: AskArgs) => string | null;
  /** Does it, and says what came of it. */
  does: (world: World, a: AskArgs) => string;
}
interface Story {
  title: string;
  text: (a: AskArgs) => string;
  when?: (world: World) => boolean;
  /** Compared to others. */
  often?: (world: World) => number;
  args?: (world: World, luck: () => number) => AskArgs;
  choices: Choice[];
  /** What happens when nobody answers. It costs nothing. */
  mild: number;
}

const pick = <T,>(list: readonly T[], luck: () => number) => list[Math.floor(luck() * list.length)];
const grown = (w: World) => w.units.filter((u) => u.kind === 'villager' && u.life && !u.life.ill);
const met = (w: World) => w.rivals.cities.filter((c) => c.met);
const city = (w: World, a: AskArgs) => w.rivals.cities.find((c) => c.id === a.city);
const like = (w: World, a: AskArgs, by: number) => {
  const c = city(w, a);
  if (c) c.feel[0] = Math.max(-100, Math.min(100, c.feel[0] + by));
};
const soldiers = (w: World) => w.units.filter((u) => u.kind !== 'villager');
/** Somebody comes to live here, if there is a door to come from. */
function join(w: World, change?: (u: Unit) => void): Unit | null {
  const seat = [...w.buildings.values()].find((b) => b.kind === 'center' && b.progress >= 1);
  const spot = seat ? w.pickSpot({ x: seat.x + seat.w / 2, z: seat.z + seat.d }, seat, false) : -1;
  if (spot < 0) return null;
  const { x, z } = w.center(spot);
  const u = w.addVillager(x, z);
  change?.(u);
  return u;
}
const room = (n: number) => (w: World) => (w.units.length + n <= w.housing ? null : 'No free home');
const CRAFTS: Job[] = ['kiln', 'beadMaker', 'weaver', 'coppersmith', 'farm', 'build', 'heal', 'sealCutter'];

export const EVENTS: Record<EventKind, Story> = {
  craftsman: {
    title: 'A stranger at the gate',
    text: (a) => `A master from ${a.from} has heard of your village and wants to stay. Work: ${String(a.what).toLowerCase()}.`,
    args: (_, luck) => {
      const job = pick(CRAFTS, luck);
      return { job, what: JOBS[job], from: pick(['Dholavira', 'Harappa', 'Lothal', 'Chanhu-daro', 'Kalibangan', 'Banawali'], luck) };
    },
    choices: [
      { text: 'Give a home', hint: 'One more villager, already a master', cost: { food: 15 }, blocked: room(1), does: (w, a) => {
        const u = join(w, (n) => (n.life!.skills[a.job as Job] = 1000));
        return u ? `${u.life!.name}, a master from ${a.from}, now lives here.` : 'The stranger could not find a way in.';
      } },
      { text: 'Buy the tools', hint: '6 copper for 20 grain', cost: { food: 20 }, does: (w) => {
        w.stock.copper += 6;
        return 'The stranger sold you good tools and went on.';
      } },
      { text: 'Send away', hint: 'Nothing changes', does: () => 'The stranger went on to the next town.' },
    ],
    mild: 2,
  },
  quarrel: {
    title: 'A quarrel over a field',
    text: (a) => `${a.one} ploughed over the boundary stone, says ${a.two}. Both want the strip of land beside the river.`,
    when: (w) => grown(w).length > 3,
    args: (w, luck) => {
      const all = grown(w);
      const one = Math.floor(luck() * all.length);
      return { one: all[one].life!.name, two: all[(one + 1 + Math.floor(luck() * (all.length - 1))) % all.length].life!.name };
    },
    choices: [
      { text: 'Share it', hint: 'People like a fair judge', does: (w, a) => {
        w.court.cheer('A fair judgement', 4, 120);
        w.court.grow('justice', 0.5);
        return `${a.one} and ${a.two} share the strip, and the stone stands in the middle.`;
      } },
      { text: 'Take it for the crown', hint: '35 grain, but people grumble', does: (w) => {
        w.stock.food += 35;
        w.court.cheer('The king took a field', -5, 150);
        return 'The strip now belongs to the king, and nobody dares to complain aloud.';
      } },
      { text: 'Let them wrestle', hint: 'A good laugh, but no justice', does: (w, a) => {
        w.court.cheer('A wrestling match', 2, 60);
        w.court.grow('valour', 0.3);
        return `${a.two} threw ${a.one} into the mud. The whole village watched.`;
      } },
    ],
    mild: 0,
  },
  envoy: {
    title: 'An envoy with a gift',
    text: (a) => `An envoy from ${a.name} brings ${a.amount} ${RESOURCE_NAMES[a.gift as Resource]} and kind words, and looks around with interest.`,
    when: (w) => met(w).some((c) => c.feel[0] > -10),
    args: (w, luck) => {
      const c = pick(met(w).filter((o) => o.feel[0] > -10), luck);
      const [gift, amount] = pick([['copper', 12], ['cloth', 5], ['beads', 3], ['pottery', 8]] as const, luck);
      return { city: c.id, name: c.name, gift, amount };
    },
    choices: [
      { text: 'Send a richer gift back', hint: 'They will remember it for long', cost: { pottery: 10 }, does: (w, a) => {
        w.stock[a.gift as Resource] += a.amount as number;
        like(w, a, 25);
        return `${a.name} speaks well of you everywhere.`;
      } },
      { text: 'Accept with thanks', hint: 'You keep the gift', does: (w, a) => {
        w.stock[a.gift as Resource] += a.amount as number;
        like(w, a, 6);
        return `The envoy of ${a.name} went home content.`;
      } },
    ],
    mild: 1,
  },
  demand: {
    title: 'A demand for tribute',
    text: (a) => `The chief of ${a.name} wants ${a.amount} grain, or else warriors will come to take it.`,
    when: (w) => w.raidsOn && w.units.length > 15 && met(w).some((c) => c.feel[0] < 5),
    args: (w, luck) => {
      const c = pick(met(w).filter((o) => o.feel[0] < 5), luck);
      return { city: c.id, name: c.name, amount: 30 + w.units.length };
    },
    choices: [
      { text: 'Pay', hint: 'They are satisfied for a while', cost: (_, a) => ({ food: a.amount as number }), does: (w, a) => {
        like(w, a, 18);
        w.court.cheer('Tribute was paid', -3, 120);
        return `${a.name} got its grain, and peace holds.`;
      } },
      { text: 'Show them the army', hint: 'Works if you have 8 soldiers', does: (w, a) => {
        if (soldiers(w).length < 8) {
          like(w, a, -20);
          return `The envoy of ${a.name} counted your soldiers and laughed.`;
        }
        like(w, a, 8);
        w.court.grow('valour', 0.5);
        return `The envoy of ${a.name} saw your soldiers and spoke no more of tribute.`;
      } },
      { text: 'Refuse', hint: 'They will be angry', does: (w, a) => {
        like(w, a, -15);
        return `${a.name} is angry about your answer.`;
      } },
    ],
    mild: 2,
  },
  thief: {
    title: 'A thief in the store',
    text: (a) => `${a.who} was caught at night with a sack of grain, for a hungry family, as they say.`,
    when: (w) => grown(w).length > 4,
    often: (w) => (w.court.law('openGates') ? 2.5 : w.city.state.happiness < 50 ? 1.6 : 0.7),
    args: (w, luck) => ({ who: pick(grown(w), luck).life!.name }),
    choices: [
      { text: 'Pay back double', hint: '20 grain. It is the custom', does: (w, a) => {
        w.stock.food += 20;
        w.court.cheer('A strict judgement', -1, 90);
        return `${a.who} gave back twice as much as was taken.`;
      } },
      { text: 'Work it off', hint: '25 stone for the city', does: (w, a) => {
        w.stock.stone += 25;
        return `${a.who} broke stones for the city, and the debt is paid.`;
      } },
      { text: 'Forgive, and give food', hint: 'People see a kind king', cost: { food: 15 }, does: (w, a) => {
        w.court.cheer('A kind king', 5, 150);
        w.court.grow('justice', 0.5);
        return `${a.who} will not forget this day.`;
      } },
    ],
    mild: 1,
  },
  offering: {
    title: 'The priest asks',
    text: () => 'The omens for the harvest are uncertain. The priest asks for milk and grain to pour out over the first furrow.',
    when: (w) => [...w.buildings.values()].some((b) => b.crop),
    choices: [
      { text: 'Give the offering', hint: 'Farmers take heart: fields grow a fifth faster for a while', cost: { food: 25 }, does: (w) => {
        w.court.boon('crops', 150);
        w.court.cheer('An offering for the fields', 2, 120);
        return 'The first furrow was blessed, and the farmers sing as they work.';
      } },
      { text: 'The grain is for eating', hint: 'Some will worry', does: (w) => {
        w.court.cheer('No offering was made', -3, 100);
        return 'There was no offering this time. The priest shook his head.';
      } },
    ],
    mild: 1,
  },
  marriage: {
    title: 'A royal marriage',
    text: (a) => `${a.name} offers the hand of ${a.bride} for ${a.title} ${a.child}. Two cities would become one family.`,
    when: (w) => met(w).length > 0 && single(w).length > 0,
    often: () => 2,
    args: (w, luck) => {
      const c = pick(met(w), luck);
      const r = single(w)[0];
      return { city: c.id, name: c.name, child: r.name, id: r.id, title: w.court.titleOf(r), bride: pick(r.woman ? MEN : WOMEN, luck) };
    },
    choices: [
      { text: 'Hold the wedding', hint: 'Friendship with the other city, and joy at home', cost: { cloth: 8, food: 40 }, does: (w, a) => {
        const r = w.court.state.royals.find((o) => o.id === a.id);
        like(w, a, 45);
        if (r) w.court.wed(r, a.bride as string);
        return `${a.child} and ${a.bride} are married. ${a.name} is now a friend.`;
      } },
      { text: 'Not now', hint: 'They are a little hurt', does: (w, a) => {
        like(w, a, -5);
        return `The envoys of ${a.name} went home without a wedding.`;
      } },
    ],
    mild: 1,
  },
  reward: {
    title: 'The soldiers speak up',
    text: () => 'The soldiers have stood watch day and night. They ask for a share of the feast food and a copper ring for the best.',
    when: (w) => soldiers(w).length >= 4,
    choices: [
      { text: 'Reward them', hint: 'All soldiers train with new zeal', cost: (w) => ({ food: 5 * soldiers(w).length, copper: 5 }), does: (w) => {
        for (const u of soldiers(w)) u.drill = (u.drill ?? 0) + 25;
        return 'The soldiers cheered, and drill harder than before.';
      } },
      { text: 'Duty is its own reward', hint: 'They obey, but are not happy', does: (w) => {
        w.court.cheer('Unhappy soldiers', -3, 120);
        return 'The soldiers went back to their posts in silence.';
      } },
    ],
    mild: 1,
  },
  petition: {
    title: 'The people ask for relief',
    text: () => 'Farmers and potters stand before the door together. The taxes are too high, they say, and their children eat too little.',
    when: (w) => w.court.state.tax === 'heavy' || (w.court.state.tax === 'fair' && w.city.state.happiness < 60),
    often: () => 3,
    choices: [
      { text: 'Lower the tax', hint: 'Taxes become light, and people are grateful', does: (w) => {
        w.court.state.tax = 'light';
        w.court.cheer('The king listened', 8, 150);
        w.court.grow('justice', 0.5);
        return 'Taxes are light again. They carried the king on their shoulders.';
      } },
      { text: 'Open the store for a day', hint: 'Food for all, and the tax stays', cost: { food: 60 }, does: (w) => {
        w.court.cheer('Food from the king', 5, 120);
        return 'Everyone went home with a full basket.';
      } },
      { text: 'Send them home', hint: 'They will not forget it', does: (w) => {
        w.court.cheer('The king did not listen', -7, 150);
        return 'They went home, and spoke badly of the king on the way.';
      } },
    ],
    mild: 2,
  },
  plot: {
    title: 'Whispers in the dark',
    text: (a) => (a.known ? `Your agent has heard it all: ${a.who} and some friends plan to empty the treasury tonight.` : 'Somebody has bribed the watch at the treasury. Nobody knows who.'),
    when: (w) => w.stock.gold > 15 && (w.city.state.happiness < 55 || w.court.law('openGates')) && grown(w).length > 6,
    args: (w, luck) => ({ who: pick(grown(w), luck).life!.name, known: w.court.has('gudhapurusha') ? 1 : 0, gold: Math.min(20, Math.ceil(w.stock.gold / 4)) }),
    choices: [
      { text: 'Double the watch', hint: 'With an agent nothing is lost, without one half of it', cost: { food: 15 }, does: (w, a) => {
        const lost = a.known ? 0 : Math.floor((a.gold as number) / 2);
        w.stock.gold = Math.max(0, w.stock.gold - lost);
        return lost ? `The thieves got away with ${lost} gold.` : `${a.who} was caught at the door, and the gold is safe.`;
      } },
      { text: 'Speak to the people', hint: 'Costs gold, but calms them', cost: (_, a) => ({ gold: Math.ceil((a.gold as number) / 2) }), does: (w) => {
        w.court.cheer('The king spoke openly', 7, 180);
        return 'The king shared some of the gold and listened. The whispers have stopped.';
      } },
      { text: 'Do nothing', hint: 'The gold is in danger', does: (w, a) => {
        const lost = Math.min(w.stock.gold, a.gold as number);
        w.stock.gold -= lost;
        return `In the morning ${lost} gold was gone.`;
      } },
    ],
    mild: 2,
  },
  merchant: {
    title: 'A merchant from the sea',
    text: (a) => `A captain has pearls, shells and stories, and too many ${RESOURCE_NAMES[a.what as Resource]}. The price is good today.`,
    args: (_, luck) => {
      const [what, amount, price] = pick([['bangles', 8, 60], ['copper', 25, 70], ['cotton', 40, 40], ['seals', 4, 60]] as const, luck);
      return { what, amount, price };
    },
    choices: [
      { text: 'Buy all of it', hint: 'Paid in food', cost: (_, a) => ({ food: a.price as number }), does: (w, a) => {
        w.stock[a.what as Resource] += a.amount as number;
        w.court.grow('wealth', 0.5);
        return `${a.amount} ${RESOURCE_NAMES[a.what as Resource]} for ${a.price} food. A good day's trade.`;
      } },
      { text: 'Ask about the sea', hint: 'The heir listens with big eyes', does: (w) => {
        const { heir } = w.court;
        if (heir) heir.virtues.wealth = Math.min(10, heir.virtues.wealth + 0.5);
        return 'The captain told of Dilmun and Magan until the fire had burned down.';
      } },
    ],
    mild: 1,
  },
  refugees: {
    title: 'People without a home',
    text: () => 'The river has changed its course, and a village upstream is gone. Three people with bundles on their heads ask for shelter.',
    choices: [
      { text: 'Take them in', hint: 'Three more villagers', cost: { food: 30 }, blocked: room(3), does: (w) => {
        let n = 0;
        for (let i = 0; i < 3; i++) if (join(w)) n++;
        w.court.cheer('The city took in people in need', 3, 120);
        return `${n} people have found a new home here.`;
      } },
      { text: 'Give food for the way', hint: 'A kind word costs little', cost: { food: 15 }, does: (w) => {
        w.court.cheer('Help for people in need', 2, 90);
        return 'They thanked you and walked on along the river.';
      } },
      { text: 'Send them on', hint: 'People will talk', does: (w) => {
        w.court.cheer('People in need were sent away', -4, 120);
        return 'They walked on along the river without a word.';
      } },
    ],
    mild: 2,
  },
  singers: {
    title: 'Singers and jugglers',
    text: () => 'Travellers with drums, a flute and a dancing monkey ask whether they may play before the main building.',
    choices: [
      { text: 'Let them play, and feed them', hint: 'A happy evening for everyone', cost: { food: 20 }, does: (w) => {
        w.court.cheer('Singers in the town', 6, 150);
        return 'The drums could be heard on the other side of the river.';
      } },
      { text: 'There is work to do', hint: 'Nothing changes', does: () => 'The singers went on to the next village.' },
    ],
    mild: 1,
  },
  elephant: {
    title: 'An elephant in the fields',
    text: () => 'A young elephant has lost its herd and stands in the grain. The farmers are afraid, and the children are delighted.',
    when: (w) => [...w.buildings.values()].some((b) => b.kind === 'farm' && b.progress >= 1),
    choices: [
      { text: 'Lead it back to its herd', hint: 'Takes courage and some fruit', cost: { food: 20 }, does: (w) => {
        w.court.grow('valour', 0.5);
        w.court.cheer('The elephant went home', 4, 120);
        return 'The king walked before the elephant with a basket of fruit, all the way to the forest.';
      } },
      { text: 'Let it carry logs', hint: '40 wood', does: (w) => {
        w.stock.wood += 40;
        return 'The elephant carried logs all day, and left in the evening.';
      } },
      { text: 'Chase it away', hint: 'It tramples a part of the harvest', does: (w) => {
        w.stock.food -= Math.min(20, w.stock.food);
        return 'With fire and noise they drove it off, straight through the grain.';
      } },
    ],
    mild: 1,
  },
};
export const EVENT_LIST = Object.keys(EVENTS) as EventKind[];

function single(w: World) {
  return w.court.state.royals.filter((r) => r.role === 'child' && r.mate === null && ageOf(r, w.tick) >= LIFE.marry - 1);
}
