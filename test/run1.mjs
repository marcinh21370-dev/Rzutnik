import fs from 'fs';
import { createRequire } from 'module';
import Module from 'manifold-3d';
const require = createRequire(import.meta.url);
const E = require('../dist/engine.js');
const wasm = await Module(); wasm.setup();

const src = fs.readFileSync(new URL('./user.lsp', import.meta.url), 'utf8');
const r = E.runLisp(src);
console.log('LISP errors:', r.errors, '\nwarnings:', r.warnings.map(w => w.line + ': ' + w.msg));
console.log('commands:', JSON.stringify(r.info.commands));
const model = E.canonicalize(r.model);
console.log('ops:', model.ops.length, model.ops.slice(0, 3));

for (const [name, B] of [['manifold', E.ManifoldBackend(wasm)], ['bsp', E.BspBackend()]]) {
  const t0 = Date.now();
  const ev = E.evaluateModel(model, B);
  const t1 = Date.now();
  console.log(`\n[${name}] ${t1 - t0} ms  complete=${ev.complete} V=${ev.volume.toFixed(1)} bbox=${JSON.stringify(ev.bbox)} lumps=${ev.lumps} genus=${ev.genus}`);
  console.log(' errors', ev.errors, ' warnings', ev.warnings.map(w => w.msg));
  const t2 = Date.now();
  let tris = 0, edges = 0;
  for (const f of ev.finals) { const rd = E.renderData(B.mesh(f.G)); tris += rd.triangles; edges += rd.edges.length / 6; }
  console.log(` render: ${Date.now() - t2} ms, tris=${tris}, edges=${edges}`);
}
const lsp = E.genLisp(model);
fs.writeFileSync(new URL('./gen.lsp', import.meta.url), lsp);
const r2 = E.runLisp(lsp);
const ev2 = E.evaluateModel(E.canonicalize(r2.model), E.ManifoldBackend(wasm));
console.log('\nregenerated LISP: errors', r2.errors.length, 'V=', ev2.volume.toFixed(1), 'identical text:', lsp.trim() === src.trim());
const ev = E.evaluateModel(model, E.ManifoldBackend(wasm));
const py = E.genFusion(model, ev, { name: 'Korpus' });
fs.writeFileSync(new URL('./gen.py', import.meta.url), py);
console.log('fusion lines', py.split('\n').length);
