import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const E = require('../dist/engine.js');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
// 1) homografia: kwadrat jednostkowy → dowolny czworokąt i z powrotem
const src = [[0, 0], [400, 0], [400, 300], [0, 300]];
const dst = [[37, 21], [355, 48], [390, 280], [12, 260]];
const H = E.homography(src, dst);
src.forEach((p, i) => { const q = E.hApply(H, p[0], p[1]); ok(Math.hypot(q[0] - dst[i][0], q[1] - dst[i][1]) < 1e-6, 'H corner ' + i); });
const Hi = E.homography(dst, src);
const m = E.hApply(H, 123, 77), back = E.hApply(Hi, m[0], m[1]);
ok(Math.hypot(back[0] - 123, back[1] - 77) < 1e-6, 'H inverse');
// 2) syntetyczne zdjęcie: biała kartka (czworokąt) z czarnym prostokątem w środku, na ciemnym tle
const W = 320, Hh = 240;
const quad = [[60, 30], [270, 52], [290, 215], [40, 200]];
const Hs2q = E.homography([[0, 0], [210, 0], [210, 148], [0, 148]], quad); // kartka 210×148 → zdjęcie
const Hq2s = E.homography(quad, [[0, 0], [210, 0], [210, 148], [0, 148]]);
const img = new Uint8ClampedArray(W * Hh * 4);
const gray = new Uint8Array(W * Hh);
for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
  const [u, v] = E.hApply(Hq2s, x + 0.5, y + 0.5);
  let val = 40;
  if (u >= 0 && u <= 210 && v >= 0 && v <= 148) val = (u > 80 && u < 130 && v > 50 && v < 98) ? 10 : 235;
  const o = (y * W + x) * 4; img[o] = img[o + 1] = img[o + 2] = val; img[o + 3] = 255; gray[y * W + x] = val;
}
const det = E.detectSheet(gray, W, Hh);
ok(det, 'detect');
if (det) console.log('  narożniki wykryte:', det.map(p => p.map(v => v.toFixed(2)).join(',')).join(' | '), ' prawdziwe:', quad.map(p => p.join(',')).join(' | '));
if (det) det.forEach((p, i) => ok(Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1]) < 1.2, `detect corner ${i}: ${p.map(v => v.toFixed(1))} vs ${quad[i]}`));
// 3) prostowanie: wynik 420×296 (2 px/mm) — czarny prostokąt ma być w (160..260, 100..196)
const dw = 420, dh = 296;
const Hd2s = E.homography([[0, 0], [dw, 0], [dw, dh], [0, dh]], quad);
const out = E.warpImage(img, W, Hh, Hd2s, dw, dh);
const at = (x, y) => out[(y * dw + x) * 4];
ok(at(210, 148) < 60, 'centre dark ' + at(210, 148));
ok(at(100, 148) > 180, 'left of box light ' + at(100, 148));
ok(at(300, 148) > 180, 'right of box light ' + at(300, 148));
ok(at(210, 60) > 180, 'above box light');
ok(at(170, 110) < 60 && at(250, 186) < 60, 'box corners dark');
ok(at(150, 148) > 150 && at(270, 148) > 150, 'box edges in place');
// 4) brak arkusza → null
const flat = new Uint8Array(W * Hh).fill(120);
ok(E.detectSheet(flat, W, Hh) === null, 'flat image → null');
const px = new Uint8ClampedArray([50, 50, 50, 255, 100, 100, 100, 255, 150, 150, 150, 255]);
E.enhanceGray(px); ok(px[0] === 0 && px[8] === 255, 'contrast stretch ' + [...px]);
console.log(fail ? `${fail} FAIL` : 'RECTIFY ALL OK');
// 5) proporcje z perspektywy: prostokąt 297×210 w przestrzeni, kamera f = 1500, zdjęcie 2000×1500
{
  const f = 1500, u0 = 1000, v0 = 750;
  const proj = P => [u0 + f * P[0] / P[2], v0 + f * P[1] / P[2]];
  const rot = (ax, ay, az) => {
    const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
    return p => { let [x, y, z] = p; [y, z] = [y * cx - z * sx, y * sx + z * cx]; [x, z] = [x * cy + z * sy, -x * sy + z * cy]; [x, y] = [x * cz - y * sz, x * sz + y * cz]; return [x, y, z]; };
  };
  for (const [ax, ay, az, W, Hh] of [[0.45, -0.3, 0.08, 297, 210], [-0.6, 0.2, -0.05, 210, 297], [0.2, 0.55, 0.3, 160, 90], [0, 0, 0, 297, 210], [0.05, 0.02, 0, 400, 100]]) {
    const R = rot(ax, ay, az);
    const C = [[-W / 2, -Hh / 2, 0], [W / 2, -Hh / 2, 0], [W / 2, Hh / 2, 0], [-W / 2, Hh / 2, 0]].map(R).map(p => [p[0] + 15, p[1] - 10, p[2] + 700]);
    const q = C.map(proj);
    const r = E.quadAspect(q, 2000, 1500);
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const naive = Math.max(d(q[0], q[1]), d(q[3], q[2])) / Math.max(d(q[0], q[3]), d(q[1], q[2]));
    ok(r && Math.abs(r / (W / Hh) - 1) < 0.01, `aspect ${W}/${Hh} rot ${ax},${ay}: ${r && r.toFixed(4)} vs ${(W / Hh).toFixed(4)} (krawędzie: ${naive.toFixed(4)})`);
    console.log(`  aspekt ${W}:${Hh} obrót (${ax}, ${ay}, ${az}) → ${r.toFixed(4)} (prawdziwy ${(W / Hh).toFixed(4)}, z krawędzi ${naive.toFixed(4)})`);
  }
}
console.log(fail ? `${fail} FAIL` : 'ASPECT OK');
