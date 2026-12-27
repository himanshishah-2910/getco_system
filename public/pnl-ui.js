/* GETCO Cost Records — "Cost ↔ P&L" tab: TB head → Notes to Accounts line → P&L line, bridge per P&L line,
   division / circle view, Notes adjustments, new TB heads review, Excel download. Uses window.GETCOApp. */
(function () {
  'use strict';
  const A = window.GETCOApp; if (!A) return;
  const { ST, G, CFG, esc, inr, lakh, $ } = A;
  const L = v => lakh(v);
  const CH_KEYS = ['rev61', 'rev62', 'rm', 'util', 'dexp', 'emp', 'opoh', 'dep', 'fin', 'nci', 'nce'];
  const COST = new Set(['rev61', 'rev62', 'rm', 'util', 'dexp', 'emp', 'opoh', 'dep', 'fin']);
  const CH_SHORT = { rev61: 'Revenue from operations', rev62: 'Other operating income', rm: 'Repairs & maintenance', util: 'Utilities', dexp: 'Direct expenses (74103)', emp: 'Employees cost', opoh: 'Other production overheads', dep: 'Depreciation', fin: 'Finance charges', nci: 'Non-cost income (D-2)', nce: 'Non-cost expense (D-2)' };
  const WHERE = { rev61: 'C-2 line 26 Net sales', rev62: 'C-2 line 26 Net sales', rm: 'C-2 line 6 R&M (LV) · 12 EHV pool · 21 HO · 11 SLDC/circle', util: 'C-2 line 2 Utilities · 12 EHV bills', dexp: 'C-2 line 4 Direct expenses', emp: 'C-2 line 3 Employees · 12 EHV · 21 HO · 11 SLDC/circle', opoh: 'C-2 line 11 Other OH · 12 EHV · 21 HO', dep: 'C-2 line 10 Depreciation · 12 EHV · 21 HO', fin: 'C-2 line 24 Finance (HO) · 11/12 others', nci: 'Part D-2 — income not in cost', nce: 'Part D-2 — expense not in cost' };
  const chKey = lab => { const n = G.norm(lab || ''); for (const k of CH_KEYS) if (G.norm(CFG.CH_LABELS[k]) === n) return k; return ''; };

  // ---------------------------------------------------------------- model
  function model() {
    const X = ST.X, M = ST.M, R = ST.R, P = X && X.pl;
    if (!R || !P || !P.notes || !P.tb) return null;
    const LOC = {}; for (const l of M.locations) LOC[l.loc] = l;
    // file 8 TB by head
    const F8 = {}; for (const [code, name, sub, main, note, cy, ly] of P.tb) F8[code] = { code, name, sub, main, note, cy, ly };
    // circle TB (uploaded file 1) by head: all, cost locations, construction divisions, and by location
    const sys = {}, sysLoc = {};
    for (const [h, loc, , , c] of X.tb.rows) {
      if (!(h >= 60000 && h < 80000)) continue;
      const t = sys[h] || (sys[h] = { all: 0, om: 0, con: 0 }); t.all += c;
      if (LOC[loc] && LOC[loc].type === 'CONST') t.con += c; else t.om += c;
      (sysLoc[loc] || (sysLoc[loc] = {}))[h] = ((sysLoc[loc] || {})[h] || 0) + c;
    }
    // notes lines and their heads (SUMIF on sub group, case-insensitive)
    const bySub = {}; for (const f of Object.values(F8)) { const k = f.sub.toLowerCase().trim(); (bySub[k] || (bySub[k] = [])).push(f.code); }
    const lines = P.notes.map((n, i) => { const subs = [...new Set(n.subs.map(s => s.toLowerCase().trim()))]; const heads = [...new Set(subs.flatMap(s => bySub[s] || []))]; return Object.assign({ i, heads }, n); });
    // sign per note: + if the note shows TB balances as they are (expenses), − if reversed (income)
    const noteSign = {};
    for (const nt of new Set(lines.map(l => l.note))) { let j = 0, c = 0; for (const l of lines.filter(x => x.note === nt)) { j += l.J; c += l.heads.reduce((a, h) => a + F8[h].cy, 0); } noteSign[nt] = (j && c) ? (j * c < 0 ? -1 : 1) : ([32, 33].includes(nt) ? -1 : 1); }
    const headLine = {}; for (const l of lines) for (const h of l.heads) if (!(h in headLine)) headLine[h] = l;
    const plOf = nt => (P.plLines || []).find(p => p.note === nt);
    const mapOf = h => { const m = M.tbMap[h]; return m ? chKey(m[0]) : ''; };
    // all heads in the P&L range (either TB)
    const codes = [...new Set([...Object.keys(F8).map(Number).filter(h => h >= 60000 && h < 80000 || headLine[h]), ...Object.keys(sys).map(Number)])].sort((a, b) => a - b);
    const heads = codes.map(h => {
      const f = F8[h], s = sys[h] || { all: 0, om: 0, con: 0 }, l = headLine[h], k = mapOf(h);
      return { h, name: f ? f.name : ((M.tbMap[h] || [])[1] || ''), sub: f ? f.sub : '', main: f ? f.main : '', f8: f ? f.cy : 0, inF8: !!f, sys: s.all, om: s.om, con: s.con, inSys: !!sys[h], k, line: l || null, sign: l ? noteSign[l.note] : 1, pl: l ? plOf(l.note) : null };
    });
    // bridge per notes line and per P&L line (amounts shown with the P&L sign, rupees)
    for (const l of lines) {
      const s = noteSign[l.note]; const hs = heads.filter(x => x.line === l);
      l.inCost = s * hs.filter(x => COST.has(x.k)).reduce((a, x) => a + x.om, 0);
      l.nonCost = s * hs.reduce((a, x) => a + x.con + (x.k === 'nci' || x.k === 'nce' ? x.om : 0), 0);
      l.unmapped = s * hs.filter(x => !x.k).reduce((a, x) => a + x.om, 0);
      l.tbDiff = s * hs.reduce((a, x) => a + x.f8 - x.sys, 0);
      l.notesAdj = l.cur * 1e5 - s * hs.reduce((a, x) => a + x.f8, 0);
    }
    const bridge = (P.plLines || []).map(p => {
      const ls = lines.filter(l => l.note === p.note); const sm = k => ls.reduce((a, l) => a + l[k], 0);
      const notesTotal = ls.reduce((a, l) => a + l.cur * 1e5, 0);
      return { p, lines: ls, sign: noteSign[p.note], plv: p.cur * 1e5, inCost: sm('inCost'), nonCost: sm('nonCost'), unmapped: sm('unmapped'), tbDiff: sm('tbDiff'), notesAdj: sm('notesAdj'), noteVsPl: p.cur * 1e5 - notesTotal };
    });
    const orphan = heads.filter(x => !x.line && x.h >= 60000 && x.h < 80000 && (Math.abs(x.f8) > 0.5 || Math.abs(x.sys) > 0.5));
    return { P, F8, sys, sysLoc, lines, heads, bridge, orphan, noteSign, LOC, headLine, mapOf, plOf };
  }

  // ---------------------------------------------------------------- new TB heads review
  function suggest(h, D) {
    const f = D.F8[h]; const M = ST.M; const cnt = {};
    if (f && f.sub) { for (const g of Object.values(D.F8)) if (g.code !== h && g.sub === f.sub && M.tbMap[g.code]) { const k = chKey(M.tbMap[g.code][0]); if (k) cnt[k] = (cnt[k] || 0) + 1; } }
    let best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    if (best) return { k: best[0], why: 'Other heads in sub group "' + f.sub + '" go to ' + CH_SHORT[best[0]] + ' (' + best[1] + ' head' + (best[1] > 1 ? 's' : '') + ')' };
    const pre = String(h).slice(0, 3); const c2 = {};
    for (const [code, m] of Object.entries(M.tbMap)) if (code.startsWith(pre) && +code !== h) { const k = chKey(m[0]); if (k) c2[k] = (c2[k] || 0) + 1; }
    best = Object.entries(c2).sort((a, b) => b[1] - a[1])[0];
    if (best) return { k: best[0], why: 'Most heads in the ' + pre + 'xx series go to ' + CH_SHORT[best[0]] };
    return { k: h < 70000 ? 'nci' : 'nce', why: 'No similar head found — kept out of cost until you decide' };
  }
  function review(D) {
    const M = ST.M; const R = ST.R; const un = Object.entries(R.state.unmapped || {});
    const newLocs = [...new Set(ST.X.tb.rows.map(r => r[1]))].filter(l => !D.LOC[l]);
    const onlySys = D.heads.filter(x => x.inSys && !x.inF8 && Math.abs(x.sys) >= 1000);
    const onlyF8 = D.heads.filter(x => !x.inSys && x.inF8 && Math.abs(x.f8) >= 1000);
    return { un: un.map(([h, v]) => ({ h: +h, v, f: D.F8[h] || null, s: suggest(+h, D) })), newLocs, onlySys, onlyF8 };
  }

  // ---------------------------------------------------------------- render
  function render() {
    const main = $('#main'); const R = ST.R; const X = ST.X || {};
    if (!R) {
      const miss = A.missingFiles(X);
      main.innerHTML = `<h2>Cost ↔ P&amp;L mapping</h2><div class="card"><h3>No cost sheets for ${esc(A.periodLabel(ST.period))}</h3><p>The period chosen at the top is <b>${esc(A.periodLabel(ST.period))}</b>. ${miss.length ? 'For this period the system still needs ' + miss.length + ' of 8 files: ' + miss.map(esc).join('; ') + '.' : 'The cost sheets could not be computed — see Inputs &amp; checks.'}</p><p>If you uploaded the files for another year or quarter, choose that period in the box at the top (saved periods have a ✓).</p>${X.pl && X.pl.notes ? `<p class="small muted">File 8 for this period is read: ${X.pl.notes.length} Notes lines, ${(X.pl.tb || []).length} TB heads.</p>` : ''}</div>`;
      return;
    }
    if (!X.pl || !X.pl.notes || !X.pl.tb || !X.pl.notes.length) {
      main.innerHTML = `<h2>Cost ↔ P&amp;L mapping</h2><div class="card"><h3>File 8 needs to be read again</h3><p>This tab links every TB head to the Notes to Accounts and the Statement of Profit &amp; Loss. For that the system now also reads the sheets <b>"Notes to Accounts-II Ind As"</b> and <b>"Trial Balance …"</b> of file 8 (Balancesheet-GETCO).</p>${X.pl ? `<p class="small">What was read from file 8 for ${esc(A.periodLabel(ST.period))}: P&amp;L profit ₹${esc(X.pl.cur)} lakh · P&amp;L lines with a note no.: ${(X.pl.plLines || []).length} · Notes sheet: ${esc(X.pl.notesSheet || 'not found')} (${(X.pl.notes || []).length} lines) · TB sheet: ${esc(X.pl.tbSheet || 'not found')} (${(X.pl.tb || []).length} heads) · file: ${esc((X.meta && X.meta.files && X.meta.files.pl) || '')} · read on ${esc(X.meta && X.meta.parsedAt ? new Date(X.meta.parsedAt).toLocaleString('en-IN') : '')}.</p>` : ''}${A.isAdmin() ? `<div class="drop" style="text-align:left"><b>Upload file 8 here</b> (Balancesheet-GETCO …xlsx) for ${esc(A.periodLabel(ST.period))}. It is read and saved at once; the other 7 files stay as they are.<div style="margin-top:8px"><input type="file" id="pnlF8" accept=".xlsx,.xlsm,.xls"></div></div>` : '<p>The admin needs to upload file 8 again for ' + esc(A.periodLabel(ST.period)) + '.</p>'}</div>`;
      const fi = $('#pnlF8'); if (fi) fi.onchange = () => { const f = fi.files[0]; if (!f) return; ST.pending = { pl: f }; location.hash = '#inputs'; setTimeout(() => A.processPending({ back: '#pnl' }), 150); };
      return;
    }
    const D = model(); ST.pnl = ST.pnl || { view: 'bridge', group: 'pl', lvl: 'div', id: R.state.divList[0], q: '' };
    const S = ST.pnl; const rv = review(D);
    const plPbt = X.pl.cur * 1e5; const plInc = D.bridge.filter(b => b.sign < 0).reduce((a, b) => a + b.plv, 0), plExp = D.bridge.filter(b => b.sign > 0).reduce((a, b) => a + b.plv, 0);
    const provisional = rv.un.length;
    const views = [['bridge', 'Bridge by P&L line'], ['heads', 'TB head mapping'], ['level', 'Circle / division view'], ['adj', 'Adjustments & differences'], ['new', 'New TB heads' + (provisional ? ' (' + provisional + ')' : '')]];
    main.innerHTML = `<h2>Cost ↔ P&amp;L mapping <span class="small muted">(${esc(A.periodLabel(ST.period))}, ₹ lakh)</span></h2>
      ${provisional ? `<div class="banner"><b>Provisional:</b> ${provisional} new TB head${provisional > 1 ? 's are' : ' is'} not mapped to a costing head yet. ${A.isAdmin() ? 'Confirm them under "New TB heads".' : 'The admin will confirm them.'}</div>` : ''}
      <div class="kpis"><div class="kpi slab"><span>Profit before tax — P&amp;L</span><b>₹${L(plPbt)} lakh</b></div><div class="kpi"><span>Income in P&amp;L</span><b>₹${L(plInc)} lakh</b></div><div class="kpi"><span>Expenses in P&amp;L</span><b>₹${L(plExp)} lakh</b></div><div class="kpi"><span>TB heads linked</span><b>${D.heads.filter(x => x.line).length}</b><span>${D.lines.length} Notes lines · ${D.bridge.length} P&amp;L lines</span></div></div>
      <div class="row"><div class="seg" role="group" aria-label="View" style="flex-wrap:wrap">${views.map(([k, l]) => `<button data-pv="${k}" aria-pressed="${S.view === k}">${l}</button>`).join('')}</div><span class="sp"></span><div class="dlgrp"><b>Download</b><button id="pnlXlsx">Excel</button></div></div>
      <div id="pnlOut" style="margin-top:14px">${view(S.view, D, rv)}</div>`;
    for (const b of document.querySelectorAll('[data-pv]')) b.onclick = () => { S.view = b.dataset.pv; render(); };
    $('#pnlXlsx').onclick = () => excel(D, rv);
    bindView(S.view, D, rv);
  }
  const td = (v, cls = '') => `<td class="n ${cls}">${Math.abs(v) < 500 ? '—' : L(v)}</td>`;
  function view(v, D, rv) {
    if (v === 'bridge') return bridgeView(D);
    if (v === 'heads') return headsView(D);
    if (v === 'level') return levelView(D);
    if (v === 'adj') return adjView(D, rv);
    if (v === 'new') return newView(D, rv);
    return '';
  }
  function bindView(v, D, rv) {
    if (v === 'heads') { const i = $('#pnlQ'); i.oninput = () => { ST.pnl.q = i.value; $('#pnlHeads').innerHTML = headsRows(D); }; $('#pnlGroup').onchange = e => { ST.pnl.group = e.target.value; $('#pnlHeads').innerHTML = headsRows(D); }; }
    if (v === 'level') { $('#lvLvl').onchange = e => { ST.pnl.lvl = e.target.value; ST.pnl.id = e.target.value === 'div' ? ST.R.state.divList[0] : ST.R.state.circles[0].name; render(); }; $('#lvId').onchange = e => { ST.pnl.id = e.target.value; render(); }; }
    if (v === 'new' && A.isAdmin() && $('#nhConfirm')) $('#nhConfirm').onclick = () => {
      const ch = []; for (const s of document.querySelectorAll('[data-nh]')) { const h = s.dataset.nh; const cb = document.querySelector(`[data-nhc="${h}"]`); if (!cb.checked) continue; const r = rv.un.find(x => String(x.h) === h); ch.push({ kind: 'tbMap', path: h, value: [CFG.CH_LABELS[s.value], r.f ? r.f.name : 'Head ' + h], prev: null, label: 'New TB head ' + h + (r.f ? ' ' + r.f.name : '') + ' → ' + CFG.CH_LABELS[s.value] }); }
      if (!ch.length) { $('#nhMsg').textContent = 'Tick at least one head.'; return; }
      window.GETCOExt.changeDialog({ title: 'Confirm mapping of new TB heads', changes: ch, note: 'After this the heads are in the cost sheets (or in Part D-2 if non-cost) and the "Provisional" note goes away for them.' });
    };
  }
  // ---- bridge
  function bridgeView(D) {
    const rows = D.bridge.map(b => {
      const chk = b.plv - (b.inCost + b.nonCost + b.unmapped + b.tbDiff + b.notesAdj + b.noteVsPl);
      const sub = b.lines.map(l => { const c = l.cur * 1e5 - (l.inCost + l.nonCost + l.unmapped + l.tbDiff + l.notesAdj); return `<tr class="small"><td style="padding-left:24px">${esc(l.label)}${l.group ? ` <span class="muted">(${esc(l.group)})</span>` : ''}</td><td>${l.note}</td>${td(l.cur * 1e5)}${td(l.inCost)}${td(l.nonCost)}${td(l.unmapped)}${td(l.tbDiff)}${td(l.notesAdj, Math.abs(l.notesAdj) >= 500 ? 'adjrow' : '')}<td class="n">${Math.abs(c) < 500 ? '✓' : L(c)}</td></tr>`; }).join('');
      return `<tr class="tot"><td>${esc(b.p.label)}</td><td>${b.p.note}</td>${td(b.plv)}${td(b.inCost)}${td(b.nonCost)}${td(b.unmapped)}${td(b.tbDiff)}${td(b.notesAdj + b.noteVsPl, Math.abs(b.notesAdj + b.noteVsPl) >= 500 ? 'adjrow' : '')}<td class="n">${Math.abs(chk) < 500 ? '✓' : L(chk)}</td></tr>${sub}`;
    }).join('');
    const orphan = D.orphan.length ? `<div class="card" style="margin-top:12px"><h3>P&amp;L heads that are in no Notes line</h3><p class="small muted">TB heads in the P&amp;L range (60000–79999) whose sub group is not picked by any Notes formula, so they are not in the P&amp;L.</p><table class="small"><thead><tr><th>Head</th><th>Name</th><th>Sub group</th><th>Costing head</th><th class="n">File 8 TB ₹</th><th class="n">Circle TB ₹</th></tr></thead><tbody>${D.orphan.map(x => `<tr><td>${x.h}</td><td>${esc(x.name)}</td><td>${esc(x.sub)}</td><td>${esc(CH_SHORT[x.k] || 'not mapped')}</td><td class="n">${inr(x.f8, 2)}</td><td class="n">${inr(x.sys, 2)}</td></tr>`).join('')}</tbody></table></div>` : '';
    return `<div class="card"><h3>How each P&amp;L line is made up</h3><p class="small muted">P&amp;L line = in cost records + not in cost (Part D-2) + not mapped yet + difference between the circle TB and file 8's TB + adjustments typed in the Notes. Click a line's Notes rows to see them. Pink = an adjustment made directly in the Notes.</p>
      <div class="scroll" style="max-height:640px"><table><thead><tr><th>P&amp;L line / Notes line</th><th>Note</th><th class="n">As in P&amp;L</th><th class="n">In cost records</th><th class="n">Not in cost (D-2)</th><th class="n">Not mapped</th><th class="n">TB difference</th><th class="n">Notes adjustment</th><th class="n">Check</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="small muted" style="margin-top:8px">"In cost records" = TB heads at O&amp;M locations mapped to a costing head (they reach C-2 through the normal LV / EHV split and allocations). "Not in cost" = non-cost heads and everything booked at construction divisions. Adjustments in the adjustments register are cost-records only and do not change the P&amp;L; they are listed under "Adjustments &amp; differences".</p></div>${orphan}`;
  }
  // ---- head-wise
  function headsView(D) {
    return `<div class="card"><h3>TB head mapping — cost sheet ↔ Notes ↔ P&amp;L</h3><div class="row"><label class="small">Group by <select id="pnlGroup"><option value="pl" ${ST.pnl.group === 'pl' ? 'selected' : ''}>P&amp;L line → Notes line → TB head</option><option value="cost" ${ST.pnl.group === 'cost' ? 'selected' : ''}>Costing head → TB head → Notes / P&amp;L</option></select></label><input type="search" id="pnlQ" placeholder="Search head, name, note…" value="${esc(ST.pnl.q || '')}" aria-label="Search"></div>
      <div class="scroll" style="max-height:640px;margin-top:10px"><table class="small"><thead><tr><th>TB head</th><th>Name</th><th>Costing head → cost sheet</th><th>Notes line</th><th>P&amp;L line</th><th class="n">Circle TB ₹</th><th class="n">File 8 TB ₹</th><th class="n">Difference ₹</th></tr></thead><tbody id="pnlHeads">${headsRows(D)}</tbody></table></div></div>`;
  }
  function headsRows(D) {
    const q = (ST.pnl.q || '').toLowerCase();
    const hs = D.heads.filter(x => (Math.abs(x.f8) > 0.5 || Math.abs(x.sys) > 0.5) && (!q || (x.h + ' ' + x.name + ' ' + x.sub + ' ' + (x.line ? x.line.label + ' ' + x.line.note : '') + ' ' + (x.pl ? x.pl.label : '') + ' ' + (CH_SHORT[x.k] || '')).toLowerCase().includes(q)));
    const grp = ST.pnl.group === 'cost' ? (x => x.k ? CH_SHORT[x.k] + ' — ' + WHERE[x.k] : 'Not mapped to a costing head') : (x => x.pl ? x.pl.label + ' (Note ' + x.pl.note + ')' : 'In no Notes line');
    const ord = ST.pnl.group === 'cost' ? (x => (CH_KEYS.indexOf(x.k) + 1 || 99) * 1e6 + x.h) : (x => (x.pl ? x.pl.note : 99) * 1e7 + (x.line ? x.line.i : 9999) * 1e5 + x.h % 1e5);
    hs.sort((a, b) => ord(a) - ord(b));
    let last = null, out = '';
    for (const x of hs) {
      const g = grp(x); if (g !== last) { const tot = hs.filter(y => grp(y) === g).reduce((a, y) => a + y.sys, 0); out += `<tr class="tot"><td colspan="5">${esc(g)}</td><td class="n">${inr(tot)}</td><td colspan="2"></td></tr>`; last = g; }
      const diff = x.f8 - x.sys;
      out += `<tr><td>${x.h}</td><td>${esc(x.name)}</td><td>${x.k ? esc(CH_SHORT[x.k]) + (x.con && Math.abs(x.con) > 0.5 ? ` <span class="muted">(₹${inr(x.con)} at construction divisions → D-2)</span>` : '') : '<b>Not mapped</b>'}</td><td>${x.line ? 'Note ' + x.line.note + ': ' + esc(x.line.label) : '<span class="muted">—</span>'}</td><td>${x.pl ? esc(x.pl.label) : '<span class="muted">—</span>'}</td><td class="n">${inr(x.sys)}</td><td class="n">${inr(x.f8)}</td><td class="n ${Math.abs(diff) >= 1 ? 'adjrow' : ''}">${Math.abs(diff) < 1 ? '—' : inr(diff)}</td></tr>`;
    }
    return out || '<tr><td colspan="8" class="muted">Nothing matches.</td></tr>';
  }
  // ---- circle / division
  function divParts(d, D) {
    const st = ST.R.state; const x = st.D[d]; const own = D.sysLoc[x.loc] || {};
    const rows = Object.entries(own).filter(([, v]) => Math.abs(v) > 0.5).map(([h, v]) => { h = +h; const l = D.headLine[h]; const k = D.mapOf(h); return { h, name: (D.F8[h] || {}).name || (ST.M.tbMap[h] || [])[1] || '', k, line: l, pl: l ? D.plOf(l.note) : null, v }; }).sort((a, b) => a.h - b.h);
    const adj = (st.adjRows || []).filter(a => a.loc === x.loc);
    const ehvOut = -(x.AA6 + x.AA7 + x.AA8 + x.AA9 + x.AA10 + x.AA11 + x.AA12);
    const alloc = [
      ['Less: EHV part of own cost (goes to the company EHV pool)', ehvOut, 'Lines 2, 3, 4, 6, 10, 11 → pool'],
      ['Gratuity / leave / capitalisation pool share (75840, 75862, 75740, 75900)', x.AH8, 'Line 3 Employees'],
      ['Less: LV share of grant 63300 (from HO)', -x.grantLV, 'Line 10 Depreciation'],
      ['Circle office cost — LV share', x.U22, 'Line 11 Other overheads'],
      ['SLDC cost — LV share', x.slAdmin + x.slFin, 'Line 11 Other overheads'],
      ['Share of company EHV pool', x.isp, 'Line 12 Industry specific'],
      ['HO cost share', x.hoAdmin, 'Line 21 Administrative overheads'],
      ['HO finance share', x.hoFin, 'Line 24 Finance cost']
    ];
    const revIn = [['Circle office revenue share', -(x.J14 + x.J15)], ['HO revenue share', -x.hoRev], ['SLDC revenue share', -x.slRev]];
    return { x, rows, adj, alloc, revIn };
  }
  function levelView(D) {
    const st = ST.R.state; const S = ST.pnl;
    const opts = S.lvl === 'div' ? st.circles.map(c => `<optgroup label="${esc(c.name)}">${c.divs.map(d => `<option ${S.id === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</optgroup>`).join('') : st.circles.map(c => `<option ${S.id === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    const divs = S.lvl === 'div' ? [S.id] : (st.circles.find(c => c.name === S.id) || st.circles[0]).divs;
    const parts = divs.map(d => divParts(d, D));
    // own TB heads (summed over the divisions)
    const own = {}; for (const p of parts) for (const r of p.rows) { const o = own[r.h] || (own[r.h] = Object.assign({}, r, { v: 0 })); o.v += r.v; }
    const ownRows = Object.values(own).sort((a, b) => a.h - b.h);
    const costOwn = ownRows.filter(r => COST.has(r.k) && !r.k.startsWith('rev')).reduce((a, r) => a + r.v, 0), revOwn = -ownRows.filter(r => r.k === 'rev61' || r.k === 'rev62').reduce((a, r) => a + r.v, 0);
    const allocSum = parts[0].alloc.map((a, i) => [a[0], parts.reduce((s, p) => s + p.alloc[i][1], 0), a[2]]);
    const revSum = parts[0].revIn.map((a, i) => [a[0], parts.reduce((s, p) => s + p.revIn[i][1], 0)]);
    const out = divs.reduce((o, d) => { const c = ST.R.out.div[d].c2; o.cos += c.cos; o.nsr += c.nsr; o.margin += c.margin; return o; }, { cos: 0, nsr: 0, margin: 0 });
    const builtCos = costOwn + allocSum.reduce((a, r) => a + r[1], 0) + parts.reduce((a, p) => a + p.adj.reduce((s, r) => s + (COST.has(r.to) && !r.to.startsWith('rev') ? r.vT : 0) + (COST.has(r.from) && !r.from.startsWith('rev') ? r.vF : 0), 0), 0);
    const builtRev = revOwn + revSum.reduce((a, r) => a + r[1], 0) - parts.reduce((a, p) => a + p.adj.reduce((s, r) => s + (r.to.startsWith('rev') ? r.vT : 0) + (r.from.startsWith('rev') ? r.vF : 0), 0), 0);
    const adjRows = parts.flatMap(p => p.adj);
    const circleOffice = S.lvl === 'circle' ? (() => { const c = st.circles.find(cc => cc.name === S.id); const o = D.sysLoc[c.code] || {}; const rs = Object.entries(o).filter(([, v]) => Math.abs(v) > 0.5); return rs.length ? `<div class="card"><h3>Circle office's own TB heads (location ${c.code})</h3><p class="small muted">Shared to its divisions; already inside "Circle office cost — LV share" and the EHV pool above.</p><table class="small"><tbody>${rs.map(([h, v]) => { const l = D.headLine[+h]; return `<tr><td>${h}</td><td>${esc((D.F8[h] || {}).name || (ST.M.tbMap[h] || [])[1] || '')}</td><td>${esc(CH_SHORT[D.mapOf(+h)] || 'not mapped')}</td><td>${l ? 'Note ' + l.note + ': ' + esc(l.label) : '—'}</td><td class="n">${inr(v)}</td></tr>`; }).join('')}</tbody></table></div>` : ''; })() : '';
    return `<div class="card"><div class="row"><select id="lvLvl" aria-label="Level"><option value="div" ${S.lvl === 'div' ? 'selected' : ''}>Division</option><option value="circle" ${S.lvl === 'circle' ? 'selected' : ''}>Circle</option></select><select id="lvId" aria-label="Choose">${opts}</select></div>
      <div class="kpis"><div class="kpi"><span>Cost of sales (C-2)</span><b>₹${L(out.cos)} lakh</b><span>Built below: ₹${L(builtCos)} lakh</span></div><div class="kpi"><span>Net sales (C-2)</span><b>₹${L(out.nsr)} lakh</b><span>Built below: ₹${L(builtRev)} lakh</span></div><div class="kpi"><span>Margin</span><b>₹${L(out.margin)} lakh</b></div></div>
      <h3>1. Own TB heads at ${S.lvl === 'div' ? 'this division' : 'its divisions'}</h3><div class="scroll" style="max-height:420px"><table class="small"><thead><tr><th>TB head</th><th>Name</th><th>Costing head</th><th>Notes line</th><th>P&amp;L line</th><th class="n">TB ₹</th></tr></thead><tbody>${ownRows.map(r => `<tr><td>${r.h}</td><td>${esc(r.name)}</td><td>${r.k ? esc(CH_SHORT[r.k]) : '<b>Not mapped</b>'}</td><td>${r.line ? 'Note ' + r.line.note + ': ' + esc(r.line.label) : '—'}</td><td>${r.pl ? esc(r.pl.label) : '—'}</td><td class="n">${inr(r.v)}</td></tr>`).join('')}${adjRows.map(a => `<tr class="adjrow"><td>Adj. ${a.id}</td><td>${esc(a.reason || '')}</td><td>${esc(CH_SHORT[a.from] || a.from)} → ${esc(CH_SHORT[a.to] || a.to)}</td><td colspan="2">Adjustments register (cost records only, not in P&amp;L)</td><td class="n">${inr(a.amount)}</td></tr>`).join('')}</tbody></table></div>
      <h3 style="margin-top:14px">2. Allocated in from other locations (no TB head here)</h3><table class="small"><thead><tr><th>Item</th><th>Where it goes in C-2</th><th class="n">₹</th></tr></thead><tbody>${allocSum.map(([l, v, w]) => `<tr><td>${esc(l)}</td><td class="muted">${esc(w)}</td><td class="n">${inr(v)}</td></tr>`).join('')}<tr class="tot"><td colspan="2">Cost of sales = own cost heads ₹${inr(costOwn)} + adjustments + items above</td><td class="n">${inr(builtCos)}</td></tr>${revSum.map(([l, v]) => `<tr><td>${esc(l)}</td><td class="muted">Line 26 Net sales</td><td class="n">${inr(v)}</td></tr>`).join('')}<tr class="tot"><td colspan="2">Net sales = own revenue ₹${inr(revOwn)} + shares above</td><td class="n">${inr(builtRev)}</td></tr></tbody></table>
      <p class="small muted">C-2 lines are rounded to the rupee line by line, so "built" can differ from C-2 by a few rupees.</p></div>${circleOffice}`;
  }
  // ---- adjustments & differences
  function adjView(D, rv) {
    const nAdj = D.lines.filter(l => Math.abs(l.notesAdj) >= 500);
    const diffs = D.heads.filter(x => Math.abs(x.f8 - x.sys) >= 1000).sort((a, b) => Math.abs(b.f8 - b.sys) - Math.abs(a.f8 - a.sys));
    const reg = ST.R.state.adjRows || [];
    return `<div class="card"><h3>Adjustments typed directly in the Notes to Accounts</h3><p class="small muted">Notes lines whose figure is not exactly the sum of their TB heads in file 8 — a manual "+0.01", a rounding, or a formula that reads another workbook.</p>${nAdj.length ? `<table class="small"><thead><tr><th>Notes row</th><th>Note</th><th>Line</th><th class="n">Notes figure (lakh)</th><th class="n">From file 8 TB (lakh)</th><th class="n">Adjustment (lakh)</th><th>Why</th></tr></thead><tbody>${nAdj.map(l => `<tr class="adjrow"><td>${l.row}</td><td>${l.note}</td><td>${esc(l.label)}</td><td class="n">${inr(l.cur, 2)}</td><td class="n">${inr(l.cur - l.notesAdj / 1e5, 2)}</td><td class="n">${inr(l.notesAdj / 1e5, 2)}</td><td>${l.ext ? 'Formula reads another workbook (external link), not this TB' : /[+-]\s*0?\.\d+\s*$/.test(l.gf) ? 'Manual figure added in the formula: ' + esc(l.gf) : 'Rounding'}</td></tr>`).join('')}</tbody></table>` : '<p class="small">None — every Notes line equals its TB heads.</p>'}</div>
      <div class="card"><h3>Circle TB (file 1) vs file 8's TB — by head</h3><p class="small muted">Heads where the uploaded circle trial balance and the TB sheet inside file 8 do not agree (₹1,000 or more).</p>${diffs.length ? `<div class="scroll" style="max-height:360px"><table class="small"><thead><tr><th>Head</th><th>Name</th><th>Notes line</th><th class="n">Circle TB ₹</th><th class="n">File 8 TB ₹</th><th class="n">Difference ₹</th></tr></thead><tbody>${diffs.map(x => `<tr><td>${x.h}</td><td>${esc(x.name)}</td><td>${x.line ? 'Note ' + x.line.note + ': ' + esc(x.line.label) : '—'}</td><td class="n">${inr(x.sys)}</td><td class="n">${inr(x.f8)}</td><td class="n">${inr(x.f8 - x.sys)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small">The two trial balances agree head by head.</p>'}</div>
      <div class="card"><h3>Adjustments register (cost records only)</h3><p class="small muted">These change the cost sheets, not the books, so they do not appear in the P&amp;L. Cost-only entries show in Part D-2.</p>${reg.length ? `<table class="small"><thead><tr><th>No.</th><th>Location</th><th>From → To</th><th class="n">₹</th><th>Reason</th></tr></thead><tbody>${reg.map(a => `<tr class="adjrow"><td>${a.id}</td><td>${esc((D.LOC[a.loc] || {}).name || a.loc)}</td><td>${esc(CH_SHORT[a.from] || 'Cost-only item')} → ${esc(CH_SHORT[a.to] || a.to)}</td><td class="n">${inr(a.amount, 2)}</td><td>${esc(a.reason || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="small">No applied adjustments for this period.</p>'}</div>`;
  }
  // ---- new TB heads
  function newView(D, rv) {
    const admin = A.isAdmin();
    const un = rv.un.length ? `<div class="card"><h3>New TB heads with no costing head</h3><p class="small">These heads have a balance in the circle TB but are not in the TB head mapping. On the P&amp;L side they are linked automatically through file 8's sub group. On the cost side the system suggests a costing head; ${admin ? 'tick the ones you agree with (change the suggestion if needed) and confirm once.' : 'the admin confirms them once.'} Until then the figures are provisional and Part D-2 shows them as "Unmapped TB heads".</p>
      <div class="scroll"><table class="small"><thead><tr>${admin ? '<th></th>' : ''}<th>Head</th><th>Name (file 8)</th><th>Sub group / Notes line</th><th class="n">Balance ₹</th><th>Suggested costing head</th><th>Why</th></tr></thead><tbody>${rv.un.map(r => { const l = D.headLine[r.h]; return `<tr>${admin ? `<td><input type="checkbox" data-nhc="${r.h}" checked aria-label="Confirm ${r.h}"></td>` : ''}<td>${r.h}</td><td>${esc(r.f ? r.f.name : 'not in file 8')}</td><td>${esc(r.f ? r.f.sub : '—')}${l ? '<br>Note ' + l.note + ': ' + esc(l.label) : ''}</td><td class="n">${inr(r.v)}</td><td>${admin ? `<select data-nh="${r.h}">${CH_KEYS.map(k => `<option value="${k}" ${k === r.s.k ? 'selected' : ''}>${esc(CH_SHORT[k])}</option>`).join('')}</select>` : esc(CH_SHORT[r.s.k])}</td><td class="muted">${esc(r.s.why)}</td></tr>`; }).join('')}</tbody></table></div>
      ${admin ? '<div class="row" style="margin-top:10px"><button class="pri" id="nhConfirm">Review and confirm</button><span class="small" id="nhMsg"></span></div>' : ''}</div>` : '<div class="card"><h3>New TB heads</h3><p class="small">Every TB head with a balance has a costing head. Nothing to confirm.</p></div>';
    const lst = (t, arr, f) => `<div class="card"><h3>${t}</h3>${arr.length ? `<table class="small"><tbody>${arr.map(f).join('')}</tbody></table>` : '<p class="small">None.</p>'}</div>`;
    return un + `<div class="grid2">${lst('In the circle TB but not in file 8\'s TB', rv.onlySys, x => `<tr><td>${x.h}</td><td>${esc(x.name)}</td><td class="n">${inr(x.sys)}</td></tr>`)}${lst('In file 8\'s TB but not in the circle TB', rv.onlyF8, x => `<tr><td>${x.h}</td><td>${esc(x.name)}</td><td class="n">${inr(x.f8)}</td></tr>`)}</div>` + lst('New locations in the circle TB (not in the masters)', rv.newLocs, l => `<tr><td>${l}</td><td>${A.isAdmin() ? 'Add it under Masters → Circles &amp; divisions (if it is a division), otherwise its balances stay out of the cost sheets.' : 'The admin will add it to the masters.'}</td></tr>`);
  }

  // ---------------------------------------------------------------- Excel
  function excel(D, rv) {
    const wb = XLSX.utils.book_new(); const lk = v => Math.round(v / 1e3) / 100;
    const add = (n, rows, w) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = (w || rows[1] || rows[0]).map((x, i) => ({ wch: typeof x === 'number' ? x : i < 2 ? 34 : 16 })); XLSX.utils.book_append_sheet(wb, ws, n); };
    const head = [['GETCO — Cost ↔ P&L mapping — ' + A.periodLabel(ST.period) + ' (₹ lakh)'], []];
    add('Bridge', [...head, ['P&L line / Notes line', 'Note', 'As in P&L', 'In cost records', 'Not in cost (D-2)', 'Not mapped', 'TB difference', 'Notes adjustment', 'Check'],
      ...D.bridge.flatMap(b => [[b.p.label, b.p.note, lk(b.plv), lk(b.inCost), lk(b.nonCost), lk(b.unmapped), lk(b.tbDiff), lk(b.notesAdj + b.noteVsPl), lk(b.plv - (b.inCost + b.nonCost + b.unmapped + b.tbDiff + b.notesAdj + b.noteVsPl))],
        ...b.lines.map(l => ['   ' + l.label, l.note, l.cur, lk(l.inCost), lk(l.nonCost), lk(l.unmapped), lk(l.tbDiff), lk(l.notesAdj), lk(l.cur * 1e5 - (l.inCost + l.nonCost + l.unmapped + l.tbDiff + l.notesAdj))])])], [44, 6, 14, 14, 14, 12, 12, 14, 10]);
    add('TB head mapping', [['TB head', 'Name', 'Sub group (file 8)', 'Costing head', 'Goes to', 'Note', 'Notes line', 'P&L line', 'Circle TB ₹', 'File 8 TB ₹', 'Difference ₹', 'At construction divisions ₹'],
      ...D.heads.filter(x => Math.abs(x.f8) > 0.5 || Math.abs(x.sys) > 0.5).map(x => [x.h, x.name, x.sub, CH_SHORT[x.k] || 'Not mapped', WHERE[x.k] || '', x.line ? x.line.note : '', x.line ? x.line.label : '', x.pl ? x.pl.label : '', Math.round(x.sys * 100) / 100, Math.round(x.f8 * 100) / 100, Math.round((x.f8 - x.sys) * 100) / 100, Math.round(x.con * 100) / 100])], [10, 34, 24, 26, 40, 6, 34, 28, 16, 16, 14, 16]);
    const dv = [['Circle', 'Division', 'Kind', 'TB head / item', 'Name', 'Costing head', 'Notes line', 'P&L line', '₹']];
    for (const c of ST.R.state.circles) for (const d of c.divs) { const p = divParts(d, D);
      for (const r of p.rows) dv.push([c.name, d, 'Own TB head', r.h, r.name, CH_SHORT[r.k] || 'Not mapped', r.line ? 'Note ' + r.line.note + ': ' + r.line.label : '', r.pl ? r.pl.label : '', Math.round(r.v)]);
      for (const a of p.adj) dv.push([c.name, d, 'Adjustment no. ' + a.id, '', a.reason || '', (CH_SHORT[a.from] || 'Cost-only') + ' → ' + (CH_SHORT[a.to] || a.to), '', 'Cost records only', Math.round(a.amount)]);
      for (const [l, v, w] of p.alloc) dv.push([c.name, d, 'Allocated in', '', l, w, '', '', Math.round(v)]);
      for (const [l, v] of p.revIn) dv.push([c.name, d, 'Allocated in (revenue)', '', l, 'Line 26 Net sales', '', '', Math.round(v)]); }
    add('Division detail', dv, [22, 26, 18, 10, 40, 30, 34, 26, 16]);
    add('Adjustments', [['Notes adjustments (typed in the Notes)'], ['Row', 'Note', 'Line', 'Notes figure (lakh)', 'Adjustment (lakh)', 'Why'], ...D.lines.filter(l => Math.abs(l.notesAdj) >= 500).map(l => [l.row, l.note, l.label, l.cur, Math.round(l.notesAdj / 1e3) / 100, l.ext ? 'External workbook link' : l.gf]), [], ['Adjustments register (cost records only)'], ['No.', 'Location', 'From', 'To', '₹', 'Reason'], ...(ST.R.state.adjRows || []).map(a => [a.id, (D.LOC[a.loc] || {}).name || a.loc, CH_SHORT[a.from] || 'Cost-only', CH_SHORT[a.to] || a.to, a.amount, a.reason || '']), [], ['New TB heads not mapped yet'], ['Head', 'Name', 'Balance ₹', 'Suggested', 'Why'], ...rv.un.map(r => [r.h, r.f ? r.f.name : '', Math.round(r.v), CH_SHORT[r.s.k], r.s.why])], [10, 26, 40, 18, 18, 50]);
    XLSX.writeFile(wb, 'GETCO Cost to PL mapping ' + ST.period + '.xlsx');
  }

  // banner on report tabs while new heads are unmapped
  function provisionalBanner(t) {
    if (!['c1', 'c2', 'd2', 'mis'].includes(t) || !ST.R) return;
    const n = Object.keys(ST.R.state.unmapped || {}).length; if (!n) return;
    const h2 = $('#main h2'); if (h2) h2.insertAdjacentHTML('afterend', `<div class="banner"><b>Provisional:</b> ${n} new TB head${n > 1 ? 's have' : ' has'} no costing head yet, so ${n > 1 ? 'they are' : 'it is'} not in the cost sheets. See Cost ↔ P&amp;L → New TB heads.</div>`);
  }
  const E = window.GETCOExt || (window.GETCOExt = {});
  E.renderPnl = render;
  const prevAfter = E.afterRender; E.afterRender = t => { if (prevAfter) prevAfter(t); provisionalBanner(t); };
})();
