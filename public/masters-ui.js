/* GETCO Cost Records — Masters editor, adjustments register, masters change log and column mapping.
   Uses window.GETCOApp from the main page. Every change has an effective year/quarter, a reason, a preview and undo. */
(function () {
  'use strict';
  const A = window.GETCOApp; if (!A) return;
  const { ST, G, CFG, esc, inr, lakh, $ } = A;
  const L = v => lakh(v);
  const CH_KEYS = ['rev61', 'rev62', 'rm', 'util', 'dexp', 'emp', 'opoh', 'dep', 'fin', 'nci', 'nce'];
  const chOfLabel = lab => { const n = G.norm(lab); for (const k of CH_KEYS) if (G.norm(CFG.CH_LABELS[k]) === n) return k; return ''; };
  const ALLOC = [
    ['rmSplit', 'R&M: split between LV and EHV on', [['gfa', 'GFA (filed basis)'], ['nav', 'NAV']]],
    ['ohSplit', 'Other production overheads: LV / EHV split on', [['nav', 'NAV (filed basis)'], ['gfa', 'GFA']]],
    ['finSplit', 'Division finance heads: LV / EHV split on', [['nav', 'NAV (filed basis)'], ['gfa', 'GFA']]],
    ['hoBasis', 'HO cost shared to divisions on', [['nav', 'Total NAV (filed basis)'], ['gfa', 'Total GFA'], ['units', 'Units transmitted']]],
    ['sldcBasis', 'SLDC cost and revenue shared on', [['lvnav', 'LV NAV (filed basis)'], ['units', 'Units transmitted']]],
    ['ehvPool', 'Company EHV pool shared on', [['lvnav', 'LV NAV (filed basis)'], ['lvgfa', 'LV GFA'], ['units', 'Units transmitted']]],
    ['circleBasis', 'Circle office cost shared on', [['actuals', 'Divisions\' own cost of the same head (filed basis)'], ['nav', 'Division NAV']]]
  ];
  const SETTINGS = [
    ['lvNav', 'LV NAV used for sharing SLDC cost and the EHV pool (FY 2025-26 full year only; other periods always use TB NAV − EHV NAV)', [['filed', 'Typed LV NAV from the filed FY 2025-26 working'], ['derived', 'TB NAV minus EHV NAV from the asset register']]],
    ['grantFormula', 'EHV share of grant 63300', [['filed', 'As in the filed working: (division depreciation ÷ total) × EHV depreciation'], ['corrected', 'Division grant × EHV depreciation ÷ division depreciation']]],
    ['incentiveInPool', 'HO incentive 75419', [[false, 'Not in the gratuity pool (filed working)'], [true, 'Put in the gratuity pool']]],
    ['autoNewEhvAssets', 'New 132 KV+ sub-stations in the SS Location Report', [[true, 'Add to EHV automatically'], [false, 'Do not add; list them in the checks']]],
    ['autoNewEhvPayroll', 'Payroll locations named 132/220/400 KV that are not in the EHV list', [[false, 'Keep in LV; list them in the checks'], [true, 'Treat as EHV']]],
    ['autoNewEhvUtil', 'Electricity bills that look EHV but are not in the EHV bill list', [[false, 'Keep in LV; list them in the checks'], [true, 'Treat as EHV']]]
  ];
  const TREAT = { A: 'A — take as booked', B: 'B — spread on last year (last year × quarters ÷ 4)', C: 'C — spread on an amount entered (amount × quarters ÷ 4)' };

  // ---------- small helpers ----------
  const periodList = () => { const b = CFG.fyStart(ST.Mbase.fy); const o = []; for (let y = b; y <= b + 5; y++) for (let q = 1; q <= 4; q++) o.push(CFG.periodKey(y + '-' + String((y + 1) % 100).padStart(2, '0'), q)); return o; };
  const periodSelect = (id, sel) => `<select id="${id}">${periodList().map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(A.periodLabel(k))}</option>`).join('')}</select>`;
  const fyOptions = sel => { const b = CFG.fyStart(ST.Mbase.fy); let o = ''; for (let y = b - 1; y <= b + 5; y++) { const f = y + '-' + String((y + 1) % 100).padStart(2, '0'); o += `<option ${f === sel ? 'selected' : ''}>${f}</option>`; } return o; };
  const locOptions = sel => ST.M.locations.filter(l => l.type !== 'CONST').sort((a, b) => ({ HO: 0, SLDC: 1, CIRCLE: 2, DIV: 3 })[a.type] - ({ HO: 0, SLDC: 1, CIRCLE: 2, DIV: 3 })[b.type] || a.loc - b.loc).map(l => `<option value="${l.loc}" ${+sel === l.loc ? 'selected' : ''}>${esc(l.name)} (${l.loc})</option>`).join('');
  const locName = loc => { const l = ST.M.locations.find(x => x.loc === +loc); return l ? l.name : String(loc); };
  const when = t => t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const short = v => { if (v == null) return '—'; if (typeof v !== 'object') return String(v); if (Array.isArray(v)) return v.length > 3 ? v.length + ' items' : v.map(short).join(', '); const s = JSON.stringify(v); return s.length > 90 ? s.slice(0, 88) + '…' : s; };
  function modal(html) {
    closeModal();
    const m = document.createElement('div'); m.className = 'modal'; m.id = 'gmodal';
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(m); m.addEventListener('click', e => { if (e.target === m) closeModal(); });
    const f = m.querySelector('input,select,textarea,button'); if (f) f.focus();
    return m;
  }
  function closeModal() { const m = $('#gmodal'); if (m) m.remove(); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  // ---------- preview: compute the current period with a different config ----------
  function computeWith(cfg) {
    if (!ST.R) return null;
    const keep = { cfg: ST.cfg, M: ST.M, applied: ST.applied, settings: ST.settings, EXT: ST.EXT };
    try { ST.cfg = cfg; A.applyPeriod(); return G.compute(ST.M, ST.X, ST.settings, ST.EXT); }
    catch (e) { return { error: e.message }; }
    finally { Object.assign(ST, keep); }
  }
  function diffHTML(R0, R1, opts = {}) {
    if (!R0) return '<p class="small muted">No figures are loaded for ' + esc(A.periodLabel(ST.period)) + ', so there is nothing to preview. The change is still saved.</p>';
    if (!R1 || R1.error) return '<p class="small" style="color:#b42318">The figures could not be computed with this change: ' + esc(R1 && R1.error) + '</p>';
    const ks = G.LINES.map(l => l[0]); const rows = [];
    for (const d of R0.state.divList) {
      const a = R0.out.div[d], b = R1.out.div[d]; if (!b) continue;
      const ch = ks.filter(k => Math.abs((b.c2[k] || 0) - (a.c2[k] || 0)) >= 1).filter(k => !['total', 'cosp', 'tsa', 'coss', 'csbf'].includes(k));
      const c1 = ['inst', 'enh', 'tot', 'units'].filter(k => Math.abs((b.c1[k] || 0) - (a.c1[k] || 0)) >= 0.5);
      if (ch.length || c1.length) rows.push({ d, ch, c1, dcos: b.c2.cos - a.c2.cos, dm: b.c2.margin - a.c2.margin });
    }
    rows.sort((x, y) => Math.abs(y.dcos) + Math.abs(y.dm) - Math.abs(x.dcos) - Math.abs(x.dm));
    const c0 = R0.out.company.c2, c1 = R1.out.company.c2;
    const d2c = R1.d2.financial - R0.d2.financial;
    const sgn = v => Math.abs(v) < 500 ? 'No change' : (v > 0 ? '+' : '') + '₹' + L(v) + ' lakh';
    const head = `<div class="kpis"><div class="kpi"><span>Divisions that change</span><b>${rows.length}</b></div><div class="kpi"><span>Company cost of sales</span><b>${sgn(c1.cos - c0.cos)}</b></div><div class="kpi"><span>Company margin</span><b>${sgn(c1.margin - c0.margin)}</b></div><div class="kpi"><span>D-2 profit as per books</span><b>${Math.abs(d2c) < 1e3 ? 'No change' : '₹' + L(d2c) + ' lakh'}</b></div></div>`;
    if (!rows.length) return head + '<p class="small muted">No figure in C-1 or C-2 changes for ' + esc(A.periodLabel(ST.period)) + '.' + (opts.d2 ? ' Only Part D-2 lines move.' : '') + '</p>';
    const body = rows.map(r => `<tr><td>${esc(r.d)}</td><td class="small">${r.ch.map(k => esc(G.lineName(k).replace(/^\d+\. /, '')) + ' ' + ((R1.out.div[r.d].c2[k] - R0.out.div[r.d].c2[k]) >= 0 ? '+' : '') + L(R1.out.div[r.d].c2[k] - R0.out.div[r.d].c2[k])).join(' · ')}${r.c1.length ? (r.ch.length ? ' · ' : '') + 'C-1: ' + r.c1.join(', ') : ''}</td><td class="n">${L(r.dcos)}</td><td class="n">${L(r.dm)}</td></tr>`).join('');
    return head + `<div class="scroll" style="max-height:300px"><table><thead><tr><th>Division</th><th>Lines that change (₹ lakh)</th><th class="n">Δ Cost of sales</th><th class="n">Δ Margin</th></tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // ---------- change dialog: effective from, reason, preview, save ----------
  function changeDialog({ title, changes, note, fromDefault, onSaved, onCancel }) {
    const list = changes.map(c => `<li>${esc(c.label || (c.kind + ' ' + c.path))}${c.prev !== undefined ? ` <span class="muted small">(was: ${esc(short(c.prev))})</span>` : ''}</li>`).join('');
    const m = modal(`<h3 style="margin-top:0">${esc(title)}</h3>${note ? `<p class="small muted">${esc(note)}</p>` : ''}<ul class="small" style="max-height:160px;overflow:auto">${list}</ul>
      <div class="form"><label>Takes effect from${periodSelect('cdFrom', fromDefault || ST.period)}</label><label style="grid-column:1/-1">Reason (required)<textarea id="cdWhy" rows="2" placeholder="Why is this changed? e.g. client letter dated …"></textarea></label></div>
      <p class="small muted">Periods before the chosen quarter keep their old masters. Saved runs of earlier periods never change. You can undo this later from the change log.</p>
      <h4>Impact on ${esc(A.periodLabel(ST.period))}</h4><div id="cdPrev" class="small muted">Working out the impact…</div>
      <div class="row" style="margin-top:12px"><button class="pri" id="cdSave">Save change</button><button id="cdCancel">Cancel</button><span class="small" id="cdMsg"></span></div>`);
    const prev = () => {
      const from = $('#cdFrom').value;
      if (CFG.periodOrd(from) > CFG.periodOrd(ST.period)) { $('#cdPrev').innerHTML = '<p class="small">This change starts after ' + esc(A.periodLabel(ST.period)) + ', so the figures on screen do not change. Switch the period at the top to see its effect there.</p>'; return; }
      let tmp; try { tmp = CFG.act(JSON.parse(JSON.stringify(ST.cfg)), { type: 'changes', payload: { from, reason: 'preview', list: changes } }, 'preview'); } catch (e) { $('#cdPrev').textContent = e.message; return; }
      $('#cdPrev').innerHTML = diffHTML(ST.R, computeWith(tmp));
    };
    setTimeout(prev, 20); $('#cdFrom').onchange = prev;
    $('#cdCancel').onclick = () => { closeModal(); if (onCancel) onCancel(); };
    $('#cdSave').onclick = async () => {
      const reason = $('#cdWhy').value.trim(); if (!reason) { $('#cdMsg').textContent = 'Please enter the reason.'; $('#cdWhy').focus(); return; }
      $('#cdSave').disabled = true; $('#cdMsg').textContent = 'Saving…';
      const r = await A.cfgAct({ type: 'changes', payload: { from: $('#cdFrom').value, reason, list: changes } });
      if (!r.ok) { $('#cdSave').disabled = false; $('#cdMsg').textContent = 'Not saved: ' + r.error; return; }
      closeModal(); if (onSaved) onSaved(); else A.route();
    };
    return m;
  }
  function reasonDialog(title, text, onOk, extra) {
    modal(`<h3 style="margin-top:0">${esc(title)}</h3><p class="small">${text}</p>${extra || ''}<label class="small">Reason (required)<textarea id="rdWhy" rows="2" style="width:100%"></textarea></label><div class="row" style="margin-top:10px"><button class="pri" id="rdOk">Confirm</button><button id="rdCancel">Cancel</button><span class="small" id="rdMsg"></span></div>`);
    $('#rdCancel').onclick = closeModal;
    $('#rdOk').onclick = async () => { const w = $('#rdWhy').value.trim(); if (!w) { $('#rdMsg').textContent = 'Please enter the reason.'; return; } $('#rdOk').disabled = true; const r = await onOk(w); if (r && !r.ok) { $('#rdOk').disabled = false; $('#rdMsg').textContent = 'Not saved: ' + r.error; return; } closeModal(); A.route(); };
  }

  // =====================================================================
  // MASTERS TAB (admin)
  // =====================================================================
  const MT = [['div', 'Circles & divisions'], ['heads', 'TB head mapping'], ['alloc', 'Allocation basis'], ['ehv', 'EHV lists'], ['ye', 'Year-end items'], ['open', 'Opening data'], ['set', 'Settings & file formats'], ['log', 'Change log'], ['xl', 'Download / upload masters']];
  function renderMasters() {
    ST.mTab = ST.mTab || 'div';
    const M = ST.M; const n = (ST.cfg.changes || []).filter(c => !c.undone).length;
    $('#main').innerHTML = `<h2>Masters &amp; settings</h2>
      <div class="banner">Showing the masters that apply to <b>${esc(A.periodLabel(ST.period))}</b> (${n} change${n === 1 ? '' : 's'} in the log). Every change needs a reason and the quarter it starts from, shows its impact first, and can be undone. Changes are shared with every login.</div>
      <div class="seg" role="group" aria-label="Masters section" style="flex-wrap:wrap">${MT.map(([k, l]) => `<button data-ms="${k}" aria-pressed="${ST.mTab === k}">${l}</button>`).join('')}</div>
      <div id="msOut" style="margin-top:14px">${section(ST.mTab, M)}</div>`;
    for (const b of document.querySelectorAll('[data-ms]')) b.onclick = () => { ST.mTab = b.dataset.ms; renderMasters(); };
    bindSection(ST.mTab, M);
  }
  function section(k, M) {
    if (k === 'div') return divSection(M);
    if (k === 'heads') return headsSection(M);
    if (k === 'alloc') return `<div class="card"><h3>Allocation basis</h3><p class="small muted">How shared costs are split. The defaults reproduce the filed working.</p><div class="form">${ALLOC.map(([key, lab, opts]) => `<label>${esc(lab)}<select data-al="${key}">${opts.map(([v, t]) => `<option value="${v}" ${(ST.EXT.alloc && ST.EXT.alloc[key] || G.ALLOC_DEFAULT[key]) === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`).join('')}</div><div class="row" style="margin-top:12px"><button class="pri" id="alSave">Review and save changes</button><span class="small muted" id="alMsg"></span></div></div>`;
    if (k === 'ehv') return ehvSection(M);
    if (k === 'ye') return yeSection();
    if (k === 'open') return openSection(M);
    if (k === 'set') return setSection();
    if (k === 'log') return `<div class="card"><h3>Change log</h3>${logView(true)}</div>`;
    if (k === 'xl') return `<div class="card"><h3>Masters as Excel</h3><p class="small">Download the masters that apply to ${esc(A.periodLabel(ST.period))}, edit them in Excel, and upload the file back. The system lists every difference and asks for one reason and start quarter for all of them before saving.</p><div class="row"><button class="pri" id="xlDown">Download masters (Excel)</button><label class="small">Upload edited masters: <input type="file" id="xlUp" accept=".xlsx,.xls"></label></div><p class="small muted" id="xlMsg"></p></div>`;
    return '';
  }
  function bindSection(k, M) {
    if (k === 'div') bindDiv(M);
    if (k === 'heads') bindHeads(M);
    if (k === 'alloc') $('#alSave').onclick = () => {
      const cur = Object.assign({}, G.ALLOC_DEFAULT, ST.EXT.alloc || {}); const ch = [];
      for (const s of document.querySelectorAll('[data-al]')) if (s.value !== cur[s.dataset.al]) { const d = ALLOC.find(a => a[0] === s.dataset.al); ch.push({ kind: 'alloc', path: s.dataset.al, value: s.value, prev: cur[s.dataset.al], label: d[1] + ': ' + d[2].find(o => o[0] === s.value)[1] }); }
      if (!ch.length) { $('#alMsg').textContent = 'Nothing changed.'; return; }
      changeDialog({ title: 'Change allocation basis', changes: ch });
    };
    if (k === 'ehv') bindEhv(M);
    if (k === 'ye') bindYe();
    if (k === 'open') bindOpen(M);
    if (k === 'set') bindSet();
    if (k === 'log') bindLog();
    if (k === 'xl') bindXl(M);
  }

  // ---- circles & divisions
  function divSection(M) {
    const circ = M.circles.map(c => `<tr><td><b>${esc(c.name)}</b> (${c.code})</td><td class="small">${c.divs.map(d => { const l = M.locations.find(x => x.name === d) || {}; return esc(d) + ' <span class="muted">(' + l.loc + (M.divDistrict && M.divDistrict[d] ? ', ' + esc(M.divDistrict[d]) : '') + ')</span>'; }).join('<br>')}</td></tr>`).join('');
    const circOpts = M.circles.map(c => `<option value="${c.code}">${esc(c.name)}</option>`).join('');
    const divOpts = M.circles.flatMap(c => c.divs).map(d => `<option>${esc(d)}</option>`).join('');
    return `<div class="grid2"><div class="card"><h3>Add a new division</h3><p class="small muted">Give the TB location code and the names this division has in the other files, so every file maps to it.</p><div class="form">
      <label>TB location code<input type="number" id="ndLoc" placeholder="e.g. 218"></label><label>Division name<input type="text" id="ndName" placeholder="e.g. Mundra Tr Division"></label>
      <label>Circle<select id="ndCirc">${circOpts}</select></label><label>District (for the map)<input type="text" id="ndDist" placeholder="e.g. Kachchh"></label>
      <label>Name in the capacity file (Circle | Division)<input type="text" id="ndCap" placeholder="Anjar | Mundra"></label><label>Name in the RPT file (Circle | Division)<input type="text" id="ndRpt" placeholder="ANJAR | MUNDRA TR DIVISION"></label>
      <label>Payroll location codes (6 digits, comma separated)<input type="text" id="ndPay" placeholder="950812, 950813"></label><label>Column name in ENERGY UNIT WORKING<input type="text" id="ndUnit" placeholder="Mundra"></label></div>
      <div class="row" style="margin-top:10px"><button class="pri" id="ndAdd">Review and add</button><span class="small" id="ndMsg"></span></div></div>
      <div class="card"><h3>Add a name used in a file</h3><p class="small muted">When a file spells a division differently, map that spelling to the division.</p><div class="form">
      <label>File<select id="alType"><option value="cap">Capacity file (Circle | Division)</option><option value="rpt">RPT bills file (Circle | Division)</option><option value="unit">ENERGY UNIT WORKING column</option><option value="payroll">Payroll location code (6 digits)</option></select></label>
      <label>Name in the file<input type="text" id="alName" placeholder="Circle | Division, or the column name"></label><label>Division<select id="alDiv">${divOpts}</select></label></div>
      <div class="row" style="margin-top:10px"><button class="pri" id="alAdd">Review and add</button><span class="small" id="alAddMsg"></span></div></div></div>
      <div class="card"><h3>Circles and divisions in use</h3><div class="scroll" style="max-height:520px"><table><thead><tr><th>Circle</th><th>Divisions (TB location, district)</th></tr></thead><tbody>${circ}</tbody></table></div></div>`;
  }
  const pairs = t => String(t || '').split(/[;\n]/).map(x => x.split('|').map(y => y.trim())).filter(p => p.length === 2 && p[0] && p[1]).map(([circle, div]) => ({ circle, div }));
  function bindDiv(M) {
    $('#ndAdd').onclick = () => {
      const loc = +$('#ndLoc').value, name = $('#ndName').value.trim(), circle = +$('#ndCirc').value;
      if (!(loc > 0) || !name) { $('#ndMsg').textContent = 'Enter the location code and the name.'; return; }
      if (M.locations.some(l => l.loc === loc)) { $('#ndMsg').textContent = 'Location ' + loc + ' is already in the masters (' + locName(loc) + ').'; return; }
      const v = { loc, name, circle, district: $('#ndDist').value.trim(), capNames: pairs($('#ndCap').value), rptNames: pairs($('#ndRpt').value), payrollLocs: $('#ndPay').value.split(/[,\s]+/).filter(x => /^\d{6}$/.test(x)), unitName: $('#ndUnit').value.trim() };
      changeDialog({ title: 'Add a division', changes: [{ kind: 'addDivision', path: String(loc), value: v, label: 'Add ' + name + ' (location ' + loc + ') under ' + locName(circle) }], note: 'Its LV/EHV split, HO, SLDC and EHV pool shares are worked out from its own TB, assets and units. Its opening capacity for the year is 0 unless you enter it under Opening data.' });
    };
    $('#alAdd').onclick = () => {
      const t = $('#alType').value, nm = $('#alName').value.trim(), d = $('#alDiv').value;
      if (!nm) { $('#alAddMsg').textContent = 'Enter the name used in the file.'; return; }
      let v;
      if (t === 'cap' || t === 'rpt') { const p = pairs(nm)[0]; if (!p) { $('#alAddMsg').textContent = 'Write it as Circle | Division.'; return; } v = Object.assign(p, { master: d }); }
      else if (t === 'payroll') { if (!/^\d{6}$/.test(nm)) { $('#alAddMsg').textContent = 'A payroll location code has 6 digits.'; return; } v = { loc: nm, master: d }; }
      else v = { name: nm, master: d };
      changeDialog({ title: 'Add a name used in a file', changes: [{ kind: 'alias', path: t, value: v, label: '"' + nm + '" in the ' + $('#alType').selectedOptions[0].text + ' → ' + d }] });
    };
  }
  // ---- TB head mapping
  function headsSection(M) {
    return `<div class="card"><h3>TB head mapping</h3><p class="small muted">Which costing head each TB head goes to. Change the costing head in the list (it opens a review), or add a new head below.</p>
      <div class="row"><input type="search" id="hdQ" placeholder="Search head code or name…" value="${esc(ST.hdQ || '')}" aria-label="Search heads"><span class="small muted" id="hdCount"></span></div>
      <div class="scroll" style="max-height:480px;margin-top:10px"><table><thead><tr><th>Head</th><th>Name</th><th>Costing head</th></tr></thead><tbody id="hdBody"></tbody></table></div>
      <h4>Add a new TB head</h4><div class="form"><label>Head code<input type="number" id="nhCode"></label><label>Name<input type="text" id="nhName"></label><label>Costing head<select id="nhCh">${CH_KEYS.map(k => `<option value="${k}">${esc(CFG.CH_LABELS[k])}</option>`).join('')}</select></label></div>
      <div class="row" style="margin-top:10px"><button class="pri" id="nhAdd">Review and add</button><span class="small" id="nhMsg"></span></div></div>`;
  }
  function bindHeads(M) {
    const draw = () => {
      const q = (ST.hdQ || '').toLowerCase(); const all = Object.entries(M.tbMap).filter(([h, m]) => !q || (h + ' ' + m[1] + ' ' + m[0]).toLowerCase().includes(q)).sort((a, b) => +a[0] - +b[0]);
      $('#hdCount').textContent = all.length + ' heads' + (all.length > 300 ? ' (first 300 shown — search to narrow)' : '');
      $('#hdBody').innerHTML = all.slice(0, 300).map(([h, m]) => { const k = chOfLabel(m[0]); return `<tr><td>${esc(h)}</td><td>${esc(m[1])}</td><td><select data-hd="${esc(h)}" aria-label="Costing head of ${esc(h)}">${CH_KEYS.map(x => `<option value="${x}" ${x === k ? 'selected' : ''}>${esc(CFG.CH_LABELS[x])}</option>`).join('')}</select></td></tr>`; }).join('');
      for (const s of document.querySelectorAll('[data-hd]')) s.onchange = () => {
        const h = s.dataset.hd; const old = M.tbMap[h];
        changeDialog({ title: 'Change the costing head of TB head ' + h, changes: [{ kind: 'tbMap', path: h, value: [CFG.CH_LABELS[s.value], old[1]], prev: old, label: h + ' ' + old[1] + ': ' + old[0] + ' → ' + CFG.CH_LABELS[s.value] }], onSaved: () => renderMasters(), onCancel: draw });
      };
    };
    draw(); $('#hdQ').oninput = e => { ST.hdQ = e.target.value; draw(); };
    $('#nhAdd').onclick = () => {
      const h = String(+$('#nhCode').value || ''), nm = $('#nhName').value.trim(), k = $('#nhCh').value;
      if (!h || !nm) { $('#nhMsg').textContent = 'Enter the head code and name.'; return; }
      if (M.tbMap[h]) { $('#nhMsg').textContent = 'Head ' + h + ' is already mapped (' + M.tbMap[h][0] + '). Change it in the list.'; return; }
      changeDialog({ title: 'Add TB head ' + h, changes: [{ kind: 'tbMap', path: h, value: [CFG.CH_LABELS[k], nm], prev: null, label: h + ' ' + nm + ' → ' + CFG.CH_LABELS[k] }] });
    };
  }
  // ---- EHV lists
  function ehvSection(M) {
    const q = (ST.ehvQ || '').toLowerCase(); const hit = t => !q || String(t).toLowerCase().includes(q);
    const divOpts = M.circles.flatMap(c => c.divs).map(d => `<option>${esc(d)}</option>`).join('');
    const a = M.ehvAssets.filter(x => hit(x.code + x.div + x.name + x.kv)), p = M.ehvPayroll.filter(x => hit(x.loc + x.org + x.div)), b = M.rptEhvSS.filter(hit);
    return `<div class="row"><input type="search" id="ehvQ" placeholder="Search…" value="${esc(ST.ehvQ || '')}" aria-label="Search EHV lists"></div>
    <div class="grid2" style="margin-top:12px"><div class="card"><h3>EHV sub-stations (asset codes) — ${M.ehvAssets.length}</h3><div class="scroll" style="max-height:300px"><table><thead><tr><th>Code</th><th>Sub-station</th><th>Division</th><th></th></tr></thead><tbody>${a.slice(0, 200).map(x => `<tr><td>${esc(x.code)}</td><td>${esc(x.name || x.ss)} <span class="muted">${esc(x.kv || '')}</span></td><td class="small">${esc(x.div)}</td><td><button data-rm="assets|${esc(x.code)}">Remove</button></td></tr>`).join('')}</tbody></table></div>
      <div class="form" style="margin-top:10px"><label>Asset code (Loc-SS)<input type="text" id="eaCode" placeholder="252-36"></label><label>Name<input type="text" id="eaName" placeholder="400 KV AMRELI S/S"></label><label>Voltage<input type="text" id="eaKv" placeholder="220 KV"></label><label>Division<select id="eaDiv">${divOpts}</select></label></div><button class="pri" id="eaAdd" style="margin-top:8px">Review and add</button></div>
    <div class="card"><h3>EHV payroll locations — ${M.ehvPayroll.length}</h3><div class="scroll" style="max-height:300px"><table><thead><tr><th>Loc</th><th>Organisation</th><th>Division</th><th></th></tr></thead><tbody>${p.slice(0, 200).map(x => `<tr><td>${esc(x.loc)}</td><td class="small">${esc(x.org)}</td><td class="small">${esc(x.div)}</td><td><button data-rm="payroll|${esc(x.loc + '|' + x.org)}">Remove</button></td></tr>`).join('')}</tbody></table></div>
      <div class="form" style="margin-top:10px"><label>Location (6 digits)<input type="text" id="epLoc"></label><label>Organisation name (as in payroll)<input type="text" id="epOrg"></label><label>Division<select id="epDiv">${divOpts}</select></label></div><button class="pri" id="epAdd" style="margin-top:8px">Review and add</button></div>
    <div class="card"><h3>EHV electricity bill names — ${M.rptEhvSS.length}</h3><div class="scroll" style="max-height:300px"><table><tbody>${b.slice(0, 300).map(x => `<tr><td>${esc(x)}</td><td><button data-rm="bills|${esc(x)}">Remove</button></td></tr>`).join('')}</tbody></table></div>
      <div class="form" style="margin-top:10px"><label>Sub-station name as in the RPT file<input type="text" id="ebName"></label></div><button class="pri" id="ebAdd" style="margin-top:8px">Review and add</button></div></div>`;
  }
  function bindEhv(M) {
    $('#ehvQ').oninput = e => { ST.ehvQ = e.target.value; const pos = e.target.selectionStart; $('#msOut').innerHTML = ehvSection(M); bindEhv(M); const i = $('#ehvQ'); i.focus(); i.setSelectionRange(pos, pos); };
    for (const b of document.querySelectorAll('[data-rm]')) b.onclick = () => { const i = b.dataset.rm.indexOf('|'); const list = b.dataset.rm.slice(0, i), v = b.dataset.rm.slice(i + 1); changeDialog({ title: 'Remove from the EHV list', changes: [{ kind: 'ehvRemove', path: list, value: v, label: 'Remove ' + v + ' from EHV ' + ({ assets: 'sub-stations', payroll: 'payroll locations', bills: 'bill names' })[list] }] }); };
    $('#eaAdd').onclick = () => { const code = $('#eaCode').value.trim(); if (!/^\d+-\d+$/.test(code)) return alert('Asset code is Loc-SS, e.g. 252-36'); const v = { code, div: $('#eaDiv').value, kv: $('#eaKv').value.trim(), ss: $('#eaName').value.trim(), name: $('#eaName').value.trim() }; changeDialog({ title: 'Add an EHV sub-station', changes: [{ kind: 'ehvAdd', path: 'assets', value: v, label: 'Add ' + code + ' ' + v.name + ' (' + v.div + ') to EHV' }] }); };
    $('#epAdd').onclick = () => { const loc = $('#epLoc').value.trim(); if (!/^\d{6}$/.test(loc)) return alert('Location has 6 digits'); const v = { loc, org: $('#epOrg').value.trim(), div: $('#epDiv').value }; changeDialog({ title: 'Add an EHV payroll location', changes: [{ kind: 'ehvAdd', path: 'payroll', value: v, label: 'Add payroll ' + loc + ' ' + v.org + ' (' + v.div + ') to EHV' }] }); };
    $('#ebAdd').onclick = () => { const v = $('#ebName').value; if (!v.trim()) return; changeDialog({ title: 'Add an EHV bill name', changes: [{ kind: 'ehvAdd', path: 'bills', value: v, label: 'Add bill name "' + v.trim() + '" to EHV' }] }); };
  }
  // ---- year-end items
  function yeSection() {
    const list = (ST.applied && ST.applied.yearEnd) || [];
    ST.yeDraft = ST.yeDraft || JSON.parse(JSON.stringify(list));
    return `<div class="card"><h3>Year-end items for quarterly records</h3><p class="small">Heads that the books carry only in Q4 (for example gratuity). For Q1–Q3 the system can spread them. Treatment B or C adds a Part D-2 line "Quarterly accruals for year-end items", which is nil at Q4. Until the client confirms, keep the list empty (everything is taken as booked).</p>
      <div class="scroll"><table><thead><tr><th>TB head</th><th>Location</th><th>Treatment</th><th class="n">Annual amount ₹ (C only)</th><th></th></tr></thead><tbody>${ST.yeDraft.map((it, i) => `<tr><td>${esc(it.head)} <span class="muted small">${esc((ST.M.tbMap[it.head] || [])[1] || '')}</span></td><td class="small">${esc(locName(it.loc))}</td><td><select data-yt="${i}">${Object.entries(TREAT).map(([k, t]) => `<option value="${k}" ${it.t === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></td><td><input type="number" data-ya="${i}" value="${it.annual || ''}" ${it.t === 'C' ? '' : 'disabled'}></td><td><button data-yd="${i}">Remove</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No year-end items. Everything is taken as booked.</td></tr>'}</tbody></table></div>
      <div class="form" style="margin-top:10px"><label>TB head<input type="number" id="yeHead" placeholder="75840"></label><label>Location<select id="yeLoc">${locOptions(995)}</select></label><label>Treatment<select id="yeT">${Object.entries(TREAT).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label><label>Annual amount ₹ (C only)<input type="number" id="yeAmt"></label></div>
      <div class="row" style="margin-top:10px"><button id="yeAdd">Add to the list</button><button class="pri" id="yeSave">Review and save the list</button><span class="small" id="yeMsg"></span></div></div>`;
  }
  function bindYe() {
    const re = () => { $('#msOut').innerHTML = yeSection(); bindYe(); };
    for (const s of document.querySelectorAll('[data-yt]')) s.onchange = () => { ST.yeDraft[+s.dataset.yt].t = s.value; re(); };
    for (const s of document.querySelectorAll('[data-ya]')) s.onchange = () => { ST.yeDraft[+s.dataset.ya].annual = +s.value || 0; };
    for (const b of document.querySelectorAll('[data-yd]')) b.onclick = () => { ST.yeDraft.splice(+b.dataset.yd, 1); re(); };
    $('#yeAdd').onclick = () => { const h = +$('#yeHead').value; if (!h) { $('#yeMsg').textContent = 'Enter the TB head.'; return; } ST.yeDraft.push({ head: h, loc: +$('#yeLoc').value, t: $('#yeT').value, annual: +$('#yeAmt').value || 0 }); re(); };
    $('#yeSave').onclick = () => {
      const old = (ST.applied && ST.applied.yearEnd) || []; if (JSON.stringify(old) === JSON.stringify(ST.yeDraft)) { $('#yeMsg').textContent = 'Nothing changed.'; return; }
      changeDialog({ title: 'Save year-end items', changes: [{ kind: 'yearEnd', path: '', value: ST.yeDraft, prev: old, label: 'Year-end items: ' + (ST.yeDraft.map(i => i.head + ' at ' + i.loc + ' → ' + i.t).join('; ') || 'none (all taken as booked)') }], onSaved: () => { ST.yeDraft = null; renderMasters(); } });
    };
  }
  // ---- opening data
  function openSection(M) {
    const divs = M.circles.flatMap(c => c.divs);
    return `<div class="grid2"><div class="card"><h3>Opening capacity (installed capacity for C-1)</h3><p class="small muted">Last year's closing capacity. Now taken from: ${esc(M.priorCapSource || 'nothing — enter it here or save last year\'s Q4 run')}. Change a figure and save; it starts from the quarter you choose.</p>
      <div class="scroll" style="max-height:420px"><table><thead><tr><th>Division</th><th class="n">KVA</th></tr></thead><tbody>${divs.map(d => `<tr><td>${esc(d)}</td><td class="n"><input type="number" data-oc="${esc(d)}" value="${Math.round(M.priorCap[d] || 0)}" style="width:150px;text-align:right"></td></tr>`).join('')}</tbody></table></div>
      <div class="row" style="margin-top:10px"><button class="pri" id="ocSave">Review and save</button><span class="small" id="ocMsg"></span></div></div>
      <div class="card"><h3>Last-year figures for comparison</h3><p class="small">For a quarter, the "previous year" column comes from last year's run of the same quarter. If last year's 8 files are not available, fill the template with last year's C-1 and C-2 figures by division and upload it.</p>
      <p class="small muted">Now in use for ${esc(A.periodLabel(ST.period))}: ${esc(M.priorSource || 'none — the previous-year column is empty')}.</p>
      <div class="form"><label>These figures are for${periodSelect('pfFor', CFG.periodKey(CFG.prevFy(M.fy), M.q))}</label></div>
      <div class="row" style="margin-top:10px"><button id="pfTpl">Download the template</button><label class="small">Upload the filled template: <input type="file" id="pfUp" accept=".xlsx,.xls"></label></div><p class="small" id="pfMsg"></p>
      <p class="small muted">Template sheets: "C-1 C-2 by division" (₹ lakh; units in MU; capacity in KVA) and "D-2 company" (₹ lakh). Circle and company totals are added up from the divisions.</p></div></div>`;
  }
  function bindOpen(M) {
    $('#ocSave').onclick = () => {
      const ch = []; for (const i of document.querySelectorAll('[data-oc]')) { const d = i.dataset.oc, v = Math.round(+i.value || 0), o = Math.round(M.priorCap[d] || 0); if (v !== o) ch.push({ kind: 'openCap', path: d, value: v, prev: o, label: d + ': opening capacity ' + inr(o) + ' → ' + inr(v) + ' KVA' }); }
      if (!ch.length) { $('#ocMsg').textContent = 'Nothing changed.'; return; }
      changeDialog({ title: 'Opening capacity', changes: ch, fromDefault: CFG.periodKey(M.fy, 1) });
    };
    $('#pfTpl').onclick = () => {
      const lines = G.INPUT_LINES; const divs = M.circles.flatMap(c => c.divs.map(d => [d, c.name]));
      const head = ['Division', 'Circle', ...lines.map(k => G.lineName(k) + ' (₹ lakh)'), 'Units (MU)', 'Installed capacity (KVA)', 'Capacity enhanced (KVA)'];
      const ws = XLSX.utils.aoa_to_sheet([head, ...divs.map(([d, c]) => [d, c])]); ws['!cols'] = head.map((h, i) => ({ wch: i < 2 ? 30 : 18 }));
      const ws2 = XLSX.utils.aoa_to_sheet([['Particulars', '₹ lakh'], ['Profit as per cost accounts', null], ['Incomes not in cost accounts', null], ['Expenses not in cost accounts', null], ['Other adjustments', null], ['Profit as per financial accounts', null]]); ws2['!cols'] = [{ wch: 40 }, { wch: 16 }];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'C-1 C-2 by division'); XLSX.utils.book_append_sheet(wb, ws2, 'D-2 company');
      XLSX.writeFile(wb, 'GETCO last-year figures template ' + $('#pfFor').value + '.xlsx');
    };
    $('#pfUp').onchange = async e => {
      const f = e.target.files[0]; if (!f) return; const msg = $('#pfMsg');
      try {
        const wb = await A.readWb(f); const ws = wb.Sheets['C-1 C-2 by division']; if (!ws) throw new Error('Sheet "C-1 C-2 by division" not found. Please use the template.');
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null }); const lines = G.INPUT_LINES; const divSet = new Set(M.circles.flatMap(c => c.divs));
        const lv = { company: { c1: {}, c2: {} }, circle: {}, div: {} }; const bad = [];
        const add = (o, c1, c2) => { for (const k in c2) o.c2[k] = (o.c2[k] || 0) + c2[k]; for (const k in c1) o.c1[k] = (o.c1[k] || 0) + c1[k]; };
        for (const r of rows.slice(1)) {
          if (!r || !r[0]) continue; const d = String(r[0]).trim(); if (!divSet.has(d)) { bad.push(d); continue; }
          const c2 = {}; lines.forEach((k, i) => { c2[k] = (+r[2 + i] || 0) * 1e5; });
          const units = (+r[2 + lines.length] || 0) * 1000, inst = +r[3 + lines.length] || 0, enh = +r[4 + lines.length] || 0;
          const c1 = { units, inst, enh, tot: inst + enh };
          lv.div[d] = { c1: Object.assign({}, c1), c2: Object.assign({}, c2) };
          const cn = M.circles.find(c => c.divs.includes(d)).name; if (!lv.circle[cn]) lv.circle[cn] = { c1: {}, c2: {} };
          add(lv.circle[cn], c1, c2); add(lv.company, c1, c2);
        }
        if (bad.length) throw new Error('These names are not divisions in the masters: ' + bad.slice(0, 5).join(', ') + (bad.length > 5 ? '…' : ''));
        if (!Object.keys(lv.div).length) throw new Error('No division rows found.');
        let d2 = {}; const w2 = wb.Sheets['D-2 company'];
        if (w2) { const r2 = XLSX.utils.sheet_to_json(w2, { header: 1, defval: null }); const g = i => r2[i] && r2[i][1] != null ? +r2[i][1] * 1e5 : null; d2 = { margin: g(1), income: g(2), expense: g(3), other: g(4), pl: g(5), stock: 0 }; }
        const pk = $('#pfFor').value;
        changeDialog({ title: 'Last-year figures for ' + A.periodLabel(pk), changes: [{ kind: 'priorFigures', path: pk, value: { levels: lv, d2, file: f.name }, label: Object.keys(lv.div).length + ' divisions from ' + f.name + ' — company cost of sales ₹' + L((lv.company.c2.util || 0) + (lv.company.c2.emp || 0) + (lv.company.c2.dexp || 0) + (lv.company.c2.rm || 0) + (lv.company.c2.dep || 0) + (lv.company.c2.ooh || 0) + (lv.company.c2.isp || 0) + (lv.company.c2.adm || 0) + (lv.company.c2.fin || 0)) + ' lakh' }], note: 'These figures are used as the previous-year column when there is no saved run for that period.', fromDefault: CFG.periodKey(CFG.nextFy(pk.slice(0, 7)), +pk.slice(-1)) });
        msg.textContent = '';
      } catch (err) { msg.textContent = 'Not read: ' + err.message; }
      e.target.value = '';
    };
  }
  // ---- settings and file formats
  function setSection() {
    const s = ST.settings, fm = (ST.applied && ST.applied.formats) || {}, sy = (ST.applied && ST.applied.synonyms) || {};
    const val = k => k === 'lvNav' ? (ST.applied.settings.lvNav || 'filed') : s[k];
    return `<div class="grid2"><div class="card"><h3>Settings</h3><p class="small muted">Shared by every login. A change recomputes everything.</p>${SETTINGS.map(([k, lab, opts]) => `<label class="small" style="display:grid;gap:4px;margin:10px 0"><b>${esc(lab)}</b><select data-st="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(val(k)) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`).join('')}</div>
      <div class="card"><h3>File formats</h3><p class="small">When a file's layout changes, the upload screen asks you to map its columns, and the mapping is kept here and used again next time.</p>
      <table class="small"><thead><tr><th>File</th><th>Saved column mapping</th><th></th></tr></thead><tbody>${G.FILES.map(f => `<tr><td>${esc(f.label)}</td><td>${fm[f.key] ? 'Sheet ' + esc(fm[f.key].sheet || '(auto)') + (fm[f.key].headerRow != null ? ', header row ' + (fm[f.key].headerRow + 1) : '') + (fm[f.key].scale && fm[f.key].scale !== 1 ? ', amounts × ' + fm[f.key].scale : '') : '<span class="muted">Automatic</span>'}</td><td>${fm[f.key] ? `<button data-fmrm="${f.key}">Go back to automatic</button>` : ''}</td></tr>`).join('')}</tbody></table>
      <h4>Other names for column headings</h4><p class="small muted">If a heading is spelt differently in a file, add the new spelling (comma separated). The system then finds the column by itself.</p>
      <div class="form"><label>File<select id="syF">${G.FILES.map(f => `<option value="${f.key}" ${ST.syF === f.key ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}</select></label></div><div id="syFields" class="form" style="margin-top:8px"></div>
      <div class="row" style="margin-top:10px"><button class="pri" id="sySave">Review and save</button><span class="small" id="syMsg"></span></div></div></div>`;
  }
  function bindSet() {
    for (const sel of document.querySelectorAll('[data-st]')) sel.onchange = () => {
      const k = sel.dataset.st; const d = SETTINGS.find(x => x[0] === k); const v = sel.value === 'true' ? true : sel.value === 'false' ? false : sel.value;
      changeDialog({ title: 'Change a setting', changes: [{ kind: 'setting', path: k, value: v, prev: k === 'lvNav' ? (ST.applied.settings.lvNav || 'filed') : ST.settings[k], label: d[1].replace(/ \(.*\)$/, '') + ': ' + d[2].find(o => String(o[0]) === String(v))[1] }], onSaved: () => renderMasters(), onCancel: renderMasters });
    };
    for (const b of document.querySelectorAll('[data-fmrm]')) b.onclick = () => changeDialog({ title: 'Go back to automatic reading', changes: [{ kind: 'format', path: b.dataset.fmrm, value: null, prev: ST.applied.formats[b.dataset.fmrm], label: G.FILES.find(f => f.key === b.dataset.fmrm).label + ': forget the saved column mapping' }] });
    const drawSy = () => { const k = $('#syF').value; ST.syF = k; const sy = (ST.applied.synonyms || {})[k] || {}; $('#syFields').innerHTML = Object.entries(G.FIELDS[k] || {}).map(([f, l]) => `<label>${esc(l)}<input type="text" data-sy="${f}" value="${esc((sy[f] || []).join(', '))}" placeholder="other spellings, comma separated"></label>`).join(''); };
    drawSy(); $('#syF').onchange = drawSy;
    $('#sySave').onclick = () => {
      const k = $('#syF').value; const v = {}; for (const i of document.querySelectorAll('[data-sy]')) { const a = i.value.split(',').map(x => x.trim()).filter(Boolean); if (a.length) v[i.dataset.sy] = a; }
      const old = (ST.applied.synonyms || {})[k] || {}; if (JSON.stringify(old) === JSON.stringify(v)) { $('#syMsg').textContent = 'Nothing changed.'; return; }
      changeDialog({ title: 'Other names for headings', changes: [{ kind: 'synonyms', path: k, value: v, prev: old, label: G.FILES.find(f => f.key === k).label + ': ' + (Object.entries(v).map(([f, a]) => f + ' = ' + a.join(' / ')).join('; ') || 'none') }] });
    };
  }
  // ---- change log (also shown in Tracing to every login)
  function logView(admin) {
    const ch = (ST.cfg.changes || []).slice().sort((a, b) => b.id - a.id);
    if (!ch.length) return '<p class="small muted">No changes yet. The masters are as built from the FY 2025-26 working.</p>';
    return `<p class="small muted">${ch.length} change${ch.length === 1 ? '' : 's'}. A change counts from its start quarter onwards. Undone changes stay in the log.</p><div class="scroll" style="max-height:560px"><table><thead><tr><th>No.</th><th>Starts from</th><th>Change</th><th>Reason</th><th>By / when</th><th>Status</th>${admin ? '<th></th>' : ''}</tr></thead><tbody>${ch.map(c => `<tr><td>${c.id}</td><td class="small">${esc(A.periodLabel(c.from))}</td><td class="small">${esc(c.label || c.kind + ' ' + c.path)}</td><td class="small">${esc(c.reason)}</td><td class="small">${esc(c.by)}<br>${esc(when(c.at))}</td><td>${c.undone ? `<span class="chip st-undone">Undone</span><div class="small muted">${esc(c.undone.by)}, ${esc(when(c.undone.at))}: ${esc(c.undone.reason)}</div>` : '<span class="chip st-applied">In force</span>'}</td>${admin ? `<td>${c.undone ? '' : `<button data-undo="${c.id}">Undo</button>`}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }
  function bindLog() {
    for (const b of document.querySelectorAll('[data-undo]')) b.onclick = () => {
      const id = +b.dataset.undo; const c = ST.cfg.changes.find(x => x.id === id);
      let tmp = JSON.parse(JSON.stringify(ST.cfg)); tmp.changes.find(x => x.id === id).undone = { at: '', by: '', reason: 'preview' };
      reasonDialog('Undo change no. ' + id, esc(c.label) + '<br>The figures go back to how they were without this change, for every period it covered.', w => A.cfgAct({ type: 'undo', payload: { id, reason: w } }), '<h4>Impact on ' + esc(A.periodLabel(ST.period)) + '</h4>' + diffHTML(ST.R, computeWith(tmp)));
    };
  }
  // ---- masters as Excel
  function mastersSheets(M) {
    const al = Object.assign({}, G.ALLOC_DEFAULT, ST.EXT.alloc || {});
    return {
      'TB heads': [['Head', 'Name', 'Costing head'], ...Object.entries(M.tbMap).sort((a, b) => +a[0] - +b[0]).map(([h, m]) => [+h, m[1], m[0]])],
      'Divisions': [['TB location', 'Division', 'Circle code', 'Circle', 'District'], ...M.circles.flatMap(c => c.divs.map(d => [(M.locations.find(l => l.name === d) || {}).loc, d, c.code, c.name, (M.divDistrict || {})[d] || '']))],
      'Allocation basis': [['Key', 'What', 'Value', 'Allowed values'], ...ALLOC.map(([k, l, o]) => [k, l, al[k], o.map(x => x[0]).join(' / ')])],
      'EHV sub-stations': [['Code', 'Name', 'Voltage', 'Division'], ...M.ehvAssets.map(a => [a.code, a.name || a.ss, a.kv || '', a.div])],
      'EHV payroll': [['Location', 'Organisation', 'Division'], ...M.ehvPayroll.map(p => [p.loc, p.org, p.div])],
      'EHV bills': [['Sub-station name in RPT file'], ...M.rptEhvSS.map(b => [b])],
      'Year-end items': [['TB head', 'Location', 'Treatment (A/B/C)', 'Annual amount (C only)'], ...((ST.applied && ST.applied.yearEnd) || []).map(i => [i.head, i.loc, i.t, i.annual || ''])],
      'Opening capacity': [['Division', 'KVA'], ...M.circles.flatMap(c => c.divs).map(d => [d, Math.round(M.priorCap[d] || 0)])]
    };
  }
  function bindXl(M) {
    $('#xlDown').onclick = () => { const wb = XLSX.utils.book_new(); for (const [n, rows] of Object.entries(mastersSheets(M))) { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map(() => ({ wch: 26 })); XLSX.utils.book_append_sheet(wb, ws, n); } XLSX.writeFile(wb, 'GETCO masters ' + ST.period + '.xlsx'); };
    $('#xlUp').onchange = async e => {
      const f = e.target.files[0]; if (!f) return; const msg = $('#xlMsg');
      try {
        const wb = await A.readWb(f); const cur = mastersSheets(M); const ch = [];
        const rd = n => wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }).slice(1).filter(r => r.some(c => c !== '')) : null;
        const tb = rd('TB heads'); if (tb) for (const [h, nm, lab] of tb) { const k = String(+h); if (!+h) continue; const old0 = M.tbMap[k]; if (old0 && String(old0[0] == null ? '' : old0[0]) === String(lab == null ? '' : lab) && String(old0[1] == null ? '' : old0[1]) === String(nm == null ? '' : nm)) continue; const key = chOfLabel(lab); if (!key) throw new Error('TB head ' + h + ': costing head "' + lab + '" is not one of the allowed names.'); const old = M.tbMap[k]; if (!old || chOfLabel(old[0]) !== key || old[1] !== String(nm)) ch.push({ kind: 'tbMap', path: k, value: [CFG.CH_LABELS[key], String(nm)], prev: old || null, label: 'TB head ' + k + ' ' + nm + ' → ' + CFG.CH_LABELS[key] + (old ? ' (was ' + old[0] + ')' : ' (new)') }); }
        const al = rd('Allocation basis'); if (al) for (const [k, , v] of al) { const d = ALLOC.find(a => a[0] === k); if (!d) continue; if (!d[2].some(o => o[0] === v)) throw new Error('Allocation basis ' + k + ': "' + v + '" is not allowed.'); const old = Object.assign({}, G.ALLOC_DEFAULT, ST.EXT.alloc)[k]; if (v !== old) ch.push({ kind: 'alloc', path: k, value: v, prev: old, label: d[1] + ': ' + v }); }
        const ea = rd('EHV sub-stations'); if (ea) { const have = new Set(M.ehvAssets.map(a => a.code)), now = new Set(ea.map(r => String(r[0]))); for (const r of ea) if (!have.has(String(r[0]))) ch.push({ kind: 'ehvAdd', path: 'assets', value: { code: String(r[0]), name: String(r[1]), ss: String(r[1]), kv: String(r[2]), div: String(r[3]) }, label: 'Add EHV sub-station ' + r[0] + ' ' + r[1] }); for (const c of have) if (!now.has(c)) ch.push({ kind: 'ehvRemove', path: 'assets', value: c, label: 'Remove EHV sub-station ' + c }); }
        const ep = rd('EHV payroll'); if (ep) { const key = p => p.loc + '|' + G.norm(p.org); const have = new Set(M.ehvPayroll.map(key)), now = new Set(ep.map(r => String(r[0]) + '|' + G.norm(r[1]))); for (const c of [...have]) if (!now.has(c)) ch.push({ kind: 'ehvRemove', path: 'payroll', value: M.ehvPayroll.find(p => key(p) === c).loc + '|' + M.ehvPayroll.find(p => key(p) === c).org, label: 'Remove EHV payroll ' + c }); for (const r of ep) if (!have.has(String(r[0]) + '|' + G.norm(r[1]))) ch.push({ kind: 'ehvAdd', path: 'payroll', value: { loc: String(r[0]), org: String(r[1]), div: String(r[2]) }, label: 'Add EHV payroll ' + r[0] + ' ' + r[1] }); }
        const eb = rd('EHV bills'); if (eb) { const N = G.norm; const have = new Set(M.rptEhvSS.map(N)), now = new Set(eb.map(r => N(String(r[0])))); for (const r of eb) { const v = String(r[0]); if (!have.has(N(v))) ch.push({ kind: 'ehvAdd', path: 'bills', value: v, label: 'Add EHV bill name ' + v }); } for (const v of M.rptEhvSS) if (!now.has(N(v))) ch.push({ kind: 'ehvRemove', path: 'bills', value: v, label: 'Remove EHV bill name ' + v }); }
        const ye = rd('Year-end items'); if (ye) { const v = ye.map(r => ({ head: +r[0], loc: +r[1], t: String(r[2]).trim().toUpperCase(), annual: +r[3] || 0 })).filter(i => i.head && i.loc); if (v.some(i => !TREAT[i.t])) throw new Error('Year-end items: treatment must be A, B or C.'); const old = (ST.applied && ST.applied.yearEnd) || []; if (JSON.stringify(v) !== JSON.stringify(old)) ch.push({ kind: 'yearEnd', path: '', value: v, prev: old, label: 'Year-end items: ' + (v.map(i => i.head + '@' + i.loc + ' ' + i.t).join('; ') || 'none') }); }
        const oc = rd('Opening capacity'); if (oc) for (const [d, kva] of oc) { const o = Math.round(M.priorCap[d] || 0), v = Math.round(+kva || 0); if (v !== o && M.circles.some(c => c.divs.includes(d))) ch.push({ kind: 'openCap', path: d, value: v, prev: o, label: d + ': opening capacity ' + inr(o) + ' → ' + inr(v) + ' KVA' }); }
        const dv = rd('Divisions'); if (dv) for (const [loc, d, cc, , dist] of dv) { if (!M.locations.some(l => l.loc === +loc) && d) ch.push({ kind: 'addDivision', path: String(+loc), value: { loc: +loc, name: String(d), circle: +cc, district: String(dist || '') }, label: 'Add division ' + d + ' (' + loc + ')' }); else if (d && dist && (M.divDistrict || {})[d] !== dist) ch.push({ kind: 'divDistrict', path: String(d), value: String(dist), prev: (M.divDistrict || {})[d] || null, label: d + ': district → ' + dist }); }
        if (!ch.length) { msg.textContent = 'The file has no differences from the current masters.'; }
        else changeDialog({ title: ch.length + ' difference' + (ch.length > 1 ? 's' : '') + ' in the uploaded masters', changes: ch, note: 'All of them are saved together with one reason and start quarter. Each one can be undone on its own later.' });
      } catch (err) { msg.textContent = 'Not read: ' + err.message; }
      e.target.value = '';
    };
  }

  // =====================================================================
  // ADJUSTMENTS REGISTER (Tracing tab; admin enters, others view)
  // =====================================================================
  const catOpts = (filter, sel) => Object.entries(CFG.CATS).filter(([k, c]) => filter(k, c)).map(([k, c]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
  const typeFrom = t => t === 'costonly' ? (k => k === 'cadj') : t === 'reclass' ? ((k, c) => c.cost) : ((k, c) => k !== 'cadj');
  const typeTo = (t, from) => { const F = CFG.CATS[from] || {}; if (t === 'costonly') return (k, c) => c.cost; if (t === 'reclass') return (k, c) => c.cost && c.nature === F.nature && k !== from; return (k, c) => k !== 'cadj' && k !== from && c.nature === F.nature && c.cost !== F.cost; };
  function adjFormState() { return ST.adjForm || (ST.adjForm = { fy: ST.M.fy, fromQ: ST.M.q, type: 'reclass', loc: 995, from: 'rm', to: 'opoh', amount: '', head: '', ref: '', reason: '' }); }
  function headMissing(a) { if (!a.head || !ST.X || !ST.X.tb) return false; return !ST.X.tb.rows.some(r => r[0] === +a.head && r[1] === +a.loc); }
  function adjView() {
    const admin = A.isAdmin(); const F = adjFormState();
    const list = (ST.cfg.adjustments || []).slice().sort((a, b) => b.id - a.id);
    const inUse = new Set(CFG.adjustmentsFor(ST.cfg, ST.period).map(a => a.id));
    const form = admin ? `<div class="card" style="margin-bottom:12px"><h3>New adjustment</h3><p class="small muted">An adjustment moves an amount from one head to another at one location, in the cost records only. It counts from the chosen quarter to Q4 of that year. LV / EHV share and allocations follow the normal rule. Save it as a draft first if you want to check it.</p>
      <div class="form"><label>Year<select id="ajFy">${fyOptions(F.fy)}</select></label><label>From quarter<select id="ajQ">${[1, 2, 3, 4].map(q => `<option value="${q}" ${+F.fromQ === q ? 'selected' : ''}>${esc(CFG.Q_LABEL[q])}</option>`).join('')}</select></label>
      <label>Type<select id="ajType">${Object.entries(CFG.ADJ_TYPES).map(([k, t]) => `<option value="${k}" ${F.type === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><label>Location<select id="ajLoc">${locOptions(F.loc)}</select></label>
      <label>From<select id="ajFrom">${catOpts(typeFrom(F.type), F.from)}</select></label><label>To<select id="ajTo">${catOpts(typeTo(F.type, F.from), F.to)}</select></label>
      <label>Amount ₹<input type="number" id="ajAmt" value="${esc(F.amount)}" step="0.01"></label><label>TB head (optional)<input type="number" id="ajHead" value="${esc(F.head)}"></label>
      <label>Reference (letter, JV no.)<input type="text" id="ajRef" value="${esc(F.ref)}"></label><label style="grid-column:1/-1">Reason (required)<textarea id="ajWhy" rows="2">${esc(F.reason)}</textarea></label></div>
      <div class="row" style="margin-top:10px"><button id="ajPrev">Preview</button><button id="ajDraft">Save as draft</button><button class="pri" id="ajApply">Save and apply</button><span class="small" id="ajMsg"></span></div><div id="ajOut" style="margin-top:10px"></div></div>` : '';
    const rows = list.map(a => { const miss = headMissing(a); return `<tr class="adjrow"><td>${a.id}</td><td class="small">FY ${esc(a.fy)} from ${esc(CFG.Q_LABEL[a.fromQ])}${inUse.has(a.id) ? '<br><span class="pill">in these figures</span>' : ''}</td><td class="small">${esc(CFG.ADJ_TYPES[a.type])}</td><td class="small">${esc(a.locName || locName(a.loc))}</td><td class="small">${esc((CFG.CATS[a.from] || {}).label || a.from)} → ${esc((CFG.CATS[a.to] || {}).label || a.to)}</td><td class="n">${inr(a.amount, 2)}</td><td class="small">${a.head ? esc(a.head) + (miss ? ' <span title="Not in this TB">⚠ not in this TB at this location</span>' : '') : ''}${a.ref ? '<br>' + esc(a.ref) : ''}</td><td class="small">${esc(a.reason)}</td><td><span class="chip st-${a.status}">${esc(a.status === 'applied' ? 'Applied' : a.status === 'draft' ? 'Draft' : 'Discarded')}</span>${a.reversalOf ? '<div class="small muted">reverses no. ' + a.reversalOf + '</div>' : ''}${(ST.cfg.adjustments || []).some(x => x.reversalOf === a.id) ? '<div class="small muted">reversed</div>' : ''}</td><td class="small">${esc(a.by)}<br>${esc(when(a.at))}${a.appliedAt && a.appliedAt !== a.at ? '<br>applied ' + esc(when(a.appliedAt)) : ''}</td>${admin ? `<td>${a.status === 'draft' ? `<button data-ajp="${a.id}">Preview</button> <button data-aja="${a.id}">Apply</button> <button data-ajd="${a.id}">Discard</button>` : a.status === 'applied' && !a.reversalOf && !(ST.cfg.adjustments || []).some(x => x.reversalOf === a.id) ? `<button data-ajr="${a.id}">Reverse</button>` : ''}</td>` : ''}</tr>`; }).join('');
    return `${form}<p class="small muted">${list.length} entr${list.length === 1 ? 'y' : 'ies'}. Entries are never deleted: a wrong entry is corrected by a reversal. Applied entries are shown in pink rows in the trace and in Part D-2.</p><div class="scroll" style="max-height:560px"><table><thead><tr><th>No.</th><th>Period</th><th>Type</th><th>Location</th><th>From → To</th><th class="n">Amount ₹</th><th>TB head / ref</th><th>Reason</th><th>Status</th><th>By / when</th>${admin ? '<th></th>' : ''}</tr></thead><tbody>${rows || `<tr><td colspan="${admin ? 11 : 10}" class="muted">No adjustments yet.</td></tr>`}</tbody></table></div><div id="ajListOut" style="margin-top:10px"></div>`;
  }
  function readAdjForm() {
    const F = adjFormState();
    Object.assign(F, { fy: $('#ajFy').value, fromQ: +$('#ajQ').value, type: $('#ajType').value, loc: +$('#ajLoc').value, from: $('#ajFrom').value, to: $('#ajTo').value, amount: $('#ajAmt').value, head: $('#ajHead').value, ref: $('#ajRef').value, reason: $('#ajWhy').value });
    return Object.assign({}, F, { amount: +F.amount, locName: locName(F.loc) });
  }
  function adjPreview(cfgTmp, out, adjs) {
    const p = CFG.parsePeriod(ST.period); const counts = adjs.every(a => a.fy === p.fy && a.fromQ <= p.q);
    out.innerHTML = (counts ? '' : '<p class="small">This entry does not count in ' + esc(A.periodLabel(ST.period)) + ' (it is for FY ' + esc(adjs[0].fy) + ' from ' + esc(CFG.Q_LABEL[adjs[0].fromQ]) + '). Switch the period at the top to see its effect.</p>') + (adjs.some(headMissing) ? '<p class="small">⚠ TB head ' + esc(adjs[0].head) + ' is not in this TB at ' + esc(locName(adjs[0].loc)) + '. The entry still works on the costing heads.</p>' : '') + (counts ? '<h4>Every division and line that changes in ' + esc(A.periodLabel(ST.period)) + '</h4>' + diffHTML(ST.R, computeWith(cfgTmp), { d2: true }) : '');
  }
  function bindAdj() {
    if (!A.isAdmin() || !$('#ajType')) return bindAdjList();
    const reform = () => { readAdjForm(); const F = adjFormState(); if (F.type === 'costonly') F.from = 'cadj'; else if (F.from === 'cadj') F.from = 'rm'; const tos = Object.entries(CFG.CATS).filter(([k, c]) => typeTo(F.type, F.from)(k, c)).map(x => x[0]); if (!tos.includes(F.to)) F.to = tos[0]; $('#mOut').innerHTML = adjView(); bindAdj(); };
    $('#ajType').onchange = reform; $('#ajFrom').onchange = reform;
    const tryAct = apply => { const a = readAdjForm(); const e = CFG.validateAdj(a); if (e.length) { $('#ajMsg').textContent = e.join(' '); return null; } return { type: 'adjAdd', payload: { adj: a, apply } }; };
    $('#ajPrev').onclick = () => { const act = tryAct(true); if (!act) return; $('#ajMsg').textContent = ''; const tmp = CFG.act(JSON.parse(JSON.stringify(ST.cfg)), act, 'preview'); adjPreview(tmp, $('#ajOut'), [tmp.adjustments[tmp.adjustments.length - 1]]); };
    const save = async apply => { const act = tryAct(apply); if (!act) return; $('#ajMsg').textContent = 'Saving…'; const r = await A.cfgAct(act); if (!r.ok) { $('#ajMsg').textContent = 'Not saved: ' + r.error; return; } ST.adjForm = null; A.route(); };
    $('#ajDraft').onclick = () => save(false);
    $('#ajApply').onclick = () => { const act = tryAct(true); if (!act) return; const tmp = CFG.act(JSON.parse(JSON.stringify(ST.cfg)), act, 'preview'); const a = tmp.adjustments[tmp.adjustments.length - 1]; modal(`<h3 style="margin-top:0">Apply adjustment?</h3><p class="small">${esc(CFG.ADJ_TYPES[a.type])} at ${esc(a.locName)}: ₹${inr(a.amount, 2)} from ${esc(CFG.CATS[a.from].label)} to ${esc(CFG.CATS[a.to].label)}. All figures, totals and reports are recomputed.</p><div id="ajConf"></div><div class="row" style="margin-top:10px"><button class="pri" id="ajYes">Apply</button><button id="ajNo">Cancel</button></div>`); adjPreview(tmp, $('#ajConf'), [a]); $('#ajNo').onclick = closeModal; $('#ajYes').onclick = async () => { closeModal(); await save(true); }; };
    bindAdjList();
  }
  function bindAdjList() {
    for (const b of document.querySelectorAll('[data-ajp]')) b.onclick = () => { const id = +b.dataset.ajp; const tmp = CFG.act(JSON.parse(JSON.stringify(ST.cfg)), { type: 'adjApply', payload: { id } }, 'preview'); adjPreview(tmp, $('#ajListOut'), [tmp.adjustments.find(a => a.id === id)]); $('#ajListOut').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    for (const b of document.querySelectorAll('[data-aja]')) b.onclick = async () => { const r = await A.cfgAct({ type: 'adjApply', payload: { id: +b.dataset.aja } }); if (!r.ok) alert('Not applied: ' + r.error); A.route(); };
    for (const b of document.querySelectorAll('[data-ajd]')) b.onclick = async () => { const r = await A.cfgAct({ type: 'adjDiscard', payload: { id: +b.dataset.ajd } }); if (!r.ok) alert('Not discarded: ' + r.error); A.route(); };
    for (const b of document.querySelectorAll('[data-ajr]')) b.onclick = () => {
      const id = +b.dataset.ajr; const a = ST.cfg.adjustments.find(x => x.id === id);
      const tmp = CFG.act(JSON.parse(JSON.stringify(ST.cfg)), { type: 'adjReverse', payload: { id, reason: 'preview' } }, 'preview');
      reasonDialog('Reverse adjustment no. ' + id, 'A new entry with the opposite amount (₹' + inr(-a.amount, 2) + ') is added. The original stays in the register.', w => A.cfgAct({ type: 'adjReverse', payload: { id, reason: w, fromQ: +($('#rvQ') || {}).value || a.fromQ } }),
        `<label class="small">Reversal counts from<select id="rvQ">${[1, 2, 3, 4].filter(q => q >= a.fromQ).map(q => `<option value="${q}">FY ${esc(a.fy)} ${esc(CFG.Q_LABEL[q])}</option>`).join('')}</select></label><h4>Impact on ${esc(A.periodLabel(ST.period))}</h4>` + diffHTML(ST.R, computeWith(tmp), { d2: true }));
    };
  }

  // =====================================================================
  // COLUMN MAPPING when a file's format is new
  // =====================================================================
  function mappingCards() {
    const need = ST.mapNeed || {}; const ks = Object.keys(need); if (!ks.length) return '';
    return ks.map(k => { const n = need[k]; const f = G.FILES.find(x => x.key === k); const table = n.err.table !== false && !['units', 'pl'].includes(k);
      return `<div class="card" style="border-top-color:#b42318"><h3>Map the columns: ${esc(f.label)}</h3><p class="small">${esc(n.err.message)}. The file <b>${esc(n.file.name)}</b> has a layout the system does not know. Choose the sheet, the heading row and the column for each field. The mapping is saved and used again for this file.</p>
      ${table ? `<div class="form"><label>Sheet<select data-mp-sheet="${k}">${(n.err.sheets || []).map(s => `<option ${s === n.sheet ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label><label>Heading row (as numbered in the preview)<input type="number" min="1" data-mp-row="${k}" value="${n.row || 1}"></label><label>Amounts in the file are in<select data-mp-scale="${k}"><option value="1">Rupees</option><option value="100000" ${n.scale == 100000 ? 'selected' : ''}>Lakh (× 1,00,000)</option><option value="1000" ${n.scale == 1000 ? 'selected' : ''}>Thousand (× 1,000)</option></select></label></div>
      <div class="form" style="margin-top:8px" data-mp-fields="${k}"></div><div class="scroll" style="max-height:260px;margin-top:10px" data-mp-prev="${k}"><p class="small muted" style="padding:8px">Reading the file…</p></div>`
      : `<p class="small">This file is found by row labels, not a heading row. Type the label as it is written in the new file:</p><div class="form">${Object.entries(G.FIELDS[k]).map(([fk, l]) => `<label>${esc(l)}<input type="text" data-mp-syn="${k}|${fk}"></label>`).join('')}</div>`}
      <div class="row" style="margin-top:10px"><button class="pri" data-mp-save="${k}">Review and save the mapping</button><span class="small" data-mp-msg="${k}"></span></div></div>`; }).join('');
  }
  async function bindMapping() {
    const box = $('#mapNeed'); if (!box) return; box.innerHTML = mappingCards();
    for (const k of Object.keys(ST.mapNeed || {})) {
      const n = ST.mapNeed[k];
      const sheetSel = document.querySelector(`[data-mp-sheet="${k}"]`);
      if (sheetSel) {
        if (!n.wb) { try { n.wb = await A.readWb(n.file); } catch (e) { continue; } }
        const draw = () => {
          n.sheet = sheetSel.value; n.row = Math.max(1, +document.querySelector(`[data-mp-row="${k}"]`).value || 1);
          const rows = XLSX.utils.sheet_to_json(n.wb.Sheets[n.sheet], { header: 1, raw: true, defval: null, blankrows: false });
          if (n.row === 1 && !n.rowSet) { const g = rows.slice(0, 40).findIndex(r => (r || []).filter(c => typeof c === 'string' && c.trim()).length >= Object.keys(G.FIELDS[k]).length); if (g >= 0) { n.row = g + 1; document.querySelector(`[data-mp-row="${k}"]`).value = n.row; } }
          const hdr = rows[n.row - 1] || []; const w = Math.max(hdr.length, ...(rows.slice(n.row, n.row + 6).map(r => (r || []).length)), 1);
          n.cols = n.cols || {};
          document.querySelector(`[data-mp-fields="${k}"]`).innerHTML = Object.entries(G.FIELDS[k]).map(([fk, l]) => `<label>${esc(l)}<select data-mp-col="${k}|${fk}"><option value="">— choose —</option>${Array.from({ length: w }, (_, j) => `<option value="${j}" ${+n.cols[fk] === j && n.cols[fk] !== '' && n.cols[fk] != null ? 'selected' : ''}>${G.colLetter(j)}: ${esc(String(hdr[j] == null ? '' : hdr[j]).slice(0, 40))}</option>`).join('')}</select></label>`).join('');
          for (const s of document.querySelectorAll(`[data-mp-col^="${k}|"]`)) s.onchange = () => { n.cols[s.dataset.mpCol.split('|')[1]] = s.value === '' ? null : +s.value; };
          const prev = rows.slice(Math.max(0, n.row - 1), n.row + 6);
          document.querySelector(`[data-mp-prev="${k}"]`).innerHTML = `<table class="small"><thead><tr><th>Row</th>${Array.from({ length: Math.min(w, 26) }, (_, j) => `<th>${G.colLetter(j)}</th>`).join('')}</tr></thead><tbody>${prev.map((r, i) => `<tr${i === 0 ? ' style="font-weight:700"' : ''}><td>${n.row + i}</td>${Array.from({ length: Math.min(w, 26) }, (_, j) => `<td>${esc(String(r && r[j] != null ? r[j] : '').slice(0, 24))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        };
        draw(); sheetSel.onchange = () => { n.cols = {}; n.rowSet = false; document.querySelector(`[data-mp-row="${k}"]`).value = 1; draw(); };
        document.querySelector(`[data-mp-row="${k}"]`).onchange = () => { n.rowSet = true; draw(); };
        document.querySelector(`[data-mp-scale="${k}"]`).onchange = e => { n.scale = +e.target.value; };
      }
      document.querySelector(`[data-mp-save="${k}"]`).onclick = () => {
        const f = G.FILES.find(x => x.key === k); const msg = document.querySelector(`[data-mp-msg="${k}"]`);
        let change;
        if (sheetSel) {
          const miss = Object.keys(G.FIELDS[k]).filter(fk => n.cols[fk] == null); if (miss.length) { msg.textContent = 'Choose a column for: ' + miss.map(fk => G.FIELDS[k][fk]).join(', '); return; }
          const v = { sheet: n.sheet, headerRow: n.row - 1, cols: Object.assign({}, n.cols), scale: n.scale || 1, sample: n.file.name };
          change = { kind: 'format', path: k, value: v, prev: (ST.applied.formats || {})[k] || null, label: f.label + ': sheet ' + v.sheet + ', heading row ' + n.row + ', ' + Object.entries(v.cols).map(([fk, j]) => G.FIELDS[k][fk] + ' = column ' + G.colLetter(j)).join(', ') + (v.scale !== 1 ? ', amounts × ' + v.scale : '') };
        } else {
          const v = Object.assign({}, (ST.applied.synonyms || {})[k] || {}); let any = false;
          for (const i of document.querySelectorAll(`[data-mp-syn^="${k}|"]`)) { const fk = i.dataset.mpSyn.split('|')[1]; if (i.value.trim()) { v[fk] = [...new Set([...(v[fk] || []), i.value.trim()])]; any = true; } }
          if (!any) { msg.textContent = 'Type at least one label.'; return; }
          change = { kind: 'synonyms', path: k, value: v, label: f.label + ': other labels ' + Object.entries(v).map(([fk, a]) => fk + ' = ' + a.join(' / ')).join('; ') };
        }
        changeDialog({ title: 'Save the new file format', changes: [change], note: 'After saving, the file is read again with this mapping.', onSaved: async () => { const file = n.file; delete ST.mapNeed[k]; ST.pending[k] = file; location.hash = '#inputs'; A.route(); const b = $('#btnRun'); if (b) b.click(); } });
      };
    }
  }

  // =====================================================================
  // hooks used by the main page
  // =====================================================================
  function banners(t) {
    if (!['c1', 'c2', 'd2', 'mis', 'map', 'trace'].includes(t) || !ST.R) return;
    const main = $('#main'); const h2 = main.querySelector('h2'); if (!h2) return;
    const out = [];
    const nAdj = (ST.EXT.adjustments || []).length; if (nAdj) out.push(nAdj + ' applied adjustment' + (nAdj > 1 ? 's' : '') + ' from the register ' + (nAdj > 1 ? 'are' : 'is') + ' included. See Tracing → Adjustments register.');
    if (ST.M.q < 4) out.push('These are upto-quarter figures (' + esc(CFG.Q_LABEL[ST.M.q]) + ').' + ((ST.EXT.accruals || []).length ? ' ' + ST.EXT.accruals.length + ' year-end item' + (ST.EXT.accruals.length > 1 ? 's are' : ' is') + ' spread over the quarters (Part D-2 shows the total).' : ''));
    if (ST.EXT.yearEndMissing) out.push('⚠ ' + ST.EXT.yearEndMissing + ' year-end item' + (ST.EXT.yearEndMissing > 1 ? 's use' : ' uses') + ' treatment B, but last year\'s full-year run is not saved, so ' + (ST.EXT.yearEndMissing > 1 ? 'they are' : 'it is') + ' taken as booked.');
    if (!ST.M.prior.company && ['c1', 'c2', 'd2', 'mis'].includes(t)) out.push('The previous-year column is empty: there is no saved run or uploaded figures for ' + esc(A.periodLabel(CFG.periodKey(ST.M.prevFy, ST.M.q))) + '. ' + (A.isAdmin() ? 'Upload them under Masters → Opening data.' : ''));
    if (out.length) h2.insertAdjacentHTML('afterend', `<div class="banner">${out.join('<br>')}</div>`);
  }
  window.GETCOExt = {
    renderMasters, changeDialog,
    mapView: tab => tab === 'adj' ? adjView() : `${logView(false)}`,
    bindMap: tab => { if (tab === 'adj') bindAdj(); },
    bindMapping,
    afterRender: t => banners(t)
  };
})();
