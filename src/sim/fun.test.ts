import { describe, expect, it } from 'vitest';
import { BUILDINGS, GREAT, type GreatKind } from './defs';
import { type EventKind, EVENT_LIST, EVENTS } from './events';
import { CONTEST_LIST } from './games';
import { CHAIN } from './goals';
import { build, findPlace, rich, run } from './testkit';
import { World } from './world';

const ready = (people = 12) => {
  const w = new World(2600, people);
  w.issue({ type: 'raids', on: false });
  rich(w);
  w.step();
  return w;
};
const again = (w: World) => World.load(JSON.parse(JSON.stringify(w.save())));

describe('goals', () => {
  it('wait until the game asks for them', () => {
    const w = ready();
    run(w, 10);
    expect(w.goals.state).toMatchObject({ on: false, done: [], last: null });
  });
  it('give their reward once, and outlive a save', () => {
    const w = new World(2600, 12);
    w.issue({ type: 'raids', on: false });
    w.goals.start();
    run(w, 1);
    expect(w.goals.state.last?.text).toBe('Grow to 12 villagers');
    const done = [...w.goals.state.done];
    const loaded = again(w);
    expect(loaded.goals.state.done).toEqual(done);
    loaded.goals.start();
    run(loaded, 10);
    expect(loaded.goals.state.done.filter((g) => g === 'Grow to 12 villagers')).toHaveLength(1);
    expect(loaded.goals.open.length).toBe(3);
  });
  it('do not pay an old village for what it had long ago', () => {
    const w = ready();
    run(w, 10);
    w.goals.start([], ['Plant a farm by the river']);
    expect(w.goals.state.done).toContain('Plant a farm by the river');
    expect(w.goals.state.done).toContain('Grow to 12 villagers');
    expect(w.goals.state.last).toBeNull();
  });
  it('never run out', () => {
    const w = ready();
    w.goals.start([], CHAIN.map((g) => g.text));
    run(w, 2);
    const [first] = w.goals.open;
    expect(w.goals.open).toHaveLength(3);
    w.goals.state.tasks[0].from -= 1000;
    run(w, 2);
    expect(w.goals.state.finished).toBe(1);
    expect(w.goals.open).toHaveLength(3);
    expect(first.reward.gold).toBeGreaterThan(0);
  });
});

describe('stories', () => {
  const kinds = Object.keys(EVENTS) as EventKind[];
  const words = (w: World) => ({ city: w.rivals.cities[0]?.id ?? 0, name: 'Asha', who: w.units[0].id, id: w.units[0].id, good: 'wood', n: 5, gold: 5, other: 'Vasu' });
  /** A city where everything can happen. */
  const lively = () => {
    const w = ready(20);
    for (const r of w.rivals.cities) r.met = true;
    for (const kind of ['house', 'house', 'house', 'farm', 'cattleShed', 'weaver', 'market', 'dock'] as const) {
      const b = build(w, w.units.slice(0, 2), kind);
      b.progress = 1;
      if (kind === 'farm') b.crop = { stage: 'grow', progress: 0, food: 0 };
    }
    for (const u of w.units.slice(0, 5)) u.kind = 'swordsman';
    Object.assign(w.court.state, { tax: 'heavy', laws: ['openGates'] });
    w.issue({ type: 'raids', on: true });
    w.step();
    const { x, z } = w.map.spawn;
    w.people.state.children.push({ x, z, prevX: x, prevZ: z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0, id: w.takeId(), life: { ...w.units[9].life!, born: w.tick }, indoors: true });
    for (const r of w.court.state.royals) if (r.role === 'child') r.born -= 100_000;
    return JSON.stringify(w.save());
  };
  it('cost nothing when nobody answers', () => {
    const w = ready();
    for (const k of kinds) {
      const { choices, mild } = EVENTS[k];
      expect(choices[mild], k).toBeDefined();
      expect(choices[mild].cost, k).toBeUndefined();
      expect(choices[mild].blocked?.(w, words(w)) ?? null, k).toBeNull();
    }
  });
  it('take every answer, and hand on all that the next part needs', () => {
    const told = new Set<EventKind>();
    const city = lively();
    const next: { kind: EventKind; args: object | null }[] = EVENT_LIST.map((kind) => ({ kind, args: null }));
    for (let n = 0; n < next.length; n++) {
      const { kind, args } = next[n];
      const story = EVENTS[kind];
      // One city for all answers of a story: drawing its map again takes longest.
      const w = World.load(JSON.parse(city));
      if (!args && story.when?.(w) === false) continue;
      told.add(kind);
      const a = { ...story.args?.(w, () => 0.4), ...args };
      for (const [i, c] of story.choices.entries()) {
        expect(story.text(a), kind).not.toMatch(/undefined|NaN|\[object/);
        if (c.blocked?.(w, a)) continue;
        if (typeof c.cost === 'function') expect(Object.values(c.cost(w, a)).every((v) => v > 0), kind).toBe(true);
        const answer = c.does(w, a);
        expect(answer, `${kind} ${i}`).toMatch(/\w/);
        expect(answer, `${kind} ${i}`).not.toMatch(/undefined|NaN|\[object/);
        for (const t of w.court.state.threads) if (!next.some((o) => o.kind === t.kind && o.args)) next.push({ kind: t.kind, args: t.args });
      }
    }
    // The sea decides which of two ends a voyage has.
    expect(kinds.filter((k) => !told.has(k) && !k.startsWith('sea'))).toEqual([]);
  });
  it('go on later, also after a save', () => {
    const later = kinds.filter((k) => EVENTS[k].later);
    expect(later.length).toBeGreaterThan(8);
    expect(EVENT_LIST.some((k) => EVENTS[k].later)).toBe(false);
    let w = ready(14);
    w.court.plan('seaTreasure', {}, 30);
    w = again(w);
    let seen = false;
    run(w, 400, () => { seen ||= w.court.state.matter?.kind === 'seaTreasure'; });
    expect(seen).toBe(true);
    expect(w.court.state.threads.some((t) => t.kind === 'seaTreasure')).toBe(false);
  });
});

describe('great works', () => {
  for (const kind of Object.keys(GREAT) as GreatKind[]) it(`${kind} is paid and built stage by stage`, () => {
    const w = ready(14);
    expect(findPlace(w, kind), 'a place for it').not.toBeNull();
    const b = build(w, w.units.slice(0, 10), kind);
    expect(b.paid ?? 1).toBe(1);
    const [, second] = GREAT[kind].stages;
    const [key] = Object.keys(second.cost) as (keyof typeof second.cost)[];
    w.stock[key] = 0;
    run(w, 240, () => { w.stock[key] = Math.min(w.stock[key], 1); w.stock.food = 5000; });
    expect(b.waits).toBe(true);
    expect(b.progress).toBeCloseTo(1 / 3, 2);
    w.stock[key] = 5000;
    const loaded = again(w);
    expect(loaded.buildings.get(b.id)).toMatchObject({ waits: true });
    run(w, 400, () => { w.stock.food = 5000; });
    expect(b.progress, BUILDINGS[kind].name).toBe(1);
    expect(w.great.finished).toBe(1);
    expect(w.great.last?.kind).toBe(kind);
  });
});

describe('festival games', () => {
  const open = () => {
    const w = ready(14);
    w.goals.start();
    run(w, 1);
    w.games.state.next = w.tick;
    run(w, 2);
    return w;
  };
  it('open, and each contest counts once', () => {
    const w = open();
    expect(w.games.state.open).not.toBeNull();
    const gold = w.stock.gold;
    for (let i = 0; i < 2; i++) w.issue({ type: 'games', act: 'result', contest: 'archery', place: 1, score: 50 });
    w.step();
    expect(w.games.state.wins).toBe(1);
    expect(w.glory.state.seals).toHaveLength(1);
    expect(w.games.state.best.archery).toBe(50);
    expect(w.stock.gold).toBeGreaterThan(gold);
    const loaded = again(w);
    expect(loaded.games.state).toEqual(w.games.state);
    for (const contest of CONTEST_LIST) w.issue({ type: 'games', act: 'result', contest, place: 4, score: 3 });
    run(w, 230);
    expect(w.games.state.open).toBeNull();
    expect(w.games.state.next).toBeGreaterThan(w.tick);
  });
  it('do not believe nonsense', () => {
    const w = open();
    w.issue({ type: 'games', act: 'result', contest: 'race', place: 0.5, score: 1 });
    w.issue({ type: 'games', act: 'result', contest: 'chess' as 'race', place: 1, score: 1 });
    w.step();
    expect(w.games.state).toMatchObject({ wins: 0, best: {} });
  });
});
