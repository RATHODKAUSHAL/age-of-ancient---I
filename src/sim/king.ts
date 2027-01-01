import { ANIMALS, FIGHTERS, type KingWeapon, KING_WEAPONS, TICKS_PER_SECOND } from './defs';
import { isWalkable, tileAt } from './map';
import { findPath, type Point } from './pathfinding';
import type { Raider } from './raids';
import type { Animal } from './wildlife';
import { distanceTo, type Unit, type Walker, type World } from './world';

/** He is no villager: he needs no home or food, and has a number of his own that never changes. */
export const KING_ID = 900_001;

export interface KingState extends Walker {
  id: number;
  kind: 'king';
  hp: number;
  cooldown: number;
  weapon: KingWeapon;
  mounted: boolean;
  /** Where he looks, as an angle: 0 is south, a quarter turn is east. */
  facing: number;
  /** Tiles in a second. */
  speed: number;
  /** The player walks in his shoes. Until then he only watches, and nobody attacks him. */
  led: boolean;
  /** Ticks since the present blow began, and where it goes. From the saddle he can strike to the side. */
  blow: number | null;
  aim: number;
  /** Holds up his shield. */
  guard: boolean;
  /** Ticks until he can stand again after a defeat. */
  hurt: number;
  /** Soldiers go where he goes. */
  rally: boolean;
  /** Raiders and wild animals he has beaten. */
  foes: number;
  beasts: number;
  horse: Walker & { facing: number };
  carry: null;
  working: boolean;
  focus: Point | null;
}

export type KingOrder =
  | { act: 'lead' | 'rally' | 'guard'; on: boolean }
  /** A direction, at most 1 long. Zero stands still. */
  | { act: 'steer'; x: number; z: number; fast: boolean }
  | { act: 'strike'; facing: number }
  | { act: 'arm'; weapon: KingWeapon }
  | { act: 'mount' | 'whistle' | 'take' }
  /** He takes his place for a contest. */
  | { act: 'ready'; x: number; z: number; facing: number; mounted: boolean; weapon: KingWeapon };

/** Tiles in a second: on foot, running, at a trot and at a gallop. */
export const KING_PACE = { walk: 3, run: 5, trot: 6, gallop: 11.5 };
/** Seconds one blow lasts, and the share of it that has passed when it lands. */
export const BLOW = { long: 0.42, lands: 0.6 };
const MOUNT_REACH = 2.6;
const TAKE_REACH = 2.6;
const WHISTLE = 60;
/** A horse carries the weight of the blow. */
const CHARGE = 1.3;
/** What gets through a raised shield. */
const SHIELDED = 0.25;
/** Tigers and lions go for a king on foot who comes this close. */
const PROVOKED = 5;
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const walker = (p: Point): Walker => ({ x: p.x, z: p.z, prevX: p.x, prevZ: p.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0 });

/** The king of the village, whom the player can walk, ride and fight as. */
export class King {
  state!: KingState;
  /** For the renderer only: blows that hit something. */
  readonly hits: (Point & { fatal: boolean })[] = [];
  private go = { x: 0, z: 0, fast: false };

  constructor(private world: World) {}

  start(): void {
    const { x, z } = this.world.map.spawn;
    const at = this.freeNear({ x: x + 1.5, z: z + 1.5 }, 0.3);
    this.state = {
      ...walker(at), id: KING_ID, kind: 'king', hp: FIGHTERS.king.hp, cooldown: 0, weapon: 'sword', mounted: false, facing: 0.6, speed: 0, led: false, blow: null, aim: 0,
      guard: false, hurt: 0, rally: false, foes: 0, beasts: 0, horse: { ...walker(this.freeNear({ x: at.x + 2, z: at.z }, 0.4)), pace: 3.4, facing: 0.6 }, carry: null, working: false, focus: null,
    };
  }

  restore(s: KingState): void {
    this.state = { ...s, led: false, guard: false, blow: null, speed: 0, rally: false };
    for (const w of [this.state, this.state.horse]) w.closest ??= Infinity;
  }

  /** He comes from another land, on horseback, with what he carries. */
  arrive(from: Pick<KingState, 'weapon' | 'hp' | 'foes' | 'beasts'>): void {
    const { spawn } = this.world.map;
    // From the side where the land is most open.
    let [p, most] = [{ ...spawn }, -1] as [Point, number];
    for (let i = 0; i < 24; i++) {
      const way = (i / 24) * Math.PI * 2;
      const at = this.freeNear({ x: spawn.x + Math.sin(way) * 20, z: spawn.z + Math.cos(way) * 20 }, 0.4);
      let open = 0;
      for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) if (isWalkable(this.world.map, at.x + dx, at.z + dz)) open++;
      if (open > most) [p, most] = [at, open];
    }
    Object.assign(this.state, from, { mounted: true, facing: Math.atan2(spawn.x - p.x, spawn.z - p.z) });
    this.moveTo(p);
    Object.assign(this.state.horse, { x: p.x, z: p.z, prevX: p.x, prevZ: p.z, path: [] });
  }

  /** Whether enemies and wild animals have to reckon with him. */
  get stands(): boolean {
    return this.state.led && !this.state.hurt;
  }

  order(o: KingOrder): void {
    const { state: s, world } = this;
    if (o.act === 'lead') {
      s.led = o.on;
      s.guard = false;
      this.go = { x: 0, z: 0, fast: false };
      if (!o.on) this.dismiss();
      return;
    }
    if (!this.stands) return;
    switch (o.act) {
      case 'steer': {
        const long = Math.hypot(o.x, o.z);
        if (Number.isFinite(long)) this.go = long > 0.01 ? { x: o.x / Math.max(1, long), z: o.z / Math.max(1, long), fast: o.fast } : { x: 0, z: 0, fast: false };
        return;
      }
      case 'guard':
        s.guard = o.on && s.weapon !== 'bow';
        return;
      case 'arm':
        if (!(o.weapon in KING_WEAPONS) || s.blow !== null) return;
        s.weapon = o.weapon;
        if (o.weapon === 'bow') s.guard = false;
        return;
      case 'strike':
        if (s.cooldown || s.blow !== null || !Number.isFinite(o.facing)) return;
        s.aim = o.facing;
        if (!s.mounted) s.facing = o.facing;
        s.blow = 0;
        s.guard = false;
        s.cooldown = Math.round(KING_WEAPONS[s.weapon].every * TICKS_PER_SECOND);
        return;
      case 'mount':
        if (s.mounted) this.getOff();
        else if (gap(s, s.horse) < MOUNT_REACH) {
          s.mounted = true;
          Object.assign(s, { x: s.horse.x, z: s.horse.z, facing: s.horse.facing });
          world.follow(s.horse, null);
        }
        return;
      case 'ready': {
        if (![o.x, o.z, o.facing].every(Number.isFinite) || !(o.weapon in KING_WEAPONS)) return;
        const p = this.freeNear(o, 0.4);
        Object.assign(s, { mounted: o.mounted, weapon: o.weapon, facing: o.facing, speed: 0, blow: null, guard: false });
        this.moveTo(p);
        this.dismiss();
        const side = o.mounted ? p : this.freeNear({ x: p.x - Math.sin(o.facing) * 7 + Math.cos(o.facing) * 4, z: p.z - Math.cos(o.facing) * 7 - Math.sin(o.facing) * 4 }, 0.4);
        Object.assign(s.horse, { x: side.x, z: side.z, prevX: side.x, prevZ: side.z, facing: o.facing, path: [] });
        return;
      }
      case 'whistle':
        if (!s.mounted) this.callHorse();
        return;
      case 'take': {
        const a = this.carcass;
        if (!a) return;
        const meat = Math.round(a.amount);
        world.wildlife.animals.delete(a.id);
        world.receive({ meat });
        world.notify(`The king sends ${meat} meat home.`, 'good', a);
        return;
      }
      default:
        if (!o.on) this.dismiss();
        else {
          s.rally = world.units.some((u) => u.kind !== 'villager');
          if (s.rally) world.notify('Your soldiers follow the king.', 'info', s);
        }
    }
  }

  /** A dead animal within reach. */
  get carcass(): Animal | undefined {
    let best: Animal | undefined;
    for (const a of this.world.wildlife.animals.values()) if (a.dead && !a.swims && gap(a, this.state) < Math.min(TAKE_REACH, best ? gap(best, this.state) : Infinity)) best = a;
    return best;
  }

  step(): void {
    const { state: s, world } = this;
    s.prevX = s.x;
    s.prevZ = s.z;
    s.horse.prevX = s.horse.x;
    s.horse.prevZ = s.horse.z;
    // A new house may have been built where he stood.
    if (world.tick % 10 === 0 && !this.fits(s.x, s.z)) this.moveTo(this.freeNear(s, this.radius));
    if (s.cooldown) s.cooldown--;
    if (s.hurt && !--s.hurt) world.notify('The king is on his feet again.', 'info', s);
    if (s.hp < FIGHTERS.king.hp && world.tick % TICKS_PER_SECOND === 0) s.hp = Math.min(FIGHTERS.king.hp, s.hp + 1);
    if (s.blow !== null) {
      const lands = Math.round(BLOW.long * BLOW.lands * TICKS_PER_SECOND);
      if (++s.blow === lands) this.land();
      if (s.blow >= BLOW.long * TICKS_PER_SECOND) s.blow = null;
    }
    this.walk();
    this.leadHorse();
    if (s.led) {
      if (world.tick % TICKS_PER_SECOND === 5) this.provoke();
      if (s.rally) this.gather();
    }
  }

  // ---- Walking and riding ------------------------------------------------------

  private get radius(): number {
    return this.state.mounted ? 0.38 : 0.28;
  }

  private fits(x: number, z: number, r = this.radius): boolean {
    const { map } = this.world;
    return isWalkable(map, x - r, z - r) && isWalkable(map, x + r, z - r) && isWalkable(map, x - r, z + r) && isWalkable(map, x + r, z + r);
  }

  /** The middle of the nearest open tile, if he does not fit where he is. */
  private freeNear(p: Point, r: number): Point {
    if (this.fits(p.x, p.z, r)) return { x: p.x, z: p.z };
    const [cx, cz] = [Math.floor(p.x), Math.floor(p.z)];
    const { map } = this.world;
    const home = map.region[tileAt(map, map.spawn.x, map.spawn.z)];
    for (let ring = 0; ring < 60; ring++) {
      let best: Point | null = null;
      for (let z = cz - ring; z <= cz + ring; z++) {
        for (let x = cx - ring; x <= cx + ring; x += Math.abs(z - cz) === ring || !ring ? 1 : ring * 2) {
          const at = { x: x + 0.5, z: z + 0.5 };
          const tile = tileAt(map, at.x, at.z);
          if (tile < 0 || map.blocked[tile] || (home && map.region[tile] !== home)) continue;
          if (!best || gap(at, p) < gap(best, p)) best = at;
        }
      }
      if (best) return best;
    }
    return { ...map.spawn };
  }

  /** Puts him somewhere else at once. */
  private moveTo(p: Point): void {
    Object.assign(this.state, { x: p.x, z: p.z, prevX: p.x, prevZ: p.z });
  }

  private walk(): void {
    const { state: s, go } = this;
    const pull = this.stands ? Math.hypot(go.x, go.z) : 0;
    let wanted = pull * (s.mounted ? (go.fast ? KING_PACE.gallop : KING_PACE.trot) : go.fast ? KING_PACE.run : KING_PACE.walk);
    if (!s.mounted && (s.blow !== null || s.guard)) wanted *= 0.35;
    // A horse needs a moment to get going, and to stop.
    s.speed += (wanted - s.speed) * (s.mounted ? (wanted > s.speed ? 0.09 : 0.16) : 0.45);
    if (s.speed < 0.05 && !wanted) s.speed = 0;
    if (pull) {
      const to = Math.atan2(go.x, go.z);
      const turn = Math.atan2(Math.sin(to - s.facing), Math.cos(to - s.facing));
      // At a gallop it turns in a wide bend. In the middle of a blow he keeps looking at his enemy.
      const most = s.mounted ? 0.3 - 0.14 * Math.min(1, s.speed / KING_PACE.gallop) : 0.7;
      if (s.mounted || (s.blow === null && !s.guard)) s.facing += Math.max(-most, Math.min(most, turn));
    }
    let x = Math.sin(s.facing);
    let z = Math.cos(s.facing);
    if (!s.mounted && pull) [x, z] = [go.x / pull, go.z / pull];
    const long = s.speed / TICKS_PER_SECOND;
    const steps = Math.ceil(long / 0.2);
    const from = { x: s.x, z: s.z };
    for (let i = 0; i < steps; i++) {
      const [dx, dz] = [(x * long) / steps, (z * long) / steps];
      // Along a wall he slides instead of stopping.
      if (this.fits(s.x + dx, s.z + dz)) {
        s.x += dx;
        s.z += dz;
      } else if (this.fits(s.x + dx, s.z)) s.x += dx;
      else if (this.fits(s.x, s.z + dz)) s.z += dz;
      else break;
    }
    if (long && gap(from, s) < long * 0.2) s.speed *= 0.5;
    // The figures of the renderer walk while there is somewhere to go.
    s.path = s.speed > 0.3 ? [{ x: s.x + x * 2, z: s.z + z * 2 }] : [];
  }

  private getOff(): void {
    const { state: s } = this;
    s.mounted = false;
    s.speed = 0;
    // He stands beside it, on whichever side there is room, or else in front of it or behind it.
    const side = [0.9, 1.4, 2].flatMap((far) => [1, 3, 0.4, -0.4, 1.6, 2.4, 0, 2].map((k) => {
      const way = s.facing + (k * Math.PI) / 2;
      return { x: s.horse.x + Math.sin(way) * far, z: s.horse.z + Math.cos(way) * far };
    })).find((p) => this.fits(p.x, p.z));
    if (side) Object.assign(s, side);
  }

  private leadHorse(): void {
    const { state: s, world } = this;
    const { horse: h } = s;
    if (s.mounted) {
      Object.assign(h, { x: s.x, z: s.z, facing: s.facing });
      return;
    }
    if (h.path.length) {
      world.advance(h);
      const [next] = h.path;
      if (next && gap(next, h) > 0.05) h.facing = Math.atan2(next.x - h.x, next.z - h.z);
      if (gap(h, s) < 1.8) world.follow(h, null);
    } else if (world.tick % 10 === 0 && !this.fits(h.x, h.z, 0.28)) {
      const p = this.freeNear(h, 0.28);
      Object.assign(h, { x: p.x, z: p.z, prevX: p.x, prevZ: p.z });
    }
  }

  /** It never stays behind: from far away it is brought to somewhere near him. */
  private callHorse(): void {
    const { state: s, world } = this;
    const { horse: h } = s;
    if (gap(h, s) < 1.8) return;
    let path = gap(h, s) < WHISTLE ? findPath(world.map, h, s) : null;
    if (!path) {
      const p = this.freeNear({ x: s.x - Math.sin(s.facing) * 9, z: s.z - Math.cos(s.facing) * 9 }, 0.4);
      Object.assign(h, { x: p.x, z: p.z, prevX: p.x, prevZ: p.z });
      path = findPath(world.map, h, s);
    }
    world.follow(h, path);
  }

  // ---- Fighting ------------------------------------------------------------------

  /** The blow reaches whoever stands in front of him. */
  private land(): void {
    const { state: s, world } = this;
    const w = KING_WEAPONS[s.weapon];
    const far = w.shoots;
    const range = w.range + (s.mounted && !far ? 0.5 : 0);
    const aside = (p: Point) => between(Math.atan2(p.x - s.x, p.z - s.z), s.aim);
    const seen = (p: Point) => gap(p, s) <= range && (gap(p, s) < 0.6 || aside(p) <= w.arc);
    // An arrow goes to whoever is closest to where he aims, anything else to whoever stands closest.
    const order = (p: Point) => (far ? aside(p) * 20 + gap(p, s) * 0.2 : gap(p, s));
    const targets: (Raider | Animal)[] = [
      ...world.raids.state.raiders.filter((r) => r.hp > 0 && seen(r)),
      ...[...world.wildlife.animals.values()].filter((a) => !a.dead && !a.swims && seen(a)),
    ].sort((a, b) => order(a) - order(b)).slice(0, w.sweeps ? 4 : 1);
    if (far) {
      const to = targets[0] ?? { x: s.x + Math.sin(s.aim) * range * 0.8, z: s.z + Math.cos(s.aim) * range * 0.8 };
      world.raids.shots.push({ from: { x: s.x, z: s.z }, to: { x: to.x, z: to.z }, high: false });
    }
    const damage = w.damage * (s.mounted && !far ? CHARGE : 1);
    for (const t of targets) {
      const at = { x: t.x, z: t.z };
      if ('goal' in t) {
        world.raids.hurt(t, damage);
        if (t.hp <= 0) s.foes++;
      } else {
        world.wildlife.wound(t, damage, KING_ID);
        if (t.dead) s.beasts++;
      }
      this.hits.push({ ...at, fatal: t.hp <= 0 });
    }
    if (this.hits.length > 40) this.hits.length = 0;
  }

  /** Somebody strikes him. A raised shield stops most of what comes from in front. */
  hurt(damage: number, from: Point): void {
    const { state: s, world } = this;
    if (!this.stands) return;
    const covered = s.guard && between(Math.atan2(from.x - s.x, from.z - s.z), s.facing) < 1.2;
    s.hp -= damage * (covered ? SHIELDED : 1);
    if (s.hp > 0) return;
    world.notify('The king is badly wounded. His people carry him home.', 'bad', s);
    const { x, z } = world.map.spawn;
    this.dismiss();
    this.go = { x: 0, z: 0, fast: false };
    Object.assign(s, { hp: Math.round(FIGHTERS.king.hp * 0.4), hurt: 5 * TICKS_PER_SECOND, mounted: false, blow: null, guard: false, speed: 0, path: [] });
    this.moveTo(this.freeNear({ x: x + 1.5, z: z + 1.5 }, 0.28));
    const p = this.freeNear({ x: s.x + 2, z: s.z }, 0.4);
    Object.assign(s.horse, { x: p.x, z: p.z, prevX: p.x, prevZ: p.z, path: [] });
  }

  /** Hunters do not wait to be struck by somebody on foot. */
  private provoke(): void {
    if (!this.stands || this.state.mounted) return;
    for (const a of this.world.wildlife.animals.values()) if (!a.dead && !a.swims && a.angry === null && ANIMALS[a.kind].hunts && gap(a, this.state) < PROVOKED) a.angry = KING_ID;
  }

  // ---- Leading -------------------------------------------------------------------

  /** Soldiers who follow him. */
  get followers(): number {
    return this.state.rally ? this.world.units.filter((u) => this.follows(u)).length : 0;
  }

  private follows(u: Unit): boolean {
    return u.kind !== 'villager' && !u.hold && !u.patrol;
  }

  private dismiss(): void {
    this.state.rally = false;
  }

  /** Once a second every soldier sees to it that he is near the king, and takes on whoever comes close. */
  private gather(): void {
    const { state: s, world } = this;
    for (const u of world.units) {
      if (!this.follows(u) || (world.tick + u.id * 7) % TICKS_PER_SECOND) continue;
      u.post = { x: s.x, z: s.z };
      if (u.task.type === 'attack' || u.task.type === 'hunt') continue;
      const foe = world.raids.nearestRaider(s, 9);
      if (foe) {
        world.setTask(u, { type: 'attack', id: foe.id, auto: true });
        continue;
      }
      const away = gap(u, s);
      const end = u.path.at(-1);
      // Long ways take long to find, so those far behind look for a new one less often.
      if (away < 4 || (end && gap(end, s) < Math.max(3, away * 0.25))) continue;
      const spots = world.spotsAround(s, 24, world.map);
      const spot = spots[8 + (u.id % 16)] ?? spots.at(-1);
      const path = spot && findPath(world.map, u, spot);
      if (!path) continue;
      world.setTask(u, { type: 'move' });
      u.spot = tileAt(world.map, spot.x, spot.z);
      world.follow(u, path);
    }
  }

  /** A new king takes his place, young and healthy. */
  renew(): void {
    this.state.hp = FIGHTERS.king.hp;
    this.state.hurt = 0;
  }

  /** What stands in front of him: a building, or something to gather. */
  ahead(): { type: 'building' | 'node'; id: number } | null {
    const { state: s, world } = this;
    const at = { x: s.x + Math.sin(s.facing) * 1.1, z: s.z + Math.cos(s.facing) * 1.1 };
    let best: { type: 'building' | 'node'; id: number } | null = null;
    let least = 1.3;
    for (const b of world.buildings.values()) {
      const d = distanceTo(b, at.x, at.z);
      if (d < least) [best, least] = [{ type: 'building', id: b.id }, d];
    }
    for (const [, nodes] of world.plotsNear(at.x, at.z, 2)) {
      for (const n of nodes) {
        const d = Math.hypot(n.x + 0.5 - at.x, n.z + 0.5 - at.z) - 0.5;
        if (d < least) [best, least] = [{ type: 'node', id: n.id }, d];
      }
    }
    return best;
  }
}
