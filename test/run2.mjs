import fs from 'fs';
import { execSync } from 'child_process';
import { createRequire } from 'module';
import Module from 'manifold-3d';
const require = createRequire(import.meta.url);
const E = require('../dist/engine.js');
const wasm = await Module(); wasm.setup();

const cases = {
  mixed: { name: 'test_mix', ops: [
    { op: 'box', id: 'plate', p: [-60, -40, 0], l: 120, w: 80, h: 10 },
    { op: 'prism', id: 'L', z: 10, pts: [[-60,-40],[-20,-40],[-20,-30],[-50,-30],[-50,40],[-60,40]], h: 50 },
    { op: 'union', id: 'plate', tools: ['L'] },
    { op: 'cyl', id: 'pin', p: [0, 0, 0], r: 6, h: 140 },
    { op: 'rotate', id: 'pin', axis: 'Y', p: [0, 0, 0], angle: 90 },
    { op: 'move', id: 'pin', d: [-70, 0, 35] },
    { op: 'subtract', id: 'plate', tools: ['pin'] },
    { op: 'cyl', id: 'tilt', p: [30, 0, -20], r: 5, h: 60 },
    { op: 'rotate', id: 'tilt', axis: 'Y', p: [30, 0, 5], angle: 30 },
    { op: 'subtract', id: 'plate', tools: ['tilt'] },
    { op: 'box', id: 'far', p: [500, 500, 500], l: 5, w: 5, h: 5 },
    { op: 'subtract', id: 'plate', tools: ['far'] },
    { op: 'wedge', id: 'rib', p: [0, -5, 10], l: 40, w: 10, h: 30 },
    { op: 'rotate', id: 'rib', axis: 'Z', p: [0, 0, 10], angle: 90 },
    { op: 'union', id: 'plate', tools: ['rib'] },
    { op: 'box', id: 'cap', p: [-70, -50, 5], l: 140, w: 100, h: 100 },
    { op: 'box', id: 'cap2', p: [-65, -45, -5], l: 130, w: 90, h: 120 },
    { op: 'intersect', id: 'cap', tools: ['cap2'] },
    { op: 'intersect', id: 'plate', tools: ['cap'] },
    { op: 'rotate', id: 'plate', axis: 'Z', p: [0, 0, 0], angle: 15 },
  ] },
};

for (const [name, raw] of Object.entries(cases)) {
  const n = E.normalizeModel(raw);
  console.log(`== ${name}: normalize errors=${JSON.stringify(n.errors)} warnings=${JSON.stringify(n.warnings)}`);
  const model = E.canonicalize(n.model);
  const evM = E.evaluateModel(model, E.ManifoldBackend(wasm));
  const evB = E.evaluateModel(model, E.BspBackend());
  console.log(` manifold V=${evM.volume.toFixed(2)} bbox=${JSON.stringify(evM.bbox.map(v=>+v.toFixed(3)))} lumps=${evM.lumps} genus=${evM.genus} errs=${evM.errors.length}`);
  console.log(` bsp      V=${evB.volume.toFixed(2)} bbox=${JSON.stringify(evB.bbox.map(v=>+v.toFixed(3)))} errs=${evB.errors.length}`);
  console.log(' warnings:', evM.warnings.map(w => w.msg));
  const lsp = E.genLisp(model);
  fs.writeFileSync(`test/${name}.lsp`, lsp);
  const r2 = E.runLisp(lsp);
  const ev2 = E.evaluateModel(E.canonicalize(r2.model), E.ManifoldBackend(wasm));
  console.log(` LISP roundtrip: errors=${r2.errors.length} warnings=${r2.warnings.length} V=${ev2.volume.toFixed(2)} same=${Math.abs(ev2.volume-evM.volume)<1e-6}`);
  const py = E.genFusion(model, evM, {});
  fs.writeFileSync(`test/${name}.py`, py);
  for (const v of ['A', 'B']) for (const f of ['', '--flipext']) {
    const out = execSync(`python3 test/fusion_mock.py test/${name}.py --variant ${v} ${f}`).toString();
    console.log(' ', out.split('\n')[0]);
  }
  try { execSync(`python3 ${process.env.LSP_CHECK || "/mnt/skills/plugins/autolisp-fusion-3d/scripts/lsp_check.py"} test/${name}.lsp`, { stdio: 'pipe' }); } catch (e) { }
  const chk = execSync(`python3 ${process.env.LSP_CHECK || "/mnt/skills/plugins/autolisp-fusion-3d/scripts/lsp_check.py"} test/${name}.lsp || true`).toString();
  console.log(chk.split('\n').filter(l => /WYNIK|RAZEM|BLEDY|^\s+linia|czesci/.test(l)).join('\n'));
}
