const fs = require('fs');
const path = require('path');
const R = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
require('./build-engine.js');
const guard = (name, s) => {
  if (/<\/script/i.test(s)) { console.log('escaping </script in', name); s = s.replace(/<\/script/gi, '<\\/script'); }
  if (/<!--/.test(s)) console.log('WARN: <!-- in', name);
  return s;
};
let html = R('src/index.html');
const wasm = fs.readFileSync(path.join(__dirname, 'node_modules/manifold-3d/manifold.wasm')).toString('base64');
let mf = R('node_modules/manifold-3d/manifold.js');
if (!/export default Module;/.test(mf)) throw new Error('manifold.js: brak export default');
mf = mf.replace(/export default Module;/, 'window.__manifoldFactory = Module;');
const parts = {
  '/*__STYLE__*/': R('src/style.css'),
  '/*__THREE__*/': guard('three', R('node_modules/three/build/three.min.js')), // wbudowane: podgląd 3D działa offline
  '/*__ENGINE__*/': guard('engine', R('dist/engine.js')),
  '/*__VIEWER__*/': guard('viewer', R('src/viewer.js')),
  '/*__WASM__*/': wasm,
  '/*__MANIFOLD__*/': guard('manifold', mf),
  '/*__SHIM__*/': guard('shim', R('src/claude-shim.js')),
  '/*__APP__*/': guard('app', R('src/app.js')),
};
for (const [k, v] of Object.entries(parts)) {
  if (!html.includes(k)) throw new Error('brak znacznika ' + k);
  html = html.split(k).join(v);
}
fs.writeFileSync(path.join(__dirname, 'dist/rzutnik.html'), html);
const skeleton = `<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Rzutnik</title><link rel=manifest href=manifest.webmanifest><meta name=theme-color content="#B42A22"><link rel=icon type=image/png href=icon-192.png><link rel=apple-touch-icon href=apple-touch-icon.png><meta name=apple-mobile-web-app-capable content=yes><meta name=apple-mobile-web-app-title content=Rzutnik><script>if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});</script><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${html}</body></html>`;
fs.writeFileSync(path.join(__dirname, 'dist/local.html'), skeleton);
fs.mkdirSync(path.join(__dirname, 'pub'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'pub/index.html'), skeleton); // publikowany plik = testowany plik
for (const f of fs.readdirSync(path.join(__dirname, 'src/pwa'))) fs.copyFileSync(path.join(__dirname, 'src/pwa', f), path.join(__dirname, 'pub', f)); // manifest, ikony, service worker → instalowalna aplikacja
console.log('rzutnik.html', (html.length / 1024).toFixed(0), 'KB');
