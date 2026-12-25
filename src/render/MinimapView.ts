import type { NodeKind } from '../sim/defs';
import { onPeak, Terrain } from '../sim/map';
import type { World } from '../sim/world';
import type { CameraRig } from './CameraRig';

const LAND: Record<Terrain, [number, number, number]> = {
  [Terrain.Grass]: [139, 142, 74],
  [Terrain.Dry]: [196, 163, 108],
  [Terrain.Bank]: [178, 146, 98],
  [Terrain.Water]: [63, 134, 158],
  [Terrain.Ford]: [150, 176, 160],
};
const THINGS: Record<NodeKind, [number, number, number]> = {
  tree: [74, 98, 44], bush: [176, 92, 58], stone: [128, 124, 120], clay: [150, 82, 56], copper: [64, 138, 118], gold: [242, 181, 29],
};
/** Seconds between redraws of the land; trees disappear slowly. */
const REPAINT = 40;

export class MinimapView {
  private land = document.createElement('canvas');
  private age = REPAINT;

  constructor(
    private world: World,
    private rig: CameraRig,
  ) {
    this.land.width = this.land.height = world.map.size;
  }

  private paintLand() {
    const { size, terrain } = this.world.map;
    const context = this.land.getContext('2d')!;
    const image = context.createImageData(size, size);
    const dot = (i: number, [r, g, b]: [number, number, number]) => image.data.set([r, g, b, 255], i * 4);
    for (let i = 0; i < size * size; i++) dot(i, LAND[terrain[i] as Terrain]);
    for (const p of this.world.map.peaks) {
      for (let z = Math.floor(p.z - p.r); z <= p.z + p.r; z++) {
        for (let x = Math.floor(p.x - p.r); x <= p.x + p.r; x++) {
          if (x < 0 || z < 0 || x >= size || z >= size || !onPeak([p], x, z)) continue;
          // Lit from the left, like the main view.
          dot(z * size + x, x + 0.5 < p.x ? [146, 128, 108] : [98, 84, 72]);
        }
      }
    }
    for (const n of this.world.nodes.values()) dot(n.z * size + n.x, THINGS[n.kind]);
    context.putImageData(image, 0, 0);
  }

  /** The map is square, and stands on its corner because the camera looks along its diagonal. */
  draw(c: CanvasRenderingContext2D) {
    const { world, rig } = this;
    const { size } = world.map;
    const { width } = c.canvas;
    if (++this.age >= REPAINT) {
      this.paintLand();
      this.age = 0;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, width, width);
    const k = width / (size * 2);
    c.setTransform(k, -k, k, k, 0, width / 2);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.land, 0, 0);
    const dots = (color: string, list: Iterable<{ x: number; z: number; w?: number; d?: number }>, r: number) => {
      c.fillStyle = color;
      for (const p of list) c.fillRect(p.x - (p.w ? 0 : r), p.z - (p.w ? 0 : r), p.w ?? r * 2, p.d ?? r * 2);
    };
    const all = [...world.buildings.values()];
    dots('#5a2413', all.filter((b) => b.kind !== 'canal'), 0);
    dots('#4f9fb8', all.filter((b) => b.kind === 'canal' && b.progress >= 1), 0);
    dots('#fff6d8', world.units, 1.3);
    if (world.caravan) dots('#7fe0ff', [world.caravan], 2.4);
    dots('#ffffff', world.fleet.state.boats, 1.1);
    dots('#ffd95a', world.fleet.state.voyages.filter((v) => v.phase !== 'away'), 2.4);
    dots('#ff3b1f', world.raids.state.raiders, 2);
    const { from } = world.raids.state;
    if (from) dots('#ff3b1f', [from], 4);
    // What the main view shows.
    c.setTransform(1, 0, 0, 1, 0, 0);
    const u = (rig.target.x + rig.target.z) * k;
    const v = (rig.target.z - rig.target.x) * k + width / 2;
    const { across, up } = rig.view;
    const scale = k * Math.SQRT2;
    c.strokeStyle = '#fff3b0';
    c.lineWidth = 3;
    c.strokeRect(u - across * scale, v - up * scale, across * 2 * scale, up * 2 * scale);
  }

  /** Go to a point given as a share of the picture's width and height. */
  travel(px: number, py: number) {
    const { size } = this.world.map;
    const sum = px * 2 * size;
    const difference = (py - 0.5) * 2 * size;
    this.rig.lookAt((sum - difference) / 2, (sum + difference) / 2);
  }
}
