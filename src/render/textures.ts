import * as THREE from 'three';
import { noise } from '../sim/rng';

/** Every texture is drawn in code, so the game ships no image files and owes no licences. */
export function paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

type Draw = CanvasRenderingContext2D;
const fill = (c: Draw, color: string) => {
  c.fillStyle = color;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
};
/** Scatter marks, repeated across the edges so the texture tiles. */
function scatter(c: Draw, count: number, seed: number, mark: (x: number, y: number, a: number, b: number) => void) {
  const { width, height } = c.canvas;
  for (let i = 0; i < count; i++) {
    const x = noise(i, 0, seed) * width;
    const y = noise(i, 1, seed) * height;
    for (const dx of [0, -width]) for (const dy of [0, -height]) mark(x + dx, y + dy, noise(i, 2, seed), noise(i, 3, seed));
  }
}
const dot = (c: Draw, x: number, y: number, rx: number, ry = rx, turn = 0) => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  c.fill();
};

export function bricks(hue: number, saturation: number, light: number): THREE.Texture {
  return paint(128, 128, (c) => {
    fill(c, `hsl(${hue + 6} ${saturation * 0.6}% ${light}%)`);
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 4; col++) {
        // Wrap the half brick at the edge so the pattern repeats without a seam.
        const shade = noise((col + 4) % 4, row, 9);
        c.fillStyle = `hsl(${hue + shade * 8} ${saturation + shade * 8}% ${light - 2 + shade * 10}%)`;
        c.fillRect(col * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
      }
    }
  });
}

/** Fine strokes: upright for reed walls and thatch, scattered for mud plaster. */
export function strokes(base: string, hue: number, light: number, upright: boolean): THREE.Texture {
  return paint(128, 128, (c) => {
    fill(c, base);
    for (let i = 0; i < 420; i++) {
      const a = noise(i, 0, 21);
      const b = noise(i, 7, 22);
      c.fillStyle = `hsl(${hue + a * 8} 38% ${light + (b - 0.5) * 26}% / 0.5)`;
      if (upright) c.fillRect(Math.floor(a * 64) * 2, b * 128 - 24, 2, 48);
      else c.fillRect(a * 124, b * 126, 4 + a * 5, 2);
    }
    if (upright) {
      c.fillStyle = 'rgb(80 52 28 / 0.45)';
      c.fillRect(0, 40, 128, 3);
      c.fillRect(0, 104, 128, 3);
    }
  });
}

/** Light grain laid over the coloured ground: soil, grit and dry grass. */
export const groundGrain = () => paint(256, 256, (c) => {
  fill(c, '#f1ece2');
  scatter(c, 1500, 31, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(255 255 250 / ${0.2 + b * 0.35})` : `rgb(96 76 48 / ${0.05 + b * 0.13})`;
    if (a > 0.9 || a < 0.07) c.fillRect(x, y, 1.2, 3 + b * 5);
    else dot(c, x, y, 0.8 + b * 2.2, 0.7 + a * 1.4);
  });
});

/** Ripples: thin light and dark crescents. */
export const ripples = () => paint(256, 256, (c) => {
  fill(c, '#c9dfe2');
  c.lineCap = 'round';
  scatter(c, 210, 41, (x, y, a, b) => {
    c.strokeStyle = a > 0.45 ? `rgb(255 255 255 / ${0.25 + b * 0.5})` : `rgb(30 84 104 / ${0.15 + b * 0.3})`;
    c.lineWidth = 1 + b * 1.6;
    const w = 7 + a * 20;
    c.beginPath();
    c.moveTo(x - w, y);
    c.quadraticCurveTo(x, y - 3 - b * 6, x + w, y);
    c.stroke();
  });
});

export const bark = () => paint(64, 128, (c) => {
  fill(c, '#7a5a3d');
  scatter(c, 130, 51, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(44 28 16 / ${0.3 + b * 0.4})` : `rgb(176 140 102 / ${0.2 + b * 0.35})`;
    c.fillRect(x, y, 1 + b * 2.5, 12 + a * 26);
  });
});

export const leaves = () => paint(128, 128, (c) => {
  fill(c, '#8b9a4e');
  scatter(c, 520, 61, (x, y, a, b) => {
    c.fillStyle = `hsl(${66 + a * 24} ${34 + b * 18}% ${22 + b * 40}% / 0.8)`;
    dot(c, x, y, 2 + a * 3.5, 1.2 + b * 1.6, a * 6.3);
  });
});

export const rock = (hue: number, saturation: number, vein?: string) => paint(128, 128, (c) => {
  fill(c, `hsl(${hue} ${saturation}% 60%)`);
  scatter(c, 420, 71, (x, y, a, b) => {
    c.fillStyle = `hsl(${hue} ${saturation}% ${34 + a * 50}% / ${0.2 + b * 0.35})`;
    dot(c, x, y, 1 + b * 5, 1 + a * 3, a * 3);
  });
  c.lineCap = 'round';
  scatter(c, vein ? 26 : 12, 72, (x, y, a, b) => {
    c.strokeStyle = vein ?? 'rgb(48 42 36 / 0.55)';
    c.lineWidth = vein ? 3 + b * 7 : 1 + b;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (a - 0.5) * 34, y + b * 16);
    c.lineTo(x + (b - 0.5) * 44, y + 16 + a * 16);
    c.stroke();
  });
});

/** Ploughed earth: ridges running along the rows. */
export const soil = (hue: number, light: number) => paint(128, 128, (c) => {
  fill(c, `hsl(${hue} 34% ${light}%)`);
  scatter(c, 520, 81, (x, y, a, b) => {
    c.fillStyle = `hsl(${hue + a * 8} 32% ${light + (b - 0.5) * 30}% / 0.6)`;
    dot(c, x, y, 1 + a * 4, 0.8 + b * 1.6);
  });
});

export const skin = () => paint(64, 64, (c) => {
  fill(c, '#f4ebe4');
  scatter(c, 130, 91, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(255 255 255 / ${b * 0.25})` : `rgb(120 70 50 / ${b * 0.14})`;
    dot(c, x, y, 2 + b * 5);
  });
});

/** A face, placed so that it looks forward when wrapped around a sphere. */
export const face = () => paint(128, 64, (c) => {
  fill(c, '#f4ebe4');
  for (const s of [-1, 1]) {
    c.fillStyle = '#fffaf0';
    dot(c, 32 + s * 6.5, 29, 3.6, 2.4);
    c.fillStyle = '#20130d';
    dot(c, 32 + s * 6.5, 29, 1.7, 2.1);
    c.fillRect(32 + s * 6.5 - 4.5, 24, 9, 1.8);
    c.fillStyle = 'rgb(205 90 70 / 0.22)';
    dot(c, 32 + s * 10, 37, 4, 3);
  }
  c.fillStyle = 'rgb(90 45 30 / 0.45)';
  c.fillRect(31, 30, 2.4, 7);
  c.fillStyle = '#8f3a30';
  dot(c, 32, 42, 4.4, 1.5);
});

export const hair = () => paint(64, 64, (c) => {
  fill(c, '#2a1d18');
  scatter(c, 90, 101, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(110 82 66 / ${b * 0.4})` : 'rgb(8 4 2 / 0.4)';
    c.fillRect(x, y, 1.3, 14 + b * 22);
  });
});

/** Woven cotton, tinted per person. The trefoil is the motif on the robe of the "Priest-King" of Mohenjo-daro. */
export const cloth = (pattern: 'plain' | 'trefoil' | 'stripes') => paint(128, 128, (c) => {
  fill(c, '#f6f1e6');
  c.fillStyle = 'rgb(70 50 34 / 0.09)';
  for (let i = 0; i < 128; i += 4) {
    c.fillRect(i, 0, 1.6, 128);
    c.fillRect(0, i, 128, 1.6);
  }
  if (pattern === 'trefoil') {
    for (let y = 16; y < 128; y += 32) {
      for (let x = 16; x < 128; x += 32) {
        const cx = x + (((y - 16) / 32) % 2) * 16;
        c.fillStyle = 'rgb(255 250 232)';
        for (const [dx, dy] of [[0, -4.5], [-4.5, 3.5], [4.5, 3.5]]) for (const wrap of [0, -128]) dot(c, cx + dx + wrap, y + dy, 5.4);
        c.fillStyle = 'rgb(66 34 26 / 0.75)';
        for (const [dx, dy] of [[0, -4.5], [-4.5, 3.5], [4.5, 3.5]]) for (const wrap of [0, -128]) dot(c, cx + dx + wrap, y + dy, 2.5);
      }
    }
  } else if (pattern === 'stripes') {
    // The lower edge of a garment is at the bottom of the texture.
    c.fillStyle = 'rgb(120 40 28 / 0.85)';
    c.fillRect(0, 100, 128, 6);
    c.fillRect(0, 112, 128, 12);
    c.fillStyle = 'rgb(246 214 130)';
    for (let x = 4; x < 128; x += 12) dot(c, x, 118, 3);
  }
});

export const weave = () => paint(64, 64, (c) => {
  fill(c, '#b98d52');
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      c.fillStyle = (x + y) % 16 ? '#d1a768' : '#94683a';
      c.fillRect(x + 1, y + 1, 7, 6);
    }
  }
});

/** Short hairs in lighter and darker tones of the coat, tinted by the animal's own colours. */
export const fur = () => paint(128, 128, (c) => {
  fill(c, '#ece4d8');
  scatter(c, 900, 111, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(255 255 255 / ${0.2 + b * 0.35})` : `rgb(60 38 20 / ${0.1 + b * 0.25})`;
    c.fillRect(x, y, 1.4, 4 + b * 6);
  });
});

export const tigerStripes = () => paint(128, 128, (c) => {
  fill(c, '#f4ead8');
  c.fillStyle = '#1d120b';
  for (let i = 0; i < 9; i++) {
    const y = i * 14.2 + 4;
    for (const [from, to] of [[2, 58], [66, 122]]) {
      const w = 3.4 + noise(i, from, 121) * 3;
      c.beginPath();
      c.moveTo(from, y);
      c.quadraticCurveTo((from + to) / 2, y - 5 - w, to, y + noise(i, to, 122) * 6);
      c.quadraticCurveTo((from + to) / 2, y + w, from, y);
      c.fill();
    }
  }
});

export const elephantHide = () => paint(128, 128, (c) => {
  fill(c, '#ddd8d2');
  scatter(c, 150, 131, (x, y, a, b) => {
    c.strokeStyle = `rgb(44 38 36 / ${0.15 + b * 0.3})`;
    c.lineWidth = 0.8 + b;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 9, y + (a - 0.5) * 12, x + 18 + a * 10, y + (b - 0.5) * 6);
    c.stroke();
  });
});

/** Give a whole shape one colour, so differently coloured shapes can be merged into one mesh. */
export function tint(geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const { r, g, b } = new THREE.Color(color);
  const count = flat.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}
