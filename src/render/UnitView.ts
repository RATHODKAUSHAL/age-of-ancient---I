import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIGHTERS, type FighterKind, type GuardKind, type RaiderKind, type Resource } from '../sim/defs';
import type { Task, Unit, Walker } from '../sim/world';
import { noise } from '../sim/rng';
import type { Ground } from './scenery';
import { bark, bricks, cloth, face, hair, rock, skin, tint, weave } from './textures';

const lump = (r: number, x: number, y: number, z: number, squash = 1) => new THREE.IcosahedronGeometry(r, 1).scale(1, squash, 1).translate(x, y, z);
/** What a load looks like on somebody's head. Built around the point just above the hair. */
const LOADS: Record<Resource, { shape: () => THREE.BufferGeometry; map?: () => THREE.Texture }> = {
  wood: {
    map: bark,
    shape: () => mergeGeometries([[-0.09, 0], [0.09, 0], [0, 0.15]].flatMap(([z, y]) => [
      tint(new THREE.CylinderGeometry(0.085, 0.085, 0.8, 9, 1, true).rotateZ(Math.PI / 2).translate(0, y, z), '#b08a64'),
      ...[-1, 1].map((s) => tint(new THREE.CircleGeometry(0.085, 9).rotateY((s * Math.PI) / 2).translate(s * 0.4, y, z), '#ffd9a0')),
    ])),
  },
  stone: { map: () => rock(36, 6), shape: () => tint(mergeGeometries([lump(0.17, -0.06, 0.05, 0, 0.8), lump(0.13, 0.15, 0.02, 0.05, 0.8), lump(0.1, 0.03, 0.17, 0.03)]), '#ffffff') },
  clay: {
    shape: () => mergeGeometries([
      tint(new THREE.CylinderGeometry(0.25, 0.2, 0.05, 12).translate(0, -0.05, 0), '#b98d52'),
      tint(lump(0.2, 0, 0.03, 0, 0.7), '#8a4d30'), tint(lump(0.1, 0.1, 0.12, 0.03, 0.8), '#9c5a39'),
    ]),
  },
  bricks: {
    map: () => bricks(14, 52, 56),
    shape: () => tint(mergeGeometries([0, 1, 2].flatMap((y) => [-1, 1].map((s) => (y % 2
      ? new THREE.BoxGeometry(0.17, 0.085, 0.36).translate(s * 0.093, y * 0.093, 0)
      : new THREE.BoxGeometry(0.36, 0.085, 0.17).translate(0, y * 0.093, s * 0.093))))), '#ffffff'),
  },
  pottery: {
    shape: () => {
      const pot = (r: number, y: number) => new THREE.Vector2(r, y);
      const body = (points: THREE.Vector2[], color: string) => tint(new THREE.LatheGeometry(points, 14), color);
      return mergeGeometries([
        body([pot(0.001, -0.06), pot(0.1, -0.05), pot(0.19, 0.08)], '#c8653c'),
        body([pot(0.19, 0.08), pot(0.2, 0.13)], '#2b1a14'),
        body([pot(0.2, 0.13), pot(0.17, 0.22), pot(0.08, 0.28)], '#d97a4c'),
        body([pot(0.08, 0.28), pot(0.075, 0.34), pot(0.12, 0.38)], '#2b1a14'),
      ]);
    },
  },
  copper: {
    map: () => rock(24, 30, '#3f9c88'),
    shape: () => tint(mergeGeometries([lump(0.15, -0.07, 0.04, 0), lump(0.12, 0.13, 0.02, 0.05), lump(0.1, 0.02, 0.17, -0.02)]), '#ffb27a'),
  },
  food: {
    map: weave,
    shape: () => mergeGeometries([
      tint(new THREE.CylinderGeometry(0.24, 0.16, 0.17, 12).translate(0, 0.02, 0), '#ffe2b0'),
      ...[[0, 0.13, 0, '#e2b548'], [0.11, 0.12, 0.07, '#c8402c'], [-0.1, 0.12, 0.08, '#d9782e'], [0.02, 0.12, -0.12, '#7c9a3c']].map(([x, y, z, color]) =>
        tint(lump(0.085, x as number, y as number, z as number), color as string)),
    ]),
  },
};

/** What the view needs to know about a person: villagers, guards and raiders alike. */
type Figure = Walker & Pick<Unit, 'id' | 'hp' | 'working' | 'focus' | 'carry'> & {
  kind: FighterKind;
  task?: Task;
  dropId?: number | null;
};

/** Half the villagers are women. It only changes how they look. */
export const isWoman = (u: { id: number; kind: FighterKind }) => u.kind === 'villager' && u.id % 2 === 0;
const isMan = (u: Figure) => !isWoman(u);
const isRaider = (u: Figure) => u.kind === 'bandit' || u.kind === 'bowman' || u.kind === 'brute';
const isGuard = (u: Figure) => u.kind !== 'villager' && !isRaider(u);

const palette = (...colors: string[]) => colors.map((c) => new THREE.Color(c));
const SKIN = palette('#96623f', '#7d4e32', '#a87350', '#88573a');
const SKIRTS = palette('#c4472f', '#2f7f88', '#d08a2a', '#8c3a5e', '#4f7f3f');
const BLOUSES = palette('#e8b84c', '#d9573c', '#3e8f86', '#e9dcc4', '#b7476a');
const SHAWLS = palette('#b23a2a', '#3a6f8c', '#a8742c', '#6d4a7c');
const COTTON = palette('#f6efe0', '#ead9b8', '#f1e6cf');
const UNIFORM: Record<GuardKind | RaiderKind, THREE.Color> = {
  spearman: new THREE.Color('#3f86a0'),
  archer: new THREE.Color('#5f9a4a'),
  slinger: new THREE.Color('#d5a43a'),
  bandit: new THREE.Color('#5a4452'),
  bowman: new THREE.Color('#8a443c'),
  brute: new THREE.Color('#3a3434'),
};
const pick = (colors: THREE.Color[], id: number, salt: number) => colors[Math.floor(noise(id, salt, 17) * colors.length)];
const uniformOr = (colors: THREE.Color[], salt: number) => (u: Figure) =>
  u.kind === 'villager' ? pick(colors, u.id, salt) : UNIFORM[u.kind];
const SIZE: Partial<Record<FighterKind, number>> = { brute: 1.28, spearman: 1.05 };

type ToolKind = 'axe' | 'pick' | 'shovel' | 'hoe' | 'hammer' | 'basket' | 'spear' | 'bow' | 'sling' | 'knife' | 'club';
const WOOD = '#7b5532';
const COPPER = '#c9763f';
const FLINT = '#6f6a66';
const box = (color: string, w: number, h: number, d: number, x: number, y: number, z: number) =>
  tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const spear = (length: number, tip: string) => mergeGeometries([
  box(WOOD, 0.04, 0.04, length, 0, -0.32, 0.25),
  tint(new THREE.ConeGeometry(0.055, 0.22, 4).rotateX(Math.PI / 2).translate(0, -0.32, 0.35 + length / 2), tip),
]);
const bow = () => mergeGeometries([
  tint(new THREE.TorusGeometry(0.34, 0.024, 4, 10, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI / 2).translate(0, -0.32, 0), WOOD),
  box('#e9dfc8', 0.01, 0.68, 0.01, 0, -0.32, 0),
]);
/** Held in the hand, which hangs 0.34 below the shoulder, and pointing forward. */
const TOOLS: Record<ToolKind, () => THREE.BufferGeometry> = {
  axe: () => mergeGeometries([box(WOOD, 0.045, 0.045, 0.62, 0, -0.34, 0.24), box(COPPER, 0.035, 0.24, 0.15, 0, -0.42, 0.5), box(COPPER, 0.05, 0.08, 0.1, 0, -0.33, 0.5)]),
  pick: () => mergeGeometries([box(WOOD, 0.045, 0.045, 0.62, 0, -0.34, 0.24), box(FLINT, 0.05, 0.46, 0.07, 0, -0.4, 0.52)]),
  shovel: () => mergeGeometries([box(WOOD, 0.04, 0.04, 0.7, 0, -0.34, 0.25), box(COPPER, 0.18, 0.03, 0.22, 0, -0.35, 0.68)]),
  hoe: () => mergeGeometries([box(WOOD, 0.04, 0.04, 0.8, 0, -0.34, 0.3), box(COPPER, 0.18, 0.2, 0.03, 0, -0.43, 0.7)]),
  hammer: () => mergeGeometries([box(WOOD, 0.045, 0.045, 0.42, 0, -0.34, 0.15), box(FLINT, 0.1, 0.2, 0.1, 0, -0.35, 0.36)]),
  basket: () => mergeGeometries([
    tint(new THREE.CylinderGeometry(0.15, 0.1, 0.14, 9, 1, true).translate(0.02, -0.42, 0.1), '#c89a58'),
    tint(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 9).translate(0.02, -0.38, 0.1), '#b8432f'),
  ]),
  spear: () => spear(1.4, COPPER),
  bow,
  sling: () => mergeGeometries([box('#cdb48a', 0.025, 0.4, 0.025, 0, -0.5, 0.05), box('#a8694a', 0.11, 0.11, 0.11, 0, -0.72, 0.05)]),
  knife: () => box(FLINT, 0.05, 0.05, 0.4, 0, -0.34, 0.2),
  club: () => mergeGeometries([box(WOOD, 0.07, 0.07, 0.6, 0, -0.34, 0.25), box('#4a3322', 0.17, 0.17, 0.32, 0, -0.34, 0.6)]),
};
const ARMS: Partial<Record<FighterKind, ToolKind>> = {
  spearman: 'spear', archer: 'bow', slinger: 'sling', bandit: 'knife', bowman: 'bow', brute: 'club',
};

/** The tool that goes with the job. Loads are carried home with empty hands. */
export function toolOf(u: Figure): ToolKind | null {
  const own = ARMS[u.kind];
  if (own) return own;
  if (!u.task || u.dropId != null) return null;
  switch (u.task.type) {
    case 'gather':
      return ({ tree: 'axe', stone: 'pick', copper: 'pick', clay: 'shovel', bush: 'basket' } as const)[u.task.kind];
    case 'farm':
      return 'hoe';
    case 'build':
    case 'craft':
      return 'hammer';
    case 'hunt':
    case 'attack':
      return 'spear';
    default:
      return null;
  }
}

const HEALTHY = new THREE.Color('#8fcf5a');
const HURT = new THREE.Color('#e8542f');
const WHITE = new THREE.Color('#ffffff');

interface Part {
  mesh: THREE.InstancedMesh;
  /** Joint the part swings from, and how far it swings when walking. */
  pivot: THREE.Vector3;
  swing: number;
  /** -1 for the arm that holds the tool, 1 for the other, 0 for anything else. */
  arm: number;
  who?: (u: Figure) => boolean;
  color?: (u: Figure) => THREE.Color;
}
type PartOptions = Partial<Pick<Part, 'pivot' | 'swing' | 'arm' | 'who' | 'color'>> & { shadow?: boolean };

interface Pose {
  x: number;
  y: number;
  z: number;
  facing: number;
  stride: number;
  /** 0 standing, 1 walking. */
  effort: number;
  /** 0 resting, 1 working. */
  labour: number;
}

/** Draws every person with one instanced mesh per body part, so large crowds stay cheap. */
export class UnitView {
  readonly group = new THREE.Group();
  /** Called at each stroke of a tool, for sound. */
  onStroke: ((u: Figure, tool: ToolKind | null) => void) | null = null;
  private parts: Part[] = [];
  private rings: THREE.InstancedMesh;
  private loads = new Map<Resource, THREE.InstancedMesh>();
  private bars: THREE.InstancedMesh;
  private tools = new Map<ToolKind, THREE.InstancedMesh>();
  private scale = new THREE.Vector3();
  private barColor = new THREE.Color();
  private poses = new Map<number, Pose>();
  private matrix = new THREE.Matrix4();
  private local = new THREE.Matrix4();

  constructor(
    private capacity: number,
    private ground: Ground,
  ) {
    const lambert = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map });
    const bare = lambert(skin());
    const plain = lambert(cloth('plain'));
    const hemmed = lambert(cloth('stripes'));
    const trefoil = lambert(cloth('trefoil'));
    const locks = lambert(hair());
    trefoil.map!.repeat.set(2, 1);
    const tone = (u: Figure) => pick(SKIN, u.id, 0);
    const cyl = (top: number, bottom: number, h: number, y: number) => new THREE.CylinderGeometry(top, bottom, h, 10).translate(0, y, 0);

    // Everyone: head with a face, neck and limbs.
    this.addPart(new THREE.SphereGeometry(0.125, 14, 10).translate(0, 0.93, 0), lambert(face()), { color: tone });
    this.addPart(cyl(0.05, 0.06, 0.1, 0.8), bare, { color: tone, shadow: false });
    for (const s of [-1, 1]) {
      this.addPart(new THREE.CylinderGeometry(0.05, 0.04, 0.36, 6).translate(0, -0.18, 0), bare, { pivot: new THREE.Vector3(s * 0.08, 0.38, 0), swing: s * 0.7, color: tone });
      this.addPart(new THREE.BoxGeometry(0.08, 0.04, 0.15).translate(0, -0.35, 0.03), bare, { pivot: new THREE.Vector3(s * 0.08, 0.38, 0), swing: s * 0.7, color: tone, shadow: false });
      this.addPart(new THREE.CylinderGeometry(0.042, 0.034, 0.36, 6).translate(0, -0.17, 0), bare, { pivot: new THREE.Vector3(s * 0.18, 0.75, 0), swing: -s * 0.6, arm: s, color: tone });
    }

    // Men: bare chest, a white cotton dhoti and a printed shawl over the left shoulder.
    this.addPart(cyl(0.16, 0.12, 0.32, 0.62), bare, { who: (u) => u.kind === 'villager' && isMan(u), color: tone });
    this.addPart(cyl(0.135, 0.19, 0.3, 0.39), hemmed, { who: isMan, color: uniformOr(COTTON, 1) });
    this.addPart(new THREE.TorusGeometry(0.155, 0.05, 5, 14).scale(1, 1.25, 1).rotateY(Math.PI / 2).rotateZ(-0.75).translate(0, 0.63, 0), trefoil, {
      who: (u) => u.kind === 'villager' && isMan(u), color: (u) => pick(SHAWLS, u.id, 2),
    });
    this.addPart(new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48).translate(0, 0.94, -0.012), locks, { who: isMan });
    // The head band with a round jewel, and the band on the right arm, are those of the "Priest-King".
    const jewel = new THREE.MeshLambertMaterial({ vertexColors: true });
    const manOfTheVillage = (u: Figure) => u.kind === 'villager' && isMan(u);
    this.addPart(mergeGeometries([
      tint(new THREE.CylinderGeometry(0.131, 0.133, 0.03, 14, 1, true).translate(0, 0.985, 0), '#f6e6c0'),
      tint(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 10).rotateX(Math.PI / 2).translate(0, 0.985, 0.132), '#e0a63a'),
    ]), jewel, { who: manOfTheVillage, shadow: false });
    this.addPart(tint(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 8).translate(0, -0.09, 0), '#e0a63a'), jewel, {
      who: manOfTheVillage, pivot: new THREE.Vector3(-0.18, 0.75, 0), swing: 0.6, arm: -1, shadow: false,
    });
    this.addPart(new THREE.SphereGeometry(0.075, 8, 6).scale(1.05, 0.8, 0.7).translate(0, 0.845, 0.065), locks, { who: (u) => isMan(u) && u.id % 3 !== 0, shadow: false });

    // Women: a fitted top, a long printed skirt, a bun, beads and bangles.
    this.addPart(cyl(0.135, 0.1, 0.3, 0.63), plain, { who: isWoman, color: (u) => pick(BLOUSES, u.id, 4) });
    this.addPart(cyl(0.11, 0.24, 0.44, 0.29), trefoil, { who: isWoman, color: (u) => pick(SKIRTS, u.id, 1) });
    this.addPart(new THREE.CylinderGeometry(0.115, 0.115, 0.05, 10).translate(0, 0.5, 0), hemmed, { who: isWoman, color: () => WHITE, shadow: false });
    this.addPart(mergeGeometries([
      new THREE.SphereGeometry(0.136, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.28).translate(0, 0.94, -0.015),
      new THREE.SphereGeometry(0.075, 8, 6).translate(0, 0.97, -0.15),
      new THREE.CylinderGeometry(0.05, 0.03, 0.2, 6).translate(0, 0.82, -0.12),
    ]), locks, { who: isWoman });
    this.addPart(tint(new THREE.TorusGeometry(0.085, 0.02, 5, 14).rotateX(Math.PI / 2 + 0.25).translate(0, 0.775, 0.02), '#e2622f'), jewel, { who: isWoman, shadow: false });
    // Bangles up the arm, like those of the bronze "Dancing Girl".
    this.addPart(mergeGeometries([0.1, 0.15, 0.2, 0.25].map((y) => tint(new THREE.CylinderGeometry(0.052, 0.052, 0.028, 8).translate(0, -y, 0), '#fbf3df'))), jewel, {
      who: isWoman, pivot: new THREE.Vector3(0.18, 0.75, 0), swing: -0.6, arm: 1, shadow: false,
    });

    // Guards and raiders: a tunic in their colour, a belt, and a turban or a hood.
    const armed = (u: Figure) => u.kind !== 'villager';
    this.addPart(cyl(0.165, 0.15, 0.34, 0.62), plain, { who: armed, color: uniformOr(COTTON, 0) });
    this.addPart(tint(cyl(0.16, 0.16, 0.06, 0.49), '#5a3520'), jewel, { who: armed, shadow: false });
    this.addPart(new THREE.TorusGeometry(0.105, 0.045, 6, 14).rotateX(Math.PI / 2 - 0.12).translate(0, 1.0, 0), plain, { who: isGuard, color: uniformOr(COTTON, 0) });
    this.addPart(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62).rotateX(-0.42).translate(0, 0.93, -0.015), plain, { who: isRaider, color: uniformOr(COTTON, 0) });

    const overlay = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    this.rings = overlay(
      new THREE.RingGeometry(0.34, 0.42, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0.95, depthWrite: false }),
    );
    for (const [resource, { shape, map }] of Object.entries(LOADS) as [Resource, (typeof LOADS)[Resource]][]) {
      const mesh = overlay(shape(), new THREE.MeshLambertMaterial({ vertexColors: true, map: map?.() ?? null, side: THREE.DoubleSide }));
      mesh.castShadow = true;
      this.loads.set(resource, mesh);
    }
    this.bars = overlay(new THREE.PlaneGeometry(0.7, 0.08), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }));
    this.bars.renderOrder = 4;
    this.bars.setColorAt(0, HEALTHY);
    for (const kind of Object.keys(TOOLS) as ToolKind[]) {
      const mesh = overlay(TOOLS[kind](), jewel);
      mesh.castShadow = true;
      this.tools.set(kind, mesh);
    }
  }

  private addPart(geometry: THREE.BufferGeometry, material: THREE.Material, options: PartOptions) {
    const mesh = new THREE.InstancedMesh(geometry, material, this.capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = options.shadow ?? true;
    mesh.frustumCulled = false;
    if (options.color) mesh.setColorAt(0, WHITE);
    this.group.add(mesh);
    this.parts.push({ mesh, pivot: options.pivot ?? new THREE.Vector3(), swing: options.swing ?? 0, arm: options.arm ?? 0, who: options.who, color: options.color });
  }

  position(id: number): Pose | undefined {
    return this.poses.get(id);
  }

  /** `alpha` is how far we are between the previous tick and the current one. */
  update(units: readonly Figure[], selected: Set<number>, alpha: number, dt: number, camera: THREE.Camera) {
    const everything = [...this.parts.map((p) => p.mesh), ...this.tools.values(), this.rings, ...this.loads.values(), this.bars];
    for (const mesh of everything) mesh.count = 0;
    if (this.poses.size > units.length + 40) {
      const alive = new Set(units.map((u) => u.id));
      for (const id of this.poses.keys()) if (!alive.has(id)) this.poses.delete(id);
    }
    for (const u of units.slice(0, this.capacity)) {
      let pose = this.poses.get(u.id);
      if (!pose) {
        pose = { x: u.x, y: 0, z: u.z, facing: 0, stride: u.id * 1.7, effort: 0, labour: 0 };
        this.poses.set(u.id, pose);
      }
      pose.x = u.prevX + (u.x - u.prevX) * alpha;
      pose.z = u.prevZ + (u.z - u.prevZ) * alpha;
      pose.y = this.ground.heightAt(pose.x, pose.z);

      const tool = toolOf(u);
      const walking = u.path.length > 0;
      const ahead = walking ? u.path[0] : u.working ? u.focus : null;
      if (ahead) {
        const wanted = Math.atan2(ahead.x - u.x, ahead.z - u.z);
        const turn = Math.atan2(Math.sin(wanted - pose.facing), Math.cos(wanted - pose.facing));
        pose.facing += turn * (1 - Math.exp(-dt * 12));
        const beat = Math.floor((pose.stride - Math.PI / 2) / (Math.PI * 2));
        pose.stride += dt * (walking ? 10 : 7);
        // The tool lands as the arm swings lowest.
        if (!walking && Math.floor((pose.stride - Math.PI / 2) / (Math.PI * 2)) > beat) this.onStroke?.(u, tool);
      }
      pose.effort += ((walking ? 1 : 0) - pose.effort) * (1 - Math.exp(-dt * 10));
      pose.labour += ((u.working && !walking ? 1 : 0) - pose.labour) * (1 - Math.exp(-dt * 8));

      const chop = (-1.1 + Math.sin(pose.stride) * 0.75) * pose.labour;
      const swing = Math.sin(pose.stride) * pose.effort;
      const bob = Math.abs(Math.cos(pose.stride)) * 0.035 * pose.effort;
      const size = (SIZE[u.kind] ?? 1) * (isWoman(u) ? 0.95 : 1);
      this.scale.setScalar(size);
      for (const part of this.parts) {
        const { mesh, pivot, swing: amount, arm } = part;
        if (part.who && !part.who(u)) continue;
        this.matrix.makeRotationY(pose.facing).scale(this.scale).setPosition(pose.x, pose.y + bob, pose.z);
        if (amount) {
          this.local.makeRotationX(swing * amount + (arm ? chop : 0)).setPosition(pivot);
          this.matrix.multiply(this.local);
        }
        if (part.color) mesh.setColorAt(mesh.count, part.color(u));
        mesh.setMatrixAt(mesh.count++, this.matrix);
        // The bare arm holds the tool; bands on it do not.
        if (tool && arm === -1 && !part.who) {
          const held = this.tools.get(tool)!;
          held.setMatrixAt(held.count++, this.matrix);
        }
      }
      const full = FIGHTERS[u.kind].hp;
      if (u.hp < full) {
        const left = Math.max(0.05, u.hp / full);
        this.matrix.compose(this.scale.set(pose.x, pose.y + 1.35 * size, pose.z), camera.quaternion, new THREE.Vector3(left, 1, 1));
        this.bars.setColorAt(this.bars.count, this.barColor.lerpColors(HURT, HEALTHY, left));
        this.bars.setMatrixAt(this.bars.count++, this.matrix);
      }
      if (u.carry) {
        const load = this.loads.get(u.carry.resource)!;
        this.matrix.makeRotationY(pose.facing).setPosition(pose.x, pose.y + bob + 1.14, pose.z);
        load.setMatrixAt(load.count++, this.matrix);
      }
      if (selected.has(u.id)) {
        this.matrix.makeTranslation(pose.x, Math.max(pose.y, this.ground.waterLevel) + 0.04, pose.z);
        this.rings.setMatrixAt(this.rings.count++, this.matrix);
      }
    }
    for (const mesh of everything) {
      mesh.visible = mesh.count > 0;
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
export type { ToolKind };
