// Had waktu mengajar berturut-turut semasa jana jadual, dan amaran masa set yang hampir sama.
const test = require('node:test');
const assert = require('node:assert');
const TT = require('../js/core.js');
require('../js/engine.js');
require('../js/relief.js');
require('../js/sample.js');

const longest = (s) => Math.max(0, ...TT.longRuns(s, 1).map((r) => r.n));
const errors = (s) => TT.validate(s).issues.filter((x) => x.sev === 'error');

test('lalai: tiada had, tiada amaran, metrik longRuns 0', () => {
  const s = TT.sample(), r = TT.generate(s, { seed: 3, improveMs: 100 });
  s.placements = r.placements;
  assert.strictEqual(TT.maxRun(s), 0);
  assert.strictEqual(r.metrics.longRuns, 0);
  assert.ok(!TT.validate(s).issues.some((i) => /berturut-turut/.test(i.msg)));
});

test('had 2: semua diletak, tiada konflik, urutan panjang jauh berkurang, metrik sepadan dengan semakan bebas', () => {
  const base = TT.sample(); base.placements = TT.generate(base, { seed: 5, improveMs: 1500 }).placements;
  const before = TT.longRuns(base, 2).length;
  const s = TT.sample(); s.settings.jana.maxRun = 2;
  const r = TT.generate(s, { seed: 5, improveMs: 1500 });
  s.placements = r.placements;
  const after = TT.longRuns(s, 2);
  assert.strictEqual(r.unplaced.length, 0);
  assert.deepStrictEqual(errors(s), []);
  assert.strictEqual(new Set(after.map((x) => x.teacherId + x.day)).size, r.metrics.longRuns);
  assert.ok(before >= 5, `sampel perlu ada urutan panjang: ${before}`);
  assert.ok(after.length <= before * 0.2, `${before} -> ${after.length}`);
  assert.strictEqual(TT.validate(s).issues.filter((i) => /berturut-turut/.test(i.msg)).length, after.length);
});

function tiny(starts, brkAfter) {
  const s = TT.newState();
  if (brkAfter == null) s.periods = s.periods.filter((p) => p.type !== 'break');
  s.dayLimits = [8, 8, 8, 8, 8];
  s.subjects = [{ id: 'x', name: 'X', short: 'X', color: '#111111' }];
  s.teachers = [{ id: 't', name: 'T', short: 'T', dept: '', subjectIds: [], maxPerDay: 8, maxPerWeek: 36, unavailable: {} }];
  s.classes = starts.map((_, i) => ({ id: 'c' + i, name: 'K' + i }));
  s.lessons = starts.map((x, i) => ({ id: 'l' + i, classIds: ['c' + i], subjectId: 'x', teacherIds: ['t'], perWeek: x[1], doubles: x[1] > 1 ? 1 : 0 }));
  s.placements = starts.map((x, i) => ({ unit: `l${i}:0`, lessonId: 'l' + i, len: x[1], day: 0, start: x[0] }));
  return TT.migrate(s);
}

test('urutan: rehat dan waktu kosong memutuskan, berganda sahaja tidak dikira melebihi had', () => {
  assert.strictEqual(TT.longRuns(tiny([[0, 1], [1, 1], [2, 1]]), 2).length, 1);
  assert.strictEqual(TT.longRuns(tiny([[0, 1], [1, 1], [3, 1]]), 2).length, 0);
  assert.strictEqual(TT.longRuns(tiny([[2, 1], [3, 1], [4, 1]], 1), 2).length, 0, 'rehat selepas waktu 4');
  assert.strictEqual(TT.longRuns(tiny([[0, 2]]), 1).length, 0, 'satu blok berganda');
  assert.strictEqual(TT.longRuns(tiny([[0, 2], [2, 1]]), 1).length, 1);
});

test('beberapa set waktu: had dipatuhi ikut masa sebenar, enjin dan semakan bebas sepadan', () => {
  const P = (h, m, n, brk) => { const out = []; let t = h * 60 + m; const f = (x) => `${String(x / 60 | 0).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
    for (let i = 0; i < n; i++) { if (i === brk) { out.push({ label: 'Rehat', start: f(t), end: f(t + 20), type: 'break' }); t += 20; } out.push({ label: String(i + 1), start: f(t), end: f(t + 30), type: 'lesson' }); t += 30; } return out; };
  const s = TT.newState();
  s.school.multiTime = true; s.periods = P(7, 30, 9, 4); s.dayLimits = [9, 9, 9, 9, 9];
  s.timeSets = [{ id: 'a', name: 'A', periods: P(7, 30, 9, 5), dayLimits: [9, 9, 9, 9, 9] }];
  s.subjects = [{ id: 'x', name: 'X', short: 'X', color: '#111111' }];
  s.teachers = [0, 1, 2, 3].map((i) => ({ id: 't' + i, name: 'T' + i, short: 'T' + i, dept: '', subjectIds: [], maxPerDay: 8, maxPerWeek: 36, unavailable: {} }));
  s.classes = [0, 1, 2, 3].map((i) => ({ id: 'c' + i, name: 'K' + i, timeSet: i % 2 ? 'a' : '' }));
  s.lessons = s.classes.flatMap((c, i) => s.teachers.map((t, j) => ({ id: `l${i}${j}`, classIds: [c.id], subjectId: 'x', teacherIds: [t.id], perWeek: 5, doubles: 1 })));
  TT.migrate(s); s.settings.jana.maxRun = 3;
  const r = TT.generate(s, { seed: 2, improveMs: 1000 }); s.placements = r.placements;
  assert.strictEqual(r.unplaced.length, 0);
  assert.deepStrictEqual(errors(s), []);
  assert.strictEqual(new Set(TT.longRuns(s).map((x) => x.teacherId + x.day)).size, r.metrics.longRuns);
  assert.ok(longest(s) <= 4, String(longest(s)));
});

test('masa set berbeza 1 minit diberi amaran, 5 minit tidak', () => {
  const s = TT.newState(); s.school.multiTime = true;
  s.timeSets = [{ id: 'a', name: 'Tahap 1', periods: TT.defaultPeriods(), dayLimits: [8, 8, 8, 8, 8] }];
  s.timeSets[0].periods[0].start = '07:31';
  let w = TT.precheck(s).filter((x) => /Semak masa/.test(x.msg));
  assert.strictEqual(w.length, 1); assert.strictEqual(w[0].sev, 'warn'); assert.match(w[0].msg, /07:30.*07:31.*1 minit/);
  s.timeSets[0].periods[0].start = '07:35';
  assert.ok(!TT.precheck(s).some((x) => /Semak masa/.test(x.msg)));
});

test('Sheets: had disimpan dan dibaca semula; nilai rosak jadi tiada had', () => {
  require('../js/brand.js'); require('../js/sheets.js');
  const s = TT.sample(); s.settings.jana.maxRun = 3;
  const tabs = TT.toSheets(s, {});
  assert.strictEqual(TT.fromSheets(tabs).settings.jana.maxRun, 3);
  s.settings.jana.maxRun = 'abc'; assert.strictEqual(TT.maxRun(s), 0);
});
