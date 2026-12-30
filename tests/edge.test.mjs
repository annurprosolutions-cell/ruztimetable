import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import worker from '../edge/worker.js';

// HTMLRewriter ialah API runtime Cloudflare, tiada dalam Node: tiruan minimum yang menyokong prepend() pada <head>
globalThis.HTMLRewriter = class {
  on(sel, h) { (this.hs = this.hs || {})[sel] = h; return this; }
  transform(res) {
    const sel = 'head', h = this.hs.head, lm = this.hs['link[rel="manifest"]'];
    const body = new ReadableStream({ async start(c) {
      let t = await res.text(), ins = '';
      t = t.replace(/(<link rel="manifest" href=")[^"]*/, (m, a) => { let v = ''; lm.element({ setAttribute: (k, x) => { assert.strictEqual(k, 'href'); v = x; } }); return a + v; });
      h.element({ prepend: (x, o) => { assert.deepStrictEqual(o, { html: true }); ins += x; } });
      c.enqueue(new TextEncoder().encode(t.replace(`<${sel}>`, `<${sel}>` + ins))); c.close();
    } });
    return new Response(body, { status: res.status, headers: res.headers });
  }
};

const HTML = '<!doctype html><html><head><meta charset="utf-8"><title>x</title><link rel="manifest" href="manifest.webmanifest"></head><body><div id="app"></div></body></html>';
const seen = [];
const env = {
  ASSETS: { fetch: async (req) => {
    seen.push(new URL(req.url).pathname);
    const p = new URL(req.url).pathname;
    if (p === '/') return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (p === '/manifest.webmanifest') return new Response(fs.readFileSync(new URL('../manifest.webmanifest', import.meta.url)), { headers: { 'content-type': 'application/manifest+json' } });
    if (p === '/config.js') return new Response('window.X=1', { headers: { 'content-type': 'text/javascript' } });
    return new Response('tiada', { status: 404 });
  } }
};
const get = (path, method = 'GET') => worker.fetch(new Request('https://annurtimetable.com' + path, { method }), env);

test('/s/<nama>: index.html dengan <base href="/"> disuntik di awal <head>', async () => {
  for (const p of ['/s/smkwakanda', '/s/smkwakanda/', '/s/smk-wakanda-2']) {
    const r = await get(p);
    assert.strictEqual(r.status, 200, p);
    const t = await r.text();
    assert.ok(t.includes('<head><base href="/"><meta charset="utf-8">'), t);
    assert.strictEqual(r.headers.get('cache-control'), 'no-cache');
    assert.match(r.headers.get('content-type'), /text\/html/);
  }
  assert.ok(seen.every((p) => p === '/'), 'sentiasa minta "/" (bukan /index.html yang dialihkan)');
});

test('/s/<nama>: manifest sendiri supaya ikon skrin utama membuka pautan sekolah', async () => {
  assert.ok((await (await get('/s/smk-wakanda/')).text()).includes('<link rel="manifest" href="/s/smk-wakanda/manifest.webmanifest">'));
  const r = await get('/s/SMK-Wakanda/manifest.webmanifest'), m = await r.json();
  assert.match(r.headers.get('content-type'), /manifest\+json/);
  assert.deepStrictEqual([m.start_url, m.scope, m.id, m.name], ['/s/smk-wakanda', '/', '/', 'Annur Time Table']);
  assert.ok(m.icons.length && m.icons.every((i) => i.src.startsWith('/icons/')));
});

test('selain /s/<nama>: dilayan terus oleh fail statik tanpa diubah', async () => {
  seen.length = 0;
  assert.strictEqual(await (await get('/config.js')).text(), 'window.X=1');
  assert.strictEqual((await get('/tiada')).status, 404);
  assert.strictEqual((await get('/s/a/b')).status, 404, 'laluan lebih dalam bukan pautan sekolah');
  assert.strictEqual((await get('/s')).status, 404);
  assert.strictEqual(await (await get('/')).text(), HTML, 'laman utama tidak disentuh');
  assert.ok(!(await (await get('/')).text()).includes('<base'));
  assert.strictEqual((await worker.fetch(new Request('https://annurtimetable.com/s/smkwakanda', { method: 'POST' }), env)).status, 404, 'hanya GET');
});

test('/artikel/*: diproksi ke Worker lesen, laluan lain tidak', async () => {
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { calls.push([String(u), o && o.redirect]); return new Response('<h1>artikel</h1>', { headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=60' } }); };
  try {
    const r = await worker.fetch(new Request('https://annurtimetable.com/artikel/cara-agih/?a=1'), {}, {});
    assert.strictEqual(await r.text(), '<h1>artikel</h1>');
    assert.deepStrictEqual(calls[0], ['https://jadual-sekolah-lesen.annurprosolutions.workers.dev/artikel/cara-agih/?a=1', 'manual']);
    await worker.fetch(new Request('https://annurtimetable.com/artikel'), { LICENSE_URL: 'https://lesen.test/' }, {});
    assert.strictEqual(calls[1][0], 'https://lesen.test/artikel');
    seen.length = 0;
    await get('/artikelku');
    assert.deepStrictEqual(seen, ['/artikelku']);
    assert.strictEqual(calls.length, 2);
  } finally { globalThis.fetch = real; }
});
