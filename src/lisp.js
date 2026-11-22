/* ===== lisp.js : interpreter podzbioru AutoLISP + symulator wiersza poleceń AutoCAD → model CSG ===== */

class LispError extends Error { constructor(msg, line) { super(msg); this.line = line || 0; } }
class StopSim extends Error { constructor(msg) { super(msg); } }
class Sym { constructor(n) { this.n = n; } }
class Quote { constructor(e, line) { this.expr = e; this.line = line; } }
class LInt { constructor(n) { this.n = Math.trunc(n); } }
class Ename { constructor(id) { this.id = id; } }
class Func { constructor(name, params, locals, body) { this.name = name; this.params = params; this.locals = locals; this.body = body; } }

const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const INT_RE = /^[+-]?\d+$/;
const MAX_STEPS = 2000000;

function lispTokenize(text) {
  const toks = [];
  let i = 0, line = 1;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '\n') { line++; i++; }
    else if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === ' ') i++;
    else if (c === ';') {
      if (text.startsWith(';|', i)) {
        const j = text.indexOf('|;', i + 2);
        if (j < 0) throw new LispError('niezamknięty komentarz blokowy ;| ... |;', line);
        for (let k = i; k < j; k++) if (text[k] === '\n') line++;
        i = j + 2;
      } else { while (i < n && text[i] !== '\n') i++; }
    } else if (c === '(' || c === ')') { toks.push({ t: c, line }); i++; }
    else if (c === "'") { toks.push({ t: "'", line }); i++; }
    else if (c === '"') {
      let j = i + 1;
      const start = line;
      let buf = '';
      for (;;) {
        if (j >= n) throw new LispError('niezamknięty string (brak zamykającego ")', start);
        const ch = text[j];
        if (ch === '\\' && j + 1 < n) {
          const nx = text[j + 1];
          buf += ({ n: '\n', t: '\t', '\\': '\\', '"': '"', r: '\r', e: '\x1b' })[nx] || nx;
          j += 2;
          continue;
        }
        if (ch === '"') break;
        if (ch === '\n') line++;
        buf += ch;
        j++;
      }
      toks.push({ t: 'STR', v: buf, line: start });
      i = j + 1;
    } else {
      let j = i;
      while (j < n && !' \t\r\n()\';"'.includes(text[j])) j++;
      toks.push({ t: 'ATOM', v: text.slice(i, j), line });
      i = j;
    }
  }
  return toks;
}

function lispAtom(s) {
  if (NUM_RE.test(s)) return INT_RE.test(s) ? new LInt(parseInt(s, 10)) : parseFloat(s);
  return new Sym(s.toLowerCase());
}

function lispParse(text) {
  const toks = lispTokenize(text);
  let pos = 0;
  const out = [];
  const read = () => {
    const t = toks[pos];
    if (t.t === '(') {
      pos++;
      const lst = [];
      lst.line = t.line;
      for (;;) {
        if (pos >= toks.length) throw new LispError(`brak zamykającego nawiasu dla "(" otwartego w linii ${t.line}`, t.line);
        if (toks[pos].t === ')') { pos++; return lst; }
        lst.push(read());
      }
    }
    if (t.t === ')') throw new LispError('nadmiarowy nawias ")"', t.line);
    if (t.t === "'") {
      pos++;
      if (pos >= toks.length) throw new LispError('apostrof na końcu pliku', t.line);
      return new Quote(read(), t.line);
    }
    pos++;
    if (t.t === 'STR') return t.v;
    return lispAtom(t.v);
  };
  while (pos < toks.length) out.push(read());
  return out;
}

const isNum = v => typeof v === 'number' || v instanceof LInt;
const nval = v => (v instanceof LInt ? v.n : v);
const truthy = v => !(v === null || v === undefined || v === false || (Array.isArray(v) && v.length === 0));

function show(v) {
  if (v === null || v === undefined) return 'nil';
  if (v === true) return 'T';
  if (v instanceof LInt) return String(v.n);
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (v instanceof Sym) return v.n.toUpperCase();
  if (v instanceof Ename) return `<Entity name: ${v.id}>`;
  if (v instanceof Func) return `#<FUNC ${v.name}>`;
  if (Array.isArray(v)) return '(' + v.map(show).join(' ') + ')';
  return String(v);
}

const DEFAULT_SYSVARS = {
  osmode: 4133, cmdecho: 1, dynmode: 3, solidhist: 0, showhist: 1, copymode: 0, delobj: 3,
  isolines: 4, facetres: 0.5, insunits: 4, clayer: '0', orthomode: 0, elevation: 0.0, expert: 0,
};

/* ---------------- symulator AutoCAD ---------------- */
class Cad {
  constructor(report) {
    this.r = report;
    this.ents = new Map();
    this.nextId = 1;
    this.sysvars = Object.assign({}, DEFAULT_SYSVARS);
    this.lastpoint = [0, 0, 0];
    this.gen = null;
    this.curCmd = null;
    this.curLine = 0;
    this.broken = false;
    this.cmdCount = {};
    this.lastCmd = null;
    this.varNames = new Map();
    this.ops = [];
    this.kwWarned = new Set();
    this.nameWarned = new Set();
    this.osmodeWarned = false;
    this.stopped = null;
  }

  newEnt(kind, data) {
    const i = this.nextId++;
    this.ents.set(i, { kind, data, alive: true, line: this.curLine, cmd: this.curCmd });
    return i;
  }
  addSolid(op) {
    const i = this.newEnt('solid', null);
    const mid = 's' + i;
    this.ents.get(i).data = { mid };
    op.id = mid;
    op.line = this.curLine;
    this.ops.push(op);
    return i;
  }
  pushOp(op) { op.line = this.curLine; this.ops.push(op); }
  entlast() {
    let m = null;
    for (const [i, e] of this.ents) if (e.alive && (m === null || i > m)) m = i;
    return m === null ? null : new Ename(m);
  }
  label(i) {
    const names = this.varNames.get(i);
    return names && names.size ? [...names].sort().join('/') : `obiekt#${i}`;
  }
  getEnt(en, want) {
    if (!(en instanceof Ename) || !this.ents.has(en.id)) this.fail(`nieprawidłowy obiekt w wyborze: ${show(en)}`);
    const e = this.ents.get(en.id);
    if (!e.alive) this.fail(`${this.label(en.id)} już nie istnieje (zużyty przez ${e.killedBy}) — po UNION/SUBTRACT/INTERSECT przetrwuje tylko PIERWSZY wybrany obiekt`);
    if (want && e.kind !== want) this.fail(`${this.label(en.id)} jest typu "${e.kind}", a polecenie wymaga "${want}"`);
    return e;
  }
  kill(i, by) { const e = this.ents.get(i); e.alive = false; e.killedBy = by; }
  fail(msg) { throw new LispError(`[${this.curCmd}] ${msg}`, this.curLine); }
  warn(msg, line) { this.r.warn(msg, line === undefined ? this.curLine : line); }

  feed(args, line) {
    if (this.broken) return;
    if (!args.length) {
      if (this.gen) { this.warn(`(command) bez argumentów przerwał aktywne polecenie ${this.curCmd}`, line); this.gen = null; }
      return;
    }
    for (const a of args) {
      if (a === null || a === undefined) {
        this.r.error('argument nil przekazany do (command) — niezainicjowana zmienna?', line);
        this.broken = true;
        return;
      }
      if (a === true) { this.r.error('argument T przekazany do (command)', line); this.broken = true; return; }
    }
    for (const a of args) {
      this.curLine = line;
      try {
        if (!this.gen) this.start(a, line);
        else {
          const res = this.gen.next(a);
          if (res.done) { this.gen = null; this.curCmd = null; }
        }
      } catch (e) {
        this.gen = null;
        this.broken = true;
        if (e instanceof StopSim) { this.stopped = e.message; this.r.error(e.message, line); }
        else if (e instanceof LispError) this.r.error(e.message, e.line || line);
        else this.r.error(`[${this.curCmd}] ${e.message}`, line);
        return;
      }
    }
  }

  start(tok) {
    if (tok === '') this.fail_(`nadmiarowy "" poza poleceniem — Enter POWTÓRZY poprzednie polecenie (${this.lastCmd || '?'})`);
    if (typeof tok !== 'string') this.fail_(`argument ${show(tok)} bez aktywnego polecenia — poprzednie polecenie zakończyło się wcześniej niż zakładano (za dużo argumentów?)`);
    const raw = tok;
    let name = tok.toUpperCase().trim();
    if (!name.startsWith('_') && !name.startsWith('._') && !this.nameWarned.has(raw)) {
      this.nameWarned.add(raw);
      this.warn(`polecenie "${raw}" bez prefiksu "_." — nie zadziała w zlokalizowanym AutoCAD (np. PL)`);
    }
    name = name.replace(/^[_.]+/, '');
    this.curCmd = name;
    this.cmdCount[name] = (this.cmdCount[name] || 0) + 1;
    this.lastCmd = name;
    const key = 'c_' + name.replace(/-/g, 'dash_').replace(/^3/, 'three');
    const fn = this[key];
    if (typeof fn !== 'function') {
      throw new StopSim(`polecenie "${raw}" nie jest obsługiwane — dozwolone: BOX, CYLINDER, WEDGE, PLINE/CIRCLE/RECTANG + EXTRUDE, ROTATE3D, ROTATE, MOVE, UNION, SUBTRACT, INTERSECT, ERASE oraz polecenia widoku`);
    }
    this.gen = fn.call(this);
    const res = this.gen.next();
    if (res.done) { this.gen = null; this.curCmd = null; }
  }
  fail_(msg) { throw new LispError(msg, this.curLine); }

  finish() {
    if (this.gen && !this.broken) this.r.error(`polecenie ${this.curCmd} nie zostało zakończone — brakuje argumentów (np. końcowego "" po wyborze obiektów)`, this.curLine);
  }

  /* ---- pomocnicze monity ---- */
  static isNumStr(s) { return NUM_RE.test(String(s).trim()); }
  static isPointStr(s) {
    let t = String(s).trim().replace(/^\*/, '');
    if (t.startsWith('@')) t = t.slice(1);
    const parts = t.split(/[,<]/);
    return (parts.length === 2 || parts.length === 3) && parts.every(p => p.trim() !== '' && NUM_RE.test(p.trim()));
  }
  kw(tok) {
    if (typeof tok !== 'string' || tok === '') return null;
    if (Cad.isPointStr(tok) || Cad.isNumStr(tok)) return null;
    const k = tok.trim().toUpperCase();
    if (!k.startsWith('_') && !this.kwWarned.has(k)) {
      this.kwWarned.add(k);
      this.warn(`opcja "${tok}" bez prefiksu "_" — w zlokalizowanym AutoCAD zostanie źle odczytana; użyj "_${k}"`);
    }
    return k.replace(/^_+/, '');
  }
  toPoint(tok, what) {
    let p;
    if (Array.isArray(tok) && (tok.length === 2 || tok.length === 3) && tok.every(isNum)) {
      p = [nval(tok[0]), nval(tok[1]), tok.length === 3 ? nval(tok[2]) : Number(this.sysvars.elevation) || 0];
      if (tok.length === 2) this.warn('punkt 2D — Z przyjęty z ELEVATION; podawaj zawsze 3 współrzędne');
    } else if (typeof tok === 'string' && Cad.isPointStr(tok)) {
      let s = tok.trim().replace(/^\*/, '');
      const rel = s.startsWith('@');
      if (rel) s = s.slice(1);
      if (s.includes('<')) {
        const [d, a] = s.split('<');
        const ang = parseFloat(a) * Math.PI / 180;
        const v = [parseFloat(d) * Math.cos(ang), parseFloat(d) * Math.sin(ang), 0];
        p = rel ? [this.lastpoint[0] + v[0], this.lastpoint[1] + v[1], this.lastpoint[2]] : v;
      } else {
        const parts = s.split(',').map(parseFloat);
        if (parts.length === 2) {
          parts.push(rel ? 0 : Number(this.sysvars.elevation) || 0);
          if (!rel) this.warn(`punkt 2D "${tok}" — podawaj zawsze 3 współrzędne "x,y,z"`);
        }
        p = rel ? [this.lastpoint[0] + parts[0], this.lastpoint[1] + parts[1], this.lastpoint[2] + parts[2]] : parts;
      }
    } else this.fail(`oczekiwano ${what || 'punktu'}, otrzymano ${show(tok)}`);
    if (!this.osmodeWarned) {
      const om = nval(this.sysvars.osmode);
      if (typeof om === 'number' && om !== 0 && !(om & 16384)) {
        this.osmodeWarned = true;
        this.warn('punkty podawane przy aktywnym OSMODE — ustaw (setvar "OSMODE" 0) przed poleceniami');
      }
    }
    this.lastpoint = p;
    return p;
  }
  toNum(tok, what) {
    if (isNum(tok)) return nval(tok);
    if (typeof tok === 'string' && Cad.isNumStr(tok)) return parseFloat(tok);
    this.fail(`oczekiwano: ${what || 'liczba'}, otrzymano ${show(tok)}`);
  }
  * selection(purpose) {
    const out = [];
    for (;;) {
      const t = yield;
      if (t === '') {
        if (!out.length) this.fail(`pusty wybór (${purpose}) — pierwszy "" zakończył wybór bez obiektów`);
        return out;
      }
      if (t instanceof Ename) out.push(t);
      else if (Array.isArray(t) && t.every(x => x instanceof Ename)) out.push(...t);
      else if (typeof t === 'string' && ['L', 'LAST'].includes(t.toUpperCase().replace(/^_+/, ''))) {
        const en = this.entlast();
        if (en) out.push(en);
      } else this.fail(`w wyborze obiektów (${purpose}) oczekiwano obiektu lub "", otrzymano ${show(t)} — prawdopodobnie brakuje "" kończącego wybór`);
    }
  }

  /* ---- bryły ---- */
  * boxLike(wedge) {
    let t = yield;
    let k = this.kw(t);
    let p, L, W, H;
    if (k === 'C' || k === 'CE' || k === 'CENTER') {
      if (wedge) throw new StopSim('WEDGE z opcją _Center nie jest obsługiwany — użyj narożnik + _L');
      const c = this.toPoint(yield, 'środek');
      t = yield;
      k = this.kw(t);
      if (k === 'L' || k === 'LENGTH') { L = this.toNum(yield, 'długość'); W = this.toNum(yield, 'szerokość'); H = this.toNum(yield, 'wysokość'); }
      else if (k === 'C' || k === 'CUBE') { L = W = H = this.toNum(yield, 'bok sześcianu'); }
      else { const p2 = this.toPoint(t, 'narożnik'); L = 2 * Math.abs(p2[0] - c[0]); W = 2 * Math.abs(p2[1] - c[1]); H = this.toNum(yield, 'wysokość'); }
      L = Math.abs(L); W = Math.abs(W); H = Math.abs(H);
      p = [c[0] - L / 2, c[1] - W / 2, c[2] - H / 2];
      this.warn('BOX z opcją _Center — zalecane narożnik + _L');
      return { p, L, W, H };
    }
    p = this.toPoint(t, 'pierwszy narożnik');
    t = yield;
    k = this.kw(t);
    if (k === 'L' || k === 'LENGTH') {
      L = this.toNum(yield, 'długość (X)');
      W = this.toNum(yield, 'szerokość (Y)');
      const ht = yield;
      if (['2P', '2POINT'].includes(this.kw(ht))) throw new StopSim('wysokość _2Point nie jest obsługiwana');
      H = this.toNum(ht, 'wysokość (Z)');
      if (L < 0 || W < 0) this.warn('ujemna długość/szerokość przy opcji _L — bezpieczniej przesunąć narożnik i podać dodatnie wymiary');
    } else if (k === 'C' || k === 'CUBE') {
      L = W = H = this.toNum(yield, 'bok sześcianu');
    } else {
      const p2 = this.toPoint(t, 'przeciwległy narożnik lub _L');
      if (Math.abs(p2[2] - p[2]) > 1e-9) { L = p2[0] - p[0]; W = p2[1] - p[1]; H = p2[2] - p[2]; }
      else { L = p2[0] - p[0]; W = p2[1] - p[1]; H = this.toNum(yield, 'wysokość'); }
    }
    return { p, L, W, H };
  }

  * c_BOX() {
    const { p, L, W, H } = yield* this.boxLike(false);
    if (Math.abs(L) < 1e-9 || Math.abs(W) < 1e-9 || Math.abs(H) < 1e-9) this.fail('prostopadłościan o zerowym wymiarze');
    const q = [Math.min(p[0], p[0] + L), Math.min(p[1], p[1] + W), Math.min(p[2], p[2] + H)];
    this.addSolid({ op: 'box', p: q, l: Math.abs(L), w: Math.abs(W), h: Math.abs(H) });
  }

  * c_WEDGE() {
    const { p, L, W, H } = yield* this.boxLike(true);
    if (Math.abs(L) < 1e-9 || Math.abs(W) < 1e-9 || Math.abs(H) < 1e-9) this.fail('klin o zerowym wymiarze');
    const x0 = Math.min(p[0], p[0] + L), y0 = Math.min(p[1], p[1] + W);
    if (L < 0 || W < 0 || H < 0) this.warn('WEDGE z ujemnymi wymiarami — orientacja niejednoznaczna; podawaj dodatnie L, W, H i obracaj ROTATE3D');
    const i = this.addSolid({ op: 'wedge', p: [x0, y0, p[2]], l: Math.abs(L), w: Math.abs(W), h: Math.abs(H) });
    if (H < 0) this.pushOp({ op: 'rotate', id: this.ents.get(i).data.mid, axis: 'X', p: [0, y0 + Math.abs(W) / 2, p[2]], angle: 180 });
  }

  * radius(t, what) {
    const k = this.kw(t);
    if (k === 'D' || k === 'DIAMETER') return this.toNum(yield, 'średnica') / 2;
    if (['2P', '3P', 'TTR', 'T'].includes(k)) throw new StopSim(`opcja _${k} nie jest obsługiwana — podaj promień liczbą`);
    return this.toNum(t, what || 'promień');
  }

  * c_CYLINDER() {
    const t0 = yield;
    if (['3P', '2P', 'TTR', 'E', 'ELLIPTICAL'].includes(this.kw(t0))) throw new StopSim('CYLINDER z opcją 3P/2P/TTR/Elliptical nie jest obsługiwany');
    const c = this.toPoint(t0, 'środek podstawy');
    const r = yield* this.radius(yield);
    if (!(r > 1e-9)) this.fail('promień walca musi być dodatni');
    const t = yield;
    const k = this.kw(t);
    if (k === 'A' || k === 'AXIS') {
      const p2 = this.toPoint(yield, 'koniec osi');
      const d = [p2[0] - c[0], p2[1] - c[1], p2[2] - c[2]];
      const len = Math.hypot(d[0], d[1], d[2]);
      if (len < 1e-9) this.fail('zerowa długość osi walca');
      const i = this.addSolid({ op: 'cyl', p: c, r, h: len });
      const mid = this.ents.get(i).data.mid;
      const theta = snap(Math.acos(Math.max(-1, Math.min(1, d[2] / len))) * 180 / Math.PI);
      const phi = snap(Math.atan2(d[1], d[0]) * 180 / Math.PI);
      if (Math.abs(theta) > 1e-9) this.pushOp({ op: 'rotate', id: mid, axis: 'Y', p: c.slice(), angle: theta });
      if (Math.abs(theta) > 1e-9 && Math.abs(theta - 180) > 1e-9 && Math.abs(phi) > 1e-9) this.pushOp({ op: 'rotate', id: mid, axis: 'Z', p: c.slice(), angle: phi });
      return;
    }
    if (k === '2P') throw new StopSim('wysokość _2Point nie jest obsługiwana');
    const h = this.toNum(t, 'wysokość');
    if (Math.abs(h) < 1e-9) this.fail('zerowa wysokość walca');
    this.addSolid({ op: 'cyl', p: h < 0 ? [c[0], c[1], c[2] + h] : c, r, h: Math.abs(h) });
  }

  /* ---- profile 2D ---- */
  * c_CIRCLE() {
    const t = yield;
    if (['3P', '2P', 'TTR'].includes(this.kw(t))) throw new StopSim('CIRCLE 3P/2P/TTR nie jest obsługiwany');
    const c = this.toPoint(t, 'środek');
    const r = yield* this.radius(yield);
    this.newEnt('profile', { type: 'circle', c, r, closed: true, z: c[2] });
  }
  * c_RECTANG() {
    const t = yield;
    if (this.kw(t) !== null) throw new StopSim(`RECTANG z opcją ${t} nie jest obsługiwany`);
    const p1 = this.toPoint(t, 'pierwszy narożnik');
    const t2 = yield;
    if (this.kw(t2) !== null) throw new StopSim('RECTANG z opcją wymiarów/obrotu nie jest obsługiwany');
    const p2 = this.toPoint(t2, 'drugi narożnik');
    let z = Number(this.sysvars.elevation) || 0;
    if (Math.abs(p1[2]) > 1e-9 || Math.abs(p2[2]) > 1e-9) { this.warn('RECTANG: współrzędna Z punktów może zostać zignorowana — rysuj profil w Z=0 i przesuń bryłę (MOVE)'); z = p1[2]; }
    const pts = [[p1[0], p1[1]], [p2[0], p1[1]], [p2[0], p2[1]], [p1[0], p2[1]]];
    this.newEnt('profile', { type: 'poly', pts, closed: true, z });
  }
  * c_PLINE() {
    const p0 = this.toPoint(yield, 'punkt początkowy');
    const pts = [[p0[0], p0[1]]];
    const arcs = [];
    let closed = false, arcMode = false;
    const pt2 = (t, what) => {
      const is3d = (typeof t === 'string' && (t.match(/,/g) || []).length >= 2) || (Array.isArray(t) && t.length >= 3);
      if (is3d) throw new StopSim('PLINE: kolejne punkty muszą być 2D ("x,y") — AutoCAD odrzuca punkt 3D („Wymagany punkt 2D lub słowo kluczowe”) i polecenie zawiesza się');
      const p = this.toPoint(t, what);
      return [p[0], p[1]];
    };
    for (;;) {
      const t = yield;
      if (t === '') break;
      const k = this.kw(t);
      if (!arcMode && (k === 'C' || k === 'CLOSE')) { closed = true; break; }
      if (arcMode && (k === 'CL' || k === 'CLOSE')) throw new StopSim('PLINE: zamknięcie łukiem (_CL) nie jest obsługiwane — zamknij odcinkiem: "_L" potem "_C"');
      if (!arcMode && (k === 'A' || k === 'ARC')) { arcMode = true; continue; }
      if (arcMode && (k === 'L' || k === 'LINE')) { arcMode = false; continue; }
      if (arcMode && (k === 'S' || k === 'SECOND')) {
        const m = pt2(yield, 'drugi punkt łuku');
        const e = pt2(yield, 'punkt końcowy łuku');
        if (!arcCircle(pts[pts.length - 1], m, e)) this.fail('PLINE: trzy punkty łuku leżą na prostej');
        arcs[pts.length - 1] = m;
        pts.push(e);
        continue;
      }
      if (arcMode && k === null) throw new StopSim('PLINE: łuk styczny (sam punkt końcowy) nie jest obsługiwany — użyj "_S" punkt_pośredni punkt_końcowy');
      if (k !== null) throw new StopSim(`PLINE z opcją _${k} nie jest obsługiwany`);
      pts.push(pt2(t, 'następny punkt'));
    }
    if (closed && pts.length < 3) this.fail('zamknięta polilinia potrzebuje co najmniej 3 punktów');
    this.newEnt('profile', { type: 'poly', pts, arcs: pts.map((_, i) => arcs[i] || null), closed, z: p0[2] });
  }
  * c_dash_PLINE() { yield* this.c_PLINE(); }
  * c_REGION() {
    const sel = yield* this.selection('profile do REGION');
    for (const en of sel) {
      const e = this.getEnt(en, 'profile');
      if (!e.data.closed) this.fail(`${this.label(en.id)} nie jest zamknięty`);
    }
  }
  * c_EXTRUDE() {
    const sel = yield* this.selection('profile do wyciągnięcia');
    const t = yield;
    const k = this.kw(t);
    let h;
    if (k === 'D' || k === 'DIRECTION') {
      const a = this.toPoint(yield, 'początek kierunku');
      const b = this.toPoint(yield, 'koniec kierunku');
      if (Math.abs(b[0] - a[0]) > 1e-9 || Math.abs(b[1] - a[1]) > 1e-9) throw new StopSim('EXTRUDE _Direction ukośny nie jest obsługiwany');
      h = b[2] - a[2];
    } else if (k !== null) throw new StopSim(`EXTRUDE z opcją _${k} nie jest obsługiwany`);
    else h = this.toNum(t, 'wysokość wyciągnięcia');
    if (Math.abs(h) < 1e-9) this.fail('zerowa wysokość wyciągnięcia');
    for (const en of sel) {
      const e = this.getEnt(en, 'profile');
      if (!e.data.closed) this.fail(`profil ${this.label(en.id)} jest OTWARTY — EXTRUDE utworzy powierzchnię, nie bryłę. Zakończ PLINE opcją "_C"`);
      const z = e.data.z;
      const z0 = h < 0 ? z + h : z;
      if (Number(this.sysvars.delobj) !== 0) this.kill(en.id, 'EXTRUDE (DELOBJ)');
      if (e.data.type === 'circle') this.addSolid({ op: 'cyl', p: [e.data.c[0], e.data.c[1], z0], r: e.data.r, h: Math.abs(h) });
      else {
        let pts = e.data.pts.slice(), arcs = (e.data.arcs || pts.map(() => null)).slice();
        if (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9 && !arcs[pts.length - 2]) { pts.pop(); arcs.pop(); arcs[arcs.length - 1] = null; }
        const nl = normLoop(pts, arcs);
        if (!nl) this.fail('profil złożony wyłącznie z łuków');
        if (Math.abs(polyArea2(prismOutline(nl))) < 1e-9) this.fail('profil o zerowym polu');
        const so = { op: 'prism', z: z0, pts: nl.pts, h: Math.abs(h) };
        if (nl.arcs) so.arcs = nl.arcs;
        this.addSolid(so);
      }
    }
  }

  /* ---- transformacje ---- */
  xform(sel, op) {
    for (const en of sel) {
      const e = this.getEnt(en, null);
      if (e.kind === 'solid') {
        this.pushOp(Object.assign({}, op, { id: e.data.mid }));
      } else {
        const m = opMatrix(op);
        if (e.data.type === 'circle') {
          const c = Mat.pt(m, e.data.c);
          if (Math.abs(c[2] - e.data.c[2]) > 1e-6 || (op.op === 'rotate' && op.axis !== 'Z')) throw new StopSim('obrót profilu 2D poza płaszczyznę XY nie jest obsługiwany');
          e.data = Object.assign({}, e.data, { c, z: c[2] });
        } else {
          const pts3 = e.data.pts.map(q => Mat.pt(m, [q[0], q[1], e.data.z]));
          const zs = pts3.map(q => q[2]);
          if (Math.max(...zs) - Math.min(...zs) > 1e-6) throw new StopSim('obrót profilu 2D poza płaszczyznę XY nie jest obsługiwany');
          e.data = Object.assign({}, e.data, { pts: pts3.map(q => [q[0], q[1]]), z: zs[0] });
        }
      }
    }
  }
  * c_ROTATE3D() {
    const sel = yield* this.selection('obiekty do obrotu');
    const t = yield;
    const k = this.kw(t);
    let axis, p;
    if (['X', 'XAXIS', 'Y', 'YAXIS', 'Z', 'ZAXIS'].includes(k)) {
      p = this.toPoint(yield, 'punkt na osi');
      axis = k[0];
    } else if (k === '2' || k === '2POINTS') {
      const a1 = this.toPoint(yield), a2 = this.toPoint(yield);
      p = a1; axis = [a2[0] - a1[0], a2[1] - a1[1], a2[2] - a1[2]];
    } else if (k !== null) throw new StopSim(`ROTATE3D z opcją _${k} nie jest obsługiwany`);
    else {
      const a1 = this.toPoint(t, 'pierwszy punkt osi');
      const a2 = this.toPoint(yield, 'drugi punkt osi');
      p = a1; axis = [a2[0] - a1[0], a2[1] - a1[1], a2[2] - a1[2]];
    }
    if (Array.isArray(axis)) {
      const n = Math.hypot(axis[0], axis[1], axis[2]);
      if (n < 1e-9) this.fail('punkty osi obrotu się pokrywają');
      axis = axis.map(v => snap(v / n));
      const kk = [0, 1, 2].find(i => Math.abs(Math.abs(axis[i]) - 1) < 1e-12);
      if (kk !== undefined && axis[kk] > 0) axis = 'XYZ'[kk];
    }
    const ta = yield;
    if (['R', 'REFERENCE'].includes(this.kw(ta))) throw new StopSim('ROTATE3D _Reference nie jest obsługiwany');
    const angle = this.toNum(ta, 'kąt obrotu');
    this.xform(sel, { op: 'rotate', axis, p, angle });
  }
  * c_ROTATE() {
    const sel = yield* this.selection('obiekty do obrotu');
    const base = this.toPoint(yield, 'punkt bazowy');
    const t = yield;
    if (this.kw(t) !== null) throw new StopSim(`ROTATE z opcją ${t} nie jest obsługiwany`);
    this.xform(sel, { op: 'rotate', axis: 'Z', p: base, angle: this.toNum(t, 'kąt') });
  }
  * c_threeDROTATE() { this.fail('3DROTATE wymaga gizma — w skryptach używaj ROTATE3D'); yield; }
  * c_MOVE() {
    const sel = yield* this.selection('obiekty do przesunięcia');
    const t = yield;
    const k = this.kw(t);
    let d;
    if (k === 'D' || k === 'DISPLACEMENT') d = this.toPoint(yield, 'przesunięcie');
    else {
      const base = this.toPoint(t, 'punkt bazowy');
      const t2 = yield;
      d = t2 === '' ? base : (() => { const q = this.toPoint(t2, 'drugi punkt'); return [q[0] - base[0], q[1] - base[1], q[2] - base[2]]; })();
    }
    this.xform(sel, { op: 'move', d });
  }
  * c_threeDMOVE() { this.fail('3DMOVE używa gizma — w skryptach używaj MOVE'); yield; }
  * c_MIRROR3D() {
    const sel = yield* this.selection('obiekty do lustra');
    const t = yield;
    const k = this.kw(t);
    if (!(k === 'XY' || k === 'YZ' || k === 'ZX')) throw new StopSim(`MIRROR3D: obsługiwane są płaszczyzny "_XY", "_YZ", "_ZX" (otrzymano ${show(t)})`);
    const t2 = yield;
    const p = t2 === '' ? [0, 0, 0] : this.toPoint(t2, 'punkt na płaszczyźnie lustra');
    const t3 = yield;
    const k3 = this.kw(t3);
    if (t3 !== '' && !['Y', 'YES', 'N', 'NO'].includes(k3)) this.fail(`MIRROR3D: oczekiwano "_N" albo "_Y", otrzymano ${show(t3)}`);
    const del = k3 === 'Y' || k3 === 'YES';
    const ax = { YZ: 0, ZX: 1, XY: 2 }[k];
    for (const en of sel) {
      const e = this.getEnt(en, 'solid');
      this.addSolid({ op: 'mcopy', src: e.data.mid, plane: k, at: p[ax] });
      if (del) { this.pushOp({ op: 'erase', id: e.data.mid }); this.kill(en.id, 'MIRROR3D'); }
    }
  }
  * c_ERASE() {
    const sel = yield* this.selection('obiekty do usunięcia');
    for (const en of sel) {
      const e = this.getEnt(en, null);
      if (e.kind === 'solid') this.pushOp({ op: 'erase', id: e.data.mid });
      this.kill(en.id, 'ERASE');
    }
  }

  /* ---- boole ---- */
  * c_UNION() {
    const sel = yield* this.selection('bryły do sumy');
    const ids = [...new Set(sel.map(e => e.id))];
    if (ids.length < 2) { this.warn('UNION z mniej niż 2 bryłami — nic nie robi'); return; }
    const ents = ids.map(i => this.getEnt(new Ename(i), 'solid'));
    this.pushOp({ op: 'union', id: ents[0].data.mid, tools: ents.slice(1).map(e => e.data.mid) });
    ids.slice(1).forEach(i => this.kill(i, `UNION (linia ${this.curLine})`));
  }
  * c_SUBTRACT() {
    const src = yield* this.selection('bryły, od których odejmujemy');
    const tools = yield* this.selection('bryły odejmowane');
    const sids = [...new Set(src.map(e => e.id))];
    const tids = [...new Set(tools.map(e => e.id))];
    const both = sids.filter(i => tids.includes(i));
    if (both.length) this.fail(`ten sam obiekt w obu zbiorach SUBTRACT: ${both.map(i => this.label(i)).join(', ')}`);
    const sents = sids.map(i => this.getEnt(new Ename(i), 'solid'));
    const tents = tids.map(i => this.getEnt(new Ename(i), 'solid'));
    if (sents.length > 1) {
      this.pushOp({ op: 'union', id: sents[0].data.mid, tools: sents.slice(1).map(e => e.data.mid) });
      sids.slice(1).forEach(i => this.kill(i, `SUBTRACT (linia ${this.curLine})`));
    }
    this.pushOp({ op: 'subtract', id: sents[0].data.mid, tools: tents.map(e => e.data.mid) });
    tids.forEach(i => this.kill(i, `SUBTRACT (linia ${this.curLine})`));
  }
  * c_INTERSECT() {
    const sel = yield* this.selection('bryły do przecięcia');
    const ids = [...new Set(sel.map(e => e.id))];
    if (ids.length < 2) { this.warn('INTERSECT z mniej niż 2 bryłami — nic nie robi'); return; }
    const ents = ids.map(i => this.getEnt(new Ename(i), 'solid'));
    this.pushOp({ op: 'intersect', id: ents[0].data.mid, tools: ents.slice(1).map(e => e.data.mid) });
    ids.slice(1).forEach(i => this.kill(i, `INTERSECT (linia ${this.curLine})`));
  }

  /* ---- polecenia bez geometrii ---- */
  * c_UCS() {
    const t = yield;
    const k = this.kw(t);
    if (t === '' || k === 'W' || k === 'WORLD') return;
    this.fail('UCS inny niż "_W" — skrypt powinien pracować w WCS (oblicz współrzędne zamiast obracać UCS)');
  }
  * c_VPOINT() { yield; }
  * c_dash_VPOINT() { yield; }
  * c_VSCURRENT() { yield; }
  * c_SHADEMODE() { yield; }
  * c_REGEN() { }
  * c_REGENALL() { }
  * c_ZOOM() {
    const t = yield;
    const k = this.kw(t);
    if (k === 'W' || k === 'WINDOW') { yield; yield; return; }
    if (k === 'C' || k === 'CENTER') { yield; yield; return; }
  }
  * c_UNDO() {
    const t = yield;
    const k = this.kw(t);
    if (k === 'C' || k === 'CONTROL') { yield; }
  }
  * c_dash_VIEW() { yield; }
}

/* ---------------- interpreter ---------------- */
class Interp {
  constructor(report) {
    this.r = report;
    this.cad = new Cad(report);
    this.g = new Map([['pi', Math.PI], ['t', true], ['nil', null]]);
    this.steps = 0;
    this.line = 0;
    this.intDivWarned = new Set();
    this.cfuncs = [];
  }

  ev(x) {
    if (++this.steps > MAX_STEPS) throw new LispError('przekroczony limit kroków — nieskończona pętla?', this.line);
    if (x instanceof Sym) return this.g.has(x.n) ? this.g.get(x.n) : null;
    if (x instanceof Quote) return this.quoted(x.expr);
    if (!Array.isArray(x)) return x;
    if (!x.length) return null;
    if (x.line) this.line = x.line;
    const head = x[0];
    if (head instanceof Sym) {
      const sf = SPECIAL[head.n];
      if (sf) return sf.call(this, x);
      const f = this.g.get(head.n);
      if (f instanceof Func) return this.call(f, x.slice(1).map(a => this.ev(a)), x.line);
      const bi = BUILTINS[head.n];
      if (bi) {
        const args = x.slice(1).map(a => this.ev(a));
        this.line = x.line || this.line;
        return bi.apply(this, args);
      }
      if (QUIET.has(head.n) || /^(vla-|vlax-|vl-|vlr-)/.test(head.n)) {
        x.slice(1).forEach(a => this.ev(a));
        return null;
      }
      throw new LispError(`nieznana funkcja (${head.n} ...) — literówka albo brak defun przed użyciem`, x.line);
    }
    if (Array.isArray(head) && head[0] instanceof Sym && head[0].n === 'lambda') {
      return this.call(this.makeLambda(head), x.slice(1).map(a => this.ev(a)), x.line);
    }
    throw new LispError(`niepoprawne wywołanie: ${show(head)} nie jest funkcją`, x.line);
  }
  quoted(e) {
    if (Array.isArray(e)) return e.map(a => this.quoted(a));
    if (e instanceof Quote) return [new Sym('quote'), this.quoted(e.expr)];
    if (e instanceof Sym && e.n === 'nil') return null;
    return e;
  }
  call(f, args, line) {
    if (args.length !== f.params.length) throw new LispError(`funkcja ${f.name} oczekuje ${f.params.length} argumentów, podano ${args.length}`, line);
    const saved = new Map();
    for (const nm of f.params.concat(f.locals)) saved.set(nm, this.g.has(nm) ? this.g.get(nm) : undefined);
    f.params.forEach((p, i) => this.g.set(p, args[i]));
    f.locals.forEach(l => this.g.set(l, null));
    try {
      let res = null;
      for (const b of f.body) res = this.ev(b);
      return res;
    } finally {
      for (const [k, v] of saved) { if (v === undefined) this.g.delete(k); else this.g.set(k, v); }
    }
  }
  makeLambda(x, name) {
    const params = [], locals = [];
    const al = x[1];
    if (!(Array.isArray(al) || (al instanceof Sym && al.n === 'nil'))) throw new LispError(`${name || 'lambda'}: brak listy argumentów`, x.line);
    let tgt = params;
    for (const a of (Array.isArray(al) ? al : [])) {
      if (a instanceof Sym && a.n === '/') { tgt = locals; continue; }
      if (a instanceof Sym) tgt.push(a.n);
    }
    return new Func(name || 'lambda', params, locals, x.slice(2));
  }
  applyFn(f, args) {
    if (f instanceof Func) return this.call(f, args, this.line);
    if (f instanceof Sym) {
      const uf = this.g.get(f.n);
      if (uf instanceof Func) return this.call(uf, args, this.line);
      const bi = BUILTINS[f.n];
      if (bi) return bi.apply(this, args);
    }
    if (Array.isArray(f) && f[0] instanceof Sym && f[0].n === 'lambda') return this.call(this.makeLambda(f), args, this.line);
    throw new LispError(`nie można wywołać ${show(f)}`, this.line);
  }
  num(v, fn) {
    if (!isNum(v)) throw new LispError(`${fn}: zły typ argumentu ${show(v)} (oczekiwano liczby) — zmienna niezainicjowana?`, this.line);
    return nval(v);
  }
}

const QUIET = new Set(['vl-load-com', 'vla-startundomark', 'vla-endundomark', 'vla-get-activedocument', 'vlax-get-acad-object', 'vla-zoomextents', 'vla-regen']);

const SPECIAL = {
  quote(x) { return this.quoted(x[1]); },
  function(x) {
    const a = x[1];
    if (Array.isArray(a) && a[0] instanceof Sym && a[0].n === 'lambda') return this.makeLambda(a);
    if (a instanceof Sym) return this.g.get(a.n) || a;
    return a;
  },
  lambda(x) { return this.makeLambda(x); },
  setq(x) {
    if ((x.length - 1) % 2) throw new LispError('setq z nieparzystą liczbą argumentów', x.line);
    let val = null;
    for (let i = 1; i < x.length; i += 2) {
      const name = x[i];
      if (!(name instanceof Sym)) throw new LispError(`setq: ${show(name)} nie jest nazwą zmiennej`, x.line);
      if (['t', 'pi', 'nil'].includes(name.n)) throw new LispError(`setq: nie wolno nadpisywać ${name.n}`, x.line);
      val = this.ev(x[i + 1]);
      this.g.set(name.n, val);
      if (val instanceof Ename) {
        if (!this.cad.varNames.has(val.id)) this.cad.varNames.set(val.id, new Set());
        this.cad.varNames.get(val.id).add(name.n);
      }
    }
    return val;
  },
  defun(x) {
    const name = x[1];
    if (!(name instanceof Sym)) throw new LispError('defun: brak nazwy funkcji', x.line);
    const f = this.makeLambda([new Sym('lambda')].concat(x.slice(2)), name.n);
    this.g.set(name.n, f);
    if (name.n.startsWith('c:')) this.cfuncs.push(name.n);
    return name;
  },
  'defun-q'(x) { return SPECIAL.defun.call(this, x); },
  if(x) {
    if (x.length < 3 || x.length > 4) throw new LispError('if przyjmuje 2 lub 3 argumenty (użyj progn dla wielu wyrażeń)', x.line);
    if (truthy(this.ev(x[1]))) return this.ev(x[2]);
    return x.length === 4 ? this.ev(x[3]) : null;
  },
  cond(x) {
    for (const clause of x.slice(1)) {
      if (!Array.isArray(clause) || !clause.length) continue;
      const v = this.ev(clause[0]);
      if (truthy(v)) { let res = v; for (const e of clause.slice(1)) res = this.ev(e); return res; }
    }
    return null;
  },
  progn(x) { let res = null; for (const e of x.slice(1)) res = this.ev(e); return res; },
  while(x) { let res = null; while (truthy(this.ev(x[1]))) for (const e of x.slice(2)) res = this.ev(e); return res; },
  repeat(x) {
    const n = this.ev(x[1]);
    if (!(n instanceof LInt)) throw new LispError(`repeat wymaga liczby całkowitej, otrzymał ${show(n)}`, x.line);
    let res = null;
    for (let i = 0; i < n.n; i++) for (const e of x.slice(2)) res = this.ev(e);
    return res;
  },
  foreach(x) {
    const v = x[1].n;
    const lst = this.ev(x[2]) || [];
    const saved = this.g.has(v) ? this.g.get(v) : undefined;
    let res = null;
    for (const item of lst) { this.g.set(v, item); for (const e of x.slice(3)) res = this.ev(e); }
    if (saved === undefined) this.g.delete(v); else this.g.set(v, saved);
    return res;
  },
  and(x) { for (const e of x.slice(1)) if (!truthy(this.ev(e))) return null; return true; },
  or(x) { for (const e of x.slice(1)) if (truthy(this.ev(e))) return true; return null; },
  command(x) { const args = x.slice(1).map(a => this.ev(a)); this.cad.feed(args, x.line); return null; },
  'command-s'(x) { return SPECIAL.command.call(this, x); },
  'vl-cmdf'(x) { SPECIAL.command.call(this, x); return true; },
  'vl-catch-all-apply'(x) { return this.applyFn(this.ev(x[1]), this.ev(x[2]) || []); },
};

function mkNum(v, ints) { return ints ? new LInt(v) : v; }

const BUILTINS = {
  '+'(...a) { const n = a.reduce((s, v) => s + this.num(v, '+'), 0); return mkNum(n, a.every(v => v instanceof LInt)); },
  '-'(...a) {
    const ns = a.map(v => this.num(v, '-'));
    const ints = a.every(v => v instanceof LInt);
    if (!ns.length) return new LInt(0);
    if (ns.length === 1) return mkNum(-ns[0], ints);
    return mkNum(ns.slice(1).reduce((s, v) => s - v, ns[0]), ints);
  },
  '*'(...a) { const n = a.reduce((s, v) => s * this.num(v, '*'), 1); return mkNum(n, a.every(v => v instanceof LInt)); },
  '/'(...a) {
    const ns = a.map(v => this.num(v, '/'));
    if (!ns.length) return new LInt(0);
    const ints = a.every(v => v instanceof LInt);
    let r = ns[0];
    for (const v of ns.slice(1)) {
      if (v === 0) throw new LispError('dzielenie przez zero', this.line);
      if (ints) {
        const q = Math.trunc(r / v);
        if (q * v !== r && !this.intDivWarned.has(this.line)) {
          this.intDivWarned.add(this.line);
          this.r.warn(`dzielenie całkowite (/ ${r} ${v}) = ${q} — użyj liczby rzeczywistej, np. ${v}.0`, this.line);
        }
        r = q;
      } else r = r / v;
    }
    return mkNum(r, ints);
  },
  '1+'(a) { return a instanceof LInt ? new LInt(a.n + 1) : this.num(a, '1+') + 1; },
  '1-'(a) { return a instanceof LInt ? new LInt(a.n - 1) : this.num(a, '1-') - 1; },
  abs(a) { return a instanceof LInt ? new LInt(Math.abs(a.n)) : Math.abs(this.num(a, 'abs')); },
  sqrt(a) { const v = this.num(a, 'sqrt'); if (v < 0) throw new LispError('sqrt z liczby ujemnej', this.line); return Math.sqrt(v); },
  sin(a) { return Math.sin(this.num(a, 'sin')); },
  cos(a) { return Math.cos(this.num(a, 'cos')); },
  atan(a, b) { return b === undefined ? Math.atan(this.num(a, 'atan')) : Math.atan2(this.num(a, 'atan'), this.num(b, 'atan')); },
  expt(a, b) { const v = Math.pow(this.num(a, 'expt'), this.num(b, 'expt')); return mkNum(v, a instanceof LInt && b instanceof LInt && Number.isInteger(v)); },
  exp(a) { return Math.exp(this.num(a, 'exp')); },
  log(a) { return Math.log(this.num(a, 'log')); },
  min(...a) { const v = Math.min(...a.map(x => this.num(x, 'min'))); return mkNum(v, a.every(x => x instanceof LInt)); },
  max(...a) { const v = Math.max(...a.map(x => this.num(x, 'max'))); return mkNum(v, a.every(x => x instanceof LInt)); },
  fix(a) { return new LInt(Math.trunc(this.num(a, 'fix'))); },
  float(a) { return this.num(a, 'float'); },
  rem(a, b) { const v = this.num(a, 'rem') % this.num(b, 'rem'); return mkNum(v, a instanceof LInt && b instanceof LInt); },
  minusp(a) { return this.num(a, 'minusp') < 0 ? true : null; },
  zerop(a) { return this.num(a, 'zerop') === 0 ? true : null; },
  numberp(a) { return isNum(a) ? true : null; },
  '='(...a) { const v = a.map(x => (isNum(x) ? nval(x) : x)); return v.every(x => x === v[0]) ? true : null; },
  '/='(a, b) { return (isNum(a) ? nval(a) : a) !== (isNum(b) ? nval(b) : b) ? true : null; },
  '<'(...a) { const v = a.map(x => this.num(x, '<')); for (let i = 1; i < v.length; i++) if (!(v[i - 1] < v[i])) return null; return true; },
  '>'(...a) { const v = a.map(x => this.num(x, '>')); for (let i = 1; i < v.length; i++) if (!(v[i - 1] > v[i])) return null; return true; },
  '<='(...a) { const v = a.map(x => this.num(x, '<=')); for (let i = 1; i < v.length; i++) if (!(v[i - 1] <= v[i])) return null; return true; },
  '>='(...a) { const v = a.map(x => this.num(x, '>=')); for (let i = 1; i < v.length; i++) if (!(v[i - 1] >= v[i])) return null; return true; },
  eq(a, b) { return a === b || (a instanceof Ename && b instanceof Ename && a.id === b.id) || (isNum(a) && isNum(b) && nval(a) === nval(b)) ? true : null; },
  equal(a, b, fuzz) {
    const f = fuzz === undefined ? 0 : nval(fuzz);
    const eqv = (x, y) => {
      if (isNum(x) && isNum(y)) return Math.abs(nval(x) - nval(y)) <= f;
      if (Array.isArray(x) && Array.isArray(y)) return x.length === y.length && x.every((v, i) => eqv(v, y[i]));
      if (x instanceof Ename && y instanceof Ename) return x.id === y.id;
      if (x instanceof Sym && y instanceof Sym) return x.n === y.n;
      return x === y;
    };
    return eqv(a, b) ? true : null;
  },
  not(a) { return truthy(a) ? null : true; },
  null(a) { return truthy(a) ? null : true; },
  listp(a) { return a === null || Array.isArray(a) ? true : null; },
  atom(a) { return Array.isArray(a) && a.length ? null : true; },
  list(...a) { return a; },
  cons(a, b) { return Array.isArray(b) ? [a].concat(b) : (b === null ? [a] : [a, b]); },
  car(a) { return Array.isArray(a) && a.length ? a[0] : null; },
  cdr(a) { return Array.isArray(a) && a.length > 1 ? a.slice(1) : null; },
  cadr(a) { return Array.isArray(a) && a.length > 1 ? a[1] : null; },
  caddr(a) { return Array.isArray(a) && a.length > 2 ? a[2] : null; },
  cddr(a) { return Array.isArray(a) && a.length > 2 ? a.slice(2) : null; },
  caar(a) { return Array.isArray(a) && Array.isArray(a[0]) ? a[0][0] : null; },
  last(a) { return Array.isArray(a) && a.length ? a[a.length - 1] : null; },
  nth(i, a) { const k = this.num(i, 'nth'); return Array.isArray(a) && k < a.length ? a[k] : null; },
  length(a) { return new LInt(Array.isArray(a) ? a.length : 0); },
  append(...a) { return a.reduce((s, v) => s.concat(v || []), []); },
  reverse(a) { return (a || []).slice().reverse(); },
  assoc(k, a) { for (const it of a || []) if (Array.isArray(it) && BUILTINS.equal.call(this, it[0], k)) return it; return null; },
  member(k, a) { const arr = a || []; for (let i = 0; i < arr.length; i++) if (BUILTINS.equal.call(this, arr[i], k)) return arr.slice(i); return null; },
  mapcar(f, ...lists) {
    const n = Math.min(...lists.map(l => (l || []).length));
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.applyFn(f, lists.map(l => l[i])));
    return out;
  },
  apply(f, args) { return this.applyFn(f, args || []); },
  polar(p, ang, d) {
    const a = this.num(ang, 'polar'), r = this.num(d, 'polar');
    const q = (p || []).map(v => this.num(v, 'polar'));
    return [q[0] + r * Math.cos(a), q[1] + r * Math.sin(a)].concat(q.length > 2 ? [q[2]] : []);
  },
  distance(a, b) { const p = a.map(nval), q = b.map(nval); return Math.hypot(p[0] - q[0], p[1] - q[1], (p[2] || 0) - (q[2] || 0)); },
  angle(a, b) { let t = Math.atan2(nval(b[1]) - nval(a[1]), nval(b[0]) - nval(a[0])); if (t < 0) t += 2 * Math.PI; return t; },
  strcat(...a) { return a.map(v => (typeof v === 'string' ? v : '')).join(''); },
  strcase(s, lower) { return truthy(lower) ? String(s).toLowerCase() : String(s).toUpperCase(); },
  strlen(s) { return new LInt(String(s || '').length); },
  substr(s, start, len) { const st = this.num(start, 'substr') - 1; return len === undefined ? String(s).slice(st) : String(s).substr(st, this.num(len, 'substr')); },
  wcmatch() { return null; },
  rtos(v, mode, prec) { const p = prec === undefined ? 4 : this.num(prec, 'rtos'); return snap(this.num(v, 'rtos')).toFixed(p); },
  itoa(v) { return String(Math.trunc(this.num(v, 'itoa'))); },
  atoi(s) { return new LInt(parseInt(s, 10) || 0); },
  atof(s) { return parseFloat(s) || 0; },
  princ(a) { return a === undefined ? '' : a; },
  prin1(a) { return a === undefined ? '' : a; },
  print(a) { return a === undefined ? '' : a; },
  prompt() { return null; },
  terpri() { return null; },
  alert() { return null; },
  setvar(name, val) { this.cad.sysvars[String(name).toLowerCase()] = val; return val; },
  getvar(name) { const k = String(name).toLowerCase(); return k in this.cad.sysvars ? this.cad.sysvars[k] : null; },
  entlast() { return this.cad.entlast(); },
  entdel(e) { if (e instanceof Ename && this.cad.ents.has(e.id)) this.cad.kill(e.id, 'entdel'); return e; },
  getpoint() { throw new LispError('funkcja interakcyjna getpoint blokuje skrypt — wpisz punkty w kod', this.line); },
  getreal() { throw new LispError('funkcja interakcyjna getreal blokuje skrypt — wpisz wartości w kod', this.line); },
  getint() { throw new LispError('funkcja interakcyjna getint blokuje skrypt', this.line); },
  getdist() { throw new LispError('funkcja interakcyjna getdist blokuje skrypt', this.line); },
  getstring() { throw new LispError('funkcja interakcyjna getstring blokuje skrypt', this.line); },
  getcorner() { throw new LispError('funkcja interakcyjna getcorner blokuje skrypt', this.line); },
  entsel() { throw new LispError('funkcja interakcyjna entsel blokuje skrypt', this.line); },
  ssget() { throw new LispError('ssget wymaga wskazania obiektów — w skryptach używaj zmiennych z (entlast)', this.line); },
};

/* Uruchom skrypt AutoLISP → {model, errors, warnings, info} */
function runLisp(text) {
  const errors = [], warnings = [];
  const report = {
    error(msg, line) { errors.push({ msg, line: line || 0 }); },
    warn(msg, line) { warnings.push({ msg, line: line || 0 }); },
  };
  const it = new Interp(report);
  let forms;
  try {
    forms = lispParse(text);
  } catch (e) {
    report.error('Składnia: ' + e.message, e.line);
    return { model: { ops: [], meta: { name: 'model' } }, errors, warnings, info: { commands: {} } };
  }
  for (const f of forms) {
    try { it.ev(f); } catch (e) {
      if (e instanceof LispError) report.error(e.message, e.line);
      else report.error(String(e && e.message || e), it.line);
      break;
    }
    if (it.cad.broken) break;
  }
  if (!it.cad.ops.length && it.cfuncs.length && !errors.length) {
    const name = it.cfuncs[it.cfuncs.length - 1];
    warnings.push({ msg: `skrypt tylko definiuje polecenie ${name.slice(2).toUpperCase()} — uruchomiono je automatycznie w podglądzie`, line: 0 });
    try { it.call(it.g.get(name), [], 0); } catch (e) { report.error(e.message, e.line); }
  }
  it.cad.finish();
  const mids = new Map();
  for (const [i, e] of it.cad.ents) if (e.kind === 'solid') mids.set(e.data.mid, it.cad.varNames.get(i));
  const ops = it.cad.ops.map(op => {
    const o = Object.assign({}, op);
    if (PRIMS.has(op.op)) {
      const names = mids.get(op.id);
      if (names && names.size === 1) o.orig = [...names][0];
    }
    return o;
  });
  const model = { ops, meta: { name: 'model', source: 'lisp' } };
  if (ops.length && !errors.length) {
    const s = checkStructure(model);
    s.errors.forEach(m => errors.push({ msg: m, line: 0 }));
    s.warnings.forEach(m => warnings.push({ msg: m, line: 0 }));
  }
  return { model, errors, warnings, info: { commands: it.cad.cmdCount, stopped: it.cad.stopped } };
}
