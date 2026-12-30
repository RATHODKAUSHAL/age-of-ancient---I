import type { CameraRig } from './render/CameraRig';

export interface Spot {
  x: number;
  y: number;
}

/** What one finger moves: the view, or something that lies under it. */
export type Hold = 'view' | 'box' | 'line' | 'ghost';

/** A finger is never quite still. Below this many pixels it is a tap. */
const STILL = 10;

interface Helpers {
  rig: Pick<CameraRig, 'drag' | 'pinch'>;
  size: () => { width: number; height: number };
  /** One finger came down. Says what it will move. */
  hold: (at: Spot) => Hold;
  moved: (hold: Hold, from: Spot, to: Spot) => void;
  /** The finger let go after moving something. */
  drop: (hold: Hold, from: Spot, to: Spot) => void;
  tap: (at: Spot) => void;
  /** A second finger came down, or the touch was broken off: forget what the first one began. */
  cancel: () => void;
}

/** Turns fingers on the picture into gestures: one finger moves the view, two zoom, a tap chooses or gives an order. */
export class TouchPlay {
  private fingers = new Map<number, Spot>();
  private from: Spot = { x: 0, y: 0 };
  private holding: Hold = 'view';
  private moving = false;
  /** There were two fingers. Whatever the last one does now, it is not a tap. */
  private spent = false;

  constructor(private use: Helpers) {}

  down(id: number, at: Spot) {
    this.fingers.set(id, at);
    if (this.fingers.size === 1) {
      this.from = at;
      this.moving = this.spent = false;
      this.holding = this.use.hold(at);
    } else {
      if (!this.spent) this.use.cancel();
      this.spent = this.moving = true;
      this.holding = 'view';
    }
  }

  move(id: number, at: Spot) {
    const old = this.fingers.get(id);
    if (!old) return;
    const { rig, size } = this.use;
    if (this.fingers.size > 1) {
      const [a, b] = this.pair();
      this.fingers.set(id, at);
      const [c, d] = this.pair();
      const { width, height } = size();
      const [mid, next] = [middle(a, b), middle(c, d)];
      rig.drag(next.x - mid.x, next.y - mid.y, height);
      rig.pinch(gap(a, b) / Math.max(1, gap(c, d)), next.x - width / 2, next.y - height / 2, height);
      return;
    }
    if (!this.moving && gap(this.from, at) < STILL) return;
    this.moving = true;
    this.fingers.set(id, at);
    if (this.holding === 'view') rig.drag(at.x - old.x, at.y - old.y, size().height);
    else this.use.moved(this.holding, this.from, at);
  }

  up(id: number, at: Spot) {
    if (!this.fingers.delete(id) || this.fingers.size || this.spent) return;
    if (!this.moving) this.use.tap(this.from);
    else if (this.holding !== 'view') this.use.drop(this.holding, this.from, at);
  }

  /** The browser took the touch away, or a page opened over the game. */
  reset() {
    if (!this.fingers.size) return;
    this.fingers.clear();
    this.use.cancel();
  }

  private pair(): [Spot, Spot] {
    const [a, b] = this.fingers.values();
    return [a, b];
  }
}

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
