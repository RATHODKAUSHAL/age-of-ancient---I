import * as THREE from 'three';
import { createRng } from '../sim/rng';
import type { Graphics } from '../storage';

/** Photographs of real materials and real animal skins. See TEXTURE_CREDITS in story/photos.ts. */
const NAMES = ['thatch', 'mud', 'mudbrick', 'brick', 'paving', 'plaster', 'stonewall', 'planks', 'roofplanks', 'rock', 'ground', 'tiger', 'lion'] as const;
/** Light and dark of four kinds of earth. They travel in the four channels of one picture, so blending them costs a single look-up. */
const EARTHS = ['earth-grass', 'earth-mud', 'earth-path', 'earth-dry'] as const;
/** Which way each bit of a surface leans, for the light to play on. */
const BUMPS = ['thatch-bump', 'mud-bump', 'mudbrick-bump', 'brick-bump', 'paving-bump', 'plaster-bump', 'stonewall-bump', 'planks-bump', 'roofplanks-bump'] as const;
export type TextureName = (typeof NAMES)[number] | (typeof EARTHS)[number] | (typeof BUMPS)[number];
export type BumpName = (typeof BUMPS)[number];
const images = new Map<TextureName, HTMLImageElement>();

/** Call before the game starts, and again when the graphics get finer. A picture that fails to load leaves its surface plain. */
export async function loadTextures(graphics: Graphics, onProgress?: (part: number) => void): Promise<void> {
  const wanted: TextureName[] = [...NAMES, ...(graphics === 'low' ? [] : EARTHS), ...(graphics === 'high' ? BUMPS : [])];
  let done = 0;
  await Promise.all(wanted.filter((n) => !images.has(n)).map(async (name, _i, all) => {
    const image = new Image();
    image.src = `${import.meta.env.BASE_URL}textures/${name}.webp`;
    try {
      await image.decode();
      images.set(name, image);
    } catch (e) {
      console.warn(`Texture ${name} could not be loaded`, e);
    }
    onProgress?.(++done / all.length);
  }));
}

function repeating<T extends THREE.Texture>(texture: T): T {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** `scale` is how many times the picture repeats per tile of the map. */
export function photo(name: TextureName, scale = 1): THREE.Texture | null {
  const image = images.get(name);
  if (!image) return null;
  const walls = WALLS[name];
  const texture = repeating(new THREE.Texture(walls ? masonry(name, image, walls) : image));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.repeat.setScalar(scale);
  return texture;
}

/** How a wall is built: rows and bricks a picture, how clearly the courses show through the coat, and how much of the coat is gone. */
interface Masonry {
  rows: number;
  across: number;
  depth: number;
  courses: number;
  bare: number;
  /** The clay under the coat. */
  clay: string;
  straw: number;
  /** How much paler the sun has made it. */
  pale: number;
}
const WALLS: Partial<Record<TextureName, Masonry>> = {
  mud: { rows: 13, across: 6, depth: 2.6, courses: 0.07, bare: 0, clay: '#a37a4e', straw: 520, pale: 1.14 },
  mudbrick: { rows: 12, across: 6, depth: 2, courses: 0.85, bare: 0, clay: '#a37a4e', straw: 260, pale: 1.22 },
  plaster: { rows: 10, across: 5, depth: 1.8, courses: 0.5, bare: 0.18, clay: '#b98e62', straw: 0, pale: 1.06 },
};
const built = new Map<TextureName, HTMLCanvasElement>();
/** Photographs of plain walls are nearly one flat colour. This lays the courses of brick, fallen plaster, straw and stains of rain into them, once. */
function masonry(name: TextureName, image: HTMLImageElement, { rows, across, depth, courses, bare, clay, straw, pale }: Masonry): HTMLCanvasElement {
  const ready = built.get(name);
  if (ready) return ready;
  const side = 512;
  const rng = createRng(name.length * 31 + rows);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(image, 0, 0, side, side);
  const photo = c.getImageData(0, 0, side, side);
  const { data } = photo;
  const mean = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) mean[k] += data[i + k];
  for (let k = 0; k < 3; k++) mean[k] /= data.length / 4;
  // Smooth noise that meets itself at the edges: broad stains, and the edge of the fallen plaster.
  const field = (cells: number, tall = cells) => {
    const grid = Float32Array.from({ length: cells * tall }, () => rng());
    return (x: number, y: number) => {
      const [u, v] = [(x / side) * cells, (y / side) * tall];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const a = (u - i) * (u - i) * (3 - 2 * (u - i));
      const b = (v - j) * (v - j) * (3 - 2 * (v - j));
      const g = (p: number, q: number) => grid[((j + q) % tall) * cells + ((i + p) % cells)];
      return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b;
    };
  };
  const [broad, middle, fine, rain] = [field(4), field(11), field(37), field(46, 3)];
  const high = side / rows;
  const wide = side / across;
  const tones = Float32Array.from({ length: rows * across }, () => rng());
  const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(clay.slice(i, i + 2), 16));
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const f = fine(x, y);
      const m = middle(x, y);
      const loose = broad(x, y) * 0.55 + m * 0.3 + f * 0.15;
      // Hands laid these bricks: no joint is quite straight.
      const row = (y + (m - 0.5) * 5) / high;
      const r = Math.floor(row);
      const col = (x + (f - 0.5) * 4) / wide + (((r % 2) + 2) % 2) * 0.5;
      const q = Math.floor(col);
      const own = tones[(((r % rows) + rows) % rows) * across + (((q % across) + across) % across)];
      const [u, v] = [(col - q) * wide, (row - r) * high];
      const gap = 1.6 + f * 2.2;
      const near = Math.min(u, wide - u, v, high - v);
      const joint = near < gap ? 1 - near / gap : 0;
      // The upper edge of each brick catches the light, and the lower one lies in the dark.
      const lip = v < gap + 4 && v > gap ? 0.13 : v > high - gap - 4 ? -0.1 : 0;
      const off = bare ? Math.min(1, Math.max(0, (loose - (1 - bare) * 0.78) * 14)) : 0;
      const rim = bare ? Math.max(0, 1 - Math.abs(loose - (1 - bare) * 0.78 + 0.008) * 70) : 0;
      const show = Math.max(courses, off);
      const light = (1 + ((own - 0.5) * 0.26 + lip) * show) * (1 - joint * 0.42 * show) * (0.88 + broad(y, x) * 0.24) * pale * (1 - rim * 0.34) * (1 - Math.max(0, rain(x, y) - 0.62) * 0.75);
      for (let k = 0; k < 3; k++) {
        const coat = mean[k] + (data[i + k] - mean[k]) * depth;
        const brick = (k === 0 ? cr : k === 1 ? cg : cb) * (0.78 + own * 0.44) + (data[i + k] - mean[k]) * depth;
        data[i + k] = (coat + (brick - coat) * off) * light;
      }
    }
  }
  c.putImageData(photo, 0, 0);
  c.lineCap = 'round';
  for (let i = 0; i < straw; i++) {
    const [x, y, a, long] = [rng() * side, rng() * side, rng() * Math.PI, 3 + rng() * 9];
    c.strokeStyle = rng() < 0.6 ? `rgb(238 208 146 / ${0.2 + rng() * 0.35})` : `rgb(70 42 20 / ${0.2 + rng() * 0.3})`;
    c.lineWidth = 0.7 + rng() * 0.8;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * long, y + Math.sin(a) * long);
    c.stroke();
  }
  built.set(name, canvas);
  return canvas;
}

export function bump(name: BumpName): THREE.Texture | null {
  const image = images.get(name);
  return image ? repeating(new THREE.Texture(image)) : null;
}

/** Grass, cracked mud, trodden earth and dry ground, in red, green, blue and alpha. */
export function earths(): THREE.DataTexture | null {
  const pictures = EARTHS.map((n) => images.get(n));
  if (pictures.some((p) => !p)) return null;
  const size = pictures[0]!.naturalWidth;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const data = new Uint8Array(size * size * 4);
  pictures.forEach((picture, channel) => {
    context.drawImage(picture!, 0, 0, size, size);
    const from = context.getImageData(0, 0, size, size).data;
    for (let i = 0; i < size * size; i++) data[i * 4 + channel] = from[i * 4];
  });
  const texture = repeating(new THREE.DataTexture(data, size, size));
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}
