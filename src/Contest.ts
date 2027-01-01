import * as THREE from 'three';
import type { Sound } from './audio/Sound';
import { Builder, type Materials } from './render/buildingModels';
import { pillar } from './render/courtModels';
import type { CameraRig } from './render/CameraRig';
import type { Ground } from './render/scenery';
import type { Cost } from './sim/defs';
import { type Contest as Kind, prizeOf } from './sim/games';
import { isWalkable, tileAt } from './sim/map';
import { findPath, hasClearLine, type Point } from './sim/pathfinding';
import { LIFE } from './sim/people';
import type { World } from './sim/world';
import { useHud } from './ui/store';

/** What the page shows while the king takes part in a contest. */
export interface ContestNote {
  kind: Kind;
  phase: 'ready' | 'run' | 'over';
  /** Seconds until it begins. */
  count: number;
  text: string;
  /** Race: the place now, and which way the next gate lies, as an angle from straight ahead to the right. */
  place?: number;
  turn?: number;
  /** Archery: points so far, arrows left, and the wind, below 0 from the right. */
  hits?: number[];
  arrows?: number;
  wind?: number;
  /** Wrestling: from -1, he lies in the dust, to 1, the other does. */
  tug?: number;
  foe?: string;
  /** The words after an arrow or a grip. */
  cheer?: string;
  result?: { place: number; table: { name: string; score: string; you: boolean }[]; prize: Cost };
}

interface Helpers {
  world: World;
  rig: CameraRig;
  ground: Ground;
  sound: Sound;
  materials: Materials;
}

const RIVALS = ['Vasu of Harappa', 'Agni of Lothal', 'Chitra of Kalibangan', 'Dhruva of Banawali', 'Indra of Rakhigarhi', 'Karna of Dholavira'];
/** The people who stand around are only drawn. */
const CROWD = 960_000;
const LAPS = 2;
const ARROWS = 6;
const LANE = 11;
const LIMIT = 150;
/** Three opponents: how fast the mark runs, how wide the field is, and how hard they push. */
const WRESTLERS = [{ speed: 2.3, field: 0.27, push: 0.03 }, { speed: 3, field: 0.21, push: 0.045 }, { speed: 3.9, field: 0.165, push: 0.06 }];
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const placeName = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1];

/** A figure for the view of people. */
const figure = (id: number, at: Point, more: object = {}) => ({
  id: CROWD + id, kind: 'villager' as const, x: at.x, z: at.z, prevX: at.x, prevZ: at.z, path: [] as Point[], repaths: 0, nextRepathTick: 0, closest: 0, stalled: 0,
  hp: 30, working: false, focus: null as Point | null, carry: null, ...more,
});

/** One contest of the festival games, from the first breath to the prize. The world only hears of the result. */
export class Contest {
  readonly group = new THREE.Group();
  /** The king stands where he is. */
  hold = true;
  over = false;
  private phase: ContestNote['phase'] = 'ready';
  private clock = -3.2;
  private told = 4;
  private hud = 0;
  private names: string[];
  private crowd: ReturnType<typeof figure>[] = [];
  private cheer = { text: '', until: 0 };
  private result: ContestNote['result'];
  // Race
  private gates: Point[] = [];
  private way: { points: Point[]; at: number[]; long: number } = { points: [], at: [], long: 1 };
  private passed = 0;
  private riders: { at: number; pace: number; lane: number; finish: number; figure: ReturnType<typeof figure> }[] = [];
  private beam: THREE.Mesh | null = null;
  // Archery
  private stand: Point = { x: 0, z: 0 };
  private target: THREE.Group | null = null;
  private middle: Point = { x: 0, z: 0 };
  private side: Point = { x: 1, z: 0 };
  private hits: number[] = [];
  private wind = 0;
  private rest = 0;
  // Wrestling
  private foe = 0;
  private tug = 0;
  /** The mark and the bright field, from 0 to 1. The page reads them for every picture. */
  readonly bar = { mark: 0, from: 0.3, wide: 0.25 };
  private wrestler = figure(50, { x: 0, z: 0 });

  constructor(readonly kind: Kind, private use: Helpers) {
    const { world } = use;
    const first = Math.floor(Math.random() * RIVALS.length);
    this.names = [0, 1, 2].map((i) => RIVALS[(first + i) % RIVALS.length]);
    world.issue({ type: 'games', act: 'start', contest: kind });
    if (kind === 'race') this.laySteeds();
    else if (kind === 'archery') this.setTarget();
    else this.drawRing();
  }

  /** False when the land around has no room for it. */
  get fits(): boolean {
    return this.kind !== 'race' || this.gates.length >= 4;
  }

  get won(): boolean {
    return this.result?.place === 1;
  }

  get ended(): boolean {
    return this.phase === 'over';
  }

  // ---- Getting ready ------------------------------------------------------------------

  private ready(at: Point, facing: number, mounted: boolean) {
    const { world, rig } = this.use;
    world.issue({ type: 'king', act: 'ready', x: at.x, z: at.z, facing, mounted, weapon: this.kind === 'archery' ? 'bow' : 'sword' });
    if (rig.eye) Object.assign(rig.eye, { yaw: facing + (this.kind === 'wrestling' ? 0.95 : 0), pitch: this.kind === 'wrestling' ? 0.28 : 0.14, wanted: this.kind === 'archery' ? 3.2 : this.kind === 'race' ? 6 : 4.4 });
  }

  private walkable(p: Point, room = 0): boolean {
    const { map } = this.use.world;
    for (let dx = -room; dx <= room; dx++) for (let dz = -room; dz <= room; dz++) if (!isWalkable(map, p.x + dx, p.z + dz)) return false;
    const { spawn } = map;
    return map.region[tileAt(map, p.x, p.z)] === map.region[tileAt(map, spawn.x, spawn.z)];
  }

  /** Gates in a wide ring around the village, as far as the land allows. */
  private laySteeds() {
    const { world } = this.use;
    const { map } = world;
    const { spawn } = map;
    const legs: Point[][] = [];
    const ways = 8;
    for (let i = 0; i < ways; i++) {
      const a = (i / ways) * Math.PI * 2;
      for (let r = 27; r > 9; r -= 1.5) {
        const p = { x: Math.floor(spawn.x + Math.sin(a) * r) + 0.5, z: Math.floor(spawn.z + Math.cos(a) * r) + 0.5 };
        if (!this.walkable(p, 1)) continue;
        const last = this.gates.at(-1);
        const leg = last ? findPath(map, last, p) : [];
        if (!leg || (last && lengthOf([last, ...leg]) > gap(last, p) * 1.9 + 6)) continue;
        if (last) legs.push(leg);
        this.gates.push(p);
        break;
      }
    }
    // It begins where there is an open view behind the riders.
    const clear = this.gates.map((g, i) => {
      const next = this.gates[(i + 1) % this.gates.length];
      const far = Math.max(1, gap(g, next));
      let n = 0;
      while (n < 9 && this.walkable({ x: g.x - ((next.x - g.x) / far) * (n + 1), z: g.z - ((next.z - g.z) / far) * (n + 1) }, 1)) n++;
      return n;
    });
    const begin = clear.indexOf(Math.max(...clear));
    const [home] = this.gates;
    const last = this.gates.at(-1);
    const close = last && last !== home ? findPath(map, last, home) : null;
    if (!close) this.gates = [];
    if (this.gates.length < 4) return;
    legs.push(close!);
    const around = <T,>(list: T[]) => [...list.slice(begin), ...list.slice(0, begin)];
    this.gates = around(this.gates);
    const [start] = this.gates;
    const points = [start, ...around(legs).flat()];
    const at = [0];
    for (let i = 1; i < points.length; i++) at.push(at[i - 1] + gap(points[i - 1], points[i]));
    this.way = { points, at, long: at.at(-1)! };
    const out = this.at(4);
    const facing = Math.atan2(out.x - start.x, out.z - start.z);
    const back = { x: start.x - Math.sin(facing) * 1.4, z: start.z - Math.cos(facing) * 1.4 };
    this.ready(this.walkable(back) ? back : start, facing, true);
    const better = Math.min(1.3, world.games.state.wins * 0.12);
    this.riders = [6.9, 7.7, 8.5].map((pace, i) => ({ at: 0, pace: pace + better, lane: (i - 1) * 1.15 + (i === 1 ? -2 : 0), finish: 0, figure: figure(i, start, { kind: 'horseman', hp: 60 }) }));
    this.raiseGates();
    this.gather(start, facing, 9, 4);
  }

  private raiseGates() {
    const { materials, ground } = this.use;
    const b = new Builder();
    for (const s of [-1, 1]) {
      pillar(b, s * 1.9, 0, 0, 2.7, 0.08);
      b.banner(s * 1.9, 2.5, 0, 0.9, s < 0 ? '#b8322a' : '#2f7f88');
    }
    b.box('planks', 4.2, 0.1, 0.14, 0, 2.62, 0);
    b.drape('#b8322a', 1.1, 0.5, -1.2, 2.62, 0.02);
    b.drape('#d9a94a', 1.1, 0.42, 0, 2.62, 0.02);
    b.drape('#b8322a', 1.1, 0.5, 1.2, 2.62, 0.02);
    const model = b.group(materials, 0, 0);
    this.gates.forEach((g, i) => {
      const s = this.along(i);
      const [p, q] = [this.at(s - 2), this.at(s + 2)];
      const gate = i ? model.clone() : model;
      gate.position.set(g.x, ground.heightAt(g.x, g.z), g.z);
      gate.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
      this.group.add(gate);
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 5, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#ffcf5a', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    this.group.add(this.beam);
  }

  /** How far along the way a gate lies. */
  private along(gate: number): number {
    const g = this.gates[gate];
    let [best, least] = [0, Infinity];
    // The way passes through each gate once, in order, so the first exact match is the right one.
    this.way.points.forEach((p, i) => {
      const d = gap(p, g);
      if (d < least - 0.01) [best, least] = [this.way.at[i], d];
    });
    return best;
  }

  /** The point so many tiles along the way, lap after lap. */
  private at(s: number): Point {
    const { points, at, long } = this.way;
    const t = ((s % long) + long) % long;
    let i = 1;
    while (i < at.length - 1 && at[i] < t) i++;
    const k = (t - at[i - 1]) / Math.max(0.001, at[i] - at[i - 1]);
    return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * k, z: points[i - 1].z + (points[i].z - points[i - 1].z) * k };
  }

  private setTarget() {
    const { world, materials } = this.use;
    const { map } = world;
    const { spawn } = map;
    let facing = 0;
    let found = false;
    search: for (let r = 5; r < 24; r += 2) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = { x: spawn.x + Math.sin(a) * r, z: spawn.z + Math.cos(a) * r };
      if (!this.walkable(p, 1)) continue;
      for (let k = 0; k < 12; k++) {
        const to = (k / 12) * Math.PI * 2;
        const [dx, dz] = [Math.sin(to), Math.cos(to)];
        const end = (side: number) => ({ x: p.x + dx * (LANE + 0.6) + dz * side, z: p.z + dz * (LANE + 0.6) - dx * side });
        if (![-2.6, 0, 2.6].every((s) => this.walkable(end(s)) && hasClearLine(map, p, end(s)))) continue;
        [this.stand, facing, found] = [p, to, true];
        break search;
      }
    }
    if (!found) this.stand = { x: spawn.x, z: spawn.z + 3 };
    const [dx, dz] = [Math.sin(facing), Math.cos(facing)];
    this.middle = { x: this.stand.x + dx * LANE, z: this.stand.z + dz * LANE };
    // To the right, as he sees it.
    this.side = { x: -dz, z: dx };
    const b = new Builder();
    for (const s of [-1, 1]) b.post(s * 0.5, -0.3, -0.12, 1.5, 0.045);
    b.box('planks', 1.5, 0.08, 0.3, 0, 0.02, -0.1);
    const disc = (r: number, z: number, color: string) => b.color(color, new THREE.CylinderGeometry(r, r, 0.05, 32).rotateX(Math.PI / 2).translate(0, 1.25, z));
    b.color('#b8935a', new THREE.CylinderGeometry(0.74, 0.7, 0.24, 32).rotateX(Math.PI / 2).translate(0, 1.25, -0.14));
    ['#e6d5ab', '#26333f', '#a5402a', '#e0b04a'].forEach((c, i) => disc([0.66, 0.48, 0.31, 0.14][i], i * 0.012, c));
    this.target = b.group(materials, 0, 0);
    this.target.rotation.y = facing + Math.PI;
    this.group.add(this.target);
    this.slide(0);
    this.ready(this.stand, facing, false);
    this.gather(this.stand, facing, 5, 4);
    this.wind = this.breeze();
  }

  private breeze = () => Math.round((Math.random() * 2 - 1) * (this.hits.length ? 3 : 1.4));

  /** Where the target is now, from left to right. */
  private sway = 0;
  private slide(t: number) {
    this.sway = Math.sin(t * (0.55 + this.hits.length * 0.12)) * Math.min(2.3, 0.7 + this.hits.length * 0.35);
    const [x, z] = [this.middle.x + this.side.x * this.sway, this.middle.z + this.side.z * this.sway];
    this.target?.position.set(x, this.use.ground.heightAt(x, z), z);
  }

  private drawRing() {
    const { world, ground } = this.use;
    const { spawn } = world.map;
    let at: Point = { x: spawn.x, z: spawn.z + 2 };
    search: for (let r = 2; r < 20; r += 1.5) for (let i = 0; i < 16; i++) {
      const p = { x: spawn.x + Math.sin(i * 0.393) * r, z: spawn.z + Math.cos(i * 0.393) * r };
      if (!this.walkable(p, 2)) continue;
      at = p;
      break search;
    }
    this.stand = at;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.5, 2.72, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e9d9b0', transparent: true, opacity: 0.75, depthWrite: false }));
    ring.position.set(at.x, ground.heightAt(at.x, at.z) + 0.05, at.z);
    this.group.add(ring);
    this.ready({ x: at.x, z: at.z - 0.42 }, 0, false);
    this.gather(at, 0, 14, 3.4, true);
    this.field();
    this.place();
  }

  /** People who came to see it: in a ring, or in two rows beside a way. */
  private gather(at: Point, facing: number, n: number, far: number, ring = false) {
    for (let i = 0; i < n; i++) {
      const a = ring ? (i / n) * Math.PI * 2 : 0;
      const s = i % 2 ? 1 : -1;
      const along = (Math.floor(i / 2) - n / 5) * 0.95;
      const p = ring ? { x: at.x + Math.sin(a) * far, z: at.z + Math.cos(a) * far }
        : { x: at.x + Math.sin(facing) * along + Math.cos(facing) * s * far * 0.85, z: at.z + Math.cos(facing) * along - Math.sin(facing) * s * far * 0.85 };
      if (this.walkable(p)) this.crowd.push(figure(100 + i, p, { working: true, focus: at, task: { type: 'feast', id: 0 }, years: i % 7 === 5 ? LIFE.grown - 5 : undefined }));
    }
  }

  // ---- The contest ----------------------------------------------------------------------

  /** The button to strike was pressed. */
  strike() {
    if (this.phase !== 'run') return;
    if (this.kind === 'archery') this.shoot();
    if (this.kind === 'wrestling') this.grab();
  }

  update(dt: number) {
    if (this.over) return;
    if (dt) {
      this.clock += dt;
      if (this.phase === 'ready') this.count();
      else if (this.phase === 'run') {
        if (this.kind === 'race') this.race(dt);
        else if (this.kind === 'archery') this.aim(dt);
        else this.wrestle(dt);
      }
    }
    this.hud -= dt;
    if (this.hud > 0) return;
    this.hud = 0.08;
    useHud.setState({ contest: this.note() });
  }

  private count() {
    const left = Math.ceil(-this.clock);
    if (left < this.told && left >= 0) {
      this.told = left;
      this.use.sound.play(left ? 'drum' : 'horn');
    }
    if (this.clock < 0) return;
    this.phase = 'run';
    this.clock = 0;
    this.hold = this.kind !== 'race';
  }

  private race(dt: number) {
    const { world, sound, ground } = this.use;
    const { state: king } = world.king;
    const next = this.gates[(this.passed + 1) % this.gates.length];
    const all = this.gates.length * LAPS;
    if (gap(king, next) < 3.1) {
      this.passed++;
      sound.play(this.passed % this.gates.length ? 'coins' : 'clap');
      if (this.passed === all - this.gates.length) this.say('The last lap!');
    }
    const light = this.gates[(this.passed + 1) % this.gates.length];
    this.beam!.position.set(light.x, ground.heightAt(light.x, light.z) + 2.3, light.z);
    (this.beam!.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(this.clock * 5) * 0.05;
    const end = this.way.long * LAPS;
    this.riders.forEach((r, i) => {
      if (!r.finish) {
        // They get going slowly, and no two laps are alike.
        r.at += r.pace * Math.min(1, 0.25 + this.clock * 0.5) * (1 + Math.sin(this.clock * 0.7 + i * 2.1) * 0.09) * dt;
        if (r.at >= end) {
          r.finish = this.clock;
          if (!this.riders.some((o) => o !== r && o.finish)) sound.play('horn');
        }
      } else r.at += Math.max(0, r.pace - (this.clock - r.finish) * 4) * dt;
      const [p, q] = [this.at(r.at), this.at(r.at + 1.6)];
      const turn = Math.atan2(q.x - p.x, q.z - p.z);
      const lane = r.lane * Math.max(0.3, 1 - r.at / 30);
      const f = r.figure;
      f.x = f.prevX = p.x + Math.cos(turn) * lane;
      f.z = f.prevZ = p.z - Math.sin(turn) * lane;
      f.path = [{ x: f.x + Math.sin(turn) * 3, z: f.z + Math.cos(turn) * 3 }];
    });
    if (this.passed >= all || this.clock > LIMIT) this.cross(this.passed >= all);
  }

  private cross(finished: boolean) {
    const end = this.way.long * LAPS;
    const time = this.clock;
    const rows = this.riders.map((r, i) => ({ name: this.names[i], time: r.finish || time + Math.max(0.4, (end - r.at) / r.pace), you: false }));
    rows.push({ name: 'You', time: finished ? time : Infinity, you: true });
    rows.sort((a, b) => a.time - b.time);
    const words = (t: number) => (Number.isFinite(t) ? `${t.toFixed(1)} s` : 'Lost the way');
    this.finish(rows.findIndex((r) => r.you) + 1, Math.round(time * 10) / 10, rows.map((r) => ({ name: r.name, score: words(r.time), you: r.you })));
  }

  private aim(dt: number) {
    this.slide(this.clock);
    this.rest = Math.max(0, this.rest - dt);
    if (this.hits.length >= ARROWS && !this.rest) {
      const own = this.hits.reduce((a, b) => a + b, 0);
      const good = Math.min(8, this.use.world.games.state.wins);
      this.rank(own, this.names.map((_, i) => Math.round(24 + good + i * 6 + Math.random() * 9)), 'points');
    }
  }

  private shoot() {
    if (this.rest || this.hits.length >= ARROWS) return;
    const { rig, world, sound, ground } = this.use;
    const from = rig.camera.position.clone();
    const way = rig.camera.getWorldDirection(new THREE.Vector3());
    const normal = new THREE.Vector3(this.middle.x - this.stand.x, 0, this.middle.z - this.stand.z).normalize();
    const heart = this.target!.position.clone().add(new THREE.Vector3(0, 1.25, 0));
    const t = heart.clone().sub(from).dot(normal) / Math.max(0.05, way.dot(normal));
    const hit = from.addScaledVector(way, t);
    hit.x += this.side.x * this.wind * 0.1;
    hit.z += this.side.z * this.wind * 0.1;
    const off = way.dot(normal) > 0.3 ? hit.distanceTo(heart) : 9;
    const points = off < 0.15 ? 10 : off < 0.32 ? 8 : off < 0.49 ? 6 : off < 0.72 ? 4 : 0;
    this.hits.push(points);
    world.issue({ type: 'king', act: 'strike', facing: Math.atan2(normal.x, normal.z) });
    sound.play('throw');
    setTimeout(() => !this.over && sound.play(points ? 'chop' : 'rustle'), 260);
    this.say(['Missed', '', '', '', 'Hit', '', 'Good', '', 'Very good', '', 'In the gold!'][points]);
    if (points || off < 3) {
      // The arrow sticks where it came in: in the target, or in the earth behind it.
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 5).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#4a2f1c' }));
      if (points) {
        this.target!.add(shaft);
        this.target!.worldToLocal(shaft.position.copy(hit));
        shaft.position.z = 0.2;
      } else {
        const [x, z] = [hit.x + normal.x * 1.5, hit.z + normal.z * 1.5];
        shaft.position.set(x, ground.heightAt(x, z) + 0.16, z);
        shaft.rotation.set(-0.6, Math.atan2(normal.x, normal.z) + Math.PI, 0, 'YXZ');
        this.group.add(shaft);
      }
    }
    this.rest = 1.15;
    this.wind = this.breeze();
  }

  private field() {
    const { field } = WRESTLERS[this.foe];
    this.bar.wide = field;
    this.bar.from = 0.06 + Math.random() * (0.88 - field);
  }

  private wrestle(dt: number) {
    const w = WRESTLERS[this.foe];
    this.rest = Math.max(0, this.rest - dt);
    if (this.rest) return;
    this.bar.mark = 0.5 + 0.5 * Math.sin(this.clock * w.speed);
    this.tug -= w.push * dt;
    if (this.tug <= -1) this.close(this.foe);
    this.place();
  }

  private grab() {
    if (this.rest) return;
    const { sound } = this.use;
    const { mark, from, wide } = this.bar;
    const good = mark >= from && mark <= from + wide;
    const best = good && Math.abs(mark - from - wide / 2) < wide * 0.18;
    this.tug = THREE.MathUtils.clamp(this.tug + (best ? 0.42 : good ? 0.27 : -0.24), -1, 1);
    sound.play(good ? 'dig' : 'rustle');
    this.say(best ? 'What a grip!' : good ? 'Good' : 'He slips away');
    this.field();
    if (this.tug <= -1) this.close(this.foe);
    else if (this.tug >= 1) {
      sound.play('fall');
      sound.play('clap');
      this.foe++;
      if (this.foe >= WRESTLERS.length) this.close(this.foe);
      else {
        this.say(`${this.names[this.foe - 1].split(' ')[0]} lies in the dust!`);
        this.tug = 0;
        this.rest = 2;
        this.clock = 0;
        this.field();
      }
    }
    this.place();
  }

  /** The two push each other about, and whoever is stronger gains ground. */
  private place() {
    const at = { x: this.stand.x + Math.sin(this.clock * 3.1) * 0.03, z: this.stand.z + 0.28 + Math.max(0, this.tug) * 0.5 + (this.rest ? 1.4 : 0) };
    Object.assign(this.wrestler, { id: CROWD + 50 + this.foe, x: at.x, z: at.z, prevX: at.x, prevZ: at.z, working: this.phase === 'run' && !this.rest, focus: this.stand, gaze: Math.PI, grapples: true, woman: false });
  }

  private close(beaten: number) {
    // Whoever beats all three is first; each one left standing is ahead of him.
    const place = WRESTLERS.length + 1 - beaten;
    const rows = this.names.map((name, i) => ({ name, score: i < beaten ? 'Thrown' : 'Still standing', you: false })).reverse();
    rows.splice(place - 1, 0, { name: 'You', score: `${beaten} thrown`, you: true });
    this.finish(place, beaten, rows);
  }

  private rank(own: number, others: number[], unit: string) {
    const rows = [{ name: 'You', points: own, you: true }, ...others.map((points, i) => ({ name: this.names[i], points, you: false }))].sort((a, b) => b.points - a.points || Number(b.you) - Number(a.you));
    this.finish(rows.findIndex((r) => r.you) + 1, own, rows.map((r) => ({ name: r.name, score: `${r.points} ${unit}`, you: r.you })));
  }

  private finish(place: number, score: number, table: { name: string; score: string; you: boolean }[]) {
    const { world, sound } = this.use;
    this.phase = 'over';
    this.hold = true;
    if (this.beam) this.beam.visible = false;
    this.result = { place, table, prize: prizeOf(world, place) };
    world.issue({ type: 'games', act: 'result', contest: this.kind, place, score });
    sound.play(place === 1 ? 'good' : 'clap');
    if (place === 1) sound.play('horn');
    useHud.setState({ contest: this.note() });
  }

  private say(text: string) {
    this.cheer = { text, until: performance.now() + 1500 };
  }

  // ---- For the picture and the page --------------------------------------------------------

  /** Everybody who takes part or looks on, as the view wants them. */
  get figures() {
    return [...this.crowd, ...(this.kind === 'race' ? this.riders.map((r) => r.figure) : this.kind === 'wrestling' && this.foe < WRESTLERS.length ? [this.wrestler] : [])];
  }

  private note(): ContestNote {
    const { world, rig } = this.use;
    const base = { kind: this.kind, phase: this.phase, count: Math.max(0, Math.ceil(-this.clock)), cheer: performance.now() < this.cheer.until ? this.cheer.text : undefined, result: this.result };
    if (this.kind === 'race') {
      const { state: king } = world.king;
      const n = this.gates.length;
      const next = this.gates[(this.passed + 1) % n];
      const way = Math.atan2(next.x - king.x, next.z - king.z) - (rig.eye?.yaw ?? 0);
      // Straight ahead is 0, and to the right is above it.
      const turn = -Math.atan2(Math.sin(way), Math.cos(way));
      const done = this.along(this.passed % n) + Math.floor(this.passed / n) * this.way.long + Math.max(0, gap(this.gates[this.passed % n], king));
      const place = 1 + this.riders.filter((r) => r.at > done).length;
      return { ...base, text: `Lap ${Math.min(LAPS, Math.floor(this.passed / n) + 1)} of ${LAPS}, gate ${(this.passed % n) + 1} of ${n}, ${Math.max(0, this.clock).toFixed(0)} s`, place, turn };
    }
    if (this.kind === 'archery') return { ...base, text: `${this.hits.reduce((a, b) => a + b, 0)} points`, hits: [...this.hits], arrows: ARROWS - this.hits.length, wind: this.wind };
    return { ...base, text: `Opponent ${Math.min(WRESTLERS.length, this.foe + 1)} of ${WRESTLERS.length}`, tug: this.tug, foe: this.names[Math.min(WRESTLERS.length - 1, this.foe)] };
  }

  dispose() {
    this.over = true;
    this.group.removeFromParent();
    // The materials of the gates belong to the buildings.
    const own = new Set<THREE.Material>(Object.values(this.use.materials));
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.Material[]) if (!own.has(m)) m.dispose();
    });
    useHud.setState({ contest: null });
  }
}

const lengthOf = (points: Point[]) => points.slice(1).reduce((sum, p, i) => sum + gap(points[i], p), 0);
