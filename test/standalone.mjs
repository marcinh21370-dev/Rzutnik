// Test przeglądarkowy wersji samodzielnej (dist/local.html): silnik, przykład i zamiennik window.claude (API podstawione).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import http from 'node:http';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';

const root = new URL('..', import.meta.url).pathname;

// 2) strona w przeglądarce
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, s) => {
  try { const f = join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); const b = readFileSync(f); s.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); s.end(b); }
  catch (e) { s.writeHead(404); s.end(); }
}).listen(0);
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch();
try {
  const pg = await br.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://localhost:${srv.address().port}/dist/local.html`);
  await pg.waitForFunction(() => document.querySelector('#engine').textContent.trim() !== '', null, { timeout: 20000 });
  assert.equal(await pg.textContent('#engine'), 'Manifold');
  await pg.click('#load-sample');
  await pg.waitForFunction(() => !document.querySelector('#code').hidden);
  assert.match(await pg.textContent('#code'), /_\.BOX/);
  assert.deepEqual(errs, []);
  assert.ok(await pg.evaluate(() => !!window.THREE && !!document.querySelector('#viewer canvas')), 'podgląd 3D (three.js wbudowane)');
  console.log('strona OK:', await pg.textContent('#dims'));
  // zamiennik window.claude: strumień SSE z podstawionego API
  await pg.route('https://api.anthropic.com/v1/messages', rt => rt.fulfill({ status: 200, contentType: 'text/event-stream', body:
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"{\\"ok\\":"}}\n\n' +
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"1}"}}\n\n' +
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n' }));
  const out = await pg.evaluate(async () => { localStorage.setItem('rzutnik:apiKey', 'test'); const s = await window.claude.use('sample'); return s('hej', { images: [new Blob(['x'], { type: 'image/png' })] }); });
  assert.deepEqual(out, { text: '{"ok":1}', truncated: false });
  await pg.route('https://api.anthropic.com/v1/messages', rt => rt.fulfill({ status: 401, body: '{}' }));
  const code = await pg.evaluate(async () => { const s = await window.claude.use('sample'); try { await s('hej', {}); } catch (e) { return e.code; } });
  assert.equal(code, 'bad_key');
  console.log('zamiennik Claude OK');
  // publikowana strona (pub/) musi dać się zainstalować jako aplikacja
  const pw = await br.newPage();
  await pw.goto(`http://localhost:${srv.address().port}/pub/`);
  await pw.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await pw.context().newCDPSession(pw);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors, []);
  console.log('instalacja (PWA) OK');
} finally { await br.close(); srv.close(); }
