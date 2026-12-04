const test = require('node:test');
const assert = require('node:assert');
const TT = require('../js/core.js');
require('../js/engine.js');
require('../js/sample.js');
require('../js/relief.js');
require('../js/brand.js');
require('../js/sheets.js');

// subjek PJ: Selasa hingga Jumaat sahaja (indeks 1-4), waktu 1 dan 2, Isnin (0) bebas waktu
function setup() {
  const s = TT.sample(), cls = s.classes[0];
  const pj = { id: 'pj1', name: 'Pendidikan Jasmani', short: 'PJ', color: '#0f0', heavy: false, aturan: { hari: [0, 1, 2, 3, 4], waktu: [1, 2], bebas: 0 } };
  s.subjects.push(pj);
  const t = s.teachers[7];
  const l = { id: 'lpj', classIds: [cls.id], subjectId: pj.id, teacherIds: [t.id], perWeek: 3, doubles: 0, roomId: null };
  // kelas sampel sudah penuh: buang satu pelajaran supaya 3 waktu PJ muat (tanpa ini jadual mustahil dan unit lain tercicir)
  const idx = s.lessons.findIndex((x) => x.classIds.includes(cls.id) && x.perWeek >= 3 && !x.groups);
  s.lessons.splice(idx, 1);
  s.lessons.push(l);
  TT.reconcile(s);
  return { s, pj, l, cls };
}

test('ruleAllows: hari dan waktu dibenarkan, hari bebas tidak terikat waktu', () => {
  const r = { hari: [0, 1, 2, 3, 4], waktu: [1, 2], bebas: 0 };
  assert.ok(TT.ruleAllows(r, 1, 0, 1));   // Selasa waktu 1
  assert.ok(TT.ruleAllows(r, 3, 1, 1));   // Khamis waktu 2
  assert.ok(!TT.ruleAllows(r, 2, 2, 1));  // Rabu waktu 3 tidak dibenarkan
  assert.ok(!TT.ruleAllows(r, 2, 1, 2));  // dua petak bermula waktu 2 melepasi waktu 3
  assert.ok(TT.ruleAllows(r, 0, 5, 1));   // Isnin bebas waktu
  assert.ok(!TT.ruleAllows({ hari: [1, 2], waktu: [], bebas: null }, 0, 0, 1)); // Isnin tak dibenarkan langsung
  assert.ok(TT.ruleAllows({ hari: [1], waktu: [], bebas: null }, 1, 6, 1));     // waktu kosong = semua waktu
});

test('checkPlacement menolak waktu di luar peraturan subjek', () => {
  const { s, l } = setup();
  const ctx = TT.placeCtx(s);
  const u = [...ctx.units.values()].find((x) => x.lessonId === l.id);
  assert.ok(!TT.checkPlacement(s, u.id, 2, 2, null, ctx).ok, 'Rabu waktu 3 mesti ditolak');
  const bad = TT.checkPlacement(s, u.id, 2, 2, null, ctx);
  assert.match(bad.reason, /peraturan hari\/waktu/);
});

test('penjana: PJ hanya diletak pada hari dan waktu yang dibenarkan', () => {
  const { s, l } = setup();
  const r = TT.generate(s, { seed: 11, improveMs: 0 });
  s.placements = r.placements;
  const ctx = TT.placeCtx(s);
  const mine = s.placements.filter((p) => p.lessonId === l.id || (ctx.units.get(p.unit) || {}).lessonId === l.id);
  assert.strictEqual(r.unplaced.length, 0, JSON.stringify(r.unplaced.slice(0, 2)));
  assert.strictEqual(mine.length, 3, 'ketiga-tiga waktu PJ mesti diletak');
  for (const p of mine) {
    const rule = { hari: [0, 1, 2, 3, 4], waktu: [1, 2], bebas: 0 };
    assert.ok(TT.ruleAllows(rule, p.day, p.start, p.len || 1), `hari ${p.day} waktu ${p.start + 1} melanggar peraturan`);
  }
});

test('semakan: kapasiti peraturan tidak cukup dilaporkan sebagai ralat', () => {
  const { s, pj, l } = setup();
  pj.aturan = { hari: [1], waktu: [1], bebas: null }; // hanya 1 petak, perlu 3
  const out = TT.precheck(s);
  assert.ok(out.some((x) => x.sev === 'error' && x.msg.includes(`"${TT.lessonLabel(s, l)}"`) && /hanya beri 1 petak/.test(x.msg)));
});

test('sheets: aturan subjek pergi dan balik dengan betul', () => {
  const { s, pj } = setup();
  const tabs = TT.toSheets ? TT.toSheets(s) : null;
  assert.ok(tabs && tabs.Subjek, 'tab Subjek wujud');
  const back = TT.fromSheets(tabs);
  const pj2 = back.subjects.find((x) => x.id === pj.id);
  assert.deepStrictEqual(pj2.aturan, { hari: [0, 1, 2, 3, 4], waktu: [1, 2], bebas: 0 });
  const other = back.subjects.find((x) => x.id !== pj.id);
  assert.ok(!other.aturan);
});

test('sheets: aturan rosak dibaca sebagai tiada peraturan', () => {
  const { s } = setup();
  const tabs = TT.toSheets(s);
  tabs.Subjek[1][5] = '{rosak';
  const back = TT.fromSheets(tabs);
  assert.ok(!back.subjects[0].aturan);
});
