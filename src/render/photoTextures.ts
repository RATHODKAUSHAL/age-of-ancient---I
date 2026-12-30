import * as THREE from 'three';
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
  const texture = repeating(new THREE.Texture(image));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.repeat.setScalar(scale);
  return texture;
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
