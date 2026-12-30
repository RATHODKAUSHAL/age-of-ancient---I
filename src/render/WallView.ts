import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Building } from '../sim/world';
import { Builder, type Materials } from './buildingModels';
import { type Joins, stoneWall, woodWall } from './defences';

type Material = keyof Materials;
/** Walls are joined into one mesh for each surface, in blocks of this many tiles. */
const BLOCK = 16;
const PARTS = ['position', 'normal', 'uv', 'color'] as const;

interface Piece {
  key: string;
  x: number;
  y: number;
  z: number;
  shapes: Map<Material, THREE.BufferGeometry>;
}

/** Sound city walls. Each piece differs, yet a long wall costs only a few draws. */
export class WallView {
  readonly group = new THREE.Group();
  private pieces = new Map<number, Piece>();
  private blocks = new Map<string, THREE.Mesh[]>();

  constructor(private materials: Materials) {}

  /** Takes the walls as they now are. At most `most` new pieces are made at once; false when some are left for later. */
  update(walls: readonly { b: Building; joins: Joins; key: string; y: number }[], most: number): boolean {
    const stale = new Set<string>();
    const place = (p: { x: number; z: number }) => `${Math.floor(p.x / BLOCK)},${Math.floor(p.z / BLOCK)}`;
    const now = new Set(walls.map(({ b }) => b.id));
    for (const [id, piece] of this.pieces) {
      if (now.has(id)) continue;
      stale.add(place(piece));
      this.pieces.delete(id);
    }
    let made = 0;
    let whole = true;
    for (const { b, joins, key, y } of walls) {
      if (this.pieces.get(b.id)?.key === key) continue;
      if (made >= most) {
        whole = false;
        break;
      }
      made++;
      const m = new Builder();
      (b.kind === 'wall' ? stoneWall : woodWall)(m, joins);
      const shapes = new Map([...m.parts].map(([name, list]) => [name, mergeGeometries(list)]));
      const piece = { key, x: b.x + 0.5, y, z: b.z + 0.5, shapes };
      this.pieces.set(b.id, piece);
      stale.add(place(piece));
    }
    if (!stale.size) return whole;
    const members = new Map<string, Piece[]>();
    for (const p of this.pieces.values()) {
      const at = place(p);
      if (stale.has(at)) members.get(at)?.push(p) ?? members.set(at, [p]);
    }
    for (const at of stale) {
      for (const mesh of this.blocks.get(at) ?? []) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
      }
      this.blocks.delete(at);
      const mine = members.get(at);
      if (mine) this.blocks.set(at, this.join(mine));
    }
    return whole;
  }

  private join(pieces: Piece[]): THREE.Mesh[] {
    const names = new Set(pieces.flatMap((p) => [...p.shapes.keys()]));
    return [...names].map((name) => {
      const mine = pieces.filter((p) => p.shapes.has(name));
      const count = mine.reduce((sum, p) => sum + p.shapes.get(name)!.attributes.position.count, 0);
      const g = new THREE.BufferGeometry();
      for (const part of PARTS) {
        const first = mine[0].shapes.get(name)!.attributes[part];
        if (!first) continue;
        const all = new Float32Array(count * first.itemSize);
        let at = 0;
        for (const p of mine) {
          const { array } = p.shapes.get(name)!.attributes[part];
          all.set(array, at);
          if (part === 'position') for (let i = at; i < at + array.length; i += 3) {
            all[i] += p.x;
            all[i + 1] += p.y;
            all[i + 2] += p.z;
          }
          at += array.length;
        }
        g.setAttribute(part, new THREE.BufferAttribute(all, first.itemSize));
      }
      const places = new Float32Array(count * 2);
      let at = 0;
      for (const p of mine) {
        const n = p.shapes.get(name)!.attributes.position.count;
        for (let i = 0; i < n; i++, at += 2) {
          places[at] = p.y;
          places[at + 1] = 1;
        }
      }
      g.setAttribute('aPlace', new THREE.BufferAttribute(places, 2));
      const mesh = new THREE.Mesh(g, this.materials[name]);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    });
  }
}
