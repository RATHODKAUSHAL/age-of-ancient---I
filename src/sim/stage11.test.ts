import { describe, expect, it } from 'vitest';
import { BOATS, BUILDINGS, MARKET, PARTNERS, type PartnerName, VOYAGE } from './defs';
import { PLAIN_REACH, Terrain } from './map';
import { LANDS, SITE_IDS } from './sites';
import { build, rich, run } from './testkit';
import { type Building, World } from './world';

const ready = (people = 8, site?: (typeof SITE_IDS)[number]) => {
  const w = new World(site ? LANDS[site].seed : 2600, people, undefined, site);
  w.issue({ type: 'raids', on: false });
  rich(w);
  w.step();
  return w;
};
const ids = (w: World, from = 0, to = 99) => w.units.slice(from, to).map((u) => u.id);
/** The first place for a landing near the village. */
const landing = (w: World) => {
  const { spawn } = w.map;
  let best: { x: number; z: number } | null = null;
  let near = Infinity;
  for (let z = Math.floor(spawn.z) - 30; z < spawn.z + 30; z++) for (let x = Math.floor(spawn.x) - 40; x < spawn.x + 45; x++) {
    const d = Math.hypot(x - spawn.x, z - spawn.z);
    if (d < near && !w.placementProblem('dock', x, z)) [best, near] = [{ x, z }, d];
  }
  return best;
};
/** A free row of tiles from the river to land too dry for farms. */
const ditch = (w: World) => {
  const { size, terrain, riverDist, spawn } = w.map;
  for (let z = Math.floor(spawn.z) - 25; z < spawn.z + 25; z++) {
    for (const step of [-1, 1]) {
      for (let from = 30; from < size - 30; from++) {
        if (terrain[z * size + from] !== Terrain.Water || terrain[z * size + from + step] === Terrain.Water) continue;
        const row: { x: number; z: number }[] = [];
        for (let x = from + step; x > 0 && x < size && !w.placementProblem('canal', x, z); x += step) {
          row.push({ x, z });
          if (riverDist[z * size + x] > PLAIN_REACH + 8) return row;
        }
      }
    }
  }
  throw new Error('no room for a canal');
};
const dock = (w: World) => {
  const at = landing(w)!;
  const b = w.raise('dock', at.x, at.z);
  w.step();
  return b;
};
const ship = (w: World, b: Building) => {
  w.issue({ type: 'boat', id: b.id, kind: 'ship' });
  run(w, BOATS.ship.time + 1);
  expect(b.ships).toBe(1);
};

describe('canals', () => {
  it('bring water to dry land, and farms can grow there', () => {
    const w = ready(10);
    const row = ditch(w);
    const end = row.at(-1)!;
    for (const t of row) w.issue({ type: 'build', unitIds: ids(w), kind: 'canal', ...t });
    run(w, 90);
    expect(w.map.canals![end.z * w.map.size + end.x]).toBe(2);
    // A free place beside it that was too dry before.
    const before = ready(1);
    const spots = [-6, -5, -4, 1, 2, 3].flatMap((dz) => [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3].map((dx) => ({ x: end.x + dx, z: end.z + dz })));
    const spot = spots.find((p) => !w.placementProblem('farm', p.x, p.z) && before.placementProblem('farm', p.x, p.z)?.startsWith('Too dry'));
    expect(spot).toBeTruthy();
    w.issue({ type: 'build', unitIds: ids(w, 0, 3), kind: 'farm', ...spot! });
    let ripe = false;
    let farm: Building | undefined;
    run(w, 80, () => {
      farm = [...w.buildings.values()].find((b) => b.kind === 'farm');
      ripe ||= farm?.crop?.stage === 'ripe';
    });
    expect(ripe).toBe(true);
    expect(w.isDry(farm!)).toBe(false);
    // Cut it off at the river, and everything behind the gap falls dry.
    const first = [...w.buildings.values()].find((b) => b.kind === 'canal' && b.x === row[0].x)!;
    w.issue({ type: 'demolish', id: first.id });
    w.step();
    expect(w.map.canals![end.z * w.map.size + end.x]).toBe(1);
    expect(w.isDry(farm!)).toBe(true);
  });

  it('stay dry without the river, never block the way, and survive saving', () => {
    const w = ready(4);
    const row = ditch(w);
    const blocked = w.map.blocked.slice();
    for (const t of row.slice(3)) w.raise('canal', t.x, t.z);
    expect(w.map.canals!.includes(2)).toBe(false);
    expect(w.joinsWater(row.slice(1, 3))).toBe(false);
    expect(w.joinsWater(row.slice(0, 1))).toBe(true);
    for (const t of row.slice(0, 3)) w.raise('canal', t.x, t.z);
    expect(w.map.canals!.filter((c) => c === 2).length).toBe(row.length);
    expect(w.map.blocked).toEqual(blocked);
    const again = World.load(JSON.parse(JSON.stringify(w.save())));
    expect(again.map.canals).toEqual(w.map.canals);
    expect(again.map.moist).toEqual(w.map.moist);
  });
});

describe('boat landings', () => {
  it('find a place in every village', () => {
    for (const site of [undefined, ...SITE_IDS]) expect(landing(new World(site ? LANDS[site].seed : 2600, 2, undefined, site)), site ?? 'valley').not.toBeNull();
  });

  it('are built by villagers, and leave the river as it was when torn down', () => {
    const w = ready(6);
    // Other cities build too, and that would change the land.
    w.rivals.cities = [];
    const land = w.map.blocked.slice();
    const water = w.waterMap.blocked.slice();
    w.issue({ type: 'build', unitIds: ids(w), kind: 'dock', ...landing(w)! });
    run(w, 60);
    const b = [...w.buildings.values()].find((o) => o.kind === 'dock')!;
    expect(b.progress).toBe(1);
    w.issue({ type: 'demolish', id: b.id });
    w.step();
    expect(w.map.blocked).toEqual(land);
    expect(w.waterMap.blocked).toEqual(water);
  });

  it('send out one fishing boat for each worker', () => {
    const w = ready(6);
    const b = dock(w);
    const { wood } = w.stock;
    for (let i = 0; i < 2; i++) {
      w.issue({ type: 'boat', id: b.id, kind: 'fishing' });
      run(w, BOATS.fishing.time + 1);
    }
    expect(wood - w.stock.wood).toBe(2 * BOATS.fishing.cost.wood!);
    expect(w.fleet.state.boats).toHaveLength(2);
    const fish = w.stock.fish;
    run(w, 30);
    expect(w.fleet.state.boats.every((o) => o.phase === 'moored')).toBe(true);
    w.issue({ type: 'work', unitIds: ids(w, 0, 1), target: 'building', id: b.id });
    const out = new Set<number>();
    run(w, 100, () => {
      for (const o of w.fleet.state.boats) {
        expect(w.waterMap.blocked[Math.floor(o.z) * w.map.size + Math.floor(o.x)]).toBe(0);
        if (o.phase !== 'moored') out.add(o.id);
      }
    });
    expect(out.size).toBe(1);
    expect(w.stock.fish).toBeGreaterThanOrEqual(fish + VOYAGE.fish);
  });

  it('build no more than they can hold, and only what can be paid', () => {
    const w = ready(4);
    const b = dock(w);
    for (let i = 0; i < 4; i++) {
      w.issue({ type: 'boat', id: b.id, kind: 'ship' });
      run(w, BOATS.ship.time + 1);
    }
    expect(b.ships).toBe(BOATS.ship.most);
    w.stock.wood = 10;
    w.issue({ type: 'boat', id: b.id, kind: 'fishing' });
    w.step();
    expect(b.hull ?? null).toBeNull();
  });
});

describe('trade partners', () => {
  const trip = (w: World, partner: PartnerName) => {
    const { bySea, wants: [give], gives: [get] } = PARTNERS[partner];
    const amount = w.fleet.room(partner, give);
    const gain = w.fleet.quote(partner, give, amount, get);
    const before = { ...w.stock };
    w.issue({ type: 'send', partner, give, amount, get });
    w.step();
    expect(w.fleet.state.voyages, partner).toHaveLength(1);
    expect(before[give] - w.stock[give]).toBe(amount);
    expect(w.fleet.problem(partner)).toBe(bySea ? 'ship' : 'cart');
    return { get, gain };
  };

  it('a ship sails off the map and brings back what was agreed', () => {
    const w = ready(4);
    ship(w, dock(w));
    const start = w.stock.gold;
    const { gain } = trip(w, 'dilmun');
    const seen = new Set<string>();
    const t = w.seconds;
    for (let i = 0; i < 260 && w.fleet.state.voyages.length; i++) {
      seen.add(w.fleet.state.voyages[0].phase);
      run(w, 1);
    }
    expect([...seen]).toEqual(['leaving', 'away', 'back']);
    expect(w.seconds - t).toBeLessThan(220);
    expect(w.stock.gold - start).toBe(gain);
    expect(w.fleet.trust('dilmun')).toBe(1);
    expect(w.progress.traded).toBeGreaterThan(20);
    expect(w.fleet.problem('dilmun')).toBeNull();
  });

  it('a cart leaves from the trading yard', () => {
    const w = ready(4);
    expect(w.fleet.problem('khetri')).toBe('cart');
    build(w, w.units, 'tradingYard', false);
    run(w, 40);
    const copper = w.stock.copper;
    const { gain } = trip(w, 'khetri');
    for (let i = 0; i < 260 && w.fleet.state.voyages.length; i++) run(w, 1);
    expect(w.stock.copper - copper).toBe(gain);
  });

  it('refuse what they do not want, too much, or before its time', () => {
    const w = ready(4);
    ship(w, dock(w));
    const tries = [['dilmun', 'clay', 5, 'gold'], ['dilmun', 'pottery', 500, 'gold'], ['dilmun', 'pottery', 5, 'copper'], ['dilmun', 'pottery', -5, 'gold'], ['dilmun', 'pottery', 2.5, 'gold']] as const;
    for (const [partner, give, amount, get] of tries) w.issue({ type: 'send', partner, give, amount, get });
    w.progress.state.age = 1;
    w.issue({ type: 'send', partner: 'dilmun', give: 'pottery', amount: 10, get: 'gold' });
    w.step();
    expect(w.fleet.state.voyages).toHaveLength(0);
    expect(w.fleet.problem('dilmun')).toBe('age');
  });

  it('friends pay more, and every partner pays more than the market', () => {
    const w = ready(2);
    for (const name of Object.keys(PARTNERS) as PartnerName[]) {
      const { wants, gives } = PARTNERS[name];
      for (const give of wants) for (const get of gives) {
        if (give === get) continue;
        const n = w.fleet.room(name, give);
        expect(w.fleet.quote(name, give, n, get) * MARKET.worth[get], `${name} ${give} ${get}`).toBeGreaterThan(w.quote(give, 'gold', n));
      }
    }
    const before = w.fleet.quote('dilmun', 'beads', 10, 'gold');
    w.fleet.state.trust.dilmun = 6;
    expect(w.fleet.quote('dilmun', 'beads', 10, 'gold')).toBeGreaterThan(before);
  });

  it('goods arrive even when the landing is gone, and trips survive saving', () => {
    const w = ready(4);
    const b = dock(w);
    ship(w, b);
    trip(w, 'magan');
    run(w, 20);
    const copy = World.load(JSON.parse(JSON.stringify(w.save())));
    run(w, 60);
    run(copy, 60);
    expect(JSON.stringify(copy.save())).toBe(JSON.stringify(w.save()));
    w.issue({ type: 'demolish', id: b.id });
    const copper = w.stock.copper;
    for (let i = 0; i < 200 && w.fleet.state.voyages.length; i++) run(w, 1);
    expect(w.stock.copper).toBeGreaterThan(copper);
  });
});

it('every new building can be paid for in the age it belongs to', () => {
  expect(BUILDINGS.dock.cost.bricks).toBeUndefined();
  expect(BUILDINGS.canal.cost.wood).toBe(1);
});
