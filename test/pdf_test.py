import asyncio, json, base64, io, zipfile
from playwright.async_api import async_playwright
THREE = open('node_modules/three/build/three.min.js', encoding='utf-8').read()
URL = 'file://dist/local.html'
ANSWER = json.dumps({
  "name": "wspornik_L", "title": "Wspornik kątowy L", "summary": "Kątownik 120×60×80 o grubości 12 mm z otworami Ø10 i Ø12 oraz zaokrągleniami.",
  "assumptions": ["Promień wewnętrzny R6 przyjęty z typowego gięcia"],
  "features": [{"feature": "Otwór Ø10 poziomy", "where": "ścianka, Z = 50"}, {"feature": "Naroża R10 ×2", "where": "koniec półki"}],
  "expected": {"bbox": [0, -30, 0, 120, 30, 80], "volume": 133008.9},
  "confidence": "wysoka",
  "ops": [
    {"op":"box","id":"b1","p":[0,-30,0],"l":120,"w":60,"h":12,"note":"półka"},
    {"op":"box","id":"b2","p":[0,-30,12],"l":12,"w":60,"h":68,"note":"ścianka"},
    {"op":"union","id":"b1","tools":["b2"]},
    {"op":"cyl","id":"b3","p":[-1,0,50],"r":5,"h":14,"axis":"X","note":"otwór Ø10 w ściance"},
    {"op":"cyl","id":"b4","p":[80,0,-1],"r":6,"h":14,"note":"otwór Ø12 w półce"},
    {"op":"subtract","id":"b1","tools":["b3","b4"]},
    {"op":"fillet","id":"b1","axis":"Z","at":[120,30,0],"toward":["-X","-Y"],"r":10,"from":0,"to":12,"kind":"convex","note":"R10"},
    {"op":"fillet","id":"b1","axis":"Z","at":[120,-30,0],"toward":["-X","+Y"],"r":10,"from":0,"to":12,"kind":"convex","note":"R10"},
    {"op":"fillet","id":"b1","axis":"Y","at":[12,0,12],"toward":["+X","+Z"],"r":6,"from":-30,"to":30,"kind":"concave","note":"R6 wewnętrzne"},
    {"op":"wedge","id":"b5","p":[12,-4,12],"l":40,"w":8,"h":40,"full":["-X","-Z"],"note":"żebro"},
    {"op":"union","id":"b1","tools":["b5"]}
  ]}, ensure_ascii=False)

INIT = """
window.__calls = []; window.__answer = %s;
window.claude = { use: async (name) => {
  await new Promise(r => setTimeout(r, 50));
  if (name === 'sample') {
    const f = async (input, opts) => {
      window.__calls.push({ head: String(input).slice(0, 80), hasPrev: /POPRZEDNI MODEL/.test(input), problems: /PROBLEMY WYKRYTE/.test(input), images: opts.images ? opts.images.length : 0, sizes: opts.images ? opts.images.map(b => b.size) : [], tier: opts.modelTier, cache: opts.cache, len: String(input).length });
      const text = window.__answer;
      await new Promise(r => setTimeout(r, 400));
      opts.onText && opts.onText({ text: text.slice(0, 120), delta: text.slice(0, 120) });
      await new Promise(r => setTimeout(r, 300));
      opts.onText && opts.onText({ text, delta: text.slice(120) });
      return { text, truncated: false, modelTierApplied: opts.modelTier || 'default' };
    };
    f.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 20, maxInputBytes: 20971520, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] } });
    return f;
  }
  if (name === 'downloads') return { save: async ({ filename, data }) => { const u8 = new Uint8Array(await data.arrayBuffer()); let s = ''; for (const c of u8) s += String.fromCharCode(c); window.__saved = { filename, b64: btoa(s) }; return { status: 'saved' }; } };
  return null;
} };
""" % json.dumps(ANSWER)

async def route(r):
    u = r.request.url
    if 'three.min.js' in u: await r.fulfill(status=200, content_type='application/javascript', body=THREE)
    elif u.startswith('file://'): await r.continue_()
    else: await r.abort()


import base64
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900})
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script(INIT)
        await pg.route('**/*', route)
        await pg.goto(URL)
        await pg.wait_for_function("/Gotowy/.test(document.querySelector('#status').textContent)", timeout=30000)
        await pg.wait_for_function("!document.querySelector('#pdf').hidden && !document.querySelector('#pdf').disabled", timeout=15000)
        await pg.click('#pdf')
        await pg.wait_for_function("window.__saved", timeout=60000)
        sv = await pg.evaluate('window.__saved')
        open('test/sheet.pdf','wb').write(base64.b64decode(sv['b64']))
        print(sv['filename'], len(sv['b64'])*3//4, errs or 'no errors')
        await b.close()
asyncio.run(main())
