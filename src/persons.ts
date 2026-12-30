import { BUILDINGS, FIGHTERS, HOUSES } from './sim/defs';
import { ageOf, bestJob, type Child, FAMILIES, type Illness, type Job, jobOf, JOBS, LIFE, type Life, SKILLS, stepOf } from './sim/people';
import type { Unit, World } from './sim/world';
import { rankOf, RANKS } from './sim/army';
import { type Office, OFFICES } from './sim/courtdefs';

export interface Relative {
  id: number;
  name: string;
  /** They are gone, or away. */
  gone?: boolean;
}
/** What the player reads about one person. */
export interface PersonNote {
  id: number;
  name: string;
  family: string;
  age: number;
  woman: boolean;
  stage: 'child' | 'grown' | 'old';
  soldier: boolean;
  work: string;
  ill: Illness | null;
  idle: boolean;
}
export interface PersonCard extends PersonNote {
  home: { id: number; name: string } | null;
  mate: Relative | null;
  /** A post at the court. */
  office: { id: Office; title: string; name: string } | null;
  /** How well a soldier is trained, and how far it is to the next rank. */
  rank: { name: string; share: number } | null;
  parents: Relative[];
  children: Relative[];
  /** What they are good at, the best first. `share` is how far it is to the next step. */
  skills: { job: string; step: string; level: number; share: number; faster: number }[];
}

function noteOf(world: World, id: number, life: Life, u?: Unit): PersonNote {
  const age = ageOf(life, world.tick);
  const office = u && world.court.officeOf(u.id);
  const job: Job | null = u ? jobOf(world, u) ?? bestJob(life) : null;
  return {
    id, name: life.name, family: FAMILIES[life.family], age, woman: life.woman, stage: !u ? 'child' : age >= LIFE.old ? 'old' : 'grown', soldier: !!u && u.kind !== 'villager',
    work: office ? OFFICES[office].title : !u ? (age < 3 ? 'Baby' : 'Child') : u.kind !== 'villager' ? FIGHTERS[u.kind].name : job ? JOBS[job] : 'Villager',
    ill: life.ill?.kind ?? null, idle: u?.kind === 'villager' && u.task.type === 'idle',
  };
}

/** Everyone in the village, the children last. */
export const everyone = (world: World): PersonNote[] => [
  ...world.units.filter((u) => u.life).map((u) => noteOf(world, u.id, u.life!, u)),
  ...world.people.state.children.map((c) => noteOf(world, c.id, c.life)),
];

export function cardOf(world: World, who: Unit | Child): PersonCard | null {
  const { life } = who;
  if (!life) return null;
  const u = 'kind' in who ? who : undefined;
  const { children } = world.people.state;
  const home = life.home === null ? undefined : world.buildings.get(life.home);
  const relative = (id: number, name: string): Relative => ({ id, name, gone: !world.getUnit(id) });
  const mate = life.mate === null ? undefined : world.getUnit(life.mate);
  const office = u && world.court.officeOf(u.id);
  const rank = rankOf(u?.drill);
  const above = RANKS[rank + 1]?.from;
  const mine = (o: { life?: Life }) => !!o.life?.parents.some((p) => p.id === who.id);
  return {
    ...noteOf(world, who.id, life, u),
    home: home ? { id: home.id, name: home.kind === 'house' ? HOUSES[home.level].name : BUILDINGS[home.kind].name } : null,
    mate: mate?.life ? { id: mate.id, name: mate.life.name } : null,
    office: office ? { id: office, title: OFFICES[office].title, name: OFFICES[office].name } : null,
    rank: u && u.kind !== 'villager' ? { name: RANKS[rank].name, share: above ? Math.round((((u.drill ?? 0) - RANKS[rank].from) / (above - RANKS[rank].from)) * 50) / 50 : 1 } : null,
    parents: life.parents.map((p) => relative(p.id, p.name)),
    children: [...world.units.filter(mine), ...children.filter(mine)].map((o) => ({ id: o.id, name: o.life!.name })),
    skills: (Object.entries(life.skills) as [Job, number][]).filter(([, n]) => n >= 20).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([job, n]) => {
      const level = stepOf(n);
      const [from, to] = [SKILLS[level].from, SKILLS[level + 1]?.from];
      return { job: JOBS[job], step: SKILLS[level].name, level, share: to ? Math.round(((n - from) / (to - from)) * 50) / 50 : 1, faster: Math.round((SKILLS[level].pace - 1) * 100) };
    }),
  };
}
