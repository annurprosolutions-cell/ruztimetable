const test = require('node:test');
const assert = require('node:assert');
const TT = require('../js/core.js');
require('../js/engine.js');
require('../js/sample.js');
require('../js/relief.js');
require('../js/brand.js');
require('../js/sheets.js');

const MON = '2026-10-26';
// kelas dengan pelajaran Bahasa Cina (guru A) dan Bahasa Arab (guru B) serentak, 2 waktu seminggu
function setup() {
  const s = TT.sample(), cls = s.classes[0];
  s.lessons = s.lessons.filter((l) => !l.classIds.includes(cls.id) || s.subjects.find((x) => x.id === l.subjectId).short !== 'BM');
  const [sa, sb] = [s.subjects[0], s.subjects[1]], [ta, tb] = [s.teachers[5], s.teachers[6]];
  const l = { id: 'lg1', classIds: [cls.id], subjectId: sa.id, teacherIds: [ta.id, tb.id], perWeek: 2, doubles: 1, roomId: null, groups: [{ id: 'g1', subjectId: sa.id, teacherIds: [ta.id] }, { id: 'g2', subjectId: sb.id, teacherIds: [tb.id] }] };
  s.lessons.push(l);
  TT.reconcile(s);
  return { s, l, cls, sa, sb, ta, tb };
}

test('sync: guru gabungan, subjek pertama, kurang 2 kumpulan jadi pelajaran biasa, guru dipadam dibuang', () => {
  const { s, l, sa, sb, ta, tb } = setup();
  assert.deepStrictEqual(l.teacherIds.sort(), [ta.id, tb.id].sort());
  assert.strictEqual(l.subjectId, sa.id);
  assert.ok(TT.groupsOf(l));
  // padam guru B: kumpulan B tiada guru tetapi masih wujud -> kekal 2 kumpulan; padam subjek B: runtuh
  s.teachers = s.teachers.filter((t) => t.id !== tb.id); TT.reconcile(s);
  assert.deepStrictEqual(l.groups[1].teacherIds, []);
  assert.deepStrictEqual(l.teacherIds, [ta.id]);
  s.subjects = s.subjects.filter((x) => x.id !== sb.id); TT.reconcile(s);
  assert.strictEqual(TT.groupsOf(l), null);
  assert.ok(!('groups' in l));
  assert.deepStrictEqual([l.subjectId, l.teacherIds], [sa.id, [ta.id]]);
});

test('paparan: kelas nampak semua kumpulan, guru nampak kumpulannya sahaja', () => {
  const { s, l, sa, sb, ta, tb } = setup(), m = TT.maps(s);
  const cv = TT.lessonView(s, l, m, 'class');
  assert.strictEqual(cv.subShort, `${sa.short}/${sb.short}`);
  assert.ok(cv.teachers.includes(sa.short + ' ') && cv.teachers.includes(sb.short + ' '));
  const t1 = TT.lessonView(s, l, m, 'teacher', ta.id), t2 = TT.lessonView(s, l, m, 'teacher', tb.id);
  assert.strictEqual(t1.subShort, sa.short); assert.strictEqual(t2.subShort, sb.short);
  assert.strictEqual(t1.teachers, ta.short);
  assert.strictEqual(TT.lessonLabel(s, l).split(' ')[0], `${sa.short}/${sb.short}`);
});

test('semakan: guru dalam dua kumpulan ialah ralat, kumpulan tanpa guru ialah amaran', () => {
  const { s, l, ta, tb } = setup();
  l.groups[1].teacherIds = [ta.id]; // A dalam dua kumpulan
  l.teacherIds = [ta.id]; // sync tidak dijalankan: uji semakan terus
  let out = TT.precheck(s);
  assert.ok(out.some((x) => x.sev === 'error' && /dua kumpulan/.test(x.msg)));
  l.groups[1].teacherIds = []; TT.syncLessonGroups(s);
  out = TT.precheck(s);
  assert.ok(out.some((x) => x.sev === 'warn' && /tiada guru/.test(x.msg) && /berkumpulan/.test(x.msg)));
  assert.ok(tb);
});

test('penjana: blok diletak sekali, semua guru kumpulan sibuk, tiada konflik', () => {
  const { s, l, ta, tb } = setup();
  s.placements = TT.generate(s, { seed: 5, improveMs: 0 }).placements;
  const mine = s.placements.filter((p) => p.lessonId === l.id);
  assert.strictEqual(mine.reduce((a, p) => a + p.len, 0), 2);
  assert.deepStrictEqual(TT.validate(s).issues.filter((x) => x.sev === 'error'), []);
  const grid = TT.teacherGrid(s);
  for (const p of mine) for (const t of [ta, tb]) assert.ok(grid.get(t.id)[p.day][p.start], 'guru kumpulan sibuk pada waktu blok');
});

test('relief: hanya kumpulan guru yang tidak hadir; subjek kumpulan; guru lain dalam blok bukan calon', () => {
  const { s, l, sa, sb, ta, tb } = setup();
  s.placements = TT.generate(s, { seed: 5, improveMs: 0 }).placements;
  const day = s.placements.find((p) => p.lessonId === l.id).day, date = TT.addDays(MON, day);
  s.absences.push({ id: 'a1', date, teacherId: tb.id, from: null, to: null, reason: 'MC' });
  let needs = TT.reliefNeeds(s, date).filter((n) => n.lessonId === l.id);
  assert.strictEqual(needs.length, 1, 'hanya satu keperluan: kumpulan guru yang tidak hadir');
  assert.deepStrictEqual([needs[0].subjectId, needs[0].groupId, needs[0].absentTeacherId], [sb.id, 'g2', tb.id]);
  const cands = TT.reliefCandidates(s, needs[0]).map((c) => c.teacher.id);
  assert.ok(!cands.includes(ta.id) && !cands.includes(tb.id), 'guru dalam blok tidak dicadang');
  // kedua-dua tidak hadir: dua keperluan berasingan dengan subjek masing-masing, kunci berbeza
  s.absences.push({ id: 'a2', date, teacherId: ta.id, from: null, to: null, reason: 'MC' });
  needs = TT.reliefNeeds(s, date).filter((n) => n.lessonId === l.id);
  assert.strictEqual(needs.length, 2);
  assert.deepStrictEqual(needs.map((n) => n.subjectId).sort(), [sa.id, sb.id].sort());
  assert.strictEqual(new Set(needs.map((n) => n.key)).size, 2);
  // kumpulan B: kelas kendiri; kumpulan A: guru ganti. Keputusan berasingan.
  const nA = needs.find((n) => n.groupId === 'g1'), nB = needs.find((n) => n.groupId === 'g2');
  TT.setRelief(s, nB, 'kendiri');
  const cA = TT.reliefCandidates(s, nA)[0].teacher;
  TT.setRelief(s, nA, 'assigned', cA.id);
  assert.strictEqual(s.reliefs.length, 2);
  assert.strictEqual(TT.reliefRecord(s, nB).status, 'kendiri');
  assert.strictEqual(TT.reliefRecord(s, nA).reliefTeacherId, cA.id);
  assert.strictEqual(TT.reliefRecord(s, nA).subjectId, sa.id);
});

test('Google Sheets: kumpulan kekal selepas simpan dan muat semula', () => {
  const { s, l } = setup();
  const back = TT.fromSheets(TT.toSheets(s));
  const b = back.lessons.find((x) => x.id === l.id);
  assert.deepStrictEqual(b.groups, l.groups);
  assert.deepStrictEqual(b.teacherIds.slice().sort(), l.teacherIds.slice().sort());
  assert.strictEqual(b.subjectId, l.subjectId);
});

test('pelajaran biasa tidak terjejas: tiada medan groups', () => {
  const s = TT.sample(); TT.reconcile(s);
  assert.ok(s.lessons.every((l) => !('groups' in l)));
  assert.strictEqual(TT.groupsOf(s.lessons[0]), null);
});
