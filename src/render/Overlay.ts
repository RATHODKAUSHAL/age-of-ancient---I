import * as THREE from 'three';
import { BUILDINGS } from '../sim/defs';
import { FLOOD_REACH, PLAIN_REACH, Terrain } from '../sim/map';
import { type Building, isField, type World } from '../sim/world';
import { MARKED } from './veil';

export type OverlayName = 'water' | 'happiness' | 'streets' | 'flood';
type Color = readonly [number, number, number, number];

/** Tiles from side to side that are painted at once, around the view. */
const PAINTED = MARKED;
const WAIT = 0.7;
const GOOD: Color = [120, 196, 84, 190];
const BAD: Color = [222, 74, 44, 200];
const WATER: Color = [52, 146, 214, 170];
const DAMP: Color = [70, 160, 214, 92];
const PAVED: Color = [240, 196, 84, 215];
const DRAINED: Color = [74, 176, 214, 225];

/** What the colours mean, for the legend. */
export const OVERLAYS: Record<OverlayName, { name: string; signs: [string, string][] }> = {
  water: { name: 'Water', signs: [['#46a0d6', 'Moist ground: fields grow'], ['#78c454', 'Has water'], ['#de4a2c', 'Too dry, or no well near']] },
  happiness: { name: 'Happiness', signs: [['#78c454', 'Home has all it needs'], ['#e0b04a', 'Something is missing'], ['#de4a2c', 'Much is missing']] },
  streets: { name: 'Streets', signs: [['#4ab0d6', 'Street with a drain'], ['#f0c454', 'Street'], ['#de4a2c', 'Home without a street']] },
  flood: { name: 'Flood risk', signs: [['#4a86de', 'The river floods here'], ['#de4a2c', 'Will be damaged'], ['#78c454', 'Safe on low ground']] },
};

const mix = (t: number): Color => {
  const k = Math.max(0, Math.min(1, t));
  const mid = [224, 176, 74, 200];
  const [a, b, u] = k < 0.5 ? [BAD, mid, k * 2] : [mid, GOOD, k * 2 - 1];
  return [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * u) as unknown as Color;
};

/** Colours laid over the ground that show something one cannot see otherwise. The small map shows the same. */
export class Overlay {
  name: OverlayName | null = null;
  readonly canvas = document.createElement('canvas');
  /** The corner of the painted square. */
  readonly from = { x: 0, z: 0 };
  readonly uniforms: Record<string, THREE.IUniform>;
  private data = new Uint8Array(PAINTED * PAINTED * 4);
  private texture = new THREE.DataTexture(this.data, PAINTED, PAINTED);
  private wait = 0;

  constructor(private world: World) {
    this.canvas.width = this.canvas.height = PAINTED;
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.uniforms = { uMark: { value: this.texture }, uMarkFrom: { value: new THREE.Vector2() }, uMarkOn: { value: 0 } };
  }

  show(name: OverlayName | null) {
    this.name = name;
    this.uniforms.uMarkOn.value = name ? 1 : 0;
    this.wait = 0;
  }

  update(dt: number, at: { x: number; z: number }) {
    if (!this.name) return;
    this.wait -= dt;
    const { from } = this;
    const far = Math.max(Math.abs(at.x - from.x - PAINTED / 2), Math.abs(at.z - from.z - PAINTED / 2)) > PAINTED / 5;
    if (this.wait > 0 && !far) return;
    this.wait = WAIT;
    from.x = Math.round(at.x - PAINTED / 2);
    from.z = Math.round(at.z - PAINTED / 2);
    this.uniforms.uMarkFrom.value.set(from.x, from.z);
    this.paint(this.name);
    this.texture.needsUpdate = true;
    const c = this.canvas.getContext('2d')!;
    c.putImageData(new ImageData(new Uint8ClampedArray(this.data), PAINTED, PAINTED), 0, 0);
  }

  private dot(x: number, z: number, c: Color) {
    const [i, j] = [x - this.from.x, z - this.from.z];
    if (i >= 0 && j >= 0 && i < PAINTED && j < PAINTED) this.data.set(c, (j * PAINTED + i) * 4);
  }

  private area(b: Building, c: Color, room = 0) {
    for (let z = b.z - room; z < b.z + b.d + room; z++) for (let x = b.x - room; x < b.x + b.w + room; x++) this.dot(x, z, c);
  }

  private paint(name: OverlayName) {
    const { world, from, data } = this;
    const { size, terrain, riverDist, moist } = world.map;
    data.fill(0);
    const land = (color: (i: number) => Color | null) => {
      for (let z = Math.max(0, from.z); z < Math.min(size, from.z + PAINTED); z++) {
        for (let x = Math.max(0, from.x); x < Math.min(size, from.x + PAINTED); x++) {
          const i = z * size + x;
          // Nobody can tell what lies in unknown land.
          if (terrain[i] === Terrain.Water || !world.fog.knows(x, z)) continue;
          const c = color(i);
          if (c) this.dot(x, z, c);
        }
      }
    };
    const all = [...world.buildings.values()].filter((b) => b.progress >= 1);
    const homes = all.filter((b) => b.kind === 'house');
    if (name === 'water') {
      land((i) => (moist![i] || riverDist[i] <= PLAIN_REACH ? DAMP : null));
      for (const b of all) {
        if (b.kind === 'house') this.area(b, world.hasWater(b) ? GOOD : BAD, 1);
        else if (isField(b.kind)) this.area(b, world.isDry(b) ? BAD : GOOD);
        else if (b.kind === 'well' || b.kind === 'reservoir' || b.kind === 'canal') this.area(b, WATER, b.kind === 'well' ? 1 : 0);
      }
    } else if (name === 'happiness') {
      for (const b of homes) this.area(b, mix(world.city.comfort(b)), 1);
      for (const b of all) if (b.kind === 'garden' || b.kind === 'temple' || b.kind === 'greatBath' || b.kind === 'well') this.area(b, [...GOOD.slice(0, 3), 110] as unknown as Color, 1);
    } else if (name === 'streets') {
      for (const b of all) if (b.kind === 'house') this.area(b, world.city.beside(b, false) ? GOOD : BAD, 1);
      for (const b of all) if (b.kind === 'road' || b.kind === 'drain') this.area(b, b.kind === 'drain' ? DRAINED : PAVED);
    } else {
      // The closer to the river, the deeper the water.
      land((i) => (riverDist[i] < FLOOD_REACH ? [74, 134, 222, 210 - (150 * riverDist[i]) / FLOOD_REACH] : null));
      for (const b of all) if (world.inFloodZone(b) && b.kind !== 'road' && b.kind !== 'drain' && b.kind !== 'canal') this.area(b, isField(b.kind) ? mix(0.5) : BUILDINGS[b.kind].floodproof ? GOOD : BAD, b.w > 1 && !isField(b.kind) ? 1 : 0);
    }
  }

  dispose() {
    this.texture.dispose();
  }
}
