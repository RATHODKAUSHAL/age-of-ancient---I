// The small pictures of the goods, modelled and lit like real things on a table. bake.mjs opens this page and stores what it draws.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { add, bakeAll, lump, mat, metal, painted, rnd, rock, scene, tube, turned } from '../studio.js';

const GOODS = {
  food() {
    const straw = mat('#c98a26', null, { roughness: 0.7 });
    const grain = mat('#dd9a2a', null, { roughness: 0.55 });
    for (let i = 0; i < 9; i++) {
      const t = (i - 4) / 4;
      const z = Math.cos(i * 2.4) * 0.25;
      const top = [t * 1.25, 1.55 - t * t * 0.55, z];
      tube([[-t * 0.55, -1.9, -z], [0, -0.55, 0], [t * 0.6, 0.6, z * 0.7], top], 0.05, straw);
      const dir = new THREE.Vector3(t * 0.9, 1, 0).normalize();
      for (let k = 0; k < 12; k++) {
        const side = k % 2 ? 1 : -1;
        const at = new THREE.Vector3(...top).addScaledVector(dir, (k - 7) * 0.115);
        add(new THREE.SphereGeometry(0.15, 10, 8).scale(0.72, 1.45, 0.8), grain, [at.x + side * 0.11 * dir.y, at.y - side * 0.11 * dir.x, at.z + 0.05], [0, 0, -Math.atan2(dir.x, dir.y) - side * 0.45]);
      }
    }
    add(new THREE.TorusGeometry(0.27, 0.13, 12, 30).scale(1, 1, 1.3), mat('#a8351d'), [0, -0.6, 0], [Math.PI / 2, 0, 0]);
  },
  wood() {
    const end = painted(128, (g, s) => {
      g.fillStyle = '#cf9455';
      g.fillRect(0, 0, s, s);
      for (let r = 6; r < 64; r += 6) {
        g.strokeStyle = r % 12 ? '#9c6430' : '#6f431d';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(s / 2 + 2, s / 2, r, r * 0.95, 0, 0, 7);
        g.stroke();
      }
    });
    for (const [x, y, turn] of [[-0.78, -0.85, 0.05], [0.8, -0.85, -0.06], [0, 0.52, 0.02]]) {
      const g = new THREE.CylinderGeometry(0.76, 0.8, 2.9, 28, 8, true);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 1 + Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 9 + x) * 0.035;
        p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
      }
      g.computeVertexNormals();
      add(g, mat('#6e4326', 'thatch', { roughness: 0.95 }), [x, y, -0.2], [Math.PI / 2, 0, turn]);
      add(new THREE.CircleGeometry(0.78, 30), mat('#ffffff', null, { map: end }), [x, y, 1.26]);
    }
  },
  stone() {
    const m = mat('#a3a5aa', null, { flatShading: true, roughness: 0.95 });
    add(rock(1.25), m, [-0.45, 0.1, -0.3]);
    add(rock(0.85), m, [1.05, -0.6, 0.35]);
    add(rock(0.62), m, [-0.75, -0.95, 1.05]);
  },
  clay() {
    const m = mat('#96502f', 'mud', { roughness: 0.42 });
    add(lump(1.35, 0.2).scale(1.15, 0.82, 1), m, [-0.1, -0.35, -0.2]);
    add(lump(0.7, 0.2), m, [-0.35, 0.72, -0.2]);
    add(lump(0.52, 0.16), m, [1.25, -0.85, 0.85]);
    add(lump(0.38, 0.12), m, [-1.25, -1, 1]);
  },
  bricks() {
    const brick = () => mat(['#a8452a', '#96391f', '#b55334'][Math.floor(rnd(0, 3))], 'plaster', { roughness: 0.95 });
    const one = new RoundedBoxGeometry(1.72, 0.72, 0.94, 3, 0.07);
    for (const [x, y, z, t] of [[-0.92, -0.95, 0.3, 0.02], [0.92, -0.95, 0.3, -0.03], [0, -0.95, -0.8, 0], [-0.88, -0.2, 0.2, -0.04], [0.9, -0.2, 0.25, 0.05], [0.05, 0.55, 0.2, 0.3]]) add(one, brick(), [x, y, z], [0, t, 0]);
  },
  pottery() {
    // Black on red, as the Harappans painted.
    const paint = painted(512, (g, s) => {
      g.fillStyle = '#b8492a';
      g.fillRect(0, 0, s, s);
      g.strokeStyle = g.fillStyle = '#1c0f0a';
      for (const [y, h] of [[0.29, 0.028], [0.52, 0.028], [0.58, 0.014], [0.79, 0.03], [0.96, 0.05]]) g.fillRect(0, s * (1 - y), s, s * h);
      g.lineWidth = 7;
      for (let i = -1; i < 9; i++) for (const y of [0.33, 0.45]) {
        g.beginPath();
        g.arc((i + 0.5) * s / 8, s * (1 - y - 0.02), s / 11.3, 0, 7);
        g.stroke();
      }
    });
    add(turned([[0.45, -1.8], [0.72, -1.6], [1.28, -0.6], [1.32, 0.15], [0.86, 0.95], [0.5, 1.25], [0.55, 1.55], [0.82, 1.8]]), mat('#ffffff', null, { map: paint, roughness: 0.5 }));
  },
  copper() {
    const m = metal('#d9743c', 0.36);
    add(lump(1.3, 0.12).scale(1.1, 0.5, 1), m, [-0.25, -0.75, 0]);
    add(lump(1, 0.14).scale(1.1, 0.5, 1), m, [0.25, 0.1, -0.1], [0.1, 0.5, 0.22]);
    // Green where the air has been at it.
    const green = mat('#3f9c82', 'plaster', { roughness: 0.9 });
    add(rock(0.55), green, [1.3, -0.85, 0.9]);
    add(rock(0.42), green, [-1.2, -0.95, 1.15]);
    add(rock(0.34), green, [0.55, 0.72, 0.1]);
  },
  gold() {
    const m = metal('#ffc13d', 0.24);
    for (const [r, x, y, z] of [[0.92, -0.45, -0.45, 0], [0.74, 0.85, -0.65, 0.1], [0.62, 0.15, 0.6, -0.1], [0.42, -1.05, -1.0, 0.95], [0.46, 0.2, -1.0, 1.05], [0.3, 1.35, -1.1, 0.9]]) add(lump(r, 0.32), m, [x, y, z]);
  },
  fish() {
    const skin = painted(512, (g, s) => {
      const f = g.createLinearGradient(0, 0, 0, s);
      for (const [a, c] of [[0, '#f1ead4'], [0.3, '#d8d3bd'], [0.52, '#7e9187'], [0.75, '#3c5650'], [1, '#2a3d3a']]) f.addColorStop(1 - a, c);
      g.fillStyle = f;
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgb(20 32 32 / 0.42)';
      g.lineWidth = 3;
      for (let y = 0; y < 22; y++) for (let x = 0; x < 24; x++) {
        g.beginPath();
        g.arc((x + (y % 2) / 2) * 22, y * 24, 13, -1.4, 1.4);
        g.stroke();
      }
    });
    const g = new THREE.SphereGeometry(1, 60, 40);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const slim = x > 0 ? 1 - 0.5 * x ** 1.7 : 1;
      uv.setXY(i, x * 0.5 + 0.5, y * 0.5 + 0.5);
      p.setXYZ(i, x * 1.65 - 0.3, y * 0.88 * slim, z * 0.46 * slim);
    }
    g.computeVertexNormals();
    add(g, mat('#ffffff', null, { map: skin, roughness: 0.3 }));
    const fin = mat('#b5683c', null, { roughness: 0.5 });
    const flat = (points) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.06, bevelSize: 0.03, bevelThickness: 0.03 });
    add(flat([[1.05, 0.14], [2.05, 0.95], [1.75, 0], [2.05, -0.95], [1.05, -0.14]]), fin);
    add(flat([[-0.8, 0.78], [-0.2, 1.38], [0.55, 1.1], [0.75, 0.55]]), fin);
    add(flat([[-0.35, -0.8], [0.1, -1.25], [0.45, -0.7]]), fin);
    add(flat([[-0.65, -0.1], [0.12, -0.42], [-0.1, 0.12]]), fin, [0, 0, 0.45], [0, 0.35, 0]);
    add(new THREE.SphereGeometry(0.17, 16, 12), mat('#f3d27a'), [-1.42, 0.2, 0.28]);
    add(new THREE.SphereGeometry(0.1, 16, 12), mat('#0c0a08', null, { roughness: 0.1 }), [-1.46, 0.21, 0.4]);
    scene.rotation.z = 0.2;
  },
  meat() {
    scene.rotation.z = -0.7;
    const g = lump(1.2, 0.09, 60);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = y > 0 ? 1 - 0.42 * (y / 1.2) ** 1.4 : 1;
      p.setXYZ(i, p.getX(i) * k, y * 1.25, p.getZ(i) * k * 0.9);
    }
    g.computeVertexNormals();
    add(g, mat('#9b4526', 'rock', { roughness: 0.32 }), [0, -0.45, 0]);
    const bone = mat('#f3e6c8', null, { roughness: 0.45 });
    add(new THREE.CylinderGeometry(0.17, 0.2, 1.5, 20), bone, [0, 1.35, 0]);
    add(new THREE.SphereGeometry(0.28, 20, 16), bone, [-0.2, 2.1, 0]);
    add(new THREE.SphereGeometry(0.28, 20, 16), bone, [0.2, 2.1, 0]);
  },
  milk() {
    add(turned([[0.5, -1.3], [0.62, -1.15], [1.45, -0.3], [1.72, 0.55], [1.62, 0.62], [1.5, 0.45], [1.2, -0.2]]), mat('#c0603a', 'plaster', { roughness: 0.6 }));
    add(new THREE.CircleGeometry(1.53, 50), mat('#fffaf0', null, { roughness: 0.18 }), [0, 0.38, 0], [-Math.PI / 2, 0, 0]);
    for (const [x, z] of [[-0.5, 0.75], [0.7, 0.55]]) add(new THREE.SphereGeometry(0.13, 16, 10).scale(1, 0.4, 1), mat('#ffffff', null, { roughness: 0.1 }), [x, 0.39, z]);
    scene.rotation.x = 0.42;
  },
  dried() {
    // Three split fish hang from a pole.
    const skin = (base) => painted(256, (g, s) => {
      g.fillStyle = base;
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgb(60 30 10 / 0.5)';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(s / 2, 0);
      g.lineTo(s / 2, s);
      g.stroke();
      g.lineWidth = 3;
      for (let y = 10; y < s; y += 15) {
        g.beginPath();
        g.moveTo(s * 0.12, y + 16);
        g.lineTo(s / 2, y);
        g.lineTo(s * 0.88, y + 16);
        g.stroke();
      }
    });
    tube([[-1.75, 1.45, 0], [0, 1.52, 0], [1.75, 1.42, 0]], 0.1, mat('#7a5533', 'plaster', { roughness: 0.9 }));
    const cord = mat('#e6d3a4', null, { roughness: 1 });
    [[-1.02, '#c98f4e', 0.07], [0, '#b5733a', -0.03], [1.02, '#c98848', 0.05]].forEach(([x, color, lean], i) => {
      const flat = new THREE.SphereGeometry(1, 40, 30);
      const p = flat.attributes.position;
      const uv = flat.attributes.uv;
      for (let k = 0; k < p.count; k++) {
        const [a, b, c] = [p.getX(k), p.getY(k), p.getZ(k)];
        uv.setXY(k, a * 0.5 + 0.5, b * 0.5 + 0.5);
        const slim = b < 0 ? 1 - 0.55 * (-b) ** 1.5 : 1 - 0.25 * b ** 2;
        p.setXYZ(k, a * 0.47 * slim, b * 1.12, c * 0.13 + Math.abs(a) * 0.12);
      }
      flat.computeVertexNormals();
      const y = 0.05 - (i % 2) * 0.12;
      const m = mat('#ffffff', null, { map: skin(color), roughness: 0.75 });
      add(flat, m, [x, y, 0.08], [0, 0, lean]);
      add(new THREE.ConeGeometry(0.36, 0.55, 4).scale(1, 1, 0.22), m, [x + lean * 1.2, y - 1.3, 0.08], [0, 0, lean]);
      tube([[x, y + 1.05, 0.08], [x + 0.05, 1.3, 0.14], [x, 1.6, 0], [x - 0.05, 1.3, -0.1]], 0.035, cord);
    });
  },
  ghee() {
    add(turned([[0.45, -1.4], [0.6, -1.25], [1.4, -0.45], [1.5, 0.15], [1.15, 0.72], [0.92, 0.88], [1.12, 1.1], [1.02, 1.12], [0.84, 0.9]]), mat('#a8482c', 'plaster', { roughness: 0.55 }));
    for (const [r, y] of [[1.5, 0.02], [1.47, 0.24]]) add(new THREE.TorusGeometry(r, 0.035, 10, 60), mat('#2a1610', null, { roughness: 0.7 }), [0, y, 0], [Math.PI / 2, 0, 0]);
    add(new THREE.CircleGeometry(0.95, 50), mat('#f2bb3a', null, { roughness: 0.12, metalness: 0.1 }), [0, 0.98, 0], [-Math.PI / 2, 0, 0]);
    // One drop runs down the side.
    add(new THREE.SphereGeometry(0.16, 20, 14).scale(1, 2.3, 0.6), mat('#f6c64a', null, { roughness: 0.1 }), [0.45, 0.72, 1.02], [0.5, 0, 0]);
    add(new THREE.SphereGeometry(0.2, 20, 14).scale(1, 1.2, 0.6), mat('#f6c64a', null, { roughness: 0.1 }), [0.47, 0.42, 1.22], [0.3, 0, 0]);
    scene.rotation.x = 0.42;
  },
  cotton() {
    const m = mat('#fffdf6', null, { roughness: 1 });
    for (const [x, y, z, r] of [[-0.62, 0.35, 0.25, 0.82], [0.65, 0.4, 0.2, 0.82], [0, 1.02, -0.1, 0.8], [0.02, 0.0, 0.62, 0.8]]) add(lump(r, 0.16, 50), m, [x, y, z]);
    const husk = mat('#6b4526', null, { roughness: 0.8 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const leaf = add(new THREE.SphereGeometry(0.62, 16, 12).scale(0.55, 1.3, 0.14), husk, [Math.sin(a) * 0.95, -0.48, Math.cos(a) * 0.95]);
      leaf.lookAt(Math.sin(a) * 4, 0.9, Math.cos(a) * 4);
    }
    tube([[0, -0.6, 0], [0.05, -1.3, 0], [0.35, -1.95, 0]], 0.13, husk);
  },
  cloth() {
    const weave = (base, stripe) => painted(256, (g, s) => {
      g.fillStyle = base;
      g.fillRect(0, 0, s, s);
      g.fillStyle = stripe;
      for (const x of [0.12, 0.2, 0.8, 0.88]) g.fillRect(s * x, 0, s * 0.045, s);
      g.fillStyle = 'rgb(0 0 0 / 0.13)';
      for (let i = 0; i < s; i += 6) g.fillRect(0, i, s, 2);
    });
    for (const [y, base, stripe, w, t] of [[-1, '#8f2f1f', '#e8c37a', 3.2, 0.05], [-0.25, '#e6d3a8', '#a33c22', 3.05, -0.06], [0.5, '#1d5f73', '#eed9a4', 2.9, 0.09]]) {
      const m = mat('#ffffff', null, { map: weave(base, stripe), roughness: 0.95 });
      for (const k of [-0.18, 0.18]) add(new RoundedBoxGeometry(w, 0.35, 2.1, 5, 0.17), m, [0, y + k, 0], [0, t, 0]);
    }
  },
  beads() {
    const carnelian = mat('#c8401a', null, { roughness: 0.12 });
    const blue = mat('#1f8d8a', null, { roughness: 0.25 });
    const gold = metal('#ffc84a', 0.22);
    const n = 26;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.PI / 2;
      const at = [Math.cos(a) * 1.55, Math.sin(a) * 1.5 + 0.1, 0];
      const low = Math.max(0, -Math.sin(a));
      const [m, r] = i % 3 === 1 ? [gold, 0.16] : i % 6 === 2 ? [blue, 0.23] : [carnelian, 0.24 + low * 0.1];
      add(new THREE.SphereGeometry(r, 24, 16).scale(1, m === carnelian ? 1.15 : 0.9, 1), m, at, [0, 0, a]);
    }
    add(new THREE.SphereGeometry(0.42, 24, 18).scale(0.75, 1.35, 0.75), carnelian, [0, -1.72, 0.1]);
  },
  bangles() {
    const shell = mat('#fbeedb', 'plaster', { roughness: 0.22 });
    const ring = (r) => {
      const g = new THREE.TorusGeometry(r, 0.23, 20, 70);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getY(i), p.getX(i));
        p.setZ(i, p.getZ(i) * (1.25 + 0.16 * Math.sin(a * 22)));
      }
      g.computeVertexNormals();
      return g;
    };
    add(ring(1.25), shell, [-0.4, 0.35, -0.3], [-0.25, 0.35, 0]);
    add(ring(1.2), shell, [0.35, -0.95, 0.4], [-1.25, 0.1, 0.1]);
    add(ring(1.2), shell, [0.35, -0.45, 0.35], [-1.3, 0.05, 0]);
  },
  vessels() {
    add(turned([[0.35, -1.6], [0.9, -1.45], [1.5, -0.6], [1.42, 0.2], [0.8, 0.78], [0.62, 1.0], [0.66, 1.25], [1.08, 1.5]]), metal('#e07a3e', 0.24));
    add(new THREE.TorusGeometry(1.08, 0.07, 12, 50), metal('#f0935a', 0.2), [0, 1.5, 0], [Math.PI / 2, 0, 0]);
    add(new THREE.TorusGeometry(1.47, 0.045, 12, 60), metal('#a34a20', 0.3), [0, -0.2, 0], [Math.PI / 2, 0, 0]);
  },
  seals() {
    // The one-horned animal under four signs, cut deep.
    const cut = (bump) => painted(512, (g, s) => {
      g.fillStyle = bump ? '#fff' : '#dccdb0';
      g.fillRect(0, 0, s, s);
      g.strokeStyle = bump ? '#000' : '#6b5437';
      g.lineWidth = 19;
      g.lineCap = g.lineJoin = 'round';
      g.scale(s / 48, s / 48);
      g.lineWidth = 2.5;
      g.stroke(new Path2D('M4 4H44V44H4ZM11 25Q14 21 22 22L30 20Q32 15 28 11M30 20Q36 17 38 22L35 26Q32 26 31 29V38M16 27V38M26 28V38M11 25Q8 28 9 34M16 28H27M36 32V38M33 32H39M10 10V16M8 13H13M17 9V16M22 10L25 16'));
    });
    const face = mat('#ffffff', null, { map: cut(false), roughness: 0.6 });
    face.bumpMap = cut(true);
    face.bumpScale = 9;
    const side = mat('#cdbb98', 'plaster', { roughness: 0.65 });
    add(new RoundedBoxGeometry(3.1, 3.1, 0.75, 4, 0.14), side, [0, 0, -0.4]);
    add(new THREE.PlaneGeometry(2.95, 2.95), face, [0, 0, -0.018]);
    scene.rotation.set(-0.12, -0.38, 0.05);
  },
};

window.bake = (names) => bakeAll(GOODS, names);
window.ready = true;
