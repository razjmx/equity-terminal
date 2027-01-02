// v2.js - the New design, chosen under Design in the profile panel (click your name in the menu). Same pages and same data: this file only adds new screens on top of
// Market Overview, the company Overview and the Watchlist, and v2.css gives every page the new look. With Classic chosen it does nothing but show that choice.
// The choice is saved as tl_ui, so account.js brings it to the person's other devices. Classic is used until someone chooses New.
window.V2 = (() => {
  const X = window.TLX; if (!X) return null;
  const { get, esc, T, D } = X, root = document.documentElement, view = document.getElementById('view');
  const isNew = () => root.dataset.ui === 'new', S = { tf: 'r1m', sort: 'ret', pick: '', who: 'fii', span: 250, sure: false, all: false };
  const TF = [['r1d', '1 day', 'on the last trading day'], ['r1w', '1 week', 'in a week'], ['r1m', '1 month', 'in a month'], ['r3m', '3 months', 'in three months'], ['r1y', '1 year', 'in a year']];
  const at = x => esc(x).replace(/"/g, '&quot;'), sg = (v, d = 1) => v == null ? '–' : (v < 0 ? '−' : '+') + T.fmt(Math.abs(v), d) + '%', btn = (k, v, t, on) => `<button type="button" data-${k}="${v}" aria-pressed="${!!on}">${t}</button>`;
  const dm = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  function font() { if (document.getElementById('v2-font')) return; const l = document.createElement('link'); l.id = 'v2-font'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Work+Sans:wght@400..700&display=swap'; document.head.appendChild(l) }

  // ---- the switch ----
  const may = () => !!(window.TL_beta && window.TL_beta());       // New is in testing: only the logins in the Supabase table design_testers get it, everyone else has Classic and no switch
  function choose(ui) {
    if (ui === 'new' && !may()) return;
    if ((root.dataset.ui || 'classic') === ui) return;
    X.lsSet('ui', ui); root.dataset.ui = ui; if (ui === 'new') font(); paintSw(); head.firstChild.textContent = '';
    window.dispatchEvent(new Event('hashchange')); window.dispatchEvent(new Event('resize'));      // charts read their colours when they are drawn: draw the page again
  }
  const sw = document.createElement('div'); sw.className = 'v2sw'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Design of the website');
  const paintSw = () => { sw.innerHTML = [['classic', 'Classic'], ['new', 'New']].map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${(root.dataset.ui || 'classic') === k}" title="${t} design. The data is the same">${t}</button>`).join('') };
  sw.onclick = e => { const b = e.target.closest('button'); if (!b) return; choose(b.dataset.k); const x = document.querySelector('#acpanel .acx'); if (x) x.click() };   // the profile panel closes once a design is chosen
  paintSw();
  // the profile panel (account.js) is made on the first click and drawn again often: put the choice back beside Dark theme each time
  const rowEl = document.createElement('div'); rowEl.className = 'v2row'; rowEl.innerHTML = '<span>Design</span>'; rowEl.appendChild(sw);
  const putSw = () => { const s = document.querySelector('#acpanel .acset'); if (!may()) { rowEl.remove(); return } if (s && rowEl.parentNode !== s) s.prepend(rowEl) };
  { let P = null; const look = () => { const p = document.getElementById('acpanel'); if (p && p !== P) { P = p; new MutationObserver(putSw).observe(p, { childList: true, subtree: true }) } putSw() }; new MutationObserver(look).observe(document.body, { childList: true }); look() }

  // ---- the menu: [page, name, what it is, the page's own heading that this name replaces] ----
  const MENU = [
    ['Markets', [['', [['market', 'Today', 'Sectors, indices, gainers and losers'], ['breadth', 'Market health', 'Stages, highs and lows, and breadth', /^Market health/], ['rotation', 'Sector rotation', 'Which sectors are gaining strength', /^Sector rotation/], ['fiidii', 'FII and DII flows', 'What institutions bought and sold', /^FII/], ['ipo', 'New listings', 'Open, upcoming and past IPOs'], ['results', 'Result scans', 'Every quarterly result, with filters', /^Result scans/], ['orders', 'Order wins', 'New contracts, from company filings', /^Order wins/], ['data', 'Deals and rates', 'Bulk deals, F&O, currency and bonds']]]]],
    ['Stocks', [['', [['research', 'Find a company', 'Financials, valuation, peers and news', /^Company research/], ['screener', 'Filter stocks', 'Pick by quality, growth or value', /^Stock Screener/], ['financials', 'Banks and lenders', 'Price to book against return on equity'], ['cash', 'Profit and cash', 'Is profit arriving as cash?', /^Profit and cash/], ['rs', 'Strongest stocks', 'Relative strength against the index', /^Relative strength/], ['orderflow', 'Buying pressure', 'Order flow, stock by stock', /^Order flow/]]]]],
    ['Funds', [['Choose', [['fundresearch', 'Find a fund', 'Returns, risk, holdings and new offers', /^Fund research/], ['mf', 'All mutual funds', 'Every scheme, by category', /^Mutual funds/], ['mfscreener', 'Filter funds', 'Pick by return, risk and cost', /^Fund screener/], ['universe', 'Our fund list', 'The Universe: our preferred schemes', /^Universe/], ['etf', 'ETFs', 'Funds that trade on the exchange', /^ETFs/], ['tracker', 'AIF and PMS', 'The tracker, meetings and products', /^Dashboard/]]],
      ['Study', [['amc', 'AMC analysis', 'Manager skill, or just the mix?', /^AMC analysis/], ['xray', 'Portfolio X-Ray', 'Several funds seen as one portfolio', /^X-Ray/], ['overlap', 'Fund overlap', 'Which stocks your funds share', /^Portfolio overlap/], ['moves', 'Fund buys and sells', 'Shares funds added, cut or sold', /^Fund buys/], ['flows', 'Money in and out', 'Fund flows and growth in size', /^Fund Flows/], ['comps', 'Monthly sheet', 'Month-end returns by category', /^Monthly Comps/]]]]],
    ['My desk', [['', [['watchlist', 'Watchlist', 'Your stocks and their next dates', /^Watchlist/], ['portfolio', 'Portfolios', 'Holdings, return, CAGR and IRR', /^Portfolios/], ['researchnotes', 'Research notes', 'Our own company research', /^Research Notes/]]]]]];
  const ROW = new Map(); MENU.forEach((g, i) => g[1].forEach(c => c[1].forEach(x => ROW.set(x[0], { g: i, t: x[1], d: x[2], old: x[3] }))));
  const OWN = /^(market|stock|index|sector)$/, LINE = { fiidii: 1, ipo: 1, data: 1, mf: 1, universe: 1, etf: 1, watchlist: 1, tracker: 1 };   // OWN: pages with a headline of their own. LINE: pages that have no sentence under their title
  const where = () => { const p = (location.hash || '#/research').split('/'), k = p[1] || 'research'; return { k: k === 'stock' ? 'research' : /^(index|sector)$/.test(k) ? 'market' : k === 'mfcompare' ? 'mfscreener' : k === 'nfo' ? 'fundresearch' : k, raw: k, sub: p[2] } };
  const bar = document.querySelector('.top'), nav = document.createElement('nav'), menu = document.createElement('div'), head = document.createElement('div'); let openI = -1, openAt = 0, shut = 0;
  nav.className = 'v2nav'; nav.setAttribute('aria-label', 'Main menu'); nav.innerHTML = '<i></i>' + MENU.map((g, i) => `<button type="button" data-i="${i}" aria-expanded="false" aria-controls="v2-menu">${g[0]}</button>`).join('');
  menu.className = 'v2menu first'; menu.id = 'v2-menu'; menu.innerHTML = MENU.map((g, i) => `<section data-i="${i}" aria-label="${g[0]}">${g[1].map(c => `<div>${c[0] ? `<h4>${c[0]}</h4>` : ''}${c[1].map(x => `<a href="#/${x[0]}" data-k="${x[0]}"><b>${x[1]}</b><span>${esc(x[2])}</span></a>`).join('')}</div>`).join('')}</section>`).join('');
  head.id = 'v2-head'; head.hidden = true; head.innerHTML = '<h1></h1><p></p>';
  if (bar) { bar.append(nav, menu); view.before(head) }
  const tabsB = [...nav.querySelectorAll('button')], lit = i => { const b = tabsB[i], m = nav.querySelector('i'); tabsB.forEach((x, n) => x.classList.toggle('lit', n === i)); m.style.width = b ? b.offsetWidth + 'px' : 0; if (b) m.style.left = b.offsetLeft + 'px' }, here = () => { const r = ROW.get(where().k); return r ? r.g : -1 };
  function open(i) {
    clearTimeout(shut); if (i === openI) return; const was = openI; openI = i; openAt = Date.now(); tabsB.forEach((b, n) => b.setAttribute('aria-expanded', n === i)); menu.classList.toggle('open', i >= 0); lit(i >= 0 ? i : here()); if (i < 0) return;
    menu.classList.toggle('first', was < 0); menu.querySelectorAll('section').forEach((x, n) => x.classList.toggle('on', n === i));
    const c = menu.querySelectorAll('section')[i], b = tabsB[i].getBoundingClientRect(), w = c.offsetWidth; menu.style.height = c.offsetHeight + 'px'; menu.style.width = w + 'px'; menu.style.left = Math.max(10, Math.min(innerWidth - w - 10, b.left + b.width / 2 - w / 2)) + 'px';
  }
  const mouse = e => e.pointerType === 'mouse', later = e => { if (mouse(e)) { clearTimeout(shut); shut = setTimeout(() => open(-1), 260) } };
  tabsB.forEach((b, i) => { b.onclick = () => openI === i && Date.now() - openAt > 350 ? open(-1) : open(i); b.addEventListener('pointerenter', e => { if (mouse(e)) open(i) }) });
  nav.addEventListener('pointerleave', later); menu.addEventListener('pointerleave', later); menu.addEventListener('pointerenter', () => clearTimeout(shut)); menu.addEventListener('click', e => { if (e.target.closest('a')) open(-1) });
  nav.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && openI >= 0) { e.preventDefault(); menu.querySelector('section.on a').focus() } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && openI >= 0) { const b = tabsB[openI]; open(-1); b.focus() } });
  document.addEventListener('pointerdown', e => { if (openI >= 0 && !nav.contains(e.target) && !menu.contains(e.target)) open(-1) });
  menu.addEventListener('focusout', e => { if (e.relatedTarget && !menu.contains(e.relatedTarget) && !nav.contains(e.relatedTarget)) open(-1) });
  function title() {
    const w = where(), r = ROW.get(w.k); menu.querySelectorAll('a').forEach(a => { const on = a.dataset.k === w.k; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current') }); if (openI < 0) lit(here());
    const show = !!r && !OWN.test(w.raw) && !(/^(mf|etf|nfo)$/.test(w.raw) && w.sub), h = head.firstChild, t = show ? r.t : ''; head.hidden = !show;
    if (h.textContent !== t) { h.textContent = t; head.lastChild.textContent = show && LINE[w.k] ? r.d : ''; head.classList.remove('in'); void head.offsetWidth; head.classList.add('in') }
    if (isNew()) view.querySelectorAll('.card:not([data-g])').forEach(c => { const g = getComputedStyle(c.parentNode); c.dataset.g = 1; if (g.display === 'grid' && g.gridTemplateColumns.split(' ').length > 1) c.classList.add('v2g1') });   // cards that sit side by side get the pale wash
    if (show && r.old && isNew()) { const o = [...view.querySelectorAll('h1,h2,h3')].find(x => !x.closest('.v2s,.v2c,.v2v')); if (o && !o.classList.contains('v2hide') && r.old.test(o.textContent.trim())) o.classList.add('v2hide') }
  }
  window.addEventListener('hashchange', title); window.addEventListener('resize', () => { open(-1); lit(here()) }); if (document.fonts) document.fonts.addEventListener('loadingdone', () => { if (openI < 0) lit(here()) });

  // ---- Market: sectors as layers ----
  async function market() {
    const [H, P, F] = await Promise.all([get('data/market_health.json', 'json'), get('data/peers.json', 'json'), get('data/mkt/fiidii.json', 'json').catch(() => null)]);
    if (!H || !P) return null;
    const r = new Map(H.stocks.map(x => [x.s, x.r])), mc = new Map(P.stocks.map(x => [x.s, x.mc])), by = new Map();
    D.uni.filter(u => u.index === 'nifty500').forEach(u => { const q = r.get(u.symbol), m = mc.get(u.symbol); if (q && m && u.industry) (by.get(u.industry) || by.set(u.industry, []).get(u.industry)).push({ s: u.symbol, m, r: q }) });
    const el = document.createElement('section'); el.className = 'v2s'; el.id = 'v2-market';
    const calc = () => [...by].map(([n, L]) => { const a = L.filter(x => x.r[S.tf] != null), m = a.reduce((t, x) => t + x.m, 0); a.sort((p, q) => q.r[S.tf] - p.r[S.tf]); return { n, a, m, ret: m ? a.reduce((t, x) => t + x.m * x.r[S.tf], 0) / m : null, up: a.filter(x => x.r[S.tf] > 0).length } }).filter(x => x.a.length > 2);
    const draw = () => {
      const L = calc(), tf = TF.find(x => x[0] === S.tf), best = [...L].sort((a, b) => b.ret - a.ret), up = L.filter(x => x.ret > 0).length, top = best[0], n = L.length;
      if (!L.some(x => x.n === S.pick)) S.pick = top.n; const c = L.find(x => x.n === S.pick), mx = Math.max(...L.map(x => Math.abs(x.ret)), 1);
      const head = !up ? 'Every sector fell ' + tf[2] : up === n ? 'Every sector rose ' + tf[2] : up <= n / 3 ? top.n + ' led while most sectors fell' : up >= n * 2 / 3 ? 'Most sectors rose, led by ' + top.n : 'A split market, led by ' + top.n;
      const list = S.sort === 'ret' ? best : [...L].sort((a, b) => b.m - a.m), rows = ((F && F.rows) || []).filter(x => x[S.who + '_net'] != null).slice(-22), k = S.who + '_net', sum = rows.reduce((t, x) => t + x[k], 0), hi = Math.max(...rows.map(x => Math.abs(x[k])), 1);
      const pick = x => `<div class="v2g"><a href="#/stock/${encodeURIComponent(x.s)}">${esc(x.s)}</a><b class="${x.r[S.tf] > 0 ? 'pos' : 'neg'}">${sg(x.r[S.tf])}</b></div>`;
      el.innerHTML = `<h1 class="v2h">${esc(head)}</h1><p class="v2p">${up} of ${n} Nifty 500 sectors rose ${tf[2]}. Pick a layer to see its strongest and weakest stocks. Prices to ${dm(H.last_date)}.</p>
        <div class="v2ctl"><div class="v2b" role="group" aria-label="Period">${TF.map(x => btn('tf', x[0], x[1], S.tf === x[0])).join('')}</div><div class="v2b" role="group" aria-label="Order">${btn('so', 'ret', 'Strongest first', S.sort === 'ret')}${btn('so', 'mc', 'Largest first', S.sort === 'mc')}</div></div>
        <div class="v2r"><div class="main"><div class="v2l">${list.map(x => `<button type="button" class="${x.ret > 0 ? 'up' : 'dn'}" data-n="${at(x.n)}" aria-pressed="${x.n === S.pick}" style="height:${Math.round(27 + x.m / 2e5)}px;--w:${Math.round(x.up / x.a.length * 100)}%;--k:${Math.round(34 + Math.abs(x.ret) / mx * 40)}%"><span>${esc(x.n)}</span><b>${sg(x.ret)}</b></button>`).join('')}</div><p class="mut" style="font-size:13px;margin:8px 0 0">Thicker layer: larger sector. Darker part: share of its stocks that rose. Sector returns are weighted by market value.</p></div>
        <aside class="side2" aria-live="polite"><h2 style="margin:0;font-size:21px;line-height:1.15">${esc(c.n)}</h2><div class="v2n ${c.ret > 0 ? 'pos' : 'neg'}">${sg(c.ret)}</div><p style="margin:0;font-size:15px">${c.up} of ${c.a.length} stocks rose. Together they are worth ₹${T.fmt(c.m / 1e5, 1)} lakh crore.</p><div><div class="mut" style="font-size:13px;margin-bottom:6px">Strongest</div>${c.a.slice(0, 3).map(pick).join('')}</div><div><div class="mut" style="font-size:13px;margin-bottom:6px">Weakest</div>${c.a.slice(-3).reverse().map(pick).join('')}</div></aside></div>
        ${rows.length > 4 ? `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-top:8px"><h2 style="margin:0;font-size:22px">${S.who === 'fii' ? 'Foreign' : 'Domestic'} institutions ${sum < 0 ? 'sold' : 'bought'} ₹${T.fmt(Math.abs(sum), 0)} crore net in ${rows.length} sessions</h2><div class="v2b" role="group" aria-label="Investor">${btn('wh', 'fii', 'Foreign', S.who === 'fii')}${btn('wh', 'dii', 'Domestic', S.who === 'dii')}</div></div>
        <svg viewBox="0 0 1000 170" role="img" aria-label="Net buying a day" style="width:100%;height:auto;display:block"><line x1="0" x2="1000" y1="85" y2="85" stroke="var(--m)"></line>${rows.map((x, i) => { const w = 1000 / rows.length, h = Math.max(1.5, Math.abs(x[k]) / hi * 82); return `<rect x="${(i * w + w * .12).toFixed(1)}" width="${(w * .76).toFixed(1)}" y="${(x[k] > 0 ? 85 - h : 85).toFixed(1)}" height="${h.toFixed(1)}" fill="var(${x[k] > 0 ? '--g' : '--r'})"><title>${dm(x.d)}: ${x[k] < 0 ? '−' : '+'}₹${T.fmt(Math.abs(x[k]), 0)} Cr</title></rect>` }).join('')}</svg><div style="display:flex;justify-content:space-between;font-size:13px" class="mut"><span>${dm(rows[0].d)}</span><a class="link" href="#/fiidii">All FII and DII data</a><span>${dm(rows[rows.length - 1].d)}</span></div>` : ''}`;
    };
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.tf) S.tf = d.tf; if (d.so) S.sort = d.so; if (d.n) S.pick = d.n; if (d.wh) S.who = d.wh; const key = Object.entries(d)[0], was = new Map([...el.querySelectorAll('.v2l button')].map(x => [x.dataset.n, x.offsetTop])); draw();
      if ((d.tf || d.so) && !matchMedia('(prefers-reduced-motion:reduce)').matches) el.querySelectorAll('.v2l button').forEach(x => { const y = was.get(x.dataset.n) - x.offsetTop; if (y) x.animate([{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.8,.3,1)' }) });   // layers slide to their new place
      const q = [...el.querySelectorAll('button')].find(x => x.dataset[key[0]] === key[1]); if (q) q.focus({ preventScroll: true }) };
    draw(); return el;
  }

  // ---- Company: value it yourself. Uses the site's own models (lib.js): DCF, or price to book for banks and lenders ----
  async function company(s) {
    const [d, f, csv] = await Promise.all([get(`data/dcf/${s}.json`, 'json'), get(`data/fin/${s}.json`, 'json'), get(`data/prices/${s}.csv`)]);
    const px = csv ? T.parseCSV(csv).slice(-250).map(r => T.num(r.Close)).filter(v => v > 0) : [], last = px[px.length - 1]; if (!last) return null;
    const live = (X.liveSrc() || {}).s, lv = live && live[s] && live[s][0], price = lv && Math.abs(lv / last - 1) < .25 ? lv : last, A = X.A();
    let base, F, val;
    if (d && d.model && d.assumptions && d.bridge_cr) {
      const r = T.recompute(d, { rf: A.rf / 100, erp: A.erp / 100, gT: A.g / 100 }); if (!r) return null;
      base = { g: d.model.g1 * 100, m: d.model.margin * 100, w: r.wacc * 100, t: A.g };
      F = [['g', 'Sales growth, first ' + (d.model.hold_years || 3) + ' years', Math.min(0, Math.floor(base.g)), Math.max(50, Math.ceil(base.g)), .5], ['m', 'Operating margin', 0, Math.max(30, Math.ceil(base.m * 1.6)), .1], ['w', 'Discount rate', 9, 18, .1], ['t', 'Long-term growth', 3, 8, .1]];
      val = v => { const q = T.recompute(Object.assign({}, d, { model: Object.assign({}, d.model, { margin: v.m / 100 }) }), { gT: v.t / 100, g1: v.g / 100, waccOverride: v.w / 100 }); return q ? q.perShare : null };
    } else if (f && f.model) {
      const r = T.finModel(f, { rf: A.rf / 100, erp: A.erp / 100, g: A.g / 100 }); if (!r || r.fair == null) return null; const b = f.model.beta || 1;
      base = { g: r.roe * 100, w: r.ke * 100, t: r.g * 100 };
      F = [['g', 'Return on equity', 3, Math.max(28, Math.ceil(base.g * 1.5)), .1], ['w', 'Cost of equity', 9, 20, .1], ['t', 'Long-term growth', 3, 9, .1]];
      val = v => { const q = T.finModel(f, { rf: v.w / 100 - b * A.erp / 100, erp: A.erp / 100, g: v.t / 100, gForce: v.t / 100, roe: v.g / 100 }); return q ? q.fair : null };
    } else return null;
    const own = val(base); if (own == null) return null;
    const el = document.createElement('section'); el.className = 'v2v'; el.id = 'v2-company'; el.dataset.s = s; let v = Object.assign({}, base);
    const solve = () => { const [k, , lo, hi] = F[0]; let a = lo, b = Math.max(hi, 80); const q = x => val(Object.assign({}, base, { [k]: x })); if (!(q(a) < price && q(b) > price)) return null; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; q(m) < price ? a = m : b = m } return (a + b) / 2 }, need = solve(), nm = d && d.model ? 'sales growth of ' : 'a return on equity of ';
    el.innerHTML = `<div class="l"><h2>What do you think it is worth?</h2>${F.map(([k, t, lo, hi, st]) => `<label><span>${t}<b data-v="${k}"></b></span><input type="range" data-r="${k}" min="${lo}" max="${hi}" step="${st}" value="${base[k]}"></label>`).join('')}<div class="v2b"><button type="button" data-do="own">Back to our inputs</button>${need != null ? '<button type="button" data-do="need">Show what the price assumes</button>' : ''}</div></div>
      <div class="rr"><div aria-live="polite" style="display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 18px"><span class="v2f"></span><b class="v2w" style="font-size:17px;max-width:240px"></b></div><div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px"><div class="key"><span><i style="height:3px;background:var(--t)"></i>Share price</span><span><i style="height:9px;background:var(--lamp,#6096b4)"></i>Your value</span></div><div class="v2b" role="group" aria-label="Period">${btn('sp', 125, '6 months', S.span === 125)}${btn('sp', 250, '1 year', S.span === 250)}</div></div><svg viewBox="0 0 800 250" role="img" aria-label="Share price and your value"></svg>
      <p class="mut" style="margin:0;font-size:13.5px;line-height:1.5">${d && d.model ? 'Our ten-year cash flow model' : 'Our price-to-book model for lenders'} gives ₹${T.fmt(own, 0)} with its own inputs.${need != null ? ` Today’s price needs ${nm}${T.fmt(need, 0)}%.` : ''} ${(d && d.reliability && d.reliability !== 'good') || (((d || f).flags || []).length) ? 'Our checks raised a caution on this stock: see the <a class="link" href="#/stock/' + encodeURIComponent(s) + '/valuation">Valuation tab</a>.' : 'All models are in the <a class="link" href="#/stock/' + encodeURIComponent(s) + '/valuation">Valuation tab</a>.'} An estimate, not advice.</p></div>`;
    const $ = q => el.querySelector(q), draw = () => {
      const y = val(v), gap = y == null ? null : (y / price - 1) * 100; F.forEach(([k]) => { $(`[data-v="${k}"]`).textContent = T.fmt(v[k], 1) + '%'; const i = $(`[data-r="${k}"]`); if (Math.abs(+i.value - v[k]) > .06) i.value = v[k] });
      $('.v2f').textContent = y == null ? 'No value' : y <= 0 ? 'Below zero' : '₹' + T.fmt(y, y < 100 ? 1 : 0); const w = $('.v2w'); w.className = 'v2w ' + (gap == null || Math.abs(gap) < 2 ? '' : gap > 0 ? 'pos' : 'neg');
      w.textContent = y == null ? 'The discount rate must be above long-term growth' : y <= 0 ? 'These inputs leave nothing for shareholders' : Math.abs(gap) < 2 ? 'About the same as today’s price' : T.fmt(Math.abs(gap), 0) + '% ' + (gap > 0 ? 'above' : 'below') + ' today’s price';
      const P = [...px.slice(-S.span, -1), price], hi = Math.max(...P) * 1.08, top = Math.max(hi, Math.min(y || 0, hi * 2) * 1.05), yy = q => 244 - q / top * 236, t = y > 0 ? Math.min(y, top) : 0;
      $('svg').innerHTML = `${t ? `<rect x="0" width="800" height="9" y="${(yy(t) - 4.5).toFixed(1)}" fill="var(--lamp,#6096b4)"></rect>` : ''}<path d="${P.map((q, i) => (i ? 'L' : 'M') + (i / (P.length - 1) * 794).toFixed(1) + ' ' + yy(q).toFixed(1)).join(' ')}" fill="none" stroke="var(--t)" stroke-width="2.5" stroke-linejoin="round"></path><circle cx="794" cy="${yy(price).toFixed(1)}" r="5" fill="var(--t)"></circle>`;
    };
    el.oninput = e => { const k = e.target.dataset.r; if (k) { v[k] = +e.target.value; draw() } };
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.sp) { S.span = +b.dataset.sp; el.querySelectorAll('[data-sp]').forEach(x => x.setAttribute('aria-pressed', x === b)) } if (b.dataset.do) { v = Object.assign({}, base); if (b.dataset.do === 'need') { v[F[0][0]] = need; const i = $(`[data-r="${F[0][0]}"]`); if (need > +i.max) i.max = Math.ceil(need) } } draw() };
    draw(); return el;
  }

  // ---- Watchlist: what is coming for the stocks of the open list ----
  async function coming() {
    const E = await get('data/events/stocks.json', 'json').catch(() => null); if (!E || !E.stocks || !window.WATCH) return null;
    const el = document.createElement('section'); el.className = 'v2c'; el.id = 'v2-watch';
    const W = X.lsGet('watch'), L = W && Array.isArray(W.lists) ? W.lists : [], l = L.find(x => x.id === X.lsGet('watch_cur')) || L[0]; if (!l) return null;
    const find = window.WATCH._finder(D.syms), syms = [...new Set((l.i || []).filter(w => !w.startsWith('###')).map(w => find(w) || find(X.symNow(w))).filter(Boolean))], td = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), co = new Map(D.uni.map(u => [u.symbol, u.company])), ev = [];
    syms.forEach(s => { const e = E.stocks[s]; if (!e) return; const n = (e.n || []).filter(x => x.d >= td); n.forEach(x => ev.push({ s, d: x.d, t: x.t, sure: 1 })); if (!n.some(x => x.t === 'Results')) { const q = (e.e || []).filter(x => x >= td).sort()[0]; if (q) ev.push({ s, d: q, t: 'Results' }) } });
    ev.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.s.localeCompare(b.s)); const wk = new Date(Date.parse(td) + 14 * 864e5).toISOString().slice(0, 10), soon = ev.filter(x => x.d <= wk).length;
    const draw = () => { const V = ev.filter(x => !S.sure || x.sure), A = S.all ? V : V.slice(0, 12);
      el.innerHTML = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px"><h2>${!ev.length ? 'What’s coming' : soon ? `${soon} date${soon > 1 ? 's' : ''} in the next two weeks` : 'Nothing due in the next two weeks'}</h2>${ev.length ? `<div class="v2b" role="group" aria-label="Which dates">${btn('su', '', 'All dates', !S.sure)}${btn('su', '1', 'Confirmed only', S.sure)}</div>` : ''}</div>
        ${A.length ? `<div class="v2e">${A.map(x => `<a class="${x.sure ? 'sure' : ''}" href="#/stock/${encodeURIComponent(x.s)}" title="${at(co.get(x.s) || x.s)}"><b>${dm(x.d)}</b><span>${esc((co.get(x.s) || x.s).replace(/\s+(Ltd|Limited)\.?$/i, ''))}</span><small>${esc(x.t)}, ${x.sure ? 'confirmed' : 'expected'}</small></a>`).join('')}</div>` : `<p style="margin:0">${ev.length ? 'No confirmed date yet. Companies usually confirm a week or two ahead.' : 'No dates are known yet for the stocks of this list.'}</p>`}
        ${V.length > 12 ? `<div class="v2b"><button type="button" data-al="1">${S.all ? 'Show the first 12' : 'Show all ' + V.length}</button></div>` : ''}<p style="margin:0;font-size:13px;color:var(--m)">Solid border: the company has told the exchange. Dashed: an estimate that can change.</p>` };
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.su != null) S.sure = !!b.dataset.su; if (b.dataset.al) S.all = !S.all; draw() };
    draw(); return el;
  }

  // ---- put the right screen on the page, and back again when the page redraws itself ----
  let cur = null, busy = '';
  const spot = { market: () => view.querySelector('.mk') && [view, view.firstChild], company: () => { const o = view.querySelector('.ov'); return o && [o.parentNode, o] }, watch: () => { const w = view.querySelector('#wl'); return w && w.querySelector('.card') && [view, w] } };
  function want() {
    if (!isNew() || document.body.classList.contains('sitelock')) return null; const p = (location.hash || '').split('/');
    if (p[1] === 'market') return { k: 'market', id: 'market', f: market };
    if (p[1] === 'stock' && p[2] && (!p[3] || p[3] === 'overview')) { const s = decodeURIComponent(p[2]); return { k: 'company', id: 'c:' + s, f: () => company(s) } }
    if (p[1] === 'watchlist') { const W = X.lsGet('watch') || {}; return { k: 'watch', id: 'w:' + X.lsGet('watch_cur') + JSON.stringify(W.lists || []).length, f: coming } }
    return null;
  }
  async function sync() {
    const w = want(); if (!w) { if (cur && cur.el) cur.el.remove(); cur = null; return } const pos = spot[w.k](); if (!pos) return;
    if (cur && cur.id === w.id) { if (cur.el && !cur.el.isConnected) pos[0].insertBefore(cur.el, pos[1]); return }
    if (busy === w.id) return; busy = w.id; let el = null; try { el = await w.f() } catch (e) { console.error('v2', e) } busy = '';
    const n = want(); if (!n || n.id !== w.id) return sync(); if (cur && cur.el) cur.el.remove(); cur = { id: w.id, el }; const q = spot[w.k](); if (el && q) q[0].insertBefore(el, q[1]);
  }
  new MutationObserver(() => { title(); sync() }).observe(view, { childList: true, subtree: true });
  window.addEventListener('hashchange', () => { if (!/^#\/market/.test(location.hash) && cur && cur.id === 'market') cur = null });
  window.addEventListener('tl-auth', () => {                      // someone signed in or out: show the design that login is allowed to have. Nothing is saved here
    const ui = may() && X.lsGet('ui') === 'new' ? 'new' : 'classic'; putSw(); if (ui === (root.dataset.ui || 'classic')) return;
    root.dataset.ui = ui; if (ui === 'new') font(); paintSw(); head.firstChild.textContent = ''; window.dispatchEvent(new Event('hashchange')); window.dispatchEvent(new Event('resize'));
  });
  if (isNew()) font(); title(); sync();
  return { choose, sync };
})();
