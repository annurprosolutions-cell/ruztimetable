const test = require('node:test');
const assert = require('node:assert');
const TT = require('../js/core.js');
require('../js/engine.js');
require('../js/sample.js');
require('../js/relief.js');

const MON = '2026-10-26';
// sekolah contoh dengan baris PKM (aktiviti kelas) 15 minit sebelum rehat
function withPkm(label) {
  const s = TT.sample();
  s.classes.forEach((c, k) => { if (!c.homeroomId) c.homeroomId = s.teachers[k % s.teachers.length].id; });
  TT.insertActivity(s, 0, label);
  return s;
}
const actSlot = (s) => TT.slots(s).findIndex((x) => x.act);
const gen = (s) => { s.placements = TT.generate(s, { seed: 3, improveMs: 0 }).placements; TT.prunePlacements(s); return s; };

test('tambah PKM sebelum rehat: 15 minit, had hari dan jadual sedia ada dianjak', () => {
  const s = TT.sample();
  s.placements = TT.generate(s, { seed: 3, improveMs: 0 }).placements;
  const before = TT.slots(s), lim0 = TT.dayLimits(s, 0), first = s.placements.map((p) => [p.unit, before[p.start].label]);
  const idx = TT.insertActivity(s, 0);
  const after = TT.slots(s), pkm = after[idx];
  assert.strictEqual(pkm.act, true); assert.strictEqual(pkm.label, 'PKM');
  assert.strictEqual(TT.toMin(pkm.end) - TT.toMin(pkm.start), 15);
  assert.ok(after[idx + 1].breakBefore, 'rehat kekal selepas PKM');
  // waktu selepas PKM dianjak 15 minit; tiada masa bertindih
  assert.strictEqual(TT.toMin(after[idx + 1].start) - TT.toMin(before[idx].start), 15, 'waktu selepas rehat bermula 15 minit lewat');
  for (let j = 1; j < after.length; j++) assert.ok(TT.toMin(after[j].start) >= TT.toMin(after[j - 1].end), 'bertindih pada ' + after[j].label);
  const rehat = s.periods.find((p) => p.type === 'break'), pk = s.periods.find((p) => p.type === 'act');
  assert.strictEqual(rehat.start, pk.end);
  assert.deepStrictEqual(TT.dayLimits(s, 0), lim0.map((v) => v + 1));
  // setiap pelajaran biasa kekal pada waktu (label) yang sama
  const now = new Map(s.placements.filter((p) => !TT.isAct(p.lessonId)).map((p) => [p.unit, after[p.start].label]));
  for (const [u, t] of first) if (now.has(u)) assert.strictEqual(now.get(u), t, u);
  assert.strictEqual(now.size, first.length);
});

test('slot aktiviti: dikira slot, bertanda act, label lalai PKM', () => {
  const s = withPkm();
  const sl = TT.slots(s), p = actSlot(s);
  assert.ok(p > 0);
  assert.strictEqual(sl[p].label, 'PKM');
  assert.strictEqual(sl[p + 1].breakBefore, true, 'rehat selepas PKM masih memutuskan waktu berganda');
});

test('setiap kelas dapat pelajaran PKM tersembunyi, guru kelas bertugas, dikunci setiap hari', () => {
  const s = withPkm(), p = actSlot(s), days = TT.days(s).length;
  const act = s.lessons.filter(TT.isAct);
  assert.strictEqual(act.length, s.classes.length);
  for (const c of s.classes) {
    const l = act.find((x) => x.classIds[0] === c.id);
    assert.deepStrictEqual(l.teacherIds, [c.homeroomId]);
    assert.strictEqual(s.subjects.find((x) => x.id === l.subjectId).name, 'PKM');
    const pls = s.placements.filter((x) => x.lessonId === l.id);
    assert.strictEqual(pls.length, Math.min(days, l.perWeek));
    assert.ok(pls.every((x) => x.start === p && x.locked && x.len === 1));
  }
  // idempoten: id tetap
  const ids = act.map((l) => l.id).sort();
  TT.prunePlacements(s);
  assert.deepStrictEqual(s.lessons.filter(TT.isAct).map((l) => l.id).sort(), ids);
});

test('guru bertugas boleh ditukar; kelas tanpa guru diberi amaran, bukan ralat', () => {
  const s = withPkm(), c = s.classes[0], other = s.teachers.find((t) => t.id !== c.homeroomId);
  c.actTeacherId = other.id; TT.prunePlacements(s);
  assert.deepStrictEqual(s.lessons.find((l) => TT.isAct(l) && l.classIds[0] === c.id).teacherIds, [other.id]);
  c.actTeacherId = ''; c.homeroomId = null; TT.prunePlacements(s);
  assert.deepStrictEqual(s.lessons.find((l) => TT.isAct(l) && l.classIds[0] === c.id).teacherIds, []);
  const w = TT.precheck(s).filter((x) => /tiada guru bertugas PKM/.test(x.msg));
  assert.strictEqual(w.length, 1); assert.strictEqual(w[0].sev, 'warn');
});

test('penjana: tiada pelajaran lain pada slot PKM, guru bertugas tidak mengajar kelas lain ketika PKM', () => {
  const s = gen(withPkm()), p = actSlot(s), m = TT.maps(s);
  const bad = s.placements.filter((pl) => !TT.isAct(pl.lessonId) && pl.start <= p && p < pl.start + pl.len);
  assert.deepStrictEqual(bad, []);
  // guru bertugas tidak bertindih
  const v = TT.validate(s).issues.filter((x) => x.sev === 'error');
  assert.deepStrictEqual(v.map((x) => x.msg), []);
  assert.ok(s.placements.filter((pl) => TT.isAct(pl.lessonId)).length >= s.classes.length);
  // jumlah waktu biasa diletak tidak terjejas
  const normal = TT.buildUnits(s).filter((u) => !TT.isAct(u.lessonId)).length;
  assert.strictEqual(s.placements.filter((pl) => !TT.isAct(pl.lessonId)).length, normal);
  assert.ok(m);
});

test('beban mingguan tidak termasuk PKM, tetapi semakan kapasiti termasuk', () => {
  const s = withPkm(), t = s.classes[0].homeroomId;
  const w = TT.teacherLoad(s).get(t), full = TT.teacherLoad(s, true).get(t);
  assert.ok(full > w);
  assert.strictEqual(full - w, s.lessons.filter((l) => TT.isAct(l) && l.teacherIds.includes(t)).reduce((a, l) => a + l.perWeek, 0));
});

test('relief: guru bertugas tidak hadir -> keperluan PKM 1 waktu; tidak dicadang ganti ketika PKM', () => {
  const s = gen(withPkm()), p = actSlot(s), c = s.classes[0], t = c.homeroomId;
  s.absences.push({ id: 'a', date: MON, teacherId: t, from: null, to: null, reason: 'MC' });
  const needs = TT.reliefNeeds(s, MON).filter((n) => TT.isAct(n.lessonId));
  assert.ok(needs.length >= 1);
  assert.ok(needs.every((n) => n.periods.length === 1 && n.periods[0] === p));
  // calon untuk keperluan PKM bukan guru yang sedang bertugas PKM kelas lain
  const n = needs[0], busy = new Set(s.placements.filter((pl) => TT.isAct(pl.lessonId) && pl.day === n.day && pl.start === p).map((pl) => TT.maps(s).lesson.get(pl.lessonId).teacherIds[0]));
  const cands = TT.reliefCandidates(s, n);
  assert.ok(cands.length > 0);
  assert.ok(cands.every((x) => !busy.has(x.teacher.id)));
});

test('padam baris PKM: pelajaran, subjek dan penempatan aktiviti dibuang', () => {
  const s = withPkm();
  s.periods = s.periods.filter((x) => x.type !== 'act'); TT.prunePlacements(s);
  assert.strictEqual(s.lessons.filter(TT.isAct).length, 0);
  assert.strictEqual(s.subjects.filter(TT.isAct).length, 0);
  assert.strictEqual(s.placements.filter((pl) => TT.isAct(pl.lessonId)).length, 0);
});

test('label sendiri dan set waktu berbeza: hanya kelas dalam set itu', () => {
  const s = TT.sample();
  s.school.multiTime = true;
  s.timeSets = [{ id: 'ts1', name: 'Tahun 1', periods: JSON.parse(JSON.stringify(s.periods)), dayLimits: s.dayLimits.slice() }];
  const t1 = s.classes.slice(0, 2); t1.forEach((c) => { c.timeSet = 'ts1'; c.homeroomId = c.homeroomId || s.teachers[0].id; });
  TT.insertActivity(s, 1, 'Bacaan Yasin');
  const act = s.lessons.filter(TT.isAct);
  assert.strictEqual(act.length, 2);
  assert.ok(act.every((l) => t1.some((c) => c.id === l.classIds[0])));
  assert.strictEqual(s.subjects.find((x) => x.id === act[0].subjectId).name, 'Bacaan Yasin');
});

test('Google Sheets: jenis aktiviti, label dan guru bertugas kekal selepas simpan dan muat semula', () => {
  require('../js/brand.js'); require('../js/sheets.js');
  const s = withPkm('PKM'), c = s.classes[1], other = s.teachers.find((t) => t.id !== c.homeroomId);
  c.actTeacherId = other.id; TT.prunePlacements(s);
  const back = TT.fromSheets(TT.toSheets(s));
  const p = TT.slots(back).find((x) => x.act);
  assert.ok(p && p.label === 'PKM');
  assert.strictEqual(back.classes.find((x) => x.id === c.id).actTeacherId, other.id);
  const l = back.lessons.find((x) => TT.isAct(x) && x.classIds[0] === c.id);
  assert.deepStrictEqual(l.teacherIds, [other.id]);
  assert.strictEqual(back.placements.filter((x) => TT.isAct(x.lessonId)).length, s.placements.filter((x) => TT.isAct(x.lessonId)).length);
});
