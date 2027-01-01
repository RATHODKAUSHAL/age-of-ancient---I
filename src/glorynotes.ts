import { RUINS, type RuinKind, TASKS, type Task, type TaskKind, TITLES, type WinWay, WIN_LIST, WIN_WAYS } from './sim/glory';
import type { Cost, Resource } from './sim/defs';
import type { World } from './sim/world';

export interface TaskNote {
  text: string;
  have: number;
  need: number;
  /** Counted in parts of a year. */
  percent: boolean;
}
/** What the cards and the phone need all the time. */
export interface GloryNote {
  title: string | null;
  /** Something waits on the page: a gift, or a challenge to choose. */
  waits: 'gift' | 'year' | null;
  news: { good: Resource; by: number; text: string; seconds: number } | null;
  hidden: boolean;
  words: { name: string; text: string } | null;
}
/** The page of glory. */
export interface GloryPage {
  king: string;
  titles: { name: string; how: string; done: boolean; have: number; need: number }[];
  wins: { id: WinWay; name: string; about: string; won: boolean; steps: { name: string; have: number; need: number }[] }[];
  offers: { kind: TaskKind; text: string }[];
  year: TaskNote | null;
  kept: number;
  prize: Cost;
  day: (TaskNote & { done: boolean; row: number; gift: Cost | null }) | null;
  ruins: { kind: RuinKind; name: string; way: string; seen: boolean; open: boolean; x: number; z: number }[];
  seals: number[];
}

/** Seconds that somebody's words stay on the screen. */
const WORDS = 9;
const SIDES = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];

export function gloryNote(world: World): GloryNote {
  const { state, title } = world.glory;
  const { news, words, day, year } = state;
  return {
    title, waits: day && !day.gift ? 'gift' : !year.task && year.offers.length ? 'year' : null,
    news: news && { good: news.good, by: news.by, text: news.text, seconds: Math.max(0, Math.ceil((news.until - world.tick) / 20)) },
    hidden: state.hidden, words: words && world.tick - words.tick < WORDS * 20 ? { name: words.name, text: words.text } : null,
  };
}

const taskNote = (world: World, t: Task): TaskNote => ({ text: TASKS[t.kind].text(t.need), ...world.glory.have(t), percent: !!TASKS[t.kind].keep });

export function gloryPage(world: World): GloryPage {
  const { glory } = world;
  const { state } = glory;
  const { spawn } = world.map;
  return {
    king: world.court.king?.name ?? '',
    titles: TITLES.map((t) => {
      const { have, need } = t.step(world);
      return { name: t.name, how: t.how, done: state.titles.includes(t.name), have: Math.floor(Math.min(have, need)), need };
    }),
    wins: WIN_LIST.map((id) => ({ id, name: WIN_WAYS[id].name, about: WIN_WAYS[id].about, won: state.wins.includes(id), steps: WIN_WAYS[id].steps(world).map((s) => ({ ...s, have: Math.min(s.have, s.need) })) })),
    offers: state.year.offers.map((kind) => ({ kind, text: TASKS[kind].text(TASKS[kind].need(world)) })),
    year: state.year.task && taskNote(world, state.year.task), kept: state.kept, prize: glory.yearPrize,
    day: state.day && state.day.task && { ...taskNote(world, state.day.task), done: state.day.done, row: state.day.row, gift: state.day.gift ? null : glory.gift },
    ruins: (state.ruins ?? []).map((r) => ({
      kind: r.kind, name: RUINS[r.kind].name, open: r.open, seen: world.fog.knows(r.x, r.z), x: r.x, z: r.z,
      way: SIDES[Math.round(((Math.atan2(r.x - spawn.x, r.z - spawn.z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8],
    })),
    seals: [...state.seals],
  };
}
