// watchlist.js - Watchlist (Stocks menu): your own lists of stocks, loaded from a TradingView export (.txt) or typed in.
// Lists are saved under the key tl_watch, so account.js keeps them private to each login and brings them to other devices.
// An item is a symbol as it came ("TCS", "NASDAQ:AAPL") or a heading ("###Banks"). Matching to our stocks happens when the page is drawn.
window.WATCH = (() => {
  const S = { sort: ['', 1], imp: false, q: '' };
  const norm = x => x.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const day = d => { const t = new Date(d + 'T00:00:00'); return t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' }) };
  // TradingView writes  NSE:TCS,NSE:M_M,###Banks,BSE:500325  on one line; spaces and new lines work too
  function parse(txt) {
    const out = [], seen = new Set();
    String(txt || '').replace(/^\uFEFF/, '').split(/[,;\r\n]+/).forEach(p => {
      p = p.trim(); if (!p) return;
      if (p.startsWith('###')) { const n = p.slice(3).trim().slice(0, 60); if (n) out.push('###' + n); return }
      p.split(/\s+/).forEach(w => {
        w = w.replace(/^["']+|["']+$/g, '').toUpperCase().slice(0, 40); if (!/[A-Z0-9]/.test(w)) return;
        w = w.replace(/^NSE:(?=.)/, '').replace(/-EQ$/, ''); if (!seen.has(w)) { seen.add(w); out.push(w) }
      });
    });
    return out;
  }
  // our symbol for an item, or null. Only NSE and BSE names are matched, so a US share never lands on an Indian one
  function finder(syms) {
    const N = new Map(); syms.forEach(s => N.set(norm(s), s)); const has = new Set(syms);
    return w => { const m = w.match(/^([A-Z_]+):(.+)$/); if (m && m[1] !== 'BSE') return null; const b = m ? m[2] : w; return has.has(b) ? b : N.get(norm(b)) || null };
  }
  const CSS = `.wl-c{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}.wl-c select,.wl-c input[type=text],.wl-i input[type=text],.wl-i textarea{padding:8px 10px;border:1px solid var(--b);border-radius:9px;background:var(--p);color:var(--t);font-size:13px;max-width:100%;font-family:inherit}
.wl-add{position:relative;flex:1 1 230px;max-width:340px}.wl-add input{width:100%;box-sizing:border-box}.wl-c .btn,.wl-i .btn{padding:7px 12px;font-size:13px;cursor:pointer}.wl-i{border-top:1px solid var(--b);margin-top:14px;padding-top:12px}.wl-i textarea{width:100%;box-sizing:border-box;min-height:84px;margin:8px 0}
.wl-i label{font-size:13px;margin-right:14px;display:inline-block;padding:3px 0}.wl-t th.s{cursor:pointer}.wl-t th.num{text-align:right}table.peer.wl-t th,table.peer.wl-t td{padding-left:8px;padding-right:8px}.wl-t td.ind{text-align:left;color:var(--m);font-size:12px;max-width:140px;overflow:hidden;text-overflow:ellipsis}.wl-t td:first-child .k{max-width:170px}.wl-t tr.sec{cursor:pointer;user-select:none}.wl-t tr.sec td{background:var(--bg);font-weight:700}.wl-t tr.sec:hover td{background:var(--brand2)}.wl-t tr.sec:focus-visible{outline:2px solid var(--brand);outline-offset:-2px}.wl-ar{display:inline-block;width:18px;color:var(--m)}.wl-ct{font-weight:400;font-size:12px;color:var(--m);margin-left:8px}.wl-x{border:0;background:none;color:var(--m);font-size:17px;line-height:1;cursor:pointer;padding:4px 8px}.wl-x:hover{color:var(--r)}
.wl-n{display:inline-flex;align-items:center;border:1px solid var(--b);border-radius:9px;padding:2px 2px 2px 10px;margin:4px 6px 0 0;font-size:13px}
table.peer.wl-t th{user-select:none}.wl-tabs{margin:12px 0 0}.wl-tabs button.soon.on{color:#fff}.wl-tabs button{max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}.wl-flat{margin:16px 0}.wl-w{border:1px solid var(--b);border-radius:0 0 12px 12px;background:var(--p)}table.peer.wl-t{border-collapse:separate;border-spacing:0}table.peer.wl-t tbody tr:last-child td{border-bottom:0}@media(min-width:861px){table.peer.wl-t th{top:var(--wl-top,0px);z-index:3}}@media(max-width:860px){.wl-w{overflow-x:auto}}
@media(min-width:861px) and (max-width:1450px){table.peer.wl-t th,table.peer.wl-t td{padding-left:5px;padding-right:5px;font-size:12.5px}table.peer.wl-t th{white-space:normal;vertical-align:bottom;font-size:11px}table.peer.wl-t td.ind{max-width:92px}table.peer.wl-t td:first-child .k{max-width:135px}table.peer.wl-t .wl-x{padding:4px}}table.peer.wl-t th:first-child,table.peer.wl-t td:first-child{padding-left:14px}`;
  async function page(view, h) {
    const { get, esc, T, D, lsGet, lsSet } = h, here = () => /^#\/watchlist/.test(location.hash), at = x => esc(x).replace(/"/g, '&quot;');
    if (!document.getElementById('wl-css')) { const s = document.createElement('style'); s.id = 'wl-css'; s.textContent = CSS; document.head.appendChild(s) }
    const again = !!view.querySelector('#wl .wl-t'), y0 = window.scrollY; if (!again) view.innerHTML = '<div id="wl"><p class="mut">Loading…</p></div>';
    { const t = document.querySelector('.tape'), c = t && getComputedStyle(t); view.style.setProperty('--wl-top', t && t.offsetHeight && /sticky|fixed/.test(c.position) ? Math.round((parseFloat(c.top) || 0) + t.offsetHeight) + 'px' : '0px') }
    const [P, OF, RS, EV, live] = await Promise.all([get('data/peers.json', 'json'), get('data/orderflow.json', 'json').catch(() => null), get('data/rs.json', 'json').catch(() => null), get('data/events/stocks.json', 'json').catch(() => null), h.live().catch(() => null)]);
    if (!here()) return; const root = view.querySelector('#wl'); if (!root) return;
    const by = (J, k) => { const m = {}; ((J && J.stocks) || []).forEach(x => m[x.s] = x); return m }, ps = by(P), of = by(OF), rs = by(RS), ev = (EV && EV.stocks) || {};
    const find0 = finder(D.syms), find = w => find0(w) || (D.chg && D.chg[w.replace(/^BSE:/, '')] ? find0(D.chg[w.replace(/^BSE:/, '')].n) : null), uni = new Map(D.uni.map(u => [u.symbol, u])), today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const dayOf = {};   // day change of stocks that are not in the order-flow file, from their own price file
    const load = () => { const w = lsGet('watch'); return w && Array.isArray(w.lists) ? w.lists.filter(l => l && l.id && Array.isArray(l.i)) : [] };
    const save = L => { lsSet('watch', { lists: L }); };
    const curId = () => { const L = load(), c = lsGet('watch_cur'); return L.some(l => l.id === c) ? c : (L[0] || {}).id };
    const shutOf = id => { const o = lsGet('watch_shut') || {}; return new Set(Array.isArray(o[id]) ? o[id] : []) }, shutSet = (id, S1) => { const o = lsGet('watch_shut') || {}, ids = new Set(load().map(l => l.id)); Object.keys(o).forEach(k => { if (!ids.has(k)) delete o[k] }); o[id] = [...S1]; lsSet('watch_shut', o) };
    const change = f => { const L = load(), l = L.find(x => x.id === curId()); if (l) { f(l, L); save(L) } draw() };
    const row = (s, raw) => {
      const x = ps[s] || {}, o = of[s] || {}, r = (rs[s] || {}).v || [], b = RS && RS.base === 100 ? 100 : 0, lv = live && live.s && live.s[s], e = ((ev[s] || {}).e || []).filter(d => d >= today).sort()[0] || null;
      const isL = lv && lv[0] != null && x.px === lv[0] && (lv[4] || (x._o || {}).px), base = isL ? lv[4] || x._o.px : null;
      return { s, raw, n: x.n || (uni.get(s) || {}).company || s, ind: x.ind || (uni.get(s) || {}).industry || '', px: x.px ?? null, chg: isL ? (lv[0] / base - 1) * 100 : o.chg ?? dayOf[s] ?? null, r1m: x.r1m ?? null, r1y: x.r1y ?? null, pe: x.pe ?? null, roe: x.roe ?? null, roce: x.roce ?? null, rs3: r[1] != null ? r[1] - b : null, of: o.score ?? null, bias: o.bias || '', ev: e };
    };
    const COL = [['n', 'Company', 1], ['ind', 'Industry', 1], ['px', 'Price'], ['chg', 'Day'], ['r1m', '1 month'], ['r1y', '1 year'], ['pe', 'P/E'], ['roe', 'ROE'], ['roce', 'ROCE'], ['rs3', 'Strength 3M'], ['of', 'Order flow'], ['ev', 'Next results']];
    const pc = v => v == null ? '<span class="mut">–</span>' : `<span class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${T.fmt(v, 1)}%</span>`, nu = (v, d, u) => v == null ? '<span class="mut">–</span>' : T.fmt(v, d) + (u || '');
    const cell = (r, k) => k === 'px' ? (r.px == null ? '–' : '₹' + T.fmt(r.px, r.px < 100 ? 2 : 1)) : k === 'chg' ? (r.chg == null ? '<span class="mut">–</span>' : pc(r.chg).replace(/[\d.,]+%/, T.fmt(Math.abs(r.chg), 2) + '%')) : ['r1m', 'r1y', 'rs3'].includes(k) ? pc(r[k]) : k === 'pe' ? nu(r.pe, 1) : k === 'roe' || k === 'roce' ? nu(r[k], 1, '%') : k === 'of' ? (r.of == null ? '<span class="mut">–</span>' : `<span class="${r.bias === 'bullish' ? 'pos' : r.bias === 'bearish' ? 'neg' : 'mut'}">${esc(r.bias.charAt(0).toUpperCase() + r.bias.slice(1))} ${T.fmt(r.of, 0)}</span>`) : r.ev ? day(r.ev) : '<span class="mut">–</span>';

    function draw() {
      const L = load(), id = curId(), l = L.find(x => x.id === id), items = l ? l.i : [];
      const add = S.imp === 'new' || !L.length, shut = shutOf(id), rows = [], miss = [], seen = new Set(); let sec = '';
      items.forEach(w => { if (w.startsWith('###')) { sec = w.slice(3); rows.push({ head: sec }); return } const s = find(w); if (!s) miss.push(w); else if (!seen.has(s)) { seen.add(s); rows.push(row(s, w)) } });
      const R = rows.filter(r => !r.head), up = R.filter(r => r.chg > 0).length, dn = R.filter(r => r.chg < 0).length, unk = R.filter(r => r.chg == null).length;
      const asof = live && live.t && R.some(r => ps[r.s]._o && ps[r.s].px === (live.s[r.s] || [])[0]) ? 'Live prices, ' + new Date(live.t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST' : OF && OF.last_date ? 'Closing prices of ' + day(OF.last_date) : '';
      root.innerHTML = `<div class="card"><h2 style="margin:0 0 4px">Watchlist</h2><p class="mut" style="margin:0">Your own lists. Only you see them, and they follow your login to other devices.</p>
        ${L.length ? `<div class="subtabs wl-tabs" role="tablist">${L.map(x => `<button type="button" role="tab" data-l="${at(x.id)}" class="${!add && x.id === id ? 'on' : ''}" aria-selected="${!add && x.id === id}">${esc(x.n)}</button>`).join('')}<button type="button" role="tab" id="wl-new" class="soon${add ? ' on' : ''}" aria-selected="${add}">+ Add list</button></div>` : ''}
        ${l && !add ? `<div class="wl-c"><div class="wl-add"><input type="text" id="wl-a" placeholder="Add a stock to ${at(l.n)}" aria-label="Add a stock" autocomplete="off"><div class="sgl" id="wl-g" hidden></div></div><button class="btn" id="wl-im">Update from file</button><button class="btn" id="wl-rn">Rename</button><button class="btn" id="wl-dl">Delete list</button></div>` : ''}
        <div id="wl-ib"></div></div>
        ${l && !add ? `<div class="wl-flat"><p class="mut" style="margin:0 0 10px;font-size:13px"><b style="color:var(--t)">${R.length} stock${R.length === 1 ? '' : 's'}</b>${R.length ? ` · <span class="pos">${up} up</span>, <span class="neg">${dn} down</span> on the day` : ''}${asof ? ' · ' + asof : ''}${S.sort[0] ? ' · <a class="link" href="#" id="wl-or">Back to list order</a>' : rows.some(r => r.head != null) ? ` · <a class="link" href="#" id="wl-all">${heads(rows).every(h => shut.has(h)) ? 'Open all sections' : 'Close all sections'}</a>` : ''}</p>
          ${rows.length ? `<div class="wl-w"><table class="peer wl-t"><thead><tr>${COL.map(([k, t, left]) => `<th class="s${left ? '' : ' num'}" data-k="${k}">${t}${S.sort[0] === k ? (S.sort[1] < 0 ? ' ▼' : ' ▲') : ''}</th>`).join('')}<th></th></tr></thead><tbody>${body(rows, shut)}</tbody></table></div>` : '<p style="margin:0">This list is empty. Add a stock above, or load a list.</p>'}
          <p class="mut" style="font-size:12px;margin:10px 0 0;line-height:1.6">Strength is the return over 3 months against the Nifty 500. Strength and order flow cover the top 750 stocks. Next results shows only dates already announced or expected. A dash means we have no value.</p></div>` : ''}
        ${miss.length && !add ? `<div class="card"><h3 style="margin-top:0">Not on this site <span class="tag">${miss.length}</span></h3><p class="mut" style="margin:0 0 4px;font-size:13px">We cover shares that trade on NSE. These stay in your list and will appear in the table if we add them.</p>${miss.map(w => `<span class="wl-n">${esc(w)}<button class="wl-x" data-x="${at(w)}" aria-label="Remove ${at(w)}" title="Remove">×</button></span>`).join('')}</div>` : ''}`;
      wire(L, l); if (S.imp || add) importer(add ? null : l, L.length);
      const need = R.filter(r => r.chg == null && !(r.s in dayOf) && r.px != null).map(r => r.s).slice(0, 120);
      if (need.length) Promise.all(need.map(async s => { dayOf[s] = null; try { const t = (await get(`data/prices/${s}.csv`)).trim().split('\n').slice(-2).map(x => x.split(',')), a = +t[0][4], b = +t[1][4]; if (a > 0 && b > 0 && (!OF || t[1][0] === OF.last_date)) dayOf[s] = (b / a - 1) * 100 } catch (e) { } })).then(() => { if (here() && root.isConnected && !S.imp && !(root.querySelector('#wl-a') || {}).value) draw() });
    }
    const line = r => `<tr data-s="${at(r.s)}">${COL.map(([k]) => k === 'n' ? `<td><b>${esc(r.s)}</b><div class="k">${esc(r.n)}</div></td>` : k === 'ind' ? `<td class="ind" title="${at(r.ind)}">${esc(r.ind)}</td>` : `<td class="num">${cell(r, k)}</td>`).join('')}<td class="num"><button class="wl-x" data-x="${at(r.raw)}" aria-label="Remove ${at(r.s)}" title="Remove from this list">×</button></td></tr>`;
    const heads = rows => rows.filter(r => r.head != null).map(r => r.head);
    function body(rows, shut) {
      const [k, d] = S.sort;
      if (!k) { let hide = false; return rows.map((r, i) => {
        if (r.head == null) return hide ? '' : line(r);
        hide = shut.has(r.head); let n = 0, u = 0, w = 0; for (let j = i + 1; j < rows.length && rows[j].head == null; j++) { n++; if (rows[j].chg > 0) u++; if (rows[j].chg < 0) w++ }
        return `<tr class="sec" data-h="${at(r.head)}" tabindex="0" role="button" aria-expanded="${!hide}"><td colspan="${COL.length + 1}"><span class="wl-ar">${hide ? '▸' : '▾'}</span>${esc(r.head)} <span class="wl-ct">${n} stock${n === 1 ? '' : 's'}${n ? ` · <span class="pos">${u} up</span>, <span class="neg">${w} down</span>` : ''}</span></td></tr>` }).join('') }
      const v = r => k === 'n' ? r.s : r[k] === '' ? null : r[k];
      return rows.filter(r => r.head == null).sort((x, y) => { const a = v(x), b = v(y); return a == null ? (b == null ? 0 : 1) : b == null ? -1 : (typeof a === 'string' ? a.localeCompare(b) : a - b) * d }).map(line).join('');
    }
    function wire(L, l) {
      const $ = q => root.querySelector(q), on = (q, f) => { const e = $(q); if (e) e.onclick = f };
      root.querySelectorAll('.wl-tabs [data-l]').forEach(b => b.onclick = () => { lsSet('watch_cur', b.dataset.l); S.imp = false; draw() });
      on('#wl-new', () => { S.imp = 'new'; draw(); const n = root.querySelector('#wl-nm'); if (n) n.focus() });
      on('#wl-im', () => { S.imp = S.imp ? false : 'upd'; draw() });
      on('#wl-rn', () => { const n = (prompt('Name of the list:', l.n) || '').trim().slice(0, 60); if (n) change(x => x.n = n) });
      on('#wl-dl', () => { if (confirm(`Delete the list "${l.n}"? This cannot be undone.`)) { save(load().filter(x => x.id !== l.id)); draw() } });
      const flip = h => { const id = curId(), x = shutOf(id); x.has(h) ? x.delete(h) : x.add(h); shutSet(id, x); const y = window.scrollY; draw(); window.scrollTo(0, y); const t = [...root.querySelectorAll('tr.sec')].find(t => t.dataset.h === h); if (t) t.focus({ preventScroll: true }) };
      root.querySelectorAll('tr.sec').forEach(t => { t.onclick = () => flip(t.dataset.h); t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(t.dataset.h) } } });
      on('#wl-all', e => { e.preventDefault(); const id = curId(), H = l.i.filter(i => i.startsWith('###')).map(i => i.slice(3)), x = shutOf(id); shutSet(id, new Set(H.every(h => x.has(h)) ? [] : H)); draw() });
      on('#wl-or', e => { e.preventDefault(); S.sort = ['', 1]; draw() });
      root.querySelectorAll('th.s').forEach(t => t.onclick = () => { const k = t.dataset.k; S.sort = S.sort[0] === k ? [k, -S.sort[1]] : [k, ['n', 'ind', 'pe', 'ev'].includes(k) ? 1 : -1]; draw() });
      root.querySelectorAll('.wl-x').forEach(b => b.onclick = e => { e.stopPropagation(); const w = b.dataset.x, s = find(w); change(x => x.i = x.i.filter(i => i !== w && !(s && !i.startsWith('###') && find(i) === s))) });
      root.querySelectorAll('tr[data-s]').forEach(t => t.onclick = () => location.hash = '#/stock/' + encodeURIComponent(t.dataset.s));
      const a = $('#wl-a'), g = $('#wl-g'); if (!a) return; let it = [], c = 0;
      const paint = () => { g.innerHTML = it.map((u, i) => `<div class="sgi${i === c ? ' on' : ''}" data-a="${at(u.symbol)}"><b>${esc(u.symbol)}</b><span>${esc(u.company)}</span></div>`).join(''); g.hidden = !it.length };
      const add = s => { { const H = l.i.filter(i => i.startsWith('###')), id = curId(), x = shutOf(id); if (H.length && x.delete(H[H.length - 1].slice(3))) shutSet(id, x) } change(x => { if (!x.i.some(i => !i.startsWith('###') && find(i) === s)) x.i.push(s) }); const n = root.querySelector('#wl-a'); if (n) n.focus() };
      a.oninput = () => { const q = a.value.trim().toUpperCase(), sc = u => { const s = u.symbol.toUpperCase(), n = (u.company || '').toUpperCase(); return s === q ? 0 : s.startsWith(q) ? 1 : n.startsWith(q) ? 2 : s.includes(q) ? 3 : n.includes(q) ? 4 : 9 }; it = q ? D.uni.map(u => [sc(u), u]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || x[1].symbol.localeCompare(y[1].symbol)).slice(0, 7).map(x => x[1]) : []; c = 0; paint() };
      a.onkeydown = e => { if (e.key === 'ArrowDown') { c = Math.min(it.length - 1, c + 1); paint(); e.preventDefault() } else if (e.key === 'ArrowUp') { c = Math.max(0, c - 1); paint(); e.preventDefault() } else if (e.key === 'Enter' && it[c]) add(it[c].symbol); else if (e.key === 'Escape') g.hidden = true };
      a.onblur = () => setTimeout(() => g.hidden = true, 200);
      g.onmousedown = e => { const t = e.target.closest('.sgi'); if (t) { e.preventDefault(); add(t.dataset.a) } };
    }
    function importer(l, any) {   // l: the list to update, or null for a new list
      const b = root.querySelector('#wl-ib'); let fn = '';
      b.innerHTML = `<div class="wl-i"><b>${l ? 'Update ' + esc(l.n) : 'Add a list'}</b>${l ? '' : '<div style="margin:8px 0"><input type="text" id="wl-nm" placeholder="Name of the list" maxlength="60" aria-label="Name of the list"></div>'}<p class="mut" style="margin:4px 0 8px;font-size:13px">In TradingView, open the watchlist's Advanced view and press Export list. Choose that .txt file here, or paste the symbols.${l ? '' : ' You can also leave this empty and add stocks later.'}</p>
        <input type="file" id="wl-f" accept=".txt,.csv,text/plain" aria-label="Watchlist file"><textarea id="wl-p" placeholder="NSE:TCS, NSE:INFY, NSE:HDFCBANK" aria-label="Symbols"></textarea><div id="wl-m" class="mut" style="font-size:13px;margin-bottom:8px"></div>
        <div>${l ? `<label><input type="radio" name="wl-h" value="rep" checked> Replace the whole list</label><label><input type="radio" name="wl-h" value="add"> Keep it and add the new ones</label>` : ''}</div>
        <div class="wl-c"><button class="btn" id="wl-go">${l ? 'Update' : 'Add list'}</button>${any ? '<button class="btn" id="wl-no">Cancel</button>' : ''}</div></div>`;
      const $ = q => b.querySelector(q), how = () => (b.querySelector('[name=wl-h]:checked') || { value: 'new' }).value, msg = (t, bad) => { $('#wl-m').textContent = t; $('#wl-m').className = bad ? 'neg' : 'mut' };
      const show = () => { const I = parse($('#wl-p').value).filter(x => !x.startsWith('###')), n = I.filter(x => !find(x)); msg(I.length ? `${I.length} symbol${I.length === 1 ? '' : 's'} found, ${I.length - n.length} on this site${n.length ? '. Not on this site: ' + n.slice(0, 12).join(', ') + (n.length > 12 ? ' and ' + (n.length - 12) + ' more' : '') : ''}` : '') };
      $('#wl-p').oninput = show;
      $('#wl-f').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 1e6) return msg('This file is too big to be a watchlist.', 1); $('#wl-p').value = await f.text(); if ($('#wl-nm') && !$('#wl-nm').value) $('#wl-nm').value = f.name.replace(/\.[^.]+$/, '').slice(0, 60); show() };
      if ($('#wl-no')) $('#wl-no').onclick = () => { S.imp = false; draw() };
      $('#wl-go').onclick = () => {
        const I = parse($('#wl-p').value), m = how(); if (m !== 'new' && !I.length) return msg('Choose a file or paste some symbols first.', 1);
        const L = load(), x = L.find(y => y.id === curId());
        if (m === 'new') { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); L.push({ id, n: $('#wl-nm').value.trim() || 'List ' + (L.length + 1), i: I }); save(L); lsSet('watch_cur', id) }
        else { if (m === 'rep') x.i = I; else { const h0 = new Set(x.i.map(i => find(i) || i)); x.i = x.i.concat(I.filter(i => i.startsWith('###') || !h0.has(find(i) || i))) } save(L) }
        S.imp = false; S.sort = ['', 1]; draw();
      };
    }
    draw(); if (again) window.scrollTo(0, y0);
    clearTimeout(page._t); if (live) page._t = setTimeout(function again() { if (!here()) return; if (S.imp || (root.querySelector('#wl-a') || {}).value) { page._t = setTimeout(again, 30000); return } page(view, h) }, 60000);
  }
  return { page, _parse: parse, _finder: finder };
})();
