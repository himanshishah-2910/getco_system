/* GETCO Cost Records engine — parsers (8 base Excel files) + Part C-1, C-2, D-2 computation with full trace.
   Works in the browser (window.GETCO) and in Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GETCO = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- helpers ----------
  const num = v => { if (typeof v === 'number') return isFinite(v) ? v : 0; if (v == null || v === '') return 0; const n = parseFloat(String(v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const str = v => (v == null ? '' : String(v)).trim();
  const norm = v => str(v).replace(/_x[0-9a-f]{4}_/gi, ' ').toUpperCase().replace(/[^A-Z0-9]/g, ''); // _x000a_ = Excel's coded line break
  const round0 = x => Math.round(x + (x >= 0 ? 1e-9 : -1e-9));
  const sum = a => a.reduce((s, x) => s + x, 0);
  const div0 = (a, b) => (b ? a / b : 0);

  function sheetRows(XLSX, ws) { return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false }); }
  // CTX is set by parseFile(): the file's saved format profile (sheet, header row, column per field, scale) and header synonyms.
  let CTX = null;
  const reEsc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sc = v => v * ((CTX && CTX.scale) || 1);
  const synRe = (k, re) => [re].concat(((CTX && CTX.syn && CTX.syn[k]) || []).filter(Boolean).map(t => new RegExp('^' + reEsc(String(t).toLowerCase().trim()) + '$')));
  function findHeader(rows, tests, maxScan = 40) {
    if (CTX) CTX.tests = tests;
    const f = CTX && CTX.fmt;
    if (f && f.cols && f.headerRow != null && Object.keys(tests).every(k => f.cols[k] != null)) {
      const idx = {}; for (const k of Object.keys(tests)) idx[k] = +f.cols[k];
      const row = +f.headerRow; CTX.found = { row, idx, header: rows[row] || [] }; return { row, idx };
    }
    const T = {}; for (const [k, re] of Object.entries(tests)) T[k] = synRe(k, re);
    for (let i = 0; i < Math.min(rows.length, maxScan); i++) {
      const r = (rows[i] || []).map(x => str(x).toLowerCase().trim());
      const idx = {};
      let ok = true;
      for (const [k, res] of Object.entries(T)) {
        const j = r.findIndex(c => res.some(re => re.test(c)));
        if (j < 0) { ok = false; break; }
        idx[k] = j;
      }
      if (ok) { if (CTX) CTX.found = { row: i, idx, header: rows[i] }; return { row: i, idx }; }
    }
    return null;
  }

  // ---------- costing heads ----------
  const CH = {
    'REVENUEFROMOPERATIONS': 'rev61', 'OTHEROPERATINGINCOME': 'rev62',
    'COSTOFREPAIRSMAINTENANCEDIRECT': 'rm', 'COSTOFUTILITIESCONSUMEDSPECIFYDETAILSASPER2B': 'util',
    'DIRECTEXPENSESOUTSOURCEDSUBSTATIONMAINTAINANCE': 'dexp', 'COSTOFDIRECTEMPLOYEESDIRECTEXPENSES': 'emp',
    'COSTOFOTHERPRODUCTIONOVERHEADS': 'opoh', 'COSTOFDEPRECIATIONORAMORTIZATIONDIRECT': 'dep',
    'COSTOFFINANCECHARGES': 'fin', 'NONCOSTINCOME': 'nci', 'NONCOSTEXPENSE': 'nce'
  };
  const CH_LABEL = { rev61: 'Revenue from Operations', rev62: 'Other Operating Income', rm: 'Repairs & Maintenance', util: 'Utilities', dexp: 'Direct Expenses (outsourced S/S maintenance)', emp: 'Direct Employees', opoh: 'Other Production Overheads', dep: 'Depreciation', fin: 'Finance Charges', nci: 'Non Cost Income', nce: 'Non Cost Expense' };
  const chKey = s => CH[norm(s)] || null;

  const LINES = [
    ['mat', 1, 'Materials Consumed'], ['util', 2, 'Utilities'], ['emp', 3, 'Direct Employees Cost'], ['dexp', 4, 'Direct Expenses'],
    ['css', 5, 'Consumable Stores and Spares'], ['rm', 6, 'Repairs and Maintenance'], ['qc', 7, 'Quality Control Expenses'],
    ['rd', 8, 'Research and Development Expenses'], ['tk', 9, 'Technical know-how Fee / Royalty'], ['dep', 10, 'Depreciation/Amortization'],
    ['ooh', 11, 'Other Overheads'], ['isp', 12, 'Industry Specific Operating Expenses'], ['total', 13, 'Total (1 to 12)'],
    ['rec', 14, 'Less: Credits for Recoveries, if any'], ['cosp', 15, 'Cost of Services provided (13 - 14)'],
    ['outs', 16, 'Cost of Outsourced/Contractual Services'], ['tsa', 17, 'Total Services available'],
    ['capt', 18, 'Less: Self/Captive Consumption'], ['oadj', 19, 'Other Adjustments (if any)'], ['coss', 20, 'Cost of Services Sold (17-18 + 19)'],
    ['adm', 21, 'Administrative Overheads'], ['sd', 22, 'Selling and Distribution Overheads'], ['csbf', 23, 'Cost of Sales before Finance Charges (20+21+22)'],
    ['fin', 24, 'Finance Cost'], ['cos', 25, 'Cost of Sales (23 + 24)'], ['nsr', 26, 'Net Sales Realization (Net of Taxes and Duties)'],
    ['margin', 27, 'Margin [Profit/(Loss) as per Cost Accounts] (26 - 25)']
  ];
  const INPUT_LINES = ['mat', 'util', 'emp', 'dexp', 'css', 'rm', 'qc', 'rd', 'tk', 'dep', 'ooh', 'isp', 'adm', 'sd', 'fin', 'nsr'];
  function finishLines(o) {
    const g = k => o[k] || 0;
    o.total = g('mat') + g('util') + g('emp') + g('dexp') + g('css') + g('rm') + g('qc') + g('rd') + g('tk') + g('dep') + g('ooh') + g('isp');
    o.rec = 0; o.cosp = o.total - o.rec; o.outs = 0; o.tsa = o.cosp + o.outs; o.capt = 0; o.oadj = 0; o.coss = o.tsa - o.capt + o.oadj;
    o.csbf = o.coss + g('adm') + g('sd'); o.cos = o.csbf + g('fin'); o.margin = g('nsr') - o.cos;
    return o;
  }

  // =====================================================================
  // PARSERS — each returns a compact JSON extract
  // =====================================================================
  const parsers = {};

  parsers.tb = function (XLSX, wb, masters) {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = sheetRows(XLSX, ws);
    const h = findHeader(rows, { head: /^head$/, loc: /^loc$/, dr: /^debit$/, cr: /^credit$/, cl: /^closing/ });
    if (!h) throw new Error('Trial Balance: header row (Head, Loc, Debit, Credit, Closing_Bal) not found');
    const keep = new Set(Object.keys(masters.tbMap));
    const out = []; let n = 0; const title = rows.slice(0, 6).map(r => (r || []).filter(c => c != null).join(' ')).join(' | ');
    const g = { 10: {}, 12: {} }; let hasGroup = false;
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r) continue;
      const head = num(r[h.idx.head]); const loc = r[h.idx.loc];
      if (!head || loc == null || loc === '') continue;
      const hs = String(Math.round(head));
      const dr = sc(num(r[h.idx.dr])), cr = sc(num(r[h.idx.cr])), cl = sc(num(r[h.idx.cl]));
      const L = Math.round(num(loc));
      if (head === 10 || head === 12) hasGroup = true;
      else if (head >= 10000 && head < 11000) { const a = g[10][L] || (g[10][L] = [0, 0, 0]); a[0] += dr; a[1] += cr; a[2] += cl; }
      else if (head >= 12000 && head < 13000) { const a = g[12][L] || (g[12][L] = [0, 0, 0]); a[0] += dr; a[1] += cr; a[2] += cl; }
      if (!(keep.has(hs) || head >= 60000 || head === 10 || head === 12)) continue;
      if (!dr && !cr && !cl) continue;
      out.push([Math.round(head), L, dr, cr, cl]); n++;
    }
    if (!hasGroup) for (const gg of [10, 12]) for (const [L, a] of Object.entries(g[gg])) out.push([gg, +L, a[0], a[1], a[2]]);
    return { rows: out, title, count: n, groupsFrom: hasGroup ? 'group rows' : 'summed 10xxx / 12xxx heads' };
  };

  parsers.capacity = function (XLSX, wb, masters, opts = {}) {
    let name = opts.sheet;
    if (!name) {
      const cands = wb.SheetNames.filter(s => /mar/i.test(s));
      name = cands.length ? cands[cands.length - 1] : wb.SheetNames[0];
    }
    const rows = sheetRows(XLSX, wb.Sheets[name]);
    const h = findHeader(rows, { circle: /^circle$/, div: /^division$/, rating: /^rating/ });
    if (!h) throw new Error('Capacity: header (Circle, Division, Rating) not found in sheet ' + name);
    const agg = {}; let n = 0;
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || r[h.idx.div] == null) continue;
      const k = str(r[h.idx.circle]) + '|' + str(r[h.idx.div]);
      agg[k] = (agg[k] || 0) + num(r[h.idx.rating]) * 1000; n++;
    }
    return { sheet: name, sheets: wb.SheetNames, rows: Object.entries(agg).map(([k, v]) => [...k.split('|'), v]), count: n };
  };

  parsers.units = function (XLSX, wb) {
    const name = wb.SheetNames.find(s => /^units/i.test(s.trim())) || wb.SheetNames[0];
    const rows = sheetRows(XLSX, wb.Sheets[name]);
    let tot = -1;
    const reTot = synRe('total', /total units upto/i), reDesc = synRe('desc', /^description$/i), reVal = synRe('value', /interface units/i);
    for (let i = 0; i < rows.length; i++) if ((rows[i] || []).some(c => reTot.some(re => re.test(str(c).toLowerCase())))) tot = i;
    let descRow = -1, valRow = -1;
    for (let i = Math.max(0, tot); i < rows.length; i++) {
      const r = rows[i] || [];
      if (descRow < 0 && r.some(c => reDesc.some(re => re.test(str(c).toLowerCase())))) descRow = i;
      else if (descRow >= 0 && r.some(c => reVal.some(re => re.test(str(c).toLowerCase())))) { valRow = i; break; }
    }
    if (descRow < 0 || valRow < 0) throw new Error('Units: "Total Units upto" block with DESCRIPTION / INTERFACE UNITS rows not found');
    const out = []; const d = rows[descRow], v = rows[valRow];
    for (let j = 0; j < d.length; j++) {
      const nm = str(d[j]); if (!nm || reDesc.some(re => re.test(nm.toLowerCase()))) continue;
      out.push([nm, num(v[j])]);
    }
    return { sheet: name, rows: out };
  };

  parsers.payroll = function (XLSX, wb) {
    let ws = null, rows = null, h = null;
    for (const s of wb.SheetNames) {
      rows = sheetRows(XLSX, wb.Sheets[s]);
      h = findHeader(rows, { org: /^organization_name$/, basic: /^basic$/, da: /^da$/, gross: /^gross_earning$/ }, 10);
      if (h) { ws = s; break; }
    }
    if (!h) throw new Error('Payroll: header (ORGANIZATION_NAME, BASIC, DA, GROSS_EARNING) not found');
    const agg = {}; let n = 0, total = 0;
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || !r[h.idx.org]) continue;
      const parts = str(r[h.idx.org]).split(':');
      const code = str(parts[0]); const loc = code.slice(0, 6);
      const org = parts.length >= 3 ? parts.slice(1, -1).join(':').trim() : str(parts[1]);
      const t = sc(num(r[h.idx.gross]) + 0.12 * (num(r[h.idx.basic]) + num(r[h.idx.da])));
      const k = loc + '|' + org;
      if (!agg[k]) agg[k] = [loc, org, 0, 0];
      agg[k][2] += t; agg[k][3] += 1; n++; total += t;
    }
    return { sheet: ws, rows: Object.values(agg), count: n, total };
  };

  parsers.assets = function (XLSX, wb) {
    const rows = sheetRows(XLSX, wb.Sheets[wb.SheetNames[0]]);
    const h = findHeader(rows, { loc: /^loc/, ss: /^ss$/, close: /closing bal/, dep: /depri for the year/, acc: /depri closing/ });
    if (!h) throw new Error('Asset register: header (Loc No, SS, Asset Closing Balance, Depri for the Year, Depri Closing) not found');
    const agg = {}; let loc = null, ss = null, n = 0;
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r) continue;
      if (/total/i.test(str(r[h.idx.loc])) || /total/i.test(str(r[h.idx.ss]))) continue;
      if (r[h.idx.loc] != null && r[h.idx.loc] !== '') loc = Math.round(num(r[h.idx.loc]));
      if (r[h.idx.ss] != null && r[h.idx.ss] !== '') ss = Math.round(num(r[h.idx.ss]));
      if (loc == null || ss == null) continue;
      const k = loc + '-' + ss;
      if (!agg[k]) agg[k] = [k, 0, 0, 0];
      agg[k][1] += sc(num(r[h.idx.close])); agg[k][2] += sc(num(r[h.idx.dep])); agg[k][3] += sc(num(r[h.idx.acc])); n++;
    }
    return { rows: Object.values(agg), count: n };
  };

  parsers.ssreport = function (XLSX, wb) {
    const rows = sheetRows(XLSX, wb.Sheets[wb.SheetNames[0]]);
    const h = findHeader(rows, { loc: /^location id$/, cls: /^ss_class$/, sub: /^sub location id$/, name: /^sub location name$/ });
    if (!h) throw new Error('Asset SS Location Report: header (Location ID, ss_class, Sub Location ID, Sub Location Name) not found');
    const out = [];
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || r[h.idx.loc] == null) continue;
      // some rows shift left when ss_class is blank: detect by type
      let cls = r[h.idx.cls], sub = r[h.idx.sub], name = r[h.idx.name];
      if (typeof cls === 'string' && !/^\d+$/.test(cls)) { // shifted row
        cls = null; sub = r[h.idx.cls + 1]; name = r[h.idx.cls + 2];
      }
      out.push([Math.round(num(r[h.idx.loc])) + '-' + Math.round(num(sub)), cls == null ? null : num(cls), str(name)]);
    }
    return { rows: out };
  };

  parsers.rpt = function (XLSX, wb) {
    const name = wb.SheetNames.find(s => /^working$/i.test(s.trim())) || wb.SheetNames.find(s => /perfoma-?20|proforma-?20/i.test(s)) || wb.SheetNames[0];
    const rows = sheetRows(XLSX, wb.Sheets[name]);
    const h = findHeader(rows, { circle: /name of circle/, div: /name of division/, ss: /name of ss/, amt: /amount paid/ });
    if (!h) throw new Error('RPT Details: header (Name of Circle, Name of Division, Name of SS, Amount paid) not found in ' + name);
    const agg = {};
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || r[h.idx.div] == null) continue;
      const a = sc(num(r[h.idx.amt])); if (!a) continue;
      const k = str(r[h.idx.circle]) + '\u0001' + str(r[h.idx.div]) + '\u0001' + str(r[h.idx.ss]);
      agg[k] = (agg[k] || 0) + a;
    }
    return { sheet: name, rows: Object.entries(agg).map(([k, v]) => [...k.split('\u0001'), v]) };
  };

  parsers.pl = function (XLSX, wb) {
    const name = wb.SheetNames.find(s => /^p&l ind as$/i.test(s.trim())) || wb.SheetNames.find(s => /p&l/i.test(s)) || (CTX && CTX.fmt && CTX.fmt.sheet ? wb.SheetNames[0] : null);
    if (!name) throw new Error('P&L: sheet "P&L Ind AS" not found');
    const rows = sheetRows(XLSX, wb.Sheets[name]);
    const rePbt = synRe('pbt', /profit before exceptional items and tax/i);
    let row = rows.find(r => (r || []).some(c => rePbt.some(re => re.test(str(c).toLowerCase()))));
    if (!row) row = rows.find(r => (r || []).some(c => /profit before tax/i.test(str(c))));
    if (!row) throw new Error('P&L: "Profit before exceptional items and tax" row not found');
    const li = row.findIndex(c => /profit before/i.test(str(c)));
    const nums = row.slice(li + 1).filter(c => typeof c === 'number');
    let unit = 'lakhs';
    for (const r of rows.slice(0, 10)) for (const c of (r || [])) if (/in\s*lakh/i.test(str(c))) unit = 'lakhs';
    const out = { sheet: name, cur: nums[0] || 0, prev: nums[1] || 0, unit };
    // ---- P&L lines that carry a note number (down to profit before tax)
    const hi = rows.findIndex(r => (r || []).some(c => /^note\s*no/i.test(str(c))));
    const pbtI = rows.indexOf(row);
    if (hi >= 0) {
      const H = rows[hi]; const cN = H.findIndex(c => /^note\s*no/i.test(str(c))); const cL = Math.max(0, H.findIndex(c => /particulars/i.test(str(c))));
      out.plLines = [];
      for (let i = hi + 1; i <= pbtI; i++) { const r = rows[i] || []; const nt = num(r[cN]); if (nt && str(r[cL])) out.plLines.push({ label: str(r[cL]), note: nt, cur: num(r[cN + 1]), prev: num(r[cN + 2]) }); }
    }
    // ---- Notes to Accounts: each note line = a row whose rupee column is SUMIF on the TB "Sub Group"
    const cellAt = (ws, r, c) => ws['!data'] ? ((ws['!data'][r] || [])[c] || null) : Array.isArray(ws[r]) ? (ws[r][c] || null) : (ws[XLSX.utils.encode_cell({ r, c })] || null);
    const nn = wb.SheetNames.find(s => /^notes to accounts-ii/i.test(s.trim())) || wb.SheetNames.find(s => /notes to accounts/i.test(s));
    const noteSet = new Set((out.plLines || []).map(l => l.note));
    if (nn && noteSet.size) {
      const ws = wb.Sheets[nn]; const last = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).e.r : 2000;
      out.notesSheet = nn; out.notes = []; let note = null, title = '', group = '';
      for (let r = 0; r <= last; r++) {
        const v = c => { const x = cellAt(ws, r, c); return x ? x.v : null; };
        const b = v(1), c = str(v(2)), d = str(v(3));
        if (typeof b === 'number' && c) { note = b; title = c; group = ''; continue; }
        if (note == null || !noteSet.has(note)) continue;
        const J = cellAt(ws, r, 9), G = cellAt(ws, r, 6);
        const isLine = J && J.f && /SUMIF/i.test(J.f);
        if (!isLine) { if (c && v(6) == null && !/particular/i.test(c)) group = c; continue; }
        const g = num(G && G.v), jv = num(J.v); const calc = Math.round(jv / 1e3) / 100;
        out.notes.push({ row: r + 1, note, title, group, label: c || d, subs: [d, c].filter(Boolean), cur: g, prev: num(v(7)), J: jv, manual: Math.round((g - calc) * 100) / 100, gf: G && G.f ? String(G.f) : '', ext: /\[\d+\]/.test(J.f) });
      }
    }
    // ---- the TB sheet of file 8: code, name, closing last year, closing this year, sub group, main group, note
    const tn = wb.SheetNames.find(s => /^trial balance/i.test(s.trim()));
    if (tn) {
      const tr = sheetRows(XLSX, wb.Sheets[tn]);
      const th = tr.findIndex(r => (r || []).some(c => /^account code$/i.test(str(c))));
      if (th >= 0) {
        const H = tr[th].map(c => str(c).toLowerCase()); const ix = re => H.findIndex(c => re.test(c));
        const cC = ix(/^account code$/), cN = ix(/^account head/), cS = ix(/^sub group/), cM = ix(/^main group/), cNo = ix(/^note$/);
        // closing-balance columns, newest date first (the sheet also keeps older years further right)
        const yr = c => { const m = /(\d{2})[./-](\d{2})[./-](\d{4})/.exec(c); return m ? +m[3] * 1e4 + +m[2] * 100 + +m[1] : 0; };
        const cls = H.map((c, j) => /^closing balance/.test(c) ? j : -1).filter(j => j >= 0).sort((a, b) => yr(H[b]) - yr(H[a]));
        const cCy = cls[0], cLy = cls.length > 1 ? cls[1] : -1; out.tbCols = { cy: H[cCy], ly: cLy >= 0 ? H[cLy] : '' };
        const subs = new Set((out.notes || []).flatMap(n => n.subs.map(x => x.toLowerCase().trim())));
        out.tbSheet = tn; out.tb = [];
        for (let i = th + 1; i < tr.length; i++) {
          const r = tr[i] || []; const code = num(r[cC]); if (!code) continue;
          const sub = str(r[cS]); const cy = num(r[cCy]), ly = cLy >= 0 ? num(r[cLy]) : 0;
          if (!((code >= 60000 && code < 80000) || subs.has(sub.toLowerCase()))) continue;
          if (!cy && !ly) continue;
          out.tb.push([Math.round(code), str(r[cN]), sub, str(r[cM]), r[cNo] == null ? '' : str(r[cNo]), cy, ly]);
        }
      }
    }
    return out;
  };
  // sheets of file 8 that the system reads (P&L, Notes, TB)
  const PL_SHEETS = names => [names.find(s => /^p&l ind as$/i.test(s.trim())) || names.find(s => /p&l/i.test(s) && !/quat|quart/i.test(s)), names.find(s => /^notes to accounts-ii/i.test(s.trim())) || names.find(s => /notes to accounts/i.test(s)), names.find(s => /^trial balance/i.test(s.trim()))].filter(Boolean);

  // fields each table file needs (for the column-mapping screen)
  const FIELDS = {
    tb: { head: 'TB head code', loc: 'Location code', dr: 'Debit', cr: 'Credit', cl: 'Closing balance' },
    capacity: { circle: 'Circle', div: 'Division', rating: 'Rating (MVA)' },
    payroll: { org: 'Organization name', basic: 'Basic', da: 'DA', gross: 'Gross earning' },
    assets: { loc: 'Location no.', ss: 'Sub-station no.', close: 'Asset closing balance', dep: 'Depreciation for the year', acc: 'Depreciation closing' },
    ssreport: { loc: 'Location ID', cls: 'ss_class (voltage)', sub: 'Sub location ID', name: 'Sub location name' },
    rpt: { circle: 'Name of circle', div: 'Name of division', ss: 'Name of sub-station', amt: 'Amount paid' },
    units: { total: 'Block title (e.g. "Total units upto")', desc: 'Row label "DESCRIPTION"', value: 'Row label "INTERFACE UNITS"' },
    pl: { pbt: 'Row label "Profit before exceptional items and tax"' }
  };
  const colLetter = j => { let s = ''; j++; while (j > 0) { const m = (j - 1) % 26; s = String.fromCharCode(65 + m) + s; j = Math.floor((j - 1) / 26); } return s; };
  // parse one upload with its saved format profile and synonyms; adds _info (sheet, header row, columns used)
  function parseFile(key, XLSX, wb, M, opt) {
    opt = opt || {}; const fmt = opt.fmt || null;
    CTX = { key, fmt, syn: opt.syn || {}, scale: (fmt && +fmt.scale) || 1, tests: null, found: null };
    try {
      let w = wb; if (fmt && fmt.sheet && wb.Sheets[fmt.sheet]) w = { SheetNames: [fmt.sheet], Sheets: wb.Sheets };
      const x = parsers[key](XLSX, w, M, fmt && fmt.sheet ? { sheet: fmt.sheet } : {});
      const f = CTX.found;
      x._info = { sheet: x.sheet || w.SheetNames[0], headerRow: f ? f.row + 1 : null, profile: !!fmt, scale: CTX.scale,
        cols: f ? Object.fromEntries(Object.entries(f.idx).map(([k, j]) => [k, { col: colLetter(j), head: str(f.header[j]) }])) : null };
      return x;
    } catch (e) {
      if (!e.code) { e.code = 'HEADER_NOT_FOUND'; e.fileKey = key; e.fields = Object.keys(FIELDS[key] || CTX.tests || {}); e.sheets = wb.SheetNames; e.table = !!CTX.tests; }
      throw e;
    } finally { CTX = null; }
  }
  // control totals for the file check card. prev = control totals of the previous quarter's run (optional)
  function controls(key, X, prev) {
    const x = X[key]; if (!x) return [];
    const L = v => Math.round(v / 1e3) / 100; const out = []; const add = (label, v, unit, level, note) => out.push({ label, v, unit, level: level || 'info', note: note || '' });
    const tbGroup = g => X.tb ? sum(X.tb.rows.filter(r => r[0] === g).map(r => r[4])) : null;
    if (key === 'tb') {
      add('Rows read', x.rows.length, 'rows'); add('Locations', new Set(x.rows.map(r => r[1])).size, '');
      const pbt = -sum(x.rows.filter(r => r[0] >= 60000 && r[0] < 80000).map(r => r[4])); add('Profit before tax from TB', L(pbt), '₹ lakh');
      add('GFA (group 10)', L(tbGroup(10)), '₹ lakh');
      if (X.pl) { const d = X.pl.cur - L(pbt); add('P&L profit before tax vs TB', Math.round(d * 100) / 100, '₹ lakh difference', Math.abs(d) < 1 ? 'ok' : 'warn', Math.abs(d) < 1 ? 'Agrees.' : 'P&L and TB profit do not agree.'); }
    }
    if (key === 'capacity') { add('Transformers', x.count, ''); add('Total capacity', Math.round(sum(x.rows.map(r => r[2]))), 'KVA'); add('Sheet used', x.sheet, ''); }
    if (key === 'units') {
      const t = sum(x.rows.map(r => r[1])); add('Columns read', x.rows.length, ''); add('Total units', Math.round(t / 10) / 100, 'MU');
      if (prev && prev.units != null) add('Versus previous quarter', Math.round((t - prev.units) / 10) / 100, 'MU more', t >= prev.units ? 'ok' : 'warn', t >= prev.units ? 'Upto-quarter units grew as expected.' : 'Upto-quarter units are LOWER than the previous quarter. Check the file.');
    }
    if (key === 'payroll') {
      add('Employees (rows)', x.count, ''); add('Salary total (gross + 12% of basic + DA)', L(x.total), '₹ lakh');
      if (prev && prev.payroll != null) add('Versus previous quarter', L(x.total - prev.payroll), '₹ lakh more', x.total >= prev.payroll ? 'ok' : 'warn', x.total >= prev.payroll ? 'Upto-quarter salary grew as expected.' : 'Upto-quarter salary is LOWER than the previous quarter. Check the file.');
    }
    if (key === 'assets') {
      const g = sum(x.rows.map(r => r[1])); add('Sub-stations', x.rows.length, ''); add('Asset closing balance', L(g), '₹ lakh'); add('Depreciation for the year', L(sum(x.rows.map(r => r[2]))), '₹ lakh');
      const tg = tbGroup(10); if (tg != null) { const d = L(g - tg); add('Asset register GFA vs TB group 10', d, '₹ lakh difference', Math.abs(d) < 100 ? 'ok' : 'warn', Math.abs(d) < 100 ? 'Close to the TB.' : 'The asset register and the TB GFA differ — check the file is for the same date.'); }
    }
    if (key === 'ssreport') { add('Sub locations', x.rows.length, ''); add('132 KV and above', x.rows.filter(r => r[1] >= 132).length, ''); }
    if (key === 'rpt') { add('Bills (grouped)', x.rows.length, ''); add('Amount paid', L(sum(x.rows.map(r => r[3]))), '₹ lakh'); add('Sheet used', x.sheet, ''); }
    if (key === 'pl') { add('Profit before tax (P&L)', x.cur, '₹ lakh'); add('Last year (P&L)', x.prev, '₹ lakh'); }
    return out;
  }

  // which parser reads which upload
  const FILES = [
    { key: 'tb', label: 'Circle Trial Balance (W/o Month End) — .xlsb', hint: 'Circle Trial Balance W_o Month End For The Year ….xlsb', used: 'C-2, D-2' },
    { key: 'capacity', label: 'Q4 Capacity.xlsx', hint: 'Transformer list with Circle, Division, Rating (sheet Mar-YY)', used: 'C-1' },
    { key: 'units', label: 'ENERGY UNIT WORKING.xlsx', hint: 'UNITS sheet — Total Units upto Qtr-4', used: 'C-1' },
    { key: 'payroll', label: 'GETCO-Salary Data ….xls', hint: 'Payroll with ORGANIZATION_NAME, BASIC, DA, GROSS_EARNING', used: 'C-2 EHV salary' },
    { key: 'assets', label: 'ACC. DEP 12.xlsx', hint: 'Asset register: Loc No, SS, Closing balance, Depreciation, Acc. depreciation', used: 'C-2 EHV GFA / NAV / depreciation' },
    { key: 'ssreport', label: 'Asset SS Location Report ….xlsb', hint: 'New sub-stations with ss_class (voltage)', used: 'EHV list update' },
    { key: 'rpt', label: '1.Revised RPT Details -Field Offices.xlsx', hint: 'Perfoma-20: electricity bills by sub-station', used: 'C-2 EHV utilities' },
    { key: 'pl', label: 'Balancesheet-GETCO_….xlsx (P&L Ind AS)', hint: 'Statement of Profit & Loss — profit before tax', used: 'D-2 check' }
  ];

  // =====================================================================
  // ENGINE
  // =====================================================================
  // EXT (optional): { adjustments: [applied register entries], accruals: [{ loc, head, delta, label }], alloc: { rmSplit, ohSplit, finSplit, hoBasis, sldcBasis, ehvPool, circleBasis } }
  const ALLOC_DEFAULT = { rmSplit: 'gfa', ohSplit: 'nav', finSplit: 'nav', hoBasis: 'nav', sldcBasis: 'lvnav', ehvPool: 'lvnav', circleBasis: 'actuals' };
  const EXP_CATS = { rm: 1, util: 1, dexp: 1, emp: 1, opoh: 1, dep: 1, fin: 1, nce: 1 };
  function compute(M, X, S, EXT) {
    S = Object.assign({ grantFormula: 'filed', incentiveInPool: false, lvNav: 'derived', autoNewEhvAssets: true, autoNewEhvPayroll: false, autoNewEhvUtil: false }, S || {});
    EXT = EXT || {};
    const AL = Object.assign({}, ALLOC_DEFAULT, EXT.alloc || {});
    const checks = [];
    const chk = (level, area, msg) => checks.push({ level, area, msg });

    // ---- masters index
    const LOC = {}; for (const l of M.locations) LOC[l.loc] = l;
    const nameLoc = {}; for (const l of M.locations) nameLoc[l.name] = l.loc;
    const circles = M.circles.map(c => ({ code: c.code, name: c.name, short: c.short, cs: c.cs, divs: c.divs.slice() }));
    const divList = []; const divCircle = {};
    for (const c of circles) for (const d of c.divs) { divList.push(d); divCircle[d] = c.code; }
    const isDivLoc = l => LOC[l] && LOC[l].type === 'DIV';
    const locOf = d => nameLoc[d];

    // ---- TB
    const TB = {}; // loc -> head -> [dr,cr,cl]
    const tbHeadsSeen = new Set();
    if (!X.tb) throw new Error('Trial Balance not loaded');
    for (const [head, loc, dr, cr, cl] of X.tb.rows) {
      if (!TB[loc]) TB[loc] = {};
      const t = TB[loc][head] || (TB[loc][head] = [0, 0, 0]);
      t[0] += dr; t[1] += cr; t[2] += cl; tbHeadsSeen.add(head);
      if (!LOC[loc]) chk('warn', 'TB', 'Location ' + loc + ' in TB is not in the location master — its balances are ignored in the cost sheets.');
    }
    const tbMapKey = {}; for (const [h, m] of Object.entries(M.tbMap)) tbMapKey[h] = chKey(m[0]);
    // ---- quarterly accruals for year-end items (cost records only; the books are read from X.tb.rows)
    const accrualRows = [];
    for (const a of EXT.accruals || []) {
      const d = +a.delta || 0; if (!d || !TB[a.loc]) continue;
      const t = TB[a.loc][a.head] || (TB[a.loc][a.head] = [0, 0, 0]); t[0] += d; t[2] += d;
      accrualRows.push({ loc: a.loc, head: a.head, delta: d, label: a.label || '' });
    }
    // ---- adjustments register: each applied entry becomes two synthetic heads at its location
    const headNames = {}; const adjRows = []; let adjCostOnly = 0;
    for (const a of EXT.adjustments || []) {
      const amt = +a.amount || 0; if (!amt || !LOC[a.loc] || LOC[a.loc].type === 'CONST') { if (amt) chk('warn', 'Adjustments', 'Adjustment no. ' + a.id + ' is at location ' + a.loc + ', which is not a cost location — not applied.'); continue; }
      if (!TB[a.loc]) TB[a.loc] = {};
      const sideV = (cat, out) => { if (cat === 'cadj') return 0; const e = EXP_CATS[cat]; return (out ? -1 : 1) * (e ? amt : -amt); };
      const vT = sideV(a.to, false); let vF = sideV(a.from, true);
      if (a.from === 'cadj') { vF = -vT; adjCostOnly += vT; }
      const hF = 'ADJ' + a.id + 'F', hT = 'ADJ' + a.id + 'T';
      TB[a.loc][hF] = [0, 0, vF]; TB[a.loc][hT] = [0, 0, vT];
      tbMapKey[hF] = a.from; tbMapKey[hT] = a.to;
      const nm = 'Adjustment no. ' + a.id + (a.reversalOf ? ' (reversal)' : '') + ': ' + (a.reason || '') + (a.ref ? ' [' + a.ref + ']' : '');
      headNames[hF] = nm + ' — out of ' + a.from; headNames[hT] = nm + ' — into ' + a.to;
      adjRows.push({ id: a.id, loc: a.loc, from: a.from, to: a.to, amount: amt, vF, vT, reason: a.reason, ref: a.ref, reversalOf: a.reversalOf });
    }
    const unmapped = {};
    for (const [loc, heads] of Object.entries(TB)) for (const [h, v] of Object.entries(heads)) {
      const hn = +h; if (hn === 10 || hn === 12) continue;
      if (LOC[loc] && LOC[loc].type === 'CONST') continue; // construction divisions go to D-2 as a whole
      if (!M.tbMap[h] && !tbMapKey[h] && hn >= 60000 && hn < 80000 && Math.abs(v[2]) > 0.5) unmapped[h] = (unmapped[h] || 0) + v[2];
    }
    for (const [h, v] of Object.entries(unmapped)) chk('warn', 'TB mapping', 'New TB head ' + h + ' has a balance of ' + fmt(v) + ' but no costing head yet. Figures are provisional: confirm it in Cost ↔ P&L → New TB heads.');
    const unmTotal = sum(Object.values(unmapped));
    const cl = (loc, head) => (TB[loc] && TB[loc][head] ? TB[loc][head][2] : 0);
    const dr = (loc, head) => (TB[loc] && TB[loc][head] ? TB[loc][head][0] : 0);
    const crd = (loc, head) => (TB[loc] && TB[loc][head] ? TB[loc][head][1] : 0);
    function byCH(loc) { // costing-head totals and detail
      const o = { rev61: 0, rev62: 0, rm: 0, util: 0, dexp: 0, emp: 0, opoh: 0, dep: 0, fin: 0, nci: 0, nce: 0 };
      const det = {};
      const heads = TB[loc] || {};
      for (const [h, v] of Object.entries(heads)) {
        const k = tbMapKey[h]; if (!k || !(k in o)) continue;
        o[k] += v[2]; (det[k] || (det[k] = [])).push([isNaN(+h) ? h : +h, v[2]]);
      }
      for (const k in det) det[k].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
      return { o, det };
    }

    // ---- EHV data per division
    const ehv = {}; for (const d of divList) ehv[d] = { nav: 0, gfa: 0, dep: 0, sal: 0, util: 0, assets: [], pay: [], bills: [] };
    // assets
    const AR = {}; if (X.assets) for (const [code, g, dp, acc] of X.assets.rows) AR[code] = [g, dp, acc];
    else chk('error', 'Inputs', 'Asset register (ACC. DEP 12) not loaded — EHV GFA / NAV / depreciation are zero.');
    const ehvCodes = new Set();
    for (const a of M.ehvAssets) {
      ehvCodes.add(a.code);
      const v = AR[a.code];
      if (!v && X.assets) chk('warn', 'EHV assets', 'EHV sub-station code ' + a.code + ' (' + a.name + ', ' + a.div + ') not found in the asset register.');
      const [g, dp, acc] = v || [0, 0, 0];
      const e = ehv[a.div]; if (!e) continue;
      e.gfa += g; e.dep += dp; e.nav += g - acc; e.assets.push({ code: a.code, name: a.name || a.ss, kv: a.kv, gfa: g, dep: dp, acc, nav: g - acc, src: 'master' });
    }
    if (X.ssreport) for (const [code, cls, name] of X.ssreport.rows) {
      if (ehvCodes.has(code) || !(cls >= 132)) continue;
      const loc = +code.split('-')[0]; const L = LOC[loc];
      if (!L || L.type !== 'DIV') continue;
      const v = AR[code] || [0, 0, 0];
      if (S.autoNewEhvAssets) {
        const e = ehv[L.name]; e.gfa += v[0]; e.dep += v[1]; e.nav += v[0] - v[2];
        e.assets.push({ code, name, kv: cls + ' KV', gfa: v[0], dep: v[1], acc: v[2], nav: v[0] - v[2], src: 'new (SS report)' });
        chk('info', 'EHV assets', 'New EHV sub-station ' + name + ' (' + code + ', ' + cls + ' KV) added to ' + L.name + ' from the SS Location Report.');
      } else chk('info', 'EHV assets', 'SS Location Report lists a new ' + cls + ' KV sub-station ' + name + ' (' + code + ') — not added (setting off).');
    }
    // payroll
    const PAY = {}; if (X.payroll) for (const [loc, org, t, n] of X.payroll.rows) PAY[loc + '|' + org] = [t, n];
    else chk('error', 'Inputs', 'Payroll not loaded — EHV salary is zero.');
    const ehvPayKeys = new Set();
    for (const p of M.ehvPayroll) {
      const k = p.loc + '|' + p.org; ehvPayKeys.add(k);
      let v = PAY[k];
      if (!v && X.payroll) { // try normalised name
        const nk = norm(p.org); const hit = Object.keys(PAY).find(kk => kk.startsWith(p.loc + '|') && norm(kk.split('|')[1]) === nk);
        if (hit) { v = PAY[hit]; ehvPayKeys.add(hit); }
        else chk('warn', 'EHV salary', 'EHV payroll location "' + p.org + '" (' + p.loc + ', ' + p.div + ') not found in payroll.');
      }
      const [t, n] = v || [0, 0];
      ehv[p.div].sal += t; ehv[p.div].pay.push({ loc: p.loc, org: p.org, amt: t, n, src: 'master' });
    }
    if (X.payroll) for (const [loc, org, t, n] of X.payroll.rows) {
      const k = loc + '|' + org; if (ehvPayKeys.has(k)) continue;
      const d = M.payrollLoc[loc]; if (!d || !/\b(132|220|400)\s*KV/i.test(org)) continue;
      if (S.autoNewEhvPayroll) { ehv[d].sal += t; ehv[d].pay.push({ loc, org, amt: t, n, src: 'auto (name shows 132/220/400 KV)' }); }
      chk('info', 'EHV salary', 'Payroll location "' + org + '" (' + d + ', ₹' + fmt(t) + ') looks like EHV but is not in the EHV list' + (S.autoNewEhvPayroll ? ' — added.' : ' — kept in LV.'));
    }
    // utilities (RPT Perfoma-20)
    const rptAlias = {}; for (const a of M.rptDivAlias) rptAlias[norm(a.circle) + '|' + norm(a.div)] = a.master;
    const rptVis = new Set(M.rptEhvSS.map(norm));
    if (X.rpt) {
      const unk = {};
      for (const [c, dv, ss, amt] of X.rpt.rows) {
        const d = rptAlias[norm(c) + '|' + norm(dv)];
        const isE = rptVis.has(norm(ss));
        if (!d) { if (isE) unk[c + ' / ' + dv] = (unk[c + ' / ' + dv] || 0) + amt; continue; }
        if (isE) { ehv[d].util += amt; ehv[d].bills.push({ ss, amt, src: 'master' }); }
        else if (/^\s*(132|220|400)\s*KV/i.test(ss)) {
          if (S.autoNewEhvUtil) { ehv[d].util += amt; ehv[d].bills.push({ ss, amt, src: 'auto' }); }
          chk('info', 'EHV utilities', 'Bill "' + ss + '" (' + d + ', ₹' + fmt(amt) + ') looks EHV but is not in the EHV bill list' + (S.autoNewEhvUtil ? ' — added.' : ' — kept in LV.'));
        }
      }
      for (const [k, v] of Object.entries(unk)) chk('info', 'EHV utilities', 'RPT division "' + k + '" (EHV bills ₹' + fmt(v) + ') is not mapped to a division.');
    } else chk('error', 'Inputs', 'RPT Details (Perfoma-20) not loaded — EHV utilities are zero.');

    const unitsBy = {}; const unitNames = {};
    if (X.units) {
      for (const [nm, v] of X.units.rows) {
        const d = divList.find(dd => norm(dd) === norm(nm)) || (M.unitAlias && M.unitAlias[nm]);
        if (d) { unitsBy[d] = (unitsBy[d] || 0) + v; unitNames[d] = nm; }
        else if (Math.abs(v) > 0.001 && !(nameLoc[nm] && LOC[nameLoc[nm]].type === 'CIRCLE')) chk('warn', 'Units', 'Units column "' + nm + '" (' + fmt(v) + ' MWh) is not an O&M division.');
      }
    } else chk('error', 'Inputs', 'ENERGY UNIT WORKING not loaded.');
    const UNITS_T = sum(divList.map(d => unitsBy[d] || 0));
    // ---- base per division (J), circle office (I)
    const D = {};
    for (const d of divList) {
      const loc = locOf(d); const { o, det } = byCH(loc);
      const J1 = cl(loc, 10) + cl(loc, 12), J3 = cl(loc, 10);
      const e = ehv[d];
      const x = { loc, circle: divCircle[d], J: o, det, J1, J3, gfaTB: cl(loc, 10), accTB: cl(loc, 12) };
      x.AA1 = e.nav; x.AA3 = e.gfa; x.AA7 = e.util; x.AA9 = e.sal; x.AA11 = e.dep;
      x.U1 = J1 - x.AA1; x.U3 = J3 - x.AA3;
      const lvR = b => b === 'gfa' ? div0(x.U3, J3) : div0(x.U1, J1);
      x.rRm = lvR(AL.rmSplit); x.rOh = lvR(AL.ohSplit); x.rFin = lvR(AL.finSplit);
      x.U6 = o.rm * x.rRm; x.AA6 = o.rm - x.U6;
      x.U7 = o.util - x.AA7;
      x.U8 = div0(o.dexp * x.U1, J1); x.AA8 = o.dexp - x.U8;
      x.U9 = o.emp - x.AA9;
      x.U10 = o.opoh * x.rOh; x.AA10 = o.opoh - x.U10;
      x.U11 = o.dep - x.AA11;
      x.U12 = o.fin * x.rFin; x.AA12 = o.fin - x.U12;
      if (x.U7 < -0.5) chk('warn', 'Utilities', d + ': EHV utility bills (₹' + fmt(x.AA7) + ') exceed TB utilities (₹' + fmt(o.util) + ').');
      if (x.U9 < 0) chk('warn', 'Salary', d + ': EHV salary exceeds TB salary.');
      D[d] = x;
    }
    // circle offices
    const C = {};
    for (const c of circles) {
      const { o, det } = byCH(c.code);
      const q = k => sum(c.divs.map(d => D[d].J[k]));
      const Q = { 1: sum(c.divs.map(d => D[d].J1)), rm: q('rm'), util: q('util'), emp: q('emp'), opoh: q('opoh'), dep: q('dep') };
      C[c.code] = { I: o, det, Q };
      for (const d of c.divs) {
        const x = D[d];
        x.J14 = div0(x.J1 * o.rev61, Q[1]); x.J15 = div0(x.J1 * o.rev62, Q[1]);
        if (AL.circleBasis === 'nav') { // every circle head on division NAV, split LV / EHV on NAV
          const lv = div0(x.U1, Q[1]), ev = div0(x.AA1, Q[1]);
          x.U16 = lv * o.rm; x.AA16 = ev * o.rm; x.U16u = lv * o.util; x.AA16u = ev * o.util; x.U17 = lv * o.emp; x.AA17 = ev * o.emp;
          x.U18 = lv * o.opoh; x.AA18 = ev * o.opoh; x.U19 = lv * o.dep; x.AA19 = ev * o.dep;
        } else {
        x.U16 = div0(x.U6 * o.rm, Q.rm); x.AA16 = div0(x.AA6 * o.rm, Q.rm);
        x.U16u = div0(x.U7 * o.util, Q.util); x.AA16u = div0(x.AA7 * o.util, Q.util); // circle utilities (extra row; nil in filed data)
        x.U17 = div0(x.U9 * o.emp, Q.emp); x.AA17 = div0(x.AA9 * o.emp, Q.emp);
        x.U18 = div0(x.U10 * o.opoh, Q.opoh); x.AA18 = div0(x.AA10 * o.opoh, Q.opoh);
        x.U19 = div0(x.U11 * o.dep, Q.dep); x.AA19 = div0(x.AA11 * o.dep, Q.dep);
        }
        x.U20 = div0(x.U1 * o.fin, Q[1]); x.AA20 = div0(x.AA1 * o.fin, Q[1]);
        x.U20d = div0(x.U1 * o.dexp, Q[1]); x.AA20d = div0(x.AA1 * o.dexp, Q[1]); // circle 74103 (nil)
        x.U22 = x.U16 + x.U16u + x.U17 + x.U18 + x.U19 + x.U20 + x.U20d;
        x.AA22 = x.AA16 + x.AA16u + x.AA17 + x.AA18 + x.AA19 + x.AA20 + x.AA20d;
      }
      if (Math.abs(o.util) > 0.5) chk('info', 'Circle', c.name + ' has own utilities ₹' + fmt(o.util) + ' — shared to divisions on their utilities.');
    }

    // ---- HO: gratuity pool & grant
    const HO = 995, SLDC = 997;
    const hoCH = byCH(HO), slCH = byCH(SLDC);
    const poolHeads = [75740, 75840, 75862, 75900];
    const hoSalAll = hoCH.o.emp;
    const H3 = hoSalAll - sum(poolHeads.map(h => cl(HO, h)));
    const E9parts = [
      { head: 75840, label: 'Gratuity — HO debit', v: dr(HO, 75840) },
      { head: 75862, label: 'Leave encashment — HO debit', v: dr(HO, 75862) },
      { head: 75740, label: 'Uniform — HO closing', v: cl(HO, 75740) },
      { head: 75419, label: 'Incentive — HO closing' + (S.incentiveInPool ? '' : ' (not pooled: setting)'), v: S.incentiveInPool ? cl(HO, 75419) : 0 }
    ];
    const E9 = sum(E9parts.map(p => p.v)); const E10 = cl(HO, 75900);
    const G3 = H3 + sum(divList.map(d => D[d].J.emp));
    for (const d of divList) { const x = D[d]; x.AH5 = div0(x.J.emp, G3) * E9; x.AH10 = div0(x.J.emp, G3) * E10; x.AH7 = 0; x.AH8 = x.AH5 - x.AH7 + x.AH10; }
    const hoPool5 = div0(H3, G3) * E9, hoPool10 = div0(H3, G3) * E10;
    const hoNetPoolHeads = sum(poolHeads.map(h => cl(HO, h))) + (S.incentiveInPool ? cl(HO, 75419) : 0);
    const H3eff = S.incentiveInPool ? H3 - cl(HO, 75419) : H3;
    const G3eff = S.incentiveInPool ? H3eff + sum(divList.map(d => D[d].J.emp)) : G3;
    if (S.incentiveInPool) { for (const d of divList) { const x = D[d]; x.AH5 = div0(x.J.emp, G3eff) * E9; x.AH10 = div0(x.J.emp, G3eff) * E10; x.AH8 = x.AH5 + x.AH10; } }
    const hoShare5 = div0(H3eff, G3eff) * E9, hoShare10 = div0(H3eff, G3eff) * E10;
    const hoSalary = H3eff + hoShare5 + hoShare10; // TB Final HO G12
    const gratuityExcluded = (E9 + E10) - hoNetPoolHeads; // amount charged to cost beyond books (D-2)
    // grant
    const G12g = sum(divList.map(d => D[d].J.dep)); const G13 = crd(HO, 63300);
    for (const d of divList) {
      const x = D[d];
      x.grant = div0(x.J.dep, G12g) * G13;
      x.grantEHV = S.grantFormula === 'corrected' ? div0(x.grant * x.AA11, x.J.dep) : div0(x.grant, G13) * x.AA11;
      x.grantLV = x.grant - x.grantEHV;
    }

    // ---- NAV bases
    const lvNavOf = d => (S.lvNav === 'filed' && M.filedNav && M.filedNav[d]) ? M.filedNav[d].lv : D[d].U1;
    for (const d of divList) D[d].lvNav = lvNavOf(d);
    const BX3 = sum(divList.map(d => D[d].J1));
    const BK1 = sum(divList.map(d => D[d].lvNav));
    const GFA_T = sum(divList.map(d => D[d].J3));
    const LVGFA_T = sum(divList.map(d => D[d].U3));
    const uSh = d => div0(unitsBy[d] || 0, UNITS_T);
    if ((AL.hoBasis === 'units' || AL.sldcBasis === 'units' || AL.ehvPool === 'units') && !UNITS_T) chk('error', 'Allocation', 'Units are the sharing basis but no units are loaded.');

    // ---- HO allocation (TB Final HO)
    const HOrows = { rev61: hoCH.o.rev61, rev62: hoCH.o.rev62, rm: hoCH.o.rm, util: hoCH.o.util, dexp: hoCH.o.dexp, emp: hoSalary, opoh: hoCH.o.opoh, dep: hoCH.o.dep, fin: hoCH.o.fin };
    for (const d of divList) {
      const x = D[d]; const s = AL.hoBasis === 'gfa' ? div0(x.J3, GFA_T) : AL.hoBasis === 'units' ? uSh(d) : div0(x.J1, BX3); x.hoShare = s;
      x.ho = {}; for (const k in HOrows) x.ho[k] = s * HOrows[k];
      x.hoAdmin = x.ho.rm + x.ho.util + x.ho.dexp + x.ho.emp + x.ho.opoh + x.ho.dep;
      x.hoFin = x.ho.fin; x.hoRev = x.ho.rev61 + x.ho.rev62;
    }
    // ---- SLDC allocation (TB Final SLDC)
    const SLrows = { rev61: slCH.o.rev61, rev62: slCH.o.rev62, rm: slCH.o.rm, util: slCH.o.util, dexp: slCH.o.dexp, emp: slCH.o.emp, opoh: slCH.o.opoh, dep: slCH.o.dep, fin: slCH.o.fin };
    const slEHV = {};
    for (const k of ['rm', 'util', 'dexp', 'emp', 'opoh', 'dep', 'fin']) slEHV[k] = SLrows[k];
    for (const d of divList) {
      const x = D[d]; const sRev = AL.sldcBasis === 'units' ? uSh(d) : div0(x.lvNav, BK1), sCost = AL.sldcBasis === 'units' ? uSh(d) * div0(BK1, BX3) : div0(x.lvNav, BX3);
      x.slShareRev = sRev; x.slShareCost = sCost; x.sl = {};
      x.sl.rev61 = sRev * SLrows.rev61; x.sl.rev62 = sRev * SLrows.rev62;
      for (const k of ['rm', 'util', 'dexp', 'emp', 'opoh', 'dep', 'fin']) { x.sl[k] = sCost * SLrows[k]; slEHV[k] -= x.sl[k]; }
      x.slAdmin = x.sl.rm + x.sl.util + x.sl.dexp + x.sl.emp + x.sl.opoh + x.sl.dep; x.slFin = x.sl.fin; x.slRev = x.sl.rev61 + x.sl.rev62;
    }

    // ---- EHV pool (Allocation of EHV)
    const P = {
      rm: slEHV.rm + sum(divList.map(d => D[d].AA6)),
      util: slEHV.util + sum(divList.map(d => D[d].AA7)),
      dexp: slEHV.dexp + sum(divList.map(d => D[d].AA8)),
      emp: slEHV.emp + sum(divList.map(d => D[d].AA9)),
      grat: sum(divList.map(d => D[d].AH7)),
      opoh: slEHV.opoh + sum(divList.map(d => D[d].AA10)),
      dep: slEHV.dep + sum(divList.map(d => D[d].AA11)),
      grant: sum(divList.map(d => D[d].grantEHV)),
      fin: slEHV.fin + sum(divList.map(d => D[d].AA12)),
      circle: sum(divList.map(d => D[d].AA22))
    };
    P.depNet = P.dep - P.grant;
    P.total = P.rm + P.util + P.dexp + P.emp + P.grat + P.opoh + P.depNet + P.fin + P.circle;
    const Pparts = {
      rm: { sldc: slEHV.rm, div: P.rm - slEHV.rm }, util: { sldc: slEHV.util, div: P.util - slEHV.util }, dexp: { sldc: slEHV.dexp, div: P.dexp - slEHV.dexp },
      emp: { sldc: slEHV.emp, div: P.emp - slEHV.emp }, opoh: { sldc: slEHV.opoh, div: P.opoh - slEHV.opoh }, dep: { sldc: slEHV.dep, div: P.dep - slEHV.dep }, fin: { sldc: slEHV.fin, div: P.fin - slEHV.fin }
    };
    for (const d of divList) { const x = D[d]; x.ispShare = AL.ehvPool === 'units' ? uSh(d) : AL.ehvPool === 'lvgfa' ? div0(x.U3, LVGFA_T) : div0(x.lvNav, BK1); x.isp = x.ispShare * P.total; }

    // ---- division C-2 lines
    const out = { div: {}, circle: {}, company: null };
    for (const d of divList) {
      const x = D[d];
      const l = {
        mat: 0, util: round0(x.U7), emp: round0(x.U9 + x.AH8), dexp: round0(x.U8), css: 0, rm: round0(x.U6), qc: 0, rd: 0, tk: 0,
        dep: round0(x.U11 - x.grantLV), ooh: round0(x.U10 + x.U12 + x.U22 + x.slAdmin + x.slFin), isp: round0(x.isp),
        adm: round0(x.hoAdmin), sd: 0, fin: round0(x.hoFin),
        nsr: -round0(x.J.rev61 + x.J.rev62 + x.J14 + x.J15 + x.hoRev + x.slRev)
      };
      finishLines(l); out.div[d] = { c2: l };
    }
    // ---- C-1
    const capAlias = {}; for (const a of M.capAlias) capAlias[a.circle + '|' + a.div] = a.master;
    const capCur = {}; const capRows = {};
    if (X.capacity) {
      for (const [c, dv, kva] of X.capacity.rows) {
        const d = capAlias[c + '|' + dv] || capAlias[str(c) + '|' + str(dv)];
        if (!d) { chk('error', 'Capacity', 'Capacity file division "' + dv + '" (circle ' + c + ', ' + fmt(kva) + ' KVA) is not mapped to a division.'); continue; }
        capCur[d] = (capCur[d] || 0) + kva; (capRows[d] || (capRows[d] = [])).push([c, dv, kva]);
      }
    } else chk('error', 'Inputs', 'Capacity file not loaded.');
    for (const d of divList) {
      const inst = M.priorCap[d] || 0; const tot = capCur[d] != null ? capCur[d] : 0;
      if (capCur[d] == null && X.capacity) chk('warn', 'Capacity', d + ' has no transformers in the capacity file.');
      if (unitsBy[d] == null && X.units) chk('warn', 'Units', d + ' has no units in ENERGY UNIT WORKING.');
      out.div[d].c1 = { inst, enh: tot - inst, tot, units: unitsBy[d] || 0 };
      if (tot - inst < 0) chk('info', 'Capacity', d + ': capacity reduced by ' + fmt(inst - tot) + ' KVA versus last year (negative enhancement).');
    }
    // ---- roll-up
    const addC2 = (a, b) => { for (const k of INPUT_LINES) a[k] = (a[k] || 0) + (b[k] || 0); return a; };
    const addC1 = (a, b) => { for (const k of ['inst', 'enh', 'tot', 'units']) a[k] = (a[k] || 0) + (b[k] || 0); return a; };
    const comp = { c2: {}, c1: {} };
    for (const c of circles) {
      const o = { c2: {}, c1: {} };
      for (const d of c.divs) { addC2(o.c2, out.div[d].c2); addC1(o.c1, out.div[d].c1); }
      finishLines(o.c2); out.circle[c.name] = o; addC2(comp.c2, o.c2); addC1(comp.c1, o.c1);
    }
    finishLines(comp.c2); out.company = comp;

    // ---- D-2
    const OMlocs = M.locations.filter(l => l.type !== 'CONST').map(l => l.loc);
    const CONSTlocs = M.locations.filter(l => l.type === 'CONST').map(l => l.loc);
    const headSum = (locs, pred) => { const by = {}; for (const loc of locs) for (const [h, v] of Object.entries(TB[loc] || {})) { if (pred(+h, tbMapKey[h])) by[h] = (by[h] || 0) + v[2]; } return by; };
    const nciBy = headSum(OMlocs, (h, k) => k === 'nci');
    const nceBy = headSum(OMlocs, (h, k) => k === 'nce');
    const constInc = headSum(CONSTlocs, h => h >= 60000 && h < 70000);
    const constExp = headSum(CONSTlocs, h => h >= 70000 && h < 80000);
    const A = -sum(Object.values(nciBy)), B = -sum(Object.values(constInc)), Cg = gratuityExcluded;
    const Dn = sum(Object.values(nceBy)), En = sum(Object.values(constExp)), Fg = G13;
    let finTB = 0; // profit as in the books: always from the uploaded TB rows (accruals and adjustments are cost-records only)
    for (const [h, loc, , , c] of X.tb.rows) { const hn = +h; if (hn >= 60000 && hn < 80000) finTB -= c; }
    const accTotal = sum(accrualRows.map(a => a.delta));
    // balance-sheet heads (below 60000) that carry a costing head are charged in cost but are not in the P&L
    const bsBy = headSum(OMlocs, (h, k) => h < 60000 && h !== 10 && h !== 12 && k && k !== 'nci' && k !== 'nce');
    const bsCost = sum(Object.values(bsBy));
    const income = A + B + Cg + adjCostOnly + accTotal - unmTotal, expense = Dn + En + Fg - bsCost;
    const costProfit = comp.c2.margin;
    const computed = costProfit + income - expense;
    const residual = finTB - computed;
    const plCur = X.pl ? X.pl.cur * 1e5 : null;
    const d2 = {
      costProfit, income, expense, stock: 0, bsCost, bsBy, rounding: residual, other: residual, financial: costProfit + income - expense + residual, finTB, plCur,
      incomeItems: [
        { label: 'Non-cost income heads (HO, SLDC, circles, divisions)', v: A, heads: nciBy, sign: -1 },
        { label: 'Construction divisions — income', v: B, heads: constInc, sign: -1 },
        { label: 'Gratuity & leave encashment credits not charged in cost (HO credit side)', v: Cg, note: 'Pool shared = HO debit of 75840 + 75862 + 75740 closing + 75900 closing; books carry the net balances.' }
      ].concat(adjRows.some(r => r.from === 'cadj') ? [{ key: 'adj', label: 'Adjustments in cost records (not in books)', v: adjCostOnly, note: 'Cost-only entries from the adjustments register: charged (or credited) in cost records but not in the books.', rows: adjRows.filter(r => r.from === 'cadj') }] : [])
       .concat(Object.keys(unmapped).length ? [{ key: 'unm', label: 'Unmapped TB heads (provisional — not yet in cost)', v: -unmTotal, heads: unmapped, sign: -1, note: 'New TB heads with no costing head yet. They are in the books but not in the cost sheets until the admin confirms their mapping.' }] : [])
       .concat(accrualRows.length ? [{ key: 'accr', label: 'Quarterly accruals for year-end items', v: accTotal, note: 'Year-end items spread over the quarters in cost records; the books carry them in Q4 only. Nil at Q4.', rows: accrualRows }] : []),
      expenseItems: [
        { label: 'Non-cost expense heads (HO, SLDC, circles, divisions)', v: Dn, heads: nceBy, sign: 1 },
        { label: 'Construction divisions — expenses', v: En, heads: constExp, sign: 1 },
        { label: 'Government grant 63300 adjusted against depreciation in cost', v: Fg, note: 'HO credit of 63300 shared to divisions on depreciation; in books it is income (included in non-cost income above).' },
        { label: 'Less: balance-sheet heads charged in cost (not in P&L)', v: -bsCost, heads: bsBy, sign: -1, note: 'Heads below 60000 that carry a costing head, e.g. 15230 interest charged to capital works.' }
      ]
    };
    if (Math.abs(residual) > 1000) chk('warn', 'D-2', 'D-2 leaves ₹' + fmt(residual) + ' unexplained (shown under other adjustments). Check unmapped heads.'); else chk('ok', 'D-2', 'D-2 closes; rounding difference ₹' + fmt(residual) + '.');
    if (plCur != null && Math.abs(plCur - finTB) > 1e5) chk('warn', 'D-2', 'Profit before tax in the P&L file (₹' + fmt(plCur) + ') differs from the TB profit (₹' + fmt(finTB) + ') by ₹' + fmt(plCur - finTB) + '.');
    if (plCur != null && Math.abs(plCur - finTB) <= 1e5) chk('ok', 'D-2', 'TB profit agrees with P&L profit before tax (difference ₹' + fmt(plCur - finTB) + ').');
    if (!X.pl) chk('warn', 'Inputs', 'P&L file not loaded — D-2 is closed on the TB profit only.');

    // ---- completeness checks
    const tol = 2;
    const hoAllocated = sum(divList.map(d => D[d].hoAdmin + D[d].hoFin));
    const hoTotal = HOrows.rm + HOrows.util + HOrows.dexp + HOrows.emp + HOrows.opoh + HOrows.dep + HOrows.fin;
    if (Math.abs(hoAllocated - hoTotal) > tol) chk('error', 'Allocation', 'HO cost allocated ₹' + fmt(hoAllocated) + ' ≠ HO cost ₹' + fmt(hoTotal));
    else chk('ok', 'Allocation', 'HO cost fully allocated to 55 divisions (₹' + fmt(hoTotal) + ').');
    const ispAll = sum(divList.map(d => D[d].isp));
    if (Math.abs(ispAll - P.total) > tol) chk('error', 'Allocation', 'EHV pool not fully allocated.'); else chk('ok', 'Allocation', 'EHV pool fully allocated (₹' + fmt(P.total) + ').');
    const circAll = sum(divList.map(d => D[d].U22 + D[d].AA22));
    const circTot = sum(circles.map(c => C[c.code].I.rm + C[c.code].I.util + C[c.code].I.emp + C[c.code].I.opoh + C[c.code].I.dep + C[c.code].I.fin + C[c.code].I.dexp));
    if (Math.abs(circAll - circTot) > tol) chk('error', 'Allocation', 'Circle office cost allocated ₹' + fmt(circAll) + ' ≠ circle cost ₹' + fmt(circTot));
    else chk('ok', 'Allocation', 'Circle office cost fully allocated (₹' + fmt(circTot) + ').');
    const poolAll = sum(divList.map(d => D[d].AH8)) + hoShare5 + hoShare10;
    if (Math.abs(poolAll - (E9 + E10)) > tol) chk('error', 'Allocation', 'Gratuity pool not fully shared.'); else chk('ok', 'Allocation', 'Gratuity / capitalisation pool fully shared (₹' + fmt(E9 + E10) + ').');
    if (X.capacity) {
      const capTot = sum(X.capacity.rows.map(r => r[2])); const capMapped = sum(Object.values(capCur));
      if (Math.abs(capTot - capMapped) > 0.5) chk('error', 'Capacity', 'Capacity file total ' + fmt(capTot) + ' KVA, mapped ' + fmt(capMapped)); else chk('ok', 'Capacity', 'All capacity mapped: ' + fmt(capTot) + ' KVA.');
    }

    const state = { unmapped, AL, headNames, adjRows, accrualRows, unitsBy, UNITS_T, GFA_T, LVGFA_T, M, X, S, D, C, circles, divList, divCircle, HOrows, SLrows, slEHV, P, Pparts, H3: H3eff, G3: G3eff, E9, E9parts, E10, hoShare5, hoShare10, hoSalary, hoSalAll, G12g, G13, BX3, BK1, hoCH, slCH, capRows, capCur, unitNames, gratuityExcluded, d2, TB, ehv, cl, dr, crd };
    if (adjRows.length) chk('info', 'Adjustments', adjRows.length + ' applied adjustment' + (adjRows.length > 1 ? 's' : '') + ' from the register are in these figures.');
    return { out, d2, checks, state, settings: S, alloc: AL };
  }

  function fmt(v) { const n = Math.round(v); return (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('en-IN'); }

  // =====================================================================
  // TRACE — explains one figure at one level
  // =====================================================================
  function trace(R, level, id, line) {
    const st = R.state; const M = st.M;
    const hd = h => { const m = M.tbMap[h]; return m ? m[1] : 'Head ' + h; };
    const heads = (det, k) => (det[k] || []).map(([h, v]) => (typeof h === 'string' && R.state.headNames[h]) ? { label: R.state.headNames[h], v, adj: true } : { label: h + ' ' + hd(h), v });
    const aggSteps = divs => {
      if (line.startsWith('c1') || ['total', 'cos', 'margin'].includes(line)) return null;
      const acc = [];
      for (const d of divs) { const t = trace(R, 'div', d, line); t.steps.forEach((s, i) => { if (!acc[i]) acc[i] = { label: s.label, v: 0 }; acc[i].v += s.v || 0; }); }
      return acc;
    };
    if (level === 'company') {
      if (line && line.startsWith('c1')) return { title: 'Company — ' + line, formula: 'Sum of the 13 circles', rows: st.circles.map(c => ({ label: c.name, v: R.out.circle[c.name].c1[line.slice(3)] })) };
      return { title: 'Company — ' + lineName(line), formula: 'Sum of the 13 circles (each circle = sum of its divisions)', rows: st.circles.map(c => ({ label: c.name, v: R.out.circle[c.name].c2[line] })), agg: aggSteps(st.divList), memoLast: line === 'isp' };
    }
    if (level === 'circle') {
      const c = st.circles.find(cc => cc.name === id);
      if (line && line.startsWith('c1')) return { title: id + ' — ' + line, formula: 'Sum of divisions', rows: c.divs.map(d => ({ label: d, v: R.out.div[d].c1[line.slice(3)] })) };
      return { title: id + ' — ' + lineName(line), formula: 'Sum of its divisions (circle office cost is already inside each division through Other Overheads / Industry Specific)', rows: c.divs.map(d => ({ label: d, v: R.out.div[d].c2[line] })), agg: aggSteps(c.divs), memoLast: line === 'isp' };
    }
    const x = st.D[id]; const e = st.ehv[id]; const cc = st.C[x.circle]; const cname = st.circles.find(c => c.code === x.circle).name;
    const T = { title: id + ' — ' + lineName(line), steps: [] };
    const step = (label, v, src, detail) => T.steps.push({ label, v, src, detail });
    const pct = v => (v * 100).toFixed(4) + '%';
    switch (line) {
      case 'c1.inst': step('Installed capacity = last year closing capacity (master)', M.priorCap[id] || 0, 'One-time master: previous year Q4 capacity'); break;
      case 'c1.tot': step('Total available capacity = Σ transformer Rating × 1000', st.capCur[id] || 0, 'Q4 Capacity.xlsx (' + (st.X.capacity ? st.X.capacity.sheet : '') + ')', (st.capRows[id] || []).map(r => ({ label: r[0] + ' / ' + r[1], v: r[2] }))); break;
      case 'c1.enh': step('Total available capacity', st.capCur[id] || 0, 'Q4 Capacity.xlsx'); step('Less: installed capacity (last year closing)', -(M.priorCap[id] || 0), 'Master'); break;
      case 'c1.units': step('Interface units upto Qtr-4 (MWh)', R.out.div[id].c1.units, 'ENERGY UNIT WORKING.xlsx — UNITS sheet, column "' + (st.unitNames[id] || id) + '"'); break;
      case 'util':
        step('TB utilities 74104–74107 (division)', x.J.util, 'Trial Balance — loc ' + x.loc, heads(x.det, 'util'));
        step('Less: EHV sub-station electricity bills', -x.AA7, 'RPT Details Perfoma-20 (EHV bills)', e.bills.map(b => ({ label: b.ss + (b.src !== 'master' ? ' [' + b.src + ']' : ''), v: b.amt })));
        break;
      case 'emp':
        step('TB salary — 57 employee heads (division J9)', x.J.emp, 'Trial Balance — loc ' + x.loc, heads(x.det, 'emp'));
        step('Less: EHV salary (132/220/400 KV sub-stations)', -x.AA9, 'Payroll: Gross + 12% PF on (Basic + DA)', e.pay.map(p => ({ label: p.loc + ' ' + p.org + ' (' + p.n + ' emp)' + (p.src !== 'master' ? ' [' + p.src + ']' : ''), v: p.amt })));
        step('Add: share of HO gratuity / leave / uniform pool', x.AH5, 'Basis ' + fmt(x.J.emp) + ' ÷ ' + fmt(st.G3) + ' = ' + pct(x.J.emp / st.G3) + ' of pool ₹' + fmt(st.E9), st.E9parts.map(p => ({ label: p.head + ' ' + p.label, v: p.v })));
        step('Add: share of HO employee cost capitalised (75900)', x.AH10, pct(x.J.emp / st.G3) + ' of ₹' + fmt(st.E10));
        break;
      case 'dexp': step('TB 74103-type direct expenses × LV NAV ÷ total NAV', x.U8, 'Nil — 74103 is mapped to R&M'); break;
      case 'rm':
        step('TB R&M (16 heads incl. 74103)', x.J.rm, 'Trial Balance — loc ' + x.loc, heads(x.det, 'rm'));
        step('Less: EHV share of R&M (on ' + (st.AL.rmSplit === 'nav' ? 'EHV NAV ÷ total NAV' : 'EHV GFA ÷ total GFA') + ')', x.U6 - x.J.rm, (st.AL.rmSplit === 'nav' ? 'LV NAV ' + fmt(x.U1) + ' ÷ total NAV ' + fmt(x.J1) : 'LV GFA ' + fmt(x.U3) + ' ÷ total GFA ' + fmt(x.J3)) + ' = ' + pct(x.rRm) + ' stays in LV. Total GFA = TB group 10; EHV GFA = asset register ' + fmt(x.AA3), e.assets.map(a => ({ label: 'EHV GFA ' + a.code + ' ' + a.name, v: a.gfa })));
        break;
      case 'dep':
        step('TB depreciation (group 77)', x.J.dep, 'Trial Balance — loc ' + x.loc, heads(x.det, 'dep'));
        step('Less: EHV depreciation (asset register)', -x.AA11, 'ACC. DEP 12 — EHV sub-stations', e.assets.map(a => ({ label: a.code + ' ' + a.name, v: a.dep })));
        step('Less: LV share of grant 63300', -x.grantLV, 'Grant ₹' + fmt(st.G13) + ' × ' + fmt(x.J.dep) + ' ÷ ' + fmt(st.G12g) + ' = ₹' + fmt(x.grant) + '; EHV part ₹' + fmt(x.grantEHV) + ' (' + (st.S.grantFormula === 'corrected' ? 'corrected formula' : 'formula as filed') + ')');
        break;
      case 'ooh': {
        const r = x.U1 / x.J1;
        step('Own other production overheads (76) — LV share on ' + (st.AL.ohSplit === 'gfa' ? 'GFA' : 'NAV'), x.U10, fmt(x.J.opoh) + ' × ' + pct(x.rOh) + (st.AL.ohSplit === 'gfa' ? ' (LV GFA ' + fmt(x.U3) + ' ÷ total GFA ' + fmt(x.J3) + ')' : ' (LV NAV ' + fmt(x.U1) + ' ÷ total NAV ' + fmt(x.J1) + ')'), heads(x.det, 'opoh'));
        step('Own finance heads (78) — LV share on ' + (st.AL.finSplit === 'gfa' ? 'GFA' : 'NAV'), x.U12, fmt(x.J.fin) + ' × ' + pct(x.rFin), heads(x.det, 'fin'));
        step('Circle office cost — LV share', x.U22, cname + ' own expenses shared on actuals', [
          { label: 'R&M ' + fmt(cc.I.rm) + ' × LV R&M ' + fmt(x.U6) + ' ÷ circle R&M ' + fmt(cc.Q.rm), v: x.U16 },
          { label: 'Salary ' + fmt(cc.I.emp) + ' × LV salary ' + fmt(x.U9) + ' ÷ circle salary ' + fmt(cc.Q.emp), v: x.U17 },
          { label: 'Other OH ' + fmt(cc.I.opoh) + ' × LV OH ' + fmt(x.U10) + ' ÷ ' + fmt(cc.Q.opoh), v: x.U18 },
          { label: 'Depreciation ' + fmt(cc.I.dep) + ' × LV dep ' + fmt(x.U11) + ' ÷ ' + fmt(cc.Q.dep), v: x.U19 },
          { label: 'Finance ' + fmt(cc.I.fin) + ' × LV NAV ÷ circle NAV', v: x.U20 },
          { label: 'Utilities / 74103 (circle)', v: x.U16u + x.U20d }]);
        step('SLDC cost — LV share', x.slAdmin, (st.AL.sldcBasis === 'units' ? 'SLDC × units share ' + pct(div0(st.unitsBy[id] || 0, st.UNITS_T)) + ' × total LV NAV ÷ total NAV' : 'SLDC × LV NAV ' + fmt(x.lvNav) + ' ÷ total NAV ' + fmt(st.BX3)) + ' = ' + pct(x.slShareCost), ['rm', 'util', 'emp', 'opoh', 'dep'].map(k => ({ label: 'SLDC ' + k + ' ' + fmt(st.SLrows[k]), v: x.sl[k] })));
        step('SLDC finance — LV share', x.slFin, 'SLDC finance ' + fmt(st.SLrows.fin) + ' × ' + pct(x.slShareCost));
        break; }
      case 'isp': {
        const P = st.P;
        step('Share of company EHV pool', x.isp, (st.AL.ehvPool === 'units' ? 'Units ' + fmt(st.unitsBy[id] || 0) + ' ÷ total units ' + fmt(st.UNITS_T) : st.AL.ehvPool === 'lvgfa' ? 'LV GFA ' + fmt(x.U3) + ' ÷ total LV GFA ' + fmt(st.LVGFA_T) : 'LV NAV ' + fmt(x.lvNav) + ' ÷ total LV NAV ' + fmt(st.BK1)) + ' = ' + pct(x.ispShare) + ' of ₹' + fmt(P.total), [
          { label: 'EHV R&M (GFA split) incl. SLDC ' + fmt(st.Pparts.rm.sldc), v: P.rm }, { label: 'EHV utilities (actual bills)', v: P.util },
          { label: 'EHV salary (payroll) incl. SLDC ' + fmt(st.Pparts.emp.sldc), v: P.emp }, { label: 'EHV other production OH (NAV split)', v: P.opoh },
          { label: 'EHV depreciation (asset register) incl. SLDC', v: P.dep }, { label: 'Less: EHV grant', v: -P.grant },
          { label: 'EHV finance', v: P.fin }, { label: 'Circle office cost — EHV share', v: P.circle }, { label: 'Direct expenses EHV', v: P.dexp }]);
        step('This division contributed to the pool', x.AA6 + x.AA7 + x.AA8 + x.AA9 + x.AA10 + x.AA11 - x.grantEHV + x.AA12 + x.AA22, 'R&M ' + fmt(x.AA6) + ', utilities ' + fmt(x.AA7) + ', salary ' + fmt(x.AA9) + ', OH ' + fmt(x.AA10) + ', depreciation ' + fmt(x.AA11) + ', grant −' + fmt(x.grantEHV) + ', circle ' + fmt(x.AA22) + ' (memo, not added)');
        T.memoLast = true; break; }
      case 'adm':
        step('HO administrative cost × division share of total ' + ({ gfa: 'GFA', units: 'units' }[st.AL.hoBasis] || 'NAV'), x.hoAdmin, (st.AL.hoBasis === 'gfa' ? 'GFA ' + fmt(x.J3) + ' ÷ ' + fmt(st.GFA_T) : st.AL.hoBasis === 'units' ? 'Units ' + fmt(st.unitsBy[id] || 0) + ' ÷ ' + fmt(st.UNITS_T) : 'NAV ' + fmt(x.J1) + ' ÷ ' + fmt(st.BX3)) + ' = ' + pct(x.hoShare), [
          { label: 'HO R&M ' + fmt(st.HOrows.rm), v: x.ho.rm }, { label: 'HO salary (net of pool heads, incl. own pool share) ' + fmt(st.HOrows.emp), v: x.ho.emp },
          { label: 'HO other production OH ' + fmt(st.HOrows.opoh), v: x.ho.opoh }, { label: 'HO depreciation ' + fmt(st.HOrows.dep), v: x.ho.dep }, { label: 'HO utilities / 74103', v: x.ho.util + x.ho.dexp }]);
        break;
      case 'fin': step('HO finance charges × division share (same as HO cost)', x.hoFin, 'HO "Cost of Finance Charges" ₹' + fmt(st.HOrows.fin) + ' × ' + pct(x.hoShare), heads(st.hoCH.det, 'fin')); break;
      case 'nsr':
        step('Own revenue (61) and other operating income (62)', -(x.J.rev61 + x.J.rev62), 'Trial Balance — loc ' + x.loc, heads(x.det, 'rev61').concat(heads(x.det, 'rev62')).map(r => ({ label: r.label, v: -r.v })));
        step('Circle office revenue × total NAV share', -(x.J14 + x.J15), cname);
        step('HO revenue × division share (same as HO cost)', -x.hoRev, 'HO 61 ₹' + fmt(-st.HOrows.rev61) + ', 62 ₹' + fmt(-st.HOrows.rev62) + ' × ' + pct(x.hoShare));
        step('SLDC revenue × division share (' + (st.AL.sldcBasis === 'units' ? 'units' : 'LV NAV') + ')', -x.slRev, 'SLDC revenue × ' + pct(x.slShareRev));
        break;
      default: {
        const l = R.out.div[id].c2; step(lineName(line), l[line] || 0, 'Total of the lines above');
      }
    }
    T.value = line.startsWith('c1') ? R.out.div[id].c1[line.slice(3)] : R.out.div[id].c2[line];
    return T;
  }
  function lineName(k) { const l = LINES.find(x => x[0] === k); return l ? l[1] + '. ' + l[2] : k; }

  return { PL_SHEETS, parsers, parseFile, controls, FIELDS, colLetter, FILES, compute, trace, LINES, INPUT_LINES, CH_LABEL, fmt, norm, lineName, ALLOC_DEFAULT };
});
