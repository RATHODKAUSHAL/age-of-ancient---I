import type { NodeKind } from '../sim/defs';
import { PATCH, PATCHES } from '../sim/fog';
import { onPeak, Terrain } from '../sim/map';
import type { World } from '../sim/world';
import type { CameraRig } from './CameraRig';
import type { Overlay } from './Overlay';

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
/** Redraws of the picture between two of the land; trees disappear slowly. */
const REPAINT = 40;
/** Tiles from side to side when it shows only the land around the view. */
const NEAR = 230;
const rgb = (r: number, g: number, b: number) => (255 << 24) | (b << 16) | (g << 8) | r;
const BLANK = [rgb(27, 29, 32), rgb(31, 33, 36)];

export class MinimapView {
  private land = document.createElement('canvas');
  private age = REPAINT;
  private turn = -1;
  private image: ImageData;
  /** Whether the whole known land is shown, or only the part around the view. */
  whole = false;
  /** Colours laid over the land. */
  overlay: Overlay | null = null;

  constructor(
    private world: World,
    private rig: CameraRig,
  ) {
    this.land.width = this.land.height = world.map.size;
    this.image = new ImageData(world.map.size, world.map.size);
  }

  private paintLand() {
    const { fog } = this.world;
    const { size, terrain } = this.world.map;
    const dots = new Uint32Array(this.image.data.buffer);
    const land = Object.values(LAND).map((c) => rgb(...c));
    for (let i = 0; i < dots.length; i++) dots[i] = land[terrain[i]];
    for (const p of this.world.map.peaks) {
      for (let z = Math.max(0, Math.floor(p.z - p.r)); z <= Math.min(size - 1, p.z + p.r); z++) {
        for (let x = Math.max(0, Math.floor(p.x - p.r)); x <= Math.min(size - 1, p.x + p.r); x++) {
          // Lit from the left, like the main view.
          if (onPeak([p], x, z)) dots[z * size + x] = x + 0.5 < p.x ? rgb(146, 128, 108) : rgb(98, 84, 72);
        }
      }
    }
    for (const { points } of this.world.map.tracks) {
      for (let k = 1; k < points.length; k++) {
        const [p, q] = [points[k - 1], points[k]];
        const steps = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z));
        for (let s = 0; s <= steps; s++) dots[Math.floor(p.z + ((q.z - p.z) * s) / steps) * size + Math.floor(p.x + ((q.x - p.x) * s) / steps)] = rgb(214, 186, 134);
      }
    }
    for (const n of this.world.nodes.values()) dots[n.z * size + n.x] = rgb(...THINGS[n.kind]);
    for (let cz = 0; cz < PATCHES; cz++) {
      for (let cx = 0; cx < PATCHES; cx++) {
        if (fog.seen[cz * PATCHES + cx]) continue;
        for (let z = cz * PATCH; z < Math.min(size, (cz + 1) * PATCH); z++) for (let x = cx * PATCH; x < Math.min(size, (cx + 1) * PATCH); x++) dots[z * size + x] = BLANK[((x + z) >> 3) & 1];
      }
    }
    this.land.getContext('2d')!.putImageData(this.image, 0, 0);
  }

  /** Middle and width of the part that is shown. */
  private get part(): { x: number; z: number; wide: number } {
    const { size } = this.world.map;
    return this.whole ? { x: size / 2, z: size / 2, wide: size } : { x: this.rig.target.x, z: this.rig.target.z, wide: NEAR };
  }

  /** The map is square, and stands on its corner because the camera looks along its diagonal. */
  draw(c: CanvasRenderingContext2D) {
    const { world, rig } = this;
    const { fog } = world;
    const { width } = c.canvas;
    if (++this.age >= REPAINT || (this.turn !== fog.turn && this.age > 5)) {
      this.paintLand();
      this.age = 0;
      this.turn = fog.turn;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#1d1f22';
    c.fillRect(0, 0, width, width);
    const { x: mx, z: mz, wide } = this.part;
    const k = width / (wide * 2);
    // The middle of the part comes to the middle of the picture.
    c.setTransform(k, -k, k, k, width / 2 - (mx + mz) * k, width / 2 + (mx - mz) * k);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.land, 0, 0);
    if (this.overlay?.name) c.drawImage(this.overlay.canvas, this.overlay.from.x, this.overlay.from.z);
    // Dots keep their size on screen.
    const big = wide / 216;
    const dots = (color: string, list: Iterable<{ x: number; z: number; w?: number; d?: number }>, r: number) => {
      c.fillStyle = color;
      const s = r * big;
      for (const p of list) c.fillRect(p.x - (p.w ? 0 : s), p.z - (p.w ? 0 : s), p.w ?? s * 2, p.d ?? s * 2);
    };
    const seen = <T extends { x: number; z: number }>(list: Iterable<T>) => [...list].filter((p) => fog.knows(p.x, p.z));
    const all = [...world.buildings.values()];
    dots('#5a2413', all.filter((b) => b.kind !== 'canal'), 0);
    dots('#4f9fb8', all.filter((b) => b.kind === 'canal' && b.progress >= 1), 0);
    for (const city of world.rivals.cities) {
      dots('#40203a', city.buildings.filter((b) => b.kind !== 'canal' && !b.crop && fog.knows(b.x, b.z)), 0);
      if (city.met) dots(city.feel[0] <= -25 ? '#ff7d57' : '#e8c2ff', [world.rivals.middle(city)], this.whole ? 3 : 2);
    }
    if (this.whole) dots('#fff6d8', [world.map.spawn], 3);
    dots('#ff8a2a', world.hazards.burning.map((b) => ({ x: b.x + b.w / 2, z: b.z + b.d / 2 })), 3);
    if (world.court.state.duty) dots('#ffc93c', [world.court.state.duty], 2.6);
    dots('#fff6d8', world.units, 1.3);
    if (world.caravan) dots('#7fe0ff', [world.caravan], 2.4);
    dots('#ffffff', world.fleet.state.boats, 1.1);
    dots('#ffd95a', world.fleet.state.voyages.filter((v) => v.phase !== 'away' || v.far), 2.4);
    const marches = world.rivals.marches.filter((m) => !m.from || fog.knows(m.x, m.z));
    dots('#ffd95a', marches.filter((m) => m.kind === 'cart'), 2);
    dots('#ffffff', marches.filter((m) => m.kind === 'army' && !m.from), 3);
    dots('#ff3b1f', marches.filter((m) => m.kind === 'army' && m.from), 3);
    dots('#ff3b1f', seen(world.raids.state.raiders), 2);
    const { from } = world.raids.state;
    if (from) dots('#ff3b1f', [from], 4);
    // What the main view shows.
    c.setTransform(1, 0, 0, 1, 0, 0);
    const u = (rig.target.x + rig.target.z - mx - mz) * k + width / 2;
    const v = (rig.target.z - rig.target.x - mz + mx) * k + width / 2;
    const { across, up } = rig.view;
    const scale = k * Math.SQRT2;
    c.strokeStyle = '#fff3b0';
    c.lineWidth = 3;
    if (!rig.eye) c.strokeRect(u - across * scale, v - up * scale, across * 2 * scale, up * 2 * scale);
    // The king: an arrow that shows where he looks.
    const { state: king } = world.king;
    const ku = (king.x + king.z - mx - mz) * k + width / 2;
    const kv = (king.z - king.x - mz + mx) * k + width / 2;
    const [dx, dz] = [Math.sin(king.facing), Math.cos(king.facing)];
    c.save();
    c.translate(ku, kv);
    c.rotate(Math.atan2(dz - dx, dx + dz));
    c.beginPath();
    const size = rig.eye ? width / 34 : width / 52;
    c.moveTo(size * 1.3, 0);
    c.lineTo(-size, size * 0.85);
    c.lineTo(-size * 0.45, 0);
    c.lineTo(-size, -size * 0.85);
    c.closePath();
    c.fillStyle = '#ffc93c';
    c.strokeStyle = '#2a1608';
    c.lineWidth = Math.max(1, width / 220);
    c.fill();
    c.stroke();
    c.restore();
  }

  /** Go to a point given as a share of the picture's width and height. */
  travel(px: number, py: number) {
    const { x, z, wide } = this.part;
    const sum = (px - 0.5) * 2 * wide;
    const difference = (py - 0.5) * 2 * wide;
    this.rig.lookAt(x + (sum - difference) / 2, z + (sum + difference) / 2);
  }
}
