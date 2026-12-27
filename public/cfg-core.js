// GETCO Cost Records — shared rules for the editable masters, change log and adjustments register.
// Used by the browser (window.GETCO_CFG) and by the server (require). No browser or server APIs here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GETCO_CFG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- periods: "2026-27-Q2" = FY 2026-27, upto quarter 2 ----------
  const periodKey = (fy, q) => fy + '-Q' + q;
  function parsePeriod(k) { const m = /^(\d{4})-(\d{2})-Q([1-4])$/.exec(String(k || '')); return m ? { fy: m[1] + '-' + m[2], q: +m[3], y: +m[1] } : null; }
  const periodOrd = k => { const p = parsePeriod(k); return p ? p.y * 10 + p.q : -1; };
  const fyStart = fy => +String(fy).slice(0, 4);
  const fyOf = y => y + '-' + String((y + 1) % 100).padStart(2, '0');
  const prevFy = fy => fyOf(fyStart(fy) - 1);
  const nextFy = fy => fyOf(fyStart(fy) + 1);
  const Q_LABEL = { 1: 'Q1 (Apr–Jun)', 2: 'Q2 (Apr–Sep)', 3: 'Q3 (Apr–Dec)', 4: 'Q4 (Apr–Mar, full year)' };
  const Q_MONTH = { 1: 'jun', 2: 'sep', 3: 'dec', 4: 'mar' };

  // ---------- costing heads that adjustments may use ----------
  const CATS = {
    util: { label: 'Utilities', nature: 'exp', cost: true },
    emp: { label: 'Employees cost', nature: 'exp', cost: true },
    dexp: { label: 'Direct expenses (74103)', nature: 'exp', cost: true },
    rm: { label: 'Repairs & maintenance', nature: 'exp', cost: true },
    opoh: { label: 'Other production overheads', nature: 'exp', cost: true },
    dep: { label: 'Depreciation', nature: 'exp', cost: true },
    fin: { label: 'Finance charges', nature: 'exp', cost: true },
    rev61: { label: 'Revenue from operations', nature: 'inc', cost: true },
    rev62: { label: 'Other operating income', nature: 'inc', cost: true },
    nce: { label: 'Non-cost expense (Part D-2)', nature: 'exp', cost: false },
    nci: { label: 'Non-cost income (Part D-2)', nature: 'inc', cost: false },
    cadj: { label: 'Cost-only item, not in books (Part D-2)', nature: 'any', cost: false }
  };
  // costing-head label stored in the TB head mapping -> engine key
  const CH_LABELS = {
    rev61: 'Revenue from Operations', rev62: 'Other Operating Income', rm: 'Cost of Repairs & Maintenance (Direct)',
    util: 'Cost of Utilities Consumed (specify details as per 2B)', dexp: 'Direct Expenses (Outsourced Substation Maintainance)',
    emp: 'Cost of Direct Employees (Direct Expenses)', opoh: 'Cost of Other Production Overheads', dep: 'Cost of Depreciation or Amortization (Direct)',
    fin: 'Cost of Finance Charges', nci: 'Non Cost Income', nce: 'Non Cost Expense'
  };
  const ADJ_TYPES = {
    reclass: 'Reclass between cost heads',
    noncost: 'Cost ↔ non-cost (Part D-2)',
    costonly: 'Cost-only entry (not in books)'
  };
  function validateAdj(a) {
    const e = [];
    if (!ADJ_TYPES[a.type]) e.push('Choose the type of adjustment.');
    if (!a.fy || !(a.fromQ >= 1 && a.fromQ <= 4)) e.push('Choose the year and quarter.');
    if (!(a.loc > 0)) e.push('Choose the location.');
    if (!(Math.abs(+a.amount) > 0)) e.push('Enter an amount.');
    if (!String(a.reason || '').trim()) e.push('Enter the reason.');
    const F = CATS[a.from], T = CATS[a.to];
    if (!F || !T) e.push('Choose both From and To.');
    else if (a.from === a.to) e.push('From and To must be different.');
    else if (a.type === 'reclass' && !(F.cost && T.cost && F.nature === T.nature)) e.push('A reclass moves an amount between two cost heads of the same kind (expense to expense, or income to income).');
    else if (a.type === 'noncost' && !((F.cost && !T.cost && a.to !== 'cadj' && F.nature === T.nature) || (!F.cost && a.from !== 'cadj' && T.cost && F.nature === T.nature))) e.push('Cost ↔ non-cost moves an expense to or from Non-cost expense, or an income to or from Non-cost income.');
    else if (a.type === 'costonly' && !(a.from === 'cadj' && T.cost)) e.push('A cost-only entry goes From "Cost-only item" To a cost head.');
    return e;
  }

  // ---------- applying the change log to the base masters ----------
  const clone = o => JSON.parse(JSON.stringify(o));
  function activeChanges(cfg, pk) {
    const ord = periodOrd(pk);
    return (cfg && cfg.changes || []).filter(c => !c.undone && periodOrd(c.from) <= ord).sort((a, b) => a.id - b.id);
  }
  // returns { M, settings, alloc, yearEnd, openCap, formats }
  function applyChanges(baseM, cfg, pk) {
    const M = clone(baseM);
    const out = { M, settings: {}, alloc: {}, yearEnd: [], openCap: {}, formats: {}, synonyms: {}, priorFigures: {} };
    for (const c of activeChanges(cfg, pk)) {
      const v = c.value;
      switch (c.kind) {
        case 'setting': out.settings[c.path] = v; break;
        case 'alloc': out.alloc[c.path] = v; break;
        case 'yearEnd': out.yearEnd = v || []; break;
        case 'openCap': out.openCap[c.path] = v; break; // path = division name, value = KVA
        case 'format': if (v) out.formats[c.path] = v; else delete out.formats[c.path]; break;
        case 'synonyms': out.synonyms[c.path] = v || {}; break;
        case 'priorFigures': if (v) out.priorFigures[c.path] = v; else delete out.priorFigures[c.path]; break;
        case 'divDistrict': M.divDistrict = M.divDistrict || {}; M.divDistrict[c.path] = v; break;
        case 'tbMap': if (v) M.tbMap[c.path] = v; else delete M.tbMap[c.path]; break;
        case 'ehvAdd': {
          if (c.path === 'assets') { M.ehvAssets = M.ehvAssets.filter(x => x.code !== v.code); M.ehvAssets.push(v); }
          else if (c.path === 'payroll') { M.ehvPayroll = M.ehvPayroll.filter(x => !(x.loc === v.loc && x.org === v.org)); M.ehvPayroll.push(v); }
          else if (c.path === 'bills') { if (!M.rptEhvSS.includes(v)) M.rptEhvSS.push(v); }
          break;
        }
        case 'ehvRemove': {
          if (c.path === 'assets') M.ehvAssets = M.ehvAssets.filter(x => x.code !== v);
          else if (c.path === 'payroll') M.ehvPayroll = M.ehvPayroll.filter(x => (x.loc + '|' + x.org) !== v);
          else if (c.path === 'bills') M.rptEhvSS = M.rptEhvSS.filter(x => x !== v);
          break;
        }
        case 'addDivision': {
          // v = { loc, name, circle (code), district, capNames:[{circle,div}], rptNames:[{circle,div}], payrollLocs:[loc6], unitName }
          if (!M.locations.some(l => l.loc === v.loc)) M.locations.push({ loc: v.loc, name: v.name, type: 'DIV', circle: v.circle });
          const cc = M.circles.find(x => x.code === v.circle); if (cc && !cc.divs.includes(v.name)) cc.divs.push(v.name);
          M.divDistrict = M.divDistrict || {}; if (v.district) M.divDistrict[v.name] = v.district;
          for (const n of v.capNames || []) M.capAlias.push({ circle: n.circle, div: n.div, master: v.name });
          for (const n of v.rptNames || []) M.rptDivAlias.push({ circle: n.circle, div: n.div, master: v.name });
          for (const p of v.payrollLocs || []) M.payrollLoc[p] = v.name;
          if (v.unitName) { M.unitAlias = M.unitAlias || {}; M.unitAlias[v.unitName] = v.name; }
          break;
        }
        case 'alias': { // path = 'cap'|'rpt'|'unit', value = { circle, div, master } or { name, master }
          if (c.path === 'cap') M.capAlias.push(v);
          else if (c.path === 'rpt') M.rptDivAlias.push(v);
          else if (c.path === 'unit') { M.unitAlias = M.unitAlias || {}; M.unitAlias[v.name] = v.master; }
          else if (c.path === 'payroll') M.payrollLoc[v.loc] = v.master;
          break;
        }
      }
    }
    return out;
  }
  // adjustments that count for a period: same FY, from-quarter not after this quarter, applied
  function adjustmentsFor(cfg, pk) {
    const p = parsePeriod(pk); if (!p) return [];
    return (cfg && cfg.adjustments || []).filter(a => a.status === 'applied' && a.fy === p.fy && a.fromQ <= p.q);
  }

  // ---------- server-side action handling (also used locally when there is no server) ----------
  const KINDS = ['setting', 'alloc', 'yearEnd', 'openCap', 'format', 'synonyms', 'priorFigures', 'divDistrict', 'tbMap', 'ehvAdd', 'ehvRemove', 'addDivision', 'alias'];
  function emptyCfg() { return { version: 0, nextId: 1, changes: [], adjustments: [] }; }
  function act(cfg, action, who, now) {
    cfg = cfg || emptyCfg(); if (!cfg.nextId) cfg.nextId = 1 + Math.max(0, ...cfg.changes.map(c => c.id), ...cfg.adjustments.map(a => a.id));
    const at = now || new Date().toISOString(); const by = who || 'admin';
    const p = action && action.payload || {}; const t = action && action.type;
    const fail = m => { const e = new Error(m); e.status = 400; throw e; };
    if (t === 'change') {
      if (!KINDS.includes(p.kind)) fail('Unknown kind of change.');
      if (!parsePeriod(p.from)) fail('Choose the year and quarter the change takes effect from.');
      if (!String(p.reason || '').trim()) fail('Enter the reason for the change.');
      const c = { id: cfg.nextId++, at, by, from: p.from, kind: p.kind, path: p.path == null ? '' : String(p.path), value: p.value === undefined ? null : p.value, prev: p.prev === undefined ? null : p.prev, label: String(p.label || ''), reason: String(p.reason).trim() };
      cfg.changes.push(c);
    } else if (t === 'changes') {
      const list = p.list || []; if (!list.length) fail('No changes to save.');
      if (!parsePeriod(p.from)) fail('Choose the year and quarter the change takes effect from.');
      if (!String(p.reason || '').trim()) fail('Enter the reason for the change.');
      for (const x of list) { if (!KINDS.includes(x.kind)) fail('Unknown kind of change.'); cfg.changes.push({ id: cfg.nextId++, at, by, from: p.from, kind: x.kind, path: x.path == null ? '' : String(x.path), value: x.value === undefined ? null : x.value, prev: x.prev === undefined ? null : x.prev, label: String(x.label || ''), reason: String(p.reason).trim(), batch: list.length > 1 ? at : undefined }); }
    } else if (t === 'undo') {
      const c = cfg.changes.find(x => x.id === p.id); if (!c) fail('Change not found.'); if (c.undone) fail('This change is already undone.');
      if (!String(p.reason || '').trim()) fail('Enter the reason for undoing.');
      c.undone = { at, by, reason: String(p.reason).trim() };
    } else if (t === 'adjAdd') {
      const a = Object.assign({}, p.adj); a.amount = +a.amount; a.fromQ = +a.fromQ; a.loc = +a.loc;
      const errs = validateAdj(a); if (errs.length) fail(errs.join(' '));
      const e = { id: cfg.nextId++, at, by, fy: a.fy, fromQ: a.fromQ, type: a.type, loc: a.loc, locName: String(a.locName || ''), from: a.from, to: a.to, amount: Math.round(a.amount * 100) / 100, lvEhv: 'normal', head: a.head ? String(a.head) : '', ref: String(a.ref || ''), reason: String(a.reason).trim(), status: p.apply ? 'applied' : 'draft' };
      if (p.apply) { e.appliedAt = at; e.appliedBy = by; }
      cfg.adjustments.push(e);
    } else if (t === 'adjApply') {
      const a = cfg.adjustments.find(x => x.id === p.id); if (!a) fail('Adjustment not found.'); if (a.status !== 'draft') fail('Only a draft can be applied.');
      a.status = 'applied'; a.appliedAt = at; a.appliedBy = by;
    } else if (t === 'adjDiscard') {
      const a = cfg.adjustments.find(x => x.id === p.id); if (!a) fail('Adjustment not found.'); if (a.status !== 'draft') fail('Only a draft can be discarded. Reverse an applied entry instead.');
      a.status = 'discarded'; a.discardedAt = at; a.discardedBy = by;
    } else if (t === 'adjReverse') {
      const a = cfg.adjustments.find(x => x.id === p.id); if (!a) fail('Adjustment not found.'); if (a.status !== 'applied') fail('Only an applied entry can be reversed.');
      if (cfg.adjustments.some(x => x.reversalOf === a.id)) fail('This entry is already reversed.');
      if (!String(p.reason || '').trim()) fail('Enter the reason for the reversal.');
      cfg.adjustments.push({ id: cfg.nextId++, at, by, fy: a.fy, fromQ: p.fromQ ? +p.fromQ : a.fromQ, type: a.type, loc: a.loc, locName: a.locName, from: a.from, to: a.to, amount: -a.amount, lvEhv: a.lvEhv, head: a.head, ref: a.ref, reason: 'Reversal of no. ' + a.id + ': ' + String(p.reason).trim(), status: 'applied', appliedAt: at, appliedBy: by, reversalOf: a.id });
    } else fail('Unknown action.');
    cfg.version = (cfg.version || 0) + 1;
    return cfg;
  }

  return { periodKey, parsePeriod, periodOrd, prevFy, nextFy, fyStart, Q_LABEL, Q_MONTH, CATS, CH_LABELS, ADJ_TYPES, validateAdj, applyChanges, activeChanges, adjustmentsFor, emptyCfg, act, KINDS };
});
