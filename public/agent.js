// GETCO Agent — chat window (bottom right). Reads the app state exposed by index.html.
(function () {
  const APP = window.GETCOApp; if (!APP) return;
  const { ST, G, esc, missingFiles } = APP;
  const css = `
#ga-launch{position:fixed;right:20px;bottom:20px;z-index:60;display:flex;align-items:center;gap:10px;border:0;border-radius:999px;padding:10px 18px 10px 10px;background:var(--ink);color:var(--bg);font:inherit;font-weight:700;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.22);transition:transform .15s}
#ga-launch:hover{transform:translateY(-2px)}
#ga-launch .ga-av{width:36px;height:36px;border-radius:50%;background:var(--slab);color:var(--slabink);display:grid;place-items:center;font-weight:800;position:relative}
#ga-launch .ga-av::after{content:"";position:absolute;right:-1px;top:-1px;width:10px;height:10px;border-radius:50%;background:#2fbf71;border:2px solid var(--ink);animation:gaPulse 1.8s infinite}
@keyframes gaPulse{0%{box-shadow:0 0 0 0 rgba(47,191,113,.6)}70%{box-shadow:0 0 0 8px rgba(47,191,113,0)}100%{box-shadow:0 0 0 0 rgba(47,191,113,0)}}
#ga-panel{position:fixed;right:20px;bottom:20px;z-index:61;width:min(400px,calc(100vw - 24px));height:min(600px,calc(100vh - 40px));display:flex;flex-direction:column;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.28);overflow:hidden;transform-origin:bottom right;animation:gaIn .18s ease-out}
@keyframes gaIn{from{opacity:0;transform:scale(.92) translateY(10px)}to{opacity:1;transform:none}}
#ga-panel.hide,#ga-launch.hide{display:none}
.ga-head{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px;background:var(--slab);color:var(--slabink)}
.ga-head .ga-av{width:38px;height:38px;border-radius:50%;background:var(--slabink);color:var(--slab);display:grid;place-items:center;font-weight:800}
.ga-head b{display:block;font-size:16px}.ga-head span{font-size:12px;opacity:.8}
.ga-head .sp{flex:1}
.ga-head button{min-height:34px;min-width:34px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:18px;cursor:pointer}
.ga-head button:hover{background:rgba(0,0,0,.08)}
.ga-body{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:var(--soft)}
.ga-msg{max-width:88%;padding:10px 12px;border-radius:14px;line-height:1.45;font-size:14px;word-wrap:break-word;animation:gaIn .15s ease-out}
.ga-msg.bot{align-self:flex-start;background:var(--bg);border:1px solid var(--line);border-bottom-left-radius:4px}
.ga-msg.me{align-self:flex-end;background:var(--ink);color:var(--bg);border-bottom-right-radius:4px}
.ga-msg.err{border-color:var(--err);color:var(--err)}
.ga-msg p{margin:0 0 6px}.ga-msg p:last-child{margin:0}
.ga-msg ul{margin:4px 0;padding-left:18px}
.ga-msg table{border-collapse:collapse;font-size:12.5px;margin:6px 0;width:100%}
.ga-msg th,.ga-msg td{border:1px solid var(--line);padding:4px 6px;text-align:left}
.ga-msg td.n,.ga-msg th.n{text-align:right;font-variant-numeric:tabular-nums}
.ga-msg code{background:var(--soft);padding:0 4px;border-radius:4px}
.ga-chips{display:flex;flex-wrap:wrap;gap:6px}
.ga-chips button{border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:999px;padding:6px 10px;font:inherit;font-size:12.5px;cursor:pointer}
.ga-chips button:hover{border-color:var(--ink)}
.ga-typing{display:inline-flex;gap:4px;padding:12px 14px}
.ga-typing i{width:7px;height:7px;border-radius:50%;background:var(--sub);animation:gaDot 1s infinite}
.ga-typing i:nth-child(2){animation-delay:.15s}.ga-typing i:nth-child(3){animation-delay:.3s}
@keyframes gaDot{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
.ga-foot{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line);background:var(--bg)}
.ga-foot textarea{flex:1;resize:none;min-height:44px;max-height:120px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font:inherit;font-size:16px;background:var(--bg);color:var(--ink)}
.ga-foot button{min-width:44px;min-height:44px;border:0;border-radius:12px;background:var(--slab);color:var(--slabink);font-weight:800;font-size:18px;cursor:pointer}
.ga-foot button:disabled{opacity:.5;cursor:default}
.ga-note{font-size:11px;color:var(--sub);text-align:center;padding:0 10px 8px;background:var(--bg)}
#ga-panel :focus-visible,#ga-launch:focus-visible{outline:3px solid var(--slab);outline-offset:2px}
@media (max-width:520px){#ga-panel{right:0;bottom:0;width:100vw;height:100dvh;border-radius:0}#ga-launch{right:12px;bottom:12px}#ga-launch .ga-lbl{display:none}#ga-launch{padding:8px}}
@media print{#ga-panel,#ga-launch{display:none!important}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const root = document.createElement('div');
  root.innerHTML = `
  <button id="ga-launch" aria-label="Open GETCO Agent"><span class="ga-av">G</span><span class="ga-lbl">Ask GETCO Agent</span></button>
  <section id="ga-panel" class="hide" role="dialog" aria-label="GETCO Agent">
    <div class="ga-head"><span class="ga-av">G</span><div><b>GETCO Agent</b><span id="ga-status">Online · answers from your cost records</span></div><span class="sp"></span>
      <button id="ga-new" title="New chat" aria-label="Start a new chat">↺</button><button id="ga-min" title="Minimise" aria-label="Minimise chat">–</button></div>
    <div class="ga-body" id="ga-body" aria-live="polite"></div>
    <form class="ga-foot" id="ga-form"><textarea id="ga-in" rows="1" placeholder="Ask about any figure…" aria-label="Your question"></textarea><button id="ga-send" type="submit" aria-label="Send">➤</button></form>
    <div class="ga-note">Answers only about the GETCO Cost Records System.</div>
  </section>`;
  document.body.appendChild(root);
  const $g = id => document.getElementById(id);
  const body = $g('ga-body'), input = $g('ga-in'), send = $g('ga-send');
  const KEY = 'getco.agent.chat', OPEN = 'getco.agent.open';
  let chat = []; try { chat = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch (e) {}
  let busy = false;

  // ---------- tiny markdown (escaped first) ----------
  function inline(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>'); }
  function md(src) {
    const lines = String(src).replace(/\r/g, '').split('\n'); let out = '', i = 0;
    const isNum = s => /^[-−₹(]?\s*[\d,.]+\s*%?\)?\s*(cr|crore|lakh|kva|mva|mu|mwh)?$/i.test(s.trim());
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*\|/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        const h = cells(l); i += 2; const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        out += '<table><thead><tr>' + h.map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(c => `<td class="${isNum(c) ? 'n' : ''}">${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
        continue;
      }
      if (/^\s*([-*•]|\d+\.)\s+/.test(l)) {
        out += '<ul>'; while (i < lines.length && /^\s*([-*•]|\d+\.)\s+/.test(lines[i])) out += '<li>' + inline(lines[i++].replace(/^\s*([-*•]|\d+\.)\s+/, '')) + '</li>'; out += '</ul>'; continue;
      }
      if (/^#{1,4}\s/.test(l)) { out += '<p><b>' + inline(l.replace(/^#+\s/, '')) + '</b></p>'; i++; continue; }
      if (l.trim()) out += '<p>' + inline(l) + '</p>';
      i++;
    }
    return out;
  }

  function bubble(role, text, cls) { const d = document.createElement('div'); d.className = 'ga-msg ' + (role === 'user' ? 'me' : 'bot') + (cls ? ' ' + cls : ''); d.innerHTML = role === 'user' ? '<p>' + esc(text).replace(/\n/g, '<br>') + '</p>' : md(text); body.appendChild(d); body.scrollTop = body.scrollHeight; return d; }
  const SUGGEST = ['What is the company margin this year?', 'Show utilities of every circle', 'Top 5 divisions by cost per kWh', 'Why does R&M differ from the filed annexure?', 'Which files are loaded and when?'];
  function welcome() {
    const hour = new Date().getHours(); const hi = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    bubble('assistant', `${hi}! I am **GETCO Agent**. Ask me about any figure in Part C-1, C-2 or D-2 — by division, circle or the company — and how it was worked out.`);
    const c = document.createElement('div'); c.className = 'ga-chips';
    c.innerHTML = SUGGEST.map(s => `<button type="button">${esc(s)}</button>`).join('');
    c.onclick = e => { if (e.target.tagName === 'BUTTON') ask(e.target.textContent); };
    body.appendChild(c);
  }
  function render() { body.innerHTML = ''; welcome(); for (const m of chat) bubble(m.role, m.content); }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(chat.slice(-30))); } catch (e) {} }
  function setOpen(o) { $g('ga-panel').classList.toggle('hide', !o); $g('ga-launch').classList.toggle('hide', o); try { sessionStorage.setItem(OPEN, o ? '1' : ''); } catch (e) {} if (o) { body.scrollTop = body.scrollHeight; setTimeout(() => input.focus(), 50); } }

  // ---------- data sent to the agent ----------
  const r0 = v => Math.round(v || 0);
  const pick = (o, ks) => { const x = {}; for (const k of ks) x[k] = r0(o[k]); return x; };
  function context() {
    const M = ST.M, R = ST.R, X = ST.X || {};
    const base = { today: new Date().toISOString().slice(0, 10), period: window.GETCOApp.periodLabel ? window.GETCOApp.periodLabel(ST.period) : '', recordsAre: 'upto-quarter (year to date) figures', lastYearSource: M && M.priorSource, currentFY: M && M.fy, prevFY: M && M.prevFy, company: M && M.company, dataSource: ST.srcNote, uploadedAt: X.meta && X.meta.parsedAt, files: X.meta && X.meta.files, settings: ST.settings };
    if (!M || !R) return Object.assign(base, { status: 'No computed data. The 8 Excel files are not all uploaded yet.', missingFiles: missingFiles(X) });
    const co = R.out.company;
    const SUB = ['cosp', 'tsa', 'coss', 'csbf'];
    const keys = G.LINES.map(l => l[0]).filter(k => !SUB.includes(k) && (['util', 'emp', 'rm', 'dep', 'ooh', 'isp', 'total', 'adm', 'fin', 'cos', 'nsr', 'margin'].includes(k) || Math.abs(co.c2[k] || 0) > 0.5));
    const lineLegend = keys.map(k => { const l = G.LINES.find(x => x[0] === k); return k + ' = line ' + l[1] + ' ' + l[2]; });
    const c2 = o => o ? keys.map(k => r0(o[k])) : null;
    const fin = o => { if (!o) return null; const t = Object.assign({}, o); const g = k => t[k] || 0; t.total = g('mat') + g('util') + g('emp') + g('dexp') + g('css') + g('rm') + g('qc') + g('rd') + g('tk') + g('dep') + g('ooh') + g('isp'); t.cos = t.total + g('adm') + g('sd') + g('fin'); t.margin = g('nsr') - t.cos; return t; };
    const derived = o => { const kwh = (o.c1.units || 0) * 1000; return kwh ? { costPerKwh: +(o.c2.cos / kwh).toFixed(4), nsrPerKwh: +(o.c2.nsr / kwh).toFixed(4), marginPerKwh: +(o.c2.margin / kwh).toFixed(4) } : {}; };
    const c1 = o => { if (!o) return null; const x = {}; for (const k of ['inst', 'enh', 'tot', 'units']) if (o[k] != null) x[k] = r0(o[k]); return x; };
    const D = R.state.D, P = R.state.P;
    const divisions = R.state.divList.map(d => {
      const x = D[d], o = R.out.div[d], e = R.state.ehv[d] || {};
      return { name: d, district: (M.divDistrict || {})[d] || null, circle: R.state.circles.find(c => c.divs.includes(d)).name, c2: c2(o.c2), c1: c1(o.c1), derived: derived(o),
        lastYear: M.prior.div[d] ? { c2: c2(fin(M.prior.div[d].c2)), c1: c1(M.prior.div[d].c1) } : null,
        filed: M.filed.div[d] ? { c2: c2(fin(M.filed.div[d].c2)) } : null,
        tbOwn: pick(x.J, ['rm', 'util', 'emp', 'opoh', 'dep', 'fin', 'rev61', 'rev62']),
        ehv: { gfa: r0(e.gfa), nav: r0(e.nav), depreciation: r0(e.dep), salary: r0(e.sal), utilities: r0(e.util), subStations: (e.assets || []).length },
        totalGFA: r0(x.J3), totalNAV: r0(x.J1), lvNAV: r0(x.lvNav || x.U1) };
    });
    const circles = R.state.circles.map(c => { const o = R.out.circle[c.name] || R.out.circle[c.code]; const ci = R.state.C[c.code]; return { name: c.name, code: c.code, divisions: c.divs, c2: c2(o.c2), c1: c1(o.c1), derived: derived(o), lastYear: M.prior.circle[c.name] ? { c2: c2(fin(M.prior.circle[c.name].c2)) } : null, filed: M.filed.circle[c.name] ? { c2: c2(fin(M.filed.circle[c.name].c2)) } : null, circleOfficeOwnCost: ci ? pick(ci.I, ['rm', 'util', 'emp', 'opoh', 'dep', 'fin', 'rev61', 'rev62']) : null }; });
    const d2 = R.d2 || R.state.d2 || {};
    const checks = (R.checks || []).filter(c => c.level === 'error' || c.level === 'warn').slice(0, 40).map(c => c.level + ' | ' + c.area + ' | ' + c.msg);
    return Object.assign(base, {
      status: 'Computed', amountsIn: 'whole rupees; capacity KVA; units MWh',
      c2LineOrder: lineLegend, c1Fields: 'inst = installed capacity (KVA), enh = enhanced during year (KVA), tot = total capacity (KVA), units = units transmitted (MWh)',
      companyTotal: { c2: c2(co.c2), c1: c1(co.c1), derived: derived(co), lastYear: M.prior.company ? { c2: c2(fin(M.prior.company.c2)), c1: c1(M.prior.company.c1) } : null, filed: M.filed.company ? { c2: c2(fin(M.filed.company.c2)), c1: c1(M.filed.company.c1) } : null },
      circles, divisions,
      headOfficeOwnCost: pick(R.state.HOrows, ['rm', 'util', 'dexp', 'emp', 'opoh', 'dep', 'fin', 'rev61', 'rev62']),
      sldcOwnCost: pick(R.state.SLrows, ['rm', 'util', 'dexp', 'emp', 'opoh', 'dep', 'fin', 'rev61', 'rev62']),
      ehvPool: pick(P, ['rm', 'util', 'emp', 'opoh', 'dep', 'grant', 'depNet', 'fin', 'circle', 'total']),
      gratuityPool: r0((R.state.E9 || 0) + (R.state.E10 || 0)),
      partD2: { costMargin: r0(d2.costProfit), addNonCostIncome: r0(d2.income), lessNonCostExpense: r0(d2.expense), balanceSheetHeadsInCost: r0(d2.bsCost), otherAdjustments: r0(d2.other), profitAsPerFinancialAccounts: r0(d2.financial), profitBeforeTaxAsPerPL: r0(d2.plCur), incomeItems: (d2.incomeItems || []).map(i => i.label + ': ' + r0(i.v)), expenseItems: (d2.expenseItems || []).map(i => i.label + ': ' + r0(i.v)) },
      checksErrorsAndWarnings: checks, checkCounts: ['error', 'warn', 'ok'].map(l => l + ': ' + (R.checks || []).filter(c => c.level === l).length).join(', '),
      filedDifferenceNotes: (M.filedNotes || []).concat((M.filedIssues || []).map(i => i.div + ' (' + i.circle + '): filed formula error in ' + i.what + ' ' + i.formula))
    });
  }

  async function ask(q) {
    q = String(q || '').trim(); if (!q || busy) return;
    busy = true; send.disabled = true; input.value = ''; autoSize();
    bubble('user', q); const history = chat.slice(-8); chat.push({ role: 'user', content: q }); save();
    const t = document.createElement('div'); t.className = 'ga-msg bot ga-typing'; t.innerHTML = '<i></i><i></i><i></i>'; body.appendChild(t); body.scrollTop = body.scrollHeight;
    $g('ga-status').textContent = 'Thinking…';
    try {
      if (!APP.MODE.server) throw new Error('The agent works on the live site after signing in.');
      const r = await fetch('/api/agent', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, history, context: context() }) });
      if (r.status === 401) { location.href = '/login.html'; return; }
      const j = await r.json().catch(() => ({}));
      t.remove();
      if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
      bubble('assistant', j.answer); chat.push({ role: 'assistant', content: j.answer }); save();
    } catch (e) { t.remove(); bubble('assistant', e.message, 'err'); chat.pop(); save(); }
    finally { busy = false; send.disabled = false; $g('ga-status').textContent = 'Online · answers from your cost records'; input.focus(); }
  }
  function autoSize() { input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px'; }
  $g('ga-form').onsubmit = e => { e.preventDefault(); ask(input.value); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input.value); } });
  input.addEventListener('input', autoSize);
  $g('ga-launch').onclick = () => setOpen(true);
  $g('ga-min').onclick = () => setOpen(false);
  $g('ga-new').onclick = () => { chat = []; save(); render(); input.focus(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$g('ga-panel').classList.contains('hide')) setOpen(false); });
  render();
  let open = ''; try { open = sessionStorage.getItem(OPEN); } catch (e) {}
  setOpen(!!open);
  window.GETCOAgent = { context };
})();
