/* NSG9: GSTR-9 (annual return) and a GSTR-9C style books-vs-returns check from the files a business already has. Pure, no screen:
   g9files.js draws it, Node tests use it (scripts/test_g9core.js). Nothing here sends anything anywhere: every file stays in the browser.

   Files for one financial year (April to March), any mix:
   - GSTR-1 of each month or quarter: the portal JSON (read by NSG3F.gstr1Json of engine/g3core.js) or the GST Returns Offline Tool
     workbook (NSG3F.gstr1Sheets). The HSN summary (Table 12, "hsn" / "hsn_b2b" / "hsn_b2c") is read here for GSTR-9 Table 17.
   - GSTR-3B of each month or quarter: the JSON the GSTR-3B Offline Utility / the portal use (sup_details, itc_elg, inward_sup, intr_ltfee;
     the same field names gstr3b.js portalJson() writes). read3b() turns it into the boxes of gstr3b.js (zero()).
   - GSTR-2B of each month (JSON or Excel), read by NSG2.read2b / read2bSheets of engine/g2core.js.
   - Books: the sales and purchase registers (Tally, Busy, Marg, Excel, CSV) through NSG3F.register, or a Tally Day Book XML (NSG3F.tally).

   year(D, opts) -> Y in the shape fill9() of gstr3b.js takes (so the department's GSTR-9 Offline Tool is filled by the same code as for
   bills saved in NSBiz) + the tables to show (t4, t5, t6, t7, t8, t9, H17) + the months found + messages.
   recon(Y, D, opts) -> the GSTR-9C style comparison of books with the returns: Table 5 (turnover), 7 (taxable turnover), 9 (tax by rate),
   12 (ITC), a month-by-month list and a bill-by-bill list (in books not in GSTR-1, in GSTR-1 not in books, amounts differ).

   Rules (read 28 Nov 2026):
   - GST portal FAQ "About Form GSTR-9" (tutorial.gst.gov.in/userguide/returns/FAQs_gstr9.htm): Tables 4 and 5 auto-filled from GSTR-1 /
     GSTR-1A and GSTR-3B; 6A = sum of GSTR-3B Table 4A (not editable); 6G ISD; Table 8A from GSTR-2B from FY 2023-24 (domestic supplies,
     not reverse charge, not imports); Table 9 from GSTR-3B; due by 31 December after the year unless extended by notification.
   - GSTN "Consolidated FAQ on GSTR 9/9C for FY 2024-25" (17 Dec 2025, tutorial.gst.gov.in/downloads/news/combined_faq_on_gstr_9_and_9c_17122025.pdf):
     6A1 = ITC of the previous year claimed in this year (other than re-claims under rule 37 / 37A), 6A2 = 6A - 6A1 is split over 6B to 6H;
     8H1 = IGST on imports of this year claimed next year; Table 9 tax payable = the positive net liability of GSTR-3B Table 6.1;
     GSTR-9C Table 12B = 6A1, 12E = ITC claimed in the annual return, 12F = unreconciled, reasons in Table 13.
   - GSTR-9 user manual (tutorial.gst.gov.in/userguide/returns/Manual_gstr9.htm): Table 17 HSN 4 digits allowed up to Rs 5 crore turnover,
     6 or 8 digits above.
   What the files cannot tell is left for the person, with a note: 6A1, 8C, 8H1 (next year's claims), 4F/4L amendments, 6B split into
   inputs / capital goods / input services (all of 3B 4A(5) goes to inputs), 6K-6M transition credit, Tables 10 to 16 and 18.
   Designed & Developed by: Nivesh Sahayak (https://www.niveshsahayak.in/) */
(function (G) {
  'use strict';
  function tryReq(p) { try { return typeof require === 'function' ? require(p) : null; } catch (e) { return null; } }
  function F3() { return G.NSG3F || tryReq('./g3core.js'); }
  function G2() { return G.NSG2 || tryReq('./g2core.js'); }
  function t(s) { return String(s == null ? '' : s).trim(); }
  function r2(n) { return Math.round((+n + Number.EPSILON) * 100) / 100; }
  function num(v) { if (typeof v === 'number') return isFinite(v) ? v : 0; var s = t(v), neg = /^\(.*\)$/.test(s) || /^-/.test(s), m = s.replace(/,/g, '').match(/\d+(\.\d+)?|\.\d+/), n = m ? parseFloat(m[0]) : 0; return neg ? -n : n; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function g15(g) { return t(g).toUpperCase().replace(/\s+/g, ''); }
  function nk(no) { return String(no || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, ''); }
  var H4 = ['igst', 'cgst', 'sgst', 'cess'];
  function z4() { return { igst: 0, cgst: 0, sgst: 0, cess: 0 }; }
  function z5() { return { txv: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 }; }
  function add5(o, x, sg) { sg = sg == null ? 1 : sg; o.txv = r2(o.txv + sg * num(x.txv)); H4.forEach(function (h) { o[h] = r2(o[h] + sg * num(x[h])); }); return o; }
  function sum5(list) { return list.reduce(function (a, b) { return add5(a, b); }, z5()); }
  function tax(o) { return r2(num(o.igst) + num(o.cgst) + num(o.sgst) + num(o.cess)); }

  /* the months of a financial year: fy 2025 -> '2025-04' .. '2026-03' */
  function months(fy) { var a = []; for (var k = 0; k < 12; k++) { var m = 4 + k, y = m > 12 ? fy + 1 : fy; a.push(y + '-' + pad(m > 12 ? m - 12 : m)); } return a; }
  function fyOf(ym) { var y = +String(ym).slice(0, 4), m = +String(ym).slice(5, 7); return m >= 4 ? y : y - 1; }
  /* MMYYYY (portal) -> YYYY-MM */
  function ym(p) { p = t(p); var m = p.match(/^(\d{2})(\d{4})$/); return m ? m[2] + '-' + m[1] : /^\d{4}-\d{2}/.test(p) ? p.slice(0, 7) : ''; }
  function qOf(m) { var mm = +m.slice(5, 7), end = mm <= 3 ? 3 : mm <= 6 ? 6 : mm <= 9 ? 9 : 12; return m.slice(0, 4) + '-' + pad(end); }

  /* ---------- what a file holds ---------- */
  function kindOf(f) {
    if (f.json) {
      var s = JSON.stringify(f.json).slice(0, 6000);
      if (/"sup_details"|"itc_elg"|"osup_det"/.test(s)) return 'g3b';
      if (/"docdata"|"itcsumm"|"rtnprd"|"itcavl"/.test(s)) return '2b';
      if (/"b2cs"|"b2cl"|"b2b"|"cdnr"|"hsn"|"\bfp\b"|"fp"/.test(s)) return 'g1';
      return 'skip';
    }
    if (f.texts) return 'tally';
    var names = (f.sheets || []).map(function (x) { return String(x.name).toLowerCase().replace(/\s/g, ''); });
    if (names.some(function (n) { return /^(b2b,sez,de|b2cs|b2cl|exemp|cdnur)$/.test(n); })) return 'g1';
    var top = (f.sheets || []).map(function (x) { return (x.rows || []).slice(0, 8).map(function (r) { return (r || []).join(' '); }).join(' '); }).join(' ').toLowerCase();
    if (/gstr-?2b/.test(top) || names.indexOf('b2b') >= 0 && /gstin of (the )?supplier/.test(top) && /itc avail/.test(top)) return '2b';
    var w = (f.name + ' ' + names.join(' ') + ' ' + top).toLowerCase();
    return /purchase|supplier|vendor|inward|creditor/.test(w) && !/sales? register|customer|buyer/.test(w) ? 'preg' : 'sreg';
  }

  /* ---------- GSTR-3B JSON -> the boxes of gstr3b.js ---------- */
  function read3b(j) {
    var F = F3(), A = F ? F.zero() : {}, out = { gstin: g15(j && j.gstin), period: t(j && (j.ret_period || j.rtnprd || j.fp)), A: A };
    var put5 = function (box, o) { o = o || {}; if (!A[box]) return; if ('txv' in A[box]) A[box].txv = r2(num(o.txval)); [['igst', 'iamt'], ['cgst', 'camt'], ['sgst', 'samt'], ['cess', 'csamt']].forEach(function (p) { if (p[0] in A[box]) A[box][p[0]] = r2(num(o[p[1]])); }); };
    var sd = (j && j.sup_details) || {};
    put5('a', sd.osup_det); put5('b', sd.osup_zero); put5('c', sd.osup_nil_exmp); put5('d', sd.isup_rev); put5('e', sd.osup_nongst);
    var ie = (j && j.itc_elg) || {}, BYTY = { IMPG: 'i1', IMPS: 'i2', ISRC: 'i3', ISD: 'i4', OTH: 'i5' };
    (ie.itc_avl || []).forEach(function (x) { var b = BYTY[t(x.ty).toUpperCase()]; if (b) put5(b, x); });
    (ie.itc_rev || []).forEach(function (x) { var b = t(x.ty).toUpperCase() === 'RUL' ? 'r1' : 'r2'; put5(b, x); });
    (ie.itc_inelg || []).forEach(function (x) { var b = t(x.ty).toUpperCase() === 'RUL' ? 'd1' : 'd2'; put5(b, x); });
    ((j && j.inward_sup && j.inward_sup.isup_details) || []).forEach(function (x) { var b = /NON/i.test(t(x.ty)) ? 'x2' : 'x1'; if (A[b]) { A[b].inter = r2(num(x.inter)); A[b].intra = r2(num(x.intra)); } });
    var il = (j && j.intr_ltfee) || {};
    put5('int', il.intr_details); if (il.ltfee_details && A.fee) { A.fee.cgst = r2(num(il.ltfee_details.camt)); A.fee.sgst = r2(num(il.ltfee_details.samt)); }
    out.s32 = (((j && j.inter_sup) || {}).unreg_details || []).map(function (z) { return { pos: t(z.pos), txv: num(z.txval), igst: num(z.iamt) }; });
    return out;
  }

  /* ---------- set-off: section 49(5) and Rule 88A, the same order as setoff() in gstr3b.js (kept in step with it) ---------- */
  function setoff(v) {
    var L = { igst: v.a.igst + v.b.igst, cgst: v.a.cgst, sgst: v.a.sgst, cess: v.a.cess + v.b.cess }, C = {};
    H4.forEach(function (h) { C[h] = r2(num(v.cf[h]) + ['i1', 'i2', 'i3', 'i4', 'i5'].reduce(function (a, b) { return a + num(v[b][h]); }, 0) - num(v.r1[h]) - num(v.r2[h])); });
    var use = { igst: { igst: 0, cgst: 0, sgst: 0 }, cgst: { igst: 0, cgst: 0 }, sgst: { igst: 0, sgst: 0 }, cess: { cess: 0 } }, left = Object.assign({}, L), cr = Object.assign({}, C);
    function take(from, against, amt) { amt = r2(Math.max(0, Math.min(amt, cr[from], left[against]))); cr[from] = r2(cr[from] - amt); left[against] = r2(left[against] - amt); use[against][from] = r2((use[against][from] || 0) + amt); }
    take('igst', 'igst', left.igst);
    var needC = Math.max(0, left.cgst - Math.max(0, cr.cgst)), needS = Math.max(0, left.sgst - Math.max(0, cr.sgst));
    take('igst', 'cgst', needC); take('igst', 'sgst', needS); take('igst', 'cgst', left.cgst); take('igst', 'sgst', left.sgst);
    take('cgst', 'cgst', left.cgst); take('cgst', 'igst', left.igst);
    take('sgst', 'sgst', left.sgst); take('sgst', 'igst', left.igst);
    take('cess', 'cess', left.cess);
    var rcm = { igst: num(v.d.igst), cgst: num(v.d.cgst), sgst: num(v.d.sgst), cess: num(v.d.cess) };
    return { L: L, C: C, use: use, left: left, rcm: rcm, cf: cr };
  }

  /* ---------- GSTR-1 HSN summary (Table 12) for GSTR-9 Table 17 ---------- */
  function hsnOf(j) {
    var list = [];
    [['hsn', 'data'], ['hsn_b2b'], ['hsn_b2c']].forEach(function (p) {
      var x = j && j[p[0]]; if (!x) return; if (p[1] && x[p[1]]) x = x[p[1]];
      (Array.isArray(x) ? x : (x.data || [])).forEach(function (h) {
        list.push({ hsn: t(h.hsn_sc || h.hsn), desc: t(h.desc || h.user_desc), uqc: t(h.uqc), qty: num(h.qty), txv: num(h.txval), igst: num(h.iamt), cgst: num(h.camt), sgst: num(h.samt), cess: num(h.csamt), g: num(h.rt) });
      });
    });
    return list;
  }
  /* GSTR-1 nil / exempt / non-GST, kept apart (g3core joins nil and exempt) */
  function nilOf(j) {
    var o = { nil: 0, exm: 0, ngst: 0 }, x = j && j.nil && (j.nil.inv || j.nil);
    (Array.isArray(x) ? x : []).forEach(function (n) { o.nil = r2(o.nil + num(n.nil_amt)); o.exm = r2(o.exm + num(n.expt_amt)); o.ngst = r2(o.ngst + num(n.ngsup_amt)); });
    return o;
  }

  /* ---------- reading every file of the year ----------
     files: [{ name, kind, json | sheets | texts }], opts { fy, own, layouts } -> D for year() / recon() */
  function collect(files, opts) {
    opts = opts || {};
    var F = F3(), B2 = G2(), own = g15(opts.own), D = { own: own, fy: opts.fy, g1: {}, g3b: {}, b2: {}, sales: [], purch: [], hsn: [], nil1: {}, msgs: [], amend1: 0, files: [] };
    var msg = function (lvl, src, why, v) { D.msgs.push({ lvl: lvl, src: src, why: why, v: v == null ? '' : v }); };
    var gst = function (g, src) { g = g15(g); if (!g) return; if (!own) own = D.own = g; else if (g !== own) msg('err', src, 'gstin', g); };
    var fyMonths = opts.fy ? months(opts.fy) : null, inFy = function (m) { return !fyMonths || fyMonths.indexOf(m) >= 0; };
    (files || []).forEach(function (f) {
      var info = { name: f.name, kind: f.kind, n: 0, period: '' }; D.files.push(info);
      if (f.bad) { msg('err', f.name, 'read', f.bad); return; }
      if (f.kind === 'skip') return;
      if (f.kind === 'g1') {
        var r = f.json ? F.gstr1Json(f.json) : F.gstr1Sheets(f.sheets, { own: own });
        gst(r.gstin, f.name);
        if (!f.json && !own && r.gstin) r = F.gstr1Sheets(f.sheets, { own: r.gstin });
        var p = ym(r.period) || (r.rows.filter(function (x) { return x.date; }).map(function (x) { return x.date.slice(0, 7); }).sort().pop() || '');
        info.period = p; info.n = r.rows.length;
        if (!p) { msg('err', f.name, 'noperiod'); return; }
        if (!inFy(p)) { msg('warn', f.name, 'notfy', p); return; }
        if (D.g1[p]) msg('warn', f.name, 'twice', p);
        D.g1[p] = r.rows; D.amend1 += r.amend || 0;
        if (f.json) { D.hsn = D.hsn.concat(hsnOf(f.json).map(function (h) { h.m = p; return h; })); D.nil1[p] = nilOf(f.json); }
        F.skips(r.skipped, 's').forEach(function (x) { D.msgs.push(x); });
      } else if (f.kind === 'g3b') {
        var b = read3b(f.json); gst(b.gstin, f.name);
        var p3 = ym(b.period); info.period = p3; info.n = 1;
        if (!p3) { msg('err', f.name, 'noperiod'); return; }
        if (!inFy(p3)) { msg('warn', f.name, 'notfy', p3); return; }
        if (D.g3b[p3]) msg('warn', f.name, 'twice', p3);
        D.g3b[p3] = b;
      } else if (f.kind === '2b') {
        if (!B2) { msg('err', f.name, 'no2breader'); return; }
        var x = f.json ? B2.read2b(f.json) : B2.read2bSheets(f.sheets); gst(x.gstin, f.name);
        var p2 = ym(x.period) || (x.rows.map(function (r0) { return r0.date.slice(0, 7); }).sort().pop() || '');
        info.period = p2; info.n = x.rows.length;
        if (!p2) { msg('err', f.name, 'noperiod'); return; }
        if (!inFy(p2)) { msg('warn', f.name, 'notfy', p2); return; }
        if (D.b2[p2]) msg('warn', f.name, 'twice', p2);
        D.b2[p2] = x.rows;
      } else if (f.kind === 'tally') {
        var tl = F.tally(f.texts, { own: own }); info.n = tl.rows.length + tl.purch.length;
        D.sales = D.sales.concat(tl.rows); D.purch = D.purch.concat(tl.purch);
        F.skips(tl.skipped, 's').forEach(function (y) { D.msgs.push(y); });
      } else {
        var side = f.kind === 'preg' ? 'p' : 's', rg = F.register(f.sheets, side, { own: own, layouts: opts.layouts, force: f.force });
        info.n = rg.rows.length; info.unknown = rg.unknown.length;
        if (side === 'p') D.purch = D.purch.concat(rg.rows); else D.sales = D.sales.concat(rg.rows);
        F.skips(rg.skipped, side).forEach(function (y) { D.msgs.push(y); });
        rg.unknown.forEach(function (u) { msg('err', f.name + ' · ' + u.name, 'unknown'); });
      }
    });
    if (D.amend1) msg('warn', 'GSTR-1', 'amend1', D.amend1);
    if (own && F && !F.gstinOk(own)) msg('err', 'GSTIN', 'mygstin', own);
    return D;
  }

  /* which months each return covers (a QRMP quarter file covers its three months) */
  function cover(map, fy) {
    var M = months(fy), ks = Object.keys(map), q = ks.length && ks.every(function (k) { return /-(03|06|09|12)$/.test(k); }) && ks.length <= 4, has = {};
    M.forEach(function (m) { has[m] = map[m] ? m : q && map[qOf(m)] ? qOf(m) : ''; });
    return { q: q, has: has, missing: M.filter(function (m) { return !has[m]; }) };
  }

  /* ---------- GSTR-9 tables ---------- */
  function outward(rows, nil1) {
    var T = {}; ['4A', '4B', '4C', '4D', '4E', '4F', '4I', '4J', '5A', '5B', '5C', '5D', '5E', '5F', '5H', '5I'].forEach(function (k) { T[k] = z5(); });
    (rows || []).forEach(function (o) {
      var sg = 1, cat = o.cat === 'nil0' ? 'nil' : o.cat, paid = tax(o) > 0, note = o.kind === 'cn' || o.kind === 'dn';
      if (cat === 'advadj') { add5(T['4F'], o, -1); return; }
      if (cat === 'adv') { add5(T['4F'], o, 1); return; }
      if (note) {
        var k = paid || cat === 'tax' && !o.rcm ? (o.kind === 'cn' ? '4I' : '4J') : (o.kind === 'cn' ? '5H' : '5I');
        add5(T[k], o, sg); return;
      }
      if (cat === 'exp') { add5(T[paid ? '4C' : '5A'], o); return; }
      if (cat === 'sez') { add5(T[paid ? '4D' : '5B'], o); return; }
      if (cat === 'de') { add5(T['4E'], o); return; }
      if (cat === 'nil' || cat === 'exm') { if (!nil1) add5(T[cat === 'exm' ? '5D' : '5E'], { txv: o.txv }); return; }
      if (cat === 'ngst') { if (!nil1) add5(T['5F'], { txv: o.txv }); return; }
      if (o.rcm) { add5(T['5C'], { txv: o.txv }); return; }   /* the buyer pays the tax (s.9(3)): Table 5C */
      add5(T[o.gstin ? '4B' : '4A'], o);
    });
    if (nil1) { T['5D'].txv = r2(T['5D'].txv + nil1.exm); T['5E'].txv = r2(T['5E'].txv + nil1.nil); T['5F'].txv = r2(T['5F'].txv + nil1.ngst); }
    return T;
  }
  function totals(T) {
    var n4 = z5(); ['4A', '4B', '4C', '4D', '4E', '4F', '4G'].forEach(function (k) { if (T[k]) add5(n4, T[k]); }); add5(n4, T['4I'], -1); add5(n4, T['4J']);
    var m5 = z5(); ['5A', '5B', '5C', '5D', '5E', '5F'].forEach(function (k) { add5(m5, T[k]); }); add5(m5, T['5H'], -1); add5(m5, T['5I']);
    return { '4N': n4, '5M': m5, '5N': { txv: r2(n4.txv + m5.txv) } };
  }
  /* D from collect(); opts { fy, open: credit ledger balance on 1 April { igst, cgst, sgst, cess }, a1, c8, h81: typed amounts of 6A1, 8C, 8H1 } */
  function year(D, opts) {
    opts = opts || {};
    var fy = opts.fy || D.fy, M = months(fy), msgs = [], F = F3();
    var msg = function (lvl, src, why, v) { msgs.push({ lvl: lvl, src: src, why: why, v: v == null ? '' : v }); };
    var c1 = cover(D.g1, fy), c3 = cover(D.g3b, fy), c2 = cover(D.b2, fy);
    var Y = { fy: fy, d: z4(), i: {}, r1: z4(), r2: z4(), blk: z4(), c: 0, e: 0, L: z4(), use: {}, left: z4(), rcm: z4(), int: z4(), fee: z4(), n: 0,
      cov: { g1: c1, g3b: c3, b2: c2 }, src4: '', months: M };
    ['i1', 'i2', 'i3', 'i4', 'i5', 'd1', 'd2'].forEach(function (b) { Y.i[b] = z4(); });
    H4.forEach(function (h) { Y.use[h] = { igst: 0, cgst: 0, sgst: 0, cess: 0 }; });
    /* GSTR-3B month by month, credit carried from the month before (opening on 1 April typed, else 0) */
    var cf = Object.assign(z4(), opts.open || {}), per = [], seen = {};
    M.forEach(function (m) {
      var k = c3.has[m]; if (!k || seen[k]) return; seen[k] = 1;
      var v = JSON.parse(JSON.stringify(D.g3b[k].A)); v.cf = Object.assign({}, cf);
      var x = setoff(v); cf = Object.assign(z4(), x.cf); Y.n++;
      H4.forEach(function (h) {
        Y.d[h] = r2(Y.d[h] + num(v.d[h])); Y.r1[h] = r2(Y.r1[h] + num(v.r1[h])); Y.r2[h] = r2(Y.r2[h] + num(v.r2[h]));
        ['i1', 'i2', 'i3', 'i4', 'i5', 'd1', 'd2'].forEach(function (b) { Y.i[b][h] = r2(Y.i[b][h] + num(v[b][h])); });
        Y.L[h] = r2(Y.L[h] + num(x.L[h])); Y.left[h] = r2(Y.left[h] + Math.max(0, num(x.left[h]))); Y.rcm[h] = r2(Y.rcm[h] + num(x.rcm[h]));
        Y.int[h] = r2(Y.int[h] + num(v['int'][h])); Y.fee[h] = r2(Y.fee[h] + num(v.fee[h]));
        Object.keys(x.use[h] || {}).forEach(function (f) { Y.use[h][f] = r2(Y.use[h][f] + num(x.use[h][f])); });
      });
      Y.d.txv = r2((Y.d.txv || 0) + num(v.d.txv)); Y.c = r2(Y.c + num(v.c.txv)); Y.e = r2(Y.e + num(v.e.txv));
      per.push({ m: k, A: v, x: x });
    });
    Y.per3b = per; Y.cfEnd = cf;
    /* Tables 4 and 5: from GSTR-1 when given (the portal fills them from GSTR-1 / 1A), else from the sales register */
    var rows = [], nil1 = null;
    if (Object.keys(D.g1).length) {
      Y.src4 = 'g1'; Object.keys(D.g1).forEach(function (k) { rows = rows.concat(D.g1[k]); });
      var nk1 = Object.keys(D.nil1); if (nk1.length) { nil1 = { nil: 0, exm: 0, ngst: 0 }; nk1.forEach(function (k) { ['nil', 'exm', 'ngst'].forEach(function (z) { nil1[z] = r2(nil1[z] + D.nil1[k][z]); }); }); rows = rows.filter(function (o) { return !/nil \/ exempt|non-GST/.test(o.src); }); }
    } else if (D.sales.length) {
      Y.src4 = 'books'; rows = D.sales.filter(function (o) { return o.date && fyOf(o.date.slice(0, 7)) === fy; });
    }
    var T = outward(rows, nil1);
    T['4G'] = { txv: num(Y.d.txv), igst: Y.d.igst, cgst: Y.d.cgst, sgst: Y.d.sgst, cess: Y.d.cess };   /* inward supplies on which tax is paid on reverse charge (3.1(d)) */
    var TT = totals(T); Object.keys(TT).forEach(function (k) { T[k] = TT[k]; });
    Y.T = T;
    if (Y.src4) { Y.c = r2(T['5D'].txv + T['5E'].txv - T['5H'].txv + T['5I'].txv); Y.e = T['5F'].txv; }   /* fill9 writes these two in Table 5 */
    /* Table 6 (ITC availed): 6A = sum of 3B 4(A); 6A1 typed; 6B..6H split */
    var t6 = {}, a6 = sum5(['i1', 'i2', 'i3', 'i4', 'i5'].map(function (b) { return Y.i[b]; }));
    t6['6A'] = a6; t6['6A1'] = Object.assign(z5(), opts.a1 || {}); t6['6A2'] = add5(add5(z5(), a6), t6['6A1'], -1);
    var rcmReg = z5(), b2rows = [];
    M.forEach(function (m) { if (D.b2[m]) b2rows = b2rows.concat(D.b2[m]); });
    b2rows.forEach(function (x) { if (x.rev && x.itc && x.sec !== 'amend') add5(rcmReg, x, x.kind === 'cn' ? -1 : 1); });
    var i3 = Y.i.i3;
    if (b2rows.length) { H4.forEach(function (h) { rcmReg[h] = r2(Math.min(rcmReg[h], i3[h])); }); } else rcmReg = z5();
    t6['6B'] = Object.assign(z5(), Y.i.i5);                     /* all of 4(A)(5) shown as inputs: split into capital goods / input services by hand */
    t6['6C'] = add5(add5(z5(), i3), rcmReg, -1);                 /* reverse charge from unregistered persons (3B 4(A)(3) less what 2B shows from registered) */
    t6['6D'] = rcmReg;                                           /* reverse charge from registered persons (2B rows marked reverse charge) */
    t6['6E'] = Object.assign(z5(), Y.i.i1); t6['6F'] = Object.assign(z5(), Y.i.i2); t6['6G'] = Object.assign(z5(), Y.i.i4); t6['6H'] = Object.assign(z5(), Y.i.d1);
    t6['6I'] = sum5(['6B', '6C', '6D', '6E', '6F', '6G', '6H'].map(function (k) { return t6[k]; }));
    t6['6J'] = add5(add5(z5(), t6['6I']), t6['6A2'], -1);
    t6['6O'] = Object.assign(z5(), t6['6I']);
    Y.t6 = t6;
    Y.B6 = { b: [Object.assign(z4(), Y.i.i5), z4(), z4()], c: [z4(), z4(), z4()], dd: [Object.assign(z4(), rcmReg), z4(), z4()] };
    /* the books' blocked credit (s.17(5)) of the year, at most what 3B reversed under 4(B)(1) */
    (D.purch || []).forEach(function (o) { if (o.itc === 'blk' && o.date && fyOf(o.date.slice(0, 7)) === fy) H4.forEach(function (h) { Y.blk[h] = r2(Y.blk[h] + (o.kind === 'cn' ? -1 : 1) * num(o[h])); }); });
    H4.forEach(function (h) { Y.blk[h] = r2(Math.max(0, Math.min(Y.blk[h], Y.r1[h]))); });
    /* Table 7 (reversed): 7E s.17(5) from the books, everything else of 4(B) in 7H */
    var t7 = {}; t7['7E'] = Object.assign(z5(), Y.blk); t7['7H'] = z5(); H4.forEach(function (h) { t7['7H'][h] = r2(Y.r1[h] - Y.blk[h] + Y.r2[h]); });
    t7['7I'] = add5(add5(z5(), t7['7E']), t7['7H']); t7['7J'] = add5(add5(z5(), t6['6I']), t7['7I'], -1);
    Y.t7 = t7;
    /* Table 8: 8A from GSTR-2B (domestic, not reverse charge, not imports, not ISD, ITC available) */
    var a8 = z5(), g8 = z5(), am2 = 0;
    b2rows.forEach(function (x) {
      if (x.sec === 'amend') { am2++; return; }
      if (x.sec === 'impg' || /^imp/.test(x.sec || '')) { add5(g8, { igst: x.igst, cess: x.cess }); return; }
      if (x.rev || !x.itc || x.sec === 'isd') return;
      add5(a8, x, x.kind === 'cn' ? -1 : 1);
    });
    if (am2) msg('info', 'GSTR-2B', 'amend2b', am2);
    var t8 = {}; t8['8A'] = a8; t8['8B'] = add5(add5(z5(), t6['6B']), t6['6H']); t8['8C'] = Object.assign(z5(), opts.c8 || {});
    t8['8D'] = add5(add5(add5(z5(), a8), t8['8B'], -1), t8['8C'], -1);
    t8['8G'] = g8; t8['8H'] = Object.assign(z5(), t6['6E']); t8['8H1'] = Object.assign(z5(), opts.h81 || {}); t8['8I'] = add5(add5(add5(z5(), g8), t8['8H'], -1), t8['8H1'], -1);
    Y.t8 = t8;
    /* Table 9: payable (net liability of 3B 6.1) and paid through cash / each credit */
    Y.H17 = D.hsn.reduce(function (acc, h) {
      var k = h.hsn + '|' + h.uqc + '|' + h.g, o = acc.map[k] || (acc.map[k] = acc.list[acc.list.push({ hsn: h.hsn, desc: h.desc, uqc: h.uqc || 'NA', g: h.g, qty: 0, txv: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 }) - 1]);
      o.qty = r2(o.qty + h.qty); ['txv', 'igst', 'cgst', 'sgst', 'cess'].forEach(function (z) { o[z] = r2(o[z] + h[z]); }); return acc;
    }, { map: {}, list: [] }).list;
    Y.H18 = [];
    /* notes */
    if (c1.missing.length && Object.keys(D.g1).length) msg('warn', 'GSTR-1', 'miss', c1.missing.join(', '));
    if (c3.missing.length) msg(Object.keys(D.g3b).length ? 'warn' : 'err', 'GSTR-3B', 'miss', c3.missing.join(', '));
    if (c2.missing.length && Object.keys(D.b2).length) msg('warn', 'GSTR-2B', 'miss', c2.missing.join(', '));
    if (!Object.keys(D.b2).length) msg('info', 'GSTR-2B', 'no2b');
    if (!Object.keys(D.g1).length) msg(D.sales.length ? 'warn' : 'err', 'GSTR-1', D.sales.length ? 'no1books' : 'no1');
    if (!D.hsn.length) msg('info', 'GSTR-1', 'nohsn');
    if (Math.abs(tax(t8['8D'])) > 1) msg('info', 'Table 8D', 'd8', tax(t8['8D']));
    if (Math.abs(tax(t6['6J'])) > 1) msg('warn', 'Table 6J', 'j6', tax(t6['6J']));
    /* GSTR-1 vs GSTR-3B: tax declared month by month (the portal warns at +/- 20% between tables) */
    Y.gap13 = M.map(function (m) {
      var g1 = D.g1[c1.has[m]] && c1.has[m] === m ? D.g1[m] : null, b = D.g3b[c3.has[m]] && c3.has[m] === m ? D.g3b[m].A : null;
      if (!g1 && !b) return null;
      var o1 = g1 ? outward(g1, D.nil1[m]) : null, n1 = o1 ? totals(o1)['4N'] : null, out3 = b ? add5(add5(z5(), b.a), { txv: b.b.txv, igst: b.b.igst, cess: b.b.cess }) : null;
      return { m: m, g1: n1, g3b: out3 };
    }).filter(Boolean);
    Y.gap13.forEach(function (g) { if (g.g1 && g.g3b && Math.abs(tax(g.g1) - tax(g.g3b)) > 1) msg('warn', g.m, 'gap13', r2(tax(g.g1) - tax(g.g3b))); });
    Y.msgs = msgs;
    return Y;
  }

  /* ---------- GSTR-9C style: books against the returns ---------- */
  function recon(Y, D, opts) {
    opts = opts || {};
    var fy = Y.fy, M = Y.months, inY = function (o) { return o.date && fyOf(o.date.slice(0, 7)) === fy; }, list = [];
    var S = (D.sales || []).filter(inY), P = (D.purch || []).filter(inY);
    var out = { has: !!S.length, hasP: !!P.length, diffs: list };
    var row = function (area, m, what, books, ret, lvl) { var d = r2(books - ret); if (Math.abs(d) <= (opts.tol == null ? 1 : opts.tol)) return; list.push({ lvl: lvl || 'warn', area: area, m: m, what: what, books: r2(books), ret: r2(ret), diff: d }); };
    if (S.length) {
      var B = outward(S, null), BT = totals(B), books = { gross: r2(BT['5N'].txv), taxable: 0 };
      /* Table 5: gross turnover; Table 7: taxable turnover */
      var exempt = r2(B['5D'].txv + B['5E'].txv + B['5F'].txv - B['5H'].txv + B['5I'].txv), zr = r2(B['5A'].txv + B['5B'].txv), rc = r2(B['5C'].txv);
      books.taxable = r2(books.gross - exempt - zr - rc);
      var ar = Y.T['5N'].txv, arTax = r2(Y.T['4N'].txv - Y.T['4G'].txv);
      out.t5 = { books: books.gross, ret: r2(ar - Y.T['4G'].txv) };
      out.t7 = { a: books.gross, b: exempt, c: zr, d: rc, e: books.taxable, f: arTax };
      row('9C 5', '', 'gross', out.t5.books, out.t5.ret, 'err'); row('9C 7', '', 'taxable', out.t7.e, out.t7.f, 'err');
      /* Table 9: tax by rate (books) against tax paid as per the annual return */
      var byR = {}; S.forEach(function (o) { if (o.rcm || o.cat === 'exp' && !tax(o) || o.cat === 'nil' || o.cat === 'nil0' || o.cat === 'exm' || o.cat === 'ngst') return; var g = o.rate || (o.txv ? Math.round(tax(o) / o.txv * 1000) / 10 : 0); var k = String(g), x = byR[k] || (byR[k] = Object.assign({ rate: g }, z5())); add5(x, o, o.kind === 'cn' ? -1 : 1); });
      out.t9 = Object.keys(byR).map(function (k) { return byR[k]; }).sort(function (a, b) { return a.rate - b.rate; });
      var bt = sum5(out.t9), paid = r2(H4.reduce(function (a, h) { return a + Y.L[h]; }, 0));
      out.t9tot = { books: tax(bt), ret: paid };
      H4.forEach(function (h) { row('9C 9', '', h, bt[h], Y.L[h], 'err'); });
      /* month by month: books vs GSTR-1 vs GSTR-3B */
      M.forEach(function (m) {
        var bm = S.filter(function (o) { return o.date.slice(0, 7) === m; }); if (!bm.length) return;
        var bo = outward(bm, null), bn = totals(bo)['4N'], bz = r2(bn.txv + bo['5A'].txv + bo['5B'].txv);   /* 3.1(a) + 3.1(b): zero-rated without tax too */
        var g = (Y.gap13 || []).filter(function (x) { return x.m === m; })[0];
        if (g && g.g1) { row('GSTR-1', m, 'txv', bn.txv, g.g1.txv); row('GSTR-1', m, 'tax', tax(bn), tax(g.g1)); }
        if (g && g.g3b) { row('GSTR-3B', m, 'txv', bz, g.g3b.txv); row('GSTR-3B', m, 'tax', tax(bn), tax(g.g3b)); }
      });
      /* bill by bill: B2B bills of the books against GSTR-1 (B2C is a summary in GSTR-1, so only months are compared) */
      var g1b = {}; Object.keys(D.g1).forEach(function (k) { (D.g1[k] || []).forEach(function (o) { if (o.gstin && o.no) g1b[o.gstin + '|' + nk(o.no)] = o; }); });
      if (Object.keys(g1b).length) {
        var seen = {};
        S.forEach(function (o) {
          if (!o.gstin || !o.no || o.line) return; var k = o.gstin + '|' + nk(o.no), x = g1b[k];
          if (!x) { list.push({ lvl: 'err', area: 'bill', m: o.date.slice(0, 7), what: 'notg1', txt: [o.party, o.gstin, o.no].filter(Boolean).join(' · '), books: r2(o.txv), ret: 0, diff: r2(o.txv) }); return; }
          seen[k] = 1; if (Math.abs(o.txv - x.txv) > 1 || Math.abs(tax(o) - tax(x)) > 1) list.push({ lvl: 'warn', area: 'bill', m: o.date.slice(0, 7), what: 'billdiff', txt: [o.party, o.gstin, o.no].filter(Boolean).join(' · '), books: r2(o.txv), ret: r2(x.txv), diff: r2(o.txv - x.txv) });
        });
        Object.keys(g1b).forEach(function (k) { if (!seen[k]) { var x = g1b[k]; list.push({ lvl: 'err', area: 'bill', m: (x.date || '').slice(0, 7), what: 'notbooks', txt: [x.gstin, x.no].join(' · '), books: 0, ret: r2(x.txv), diff: r2(-x.txv) }); } });
      }
    }
    if (P.length) {
      /* Table 12: ITC as per books (eligible purchase tax, not reverse charge, not blocked / ineligible) against ITC claimed in the annual return (7J) */
      var itcB = z5(); P.forEach(function (o) { if (o.rcm || o.itc === 'blk' || o.itc === 'inel' || /^(nil|nil0|exm|comp|ngst)$/.test(o.cat)) return; add5(itcB, o, o.kind === 'cn' ? -1 : 1); });
      var rcmB = z5(); P.forEach(function (o) { if (o.rcm && o.itc !== 'blk' && o.itc !== 'inel') add5(rcmB, o, o.kind === 'cn' ? -1 : 1); });
      var a12 = r2(tax(itcB) + tax(rcmB)), b12 = tax(Y.t6['6A1']), c12 = tax(Y.t8['8C']), d12 = r2(a12 + b12 - c12), e12 = tax(Y.t7['7J']);
      out.t12 = { a: a12, b: b12, c: c12, d: d12, e: e12, f: r2(d12 - e12) };
      row('9C 12', '', 'itc', d12, e12, 'err');
      /* month by month: books ITC vs GSTR-3B 4(A) vs GSTR-2B */
      M.forEach(function (m) {
        var pm = P.filter(function (o) { return o.date.slice(0, 7) === m && !o.rcm && o.itc !== 'blk' && o.itc !== 'inel' && !/^(nil|nil0|exm|comp|ngst)$/.test(o.cat); }); if (!pm.length) return;
        var bi = 0; pm.forEach(function (o) { bi += (o.kind === 'cn' ? -1 : 1) * tax(o); }); bi = r2(bi);
        var p3 = (Y.per3b || []).filter(function (x) { return x.m === m; })[0]; if (p3) row('ITC 3B', m, 'itc5', bi, tax(p3.A.i5));
        var b2 = D.b2[m]; if (b2) { var s2 = 0; b2.forEach(function (x) { if (!x.rev && x.itc && x.sec !== 'isd' && x.sec !== 'amend') s2 += (x.kind === 'cn' ? -1 : 1) * tax(x); }); row('ITC 2B', m, 'itc2b', bi, r2(s2)); }
      });
    }
    var o = { err: 0, warn: 1, info: 2 }; list.sort(function (a, b) { return o[a.lvl] - o[b.lvl] || (a.m < b.m ? -1 : a.m > b.m ? 1 : 0); });
    return out;
  }

  /* ---------- sample files: a made-up year (GSTINs with real check digits, names say Sample) ---------- */
  var CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function chk(g14) { var s = 0; for (var i = 0; i < 14; i++) { var v = CH.indexOf(g14[i]) * (i % 2 ? 2 : 1); s += Math.floor(v / 36) + v % 36; } return CH[(36 - s % 36) % 36]; }
  function gst(st, pan, e) { var g = st + pan + e + 'Z'; return g + chk(g); }
  function sample(fy) {
    fy = fy || 2025;
    var me = gst('03', 'AAAPS1234A', '1'), c1 = gst('03', 'AABCG5678B', '1'), c2 = gst('07', 'AACCD4321C', '1'), s1 = gst('03', 'AADFS2468D', '1'), s2 = gst('06', 'AAECH1357E', '1'), s3 = gst('03', 'AAFPT9753F', '1');
    var files = [], sreg = [['Sales Register: Sample Traders (sample data)'], ['Invoice No', 'Date', 'Party Name', 'GSTIN/UIN', 'Place of Supply', 'Taxable Value', 'GST %', 'IGST', 'CGST', 'SGST', 'Type']];
    var preg = [['Purchase Register (sample)'], ['Supplier Invoice No', 'Invoice Date', 'Supplier', 'GSTIN', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Reverse charge', 'ITC eligibility']];
    var dd = function (m, d) { return pad(d) + '-' + m.slice(5, 7) + '-' + m.slice(0, 4); }, mmY = function (m) { return m.slice(5, 7) + m.slice(0, 4); };
    var it = function (rt, tx, inter) { var g = r2(tx * rt / 100); return inter ? { rt: rt, txval: tx, iamt: g, camt: 0, samt: 0, csamt: 0 } : { rt: rt, txval: tx, iamt: 0, camt: r2(g / 2), samt: r2(g / 2), csamt: 0 }; };
    months(fy).forEach(function (m, k) {
      var b1 = 100000 + k * 5000, b2 = 40000 + k * 2000, b3 = 20000, inv1 = 'ST/' + (101 + k * 3), inv2 = 'ST/' + (102 + k * 3), inv3 = 'ST/' + (103 + k * 3);
      /* the books */
      sreg.push([inv1, dd(m, 5), 'Sample Garg Hardware', c1, '03-Punjab', b1, 18, '', r2(b1 * 0.09), r2(b1 * 0.09), 'Tax invoice']);
      sreg.push([inv2, dd(m, 12), 'Sample Delhi Fittings', c2, '07-Delhi', b2, 18, r2(b2 * 0.18), '', '', 'Tax invoice']);
      sreg.push([inv3, dd(m, 20), 'Cash sales (sample)', '', '03-Punjab', b3, 12, '', r2(b3 * 0.06), r2(b3 * 0.06), 'Tax invoice']);
      if (k === 4) sreg.push(['ST/EX1', dd(m, 22), 'Sample Gulf Importers LLC', '', 'Outside India', 80000, 0, '', '', '', 'Export under LUT']);
      if (k === 7) sreg.push(['ST/MISS', dd(m, 25), 'Sample Garg Hardware', c1, '03-Punjab', 15000, 18, '', 1350, 1350, 'Tax invoice']);   /* left out of GSTR-1: shows in the list */
      var p1 = 60000 + k * 1000, p2 = 30000;
      preg.push(['SS/' + (55 + k), dd(m, 4), 'Sample Steel Suppliers', s1, p1, '', r2(p1 * 0.09), r2(p1 * 0.09), 'No', 'Eligible']);
      preg.push(['HC/' + (9 + k), dd(m, 9), 'Sample Haryana Chemicals', s2, p2, r2(p2 * 0.18), '', '', 'No', 'Eligible']);
      if (k === 2) preg.push(['TP/3', dd(m, 11), 'Sample Transport Co.', s3, 10000, '', 250, 250, 'Yes', 'Eligible']);
      /* GSTR-1 as filed (ST/MISS was left out by mistake) */
      var g1 = { gstin: me, fp: mmY(m), b2b: [{ ctin: c1, inv: [{ inum: inv1, idt: dd(m, 5), val: r2(b1 * 1.18), pos: '03', rchrg: 'N', inv_typ: 'R', itms: [{ num: 1, itm_det: it(18, b1, false) }] }] },
        { ctin: c2, inv: [{ inum: inv2, idt: dd(m, 12), val: r2(b2 * 1.18), pos: '07', rchrg: 'N', inv_typ: 'R', itms: [{ num: 1, itm_det: it(18, b2, true) }] }] }],
        b2cs: [Object.assign({ sply_ty: 'INTRA', pos: '03', typ: 'OE' }, it(12, b3, false))],
        hsn: { data: [{ num: 1, hsn_sc: '7318', desc: 'Screws and bolts', uqc: 'NOS', qty: 1000 + k, txval: r2(b1 + b2), iamt: r2(b2 * 0.18), camt: r2(b1 * 0.09), samt: r2(b1 * 0.09), csamt: 0, rt: 18 },
          { num: 2, hsn_sc: '8205', desc: 'Hand tools', uqc: 'NOS', qty: 200, txval: b3, iamt: 0, camt: r2(b3 * 0.06), samt: r2(b3 * 0.06), csamt: 0, rt: 12 }] } };
      if (k === 4) g1.exp = [{ exp_typ: 'WOPAY', inv: [{ inum: 'ST/EX1', idt: dd(m, 22), val: 80000, itms: [{ rt: 0, txval: 80000, iamt: 0, csamt: 0 }] }] }];
      files.push({ name: 'Sample GSTR-1 ' + m + '.json', kind: 'g1', json: g1, sample: 1 });
      /* GSTR-2B */
      var bi = function (ct, nm, no, d, tx, inter, rev) { var x = it(18, tx, inter); return { ctin: ct, trdnm: nm, supfildt: dd(m, 11), supprd: mmY(m), inv: [{ inum: no, dt: d, val: r2(tx * 1.18), typ: 'R', pos: '03', rev: rev ? 'Y' : 'N', itcavl: 'Y', rsn: '', items: [{ num: 1, rt: 18, txval: tx, igst: x.iamt, cgst: x.camt, sgst: x.samt, cess: 0 }] }] }; };
      var b2b = [bi(s1, 'Sample Steel Suppliers', 'SS/' + (55 + k), dd(m, 4), p1, false)];
      if (k !== 9) b2b.push(bi(s2, 'Sample Haryana Chemicals', 'HC/' + (9 + k), dd(m, 9), p2, true));   /* the January bill is missing in 2B */
      files.push({ name: 'Sample GSTR-2B ' + m + '.json', kind: '2b', json: { data: { gstin: me, rtnprd: mmY(m), docdata: { b2b: b2b } } }, sample: 1 });
      /* GSTR-3B as filed: ITC as in the books, so the missing 2B bill shows as a difference */
      var outTx = r2(b1 + b2 + b3), outI = r2(b2 * 0.18), outC = r2(b1 * 0.09 + b3 * 0.06), itcI = r2(p2 * 0.18), itcC = r2(p1 * 0.09);
      var j3 = { gstin: me, ret_period: mmY(m), sup_details: { osup_det: { txval: outTx, iamt: outI, camt: outC, samt: outC, csamt: 0 }, osup_zero: { txval: k === 4 ? 80000 : 0, iamt: 0, csamt: 0 }, osup_nil_exmp: { txval: 0 }, isup_rev: k === 2 ? { txval: 10000, iamt: 0, camt: 250, samt: 250, csamt: 0 } : { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 }, osup_nongst: { txval: 0 } },
        itc_elg: { itc_avl: [{ ty: 'IMPG', iamt: 0, camt: 0, samt: 0, csamt: 0 }, { ty: 'IMPS', iamt: 0, camt: 0, samt: 0, csamt: 0 }, { ty: 'ISRC', iamt: 0, camt: k === 2 ? 250 : 0, samt: k === 2 ? 250 : 0, csamt: 0 }, { ty: 'ISD', iamt: 0, camt: 0, samt: 0, csamt: 0 }, { ty: 'OTH', iamt: itcI, camt: itcC, samt: itcC, csamt: 0 }],
          itc_rev: [{ ty: 'RUL', iamt: 0, camt: 0, samt: 0, csamt: 0 }, { ty: 'OTH', iamt: 0, camt: 0, samt: 0, csamt: 0 }], itc_inelg: [{ ty: 'RUL', iamt: 0, camt: 0, samt: 0, csamt: 0 }, { ty: 'OTH', iamt: 0, camt: 0, samt: 0, csamt: 0 }] },
        inward_sup: { isup_details: [{ ty: 'GST', inter: 0, intra: 0 }, { ty: 'NONGST', inter: 0, intra: 0 }] }, intr_ltfee: { intr_details: { iamt: 0, camt: 0, samt: 0, csamt: 0 }, ltfee_details: { camt: 0, samt: 0 } } };
      files.push({ name: 'Sample GSTR-3B ' + m + '.json', kind: 'g3b', json: j3, sample: 1 });
    });
    files.push({ name: 'Sample sales register ' + fy + '-' + String(fy + 1).slice(2) + '.xlsx', kind: 'sreg', sheets: [{ name: 'Sales register', rows: sreg }], sample: 1 });
    files.push({ name: 'Sample purchase register ' + fy + '-' + String(fy + 1).slice(2) + '.xlsx', kind: 'preg', sheets: [{ name: 'Purchase register', rows: preg }], sample: 1 });
    return { me: me, fy: fy, files: files };
  }

  var API = { kindOf: kindOf, read3b: read3b, setoff: setoff, hsnOf: hsnOf, nilOf: nilOf, collect: collect, cover: cover, outward: outward, totals: totals, year: year, recon: recon, months: months, fyOf: fyOf, ym: ym, sample: sample, tax: tax };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.NSG9 = API;
})(typeof window !== 'undefined' ? window : this);
