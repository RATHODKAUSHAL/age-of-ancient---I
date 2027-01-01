import type { DutyKind } from './sim/court';
import * as THREE from 'three';
import type { Sound } from './audio/Sound';
import type { CameraRig } from './render/CameraRig';
import type { Ground } from './render/scenery';
import { BUILDINGS, FIGHTERS, KING_WEAPONS, type KingWeapon, type NodeKind } from './sim/defs';
import { BLOW, type KingOrder } from './sim/king';
import { type Peak, onPeak } from './sim/map';
import { type Building, distanceTo, isField, TICKS_PER_SECOND, type World } from './sim/world';
import { useHud } from './ui/store';

/** How fast the view turns with the mouse, and with the arrow keys. */
const MOUSE = 0.0026;
const KEYS = 2.1;
const MOVES: Record<string, [ahead: number, right: number]> = { KeyW: [1, 0], KeyS: [-1, 0], KeyA: [0, -1], KeyD: [0, 1] };
const TURNS: Record<string, [yaw: number, pitch: number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -0.6], ArrowDown: [0, 0.6] };
const DUTY: Record<DutyKind, string> = { inspect: 'Look at the work', open: 'Open the building', quarrel: 'Hear both neighbours', hunt: '', review: 'Look at the ranks' };
export const WEAPONS = Object.keys(KING_WEAPONS) as KingWeapon[];
/** From this close to the end of the map he can ride on. */
const BORDER = 14;
const JOBS: Record<NodeKind, string> = {
  tree: 'cut wood', bush: 'pick jujube', stone: 'break stone', clay: 'dig clay', copper: 'mine copper', gold: 'mine gold',
};
/** How far things are drawn from the ground, and how detailed people are: the smaller number is the finer one. */
const SIGHT = { low: [38, 40], medium: [50, 20], high: [62, 20] } as const;

/** How much higher the picture lies while the mouse is his, and while more panels are open below. */
const LIFT = [0.07, 0.12];

const OVERLOOK = { distance: 11, pitch: 0.62 };

interface Helpers {
  world: World;
  rig: CameraRig;
  ground: Ground;
  sound: Sound;
  canvas: HTMLCanvasElement;
  /** Buildings that may stand between the camera and the king, with the box around each. */
  buildings: () => Iterable<Building>;
  bounds: (b: Building, out: THREE.Box3) => THREE.Box3;
  /** Opens the card of a building of the village. */
  inspect: (id: number) => void;
  /** Sends whoever is free to a job. */
  sendTo: (target: 'node' | 'building', id: number) => void;
}

/** Turns keys and mouse into the steps and blows of the king, while the player walks in his shoes. */
export class KingPlay {
  on = false;
  /** The mouse belongs to the king: it turns the view and strikes. Otherwise it works as always. */
  gripped = false;
  /** While he takes part in a contest: whether he stands still, and what a blow means there. */
  contest: { hold: boolean; kind: string; strike: () => void } | null = null;
  private keys = new Set<string>();
  private fast = false;
  /** The thumb stick on a touch screen, from -1 to 1 each way. */
  private stick = { ahead: 0, right: 0 };
  private striking = false;
  private sent = '';
  /** The view before the camera rose for building, and where the camera is turning to by itself. */
  private before: { wanted: number; pitch: number } | null = null;
  private from = { wanted: 4.8, pitch: 0.2 };
  private goal: number | null = null;
  /** Seconds since the player last turned the view. */
  private calm = 0;

  constructor(private use: Helpers) {
    const { rig, ground } = use;
    rig.heightAt = (x, z) => ground.footingAt(x, z);
    rig.clear = (from, to) => this.free(from, to);
  }

  private order(o: KingOrder) {
    this.use.world.issue({ type: 'king', ...o });
  }

  start() {
    if (this.on) return;
    const { rig, world } = this.use;
    this.on = true;
    this.sent = '';
    this.before = this.goal = null;
    this.order({ act: 'lead', on: true });
    const { state } = world.king;
    rig.lookAt(state.x, state.z);
    const [far, detail] = SIGHT[useHud.getState().graphics];
    rig.descend(state.facing, far, detail);
    this.grip();
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    this.release();
    this.letGo();
    this.hide(false);
    this.order({ act: 'lead', on: false });
    this.use.rig.ascend();
  }

  /** After the graphics were changed. */
  refresh() {
    const { eye } = this.use.rig;
    if (eye) [eye.far, eye.detail] = SIGHT[useHud.getState().graphics];
  }

  /** Takes the mouse. The browser may refuse, for example right after Esc; then the next click tries again. */
  grip() {
    // Fingers have a stick and buttons of their own, and no pointer to lock.
    if (!this.on || useHud.getState().touch) return;
    try {
      // Older browsers return nothing.
      (this.use.canvas.requestPointerLock() as Promise<void> | undefined)?.catch(() => {});
    } catch {
      // Without it, the arrow keys turn the view.
    }
  }

  letGo() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Every key and button is up again. */
  release() {
    this.keys.clear();
    this.fast = this.striking = false;
    this.stick = { ahead: 0, right: 0 };
    if (this.on) this.order({ act: 'guard', on: false });
  }

  bind(signal: AbortSignal, held: () => boolean) {
    const { canvas, rig } = this.use;
    document.addEventListener('pointerlockchange', () => {
      this.gripped = document.pointerLockElement === canvas;
      if (!this.gripped) this.release();
      this.push();
    }, { signal });
    window.addEventListener('mousemove', (e) => {
      if (!this.on || !this.gripped || held()) return;
      // Some browsers report one huge jump now and then.
      const [dx, dy] = [e.movementX, e.movementY].map((n) => THREE.MathUtils.clamp(n, -220, 220));
      rig.turn(-dx * MOUSE, dy * MOUSE);
      this.calm = 0;
    }, { signal });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.striking = false;
      if (e.button === 2 && this.on) this.order({ act: 'guard', on: false });
    }, { signal });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.striking = false;
      if (e.key === 'Shift') this.fast = false;
    }, { signal });
  }

  /** The thumb stick. Pushed to its edge, he runs or gallops. */
  steer(ahead: number, right: number) {
    this.stick = { ahead, right };
    this.fast = Math.hypot(ahead, right) > 0.95;
  }

  /** The player turned the view with a finger, so it does not come round by itself for a moment. */
  looked() {
    this.calm = 0;
  }

  strike(on: boolean) {
    if (on && this.contest) this.contest.strike();
    else if (on && this.hidden) this.hide(false);
    else this.striking = on;
  }

  get hidden(): boolean {
    return this.use.world.glory.state.hidden;
  }

  /** In plain clothes nobody knows him, and people say what they think. */
  hide(on: boolean) {
    if (on === this.hidden) return;
    this.use.world.issue({ type: 'glory', act: 'hide', on });
    this.use.sound.play('rustle');
  }

  shield(on: boolean) {
    this.order({ act: 'guard', on });
  }

  /** A button of the mouse while it belongs to the king. */
  press(button: number) {
    if (button === 0) this.strike(true);
    if (button === 2 && !this.contest) this.order({ act: 'guard', on: true });
  }

  /** True when the key was meant for the king. */
  key(e: KeyboardEvent): boolean {
    const { code } = e;
    if (e.key === 'Shift') {
      this.fast = true;
      return true;
    }
    if (code in MOVES || code in TURNS) {
      e.preventDefault();
      this.keys.add(code);
      return true;
    }
    if (code === 'Space') {
      // On a button it presses the button, as everywhere.
      if (e.target instanceof HTMLButtonElement) return true;
      e.preventDefault();
      if (!e.repeat) this.strike(true);
      return true;
    }
    // Nothing else matters now but the contest.
    if (this.contest && code !== 'Tab') return code !== 'Escape';
    if (e.repeat) return ['KeyC', 'KeyE', 'KeyF', 'KeyH', 'KeyR', 'Tab'].includes(code);
    switch (code) {
      case 'Tab':
        e.preventDefault();
        if (this.gripped) this.letGo();
        else this.grip();
        return true;
      case 'KeyE': this.act(); return true;
      case 'KeyC': this.hide(!this.hidden); return true;
      case 'KeyF': this.rally(); return true;
      case 'KeyH': this.whistle(); return true;
      case 'KeyR': this.mount(); return true;
      default: {
        const weapon = /^Digit[1-4]$/.test(code) && !useHud.getState().category ? WEAPONS[Number(code[5]) - 1] : null;
        if (weapon) this.arm(weapon);
        return !!weapon;
      }
    }
  }

  arm(weapon: KingWeapon) {
    this.order({ act: 'arm', weapon });
    this.use.sound.play('click');
  }

  mount() {
    const { king } = this.use.world;
    this.hide(false);
    if (!king.state.mounted && Math.hypot(king.state.x - king.state.horse.x, king.state.z - king.state.horse.z) > 2.6) this.whistle();
    else {
      this.order({ act: 'mount' });
      this.use.sound.play('rustle');
    }
  }

  whistle() {
    this.order({ act: 'whistle' });
    this.use.sound.play('info');
  }

  rally() {
    const { state } = this.use.world.king;
    this.order({ act: 'rally', on: !state.rally });
    this.use.sound.play(state.rally ? 'click' : 'horn');
  }

  private get atBorder(): boolean {
    const { world } = this.use;
    const { x, z } = world.king.state;
    return Math.min(x, z, world.map.size - x, world.map.size - z) < BORDER;
  }

  travel(open: boolean) {
    if (open) {
      this.letGo();
      this.release();
    }
    useHud.setState({ travelling: open });
  }

  /** Does what stands on the screen: see `prompt`. */
  act() {
    const { world, inspect, sendTo } = this.use;
    const { king } = world;
    if (!king.stands) return;
    if (world.court.atDuty) {
      world.issue({ type: 'court', act: 'duty' });
      this.use.sound.play('good');
    } else if (world.glory.near) world.issue({ type: 'glory', act: 'explore' });
    else if (world.glory.talker) world.issue({ type: 'glory', act: 'listen', id: world.glory.talker.id });
    else if (king.carcass) this.order({ act: 'take' });
    else if (this.atBorder) this.travel(true);
    else {
      const found = king.ahead();
      const b = found?.type === 'building' ? world.buildings.get(found.id) : undefined;
      if (b && b.progress >= 1 && b.hp >= 100) {
        this.letGo();
        inspect(b.id);
      } else if (found) sendTo(found.type, found.id);
    }
  }

  private prompt(): { key: string; text: string } | null {
    const { world } = this.use;
    const { king } = world;
    const { state: s } = king;
    if (!king.stands || this.contest) return null;
    if (world.court.atDuty) return { key: 'E', text: DUTY[world.court.state.duty!.kind] };
    if (world.glory.near) return { key: 'E', text: 'Explore the ruin' };
    const { talker } = world.glory;
    if (talker) return { key: 'E', text: `Listen to ${talker.life!.name}` };
    if (king.carcass) return { key: 'E', text: 'Take the meat' };
    if (this.atBorder) return { key: 'E', text: 'Ride on to another land' };
    if (!s.mounted && Math.hypot(s.x - s.horse.x, s.z - s.horse.z) < 2.6) return { key: 'R', text: 'Mount your horse' };
    const found = king.ahead();
    if (!found) return null;
    if (found.type === 'node') {
      const n = world.nodes.get(found.id);
      return n ? { key: 'E', text: `Send people to ${JOBS[n.kind]}` } : null;
    }
    const b = world.buildings.get(found.id)!;
    const name = BUILDINGS[b.kind].name.toLowerCase();
    return { key: 'E', text: b.progress < 1 ? `Send people to build the ${name}` : b.hp < 100 ? `Send people to mend the ${name}` : `Manage the ${name}` };
  }

  /** Before each picture: `alpha` is how far it is from the last step of the world to the next. */
  update(dt: number, alpha: number, moving: boolean) {
    if (!this.on) return;
    const { world, rig } = this.use;
    const { state: s } = world.king;
    // Exactly where the king is drawn, so that he does not shake in the picture.
    rig.lookAt(s.prevX + (s.x - s.prevX) * alpha, s.prevZ + (s.z - s.prevZ) * alpha);
    const { eye } = rig;
    rig.lift = this.gripped || useHud.getState().small ? LIFT[0] : LIFT[1];
    this.overlook(dt);
    if (eye) eye.height += ((s.mounted ? 1.72 : 1.2) - eye.height) * (1 - Math.exp(-dt * 6));
    if (!moving) return;
    let [ahead, right, yaw, pitch] = [this.stick.ahead, this.stick.right, 0, 0];
    for (const k of this.keys) {
      if (MOVES[k]) [ahead, right] = [ahead + MOVES[k][0], right + MOVES[k][1]];
      if (TURNS[k]) [yaw, pitch] = [yaw + TURNS[k][0], pitch + TURNS[k][1]];
    }
    this.calm = yaw || pitch ? 0 : this.calm + dt;
    rig.turn(yaw * KEYS * dt, pitch * KEYS * dt);
    // Without the mouse, the view comes round behind him by itself.
    if (eye && !this.gripped && this.calm > 0.6 && ahead > 0 && s.blow === null) rig.turn(Math.atan2(Math.sin(s.facing - eye.yaw), Math.cos(s.facing - eye.yaw)) * (1 - Math.exp(-dt * 1.6)), 0);
    const [f, r] = [rig.ahead, rig.right];
    if (this.contest?.hold) ahead = right = 0;
    const long = Math.hypot(ahead, right) || 1;
    const step = { x: (f.x * ahead + r.x * right) / long, z: (f.z * ahead + r.z * right) / long, fast: this.fast };
    const key = `${step.x.toFixed(2)} ${step.z.toFixed(2)} ${step.fast}`;
    if (key !== this.sent) {
      this.sent = key;
      this.order({ act: 'steer', ...step });
    }
    if (this.striking && !s.cooldown && s.blow === null) this.order({ act: 'strike', facing: this.aim() });
  }

  /** While the player chooses and places buildings, the camera rises so that the ground lies open. */
  private overlook(dt: number) {
    const { eye } = this.use.rig;
    if (!eye) return;
    const { category, placing } = useHud.getState();
    const on = !this.gripped && !!(category || placing);
    if (on !== !!this.before) {
      if (this.before) [eye.wanted, this.goal] = [this.before.wanted, this.before.pitch];
      else [eye.wanted, this.goal] = [Math.max(eye.wanted, OVERLOOK.distance), OVERLOOK.pitch];
      this.before = this.before ? null : { wanted: this.from.wanted, pitch: this.from.pitch };
    } else if (!on && this.goal === null) this.from = { wanted: eye.wanted, pitch: eye.pitch };
    if (this.goal === null) return;
    eye.pitch += (this.goal - eye.pitch) * (1 - Math.exp(-dt * 6));
    if (Math.abs(this.goal - eye.pitch) < 0.01) this.goal = null;
  }

  /** Straight ahead, or at the enemy who is almost there. */
  private aim(): number {
    const { world, rig } = this.use;
    const { state: s } = world.king;
    const w = KING_WEAPONS[s.weapon];
    const straight = this.gripped && rig.eye ? rig.eye.yaw : s.facing;
    const wide = w.shoots ? (this.gripped ? 0.16 : 0.9) : 1.3;
    let [best, least] = [straight, Infinity];
    const look = (p: { x: number; z: number }) => {
      const away = Math.hypot(p.x - s.x, p.z - s.z);
      const to = Math.atan2(p.x - s.x, p.z - s.z);
      const off = Math.abs(Math.atan2(Math.sin(to - straight), Math.cos(to - straight)));
      const score = w.shoots ? off * 20 + away * 0.2 : away;
      if (away < w.range + 0.8 && off < wide && score < least) [best, least] = [to, score];
    };
    for (const o of world.raids.state.raiders) look(o);
    for (const a of world.wildlife.animals.values()) if (!a.dead && !a.swims) look(a);
    return best;
  }

  /** How far the camera can go back before a wall or a mountain is in the way. */
  private free(from: THREE.Vector3, to: THREE.Vector3): number {
    const { bounds, buildings, world } = this.use;
    const way = to.clone().sub(from);
    const long = way.length();
    const ray = new THREE.Ray(from, way.normalize());
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    let least = long;
    for (const b of buildings()) {
      if (distanceTo(b, from.x, from.z) > long || isField(b.kind) || b.progress <= 0) continue;
      bounds(b, box);
      if (box.containsPoint(from) || !ray.intersectBox(box, hit)) continue;
      least = Math.min(least, hit.distanceTo(from));
    }
    const near: Peak[] = world.map.peaks.filter((p) => Math.hypot(p.x - from.x, p.z - from.z) < p.r + long);
    for (let d = 0.5; near.length && d < least; d += 0.4) if (onPeak(near, Math.floor(from.x + ray.direction.x * d), Math.floor(from.z + ray.direction.z * d))) least = d;
    return least;
  }

  /** The king as the view wants him. */
  figure(alpha: number) {
    const { state } = this.use.world.king;
    // In disguise he is drawn like anybody else.
    if (this.hidden) return { ...state, kind: 'villager' as const, weapon: undefined, guard: undefined, heading: state.facing, fast: state.speed > 3.8 };
    return { ...state, heading: state.facing, blow: state.blow === null ? undefined : Math.min(1, (state.blow + alpha) / (BLOW.long * TICKS_PER_SECOND)), fast: state.speed > (state.mounted ? 7.5 : 3.8), ...(this.contest?.kind === 'wrestling' && { grapples: true, working: true, focus: null }) };
  }

  /** What the page shows. It is stored only when something changed. */
  hud() {
    const { world } = this.use;
    const { state: s, followers } = world.king;
    return {
      on: this.on, gripped: this.gripped, hp: Math.max(0, Math.ceil(s.hp)), most: FIGHTERS.king.hp, weapon: s.weapon, mounted: s.mounted, hurt: Math.ceil(s.hurt / TICKS_PER_SECOND),
      rally: s.rally, followers, soldiers: world.units.filter((u) => u.kind !== 'villager').length, foes: s.foes, beasts: s.beasts, prompt: this.on ? this.prompt() : null,
    };
  }

  private push() {
    useHud.setState({ king: this.hud() });
  }
}
