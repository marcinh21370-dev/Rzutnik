/* ===== core.js : liczby, macierze, model CSG, normalizacja, generatory AutoLISP i Fusion ===== */

const EPS = 1e-9;

function snap(v) {
  if (typeof v !== 'number' || !isFinite(v)) return v;
  const r = Math.round(v);
  if (Math.abs(v - r) < 1e-9) return r === 0 ? 0 : r;
  const r6 = Math.round(v * 1e6) / 1e6;
  if (Math.abs(v - r6) < 1e-9) return r6;
  return v;
}

function fmt(v) {
  let x = snap(v);
  if (Math.abs(x) < 1e-12) x = 0;
  let s = x.toFixed(8);
  if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}

function fmtPt(p) { return fmt(p[0]) + ',' + fmt(p[1]) + ',' + fmt(p[2]); }
function fmtTuple(p) { return '(' + fmt(p[0]) + ', ' + fmt(p[1]) + ', ' + fmt(p[2]) + ')'; }

/* ---------- macierze 4x4 (wierszowo, wektory kolumnowe: p' = M p) ---------- */
function axisVec(a) {
  if (Array.isArray(a)) {
    const l = Math.hypot(a[0], a[1], a[2]);
    if (!(l > EPS)) throw new Error('oś obrotu ma zerową długość');
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  const v = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }[a];
  if (!v) throw new Error('nieznana oś obrotu: ' + a);
  return v;
}

function trig(deg) {
  const d = ((deg % 360) + 360) % 360;
  const near = (a, b) => Math.abs(a - b) < 1e-10;
  if (near(d, 0) || near(d, 360)) return [1, 0];
  if (near(d, 90)) return [0, 1];
  if (near(d, 180)) return [-1, 0];
  if (near(d, 270)) return [0, -1];
  const r = deg * Math.PI / 180;
  return [Math.cos(r), Math.sin(r)];
}

const Mat = {
  I() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  mul(a, b) {
    const r = new Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j];
      r[i * 4 + j] = s;
    }
    return r;
  },
  T(d) { return [1, 0, 0, d[0], 0, 1, 0, d[1], 0, 0, 1, d[2], 0, 0, 0, 1]; },
  R(axis, p, deg) {
    const [x, y, z] = axisVec(axis);
    const [c, s] = trig(deg);
    const t = 1 - c;
    const R = [
      c + x * x * t, x * y * t - z * s, x * z * t + y * s,
      y * x * t + z * s, c + y * y * t, y * z * t - x * s,
      z * x * t - y * s, z * y * t + x * s, c + z * z * t,
    ].map(v => (Math.abs(v) < 1e-15 ? 0 : v));
    const tx = p[0] - (R[0] * p[0] + R[1] * p[1] + R[2] * p[2]);
    const ty = p[1] - (R[3] * p[0] + R[4] * p[1] + R[5] * p[2]);
    const tz = p[2] - (R[6] * p[0] + R[7] * p[1] + R[8] * p[2]);
    return [R[0], R[1], R[2], tx, R[3], R[4], R[5], ty, R[6], R[7], R[8], tz, 0, 0, 0, 1];
  },
  pt(m, p) {
    return [
      m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
      m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
      m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
    ];
  },
  dir(m, d) {
    return [
      m[0] * d[0] + m[1] * d[1] + m[2] * d[2],
      m[4] * d[0] + m[5] * d[1] + m[6] * d[2],
      m[8] * d[0] + m[9] * d[1] + m[10] * d[2],
    ];
  },
  colMajor(m) {
    const c = new Array(16);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) c[k * 4 + r] = m[r * 4 + k];
    return c;
  },
};

function opMatrix(op) {
  if (op.op === 'rotate') return Mat.R(op.axis, op.p, op.angle);
  if (op.op === 'move') return Mat.T(op.d);
  return Mat.I();
}

/* ---------- geometria 2D ---------- */
function polyArea2(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function segsIntersect(a, b, c, d) {
  const o = (p, q, r) => {
    const v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return Math.abs(v) < 1e-12 ? 0 : (v > 0 ? 1 : -1);
  };
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0;
}

function polySelfIntersects(pts) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      if (segsIntersect(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

/* ---------- profile z łukami: arcs[i] = punkt pośredni łuku z pts[i] do pts[i+1] (albo null) ---------- */
function arcCircle(a, m, b) {
  const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
  if (Math.abs(d) < 1e-12) return null;
  const s = q => q[0] * q[0] + q[1] * q[1];
  const ux = (s(a) * (m[1] - b[1]) + s(m) * (b[1] - a[1]) + s(b) * (a[1] - m[1])) / d;
  const uy = (s(a) * (b[0] - m[0]) + s(m) * (a[0] - b[0]) + s(b) * (m[0] - a[0])) / d;
  const r = Math.hypot(a[0] - ux, a[1] - uy);
  const t0 = Math.atan2(a[1] - uy, a[0] - ux), tm = Math.atan2(m[1] - uy, m[0] - ux), t1 = Math.atan2(b[1] - uy, b[0] - ux);
  const TAU = Math.PI * 2, md = x => ((x % TAU) + TAU) % TAU;
  const ccw = md(tm - t0) < md(t1 - t0);
  const sweep = ccw ? md(t1 - t0) : -md(t0 - t1);
  return { c: [ux, uy], r, t0, sweep };
}
function arcPoints(a, m, b, segFull) {
  const C = arcCircle(a, m, b);
  if (!C) return [];
  const n = Math.max(2, Math.ceil(Math.abs(C.sweep) / (Math.PI * 2) * (segFull || 96)));
  const out = [];
  for (let k = 1; k < n; k++) { const t = C.t0 + C.sweep * k / n; out.push([C.c[0] + C.r * Math.cos(t), C.c[1] + C.r * Math.sin(t)]); }
  return out;
}
/* obrys profilu jako wielokąt (łuki rozbite na odcinki) */
function prismOutline(op, segFull) {
  if (!op.arcs || !op.arcs.some(Boolean)) return op.pts;
  const n = op.pts.length, out = [];
  for (let i = 0; i < n; i++) {
    out.push(op.pts[i]);
    if (op.arcs[i]) out.push(...arcPoints(op.pts[i], op.arcs[i], op.pts[(i + 1) % n], segFull));
  }
  return out;
}
/* porządkuje kontur: przeciwnie do wskazówek zegara, ostatni odcinek (zamykający) prosty */
function normLoop(pts, arcs) {
  let P = pts.map(q => q.slice()), A = arcs ? arcs.map(a => (a ? a.slice() : null)) : P.map(() => null);
  const n = P.length;
  if (polyArea2(prismOutline({ pts: P, arcs: A })) < 0) {
    const P2 = P.slice().reverse(), A2 = [];
    for (let j = 0; j < n; j++) A2.push(A[(n - 2 - j + n) % n]);
    P = P2; A = A2;
  }
  if (A[n - 1]) {
    const k = A.findIndex(a => !a);
    if (k < 0) return null;
    const s = k + 1;
    P = P.slice(s).concat(P.slice(0, s)); A = A.slice(s).concat(A.slice(0, s));
  }
  return { pts: P, arcs: A.some(Boolean) ? A : undefined };
}

/* ---------- model ---------- */
const PRIMS = new Set(['box', 'wedge', 'cyl', 'prism']);
const XFORMS = new Set(['rotate', 'move']);
const BOOLS = new Set(['union', 'subtract', 'intersect']);
const CMD_NAME = {
  box: 'BOX', wedge: 'WEDGE', cyl: 'CYLINDER', prism: 'EXTRUDE', rotate: 'ROTATE3D',
  move: 'MOVE', union: 'UNION', subtract: 'SUBTRACT', intersect: 'INTERSECT', erase: 'ERASE', fillet: 'FILLET', mcopy: 'MIRROR3D',
};
const CREATORS = new Set(['box', 'wedge', 'cyl', 'prism', 'mcopy']);
const MPLANE = { YZ: 0, ZX: 1, XY: 2 };
function mirrorMatrix(plane, at) {
  const k = MPLANE[plane];
  const M = Mat.I();
  M[k * 4 + k] = -1;
  M[k * 4 + 3] = 2 * at;
  return M;
}

const OP_ALIASES = {
  box: 'box', cube: 'box', prostopadloscian: 'box', 'prostopadłościan': 'box',
  wedge: 'wedge', klin: 'wedge',
  cyl: 'cyl', cylinder: 'cyl', walec: 'cyl',
  prism: 'prism', extrude: 'prism', pline: 'prism', profile: 'prism', polygon: 'prism',
  rotate: 'rotate', rotate3d: 'rotate', rot: 'rotate', obrot: 'rotate', 'obrót': 'rotate',
  move: 'move', translate: 'move', przesun: 'move', 'przesuń': 'move',
  union: 'union', join: 'union', suma: 'union',
  subtract: 'subtract', difference: 'subtract', cut: 'subtract', roznica: 'subtract', 'różnica': 'subtract',
  intersect: 'intersect', intersection: 'intersect', iloczyn: 'intersect',
  erase: 'erase', delete: 'erase', usun: 'erase',
  fillet: 'fillet', round: 'fillet', zaokraglenie: 'fillet', 'zaokrąglenie': 'fillet', filletedge: 'fillet',
  mcopy: 'mcopy', mirror3d: 'mcopy', mirrorcopy: 'mcopy',
  mirror: 'mirror', lustro: 'mirror', symmetry: 'mirror', symetria: 'mirror',
  hole: 'hole', otwor: 'hole', 'otwór': 'hole', drill: 'hole',
  chamfer: 'chamfer', faza: 'chamfer', chamferedge: 'chamfer',
  pattern: 'pattern', array: 'pattern', szyk: 'pattern', arraypolar: 'pattern', arrayrect: 'pattern',
};

/* ---------- kierunki osi: "-X", "+Y", "Z" ---------- */
function parseDir(s) {
  if (typeof s !== 'string') return null;
  const m = s.trim().toUpperCase().replace(/^_/, '').match(/^([+-]?)([XYZ])$/);
  return m ? { axis: 'XYZ'.indexOf(m[2]), sign: m[1] === '-' ? -1 : 1 } : null;
}
function parseDirList(v) {
  let arr = v;
  if (typeof v === 'string') arr = v.toUpperCase().match(/[+-]?[XYZ]/g) || [];
  if (!Array.isArray(arr)) return null;
  const out = arr.map(parseDir);
  return out.length && out.every(Boolean) ? out : null;
}
const dirName = d => (d.sign < 0 ? '-' : '+') + 'XYZ'[d.axis];

/* ---------- obroty o wielokrotność 90° (macierze 3×3, całkowite) ---------- */
function rot3(axis, angle) {
  const m = Mat.R(axis, [0, 0, 0], angle);
  return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]].map(v => Math.round(v));
}
function mul3(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
const app3 = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const axisOfVec = v => [0, 1, 2].find(i => Math.abs(v[i]) > 0.5);
const ELEM_ROTS = [];
['X', 'Y', 'Z'].forEach(axis => [180, 90, -90].forEach(angle => ELEM_ROTS.push({ axis, angle })));

/*
 * Klin o dowolnej orientacji: "full" = dwie pełne (prostokątne) ściany klina, np. ["-X","-Z"]
 * (to jest WEDGE AutoCAD: wysoka ściana przy min X, podstawa na min Z). Zwraca najkrótszy ciąg
 * obrotów ROTATE3D (najchętniej o 180°, bo nie zależą od kierunku), który daje taką orientację.
 */
function wedgeRotation(full) {
  const want = full.map(d => d.axis * 2 + (d.sign > 0 ? 1 : 0)).sort((a, b) => a - b).join(',');
  const key = v => { const k = axisOfVec(v); return k * 2 + (v[k] > 0 ? 1 : 0); };
  const cands = [[]];
  ELEM_ROTS.forEach(r => cands.push([r]));
  ELEM_ROTS.forEach(r1 => ELEM_ROTS.forEach(r2 => { if (r1.axis !== r2.axis) cands.push([r1, r2]); }));
  let best = null;
  for (const seq of cands) {
    let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (const r of seq) R = mul3(rot3(r.axis, r.angle), R);
    const got = [key(app3(R, [-1, 0, 0])), key(app3(R, [0, 0, -1]))].sort((a, b) => a - b).join(',');
    if (got !== want) continue;
    const cost = seq.length * 10 + seq.filter(r => Math.abs(r.angle) === 90).length;
    if (!best || cost < best.cost) best = { seq, R, cost };
  }
  return best;
}

/* Geometria narzędzia zaokrąglenia (wspólna dla AutoLISP, podglądu i zapasowej ścieżki Fusion) */
function filletGeom(op) {
  const k = 'XYZ'.indexOf(op.axis);
  const [i, j] = [0, 1, 2].filter(x => x !== k);
  const convex = op.kind !== 'concave';
  const ext = convex ? 1 : 0;
  const a0 = op.from, a1 = op.to;
  const lo = [0, 0, 0], hi = [0, 0, 0];
  const span = (e, t) => { const p1 = e - t * ext, p2 = e + t * op.r; return [Math.min(p1, p2), Math.max(p1, p2)]; };
  [lo[i], hi[i]] = span(op.e[0], op.t[0]);
  [lo[j], hi[j]] = span(op.e[1], op.t[1]);
  lo[k] = a0; hi[k] = a1;
  const c = [0, 0, 0];
  c[i] = op.e[0] + op.t[0] * op.r;
  c[j] = op.e[1] + op.t[1] * op.r;
  c[k] = a0 - 1;
  const rot = op.axis === 'X' ? { axis: 'Y', angle: 90 } : op.axis === 'Y' ? { axis: 'X', angle: -90 } : null;
  return { boxP: lo.map(snap), boxS: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].map(snap), cylP: c.map(snap), cylH: snap(a1 - a0 + 2), rot, a0, a1, i, j, k };
}

/* Przybliżone gabaryty brył przed każdą operacją (do uzupełniania brakującego zakresu zaokrąglenia) */
function trackBoxes(ops) {
  const bb = new Map();
  const before = [];
  const merge = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])];
  for (const op of ops) {
    before.push(bb.has(op.id) ? bb.get(op.id).slice() : null);
    switch (op.op) {
      case 'box': case 'wedge': bb.set(op.id, [op.p[0], op.p[1], op.p[2], op.p[0] + op.l, op.p[1] + op.w, op.p[2] + op.h]); break;
      case 'cyl': bb.set(op.id, [op.p[0] - op.r, op.p[1] - op.r, op.p[2], op.p[0] + op.r, op.p[1] + op.r, op.p[2] + op.h]); break;
      case 'prism': {
        const ol = prismOutline(op), xs = ol.map(q => q[0]), ys = ol.map(q => q[1]);
        bb.set(op.id, [Math.min(...xs), Math.min(...ys), op.z, Math.max(...xs), Math.max(...ys), op.z + op.h]);
        break;
      }
      case 'rotate': case 'move': {
        const b = bb.get(op.id);
        if (!b) break;
        const M = opMatrix(op);
        let nb = null;
        for (let c = 0; c < 8; c++) {
          const q = Mat.pt(M, [c & 1 ? b[3] : b[0], c & 2 ? b[4] : b[1], c & 4 ? b[5] : b[2]]);
          nb = nb ? merge(nb, [q[0], q[1], q[2], q[0], q[1], q[2]]) : [q[0], q[1], q[2], q[0], q[1], q[2]];
        }
        bb.set(op.id, nb);
        break;
      }
      case 'mcopy': {
        const b = bb.get(op.src);
        if (!b) break;
        const k = MPLANE[op.plane], nb = b.slice();
        nb[k] = 2 * op.at - b[k + 3]; nb[k + 3] = 2 * op.at - b[k];
        bb.set(op.id, nb);
        break;
      }
      case 'union': {
        let b = bb.get(op.id);
        for (const t of op.tools || []) if (bb.has(t)) b = b ? merge(b, bb.get(t)) : bb.get(t);
        if (b) bb.set(op.id, b);
        break;
      }
      case 'intersect': {
        let b = bb.get(op.id);
        for (const t of op.tools || []) {
          const c = bb.get(t);
          if (b && c) b = [Math.max(b[0], c[0]), Math.max(b[1], c[1]), Math.max(b[2], c[2]), Math.min(b[3], c[3]), Math.min(b[4], c[4]), Math.min(b[5], c[5])];
        }
        if (b) bb.set(op.id, b);
        break;
      }
      default: break;
    }
  }
  return before;
}

function toNum(v) {
  if (typeof v === 'string') v = parseFloat(v.replace(',', '.'));
  return typeof v === 'number' && isFinite(v) ? v : NaN;
}

function toVec3(v, dflt) {
  if (v === undefined || v === null) return dflt === undefined ? null : dflt;
  let a = null;
  if (Array.isArray(v)) a = [toNum(v[0]), toNum(v[1]), v.length > 2 ? toNum(v[2]) : 0];
  else if (typeof v === 'object') a = [toNum(v.x), toNum(v.y), v.z === undefined ? 0 : toNum(v.z)];
  else if (typeof v === 'string') {
    const parts = v.trim().split(/\s*[,;]\s*|\s+/).map(toNum);
    if (parts.length >= 2) a = [parts[0], parts[1], parts.length > 2 ? parts[2] : 0];
  }
  return a && a.every(x => isFinite(x)) ? a : null;
}

function firstDef() {
  for (let i = 0; i < arguments.length; i++) if (arguments[i] !== undefined && arguments[i] !== null) return arguments[i];
  return undefined;
}

function opLabel(op) {
  const P = p => '(' + p.map(fmt).join('; ') + ')';
  switch (op.op) {
    case 'box': return `BOX ${fmt(op.l)}×${fmt(op.w)}×${fmt(op.h)} od ${P(op.p)}`;
    case 'wedge': return `WEDGE ${fmt(op.l)}×${fmt(op.w)}×${fmt(op.h)} od ${P(op.p)}`;
    case 'cyl': return `CYLINDER R${fmt(op.r)} h${fmt(op.h)} w ${P(op.p)}`;
    case 'prism': return `EXTRUDE profilu ${op.pts.length} pkt${op.arcs ? ` (łuki: ${op.arcs.filter(Boolean).length})` : ''} h${fmt(op.h)} na Z${fmt(op.z)}`;
    case 'rotate': return `ROTATE3D ${op.id} oś ${Array.isArray(op.axis) ? P(op.axis) : op.axis} ${fmt(op.angle)}° wokół ${P(op.p)}`;
    case 'move': return `MOVE ${op.id} o ${P(op.d)}`;
    case 'union': return `UNION ${op.id} + ${op.tools.join(', ')}`;
    case 'subtract': return `SUBTRACT ${op.id} − ${op.tools.join(', ')}`;
    case 'intersect': return `INTERSECT ${op.id} ∩ ${op.tools.join(', ')}`;
    case 'erase': return `ERASE ${op.id}`;
    case 'mcopy': return `MIRROR3D ${op.src} → ${op.id} płaszczyzna ${op.plane === 'ZX' ? 'XZ' : op.plane} w ${'XYZ'[MPLANE[op.plane]]} = ${fmt(op.at)}`;
    case 'fillet': return `FILLET ${op.id} R${fmt(op.r)} krawędź ∥${op.axis} w (${op.e.map(fmt).join('; ')}) ${fmt(op.from)}…${fmt(op.to)} ${op.kind === 'concave' ? 'wewnętrzne' : 'zewnętrzne'}`;
  }
  return op.op;
}

/* Normalizacja modelu z JSON (od Claude albo wklejonego). Zwraca {model, errors, warnings}. */
function normalizeModel(input) {
  const errors = [], warnings = [];
  let src = input;
  if (typeof src === 'string') src = JSON.parse(src);
  if (Array.isArray(src)) src = { ops: src };
  if (!src || typeof src !== 'object') throw new Error('model nie jest obiektem JSON');
  const rawOps = firstDef(src.ops, src.operations, src.steps, src.model && src.model.ops);
  if (!Array.isArray(rawOps) || !rawOps.length) throw new Error('brak listy operacji "ops"');
  const ops = [];
  let macroN = 0;
  const parsePlane = v => {
    const s = String(v === undefined ? '' : v).toUpperCase().replace(/[^XYZ]/g, '');
    return { YZ: 'YZ', ZY: 'YZ', X: 'YZ', XZ: 'ZX', ZX: 'ZX', Y: 'ZX', XY: 'XY', YX: 'XY', Z: 'XY' }[s];
  };
  const handle = (raw, i) => {
    const where = `operacja ${i + 1}`;
    if (!raw || typeof raw !== 'object') { errors.push(`${where}: nie jest obiektem`); return; }
    const name = String(firstDef(raw.op, raw.type, raw.cmd, raw.command, '')).toLowerCase().replace(/^_?\.?/, '').trim();
    const kind = OP_ALIASES[name];
    if (!kind) { errors.push(`${where}: nieznana operacja "${name}"`); return; }
    const id = String(firstDef(raw.id, raw.target, raw.var, raw.name, '')).trim();
    if (!id) { errors.push(`${where} (${kind}): brak identyfikatora "id"`); return; }
    const note = typeof raw.note === 'string' ? raw.note : (typeof raw.desc === 'string' ? raw.desc : undefined);
    const o = { op: kind, id };
    if (note) o.note = note;
    const extra = [];
    /* ---- makra rozwijane do operacji podstawowych ---- */
    if (kind === 'mirror') {
      const pl = parsePlane(firstDef(raw.plane, raw.axis, raw.normal, raw.plaszczyzna));
      if (!pl) { errors.push(`${where} (${id}): lustro wymaga płaszczyzny "plane": "YZ" (x = at), "XZ" (y = at) albo "XY" (z = at)`); return; }
      const at = toNum(firstDef(raw.at, raw.c, raw.offset, raw.x, raw.y, raw.z, 0));
      if (!isFinite(at)) { errors.push(`${where} (${id}): niepoprawne położenie płaszczyzny lustra "at"`); return; }
      const cid = `${id}_m${++macroN}`;
      handle({ op: 'mcopy', id: cid, src: id, plane: pl, at, note: note || 'kopia lustrzana' }, i);
      handle({ op: 'union', id, tools: [cid], note: note ? note + ' (lustro)' : 'połączenie z lustrem' }, i);
      const u = ops[ops.length - 1];
      if (u && u.op === 'union' && u.id === id) u.quiet = true;
      return;
    }
    if (kind === 'hole') {
      const dd = parseDir(String(firstDef(raw.dir, raw.into, raw.direction, raw.axis, '-Z')));
      if (!dd) { errors.push(`${where} (${id}): kierunek otworu "dir" musi być np. "-Z" (w głąb materiału)`); return; }
      let r = toNum(firstDef(raw.r, raw.radius));
      if (!isFinite(r)) r = toNum(firstDef(raw.d, raw.diameter, raw.D)) / 2;
      if (!(r > EPS)) { errors.push(`${where} (${id}): otwór wymaga średnicy "d"`); return; }
      const atRaw = firstDef(raw.at, raw.centers, raw.center, raw.p, raw.points);
      const centers = Array.isArray(atRaw) && Array.isArray(atRaw[0]) ? atRaw.map(q => toVec3(q)) : [toVec3(atRaw)];
      if (!centers.length || centers.some(c => !c)) { errors.push(`${where} (${id}): otwór wymaga środka "at" na powierzchni wejścia`); return; }
      const depthRaw = firstDef(raw.depth, raw.h, raw.glebokosc, 'through');
      const through = typeof depthRaw === 'string' && /through|prze|all|thru|na wylot/i.test(depthRaw);
      const depth = through ? null : toNum(depthRaw);
      if (!through && !(depth > EPS)) { errors.push(`${where} (${id}): głębokość otworu musi być dodatnia albo "through"`); return; }
      const k = dd.axis, s = dd.sign;
      let bb = null;
      if (through) {
        const tb = trackBoxes(ops.concat([{ op: '_probe', id }]));
        bb = tb[tb.length - 1];
        if (!bb) { errors.push(`${where} (${id}): nieznana bryła "${id}" dla otworu przelotowego`); return; }
      }
      const cb = firstDef(raw.cbore, raw.counterbore, raw.pogl);
      let cbr = NaN, cbd = NaN;
      if (cb) {
        cbr = toNum(firstDef(cb.r, cb.radius));
        if (!isFinite(cbr)) cbr = toNum(firstDef(cb.d, cb.diameter)) / 2;
        cbd = toNum(firstDef(cb.depth, cb.h));
        if (!(cbr > r) || !(cbd > EPS)) { errors.push(`${where} (${id}): pogłębienie wymaga "d" większej od otworu i dodatniej "depth"`); return; }
      }
      const tools = [];
      const tool = (c, rr, from, to, tag) => {
        const p = c.slice();
        p[k] = Math.min(from, to);
        const tid = `${id}_o${++macroN}`;
        handle({ op: 'cyl', id: tid, p, r: rr, h: Math.abs(to - from), axis: 'XYZ'[k], note: tag }, i);
        tools.push(tid);
      };
      for (const c of centers) {
        const e = c[k];
        const far = through ? (s < 0 ? bb[k] - 1 : bb[k + 3] + 1) : e + s * depth;
        if (through && (s < 0 ? far >= e - 1 : far <= e + 1)) { errors.push(`${where} (${id}): punkt wejścia otworu leży poza bryłą — sprawdź "at" i "dir"`); return; }
        tool(c, r, e - s, far, note || `otwór Ø${fmt(2 * r)}${through ? ' przelotowy' : ' gł. ' + fmt(depth)}`);
        if (cb) tool(c, cbr, e - s, e + s * cbd, `pogłębienie Ø${fmt(2 * cbr)} gł. ${fmt(cbd)}`);
      }
      handle({ op: 'subtract', id, tools, note: note || `otwory ×${centers.length}` }, i);
      return;
    }
    if (kind === 'chamfer') {
      const ax = parseDir(String(firstDef(raw.axis, raw.os, 'Z')));
      if (!ax) { errors.push(`${where} (${id}): oś krawędzi fazy musi być X, Y lub Z`); return; }
      const k = ax.axis;
      const others = [0, 1, 2].filter(q => q !== k);
      const atRaw = firstDef(raw.at, raw.edge, raw.p, raw.point);
      let e = null;
      if (Array.isArray(atRaw) && atRaw.length === 2) e = [toNum(atRaw[0]), toNum(atRaw[1])];
      else { const v = toVec3(atRaw); if (v) e = [v[others[0]], v[others[1]]]; }
      if (!e || !e.every(v => isFinite(v))) { errors.push(`${where} (${id}): faza wymaga punktu krawędzi "at"`); return; }
      const t = [0, 0];
      const tw = parseDirList(firstDef(raw.toward, raw.faces, raw.dirs, raw.into));
      if (tw) tw.forEach(d => { const q = others.indexOf(d.axis); if (q >= 0) t[q] = d.sign; });
      if (!t[0] || !t[1]) { errors.push(`${where} (${id}): "toward" fazy musi podać dwa kierunki ścian na osiach ${others.map(q => 'XYZ'[q]).join(' i ')}`); return; }
      const d1 = toNum(firstDef(raw.d1, raw.d, raw.size, raw.c)), d2 = toNum(firstDef(raw.d2, raw.d, raw.size, raw.c));
      if (!(d1 > EPS) || !(d2 > EPS)) { errors.push(`${where} (${id}): wielkość fazy "d" (albo "d1", "d2") musi być dodatnia`); return; }
      const rng = Array.isArray(raw.range) ? raw.range : [];
      let from = toNum(firstDef(raw.from, raw.start, rng[0])), to = toNum(firstDef(raw.to, raw.end, rng[1]));
      if (!isFinite(from) || !isFinite(to)) {
        const tb = trackBoxes(ops.concat([{ op: '_probe', id }]));
        const bb = tb[tb.length - 1];
        if (!bb) { errors.push(`${where} (${id}): podaj zakres krawędzi fazy "from" i "to"`); return; }
        if (!isFinite(from)) from = bb[k];
        if (!isFinite(to)) to = bb[k + 3];
      }
      if (to < from) { const q = from; from = to; to = q; }
      if (to - from < EPS) { errors.push(`${where} (${id}): zerowa długość krawędzi fazy`); return; }
      // trójkąt fazy powiększony o 1 mm na zewnątrz (ta sama przeciwprostokątna) — bez wspólnych ścian
      const legs = [d1 + d1 / d2, d2 + d2 / d1];
      const lo = [0, 0, 0], hi = [0, 0, 0], full = [];
      others.forEach((dim, q) => {
        if (t[q] > 0) { lo[dim] = e[q] - 1; hi[dim] = e[q] + legs[q]; full.push('-' + 'XYZ'[dim]); }
        else { lo[dim] = e[q] - legs[q]; hi[dim] = e[q] + 1; full.push('+' + 'XYZ'[dim]); }
      });
      lo[k] = from; hi[k] = to;
      const tid = `${id}_f${++macroN}`;
      const tag = note || (Math.abs(d1 - d2) < 1e-9 ? `faza ${fmt(d1)}×45°` : `faza ${fmt(d1)}×${fmt(d2)}`);
      handle({ op: 'wedge', id: tid, p: lo.map(snap), l: snap(hi[0] - lo[0]), w: snap(hi[1] - lo[1]), h: snap(hi[2] - lo[2]), full, note: tag }, i);
      handle({ op: 'subtract', id, tools: [tid], note: tag }, i);
      return;
    }
    if (kind === 'pattern') {
      let j = -1;
      for (let q = ops.length - 1; q >= 0; q--) if (CREATORS.has(ops[q].op) && ops[q].id === id) { j = q; break; }
      if (j < 0 || !PRIMS.has(ops[j].op)) { errors.push(`${where} (${id}): szyk działa na prostej bryle (box, cyl, wedge, prism) utworzonej wcześniej`); return; }
      const hist = ops.slice(j + 1).filter(x => x.id === id || (x.tools || []).includes(id) || x.src === id);
      if (hist.some(x => !XFORMS.has(x.op) || x.id !== id)) { errors.push(`${where} (${id}): szyk utwórz zaraz po zbudowaniu elementu, przed operacjami logicznymi na nim`); return; }
      const ptypeRaw = firstDef(raw.kind, raw.mode, raw.pattern, raw.op !== undefined ? raw.type : undefined, (raw.center || raw.c) ? 'polar' : 'linear');
      const polar = /polar|ko[lł]|circ|obw/i.test(String(ptypeRaw));
      const n = Math.round(toNum(firstDef(raw.count, raw.n, raw.number, raw.ilosc)));
      if (!(n >= 2) || n > 360) { errors.push(`${where} (${id}): liczba elementów szyku "count" musi być od 2 do 360`); return; }
      let mk;
      if (polar) {
        const pa = parseDir(String(firstDef(raw.axis, raw.os, 'Z')));
        const c = toVec3(firstDef(raw.center, raw.c, raw.p, [0, 0, 0]));
        const total = toNum(firstDef(raw.angle, raw.total, 360));
        if (!pa || !c || !isFinite(total) || Math.abs(total) < EPS) { errors.push(`${where} (${id}): szyk kołowy wymaga "axis", "center" i "angle"`); return; }
        const step = Math.abs(Math.abs(total) - 360) < 1e-9 ? total / n : total / (n - 1);
        mk = (cid, q) => ({ op: 'rotate', id: cid, axis: 'XYZ'[pa.axis], p: c.slice(), angle: snap(q * step * pa.sign), note: `szyk kołowy ${q + 1}/${n}` });
      } else {
        const d = toVec3(firstDef(raw.d, raw.step, raw.delta, raw.offset));
        if (!d || Math.hypot(d[0], d[1], d[2]) < EPS) { errors.push(`${where} (${id}): szyk liniowy wymaga kroku "d": [dx, dy, dz]`); return; }
        mk = (cid, q) => ({ op: 'move', id: cid, d: d.map(v => snap(v * q)), note: `szyk liniowy ${q + 1}/${n}` });
      }
      const copies = [];
      for (let q = 1; q < n; q++) {
        const cid = `${id}_s${++macroN}`;
        const base = JSON.parse(JSON.stringify(ops[j]));
        base.id = cid;
        base.note = `kopia ${q + 1}/${n}` + (ops[j].note ? ' — ' + ops[j].note : '');
        ops.push(base);
        hist.forEach(x => { const c2 = JSON.parse(JSON.stringify(x)); c2.id = cid; ops.push(c2); });
        ops.push(mk(cid, q));
        copies.push(cid);
      }
      ops.push({ op: 'union', id, tools: copies, quiet: true, note: note || `szyk ×${n}` });
      return;
    }
    if (kind === 'mcopy') {
      const srcId = String(firstDef(raw.src, raw.source, raw.from, '')).trim();
      const pl = parsePlane(firstDef(raw.plane, raw.axis, raw.normal));
      const at = toNum(firstDef(raw.at, 0));
      if (!srcId || !pl || !isFinite(at)) { errors.push(`${where} (${id}): kopia lustrzana wymaga "src", "plane" (YZ/XZ/XY) i "at"`); return; }
      Object.assign(o, { src: srcId, plane: pl, at });
      ops.push(o);
      return;
    }
    if (kind === 'box' || kind === 'wedge') {
      const p = toVec3(firstDef(raw.p, raw.point, raw.corner, raw.at, raw.origin));
      let l = toNum(firstDef(raw.l, raw.length, raw.L, raw.dx));
      let w = toNum(firstDef(raw.w, raw.width, raw.W, raw.dy));
      let h = toNum(firstDef(raw.h, raw.height, raw.H, raw.dz));
      if (!p || !isFinite(l) || !isFinite(w) || !isFinite(h)) { errors.push(`${where} (${id}): brakuje p, l, w lub h`); return; }
      if (Math.abs(l) < EPS || Math.abs(w) < EPS || Math.abs(h) < EPS) { errors.push(`${where} (${id}): zerowy wymiar ${kind}`); return; }
      if (kind === 'box' && (l < 0 || w < 0 || h < 0)) {
        if (l < 0) { p[0] += l; l = -l; }
        if (w < 0) { p[1] += w; w = -w; }
        if (h < 0) { p[2] += h; h = -h; }
        warnings.push(`${where} (${id}): ujemne wymiary BOX zamieniono na dodatnie z przesuniętym narożnikiem`);
      }
      if (kind === 'wedge' && (l < 0 || w < 0 || h < 0)) {
        errors.push(`${where} (${id}): WEDGE wymaga dodatnich l, w, h (orientację podaj w "full")`); return;
      }
      Object.assign(o, { p, l, w, h });
      const fullRaw = kind === 'wedge' ? firstDef(raw.full, raw.legs, raw.right_angle, raw.rightAngle, raw.square) : undefined;
      if (fullRaw !== undefined) {
        const full = parseDirList(fullRaw);
        if (!full || full.length !== 2 || full[0].axis === full[1].axis) {
          errors.push(`${where} (${id}): "full" klina to dwie ściany na różnych osiach, np. ["-X","-Z"]`); return;
        }
        const isDefault = full.some(d => d.axis === 0 && d.sign < 0) && full.some(d => d.axis === 2 && d.sign < 0);
        if (!isDefault) {
          const best = wedgeRotation(full);
          if (!best) { errors.push(`${where} (${id}): nie umiem ustawić klina w orientacji ${full.map(dirName).join(' ')}`); return; }
          const ext = [l, w, h];
          const C = [p[0] + l / 2, p[1] + w / 2, p[2] + h / 2].map(snap);
          const L0 = ext[axisOfVec(app3(best.R, [1, 0, 0]))];
          const W0 = ext[axisOfVec(app3(best.R, [0, 1, 0]))];
          const H0 = ext[axisOfVec(app3(best.R, [0, 0, 1]))];
          Object.assign(o, { p: [C[0] - L0 / 2, C[1] - W0 / 2, C[2] - H0 / 2].map(snap), l: L0, w: W0, h: H0 });
          best.seq.forEach(r => extra.push({ op: 'rotate', id, axis: r.axis, p: C.slice(), angle: r.angle, note: `klin: pełne ściany ${full.map(dirName).join(' ')}` }));
        }
      }
    } else if (kind === 'cyl') {
      const p = toVec3(firstDef(raw.p, raw.center, raw.c, raw.at, raw.base));
      let r = toNum(firstDef(raw.r, raw.radius, raw.R));
      if (!isFinite(r)) { const d = toNum(firstDef(raw.d, raw.diameter, raw.D)); if (isFinite(d)) r = d / 2; }
      let h = toNum(firstDef(raw.h, raw.height, raw.H, raw.length));
      if (!p || !isFinite(r) || !isFinite(h)) { errors.push(`${where} (${id}): brakuje p, r lub h walca`); return; }
      if (r <= EPS) { errors.push(`${where} (${id}): promień walca musi być dodatni`); return; }
      if (Math.abs(h) < EPS) { errors.push(`${where} (${id}): zerowa wysokość walca`); return; }
      const ad = parseDir(String(firstDef(raw.axis, raw.os, 'Z')));
      if (!ad) { errors.push(`${where} (${id}): oś walca musi być X, Y lub Z`); return; }
      if (ad.sign < 0) h = -h;
      if (h < 0) { p[ad.axis] += h; h = -h; }
      Object.assign(o, { p, r, h });
      if (ad.axis === 0) extra.push({ op: 'rotate', id, axis: 'Y', p: p.slice(), angle: 90, note: 'oś walca wzdłuż X' });
      if (ad.axis === 1) extra.push({ op: 'rotate', id, axis: 'X', p: p.slice(), angle: -90, note: 'oś walca wzdłuż Y' });
    } else if (kind === 'prism') {
      const plane = String(firstDef(raw.plane, raw.plaszczyzna, 'XY')).toUpperCase().replace(/[^XYZ]/g, '');
      const pk = { XY: 'XY', YX: 'XY', XZ: 'XZ', ZX: 'XZ', YZ: 'YZ', ZY: 'YZ' }[plane];
      if (!pk) { errors.push(`${where} (${id}): płaszczyzna profilu musi być XY, XZ albo YZ`); return; }
      const startRaw = pk === 'XY' ? firstDef(raw.z, raw.z0, raw.elevation, raw.at, 0) : pk === 'XZ' ? firstDef(raw.y, raw.y0, raw.at, 0) : firstDef(raw.x, raw.x0, raw.at, 0);
      const z = toNum(startRaw);
      let h = toNum(firstDef(raw.h, raw.height, raw.H, raw.depth));
      const rp = firstDef(raw.pts, raw.points, raw.profile, raw.polygon);
      if (!Array.isArray(rp) || !isFinite(z) || !isFinite(h)) { errors.push(`${where} (${id}): prism wymaga pts, h i położenia płaszczyzny`); return; }
      // punkty [u,v]; łuk: {"arc":[mu,mv]} (punkt pośredni) między dwoma punktami
      let pts = [], arcs = [], bad = false;
      const rawArcs = Array.isArray(raw.arcs) ? raw.arcs : null;
      rp.forEach((q, qi) => {
        const mid = q && !Array.isArray(q) && typeof q === 'object' ? firstDef(q.arc, q.mid, q.through) : undefined;
        if (mid !== undefined) {
          const m = toVec3(mid);
          if (!m || !pts.length || arcs[pts.length - 1]) { bad = true; return; }
          arcs[pts.length - 1] = [m[0], m[1]];
          return;
        }
        const v = toVec3(q);
        if (!v) { bad = true; return; }
        pts.push([v[0], v[1]]);
        arcs.push(rawArcs && rawArcs[qi] ? (toVec3(rawArcs[qi]) || [NaN]).slice(0, 2) : null);
      });
      if (bad) { errors.push(`${where} (${id}): niepoprawny punkt lub łuk profilu`); return; }
      const mapP = q => (pk === 'XZ' ? [q[0], -q[1]] : pk === 'YZ' ? [-q[1], q[0]] : q);
      pts = pts.map(mapP);
      arcs = arcs.map(a => (a ? mapP(a) : null));
      if (pk === 'XZ') extra.push({ op: 'rotate', id, axis: 'X', p: [0, 0, 0], angle: -90, note: 'profil w płaszczyźnie XZ, wyciągnięty wzdłuż +Y' });
      if (pk === 'YZ') extra.push({ op: 'rotate', id, axis: 'Y', p: [0, 0, 0], angle: 90, note: 'profil w płaszczyźnie YZ, wyciągnięty wzdłuż +X' });
      const dP = [], dA = [];
      pts.forEach((q, k) => {
        const last = dP[dP.length - 1];
        if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 1e-9 && !dA[dA.length - 1]) { dA[dA.length - 1] = arcs[k]; return; }
        dP.push(q); dA.push(arcs[k]);
      });
      if (dP.length > 2 && Math.hypot(dP[0][0] - dP[dP.length - 1][0], dP[0][1] - dP[dP.length - 1][1]) < 1e-9 && !dA[dA.length - 1]) { dP.pop(); dA.pop(); }
      pts = dP; arcs = dA;
      const hasArc = arcs.some(Boolean);
      if (pts.length < (hasArc ? 2 : 3)) { errors.push(`${where} (${id}): profil potrzebuje co najmniej 3 punktów`); return; }
      for (let k = 0; k < pts.length; k++) {
        if (arcs[k] && (!arcs[k].every(v => isFinite(v)) || !arcCircle(pts[k], arcs[k], pts[(k + 1) % pts.length]))) {
          errors.push(`${where} (${id}): łuk ${k + 1} profilu ma punkt pośredni na prostej albo zły — podaj punkt leżący na łuku`); return;
        }
      }
      const nl = normLoop(pts, arcs);
      if (!nl) { errors.push(`${where} (${id}): profil złożony wyłącznie z łuków — użyj walca (cyl)`); return; }
      pts = nl.pts; arcs = nl.arcs;
      const outline = prismOutline({ pts, arcs });
      if (Math.abs(polyArea2(outline)) < 1e-9) { errors.push(`${where} (${id}): profil ma zerowe pole`); return; }
      if (polySelfIntersects(outline)) warnings.push(`${where} (${id}): profil przecina sam siebie — Fusion utworzy kilka profili`);
      if (arcs) o.arcs = arcs;
      if (Math.abs(h) < EPS) { errors.push(`${where} (${id}): zerowa wysokość wyciągnięcia`); return; }
      let zz = z;
      if (h < 0) { zz = z + h; h = -h; warnings.push(`${where} (${id}): ujemną wysokość wyciągnięcia zamieniono na dodatnią`); }
      Object.assign(o, { z: zz, pts, h });
    } else if (kind === 'rotate') {
      let axis = firstDef(raw.axis, raw.os, 'Z');
      if (typeof axis === 'string') {
        axis = axis.toUpperCase().replace(/^_/, '').replace('AXIS', '').trim();
        if (axis.startsWith('-') && 'XYZ'.includes(axis[1])) {
          axis = { X: [-1, 0, 0], Y: [0, -1, 0], Z: [0, 0, -1] }[axis[1]];
        } else if (!['X', 'Y', 'Z'].includes(axis)) { errors.push(`${where} (${id}): oś obrotu musi być X, Y lub Z`); return; }
      } else {
        axis = toVec3(axis);
        if (!axis || Math.hypot(axis[0], axis[1], axis[2]) < EPS) { errors.push(`${where} (${id}): niepoprawna oś obrotu`); return; }
        const n = Math.hypot(axis[0], axis[1], axis[2]);
        axis = axis.map(v => snap(v / n));
        const k = [0, 1, 2].find(i => Math.abs(Math.abs(axis[i]) - 1) < 1e-12);
        if (k !== undefined && axis[k] > 0) axis = 'XYZ'[k];
      }
      const p = toVec3(firstDef(raw.p, raw.point, raw.origin, raw.center, raw.at), [0, 0, 0]);
      const angle = toNum(firstDef(raw.angle, raw.deg, raw.a, raw.kat));
      if (!p || !isFinite(angle)) { errors.push(`${where} (${id}): rotate wymaga p i angle`); return; }
      Object.assign(o, { axis, p, angle });
    } else if (kind === 'move') {
      let d = toVec3(firstDef(raw.d, raw.delta, raw.vector, raw.v, raw.by));
      if (!d && (raw.dx !== undefined || raw.dy !== undefined || raw.dz !== undefined)) d = [toNum(raw.dx || 0), toNum(raw.dy || 0), toNum(raw.dz || 0)];
      if (!d && raw.from && raw.to) {
        const a = toVec3(raw.from), b = toVec3(raw.to);
        if (a && b) d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      }
      if (!d || !d.every(v => isFinite(v))) { errors.push(`${where} (${id}): move wymaga wektora d`); return; }
      Object.assign(o, { d });
    } else if (BOOLS.has(kind)) {
      let tools = firstDef(raw.tools, raw.with, raw.others, raw.b, raw.bodies);
      if (typeof tools === 'string') tools = [tools];
      if (!Array.isArray(tools) || !tools.length) { errors.push(`${where} (${id}): ${kind} wymaga listy "tools"`); return; }
      tools = tools.map(t => String(t).trim()).filter(t => t && t !== id);
      tools = tools.filter((t, k) => tools.indexOf(t) === k);
      if (!tools.length) { errors.push(`${where} (${id}): pusta lista narzędzi`); return; }
      o.tools = tools;
      if (kind === 'union' && raw.quiet === true) o.quiet = true;
    } else if (kind === 'fillet') {
      const ax = parseDir(String(firstDef(raw.axis, raw.os, 'Z')));
      if (!ax) { errors.push(`${where} (${id}): oś krawędzi zaokrąglenia musi być X, Y lub Z`); return; }
      const others = [0, 1, 2].filter(q => q !== ax.axis);
      const atRaw = firstDef(raw.at, raw.edge, raw.p, raw.point, raw.e);
      let e = null;
      if (Array.isArray(atRaw) && atRaw.length === 2) e = [toNum(atRaw[0]), toNum(atRaw[1])];
      else { const v = toVec3(atRaw); if (v) e = [v[others[0]], v[others[1]]]; }
      if (!e || !e.every(v => isFinite(v))) { errors.push(`${where} (${id}): zaokrąglenie wymaga punktu krawędzi "at"`); return; }
      const t = [0, 0];
      if (Array.isArray(raw.t) && raw.t.length === 2 && raw.t.every(v => Math.abs(Math.abs(toNum(v)) - 1) < 1e-9)) {
        t[0] = Math.sign(toNum(raw.t[0])); t[1] = Math.sign(toNum(raw.t[1]));
      } else {
        const tw = parseDirList(firstDef(raw.toward, raw.faces, raw.dirs, raw.into, raw.quadrant));
        if (tw) tw.forEach(d => { const q = others.indexOf(d.axis); if (q >= 0) t[q] = d.sign; });
      }
      if (!t[0] || !t[1]) {
        errors.push(`${where} (${id}): "toward" musi podać dwa kierunki ścian krawędzi na osiach ${others.map(q => 'XYZ'[q]).join(' i ')}, np. ["-${'XYZ'[others[0]]}","-${'XYZ'[others[1]]}"]`); return;
      }
      let r = toNum(firstDef(raw.r, raw.radius, raw.R));
      if (!isFinite(r)) { const d = toNum(firstDef(raw.d, raw.diameter)); if (isFinite(d)) r = d / 2; }
      if (!(r > EPS)) { errors.push(`${where} (${id}): promień zaokrąglenia musi być dodatni`); return; }
      const kindTxt = String(firstDef(raw.kind, raw.type2, raw.rodzaj, 'convex'));
      const fk = /concave|inner|inside|wewn|wklęs|wkles/i.test(kindTxt) ? 'concave' : 'convex';
      const rng = Array.isArray(raw.range) ? raw.range : [];
      let from = toNum(firstDef(raw.from, raw.start, rng[0]));
      let to = toNum(firstDef(raw.to, raw.end, rng[1]));
      if (isFinite(from) && isFinite(to) && to < from) { const q = from; from = to; to = q; }
      if (isFinite(from) && isFinite(to) && to - from < EPS) { errors.push(`${where} (${id}): zerowa długość krawędzi zaokrąglenia`); return; }
      Object.assign(o, { axis: 'XYZ'[ax.axis], e, t, r, kind: fk, from, to });
    }
    ops.push(o);
    extra.forEach(x => ops.push(x));
  };
  rawOps.forEach((raw, i) => handle(raw, i));
  /* uzupełnienie brakującego zakresu zaokrągleń z gabarytu bryły */
  const boxes = trackBoxes(ops);
  ops.forEach((o, i) => {
    if (o.op !== 'fillet' || (isFinite(o.from) && isFinite(o.to))) return;
    const b = boxes[i];
    const k = 'XYZ'.indexOf(o.axis);
    if (o.kind === 'concave' || !b) { errors.push(`krok ${i + 1} (FILLET ${o.id}): podaj zakres krawędzi "from" i "to" wzdłuż osi ${o.axis}`); return; }
    if (!isFinite(o.from)) o.from = snap(b[k]);
    if (!isFinite(o.to)) o.to = snap(b[k + 3]);
    warnings.push(`krok ${i + 1} (FILLET ${o.id}): zakres krawędzi przyjęto z gabarytu bryły: ${fmt(o.from)}…${fmt(o.to)}`);
  });
  const meta = {
    name: sanitizeName(firstDef(src.name, src.file, src.title, 'model')),
    title: typeof src.title === 'string' ? src.title : undefined,
    summary: typeof src.summary === 'string' ? src.summary : (typeof src.description === 'string' ? src.description : undefined),
    assumptions: Array.isArray(src.assumptions) ? src.assumptions.map(String) : [],
    features: Array.isArray(src.features) ? src.features : [],
    dims: Array.isArray(src.dims) ? src.dims.filter(d => d && typeof d === 'object').map(d => ({
      value: String(firstDef(d.value, d.v, d.label, '')),
      meaning: String(firstDef(d.meaning, d.what, d.desc, '')),
      axis: String(firstDef(d.axis, d.os, '')).toUpperCase().replace(/[^XYZ]/g, '').slice(0, 1),
      used: String(firstDef(d.used, d.where, d.ops, '')),
      sure: !/nisk|low|niepew|mało|malo/i.test(String(firstDef(d.confidence, d.sure, 'wysoka'))),
    })) : [],
    confidence: typeof src.confidence === 'string' ? src.confidence : undefined,
    expected: normExpected(src.expected),
  };
  const model = { ops, meta };
  const struct = checkStructure(model);
  return { model, errors: errors.concat(struct.errors), warnings: warnings.concat(struct.warnings) };
}

function normExpected(e) {
  if (!e || typeof e !== 'object') return null;
  const out = {};
  const v = toNum(firstDef(e.volume, e.vol, e.V));
  if (isFinite(v) && v > 0) out.volume = v;
  let bb = firstDef(e.bbox, e.gabaryt, e.box);
  if (bb && !Array.isArray(bb) && bb.min && bb.max) bb = bb.min.concat(bb.max);
  if (Array.isArray(bb) && bb.length === 6 && bb.every(x => isFinite(toNum(x)))) out.bbox = bb.map(toNum);
  return Object.keys(out).length ? out : null;
}

function sanitizeName(s) {
  let n = String(s || 'model').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L');
  n = n.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  if (!n) n = 'model';
  if (/^[0-9]/.test(n)) n = 'm_' + n;
  return n;
}

/* Sprawdzenie struktury: istnienie i "życie" identyfikatorów */
function checkStructure(model) {
  const errors = [], warnings = [];
  const alive = new Map();
  model.ops.forEach((op, i) => {
    const where = `krok ${i + 1} (${CMD_NAME[op.op]})`;
    const need = id => {
      if (!alive.has(id)) errors.push(`${where}: nieznana bryła "${id}"`);
      else if (!alive.get(id)) errors.push(`${where}: bryła "${id}" została już zużyta wcześniej (po UNION/SUBTRACT przetrwuje tylko pierwsza)`);
    };
    if (CREATORS.has(op.op)) {
      if (op.op === 'mcopy') need(op.src);
      if (alive.get(op.id)) errors.push(`${where}: identyfikator "${op.id}" wskazuje już istniejącą bryłę — użyj nowej nazwy`);
      alive.set(op.id, true);
      return;
    }
    need(op.id);
    if (op.tools) {
      op.tools.forEach(need);
      op.tools.forEach(t => alive.set(t, false));
    }
    if (op.op === 'erase') alive.set(op.id, false);
  });
  const left = [...alive.entries()].filter(([, a]) => a).map(([k]) => k);
  if (left.length > 1) warnings.push(`na końcu istnieje ${left.length} osobnych brył (${left.join(', ')}) — zwykle model kończy się jednym UNION`);
  return { errors, warnings };
}

/* Zmiana nazw na b1..bN w kolejności tworzenia (z zachowaniem oryginalnych nazw) */
function canonicalize(model) {
  const map = new Map();
  let n = 0;
  const ops = model.ops.map(op => {
    const o = JSON.parse(JSON.stringify(op));
    if (op.op === 'mcopy') o.src = map.get(op.src) || op.src;
    if (CREATORS.has(op.op)) {
      n += 1;
      const nid = 'b' + n;
      if (op.id !== nid) o.orig = op.orig || op.id;
      map.set(op.id, nid);
      o.id = nid;
    } else {
      o.id = map.get(op.id) || op.id;
      if (o.tools) o.tools = op.tools.map(t => map.get(t) || t);
      if (op.op === 'fillet') { n += 2; o.tmp = ['b' + (n - 1), 'b' + n]; }
    }
    return o;
  });
  return { ops, meta: Object.assign({}, model.meta) };
}

/* ======================= ZIP (bez kompresji) ======================= */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function makeZip(files, date) {
  const enc = new TextEncoder();
  const d = date || new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const day = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true); lh.setUint16(12, day, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, day, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
    ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = parts.concat(central, [new Uint8Array(end.buffer)]);
  const total = all.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}

function fusionManifest(name, desc) {
  return JSON.stringify({
    autodeskProduct: 'Fusion', type: 'script', author: '',
    description: { '': desc || ('Model ' + name + ' (Rzutnik)') },
    supportedOS: 'windows|mac', editEnabled: true, iconFilename: '',
  }, null, '\t') + '\n';
}

/* ======================= generator AutoLISP ======================= */
function genLisp(model, opts) {
  opts = opts || {};
  const showhist = opts.showhist === 2 ? 2 : 1;
  const L = [
    '(setvar "CMDECHO" 0)',
    '(setvar "OSMODE" 0)',
    '(setvar "DYNMODE" 0)',
    '(setvar "SOLIDHIST" 1)',
    `(setvar "SHOWHIST" ${showhist})`,
    '(command "_.UCS" "_W")',
  ];
  let pc = 0;
  for (const op of model.ops) {
    switch (op.op) {
      case 'box':
        L.push(`(command "_.BOX" "${fmtPt(op.p)}" "_L" ${fmt(op.l)} ${fmt(op.w)} ${fmt(op.h)})`);
        L.push(`(setq ${op.id} (entlast))`);
        break;
      case 'wedge':
        L.push(`(command "_.WEDGE" "${fmtPt(op.p)}" "_L" ${fmt(op.l)} ${fmt(op.w)} ${fmt(op.h)})`);
        L.push(`(setq ${op.id} (entlast))`);
        break;
      case 'cyl':
        L.push(`(command "_.CYLINDER" "${fmtPt(op.p)}" ${fmt(op.r)} ${fmt(op.h)})`);
        L.push(`(setq ${op.id} (entlast))`);
        break;
      case 'prism': {
        pc += 1;
        const pv = 'p' + pc;
        const seq = [`"${fmt(op.pts[0][0])},${fmt(op.pts[0][1])},0"`];
        let arcMode = false;
        const n = op.pts.length;
        for (let k = 0; k < n - 1; k++) {
          const q = op.pts[k + 1], a = op.arcs && op.arcs[k];
          if (a && !arcMode) { seq.push('"_A"'); arcMode = true; }
          if (!a && arcMode) { seq.push('"_L"'); arcMode = false; }
          if (a) seq.push('"_S"', `"${fmt(a[0])},${fmt(a[1])}"`);
          seq.push(`"${fmt(q[0])},${fmt(q[1])}"`);
        }
        if (arcMode) seq.push('"_L"');
        L.push(`(command "_.PLINE" ${seq.join(' ')} "_C")`);
        L.push(`(setq ${pv} (entlast))`);
        L.push(`(command "_.EXTRUDE" ${pv} "" ${fmt(op.h)})`);
        L.push(`(setq ${op.id} (entlast))`);
        if (Math.abs(op.z) > EPS) L.push(`(command "_.MOVE" ${op.id} "" "0,0,0" "0,0,${fmt(op.z)}")`);
        break;
      }
      case 'rotate':
        if (typeof op.axis === 'string') {
          L.push(`(command "_.ROTATE3D" ${op.id} "" "_${op.axis}" "${fmtPt(op.p)}" ${fmt(op.angle)})`);
        } else {
          const p2 = [op.p[0] + op.axis[0], op.p[1] + op.axis[1], op.p[2] + op.axis[2]];
          L.push(`(command "_.ROTATE3D" ${op.id} "" "${fmtPt(op.p)}" "${fmtPt(p2)}" ${fmt(op.angle)})`);
        }
        break;
      case 'move':
        L.push(`(command "_.MOVE" ${op.id} "" "0,0,0" "${fmtPt(op.d)}")`);
        break;
      case 'union':
        L.push(`(command "_.UNION" ${op.id} ${op.tools.join(' ')} "")`);
        break;
      case 'subtract':
        L.push(`(command "_.SUBTRACT" ${op.id} "" ${op.tools.join(' ')} "")`);
        break;
      case 'intersect':
        L.push(`(command "_.INTERSECT" ${op.id} ${op.tools.join(' ')} "")`);
        break;
      case 'erase':
        L.push(`(command "_.ERASE" ${op.id} "")`);
        break;
      case 'mcopy': {
        const pp = [0, 0, 0];
        pp[MPLANE[op.plane]] = op.at;
        L.push(`(command "_.MIRROR3D" ${op.src} "" "_${op.plane}" "${fmtPt(pp)}" "_N")`);
        L.push(`(setq ${op.id} (entlast))`);
        break;
      }
      case 'fillet': {
        const g = filletGeom(op);
        const [bA, bB] = op.tmp || [op.id + 'r1', op.id + 'r2'];
        L.push(`(command "_.BOX" "${fmtPt(g.boxP)}" "_L" ${fmt(g.boxS[0])} ${fmt(g.boxS[1])} ${fmt(g.boxS[2])})`);
        L.push(`(setq ${bA} (entlast))`);
        L.push(`(command "_.CYLINDER" "${fmtPt(g.cylP)}" ${fmt(op.r)} ${fmt(g.cylH)})`);
        L.push(`(setq ${bB} (entlast))`);
        if (g.rot) L.push(`(command "_.ROTATE3D" ${bB} "" "_${g.rot.axis}" "${fmtPt(g.cylP)}" ${fmt(g.rot.angle)})`);
        L.push(`(command "_.SUBTRACT" ${bA} "" ${bB} "")`);
        if (op.kind === 'concave') L.push(`(command "_.UNION" ${op.id} ${bA} "")`);
        else L.push(`(command "_.SUBTRACT" ${op.id} "" ${bA} "")`);
        break;
      }
    }
  }
  L.push('(command "_.-VPOINT" "-1,-1,1")', '(command "_.VSCURRENT" "_C")', '(setvar "VSEDGES" 0)', '(command "_.ZOOM" "_E")', '(setvar "CMDECHO" 1)', '(princ)');
  return L.join('\n') + '\n';
}

/* ======================= generator Fusion (Python) ======================= */
function primFrames(op) {
  if (op.op === 'box') {
    const [x0, y0, z0] = op.p, x1 = x0 + op.l, y1 = y0 + op.w, z1 = z0 + op.h;
    return [
      { kind: 'poly', pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], dir: [0, 0, 1], len: op.h },
      { kind: 'poly', pts: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], dir: [0, 1, 0], len: op.w },
      { kind: 'poly', pts: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], dir: [1, 0, 0], len: op.l },
    ];
  }
  if (op.op === 'wedge') {
    const [x0, y0, z0] = op.p;
    return [{ kind: 'poly', pts: [[x0, y0, z0], [x0 + op.l, y0, z0], [x0, y0, z0 + op.h]], dir: [0, 1, 0], len: op.w }];
  }
  if (op.op === 'cyl') return [{ kind: 'circle', c: op.p.slice(), r: op.r, dir: [0, 0, 1], len: op.h }];
  if (op.op === 'prism') return [{ kind: 'poly', pts: op.pts.map(q => [q[0], q[1], op.z]), mids: op.arcs ? op.arcs.map(a => (a ? [a[0], a[1], op.z] : null)) : null, dir: [0, 0, 1], len: op.h }];
  return [];
}

function bakeFrame(op, M) {
  for (const f of primFrames(op)) {
    const d = Mat.dir(M, f.dir);
    const k = [0, 1, 2].find(i => Math.abs(Math.abs(d[i]) - 1) < 1e-9);
    if (k === undefined) continue;
    const pts = f.kind === 'poly' ? f.pts.map(p => Mat.pt(M, p).map(snap)) : null;
    const mids = f.mids ? f.mids.map(p => (p ? Mat.pt(M, p).map(snap) : null)) : null;
    const c = f.kind === 'circle' ? Mat.pt(M, f.c).map(snap) : null;
    const coord = snap((pts ? pts[0] : c)[k]);
    return { axis: 'XYZ'[k], sign: d[k] > 0 ? 1 : -1, coord, len: f.len, kind: f.kind, pts, mids, c, r: f.r };
  }
  return null;
}

const FUSION_HEADER = `import adsk.core, adsk.fusion, traceback


def run(context):
    ui = None
    try:
        app = adsk.core.Application.get()
        ui = app.userInterface
        app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
        design = adsk.fusion.Design.cast(app.activeProduct)
        design.designType = adsk.fusion.DesignTypes.ParametricDesignType
        root = design.rootComponent
        sketches = root.sketches
        planes = root.constructionPlanes
        extrudes = root.features.extrudeFeatures
        combines = root.features.combineFeatures
        moves = root.features.moveFeatures
        removes = root.features.removeFeatures
        fillets = root.features.filletFeatures
        mirrors = root.features.mirrorFeatures
        NEW = adsk.fusion.FeatureOperations.NewBodyFeatureOperation
        CUT = adsk.fusion.FeatureOperations.CutFeatureOperation
        JOIN = adsk.fusion.FeatureOperations.JoinFeatureOperation
        INTERSECT = adsk.fusion.FeatureOperations.IntersectFeatureOperation
        MM = 0.1
        AX = {'X': 0, 'Y': 1, 'Z': 2}
        OTHER = {'X': (1, 2), 'Y': (0, 2), 'Z': (0, 1)}
        BASE ={'X': root.yZConstructionPlane, 'Y': root.xZConstructionPlane, 'Z': root.xYConstructionPlane}
        plane_cache = {}
        state = {'flip': False}

        def pt(x, y, z):
            return adsk.core.Point3D.create(x * MM, y * MM, z * MM)

        def comp(v, axis):
            return (v.x, v.y, v.z)[AX[axis]]

        def plane(axis, c):
            # plaszczyzna konstrukcyjna prostopadla do osi, na wspolrzednej c [mm]
            key = '{}{:.6f}'.format(axis, c)
            if key not in plane_cache:
                if abs(c) < 1e-9:
                    plane_cache[key] = BASE[axis]
                else:
                    s = 1.0 if comp(BASE[axis].geometry.normal, axis) > 0 else -1.0
                    pin = planes.createInput()
                    pin.setByOffset(BASE[axis], adsk.core.ValueInput.createByReal(c * MM * s))
                    cp = planes.add(pin)
                    cp.name = '{} = {:g} mm'.format(axis, c)
                    cp.isLightBulbOn = False
                    plane_cache[key] = cp
            return plane_cache[key]

        def sketch(name, axis, c):
            sk = sketches.add(plane(axis, c))
            sk.name = name
            return sk

        def to_sketch(sk, p):
            q = sk.modelToSketchSpace(pt(p[0], p[1], p[2]))
            return adsk.core.Point3D.create(q.x, q.y, 0)

        def poly(sk, pts, mids=None):
            # zamkniety kontur z punktow 3D (mm) rzutowanych do ukladu szkicu; mids[i] = punkt na luku pts[i] -> pts[i+1]
            lines = sk.sketchCurves.sketchLines
            arcs = sk.sketchCurves.sketchArcs
            q = [to_sketch(sk, p) for p in pts]
            m = [to_sketch(sk, p) if p else None for p in (mids or [None] * len(pts))]
            first = None
            cur = None
            for a in range(len(q)):
                b = (a + 1) % len(q)
                start = cur if cur is not None else q[a]
                end = first if (b == 0 and first is not None) else q[b]
                if m[a] is not None:
                    c = arcs.addByThreePoints(start, m[a], end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                    if s0.geometry.distanceTo(q[b]) < s1.geometry.distanceTo(q[b]):
                        s0, s1 = s1, s0
                else:
                    c = lines.addByTwoPoints(start, end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                if first is None:
                    first = s0
                cur = s1

        def circle(sk, c, r):
            sk.sketchCurves.sketchCircles.addByCenterRadius(to_sketch(sk, c), r * MM)

        def profile(sk):
            if sk.profiles.count == 1:
                return sk.profiles.item(0)
            coll = adsk.core.ObjectCollection.create()
            for i in range(sk.profiles.count):
                coll.add(sk.profiles.item(i))
            return coll

        def normal_sign(sk, axis):
            o = sk.sketchToModelSpace(adsk.core.Point3D.create(0, 0, 0))
            t = sk.sketchToModelSpace(adsk.core.Point3D.create(0, 0, 1))
            return 1.0 if comp(t, axis) - comp(o, axis) > 0 else -1.0

        def extrude(sk, axis, c, sign, length, op, target, name):
            # wyciagniecie od plaszczyzny c wzdluz osi (sign = +1/-1) o length [mm]
            positive = normal_sign(sk, axis) * sign > 0
            if state['flip']:
                positive = not positive

            def make(pos):
                ei = extrudes.createInput(profile(sk), op)
                dist = adsk.fusion.DistanceExtentDefinition.create(adsk.core.ValueInput.createByReal(length * MM))
                if pos:
                    ei.setOneSideExtent(dist, adsk.fusion.ExtentDirections.PositiveExtentDirection)
                else:
                    ei.setOneSideExtent(dist, adsk.fusion.ExtentDirections.NegativeExtentDirection)
                if target is not None:
                    ei.participantBodies = [target]
                f = extrudes.add(ei)
                f.name = name
                return f

            f = make(positive)
            sk.isVisible = False
            if op != NEW:
                return f
            body = f.bodies.item(0)
            lo = comp(body.boundingBox.minPoint, axis) / MM
            want = c if sign > 0 else c - length
            wrong = c - length if sign > 0 else c
            if abs(lo - want) > abs(lo - wrong):
                # kontrola kierunku: bryla poszla w przeciwna strone - popraw i zapamietaj
                f.deleteMe()
                state['flip'] = not state['flip']
                f = make(not positive)
                body = f.bodies.item(0)
            body.name = name.split(' ')[0]
            return body

        def combine(target, tools, op, name):
            coll = adsk.core.ObjectCollection.create()
            for t in tools:
                coll.add(t)
            ci = combines.createInput(target, coll)
            ci.operation = op
            ci.isKeepToolBodies = False
            ci.isNewComponent = False
            f = combines.add(ci)
            f.name = name
            return f

        def move_body(body, m, name):
            coll = adsk.core.ObjectCollection.create()
            coll.add(body)
            if hasattr(moves, 'createInput2'):
                mi = moves.createInput2(coll)
                mi.defineAsFreeMove(m)
            else:
                mi = moves.createInput(coll, m)
            f = moves.add(mi)
            f.name = name
            return f

        def rotate(body, axis, p, deg, name):
            # obrot jak ROTATE3D: os przez punkt p [mm], kat w stopniach (regula prawej dloni)
            m = adsk.core.Matrix3D.create()
            v = adsk.core.Vector3D.create(axis[0], axis[1], axis[2])
            m.setToRotation(deg * 3.141592653589793 / 180.0, v, pt(p[0], p[1], p[2]))
            return move_body(body, m, name)

        def translate(body, d, name):
            m = adsk.core.Matrix3D.create()
            m.translation = adsk.core.Vector3D.create(d[0] * MM, d[1] * MM, d[2] * MM)
            return move_body(body, m, name)

        def mirror_copy(body, axis, c, name):
            # kopia lustrzana bryly wzgledem plaszczyzny prostopadlej do osi axis w punkcie c [mm]
            coll = adsk.core.ObjectCollection.create()
            coll.add(body)
            mi = mirrors.createInput(coll, plane(axis, c))
            mi.isCombine = False
            f = mirrors.add(mi)
            f.name = name
            if f.bodies.count < 1:
                raise Exception('MIRROR3D: brak nowej bryly (' + name + ')')
            b = f.bodies.item(0)
            b.name = name
            return b

        def arc_poly(sk, pts, arc_at, mid):
            # zamkniety kontur z punktow 3D [mm]; odcinek pts[arc_at] -> pts[arc_at + 1] jest lukiem przez mid
            lines = sk.sketchCurves.sketchLines
            arcs = sk.sketchCurves.sketchArcs
            q = [to_sketch(sk, p) for p in pts]
            m = to_sketch(sk, mid)
            first = None
            cur = None
            for a in range(len(q)):
                b = (a + 1) % len(q)
                start = cur if cur is not None else q[a]
                end = first if (b == 0 and first is not None) else q[b]
                if a == arc_at:
                    c = arcs.addByThreePoints(start, m, end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                    if s0.geometry.distanceTo(q[b]) < s1.geometry.distanceTo(q[b]):
                        s0, s1 = s1, s0
                else:
                    c = lines.addByTwoPoints(start, end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                if first is None:
                    first = s0
                cur = s1

        def corner_pt(axis, e, t, s1, s2, c):
            i, j = OTHER[axis]
            v = [0.0, 0.0, 0.0]
            v[i] = e[0] + t[0] * s1
            v[j] = e[1] + t[1] * s2
            v[AX[axis]] = c
            return v

        def plane_face(f, i, j):
            g = f.geometry
            if g.surfaceType != adsk.core.SurfaceTypes.PlaneSurfaceType:
                return False
            n = (g.normal.x, g.normal.y, g.normal.z)
            return abs(abs(n[i]) - 1.0) < 1e-6 or abs(abs(n[j]) - 1.0) < 1e-6

        def fillet(body, axis, e, t, r, a0, a1, convex, name):
            # zaokraglenie krawedzi rownoleglej do osi axis: e = polozenie krawedzi w dwoch pozostalych osiach [mm],
            # t = kierunki (+1/-1), w ktorych od krawedzi biegna jej sciany, a0..a1 = zakres krawedzi wzdluz osi [mm]
            i, j = OTHER[axis]
            k = AX[axis]
            tol = 0.002
            edges = adsk.core.ObjectCollection.create()
            total = 0.0
            for ed in body.edges:
                if ed.geometry.curveType != adsk.core.Curve3DTypes.Line3DCurveType:
                    continue
                p = ed.startVertex.geometry
                q = ed.endVertex.geometry
                p = (p.x / MM, p.y / MM, p.z / MM)
                q = (q.x / MM, q.y / MM, q.z / MM)
                if max(abs(p[i] - e[0]), abs(q[i] - e[0]), abs(p[j] - e[1]), abs(q[j] - e[1])) > tol:
                    continue
                lo, hi = min(p[k], q[k]), max(p[k], q[k])
                if hi - lo < tol or lo < a0 - tol or hi > a1 + tol:
                    continue
                if not all(plane_face(f, i, j) for f in ed.faces):
                    continue
                edges.add(ed)
                total += hi - lo
            d = min(0.05, r / 4.0)
            probe = corner_pt(axis, e, t, d, d, (a0 + a1) / 2.0)
            inside = body.pointContainment(pt(probe[0], probe[1], probe[2])) == adsk.fusion.PointContainment.PointInsidePointContainment
            if edges.count > 0 and abs(total - (a1 - a0)) < 0.01 and inside == convex:
                fi = fillets.createInput()
                rv = adsk.core.ValueInput.createByReal(r * MM)
                if hasattr(fi, 'edgeSetInputs'):
                    fi.edgeSetInputs.addConstantRadiusEdgeSet(edges, rv, False)
                else:
                    fi.addConstantRadiusEdgeSet(edges, rv, False)
                fi.isRollingBallCorner = True
                f = fillets.add(fi)
                f.name = name
                return f
            # krawedz niejednoznaczna: to samo narzedzie co w AutoLISP (kwadrat R minus luk R)
            s = r - r / 1.4142135623730951
            lo, hi = a0, a1
            if convex:
                ring, arc_at = [(-1.0, -1.0), (r, -1.0), (r, 0.0), (0.0, r), (-1.0, r)], 2
            else:
                ring, arc_at = [(0.0, 0.0), (r, 0.0), (0.0, r)], 1
            sk = sketch(name, axis, lo)
            arc_poly(sk, [corner_pt(axis, e, t, a, b, lo) for a, b in ring], arc_at, corner_pt(axis, e, t, s, s, lo))
            if convex:
                return extrude(sk, axis, lo, 1, hi - lo, CUT, body, name)
            piece = extrude(sk, axis, lo, 1, hi - lo, NEW, None, name)
            return combine(body, [piece], JOIN, name)
`;

function pyAxis(axis) {
  const v = Array.isArray(axis) ? axis : axisVec(axis);
  return fmtTuple(v);
}

/*
 * info: wynik evaluateModel (opcjonalnie) – noEffect: Map(opIndex -> Set(toolId)), bbox, volume
 */
function genFusion(model, info, opts) {
  opts = opts || {};
  const I = '        ';
  const out = [];
  const st = new Map();
  const noEffect = (info && info.noEffect) || new Map();

  const describePrim = op => {
    switch (op.op) {
      case 'box': return `BOX "${fmtPt(op.p)}" _L ${fmt(op.l)} ${fmt(op.w)} ${fmt(op.h)}`;
      case 'wedge': return `WEDGE "${fmtPt(op.p)}" _L ${fmt(op.l)} ${fmt(op.w)} ${fmt(op.h)}`;
      case 'cyl': return `CYLINDER "${fmtPt(op.p)}" R${fmt(op.r)} H${fmt(op.h)}`;
      case 'prism': return `PLINE (${op.pts.length} pkt) na Z${fmt(op.z)} + EXTRUDE ${fmt(op.h)}`;
    }
    return op.op;
  };
  const describeX = x => (x.op === 'rotate'
    ? `ROTATE3D ${Array.isArray(x.axis) ? 'os ' + fmtPt(x.axis) : '_' + x.axis} "${fmtPt(x.p)}" ${fmt(x.angle)}`
    : `MOVE o "${fmtPt(x.d)}"`);

  const emitSketch = (label, fr) => {
    out.push(`${I}sk = sketch('${label}', '${fr.axis}', ${fmt(fr.coord)})`);
    if (fr.kind === 'poly' && fr.mids && fr.mids.some(Boolean)) out.push(`${I}poly(sk, [${fr.pts.map(fmtTuple).join(', ')}], [${fr.mids.map(m => (m ? fmtTuple(m) : 'None')).join(', ')}])`);
    else if (fr.kind === 'poly') out.push(`${I}poly(sk, [${fr.pts.map(fmtTuple).join(', ')}])`);
    else out.push(`${I}circle(sk, ${fmtTuple(fr.c)}, ${fmt(fr.r)})`);
  };
  const extrudeCall = (fr, op, target, name) =>
    `extrude(sk, '${fr.axis}', ${fmt(fr.coord)}, ${fr.sign}, ${fmt(fr.len)}, ${op}, ${target || 'None'}, '${name}')`;

  const emitMove = (id, x) => {
    if (x.op === 'rotate') out.push(`${I}rotate(${id}, ${pyAxis(x.axis)}, ${fmtTuple(x.p)}, ${fmt(x.angle)}, '${id} ROTATE3D')`);
    else out.push(`${I}translate(${id}, ${fmtTuple(x.d)}, '${id} MOVE')`);
  };

  const materialize = id => {
    const s = st.get(id);
    if (!s || s.mat) return;
    const op = s.prim;
    const label = `${id} ${CMD_NAME[op.op]}`;
    out.push('');
    out.push(`${I}# ${id}: ${describePrim(op)}${s.xforms.length ? ' + ' + s.xforms.map(describeX).join(' + ') : ''}`);
    let fr = bakeFrame(op, s.M);
    if (fr) {
      emitSketch(label, fr);
      out.push(`${I}${id} = ${extrudeCall(fr, 'NEW', null, label)}`);
    } else {
      fr = bakeFrame(op, Mat.I());
      emitSketch(label, fr);
      out.push(`${I}${id} = ${extrudeCall(fr, 'NEW', null, label)}`);
      s.xforms.forEach(x => emitMove(id, x));
    }
    s.mat = true;
  };

  model.ops.forEach((op, i) => {
    if (PRIMS.has(op.op)) {
      st.set(op.id, { prim: op, M: Mat.I(), xforms: [], mat: false, alive: true });
      return;
    }
    if (op.op === 'mcopy') {
      materialize(op.src);
      const k = MPLANE[op.plane];
      out.push('');
      out.push(`${I}# ${op.id}: MIRROR3D ${op.src} wzgledem plaszczyzny ${op.plane === 'ZX' ? 'XZ' : op.plane} (${'XYZ'[k]} = ${fmt(op.at)})`);
      out.push(`${I}${op.id} = mirror_copy(${op.src}, '${'XYZ'[k]}', ${fmt(op.at)}, '${op.id} MIRROR3D')`);
      st.set(op.id, { prim: null, M: Mat.I(), xforms: [], mat: true, alive: true });
      return;
    }
    const s = st.get(op.id);
    if (!s) return;
    if (XFORMS.has(op.op)) {
      if (!s.mat) {
        s.xforms.push(op);
        s.M = Mat.mul(opMatrix(op), s.M);
      } else {
        out.push('');
        out.push(`${I}# ${describeX(op).replace('MOVE', 'MOVE ' + op.id).replace('ROTATE3D', 'ROTATE3D ' + op.id)}`);
        emitMove(op.id, op);
      }
      return;
    }
    if (op.op === 'erase') {
      if (s.mat) { out.push('', `${I}# ERASE ${op.id}`, `${I}removes.add(${op.id})`); }
      s.alive = false;
      return;
    }
    if (op.op === 'fillet') {
      materialize(op.id);
      out.push('');
      if (noEffect.has(i)) {
        out.push(`${I}# FILLET ${op.id}: pominiete - zaokraglenie nie zmienia bryly`);
        return;
      }
      out.push(`${I}# FILLET ${op.id}: R${fmt(op.r)}, krawedz rownolegla do ${op.axis} w (${op.e.map(fmt).join(', ')}), ${fmt(op.from)}..${fmt(op.to)} mm, ${op.kind === 'concave' ? 'wewnetrzne' : 'zewnetrzne'}`);
      out.push(`${I}fillet(${op.id}, '${op.axis}', (${fmt(op.e[0])}, ${fmt(op.e[1])}), (${op.t[0]}, ${op.t[1]}), ${fmt(op.r)}, ${fmt(op.from)}, ${fmt(op.to)}, ${op.kind === 'concave' ? 'False' : 'True'}, '${op.id} FILLET R${fmt(op.r)}')`);
      return;
    }
    const skip = noEffect.get(i) || new Set();
    if (op.op === 'union') {
      materialize(op.id);
      op.tools.forEach(materialize);
      out.push('');
      out.push(`${I}# UNION ${op.id} ${op.tools.join(' ')}`);
      out.push(`${I}combine(${op.id}, [${op.tools.join(', ')}], JOIN, 'UNION ${op.id} ${op.tools.join(' ')}')`);
    } else if (op.op === 'subtract') {
      materialize(op.id);
      const viaCombine = [];
      for (const t of op.tools) {
        const ts = st.get(t);
        if (skip.has(t)) {
          out.push('');
          out.push(`${I}# ${t}: pominiete - narzedzie nie przecina ${op.id} (SUBTRACT bez efektu)`);
          if (ts && ts.mat) out.push(`${I}removes.add(${t})`);
          continue;
        }
        const fr = ts && !ts.mat ? bakeFrame(ts.prim, ts.M) : null;
        if (fr) {
          const label = `${t} ${CMD_NAME[ts.prim.op]}`;
          out.push('');
          out.push(`${I}# SUBTRACT ${op.id} - ${t}: ${describePrim(ts.prim)}${ts.xforms.length ? ' + ' + ts.xforms.map(describeX).join(' + ') : ''}`);
          emitSketch(label, fr);
          out.push(`${I}${extrudeCall(fr, 'CUT', op.id, `SUBTRACT ${op.id} - ${t}`)}`);
          ts.mat = true;
        } else {
          materialize(t);
          viaCombine.push(t);
        }
      }
      if (viaCombine.length) {
        out.push('');
        out.push(`${I}# SUBTRACT ${op.id} - ${viaCombine.join(' ')}`);
        out.push(`${I}combine(${op.id}, [${viaCombine.join(', ')}], CUT, 'SUBTRACT ${op.id} - ${viaCombine.join(' ')}')`);
      }
    } else if (op.op === 'intersect') {
      materialize(op.id);
      for (const t of op.tools) {
        materialize(t);
        out.push('');
        out.push(`${I}# INTERSECT ${op.id} ${t}`);
        out.push(`${I}combine(${op.id}, [${t}], INTERSECT, 'INTERSECT ${op.id} ${t}')`);
      }
    }
    op.tools.forEach(t => { const ts = st.get(t); if (ts) ts.alive = false; });
  });

  const finals = [...st.entries()].filter(([, s]) => s.alive).map(([id]) => id);
  finals.forEach(materialize);

  const title = sanitizeName((model.meta && model.meta.name) || opts.name || 'Model');
  const lines = [FUSION_HEADER.replace(/\s+$/, '')];
  lines.push('');
  lines.push(`${I}# ================= MODEL (mm, uklad WCS, Z w gore) =================`);
  lines.push(...out);
  lines.push('');
  lines.push(`${I}# ================= wynik =================`);
  if (finals.length === 1) lines.push(`${I}${finals[0]}.name = '${title}'`);
  else finals.forEach((id, k) => lines.push(`${I}${id}.name = '${title}_${k + 1}'`));
  const bb = info && info.bbox;
  if (bb) {
    const c = [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];
    const d = Math.max(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2], 1) * 2;
    lines.push(`${I}try:`);
    lines.push(`${I}    vp = app.activeViewport`);
    lines.push(`${I}    cam = vp.camera`);
    lines.push(`${I}    cam.isSmoothTransition = False`);
    lines.push(`${I}    cam.target = pt(${fmt(c[0])}, ${fmt(c[1])}, ${fmt(c[2])})`);
    lines.push(`${I}    cam.eye = pt(${fmt(c[0] - d)}, ${fmt(c[1] - d)}, ${fmt(c[2] + d)})`);
    lines.push(`${I}    cam.upVector = adsk.core.Vector3D.create(0, 0, 1)`);
    lines.push(`${I}    vp.camera = cam`);
    lines.push(`${I}    vp.fit()`);
    lines.push(`${I}except Exception:`);
    lines.push(`${I}    pass`);
  }
  if (opts.summary !== false) {
    lines.push(`${I}vol = 0.0`);
    lines.push(`${I}for i in range(root.bRepBodies.count):`);
    lines.push(`${I}    vol += root.bRepBodies.item(i).physicalProperties.volume * 1000.0`);
    const expect = info && isFinite(info.volume) ? ` (podglad: ${fmt(Math.round(info.volume * 10) / 10)} mm3)` : '';
    lines.push(`${I}ui.messageBox('Model gotowy.\\nBryly: {}\\nObjetosc: {:.1f} mm3${expect}'.format(root.bRepBodies.count, vol))`);
  }
  lines.push('    except Exception:');
  lines.push('        if ui:');
  lines.push(`            ui.messageBox('Blad skryptu:\\n{}'.format(traceback.format_exc()))`);
  return lines.join('\n') + '\n';
}

/* ===== geometria obrazu: prostowanie zdjęć rysunków (homografia 4 punktów) ===== */
function homography(src, dst) {
  // src, dst: po 4 punkty [x, y]; zwraca H (9 liczb, H[8] = 1), dla którego dst ~ H·src
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / A[i][i]).concat([1]);
}
function hApply(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}
function quadArea(q) {
  let a = 0;
  for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; a += p[0] * r[1] - r[0] * p[1]; }
  return a / 2;
}
function quadConvex(q) {
  let sg = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9) return false;
    if (!sg) sg = Math.sign(z); else if (Math.sign(z) !== sg) return false;
  }
  return true;
}
/* Wykrycie jasnego arkusza (kartka, okno z rysunkiem) na małym obrazie w skali szarości.
   Zwraca narożniki [LG, PG, PD, LD] w pikselach tego obrazu albo null. */
function otsu(gray) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const tot = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = -1, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = tot - wB;
    if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = t; }
  }
  return thr;
}
/* Kadr do treści rysunku: ciemne linie i tekst leżące na jasnym arkuszu (bez tła wokół kartki/okna).
   Zwraca [x0, y0, x1, y1] w pikselach małego obrazu albo null, gdy kadrowanie nic nie daje. */
function contentBox(gray, w, h) {
  const tot = w * h, thr = otsu(gray);
  // największa jasna składowa = arkusz
  const lab = new Int32Array(tot).fill(-1), q = new Int32Array(tot);
  let bestN = 0, bestId = -1, id = 0;
  for (let s0 = 0; s0 < tot; s0++) {
    if (lab[s0] !== -1 || gray[s0] <= thr) continue;
    let head = 0, tail = 0, n = 0;
    q[tail++] = s0; lab[s0] = id;
    while (head < tail) {
      const p = q[head++]; n++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && lab[p - 1] === -1 && gray[p - 1] > thr) { lab[p - 1] = id; q[tail++] = p - 1; }
      if (x < w - 1 && lab[p + 1] === -1 && gray[p + 1] > thr) { lab[p + 1] = id; q[tail++] = p + 1; }
      if (y > 0 && lab[p - w] === -1 && gray[p - w] > thr) { lab[p - w] = id; q[tail++] = p - w; }
      if (y < h - 1 && lab[p + w] === -1 && gray[p + w] > thr) { lab[p + w] = id; q[tail++] = p + w; }
    }
    if (n > bestN) { bestN = n; bestId = id; }
    id++;
  }
  if (bestId < 0 || bestN < 0.08 * tot) return null;
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (let p = 0; p < tot; p++) if (lab[p] === bestId) { const x = p % w, y = (p - x) / w; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  // tusz = piksel wyraźnie ciemniejszy od lokalnej średniej (próg adaptacyjny — cienkie linie wymiarowe też)
  const W = bx1 - bx0 + 1, Hh = by1 - by0 + 1;
  const ii = new Float64Array((W + 1) * (Hh + 1));
  for (let y = 0; y < Hh; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { row += gray[(y + by0) * w + x + bx0]; ii[(y + 1) * (W + 1) + x + 1] = ii[y * (W + 1) + x + 1] + row; }
  }
  const r = Math.max(6, Math.round(Math.max(w, h) / 45));
  const ink = new Uint8Array(W * Hh);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const xa = Math.max(0, x - r), xb = Math.min(W, x + r + 1), ya = Math.max(0, y - r), yb = Math.min(Hh, y + r + 1);
    const mean = (ii[yb * (W + 1) + xb] - ii[ya * (W + 1) + xb] - ii[yb * (W + 1) + xa] + ii[ya * (W + 1) + xa]) / ((xb - xa) * (yb - ya));
    const v = gray[(y + by0) * w + x + bx0];
    if (v < mean * 0.86 && mean - v > 10) ink[y * W + x] = 1;
  }
  // składowe tuszu; odrzuć dotykające brzegu prostokąta arkusza (krawędź kartki, tło, cień) i pojedyncze piksele
  const dl = new Int32Array(W * Hh).fill(-1), q2 = new Int32Array(W * Hh);
  const xs = [], ys = [];
  let did = 0, kept = 0;
  for (let s0 = 0; s0 < W * Hh; s0++) {
    if (!ink[s0] || dl[s0] !== -1) continue;
    let head = 0, tail = 0, edge = false, mx0 = W, my0 = Hh, mx1 = -1, my1 = -1;
    q2[tail++] = s0; dl[s0] = did;
    while (head < tail) {
      const p = q2[head++];
      const x = p % W, y = (p - x) / W;
      if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
      if (x === 0 || y === 0 || x === W - 1 || y === Hh - 1) edge = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= Hh) continue;
        const n2 = ny * W + nx;
        if (ink[n2] && dl[n2] === -1) { dl[n2] = did; q2[tail++] = n2; }
      }
    }
    did++;
    // pomiń: brzeg arkusza, drobny szum, długie cienkie pasy wzdłuż całego arkusza (krawędź kartki, ramka monitora)
    if (edge || tail < 4) continue;
    if ((mx1 - mx0 > 0.97 * W) || (my1 - my0 > 0.97 * Hh)) continue;
    kept++;
    for (let k = 0; k < tail; k++) { const p = q2[k], x = p % W; xs.push(x); ys.push((p - x) / W); }
  }
  if (kept < 3) return null;
  // skupiska tuszu: odrzuć drobne ślady oddzielone dużą pustą przerwą (krawędzie stosu kartek, kurz, dopiski z boku)
  const range = (vals, n, gap) => {
    const cnt = new Uint32Array(n);
    for (const v of vals) cnt[v]++;
    const runs = [];
    let cur = null, last = -1e9;
    for (let i = 0; i < n; i++) {
      if (!cnt[i]) continue;
      if (cur && i - last <= gap) { cur.b = i; cur.m += cnt[i]; } else { cur = { a: i, b: i, m: cnt[i] }; runs.push(cur); }
      last = i;
    }
    const keep = runs.filter(r => r.m >= 0.02 * vals.length);
    return keep.length ? [Math.min(...keep.map(r => r.a)), Math.max(...keep.map(r => r.b))] : null;
  };
  const yr = range(ys, Hh, Math.round(0.08 * Hh));
  if (!yr) return null;
  const xs2 = [];
  for (let i = 0; i < xs.length; i++) if (ys[i] >= yr[0] && ys[i] <= yr[1]) xs2.push(xs[i]);
  const xr = range(xs2, W, Math.round(0.08 * W));
  if (!xr) return null;
  const m = 0.025 * Math.max(w, h);
  const x0 = Math.max(0, Math.floor(xr[0] + bx0 - m)), x1 = Math.min(w, Math.ceil(xr[1] + bx0 + 1 + m));
  const y0 = Math.max(0, Math.floor(yr[0] + by0 - m)), y1 = Math.min(h, Math.ceil(yr[1] + by0 + 1 + m));
  if (x1 - x0 < 0.15 * w || y1 - y0 < 0.15 * h) return null;
  if ((x1 - x0) * (y1 - y0) > 0.8 * tot) return null;
  return [x0, y0, x1, y1];
}
function detectSheet(gray, w, h) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const tot = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = -1, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = tot - wB;
    if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = t; }
  }
  const lab = new Int32Array(tot).fill(-1);
  let bestN = 0, bestId = -1, id = 0;
  const qx = new Int32Array(tot);
  for (let s0 = 0; s0 < tot; s0++) {
    if (lab[s0] !== -1 || gray[s0] <= thr) continue;
    let head = 0, tail = 0, n = 0;
    qx[tail++] = s0; lab[s0] = id;
    while (head < tail) {
      const p = qx[head++]; n++;
      const x = p % w, y = (p - x) / w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && lab[q] === -1 && gray[q] > thr) { lab[q] = id; qx[tail++] = q; }
    }
    if (n > bestN) { bestN = n; bestId = id; }
    id++;
  }
  if (bestId < 0 || bestN < 0.05 * tot) return null;
  const ex = [[Infinity, 0, 0], [-Infinity, 0, 0], [-Infinity, 0, 0], [Infinity, 0, 0]];
  for (let p = 0; p < tot; p++) {
    if (lab[p] !== bestId) continue;
    const x = p % w, y = (p - x) / w;
    const s = x + y, d = x - y;
    if (s < ex[0][0]) ex[0] = [s, x, y];
    if (d > ex[1][0]) ex[1] = [d, x, y];
    if (s > ex[2][0]) ex[2] = [s, x, y];
    if (d < ex[3][0]) ex[3] = [d, x, y];
  }
  const q = ex.map(e => [e[1] + 0.5, e[2] + 0.5]);
  const ar = Math.abs(quadArea(q));
  if (!quadConvex(q) || ar < 0.05 * w * h || ar > 0.985 * w * h) return null;
  return refineQuad(lab, bestId, w, h, q) || q;
}
/* Dokładne narożniki: proste dopasowane (PCA) do pikseli brzegu przy każdej krawędzi, przecięcia sąsiednich prostych */
function refineQuad(lab, id, w, h, q) {
  const diag = Math.hypot(w, h), tol = Math.max(2, diag * 0.012);
  const ed = [0, 1, 2, 3].map(i => { const a = q[i], b = q[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, dx: (b[0] - a[0]) / L, dy: (b[1] - a[1]) / L, L }; });
  const pts = [[], [], [], []];
  for (let p = 0; p < lab.length; p++) {
    if (lab[p] !== id) continue;
    const x = p % w, y = (p - x) / w;
    if (!(x === 0 || y === 0 || x === w - 1 || y === h - 1 || lab[p - 1] !== id || lab[p + 1] !== id || lab[p - w] !== id || lab[p + w] !== id)) continue;
    const cx = x + 0.5, cy = y + 0.5;
    let best = -1, bd = tol;
    for (let i = 0; i < 4; i++) {
      const e = ed[i], rx = cx - e.a[0], ry = cy - e.a[1];
      const t = rx * e.dx + ry * e.dy;
      if (t < 0.08 * e.L || t > 0.92 * e.L) continue;
      const d = Math.abs(rx * e.dy - ry * e.dx);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) pts[best].push([cx, cy]);
  }
  const gx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, gy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  const lines = pts.map(P => {
    if (P.length < 6) return null;
    let mx = 0, my = 0;
    P.forEach(p => { mx += p[0]; my += p[1]; });
    mx /= P.length; my /= P.length;
    let sxx = 0, sxy = 0, syy = 0;
    P.forEach(p => { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; });
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const dx = Math.cos(ang), dy = Math.sin(ang);
    let nx = -dy, ny = dx;
    if ((mx - gx) * nx + (my - gy) * ny < 0) { nx = -nx; ny = -ny; }
    return { mx: mx + 0.5 * nx, my: my + 0.5 * ny, dx, dy };  // brzeg piksela, nie jego środek
  });
  if (lines.some(l => !l)) return null;
  const cross = (l1, l2) => {
    const den = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((l2.mx - l1.mx) * l2.dy - (l2.my - l1.my) * l2.dx) / den;
    return [l1.mx + t * l1.dx, l1.my + t * l1.dy];
  };
  const out = [0, 1, 2, 3].map(i => cross(lines[(i + 3) % 4], lines[i]));
  if (out.some(p => !p) || out.some((p, i) => Math.hypot(p[0] - q[i][0], p[1] - q[i][1]) > diag * 0.05) || !quadConvex(out)) return null;
  return out;
}
/* Prostowanie: dla każdego piksela wyniku (dw × dh) próbka dwuliniowa ze źródła RGBA; Hd2s: wynik → źródło */
function warpImage(src, sw, sh, Hd2s, dw, dh) {
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const [u, v] = hApply(Hd2s, x + 0.5, y + 0.5);
      const fx = u - 0.5, fy = v - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const ax = fx - x0, ay = fy - y0;
      const o = (y * dw + x) * 4;
      if (x0 < -1 || y0 < -1 || x0 >= sw || y0 >= sh) { out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = 255; continue; }
      const cx0 = Math.min(sw - 1, Math.max(0, x0)), cx1 = Math.min(sw - 1, Math.max(0, x0 + 1));
      const cy0 = Math.min(sh - 1, Math.max(0, y0)), cy1 = Math.min(sh - 1, Math.max(0, y0 + 1));
      const i00 = (cy0 * sw + cx0) * 4, i10 = (cy0 * sw + cx1) * 4, i01 = (cy1 * sw + cx0) * 4, i11 = (cy1 * sw + cx1) * 4;
      for (let c = 0; c < 3; c++) {
        out[o + c] = (src[i00 + c] * (1 - ax) + src[i10 + c] * ax) * (1 - ay) + (src[i01 + c] * (1 - ax) + src[i11 + c] * ax) * ay;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}
/* Skala szarości + rozciągnięcie kontrastu (percentyle 1% i 99%) */
function enhanceGray(px) {
  const n = px.length / 4;
  const hist = new Array(256).fill(0);
  const g = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const v = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]); g[i] = v; hist[v]++; }
  let lo = 0, hi = 255, acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.01) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.01) { hi = i; break; } }
  if (hi - lo < 16) { lo = 0; hi = 255; }
  const k = 255 / (hi - lo);
  for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, (g[i] - lo) * k)); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; }
  return px;
}
/* Proporcje prostokąta sfotografowanego w perspektywie (Zhang i He, „Whiteboard scanning”):
   q = [LG, PG, PD, LD] w pikselach zdjęcia w×h; punkt główny = środek zdjęcia. Zwraca szerokość/wysokość albo null. */
function quadAspect(q, w, h) {
  const m1 = [q[0][0], q[0][1], 1], m2 = [q[1][0], q[1][1], 1], m3 = [q[3][0], q[3][1], 1], m4 = [q[2][0], q[2][1], 1];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const d2 = dt(cr(m2, m4), m3), d3 = dt(cr(m3, m4), m2);
  if (Math.abs(d2) < 1e-9 || Math.abs(d3) < 1e-9) return null;
  const k2 = dt(cr(m1, m4), m3) / d2, k3 = dt(cr(m1, m4), m2) / d3;
  const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
  const u0 = w / 2, v0 = h / 2;
  const affine = () => Math.sqrt((n2[0] * n2[0] + n2[1] * n2[1]) / (n3[0] * n3[0] + n3[1] * n3[1]));
  const den = n2[2] * n3[2];
  if (Math.abs(den) < 1e-9 * Math.max(w, h)) return affine();
  const f2 = -((n2[0] * n3[0] - (n2[0] * n3[2] + n2[2] * n3[0]) * u0 + den * u0 * u0) + (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + den * v0 * v0)) / den;
  // niewiarygodna ogniskowa (zdjęcie przycięte, prawie bez perspektywy) → przybliżenie afiniczne
  if (!(f2 > 0) || Math.sqrt(f2) < 0.3 * Math.max(w, h) || Math.sqrt(f2) > 20 * Math.max(w, h)) return affine();
  const nn = n => { const a = n[0] - u0 * n[2], b = n[1] - v0 * n[2]; return (a * a + b * b) / f2 + n[2] * n[2]; };
  const r = Math.sqrt(nn(n2) / nn(n3));
  return isFinite(r) && r > 0.05 && r < 20 ? r : null;
}
