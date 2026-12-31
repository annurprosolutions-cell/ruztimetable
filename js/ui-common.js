(function () {
  'use strict';
  // ?demo: ruang berasingan (kunci storan lain) supaya tidak menyentuh data sekolah sebenar pada alamat yang sama
  const DEMO = new URLSearchParams(location.search).has('demo');
  const KEY = DEMO ? 'jadual-demo-v1' : 'jadual-sekolah-v1', PKEY = DEMO ? 'jadual-demo-prefs' : 'jadual-sekolah-prefs';
  const esc = TT.esc;
  const $ = (id) => document.getElementById(id);
  const CFG = window.APP_CONFIG || {};
  const today = TT.todayISO();

  const UI = window.UI = {
    demo: DEMO, state: null, page: 'utama', dataTab: 'guru', setTab: 'sekolah', myTab: 'akan',
    view: { type: 'class', id: null }, lessonFilter: { cls: '', teacher: '', subject: '' },
    relief: { date: today, tab: 'harian', from: '', to: '', teacher: '', month: today.slice(0, 7) },
    heatMonth: today.slice(0, 7), menu: null, dashAll: false, items: [],
    lastGen: null, actions: {}, changes: {}, pages: {}, esc, $, cfg: CFG, icon: window.UI_ICON
  };

  const monthRange = (iso) => {
    const [y, m] = iso.split('-').map(Number);
    const last = new Date(y, m, 0).getDate(), mm = String(m).padStart(2, '0');
    return [`${y}-${mm}-01`, `${y}-${mm}-${String(last).padStart(2, '0')}`];
  };
  [UI.relief.from, UI.relief.to] = monthRange(today);
  UI.monthRange = monthRange;

  // ---------- data & pilihan peranti ----------
  UI.KEY = KEY;
  UI.hasSaved = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } };
  UI.load = () => {
    try { const raw = localStorage.getItem(KEY); if (raw) return TT.migrate(JSON.parse(raw)); } catch (e) { /* storan tiada atau rosak */ }
    return TT.newState();
  };
  UI.save = () => {
    if (UI.readOnly) return; // paparan guru: data milik pentadbir, tidak ditulis
    try { localStorage.setItem(KEY, JSON.stringify(UI.state)); } catch (e) { UI.toast('Gagal simpan ke pelayar (storan penuh atau disekat). Eksport JSON untuk backup.', 'err'); }
    if (UI.sync && !UI.sync.quiet) UI.sync.schedule();
  };
  // kata laluan pentadbir dan pautan guru kekal walaupun data diganti (contoh, import, kosongkan)
  UI.carry = (next) => {
    const cur = UI.state || {};
    if (!next.auth && cur.auth) next.auth = cur.auth;
    if (!next.school.guruSheet && cur.school && cur.school.guruSheet) next.school.guruSheet = cur.school.guruSheet;
    if (!next.school.guruSlug && cur.school && cur.school.guruSlug) next.school.guruSlug = cur.school.guruSlug;
    return next;
  };
  UI.commit = () => { TT.reconcile(UI.state); TT.prunePlacements(UI.state); UI.save(); UI.render(); };

  // pilihan peranti (peranan, siapa saya, Sheet yang disambung) tidak dikongsi melalui fail data
  // session: { role: 'admin'|'guru', until } kekal 30 hari; guru: { src: id Sheet Data Guru }
  const defPrefs = () => ({ role: 'admin', me: null, name: '', deviceId: 'd' + Math.random().toString(36).slice(2, 10), lastBackup: null, sheet: null, session: null, guru: null, notify: false, seen: null });
  UI.prefs = (() => { try { return Object.assign(defPrefs(), JSON.parse(localStorage.getItem(PKEY) || '{}')); } catch (e) { return defPrefs(); } })();
  // penulis unik setiap tab: dua tab pada pelayar sama berkongsi deviceId, jadi deviceId sahaja tidak cukup untuk kesan tulisan tab lain
  UI.writerId = UI.prefs.deviceId + '.' + Math.random().toString(36).slice(2, 6);
  UI.savePrefs = () => { try { localStorage.setItem(PKEY, JSON.stringify(UI.prefs)); } catch (e) { /* abaikan */ } };

  UI.isGuru = () => UI.prefs.role === 'guru';
  UI.isAdmin = () => !!(UI.prefs.session && UI.prefs.session.role === 'admin');
  UI.meTeacher = () => (UI.state.teachers || []).find((t) => t.id === UI.prefs.me) || null;
  UI.displayName = () => (UI.isGuru() ? (UI.meTeacher() || {}).name || 'Guru' : UI.prefs.name || 'Pentadbir');
  UI.greet = () => { const h = new Date().getHours(); return h < 5 ? 'Selamat malam' : h < 12 ? 'Selamat pagi' : h < 14 ? 'Selamat tengah hari' : h < 19 ? 'Selamat petang' : 'Selamat malam'; };
  UI.initials = (name) => {
    const w = String(name || '').replace(/\b(cikgu|ustaz|ustazah|dr|en|pn|cik|tuan|puan)\.?\s+/gi, '').split(/\s+/)
      .filter((x) => x && !/^(bin|binti|bt|b|a\/l|a\/p)$/i.test(x));
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
  };

  UI.toast = (msg, kind) => {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    $('toast').appendChild(el);
    setTimeout(() => el.remove(), kind === 'err' ? 6000 : 3200);
  };

  // ---------- navigasi ----------
  UI.go = (go) => {
    if (!go) return;
    if (go.act) {
      const f = UI.actions[go.act];
      if (f) f({ dataset: Object.assign({}, go) }, { stopPropagation() {}, preventDefault() {} });
      return;
    }
    UI.page = go.page;
    if (go.tab && go.page === 'data') UI.dataTab = go.tab;
    if (go.date) { UI.relief.date = go.date; UI.relief.tab = 'harian'; }
    UI.menu = null; UI.render(); window.scrollTo(0, 0);
  };
  UI.goAttr = (go) => `data-act="go" data-go="${esc(JSON.stringify(go))}"`;
  UI.actions.go = (el) => { try { UI.go(JSON.parse(el.dataset.go)); } catch (e) { /* data rosak */ } };
  UI.actions.goto = (el) => {
    UI.page = el.dataset.p;
    if (el.dataset.t) UI.dataTab = el.dataset.t;
    if (el.dataset.s) UI.setTab = el.dataset.s;
    UI.menu = null; UI.render(); window.scrollTo(0, 0);
  };
  UI.actions.tab = (el) => {
    const { scope, k } = el.dataset;
    if (scope === 'viewType') UI.view = { type: k, id: null };
    else if (scope === 'reliefTab') UI.relief.tab = k;
    else UI[scope] = k;
    UI.render();
  };

  // ---------- jenama sekolah ----------
  const FAVICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#c62828"/><rect x="8" y="9" width="16" height="14" rx="2.5" fill="none" stroke="#fff" stroke-width="2"/><path d="M8 14h16M13 7v4M19 7v4" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>');
  UI.applyBrand = () => {
    const sc = UI.state.school, p = TT.brandPalette(sc.color), st = document.documentElement.style;
    st.setProperty('--brand', p.base); st.setProperty('--navy', p.navy); st.setProperty('--navy2', p.navy2); st.setProperty('--navy3', p.navy3);
    st.setProperty('--blue', p.accent); st.setProperty('--blue2', p.accent2); st.setProperty('--blue-soft', p.soft);
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = p.navy;
    const fav = document.getElementById('favicon'); if (fav) fav.href = TT.validLogo(sc.logo) ? sc.logo : FAVICON;
    document.title = `${sc.name} · ${CFG.appName || 'Annur Time Table'}${UI.demo ? ' · Demo' : ''}`;
    if (UI.pwa && UI.pwa.brand) UI.pwa.brand(sc);
  };
  // kepala cetakan: logo + nama sekolah
  UI.sheetHead = () => { const sc = UI.state.school; return `<div class="shead">${TT.validLogo(sc.logo) ? `<img src="${sc.logo}" alt="">` : ''}<h2>${esc(sc.name)}</h2></div>`; };

  // kecilkan logo supaya muat dalam satu sel Google Sheets (maksimum 50,000 aksara)
  UI.fitLogo = async (file) => {
    if (!/^image\/(png|jpeg|webp|svg\+xml|gif)$/.test(file.type)) throw new Error('Fail mesti imej (PNG, JPG, WebP atau SVG).');
    if (file.size > 5 * 1024 * 1024) throw new Error('Imej terlalu besar (maksimum 5 MB).');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const w0 = img.naturalWidth || 256, h0 = img.naturalHeight || 256;
      for (const side of [192, 160, 128, 96, 72]) {
        const k = Math.min(1, side / Math.max(w0, h0)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
        const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
        const png = c.toDataURL('image/png'); if (TT.validLogo(png)) return png;
        g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        for (const q of [0.9, 0.75, 0.6]) { const j = c.toDataURL('image/jpeg', q); if (TT.validLogo(j)) return j; }
      }
      throw new Error('Logo terlalu kompleks untuk dikecilkan. Cuba imej yang lebih ringkas.');
    } finally { URL.revokeObjectURL(url); }
  };

  // ---------- komponen ----------
  UI.pageHead = (o) => {
    const crumbs = (o.crumbs || []).map((c, i, a) => (i === a.length - 1 ? `<b>${esc(c[0])}</b>` : `<a data-act="goto" data-p="${c[1]}">${esc(c[0])}</a><span>/</span>`)).join('');
    const tabs = o.tabs ? `<div class="seg sub">${o.tabs.map(([k, t]) => `<button class="${o.tab === k ? 'on' : ''}" data-act="tab" data-scope="${o.scope}" data-k="${k}">${esc(t)}</button>`).join('')}</div>` : '';
    return `<section class="card phead">
      <div class="crumbs"><button class="back" data-act="goto" data-p="${o.back || 'utama'}" aria-label="Kembali">${UI.icon('chevLeft')}</button><a data-act="goto" data-p="utama">Utama</a><span>/</span>${crumbs}</div>
      <div class="ph-row"><div class="ph-text"><h1>${esc(o.title)}</h1>${o.sub ? `<p>${o.sub}</p>` : ''}</div>
        ${o.metric != null ? `<div class="metric ${o.tone || ''}"><b>${esc(o.metric)}</b><span>${esc(o.metricLabel || '')}</span></div>` : ''}</div>
      ${tabs}</section>`;
  };

  UI.gauge = (n, ok) => {
    const C = 2 * Math.PI * 42, frac = ok ? 1 : Math.min(0.92, 0.3 + n * 0.12);
    return `<svg class="gauge${ok ? ' ok' : ''}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" class="g-bg"/><circle cx="50" cy="50" r="42" class="g-fg" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/><circle cx="50" cy="50" r="34" class="g-in"/><text x="50" y="59" text-anchor="middle">${String(n).padStart(2, '0')}</text></svg>`;
  };

  UI.actList = (items) => items.map((i) => `<div class="act-item sev-${i.sev}"><div><b>${esc(i.title)}</b><small><em>${esc(TT.SEV_LABEL[i.sev])}</em> · ${esc(i.when)}</small></div><button class="pill navy" ${i.go.act ? `data-act="${i.go.act}"${i.go.date ? ` data-date="${i.go.date}"` : ''}` : UI.goAttr(i.go)}>${esc(i.btn)}</button></div>`).join('');

  // ---------- modal ----------
  UI.modalOpen = (title, body, footer, wide) => {
    $('modal').innerHTML = `<div class="overlay" data-act="modalBg"><div class="dialog ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="dlg-h"><h3>${esc(title)}</h3><button class="x" data-act="modalClose" aria-label="Tutup">${UI.icon('x')}</button></div>
      <div class="dlg-b">${body}</div>${footer ? `<div class="dlg-f">${footer}</div>` : ''}</div></div>`;
    const first = $('modal').querySelector('input:not([type=checkbox]):not([type=radio]),select,textarea');
    if (first) first.focus();
  };
  UI.modalClose = () => { $('modal').innerHTML = ''; UI._form = null; };
  UI.confirm = (msg, yes, label) => {
    UI._yes = yes;
    UI.modalOpen('Pengesahan', `<p>${esc(msg)}</p>`, `<button class="btn" data-act="modalClose">Batal</button><button class="btn danger-fill" data-act="confirmYes">${esc(label || 'Teruskan')}</button>`);
  };
  UI.actions.confirmYes = () => { const f = UI._yes; UI.modalClose(); if (f) f(); };
  UI.actions.modalClose = () => UI.modalClose();
  UI.actions.modalBg = (el, e) => { if (e.target === el && !UI._gen) UI.modalClose(); };

  // ---------- borang generik ----------
  const optHtml = (opts, sel) => opts.map((o) => `<option value="${esc(o.v)}"${String(o.v) === String(sel) ? ' selected' : ''}>${esc(o.t)}</option>`).join('');
  UI.optHtml = optHtml;

  UI.availGrid = (state, value) => {
    const days = TT.days(state), slots = TT.slots(state), lim = TT.dayLimits(state);
    let h = '<div class="tablewrap"><table class="avail"><thead><tr><th></th>' + days.map((d, i) => `<th><button type="button" class="lnk" data-act="availCol" data-d="${i}">${d.short}</button></th>`).join('') + '</tr></thead><tbody>';
    slots.forEach((sl, p) => {
      h += `<tr><th><button type="button" class="lnk" data-act="availRow" data-p="${p}">${esc(sl.label)}</button></th>`;
      days.forEach((_, d) => {
        if (p >= lim[d]) h += '<td class="na">-</td>';
        else h += `<td class="av${value && value[`${d}-${p}`] ? ' off' : ''}" data-k="${d}-${p}" data-act="availCell"></td>`;
      });
      h += '</tr>';
    });
    return h + '</tbody></table></div><p class="hint">Klik petak untuk tanda waktu guru <b>tidak boleh</b> mengajar (merah). Klik tajuk hari atau waktu untuk tanda satu lajur atau baris.</p>';
  };
  UI.actions.availCell = (el) => el.classList.toggle('off');
  UI.actions.availCol = (el) => {
    const cells = [...el.closest('table').querySelectorAll(`td.av[data-k^="${el.dataset.d}-"]`)];
    const on = cells.some((c) => !c.classList.contains('off')); cells.forEach((c) => c.classList.toggle('off', on));
  };
  UI.actions.availRow = (el) => {
    const cells = [...el.closest('tr').querySelectorAll('td.av')];
    const on = cells.some((c) => !c.classList.contains('off')); cells.forEach((c) => c.classList.toggle('off', on));
  };

  UI.openForm = (spec) => {
    const v = spec.values || {};
    const body = spec.fields.map((f) => {
      const val = v[f.key] != null ? v[f.key] : (f.def != null ? f.def : '');
      const hint = f.hint ? `<span class="hint">${esc(f.hint)}</span>` : '';
      switch (f.type) {
        case 'select': return `<label class="fld"><span>${esc(f.label)}</span><select name="${f.key}">${optHtml(f.options, val)}</select>${hint}</label>`;
        case 'checkbox': return `<label class="fld chk"><input type="checkbox" name="${f.key}"${val ? ' checked' : ''}><span>${esc(f.label)}</span>${hint}</label>`;
        case 'multi': return `<div class="fld"><span>${esc(f.label)}</span><div class="multi">${f.options.map((o) => `<label class="chk"><input type="checkbox" name="${f.key}" value="${esc(o.v)}"${(val || []).includes(o.v) ? ' checked' : ''}>${esc(o.t)}</label>`).join('') || '<em>Tiada pilihan lagi</em>'}</div>${hint}</div>`;
        case 'avail': return `<div class="fld"><span>${esc(f.label)}</span>${UI.availGrid(UI.state, val)}</div>`;
        case 'textarea': return `<label class="fld"><span>${esc(f.label)}</span><textarea name="${f.key}" rows="${f.rows || 6}" placeholder="${esc(f.placeholder || '')}">${esc(val)}</textarea>${hint}</label>`;
        default: return `<label class="fld"><span>${esc(f.label)}</span><input type="${f.type || 'text'}" name="${f.key}" value="${esc(val)}"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''}${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''}>${hint}</label>`;
      }
    }).join('');
    UI._form = spec;
    UI.modalOpen(spec.title, `<form id="theForm" onsubmit="return false">${body}</form><div id="formErr" class="err"></div>`,
      `<button class="btn" data-act="modalClose">Batal</button><button class="btn primary" data-act="formSave">${esc(spec.saveLabel || 'Simpan')}</button>`, spec.wide);
  };
  UI.collect = (spec, root) => {
    const out = {};
    for (const f of spec.fields) {
      if (f.type === 'checkbox') out[f.key] = root.querySelector(`[name="${f.key}"]`).checked;
      else if (f.type === 'multi') out[f.key] = [...root.querySelectorAll(`[name="${f.key}"]:checked`)].map((x) => x.value);
      else if (f.type === 'avail') { out[f.key] = {}; root.querySelectorAll('td.av.off').forEach((td) => { out[f.key][td.dataset.k] = true; }); }
      else {
        const el = root.querySelector(`[name="${f.key}"]`);
        out[f.key] = f.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value.trim();
      }
    }
    return out;
  };
  UI.actions.formSave = () => {
    const spec = UI._form; if (!spec) return;
    const vals = UI.collect(spec, $('theForm'));
    for (const f of spec.fields) if (f.required && (vals[f.key] === '' || vals[f.key] == null)) { $('formErr').textContent = `${f.label} wajib diisi.`; return; }
    const err = spec.onSave(vals);
    if (err) { $('formErr').textContent = err; return; }
    UI.modalClose(); UI.commit();
  };

  // ---------- cetak, muat turun, salin ----------
  // opt (cetakan jadual): { o: 'portrait' | 'landscape', p: 'A4' | 'A3' | 'Letter', fit: setiap jadual muat satu muka surat }
  const PAPER = { A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4] };
  UI.print = (html, opt) => {
    const area = $('printArea');
    area.innerHTML = html;
    let css = null;
    if (opt) {
      css = document.createElement('style');
      css.textContent = `@media print { @page { size: ${opt.p} ${opt.o}; margin: 10mm; } }`;
      document.head.appendChild(css);
      if (opt.fit) fitSheets(area, opt);
    }
    document.body.classList.add('printing');
    const done = () => { if (css) css.remove(); document.body.classList.remove('printing'); $('printArea').innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  };
  // setiap jadual dikecilkan (atau dibesarkan untuk A3) dalam kotak bersaiz satu muka surat
  function fitSheets(area, { o, p }) {
    const mm = 96 / 25.4, land = o === 'landscape', [a, b] = PAPER[p];
    const W = ((land ? b : a) - 20) * mm;
    // A4 menegak dihadkan pada tinggi Letter supaya kekal satu muka surat jika pencetak guna kertas Letter
    const H = ((land ? a : p === 'A4' ? Math.min(b, PAPER.Letter[1]) : b) - 22) * mm;
    area.classList.add('measure');
    area.querySelectorAll('.sheet').forEach((el) => {
      const pg = document.createElement('div'); pg.className = land ? 'pg land' : 'pg'; pg.style.cssText = `width:${W}px;height:${H}px`;
      el.replaceWith(pg); pg.appendChild(el);
      const fits = (z) => { el.style.width = `${W / z}px`; return el.offsetHeight * z <= H; };
      let lo = 0.3, hi = p === 'A3' ? 1.41 : 1;
      if (fits(hi)) lo = hi; else for (let i = 0; i < 8; i++) { const z = (lo + hi) / 2; if (fits(z)) lo = z; else hi = z; }
      fits(lo); el.style.transform = `scale(${lo})`; pg.dataset.z = lo.toFixed(2);
    });
    area.classList.remove('measure');
  }
  // pilihan sebelum mencetak jadual; diingat pada peranti ini. make(petunjuk) memulangkan HTML
  UI.printOpts = () => Object.assign({ o: 'landscape', p: 'A4', legend: true }, UI.prefs.print);
  UI.printAsk = (make, { legend, fit = true } = {}) => {
    const v = UI.printOpts(), sel = (n, label, list) => `<label class="fld"><span>${label}</span><select name="${n}">${list.map(([k, t]) => `<option value="${k}"${v[n] === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    UI._print = { make, fit, legend };
    UI.modalOpen('Cetak jadual', `<div id="printOpts" class="popts">${sel('o', 'Susunan', [['portrait', 'Portrait (menegak)'], ['landscape', 'Landscape (melintang)']])}
      ${sel('p', 'Saiz kertas', [['A4', 'A4'], ['A3', 'A3 (besar, untuk ditampal)'], ['Letter', 'Letter']])}
      ${legend ? `<label class="chk"><input type="checkbox" name="legend"${v.legend ? ' checked' : ''}> Sertakan petunjuk subjek dan guru</label>` : ''}</div>
      <p class="hint">${fit ? 'Setiap jadual dimuatkan dalam satu muka surat.' : 'Jadual induk yang panjang boleh melebihi satu muka surat.'} Untuk simpan sebagai fail, pilih "Save as PDF" dalam skrin cetak. Pastikan susunan dan saiz kertas di situ sama dengan pilihan ini.</p>`,
    `<button class="btn" data-act="modalClose">Batal</button><button class="btn primary" data-act="printGo">${UI.icon('printer')} Cetak</button>`);
  };
  UI.actions.printGo = () => {
    const j = UI._print, box = $('printOpts'); if (!j || !box) return;
    const v = UI.printOpts(), get = (n) => box.querySelector(`[name="${n}"]`);
    v.o = get('o').value; v.p = get('p').value; if (j.legend) v.legend = get('legend').checked;
    UI.prefs.print = v; UI.savePrefs(); UI.modalClose(); UI._print = null;
    UI.print(j.make(v.legend), { o: v.o, p: v.p, fit: j.fit });
  };
  UI.download = (name, text, type) => {
    const blob = new Blob([text], { type: type || 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  UI.csv = (rows) => rows.map((r) => r.map((c) => { const x = String(c == null ? '' : c); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; }).join(',')).join('\r\n');
  // nombor telefon Malaysia (0134874206) kepada format antarabangsa untuk wa.me
  UI.waNumber = (n) => { const d = String(n || '').replace(/\D/g, ''); return d.startsWith('0') ? '6' + d : d; };
  UI.copyText = (text) => {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, () => false);
    return Promise.resolve(false);
  };
})();
