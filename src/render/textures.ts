import * as THREE from 'three';
import { noise } from '../sim/rng';

/** A texture drawn in code. Photographed ones are in photoTextures.ts. */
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

export const bark = () => paint(64, 128, (c) => {
  fill(c, '#7a5a3d');
  scatter(c, 130, 51, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(44 28 16 / ${0.3 + b * 0.4})` : `rgb(176 140 102 / ${0.2 + b * 0.35})`;
    c.fillRect(x, y, 1 + b * 2.5, 12 + a * 26);
  });
});

/** Left half: bark. Right half: a cut trunk with its rings and the cracks of drying. */
export const cutWood = () => paint(256, 256, (c) => {
  fill(c, '#6f5238');
  scatter(c, 420, 51, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(36 22 13 / ${0.3 + b * 0.4})` : `rgb(170 134 98 / ${0.15 + b * 0.35})`;
    c.fillRect(x, y, 1 + b * 3, 14 + a * 34);
  });
  c.save();
  c.beginPath();
  c.rect(128, 0, 128, 256);
  c.clip();
  c.fillStyle = '#b98f61';
  c.fillRect(128, 0, 128, 256);
  // Drawn twice as high as wide, like the half of the picture it fills.
  c.translate(192, 128);
  c.scale(1, 2);
  for (let i = 0; i < 17; i++) {
    const r = 64 - i * 3.7 - (i % 3) * 0.7;
    c.fillStyle = i < 2 ? '#8b6440' : i % 2 ? '#a87c4e' : `hsl(${31 + (i % 3) * 2} 40% ${58 - i * 0.9}%)`;
    c.beginPath();
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      const out = Math.max(0.5, r * (1 + Math.sin(a * 3 + 1) * 0.035 + Math.sin(a * 7 + i * 0.4) * 0.012));
      c.lineTo(Math.cos(a) * out + i * 0.25, Math.sin(a) * out);
    }
    c.fill();
  }
  c.strokeStyle = 'rgb(52 30 16 / 0.75)';
  for (const [a, from, to] of [[0.5, 4, 46], [2.3, 8, 38], [3.9, 2, 52], [5.2, 14, 40], [1.4, 20, 44]]) {
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(Math.cos(a) * from, Math.sin(a) * from);
    c.lineTo(Math.cos(a + 0.05) * (from + to) / 2, Math.sin(a + 0.05) * (from + to) / 2);
    c.lineTo(Math.cos(a) * to, Math.sin(a) * to);
    c.stroke();
  }
  c.restore();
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

/** Ploughed soil: rows of clods, crossed by furrows both ways. */
export const clods = () => paint(256, 256, (c) => {
  fill(c, '#8d8272');
  for (let row = 0; row < 14; row++) {
    for (let col = 0; col < 14; col++) {
      const a = noise(col, row, 151);
      const b = noise(col, row, 152);
      const size = 256 / 14;
      c.fillStyle = `hsl(${34 + a * 10} ${8 + b * 8}% ${62 + a * 20}%)`;
      c.beginPath();
      c.roundRect(col * size + 1.2 + b * 2, row * size + 1.2 + a * 2, size - 4 - a * 2, size - 4 - b * 2, 4);
      c.fill();
      c.fillStyle = 'rgb(255 250 238 / 0.35)';
      dot(c, col * size + size * 0.42, row * size + size * 0.4, 3.4, 2);
    }
  }
});

/** A face, painted flat and laid on the front of the head. The left edge stays plain, for the rest of the body. */
const face = (c: Draw, who: 'man' | 'woman', look: number) => {
  const [brow, lip, nose, cheek] = [[1, 1, 1, 1], [1.35, 1.25, 1.4, 0.7], [0.8, 0.85, 0.85, 1.9], [0.9, 0.75, 1.3, 1.2]][look];
  fill(c, '#f6ece4');
  scatter(c, 240, 91, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(255 255 255 / ${b * 0.16})` : `rgb(120 60 40 / ${b * 0.09})`;
    dot(c, x, y, 3 + b * 9);
  });
  const soft = (x: number, y: number, rx: number, ry: number, color: string) => {
    for (let i = 4; i > 0; i--) {
      c.fillStyle = color;
      dot(c, x, y, (rx * i) / 4, (ry * i) / 4);
    }
  };
  const M = 128;
  for (const s of [-1, 1]) {
    soft(M + s * 24, 121, 15, 9, 'rgb(90 40 26 / 0.13)');
    soft(M + s * 32, 152, 15, 11, `rgb(205 80 60 / ${0.07 * cheek})`);
    c.fillStyle = '#fffdf8';
    dot(c, M + s * 23.5, 122, 10, 5.6);
    c.fillStyle = '#3a2013';
    dot(c, M + s * 23, 122, 4.9, 5.3);
    c.fillStyle = '#0d0705';
    dot(c, M + s * 23, 122, 2.6, 3);
    c.fillStyle = '#ffffff';
    dot(c, M + s * 23 + 1.8, 120.2, 1.3);
    // Lids, darker for women, who lined their eyes with kohl.
    c.strokeStyle = who === 'woman' ? '#140b08' : 'rgb(50 24 16 / 0.8)';
    c.lineWidth = who === 'woman' ? 3 : 2;
    c.beginPath();
    c.ellipse(M + s * 23.5, 123, 11, 7, 0, Math.PI * 1.04, Math.PI * 1.96);
    c.stroke();
    if (who === 'woman') {
      c.beginPath();
      c.moveTo(M + s * 33, 121);
      c.lineTo(M + s * 40, 117);
      c.stroke();
    }
    c.strokeStyle = look === 3 ? '#8d857c' : '#1c100b';
    c.lineWidth = (who === 'woman' ? 3 : 5) * brow;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(M + s * 11, 107);
    c.quadraticCurveTo(M + s * 25, who === 'woman' ? 98 : 101, M + s * 38, 109);
    c.stroke();
    soft(M + s * 6.5 * nose, 153, 3, 2.4, 'rgb(70 25 15 / 0.25)');
  }
  soft(M, 158, 9, 4, 'rgb(90 40 25 / 0.12)');
  c.save();
  c.translate(M, 181);
  c.scale(0.94 + lip * 0.06, lip);
  c.translate(-M, -181);
  c.fillStyle = who === 'woman' ? ['#b23a30', '#a83a44', '#b8503a', '#a05a4c'][look] : '#a8584a';
  c.beginPath();
  c.moveTo(M - 14, 181);
  c.quadraticCurveTo(M - 5, 174, M, 177.5);
  c.quadraticCurveTo(M + 5, 174, M + 14, 181);
  c.quadraticCurveTo(M, 192, M - 14, 181);
  c.fill();
  c.strokeStyle = 'rgb(70 20 15 / 0.7)';
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(M - 13, 181);
  c.quadraticCurveTo(M, 184, M + 13, 181);
  c.stroke();
  c.restore();
  // Shade under the lip and beside the nose rounds the face.
  soft(M, 197, 13, 4, 'rgb(90 40 25 / 0.09)');
  for (const s of [-1, 1]) soft(M + s * 13, 140, 4, 15, 'rgb(110 50 30 / 0.05)');
  if (look === 3) {
    c.strokeStyle = 'rgb(80 36 22 / 0.3)';
    c.lineWidth = 1.8;
    const line = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => {
      c.beginPath();
      c.moveTo(x0, y0);
      c.quadraticCurveTo(x1, y1, x2, y2);
      c.stroke();
    };
    for (const y of [76, 85, 94]) line(M - 30, y, M, y - 5, M + 30, y);
    for (const s of [-1, 1]) {
      line(M + s * 13, 150, M + s * 26, 162, M + s * 23, 184);
      line(M + s * 16, 133, M + s * 25, 138, M + s * 34, 132);
      for (const d of [-5, 0, 5]) line(M + s * 38, 123 + d * 0.4, M + s * 43, 123 + d, M + s * 47, 123 + d * 1.7);
    }
  } else if (who === 'woman' && look !== 1) {
    c.fillStyle = '#b3201c';
    dot(c, M, 99, 3.4);
  }
};
/** Four faces in one picture, two by two. The last is an old one. */
export const faces = (who: 'man' | 'woman') => paint(512, 512, (c) => {
  for (let i = 0; i < 4; i++) {
    const one = document.createElement('canvas');
    one.width = one.height = 256;
    face(one.getContext('2d')!, who, i);
    c.drawImage(one, (i % 2) * 256, i < 2 ? 256 : 0);
  }
});

export const hair = () => paint(64, 64, (c) => {
  fill(c, '#2a1d18');
  scatter(c, 90, 101, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(110 82 66 / ${b * 0.4})` : 'rgb(8 4 2 / 0.4)';
    c.fillRect(x, y, 1.3, 14 + b * 22);
  });
});

/** Woven cotton, tinted per person. The trefoil is the motif on the robe of the "Priest-King" of Mohenjo-daro. */
export const cloth = (pattern: 'plain' | 'trefoil' | 'stripes' | 'hem') => paint(128, 128, (c) => {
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
  } else if (pattern === 'hem') {
    // Wrapped once around a skirt, with the hem at the bottom.
    for (let y = 14; y < 92; y += 13) for (let x = 0; x < 128; x += 8) {
      c.fillStyle = 'rgb(255 248 226 / 0.9)';
      dot(c, x + ((y - 14) / 13) % 2 * 4, y, 1.1, 2);
    }
    c.fillStyle = 'rgb(247 214 120)';
    c.fillRect(0, 100, 128, 5);
    c.fillRect(0, 118, 128, 7);
    c.fillStyle = 'rgb(70 26 20 / 0.8)';
    for (let x = 2; x < 128; x += 8) dot(c, x, 111.5, 2.6, 4);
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
export const fur = () => paint(256, 256, (c) => {
  fill(c, '#e6ddd0');
  // Broad soft changes of tone, then short hairs that lie along the body.
  scatter(c, 26, 109, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(255 250 240 / ${0.05 + b * 0.09})` : `rgb(92 66 44 / ${0.04 + b * 0.08})`;
    c.beginPath();
    c.ellipse(x, y, 18 + a * 26, 12 + b * 16, a * 3, 0, Math.PI * 2);
    c.fill();
  });
  scatter(c, 3600, 111, (x, y, a, b) => {
    c.strokeStyle = a > 0.5 ? `rgb(255 252 245 / ${0.12 + b * 0.26})` : `rgb(58 38 22 / ${0.08 + b * 0.22})`;
    c.lineWidth = 0.8 + b * 0.5;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 4, y + 1 + a * 2, x + 7 + b * 5, y + 3 + a * 3);
    c.stroke();
  });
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

/** Gives every triangle its own corners. */
export function unshared(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) return g;
  const index = g.index.array;
  const out = new THREE.BufferGeometry();
  for (const [name, { array, itemSize }] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const to = new Float32Array(index.length * itemSize);
    for (let i = 0, n = 0; i < index.length; i++) for (let k = 0, from = index[i] * itemSize; k < itemSize; k++) to[n++] = array[from + k];
    out.setAttribute(name, new THREE.BufferAttribute(to, itemSize));
  }
  return out;
}

/** Give a whole shape one colour, so differently coloured shapes can be merged into one mesh. */
export function tint(geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const flat = unshared(geometry);
  const { r, g, b } = new THREE.Color(color);
  const count = flat.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = r;
    colors[i + 1] = g;
    colors[i + 2] = b;
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

/** Crocodile hide: rows of horny plates. */
export const scales = () => paint(128, 128, (c) => {
  fill(c, '#6f6a5c');
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const light = 62 + noise(col, row, 141) * 30;
      const x = col * 16 + (row % 2) * 8;
      for (const dx of [0, -128]) {
        c.fillStyle = `hsl(48 14% ${light}%)`;
        dot(c, x + dx + 8, row * 16 + 8, 7, 6.6);
        c.fillStyle = `hsl(50 20% ${light + 12}%)`;
        dot(c, x + dx + 6.5, row * 16 + 6.5, 3.4, 2.8);
      }
    }
  }
});
