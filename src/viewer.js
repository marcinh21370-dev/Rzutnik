/* ===== viewer.js : podgląd 3D (three.js r128, kamera ortogonalna, Z w górę) ===== */
window.CadViewer = (function () {
  'use strict';

  const STYLES = {
    acad: { body: 0xA9BCD6, bodyDark: 0x8FA6C4, edge: 0x1D2A3B, edgeDark: 0x0B1320, sky: 0xFFF4DD, ground: 0x6C83A6, rough: 0.72, metal: 0.0 },
    fusion: { body: 0xCDD1D5, bodyDark: 0xB9BEC4, edge: 0x2A2E33, edgeDark: 0x111316, sky: 0xFFFFFF, ground: 0x8A9096, rough: 0.48, metal: 0.12 },
  };
  const VIEWS = {
    iso: [-1, -1, 1], isoNE: [1, -1, 1], front: [0, -1, 0], top: [0, 0, 1], right: [1, 0, 0],
  };

  function cssColor(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function create(host) {
    const canvas = document.createElement('canvas');
    canvas.className = 'gl';
    host.appendChild(canvas);
    const triad = document.createElement('canvas');
    triad.className = 'triad';
    host.appendChild(triad);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch (e) {
      return null;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6);
    camera.up.set(0, 0, 1);
    scene.add(camera);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.62);
    hemi.position.set(0, 0, 1);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 0.62);
    key.position.set(-0.35, 0.55, 1);
    camera.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.18);
    fill.position.set(0.6, -0.3, 0.4);
    camera.add(fill);

    const groupModel = new THREE.Group();
    const groupGhost = new THREE.Group();
    const groupGrid = new THREE.Group();
    scene.add(groupGrid, groupModel, groupGhost);

    const st = {
      target: new THREE.Vector3(0, 0, 0), theta: -Math.PI * 3 / 4, phi: Math.asin(1 / Math.sqrt(3)), halfH: 120,
      style: 'acad', dark: false, accent: 0xB42A22, needs: true, size: 200, fitBox: null,
    };
    const geoCache = new Map();
    let disposeList = [];

    function dirVec() {
      return new THREE.Vector3(Math.cos(st.phi) * Math.cos(st.theta), Math.cos(st.phi) * Math.sin(st.theta), Math.sin(st.phi));
    }
    function updateCamera() {
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      const aspect = w / h;
      const d = dirVec();
      camera.position.copy(st.target).addScaledVector(d, st.size * 4 + 1000);
      camera.up.set(0, 0, 1);
      if (Math.abs(d.z) > 0.9999) camera.up.set(-Math.cos(st.theta), -Math.sin(st.theta), 0);
      camera.lookAt(st.target);
      camera.left = -st.halfH * aspect; camera.right = st.halfH * aspect;
      camera.top = st.halfH; camera.bottom = -st.halfH;
      camera.updateProjectionMatrix();
    }
    function resize() {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      const r = Math.min(2, window.devicePixelRatio || 1);
      triad.width = Math.round(72 * r); triad.height = Math.round(72 * r);
      request();
    }
    function request() { st.needs = true; }
    function loop() {
      if (st.needs) {
        st.needs = false;
        updateCamera();
        renderer.render(scene, camera);
        drawTriad();
      }
      requestAnimationFrame(loop);
    }

    function drawTriad() {
      const ctx = triad.getContext('2d');
      const W = triad.width, H = triad.height;
      ctx.clearRect(0, 0, W, H);
      const m = camera.matrixWorldInverse;
      const axes = [
        { v: new THREE.Vector3(1, 0, 0), c: '#D2463C', n: 'X' },
        { v: new THREE.Vector3(0, 1, 0), c: '#3E9A57', n: 'Y' },
        { v: new THREE.Vector3(0, 0, 1), c: '#3C74C9', n: 'Z' },
      ].map(a => { const p = a.v.clone().transformDirection(m); return Object.assign(a, { p }); }).sort((a, b) => a.p.z - b.p.z);
      const cx = W / 2, cy = H / 2, L = W * 0.33;
      ctx.lineWidth = Math.max(1.5, W / 40);
      ctx.font = `600 ${Math.round(W / 6.5)}px ${getComputedStyle(document.body).getPropertyValue('--f-mono') || 'monospace'}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const a of axes) {
        ctx.strokeStyle = a.c; ctx.fillStyle = a.c;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + a.p.x * L, cy - a.p.y * L); ctx.stroke();
        ctx.fillText(a.n, cx + a.p.x * (L + W * 0.12), cy - a.p.y * (L + W * 0.12));
      }
    }

    /* ---------- interakcja ---------- */
    const pointers = new Map();
    let mode = null, last = null, pinch = null;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        mode = (e.button === 2 || e.button === 1 || e.shiftKey) ? 'pan' : 'rot';
        last = { x: e.clientX, y: e.clientY };
      } else if (pointers.size === 2) {
        mode = 'pinch';
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, halfH: st.halfH };
      }
    });
    canvas.addEventListener('pointermove', e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (mode === 'rot' && last) {
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        st.theta -= dx * 0.0085;
        st.phi = Math.max(-Math.PI / 2 + 1e-4, Math.min(Math.PI / 2 - 1e-4, st.phi + dy * 0.0085));
        last = { x: e.clientX, y: e.clientY };
        request();
      } else if (mode === 'pan' && last) {
        panBy(e.clientX - last.x, e.clientY - last.y);
        last = { x: e.clientX, y: e.clientY };
      } else if (mode === 'pinch' && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        panBy(cx - pinch.cx, cy - pinch.cy);
        pinch.cx = cx; pinch.cy = cy;
        if (pinch.d > 0 && d > 0) { st.halfH = Math.max(0.5, Math.min(1e5, pinch.halfH * pinch.d / d)); request(); }
      }
    });
    const up = e => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) { mode = null; last = null; pinch = null; }
      else if (pointers.size === 1) { const p = [...pointers.values()][0]; mode = 'rot'; last = { x: p.x, y: p.y }; pinch = null; }
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('dblclick', () => fit());
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const sy = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      updateCamera();
      const aspect = rect.width / rect.height;
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const before = st.target.clone().addScaledVector(right, sx * st.halfH * aspect).addScaledVector(upv, sy * st.halfH);
      const k = Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016))));
      st.halfH = Math.max(0.5, Math.min(1e5, st.halfH * k));
      st.target.copy(before).addScaledVector(right, -sx * st.halfH * aspect).addScaledVector(upv, -sy * st.halfH);
      request();
    }, { passive: false });

    function panBy(dx, dy) {
      updateCamera();
      const h = canvas.clientHeight || 1;
      const s = (2 * st.halfH) / h;
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      st.target.addScaledVector(right, -dx * s).addScaledVector(upv, dy * s);
      request();
    }

    /* ---------- treść ---------- */
    function materials() {
      const S = STYLES[st.style];
      return {
        body: new THREE.MeshStandardMaterial({ color: st.dark ? S.bodyDark : S.body, roughness: S.rough, metalness: S.metal, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
        edge: new THREE.LineBasicMaterial({ color: st.dark ? 0x05080b : S.edge }),
        hl: new THREE.MeshStandardMaterial({ color: 0xF2A93B, roughness: 0.6, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, emissive: 0x6a4300, emissiveIntensity: 0.18 }),
        hlEdge: new THREE.LineBasicMaterial({ color: st.dark ? 0x05080b : 0x1a1a1a }),
        ghostSub: new THREE.MeshBasicMaterial({ color: 0xE0453B, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }),
        ghostSubEdge: new THREE.LineBasicMaterial({ color: 0xE0453B, transparent: true, opacity: 0.9 }),
        ghostAdd: new THREE.MeshBasicMaterial({ color: 0x2F9A5C, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }),
        ghostAddEdge: new THREE.LineBasicMaterial({ color: 0x2F9A5C, transparent: true, opacity: 0.9 }),
      };
    }
    let mats = materials();

    function geoFor(rd) {
      let g = geoCache.get(rd);
      if (!g) {
        const mesh = new THREE.BufferGeometry();
        mesh.setAttribute('position', new THREE.BufferAttribute(rd.positions, 3));
        mesh.setAttribute('normal', new THREE.BufferAttribute(rd.normals, 3));
        mesh.computeBoundingBox();
        const edges = new THREE.BufferGeometry();
        edges.setAttribute('position', new THREE.BufferAttribute(rd.edges, 3));
        g = { mesh, edges };
        geoCache.set(rd, g);
      }
      return g;
    }

    function clearGroup(grp) {
      while (grp.children.length) grp.remove(grp.children[0]);
    }

    /* items: [{rd, role: 'body'|'hl'|'sub'|'add'}] */
    function setItems(items) {
      clearGroup(groupModel);
      clearGroup(groupGhost);
      for (const it of items) {
        const g = geoFor(it.rd);
        let m, e, grp = groupModel;
        if (it.role === 'hl') { m = mats.hl; e = mats.hlEdge; }
        else if (it.role === 'sub') { m = mats.ghostSub; e = mats.ghostSubEdge; grp = groupGhost; }
        else if (it.role === 'add') { m = mats.ghostAdd; e = mats.ghostAddEdge; grp = groupGhost; }
        else { m = mats.body; e = mats.edge; }
        const mesh = new THREE.Mesh(g.mesh, m);
        if (grp === groupGhost) mesh.renderOrder = 2;
        grp.add(mesh);
        const lines = new THREE.LineSegments(g.edges, e);
        if (grp === groupGhost) lines.renderOrder = 3;
        grp.add(lines);
      }
      request();
    }

    function clearCache() {
      for (const g of geoCache.values()) { g.mesh.dispose(); g.edges.dispose(); }
      geoCache.clear();
      clearGroup(groupModel); clearGroup(groupGhost);
      request();
    }

    function setGrid(bbox) {
      clearGroup(groupGrid);
      disposeList.forEach(d => d.dispose());
      disposeList = [];
      if (!bbox) return;
      const span = Math.max(bbox[3] - bbox[0], bbox[4] - bbox[1], 1);
      const step = span > 1200 ? 100 : span > 600 ? 50 : span > 240 ? 20 : span > 60 ? 10 : span > 24 ? 5 : 1;
      const major = step * 5;
      const pad = major;
      const x0 = Math.floor((Math.min(bbox[0], 0) - pad) / major) * major, x1 = Math.ceil((Math.max(bbox[3], 0) + pad) / major) * major;
      const y0 = Math.floor((Math.min(bbox[1], 0) - pad) / major) * major, y1 = Math.ceil((Math.max(bbox[4], 0) + pad) / major) * major;
      const minor = [], maj = [];
      for (let x = x0; x <= x1 + 1e-9; x += step) (Math.abs(x % major) < 1e-9 ? maj : minor).push(x, y0, 0, x, y1, 0);
      for (let y = y0; y <= y1 + 1e-9; y += step) (Math.abs(y % major) < 1e-9 ? maj : minor).push(x0, y, 0, x1, y, 0);
      const mk = (arr, color, opacity) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
        disposeList.push(g, m);
        const l = new THREE.LineSegments(g, m);
        l.renderOrder = -1;
        return l;
      };
      const gc = st.dark ? 0xE2E8E4 : 0x18211E;
      groupGrid.add(mk(minor, gc, st.dark ? 0.07 : 0.09));
      groupGrid.add(mk(maj, gc, st.dark ? 0.16 : 0.2));
      const L = Math.max(span * 0.12, step * 2);
      const ax = (to, color) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0].concat(to.map(v => v * L)), 3));
        const m = new THREE.LineBasicMaterial({ color });
        disposeList.push(g, m);
        return new THREE.Line(g, m);
      };
      groupGrid.add(ax([1, 0, 0], 0xD2463C), ax([0, 1, 0], 0x3E9A57), ax([0, 0, 1], 0x3C74C9));
      request();
    }

    function fit(box, keepView) {
      if (box) st.fitBox = box;
      const b = st.fitBox;
      if (!b) return;
      const c = new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
      st.target.copy(c);
      st.size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2], 1);
      updateCamera();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      let mx = 0, my = 0;
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Vector3(i & 1 ? b[3] : b[0], i & 2 ? b[4] : b[1], i & 4 ? b[5] : b[2]).sub(c);
        mx = Math.max(mx, Math.abs(p.dot(right)));
        my = Math.max(my, Math.abs(p.dot(upv)));
      }
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      const aspect = w / h;
      st.halfH = Math.max(my, mx / aspect) * 1.28 + 1;
      // zostaw miejsce na paski u góry i u dołu
      st.target.addScaledVector(upv, -st.halfH * 0.04);
      request();
    }

    function setView(name) {
      const v = VIEWS[name] || VIEWS.iso;
      const n = Math.hypot(v[0], v[1], v[2]);
      st.phi = Math.asin(v[2] / n);
      st.theta = (Math.abs(v[0]) + Math.abs(v[1]) < 1e-9) ? -Math.PI / 2 : Math.atan2(v[1], v[0]);
      fit();
    }

    function setStyle(style, dark, accent) {
      st.style = style; st.dark = !!dark;
      if (accent !== undefined) st.accent = accent;
      const S = STYLES[style];
      hemi.color.setHex(S.sky);
      hemi.groundColor.setHex(S.ground);
      renderer.setClearColor(new THREE.Color(cssColor('--viewer', '#dfe4dd')), 1);
      mats = materials();
      request();
    }

    new ResizeObserver(resize).observe(host);
    resize();
    requestAnimationFrame(loop);

    /* Render do arkusza: rzut prostokątny (dir = kierunek od celu do obserwatora), skala halfH, tło białe.
       mode 'line' = białe ściany + czarne krawędzie (rysunek), 'shade' = cieniowany jak w AutoCAD. */
    function capture(o) {
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6);
      const d = new THREE.Vector3(o.dir[0], o.dir[1], o.dir[2]).normalize();
      const tgt = new THREE.Vector3(o.target[0], o.target[1], o.target[2]);
      cam.position.copy(tgt).addScaledVector(d, st.size * 4 + 1000);
      cam.up.set(o.up[0], o.up[1], o.up[2]);
      cam.lookAt(tgt);
      const aspect = o.w / o.h;
      cam.left = -o.halfH * aspect; cam.right = o.halfH * aspect; cam.top = o.halfH; cam.bottom = -o.halfH;
      cam.updateProjectionMatrix();
      const k2 = new THREE.DirectionalLight(0xffffff, 0.62); k2.position.set(-0.35, 0.55, 1); cam.add(k2);
      const f2 = new THREE.DirectionalLight(0xffffff, 0.18); f2.position.set(0.6, -0.3, 0.4); cam.add(f2);
      scene.add(cam);
      const swaps = [];
      const white = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const shade = new THREE.MeshStandardMaterial({ color: 0xC9D3DE, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const black = new THREE.LineBasicMaterial({ color: 0x111111 });
      groupModel.children.forEach(ch => { swaps.push([ch, ch.material]); ch.material = ch.isMesh ? (o.mode === 'line' ? white : shade) : black; });
      const vis = [groupGrid.visible, groupGhost.visible, key.intensity, fill.intensity, hemi.intensity];
      groupGrid.visible = false; groupGhost.visible = false; key.intensity = 0; fill.intensity = 0;
      const prevPR = renderer.getPixelRatio();
      const prevSize = new THREE.Vector2(); renderer.getSize(prevSize);
      const prevClear = renderer.getClearColor(new THREE.Color()).getHex();
      renderer.setPixelRatio(1);
      renderer.setSize(o.w, o.h, false);
      renderer.setClearColor(0xffffff, 1);
      renderer.render(scene, cam);
      const out = document.createElement('canvas');
      out.width = o.w; out.height = o.h;
      out.getContext('2d').drawImage(renderer.domElement, 0, 0);
      swaps.forEach(([ch, m]) => { ch.material = m; });
      [groupGrid.visible, groupGhost.visible, key.intensity, fill.intensity, hemi.intensity] = vis;
      scene.remove(cam);
      white.dispose(); shade.dispose(); black.dispose();
      renderer.setPixelRatio(prevPR);
      renderer.setSize(prevSize.x, prevSize.y, false);
      renderer.setClearColor(prevClear, 1);
      request();
      return out;
    }

    return {
      setItems, clearCache, setGrid, fit, setView, setStyle, request, capture,
      refreshMaterials() { mats = materials(); },
      get canvas() { return canvas; },
    };
  }

  return { create, VIEWS };
})();
