import asyncio, json, base64, io, zipfile, sys
from playwright.async_api import async_playwright
THREE = open('node_modules/three/build/three.min.js', encoding='utf-8').read()
URL = 'file://' + __import__('os').getcwd() + '/' + (sys.argv[1] if len(sys.argv) > 1 else 'pub/index.html')
exec(open('/tmp/models.py', encoding='utf-8').read())
ANALYSIS = {"source": "zdjęcie ekranu", "projection": "E", "projection_evidence": "symbol stożka", "views": ["przód — XZ", "góra — XY"],
  "elements": [{"what": "żebro przednie", "x": "12…52", "y": "−26…−18", "z": "12…52", "views": "przód + góra"}],
  "checks": [{"what": "12 + 96 + 12 = 120", "ok": True}], "derived": [{"what": "spadek", "value": 16.86, "formula": "120·tan(8°)"}],
  "origin": "narożnik", "symmetry": ["XZ w Y = 0"], "plan": ["1. półka", "2. ścianka"], "unclear": []}
M1 = json.loads(json.dumps(MODEL)); M1 = {"analysis": ANALYSIS, "dims": [{"value": "120", "axis": "X", "meaning": "długość półki", "confidence": "wysoka"}, {"value": "8°", "axis": "XZ", "meaning": "skos", "confidence": "niska"}], **M1}
HAMMER = {"analysis": {"source": "zdjęcie przedmiotu", "projection": "perspektywa", "pictorial": [1, -1, 0.6], "elements": [{"what": "obuch", "x": "−50…50"}], "unclear": ["brak wymiarów — przyjęto typowy młotek 500 g"]},
  "dims": [], "name": "mlotek", "title": "Młotek ślusarski (wymiary typowe)", "summary": "Młotek 500 g — wymiary przyjęte.", "assumptions": ["typowe wymiary młotka 500 g"], "confidence": "niska",
  "ops": [{"op": "box", "id": "b1", "p": [-50, -13, 0], "l": 100, "w": 26, "h": 26, "note": "obuch"},
          {"op": "chamfer", "id": "b1", "axis": "Y", "at": [50, 0, 26], "toward": ["-X", "-Z"], "d": 3, "from": -13, "to": 13},
          {"op": "cyl", "id": "b2", "p": [0, 0, -280], "r": 14, "h": 282, "note": "trzonek"},
          {"op": "union", "id": "b1", "tools": ["b2"]}]}
A_THIRD = json.loads(json.dumps(M1)); A_THIRD["analysis"]["projection"] = "A (third angle)"; A_THIRD["analysis"]["pictorial"] = [1, -1, 1]
BAD = json.loads(json.dumps(M1)); BAD["ops"].append({"op": "subtract", "id": "b1", "tools": ["b99"]})

INIT = """
window.__calls = []; window.__ans = %s; window.__mode = 'ok';
window.claude = { use: async (name) => {
  await new Promise(r => setTimeout(r, 50));
  if (name === 'sample') {
    const f = async (input, opts) => {
      const s = String(input);
      const stage = /POPRZEDNI MODEL \\(JSON\\)/.test(s) ? 0 : /JAK PORÓWNYWAĆ/.test(s) ? 2 : /PROTOKÓŁ ODCZYTU — wykonaj/.test(s) ? 1 : -1;
      window.__calls.push({ stage, images: opts.images ? opts.images.length : 0, types: opts.images ? opts.images.map(b => b.type) : [], len: s.length,
        layout: /metodzie europejskiej E/.test(s) ? 'E' : /metodzie amerykańskiej A/.test(s) ? 'A' : '', hasModel: /MODEL \\(operacje CSG/.test(s), hasAna: /ODCZYT RYSUNKU|POPRZEDNI ODCZYT/.test(s), cache: opts.cache });
      if (stage === 2 && opts.images && opts.images.length) { const b = opts.images[opts.images.length - 1]; const u8 = new Uint8Array(await b.arrayBuffer()); let q = ''; for (const c of u8) q += String.fromCharCode(c); window.__sheet = btoa(q); }
      const A = window.__ans, m = window.__mode;
      const ans = stage === 2 ? A.compare : stage === 0 ? A.m1 : m === 'hammer' ? A.hammer : m === 'third' ? A.third : m === 'bad' ? A.bad : A.m1;
      const text = JSON.stringify(ans);
      await new Promise(r => setTimeout(r, 250));
      opts.onText && opts.onText({ text: text.slice(0, 100), delta: text.slice(0, 100) });
      await new Promise(r => setTimeout(r, 150));
      return { text, truncated: false, modelTierApplied: opts.modelTier || 'default' };
    };
    f.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxInputBytes: 5242880, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] } });
    return f;
  }
  if (name === 'downloads') return { save: async ({ filename, data }) => { const u8 = new Uint8Array(await data.arrayBuffer()); let s = ''; for (const c of u8) s += String.fromCharCode(c); window.__saved = { filename, b64: btoa(s) }; return { status: 'saved' }; } };
  return null;
} };
""" % json.dumps({"m1": M1, "compare": COMPARE, "hammer": HAMMER, "third": A_THIRD, "bad": BAD})

async def route(r):
    u = r.request.url
    if 'three.min.js' in u: await r.fulfill(status=200, content_type='application/javascript', body=THREE)
    elif u.startswith('file://'): await r.continue_()
    else: await r.abort()

async def st(pg):
    return await pg.evaluate("""({status: document.querySelector('#status').textContent, title: document.querySelector('#mname').value,
      dims: document.querySelector('#dims').textContent, cmp: document.querySelector('#cmp-box').hidden ? '' : document.querySelector('#cmp-box').textContent.replace(/\\s+/g,' ').slice(0,90),
      stages: [...document.querySelectorAll('#stages li')].map(l => l.className || '-').join(','), verPill: document.querySelector('#ver-pill').textContent,
      note: document.querySelector('#ai-note').hidden ? '' : document.querySelector('#ai-note').textContent, anaPanel: !!document.querySelector('#ana-card') || /Analiza rysunku/i.test(document.body.innerText)})""")

async def run(pg, mode, n_calls, img='test/drawing.png'):
    await pg.evaluate(f"window.__mode = '{mode}'; window.__calls = []")
    await pg.set_input_files('#file-img', img)
    await pg.wait_for_timeout(200)
    await pg.click('#go')
    await pg.wait_for_function(f"window.__calls.length >= {n_calls} && document.querySelector('#prog').hidden", timeout=30000)
    await pg.wait_for_timeout(300)
    return await pg.evaluate('window.__calls'), await st(pg)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 1000})
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        await pg.add_init_script(INIT)
        await pg.route('**/*', route)
        await pg.goto(URL)
        await pg.wait_for_function("/Gotowy|Dodaj rysunek/.test(document.querySelector('#status').textContent)", timeout=30000)
        await pg.wait_for_function("document.querySelector('#img-limit').textContent", timeout=15000)
        print('0) go label:', await pg.text_content('#go'), '| compare checked', await pg.is_checked('#ana-compare'), '| analysis panel present', (await st(pg))['anaPanel'])
        c, s = await run(pg, 'ok', 2)
        print('1) one click:', [x['stage'] for x in c], 'imgs', [x['images'] for x in c], '| layout', c[1]['layout'], 'hasModel', c[1]['hasModel'], 'hasAna', c[1]['hasAna'], '|', json.dumps({k: s[k] for k in ('title', 'dims', 'stages', 'cmp', 'anaPanel')}, ensure_ascii=False))
        print('   dims table rows', await pg.locator('table.dimtab tbody tr').count())
        open('shots/compare_sheet4.png', 'wb').write(base64.b64decode(await pg.evaluate('window.__sheet')))
        await pg.click('#cmp-undo'); await pg.wait_for_timeout(300)
        print('   undo →', (await st(pg))['dims'])
        await pg.locator('.thumb .rm').first.click()
        c, s = await run(pg, 'hammer', 2, 'test/photo_persp.jpg')
        print('2) photo without dims:', [x['stage'] for x in c], json.dumps({k: s[k] for k in ('title', 'dims', 'status', 'note')}, ensure_ascii=False))
        await pg.locator('.thumb .rm').first.click()
        c, s = await run(pg, 'third', 2)
        print('3) third angle layout:', c[1]['layout'])
        open('shots/compare_sheet4_A.png', 'wb').write(base64.b64decode(await pg.evaluate('window.__sheet')))
        await pg.locator('.thumb .rm').first.click()
        c, s = await run(pg, 'bad', 2)
        print('4) model with errors → auto fix:', [x['stage'] for x in c], json.dumps({k: s[k] for k in ('verPill', 'stages')}, ensure_ascii=False))
        await pg.uncheck('#ana-compare')
        await pg.locator('.thumb .rm').first.click()
        c, s = await run(pg, 'ok', 1)
        await pg.wait_for_timeout(500)
        c = await pg.evaluate('window.__calls')
        print('5) compare off:', [x['stage'] for x in c], s['stages'])
        await pg.click('#dl')
        await pg.wait_for_function('window.__saved', timeout=10000)
        z = zipfile.ZipFile(io.BytesIO(base64.b64decode((await pg.evaluate('window.__saved'))['b64'])))
        print('6) zip:', z.namelist())
        await pg.screenshot(path='shots/flow4.png')
        print('errors:', errs or 'none')
        await b.close()
asyncio.run(main())
