// Monthly Comps: the month-end fund comparison in the layout of the team's Excel workbook, one tab per sheet.
// Numbers come ready from data/mf/comps/<month>.json (scripts/mf_comps.py); averages, ranks, quartiles and OP/UP are worked out here.
// app.js loads this file the first time the page is opened: COMPS.page(view, {get, esc}, sheet, month)
window.COMPS=(()=>{
  const S={sheet:'large',month:'',type:'Return',sort:{},off:{},q:'',J:{},list:null};
  const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dmy=s=>s?`${s.slice(8,10)}-${MON[+s.slice(5,7)-1]}-${s.slice(0,4)}`:'';
  const CSS=`.cmp-top{display:flex;gap:12px;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;margin:4px 0 12px}.cmp-top h2{margin:0 0 2px}
.cmp-ctl{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.cmp-ctl input,.cmp-ctl select{padding:7px 10px;border:1px solid var(--b);border-radius:9px;background:var(--p);color:var(--t);font-size:13px}
.cmp-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}.cmp-tabs button{padding:5px 11px;border-radius:999px;border:1px solid var(--b);background:var(--p);color:var(--t);font-size:12.5px;cursor:pointer}
.cmp-tabs button.on{background:var(--brand2);color:var(--brand);border-color:var(--brand);font-weight:700}
.cmp-blk{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 8px;font-size:12px;color:var(--m)}.cmp-blk button{padding:3px 9px;border-radius:7px;border:1px solid var(--b);background:var(--p);color:var(--m);font-size:12px;cursor:pointer;text-decoration:line-through}.cmp-blk button.on{color:var(--t);text-decoration:none;border-color:var(--edge)}
.cmp-w{overflow:auto;max-height:calc(100vh - 170px);min-height:320px;border:1px solid var(--b);border-radius:10px;background:var(--p)}
.cmp-t{border-collapse:separate;border-spacing:0;font-size:12px;font-variant-numeric:tabular-nums;width:max-content;min-width:100%}
.cmp-t th,.cmp-t td{padding:4px 8px;border-right:1px solid var(--b);border-bottom:1px solid var(--b);white-space:nowrap;text-align:right;background-clip:padding-box}
.cmp-t thead th{position:sticky;background:#203764;color:#fff;font-weight:600;text-align:center;z-index:3;border-color:#3b5385}.cmp-t thead tr.g th{top:0;height:26px;padding:0 8px}.cmp-t thead tr.h th{top:26px;cursor:pointer;height:28px}
.cmp-t .n{position:sticky;left:0;z-index:2;text-align:left;background:var(--p);min-width:270px;max-width:270px;overflow:hidden;text-overflow:ellipsis}.cmp-t thead th.n{z-index:5;background:#203764;text-align:left}
.cmp-t .n a{color:var(--t);text-decoration:none}.cmp-t .n a:hover{color:var(--brand);text-decoration:underline}
.cmp-t tbody tr:hover td{box-shadow:inset 0 0 0 999px var(--hl)}
.cmp-t tr.st td{font-weight:700;color:#0066cc;background:var(--p)}[data-theme=dark] .cmp-t tr.st td{color:#6cb2ff}
.cmp-t tr.bm td{background:#fff2cc;color:#3a2f00;font-weight:700}.cmp-t tr.bm td.n a{color:#3a2f00}
.cmp-t thead tr.bm td{position:sticky;top:var(--bt,54px);z-index:3;border-bottom:2px solid #d9b84a}.cmp-t thead tr.bm td.n{z-index:5;background:#fff2cc}.cmp-t thead tr.bm td.neg{color:#b91c1c}
.cmp-t td.o2{background:#00875a;color:#fff;font-weight:600}.cmp-t td.o1{background:#86e3ab;color:#06351f}.cmp-t td.u1{background:#fba5a5;color:#4a0808}.cmp-t td.u2{background:#b91c1c;color:#fff;font-weight:600}
.cmp-t tr.sec td{background:var(--brand2);color:var(--brand);font-weight:700;text-align:left}
.cmp-t td.md{background:#d99694;color:#2a0f0e}.cmp-t td.r2{background:#614a7b;color:#fff;font-weight:700}.cmp-t td.q1{background:#00b25b;color:#00260f;font-weight:700}.cmp-t td.q2{background:#fdff00;color:#333200}
.cmp-t td.neg{color:var(--r)}.cmp-t td.md.neg{color:#8c0d0d}.cmp-t td.tx{text-align:left;max-width:260px;overflow:hidden;text-overflow:ellipsis}.cmp-t td.sp,.cmp-t th.sp{padding:0;min-width:8px;width:8px;background:var(--bg);border-color:var(--bg)}
.cmp-n{font-size:12px;color:var(--m);line-height:1.6;margin:10px 2px}.cmp-n b{color:var(--t)}.cmp-n i{display:inline-block;width:11px;height:11px;border-radius:3px;vertical-align:-1px;margin-right:4px}
@media(max-width:700px){.cmp-t .n{min-width:150px;max-width:150px;white-space:normal;line-height:1.25}.cmp-w{max-height:calc(100vh - 120px)}.cmp-ctl,.cmp-ctl input{width:100%}.cmp-ctl select{flex:1}.cmp-ctl input{box-sizing:border-box}.cmp-tabs,.cmp-blk{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}.cmp-tabs button,.cmp-blk button{flex:none}}`;

  // ---- columns of each layout. A column: [heading, key or function(fund), kind]  kinds: '' two decimals, 'r' rank, 'q' quartile, 't' text, 'i' whole number
  const LBL={mtd:'MTD',qtd:'QTD',ytd:'YTD',d1:'1 Day',d3:'3 Days',w1:'1 Week',w2:'2 Weeks',m1:'1 Month',m3:'3 Months',m6:'6 Months',y1:'1 Year',y2:'2 Years',y3:'3 Years',y5:'5 Years',y7:'7 Years',y10:'10 Years',inc:'Inception'};
  const EQR=['mtd','qtd','ytd','m1','m3','m6','y1','y2','y3','y5','y7','y10'],DBR=['mtd','qtd','ytd','d1','d3','w1','w2','m1','m3','m6','y1','y2','y3','y5','y7','y10'];
  const RRN={rw1:'1 Week RR',rw2:'2 Week RR',rm1:'1 Month RR',rm3:'3 Month RR',rm6:'6 Month RR',ry1:'1 Year RR',ry3:'3 Year RR',ry5:'5 Year RR'};
  const RRS={hy:['ry3','ry5'],arb:['rm6','ry1','ry3','ry5'],on:['ry3','ry5'],liq:['rw1','rw2','rm1'],mm:['rw2','rm1','rm3'],debt:['ry3'],tmf:['ry3'],fof:['ry3']};
  const SIP=[['1 Year','s1'],['3 Year','s3'],['5 Year','s5'],['7 Year','s7'],['10 Year','s10']];
  const col=(k,l)=>[l||LBL[k],k,''],rk=(k,l)=>[l||LBL[k],k,'r'],qt=(k,l)=>[l||LBL[k],k,'q'];
  const diff=k=>f=>f.v[k+'x']!=null&&f.v[k+'n']!=null?f.v[k+'x']-f.v[k+'n']:null;
  function blocks(lay,asof,facts){
    const Y=+asof.slice(0,4),cy=[0,1,2,3,4,5].map(i=>['c'+i,String(Y-6+i)]);
    if(lay==='eq'||lay==='eqd'){
      const R=lay==='eq'?EQR:['mtd','qtd','ytd','d1','d3','w1','m1','m3','m6','y1','y2','y3','y5','y7','y10'];
      const rr=(k,n)=>[[n+'YRR-Max',k+'x',''],[n+'YRR-Min',k+'n',''],[n+'YRR-Average',k+'a','']];
      return [['Returns',[...R,'inc'].map(k=>col(k))],['3 Year RR',rr('ry3','3')],['5 Year RR',rr('ry5','5')],['SIP Returns',[...SIP.map(([l,k])=>['SIP-'+l,k,'']),['SIP-Since Inception','si','']]],['Max-Min Diff.',[['3Y RR Max-Min',diff('ry3'),''],['5Y RR Max-Min',diff('ry5'),'']]]]}
    const R=lay==='hy'||lay==='arb'||lay!=='fof'?DBR:EQR,rank=lay==='hy'?EQR:R,B=[['Returns',[...R,'inc'].map(k=>col(k))]];
    if(lay!=='arb'){B.push(['Ranking',rank.map(k=>rk(k))]);if(lay!=='tmf')B.push(['Quartile',rank.map(k=>qt(k))]);
      B.push(['CY Returns',cy.map(([k,l])=>col(k,l))],['CY Returns Rankings',cy.map(([k,l])=>rk(k,l))])}
    for(const k of RRS[lay])B.push([RRN[k],[['Max',k+'x',''],['Min',k+'n',''],['Average',k+'a',''],...(lay==='arb'?[]:[['Average-Ranks',k+'a','r']])]]);
    if(lay==='hy'||lay==='arb'){B.push(['SIP Returns',[...SIP.map(([l,k])=>[l,k,'']),['Since Inception','si','']]]);if(lay==='hy')B.push(['SIP Returns Ranking',SIP.map(([l,k])=>rk(k,l))])}
    if(facts){const t=(l,k,z)=>[l,f=>f.x[k]==null?null:f.x[k],z];
      const D=lay==='hy'||lay==='fof';
      B.push(['Portfolio and fund facts',[['Portfolio as on',f=>f.x.pd?dmy(f.x.pd):null,'t'],t('Debt %','de','1'),t('Equity %','eq','1'),...(D?[t('No. of stocks','ns','i'),t('Top 5 sectors %','se','t')]:[]),t('Top 10 holdings %','t10','1'),t('AUM (Rs Cr)','au','i'),t('Expense ratio % (Reg)','te',''),['NAV (Growth)',f=>f.nav,''],['Launch',f=>f.x.la?dmy(f.x.la):null,'t'],
        ...(lay==='hy'?[['Std deviation %','sd',''],['Sharpe ratio (monthly)','sh','']]:[]),t('Exit load','lo','t'),t('Fund manager','fm','t')]])}
    return B;
  }
  const val=(f,c)=>typeof c[1]==='function'?c[1](f):f.v[c[1]];
  const nums=(L,c)=>L.map(f=>val(f,c)).filter(x=>typeof x==='number');
  const med=a=>{a=[...a].sort((x,y)=>x-y);const n=a.length;return n?(n%2?a[(n-1)/2]:(a[n/2-1]+a[n/2])/2):null};
  const STAT=[['Average',a=>a.reduce((s,x)=>s+x,0)/a.length],['Median',med],['Minimum',a=>Math.min(...a)],['Maximum',a=>Math.max(...a)]];

  function rowsOf(J,id){
    const K=J.keys,mk=(c,r,o)=>({c,n:r[0+o],g:r[2+o],d:r[3+o],nav:r[4+o],v:Object.fromEntries(K.map((k,i)=>[k,r[5+o][i]])),x:(J.facts||{})[c]||{}});
    const L=J.rows.filter(r=>r[2]===id).map(r=>mk(r[0],r,1));
    const O=v=>Object.fromEntries(K.map((k,i)=>[k,v[i]]));
    let ix=((J.bm||{})[id]||[]).map(b=>Array.isArray(b)?{c:'',n:b[0],g:'',d:b[1],nav:null,v:O(b[3]),x:{},bm:1,k:b[4]}:null).filter(Boolean);
    ((S.bm||{})[J.asof.slice(0,7)]||{})[id]?.forEach(([n,v])=>ix.push({c:'',n:n+' *',g:'',d:'',nav:null,v,x:{},bm:1,wb:1}));     // CRISIL rows of that month's workbook
    return {L,bm:ix[0]||null,ix};
  }
  // OP/UP bands, in points against the benchmark, judged on the two decimals shown: within 1 plain, beyond 1 light, beyond 3 dark
  const band=v=>{v=Math.round(v*100)/100;return v>3?'o2':v>1?'o1':v<-3?'u2':v<-1?'u1':''};
  const fm=(x,z)=>x==null?'':z==='i'||z==='r'||z==='q'?Math.round(x).toLocaleString('en-IN'):z==='1'?x.toFixed(1):x.toFixed(2);

  function table(J,h){
    const {esc}=h,sh=J.sheets.find(s=>s[0]===S.sheet)||J.sheets[0],lay=sh[3],eq=lay==='eq'||lay==='eqd',{L,bm,ix}=rowsOf(J,sh[0]);
    if(!L.length)return `<div class="cmp-w" style="min-height:0"><p class="mut" style="padding:18px;margin:0">No ${esc(sh[1])} fund is in this month's file yet.</p></div>`;
    const all=blocks(lay,J.asof,!!J.facts&&L.some(f=>Object.keys(f.x).length>1)),op1=eq&&S.type==='OP/UP',B=all.filter(b=>!S.off[b[0]]).map(b=>{const c=b[1].map((x,j)=>[...x,j]);return [b[0],op1?c.filter(x=>x[1]!=='inc'&&x[1]!=='si'):c,b]}),q=S.q.toLowerCase();
    const cols=[];B.forEach((b,i)=>{if(i)cols.push(null);b[1].forEach(c=>cols.push(c))});
    // groups in the workbook's order: the main list, then the named sections (years for target maturity)
    const G=[];L.forEach(f=>{let g=G.find(x=>x.g===f.g);if(!g)G.push(g={g:f.g,L:[]});g.L.push(f)});
    const ORD=['','Global Funds','US Domiciled Funds','Asia and EM Funds','China Domiciled Funds','Europe Domiciled Funds','Global commodity funds','Equity','Debt','Income Plus Arbitrage','Multi Asset','Others'],oi=g=>{const i=ORD.indexOf(g);return i<0?(/^\d/.test(g)?+g:9999):i};
    G.sort((a,b)=>oi(a.g)-oi(b.g));
    const cache=new Map(),rank=(g,c)=>{const id=g.g+'|'+c[1];if(!cache.has(id))cache.set(id,nums(g.L,[0,c[1]]).sort((a,b)=>b-a));return cache.get(id)};
    const rankOf=(g,f,c)=>{const v=f.v[c[1]];return v==null?null:rank(g,c).indexOf(v)+1};
    const shown=(g,f,c,op)=>{
      if(c[2]==='r'||c[2]==='q'){const r=rankOf(g,f,c);return r==null?null:c[2]==='r'?r:Math.ceil(r*4/rank(g,c).length)}
      const v=val(f,c);if(!op)return v;const b=bm?val(bm,c):null;return v==null||b==null?null:v-b};
    const so=S.sort[S.sheet],arrange=(g,op)=>{const A=[...g.L],nm=(a,b)=>a.n.toLowerCase()<b.n.toLowerCase()?-1:1;if(eq)A.push(...ix);
      const c=so&&so.i!=='n'&&all[so.b]&&all[so.b][1][so.i];if(!c)return A.sort((a,b)=>(so&&so.up?-1:1)*nm(a,b));
      return A.sort((a,b)=>{const x=shown(g,a,c,op),y=shown(g,b,c,op);return x==null?(y==null?nm(a,b):1):y==null?-1:typeof x==='string'?(so.up?1:-1)*(x<y?-1:x>y?1:0):so.up?x-y:y-x})};
    const cell=(g,f,c,op,m)=>{if(!c)return '<td class="sp"></td>';
      if(f.bm&&(c[2]==='r'||c[2]==='q'))return '<td></td>';
      const v=shown(g,f,c,op),k=c[2];if(k==='t'||typeof v==='string')return `<td class="tx" title="${esc(v||'').replace(/"/g,'&quot;')}">${esc(v||'')}</td>`;
      let cl=v==null?'':k==='r'?(v<=2?'r2':''):k==='q'?(v===1?'q1':v===2?'q2':''):op?(f.bm||typeof c[1]==='function'?'':band(v)):(v<0?'neg':'');       // a wider Max-Min gap is not a better result, so it gets no colour
      if(v!=null&&!eq&&lay!=='arb'&&k===''&&m&&typeof c[1]==='string'&&!/^(sd|sh)$/.test(c[1])&&v>=m.get(c))cl+=' md';
      return `<td${cl?` class="${cl.trim()}"`:''}>${fm(v,k)}</td>`};
    const line=(g,f,op,m)=>q&&!f.bm&&!f.n.toLowerCase().includes(q)?'':`<tr${f.bm?' class="bm"':''}><td class="n" title="${esc(f.n).replace(/"/g,'&quot;')}">${f.c?`<a href="#/mf/${f.c}">${esc(f.n)}</a>`:esc(f.n)}</td>${eq?`<td>${op?'OP/UP':'Return'}</td>`:''}${cols.map(c=>cell(g,f,c,op,m)).join('')}</tr>`;
    const stats=(g,op)=>STAT.map(([l,fn])=>`<tr class="st"><td class="n">${l}</td>${eq?'<td></td>':''}${cols.map(c=>{if(!c)return '<td class="sp"></td>';if(c[2]!==''||typeof c[1]==='function'&&!eq)return '<td></td>';
      const a=op?g.L.map(f=>shown(g,f,c,1)).filter(x=>x!=null):nums(g.L,c);return `<td>${a.length?fm(fn(a),''):''}</td>`}).join('')}</tr>`).join('');
    const w=cols.length+(eq?2:1);let body='';
    for(const g of G){
      const m=new Map(cols.filter(Boolean).filter(c=>c[2]==='').map(c=>[c,med(nums(g.L,c))]));
      if(g.g)body+=`<tr class="sec"><td class="n">${esc(g.g)}</td><td colspan="${w-1}"></td></tr>`;
      const kinds=eq?(S.type==='Both'?[0,1]:[S.type==='OP/UP'?1:0]):[0];
      if(eq&&!q)body+=stats(g,kinds[0]);
      for(const op of kinds)body+=arrange(g,op).map(f=>line(g,f,op,m)).join('');
      if(!eq&&!q)body+=stats(g,0);
    }
    if(!eq&&ix.length)body+=`<tr class="sec"><td class="n">Indices</td><td colspan="${w-1}"></td></tr>`+ix.map(f=>line(G[0],f,0,null)).join('');
    const arrow=(b,i)=>so&&so.b===b&&so.i===i?(so.up?' ▲':' ▼'):'';
    const g1=B.map((b,i)=>(i?'<th class="sp"></th>':'')+`<th colspan="${b[1].length}">${esc(b[0])}</th>`).join(''),g2=B.map((b,i)=>{const bi=all.indexOf(b[2]);return (i?'<th class="sp"></th>':'')+b[1].map(c=>`<th data-b="${bi}" data-i="${c[3]}">${esc(c[0])}${arrow(bi,c[3])}</th>`).join('')}).join('');
    return `<div class="cmp-blk"><span>Columns:</span>${all.map(b=>`<button data-blk="${esc(b[0])}" class="${S.off[b[0]]?'':'on'}">${esc(b[0])}</button>`).join('')}</div>
      <div class="cmp-w"><table class="cmp-t"><thead><tr class="g"><th class="n">${esc(sh[1])} (${L.length} funds)</th>${eq?'<th></th>':''}${g1}</tr><tr class="h"><th class="n" data-b="n" data-i="n">Scheme Name${so&&so.i==='n'?(so.up?' ▼':' ▲'):''}</th>${eq?'<th>Type</th>':''}${g2}</tr>${eq&&bm?`<tr class="bm"><td class="n" title="${esc(bm.n)}">${esc(bm.n)}</td><td>Return</td>${cols.map(c=>cell(G[0],bm,c,0,null)).join('')}</tr>`:''}</thead><tbody>${body}</tbody></table></div>${notes(J,lay,bm,h,ix)}`;
  }
  function notes(J,lay,bm,h,ix){
    const ann=/^(arb|on|liq|mm|debt|tmf)$/.test(lay),eq=lay==='eq'||lay==='eqd',N=[];
    if(eq)N.push(bm?`<i style="background:#fff2cc;border:1px solid #d9c98a"></i>Benchmark: <b>${h.esc(bm.n)}</b>. It stays fixed at the top with its own returns. OP/UP is the fund's return minus the benchmark's: ${[['86e3ab','above +1'],['00875a','above +3'],['fba5a5','below -1'],['b91c1c','below -3']].map(([c,l])=>`<i style="background:#${c}"></i>${l}`).join(' &nbsp;')} &nbsp;(no colour from -1 to +1).${bm.wb?'':bm.k==='e'?' TRI is estimated here: the price index plus dividends worked out from the Nifty 500\'s dividend yield. Usually within about 0.2% a year of the published index.':bm.k==='m'?' Worked out from the indices it is made of, set back to their fixed weights every quarter. Usually within about 0.2% a year of the published index.':bm.k<=0?` These are the index's own total return (TRI) values${bm.k<0?', carried on from index funds for the latest days':''}.`:` Worked out from the NAVs of ${bm.k} fund${bm.k===1?'':'s'} that cop${bm.k===1?'ies':'y'} the index, ${/after cost/.test(bm.n)?'whose expense ratio is not known, so their cost is still in the figures.':'with their expense ratio added back. It is an estimate, not the published index: usually within about 0.1% a year up to 5 years, and up to about 0.5% for older periods.'}`}`:'No benchmark is loaded for this sheet, so OP/UP is blank.');
    else N.push((lay==='arb'?'':'<i style="background:#d99694"></i>At or above the category median. ')+(lay==='arb'?'':`<i style="background:#614a7b"></i>Ranked 1 or 2.${lay==='tmf'?'':' <i style="background:#00b25b"></i>Top quartile. <i style="background:#fdff00"></i>Second quartile.'}`));
    if(!eq&&bm&&!bm.wb)N.push(bm.k<=0?h.esc(bm.n)+" uses the index's own total return (TRI) values.":'Index rows are worked out from the NAVs of funds that copy the index, with their expense ratio added back.');if(ix.some(f=>f.wb))N.push('* CRISIL index from the team workbook of that month: CRISIL does not publish it freely.');
    if(eq)N.push('A blank cell means the fund, or in OP/UP the benchmark, does not have enough history for that period. Inception is not shown in OP/UP, because every fund starts on a different date.');
    N.push(`Regular plan, growth option. Returns over 1 year are CAGR; up to 1 year they are ${ann?'simple annualised':'absolute'}.`);
    N.push('Rolling returns (RR) move one day at a time. '+(lay==='liq'||lay==='mm'?'They cover the last 1 year.':(lay==='arb'?'6 month and 1 year RR cover the last 3 years, ':'')+'3 year RR covers the last 5 years'+(/^(debt|tmf|fof)$/.test(lay)?'.':', 5 year RR the last 10 years.'))+' Funds younger than that are left blank.');
    if(eq||lay==='hy'||lay==='arb')N.push('SIP returns are XIRR, investing on the first business day of every month. Since Inception starts at launch or April 2006, whichever is later.');
    if(J.facts&&!eq&&lay!=='arb'||J.facts&&lay==='arb')N.push('AUM is AMFI\'s average for the quarter. Portfolio figures are from the direct plan\'s page of the same fund. '+(lay==='hy'?'Standard deviation and Sharpe ratio use 1-month rolling returns of the last 3 years. ':'')+'Facts are shown for the latest month only.');
    return `<div class="cmp-n">${N.filter(Boolean).join('<br>')}</div>`;
  }

  async function page(view,h,sheet,month){
    if(!document.getElementById('cmp-css')){const s=document.createElement('style');s.id='cmp-css';s.textContent=CSS;document.head.appendChild(s)}
    if(!S.list)view.innerHTML='<p class="mut">Loading…</p>';
    try{if(!S.list)S.list=await h.get('data/mf/comps/list.json','json')}catch(e){}
    if(!S.bm)try{S.bm=await h.get('data/mf/comps_bm.json','json')||{}}catch(e){S.bm={}}
    if(!/^#\/comps/.test(location.hash))return;
    if(!Array.isArray(S.list)||!S.list.length){S.list=null;view.innerHTML='<h2 style="margin:4px 0 8px">Monthly Comps</h2><div class="card"><p style="margin:0">The comparison tables are not built yet. In Actions, run <b>Mutual funds and ETFs</b> in <b>full</b> mode.</p></div>';return}
    S.month=S.list.includes(month)?month:S.list.includes(S.month)&&!month?S.month:S.list[0];if(sheet)S.sheet=sheet;
    view.innerHTML='<div id="cmp"><p class="mut">Loading…</p></div>';const root=view.firstChild;       // one wrapper, so changing sheets does not replay the page's fade-in
    const draw=async()=>{
      const mo=S.month;if(!S.J[mo]){try{S.J[mo]=await h.get(`data/mf/comps/${mo}.json`,'json')}catch(e){}}
      if(!/^#\/comps/.test(location.hash)||mo!==S.month)return;
      const J=S.J[mo];if(!J||!J.rows){root.innerHTML='<h2 style="margin:4px 0 8px">Monthly Comps</h2><div class="card"><p style="margin:0">This month could not be loaded. Refresh the page to try again.</p></div>';return}
      if(!J.sheets.some(s=>s[0]===S.sheet))S.sheet=J.sheets[0][0];
      const cur=J.sheets.find(s=>s[0]===S.sheet),fam=[...new Set(J.sheets.map(s=>s[2]))],eq=/^eq/.test(cur[3]);
      root.innerHTML=`<div class="cmp-top"><div><h2>Monthly Comps</h2><div class="mut" style="font-size:13px">Mutual fund return comparison. Information as on <b>${dmy(J.asof)}</b></div></div>
        <div class="cmp-ctl">${eq?`<span class="seg" id="cmp-ty">${['Return','OP/UP','Both'].map(t=>`<button data-t="${t}" class="${S.type===t?'on':''}">${t}</button>`).join('')}</span>`:''}<input id="cmp-q" placeholder="Find a fund in this sheet" value="${h.esc(S.q).replace(/"/g,'&quot;')}"><select id="cmp-m" aria-label="Month">${S.list.map(m=>`<option value="${m}"${m===S.month?' selected':''}>${MON[+m.slice(5)-1]} ${m.slice(0,4)}</option>`).join('')}</select></div></div>
        <div class="cmp-tabs" id="cmp-fam">${fam.map(f=>`<button data-f="${h.esc(f)}" class="${f===cur[2]?'on':''}">${h.esc(f)}</button>`).join('')}</div>
        <div class="cmp-tabs" id="cmp-sh">${J.sheets.filter(s=>s[2]===cur[2]).map(s=>`<button data-s="${s[0]}" class="${s[0]===S.sheet?'on':''}">${h.esc(s[1])}</button>`).join('')}</div><div id="cmp-b"></div>`;
      const $=s=>view.querySelector(s),box=$('#cmp-b');
      const body=()=>{const o=box.querySelector('.cmp-w'),x=o?o.scrollLeft:0,y=o?o.scrollTop:0;box.innerHTML=table(J,h);const w=box.querySelector('.cmp-w');if(w){const r=w.querySelector('thead tr.h');if(r)w.style.setProperty('--bt',26+r.offsetHeight+'px');w.scrollLeft=x;w.scrollTop=y}};
      const url=()=>history.replaceState(null,'',`#/comps/${S.sheet}${S.month===S.list[0]?'':'/'+S.month}`);
      url();body();
      $('#cmp-m').onchange=e=>{S.month=e.target.value;draw()};
      $('#cmp-q').oninput=e=>{S.q=e.target.value.trim();body()};
      $('#cmp-fam').onclick=e=>{const b=e.target.closest('button');if(!b)return;S.sheet=J.sheets.find(s=>s[2]===b.dataset.f)[0];S.q='';draw()};
      $('#cmp-sh').onclick=e=>{const b=e.target.closest('button');if(!b)return;S.sheet=b.dataset.s;S.q='';draw()};
      if(eq)$('#cmp-ty').onclick=e=>{const b=e.target.closest('button');if(!b)return;S.type=b.dataset.t;view.querySelectorAll('#cmp-ty button').forEach(z=>z.classList.toggle('on',z===b));body()};
      box.onclick=e=>{const k=e.target.closest('[data-blk]'),t=e.target.closest('th[data-b]');
        if(k){const n=k.dataset.blk;if(S.off[n])delete S.off[n];else if(box.querySelectorAll('[data-blk].on').length>1)S.off[n]=1;body()}
        else if(t){const nn=t.dataset.b==='n',b=nn?'n':+t.dataset.b,i=nn?'n':+t.dataset.i,o=S.sort[S.sheet];S.sort[S.sheet]={b,i,up:o&&o.b===b&&o.i===i?!o.up:!nn&&/rank|quartile/i.test(document.querySelector(`#cmp-b [data-blk]:nth-of-type(${b+1})`)?.dataset.blk||'')};body()}};
      const on=$('#cmp-sh .on');if(on&&window.innerWidth<700)on.scrollIntoView({block:'nearest',inline:'center'});
    };
    return draw();
  }
  return {page};
})();
