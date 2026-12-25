import * as THREE from 'three';

/** Photographs of real materials and real animal skins. See TEXTURE_CREDITS in story/photos.ts. */
const NAMES = ['thatch', 'mud', 'mudbrick', 'brick', 'paving', 'plaster', 'stonewall', 'planks', 'roofplanks', 'rock', 'ground', 'tiger', 'lion'] as const;
export type TextureName = (typeof NAMES)[number];
const images = new Map<TextureName, HTMLImageElement>();

/** Call before the game starts. A picture that fails to load leaves its surface plain. */
export async function loadTextures(): Promise<void> {
  await Promise.all(NAMES.filter((n) => !images.has(n)).map(async (name) => {
    const image = new Image();
    image.src = `${import.meta.env.BASE_URL}textures/${name}.webp`;
    try {
      await image.decode();
      images.set(name, image);
    } catch (e) {
      console.warn(`Texture ${name} could not be loaded`, e);
    }
  }));
}

/** `scale` is how many times the picture repeats per tile of the map. */
export function photo(name: TextureName, scale = 1): THREE.Texture | null {
  const image = images.get(name);
  if (!image) return null;
  const texture = new THREE.Texture(image);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.repeat.setScalar(scale);
  texture.needsUpdate = true;
  return texture;
}
