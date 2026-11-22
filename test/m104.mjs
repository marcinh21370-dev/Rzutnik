import fs from 'fs';
import { execSync } from 'child_process';
import { createRequire } from 'module';
import Module from 'manifold-3d';
const require = createRequire(import.meta.url);
const E = require('../dist/engine.js');
const wasm = await Module(); wasm.setup();
const LSP = process.env.LSP_CHECK || '/mnt/skills/plugins/autolisp-fusion-3d/scripts/lsp_check.py';
const F = JSON.parse(fs.readFileSync('test/fixtures/m104.json', 'utf8'));
for (const k of ['wrong', 'right']) {
  const n = E.normalizeModel(F[k]);
  if (n.errors.length) { console.log(k, 'ERR', n.errors); continue; }
  const m = E.canonicalize(n.model);
  const ev = E.evaluateModel(m, E.ManifoldBackend(wasm));
  console.log(k, 'V', ev.volume.toFixed(1), 'bbox', ev.bbox.map(v => +v.toFixed(2)), 'lumps', ev.lumps, 'genus', ev.genus, 'warn', ev.warnings.map(w => w.msg).join(' | ') || '—', 'err', ev.errors.map(e => e.msg).join(' | ') || '—');
  const lsp = E.genLisp(m); fs.writeFileSync(`test/m104_${k}.lsp`, lsp);
  const chk = execSync(`python3 ${LSP} test/m104_${k}.lsp || true`).toString();
  console.log('  lsp_check:', chk.split('\n').filter(l => /WYNIK|RAZEM/.test(l)).join(' | '));
  const py = E.genFusion(m, ev, {}); fs.writeFileSync(`test/m104_${k}.py`, py);
  const out = execSync(`python3 test/fusion_mock.py test/m104_${k}.py --variant A 2>&1 || true`).toString();
  console.log('  fusion:', out.split('\n').filter(l => /variant|rror/.test(l)).map(l => l.trim().slice(0, 170)).join(' || '));
}
