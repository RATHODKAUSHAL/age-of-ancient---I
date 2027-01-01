import { describe, expect, it } from 'vitest';
import { SEALS } from '../story/seals';
import { EVENTS } from './events';
import { RUINS, TITLES } from './glory';
import { SEA_LIST } from './sea';
import { rich, run } from './testkit';
import { World } from './world';

const ready = (people = 12) => {
  const w = new World(2600, people);
  w.issue({ type: 'raids', on: false });
  rich(w);
  w.goals.start();
  run(w, 4);
  return w;
};
const again = (w: World) => World.load(JSON.parse(JSON.stringify(w.save())));

describe('glory', () => {
  it('sleeps until a game is played', () => {
    const w = new World(2600, 12);
    rich(w);
    run(w, 10);
    w.issue({ type: 'glory', act: 'day', day: 5 });
    w.step();
    expect(w.glory.state).toMatchObject({ titles: [], seals: [], ruins: null, day: null, news: null });
  });
  it('gives each title once, and keeps it', () => {
    const w = ready();
    w.city.state.answered = 6;
    run(w, 4);
    expect(w.glory.title).toBe('the Generous');
    const gold = w.stock.gold;
    run(w, 7);
    expect(w.stock.gold).toBeLessThanOrEqual(gold + 15);
    expect(again(w).glory.title).toBe('the Generous');
    for (const t of TITLES) expect(t.step(w).need).toBeGreaterThan(0);
  });
  it('fills the album without finding a seal twice', () => {
    const w = ready();
    for (let i = 0; i < SEALS.length + 3; i++) {
      w.glory.find('A test.');
      w.step();
    }
    expect(new Set(w.glory.state.seals).size).toBe(SEALS.length);
    expect(w.glory.state.seals).toHaveLength(SEALS.length);
    expect(SEALS).toHaveLength(40);
  });
  it('gives one gift a day, larger for days in a row', () => {
    const w = ready();
    const day = (n: number) => {
      w.issue({ type: 'glory', act: 'day', day: n });
      w.step();
      const before = w.stock.gold;
      for (let i = 0; i < 2; i++) w.issue({ type: 'glory', act: 'gift' });
      w.step();
      return w.stock.gold - before;
    };
    const first = day(100);
    expect(first).toBeGreaterThan(0);
    expect(day(100)).toBe(0);
    expect(day(99)).toBe(0);
    expect(day(101)).toBeGreaterThan(first);
    expect(day(110)).toBe(first);
  });
  it('offers a challenge every year, which can be won and lost', () => {
    const w = ready();
    run(w, 4);
    expect(new Set(w.glory.state.year.offers).size).toBe(3);
    w.glory.state.year.offers = ['requests', 'fed', 'trade'];
    w.issue({ type: 'glory', act: 'accept', kind: 'requests' });
    w.step();
    w.city.state.answered += 2;
    run(w, 4);
    expect(w.glory.state.kept).toBe(1);
    expect(w.glory.state.seals.length).toBeGreaterThan(0);
    expect(w.glory.state.year.task).toBeNull();
    w.glory.state.year.offers = ['noMarket'];
    w.issue({ type: 'glory', act: 'accept', kind: 'noMarket' });
    w.step();
    w.sold += 5;
    run(w, 4);
    expect(w.glory.state.year.task).toBeNull();
    expect(w.glory.state.kept).toBe(1);
  });
  it('hides four ruins that the king can reach and explore once', () => {
    const w = ready();
    const ruins = w.glory.state.ruins!;
    expect(ruins.map((r) => r.kind).sort()).toEqual(Object.keys(RUINS).sort());
    const r = ruins[0];
    w.issue({ type: 'king', act: 'lead', on: true });
    w.issue({ type: 'glory', act: 'explore' });
    w.step();
    expect(r.open).toBe(false);
    w.issue({ type: 'king', act: 'ready', x: r.x, z: r.z, facing: 0, mounted: false, weapon: 'sword' });
    w.step();
    for (let i = 0; i < 2; i++) w.issue({ type: 'glory', act: 'explore' });
    w.step();
    expect(r.open).toBe(true);
    expect(w.glory.state.seals).toHaveLength(1);
    expect(again(w).glory.state.ruins).toEqual(ruins);
  });
  it('lets people speak to a stranger', () => {
    const w = ready();
    w.issue({ type: 'king', act: 'lead', on: true });
    w.step();
    const u = w.units[0];
    const stand = () => Object.assign(w.king.state, { x: u.x, z: u.z });
    stand();
    expect(w.glory.talker).toBeNull();
    w.issue({ type: 'glory', act: 'hide', on: true });
    w.step();
    stand();
    const { id } = w.glory.talker!;
    w.issue({ type: 'glory', act: 'listen', id });
    w.step();
    expect(w.glory.state.words!.text).toMatch(/\w/);
    stand();
    expect(w.glory.talker?.id).not.toBe(id);
  });
  it('moves the prices, and brings them back', () => {
    const w = ready();
    const before = w.quote('beads', 'gold', 5);
    w.glory.state.news = { good: 'beads', by: 1.6, text: 'News', until: w.tick + 200 };
    expect(w.quote('beads', 'gold', 5)).toBeGreaterThan(before);
    w.glory.state.nextNews = Infinity;
    run(w, 12);
    expect(w.glory.state.news).toBeNull();
    expect(w.quote('beads', 'gold', 5)).toBe(before);
  });
  it('knows more than one way to win', () => {
    const w = ready();
    expect(w.progress.state.won).toBeNull();
    for (let i = 0; i < 30; i++) w.glory.find('A test.');
    w.progress.state.known = [...Array(40).keys()] as never;
    run(w, 7);
    expect(w.glory.state.wins).toEqual(['wisdom']);
    expect(w.progress.state.won).not.toBeNull();
  });
});

describe('dangerous voyages', () => {
  it('ask the king, whatever he says', () => {
    for (const kind of SEA_LIST) EVENTS[kind].choices.forEach((_, choice) => {
      const w = ready();
      const at = { x: 1, z: 1, prevX: 1, prevZ: 1, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0 };
      w.fleet.state.voyages.push({ ...at, id: 77, partner: 'river', home: -1, phase: 'away', until: w.tick + 300, exit: { x: 1, z: 1 }, give: { bricks: 10 }, get: { gold: 10 }, tries: 0, bold: 'seen' });
      w.court.ask(kind, undefined, { voyage: 77, to: 'the towns' });
      const m = w.court.state.matter!;
      run(w, 20);
      expect(w.fleet.state.voyages[0].phase, 'waits for the answer').toBe('away');
      w.issue({ type: 'court', act: 'choose', id: m.id, choice });
      w.step();
      expect(w.court.state.matter).toBeNull();
      const [v] = w.fleet.state.voyages;
      if (v) expect(v.get.gold).toBeGreaterThan(0);
    });
  });
});
