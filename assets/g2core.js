/* NSG2: the GSTR-2B matcher's working, with no screen (gstr2b.js draws it; Node tests use it).
   - read2b(json) / read2bSheets(sheets): the portal's GSTR-2B file (JSON or Excel) -> { gstin, period, rows } by field names.
   - join(files): several 2B files (a quarter or a year) as one, with every GSTIN and period found and duplicate files left out.
   - register(sheets, opts): ANY purchase register sheet (Tally / Busy / Marg Excel export, the portal's Matching Offline Tool template,
     a person's own sheet, CSV) -> bills. The heading row and each column are found by their words (several spellings each) and a
     layout chosen once on the Columns screen is remembered by the headings' signature (NSTpl.sig, the import helpers' own). Rows of
     one bill (item lines) are added up; tax from IGST / CGST / SGST / cess columns, or from a rate or a total tax column. Every row
     left out comes back with its reason.
   - tally(texts): purchase and debit note vouchers of a Tally Day Book XML (NSTallyIn.purchases) -> the same bills.
   - match(two, mine, opts): the six lists (ok, diff, numdiff, only2b, onlybooks, noitc) + suppliers with nothing in 2B.
   - followUp(res): one message per supplier with bills missing in 2B or with amounts that differ.
   - sample(): a small made-up 2B and purchase register (GSTINs with real check digits, names marked "Sample").
   Nothing here sends anything anywhere. Designed & Developed by: Nivesh Sahayak (https://www.niveshsahayak.in/) */
(function (G) {
  'use strict';
  var TP = G.NSTpl || (typeof require === 'function' ? tryReq('./tplcore.js') : null);
  var TI = G.NSTallyIn || (typeof require === 'function' ? tryReq('./tallyin.js') : null);
  function tryReq(p) { try { return require(p); } catch (e) { return null; } }
  function key(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function r2(n) { return Math.round((+n + Number.EPSILON) * 100) / 100; }
  function t(s) { return String(s == null ? '' : s).trim(); }
  function nkey(no) { return String(no || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, ''); }
  function g15(g) { return String(g || '').trim().toUpperCase().replace(/\s+/g, ''); }
  /* 1,23,456.50 / ₹ 500 / (500) / -500 / 500 Cr -> number (sign kept) */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (TP) return TP.amt(v).v;
    var s = t(v), neg = /^\(.*\)$/.test(s) || /^-/.test(s), m = s.replace(/,/g, '').match(/\d+(\.\d+)?|\.\d+/); var n = m ? parseFloat(m[0]) : 0; return neg ? -n : n;
  }
  var MS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /* dd-mm-yyyy, dd/mm/yy, dd-Mon-yyyy, yyyy-mm-dd, yyyymmdd, an Excel day number or a Date -> yyyy-mm-dd ('' when not a date) */
  function iso(v) {
    if (v instanceof Date) return isNaN(v) ? '' : v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10) : '';
    if (TP) return TP.date(v);
    var s = t(v), m = s.match(/^(\d{1,2})[-\/.](\d{1,2}|[A-Za-z]{3})[-\/.](\d{2,4})$/);
    if (m) { var mo = isNaN(+m[2]) ? MS[m[2].toLowerCase()] : +m[2], y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return y + '-' + pad(mo) + '-' + pad(+m[1]); }
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
  }
  /* GSTIN check character (the GSTN's own mod-36 rule) */
  var CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function gstinCheck(g14) { var s = 0; for (var i = 0; i < 14; i++) { var v = CH.indexOf(g14[i]) * (i % 2 ? 2 : 1); s += Math.floor(v / 36) + v % 36; } return CH[(36 - s % 36) % 36]; }
  function gstinOk(g) { g = g15(g); return /^\d{2}[A-Z0-9]{13}$/.test(g) && gstinCheck(g.slice(0, 14)) === g[14]; }

  /* ---------- GSTR-2B ---------- */
  function sumItems(x, f) { return (x.items || x.itms || []).reduce(function (a, i) { var d = i.itm_det || i; return a + num(d[f]); }, 0); }
  function money5(x) {
    var o = {};
    ['txval', 'igst', 'cgst', 'sgst', 'cess'].forEach(function (f) { o[f] = x[f] != null ? num(x[f]) : r2(sumItems(x, f) || sumItems(x, { txval: 'txval', igst: 'iamt', cgst: 'camt', sgst: 'samt', cess: 'csamt' }[f])); });
    return o;
  }
  function row2b(s, v, kind, no, sec, period) {
    var m = money5(v);
    return { gstin: g15(s.ctin), name: s.trdnm || s.lglnm || '', kind: kind, no: String(no || ''), date: iso(v.dt || v.idt || v.ntdt), value: num(v.val), txv: m.txval, igst: m.igst, cgst: m.cgst, sgst: m.sgst, cess: m.cess,
      itc: String(v.itcavl || 'Y').toUpperCase() !== 'N', rsn: v.rsn || '', rev: String(v.rev || 'N').toUpperCase() === 'Y', filed: s.supfildt || '', sprd: s.supprd || '', sec: sec, period: period || '' };
  }
  function read2b(j) {
    var out = { gstin: '', period: '', rows: [] };
    (function find(o) { if (!o || typeof o !== 'object' || (out.gstin && out.period)) return; if (Array.isArray(o)) return o.forEach(find); if (typeof o.gstin === 'string' && !out.gstin) out.gstin = g15(o.gstin); if (o.rtnprd && !out.period) out.period = String(o.rtnprd); Object.keys(o).forEach(function (k) { if (typeof o[k] === 'object') find(o[k]); }); })(j);
    (function walk(o, path) {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(function (x) { walk(x, path); }); return; }
      if (o.ctin && (o.inv || o.nt)) {
        var sec = /b2ba|cdnra/i.test(path) ? 'amend' : /isd/i.test(path) ? 'isd' : '';
        (o.inv || []).forEach(function (v) { out.rows.push(row2b(o, v, 'inv', v.inum, sec, out.period)); });
        (o.nt || []).forEach(function (v) { out.rows.push(row2b(o, v, v.typ === 'D' || v.ntty === 'D' ? 'dn' : 'cn', v.ntnum || v.nt_num, sec, out.period)); });
        return;
      }
      Object.keys(o).forEach(function (k) { if (k !== 'itcsumm' && k !== 'cpsumm') walk(o[k], path + '/' + k); });
    })(j, '');
    return out;
  }
  var COLS2B = [['gstin', /gstin of (the )?supplier/i], ['name', /trade.*legal|legal.*name|trade name/i], ['no', /(invoice|note|document) (number|no)/i], ['ntype', /note type/i],
    ['date', /(invoice|note|document) date/i], ['value', /(invoice|note|document) value/i], ['txv', /taxable value/i], ['igst', /integrated/i], ['cgst', /central/i], ['sgst', /state/i], ['cess', /^cess/i],
    ['itc', /itc avail/i], ['rsn', /reason/i], ['rev', /reverse charge/i]];
  var MONS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  /* sheets: [{ name, rows: [[cell, ...], ...] }] */
  function read2bSheets(sheets) {
    var out = { gstin: '', period: '', rows: [] }, fy = '', mon = 0;
    sheets.forEach(function (sh) {
      var name = String(sh.name).toUpperCase().replace(/\s/g, ''), rows = sh.rows || [], txt = function (c) { return String(c == null ? '' : c).replace(/\s+/g, ' '); };
      rows.slice(0, 12).forEach(function (r) {
        (r || []).forEach(function (c, i) {
          var s = txt(c), m = s.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/); if (m && !out.gstin) out.gstin = m[0];
          if (/financial year/i.test(s) && !fy) { var y = s.match(/(20\d\d)\s*-\s*(\d{2,4})/) || txt((r || [])[i + 1]).match(/(20\d\d)\s*-\s*(\d{2,4})/); if (y) fy = y[1]; }
          if (/tax period|^period|return period/i.test(s) && !mon) { var mm = (s + ' ' + txt((r || [])[i + 1])).toLowerCase(); MONS.forEach(function (x, k) { if (!mon && mm.indexOf(x) >= 0) mon = k + 1; }); }
        });
      });
      var sec = /^B2B$/.test(name) ? 'inv' : /^B2B-CDNR$|^CDNR$/.test(name) ? 'note' : /^B2BA$|CDNRA/.test(name) ? 'amend' : '';
      if (!sec) return;
      var hr = -1, map = {};
      for (var i = 0; i < Math.min(12, rows.length) && hr < 0; i++) if ((rows[i] || []).some(function (c) { return /gstin of (the )?supplier/i.test(txt(c)); })) hr = i;
      if (hr < 0) return;
      [hr, hr + 1].forEach(function (rn) {
        (rows[rn] || []).forEach(function (c, col) { if (c === '' || c == null) return; COLS2B.forEach(function (k) { if (map[k[0]] == null && k[1].test(txt(c))) map[k[0]] = col; }); });
      });
      if (map.gstin == null || map.no == null) return;
      rows.slice(hr + 2).forEach(function (r) {
        r = r || [];
        var v = function (k) { var c = map[k] != null ? r[map[k]] : ''; return c == null ? '' : c; };
        var g = g15(v('gstin'));
        if (!/^\d{2}[A-Z0-9]{13}$/.test(g)) return;
        var nt = String(v('ntype') || '').toLowerCase();
        out.rows.push({ gstin: g, name: String(v('name') || ''), kind: sec === 'note' || nt ? (/debit/.test(nt) ? 'dn' : 'cn') : 'inv', no: String(v('no') || ''), date: iso(v('date')), value: num(v('value')),
          txv: num(v('txv')), igst: num(v('igst')), cgst: num(v('cgst')), sgst: num(v('sgst')), cess: num(v('cess')), itc: !/^n/i.test(String(v('itc') || 'Yes')), rsn: String(v('rsn') || ''),
          rev: /^y/i.test(String(v('rev') || 'No')), filed: '', sprd: '', sec: sec === 'amend' ? 'amend' : '', period: '' });
      });
    });
    if (fy && mon) out.period = pad(mon) + (mon >= 4 ? +fy : +fy + 1);
    out.rows.forEach(function (x) { x.period = out.period; });
    return out;
  }
  /* several 2B files as one: files = [{ name, data: read2b result }] */
  function join(files) {
    var seen = {}, out = { gstins: [], periods: [], rows: [], dup: [], files: [] };
    files.forEach(function (f) {
      var d = f.data, sig = d.gstin + '|' + d.period + '|' + d.rows.length + '|' + r2(d.rows.reduce(function (a, x) { return a + x.txv; }, 0));
      if (seen[sig]) { out.dup.push(f.name); return; }
      seen[sig] = 1; out.files.push(f.name);
      if (d.gstin && out.gstins.indexOf(d.gstin) < 0) out.gstins.push(d.gstin);
      if (d.period && out.periods.indexOf(d.period) < 0) out.periods.push(d.period);
      d.rows.forEach(function (x) { out.rows.push(x); });
    });
    out.periods.sort(function (a, b) { return (a.slice(2) + a.slice(0, 2)).localeCompare(b.slice(2) + b.slice(0, 2)); });
    out.gstin = out.gstins[0] || ''; out.period = out.periods.length === 1 ? out.periods[0] : out.periods.length ? out.periods[0] + '-' + out.periods[out.periods.length - 1] : '';
    return out;
  }
  /* first and last day of the 2B months: ['2026-04-01', '2026-06-30'] */
  function range(periods) {
    var ps = (periods || []).filter(function (p) { return /^\d{6}$/.test(p); }); if (!ps.length) return ['', ''];
    var a = ps[0], b = ps[ps.length - 1], last = new Date(Date.UTC(+b.slice(2), +b.slice(0, 2), 0)).getUTCDate();
    return [a.slice(2) + '-' + a.slice(0, 2) + '-01', b.slice(2) + '-' + b.slice(0, 2) + '-' + pad(last)];
  }

  /* ---------- a purchase register in any layout ----------
     FIELDS: what each column can be. rules: [regex on the heading, weight]; the highest weight wins a column, and each field takes the
     column with its best weight (so "Supplier Invoice No." beats "Voucher No." for the bill number). */
  var FIELDS = [
    { k: 'gstin', need: 1, h: 'Supplier GSTIN', rules: [[/^gstin of (the )?supplier/, 9], [/gstin\s*\/?\s*uin|supplier.*gstin|party.*gstin|vendor.*gstin/, 8], [/^(gstin|gst ?in|gst no\.?|gst number|gstn|ctin|gst regn?\.? no\.?|gstin no\.?)$/, 7], [/gstin|gst ?no\b|gst number/, 5]] },
    { k: 'name', h: 'Supplier name', rules: [[/trade.*legal|legal.*name|trade name/, 9], [/^(supplier|party|vendor|particulars|creditor|account)( name)?$/, 8], [/name of (the )?(supplier|party|vendor)|supplier name|party name|vendor name|ledger name|account name/, 8], [/^name$/, 6]] },
    { k: 'no', need: 1, h: 'Supplier invoice no.', rules: [[/supplier'?s? (invoice|bill|inv) ?(no|number|num)|party (invoice|bill|inv) ?(no|number)|vendor (invoice|bill) ?(no|number)|ref(erence)?\.? ?(no|number)/, 9], [/^document (number|no)|^(invoice|inv|bill|note|doc) ?\.? ?(no|number|num)\b/, 8], [/(invoice|inv|bill|document|note) ?(no|number|num)\b/, 7], [/^(vch|voucher|entry) ?\.? ?(no|number)/, 4]] },
    { k: 'date', h: 'Invoice date', rules: [[/supplier'?s? (invoice|bill|inv) ?(date|dt)|party (invoice|bill) ?(date|dt)|ref(erence)? ?(date|dt)/, 9], [/^(document|invoice|inv|bill|note|doc) ?\.? ?(date|dt)\b/, 8], [/(invoice|inv|bill|document) ?\.? ?(date|dt)\b/, 7], [/^(date|dated|dt)$/, 5], [/(voucher|vch|entry|posting) ?(date|dt)/, 3]] },
    { k: 'txv', h: 'Taxable value', rules: [[/taxable|assessable/, 9], [/^(value|net value|basic( amount| value)?|amount before tax|base amount)$/, 4]] },
    { k: 'igst', h: 'IGST', rules: [[/^(igst|integrated)/, 9], [/igst|integrated/, 7]] },
    { k: 'cgst', h: 'CGST', rules: [[/^(cgst|central)/, 9], [/cgst|central tax/, 7]] },
    { k: 'sgst', h: 'SGST / UTGST', rules: [[/^(sgst|utgst|state ?\/ ?ut|state tax|state\/ut)/, 9], [/sgst|utgst|state ?\/? ?ut tax|state tax/, 7]] },
    { k: 'cess', h: 'Cess', rules: [[/^cess/, 9], [/cess/, 6]] },
    { k: 'rate', h: 'GST rate %', rules: [[/^(gst|tax|igst)? ?(rate|%)( of tax)?$|rate of (tax|gst)|(gst|tax) ?(rate|%)/, 8]] },
    { k: 'taxtot', h: 'Total tax', rules: [[/^(total )?(tax|gst)( amount| amt\.?| total)?$|total (gst|tax)|tax amount/, 8]] },
    { k: 'value', h: 'Invoice value', rules: [[/(invoice|bill|document|doc|note) ?(value|amount|amt|total)|grand total|gross total|net amount|total amount|bill amt/, 8], [/^(total|amount)$/, 4]] },
    { k: 'ntype', h: 'Document type', rules: [[/^document type|note type|type of (document|note)|^doc\.? type/, 9], [/voucher type|vch type|^type$/, 6]] },
    { k: 'pos', h: 'Place of supply', rules: [[/place of supply|^pos$/, 8]] }
  ];
  function heading(s) { return key(String(s == null ? '' : s).replace(/#/g, ' no ').replace(/[₹*:()\[\]]/g, ' ').replace(/\brs\.?\b/gi, ' ').replace(/\s+/g, ' ')).replace(/\.$/, ''); }
  /* the rate / % columns must not be taken as tax amounts */
  function isRate(h) { return /%|\brate\b/.test(h); }
  function fieldOf(h0) {
    var h = heading(h0); if (!h) return null;
    var best = null;
    FIELDS.forEach(function (F) {
      if (F.k !== 'rate' && isRate(h) && /^(igst|cgst|sgst|cess|txv|taxtot|value)$/.test(F.k)) return;
      if (F.k === 'gstin' && /recipient|our gstin|company gstin|buyer/.test(h)) return;
      if (F.k === 'name' && /gstin|invoice|bill|no\b|number|date|type/.test(h)) return;
      F.rules.forEach(function (r) { if (r[0].test(h) && (!best || r[1] > best.w)) best = { k: F.k, w: r[1] }; });
    });
    return best;
  }
  function sig(heads) { return TP ? TP.sig(heads) : heads.map(function (h) { return key(h).replace(/[^a-z0-9%]+/g, ''); }).filter(Boolean).join('|'); }
  function mapOf(heads) {
    var map = {}, w = {};
    (heads || []).forEach(function (c, i) { var f = fieldOf(c); if (f && (!(f.k in map) || f.w > w[f.k])) { map[f.k] = i; w[f.k] = f.w; } });
    return map;
  }
  function good(map) { return ('gstin' in map) && ('no' in map) && ('txv' in map || 'value' in map || 'igst' in map || 'cgst' in map || 'taxtot' in map) ? Object.keys(map).length : 0; }
  /* the heading row (two-row headings are joined) and the map; saved = remembered layouts { sig: { row, map } } */
  function layout(rows, saved) {
    var best = null;
    for (var r = 0; r < Math.min(rows.length, 20); r++) {
      var heads = (rows[r] || []).map(function (c) { return c == null ? '' : String(c); }), s = sig(heads);
      if (saved && s && saved[s]) return { row: r, map: saved[s].map, sig: s, heads: heads, remembered: true };
      var cands = [{ heads: heads, row: r, sig: s }];
      /* two-row headings ("IGST" over "Amount"): only when the two rows together say more than the lower row alone */
      if (rows[r + 1]) { var low = (rows[r + 1] || []).map(function (c) { return c == null ? '' : String(c); }), j = heads.map(function (h, i) { return t(h) + ' ' + t(low[i]); }); if (good(mapOf(j)) > good(mapOf(low))) cands.push({ heads: j, row: r + 1, sig: s + '+' + sig(low) }); }
      cands.forEach(function (c) { var map = mapOf(c.heads), n = good(map); if (n && (!best || n > best.n)) best = { row: c.row, map: map, sig: c.sig, heads: c.heads, n: n }; });
    }
    return best;
  }
  /* is this sheet the portal's Matching Offline Tool template? (its own document types are the supplier's) */
  function isPortalTpl(rows) { return rows.slice(0, 8).some(function (r) { return (r || []).some(function (c) { return /gstin of supplier\/eco|type of inward supplies|gstin of recipient/i.test(String(c || '')); }); }); }
  var TOTAL = /^(grand )?total\b|^sub ?total|^closing|^opening/i;
  /* sheets -> { bills, skipped: [{ sheet, row, why }], read, sheets: [{ name, row, map, heads, sig, bills, remembered }], unknown: [names] }
     opts: { own: GSTIN of the business (for IGST or CGST + SGST from a rate), layouts: remembered, force: { sheetName: { row, map } } } */
  function register(sheets, opts) {
    opts = opts || {};
    var own = g15(opts.own).slice(0, 2), out = { bills: [], skipped: [], read: 0, sheets: [], unknown: [] }, by = {};
    (sheets || []).forEach(function (sh) {
      var rows = sh.rows || [], L = (opts.force && opts.force[sh.name]) || layout(rows, opts.layouts);
      if (!L || !good(L.map)) { if (rows.length > 1) out.unknown.push({ name: sh.name, heads: (rows[(L && L.row) || 0] || []).slice(0, 40), rows: rows }); return; }
      var M = L.map, portal = isPortalTpl(rows), last = null, info = { name: sh.name, row: L.row, map: M, heads: L.heads || rows[L.row] || [], sig: L.sig || sig(rows[L.row] || []), bills: 0, remembered: !!L.remembered };
      out.sheets.push(info);
      var cell = function (r, f) { return f in M ? r[M[f]] : ''; };
      for (var i = L.row + 1; i < rows.length; i++) {
        var r = rows[i] || [], rn = i + 1, any = r.some(function (c) { return t(c) !== ''; });
        if (!any) continue;
        out.read++;
        var g = g15(cell(r, 'gstin')), no = t(cell(r, 'no')), nm = t(cell(r, 'name')), skip = function (why) { out.skipped.push({ sheet: sh.name, row: rn, why: why, txt: [nm, g, no].filter(Boolean).join(' · ') }); };
        if (TOTAL.test(nm) || TOTAL.test(no) || TOTAL.test(t(r[0]))) { skip('total'); continue; }
        var txv = num(cell(r, 'txv')), ig = num(cell(r, 'igst')), cg = num(cell(r, 'cgst')), sg = num(cell(r, 'sgst')), cs = num(cell(r, 'cess')), val = num(cell(r, 'value')), rt = num(cell(r, 'rate')), tt = num(cell(r, 'taxtot'));
        /* a line of the bill above (item registers leave the bill's own columns empty below its first row) */
        if (!g && !no && last && (txv || ig || cg || sg || tt || val)) { add(last, txv, ig, cg, sg, cs, val, rt, tt); continue; }
        if (!g) { skip(nm ? 'nogstin' : 'empty'); last = null; continue; }
        if (!/^\d{2}[A-Z0-9]{13}$/.test(g)) { skip('badgstin'); last = null; continue; }
        if (!gstinOk(g)) { skip('chk'); last = null; continue; }
        if (!no) { skip('nono'); last = null; continue; }
        var nt = key(cell(r, 'ntype')), kind = 'inv';
        if (portal) kind = /credit/.test(nt) ? 'cn' : /debit/.test(nt) ? 'dn' : 'inv';
        else if (/debit note|purchase return|return|credit note|\bcn\b|\bdn\b/.test(nt)) kind = 'cn';
        if (!portal && (txv < 0 || val < 0 || ig + cg + sg < 0) && kind === 'inv') kind = 'cn';
        var k = g + '|' + kind + '|' + nkey(no), b = by[k];
        if (!b) {
          b = by[k] = { gstin: g, name: nm, kind: kind, no: no, date: iso(cell(r, 'date')), txv: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, value: 0, _rate: [], src: sh.name + ' row ' + rn };
          if (!b.date && t(cell(r, 'date'))) out.skipped.push({ sheet: sh.name, row: rn, why: 'baddate', txt: no, kept: 1 });
          out.bills.push(b); info.bills++;
        } else if (!b.name && nm) b.name = nm;
        add(b, txv, ig, cg, sg, cs, val, rt, tt); last = b;
      }
    });
    function add(b, txv, ig, cg, sg, cs, val, rt, tt) {
      b.txv = r2(b.txv + Math.abs(txv)); b.igst = r2(b.igst + Math.abs(ig)); b.cgst = r2(b.cgst + Math.abs(cg)); b.sgst = r2(b.sgst + Math.abs(sg)); b.cess = r2(b.cess + Math.abs(cs)); b.value = r2(b.value + Math.abs(val));
      if (!(ig || cg || sg)) {
        var tax = tt ? Math.abs(tt) : rt && txv ? Math.abs(txv) * rt / 100 : 0;
        if (tax) { var inter = own && own !== b.gstin.slice(0, 2); if (inter || !own) b.igst = r2(b.igst + tax); else { var h = r2(tax / 2); b.cgst = r2(b.cgst + h); b.sgst = r2(b.sgst + r2(tax - h)); } if (!own) b._guess = 1; }
        else if (!txv && val) b._val = 1;
      }
    }
    out.bills.forEach(function (b) {
      if (!b.txv && b.value) { var tx = b.igst + b.cgst + b.sgst + b.cess; b.txv = r2(b.value - tx); }   /* only the bill value given: taxable = value - tax */
      delete b._rate; delete b._val;
    });
    return out;
  }
  /* Tally Day Book XML -> the same bills (purchase and debit note vouchers only) */
  function tally(texts) {
    if (!TI || !TI.purchases) return { bills: [], skipped: [], read: 0 };
    var P = TI.purchases(texts), out = { bills: [], skipped: [], read: P.read, company: P.company, left: P.left };
    P.bills.forEach(function (b) {
      var g = g15(b.gstin), skip = function (why) { out.skipped.push({ sheet: 'Tally', row: b.vno, why: why, txt: [b.name, g, b.no].filter(Boolean).join(' · ') }); };
      if (!g) return skip('nogstin');
      if (!gstinOk(g)) return skip('chk');
      if (!b.no) return skip('nono');
      out.bills.push({ gstin: g, name: b.name, kind: b.kind, no: b.no, date: b.date, txv: b.txv, igst: b.igst, cgst: b.cgst, sgst: b.sgst, cess: b.cess, value: b.value, src: 'Tally ' + b.vtype + ' ' + b.vno });
    });
    return out;
  }

  /* ---------- the match ----------
     two: 2B rows; mine: bills { gstin, name, kind, no, date, txv, igst, cgst, sgst, cess, id? }
     opts: { tol (rupees), numdiff (true: same supplier + amount with another number is "number differs"), cess (false: leave cess out),
     from, to (only bills of these dates count as missing from 2B) } */
  function match(two, mine, opts) {
    opts = opts || {};
    var tol = +opts.tol || 0, withCess = opts.cess !== false, nd = opts.numdiff !== false, from = opts.from || '', to = opts.to || '';
    var tax = function (x) { return r2(Math.abs(x.igst) + Math.abs(x.cgst) + Math.abs(x.sgst) + (withCess ? Math.abs(x.cess || 0) : 0)); };
    var stax = function (x) { return x.kind === 'cn' ? -tax(x) : tax(x); };
    var inRange = function (d) { return (!from || (d && d >= from)) && (!to || (d && d <= to)); };
    two = (two || []).filter(function (x) { return x.sec !== 'isd'; });
    var used = {}, res = { ok: [], diff: [], numdiff: [], only2b: [], onlybooks: [], noitc: [], nofile: [], sugg: [], t2b: 0, tbooks: 0, tok: 0 };
    var idx = {}; mine.forEach(function (b, i) { var k = b.gstin + '|' + b.kind + '|' + nkey(b.no); (idx[k] = idx[k] || []).push(i); });
    /* pairs the person joined by hand ("Use this match"): 2B line key -> bill key (pairKey); used first, marked byYou */
    var pairs = opts.pairs || {}, byKey = {}, forced = {};
    mine.forEach(function (b, i) { var k = pairKey(b); if (byKey[k] == null) byKey[k] = i; });
    two.forEach(function (x, j) { var bk = pairs[pairKey(x)], i = bk != null ? byKey[bk] : null; if (i != null && !used[i]) { used[i] = 1; forced[j] = i; } });
    var bySup = {}; mine.forEach(function (b, i) { (bySup[b.gstin + '|' + b.kind] = bySup[b.gstin + '|' + b.kind] || []).push(i); });
    two.forEach(function (x, j) {
      res.t2b += x.itc ? stax(x) : 0;
      if (!x.itc) res.noitc.push(x);
      var k = x.gstin + '|' + x.kind + '|' + nkey(x.no), hit = forced[j] != null ? forced[j] : (idx[k] || []).filter(function (i) { return !used[i]; })[0], mark = forced[j] != null;
      if (hit == null) {
        if (nd) {   /* same supplier, same tax and taxable value, another number: the one with the same date first */
          var c = (bySup[x.gstin + '|' + x.kind] || []).filter(function (i) { var b = mine[i]; return !used[i] && Math.abs(tax(b) - tax(x)) <= tol && Math.abs(Math.abs(b.txv) - Math.abs(x.txv)) <= tol; });
          hit = c.filter(function (i) { return mine[i].date === x.date; })[0]; if (hit == null) hit = c[0];
          if (hit != null) { used[hit] = 1; res.numdiff.push({ b: mine[hit], x: x }); return; }
        }
        res.only2b.push(x); return;
      }
      used[hit] = 1;
      var b = mine[hit], dt = Math.abs(Math.abs(b.txv) - Math.abs(x.txv)), dx = Math.abs(tax(b) - tax(x)), dh = Math.abs(Math.abs(b.igst) - Math.abs(x.igst)) > tol;
      if (dt <= tol && dx <= tol && !dh && (b.date === x.date || !x.date || !b.date)) { res.ok.push(mark ? { b: b, x: x, byYou: 1 } : { b: b, x: x }); res.tok += x.itc ? stax(x) : 0; }
      else res.diff.push({ b: b, x: x, byYou: mark ? 1 : 0, why: [dt > tol || dx > tol ? 'amt' : '', dh && dx <= tol ? 'head' : '', b.date !== x.date && x.date && b.date ? 'date' : ''].filter(Boolean) });
    });
    mine.forEach(function (b, i) { if (!inRange(b.date)) return; if (!used[i]) res.onlybooks.push(b); res.tbooks += stax(b); });
    var in2b = {}; two.forEach(function (x) { in2b[x.gstin] = 1; });
    var sup = {};
    res.onlybooks.forEach(function (b) { if (b.gstin && !in2b[b.gstin]) { var s = sup[b.gstin] || (sup[b.gstin] = { gstin: b.gstin, name: b.name, n: 0, tax: 0 }); s.n++; s.tax = r2(s.tax + tax(b)); } });
    res.nofile = Object.keys(sup).map(function (k) { return sup[k]; });
    res.t2b = r2(res.t2b); res.tbooks = r2(res.tbooks); res.tok = r2(res.tok); res.tax = tax;
    res.sugg = suggest(res, tax);
    return res;
  }
  /* a 2B line or a bill as one short key, for pairs the person joins by hand: GSTIN, kind, number, date */
  function pairKey(x) { return g15(x.gstin) + '|' + x.kind + '|' + nkey(x.no) + '|' + (x.date || ''); }
  /* the running number in a bill number: "INV/26-27/0045" -> "45" (the last group of digits, leading zeros dropped) */
  function lastNum(no) { var m = String(no || '').match(/(\d+)\D*$/); return m ? m[1].replace(/^0+/, '') : ''; }
  function days(a, b) { return Math.abs((Date.parse(a) - Date.parse(b)) / 864e5); }
  /* "probably this bill": a line only in 2B and a bill only in the books, same supplier GSTIN and kind, that look like one bill:
     - same running number written another way (INV/045 and 45) with the amount close (within Re 1 or 2%) or the date within 15 days;
     - same amount (taxable and tax within Re 1) with another number, when "Bill number differs" is off or the allowed difference is Re 0;
     - same number with the amount a little off. Each line and bill is offered once, the closest first. Nothing changes until the
     person taps "Use this match" or "Correct my bill number". why: no (number written differently), amt (amount), date. */
  function suggest(res, tax) {
    var out = [], cand = [], B2 = res.onlybooks, grp = {};
    B2.forEach(function (b, i) { var k = g15(b.gstin) + '|' + b.kind; (grp[k] = grp[k] || []).push(i); });
    res.only2b.forEach(function (x, j) {
      if (!x.gstin) return;
      (grp[g15(x.gstin) + '|' + x.kind] || []).forEach(function (i) {
        var b = B2[i];
        var sameNo = nkey(b.no) === nkey(x.no) && nkey(b.no) !== '', ln = lastNum(b.no), alike = sameNo || (ln && ln === lastNum(x.no)) ||
          (nkey(b.no).length >= 3 && nkey(x.no).length >= 3 && (nkey(b.no).indexOf(nkey(x.no)) >= 0 || nkey(x.no).indexOf(nkey(b.no)) >= 0));
        var dt = Math.abs(Math.abs(b.txv) - Math.abs(x.txv)), dx = Math.abs(tax(b) - tax(x)), big = Math.max(Math.abs(x.txv), Math.abs(b.txv));
        var same = dt <= 1 && dx <= 1, close = dt <= Math.max(1, big * 0.02) && dx <= Math.max(1, tax(x) * 0.02 + 1);
        var dd = b.date && x.date ? days(b.date, x.date) : 0, near = dd <= 15;
        var ok = alike ? (same || close || near) && (close || near) : same && near;
        if (!ok) return;
        var why = [sameNo ? '' : 'no', same ? '' : 'amt', b.date && x.date && b.date !== x.date ? 'date' : ''].filter(Boolean);
        if (!why.length) return;
        cand.push({ j: j, i: i, s: (alike ? 4 : 0) + (sameNo ? 2 : 0) + (same ? 3 : close ? 1 : 0) + (dd === 0 ? 2 : near ? 1 - dd / 30 : 0), why: why });
      });
    });
    cand.sort(function (a, b) { return b.s - a.s; });
    var uj = {}, ui = {};
    cand.forEach(function (c) { if (uj[c.j] || ui[c.i]) return; uj[c.j] = ui[c.i] = 1; out.push({ x: res.only2b[c.j], b: B2[c.i], why: c.why }); });
    return out;
  }

  /* ---------- supplier follow-up: one entry per supplier, never sent by itself ---------- */
  function followUp(res) {
    var S = {};
    function one(g, nm) { return S[g] || (S[g] = { gstin: g, name: nm || '', miss: [], diff: [] }); }
    res.onlybooks.forEach(function (b) { if (b.gstin) one(b.gstin, b.name).miss.push(b); });
    res.diff.forEach(function (p) { var s = one(p.x.gstin, p.x.name || p.b.name); s.diff.push(p); if (!s.name) s.name = p.b.name; });
    return Object.keys(S).map(function (k) { return S[k]; }).sort(function (a, b) { return (b.miss.length + b.diff.length) - (a.miss.length + a.diff.length) || key(a.name).localeCompare(key(b.name)); });
  }
  /* the message, in words: W = function (key, values) giving the reader's language; money = amount as text; date = date as text */
  function message(s, me, W, money, date) {
    var L = [W('g2.fu.hi', { n: s.name || s.gstin })];
    if (s.miss.length) {
      L.push(''); L.push(W('g2.fu.miss', { g: me.gstin || '' }));
      s.miss.forEach(function (b) { L.push('- ' + W('g2.fu.line', { no: b.no, d: date(b.date), v: money(b.txv), x: money(Math.abs(b.igst) + Math.abs(b.cgst) + Math.abs(b.sgst) + Math.abs(b.cess || 0)) }) + (b.kind === 'cn' ? ' (' + W('g2.fu.cn') + ')' : '')); });
      L.push(W('g2.fu.ask'));
    }
    if (s.diff.length) {
      L.push(''); L.push(W('g2.fu.diff'));
      s.diff.forEach(function (p) { L.push('- ' + W('g2.fu.dline', { no: p.b.no, a: money(p.b.txv), b: money(p.x.txv) })); });
      L.push(W('g2.fu.ask2'));
    }
    L.push(''); L.push(W('g2.fu.thanks')); if (me.name) L.push(me.name);
    return L.join('\n');
  }

  /* ---------- the combined report: [sheet name, rows] for NS.xlsx.write ---------- */
  function report(res, info, W) {
    var tax = res.tax || function (x) { return r2(Math.abs(x.igst) + Math.abs(x.cgst) + Math.abs(x.sgst) + Math.abs(x.cess || 0)); };
    var one = function (x) { return [x.name || '', x.gstin, x.no, x.date, r2(x.txv), r2(Math.abs(x.igst)), r2(Math.abs(x.cgst)), r2(Math.abs(x.sgst)), r2(Math.abs(x.cess || 0)), tax(x)]; };
    var H1 = [W('g2.c.sup'), 'GSTIN', W('g2.c.no'), W('g2.c.date'), W('g2.c.txv'), 'IGST', 'CGST', 'SGST', W('g2.x.cess'), W('g2.c.tax')];
    var pair = function (p) { return [p.x.name || p.b.name || '', p.x.gstin, p.b.no, p.x.no, p.b.date, p.x.date, r2(p.b.txv), r2(p.x.txv), tax(p.b), tax(p.x), r2(tax(p.x) - tax(p.b)), (p.why || []).map(function (w) { return W('g2.why.' + w); }).join(', ')]; };
    var H2 = [W('g2.c.sup'), 'GSTIN', W('g2.x.nob'), W('g2.x.no2'), W('g2.x.dateb'), W('g2.x.date2'), W('g2.c.txvb'), W('g2.c.txv2'), W('g2.c.taxb'), W('g2.c.tax2'), W('g2.x.gap'), W('g2.c.why')];
    var lists = {
      diff: [H2].concat(res.diff.map(pair)), only2b: [H1.concat([W('g2.c.itc')])].concat(res.only2b.map(function (x) { return one(x).concat([x.itc ? 'Y' : 'N']); })),
      onlybooks: [H1].concat(res.onlybooks.map(one)), nofile: [[W('g2.c.sup'), 'GSTIN', W('g2.c.bills'), W('g2.c.tax')]].concat(res.nofile.map(function (s) { return [s.name, s.gstin, s.n, s.tax]; })),
      numdiff: [H2].concat(res.numdiff.map(pair)), sugg: [H2].concat((res.sugg || []).map(pair)), noitc: [H1.concat([W('g2.c.rsn')])].concat(res.noitc.map(function (x) { return one(x).concat([x.rsn || '']); })), ok: [H2].concat(res.ok.map(pair))
    };
    var sum = [[W('g2.x.what'), W('g2.x.val')], [W('g2.x.gstin'), info.gstin || ''], [W('g2.x.period'), info.period || ''], [W('g2.x.regsrc'), info.src || ''], [W('g2.x.made'), info.date || ''], ['', ''],
      [W('g2.k.2b'), res.t2b], [W('g2.k.books'), res.tbooks], [W('g2.k.ok'), res.tok], ['', '']];
    ORDER.forEach(function (id) { sum.push([W('g2.s.' + id), (lists[id].length - 1)]); });
    sum.push(['', '']); sum.push([W('g2.x.note'), '']);
    var out = [[W('g2.x.sum'), sum, [44, 26]]];
    ORDER.forEach(function (id) { out.push([W('g2.s.' + id).slice(0, 31).replace(/[\\\/?*\[\]:]/g, ' '), lists[id]]); });
    return { sheets: out, lists: lists };
  }
  var ORDER = ['diff', 'sugg', 'only2b', 'onlybooks', 'nofile', 'numdiff', 'noitc', 'ok'];

  /* ---------- sample files (made up; names say "Sample") ---------- */
  function gst(state, pan, ent) { var g = state + pan + ent + 'Z'; return g + gstinCheck(g); }
  function sample() {
    var me = gst('03', 'AAACS1234K', '1');   /* the sample business in Punjab */
    var S = [['Sample Steel Traders', gst('03', 'AAFCS5678L', '1')], ['Sample Paints Pvt Ltd', gst('07', 'AABCP4321M', '1')], ['Sample Packaging Co', gst('03', 'AAGFP8765N', '1')], ['Sample Transport Services', gst('06', 'AAHFT2468P', '1')], ['Sample Electricals', gst('03', 'ABCPE1357Q', '1')]];
    function inv(i, no, dt, txv, rate, opt) {
      var inter = S[i][1].slice(0, 2) !== '03', tax = r2(txv * rate / 100), v = { inum: no, dt: dt, val: r2(txv + tax), pos: '03', rev: 'N', itcavl: (opt && opt.itc) || 'Y', rsn: (opt && opt.rsn) || '', typ: 'R', items: [{ num: 1, rt: rate, txval: txv, igst: inter ? tax : 0, cgst: inter ? 0 : r2(tax / 2), sgst: inter ? 0 : r2(tax - r2(tax / 2)), cess: 0 }] };
      return v;
    }
    var b2b = [
      { ctin: S[0][1], trdnm: S[0][0], supfildt: '11-05-2026', supprd: '042026', inv: [inv(0, 'SST/101', '03-04-2026', 50000, 18), inv(0, 'SST/115', '18-04-2026', 22000, 18), inv(0, 'SST/128', '27-04-2026', 15000, 18)] },
      { ctin: S[1][1], trdnm: S[1][0], supfildt: '10-05-2026', supprd: '042026', inv: [inv(1, 'PP-2026-0045', '09-04-2026', 34000, 18), inv(1, 'PP-2026-0052', '21-04-2026', 12000, 18)] },
      { ctin: S[2][1], trdnm: S[2][0], supfildt: '11-05-2026', supprd: '042026', inv: [inv(2, '77', '12-04-2026', 8000, 12), inv(2, '81', '25-04-2026', 6500, 12)] },
      { ctin: S[3][1], trdnm: S[3][0], supfildt: '09-05-2026', supprd: '042026', inv: [inv(3, 'TR/26/009', '15-04-2026', 4000, 18, { itc: 'N', rsn: 'POS and supplier state are same but recipient state is different' })] }
    ];
    var cdnr = [{ ctin: S[0][1], trdnm: S[0][0], supfildt: '11-05-2026', supprd: '042026', nt: [{ ntnum: 'SST/CN/07', dt: '29-04-2026', typ: 'C', val: 2360, pos: '03', rev: 'N', itcavl: 'Y', suptyp: 'R', items: [{ num: 1, rt: 18, txval: 2000, igst: 0, cgst: 180, sgst: 180, cess: 0 }] }] }];
    var twob = { data: { gstin: me, rtnprd: '042026', version: 'GST3.1.6', gendt: '14-05-2026', docdata: { b2b: b2b, cdnr: cdnr } }, chksum: 'SAMPLE' };
    var H = ['Date', 'Voucher No.', 'Particulars', 'GSTIN/UIN', 'Supplier Invoice No.', 'Supplier Invoice Date', 'Voucher Type', 'Taxable Value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess', 'Invoice Value'];
    function line(i, vno, no, dt, txv, rate, type) { var inter = S[i][1].slice(0, 2) !== '03', tax = r2(txv * rate / 100), h = r2(tax / 2); return [dt, vno, S[i][0], S[i][1], no, dt, type || 'Purchase', txv, inter ? tax : 0, inter ? 0 : h, inter ? 0 : r2(tax - h), 0, r2(txv + tax)]; }
    var reg = [['Sample Business (made-up figures)'], ['Purchase Register 1-Apr-2026 to 30-Apr-2026'], [], H,
      line(0, 'P/1', 'SST/101', '03-04-2026', 50000, 18), line(0, 'P/9', 'SST/115', '18-04-2026', 22000, 18), line(0, 'P/14', 'SST/128', '27-04-2026', 15500, 18),
      line(1, 'P/4', 'PP/45', '09-04-2026', 34000, 18), line(1, 'P/11', 'PP-2026-0052', '21-04-2026', 12000, 18),
      line(2, 'P/6', '77', '12-04-2026', 8000, 12), line(3, 'P/8', 'TR/26/009', '15-04-2026', 4000, 18),
      line(4, 'P/12', 'SE/554', '22-04-2026', 9000, 18), line(4, 'P/16', 'SE/561', '28-04-2026', 3500, 18),
      line(0, 'DN/1', 'SST/CN/07', '29-04-2026', 2000, 18, 'Debit Note'), ['', '', 'Grand Total', '', '', '', '', 160000, '', '', '', '', '']];
    return { me: me, name: 'Sample Business', twob: twob, register: reg, regName: 'Sample purchase register April 2026.csv' };
  }
  /* rows -> CSV text (Indian number format is not used: plain 1234.50, so Excel reads every copy the same) */
  function csv(rows) { return rows.map(function (r) { return r.map(function (v) { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n') + '\r\n'; }
  /* CSV text -> rows (comma, semicolon or tab; quotes) */
  function readCsv(text) {
    text = String(text || '').replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '', sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.indexOf('\t') >= 0 && first.indexOf(',') < 0 ? '\t' : ',');
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  var API = { read2b: read2b, read2bSheets: read2bSheets, join: join, range: range, register: register, tally: tally, layout: layout, fieldOf: fieldOf, FIELDS: FIELDS, sig: sig,
    match: match, followUp: followUp, message: message, report: report, ORDER: ORDER, sample: sample, csv: csv, readCsv: readCsv, gstinOk: gstinOk, nkey: nkey, iso: iso, pairKey: pairKey, suggest: suggest, lastNum: lastNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.NSG2 = API;
})(typeof window !== 'undefined' ? window : this);
