(function () {
  'use strict';
  const { esc, actions, changes, pages } = UI;
  const S = () => UI.state;
  const R = () => UI.relief;

  // ps = indeks waktu dalam set k (set kelas yang terlibat)
  // tail = aktiviti selepas waktu itu yang diambil sekali oleh guru ganti yang sama (cth "+ PPK")
  const periodText = (s, ps, k, d, tail) => {
    const sl = TT.slots(s, k, d), a = ps[0], b = ps[ps.length - 1];
    if (!sl[a] || !sl[b]) return `Waktu ${a + 1}`;
    const t = tail || [], e = t.length ? t[t.length - 1] : b, plus = t.map((p) => ` + ${esc(sl[p].label)}`).join('');
    return `Waktu ${sl[a].label}${a === b ? '' : `-${sl[b].label}`}${plus}<small>${sl[a].start}-${sl[e].end}</small>`;
  };

  pages.relief = () => {
    const s = S(), r = R();
    let head;
    if (r.tab === 'kalendar') head = { title: 'Kalendar relief', sub: esc(TT.monthLabel(r.month)) };
    else if (r.tab === 'statistik') { const st = TT.reliefStats(s, r.from, r.to).summary; head = { title: 'Statistik kesaksamaan', sub: `${TT.fmtDate(r.from)} hingga ${TT.fmtDate(r.to)}`, metric: st.sd.toFixed(1), metricLabel: 'sisihan piawai (kecil = adil)', tone: 'blue' }; }
    else if (r.tab === 'sejarah') head = { title: 'Sejarah relief', sub: `${TT.fmtDate(r.from)} hingga ${TT.fmtDate(r.to)}` };
    else {
      const sum = TT.reliefSummary(s, r.date);
      head = { title: 'Relief harian', sub: `${esc(TT.weekdayOf(r.date))}, ${TT.fmtDate(r.date)} · ${sum.absent.length} guru tidak hadir${sum.programs.length ? ` · ${sum.programs.length} program` : ''}`, metric: `${sum.periods - sum.open}/${sum.periods}`, metricLabel: 'waktu diselesaikan', tone: sum.open ? 'red' : 'green' };
    }
    const tabs = [['harian', 'Harian'], ['kalendar', 'Kalendar'], ['statistik', 'Statistik'], ['sejarah', 'Sejarah']];
    return UI.pageHead(Object.assign({ crumbs: [['Relief']], tabs, tab: r.tab, scope: 'reliefTab' }, head)) +
      ({ harian: daily, kalendar: calendar, statistik: stats, sejarah: history }[r.tab] || daily)();
  };

  // ---------------- harian ----------------
  function daily() {
    const s = S(), iso = R().date, day = TT.dateToDay(s, iso), m = TT.maps(s), sl = TT.slots(s);
    const abs = s.absences.filter((a) => a.date === iso);
    const tm = TT.timeModel(s), needs = TT.reliefNeeds(s, iso), grid = TT.teacherGrid(s, tm, iso);
    const absRows = abs.map((a) => {
      const t = m.teacher.get(a.teacherId) || { name: '?' };
      const scope = a.from == null && a.to == null ? 'Sehari penuh' : `Waktu ${(a.from || 0) + 1} hingga ${(a.to == null ? sl.length - 1 : a.to) + 1}`;
      const n = needs.filter((x) => x.absenceId === a.id).reduce((c, x) => c + x.periods.length, 0);
      return `<tr><td><span class="av sm">${esc(UI.initials(t.name))}</span>${esc(t.name)}</td><td><span class="chip-s grey">${esc(a.reason)}</span>${a.note ? `<small>${esc(a.note)}</small>` : ''}</td><td>${scope}</td><td>${n} waktu perlu ganti</td><td class="acts"><button class="btn sm danger" data-act="absenceDel" data-id="${a.id}">Padam</button></td></tr>`;
    }).join('');

    const progs = TT.programsOn(s, iso);
    const progRows = progs.map((p) => {
      const n = needs.filter((x) => x.programId === p.id).reduce((c, x) => c + x.periods.length, 0);
      return `<tr><td><b>${esc(p.name)}</b><small>${esc(TT.programTime(p))}</small></td><td>${esc(TT.programClasses(s, p) || '-')}</td><td>${p.teacherIds.map((id) => esc((m.teacher.get(id) || {}).name || '?')).join(', ') || '-'}</td><td>${TT.programImpact(s, p).periods} waktu kelas batal${n ? `<small>${n} waktu urus setia perlu ganti</small>` : ''}</td>
        <td class="acts"><button class="btn sm" data-act="programEdit" data-id="${esc(p.id)}">Edit</button><button class="btn sm danger" data-act="programDel" data-id="${esc(p.id)}">Padam</button></td></tr>`;
    }).join('');

    const rows = needs.map((n) => {
      const rec = TT.reliefRecord(s, n), cands = TT.reliefCandidates(s, n, { grid, tm });
      const at = m.teacher.get(n.absentTeacherId) || { name: '?' }, sub = m.subject.get(n.subjectId) || {};
      const cur = rec && rec.status === 'assigned' ? 't:' + rec.reliefTeacherId : rec && rec.status === 'gabung' && rec.mergeClassId ? 'g:' + rec.mergeClassId : rec ? rec.status : '';
      let o = '<option value="">- Pilih guru ganti -</option>';
      o += cands.map((c, i) => `<option value="t:${c.teacher.id}"${cur === 't:' + c.teacher.id ? ' selected' : ''}>${i === 0 ? '★ ' : ''}${esc(c.teacher.name)} · skor ${c.score}${c.tag.length ? ' · ' + esc(c.tag.join(', ')) : ''}</option>`).join('');
      if (cur.startsWith('t:') && !cands.some((c) => 't:' + c.teacher.id === cur)) o += `<option value="${cur}" selected>${esc((m.teacher.get(cur.slice(2)) || {}).name)} (tidak lagi sesuai)</option>`;
      o += `<option value="kendiri"${cur === 'kendiri' ? ' selected' : ''}>Kelas kendiri (beri tugasan)</option>`;
      // gabung: tunjuk kelas mana dan guru siapa yang sedang mengajar (tahap sama dahulu)
      const merge = TT.mergeCandidates(s, n);
      o += merge.length ? `<optgroup label="Gabung dengan kelas">${merge.map((x) => `<option value="g:${x.cls.id}"${cur === 'g:' + x.cls.id ? ' selected' : ''}>${esc(x.cls.name)}${x.subject ? ' · ' + esc(x.subject.short) : ''}${x.teacher ? ' · ' + esc(x.teacher.name) : ''}</option>`).join('')}</optgroup>` : '';
      o += `<option value="gabung"${cur === 'gabung' ? ' selected' : ''}>Gabung kelas (tentukan kemudian)</option>`;
      const sel = rec && rec.status === 'assigned' ? cands.find((c) => c.teacher.id === rec.reliefTeacherId) : null;
      const why = sel ? sel.parts.map((p) => `${p.label} (${p.v > 0 ? '+' : ''}${Math.round(p.v * 10) / 10})`).join(', ') : rec && rec.status === 'gabung' ? TT.reliefStatusText(s, rec) : (!cands.length && !rec ? 'Tiada guru kosong yang layak pada waktu ini.' : '');
      return `<tr class="${rec ? 'done' : 'todo'}"><td class="nowrap">${periodText(s, n.periods, n.k, n.day, n.tail)}</td><td>${esc(TT.classNames(s, n.classIds))}</td>
        <td><span class="sw" style="background:${esc(sub.color || '#999')}"></span>${esc(sub.name || '?')}${n.roomId ? `<small>${esc((m.room.get(n.roomId) || {}).name)}</small>` : ''}</td>
        <td>${esc(at.name)}${n.programId ? `<small>Urus setia ${esc((progs.find((p) => p.id === n.programId) || {}).name || 'program')}</small>` : ''}</td><td><select data-chg="reliefPick" data-key="${esc(n.key)}">${o}</select>${why ? `<small class="why">${esc(why)}</small>` : ''}</td></tr>`;
    }).join('');

    const per = new Map();
    s.reliefs.filter((r) => r.date === iso && r.status === 'assigned').forEach((r) => per.set(r.reliefTeacherId, (per.get(r.reliefTeacherId) || 0) + r.periods.length));
    const done = needs.filter((n) => TT.reliefRecord(s, n)).length;
    const dis = needs.length ? '' : ' disabled';
    return `<section class="card toolbar-card"><div class="toolbar">
        <div class="entnav"><button class="iconbtn sm" data-act="reliefDay" data-n="-1" aria-label="Hari sebelum">${UI.icon('chevLeft')}</button>
        <input type="date" value="${iso}" data-chg="reliefDate">
        <button class="iconbtn sm" data-act="reliefDay" data-n="1" aria-label="Hari seterusnya">${UI.icon('chevRight')}</button></div>
        <button class="btn sm" data-act="reliefToday">Hari ini</button>
        <span class="grow"></span>
        <button class="btn" data-act="programAdd">${UI.icon('plus')} Program / kelas batal</button>
        <button class="btn primary" data-act="absenceAdd">${UI.icon('plus')} Guru tidak hadir</button></div></section>
      ${day < 0 ? `<div class="banner warn">${esc(TT.weekdayOf(iso))} bukan hari persekolahan mengikut tetapan (${s.school.weekMode === 'mon-fri' ? 'Isnin hingga Jumaat' : 'Ahad hingga Khamis'}). Tiada relief diperlukan.</div>` : ''}
      ${!s.placements.length ? '<div class="banner warn">Jadual waktu belum dijana. Relief bergantung pada jadual mengajar guru.</div>' : ''}
      <section class="card"><div class="ch"><h2>Guru tidak hadir (${abs.length})</h2></div>
        ${abs.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th>Guru</th><th>Sebab</th><th>Tempoh</th><th>Kesan</th><th></th></tr></thead><tbody>${absRows}</tbody></table></div>` : '<p class="empty">Tiada guru tidak hadir dicatat untuk tarikh ini.</p>'}</section>
      ${progs.length ? `<section class="card"><div class="ch"><h2>Program / kelas batal (${progs.length})</h2></div>
        <div class="tablewrap"><table class="tbl"><thead><tr><th>Program</th><th>Kelas terlibat</th><th>Urus setia</th><th>Kesan</th><th></th></tr></thead><tbody>${progRows}</tbody></table></div>
        <p class="hint">Kelas terlibat tidak perlu relief pada masa program, dan gurunya boleh dicadangkan sebagai guru ganti kelas lain. Urus setia tidak dicadangkan. Jadual asal tidak berubah.</p></section>` : ''}
      <section class="card"><div class="ch"><h2>Keperluan relief (${done}/${needs.length} blok)</h2>
        <div class="row tight"><div class="seg sub mini"><button class="${R().view !== 'guru' ? 'on' : ''}" data-act="reliefView" data-v="senarai">Senarai</button><button class="${R().view === 'guru' ? 'on' : ''}" data-act="reliefView" data-v="guru">Paparan semua guru</button></div>
        <button class="btn primary" data-act="reliefAuto"${dis}>${UI.icon('spark')} Agih automatik</button>
        <button class="btn" data-act="reliefClear"${dis}>Kosongkan</button>
        <button class="btn" data-act="reliefPrint"${dis}>${UI.icon('printer')} Slip</button>
        <button class="btn" data-act="reliefMsg"${dis}>${UI.icon('message')} WhatsApp</button></div></div>
        ${!needs.length ? '<p class="empty">Tiada waktu mengajar yang terjejas.</p>' : R().view === 'guru' ? staffMatrix(s, iso, day, needs, tm, grid)
        : `<div class="tablewrap"><table class="tbl relief"><thead><tr><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Guru tiada</th><th>Guru ganti (calon terbaik dahulu)</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="hint">★ = cadangan teratas. Skor mengambil kira subjek sama, panitia, kenal kelas itu, dan menolak guru yang sudah banyak relief bulan ini atau beban mengajar tinggi. Anda bebas memilih guru lain.</p>`}</section>
      ${per.size ? `<section class="card"><div class="ch"><h2>Guru ganti hari ini</h2></div><div class="chips">${[...per].map(([id, n]) => `<span class="chip plain">${esc((m.teacher.get(id) || {}).name)}: ${n} waktu</span>`).join('')}</div></section>` : ''}`;
  }

  // Paparan semua guru: baris = guru, lajur = waktu hari itu. Klik petak kosong untuk jadikan guru itu
  // guru ganti bagi keperluan yang belum diagih pada waktu tersebut (jika layak).
  function staffMatrix(s, iso, day, needs, tm, grid) {
    const m = TT.maps(s), cols = tm.multi ? tm.atoms.map((a, i) => ({ i, label: a.start, time: `${a.start}-${a.end}` })) : tm.sets[0].daySlots[day].map((x, i) => ({ i, label: x.label, time: `${x.start}-${x.end}` }));
    const lim = tm.aLim[day], progs = TT.programsOn(s, iso);
    const rel = new Map();
    s.reliefs.filter((r) => r.date === iso && r.status === 'assigned').forEach((r) => {
      const k = TT.setOfClasses(s, r.classIds);
      r.periods.concat(TT.reliefTail(s, r, tm)).forEach((p) => { const [a0, a1] = TT.atomRange(tm, k, p, 1, day); for (let a = a0; a < a1; a++) rel.set(`${r.reliefTeacherId}|${a}`, r); });
    });
    const open = needs.filter((n) => !TT.reliefRecord(s, n));
    const openAt = new Set();
    // petak hanya boleh diklik jika guru itu benar-benar calon sah untuk keperluan terbuka pada atom itu
    // (had relief, sekatan, waktu kosong sebelum/selepas semuanya diambil kira)
    const eligible = new Set();
    open.forEach((n) => {
      const ids = TT.reliefCandidates(s, n, { grid, tm }).map((c) => c.teacher.id);
      n.periods.forEach((p) => { const [a0, a1] = TT.atomRange(tm, n.k, p, 1, day); for (let a = a0; a < a1; a++) { openAt.add(a); ids.forEach((id) => eligible.add(`${id}|${a}`)); } });
    });
    const head = `<tr><th class="tcol">Guru</th>${cols.slice(0, lim).map((c) => `<th class="${openAt.has(c.i) ? 'need' : ''}" title="${esc(c.time)}">${esc(c.label)}</th>`).join('')}<th>Relief</th></tr>`;
    const rows = s.teachers.map((t) => {
      const g = grid.get(t.id)[day], bl = TT.blockedAtoms(s, tm, t);
      const absent = (a) => s.absences.some((x) => x.date === iso && x.teacherId === t.id && (x.from == null && x.to == null || (() => { const P0 = tm.sets[0].slots.length, f = Math.min(P0 - 1, x.from || 0), e = Math.min(P0 - 1, x.to == null ? P0 - 1 : x.to); return tm.span[0][day][f][0] <= a && a < tm.span[0][day][e][1]; })()));
      // urus setia: petak yang bertindih dengan masa program
      const busyProg = (a) => progs.find((p) => p.teacherIds.includes(t.id) && (!p.from && !p.to || (() => { const x = tm.multi ? tm.atoms[a] : tm.sets[0].daySlots[day][a]; return TT.toMin(x.start) < TT.toMin(p.to || '24:00') && TT.toMin(p.from || '00:00') < TT.toMin(x.end); })()));
      let n = 0;
      const cells = cols.slice(0, lim).map((c) => {
        const a = c.i, pl = g[a], r = rel.get(`${t.id}|${a}`);
        if (absent(a)) return '<td class="mx abs" title="Tidak hadir">TH</td>';
        const bp = busyProg(a);
        if (bp) return `<td class="mx abs" title="Urus setia: ${esc(bp.name)}">US</td>`;
        if (r) { n++; return `<td class="mx rel" title="Relief">${esc(TT.classNames(s, r.classIds))}</td>`; }
        if (pl) { const l = m.lesson.get(pl.lessonId); return `<td class="mx busy">${esc(l ? TT.classNames(s, l.classIds) : '')}</td>`; }
        if (bl.has(day * tm.A + a)) return '<td class="mx blk" title="Sekatan">-</td>';
        const ok = eligible.has(`${t.id}|${a}`);
        return `<td class="mx free${ok ? ' pick' : ''}"${ok ? ` data-act="mxPick" data-t="${t.id}" data-a="${a}" title="Jadikan guru ganti"` : ''}></td>`;
      }).join('');
      return `<tr><th class="tcol">${esc(t.short || t.name)}<small>${esc(t.name)}</small></th>${cells}<td class="mx n">${n || ''}</td></tr>`;
    }).join('');
    return `<div class="tablewrap"><table class="mxt"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
      <p class="hint">Lajur bertanda merah = ada kelas belum diagih. Klik petak kosong berbintik (guru yang layak mengikut peraturan relief) untuk jadikan guru itu guru ganti. Kelabu = mengajar, biru = relief, TH = tidak hadir${progs.length ? ', US = urus setia program. Guru yang kelasnya batal dipaparkan sebagai lapang' : ''}.</p>`;
  }
  actions.reliefView = (el) => { R().view = el.dataset.v; UI.render(); };
  actions.mxPick = (el) => {
    const s = S(), iso = R().date, tm = TT.timeModel(s), a = +el.dataset.a, day = TT.dateToDay(s, iso);
    const open = TT.reliefNeeds(s, iso).filter((n) => !TT.reliefRecord(s, n) && n.periods.some((p) => { const [a0, a1] = TT.atomRange(tm, n.k, p, 1, day); return a0 <= a && a < a1; }));
    const grid = TT.teacherGrid(s, tm, iso);
    for (const n of open) {
      if (TT.reliefCandidates(s, n, { grid, tm }).some((c) => c.teacher.id === el.dataset.t)) {
        TT.setRelief(s, n, 'assigned', el.dataset.t); UI.save(); UI.render();
        UI.toast(`${(TT.maps(s).teacher.get(el.dataset.t) || {}).name} ganti ${TT.classNames(s, n.classIds)}.`); return;
      }
    }
    UI.toast('Guru ini tidak layak untuk keperluan pada waktu ini (had relief, sekatan atau tidak lapang sepanjang blok).', 'err');
  };

  changes.reliefDate = (el) => { if (el.value) { R().date = el.value; UI.render(); } };
  actions.reliefDay = (el) => { R().date = TT.addDays(R().date, +el.dataset.n); UI.render(); };
  actions.reliefToday = () => { R().date = TT.nextSchoolDay(S(), TT.todayISO()); UI.render(); };

  changes.reliefPick = (el) => {
    const s = S(), need = TT.reliefNeeds(s, R().date).find((n) => n.key === el.dataset.key); if (!need) return;
    const v = el.value;
    if (!v) TT.setRelief(s, need, null);
    else if (v.startsWith('t:')) TT.setRelief(s, need, 'assigned', v.slice(2));
    else if (v.startsWith('g:')) TT.setRelief(s, need, 'gabung', null, '', v.slice(2));
    else TT.setRelief(s, need, v);
    UI.save(); UI.render();
  };
  actions.reliefAuto = () => {
    const r = TT.autoRelief(S(), R().date); UI.save(); UI.render();
    if (r.unresolved.length) UI.toast(`${r.assigned} diagih. ${r.unresolved.length} blok tiada calon layak: pilih kelas kendiri atau gabung kelas.`, 'err');
    else UI.toast(r.assigned ? `${r.assigned} blok relief diagih.` : 'Tiada keperluan baharu untuk diagih.');
  };
  actions.reliefClear = () => UI.confirm('Kosongkan semua agihan relief untuk tarikh ini?', () => { TT.clearRelief(S(), R().date); UI.commit(); }, 'Kosongkan');

  actions.absenceAdd = (el) => {
    const s = S(), sl = TT.slots(s);
    if (!s.teachers.length) { UI.toast('Belum ada guru.', 'err'); return; }
    const date = (el && el.dataset && el.dataset.date) || (UI.page === 'relief' ? R().date : TT.nextSchoolDay(s, TT.todayISO()));
    UI.openForm({
      title: 'Guru tidak hadir', saveLabel: 'Simpan',
      values: { date, dateTo: '', reason: 'MC', scope: 'full', from: 1, to: sl.length },
      fields: [
        { key: 'teacherId', label: 'Guru', type: 'select', options: s.teachers.map((t) => ({ v: t.id, t: `${t.name} (${t.short})` })) },
        { key: 'date', label: 'Tarikh', type: 'date', required: true },
        { key: 'dateTo', label: 'Hingga tarikh (pilihan, untuk cuti beberapa hari)', type: 'date', hint: 'Hujung minggu dilangkau secara automatik.' },
        { key: 'reason', label: 'Sebab', type: 'select', options: TT.ABSENCE_REASONS.map((x) => ({ v: x, t: x })) },
        { key: 'scope', label: 'Tempoh', type: 'select', options: [{ v: 'full', t: 'Sehari penuh' }, { v: 'part', t: 'Waktu tertentu sahaja' }] },
        { key: 'from', label: `Dari waktu ke (jika waktu tertentu)${TT.multiTime(s) ? ', ikut waktu ' + TT.timeSetList(s)[0].name : ''}`, type: 'number', min: 1, max: sl.length },
        { key: 'to', label: 'Hingga waktu ke', type: 'number', min: 1, max: sl.length },
        { key: 'note', label: 'Catatan' }
      ],
      onSave: (v) => {
        const to = v.dateTo || v.date;
        if (to < v.date) return 'Tarikh akhir mesti selepas tarikh mula.';
        const dates = TT.schoolDays(s, v.date, to);
        if (!dates.length) return 'Tarikh yang dipilih tiada hari persekolahan.';
        if (dates.length > 60) return 'Julat terlalu panjang (maksimum 60 hari persekolahan).';
        let from = null, till = null;
        if (v.scope === 'part') {
          from = (v.from || 1) - 1; till = (v.to || sl.length) - 1;
          if (till < from) return 'Waktu akhir mesti selepas waktu mula.';
        }
        dates.forEach((d) => {
          s.absences = s.absences.filter((a) => !(a.date === d && a.teacherId === v.teacherId));
          s.absences.push({ id: TT.uid('a'), date: d, teacherId: v.teacherId, from, to: till, reason: v.reason, note: v.note });
          TT.reliefSync(s, d);
        });
        R().date = dates[0]; R().tab = 'harian';
        if (UI.page !== 'utama') UI.page = 'relief';
      }
    });
  };
  actions.absenceDel = (el) => {
    const s = S(), a = s.absences.find((x) => x.id === el.dataset.id); if (!a) return;
    s.absences = s.absences.filter((x) => x !== a); TT.reliefSync(s, a.date); UI.commit();
  };

  // ---------------- program / kelas batal ----------------
  function programForm(p) {
    const s = S();
    if (!s.classes.length) { UI.toast('Belum ada kelas.', 'err'); return; }
    const levels = [...new Set(s.classes.map((c) => String(c.level == null ? '' : c.level).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ms', { numeric: true }));
    UI.openForm({
      title: p ? 'Edit program' : 'Program / kelas batal', saveLabel: 'Simpan', wide: true,
      values: p ? { name: p.name, date: p.date, scope: p.from || p.to ? 'part' : 'full', from: p.from, to: p.to, classIds: p.classIds, teacherIds: p.teacherIds } : { date: R().date, scope: 'full', name: '' },
      fields: [
        { key: 'name', label: 'Nama program', required: true, placeholder: 'Contoh: Ceramah Kesihatan di dewan' },
        { key: 'date', label: 'Tarikh', type: 'date', required: true },
        { key: 'scope', label: 'Tempoh', type: 'select', options: [{ v: 'full', t: 'Sepanjang hari' }, { v: 'part', t: 'Masa tertentu sahaja' }] },
        { key: 'from', label: 'Dari jam (jika masa tertentu)', type: 'time' },
        { key: 'to', label: 'Hingga jam', type: 'time', hint: 'Setiap waktu yang bertindih dengan masa ini dikira batal untuk kelas terlibat.' },
        ...(levels.length > 1 ? [{ key: 'levels', label: 'Pilih ikut tahun / tingkatan (semua kelas dalam tahun itu)', type: 'multi', options: levels.map((x) => ({ v: x, t: x })) }] : []),
        { key: 'classIds', label: 'Kelas terlibat (tidak belajar seperti biasa)', type: 'multi', options: s.classes.map((c) => ({ v: c.id, t: c.name })) },
        { key: 'teacherIds', label: 'Guru urus setia (tidak boleh jadi guru ganti)', type: 'multi', options: s.teachers.map((t) => ({ v: t.id, t: t.name })) }
      ],
      onSave: (v) => {
        if (TT.dateToDay(s, v.date) < 0) return 'Tarikh yang dipilih bukan hari persekolahan.';
        const part = v.scope === 'part';
        if (part && (!v.from || !v.to)) return 'Isi jam mula dan jam tamat.';
        if (part && v.to <= v.from) return 'Jam tamat mesti selepas jam mula.';
        const lv = new Set(v.levels || []);
        const classIds = s.classes.filter((c) => v.classIds.includes(c.id) || lv.has(String(c.level == null ? '' : c.level).trim())).map((c) => c.id);
        if (!classIds.length && !v.teacherIds.length) return 'Pilih sekurang-kurangnya satu kelas atau seorang urus setia.';
        const o = { id: p ? p.id : TT.uid('pg'), name: v.name, date: v.date, from: part ? v.from : '', to: part ? v.to : '', classIds, teacherIds: v.teacherIds };
        saveProgram(p, o);
        R().date = v.date;
      }
    });
  }
  // rekod relief yang tidak lagi diperlukan (kelasnya batal) atau gurunya kini urus setia dibuang supaya boleh diagih semula
  function saveProgram(old, next) {
    const s = S();
    s.programs = s.programs.filter((x) => !old || x.id !== old.id).concat(next ? [next] : []);
    let n = 0;
    new Set([old && old.date, next && next.date].filter(Boolean)).forEach((d) => { n += TT.programSync(s, d); });
    if (n) UI.toast(`${n} agihan relief dibuang kerana tidak lagi sepadan dengan program ini.`);
  }
  actions.programAdd = () => programForm(null);
  actions.programEdit = (el) => { const p = S().programs.find((x) => x.id === el.dataset.id); if (p) programForm(p); };
  actions.programDel = (el) => {
    const p = S().programs.find((x) => x.id === el.dataset.id); if (!p) return;
    UI.confirm(`Padam program "${p.name}"? Kelas yang terlibat kembali seperti jadual biasa.`, () => { saveProgram(p, null); UI.commit(); }, 'Padam');
  };

  // ---------------- kalendar bulanan ----------------
  function calendar() {
    const s = S(), ym = R().month, grid = TT.monthGrid(s, ym), days = TT.days(s), today = TT.todayISO(), m = TT.maps(s);
    let done = 0, pending = 0, none = 0;
    const cells = grid.map((w) => w.map((iso) => {
      if (!iso) return '<div class="mday out"></div>';
      const sum = TT.reliefSummary(s, iso);
      if (sum.status === 'done') done++; else if (sum.status === 'pending') pending++; else none++;
      const chip = sum.status === 'done' ? '<span class="st green">SELESAI</span>' : sum.status === 'pending' ? '<span class="st red">BELUM</span>' : '';
      const abs = sum.programs.map((p) => `<span class="mchip">${esc(p.name)}</span>`).concat(sum.absent.map((a) => `<span class="mchip">${esc((m.teacher.get(a.teacherId) || {}).short || '?')} · ${esc(a.reason)}</span>`));
      return `<button class="mday${iso === today ? ' now' : ''}${sum.absent.length || sum.programs.length ? '' : ' quiet'}" ${UI.goAttr({ page: 'relief', date: iso })}><div class="mh"><b>${+iso.slice(8)}</b>${chip}</div>${abs.slice(0, 2).join('')}${abs.length > 2 ? `<small>+${abs.length - 2} lagi</small>` : ''}</button>`;
    }).join('')).join('');
    return `<section class="card"><div class="cal-head"><div class="entnav"><button class="iconbtn sm" data-act="calMonth" data-n="-1" aria-label="Bulan sebelum">${UI.icon('chevLeft')}</button><b>${esc(TT.monthLabel(ym))}</b><button class="iconbtn sm" data-act="calMonth" data-n="1" aria-label="Bulan seterusnya">${UI.icon('chevRight')}</button></div>
      <div class="legend-chips"><span class="lc green">${done} Selesai</span><span class="lc red">${pending} Belum diagih</span><span class="lc grey">${none} Tiada rekod</span></div></div>
      <div class="mcal" style="grid-template-columns:repeat(${days.length},minmax(0,1fr))">${days.map((d) => `<span class="mcal-h">${esc(d.name.toUpperCase())}</span>`).join('')}${cells}</div></section>`;
  }
  actions.calMonth = (el) => { R().month = TT.addMonths(R().month, +el.dataset.n); UI.render(); };

  // ---------------- slip dan mesej ----------------
  // Slip guru ganti dalam bentuk jadual hari itu: kelas sendiri + relief (diserlahkan), ikut masa
  function slipBlock(s, iso, tid) {
    const m = TT.maps(s), t = m.teacher.get(tid) || { name: '?' };
    const items = TT.teacherDay(s, tid, iso);
    const rows = items.map((x) => {
      const rel = x.kind === 'relief';
      const time = `${x.start}-${x.end}`, lab = x.kind === 'program' ? 'Program' : TT.periodLabel(s, x.p0, x.p1, x.k);
      return `<tr class="${rel ? 'relrow' : ''}"><td>${esc(lab)}<small>${esc(time)}</small></td><td>${esc(x.classes)}</td><td>${esc(x.subject ? x.subject.short : '')}</td><td>${rel ? `<b>RELIEF</b> ganti ${esc(x.forTeacher ? x.forTeacher.name : '?')}` : x.kind === 'program' ? '<b>URUS SETIA</b>' : x.cancelled ? `Batal: ${esc(x.cancelled)}` : x.absent ? 'Tidak hadir' : x.crew ? `Urus setia ${esc(x.crew)}` : 'Kelas sendiri'}</td><td>${esc(x.room || '')}</td></tr>`;
    }).join('');
    const n = items.filter((x) => x.kind === 'relief' && !x.ext).reduce((a, x) => a + x.p1 - x.p0 + 1, 0);
    return `<div class="slip"><h4>SLIP GURU GANTI</h4><p><b>${esc(t.name)}</b> &mdash; ${esc(TT.weekdayOf(iso))}, ${TT.fmtDate(iso)} &middot; ${n} waktu relief</p>
      <table class="tbl"><thead><tr><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Tugas</th><th>Bilik</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="sign">Tandatangan: ______________</p></div>`;
  }
  function slips(iso) {
    const s = S(), m = TT.maps(s), needs = TT.reliefNeeds(s, iso);
    const line = (n, rec) => {
      const who = rec && rec.status === 'assigned' ? esc((m.teacher.get(rec.reliefTeacherId) || {}).name) : rec ? esc(TT.reliefStatusText(s, rec)) : '<b>BELUM DIAGIH</b>';
      return `<tr><td>${periodText(s, n.periods, n.k, n.day, n.tail)}</td><td>${esc(TT.classNames(s, n.classIds))}</td><td>${esc((m.subject.get(n.subjectId) || {}).name)}</td><td>${esc((m.teacher.get(n.absentTeacherId) || {}).name)}</td><td>${who}</td><td>${esc((m.room.get(n.roomId) || {}).name || '')}</td></tr>`;
    };
    let out = `<section class="sheet">${UI.sheetHead()}<h3>Agihan Guru Ganti (Relief) &mdash; ${esc(TT.weekdayOf(iso))}, ${TT.fmtDate(iso)}</h3>
      <table class="tbl"><thead><tr><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Guru tiada</th><th>Guru ganti</th><th>Bilik</th></tr></thead><tbody>${needs.map((n) => line(n, TT.reliefRecord(s, n))).join('')}</tbody></table>
      <p>Disediakan oleh: ____________________ &nbsp; Disahkan: ____________________</p></section>`;
    const who = new Set();
    needs.forEach((n) => { const r = TT.reliefRecord(s, n); if (r && r.status === 'assigned') who.add(r.reliefTeacherId); });
    out += `<section class="sheet slips">${[...who].map((tid) => slipBlock(s, iso, tid)).join('')}</section>`;
    return out;
  }
  actions.reliefPrint = () => UI.print(slips(R().date));
  actions.mySlip = (el) => {
    const s = S(), t = UI.meTeacher(), iso = el.dataset.date || TT.todayISO();
    if (!t) return;
    const list = TT.reliefNeeds(s, iso).filter((n) => { const r = TT.reliefRecord(s, n); return r && r.status === 'assigned' && r.reliefTeacherId === t.id; });
    if (!list.length) { UI.toast('Tiada tugas relief pada tarikh ini.'); return; }
    UI.print(`<section class="sheet slips">${slipBlock(s, iso, t.id)}</section>`);
  };
  actions.reliefMsg = () => {
    const text = TT.reliefMessage(S(), R().date);
    UI.modalOpen('Mesej WhatsApp', `<textarea id="waText" rows="16" readonly>${esc(text)}</textarea><p class="hint">Tekan Salin, kemudian tampal dalam kumpulan WhatsApp guru.</p>`,
      '<button class="btn" data-act="modalClose">Tutup</button><button class="btn primary" data-act="copyMsg">Salin</button>', true);
  };
  actions.copyMsg = () => {
    const ta = document.getElementById('waText');
    UI.copyText(ta.value).then((ok) => {
      if (!ok) { ta.focus(); ta.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } }
      UI.toast(ok ? 'Disalin ke papan klip.' : 'Pilih teks dan salin secara manual.', ok ? '' : 'err');
    });
  };

  // ---------------- statistik ----------------
  const rangeBar = (csv) => `<section class="card toolbar-card"><div class="toolbar"><label class="fld sm"><span>Dari</span><input type="date" value="${R().from}" data-chg="relFrom"></label>
      <label class="fld sm"><span>Hingga</span><input type="date" value="${R().to}" data-chg="relTo"></label>
      <button class="btn sm" data-act="relMonth">Bulan ini</button>${csv ? `<span class="grow"></span><button class="btn" data-act="relCsv">${UI.icon('download')} CSV</button>` : ''}</div></section>`;

  function stats() {
    const s = S(), { from, to } = R();
    const st = TT.reliefStats(s, from, to), sum = st.summary;
    const rows = st.rows.filter((r) => !TT.reliefExempt(s, r.teacher)).sort((a, b) => b.periods - a.periods || a.teacher.name.localeCompare(b.teacher.name));
    const max = Math.max(1, ...rows.map((r) => r.periods));
    const body = rows.map((r) => {
      const hi = sum.sd > 0 && r.periods > sum.mean + sum.sd;
      return `<tr><td>${esc(r.teacher.name)}</td><td>${esc(r.teacher.dept)}</td><td class="${hi ? 'warn' : ''}"><b>${r.periods}</b></td><td>${r.sessions}</td><td>${r.load}</td><td>${r.absent || ''}</td>
        <td class="barcell"><div class="bar${hi ? ' hi' : ''}" style="width:${(r.periods / max) * 100}%"></div></td></tr>`;
    }).join('');
    const tile = (n, l, tone) => `<div class="stat ${tone || ''}"><b>${n}</b><span>${l}</span></div>`;
    return rangeBar(true) + `<section class="stats">${tile(sum.total, 'Waktu relief diagih')}${tile(sum.mean.toFixed(1), 'Purata seorang guru')}${tile(sum.max, 'Tertinggi')}${tile(sum.sd.toFixed(1), 'Sisihan piawai')}${tile(sum.uncovered, 'Belum ada guru ganti', sum.uncovered ? 'bad' : '')}${tile(sum.kendiri, 'Kelas kendiri / gabung')}</section>
      <section class="card"><div class="tablewrap"><table class="tbl"><thead><tr><th>Guru</th><th>Panitia</th><th>Relief (waktu)</th><th>Sesi</th><th>Beban mengajar</th><th>Tidak hadir</th><th></th></tr></thead><tbody>${body || '<tr><td colspan="7" class="empty">Tiada data.</td></tr>'}</tbody></table></div>
      <p class="hint">Kuning = melebihi purata + 1 sisihan piawai. Enjin cadangan menolak guru ini secara automatik pada agihan berikutnya.</p></section>`;
  }
  changes.relFrom = (el) => { R().from = el.value; UI.render(); };
  changes.relTo = (el) => { R().to = el.value; UI.render(); };
  actions.relMonth = () => { [R().from, R().to] = UI.monthRange(TT.todayISO()); UI.render(); };
  actions.relCsv = () => {
    const st = TT.reliefStats(S(), R().from, R().to);
    UI.download(`statistik-relief-${R().from}-${R().to}.csv`, '﻿' + UI.csv([['Guru', 'Panitia', 'Relief (waktu)', 'Sesi', 'Beban mengajar', 'Tidak hadir (waktu)']].concat(st.rows.map((r) => [r.teacher.name, r.teacher.dept, r.periods, r.sessions, r.load, r.absent]))), 'text/csv');
  };

  // ---------------- sejarah ----------------
  function history() {
    const s = S(), m = TT.maps(s), { from, to, teacher } = R();
    const list = s.reliefs.filter((r) => r.date >= from && r.date <= to && (!teacher || r.reliefTeacherId === teacher || r.absentTeacherId === teacher))
      .sort((a, b) => b.date.localeCompare(a.date) || a.periods[0] - b.periods[0]);
    const rows = list.map((r) => `<tr><td>${TT.fmtDate(r.date)}</td><td>${r.periods.map((p) => p + 1).join(', ')}</td><td>${esc(TT.classNames(s, r.classIds))}</td><td>${esc((m.subject.get(r.subjectId) || {}).short || '')}</td>
      <td>${esc((m.teacher.get(r.absentTeacherId) || {}).name || '?')}</td><td>${r.status === 'assigned' ? esc((m.teacher.get(r.reliefTeacherId) || {}).name) : `<span class="chip-s amber">${esc(TT.reliefStatusText(s, r))}</span>`}</td>
      <td class="acts"><button class="btn sm danger" data-act="histDel" data-id="${r.id}">Padam</button></td></tr>`).join('');
    return rangeBar(false) + `<section class="card"><div class="toolbar"><label class="fld sm"><span>Guru</span><select data-chg="relTeacher"><option value="">Semua</option>${UI.optHtml(s.teachers.map((t) => ({ v: t.id, t: t.name })), teacher)}</select></label></div>
      <div class="tablewrap"><table class="tbl"><thead><tr><th>Tarikh</th><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Guru tiada</th><th>Guru ganti</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="empty">Tiada rekod relief dalam julat ini.</td></tr>'}</tbody></table></div></section>`;
  }
  changes.relTeacher = (el) => { R().teacher = el.value; UI.render(); };
  actions.histDel = (el) => { S().reliefs = S().reliefs.filter((r) => r.id !== el.dataset.id); UI.save(); UI.render(); };

  // ---------------- Relief saya (guru) ----------------
  pages.reliefku = () => {
    const s = S(), t = UI.meTeacher();
    if (!t) return UI.pickMe();
    const today = TT.todayISO(), [from, to] = UI.monthRange(today), m = TT.maps(s);
    const st = TT.reliefStats(s, from, to), mine = st.rows.find((r) => r.teacher.id === t.id) || { periods: 0 };
    const head = UI.pageHead({ crumbs: [['Relief saya']], title: 'Relief saya', sub: `${esc(t.name)} · ${esc(TT.monthLabel(today.slice(0, 7)))}`, metric: mine.periods, metricLabel: 'waktu relief bulan ini', tone: 'blue', tabs: [['akan', 'Akan datang'], ['sejarah', 'Sejarah']], tab: UI.myTab, scope: 'myTab' });
    const fair = `<section class="card"><div class="ch"><div><h2>Kesaksamaan bulan ini</h2><small>Bandingan dengan guru lain (tidak termasuk yang dikecualikan)</small></div></div>
      <div class="fair">${[['Anda', mine.periods, 'navy'], ['Purata guru', +st.summary.mean.toFixed(1), 'blue'], ['Tertinggi', st.summary.max, 'grey']].map(([l, v, tone]) => `<div class="frow"><span>${l}</span><div class="ftrack"><i class="${tone}" style="width:${(v / Math.max(1, st.summary.max, mine.periods)) * 100}%"></i></div><b>${v}</b></div>`).join('')}</div></section>`;
    if (UI.myTab === 'sejarah') {
      const list = s.reliefs.filter((r) => r.status === 'assigned' && r.reliefTeacherId === t.id).sort((a, b) => b.date.localeCompare(a.date));
      const rows = list.map((r) => `<tr><td>${TT.fmtDate(r.date)}</td><td>${r.periods.map((p) => p + 1).join(', ')}</td><td>${esc(TT.classNames(s, r.classIds))}</td><td>${esc((m.subject.get(r.subjectId) || {}).short || '')}</td><td>${esc((m.teacher.get(r.absentTeacherId) || {}).name || '?')}</td></tr>`).join('');
      return head + `<section class="card"><div class="tablewrap"><table class="tbl"><thead><tr><th>Tarikh</th><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Ganti</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">Belum ada rekod relief.</td></tr>'}</tbody></table></div></section>` + fair;
    }
    const up = [];
    for (let i = 0; i < 21; i++) {
      const d = TT.addDays(today, i);
      if (TT.dateToDay(s, d) < 0) continue;
      const list = TT.teacherDay(s, t.id, d).filter((x) => x.kind === 'relief');
      if (list.length) up.push({ d, list });
    }
    const days = up.map(({ d, list }) => `<section class="card"><div class="ch"><div><h3>${esc(TT.weekdayOf(d))}, ${TT.fmtDate(d)}</h3><small>${list.filter((x) => !x.ext).length} tugas relief</small></div><button class="pill navy" data-act="mySlip" data-date="${d}">${UI.icon('printer')} Slip</button></div>
      <div class="act-list">${list.map((x) => `<div class="act-item sev-perhatian"><div><b>${esc(x.start)} · ${esc(x.subject ? x.subject.short : '')} ${esc(x.classes)}</b><small>${esc(TT.periodLabel(s, x.p0, x.p1, x.k))} · ganti ${esc(x.forTeacher ? x.forTeacher.name : '?')}${x.room ? ' · ' + esc(x.room) : ''}</small></div></div>`).join('')}</div></section>`).join('');
    return head + (days || '<section class="card"><p class="empty">Tiada tugas relief dalam tiga minggu akan datang.</p></section>') + fair;
  };
})();
