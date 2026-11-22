import fs from 'fs';
import { execSync } from 'child_process';
import { createRequire } from 'module';
import Module from 'manifold-3d';
const require = createRequire(import.meta.url);
const E = require('../dist/engine.js');
const wasm = await Module(); wasm.setup();
const LSP = process.env.LSP_CHECK || '/mnt/skills/plugins/autolisp-fusion-3d/scripts/lsp_check.py';
const raw = { name: 'flansza', ops: [
  { op: 'box', id: 'p', p: [-60, -40, 0], l: 120, w: 80, h: 20 },
  { op: 'hole', id: 'p', at: [0, 0, 20], dir: '-Z', d: 30, depth: 'through', cbore: { d: 40, depth: 5 } },
  { op: 'cyl', id: 'h', p: [30, 0, -1], r: 4, h: 22 },
  { op: 'pattern', id: 'h', type: 'polar', axis: 'Z', center: [0, 0, 0], count: 6 },
  { op: 'cyl', id: 'k', p: [-50, -30, -1], r: 2.5, h: 22 },
  { op: 'pattern', id: 'k', type: 'linear', d: [0, 60, 0], count: 2 },
  { op: 'subtract', id: 'p', tools: ['h', 'k'] },
  { op: 'chamfer', id: 'p', axis: 'X', at: [0, -40, 20], toward: ['+Y', '-Z'], d: 3, from: -60, to: 60 },
  { op: 'hole', id: 'p', at: [60, 0, 10], dir: '-X', d: 6, depth: 15 },
  { op: 'hole', id: 'p', at: [-45, -40, 10], dir: '+Y', d: 4 },
  { op: 'wedge', id: 'r', p: [20, -5, 20], l: 30, w: 10, h: 25, full: ['-X', '-Z'] },
  { op: 'mirror', id: 'r', plane: 'YZ', at: 0 },
  { op: 'union', id: 'p', tools: ['r'] },
] };
const PI = Math.PI;
const exact = 192000 - PI * 225 * 20 - PI * (400 - 225) * 5 - 6 * PI * 16 * 20 - 2 * PI * 6.25 * 20 - 0.5 * 9 * 120 + 2 * 30 * 10 * 25 / 2 - PI * 9 * 15 - PI * 4 * 80;
const n = E.normalizeModel(raw);
if (n.errors.length) { console.log('ERR', n.errors); process.exit(1); }
const model = E.canonicalize(n.model);
console.log('ops', model.ops.length, 'warnings', JSON.stringify(n.warnings));
const evM = E.evaluateModel(model, E.ManifoldBackend(wasm));
const evB = E.evaluateModel(model, E.BspBackend());
console.log('manifold V', evM.volume.toFixed(2), 'bsp V', evB.volume.toFixed(2), 'reczne', exact.toFixed(2), 'roznica %', ((evM.volume - exact) / exact * 100).toFixed(3), 'genus', evM.genus, 'lumps', evM.lumps, 'warn', JSON.stringify(evM.warnings.map(w => w.msg)), 'err', JSON.stringify(evM.errors));
const lsp = E.genLisp(model);
fs.writeFileSync('test/flansza.lsp', lsp);
const r2 = E.runLisp(lsp);
const ev2 = E.evaluateModel(E.canonicalize(r2.model), E.ManifoldBackend(wasm));
console.log('LISP→JS', r2.errors.length ? r2.errors : 'OK', 'V', ev2.volume.toFixed(2));
const chk = execSync(`python3 ${LSP} test/flansza.lsp || true`).toString();
console.log('lsp_check:', chk.split('\n').filter(l => /WYNIK|RAZEM|BLAD|BLEDY/.test(l)).join(' | '));
const py = E.genFusion(model, evM, {});
fs.writeFileSync('test/flansza.py', py);
execSync('python3 -m py_compile test/flansza.py');
for (const v of ['A', 'B']) for (const f of ['', '--flipext']) {
  const out = execSync(`python3 test/fusion_mock.py test/flansza.py --variant ${v} ${f} 2>&1 || true`).toString();
  console.log(`fusion ${v}${f}:`, out.split('\n').filter(l => /variant|rror/.test(l)).map(l => l.trim().slice(0, 220)).join(' || '));
}
