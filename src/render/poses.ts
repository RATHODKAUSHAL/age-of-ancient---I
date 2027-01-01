import * as THREE from 'three';
import type { BuildingKind, FighterKind, Resource } from '../sim/defs';
import { noise } from '../sim/rng';
import type { Rig } from './creature';
import { Reach } from './limbs';
import { B } from './people';

/** Everything people do with their hands. */
export type Deed =
  | 'chop' | 'pick' | 'dig' | 'hoe' | 'hammer' | 'lay' | 'reap' | 'gather' | 'sow'
  | 'stab' | 'slash' | 'smash' | 'shoot' | 'sling'
  | 'throw' | 'weave' | 'drill' | 'saw' | 'forge' | 'carve' | 'mould' | 'milk' | 'grind' | 'gut' | 'churn'
  | 'dip' | 'pour' | 'dance' | 'clap' | 'drum' | 'lamp' | 'grapple';

interface How {
  /** Strokes in a second. */
  pace: number;
  /** Done sitting on the ground, in front of the workshop. */
  low?: boolean;
  /** Heavy work: slow up, fast down. The rest goes evenly to and fro. */
  heavy?: boolean;
}
export const HOW: Record<Deed, How> = {
  chop: { pace: 0.72, heavy: true }, pick: { pace: 0.68, heavy: true }, dig: { pace: 0.5, heavy: true }, hoe: { pace: 0.8, heavy: true }, hammer: { pace: 1.05, heavy: true }, lay: { pace: 0.42 },
  reap: { pace: 0.85 }, gather: { pace: 0.62 }, sow: { pace: 0.7 },
  stab: { pace: 0.95 }, slash: { pace: 1, heavy: true }, smash: { pace: 0.75, heavy: true }, shoot: { pace: 0.75 }, sling: { pace: 1.1 },
  throw: { pace: 0.5, low: true }, weave: { pace: 0.75, low: true }, drill: { pace: 1.5, low: true }, saw: { pace: 1.1, low: true }, forge: { pace: 1, low: true, heavy: true }, carve: { pace: 2, low: true },
  mould: { pace: 0.55, low: true, heavy: true }, milk: { pace: 1.2, low: true }, grind: { pace: 0.8, low: true }, gut: { pace: 0.9, low: true }, churn: { pace: 0.85, low: true },
  dip: { pace: 0.8 }, pour: { pace: 1.1 }, dance: { pace: 0.75 }, clap: { pace: 1.5 }, drum: { pace: 1.5 }, lamp: { pace: 0.25 }, grapple: { pace: 0.55 },
};
/** The craft of each workshop. */
export const CRAFTS: Partial<Record<BuildingKind, Deed>> = {
  brickyard: 'mould', kiln: 'throw', weaver: 'weave', beadMaker: 'drill', shellCutter: 'saw', coppersmith: 'forge', sealCutter: 'carve', cattleShed: 'milk', dryingYard: 'gut', dairy: 'churn',
};

/** What the pose needs to know. */
export interface Mover {
  id: number;
  kind: FighterKind;
  woman: boolean;
  /** Old people stoop and take a stick. */
  old: boolean;
  carry: Resource | null;
  ploughing: boolean;
  deed: Deed | null;
  tool: string | null;
  shield: boolean;
  mounted: boolean;
  /** 1 while the shield is held up against blows. */
  guard: number;
  /** 1 while running. */
  run: number;
}
export interface Mood {
  stride: number;
  effort: number;
  labour: number;
  time: number;
  /** 0 to 1: a load on the head, sitting down, wiping the face, talking. */
  load: number;
  low: number;
  wipe: number;
  talk: number;
  sit: number;
  greet: number;
  drink: number;
  jolt: number;
  slope: number;
}

/** Loads that need both hands. */
const WIDE = new Set<Resource>(['wood', 'bricks', 'stone', 'cloth', 'food', 'cotton']);
const LONG = new Set(['axe', 'pick', 'hoe', 'shovel']);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The height of a heavy tool during one stroke: it lands at 0, lies a moment, goes up slowly, waits and falls fast. */
export function lift(t: number): number {
  if (t < 0.16) return Math.sin((t / 0.16) * Math.PI) * 0.05;
  if (t < 0.7) return smooth(0.16, 0.7, t);
  return t < 0.82 ? 1 : 1 - ((t - 0.82) / 0.18) ** 2;
}
/** How far people swing their legs. A long skirt allows only short steps. */
export const swingOf = (u: { woman: boolean; old: boolean; id: number }, loaded: number) =>
  (u.woman ? 0.4 : 0.54) * (u.old ? 0.66 : 0.92 + (noise(u.id, 4, 371) * 0.16)) * (1 - loaded * 0.18);

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Bends every joint for what a person is doing. Tools lead, and the hands follow them. */
export class Poser {
  private reach: Reach;
  private at = [v(0, 0, 0), v(0, 0, 0)];
  private along = [v(0, 0, 1), v(0, 0, 1)];
  private bow = [v(-0.5, -0.4, -0.7), v(0.5, -0.4, -0.7)];
  private foot = v(0, 0, 0);
  private knee = v(0, 0, 0);

  constructor(private rig: Rig) {
    this.reach = new Reach(rig);
  }

  private set(bone: number, x: number, y = 0, z = 0) {
    const { angles: a } = this.rig;
    a[bone * 3] += x;
    a[bone * 3 + 1] += y;
    a[bone * 3 + 2] += z;
  }

  /** Says where a hand holds something and which way that points. */
  private hold(k: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, ex = k ? 0.5 : -0.5, ey = -0.45, ez = -0.7) {
    this.at[k].set(x, y, z);
    this.along[k].set(dx, dy, dz).normalize();
    this.bow[k].set(ex, ey, ez);
  }
  /** The other hand on the same handle, `far` further along it. */
  private share(far: number) {
    this.at[1].copy(this.at[0]).addScaledVector(this.along[0], far);
    this.along[1].copy(this.along[0]);
    this.bow[1].set(0.6, -0.35, -0.5);
  }
  private between(h: number, a: readonly number[], b: readonly number[], k = 0) {
    const m = (i: number) => a[i] + (b[i] - a[i]) * h;
    this.hold(k, m(0), m(1), m(2), m(3), m(4), m(5));
  }

  pose(u: Mover, m: Mood) {
    const { angles: a, root } = this.rig;
    a.fill(0);
    root.set(0, 0, 0);
    const { effort: e } = m;
    const l = m.labour * (1 - m.wipe);
    const s = Math.sin(m.stride);
    const c = Math.cos(m.stride);
    const idle = (1 - e) * (1 - m.labour) * (1 - m.sit);
    const breath = Math.sin(m.time * 1.7 + u.id);
    const { mounted } = u;
    const own = noise(u.id, 9, 372);
    let bend = 0.05 * e + (own - 0.5) * 0.05 + (u.old ? 0.24 : 0) + breath * 0.01 + 0.14 * u.run * e;
    let stance = 0;
    let twist = 0;
    let look = 0;

    if (mounted) {
      const jolt = Math.sin(m.jolt) * e;
      this.set(7, -1.15, 0, -0.62);
      this.set(9, -1.15, 0, 0.62);
      this.set(8, 1.25);
      this.set(10, 1.25);
      this.set(B.foot[0], -0.15);
      this.set(B.foot[1], -0.15);
      bend += 0.16 * e + jolt * 0.06;
      this.set(3, 0.1 * jolt, 0, -0.12);
      this.set(4, -0.9);
      this.set(5, -0.5, 0, 0.1);
      this.set(6, -0.75);
    } else {
      // The thigh leads, the knee folds as the foot comes forward, and the foot rolls from heel to toe.
      const swing = swingOf(u, m.load) * (1 + u.run * 0.55);
      const shift = Math.sin(m.time * 0.33 + u.id) * 0.045 * idle;
      for (const k of [0, 1]) {
        const [sin, cos] = k ? [-s, -c] : [s, c];
        const thigh = -swing * sin * e;
        const shin = (0.1 + 1.02 * Math.max(0, cos) ** 1.4 + 0.16 * Math.max(0, sin) * (cos < 0 ? 1 : 0)) * e + 0.02;
        this.set(B.leg[k], thigh, 0, k ? 0.03 : -0.03);
        this.set(B.leg[k] + 1, shin);
        const roll = (-0.3 * Math.max(0, sin) ** 2 + 0.72 * Math.max(0, -sin) ** 3) * e;
        this.set(B.foot[k], roll - thigh - shin, k ? 0.12 : -0.12);
      }
      root.y = -0.03 * e * s * s;
      // Women sway from the hips, men from the shoulders.
      this.set(0, 0, -s * 0.15 * e, shift + c * (u.woman ? 0.06 : 0.03) * e);
      twist += s * (u.woman ? 0.2 : 0.27) * e * (1 - m.load * 0.7);
      this.set(1, 0, 0, -shift * 1.4 - c * (u.woman ? 0.05 : 0.028) * e);
      const free = 0.55 * (0.8 + own * 0.45) * (u.old ? 0.5 : 1);
      // The forearm follows a little after the upper arm.
      const late = Math.sin(m.stride - 0.55);
      this.set(3, free * s * e + breath * 0.02 * idle, 0, -0.08 - own * 0.05);
      this.set(5, -free * s * e - breath * 0.02 * idle, 0, 0.08 + own * 0.05);
      this.set(4, -(0.24 + 0.34 * Math.max(0, -late)) * e - 0.17);
      this.set(6, -(0.24 + 0.34 * Math.max(0, late)) * e - 0.17);
      this.set(B.hand[0], 0.1 * late * e, 0, 0.08);
      this.set(B.hand[1], -0.1 * late * e, 0, -0.08);
    }

    // The work: first the back and the legs, then the hands.
    const t = (((m.stride - Math.PI / 2) / (Math.PI * 2)) % 1 + 1) % 1;
    const deed = l > 0.004 ? u.deed : null;
    const both = deed ? this.start(deed, t, u) : false;
    if (deed) {
      bend += this.back * l;
      twist = twist * (1 - l) + this.turn * l;
      root.y -= this.sink * l * (HOW[deed].low ? 0 : 1);
      root.z += this.sway * l;
      stance = mounted ? 0 : l * (HOW[deed].low ? 0 : 1);
      look = 0.12 * l;
    }
    const { low } = m;
    if (low > 0) {
      root.y -= (u.woman ? 0.31 : 0.3) * low;
      bend += 0.1 * low;
    }
    if (m.sit > 0) {
      root.y -= 0.31 * m.sit;
      bend += 0.08 * m.sit;
    }
    if (m.load > 0) bend *= 1 - m.load * 0.9;
    if (u.ploughing) bend = 0.22;
    bend += m.drink * (0.2 + 0.25 * Math.max(0, Math.sin(m.time * 1.6)));
    this.set(1, bend, twist);
    const glance = Math.sin(m.time * 0.4 + u.id) * Math.sin(m.time * 0.93) * 0.55 * idle * (1 - m.load * 0.8);
    this.set(2, -bend * 0.55 + look + (u.old ? -0.05 : 0) + m.talk * Math.sin(m.time * 2.3 + u.id) * 0.06, glance - twist * 0.6);

    // Feet stay where they are while the body works above them.
    if (stance > 0.01) {
      const rock = this.sway * 0.4;
      this.stand(0, -0.1, -0.09 + rock * 0.2, 0.06, -0.3, stance);
      this.stand(1, 0.085, 0.13, 0, 0.15, stance);
    } else if (!mounted && m.slope && idle > 0.3) {
      // On a slope one knee bends more than the other.
      this.stand(0, -0.075, 0, 0, -0.12, idle, Math.max(0, m.slope));
      this.stand(1, 0.075, 0, 0, 0.12, idle, Math.max(0, -m.slope));
    }
    const down = Math.max(low, m.sit);
    if (down > 0.01) for (const k of [0, 1]) {
      const side = k ? 1 : -1;
      if (u.woman) {
        // On her knees, the feet behind her.
        this.foot.set(side * 0.08, 0.05, -0.17);
        this.knee.set(side * 0.35, 0.1, 1);
        this.reach.foot(k, this.foot, this.knee, 1.1, 0, down);
      } else if (m.sit > low) {
        // Cross-legged.
        this.foot.set(-side * 0.03, 0.05, 0.17 + k * 0.05);
        this.knee.set(side, 0.15, 0.35);
        this.reach.foot(k, this.foot, this.knee, 0.2, -side * 0.9, down);
      } else {
        this.foot.set(side * 0.11, 0.055, 0.1);
        this.knee.set(side * 0.6, 0.7, 1);
        this.reach.foot(k, this.foot, this.knee, 0, side * 0.35, down);
      }
    }

    this.hands(u, m, l, both, deed, e, s, idle, mounted, breath);
  }

  private stand(k: number, x: number, z: number, tilt: number, turn: number, weight: number, raise = 0) {
    this.foot.set(x, 0.055 + tilt * 0.4 + raise, z);
    this.knee.set(k ? 0.12 : -0.12, 0, 1);
    this.reach.foot(k, this.foot, this.knee, tilt, turn, weight);
  }

  private hands(u: Mover, m: Mood, l: number, both: boolean, deed: Deed | null, e: number, s: number, idle: number, mounted: boolean, breath: number) {
    const { reach, at, along, bow } = this;
    let fist = [0.3, 0.3];
    const grab = (k: number, weight: number, curl: number) => {
      reach.hand(k, at[k], along[k], bow[k], weight);
      fist[k] += (curl - fist[k]) * weight;
    };
    if (u.ploughing) {
      for (const k of [0, 1]) {
        const side = k ? 1 : -1;
        this.hold(k, side * 0.085, 0.6 + s * 0.012 * e, 0.27, -side * 0.35, 0.25, 0.9);
        grab(k, 1, 1);
      }
    } else if (m.load > 0.01) {
      // Loads ride on the head, steadied by one hand, or by two when they are wide.
      const wide = u.carry && WIDE.has(u.carry);
      for (const k of wide ? [0, 1] : [1]) {
        const side = k ? 1 : -1;
        this.hold(k, side * (wide ? 0.21 : 0.17), 1.135, 0.03, -side * 0.25, 0.1, 1, side, 0.1, 0.25);
        grab(k, m.load, 0.45);
      }
    } else if (u.tool && !mounted) this.carryTool(u, e, s, breath, grab, deed ? 1 - l : 1);
    else if (u.tool) {
      this.along[0].set(0, 0.8, 0.6);
      reach.aim(0, this.along[0], 1);
      fist[0] = 1;
    }
    if (u.shield) {
      const g = u.guard;
      this.hold(1, 0.12 + 0.03 * l - 0.09 * g, 0.6 + 0.12 * l + 0.2 * g, 0.17 + 0.1 * l + 0.12 * g, -1, 0.15, 0.2 - 0.2 * g, 0.8, -0.3, -0.3);
      grab(1, mounted ? 1 : Math.max(l, g, 0.85 - e * 0.35), 1);
    }
    if (deed) {
      this.start(deed, (((m.stride - Math.PI / 2) / (Math.PI * 2)) % 1 + 1) % 1, u);
      grab(0, l, this.grips[0]);
      if (both && !u.shield) grab(1, l, this.grips[1]);
    }
    if (m.drink > 0.01) {
      // Two cupped hands go down to the water and up to the mouth.
      const up = smooth(-0.3, 0.3, -Math.sin(m.time * 1.6));
      for (const k of [0, 1]) {
        const side = k ? 1 : -1;
        this.hold(k, side * 0.035, 0.62 + up * 0.3, 0.33 - up * 0.17, side * 0.5, 0.75, 0.3, side, -0.4, -0.2);
        grab(k, m.drink, 0.4);
      }
    } else if (m.greet > 0.01) {
      // An open hand beside the head.
      this.hold(0, -0.27, 0.98, 0.12, 0.15 + Math.sin(m.time * 7) * 0.25, 0.1, 1, -0.8, -0.6, -0.2);
      grab(0, m.greet * (u.tool ? 0 : 1), 0.05);
    } else if (m.wipe > 0.01) {
      // The back of the hand over the forehead, or a stretch of the back.
      const rub = Math.sin(m.time * 5) * 0.025;
      this.hold(1, 0.05 + rub, 1.04, 0.115, 1, 0.1, -0.1, 0.8, 0.1, 0.35);
      grab(1, m.wipe * (u.shield ? 0 : 1), 0.4);
    } else if (idle > 0.4 && !deed && !m.load && u.kind === 'villager') {
      const mood = Math.sin(m.time * 0.23 + u.id * 2);
      if (m.talk > 0.01) {
        // Hands go along with what is said.
        const [p, q] = [Math.sin(m.time * 2.1 + u.id), Math.sin(m.time * 3.3 + u.id * 2)];
        this.hold(0, -0.16 - p * 0.05, 0.68 + q * 0.05, 0.22 + p * 0.03, 0.3, 0.6 + q * 0.3, 0.7, -0.6, -0.5, -0.3);
        grab(0, m.talk * smooth(-0.2, 0.3, mood + p * 0.4) * idle * (u.tool ? 0 : 1), 0.2 + 0.15 * q);
        this.hold(1, 0.16 + q * 0.05, 0.66 + p * 0.06, 0.2 + q * 0.03, -0.3, 0.6 - p * 0.3, 0.7, 0.6, -0.5, -0.3);
        grab(1, m.talk * smooth(-0.1, 0.4, -mood + q * 0.4) * idle, 0.2 - 0.1 * p);
      } else if (mood > 0.35) {
        // A hand on the hip.
        this.hold(1, 0.125, 0.6, 0.035, -0.2, -0.1, 1, 1, 0.05, -0.35);
        grab(1, smooth(0.35, 0.6, mood) * idle, 0.35);
      } else if (mood < -0.55 && !u.tool) {
        // Hands folded in front.
        this.hold(0, -0.03, 0.56, 0.13, 0.7, 0.5, 0.4, -0.8, -0.4, -0.4);
        this.hold(1, 0.03, 0.575, 0.145, -0.7, 0.5, 0.4, 0.8, -0.4, -0.4);
        for (const k of [0, 1]) grab(k, smooth(0.55, 0.75, -mood) * idle, 0.5);
      }
    }
    if (m.sit > 0.01) {
      // Hands rest on the knees.
      for (const k of [0, 1]) {
        const side = k ? 1 : -1;
        if (m.talk > 0.3 && !k) continue;
        this.hold(k, side * 0.17, u.woman ? 0.25 : 0.2, 0.17, side * 0.3, 0, 1, side, -0.2, -0.4);
        grab(k, m.sit, 0.2);
      }
    }
    fist = fist.map((f) => Math.min(1, Math.max(0, f)));
    reach.curl(0, fist[0]);
    reach.curl(1, fist[1]);
  }

  /** On the way: long tools over the shoulder, spears upright, the rest hanging from the hand. */
  private carryTool(u: Mover, e: number, s: number, breath: number, grab: (k: number, w: number, curl: number) => void, weight: number) {
    if (weight < 0.01) return;
    if (u.tool === 'spear') {
      this.hold(0, -0.21, 0.52 + 0.015 * s * e, 0.1 + 0.03 * s * e, 0, 1, 0.1 + 0.05 * s * e);
      grab(0, weight, 1);
    } else if (u.tool === 'stick') {
      this.hold(0, -0.2, 0.5, 0.14 + 0.09 * s * e, 0, -1, -0.12 + 0.3 * s * e);
      grab(0, weight, 1);
    } else if (LONG.has(u.tool!)) {
      this.hold(0, -0.13, 0.68 + breath * 0.004, 0.17, -0.12, 0.6, -0.85, -0.5, -0.8, -0.2);
      grab(0, weight, 1);
    } else if (u.tool === 'basket') {
      this.hold(0, -0.19, 0.5, 0.1 + 0.04 * s * e, 0, 0, 1);
      grab(0, weight, 1);
    } else {
      this.along[0].set(0, u.tool === 'bow' ? 0.1 : -0.35, 1).normalize();
      this.reach.aim(0, this.along[0], weight);
      if (u.tool === 'bow') this.reach.aim(1, this.along[0], weight);
      grab(0, 0, 1);
    }
  }

  /** How far the back bends, the shoulders turn, the knees give and the weight moves forward. */
  private back = 0;
  private turn = 0;
  private sink = 0;
  private sway = 0;
  private grips = [1, 1];

  /** One moment of a piece of work, with `t` running from 0, when the tool lands, to 1. True when both hands are needed. */
  private start(deed: Deed, t: number, u: Mover): boolean {
    const h = HOW[deed].heavy ? lift(t) : 0;
    const wave = Math.sin(t * Math.PI * 2);
    const turn = Math.cos(t * Math.PI * 2);
    this.back = this.turn = this.sink = this.sway = 0;
    this.grips = [1, 1];
    switch (deed) {
      case 'chop':
        this.between(h, [-0.02, 0.6, 0.27, 0.3, -0.08, 0.95], [-0.2, 0.93, 0.02, -0.3, 0.8, -0.55]);
        this.share(-0.2);
        this.back = 0.3 - h * 0.2;
        this.turn = 0.3 - h * 0.85;
        this.sink = 0.045 - h * 0.03;
        this.sway = 0.03 - h * 0.05;
        return true;
      case 'pick':
      case 'hoe': {
        const high = deed === 'hoe' ? h * 0.6 : h;
        this.between(high, [-0.05, 0.47, 0.3, 0.06, -0.5, 0.86], [-0.12, 0.98, 0.12, -0.08, 0.85, -0.3]);
        this.share(-0.24);
        this.back = 0.55 - high * 0.5;
        this.turn = 0.12 - high * 0.3;
        this.sink = 0.05 - high * 0.03;
        this.sway = 0.02 - high * 0.05;
        return true;
      }
      case 'dig': {
        // In with the blade, then up and over to the side.
        const over = smooth(0.5, 0.72, t) * (1 - smooth(0.8, 0.98, t));
        this.between(h, [-0.03, 0.42, 0.27, 0.05, -0.62, 0.78], [-0.02, 0.56, 0.26, 0.15 + over * 0.8, 0.12 + over * 0.25, 0.95]);
        this.share(-0.3);
        this.back = 0.55 - h * 0.35;
        this.turn = 0.05 + over * 0.6;
        this.sink = 0.06 - h * 0.04;
        return true;
      }
      case 'hammer':
        this.between(h, [-0.05, 0.57, 0.31, 0.12, -0.12, 1], [-0.22, 0.92, 0.1, -0.05, 0.85, 0.25]);
        // The other hand holds the peg.
        this.hold(1, 0.09, 0.46, 0.35, 0.1, 1, 0.1);
        this.back = 0.34 - h * 0.12;
        this.turn = 0.12 - h * 0.35;
        this.sink = 0.03;
        return true;
      case 'lay': {
        // A brick from the heap at the side, onto the wall, and a push to settle it.
        const go = smooth(0.12, 0.45, t) * (1 - smooth(0.6, 0.92, t));
        const push = t < 0.1 ? Math.sin((t / 0.1) * Math.PI) * 0.025 : 0;
        const arc = Math.sin(go * Math.PI) * 0.1;
        this.between(go, [-0.02, 0.44 - push, 0.34, 0.95, 0, 0.3], [-0.31, 0.27, 0.17, 0.3, 0, 0.95]);
        this.at[0].y += arc;
        this.hold(1, 0.13 - go * 0.02, 0.43 + go * 0.03, 0.33 - go * 0.08, -0.8, 0, 0.5);
        this.grips = [0.55, 0.3];
        this.back = 0.48 + go * 0.12;
        this.turn = 0.1 - go * 0.6;
        this.sink = 0.05 + go * 0.05;
        return true;
      }
      case 'reap':
        this.hold(0, -0.17 + wave * 0.15, 0.3, 0.3 + turn * 0.04, 0.35 + wave * 0.35, -0.05, 0.9);
        this.hold(1, 0.08 - Math.max(0, wave) * 0.03, 0.4 + Math.max(0, -wave) * 0.06, 0.4, 0.2, 1, 0.1);
        this.back = 0.85 + wave * 0.04;
        this.turn = wave * 0.22;
        this.sink = 0.07;
        return true;
      case 'gather': {
        // The left hand picks, the basket hangs from the right arm.
        const home = smooth(0.25, 0.55, t) * (1 - smooth(0.75, 1, t));
        this.hold(0, -0.16, 0.5, 0.17, 0.1, 0.08, 1);
        this.between(home, [0.13 + noise(u.id, 3, 373) * 0.06, 0.82, 0.36, 0.2, 0.6, 0.6], [-0.09, 0.55, 0.25, 0.7, 0.1, 0.6], 1);
        this.grips = [1, 0.25 + home * 0.5];
        this.back = 0.2 + home * 0.08;
        this.turn = 0.25 - home * 0.4;
        return true;
      }
      case 'sow': {
        // Seed is thrown in a wide sweep.
        const home = smooth(0.35, 0.7, t);
        const out = 1 - home;
        this.hold(0, -0.15, 0.55, 0.16, 0.1, 0.05, 1);
        this.between(home, [0.36, 0.62, 0.22, 0.3, 0.4, 0.9], [-0.08, 0.57, 0.23, 0.7, 0.1, 0.6], 1);
        this.at[1].z += Math.sin(out * Math.PI) * 0.12;
        this.grips = [1, home * 0.9];
        this.back = 0.14;
        this.turn = out * 0.5 - 0.2;
        return true;
      }
      case 'stab': {
        const on = t < 0.14 ? 1 - t / 0.14 : t < 0.6 ? -smooth(0.14, 0.6, t) * 0.35 : -0.35 + 1.35 * ((t - 0.6) / 0.4) ** 3;
        this.hold(0, -0.17, 0.63 + on * 0.05, 0.02 + on * 0.24, 0.06, -0.02 + on * 0.03, 1, -0.6, -0.2, -0.9);
        if (!u.shield) this.share(0.34);
        this.back = 0.16 + on * 0.14;
        this.turn = -0.35 + on * 0.4;
        this.sink = 0.05;
        this.sway = on * 0.06;
        return true;
      }
      case 'slash':
        this.between(h, [-0.02, 0.62, 0.32, 0.5, -0.35, 0.8], [-0.24, 0.98, -0.02, -0.25, 0.75, -0.6]);
        this.hold(1, 0.17, 0.62, 0.2, 0, 0.8, 0.6);
        this.back = 0.22 - h * 0.18;
        this.turn = 0.35 - h * 0.8;
        this.sink = 0.05;
        this.sway = 0.05 - h * 0.07;
        return true;
      case 'smash':
        this.between(h, [-0.03, 0.55, 0.3, 0.12, -0.35, 0.93], [-0.12, 1.02, 0.03, -0.15, 0.7, -0.7]);
        this.share(-0.09);
        this.back = 0.4 - h * 0.35;
        this.turn = 0.2 - h * 0.45;
        this.sink = 0.05;
        this.sway = 0.05 - h * 0.08;
        return true;
      case 'shoot': {
        // Nock, draw, hold, loose.
        const pull = t < 0.03 ? 1 - t / 0.03 : smooth(0.32, 0.72, t);
        this.hold(1, 0.13, 0.85, 0.36, 0, 1, 0.02, 0.6, -0.4, -0.2);
        const nock = smooth(0.08, 0.25, t);
        this.hold(0, -0.01 - pull * 0.1 + (1 - nock) * -0.12, 0.85 - (1 - nock) * 0.25, 0.26 - pull * 0.23, 0, 1, 0, -1, 0.05, -0.5);
        this.grips = [t < 0.06 ? 0.2 : 0.75, 1];
        this.turn = -0.75;
        this.back = -0.02;
        this.sink = 0.02;
        return true;
      }
      case 'sling': {
        const spin = t * Math.PI * 4;
        const loose = t < 0.12 ? 1 - t / 0.12 : 0;
        this.hold(0, -0.15 + Math.cos(spin) * 0.05 * (1 - loose), 1.1 - loose * 0.25, 0.02 + Math.sin(spin) * 0.05 + loose * 0.3, Math.cos(spin), 0.1, Math.sin(spin), -1, 0.2, 0);
        this.turn = -0.3 + loose * 0.7;
        this.back = 0.05 + loose * 0.2;
        this.hold(1, 0.2, 0.75, 0.3, 0.2, 0.6, 0.7);
        this.grips = [1, 0.3];
        return true;
      }
      // From here on they sit; the ground is 0 and the lap is at 0.25.
      case 'throw': {
        // Wet hands draw the pot up between them.
        const up = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
        for (const k of [0, 1]) this.hold(k, (k ? 1 : -1) * (0.075 + 0.02 * Math.sin(up * 3)), 0.27 + up * 0.13, 0.36, (k ? -0.15 : 0.15), 1, 0.2, k ? 1 : -1, 0.1, -0.2);
        this.grips = [0.35, 0.35];
        this.back = 0.32 - up * 0.06;
        return true;
      }
      case 'weave': {
        // The shuttle goes from hand to hand; then the thread is beaten in.
        const over = smooth(0.05, 0.4, t) - smooth(0.55, 0.9, t);
        const beat = Math.max(0, Math.sin(t * Math.PI * 4)) * 0.05;
        this.hold(0, -0.2 + over * 0.16, 0.24, 0.33 + beat, 1, 0, 0.1);
        this.hold(1, 0.04 + over * 0.16, 0.24, 0.35 - beat, 1, 0, -0.1);
        this.grips = [0.8, 0.8];
        this.back = 0.42 + beat;
        this.turn = 0.12 - over * 0.24;
        return true;
      }
      case 'drill':
        this.hold(0, -0.2 + wave * 0.1, 0.2, 0.33, 1, 0.02, 0.05);
        this.hold(1, 0.02, 0.33, 0.36, 0, 0.1, 1);
        this.grips = [1, 0.6];
        this.back = 0.36;
        this.turn = wave * 0.06;
        return true;
      case 'saw':
        this.hold(0, -0.06, 0.25, 0.26 + wave * 0.07, 0.12, -0.12, 1);
        this.hold(1, 0.09, 0.2, 0.37, -0.6, 0.2, 0.6);
        this.grips = [1, 0.6];
        this.back = 0.36 + wave * 0.05;
        return true;
      case 'forge':
        this.between(h, [-0.08, 0.3, 0.22, 0.2, -0.12, 1], [-0.23, 0.62, 0.12, -0.1, 0.85, 0.3]);
        this.hold(1, 0.13, 0.28, 0.27, -0.4, -0.15, 0.9);
        this.back = 0.3 - h * 0.08;
        this.turn = 0.1 - h * 0.25;
        return true;
      case 'carve':
        this.hold(0, -0.08, 0.3 + Math.max(0, wave) * 0.035, 0.27, 0.5, -0.1, 0.6);
        this.hold(1, 0.03, 0.26, 0.33, -0.15, 1, -0.25);
        this.grips = [1, 0.9];
        this.back = 0.46;
        return true;
      case 'mould':
        // The clay is thrown into the mould and pressed flat.
        for (const k of [0, 1]) this.hold(k, (k ? 1 : -1) * 0.08, 0.13 + h * 0.3, 0.37 - h * 0.1, k ? -1 : 1, 0, 0.3, k ? 1 : -1, 0.1, -0.3);
        this.grips = [0.15, 0.15];
        this.back = 0.55 - h * 0.35;
        return true;
      case 'milk':
        for (const k of [0, 1]) this.hold(k, (k ? 1 : -1) * 0.05, 0.36 + (k ? wave : -wave) * 0.045, 0.35, 0, 0.2, 1);
        this.grips = [0.6 + wave * 0.35, 0.6 - wave * 0.35];
        this.back = 0.28;
        return true;
      case 'gut':
        // The fish is held down while the knife runs along it.
        this.hold(0, -0.09 + wave * 0.09, 0.2 + Math.max(0, turn) * 0.05, 0.36, 0.5, -0.35, 0.8);
        this.hold(1, 0.1, 0.18, 0.37, -0.7, -0.1, 0.5);
        this.grips = [1, 0.5];
        this.back = 0.42;
        this.turn = wave * 0.05;
        return true;
      case 'churn':
        // A cord around the stick, pulled to and fro.
        for (const k of [0, 1]) this.hold(k, (k ? 1 : -1) * 0.09, 0.42, 0.27 + (k ? wave : -wave) * 0.08, 0, 0.1, 1, k ? 1 : -1, 0, -0.3);
        this.back = 0.16;
        this.turn = wave * 0.14;
        return true;
      case 'grapple':
        // Bent low, hands on the shoulders of the other, pushing with the whole weight.
        for (const k of [0, 1]) this.hold(k, (k ? 1 : -1) * 0.13, 0.74 + (k ? wave : -wave) * 0.05, 0.4 + wave * 0.03, k ? -0.5 : 0.5, 0.25, 0.8, k ? 1 : -1, -0.3, -0.2);
        this.grips = [0.7, 0.7];
        this.back = 0.5 + wave * 0.07;
        this.turn = turn * 0.16;
        this.sink = 0.08;
        this.sway = 0.05 + wave * 0.03;
        return true;
      case 'dip':
        // Down to the water with the jar, and up again.
        this.hold(0, -0.1, 0.32 + turn * 0.12, 0.36, 0.3, 0.3 + turn * 0.4, 0.8);
        this.hold(1, 0.1, 0.32 + turn * 0.12, 0.36, -0.3, 0.3 + turn * 0.4, 0.8);
        this.grips = [0.6, 0.6];
        this.back = 0.85 - turn * 0.2;
        this.sink = 0.09;
        return true;
      case 'pour': {
        // The jar swings back, and the water flies.
        const out = t < 0.25 ? 1 - t / 0.25 : smooth(0.62, 1, t);
        this.hold(0, -0.11, 0.55 + out * 0.32, 0.18 + out * 0.2, 0.3, 0.9 - out * 1.1, 0.3 + out);
        this.hold(1, 0.09, 0.52 + out * 0.32, 0.18 + out * 0.2, -0.3, 0.9 - out * 1.1, 0.3 + out);
        this.grips = [0.7, 0.6];
        this.back = 0.02 + out * 0.26;
        this.turn = -0.45 + out * 0.55;
        this.sink = 0.04;
        this.sway = out * 0.06;
        return true;
      }
      case 'dance': {
        // Arms like the branches of a tree in the wind, a deep step on every beat.
        const side = Math.floor(u.id / 2) % 2 ? 1 : -1;
        this.hold(0, -0.27 - wave * 0.05, 0.92 + turn * 0.16, 0.12 + wave * 0.07, -0.25 - wave * 0.5, 0.9, 0.3, -1, -0.2, -0.3);
        this.hold(1, 0.27 - wave * 0.05, 0.92 - turn * 0.16, 0.12 - wave * 0.07, 0.25 - wave * 0.5, 0.9, 0.3, 1, -0.2, -0.3);
        this.grips = [0.08, 0.08];
        this.back = -0.04 + Math.abs(wave) * 0.08;
        this.turn = wave * 0.5 * side;
        this.sink = 0.02 + Math.abs(wave) * 0.05;
        this.sway = turn * 0.05;
        return true;
      }
      case 'clap': {
        const gap = 0.015 + (0.5 - 0.5 * turn) * 0.11;
        this.hold(0, -gap, 0.74, 0.27, 0.25, 0.75, 0.6);
        this.hold(1, gap, 0.74, 0.27, -0.25, 0.75, 0.6);
        this.grips = [0.05, 0.05];
        this.back = 0.05;
        this.turn = Math.sin(t * Math.PI) * 0.08;
        this.sink = 0.015 + Math.abs(wave) * 0.012;
        return true;
      }
      case 'drum':
        // The two ends of the drum, one after the other.
        this.hold(0, -0.27 - Math.max(0, wave) * 0.07, 0.55 + Math.max(0, wave) * 0.07, 0.19, 0.9, 0.1, 0.4, -1, 0.1, -0.4);
        this.hold(1, 0.27 + Math.max(0, -wave) * 0.07, 0.55 + Math.max(0, -wave) * 0.07, 0.19, -0.9, 0.1, 0.4, 1, 0.1, -0.4);
        this.grips = [0.1, 0.1];
        this.back = 0.06 + Math.abs(wave) * 0.03;
        this.turn = wave * 0.08;
        this.sink = 0.02;
        return true;
      case 'lamp':
        // Held before the chest, with one hand around the flame.
        this.hold(0, -0.045, 0.7 + wave * 0.012, 0.27, 0.35, 0.05, 1);
        this.hold(1, 0.05, 0.73 + wave * 0.012, 0.29, -0.6, 0.5, 0.6);
        this.grips = [0.4, 0.2];
        return true;
      default:
        // Grinding corn: the roller goes to and fro over the stone.
        for (const k of [0, 1]) this.hold(k, (k ? 1 : -1) * 0.1, 0.17, 0.33 + wave * 0.09, k ? -1 : 1, 0, 0, k ? 1 : -1, 0.1, -0.4);
        this.grips = [0.8, 0.8];
        this.back = 0.5 + wave * 0.12;
        return true;
    }
  }
}
