/* GSTR-3B from your own files (gstr3b.niveshsahayak.in, byof-gstr3b 28 Nov 2026): the screen part of engine/g3core.js (NSG3F).
   Step 1 drop the files (sales register or Tally XML or GSTR-1, GSTR-2B, purchase register), step 2 see what was read (rows left out
   and rows to check, errors first), step 3 make the boxes of GSTR-3B: they fill the working of gstr3b.js (NS.g3.setFile), where every
   box can still be typed over before the set-off, the portal JSON and the Excel utility are made. Files are read in this browser only;
   nothing is saved anywhere except the column layouts and the ledger balances typed (localStorage, this device). Screen words: g3f.*. */
(function () {
  'use strict';
  var root = NS.$('#g3'); if (!root || !window.NSG3F) return;
  var $ = NS.$, $$ = NS.$$, esc = NS.esc, t = NS.t, r2 = NS.r2, F = window.NSG3F;
  var XLJS = '/assets/vendor/xlsx-0.20.3.full.min.js';
  var FL = [], RES = null, COLS = null, H4 = ['igst', 'cgst', 'sgst', 'cess'];
  function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function lays() { return ls('ns-g3f-lay') || {}; }
  function own() { return String($('#g3f-gstin').value || '').trim().toUpperCase(); }
  function m(n) { return NS.money(n, false); }
  var KIND = ['sreg', 'preg', 'g1', '2b', 'tally', 'skip'];

  /* ---------- the panel ---------- */
  function panel() {
    var box = document.createElement('section'); box.className = 'g3f'; box.id = 'g3f'; box.setAttribute('aria-labelledby', 'g3f-h');
    var lab = function (h) { return '<label><span>' + esc(/^g3\./.test(h) ? t(h) : h === 'cess' ? t('g3.c.cess') : h === 'sgst' ? 'SGST/UTGST' : h.toUpperCase()) + '</span>'; };
    box.innerHTML = '<h2 id="g3f-h" data-i18n="g3f.h">' + esc(t('g3f.h')) + '</h2><p class="soft" data-i18n="g3f.intro">' + esc(t('g3f.intro')) + '</p>' +
      '<ol class="g3f-steps"><li data-i18n="g3f.s1">' + esc(t('g3f.s1')) + '</li><li data-i18n="g3f.s2">' + esc(t('g3f.s2')) + '</li><li data-i18n="g3f.s3">' + esc(t('g3f.s3')) + '</li></ol>' +
      '<label class="g3f-drop" for="g3f-in" tabindex="0"><input id="g3f-in" type="file" multiple accept=".xlsx,.xls,.xlsm,.csv,.txt,.json,.xml,.zip"><b data-i18n="g3f.drop">' + esc(t('g3f.drop')) + '</b><span class="soft" data-i18n="g3f.droph">' + esc(t('g3f.droph')) + '</span></label>' +
      '<div class="row g3f-row"><button type="button" class="btn" data-f="sample" data-i18n="g3f.sample">' + esc(t('g3f.sample')) + '</button><button type="button" class="btn sm" data-f="clear" data-i18n="g3f.clear">' + esc(t('g3f.clear')) + '</button></div>' +
      '<div class="g3f-set">' +
        '<div class="f"><label for="g3f-gstin" data-i18n="g3f.gstin">' + esc(t('g3f.gstin')) + '</label><input id="g3f-gstin" maxlength="15" autocomplete="off" spellcheck="false" placeholder="03AAAPS1234A1ZL"></div>' +
        '<div class="f"><label for="g3f-itc" data-i18n="g3f.itc">' + esc(t('g3f.itc')) + '</label><select id="g3f-itc"><option value="2b" data-i18n="g3f.itc2b">' + esc(t('g3f.itc2b')) + '</option><option value="reg" data-i18n="g3f.itcreg">' + esc(t('g3f.itcreg')) + '</option></select></div>' +
      '</div>' +
      '<details class="g3f-led"><summary data-i18n="g3f.led">' + esc(t('g3f.led')) + '</summary><p class="soft" data-i18n="g3f.ledh">' + esc(t('g3f.ledh')) + '</p>' +
        '<p class="g3f-lt" data-i18n="g3f.credit">' + esc(t('g3f.credit')) + '</p><div class="g3-in">' + H4.map(function (h) { return lab(h) + '<input inputmode="decimal" data-led="credit" data-h="' + h + '"></label>'; }).join('') + '</div>' +
        '<p class="g3f-lt" data-i18n="g3f.cash">' + esc(t('g3f.cash')) + '</p><div class="g3-in">' + H4.map(function (h) { return lab(h) + '<input inputmode="decimal" data-led="cash" data-h="' + h + '"></label>'; }).join('') + '</div></details>' +
      '<div id="g3f-files" aria-live="polite"></div><div id="g3f-cols"></div><div id="g3f-msgs"></div>' +
      '<div class="row g3f-row g3f-go" hidden><button type="button" class="btn pri" data-f="make" data-i18n="g3f.make">' + esc(t('g3f.make')) + '</button><button type="button" class="btn" data-f="bills" data-i18n="g3f.bills" hidden>' + esc(t('g3f.bills')) + '</button></div>';
    var ctl = $('.g1-ctl', root); root.insertBefore(box, ctl);
    box.addEventListener('change', function (e) {
      if (e.target.id === 'g3f-in') { add(e.target.files); e.target.value = ''; }
      else if (e.target.matches('[data-kind]')) { FL[+e.target.dataset.kind].kind = e.target.value; run(); }
      else if (e.target.id === 'g3f-itc' || e.target.id === 'g3f-gstin') run();
      else if (e.target.matches('[data-led]')) { saveLed(); run(); }
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var f = b.dataset.f;
      if (f === 'sample') sample();
      else if (f === 'clear') { FL = []; RES = null; COLS = null; NS.g3.setFile(null); draw(); }
      else if (f === 'make') make();
      else if (f === 'bills') { NS.g3.setFile(null); draw(); NS.toast(t('g3f.backbills')); }
      else if (f === 'cols') { COLS = { i: +b.dataset.i, sheet: 0 }; drawCols(); }
      else if (f === 'colsok') applyCols();
      else if (f === 'colsno') { COLS = null; drawCols(); }
      else if (f === 'csv') csv();
      else if (f === 'drop') { FL.splice(+b.dataset.i, 1); run(); }
    });
    var dz = $('.g3f-drop', box);
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('on'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('on'); if (ev === 'drop') add(e.dataTransfer.files); }); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#g3f-in').click(); } });
    root.addEventListener('change', function (e) { if (e.target.closest('.g1-ctl') && FL.length) run(true); });
  }
  function saveLed() {
    var g = own(), o = { credit: {}, cash: {} };
    $$('[data-led]').forEach(function (i) { o[i.dataset.led][i.dataset.h] = r2(NS.num(i.value)); });
    if (g) ls('ns-g3f-led|' + g, o);
  }
  function loadLed() {
    var o = ls('ns-g3f-led|' + own()); if (!o) return;
    $$('[data-led]').forEach(function (i) { var v = (o[i.dataset.led] || {})[i.dataset.h]; i.value = v ? v : ''; });
  }
  function led(kind) { var o = {}, any = 0; $$('[data-led="' + kind + '"]').forEach(function (i) { o[i.dataset.h] = r2(Math.max(0, NS.num(i.value))); if (o[i.dataset.h]) any = 1; }); return any ? o : null; }

  /* ---------- reading the files ---------- */
  function book(name, buf) {
    return NS.loadJs(XLJS, '').then(function () {
      var X = window.XLSX, csv = /\.(csv|txt)$/i.test(name);
      var wb = csv ? X.read(new TextDecoder().decode(buf), { type: 'string', raw: true }) : X.read(new Uint8Array(buf), { type: 'array' });
      return wb.SheetNames.map(function (n) { return { name: csv ? name.replace(/\.[^.]+$/, '') : n, rows: X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) }; });
    });
  }
  /* what a file holds: GSTR-1, GSTR-2B, Tally, or a register (sales or purchases, from its words) */
  function guess(f) {
    if (f.json) { var j = f.json, s = JSON.stringify(j).slice(0, 4000); return /"docdata"|"itcsumm"|"rtnprd"|"itcavl"/.test(s) ? '2b' : /"b2cs"|"b2cl"|"b2b"|"cdnr"|"fp"|"hsn"/.test(s) ? 'g1' : 'skip'; }
    if (f.texts) return 'tally';
    var names = f.sheets.map(function (s) { return String(s.name).toLowerCase().replace(/\s/g, ''); });
    if (names.some(function (n) { return /^(b2b,sez,de|b2cs|b2cl|exemp|cdnur)$/.test(n); })) return 'g1';
    var top = f.sheets.map(function (s) { return (s.rows || []).slice(0, 8).map(function (r) { return (r || []).join(' '); }).join(' '); }).join(' ').toLowerCase();
    if (/gstr-?2b/.test(top) || names.indexOf('b2b') >= 0 && /gstin of (the )?supplier/.test(top) && /itc avail/.test(top)) return '2b';
    var w = (f.name + ' ' + names.join(' ') + ' ' + top).toLowerCase();
    return /purchase|supplier|vendor|inward|creditor/.test(w) && !/sales? register|customer|buyer/.test(w) ? 'preg' : 'sreg';
  }
  function add(list) {
    list = [].slice.call(list || []); if (!list.length) return;
    msgBox('<p class="soft">' + esc(t('g3f.reading')) + '</p>');
    var one = function (file) {
      return file.arrayBuffer().then(function (buf) {
        var b = new Uint8Array(buf), f = { name: file.name, size: file.size };
        if (/\.json$/i.test(file.name) || b[0] === 0x7B || b[0] === 0x5B) { f.json = JSON.parse(new TextDecoder().decode(buf).replace(/^﻿/, '')); }
        else if (/\.xml$/i.test(file.name) || (b[0] === 0x3C) || (b[0] === 0xFF && b[1] === 0xFE)) { f.texts = [window.NSTallyIn ? NSTallyIn.decode(b) : new TextDecoder().decode(buf)]; }
        else return book(file.name, buf).then(function (sh) { f.sheets = sh; f.kind = guess(f); return f; });
        f.kind = guess(f); return f;
      }).catch(function (e) { return { name: file.name, kind: 'skip', bad: String(e && e.message || e) }; });
    };
    Promise.all(list.map(one)).then(function (fs) { FL = FL.concat(fs); run(); });
  }
  function sample() {
    var S = F.sample(NS.g3.period().from.slice(0, 7));
    FL = [{ name: 'Sample sales register.xlsx', kind: 'sreg', sheets: [{ name: 'Sales register', rows: S.sales }], sample: 1 },
      { name: 'Sample GSTR-2B.json', kind: '2b', json: S.twoB, sample: 1 },
      { name: 'Sample purchase register.xlsx', kind: 'preg', sheets: [{ name: 'Purchase register', rows: S.purch }], sample: 1 }];
    $('#g3f-gstin').value = S.me; loadLed(); run();
    NS.toast(t('g3f.sampled'));
  }

  /* ---------- what was read ---------- */
  function run(quiet) {
    var g = own(), P = NS.g3.period(), L = lays(), G2 = F.G2(), D = { sales: [], purch: [], twoB: [], amend1: 0 }, extra = [], srcs = { g1: [], sreg: [], tally: [] };
    FL.forEach(function (f) {
      f.res = null; f.info = '';
      if (f.bad) { f.info = t('g3f.e.read', { e: f.bad }); return; }
      if (f.kind === 'skip') return;
      if (f.kind === 'g1') {
        var r = f.json ? F.gstr1Json(f.json) : F.gstr1Sheets(f.sheets, { own: g });
        if (r.gstin && !g) { g = r.gstin; $('#g3f-gstin').value = g; loadLed(); if (!f.json) r = F.gstr1Sheets(f.sheets, { own: g }); }
        f.res = r; f.info = t('g3f.i.g1', { n: r.rows.length }); srcs.g1.push(f); D.amend1 += r.amend || 0;
        extra = extra.concat(F.skips(r.skipped, 's'));
        var mo = F.month(r.period); if (mo && mo !== P.to.slice(0, 7) && !P.q) extra.push({ lvl: 'warn', src: f.name, why: 'perg1', v: mo, txt: '' });
      } else if (f.kind === '2b') {
        if (!G2) { f.info = t('g3f.e.no2b'); return; }
        var b = f.json ? G2.read2b(f.json) : G2.read2bSheets(f.sheets);
        if (b.gstin && !g) { g = b.gstin; $('#g3f-gstin').value = g; loadLed(); }
        if (b.gstin && g && b.gstin !== g) extra.push({ lvl: 'err', src: f.name, why: 'gstin2b', v: b.gstin, txt: '' });
        f.res = b; f.info = t('g3f.i.2b', { n: b.rows.length, p: F.month(b.period) || '?' }); D.twoB = D.twoB.concat(b.rows);
        var m2 = F.month(b.period); if (m2 && P.to.slice(0, 7) !== m2 && !(P.q && m2 >= P.from.slice(0, 7) && m2 <= P.to.slice(0, 7))) extra.push({ lvl: 'warn', src: f.name, why: 'per2b', v: m2, txt: '' });
      } else if (f.kind === 'tally') {
        var tl = F.tally(f.texts, { own: g });
        f.res = tl; f.info = t('g3f.i.tally', { n: tl.rows.length, p: tl.purch.length }); srcs.tally.push(f);
        D.purch = D.purch.concat(tl.purch); extra = extra.concat(F.skips(tl.skipped, 's'));
      } else {
        var side = f.kind === 'preg' ? 'p' : 's', rg = F.register(f.sheets, side, { own: g, layouts: L, force: f.force });
        f.res = rg; f.info = t(side === 'p' ? 'g3f.i.preg' : 'g3f.i.sreg', { n: rg.rows.length, k: rg.skipped.filter(function (x) { return x.why !== 'total'; }).length });
        extra = extra.concat(F.skips(rg.skipped, side));
        rg.unknown.forEach(function (u) { extra.push({ lvl: 'err', src: f.name + ' · ' + u.name, why: 'unknown', txt: '' }); });
        if (side === 'p') D.purch = D.purch.concat(rg.rows); else srcs.sreg.push(f);
      }
    });
    /* one source for the sales side: the GSTR-1 if given (the portal drafts 3.1 from it), else the register, else Tally */
    var use = srcs.g1.length ? 'g1' : srcs.sreg.length ? 'sreg' : 'tally';
    ['g1', 'sreg', 'tally'].forEach(function (k) {
      srcs[k].forEach(function (f) { if (k === use) D.sales = D.sales.concat(f.res.rows); else if (f.res.rows.length) extra.push({ lvl: 'warn', src: f.name, why: 'twosales', txt: '' }); });
    });
    if (g && !F.gstinOk(g)) extra.unshift({ lvl: 'err', src: t('g3f.gstin'), why: 'mygstin', txt: g });
    var itc = $('#g3f-itc').value;
    if (itc === '2b' && !D.twoB.length && D.purch.length) extra.push({ lvl: 'info', src: '', why: 'no2bfile', txt: '' });
    RES = { D: D, extra: extra, own: g, itc: itc };
    var C = F.compute(D, { own: g, from: P.from, to: P.to, itc: itc, credit: led('credit') });
    RES.C = C;
    RES.msgs = extra.concat(C.msgs).sort(function (a, b) { var o = { err: 0, warn: 1, info: 2 }; return o[a.lvl] - o[b.lvl]; });
    if (C.n.out) RES.msgs.push({ lvl: 'info', src: '', why: 'outside', v: C.n.out, txt: P.label });
    draw();
    if (NS.g3.fileOn()) make(true);
  }
  function make(again) {
    if (!RES) return;
    var g = RES.own;
    if (!g || !F.gstinOk(g)) { NS.toast(t('g3f.needgstin'), 'bad'); $('#g3f-gstin').focus(); return; }
    var cash = led('cash');
    NS.g3.setFile({ make: function (P) {
      var C = F.compute(RES.D, { own: g, from: P.from, to: P.to, itc: RES.itc, credit: led('credit') });
      return { A: C.A, s32: C.s32, seller: { gstin: g, state: g.slice(0, 2), name: '' } };
    }, cash: cash });
    draw();
    if (!again) { var o = $('#g3-out'); if (o && o.scrollIntoView) o.scrollIntoView({ behavior: 'smooth', block: 'start' }); NS.toast(t('g3f.made')); }
  }
  function kindSel(f, i) {
    return '<select data-kind="' + i + '" aria-label="' + esc(t('g3f.what')) + '">' + KIND.map(function (k) { return '<option value="' + k + '"' + (f.kind === k ? ' selected' : '') + '>' + esc(t('g3f.k.' + k)) + '</option>'; }).join('') + '</select>';
  }
  function draw() {
    var fb = $('#g3f-files'), go = $('.g3f-go'), on = NS.g3.fileOn();
    fb.innerHTML = FL.length ? '<h3 data-i18n="g3f.read">' + esc(t('g3f.read')) + '</h3><ul class="g3f-list">' + FL.map(function (f, i) {
      return '<li><b class="g3f-n">' + esc(f.name) + (f.sample ? ' <span class="pill">' + esc(t('g3f.samplepill')) + '</span>' : '') + '</b>' + kindSel(f, i) + '<span class="soft">' + esc(f.info || '') + '</span>' +
        (f.sheets && (f.kind === 'sreg' || f.kind === 'preg') ? '<button type="button" class="btn sm" data-f="cols" data-i="' + i + '" data-i18n="g3f.cols">' + esc(t('g3f.cols')) + '</button>' : '') +
        '<button type="button" class="btn sm" data-f="drop" data-i="' + i + '" aria-label="' + esc(t('g3f.remove')) + '">×</button></li>';
    }).join('') + '</ul>' : '';
    go.hidden = !FL.length && !on;
    $('[data-f="bills"]').hidden = !on;
    $('[data-f="make"]').textContent = t(on ? 'g3f.remake' : 'g3f.make');
    drawMsgs(); drawCols();
  }
  function drawMsgs() {
    var mb = $('#g3f-msgs');
    if (!RES || !FL.length) { mb.innerHTML = ''; return; }
    var M = RES.msgs, c = { err: 0, warn: 0, info: 0 }; M.forEach(function (x) { c[x.lvl]++; });
    var C = RES.C, sum = '<p class="g3f-sum">' + esc(t('g3f.sum', { s: C.n.s, p: C.n.p, b: C.n.b })) + '</p>';
    var tag = { err: t('g3f.l.err'), warn: t('g3f.l.warn'), info: t('g3f.l.info') };
    msgBox(sum + (M.length ? '<p class="g3f-cnt"><b class="e">' + esc(t('g3f.c.err', { n: c.err })) + '</b> · <b class="w">' + esc(t('g3f.c.warn', { n: c.warn })) + '</b> · ' + esc(t('g3f.c.info', { n: c.info })) +
      ' <button type="button" class="btn sm" data-f="csv" data-i18n="g3f.csv">' + esc(t('g3f.csv')) + '</button></p><ul class="g3f-m">' + M.slice(0, 150).map(function (x) {
        return '<li class="' + x.lvl + '"><b>' + esc(tag[x.lvl]) + '</b> ' + esc(x.src) + (x.txt ? ' · ' + esc(x.txt) : '') + ': ' + esc(why(x)) + '</li>'; }).join('') +
      (M.length > 150 ? '<li class="info">' + esc(t('g3f.more', { n: M.length - 150 })) + '</li>' : '') + '</ul>' : '<p class="g3f-ok">' + esc(t('g3f.clean')) + '</p>'));
  }
  function why(x) { var k = 'g3f.w.' + x.why, s = t(k, { v: typeof x.v === 'number' ? m(x.v) : x.v, p: x.txt }); return s === k ? x.why : s; }
  function msgBox(h) { $('#g3f-msgs').innerHTML = h; }
  function csv() {
    var rows = [['Level', 'Where', 'Party / GSTIN / number', 'What']].concat(RES.msgs.map(function (x) { return [t('g3f.l.' + x.lvl), x.src, x.txt, why(x)]; }));
    var s = '﻿' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    var a = document.createElement('a'), u = URL.createObjectURL(new Blob([s], { type: 'text/csv' })); a.href = u; a.download = 'GSTR-3B files - rows to check.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
  }

  /* ---------- Columns: which column is which, remembered for files with the same headings ---------- */
  var SHOWF = ['no', 'date', 'party', 'gstin', 'pos', 'txv', 'rate', 'igst', 'cgst', 'sgst', 'cess', 'taxtot', 'value', 'dkind', 'cat', 'rcm', 'itc'];
  function drawCols() {
    var cb = $('#g3f-cols'); if (!COLS || !FL[COLS.i] || !FL[COLS.i].sheets) { cb.innerHTML = ''; return; }
    var f = FL[COLS.i], sh = f.sheets[COLS.sheet] || f.sheets[0], L = (f.force && f.force[sh.name]) || F.layout(sh.rows || [], lays()) || { row: 0, map: {} };
    COLS.row = COLS.row == null ? L.row : COLS.row;
    var heads = (sh.rows[COLS.row] || []).map(function (h, i) { return [i, String(h == null ? '' : h) || ('#' + (i + 1))]; });
    cb.innerHTML = '<div class="g3f-colbox"><h3>' + esc(t('g3f.colsh', { f: f.name })) + '</h3>' +
      (f.sheets.length > 1 ? '<label>' + esc(t('g3f.sheet')) + ' <select id="g3f-csheet">' + f.sheets.map(function (s, i) { return '<option value="' + i + '"' + (i === COLS.sheet ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></label> ' : '') +
      '<label>' + esc(t('g3f.hrow')) + ' <input id="g3f-crow" type="number" min="1" value="' + (COLS.row + 1) + '" style="width:5em"></label>' +
      '<div class="g3f-cgrid">' + SHOWF.map(function (k) {
        var cur = L.map[k]; return '<label><span>' + esc(t('g3f.f.' + k)) + '</span><select data-col="' + k + '"><option value="">—</option>' + heads.map(function (h) { return '<option value="' + h[0] + '"' + (cur === h[0] ? ' selected' : '') + '>' + esc(h[1].slice(0, 40)) + '</option>'; }).join('') + '</select></label>';
      }).join('') + '</div><p class="row"><button type="button" class="btn pri" data-f="colsok" data-i18n="g3f.colsok">' + esc(t('g3f.colsok')) + '</button><button type="button" class="btn" data-f="colsno" data-i18n="g3f.colsno">' + esc(t('g3f.colsno')) + '</button></p></div>';
    var s1 = $('#g3f-csheet'); if (s1) s1.onchange = function () { COLS.sheet = +s1.value; COLS.row = null; drawCols(); };
    $('#g3f-crow').onchange = function () { COLS.row = Math.max(0, (+$('#g3f-crow').value || 1) - 1); drawCols(); };
  }
  function applyCols() {
    var f = FL[COLS.i], sh = f.sheets[COLS.sheet] || f.sheets[0], map = {};
    $$('[data-col]').forEach(function (s) { if (s.value !== '') map[s.dataset.col] = +s.value; });
    if (!('date' in map) || !('txv' in map || 'value' in map || 'igst' in map || 'cgst' in map || 'taxtot' in map)) { NS.toast(t('g3f.colsneed'), 'bad'); return; }
    var L = { row: COLS.row, map: map, sig: F.sig((sh.rows[COLS.row] || []).map(String)) };
    f.force = f.force || {}; f.force[sh.name] = L;
    var all = lays(); all[L.sig] = { row: L.row, map: map }; ls('ns-g3f-lay', all);
    COLS = null; run(); NS.toast(t('g3f.colsdone'));
  }

  /* the panel's look travels with it, so every language page (each has its own page HTML) gets it */
  var CSS = '.g3f{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:16px;margin:0 0 14px} .g3f h2{margin:0 0 4px;font-size:1.2rem}.g3f h3{font-size:1rem;margin:14px 0 6px} .g3f-steps{margin:8px 0 12px;padding-left:22px}.g3f-steps li{margin:2px 0} .g3f-drop{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;border:2px dashed var(--line);border-radius:var(--r);padding:20px 12px;cursor:pointer;background:var(--surface2)} .g3f-drop.on,.g3f-drop:focus-visible{border-color:var(--accent);outline:none}.g3f-drop input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none} .g3f-row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0} .g3f-set{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:12px;margin:10px 0}.g3f-set .f{display:flex;flex-direction:column;gap:4px;min-width:0} .g3f-set input,.g3f-set select{width:100%;box-sizing:border-box} .g3f-led{margin:8px 0}.g3f-led summary{cursor:pointer;font-weight:600}.g3f-lt{margin:10px 0 4px;font-weight:600;font-size:.9rem} .g3f-list{list-style:none;margin:0;padding:0}.g3f-list li{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--line)} .g3f-n{flex:1 1 220px;min-width:0;overflow-wrap:anywhere}.g3f-list select{width:auto;max-width:100%;flex:0 1 260px}.g3f-list .soft{flex:1 1 200px} .g3f-cnt .e{color:var(--bad,#b42318)}.g3f-cnt .w{color:var(--warn,#b54708)} .g3f-m{margin:6px 0 0;padding-left:20px;max-height:340px;overflow:auto;font-size:.88rem}.g3f-m li{margin:3px 0;overflow-wrap:anywhere} .g3f-m li.err b{color:var(--bad,#b42318)}.g3f-m li.warn b{color:var(--warn,#b54708)}.g3f-ok{color:var(--good,#067647);font-weight:600} .g3f-colbox{border:1px solid var(--line);border-radius:10px;padding:12px;margin:10px 0} .g3f-cgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px,100%),1fr));gap:8px;margin:8px 0}.g3f-cgrid label{display:flex;flex-direction:column;gap:2px;font-size:.82rem;min-width:0} .g3f-cgrid select{width:100%} html.g3-filemode .g1-ctl .f:first-child,html.g3-filemode [data-do="refill"],html.g3-filemode .g3-help{display:none} #g3-off,.off-box{max-width:100%;overflow-x:auto} @media print{.g3f{display:none!important}}';
  function start() {
    if (!document.getElementById('g3f-css')) { var st = document.createElement('style'); st.id = 'g3f-css'; st.textContent = CSS; document.head.appendChild(st); }
    panel();
    document.addEventListener('ns-lang', function () { $$('#g3f [data-i18n]').forEach(function (e) { e.textContent = t(e.dataset.i18n); }); if (FL.length) run(); else draw(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
