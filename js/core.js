// Modul dibungkus sebagai factory supaya sumbernya boleh dihantar ke Web Worker (lihat runner.js)
(function (factory) {
  const root = typeof window !== 'undefined' ? window : globalThis;
  factory(root);
  (root.TT.__mods || (root.TT.__mods = {})).core = factory;
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TT;
})(function (root) {
  'use strict';
  const TT = root.TT || (root.TT = {});

  TT.DAY_SETS = {
    'mon-fri': [
      { name: 'Isnin', short: 'Isn', dow: 1 }, { name: 'Selasa', short: 'Sel', dow: 2 },
      { name: 'Rabu', short: 'Rab', dow: 3 }, { name: 'Khamis', short: 'Kha', dow: 4 },
      { name: 'Jumaat', short: 'Jum', dow: 5 }
    ],
    'sun-thu': [
      { name: 'Ahad', short: 'Aha', dow: 0 }, { name: 'Isnin', short: 'Isn', dow: 1 },
      { name: 'Selasa', short: 'Sel', dow: 2 }, { name: 'Rabu', short: 'Rab', dow: 3 },
      { name: 'Khamis', short: 'Kha', dow: 4 }
    ]
  };
  TT.days = (s) => TT.DAY_SETS[s.school.weekMode] || TT.DAY_SETS['mon-fri'];

  TT.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let seq = 0;
  TT.uid = (p) => p + Date.now().toString(36).slice(-4) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);

  TT.defaultPeriods = () => [
    { label: '1', start: '07:30', end: '08:10', type: 'lesson' },
    { label: '2', start: '08:10', end: '08:50', type: 'lesson' },
    { label: '3', start: '08:50', end: '09:30', type: 'lesson' },
    { label: '4', start: '09:30', end: '10:10', type: 'lesson' },
    { label: 'Rehat', start: '10:10', end: '10:40', type: 'break' },
    { label: '5', start: '10:40', end: '11:20', type: 'lesson' },
    { label: '6', start: '11:20', end: '12:00', type: 'lesson' },
    { label: '7', start: '12:00', end: '12:40', type: 'lesson' },
    { label: '8', start: '12:40', end: '13:20', type: 'lesson' }
  ];

  // peraturan relief: had sehari / seminggu (waktu, 0 = tiada had), kecualikan guru yang sudah mengajar
  // banyak hari itu, wajib ada waktu kosong sebelum atau selepas, dan jawatan yang dikecualikan
  TT.defaultRelief = () => ({
    maxPerDay: 3, maxPerWeek: 0, maxTeachDay: 0, needGap: false, excludeRoles: '', respectUnavailable: true,
    splitDouble: false, maxStreak: 0,
    wSubject: 30, wDept: 10, wKnows: 15, wHome: 10, wCont: 20,
    wFair: 8, wTotal: 0.5, wToday: 12, wLoad: 0.5
  });

  // tetapan penjana: maxRun = had waktu mengajar berturut-turut seorang guru (0 = tiada had)
  TT.defaultJana = () => ({ maxRun: 0 });
  TT.maxRun = (s) => { const n = Math.floor(+((s.settings && s.settings.jana) || {}).maxRun); return n > 0 && n <= 12 ? n : 0; };

  TT.newState = () => ({
    version: 1,
    // multiTime: kelas boleh guna set waktu berlainan (cth Tahap 1 dan Tahap 2 sekolah rendah)
    school: { name: 'Sekolah Saya', weekMode: 'mon-fri', logo: '', color: '', guruSheet: '', guruSlug: '', multiTime: false, mainSetName: 'Set utama', perDayTime: false },
    auth: null, // { admin: 'pbkdf2-sha256$...' } hash kata laluan pentadbir
    periods: TT.defaultPeriods(),
    dayLimits: [8, 8, 8, 8, 6],
    timeSets: [], // set tambahan: { id, name, periods, dayLimits }. Set utama = periods/dayLimits di atas
    blocks: [], // sekatan serentak: { id, name, days: [hari], from, to (waktu set utama), teacherIds: [] = semua guru, dept }
    archives: [], // sejarah yang telah diarkib: { title, url, before, count, at }
    subjects: [], teachers: [], classes: [], rooms: [], lessons: [],
    placements: [], absences: [], reliefs: [],
    programs: [], // program / kelas batal pada satu tarikh: { id, name, date, from, to ('HH:MM' atau '' = sehari), classIds, teacherIds (urus setia) }
    settings: { relief: TT.defaultRelief(), jana: TT.defaultJana() }
  });

  // isi medan yang tiada supaya fail JSON lama / import separuh siap tidak merosakkan app
  TT.migrate = (s) => {
    const base = TT.newState();
    for (const k of Object.keys(base)) if (s[k] == null) s[k] = base[k];
    s.school = Object.assign(base.school, s.school);
    s.settings = s.settings || {};
    s.settings.relief = Object.assign(TT.defaultRelief(), s.settings.relief);
    s.settings.jana = Object.assign(TT.defaultJana(), s.settings.jana);
    s.teachers.forEach((t) => {
      t.subjectIds = t.subjectIds || []; t.unavailable = t.unavailable || {};
      if (t.maxPerDay == null) t.maxPerDay = 7;
      if (t.maxPerWeek == null) t.maxPerWeek = 36;
      t.role = t.role || '';
    });
    s.lessons.forEach((l) => { l.classIds = l.classIds || []; l.teacherIds = l.teacherIds || []; l.doubles = l.doubles || 0; });
    const objOr = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    s.timeSets = (s.timeSets || []).filter((x) => x && x.id).map((x) => ({ id: x.id, name: x.name || 'Set', periods: Array.isArray(x.periods) ? x.periods : TT.defaultPeriods(), dayLimits: Array.isArray(x.dayLimits) ? x.dayLimits : [], dayTimes: objOr(x.dayTimes), dayOff: objOr(x.dayOff) }));
    // masa ikut hari (set utama): dayTimes[hari] = [{start,end}] selari dengan s.periods; dayOff[hari] = indeks waktu belajar tanpa kelas
    s.dayTimes = objOr(s.dayTimes); s.dayOff = objOr(s.dayOff);
    s.school.perDayTime = !!s.school.perDayTime;
    const sets = new Set(s.timeSets.map((x) => x.id));
    s.classes.forEach((c) => { c.timeSet = c.timeSet && sets.has(c.timeSet) ? c.timeSet : ''; });
    s.reliefs.forEach((r) => { if (r.mergeClassId === undefined) r.mergeClassId = null; });
    s.archives = (s.archives || []).filter((x) => x && x.before);
    s.programs = (Array.isArray(s.programs) ? s.programs : []).filter((x) => x && x.id && x.date).map((x) => ({ id: x.id, name: x.name || 'Program', date: x.date, from: x.from || '', to: x.to || '', classIds: x.classIds || [], teacherIds: x.teacherIds || [] }));
    s.blocks = (s.blocks || []).filter((b) => b && b.id).map((b) => ({ id: b.id, name: b.name || 'Sekatan', days: (b.days || []).map(Number).filter((d) => d >= 0), from: b.from | 0, to: b.to == null ? b.from | 0 : b.to | 0, teacherIds: b.teacherIds || [], dept: b.dept || '' }));
    return s;
  };

  // ---------- set waktu ----------
  // Set 0 = set utama (s.periods, s.dayLimits). Set 1.. = s.timeSets, hanya aktif bila school.multiTime.
  TT.multiTime = (s) => !!(s.school && s.school.multiTime && s.timeSets && s.timeSets.length);
  TT.timeSetList = (s) => [{ id: '', name: (s.school && s.school.mainSetName) || 'Set utama', periods: s.periods, dayLimits: s.dayLimits }]
    .concat(TT.multiTime(s) ? s.timeSets : []);
  TT.classSetIdx = (s, c) => {
    if (!c || !c.timeSet || !TT.multiTime(s)) return 0;
    const i = s.timeSets.findIndex((x) => x.id === c.timeSet);
    return i < 0 ? 0 : i + 1;
  };
  // set bagi satu pelajaran = set kelas pertama (pelajaran gabungan mesti dalam set yang sama, lihat precheck)
  TT.lessonSetIdx = (s, l, clsMap) => {
    if (!l || !TT.multiTime(s)) return 0;
    const c = clsMap ? clsMap.get(l.classIds[0]) : s.classes.find((x) => x.id === l.classIds[0]);
    return TT.classSetIdx(s, c);
  };
  TT.setOfClasses = (s, classIds) => TT.lessonSetIdx(s, { classIds: classIds || [] });

  const periodsOf = (s, k) => (k ? ((s.timeSets[k - 1] || {}).periods || []) : s.periods);
  const cfgOf = (s, k) => (k ? (s.timeSets[k - 1] || {}) : s);
  TT.perDay = (s) => !!(s.school && s.school.perDayTime);
  // masa bagi setiap entri waktu (termasuk rehat) pada hari d, ikut tetapan "masa ikut hari"; tanpa d = masa asas
  TT.periodsOn = (s, k, d) => {
    const ps = periodsOf(s, k | 0);
    if (d == null || !TT.perDay(s)) return ps;
    const t = (cfgOf(s, k | 0).dayTimes || {})[d];
    if (!Array.isArray(t)) return ps;
    return ps.map((p, i) => { const o = t[i]; return o && (o.start || o.end) ? Object.assign({}, p, { start: o.start || p.start, end: o.end || p.end }) : p; });
  };
  TT.slots = (s, k, d) => {
    const out = []; let brk = false;
    const off = d != null && TT.perDay(s) ? ((cfgOf(s, k | 0).dayOff || {})[d] || []) : [];
    for (const p of TT.periodsOn(s, k, d)) {
      if (p.type === 'break') { brk = true; continue; }
      out.push({ index: out.length, label: p.label, start: p.start, end: p.end, breakBefore: brk && out.length > 0, off: off.includes(out.length), act: p.type === 'act', prev: p.type === 'act' && p.duty === 'prev' });
      brk = false;
    }
    return out;
  };

  TT.dayLimits = (s, k) => {
    k = k | 0;
    const n = TT.slots(s, k).length, lim = k ? (s.timeSets[k - 1] || {}).dayLimits : s.dayLimits;
    return TT.days(s).map((_, i) => {
      const v = lim && lim[i];
      return Math.max(0, Math.min(n, v == null ? n : v));
    });
  };

  const toMin = (h) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : NaN; };
  TT.toMin = toMin;

  /**
   * Model masa untuk semakan bertindih guru dan bilik. Satu set: atom = waktu (sama seperti asal).
   * Beberapa set: masa dipecah kepada atom pada setiap sempadan waktu mana-mana set, supaya guru yang
   * mengajar Tahap 1 (10:15-10:45) dan Tahap 2 (10:30-11:00) dikesan bertindih ikut masa sebenar.
   * span[k][p] = [a0, a1) atom yang diliputi waktu p dalam set k.
   */
  TT.timeModel = (s) => {
    const D = TT.days(s).length;
    const days = [...Array(D).keys()];
    const sets = TT.timeSetList(s).map((x, k) => {
      const slots = TT.slots(s, k), limit = TT.dayLimits(s, k), daySlots = days.map((d) => TT.slots(s, k, d));
      // open[d][p]: waktu p wujud pada hari d (dalam had hari itu dan tidak ditanda tiada kelas)
      return { id: x.id, name: x.name, slots, limit, daySlots, open: days.map((d) => daySlots[d].map((sl, p) => p < limit[d] && !sl.off)) };
    });
    const classSet = new Map(s.classes.map((c) => [c.id, TT.classSetIdx(s, c)]));
    if (sets.length === 1) {
      // satu set: atom = nombor waktu (masa ikut hari hanya mengubah paparan, bukan semakan bertindih)
      const sl = sets[0].slots, P = sl.length;
      return {
        multi: false, D, sets, classSet, A: P, bad: [],
        span: [days.map(() => sl.map((_, p) => [p, p + 1]))], aw: new Array(P).fill(1), abrk: sl.map((x) => x.breakBefore),
        aLim: sets[0].limit.slice(), atoms: sl.map((x) => ({ start: x.start, end: x.end }))
      };
    }
    // beberapa set: atom dibina daripada sempadan masa semua set pada semua hari, span[k][d][p] ikut masa hari itu
    const bad = [], pts = new Set(), seenBad = new Set();
    sets.forEach((st) => st.daySlots.forEach((list) => list.forEach((sl) => {
      const a = toMin(sl.start), b = toMin(sl.end);
      if (!(a < b)) { const msg = `${st.name}: waktu ${sl.label} masa tidak sah (${sl.start || '?'}-${sl.end || '?'})`; if (!seenBad.has(msg)) { seenBad.add(msg); bad.push(msg); } }
      else { pts.add(a); pts.add(b); }
    })));
    const b = [...pts].sort((x, y) => x - y), atoms = [];
    for (let i = 0; i + 1 < b.length; i++) {
      const a0 = b[i], a1 = b[i + 1];
      if (sets.some((st) => st.daySlots.some((list) => list.some((sl) => toMin(sl.start) <= a0 && toMin(sl.end) >= a1)))) atoms.push({ s: a0, e: a1 });
    }
    const A = Math.max(1, atoms.length);
    const span = sets.map((st) => st.daySlots.map((list) => list.map((sl) => {
      const a = toMin(sl.start), e = toMin(sl.end);
      if (!(a < e)) return [0, A]; // masa rosak: anggap bertindih dengan semua, lebih selamat daripada terlepas konflik
      let a0 = atoms.findIndex((x) => x.s >= a), a1 = a0;
      while (a1 < atoms.length && atoms[a1].e <= e) a1++;
      return a0 < 0 ? [0, A] : [a0, Math.max(a0 + 1, a1)];
    })));
    const durs = sets.flatMap((st) => st.daySlots.flatMap((list) => list.map((sl) => toMin(sl.end) - toMin(sl.start)).filter((x) => x > 0))).sort((x, y) => x - y);
    const unit = durs.length ? durs[durs.length >> 1] : 30;
    const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const aLim = new Array(D).fill(0);
    sets.forEach((st, k) => st.limit.forEach((n, d) => { if (n > 0) aLim[d] = Math.max(aLim[d], span[k][d][n - 1][1]); }));
    return {
      multi: true, D, sets, classSet, A, bad, span, aLim,
      aw: atoms.map((x) => (x.e - x.s) / unit), abrk: atoms.map((x, i) => i > 0 && x.s > atoms[i - 1].e),
      atoms: atoms.map((x) => ({ start: fmt(x.s), end: fmt(x.e) }))
    };
  };
  // set waktu yang benar-benar digunakan oleh seorang guru atau sebuah bilik (daripada kelas pelajarannya)
  TT.setsUsed = (s, tm, kind, id) => {
    const out = new Set(), cls = tm.multi ? new Map(s.classes.map((c) => [c.id, c])) : null;
    if (tm.multi) for (const l of s.lessons) if (kind === 'room' ? l.roomId === id : l.teacherIds.includes(id)) out.add(TT.lessonSetIdx(s, l, cls));
    return out.size ? [...out].sort((a, b) => a - b) : [0];
  };
  // semua waktu [start, start+len) wujud pada hari d dalam set k
  TT.slotsOpen = (tm, k, d, start, len) => {
    const o = ((tm.sets[k] || tm.sets[0]).open || [])[d];
    if (!o) return false;
    for (let p = start; p < start + len; p++) if (!o[p]) return false;
    return true;
  };
  // atom [a0, a1) bagi `len` waktu bermula `start` dalam set k pada hari d
  TT.atomRange = (tm, k, start, len, d) => {
    const sk = tm.span[k] || tm.span[0], sp = sk[d | 0] || sk[0], f = sp[start], l = sp[start + len - 1] || f;
    return f ? [f[0], l[1]] : [0, 0];
  };

  // ---------- sekatan guru: profil guru + sekatan serentak (mesyuarat, kokurikulum) ----------
  TT.blockApplies = (b, t) => (b.teacherIds && b.teacherIds.length ? b.teacherIds.includes(t.id) : b.dept ? t.dept === b.dept : true);
  // kunci "hari-waktu" (waktu set utama) -> nama sekatan, atau true untuk profil guru
  TT.teacherUnavail = (s, t) => {
    const out = {};
    for (const k of Object.keys(t.unavailable || {})) if (t.unavailable[k]) out[k] = true;
    for (const b of s.blocks || []) {
      if (!TT.blockApplies(b, t)) continue;
      for (const d of b.days) for (let p = Math.min(b.from, b.to); p <= Math.max(b.from, b.to); p++) out[`${d}-${p}`] = b.name || 'Sekatan';
    }
    return out;
  };
  // set "hari|atom" yang disekat untuk seorang guru
  TT.blockedAtoms = (s, tm, t, only) => {
    const out = new Set(), un = only || TT.teacherUnavail(s, t), P = tm.sets[0].slots.length;
    for (const key of Object.keys(un)) {
      const [d, p] = key.split('-').map(Number);
      if (!(d >= 0 && d < tm.D && p >= 0 && p < P)) continue;
      const [a0, a1] = tm.span[0][d][p];
      for (let a = a0; a < a1; a++) out.add(d * tm.A + a);
    }
    return out;
  };

  // Adakah urutan mengajar terputus antara atom a (terakhir diajar) dan atom b (berikutnya)?
  // Satu set: terputus oleh waktu kosong atau rehat. Beberapa set: jurang 10 minit atau lebih; jurang kecil
  // kerana masa set tidak sejajar (contoh 10:15 dan 10:20) masih dikira bersambung.
  TT.RUN_GAP = 10;
  TT.runBroken = (tm, a, b) => (tm.multi ? toMin(tm.atoms[b].start) - toMin(tm.atoms[a].end) >= TT.RUN_GAP : b - a > 1 || !!tm.abrk[b]);
  // Urutan mengajar yang melebihi had: [{ teacherId, day, n, start, end }]. Aktiviti kelas (PKM) tidak memutuskan
  // urutan dan tidak dikira. Satu pelajaran berganda sahaja tidak pernah dianggap melebihi had.
  TT.longRuns = (s, max, tm) => {
    max = max == null ? TT.maxRun(s) : max; if (!max) return [];
    tm = tm || TT.timeModel(s);
    const m = TT.maps(s), by = new Map(), out = [];
    for (const p of s.placements) {
      const l = m.lesson.get(p.lessonId); if (!l) continue;
      const [a0, a1] = TT.atomRange(tm, TT.lessonSetIdx(s, l, m.cls), p.start, p.len, p.day);
      for (const t of l.teacherIds) { const k = `${t}|${p.day}`; if (!by.has(k)) by.set(k, []); by.get(k).push({ a0, a1, n: TT.isAct(l) ? 0 : p.len }); }
    }
    by.forEach((list, key) => {
      const [teacherId, d] = key.split('|');
      list.sort((x, y) => x.a0 - y.a0);
      let run = null;
      const flush = () => { if (run && run.n > Math.max(max, run.big)) out.push({ teacherId, day: +d, n: run.n, start: tm.atoms[run.a0].start, end: tm.atoms[run.last].end }); };
      for (const x of list) {
        if (!run || TT.runBroken(tm, run.last, x.a0)) { flush(); run = { a0: x.a0, last: x.a1 - 1, n: 0, big: 0 }; }
        run.n += x.n; run.big = Math.max(run.big, x.n); run.last = Math.max(run.last, x.a1 - 1);
      }
      flush();
    });
    return out;
  };

  TT.maps = (s) => ({
    subject: new Map(s.subjects.map((x) => [x.id, x])),
    teacher: new Map(s.teachers.map((x) => [x.id, x])),
    cls: new Map(s.classes.map((x) => [x.id, x])),
    room: new Map(s.rooms.map((x) => [x.id, x])),
    lesson: new Map(s.lessons.map((x) => [x.id, x]))
  });

  TT.buildUnits = (s) => {
    const out = [];
    for (const l of s.lessons) {
      const n = Math.max(0, l.perWeek | 0);
      const d = Math.min(l.doubles | 0, n >> 1);
      let k = 0;
      for (let i = 0; i < d; i++) out.push({ id: l.id + ':' + (k++), lessonId: l.id, len: 2 });
      for (let i = 0; i < n - 2 * d; i++) out.push({ id: l.id + ':' + (k++), lessonId: l.id, len: 1 });
    }
    return out;
  };

  // buang penempatan yatim (pelajaran dipadam / bilangan waktu berubah)
  TT.reconcile = (s) => {
    TT.syncLessonGroups(s);
    const len = new Map(TT.buildUnits(s).map((u) => [u.id, u.len]));
    const seen = new Set();
    s.placements = s.placements.filter((p) => {
      if (!len.has(p.unit) || len.get(p.unit) !== p.len || seen.has(p.unit)) return false;
      seen.add(p.unit); return true;
    });
    const l = new Set(s.lessons.map((x) => x.id));
    s.lessons.forEach((x) => {
      x.classIds = x.classIds.filter((id) => s.classes.some((c) => c.id === id));
      x.teacherIds = x.teacherIds.filter((id) => s.teachers.some((t) => t.id === id));
      if (x.roomId && !s.rooms.some((r) => r.id === x.roomId)) x.roomId = null;
    });
    s.reliefs = s.reliefs.filter((r) => l.has(r.lessonId));
    (s.programs || []).forEach((p) => {
      p.classIds = p.classIds.filter((id) => s.classes.some((c) => c.id === id));
      p.teacherIds = p.teacherIds.filter((id) => s.teachers.some((t) => t.id === id));
    });
    return s;
  };

  // buang penempatan yang tidak lagi muat selepas waktu / rehat / set kelas diubah
  TT.prunePlacements = (s) => {
    const tm = TT.timeModel(s), m = TT.maps(s);
    s.placements = s.placements.filter((p) => {
      const st = tm.sets[TT.lessonSetIdx(s, m.lesson.get(p.lessonId), m.cls)], lim = st.limit;
      if (p.day < 0 || p.day >= lim.length || p.start < 0 || p.start + p.len > lim[p.day]) return false;
      for (let k = 1; k < p.len; k++) if (st.slots[p.start + k].breakBefore) return false;
      return true;
    });
    return TT.syncActivities(s);
  };

  // ---------- aktiviti kelas (contoh PKM, Pembentukan Karakter) ----------
  // Jenis waktu 'act': bukan subjek dan bukan rehat. Setiap kelas dalam set itu mendapat "pelajaran aktiviti" tersembunyi
  // (id bermula act_) yang dikunci pada slot itu setiap hari terbuka, dengan guru bertugas = guru aktiviti kelas atau
  // guru kelas. Dengan itu penjana, semakan bertindih guru, relief, cetakan dan paparan guru menggunakan laluan biasa.
  // Id tetap (set + slot + kelas) supaya rekod relief kekal selepas dijana semula.
  TT.ACT_LABEL = 'PKM';
  TT.isAct = (x) => !!x && String(typeof x === 'string' ? x : x.id || '').startsWith('act_');
  const actSlug = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'aktiviti';
  TT.actTeacherOf = (s, c) => {
    const has = (id) => !!id && s.teachers.some((t) => t.id === id);
    return has(c.actTeacherId) ? c.actTeacherId : has(c.homeroomId) ? c.homeroomId : null;
  };
  // Mod "guru waktu sebelumnya" (baris waktu duty: 'prev'): guru yang mengajar kelas itu tepat sebelum aktiviti terus bertugas,
  // jadi gurunya berbeza ikut hari dan ikut jadual semasa. Setiap kelas dan hari ada pelajaran aktiviti sendiri (id ..._d0).
  TT.isAutoDuty = (l) => TT.isAct(l) && !!l.prev;
  TT.prevDuty = (s) => TT.timeSetList(s).some((x) => (x.periods || []).some((p) => p.type === 'act' && p.duty === 'prev'));
  // guru yang terus bertugas: pilihan dalam pelajaran, jika tidak guru pertama
  TT.dutyTeacherOf = (l) => (!l || TT.isAct(l) ? null : l.teacherIds.includes(l.dutyTeacherId) ? l.dutyTeacherId : l.teacherIds[0] || null);
  // slot aktiviti mod "guru waktu sebelumnya" yang tepat selepas waktu `last` dalam set k pada hari d
  TT.dutySlots = (tm, k, d, last) => {
    const st = tm.sets[k] || tm.sets[0], out = [];
    for (let p = last + 1; p < st.slots.length && st.slots[p].prev && (st.open[d] || [])[p]; p++) out.push(p);
    return out;
  };
  // baris lebih dari satu hari dilipat jadi satu untuk senarai dan legenda cetakan
  TT.foldActs = (lessons, oneClass) => {
    const out = [], by = new Map();
    for (const l of lessons) {
      if (!TT.isAutoDuty(l)) { out.push(l); continue; }
      const key = oneClass ? l.subjectId : `${l.subjectId}|${l.classIds.join()}`, x = by.get(key); // oneClass: senarai untuk satu kelas (hari gabungan pun sebaris)
      if (!x) { const n = Object.assign({}, l, { teacherIds: l.teacherIds.slice() }); by.set(key, n); out.push(n); } else { x.perWeek += l.perWeek; x.teacherIds = [...new Set(x.teacherIds.concat(l.teacherIds))]; }
    }
    return out;
  };
  // Sekolah yang mencipta "subjek" aktiviti sendiri pada waktu ini (cth PPK Isnin, PPK Selasa): cari pelajaran yang SEMUA
  // penempatannya hanya pada waktu itu, dan sama ada gurunya ialah guru waktu sebelumnya. Dipanggil sebelum jenis baris ditukar.
  TT.actLeftovers = (s, k, slot) => {
    const m = TT.maps(s), by = new Map(), prevAt = new Map();
    for (const p of s.placements) {
      const l = m.lesson.get(p.lessonId); if (!l || TT.lessonSetIdx(s, l, m.cls) !== k) continue;
      if (!by.has(l.id)) by.set(l.id, { l, on: 0, off: 0, days: [] });
      const x = by.get(l.id);
      if (p.start === slot && p.len === 1) { x.on++; x.days.push(p.day); } else x.off++;
      if (p.start + p.len === slot) l.classIds.forEach((c) => prevAt.set(`${c}|${p.day}`, l));
    }
    const found = [...by.values()].filter((x) => x.on && !x.off && !TT.isAct(x.l));
    let cells = 0, match = 0;
    found.forEach((x) => x.days.forEach((d) => { const q = prevAt.get(`${x.l.classIds[0]}|${d}`); cells++; if (q && x.l.teacherIds.some((t) => q.teacherIds.includes(t))) match++; }));
    const lessonIds = found.map((x) => x.l.id), ids = new Set(lessonIds);
    const subjectIds = [...new Set(found.map((x) => x.l.subjectId))].filter((sid) => !s.lessons.some((l) => !ids.has(l.id) && (l.subjectId === sid || (l.groups || []).some((g) => g.subjectId === sid))));
    return { lessonIds, subjectIds, cells, match };
  };
  // tambah baris aktiviti (lalai PKM, 15 minit) sebelum rehat pertama set k. Waktu selepasnya dianjak 15 minit; had hari,
  // masa ikut hari, "tiada kelas" dan penempatan sedia ada dianjak supaya setiap pelajaran kekal pada waktunya. Pulangkan indeks slot.
  TT.insertActivity = (s, k, label) => {
    k = k | 0;
    const cfg = k ? s.timeSets[k - 1] : s, ps = cfg.periods || s.periods;
    let i = ps.findIndex((p) => p.type === 'break'); if (i < 0) i = ps.length;
    const prev = ps[i - 1], start = prev ? prev.end : '07:30', mins = TT.toMin(start) + 15;
    const end = Number.isFinite(mins) ? `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}` : start;
    const slotIdx = ps.slice(0, i).filter((p) => p.type !== 'break').length, nBefore = TT.slots(s, k).length;
    ps.splice(i, 0, { label: label || TT.ACT_LABEL, start, end, type: 'act' });
    // waktu selepas aktiviti dianjak 15 minit (hari persekolahan bertambah 15 minit), supaya tiada masa bertindih
    const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    for (let j = i + 1; j < ps.length; j++) for (const f of ['start', 'end']) { const v = TT.toMin(ps[j][f]); if (Number.isFinite(v)) ps[j][f] = fmt(v + 15); }
    if (cfg.dayTimes) Object.keys(cfg.dayTimes).forEach((d) => { if (Array.isArray(cfg.dayTimes[d])) cfg.dayTimes[d].splice(i, 0, { start: '', end: '' }); });
    if (cfg.dayOff) Object.keys(cfg.dayOff).forEach((d) => { cfg.dayOff[d] = (cfg.dayOff[d] || []).map((x) => (x >= slotIdx ? x + 1 : x)); });
    const lim = k ? cfg.dayLimits : s.dayLimits;
    const next = TT.days(s).map((_, d) => { const v = lim && lim[d] != null ? lim[d] : nBefore; return v >= slotIdx ? v + 1 : v; });
    if (k) cfg.dayLimits = next; else s.dayLimits = next;
    const m = TT.maps(s), clsMap = m.cls;
    s.placements.forEach((pl) => { const l = m.lesson.get(pl.lessonId); if (l && !TT.isAct(l) && TT.lessonSetIdx(s, l, clsMap) === k && pl.start >= slotIdx) pl.start++; });
    TT.prunePlacements(s);
    return slotIdx;
  };
  TT.syncActivities = (s) => {
    const sets = TT.timeSetList(s);
    const anyAct = sets.some((x) => (x.periods || []).some((p) => p.type === 'act'));
    if (!anyAct && !s.lessons.some(TT.isAct) && !s.subjects.some(TT.isAct)) return s;
    const tm = TT.timeModel(s), lessons = new Map(), subj = new Map(), pls = [], actSlots = new Map(), autos = [];
    sets.forEach((set, k) => {
      const st = tm.sets[k];
      st.slots.forEach((sl, p) => {
        if (!sl.act) return;
        if (!actSlots.has(k)) actSlots.set(k, new Set());
        actSlots.get(k).add(p);
        const label = String(sl.label || '').trim() || TT.ACT_LABEL, sid = 'act_s_' + actSlug(label);
        subj.set(sid, label);
        const days = st.open.map((o, d) => (o[p] ? d : -1)).filter((d) => d >= 0);
        if (!days.length) return;
        if (sl.prev) { autos.push({ set, k, p, sid, days }); return; }
        for (const c of s.classes) {
          if ((tm.classSet.get(c.id) || 0) !== k) continue;
          const t = TT.actTeacherOf(s, c), id = `act_${set.id || 'u'}_${p}_${c.id}`;
          lessons.set(id, { id, classIds: [c.id], subjectId: sid, teacherIds: t ? [t] : [], perWeek: days.length, doubles: 0, roomId: null, act: true, actSlot: p });
          days.forEach((d, i) => pls.push({ unit: `${id}:${i}`, lessonId: id, len: 1, day: d, start: p, locked: true }));
        }
      });
    });
    // subjek aktiviti: dicipta atau dikemas kini; yang tidak lagi digunakan dibuang
    s.subjects = s.subjects.filter((x) => !TT.isAct(x) || subj.has(x.id));
    for (const [id, name] of subj) {
      const x = s.subjects.find((y) => y.id === id);
      if (x) { x.name = name; x.short = name.slice(0, 8); x.act = true; } else s.subjects.push({ id, name, short: name.slice(0, 8), color: '#475569', heavy: false, act: true });
    }
    s.lessons = s.lessons.filter((l) => !TT.isAct(l)).concat([...lessons.values()]);
    // penempatan: buang semua aktiviti lama dan pelajaran biasa yang berada pada slot aktiviti, kemudian letak aktiviti
    const lessonSet = new Map(s.lessons.map((l) => [l.id, l])), clsMap = new Map(s.classes.map((c) => [c.id, c]));
    s.placements = s.placements.filter((pl) => {
      if (TT.isAct(pl.lessonId)) return false;
      const l = lessonSet.get(pl.lessonId); if (!l) return true;
      const a = actSlots.get(TT.lessonSetIdx(s, l, clsMap)); if (!a) return true;
      for (let q = pl.start; q < pl.start + pl.len; q++) if (a.has(q)) return false;
      return true;
    }).concat(pls);
    if (autos.length) syncAutoDuty(s, tm, autos, lessonSet, clsMap);
    return s;
  };

  // mod "guru waktu sebelumnya": guru bertugas diambil daripada pelajaran yang diletak tepat sebelum aktiviti pada hari itu.
  // Kelas gabungan berkongsi satu aktiviti. Waktu sebelumnya kosong: guru aktiviti / guru kelas, tetapi hanya jika guru itu lapang.
  function syncAutoDuty(s, tm, autos, lessonSet, clsMap) {
    const at = new Map(), busy = new Map(), wait = [];
    const occupy = (tid, d, r) => { const key = `${tid}|${d}`; if (!busy.has(key)) busy.set(key, []); busy.get(key).push(r); };
    for (const pl of s.placements) {
      const l = lessonSet.get(pl.lessonId); if (!l || pl.day >= tm.D) continue;
      const k = TT.lessonSetIdx(s, l, clsMap);
      for (let q = pl.start; q < pl.start + pl.len; q++) l.classIds.forEach((c) => at.set(`${c}|${pl.day}|${q}`, pl));
      l.teacherIds.forEach((t) => occupy(t, pl.day, TT.atomRange(tm, k, pl.start, pl.len, pl.day)));
    }
    for (const { set, k, p, sid, days } of autos) {
      let q = p - 1; while (q >= 0 && tm.sets[k].slots[q].prev) q--;
      const range = (d) => TT.atomRange(tm, k, p, 1, d);
      for (const d of days) {
        const done = new Set();
        for (const c of s.classes) {
          if ((tm.classSet.get(c.id) || 0) !== k || done.has(c.id)) continue;
          const pl = q >= 0 ? at.get(`${c.id}|${d}|${q}`) : null, prev = pl && lessonSet.get(pl.lessonId);
          const t = prev ? TT.dutyTeacherOf(prev) : null;
          const classIds = t ? prev.classIds.filter((x) => clsMap.has(x)) : [c.id];
          classIds.forEach((x) => done.add(x));
          const id = `act_${set.id || 'u'}_${p}_${classIds[0]}_d${d}`;
          const l = { id, classIds, subjectId: sid, teacherIds: t ? [t] : [], perWeek: 1, doubles: 0, roomId: null, act: true, actSlot: p, actDay: d, prev: true };
          if (t) occupy(t, d, range(d)); else wait.push({ l, c, d, r: range(d) });
          s.lessons.push(l);
          s.placements.push({ unit: `${id}:0`, lessonId: id, len: 1, day: d, start: p, locked: true });
        }
      }
    }
    for (const { l, c, d, r } of wait) {
      const t = TT.actTeacherOf(s, c); if (!t) continue;
      const teacher = s.teachers.find((x) => x.id === t), bl = TT.blockedAtoms(s, tm, teacher);
      let free = !(busy.get(`${t}|${d}`) || []).some((x) => x[0] < r[1] && r[0] < x[1]);
      for (let a = r[0]; free && a < r[1]; a++) if (bl.has(d * tm.A + a)) free = false;
      if (free) { l.teacherIds = [t]; occupy(t, d, r); }
    }
  }

  TT.unplaced = (s) => {
    const have = new Set(s.placements.map((p) => p.unit));
    return TT.buildUnits(s).filter((u) => !have.has(u.id));
  };

  // beban mengajar seminggu. Aktiviti kelas (PKM) bukan subjek, jadi tidak dikira kecuali withAct (semakan kapasiti)
  TT.teacherLoad = (s, withAct) => {
    const load = new Map(s.teachers.map((t) => [t.id, 0]));
    for (const l of s.lessons) { if (TT.isAct(l) && (!withAct || l.prev)) continue; for (const id of l.teacherIds) if (load.has(id)) load.set(id, load.get(id) + (l.perWeek | 0)); }
    return load;
  };

  TT.slotText = (s, p, k, d) => {
    const sl = TT.slots(s, k, d)[p];
    return sl ? `Waktu ${sl.label} (${sl.start}-${sl.end})` : `Waktu ${p + 1}`;
  };

  TT.classNames = (s, ids) => {
    const m = new Map(s.classes.map((c) => [c.id, c.name]));
    return ids.map((i) => m.get(i)).filter(Boolean).join(', ');
  };

  // ---------- pelajaran berkumpulan ----------
  // Satu blok (satu unit dalam penjana) dengan beberapa kumpulan serentak, setiap satu ada subjek dan guru sendiri
  // (contoh Bahasa Cina dan Bahasa Arab untuk kelas yang sama pada waktu yang sama). l.groups = [{ id, subjectId, teacherIds }].
  // l.teacherIds sentiasa gabungan semua guru kumpulan dan l.subjectId = subjek kumpulan pertama, supaya penjana, semakan
  // bertindih, beban dan paparan lama terus berfungsi tanpa perubahan.
  TT.groupsOf = (l) => (l && Array.isArray(l.groups) && l.groups.length > 1 ? l.groups : null);
  TT.groupOfTeacher = (l, tid) => { const g = TT.groupsOf(l); return g ? g.find((x) => x.teacherIds.includes(tid)) || null : null; };
  // subjek dan guru yang dipaparkan. kind 'teacher' + tid: hanya kumpulan guru itu. Selain itu semua kumpulan.
  TT.lessonView = (s, l, m, kind, tid) => {
    const subj = (id) => m.subject.get(id) || { short: '?', name: '?' };
    const tshort = (ids) => ids.map((i) => (m.teacher.get(i) || {}).short).filter(Boolean).join('/');
    const gs = TT.groupsOf(l);
    if (!gs) { const sub = subj(l.subjectId); return { sub, subShort: sub.short, subName: sub.name, teachers: tshort(l.teacherIds), grouped: false }; }
    if (kind === 'teacher' && tid) {
      const g = gs.find((x) => x.teacherIds.includes(tid));
      if (g) { const sub = subj(g.subjectId); return { sub, subShort: sub.short, subName: sub.name, teachers: tshort(g.teacherIds), grouped: true }; }
    }
    const subs = gs.map((g) => subj(g.subjectId));
    return { sub: subs[0], subShort: subs.map((x) => x.short).join('/'), subName: subs.map((x) => x.name).join(' / '),
      teachers: gs.map((g) => `${subj(g.subjectId).short} ${tshort(g.teacherIds)}`).join(' · '), grouped: true };
  };
  // pastikan l.teacherIds dan l.subjectId sepadan dengan kumpulan; kumpulan dengan subjek hilang dibuang; kurang 2 kumpulan = biasa
  TT.syncLessonGroups = (s) => {
    const tids = new Set(s.teachers.map((t) => t.id)), sids = new Set(s.subjects.map((x) => x.id));
    for (const l of s.lessons) {
      if (!Array.isArray(l.groups)) { delete l.groups; continue; }
      const gs = l.groups.map((g, i) => ({ id: g.id || 'g' + (i + 1), subjectId: g.subjectId, teacherIds: [...new Set((g.teacherIds || []).filter((t) => tids.has(t)))] })).filter((g) => sids.has(g.subjectId));
      if (gs.length < 2) { if (gs.length === 1) { l.subjectId = gs[0].subjectId; l.teacherIds = gs[0].teacherIds; } delete l.groups; continue; }
      l.groups = gs; l.subjectId = gs[0].subjectId; l.teacherIds = [...new Set(gs.flatMap((g) => g.teacherIds))];
    }
    return s;
  };

  TT.lessonLabel = (s, l) => {
    const m = TT.maps(s);
    return `${TT.lessonView(s, l, m).subShort || '?'} ${TT.classNames(s, l.classIds)}`.trim();
  };

  TT.fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };

  // semakan bebas daripada enjin: dipakai UI untuk tunjuk konflik dan oleh ujian
  // Kelas disemak ikut waktu setnya; guru dan bilik ikut atom masa (sama dengan waktu bila satu set).
  TT.validate = (s) => {
    const m = TT.maps(s), tm = TT.timeModel(s), days = TT.days(s);
    const units = new Map(TT.buildUnits(s).map((u) => [u.id, u]));
    const issues = [], bad = new Set(), occ = new Map();
    const add = (sev, msg, ids) => { issues.push({ sev, msg }); ids.forEach((i) => bad.add(i)); };
    const tDay = new Map(), blocked = new Map();
    const blockedOf = (t) => { if (!blocked.has(t.id)) blocked.set(t.id, TT.blockedAtoms(s, tm, t)); return blocked.get(t.id); };
    const when = (d, a) => (tm.multi ? `${days[d].name} ${tm.atoms[a].start}-${tm.atoms[a].end}` : `${days[d].name} waktu ${a + 1}`);
    for (const pl of s.placements) {
      const u = units.get(pl.unit); if (!u) continue;
      const l = m.lesson.get(u.lessonId);
      const label = TT.lessonLabel(s, l);
      const k = TT.lessonSetIdx(s, l, m.cls), st = tm.sets[k];
      if (pl.day < 0 || pl.day >= days.length || pl.start < 0 || pl.start + u.len > st.limit[pl.day]) {
        add('error', `${label} berada di luar waktu sekolah`, [pl.unit]); continue;
      }
      if (!TT.slotsOpen(tm, k, pl.day, pl.start, u.len)) { add('error', `${label} diletak pada waktu tiada kelas (${days[pl.day].name})`, [pl.unit]); continue; }
      for (let j = 1; j < u.len; j++) {
        if (st.slots[pl.start + j].breakBefore) { add('error', `${label} (waktu berganda) melintasi waktu rehat`, [pl.unit]); break; }
      }
      const push = (key) => { if (!occ.has(key)) occ.set(key, new Set()); occ.get(key).add(pl.unit); };
      for (let j = 0; j < u.len; j++) l.classIds.forEach((c) => push(`c|${c}|${pl.day}|${pl.start + j}`));
      const [a0, a1] = TT.atomRange(tm, k, pl.start, u.len, pl.day);
      for (let a = a0; a < a1; a++) {
        l.teacherIds.forEach((t) => push(`t|${t}|${pl.day}|${a}`));
        if (l.roomId) push(`r|${l.roomId}|${pl.day}|${a}`);
      }
      for (const tid of l.teacherIds) {
        const t = m.teacher.get(tid); if (!t) continue;
        const bl = blockedOf(t);
        for (let a = a0; a < a1; a++) {
          if (bl.has(pl.day * tm.A + a)) { add('error', `${t.name} tidak boleh mengajar ${when(pl.day, a)} (${label})`, [pl.unit]); break; }
        }
        if (l.prev) continue; // sambungan waktu sebelumnya, bukan waktu tambahan
        const key = `${tid}|${pl.day}`; tDay.set(key, (tDay.get(key) || 0) + u.len);
      }
    }
    const seen = new Set();
    occ.forEach((set, key) => {
      if (set.size < 2) return;
      const [kind, id, d, p] = key.split('|');
      // set berbilang: satu waktu boleh meliputi beberapa atom; lapor sekali sahaja
      if (tm.multi) { const sig = `${kind}|${id}|${d}|${[...set].sort().join(',')}`; if (seen.has(sig)) return; seen.add(sig); }
      const who = kind === 'c' ? (m.cls.get(id) || {}).name : kind === 't' ? (m.teacher.get(id) || {}).name : (m.room.get(id) || {}).name;
      const what = { c: 'Kelas', t: 'Guru', r: 'Bilik' }[kind];
      const names = [...set].map((uid) => TT.lessonLabel(s, m.lesson.get(units.get(uid).lessonId)));
      const at = kind === 'c' ? `${days[d].name} waktu ${+p + 1}` : when(+d, +p);
      add('error', `${what} ${who} bertindih pada ${at}: ${names.join(' / ')}`, [...set]);
    });
    tDay.forEach((n, key) => {
      const [tid, d] = key.split('|'); const t = m.teacher.get(tid);
      if (t && t.maxPerDay && n > t.maxPerDay) issues.push({ sev: 'warn', msg: `${t.name} mengajar ${n} waktu pada ${days[d].name} (had ${t.maxPerDay})` });
    });
    const maxRun = TT.maxRun(s);
    TT.longRuns(s, maxRun, tm).forEach((r) => issues.push({ sev: 'warn', msg: `${(m.teacher.get(r.teacherId) || {}).name} mengajar ${r.n} waktu berturut-turut pada ${days[r.day].name}, ${r.start}-${r.end} (had ${maxRun})` }));
    // aktiviti "guru waktu sebelumnya" tanpa guru: hanya bermakna selepas jadual ada pelajaran
    if (s.placements.some((p) => !TT.isAct(p.lessonId))) {
      const none = s.lessons.filter((l) => l.prev && !l.teacherIds.length && l.classIds.some((c) => s.placements.some((p) => !TT.isAct(p.lessonId) && p.day === l.actDay && (m.lesson.get(p.lessonId) || { classIds: [] }).classIds.includes(c))));
      if (none.length) issues.push({ sev: 'warn', msg: `${none.length} petak ${(m.subject.get(none[0].subjectId) || {}).name || TT.ACT_LABEL} tiada guru bertugas kerana waktu sebelumnya kosong: ${none.slice(0, 4).map((l) => `${TT.classNames(s, l.classIds)} (${days[l.actDay].name})`).join(', ')}${none.length > 4 ? ' dan lain-lain' : ''}` });
    }
    const un = TT.unplaced(s).length;
    if (un) issues.push({ sev: 'warn', msg: `${un} waktu pelajaran belum diletakkan dalam jadual` });
    return { issues, bad };
  };

  // masa dua set yang berbeza 1-4 minit sahaja (contoh 07:15 dan 07:16) hampir pasti tersilap taip
  TT.nearTimes = (tm) => {
    if (!tm.multi) return [];
    const at = new Map();
    tm.sets.forEach((st) => st.daySlots.forEach((list) => list.forEach((sl) => [sl.start, sl.end].forEach((h) => {
      const v = toMin(h); if (!Number.isFinite(v)) return;
      if (!at.has(v)) at.set(v, { h, sets: new Set() }); at.get(v).sets.add(st.name);
    }))));
    const v = [...at.keys()].sort((a, b) => a - b), out = [];
    for (let i = 0; i + 1 < v.length; i++) if (v[i + 1] - v[i] < 5) {
      const a = at.get(v[i]), b = at.get(v[i + 1]);
      out.push(`Semak masa: ${a.h} (${[...a.sets].join(', ')}) dan ${b.h} (${[...b.sets].join(', ')}) berbeza ${v[i + 1] - v[i]} minit sahaja. Mungkin tersilap taip di Tetapan > Waktu.`);
    }
    return out;
  };

  // semakan awal sebelum jana: cari masalah data yang pasti menyebabkan jadual gagal
  TT.precheck = (s) => {
    const out = [], m = TT.maps(s), tm = TT.timeModel(s), days = TT.days(s);
    const totals = tm.sets.map((st) => st.open.reduce((a, o) => a + o.filter(Boolean).length, 0));
    const tLoad = TT.teacherLoad(s, true), wLoad = TT.teacherLoad(s), cLoad = new Map(), rLoad = new Map();
    tm.bad.forEach((msg) => out.push({ sev: 'error', msg: `Set waktu ${msg}` }));
    TT.nearTimes(tm).forEach((x) => out.push({ sev: 'warn', msg: x }));
    for (const l of s.lessons) {
      if (l.prev) { l.classIds.forEach((c) => cLoad.set(c, (cLoad.get(c) || 0) + 1)); continue; } // guru ikut jadual, bukan data
      const lab = TT.lessonLabel(s, l);
      if (!l.classIds.length) out.push({ sev: 'error', msg: `Pelajaran "${lab}" tiada kelas` });
      if (!l.teacherIds.length) out.push({ sev: 'warn', msg: TT.isAct(l) ? `Kelas ${TT.classNames(s, l.classIds)}: tiada guru bertugas ${(m.subject.get(l.subjectId) || {}).name || TT.ACT_LABEL}. Isi guru kelas, atau pilih guru bertugas dalam borang kelas.` : `Pelajaran "${lab}" tiada guru` });
      if (!(l.perWeek > 0)) out.push({ sev: 'warn', msg: `Pelajaran "${lab}" bilangan waktu seminggu 0` });
      // peraturan hari/waktu subjek: anggaran kapasiti (petak yang dibenarkan) mesti cukup untuk waktu seminggu
      const rules = TT.lessonRules(s, l);
      if (rules.length && l.perWeek > 0) {
        const P = TT.slots(s, TT.lessonSetIdx(s, l, m.cls)).length;
        const cap = Math.min(...rules.map((r) => r.hari.reduce((a, d) => a + (r.bebas === d || !r.waktu.length ? P : r.waktu.filter((p) => p <= P).length), 0)));
        if (cap < l.perWeek) out.push({ sev: 'error', msg: `Pelajaran "${lab}": peraturan hari/waktu subjek hanya beri ${cap} petak, tetapi perlu ${l.perWeek} waktu seminggu. Tambah hari atau waktu dibenarkan.` });
      }
      if (new Set(l.teacherIds).size !== l.teacherIds.length) out.push({ sev: 'error', msg: `Pelajaran "${lab}" guna guru yang sama dua kali` });
      if (TT.groupsOf(l)) {
        const all = l.groups.flatMap((g) => g.teacherIds);
        if (new Set(all).size !== all.length) out.push({ sev: 'error', msg: `Pelajaran berkumpulan "${lab}": seorang guru tidak boleh berada dalam dua kumpulan serentak` });
        l.groups.forEach((g) => { if (!g.teacherIds.length) out.push({ sev: 'warn', msg: `Pelajaran berkumpulan "${lab}": kumpulan ${(m.subject.get(g.subjectId) || {}).name || '?'} tiada guru` }); });
      }
      if (tm.multi && new Set(l.classIds.map((c) => tm.classSet.get(c) || 0)).size > 1) out.push({ sev: 'error', msg: `Pelajaran gabungan "${lab}" mencampurkan kelas daripada set waktu berlainan` });
      l.classIds.forEach((c) => cLoad.set(c, (cLoad.get(c) || 0) + (l.perWeek | 0)));
      if (l.roomId) rLoad.set(l.roomId, (rLoad.get(l.roomId) || 0) + (l.perWeek | 0));
    }
    for (const t of s.teachers) {
      // kapasiti sebenar: setiap hari terhad oleh waktu yang boleh diajar dan had harian guru.
      // Set berbilang: ambil set yang paling banyak waktu lapang hari itu (anggaran atas, tidak pernah salah tuduh)
      const bl = TT.blockedAtoms(s, tm, t);
      let cap = 0;
      for (let d = 0; d < days.length; d++) {
        let avail = 0;
        tm.sets.forEach((st, k) => {
          let n = 0;
          for (let p = 0; p < st.limit[d]; p++) {
            if (!st.open[d][p]) continue;
            const [a0, a1] = tm.span[k][d][p]; let ok = true;
            for (let a = a0; a < a1; a++) if (bl.has(d * tm.A + a)) { ok = false; break; }
            if (ok) n++;
          }
          avail = Math.max(avail, n);
        });
        cap += t.maxPerDay > 0 ? Math.min(avail, t.maxPerDay) : avail;
      }
      const load = tLoad.get(t.id) || 0;
      if (load > cap) out.push({ sev: 'error', msg: `${t.name}: ${load} waktu tetapi kapasiti sebenar cuma ${cap} (slot tidak boleh + had harian)` });
      else if (t.maxPerWeek && (wLoad.get(t.id) || 0) > t.maxPerWeek) out.push({ sev: 'warn', msg: `${t.name}: ${wLoad.get(t.id) || 0} waktu melebihi had mingguan ${t.maxPerWeek}` });
      if (t.maxPerDay && load > t.maxPerDay * days.length) out.push({ sev: 'error', msg: `${t.name}: ${load} waktu tidak muat dengan had harian ${t.maxPerDay}` });
    }
    for (const c of s.classes) {
      const load = cLoad.get(c.id) || 0, total = totals[tm.classSet.get(c.id) || 0];
      if (load > total) out.push({ sev: 'error', msg: `Kelas ${c.name}: ${load} waktu tetapi jadual cuma ada ${total} slot` });
    }
    const most = Math.max(...totals);
    for (const r of s.rooms) {
      const load = rLoad.get(r.id) || 0;
      if (load > most) out.push({ sev: 'error', msg: `Bilik ${r.name}: ${load} waktu melebihi ${most} slot` });
    }
    return out;
  };

  // peraturan hari-waktu subjek (contoh PJ): subjek.aturan = { hari: [indeks hari], waktu: [nombor waktu 1-based], bebas: indeks hari }
  // hari tak dalam senarai = tidak boleh; waktu kosong = semua waktu; hari "bebas" tidak terikat kepada senarai waktu
  TT.subjectRule = (s, subjectId) => {
    const x = (s.subjects || []).find((y) => y.id === subjectId), a = x && x.aturan;
    if (!a || !Array.isArray(a.hari) || !a.hari.length) return null;
    return { nama: x.name, hari: a.hari.map(Number), waktu: (a.waktu || []).map(Number).filter((p) => p >= 1), bebas: a.bebas == null ? null : +a.bebas };
  };
  // semua peraturan subjek bagi satu pelajaran (pelajaran berkumpulan: setiap subjek kumpulan mesti dipatuhi)
  TT.lessonRules = (s, l) => {
    const sids = l.groups && l.groups.length ? l.groups.map((g) => g.subjectId) : [l.subjectId];
    return [...new Set(sids)].map((id) => TT.subjectRule(s, id)).filter(Boolean);
  };
  // sah jika hari d dibenarkan dan setiap waktu yang diduduki (start 0-based, len petak) ada dalam senarai waktu
  TT.ruleAllows = (r, d, start, len) => {
    if (!r.hari.includes(d)) return false;
    if (r.bebas === d || !r.waktu.length) return true;
    for (let k = 0; k < len; k++) if (!r.waktu.includes(start + k + 1)) return false;
    return true;
  };

  // semak sama ada satu penempatan sah (tanpa melihat kos lembut). `ignore` = unit yang dianggap tiada.
  TT.checkPlacement = (s, unitId, day, start, ignore, ctx) => {
    ignore = ignore || new Set([unitId]);
    // ctx boleh dikongsi antara banyak panggilan (cth sorot petak semasa seret) supaya tidak dikira semula
    ctx = ctx || TT.placeCtx(s);
    const { m, tm, days } = ctx;
    const unit = ctx.units.get(unitId);
    if (!unit) return { ok: false, reason: 'Unit tidak wujud', blockers: [] };
    const l = m.lesson.get(unit.lessonId), k = TT.lessonSetIdx(s, l, m.cls), st = tm.sets[k];
    if (day < 0 || day >= days.length || start < 0 || start + unit.len > st.limit[day]) return { ok: false, reason: 'Di luar waktu sekolah hari itu', blockers: [] };
    if (!TT.slotsOpen(tm, k, day, start, unit.len)) return { ok: false, reason: 'Tiada kelas pada waktu ini hari itu', blockers: [] };
    const badRule = TT.lessonRules(s, l).find((r) => !TT.ruleAllows(r, day, start, unit.len));
    if (badRule) return { ok: false, reason: `${badRule.nama} tidak dibenarkan pada waktu ini (peraturan hari/waktu subjek)`, blockers: [] };
    for (let j = 1; j < unit.len; j++) {
      if (st.slots[start + j].breakBefore) return { ok: false, reason: 'Waktu berganda tidak boleh melintasi rehat', blockers: [] };
    }
    // slot aktiviti mod "guru waktu sebelumnya" dipadankan semula selepas alih; ia sendiri tidak boleh diisi pelajaran
    if (!TT.isAct(l)) for (let j = 0; j < unit.len; j++) if (st.slots[start + j].prev) return { ok: false, reason: `Waktu ini untuk ${st.slots[start + j].label || TT.ACT_LABEL}`, blockers: [] };
    const [a0, a1] = TT.atomRange(tm, k, start, unit.len, day);
    // tempoh sibuk seorang guru: pelajaran itu, tambah aktiviti selepasnya jika guru itu yang terus bertugas
    const spans = (x, kx, p, len, tid) => {
      const out = [TT.atomRange(tm, kx, p, len, day)];
      if (TT.dutyTeacherOf(x) === tid) TT.dutySlots(tm, kx, day, p + len - 1).forEach((q) => out.push(TT.atomRange(tm, kx, q, 1, day)));
      return out;
    };
    for (const tid of l.teacherIds) {
      const t = m.teacher.get(tid); if (!t) continue;
      const un = TT.teacherUnavail(s, t), bl = TT.blockedAtoms(s, tm, t, un);
      for (const [x0, x1] of spans(l, k, start, unit.len, tid)) for (let a = x0; a < x1; a++) {
        if (bl.has(day * tm.A + a)) {
          const why = Object.keys(un).map((x) => x.split('-').map(Number)).find(([d, p]) => d === day && tm.span[0][d][p] && tm.span[0][d][p][0] <= a && a < tm.span[0][d][p][1]);
          const name = why && un[why.join('-')];
          return { ok: false, reason: typeof name === 'string' ? `${t.name} ada ${name} pada waktu ini` : `${t.name} tidak boleh mengajar pada waktu ini`, blockers: [] };
        }
      }
    }
    const blockers = new Set(); let reason = '';
    for (const pl of s.placements) {
      if (ignore.has(pl.unit) || pl.day !== day) continue;
      const o = ctx.units.get(pl.unit); if (!o) continue;
      const ol = m.lesson.get(o.lessonId), ok = TT.lessonSetIdx(s, ol, m.cls);
      if (ol.prev) continue;
      const sharedC = ol.classIds.find((c) => l.classIds.includes(c));
      let hit = false;
      if (sharedC) hit = !(pl.start >= start + unit.len || start >= pl.start + o.len);
      const [b0, b1] = TT.atomRange(tm, ok, pl.start, o.len, day);
      const overlap = b0 < a1 && a0 < b1;
      const sharedT = ol.teacherIds.find((t) => l.teacherIds.includes(t) && spans(l, k, start, unit.len, t).some((x) => spans(ol, ok, pl.start, o.len, t).some((y) => y[0] < x[1] && x[0] < y[1])));
      const sharedR = overlap && ol.roomId && ol.roomId === l.roomId;
      if (hit || sharedT || sharedR) {
        blockers.add(pl.unit);
        if (!reason) reason = sharedT ? `Guru ${(m.teacher.get(sharedT) || {}).name} sudah mengajar ${TT.lessonLabel(s, ol)}`
          : hit ? `Kelas ${(m.cls.get(sharedC) || {}).name} sudah ada ${TT.lessonLabel(s, ol)}`
            : `Bilik ${(m.room.get(l.roomId) || {}).name} sedang digunakan`;
      }
    }
    return blockers.size ? { ok: false, reason, blockers: [...blockers] } : { ok: true, blockers: [] };
  };
  TT.placeCtx = (s) => ({ m: TT.maps(s), tm: TT.timeModel(s), days: TT.days(s), units: new Map(TT.buildUnits(s).map((u) => [u.id, u])) });

  const placementOf = (s, id) => s.placements.find((p) => p.unit === id);

  // alih unit ke slot baharu; jika slot diduduki satu unit lain, cuba tukar tempat
  // pelajaran beralih = guru bertugas aktiviti "guru waktu sebelumnya" turut berubah
  const reDuty = (s, r) => { if (r && r.ok !== false && TT.prevDuty(s)) TT.syncActivities(s); return r; };
  TT.applyMove = (s, unitId, day, start) => reDuty(s, moveUnit(s, unitId, day, start));
  const moveUnit = (s, unitId, day, start) => {
    const unit = TT.buildUnits(s).find((u) => u.id === unitId);
    if (!unit) return { ok: false, reason: 'Unit tidak wujud' };
    const cur = placementOf(s, unitId);
    if (cur && cur.locked) return { ok: false, reason: 'Waktu ini dikunci. Buka kunci dahulu.' };
    const set = (d, st) => {
      if (cur) { cur.day = d; cur.start = st; } else s.placements.push({ unit: unitId, lessonId: unit.lessonId, len: unit.len, day: d, start: st, locked: false });
    };
    const r = TT.checkPlacement(s, unitId, day, start);
    if (r.ok) { set(day, start); return { ok: true }; }
    if (r.blockers.length !== 1) return { ok: false, reason: r.reason };
    const other = placementOf(s, r.blockers[0]);
    if (!other || other.locked) return { ok: false, reason: other ? 'Waktu sasaran dikunci' : r.reason };
    const ig = new Set([unitId, other.unit]);
    if (!TT.checkPlacement(s, unitId, day, start, ig).ok) return { ok: false, reason: r.reason };
    if (!cur) {
      // unit dari senarai "belum diletak": unit yang menghalang dikeluarkan dari jadual
      s.placements = s.placements.filter((p) => p !== other);
      set(day, start); return { ok: true, swapped: true };
    }
    if (!TT.checkPlacement(s, other.unit, cur.day, cur.start, ig).ok) return { ok: false, reason: `Tidak boleh tukar tempat: ${r.reason}` };
    const od = other.day, os = other.start, cd = cur.day, cs = cur.start;
    other.day = cd; other.start = cs; cur.day = od; cur.start = os;
    // dua unit berlainan panjang boleh bertindih sesama sendiri selepas tukar; semak dan batalkan jika perlu
    if (TT.prevDuty(s)) TT.syncActivities(s);
    const bad = TT.validate(s).bad;
    if (bad.has(unitId) || bad.has(other.unit)) {
      other.day = od; other.start = os; cur.day = cd; cur.start = cs;
      if (TT.prevDuty(s)) TT.syncActivities(s);
      return { ok: false, reason: 'Tukar tempat menyebabkan konflik lain' };
    }
    return { ok: true, swapped: true };
  };

  TT.unplace = (s, unitId) => {
    const p = placementOf(s, unitId);
    if (p && p.locked) return false;
    s.placements = s.placements.filter((x) => x.unit !== unitId); reDuty(s, {}); return true;
  };
  TT.toggleLock = (s, unitId) => { const p = placementOf(s, unitId); if (p) p.locked = !p.locked; };

});
