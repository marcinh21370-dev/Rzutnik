/* ===== csg.js : backendy CSG (manifold WASM / BSP w JS), ewaluacja modelu krok po kroku, siatki do renderu ===== */

const SEGMENTS = 96;

/* ---------------- BSP (algorytm csg.js E. Wallace'a, wersja iteracyjna) ---------------- */
const BSP_EPS = 1e-5;
const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;

function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vnorm(a) { const l = Math.hypot(a[0], a[1], a[2]); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; }

class BPlane {
  constructor(n, w) { this.n = n; this.w = w; }
  flip() { return new BPlane([-this.n[0], -this.n[1], -this.n[2]], -this.w); }
  static fromPoly(v) {
    // normalna Newella – stabilna dla wielokątów
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < v.length; i++) {
      const a = v[i], b = v[(i + 1) % v.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const n = vnorm([nx, ny, nz]);
    let cx = 0, cy = 0, cz = 0;
    for (const p of v) { cx += p[0]; cy += p[1]; cz += p[2]; }
    const c = [cx / v.length, cy / v.length, cz / v.length];
    return new BPlane(n, vdot(n, c));
  }
}

class BPoly {
  constructor(verts, plane) { this.v = verts; this.plane = plane || BPlane.fromPoly(verts); }
  flipped() { return new BPoly(this.v.slice().reverse(), this.plane.flip()); }
}

function splitPoly(pl, poly, cf, cb, f, b) {
  let type = 0;
  const types = new Array(poly.v.length);
  for (let i = 0; i < poly.v.length; i++) {
    const t = vdot(pl.n, poly.v[i]) - pl.w;
    const ty = t < -BSP_EPS ? BACK : t > BSP_EPS ? FRONT : COPLANAR;
    type |= ty;
    types[i] = ty;
  }
  switch (type) {
    case COPLANAR: (vdot(pl.n, poly.plane.n) > 0 ? cf : cb).push(poly); break;
    case FRONT: f.push(poly); break;
    case BACK: b.push(poly); break;
    default: {
      const fv = [], bv = [];
      const n = poly.v.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ti = types[i], tj = types[j];
        const vi = poly.v[i], vj = poly.v[j];
        if (ti !== BACK) fv.push(vi);
        if (ti !== FRONT) bv.push(vi);
        if ((ti | tj) === SPANNING) {
          const d = vsub(vj, vi);
          const t = (pl.w - vdot(pl.n, vi)) / vdot(pl.n, d);
          const v = [vi[0] + d[0] * t, vi[1] + d[1] * t, vi[2] + d[2] * t];
          fv.push(v);
          bv.push(v);
        }
      }
      if (fv.length >= 3) f.push(new BPoly(fv, poly.plane));
      if (bv.length >= 3) b.push(new BPoly(bv, poly.plane));
    }
  }
}

class BNode { constructor() { this.plane = null; this.front = null; this.back = null; this.polys = []; } }

function bspBuild(root, polys) {
  const stack = [[root, polys]];
  while (stack.length) {
    const [n, ps] = stack.pop();
    if (!ps.length) continue;
    if (!n.plane) n.plane = ps[0].plane;
    const f = [], b = [];
    for (const p of ps) splitPoly(n.plane, p, n.polys, n.polys, f, b);
    if (f.length) { if (!n.front) n.front = new BNode(); stack.push([n.front, f]); }
    if (b.length) { if (!n.back) n.back = new BNode(); stack.push([n.back, b]); }
  }
}
function bspClipPolys(root, polys) {
  const out = [];
  const stack = [[root, polys]];
  while (stack.length) {
    const [n, ps] = stack.pop();
    if (!n.plane) { for (const p of ps) out.push(p); continue; }
    const f = [], b = [];
    for (const p of ps) splitPoly(n.plane, p, f, b, f, b);
    if (f.length) { if (n.front) stack.push([n.front, f]); else for (const p of f) out.push(p); }
    if (b.length && n.back) stack.push([n.back, b]);
  }
  return out;
}
function bspNodes(root) {
  const out = [], st = [root];
  while (st.length) { const n = st.pop(); out.push(n); if (n.front) st.push(n.front); if (n.back) st.push(n.back); }
  return out;
}
function bspClipTo(a, b) { for (const n of bspNodes(a)) n.polys = bspClipPolys(b, n.polys); }
function bspInvert(a) {
  for (const n of bspNodes(a)) {
    n.polys = n.polys.map(p => p.flipped());
    if (n.plane) n.plane = n.plane.flip();
    const t = n.front; n.front = n.back; n.back = t;
  }
}
function bspAll(a) { const out = []; for (const n of bspNodes(a)) for (const p of n.polys) out.push(p); return out; }
function bspTree(polys) { const n = new BNode(); bspBuild(n, polys); return n; }

function bspUnion(A, B) {
  const a = bspTree(A), b = bspTree(B);
  bspClipTo(a, b); bspClipTo(b, a); bspInvert(b); bspClipTo(b, a); bspInvert(b);
  bspBuild(a, bspAll(b));
  return bspAll(a);
}
function bspSubtract(A, B) {
  const a = bspTree(A), b = bspTree(B);
  bspInvert(a); bspClipTo(a, b); bspClipTo(b, a); bspInvert(b); bspClipTo(b, a); bspInvert(b);
  bspBuild(a, bspAll(b)); bspInvert(a);
  return bspAll(a);
}
function bspIntersect(A, B) {
  const a = bspTree(A), b = bspTree(B);
  bspInvert(a); bspClipTo(b, a); bspInvert(b); bspClipTo(a, b); bspClipTo(b, a);
  bspBuild(a, bspAll(b)); bspInvert(a);
  return bspAll(a);
}

function earClip(pts) {
  // pts: CCW [[x,y],...] -> trójkąty jako trójki indeksów
  const idx = pts.map((_, i) => i);
  const tris = [];
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => area(a, b, p) >= -1e-12 && area(b, c, p) >= -1e-12 && area(c, a, p) >= -1e-12;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
      const a = pts[i0], b = pts[i1], c = pts[i2];
      if (area(a, b, c) <= 1e-12) continue;
      let ok = true;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (inside(pts[j], a, b, c)) { ok = false; break; }
      }
      if (!ok) continue;
      tris.push([i0, i1, i2]);
      idx.splice(k, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) tris.push(idx.slice());
  return tris;
}

function bspConvex(verts, faces) { return faces.map(f => new BPoly(f.map(i => verts[i]))); }

function BspBackend() {
  return {
    name: 'bsp', exact: false,
    box(p, s) {
      const [x0, y0, z0] = p, x1 = x0 + s[0], y1 = y0 + s[1], z1 = z0 + s[2];
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      return bspConvex(v, [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]]);
    },
    wedge(p, l, w, h) {
      const [x, y, z] = p;
      const v = [[x, y, z], [x + l, y, z], [x, y, z + h], [x, y + w, z], [x + l, y + w, z], [x, y + w, z + h]];
      return bspConvex(v, [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [0, 2, 5, 3], [1, 4, 5, 2]]);
    },
    cyl(p, r, h) {
      const n = SEGMENTS;
      const bot = [], top = [];
      for (let i = 0; i < n; i++) {
        const a = 2 * Math.PI * i / n;
        const x = p[0] + r * Math.cos(a), y = p[1] + r * Math.sin(a);
        bot.push([x, y, p[2]]); top.push([x, y, p[2] + h]);
      }
      const polys = [new BPoly(bot.slice().reverse()), new BPoly(top.slice())];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        polys.push(new BPoly([bot[i], bot[j], top[j], top[i]]));
      }
      return polys;
    },
    prism(pts, z, h) {
      const bot = pts.map(q => [q[0], q[1], z]), top = pts.map(q => [q[0], q[1], z + h]);
      const polys = [];
      const convex = pts.every((_, i) => {
        const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= -1e-12;
      });
      if (convex) { polys.push(new BPoly(bot.slice().reverse())); polys.push(new BPoly(top.slice())); }
      else {
        for (const t of earClip(pts)) {
          polys.push(new BPoly([bot[t[2]], bot[t[1]], bot[t[0]]]));
          polys.push(new BPoly([top[t[0]], top[t[1]], top[t[2]]]));
        }
      }
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        polys.push(new BPoly([bot[i], bot[j], top[j], top[i]]));
      }
      return polys;
    },
    transform(g, M) {
      const det = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[1] * (M[4] * M[10] - M[6] * M[8]) + M[2] * (M[4] * M[9] - M[5] * M[8]);
      return g.map(p => { const v = p.v.map(x => Mat.pt(M, x)); if (det < 0) v.reverse(); return new BPoly(v); });
    },
    union: bspUnion, subtract: bspSubtract, intersect: bspIntersect,
    volume(g) {
      let s = 0;
      for (const p of g) {
        const a = p.v[0];
        for (let i = 1; i + 1 < p.v.length; i++) s += vdot(a, vcross(p.v[i], p.v[i + 1]));
      }
      return s / 6;
    },
    bbox(g) {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const p of g) for (const v of p.v) {
        for (let k = 0; k < 3; k++) { if (v[k] < b[k]) b[k] = v[k]; if (v[k] > b[k + 3]) b[k + 3] = v[k]; }
      }
      return b;
    },
    isEmpty(g) { return !g.length || Math.abs(this.volume(g)) < 1e-9; },
    lumps() { return null; },
    genus() { return null; },
    mesh(g) { return meshFromPolys(g); },
    reset() {},
  };
}

/* ---------------- manifold (WASM) ---------------- */
function ManifoldBackend(wasm) {
  const { Manifold, CrossSection } = wasm;
  const arena = [];
  const T = m => { arena.push(m); return m; };
  return {
    name: 'manifold', exact: true,
    box(p, s) { return T(T(Manifold.cube(s, false)).translate(p)); },
    wedge(p, l, w, h) {
      const [x, y, z] = p;
      return T(Manifold.hull([[x, y, z], [x + l, y, z], [x, y, z + h], [x, y + w, z], [x + l, y + w, z], [x, y + w, z + h]]));
    },
    cyl(p, r, h) { return T(T(Manifold.cylinder(h, r, r, SEGMENTS, false)).translate(p)); },
    prism(pts, z, h) {
      const cs = new CrossSection([pts], 'NonZero');
      const m = T(T(Manifold.extrude(cs, h)).translate([0, 0, z]));
      cs.delete();
      return m;
    },
    transform(g, M) { return T(g.transform(Mat.colMajor(M))); },
    union(a, b) { return T(a.add(b)); },
    subtract(a, b) { return T(a.subtract(b)); },
    intersect(a, b) { return T(a.intersect(b)); },
    volume(g) { return g.volume(); },
    bbox(g) { const b = g.boundingBox(); return [b.min[0], b.min[1], b.min[2], b.max[0], b.max[1], b.max[2]]; },
    isEmpty(g) { return g.isEmpty(); },
    lumps(g) {
      if (g.isEmpty()) return 0;
      const parts = g.decompose();
      const n = parts.length;
      parts.forEach(p => p.delete());
      return n;
    },
    genus(g) { return g.isEmpty() ? 0 : g.genus(); },
    mesh(g) { const m = g.getMesh(); return meshFromTris(m.vertProperties, m.numProp, m.triVerts); },
    reset() { for (const m of arena) { try { m.delete(); } catch (e) { /* już zwolniony */ } } arena.length = 0; },
  };
}

/* ---------------- ewaluacja modelu krok po kroku ---------------- */
function evaluateModel(model, B) {
  const ops = model.ops;
  const bodies = new Map();
  const steps = [];
  const warnings = [], errors = [];
  const noEffect = new Map();
  const get = id => {
    const b = bodies.get(id);
    if (!b) throw new Error(`nieznana bryła "${id}"`);
    if (!b.alive) throw new Error(`bryła "${id}" została już zużyta`);
    return b;
  };
  const make = (op, G) => {
    const old = bodies.get(op.id);
    if (old && old.alive) throw new Error(`identyfikator "${op.id}" wskazuje już istniejącą bryłę`);
    if (B.isEmpty(G)) throw new Error('prymityw ma zerową objętość');
    bodies.set(op.id, { G, alive: true });
  };
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const hl = { kind: op.op, ids: [op.id], ghosts: [] };
    const label = `krok ${i + 1} (${CMD_NAME[op.op]} ${op.id})`;
    try {
      switch (op.op) {
        case 'box': make(op, B.box(op.p, [op.l, op.w, op.h])); break;
        case 'wedge': make(op, B.wedge(op.p, op.l, op.w, op.h)); break;
        case 'cyl': make(op, B.cyl(op.p, op.r, op.h)); break;
        case 'prism': make(op, B.prism(prismOutline(op), op.z, op.h)); break;
        case 'rotate': case 'move': { const b = get(op.id); b.G = B.transform(b.G, opMatrix(op)); break; }
        case 'union': {
          const t = get(op.id);
          let res = t.G;
          const before = B.lumps(res);
          for (const tid of op.tools) {
            const tb = get(tid);
            hl.ghosts.push({ id: tid, G: tb.G });
            res = B.union(res, tb.G);
            tb.alive = false;
          }
          t.G = res;
          const lm = B.lumps(res);
          if (!op.quiet && lm !== null && lm > 1 && lm >= before) warnings.push({ op: i, msg: `${label}: wynik ma ${lm} rozłączne części — łączone bryły się nie stykają` });
          break;
        }
        case 'subtract': {
          const t = get(op.id);
          let res = t.G;
          const lumpsBefore = B.lumps(res);
          for (const tid of op.tools) {
            const tb = get(tid);
            hl.ghosts.push({ id: tid, G: tb.G });
            const vb = B.volume(res);
            const nr = B.subtract(res, tb.G);
            const removed = vb - B.volume(nr);
            if (removed < 1e-3) {
              if (!noEffect.has(i)) noEffect.set(i, new Set());
              noEffect.get(i).add(tid);
              warnings.push({ op: i, msg: `${label}: narzędzie ${tid} nie przecina ${op.id} — odejmowanie bez efektu (sprawdź współrzędne)` });
            }
            res = nr;
            tb.alive = false;
          }
          if (B.isEmpty(res)) throw new Error(`SUBTRACT dał pustą bryłę — ${op.id} zostałby usunięty`);
          const lm = B.lumps(res);
          if (lm !== null && lumpsBefore !== null && lm > lumpsBefore) warnings.push({ op: i, msg: `${label}: bryła ${op.id} rozpadła się na ${lm} części — w Fusion powstanie kilka osobnych brył` });
          t.G = res;
          break;
        }
        case 'intersect': {
          const t = get(op.id);
          let res = t.G;
          for (const tid of op.tools) {
            const tb = get(tid);
            hl.ghosts.push({ id: tid, G: tb.G });
            res = B.intersect(res, tb.G);
            tb.alive = false;
          }
          if (B.isEmpty(res)) throw new Error('INTERSECT dał pustą bryłę — bryły się nie przenikają');
          t.G = res;
          break;
        }
        case 'erase': { const b = get(op.id); hl.ghosts.push({ id: op.id, G: b.G }); b.alive = false; break; }
        case 'mcopy': {
          const s = get(op.src);
          make(op, B.transform(s.G, mirrorMatrix(op.plane, op.at)));
          hl.ids = [op.id, op.src];
          break;
        }
        case 'fillet': {
          const t = get(op.id);
          const g = filletGeom(op);
          let cylG = B.cyl(g.cylP, op.r, g.cylH);
          if (g.rot) cylG = B.transform(cylG, Mat.R(g.rot.axis, g.cylP, g.rot.angle));
          const piece = B.subtract(B.box(g.boxP, g.boxS), cylG);
          const concave = op.kind === 'concave';
          hl.kind = concave ? 'union' : 'subtract';
          hl.ghosts.push({ id: op.id + ':R', G: piece });
          const vb = B.volume(t.G);
          const res = concave ? B.union(t.G, piece) : B.subtract(t.G, piece);
          if (B.isEmpty(res)) throw new Error('zaokrąglenie usunęło całą bryłę');
          if (Math.abs(B.volume(res) - vb) < 1e-3) {
            noEffect.set(i, new Set([op.id]));
            warnings.push({ op: i, msg: `${label}: zaokrąglenie nic nie zmienia — sprawdź położenie krawędzi "at", kierunki "toward" i rodzaj (convex/concave)` });
          }
          t.G = res;
          break;
        }
        default: throw new Error(`nieobsługiwana operacja ${op.op}`);
      }
    } catch (e) {
      errors.push({ op: i, msg: `${label}: ${e.message}` });
      break;
    }
    const alive = [];
    for (const [id, b] of bodies) if (b.alive) alive.push({ id, G: b.G });
    steps.push({ i, alive, hl });
  }
  const finals = steps.length ? steps[steps.length - 1].alive : [];
  let volume = 0, bbox = null, lumps = 0, lumpsKnown = true, genus = 0, genusKnown = true;
  for (const f of finals) {
    volume += B.volume(f.G);
    const bb = B.bbox(f.G);
    if (!bbox) bbox = bb.slice();
    else for (let k = 0; k < 3; k++) { bbox[k] = Math.min(bbox[k], bb[k]); bbox[k + 3] = Math.max(bbox[k + 3], bb[k + 3]); }
    const lm = B.lumps(f.G);
    if (lm === null) lumpsKnown = false; else lumps += lm;
    const gn = B.genus(f.G);
    if (gn === null) genusKnown = false; else genus += gn;
  }
  return {
    steps, finals, errors, warnings, noEffect, volume,
    bbox: bbox ? bbox.map(snap) : null,
    lumps: lumpsKnown ? lumps : null,
    genus: genusKnown ? genus : null,
    complete: !errors.length && steps.length === ops.length,
    backend: B.name,
  };
}

/* ---------------- siatki: spawanie, T-złącza, normalne, krawędzie ---------------- */
function meshFromTris(vp, numProp, tv) {
  const map = new Map();
  const pos = [];
  const remap = new Int32Array(vp.length / numProp);
  for (let i = 0; i < remap.length; i++) {
    const x = vp[i * numProp], y = vp[i * numProp + 1], z = vp[i * numProp + 2];
    const key = x + ',' + y + ',' + z;
    let k = map.get(key);
    if (k === undefined) { k = pos.length / 3; map.set(key, k); pos.push(x, y, z); }
    remap[i] = k;
  }
  const polys = [];
  const normals = [];
  for (let t = 0; t < tv.length; t += 3) {
    const a = remap[tv[t]], b = remap[tv[t + 1]], c = remap[tv[t + 2]];
    if (a === b || b === c || a === c) continue;
    const A = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]];
    const n = vcross(vsub([pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]], A), vsub([pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]], A));
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-14) continue;
    polys.push([a, b, c]);
    normals.push(n[0] / l, n[1] / l, n[2] / l);
  }
  return { pos: Float64Array.from(pos), polys, normals: Float64Array.from(normals) };
}

function meshFromPolys(g) {
  const Q = 1e-4;
  const cells = new Map();
  const pos = [];
  const find = v => {
    const kx = Math.round(v[0] / Q), ky = Math.round(v[1] / Q), kz = Math.round(v[2] / Q);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const arr = cells.get((kx + dx) + ',' + (ky + dy) + ',' + (kz + dz));
      if (!arr) continue;
      for (const k of arr) {
        if (Math.abs(pos[k * 3] - v[0]) <= Q && Math.abs(pos[k * 3 + 1] - v[1]) <= Q && Math.abs(pos[k * 3 + 2] - v[2]) <= Q) return k;
      }
    }
    const k = pos.length / 3;
    pos.push(v[0], v[1], v[2]);
    const key = kx + ',' + ky + ',' + kz;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(k);
    return k;
  };
  let polys = [];
  const normals = [];
  for (const p of g) {
    const idx = [];
    for (const v of p.v) { const k = find(v); if (idx[idx.length - 1] !== k) idx.push(k); }
    while (idx.length > 2 && idx[0] === idx[idx.length - 1]) idx.pop();
    if (idx.length < 3) continue;
    polys.push(idx);
    normals.push(p.plane.n[0], p.plane.n[1], p.plane.n[2]);
  }
  polys = fixTJunctions(pos, polys);
  return { pos: Float64Array.from(pos), polys, normals: Float64Array.from(normals) };
}

function fixTJunctions(pos, polys) {
  const P = k => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
  const groups = new Map();
  for (let pi = 0; pi < polys.length; pi++) {
    const poly = polys[pi];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const A = P(a), Bv = P(b);
      let d = vsub(Bv, A);
      const len = Math.hypot(d[0], d[1], d[2]);
      if (len < 1e-9) continue;
      d = [d[0] / len, d[1] / len, d[2] / len];
      const s = Math.abs(d[0]) > 1e-6 ? Math.sign(d[0]) : Math.abs(d[1]) > 1e-6 ? Math.sign(d[1]) : Math.sign(d[2]);
      d = [d[0] * s, d[1] * s, d[2] * s];
      const t = vdot(A, d);
      const p0 = [A[0] - t * d[0], A[1] - t * d[1], A[2] - t * d[2]];
      const key = [d[0], d[1], d[2]].map(v => Math.round(v * 1e4)).join(',') + '|' + p0.map(v => Math.round(v * 1e2)).join(',');
      let gr = groups.get(key);
      if (!gr) { gr = { d, edges: [], verts: new Set() }; groups.set(key, gr); }
      gr.edges.push([pi, k, a, b]);
      gr.verts.add(a); gr.verts.add(b);
    }
  }
  const inserts = new Map();
  for (const gr of groups.values()) {
    if (gr.edges.length < 2) continue;
    const vs = [...gr.verts].map(v => [vdot(P(v), gr.d), v]).sort((x, y) => x[0] - y[0]);
    const ts = vs.map(x => x[0]);
    const lower = x => { let lo = 0, hi = ts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] < x) lo = m + 1; else hi = m; } return lo; };
    for (const [pi, k, a, b] of gr.edges) {
      const ta = vdot(P(a), gr.d), tb = vdot(P(b), gr.d);
      const lo = Math.min(ta, tb) + 1e-6, hi = Math.max(ta, tb) - 1e-6;
      if (hi <= lo) continue;
      const ins = [];
      for (let j = lower(lo); j < ts.length && ts[j] < hi; j++) {
        const v = vs[j][1];
        if (v === a || v === b) continue;
        ins.push(vs[j]);
      }
      if (!ins.length) continue;
      if (ta > tb) ins.reverse();
      inserts.set(pi + ':' + k, ins.map(x => x[1]));
    }
  }
  if (!inserts.size) return polys;
  return polys.map((poly, pi) => {
    const out = [];
    for (let k = 0; k < poly.length; k++) {
      out.push(poly[k]);
      const ins = inserts.get(pi + ':' + k);
      if (ins) for (const v of ins) out.push(v);
    }
    return out;
  });
}

/* Dane do renderu: trójkąty z normalnymi "z kątem załamania" + krawędzie charakterystyczne */
function renderData(mesh, creaseDeg, edgeDeg) {
  const { pos, polys, normals } = mesh;
  const nv = pos.length / 3;
  const cosC = Math.cos((creaseDeg === undefined ? 32 : creaseDeg) * Math.PI / 180);
  const cosE = Math.cos((edgeDeg === undefined ? 20 : edgeDeg) * Math.PI / 180);
  const deg = new Int32Array(nv + 1);
  for (const p of polys) for (const v of p) deg[v + 1]++;
  for (let i = 0; i < nv; i++) deg[i + 1] += deg[i];
  const inc = new Int32Array(deg[nv]);
  const fill = deg.slice(0, nv);
  polys.forEach((p, pi) => { for (const v of p) inc[fill[v]++] = pi; });
  let ntri = 0;
  for (const p of polys) ntri += p.length - 2;
  const P = new Float32Array(ntri * 9), N = new Float32Array(ntri * 9);
  let o = 0;
  const cornerN = (v, pi) => {
    const nx = normals[pi * 3], ny = normals[pi * 3 + 1], nz = normals[pi * 3 + 2];
    let sx = 0, sy = 0, sz = 0;
    for (let j = deg[v]; j < deg[v + 1]; j++) {
      const q = inc[j];
      const qx = normals[q * 3], qy = normals[q * 3 + 1], qz = normals[q * 3 + 2];
      if (nx * qx + ny * qy + nz * qz >= cosC) { sx += qx; sy += qy; sz += qz; }
    }
    const l = Math.hypot(sx, sy, sz) || 1;
    return [sx / l, sy / l, sz / l];
  };
  polys.forEach((p, pi) => {
    const cn = p.map(v => cornerN(v, pi));
    for (let i = 1; i + 1 < p.length; i++) {
      for (const k of [0, i, i + 1]) {
        const v = p[k];
        P[o] = pos[v * 3]; P[o + 1] = pos[v * 3 + 1]; P[o + 2] = pos[v * 3 + 2];
        N[o] = cn[k][0]; N[o + 1] = cn[k][1]; N[o + 2] = cn[k][2];
        o += 3;
      }
    }
  });
  const edgeMap = new Map();
  polys.forEach((p, pi) => {
    for (let k = 0; k < p.length; k++) {
      const a = p[k], b = p[(k + 1) % p.length];
      const key = a < b ? a * nv + b : b * nv + a;
      const e = edgeMap.get(key);
      if (e) e.push(pi); else edgeMap.set(key, [pi]);
    }
  });
  const E = [];
  for (const [key, ps] of edgeMap) {
    if (ps.length !== 2) continue;
    const a = ps[0], b = ps[1];
    const d = normals[a * 3] * normals[b * 3] + normals[a * 3 + 1] * normals[b * 3 + 1] + normals[a * 3 + 2] * normals[b * 3 + 2];
    if (d > cosE) continue;
    const va = Math.floor(key / nv), vb = key % nv;
    E.push(pos[va * 3], pos[va * 3 + 1], pos[va * 3 + 2], pos[vb * 3], pos[vb * 3 + 1], pos[vb * 3 + 2]);
  }
  return { positions: P, normals: N, edges: Float32Array.from(E), triangles: ntri };
}
