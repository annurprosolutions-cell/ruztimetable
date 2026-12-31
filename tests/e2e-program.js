// Ujian pelayar: guru bertugas PKM/PPK = guru waktu sebelumnya, dan program / kelas batal dalam Relief harian.
// Jalankan: node tests/e2e-program.js
// Pilihan: SHOTS=<folder> simpan tangkapan skrin.
const { chromium } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const FIXED = new Date('2026-10-26T07:45:00+08:00');
const step = (m) => console.log('  ok  ' + m);

(async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, timezoneId: 'Asia/Kuala_Lumpur', serviceWorkers: 'block' });
    const pg = await ctx.newPage(), errors = [];
    await pg.clock.setFixedTime(FIXED);
    pg.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
    pg.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
    await pg.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await pg.route('https://script.google.com/**', (r) => r.abort());
    await pg.addInitScript(() => {
      window.print = () => { window.__printed = document.getElementById('printArea').innerHTML; window.dispatchEvent(new Event('afterprint')); };
      if (!localStorage.getItem('jadual-demo-prefs')) localStorage.setItem('jadual-demo-prefs', JSON.stringify({ survey: { id: 'ujianprog0001', p1: '2026-10-26T00:00:00.000Z', p2: '2026-10-26T00:00:00.000Z' } }));
    });
    const shot = (n) => (process.env.SHOTS ? pg.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }) : null);
    await pg.goto(`http://127.0.0.1:${server.address().port}/?demo`);
    await pg.waitForSelector('header.topbar', { timeout: 60000 });
    const nav = (p) => pg.click(`nav button[data-p="${p}"]`);
    await pg.evaluate(() => { UI.state.absences = []; UI.state.reliefs = []; UI.commit(); });

    console.log('Guru bertugas = guru waktu sebelumnya');
    await nav('tetapan'); await pg.click('button[data-act="tab"][data-k="waktu"]');
    await pg.click('button[data-act="actAdd"]');
    await pg.selectOption('select[data-f="duty"]', 'prev');
    assert.strictEqual(await pg.evaluate(() => UI.state.periods.find((p) => p.type === 'act').duty), 'prev');
    await pg.locator('select[data-f="duty"]').scrollIntoViewIfNeeded(); await shot('01-tetapan');
    await nav('jadual');
    await pg.click('button[data-act="generate"]');
    await pg.selectOption('#gMode', 'fresh'); await pg.selectOption('#gEffort', '2000');
    await pg.click('button[data-act="genStart"]');
    await pg.waitForFunction(() => UI.lastGen && !document.querySelector('.overlay'), null, { timeout: 90000 });
    const r = await pg.evaluate(() => {
      const s = UI.state, les = (id) => s.lessons.find((l) => l.id === id); let ok = 0, n = 0;
      s.lessons.filter((l) => l.prev).forEach((a) => {
        const p = s.placements.find((x) => x.day === a.actDay && x.start + x.len === a.actSlot && les(x.lessonId).classIds.includes(a.classIds[0]));
        if (p) { n++; if (TT.dutyTeacherOf(les(p.lessonId)) === a.teacherIds[0]) ok++; }
      });
      return { ok, n, err: TT.validate(s).issues.filter((i) => i.sev === 'error').length };
    });
    assert.ok(r.n > 20 && r.ok === r.n, JSON.stringify(r)); assert.strictEqual(r.err, 0);
    await shot('02-jadual');
    // cetakan kelas: PKM satu baris sahaja dalam legenda
    await pg.evaluate(() => { window.__printed = null; }); await pg.click('button[data-act="printView"]'); await pg.click('[data-act="printGo"]');
    await pg.waitForFunction(() => window.__printed);
    assert.strictEqual(await pg.evaluate(() => { const d = document.createElement('div'); d.innerHTML = window.__printed; return [...d.querySelectorAll('.legend tbody tr')].filter((x) => x.cells[0].textContent === 'PKM').length; }), 1);
    // keluarkan pelajaran sebelum PKM: guru bertugas terus berubah
    const u = await pg.evaluate(() => { const s = UI.state, a = s.lessons.find((l) => l.prev && l.actDay === 0 && l.classIds.includes(UI.view.id)); const p = s.placements.find((x) => x.day === 0 && x.start + x.len === a.actSlot && s.lessons.find((l) => l.id === x.lessonId).classIds.includes(UI.view.id)); return { unit: p.unit, start: p.start, act: a.teacherIds[0], slot: a.actSlot }; });
    await pg.locator(`td[data-unit="${u.unit}"]`).hover();
    await pg.click(`button[data-act="unplaceUnit"][data-unit="${u.unit}"]`, { force: true });
    const duty = () => pg.evaluate((slot) => { const l = UI.state.lessons.find((x) => x.prev && x.actDay === 0 && x.actSlot === slot && x.classIds.includes(UI.view.id)); return l.teacherIds[0] || null; }, u.slot);
    const home = await pg.evaluate(() => TT.actTeacherOf(UI.state, UI.state.classes.find((c) => c.id === UI.view.id)));
    assert.ok([null, home].includes(await duty()));
    await pg.evaluate(({ unit, start }) => { TT.applyMove(UI.state, unit, 0, start); UI.save(); UI.render(); }, u);
    assert.strictEqual(await duty(), u.act);
    step('pilihan pada baris waktu, penjana, cetakan, dan alih waktu');

    console.log('Relief: guru ganti terus mengambil PKM');
    await pg.evaluate((tid) => { UI.state.absences.push({ id: 'a1', date: '2026-10-26', teacherId: tid, from: null, to: null, reason: 'MC', note: '' }); UI.commit(); }, u.act);
    await nav('relief');
    assert.ok(await pg.locator('table.relief td', { hasText: '+ PKM' }).count());
    step('keperluan relief menunjukkan "+ PKM" pada waktu sebelumnya');

    console.log('Program / kelas batal');
    const before = await pg.locator('table.relief tbody tr').count();
    const info = await pg.evaluate(() => { const s = UI.state, n = TT.reliefNeeds(s, UI.relief.date)[0]; const free = s.teachers.find((t) => !TT.reliefNeeds(Object.assign({}, s, { absences: [{ id: 'q', date: UI.relief.date, teacherId: t.id, from: null, to: null }], programs: [] }), UI.relief.date).length || t.id !== n.absentTeacherId); return { cls: n.classIds, crew: free.id }; });
    await pg.click('button[data-act="programAdd"]');
    await pg.click('button[data-act="formSave"]');
    assert.match(await pg.textContent('#formErr'), /wajib/);
    await pg.fill('[name="name"]', 'Ceramah Kesihatan');
    await pg.click('button[data-act="formSave"]');
    assert.match(await pg.textContent('#formErr'), /Pilih sekurang/);
    for (const c of info.cls) await pg.check(`input[name="classIds"][value="${c}"]`);
    await pg.check(`input[name="teacherIds"][value="${info.crew}"]`);
    await shot('03-borang');
    await pg.click('button[data-act="formSave"]');
    const card = pg.locator('.card', { hasText: 'Program / kelas batal (1)' });
    assert.ok(await card.count()); assert.match(await card.textContent(), /Ceramah Kesihatan/);
    const left = await pg.evaluate(() => TT.reliefNeeds(UI.state, UI.relief.date).filter((n) => !n.programId).length);
    assert.ok(left < before, `${left} < ${before}`);
    await pg.click('button[data-act="reliefAuto"]');
    assert.ok(await pg.evaluate((id) => UI.state.reliefs.length && !UI.state.reliefs.some((r) => r.reliefTeacherId === id), info.crew), 'urus setia tidak diagih');
    await shot('04-relief');
    await pg.click('button[data-act="reliefView"][data-v="guru"]');
    assert.ok(await pg.locator('td.mx', { hasText: 'US' }).count());
    await pg.click('button[data-act="reliefView"][data-v="senarai"]');
    await pg.click('button[data-act="reliefMsg"]');
    assert.match(await pg.inputValue('#waText'), /Program \/ kelas batal:\*\n- Ceramah Kesihatan \(sepanjang hari\)/);
    await pg.click('.overlay button[data-act="modalClose"]');
    // hari lain tidak terjejas
    await pg.click('button[data-act="reliefDay"][data-n="1"]');
    assert.strictEqual(await pg.locator('.card', { hasText: 'Program / kelas batal (' }).count(), 0);
    await pg.click('button[data-act="reliefDay"][data-n="-1"]');
    // edit kepada masa tertentu, kemudian padam
    await pg.click('button[data-act="programEdit"]');
    await pg.selectOption('[name="scope"]', 'part'); await pg.fill('[name="from"]', '09:00'); await pg.fill('[name="to"]', '08:00');
    await pg.click('button[data-act="formSave"]'); assert.match(await pg.textContent('#formErr'), /selepas jam mula/);
    await pg.fill('[name="to"]', '10:00'); await pg.click('button[data-act="formSave"]');
    assert.match(await card.textContent(), /09:00-10:00/);
    await pg.click('button[data-act="programDel"]'); await pg.click('button[data-act="confirmYes"]');
    assert.strictEqual(await pg.evaluate(() => UI.state.programs.length), 0);
    assert.strictEqual(await pg.locator('table.relief tbody tr').count(), before);
    step('tambah, semak ralat, kesan pada relief, paparan guru, WhatsApp, edit, padam');

    assert.deepStrictEqual(errors, []);
    console.log('SEMUA UJIAN E2E PROGRAM LULUS');
  } finally { await b.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
