// research.js - our own company research on the stock pages: the PE Valuation section and the Research Notes tab.
// The data is private. It lives in the Supabase table company_research (signed-in, approved accounts only), never in the GitHub repo.
// It is filled from the team's Excel files on the page #/researchnotes: the files are read in the browser, no other step is needed.
(function () {
  const SQL = `create table if not exists public.company_research (
  symbol text primary key,
  name text,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.company_research enable row level security;
drop policy if exists "approved can view" on public.company_research;
drop policy if exists "approved can add" on public.company_research;
drop policy if exists "approved can edit" on public.company_research;
drop policy if exists "approved can delete" on public.company_research;
create policy "approved can view"   on public.company_research for select to authenticated using (public.is_allowed());
create policy "approved can add"    on public.company_research for insert to authenticated with check (public.is_allowed());
create policy "approved can edit"   on public.company_research for update to authenticated using (public.is_allowed()) with check (public.is_allowed());
create policy "approved can delete" on public.company_research for delete to authenticated using (public.is_allowed());
revoke all on public.company_research from anon;
grant select, insert, update, delete on public.company_research to authenticated;`;
  // our DCF (Excel tab "DCF"): one column a figure, all empty for a company whose file has no such tab
  const DCOL = [5, 10, 15].flatMap(y => ['bear', 'base', 'bull', 'weighted'].map(k => `dcf_${y}_${k}`)).concat(['dcf_years', 'dcf_discount_rate', 'dcf_growth_needed', 'dcf_growth_base', 'dcf_return', 'dcf_pe_supported', 'dcf_pe_exit', 'dcf_pe_method_today']);
  const SQL2 = `alter table public.company_research
${DCOL.map(c => `  add column if not exists ${c} ${c === 'dcf_years' ? 'smallint' : 'double precision'}`).join(',\n')};
notify pgrst, 'reload schema';`;
  let X = null;                       // {get, esc, T, api, readBook}: handed over by app.js
  const C = { list: null, rows: {} }, ED = {}, ST = { view: 'ours', note: {}, target: 15, basis: 'file' };
  const num = v => typeof v === 'number' && isFinite(v);
  const esc = s => X.esc(String(s == null ? '' : s));
  const f = (v, d = 0) => num(v) ? X.T.fmt(v, d) : '–';
  const pc = (v, d = 1, plus = true) => num(v) ? (plus && v > 0 ? '+' : '') + f(v * 100, d) + '%' : '–';
  const cl = v => !num(v) ? '' : v >= 0 ? 'pos' : 'neg';
  const med = a => { a = a.filter(num).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

  // ---------- Excel -> data ----------
  const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'dd-mm-yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 22: 'dd-mm-yy' };
  const at = (a, k) => { const m = new RegExp('\\b' + k + '="([^"]*)"').exec(a || ''); return m ? m[1] : null; };
  const un = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  function styles(xml) {
    const nf = Object.assign({}, BUILTIN), bold = [], fill = [], xf = [], part = t => (new RegExp('<' + t + '\\b[^>]*>([\\s\\S]*?)</' + t + '>').exec(xml) || [])[1] || '';
    part('numFmts').replace(/<numFmt\b([^>]*?)\/?>/g, (m, a) => { nf[at(a, 'numFmtId')] = un(at(a, 'formatCode') || ''); });
    part('fonts').replace(/<font\b[^>]*?(?:\/>|>([\s\S]*?)<\/font>)/g, (m, b) => { bold.push(/<b\s*\/>|<b\s+val="(?:1|true)"/.test(b || '')); });
    part('fills').replace(/<fill\b[^>]*?(?:\/>|>([\s\S]*?)<\/fill>)/g, (m, b) => { const g = /<fgColor\b([^>]*)/.exec(b || ''); fill.push(g && /solid/.test(b) ? (at(g[1], 'rgb') || 'x').slice(-6).toUpperCase() : ''); });
    part('cellXfs').replace(/<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g, (m, a) => { xf.push({ n: nf[at(a, 'numFmtId')] || '', b: !!bold[+at(a, 'fontId')], c: fill[+at(a, 'fillId')] || '' }); });
    return i => xf[+i || 0] || { n: '', b: false, c: '' };
  }
  const isDate = n => /[dy]/i.test(n.replace(/"[^"]*"|\[[^\]]*\]/g, ''));
  const iso = v => new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const say = d => { const x = new Date(d + 'T00:00:00Z'); return isNaN(x) ? d : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  function show(v, n) {                // a number as the Excel cell shows it
    if (n && isDate(n)) return say(iso(v));
    const s = (n || '').split(';'), p = s[0].replace(/\\/g, ''), dm = /\.(0+)/.exec(p), d = dm ? dm[1].length : 0;
    if (!p || p === 'General') return X.T.fmt(v, Number.isInteger(v) ? 0 : Math.abs(v) < 10 ? 2 : 1);
    if (v === 0 && s[2] !== undefined && /^-?$/.test(s[2].trim())) return '–';
    if (/%/.test(p)) return (/^\+/.test(p) && v > 0 ? '+' : '') + X.T.fmt(v * 100, d) + '%';
    const x = (/x"/.test(p) ? 'x' : ''), neg = v < 0 && /\(/.test(s[1] || ''), t = X.T.fmt(neg ? -v : v, d) + x;
    return (/^\$/.test(p) ? '$' : '') + (neg ? '(' + t + ')' : t);
  }
  const cols = o => Object.keys(o).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  // one sheet as rows: ['h' title | 's' section | 'c' column heads | 'r' row | 'p' paragraph, cells]; a cell is text, or [shown text, number]
  function sheet(sh, sty) {
    const out = [], R = sh.rows; let top = 0;
    Object.keys(R).map(Number).sort((a, b) => a - b).forEach(r => {
      const c = R[r].cells, k = cols(c); let w = 0; const cells = [];
      k.forEach(x => { const v = c[x].v; if (v == null || v === '') return; const i = x.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1; cells[i] = typeof v === 'number' ? [show(v, sty(c[x].s).n), v] : String(v); w = Math.max(w, i + 1); });
      if (!w) { if (out.length && out[out.length - 1][0] !== 'x') out.push(['x']); return; }
      for (let i = 0; i < w; i++) if (cells[i] === undefined) cells[i] = '';
      const s0 = sty((c[k[0]] || {}).s), one = cells.filter(x => x !== '').length === 1 && cells[0] !== '';
      top++;
      out.push([s0.c === '1F3864' ? 'c' : top === 1 ? 'h' : s0.c === 'DCE6F2' ? 's' : one ? (s0.b ? 's' : 'p') : 'r', cells]);
    });
    while (out.length && out[out.length - 1][0] === 'x') out.pop();
    return out;
  }
  const lab = s => String(s || '').replace(/\s+/g, ' ').trim();
  function peSheet(sh, sty) {          // the PE Valuation tab, found by its row names, so rows can be added above or below
    const L = [], R = sh.rows; Object.keys(R).map(Number).sort((a, b) => a - b).forEach(r => {
      const c = R[r].cells, g = x => c[x] && c[x].v != null && c[x].v !== '' ? c[x].v : null, l = g('B'); if (l == null) return;
      L.push({ l: typeof l === 'number' ? l : String(l).replace(/\s+$/, ''), v: ['C', 'D', 'E', 'F', 'G', 'H', 'I'].map(g), t: ['C', 'D', 'E', 'F', 'G', 'H', 'I'].map(x => num(g(x)) ? show(g(x), sty(c[x].s).n) : g(x)), n: g('J') || '', b: sty(c.B.s).b, f: c.C ? sty(c.C.s).n : '' });
    });
    const T = [], S = {}; let cur = null;
    L.slice(1).forEach((x, i) => {
      if (x.b && x.v.every(v => v == null) && typeof x.l === 'string') { cur = { t: lab(x.l), head: null, rows: [] }; T.push(cur); return; }
      if (!cur) return;
      if (x.b && !cur.head && typeof x.v[0] === 'string') { cur.head = [x.l].concat(x.v).map(z => z == null ? '' : lab(z)); return; }
      cur.rows.push(x);
    });
    const sec = re => T.find(x => re.test(x.t)), row = (s, re) => s && s.rows.find(x => re.test(lab(x.l)));
    const snap = sec(/snapshot/i), earn = sec(/^earnings/i), drv = sec(/^scenario drivers/i), ex = sec(/^exit pe analysis/i), oth = sec(/^implied price at other/i);
    if (!snap || !earn || !drv || !ex) throw new Error('The PE Valuation tab is not in the usual layout (snapshot, earnings, scenario drivers and exit PE sections are needed).');
    const revRow = T.reduce((a, s) => a || row(s, /^total revenue$/i), null), V = r => r ? r.v : [];
    const yrs = earn.head.slice(1, 8), e = yrs.map((y, i) => /E$/.test(y) ? i : -1).filter(i => i >= 0), last = e[e.length - 1], n1 = e[e.length - 3];
    const D = re => { const r = row(drv, re); return r ? r.v.slice(0, 3) : [null, null, null]; };
    const dg = drv.rows.filter(x => /revenue growth/i.test(x.l)), cases = ['Bear', 'Base', 'Bull'].map(k => { const r = row(ex, new RegExp('^' + k + '$', 'i')); if (!r) throw new Error('No ' + k + ' row in the exit PE table.'); return { k, eps: r.v[0], pe: r.v[1], val: r.v[2], note: r.n || (typeof r.v[6] === 'string' && !/E$/.test(r.v[6]) ? r.v[6] : '') }; });
    const all = [].concat(...T.map(s => s.rows)), dt = re => { const r = all.find(x => re.test(lab(x.l))); return r ? (num(r.v[0]) ? iso(r.v[0]) : r.v[0]) : null; };
    const get = re => V(row(earn, re));
    const m = { shares: V(row(snap, /^shares/i))[0], cmp: V(row(snap, /^cmp/i))[0], rev0: V(revRow)[n1], ebit: get(/^ebit$/i)[last], pbt: get(/^pbt$/i)[last], tax: get(/^tax$/i)[last], pat: get(/^pat attributable/i)[last] };
    const p = {
      year: yrs[last], y1: yrs[last - 1], entry: dt(/^entry date$/i), vdate: dt(/^valuation date$/i), exit: dt(/^exit date$/i), cases, m,
      g1: dg[0] ? dg[0].v.slice(0, 3) : null, g2: dg[1] ? dg[1].v.slice(0, 3) : null, mar: D(/ebit margin/i),
      gl: [dg[0] ? lab(dg[0].l) : '', dg[1] ? lab(dg[1].l) : '', lab((row(drv, /ebit margin/i) || {}).l)], dn: [dg[0] ? dg[0].n : '', dg[1] ? dg[1].n : '', (row(drv, /ebit margin/i) || {}).n || ''],
      snap: snap.rows.filter(x => /current pe/i.test(x.l)).map(x => ({ l: lab(x.l), v: x.v[0], n: x.n })),
      exits: oth ? oth.rows.filter(x => num(x.l)).map(x => ({ pe: x.l, n: x.n || (typeof x.v[6] === 'string' ? x.v[6] : '') })) : [],
      tabs: T.filter(x => ![snap, drv, ex, oth].includes(x) && x.head).map(x => ({ t: x.t, head: x.head.slice(0, 8), rows: x.rows.map(r => [r.l, r.t.map(z => z == null ? '' : String(z)), r.n, r.b ? 1 : 0]) }))
    };
    if (!p.exit || !num(m.cmp) || !num(m.shares) || p.cases.some(c => !num(c.eps) || !num(c.pe))) throw new Error('The PE Valuation tab has empty results. Open the file in Excel once, save it and upload it again.');
    return p;
  }
  // the DCF tab: fixed cells, the same in every file. Saved values only. -> { d: {column: number or null} or null, note }
  function dcfSheet(sh) {
    if (!sh) return { d: null, note: 'No DCF tab: DCF will show as –' };
    const g = a => { const m = /^([A-Z]+)(\d+)$/.exec(a), c = sh.rows[m[2]] && sh.rows[m[2]].cells[m[1]]; return c ? c.v : null; }, n = a => num(g(a)) ? g(a) : null;
    const want = [['A19', /^5 years/i], ['A20', /^10 years/i], ['A21', /^15 years/i], ['A8', /forecast length/i], ['A32', /discount rate/i], ['A92', /revenue growth/i], ['A94', /return a year/i], ['A99', /brought back to today/i], ['A101', /P\/E/], ['A102', /exit P\/E/i]];
    const moved = want.filter(([a, re]) => !re.test(lab(g(a)))).map(x => x[0]);
    if (moved.length) return { d: null, note: `The DCF tab has other rows than expected (${moved.join(', ')}): DCF was not read`, bad: true };
    if (![19, 20, 21].every(r => ['B', 'C', 'D'].every(c => n(c + r) != null)) || n('B8') == null) return { d: null, note: 'The DCF tab has no saved results. Open the file in Excel, save it and upload again', bad: true };
    const d = {}; [[5, 19], [10, 20], [15, 21]].forEach(([y, r]) => ['bear', 'base', 'bull', 'weighted'].forEach((k, i) => { d[`dcf_${y}_${k}`] = n('BCDE'[i] + r); }));
    const ten = n('B8') === 10, t = a => ten ? n(a) : null;               // these six follow the forecast length chosen in the file: kept only when it is 10
    Object.assign(d, { dcf_years: Math.round(n('B8')), dcf_discount_rate: n('B32'), dcf_growth_needed: t('B92'), dcf_growth_base: t('C92'), dcf_return: t('B94'), dcf_pe_supported: t('C101'), dcf_pe_exit: t('C102'), dcf_pe_method_today: t('C99') });
    return { d, note: ten ? '' : TEN, bad: !ten };
  }
  const TEN = 'Set forecast length to 10 and upload again';
  async function parse(buf) {
    const bk = await X.readBook(buf), sty = styles(bk.F['xl/styles.xml'] ? new TextDecoder().decode(bk.F['xl/styles.xml']) : '');
    const by = n => bk.sheets.find(s => s.name.toLowerCase() === n), all = {}, SKIP = /^(dashboard|dashboard data|pe valuation|quarterly|annual|price and stage|dcf workings)$/i;
    bk.sheets.forEach(s => { if (!SKIP.test(s.name)) all[s.name] = sheet(s, sty); });
    const first = Object.values(all)[0] || [], t1 = first[0] ? lab(first[0][1][0]) : '';
    const pv = by('pe valuation');
    if (!pv) return { kind: 'concall', name: t1, symbol: (/NSE:\s*([A-Z0-9&-]+)/.exec(t1) || [])[1] || '', sheets: all };
    const title = lab(((pv.rows[2] || {}).cells || {}).B ? pv.rows[2].cells.B.v : t1), sm = all.Summary || [], sub = sm[1] ? lab(sm[1][1][0]) : '';
    const sym = (/NSE:\s*([A-Z0-9&-]+)/.exec(title) || /NSE:\s*([A-Z0-9&-]+)/.exec(t1) || [])[1];
    if (!sym) throw new Error('No "(NSE: SYMBOL)" in the title of the PE Valuation or Summary tab.');
    return { kind: 'company', symbol: sym, name: title.replace(/\s*\(NSE:.*$/, ''), about: sub, upto: (/(Q[1-4] (?:FY|CY)\d\d)/.exec(sub) || [])[1] || '', prepared: (/Prepared (\d{1,2} \w{3,9} \d{4})/.exec(sub) || [])[1] || '', pe: peSheet(pv, sty), dcf: dcfSheet(by('dcf')), sheets: all };
  }

  // ---------- storage ----------
  async function list(force) { if (C.list && !force) return C.list; const r = await X.api('GET', '?select=symbol,name,updated_at,updated_by&order=symbol'); C.list = r || []; return C.list; }
  async function one(s, force) {
    if (C.rows[s] && !force) return C.rows[s];
    if (!(await list()).some(x => x.symbol === s)) return null;
    const r = await X.api('GET', '?select=*&symbol=eq.' + encodeURIComponent(s)); C.rows[s] = r && r[0] || null; return C.rows[s];
  }
  async function save(d) {
    let by = ''; try { by = JSON.parse(localStorage.getItem('tl_session')).user.email || ''; } catch (e) { }
    let old = null; try { old = await one(d.symbol, true); } catch (e) { }
    const data = old && old.data ? Object.assign({}, old.data) : {};
    if (d.kind === 'concall') { if (!old) throw new Error('Upload the company analysis file of ' + d.symbol + ' first.'); data.concall = d.sheets; data.concallOrder = Object.keys(d.sheets); }
    else Object.assign(data, { v: 1, about: d.about, upto: d.upto, prepared: d.prepared, pe: d.pe, sheets: d.sheets, order: Object.keys(d.sheets) });
    const row = { symbol: d.symbol, name: d.kind === 'concall' ? old.name : d.name, data, updated_at: new Date().toISOString(), updated_by: by }, put = b => X.api('POST', '?on_conflict=symbol', b, 'resolution=merge-duplicates,return=minimal');
    if (d.kind === 'concall') await put(row);                               // the DCF columns are left as they are
    else {
      const v = d.dcf && d.dcf.d, full = Object.assign({}, row); DCOL.forEach(c => { full[c] = v ? v[c] : null; });
      try { await put(full); } catch (e) { if (e.message !== 'nocol') throw e; if (v) throw new Error('Not saved: the table has no DCF columns yet. Run the update script shown on this page in Supabase, then save again.'); await put(row); }
    }
    C.list = null; delete C.rows[d.symbol];
  }

  // ---------- the model ----------
  const qEnd = q => { const m = /Q([1-4]) (FY|CY)(\d\d)/.exec(q || ''); if (!m) return null; const n = +m[1], y = 2000 + +m[3]; if (m[2] === 'CY') return y + ['-03-31', '-06-30', '-09-30', '-12-31'][n - 1]; return (n === 4 ? y : y - 1) + ['-06-30', '-09-30', '-12-31', '-03-31'][n - 1]; };
  const epsOf = (p, g1, g2, mar) => { const m = p.m; if (![m.rev0, m.ebit, m.pbt, m.tax, m.pat, m.shares, g1, g2, mar].every(num)) return null; const pbt = m.rev0 * (1 + g1) * (1 + g2) * mar + (m.pbt - m.ebit); return (pbt * (1 - m.tax / m.pbt) - (m.pbt - m.tax - m.pat)) / m.shares; };
  // a split or bonus after the file was made: the site's own price history is already adjusted, so its price on the file's date shows the factor
  function factor(p, prices) { const r = (prices || []).filter(x => (x.Date || x.date) <= p.entry).pop(), c = r && X.T.num(r.Close != null ? r.Close : r.close); if (!c || !num(p.m.cmp)) return 1; const k = c / p.m.cmp; return Math.abs(k - 1) > .15 ? k : 1; }
  function run(d, price, prices, o, on) {              // on: the date the price is from
    const p = d.pe, k = factor(p, prices), pd = on ? on : prices && prices.length ? (prices[prices.length - 1].Date || prices[prices.length - 1].date) : new Date().toISOString().slice(0, 10), days = Math.max(1, (Date.parse(p.exit) - Date.parse(pd)) / 864e5);
    o = o || {};
    const cs = p.cases.map((c, i) => { const g = z => o[z + i], ch = ['a', 'b', 'm'].some(z => num(g(z))), v = z => num(g(z)) ? g(z) / 100 : z === 'a' ? p.g1[i] : z === 'b' ? p.g2[i] : p.mar[i]; const e = ch ? epsOf(p, v('a'), v('b'), v('m')) : c.eps, eps = (e == null ? c.eps : e) * k, pe = num(g('p')) ? g('p') : c.pe, val = eps * pe;
      return { k: c.k, eps, pe, val, up: price > 0 ? val / price - 1 : null, yr: price > 0 && val > 0 ? Math.pow(val / price, 365 / days) - 1 : null, note: c.note, d: p.g1 && p.g2 ? [v('a'), v('b'), v('m')] : null }; });
    return { cs, k, days, pd };
  }

  // The price the yearly returns are measured from. 'file': the price and valuation date in the Excel file, so page and file agree. 'now': the site's latest price and its date.
  async function basis(r, P) {
    const p = r.data.pe, z = P && P.stocks.find(k => k.s === r.symbol), file = ST.basis === 'file' || !z || !num(z.px); let price = p.m.cmp, on = p.vdate || p.entry, pr = null;
    if (!file) {
      price = z.px; try { on = JSON.parse(JSON.stringify(await X.get('data/last_updated.json', 'json'))).price_date || null; } catch (e) { on = null; }
      if (Math.abs(price / p.m.cmp - 1) > .15) try { pr = (await X.get(`data/prices/${encodeURIComponent(r.symbol)}.csv`, 'text')).trim().split('\n').slice(-260).map(l => l.split(',')).filter(l => /^\d{4}-/.test(l[0])).map(l => ({ Date: l[0], Close: l[4] })); } catch (e) { }      // a split since the file was made?
    }
    const M = run(r.data, price, pr, {}, on || new Date().toISOString().slice(0, 10)), base = num(r.dcf_10_base) ? r.dcf_10_base * M.k : null;
    return { M, k: M.k, price, on: M.pd, dcf: base, gap: base != null && price > 0 ? base / price - 1 : null };
  }
  const swit = () => `<div class="seg" id="rsb" style="margin:0 0 10px"><button data-k="file" class="${ST.basis === 'file' ? 'on' : ''}">Price in our file</button><button data-k="now" class="${ST.basis === 'now' ? 'on' : ''}">Latest price</button></div>`;
  const mon = (d, m) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { month: m || 'short', year: 'numeric', timeZone: 'UTC' });
  const short = d => say(d).replace(/ \d{4}$/, '');

  // ---------- drawing ----------
  const card = (h, b, note) => `<div class="card"><h3>${h}</h3>${b}${note ? `<p class="mut" style="font-size:12px;margin:10px 0 0">${note}</p>` : ''}</div>`;
  const LEVEL = { high: 'neg', medium: 'warnc', low: 'pos', met: 'pos', 'on track': 'pos', broken: 'neg', missed: 'neg', behind: 'warnc', late: 'warnc', partial: 'warnc' };
  const cell = (x, n, span, tag) => { const a = Array.isArray(x), t = a ? x[0] : x, c = !a && LEVEL[String(t).toLowerCase()]; return `<${tag || 'td'}${span > 1 ? ` colspan="${span}"` : ''}${a ? ' class="num"' : ''}>${c ? `<b class="${c}">${esc(t)}</b>` : esc(t)}</${tag || 'td'}>`; };
  function blocks(rows, skip) {        // a sheet as cards
    const out = []; let cur = null, sub = '';
    const start = t => { cur = { t, parts: [], tb: null }; out.push(cur); };
    (rows || []).forEach(([k, c], i) => {
      if (k === 'h') return;
      if (k === 'x') { if (cur) cur.tb = null; return; }
      if (k === 'p' && !cur && out.length === 0 && i === 1) { sub = c[0]; return; }
      if (k === 's') { start(c[0]); return; }
      if (!cur) start('');
      if (k === 'p') { cur.parts.push({ p: c[0] }); cur.tb = null; return; }
      if (k === 'c') { cur.tb = { h: c, r: [] }; cur.parts.push(cur.tb); return; }
      if (!cur.tb) { cur.tb = { h: null, r: [] }; cur.parts.push(cur.tb); }
      cur.tb.r.push(c);
    });
    const tb = t => {
      {                                  // leave out columns that are empty in every row (cells merged in Excel)
        const n = Math.max(t.h ? t.h.length : 0, ...t.r.map(r => r.length)), keep = Array.from({ length: n }, (_, i) => i).filter(i => i === 0 || (t.h && t.h[i]) || t.r.some(r => r[i]));
        if (keep.length < n) t = { h: t.h && keep.map(i => t.h[i] || ''), r: t.r.map(r => keep.map(i => r[i] || '')) };
      }
      const w = Math.max(t.h ? t.h.length : 0, ...t.r.map(r => r.length)), nc = Array.from({ length: w }, (_, i) => t.r.some(r => Array.isArray(r[i])));
      const line = r => { let l = r.length - 1; while (l > 0 && (r[l] === '' || r[l] === undefined)) l--; return r.slice(0, l + 1).map((x, i) => i === 0 ? (Array.isArray(x) ? cell(x) : `<td><b>${esc(x)}</b></td>`) : cell(x, 0, i === l && !Array.isArray(x) ? w - l : 1)).join('') + (Array.isArray(r[l]) && l < w - 1 ? `<td colspan="${w - 1 - l}"></td>` : ''); };
      return `<div style="overflow-x:auto"><table class="peer kv rsn rsx">${t.h ? `<thead><tr>${Array.from({ length: w }, (_, i) => `<th class="${nc[i] && i ? 'num' : ''}">${esc(Array.isArray(t.h[i]) ? t.h[i][0] : t.h[i] || '')}</th>`).join('')}</tr></thead>` : ''}<tbody>${t.r.map(r => `<tr>${line(r)}</tr>`).join('')}</tbody></table></div>`;
    };
    return { sub, html: out.filter(b => b.parts.length && !(skip && skip.test(b.t))).map(b => `<div class="card">${b.t ? `<h3>${esc(b.t)}</h3>` : ''}${b.parts.map(x => x.p != null ? `<p style="margin:6px 0">${esc(x.p)}</p>` : tb(x)).join('')}</div>`).join('') };
  }
  const find = (rows, re) => { for (const [k, c] of rows || []) if (k === 'r' && typeof c[0] === 'string' && re.test(c[0])) return c; return null; };
  const val = c => c ? (c.slice(1).find(Array.isArray) || [null, null])[1] : null, txt = c => c ? c.slice(1).filter(x => typeof x === 'string' && x).pop() || '' : '';
  const stamp = (r, met) => { const d = r.data, e = qEnd(d.upto), t = met && met.valuation && met.valuation.ttm_to; return `Prepared ${esc(d.prepared || say(d.pe.entry))}${d.upto ? ' on results to ' + esc(d.upto) : ''}. Internal research, not a recommendation or a price target.${e && t && t > e ? ' <b class="neg">Newer results are out: this file needs an update.</b>' : ''}`; };

  const NAMES = { 'l&t technology': 'LTTS', 'tata elxsi': 'TATAELXSI', 'kpit': 'KPITTECH', 'tata technologies': 'TATATECH', 'persistent': 'PERSISTENT', 'coforge': 'COFORGE', 'ltm': 'LTM', 'mphasis': 'MPHASIS', 'hexaware': 'HEXT', 'infosys': 'INFY', 'tech mahindra': 'TECHM', 'oracle financial': 'OFSS', 'intellect': 'INTELLECT' };
  const norm = s => String(s).toLowerCase().replace(/&/g, ' and ').replace(/\b(ltd|limited|the)\b|[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function peerRows(d, P) {
    const R = d.sheets.Peers || [], h = R.findIndex(x => x[0] === 'c'); if (h < 0) return null; const out = [];
    for (const [k, c] of R.slice(h + 1)) { if (k !== 'r') break; if (/^median/i.test(c[0])) break; out.push(c); }
    const S = P && P.stocks || [];
    return out.map(c => { const n = norm(c[0]), sy = NAMES[String(c[0]).toLowerCase()] || (S.find(x => x.s.toLowerCase() === n) || S.filter(x => norm(x.n).startsWith(n + ' ') || norm(x.n) === n).sort((a, b) => (b.mc || 0) - (a.mc || 0))[0] || {}).s, x = S.find(z => z.s === sy); return { name: c[0], s: x && x.s, x, saved: c, note: typeof c[c.length - 1] === 'string' && c.length > 2 ? c[c.length - 1] : '' }; });
  }

  // Valuation tab -> PE Valuation
  async function val1(box, r, ctx) {
    const { s, price, prices, met, mult } = ctx, d = r.data, p = d.pe, o = ED[s] || (ED[s] = {});
    const seg = `<div class="seg" id="rsv" style="margin:0 0 12px"><button data-k="ours" class="${ST.view === 'ours' ? 'on' : ''}">Our estimates</button><button data-k="mult" class="${ST.view === 'mult' ? 'on' : ''}">All industry peers</button></div>`;
    const bind = () => { box.querySelectorAll('#rsv button').forEach(b => b.onclick = () => { ST.view = b.dataset.k; val1(box, r, ctx); }); };
    if (ST.view === 'mult') { box.innerHTML = seg + '<div id="multbox"><div class="skel" style="height:260px"></div></div>'; bind(); mult(); return; }
    const P = await X.get('data/peers.json', 'json'), M = run(d, price, prices, o), base = M.cs[1], T = X.T;
    const when = new Date(p.exit + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const cards = M.cs.map((c, i) => `<div class="sc ${['sc-bear', 'sc-base', 'sc-bull'][i]}"><div class="sn">${c.k}</div><div class="sv">₹${f(c.val)}</div><div class="su ${cl(c.yr)}">${pc(c.yr)} a year</div>
      <table><tr><td class="l">Against price</td><td class="${cl(c.up)}">${pc(c.up)}</td></tr><tr><td class="l">${esc(p.year)} EPS</td><td>₹${f(c.eps, 1)}</td></tr><tr><td class="l">Exit P/E</td><td>${f(c.pe, 1)}x</td></tr></table>${c.note ? `<p class="mut" style="font-size:12px;margin:8px 0 0">${esc(c.note)}</p>` : ''}</div>`).join('');
    const inp = (k, i, v, dp) => `<input class="ed${num(o[k + i]) ? ' chg' : ''}" data-k="${k + i}" type="number" step="0.1" value="${num(v) ? (+v).toFixed(dp) : ''}">`;
    const can = p.g1 && p.g2 && p.cases.every((c, i) => { const e = epsOf(p, p.g1[i], p.g2[i], p.mar[i]); return e && Math.abs(e / c.eps - 1) < .01; });
    const L = can ? [['a', p.gl[0].replace(/ ?%$/, ''), 0], ['b', p.gl[1].replace(/ ?%$/, ''), 1], ['m', p.gl[2].replace(/ ?%$/, ''), 2]] : [];
    const drive = `<div style="overflow-x:auto"><table class="peer kv rsx"><thead><tr><th>What each case assumes</th><th class="num">Bear</th><th class="num">Base</th><th class="num">Bull</th><th>Why</th></tr></thead><tbody>
      ${L.map(([k, l, j]) => `<tr><td>${esc(l)}, %</td>${M.cs.map((c, i) => `<td class="num">${inp(k, i, num(o[k + i]) ? o[k + i] : c.d[j] * 100, 1)}</td>`).join('')}<td class="mut">${esc(p.dn[j])}</td></tr>`).join('')}
      <tr><td>Exit P/E, times</td>${M.cs.map((c, i) => `<td class="num">${inp('p', i, c.pe, 1)}</td>`).join('')}<td></td></tr>
      <tr><td><b>${esc(p.year)} EPS, ₹</b></td>${M.cs.map(c => `<td class="num"><b>${f(c.eps, 1)}</b></td>`).join('')}<td></td></tr></tbody></table></div>
      <p class="mut" style="font-size:12px;margin:8px 0 0">Change any box to try your own numbers; nothing is saved. ${Object.keys(o).length ? '<button class="ed-reset">Reset to our numbers</button>' : 'Edited boxes turn blue.'} Other income, interest, tax rate and minority interest stay as in the base case.</p>`;
    const yrs = M.days / 365, pes = p.exits.length ? p.exits : p.cases.map(c => ({ pe: c.pe, n: c.k + ' case' }));
    const ret = (e, pe) => { const v = e * pe; return `<td class="num">₹${f(v)}<div class="k ${cl(v / price - 1)}">${pc(Math.pow(v / price, 1 / yrs) - 1)} a year</div></td>`; };
    const grid = `<div style="overflow-x:auto"><table class="peer kv rsx"><thead><tr><th>Exit P/E</th>${M.cs.map(c => `<th class="num">${c.k} EPS ₹${f(c.eps, 1)}</th>`).join('')}<th>What the multiple stands for</th></tr></thead><tbody>${pes.map(x => `<tr><td><b>${f(x.pe, 1)}x</b></td>${M.cs.map(c => ret(c.eps, x.pe)).join('')}<td class="mut">${esc(x.n)}</td></tr>`).join('')}
      <tr class="medrow"><td>For <input class="ed" id="rstg" type="number" step="1" value="${ST.target}" style="width:56px"> % a year</td>${M.cs.map(c => `<td class="num">${f(price * Math.pow(1 + ST.target / 100, yrs) / c.eps, 1)}x</td>`).join('')}<td class="mut">Exit P/E needed</td></tr></tbody></table></div>
      <p class="mut" style="font-size:12px;margin:8px 0 0">At ₹${f(price, 1)} the stock trades at ${f(price / base.eps, 1)} times our ${esc(p.year)} base EPS.</p>`;
    // P/E now and in the past
    const X1 = d.sheets['PE Cross-check'] || [], kq = price / (p.m.cmp * M.k), hist = X1.filter(([k, c]) => k === 'r' && /median/i.test(c[0]) && Array.isArray(c[1])).slice(0, 3);
    const pe = `<div style="overflow-x:auto"><table class="peer kv rsx"><tbody>${p.snap.map(x => `<tr><td>${esc(x.l.replace(/^Current PE \(x, (.*)\)$/i, (m, a) => 'P/E today, ' + a))}</td><td class="num"><b>${f(x.v * kq, 1)}x</b></td><td class="mut">${esc(x.n)}</td></tr>`).join('')}${hist.map(([k, c]) => `<tr><td>${esc(c[0])}</td><td class="num"><b>${f(c[1][1], 1)}x</b></td><td class="mut">${esc(txt(c))}</td></tr>`).join('')}</tbody></table></div>`;
    // peers, live
    const pr = peerRows(d, P), me = P && P.stocks.find(x => x.s === s); let peers = '';
    if (pr) {
      const K = [['mc', 0, ''], ['pe', 1, 'x'], ['ev', 1, 'x'], ['pb', 2, 'x'], ['rg', 1, '%'], ['roce', 1, '%'], ['r1y', 1, '%']], live = pr.filter(x => x.x), m = K.map(([k]) => med(live.map(x => x.x[k])));
      peers = card('Against the peers we picked', `<div style="overflow-x:auto"><table class="peer kv rsx"><thead><tr><th>Company</th><th class="num">Market cap, ₹ Cr</th><th class="num">P/E</th><th class="num">EV/EBITDA</th><th class="num">P/B</th><th class="num">Sales growth, 3 yr</th><th class="num">ROCE</th><th class="num">1-year return</th><th>Our reading</th></tr></thead><tbody>
        ${pr.map(x => `<tr${x.s === s ? ' class="me"' : ''}><td>${x.s && x.s !== s ? `<a class="link" href="#/stock/${esc(x.s)}/valuation">${esc(x.name)}</a>` : esc(x.name)}</td>${x.x ? K.map(([k, dp, u]) => `<td class="num ${k === 'r1y' ? cl(x.x[k]) : ''}">${num(x.x[k]) ? f(x.x[k], dp) + u : '–'}</td>`).join('') : `<td class="num mut" colspan="7">not on the site</td>`}<td class="mut">${esc(x.note)}</td></tr>`).join('')}
        <tr class="medrow"><td>Median</td>${K.map(([k, dp, u], i) => `<td class="num">${num(m[i]) ? f(m[i], dp) + u : '–'}</td>`).join('')}<td></td></tr></tbody></table></div>`, `Figures are the site's own and change every day; the readings are from our file. ${me && num(me.pe) && num(m[1]) ? `At ${f(me.pe, 1)}x, the P/E is ${f(Math.abs(me.pe / m[1] - 1) * 100)}% ${me.pe >= m[1] ? 'above' : 'below'} the median of this group.` : ''}`);
    }
    const est = p.tabs.map(t => `<details class="card rsd"${/^earnings/i.test(t.t) ? ' open' : ''}><summary>${esc(t.t)}</summary><div style="overflow-x:auto;margin-top:10px"><table class="peer kv rsn rsx"><thead><tr>${t.head.map((h, i) => `<th class="${i ? 'num' : ''}">${esc(h)}</th>`).join('')}<th>Comment</th></tr></thead><tbody>${t.rows.map(([l, v, n, b]) => { const sub = /^\s/.test(l) || /%\s*$/.test(l); return `<tr${sub ? ' class="sub"' : ''}><td>${b ? '<b>' : ''}${esc(lab(l))}${b ? '</b>' : ''}</td>${v.slice(0, t.head.length - 1).map(x => `<td class="num">${esc(x)}</td>`).join('')}<td class="mut">${esc(n)}</td></tr>`; }).join('')}</tbody></table></div></details>`).join('');
    const more = blocks(X1, /own P\/E|InvestorStack/i);
    box.innerHTML = seg + `<div class="card mph"><h3>PE Valuation <span class="mut" style="font-weight:400;font-size:12px">${esc(p.year)} EPS × exit P/E · values at ${esc(when)}, not today</span></h3>
      <div class="scn">${cards}</div>${M.k !== 1 ? `<p class="warn">EPS and values were scaled by ${f(M.k, 3)} for a split or bonus after the file was made.</p>` : ''}
      <p class="mut" style="font-size:12px;margin:10px 0 0">Price ₹${f(price, 1)} (${esc(say(M.pd))}). ${stamp(r, met)} Dividends are left out.</p></div>
      ${card('Try your own numbers', drive)}${card('Return a year, by exit P/E', grid)}${card('P/E now and in the past', pe)}${peers}${est}${more.html}
      <p style="margin:4px 0 14px"><a class="link" href="#/stock/${esc(s)}/notes">Concalls, management and risks: Research Notes</a></p>`;
    bind();
    box.querySelectorAll('input.ed[data-k]').forEach(i => i.onchange = () => { const v = parseFloat(i.value); if (isFinite(v)) o[i.dataset.k] = v; else delete o[i.dataset.k]; val1(box, r, ctx); });
    const tg = box.querySelector('#rstg'); if (tg) tg.onchange = () => { const v = parseFloat(tg.value); if (isFinite(v) && v > -50 && v < 200) ST.target = v; val1(box, r, ctx); };
    const rs = box.querySelector('.ed-reset'); if (rs) rs.onclick = () => { Object.keys(o).forEach(k => delete o[k]); val1(box, r, ctx); };
  }

  // ---------- what management promised, and what came of it. Kept in the same private row, in data.promises; uploading a new file leaves it as it is ----------
  const PS = { wait: ['Waiting', 'mut'], yes: ['Delivered', 'pos'], part: ['Partly', 'warnc'], no: ['Missed', 'neg'], drop: ['Dropped', 'neg'] }, PE = {};
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  // "Q4 FY27", "FY27", "H1 FY27", "Mar 2027" or "31 Mar 2027" -> the last day of it; null when it is not a date
  function dueOn(t) {
    t = lab(t); let m = qEnd(t.toUpperCase()); if (m) return m; if ((m = /\bH([12])\s*FY(\d\d)\b/i.exec(t))) return m[1] === '1' ? `20${String(+m[2] - 1).padStart(2, '0')}-09-30` : `20${m[2]}-03-31`; if ((m = /\b(FY|CY)\s?(?:20)?(\d\d)\b/i.exec(t))) return `20${m[2]}-${/fy/i.test(m[1]) ? '03-31' : '12-31'}`;
    if (/^\d{4}-\d\d-\d\d$/.test(t)) return t; m = /^(?:(\d{1,2})\s+)?([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(t); if (!m) return null; const mo = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].slice(0, 3).toLowerCase()); if (mo < 0 || mo % 3) return null;
    const d = m[1] ? new Date(Date.UTC(+m[3], mo / 3, +m[1])) : new Date(Date.UTC(+m[3], mo / 3 + 1, 0)); return d.toISOString().slice(0, 10);
  }
  // a promise for a quarter or a year can be checked only when its results are out: 45 days after the end of the period, 60 for March
  const check = t => { const d = dueOn(t); if (!d || !/\b(Q[1-4]|H[12]|FY|CY)/i.test(t)) return d; return new Date(Date.parse(d) + (d.slice(5, 7) === '03' ? 60 : 45) * 864e5).toISOString().slice(0, 10); };
  const late = x => x.st === 'wait' && dueOn(x.due) && check(x.due) < today(), who = () => { try { return JSON.parse(localStorage.getItem('tl_session')).user.email || ''; } catch (e) { return ''; } };
  const tally = L => { const n = k => L.filter(x => x.st === k).length; return { yes: n('yes'), part: n('part'), no: n('no') + n('drop'), wait: n('wait'), late: L.filter(late).length, done: n('yes') + n('part') + n('no') + n('drop') }; };
  const plist = r => Array.isArray(r && r.data && r.data.promises) ? r.data.promises : [];
  // guidance already written in the company's file: section "Guidance in force" of the concall sheet
  function inFile(d) {
    const out = []; for (const k of Object.keys(d.sheets || {})) { if (!/concall|management/i.test(k)) continue; let on = false, h = null; for (const [t, c] of d.sheets[k]) { const a = c ? c.map(z => lab(Array.isArray(z) ? z[0] : z)) : []; if (t === 's' || t === 'h') { on = /^guidance in force/i.test(a[0]); h = null; continue; } if (!on || t === 'x' || t === 'p') continue; if (t === 'c' || !h) { h = a.map(z => z.toLowerCase()); if (!h.includes('due')) { h = null; on = false; } continue; } const g = n => a[h.indexOf(n)] || ''; if (a[0] && g('guidance')) out.push({ t: a[0] + ': ' + g('guidance'), due: g('due'), out: g('our view') }); } }
    return out;
  }
  async function change(s, fn) {       // read the latest list, change it, save it: two people can work on the same company
    const r = await one(s, true); if (!r) throw new Error('This company is not in the private table.'); const L = fn(plist(r).map(x => Object.assign({}, x)));
    const back = await X.api('PATCH', '?select=symbol&symbol=eq.' + encodeURIComponent(s), { data: Object.assign({}, r.data, { promises: L }) }); if (!back || !back.length) throw new Error('denied'); delete C.rows[s]; return one(s);
  }
  const fail = e => e.message === 'denied' ? 'Not saved: this account may not change research.' : 'Not saved (' + e.message + '). Try again.';
  const src = x => /^https:\/\/\S+$/i.test(x || '') ? `<a class="link" href="${esc(x)}" target="_blank" rel="noopener noreferrer">Open</a>` : esc(x || '');
  const state = x => late(x) ? '<b class="warnc">Due, not checked</b>' : `<b class="${PS[x.st] ? PS[x.st][1] : 'mut'}">${(PS[x.st] || PS.wait)[0]}</b>`;
  function promises(g, r) {
    const s = r.symbol, L = plist(r), e = PE[s], n = tally(L), have = new Set(L.map(x => lab(x.t).toLowerCase())), F = inFile(r.data).filter(x => !have.has(x.t.toLowerCase())), key = x => (x.st === 'wait' ? '0' : '1') + (x.st === 'wait' ? dueOn(x.due) || '9' : String(x.at || ''));
    const V = [...L].sort((a, b) => key(a)[0] !== key(b)[0] ? (key(a)[0] < key(b)[0] ? -1 : 1) : a.st === 'wait' ? (key(a) < key(b) ? -1 : 1) : (key(a) > key(b) ? -1 : 1));
    const q = v => esc(v || '').replace(/"/g, '&quot;'), x = e && (e === 'new' ? { st: 'wait' } : L.find(z => z.id === e)) || null;
    const form = x ? `<form id="pmf" class="pmf"><label class="w">What they promised<input name="t" required maxlength="300" value="${q(x.t)}" placeholder="EBIT margin of 17%"></label><label>Said in<input name="said" maxlength="60" value="${q(x.said)}" placeholder="Q2 FY27 call"></label><label>Due by<input name="due" maxlength="30" value="${q(x.due)}" placeholder="Q4 FY27 or 31 Mar 2027"></label><label>Result<select name="st">${Object.entries(PS).map(([k, v]) => `<option value="${k}"${x.st === k ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label><label class="w">What happened, or our view<input name="out" maxlength="400" value="${q(x.out)}" placeholder="Reported 16.8% in Q4 FY27"></label><label class="w">Source: a link, or document and page<input name="src" maxlength="300" value="${q(x.src)}"></label><div class="w"><button class="primary" type="submit">${e === 'new' ? 'Add promise' : 'Save changes'}</button> <button type="button" data-pm="no">Cancel</button>${e === 'new' ? '' : ' <button type="button" data-pm="del">Delete</button>'} <span class="mut" id="pmm" role="status"></span></div></form>` : '';
    g.innerHTML = `<style>.pmf{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:16px;border:1px solid var(--b);border-radius:12px;margin:0 0 16px}.pmf label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--m)}.pmf .w{grid-column:1/-1}.pmf input,.pmf select{width:100%;box-sizing:border-box;font-size:14px}@media(max-width:700px){.pmf{grid-template-columns:1fr}}</style>
      <div class="card"><h3>What management promised</h3><p style="margin:0 0 12px">${!L.length ? 'Nothing recorded yet. Add what management says it will do and by when, then mark the result when it falls due.' : n.done ? `<b>${n.yes} of ${n.done}</b> settled promises delivered in full${n.part ? `, ${n.part} partly` : ''}${n.no ? `, ${n.no} missed or dropped` : ''}. ${n.wait} still waiting${n.late ? `, <b class="warnc">${n.late} past the due date</b>` : ''}.` : `${n.wait} waiting${n.late ? `, <b class="warnc">${n.late} past the due date</b>` : ''}. None settled yet.`}</p>
      ${form || `<p style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px"><button class="primary" data-pm="new">Add a promise</button>${F.length ? `<button data-pm="file">Add ${F.length} from our file</button>` : ''} <span class="mut" id="pmm" role="status" style="align-self:center">${F.length ? 'Our file lists guidance in force that is not here yet.' : ''}</span></p>`}
      ${L.length ? `<div style="overflow-x:auto"><table class="peer kv rsx"><thead><tr><th>Promise</th><th>Said in</th><th>Due by</th><th>Result</th><th>What happened, or our view</th><th>Source</th><th></th></tr></thead><tbody>${V.map(x => `<tr><td><b>${esc(x.t)}</b></td><td>${esc(x.said || '–')}</td><td style="white-space:nowrap">${esc(x.due || '–')}</td><td style="white-space:nowrap">${state(x)}</td><td>${esc(x.out || '')}</td><td>${src(x.src)}</td><td><button data-pe="${esc(x.id)}" aria-label="Edit: ${q(x.t)}">Edit</button></td></tr>`).join('')}</tbody></table></div><p class="mut" style="font-size:12px;margin:10px 0 0">Waiting promises come first, by due date. One for a quarter or a year counts as past due only after the results deadline: 45 days, or 60 after March. Last change ${esc(say(String(L.map(x => x.at || '').sort().pop()).slice(0, 10)))}. Saved in the private table: only approved, signed-in accounts can read it.</p>` : ''}</div>`;
    const say2 = t => { const m = g.querySelector('#pmm'); if (m) m.textContent = t; }, go = async (fn, b) => { if (b) b.disabled = true; say2('Saving…'); try { const z = await change(s, fn); PE[s] = null; if (g.isConnected) promises(g, z); } catch (er) { if (b) b.disabled = false; say2(fail(er)); } }, id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6), mark = () => ({ by: who(), at: new Date().toISOString() });
    g.querySelectorAll('[data-pe]').forEach(b => b.onclick = () => { PE[s] = b.dataset.pe; promises(g, r); const i = g.querySelector('#pmf input'); if (i) i.focus(); });
    g.querySelectorAll('[data-pm]').forEach(b => b.onclick = () => { const k = b.dataset.pm; if (k === 'new') { PE[s] = 'new'; promises(g, r); g.querySelector('#pmf input').focus(); } if (k === 'no') { PE[s] = null; promises(g, r); } if (k === 'file') go(Q => Q.concat(F.map(x => Object.assign({ id: id(), t: x.t, said: '', due: x.due, st: 'wait', out: x.out, src: 'Our file' + (r.data.upto ? ', results to ' + r.data.upto : '') }, mark()))), b); if (k === 'del') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Press again to delete'; return; } go(Q => Q.filter(z => z.id !== e), b); } });
    const fm = g.querySelector('#pmf'); if (fm) fm.onsubmit = ev => { ev.preventDefault(); const v = {}; ['t', 'said', 'due', 'st', 'out', 'src'].forEach(k => { v[k] = lab(fm.elements[k].value); }); if (!v.t) return say2('Write what was promised.'); if (v.due && !dueOn(v.due)) return say2('Write the due date like Q4 FY27, FY27, Mar 2027 or 31 Mar 2027.'); go(Q => e === 'new' ? Q.concat([Object.assign({ id: id() }, v, mark())]) : Q.map(z => z.id === e ? Object.assign({}, z, v, mark()) : z), fm.querySelector('[type=submit]')); };
  }
  function promiseBoard(rows) {        // all companies together, on #/researchnotes
    const A = rows.map(r => ({ r, L: plist(r), n: tally(plist(r)), F: inFile(r.data).length })), all = A.flatMap(a => a.L.map(x => ({ r: a.r, x }))), nx = all.filter(z => z.x.st === 'wait' && dueOn(z.x.due)).sort((a, b) => dueOn(a.x.due) < dueOn(b.x.due) ? -1 : 1), nm = r => `<a class="link" data-prom="1" href="#/stock/${esc(r.symbol)}/notes">${esc(r.name || r.symbol)}</a>`;
    return `<div class="card" id="rsprom"><h3>Management promises</h3><p class="mut" style="margin:0 0 12px">${all.length ? `${all.length} recorded for ${A.filter(a => a.L.length).length} of ${A.length} companies.` : 'None recorded yet. Open a company to add what management promised, or to copy the guidance already in our file.'}</p>
      <div style="overflow-x:auto"><table class="peer kv rsx"><thead><tr><th>Company</th><th class="num">Delivered</th><th class="num">Partly</th><th class="num">Missed or dropped</th><th class="num">Waiting</th><th class="num">Past due date</th><th>Next due</th></tr></thead><tbody>${A.map(({ r, L, n, F }) => { const z = nx.find(q => q.r === r && !late(q.x)); return `<tr><td>${nm(r)}</td>${L.length ? `<td class="num">${n.yes}</td><td class="num">${n.part}</td><td class="num">${n.no}</td><td class="num">${n.wait}</td><td class="num">${n.late ? `<b class="warnc">${n.late}</b>` : 0}</td><td>${z ? `${esc(z.x.due)}: ${esc(z.x.t)}` : '–'}</td>` : `<td class="mut" colspan="6">${F ? `None yet. Our file has ${F} to start from.` : 'None yet.'}</td>`}</tr>`; }).join('')}</tbody></table></div></div>`;
  }

  // Research Notes tab
  const SHORT = { 'Concall Summary': 'Concalls', 'Management and Governance': 'Management', 'Risks and Watchlist': 'Risks & checklist', 'Capex and Deals': 'Capex & deals', 'Sources and Limits': 'Sources', 'Orders and Delivery': 'Orders & delivery', 'Orders and Mix': 'Orders & mix', 'Quality Checks': 'Quality checks', DCF: 'Our DCF' };
  async function notes(box, s, met) {
    let r = null, L = [], err = ''; try { L = await list(); r = await one(s); } catch (e) { err = e.message; }
    if (err) { box.innerHTML = problem(err); wire(box); return; }
    if (!r) { box.innerHTML = `<div class="card"><h3>Not covered yet</h3><p class="mut">There is no research file for ${esc(s)}.</p>${L.length ? `<p>Covered: ${L.map(x => `<a class="link" href="#/stock/${esc(x.symbol)}/notes">${esc(x.name || x.symbol)}</a>`).join(' · ')}</p>` : ''}<p><a class="link" href="#/researchnotes">Add research files</a></p></div>`; return; }
    // the private table does not keep the order of the tabs: Summary and our DCF first, then as in the Excel files
    const ORDER = ['Summary', 'DCF', 'Company', 'Industry', 'Peers', 'Concall Summary', 'Management and Governance', 'Risks and Watchlist', 'EPS Test', 'Quality Checks', 'Orders and Mix', 'Orders and Delivery', 'Capex and Deals', 'Long History and Returns', 'Shareholding'], at = k => { const i = (r.data.order || []).indexOf(k), j = ORDER.indexOf(k); return j >= 0 ? j : 50 + Math.max(i, 0); };
    const d = r.data, S = d.sheets, byOrder = (o, list) => Object.keys(o).sort((a, b) => list ? list.indexOf(a) - list.indexOf(b) : at(a) - at(b)), tabs = byOrder(S).filter(k => k !== 'PE Cross-check').map(k => ['a:' + k, SHORT[k] || k, S[k]]).concat(d.concall ? byOrder(d.concall, d.concallOrder || Object.keys(d.concall)).map(k => ['c:' + k, 'Calls: ' + (SHORT[k] || k), d.concall[k]]) : []);
    const src = tabs.findIndex(x => x[0] === 'a:Sources and Limits'); if (src >= 0) tabs.push(tabs.splice(src, 1)[0]);
    tabs.splice(Math.min(2, tabs.length), 0, ['p:', 'Promises', []]);
    if (!tabs.some(x => x[0] === ST.note.k)) ST.note.k = tabs[0][0];
    const cur = tabs.find(x => x[0] === ST.note.k), b = blocks(cur[2]);
    const isD = cur[0] === 'a:DCF', isP = cur[0] === 'p:';
    box.innerHTML = `<div class="subtabs" id="rsn">${tabs.map(x => `<button data-k="${esc(x[0])}" class="${x === cur ? 'on' : ''}">${esc(x[1])}</button>`).join('')}</div>
      <p class="mut" style="margin:4px 0 12px;font-size:13px">${b.sub && cur[0] !== 'a:Summary' && !isD ? esc(b.sub) + '<br>' : ''}${stamp(r, met)}</p>${cur[0] === 'a:Summary' ? head(r) : ''}${isD ? `<div id="rsdcf"></div><details class="rsd"><summary style="margin:4px 0 12px">The full DCF tab from our file</summary>${b.html}</details>` : isP ? '<div id="rspm"></div>' : b.html}
      <p style="margin:4px 0 14px"><a class="link" href="#/stock/${esc(s)}/valuation">PE Valuation</a> &nbsp;·&nbsp; <a class="link" href="#/researchnotes">All research files</a></p>`;
    box.querySelectorAll('#rsn button').forEach(x => x.onclick = () => { ST.note.k = x.dataset.k; notes(box, s, met); });
    if (cur[0] === 'a:Summary') { const g = box.querySelector('#rshead'); if (g) quick(g, r); }
    if (isP) promises(box.querySelector('#rspm'), r);
    if (isD) { const g = box.querySelector('#rsdcf'); if (g) dcfCards(g, r); }
  }
  // our DCF on the notes page
  async function dcfCards(g, r) {
    if (!num(r.dcf_10_base)) { g.innerHTML = '<div class="card"><h3>DCF</h3><p class="mut">The DCF figures are not in the private table yet. Upload this company\'s file again on the Research Notes page.</p></div>'; return; }
    const P = await X.get('data/peers.json', 'json'), B = await basis(r, P); if (!g.isConnected) return;
    const p = r.data.pe, k = B.k, v = c => num(r[c]) ? r[c] * k : null, ten = r.dcf_years === 10, fp = `₹${f(p.m.cmp, p.m.cmp % 1 ? 1 : 0)} (${esc(say(p.vdate || p.entry))})`;
    const rows = [5, 10, 15].map(y => { const b = v(`dcf_${y}_base`), u = b != null && B.price > 0 ? b / B.price - 1 : null; return `<tr${y === 10 ? ' class="medrow"' : ''}><td>${y} years${y === 10 ? ' <span class="mut" style="font-weight:400">(main case)</span>' : ''}</td>${['bear', 'base', 'bull', 'weighted'].map(c => `<td class="num">${num(v(`dcf_${y}_${c}`)) ? '₹' + f(v(`dcf_${y}_${c}`)) : '–'}</td>`).join('')}<td class="num ${cl(u)}">${pc(u)}</td></tr>`; }).join('');
    const line = (l, a, h, z, n) => `<tr><td><b>${l}</b></td><td class="num">${a}</td><td>${h}</td><td class="num">${z}</td><td class="mut">${n}</td></tr>`, x = c => num(r[c]) ? f(r[c], 1) + 'x' : '–', pm = v('dcf_pe_method_today');
    g.innerHTML = swit() + card('Our DCF: what future cash is worth today, ₹ a share', `<div style="overflow-x:auto"><table class="peer kv rsx rsw"><thead><tr><th>Forecast length</th><th class="num">Bear</th><th class="num">Base</th><th class="num">Bull</th><th class="num">Weighted by chance</th><th class="num">Base against price</th></tr></thead><tbody>${rows}</tbody></table></div>`,
      `Against ₹${f(B.price, 1)} on ${esc(say(B.on))}. These are values today. The Bear, Base and Bull cases on the other pages are values at ${esc(mon(p.exit, 'long'))}, so the two cannot be compared directly.${k !== 1 ? ` Scaled by ${f(k, 3)} for a split or bonus after the file was made.` : ''}`)
      + (ten ? '' : `<div class="card"><p class="warn" style="margin:0"><b>${TEN}.</b> The file was saved with a ${esc(r.dcf_years)}-year forecast, so the figures that follow that choice are left out below.</p></div>`)
      + card('What our DCF says', `<div style="overflow-x:auto"><table class="peer kv rsx rsw"><tbody>
        ${line('Discount rate', pc(r.dcf_discount_rate, 1, false), '', '', 'The return a year we ask for, on all the money in the business')}
        ${line('Growth a year the price needs', pc(r.dcf_growth_needed, 1, false), 'Our base growth', pc(r.dcf_growth_base, 1, false), 'Revenue growth after our estimate years, to the end of the 10-year forecast')}
        ${line('Return a year if base comes true', pc(r.dcf_return, 1, false), 'Return we ask for', pc(r.dcf_discount_rate, 1, false), 'Buying at the price in our file')}
        ${line('P/E the cash flows support', x('dcf_pe_supported'), 'Exit P/E we use', x('dcf_pe_exit'), esc(mon(p.exit, 'long')) + ', base case')}
        ${line('Our DCF base, today', '₹' + f(v('dcf_10_base')), 'P/E method base, in today\'s value', num(pm) ? '₹' + f(pm) : '–', `The P/E method's ₹${f(p.cases[1].val * k)} at ${esc(mon(p.exit, 'long'))}, brought back to today`)}
        </tbody></table></div>`, `Growth needed and return a year use the price in our file, ${fp}. They change only when a new file is uploaded.`);
    onSwit(g, () => dcfCards(g, r));
  }
  const onSwit = (g, fn) => g.querySelectorAll('#rsb button').forEach(b => b.onclick = () => { ST.basis = b.dataset.k; fn(); });
  const head = () => '<div id="rshead"></div>';
  async function quick(g, r) {
    const P = await X.get('data/peers.json', 'json'), x = P && P.stocks.find(z => z.s === r.symbol); if (!x || !g.isConnected) return;
    const B = await basis(r, P), M = B.M; if (!g.isConnected) return;
    g.innerHTML = swit() + `<div class="card"><h3>Our three cases <span class="mut" style="font-weight:400;font-size:12px">values at ${esc(say(r.data.pe.exit))}, not today · against ₹${f(B.price, 1)} on ${esc(say(B.on))}</span></h3><div class="scn">${M.cs.map((c, i) => `<div class="sc ${['sc-bear', 'sc-base', 'sc-bull'][i]}"><div class="sn">${c.k}</div><div class="sv">₹${f(c.val)}</div><div class="su ${cl(c.yr)}">${pc(c.yr)} a year</div></div>`).join('')}</div>${B.dcf != null ? `<p style="margin:12px 0 0"><b>Our DCF base, today: ₹${f(B.dcf)}</b> <span class="${cl(B.gap)}">${pc(B.gap)}</span> against the price. <span class="mut">This is what future cash is worth today, so it cannot be compared directly with the values above.</span></p>` : ''}</div>`;
    onSwit(g, () => quick(g, r));
  }

  // #/researchnotes: what is covered, and the upload
  const problem = e => e === 'signin' ? '<div class="card"><p>Sign in with an approved account to see our research.</p><button class="primary" id="rsin">Sign in</button></div>' :
    e === 'denied' ? '<div class="card"><p>This account is not on the approved list.</p></div>' :
      e === 'notable' ? `<div class="card"><h3>One-time setup</h3><p>The private table for research does not exist yet. In Supabase open <b>SQL Editor</b>, paste this, press <b>Run</b>, then reload this page.</p><p><button class="primary" id="rscopy">Copy the setup script</button> <span class="mut" id="rscm"></span></p><pre style="max-height:260px;overflow:auto;font-size:12px;background:var(--bg);padding:12px;border-radius:8px">${esc(SQL + '\n' + SQL2)}</pre></div>` :
        `<div class="card"><p>The research could not be loaded (${esc(e)}). Try again in a minute.</p></div>`;
  const upgrade = () => `<div class="card" id="rsup"><h3>One-time update for DCF</h3><p>The private table has no DCF columns yet. In Supabase open <b>SQL Editor</b>, paste this, press <b>Run</b>, then reload this page. Everything saved so far stays as it is.</p><p><button class="primary" id="rscopy">Copy the update script</button> <span class="mut" id="rscm"></span></p><pre style="max-height:220px;overflow:auto;font-size:12px;background:var(--bg);padding:12px;border-radius:8px">${esc(SQL2)}</pre></div>`;
  function wire(box, sql) {
    const a = box.querySelector('#rsin'); if (a) a.onclick = () => { try { window.TL_AUTH.open('in'); } catch (e) { const b = document.getElementById('acct'); if (b) b.click(); } };
    const c = box.querySelector('#rscopy'); if (c) c.onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(sql || SQL + '\n' + SQL2); } catch (e) { ok = false; } box.querySelector('#rscm').textContent = ok ? 'Copied.' : 'Select the text below and copy it.'; };
  }
  async function admin(view) {
    view.innerHTML = '<h2 style="margin:4px 0 2px">Research Notes</h2><p class="mut" style="margin:0 0 12px">Our own company research. Only approved, signed-in accounts can see it.</p><div id="rsa"><div class="skel" style="height:260px"></div></div>';
    const box = view.querySelector('#rsa'); let L;
    try { L = await list(true); } catch (e) { if (box.isConnected) { box.innerHTML = problem(e.message); wire(box); } return; }
    const P = await X.get('data/peers.json', 'json'), q = []; const rows = [];
    for (const x of L) { try { const r = await one(x.symbol); if (r && r.data && r.data.pe) rows.push(r); } catch (e) { } }
    if (!box.isConnected) return;
    const old = rows.length && !('dcf_10_base' in rows[0]);                 // the table is from before the DCF columns
    const BS = {}; for (const r of rows) BS[r.symbol] = await basis(r, P);
    if (!box.isConnected) return;
    const usual = '2029-03', other = rows.filter(r => String(r.data.pe.exit).slice(0, 7) !== usual);
    const line = r => { const B = BS[r.symbol], M = B.M, off = other.includes(r); return `<tr><td><a class="link" href="#/stock/${esc(r.symbol)}/valuation">${esc(r.name || r.symbol)}</a></td><td class="num">₹${f(B.price, B.price % 1 ? (B.price * 10 % 1 > .001 && B.price * 10 % 1 < .999 ? 2 : 1) : 0)}<div class="k">${esc(short(B.on))}</div></td>${[0, 1, 2].map(i => `<td class="num">₹${f(M.cs[i].val)}${off ? `<div class="k">${esc(mon(r.data.pe.exit))}</div>` : ''}<div class="k ${cl(M.cs[i].yr)}">${pc(M.cs[i].yr)} a year</div></td>`).join('')}<td class="num">${B.dcf != null ? '₹' + f(B.dcf) : '–'}</td><td class="num ${cl(B.gap)}">${pc(B.gap)}</td><td class="num">${f(r.data.pe.cases[1].pe, 1)}x</td><td>${esc(r.data.upto || '–')}</td><td>${r.data.concall ? 'Yes' : 'No'}</td><td class="mut">${esc(say(String(r.updated_at || '').slice(0, 10)))}</td><td><a class="link" href="#/stock/${esc(r.symbol)}/notes">Notes</a><br><button data-del="${esc(r.symbol)}" class="ed-reset">Remove</button></td></tr>`; };
    const why = `Bear, Base and Bull are values for March 2029${other.length ? ` (${other.map(r => `${esc(String(r.name || r.symbol).split(' ')[0])}: ${esc(mon(r.data.pe.exit, 'long'))}`).join(', ')})` : ''}, from EPS × exit P/E. DCF is what future cash is worth today. The two cannot be compared directly. The Valuation tab of each stock also has the site's own DCF, which is a different model.`;
    box.innerHTML = `${old ? upgrade() : ''}<div class="card"><h3>Companies covered <span class="tag">${rows.length}</span></h3>${rows.length ? `<p class="mut" style="margin:0 0 10px">${why}</p>${swit()}<div style="overflow-x:auto"><table class="peer kv rsx rsc"><thead><tr><th>Company</th><th class="num">Price</th><th class="num">Bear, 2029</th><th class="num">Base, 2029</th><th class="num">Bull, 2029</th><th class="num">Our DCF base, today</th><th class="num">Our DCF against price</th><th class="num">Base exit P/E</th><th>Results to</th><th>Concall file</th><th>Uploaded</th><th></th></tr></thead><tbody>${rows.map(line).join('')}</tbody></table></div><p class="mut" style="font-size:12px;margin:10px 0 0">${ST.basis === 'file' ? 'Price and yearly returns are counted from the valuation date in each file, so they match Excel.' : 'Price and yearly returns are counted from the latest price on the site.'}</p>` : '<p class="mut">None yet. Upload the first file below.</p>'}</div>
      ${rows.length ? promiseBoard(rows) : ''}<div class="card"><h3>Add or update companies</h3><p class="mut" style="margin-top:0">Choose one or more <b>Company Analysis</b> files (.xlsx). They are read here in your browser and saved to the private table; they do not go to GitHub. Uploading a company again replaces its old version. A <b>Concall Analysis</b> file can be added once the company is there.</p>
      <p><input type="file" id="rsf" accept=".xlsx" multiple></p><div id="rsq"></div></div>`;
    box.querySelectorAll('[data-prom]').forEach(a => a.addEventListener('click', () => { ST.note.k = 'p:'; }));
    wire(box, SQL2); onSwit(box, () => { if (!q.some(x => x.d && !x.done) || confirm('Files you chose but did not save will be cleared. Go on?')) admin(view); });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; const k = plist(C.rows[b.dataset.del]).length; b.textContent = k ? `Press again: also removes ${k} promise${k > 1 ? 's' : ''}` : 'Press again to remove'; return; } try { await X.api('DELETE', '?symbol=eq.' + encodeURIComponent(b.dataset.del)); C.list = null; delete C.rows[b.dataset.del]; admin(view); } catch (e) { b.textContent = 'Not removed (' + e.message + ')'; } });
    const Q = box.querySelector('#rsq'), paint = () => {
      const good = q.filter(x => x.d && !x.done);
      Q.innerHTML = q.length ? `<div style="overflow-x:auto"><table class="peer kv rsx"><thead><tr><th>File</th><th>Company</th><th class="num">Bear, 2029</th><th class="num">Base, 2029</th><th class="num">Bull, 2029</th><th class="num">Our DCF base, today</th><th>Check</th></tr></thead><tbody>${q.map((x, i) => { const d = x.d; return `<tr><td>${esc(x.f)}</td><td>${d ? (d.kind === 'concall' ? `<input data-sym="${i}" value="${esc(d.symbol)}" placeholder="NSE symbol" style="width:120px">` : esc(d.name) + ' (' + esc(d.symbol) + ')') : '–'}</td>${[0, 1, 2].map(j => `<td class="num">${d && d.pe ? '₹' + f(d.pe.cases[j].eps * d.pe.cases[j].pe) : ''}</td>`).join('')}<td class="num">${d && d.pe ? (d.dcf.d ? '₹' + f(d.dcf.d.dcf_10_base) : '–') : ''}</td><td>${x.err ? `<span class="neg">${esc(x.err)}</span>` : x.done ? '<b class="pos">Saved</b>' : esc(x.note)}${d && d.dcf && d.dcf.note ? `<div class="${d.dcf.bad ? 'warnc' : 'mut'}">${d.dcf.bad ? '<b>' : ''}${esc(d.dcf.note)}${d.dcf.bad ? '</b>' : ''}</div>` : ''}</td></tr>`; }).join('')}</tbody></table></div>${good.length ? `<p><button class="primary" id="rssave">Save ${good.length} file${good.length > 1 ? 's' : ''}</button></p>` : ''}` : '';
      Q.querySelectorAll('[data-sym]').forEach(i => i.onchange = () => { q[+i.dataset.sym].d.symbol = i.value.trim().toUpperCase(); });
      const b = Q.querySelector('#rssave'); if (b) b.onclick = async () => {
        b.disabled = true; b.textContent = 'Saving…';
        for (const x of good.sort((a, z) => (a.d.kind === 'concall') - (z.d.kind === 'concall'))) { try { if (!x.d.symbol) throw new Error('Type the NSE symbol first.'); await save(x.d); x.done = true; x.err = ''; } catch (e) { x.err = e.message === 'denied' ? 'This account may not save.' : e.message; } }
        paint(); if (q.every(x => x.done)) setTimeout(() => { if (box.isConnected) admin(view); }, 1200);
      };
    };
    box.querySelector('#rsf').onchange = async e => {
      for (const F of e.target.files) {
        const x = { f: F.name }; q.push(x);
        try {
          const d = x.d = await parse(await F.arrayBuffer());
          if (d.kind === 'concall') { if (!d.symbol) { const w = norm(d.name).split(' ')[0], m = L.concat(q.filter(z => z.d && z.d.kind === 'company').map(z => z.d)).find(z => norm(z.name || '').split(' ')[0] === w); d.symbol = m ? m.symbol : ''; } x.note = 'Concall file, ' + Object.keys(d.sheets).length + ' tabs'; }
          else { const known = P && P.stocks.some(z => z.s === d.symbol), off = d.pe.cases.map((c, i) => { const v = d.pe.g1 && d.pe.g2 ? epsOf(d.pe, d.pe.g1[i], d.pe.g2[i], d.pe.mar[i]) : null; return v ? Math.abs(v / c.eps - 1) : 1; }); if (!d.dcf.d && rows.some(z => z.symbol === d.symbol && num(z.dcf_10_base))) { d.dcf.note += '. The DCF saved earlier will be removed'; d.dcf.bad = true; } x.note = (known ? 'Read correctly' : d.symbol + ' is not a stock on the site') + (Math.max(...off) < .01 ? '' : '. EPS will not be editable: the drivers do not reproduce it') + (L.some(z => z.symbol === d.symbol) ? '. Replaces the current version' : ''); }
        } catch (er) { x.err = er.message === 'notzip' ? 'This is not an .xlsx file.' : er.message; }
      }
      e.target.value = ''; paint();
    };
  }
  window.RESEARCH = { open: k => { ST.note.k = k; }, init: x => { X = x; }, list, one, parse, run, val: val1, notes, admin, epsOf, dueOn, sql: SQL, sql2: SQL2, clear: () => { C.list = null; C.rows = {}; } };
})();
