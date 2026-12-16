/* Zamiennik window.claude (środowisko artefaktów claude.ai) dla wersji samodzielnej:
   'sample' → Anthropic Messages API z kluczem użytkownika (zapisany tylko w localStorage tej przeglądarki),
   'downloads' → zwykłe pobieranie pliku. W claude.ai prawdziwe window.claude ma pierwszeństwo. */
(function () {
  'use strict';
  if (window.claude) return;

  const KEY = 'rzutnik:apiKey';
  const MODELS = { quick: 'claude-haiku-5-5', default: 'claude-sonnet-5-5', complex: 'claude-opus-5-5' };
  const LIMITS = { images: { maxCount: 5, maxInputBytes: 5 * 1024 * 1024, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] } };

  const getKey = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  const setKey = v => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) { /* brak dostępu */ } };
  function askKey() {
    const v = window.prompt('Klucz API Anthropic (console.anthropic.com → API Keys).\nZostanie zapisany tylko w tej przeglądarce.', getKey());
    if (v !== null) setKey(v.trim());
    return getKey();
  }

  const fail = (code, message) => Object.assign(new Error(message || code), { code });
  const b64 = blob => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(fail('image_rejected'));
    r.readAsDataURL(blob);
  });

  function errCode(status, body) {
    if (status === 401 || status === 403) return 'bad_key';
    if (status === 429 || status === 529) return 'rate_limited';
    if (status === 413) return 'prompt_too_large';
    if (status === 400) return /image/i.test(body) ? 'image_rejected' : /too long|too large|exceed/i.test(body) ? 'prompt_too_large' : 'invalid_request';
    return 'upstream_error';
  }

  async function sample(prompt, opts) {
    opts = opts || {};
    const key = getKey() || askKey();
    if (!key) throw fail('bad_key');
    const model = MODELS[opts.modelTier] || MODELS.default;
    const content = [];
    for (const im of opts.images || []) {
      const type = LIMITS.images.mediaTypes.includes(im.type) ? im.type : 'image/jpeg';
      content.push({ type: 'image', source: { type: 'base64', media_type: type, data: await b64(im) } });
    }
    content.push({ type: 'text', text: prompt });
    const body = { model, max_tokens: 64000, stream: true, messages: [{ role: 'user', content }] };
    const headers = {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
    };
    // Opus/Sonnet: przy odmowie klasyfikatora API samo ponawia na modelu zapasowym
    if (model !== MODELS.quick) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }

    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body), signal: opts.signal });
    } catch (e) {
      throw fail(e && e.name === 'AbortError' ? 'cancelled' : 'upstream_error', e && e.message);
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      const code = errCode(res.status, t);
      if (code === 'bad_key') setKey('');
      throw fail(code, t.slice(0, 300));
    }

    let text = '', stop = null, buf = '';
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const ev = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const line = ev.split('\n').find(l => l.startsWith('data:'));
          if (!line) continue;
          let d;
          try { d = JSON.parse(line.slice(5)); } catch (e) { continue; }
          if (d.type === 'content_block_delta' && d.delta && d.delta.type === 'text_delta') {
            text += d.delta.text;
            if (opts.onText) opts.onText({ text });
          } else if (d.type === 'message_delta' && d.delta) {
            stop = d.delta.stop_reason || stop;
          } else if (d.type === 'error') {
            throw fail(d.error && d.error.type === 'overloaded_error' ? 'rate_limited' : 'upstream_error', d.error && d.error.message);
          }
        }
      }
    } catch (e) {
      if (e && e.code) throw e;
      throw fail(e && e.name === 'AbortError' ? 'cancelled' : 'upstream_error', e && e.message);
    }
    if (stop === 'refusal') throw fail('refused');
    if (!text.trim()) throw fail('empty_completion');
    return { text, truncated: stop === 'max_tokens' };
  }
  sample.limits = async () => LIMITS;

  const downloads = {
    async save({ filename, data }) {
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { status: 'saved' };
    },
  };

  window.claude = { use: async name => (name === 'sample' ? sample : name === 'downloads' ? downloads : null) };

  // przycisk do zmiany/usunięcia klucza
  document.addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn sm';
    b.textContent = 'Klucz API';
    b.title = 'Ustaw lub zmień klucz API Anthropic (pusty = usuń)';
    b.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:50';
    b.onclick = askKey;
    document.body.appendChild(b);
  });
})();
