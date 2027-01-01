import { describe, expect, it } from 'vitest';
import { rankOf } from './army';
import { DAY, droughtAt, growthAt, hourOf } from './climate';
import { FEASTS, LAWS, OFFICE_LIST, OFFICES, QUARTER, ROOM_LIST, TAX_EVERY } from './courtdefs';
import { BUILDINGS, type BuildingKind, CROPS, RECIPES, YEAR } from './defs';
import { EVENT_LIST, EVENTS } from './events';
import { canBurn, FIRE, gapOf } from './hazards';
import { LIFE } from './people';
import { findPlace, rich, run } from './testkit';
import { coreOf, distanceTo, World } from './world';

const place = (w: World, kind: BuildingKind) => {
  const p = findPlace(w, kind, false)!;
  const b = w.raise(kind, p.x, p.z);
  for (const u of w.units) if (w.map.blocked[Math.floor(u.z) * w.map.size + Math.floor(u.x)]) Object.assign(u, w.center(w.pickSpot(u, b, false)));
  return b;
};
const grow = (w: World, people: number) => {
  const spots = w.spotsAround({ x: w.map.spawn.x, z: w.map.spawn.z + 4 }, people, w.map);
  while (w.units.length < people) w.addVillager(spots[w.units.length].x, spots[w.units.length].z);
};
const quiet = (seed = 2600, people = 12) => {
  const w = new World(seed, 6);
  w.issue({ type: 'raids', on: false });
  w.step();
  rich(w);
  grow(w, people);
  // Nothing comes up by itself.
  w.court.state.nextMatter = w.court.state.nextDuty = Infinity;
  return w;
};
const at = (w: World, hour: number) => {
  while (Math.abs(hourOf(w.seconds) - hour) > 0.01) w.tick += 20;
};
const again = (w: World) => World.load(JSON.parse(JSON.stringify(w.save())));

describe('fire', () => {
  it('is put out by people with jars, who then go back to work', () => {
    const w = quiet();
    const house = [...w.buildings.values()].find((b) => b.kind === 'house')!;
    const well = place(w, 'well');
    expect(well.progress).toBe(1);
    const tree = w.findNode('tree', house, 40)!;
    w.issue({ type: 'work', unitIds: w.units.map((u) => u.id), target: 'node', id: tree.id });
    run(w, 6);
    w.hazards.ignite(house, 'A lamp');
    let helpers = 0;
    let pails = 0;
    run(w, 60, () => {
      helpers = Math.max(helpers, w.units.filter((u) => u.task.type === 'douse').length);
      pails = Math.max(pails, w.units.filter((u) => u.pail).length);
    });
    expect(helpers).toBe(FIRE.helpers);
    expect(pails).toBeGreaterThan(0);
    expect(house.fire).toBeUndefined();
    expect(w.buildings.has(house.id)).toBe(true);
    run(w, 5);
    expect(w.units.filter((u) => u.task.type === 'gather' || u.task.type === 'deliver').length).toBeGreaterThan(8);
    expect(w.units.some((u) => u.after || u.pail)).toBe(false);
  });

  it('burns a house down when nobody comes, and spares brick', () => {
    const w = quiet();
    const house = [...w.buildings.values()].find((b) => b.kind === 'house')!;
    w.issue({ type: 'move', unitIds: w.units.map((u) => u.id), x: house.x + 60, z: house.z + 10 });
    w.step();
    for (const u of w.units) u.sent = true;
    w.hazards.ignite(house);
    run(w, 130, () => w.units.forEach((u) => (u.sent = true)));
    expect(w.buildings.has(house.id)).toBe(false);
    expect(canBurn({ kind: 'granary' })).toBe(false);
    expect(canBurn({ kind: 'palace' })).toBe(false);
    expect(canBurn({ kind: 'market' })).toBe(true);
  });

  it('starts at busy ovens, and far less often with a fire watch', () => {
    const fires = (watch: boolean) => {
      let n = 0;
      for (let seed = 1; seed < 4; seed++) {
        const w = quiet(2600, 17);
        const house = [...w.buildings.values()].find((b) => b.kind === 'house')!;
        let kiln;
        for (let dx = -8; dx < 9 && !kiln; dx++) for (let dz = -8; dz < 9 && !kiln; dz++) if (gapOf({ x: house.x + dx, z: house.z + dz, w: 3, d: 3 }, house) < 4 && !w.placementProblem('kiln', house.x + dx, house.z + dz)) kiln = w.raise('kiln', house.x + dx, house.z + dz);
        if (watch) w.court.state.laws = ['fireWatch'];
        w.workersAt = () => 2;
        // Many looks in one summer day, without waiting for the years to pass.
        for (let i = 0; i < 700; i++) {
          w.tick = (100 + seed) * 20 * 200 + 90 + i * 200 * 24;
          (w.hazards as unknown as { sparks(): void }).sparks();
          for (const b of w.buildings.values()) if (b.fire) {
            n++;
            delete b.fire;
          }
        }
      }
      return n;
    };
    const free = fires(false);
    expect(free).toBeGreaterThan(8);
    expect(fires(true)).toBeLessThan(free / 2);
  });
});

describe('dry years and spoiled food', () => {
  it('comes now and then, but not at first and never twice in a row', () => {
    let dry = 0;
    for (let seed = 1; seed < 60; seed++) {
      const years = Array.from({ length: 12 }, (_, y) => droughtAt(y * YEAR + 100, seed));
      expect(years[0] || years[1]).toBe(false);
      for (let y = 1; y < 12; y++) expect(years[y] && years[y - 1]).toBe(false);
      dry += years.filter(Boolean).length;
    }
    expect(dry / 59 / 10).toBeGreaterThan(0.12);
    expect(dry / 59 / 10).toBeLessThan(0.4);
    const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((s) => droughtAt(2 * YEAR + 5, s))!;
    expect(growthAt(2 * YEAR + 5, seed)).toBeLessThan(growthAt(5, seed));
  });

  it('fish and milk spoil, dried food and ghee do not', () => {
    const w = quiet();
    Object.assign(w.stock, { fish: 200, milk: 200, dried: 200, ghee: 200, food: 9000 });
    // Nobody eats.
    (w as unknown as { eat(): void }).eat = () => {};
    run(w, 61);
    expect(w.stock.fish).toBeLessThan(180);
    expect(w.stock.milk).toBeLessThan(170);
    expect(w.stock.dried).toBe(200);
    expect(w.stock.ghee).toBe(200);
  });

  it('is dried or churned by workers', () => {
    const w = quiet();
    const yard = place(w, 'dryingYard');
    const dairy = place(w, 'dairy');
    Object.assign(w.stock, { fish: 0, meat: 30, milk: 40 });
    w.issue({ type: 'work', unitIds: w.units.slice(0, 5).map((u) => u.id), target: 'building', id: yard.id });
    w.issue({ type: 'work', unitIds: w.units.slice(5, 9).map((u) => u.id), target: 'building', id: dairy.id });
    run(w, 40);
    expect(w.workersAt(yard.id)).toBe(RECIPES.dryingYard!.slots);
    expect(w.workersAt(dairy.id)).toBe(2);
    expect(w.stock.dried).toBeGreaterThan(7);
    expect(w.stock.ghee).toBeGreaterThan(7);
  });
});

describe('the army camp', () => {
  const withCamp = () => {
    const w = quiet(2600, 8);
    const camp = place(w, 'camp');
    return { w, camp };
  };
  it('is open ground before the tents', () => {
    const { w, camp } = withCamp();
    const blocked = (x: number, z: number) => w.map.blocked[z * w.map.size + x];
    expect(blocked(camp.x + 3, camp.z)).toBe(1);
    expect(blocked(camp.x + 3, camp.z + camp.d - 1)).toBe(0);
    const back = again(w);
    expect(back.map.blocked[camp.z * w.map.size + camp.x]).toBe(1);
    expect(back.map.blocked[(camp.z + camp.d - 1) * w.map.size + camp.x]).toBe(0);
    w.issue({ type: 'demolish', id: camp.id });
    w.step();
    expect(blocked(camp.x + 3, camp.z)).toBe(0);
    expect(coreOf({ kind: 'house', x: 1, z: 1, w: 3, d: 2 }).w).toBe(3);
  });

  it('houses soldiers and nobody else, trains them, and grows with them', () => {
    const { w, camp } = withCamp();
    const before = w.housing;
    for (let i = 0; i < 6; i++) w.issue({ type: 'draft', id: camp.id, kind: i % 2 ? 'archer' : 'spearman' });
    w.step();
    expect(w.housing).toBe(before + 6);
    run(w, 60);
    const men = w.units.filter((u) => u.kind !== 'villager');
    expect(men).toHaveLength(6);
    expect(men.every((u) => u.station === camp.id && u.life!.home === camp.id)).toBe(true);
    expect(w.units.filter((u) => u.kind === 'villager').some((u) => u.life!.home === camp.id)).toBe(false);
    at(w, 0.35);
    run(w, 20);
    expect(men.every((u) => u.task.type === 'drill')).toBe(true);
    expect(men.every((u) => distanceTo(camp, u.x, u.z) === 0)).toBe(true);
    expect(men[0].drill).toBeGreaterThan(3);
    // At night they rest.
    at(w, 0.95);
    run(w, 3);
    expect(men.every((u) => u.task.type === 'idle')).toBe(true);
  });

  it('sends them to the training ground, where they learn faster', () => {
    const { w, camp } = withCamp();
    const yard = place(w, 'drillYard');
    for (let i = 0; i < 4; i++) w.issue({ type: 'draft', id: camp.id, kind: 'swordsman' });
    run(w, 40);
    at(w, 0.3);
    run(w, 40);
    const men = w.units.filter((u) => u.kind !== 'villager');
    expect(men.every((u) => distanceTo(yard, u.x, u.z) === 0)).toBe(true);
    const was = men[0].drill!;
    run(w, 10);
    expect(men[0].drill! - was).toBeCloseTo(10, 0);
    expect(rankOf(70)).toBe(1);
    men[0].drill = 600;
    expect(w.army.might(men[0])).toBeGreaterThan(w.army.might(men[1]) * 1.2);
    // The player can still send them anywhere, and call them back.
    w.issue({ type: 'move', unitIds: [men[0].id], x: camp.x + 5, z: camp.z + 12 });
    w.step();
    expect(men[0].station).toBeUndefined();
    w.issue({ type: 'camp', unitIds: [men[0].id] });
    w.step();
    expect(men[0].station).toBe(camp.id);
  });

  it('marches out when raiders come', () => {
    const { w, camp } = withCamp();
    for (let i = 0; i < 8; i++) w.issue({ type: 'draft', id: camp.id, kind: 'spearman' });
    run(w, 80);
    const from = w.raids.openNear({ x: camp.x + 25, z: camp.z + 5 })!;
    w.raids.addRaider('brute', from);
    run(w, 3);
    expect(w.units.filter((u) => u.kind !== 'villager').every((u) => u.task.type === 'attack')).toBe(true);
    run(w, 40);
    expect(w.raids.state.raiders).toHaveLength(0);
    run(w, 30);
    expect(w.units.filter((u) => u.kind !== 'villager').every((u) => u.station === camp.id && distanceTo(camp, u.x, u.z) < 2)).toBe(true);
  });

  it('gets better arms once', () => {
    const { w } = withCamp();
    w.issue({ type: 'equip', gear: 'blades' });
    w.step();
    expect(w.army.state.gear).toEqual([]);
    place(w, 'armoury');
    w.stock.copper = 100;
    w.issue({ type: 'equip', gear: 'blades' });
    w.issue({ type: 'equip', gear: 'blades' });
    w.step();
    expect(w.army.state.gear).toEqual(['blades']);
    expect(w.stock.copper).toBe(60);
  });
});

describe('the royal house', () => {
  it('has a king, a queen and an heir who learns', () => {
    const w = quiet();
    const { court } = w;
    expect(court.king?.role).toBe('king');
    expect(court.heir && court.years(court.heir)).toBe(8);
    expect(court.titleOf(court.king!)).toBe('Samrat');
    w.progress.state.age = 1;
    expect(court.titleOf(court.king!)).toBe('Raja');
    expect(court.titleOf(court.heir!)).toBe('Yuvaraja');
    w.issue({ type: 'court', act: 'lesson', virtue: 'valour' });
    run(w, 100);
    expect(court.heir!.virtues.valour).toBeGreaterThan(1);
    expect(again(w).court.heir!.virtues.valour).toBeCloseTo(court.heir!.virtues.valour);
  });

  it('crowns the heir, or lets somebody rule until the heir is old enough', () => {
    const w = quiet();
    const { court } = w;
    const heir = court.heir!;
    heir.virtues.justice = 4;
    court.king!.ends = w.tick;
    run(w, 2);
    expect(court.state.regent).toBeTruthy();
    expect(court.virtue('justice')).toBe(0);
    expect(court.mood).toBeLessThan(0);
    heir.born -= 7 * LIFE.year * 20;
    run(w, 2);
    expect(court.state.regent).toBeNull();
    expect(court.king).toBe(heir);
    expect(court.state.reigns).toBe(2);
    expect(court.virtue('justice')).toBeGreaterThan(3.9);
    // With nobody left, the council picks one of the people.
    court.state.royals = [court.king!];
    court.state.heir = null;
    court.king!.ends = w.tick;
    run(w, 2);
    expect(court.king).toBeTruthy();
    expect(court.state.royals).toHaveLength(4);
  });

  it('goes on through many years', () => {
    const w = quiet();
    let kings = new Set<number>();
    for (let i = 0; i < 9000; i++) {
      w.tick += 20;
      (w.court as unknown as { live(): void }).live();
      kings = kings.add(w.court.state.king);
      expect(w.court.king || w.court.state.regent).toBeTruthy();
      expect(w.court.state.royals.length).toBeLessThan(14);
    }
    expect(kings.size).toBeGreaterThan(4);
  });
});

describe('offices, taxes and laws', () => {
  it('needs a palace and its rooms for the higher offices', () => {
    const w = quiet(2600, 20);
    const { court } = w;
    const [a, b] = w.units;
    w.issue({ type: 'court', act: 'office', office: 'mantrin', unitId: a.id });
    w.issue({ type: 'court', act: 'office', office: 'sannidhata', unitId: b.id });
    w.step();
    expect(court.has('mantrin')).toBe(true);
    expect(court.pace).toBeCloseTo(1.05);
    expect(court.has('sannidhata')).toBe(false);
    const palace = place(w, 'palace');
    w.issue({ type: 'court', act: 'room', room: 'treasury' });
    run(w, 25);
    expect(court.state.rooms).toEqual(['treasury']);
    w.issue({ type: 'court', act: 'office', office: 'sannidhata', unitId: b.id });
    run(w, 30);
    expect(court.storage).toBe(0.5);
    // Other work comes first, if the player says so. Later they return to court.
    w.issue({ type: 'work', unitIds: [b.id], target: 'node', id: w.findNode('tree', b, 60)!.id });
    w.step();
    expect(court.has('sannidhata')).toBe(false);
    w.issue({ type: 'stop', unitIds: [b.id] });
    run(w, 3);
    expect(court.has('sannidhata')).toBe(true);
    w.issue({ type: 'demolish', id: palace.id });
    run(w, 3);
    expect(court.state.offices.sannidhata).toBeUndefined();
    expect(court.state.offices.mantrin).toBe(a.id);
  });

  it('every office can be held, and only a soldier leads the army', () => {
    const w = quiet(2600, 24);
    const { court } = w;
    place(w, 'palace');
    court.state.rooms = [...ROOM_LIST];
    const { x, z } = w.map.spawn;
    w.addUnit('spearman', x, z + 5);
    for (const office of OFFICE_LIST) {
      const who = w.units.find((u) => court.suits(office, u))!;
      w.issue({ type: 'court', act: 'office', office, unitId: who.id });
      w.step();
      expect(who.kind === 'villager').toBe(!OFFICES[office].soldier);
    }
    run(w, 70);
    expect(OFFICE_LIST.every((o) => court.has(o))).toBe(true);
    expect(again(w).court.has('duta')).toBe(true);
  });

  it('collects taxes, pays wages, and loses officers who are not paid', () => {
    const w = quiet(2600, 30);
    const { court } = w;
    w.stock.gold = 0;
    w.issue({ type: 'court', act: 'tax', tax: 'heavy' });
    run(w, TAX_EVERY + 1);
    expect(w.stock.gold).toBeGreaterThan(6);
    expect(court.mood).toBe(-15);
    w.issue({ type: 'court', act: 'tax', tax: 'none' });
    w.issue({ type: 'court', act: 'office', office: 'mantrin', unitId: w.units[0].id });
    w.issue({ type: 'court', act: 'office', office: 'gramika', unitId: w.units[1].id });
    w.step();
    w.stock.gold = 0;
    run(w, TAX_EVERY * 5);
    expect(OFFICE_LIST.filter((o) => court.state.offices[o] !== undefined).length).toBeLessThan(2);
  });

  it('laws have a good and a bad side, a limit, and time between them', () => {
    const w = quiet();
    const { court } = w;
    w.progress.state.age = 1;
    w.issue({ type: 'court', act: 'law', law: 'longDays', on: true });
    w.issue({ type: 'court', act: 'law', law: 'fullBowls', on: true });
    w.step();
    expect(court.state.laws).toEqual(['longDays']);
    expect(court.pace).toBeCloseTo(1.125);
    expect(court.mood).toBe(LAWS.longDays.mood);
    run(w, 61);
    w.issue({ type: 'court', act: 'law', law: 'fullBowls', on: true });
    w.step();
    expect(court.state.laws).toEqual(['longDays']);
    // The opposite takes the place of a law.
    w.issue({ type: 'court', act: 'law', law: 'restDays', on: true });
    w.step();
    expect(court.state.laws).toEqual(['restDays']);
  });

  it('quarters make neighbours faster, and smoke spoils homes', () => {
    const w = quiet();
    const { court } = w;
    const [a] = ['kiln', 'brickyard', 'weaver'].map((k) => place(w, k as BuildingKind));
    const near = [...w.buildings.values()].slice(-3);
    const x = near.reduce((n, b) => n + b.x + b.w / 2, 0) / 3;
    const z = near.reduce((n, b) => n + b.z + b.d / 2, 0) / 3;
    w.issue({ type: 'court', act: 'quarter', kind: 'potters', x, z });
    w.step();
    const [q] = court.state.quarters;
    if (court.counts(q).works) expect(court.craft(a)).toBeCloseTo(QUARTER.bonus);
    expect(court.counts(q).count).toBeGreaterThan(0);
    w.issue({ type: 'court', act: 'quarter', kind: 'homes', x, z });
    w.step();
    expect(court.mood).toBe(-2);
    w.issue({ type: 'court', act: 'dropQuarter', id: q.id });
    w.step();
    expect(court.state.quarters).toHaveLength(1);
  });
});

describe('feasts, matters and duties', () => {
  it('everybody leaves work to dance, and goes back', () => {
    const w = quiet(2600, 16);
    const tree = w.findNode('tree', w.map.spawn, 60)!;
    w.issue({ type: 'work', unitIds: w.units.map((u) => u.id), target: 'node', id: tree.id });
    run(w, 3);
    const food = w.stock.food;
    w.issue({ type: 'court', act: 'feast', feast: 'harvest' });
    w.step();
    expect(w.stock.food).toBeLessThan(food - FEASTS.harvest.cost.food! + 1);
    run(w, 45);
    expect(w.units.filter((u) => u.task.type === 'feast' && u.working).length).toBeGreaterThan(9);
    run(w, 40);
    expect(w.court.state.feasts).toBe(1);
    expect(w.court.mood).toBe(8);
    expect(w.units.some((u) => u.task.type === 'feast')).toBe(false);
    expect(w.units.filter((u) => u.task.type === 'gather').length).toBeGreaterThan(10);
    expect(w.court.notNow('harvest')).toContain('tired');
  });

  it('walks in a procession to the Great Bath', () => {
    const w = quiet(2600, 16);
    const bath = place(w, 'greatBath');
    expect(w.court.notNow('water')).toBeNull();
    w.issue({ type: 'court', act: 'feast', feast: 'water' });
    let most = 0;
    run(w, 80, () => (most = Math.max(most, w.units.filter((u) => u.task.type === 'feast' && distanceTo(bath, u.x, u.z) < 8).length)));
    expect(most).toBeGreaterThan(9);
  });

  it('every matter can be decided in every way', () => {
    for (const kind of EVENT_LIST) {
      EVENTS[kind].choices.forEach((_, choice) => {
        const w = quiet(2600, 9);
        w.raise('house', ...(Object.values(findPlace(w, 'house', false)!) as [number, number]));
        w.court.heir!.born -= 9 * LIFE.year * 20;
        for (let i = 0; i < 4; i++) w.addUnit('spearman', w.map.spawn.x + i, w.map.spawn.z + 5);
        for (const c of w.rivals.cities) c.met = true;
        w.court.state.tax = 'heavy';
        w.court.ask(kind);
        const m = w.court.state.matter!;
        expect(EVENTS[kind].text(m.args), kind).not.toMatch(/undefined|NaN/);
        w.issue({ type: 'court', act: 'choose', id: m.id, choice });
        w.step();
        const blocked = EVENTS[kind].choices[choice].blocked?.(w, m.args);
        if (blocked) return;
        expect(w.court.state.matter, `${kind} ${choice}`).toBeNull();
        expect(w.notices.at(-1)!.text).not.toMatch(/undefined|NaN/);
        for (const n of Object.values(w.stock)) expect(n).toBeGreaterThanOrEqual(0);
      });
      expect(EVENTS[kind].choices[EVENTS[kind].mild].cost, kind).toBeUndefined();
      expect(EVENTS[kind].choices[EVENTS[kind].mild].blocked, kind).toBeUndefined();
    }
  });

  it('settles by itself when the king does not answer', () => {
    const w = quiet();
    w.court.state.nextMatter = w.tick;
    run(w, 2);
    expect(w.court.state.matter).not.toBeNull();
    w.court.state.nextMatter = Infinity;
    run(w, 80);
    expect(w.court.state.matter).toBeNull();
  });

  it('the king sees to things in person, or sends his heir', () => {
    const w = quiet();
    w.court.state.nextDuty = w.tick;
    run(w, 2);
    const duty = w.court.state.duty!;
    expect(duty).not.toBeNull();
    w.court.state.nextDuty = Infinity;
    if (duty.kind !== 'hunt') {
      w.issue({ type: 'king', act: 'lead', on: true });
      w.step();
      const spot = w.spotsAround(duty, 1, w.map)[0];
      Object.assign(w.king.state, spot, { prevX: spot.x, prevZ: spot.z });
      w.issue({ type: 'court', act: 'duty' });
      w.step();
      expect(w.court.state.duty).toBeNull();
      expect(w.court.state.duties).toBe(1);
    }
    w.court.heir!.born -= 8 * LIFE.year * 20;
    w.court.state.duty = { ...duty, kind: 'quarrel', until: w.tick + 9999 };
    w.issue({ type: 'court', act: 'duty', heir: true });
    run(w, 30);
    expect(w.court.state.duty).toBeNull();
    expect(w.court.heir!.virtues.justice).toBeGreaterThan(0.9);
  });
});

it('people sit by the fire in the evening, and days pass without trouble', () => {
  const w = quiet(2600, 12);
  at(w, 0.71);
  let near = 0;
  run(w, DAY * 0.16, () => (near = Math.max(near, w.units.filter((u) => !u.path.length && Math.hypot(u.x - w.hearth!.x, u.z - w.hearth!.z) < 3).length)));
  expect(near).toBeGreaterThan(2);
  expect(CROPS.farm).toBeTruthy();
  expect(BUILDINGS.palace.floodproof).toBe(true);
});
