import asyncio, json, sys
sys.argv = sys.argv[:1]
exec(open('test/ai_flow4.py', encoding='utf-8').read().split('async def main():')[0])
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script(INIT)
        await pg.route('**/*', route)
        await pg.goto(URL)
        await pg.wait_for_function("/Gotowy|Dodaj rysunek/.test(document.querySelector('#status').textContent)", timeout=30000)
        await pg.wait_for_function("document.querySelector('#img-limit').textContent", timeout=15000)
        await pg.evaluate("window.__mode = 'hammer'")
        await pg.set_input_files('#file-img', 'test/photo_persp.jpg')
        await pg.wait_for_timeout(300)
        await pg.tap('#go')
        await pg.wait_for_timeout(250)
        await pg.locator('.c-draw').screenshot(path='shots/m4_progress.png')
        await pg.wait_for_function("window.__calls.length >= 1 && document.querySelector('#status').textContent !== 'Analiza…'", timeout=30000)
        await pg.wait_for_function("document.querySelector('#prog').hidden", timeout=30000)
        print('width', await pg.evaluate("document.documentElement.scrollWidth"), 'title', await pg.evaluate("document.querySelector('#mname').value"), 'errors', errs or 'none')
        await b.close()
asyncio.run(main())
