import type { Voyage } from './fleet';
import { createRng } from './rng';
import type { AskArgs, Story } from './storykit';
import type { World } from './world';

/** What can happen to a ship or a cart that takes the short and dangerous way. */
export type SeaKind = 'seaStorm' | 'seaPirates' | 'seaShore';
export const SEA_LIST: readonly SeaKind[] = ['seaStorm', 'seaPirates', 'seaShore'];

const luck = (w: World) => createRng(w.seed * 53 + w.tick)();
const voyage = (w: World, a: AskArgs): Voyage | undefined => w.fleet.state.voyages.find((v) => v.id === a.voyage);
/** Changes what it brings home. */
const load = (w: World, a: AskArgs, by: number) => {
  const v = voyage(w, a);
  if (v) for (const r of Object.keys(v.get) as (keyof typeof v.get)[]) v.get[r] = Math.max(1, Math.round(v.get[r]! * by));
};
const hold = (w: World, a: AskArgs, seconds: number) => {
  const v = voyage(w, a);
  if (v) v.until += seconds * 20;
};
const gone = (w: World, a: AskArgs) => {
  const v = voyage(w, a);
  if (v) w.fleet.lose(v);
};

export const SEA: Record<SeaKind, Story> = {
  seaStorm: {
    title: 'Black clouds ahead', later: true, mild: 1,
    text: (a) => `A runner from the last village on the way to ${a.to} says: your people see black clouds, and ask what to do.`,
    choices: [
      { text: 'Go on, straight through', hint: 'Half as much again, or everything lost', does: (w, a) => {
        if (luck(w) < 0.68) {
          load(w, a, 1.5);
          w.court.grow('valour', 0.5);
          return 'They came through, wet and laughing, and were the first at the market that day.';
        }
        gone(w, a);
        return 'The storm took everything but the people. They will come home on foot.';
      } },
      { text: 'Wait until it is over', hint: 'Safe, but a while longer', does: (w, a) => {
        hold(w, a, 25);
        return 'They waited under the cover of the bank, and told each other stories.';
      } },
      { text: 'Throw a part of the load away', hint: 'In time, with three quarters of the goods', does: (w, a) => {
        load(w, a, 0.75);
        return 'With less to carry they were faster than the clouds.';
      } },
    ],
  },
  seaPirates: {
    title: 'Robbers on the way', later: true, mild: 2,
    text: (a) => `Armed men stop your people on the way to ${a.to}. They want gold, and they look hungry rather than brave.`,
    choices: [
      { text: 'Fight them', hint: 'They may have a hoard of their own', does: (w, a) => {
        if (luck(w) < 0.6) {
          w.receive({ gold: 12 });
          w.court.grow('valour', 1);
          return 'The robbers ran, and left a bag with 12 gold behind.';
        }
        load(w, a, 0.4);
        return 'There were more of them behind the rocks. Most of the load is gone.';
      } },
      { text: 'Pay them', hint: 'Nobody is hurt, and nothing else is lost', cost: { gold: 6 }, does: () => 'They counted the gold, bowed, and wished your people a good journey.' },
      { text: 'Give them food and a part of the load', hint: 'A third of the goods', does: (w, a) => {
        load(w, a, 0.67);
        w.court.grow('justice', 0.5);
        return 'They ate like wolves. One of them carried a sack for your people as far as the next ford.';
      } },
    ],
  },
  seaShore: {
    title: 'A shore nobody knows', later: true, mild: 1,
    text: (a) => `On the way to ${a.to} your people lost their way, and found a shore that is on no map. There is smoke behind the trees.`,
    choices: [
      { text: 'Go and look', hint: 'Takes longer. Who knows what is there', does: (w, a) => {
        hold(w, a, 20);
        const n = luck(w);
        if (n < 0.5) {
          const name = w.glory.find('The people of the unknown shore gave it to your crew.');
          return name ? `People who spoke no word of your language gave them fish, and a seal: ${name.toLowerCase()}.` : 'People who spoke no word of your language gave them fish.';
        }
        if (n < 0.85) {
          w.receive({ copper: 20, bangles: 5 });
          return 'They traded needles for copper and shells, and both sides thought the other one foolish.';
        }
        load(w, a, 0.8);
        return 'In the night a part of the load walked away on quick feet.';
      } },
      { text: 'Turn back to the known way', hint: 'Nothing changes', does: () => 'They followed the stars, and were back on their way by the morning.' },
    ],
  },
};
