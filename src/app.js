/* ===== app.js : logika aplikacji Rzutnik ===== */
(function () {
  'use strict';
  const E = window.CadEngine;
  const $ = s => document.querySelector(s);
  const app = $('#app');

  const SAMPLE_LISP = `(setvar "CMDECHO" 0)
(setvar "OSMODE" 0)
(setvar "DYNMODE" 0)
(setvar "SOLIDHIST" 1)
(setvar "SHOWHIST" 2)
(command "_.UCS" "_W")
(command "_.BOX" "-50,-50,0" "_L" 100 100 15)
(setq b1 (entlast))
(command "_.CYLINDER" "-50,0,0" 50 15)
(setq b2 (entlast))
(command "_.CYLINDER" "50,0,0" 50 15)
(setq b3 (entlast))
(command "_.UNION" b1 b2 b3 "")
(command "_.CYLINDER" "-50,0,-1" 15 17)
(setq b4 (entlast))
(command "_.CYLINDER" "50,0,-1" 15 17)
(setq b5 (entlast))
(command "_.SUBTRACT" b1 "" b4 b5 "")
(command "_.BOX" "-55,-50,15" "_L" 110 10 65)
(setq b6 (entlast))
(command "_.WEDGE" "-65,-51,2" "_L" 105 12 91)
(setq b7 (entlast))
(command "_.WEDGE" "-40,-51,2" "_L" 105 12 91)
(setq b8 (entlast))
(command "_.ROTATE3D" b8 "" "_Y" "12.5,-45,47.5" 180)
(command "_.SUBTRACT" b6 "" b7 b8 "")
(command "_.BOX" "-55,40,15" "_L" 110 10 65)
(setq b9 (entlast))
(command "_.WEDGE" "-40,39,2" "_L" 105 12 91)
(setq b10 (entlast))
(command "_.ROTATE3D" b10 "" "_Z" "12.5,45,47.5" 180)
(command "_.WEDGE" "-65,39,2" "_L" 105 12 91)
(setq b11 (entlast))
(command "_.ROTATE3D" b11 "" "_X" "-12.5,45,47.5" 180)
(command "_.SUBTRACT" b9 "" b10 b11 "")
(command "_.BOX" "-50,-50,80" "_L" 100 100 45)
(setq b12 (entlast))
(command "_.CYLINDER" "-50,0,80" 50 45)
(setq b13 (entlast))
(command "_.CYLINDER" "50,0,80" 50 45)
(setq b14 (entlast))
(command "_.UNION" b12 b13 b14 "")
(command "_.WEDGE" "-190,-60,88.59459165" "_L" 300 120 42.16225041)
(setq b15 (entlast))
(command "_.ROTATE3D" b15 "" "_Y" "-40,0,109.67571686" 180)
(command "_.SUBTRACT" b12 "" b15 "")
(command "_.BOX" "-50,-40,79" "_L" 100 80 56)
(setq b16 (entlast))
(command "_.CYLINDER" "-50,0,79" 40 56)
(setq b17 (entlast))
(command "_.CYLINDER" "50,0,79" 40 56)
(setq b18 (entlast))
(command "_.UNION" b16 b17 b18 "")
(command "_.BOX" "-50,-25,78" "_L" 100 50 12)
(setq b19 (entlast))
(command "_.CYLINDER" "-50,0,78" 25 12)
(setq b20 (entlast))
(command "_.CYLINDER" "50,0,78" 25 12)
(setq b21 (entlast))
(command "_.BOX" "25,24,78" "_L" 25 17 12)
(setq b22 (entlast))
(command "_.BOX" "-50,-41,78" "_L" 25 17 12)
(setq b23 (entlast))
(command "_.SUBTRACT" b16 "" b19 b20 b21 b22 b23 "")
(command "_.SUBTRACT" b12 "" b16 "")
(command "_.CYLINDER" "-50,0,79" 15 12)
(setq b24 (entlast))
(command "_.CYLINDER" "50,0,79" 15 12)
(setq b25 (entlast))
(command "_.SUBTRACT" b12 "" b24 b25 "")
(command "_.UNION" b1 b6 b9 b12 "")
(command "_.-VPOINT" "-1,-1,1")
(command "_.VSCURRENT" "_C")
(command "_.ZOOM" "_E")
(setvar "CMDECHO" 1)
(princ)
`;

  const SAMPLE_META = {
    name: 'korpus',
    title: 'Korpus z uchami i ukośnymi żebrami',
    summary: 'Przykład wczytany z Twojego działającego skryptu: płyta-fasolka z dwoma otworami, dwie ściany z żebrami w X i górna skośna płyta z kieszenią.',
  };

  const S = {
    target: 'acad', backend: null, engine: '', model: null, source: '', ev: null, lisp: '', py: '', codeOk: false,
    step: 0, images: [], sample: null, limits: null, downloads: null, busy: false, ctl: null, msgs: null,
    lastKey: '', aiAvailable: null, playing: null, nameTouched: false,
  };
  const rdCache = new Map();
  let viewer = null;

  /* ---------------- pomocnicze ---------------- */
  const ICON = {
    err: '<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="6.5"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8"/></svg>',
    warn: '<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 1.8l6.6 12H1.4z" stroke-linejoin="round"/><path d="M8 6.3v3.6M8 11.6v.2"/></svg>',
    ok: '<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 8.5l3.2 3L13 4.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info: '<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="6.5"/><path d="M8 7.2v4.2M8 4.6v.2"/></svg>',
    play: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11l9-5.5z"/></svg>',
    pause: '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="2.5" width="3" height="11"/><rect x="9.5" y="2.5" width="3" height="11"/></svg>',
    prev: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 3L5 8l5 5"/></svg>',
    next: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3l5 5-5 5"/></svg>',
    x: '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const plNum = (v, d) => (isFinite(v) ? v.toLocaleString('pl-PL', { minimumFractionDigits: d || 0, maximumFractionDigits: d === undefined ? 1 : d }) : '—');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const store = {
    get(k) { try { return localStorage.getItem('brylownik:' + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('brylownik:' + k, v); } catch (e) { /* brak dostępu */ } },
  };
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }
  function waitFor(fn, ms) {
    return new Promise((res, rej) => {
      const t0 = Date.now();
      (function poll() {
        const v = fn();
        if (v) return res(v);
        if (Date.now() - t0 > ms) return rej(new Error('timeout'));
        setTimeout(poll, 40);
      })();
    });
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  function currentName() { return E.sanitizeName($('#mname').value || (S.model && S.model.meta.name) || 'model'); }
  function isDark() {
    const t = document.documentElement.getAttribute('data-theme');
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function accentHex() {
    const v = getComputedStyle(app).getPropertyValue('--accent').trim();
    const m = v.match(/^#([0-9a-f]{6})$/i);
    return m ? parseInt(m[1], 16) : 0xB42A22;
  }
  function setStatus(text, kind) {
    const s = $('#status');
    s.textContent = text;
    s.className = kind || '';
  }

  /* ---------------- silnik CSG ---------------- */
  async function initEngine() {
    try {
      await waitFor(() => window.__manifoldFactory || window.__mfDone, 6000);
      const factory = window.__manifoldFactory;
      if (!factory) throw new Error('moduł manifold nie załadował się');
      const b64 = document.getElementById('mf-wasm').textContent.replace(/\s+/g, '');
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const wasm = await withTimeout(factory({ wasmBinary: bin, print: () => {}, printErr: () => {} }), 12000);
      wasm.setup();
      const B = E.ManifoldBackend(wasm);
      const t = B.box([0, 0, 0], [2, 3, 4]);
      if (Math.abs(B.volume(t) - 24) > 1e-9) throw new Error('test objętości');
      B.reset();
      S.backend = B;
      S.engine = 'manifold';
    } catch (e) {
      console.warn('[Rzutnik] manifold niedostępny, używam BSP:', e && e.message);
      S.backend = E.BspBackend();
      S.engine = 'bsp';
    }
    $('#engine').textContent = S.engine === 'manifold' ? 'Manifold' : 'BSP (JS)';
    $('#engine').title = S.engine === 'manifold' ? 'Dokładny silnik brył (WebAssembly) — liczy też części i otwory' : 'Zapasowy silnik BSP w JavaScript';
  }

  function rdFor(G) {
    let rd = rdCache.get(G);
    if (!rd) { rd = E.renderData(S.backend.mesh(G), 32, 20); rdCache.set(G, rd); }
    return rd;
  }

  /* ---------------- ładowanie modelu ---------------- */
  function loadModel(model, source, msgs, opts) {
    opts = opts || {};
    stopPlay();
    if (viewer) viewer.clearCache();
    rdCache.clear();
    if (S.backend) S.backend.reset();
    const m = E.canonicalize(model);
    m.meta = Object.assign({}, model.meta || {});
    if (opts.name) m.meta.name = opts.name;
    m.meta.name = E.sanitizeName(m.meta.name || currentName());
    if (opts.setName !== false && (source === 'ai' || source === 'sample' || !S.nameTouched)) $('#mname').value = m.meta.name;
    S.model = m;
    S.source = source;
    if (viewer) $('#vmsg').hidden = true;
    S.msgs = msgs || { errors: [], warnings: [] };
    const t0 = performance.now();
    S.ev = E.evaluateModel(m, S.backend);
    S.evalMs = performance.now() - t0;
    const struct = E.checkStructure(m);
    S.codeOk = !S.msgs.errors.length && !S.ev.errors.length && !struct.errors.length && S.ev.complete;
    regenCode();
    S.step = S.ev.steps.length;
    renderAll();
    if (viewer) {
      viewer.setGrid(S.ev.bbox);
      viewer.fit(S.ev.bbox || [-50, -50, 0, 50, 50, 50]);
    }
    showStep(S.step);
    saveState();
  }

  /* Pusty stan (pierwsze uruchomienie): bez bryły, z podpowiedzią — przykład wczytuje przycisk „Przykład” */
  const EMPTY_VIEW = '<b>Tu pojawi się bryła 3D</b><br>Dodaj zdjęcie rysunku i kliknij „Generuj skrypt z rysunku”.<br><span class="tiny">Chcesz najpierw zobaczyć działanie? Kliknij „Przykład”.</span>';
  function showEmpty() {
    stopPlay();
    S.model = null; S.ev = null; S.msgs = null; S.lisp = ''; S.py = ''; S.codeOk = false; S.cmp = null; S.prevModel = null; S.source = '';
    if (viewer) {
      viewer.clearCache();
      viewer.setItems([]);
      viewer.setGrid([-60, -40, 0, 60, 40, 60]);
      viewer.fit([-60, -40, 0, 60, 40, 60]);
      const vm = $('#vmsg');
      vm.hidden = false;
      vm.firstElementChild.innerHTML = EMPTY_VIEW;
    }
    showStep(0);
    $('#legend').innerHTML = '';
    renderAll();
    setStatus('Dodaj rysunek', 'ok');
  }

  function regenCode() {
    if (!S.model) return;
    if (S.codeOk) {
      S.lisp = E.genLisp(S.model, { showhist: 1 });
      const mm = Object.assign({}, S.model, { meta: Object.assign({}, S.model.meta, { name: currentName() }) });
      S.py = E.genFusion(mm, S.ev, {});
    } else {
      S.lisp = '';
      S.py = '';
    }
  }

  function loadLisp(text, source) {
    const r = E.runLisp(text);
    const msgs = {
      errors: r.errors.map(e => ({ msg: e.msg, line: e.line, src: 'lisp' })),
      warnings: r.warnings.map(w => ({ msg: w.msg, line: w.line, src: 'lisp' })),
    };
    if (!r.model.ops.length) {
      S.msgs = msgs;
      renderVerify(true);
      toast(msgs.errors.length ? 'Skrypt zawiera błędy — szczegóły w weryfikacji' : 'Skrypt nie tworzy żadnej bryły');
      return false;
    }
    r.model.meta = source === 'sample' ? Object.assign({}, SAMPLE_META) : { name: currentName() };
    loadModel(r.model, source, msgs);
    return !r.errors.length;
  }

  function loadJsonText(text, source) {
    let json;
    try { json = E.extractJson(text); } catch (e) { toast('To nie jest poprawny JSON modelu'); return false; }
    let n;
    try { n = E.normalizeModel(json); } catch (e) { toast('JSON nie zawiera listy operacji "ops"'); return false; }
    loadModel(n.model, source, { errors: n.errors.map(m => ({ msg: m })), warnings: n.warnings.map(m => ({ msg: m })) });
    return true;
  }

  /* ---------------- render: całość ---------------- */
  function renderAll() {
    renderSteps();
    renderCode();
    renderVerify();
    renderCompare();
    const bb = S.ev && S.ev.bbox;
    $('#dims').textContent = bb ? `${plNum(bb[3] - bb[0])} × ${plNum(bb[4] - bb[1])} × ${plNum(bb[5] - bb[2])} mm` : '—';
  }

  const BADGE = { box: 'BOX', wedge: 'WEDGE', cyl: 'CYL', prism: 'EXTR', rotate: 'ROT3D', move: 'MOVE', union: 'UNION', subtract: 'SUBTR', intersect: 'INTER', erase: 'ERASE', fillet: 'FILLET', mcopy: 'MIRR' };
  const BCLS = { box: 'b-prim', wedge: 'b-prim', cyl: 'b-prim', prism: 'b-prim', rotate: 'b-x', move: 'b-x', union: 'b-add', subtract: 'b-sub', intersect: 'b-sub', erase: 'b-sub', fillet: 'b-x', mcopy: 'b-prim' };
  const F = E.fmt;
  function opText(op) {
    const P = p => p.map(F).join(', ');
    const orig = op.orig && op.orig !== op.id ? ` (${op.orig})` : '';
    switch (op.op) {
      case 'box': case 'wedge': return `${op.id}${orig} · ${F(op.l)} × ${F(op.w)} × ${F(op.h)} od ${P(op.p)}`;
      case 'cyl': return `${op.id}${orig} · R${F(op.r)} × ${F(op.h)} od ${P(op.p)}`;
      case 'prism': return `${op.id}${orig} · profil ${op.pts.length} pkt × ${F(op.h)} na Z ${F(op.z)}`;
      case 'rotate': return `${op.id} · oś ${Array.isArray(op.axis) ? '(' + P(op.axis) + ')' : op.axis} ${F(op.angle)}° przez ${P(op.p)}`;
      case 'move': return `${op.id} · o (${P(op.d)})`;
      case 'union': return `${op.id} + ${op.tools.join(', ')}`;
      case 'subtract': return `${op.id} − ${op.tools.join(', ')}`;
      case 'intersect': return `${op.id} ∩ ${op.tools.join(', ')}`;
      case 'erase': return `${op.id}`;
      case 'mcopy': return `${op.id}${orig} · lustro ${op.src} względem ${op.plane === 'ZX' ? 'XZ' : op.plane} w ${'XYZ'[{ YZ: 0, ZX: 1, XY: 2 }[op.plane]]} = ${F(op.at)}`;
      case 'fillet': return `${op.id} · R${F(op.r)} krawędź ∥${op.axis} w (${op.e.map(F).join(', ')}), ${F(op.from)}…${F(op.to)}, ${op.kind === 'concave' ? 'wewn.' : 'zewn.'}`;
    }
    return op.op;
  }

  function renderSteps() {
    const ul = $('#steps');
    ul.textContent = '';
    if (!S.model) { $('#steps-count').textContent = ''; ul.innerHTML = '<li class="empty">Kroki budowy pojawią się po zbudowaniu modelu.</li>'; return; }
    const wOps = new Set(S.ev.warnings.map(w => w.op));
    const eOps = new Set(S.ev.errors.map(e => e.op));
    const frag = document.createDocumentFragment();
    S.model.ops.forEach((op, i) => {
      const li = document.createElement('li');
      li.dataset.i = String(i + 1);
      if (eOps.has(i)) li.classList.add('e'); else if (wOps.has(i)) li.classList.add('w');
      li.innerHTML = `<span class="n">${i + 1}</span><span class="badge ${BCLS[op.op]}">${BADGE[op.op]}</span><span class="d">${esc(opText(op))}${op.note ? ` <em>— ${esc(op.note)}</em>` : ''}</span>`;
      li.title = (op.note ? op.note + '\n' : '') + E.opLabel(op);
      frag.appendChild(li);
    });
    ul.appendChild(frag);
    $('#steps-count').textContent = `${S.model.ops.length} operacji`;
  }

  function markSteps() {
    const lis = $('#steps').children;
    for (let i = 0; i < lis.length; i++) {
      lis[i].classList.toggle('cur', i === S.step - 1);
      lis[i].classList.toggle('future', i >= S.step);
    }
    const cur = lis[S.step - 1];
    if (cur) {
      const box = $('#steps');
      const top = cur.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - cur.offsetHeight) box.scrollTop = top - box.clientHeight / 2;
    }
  }

  function showStep(k) {
    if (!S.ev || !S.ev.steps.length) {
      $('#slider').max = '1'; $('#slider').value = '1';
      $('#step-n').textContent = '—';
      $('#step-t').textContent = 'brak kroków';
      if (viewer) viewer.setItems([]);
      return;
    }
    const N = S.ev.steps.length;
    k = clamp(k | 0, 1, N);
    S.step = k;
    const st = S.ev.steps[k - 1];
    const op = S.model.ops[st.i];
    const last = k === N;
    if (viewer) {
      const items = [];
      for (const b of st.alive) items.push({ rd: rdFor(b.G), role: !last && st.hl.ids.includes(b.id) ? 'hl' : 'body' });
      if (!last) {
        const sub = st.hl.kind === 'subtract' || st.hl.kind === 'intersect' || st.hl.kind === 'erase';
        for (const g of st.hl.ghosts) items.push({ rd: rdFor(g.G), role: sub ? 'sub' : 'add' });
      }
      viewer.setItems(items);
    }
    const sl = $('#slider');
    sl.max = String(N);
    sl.value = String(k);
    $('#step-n').textContent = `Krok ${k}/${N}${last ? ' · wynik' : ''}`;
    $('#step-t').textContent = `${BADGE[op.op]} ${opText(op)}${op.note ? ' — ' + op.note : ''}`;
    $('#legend').innerHTML = last ? '' : legendFor(st.hl.kind);
    markSteps();
  }
  function legendFor(kind) {
    const a = '<span style="color:#C98A12"><i style="background:#F2A93B"></i>bieżąca bryła</span>';
    if (kind === 'fillet') return a + '<span style="color:#E0453B"><i></i>narzędzie zaokrąglenia</span>';
    if (kind === 'subtract' || kind === 'intersect') return a + '<span style="color:#E0453B"><i></i>narzędzie odejmowane</span>';
    if (kind === 'union') return a + '<span style="color:#2F9A5C"><i></i>dołączana bryła</span>';
    return a;
  }

  /* ---------------- kod ---------------- */
  function hl(code, lang) {
    const lines = code.replace(/\n$/, '').split('\n');
    const rx = lang === 'lisp'
      ? /("(?:[^"\\]|\\.)*")|(-?\b\d+(?:\.\d+)?\b)|\b(command|setq|setvar|entlast|princ|defun|if|progn|repeat|foreach|list)\b|([()])/g
      : /(#.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|\b(import|def|return|if|else|elif|for|in|try|except|not|None|True|False|and|or|pass|is|lambda)\b|(\b\d+(?:\.\d+)?\b)|\b([A-Za-z_]\w*)(?=\()/g;
    return lines.map(line => {
      let out = '', last = 0, m;
      rx.lastIndex = 0;
      while ((m = rx.exec(line))) {
        out += esc(line.slice(last, m.index));
        const t = m[0];
        let cls;
        if (lang === 'lisp') {
          if (m[1]) cls = /^"_\./.test(t) ? 't-cmd' : 't-str';
          else if (m[2]) cls = 't-num';
          else if (m[3]) cls = 't-kw';
          else cls = 't-p';
        } else {
          if (m[1]) cls = 't-com';
          else if (m[2]) cls = 't-str';
          else if (m[3]) cls = 't-kw';
          else if (m[4]) cls = 't-num';
          else cls = 't-fn';
        }
        out += `<span class="${cls}">${esc(t)}</span>`;
        last = m.index + t.length;
        if (t.length === 0) rx.lastIndex++;
      }
      out += esc(line.slice(last));
      return `<span class="l">${out || ' '}</span>`;
    }).join('');
  }

  function renderCode() {
    const name = currentName();
    const acad = S.target === 'acad';
    $('#fname').textContent = acad ? `${name}.lsp` : `${name}.py`;
    const pre = $('#code');
    $('#code-lines').parentElement.hidden = !S.model;
    if (!S.model) {
      pre.innerHTML = '';
      $('#code').hidden = true;
      $('#code-blocked').hidden = false;
      $('#code-blocked').innerHTML = 'Tu pojawi się gotowy skrypt AutoLISP albo Fusion (Python).<br>Dodaj zdjęcie rysunku i kliknij <b>Generuj skrypt z rysunku</b>.';
      ['#copy', '#dl', '#pdf'].forEach(q => { $(q).disabled = true; });
      $('#code-lines').textContent = '';
      return;
    }
    if (!S.codeOk) {
      pre.innerHTML = '';
      $('#code-blocked').hidden = false;
      $('#code-blocked').innerHTML = 'Kod pojawi się, gdy model przeliczy się bez błędów.<br>Szczegóły w sekcji <b>Weryfikacja</b>.';
      $('#code').hidden = true;
    } else {
      $('#code-blocked').hidden = true;
      $('#code').hidden = false;
      pre.innerHTML = hl(acad ? S.lisp : S.py, acad ? 'lisp' : 'py');
    }
    $('#copy').disabled = !S.codeOk;
    $('#dl').disabled = !S.codeOk;
    $('#pdf').disabled = !S.codeOk || !(S.ev && S.ev.bbox) || !viewer;
    $('#code-lines').textContent = S.codeOk ? `${(acad ? S.lisp : S.py).split('\n').length - 1} linii` : '';
  }

  /* ---------------- weryfikacja ---------------- */
  function compareExpected() {
    const out = [];
    const exp = S.model && S.model.meta && S.model.meta.expected;
    if (!exp || !S.ev || !S.ev.complete) return out;
    if (exp.volume && S.ev.volume > 0) {
      const d = (S.ev.volume - exp.volume) / exp.volume;
      const pct = plNum(Math.abs(d) * 100, 2);
      if (Math.abs(d) <= 0.005) out.push({ k: 'ok', msg: `Objętość zgodna z obliczeniem ze wzorów (Δ ${pct}%).` });
      else if (Math.abs(d) <= 0.03) out.push({ k: 'warn', msg: `Objętość różni się o ${pct}% od obliczenia ze wzorów (${plNum(exp.volume)} mm³) — sprawdź wymiary.` });
      else out.push({ k: 'err', mis: true, msg: `Objętość różni się o ${pct}% od obliczenia ze wzorów (${plNum(exp.volume)} mm³) — sprawdź odczyt wymiarów lub popraw model.` });
    }
    if (exp.bbox && S.ev.bbox) {
      const md = Math.max(...exp.bbox.map((v, i) => Math.abs(v - S.ev.bbox[i])));
      if (md <= 0.1) out.push({ k: 'ok', msg: 'Gabaryt zgodny z oczekiwanym.' });
      else out.push({ k: md <= 1 ? 'warn' : 'err', mis: true, msg: `Gabaryt różni się do ${plNum(md, 2)} mm od oczekiwanego [${exp.bbox.map(F).join(', ')}].` });
    }
    return out;
  }

  function problemsList() {
    const out = [];
    if (S.msgs) {
      S.msgs.errors.forEach(e => out.push('BŁĄD: ' + e.msg));
      S.msgs.warnings.forEach(w => out.push('UWAGA: ' + w.msg));
    }
    if (S.ev) {
      S.ev.errors.forEach(e => out.push('BŁĄD: ' + e.msg));
      S.ev.warnings.forEach(w => out.push('UWAGA: ' + w.msg));
      if (S.ev.complete && S.ev.bbox) out.push(`Bryła policzona z operacji: objętość ${E.fmt(Math.round(S.ev.volume * 10) / 10)} mm3, gabaryt [${S.ev.bbox.map(v => E.fmt(Math.round(v * 1000) / 1000)).join(', ')}]` + (S.ev.lumps !== null ? `, części ${S.ev.lumps}, otwory przelotowe ${S.ev.genus}` : ''));
    }
    compareExpected().filter(c => c.k !== 'ok').forEach(c => out.push('NIEZGODNOŚĆ: ' + c.msg));
    return out;
  }

  function renderVerify(onlyMsgs) {
    if (!S.model) {
      $('#stats').innerHTML = '';
      $('#msgs').innerHTML = `<li class="info">${ICON.info}<span>Weryfikacja pojawi się po zbudowaniu modelu: objętość, gabaryt i kontrola każdego kroku.</span></li>`;
      $('#ver-pill').innerHTML = '';
      S.verdict = '';
      renderDesc();
      renderRefine();
      return;
    }
    const ev = S.ev;
    const stats = $('#stats');
    if (!onlyMsgs && ev) {
      const bb = ev.bbox;
      const cells = [
        ['Objętość', ev.complete ? `${plNum(ev.volume)} <small>mm³</small>` : '—'],
        ['Gabaryt X×Y×Z', bb ? `${plNum(bb[3] - bb[0])}×${plNum(bb[4] - bb[1])}×${plNum(bb[5] - bb[2])}` : '—'],
        ['Kroki', `${ev.steps.length}<small>/${S.model.ops.length}</small>`],
        ['Bryły', `${ev.finals.length}` + (ev.lumps !== null ? ` <small>(${ev.lumps} cz.)</small>` : '')],
        ['Otwory przelotowe', ev.genus !== null ? String(ev.genus) : '<small>n/d</small>'],
        ['Obliczenia', `${plNum(S.evalMs, 0)} <small>ms</small>`],
      ];
      stats.innerHTML = cells.map(([k, v]) => `<div class="stat"><div class="lbl">${k}</div><div class="v">${v}</div></div>`).join('');
    }
    const items = [];
    const lineRef = m => (m.line ? `linia ${m.line}: ` : '');
    if (S.msgs) {
      S.msgs.errors.forEach(e => items.push({ k: 'err', msg: lineRef(e) + e.msg }));
      S.msgs.warnings.forEach(w => items.push({ k: 'warn', msg: lineRef(w) + w.msg }));
    }
    if (ev && !onlyMsgs) {
      ev.errors.forEach(e => items.push({ k: 'err', msg: e.msg, op: e.op }));
      ev.warnings.forEach(w => items.push({ k: 'warn', msg: w.msg, op: w.op }));
      compareExpected().forEach(c => items.push(c));
      if (S.codeOk && !items.some(i => i.k === 'err' || i.k === 'warn')) items.push({ k: 'ok', msg: 'Każdy krok przeliczony bez błędów; kod AutoLISP i Fusion opisuje tę samą bryłę.' });
      if (S.engine === 'bsp') items.push({ k: 'info', msg: 'Silnik zapasowy BSP — liczba części i otworów nie jest liczona.' });
    }
    const errN = items.filter(i => i.k === 'err' && !i.mis).length;
    const chkN = items.filter(i => i.mis || i.k === 'warn').length;
    $('#ver-pill').innerHTML = errN ? `<span class="pill err">${errN} ${errN === 1 ? 'błąd' : errN < 5 ? 'błędy' : 'błędów'}</span>`
      : chkN ? `<span class="pill warn">Do sprawdzenia: ${chkN}</span>` : '<span class="pill ok">Zgodne</span>';
    S.verdict = errN ? 'err' : chkN ? 'check' : 'ok';
    if (!S.busy && !onlyMsgs) {
      if (errN) setStatus('Błędy w modelu', 'err');
      else if (chkN) setStatus('Do sprawdzenia', 'busy');
      else setStatus('Gotowy', 'ok');
    }
    $('#msgs').innerHTML = items.map((it, idx) => `<li class="${it.k}" data-idx="${idx}">${ICON[it.k]}<span>${it.op !== undefined ? `<a href="#" data-op="${it.op}">krok ${it.op + 1}</a> · ` : ''}${esc(it.msg.replace(/^krok \d+ \([^)]*\): /, ''))}</span></li>`).join('');
    renderDesc();
    renderRefine();
  }

  function renderDesc() {
    const d = $('#desc');
    if (!S.model) { d.innerHTML = ''; d.hidden = true; return; }
    const m = S.model.meta || {};
    const parts = [];
    const src = { ai: 'Model z analizy rysunku przez Claude', sample: 'Przykład', lisp: 'Zaimportowany skrypt AutoLISP', edit: 'Kod edytowany ręcznie', json: 'Model z pliku JSON', restore: 'Ostatnio otwarty model' }[S.source] || '';
    parts.push(`<div class="row" style="justify-content:space-between"><span class="sect" style="margin:0">${esc(src)}</span>${m.confidence ? `<span class="pill ${/wysok/i.test(m.confidence) ? 'ok' : /nisk/i.test(m.confidence) ? 'err' : 'warn'}">pewność: ${esc(m.confidence)}</span>` : ''}</div>`);
    if (m.title) parts.push(`<h3>${esc(m.title)}</h3>`);
    if (m.summary) parts.push(`<p>${esc(m.summary)}</p>`);
    if (S.source === 'lisp' || S.source === 'edit') parts.push('<p class="small">Kod w panelu „Skrypt” został przepisany do jednolitego stylu (bez komentarzy, polecenia z prefiksem <code>_.</code>), a bryła i skrypt Fusion wynikają z tych samych operacji.</p>');
    if (m.dims && m.dims.length) {
      const unsure = m.dims.filter(d => !d.sure).length;
      parts.push(`<div class="sect">Odczytane wymiary — sprawdź z rysunkiem${unsure ? ` <span class="pill err">${unsure} niepewne</span>` : ''}</div>
        <p class="tiny">Tak Claude zrozumiał każdy wymiar. Jeśli coś się nie zgadza, wpisz poprawkę w wierszu i kliknij „Popraw według wymiarów”.</p>
        <div class="dimtab-wrap"><table class="dimtab"><thead><tr><th>Wymiar</th><th>Oś</th><th>Co oznacza</th><th>Poprawka</th></tr></thead><tbody>${m.dims.map((d, i) => `<tr class="${d.sure ? '' : 'unsure'}"><td class="v">${esc(d.value)}</td><td>${esc(d.axis || '—')}</td><td>${esc(d.meaning)}${d.sure ? '' : ' <b class="u">?</b>'}</td><td><input type="text" class="dim-fix" data-i="${i}" placeholder="np. to grubość ściany" aria-label="Poprawka wymiaru ${esc(d.value)}"></td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm primary" id="dims-fix" type="button"${S.aiAvailable && S.images.length ? '' : ' disabled'}>Popraw według wymiarów</button><span class="tiny">Poprawki trafią do Claude razem z rysunkiem.</span></div>`);
    }
    if (m.assumptions && m.assumptions.length) parts.push(`<div class="sect">Założenia</div><ul>${m.assumptions.map(a => `<li>${esc(a)}</li>`).join('')}</ul>`);
    if (m.features && m.features.length) parts.push(`<div class="sect">Cechy</div><ul>${m.features.map(f => `<li>${esc(typeof f === 'string' ? f : [f.feature, f.where].filter(Boolean).join(' — '))}</li>`).join('')}</ul>`);
    d.innerHTML = parts.join('');
    d.hidden = false;
    const fx = $('#dims-fix');
    if (fx) fx.onclick = () => {
      const lines = [...d.querySelectorAll('.dim-fix')].filter(x => x.value.trim()).map(x => {
        const dd = m.dims[+x.dataset.i];
        return `Wymiar ${dd.value} (odczytany jako: ${dd.meaning}${dd.axis ? ', oś ' + dd.axis : ''}) — POPRAWKA: ${x.value.trim()}`;
      });
      if (!lines.length) { toast('Wpisz poprawkę przy co najmniej jednym wymiarze'); return; }
      $('#refine-notes').value = (lines.join('\n') + ($('#refine-notes').value.trim() ? '\n' + $('#refine-notes').value.trim() : ''));
      refine();
    };
  }

  function renderRefine() {
    const box = $('#refine');
    const can = S.aiAvailable && S.images.length && S.model;
    box.hidden = !can;
    if (!can) return;
    $('#cmp-go').disabled = !!S.busy || !S.codeOk || !viewer;
    const probs = problemsList().filter(p => !/^Bryła policzona/.test(p));
    $('#refine-hint').textContent = probs.length
      ? `Claude dostanie rysunek, obecny model i ${probs.length} ${probs.length === 1 ? 'wykryty problem' : 'wykryte problemy'}.`
      : 'Claude dostanie rysunek i obecny model. Opisz, co jest nie tak (np. „otwory mają Ø20”).';
  }

  /* ---------------- obrazy ---------------- */
  async function addFiles(list) {
    const files = [...list].filter(f => f && ((f.type && f.type.startsWith('image/')) || /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(f.name || '')));
    if (!files.length) { toast('Dodaj plik graficzny (JPG, PNG, WebP)'); return; }
    for (const f of files) {
      if (S.limits && S.limits.images && S.images.length >= S.limits.images.maxCount) { toast(`Maksymalnie ${S.limits.images.maxCount} obrazów`); break; }
      let bmp;
      try { bmp = await createImageBitmap(f); } catch (e) {
        toast(/hei[cf]/i.test((f.type || '') + f.name) ? 'Zdjęcie HEIC nie daje się odczytać — zrób zrzut ekranu zdjęcia albo ustaw w aparacie format JPG' : `Nie można odczytać obrazu ${f.name}`);
        continue;
      }
      S.images.push({ file: f, url: URL.createObjectURL(f), w: bmp.width, h: bmp.height, name: f.name || 'obraz', bmp });
    }
    renderThumbs();
    renderRefine();
  }
  function renderThumbs() {
    const t = $('#thumbs');
    t.innerHTML = '';
    S.images.forEach((im, i) => {
      const d = document.createElement('div');
      d.className = 'thumb';
      d.innerHTML = `<img alt="Rysunek ${i + 1}" src="${im.url}"><button type="button" class="rm" aria-label="Usuń obraz ${i + 1}">${ICON.x}</button><button type="button" class="fixb" title="Usuń perspektywę i przytnij do arkusza">Prostuj</button>${im.orig ? '<span class="tag">wyprostowane</span>' : ''}<span class="meta">${im.w}×${im.h}</span>`;
      d.querySelector('.rm').onclick = () => {
        URL.revokeObjectURL(im.url);
        if (im.orig) URL.revokeObjectURL(im.orig.url);
        S.images.splice(i, 1);
        renderThumbs();
        renderRefine();
      };
      d.querySelector('.fixb').onclick = () => openRectify(i);
      t.appendChild(d);
    });
    t.hidden = !S.images.length;
    $('#ov-btn').hidden = !S.images.length;
    if (!S.images.length) { $('#overlay').hidden = true; $('#ov-ctl').hidden = true; $('#ov-btn').setAttribute('aria-pressed', 'false'); }
    else if (!$('#overlay').hidden) $('#overlay').src = S.images[0].url;
    goLabel();
  }

  function goLabel() {
    $('#go').textContent = S.images.length ? 'Generuj skrypt z rysunku' : 'Dodaj rysunek, aby wygenerować skrypt';
  }

  /* ---------------- prostowanie zdjęcia (perspektywa, kadr) ---------------- */
  const RX = { i: -1, im: null, pts: null, k: 1, drag: -1, cssW: 0, cssH: 0 };
  function insetCorners(im) {
    const mx = im.w * 0.03, my = im.h * 0.03;
    return [[mx, my], [im.w - mx, my], [im.w - mx, im.h - my], [mx, im.h - my]];
  }
  function autoCorners(im) {
    const k = Math.min(1, 640 / Math.max(im.w, im.h));
    const w = Math.max(8, Math.round(im.w * k)), h = Math.max(8, Math.round(im.h * k));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(im.bmp, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const g = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
    const q = E.detectSheet(g, w, h);
    return q ? q.map(p => [p[0] * im.w / w, p[1] * im.h / h]) : null;
  }
  function openRectify(i) {
    const cur = S.images[i];
    if (!cur) return;
    const base = cur.orig || cur;
    RX.i = i;
    RX.im = base;
    RX.pts = cur.orig && cur.corners ? cur.corners.map(p => p.slice()) : (autoCorners(base) || insetCorners(base));
    $('#rect-orig').hidden = !cur.orig;
    $('#rect').hidden = false;
    layoutRectify();
    $('#rect-ok').focus();
  }
  function closeRectify() { $('#rect').hidden = true; RX.im = null; RX.drag = -1; }
  function layoutRectify() {
    const im = RX.im;
    if (!im) return;
    const cv = $('#rect-cv');
    const maxW = Math.min(950, window.innerWidth - 60), maxH = Math.max(220, window.innerHeight - 300);
    const k = Math.min(maxW / im.w, maxH / im.h);
    RX.k = k;
    RX.cssW = Math.round(im.w * k); RX.cssH = Math.round(im.h * k);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(RX.cssW * dpr); cv.height = Math.round(RX.cssH * dpr);
    cv.style.width = RX.cssW + 'px'; cv.style.height = RX.cssH + 'px';
    drawRectify();
  }
  function drawRectify() {
    const im = RX.im, cv = $('#rect-cv');
    if (!im) return;
    const c = cv.getContext('2d');
    const sx = cv.width / im.w;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(im.bmp, 0, 0, cv.width, cv.height);
    const P = RX.pts.map(p => [p[0] * sx, p[1] * sx]);
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.beginPath();
    c.rect(0, 0, cv.width, cv.height);
    c.moveTo(P[0][0], P[0][1]); for (let q = 3; q >= 1; q--) c.lineTo(P[q][0], P[q][1]); c.closePath();
    c.fill('evenodd');
    const acc = '#' + accentHex().toString(16).padStart(6, '0');
    c.strokeStyle = acc; c.lineWidth = 2 * (cv.width / RX.cssW);
    c.beginPath(); P.forEach((p, q) => (q ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.stroke();
    const r = 9 * (cv.width / RX.cssW);
    P.forEach((p, q) => {
      c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2);
      c.fillStyle = q === RX.drag ? acc : 'rgba(255,255,255,0.92)'; c.fill();
      c.lineWidth = 2 * (cv.width / RX.cssW); c.strokeStyle = acc; c.stroke();
      c.fillStyle = q === RX.drag ? '#fff' : '#111'; c.font = `700 ${Math.round(r * 1.1)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(q + 1), p[0], p[1] + 0.5);
    });
  }
  function rectPointer(ev) {
    const r = $('#rect-cv').getBoundingClientRect();
    return [(ev.clientX - r.left) / RX.k, (ev.clientY - r.top) / RX.k];
  }
  async function applyRectify() {
    const base = RX.im, q = RX.pts, idx = RX.i;
    if (!base || !q) return;
    if (!E.quadConvex(q) || Math.abs(E.quadArea(q)) < 0.01 * base.w * base.h) { toast('Narożniki muszą tworzyć wypukły czworokąt'); return; }
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let ow = Math.max(d(q[0], q[1]), d(q[3], q[2])), oh = Math.max(d(q[0], q[3]), d(q[1], q[2]));
    const ratio = { 'a-l': Math.SQRT2, 'a-p': Math.SQRT1_2, '16-9': 16 / 9, '16-10': 1.6 }[$('#rect-ar').value] || E.quadAspect(q, base.w, base.h);
    if (ratio) { const ar = ow * oh; ow = Math.sqrt(ar * ratio); oh = ow / ratio; }
    const kk = Math.min(1, 3200 / Math.max(ow, oh));
    ow = Math.max(16, Math.round(ow * kk)); oh = Math.max(16, Math.round(oh * kk));
    $('#rect-ok').disabled = true;
    toast('Prostuję zdjęcie…');
    await new Promise(r => setTimeout(r, 30));
    try {
      const sk = Math.min(1, 4096 / Math.max(base.w, base.h));
      const sw = Math.round(base.w * sk), sh = Math.round(base.h * sk);
      const sc = document.createElement('canvas');
      sc.width = sw; sc.height = sh;
      const sctx = sc.getContext('2d');
      sctx.drawImage(base.bmp, 0, 0, sw, sh);
      const src = sctx.getImageData(0, 0, sw, sh).data;
      const Hd2s = E.homography([[0, 0], [ow, 0], [ow, oh], [0, oh]], q.map(p => [p[0] * sk, p[1] * sk]));
      if (!Hd2s) throw new Error('homografia');
      const out = E.warpImage(src, sw, sh, Hd2s, ow, oh);
      if ($('#rect-gray').checked) E.enhanceGray(out);
      const oc = document.createElement('canvas');
      oc.width = ow; oc.height = oh;
      oc.getContext('2d').putImageData(new ImageData(out, ow, oh), 0, 0);
      const blob = await canvasBlob(oc, 'image/jpeg', 0.93);
      const bmp = await createImageBitmap(blob);
      const name = String(base.name || 'rysunek').replace(/\.[^.]+$/, '') + '_prosty.jpg';
      const cur = S.images[idx];
      if (cur && cur.orig) URL.revokeObjectURL(cur.url);
      S.images[idx] = { file: new File([blob], name, { type: 'image/jpeg' }), url: URL.createObjectURL(blob), w: ow, h: oh, name, bmp, orig: base, corners: q.map(p => p.slice()) };
      closeRectify();
      renderThumbs();
      toast(`Wyprostowano (${ow}×${oh}) — analiza użyje nowej wersji`);
    } catch (e) {
      toast('Nie udało się wyprostować zdjęcia');
    } finally { $('#rect-ok').disabled = false; }
  }
  function bindRectify() {
    $('#rect-x').innerHTML = ICON.x;
    const cv = $('#rect-cv');
    cv.addEventListener('pointerdown', ev => {
      if (!RX.im) return;
      const p = rectPointer(ev);
      let best = -1, bd = (ev.pointerType === 'touch' ? 44 : 30) / RX.k;
      RX.pts.forEach((q, i) => { const dd = Math.hypot(q[0] - p[0], q[1] - p[1]); if (dd < bd) { bd = dd; best = i; } });
      if (best < 0) return;
      RX.drag = best;
      cv.setPointerCapture(ev.pointerId);
      ev.preventDefault();
      drawRectify();
    });
    cv.addEventListener('pointermove', ev => {
      if (RX.drag < 0 || !RX.im) return;
      const p = rectPointer(ev);
      RX.pts[RX.drag] = [clamp(p[0], 0, RX.im.w), clamp(p[1], 0, RX.im.h)];
      drawRectify();
    });
    const up = () => { if (RX.drag >= 0) { RX.drag = -1; drawRectify(); } };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    $('#rect-auto').onclick = () => { const q = autoCorners(RX.im); if (q) { RX.pts = q; drawRectify(); toast('Wykryto arkusz — popraw narożniki, jeśli trzeba'); } else toast('Nie wykryto jasnego arkusza — ustaw narożniki ręcznie'); };
    $('#rect-reset').onclick = () => { RX.pts = insetCorners(RX.im); drawRectify(); };
    $('#rect-orig').onclick = () => {
      const cur = S.images[RX.i];
      if (cur && cur.orig) { URL.revokeObjectURL(cur.url); S.images[RX.i] = cur.orig; }
      closeRectify();
      renderThumbs();
      toast('Przywrócono oryginalne zdjęcie');
    };
    $('#rect-ok').onclick = applyRectify;
    $('#rect-cancel').onclick = closeRectify;
    $('#rect-x').onclick = closeRectify;
    $('#rect').addEventListener('keydown', ev => { if (ev.key === 'Escape') closeRectify(); });
    $('#rect').addEventListener('click', ev => { if (ev.target === $('#rect')) closeRectify(); });
    window.addEventListener('resize', () => { if (!$('#rect').hidden) layoutRectify(); });
  }

  function canvasBlob(cv, type, q) { return new Promise(res => cv.toBlob(b => res(b), type, q)); }
  async function encodeRegion(im, sx, sy, sw, sh, maxSide) {
    const k = Math.min(1, maxSide / Math.max(sw, sh));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(sw * k));
    cv.height = Math.max(1, Math.round(sh * k));
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im.bmp, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
    const png = im.file.type === 'image/png';
    return canvasBlob(cv, png ? 'image/png' : 'image/jpeg', 0.92);
  }
  /* Kadr do treści rysunku (bez tła, marginesów i pustej kartki) — liczony raz na obraz */
  function autoCrop(im) {
    if (im.crop !== undefined) return im.crop;
    let res = null;
    try {
      const k = Math.min(1, 800 / Math.max(im.w, im.h));
      const w = Math.max(8, Math.round(im.w * k)), h = Math.max(8, Math.round(im.h * k));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.drawImage(im.bmp, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data;
      const g = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) g[i] = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
      const b = E.contentBox(g, w, h);
      if (b) {
        const x = clamp(b[0] / k, 0, im.w), y = clamp(b[1] / k, 0, im.h);
        res = { x, y, w: clamp(b[2] / k, 0, im.w) - x, h: clamp(b[3] / k, 0, im.h) - y };
      }
    } catch (e) { res = null; }
    im.crop = res;
    return res;
  }
  async function prepareImages() {
    const lim = (S.limits && S.limits.images) || { maxCount: 5, maxInputBytes: 5 * 1024 * 1024, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] };
    const types = lim.mediaTypes || ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const blobs = [];
    const zoom = $('#tiles').checked;
    let cropped = 0;
    for (const im of S.images) {
      const cr = zoom ? autoCrop(im) : null;
      if (cr) { blobs.push(await encodeRegion(im, cr.x, cr.y, cr.w, cr.h, 3200)); cropped++; continue; }
      // zdjęcia z telefonu (duże, HEIC, obrócone) zawsze przekodowujemy do JPG/PNG o rozsądnym rozmiarze
      const ok = types.includes(im.file.type) && im.file.size <= Math.min(lim.maxInputBytes || 5e6, 8e6) && Math.max(im.w, im.h) <= 4000;
      blobs.push(ok ? im.file : await encodeRegion(im, 0, 0, im.w, im.h, 3200));
    }
    const base = blobs.slice();
    const baseNote = S.images.length > 1
      ? `Obrazy 1–${S.images.length} przedstawiają tę samą część — różne widoki, przekroje lub fragmenty dokumentacji.`
      : 'Obraz 1 to rysunek (lub zdjęcie) części.';
    let note;
    const one = S.images.length === 1 ? S.images[0] : null;
    const R = one ? (zoom && autoCrop(one)) || { x: 0, y: 0, w: one.w, h: one.h } : null;
    if (one && zoom && R.w * R.h > 1.0e6 && lim.maxCount >= 5) {
      const ov = 0.08;
      const tw = R.w * (0.5 + ov), th = R.h * (0.5 + ov);
      const xs = [R.x, R.x + R.w - tw], ys = [R.y, R.y + R.h - th];
      for (const y of ys) for (const x of xs) blobs.push(await encodeRegion(one, x, y, tw, th, 3000));
      note = `Obraz 1 to cały rysunek${cropped ? ' (przycięty do treści arkusza)' : ''}. Obrazy 2–5 to powiększone ćwiartki obrazu 1 (z niewielką zakładką): 2 = lewa górna, 3 = prawa górna, 4 = lewa dolna, 5 = prawa dolna. Używaj ich do odczytu drobnych wymiarów, kierunków linii wymiarowych i opisów, a układ widoków ustalaj z obrazu 1.`;
    } else if (S.images.length > 1) {
      note = `Załączone obrazy (${S.images.length}) przedstawiają tę samą część — różne widoki, przekroje lub fragmenty dokumentacji. Połącz informacje ze wszystkich.`;
    } else {
      note = 'Załączony obraz to rysunek (lub zdjęcie) części.';
    }
    return { blobs, note, base, baseNote };
  }

  /* ---------------- Claude ---------------- */
  const SAMPLE_ERR = {
    not_granted: 'Nie zezwolono tej aplikacji na korzystanie z Claude. Odśwież stronę, aby zapytać ponownie.',
    sampling_disabled: 'Claude jest niedostępny dla tego konta lub organizacji.',
    not_declared: 'Ta wersja aplikacji nie ma dostępu do Claude.',
    capability_disabled: 'Dostęp do Claude jest wyłączony w tym widoku.',
    capability_removed: 'Ta wersja aplikacji Claude nie obsługuje analizy — zaktualizuj aplikację.',
    rate_limited: 'Za dużo zapytań albo wyczerpany limit użycia Claude. Spróbuj ponownie za chwilę.',
    session_expired: 'Sesja wygasła — zaloguj się ponownie do Claude.',
    image_rejected: 'Obraz został odrzucony (format, rozmiar lub uszkodzony plik). Użyj JPG, PNG lub WebP.',
    images_unavailable: 'Ten widok (np. aplikacja Claude na telefonie) nie pozwala wysyłać zdjęć do Claude. Otwórz Rzutnik w claude.ai w przeglądarce telefonu lub komputera i dodaj zdjęcie tam.',
    refused: 'Claude odmówił przetworzenia tego obrazu. Spróbuj z innym zdjęciem lub dopisz opis w uwagach.',
    empty_completion: 'Claude nie zwrócił odpowiedzi. Spróbuj z mniejszą liczbą obrazów lub krótszymi uwagami.',
    prompt_too_large: 'Zapytanie jest za duże. Usuń część obrazów albo skróć uwagi.',
    invalid_request: 'Nieprawidłowe zapytanie do Claude.',
    upstream_error: 'Chwilowy problem z połączeniem z Claude. Spróbuj ponownie.',
    bad_key: 'Klucz API Anthropic jest nieprawidłowy lub nie ma dostępu. Kliknij „Klucz API” w prawym dolnym rogu i wpisz go ponownie.',
  };

  async function initClaude() {
    if (!(window.claude && typeof window.claude.use === 'function')) { setAi(false); return; }
    try {
      const [sample, downloads] = await Promise.all([window.claude.use('sample'), window.claude.use('downloads')]);
      S.downloads = downloads;
      $('#dl').hidden = !downloads;
      $('#pdf').hidden = !downloads;
      S.sample = sample;
      if (!sample) { setAi(false); return; }
      const lim = await sample.limits().catch(() => null);
      S.limits = lim;
      if (!lim || !lim.images) { setAi(false, 'images'); return; }
      setAi(true);
      $('#img-limit').textContent = `do ${lim.images.maxCount} obrazów`;
      if (lim.images.mediaTypes) $('#file-img').accept = lim.images.mediaTypes.join(',') + ',image/*';
    } catch (e) {
      setAi(false);
    }
  }
  function setAi(ok, why) {
    S.aiAvailable = ok;
    $('#go').disabled = !!S.busy;
    const n = $('#ai-note');
    if (ok) { n.hidden = true; }
    else {
      n.hidden = false;
      n.className = 'note warn';
      n.innerHTML = why === 'images'
        ? 'W tym widoku Claude nie może odbierać obrazów. Użyj sekcji <b>„Model z innego czatu”</b> poniżej.'
        : 'Analiza zdjęć działa, gdy aplikacja jest otwarta w Claude. Bez tego możesz skopiować polecenie, wysłać je w zwykłym czacie z rysunkiem i wkleić odpowiedź poniżej.';
      $('#manual').open = true;
    }
    renderRefine();
  }

  function startProgress(label, staged) {
    S.busy = true;
    setStatus('Analiza…', 'busy');
    const p = $('#prog');
    p.hidden = false;
    $('#stages').hidden = !staged;
    $('#prog-h').textContent = staged ? 'Każdy etap trwa zwykle 1–3 minuty. Możesz przerwać w dowolnej chwili.' : 'Zwykle 1–3 minuty.';
    $('#prog-t').textContent = label;
    $('#prog-n').textContent = '';
    const t0 = Date.now();
    S.progTimer = setInterval(() => {
      const s = Math.round((Date.now() - t0) / 1000);
      $('#prog-s').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }, 250);
    $('#go').disabled = true;
    $('#refine-go').disabled = true;
    $('#cmp-go').disabled = true;
  }
  function endProgress() {
    S.busy = false;
    clearInterval(S.progTimer);
    $('#prog').hidden = true;
    $('#go').disabled = false;
    $('#refine-go').disabled = false;
    $('#cmp-go').disabled = false;
    S.ctl = null;
  }

  async function ensureSample() {
    if (!S.sample && window.claude && typeof window.claude.use === 'function') {
      try { S.sample = await window.claude.use('sample'); } catch (e) { S.sample = null; }
      if (S.sample && !S.limits) S.limits = await S.sample.limits().catch(() => null);
    }
    if (S.sample) return true;
    const n = $('#ai-note');
    n.hidden = false;
    n.className = 'note err';
    n.innerHTML = 'Ten widok nie ma dostępu do Claude, więc nie może przeanalizować zdjęcia. Otwórz aplikację w <b>claude.ai w przeglądarce</b> albo w <b>aplikacji Claude na komputerze</b> (z menu udostępniania artefaktu), albo użyj sekcji <b>„Model z innego czatu”</b> poniżej.';
    $('#manual').open = true;
    return false;
  }

  /* Jedno zapytanie do Claude → obiekt JSON z odpowiedzi (rzuca {code}) */
  async function askClaude(prompt, images, o) {
    S.ctl = new AbortController();
    $('#prog-t').textContent = o.label;
    $('#prog-n').textContent = '';
    const opts = {
      images, modelTier: $('#tier').value, signal: S.ctl.signal,
      onText: ({ text }) => {
        $('#prog-t').textContent = o.recv || 'Odbieram odpowiedź…';
        $('#prog-n').textContent = `${plNum(text.length / 1024, 1)} kB`;
      },
    };
    if (o.cacheOff) opts.cache = false;
    const res = await S.sample(prompt, opts);
    S.aiRaw = res.text;
    if (res.truncated) toast('Odpowiedź Claude została ucięta — sprawdź wynik');
    try { return E.extractJson(res.text); } catch (e) { throw { code: 'bad_json', message: 'brak JSON' }; }
  }

  function setStage(n, state) {
    const li = document.querySelector(`#stages li[data-s="${n}"]`);
    if (li) li.className = state || '';
  }

  function aiFail(e, stage) {
    endProgress();
    if (stage) setStage(stage, 'err');
    renderAll();
    if (e && e.code === 'cancelled') { toast('Zatrzymano'); return; }
    let msg;
    if (e && e.code === 'bad_json') msg = 'Odpowiedź Claude nie zawierała poprawnego JSON. Spróbuj ponownie.';
    else if (e && e.code === 'bad_model') msg = 'Odpowiedź nie zawierała operacji modelu (' + e.message + '). Spróbuj ponownie.';
    else if (e && e.code === 'bad_analysis') msg = 'Odczyt rysunku jest niepełny (' + e.message + '). Spróbuj ponownie albo dodaj wyraźniejsze zdjęcie.';
    else msg = SAMPLE_ERR[e && e.code] || SAMPLE_ERR.upstream_error;
    const n = $('#ai-note');
    n.hidden = false;
    n.className = 'note err';
    n.textContent = (stage ? `Etap ${stage}: ` : '') + msg;
    setStatus('Błąd analizy', 'err');
    if (e && (e.code === 'not_granted' || e.code === 'sampling_disabled' || e.code === 'images_unavailable')) setAi(false, e.code === 'images_unavailable' ? 'images' : undefined);
  }

  function modelMsgs(n) { return { errors: n.errors.map(m => ({ msg: m })), warnings: n.warnings.map(m => ({ msg: m })) }; }
  /* na telefonie podgląd 3D jest pod kartą rysunku — po zakończeniu pokaż wynik */
  function revealModel() {
    if (window.innerWidth <= 860 && viewer) setTimeout(() => $('#viewer').scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  }
  /* poprawiony model zwykle nie powtarza listy odczytanych wymiarów — zachowaj ją z poprzedniego */
  function keepDims(m) {
    const old = S.model && S.model.meta;
    if (old && old.dims && old.dims.length && !(m.meta && m.meta.dims && m.meta.dims.length)) m.meta = Object.assign({}, m.meta || {}, { dims: old.dims });
    return m;
  }

  /* ETAP 1 — protokół odczytu rysunku i model w jednej odpowiedzi */
  async function analyze() {
    if (S.busy) return;
    if (!S.images.length) { $('#file-img').click(); return; }
    if (!(await ensureSample())) return;
    $('#ai-note').hidden = true;
    const prep = await prepareImages();
    const notes = $('#notes').value;
    const key = S.images.map(i => i.name + i.w + 'x' + i.h + i.file.size).join('|') + '#' + notes + '#' + $('#tier').value + '#' + prep.blobs.length;
    const again = key === S.lastKey;
    S.lastKey = key;
    const cmp = $('#ana-compare').checked;
    startProgress('Etap 1: Claude odczytuje rysunek i buduje model…', true);
    setStage(1, 'on'); setStage(2, cmp ? '' : 'skip');
    let n, j;
    try {
      j = await askClaude(E.buildAnalyzePrompt({ notes, imageNote: prep.note }), prep.blobs, { cacheOff: again, label: 'Etap 1: Claude odczytuje rysunek i buduje model…', recv: 'Etap 1: odbieram odczyt i model…' });
      try { n = E.normalizeModel(j); } catch (er) { throw { code: 'bad_model', message: er.message }; }
    } catch (e) { aiFail(e, 1); return; }
    setStage(1, 'done');
    S.analysis = E.normalizeAnalysis(j && j.analysis);
    S.cmp = null;
    S.prevModel = null;
    loadModel(n.model, 'ai', modelMsgs(n));
    if (!cmp) { endProgress(); renderAll(); revealModel(); toast(S.codeOk ? 'Skrypt gotowy — sprawdź bryłę w podglądzie' : 'Model ma błędy — zobacz weryfikację'); return; }
    if (S.codeOk && viewer) await visualCheck(true);
    else await fixErrors();
  }

  /* ETAP 2 (gdy model ma błędy) — jedna automatyczna poprawka */
  async function fixErrors() {
    setStage(2, 'on');
    const prep = await prepareImages();
    const prompt = E.buildRefinePrompt({ previous: JSON.stringify(exportModel()), problems: problemsList(), notes: '', imageNote: prep.baseNote, analysis: S.analysis });
    let n;
    try {
      const j = await askClaude(prompt, prep.base, { cacheOff: true, label: 'Etap 2: Claude usuwa błędy modelu…', recv: 'Etap 2: odbieram poprawiony model…' });
      try { n = E.normalizeModel(j); } catch (er) { throw { code: 'bad_model', message: er.message }; }
      const a2 = E.normalizeAnalysis(j && j.analysis);
      if (a2) S.analysis = a2;
    } catch (e) { aiFail(e, 2); return; }
    setStage(2, 'done');
    loadModel(keepDims(n.model), 'ai', modelMsgs(n), { setName: false });
    endProgress();
    renderAll();
    revealModel();
    toast(S.codeOk ? 'Błędy usunięte — skrypt gotowy' : 'Model nadal ma błędy — zobacz weryfikację');
  }

  /* Arkusz porównawczy. Rysunek z rzutami: 3 rzuty w jednej skali (układ wg metody E/A) + aksonometria.
     Rysunek izometryczny lub zdjęcie: duży widok aksonometryczny z kierunku obserwatora z rysunku + małe rzuty. */
  function compareSheet() {
    const bb = S.ev && S.ev.bbox;
    if (!bb || !viewer) return null;
    const W = Math.max(bb[3] - bb[0], 0.01), D = Math.max(bb[4] - bb[1], 0.01), H = Math.max(bb[5] - bb[2], 0.01);
    const C = [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];
    const proj = S.analysis && S.analysis.projection;
    const third = proj === 'A';
    const pictorial = proj === 'izometria' || proj === 'perspektywa';
    const pd = S.analysis && S.analysis.pictorial;
    const CW = 1600, HEAD = 64, CH = 1240, LAB = 58, pad = 4;
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = HEAD + CH;
    const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    const side = third
      ? { dir: [1, 0, 0], name: 'WIDOK Z PRAWEJ', look: 'patrzymy w −X  ·  w prawo +Y, w górę +Z' }
      : { dir: [-1, 0, 0], name: 'WIDOK Z LEWEJ', look: 'patrzymy w +X  ·  w prawo −Y, w górę +Z' };
    const V = {
      front: { dir: [0, -1, 0], up: [0, 0, 1], w: W, h: H, name: 'WIDOK Z PRZODU', look: 'patrzymy w +Y  ·  w prawo +X, w górę +Z', ax: ['X', 'Z'] },
      side: { dir: side.dir, up: [0, 0, 1], w: D, h: H, name: side.name, look: side.look, ax: ['Y', 'Z'] },
      top: { dir: [0, 0, 1], up: [0, 1, 0], w: W, h: D, name: 'WIDOK Z GÓRY', look: 'patrzymy w −Z  ·  w prawo +X, w górę +Y', ax: ['X', 'Y'] },
    };
    // prostokąty kafli [x, y, w, h]
    const T = {};
    if (pictorial) {
      const lw = 1040, rw = CW - lw, rh = Math.floor(CH / 3);
      T.iso = [0, HEAD, lw, CH];
      T.front = [lw, HEAD, rw, rh]; T.top = [lw, HEAD + rh, rw, rh]; T.side = [lw, HEAD + 2 * rh, rw, CH - 2 * rh];
    } else {
      const tw = CW / 2, th = CH / 2;
      const pos = third ? { top: [0, 0], iso: [1, 0], front: [0, 1], side: [1, 1] } : { front: [0, 0], side: [1, 0], top: [0, 1], iso: [1, 1] };
      for (const k in pos) T[k] = [pos[k][0] * tw, HEAD + pos[k][1] * th, tw, th];
    }
    const M = pictorial ? 48 : 70, small = pictorial;
    let s = Infinity;
    for (const k of ['front', 'side', 'top']) {
      const [, , tw, th] = T[k];
      s = Math.min(s, (tw - 2 * M) / V[k].w, (th - LAB - 2 * M + 30) / V[k].h);
    }
    const font = (px, w) => `${w || 400} ${px}px Arial, Helvetica, sans-serif`;
    const label = (k, name, look) => {
      const [tx, ty] = T[k];
      c.fillStyle = '#000'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.font = font(small && k !== 'iso' ? 19 : 24, 700); c.fillText(name, tx + 16, ty + 30);
      c.font = font(small && k !== 'iso' ? 13 : 16); c.fillStyle = '#444'; c.fillText(look, tx + 16, ty + 50);
    };
    const arrow = (x, y, ang) => { const L = 11, a = 0.32; c.beginPath(); c.moveTo(x, y); c.lineTo(x - L * Math.cos(ang - a), y - L * Math.sin(ang - a)); c.lineTo(x - L * Math.cos(ang + a), y - L * Math.sin(ang + a)); c.closePath(); c.fill(); };
    const fmtv = v => E.fmt(Math.round(v * 100) / 100);
    for (const k of ['front', 'side', 'top']) {
      const v = V[k];
      const [tx, ty, tw, th] = T[k];
      const w = Math.max(8, Math.round(v.w * s + 2 * pad)), h = Math.max(8, Math.round(v.h * s + 2 * pad));
      const img = viewer.capture({ dir: v.dir, up: v.up, target: C, halfH: h / 2 / s, w, h, mode: 'line' });
      const x0 = Math.round(tx + tw / 2 - w / 2 + 14), y0 = Math.round(ty + LAB + (th - LAB) / 2 - h / 2 - 12);
      c.drawImage(img, x0, y0);
      label(k, v.name, v.look);
      c.strokeStyle = '#1F5FBF'; c.fillStyle = '#1F5FBF'; c.lineWidth = 1.6;
      const xa = x0 + pad, xb = x0 + pad + v.w * s, ya = y0 + pad, yb = y0 + pad + v.h * s;
      const gap = small ? 24 : 34;
      const yd = yb + gap, xd = xa - gap;
      c.beginPath(); c.moveTo(xa, yb + 6); c.lineTo(xa, yd + 6); c.moveTo(xb, yb + 6); c.lineTo(xb, yd + 6); c.moveTo(xa, yd); c.lineTo(xb, yd); c.stroke();
      arrow(xa, yd, Math.PI); arrow(xb, yd, 0);
      c.beginPath(); c.moveTo(xa - 6, ya); c.lineTo(xd - 6, ya); c.moveTo(xa - 6, yb); c.lineTo(xd - 6, yb); c.moveTo(xd, ya); c.lineTo(xd, yb); c.stroke();
      arrow(xd, ya, -Math.PI / 2); arrow(xd, yb, Math.PI / 2);
      c.font = font(small ? 16 : 19, 700); c.textAlign = 'center'; c.textBaseline = 'bottom';
      c.fillText(`${v.ax[0]} ${fmtv(v.w)}`, (xa + xb) / 2, yd - 4);
      c.save(); c.translate(xd - 5, (ya + yb) / 2); c.rotate(-Math.PI / 2); c.fillText(`${v.ax[1]} ${fmtv(v.h)}`, 0, 0); c.restore();
    }
    // widok aksonometryczny (kierunek obserwatora z odczytu rysunku, gdy podany)
    let dir = pd ? pd.slice() : [-1, -1, 1];
    const dl = Math.hypot(...dir) || 1;
    dir = dir.map(q => q / dl);
    let up = [0, 0, 1];
    const fw = dir.map(q => -q);
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let rt = cross(fw, up);
    if (Math.hypot(...rt) < 1e-6) { up = [0, 1, 0]; rt = cross(fw, up); }
    const rl = Math.hypot(...rt); rt = rt.map(q => q / rl);
    const uv = cross(rt, fw);
    const [ix, iy, itw, ith] = T.iso;
    const iw = itw - 40, ih = ith - LAB - 30;
    let mx = 0, my = 0;
    for (let k = 0; k < 8; k++) {
      const p = [k & 1 ? bb[3] : bb[0], k & 2 ? bb[4] : bb[1], k & 4 ? bb[5] : bb[2]].map((q, i) => q - C[i]);
      mx = Math.max(mx, Math.abs(p[0] * rt[0] + p[1] * rt[1] + p[2] * rt[2]));
      my = Math.max(my, Math.abs(p[0] * uv[0] + p[1] * uv[1] + p[2] * uv[2]));
    }
    const halfH = Math.max(my, mx * ih / iw) * 1.1;
    c.drawImage(viewer.capture({ dir, up, target: C, halfH, w: iw, h: ih, mode: 'shade' }), ix + 20, iy + LAB + 10);
    // osie modelu w rogu widoku aksonometrycznego
    {
      const ox = ix + 70, oy = iy + ith - 60, L = 44;
      [['X', [1, 0, 0], '#C0392B'], ['Y', [0, 1, 0], '#2E7D32'], ['Z', [0, 0, 1], '#1F5FBF']].forEach(([n, a, col]) => {
        const sx = a[0] * rt[0] + a[1] * rt[1] + a[2] * rt[2], sy = -(a[0] * uv[0] + a[1] * uv[1] + a[2] * uv[2]);
        c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 3;
        c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + sx * L, oy + sy * L); c.stroke();
        c.font = font(18, 700); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(n, ox + sx * (L + 14), oy + sy * (L + 14));
      });
    }
    label('iso', 'WIDOK AKSONOMETRYCZNY', pd ? `z kierunku obserwatora odczytanego z rysunku [${pd.map(v => E.fmt(Math.round(v * 100) / 100)).join(', ')}]` : 'z przodu, od lewej, z góry');
    // siatka kafli i nagłówek
    c.strokeStyle = '#B8B8B8'; c.lineWidth = 2;
    for (const k in T) { const [x, y, w, h] = T[k]; c.strokeRect(x + 1, y + 1, w - 2, h - 2); }
    c.fillStyle = '#000'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.font = font(26, 700);
    c.fillText(`RENDER MODELU${S.model.meta && S.model.meta.title ? ' — ' + S.model.meta.title : ''}`, 18, 38);
    c.font = font(17); c.fillStyle = '#444';
    c.fillText(`Gabaryt X ${fmtv(W)} × Y ${fmtv(D)} × Z ${fmtv(H)} mm · rzuty w jednej skali · ${pictorial ? 'duży widok aksonometryczny jak na rysunku' : 'układ wg metody ' + (third ? 'A (amerykańskiej)' : 'E (europejskiej)')} · krawędzie niewidoczne pominięte`, 18, 58);
    const layout = pictorial
      ? 'po lewej duży widok aksonometryczny (cieniowany) patrzący z tego samego kierunku co rysunek, z osiami X (czerwona), Y (zielona), Z (niebieska) w rogu; po prawej, od góry: widok z przodu, widok z góry, widok z lewej'
      : third
        ? 'arkusz 2×2 ułożony jak w metodzie amerykańskiej A: lewa góra = widok z góry, lewy dół = widok z przodu, prawy dół = widok z prawej, prawa góra = widok aksonometryczny'
        : 'arkusz 2×2 ułożony jak w metodzie europejskiej E: lewa góra = widok z przodu, prawa góra = widok z lewej (patrzymy w +X), lewy dół = widok z góry, prawy dół = widok aksonometryczny';
    const note = `render modelu zbudowanego z poniższych operacji — ${layout}. Rzuty prostokątne są w tej samej skali; czarne linie to krawędzie widoczne (krawędzie niewidoczne pominięto); każdy rzut ma podpis z kierunkiem patrzenia i osiami oraz niebieskie wymiary gabarytowe w mm.${pictorial ? ' Porównuj przede wszystkim duży widok aksonometryczny z rysunkiem: orientację każdej płyty, położenie otworów i żeber.' : ''}`;
    return { canvas: cv, note };
  }

  /* ETAP 2 — porównanie renderu modelu z rysunkiem i jedna runda poprawek */
  async function visualCheck(continuing) {
    if (!S.model || !S.ev || !S.ev.complete || !S.codeOk || !viewer) { toast('Porównanie wymaga poprawnie policzonego modelu i podglądu 3D'); return; }
    if (!continuing) {
      if (S.busy) return;
      if (!S.images.length) { toast('Dodaj rysunek, aby porównać z nim model'); return; }
      if (!(await ensureSample())) return;
      $('#ai-note').hidden = true;
      startProgress('Etap 2: porównanie z rysunkiem…', true);
      setStage(1, 'done');
    }
    setStage(2, 'on');
    $('#prog-t').textContent = 'Etap 2: renderuję rzuty modelu…';
    const prep = await prepareImages();
    const maxN = (S.limits && S.limits.images && S.limits.images.maxCount) || 5;
    const base = prep.base.slice(0, Math.max(1, maxN - 1));
    const keep = S.step;
    let sheet = null;
    showStep(S.ev.steps.length);
    try { sheet = compareSheet(); } catch (e) { sheet = null; } finally { showStep(keep); }
    if (!sheet) { setStage(2, 'err'); endProgress(); toast('Nie udało się przygotować renderu modelu'); return; }
    const blob = await canvasBlob(sheet.canvas, 'image/png');
    const imageNote = base.length > 1 ? `Obrazy 1–${base.length}: rysunek źródłowy (wszystkie obrazy od użytkownika).` : 'Obraz 1: rysunek źródłowy.';
    const sheetNote = `Obraz ${base.length + 1}: ${sheet.note}`;
    const ev = S.ev;
    const facts = `objętość ${E.fmt(Math.round(ev.volume * 10) / 10)} mm3, gabaryt [${ev.bbox.map(v => E.fmt(Math.round(v * 1000) / 1000)).join(', ')}]` + (ev.lumps !== null ? `, rozłącznych części ${ev.lumps}, otworów przelotowych (genus) ${ev.genus}` : '');
    const prompt = E.buildComparePrompt({ analysis: S.analysis, model: JSON.stringify(exportModel()), imageNote, sheetNote, facts });
    let j;
    try {
      j = await askClaude(prompt, base.concat([blob]), { cacheOff: true, label: 'Etap 2: Claude porównuje model z rysunkiem…', recv: 'Etap 2: odbieram wynik porównania…' });
    } catch (e) { aiFail(e, 2); return; }
    const str = v => (v === undefined || v === null ? '' : String(typeof v === 'object' ? JSON.stringify(v) : v)).slice(0, 500);
    const diffs = (Array.isArray(j.differences) ? j.differences : []).filter(d => d && (typeof d === 'object' || typeof d === 'string'))
      .map(d => (typeof d === 'string' ? { view: '', drawing: str(d), model: '', fix: '' } : { view: str(d.view), drawing: str(d.drawing), model: str(d.model), fix: str(d.fix) }));
    const cmp = { verdict: /^zgodn|^ok|^match/i.test(str(j.verdict)) && !diffs.length ? 'ok' : 'diff', diffs, sheet: sheet.canvas.toDataURL('image/png'), applied: false, error: '', restored: false };
    const nm = j.model && typeof j.model === 'object' ? j.model : null;
    if (nm && (nm.ops || nm.operations)) {
      let n = null;
      try { n = E.normalizeModel(nm); } catch (e) { n = null; }
      if (n && !n.errors.length && n.model.ops.length) {
        const prev = { model: exportModel(), source: S.source };
        loadModel(keepDims(n.model), 'ai', modelMsgs(n), { setName: false });
        if (S.codeOk) { cmp.applied = true; S.prevModel = prev; }
        else {
          const pn = E.normalizeModel(prev.model);
          loadModel(pn.model, prev.source, modelMsgs(pn), { setName: false });
          cmp.error = 'Poprawiony model z porównania miał błędy obliczeń — zostawiono poprzedni model.';
        }
      } else cmp.error = 'Poprawiony model z porównania był niekompletny — zostawiono poprzedni model.';
    } else if (cmp.verdict === 'diff' && diffs.length) cmp.error = 'Claude opisał różnice, ale nie zwrócił poprawionego modelu — użyj „Popraw z Claude”.';
    cmp.forModel = S.model;
    S.cmp = cmp;
    setStage(2, 'done');
    endProgress();
    renderAll();
    if (!continuing) { /* ręczne porównanie — użytkownik jest przy weryfikacji */ } else revealModel();
    toast(cmp.verdict === 'ok' ? 'Model zgodny z rysunkiem' : cmp.applied ? `Poprawiono ${diffs.length || ''} różnic${diffs.length === 1 ? 'ę' : diffs.length > 1 && diffs.length < 5 ? 'e' : ''} względem rysunku`.replace('  ', ' ') : 'Porównanie zakończone — zobacz Weryfikację');
  }

  function renderCompare() {
    const box = $('#cmp-box');
    const c = S.cmp;
    if (!c || c.forModel !== S.model) { box.hidden = true; box.innerHTML = ''; return; }
    const head = c.restored ? '<span class="pill info">przywrócono model sprzed porównania</span>'
      : c.verdict === 'ok' ? '<span class="pill ok">zgodny z rysunkiem</span>'
        : c.applied ? `<span class="pill warn">poprawiono ${c.diffs.length} ${c.diffs.length === 1 ? 'różnicę' : 'różnice'}</span>` : '<span class="pill err">różnice</span>';
    const list = c.diffs.length ? `<ul class="dl">${c.diffs.map(d => `<li>${d.view ? `<b>${esc(d.view)}:</b> ` : ''}${esc(d.drawing)}${d.model ? ` — w modelu: ${esc(d.model)}` : ''}${d.fix ? `<br><span class="tiny">Poprawka: ${esc(d.fix)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="tiny" style="margin:0">Claude nie znalazł różnic między renderem a rysunkiem.</p>';
    box.innerHTML = `<div class="row" style="justify-content:space-between"><span class="sect" style="margin:0">Porównanie z rysunkiem</span>${head}</div>
      ${list}
      ${c.error ? `<div class="note warn">${esc(c.error)}</div>` : ''}
      <div class="row">${S.prevModel && c.applied && !c.restored ? '<button class="btn sm" id="cmp-undo" type="button">Przywróć model sprzed porównania</button>' : ''}<button class="btn sm ghost" id="cmp-again" type="button">Porównaj ponownie</button></div>
      <details><summary class="tiny" style="cursor:pointer">Render wysłany do porównania</summary><img alt="Rzuty modelu wysłane do porównania z rysunkiem" src="${c.sheet}"></details>`;
    box.hidden = false;
    const u = $('#cmp-undo');
    if (u) u.onclick = () => {
      const prev = S.prevModel;
      if (!prev) return;
      const pn = E.normalizeModel(prev.model);
      S.prevModel = null;
      loadModel(pn.model, prev.source, modelMsgs(pn), { setName: false });
      c.restored = true;
      c.forModel = S.model;
      renderCompare();
      toast('Przywrócono model sprzed porównania');
    };
    $('#cmp-again').onclick = () => visualCheck(false);
  }

  async function refine() {
    if (S.busy || !S.model) return;
    if (!S.images.length) { toast('Dodaj rysunek, aby poprawić model'); return; }
    if (!(await ensureSample())) return;
    const prep = await prepareImages();
    const previous = JSON.stringify(exportModel());
    const prompt = E.buildRefinePrompt({ previous, problems: problemsList(), notes: $('#refine-notes').value, imageNote: prep.note, analysis: S.analysis });
    startProgress('Claude poprawia model…', false);
    let n;
    try {
      const j = await askClaude(prompt, prep.blobs, { cacheOff: true, label: 'Claude poprawia model…', recv: 'Odbieram poprawiony model…' });
      try { n = E.normalizeModel(j); } catch (er) { throw { code: 'bad_model', message: er.message }; }
      const a2 = E.normalizeAnalysis(j && j.analysis);
      if (a2) S.analysis = a2;
    } catch (e) { aiFail(e, 0); return; }
    endProgress();
    S.cmp = null;
    loadModel(keepDims(n.model), 'ai', modelMsgs(n), { setName: false });
    toast(S.codeOk ? 'Model poprawiony — sprawdź bryłę w podglądzie' : 'Model ma błędy — zobacz weryfikację');
  }



  function exportModel() {
    const m = S.model;
    const ops = m.ops.map(op => {
      if (op.op === 'fillet') {
        const k = 'XYZ'.indexOf(op.axis);
        const [i, j] = [0, 1, 2].filter(x => x !== k);
        const at = [0, 0, 0];
        at[i] = op.e[0]; at[j] = op.e[1]; at[k] = op.from;
        const f = { op: 'fillet', id: op.id, axis: op.axis, at, toward: [(op.t[0] < 0 ? '-' : '+') + 'XYZ'[i], (op.t[1] < 0 ? '-' : '+') + 'XYZ'[j]], r: op.r, from: op.from, to: op.to, kind: op.kind };
        if (op.note) f.note = op.note;
        return f;
      }
      const o = Object.assign({}, op);
      delete o.line;
      delete o.orig;
      delete o.tmp;
      return o;
    });
    const meta = m.meta || {};
    const out = { name: currentName() };
    ['title', 'summary', 'assumptions', 'features', 'dims', 'expected', 'confidence'].forEach(k => { if (meta[k] !== undefined && meta[k] !== null) out[k] = meta[k]; });
    out.ops = ops;
    return out;
  }

  /* ---------------- kopiowanie i pobieranie ---------------- */
  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMsg || 'Skopiowano');
      return;
    } catch (e) { /* zapasowo niżej */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) toast(okMsg || 'Skopiowano');
    else {
      const sel = window.getSelection();
      const r = document.createRange();
      r.selectNodeContents($('#code'));
      sel.removeAllRanges();
      sel.addRange(r);
      toast('Zaznaczono kod — skopiuj skrótem Ctrl+C');
    }
  }

  function readme(name) {
    return [
      `Rzutnik — ${name}`,
      '',
      'AUTOCAD',
      `  ${name}.lsp — skrypt AutoLISP (tylko polecenia, bez komentarzy).`,
      '  Sposób 1: otwórz plik w Notatniku, skopiuj całość i wklej do wiersza poleceń AutoCAD, Enter.',
      `  Sposób 2: polecenie APPLOAD → wskaż ${name}.lsp → Wczytaj.`,
      '  Skrypt sam ustawia SHOWHIST 1 (bez linii historii) i VSEDGES 0 (bez krawędzi między ściankami).',
      '  Żeby znów zobaczyć krawędzie: VSEDGES → 1; historię brył: SHOWHIST → 2.',
      '  Kontrola: polecenie MASSPROP pokaże objętość bryły.',
      '',
      'AUTODESK FUSION',
      `  Folder ${name}/ to gotowy skrypt Python (${name}.py + ${name}.manifest).`,
      '  Sposób 1: skopiuj folder do katalogu skryptów Fusion (Narzędzia → Skrypty i dodatki → ikona folderu przy skrypcie pokazuje lokalizację),',
      '            następnie Narzędzia → Skrypty i dodatki (Shift+S) → wybierz skrypt → Uruchom.',
      '  Sposób 2: Shift+S → + → Utwórz skrypt Python o tej nazwie → Edytuj → podmień zawartość pliku .py → Uruchom.',
      '  Skrypt tworzy nowy projekt parametryczny z pełną osią czasu (szkice, wyciągnięcia, łączenia, zaokrąglenia).',
      '  Model ma oś Z w górę (jak AutoCAD): w Preferencjach Fusion ustaw domyślną orientację modelowania "Z up".',
      '',
      `${name}.json — model operacji CSG (można go wczytać ponownie w Rzutniku).`,
      '',
    ].join('\r\n');
  }

  async function downloadZip() {
    if (!S.codeOk) return;
    if (!S.downloads) { toast('Pobieranie niedostępne w tym widoku — użyj „Kopiuj”'); return; }
    const name = currentName();
    regenCode();
    const zip = E.makeZip([
      { name: `${name}.lsp`, data: S.lisp.replace(/\n/g, '\r\n') },
      { name: `${name}/${name}.py`, data: S.py },
      { name: `${name}/${name}.manifest`, data: E.fusionManifest(name, (S.model.meta && S.model.meta.title) || undefined) },
      { name: `${name}.json`, data: JSON.stringify(exportModel(), null, 1) },
      { name: 'CZYTAJ.txt', data: readme(name) },
    ]);
    try {
      const r = await S.downloads.save({ filename: `${name}.zip`, data: new Blob([zip], { type: 'application/zip' }) });
      if (r && r.status === 'saved') toast(`Zapisano ${name}.zip`);
    } catch (e) {
      if (e && e.code === 'declined') return;
      if (e && e.code === 'rate_limited') toast('Poczekaj chwilę i spróbuj ponownie');
      else toast('Nie udało się zapisać pliku — użyj „Kopiuj”');
    }
  }

  /* ---------------- arkusz PDF A4 (pion): rzuty metodą europejską + tabliczka ---------------- */
  const PX = 8; // px na mm arkusza
  const SCALES = [[5, '5:1'], [2, '2:1'], [1, '1:1'], [0.5, '1:2'], [0.4, '1:2,5'], [0.2, '1:5'], [0.1, '1:10'], [0.05, '1:20'], [0.02, '1:50'], [0.01, '1:100']];

  function drawSheet() {
    const bb = S.ev.bbox;
    const W = bb[3] - bb[0], D = bb[4] - bb[1], H = bb[5] - bb[2];
    const C = [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];
    const g = 16;
    const fitS = Math.min((180 - 3 * g) / (W + D), (238 - 3 * g - 20) / (H + D));
    const [s, sLabel] = SCALES.find(q => q[0] <= fitS) || SCALES[SCALES.length - 1];
    const cv = document.createElement('canvas');
    cv.width = 210 * PX; cv.height = 297 * PX;
    const c = cv.getContext('2d');
    const mm = v => v * PX;
    const font = (sz, w) => `${w || 400} ${mm(sz)}px ${getComputedStyle(document.body).getPropertyValue('--f-sans') || 'sans-serif'}`;
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    c.strokeStyle = '#000'; c.fillStyle = '#000';
    const line = (x1, y1, x2, y2, w) => { c.lineWidth = mm(w || 0.25); c.beginPath(); c.moveTo(mm(x1), mm(y1)); c.lineTo(mm(x2), mm(y2)); c.stroke(); };
    const rect = (x, y, w, h, lw) => { c.lineWidth = mm(lw || 0.25); c.strokeRect(mm(x), mm(y), mm(w), mm(h)); };
    const text = (t, x, y, sz, opt = {}) => { c.font = font(sz, opt.w); c.textAlign = opt.a || 'left'; c.textBaseline = opt.b || 'alphabetic'; c.fillText(t, mm(x), mm(y)); };
    // ramka (margines 20 mm do wpięcia, 10 mm pozostałe)
    rect(20, 10, 180, 277, 0.7);
    // rzuty
    const pad = 2;
    const fx = 20 + g, fy = 10 + g;
    const sx = fx + W * s + g, ty = fy + H * s + g;
    const view = (dir, up, hw, vh, x, y) => {
      const w = Math.round(mm(hw * s + 2 * pad)), h = Math.round(mm(vh * s + 2 * pad));
      const img = viewer.capture({ dir, up, target: C, halfH: (h / 2) / (s * PX), w, h, mode: 'line' });
      c.drawImage(img, mm(x - pad), mm(y - pad));
    };
    view([0, -1, 0], [0, 0, 1], W, H, fx, fy);          // przód
    view([-1, 0, 0], [0, 0, 1], D, H, sx, fy);          // z lewej (po prawej stronie)
    view([0, 0, 1], [0, 1, 0], W, D, fx, ty);           // z góry (pod przodem)
    // wymiary gabarytowe
    const arrow = (x, y, ang) => {
      const L = 2.5, a = 0.28;
      c.beginPath(); c.moveTo(mm(x), mm(y));
      c.lineTo(mm(x - L * Math.cos(ang - a)), mm(y - L * Math.sin(ang - a)));
      c.lineTo(mm(x - L * Math.cos(ang + a)), mm(y - L * Math.sin(ang + a)));
      c.closePath(); c.fill();
    };
    const dimH = (x1, x2, yEdge, yDim, val) => {
      line(x1, yEdge + 1, x1, yDim + 1.5, 0.18); line(x2, yEdge + 1, x2, yDim + 1.5, 0.18);
      line(x1, yDim, x2, yDim, 0.18); arrow(x1, yDim, Math.PI); arrow(x2, yDim, 0);
      text(E.fmt(Math.round(val * 100) / 100), (x1 + x2) / 2, yDim - 1, 3.5, { a: 'center' });
    };
    const dimV = (y1, y2, xEdge, xDim, val) => {
      line(xEdge - 1, y1, xDim - 1.5, y1, 0.18); line(xEdge - 1, y2, xDim - 1.5, y2, 0.18);
      line(xDim, y1, xDim, y2, 0.18); arrow(xDim, y1, -Math.PI / 2); arrow(xDim, y2, Math.PI / 2);
      c.save(); c.translate(mm(xDim - 1), mm((y1 + y2) / 2)); c.rotate(-Math.PI / 2);
      c.font = font(3.5); c.textAlign = 'center'; c.fillText(E.fmt(Math.round(val * 100) / 100), 0, 0); c.restore();
    };
    dimH(fx, fx + W * s, fy + H * s, fy + H * s + 7, W);
    dimV(fy, fy + H * s, fx, fx - 7, H);
    dimH(sx, sx + D * s, fy + H * s, fy + H * s + 7, D);
    // widok izometryczny w wolnym polu
    const ix = sx, iy = ty, iw = 200 - 4 - ix, ih = 246 - 4 - iy;
    if (iw > 30 && ih > 30) {
      const w = Math.round(mm(iw)), h = Math.round(mm(ih));
      const dir = [-1, -1, 1];
      const right = [Math.SQRT1_2, -Math.SQRT1_2, 0], upv = [1, 1, 2].map(v => v / Math.sqrt(6));
      let mx = 0, my = 0;
      for (let k = 0; k < 8; k++) {
        const p = [k & 1 ? bb[3] : bb[0], k & 2 ? bb[4] : bb[1], k & 4 ? bb[5] : bb[2]].map((v, i) => v - C[i]);
        mx = Math.max(mx, Math.abs(p[0] * right[0] + p[1] * right[1]));
        my = Math.max(my, Math.abs(p[0] * upv[0] + p[1] * upv[1] + p[2] * upv[2]));
      }
      const halfH = Math.max(my, mx * h / w) * 1.08;
      c.drawImage(viewer.capture({ dir, up: [0, 0, 1], target: C, halfH, w, h, mode: 'shade' }), mm(ix), mm(iy));
      text('Widok izometryczny (bez skali)', ix + iw / 2, iy + ih + 3, 2.5, { a: 'center' });
    }
    text('Wymiary gabarytowe w mm. Rzuty z modelu bryłowego, krawędzie niewidoczne pominięte.', 24, 246, 2.5);
    // tabliczka rysunkowa
    const tx = 20, tyb = 251, tw = 180, th = 36;
    rect(tx, tyb, tw, th, 0.7);
    line(tx + 110, tyb, tx + 110, tyb + th, 0.5);
    line(tx, tyb + 14, tx + 110, tyb + 14, 0.25);
    line(tx, tyb + 25, tx + 110, tyb + 25, 0.25);
    line(tx + 55, tyb + 25, tx + 55, tyb + th, 0.25);
    [9, 18, 27].forEach(d => line(tx + 110, tyb + d, tx + tw, tyb + d, 0.25));
    line(tx + 145, tyb, tx + 145, tyb + 27, 0.25);
    const lab = (t, x, y) => text(t, x + 1.2, y + 2.8, 2, { w: 400 });
    const val = (t, x, y, sz, w) => text(t, x + 1.2, y, sz || 3.5, { w: w || 500 });
    const meta = S.model.meta || {};
    const title = meta.title || currentName();
    lab('Nazwa', tx, tyb);
    let ts = 6; c.font = font(ts, 600); while (c.measureText(title).width > mm(106) && ts > 3) { ts -= 0.25; c.font = font(ts, 600); }
    val(title, tx, tyb + 11, ts, 600);
    lab('Nr rysunku / plik', tx, tyb + 14); val(currentName(), tx, tyb + 23, 3.5);
    lab('Opracował', tx, tyb + 25); lab('Data', tx + 55, tyb + 25);
    val(new Date().toISOString().slice(0, 10), tx + 55, tyb + 34, 3.2, 400);
    lab('Skala', tx + 110, tyb); val(sLabel, tx + 110, tyb + 8, 4, 600);
    lab('Arkusz', tx + 145, tyb); val('A4', tx + 145, tyb + 8, 4, 600);
    lab('Jednostki', tx + 110, tyb + 9); val('mm', tx + 110, tyb + 17, 3.5);
    lab('Objętość', tx + 145, tyb + 9); val(`${E.fmt(Math.round(S.ev.volume))} mm³`, tx + 145, tyb + 17, 3.2);
    lab('Gabaryt X × Y × Z', tx + 110, tyb + 18); val([W, D, H].map(v => E.fmt(Math.round(v * 100) / 100)).join(' × '), tx + 110, tyb + 26, 3.2);
    lab('Metoda rzutowania', tx + 110, tyb + 27); val('E', tx + 110, tyb + 35, 3.5, 600);
    // symbol rzutowania europejskiego: stożek ścięty (widok z boku) po lewej, okręgi po prawej
    const px0 = tx + 130, py0 = tyb + 31.5;
    c.lineWidth = mm(0.25); c.beginPath();
    c.moveTo(mm(px0), mm(py0 - 1.5)); c.lineTo(mm(px0 + 6), mm(py0 - 3)); c.lineTo(mm(px0 + 6), mm(py0 + 3)); c.lineTo(mm(px0), mm(py0 + 1.5)); c.closePath(); c.stroke();
    c.beginPath(); c.arc(mm(px0 + 13), mm(py0), mm(3), 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(mm(px0 + 13), mm(py0), mm(1.5), 0, Math.PI * 2); c.stroke();
    text('Rzutnik', tx + tw - 1.5, tyb + th - 1.5, 2, { a: 'right' });
    return cv;
  }

  async function canvasToPdf(cv, title) {
    const w = cv.width, h = cv.height;
    const rgba = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]; rgb[j++] = rgba[i + 1]; rgb[j++] = rgba[i + 2]; }
    let img, filter;
    if (typeof CompressionStream === 'function') {
      const st = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
      img = new Uint8Array(await new Response(st).arrayBuffer());
      filter = '/FlateDecode';
    } else {
      img = new Uint8Array(await (await canvasBlob(cv, 'image/jpeg', 0.95)).arrayBuffer());
      filter = '/DCTDecode';
    }
    const enc = new TextEncoder();
    const asc = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[łŁ]/g, m => (m === 'ł' ? 'l' : 'L')).replace(/[^\x20-\x7e]/g, '').replace(/[()\\]/g, '');
    const content = 'q 595.276 0 0 841.89 0 0 cm /Im0 Do Q';
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>',
      null,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      `<< /Title (${asc(title)}) /Producer (Rzutnik) >>`,
    ];
    const parts = [enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
    let off = parts[0].length;
    const xref = [];
    objs.forEach((o, i) => {
      xref.push(off);
      let chunk;
      if (o === null) {
        const head = enc.encode(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ${filter} /Length ${img.length} >>\nstream\n`);
        const tail = enc.encode('\nendstream\nendobj\n');
        chunk = [head, img, tail];
      } else chunk = [enc.encode(`${i + 1} 0 obj\n${o}\nendobj\n`)];
      chunk.forEach(b => { parts.push(b); off += b.length; });
    });
    const xr = ['xref', `0 ${objs.length + 1}`, '0000000000 65535 f '].concat(xref.map(o => String(o).padStart(10, '0') + ' 00000 n ')).join('\n');
    parts.push(enc.encode(`${xr}\ntrailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${off}\n%%EOF\n`));
    return new Blob(parts, { type: 'application/pdf' });
  }

  async function downloadPdf() {
    if (!S.codeOk || !S.ev || !S.ev.bbox || !viewer) return;
    if (!S.downloads) { toast('Pobieranie niedostępne w tym widoku'); return; }
    const keep = S.step;
    showStep(S.ev.steps.length);
    let blob;
    try {
      blob = await canvasToPdf(drawSheet(), (S.model.meta && S.model.meta.title) || currentName());
    } catch (e) {
      toast('Nie udało się przygotować PDF');
      return;
    } finally { showStep(keep); }
    try {
      const r = await S.downloads.save({ filename: `${currentName()}.pdf`, data: blob });
      if (r && r.status === 'saved') toast(`Zapisano ${currentName()}.pdf`);
    } catch (e) {
      if (e && e.code === 'declined') return;
      toast('Nie udało się zapisać PDF');
    }
  }
  window.__drawSheet = () => drawSheet();

  /* ---------------- odtwarzanie kroków ---------------- */
  function stopPlay() {
    if (S.playing) { clearInterval(S.playing); S.playing = null; }
    $('#play').innerHTML = ICON.play;
    $('#play').setAttribute('aria-label', 'Odtwórz budowę krok po kroku');
  }
  function togglePlay() {
    if (S.playing) { stopPlay(); return; }
    if (!S.ev || S.ev.steps.length < 2) return;
    if (S.step >= S.ev.steps.length) showStep(1);
    $('#play').innerHTML = ICON.pause;
    $('#play').setAttribute('aria-label', 'Zatrzymaj odtwarzanie');
    S.playing = setInterval(() => {
      if (S.step >= S.ev.steps.length) { stopPlay(); return; }
      showStep(S.step + 1);
    }, 520);
  }

  /* ---------------- stan ---------------- */
  function saveState() {
    store.set('target', S.target);
    store.set('name', $('#mname').value);
    store.set('tier', $('#tier').value);
    store.set('notes', $('#notes').value);
    if (S.model && S.model.ops.length) store.set('model', JSON.stringify({ source: S.source, model: exportModel() }));
  }

  function setTarget(t) {
    S.target = t === 'fusion' ? 'fusion' : 'acad';
    app.dataset.target = S.target;
    $('#t-acad').setAttribute('aria-checked', String(S.target === 'acad'));
    $('#t-fusion').setAttribute('aria-checked', String(S.target === 'fusion'));
    if (viewer) {
      viewer.setStyle(S.target, isDark(), accentHex());
      showStep(S.step);
    }
    closeEditor();
    renderCode();
    store.set('target', S.target);
  }

  /* ---------------- edytor LISP ---------------- */
  function openEditor() {
    $('#editor').value = S.codeOk ? S.lisp : (S.lastLispText || S.lisp || '');
    $('#edit-wrap').hidden = false;
    $('#code-wrap').hidden = true;
    $('#editor').focus();
  }
  function closeEditor() {
    $('#edit-wrap').hidden = true;
    $('#code-wrap').hidden = false;
  }

  /* ---------------- zdarzenia ---------------- */
  function bind() {
    $('#t-acad').onclick = () => setTarget('acad');
    $('#t-fusion').onclick = () => setTarget('fusion');
    $('.seg').addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        setTarget(S.target === 'acad' ? 'fusion' : 'acad');
        (S.target === 'acad' ? $('#t-acad') : $('#t-fusion')).focus();
        e.preventDefault();
      }
    });
    const drop = $('#drop');
    drop.onclick = () => $('#file-img').click();
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file-img').click(); } };
    $('#file-img').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files); });
    document.addEventListener('paste', e => {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      const files = [...(e.clipboardData ? e.clipboardData.files : [])].filter(f => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); addFiles(files); }
    });
    $('#go').onclick = analyze;
    $('#stop').onclick = () => { if (S.ctl) S.ctl.abort(); };
    $('#refine-go').onclick = refine;
    $('#cmp-go').onclick = () => visualCheck(false);
    bindRectify();
    {
      const v = store.get('ana-compare');
      if (v === '0' || v === '1') $('#ana-compare').checked = v === '1';
      $('#ana-compare').onchange = () => store.set('ana-compare', $('#ana-compare').checked ? '1' : '0');
    }
    $('#open-file').onclick = () => $('#file-src').click();
    $('#file-src').onchange = async e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const text = await f.text();
      const base = E.sanitizeName(f.name.replace(/\.[^.]+$/, ''));
      $('#mname').value = base;
      S.nameTouched = true;
      if (/^\s*[{[]/.test(text)) loadJsonText(text, 'json');
      else { S.lastLispText = text; loadLisp(text, 'lisp'); }
    };
    $('#paste-lisp').onclick = () => { setTarget('acad'); $('#editor').value = ''; $('#edit-wrap').hidden = false; $('#code-wrap').hidden = true; $('#editor').placeholder = 'Wklej tutaj skrypt AutoLISP i kliknij „Przelicz z kodu”'; $('#editor').focus(); };
    $('#load-sample').onclick = () => { S.nameTouched = false; loadLisp(SAMPLE_LISP, 'sample'); toast('Wczytano przykład'); };
    $('#edit').onclick = openEditor;
    $('#cancel').onclick = closeEditor;
    $('#apply').onclick = () => {
      const text = $('#editor').value;
      if (!text.trim()) { toast('Edytor jest pusty'); return; }
      S.lastLispText = text;
      const ok = loadLisp(text, 'edit');
      if (ok) closeEditor();
      else toast('Skrypt ma błędy — szczegóły w weryfikacji');
    };
    $('#copy').onclick = () => copyText(S.target === 'acad' ? S.lisp : S.py, S.target === 'acad' ? 'Skopiowano kod AutoLISP' : 'Skopiowano skrypt Fusion');
    $('#dl').onclick = downloadZip;
    $('#pdf').onclick = downloadPdf;
    let nameTimer = null;
    $('#mname').addEventListener('input', () => {
      S.nameTouched = true;
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => { regenCode(); renderCode(); saveState(); }, 300);
    });
    $('#mname').addEventListener('change', () => { $('#mname').value = currentName(); regenCode(); renderCode(); saveState(); });
    $('#tier').onchange = saveState;
    $('#notes').onchange = saveState;
    $('#slider').oninput = e => { stopPlay(); showStep(+e.target.value); };
    $('#prev').onclick = () => { stopPlay(); showStep(S.step - 1); };
    $('#next').onclick = () => { stopPlay(); showStep(S.step + 1); };
    $('#play').onclick = togglePlay;
    $('#steps').addEventListener('click', e => {
      const li = e.target.closest('li');
      if (li) { stopPlay(); showStep(+li.dataset.i); }
    });
    $('#msgs').addEventListener('click', e => {
      const a = e.target.closest('a[data-op]');
      if (a) { e.preventDefault(); stopPlay(); showStep(+a.dataset.op + 1); }
    });
    $('#ov-btn').onclick = () => {
      const on = $('#ov-btn').getAttribute('aria-pressed') !== 'true';
      $('#ov-btn').setAttribute('aria-pressed', String(on));
      $('#overlay').hidden = !on || !S.images.length;
      $('#ov-ctl').hidden = $('#overlay').hidden;
      if (on && S.images.length) { $('#overlay').src = S.images[0].url; $('#overlay').style.opacity = $('#ov-op').value / 100; toast('Obróć model, żeby pokrywał się z rysunkiem (np. Izometria)'); }
    };
    $('#ov-op').oninput = () => { $('#overlay').style.opacity = $('#ov-op').value / 100; };
    document.querySelectorAll('.vgroup button[data-v]').forEach(b => {
      b.onclick = () => {
        if (!viewer) return;
        if (b.dataset.v === 'fit') viewer.fit();
        else viewer.setView(b.dataset.v === 'iso' && S.target === 'fusion' ? 'isoNE' : b.dataset.v);
      };
    });
    $('#copy-prompt').onclick = () => copyText(E.buildManualPrompt($('#notes').value), 'Skopiowano polecenie — wklej je w czacie z Claude razem z rysunkiem');
    $('#load-json').onclick = () => {
      const t = $('#json-in').value;
      if (!t.trim()) { toast('Wklej odpowiedź JSON'); return; }
      if (loadJsonText(t, 'json')) { $('#json-in').value = ''; toast('Wczytano model'); }
    };
    const onTheme = () => { if (viewer) { viewer.setStyle(S.target, isDark(), accentHex()); viewer.setGrid(S.ev && S.ev.bbox); showStep(S.step); } };
    if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onTheme);
    new MutationObserver(onTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  /* ---------------- start ---------------- */
  async function start() {
    $('#play').innerHTML = ICON.play;
    $('#prev').innerHTML = ICON.prev;
    $('#next').innerHTML = ICON.next;
    bind();
    const savedTarget = store.get('target');
    const savedName = store.get('name');
    const savedTier = store.get('tier');
    const savedNotes = store.get('notes');
    if (savedTier && ['complex', 'default', 'quick'].includes(savedTier)) $('#tier').value = savedTier;
    if (savedNotes) $('#notes').value = savedNotes;
    renderThumbs();
    if (window.THREE && window.CadViewer) viewer = window.CadViewer.create($('#viewer'));
    if (!viewer) {
      const vm = $('#vmsg');
      vm.hidden = false;
      vm.firstElementChild.textContent = 'Podgląd 3D jest niedostępny (brak WebGL lub biblioteki three.js). Kod i weryfikacja działają normalnie.';
    }
    setTarget(savedTarget === 'fusion' ? 'fusion' : 'acad');
    setStatus('Ładowanie silnika…', 'busy');
    const claudeReady = initClaude();
    await initEngine();
    if (viewer) viewer.setStyle(S.target, isDark(), accentHex());
    let restored = false;
    const saved = store.get('model');
    if (saved) {
      try {
        const o = JSON.parse(saved);
        const n = E.normalizeModel(o.model);
        if (!n.errors.length && n.model.ops.length) {
          if (savedName) { $('#mname').value = savedName; S.nameTouched = true; }
          loadModel(n.model, o.source === 'sample' ? 'sample' : 'restore', { errors: [], warnings: n.warnings.map(m => ({ msg: m })) }, { setName: false });
          restored = true;
        }
      } catch (e) { restored = false; }
    }
    if (!restored) showEmpty();
    store.set('analysis', '');
    if (viewer) viewer.setView(S.target === 'fusion' ? 'isoNE' : 'iso');
    await claudeReady;
  }

  start();
})();
