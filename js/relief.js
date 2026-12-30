(function (root) {
  'use strict';
  const TT = root.TT || (root.TT = {});

  TT.ABSENCE_REASONS = ['MC', 'Cuti Rehat', 'Cuti Kecemasan', 'Kursus / Bengkel', 'Urusan Rasmi', 'Cuti Bersalin', 'Lain-lain'];

  TT.dateToDay = (s, iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    return TT.days(s).findIndex((x) => x.dow === dow);
  };

  TT.todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // tarikh sama atau hari persekolahan seterusnya (cth Ahad -> Isnin dalam minggu Isnin-Jumaat)
  TT.nextSchoolDay = (s, iso) => {
    for (let i = 0; i < 8; i++) { const d = TT.addDays(iso, i); if (TT.dateToDay(s, d) >= 0) return d; }
    return iso;
  };

  TT.addDays = (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const x = new Date(y, m - 1, d + n);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };

  // jadual mengajar setiap guru: Map(teacherId -> [hari][atom] = placement).
  // Satu set waktu: atom = waktu. Set berbilang: atom = potongan masa (lihat TT.timeModel).
  // iso (pilihan): kelas yang dibatalkan oleh program pada tarikh itu dianggap waktu lapang
  TT.teacherGrid = (s, tm, iso) => {
    tm = tm || TT.timeModel(s);
    const D = tm.D, A = tm.A, m = TT.maps(s);
    const prog = iso ? TT.dayPrograms(s, iso, tm) : null, pday = prog && prog.list.length ? TT.dateToDay(s, iso) : -1;
    const grid = new Map(s.teachers.map((t) => [t.id, Array.from({ length: D }, () => new Array(A).fill(null))]));
    for (const pl of s.placements) {
      const l = m.lesson.get(pl.lessonId); if (!l) continue;
      const k = TT.lessonSetIdx(s, l, m.cls);
      for (let j = 0; j < pl.len; j++) {
        if (pl.day === pday && prog.cancelled(l, k, pl.start + j)) continue;
        const [a0, a1] = TT.atomRange(tm, k, pl.start + j, 1, pl.day);
        for (const tid of l.teacherIds) {
          const g = grid.get(tid); if (!g || !g[pl.day]) continue;
          for (let a = a0; a < a1; a++) g[pl.day][a] = pl;
        }
      }
    }
    return grid;
  };

  const covers = (a, p) => (a.from == null || p >= a.from) && (a.to == null || p <= a.to);
  // tidak hadir disimpan dalam waktu set utama; untuk set lain, bandingkan ikut masa sebenar
  TT.absCovers = (tm, a, k, p, d) => {
    if (a.from == null && a.to == null) return true;
    if (!tm.multi || !k) return covers(a, p);
    d = d | 0;
    const sp = tm.span[k][d][p], P0 = tm.sets[0].slots.length; if (!sp || !P0) return false;
    const f = Math.min(P0 - 1, a.from == null ? 0 : a.from), t = Math.min(P0 - 1, a.to == null ? P0 - 1 : a.to);
    return sp[0] < tm.span[0][d][t][1] && tm.span[0][d][f][0] < sp[1];
  };

  TT.absentAt = (s, iso, teacherId, p, k, tm) => {
    tm = tm || TT.timeModel(s);
    return s.absences.find((a) => a.date === iso && a.teacherId === teacherId && TT.absCovers(tm, a, k || 0, p, TT.dateToDay(s, iso)));
  };

  // ---------- program / kelas batal ----------
  // Satu program pada satu tarikh: kelas yang terlibat tidak belajar pada masa itu (gurunya lapang), dan guru urus setia
  // dianggap bertugas di program (kelas mereka yang masih berjalan perlu relief, dan mereka tidak dicadangkan sebagai ganti).
  // Jadual asal tidak disentuh. Waktu dikira terlibat jika bertindih dengan masa sebenar program.
  TT.programsOn = (s, iso) => (s.programs || []).filter((p) => p.date === iso);
  const progHits = (p, sl) => {
    if (!p.from && !p.to) return true;
    if (!sl) return false;
    const a = TT.toMin(sl.start), b = TT.toMin(sl.end), f = p.from ? TT.toMin(p.from) : 0, t = p.to ? TT.toMin(p.to) : 1440;
    return !(a < b) || (a < t && f < b);
  };
  TT.dayPrograms = (s, iso, tm) => {
    const list = TT.programsOn(s, iso), day = TT.dateToDay(s, iso);
    if (!list.length || day < 0) return { list, cancelled: () => null, crew: () => null };
    tm = tm || TT.timeModel(s);
    const slot = (k, p) => ((tm.sets[k] || tm.sets[0]).daySlots[day] || [])[p];
    return {
      list,
      // pelajaran batal hanya jika SEMUA kelasnya terlibat (kelas gabungan yang tinggal separuh masih perlu guru)
      cancelled: (l, k, p) => {
        const sl = slot(k, p), by = l.classIds.map((c) => list.find((x) => x.classIds.includes(c) && progHits(x, sl)));
        return by.length && by.every(Boolean) ? by[0] : null;
      },
      crew: (tid, k, p) => list.find((x) => x.teacherIds.includes(tid) && progHits(x, slot(k, p))) || null
    };
  };
  // guru tiada di kelas pada waktu itu: tidak hadir, atau urus setia program
  TT.awayAt = (s, iso, tid, p, k, tm, prog) => TT.absentAt(s, iso, tid, p, k, tm) || (prog || TT.dayPrograms(s, iso, tm)).crew(tid, k || 0, p);
  // guru tidak hadir / urus setia untuk satu rekod relief masih bertugas pada aktiviti selepas waktu ini? Pulangkan slot aktiviti itu.
  // Guru ganti waktu terakhir terus mengambil aktiviti (mod "guru waktu sebelumnya"), jadi ia bukan keperluan berasingan.
  TT.reliefTail = (s, r, tm, ctx) => {
    const l = (ctx && ctx.lesson ? ctx.lesson.get(r.lessonId) : s.lessons.find((x) => x.id === r.lessonId));
    if (!l || TT.dutyTeacherOf(l) !== r.absentTeacherId || !r.periods.length) return [];
    const day = TT.dateToDay(s, r.date); if (day < 0) return [];
    const k = TT.lessonSetIdx(s, l), last = r.periods[r.periods.length - 1];
    // hanya waktu terakhir pelajaran itu yang bersambung kepada aktiviti
    if (!tm.sets[k] || !(tm.sets[k].slots[last + 1] || {}).prev) return [];
    const prog = (ctx && ctx.prog) || TT.dayPrograms(s, r.date, tm);
    return TT.dutySlots(tm, k, day, last).filter((p) => !prog.cancelled(l, k, p) && TT.awayAt(s, r.date, r.absentTeacherId, p, k, tm, prog));
  };

  // blok relief = satu pelajaran yang terlibat dengan ketidakhadiran, mungkin 1-2 waktu bersambung.
  // periods = indeks waktu dalam set kelas itu (k); tail = slot aktiviti yang diambil sekali oleh guru ganti yang sama
  TT.reliefNeeds = (s, iso) => {
    const day = TT.dateToDay(s, iso); if (day < 0) return [];
    const tm = TT.timeModel(s), m = TT.maps(s), prog = TT.dayPrograms(s, iso, tm);
    const out = [], tails = new Set(), auto = [];
    const absences = s.absences.filter((a) => a.date === iso);
    const away = [...new Set(absences.map((a) => a.teacherId).concat(prog.list.flatMap((p) => p.teacherIds)))];
    for (const tid of away) {
      const mine = absences.filter((a) => a.teacherId === tid);
      for (const pl of s.placements) {
        if (pl.day !== day) continue;
        const l = m.lesson.get(pl.lessonId);
        if (!l || !l.teacherIds.includes(tid)) continue;
        const k = TT.lessonSetIdx(s, l, m.cls), lim = tm.sets[k].limit[day];
        const periods = []; let src = null, crew = null;
        for (let j = 0; j < pl.len; j++) {
          const p = pl.start + j; if (p >= lim || prog.cancelled(l, k, p)) continue;
          const a = mine.find((x) => TT.absCovers(tm, x, k, p, day)), c = a ? null : prog.crew(tid, k, p);
          if (!a && !c) continue;
          if (!src && a) src = a;
          if (!crew && c) crew = c;
          periods.push(p);
        }
        if (!periods.length) continue;
        const base = `${iso}|${tid}|${pl.unit}`;
        // pelajaran berkumpulan: keperluan ialah untuk kumpulan guru yang tidak hadir sahaja (subjek kumpulan itu)
        const grp = TT.groupOfTeacher(l, tid);
        const mk = (key, ps) => {
          const n = { key, base, date: iso, day, k, absenceId: src ? src.id : null, programId: src ? null : crew.id, absentTeacherId: tid, groupId: grp ? grp.id : '',
            unitId: pl.unit, lessonId: l.id, classIds: l.classIds, subjectId: grp ? grp.subjectId : l.subjectId, roomId: l.roomId, periods: ps, tail: [] };
          n.tail = TT.reliefTail(s, n, tm, { lesson: m.lesson, prog });
          n.tail.forEach((p) => l.classIds.forEach((c) => tails.add(`${tid}|${c}|${p}`)));
          (l.prev ? auto : out).push(n);
        };
        // pecah waktu berganda: setiap waktu satu keperluan sendiri supaya boleh diberi kepada guru berlainan.
        // Rekod sedia ada dihormati: relief yang sudah disimpan sebagai satu blok kekal satu blok (dan sebaliknya).
        const cfgR = s.settings.relief || {};
        const hasWhole = s.reliefs.some((r) => r.date === iso && r.key === base);
        const hasSplit = s.reliefs.some((r) => r.date === iso && r.key.startsWith(base + '|p'));
        const split = periods.length > 1 && (hasSplit || (cfgR.splitDouble && !hasWhole));
        if (split) periods.forEach((p) => mk(`${base}|p${p}`, [p])); else mk(base, periods);
      }
    }
    // aktiviti yang sudah diambil bersama waktu sebelumnya bukan keperluan sendiri
    auto.forEach((n) => { if (!n.classIds.every((c) => tails.has(`${n.absentTeacherId}|${c}|${n.periods[0]}`))) out.push(n); });
    const t0 = (n) => (tm.multi ? TT.atomRange(tm, n.k, n.periods[0], 1, n.day)[0] : n.periods[0]);
    out.sort((x, y) => t0(x) - t0(y) || x.absentTeacherId.localeCompare(y.absentTeacherId));
    return out;
  };

  const recordOf = (s, need) => s.reliefs.find((r) => r.key === need.key && r.periods.join() === need.periods.join());

  TT.reliefRecord = recordOf;

  // status: assigned (guru ganti), kendiri (kelas kendiri), gabung (gabung dengan kelas lain, mergeClassId pilihan)
  TT.setRelief = (s, need, status, teacherId, note, mergeClassId) => {
    s.reliefs = s.reliefs.filter((r) => r.key !== need.key);
    if (!status) return;
    s.reliefs.push({
      id: TT.uid('rl'), key: need.key, date: need.date, absentTeacherId: need.absentTeacherId, unitId: need.unitId,
      lessonId: need.lessonId, classIds: need.classIds, subjectId: need.subjectId, periods: need.periods.slice(),
      status, reliefTeacherId: status === 'assigned' ? teacherId : null, note: note || '',
      mergeClassId: status === 'gabung' ? mergeClassId || null : null
    });
  };

  // kelas lain yang sedang belajar dengan guru yang hadir pada waktu keperluan: calon untuk digabungkan
  TT.mergeCandidates = (s, need) => {
    const tm = TT.timeModel(s), m = TT.maps(s), mine = new Set(need.classIds), prog = TT.dayPrograms(s, need.date, tm);
    const level = new Set(need.classIds.map((c) => String((m.cls.get(c) || {}).level || '')));
    const out = [];
    for (const pl of s.placements) {
      if (pl.day !== need.day) continue;
      const l = m.lesson.get(pl.lessonId); if (!l || l.classIds.some((c) => mine.has(c))) continue;
      const k = TT.lessonSetIdx(s, l, m.cls); if (k !== need.k) continue;
      if (!need.periods.every((p) => p >= pl.start && p < pl.start + pl.len)) continue;
      if (need.periods.some((p) => prog.cancelled(l, k, p))) continue;
      const present = l.teacherIds.filter((t) => !need.periods.some((p) => TT.awayAt(s, need.date, t, p, k, tm, prog)));
      if (!present.length) continue;
      for (const c of l.classIds) {
        const cls = m.cls.get(c); if (!cls) continue;
        out.push({ cls, teacher: m.teacher.get(present[0]) || null, subject: m.subject.get(l.subjectId) || null, sameLevel: level.has(String(cls.level || '')) });
      }
    }
    out.sort((a, b) => (b.sameLevel - a.sameLevel) || a.cls.name.localeCompare(b.cls.name));
    return out;
  };

  // padam rekod relief yang tidak lagi sepadan dengan keperluan (cth selepas padam ketidakhadiran)
  TT.reliefSync = (s, iso) => {
    const keys = new Set(TT.reliefNeeds(s, iso).map((n) => n.key + '#' + n.periods.join()));
    s.reliefs = s.reliefs.filter((r) => r.date !== iso || keys.has(r.key + '#' + r.periods.join()));
  };

  // selepas program ditambah, diubah atau dipadam: buang agihan yang tidak lagi diperlukan, dan agihan kepada guru yang kini
  // urus setia atau yang kelasnya sendiri berjalan semula. Pulangkan bilangan yang dibuang.
  TT.programSync = (s, iso) => {
    const n0 = s.reliefs.length;
    TT.reliefSync(s, iso);
    const tm = TT.timeModel(s), grid = TT.teacherGrid(s, tm, iso), prog = TT.dayPrograms(s, iso, tm);
    const drop = new Set();
    for (const n of TT.reliefNeeds(s, iso)) {
      const r = recordOf(s, n); if (!r) continue;
      const span = n.periods.concat(n.tail);
      if (r.status === 'gabung' && r.mergeClassId && !TT.mergeCandidates(s, n).some((x) => x.cls.id === r.mergeClassId)) drop.add(r);
      if (r.status !== 'assigned') continue;
      const g = grid.get(r.reliefTeacherId);
      const busy = !g || span.some((p) => { const [a0, a1] = TT.atomRange(tm, n.k, p, 1, n.day); for (let a = a0; a < a1; a++) if (g[n.day][a]) return true; return false; });
      if (busy || span.some((p) => prog.crew(r.reliefTeacherId, n.k, p))) drop.add(r);
    }
    s.reliefs = s.reliefs.filter((r) => !drop.has(r));
    return n0 - s.reliefs.length;
  };

  const monthOf = (iso) => iso.slice(0, 7);

  const roleList = (txt) => String(txt || '').split(/[,;\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  // guru dikecualikan terus: tanda pada profil, atau jawatan dalam senarai pengecualian sekolah
  TT.reliefExempt = (s, t) => !!t.noRelief || (!!t.role && roleList(s.settings.relief.excludeRoles).includes(String(t.role).trim().toLowerCase()));

  // minggu persekolahan yang mengandungi tarikh itu (hari pertama hingga +6)
  const weekOf = (s, iso) => { const i = Math.max(0, TT.dateToDay(s, iso)); const a = TT.addDays(iso, -i); return [a, TT.addDays(a, 6)]; };

  TT.reliefCandidates = (s, need, opts) => {
    opts = opts || {};
    const cfg = s.settings.relief, iso = need.date, day = need.day, k = need.k || 0;
    const tm = opts.tm || TT.timeModel(s);
    const grid = opts.grid || TT.teacherGrid(s, tm, iso);
    const prog = TT.dayPrograms(s, iso, tm), ctx = { lesson: new Map(s.lessons.map((l) => [l.id, l])), prog };
    // guru ganti turut memegang aktiviti selepas waktu itu (mod "guru waktu sebelumnya"), jadi mesti lapang pada kedua-duanya
    const span = need.periods.concat(need.tail || []);
    const load = TT.teacherLoad(s);
    const absent = s.teachers.find((t) => t.id === need.absentTeacherId);
    const st = tm.sets[k], lim = st.limit[day];
    const others = s.reliefs.filter((r) => r.date === iso && r.key !== need.key && r.status === 'assigned');
    const past = s.reliefs.filter((r) => r.status === 'assigned' && r.date !== iso);
    const [w0, w1] = weekOf(s, iso);
    const teachesClass = new Set();
    for (const l of s.lessons) for (const t of l.teacherIds) if (l.classIds.some((c) => need.classIds.includes(c))) teachesClass.add(t);
    const homerooms = new Set(s.classes.filter((c) => need.classIds.includes(c.id)).map((c) => c.homeroomId));
    // atom yang sibuk dengan relief lain hari ini, ikut guru
    const relBusy = new Map();
    for (const r of others) {
      const rk = TT.setOfClasses(s, r.classIds);
      if (!relBusy.has(r.reliefTeacherId)) relBusy.set(r.reliefTeacherId, new Set());
      for (const p of r.periods.concat(TT.reliefTail(s, r, tm, ctx))) { const [a0, a1] = TT.atomRange(tm, rk, p, 1, day); for (let a = a0; a < a1; a++) relBusy.get(r.reliefTeacherId).add(a); }
    }
    const atomsOf = (p) => { const [a0, a1] = TT.atomRange(tm, k, p, 1, day); const out = []; for (let a = a0; a < a1; a++) out.push(a); return out; };
    const busyAt = (t, p) => atomsOf(p).some((a) => grid.get(t.id)[day][a] || (relBusy.get(t.id) && relBusy.get(t.id).has(a)));
    const p0 = need.periods[0], p1 = span[span.length - 1];
    const baseOf = (key) => String(key).replace(/\|p\d+$/, '');
    const sibTeachers = new Set(others.filter((r) => baseOf(r.key) === (need.base || need.key)).map((r) => r.reliefTeacherId));
    // guru yang lapang pada waktu ini kerana kelasnya terlibat dengan program
    const freed = new Set();
    if (prog.list.length) {
      const here = new Set(span.flatMap(atomsOf)), clsMap = new Map(s.classes.map((c) => [c.id, c]));
      for (const pl of s.placements) {
        if (pl.day !== day) continue;
        const l = ctx.lesson.get(pl.lessonId); if (!l) continue;
        const lk = TT.lessonSetIdx(s, l, clsMap);
        for (let j = 0; j < pl.len; j++) {
          const [a0, a1] = TT.atomRange(tm, lk, pl.start + j, 1, day); let hit = false;
          for (let a = a0; a < a1; a++) if (here.has(a)) hit = true;
          if (hit && prog.cancelled(l, lk, pl.start + j)) l.teacherIds.forEach((x) => freed.add(x));
        }
      }
    }
    const cands = [];
    for (const t of s.teachers) {
      if (t.id === need.absentTeacherId || TT.reliefExempt(s, t)) continue;
      const un = TT.teacherUnavail(s, t);
      const blocked = TT.blockedAtoms(s, tm, t, cfg.respectUnavailable ? un : Object.fromEntries(Object.entries(un).filter(([, v]) => typeof v === 'string')));
      let ok = true;
      for (const p of span) {
        if (busyAt(t, p)) { ok = false; break; }
        if (TT.awayAt(s, iso, t.id, p, k, tm, prog)) { ok = false; break; }
        // sekatan serentak (mesyuarat) sentiasa dihormati; profil "tidak boleh" ikut tetapan
        if (atomsOf(p).some((a) => blocked.has(day * tm.A + a))) { ok = false; break; }
      }
      if (!ok) continue;
      const today = others.filter((r) => r.reliefTeacherId === t.id).reduce((a, r) => a + r.periods.length, 0);
      if (cfg.maxPerDay > 0 && today + need.periods.length > cfg.maxPerDay) continue;
      const mine = past.filter((r) => r.reliefTeacherId === t.id);
      if (cfg.maxPerWeek > 0) {
        const week = mine.filter((r) => r.date >= w0 && r.date <= w1).reduce((a, r) => a + r.periods.length, 0);
        if (week + today + need.periods.length > cfg.maxPerWeek) continue;
      }
      if (cfg.maxTeachDay > 0) {
        let teach = 0; const seen = new Set();
        for (const row of grid.get(t.id)[day]) if (row && !seen.has(row)) { seen.add(row); teach += row.len; }
        if (teach + today + need.periods.length > cfg.maxTeachDay) continue;
      }
      if (cfg.needGap) {
        const freeBefore = p0 === 0 || st.slots[p0].breakBefore || !busyAt(t, p0 - 1);
        const freeAfter = p1 + 1 >= lim || st.slots[p1 + 1].breakBefore || !busyAt(t, p1 + 1);
        if (!freeBefore && !freeAfter) continue;
      }
      // had waktu berturut-turut: kelas sendiri + relief (rehat memutuskan urutan)
      if (cfg.maxStreak > 0) {
        let run = need.periods.length, a = p0, b = p1;
        while (a > 0 && !st.slots[a].breakBefore && busyAt(t, a - 1)) { run++; a--; }
        while (b + 1 < lim && !st.slots[b + 1].breakBefore && busyAt(t, b + 1)) { run++; b++; }
        if (run > cfg.maxStreak) continue;
      }
      const month = mine.filter((r) => monthOf(r.date) === monthOf(iso)).reduce((a, r) => a + r.periods.length, 0);
      const total = mine.reduce((a, r) => a + r.periods.length, 0);
      const parts = []; let score = 0;
      const add = (label, v) => { if (v) { score += v; parts.push({ label, v }); } };
      if (t.subjectIds.includes(need.subjectId)) add('Subjek sama', cfg.wSubject);
      if (absent && t.dept && t.dept === absent.dept) add('Panitia sama', cfg.wDept);
      if (teachesClass.has(t.id)) add('Mengajar kelas ini', cfg.wKnows);
      if (homerooms.has(t.id)) add('Guru kelas', cfg.wHome);
      const part = !!need.base && need.base !== need.key; // waktu yang dipecah daripada blok berganda
      const adj = !part && others.some((r) => r.reliefTeacherId === t.id && r.classIds.some((c) => need.classIds.includes(c)) &&
        r.periods.some((p) => p === p0 - 1 || p === p1 + 1));
      if (adj) add('Sambung kelas sama', cfg.wCont);
      add(`Relief bulan ini: ${month}`, -cfg.wFair * month);
      add(`Jumlah relief: ${total}`, -cfg.wTotal * total);
      add(`Relief hari ini: ${today}`, -cfg.wToday * today);
      add(`Beban mengajar: ${load.get(t.id) || 0}`, -cfg.wLoad * (load.get(t.id) || 0));
      const tag = [];
      if (t.subjectIds.includes(need.subjectId)) tag.push('subjek sama');
      if (teachesClass.has(t.id)) tag.push('ajar kelas ini');
      if (absent && t.dept && t.dept === absent.dept) tag.push('panitia sama');
      if (freed.has(t.id)) tag.push('kelas batal (program)');
      // waktu lain pelajaran yang sama sudah diberi kepada guru ini: calon dikemudiankan supaya guru berlainan didahulukan
      const sib = part && sibTeachers.has(t.id);
      if (sib) tag.push('sudah ambil waktu lain pelajaran ini');
      cands.push({ teacher: t, score: Math.round(score * 10) / 10, parts, month, total, today, tag, sib });
    }
    cands.sort((a, b) => (a.sib - b.sib) || b.score - a.score || a.total - b.total || a.teacher.name.localeCompare(b.teacher.name));
    return cands;
  };

  // agih semua blok yang belum ada keputusan. Blok paling sukar (calon paling sedikit) dahulu.
  TT.autoRelief = (s, iso) => {
    const needs = TT.reliefNeeds(s, iso).filter((n) => !recordOf(s, n));
    const tm = TT.timeModel(s), grid = TT.teacherGrid(s, tm, iso);
    let assigned = 0; const none = [];
    const left = needs.slice();
    while (left.length) {
      const scored = left.map((n) => ({ n, c: TT.reliefCandidates(s, n, { grid, tm }) }));
      scored.sort((a, b) => a.c.length - b.c.length || a.n.periods[0] - b.n.periods[0]);
      const { n, c } = scored[0];
      left.splice(left.indexOf(n), 1);
      if (c.length) { TT.setRelief(s, n, 'assigned', c[0].teacher.id); assigned++; } else none.push(n);
    }
    return { assigned, unresolved: none };
  };

  TT.clearRelief = (s, iso) => { s.reliefs = s.reliefs.filter((r) => r.date !== iso); };

  // teks keputusan bukan guru ganti: "Kelas kendiri", "Gabung dengan 2 Amanah (Cikgu X)"
  TT.reliefStatusText = (s, r) => {
    if (r.status === 'kendiri') return 'Kelas kendiri';
    if (r.status !== 'gabung') return '';
    const m = TT.maps(s), c = r.mergeClassId && m.cls.get(r.mergeClassId);
    if (!c) return 'Gabung kelas';
    const need = TT.reliefNeeds(s, r.date).find((n) => n.key === r.key);
    const w = need && TT.mergeCandidates(s, need).find((x) => x.cls.id === c.id);
    return `Gabung dengan ${c.name}${w && w.teacher ? ` (${w.teacher.name})` : ''}`;
  };

  TT.schoolDays = (s, from, to) => {
    const out = [];
    for (let d = from; d <= to; d = TT.addDays(d, 1)) if (TT.dateToDay(s, d) >= 0) out.push(d);
    return out;
  };

  TT.reliefStats = (s, from, to) => {
    const load = TT.teacherLoad(s);
    const rows = new Map(s.teachers.map((t) => [t.id, { teacher: t, periods: 0, sessions: 0, load: load.get(t.id) || 0, absent: 0 }]));
    for (const r of s.reliefs) {
      if (r.date < from || r.date > to || r.status !== 'assigned') continue;
      const row = rows.get(r.reliefTeacherId); if (!row) continue;
      row.periods += r.periods.length; row.sessions++;
    }
    const dates = [...new Set(s.absences.filter((a) => a.date >= from && a.date <= to).map((a) => a.date).concat((s.programs || []).filter((p) => p.date >= from && p.date <= to && p.teacherIds.length).map((p) => p.date)))];
    let uncovered = 0, kendiri = 0;
    for (const d of dates) for (const n of TT.reliefNeeds(s, d)) {
      const row = rows.get(n.absentTeacherId); if (row && n.absenceId) row.absent += n.periods.length;
      const rec = recordOf(s, n);
      if (!rec) uncovered += n.periods.length; else if (rec.status !== 'assigned') kendiri += n.periods.length;
    }
    const list = [...rows.values()].filter((r) => !TT.reliefExempt(s, r.teacher));
    const vals = list.map((r) => r.periods);
    const total = vals.reduce((a, b) => a + b, 0), mean = list.length ? total / list.length : 0;
    const sd = list.length ? Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length) : 0;
    return { rows: [...rows.values()], summary: { total, mean, sd, max: Math.max(0, ...vals), uncovered, kendiri } };
  };

  TT.programTime = (p) => (!p.from && !p.to ? 'sepanjang hari' : `${p.from || 'mula sekolah'}-${p.to || 'tamat sekolah'}`);
  TT.programClasses = (s, p) => (s.classes.length && s.classes.every((c) => p.classIds.includes(c.id)) ? 'Semua kelas' : TT.classNames(s, s.classes.map((c) => c.id).filter((id) => p.classIds.includes(id))));
  // kesan satu program: bilangan waktu kelas yang batal pada tarikh itu (aktiviti kelas tidak dikira)
  TT.programImpact = (s, p) => {
    const day = TT.dateToDay(s, p.date); if (day < 0) return { periods: 0 };
    const tm = TT.timeModel(s), m = TT.maps(s); let periods = 0;
    for (const pl of s.placements) {
      const l = m.lesson.get(pl.lessonId); if (!l || pl.day !== day || TT.isAct(l)) continue;
      const k = TT.lessonSetIdx(s, l, m.cls);
      for (let j = 0; j < pl.len; j++) if (l.classIds.every((c) => p.classIds.includes(c)) && progHits(p, (tm.sets[k].daySlots[day] || [])[pl.start + j])) periods++;
    }
    return { periods };
  };

  TT.reliefMessage = (s, iso) => {
    const m = TT.maps(s), slots = TT.slots(s), days = TT.days(s);
    const day = TT.dateToDay(s, iso);
    const needs = TT.reliefNeeds(s, iso);
    const L = [`*RELIEF ${day >= 0 ? days[day].name.toUpperCase() : ''} ${TT.fmtDate(iso)}*`, s.school.name, ''];
    const abs = s.absences.filter((a) => a.date === iso);
    if (abs.length) {
      L.push('*Guru tidak hadir:*');
      abs.forEach((a) => {
        const t = m.teacher.get(a.teacherId);
        const range = a.from == null && a.to == null ? 'sehari' : `waktu ${(a.from || 0) + 1}-${(a.to == null ? slots.length - 1 : a.to) + 1}`;
        L.push(`- ${t ? t.name : '?'} (${a.reason}, ${range})`);
      });
      L.push('');
    }
    const progs = TT.programsOn(s, iso);
    if (progs.length) {
      L.push('*Program / kelas batal:*');
      progs.forEach((p) => {
        L.push(`- ${p.name} (${TT.programTime(p)}): ${TT.programClasses(s, p) || 'tiada kelas'}${p.classIds.length ? ' tidak belajar seperti biasa' : ''}`);
        if (p.teacherIds.length) L.push(`  Urus setia: ${p.teacherIds.map((id) => (m.teacher.get(id) || {}).name).filter(Boolean).join(', ')}`);
      });
      L.push('');
    }
    const ass = [], rest = [];
    for (const n of needs) {
      const rec = recordOf(s, n);
      const p0 = n.periods[0], p1 = n.periods[n.periods.length - 1], sl = TT.slots(s, n.k, n.day);
      const tail = n.tail || [], end = tail.length ? tail[tail.length - 1] : p1;
      const when = (p0 === p1 ? `W${p0 + 1}` : `W${p0 + 1}-${p1 + 1}`) + tail.map((p) => ` + ${sl[p].label}`).join('');
      const time = `${sl[p0].start}-${sl[end].end}`;
      const sub = (m.subject.get(n.subjectId) || {}).short || '';
      const at = m.teacher.get(n.absentTeacherId);
      const base = `${when} (${time}) ${TT.classNames(s, n.classIds)} ${sub}, ganti ${at ? at.name : '?'}`;
      if (rec && rec.status === 'assigned') ass.push({ t: sl[p0].start, line: `${base} → *${(m.teacher.get(rec.reliefTeacherId) || {}).name}*` });
      else rest.push(`${base} → ${rec ? TT.reliefStatusText(s, rec) : '*BELUM ADA GURU GANTI*'}`);
    }
    if (ass.length) { L.push('*Guru ganti:*'); ass.sort((a, b) => a.t.localeCompare(b.t)).forEach((x) => L.push('- ' + x.line)); L.push(''); }
    if (rest.length) { L.push('*Perlu perhatian:*'); rest.forEach((x) => L.push('- ' + x)); L.push(''); }
    if (!needs.length) L.push('Tiada relief diperlukan.');
    L.push('Sila rujuk slip relief. Terima kasih.');
    return L.join('\n');
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = TT;
})(typeof window !== 'undefined' ? window : globalThis);
