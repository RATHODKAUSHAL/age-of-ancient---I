import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIGHTERS, type FighterKind, type GuardKind, type RaiderKind, type Resource } from '../sim/defs';
import type { Task, Unit, Walker } from '../sim/world';
import { noise } from '../sim/rng';
import { horse, type Beast } from './beasts';
import { type Gait, moveBeast } from './AnimalView';
import { join, onBone, Rig, simpler, turnTo } from './creature';
import { armour, beard, blouse, dhoti, HAND, hood, longHair, man, manJewels, shawl, shield, shortHair, SKELETON, skirt, tunic, turban, veil, woman, womanJewels } from './people';
import type { Ground } from './scenery';
import { bark, bricks, cloth, face, hair, rock, tint, weave } from './textures';
import { DISTANT, type Window } from './CameraRig';

const lump = (r: number, x: number, y: number, z: number, squash = 1) => new THREE.IcosahedronGeometry(r, 1).scale(1, squash, 1).translate(x, y, z);
/** A flat basket heaped with small things. */
const basket = (color: string, size: number) => mergeGeometries([
  tint(new THREE.CylinderGeometry(0.23, 0.17, 0.09, 12).translate(0, -0.02, 0), '#b98d52'),
  ...Array.from({ length: 14 }, (_, i) => tint(lump(size, Math.cos(i * 2.4) * 0.045 * Math.sqrt(i), 0.05 + (i < 5 ? 0.04 : 0), Math.sin(i * 2.4) * 0.045 * Math.sqrt(i)), color)),
]);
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
  fish: {
    map: weave,
    shape: () => mergeGeometries([
      tint(new THREE.CylinderGeometry(0.25, 0.18, 0.1, 12).translate(0, -0.02, 0), '#ffe2b0'),
      ...[-0.11, 0, 0.11].flatMap((x, i) => [
        tint(new THREE.SphereGeometry(0.055, 8, 6).scale(1, 0.7, 3.4).rotateY(0.25 * (i - 1)).translate(x, 0.07 + (i % 2) * 0.03, 0), i % 2 ? '#b9c6c4' : '#8fa6a8'),
        tint(new THREE.ConeGeometry(0.06, 0.09, 4).scale(0.35, 1, 1).rotateX(Math.PI / 2).translate(x - 0.05 * (i - 1), 0.07 + (i % 2) * 0.03, -0.21), '#7a8f92'),
      ]),
    ]),
  },
  meat: {
    shape: () => mergeGeometries([
      tint(new THREE.CylinderGeometry(0.25, 0.2, 0.05, 12).translate(0, -0.04, 0), '#b98d52'),
      tint(lump(0.15, -0.05, 0.05, 0, 0.75), '#a8443a'), tint(lump(0.1, 0.11, 0.05, 0.04, 0.8), '#c0564a'), tint(lump(0.05, -0.07, 0.13, 0.05, 0.6), '#efd2bf'),
      tint(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6).rotateZ(Math.PI / 2.4).translate(0.16, 0.1, 0), '#f0e6d4'),
    ]),
  },
  milk: {
    shape: () => mergeGeometries([
      tint(new THREE.LatheGeometry([[0.001, -0.06], [0.12, -0.04], [0.18, 0.08], [0.15, 0.2], [0.11, 0.25]].map(([x, y]) => new THREE.Vector2(x, y)), 14), '#c8653c'),
      tint(new THREE.CircleGeometry(0.115, 12).rotateX(-Math.PI / 2).translate(0, 0.24, 0), '#fffaf0'),
    ]),
  },
  gold: {
    shape: () => mergeGeometries([
      tint(new THREE.CylinderGeometry(0.22, 0.16, 0.1, 12).translate(0, -0.02, 0), '#b98d52'),
      ...[[0, 0.07, 0, 0.1], [0.1, 0.05, 0.05, 0.07], [-0.09, 0.05, 0.06, 0.075], [0.02, 0.05, -0.1, 0.07], [0, 0.15, 0.02, 0.055]].map(([x, y, z, q]) => tint(lump(q, x, y, z, 0.8), '#f6bd34')),
    ]),
  },
  cotton: {
    map: weave,
    shape: () => mergeGeometries([
      tint(new THREE.CylinderGeometry(0.24, 0.17, 0.15, 12).translate(0, 0.01, 0), '#ffe2b0'),
      ...[[0, 0.15, 0, 0.13], [0.11, 0.11, 0.07, 0.1], [-0.11, 0.11, 0.05, 0.1], [0.01, 0.11, -0.12, 0.1]].map(([x, y, z, r]) => tint(lump(r, x, y, z, 0.8), '#ffffff')),
    ]),
  },
  cloth: {
    shape: () => mergeGeometries(['#b8322a', '#2f5f9c', '#e3b04a'].map((color, i) => tint(new THREE.BoxGeometry(0.4, 0.08, 0.27).translate(0, i * 0.085, 0), color))),
  },
  beads: { shape: () => basket('#c8402c', 0.045) },
  bangles: { shape: () => basket('#f4ead8', 0.06) },
  seals: { shape: () => basket('#d9cdb4', 0.055) },
  vessels: {
    shape: () => mergeGeometries([
      tint(new THREE.LatheGeometry([[0.001, -0.06], [0.14, -0.04], [0.21, 0.07], [0.17, 0.17], [0.19, 0.22]].map(([x, y]) => new THREE.Vector2(x, y)), 14), '#c9773f'),
      tint(new THREE.CircleGeometry(0.17, 12).rotateX(-Math.PI / 2).translate(0, 0.19, 0), '#5a2c16'),
    ]),
  },
};

/** What the view needs to know about a person: villagers, soldiers and raiders alike. */
type Figure = Walker & Pick<Unit, 'id' | 'hp' | 'working' | 'focus' | 'carry'> & {
  kind: FighterKind;
  task?: Task;
  ploughing?: boolean;
  dropId?: number | null;
};

/** Half the villagers are women. It only changes how they look. */
export const isWoman = (u: { id: number; kind: FighterKind }) => u.kind === 'villager' && u.id % 2 === 0;
const isMan = (u: Figure) => !isWoman(u);
const isVillageMan = (u: Figure) => u.kind === 'villager' && u.id % 2 === 1;
const isRaider = (u: Figure) => u.kind === 'bandit' || u.kind === 'bowman' || u.kind === 'brute';
const isArmed = (u: Figure) => u.kind !== 'villager';
const isGuard = (u: Figure) => isArmed(u) && !isRaider(u);
const isVeiled = (u: Figure) => isWoman(u) && u.id % 6 === 0;

const palette = (...colors: string[]) => colors.map((c) => new THREE.Color(c));
const SKIN = palette('#b27a52', '#96603d', '#c08a60', '#a56c48');
const SKIRTS = palette('#c4472f', '#2f7f88', '#d08a2a', '#8c3a5e', '#4f7f3f');
const BLOUSES = palette('#e8b84c', '#d9573c', '#3e8f86', '#e9dcc4', '#b7476a');
const SHAWLS = palette('#b23a2a', '#3a6f8c', '#a8742c', '#6d4a7c');
const COTTON = palette('#fbf6ea', '#efe0c0', '#f7eed8');
const UNIFORM: Record<GuardKind | RaiderKind, THREE.Color> = {
  swordsman: new THREE.Color('#c23b2e'),
  spearman: new THREE.Color('#3f86a0'),
  horseman: new THREE.Color('#e0a02e'),
  archer: new THREE.Color('#5f9a4a'),
  slinger: new THREE.Color('#b77fc0'),
  bandit: new THREE.Color('#5a4452'),
  bowman: new THREE.Color('#8a443c'),
  brute: new THREE.Color('#3a3434'),
};
const pick = (colors: THREE.Color[], id: number, salt: number) => colors[Math.floor(noise(id, salt, 17) * colors.length)];
const uniform = (u: Figure) => (u.kind === 'villager' ? WHITE : UNIFORM[u.kind]);
const SIZE: Partial<Record<FighterKind, number>> = { brute: 1.28, spearman: 1.05, swordsman: 1.05 };

type ToolKind = 'sickle' | 'axe' | 'pick' | 'shovel' | 'hoe' | 'hammer' | 'basket' | 'spear' | 'bow' | 'sling' | 'knife' | 'club' | 'sword';
const WOOD = '#7b5532';
const COPPER = '#d08a4c';
const FLINT = '#6f6a66';
/** Tools are built around the hand, pointing forward. */
const box = (color: string, w: number, h: number, d: number, x: number, y: number, z: number) =>
  tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const pole = (length: number, z: number, r = 0.016) => tint(new THREE.CylinderGeometry(r * 0.85, r, length, 7).rotateX(Math.PI / 2).translate(0, 0, z), WOOD);
const TOOLS: Record<ToolKind, () => THREE.BufferGeometry> = {
  axe: () => join([pole(0.56, 0.17), box(COPPER, 0.024, 0.13, 0.1, 0, -0.08, 0.4), box(COPPER, 0.034, 0.06, 0.07, 0, 0, 0.4), box('#f0c088', 0.01, 0.15, 0.03, 0, -0.14, 0.4).scale(1, 1, 1)]),
  pick: () => join([pole(0.56, 0.17), tint(new THREE.ConeGeometry(0.03, 0.22, 5).rotateZ(Math.PI).translate(0, -0.12, 0.42), FLINT), tint(new THREE.ConeGeometry(0.03, 0.16, 5).translate(0, 0.09, 0.42), FLINT)]),
  shovel: () => join([pole(0.66, 0.2), box(COPPER, 0.13, 0.016, 0.17, 0, -0.01, 0.58)]),
  hoe: () => join([pole(0.74, 0.24), box(COPPER, 0.13, 0.15, 0.018, 0, -0.08, 0.6)]),
  hammer: () => join([pole(0.36, 0.1), tint(new THREE.CylinderGeometry(0.042, 0.048, 0.14, 8).translate(0, -0.01, 0.27), FLINT)]),
  basket: () => join([
    tint(new THREE.CylinderGeometry(0.12, 0.08, 0.11, 12, 1, true).translate(0.02, -0.09, 0.06), '#c89a58'),
    tint(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 12).translate(0.02, -0.06, 0.06), '#b8432f'),
    tint(new THREE.TorusGeometry(0.09, 0.008, 5, 14, Math.PI).translate(0.02, -0.045, 0.06), '#94683a'),
  ]),
  spear: () => join([pole(1.35, 0.18, 0.015), tint(new THREE.ConeGeometry(0.034, 0.17, 4).scale(1, 1, 0.45).rotateX(Math.PI / 2).translate(0, 0, 0.94), COPPER), tint(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 7).rotateX(Math.PI / 2).translate(0, 0, 0.84), '#b8432f')]),
  sword: () => join([
    tint(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 7).rotateX(Math.PI / 2), '#4a2c1a'), box('#e0b24a', 0.022, 0.1, 0.022, 0, 0, 0.06),
    tint(new THREE.SphereGeometry(0.02, 8, 6).translate(0, 0, -0.06), '#e0b24a'),
    tint(new THREE.CylinderGeometry(0.026, 0.032, 0.36, 4).scale(0.3, 1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.25), '#e8e2d6'),
    tint(new THREE.ConeGeometry(0.026, 0.12, 4).scale(0.3, 1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.49), '#fbf7ec'),
  ]),
  bow: () => join([
    tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.36, -0.1], [0, -0.22, 0.02], [0, 0, 0.0], [0, 0.22, 0.02], [0, 0.36, -0.1]].map((p) => new THREE.Vector3(...p as [number, number, number]))), 16, 0.013, 6), WOOD),
    box('#efe6d0', 0.005, 0.71, 0.005, 0, 0, -0.1),
    tint(new THREE.CylinderGeometry(0.005, 0.005, 0.44, 4).rotateX(Math.PI / 2).translate(0, 0.01, 0.06), '#5a3d24'),
  ]),
  sling: () => join([box('#cdb48a', 0.012, 0.3, 0.012, 0, -0.16, 0.02), tint(new THREE.SphereGeometry(0.035, 8, 6).translate(0, -0.33, 0.02), '#a89f98')]),
  knife: () => join([pole(0.1, 0, 0.014), tint(new THREE.ConeGeometry(0.024, 0.24, 4).scale(0.35, 1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.17), '#cfc9bd')]),
  sickle: () => join([pole(0.14, 0, 0.016), tint(new THREE.TorusGeometry(0.13, 0.012, 4, 12, Math.PI * 1.1).scale(1, 1, 0.5).rotateX(Math.PI / 2).rotateY(1.2).translate(-0.06, 0, 0.18), COPPER)]),
  club: () => join([pole(0.5, 0.15, 0.024), tint(new THREE.CylinderGeometry(0.075, 0.045, 0.28, 9).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#4a3322'), ...[0, 1, 2, 3].map((i) => tint(new THREE.ConeGeometry(0.014, 0.05, 4).translate(0, 0.09, 0).rotateZ(i * 1.57).translate(0, 0, 0.54), '#cfc9bd'))]),
};
const ARMS: Partial<Record<FighterKind, ToolKind>> = {
  swordsman: 'sword', spearman: 'spear', horseman: 'sword', archer: 'bow', slinger: 'sling', bandit: 'knife', bowman: 'bow', brute: 'club',
};

/** The tool that goes with the job. Loads are carried home with empty hands. */
export function toolOf(u: Figure, stage?: string): ToolKind | null {
  const own = ARMS[u.kind];
  if (own) return own;
  if (!u.task || u.dropId != null) return null;
  switch (u.task.type) {
    case 'gather':
      return ({ tree: 'axe', stone: 'pick', copper: 'pick', gold: 'pick', clay: 'shovel', bush: 'basket' } as const)[u.task.kind];
    case 'farm':
      if (u.ploughing) return null;
      return stage === 'ripe' ? 'sickle' : stage === 'sow' ? 'basket' : 'hoe';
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
const CYCLE = Math.PI * 2;
/** How far the legs swing. A long skirt allows only short steps. */
const swingOf = (u: Figure) => (isWoman(u) ? 0.42 : 0.56);
/** Ground covered by two steps, for each unit of swing. */
const STRIDE = 1.9;
/** How high a rider sits above the ground, compared to someone standing. */
const SADDLE = 0.47;

interface Part {
  mesh: THREE.InstancedMesh;
  who: (u: Figure) => boolean;
  color?: (u: Figure) => THREE.Color;
}

interface Look {
  x: number;
  y: number;
  z: number;
  facing: number;
  /** Angle within the current step, or within the current stroke of work. */
  stride: number;
  /** 0 standing, 1 walking. */
  effort: number;
  /** 0 resting, 1 working. */
  labour: number;
  time: number;
  horse?: Gait;
}

/** Draws every person with one instanced mesh per garment, all bent by the same bones, so crowds stay cheap. */
export class UnitView {
  readonly group = new THREE.Group();
  /** Called at each stroke of a tool, for sound. */
  onStroke: ((u: Figure, tool: ToolKind | null) => void) | null = null;
  /** What is happening on the field someone works on: it decides the tool. */
  stageOf: ((field: number) => string | undefined) | null = null;
  private rig: Rig;
  private parts: Part[] = [];
  private horses: { rig: Rig; beast: Beast; meshes: THREE.InstancedMesh[] } | null = null;
  private rings: THREE.InstancedMesh;
  private loads = new Map<Resource, THREE.InstancedMesh>();
  private bars: THREE.InstancedMesh;
  private tools = new Map<ToolKind, THREE.InstancedMesh>();
  private scale = new THREE.Vector3();
  private barColor = new THREE.Color();
  private looks = new Map<number, Look>();
  private matrix = new THREE.Matrix4();

  constructor(
    private capacity: number,
    private ground: Ground,
    riders: boolean,
  ) {
    this.rig = new Rig(SKELETON, capacity);
    const lambert = (map: THREE.Texture | null, twoSided = false) => new THREE.MeshLambertMaterial({ map, vertexColors: true, side: twoSided ? THREE.DoubleSide : THREE.FrontSide });
    const add = (shape: () => THREE.BufferGeometry, material: THREE.Material, who: Part['who'], color?: Part['color'], shadow = true) => {
      const mesh = this.rig.part(shape(), material, shadow, simpler(shape));
      mesh.receiveShadow = true;
      if (color) mesh.setColorAt(0, WHITE);
      this.group.add(mesh);
      this.parts.push({ mesh, who, color });
    };
    const tone = (u: Figure) => pick(SKIN, u.id, 0);
    add(man, lambert(face('man')), isMan, tone);
    add(woman, lambert(face('woman')), isWoman, tone);
    add(dhoti, lambert(cloth('stripes')), isVillageMan, (u) => pick(COTTON, u.id, 1));
    add(shawl, lambert(cloth('trefoil')), isVillageMan, (u) => pick(SHAWLS, u.id, 2));
    add(shortHair, lambert(hair()), isVillageMan);
    add(beard, lambert(hair()), (u) => isMan(u) && u.id % 3 !== 0, undefined, false);
    add(manJewels, lambert(null), isVillageMan, undefined, false);
    add(blouse, lambert(cloth('plain')), isWoman, (u) => pick(BLOUSES, u.id, 4));
    add(skirt, lambert(cloth('hem'), true), isWoman, (u) => pick(SKIRTS, u.id, 1));
    add(longHair, lambert(hair()), isWoman);
    add(veil, lambert(cloth('trefoil')), isVeiled, (u) => pick(SHAWLS, u.id, 2));
    add(womanJewels, lambert(null), isWoman, undefined, false);
    add(tunic, lambert(cloth('plain')), isArmed, uniform);
    add(armour, lambert(null, true), isArmed);
    if (riders) add(turban, lambert(cloth('plain')), isGuard, uniform);
    else add(hood, lambert(cloth('plain')), isRaider, uniform);
    if (riders) add(shield, lambert(null, true), (u) => u.kind === 'swordsman' || u.kind === 'spearman' || u.kind === 'horseman');
    if (riders) {
      const beast = horse();
      const plain = simpler(horse);
      const rig = new Rig(beast.bones, capacity);
      this.horses = { rig, beast, meshes: beast.parts.map(({ geometry, map }, i) => {
        const mesh = rig.part(geometry, lambert(map, true), true, plain.parts[i].geometry);
        mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      }) };
    }
    for (const kind of Object.keys(TOOLS) as ToolKind[]) {
      const left = kind === 'bow';
      const mesh = this.rig.part(onBone(TOOLS[kind]().translate(left ? -HAND[0] : HAND[0], HAND[1], HAND[2]), left ? 12 : 11), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      this.group.add(mesh);
      this.tools.set(kind, mesh);
    }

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
  }

  position(id: number): Look | undefined {
    return this.looks.get(id);
  }

  dispose() {
    this.rig.dispose();
    this.horses?.rig.dispose();
  }

  /** `alpha` is how far we are between the previous tick and the current one. */
  update(units: readonly Figure[], selected: Set<number>, alpha: number, dt: number, camera: THREE.Camera, window: Window) {
    const distant = window.zoom > DISTANT;
    const overlays = [this.rings, ...this.loads.values(), this.bars];
    for (const mesh of overlays) mesh.count = 0;
    this.rig.begin(distant);
    this.horses?.rig.begin(distant);
    if (this.looks.size > units.length + 40) {
      const alive = new Set(units.map((u) => u.id));
      for (const id of this.looks.keys()) if (!alive.has(id)) this.looks.delete(id);
    }
    for (const u of units.slice(0, this.capacity)) {
      let look = this.looks.get(u.id);
      if (!look) {
        look = { x: u.x, y: 0, z: u.z, facing: 0.6, stride: u.id * 1.7, effort: 0, labour: 0, time: u.id * 3.1 };
        this.looks.set(u.id, look);
      }
      const x = u.prevX + (u.x - u.prevX) * alpha;
      const z = u.prevZ + (u.z - u.prevZ) * alpha;
      const moved = Math.min(0.5, Math.hypot(x - look.x, z - look.z));
      look.x = x;
      look.z = z;
      look.y = this.ground.footingAt(x, z);
      const tool = toolOf(u, u.task?.type === 'farm' ? this.stageOf?.(u.task.id) : undefined);
      this.live(u, look, moved, dt, tool);
      if (Math.hypot(x - window.x, z - window.z) > window.r) continue;
      this.draw(u, look, tool, selected.has(u.id), camera);
    }
    this.rig.end();
    this.horses?.rig.end();
    for (const mesh of overlays) {
      mesh.visible = mesh.count > 0;
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private live(u: Figure, look: Look, moved: number, dt: number, tool: ToolKind | null) {
    const walking = u.path.length > 0;
    const ahead = walking ? u.path[0] : u.working ? u.focus : null;
    look.time += dt;
    if (ahead && dt) {
      look.facing = turnTo(look.facing, Math.atan2(ahead.x - u.x, ahead.z - u.z), 1 - Math.exp(-dt * 10));
      const beat = Math.floor((look.stride - Math.PI / 2) / CYCLE);
      // Feet move with the ground covered, so they never slide.
      look.stride += walking ? (moved / (STRIDE * swingOf(u))) * CYCLE : dt * 7;
      // The tool lands as the arm swings lowest.
      if (!walking && Math.floor((look.stride - Math.PI / 2) / CYCLE) > beat) this.onStroke?.(u, tool);
    }
    look.effort += ((walking ? 1 : 0) - look.effort) * (1 - Math.exp(-dt * 9));
    look.labour += ((u.working && !walking ? 1 : 0) - look.labour) * (1 - Math.exp(-dt * 8));
    if (u.kind === 'horseman') {
      look.horse ??= { phase: u.id * 0.3, effort: 0, run: 0, graze: 0, crouch: 0, strike: 0, fallen: 0, time: u.id * 2.7 };
      const h = look.horse;
      h.time += dt;
      h.phase += moved / 2.5;
      h.effort = look.effort;
      h.run = look.effort;
      h.graze += ((!walking && !u.working && Math.sin(h.time * 0.2 + u.id) > 0.55 ? 0.8 : 0) - h.graze) * (1 - Math.exp(-dt * 2));
    }
  }

  private draw(u: Figure, look: Look, tool: ToolKind | null, chosen: boolean, camera: THREE.Camera) {
    const size = (SIZE[u.kind] ?? 1) * (isWoman(u) ? 0.95 : 1);
    this.scale.setScalar(size);
    this.pose(u, look, tool);
    let rise = 0;
    if (look.horse && this.horses) {
      const { rig, beast, meshes } = this.horses;
      moveBeast(rig.angles, rig.root, beast, look.horse);
      rise = SADDLE + rig.root.y;
      this.matrix.makeRotationY(look.facing).setPosition(look.x, look.y, look.z);
      const row = rig.pose();
      for (const mesh of meshes) rig.show(mesh, row, this.matrix);
    }
    const row = this.rig.pose();
    this.matrix.makeRotationY(look.facing).scale(this.scale).setPosition(look.x, look.y + rise, look.z);
    for (const { mesh, who, color } of this.parts) if (who(u)) this.rig.show(mesh, row, this.matrix, color?.(u));
    if (tool) this.rig.show(this.tools.get(tool)!, row, this.matrix);

    const full = FIGHTERS[u.kind].hp;
    if (u.hp < full) {
      const left = Math.max(0.05, u.hp / full);
      this.matrix.compose(this.scale.set(look.x, look.y + rise + 1.32 * size, look.z), camera.quaternion, new THREE.Vector3(left, 1, 1));
      this.bars.setColorAt(this.bars.count, this.barColor.lerpColors(HURT, HEALTHY, left));
      this.bars.setMatrixAt(this.bars.count++, this.matrix);
    }
    if (u.carry) {
      const load = this.loads.get(u.carry.resource)!;
      this.matrix.makeRotationY(look.facing).setPosition(look.x, look.y + this.rig.root.y + 1.14 * size, look.z);
      load.setMatrixAt(load.count++, this.matrix);
    }
    if (chosen) {
      const r = look.horse ? 1.75 : 1;
      this.matrix.makeScale(r, 1, r).setPosition(look.x, Math.max(look.y, this.ground.waterLevel) + 0.04, look.z);
      this.rings.setMatrixAt(this.rings.count++, this.matrix);
    }
  }

  /** Bends every joint for what this person is doing. A negative turn around x swings a limb forward. */
  private pose(u: Figure, look: Look, tool: ToolKind | null) {
    const { angles: a, root } = this.rig;
    a.fill(0);
    const set = (bone: number, x: number, y = 0, z = 0) => {
      a[bone * 3] += x;
      a[bone * 3 + 1] += y;
      a[bone * 3 + 2] += z;
    };
    const e = look.effort;
    const l = look.labour;
    const s = Math.sin(look.stride);
    const c = Math.cos(look.stride);
    const idle = (1 - e) * (1 - l);
    const breath = Math.sin(look.time * 1.9);
    const mounted = u.kind === 'horseman';
    root.set(0, 0, 0);
    let bend = 0.07 * e + breath * 0.012;

    if (mounted) {
      const h = look.horse!;
      const jolt = Math.sin(h.phase * CYCLE + 1.2) * e;
      set(7, -1.15, 0, -0.62);
      set(9, -1.15, 0, 0.62);
      set(8, 1.25);
      set(10, 1.25);
      bend += 0.16 * e + jolt * 0.06;
      set(3, 0.1 * jolt, 0, -0.12);
      set(4, -0.9);
      set(5, -0.5, 0, 0.1);
      set(6, -0.75);
    } else {
      // Legs: the thigh leads, the knee folds as the foot comes forward.
      const swing = swingOf(u);
      const stand = Math.sin(look.time * 0.35 + u.id) * 0.04 * idle;
      set(7, -swing * s * e, 0, -0.03);
      set(9, swing * s * e, 0, 0.03);
      set(8, (0.12 + 1.05 * Math.max(0, c) ** 1.3 + 0.12 * Math.max(0, s)) * e + 0.02);
      set(10, (0.12 + 1.05 * Math.max(0, -c) ** 1.3 + 0.12 * Math.max(0, -s)) * e + 0.02);
      root.y = -0.03 * e * s * s;
      set(0, 0, -s * 0.16 * e, stand + c * 0.035 * e);
      set(1, 0, s * 0.26 * e, -stand * 1.4 - c * 0.03 * e);
      // Arms swing against the legs.
      set(3, 0.6 * s * e + breath * 0.02 * idle, 0, -0.07);
      set(5, -0.6 * s * e - breath * 0.02 * idle, 0, 0.07);
      set(4, -(0.28 + 0.3 * Math.max(0, -s)) * e - 0.16);
      set(6, -(0.28 + 0.3 * Math.max(0, s)) * e - 0.16);
    }

    // What the tool does, as an angle to the ground: 0 points ahead, negative points up.
    let aim = tool === 'spear' ? -1.42 : tool === 'sword' ? 0.75 : tool === 'club' || tool === 'knife' ? 0.5 : 0.35;
    const still = 1 - l;
    const arm = (upper: number, bone: number, x: number, y = 0, z = 0) => {
      const o = (upper + bone) * 3;
      a[o] = a[o] * still + x * l;
      a[o + 1] = a[o + 1] * still + y * l;
      a[o + 2] = a[o + 2] * still + z * l;
    };
    if (u.ploughing) {
      // Both hands on the plough, leaning into it.
      for (const upper of [3, 5]) {
        a[upper * 3] = -0.62 + 0.05 * s * e;
        a[upper * 3 + 2] = upper === 3 ? 0.08 : -0.08;
        a[(upper + 1) * 3] = -0.55;
      }
      bend = 0.24;
    } else if (l > 0.01) {
      if (tool === 'bow') {
        // Draw, hold, loose.
        const pull = Math.max(0, s);
        arm(5, 0, -1.5, -0.25, 0.12);
        arm(5, 1, -0.06);
        arm(3, 0, -1.35, 0.35, -0.35);
        arm(3, 1, -0.5 - pull * 1.45);
        set(1, 0, -0.45 * l);
        set(2, 0, 0.42 * l);
      } else if (tool === 'spear') {
        arm(3, 0, -0.55 - s * 0.7, 0, -0.1);
        arm(3, 1, -0.95 + s * 0.75);
        arm(5, 0, -0.95 - s * 0.25, 0.25);
        arm(5, 1, -0.7);
        aim = aim * still + 0.06 * l;
        bend += (0.14 + s * 0.12) * l;
        if (!mounted) { set(9, -0.35 * l); set(7, 0.3 * l); set(10, 0.3 * l); }
      } else if (tool === 'sword' || tool === 'club' || tool === 'knife') {
        arm(3, 0, -1.45 + s * 0.95, 0, -0.25 + s * 0.35);
        arm(3, 1, -0.75 + s * 0.55);
        arm(5, 0, -0.75, 0.35);
        arm(5, 1, -1.25);
        aim = aim * still + (-1.15 + s * 1.55) * l;
        set(1, 0, s * 0.3 * l);
        bend += (0.1 + s * 0.12) * l;
        if (!mounted) { set(9, -0.32 * l); set(7, 0.26 * l); set(10, 0.32 * l); }
      } else if (tool === 'sickle') {
        // Bent low: one hand holds the stalks, the other cuts them.
        arm(3, 0, -0.95 + s * 0.3, 0.35 * s, -0.1);
        arm(3, 1, -0.45 + s * 0.2);
        arm(5, 0, -1.05, 0.25);
        arm(5, 1, -0.35);
        aim = 0;
        bend += (0.72 + s * 0.07) * l;
        set(7, -0.35 * l);
        set(9, -0.2 * l);
        set(8, 0.5 * l);
        set(10, 0.4 * l);
        root.y -= 0.045 * l;
      } else if (tool === 'basket') {
        const reachOut = Math.sin(look.stride * 0.5);
        arm(3, 0, -0.55, 0, -0.1);
        arm(3, 1, -0.75);
        arm(5, 0, -1.1 + reachOut * 0.35, 0, -0.1);
        arm(5, 1, -0.55 - Math.max(0, reachOut) * 0.7);
        aim = 0;
        bend += 0.3 * l;
      } else {
        // Both hands on the tool, over the head and down.
        const deep = tool === 'hammer' ? 0.62 : 1;
        arm(3, 0, -1.55 + s * 0.95 * deep, 0.12, 0.1);
        arm(3, 1, -0.55 + s * 0.35);
        arm(5, 0, -1.4 + s * 0.85 * deep, tool === 'hammer' ? 0.2 : -0.5, -0.1);
        arm(5, 1, -0.6 + s * 0.35);
        aim = aim * still + (-0.75 + s * 1.15 * deep) * l;
        bend += (0.26 + s * 0.26 * deep) * l;
        set(8, 0.24 * l);
        set(10, 0.24 * l);
        set(7, -0.2 * l);
        set(9, -0.2 * l);
        root.y -= 0.012 * l;
      }
    } else if (u.carry) {
      // Loads ride on the head, steadied by one hand, or by two when they are wide.
      const wide = u.carry.resource === 'wood' || u.carry.resource === 'bricks' || u.carry.resource === 'stone';
      a[5 * 3] = -2.85;
      a[5 * 3 + 1] = 0;
      a[5 * 3 + 2] = 0.12;
      a[6 * 3] = -0.45;
      if (wide) {
        a[3 * 3] = -2.85;
        a[3 * 3 + 2] = -0.12;
        a[4 * 3] = -0.45;
      }
      bend = 0;
    } else if (idle > 0.5 && u.kind === 'villager') {
      // Shift about, look around, rest a hand on the hip.
      const rest = Math.max(0, Math.sin(look.time * 0.23 + u.id * 2)) ** 3 * idle;
      set(5, 0.35 * rest, 0, 0.55 * rest);
      set(6, -1.6 * rest);
    }
    set(1, bend);
    const glance = Math.sin(look.time * 0.4 + u.id) * Math.sin(look.time * 0.93) * 0.6 * idle * (u.carry ? 0.2 : 1);
    set(2, -bend * 0.6 + (l ? 0.1 * l : 0), glance);
    a[11 * 3] = aim - (bend + a[9] + a[12]);
    if (tool === 'spear' && e > 0.1) a[11 * 3] += 0.12 * s * e;
    a[12 * 3] = -(bend + a[15] + a[18]) + (tool === 'bow' ? 0.9 * still : 0);
  }
}
export type { ToolKind };
