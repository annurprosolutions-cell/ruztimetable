const test = require('node:test');
const assert = require('node:assert');
const TT = require('../js/core.js');
for (const f of ['brand', 'engine', 'sample', 'relief', 'insights', 'sheets', 'access', 'archive']) require(`../js/${f}.js`);

const MON = '2026-10-26';
const errs = (s) => TT.validate(s).issues.filter((i) => i.sev === 'error');
// sekolah contoh, baris PKM sebelum rehat dengan guru bertugas = guru waktu sebelumnya
function school(duty) {
  const s = TT.sample();
  s.absences = []; s.reliefs = []; s.programs = []; s.placements = [];
  TT.insertActivity(s, 0);
  if (duty !== '') s.periods.find((p) => p.type === 'act').duty = 'prev';
  TT.reconcile(s); TT.prunePlacements(s);
  s.placements = TT.generate(s, { seed: 5, improveMs: 100 }).placements;
  TT.reconcile(s); TT.prunePlacements(s);
  return s;
}
const slotOf = (s) => TT.slots(s).findIndex((x) => x.act);
const les = (s, id) => s.lessons.find((l) => l.id === id);
const before = (s, act) => { const p = s.placements.find((x) => x.day === act.actDay && x.start + x.len === act.actSlot && les(s, x.lessonId).classIds.includes(act.classIds[0])); return p ? les(s, p.lessonId) : null; };
function follows(s) {
  const acts = s.lessons.filter((l) => l.prev);
  assert.ok(acts.length);
  let n = 0;
  for (const a of acts) { const l = before(s, a); if (l) { n++; assert.strictEqual(a.teacherIds[0], TT.dutyTeacherOf(l), a.id); } }
  return n;
}
// kelas dan guru yang terus bertugas pada Isnin
const dutyMon = (s) => s.lessons.find((l) => l.prev && l.actDay === 0 && before(s, l));

test('guru waktu sebelumnya: guru bertugas ikut jadual, tiada pertindihan, setiap kelas setiap hari ada', () => {
  const s = school();
  assert.ok(follows(s) > 20);
  assert.deepStrictEqual(errs(s), []);
  assert.strictEqual(TT.unplaced(s).length, 0);
  const cells = new Set(s.lessons.filter((l) => l.prev).flatMap((l) => l.classIds.map((c) => c + l.actDay)));
  assert.strictEqual(cells.size, s.classes.length * 5);
  // tidak menambah beban mengajar
  const plain = JSON.parse(JSON.stringify(s)); plain.lessons = plain.lessons.filter((l) => !TT.isAct(l));
  assert.deepStrictEqual([...TT.teacherLoad(s, true)], [...TT.teacherLoad(plain, true)]);
});

test('guru waktu sebelumnya: alih dan keluarkan waktu, guru bertugas ikut berubah', () => {
  const s = school(), a = dutyMon(s), l = before(s, a);
  const pl = s.placements.find((p) => p.lessonId === l.id && p.day === 0 && p.start + p.len === a.actSlot);
  assert.ok(TT.unplace(s, pl.unit));
  const now = s.lessons.find((x) => x.id === a.id) || s.lessons.find((x) => x.prev && x.actDay === 0 && x.classIds.includes(a.classIds[0]));
  const home = s.classes.find((c) => c.id === a.classIds[0]);
  assert.ok(!now.teacherIds.length || now.teacherIds[0] === TT.actTeacherOf(s, home), 'waktu kosong: guru kelas jika lapang, jika tidak tiada guru');
  assert.deepStrictEqual(errs(s), []);
  assert.ok(TT.applyMove(s, pl.unit, 0, a.actSlot - pl.len).ok);
  follows(s); assert.deepStrictEqual(errs(s), []);
  // slot aktiviti sendiri tidak boleh diisi
  assert.strictEqual(TT.checkPlacement(s, pl.unit, 0, a.actSlot).ok, false);
});

test('guru waktu sebelumnya: beberapa set waktu, guru tidak diletak di kelas set lain semasa bertugas', () => {
  const T = (n) => ({ id: 't' + n, name: 'Guru ' + n, short: 'G' + n, subjectIds: ['m'], maxPerDay: 9, maxPerWeek: 40, unavailable: {} });
  const s = TT.migrate({
    school: { name: 'X', multiTime: true, weekMode: 'mon-fri' },
    periods: [{ label: '1', start: '08:00', end: '08:30', type: 'lesson' }, { label: 'PPK', start: '08:30', end: '08:45', type: 'act', duty: 'prev' }, { label: 'Rehat', start: '08:45', end: '09:00', type: 'break' }, { label: '2', start: '09:00', end: '09:30', type: 'lesson' }],
    timeSets: [{ id: 'b', name: 'B', periods: [{ label: '1', start: '08:00', end: '08:30', type: 'lesson' }, { label: '2', start: '08:30', end: '09:00', type: 'lesson' }], dayLimits: [2, 2, 2, 2, 2] }],
    dayLimits: [3, 3, 3, 3, 3], subjects: [{ id: 'm', name: 'M', short: 'M' }], teachers: [T(1), T(2)], rooms: [],
    classes: [{ id: 'a', name: '1A', timeSet: '' }, { id: 'c', name: '4A', timeSet: 'b' }],
    lessons: [{ id: 'l1', classIds: ['a'], subjectId: 'm', teacherIds: ['t1'], perWeek: 5, doubles: 0 }, { id: 'l2', classIds: ['a'], subjectId: 'm', teacherIds: ['t2'], perWeek: 5, doubles: 0 },
      { id: 'l3', classIds: ['c'], subjectId: 'm', teacherIds: ['t1'], perWeek: 5, doubles: 0 }], placements: [], absences: [], reliefs: []
  });
  TT.reconcile(s); TT.prunePlacements(s);
  for (const seed of [1, 2, 3]) {
    s.placements = TT.generate(s, { seed, improveMs: 80 }).placements; TT.syncActivities(s);
    assert.strictEqual(TT.unplaced(s).length, 0); assert.deepStrictEqual(errs(s), []); follows(s);
  }
  // letak l1 (guru 1) sebelum PPK pada Isnin; guru 1 tidak boleh mengajar 4A pada 08:30 kerana masih bertugas
  s.placements = [{ unit: 'l1:0', lessonId: 'l1', len: 1, day: 0, start: 0 }]; TT.syncActivities(s);
  assert.strictEqual(TT.checkPlacement(s, 'l3:0', 0, 1).ok, false);
  assert.strictEqual(TT.checkPlacement(s, 'l3:0', 1, 1).ok, true);
});

test('guru waktu sebelumnya: pelajaran dengan beberapa guru ikut pilihan; kelas gabungan berkongsi satu aktiviti', () => {
  const s = school(), a = dutyMon(s), l = before(s, a);
  const other = s.teachers.find((t) => !s.placements.some((p) => p.day === 0 && les(s, p.lessonId).teacherIds.includes(t.id)) && !l.teacherIds.includes(t.id)) || s.teachers.find((t) => !l.teacherIds.includes(t.id));
  l.teacherIds = [l.teacherIds[0], other.id];
  TT.syncActivities(s); assert.strictEqual(les(s, a.id).teacherIds[0], l.teacherIds[0]);
  l.dutyTeacherId = other.id; TT.syncActivities(s); assert.strictEqual(les(s, a.id).teacherIds[0], other.id);
  const b = TT.fromSheets(TT.toSheets(s, {}));
  assert.strictEqual(b.lessons.find((x) => x.id === l.id).dutyTeacherId, other.id);
  assert.strictEqual(b.periods.find((p) => p.type === 'act').duty, 'prev');
  s.classes.forEach((c) => { const f = TT.foldActs(s.lessons.filter((x) => x.classIds.includes(c.id)), true).filter((x) => x.prev); assert.strictEqual(f.length, 1); assert.strictEqual(f[0].perWeek, 5); });
});

test('relief: guru ganti waktu sebelumnya terus mengambil aktiviti, satu keperluan sahaja', () => {
  const s = school(), a = dutyMon(s), tid = a.teacherIds[0];
  s.absences = [{ id: 'x', date: MON, teacherId: tid, from: null, to: null, reason: 'MC', note: '' }];
  const needs = TT.reliefNeeds(s, MON), n = needs.find((x) => x.tail.length);
  assert.deepStrictEqual(n.tail, [a.actSlot]);
  assert.ok(!needs.some((x) => TT.isAct(x.lessonId)));
  const c = TT.reliefCandidates(s, n);
  const tm = TT.timeModel(s), g = TT.teacherGrid(s, tm);
  c.forEach((x) => assert.strictEqual(g.get(x.teacher.id)[0][a.actSlot], null));
  TT.setRelief(s, n, 'assigned', c[0].teacher.id);
  const day = TT.teacherDay(s, c[0].teacher.id, MON).filter((x) => x.kind === 'relief');
  assert.strictEqual(day.length, 2); assert.strictEqual(day[1].ext, true); assert.strictEqual(day[1].subject.name, 'PKM');
  assert.match(TT.reliefMessage(s, MON), /\+ PKM/);
  // guru hanya tiada pada waktu aktiviti: aktiviti jadi keperluan sendiri
  s.reliefs = []; s.absences[0].from = s.absences[0].to = a.actSlot;
  const only = TT.reliefNeeds(s, MON);
  assert.strictEqual(only.length, 1); assert.ok(TT.isAct(only[0].lessonId));
});

test('tukar waktu belajar kepada aktiviti: "subjek" yang dicipta sendiri dikesan, mod guru sebelumnya dikenal pasti', () => {
  const s = school(''), p = slotOf(s), row = s.periods.find((x) => x.type === 'act');
  row.type = 'lesson'; TT.reconcile(s); TT.prunePlacements(s);
  s.subjects.push({ id: 'ppk', name: 'PPK Isnin', short: 'PPK' });
  let made = 0;
  for (const c of s.classes) {
    const q = s.placements.find((x) => x.day === 0 && x.start + x.len === p && les(s, x.lessonId).classIds.includes(c.id)); if (!q) continue;
    const id = 'ppk-' + c.id; made++;
    s.lessons.push({ id, classIds: [c.id], subjectId: 'ppk', teacherIds: [les(s, q.lessonId).teacherIds[0]], perWeek: 1, doubles: 0 });
    s.placements.push({ unit: id + ':0', lessonId: id, len: 1, day: 0, start: p });
  }
  const r = TT.actLeftovers(s, 0, p);
  assert.strictEqual(r.lessonIds.length, made); assert.deepStrictEqual(r.subjectIds, ['ppk']); assert.strictEqual(r.match, r.cells);
});

// ---------- program / kelas batal ----------
const prog = (o) => Object.assign({ id: 'pg1', name: 'Ceramah', date: MON, from: '', to: '', classIds: [], teacherIds: [] }, o);

test('program: kelas batal tidak perlu relief dan gurunya jadi calon; tarikh lain tidak terjejas', () => {
  const s = school(''), cls = s.classes[0].id;
  const own = s.placements.filter((p) => p.day === 0 && !TT.isAct(p.lessonId) && les(s, p.lessonId).classIds.join() === cls);
  const pl = own[0], tid = les(s, pl.lessonId).teacherIds[0];
  s.absences = [{ id: 'x', date: MON, teacherId: tid, from: null, to: null, reason: 'MC', note: '' }];
  const n0 = TT.reliefNeeds(s, MON);
  s.programs = [prog({ classIds: [cls] })];
  const n1 = TT.reliefNeeds(s, MON);
  assert.ok(n0.some((n) => n.classIds.join() === cls)); assert.ok(!n1.some((n) => n.classIds.join() === cls));
  // jadual dan minggu depan sama
  s.absences.push({ id: 'y', date: '2026-11-02', teacherId: tid, from: null, to: null, reason: 'MC', note: '' });
  assert.strictEqual(TT.reliefNeeds(s, '2026-11-02').length, n0.length);
  // guru lain yang mengajar kelas itu kini lapang pada waktu tersebut
  const tm = TT.timeModel(s), q = own.find((p) => les(s, p.lessonId).teacherIds[0] !== tid), t2 = les(s, q.lessonId).teacherIds[0];
  assert.ok(TT.teacherGrid(s, tm).get(t2)[0][q.start]); assert.strictEqual(TT.teacherGrid(s, tm, MON).get(t2)[0][q.start], null);
  assert.strictEqual(TT.teacherDay(s, t2, MON).find((x) => x.p0 === q.start).cancelled, 'Ceramah');
  assert.match(TT.reliefMessage(s, MON), /Program \/ kelas batal/);
});

test('program ikut masa: hanya waktu yang bertindih dibatalkan; pelajaran gabungan batal jika semua kelas terlibat', () => {
  const s = school(''), sl = TT.slots(s), tm = TT.timeModel(s);
  s.programs = [prog({ classIds: [s.classes[0].id], from: sl[1].start, to: sl[2].end })];
  const p = TT.dayPrograms(s, MON, tm), l = { classIds: [s.classes[0].id] }, two = { classIds: [s.classes[0].id, s.classes[1].id] };
  assert.deepStrictEqual([0, 1, 2, 3].map((i) => !!p.cancelled(l, 0, i)), [false, true, true, false]);
  assert.strictEqual(p.cancelled(two, 0, 1), null);
  s.programs[0].classIds.push(s.classes[1].id);
  assert.ok(TT.dayPrograms(s, MON, tm).cancelled(two, 0, 1));
});

test('program: urus setia perlu diganti di kelasnya, tidak dicadangkan, dan tidak dikira tidak hadir', () => {
  const s = school(''), pl = s.placements.find((p) => p.day === 0 && !TT.isAct(p.lessonId)), tid = les(s, pl.lessonId).teacherIds[0];
  s.programs = [prog({ teacherIds: [tid] })];
  const needs = TT.reliefNeeds(s, MON);
  assert.ok(needs.length && needs.every((n) => n.absentTeacherId === tid && n.programId === 'pg1' && n.absenceId === null));
  assert.strictEqual(TT.reliefSummary(s, MON).status, 'pending');
  const st = TT.reliefStats(s, MON, MON);
  assert.ok(st.summary.uncovered > 0); assert.strictEqual(st.rows.find((r) => r.teacher.id === tid).absent, 0);
  s.programs = [prog({ teacherIds: [tid] })]; s.absences = [{ id: 'x', date: MON, teacherId: s.teachers.find((t) => t.id !== tid && TT.reliefNeeds(Object.assign({}, s, { programs: [], absences: [{ id: 'z', date: MON, teacherId: t.id, from: null, to: null }] }), MON).length).id, from: null, to: null, reason: 'MC', note: '' }];
  TT.reliefNeeds(s, MON).forEach((n) => assert.ok(!TT.reliefCandidates(s, n).some((c) => c.teacher.id === tid)));
  // guru yang sama tidak hadir dan urus setia: satu keperluan sahaja, dikira tidak hadir
  s.absences = [{ id: 'x', date: MON, teacherId: tid, from: null, to: null, reason: 'MC', note: '' }];
  const both = TT.reliefNeeds(s, MON);
  assert.strictEqual(both.length, needs.length); assert.ok(both.every((n) => n.absenceId === 'x'));
});

test('program: agihan yang tidak lagi sah dibuang bila program ditambah atau dipadam', () => {
  const s = school(''), cls = s.classes[0].id;
  const pl = s.placements.find((p) => p.day === 0 && !TT.isAct(p.lessonId) && les(s, p.lessonId).classIds.join() !== cls), tid = les(s, pl.lessonId).teacherIds[0];
  s.absences = [{ id: 'x', date: MON, teacherId: tid, from: null, to: null, reason: 'MC', note: '' }];
  s.programs = [prog({ classIds: s.classes.filter((c) => !les(s, pl.lessonId).classIds.includes(c.id)).map((c) => c.id) })];
  const n = TT.reliefNeeds(s, MON).find((x) => x.unitId === pl.unit), tm = TT.timeModel(s), g = TT.teacherGrid(s, tm);
  const freed = TT.reliefCandidates(s, n).find((c) => g.get(c.teacher.id)[0][pl.start]);
  assert.ok(freed && freed.tag.includes('kelas batal (program)'));
  TT.setRelief(s, n, 'assigned', freed.teacher.id);
  assert.strictEqual(TT.programSync(s, MON), 0);
  s.programs[0].teacherIds = [freed.teacher.id];
  assert.strictEqual(TT.programSync(s, MON), 1, 'kini urus setia');
  s.programs[0].teacherIds = []; TT.setRelief(s, n, 'assigned', freed.teacher.id);
  s.programs = []; assert.strictEqual(TT.programSync(s, MON), 1, 'kelasnya berjalan semula');
  assert.strictEqual(s.reliefs.length, 0);
});

test('program: simpanan Sheets, salinan guru, arkib, dan pembersihan kelas/guru yang dipadam', () => {
  const s = school('');
  s.programs = [prog({ from: '08:00', to: '10:00', classIds: [s.classes[0].id, 'hilang'], teacherIds: [s.teachers[0].id] }), prog({ id: 'pg0', date: '2025-01-06', classIds: [s.classes[1].id] })];
  TT.reconcile(s); assert.deepStrictEqual(s.programs[0].classIds, [s.classes[0].id]);
  assert.deepStrictEqual(TT.fromSheets(TT.toSheets(s, {})).programs, s.programs);
  assert.deepStrictEqual(TT.guruSnapshot(s, MON).programs.map((p) => p.id), ['pg1']);
  const picked = TT.archivePick(s, '2026-01-01');
  assert.strictEqual(TT.archiveTabs(s, picked, '2026-01-01').Program.length, 2);
  TT.archiveRemove(s, '2026-01-01'); assert.deepStrictEqual(s.programs.map((p) => p.id), ['pg1']);
  assert.deepStrictEqual(TT.migrate({ teachers: [], classes: [] }).programs, []);
});
