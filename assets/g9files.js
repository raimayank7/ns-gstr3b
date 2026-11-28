/* GSTR-9 and GSTR-9C from your files (gstr3b.niveshsahayak.in/gstr9-gstr9c-from-files/, byof3-gstr9 28 Nov 2026): the screen part of
   engine/g9core.js (NSG9). Step 1 drop the year's GSTR-1, GSTR-3B and GSTR-2B files (and the sales / purchase register for the 9C check),
   step 2 see what was read (months found, rows left out, errors first), step 3 the GSTR-9 tables, the books-vs-returns list for 9C,
   an Excel of everything and the department's GSTR-9 Offline Tool filled (fill9 of gstr3b.js through NS.g3.fill9).
   Files are read in this browser only; nothing is saved except the column layouts (shared with the GSTR-3B panel, localStorage
   ns-g3f-lay) and the few amounts typed in "Things only you know" (localStorage ns-g9-typed|GSTIN|year, this device).
   Screen words: g9.* (English only for now, owner rule 28 Nov 2026). Designed & Developed by: Nivesh Sahayak (https://www.niveshsahayak.in/) */
(function () {
  'use strict';
  var root = document.getElementById('g9'); if (!root || !window.NSG9 || !window.NSG3F) return;
  var $ = NS.$, $$ = NS.$$, esc = NS.esc, t = NS.t, r2 = NS.r2, G = window.NSG9, F = window.NSG3F;
  var XLJS = '/assets/vendor/xlsx-0.20.3.full.min.js';
  var FL = [], RES = null, COLS = null, H4 = ['igst', 'cgst', 'sgst', 'cess'], HN = { igst: 'IGST', cgst: 'CGST', sgst: 'SGST/UTGST', cess: 'Cess' };
  var KIND = ['g1', 'g3b', '2b', 'sreg', 'preg', 'tally', 'skip'];
  function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function lays() { return ls('ns-g3f-lay') || {}; }
  function m(n) { return NS.money(n, false); }
  function own() { return String($('#g9-gstin').value || '').trim().toUpperCase(); }
  function fy() { return +$('#g9-fy').value; }
  function fyLab(y) { return y + '-' + String(y + 1).slice(2); }
  function mon(ym) { var d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1)); return d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }) + ' ' + ym.slice(2, 4); }

  /* ---------- the panel ---------- */
  function panel() {
    var now = NS.today(), y0 = G.fyOf(now.slice(0, 7)) - 1, years = []; for (var y = y0 + 1; y >= 2017; y--) years.push(y);
    var typed = function (k) { return '<p class="g9-lt">' + esc(t('g9.ty.' + k)) + '</p><div class="g9-in">' + H4.map(function (h) { return '<label><span>' + HN[h] + '</span><input inputmode="decimal" data-ty="' + k + '" data-h="' + h + '"></label>'; }).join('') + '</div>'; };
    root.innerHTML = '<h2 id="g9-h">' + esc(t('g9.h')) + '</h2><p class="soft">' + esc(t('g9.intro')) + '</p>' +
      '<ol class="g9-steps"><li>' + esc(t('g9.s1')) + '</li><li>' + esc(t('g9.s2')) + '</li><li>' + esc(t('g9.s3')) + '</li></ol>' +
      '<div class="g9-set"><div class="f"><label for="g9-fy">' + esc(t('g9.fy')) + '</label><select id="g9-fy">' + years.map(function (y) { return '<option value="' + y + '"' + (y === y0 ? ' selected' : '') + '>' + fyLab(y) + '</option>'; }).join('') + '</select></div>' +
      '<div class="f"><label for="g9-gstin">' + esc(t('g9.gstin')) + '</label><input id="g9-gstin" maxlength="15" autocomplete="off" spellcheck="false" placeholder="03AAAPS1234A1ZL"></div></div>' +
      '<label class="g9-drop" for="g9-in" tabindex="0"><input id="g9-in" type="file" multiple accept=".xlsx,.xls,.xlsm,.csv,.txt,.json,.xml"><b>' + esc(t('g9.drop')) + '</b><span class="soft">' + esc(t('g9.droph')) + '</span></label>' +
      '<div class="row g9-row"><button type="button" class="btn" data-g="sample">' + esc(t('g9.sample')) + '</button><button type="button" class="btn sm" data-g="clear">' + esc(t('g9.clear')) + '</button></div>' +
      '<p class="soft g9-priv">' + esc(t('g9.private')) + '</p>' +
      '<details class="g9-typed"><summary>' + esc(t('g9.typed')) + '</summary><p class="soft">' + esc(t('g9.typedh')) + '</p>' + typed('open') + typed('a1') + typed('c8') + typed('h81') + '</details>' +
      '<div id="g9-files" aria-live="polite"></div><div id="g9-cols"></div><div id="g9-cov"></div><div id="g9-msgs"></div><div id="g9-out"></div>';
    root.addEventListener('change', function (e) {
      var x = e.target;
      if (x.id === 'g9-in') { add(x.files); x.value = ''; }
      else if (x.matches('[data-kind]')) { FL[+x.dataset.kind].kind = x.value; run(); }
      else if (x.id === 'g9-fy' || x.id === 'g9-gstin') { loadTyped(); run(); }
      else if (x.matches('[data-ty]')) { saveTyped(); run(); }
      else if (x.id === 'g9-dfil') drawDiffs();
    });
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !root.contains(b)) return;
      var g = b.dataset.g;
      if (g === 'sample') sample();
      else if (g === 'clear') { FL = []; RES = null; COLS = null; draw(); }
      else if (g === 'drop') { FL.splice(+b.dataset.i, 1); run(); }
      else if (g === 'cols') { COLS = { i: +b.dataset.i, sheet: 0 }; drawCols(); }
      else if (g === 'colsok') applyCols();
      else if (g === 'colsno') { COLS = null; drawCols(); }
      else if (g === 'csv') csv();
      else if (g === 'xls') excel();
      else if (g === 'tool') tool(false);
      else if (g === 'toolown') tool(true);
      else if (g === 'print') window.print();
    });
    var dz = $('.g9-drop', root);
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('on'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('on'); if (ev === 'drop') add(e.dataTransfer.files); }); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#g9-in').click(); } });
  }
  function tkey() { return 'ns-g9-typed|' + own() + '|' + fy(); }
  function saveTyped() { if (!own()) return; var o = {}; $$('[data-ty]', root).forEach(function (i) { var v = r2(NS.num(i.value)); if (v) (o[i.dataset.ty] = o[i.dataset.ty] || {})[i.dataset.h] = v; }); ls(tkey(), o); }
  function loadTyped() { var o = ls(tkey()) || {}; $$('[data-ty]', root).forEach(function (i) { var v = (o[i.dataset.ty] || {})[i.dataset.h]; i.value = v ? v : ''; }); }
  function typedOf(k) { var o = {}, any = 0; $$('[data-ty="' + k + '"]', root).forEach(function (i) { o[i.dataset.h] = r2(Math.max(0, NS.num(i.value))); if (o[i.dataset.h]) any = 1; }); return any ? o : null; }

  /* ---------- reading the files (one after another, so a year of big files never freezes the page) ---------- */
  function book(name, buf) {
    return NS.loadJs(XLJS, '').then(function () {
      var X = window.XLSX, csv = /\.(csv|txt)$/i.test(name);
      var wb = csv ? X.read(new TextDecoder().decode(buf), { type: 'string', raw: true }) : X.read(new Uint8Array(buf), { type: 'array' });
      return wb.SheetNames.map(function (n) { return { name: csv ? name.replace(/\.[^.]+$/, '') : n, rows: X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) }; });
    });
  }
  function add(list) {
    list = [].slice.call(list || []); if (!list.length) return;
    var out = [], i = 0, box = $('#g9-msgs');
    var next = function () {
      if (i >= list.length) { FL = FL.concat(out); run(); return; }
      var file = list[i++]; box.innerHTML = '<p class="soft">' + esc(t('g9.reading', { n: i, all: list.length, f: file.name })) + '</p>';
      file.arrayBuffer().then(function (buf) {
        var b = new Uint8Array(buf), f = { name: file.name, size: file.size };
        if (/\.json$/i.test(file.name) || b[0] === 0x7B || b[0] === 0x5B) { f.json = JSON.parse(new TextDecoder().decode(buf).replace(/^﻿/, '')); f.kind = G.kindOf(f); return f; }
        if (/\.xml$/i.test(file.name) || b[0] === 0x3C || (b[0] === 0xFF && b[1] === 0xFE)) { f.texts = [window.NSTallyIn ? NSTallyIn.decode(b) : new TextDecoder().decode(buf)]; f.kind = 'tally'; return f; }
        return book(file.name, buf).then(function (sh) { f.sheets = sh; f.kind = G.kindOf(f); return f; });
      }).catch(function (e) { return { name: file.name, kind: 'skip', bad: String(e && e.message || e) }; })
        .then(function (f) { out.push(f); setTimeout(next, 0); });
    };
    next();
  }
  function sample() {
    var S = G.sample(fy());
    FL = S.files; $('#g9-gstin').value = S.me; loadTyped(); run();
    NS.toast(t('g9.sampled'));
  }

  /* ---------- work it out ---------- */
  function run() {
    if (!FL.length) { RES = null; draw(); return; }
    var y = fy(), D = G.collect(FL, { fy: y, own: own(), layouts: lays() });
    if (D.own && !own()) { $('#g9-gstin').value = D.own; loadTyped(); }
    var Y = G.year(D, { fy: y, open: typedOf('open'), a1: typedOf('a1'), c8: typedOf('c8'), h81: typedOf('h81') }), R = G.recon(Y, D, {});
    var msgs = D.msgs.concat(Y.msgs), o = { err: 0, warn: 1, info: 2 }; msgs.sort(function (a, b) { return o[a.lvl] - o[b.lvl]; });
    RES = { D: D, Y: Y, R: R, msgs: msgs };
    draw();
  }

  /* ---------- drawing ---------- */
  function kindSel(f, i) { return '<select data-kind="' + i + '" aria-label="' + esc(t('g9.what')) + '">' + KIND.map(function (k) { return '<option value="' + k + '"' + (f.kind === k ? ' selected' : '') + '>' + esc(t('g9.k.' + k)) + '</option>'; }).join('') + '</select>'; }
  function draw() {
    var info = RES ? RES.D.files : [];
    $('#g9-files').innerHTML = FL.length ? '<h3>' + esc(t('g9.read')) + '</h3><ul class="g9-list">' + FL.map(function (f, i) {
      var x = info[i] || {}, what = f.bad ? t('g9.e.read', { e: f.bad }) : f.kind === 'skip' ? t('g9.i.skip') : (x.period ? mon(x.period) + ' · ' : '') + t('g9.i.rows', { n: x.n || 0 });
      return '<li><b class="g9-n">' + esc(f.name) + (f.sample ? ' <span class="pill">' + esc(t('g9.samplepill')) + '</span>' : '') + '</b>' + kindSel(f, i) + '<span class="soft">' + esc(what) + '</span>' +
        (f.sheets && (f.kind === 'sreg' || f.kind === 'preg') ? '<button type="button" class="btn sm" data-g="cols" data-i="' + i + '">' + esc(t('g9.cols')) + '</button>' : '') +
        '<button type="button" class="btn sm" data-g="drop" data-i="' + i + '" aria-label="' + esc(t('g9.remove')) + '">×</button></li>';
    }).join('') + '</ul>' : '';
    drawCov(); drawMsgs(); drawOut(); drawCols();
  }
  function drawCov() {
    var b = $('#g9-cov'); if (!RES) { b.innerHTML = ''; return; }
    var C = RES.Y.cov, M = RES.Y.months, tick = function (c, mm) { var k = c.has[mm]; return k ? (k === mm ? '✓' : '✓<small>' + esc(t('g9.q')) + '</small>') : '<span class="no">—</span>'; };
    var books = RES.D.sales.length || RES.D.purch.length;
    b.innerHTML = '<h3>' + esc(t('g9.cov', { y: fyLab(RES.Y.fy) })) + '</h3><div class="tbl-wrap"><table class="g9-t g9-cov"><thead><tr><th></th>' + M.map(function (mm) { return '<th>' + esc(mon(mm)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      [['GSTR-1', C.g1], ['GSTR-3B', C.g3b], ['GSTR-2B', C.b2]].map(function (r) { return '<tr><th scope="row">' + r[0] + '</th>' + M.map(function (mm) { return '<td>' + tick(r[1], mm) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div><p class="soft">' + esc(books ? t('g9.books', { s: RES.D.sales.length, p: RES.D.purch.length }) : t('g9.nobooks')) + '</p>';
  }
  function why(x) { var k = 'g9.w.' + x.why, s = t(k, { v: typeof x.v === 'number' ? m(x.v) : x.v }); if (s === k) { var k3 = 'g3f.w.' + x.why, s3 = t(k3, { v: typeof x.v === 'number' ? m(x.v) : x.v, p: '' }); return s3 === k3 ? x.why : s3; } return s; }
  function drawMsgs() {
    var mb = $('#g9-msgs'); if (!RES) { mb.innerHTML = ''; return; }
    var M = RES.msgs, c = { err: 0, warn: 0, info: 0 }; M.forEach(function (x) { c[x.lvl]++; });
    var tag = { err: t('g9.l.err'), warn: t('g9.l.warn'), info: t('g9.l.info') };
    mb.innerHTML = '<h3>' + esc(t('g9.check')) + '</h3>' + (M.length ? '<p class="g9-cnt"><b class="e">' + esc(t('g9.c.err', { n: c.err })) + '</b> · <b class="w">' + esc(t('g9.c.warn', { n: c.warn })) + '</b> · ' + esc(t('g9.c.info', { n: c.info })) + '</p><ul class="g9-m">' +
      M.slice(0, 200).map(function (x) { return '<li class="' + x.lvl + '"><b>' + esc(tag[x.lvl]) + '</b> ' + esc(x.src || '') + (x.txt ? ' · ' + esc(x.txt) : '') + ': ' + esc(why(x)) + '</li>'; }).join('') +
      (M.length > 200 ? '<li class="info">' + esc(t('g9.more', { n: M.length - 200 })) + '</li>' : '') + '</ul>' : '<p class="g9-ok">' + esc(t('g9.clean')) + '</p>');
  }
  var ROWS = {
    t4: [['4A', 'g9.r.4A'], ['4B', 'g9.r.4B'], ['4C', 'g9.r.4C'], ['4D', 'g9.r.4D'], ['4E', 'g9.r.4E'], ['4F', 'g9.r.4F'], ['4G', 'g9.r.4G'], ['4I', 'g9.r.4I'], ['4J', 'g9.r.4J'], ['4N', 'g9.r.4N']],
    t5: [['5A', 'g9.r.5A'], ['5B', 'g9.r.5B'], ['5C', 'g9.r.5C'], ['5D', 'g9.r.5D'], ['5E', 'g9.r.5E'], ['5F', 'g9.r.5F'], ['5H', 'g9.r.5H'], ['5I', 'g9.r.5I'], ['5M', 'g9.r.5M'], ['5N', 'g9.r.5N']],
    t6: [['6A', 'g9.r.6A'], ['6A1', 'g9.r.6A1'], ['6A2', 'g9.r.6A2'], ['6B', 'g9.r.6B'], ['6C', 'g9.r.6C'], ['6D', 'g9.r.6D'], ['6E', 'g9.r.6E'], ['6F', 'g9.r.6F'], ['6G', 'g9.r.6G'], ['6H', 'g9.r.6H'], ['6I', 'g9.r.6I'], ['6J', 'g9.r.6J']],
    t7: [['7E', 'g9.r.7E'], ['7H', 'g9.r.7H'], ['7I', 'g9.r.7I'], ['7J', 'g9.r.7J']],
    t8: [['8A', 'g9.r.8A'], ['8B', 'g9.r.8B'], ['8C', 'g9.r.8C'], ['8D', 'g9.r.8D'], ['8G', 'g9.r.8G'], ['8H', 'g9.r.8H'], ['8H1', 'g9.r.8H1'], ['8I', 'g9.r.8I']]
  };
  function srcT(id) { var Y = RES.Y; return id === 't4' || id === 't5' ? Y.T : Y[id]; }
  function table(id, cap, txv) {
    var S = srcT(id);
    return '<div class="tbl-wrap"><table class="g9-t"><caption>' + esc(cap) + '</caption><thead><tr><th>' + esc(t('g9.tbl')) + '</th><th>' + esc(t('g9.part')) + '</th>' + (txv ? '<th class="n">' + esc(t('g9.txv')) + '</th>' : '') + (id === 't5' ? '' : H4.map(function (h) { return '<th class="n">' + HN[h] + '</th>'; }).join('')) + '</tr></thead><tbody>' +
      ROWS[id].map(function (r) { var o = S[r[0]] || {}, tot = /N$|M$|I$|J$|A2$|D$/.test(r[0]) && r[0] !== '4D'; return '<tr' + (tot ? ' class="tot"' : '') + '><td>' + r[0] + '</td><td>' + esc(t(r[1])) + '</td>' + (txv ? '<td class="n">' + m(o.txv || 0) + '</td>' : '') + (id === 't5' ? '' : H4.map(function (h) { return '<td class="n">' + m(o[h] || 0) + '</td>'; }).join('')) + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function t9() {
    var Y = RES.Y;
    return '<div class="tbl-wrap"><table class="g9-t"><caption>' + esc(t('g9.cap9')) + '</caption><thead><tr><th></th><th class="n">' + esc(t('g9.c9.pay')) + '</th><th class="n">' + esc(t('g9.c9.cash')) + '</th><th class="n">IGST ' + esc(t('g9.c9.cr')) + '</th><th class="n">CGST ' + esc(t('g9.c9.cr')) + '</th><th class="n">SGST ' + esc(t('g9.c9.cr')) + '</th><th class="n">Cess ' + esc(t('g9.c9.cr')) + '</th></tr></thead><tbody>' +
      H4.map(function (h) { var u = Y.use[h] || {}; return '<tr><td>' + HN[h] + '</td><td class="n">' + m(Y.L[h]) + '</td><td class="n">' + m(Y.left[h]) + '</td><td class="n">' + m(u.igst || 0) + '</td><td class="n">' + m(u.cgst || 0) + '</td><td class="n">' + m(u.sgst || 0) + '</td><td class="n">' + m(u.cess || 0) + '</td></tr>'; }).join('') +
      H4.map(function (h) { return '<tr><td>' + HN[h] + ' ' + esc(t('g9.c9.rcm')) + '</td><td class="n">' + m(Y.rcm[h]) + '</td><td class="n">' + m(Y.rcm[h]) + '</td><td></td><td></td><td></td><td></td></tr>'; }).join('') +
      '<tr><td>' + esc(t('g9.c9.int')) + '</td><td class="n">' + m(H4.reduce(function (a, h) { return a + Y.int[h]; }, 0)) + '</td><td class="n">' + m(H4.reduce(function (a, h) { return a + Y.int[h]; }, 0)) + '</td><td></td><td></td><td></td><td></td></tr>' +
      '<tr><td>' + esc(t('g9.c9.fee')) + '</td><td class="n">' + m(Y.fee.cgst + Y.fee.sgst) + '</td><td class="n">' + m(Y.fee.cgst + Y.fee.sgst) + '</td><td></td><td></td><td></td><td></td></tr></tbody></table></div>';
  }
  function t17() {
    var H = RES.Y.H17; if (!H.length) return '<p class="soft">' + esc(t('g9.no17')) + '</p>';
    return '<div class="tbl-wrap"><table class="g9-t"><caption>' + esc(t('g9.cap17')) + '</caption><thead><tr><th>HSN</th><th>UQC</th><th class="n">' + esc(t('g9.qty')) + '</th><th class="n">' + esc(t('g9.rate')) + '</th><th class="n">' + esc(t('g9.txv')) + '</th>' + H4.map(function (h) { return '<th class="n">' + HN[h] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      H.map(function (h) { return '<tr><td>' + esc(h.hsn) + '</td><td>' + esc(h.uqc) + '</td><td class="n">' + h.qty + '</td><td class="n">' + h.g + '%</td><td class="n">' + m(h.txv) + '</td>' + H4.map(function (k) { return '<td class="n">' + m(h[k]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function drawOut() {
    var o = $('#g9-out'); if (!RES || (!Object.keys(RES.D.g3b).length && !Object.keys(RES.D.g1).length && !RES.D.sales.length)) { o.innerHTML = ''; return; }
    var Y = RES.Y, R = RES.R, src = Y.src4 === 'g1' ? t('g9.src.g1') : Y.src4 === 'books' ? t('g9.src.books') : '';
    var h = '<h2 id="g9-res">' + esc(t('g9.res', { y: fyLab(Y.fy), g: own() || '' })) + '</h2>' +
      '<div class="row g9-row"><button type="button" class="btn pri" data-g="xls" data-ic="xls">' + esc(t('g9.xls')) + '</button><button type="button" class="btn" data-g="tool" data-ic="xls">' + esc(t('g9.tool')) + '</button><button type="button" class="btn sm" data-g="toolown">' + esc(t('g9.toolown')) + '</button><button type="button" class="btn" data-g="print">' + esc(t('g9.print')) + '</button></div>' +
      '<p class="soft">' + esc(t('g9.toolh')) + '</p>' +
      (src ? '<p class="soft">' + esc(src) + '</p>' : '') +
      table('t4', t('g9.cap4'), true) + table('t5', t('g9.cap5'), true) + table('t6', t('g9.cap6'), false) + '<p class="soft">' + esc(t('g9.note6')) + '</p>' +
      table('t7', t('g9.cap7'), false) + table('t8', t('g9.cap8'), false) + t9() + '<p class="soft">' + esc(t('g9.note9')) + '</p>' + t17() +
      '<p class="soft">' + esc(t('g9.left')) + '</p>';
    h += '<h2 id="g9-9c">' + esc(t('g9.h9c')) + '</h2><p class="soft">' + esc(t('g9.i9c')) + '</p>';
    if (!R.has && !R.hasP) h += '<p class="g9-cnt">' + esc(t('g9.need9c')) + '</p>';
    else {
      var rr = function (a, b, c) { return '<tr' + (c ? ' class="tot"' : '') + '><td>' + esc(a) + '</td><td class="n">' + m(b) + '</td></tr>'; };
      if (R.t5) h += '<div class="tbl-wrap"><table class="g9-t g9-2"><caption>' + esc(t('g9.c9c5')) + '</caption><tbody>' + rr(t('g9.b5'), R.t5.books) + rr(t('g9.r5'), R.t5.ret) + rr(t('g9.unrec'), r2(R.t5.books - R.t5.ret), 1) + '</tbody></table></div>';
      if (R.t7) h += '<div class="tbl-wrap"><table class="g9-t g9-2"><caption>' + esc(t('g9.c9c7')) + '</caption><tbody>' + rr('7A ' + t('g9.7a'), R.t7.a) + rr('7B ' + t('g9.7b'), R.t7.b) + rr('7C ' + t('g9.7c'), R.t7.c) + rr('7D ' + t('g9.7d'), R.t7.d) + rr('7E ' + t('g9.7e'), R.t7.e) + rr('7F ' + t('g9.7f'), R.t7.f) + rr('7G ' + t('g9.unrec'), r2(R.t7.e - R.t7.f), 1) + '</tbody></table></div>';
      if (R.t9) h += '<div class="tbl-wrap"><table class="g9-t"><caption>' + esc(t('g9.c9c9')) + '</caption><thead><tr><th class="n">' + esc(t('g9.rate')) + '</th><th class="n">' + esc(t('g9.txv')) + '</th>' + H4.map(function (k) { return '<th class="n">' + HN[k] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        R.t9.map(function (x) { return '<tr><td class="n">' + x.rate + '%</td><td class="n">' + m(x.txv) + '</td>' + H4.map(function (k) { return '<td class="n">' + m(x[k]) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '<tr class="tot"><td colspan="2">' + esc(t('g9.9p')) + '</td>' + H4.map(function (k) { return '<td class="n">' + m(Y.L[k]) + '</td>'; }).join('') + '</tr></tbody></table></div>';
      if (R.t12) h += '<div class="tbl-wrap"><table class="g9-t g9-2"><caption>' + esc(t('g9.c9c12')) + '</caption><tbody>' + rr('12A ' + t('g9.12a'), R.t12.a) + rr('12B ' + t('g9.12b'), R.t12.b) + rr('12C ' + t('g9.12c'), R.t12.c) + rr('12D ' + t('g9.12d'), R.t12.d) + rr('12E ' + t('g9.12e'), R.t12.e) + rr('12F ' + t('g9.unrec'), R.t12.f, 1) + '</tbody></table></div>';
      h += '<h3>' + esc(t('g9.diffs', { n: R.diffs.length })) + '</h3>' + (R.diffs.length ? '<div class="row g9-row"><label>' + esc(t('g9.show')) + ' <select id="g9-dfil"><option value="">' + esc(t('g9.all')) + '</option><option value="bill">' + esc(t('g9.f.bill')) + '</option><option value="m">' + esc(t('g9.f.m')) + '</option><option value="9c">' + esc(t('g9.f.9c')) + '</option></select></label><button type="button" class="btn sm" data-g="csv">' + esc(t('g9.csv')) + '</button></div><div id="g9-dl"></div>' : '<p class="g9-ok">' + esc(t('g9.nodiff')) + '</p>');
    }
    h += '<div class="callout">' + esc(t('g9.callout')) + '</div>';
    o.innerHTML = h; if (NS.btnIcons) NS.btnIcons(o);
    drawDiffs();
  }
  function dWhat(d) { var k = 'g9.d.' + d.what, s = t(k); return s === k ? d.what : s; }
  function dArea(d) { var k = 'g9.a.' + d.area.replace(/\s/g, ''), s = t(k); return s === k ? d.area : s; }
  function drawDiffs() {
    var b = $('#g9-dl'); if (!b || !RES) return;
    var f = ($('#g9-dfil') || {}).value || '', L = RES.R.diffs.filter(function (d) { return !f || (f === 'bill' ? d.area === 'bill' : f === '9c' ? /^9C/.test(d.area) : d.area !== 'bill' && !/^9C/.test(d.area)); });
    b.innerHTML = '<div class="tbl-wrap"><table class="g9-t"><thead><tr><th></th><th>' + esc(t('g9.dh.area')) + '</th><th>' + esc(t('g9.dh.m')) + '</th><th>' + esc(t('g9.dh.what')) + '</th><th class="n">' + esc(t('g9.dh.books')) + '</th><th class="n">' + esc(t('g9.dh.ret')) + '</th><th class="n">' + esc(t('g9.dh.diff')) + '</th></tr></thead><tbody>' +
      L.slice(0, 300).map(function (d) { return '<tr class="' + d.lvl + '"><td>' + esc(t('g9.l.' + d.lvl)) + '</td><td>' + esc(dArea(d)) + '</td><td>' + esc(d.m ? mon(d.m) : t('g9.year')) + '</td><td>' + esc(dWhat(d)) + (d.txt ? '<br><small>' + esc(d.txt) + '</small>' : '') + '</td><td class="n">' + m(d.books) + '</td><td class="n">' + m(d.ret) + '</td><td class="n">' + m(d.diff) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' + (L.length > 300 ? '<p class="soft">' + esc(t('g9.more', { n: L.length - 300 })) + '</p>' : '');
  }

  /* ---------- downloads ---------- */
  function save(blob, name) { var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
  function csvRows() {
    var rows = [['Level', 'Area', 'Month', 'What', 'Party / GSTIN / number', 'Books', 'Returns', 'Difference']];
    RES.R.diffs.forEach(function (d) { rows.push([t('g9.l.' + d.lvl), dArea(d), d.m || t('g9.year'), dWhat(d), d.txt || '', d.books, d.ret, d.diff]); });
    RES.msgs.forEach(function (x) { rows.push([t('g9.l.' + x.lvl), x.src || '', '', why(x), x.txt || '', '', '', '']); });
    return rows;
  }
  function csv() {
    var s = '﻿' + csvRows().map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    save(new Blob([s], { type: 'text/csv' }), 'GSTR-9 ' + fyLab(fy()) + ' - differences.csv');
  }
  function excel() {
    if (!RES) return;
    NS.loadJs(XLJS, '').then(function () {
      var X = window.XLSX, wb = X.utils.book_new(), Y = RES.Y, R = RES.R;
      var sheet = function (name, rows) { X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), name.slice(0, 31)); };
      var five = function (id) { var S = srcT(id); return [['Table', 'Details', 'Taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess']].concat(ROWS[id].map(function (r) { var o = S[r[0]] || {}; return [r[0], t(r[1]), o.txv || 0].concat(H4.map(function (h) { return o[h] || 0; })); })); };
      sheet('About', [['GSTR-9 working from your files (NSBiz, gstr3b.niveshsahayak.in)'], ['GSTIN', own()], ['Financial year', fyLab(Y.fy)], ['Made on', NS.today()], [t('g9.toolh')], [t('g9.left')], ['Designed & Developed by: Nivesh Sahayak (https://www.niveshsahayak.in/)']]);
      sheet('Table 4', five('t4')); sheet('Table 5', five('t5')); sheet('Table 6', five('t6')); sheet('Table 7', five('t7')); sheet('Table 8', five('t8'));
      sheet('Table 9', [['Tax', 'Tax payable', 'Paid in cash', 'Paid with IGST credit', 'Paid with CGST credit', 'Paid with SGST credit', 'Paid with cess credit']].concat(H4.map(function (h) { var u = Y.use[h] || {}; return [HN[h], Y.L[h], Y.left[h], u.igst || 0, u.cgst || 0, u.sgst || 0, u.cess || 0]; }), H4.map(function (h) { return [HN[h] + ' reverse charge', Y.rcm[h], Y.rcm[h], 0, 0, 0, 0]; })));
      sheet('Table 17 HSN', [['HSN', 'Description', 'UQC', 'Quantity', 'Rate %', 'Taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess']].concat(Y.H17.map(function (h) { return [h.hsn, h.desc, h.uqc, h.qty, h.g, h.txv, h.igst, h.cgst, h.sgst, h.cess]; })));
      sheet('Months', [['Month', 'GSTR-1 taxable value', 'GSTR-1 tax', 'GSTR-3B 3.1(a)+(b) value', 'GSTR-3B tax']].concat(Y.gap13.map(function (g) { return [g.m, g.g1 ? g.g1.txv : '', g.g1 ? G.tax(g.g1) : '', g.g3b ? g.g3b.txv : '', g.g3b ? G.tax(g.g3b) : '']; })));
      var c = [['GSTR-9C (books against the annual return)', 'Amount']];
      if (R.t5) c.push(['5 Turnover as per books', R.t5.books], ['5 Turnover as per annual return', R.t5.ret], ['5 Unreconciled', r2(R.t5.books - R.t5.ret)]);
      if (R.t7) c.push(['7A Turnover as per books', R.t7.a], ['7B Exempt, nil rated, non-GST', R.t7.b], ['7C Zero rated without tax', R.t7.c], ['7D Reverse charge (buyer pays)', R.t7.d], ['7E Taxable turnover (books)', R.t7.e], ['7F Taxable turnover (annual return)', R.t7.f], ['7G Unreconciled', r2(R.t7.e - R.t7.f)]);
      if (R.t12) c.push(['12A ITC as per books', R.t12.a], ['12B ITC of earlier years claimed this year (6A1)', R.t12.b], ['12C ITC of this year to be claimed later (8C)', R.t12.c], ['12D ITC as per books (A+B-C)', R.t12.d], ['12E ITC claimed in the annual return', R.t12.e], ['12F Unreconciled', R.t12.f]);
      sheet('9C summary', c);
      sheet('Differences', csvRows());
      save(new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), (own() || 'GSTR-9') + '_GSTR9_' + fyLab(Y.fy) + ' working.xlsx');
    });
  }
  /* the department's GSTR-9 Offline Tool, filled by the same code as for bills saved in NSBiz (gstr3b.js fill9) */
  function tool(change) {
    var g = own(); if (!RES) return;
    if (!F.gstinOk(g)) { NS.toast(t('g9.needgstin'), 'bad'); $('#g9-gstin').focus(); return; }
    if (!NS.g3 || !NS.g3.fill9 || !NS.xlFill) { NS.toast(t('g9.notool'), 'bad'); return; }
    var Y = RES.Y, tp = null;
    NS.xlFill.template('gstr9', change).then(function (x) {
      tp = x; if (!tp) return;
      NS.toast(t('g9.filling', { f: tp.file.name }));
      return NS.xlFill.open(tp.file).then(function (bk) { return NS.g3.fill9(bk, Y.fy, Y, g).then(function () {
        NS.xlFill.good('gstr9', tp);
        var nm = g + '_GSTR9_' + fyLab(Y.fy) + ' NSBiz.xlsm';
        return bk.save(nm).then(function (bl) { save(bl, nm); NS.toast(t('g9.filled', { f: nm })); });
      }); });
    }).catch(function (e) {
      var w = e && e.message; if (/^(notutil|nosheet|notxl)$/.test(w) && tp) NS.xlFill.bad('gstr9', tp);
      NS.toast(/^(notutil|nosheet|notxl)$/.test(w) ? t('g9.nottool') : t('g9.toolerr', { e: w || e }), 'bad');
    });
  }

  /* ---------- Columns of a register (same remembered layouts as the GSTR-3B panel) ---------- */
  var SHOWF = ['no', 'date', 'party', 'gstin', 'pos', 'txv', 'rate', 'igst', 'cgst', 'sgst', 'cess', 'taxtot', 'value', 'dkind', 'cat', 'rcm', 'itc'];
  function drawCols() {
    var cb = $('#g9-cols'); if (!COLS || !FL[COLS.i] || !FL[COLS.i].sheets) { cb.innerHTML = ''; return; }
    var f = FL[COLS.i], sh = f.sheets[COLS.sheet] || f.sheets[0], L = (f.force && f.force[sh.name]) || F.layout(sh.rows || [], lays()) || { row: 0, map: {} };
    COLS.row = COLS.row == null ? L.row : COLS.row;
    var heads = (sh.rows[COLS.row] || []).map(function (h, i) { return [i, String(h == null ? '' : h) || ('#' + (i + 1))]; });
    cb.innerHTML = '<div class="g9-colbox"><h3>' + esc(t('g9.colsh', { f: f.name })) + '</h3>' +
      (f.sheets.length > 1 ? '<label>' + esc(t('g9.sheet')) + ' <select id="g9-csheet">' + f.sheets.map(function (s, i) { return '<option value="' + i + '"' + (i === COLS.sheet ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></label> ' : '') +
      '<label>' + esc(t('g9.hrow')) + ' <input id="g9-crow" type="number" min="1" value="' + (COLS.row + 1) + '" style="width:5em"></label>' +
      '<div class="g9-cgrid">' + SHOWF.map(function (k) { var cur = L.map[k]; return '<label><span>' + esc(t('g3f.f.' + k)) + '</span><select data-col="' + k + '"><option value="">—</option>' + heads.map(function (h) { return '<option value="' + h[0] + '"' + (cur === h[0] ? ' selected' : '') + '>' + esc(h[1].slice(0, 40)) + '</option>'; }).join('') + '</select></label>'; }).join('') +
      '</div><p class="row"><button type="button" class="btn pri" data-g="colsok">' + esc(t('g9.colsok')) + '</button><button type="button" class="btn" data-g="colsno">' + esc(t('g9.colsno')) + '</button></p></div>';
    var s1 = $('#g9-csheet'); if (s1) s1.onchange = function () { COLS.sheet = +s1.value; COLS.row = null; drawCols(); };
    $('#g9-crow').onchange = function () { COLS.row = Math.max(0, (+$('#g9-crow').value || 1) - 1); drawCols(); };
  }
  function applyCols() {
    var f = FL[COLS.i], sh = f.sheets[COLS.sheet] || f.sheets[0], map = {};
    $$('[data-col]', root).forEach(function (s) { if (s.value !== '') map[s.dataset.col] = +s.value; });
    if (!('date' in map) || !('txv' in map || 'value' in map || 'igst' in map || 'cgst' in map || 'taxtot' in map)) { NS.toast(t('g9.colsneed'), 'bad'); return; }
    var L = { row: COLS.row, map: map, sig: F.sig((sh.rows[COLS.row] || []).map(String)) };
    f.force = f.force || {}; f.force[sh.name] = L;
    var all = lays(); all[L.sig] = { row: L.row, map: map }; ls('ns-g3f-lay', all);
    COLS = null; run(); NS.toast(t('g9.colsdone'));
  }

  var CSS = '#g9{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:16px;margin:0 0 18px} #g9 h2{margin:0 0 4px;font-size:1.2rem} #g9 h2#g9-res,#g9 h2#g9-9c{margin-top:22px} #g9 h3{font-size:1rem;margin:14px 0 6px} .g9-steps{margin:8px 0 12px;padding-left:22px} .g9-set{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:12px;margin:10px 0}.g9-set .f{display:flex;flex-direction:column;gap:4px;min-width:0}.g9-set input,.g9-set select{width:100%;box-sizing:border-box} .g9-drop{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;border:2px dashed var(--line);border-radius:var(--r);padding:20px 12px;cursor:pointer;background:var(--surface2)} .g9-drop.on,.g9-drop:focus-visible{border-color:var(--accent);outline:none}.g9-drop input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none} .g9-row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;align-items:center} .g9-typed{margin:8px 0}.g9-typed summary{cursor:pointer;font-weight:600}.g9-lt{margin:10px 0 4px;font-weight:600;font-size:.9rem} .g9-in{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px}.g9-in label{display:flex;flex-direction:column;gap:2px;font-size:.78rem;min-width:0}.g9-in input{width:100%;box-sizing:border-box;text-align:right} .g9-list{list-style:none;margin:0;padding:0}.g9-list li{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--line)} .g9-n{flex:1 1 220px;min-width:0;overflow-wrap:anywhere}.g9-list select{width:auto;max-width:100%;flex:0 1 220px}.g9-list .soft{flex:1 1 160px} .g9-t{width:100%;border-collapse:collapse;font-size:.86rem;margin:6px 0 12px;font-variant-numeric:tabular-nums}.g9-t caption{text-align:left;font-weight:700;padding:4px 0}.g9-t th,.g9-t td{border-bottom:1px solid var(--line);padding:5px 6px;text-align:left;vertical-align:top}.g9-t .n{text-align:right;white-space:nowrap}.g9-t tr.tot td{font-weight:700} .g9-t td:nth-child(2){min-width:11em} .g9-t tr.err td:first-child{color:var(--bad,#b42318);font-weight:700}.g9-t tr.warn td:first-child{color:var(--warn,#b54708);font-weight:700} .g9-cov td,.g9-cov th{text-align:center}.g9-cov th[scope=row]{text-align:left}.g9-cov .no{color:var(--bad,#b42318)}.g9-cov small{display:block;font-size:.7rem} .g9-2{max-width:640px} .g9-cnt .e{color:var(--bad,#b42318)}.g9-cnt .w{color:var(--warn,#b54708)} .g9-m{margin:6px 0 0;padding-left:20px;max-height:300px;overflow:auto;font-size:.88rem}.g9-m li{margin:3px 0;overflow-wrap:anywhere}.g9-m li.err b{color:var(--bad,#b42318)}.g9-m li.warn b{color:var(--warn,#b54708)}.g9-ok{color:var(--good,#067647);font-weight:600} .g9-colbox{border:1px solid var(--line);border-radius:10px;padding:12px;margin:10px 0}.g9-cgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px,100%),1fr));gap:8px;margin:8px 0}.g9-cgrid label{display:flex;flex-direction:column;gap:2px;font-size:.82rem;min-width:0}.g9-cgrid select{width:100%} #g9 .tbl-wrap{max-width:100%;overflow-x:auto} @media print{.g9-drop,.g9-row,.g9-typed,.g9-list select,.g9-list button,#g9-cols{display:none!important}}';
  function start() {
    if (!document.getElementById('g9-css')) { var st = document.createElement('style'); st.id = 'g9-css'; st.textContent = CSS; document.head.appendChild(st); }
    panel(); loadTyped();
    document.addEventListener('ns-lang', function () { var keep = { fy: $('#g9-fy').value, g: own() }; panel(); $('#g9-fy').value = keep.fy; $('#g9-gstin').value = keep.g; loadTyped(); draw(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
