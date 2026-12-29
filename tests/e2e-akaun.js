// Ujian pelayar: tukar akaun Google pada skrin log masuk (guru lain guna akaun sekolah) tanpa mencampurkan data dua akaun.
// Jalankan: node tests/e2e-akaun.js
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs'), assert = require('assert');
const TT = require('../js/core.js');
['engine', 'sample', 'relief', 'brand', 'license', 'access', 'sheets'].forEach((x) => require(`../js/${x}.js`));
const { fakeSheets } = require('./helpers/fake-sheets.js');
const ROOT = path.resolve(__dirname, '..'), step = (m) => console.log('  ok  ' + m);
const SENDIRI = 'guru.sendiri@contoh.test', SEKOLAH = 'sekolah@contoh.test', KOSONG = 'baru@contoh.test';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };

(async () => {
  const server = http.createServer((q, r) => {
    let p = new URL(q.url, 'http://x').pathname; if (p === '/') p = '/index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  // setiap akaun ada Drive sendiri
  const drive = {}; [SENDIRI, SEKOLAH, KOSONG].forEach((m) => { drive[m] = fakeSheets('tok-' + m); });
  const seed = async (mail, school, pw) => {
    const s = TT.sample(); s.school.name = school; s.auth = { admin: await TT.hashPassword(pw) };
    const store = new TT.SheetStore({ fetch: drive[mail].fetch, token: async () => 'tok-' + mail });
    const g = await store.create(`Jadual Guru - ${school} (baca sahaja)`, ['Data']); s.school.guruSheet = g.id;
    const r = await store.create(`Jadual Sekolah - ${school}`);
    // id berbeza antara akaun, seperti Google sebenar
    for (const id of [g.id, r.id]) { const nid = id + mail.replace(/\W/g, ''); drive[mail].db.set(nid, drive[mail].db.get(id)); drive[mail].db.delete(id); if (id === g.id) s.school.guruSheet = nid; else r.id = nid; }
    await store.save(r.id, s, { updatedAt: '2026-12-01T00:00:00.000Z', by: 'lain', app: 'ujian' });
    return { id: r.id, guru: s.school.guruSheet };
  };
  const sek = await seed(SEKOLAH, 'SK Sekolah', 'sekolah123');
  const b = await chromium.launch();
  try {
    const open = async (expired) => {
      const ctx = await b.newContext({ viewport: { width: 820, height: 1100 }, serviceWorkers: 'block' }), pg = await ctx.newPage(), errors = [];
      pg.on('pageerror', (e) => errors.push(e.message));
      await pg.route(/^https:\/\//, (r) => r.abort());
      await pg.route('**/config.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8').replace(/googleClientId: '[^']*'/, "googleClientId: 'u.apps.googleusercontent.com'").replace(/licenseUrl: '[^']*'/, "licenseUrl: 'https://lesen.test'") }));
      await pg.addInitScript((me) => {
        window.__pick = me; window.__calls = [];
        window.google = { accounts: { oauth2: { revoke: (t, cb) => cb && cb(),
          initTokenClient: (cfg) => ({ requestAccessToken: (o) => { window.__calls.push({ prompt: o.prompt, hint: cfg.hint });
            // tanpa pemilih akaun, Google terus guna akaun yang diingati
            const mail = o.prompt === 'select_account' ? window.__pick : cfg.hint || me;
            setTimeout(() => (mail ? cfg.callback({ access_token: 'tok-' + mail, expires_in: 3600 }) : cfg.error_callback({ type: 'popup_closed' })), 10); } }) } } };
      }, SENDIRI);
      const who = (r) => (r.request().headers().authorization || '').replace('Bearer tok-', '');
      const json = (r, body, status) => r.fulfill({ status: status || 200, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: JSON.stringify(body) });
      const pre = (fn) => (r) => (r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: cors }) : fn(r));
      await pg.route('https://sheets.googleapis.com/**', pre(async (r) => { const q = r.request(), x = await drive[who(r)].fetch(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() || undefined }); return json(r, await x.json(), x.status); }));
      await pg.route('https://www.googleapis.com/drive/v3/**', pre((r) => (r.request().method() === 'POST' ? json(r, {}) : json(r, { files: [...drive[who(r)].db.entries()].filter(([, v]) => v.title.startsWith('Jadual Sekolah')).map(([id, v]) => ({ id, name: v.title })) }))));
      await pg.route('https://www.googleapis.com/oauth2/v3/userinfo', pre((r) => json(r, { email: who(r) })));
      await pg.route('https://lesen.test/**', pre((r) => { const m = who(r); return json(r, expired && m === SENDIRI ? { ok: false, email: m, reason: 'percubaan_tamat' } : { ok: true, email: m, plan: 'tahunan', expires: '2099-12-31' }); }));
      await pg.goto(base); await pg.waitForSelector('.gate');
      return { pg, errors, st: () => pg.evaluate(() => ({ school: UI.state.school, auth: UI.state.auth, sheet: UI.prefs.sheet, email: UI.sync.email, teachers: UI.state.teachers.length, account: UI.prefs.account, calls: window.__calls, bak: JSON.parse(localStorage.getItem(UI.KEY + '-sebelum') || 'null') })) };
    };
    const idle = (pg) => pg.waitForFunction(() => !UI.gate.busy);

    console.log('Tukar akaun Google');
    // seperti video: lesen akaun sendiri tamat, token masih sah, butang sentiasa "Teruskan sebagai" akaun sendiri
    let { pg, errors, st } = await open(true);
    await pg.click('[data-act="gateGo"][data-s="admin"]');
    assert.strictEqual(await pg.locator('[data-act="gateSwitch"]').count(), 0, 'kali pertama: tiada akaun untuk ditukar');
    await pg.click('[data-act="gateGoogle"]'); await pg.waitForSelector('.gate .err');
    assert.strictEqual((await st()).calls[0].prompt, 'select_account', 'kali pertama: pemilih akaun dipapar');
    assert.match(await pg.textContent('.gate'), /Teruskan sebagai guru\.sendiri/);
    // tersangkut di tetapan awal: jalan keluar ada di situ juga
    await pg.click('[data-act="gateLocal"]'); await pg.waitForSelector('#wName');
    if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/akaun-tetapan.png' });
    await pg.click('[data-act="gateBack"]'); await pg.click('[data-act="gateGo"][data-s="admin"]');
    if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/akaun-google.png' });
    // batal: akaun lama kekal
    await pg.evaluate(() => { window.__pick = ''; });
    await pg.click('[data-act="gateSwitch"]'); await pg.waitForSelector('.gate .err');
    assert.match(await pg.textContent('.gate .err'), /ditutup/);
    assert.match(await pg.textContent('.gate'), /Teruskan sebagai guru\.sendiri/);
    step('batal pemilih akaun: akaun lama kekal');
    await pg.evaluate((m) => { window.__pick = m; }, SEKOLAH);
    await pg.click('[data-act="gateSwitch"]'); await pg.waitForSelector('#gPw');
    let s = await st();
    assert.deepStrictEqual([s.calls[s.calls.length - 1].prompt, s.calls[s.calls.length - 1].hint || ''], ['select_account', '']);
    assert.deepStrictEqual([s.email, s.sheet.id, s.school.name], [SEKOLAH, sek.id, 'SK Sekolah']);
    await pg.fill('#gPw', 'salah'); await pg.click('[data-act="gatePw"]'); await pg.waitForSelector('.gate .err');
    await pg.fill('#gPw', 'sekolah123'); await pg.click('[data-act="gatePw"]'); await pg.waitForSelector('header.topbar');
    assert.deepStrictEqual(errors, []);
    step('lesen akaun sendiri tamat -> Guna akaun Google lain -> akaun sekolah, Sheet sekolah dimuat, kata laluan pentadbir tetap diperlukan');
    await pg.context().close();

    // akaun sendiri ada sekolah sendiri: data tidak boleh bercampur, dan boleh kembali
    const own = await seed(SENDIRI, 'SK Sendiri', 'sendiri123');
    ({ pg, errors, st } = await open(false));
    const to = async (m) => { await pg.evaluate((x) => { window.__pick = x; }, m); await pg.click('[data-act="gateSwitch"]'); await idle(pg); };
    await pg.click('[data-act="gateGo"][data-s="admin"]'); await pg.click('[data-act="gateGoogle"]'); await pg.waitForSelector('#gPw');
    assert.strictEqual((await st()).sheet.id, own.id);
    const before = JSON.stringify([...drive[SENDIRI].db.get(own.id).tabs]);
    await to(SEKOLAH); await pg.waitForSelector('#gPw');
    s = await st();
    assert.deepStrictEqual([s.sheet.id, s.school.name, s.school.guruSheet, s.account], [sek.id, 'SK Sekolah', sek.guru, SEKOLAH]);
    assert.ok(await TT.verifyPassword('sekolah123', s.auth.admin), 'kata laluan ikut Sheet akaun baharu');
    assert.strictEqual(s.bak.school.name, 'SK Sendiri', 'data setempat lama disalin');
    step('dua akaun ada Sheet: data, kata laluan dan Sheet guru ikut akaun yang dipilih');

    await to(KOSONG); s = await st();
    assert.deepStrictEqual([s.sheet, s.school.guruSheet, s.email], [null, '', KOSONG], 'tidak menunjuk ke Sheet akaun lama');
    assert.strictEqual(drive[KOSONG].db.size, 0);
    await to(SENDIRI); await pg.waitForSelector('#gPw'); s = await st();
    assert.deepStrictEqual([s.sheet.id, s.school.name, s.school.guruSheet], [own.id, 'SK Sendiri', own.guru]);
    assert.strictEqual(JSON.stringify([...drive[SENDIRI].db.get(own.id).tabs]), before, 'Sheet akaun sendiri tidak disentuh');
    step('akaun tanpa Sheet lalu kembali: Sheet asal tidak berubah');

    // perubahan belum dihantar: amaran dahulu
    await pg.evaluate(() => { UI.prefs.sheet.dirty = true; UI.savePrefs(); });
    const n = (await st()).calls.length;
    await pg.click('[data-act="gateSwitch"]'); await pg.waitForSelector('#modal .dlg, #modal .overlay, .overlay');
    assert.match(await pg.textContent('#modal'), /belum disimpan/);
    assert.strictEqual((await st()).calls.length, n, 'pemilih akaun tidak dibuka sebelum disahkan');
    assert.deepStrictEqual(errors, []);
    step('perubahan belum disimpan: pengesahan dahulu');
    console.log('SEMUA UJIAN TUKAR AKAUN LULUS');
  } finally { await b.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
