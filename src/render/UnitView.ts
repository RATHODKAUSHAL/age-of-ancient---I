import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type BuildingKind, FIGHTERS, type FighterKind, type GuardKind, type KingWeapon, type RaiderKind, type Resource } from '../sim/defs';
import { BLOW } from '../sim/king';
import type { Task, Unit, Walker } from '../sim/world';
import { rankOf } from '../sim/army';
import type { Office } from '../sim/courtdefs';
import { TICKS_PER_SECOND } from '../sim/defs';
import { noise } from '../sim/rng';
import { LIFE, type Life } from '../sim/people';
import { horse, type Beast } from './beasts';
import { type Gait, moveBeast } from './AnimalView';
import { join, type Nature, onBone, once, Rig, simpler, turnTo } from './creature';
import { armour, B, beard, blouse, cape, crown, dhoti, diadem, HAND, CROWN, hood, likeLife, longHair, man, manJewels, robedMan, pallu, plume, robe, sash, shawl, shield, shortHair, SKELETON, skirt, tunic, turban, veil, woman, womanJewels } from './people';
import { CRAFTS, type Deed, HOW, type Mover, Poser, swingOf } from './poses';
import { dice, PROPS, wheel } from './props';
import type { Ground } from './scenery';
import { bark, bricks, cloth, faces, hair, rock, tint, paint, weave } from './textures';
import { atLens, behind, DISTANT, type Window } from './CameraRig';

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
  stone: { map: () => rock(36, 6), shape: () => tint(mergeGeometries(([[0.17, -0.06, 0.05, 0, 0.4], [0.13, 0.15, 0.03, 0.05, 1.3], [0.11, 0.03, 0.17, 0.03, 2.2]] as const).map(([r, x, y, z, turn]) => new THREE.IcosahedronGeometry(r, 0).scale(1.05, 0.78, 0.9).rotateY(turn).translate(x, y, z))), '#cdb399') },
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
        body([pot(0.001, -0.06), pot(0.1, -0.05), pot(0.19, 0.08)], '#a9552f'),
        body([pot(0.19, 0.08), pot(0.2, 0.13)], '#2b1a14'),
        body([pot(0.2, 0.13), pot(0.17, 0.22), pot(0.08, 0.28)], '#b5653d'),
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
  dried: {
    map: weave,
    shape: () => mergeGeometries([
      tint(new THREE.CylinderGeometry(0.25, 0.18, 0.1, 12).translate(0, -0.02, 0), '#ffe2b0'),
      ...[-0.13, -0.045, 0.045, 0.13].map((x, i) => tint(new THREE.SphereGeometry(0.05, 7, 5).scale(1, 0.45, 3.4).rotateY(0.12 * (i - 1.5)).translate(x, 0.06 + (i % 2) * 0.035, 0), i % 2 ? '#c08a4e' : '#a8713c')),
    ]),
  },
  ghee: {
    shape: () => mergeGeometries([
      tint(new THREE.LatheGeometry([[0.001, -0.06], [0.11, -0.04], [0.17, 0.06], [0.14, 0.17], [0.09, 0.21], [0.11, 0.24]].map(([x, y]) => new THREE.Vector2(x, y)), 14), '#a8492c'),
      tint(new THREE.CircleGeometry(0.1, 12).rotateX(-Math.PI / 2).translate(0, 0.225, 0), '#f0c24a'),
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
export type Figure = Walker & Pick<Unit, 'id' | 'hp' | 'working' | 'focus' | 'carry'> & {
  kind: FighterKind;
  task?: Task;
  ploughing?: boolean;
  dropId?: number | null;
  /** How far above the ground they stand, on a tower. */
  lift?: number;
  /** Where somebody who stands still looks, as an angle. */
  gaze?: number;
  /** Your own people have a life of their own. Others only look as if. */
  life?: Life;
  old?: boolean;
  /** The age of a child. */
  years?: number;
  /** The rest is only for the king. `heading` is where he looks, and `blow` how far a blow has come, from 0 to 1. */
  weapon?: KingWeapon;
  mounted?: boolean;
  heading?: number;
  blow?: number;
  guard?: boolean;
  fast?: boolean;
  /** Water in a jar on the way to a fire. */
  pail?: boolean;
  /** Seconds of training. */
  drill?: number;
  office?: Office;
  /** Of the house of the king. */
  royal?: boolean;
  woman?: boolean;
  /** Wrestles with bare hands. */
  grapples?: boolean;
};

/** Half the villagers are women. It only changes how they look. */
export const isWoman = (u: { id: number; kind: FighterKind; woman?: boolean }) => u.kind === 'villager' && (u.woman ?? u.id % 2 === 0);
const isMan = (u: Figure) => !isWoman(u);
const isVillageMan = (u: Figure) => u.kind === 'villager' && !isWoman(u);
const isRaider = (u: Figure) => u.kind === 'bandit' || u.kind === 'bowman' || u.kind === 'brute';
const isArmed = (u: Figure) => u.kind !== 'villager';
const isKing = (u: Figure) => u.kind === 'king';
const rides = (u: Figure) => u.kind === 'horseman' || !!u.mounted;
const hasShield = (u: Figure) => !u.grapples && ((isKing(u) && u.weapon !== 'bow') || u.kind === 'swordsman' || u.kind === 'spearman' || u.kind === 'horseman');
const isGuard = (u: Figure) => isArmed(u) && !isRaider(u) && !isKing(u);
const isVeiled = (u: Figure) => isWoman(u) && u.years === undefined && (u.id % 6 === 0 || !!u.office || !!u.royal);
/** Whoever holds an office wears its colour. */
const OFFICE_CLOTH: Record<Office, THREE.Color> = Object.fromEntries(Object.entries({
  mantrin: '#e8dcc0', gramika: '#a8743c', purohita: '#e58a2a', senapati: '#c23b2e', samaharta: '#3f7f5a', sannidhata: '#d6a632', pradeshta: '#5b4a8c', duta: '#2f8f95', gudhapurusha: '#5a5048', lipikara: '#3a6f9c', shilpin: '#b0486a', karmakara: '#8a5a34',
}).map(([o, c]) => [o, new THREE.Color(c)])) as Record<Office, THREE.Color>;
const ROYAL_RED = new THREE.Color('#b3261e');
const ROYAL_GOLD = new THREE.Color('#e8b23c');
const PLUMES = [new THREE.Color('#e9dcc4'), new THREE.Color('#dba23c')];

const palette = (...colors: string[]) => colors.map((c) => new THREE.Color(c));
const SKIN = palette('#a87350', '#8a5a3c', '#b78460', '#7c4e35');
/** Dyes of madder, indigo, turmeric and bark, and plain flax and wool. */
const SKIRTS = palette('#a34f35', '#4a6a70', '#b5853f', '#75404a', '#d6c49c', '#8a6a45');
const BLOUSES = palette('#d0b684', '#b0634a', '#6b8178', '#e0d4b8', '#94604f');
const SHAWLS = palette('#a04330', '#4b6478', '#a67d45', '#674d58', '#dccdaa');
const COTTON = palette('#ece1c8', '#dccba4', '#e4d7b6', '#d1b27f');
const ROBES = palette('#e5d9bc', '#cfb789', '#93422f', '#6f5a40', '#d8ccab', '#c69a4e', '#7d7a64');
const SASHES = palette('#8c3e2f', '#6a462d', '#4a6472', '#b07a3a');
const UNIFORM: Record<GuardKind | RaiderKind | 'king', THREE.Color> = {
  king: new THREE.Color('#efe3c8'),
  swordsman: new THREE.Color('#a23a2b'),
  spearman: new THREE.Color('#4a7086'),
  horseman: new THREE.Color('#c08d3c'),
  archer: new THREE.Color('#6d8450'),
  slinger: new THREE.Color('#8f6d92'),
  bandit: new THREE.Color('#5a4452'),
  bowman: new THREE.Color('#8a443c'),
  brute: new THREE.Color('#3a3434'),
};
const pick = (colors: THREE.Color[], id: number, salt: number) => colors[Math.floor(noise(id, salt, 17) * colors.length)];
const uniform = (u: Figure) => (u.kind === 'villager' ? WHITE : UNIFORM[u.kind]);
/** What a man of the village wears: a long robe, a short tunic, or a cloth round the hips and one over the shoulder. */
const dress = (u: Figure): 'robe' | 'tunic' | 'dhoti' => {
  if (u.royal) return 'dhoti';
  const n = noise(u.id, 6, 17);
  if (u.office || isOld(u)) return 'robe';
  if (!isGrown(u)) return n < 0.6 ? 'tunic' : 'dhoti';
  return n < 0.4 ? 'robe' : n < 0.68 ? 'tunic' : 'dhoti';
};
const isRobed = (u: Figure) => isVillageMan(u) && dress(u) === 'robe';
const isWrapped = (u: Figure) => isVillageMan(u) && isGrown(u) && !u.royal && (!!u.office || noise(u.id, 9, 17) < 0.42);
/** A cloth over the shoulder: over bare skin always, over a robe now and then. */
const isDraped = (u: Figure) => isVillageMan(u) && isGrown(u) && (dress(u) === 'dhoti' || !!u.office || (dress(u) === 'robe' && noise(u.id, 11, 17) < 0.35));
const garb = (u: Figure) => (u.kind !== 'villager' ? uniform(u) : pick(ROBES, u.id, 1));
const SIZE: Partial<Record<FighterKind, number>> = { king: 1.1, brute: 1.28, spearman: 1.05, swordsman: 1.05 };

type ToolKind = 'brick' | 'stick' | 'saw' | 'drillbow' | 'mallet' | 'chisel' | 'tongs' | 'peg' | 'stalks' | 'sickle' | 'axe' | 'pick' | 'shovel' | 'hoe' | 'hammer' | 'basket' | 'spear' | 'bow' | 'sling' | 'knife' | 'club' | 'sword' | 'jar' | 'lamp' | 'drum';
const WOOD = '#7b5532';
const COPPER = '#d08a4c';
const FLINT = '#6f6a66';
/** Tools are built around the hand, pointing forward. */
const box = (color: string, w: number, h: number, d: number, x: number, y: number, z: number) =>
  tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const pole = (length: number, z: number, r = 0.016) => tint(new THREE.CylinderGeometry(r * 0.85, r, length, 7).rotateX(Math.PI / 2).translate(0, 0, z), WOOD);
const TOOLS: Record<ToolKind, () => THREE.BufferGeometry> = {
  jar: () => join([
    tint(new THREE.LatheGeometry([[0.001, -0.1], [0.07, -0.08], [0.115, 0], [0.09, 0.08], [0.05, 0.11], [0.07, 0.14]].map(([x, y]) => new THREE.Vector2(x, y)), 12), '#c0643c'),
    tint(new THREE.CircleGeometry(0.055, 10).rotateX(-Math.PI / 2).translate(0, 0.12, 0), '#6f9aa2'),
  ]).rotateX(Math.PI / 2).translate(0.1, 0, 0.05),
  lamp: () => join([
    tint(new THREE.LatheGeometry([[0.001, -0.02], [0.04, -0.012], [0.062, 0.015]].map(([x, y]) => new THREE.Vector2(x, y)), 10).translate(0.04, 0, 0.05), '#a8562f'),
    tint(new THREE.SphereGeometry(0.019, 8, 6).scale(1, 2.3, 1).translate(0.04, 0.055, 0.075), '#ffcf5a'), tint(new THREE.SphereGeometry(0.01, 6, 5).scale(1, 2.2, 1).translate(0.04, 0.04, 0.077), '#fff3c4'),
  ]),
  // It hangs before the belly, and belongs to the hips and not to a hand.
  drum: () => join([
    tint(new THREE.CylinderGeometry(0.095, 0.095, 0.15, 12, 1, true).translate(0, 0.075, 0), '#8a3a26'), tint(new THREE.CylinderGeometry(0.08, 0.095, 0.1, 12, 1, true).translate(0, 0.2, 0), '#8a3a26'), tint(new THREE.CylinderGeometry(0.095, 0.08, 0.1, 12, 1, true).translate(0, -0.05, 0), '#8a3a26'),
    ...[-0.1, 0.25].map((y) => tint(new THREE.CylinderGeometry(0.079, 0.079, 0.008, 12).translate(0, y, 0), '#ead9b8')), ...[-0.03, 0.18].map((y) => tint(new THREE.TorusGeometry(0.093, 0.007, 5, 14).rotateX(Math.PI / 2).translate(0, y, 0), '#e0b24a')),
  ]).translate(0, -0.075, 0).rotateZ(Math.PI / 2).translate(0, 0.56, 0.2),
  brick: () => box('#a5623c', 0.12, 0.075, 0.23, 0.05, -0.03, 0.02),
  stick: () => join([pole(0.92, 0.08, 0.017), tint(new THREE.SphereGeometry(0.026, 8, 6).translate(0, 0, -0.38), WOOD)]),
  saw: () => join([pole(0.12, 0, 0.018), box(COPPER, 0.006, 0.07, 0.3, 0, -0.015, 0.2)]),
  drillbow: () => join([tint(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, -0.03), new THREE.Vector3(0, 0.06, 0.22), new THREE.Vector3(0, 0, 0.42)), 10, 0.011, 5), WOOD), box('#efe6d0', 0.005, 0.005, 0.44, 0, 0, 0.2)]),
  mallet: () => join([pole(0.2, 0.05, 0.013), tint(new THREE.CylinderGeometry(0.028, 0.03, 0.09, 8).translate(0, -0.005, 0.15), '#8a6540')]),
  chisel: () => join([tint(new THREE.CylinderGeometry(0.009, 0.004, 0.17, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.02), COPPER)]),
  tongs: () => join([box('#8f6a45', 0.012, 0.012, 0.32, -0.012, 0, 0.12), box('#8f6a45', 0.012, 0.012, 0.32, 0.012, 0, 0.12)]),
  peg: () => pole(0.42, -0.08, 0.022),
  stalks: () => join(Array.from({ length: 7 }, (_, i) => join([
    tint(new THREE.CylinderGeometry(0.004, 0.005, 0.46, 3).rotateX(Math.PI / 2 + (i - 3) * 0.05).translate((i % 3 - 1) * 0.012, (i % 2) * 0.012, 0.04), '#b9a04a'),
    tint(new THREE.ConeGeometry(0.016, 0.09, 4).rotateX(Math.PI / 2 + (i - 3) * 0.05).translate((i % 3 - 1) * 0.02, (i - 3) * -0.012, 0.3), '#e2b548'),
  ]))),
  axe: () => join([pole(0.72, 0.09, 0.018), box(COPPER, 0.024, 0.13, 0.1, 0, -0.08, 0.4), box(COPPER, 0.034, 0.06, 0.07, 0, 0, 0.4), box('#f0c088', 0.01, 0.15, 0.03, 0, -0.14, 0.4).scale(1, 1, 1)]),
  pick: () => join([pole(0.8, 0.05, 0.018), tint(new THREE.ConeGeometry(0.03, 0.22, 5).rotateZ(Math.PI).translate(0, -0.12, 0.42), FLINT), tint(new THREE.ConeGeometry(0.03, 0.16, 5).translate(0, 0.09, 0.42), FLINT)]),
  shovel: () => join([pole(0.94, 0.06, 0.018), box(COPPER, 0.13, 0.016, 0.17, 0, -0.01, 0.58)]),
  hoe: () => join([pole(0.98, 0.13, 0.018), box(COPPER, 0.13, 0.15, 0.018, 0, -0.08, 0.6)]),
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
  ]).rotateX(Math.PI / 2),
  sling: () => join([box('#cdb48a', 0.012, 0.3, 0.012, 0, -0.16, 0.02), tint(new THREE.SphereGeometry(0.035, 8, 6).translate(0, -0.33, 0.02), '#a89f98')]),
  knife: () => join([pole(0.1, 0, 0.014), tint(new THREE.ConeGeometry(0.024, 0.24, 4).scale(0.35, 1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.17), '#cfc9bd')]),
  sickle: () => join([pole(0.14, 0, 0.016), tint(new THREE.TorusGeometry(0.13, 0.012, 4, 12, Math.PI * 1.1).scale(1, 1, 0.5).rotateX(Math.PI / 2).rotateY(1.2).translate(-0.06, 0, 0.18), COPPER)]),
  club: () => join([pole(0.5, 0.15, 0.024), tint(new THREE.CylinderGeometry(0.075, 0.045, 0.28, 9).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#4a3322'), ...[0, 1, 2, 3].map((i) => tint(new THREE.ConeGeometry(0.014, 0.05, 4).translate(0, 0.09, 0).rotateZ(i * 1.57).translate(0, 0, 0.54), '#cfc9bd'))]),
};
/** Held in the left hand. */
const LEFT = new Set<ToolKind>(['bow', 'chisel', 'tongs', 'peg', 'stalks']);
const ARMS: Partial<Record<FighterKind, ToolKind>> = {
  swordsman: 'sword', spearman: 'spear', horseman: 'sword', archer: 'bow', slinger: 'sling', bandit: 'knife', bowman: 'bow', brute: 'club',
};

const DEEDS: Partial<Record<FighterKind, Deed>> = { swordsman: 'slash', spearman: 'stab', horseman: 'slash', archer: 'shoot', slinger: 'sling', bandit: 'slash', bowman: 'shoot', brute: 'smash' };
const KING_ARMS: Record<KingWeapon, readonly [ToolKind, Deed]> = { sword: ['sword', 'slash'], spear: ['spear', 'stab'], bow: ['bow', 'shoot'], mace: ['club', 'smash'] };
const armOf = (u: Figure) => (u.grapples ? undefined : u.weapon ? KING_ARMS[u.weapon][0] : ARMS[u.kind]);
const GATHER = { tree: 'chop', stone: 'pick', copper: 'pick', gold: 'pick', clay: 'dig', bush: 'gather' } as const;
/** What each piece of work needs in the right hand, and in the left. */
const NEEDS: Partial<Record<Deed, readonly [ToolKind | null, (ToolKind | null)?]>> = {
  chop: ['axe'], pick: ['pick'], dig: ['shovel'], hoe: ['hoe'], hammer: ['hammer', 'peg'], lay: ['brick'], reap: ['sickle', 'stalks'], gather: ['basket'], sow: ['basket'],
  drill: ['drillbow'], saw: ['saw'], forge: ['hammer', 'tongs'], carve: ['mallet', 'chisel'], stab: ['spear'], gut: ['knife'], dip: ['jar'], pour: ['jar'], drum: ['drum'], lamp: ['lamp'],
};
/** What work somebody is on, whether they are at it already or still on their way. */
function deedOf(u: Figure, stage?: string, place?: BuildingKind, feast?: string): Deed | null {
  if (u.grapples) return 'grapple';
  const own = u.weapon ? KING_ARMS[u.weapon][1] : DEEDS[u.kind];
  if (own) return own;
  if (!u.task || u.dropId != null || u.ploughing) return null;
  switch (u.task.type) {
    case 'gather': return GATHER[u.task.kind as keyof typeof GATHER] ?? 'gather';
    case 'farm': return stage === 'ripe' ? 'reap' : stage === 'sow' ? 'sow' : 'hoe';
    case 'build': return u.id % 5 < 2 ? 'hammer' : 'lay';
    case 'craft': return CRAFTS[place!] ?? 'grind';
    case 'hunt':
    case 'attack': return 'stab';
    case 'douse': return u.pail ? 'pour' : 'dip';
    // Everybody has a lamp in the night of lamps. Else there are drums, dancers, and people who clap.
    case 'feast': return feast === 'lamps' ? 'lamp' : u.id % 9 === 3 ? 'drum' : u.id % 5 < 2 ? 'clap' : 'dance';
    default: return null;
  }
}
const isOld = (u: Figure) => u.kind === 'villager' && (u.life ? !!u.old : u.id % 9 === 4);
const isGrown = (u: Figure) => u.years === undefined;
/** Children are as tall as their years. */
const growth = (u: Figure) => (u.years === undefined ? 1 : 0.42 + 0.46 * Math.min(1, u.years / LIFE.grown));

const CLOAK = new THREE.Color('#a02d1e');
const HEALTHY = new THREE.Color('#8fcf5a');
const HURT = new THREE.Color('#e8542f');
const WHITE = new THREE.Color('#ffffff');
/** Brighter than white: it has to lift the dark of the hair. */
const GREY = new THREE.Color(5.2, 6.4, 7.4);
const ONE = new THREE.Vector3(1, 1, 1);
const CYCLE = Math.PI * 2;
/** A sprig of herbs on a dark coin: somebody needs a healer. */
const herbSign = () => paint(64, 64, (c) => {
  c.fillStyle = '#232a1c';
  c.strokeStyle = '#b9cf7a';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(32, 32, 28, 0, CYCLE);
  c.fill();
  c.stroke();
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(32, 51);
  c.quadraticCurveTo(30, 32, 33, 14);
  c.stroke();
  c.fillStyle = '#b9cf7a';
  for (const [x, y, turn] of [[24, 38, -0.7], [41, 34, 0.7], [25, 26, -0.7], [40, 22, 0.7]]) {
    c.beginPath();
    c.ellipse(x, y, 4.5, 9, turn, 0, CYCLE);
    c.fill();
  }
});
const NATURAL = new Map<() => THREE.BufferGeometry, () => THREE.BufferGeometry>();
/** The same shape with a head of the right size. */
const natural = (shape: () => THREE.BufferGeometry) => {
  if (!NATURAL.has(shape)) NATURAL.set(shape, () => likeLife(shape()));
  return NATURAL.get(shape)!;
};
/** Ground covered by two steps, for each unit of swing. */
const STRIDE = 1.9;
/** In the view from the ground, whoever is within this distance of the camera is drawn in full. */
const CLOSE = 8;
/** How high a rider sits above the ground, compared to someone standing. */
const SADDLE = 0.47;

interface Part {
  mesh: THREE.InstancedMesh;
  who: (u: Figure) => boolean;
  color?: (u: Figure) => THREE.Color;
  /** Too small to be seen from high above. */
  tiny?: boolean;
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
  load: number;
  low: number;
  wipe: number;
  talk: number;
  sit: number;
  greet: number;
  drink: number;
  /** The one they talk to. */
  friend: number;
  /** How much higher the ground is under the right foot than under the left. */
  slope: number;
  /** Seconds of rest left, and seconds spent standing about. */
  rest: number;
  still: number;
  jolt: number;
  /** The deed that goes on, and the tools for it. They change only between two strokes. */
  deed: Deed | null;
  horse?: Gait;
  guard: number;
  run: number;
  blow: number;
}

/** Who and what somebody has beside them. */
interface Company {
  friend?: Figure;
  passing?: Figure;
  well?: { x: number; z: number };
  fire?: { x: number; z: number };
}
/** Nothing to do with their hands. The officers of the court stand and talk. */
const rests = (u: Figure) => u.task?.type === 'idle' || u.task?.type === 'serve';

/** Draws every person with one instanced mesh per garment, all bent by the same bones, so crowds stay cheap. */
export class UnitView {
  readonly group = new THREE.Group();
  /** Called at each stroke of a tool, for sound. */
  onStroke: ((u: Figure, tool: ToolKind | null, deed?: Deed | null) => void) | null = null;
  /** What is happening on the field someone works on: it decides the tool. */
  stageOf: ((field: number) => string | undefined) | null = null;
  /** The kind of a workshop. */
  placeOf: ((id: number) => BuildingKind | undefined) | null = null;
  private rig: Rig;
  private near: Figure[] = [];
  private high = false;
  private poser: Poser;
  private props = new Map<Deed | 'wheel' | 'dice', THREE.InstancedMesh>();
  /** Which feast is held. */
  feast: string | undefined;
  /** A raid was beaten or a great work finished: whoever has nothing to do dances for joy. */
  cheering = false;
  private mover: Mover = { id: 0, kind: 'villager', woman: false, old: false, carry: null, ploughing: false, deed: null, tool: null, shield: false, mounted: false, guard: 0, run: 0 };
  private parts: Part[] = [];
  private horses: { rig: Rig; beast: Beast; meshes: THREE.InstancedMesh[] } | null = null;
  private rings: THREE.InstancedMesh;
  private loads = new Map<Resource, THREE.InstancedMesh>();
  private bars: THREE.InstancedMesh;
  /** Over the heads of the ill. */
  private signs: THREE.InstancedMesh;
  private tools = new Map<ToolKind, THREE.InstancedMesh>();
  private scale = new THREE.Vector3();
  private over = new THREE.Vector3();
  private barColor = new THREE.Color();
  private looks = new Map<number, Look>();
  private matrix = new THREE.Matrix4();
  private spin = new THREE.Matrix4();

  constructor(
    private capacity: number,
    private ground: Ground,
    private riders: boolean,
  ) {
    this.rig = new Rig(SKELETON, capacity);
    this.poser = new Poser(this.rig);
    const lambert = (map: THREE.Texture | null, twoSided = false) => new THREE.MeshLambertMaterial({ map, vertexColors: true, side: twoSided ? THREE.DoubleSide : THREE.FrontSide });
    const lifelike = (shape: () => THREE.BufferGeometry, coarse?: number) => once(natural(shape), coarse);
    const add = (shape: () => THREE.BufferGeometry, material: THREE.Material, who: Part['who'], color?: Part['color'], shadow = true, nature?: Nature) => {
      const mesh = this.rig.crowd([lifelike(shape), lifelike(shape, 1.8), lifelike(shape, 2.9)], material, shadow, nature);
      const mass = this.rig.massOf(mesh);
      mesh.receiveShadow = true;
      if (color) for (const m of [mesh, mass]) m.setColorAt(0, WHITE);
      this.group.add(mesh, mass);
      this.parts.push({ mesh, who, color, tiny: shape === manJewels || shape === womanJewels });
    };
    const tone = (u: Figure) => pick(SKIN, u.id, 0);
    const skin = lambert(faces('man'));
    add(man, skin, (u) => isMan(u) && !isRobed(u), tone, true, 'skin');
    add(robedMan, skin.clone(), isRobed, tone, true, 'skin');
    add(woman, lambert(faces('woman')), isWoman, tone, true, 'skin');
    add(robe, lambert(cloth('hem'), true), isRobed, garb, true, 'cloth');
    add(sash, lambert(cloth('plain')), (u) => u.kind === 'villager' && !u.royal && (isWoman(u) ? isGrown(u) : dress(u) !== 'dhoti'), (u) => pick(SASHES, u.id, 3), false, 'cloth');
    add(dhoti, lambert(cloth('stripes')), (u) => isVillageMan(u) && dress(u) === 'dhoti', (u) => (u.royal ? ROYAL_GOLD : pick(COTTON, u.id, 1)), true, 'cloth');
    add(shawl, lambert(cloth('trefoil')), isDraped, (u) => (u.royal ? ROYAL_RED : u.office ? OFFICE_CLOTH[u.office] : pick(SHAWLS, u.id, 2)), false, 'cloth');
    const locks = (u: Figure) => (isOld(u) ? GREY : WHITE);
    add(shortHair, lambert(hair()), (u) => isVillageMan(u) && !(riders && isWrapped(u)), locks, false, 'hair');
    add(beard, lambert(hair()), (u) => isMan(u) && isGrown(u) && (u.id % 3 !== 0 || isOld(u)), locks, false, 'hair');
    add(manJewels, lambert(null), (u) => isVillageMan(u) && isGrown(u) && dress(u) === 'dhoti' && !isWrapped(u), undefined, false);
    add(blouse, lambert(cloth('plain')), isWoman, (u) => (u.royal ? ROYAL_GOLD : pick(BLOUSES, u.id, 4)), false, 'fabric');
    add(pallu, lambert(cloth('hem')), (u) => isWoman(u) && isGrown(u) && !isVeiled(u) && noise(u.id, 12, 17) < 0.7, (u) => pick(SHAWLS, u.id, 5), false, 'cloth');
    add(skirt, lambert(cloth('hem'), true), isWoman, (u) => (u.royal ? ROYAL_RED : pick(SKIRTS, u.id, 1)), true, 'cloth');
    add(longHair, lambert(hair()), isWoman, locks, true, 'hair');
    add(veil, lambert(cloth('trefoil')), isVeiled, (u) => (u.royal ? ROYAL_GOLD : u.office ? OFFICE_CLOTH[u.office] : pick(SHAWLS, u.id, 2)), true, 'cloth');
    add(womanJewels, lambert(null), (u) => isWoman(u) && isGrown(u), undefined, false);
    add(tunic, lambert(cloth('plain')), (u) => isArmed(u) || (isVillageMan(u) && dress(u) === 'tunic'), garb, true, 'cloth');
    add(armour, lambert(null, true), isArmed);
    if (riders) {
      add(turban, lambert(cloth('plain')), (u) => isGuard(u) || isWrapped(u), (u) => (u.office ? OFFICE_CLOTH[u.office] : u.kind === 'villager' ? pick(SHAWLS, u.id, 7) : uniform(u)), true, 'fabric');
      const gold = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: '#8a6a34' });
      add(diadem, gold, (u) => !!u.royal, undefined, false);
      add(plume, lambert(null), (u) => isGuard(u) && rankOf(u.drill) >= 2, (u) => PLUMES[rankOf(u.drill) - 2]);
    }
    else add(hood, lambert(cloth('plain')), isRaider, uniform, true, 'fabric');
    if (riders) add(shield, lambert(null, true), hasShield);
    if (riders) add(shortHair, lambert(hair()), isKing, undefined, true, 'hair');
    if (riders) add(cape, lambert(cloth('trefoil'), true), (u) => isKing(u) || (!!u.royal && isMan(u) && isGrown(u)), () => CLOAK, true, 'cloth');
    if (riders) add(crown, new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: '#8a6a34' }), isKing);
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
      const left = LEFT.has(kind);
      const shape = kind === 'drum' ? onBone(TOOLS.drum(), B.hips) : onBone(TOOLS[kind]().translate(left ? -HAND[0] : HAND[0], HAND[1], HAND[2]), B.held[left ? 1 : 0]);
      const mesh = this.rig.part(shape, kind === 'lamp' ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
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
    for (const [deed, shape] of [...Object.entries(PROPS), ['wheel', wheel], ['dice', dice]] as [Deed | 'wheel' | 'dice', () => THREE.BufferGeometry][]) {
      const mesh = overlay(shape(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      mesh.castShadow = mesh.receiveShadow = true;
      this.props.set(deed, mesh);
    }
    this.bars = overlay(new THREE.PlaneGeometry(0.7, 0.08), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }));
    this.bars.renderOrder = 4;
    this.bars.setColorAt(0, HEALTHY);
    this.signs = overlay(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: herbSign(), depthTest: false, transparent: true }));
    this.signs.renderOrder = 4;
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
    const overlays = [this.rings, ...this.loads.values(), ...this.props.values(), this.bars, this.signs];
    for (const mesh of overlays) mesh.count = 0;
    // From above everybody is equally far away; from the ground only those who stand close need all their detail.
    this.rig.begin(!window.look);
    this.near.length = 0;
    this.high = distant;
    this.horses?.rig.begin(distant);
    if (this.looks.size > units.length + 40) {
      const alive = new Set(units.map((u) => u.id));
      for (const id of this.looks.keys()) if (!alive.has(id)) this.looks.delete(id);
    }
    this.meet(units, dt);
    for (const u of units.slice(0, this.capacity)) {
      let look = this.looks.get(u.id);
      if (!look) {
        look = { x: u.x, y: 0, z: u.z, facing: 0.6, stride: u.id * 1.7, effort: 0, labour: 0, time: u.id * 3.1, load: 0, low: 0, wipe: 0, talk: 0, sit: 0, greet: 0, drink: 0, friend: -1, slope: 0, rest: 0, still: 0, jolt: 0, deed: null, guard: 0, run: 0, blow: 0 };
        this.looks.set(u.id, look);
      }
      const x = u.prevX + (u.x - u.prevX) * alpha;
      const z = u.prevZ + (u.z - u.prevZ) * alpha;
      const moved = Math.min(0.5, Math.hypot(x - look.x, z - look.z));
      look.x = x;
      look.z = z;
      look.y = this.ground.footingAt(x, z) + (u.lift ?? 0);
      const id = u.task && 'id' in u.task ? u.task.id : -1;
      const deed = this.cheers(u) ? (u.id % 3 ? 'clap' : 'dance') : deedOf(u, u.task?.type === 'farm' ? this.stageOf?.(id) : undefined, u.task?.type === 'craft' ? this.placeOf?.(id) : undefined, this.feast);
      // Nobody changes tools in the middle of a stroke.
      if (deed !== look.deed && (look.labour < 0.15 || !deed || !look.deed || HOW[deed].low !== HOW[look.deed].low)) look.deed = deed;
      this.live(u, look, moved, dt);
      if (Math.hypot(x - window.x, z - window.z) > window.r || behind(window, x, z) || (u.kind !== 'king' && atLens(window, x, z))) continue;
      if (!distant && look.effort < 0.5 && !u.lift) {
        const [dx, dz] = [Math.cos(look.facing) * 0.09, -Math.sin(look.facing) * 0.09];
        look.slope = THREE.MathUtils.clamp(this.ground.footingAt(x - dx, z - dz) - this.ground.footingAt(x + dx, z + dz), -0.12, 0.12);
      }
      if (window.look ? u.kind === 'king' || Math.hypot(x - window.look.x, z - window.look.z) < CLOSE : !distant) {
        this.near.push(u);
        continue;
      }
      this.rig.fine = false;
      this.draw(u, look, selected.has(u.id), camera);
    }
    this.rig.fine = true;
    for (const u of this.near) this.draw(u, this.looks.get(u.id)!, selected.has(u.id), camera);
    this.drawSteed(alpha, dt, window);
    this.rig.end();
    this.horses?.rig.end();
    for (const mesh of overlays) {
      mesh.visible = mesh.count > 0;
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Whether there is water to drink at this place. */
  atWell: ((x: number, z: number) => { x: number; z: number } | undefined) | null = null;
  /** The evening fire, for whoever stands near it. */
  atFire: ((x: number, z: number) => { x: number; z: number } | undefined) | null = null;
  private company = 0;
  private met = new Map<number, Company>();

  /** Who stands beside whom. People change slowly, so four times a second is enough. */
  private meet(units: readonly Figure[], dt: number) {
    this.company -= dt;
    if (this.company > 0) return;
    this.company = 0.25;
    this.met.clear();
    const people = units.filter((u) => u.kind === 'villager');
    const cells = new Map<string, Figure[]>();
    const cell = (x: number, z: number) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
    for (const u of people) {
      const key = cell(u.x, u.z);
      cells.get(key)?.push(u) ?? cells.set(key, [u]);
    }
    for (const u of people) {
      if (u.path.length || u.working || u.carry || u.gaze !== undefined || !rests(u)) continue;
      const found: Company = { well: this.atWell?.(u.x, u.z), fire: this.atFire?.(u.x, u.z) };
      let near = 2;
      let close = 1.7;
      for (let dx = -2; dx <= 2; dx += 2) for (let dz = -2; dz <= 2; dz += 2) for (const o of cells.get(cell(u.x + dx, u.z + dz)) ?? []) {
        if (o === u) continue;
        const d = Math.hypot(o.x - u.x, o.z - u.z);
        if (!o.path.length && !o.working && rests(o)) { if (d < near) [near, found.friend] = [d, o]; }
        else if (o.path.length && d < close) [close, found.passing] = [d, o];
      }
      this.met.set(u.id, found);
    }
  }

  private live(u: Figure, look: Look, moved: number, dt: number) {
    const striking = u.blow !== undefined;
    const walking = u.path.length > 0 && !(striking && !rides(u));
    const faced = look.facing;
    const { deed } = look;
    const how = deed ? HOW[deed] : null;
    let ahead = walking ? u.path[0] : u.working ? u.focus : null;
    // Craftsmen sit with their backs to the workshop, their work in front of them.
    if (ahead && !walking && how?.low) ahead = { x: 2 * u.x - ahead.x, z: 2 * u.z - ahead.z };
    look.time += dt;
    const ease = (now: number, to: number, speed: number) => now + (to - now) * (1 - Math.exp(-dt * speed));
    look.rest = Math.max(0, look.rest - dt);
    if (ahead && dt) {
      look.facing = turnTo(look.facing, Math.atan2(ahead.x - u.x, ahead.z - u.z), 1 - Math.exp(-dt * (walking ? 9 : 6)));
      const beat = Math.floor((look.stride - Math.PI / 2) / CYCLE);
      // Feet move with the ground covered, so they never slide.
      if (walking) look.stride += (moved / (STRIDE * growth(u) * (1 + look.run * 0.75) * swingOf({ woman: isWoman(u), old: isOld(u), id: u.id }, look.load))) * CYCLE;
      else if (!look.rest) look.stride += dt * CYCLE * (how?.pace ?? 1) * (0.9 + noise(u.id, 5, 374) * 0.2);
      // The tool lands between two strokes.
      const next = Math.floor((look.stride - Math.PI / 2) / CYCLE);
      if (!walking && next > beat) {
        if (deed !== 'dance' && deed !== 'lamp') this.onStroke?.(u, deed && NEEDS[deed] ? (NEEDS[deed]![0] ?? null) : armOf(u) ?? null, deed);
        // Heavy work makes tired: now and then somebody stops and wipes the sweat away.
        if (how?.heavy && u.kind === 'villager' && noise(next, u.id, 375) < 0.1) look.rest = 2.4;
      }
    }
    if (!ahead && u.gaze !== undefined) look.facing = turnTo(look.facing, u.gaze, 1 - Math.exp(-dt * 1.6));
    if (striking) {
      // The blow follows the simulation exactly, so that it lands when it hurts.
      const p = u.blow!;
      const t = p < BLOW.lands ? 0.42 + 0.58 * (p / BLOW.lands) : 1 + 0.2 * ((p - BLOW.lands) / (1 - BLOW.lands));
      look.stride = Math.PI / 2 + CYCLE * t;
      if (look.blow < BLOW.lands && p >= BLOW.lands) this.onStroke?.(u, armOf(u) ?? null);
      look.blow = p;
    } else look.blow = 0;
    const busy = (u.working && !walking) || striking || (!walking && this.cheers(u));
    const met = !walking && !busy ? this.met.get(u.id) : undefined;
    look.still = walking || busy ? 0 : look.still + dt;
    // First a drink, if there is a well; then a talk; later they sit down.
    const thirst = !!met?.well && look.still > 0.4 && look.still < 6;
    const talks = !!met?.friend && !thirst;
    const greets = !!met?.passing && !talks && !thirst && look.sit < 0.3;
    // Around the fire everybody looks into the flames.
    const facing = thirst ? met!.well : met?.fire ? met.fire : talks ? met!.friend : greets ? met!.passing : undefined;
    if (facing && dt) look.facing = turnTo(look.facing, Math.atan2(facing.x - u.x, facing.z - u.z), 1 - Math.exp(-dt * 3));
    if (u.heading !== undefined) look.facing = turnTo(faced, u.heading, 1 - Math.exp(-dt * 16));
    look.guard = ease(look.guard, u.guard ? 1 : 0, 12);
    look.run = ease(look.run, u.fast && walking ? 1 : 0, 6);
    look.effort = ease(look.effort, walking ? 1 : 0, walking ? 7 : 9);
    look.labour = ease(look.labour, busy ? 1 : 0, striking ? 22 : busy ? 5 : 7);
    look.wipe = ease(look.wipe, look.rest > 0.35 && busy ? 1 : 0, 6);
    look.drink = ease(look.drink, thirst ? 1 : 0, 4);
    look.talk = ease(look.talk, talks ? 1 : 0, 3);
    look.greet = ease(look.greet, greets ? 1 : 0, 5);
    look.sit = ease(look.sit, met && !thirst && !u.office && (met.fire ? look.still > 1 + noise(u.id, 7, 376) * 5 && noise(u.id, 8, 376) < 0.85 : look.still > 16 + noise(u.id, 7, 376) * 30 && noise(u.id, 8, 376) < 0.6) ? 1 : 0, walking ? 12 : 3);
    // While they sit at work, what they brought stands beside them.
    look.load = ease(look.load, (u.carry && !(busy && how?.low)) || (u.pail && !busy) ? 1 : 0, 7);
    look.friend = talks && met!.friend!.id > u.id ? met!.friend!.id : -1;
    look.low = ease(look.low, busy && how?.low ? 1 : 0, walking ? 12 : 4);
    if (!rides(u)) delete look.horse;
    else {
      look.horse ??= { phase: u.id * 0.3, effort: 0, run: 0, graze: 0, crouch: 0, strike: 0, fallen: 0, time: u.id * 2.7 };
      const h = look.horse;
      h.time += dt;
      const trots = isKing(u) && look.run < 0.98 ? 0.25 + look.run * 0.75 : 1;
      h.phase += moved / (isKing(u) ? 2.1 + look.run * 2.6 : 2.5);
      h.effort = look.effort;
      h.run = look.effort * trots;
      h.graze += ((!walking && !u.working && Math.sin(h.time * 0.2 + u.id) > 0.55 ? 0.8 : 0) - h.graze) * (1 - Math.exp(-dt * 2));
    }
  }

  private cheers(u: Figure): boolean {
    return this.cheering && u.task?.type === 'idle' && !u.path.length && !u.carry;
  }

  /** What is in the right hand and in the left. */
  private toolsOf(u: Figure, look: Look): readonly (ToolKind | null | undefined)[] {
    const own = armOf(u);
    if (own) return [own];
    const { deed } = look;
    if (u.carry || u.ploughing) return [];
    if (!deed) return isOld(u) || u.office === 'mantrin' || u.office === 'gramika' || u.office === 'pradeshta' ? ['stick'] : [];
    const [right, left] = NEEDS[deed] ?? [];
    const t = (((look.stride - Math.PI / 2) / CYCLE) % 1 + 1) % 1;
    // The brick stays on the wall, and the hand comes back for the next one.
    const held = deed !== 'lay' || (look.labour > 0.5 && !look.rest && (t > 0.5 || t < 0.08));
    return [held && (look.labour > 0.4 || !(HOW[deed].low || deed === 'dip' || deed === 'pour')) ? right : null, look.labour > 0.4 && !look.rest ? left : null];
  }

  /** A horse without a rider, that waits or comes when it is called. */
  steed: (Pick<Walker, 'x' | 'z' | 'prevX' | 'prevZ' | 'path'> & { facing: number }) | null = null;
  private steedLook: (Gait & { facing: number }) | null = null;

  private drawSteed(alpha: number, dt: number, window: Window) {
    const { steed: s, horses } = this;
    if (!s || !horses) return;
    const h = (this.steedLook ??= { phase: 0, effort: 0, run: 0, graze: 0, crouch: 0, strike: 0, fallen: 0, time: 3, facing: s.facing });
    const x = s.prevX + (s.x - s.prevX) * alpha;
    const z = s.prevZ + (s.z - s.prevZ) * alpha;
    const moves = s.path.length > 0;
    h.time += dt;
    if (dt) h.phase += (Math.min(1, Math.hypot(s.x - s.prevX, s.z - s.prevZ)) * TICKS_PER_SECOND * dt) / 3.2;
    h.effort += ((moves ? 1 : 0) - h.effort) * (1 - Math.exp(-dt * 8));
    h.run = h.effort * 0.8;
    h.graze += ((!moves && Math.sin(h.time * 0.21) > -0.1 ? 0.9 : 0) - h.graze) * (1 - Math.exp(-dt * 2));
    h.facing = turnTo(h.facing, s.facing, 1 - Math.exp(-dt * 8));
    if (Math.hypot(x - window.x, z - window.z) > window.r) return;
    const { rig, beast, meshes } = horses;
    moveBeast(rig.angles, rig.root, beast, h);
    this.matrix.makeRotationY(h.facing).setPosition(x, this.ground.footingAt(x, z), z);
    const row = rig.pose();
    for (const mesh of meshes) rig.show(mesh, row, this.matrix);
  }

  private draw(u: Figure, look: Look, chosen: boolean, camera: THREE.Camera) {
    const tools = this.toolsOf(u, look);
    const size = (SIZE[u.kind] ?? 1) * (isWoman(u) && isGrown(u) ? 0.95 : 1) * growth(u);
    const build = noise(u.id, 1, 377);
    this.scale.set(size * (0.92 + build * 0.2), size * (0.95 + noise(u.id, 2, 377) * 0.09), size * (0.92 + build * 0.2));
    // Small bodies are rounder, with larger heads.
    if (!isGrown(u)) {
      this.scale.x *= 1.32 - growth(u) * 0.32;
      this.scale.z *= 1.32 - growth(u) * 0.32;
    }
    const { own } = this.rig;
    own[0] = isOld(u) ? 3 : Math.floor(noise(u.id, 3, 377) * 2.999);
    own[1] = (look.time + build * 5) % (2.6 + build * 2.4) < 0.14 ? 1 : 0;
    own[2] = look.time % 1000;
    own[3] = look.effort;
    const { mover } = this;
    mover.id = u.id;
    mover.kind = u.kind;
    mover.woman = isWoman(u);
    mover.old = isOld(u);
    mover.carry = u.carry?.resource ?? null;
    mover.ploughing = !!u.ploughing;
    mover.deed = look.deed;
    mover.tool = tools[0] ?? null;
    mover.shield = this.riders && hasShield(u);
    mover.mounted = rides(u);
    mover.guard = look.guard;
    mover.run = look.horse ? 0 : look.run;
    look.jolt = look.horse ? look.horse.phase * CYCLE + 1.2 : 0;
    this.poser.pose(mover, look);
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
    // Dancers turn with the drums.
    const whirl = look.deed === 'dance' ? Math.sin(look.time * 1.1 + u.id) * 1.1 * look.labour : 0;
    this.matrix.makeRotationY(look.facing + whirl).scale(this.scale).setPosition(look.x, look.y + rise, look.z);
    for (const { mesh, who, color, tiny } of this.parts) if (!(tiny && this.high) && who(u)) this.rig.show(mesh, row, this.matrix, color?.(u));
    for (const tool of tools) if (tool) this.rig.show(this.tools.get(tool)!, row, this.matrix);
    if (look.low > 0.25 && look.deed) {
      const prop = this.props.get(look.deed);
      prop?.setMatrixAt(prop.count++, this.matrix);
      if (look.deed === 'throw') {
        const disc = this.props.get('wheel')!;
        disc.setMatrixAt(disc.count++, this.spin.makeRotationY(look.time * 9).setPosition(0, 0.15, 0.36).premultiply(this.matrix));
      }
    }

    const full = FIGHTERS[u.kind].hp;
    if (u.hp < full && !isKing(u)) {
      const left = Math.max(0.05, u.hp / full);
      this.matrix.compose(this.over.set(look.x, look.y + rise + 1.32 * size, look.z), camera.quaternion, new THREE.Vector3(left, 1, 1));
      this.bars.setColorAt(this.bars.count, this.barColor.lerpColors(HURT, HEALTHY, left));
      this.bars.setMatrixAt(this.bars.count++, this.matrix);
    }
    if (u.life?.ill) {
      this.matrix.compose(this.over.set(look.x, look.y + rise + 1.5 * size, look.z), camera.quaternion, ONE);
      this.signs.setMatrixAt(this.signs.count++, this.matrix);
    }
    // Two who sit and talk have a board between them.
    const other = look.friend >= 0 && look.sit > 0.9 ? this.looks.get(look.friend) : undefined;
    if (other && other.sit > 0.9 && u.id % 3 && isGrown(u) && Math.hypot(other.x - look.x, other.z - look.z) > 0.75) {
      const board = this.props.get('dice')!;
      board.setMatrixAt(board.count++, this.spin.makeRotationY(look.facing).setPosition((look.x + other.x) / 2, (look.y + other.y) / 2, (look.z + other.z) / 2));
    }
    const load = u.carry ? this.loads.get(u.carry.resource)! : u.pail && look.labour < 0.4 ? this.loads.get('pottery')! : null;
    if (load) {
      const down = look.low;
      const [side, ahead] = [0.55 * down, 0.05 * down];
      this.matrix.makeRotationY(look.facing).setPosition(
        look.x + Math.cos(look.facing) * -side + Math.sin(look.facing) * ahead, look.y + (this.rig.root.y + CROWN * this.scale.y) * (1 - down) + 0.08 * down, look.z + Math.sin(look.facing) * side + Math.cos(look.facing) * ahead,
      );
      load.setMatrixAt(load.count++, this.matrix);
    }
    if (chosen) {
      const r = look.horse ? 1.75 : 1;
      this.matrix.makeScale(r, 1, r).setPosition(look.x, Math.max(look.y, this.ground.waterLevel) + 0.04, look.z);
      this.rings.setMatrixAt(this.rings.count++, this.matrix);
    }
  }
}
export type { ToolKind };
