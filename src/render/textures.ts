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

/** Pictures that several views use are painted once. */
const painted = new Map<string, THREE.Texture>();
const shared = (name: string, make: () => THREE.Texture) => {
  if (!painted.has(name)) painted.set(name, make());
  return painted.get(name)!;
};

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

export const bark = () => shared('bark', () => paint(128, 256, (c) => {
  fill(c, '#7d6148');
  scatter(c, 90, 50, (x, y, a, b) => {
    c.fillStyle = `hsl(${24 + a * 14} ${14 + b * 16}% ${26 + b * 34}% / 0.4)`;
    dot(c, x, y, 3 + a * 8, 10 + b * 26);
  });
  // Plates of old bark: a dark crack, and a bright edge beside it where the light falls.
  scatter(c, 120, 51, (x, y, a, b) => {
    const high = 16 + a * 46;
    const wide = 1.2 + b * 3;
    const bend = (b - 0.5) * 9;
    for (const [dx, color] of [[wide * 0.9, `rgb(206 174 136 / ${0.25 + a * 0.35})`], [0, `rgb(30 18 10 / ${0.45 + b * 0.4})`]] as const) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(x + dx, y);
      c.quadraticCurveTo(x + dx + bend + wide, y + high / 2, x + dx + bend * 0.3, y + high);
      c.quadraticCurveTo(x + dx + bend - wide, y + high / 2, x + dx, y);
      c.fill();
    }
  });
  scatter(c, 150, 53, (x, y, a, b) => {
    c.fillStyle = a > 0.5 ? `rgb(38 24 14 / ${0.2 + b * 0.35})` : `rgb(196 166 130 / ${0.15 + b * 0.3})`;
    c.fillRect(x, y, 2 + b * 7, 1 + a * 1.6);
  });
}));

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
  const woman = who === 'woman';
  const [brow, lip, nose, cheek] = [[1, 1, 1, 1], [1.25, 1.15, 1.25, 0.7], [0.8, 0.88, 0.85, 1.6], [0.9, 0.75, 1.2, 1.2]][look];
  fill(c, '#ece0d6');
  // Pores, freckles and uneven tan.
  scatter(c, 60, 91, (x, y, a, b) => {
    const g = c.createRadialGradient(x, y, 0, x, y, 10 + b * 18);
    const tone = a > 0.5 ? '255 246 236' : '122 66 44';
    g.addColorStop(0, `rgb(${tone} / ${b * 0.12})`);
    g.addColorStop(1, `rgb(${tone} / 0)`);
    c.fillStyle = g;
    c.fillRect(x - 24, y - 24, 48, 48);
  });
  scatter(c, 900, 92, (x, y, a, b) => {
    c.fillStyle = a > 0.45 ? `rgb(94 48 30 / ${b * 0.14})` : `rgb(255 240 226 / ${b * 0.14})`;
    dot(c, x, y, 0.5 + a * 0.7);
  });
  /** A patch of colour without an edge. */
  const soft = (x: number, y: number, rx: number, ry: number, rgb: string, strength: number) => {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgb(${rgb} / ${strength})`);
    g.addColorStop(0.5, `rgb(${rgb} / ${strength * 0.55})`);
    g.addColorStop(1, `rgb(${rgb} / 0)`);
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  const M = 128;
  const SHADE = '84 38 22';
  soft(M, 88, 44, 22, '255 236 214', 0.3);
  soft(M, 128, 7, 40, '255 236 214', 0.34);
  soft(M, 160, 13, 8, '176 78 52', 0.2);
  for (const s of [-1, 1]) {
    // Sockets, cheekbones and the hollow below them.
    soft(M + s * 23, 119, 23, 15, SHADE, 0.42);
    soft(M + s * 11, 119, 8, 13, SHADE, 0.3);
    soft(M + s * 34, 142, 17, 10, '255 226 200', 0.24);
    soft(M + s * 33, 153, 19, 13, '190 74 50', 0.13 * cheek);
    soft(M + s * 42, 172, 17, 28, SHADE, woman ? 0.16 : 0.27);
    soft(M + s * 13, 143, 6, 20, SHADE, 0.2);
    soft(M + s * 6.5 * nose, 156, 4.4, 3.4, '40 14 8', 0.62);
    soft(M + s * 11.5 * nose, 153, 4, 6, SHADE, 0.3);
    // The eye: never pure white, and shaded by the lid above it.
    c.save();
    c.beginPath();
    c.moveTo(M + s * 13.5, 124);
    c.quadraticCurveTo(M + s * 22, 115, M + s * 33.5, 122);
    c.quadraticCurveTo(M + s * 24, 129.5, M + s * 13.5, 124);
    c.clip();
    c.fillStyle = '#cdbfb2';
    c.fillRect(M - 45, 108, 90, 28);
    c.fillStyle = '#2c180e';
    dot(c, M + s * 23, 121.8, 5.6);
    c.fillStyle = '#5a3520';
    dot(c, M + s * 23, 123.4, 3.8, 3);
    c.fillStyle = '#080403';
    dot(c, M + s * 23, 121.8, 2.6);
    c.fillStyle = 'rgb(30 12 6 / 0.5)';
    c.fillRect(M - 45, 112, 90, 7);
    c.fillStyle = 'rgb(255 250 240 / 0.9)';
    dot(c, M + s * 23 + 1.8, 120.4, 1);
    c.restore();
    c.lineCap = 'round';
    c.strokeStyle = woman ? '#120906' : 'rgb(38 17 10 / 0.9)';
    c.lineWidth = woman ? 2.4 : 1.8;
    c.beginPath();
    c.moveTo(M + s * 13.5, 124);
    c.quadraticCurveTo(M + s * 22, 114.4, M + s * (woman ? 36 : 33.5), woman ? 120.5 : 122);
    c.stroke();
    c.strokeStyle = `rgb(60 26 16 / ${woman ? 0.6 : 0.4})`;
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(M + s * 15, 125);
    c.quadraticCurveTo(M + s * 24, 130.5, M + s * 33, 123);
    c.stroke();
    // The fold of the lid.
    c.beginPath();
    c.moveTo(M + s * 14, 117.5);
    c.quadraticCurveTo(M + s * 23, 110.5, M + s * 35, 117.5);
    c.stroke();
    // Brows of single hairs.
    const hairs = Math.round((woman ? 26 : 40) * brow);
    for (let i = 0; i < hairs; i++) {
      const t = i / hairs;
      const x = M + s * (11 + t * 27);
      const y = (woman ? 107 : 109) - Math.sin(t * 2.3 + 0.35) * (woman ? 7 : 5) + (noise(i, s + 2, 93) - 0.5) * (woman ? 1.6 : 3) * brow;
      c.strokeStyle = look === 3 ? `rgb(150 140 128 / 0.75)` : 'rgb(24 13 9 / 0.62)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x, y + 1.6);
      c.lineTo(x + s * (2.4 + t * 2), y - 1.6 + t * 2.4);
      c.stroke();
    }
  }
  // Lips a little darker than the skin.
  const mouth = 180;
  c.save();
  c.translate(M, mouth);
  c.scale(0.95 + lip * 0.05, lip);
  const upper = woman ? '142 62 50' : '122 62 46';
  c.fillStyle = `rgb(${upper} / 0.72)`;
  c.beginPath();
  c.moveTo(-14, 0);
  c.quadraticCurveTo(-5, -6, 0, -3.6);
  c.quadraticCurveTo(5, -6, 14, 0);
  c.quadraticCurveTo(0, 2.4, -14, 0);
  c.fill();
  c.fillStyle = `rgb(${woman ? '172 84 68' : '148 82 62'} / 0.62)`;
  c.beginPath();
  c.moveTo(-13, 0.4);
  c.quadraticCurveTo(0, 2.6, 13, 0.4);
  c.quadraticCurveTo(0, 11.5, -13, 0.4);
  c.fill();
  c.strokeStyle = 'rgb(48 16 10 / 0.75)';
  c.lineWidth = 1.3;
  c.beginPath();
  c.moveTo(-13.5, 0);
  c.quadraticCurveTo(0, 2.6, 13.5, 0);
  c.stroke();
  c.restore();
  soft(M, mouth + 5, 6, 2.2, '255 226 208', 0.3);
  soft(M, mouth + 14, 15, 5.5, SHADE, 0.34);
  soft(M, 168, 4, 6, SHADE, 0.2);
  soft(M, 232, 60, 26, SHADE, 0.4);
  if (!woman) {
    // The shadow of a beard.
    scatter(c, 900, 94, (x, y, a, b) => {
      const [dx, dy] = [(x - M) / 46, (y - 192) / 32];
      if (dx * dx + dy * dy > 1 || (Math.abs(x - M) < 15 && Math.abs(y - mouth - 2) < 7)) return;
      c.fillStyle = look === 3 ? `rgb(200 192 180 / ${0.2 + b * 0.3})` : `rgb(36 20 14 / ${0.14 + b * 0.26})`;
      c.fillRect(x, y, 0.9, 1.2 + a);
    });
  }
  if (look === 3) {
    c.strokeStyle = 'rgb(74 32 20 / 0.34)';
    c.lineWidth = 1.5;
    const line = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => {
      c.beginPath();
      c.moveTo(x0, y0);
      c.quadraticCurveTo(x1, y1, x2, y2);
      c.stroke();
    };
    for (const y of [76, 85, 94]) line(M - 30, y, M, y - 5, M + 30, y);
    for (const s of [-1, 1]) {
      line(M + s * 13, 152, M + s * 26, 162, M + s * 23, 184);
      line(M + s * 16, 133, M + s * 25, 138, M + s * 34, 132);
      for (const d of [-5, 0, 5]) line(M + s * 38, 123 + d * 0.4, M + s * 43, 123 + d, M + s * 47, 123 + d * 1.7);
    }
  } else if (woman && look !== 1) {
    c.fillStyle = '#8f241c';
    dot(c, M, 98, 2.6);
  }
};
/** Four faces in one picture, two by two. The last is an old one. */
export const faces = (who: 'man' | 'woman') => shared(`faces ${who}`, () => paint(512, 512, (c) => {
  for (let i = 0; i < 4; i++) {
    const one = document.createElement('canvas');
    one.width = one.height = 256;
    face(one.getContext('2d')!, who, i);
    c.drawImage(one, (i % 2) * 256, i < 2 ? 256 : 0);
  }
}));

export const hair = () => shared('hair', () => paint(128, 128, (c) => {
  fill(c, '#241812');
  scatter(c, 420, 101, (x, y, a, b) => {
    c.strokeStyle = a > 0.5 ? `rgb(128 92 68 / ${b * 0.34})` : `rgb(6 3 2 / ${0.2 + b * 0.35})`;
    c.lineWidth = 0.8 + b * 0.7;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + (a - 0.5) * 7, y + 14, x + (b - 0.5) * 5, y + 24 + b * 26);
    c.stroke();
  });
}));

/** Woven cotton, tinted per person. The trefoil is the motif on the robe of the "Priest-King" of Mohenjo-daro. */
export const cloth = (pattern: 'plain' | 'trefoil' | 'stripes' | 'hem') => shared(`cloth ${pattern}`, () => paint(256, 256, (c) => {
  fill(c, '#efe8da');
  // Threads spun by hand: no two are equally thick or equally dark.
  for (let i = 0; i < 256; i += 2) {
    c.fillStyle = `rgb(64 44 28 / ${0.05 + noise(i, 1, 103) * 0.06})`;
    c.fillRect(i, 0, 1, 256);
    c.fillStyle = `rgb(64 44 28 / ${0.05 + noise(i, 2, 103) * 0.06})`;
    c.fillRect(0, i, 256, 1);
  }
  scatter(c, 220, 104, (x, y, a, b) => {
    c.fillStyle = a > 0.55 ? `rgb(255 250 236 / ${0.1 + b * 0.25})` : `rgb(84 56 34 / ${0.06 + b * 0.14})`;
    if (a > 0.3) c.fillRect(x, y, 1.4, 8 + b * 26);
    else c.fillRect(x, y, 8 + b * 20, 1.4);
  });
  /** Printed or woven in, and a little worn off again. */
  const band = (y: number, high: number, color: string) => {
    for (let x = 0; x < 256; x += 2) {
      c.globalAlpha = 0.55 + noise(x, y, 105) * 0.4;
      c.fillStyle = color;
      c.fillRect(x, y + noise(x, y, 106) * 1.2, 2, high);
    }
    c.globalAlpha = 1;
  };
  if (pattern === 'trefoil') {
    for (let row = 0; row < 6; row++) for (let col = 0; col < 6; col++) {
      const x = (col + (row % 2) * 0.5) * 42.7 + 14;
      const y = row * 42.7 + 20;
      c.globalAlpha = 0.45 + noise(col, row, 107) * 0.3;
      for (const [dx, dy] of [[0, -4.6], [-4.6, 3.4], [4.6, 3.4]]) for (const wrap of [0, -256]) {
        c.fillStyle = 'rgb(250 238 208)';
        dot(c, x + dx + wrap, y + dy, 4.7);
        c.fillStyle = 'rgb(92 48 34)';
        dot(c, x + dx + wrap, y + dy, 2.2);
      }
    }
    c.globalAlpha = 1;
  } else if (pattern === 'hem') {
    // Wrapped once around the body, with the hem at the bottom.
    band(207, 3, 'rgb(96 44 30)');
    band(214, 13, 'rgb(112 52 34)');
    band(231, 3, 'rgb(96 44 30)');
    c.fillStyle = 'rgb(226 190 120 / 0.8)';
    for (let x = 4; x < 256; x += 10.24) {
      c.beginPath();
      c.moveTo(x - 3.4, 224);
      c.lineTo(x, 216.5);
      c.lineTo(x + 3.4, 224);
      c.fill();
    }
  } else if (pattern === 'stripes') {
    // The lower edge of a garment is at the bottom of the texture.
    band(204, 5, 'rgb(124 58 38)');
    band(224, 14, 'rgb(124 58 38)');
    c.fillStyle = 'rgb(214 178 112 / 0.7)';
    for (let x = 6; x < 256; x += 14.2) dot(c, x, 231, 2.4);
  }
}));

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
