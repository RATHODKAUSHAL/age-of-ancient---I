import type { BuildingKind } from './sim/defs';
import type { World } from './sim/world';
import { readSetting, writeSetting } from './storage';

/** What the lessons can see of the game. */
export interface Scene {
  world: World;
  selectedVillagers: number;
  /** How far the player has moved or zoomed the camera since the lessons began. */
  looked: number;
  /** Whether the window with the ages is open. */
  agesOpen: boolean;
}

export interface Lesson {
  title: string;
  text: string;
  /** The same for fingers, where it differs. */
  touch?: string;
  /** The building to point out in the menu. */
  build?: BuildingKind;
  /** Missing on the last lesson, which the player closes. */
  done?: (s: Scene) => boolean;
}

const working = (w: World, test: (task: World['units'][number]['task']) => boolean) => w.units.some((u) => test(u.task));

export const LESSONS: Lesson[] = [
  {
    title: 'Look around',
    text: 'Move the view with W A S D, or push the mouse against the screen edge. The wheel zooms. Click the small map to travel far.',
    touch: 'Drag with one finger to move the view. Pinch with two fingers to zoom. Tap the small map to travel far.',
    done: (s) => s.looked > 5,
  },
  {
    title: 'Choose your villagers',
    text: 'Hold the left mouse button and drag a box around some of them. Press E to choose all.',
    touch: 'Tap a villager. For several, press the box button on the right and drag around them, or press the people button for everyone.',
    done: (s) => s.selectedVillagers > 0,
  },
  {
    title: 'Cut down a tree',
    text: 'With villagers chosen, right-click a tree. Small trees give 30 wood, medium 60 and big 100.',
    touch: 'With villagers chosen, tap a tree. Small trees give 30 wood, medium 60 and big 100.',
    done: ({ world }) => working(world, (t) => t.type === 'gather' && t.kind === 'tree'),
  },
  {
    title: 'Find food',
    text: 'Send others to a jujube bush or a wild goat or pig: choose them, then right-click it. Fish in the river work too. Tigers, lions, elephants and crocodiles fight back.',
    touch: 'Send others to a jujube bush or a wild goat or pig: choose them, then tap it. Fish in the river work too. Tigers, lions, elephants and crocodiles fight back.',
    done: ({ world }) => working(world, (t) => t.type === 'hunt' || (t.type === 'gather' && t.kind === 'bush')),
  },
  {
    title: 'Lay out a farm',
    text: 'Press Build at the bottom, open Farming, pick Farm and place it on the green plain by the water. One farmer ploughs with oxen, the others sow. Each harvest gives 50 grain. Later, dig a canal from the river and you can farm anywhere.',
    touch: 'Press Build, open Farming and pick Farm. Tap or drag to move it onto the green plain by the water, then press Build here. Each harvest gives 50 grain. Later, dig a canal from the river and you can farm anywhere.',
    build: 'farm',
    done: ({ world }) => [...world.buildings.values()].some((b) => b.kind === 'farm'),
  },
  {
    title: 'Build a small house',
    text: 'More people need more homes. Press Build at the bottom and open Homes. A house costs 30 wood and 10 stone. Right-click grey rocks to get stone.',
    touch: 'More people need more homes. Press Build and open Homes. A house costs 30 wood and 10 stone. To get stone, choose villagers and tap grey rocks.',
    build: 'house',
    // The village begins with two.
    done: ({ world }) => [...world.buildings.values()].filter((b) => b.kind === 'house' && b.progress >= 1).length > 2,
  },
  {
    title: 'Make a villager',
    text: 'Click the main building, then the villager symbol above it. It costs 10 food. Tap again for more, as long as there are homes.',
    touch: 'Tap the main building, then the villager symbol above it. It costs 10 food. Tap again for more, as long as there are homes.',
    // The village begins with six, and a new one arrives in under a second.
    done: ({ world }) => world.units.length > 6 || [...world.buildings.values()].some((b) => b.queue > 0),
  },
  {
    title: 'Look ahead',
    text: 'With enough people, happiness and trade, your village becomes a town, then a city. Each age brings new buildings and things to learn. Press Research at the bottom, or C.',
    touch: 'With enough people, happiness and trade, your village becomes a town, then a city. Each age brings new buildings and things to learn. Press Research at the bottom.',
    done: (s) => s.agesOpen,
  },
  {
    title: 'You are ready',
    text: 'The river floods once a year: it harms huts on low ground but feeds the farms. Raiders come later, so build an army house and walls in time. The face beside your village name shows how happy people are; People at the bottom tells what they want. At a market house you sell goods for gold, and from a boat landing or trading yard you send ships and carts to partners far away. Rocks with yellow veins hold gold too. Other cities grow beyond the unknown land: follow the tracks to find them. Economy shows your goods, and Map the other cities. Your goals are listed here from now on.',
  },
];

/** Walks a new player through the first minutes, one lesson at a time. */
export class Tutorial {
  private step: number | null = null;

  constructor(newVillage: boolean) {
    const saved = readSetting('tutorial');
    if (saved === 'done') return;
    const step = Number(saved);
    if (saved !== null && LESSONS[step]) this.step = step;
    else if (newVillage) this.step = 0;
  }

  get current(): number | null {
    return this.step;
  }

  restart() {
    this.go(0);
  }

  stop() {
    this.step = null;
    writeSetting('tutorial', 'done');
  }

  /** Moves on when the current lesson is done. True if it did. */
  update(scene: Scene): boolean {
    if (this.step === null || !LESSONS[this.step].done?.(scene)) return false;
    this.go(this.step + 1);
    return true;
  }

  private go(step: number) {
    this.step = step;
    writeSetting('tutorial', String(step));
  }
}
