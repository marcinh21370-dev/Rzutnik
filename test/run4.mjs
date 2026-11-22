// Nowe konstrukcje: cyl.axis, wedge.full, prism.plane, fillet — porównanie 4 ścieżek
import fs from 'fs';
import { execSync } from 'child_process';
import { createRequire } from 'module';
import Module from 'manifold-3d';
const require = createRequire(import.meta.url);
const E = require('../dist/engine.js');
const wasm = await Module(); wasm.setup();
const LSP = process.env.LSP_CHECK || '/mnt/skills/plugins/autolisp-fusion-3d/scripts/lsp_check.py';

const bracket = { name: 'katownik_L', ops: [
  { op: 'box', id: 'b1', p: [0, -30, 0], l: 120, w: 60, h: 12 },
  { op: 'box', id: 'b2', p: [0, -30, 12], l: 12, w: 60, h: 68 },
  { op: 'union', id: 'b1', tools: ['b2'] },
  { op: 'cyl', id: 'b3', p: [-1, 0, 50], r: 5, h: 14, axis: 'X' },
  { op: 'cyl', id: 'b4', p: [80, 0, -1], r: 6, h: 14 },
  { op: 'subtract', id: 'b1', tools: ['b3', 'b4'] },
  { op: 'fillet', id: 'b1', axis: 'Z', at: [120, 30, 0], toward: ['-X', '-Y'], r: 10, from: 0, to: 12, kind: 'convex' },
  { op: 'fillet', id: 'b1', axis: 'Z', at: [120, -30, 0], toward: ['-X', '+Y'], r: 10, from: 0, to: 12, kind: 'convex' },
  { op: 'fillet', id: 'b1', axis: 'Y', at: [12, 0, 12], toward: ['+X', '+Z'], r: 6, from: -30, to: 30, kind: 'concave' },
] };

// każda z 12 orientacji klina dołożona do kostki bazowej (union), plus profile XZ/YZ i walce Y
const fulls = [['-X', '-Z'], ['+X', '-Z'], ['-X', '+Z'], ['+X', '+Z'], ['-Y', '-Z'], ['+Y', '-Z'], ['-Y', '+Z'], ['+Y', '+Z'], ['-X', '-Y'], ['+X', '-Y'], ['-X', '+Y'], ['+X', '+Y']];
const wedgeOps = [{ op: 'box', id: 'base', p: [-10, -10, -10], l: 380, w: 20, h: 10 }];
fulls.forEach((f, k) => {
  wedgeOps.push({ op: 'wedge', id: 'w' + k, p: [k * 30, -5, -5], l: 20, w: 12, h: 16, full: f });
  wedgeOps.push({ op: 'union', id: 'base', tools: ['w' + k] });
});
wedgeOps.push(
  { op: 'prism', id: 'pz', plane: 'XZ', at: -10, pts: [[0, 0], [40, 0], [40, 10], [10, 30], [0, 30]], h: 20 },
  { op: 'prism', id: 'py', plane: 'YZ', at: 300, pts: [[-10, 0], [10, 0], [0, 25]], h: 15 },
  { op: 'union', id: 'base', tools: ['pz', 'py'] },
  { op: 'cyl', id: 'cy', p: [100, -11, -5], r: 3, h: 22, axis: 'Y' },
  { op: 'cyl', id: 'cx', p: [-11, 0, -5], r: 2, h: 400, axis: '+X' },
  { op: 'subtract', id: 'base', tools: ['cy', 'cx'] },
  { op: 'fillet', id: 'base', axis: 'X', at: [0, 10, 0], toward: ['-Y', '-Z'], r: 3, from: -10, to: 370, kind: 'convex' },
);
const wedges = { name: 'kliny', ops: wedgeOps };

// wedge expected volumes: 12 * (20*12*16/2) + base 380*20*10, coś do porównania między ścieżkami
const arcs = { name: 'luki', ops: [
  { op: 'prism', id: 'w', plane: 'XZ', at: 0, h: 38, pts: [[0,0],[13,0],[13,53],{arc:[39.48,82.07]},[104,94.93],[104,116],[0,116]] },
  { op: 'prism', id: 'q', plane: 'XY', at: -5, h: 10, pts: [[150,0],[200,0],{arc:[225,25]},[200,50],[150,50],{arc:[160,25]}] },
  { op: 'union', id: 'w', tools: ['q'] },
] };
const cases = { bracket, wedges, arcs };
let fail = 0;
for (const [name, raw] of Object.entries(cases)) {
  const n = E.normalizeModel(raw);
  if (n.errors.length) { console.log(name, 'NORMALIZE ERRORS', n.errors); fail++; continue; }
  const model = E.canonicalize(n.model);
  const evM = E.evaluateModel(model, E.ManifoldBackend(wasm));
  const evB = E.evaluateModel(model, E.BspBackend());
  console.log(`== ${name}: ops=${model.ops.length} warnings=${JSON.stringify(n.warnings.concat(evM.warnings.map(w => w.msg)))}`);
  console.log(` manifold V=${evM.volume.toFixed(2)} bbox=${JSON.stringify(evM.bbox.map(v => +v.toFixed(3)))} lumps=${evM.lumps} genus=${evM.genus} errs=${JSON.stringify(evM.errors)}`);
  console.log(` bsp      V=${evB.volume.toFixed(2)} bbox=${JSON.stringify(evB.bbox.map(v => +v.toFixed(3)))} errs=${evB.errors.length}`);
  const lsp = E.genLisp(model);
  fs.writeFileSync(`test/${name}.lsp`, lsp);
  const r2 = E.runLisp(lsp);
  const ev2 = E.evaluateModel(E.canonicalize(r2.model), E.ManifoldBackend(wasm));
  console.log(` LISP→JS roundtrip: errors=${r2.errors.length} V=${ev2.volume.toFixed(2)}`);
  const chk = execSync(`python3 ${LSP} test/${name}.lsp || true`).toString();
  const tot = chk.split('\n').filter(l => /WYNIK|RAZEM|BLEDY/.test(l));
  console.log(' lsp_check:', tot.join(' | '));
  const vL = +(chk.match(/RAZEM: V = ([\d.]+)/) || [])[1];
  const py = E.genFusion(model, evM, {});
  fs.writeFileSync(`test/${name}.py`, py);
  execSync(`python3 -m py_compile test/${name}.py`);
  const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
  if (name !== 'arcs' && !(rel(vL, evM.volume) < 0.003)) { console.log(' !!! LISP checker volume differs', vL, evM.volume); fail++; }
  if (!(rel(evB.volume, evM.volume) < 1e-6)) { console.log(' !!! BSP differs'); fail++; }
  for (const v of ['A', 'B']) for (const f of ['', '--flipext']) {
    const out = execSync(`python3 test/fusion_mock.py test/${name}.py --variant ${v} ${f} 2>&1 || true`).toString();
    const vf = +(out.match(/V=([\d.]+) mm3/) || [])[1];
    const okF = /ok=True/.test(out) && rel(vf, evM.volume) < (name === 'arcs' ? 2e-3 : 1e-4);
    if (!okF) fail++;
    console.log(`  fusion ${v}${f}: ${okF ? 'ZGODNE' : '!!! ROZNE'} ` + out.split('\n').filter(l => /variant|filletFeatures|messageBox|Error|rror/.test(l)).map(l => l.trim().slice(0, 300)).join(' || '));
  }
}
console.log(fail ? `\nFAIL ${fail}` : '\nALL OK');
