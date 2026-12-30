import { describe, expect, it } from 'vitest';
import { CameraRig } from './render/CameraRig';
import { type Hold, TouchPlay } from './TouchPlay';

const HEIGHT = 800;

function play(hold: Hold = 'view') {
  const seen: string[] = [];
  const rig = new CameraRig(200);
  rig.lookAt(100, 100);
  const touch = new TouchPlay({
    rig,
    size: () => ({ width: 400, height: HEIGHT }),
    hold: () => hold,
    moved: (h) => seen.push(`moved ${h}`),
    drop: (h, from, to) => seen.push(`drop ${h} ${from.x},${from.y} ${to.x},${to.y}`),
    tap: (p) => seen.push(`tap ${p.x},${p.y}`),
    cancel: () => seen.push('cancel'),
  });
  return { touch, rig, seen };
}

describe('fingers', () => {
  it('take a short touch as a tap, even if the finger shakes', () => {
    const { touch, rig, seen } = play();
    touch.down(1, { x: 50, y: 60 });
    touch.move(1, { x: 54, y: 63 });
    touch.up(1, { x: 54, y: 63 });
    expect(seen).toEqual(['tap 50,60']);
    expect(rig.target.x).toBe(100);
  });

  it('pull the ground along with one finger', () => {
    const { touch, rig, seen } = play();
    touch.down(1, { x: 200, y: 400 });
    touch.move(1, { x: 260, y: 400 });
    touch.up(1, { x: 260, y: 400 });
    expect(seen).toEqual([]);
    // The ground went right, so the view went left: towards smaller x and z alike.
    expect(rig.target.x).toBeLessThan(100);
    expect(rig.target.z).toBeCloseTo(rig.target.x);
    expect((100 - rig.target.x) * Math.SQRT2).toBeCloseTo(60 / rig.pixelsPerTile(HEIGHT));
  });

  it('zoom with two, and never tap afterwards', () => {
    const { touch, rig, seen } = play();
    const before = rig.zoomed;
    touch.down(1, { x: 150, y: 400 });
    touch.down(2, { x: 250, y: 400 });
    touch.move(1, { x: 100, y: 400 });
    touch.move(2, { x: 300, y: 400 });
    expect(rig.zoomed).toBeCloseTo(before / 2);
    expect(rig.target.x).toBeCloseTo(100);
    expect(rig.target.z).toBeCloseTo(100);
    touch.up(1, { x: 100, y: 400 });
    touch.up(2, { x: 300, y: 400 });
    expect(seen).toEqual(['cancel']);
  });

  it('draw a box from where they came down', () => {
    const { touch, rig, seen } = play('box');
    touch.down(1, { x: 10, y: 10 });
    touch.move(1, { x: 90, y: 70 });
    touch.up(1, { x: 90, y: 70 });
    expect(seen).toEqual(['moved box', 'drop box 10,10 90,70']);
    expect(rig.target.x).toBe(100);
  });

  it('forget a row of wall when a second finger comes down', () => {
    const { touch, seen } = play('line');
    touch.down(1, { x: 10, y: 10 });
    touch.move(1, { x: 90, y: 70 });
    touch.down(2, { x: 200, y: 200 });
    touch.up(2, { x: 200, y: 200 });
    touch.up(1, { x: 90, y: 70 });
    expect(seen).toEqual(['moved line', 'cancel']);
  });
});
