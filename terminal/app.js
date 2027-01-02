(function(){
const T=window.TL,$=s=>document.querySelector(s),view=$('#view');
const D={};            // loaded tables
const cache={};
const DEF={rf:7.2,erp:6,g:6.5};
let A=Object.assign({},DEF);
try{const s=JSON.parse(localStorage.getItem('tl_assump')||'null');if(s&&s.rf!=null)A=s}catch(e){}
// market-cap class, thresholds in ₹ crore
const CAP_LARGE=105000,CAP_MID=35000;
const BRC=()=>(getComputedStyle(document.documentElement).getPropertyValue('--brand')||'#1877f2').trim();
const capOf=mc=>mc==null||!isFinite(mc)?'':mc>=CAP_LARGE?'Large cap':mc>=CAP_MID?'Mid cap':'Small cap';
function saveA(){try{localStorage.setItem('tl_assump',JSON.stringify(A))}catch(e){}}
// Many small data files are stored together, one combined file per stock (scripts/pack.py). Path of a small file -> [combined file, key, name of the entry]
const PACK={stock:['metrics','ratios','risk','dcf','fin','realty','quant','delivery'],co:['statements','nsefin','nsefin_h','nsefin_x','nsefin_a','shareholding','holders']};
const PACKDIR={};Object.keys(PACK).forEach(g=>PACK[g].forEach(d=>PACKDIR[d]=g));
function packPath(p){
  let m=/^data\/mf\/(roll|news)\/(\d+)\.json$/.exec(p);if(m)return [`data/mf/${m[1]}p/${m[2].slice(-2).padStart(2,'0')}.json`,m[1],m[2]];
  m=/^data\/quant\/intraday\/(.+)\.json$/.exec(p);if(m)return [`data/bars/${m[1]}.json`,'intraday'];
  m=/^data\/orderflow\/(.+?)(\.tf)?\.json$/.exec(p);if(m)return [`data/bars/${m[1]}.json`,m[2]?'orderflow_tf':'orderflow'];
  m=/^data\/([a-z_]+)\/([A-Z0-9][^/]*)\.json$/.exec(p);if(!m||!PACKDIR[m[1]])return null;
  return [`data/${PACKDIR[m[1]]}/${m[1].startsWith('nsefin')?m[2].replace(/_/g,'&'):m[2]}.json`,m[1]];
}
const dayMon=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const inflight={};
async function get(path,type){
  const pk=cache[path]===undefined?packPath(path):null;
  if(pk){const j=await (inflight[pk[0]]||(inflight[pk[0]]=get(pk[0],'json').finally(()=>{delete inflight[pk[0]]})));
    let v=j?j[pk[1]]:null;if(v&&pk[2])v=v[pk[2]];if(cache[path]===undefined)cache[path]=v==null?null:v}
  if(cache[path]===undefined){
    try{const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw 0;
      cache[path]=type==='json'?await r.json():await r.text()}catch(e){cache[path]=null}
  }
  if(path==='data/peers.json'&&cache[path])try{liveAdjPeers(cache[path])}catch(e){}
  return cache[path];
}
async function table(p){const t=await get(p);return t?T.parseCSV(t):[]}
const cls=v=>v==null?'':v>0?'pos':v<0?'neg':'';
// mail links: phones open the mail app; computers often have no mail app set up, so open Gmail in a new tab instead
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href^="mailto:"]');if(!a)return;
  if(/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))return;
  e.preventDefault();const u=new URL(a.getAttribute('href'));const to=decodeURIComponent(u.pathname),su=u.searchParams.get('subject')||'';
  window.open('https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(to)+(su?'&su='+encodeURIComponent(su):''),'_blank','noopener')});
const esc=s=>String(s==null?'':s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

// ---------- charts ----------
function lineChart(cv,series,opt={}){
  const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;
  const ctx=cv.getContext('2d');ctx.scale(dpr,dpr);
  const css=getComputedStyle(document.documentElement);
  const brand=(css.getPropertyValue('--brand')||'#1877f2').trim();const col=[brand,'#2f6fdb','#e08a00','#9b59d0'];
  const L=48,R=8,Tp=8,B=20;
  const n=Math.max(...series.map(s=>s.y.length));
  let all=[].concat(...series.map(s=>s.y.filter(v=>v!=null)));
  let lo=Math.min(...all),hi=Math.max(...all);if(opt.zero){lo=Math.min(lo,0)}if(lo===hi){lo-=1;hi+=1}
  const pad=(hi-lo)*0.05;lo-=pad;hi+=pad;
  const X=i=>L+(w-L-R)*i/Math.max(1,n-1),Y=v=>Tp+(h-Tp-B)*(1-(v-lo)/(hi-lo));
  function draw(hov){
    ctx.clearRect(0,0,w,h);ctx.font='11px system-ui';ctx.fillStyle='#8b94a3';ctx.strokeStyle='rgba(139,148,163,.25)';
    for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4,y=Y(v);ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillText(T.fmt(v,opt.dec??0),2,y+4)}
    const xs=series[0].x||[];[0,.5,1].forEach(f=>{const i=Math.round((n-1)*f);if(xs[i])ctx.fillText(xs[i],Math.min(X(i),w-66),h-5)});
    series.forEach((s,si)=>{ctx.strokeStyle=s.color||col[si%4];ctx.lineWidth=1.5;ctx.beginPath();let st=false;
      s.y.forEach((v,i)=>{if(v==null)return;const x=X(i),y=Y(v);st?ctx.lineTo(x,y):ctx.moveTo(x,y);st=true});ctx.stroke()});
    if(hov!=null){ctx.strokeStyle='#8b94a3';ctx.beginPath();ctx.moveTo(X(hov),Tp);ctx.lineTo(X(hov),h-B);ctx.stroke();
      let txt=(xs[hov]||'')+'  '+series.map(s=>(series.length>1?s.name+' ':'')+T.fmt(s.y[hov],opt.dec??0)).join('  ');
      ctx.fillStyle=brand;ctx.fillText(txt,L+4,Tp+10)}
  }
  draw();
  cv.onmousemove=e=>{const r=cv.getBoundingClientRect();const i=Math.round((e.clientX-r.left-L)/(w-L-R)*(n-1));draw(Math.min(n-1,Math.max(0,i)))};
  cv.onmouseleave=()=>draw();
}


// ---------- interactive price chart ----------
function priceChartCore(cv,rows,opt){
  const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;
  const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  const css=getComputedStyle(document.documentElement),gv=n=>css.getPropertyValue(n).trim();
  const brand=gv('--brand')||BRC(),up=gv('--g')||'#127a45',dn=gv('--r')||'#c62828',mut=gv('--m')||'#667085',grid='rgba(139,148,163,.22)',panel=gv('--p')||'#fff',txt=gv('--t')||'#18202b';
  const n=rows.length;if(!n){ctx.clearRect(0,0,w,h);return}
  const OVS=(opt.ovls||(opt.ovl?[opt.ovl]:[])).filter(Boolean),L=54,R=OVS.length?6+52*OVS.length:12,Tp=12,B=22,VH=opt.volume?Math.min(64,h*.2):0,PH=h-Tp-B-VH-(VH?8:0);
  let lo=Infinity,hi=-Infinity;
  rows.forEach((r,i)=>{const a=opt.mode==='candle'?[r.l??r.c,r.h??r.c]:[r.c];a.forEach(v=>{if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v)}});
    (opt.smas||[]).forEach(s=>{const v=s.y[i];if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v)}})});
  if(lo===hi){lo-=1;hi+=1}const pad=(hi-lo)*.06;lo-=pad;hi+=pad;
  OVS.forEach(OV=>{let lo2=Infinity,hi2=-Infinity;OV.y.forEach(v=>{if(v!=null){lo2=Math.min(lo2,v);hi2=Math.max(hi2,v)}});if(!isFinite(lo2)){lo2=0;hi2=1}if(lo2===hi2){lo2-=1;hi2+=1}if(OV.bars){const g=hi2-lo2;lo2=Math.max(0,lo2-Math.max(g*.6,hi2*.08));hi2+=Math.max(g*.12,hi2*.02)}else{const p2=(hi2-lo2)*.12;lo2-=p2;hi2+=p2}OV.lo2=lo2;OV.hi2=hi2;OV.Y2=v=>Tp+PH*(1-(v-OV.lo2)/(OV.hi2-OV.lo2))});
  const X=i=>L+(w-L-R)*(i+.5)/n,Y=v=>Tp+PH*(1-(v-lo)/(hi-lo));
  cv._map={X,Y,L,R,Tp,PH,w,h,n,lo,hi};
  const vmax=Math.max(...rows.map(r=>r.v||0),1);
  let iMax=0,iMin=0;rows.forEach((r,i)=>{if(r.c>rows[iMax].c)iMax=i;if(r.c<rows[iMin].c)iMin=i});
  function draw(hov,prog){
    ctx.clearRect(0,0,w,h);ctx.font='11px system-ui,sans-serif';
    ctx.strokeStyle=grid;ctx.fillStyle=mut;ctx.lineWidth=1;
    for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4,y=Math.round(Y(v))+.5;ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillText(T.fmt(v,0),4,y+4)}
    [0,.5,1].forEach(f=>{const i=Math.round((n-1)*f);const t=rows[i].d;ctx.fillText(t,Math.max(L,Math.min(X(i)-28,w-R-62)),h-6)});
    // volume
    if(VH){const bw=Math.max(1,(w-L-R)/n*.7);rows.forEach((r,i)=>{if(!r.v)return;const bh=VH*r.v/vmax,prev=i?rows[i-1].c:r.c;ctx.globalAlpha=.35;ctx.fillStyle=r.c>=prev?up:dn;ctx.fillRect(X(i)-bw/2,h-B-bh,bw,bh)});ctx.globalAlpha=1}
    ctx.save();ctx.beginPath();ctx.rect(0,0,L+(w-L)*prog,h);ctx.clip();
    if(opt.mode==='candle'){const bw=Math.max(1,Math.min(14,(w-L-R)/n*.7));
      rows.forEach((r,i)=>{if(r.o==null||r.h==null||r.l==null)return;const col=r.c>=r.o?up:dn;ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(X(i),Y(r.h));ctx.lineTo(X(i),Y(r.l));ctx.stroke();
        const y1=Y(Math.max(r.o,r.c)),y2=Y(Math.min(r.o,r.c));ctx.fillRect(X(i)-bw/2,y1,bw,Math.max(1,y2-y1))})}
    else{
      if(opt.mode==='area'){const g=ctx.createLinearGradient(0,Tp,0,Tp+PH);g.addColorStop(0,brand+'55');g.addColorStop(1,brand+'00');
        ctx.beginPath();rows.forEach((r,i)=>i?ctx.lineTo(X(i),Y(r.c)):ctx.moveTo(X(i),Y(r.c)));ctx.lineTo(X(n-1),Tp+PH);ctx.lineTo(X(0),Tp+PH);ctx.closePath();ctx.fillStyle=g;ctx.fill()}
      ctx.strokeStyle=brand;ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();rows.forEach((r,i)=>i?ctx.lineTo(X(i),Y(r.c)):ctx.moveTo(X(i),Y(r.c)));ctx.stroke()}
    (opt.smas||[]).forEach(sm=>{ctx.strokeStyle=sm.color;ctx.lineWidth=1.3;ctx.beginPath();let st=false;sm.y.forEach((v,i)=>{if(v==null)return;st?ctx.lineTo(X(i),Y(v)):ctx.moveTo(X(i),Y(v));st=true});ctx.stroke()});
    OVS.forEach(OV=>{const Y2=OV.Y2;
    if(OV.bars){const bot=Tp+PH,runs=[];let i=0;
      // trailing-12-month EPS only changes when a new result is out, so draw it as a step line: flat between results, a jump at each one, a dot and the value at every jump
      while(i<n){const v=OV.y[i];if(v==null){i++;continue}let j=i;while(j+1<n&&OV.y[j+1]===v)j++;runs.push([i,j,v]);i=j+1}
      if(runs.length){
        ctx.save();ctx.beginPath();runs.forEach((r,k)=>{const x0=X(r[0]),x1=X(r[1]),y=Y2(r[2]);if(!k)ctx.moveTo(x0,bot);ctx.lineTo(x0,y);ctx.lineTo(x1,y)});
        ctx.lineTo(X(runs[runs.length-1][1]),bot);ctx.closePath();ctx.fillStyle=OV.color;ctx.globalAlpha=.10;ctx.fill();ctx.restore();
        ctx.strokeStyle=OV.color;ctx.lineWidth=2.6;ctx.lineJoin='round';ctx.beginPath();
        runs.forEach((r,k)=>{const x0=X(r[0]),x1=X(r[1]),y=Y2(r[2]);if(!k)ctx.moveTo(x0,y);else ctx.lineTo(x0,y);ctx.lineTo(x1,y)});ctx.stroke();
        ctx.font='bold 11px system-ui,sans-serif';ctx.textAlign='left';
        runs.forEach((r,k)=>{const x0=X(r[0]),y=Y2(r[2]);ctx.fillStyle=OV.color;ctx.beginPath();ctx.arc(x0,y,3.6,0,7);ctx.fill();
          const nx=k+1<runs.length?X(runs[k+1][0]):X(r[1])+60;if(nx-x0>46||k===runs.length-1){ctx.fillStyle=OV.color;ctx.fillText('₹'+T.fmt(r[2],Math.abs(r[2])<10?2:1),Math.min(x0+6,w-R-44),Math.max(Tp+10,y-8))}})}}
    else if(OV){ctx.strokeStyle=OV.color;ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();let st=false;
      OV.y.forEach((v,i)=>{if(v==null){st=false;return}if(!st){ctx.moveTo(X(i),Y2(v));st=true}else ctx.lineTo(X(i),Y2(v))});ctx.stroke();
      if(OV.median!=null){ctx.setLineDash([5,4]);ctx.strokeStyle='#8b94a3';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,Y2(OV.median));ctx.lineTo(w-R,Y2(OV.median));ctx.stroke();ctx.setLineDash([])}}});
    ctx.restore();
    OVS.forEach((OV,oj)=>{const ax=w-4-52*(OVS.length-1-oj),lo2=OV.lo2,hi2=OV.hi2;ctx.fillStyle=OV.color;ctx.font='11px system-ui,sans-serif';ctx.textAlign='right';for(let k=0;k<=4;k++){const v=lo2+(hi2-lo2)*k/4;ctx.fillText(T.fmt(v,Math.abs(hi2-lo2)<2?2:Math.abs(hi2-lo2)<20?1:0)+(OV.bars?'':'x'),ax,Math.round(OV.Y2(v))+4)}ctx.textAlign='left'});
    if(opt.after)opt.after(ctx,cv._map);
    // high / low markers
    if(prog>=1){ctx.fillStyle=mut;ctx.font='11px system-ui,sans-serif';
      [[iMax,'High '],[iMin,'Low ']].forEach(([i,t])=>{const lbl=t+T.fmt(rows[i].c,0),tw=ctx.measureText(lbl).width;
        ctx.fillText(lbl,Math.max(L,Math.min(X(i)-tw/2,w-R-tw)),Y(rows[i].c)+(t==='High '?-7:15));
        ctx.beginPath();ctx.arc(X(i),Y(rows[i].c),3,0,7);ctx.fillStyle=t==='High '?up:dn;ctx.fill();ctx.fillStyle=mut})}
    if(hov!=null&&prog>=1){const r=rows[hov],x=X(hov);
      ctx.strokeStyle=mut;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(x,Tp);ctx.lineTo(x,h-B);ctx.stroke();ctx.setLineDash([]);
      ctx.beginPath();ctx.arc(x,Y(r.c),4.5,0,7);ctx.fillStyle=panel;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=brand;ctx.stroke();
      const prev=hov?rows[hov-1].c:r.c,ch=(r.c/prev-1)*100;
      const lines=[r.d,(r.o!=null&&opt.mode==='candle'?`O ${T.fmt(r.o,1)}  H ${T.fmt(r.h,1)}  L ${T.fmt(r.l,1)}  `:'')+`C ${T.fmt(r.c,1)}`,`${ch>=0?'+':''}${T.fmt(ch,2)}% day`+(r.v?`  Vol ${T.fmt(r.v/1e5,1)}L`:'')];
      const ovl=[];OVS.forEach(OV=>{const ev=OV.y[hov];if(ev==null)return;ovl.push([OV.color,OV.bars?`${OV.label} ₹${T.fmt(ev,2)}`:`${OV.label} ${T.fmt(ev,1)}x`+(OV.median!=null?`  ·  median ${T.fmt(OV.median,1)}x`:'')])});ovl.forEach(o=>lines.push(o[1]));
      ctx.font='12px system-ui,sans-serif';const bw=Math.max(...lines.map(t=>ctx.measureText(t).width))+20,bh=60+Math.max(0,lines.length-3)*18+(lines.length>3?3:0);
      let bx=x+14;if(bx+bw>w-R)bx=x-14-bw;const by=Tp+4;
      ctx.fillStyle=panel;ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect?ctx.roundRect(bx,by,bw,bh,8):ctx.rect(bx,by,bw,bh);ctx.fill();ctx.stroke();
      ctx.fillStyle=txt;ctx.font='bold 12px system-ui,sans-serif';ctx.fillText(lines[0],bx+10,by+18);
      ctx.font='12px system-ui,sans-serif';ctx.fillText(lines[1],bx+10,by+35);ctx.fillStyle=ch>=0?up:dn;ctx.fillText(lines[2],bx+10,by+51);ctx.font='bold 12px system-ui,sans-serif';ovl.forEach((o,k)=>{ctx.fillStyle=o[0];ctx.fillText(o[1],bx+10,by+69+18*k)})}
  }
  let prog=opt.animate===false?1:0,hov=null;
  const reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce)prog=1;
  const t0=performance.now(),DUR=650;
  if(prog===1)draw(null,1);
  else (function step(t){prog=Math.min(1,(t-t0)/DUR);const e=1-Math.pow(1-prog,3);draw(hov,prog>=1?1:e);if(prog<1&&cv.isConnected)requestAnimationFrame(step)})(t0);
  const at=e=>{const r=cv.getBoundingClientRect(),x=(e.touches?e.touches[0].clientX:e.clientX)-r.left;hov=Math.min(n-1,Math.max(0,Math.round((x-L)/(w-L-R)*n-.5)));if(prog>=1)draw(hov,1)};
  cv.onpointermove=at;cv.onpointerdown=at;cv.onpointerleave=()=>{hov=null;draw(null,1)};
}

// TradingView-style price chart: right price axis (linear or log), time axis, crosshair with axis tags, last-price tag, OHLC legend, volume pane and indicator panes (RSI, MACD).
function tvCore(cv,rows,opt){
  const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;
  const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  const css=getComputedStyle(document.documentElement),gv=n=>css.getPropertyValue(n).trim();
  const up='#089981',dn='#f23645',mut=gv('--m')||'#667085',grid='rgba(120,130,150,.13)',panel=gv('--p')||'#fff',txt=gv('--t')||'#18202b',brand=gv('--brand')||BRC();
  const n=rows.length;if(!n){ctx.clearRect(0,0,w,h);return}
  const pad=Math.max(0,opt.pad|0),nn=n+pad;   // empty slots to the right of the latest bar, so the chart can be moved ahead of today like TradingView
  const OVS=(opt.ovls||[]).filter(Boolean),SUBS=opt.subs||[],BANDS=opt.bands||[],CM=['candle','hollow','bars'].includes(opt.mode);
  const L=OVS.length?8+50*OVS.length:8,R=70,Tp=48,B=24,bot=h-B,VH=opt.volume?Math.round((h-Tp-B)*.16):0,SH=SUBS.length?Math.max(84,Math.round((h-Tp-B)*.17)):0,PH=h-Tp-B-VH-(VH?6:0)-SUBS.length*(SH+6);
  let lo=Infinity,hi=-Infinity;
  const take=v=>{if(v!=null&&isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}};
  rows.forEach((r,i)=>{if(CM){take(r.l??r.c);take(r.h??r.c)}else take(r.c);(opt.smas||[]).forEach(s=>take(s.y[i]));BANDS.forEach(b=>{take(b.up[i]);take(b.lo[i])})});
  if(lo===hi){lo-=1;hi+=1}
  const LG=!!opt.log&&lo>0;
  if(opt.yr&&(!LG||opt.yr[0]>0)){lo=opt.yr[0];hi=opt.yr[1]}
  else if(LG){const a=Math.log(lo),b=Math.log(hi),p=(b-a)*.06;lo=Math.exp(a-p);hi=Math.exp(b+p)}
  else{const pad=(hi-lo)*.06;lo-=pad;hi+=pad}
  const fy=LG?Math.log:(v=>v),f0=fy(lo),f1=fy(hi);
  const X=i=>L+(w-L-R)*(i+.5)/nn,Y=v=>Tp+PH*(1-(fy(v)-f0)/(f1-f0)),inv=y=>{const z=f0+(1-(y-Tp)/PH)*(f1-f0);return LG?Math.exp(z):z},pw=(w-L-R)/nn;
  // indicator panes
  const SR=SUBS.map((sb,k)=>{const y0=Tp+PH+(VH?VH+6:0)+6+k*(SH+6);let a=Infinity,b=-Infinity;const tk=v=>{if(v!=null&&isFinite(v)){a=Math.min(a,v);b=Math.max(b,v)}};
    sb.lines.forEach(l=>l.y.forEach(tk));if(sb.hist)sb.hist.y.forEach(tk);
    if(sb.fixed){a=sb.fixed[0];b=sb.fixed[1]}else{if(!isFinite(a)){a=0;b=1}if(sb.zero){const m=Math.max(Math.abs(a),Math.abs(b))||1;a=-m;b=m}const p=(b-a)*.12||1;a-=p;b+=p}
    return{sb,y0,hh:SH,lo:a,hi:b}});
  cv._map={X,Y,inv,L,R,Tp,PH,w,h,n:nn,lo,hi,B,VH,bot,log:LG};
  const nice=(a,b,cnt)=>{const raw=(b-a)/Math.max(1,cnt),p=Math.pow(10,Math.floor(Math.log10(raw))),f=raw/p,s=(f<1.5?1:f<3?2:f<3.5?2.5:f<7?5:10)*p,out=[];for(let k=Math.ceil(a/s);k*s<=b;k++)out.push(+(k*s).toFixed(8));return{out,s}};
  const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  // price ticks
  let pticks,dec0=0;
  if(LG){const c=[];for(let k=Math.floor(Math.log10(lo))-1;k<=Math.ceil(Math.log10(hi));k++)for(const m of [1,1.5,2,2.5,3,4,5,6,7,8,9]){const v=m*Math.pow(10,k);if(v>=lo&&v<=hi)c.push(v)}
    pticks=[];let ly=null;c.slice().reverse().forEach(v=>{const y=Y(v);if(ly==null||y-ly>=40){pticks.push(v);ly=y}})}
  else{const pt=nice(lo,hi,Math.max(3,Math.round(PH/62)));pticks=pt.out;dec0=pt.s>=1?0:pt.s>=.1?1:2}
  const tdec=v=>LG?(v>=100?0:v>=10?1:2):dec0;
  // time ticks (label unit follows the zoom level)
  const RX=rows.slice();   // rows plus projected dates for the empty slots (weekdays for daily bars, weeks for W, months for M)
  if(pad){const d=new Date(rows[n-1].d+'T00:00:00'),p2=v=>String(v).padStart(2,'0');for(let k=0;k<pad;k++){if(!opt.bpm){do d.setDate(d.getDate()+1);while(d.getDay()%6===0)}else if(opt.bpm<=1.5)d.setMonth(d.getMonth()+1);else d.setDate(d.getDate()+7);RX.push({d:d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())})}}
  const ticks=[],bpm=opt.bpm||21;
  (function(){const mp=pw*bpm;let step=0;for(const st of [1,2,3,6,12,24,60,120]){if(mp*st>=78){step=st;break}}
    if(!opt.bpm&&pw*5>=64&&(!step||mp>=300)){let last=-9;RX.forEach((r,i)=>{const d=new Date(r.d+'T00:00:00');if((d.getDay()===1||i===0)&&X(i)-last>=60){ticks.push({i,t:`${d.getDate()} ${MON[d.getMonth()]}`,big:d.getDate()<=7});last=X(i)}});return}
    if(!step)step=120;let prev=-1;
    RX.forEach((r,i)=>{const y=+r.d.slice(0,4),m=+r.d.slice(5,7)-1,k=y*12+m;if(k===prev)return;prev=k;if(m%step!==0&&!(step>12&&m===0&&y%(step/12)===0))return;if(step>=12&&m!==0)return;ticks.push({i,t:m===0?String(y):MON[m],big:m===0})})})();
  {const Y1=ticks.filter(k=>/^\d{4}$/.test(k.t));      // decades on screen: every 2nd, 5th or 10th year, so the labels never run into each other
    if(Y1.length===ticks.length&&Y1.length>2){const gap=(X(Y1[Y1.length-1].i)-X(Y1[0].i))/(+Y1[Y1.length-1].t-+Y1[0].t||1),ev=[1,2,5,10,20].find(q=>gap*q>=40)||20;if(ev>1){const keep=ticks.filter(k=>+k.t%ev===0);if(keep.length)ticks.splice(0,ticks.length,...keep)}}}
  const fmtV=(v,d)=>T.fmt(v,d);
  function draw(hov,my){
    ctx.clearRect(0,0,w,h);ctx.textBaseline='alphabetic';
    ctx.font='12px system-ui,sans-serif';ctx.lineWidth=1;
    pticks.forEach(v=>{const y=Math.round(Y(v))+.5;ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillStyle=mut;ctx.textAlign='left';ctx.fillText(fmtV(v,tdec(v)),w-R+8,y+4)});
    ticks.forEach(k=>{const x=Math.round(X(k.i))+.5;ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(x,Tp);ctx.lineTo(x,bot);ctx.stroke();ctx.fillStyle=k.big?txt:mut;ctx.font=(k.big?'bold ':'')+'12px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText(k.t,x,h-7)});
    ctx.textAlign='left';ctx.font='12px system-ui,sans-serif';
    ctx.strokeStyle='rgba(139,148,163,.45)';ctx.beginPath();ctx.moveTo(L,bot+.5);ctx.lineTo(w-R,bot+.5);ctx.moveTo(w-R+.5,Tp);ctx.lineTo(w-R+.5,bot);ctx.stroke();
    if(VH){const vmax=Math.max(...rows.map(r=>r.v||0),1),bw=Math.max(1,pw*.7),vb=Tp+PH+6+VH;rows.forEach((r,i)=>{if(!r.v)return;const bh=VH*r.v/vmax,prev=i?rows[i-1].c:r.c;ctx.globalAlpha=.45;ctx.fillStyle=r.c>=prev?up:dn;ctx.fillRect(X(i)-bw/2,vb-bh,bw,bh)});ctx.globalAlpha=1}
    ctx.save();ctx.beginPath();ctx.rect(L,Tp-2,w-L-R,PH+4);ctx.clip();
    BANDS.forEach(b=>{ctx.beginPath();let st=false;b.up.forEach((v,i)=>{if(v==null)return;st?ctx.lineTo(X(i),Y(v)):ctx.moveTo(X(i),Y(v));st=true});for(let i=b.lo.length-1;i>=0;i--){const v=b.lo[i];if(v!=null)ctx.lineTo(X(i),Y(v))}ctx.closePath();ctx.globalAlpha=.07;ctx.fillStyle=b.color;ctx.fill();ctx.globalAlpha=1});
    if(CM){let bw=Math.max(1,Math.min(20,Math.floor(pw*.74)));if(bw>2&&bw%2===0)bw-=1;
      rows.forEach((r,i)=>{if(r.o==null||r.h==null||r.l==null)return;const isUp=r.c>=r.o,col=isUp?up:dn,cx=Math.round(X(i)),x=cx+.5,bx=cx-(bw>>1);ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1;
        if(opt.mode==='bars'){const tk=Math.max(2,bw>>1);ctx.beginPath();ctx.moveTo(x,Math.round(Y(r.h)));ctx.lineTo(x,Math.round(Y(r.l)));ctx.moveTo(x-tk,Math.round(Y(r.o))+.5);ctx.lineTo(x,Math.round(Y(r.o))+.5);ctx.moveTo(x,Math.round(Y(r.c))+.5);ctx.lineTo(x+tk,Math.round(Y(r.c))+.5);ctx.stroke();return}
        ctx.beginPath();ctx.moveTo(x,Math.round(Y(r.h)));ctx.lineTo(x,Math.round(Y(r.l)));ctx.stroke();const y1=Math.round(Y(Math.max(r.o,r.c))),y2=Math.round(Y(Math.min(r.o,r.c))),bh=Math.max(1,y2-y1);
        if(opt.mode==='hollow'&&isUp&&bw>3){ctx.fillStyle=panel;ctx.fillRect(bx,y1,bw,bh);ctx.strokeRect(bx+.5,y1+.5,bw-1,Math.max(0,bh-1))}
        else ctx.fillRect(bx,y1,bw,bh)})}
    else{
      if(opt.mode==='area'){const g=ctx.createLinearGradient(0,Tp,0,Tp+PH);g.addColorStop(0,brand+'55');g.addColorStop(1,brand+'00');ctx.beginPath();rows.forEach((r,i)=>i?ctx.lineTo(X(i),Y(r.c)):ctx.moveTo(X(i),Y(r.c)));ctx.lineTo(X(n-1),Tp+PH);ctx.lineTo(X(0),Tp+PH);ctx.closePath();ctx.fillStyle=g;ctx.fill()}
      ctx.strokeStyle=brand;ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();rows.forEach((r,i)=>i?ctx.lineTo(X(i),Y(r.c)):ctx.moveTo(X(i),Y(r.c)));ctx.stroke()}
    (opt.smas||[]).forEach(sm=>{ctx.strokeStyle=sm.color;ctx.lineWidth=1.4;ctx.beginPath();let st=false;sm.y.forEach((v,i)=>{if(v==null)return;st?ctx.lineTo(X(i),Y(v)):ctx.moveTo(X(i),Y(v));st=true});ctx.stroke()});
    OVS.forEach((OV,oj)=>{let lo2=Infinity,hi2=-Infinity;OV.y.forEach(v=>{if(v!=null){lo2=Math.min(lo2,v);hi2=Math.max(hi2,v)}});if(!isFinite(lo2)){lo2=0;hi2=1}if(lo2===hi2){lo2-=1;hi2+=1}
      if(OV.bars){const g=hi2-lo2;lo2=Math.max(0,lo2-Math.max(g*.6,hi2*.08));hi2+=Math.max(g*.12,hi2*.02)}else{const p2=(hi2-lo2)*.12;lo2-=p2;hi2+=p2}if(OV.fixed){lo2=OV.fixed[0];hi2=OV.fixed[1]}OV.lo2=lo2;OV.hi2=hi2;
      const Y2=v=>Tp+PH*(1-(v-lo2)/(hi2-lo2));
      if(OV.bars){const bt=Tp+PH,runs=[];let i=0;while(i<n){const v=OV.y[i];if(v==null){i++;continue}let j=i;while(j+1<n&&OV.y[j+1]===v)j++;runs.push([i,j,v]);i=j+1}
        if(runs.length){ctx.save();ctx.beginPath();runs.forEach((r,k)=>{const x0=X(r[0]),x1=X(r[1]),y=Y2(r[2]);if(!k)ctx.moveTo(x0,bt);ctx.lineTo(x0,y);ctx.lineTo(x1,y)});ctx.lineTo(X(runs[runs.length-1][1]),bt);ctx.closePath();ctx.fillStyle=OV.color;ctx.globalAlpha=.10;ctx.fill();ctx.restore();
          ctx.strokeStyle=OV.color;ctx.lineWidth=2.4;ctx.lineJoin='round';ctx.beginPath();runs.forEach((r,k)=>{const x0=X(r[0]),x1=X(r[1]),y=Y2(r[2]);if(!k)ctx.moveTo(x0,y);else ctx.lineTo(x0,y);ctx.lineTo(x1,y)});ctx.stroke();
          ctx.font='bold 12px system-ui,sans-serif';runs.forEach((r,k)=>{const x0=X(r[0]),y=Y2(r[2]);ctx.fillStyle=OV.color;ctx.beginPath();ctx.arc(x0,y,3.4,0,7);ctx.fill();const nx=k+1<runs.length?X(runs[k+1][0]):X(r[1])+60;if(nx-x0>46||k===runs.length-1)ctx.fillText('₹'+T.fmt(r[2],Math.abs(r[2])<10?2:1),Math.min(x0+6,w-R-44),Math.max(Tp+10,y-8))})}}
      else{ctx.strokeStyle=OV.color;ctx.lineWidth=1.8;ctx.lineJoin='round';ctx.beginPath();let st=false;OV.y.forEach((v,i)=>{if(v==null){st=false;return}if(!st){ctx.moveTo(X(i),Y2(v));st=true}else ctx.lineTo(X(i),Y2(v))});ctx.stroke();
        if(OV.median!=null){ctx.setLineDash([5,4]);ctx.strokeStyle='#8b94a3';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,Y2(OV.median));ctx.lineTo(w-R,Y2(OV.median));ctx.stroke();ctx.setLineDash([])}}});
    const last=rows[n-1],lprev=n>1?rows[n-2].c:last.c,lcol=last.c>=lprev?up:dn,ly=Y(last.c);
    if(opt.isLast!==false&&ly>=Tp&&ly<=Tp+PH){ctx.strokeStyle=lcol;ctx.setLineDash([2,3]);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,Math.round(ly)+.5);ctx.lineTo(w-R,Math.round(ly)+.5);ctx.stroke();ctx.setLineDash([])}
    if(opt.after)opt.after(ctx,cv._map);
    ctx.restore();
    // indicator panes
    SR.forEach(q=>{const sb=q.sb,y0=q.y0,hh=q.hh,Y3=v=>y0+hh*(1-(v-q.lo)/(q.hi-q.lo));
      ctx.strokeStyle='rgba(139,148,163,.45)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,y0-3+.5);ctx.lineTo(w-R,y0-3+.5);ctx.stroke();
      ctx.save();ctx.beginPath();ctx.rect(L,y0,w-L-R,hh);ctx.clip();
      (sb.levels||[]).forEach(lv=>{const y=Math.round(Y3(lv))+.5;ctx.setLineDash([3,3]);ctx.strokeStyle='rgba(139,148,163,.55)';ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.setLineDash([])});
      if(sb.zero){const y=Math.round(Y3(0))+.5;ctx.strokeStyle='rgba(139,148,163,.4)';ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke()}
      if(sb.hist){const bw=Math.max(1,pw*.7),y0z=Y3(0);sb.hist.y.forEach((v,i)=>{if(v==null)return;const yv=Y3(v);ctx.globalAlpha=.6;ctx.fillStyle=v>=0?up:dn;ctx.fillRect(X(i)-bw/2,Math.min(y0z,yv),bw,Math.max(1,Math.abs(yv-y0z)));ctx.globalAlpha=1})}
      sb.lines.forEach(l=>{ctx.strokeStyle=l.color;ctx.lineWidth=1.5;ctx.lineJoin='round';ctx.beginPath();let st=false;l.y.forEach((v,i)=>{if(v==null)return;st?ctx.lineTo(X(i),Y3(v)):ctx.moveTo(X(i),Y3(v));st=true});ctx.stroke()});
      ctx.restore();
      ctx.fillStyle=mut;ctx.font='12px system-ui,sans-serif';ctx.textAlign='left';
      (sb.levels&&sb.levels.length?sb.levels:[q.lo+(q.hi-q.lo)*.2,(q.lo+q.hi)/2,q.hi-(q.hi-q.lo)*.2]).forEach(v=>ctx.fillText(fmtV(v,sb.levels?0:(Math.abs(q.hi-q.lo)<2?2:1)),w-R+8,Y3(v)+4))});
    OVS.forEach((OV,oj)=>{const x=4+50*oj+46;ctx.fillStyle=OV.color;ctx.font='12px system-ui,sans-serif';ctx.textAlign='right';for(let k=0;k<=4;k++){const v=OV.lo2+(OV.hi2-OV.lo2)*k/4;ctx.fillText(T.fmt(v,Math.abs(OV.hi2-OV.lo2)<2?2:Math.abs(OV.hi2-OV.lo2)<20?1:0)+(OV.bars?'':'x'),x,Math.round(Tp+PH*(1-k/4))+4)}ctx.textAlign='left'});
    const tag=(x,y,wd,t,bg,fg)=>{ctx.fillStyle=bg;ctx.fillRect(x,y-9,wd,18);ctx.fillStyle=fg||'#fff';ctx.font='12px system-ui,sans-serif';ctx.textAlign='left';ctx.fillText(t,x+6,y+4)};
    if(opt.isLast!==false&&ly>=Tp&&ly<=Tp+PH)tag(w-R+1,Math.round(ly),R-2,T.fmt(last.c,last.c<100?2:1),lcol);
    if(hov!=null&&my!=null&&my>=Tp&&my<=bot){const x=Math.round(X(hov))+.5;ctx.strokeStyle='rgba(100,110,125,.7)';ctx.setLineDash([4,3]);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,Tp);ctx.lineTo(x,bot);ctx.moveTo(L,Math.round(my)+.5);ctx.lineTo(w-R,Math.round(my)+.5);ctx.stroke();ctx.setLineDash([]);
      if(my<=Tp+PH){const pv=inv(my);tag(w-R+1,Math.round(my),R-2,T.fmt(pv,pv<100?2:1),'#131722')}
      else{const q=SR.find(q=>my>=q.y0&&my<=q.y0+q.hh);if(q){const v=q.lo+(q.hi-q.lo)*(1-(my-q.y0)/q.hh);tag(w-R+1,Math.round(my),R-2,T.fmt(v,Math.abs(q.hi-q.lo)<2?2:1),'#131722')}}
      const dx=new Date(RX[hov].d+'T00:00:00'),dl=dx.toLocaleDateString('en-IN',{weekday:'short',day:'2-digit',month:'short',year:'numeric'}),tw=ctx.measureText(dl).width+14;tag(Math.max(L,Math.min(x-tw/2,w-R-tw)),h-B+11,tw,dl,'#131722')}
    const hi_=hov!=null?Math.min(n-1,hov):n-1,r=rows[hi_],pv=hi_>0?rows[hi_-1].c:r.c,chg=r.c-pv,pc=pv?chg/pv*100:0,col=chg>=0?up:dn;
    ctx.textAlign='left';ctx.font='bold 13px system-ui,sans-serif';ctx.fillStyle=txt;let x=L+6;const nm=(opt.name||'')+'  ';ctx.fillText(nm,x,17);x+=ctx.measureText(nm).width;ctx.font='12px system-ui,sans-serif';
    const parts=CM&&r.o!=null?[['O',r.o],['H',r.h],['L',r.l],['C',r.c]]:[['C',r.c]];
    parts.forEach(([k,v])=>{ctx.fillStyle=mut;ctx.fillText(k,x,17);x+=ctx.measureText(k).width+3;ctx.fillStyle=col;const t=T.fmt(v,1)+'  ';ctx.fillText(t,x,17);x+=ctx.measureText(t).width});
    const ct=`${chg>=0?'+':''}${T.fmt(chg,1)} (${chg>=0?'+':''}${T.fmt(pc,2)}%)  `;ctx.fillStyle=col;ctx.fillText(ct,x,17);x+=ctx.measureText(ct).width;
    if(r.v){ctx.fillStyle=mut;ctx.fillText('Vol '+(r.v>=1e7?T.fmt(r.v/1e7,2)+'Cr':T.fmt(r.v/1e5,2)+'L'),x,17)}
    let x2=L+6;ctx.font='12px system-ui,sans-serif';
    (opt.smas||[]).forEach(sm=>{const v=sm.y[hi_];if(v==null||sm.nolegend)return;const t=`${sm.label||'MA'} ${T.fmt(v,1)}`;ctx.fillStyle=sm.color;ctx.fillText(t,x2,35);x2+=ctx.measureText(t).width+14});
    OVS.forEach(OV=>{const v=OV.y[hi_];if(v==null)return;const t=OV.bars?`${OV.label} ₹${T.fmt(v,2)}`:`${OV.label} ${T.fmt(v,1)}x`+(OV.median!=null?` · median ${T.fmt(OV.median,1)}x`:'');ctx.fillStyle=OV.color;ctx.fillText(t,x2,35);x2+=ctx.measureText(t).width+14});
    SR.forEach(q=>{let xx=L+6;ctx.font='bold 12px system-ui,sans-serif';ctx.fillStyle=mut;ctx.fillText(q.sb.label,xx,q.y0+12);xx+=ctx.measureText(q.sb.label).width+10;ctx.font='12px system-ui,sans-serif';
      const vs=q.sb.lines.map(l=>[l.color,l.y[hi_]]);if(q.sb.hist)vs.push([up,q.sb.hist.y[hi_]]);
      vs.forEach(([c,v])=>{if(v==null)return;const t=T.fmt(v,Math.abs(q.hi-q.lo)<2?2:2);ctx.fillStyle=(q.sb.hist&&c===up&&v<0)?dn:c;ctx.fillText(t,xx,q.y0+12);xx+=ctx.measureText(t).width+10})});
  }
  let hov=null,my=null;draw(null,null);
  const at=e=>{if(cv._dragging)return;const rc=cv.getBoundingClientRect(),x=e.clientX-rc.left;my=e.clientY-rc.top;
    cv.style.cursor=(window._ptool&&window._ptool!=='cur')?'crosshair':(x>w-R?'ns-resize':(my>h-B?'ew-resize':''));
    if(x<L||x>w-R||my<Tp||my>bot){hov=null;draw(null,null);return}
    hov=Math.min(nn-1,Math.max(0,Math.round((x-L)/(w-L-R)*nn-.5)));draw(hov,my)};
  cv.onpointermove=at;cv.onpointerdown=at;cv.onpointerleave=()=>{hov=null;draw(null,null)};
}

// Price chart with zoom, pan and drawing tools (trend line, horizontal line, box, Fibonacci). Drawings are stored per stock in this browser.
const DRAW={tl:{n:2},ray:{n:2},info:{n:2},ext:{n:2},angle:{n:2},hl:{n:1},hray:{n:1},vl:{n:1},cross:{n:1},chan:{n:3},reg:{n:2},pitch:{n:3},fib:{n:2},fibx:{n:3},fibt:{n:2},rect:{n:2},measure:{n:2},text:{n:1}};
function priceChart(cv,rows,opt){
  if(!opt.interactive||rows.length<5)return priceChartCore(cv,rows,opt);
  const N=rows.length,key=rows[0].d+'|'+rows[N-1].d+'|'+N;
  let S=cv._zs;if(!S||S.key!==key)S=cv._zs={key,a:0,b:N,pts:[],cur:null,sel:null};
  S.rows=rows;S.opt=opt;
  const sk='acd_'+(opt.sym||'x');
  if(!cv._zd){try{cv._zd=JSON.parse(localStorage.getItem(sk)||'[]')}catch(e){cv._zd=[]}}
  const save=()=>{try{localStorage.setItem(sk,JSON.stringify(cv._zd))}catch(e){}};
  const day=rows.map(r=>Date.parse(r.d)/864e5),span=Math.max(1,day[N-1]-day[0]),bpd=(N-1)/span;
  const d2i=D=>{if(D<=day[0])return(D-day[0])*bpd;if(D>=day[N-1])return N-1+(D-day[N-1])*bpd;let lo=0,hi=N-1;while(hi-lo>1){const m=(lo+hi)>>1;day[m]<=D?lo=m:hi=m}return lo+(D-day[lo])/Math.max(1e-9,day[hi]-day[lo])};
  const i2d=i=>{if(i<=0)return day[0]+i/bpd;if(i>=N-1)return day[N-1]+(i-(N-1))/bpd;const k=Math.floor(i);return day[k]+(i-k)*(day[k+1]-day[k])};
  const tool=()=>window._ptool||'cur';
  const a0=Math.floor(S.a),b0=Math.min(N,Math.ceil(S.b)),padN=Math.max(0,Math.ceil(S.b)-N);
  const sl=arr=>arr?arr.slice(a0,b0):arr;
  const opt2=Object.assign({},opt,{animate:false,yr:S.yr||null,pad:padN,isLast:b0>=N,smas:(opt.smas||[]).map(m=>Object.assign({},m,{y:sl(m.y)})),ovls:(opt.ovls||[]).map(o=>Object.assign({},o,{y:sl(o.y)})),
    bands:(opt.bands||[]).map(b=>Object.assign({},b,{up:sl(b.up),lo:sl(b.lo)})),subs:(opt.subs||[]).map(sb=>Object.assign({},sb,{lines:sb.lines.map(l=>Object.assign({},l,{y:sl(l.y)})),hist:sb.hist?{y:sl(sb.hist.y)}:null})),
    after:(ctx,m)=>paint(ctx,m)});
  const FIBL=[0,.236,.382,.5,.618,.786,1],FIBX=[0,.236,.382,.5,.618,.786,1,1.272,1.618,2.618],FIBN=[0,1,2,3,5,8,13,21,34,55,89],FIBC=['#787b86','#f23645','#ff9800','#4caf50','#089981','#00bcd4','#787b86','#2962ff','#9c27b0','#e91e63'];
  const MC=(()=>{const c=document.createElement('canvas').getContext('2d');c.font='12px system-ui,sans-serif';return c})();
  const pf=v=>(opt.cur??'₹')+T.fmt(v,Math.abs(v)<100?2:1);
  // turns one stored drawing into lines, fills, labels and handles in screen coordinates (used for painting and for click detection)
  function build(d,m){
    const P0=q=>q?{x:m.X(d2i(q.x)-a0),y:m.Y(q.y)}:null,A=P0(d.p1),B=P0(d.p2),C=P0(d.p3),Lf=m.L,Rt=m.w-m.R,Tp=m.Tp,Bt=m.Tp+m.PH;
    const o={segs:[],fills:[],texts:[],pts:[A,B,C].filter(Boolean)};
    const seg=(x1,y1,x2,y2,x)=>o.segs.push(Object.assign({s:[x1,y1,x2,y2]},x||{}));
    const ext=(a,b,mode)=>{const dx=b.x-a.x,dy=b.y-a.y;if(Math.abs(dx)<1e-6)return mode==='both'?[a.x,Tp,a.x,Bt]:[a.x,a.y,a.x,dy>=0?Bt:Tp];const yAt=x=>a.y+dy*(x-a.x)/dx,xr=dx>0?Rt:Lf;return mode==='both'?[Lf,yAt(Lf),Rt,yAt(Rt)]:[a.x,a.y,xr,yAt(xr)]};
    const nfo=(p,q)=>{const ch=q.y-p.y,pc=p.y?ch/p.y*100:0;return[`${ch>=0?'+':''}${T.fmt(ch,2)} (${pc>=0?'+':''}${T.fmt(pc,2)}%)`,`${Math.abs(Math.round(d2i(q.x)-d2i(p.x)))} bars, ${Math.abs(Math.round(q.x-p.x))}d`]};
    const box=(x,y,lines,col,al)=>{const w=Math.max(...lines.map(t=>MC.measureText(t).width))+14,h=lines.length*16+8,x0=al==='c'?x-w/2:x,y0=y-h/2;o.texts.push({box:1,lines,col,bb:[x0,y0,x0+w,y0+h],w,h,x0,y0})};
    const t=d.t;
    if(t==='tl'&&B)seg(A.x,A.y,B.x,B.y);
    else if(t==='ray'&&B)seg(...ext(A,B,'r'));
    else if(t==='ext'&&B)seg(...ext(A,B,'both'));
    else if(t==='info'&&B){seg(A.x,A.y,B.x,B.y);box(B.x+10,B.y,nfo(d.p1,d.p2),d.c||'#2962ff')}
    else if(t==='angle'&&B){seg(A.x,A.y,B.x,B.y);seg(A.x,A.y,Math.max(A.x+60,B.x),A.y,{dash:1,w:1});const ang=Math.atan2(-(B.y-A.y),B.x-A.x)*180/Math.PI;box(B.x+10,B.y,[T.fmt(ang,0)+'°'],d.c||'#2962ff')}
    else if(t==='hl'){seg(Lf,A.y,Rt,A.y);o.texts.push({tag:1,t:pf(d.p1.y),x:Rt,y:A.y})}
    else if(t==='hray')seg(A.x,A.y,Rt,A.y);
    else if(t==='vl')seg(A.x,Tp,A.x,Bt);
    else if(t==='cross'){seg(Lf,A.y,Rt,A.y);seg(A.x,Tp,A.x,Bt)}
    else if(t==='chan'&&B){seg(A.x,A.y,B.x,B.y);if(C){const dx=B.x-A.x||1e-6,dy=C.y-(A.y+(B.y-A.y)*(C.x-A.x)/dx);seg(A.x,A.y+dy,B.x,B.y+dy);seg(A.x,A.y+dy/2,B.x,B.y+dy/2,{dash:1,w:1});o.fills.push({poly:[[A.x,A.y],[B.x,B.y],[B.x,B.y+dy],[A.x,A.y+dy]]})}}
    else if(t==='reg'&&B){let i1=Math.round(d2i(d.p1.x)),i2=Math.round(d2i(d.p2.x));if(i1>i2)[i1,i2]=[i2,i1];i1=Math.max(0,i1);i2=Math.min(N-1,i2);
      if(i2-i1<2)seg(A.x,A.y,B.x,B.y);else{const n=i2-i1+1;let sx=0,sy=0,sxy=0,sxx=0;for(let k=0;k<n;k++){const y=S.rows[i1+k].c;sx+=k;sy+=y;sxy+=k*y;sxx+=k*k}
        const sl=(n*sxy-sx*sy)/(n*sxx-sx*sx),ic=(sy-sl*sx)/n;let ss=0;for(let k=0;k<n;k++){const e=S.rows[i1+k].c-(ic+sl*k);ss+=e*e}const sd=Math.sqrt(ss/n),Q=(k,off)=>[m.X(i1+k-a0),m.Y(Math.max(.01,ic+sl*k+off))];
        const u0=Q(0,2*sd),u1=Q(n-1,2*sd),m0=Q(0,0),m1=Q(n-1,0),l0=Q(0,-2*sd),l1=Q(n-1,-2*sd);o.fills.push({poly:[u0,u1,l1,l0],a:.08});seg(...u0,...u1,{w:1});seg(...m0,...m1,{dash:1});seg(...l0,...l1,{w:1})}}
    else if(t==='pitch'&&B){seg(B.x,B.y,C?C.x:B.x,C?C.y:B.y,{dash:1,w:1});seg(A.x,A.y,B.x,B.y,{dash:1,w:1});
      if(C){const mid={x:(B.x+C.x)/2,y:(B.y+C.y)/2},dx=mid.x-A.x,dy=mid.y-A.y;if(Math.abs(dx)>1e-6){const sh=(p)=>ext(p,{x:p.x+dx,y:p.y+dy},'r');seg(...sh(A));const e2=sh(B),e3=sh(C);seg(...e2);seg(...e3);o.fills.push({poly:[[B.x,B.y],[e2[2],e2[3]],[e3[2],e3[3]],[C.x,C.y]]})}}}
    else if(t==='fib'&&B){const xa=Math.min(A.x,B.x);FIBL.forEach((lv,j)=>{const v=d.p2.y-(d.p2.y-d.p1.y)*lv,y=m.Y(v);seg(xa,y,Rt,y,{col:FIBC[j],w:1.2});o.texts.push({plain:1,col:FIBC[j],t:`${lv} (${T.fmt(v,v<100?2:1)})`,x:xa+4,y:y-4});
        if(j){const v0=d.p2.y-(d.p2.y-d.p1.y)*FIBL[j-1];o.fills.push({poly:[[xa,m.Y(v0)],[Rt,m.Y(v0)],[Rt,y],[xa,y]],col:FIBC[j],a:.06})}});seg(A.x,A.y,B.x,B.y,{dash:1,w:1,col:'#787b86'})}
    else if(t==='fibx'&&B){seg(A.x,A.y,B.x,B.y,{dash:1,w:1,col:'#787b86'});if(C){seg(B.x,B.y,C.x,C.y,{dash:1,w:1,col:'#787b86'});FIBX.forEach((lv,j)=>{const v=d.p3.y+(d.p2.y-d.p1.y)*lv;if(v<=0)return;const y=m.Y(v);seg(C.x,y,Rt,y,{col:FIBC[j],w:1.2});o.texts.push({plain:1,col:FIBC[j],t:`${lv} (${T.fmt(v,v<100?2:1)})`,x:C.x+4,y:y-4})})}}
    else if(t==='fibt'&&B){const i1=d2i(d.p1.x),i2=d2i(d.p2.x);FIBN.forEach(f=>{const x=m.X(i1+f*(i2-i1)-a0);if(x<Lf||x>Rt)return;seg(x,Tp,x,Bt,{w:1,col:'#787b86'});o.texts.push({plain:1,col:'#787b86',t:String(f),x:x+3,y:Tp+12})})}
    else if(t==='rect'&&B){const x1=Math.min(A.x,B.x),x2=Math.max(A.x,B.x),y1=Math.min(A.y,B.y),y2=Math.max(A.y,B.y);o.fills.push({poly:[[x1,y1],[x2,y1],[x2,y2],[x1,y2]]});seg(x1,y1,x2,y1);seg(x2,y1,x2,y2);seg(x2,y2,x1,y2);seg(x1,y2,x1,y1);
      const ch=(d.p2.y/d.p1.y-1)*100;o.texts.push({plain:1,col:d.c||'#2962ff',t:`${ch>=0?'+':''}${T.fmt(ch,1)}%`,x:x1+5,y:y1+14})}
    else if(t==='measure'&&B){const up=d.p2.y>=d.p1.y,col=up?'#089981':'#f23645',x1=Math.min(A.x,B.x),x2=Math.max(A.x,B.x),y1=Math.min(A.y,B.y),y2=Math.max(A.y,B.y);o.fills.push({poly:[[x1,y1],[x2,y1],[x2,y2],[x1,y2]],col,a:.14});seg(x1,y1,x2,y1,{col,w:1});seg(x2,y1,x2,y2,{col,w:1});seg(x2,y2,x1,y2,{col,w:1});seg(x1,y2,x1,y1,{col,w:1});seg(A.x,A.y,B.x,B.y,{col,w:1,dash:1});box((x1+x2)/2,up?y1-20:y2+20,nfo(d.p1,d.p2),col,'c')}
    else if(t==='text'){box(A.x+8,A.y,(d.tx||'Text').split('\n'),d.c||'#2962ff')}
    return o}
  function paint(ctx,m){
    if(window._phide)return;
    const list=cv._zd.slice(),tl=tool(),sp=DRAW[tl];
    if(sp&&S.cur&&(S.pts.length||sp.n===1))list.push({t:tl,p1:S.pts[0]||S.cur,p2:S.pts.length>=2?S.pts[1]:(S.pts.length?S.cur:null),p3:S.pts.length>=2?S.cur:null,tmp:1,c:window._pcol,w:window._pw});
    ctx.save();ctx.beginPath();ctx.rect(m.L,m.Tp,m.w-m.L-m.R,m.PH);ctx.clip();ctx.font='12px system-ui,sans-serif';ctx.lineJoin='round';
    list.forEach(d=>{const sel=d===S.sel&&!d.tmp,col=d.c||'#2962ff',Bd=build(d,m);
      Bd.fills.forEach(f=>{ctx.globalAlpha=f.a==null?.12:f.a;ctx.fillStyle=f.col||col;ctx.beginPath();f.poly.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fill();ctx.globalAlpha=1});
      Bd.segs.forEach(g=>{ctx.strokeStyle=g.col||col;ctx.lineWidth=(g.w||d.w||2)+(sel?1:0);ctx.setLineDash(g.dash?[4,4]:(d.tmp?[5,4]:(d.ls==='d'?[9,5]:d.ls==='o'?[2,4]:[])));ctx.beginPath();ctx.moveTo(g.s[0],g.s[1]);ctx.lineTo(g.s[2],g.s[3]);ctx.stroke()});ctx.setLineDash([]);
      Bd.texts.forEach(x=>{if(x.tag){const t=x.t,w=ctx.measureText(t).width+10;ctx.fillStyle=col;ctx.fillRect(x.x-w-2,x.y-9,w,18);ctx.fillStyle='#fff';ctx.fillText(t,x.x-w+3,x.y+4)}
        else if(x.box){ctx.globalAlpha=.94;ctx.fillStyle=x.col||col;ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x.x0,x.y0,x.w,x.h,5);else ctx.rect(x.x0,x.y0,x.w,x.h);ctx.fill();ctx.globalAlpha=1;ctx.fillStyle='#fff';x.lines.forEach((l,i)=>ctx.fillText(l,x.x0+7,x.y0+16+i*16-1))}
        else{ctx.fillStyle=x.col||col;ctx.fillText(x.t,x.x,x.y)}});
      if(sel||d.tmp)Bd.pts.forEach(q=>{ctx.beginPath();ctx.arc(q.x,q.y,5,0,7);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=2;ctx.stroke()})});
    ctx.restore()}
  cv._rr=()=>priceChart(cv,S.rows,S.opt);
  (opt.tv?tvCore:priceChartCore)(cv,rows.slice(a0,b0),opt2);
  if(opt.onView)opt.onView(S.a,S.b,N);
  if(opt.onSel)opt.onSel(S.sel);      // only the visible bars are drawn, so zoom and pan move the price, volume and averages together with the EPS line
  const toData=e=>{const m=cv._map,r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let i=Math.floor(S.a)+((x-m.L)/(m.w-m.L-m.R))*m.n-.5;if(i>=0&&i<=N-1)i=Math.round(i);
    let pv=m.inv?m.inv(y):m.lo+(m.hi-m.lo)*(1-(y-m.Tp)/m.PH);
    if(window._pmag&&i>=0&&i<=N-1){const rw=S.rows[i];let best=null,bd=40;[rw.o,rw.h,rw.l,rw.c].forEach(v=>{if(v==null)return;const dd=Math.abs(m.Y(v)-y);if(dd<bd){bd=dd;best=v}});if(best!=null)pv=best}
    return{x:i2d(i),y:pv,px:x,py:y}};
  const hit=(d,px,py,m)=>{const Bd=build(d,m),near=(g)=>{const[ax,ay,bx,by]=g.s,dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy||1;let t=((px-ax)*dx+(py-ay)*dy)/l;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(ax+t*dx),py-(ay+t*dy))};
    if(Bd.segs.some(g=>near(g)<7))return true;return Bd.texts.some(x=>x.bb&&px>=x.bb[0]&&px<=x.bb[2]&&py>=x.bb[1]&&py<=x.bb[3])};
  cv._hit=hit;cv._toData=toData;cv._build=build;
  cv._zoom=(f,frac)=>{const S=cv._zs,wd=S.b-S.a,nw=Math.max(Math.min(20,N),Math.min(N,wd*f)),idx=S.a+frac*wd,mb=N+Math.floor(nw*.75);let a=idx-frac*nw,b=a+nw;if(a<0){b-=a;a=0}if(b>mb){a-=b-mb;b=mb}S.a=Math.max(0,a);S.b=Math.min(mb,b);cv._rr()};   // the right edge may go past the latest bar (empty space ahead)
  cv._zsave=save;
  cv._lock=()=>{const z=cv._zs,m=cv._map;if(z&&m&&!z.yr&&isFinite(m.lo)&&isFinite(m.hi)&&m.hi>m.lo)z.yr=[m.lo,m.hi]};   // zooming or scrolling sideways keeps the price scale where it is; Auto or the reset button re-fits it
  if(!cv._zh){cv._zh=1;const ptr=new Map();let drag=null,pin=null;
    cv.style.touchAction='pan-y';
    const onAxis=(x,y)=>{const m=cv._map,r=cv.getBoundingClientRect();return !!m&&cv._zs&&!!cv._zs.opt.tv&&x-r.left>m.w-m.R&&y-r.top<m.h-m.B};
    cv.addEventListener('touchstart',e=>{if(e.touches.length===1&&onAxis(e.touches[0].clientX,e.touches[0].clientY)&&e.cancelable)e.preventDefault()},{passive:false});   // on a phone a finger on the price numbers works the scale, not the page
    cv.addEventListener('wheel',e=>{const S=cv._zs,m=cv._map;if(!S||!m)return;e.preventDefault();cv._lock();
      if(S.yr&&onAxis(e.clientX,e.clientY)){   // over the price numbers, as in TradingView: wheel forward stretches the scale around its middle, wheel back squeezes it; with Shift the numbers move up or down
        const lg=S.opt.log&&S.yr[0]>0,f=lg?Math.log:v=>v,g=lg?Math.exp:v=>v,A=f(S.yr[0]),B=f(S.yr[1]),dv=(e.deltaY||e.deltaX)*(e.deltaMode===1?33:e.deltaMode===2?400:1),d=Math.max(-240,Math.min(240,dv));
        if(!e.shiftKey){const c=(A+B)/2,z=f(Math.max(...S.rows.map(q=>q.h??q.c)))-f(Math.min(...S.rows.map(q=>q.l??q.c)))||1;   // not finer than 0.2% of the whole price range, not wider than 6 times it
          const hw=Math.max(z*.001,Math.min(z*3,(B-A)/2*Math.exp(d/800)));S.yr=[g(c-hw),g(c+hw)]}
        else{let sh=-d/m.PH*(B-A)*.6,lo=Infinity,hi=-Infinity;for(let i=Math.max(0,Math.floor(S.a));i<Math.min(S.rows.length,S.b);i++){const q=S.rows[i];lo=Math.min(lo,q.l??q.c);hi=Math.max(hi,q.h??q.c)}
          const k=(B-A)*.12;if(sh<0)sh=Math.min(0,Math.max(sh,f(lo)+k-B));else sh=Math.max(0,Math.min(sh,f(hi)-k-A));   // some of the candles always stay in view
          S.yr=[g(A+sh),g(B+sh)]}
        cv._rr();return}
      const n=S.rows.length,r=cv.getBoundingClientRect(),frac=Math.max(0,Math.min(1,(e.clientX-r.left-m.L)/(m.w-m.L-m.R)));
      if(Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.shiftKey){const wd=S.b-S.a,sh=(e.deltaX||e.deltaY)/(m.w-m.L-m.R)*wd;S.a=Math.max(0,Math.min(n-wd+Math.floor(wd*.75),S.a+sh));S.b=S.a+wd;cv._rr()}
      else cv._zoom(e.deltaY>0?1.18:.85,frac)},{passive:false});
    cv.addEventListener('pointerdown',e=>{const S=cv._zs;if(!S)return;ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});try{cv.setPointerCapture(e.pointerId)}catch(x){}
      if(ptr.size===2){cv._lock();const p=[...ptr.values()];pin={d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),a:S.a,b:S.b};drag=null;return}
      {const m=cv._map,r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
       if(m&&px>m.w-m.R&&(window._ptool||'cur')==='cur'){cv._dragging=true;drag={axis:'y',y0:e.clientY,lo:m.lo,hi:m.hi,moved:true};return}
       if(m&&py>m.h-m.B&&(window._ptool||'cur')==='cur'){cv._dragging=true;drag={axis:'x',x0:e.clientX,a:S.a,b:S.b,moved:true};return}}
      if((window._ptool||'cur')==='cur'&&S.sel&&!S.sel.lock){const m=cv._map,r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
        if(m&&px>=m.L&&px<=m.w-m.R&&py>=m.Tp&&py<=m.Tp+m.PH){const Bd=cv._build(S.sel,m),pi=Bd.pts.findIndex(q=>Math.hypot(q.x-px,q.y-py)<10);
          if(pi>=0){drag={kind:'pt',idx:pi,moved:true};cv._dragging=true;return}
          if(cv._hit(S.sel,px,py,m)){const st=cv._toData(e);drag={kind:'move',start:st,cx:e.clientX,cy:e.clientY,orig:['p1','p2','p3'].map(k=>S.sel[k]?{x:S.sel[k].x,y:S.sel[k].y}:null),moved:false};return}}}
      drag={x:e.clientX,y:e.clientY,a:S.a,b:S.b,moved:false}});
    cv.addEventListener('pointermove',e=>{const S=cv._zs,m=cv._map;if(!S||!m)return;if(ptr.has(e.pointerId))ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pin&&ptr.size===2){const p=[...ptr.values()],d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(pin.d>0&&d>0){const r=cv.getBoundingClientRect(),cx=(p[0].x+p[1].x)/2-r.left,frac=Math.max(0,Math.min(1,(cx-m.L)/(m.w-m.L-m.R)));S.a=pin.a;S.b=pin.b;cv._zoom(pin.d/d,frac)}return}
      if(drag&&drag.kind&&e.buttons!==0){const sel=S.sel;if(!sel)return;const pt=cv._toData(e);
        if(drag.kind==='pt'){sel[['p1','p2','p3'][drag.idx]]={x:pt.x,y:pt.y};drag.changed=1}
        else{if(!drag.moved&&Math.hypot(e.clientX-drag.cx,e.clientY-drag.cy)<4)return;drag.moved=true;cv._dragging=true;const dx=pt.x-drag.start.x,lg=cv._map.log;
          ['p1','p2','p3'].forEach((k,i)=>{const o=drag.orig[i];if(o)sel[k]={x:o.x+dx,y:lg?o.y*pt.y/drag.start.y:o.y+(pt.y-drag.start.y)}});drag.changed=1}
        cv._rr();return}
      if(drag&&drag.axis==='y'&&e.buttons!==0){const f=Math.exp((e.clientY-drag.y0)/160);if(S.opt.log&&drag.lo>0){const A=Math.log(drag.lo),Bb=Math.log(drag.hi),c=(A+Bb)/2,hw=(Bb-A)/2*f;S.yr=[Math.exp(c-hw),Math.exp(c+hw)]}else{const c=(drag.lo+drag.hi)/2,hw=(drag.hi-drag.lo)/2*f;S.yr=[c-hw,c+hw]}cv._rr();return}
      if(drag&&drag.axis==='x'&&e.buttons!==0){cv._lock();const n=S.rows.length,wd0=drag.b-drag.a,nw=Math.max(Math.min(20,n),Math.min(n,wd0*Math.exp(-(e.clientX-drag.x0)/160)));let b=Math.min(drag.b,n+Math.floor(nw*.75)),a=b-nw;if(a<0){a=0;b=nw}S.a=a;S.b=b;cv._rr();return}
      if(drag&&(window._ptool||'cur')==='cur'&&e.buttons!==0){cv._dragging=drag.moved||Math.abs(e.clientX-drag.x)>3||Math.abs(e.clientY-drag.y)>3;const dx=e.clientX-drag.x;if(Math.abs(dx)>3||Math.abs(e.clientY-drag.y)>3)drag.moved=true;if(drag.moved){cv._lock();
        if(S.yr&&!drag.yr0){drag.yr0=S.yr.slice();drag.vy=e.clientY}   // drag up or down moves the price scale with it; a few pixels of wobble while panning sideways are ignored
        if(drag.yr0){let dy=e.clientY-drag.vy;dy=Math.abs(dy)<5?0:dy-Math.sign(dy)*5;const l0=drag.yr0[0],h0=drag.yr0[1],ph=m.PH;
          if(S.opt.log&&l0>0){const A=Math.log(l0),B=Math.log(h0),sh=dy/ph*(B-A);S.yr=[Math.exp(A+sh),Math.exp(B+sh)]}else{const sh=dy/ph*(h0-l0);S.yr=[l0+sh,h0+sh]}}
        const n=S.rows.length,wd=drag.b-drag.a;let a=drag.a-dx/(m.w-m.L-m.R)*wd;a=Math.max(0,Math.min(n-wd+Math.floor(wd*.75),a));S.a=a;S.b=a+wd;cv._rr()}return}
      if(DRAW[window._ptool||'cur']){S.cur=cv._toData(e);cv._rr()}});
    cv.addEventListener('pointerup',e=>{const S=cv._zs;ptr.delete(e.pointerId);if(pin){if(ptr.size<2)pin=null;return}
      cv._dragging=false;if(!S||!drag)return;const d=drag;drag=null;if(d.changed)cv._zsave();if(d.moved)return;
      const t=window._ptool||'cur',pt=cv._toData(e),m=cv._map;
      if(t==='cur'){let f=null;for(let k=cv._zd.length-1;k>=0;k--)if(cv._hit(cv._zd[k],pt.px,pt.py,m)){f=cv._zd[k];break}S.sel=f;cv._rr();return}
      const sp=DRAW[t];if(!sp)return;
      S.pts.push({x:pt.x,y:pt.y});S.cur=null;
      if(S.pts.length>=sp.n){const dr={t,p1:S.pts[0],p2:S.pts[1],p3:S.pts[2],c:window._pcol,w:window._pw};S.pts=[];
        if(t==='text'){const tx=window.prompt('Text for the note');if(!tx){cv._rr();return}dr.tx=tx}
        cv._zd.push(dr);cv._zsave();S.sel=dr;window._ptoolDone&&window._ptoolDone()}
      cv._rr()});
    cv.addEventListener('pointercancel',e=>{ptr.delete(e.pointerId);drag=null;pin=null});
    cv.addEventListener('dblclick',e=>{const S=cv._zs,m=cv._map;if(!S||!m||(window._ptool||'cur')!=='cur')return;const r=cv.getBoundingClientRect();if(e.clientX-r.left>m.w-m.R){S.yr=null;cv._rr();return}S.a=cv._home||0;S.b=S.rows.length;S.yr=null;cv._rr()});
    document.addEventListener('keydown',e=>{if(!cv.isConnected)return;const S=cv._zs;if(!S||/input|textarea|select/i.test((e.target.tagName||'')))return;
      if(e.key==='Escape'){S.pts=[];S.cur=null;S.sel=null;window._ptool='cur';window._ptoolDone&&window._ptoolDone();cv._rr()}
      if((e.key==='Delete'||e.key==='Backspace')&&S.sel){cv._zd=cv._zd.filter(d=>d!==S.sel);S.sel=null;cv._zsave();cv._rr();e.preventDefault()}})}
}
// Drawing toolbar (TradingView style): grouped tools with fly-out menus, colour, line width, magnet, hide, delete / undo / clear / reset
const TOOLICON={
 cur:'<path d="M12 3v18M3 12h18"/>',
 tl:'<path d="M4 20L20 4"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>',
 ray:'<path d="M4 18L21 6"/><circle cx="4" cy="18" r="2"/><path d="M17 4l4 2-2 4"/>',
 info:'<path d="M4 20L20 8"/><circle cx="4" cy="20" r="2"/><rect x="13" y="13" width="8" height="6" rx="1"/>',
 ext:'<path d="M2 21L22 3"/><circle cx="8" cy="15.7" r="2"/><circle cx="16" cy="8.5" r="2"/>',
 angle:'<path d="M4 20L20 9M4 20h16"/><path d="M11 20a7 7 0 00-2-4"/>',
 hl:'<path d="M3 12h18"/><circle cx="12" cy="12" r="2"/>',
 hray:'<path d="M5 12h16"/><circle cx="5" cy="12" r="2"/>',
 vl:'<path d="M12 3v18"/><circle cx="12" cy="12" r="2"/>',
 cross:'<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="2.4"/>',
 chan:'<path d="M3 15L17 5M7 21L21 11"/>',
 reg:'<path d="M3 17L21 7"/><path d="M3 12L21 2M3 22L21 12" stroke-dasharray="2 2"/>',
 pitch:'<path d="M4 20L20 4M9 20L20 9M4 15L15 4"/>',
 fib:'<path d="M3 5h18M3 10h18M3 15h18M3 20h18"/>',
 fibx:'<path d="M3 4h18M3 9h18M3 14h12"/><path d="M3 20L9 12l4 5"/>',
 fibt:'<path d="M5 4v16M9 4v16M13 4v16M20 4v16"/>',
 rect:'<rect x="4" y="6" width="16" height="12" rx="1"/>',
 measure:'<path d="M5 5v14M19 5v14M5 12h14M16 9l3 3-3 3M8 9l-3 3 3 3"/>',
 text:'<path d="M6 5h12M12 5v14M9 19h6"/>'};
const TOOLGROUPS=[
 {k:'lines',def:'tl',sec:[['LINES',[['tl','Trend line'],['ray','Ray'],['info','Info line'],['ext','Extended line'],['angle','Trend angle'],['hl','Horizontal line'],['hray','Horizontal ray'],['vl','Vertical line'],['cross','Crossline']]],['CHANNELS',[['chan','Parallel channel'],['reg','Regression trend']]],['PITCHFORKS',[['pitch','Pitchfork']]]]},
 {k:'fib',def:'fib',sec:[['FIBONACCI',[['fib','Fib retracement'],['fibx','Trend-based fib extension'],['fibt','Fib time zone']]]]},
 {k:'shape',def:'rect',sec:[['SHAPES &amp; NOTES',[['rect','Rectangle'],['text','Text note']]],['MEASURE',[['measure','Price and date range']]]]}];
const tsvg=k=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${TOOLICON[k]}</svg>`;
function toolbarHtml(){
  const ab=(a,tt,d)=>`<button data-act="${a}" title="${tt}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg></button>`;
  return `<button class="gm on" data-tool="cur" title="Cursor: select, drag to pan, scroll to zoom">${tsvg('cur')}</button>`
   +TOOLGROUPS.map(g=>`<div class="tgrp" data-g="${g.k}"><button class="gm" data-tool="${g.def}" title="">${tsvg(g.def)}</button><span class="garr" title="More tools">›</span><div class="flyout" hidden>${g.sec.map(sc=>`<div class="fh">${sc[0]}</div>${sc[1].map(it=>`<button data-tool="${it[0]}">${tsvg(it[0])}<span>${it[1]}</span></button>`).join('')}`).join('')}</div></div>`).join('')
   +`<span class="dsep"></span>`
   +`<button id="dmag" title="Magnet: snap points to the open, high, low or close of the nearest candle"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v8a6 6 0 0012 0V3M6 7h4M14 7h4"/></svg></button>`
   +`<button id="dhide" title="Hide or show all drawings"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`
   +`<span class="dsep"></span>`
   +ab('undo','Remove the last drawing','<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>')
   +ab('clear','Remove every drawing on this stock (click twice)','<path d="M5 5l14 14M19 5L5 19"/>')
   +ab('reset','Back to the chosen period and automatic price scale','<path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/>');
}
function wireDrawTools(box){
  window._ptool='cur';window._pw=undefined;window._pcol=undefined;window._pmag=false;window._phide=false;
  const bar=box.querySelector('#dtools'),all=()=>box.querySelector('#pc');
  const closeFly=()=>bar.querySelectorAll('.flyout').forEach(f=>f.hidden=true);
  const setTool=t=>{window._ptool=t;const cv=all();if(cv){cv.style.cursor=t==='cur'?'':'crosshair';if(cv._zs){cv._zs.pts=[];cv._zs.cur=null}}
    bar.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool===t));
    bar.querySelectorAll('.tgrp').forEach(g=>{const fb=g.querySelector(`.flyout [data-tool="${t}"]`);if(fb){const gm=g.querySelector('.gm');gm.dataset.tool=t;gm.innerHTML=tsvg(t);gm.title=fb.querySelector('span').textContent;gm.classList.add('on')}});
    if(cv)cv._rr&&cv._rr()};
  window._ptoolDone=()=>setTool('cur');
  bar.querySelectorAll('.gm').forEach(b=>b.onclick=()=>{closeFly();setTool(b.dataset.tool)});
  bar.querySelectorAll('.garr').forEach(a=>a.onclick=e=>{e.stopPropagation();const f=a.parentNode.querySelector('.flyout'),was=f.hidden;closeFly();f.hidden=!was});
  bar.querySelectorAll('.flyout button').forEach(b=>b.onclick=e=>{e.stopPropagation();closeFly();setTool(b.dataset.tool)});
  const oc=e=>{if(!box.isConnected){document.removeEventListener('click',oc);return}if(!bar.contains(e.target))closeFly()};document.addEventListener('click',oc);
  const mg=box.querySelector('#dmag');mg.onclick=()=>{window._pmag=!window._pmag;mg.classList.toggle('on',window._pmag)};
  const hd=box.querySelector('#dhide');hd.onclick=()=>{window._phide=!window._phide;hd.classList.toggle('on',window._phide);const cv=all();cv&&cv._rr&&cv._rr()};
  let clr=0;
  bar.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{const cv=all(),S=cv&&cv._zs;if(!cv||!S)return;const a=b.dataset.act;
    if(a==='reset'){S.a=cv._home||0;S.b=S.rows.length;S.yr=null;cv._rr()}
    else if(a==='undo'){cv._zd.pop();cv._zsave();S.sel=null;cv._rr()}
    else if(a==='del'){if(S.sel){cv._zd=cv._zd.filter(d=>d!==S.sel);S.sel=null;cv._zsave();cv._rr()}}
    else if(a==='clear'){if(!clr){clr=1;b.classList.add('on');setTimeout(()=>{clr=0;b.classList.remove('on')},3000)}else{cv._zd=[];cv._zsave();S.sel=null;clr=0;b.classList.remove('on');cv._rr()}}});
}
// Chart tab: full-size chart with chart types, D/W/M bars, indicators, RSI/MACD panes, log scale, drawings, PNG export and full screen
function floatHtml(){
  const I=d=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return `<div class="dfloat" id="dfloat" hidden><span class="dgrip" title="Selected drawing">⋮⋮</span>
   <label class="fb" title="Line colour">${I('<path d="M4 20l1-4L16 5l3 3L8 19z"/>')}<i id="fcolbar"></i><input type="color" id="fcol"></label>
   <button class="fb" id="fwid" title="Line width">2px</button>
   <button class="fb" id="fsty" title="Line style: solid, dashed, dotted">${I('<path d="M3 12h18"/>')}</button>
   <button class="fb" id="ftxt" title="Edit text" hidden>Aa</button>
   <button class="fb" id="flock" title="Lock: stops the drawing from being moved">${I('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>')}</button>
   <button class="fb" id="fclone" title="Clone this drawing">${I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 012-2h10"/>')}</button>
   <button class="fb" id="fdel" title="Delete (Delete key)">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></div>`;
}
function chartProHtml(){
  const ic=d=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return `<div class="card cpro" id="cpro">
   <div class="cbar">
    <select id="cty" title="Chart type"><option value="candle">Candles</option><option value="hollow">Hollow candles</option><option value="bars">Bars (OHLC)</option><option value="ha">Heikin Ashi</option><option value="line">Line</option><option value="area">Area</option></select>
    <span class="range" id="ctf" title="Size of one candle. Daily data only; intraday is not available">${['D','W','M'].map(x=>`<button data-tf="${x}">${x}</button>`).join('')}</span>
    <span class="cpop"><button id="cind" class="pb">Indicators ▾</button><div class="cpopm" id="cindm" hidden></div></span>
    <span class="range" id="cov" title="Add a fundamental line to the chart"><button data-o="eps" disabled>EPS</button><button data-o="pe" disabled>P/E</button></span>
    <span class="range"><button id="clog" title="Logarithmic price scale">Log</button><button id="cfit" title="Back to the chosen period and automatic price scale">Auto</button></span>
    <span class="cright"><button class="pb" id="cshot" title="Download the chart as a PNG">${ic('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')}</button><button class="pb" id="cfs" title="Full screen">${ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}</button></span>
   </div>
   <div class="retline" id="cret"></div>
   <div class="tvwrap"><div class="dtools vert" id="dtools">${toolbarHtml()}</div><canvas id="pc" style="height:600px;touch-action:pan-y;flex:1;min-width:0"></canvas>${floatHtml()}<div class="cnav" id="cnav"><button data-n="out" title="Zoom out">${ic('<path d="M6 12h12"/>')}</button><button data-n="in" title="Zoom in">${ic('<path d="M6 12h12M12 6v12"/>')}</button><button data-n="l" title="Scroll to older bars (hold to keep moving)">${ic('<path d="M14.5 6l-6 6 6 6"/>')}</button><button data-n="r" title="Scroll to newer bars and the empty space ahead (hold to keep moving)">${ic('<path d="M9.5 6l6 6-6 6"/>')}</button><button data-n="reset" title="Reset chart view (Alt+R)">${ic('<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>')}</button></div></div>
   <div class="cbot"><span class="range" id="crng" title="Jump to a period. Scrolling or zooming afterwards changes the view freely">${['1M','3M','6M','1Y','2Y','5Y','10Y','All'].map(x=>`<button data-r="${x}">${x}</button>`).join('')}</span></div>
   <div class="k" id="clk" style="margin-top:6px"></div>
   <div class="k">scroll to zoom · drag to pan, up and down too · scroll or drag on the price numbers to stretch or squeeze the scale, Shift + scroll there to move it up or down · drag the date axis to stretch it · press Auto to re-fit the price scale · double-click to reset · Esc cancels a drawing · drawings and settings are saved in this browser · daily closing data (no intraday)</div></div>`;
}
function chartPro(s,prices,ixo){   // ixo: {name} when s is an index: no rupee sign, no EPS or P/E, volume only where the index has one
  const box=document.getElementById('cpro');if(!box)return;
  const gk=(r,k)=>T.num(r[k]??r[k.toLowerCase()]);
  const D1=prices.map(r=>({d:r.Date,o:gk(r,'Open'),h:gk(r,'High'),l:gk(r,'Low'),c:T.num(r.Close),v:gk(r,'Volume')})).filter(r=>r.c!=null);
  if(D1.length<5){box.innerHTML='<p class="mut">No price history saved yet. It appears after the next nightly update.</p>';return}
  const hasOHLC=D1.some(r=>r.o!=null&&r.h!=null&&r.l!=null);
  let P={type:hasOHLC?'candle':'line',tf:'D',range:'1Y',ind:['vol'],log:false,eps:false,pe:false};
  try{const q=JSON.parse(localStorage.getItem('acd_cprefs')||'null');if(q)P=Object.assign(P,q)}catch(e){}
  if(!Array.isArray(P.ind))P.ind=['vol'];
  if(!hasOHLC&&['candle','hollow','bars','ha'].includes(P.type)){if(ixo)P._t=P.type;P.type='line'}
  const noVol=!!ixo&&!D1.slice(-250).some(r=>r.v>0),inds=()=>noVol?P.ind.filter(x=>x!=='vol'):P.ind,cu=ixo?'':'₹';
  const T0=P._t;delete P._t;   // an index with closes only is drawn as a line; that must not change the saved chart type for stocks
  const save=()=>{try{localStorage.setItem('acd_cprefs',JSON.stringify(T0?Object.assign({},P,{type:T0}):P))}catch(e){}};
  const OV=[['sma20','SMA 20','#e08a1e'],['sma50','SMA 50','#2f6fdb'],['sma100','SMA 100','#16a085'],['sma200','SMA 200','#9b59d0'],['ema9','EMA 9','#d6336c'],['ema21','EMA 21','#0ca678'],['ema50','EMA 50','#1c7ed6'],['ema200','EMA 200','#7048e8'],['bb','Bollinger Bands (20, 2)','#8b94a3']];
  const PN=[['vol','Volume'],['rsi','RSI (14)'],['macd','MACD (12, 26, 9)']];
  const MON={'1M':1,'3M':3,'6M':6,'1Y':12,'2Y':24,'5Y':60,'10Y':120,'20Y':240};
  const resample=(rows,tf)=>{if(tf==='D')return rows;const out=[];let cur=null,key=null;
    rows.forEach(r=>{let k;if(tf==='W'){const t=new Date(r.d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()-((t.getUTCDay()+6)%7));k=t.toISOString().slice(0,10)}else k=r.d.slice(0,7);
      if(k!==key){cur={d:r.d,o:r.o,h:r.h,l:r.l,c:r.c,v:r.v||0};out.push(cur);key=k}else{cur.d=r.d;if(r.h!=null)cur.h=cur.h==null?r.h:Math.max(cur.h,r.h);if(r.l!=null)cur.l=cur.l==null?r.l:Math.min(cur.l,r.l);cur.c=r.c;cur.v+=r.v||0}});return out};
  const sma=(a,m)=>{const o=Array(a.length).fill(null);let t=0;a.forEach((v,i)=>{t+=v;if(i>=m)t-=a[i-m];if(i>=m-1)o[i]=t/m});return o};
  const ema=(a,m)=>{const o=Array(a.length).fill(null),k=2/(m+1);let e=null;a.forEach((v,i)=>{if(i<m-1)return;if(i===m-1){let t=0;for(let j=0;j<m;j++)t+=a[j];e=t/m}else e=v*k+e*(1-k);o[i]=e});return o};
  const rsi=(a,m)=>{const n=a.length,o=Array(n).fill(null);if(n<=m)return o;let g=0,l=0;for(let i=1;i<=m;i++){const d=a[i]-a[i-1];d>=0?g+=d:l-=d}g/=m;l/=m;o[m]=l===0?100:100-100/(1+g/l);
    for(let i=m+1;i<n;i++){const d=a[i]-a[i-1];g=(g*(m-1)+(d>0?d:0))/m;l=(l*(m-1)+(d<0?-d:0))/m;o[i]=l===0?100:100-100/(1+g/l)}return o};
  const macd=a=>{const e1=ema(a,12),e2=ema(a,26),ln=a.map((_,i)=>e1[i]!=null&&e2[i]!=null?e1[i]-e2[i]:null),i0=ln.findIndex(v=>v!=null),sg=Array(a.length).fill(null);
    if(i0>=0){const s9=ema(ln.slice(i0),9);s9.forEach((v,j)=>{sg[i0+j]=v})}return{ln,sg,hist:ln.map((v,i)=>v!=null&&sg[i]!=null?v-sg[i]:null)}};
  const haRows=r=>{const o=[];r.forEach((x,i)=>{if(x.o==null||x.h==null||x.l==null){o.push(x);return}const c=(x.o+x.h+x.l+x.c)/4,op=i&&o[i-1].o!=null?(o[i-1].o+o[i-1].c)/2:(x.o+x.c)/2;o.push({d:x.d,o:op,c,h:Math.max(x.h,op,c),l:Math.min(x.l,op,c),v:x.v})});return o};
  if(ixo&&+D1[D1.length-1].d.slice(0,4)-+D1[0].d.slice(0,4)>20){const a=box.querySelector('#crng button[data-r="All"]');if(a)a.insertAdjacentHTML('beforebegin','<button data-r="20Y">20Y</button>')}else if(P.range==='20Y')P.range='All';
  let EPS=null,lastVt=null;
  const $c=id=>box.querySelector(id);
  const cv=$c('#pc');
  const drawC=()=>{
    const A=resample(D1,P.tf),last=A[A.length-1].d;let k=0;
    if(P.range!=='All'){const c=new Date(last+'T00:00:00Z');c.setUTCMonth(c.getUTCMonth()-(MON[P.range]||12));const cs=c.toISOString().slice(0,10);k=A.findIndex(r=>r.d>=cs);if(k<0)k=0}
    if(A.length-k<20)k=Math.max(0,A.length-20);
    const closes=A.map(r=>r.c),base=P.type==='ha'?haRows(A):A,rows=base,off=0;cv._home=k;   // the whole history is loaded; the range button only sets the first visible window, so zooming out shows older bars
    {const key=rows[0].d+'|'+rows[rows.length-1].d+'|'+rows.length,vt=P.tf+'|'+P.range;if(vt!==lastVt||!cv._zs||cv._zs.key!==key){lastVt=vt;cv._zs={key,a:k,b:rows.length,pts:[],cur:null,sel:null}}}
    const smas=[],bands=[],subs=[];
    OV.forEach(([id,lb,col])=>{if(!P.ind.includes(id))return;
      if(id==='bb'){const m=sma(closes,20),sd=closes.map((_,i)=>{if(i<19)return null;let t=0;for(let j=i-19;j<=i;j++)t+=(closes[j]-m[i])**2;return Math.sqrt(t/20)}),up=m.map((v,i)=>v!=null?v+2*sd[i]:null),lw=m.map((v,i)=>v!=null?v-2*sd[i]:null);
        smas.push({y:up.slice(off),color:col,label:'BB',nolegend:true},{y:m.slice(off),color:col,label:'BB 20'},{y:lw.slice(off),color:col,label:'',nolegend:true});bands.push({up:up.slice(off),lo:lw.slice(off),color:'#2f6fdb'});return}
      const n=+id.replace(/\D/g,'');smas.push({y:(id.startsWith('sma')?sma:ema)(closes,n).slice(off),color:col,label:lb})});
    if(P.ind.includes('rsi'))subs.push({label:'RSI 14',lines:[{y:rsi(closes,14).slice(off),color:'#7048e8'}],levels:[30,50,70],fixed:[0,100]});
    if(P.ind.includes('macd')){const m=macd(closes);subs.push({label:'MACD',lines:[{y:m.ln.slice(off),color:'#2f6fdb'},{y:m.sg.slice(off),color:'#e08a1e'}],hist:{y:m.hist.slice(off)},zero:true})}
    const ovls=[];
    if(EPS&&P.pe){const ea=r=>{let v=null;for(const p of EPS){if(p[0]<=r.d)v=p[1];else break}return v},py=rows.map(r=>{const e=ea(r);return e>0?r.c/e:null}),sr=py.filter(v=>v!=null).sort((a,b)=>a-b);ovls.push({label:'P/E',color:'#6b5bd6',y:py,median:sr.length?sr[sr.length>>1]:null})}
    if(EPS&&P.eps){const ea=r=>{let v=null;for(const p of EPS){if(p[0]<=r.d)v=p[1];else break}return v};ovls.push({label:'EPS (TTM)',color:'#e08a1e',bars:true,y:rows.map(ea)})}
    ovls.forEach(o=>{   // scale each fundamental line on the whole history, so zooming or scrolling never changes how tall it looks
      let a=Infinity,b=-Infinity;o.y.forEach(v=>{if(v!=null){a=Math.min(a,v);b=Math.max(b,v)}});if(!isFinite(a)){a=0;b=1}if(a===b){a-=1;b+=1}
      if(o.bars){const g=b-a;a=Math.max(0,a-Math.max(g*.6,b*.08));b+=Math.max(g*.12,b*.02)}else{const p=(b-a)*.12;a-=p;b+=p}o.fixed=[a,b]});
    const fs=!!document.fullscreenElement;
    const ph=innerWidth<=700;cv.style.flex=ph?'none':'1';cv.style.width=ph?'100%':'';   // on a phone the tools sit above the chart, and a flexible height would squash it
    cv.style.height=(fs?Math.max(ph?300:420,innerHeight-(ph?260:190)):ph?Math.max(360,Math.round(innerHeight*.55)):Math.max(560,innerHeight-250))+(subs.length*(fs?0:ph?90:120))+'px';
    const view=(a,b,N)=>{   // the highlighted range button and the numbers above the chart follow whatever is on screen, like TradingView
      const ia=Math.max(0,Math.round(a)),ib=Math.min(N-1,Math.ceil(b)-1),home=Math.abs(a-k)<1.5&&b>=N-.5;
      box.querySelectorAll('#crng button').forEach(x=>x.classList.toggle('on',home&&x.dataset.r===P.range));
      try{const a0=A[Math.max(0,ia-1)],a1=A[ib],ch=a1.c/a0.c-1,sl=base.slice(ia,ib+1),hi=Math.max(...sl.map(r=>r.h??r.c)),lo=Math.min(...sl.map(r=>r.l??r.c)),yrs=(new Date(a1.d)-new Date(a0.d))/31557600000,dt=d=>new Date(d+'T00:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'});
        const cg=yrs>1.05?` &nbsp;·&nbsp; CAGR <b class="${cls(ch)}">${T.pct(((a1.c/a0.c)**(1/yrs)-1)*100)}</b>`:'';
        $c('#cret').innerHTML=`<span class="rb ${cls(ch)}">${T.pct(ch*100)}</span> <span class="mut">${esc(dt(A[ia].d))} – ${esc(dt(a1.d))}</span>${cg} &nbsp;·&nbsp; <span class="mut">High</span> ${cu}${T.fmt(hi,1)} &nbsp; <span class="mut">Low</span> ${cu}${T.fmt(lo,1)} &nbsp; <span class="mut">${ib-ia+1} ${{D:'daily',W:'weekly',M:'monthly'}[P.tf]} bars</span>`}catch(e){}};
    priceChart(cv,rows,{onView:view,onSel:s0=>box._onSel&&box._onSel(s0),mode:P.type==='ha'?'candle':P.type,volume:inds().includes('vol'),smas,bands,subs,ovls,animate:false,interactive:true,tv:true,log:P.log,bpm:P.tf==='D'?0:P.tf==='W'?4.35:1,name:(ixo?ixo.name:s)+' · '+P.tf,sym:s,cur:cu});
    box.querySelectorAll('#ctf button').forEach(b=>b.classList.toggle('on',b.dataset.tf===P.tf));
    box.querySelectorAll('#cov button').forEach(b=>b.classList.toggle('on',!!P[b.dataset.o]));
    $c('#clog').classList.toggle('on',!!P.log);$c('#cty').value=P.type;
    const ni=inds().length;$c('#cind').textContent='Indicators'+(ni?' ('+ni+')':'')+' ▾';
    const lk=$c('#clk');const t=[];if(ovls.length)ovls.forEach(o=>t.push(o.bars?'<span style="color:#e08a1e">▮</span> EPS, trailing 12 months (step line, outer left axis)':'<span style="color:#6b5bd6">▬</span> P/E on trailing EPS'+(o.median!=null?' &nbsp; <span class="mut">median '+T.fmt(o.median,1)+'x</span>':'')));lk.innerHTML=t.join(' &nbsp; ');
  };
  // handlers
  {const cvn=$c('#pc'),nav=$c('#cnav');   // zoom, scroll and reset buttons at the bottom middle of the chart, like TradingView
   const doN=k=>{const z=cvn._zs;if(!z||!cvn._rr)return;const N=z.rows.length,wd=z.b-z.a;if(k!=='reset'&&cvn._lock)cvn._lock();
     if(k==='in'&&cvn._zoom)cvn._zoom(.8,.5);else if(k==='out'&&cvn._zoom)cvn._zoom(1.25,.5);
     else if(k==='l'||k==='r'){let a=z.a+(k==='r'?1:-1)*wd*.12;a=Math.max(0,Math.min(N-wd+Math.floor(wd*.75),a));z.a=a;z.b=a+wd;cvn._rr()}
     else if(k==='reset'){z.a=cvn._home||0;z.b=N;z.yr=null;cvn._rr()}};
   let hold=null;const stop=()=>{if(hold){clearInterval(hold);hold=null}};
   if(nav){nav.querySelectorAll('button').forEach(b=>{const k=b.dataset.n;
     b.onpointerdown=e=>{e.preventDefault();doN(k);if(k==='l'||k==='r'){stop();hold=setTimeout(()=>{hold=setInterval(()=>doN(k),70)},350)}};
     b.onpointerup=b.onpointerleave=b.onpointercancel=()=>{if(hold){clearTimeout(hold);clearInterval(hold);hold=null}}});
     document.addEventListener('keydown',e=>{if(!cvn.isConnected||!e.altKey||e.key.toLowerCase()!=='r'||/input|textarea|select/i.test((e.target.tagName||'')))return;e.preventDefault();doN('reset')})}}
  $c('#cty').onchange=e=>{P.type=e.target.value;save();drawC()};
  box.querySelectorAll('#ctf button').forEach(b=>b.onclick=()=>{P.tf=b.dataset.tf;if(P.tf==='M'&&['1M','3M','6M'].includes(P.range))P.range='5Y';if(P.tf==='W'&&P.range==='1M')P.range='6M';save();drawC()});
  box.querySelectorAll('#crng button').forEach(b=>b.onclick=()=>{P.range=b.dataset.r;save();lastVt=null;drawC()});
  box.querySelectorAll('#cov button').forEach(b=>b.onclick=()=>{if(b.disabled)return;P[b.dataset.o]=!P[b.dataset.o];save();drawC()});
  $c('#clog').onclick=()=>{P.log=!P.log;save();if(cv._zs)cv._zs.yr=null;drawC()};
  $c('#cfit').onclick=()=>{lastVt=null;if(cv._zs)cv._zs.yr=null;drawC()};
  const m=$c('#cindm');
  m.innerHTML='<div class="pt">On the price chart</div>'+OV.map(o=>`<label class="lgt"><input type="checkbox" data-i="${o[0]}"><span style="color:${o[2]}">▬</span> ${o[1]}</label>`).join('')+'<div class="pt">Below the chart</div>'+PN.filter(o=>!(noVol&&o[0]==='vol')).map(o=>`<label class="lgt"><input type="checkbox" data-i="${o[0]}"> ${o[1]}</label>`).join('');
  const sync=()=>m.querySelectorAll('input').forEach(i=>i.checked=P.ind.includes(i.dataset.i));sync();
  m.onchange=e=>{const id=e.target.dataset.i;if(!id)return;P.ind=P.ind.filter(x=>x!==id);if(e.target.checked)P.ind.push(id);save();drawC()};
  $c('#cind').onclick=e=>{e.stopPropagation();m.hidden=!m.hidden};
  const closeM=e=>{if(!box.isConnected){document.removeEventListener('click',closeM);return}if(!m.contains(e.target))m.hidden=true};document.addEventListener('click',closeM);
  $c('#cshot').onclick=()=>{const t=document.createElement('canvas');t.width=cv.width;t.height=cv.height;const x=t.getContext('2d');x.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--p').trim()||'#fff';x.fillRect(0,0,t.width,t.height);x.drawImage(cv,0,0);
    t.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=(ixo?ixo.name.replace(/[^A-Za-z0-9]+/g,'_'):s)+'_'+P.tf+'_chart.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)})};
  $c('#cfs').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else if(box.requestFullscreen)box.requestFullscreen()};
  const fsc=()=>{if(!box.isConnected){document.removeEventListener('fullscreenchange',fsc);return}drawC()};document.addEventListener('fullscreenchange',fsc);
  let rz;const rs=()=>{if(!box.isConnected){window.removeEventListener('resize',rs);return}clearTimeout(rz);rz=setTimeout(drawC,120)};window.addEventListener('resize',rs);
  wireDrawTools(box);
  const fl=$c('#dfloat'),cur=()=>cv._zs&&cv._zs.sel,done=()=>{cv._zsave();cv._rr()};
  $c('#fcol').oninput=e=>{const d=cur();if(d){d.c=e.target.value;done()}};
  $c('#fwid').onclick=()=>{const d=cur();if(!d)return;const W=[1,2,3,4];d.w=W[(W.indexOf(d.w||2)+1)%4];done()};
  $c('#fsty').onclick=()=>{const d=cur();if(!d)return;d.ls=d.ls==='d'?'o':d.ls==='o'?undefined:'d';done()};
  $c('#ftxt').onclick=()=>{const d=cur();if(!d)return;const t=window.prompt('Text',d.tx||'');if(t){d.tx=t;done()}};
  $c('#flock').onclick=()=>{const d=cur();if(!d)return;d.lock=!d.lock;done()};
  $c('#fclone').onclick=()=>{const d=cur();if(!d)return;const c=JSON.parse(JSON.stringify(d));delete c.lock;['p1','p2','p3'].forEach(k=>{if(c[k])c[k].x+=6});cv._zd.push(c);cv._zs.sel=c;done()};
  $c('#fdel').onclick=()=>{const d=cur();if(!d)return;cv._zd=cv._zd.filter(x=>x!==d);cv._zs.sel=null;done()};
  box._onSel=sel=>{fl.hidden=!sel;if(!sel)return;const c=sel.c||'#2962ff';$c('#fcol').value=c;$c('#fcolbar').style.background=c;$c('#fwid').textContent=(sel.w||2)+'px';$c('#ftxt').hidden=sel.t!=='text';$c('#flock').classList.toggle('on',!!sel.lock);$c('#fsty').style.opacity=sel.ls?1:.75;$c('#fsty').title='Line style: '+(sel.ls==='d'?'dashed':sel.ls==='o'?'dotted':'solid')};
  if(ixo){$c('#cov').style.display='none';if(!hasOHLC)[...$c('#cty').options].forEach(o=>o.disabled=!['line','area'].includes(o.value));drawC();return}
  drawC();
  epsSeries(s).then(e=>{if(!e||!e.length||!box.isConnected)return;EPS=e;box.querySelectorAll('#cov button').forEach(b=>b.disabled=false);drawC()}).catch(()=>{});
}
// EPS on today's share count. Filings keep the EPS of their own day, so every quarter before a split or bonus is divided by its factor, taken from NSE's record (data/corp_actions.json).
// Where the change falls is read from the filings: profit / EPS is the share count a filing used. Some companies restate early and some late, so the cut is put where the share counts around the
// ex-date line up best; with nothing to go by (losses, no EPS) the first filing made after the ex-date starts the new count. If the counts show no change at all, the filings were already restated.
// Returns {q, acts: [{d, f, t}] used, odd: date of a jump that has no record}
function epsFix(q,rec,filed){
  const Q=q.map(x=>({...x})),n=Q.length,ap=Q.map(()=>1),day=(a,b)=>(Date.parse(a)-Date.parse(b))/864e5,used=[],miss=[],by={},med=L=>{const v=[...L].sort((a,b)=>a-b);return v.length%2?v[v.length>>1]:(v[v.length/2-1]+v[v.length/2])/2};
  const im=k=>Q.map(x=>{const e=+x.eps,p=+(x[k]||x.pat);return x.eps!=null&&e&&p&&e*p>0&&Math.abs(e)>=.05?Math.log(p/e):null}),rough=L=>{const v=L.filter(x=>x!=null),d=v.slice(1).map((x,i)=>Math.abs(x-v[i]));return d.length?med(d)+d.reduce((a,x)=>a+Math.min(x,.3),0)/d.length:9};
  const lp=im('pat'),lo=im('own'),S=rough(lo)<rough(lp)?lo:lp;          // total profit or the owners' share, whichever gives the steadier share count
  ((rec&&rec.a)||[]).forEach(a=>{const o=by[a.d]||(by[a.d]={d:a.d,f:1,t:[],r:[]});if(o.r.includes(a.s+a.f))return;o.r.push(a.s+a.f);o.f*=a.f;if(!o.t.includes(a.t))o.t.push(a.t)});       // the same line twice in the record is one action
  Object.values(by).sort((a,b)=>a.d<b.d?1:-1).forEach(E=>{if(Math.abs(E.f-1)<1e-6||!n)return;
    const lf=Math.log(E.f),fd=x=>filed&&filed[x.d]?day(filed[x.d],E.d):day(x.d,E.d)+35;let def=Q.findIndex(x=>fd(x)>=0);if(def<0)def=n;if(def===0)return;
    const lo=Math.max(0,def-6),hi=Math.min(n,def+6),W=[];for(let i=lo;i<hi;i++)if(S[i]!=null)W.push([i,S[i]+Math.log(ap[i])]);
    let cut=def;if(def<n&&W.filter(x=>x[0]<def).length>=2&&W.filter(x=>x[0]>=def).length>=1){
      const cost=c=>{const v=W.map(([i,x])=>i<c?x+lf:x),m=med(v);return v.reduce((a,x)=>a+Math.min(Math.abs(x-m),1),0)},none=cost(lo);let best=1e9;
      for(let c=Math.max(1,def-2);c<=Math.min(n,def+5);c++){const g=cost(c)+Math.abs(c-def)*.02;if(g<best){best=g;cut=c}}if(none<=best){if(day(E.d,Q[n-1].d)>0)cut=n;else{miss.push(E);return}}}     // no change to be seen: after the last quarter's end it means the last filing is still on the old count, before it that the record does not fit the filings
    for(let j=0;j<cut;j++)ap[j]*=E.f;used.push({d:E.d,f:E.f,t:E.t.join(' and ')})});
  Q.forEach((x,i)=>{if(ap[i]!==1&&x.eps!=null)x.eps=x.eps/ap[i]});
  // a lasting whole-number step that no record explains: three steady quarters on each side
  let odd=null;const W=Q.map((x,i)=>S[i]==null?null:[x.d,S[i]+Math.log(ap[i])]).filter(Boolean),flat=L=>Math.max(...L)-Math.min(...L)<.12;
  for(let k=3;k<=W.length-3;k++){const A=W.slice(k-3,k).map(x=>x[1]),B=W.slice(k,k+3).map(x=>x[1]),r=Math.exp(Math.abs(med(B)-med(A)));if(flat(A)&&flat(B)&&[2,3,4,5,10,20].some(c=>Math.abs(r/c-1)<=.06))odd=W[k][0]}
  return {q:Q,acts:used.sort((a,b)=>a.d<b.d?-1:1),odd,miss:miss.map(e=>({d:e.d,f:e.f,t:e.t.join(' and ')}))}}
const filedOf=(...F)=>{const o={};F.forEach(f=>f&&f.src&&Object.entries(f.src).forEach(([d,v])=>{const m=String(v).match(/^(\d{4}-\d\d-\d\d)|(\d\d-[A-Z][a-z]{2}-\d{4})/);if(m&&!o[d]){const t=Date.parse(m[1]||m[2].replace(/-/g,' ')+' UTC');if(isFinite(t))o[d]=new Date(t).toISOString().slice(0,10)}}));return o};
// every quarter we have, adjusted. NSE's summary and the full results file sometimes give different EPS (one with, one without discontinued business): the one that fits the share count of its neighbours is used
const _epsQ={};
function epsQuarters(sym){return _epsQ[sym]||(_epsQ[sym]=(async()=>{
  const n=sym.replace(/&/g,'_'),J=f=>get(f,'json').catch(()=>null),[nf,xf,hf,C]=await Promise.all([J(`data/nsefin/${n}.json`),J(`data/nsefin_x/${n}.json`),J(`data/nsefin_h/${n}.json`),J('data/corp_actions.json')]);
  const bs=(nf&&nf.basis)||(xf&&xf.basis),M=new Map(),put=(f,k)=>{if(f&&f.q&&f.unit==='lakh'&&(!f.basis||!bs||f.basis===bs))f.q.forEach(x=>{const o=M.get(x.d)||{d:x.d};if(x.eps!=null&&!(x.eps===0&&x.pat)&&o[k]==null)o[k]=x.eps;['pat','own'].forEach(z=>{if(z==='own'&&x.ytd&&x.pat&&x.own&&Math.abs(x.own/x.pat-1)>.25)return;if(o[z]==null&&x[z]!=null)o[z]=x[z]});M.set(x.d,o)})};
  put(xf,'b');put(hf,'b');put(nf,'a');
  const Q=[...M.values()].filter(x=>x.a!=null||x.b!=null).sort((a,b)=>a.d<b.d?-1:1),im=(x,e)=>{const v=x.pat/e;return e&&x.pat&&v>0?Math.log(v):null};
  Q.forEach(x=>{x.eps=x.a==null||(x.b!=null&&(Math.abs(x.a-x.b)>Math.max(.05*Math.abs(x.b),.03)||(x.a>0&&x.a<x.b*.995)))?x.b:x.a});   // basic EPS (NSE's summary) where it is there, so every quarter is on one basis; the full results file gives diluted
  Q.forEach((x,i)=>{if(x.a==null||x.b==null||Math.abs(x.a-x.b)<=Math.max(.05*Math.abs(x.b),.03))return;
    const nb=[i-1,i+1,i-2,i+2].map(j=>Q[j]).filter(y=>y&&!(y.a!=null&&y.b!=null&&Math.abs(y.a-y.b)>Math.max(.05*Math.abs(y.b),.03))).map(y=>im(y,y.eps)).filter(v=>v!=null).slice(0,2),A=im(x,x.a),B=im(x,x.b);
    if(!nb.length||A==null||B==null)return;const d=v=>Math.min(...nb.map(z=>Math.abs(v-z)));if(d(A)<d(B)-.02)x.eps=x.a});
  // a loss filed with a positive EPS (or the reverse): the sign is corrected when the size fits the share count of the quarters around it
  Q.forEach((x,i)=>{const p=x.own||x.pat;if(!(x.eps*p<0)||!(x.eps*x.pat<0))return;const nb=[i-1,i+1,i-2,i+2].map(j=>Q[j]).filter(y=>y&&y.eps*(y.own||y.pat)>0).map(y=>Math.log((y.own||y.pat)/y.eps));if(nb.length>=2&&nb.slice(0,3).filter(v=>Math.abs(Math.log(-p/x.eps)-v)<.12).length>=2)x.eps=-x.eps});
  if(!Q.length)return null;const r=epsFix(Q.map(x=>({d:x.d,eps:x.eps,pat:x.pat,own:x.own})),C&&C[sym],filedOf(xf,hf));r.by={};r.q.forEach(x=>r.by[x.d]=x.eps);r.rec=C&&C[sym];r.latest=nf&&nf.q&&nf.q.length?nf.q[nf.q.length-1]:null;return r})().catch(()=>null))}
// first row after the same date so many months ago (rows sorted by date). The base price is the row before it: the last close on or before that date
const monthsAgo=(d,m)=>{const x=new Date(d.slice(0,10)+'T00:00:00Z'),day=x.getUTCDate();x.setUTCDate(1);x.setUTCMonth(x.getUTCMonth()-m);x.setUTCDate(Math.min(day,new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate()));return x.toISOString().slice(0,10)};
const RMON={'1M':1,'3M':3,'6M':6,'1Y':12,'2Y':24,'3Y':36,'4Y':48,'5Y':60};
const cutAt=(dates,m)=>{const c=monthsAgo(dates[dates.length-1],m),i=dates.findIndex(d=>d>c);return {i:i<0?0:i,short:dates[0]>c}};
const epsNote=(r,from)=>{const L=r&&r.acts?r.acts.filter(a=>!from||a.d>from):[];return L.length?` EPS before ${L.map(a=>`the ${a.t} of ${new Date(a.d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})} is divided by ${+a.f.toFixed(4)}`).join(', and before ')}, so every column is on today's share count.`:''};
const epsMiss=r=>r&&r.miss?r.miss.filter(a=>a.d>'2021-04-01').map(a=>` NSE's record has a ${a.t} on ${new Date(a.d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}, but the share count in the filings did not change by that much (for example a bonus in preference shares), so EPS is not divided for it.`).join(''):'';
const epsOdd=r=>r&&r.odd?` The share count implied by the filings jumps around ${new Date(r.odd+'T00:00:00Z').toLocaleDateString('en-IN',{month:'short',year:'numeric',timeZone:'UTC'})} with no split or bonus on NSE's record, so EPS before and after it may not be comparable.`:'';
// EPS history for the price chart: annual EPS at each fiscal year end, replaced by trailing-twelve-month EPS wherever four consecutive quarters exist
async function epsSeries(sym){
  // NSE quarterly filings, on today's share count (epsQuarters), give a trailing-12-month EPS at every quarter end; Yahoo annual EPS fills the years without them
  const nf=await get(`data/nsefin/${sym.replace(/&/g,'_')}.json`,'json'),st=await get(`data/statements/${sym}.json`,'json'),nm={};
  const pick=t=>{if(!t||!t.rows||!t.dates)return null;const r=t.rows.find(x=>/^diluted eps$/i.test(x[0]))||t.rows.find(x=>/^basic eps$/i.test(x[0]));if(!r)return null;
    return t.dates.map((d,i)=>[String(d).slice(0,10),r[1][i]]).filter(p=>p[1]!=null&&isFinite(p[1])).sort((a,b)=>a[0]<b[0]?-1:1)};
  const fx=await epsQuarters(sym);
  if(fx){const q=fx.q;
    for(let i=3;i<q.length;i++){const gap=(new Date(q[i].d)-new Date(q[i-3].d))/864e5;if(gap>250&&gap<290)nm[q[i].d]=q[i].eps+q[i-1].eps+q[i-2].eps+q[i-3].eps}}
  const nks=Object.keys(nm).sort(),first=nks[0];
  if(!st&&!nks.length)return null;
  if(!st){return nks.map(d=>[d,nm[d]])}
  // some Yahoo statements carry no EPS row (e.g. Laurus Labs): rebuild annual EPS as net income / shares outstanding at the same date
  const rowOf=(t,re)=>t&&t.rows&&t.rows.find(x=>re.test(x[0])),
  niEps=()=>{const ni=rowOf(st.annual_income,/^net income common stockholders$/i)||rowOf(st.annual_income,/^net income$/i),sh=rowOf(st.annual_balance,/^ordinary shares number$/i)||rowOf(st.annual_balance,/^share issued$/i);
    if(!ni||!sh||!st.annual_income.dates||!st.annual_balance||!st.annual_balance.dates)return [];
    const sm={};st.annual_balance.dates.forEach((d,i)=>{if(sh[1][i])sm[String(d).slice(0,10)]=sh[1][i]});
    return st.annual_income.dates.map((d,i)=>{const k=String(d).slice(0,10),v=ni[1][i],n=sm[k];return v!=null&&n?[k,v/n]:null}).filter(Boolean).sort((x,y)=>x[0]<y[0]?-1:1)};
  // same idea for quarters: when Yahoo has no quarterly EPS row, use quarterly net income / shares outstanding (nearest balance sheet date at or before the quarter, else the earliest) so the line also covers the latest four quarters
  const niQ=()=>{const qi=st.quarterly_income,ni=rowOf(qi,/^net income common stockholders$/i)||rowOf(qi,/^net income$/i);if(!ni||!qi.dates)return [];
    const sm={};[st.annual_balance,st.quarterly_balance].forEach(b=>{const sh=rowOf(b,/^ordinary shares number$/i)||rowOf(b,/^share issued$/i);if(sh&&b.dates)b.dates.forEach((d,i)=>{if(sh[1][i])sm[String(d).slice(0,10)]=sh[1][i]})});
    const sd=Object.keys(sm).sort();if(!sd.length)return [];
    return qi.dates.map((d,i)=>{const k=String(d).slice(0,10),v=ni[1][i];if(v==null)return null;let u=sd[0];for(const x of sd)if(x<=k)u=x;return [k,v/sm[u]]}).filter(Boolean).sort((a,b)=>a[0]<b[0]?-1:1)};
  const A=pick(st.annual_income)||niEps(),Q=pick(st.quarterly_income)||niQ(),m={};
  A.forEach(p=>m[p[0]]=p[1]);
  for(let i=3;i<Q.length;i++){const gap=(new Date(Q[i][0])-new Date(Q[i-3][0]))/864e5;if(gap>250&&gap<290)m[Q[i][0]]=Q[i][1]+Q[i-1][1]+Q[i-2][1]+Q[i-3][1]}
  if(first){for(const d of Object.keys(m))if(d>=first&&nks.some(x=>Math.abs(Date.parse(x)-Date.parse(d))<=45*864e5))delete m[d];for(const d of nks)m[d]=nm[d]}   // Yahoo's year stays where a quarter is missing in the filings
  const out=Object.keys(m).sort().map(d=>[d,m[d]]);return out.length?out:null;
}
function countUps(root){
  const reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;if(reduce)return;
  (root||document).querySelectorAll('[data-n]').forEach(el=>{
    const to=parseFloat(el.dataset.n),d=parseInt(el.dataset.d||'0',10),pre=el.dataset.pre||'',suf=el.dataset.suf||'';if(!isFinite(to))return;
    const t0=performance.now(),D=800;(function f(t){const p=Math.min(1,(t-t0)/D),e=1-Math.pow(1-p,3);if(el.dataset.live)return;el.textContent=pre+T.fmt(to*e,d)+suf;if(p<1&&el.isConnected)requestAnimationFrame(f)})(t0)});
}
const SKEL='<div class="skel" style="height:140px"></div><div class="skel" style="height:44px;margin-top:14px"></div><div class="skel" style="height:360px;margin-top:14px"></div>';
function decs(str){const m=String(str).replace(/,/g,'').match(/\.(\d+)/);return m?m[1].length:0}

// today's symbol of a stock that was saved under an older one (old link, watchlist, portfolio)
function symNow(s){const c=D.chg&&D.chg[s];return c&&D.syms&&!D.syms.includes(s)?c.n:s}
// ---------- boot ----------
async function boot(){
  const [uni,met,dcf,rsk,mkt]=await Promise.all([table('data/universe_all.csv').then(a=>a.length?a:table('data/universe.csv')),table('data/metrics_summary.csv'),table('data/dcf_summary.csv'),table('data/risk_summary.csv'),get('data/market.json','json')]);
  D.uni=uni;D.mkt=mkt;D.ext=new Set(uni.filter(u=>u.index==='ext').map(u=>u.symbol));   // D.ext: stocks outside the top 750 (market-wide tables stay on the top 750)
  try{const st=await get('data/last_updated.json','json');if(st&&st.utc){const d=new Date(st.utc.replace(' ','T')+':00Z');
    $('#fupd').textContent='Data updated '+d.toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST · prices as of '+(st.price_date||'')}}catch(e){}
  const by=(rows)=>{const o={};rows.forEach(r=>o[r.symbol]=r);return o};
  D.met=by(met);D.dcf=by(dcf);D.rsk=by(rsk);
  try{await liveLoad()}catch(e){}
  clearInterval(window._lvAll);window._lvAll=setInterval(()=>{liveLoad().catch(()=>{})},300000);
  D.syms=uni.map(u=>u.symbol);
  try{D.chg=await get('data/symbol_changes.json','json')||{}}catch(e){D.chg={}}   // NSE symbol changes: {old:{n:new,d:date}}, written by scripts/rename_symbols.py
  window.attachSuggest=attachSuggest;D.uni=uni;attachSuggest($('#search'));
  const idx=$('#idx');if(idx&&D.mkt){const row=(n,o)=>o?`<div><span>${n}</span><b>${T.fmt(o.price??o.close,0)}</b><span class="${cls(o.ret_1m??o.returns_pct?.['1m'])}">${T.pct(o.ret_1m??o.returns_pct?.['1m'])}</span></div>`:'';idx.innerHTML='<div class="k">1-month</div>'+row('Nifty 50',D.mkt.nifty50)+row('Nifty 500',D.mkt.nifty500)}
  const th=$('#theme');const setTh=t=>{document.documentElement.dataset.theme=t;try{localStorage.setItem('tl_theme',t)}catch(e){}};
  let t0='light';try{t0=localStorage.getItem('tl_theme')||'light'}catch(e){}document.documentElement.dataset.theme=t0;
  window.TL_setTheme=t=>{setTh(t);route()};if(th)th.onclick=()=>{setTh(document.documentElement.dataset.theme==='dark'?'light':'dark');route()};
  try{const tp=document.createElement('div');tp.className='tape';
    // one-day change: stocks from the order-flow file (today's close against the previous close), indices from their last two closes
    let OFt=null,mhd=null;try{OFt=await get('data/orderflow.json','json')}catch(e){}try{mhd=await get('data/market_health.json','json')}catch(e){}
    const ofm={};((OFt&&OFt.stocks)||[]).forEach(x=>{if(T.num(x.chg)!=null)ofm[x.s]=x});
    const rs=Object.values(D.rsk).filter(r=>ofm[r.symbol]).sort((a,b)=>(T.num(b.traded_cr)||0)-(T.num(a.traded_cr)||0)).slice(0,30);
    const ixs=((mhd&&mhd.indices)||[]).filter(x=>x.real).map(x=>{const y=x.y.filter(v=>v!=null),l=y[y.length-1],p=y[y.length-2];return [x.name,{price:l,ret:p&&!x.to?(l/p-1)*100:null,to:x.to}]});
    const items=ixs.map(([n,o])=>`<a class="ti" href="${ixHref(n)}"><b>${esc(n)}</b> ${T.fmt(o.price,0)} ${o.to?`<em class="mut" title="The latest day has not arrived yet">${dayMon(o.to)}</em>`:`<em class="${cls(o.ret)}">${T.pct(o.ret,2)}</em>`}</a>`).join('');
    const items2=items+rs.map(r=>{const o=ofm[r.symbol];return `<a class="ti" href="#/stock/${esc(r.symbol)}"><b>${esc(r.symbol)}</b> ${T.fmt(T.num(o.px)??T.num(r.price),1)} <em class="${cls(T.num(o.chg))}">${T.pct(T.num(o.chg),2)}</em></a>`}).join('');
    tp.innerHTML=`<div class="tt"><div class="tr">${items2}${items2}</div></div><span class="tl" title="Change from the previous close to the latest close (end-of-day data)">1D</span>`;document.querySelector('.top').after(tp)}catch(e){}
  let _rt;window.addEventListener('hashchange',()=>{clearTimeout(_rt);const h=location.hash;document.querySelectorAll('#topnav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')===h));const keep=/^#\/tracker/.test(h)&&window.AIF&&window.AIF.alive();const v=document.getElementById('view');if(v&&!keep)v.innerHTML='<div class="card" style="text-align:center;padding:70px 20px"><div class="k">Loading…</div></div>';if(!keep)window.scrollTo(0,0);_rt=setTimeout(route,0)});route();
  {const fix=()=>{const t=document.querySelector('.top'),p=document.querySelector('.tape');if(!t)return;const h1=window.innerWidth>=861?0:t.offsetHeight,h2=h1+(p?p.offsetHeight:0);document.documentElement.style.setProperty('--h1',h1+'px');document.documentElement.style.setProperty('--h2',h2+'px')};
   fix();window.addEventListener('resize',fix);try{const ro=new ResizeObserver(fix);const t=document.querySelector('.top'),p=document.querySelector('.tape');if(t)ro.observe(t);if(p)ro.observe(p)}catch(e){}setTimeout(fix,600)}
}

const LOCKED_TABS=['valuation','orderflow','quant','notes'];
const isLocked=()=>!!(window.TL_AUTH&&window.TL_AUTH.gate&&!window.TL_AUTH.in());
function lockPage(name){
  view.innerHTML=`<div class="card lockc"><div class="lockic">&#128274;</div><h2>${esc(name)}</h2><p>Order Flow and the valuation models are for signed-in users.<br>Market overview, company search, the screener and basic stock pages are open to everyone.</p><button class="primary" id="lk-in">Sign in</button></div>`;
  const b=document.getElementById('lk-in');if(b)b.onclick=()=>{const a=document.getElementById('acct');if(a)a.click()};
}
window.addEventListener('tl-auth',()=>{route.last=null;route()});
const MODE={cur:'s'};try{const v=localStorage.getItem('tl_mode');MODE.cur=/^[mea]$/.test(v)?v:'s'}catch(e){}
function setMode(m,go){
  MODE.cur=m;try{localStorage.setItem('tl_mode',m)}catch(e){}
  const nav=document.getElementById('topnav');if(nav)nav.dataset.mode=m;
  document.querySelectorAll('#modesw button').forEach(b=>b.classList.toggle('on',b.dataset.m===m));
  const s=document.getElementById('search');if(s)s.placeholder=document.documentElement.dataset.ui==='new'?'Search':({m:'Search mutual fund',e:'Search ETF',a:'Search company'})[m]||'Search company';
  if(go){location.hash=({m:'#/mf',e:'#/etf',a:'#/tracker'})[m]||'#/research'}
}
document.addEventListener('click',e=>{const b=e.target.closest('#modesw button');if(b)setMode(b.dataset.m,b.dataset.m!==MODE.cur)});
const siteLocked=()=>!!(window.TL_AUTH&&window.TL_AUTH.lockAll&&window.TL_AUTH.in&&!window.TL_AUTH.in());
function siteWall(){
  view.innerHTML=`<div class="card" style="max-width:460px;margin:60px auto;text-align:center;padding:30px 24px"><h2 style="margin:0 0 8px">Private access</h2><p class="mut" style="margin:0 0 18px">Analyst Cave is open to approved users only. Sign in with the email the admin approved to continue.</p><button id="wlin" class="primary" style="width:100%;padding:11px;font-size:15px">Sign in</button><p style="margin:12px 0 0;font-size:13px"><a href="#" id="wlup">First time? Create your account</a></p><p class="mut" style="margin:14px 0 0;font-size:12px">Not approved yet? Ask the admin to add your email, then sign in.</p></div>`;
  const open=m=>{try{window.TL_AUTH.open(m)}catch(e){const a=document.getElementById('acct');if(a)a.click()}};
  $('#wlin').onclick=()=>open('in');$('#wlup').onclick=e=>{e.preventDefault();open('up')};
}
window.addEventListener('tl-auth',()=>{try{route()}catch(e){}});
// arrow keys in a search list: keep the picked row in view when the list is longer than its box
document.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp')requestAnimationFrame(()=>{const o=[...document.querySelectorAll('.sgl .on,.ovl-l .on,#pfsg .on')].find(x=>x.offsetParent);if(o){const b=o.parentElement,t=o.offsetTop;if(t<b.scrollTop)b.scrollTop=t;else if(t+o.offsetHeight>b.scrollTop+b.clientHeight)b.scrollTop=t+o.offsetHeight-b.clientHeight}})});
function route(){
  const h=location.hash||'#/research';const p=h.split('/');
  {const lk=siteLocked();document.body.classList.toggle('sitelock',lk);if(lk){document.title='Analyst Cave';return siteWall()}}
  const key=p[1]==='stock'?'research':(p[1]==='sector'||p[1]==='index'?'market':(p[1]||'research'));
  {const MK=/^(mf|fundresearch|mfscreener|mfcompare|universe|comps|overlap|moves|flows|xray|amc)$/.test(key)?'m':key==='etf'?'e':/^(pms|aif|tracker)$/.test(key)?'a':(/^(research|market|breadth|rotation|cash|orders|results|data|fiidii|ipo|rs|orderflow|quant|screener|financials|researchnotes|watchlist)$/.test(key)?'s':null);setMode(MK||MODE.cur,false)}
  {const hk=key==='mfcompare'?'mfscreener':key;document.querySelectorAll('#topnav a').forEach(a=>a.classList.toggle('on',a.dataset.k===hk))}
    try{const on=document.querySelector('#topnav a.on'),pl=document.getElementById('pill');if(on&&pl){pl.style.left=on.offsetLeft+'px';pl.style.width=on.offsetWidth+'px';if(window.matchMedia('(min-width:861px)').matches){pl.style.top=on.offsetTop+'px';pl.style.height=on.offsetHeight+'px'}else{pl.style.top='';pl.style.height=''}pl.style.opacity=1}else if(pl)pl.style.opacity=0}catch(e){}
  if(route.last!==h){window.scrollTo(0,0);route.last=h}
  if(isLocked()){
    if(p[1]==='orderflow')return lockPage('Order Flow');
    if(p[1]==='financials')return lockPage('Financial models');
    if(p[1]==='stock'&&p[2]&&LOCKED_TABS.includes(p[3]))return lockPage({valuation:'Valuation models',orderflow:'Order Flow',quant:'Quant models',notes:'Research Notes'}[p[3]]+' · '+decodeURIComponent(p[2]));
  }
  if(p[1]==='stock'&&p[2]){const s0=decodeURIComponent(p[2]),s1=symNow(s0);if(s1!==s0){location.replace('#/stock/'+encodeURIComponent(s1)+(p[3]?'/'+p[3]:''));return}return stock(s0,p[3])}
  if(p[1]==='index'&&p[2])return indexPage(decodeURIComponent(p[2]));
  if(p[1]==='sector'&&p[2]&&p[3])return sectorPage(p[2],decodeURIComponent(p[3]));
  if(p[1]==='screener')return screener();
  if(p[1]==='financials')return financials();
  if(p[1]==='research')return research();
  if(p[1]==='about'&&/^(contact|disclaimer)$/i.test(p[2]||''))return contactPage();
  if(p[1]==='about')return aboutPage();
  if(p[1]==='contact')return contactPage();
  if(p[1]==='health')return window.HEALTH?HEALTH.page(view):(view.innerHTML='<div class="card"><p class="mut">Data health page is not installed.</p></div>');
  if(p[1]==='fiidii')return marketData('fii');
  if(p[1]==='ipo')return marketData('ipo');
  if(p[1]==='data')return marketData();
  if(p[1]==='mf'){if(!(p[2]&&/^\d+$/.test(p[2])))MFS.tab='funds';return mfPage()}
  if(p[1]==='fundresearch')return fundResearch();
  if(p[1]==='nfo')return nfoPage(p[2]);
  if(p[1]==='mfscreener')return mfScreener();
  if(p[1]==='universe')return universePage();
  if(p[1]==='comps')return compsPage(p[2],p[3]);
  if(p[1]==='overlap')return overlapPage(p[2]);
  if(p[1]==='moves')return movesPage(p[2],p[3]);
  if(p[1]==='flows')return flowsPage();
  if(p[1]==='amc')return amcPage();
  if(p[1]==='xray')return xrayPage(p[2]);
  if(p[1]==='mfcompare')return mfCompare(p[2]);
  if(p[1]==='etf'){MFS.tab='etf';return mfPage()}
  if(p[1]==='pms'||p[1]==='aif'){location.replace('#/tracker/dashboard');return}
  if(p[1]==='tracker')return trackerPage(p[2]||'dashboard');
  if(p[1]==='researchnotes')return researchPage();
  if(p[1]==='watchlist')return watchPage();
  if(p[1]==='breadth'||p[1]==='rotation')return pulsePage(p[1]);
  if(p[1]==='cash'||p[1]==='orders')return checksPage(p[1]);
  if(p[1]==='results')return resultsPage();
  if(p[1]==='rs')return relStrength();
  if(p[1]==='orderflow')return orderFlowPage();
  if(p[1]==='quant'){location.replace('#/market');return}   // Quant Lab page is hidden; its code and data stay
  if(p[1]==='portfolio')return portfolioPage(p[2]);
  return market();
}
// ---------- My portfolio: holdings with buy price, quantity and an optional buy date ----------
// Saved under the key tl_portfolio, so it stays in this browser and, when signed in, follows the account to other devices.
function pfLoad(){const a=lsGet('portfolio');return Array.isArray(a)?a.filter(x=>x&&x.s&&x.p>0&&x.q>0):[]}
function pfXirr(cf){const f=r=>cf.reduce((s,[t,v])=>s+v/Math.pow(1+r,t/365),0);let lo=-0.99,hi=20;if(!(f(lo)*f(hi)<0))return null;for(let i=0;i<200;i++){const m=(lo+hi)/2;if(f(lo)*f(m)<=0)hi=m;else lo=m}return (lo+hi)/2*100}
// ---------- AIF / PMS tracker (Dashboard): the workbook, live, editable, saved privately in Supabase table aif_sheets ----------
const AIF_SQL=`create table if not exists public.aif_sheets (
  sheet text primary key,
  cells jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.aif_sheets enable row level security;
drop policy if exists "approved can view" on public.aif_sheets;
drop policy if exists "approved can add" on public.aif_sheets;
drop policy if exists "approved can edit" on public.aif_sheets;
drop policy if exists "approved can delete" on public.aif_sheets;
create policy "approved can view"   on public.aif_sheets for select to authenticated using (public.is_allowed());
create policy "approved can add"    on public.aif_sheets for insert to authenticated with check (public.is_allowed());
create policy "approved can edit"   on public.aif_sheets for update to authenticated using (public.is_allowed()) with check (public.is_allowed());
create policy "approved can delete" on public.aif_sheets for delete to authenticated using (public.is_allowed());
revoke all on public.aif_sheets from anon;
grant select, insert, update, delete on public.aif_sheets to authenticated;`;
const aifApi=(m,q,b,p)=>sbApi('aif_sheets',m,q,b,p);
async function sbApi(table,method,qs,body,prefer){
  const C=window.ACCOUNT_CFG||{};if(!C.url||!C.key)throw new Error('nocfg');
  const tok=await pfToken();if(!tok)throw new Error('signin');
  const h={apikey:C.key,'Content-Type':'application/json',Prefer:prefer||'return=representation',Authorization:'Bearer '+tok};
  const r=await fetch(C.url.replace(/\/+$/,'')+'/rest/v1/'+table+(qs||''),{method,headers:h,body:body?JSON.stringify(body):undefined});
  if(!r.ok){const t=await r.text().catch(()=>'');throw new Error(/PGRST204|42703|column/i.test(t)&&r.status===400?'nocol':r.status===404||/relation|schema cache|does not exist/i.test(t)?'notable':(r.status===401||r.status===403)?'denied':'http '+r.status)}
  if(r.status===204)return null;const t=await r.text();return t?JSON.parse(t):null;
}
// Our own company research (PE Valuation, Research Notes): private Supabase table company_research. The pages live in research.js
let PLJS=null;
async function pulsePage(k){   // Market health and Sector rotation, in pulse.js
  if(!PLJS)PLJS=new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/pulse.js?v=1';s.onload=()=>{PULSE.init({get,esc,T,D});ok()};s.onerror=()=>{PLJS=null;no(new Error('pulse.js missing'))};document.head.appendChild(s)});
  try{await PLJS}catch(e){view.innerHTML='<div class="card"><p>This page could not be loaded. Refresh and try again.</p></div>';return}
  if(!location.hash.startsWith('#/'+k))return;
  return k==='breadth'?PULSE.health(view):PULSE.rotation(view);
}
let RZJS=null;
async function resultsPage(){   // Result scans: results.js
  if(!RZJS)RZJS=new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/results.js?v=1';s.onload=()=>{RESULTS.init({get,esc,T,D,lsGet,cap:capOf});ok()};s.onerror=()=>{RZJS=null;no(new Error('results.js missing'))};document.head.appendChild(s)});
  try{await RZJS}catch(e){view.innerHTML='<div class="card"><p>This page could not be loaded. Refresh and try again.</p></div>';return}
  if(/^#\/results/.test(location.hash))return RESULTS.page(view);
}
let CKJS=null;
function loadChecks(){   // Profit and cash, Order wins: checks.js
  if(!CKJS)CKJS=new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/checks.js?v=2';s.onload=()=>{CHECKS.init({get,esc,T,D});ok(CHECKS)};s.onerror=()=>{CKJS=null;no(new Error('checks.js missing'))};document.head.appendChild(s)});
  return CKJS;
}
async function checksPage(k){
  try{await loadChecks()}catch(e){view.innerHTML='<div class="card"><p>This page could not be loaded. Refresh and try again.</p></div>';return}
  if(location.hash.startsWith('#/'+k))return CHECKS[k](view);
}
let RSJS=null;
function loadResearch(){
  if(!RSJS)RSJS=(window.RESEARCH?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/research.js?v=5';s.onload=ok;s.onerror=()=>{RSJS=null;no(new Error('research.js missing'))};document.head.appendChild(s)})).then(()=>{RESEARCH.init({get,esc,T,readBook:window.RV.readBook,api:(m,q,b,p)=>sbApi('company_research',m,q,b,p)});return RESEARCH});
  return RSJS;
}
async function researchOf(s){   // the saved research of one stock, or null; never holds the page up for long
  if(!(window.TL_AUTH&&window.TL_AUTH.in&&window.TL_AUTH.in()))return null;
  try{const r=await Promise.race([loadResearch().then(x=>x.one(s)),new Promise(ok=>setTimeout(()=>ok(null),6000))]);return r&&r.data&&r.data.pe?r:null}catch(e){return null}
}
async function researchPage(){
  try{await loadResearch()}catch(e){view.innerHTML='<div class="card"><p>The research file (research.js) is not uploaded yet.</p></div>';return}
  if(!/^#\/researchnotes/.test(location.hash))return;
  return RESEARCH.admin(view);
}
async function notesTab(s,met){
  const b=$('#rsbox');if(!b)return;
  try{await loadResearch()}catch(e){b.innerHTML='<div class="card"><p>The research file (research.js) is not uploaded yet.</p></div>';return}
  if(b.isConnected)return RESEARCH.notes(b,s,met);
}
function loadAifScript(){
  return window.AIF?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/aif.js?v=5';s.onload=ok;s.onerror=()=>no(new Error('aif.js missing'));document.head.appendChild(s)});
}
// Monthly Comps (MF menu): month-end comparison tables in the layout of the team's workbook. The page lives in comps.js
async function compsPage(sheet,month){
  if(!window.COMPS){
    try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/comps.js?v=8';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
    catch(e){view.innerHTML='<div class="card"><p>The Monthly Comps file (comps.js) is not uploaded yet.</p></div>';return}
    if(!/^#\/comps/.test(location.hash))return;
  }
  return COMPS.page(view,{get,esc},sheet,month);
}
// Portfolio Overlap (MF menu). The page lives in overlap.js
async function overlapPage(codes){
  if(!window.OVERLAP){
    try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/overlap.js?v=4';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
    catch(e){view.innerHTML='<div class="card"><p>The Portfolio Overlap file (overlap.js) is not uploaded yet.</p></div>';return}
    if(!/^#\/overlap/.test(location.hash))return;
  }
  return OVERLAP.page(view,{get,esc,T},codes);
}
// Watchlist (Stocks menu). The page lives in watchlist.js
async function watchPage(){
  if(!window.WATCH){
    try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/watchlist.js?v=5';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
    catch(e){view.innerHTML='<div class="card"><p>The Watchlist file (watchlist.js) is not uploaded yet.</p></div>';return}
    if(!/^#\/watchlist/.test(location.hash))return;
  }
  return WATCH.page(view,{get,esc,T,D,lsGet,lsSet,live:async()=>{await liveLoad();return liveSrc()}});
}
// Fund Buys & Sells (MF menu). The page lives in moves.js
async function movesPage(kind,id){
  if(!window.MOVES){
    try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/moves.js?v=1';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
    catch(e){view.innerHTML='<div class="card"><p>The Fund Buys and Sells file (moves.js) is not uploaded yet.</p></div>';return}
    if(!/^#\/moves/.test(location.hash))return;
  }
  return MOVES.page(view,{get,esc,T},kind,id);
}
// Fund Flows (MF menu) and the Size & flows tab of a fund. Both live in flows.js
async function loadFlows(){
  if(window.FLOWS)return true;
  try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/flows.js?v=1';s.onload=ok;s.onerror=no;document.head.appendChild(s)});return !!window.FLOWS}catch(e){return false}
}
async function flowsPage(){
  if(!await loadFlows()){view.innerHTML='<div class="card"><p>The Fund Flows file (flows.js) is not uploaded yet.</p></div>';return}
  if(!/^#\/flows/.test(location.hash))return;
  return FLOWS.page(view,{get,esc,T});
}
// AMC analysis (MF menu): flexi, multi, focused and large & mid cap funds of every AMC. The page lives in amc.js
async function amcPage(){
  try{if(!window.AMC)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/amc.js?v=1';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
  catch(e){view.innerHTML='<div class="card"><p>This page could not be loaded. Refresh and try again.</p></div>';return}
  if(!/^#\/amc/.test(location.hash))return;
  return AMC.page(view,{get,esc,T});
}
// X-Ray (MF menu): a set of funds as one portfolio. The page lives in xray.js and uses the overlap code of overlap.js
async function xrayPage(codes){
  const load=f=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=f;s.onload=ok;s.onerror=no;document.head.appendChild(s)});
  try{if(!window.OVERLAP)await load('terminal/overlap.js?v=4');if(!window.XRAY)await load('terminal/xray.js?v=3')}
  catch(e){view.innerHTML='<div class="card"><p>The X-Ray files (xray.js, overlap.js) are not uploaded yet.</p></div>';return}
  if(!/^#\/xray/.test(location.hash))return;
  return XRAY.page(view,{get,esc,T},codes);
}
async function trackerPage(slug){
  if(!(window.TL_AUTH&&window.TL_AUTH.in&&window.TL_AUTH.in())){
    view.innerHTML='<h2 style="margin:4px 0 2px">Dashboard</h2><div class="card"><p style="margin:0 0 10px">The AIF / PMS tracker is private. Sign in with an approved account to open it.</p><button id="aifsign" class="primary">Sign in</button></div>';
    const b=$('#aifsign');if(b)b.onclick=()=>{try{window.TL_AUTH.open('in')}catch(e){const a=document.getElementById('acct');if(a)a.click()}};return}
  try{await loadAifScript()}catch(e){view.innerHTML='<div class="card"><p>The tracker file (aif.js) is not uploaded yet.</p></div>';return}
  if(window.AIF.alive()&&window.AIF.goto(slug))return;
  return window.AIF.mount(view,{api:aifApi,fetchJson:p=>get(p,'json'),slug,sql:AIF_SQL});
}
// Shared portfolios live in the Supabase table public.portfolios (see SETUP-PORTFOLIOS.md): everyone can view them, signed-in users can add and change them.
async function pfToken(){
  let s=null;try{s=JSON.parse(localStorage.getItem('tl_session'))}catch(e){}
  if(!s)return null;if(Date.now()<s.expires_at)return s.access_token;
  try{localStorage.setItem('tl_ping',String(Date.now()))}catch(e){}   // makes the login code refresh the session
  for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,500));try{const n=JSON.parse(localStorage.getItem('tl_session'));if(n&&Date.now()<n.expires_at)return n.access_token}catch(e){}}
  return null;
}
async function pfApi(method,qs,body,auth){
  const C=window.ACCOUNT_CFG||{};if(!C.url||!C.key)throw new Error('nocfg');
  const inn=!!(window.TL_AUTH&&window.TL_AUTH.in&&window.TL_AUTH.in()),tok=(auth||inn)?await pfToken():null;if(auth&&!tok)throw new Error('signin');
  const h={apikey:C.key,'Content-Type':'application/json',Prefer:'return=representation'};
  if(tok)h.Authorization='Bearer '+tok;else if(/^eyJ/.test(C.key))h.Authorization='Bearer '+C.key;
  const r=await fetch(C.url.replace(/\/+$/,'')+'/rest/v1/portfolios'+(qs||''),{method,headers:h,body:body?JSON.stringify(body):undefined});
  if(!r.ok){const t=await r.text().catch(()=>'');throw new Error(r.status===404||/relation|schema cache|does not exist/i.test(t)?'notable':(r.status===401||r.status===403)?'denied':'http '+r.status)}
  if(r.status===204)return null;
  const J=await r.json();if(Array.isArray(J))J.forEach(x=>(x&&Array.isArray(x.holdings)?x.holdings:[]).forEach(h=>{if(h&&h.s)h.s=symNow(h.s)}));return J;
}
// ===== Portfolio review: engine (no DOM). Reads/writes .xlsx without any library, drafts comments, builds the Claude prompt =====
(function(G){
const RV=G.RV={};
const TE=new TextEncoder(),TD=new TextDecoder();
// ---- zip (read: stored or deflate; write: stored) ----
const CT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=u=>{let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CT[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0};
const inflate=async raw=>new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
RV.unzip=async buf=>{const u=new Uint8Array(buf),dv=new DataView(u.buffer,u.byteOffset,u.byteLength);let e=u.length-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw new Error('notzip');
  const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const out={};
  for(let i=0;i<n;i++){const meth=dv.getUint16(p+10,true),csz=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
    const name=TD.decode(u.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;const lnl=dv.getUint16(lo+26,true),lxl=dv.getUint16(lo+28,true),st=lo+30+lnl+lxl,raw=u.subarray(st,st+csz);
    out[name]=meth===0?raw.slice():await inflate(raw)}
  return out};
RV.zip=files=>{const names=Object.keys(files),parts=[],cd=[];let off=0;
  const w16=(a,v)=>a.push(v&255,(v>>8)&255),w32=(a,v)=>a.push(v&255,(v>>8)&255,(v>>16)&255,(v>>>24)&255);
  names.forEach(nm=>{const d=files[nm],nb=TE.encode(nm),c=crc32(d),h=[];w32(h,0x04034b50);w16(h,20);w16(h,0x0800);w16(h,0);w16(h,0);w16(h,0x21);w32(h,c);w32(h,d.length);w32(h,d.length);w16(h,nb.length);w16(h,0);
    parts.push(Uint8Array.from(h),nb,d);
    const k=[];w32(k,0x02014b50);w16(k,20);w16(k,20);w16(k,0x0800);w16(k,0);w16(k,0);w16(k,0x21);w32(k,c);w32(k,d.length);w32(k,d.length);w16(k,nb.length);w16(k,0);w16(k,0);w16(k,0);w16(k,0);w32(k,0);w32(k,off);
    cd.push(Uint8Array.from(k),nb);off+=h.length+nb.length+d.length});
  const cs=off;let cl=0;cd.forEach(x=>{parts.push(x);cl+=x.length});const t=[];w32(t,0x06054b50);w16(t,0);w16(t,0);w16(t,names.length);w16(t,names.length);w32(t,cl);w32(t,cs);w16(t,0);parts.push(Uint8Array.from(t));
  let tot=0;parts.forEach(x=>tot+=x.length);const o=new Uint8Array(tot);let q=0;parts.forEach(x=>{o.set(x,q);q+=x.length});return o};
// ---- xml helpers ----
const unx=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(m,d)=>String.fromCharCode(+d)).replace(/&amp;/g,'&');
const X=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
const colN=c=>{let n=0;for(const ch of c)n=n*26+ch.charCodeAt(0)-64;return n};
const colL=n=>{let s='';while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=(n-m-1)/26|0}return s};
const tText=x=>{const o=[];x.replace(/<t\b[^>]*>([\s\S]*?)<\/t>/g,(m,t)=>{o.push(unx(t))});return o.join('')};
const ROWRE=/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g,CELLRE=/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const attr=(a,k)=>{const m=new RegExp('\\b'+k+'="([^"]*)"').exec(a);return m?m[1]:null};
// ---- read a workbook ----
RV.readBook=async buf=>{
  const F=await RV.unzip(buf),txt=n=>F[n]?TD.decode(F[n]):'';
  const ss=[];if(F['xl/sharedStrings.xml'])txt('xl/sharedStrings.xml').replace(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g,(m,b)=>{ss.push(b?tText(b):'')});
  const wb=txt('xl/workbook.xml'),rel=txt('xl/_rels/workbook.xml.rels'),rm={};
  rel.replace(/<Relationship\b([^>]*?)\/?>/g,(m,a)=>{rm[attr(a,'Id')]=attr(a,'Target')});
  const sheets=[];wb.replace(/<sheet\b([^>]*?)\/?>/g,(m,a)=>{const id=attr(a,'r:id');let t=rm[id]||'';t=t.replace(/^\//,'');if(!/^xl\//.test(t))t='xl/'+t;if(attr(a,'state')==='hidden')return;sheets.push({name:unx(attr(a,'name')),path:t})});
  sheets.forEach(sh=>{sh.xml=txt(sh.path);sh.rows=parseSheet(sh.xml,ss)});
  return {F,sheets,ss};
};
function parseSheet(xml,ss){const rows={};
  xml.replace(ROWRE,(m,ra,body)=>{const r=+attr(ra,'r');const cells={};
    (body||'').replace(CELLRE,(m2,ca,cb)=>{const ref=attr(ca,'r');if(!ref)return;const col=ref.replace(/\d+/,'');const t=attr(ca,'t');let v=null;cb=cb||'';
      if(t==='s'){const m3=/<v>([\s\S]*?)<\/v>/.exec(cb);v=m3?ss[+m3[1]]:null}
      else if(t==='inlineStr')v=tText(cb);
      else{const m3=/<v>([\s\S]*?)<\/v>/.exec(cb);if(m3)v=t==='str'||t==='e'?unx(m3[1]):(isFinite(+m3[1])?+m3[1]:unx(m3[1]))}
      cells[col]={v,s:attr(ca,'s'),f:/<f\b/.test(cb)};});
    rows[r]={cells};});
  return rows}
// stock rows of one sheet in the layout: header row has "Name of Stock" in column B, rows follow until "Total"; columns are found by their header text
RV.stockRows=sh=>{const R=sh.rows,keys=Object.keys(R).map(Number).sort((a,b)=>a-b);let hdr=null;
  for(const r of keys){for(const c of Object.values(R[r].cells)){if(c.v!=null&&/name of stock/i.test(String(c.v))){hdr=r;break}}if(hdr!=null)break}
  if(hdr==null)return null;
  const H={};Object.entries(R[hdr].cells).forEach(([col,c])=>{const t=String(c.v==null?'':c.v).toLowerCase().replace(/\s+/g,' ').trim();
    const set=(k,re)=>{if(re.test(t)&&!H[k])H[k]=col};set('name',/name of stock/);set('sector',/^sector/);set('cat',/^category/);set('qty',/^quantity/);set('cost',/purchase cost/);set('price',/current price/);set('k',/^comment/);set('l',/^rationale/);set('mv',/^market value/);set('alloc',/^allocation/)});
  H.name=H.name||'B';H.sector=H.sector||'D';H.cat=H.cat||'E';H.qty=H.qty||'F';H.k=H.k||'K';H.l=H.l||'L';H.price=H.price||'H';H.mv=H.mv||'I';H.alloc=H.alloc||'J';
  sh.cols=H;
  const holderRow=keys.find(r=>r>hdr&&R[r].cells[H.name]&&R[r].cells[H.name].v!=null&&String(R[r].cells[H.name].v).trim());
  const holder=holderRow&&!R[holderRow].cells[H.qty]?String(R[holderRow].cells[H.name].v).trim():'';const out=[];
  for(const r of keys){if(r<=hdr)continue;const c=R[r].cells,b=c[H.name]&&c[H.name].v!=null?String(c[H.name].v).trim():'';
    if(/^total/i.test(b))break;if(!b)continue;
    const has=k=>{const x=H[k]&&c[H[k]];return x&&x.v!=null&&x.v!==''};if(!has('qty')&&!has('price'))continue;   // holder line or note, not a holding
    const num=k=>{const x=H[k]&&c[H[k]]&&c[H[k]].v;return typeof x==='number'?x:(x!=null&&x!==''&&isFinite(+x)?+x:null)},txt=k=>H[k]&&c[H[k]]&&c[H[k]].v!=null?String(c[H[k]].v).trim():'';
    out.push({r,name:b,sector:txt('sector'),cat:txt('cat'),qty:num('qty'),price:num('price'),cost:num('cost'),k:txt('k'),l:txt('l')})}
  return {hdr,holder,rows:out}};
// ---- fill the user's own file: Sector, Category, Current price, Comments, Rationale, and rebuild the two small tables under the main one ----
const xfList=xml=>{const m=/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);if(!m)return null;const items=[];m[1].replace(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g,x=>{items.push(x)});return {all:m[0],items}};
const cellOf=(ref,val,st,kind)=>{const s=st!=null?` s="${st}"`:'';
  if(kind==='f')return `<c r="${ref}"${s}><f>${X(val)}</f></c>`;if(kind==='n')return `<c r="${ref}"${s}><v>${val}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${X(val)}</t></is></c>`};
RV.fillBook=async(book,ans,opt)=>{   // ans: sheetName -> {rowNumber:{k,l,d,e,px}}
  opt=opt||{};const F=Object.assign({},book.F);let sty=F['xl/styles.xml']?TD.decode(F['xl/styles.xml']):null;const added={};
  const wrapXf=base=>{if(sty==null)return null;if(added[base]!=null)return added[base];const L=xfList(sty);if(!L)return null;
    let x=L.items[base==null?0:+base]||L.items[0];x=x.replace(/<alignment\b[^>]*\/>/,'').replace(/<\/xf>$/,'').replace(/\/>$/,'>');
    x=x.replace(/^<xf\b([^>]*)>/,(m,a)=>'<xf'+a.replace(/\s*applyAlignment="[^"]*"/,'')+' applyAlignment="1">')+'<alignment vertical="top" wrapText="1"/></xf>';
    const idx=L.items.length,all=L.all.replace(/count="\d+"/,`count="${idx+1}"`).replace(/<\/cellXfs>/,x+'</cellXfs>');sty=sty.replace(L.all,all);added[base]=idx;return idx};
  book.sheets.forEach(sh=>{const A=ans[sh.name];if(!A||!sh.cols)return;let xml=sh.xml;const H=sh.cols,CK=H.k,CL=H.l;
    const stockRowsN=Object.keys(A).map(Number).sort((a,b)=>a-b),firstRow=stockRowsN[0],lastRow=stockRowsN[stockRowsN.length-1];
    const exS=col=>{for(const r of stockRowsN){const c=sh.rows[r]&&sh.rows[r].cells[col];if(c&&c.s!=null)return c.s}return null};
    const nameS=sh.rows[firstRow]&&sh.rows[firstRow].cells[H.name]?sh.rows[firstRow].cells[H.name].s:null;
    const sK=wrapXf(exS(CK)!=null?exS(CK):nameS),sL=wrapXf(exS(CL)!=null?exS(CL):nameS);
    const sD=exS(H.sector)!=null?exS(H.sector):nameS,sE=exS(H.cat)!=null?exS(H.cat):nameS,sP=exS(H.price)!=null?exS(H.price):null;
    // row model
    const m=/<sheetData>([\s\S]*?)<\/sheetData>/.exec(xml);if(!m)return;const model=[];
    m[1].replace(ROWRE,(m1,ra,body)=>{const cells=[];(body||'').replace(CELLRE,(m2,ca,cb)=>{const ref=attr(ca,'r');cells.push({col:ref.replace(/\d+/,''),xml:m2})});model.push({r:+attr(ra,'r'),a:ra.replace(/\s*\bspans="[^"]*"/,''),cells})});
    const getRow=n=>{let o=model.find(x=>x.r===n);if(!o){o={r:n,a:` r="${n}"`,cells:[]};model.push(o)}return o};
    const put=(n,col,val,st,kind)=>{const o=getRow(n),ref=col+n,ex=o.cells.find(c=>c.col===col);const own=ex&&/\bs="/.test(ex.xml)?attr(/<c\b([^>]*?)\/?>/.exec(ex.xml)[1],'s'):st;const x=cellOf(ref,val,own,kind);if(ex)ex.xml=x;else o.cells.push({col,xml:x})};
    const drop=(n,cols)=>{const o=model.find(x=>x.r===n);if(o)o.cells=o.cells.filter(c=>!cols.includes(c.col))};
    // 1. stock rows
    stockRowsN.forEach(r=>{const a=A[r];
      if(a.d!=null&&a.d!=='')put(r,H.sector,a.d,sD);if(a.e!=null&&a.e!=='')put(r,H.cat,a.e,sE);if(a.px!=null)put(r,H.price,a.px,sP,'n');
      if(a.k!=null&&a.k!=='')put(r,CK,a.k,sK);if(a.l!=null&&a.l!=='')put(r,CL,a.l,sL)});
    // Market Value and Allocation as live formulas (many sheets hold them as typed numbers, which go stale when the price changes)
    {let tr=null;for(const r of Object.keys(sh.rows).map(Number).sort((p,q)=>p-q)){if(r<=lastRow)continue;const c=sh.rows[r].cells[H.name];if(c&&/^total/i.test(String(c.v||'').trim())){tr=r;break}}
      if(tr!=null&&H.mv&&H.alloc&&H.price&&H.qty){stockRowsN.forEach(r=>{put(r,H.mv,`${H.qty}${r}*${H.price}${r}`,exS(H.mv),'f');put(r,H.alloc,`IF($${H.mv}$${tr}=0,0,${H.mv}${r}/$${H.mv}$${tr})`,exS(H.alloc),'f')});
        put(tr,H.mv,`SUM(${H.mv}${firstRow}:${H.mv}${lastRow})`,null,'f');put(tr,H.alloc,`SUM(${H.alloc}${firstRow}:${H.alloc}${lastRow})`,null,'f')}}
    // 2. the Sector and Category tables under the main table
    if(opt.tables!==false){
      const rowsAfter=model.filter(x=>x.r>lastRow).sort((p,q)=>p.r-q.r);const txt=(o,col)=>{const c=o.cells.find(z=>z.col===col);return c?c.xml:''};
      const old=sh.rows;let sr=null,secCol='B',catCol=null,totalRow=null;
      for(const r of Object.keys(old).map(Number).sort((a,b)=>a-b)){if(r<=lastRow)continue;const cs=old[r].cells;
        if(totalRow==null&&cs[H.name]&&/^total/i.test(String(cs[H.name].v||'').trim()))totalRow=r;
        const hs=Object.entries(cs).find(([c,x])=>x.v!=null&&/^sector\b/i.test(String(x.v).trim()));if(hs&&sr==null&&r>lastRow){sr=r;secCol=hs[0];const hc=Object.entries(cs).find(([c,x])=>x.v!=null&&/^category\b/i.test(String(x.v).trim()));catCol=hc?hc[0]:null}}
      if(sr==null){sr=(totalRow||lastRow+1)+3;secCol='B';catCol='E'}
      if(!catCol)catCol='E';
      const secVal=colL(colN(secCol)+1),catVal=colL(colN(catCol)+1),catPct=colL(colN(catCol)+2);
      const stOf=(r,c)=>old[r]&&old[r].cells[c]&&old[r].cells[c].s!=null?old[r].cells[c].s:null;
      // old extent and styles
      let se=sr,ce=sr;for(let r=sr+1;r<sr+80;r++){const o=old[r];if(!o)continue;const b=o.cells[secCol]&&String(o.cells[secCol].v||'').trim(),e=o.cells[catCol]&&String(o.cells[catCol].v||'').trim();if(b!=null&&b!==''&&r>se)se=r;if(e&&r>ce)ce=r;if(/^total/i.test(b||'')&&r>=se)se=r}
      const endOld=Math.max(se,ce,sr+1),st1=sr+1;
      const S={sn:stOf(st1,secCol),sp:stOf(st1,secVal),cn:stOf(st1,catCol),cv:stOf(st1,catVal),cp:stOf(st1,catPct),tn:stOf(se,secCol),tp:stOf(se,secVal),ctn:stOf(ce,catCol),ctv:stOf(ce,catVal),ctp:stOf(ce,catPct)};
      // values per sector / category
      const mvOf=r=>{const a=A[r],q=(a.qty!=null?a.qty:(sh.rows[r].cells[H.qty]&&+sh.rows[r].cells[H.qty].v))||0,p=a.px!=null?a.px:(sh.rows[r].cells[H.price]&&+sh.rows[r].cells[H.price].v)||0;return q*p};
      const sec=new Map(),cat=new Map();stockRowsN.forEach(r=>{const a=A[r],c=sh.rows[r].cells;const sv=(a.d!=null&&a.d!==''?a.d:(c[H.sector]&&c[H.sector].v!=null?String(c[H.sector].v).trim():''))||'Other',cv=(a.e!=null&&a.e!==''?a.e:(c[H.cat]&&c[H.cat].v!=null?String(c[H.cat].v).trim():''))||'Other';sec.set(sv,(sec.get(sv)||0)+mvOf(r));cat.set(cv,(cat.get(cv)||0)+mvOf(r));
        put(r,H.sector,sv,sD);put(r,H.cat,cv,sE)});   // same trimmed text in the row and in the table, so the SUMIF always matches
      const secL=[...sec.entries()].sort((p,q)=>q[1]-p[1]).map(x=>x[0]),ORD=['large','mid','small','index'],catL=[...cat.entries()].sort((p,q)=>{const i=x=>{const k=ORD.indexOf(String(x).toLowerCase().trim());return k<0?9:k};return i(p[0])-i(q[0])||q[1]-p[1]}).map(x=>x[0]);
      for(let r=sr;r<=endOld+1;r++)if(r>sr)drop(r,[secCol,secVal,catCol,catVal,catPct]);
      const f=firstRow,l=lastRow,secTot=sr+1+secL.length,catTot=sr+1+catL.length;
      secL.forEach((nm,i)=>{const r=sr+1+i;put(r,secCol,nm,S.sn);put(r,secVal,`SUMIF($${H.sector}$${f}:$${H.sector}$${l},${secCol}${r},$${H.alloc}$${f}:$${H.alloc}$${l})`,S.sp,'f')});
      put(secTot,secCol,'Total',S.tn!=null?S.tn:S.sn);put(secTot,secVal,`SUM(${secVal}${sr+1}:${secVal}${secTot-1})`,S.tp!=null?S.tp:S.sp,'f');
      catL.forEach((nm,i)=>{const r=sr+1+i;put(r,catCol,nm,S.cn);put(r,catVal,`SUMIF($${H.cat}$${f}:$${H.cat}$${l},${catCol}${r},$${H.mv}$${f}:$${H.mv}$${l})`,S.cv,'f');put(r,catPct,`IF($${catVal}$${catTot}=0,0,${catVal}${r}/$${catVal}$${catTot})`,S.cp,'f')});
      put(catTot,catCol,'Total',S.ctn!=null?S.ctn:S.cn);put(catTot,catVal,`SUM(${catVal}${sr+1}:${catVal}${catTot-1})`,S.ctv!=null?S.ctv:S.cv,'f');put(catTot,catPct,`SUM(${catPct}${sr+1}:${catPct}${catTot-1})`,S.ctp!=null?S.ctp:S.cp,'f');
      void rowsAfter;void txt}
    model.sort((p,q)=>p.r-q.r);
    model.forEach(o=>o.cells.forEach(c=>{if(/<f[\s>]/.test(c.xml)){c.xml=c.xml.replace(/<v>[\s\S]*?<\/v>/,'').replace(/(<c\b[^>]*?)\s+t="(?:str|e|b|n)"/,'$1')}}));   // drop stale cached results so every viewer recalculates
    const out=model.map(o=>{o.cells.sort((p,q)=>colN(p.col)-colN(q.col));return `<row${o.a}>${o.cells.map(c=>c.xml).join('')}</row>`}).join('');
    xml=xml.replace(/<sheetData>[\s\S]*?<\/sheetData>/,()=>`<sheetData>${out}</sheetData>`);
    const maxR=model.length?model[model.length-1].r:1;xml=xml.replace(/<dimension\b[^>]*\/>/,m0=>{const mm=/ref="([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?"/.exec(m0);return mm?m0.replace(/ref="[^"]*"/,`ref="${mm[1]}${mm[2]}:${mm[3]||mm[1]}${Math.max(maxR,+(mm[4]||mm[2]))}"`):m0});
    // widen the Comments and Rationale columns
    const widths={};widths[colN(CK)]=22;widths[colN(CL)]=90;
    xml=xml.replace(/<cols>([\s\S]*?)<\/cols>/,(m0,b)=>{const cs=[];b.replace(/<col\b([^>]*?)\/>/g,(m2,a)=>{const mn=+attr(a,'min'),mx=+attr(a,'max');for(let i=mn;i<=Math.min(mx,60);i++)cs.push({i,a:a.replace(/\bmin="\d+"/,'min="'+i+'"').replace(/\bmax="\d+"/,'max="'+i+'"')});if(mx>60)cs.push({i:61,a:a.replace(/\bmin="\d+"/,'min="61"')})});
      Object.keys(widths).forEach(i=>{const k=cs.findIndex(c=>c.i==i),a=`min="${i}" max="${i}" width="${widths[i]}" customWidth="1"`;if(k>=0){const o=cs[k].a.replace(/\bwidth="[^"]*"/,'width="'+widths[i]+'"');cs[k].a=/customWidth/.test(o)?o.replace(/customWidth="[^"]*"/,'customWidth="1"'):o+' customWidth="1"'}else cs.push({i:+i,a})});
      cs.sort((p,q)=>p.i-q.i);return '<cols>'+cs.map(c=>`<col ${c.a.trim()}/>`).join('')+'</cols>'});
    // let Excel size the filled rows to the wrapped text
    xml=xml.replace(ROWRE,(m0,ra)=>{const r=+attr(ra,'r');if(!A[r])return m0;return m0.replace(ra,ra.replace(/\s*\b(ht|customHeight)="[^"]*"/g,''))});
    F[sh.path]=TE.encode(xml)});
  if(sty!=null)F['xl/styles.xml']=TE.encode(sty);
  if(F['xl/workbook.xml']){let w=TD.decode(F['xl/workbook.xml']);if(!/fullCalcOnLoad/.test(w)){w=/<calcPr\b/.test(w)?w.replace(/<calcPr\b/,'<calcPr fullCalcOnLoad="1"'):w.replace(/<\/workbook>/,'<calcPr fullCalcOnLoad="1"/></workbook>');F['xl/workbook.xml']=TE.encode(w)}}
  delete F['xl/calcChain.xml'];if(F['[Content_Types].xml'])F['[Content_Types].xml']=TE.encode(TD.decode(F['[Content_Types].xml']).replace(/<Override\b[^>]*calcChain[^>]*\/>/g,''));
  if(F['xl/_rels/workbook.xml.rels'])F['xl/_rels/workbook.xml.rels']=TE.encode(TD.decode(F['xl/_rels/workbook.xml.rels']).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/g,''));
  return RV.zip(F)};
// ---- build a new workbook in the same layout (when there is no file to start from) ----
RV.makeBook=(holder,rows)=>{   // rows: {name,sector,cat,qty,price,k,l}
  const sc=[...new Set(rows.map(r=>r.sector||'Other'))],cc=[...new Set(rows.map(r=>r.cat||'Other'))];
  const n=rows.length,first=6,last=first+n-1,tot=last+1;
  const S=(c,t,s)=>`<c r="${c}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${X(t)}</t></is></c>`,N=(c,v,s)=>`<c r="${c}" s="${s}"><v>${v}</v></c>`,Fm=(c,f,s)=>`<c r="${c}" s="${s}"><f>${X(f)}</f></c>`;
  // style ids: 1 header, 2 text, 3 number, 4 percent, 5 wrapped text, 6 title, 7 bold text, 8 bold number, 9 bold percent
  const R=[];
  R.push(`<row r="2">${S('A2','S T O C K S',6)}</row>`);
  R.push(`<row r="3" ht="32" customHeight="1">${['Sr No','Name of Stock','Date of Buy','Sector','Category','Quantity','Purchase Cost (Rs.)','Current Price (Rs.)','Market Value (Rs.)','Allocation (%)','Comments','Rationale'].map((h,i)=>S(colL(i+1)+'3',h,1)).join('')}</row>`);
  R.push(`<row r="4">${S('B4',holder||'',7)}</row>`);
  rows.forEach((r,i)=>{const q=first+i;let c=N('A'+q,i+1,2)+S('B'+q,r.name,2)+S('C'+q,'',2)+S('D'+q,r.sector||'',2)+S('E'+q,r.cat||'',2);
    c+=r.qty!=null?N('F'+q,r.qty,3):S('F'+q,'',2);c+=S('G'+q,'',2);c+=r.price!=null?N('H'+q,r.price,3):S('H'+q,'',2);
    c+=Fm('I'+q,`H${q}*F${q}`,3)+Fm('J'+q,`IF($I$${tot}=0,0,I${q}/$I$${tot})`,4)+S('K'+q,r.k||'',5)+S('L'+q,r.l||'',5);
    R.push(`<row r="${q}">${c}</row>`)});
  R.push(`<row r="${tot}">${S('B'+tot,'Total',7)}${Fm('I'+tot,`SUM(I${first}:I${last})`,8)}${Fm('J'+tot,`SUM(J${first}:J${last})`,9)}</row>`);
  const sr=tot+3,sEnd=sr+sc.length,cEnd=sr+cc.length;
  R.push(`<row r="${sr}">${S('B'+sr,'Sector',7)}${S('C'+sr,'Allocation',7)}${S('E'+sr,'Category',7)}${S('F'+sr,'Value',7)}${S('G'+sr,'Weight',7)}</row>`);
  const mx=Math.max(sc.length,cc.length);
  for(let i=0;i<mx;i++){const q=sr+1+i;let c='';
    if(i<sc.length)c+=S('B'+q,sc[i],2)+Fm('C'+q,`SUMIF($D$${first}:$D$${last},B${q},$J$${first}:$J$${last})`,4);
    if(i<cc.length)c+=S('E'+q,cc[i],2)+Fm('F'+q,`SUMIF($E$${first}:$E$${last},E${q},$I$${first}:$I$${last})`,3)+Fm('G'+q,`IF($F$${cEnd+1}=0,0,F${q}/$F$${cEnd+1})`,4);
    R.push(`<row r="${q}">${c}</row>`)}
  // totals of both tables go one row below the longer list, merged into the same rows when a list is shorter
  const tr=sr+mx+1;let tc=S('B'+tr,'Total',7)+Fm('C'+tr,`SUM(C${sr+1}:C${sEnd})`,9)+S('E'+tr,'Total',7)+Fm('F'+tr,`SUM(F${sr+1}:F${cEnd})`,8)+Fm('G'+tr,`SUM(G${sr+1}:G${cEnd})`,9);
  // the category weights divide by the category total, which sits in row tr
  R.forEach((x,i)=>{R[i]=x.split(`$F$${cEnd+1}`).join(`$F$${tr}`)});
  R.push(`<row r="${tr}">${tc}</row>`);
  const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><cols><col min="1" max="1" width="6" customWidth="1"/><col min="2" max="2" width="38" customWidth="1"/><col min="3" max="3" width="12" customWidth="1"/><col min="4" max="4" width="22" customWidth="1"/><col min="5" max="5" width="12" customWidth="1"/><col min="6" max="6" width="14" customWidth="1"/><col min="7" max="9" width="16" customWidth="1"/><col min="10" max="10" width="13" customWidth="1"/><col min="11" max="11" width="20" customWidth="1"/><col min="12" max="12" width="80" customWidth="1"/></cols><sheetData>${R.join('')}</sheetData><mergeCells count="1"><mergeCell ref="A2:K2"/></mergeCells></worksheet>`;
  const bd='<border><left style="thin"><color rgb="FF9AA0A6"/></left><right style="thin"><color rgb="FF9AA0A6"/></right><top style="thin"><color rgb="FF9AA0A6"/></top><bottom style="thin"><color rgb="FF9AA0A6"/></bottom><diagonal/></border>';
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E2F3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/><xf numFmtId="165" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const F={'[Content_Types].xml':TE.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
   '_rels/.rels':TE.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
   'xl/workbook.xml':TE.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Stocks" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>'),
   'xl/_rels/workbook.xml.rels':TE.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
   'xl/styles.xml':TE.encode(styles),'xl/worksheets/sheet1.xml':TE.encode(sheet)};
  return RV.zip(F)};
// ---- names, facts, comment suggestion, prompt ----
RV.norm=n=>String(n||'').toLowerCase().replace(/&/g,' and ').replace(/\b(limited|ltd|the|company|co|corporation|corp|india|\(india\))\b\.?/g,' ').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
RV.matchName=(name,U)=>{   // U: [{symbol,company}] -> symbol or null
  const t=String(name||'').trim();if(!t)return null;const up=t.toUpperCase();let u=U.find(x=>x.symbol.toUpperCase()===up);if(u)return u.symbol;
  const n=RV.norm(t);if(!n)return null;const L=U.map(x=>({s:x.symbol,n:RV.norm(x.company)}));
  let c=L.filter(x=>x.n===n);if(c.length===1)return c[0].s;
  c=L.filter(x=>x.n.startsWith(n)||n.startsWith(x.n));if(c.length===1)return c[0].s;
  const tk=n.split(' ').filter(w=>w.length>1);c=L.filter(x=>tk.every(w=>x.n.split(' ').includes(w)));if(c.length===1)return c[0].s;return null};
RV.qLabel=d=>{const m=+d.slice(5,7),y=+d.slice(0,4);const q={3:[4,y],6:[1,y+1],9:[2,y+1],12:[3,y+1]}[m];return q?`Q${q[0]} FY${String(q[1]).slice(2)}`:d};
const cr=(v,u)=>v==null?null:v*(u==='lakh'?1e5:u==='cr'?1e7:1)/1e7;
const money=v=>v==null?'':'₹'+(Math.abs(v)>=100?Math.round(v).toLocaleString('en-IN'):v.toFixed(1))+' cr';
const pct=(a,b)=>a==null||b==null||!(b>0)?null:(a/b-1)*100;
RV.quarterFacts=(nf)=>{if(!nf||!nf.q||!nf.q.length)return null;const q=nf.q.slice().sort((a,b)=>a.d<b.d?-1:1),L=q[q.length-1];
  const prevY=q.find(x=>{const dd=(Date.parse(L.d)-Date.parse(x.d))/864e5;return dd>350&&dd<380}),prevQ=q.length>1?q[q.length-2]:null;
  const u=nf.unit;return {label:RV.qLabel(L.d),d:L.d,pat:cr(L.pat,u),inc:cr(L.inc,u),pbt:cr(L.pbt,u),eps:L.eps,
    patYoY:prevY?pct(L.pat,prevY.pat):null,incYoY:prevY?pct(L.inc,prevY.inc):null,patQoQ:prevQ?pct(L.pat,prevQ.pat):null,
    margin:L.inc>0&&L.pbt!=null?L.pbt/L.inc*100:null,loss:L.pat!=null&&L.pat<0,lossPY:prevY&&prevY.pat<0,basis:nf.basis}};
const f1=v=>v==null?'':(v>0?'+':'')+v.toFixed(Math.abs(v)<10?1:0)+'%';
RV.factLine=f=>{const p=[];const q=f.q;
  if(q)p.push(`${q.label} (${q.basis||'reported'}): PAT ${money(q.pat)}${q.noGrowth?' (year-on-year growth not shown: demerger or recent listing)':q.patYoY!=null?` (${f1(q.patYoY)} YoY${q.patQoQ!=null?`, ${f1(q.patQoQ)} QoQ`:''})`:q.lossPY?' (loss a year ago)':''}; ${f.bank?'total income':'revenue'} ${money(q.inc)}${q.incYoY!=null?` (${f1(q.incYoY)} YoY)`:''}${q.margin!=null?`; PBT margin ${q.margin.toFixed(1)}%`:''}`);
  const m=[];if(f.pe!=null)m.push('P/E '+f.pe);if(f.roe!=null)m.push('ROE '+f.roe+'%');if(f.de!=null&&!f.bank)m.push('debt/equity '+f.de);if(f.ret1y!=null)m.push('1Y price '+f1(f.ret1y));if(f.fromHigh!=null)m.push(Math.abs(f.fromHigh).toFixed(0)+'% below 52-week high');if(f.dcf!=null)m.push('DCF fair value ₹'+Math.round(f.fair)+' ('+f1(f.dcf)+' vs price)');if(f.rs6!=null)m.push('6M vs Nifty 500 '+(f.rs6>0?'+':'')+f.rs6.toFixed(0)+' pp');
  if(m.length)p.push(m.join(', '));if(f.price!=null&&f.price<10)p.push('penny stock at ₹'+f.price);return p.join('. ')||'no data in our database'};
// draft Comment from the numbers; returns {c, why[]}; anything in why[] is flagged for the analyst
RV.suggest=(f,w,row)=>{const why=[],q=f.q;
  if(/unlisted/i.test(row.l||''))return {c:'',why:[],keep:'Unlisted'};if(/delisted/i.test(row.l||''))return {c:'',why:[],keep:'Delisted'};
  if(!f.sym)return {c:'',why:['not found in our database: write this one yourself']};
  if(f.etf)return {c:'Hold',why:[]};
  if(w>=40)return {c:'Reduce 50%',why:['concentration']};if(w>=20)return {c:'Reduce 20%',why:['concentration']};if(w>=10)why.push('large position: check');
  if(f.price!=null&&f.price<10){return {c:'Exit',why}}
  if(!q){why.push('no quarterly result in our data');return {c:w<0.5?'Exit':'Hold',why}}
  if(q.loss)return {c:w>=3?'Hold':'Exit',why:why.concat(w>=3?['loss-making and a big position: check']:[])};
  if(w<3.5&&f.roe!=null&&f.roe<10&&!(q.patYoY!=null&&q.patYoY>=50))return {c:'Exit',why:why.concat(['small position, ROE '+f.roe+'%: check'])};
  const pY=q.patYoY,iY=q.incYoY,strong=pY!=null&&pY>=20&&(iY==null||iY>=0),weak=pY!=null&&pY<-15;
  if(strong&&w<1&&(f.roe==null||f.roe>=12)&&(f.pe==null||f.pe<60))return {c:'Hold & Add',why};
  if(strong||(pY!=null&&pY>=0&&(iY==null||iY>=0)))return {c:'Hold',why};
  if(weak&&w<0.5)return {c:'Exit',why:why.concat(['profit fell '+f1(pY)+': check'])};
  why.push('mixed signals: check');return {c:'Hold',why}};
RV.EXAMPLES=[
 ['Hold & Add','Q2 FY27 PAT up about 18% to ₹757 cr, with AUM up 25% to ₹1.58 lakh cr and disbursements up 25%. A quality housing-finance compounder, but only 0.4% of the portfolio; we hold and add.'],
 ['Reduce 50%','Q2 FY27 PAT up 34% to ₹29,550 cr on record O2C and Jio earnings, but retail EBITDA fell about 9% before an impairment charge. Quality is not the issue, concentration is: it is 47.4% of the portfolio. We reduce it by 50% and diversify into other large-caps.'],
 ['Hold','Q2 FY27 PAT down 1.4% to ₹3,201 cr on revenue up 9%, with IT services margin at 16.5%, but Q3 guidance of -1.5% to +0.5% and weaker large-deal bookings point to slow growth. 0.3% of the portfolio; we hold, do not add.'],
 ['Exit','Retail-bank turnaround with competitive funding costs and no clear edge over Axis and HDFC Bank, which we keep as our banking exposure. 1.0% of the portfolio; we exit and consolidate.'],
 ['Exit','Small, single-owner luxury hotel chain with limited scale. 0.5% of the portfolio; we exit and keep our hospitality exposure in ITC Hotels, which posted Q2 FY27 PAT up 52%.'],
 ['Exit','Penny stock at ₹0.40 with no earnings visibility. under 0.1% of the portfolio; we exit.'],
 ['Hold','Q2 FY27 consolidated PAT down 24% to ₹54 cr on income down 5%, hit by the West Asia conflict, though PBT held flat at ₹85 cr and the financial services arm grew 21%. Net cash balance sheet. 0.2% of the portfolio; we hold.'],
 ['Exit','Unlisted holding with no market price or liquidity, so the value cannot be verified. We exit whenever a buyer or buyback is available.']];
RV.wtTxt=w=>w==null?'':w<0.1?'under 0.1%':(w<10?w.toFixed(1):w.toFixed(1))+'%';
RV.buildPrompt=(items,holder)=>{   // items: {id,name,sector,cat,w,c,facts}
  const ex=RV.EXAMPLES.map(e=>`- Comment: ${e[0]}\n  Rationale: ${e[1]}`).join('\n');
  const list=items.map(x=>`[${x.id}] ${x.name} | ${x.sector||'sector n/a'} | ${x.cat||'cap n/a'} | weight ${RV.wtTxt(x.w)||'n/a'} | suggested comment: ${x.c||'(none, you decide)'}\n    Facts: ${x.facts}${x.note?'\n    Note: '+x.note:''}`).join('\n');
  return `I am an equity research analyst at MFA Capital (Mumbai). Write the Comment and the Rationale for each holding in a client's stock portfolio review${holder?' ('+holder+')':''}.

STYLE (copy it closely; these are my real past lines):
${ex}

RULES
- Comment must be one of: Hold, Hold & Add, Exit, Reduce 20%, Reduce 50% (or another Reduce %), Unlisted, Delisted. The suggested comment is only my first guess: change it when the facts argue against it.
- Rationale is 1 to 3 sentences, plain English, under 60 words. Lead with the latest quarter's facts when they matter (profit growth and the main driver), then the portfolio weight, then end with the action in the form "we hold", "we hold and add", "we hold, do not add", "we exit", "we exit and consolidate" or "we reduce it by X%".
- Use only the numbers in the Facts lines and the weight shown. Do not invent results, news, guidance, orders or events. If a fact is missing, leave it out; for a weak small holding with no facts a short line on the business and "no clear thesis" is fine.
- "We keep our exposure in X" is allowed only when X is another holding in this same list.
- Weight is the share of this portfolio. Write "under 0.1%" as shown.
- A holding above 20% is a concentration problem even if the business is good; say so.
- If a holding has a "Data note", the company was recently listed or demerged: do not quote year-on-year growth, 1-year returns or 52-week-high comparisons for it; use only the latest quarter's absolute numbers, say that comparisons are not available if it helps, and never explain the cause.

HOLDINGS
${list}

Reply with ONLY a JSON array in a code block, one object per holding, in the same order:
[{"id":"1","comment":"Hold","rationale":"..."}]`};
RV.parseReply=t=>{t=String(t||'');let m=/```(?:json)?\s*([\s\S]*?)```/.exec(t);let b=m?m[1]:t;const i=b.indexOf('['),j=b.lastIndexOf(']');
  if(i>=0&&j>i){try{const a=JSON.parse(b.slice(i,j+1));if(Array.isArray(a))return a.map(x=>({id:String(x.id),comment:String(x.comment==null?'':x.comment),rationale:String(x.rationale==null?'':x.rationale)}))}catch(e){}}
  const out=[];b.replace(/\{[^{}]*\}/g,o=>{try{const x=JSON.parse(o);if(x.id!=null)out.push({id:String(x.id),comment:String(x.comment||''),rationale:String(x.rationale||'')})}catch(e){}});return out};
})(typeof window!=='undefined'?window:globalThis);

// ===== Portfolio review: screen (opens from the Portfolio page) =====
async function rvOpen(ctx){
  const inline=!!ctx.mount;let ov;
  if(inline){ov=ctx.mount}else{const old=document.getElementById('rvm');if(old)old.remove();ov=document.createElement('div');ov.id='rvm';ov.className='rvm';document.body.appendChild(ov)}
  const st={src:ctx.holdings&&ctx.holdings.length?'pf':'up',rows:[],book:null,holder:'',busy:false,msg:'',loaded:false};
  const close=()=>{ov.remove();document.removeEventListener('keydown',kd)},kd=e=>{if(e.key==='Escape')close()};if(!inline)document.addEventListener('keydown',kd);
  const U=(D.uni||[]).map(u=>({symbol:u.symbol,company:u.company||''})),ETL=Object.values(ctx.ETm||{}).map(r=>({symbol:r.s,company:r.n||''}));
  let IM=null;const capOf=s=>{if(!IM)return '';if((IM.nifty50||[]).includes(s))return 'Large';if((IM.midcap150||[]).includes(s))return 'Mid';if((IM.smallcap250||[]).includes(s)||(IM.smallcap500||[]).includes(s)||(IM.microcap250||[]).includes(s))return 'Small';return ''};
  const num=v=>{const x=parseFloat(v);return isFinite(x)?x:null};
  const factsOf=async sym=>{const met=D.met&&D.met[sym],rsk=D.rsk&&D.rsk[sym],dcf=D.dcf&&D.dcf[sym];let nf=null;try{nf=await get('data/nsefin/'+sym.replace(/&/g,'_')+'.json','json')}catch(e){}
    return {sym,bank:!!(met&&met.type==='financial'),pe:met?num(met.pe_used):null,roe:met?num(met.roe_pct):null,de:met?num(met.debt_equity):null,ret1y:rsk?num(rsk.ret_1y):null,fromHigh:rsk?num(rsk.pct_from_high):null,rs6:rsk?num(rsk.rs_6m_pp):null,price:rsk?num(rsk.price):null,
      dcf:dcf&&dcf.status==='ok'&&!/low/i.test(dcf.reliability||'')?num(dcf.upside_pct):null,fair:dcf?num(dcf.fair_value):null,q:RV.quarterFacts(nf)}};
  const SEC={'Technology':'Information Technology','Industrials':'Capital Goods','Consumer Cyclical':'Consumer Discretionary','Consumer Defensive':'Fast Moving Consumer Goods','Basic Materials':'Materials','Real Estate':'Realty','Energy':'Oil Gas & Consumable Fuels','Utilities':'Power','Realty':'Realty'};
  const YMAP={"Asset Management":"Financial Services","Electrical Equipment & Parts":"Capital Goods","Building Materials":"Construction Materials","Utilities - Renewable":"Power","Specialty Industrial Machinery":"Capital Goods","Steel":"Metals & Mining","Banks - Regional":"Financial Services","Packaged Foods":"Fast Moving Consumer Goods","Mortgage Finance":"Financial Services","Specialty Chemicals":"Chemicals","Drug Manufacturers - Specialty & Generic":"Healthcare","Farm & Heavy Construction Machinery":"Capital Goods","Utilities - Independent Power Producers":"Power","Thermal Coal":"Metals & Mining","Marine Shipping":"Services","Utilities - Regulated Gas":"Oil Gas & Consumable Fuels","Financial Conglomerates":"Financial Services","Real Estate Services":"Realty","Building Products & Equipment":"Capital Goods","Oil & Gas Refining & Marketing":"Oil Gas & Consumable Fuels","Oil & Gas Equipment & Services":"Oil Gas & Consumable Fuels","Engineering & Construction":"Construction","Advertising Agencies":"Information Technology","Beverages - Wineries & Distilleries":"Fast Moving Consumer Goods","Furnishings, Fixtures & Appliances":"Consumer Durables","Real Estate - Development":"Realty","Capital Markets":"Financial Services","Biotechnology":"Healthcare","Medical Care Facilities":"Healthcare","Auto Parts":"Automobile and Auto Components","Auto Manufacturers":"Automobile and Auto Components","Discount Stores":"Consumer Services","Conglomerates":"Capital Goods","Specialty Business Services":"Consumer Services","Financial Data & Stock Exchanges":"Financial Services","Realty":"Realty","Credit Services":"Financial Services","Confectioners":"Fast Moving Consumer Goods","Footwear & Accessories":"Consumer Durables","Coking Coal":"Oil Gas & Consumable Fuels","Aerospace & Defense":"Capital Goods","Metal Fabrication":"Capital Goods","Telecom Services":"Telecommunication","Information Technology Services":"Information Technology","Internet Retail":"Consumer Services","Utilities - Regulated Electric":"Power","Insurance - Life":"Financial Services","Tools & Accessories":"Capital Goods","Auto & Truck Dealerships":"Consumer Services","Other Industrial Metals & Mining":"Metals & Mining","Agricultural Inputs":"Chemicals","Household & Personal Products":"Fast Moving Consumer Goods","Railroads":"Capital Goods","Business Equipment & Supplies":"Fast Moving Consumer Goods","Chemicals":"Chemicals","Integrated Freight & Logistics":"Services","Restaurants":"Consumer Services","Consumer Electronics":"Consumer Durables","Diagnostics & Research":"Healthcare","Lodging":"Consumer Services","Solar":"Capital Goods","Software - Infrastructure":"Information Technology","Airports & Air Services":"Services","Insurance - Reinsurance":"Financial Services","Drug Manufacturers - General":"Healthcare","Tobacco":"Fast Moving Consumer Goods","Communication Equipment":"Telecommunication","Aluminum":"Metals & Mining","Copper":"Metals & Mining","Insurance - Diversified":"Financial Services","Infrastructure Operations":"Construction","Resorts & Casinos":"Consumer Services","Travel Services":"Consumer Services","Internet Content & Information":"Consumer Services","Software - Application":"Information Technology","Airlines":"Services","Other Precious Metals & Mining":"Services","Health Information Services":"Information Technology","Textile Manufacturing":"Textiles","Luxury Goods":"Consumer Durables","Electronic Components":"Capital Goods","Medical Instruments & Supplies":"Consumer Services","Computer Hardware":"Information Technology","Oil & Gas Integrated":"Oil Gas & Consumable Fuels","Insurance Brokers":"Financial Services","Entertainment":"Media Entertainment & Publication","Apparel Manufacturing":"Textiles","Real Estate - Diversified":"Realty","Education & Training Services":"Consumer Services","Broadcasting":"Media Entertainment & Publication","Apparel Retail":"Consumer Services","Beverages - Brewers":"Fast Moving Consumer Goods","Beverages - Non-Alcoholic":"Fast Moving Consumer Goods","Department Stores":"Consumer Services","Specialty Retail":"Consumer Services","Packaging & Containers":"Capital Goods","Medical Distribution":"Consumer Services","Pollution & Treatment Controls":"Utilities","Paper & Paper Products":"Forest Materials","Consulting Services":"Information Technology","Pharmaceutical Retailers":"Consumer Services","Electronic Gaming & Multimedia":"Media Entertainment & Publication","Staffing & Employment Services":"Services","Industrial Distribution":"Metals & Mining","Farm Products":"Fast Moving Consumer Goods","Publishing":"Media Entertainment & Publication","Lumber & Wood Production":"Forest Materials","Electronics & Computer Distribution":"Services","Food Distribution":"Fast Moving Consumer Goods","Oil & Gas E&P":"Oil Gas & Consumable Fuels","Rental & Leasing Services":"Services","Waste Management":"Utilities","Shell Companies":"Services","Medical Devices":"Healthcare","Leisure":"Consumer Services","Trucking":"Services","Scientific & Technical Instruments":"Capital Goods","Home Improvement Retail":"Consumer Services","Security & Protection Services":"Services","Semiconductors":"Information Technology","Oil & Gas Drilling":"Oil Gas & Consumable Fuels","Utilities - Regulated Water":"Utilities","Gold":"Metals & Mining","Insurance - Property & Casualty":"Financial Services","Oil & Gas Midstream":"Oil Gas & Consumable Fuels","Healthcare Plans":"Financial Services","Semiconductor Equipment & Materials":"Capital Goods","Grocery Stores":"Consumer Services"};   // Yahoo industry to the NSE sector name, learned from the 750 stocks that have both
  let YI=null;const yiLoad=async()=>{if(YI)return;YI={};try{const t=await get('data/industry.csv');(t||'').split('\n').slice(1).forEach(l=>{const p=(l.match(/("[^"]*"|[^,]*)(,|$)/g)||[]).map(z=>z.replace(/,$/,'').replace(/^"|"$/g,''));if(p[0]&&p[3])YI[p[0]]=p[3].trim()})}catch(e){}};
  const secOf=(sym,u)=>{const x=String((u&&u.industry)||'').trim();if(u&&u.index!=='ext')return x;const y=YI&&YI[sym];return(y&&YMAP[y])||SEC[x]||x};   // top 750 keep NSE's own sector; the rest get the matching NSE name
  const secNorm=x=>{x=String(x||'').trim();return SEC[x]||x};   // our outer-universe stocks use Yahoo sector names; bring them to the NSE-style names the main universe uses
  const istNow=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Kolkata'})),todayI=istNow.toLocaleDateString('en-CA'),cutoff=istNow.getHours()>=16?todayI:null;   // before 4 pm IST today's row is not a settled close, so use the previous day's
  const closeOf=async sym=>{let t=null;try{t=await get('data/prices/'+sym+'.csv')}catch(e){}if(!t)return null;const L=t.trim().split('\n');
    for(let i=L.length-1;i>0&&i>L.length-12;i--){const p=L[i].split(',');if(!/^\d{4}-\d\d-\d\d$/.test(p[0]))continue;if(cutoff?p[0]>cutoff:p[0]>=todayI)continue;const v=parseFloat(p[4]);if(v>0){const n=L.length-1,first=(L[1]||'').split(',')[0];let cliff=null;for(let k=Math.max(2,L.length-260);k<L.length;k++){const a=parseFloat(L[k-1].split(',')[4]),b=parseFloat(L[k].split(',')[4]);if(a>0&&b>0&&b/a<=0.75&&(!cliff||b/a<cliff.r))cliff={d:L[k].split(',')[0],r:b/a}}return {px:v,d:p[0],n,first,cliff}}}return null};
  const pxDates=()=>{const d=st.rows.map(r=>r.pxd).filter(Boolean).sort();return d.length?d[d.length-1]:''};
  const wtOf=rows=>{const tot=rows.reduce((a,r)=>a+(r.mv||0),0);rows.forEach(r=>r.w=tot>0&&r.mv!=null?r.mv/tot*100:null)};
  // ---- turn a raw list of holdings into review rows: match names, pull our data, draft the comment ----
  const build=async raw=>{   // raw: [{name,sector,cat,qty,price,l,where:[{sheet,r}]}]
    st.busy=true;st.msg='Loading our data for '+raw.length+' holdings…';paint();
    try{IM=IM||await get('data/index_members.json','json')}catch(e){}await yiLoad();
    const rows=[];
    for(const x of raw){const sym=RV.matchName(x.name,U),etf=!sym?RV.matchName(x.name,ETL):null;
      rows.push(Object.assign({},x,{sym:sym||null,etf:!!etf,etfSym:etf||null}))}
    const need=rows.filter(r=>r.sym);for(let i=0;i<need.length;i+=8)await Promise.all(need.slice(i,i+8).map(async r=>{r.f=await factsOf(r.sym);const c=await closeOf(r.sym);if(c){r.price=c.px;r.pxd=c.d;r.ours=true;r.hist=c}let mc=null;try{const mj=await get('data/metrics/'+r.sym.replace(/&/g,'_')+'.json','json');mc=mj&&mj.valuation?mj.valuation.market_cap_cr:null}catch(e){}r.mc=mc}));
    rows.forEach((r,i)=>{r.id=String(i+1);const u=r.sym&&(D.uni||[]).find(z=>z.symbol===r.sym);
      if(r.sym||r.etf){r.ours=true;const so=r.etf?'ETF':secOf(r.sym,u),mcc=r.mc!=null&&r.mc>0?(r.mc>=CAP_LARGE?'Large':r.mc>=CAP_MID?'Mid':'Small'):'',co=r.etf?'Index':(mcc||capOf(r.sym)||(u&&u.index==='ext'?'Small':''));   // outside our top 750 by size with no market cap on file is a small cap
      if(so)r.sector=so;if(co)r.cat=co}   // sector and category come from our page, not the file
      if(r.etf&&r.etfSym&&ctx.ETm&&ctx.ETm[r.etfSym]&&ctx.ETm[r.etfSym].px>0){r.price=ctx.ETm[r.etfSym].px;r.pxd=r.pxd||''}
      if(r.price==null){let p=r.sym?ctx.priceOf(r.sym):r.etfSym?ctx.priceOf(r.etfSym):null;if(p==null&&r.sym&&D.rsk&&D.rsk[r.sym]){const v=parseFloat(D.rsk[r.sym].price);if(v>0)p=v}if(p!=null)r.price=p}
      r.mv=r.price!=null&&r.qty!=null?r.price*r.qty:null;if(!r.f)r.f={sym:r.sym,etf:r.etf};r.f.etf=r.etf;r.f.sym=r.sym||r.etfSym||null});
    wtOf(rows);
    rows.forEach(r=>{const s=RV.suggest(r.f,r.w==null?0:r.w,r);r.c=s.keep?'':s.c;r.why=s.why;r.keep=s.keep||'';r.origL=r.l||'';r.l=r.keep?'':'';r.facts=RV.factLine(r.f)});
    rows.forEach(r=>{const h=r.hist;if(!h||!r.f)return;let why='';
      if(h.n<260)why='listed only '+h.n+' trading days ago (since '+h.first+'), so there is no 1-year or 52-week history; results as a separate company may not be comparable with last year';
      else if(h.cliff)why='price fell '+Math.round((1-h.cliff.r)*100)+'% in one day on '+h.cliff.d+' with no split or bonus on record, likely a demerger or a one-off event, so the 1-year return and 52-week high are not reliable and year-on-year growth may not be comparable';
      if(!why)return;r.f.ret1y=null;r.f.fromHigh=null;r.f.rs6=null;if(r.f.q){r.f.q.patYoY=null;r.f.q.incYoY=null;r.f.q.patQoQ=null;r.f.q.noGrowth=true}
      r.dq=why;r.why=(r.why||[]).filter(x=>!/mixed signals/.test(x)).concat(['demerger or recent listing: growth and price history not comparable']);r.facts=RV.factLine(r.f)});
    st.rows=rows;st.loaded=true;st.busy=false;st.msg='';paint()};
  // ---- inputs ----
  const fromPf=()=>{const m=new Map();(ctx.holdings||[]).forEach(h=>{if(ctx.MFm&&ctx.MFm[h.s])return;const g=m.get(h.s)||{s:h.s,q:0};g.q+=h.q;m.set(h.s,g)});
    return [...m.values()].map(g=>({name:ctx.nm[g.s]||g.s,sector:'',cat:'',qty:g.q,price:ctx.priceOf(g.s),l:'',where:[]}))};
  const fromText=t=>t.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const p=x.split(/[,\t|]/).map(z=>z.trim());return {name:p[0],sector:'',cat:'',qty:p[1]&&isFinite(+p[1])?+p[1]:null,price:null,l:'',where:[]}});
  const fromBook=bk=>{const by=new Map(),sheets=[];
    bk.sheets.forEach(sh=>{const o=RV.stockRows(sh);if(!o||!o.rows.length)return;sheets.push({sh,o});});
    // one record per stock across all sheets; weight comes from the sheet with the largest total (usually the consolidated one)
    let best=null,bt=-1;sheets.forEach(s=>{const t=s.o.rows.reduce((a,r)=>a+((r.price||0)*(r.qty||0)),0);if(t>bt){bt=t;best=s}});
    sheets.forEach(s=>s.o.rows.forEach(r=>{const k=RV.norm(r.name)||r.name,g=by.get(k)||{name:r.name,sector:r.sector,cat:r.cat,qty:null,price:null,l:'',k:'',where:[]};
      g.where.push({sheet:s.sh.name,r:r.r,l:r.l,k:r.k});if(s===best||g.qty==null){g.qty=r.qty;g.price=r.price}if(!g.sector)g.sector=r.sector;if(!g.cat)g.cat=r.cat;if(r.l&&!g.l)g.l=r.l;by.set(k,g)}));
    st.holder=(best&&best.o.holder)||'';return [...by.values()]};
  const readFile=async f=>{try{st.msg='Reading '+f.name+'…';paint();const bk=await RV.readBook(await f.arrayBuffer());st.book=bk;const raw=fromBook(bk);if(!raw.length){st.msg='No stock table found. The file needs a header row with "Name of Stock".';st.book=null;paint();return}await build(raw)}catch(e){st.msg='Could not read that file ('+(e.message||e)+'). Use an .xlsx file.';st.busy=false;paint()}};
  // ---- prompt, reply, download ----
  const promptText=()=>RV.buildPrompt(st.rows.filter(r=>!r.keep).map(r=>({id:r.id,name:r.name,sector:r.sector,cat:r.cat,w:r.w,c:r.c,facts:r.facts,note:(r.dq?'Data note: '+r.dq+'. Do not quote year-on-year growth, 1-year returns or 52-week-high comparisons for this stock. ':'')+(r.why.length?'Review: '+r.why.join('; '):'')})).concat([]),st.holder);
  const copy=async()=>{const t=promptText();let ok=false;try{await navigator.clipboard.writeText(t);ok=true}catch(e){}
    const box=ov.querySelector('#rvpbox');if(box){box.value=t;box.hidden=false;if(!ok){box.focus();box.select()}}
    const m=ov.querySelector('#rvcm');if(m)m.textContent=ok?'Prompt copied. Paste it into Claude, then paste the reply below.':'Copy failed: the prompt is shown below, select it and copy it by hand.'};
  const apply=()=>{const a=RV.parseReply(ov.querySelector('#rvrep').value);let n=0;const seen=new Set();a.forEach(x=>{const r=st.rows.find(z=>z.id===x.id);if(!r)return;if(x.comment)r.c=x.comment.trim();if(x.rationale)r.l=x.rationale.trim();seen.add(r.id);n++});
    const miss=st.rows.filter(r=>!r.keep&&!seen.has(r.id)).map(r=>r.id);st.msg=n?('Filled '+n+' rows.'+(miss.length?' No reply for row'+(miss.length>1?'s':'')+' '+miss.join(', ')+'.':'')):'Could not find any rows in that reply. Paste the whole JSON block Claude gave you.';paint()};
  const download=async()=>{try{let out,name;
      if(st.book){const ans={};st.rows.forEach(r=>r.where.forEach(w=>{(ans[w.sheet]=ans[w.sheet]||{})[w.r]={k:r.c,l:r.l,d:r.ours?r.sector:null,e:r.ours?r.cat:null,px:r.ours&&r.price!=null?r.price:null}}));out=await RV.fillBook(st.book,ans);name=(st.holder||'Portfolio').replace(/[^\w ]+/g,'').trim()+' review.xlsx'}
      else{out=await RV.makeBook(st.holder||ctx.pname||'',st.rows.map(r=>({name:r.name,sector:r.sector,cat:r.cat,qty:r.qty,price:r.price,k:r.c,l:r.l||r.origL||r.keep})));name=(st.holder||ctx.pname||'Portfolio').replace(/[^\w ]+/g,'').trim()+' review.xlsx'}
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
    catch(e){st.msg='Could not build the file: '+(e.message||e);paint()}};
  // ---- screen ----
  function paint(){
    const keepScroll=ov.querySelector('.rvbody')?ov.querySelector('.rvbody').scrollTop:0;
    const seg=(k,t)=>`<button type="button" data-src="${k}" class="${st.src===k?'on':''}">${t}</button>`;
    const filled=st.rows.filter(r=>!r.keep&&r.l).length,tot=st.rows.filter(r=>!r.keep).length;
    const cm=['','Hold','Hold & Add','Exit','Reduce 20%','Reduce 50%'];
    const body=st.loaded?`<div class="rvtop"><b>${st.rows.length}</b> holdings${st.holder?' · '+esc(st.holder):''}. Sector and category are from our database${pxDates()?'; prices are the close of '+esc(new Date(pxDates()+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})):''}${st.rows.some(r=>!r.ours&&!r.keep)?'; holdings not in our data keep the sector and price from your file':''}. Comment is our first guess from the numbers; the Rationale is written in step 2. Everything is editable.
      <div class="rvsteps"><div><b>1</b> <button id="rvcopy" class="primary">Copy prompt for Claude</button><span id="rvcm" class="mut"></span></div>
      <textarea id="rvpbox" readonly hidden rows="6"></textarea>
      <div><b>2</b> Paste Claude's reply (the JSON block) here:<textarea id="rvrep" rows="3" placeholder='[{"id":"1","comment":"Hold","rationale":"..."}]'></textarea><button id="rvapply">Fill the table</button></div>
      <div><b>3</b> <button id="rvdl" class="primary">Download Excel</button><span class="mut"> ${filled} of ${tot} rationales filled</span></div></div></div>
      <div class="rvscroll"><table class="rvt"><colgroup><col style="width:34px"><col style="width:340px"><col style="width:140px"><col style="width:76px"><col style="width:130px"><col></colgroup><thead><tr><th>#</th><th style="text-align:left">Stock</th><th>Sector / cap</th><th class="num">Weight</th><th>Comment</th><th style="text-align:left">Rationale</th></tr></thead><tbody>${st.rows.map(r=>`<tr data-id="${r.id}" class="${r.why.length?'rvwarn':''}"><td>${r.id}</td>
        <td style="text-align:left"><b>${esc(r.name)}</b>${r.sym?` <a class="link" href="#/stock/${encodeURIComponent(r.sym)}" target="_blank" style="font-size:11px">${esc(r.sym)}</a>`:r.etf?' <span class="mut" style="font-size:11px">ETF</span>':' <span class="neg" style="font-size:11px">not in our data</span>'}<div class="mut rvf">${esc(r.keep?r.keep+' (kept as in your file)':r.facts)}</div>${r.why.length?`<div class="rvw">Check: ${esc(r.why.join('; '))}</div>`:''}</td>
        <td style="font-size:12px">${esc(r.sector||'')}<br><span class="mut">${esc(r.cat||'')}</span></td><td class="num">${r.w==null?'–':RV.wtTxt(r.w)}<div class="mut" style="font-size:11px">${r.price!=null?'₹'+T.fmt(r.price,2):''}</div></td>
        <td><input class="rvc" list="rvcl" value="${esc(r.c||'')}"></td><td><textarea class="rvl" rows="3">${esc(r.l||'')}</textarea></td></tr>`).join('')}</tbody></table><datalist id="rvcl">${cm.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></div>`:'';
    ov.innerHTML=`<div class="rvcard${inline?' rvpage':''}">${inline?'':'<div class="rvhd"><h3 style="margin:0">Portfolio review <span class="tag">comments and rationale</span></h3><button id="rvx" title="Close">✕</button></div>'}<div class="rvbody">
      <div class="seg rvseg">${ctx.holdings&&ctx.holdings.length?seg('pf','This portfolio'+(ctx.pname?': '+esc(ctx.pname):'')):''}${seg('up','Upload Excel')}${seg('tx','Type names')}</div>
      ${st.src==='up'?`<div class="rvin"><input type="file" id="rvfile" accept=".xlsx"><p class="mut" style="margin:6px 0 0;font-size:12px">Your file stays in this browser; nothing is uploaded. It needs your usual stock sheet (header row with "Name of Stock") with the name and quantity of each holding. Sector and category come from our database and the price is the previous day's close (not a live price), written into your sheet; the Sector and Category tables are rebuilt and Comments and Rationale are filled in, in the same layout.</p></div>`:''}
      ${st.src==='tx'?`<div class="rvin"><textarea id="rvtx" rows="6" placeholder="One per line: name or symbol, quantity (optional)&#10;Infosys, 100&#10;HDFC Bank, 250"></textarea><input id="rvhold" placeholder="Holder name (optional)" value="${esc(st.holder)}" style="margin-top:6px"><button id="rvgo" class="primary" style="margin-top:6px">Load data</button></div>`:''}
      ${st.src==='pf'?`<div class="rvin"><input id="rvhold" placeholder="Holder name (optional)" value="${esc(st.holder)}"><button id="rvgo" class="primary" style="margin-left:6px">Load data</button><p class="mut" style="margin:6px 0 0;font-size:12px">Uses the holdings and quantities saved in the portfolio you have selected on the Testing tab, priced at the previous day's close. Mutual funds are left out; this sheet is for stocks and ETFs.</p></div>`:''}
      ${st.msg?`<p class="${st.busy||/^Filled/.test(st.msg)?'mut':'neg'}" style="margin:8px 0">${esc(st.msg)}</p>`:''}${body}</div></div>`;
    if(!inline){ov.querySelector('#rvx').onclick=close;ov.onmousedown=e=>{if(e.target===ov)close()}}
    ov.querySelectorAll('.rvseg button').forEach(b=>b.onclick=()=>{st.src=b.dataset.src;st.rows=[];st.loaded=false;st.book=null;st.msg='';paint()});
    const fi=ov.querySelector('#rvfile');if(fi)fi.onchange=()=>fi.files[0]&&readFile(fi.files[0]);
    const go=ov.querySelector('#rvgo');if(go)go.onclick=()=>{st.holder=(ov.querySelector('#rvhold').value||'').trim();const raw=st.src==='pf'?fromPf():fromText(ov.querySelector('#rvtx').value);if(!raw.length){st.msg='Nothing to load: add at least one holding.';paint();return}st.book=null;build(raw)};
    const cp=ov.querySelector('#rvcopy');if(cp)cp.onclick=copy;const ap=ov.querySelector('#rvapply');if(ap)ap.onclick=apply;const dl=ov.querySelector('#rvdl');if(dl)dl.onclick=download;
    ov.querySelectorAll('tr[data-id]').forEach(tr=>{const r=st.rows.find(z=>z.id===tr.dataset.id);tr.querySelector('.rvc').oninput=e=>{r.c=e.target.value};tr.querySelector('.rvl').oninput=e=>{r.l=e.target.value}});
    const bd=ov.querySelector('.rvbody');if(bd)bd.scrollTop=keepScroll;
  }
  paint();
  if(st.src==='pf'&&false)ov.querySelector('#rvgo').click();
}

window.rvOpen=rvOpen;
async function portfolioPage(selId){
  if(!(window.TL_AUTH&&window.TL_AUTH.in&&window.TL_AUTH.in())){view.innerHTML='<h2 style="margin:4px 0 2px">Portfolios</h2><div class="card"><p style="margin:0 0 10px">Portfolios are private. Sign in with an approved account to view them.</p><button id="pfsign" class="primary">Sign in</button></div>';const sb=$('#pfsign');if(sb)sb.onclick=()=>{try{window.TL_AUTH.open('in')}catch(e){const a=document.getElementById('acct');if(a)a.click()}};return}
  try{await liveLoad()}catch(e){}
  const [PE,PM]=await Promise.all([get('data/mf/etf.json','json').catch(()=>null),get('data/mf/index.json','json').catch(()=>null)]);
  const ETm={},MFm={};((PE&&PE.rows)||[]).forEach(r=>ETm[r.s]=r);((PM&&PM.rows)||[]).forEach(r=>MFm[r.c]=r);
  const todayS=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),tNow=Date.parse(todayS+'T00:00:00Z');
  const nm={};(D.uni||[]).forEach(u=>nm[u.symbol]=u.company);Object.values(ETm).forEach(r=>nm[r.s]=r.n);Object.values(MFm).forEach(r=>nm[r.c]=r.n+(r.p==='D'?' (Direct)':' (Regular)'));
  const kindOf=s=>ETm[s]?'ETF':MFm[s]?'MF':'',hrefOf=s=>ETm[s]?'#/etf/'+encodeURIComponent(s):MFm[s]?'#/mf/'+s:'#/stock/'+encodeURIComponent(s);
  const priceOf=s=>{const r=D.rsk&&D.rsk[s],v=r?parseFloat(r.price):NaN;if(isFinite(v)&&v>0)return v;const e=ETm[s];if(e&&e.px>0)return e.px;const m=MFm[s];return m&&m.nav>0?m.nav:null};
  const LX=liveSrc(),src=LX&&new Date(LX.t).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})===todayS?'live as of '+new Date(LX.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'})+' IST':'the latest close';
  const resolveAny=t=>{t=(t||'').trim();const sx=resolve(t);if(sx)return sx;const e=t.toUpperCase();if(ETm[e])return e;return MFm[t]?t:null};
  const resolve=t=>{t=(t||'').trim();if(!t)return null;const U=D.uni||[],up=t.toUpperCase(),u=U.find(x=>x.symbol.toUpperCase()===up);if(u)return u.symbol;const l=t.toLowerCase(),c=U.filter(x=>(x.company||'').toLowerCase().includes(l));if(c.length===1)return c[0].symbol;const st=c.filter(x=>x.company.toLowerCase().startsWith(l));return st.length===1?st[0].symbol:null};
  const inr=v=>v==null?'–':(v<0?'-':'')+'₹'+T.fmt(Math.abs(v),Math.abs(v)<1000?2:0),pc=v=>v==null?'–':`<span class="${cls(v)}">${v>0?'+':''}${T.fmt(v,2)}%</span>`;
  const canEdit=()=>true;
  const MSG={nocfg:'Shared portfolios need the Supabase project from the login setup (see SETUP-PORTFOLIOS.md).',notable:'The shared portfolio table is not set up yet. Run the SQL in SETUP-PORTFOLIOS.md once in Supabase, then reload this page.',denied:'This account is not on the approved list, or the sign-in has expired. Sign in again, or ask the admin to add your email.',signin:'Your sign-in has expired. Sign in again (account icon, top right) and retry.'};
  const msg=e=>MSG[e.message]||'Could not reach the portfolio database ('+e.message+'). Try again in a moment.';
  const S={list:[],cur:null,open:new Set()};
  view.innerHTML='<h2 style="margin:4px 0 2px">Portfolios</h2><p class="mut">Loading…</p>';
  const load=async()=>{S.list=((await pfApi('GET','?select=id,name,holdings,updated_at&order=name.asc'))||[]).sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||''));S.cur=S.list.find(x=>x.id===selId)||S.list[0]||null};
  try{await load()}catch(e){view.innerHTML=`<h2 style="margin:4px 0 2px">Portfolios</h2><div class="card"><p class="neg" style="margin:0">${esc(msg(e))}</p></div>`;return}
  const err=t=>{const e=$('#pferr');if(e)e.textContent=t||''};
  const go=id=>{const h='#/portfolio'+(id?'/'+id:'');if(location.hash===h)portfolioPage(id);else location.hash=h};
  const mutate=async fn=>{const rows=await pfApi('GET','?select=holdings&id=eq.'+S.cur.id),h=fn((rows&&rows[0]&&rows[0].holdings)||[]),out=await pfApi('PATCH','?id=eq.'+S.cur.id,{holdings:h,updated_at:new Date().toISOString()},true);S.cur.holdings=out&&out[0]?out[0].holdings:h;S.cur.updated_at=new Date().toISOString()};
  const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
  const calc=()=>{
    const H=(S.cur&&S.cur.holdings)||[],tdays=d=>d?(tNow-Date.parse(d+'T00:00:00Z'))/864e5:null;
    const R=H.map(h=>{const px=priceOf(h.s),inv=h.p*h.q,val=px!=null?px*h.q:null,ret=px!=null?(px/h.p-1)*100:null,days=tdays(h.d),cagr=ret!=null&&days!=null&&days>=365?((px/h.p)**(365/days)-1)*100:null;return {id:h.id,s:h.s,p:h.p,q:h.q,d:h.d||'',px,inv,val,pl:val!=null?val-inv:null,ret,days,cagr}});
    const irrOf={};[...new Set(R.map(r=>r.s))].forEach(s=>{const L=R.filter(r=>r.s===s&&r.d&&r.val!=null);if(!L.length)return;const t0=Math.max(...L.map(r=>r.days));if(t0<365)return;irrOf[s]=pfXirr(L.map(r=>[t0-r.days,-r.inv]).concat([[t0,L.reduce((a,r)=>a+r.val,0)]]))});
    const P=R.filter(r=>r.val!=null),inv=P.reduce((a,r)=>a+r.inv,0),val=P.reduce((a,r)=>a+r.val,0),pl=val-inv,ret=inv>0?(val/inv-1)*100:null;
    const DL=P.filter(r=>r.d),t0=DL.length?Math.max(...DL.map(r=>r.days)):0;let xirr=null,cagr=null;
    if(DL.length&&t0>=365){xirr=pfXirr(DL.map(r=>[t0-r.days,-r.inv]).concat([[t0,DL.reduce((a,r)=>a+r.val,0)]]));
      const di=DL.reduce((a,r)=>a+r.inv,0),dv=DL.reduce((a,r)=>a+r.val,0),yw=DL.reduce((a,r)=>a+r.inv*r.days,0)/di/365;cagr=yw>=1&&di>0?((dv/di)**(1/yw)-1)*100:null}
    const nUndated=P.filter(r=>!r.d).length,nNoPx=R.length-P.length,ed=canEdit();
    const tile2=(k,v,sub)=>`<div class="tile"><div class="k">${k}</div><div class="v">${v}</div>${sub?`<div class="k" style="font-size:11px;font-weight:400;margin-top:2px">${sub}</div>`:''}</div>`;
    const lotRow=(r,sub)=>`<tr${sub?' class="sub" style="background:var(--bg)"':''}><td style="text-align:left${sub?';padding-left:34px':''}">${sub?'<span class="mut" style="font-size:12px">Purchase</span>':`<a href="${hrefOf(r.s)}"><b>${esc(MFm[r.s]?(nm[r.s]||r.s).slice(0,34):r.s)}</b></a><div class="mut" style="font-size:11px">${esc(((kindOf(r.s)&&!MFm[r.s]?kindOf(r.s)+' · ':MFm[r.s]?'MF · ':'')+(MFm[r.s]?(MFm[r.s].a||''):(nm[r.s]||''))).slice(0,40))}</div>`}</td><td class="num">${T.fmt(r.q,0)}</td><td class="num">${inr(r.p)}</td><td class="num">${r.d?esc(new Date(r.d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})):'<span class="mut">–</span>'}</td><td class="num">${inr(r.inv)}</td><td class="num">${inr(r.px)}</td><td class="num">${inr(r.val)}</td><td class="num ${cls(r.pl)}">${r.pl==null?'–':(r.pl>0?'+':'')+inr(r.pl)}</td><td class="num">${pc(r.ret)}</td><td class="num">${pc(r.cagr)}</td><td class="num">${pc(irrOf[r.s])}</td>${ed?`<td style="white-space:nowrap"><button class="pfedit" data-id="${esc(r.id)}" title="Edit this holding" style="padding:2px 8px">✎</button> <button class="pfdel" data-id="${esc(r.id)}" title="Remove this holding" style="padding:2px 8px">✕</button></td>`:''}</tr>`;
    const G=[],gm=new Map();R.forEach(r=>{if(!gm.has(r.s)){const g={s:r.s,L:[]};gm.set(r.s,g);G.push(g)}gm.get(r.s).L.push(r)});
    const fd=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
    const rows=G.map(g=>{
      if(g.L.length===1)return lotRow(g.L[0]);
      const q=g.L.reduce((a,x)=>a+x.q,0),gi=g.L.reduce((a,x)=>a+x.inv,0),px=g.L[0].px,gv=px!=null?px*q:null,avg=gi/q,gret=px!=null?(px/avg-1)*100:null;
      const DLg=g.L.filter(x=>x.d&&x.val!=null);let gc=null;
      if(DLg.length){const di=DLg.reduce((a,x)=>a+x.inv,0),dv=DLg.reduce((a,x)=>a+x.val,0),yw=DLg.reduce((a,x)=>a+x.inv*x.days,0)/di/365;gc=yw>=1&&di>0?((dv/di)**(1/yw)-1)*100:null}
      const dated=g.L.filter(x=>x.d).map(x=>x.d).sort(),open=S.open.has(g.s);
      const sum=`<tr><td style="text-align:left"><button class="pfx" data-s="${esc(g.s)}" title="${open?'Hide':'Show'} each purchase" style="padding:0 6px;margin-right:6px;font-size:11px">${open?'▾':'▸'}</button><a href="${hrefOf(g.s)}"><b>${esc(MFm[g.s]?(nm[g.s]||g.s).slice(0,34):g.s)}</b></a><span class="mut" style="font-size:11px"> · ${g.L.length} buys</span><div class="mut" style="font-size:11px;padding-left:30px">${esc(((kindOf(g.s)&&!MFm[g.s]?kindOf(g.s)+' · ':MFm[g.s]?'MF · ':'')+(MFm[g.s]?(MFm[g.s].a||''):(nm[g.s]||''))).slice(0,40))}</div></td><td class="num">${T.fmt(q,0)}</td><td class="num" title="Average price paid">${inr(avg)}</td><td class="num">${dated.length?`<span class="mut" style="font-size:12px">from ${esc(fd(dated[0]))}</span>`:'<span class="mut">–</span>'}</td><td class="num">${inr(gi)}</td><td class="num">${inr(px)}</td><td class="num">${inr(gv)}</td><td class="num ${cls(gv!=null?gv-gi:null)}">${gv==null?'–':(gv-gi>0?'+':'')+inr(gv-gi)}</td><td class="num">${pc(gret)}</td><td class="num">${pc(gc)}</td><td class="num">${pc(irrOf[g.s])}</td>${ed?'<td></td>':''}</tr>`;
      return sum+(open?g.L.map(x=>lotRow(x,true)).join(''):'');
    }).join('');
    const tot=R.length?`<tr style="font-weight:700"><td style="text-align:left">Total</td><td></td><td></td><td></td><td class="num">${inr(inv)}</td><td></td><td class="num">${inr(val)}</td><td class="num ${cls(pl)}">${(pl>0?'+':'')+inr(pl)}</td><td class="num">${pc(ret)}</td><td class="num">${pc(cagr)}</td><td class="num">${pc(xirr)}</td>${ed?'<td></td>':''}</tr>`:'';
    const tl=$('#pftiles');if(tl)tl.innerHTML=R.length?`<div class="tiles">${tile2('Invested',inr(inv))}${tile2('Current value',inr(val))}${tile2('Profit / loss',`<span class="${cls(pl)}">${(pl>0?'+':'')+inr(pl)}</span>`)}${tile2('Return',pc(ret))}${tile2('CAGR',pc(cagr),'weighted by how long each rupee was invested')}${tile2('IRR (XIRR)',pc(xirr),'uses every buy date and amount')}</div>`:'';
    $('#pfout').innerHTML=R.length?`<div class="card" style="padding:0;overflow-x:auto;max-height:none"><table class="peer"><thead><tr><th style="text-align:left">Holding</th><th class="num">Qty / units</th><th class="num">Buy price / NAV</th><th class="num">Buy date</th><th class="num">Invested</th><th class="num">Price now</th><th class="num">Value</th><th class="num">Profit / loss</th><th class="num">Return</th><th class="num">CAGR</th><th class="num">IRR</th>${ed?'<th></th>':''}</tr></thead><tbody>${rows}${tot}</tbody></table></div>
      <p class="mut" style="font-size:12px;margin:8px 0 0">Stock prices are ${esc(src)}; ETF prices are the last NSE close and mutual funds use the latest NAV. A holding bought more than once is one line with the total quantity and the average price; open it with ▸ to see, edit or remove each purchase. Return is the gain on what was paid. CAGR and IRR are yearly rates and need a buy date at least one year ago; a shorter holding shows a dash. For a single purchase CAGR and IRR are the same number; they differ when the same stock is bought more than once, because IRR uses every date and amount.${nUndated?' '+nUndated+' holding'+(nUndated>1?'s':'')+' without a buy date '+(nUndated>1?'are':'is')+' in Return but not in the portfolio CAGR or IRR.':''}${nNoPx?' '+nNoPx+' holding'+(nNoPx>1?'s':'')+' with no current price '+(nNoPx>1?'are':'is')+' left out of the totals.':''}</p>`:`<div class="card"><p class="mut" style="margin:0">${S.cur?(ed?'No holdings yet. Use the Add stock button with the price paid and the number of shares. The buy date is optional, but CAGR and IRR need it.':'No holdings in this portfolio yet.'):''}</p></div>`;
    document.querySelectorAll('.pfdel').forEach(b=>b.onclick=async()=>{try{await mutate(h=>h.filter(x=>x.id!==b.dataset.id));err('');calc()}catch(e){err(msg(e))}});
    document.querySelectorAll('.pfx').forEach(b=>b.onclick=()=>{const k=b.dataset.s;if(S.open.has(k))S.open.delete(k);else S.open.add(k);calc()});
    document.querySelectorAll('.pfedit').forEach(b=>b.onclick=()=>{
      const id=b.dataset.id,h=((S.cur&&S.cur.holdings)||[]).find(x=>x.id===id);if(!h)return;
      const lb='display:grid;gap:3px;font-size:12px;color:var(--m)';
      b.closest('tr').innerHTML=`<td colspan="12"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;padding:6px 2px">
        <label style="flex:2 1 200px;${lb}">Symbol or scheme code<input id="efs" list="pfl" value="${esc(h.s)}" autocomplete="off"></label>
        <label style="flex:1 1 110px;${lb}">Buy price (₹)<input id="efp" type="number" min="0" step="any" value="${h.p}"></label>
        <label style="flex:1 1 90px;${lb}">Quantity<input id="efq" type="number" min="0" step="any" value="${h.q}"></label>
        <label style="flex:1 1 140px;${lb}">Buy date (optional)<input id="efd" type="date" max="${todayS}" value="${esc(h.d||'')}"></label>
        <button id="efsave" class="primary">Save</button><button id="efcan">Cancel</button></div></td>`;
      $('#efcan').onclick=()=>{err('');calc()};
      $('#efsave').onclick=async()=>{const ns=resolveAny($('#efs').value),np=parseFloat($('#efp').value),nq=parseFloat($('#efq').value),nd=$('#efd').value;
        if(!ns)return err('Type the exact stock or ETF symbol, or the fund scheme code.');if(!(np>0))return err('Enter the price paid per share or unit.');if(!(nq>0))return err('Enter the quantity.');if(nd&&nd>todayS)return err('The buy date cannot be in the future.');
        try{await mutate(hh=>hh.map(x=>x.id===id?{id:x.id,s:ns,p:np,q:nq,d:nd||''}:x));err('');calc()}catch(e){err(msg(e))}};
    });
    paintCards();
  };
  let legacy=pfLoad();
  if(legacy.length){   // already moved? if some shared portfolio holds all of these exact holdings, the old copy is just a leftover
    const key=x=>[x.s,+x.p,+x.q,x.d||''].join('|'),have=new Map();
    const done=S.list.some(pf=>{have.clear();(pf.holdings||[]).forEach(h=>have.set(key(h),(have.get(key(h))||0)+1));return legacy.every(x=>{const n=have.get(key(x))||0;if(!n)return false;have.set(key(x),n-1);return true})});
    if(done){lsSet('portfolio',[]);legacy=[]}
  }
  const names=S.list.map(x=>x.name);
  view.innerHTML=`<h2 style="margin:4px 0 2px">Portfolios</h2><p class="mut" style="margin:0 0 14px">Shared portfolios with return, CAGR and IRR. Every approved user sees and can change the same portfolios; the public cannot see them.</p>
  <div class="seg" id="pftabs" style="margin:0 0 14px;justify-self:start"><button type="button" data-t="t" class="${window._pftab==='r'?'':'on'}">Testing</button><button type="button" data-t="r" class="${window._pftab==='r'?'on':''}">Portfolio Review</button></div>
  <div id="pftestw"${window._pftab==='r'?' hidden':''}>
  <div id="pfcards" class="pfcards"></div>
  ${S.cur?`<div style="display:flex;flex-wrap:wrap;gap:14px 18px;align-items:flex-start;margin-top:12px"><div id="pftiles" style="flex:1 1 520px;min-width:0"></div>${canEdit()?'<div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;margin-left:auto"><button id="pfaddb" class="primary" style="padding:7px 18px">+ Add holding</button><span id="pflast" class="mut" style="font-size:12px"></span></div>':''}</div>`:''}
  ${canEdit()&&legacy.length?`<div class="card" style="margin-top:10px;padding:8px 12px"><p style="margin:0;font-size:13px">You have ${legacy.length} holding${legacy.length>1?'s':''} saved only on this device from before. <button id="pfimp" style="font-size:12px">Move them into a shared portfolio</button></p></div>`:''}
  <datalist id="pfl">${(D.uni||[]).map(u=>`<option value="${esc(u.symbol)}">${esc(u.company||'')}</option>`).join('')}</datalist>
  <p id="pferr" class="neg" style="margin:8px 0 0;font-size:13px"></p><div id="pfout" style="margin-top:6px"></div></div>
  <div id="pfrvw"${window._pftab==='r'?'':' hidden'}></div>`;
  if(!document.getElementById('pfcss')){const st=document.createElement('style');st.id='pfcss';st.textContent='.pfcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}.pfc{background:var(--p);border:1px solid var(--b);border-radius:12px;padding:12px 14px;cursor:pointer;min-height:92px;display:flex;flex-direction:column;gap:2px}.pfc:hover{border-color:var(--g,#0f6e4a)}.pfc.on{border:2px solid var(--g,#0f6e4a);padding:11px 13px;box-shadow:0 1px 6px rgba(0,0,0,.06)}.pfc.new{align-items:center;justify-content:center;border-style:dashed;font-weight:700;color:var(--g,#0f6e4a)}.pfn{display:flex;justify-content:space-between;align-items:center;gap:6px;font-weight:600;font-size:14px}.pfn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pfpen{border:0;background:transparent;cursor:pointer;font-size:15px;padding:0 2px;color:var(--m)}.pfv{font-size:20px;font-weight:700}.pfr{font-size:13px;font-weight:600}.pfm{font-size:11px;color:var(--m);margin-top:auto}';document.head.appendChild(st)}
  const mk=async(name,holdings)=>{const out=await pfApi('POST','',{name,holdings:holdings||[]},true);return out&&out[0]&&out[0].id};
  const newP=async()=>{const n=(prompt('Name for the new portfolio (shared with every approved user):')||'').trim();if(!n)return;if(names.some(x=>x.toLowerCase()===n.toLowerCase())){err('A portfolio with that name already exists.');return}try{const id=await mk(n);go(id)}catch(e){err(msg(e))}};
  const renameP=async()=>{const n=(prompt('New name for this portfolio:',S.cur.name)||'').trim();if(!n||n===S.cur.name)return;if(names.some(x=>x.toLowerCase()===n.toLowerCase())){err('A portfolio with that name already exists.');return}try{await pfApi('PATCH','?id=eq.'+S.cur.id,{name:n,updated_at:new Date().toISOString()},true);portfolioPage(S.cur.id)}catch(e){err(msg(e))}};
  const paintCards=()=>{
    const box=$('#pfcards');if(!box)return;
    const L=S.list.slice().sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||''));
    const card=x=>{const H=x.holdings||[];let inv=0,val=0;H.forEach(h=>{const px=priceOf(h.s);if(px!=null){inv+=h.p*h.q;val+=px*h.q}});const ret=inv>0?(val/inv-1)*100:null,on=S.cur&&x.id===S.cur.id;
      const ed=x.updated_at?new Date(x.updated_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}):'';
      return `<div class="pfc${on?' on':''}" data-id="${esc(x.id)}"><div class="pfn"><span title="${esc(x.name)}">${esc(x.name)}</span>${on&&canEdit()?'<span style="display:flex;gap:2px"><button class="pfpen pfren" title="Rename this portfolio">✎</button><button class="pfpen pfdelb" title="Delete this portfolio"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg></button></span>':''}</div><div class="pfv">${H.length?inr(val):'–'}</div><div class="pfr">${H.length?pc(ret):'<span class="mut">no holdings yet</span>'}</div><div class="pfm">${H.length} holding${H.length===1?'':'s'}${ed?' · edited '+esc(ed):''}</div></div>`};
    box.innerHTML=(canEdit()?'<div class="pfc new" id="pfnew">+ New portfolio</div>':'')+L.map(card).join('');
    const nb=$('#pfnew');if(nb)nb.onclick=newP;
    box.querySelectorAll('.pfc[data-id]').forEach(c=>c.onclick=()=>{if(!S.cur||c.dataset.id!==S.cur.id)go(c.dataset.id)});
    const pn=box.querySelector('.pfren');if(pn)pn.onclick=e=>{e.stopPropagation();renameP()};
    const pd=box.querySelector('.pfdelb');if(pd)pd.onclick=e=>{e.stopPropagation();delP()};
    const lc=$('#pflast');if(lc)lc.textContent=S.cur&&S.cur.updated_at?'Last changed '+new Date(S.cur.updated_at).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST':'';
  };
  const delP=async()=>{if(!confirm('Delete the portfolio "'+S.cur.name+'" and all its holdings for every approved user?'))return;try{await pfApi('DELETE','?id=eq.'+S.cur.id,null,true);go('')}catch(e){err(msg(e))}};
  const im=$('#pfimp');if(im)im.onclick=async()=>{const n=(prompt('Name for the shared portfolio:','Imported portfolio')||'').trim();if(!n)return;try{const id=await mk(n,legacy.map(x=>({id:newId(),s:x.s,p:x.p,q:x.q,d:x.d||''})));lsSet('portfolio',[]);go(id)}catch(e){err(msg(e))}};
  const openAdd=()=>{
    const ov=document.createElement('div');ov.id='pfmodal';ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px';
    const lb='display:grid;gap:4px;font-size:13px;color:var(--m)';
    const TY={s:{lab:'Stock',ph:'Search by symbol or company, e.g. TCS',px:'Buy price (₹)',qty:'Quantity'},e:{lab:'ETF',ph:'Search by symbol or name, e.g. NIFTYBEES',px:'Buy price (₹)',qty:'Quantity'},m:{lab:'Mutual fund',ph:'Search by fund name, e.g. HDFC Flexi Cap',px:'Buy NAV (₹)',qty:'Units'}};
    ov.innerHTML=`<style>#pfmodal input{width:100%;box-sizing:border-box;min-width:0}#pfmodal label{min-width:0}#pfsg{position:absolute;left:0;right:0;top:100%;z-index:5;background:var(--p);border:1px solid var(--b);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.16);max-height:260px;overflow:auto;margin-top:2px}#pfsg div{padding:8px 12px;cursor:pointer;border-bottom:1px solid var(--b)}#pfsg div:last-child{border-bottom:0}#pfsg div:hover,#pfsg div.on{background:var(--hv,var(--brand2))}#pfsg small{display:block;color:var(--m);font-size:11.5px}</style><div class="card" style="width:100%;max-width:480px;margin:0;box-shadow:0 10px 40px rgba(0,0,0,.25)"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h3 style="margin:0">Add holding to ${esc(S.cur.name)}</h3><button id="pfmx" title="Close" style="padding:2px 9px">✕</button></div>
      <div style="display:grid;gap:12px">
       <div class="seg" id="pfty" style="justify-self:start">${['s','e','m'].map(k=>`<button type="button" data-ty="${k}" class="${k==='s'?'on':''}">${TY[k].lab==='Mutual fund'?'Mutual fund':TY[k].lab}</button>`).join('')}</div>
       <div style="position:relative"><label style="${lb}"><span id="pfslab">Stock</span><input id="pfs" placeholder="${TY.s.ph}" autocomplete="off"></label><div id="pfsg" hidden></div></div><div id="pfinfo" class="mut" style="font-size:12px;margin-top:-6px;min-height:16px"></div>
       <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><label style="${lb}"><span id="pfplab">Buy price (₹)</span><input id="pfp" type="number" min="0" step="any" inputmode="decimal"></label><label style="${lb}"><span id="pfqlab">Quantity</span><input id="pfq" type="number" min="0" step="any" inputmode="decimal"></label></div>
       <label style="${lb}">Buy date (optional)<input id="pfd" type="date" max="${todayS}"></label>
       <p id="pfmerr" class="neg" style="margin:0;font-size:13px;min-height:16px"></p>
       <div style="display:flex;gap:8px;justify-content:flex-end"><button id="pfmc">Cancel</button><button id="pfadd" class="primary" style="padding:7px 22px">Add</button></div></div></div>`;
    document.body.appendChild(ov);
    let ty='s',sel=null,items=[],cur=-1;
    const close=()=>{ov.remove();document.removeEventListener('keydown',esc_)},esc_=e=>{if(e.key==='Escape')close()},me=t=>{$('#pfmerr').textContent=t||''};
    document.addEventListener('keydown',esc_);ov.addEventListener('mousedown',e=>{if(e.target===ov)close()});
    $('#pfmx').onclick=close;$('#pfmc').onclick=close;
    const sugg=q=>{q=q.trim().toLowerCase();if(!q)return [];const tk=q.split(/\s+/),hit=x=>tk.every(t=>x.includes(t)),st=x=>x.toLowerCase().startsWith(q)?0:1;
      if(ty==='s')return (D.uni||[]).filter(u=>hit((u.symbol+' '+(u.company||'')).toLowerCase())).sort((a,b)=>st(a.symbol)-st(b.symbol)).slice(0,8).map(u=>({s:u.symbol,t:u.symbol,sub:u.company||''}));
      if(ty==='e'){const qn=q.replace(/\s+/g,''),sc=r=>{const y=r.s.toLowerCase();return y===qn?0:y.startsWith(qn)?1:y.includes(qn)?2:r.n.toLowerCase().startsWith(q)?3:4};return Object.values(ETm).filter(r=>hit((r.s+' '+r.n).toLowerCase())||r.s.toLowerCase().includes(qn)).sort((a,b)=>sc(a)-sc(b)||(b.tv||0)-(a.tv||0)).slice(0,8).map(r=>({s:r.s,t:r.s,sub:r.n}))}
      return Object.values(MFm).filter(r=>hit((r.n+' '+(r.a||'')).toLowerCase())).sort((a,b)=>st(a.n)-st(b.n)||(b.p==='D')-(a.p==='D')||(b.y3??-1e9)-(a.y3??-1e9)).slice(0,8).map(r=>({s:r.c,t:r.n,sub:(r.p==='D'?'Direct':'Regular')+' plan · '+(r.a||'')}))};
    const info=()=>{const sy=sel?sel.s:null,px=sy&&priceOf(sy);$('#pfinfo').textContent=sy?((nm[sy]||sy)+(px!=null?(ty==='m'?' · NAV now ':' · price now ')+inr(px):'')):''};
    const paintS=()=>{const box=$('#pfsg');box.innerHTML=items.map((x,i)=>`<div data-i="${i}" class="${i===cur?'on':''}"><b>${esc(x.t)}</b><small>${esc(x.sub)}</small></div>`).join('');box.hidden=!items.length;box.querySelectorAll('div').forEach(d=>d.onmousedown=e=>{e.preventDefault();pick(+d.dataset.i)})};
    const pick=i=>{const x=items[i];if(!x)return;sel=x;$('#pfs').value=x.t;items=[];cur=-1;paintS();info();$('#pfp').focus()};
    const setTy=k=>{ty=k;sel=null;items=[];cur=-1;paintS();$('#pfs').value='';$('#pfs').placeholder=TY[k].ph;$('#pfslab').textContent=TY[k].lab;$('#pfplab').textContent=TY[k].px;$('#pfqlab').textContent=TY[k].qty;document.querySelectorAll('#pfty button').forEach(b=>b.classList.toggle('on',b.dataset.ty===k));info();me('');$('#pfs').focus()};
    document.querySelectorAll('#pfty button').forEach(b=>b.onclick=()=>setTy(b.dataset.ty));
    $('#pfs').addEventListener('input',()=>{sel=null;items=sugg($('#pfs').value);cur=items.length?0:-1;paintS();info()});
    $('#pfs').addEventListener('keydown',e=>{if(items.length){if(e.key==='ArrowDown'){cur=Math.min(items.length-1,cur+1);paintS();e.preventDefault();return}if(e.key==='ArrowUp'){cur=Math.max(0,cur-1);paintS();e.preventDefault();return}if(e.key==='Enter'){pick(cur<0?0:cur);e.preventDefault();return}}});
    const chosen=()=>{if(sel)return sel.s;const v=$('#pfs').value.trim();if(!v)return null;if(ty==='s')return resolve(v);if(ty==='e'){const u=v.toUpperCase();return ETm[u]?u:null}return MFm[v]?v:null};
    const doAdd=async()=>{const sy=chosen(),pr=parseFloat($('#pfp').value),q=parseFloat($('#pfq').value),d=$('#pfd').value;
      if(!sy)return me(ty==='m'?'Search for the fund and pick it from the list.':'Pick '+(ty==='e'?'an ETF':'a stock')+' from the list, or type its exact symbol.');if(!(pr>0))return me(ty==='m'?'Enter the NAV you paid per unit.':'Enter the price paid per share.');if(!(q>0))return me(ty==='m'?'Enter the number of units.':'Enter the quantity.');if(d&&d>todayS)return me('The buy date cannot be in the future.');
      try{await mutate(h=>h.concat([{id:newId(),s:sy,p:pr,q,d:d||''}]));close();err('');calc()}catch(e){me(msg(e))}};
    $('#pfadd').onclick=doAdd;['pfp','pfq','pfd'].forEach(id=>$('#'+id).addEventListener('keydown',e=>{if(e.key==='Enter')doAdd()}));
    $('#pfs').focus();
  };
  const ab=$('#pfaddb');if(ab)ab.onclick=openAdd;
  const rvMount=()=>{const w=$('#pfrvw');if(w&&!w.dataset.on){w.dataset.on='1';rvOpen({mount:w,get holdings(){return (S.cur&&S.cur.holdings)||[]},get pname(){return S.cur&&S.cur.name},ETm,MFm,nm,priceOf})}};
  const showTab=t=>{window._pftab=t;const tw=$('#pftestw'),rw=$('#pfrvw');if(tw)tw.hidden=t==='r';if(rw)rw.hidden=t!=='r';document.querySelectorAll('#pftabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));if(t==='r')rvMount()};
  document.querySelectorAll('#pftabs button').forEach(b=>b.onclick=()=>showTab(b.dataset.t));
  if(window._pftab==='r')rvMount();
  calc();
}
// "Portfolio" button in the header, to the left of the search box
(function(){
  const st=document.createElement('style');st.textContent='body.sitelock .topnav,body.sitelock .navrow,body.sitelock .searchbox,body.sitelock .modesw,body.sitelock .quote,body.sitelock .tape,body.sitelock footer.site{display:none!important}';document.head.appendChild(st);
  const put=()=>{const nav=document.getElementById('topnav');if(!nav)return false;if(nav.querySelector('a[data-k=portfolio]'))return true;const sup=[...nav.querySelectorAll('.nl')].find(x=>/support/i.test(x.textContent));const a=document.createElement('a');a.href='#/portfolio';a.dataset.k='portfolio';a.title='Portfolio';a.innerHTML='<svg class="ni" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/></svg><span class="t">Portfolio</span>';if(sup)nav.insertBefore(a,sup);else nav.appendChild(a);return true};
  if(!put())document.addEventListener('DOMContentLoaded',put);
})();
function research(){
  view.innerHTML=`<div class="rs"><h2>Company research</h2><p class="mut">Search any listed stock by name or symbol</p><div class="rsbox"><input id="rs-q" placeholder="e.g. Reliance, TCS, HDFC Bank" autocomplete="off"></div></div>`;
  const q=$('#rs-q');attachSuggest(q);q.focus();
  view.insertAdjacentHTML('beforeend','<div class="rsgrid"><div class="rscell lh"><h3 style="margin:26px 0 4px">Macro news</h3><p class="mut" style="margin:0 0 10px">Market-moving news in India and around the world. For news on one company, open the company and use its News tab.</p><div class="subtabs" id="msub"></div><div class="chips" id="mnav"></div></div><div class="rscell lb" id="mbody"><div class="skel" style="height:240px"></div></div><div class="rscell rh" id="evh"></div><div class="rscell rb" id="evbox"></div></div>');
  upEvents($('#evbox'),$('#evh'));
  macroNews();
}


// ---------- Quant (stock tab + Quant Lab) ----------
const FN={value:'Value',quality:'Quality',momentum:'Momentum',lowvol:'Low volatility',growth:'Growth',size:'Size'};
const FCOMP=['value','quality','momentum','lowvol','growth'];
const FHELP={value:'Earnings, book value, EV/EBITDA and free-cash-flow yields. Higher = cheaper.',quality:'ROE, ROCE, net margin, low debt, Piotroski score.',momentum:'12-month and 6-month price change, skipping the latest month.',lowvol:'Low 1-year volatility and low beta.',growth:'Revenue and net-income CAGR.',size:'Log market cap (information only, not in the composite).'};
let QW={value:25,quality:25,momentum:25,lowvol:25,growth:0};
try{const s=JSON.parse(localStorage.getItem('tl_qw')||'null');if(s&&typeof s.value==='number')QW=s}catch(e){}
const saveQW=()=>{try{localStorage.setItem('tl_qw',JSON.stringify(QW))}catch(e){}};
const qnone=(m)=>`<div class="card"><p class="mut">${m}</p></div>`;
const NOQ='Quant data is not available yet. Run the <b>Evening update</b> workflow in GitHub Actions with the part "quant".';
const qtile=(k,v,sub,c)=>`<div class="tile"><div class="k">${k}</div><div class="tv ${c||''}">${v}</div>${sub?`<div class="mut" style="font-size:11px">${sub}</div>`:''}</div>`;
const qleg=a=>`<div class="qleg">${a.map(x=>`<span><i style="background:${x[1]}"></i>${x[0]}</span>`).join('')}</div>`;
const pfx=v=>v==null?'–':(v>0?'+':'')+T.fmt(v,1)+'%';
function qComposite(F,w){
  const keys=FCOMP.filter(k=>(w[k]||0)>0),out={};
  for(const [s,x] of Object.entries(F.stocks)){let a=0,b=0;keys.forEach(k=>{const z=x.z[k];if(z!=null){a+=w[k]*z;b+=w[k]}});if(b>0&&keys.some(k=>x.z[k]!=null))out[s]=a/b}
  const v=Object.entries(out).sort((p,q)=>p[1]-q[1]),n=v.length,res={};
  v.forEach((e,i)=>{res[e[0]]={z:e[1],p:(i+.5)/n*100,rank:n-i,n}});
  return res;
}
function scatterChart(cv,pts,opt={}){   // pts: [{x,y,c,r,l}]
  const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;
  const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const L=52,R=14,Tp=10,B=30,xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
  let x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);const px=(x1-x0)*.08||1,py=(y1-y0)*.1||1;x0-=px;x1+=px;y0-=py;y1+=py;
  const X=v=>L+(w-L-R)*(v-x0)/(x1-x0),Y=v=>Tp+(h-Tp-B)*(1-(v-y0)/(y1-y0));
  ctx.font='11px system-ui';ctx.fillStyle='#8b94a3';ctx.strokeStyle='rgba(139,148,163,.25)';
  for(let k=0;k<=4;k++){const v=y0+(y1-y0)*k/4,y=Y(v);ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillText(T.fmt(v,opt.dec??1)+(opt.unit??'%'),2,y+4)}
  for(let k=0;k<=4;k++){const v=x0+(x1-x0)*k/4;ctx.fillText(T.fmt(v,opt.dec??1)+(opt.unit??'%'),X(v)-14,h-14)}
  ctx.fillText(opt.xl||'',L,h-2);
  const line=pts.filter(p=>p.line);ctx.strokeStyle=opt.lc||'#2f6fdb';ctx.lineWidth=1.6;ctx.beginPath();line.forEach((p,i)=>i?ctx.lineTo(X(p.x),Y(p.y)):ctx.moveTo(X(p.x),Y(p.y)));ctx.stroke();
  pts.filter(p=>!p.line).forEach(p=>{ctx.fillStyle=p.c||BRC();ctx.beginPath();ctx.arc(X(p.x),Y(p.y),p.r||4,0,7);ctx.fill();if(p.l){ctx.fillStyle='#8b94a3';ctx.fillText(p.l,X(p.x)+6,Y(p.y)-5)}});
  // hover: name the nearest dot that has a name (n) and open it on click if it has a link (h)
  if(pts.some(p=>p.n)){
    let tip=document.getElementById('sctip');if(!tip){tip=document.createElement('div');tip.id='sctip';tip.style.cssText='position:fixed;z-index:9999;pointer-events:none;background:var(--p);color:var(--t);border:1px solid var(--b);border-radius:8px;padding:7px 10px;font-size:12px;box-shadow:0 4px 14px rgba(0,0,0,.18);display:none;max-width:260px';document.body.appendChild(tip);const hide=()=>{tip.style.display='none'};window.addEventListener('hashchange',hide);window.addEventListener('scroll',hide,true);document.addEventListener('pointermove',e=>{if(tip.style.display!=='none'&&!(e.target&&e.target.id==='rkg'||e.target&&e.target.tagName==='CANVAS'))hide()},true)}
    const near=e=>{const r=cv.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;let b=null,bd=1e9;pts.forEach(p=>{if(p.line||!p.n)return;const d=Math.hypot(X(p.x)-mx,Y(p.y)-my);if(d<bd){bd=d;b=p}});return b&&bd<=(b.r||4)+9?b:null};
    cv.onpointermove=e=>{const p=near(e);if(!p){tip.style.display='none';cv.style.cursor='';return}cv.style.cursor=p.h?'pointer':'';tip.innerHTML=`<b>${esc(p.n)}</b><div class="mut">${opt.tx||'x'}: ${T.fmt(p.x,2)}${opt.tu||''} · ${opt.ty||'y'}: ${T.fmt(p.y,2)}${opt.tu||''}</div>`;tip.style.display='block';const tw=tip.offsetWidth;tip.style.left=Math.min(window.innerWidth-tw-8,e.clientX+14)+'px';tip.style.top=(e.clientY+14)+'px'};
    cv.onpointerleave=()=>{tip.style.display='none'};
    cv.onclick=e=>{const p=near(e);if(p&&p.h)location.hash=p.h};
  }
}
// ----- near-live prices (Groww, via the Live prices and order flow workflow; delayed by 5 to 10 minutes) -----
let LV=null;
let LVLAST=null;
async function liveLoad(){
  const u=window.LIVE_URL||'';if(!u)return null;
  if(Date.now()-(window._lvF||0)<20000&&(LV||LVLAST))return LV;   // several panels ask at once: one download is enough
  window._lvF=Date.now();
  try{const r=await fetch(u+'?t='+Math.floor(Date.now()/60000),{cache:'no-store'});if(!r.ok){LV=null;return null}
    const j=await r.json(),age=(Date.now()-Date.parse(j.t))/60000;LV=isFinite(age)&&age<=25?j:null;LVLAST=j&&j.s&&isFinite(age)?{j,age}:null}catch(e){LV=null;LVLAST=null}
  try{if(!SGEN){const m=await get('data/market_health.json','json');const g=m&&Date.parse(String(m.generated).replace(' ','T')+'Z');SGEN=isFinite(g)?g:0}}catch(e){}
  try{liveAdjAll()}catch(e){}
  return LV;
}
// newest live file: fresh (25 min) or, failing that, one from earlier today (up to 3 hours old)
// today's last live snapshot stays in use, however old, until the Evening update has stored a newer set of prices (data/market_health.json 'generated')
let SGEN=0;
function liveKeep(){if(!LVLAST)return false;const ist=t=>new Date(t).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),t=Date.parse(LVLAST.j.t);return isFinite(t)&&ist(t)===ist(Date.now())&&t>SGEN}
function liveSrc(){
  if(LV)return LV;return liveKeep()?LVLAST.j:null;
}
// live prices flow into the shared in-memory tables (risk summary and peers), so every page that reads them follows the live price.
// The stored values are kept in _o and restored first, so repeated calls never stack.
const NNv=v=>{const n=parseFloat(v);return isFinite(n)?n:null};
function liveAdjAll(){
  const X=liveSrc(),S=X&&X.s;
  Object.values((typeof D!=='undefined'&&D.rsk)||{}).forEach(r=>{
    const o=r._o||(r._o={price:r.price,pct_from_high:r.pct_from_high,pct_above_low:r.pct_above_low,high_52w:r.high_52w,low_52w:r.low_52w});
    r.price=o.price;r.pct_from_high=o.pct_from_high;r.pct_above_low=o.pct_above_low;r.high_52w=o.high_52w;r.low_52w=o.low_52w;
    const l=S&&S[r.symbol],p0=NNv(o.price);if(!l||l[0]==null||!p0||Math.abs(l[0]/p0-1)>0.25)return;
    const p=l[0];r.price=p;let hi=NNv(o.high_52w),lo=NNv(o.low_52w);
    if(hi!=null){hi=Math.max(hi,p);r.high_52w=hi;r.pct_from_high=((p/hi-1)*100).toFixed(1)}
    if(lo!=null){lo=Math.min(lo,p);r.low_52w=lo;r.pct_above_low=((p/lo-1)*100).toFixed(1)}
  });
  const P=cache['data/peers.json'];if(P&&P.stocks)liveAdjPeers(P);
}
function liveAdjPeers(P){
  const X=liveSrc(),S=X&&X.s;
  P.stocks.forEach(x=>{
    const o=x._o||(x._o={px:x.px,mc:x.mc,pe:x.pe,pb:x.pb,ev:x.ev});
    x.px=o.px;x.mc=o.mc;x.pe=o.pe;x.pb=o.pb;x.ev=o.ev;
    const l=S&&S[x.s];if(!l||l[0]==null||!o.px||Math.abs(l[0]/o.px-1)>0.25)return;
    const k=l[0]/o.px;x.px=l[0];
    if(o.mc!=null)x.mc=o.mc*k;if(o.pe!=null)x.pe=o.pe*k;if(o.pb!=null)x.pb=o.pb*k;
    if(o.ev!=null&&o.mc!=null&&x.ebitda&&x.nd!=null)x.ev=(o.mc*k+x.nd)/x.ebitda;
  });
}
function liveApply(s,eod){
  clearTimeout(window._lvT);
  const tick=async()=>{
    if(!/^#\/stock\//.test(location.hash)||decodeURIComponent(location.hash.split('/')[2]||'')!==s)return;
    await liveLoad();
    const LX=liveSrc(),row=LX&&LX.s&&LX.s[s];
    if(row&&row[0]!=null&&(row[4]||eod)){
      const p=row[0],base=row[4]||eod,d=p-base,pc=d/base*100,bp=view.querySelector('.pricerow .bigp'),ch=view.querySelector('.pricerow .chg'),k=view.querySelector('.pnote');
      const tm=new Date(LX.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}),agm=Math.round((Date.now()-Date.parse(LX.t))/60000);
      if(bp){bp.dataset.live='1';bp.removeAttribute('data-n');bp.textContent='₹'+T.fmt(p,2)}
      if(ch){ch.className='chg '+cls(pc);ch.textContent=`${d>=0?'+':''}${T.fmt(d,2)} (${pc>=0?'+':''}${T.fmt(pc,2)}%)`}
      else if(bp)bp.insertAdjacentHTML('afterend',`<span class="chg ${cls(pc)}">${d>=0?'+':''}${T.fmt(d,2)} (${pc>=0?'+':''}${T.fmt(pc,2)}%)</span>`);
      if(k)k.innerHTML=agm>25?`NSE · <b class="neg">Live price from ${tm} IST, ${agm} minutes old</b> · change is from the last close`:`NSE · <b class="pos">Live</b> as of ${tm} IST · about 5 to 10 minutes delayed · change is from the last close`;
      const mi=view.querySelector('.tabs .mini em'),mc=view.querySelector('.tabs .mini i');if(mi)mi.textContent='₹'+T.fmt(p,2);if(mc){mc.className=cls(pc);mc.textContent=`${pc>=0?'+':''}${T.fmt(pc,2)}%`}
    }
    window._lvT=setTimeout(tick,60000);
  };
  tick();
}

window.liveApply=liveApply;
// share of a normal day's volume expected to be done by a given time (own 15-minute profile when available, else flat across the session)
function dayFrac(tIso,prof){
  const t=new Date(new Date(tIso).toLocaleString('en-US',{timeZone:'Asia/Kolkata'})),m=t.getHours()*60+t.getMinutes()-(9*60+15),n=25;
  if(m<=0)return 0;if(m>=375)return 1;
  const p=(prof&&prof.length===n)?prof:Array(n).fill(1/n),k=Math.floor(m/15),part=(m%15)/15;
  let c=0;for(let i=0;i<k;i++)c+=p[i];return Math.min(1,c+p[k]*part);
}
// live movers on the market page
async function liveMovers(){
  const box=$('#lvm');if(!box)return;await liveLoad();if(!LV||!LV.s)return;
  const liq={};Object.values(D.rsk||{}).forEach(r=>{liq[r.symbol]=T.num(r.traded_cr)||0});
  const nm={};(D.uni||[]).forEach(u=>nm[u.symbol]=u.company);
  const rows=Object.entries(LV.s).filter(([k,v])=>v[0]!=null&&v[4]&&(liq[k]||0)>=10).map(([k,v])=>({s:k,p:v[0],c:(v[0]/v[4]-1)*100}));
  if(rows.length<20)return;rows.sort((a,b)=>b.c-a.c);
  const tm=new Date(LV.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
  const li=a=>a.map(r=>`<li><div><a href="#/stock/${esc(r.s)}"><b>${esc(r.s)}</b></a><div class="mut">${esc((nm[r.s]||'').slice(0,28))}</div></div><span class="${cls(r.c)}"><b>${r.c>=0?'+':''}${T.fmt(r.c,2)}%</b><div class="mut">₹${T.fmt(r.p,1)}</div></span></li>`).join('');
  box.innerHTML=`<div class="card"><h3>Live movers <span class="tag">${tm} IST · about 5 to 10 min delayed</span></h3><div class="ngrid"><div><h4 style="margin:0 0 4px">Top gainers</h4><ul class="news evl">${li(rows.slice(0,6))}</ul></div><div><h4 style="margin:0 0 4px">Top losers</h4><ul class="news evl">${li(rows.slice(-6).reverse())}</ul></div></div><p class="mut" style="font-size:12px;margin:8px 0 0">Change from the previous close, among stocks trading at least ₹10 crore a day.</p></div>`;
}

// ----- upcoming dates: market calendar (data/events_macro.csv, editable) + company dates (Yahoo, via the Morning and afternoon update workflow) -----
const EVT={Policy:'Policy',Holiday:'Holiday',Expiry:'F&O expiry',Budget:'Budget',Results:'Results'};
function evWhen(iso){const d=new Date(iso+'T00:00:00'),t=new Date();t.setHours(0,0,0,0);const n=Math.round((d-t)/864e5);
  return {txt:d.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'}),n,rel:n===0?'today':n===1?'tomorrow':n>1?'in '+n+' days':''}}
async function loadEvents(){
  const [cs,st]=await Promise.all([Promise.resolve(get('data/events_macro.csv')).catch(()=>null),Promise.resolve(get('data/events/stocks.json','json')).catch(()=>null)]);
  const today=new Date();today.setHours(0,0,0,0);const iso0=new Date(today.getTime()-today.getTimezoneOffset()*6e4).toISOString().slice(0,10);
  const mac=(cs?T.parseCSV(cs):[]).filter(r=>r.date&&r.date>=iso0).sort((a,b)=>a.date<b.date?-1:1);
  return {mac,st};
}
async function upEvents(box,head){   // market-wide dates only; company dates live on each company's page
  const {mac}=await loadEvents();if(!box)return;
  const row=r=>{const w=evWhen(r.date);return `<li><div><b>${esc(r.title)}</b><div class="mut">${w.txt}${w.rel?' · '+w.rel:''}</div></div><span class="tag">${esc(EVT[r.type]||r.type)}${r.status==='expected'?' · expected':''}</span></li>`};
  const hd=`<h3 style="margin:26px 0 4px">Upcoming dates</h3><p class="mut" style="margin:0 0 10px">Market-wide events. Results, dividend, buyback, split and bonus dates are on each company's Overview.</p>`;
  if(head)head.innerHTML=hd;
  box.innerHTML=(head?'':hd)+`<div class="card"><ul class="news evl">${mac.length?mac.slice(0,12).map(row).join(''):'<li class="mut">No dates loaded. Add rows to data/events_macro.csv.</li>'}</ul><p class="mut" style="font-size:12px;margin:10px 0 0">Policy dates are from the RBI and the US Federal Reserve. "Expected" dates (holidays, expiry, Budget) follow the usual pattern and can move, so check the exchange notice. You can add or fix rows in data/events_macro.csv.</p></div>`;
}

// ----- stock page: Overview summary (one compact card per model; details are in the other tabs) -----
async function ovSummary(s,c){
  const box=$('#ovsum');if(!box)return;
  const locked=isLocked(),L=(s[0]||'_').toUpperCase(),sh=/[A-Z]/.test(L)?L:'_';
  const g=p=>Promise.resolve(get(p,'json')).catch(()=>null);
  const none=Promise.resolve(null);
  const EV=loadEvents();
  const [Qd,F,PCA,MR,P,OFl,OFs,Nd]=await Promise.all([locked?none:g(`data/quant/${s}.json`),locked?none:g('data/quant/factors.json'),locked?none:g('data/quant/pca.json'),locked?none:g('data/quant/meanrev.json'),g('data/peers.json'),locked?none:g('data/orderflow.json'),locked?none:g(`data/orderflow/${s}.json`),g(`data/news/s_${sh}.json`)]);
  if(!$('#ovsum'))return;
  const num=v=>v!=null&&isFinite(v),f=(v,d=1)=>num(v)?T.fmt(v,d):'–';
  const kv=(k,v,cl='')=>`<div><div class="k">${k}</div><div class="v ${cl}" style="font-size:16px">${v}</div></div>`;
  const grp=(title,link,tag,inner)=>link==='quant'?'':`<div class="card ovg"><h3>${title}${tag?` <span class="tag">${tag}</span>`:''}${link?`<a class="link" href="#/stock/${esc(s)}/${link}">Details</a>`:''}</h3>${inner}</div>`;
  const cards=[];
  const V=(c.met&&c.met.valuation)||{},R=(c.met&&c.met.ratios)||{},G=(c.met&&c.met.growth)||{},M=c.met||{};
  // ---- valuation models
  const up=(fair)=>num(fair)&&c.price?(fair/c.price-1)*100:null;
  const vrow=(name,fair,tag)=>{const u=up(fair);return kv(name+(tag?` <span class="mut" style="font-size:11px">${esc(tag)}</span>`:''),num(fair)?`₹${f(fair,0)} <span class="${cls(u)}" style="font-size:12px">${u>=0?'+':''}${f(u,0)}%</span>`:'–')};
  let vr='';
  if(!locked){
    if(c.dcf){const r=T.recompute(c.dcf,{rf:A.rf/100,erp:A.erp/100,gT:A.g/100});vr+=vrow('DCF fair value',r?r.perShare:null,c.dcf.reliability)}
    if(c.fin){const r=T.finModel(c.fin,fx(c.fin,{rf:A.rf/100,erp:A.erp/100,g:A.g/100}));vr+=vrow('P/B–ROE fair value',r?r.fair:null,c.fin.subtype)}
    if(c.rl)vr+=vrow(c.rl.type==='reit'?'REIT fair value':'Realty NAV / share',c.rl.fair_value,c.rl.type);
  }
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  let grpS=[],medp={};
  if(me){const lv=['ind','sub','sec'].find(l=>me[l]&&P.stocks.filter(x=>x[l]===me[l]).length>=4)||'ind';grpS=P.stocks.filter(x=>me[lv]&&x[lv]===me[lv]);['pe','pb','ev','roe','roce','rg'].forEach(k=>medp[k]=medOf(grpS.map(x=>x[k])))}
  const prem=k=>{const v=me&&me[k],m=medp[k];if(!num(v)||!num(m)||!m)return '';const p=(v/m-1)*100;return ` <span class="${p>0?'neg':'pos'}" style="font-size:12px">${p>=0?'+':''}${f(p,0)}% vs peers</span>`};
  const mult=kv(peKind(V,M.latest_fy).l,(num(V.pe_used)?f(V.pe_used)+'x':'–')+prem('pe'))+kv('P/B',(num(V.pb)?f(V.pb,2)+'x':'–')+prem('pb'))+kv('EV/EBITDA',(num(V.ev_ebitda)?f(V.ev_ebitda)+'x':'–')+prem('ev'))+kv('FCF yield',num(V.fcf_yield_pct)?f(V.fcf_yield_pct)+'%':'–');
  cards.push(grp('Valuation','valuation',c.dcf?'DCF':c.fin?'Financials model':c.rl?'Realty / REIT':'',`<div class="grid">${locked?kv('Fair value models','<span class="mut" style="font-size:13px">Sign in to see</span>'):(vr||kv('Fair value','<span class="mut" style="font-size:13px">No model for this stock</span>'))}${mult}</div>`));
  // ---- financial health
  const pz=M.piotroski&&M.piotroski.score!=null?M.piotroski.score:null,az=M.altman_z2&&M.altman_z2.z!=null?M.altman_z2:null;
  cards.push(grp('Financial health','financials',M.latest_fy?'FY '+esc(M.latest_fy):'',`<div class="grid">${kv('ROE',num(R.roe_pct)?f(R.roe_pct)+'%':'–')}${kv('ROCE',num(R.roce_pct)?f(R.roce_pct)+'%':'–')}${kv('Net margin',num(R.net_margin_pct)?f(R.net_margin_pct)+'%':'–')}${kv('Debt/equity',num(R.debt_equity)?f(R.debt_equity,2):'–')}${kv('Revenue CAGR',num(G.revenue_cagr_pct)?f(G.revenue_cagr_pct)+'%':'–',cls(G.revenue_cagr_pct))}${kv('Net income CAGR',num(G.net_income_cagr_pct)?f(G.net_income_cagr_pct)+'%':'–',cls(G.net_income_cagr_pct))}${kv('Piotroski F-score',pz!=null?pz+' / 9':'–',pz!=null?(pz>=7?'pos':pz<=3?'neg':''):'')}${kv('Altman Z″',az?f(az.z,2)+' ('+esc(az.zone||'')+')':(M.type==='financial'?'n/a for financials':'–'))}</div>`));
  // ---- peers
  if(me&&grpS.length>=2){
    const rk=(k,hi)=>{const v=me[k];if(!num(v))return '–';const a=grpS.filter(x=>num(x[k])).map(x=>x[k]).sort((p,q)=>hi?q-p:p-q);return (a.indexOf(v)+1)+' of '+a.length};
    cards.push(grp('Versus peers','peers',esc(String(me.ind||me.sub||me.sec||'')).slice(0,34),`<div class="grid">${kv('P/E rank (cheapest = 1)',rk('pe',false))}${kv('P/B rank (cheapest = 1)',rk('pb',false))}${kv('ROE rank (best = 1)',rk('roe',true))}${kv('ROCE rank (best = 1)',rk('roce',true))}${kv('Revenue growth rank',rk('rg',true))}${kv('Peer group size',grpS.length)}</div>`));
  }
  if(locked){
    cards.push(`<div class="card lockc mini"><div class="lockic">&#128274;</div><h3>Order flow</h3><p class="mut">Order-flow summaries are for signed-in users.</p></div>`);
  }else{
    // ---- risk (volatility, VaR)
    const v=Qd&&Qd.vol;
    if(v){const n=v.now||{},va=v.var&&v.var['95']&&v.var['95']['1d'];
      cards.push(grp('Volatility and VaR','quant',v.model?esc(v.model.name):'',`<div class="grid">${v.model?kv('GARCH volatility',f(n.garch)+'%'):''}${kv('EWMA volatility',f(n.ewma)+'%')}${kv('Realised 1 year',f(n.real252)+'%')}${n.pct_rank!=null?kv('Percentile vs own history',f(n.pct_rank,0)):''}${va?kv('VaR 95%, 1 day',f(va.t,2)+'%','neg')+kv('Expected shortfall 95%',f(va.es_t,2)+'%','neg'):''}</div>`))}
    // ---- trend
    const t=Qd&&Qd.trend;
    if(t){const d12=t.drift&&t.drift['12m'],vc={trending:'Trending','mean-reverting':'Mean-reverting','random-walk':'Random walk'}[t.vr_class]||'–';
      cards.push(grp('Trend','quant',vc,`<div class="grid">${kv('Trend slope (60-day)',pfx(t.kal60.slope),cls(t.kal60.slope))}${kv('Trend slope (120-day)',pfx(t.kal120.slope),cls(t.kal120.slope))}${kv('Price vs 60-day trend',pfx(t.kal60.gap),cls(t.kal60.gap))}${d12?kv('12-month drift',pfx(d12.mu)+' <span class="mut" style="font-size:12px">t '+f(d12.t,1)+'</span>',cls(d12.mu)):''}${kv('Price behaviour',vc)}</div>`))}
    // ---- factors
    const fs=F&&F.stocks&&F.stocks[s];
    if(fs){const comp=qComposite(F,QW)[s];
      cards.push(grp('Factor profile','quant',comp?'Rank #'+comp.rank+' of '+comp.n:'',`<div class="grid">${FCOMP.map(k=>{const p=fs.p[k];return kv(FN[k]+' percentile',p==null?'–':f(p,0),p==null?'':p>=60?'pos':p<=40?'neg':'')}).join('')}</div>`))}
    // ---- market structure
    const pc=Qd&&Qd.pca;
    if(pc){const cl=PCA&&PCA.clusters&&PCA.clusters.find(x=>x.id===pc.cl);
      cards.push(grp('Market structure','quant',cl?esc(cl.label):'',`<div class="grid">${kv('Explained by the market',f(pc.r2_mkt*100,0)+'%')}${kv('Explained by common factors',f(pc.r2*100,0)+'%')}${kv('Stock-specific',f((1-pc.r2)*100,0)+'%',(1-pc.r2)>.6?'pos':'')}</div>`))}
    // ---- mean reversion
    if(MR&&MR.full){
      const o=(MR.oversold||[]).find(x=>x.s===s),h=(MR.overbought||[]).find(x=>x.s===s),j=(MR.jumps||[]).find(x=>x.s===s),r=o||h;
      cards.push(grp('Mean reversion','quant',j?'Left out':r?(o?'Oversold':'Overbought'):'Normal range',j?`<p class="mut" style="margin:0">Left out of the scan: a one-day move of ${f(j.pct,0)}% on ${esc(j.date)} may be a split or other corporate action.</p>`:r?`<div class="grid">${kv('z-score vs 60-day average',(r.z>0?'+':'')+f(r.z,2),r.z<0?'neg':'pos')}${kv('Deviation from average',num(r.dev)?(r.dev>0?'+':'')+f(r.dev,1)+'%':'–')}${kv('Half-life',num(r.hl)?f(r.hl,0)+' days':'–')}${kv('Passes reversion test',r.rev?'Yes':'No',r.rev?'pos':'')}</div>`:`<p class="mut" style="margin:0">Not stretched: z-score is between −1.5 and +1.5, or the stock is not in the scan.</p>`))}
    // ---- Kelly (continuous)
    if(t&&t.drift&&t.drift['12m']&&v&&v.now&&num(v.now.real252)&&v.now.real252>0){
      const mu=t.drift['12m'].mu/100,sg=v.now.real252/100,kf=(mu-A.rf/100)/(sg*sg);
      cards.push(grp('Position sizing (Kelly)','quant','continuous',`<div class="grid">${kv('Full Kelly',f(kf*100,0)+'%',kf>0?'':'neg')}${kv('Half Kelly',f(kf*50,0)+'%')}${kv('Drift used (12-month)',pfx(mu*100))}${kv('Volatility used',f(sg*100)+'%')}</div><p class="mut" style="font-size:12px;margin:8px 0 0">A stock's past drift is a noisy guide to its future, so treat this as an upper bound, not a sizing rule. Negative means no position on this reading.</p>`))}
    // ---- live order flow (snapshot every 5 minutes: volume pace and buy/sell pressure)
    {await liveLoad();const row=LV&&LV.s&&LV.s[s],q=LV&&LV.q&&LV.q[s];
      if(row&&q){
        const IN=await g(`data/quant/intraday/${s}.json`),vols=(c.prices||[]).map(r=>T.num(r.Volume??r.volume)).filter(v=>v!=null&&v>0).slice(-20),avg=vols.length>=10?vols.reduce((a,b)=>a+b,0)/vols.length:null;
        const fr=dayFrac(LV.t,IN&&IN.profile),pace=avg&&fr>0.03?q[0]/(avg*fr):null,pct=avg?q[0]/avg*100:null;
        const imb=(a,b)=>a+b>0?(a-b)/(a+b)*100:null,tb=imb(q[1],q[2]),dp=imb(q[3],q[4]);
        const tag=x=>x==null?'–':(x>=0?'+':'')+f(x,0)+'%';
        const pos=row[2]!=null&&row[3]!=null&&row[2]>row[3]?(row[0]-row[3])/(row[2]-row[3])*100:null;
        const tm=new Date(LV.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
        cards.push(grp('Live order flow','orderflow',tm+' IST',`<div class="grid">${kv('Volume so far',T.fmt(q[0],0))}${pct!=null?kv('Share of a normal day',f(pct,0)+'%'):''}${pace!=null?kv('Volume pace vs normal',f(pace,1)+'x',pace>=1.5?'pos':pace<=0.6?'neg':''):''}${kv('Buy vs sell orders waiting',tag(tb),tb>5?'pos':tb<-5?'neg':'')}${kv('Top-5 depth imbalance',tag(dp),dp>5?'pos':dp<-5?'neg':'')}${pos!=null?kv('Position in day range',f(pos,0)+'%'):''}</div><p class="mut" style="font-size:12px;margin:8px 0 0">A snapshot taken every 5 minutes. Waiting orders can be cancelled at any time, so they hint at pressure but do not show completed trades. Pace compares volume so far with the 20-day average volume, spread across the day.</p>`))}
      else if(LV&&LV.q&&Object.keys(LV.q).length)cards.push(grp('Live order flow','orderflow','',`<p class="mut" style="margin:0">Detailed live order data covers the ${Object.keys(LV.q).length} most traded stocks.</p>`))}
    {const cl=LV&&LV.c&&LV.c[s],rw=LV&&LV.s&&LV.s[s];
      if(cl&&rw&&rw[0]!=null&&cl[0]>0&&cl[1]>0){const up=cl[0],lo=cl[1],px=rw[0],du=(up/px-1)*100,dl=(lo/px-1)*100,bd=rw[4]?(up/rw[4]-1)*100:null,hit=px>=up*0.9995?'At the upper circuit':px<=lo*1.0005?'At the lower circuit':'',
        tm2=new Date(LV.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}),q2=LV.q&&LV.q[s],lt=q2&&q2[5]?new Date(q2[5]*1000).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kolkata'}):'';
        cards.push(grp('Circuit limits','orderflow',tm2+' IST',`<div class="grid">${kv('Upper circuit','₹'+T.fmt(up,2))}${kv('Lower circuit','₹'+T.fmt(lo,2))}${kv('Room to upper',pfx(du),'pos')}${kv('Room to lower',pfx(dl),'neg')}${bd!=null?kv('Price band',f(bd,0)+'%'):''}${hit?kv('Status',hit,hit.includes('upper')?'pos':'neg'):''}${lt?kv('Last traded at',lt+' IST'):''}</div><p class="mut" style="font-size:12px;margin:8px 0 0">The exchange sets a daily price band for each stock before the open. Trading stops for the day in that direction when the price touches a limit. Room is measured from the live price. ${q2?'':'Last-trade time is shown for the most traded stocks only. '}Limits for the rest of the market fill in over the first hour or two of trading.</p>`))}}
    // ---- order flow
    const od=OFs,ol=OFl&&OFl.stocks&&OFl.stocks.find(x=>x.s===s);
    if(od){const bc=od.bias==='bullish'?'pos':od.bias==='bearish'?'neg':'';
      cards.push(grp('Order flow','orderflow',esc(od.d||''),`<div class="grid">${kv('Bias','<b class="'+bc+'">'+esc(String(od.bias).toUpperCase())+'</b>')}${kv('Signal strength',od.score+' / 99')}${kv('Session change',(od.chg>=0?'+':'')+f(od.chg,2)+'%',cls(od.chg))}${kv('Price vs VWAP',num(od.vwap)?(od.px>=od.vwap?'Above':'Below')+' (₹'+f(od.vwap,2)+')':'–',num(od.vwap)?(od.px>=od.vwap?'pos':'neg'):'')}${num(od.rr)?kv('Reward : risk','1:'+f(od.rr,1)):''}${ol&&num(ol.dp)?kv('Delivery %',f(ol.dp,0)+'%'):''}${od.nse&&od.nse.status?kv('NSE check',od.nse.status==='ok'?'Verified':od.nse.status==='pend'?'Pending':'See details',od.nse.status==='ok'?'pos':''):''}</div>`))}
  }
  // ---- upcoming company dates (results, dividend, buyback, split, bonus)
  {const ev=await EV,mine=(ev.st&&ev.st.stocks&&ev.st.stocks[s])||{},lines=[],seen=new Set();
    const add=(label,iso,note)=>{const k=label+iso;if(seen.has(k))return;seen.add(k);const w=evWhen(iso);lines.push(kv(label,`${w.txt}${w.rel?' <span class="mut" style="font-size:12px">'+w.rel+'</span>':''}${note?'<div class="mut" style="font-size:12px;font-weight:400">'+esc(note)+'</div>':''}`))};
    const nse=(mine.n||[]).slice().sort((a,b)=>a.d<b.d?-1:1);
    nse.forEach(x=>add(x.t+(x.k==='board'?' (board meeting)':''),x.d,x.s));
    if(!nse.some(x=>x.t==='Results')&&mine.e&&mine.e.length)add('Results (Yahoo estimate)',mine.e[0]);
    if(!nse.some(x=>x.t==='Dividend')&&mine.x)add('Ex-dividend date',mine.x);
    cards.push(grp('Upcoming company dates','',lines.length?lines.length+' upcoming':'',`<div class="grid" style="grid-template-columns:1fr">${lines.join('')||'<span class="mut">No upcoming results, dividend, buyback, split or bonus date found for this stock.</span>'}</div><p class="mut" style="font-size:12px;margin:8px 0 0">From NSE corporate filings where available, otherwise Yahoo Finance (results dates there are often estimates). Confirm with the company's exchange filing.${ev.st&&ev.st.updated?' Last collected '+istTxt(ev.st.updated)+'.':''}</p>`))}
  // ---- news
  const nit=(Nd&&Nd.stocks&&Nd.stocks[s])||[];
  cards.push(grp('Latest news','news',nit.length?nit.length+' headlines':'',nit.length?newsList(nit.slice(0,3)):'<p class="mut" style="margin:0">No recent headlines collected for this company.</p>'));
  box.innerHTML=`<h3 class="ovh">Summary of all models <span class="mut" style="font-weight:400;font-size:12px">one card per model · open Details for the full output</span></h3><div class="ovgrid">${cards.join('')}</div>`;
  loadChecks().then(x=>x.cards(s)).then(L=>{const g=box.querySelector('.ovgrid');if(g&&g.isConnected&&location.hash.split('/')[2]===encodeURIComponent(s))g.insertAdjacentHTML('beforeend',L.map(([t,tag,h,u])=>`<div class="card"><h3>${t} <span class="tag">${esc(tag)}</span><a class="link" href="${u}" style="font-size:12px;font-weight:600">All companies</a></h3>${h}</div>`).join(''))}).catch(()=>{});
}

// ----- stock page: News tab (Micro = this company, Macro = India and world) -----
function istTxt(a){if(!a)return '';const t=Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(a)?a:String(a).replace(' ','T')+'Z');if(!isFinite(t))return esc(a)+' UTC';return new Date(t).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'})+' IST'}
function ago(iso){const t=Date.parse(iso);if(!isFinite(t))return '';const m=Math.max(0,(Date.now()-t)/60000);
  if(m<60)return Math.max(1,Math.round(m))+' min ago';if(m<1440)return Math.round(m/60)+' h ago';const d=Math.round(m/1440);return d<=1?'yesterday':d+' days ago'}
function newsList(items){return `<ul class="news">${items.map(x=>`<li><a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer">${esc(x.t)}</a><div class="mut">${esc(x.s||'')}${x.s?' · ':''}${ago(x.d)}</div></li>`).join('')}</ul>`}
async function newsTab(s,u){   // company page: this company's headlines only
  const box=$('#nbody');if(!box)return;
  const L=(s[0]||'_').toUpperCase(),sh=/[A-Z]/.test(L)?L:'_';
  const Sd=await get(`data/news/s_${sh}.json`,'json');
  const it=(Sd&&Sd.stocks&&Sd.stocks[s])||[];
  box.innerHTML=`<div class="card"><h3>News on ${esc((u&&u.company)||s)} <span class="tag">${it.length} headlines</span></h3>${it.length?'<div class="nscroll">'+newsList(it)+'</div>':'<p class="mut">'+(Sd?'No recent headlines found for this company.':'News has not been collected yet. Run the <b>Morning and afternoon update</b> workflow (part "news") once from the Actions tab.')+'</p>'}<p class="mut" style="font-size:12px;margin:14px 0 0">Headlines and links only, collected from Google News (India edition). Each link opens the publisher's own page. ${Sd&&Sd.updated?'Last collected '+istTxt(Sd.updated)+'. ':''}This is not investment advice, and a headline can be wrong or out of date.</p></div>`;
}
async function macroNews(){   // Company research page: world news, split into Global and Domestic
  const sub=$('#msub'),box=$('#mbody'),nav=$('#mnav');if(!sub||!box)return;
  let topic='';
  const Md=await get('data/news/macro.json','json');
  const G=[['World','Global'],['India','Domestic (India)']];
  let cur='India';try{cur=localStorage.getItem('tl_mtab')||'India'}catch(e){}if(cur!=='World'&&cur!=='India')cur='India';
  const draw=()=>{
    sub.innerHTML=G.map(g=>`<button data-k="${g[0]}" class="${g[0]===cur?'on':''}">${g[1]}</button>`).join('');
    sub.querySelectorAll('button').forEach(b=>b.onclick=()=>{cur=b.dataset.k;topic='';try{localStorage.setItem('tl_mtab',cur)}catch(e){}draw()});
    const ts=((Md&&Md.topics)||[]).filter(t=>t.g===cur&&t.items.length);
    if(!ts.some(t=>t.n===topic))topic=ts.length?ts[0].n:'';
    if(nav){nav.innerHTML=ts.length>1?ts.map(t=>[t.n,t.n]).map(([k,l])=>`<button data-k="${esc(k)}" class="${k===topic?'on':''}">${esc(l)}</button>`).join(''):'';
      nav.querySelectorAll('button').forEach(b=>b.onclick=()=>{topic=b.dataset.k;draw()})}
    const shownT=topic?ts.filter(t=>t.n===topic):ts;
    box.innerHTML=ts.length?`<div class="mwrap"><div class="ngrid one">${shownT.map(t=>`<div class="card"><h3>${esc(t.n)}</h3><div class="nscroll">${newsList(t.items)}</div></div>`).join('')}</div><p class="mut" style="font-size:12px;margin:14px 0 0">Headlines and links only, collected from Google News. Each link opens the publisher's own page. ${Md&&Md.updated?'Last collected '+istTxt(Md.updated)+'. ':''}Not investment advice.</p></div>`:`<div class="card"><p class="mut">${Md?'No headlines in this group yet.':'Macro news has not been collected yet. Run the <b>Morning and afternoon update</b> workflow (part "news") once from the Actions tab.'}</p></div>`;
  };
  draw();
}

// ----- stock page: Quant tab -----
async function quantTabs(s,tech){
  const box=$('#qbody');if(!box)return;
  const [Qd,F,Cal,PCA,IN]=await Promise.all([get(`data/quant/${s}.json`,'json'),get('data/quant/factors.json','json'),get('data/quant/cal.json','json'),get('data/quant/pca.json','json'),get(`data/quant/intraday/${s}.json`,'json')]);
  const tabs=[['vol','Volatility & VaR'],['trend','Trend'],['fac','Factors'],['pca','Market structure'],['exe','Execution'],['opt','Options (binomial)'],['sim','Simulation'],['stat','Price statistics']];
  let cur='vol';try{cur=localStorage.getItem('tl_qtab')||'vol'}catch(e){}if(!tabs.some(t=>t[0]===cur))cur='vol';
  const sub=$('#qsub');
  const dates=Cal?Cal.d:[];
  const draw=()=>{
    sub.innerHTML=tabs.map(t=>`<button data-k="${t[0]}" class="${t[0]===cur?'on':''}">${t[1]}</button>`).join('');
    sub.querySelectorAll('button').forEach(b=>b.onclick=()=>{cur=b.dataset.k;try{localStorage.setItem('tl_qtab',cur)}catch(e){}draw()});
    const fns={vol:qVol,trend:qTrend,fac:qFac,pca:qPca,exe:qExe,opt:qOpt,sim:qSim,stat:()=>tech||qnone('No risk data for this stock.')};
    box.innerHTML=(cur==='stat'||Qd||cur==='exe'||cur==='fac'||cur==='opt'||cur==='sim')?fns[cur]():qnone(NOQ);
    if(cur==='stat')countUps(box);
    after[cur]&&after[cur]();
  };
  const after={};
  function qVol(){
    const v=Qd&&Qd.vol;if(!v)return qnone('Not enough price history to fit volatility models for this stock (needs about 120 daily returns).');
    const n=v.now||{},m=v.model,ser=v.ser||{};
    let h=`<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${m?qtile('GARCH volatility',T.fmt(n.garch,1)+'%','annualised, model estimate for today'):''}${qtile('EWMA volatility',T.fmt(n.ewma,1)+'%','RiskMetrics, decay 0.94')}${qtile('Realised 21 days',T.fmt(n.real21,1)+'%')}${qtile('Realised 1 year',T.fmt(n.real252,1)+'%')}${n.pct_rank!=null?qtile('Percentile vs own history',T.fmt(n.pct_rank,0),'of the last '+T.fmt(v.n/252,1)+' years of GARCH volatility'):''}${n.parkinson21!=null?qtile('Parkinson 21 days',T.fmt(n.parkinson21,1)+'%','from daily high-low range'):''}</div>`;
    h+=`<div class="card"><h3>Volatility over the last ${dates.length} sessions <span class="tag">annualised %</span></h3><canvas id="qvc" style="height:240px"></canvas>${qleg([['GARCH',BRC()],['EWMA','#2f6fdb'],['Realised 21d','#e08a00']])}</div>`;
    if(!m){h+=qnone(v.note||'GARCH was not fitted.');return h}
    h+=`<div class="card"><h3>Fitted model <span class="tag">${esc(m.name)}</span></h3><p class="mut" style="margin-top:0">Daily returns are modelled as volatility that reacts to yesterday's shock (α ${T.fmt(m.alpha,3)}${m.gamma?`, extra α for down days ${T.fmt(m.gamma,3)}`:''}) and decays slowly (β ${T.fmt(m.beta,3)}), with fat-tailed Student-t errors (${T.fmt(m.nu,1)} degrees of freedom; smaller = fatter tails). Persistence ${T.fmt(m.persistence,3)}: a volatility shock fades by half in about <b>${m.half_life!=null?T.fmt(m.half_life,0)+' days':'n/a'}</b>; the long-run level the model pulls toward is <b>${T.fmt(m.long_run_vol,1)}%</b>. ${m.converged?'':'<span class="warn">The optimiser did not report full convergence, treat with care.</span>'} The model picks plain or asymmetric (GJR) form by BIC: ${Object.entries(m.bic).map(([k,b])=>`${esc(k)} ${b==null?'–':T.fmt(b,0)}`).join(' vs ')} (lower is better).</p>
      <table class="stmt"><tr><th class="l">Forecast horizon</th>${v.fc.h.map(x=>`<th>${x} day${x>1?'s':''}</th>`).join('')}</tr><tr><td class="l">Expected volatility (annualised)</td>${v.fc.vol.map(x=>`<td>${T.fmt(x,1)}%</td>`).join('')}</tr></table></div>`;
    h+=`<div class="card"><h3>Value at Risk and Expected Shortfall <span class="tag">tomorrow and 10 days</span></h3>
      <div style="margin-bottom:8px">Position size ₹ <input id="qpos" type="number" value="10" min="0" step="1" style="width:90px"> lakh</div>
      <table class="stmt" id="qvar"></table>
      <p class="mut" style="font-size:12px">VaR 95% is the loss that should be exceeded on only 1 day in 20; Expected Shortfall is the average loss on those bad days. "Student-t" uses the fitted distribution; "Historical-shock" re-uses this stock's own past standardised shocks (filtered historical simulation), so it does not assume a distribution. 10-day figures come from 20,000 simulated paths of the fitted model. Losses are in simple-return terms.</p></div>`;
    const bt=v.bt;
    if(bt){const row=(k,lab)=>{const b=bt[k];if(!b)return '';const bad=(b.kupiec_p!=null&&b.kupiec_p<.05)||(b.indep_p!=null&&b.indep_p<.05);return `<tr><td class="l">${lab}</td><td>${T.fmt(b.expected,1)}</td><td>${b.actual}</td><td>${b.kupiec_p==null?'–':T.fmt(b.kupiec_p,3)}</td><td>${b.indep_p==null?'–':T.fmt(b.indep_p,3)}</td><td class="${bad?'neg':'pos'}">${bad?'Rejected':'Passed'}</td></tr>`};
      h+=`<div class="card"><h3>Out-of-sample VaR back-test <span class="tag">last ${bt.test_days} sessions</span></h3><table class="stmt"><tr><th class="l">Level</th><th>Expected breaches</th><th>Actual breaches</th><th>Kupiec p</th><th>Independence p</th><th>Verdict</th></tr>${row('95','VaR 95%')}${row('99','VaR 99%')}</table><p class="mut" style="font-size:12px">The model is fitted only on data before the test window, then used to set each day's VaR. Kupiec tests whether the number of breaches matches the target; the independence test checks that breaches are not clustered. A p-value under 0.05 means the model failed that test. Failing is information, not a bug: it says do not trust this VaR number blindly for this stock.</p></div>`}
    else h+=qnone('Back-test needs about 900 daily returns; this stock has fewer.');
    return h;
  }
  after.vol=()=>{
    const v=Qd&&Qd.vol;if(!v)return;const ser=v.ser||{},x=dates.map(d=>d.slice(2));
    const S=[];if(ser.garch)S.push({name:'GARCH',x,y:ser.garch,color:BRC()});S.push({name:'EWMA',x,y:ser.ewma,color:'#2f6fdb'});S.push({name:'21d',x,y:ser.real21,color:'#e08a00'});
    const cv=$('#qvc');if(cv)lineChart(cv,S,{dec:0});
    const t=$('#qvar');if(!t||!v.var)return;
    const upd=()=>{const pos=parseFloat($('#qpos').value)||0;
      const c=(p)=>p==null?'–':`${T.fmt(p,2)}%<div class="mut" style="font-size:11px">₹${T.fmt(pos*1e5*p/100,0)}</div>`;
      let r=`<tr><th class="l"></th><th colspan="2">1 day</th><th colspan="2">10 days</th></tr><tr><th class="l">Measure</th><th>Student-t</th><th>Historical-shock</th><th>Student-t</th><th>Historical-shock</th></tr>`;
      for(const [k,lab] of [['95','95%'],['99','99%']]){const d=v.var[k];if(!d)continue;
        r+=`<tr><td class="l">VaR ${lab}</td><td>${c(d['1d'].t)}</td><td>${c(d['1d'].fhs)}</td><td>${c(d['10d'].t)}</td><td>${c(d['10d'].fhs)}</td></tr><tr><td class="l">Expected Shortfall ${lab}</td><td>${c(d['1d'].es_t)}</td><td>${c(d['1d'].es_fhs)}</td><td>${c(d['10d'].es_t)}</td><td>${c(d['10d'].es_fhs)}</td></tr>`}
      t.innerHTML=r};
    $('#qpos').oninput=upd;upd();
  };
  function qTrend(){
    const t=Qd&&Qd.trend;if(!t)return qnone('Not enough price history for trend models (needs about 260 sessions).');
    const k6=t.kal60,k12=t.kal120;
    const sig=x=>x!=null&&Math.abs(x)>=2;
    const dr=Object.entries(t.drift||{}).map(([k,d])=>`<tr><td class="l">${k==='3m'?'3 months':k==='6m'?'6 months':'12 months'}</td><td class="${cls(d.mu)}">${pfx(d.mu)}</td><td>${T.fmt(d.t,2)}</td><td class="${sig(d.t)?(d.t>0?'pos':'neg'):'mut'}">${sig(d.t)?'Statistically significant':'Not distinguishable from zero'}</td></tr>`).join('');
    const vr=Object.entries(t.vr||{}).map(([q,d])=>`<tr><td class="l">${q} days</td><td>${T.fmt(d.vr,3)}</td><td>${T.fmt(d.z,2)}</td></tr>`).join('');
    const vc={trending:['Trending','pos','Multi-day returns have been moving in the same direction more than chance would explain.'],'mean-reverting':['Mean-reverting','neg','Multi-day moves have tended to partly reverse.'],'random-walk':['Random walk','mut','No statistically reliable pattern: past direction does not help predict the next move.']}[t.vr_class]||['–','mut',''];
    return `<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">${qtile('Trend slope (60-day filter)',pfx(k6.slope),'annualised, smoothed',cls(k6.slope))}${qtile('Trend slope (120-day filter)',pfx(k12.slope),'annualised, smoothed',cls(k12.slope))}${qtile('Price vs 60-day trend',pfx(k6.gap),'above (+) or below (−) the filtered level',cls(k6.gap))}${qtile('Price behaviour',vc[0],'variance-ratio test',vc[1])}</div>
    <div class="card"><h3>Price and filtered trend <span class="tag">last ${dates.length} sessions</span></h3><canvas id="qtc" style="height:260px"></canvas>${qleg([['Price','#8b94a3'],['Trend 60d',BRC()],['Trend 120d','#9b59d0']])}
      <p class="mut" style="font-size:12px">The trend line is a Kalman filter on log price with a fixed smoothness (equivalent to a Hodrick-Prescott filter with a 60-day or 120-day cut-off). It separates a slowly moving level and slope from day-to-day noise, using only data up to each day. The smoothness is fixed rather than fitted because stock prices are close to a random walk and a fitted filter just chases every move. The slope is a description of recent direction, not a forecast.</p></div>
    <div class="card"><h3>Is the drift real? <span class="tag">Newey-West t-statistic</span></h3><table class="stmt"><tr><th class="l">Window</th><th>Annualised log return</th><th>t-stat</th><th>Reading</th></tr>${dr}</table><p class="mut" style="font-size:12px">Daily returns are noisy, so even a +30% year can have a t-statistic below 2. |t| of 2 or more is the usual bar for "not just luck", and the test is adjusted for volatility clustering and autocorrelation.</p></div>
    <div class="card"><h3>Trending or mean-reverting? <span class="tag">Lo-MacKinlay variance ratio</span></h3><table class="stmt"><tr><th class="l">Holding period</th><th>Variance ratio</th><th>z*</th></tr>${vr}</table>
      <p style="margin:8px 0 2px"><b class="${vc[1]}">${vc[0]}</b> over the last ${T.fmt(t.vr_n/252,1)} years. <span class="mut">${vc[2]}</span></p>
      <p class="mut" style="font-size:12px">A ratio above 1 means multi-day moves are larger than daily volatility would imply (momentum); below 1 means they partly reverse. The label needs a z* beyond ±2.4 (a stricter bar because three horizons are tested together). Even so, about 1 stock in 20 is flagged by chance, so treat a single flag as a prompt to look, not a signal.</p></div>`;
  }
  after.trend=()=>{const t=Qd&&Qd.trend;if(!t||!$('#qtc'))return;const x=dates.map(d=>d.slice(2)),s=t.ser;
    lineChart($('#qtc'),[{name:'Price',x,y:s.px,color:'#8b94a3'},{name:'60d',x,y:s.k60,color:BRC()},{name:'120d',x,y:s.k120,color:'#9b59d0'}],{dec:0})};
  function qFac(){
    if(!F)return qnone(NOQ);const f=F.stocks[s];if(!f)return qnone('No factor data for this stock (no fundamentals or too little price history).');
    const comp=qComposite(F,QW)[s],r=f.raw;
    const bar=k=>{const p=f.p[k];return `<tr><td class="l"><b>${FN[k]}</b><div class="mut" style="font-size:11px;white-space:normal">${FHELP[k]}</div></td><td style="width:46%"><div class="qpb"><i class="${p==null?'':p>=60?'g':p<=40?'r':'n'}" style="width:${p==null?0:p}%"></i><b style="left:50%"></b></div></td><td>${p==null?'–':T.fmt(p,0)}</td><td>${f.z[k]==null?'–':T.fmt(f.z[k],2)}</td></tr>`};
    const raw=[['Earnings yield',r.ep!=null?T.fmt(r.ep,1)+'%':'–'],['Book-to-price',r.bp!=null?T.fmt(r.bp,2):'–'],['EBITDA yield',r.eve!=null?T.fmt(r.eve,1)+'%':'–'],['FCF yield',r.fcfy!=null?T.fmt(r.fcfy,1)+'%':'–'],['ROE',r.roe!=null?T.fmt(r.roe,1)+'%':'–'],['ROCE',r.roce!=null?T.fmt(r.roce,1)+'%':'–'],['Net margin',r.margin!=null?T.fmt(r.margin,1)+'%':'–'],['Debt/equity',r.de!=null?T.fmt(r.de,2):'–'],['Piotroski',r.pio!=null?T.fmt(r.pio,0)+'/9':'–'],['12-1m return',pfx(r.mom12)],['6-1m return',pfx(r.mom6)],['1y volatility',r.vol!=null?T.fmt(r.vol,1)+'%':'–'],['Beta (2y)',r.beta!=null?T.fmt(r.beta,2):'–'],['Revenue CAGR',r.revg!=null?T.fmt(r.revg,1)+'%':'–'],['Net-income CAGR',r.nig!=null?T.fmt(r.nig,1)+'%':'–']];
    return `<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">${comp?qtile('Composite rank',`#${comp.rank} <span class="mut" style="font-size:12px">of ${comp.n}</span>`,`percentile ${T.fmt(comp.p,0)} with weights: ${FCOMP.filter(k=>QW[k]>0).map(k=>FN[k]+' '+QW[k]).join(', ')}`):''}${qtile('Industry group',esc(f.i||'–'),'factors are compared within this group where it has 8+ stocks')}${qtile('Median daily traded value','₹'+T.fmt(f.liq,1)+' cr','1 year')}</div>
    <div class="card"><h3>Factor profile <span class="tag">percentile in the ${F.n}-stock universe</span></h3><table class="stmt"><tr><th class="l">Factor</th><th></th><th>Percentile</th><th>z-score</th></tr>${FCOMP.concat(['size']).map(bar).join('')}</table>
    <p class="mut" style="font-size:12px">Each raw measure is clipped at the 2.5th/97.5th percentile, then converted to a z-score <b>within the stock's industry group</b>, so a bank is judged against banks. Above the centre line = better on that factor. Change the composite weights in <a href="#/quant">Quant Lab</a>.</p></div>
    <div class="card"><h3>Underlying measures</h3><div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">${raw.map(x=>qtile(x[0],x[1])).join('')}</div></div>`;
  }
  function qPca(){
    const p=Qd&&Qd.pca;if(!p)return qnone('This stock is not in the market-structure model (it needs a full 3-year price history and at least ₹1 crore median daily traded value).');
    const cl=PCA&&PCA.clusters.find(c=>c.id===p.cl),mem=PCA?Object.entries(PCA.stocks).filter(e=>e[1].cl===p.cl&&e[0]!==s).map(e=>e[0]):[];
    return `<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${qtile('Explained by the market factor',T.fmt(p.r2_mkt*100,0)+'%','share of return variance')}${qtile('Explained by all '+p.K+' common factors',T.fmt(p.r2*100,0)+'%','market plus sector/style factors')}${qtile('Stock-specific',T.fmt((1-p.r2)*100,0)+'%','not shared with other stocks',(1-p.r2)>.6?'pos':'')}</div>
    <div class="card"><h3>Loadings on the main statistical factors</h3><table class="stmt"><tr><th class="l">Factor</th>${p.load.map((_,i)=>`<th>PC${i+1}</th>`).join('')}</tr><tr><td class="l">Loading (correlation with factor)</td>${p.load.map(x=>`<td class="${cls(x)}">${T.fmt(x,2)}</td>`).join('')}</tr></table>
      <p class="mut" style="font-size:12px">PC1 is the market-wide move. The next factors are found from the data and usually line up with sectors or styles; see what each one is in <a href="#/quant">Quant Lab → Market structure</a>. The "${p.K} common factors" are the ones that rise above what random data would produce (Marchenko-Pastur test).</p></div>
    <div class="card"><h3>Behaves like <span class="tag">${cl?esc(cl.label):'cluster '+p.cl}</span></h3>${mem.length?`<p class="mut" style="margin-top:0">${mem.length} other stocks move in a similar way (same cluster of the non-market factors). The first few:</p><p>${mem.slice(0,24).map(x=>`<a class="tag" href="#/stock/${esc(x)}/quant">${esc(x)}</a>`).join('')}</p>`:'<p class="mut">No cluster peers found.</p>'}</div>`;
  }
  function qExe(){
    if(!IN)return qnone('Intraday volume profile is not available for this stock yet. It is built by the Evening update workflow from Yahoo 5-minute bars (about 60 days).');
    const lab=IN.labels,mx=Math.max(...IN.profile,...IN.own);
    const bars=lab.map((l,i)=>`<div class="qcol" title="${l}  stock ${T.fmt(IN.own[i]*100,1)}%  estimate ${T.fmt(IN.profile[i]*100,1)}%"><i class="o" style="height:${IN.own[i]/mx*100}%"></i><i class="e" style="height:${IN.profile[i]/mx*100}%"></i><span>${i%3===0?l:''}</span></div>`).join('');
    const tk=IN.trk;
    return `<div class="card"><h3>Intraday volume profile <span class="tag">${IN.n} sessions, ${esc(IN.from)} to ${esc(IN.to)}</span></h3><div class="qprof">${bars}</div>${qleg([['This stock, raw average','#8b94a3'],['Estimate used (shrunk to the universe profile)',BRC()]])}
      <p class="mut" style="font-size:12px">Share of each day's volume traded in each 15-minute window (09:15 to 15:30). The estimate blends the stock's own average with the universe average, giving the stock's own history weight n/(n+5), so a short or noisy history does not dominate.</p></div>
    <div class="card"><h3>VWAP / TWAP schedule calculator</h3>
      <div class="qform"><label>Order quantity (shares)<input id="qq" type="number" min="1" value="${Math.max(1,Math.round(IN.adv*0.01/100)*100)}"></label><label>Typical daily volume<input value="${T.fmt(IN.adv,0)}" disabled></label><span id="qpart"></span></div>
      <div id="qsch"></div>
      ${tk?`<h4 style="margin:16px 0 6px">How well did the schedule track? <span class="tag">walk-forward, ${tk.days} test days</span></h4><table class="stmt"><tr><th class="l">Schedule</th><th>Typical gap to day's actual VWAP</th><th>Average bias</th></tr><tr><td class="l">VWAP schedule (volume-weighted by the estimate above)</td><td class="${tk.vwap_rmse<tk.twap_rmse?'pos':''}">${T.fmt(tk.vwap_rmse,1)} bps</td><td>${T.fmt(tk.vwap_bias,1)} bps</td></tr><tr><td class="l">TWAP schedule (equal slices)</td><td class="${tk.twap_rmse<tk.vwap_rmse?'pos':''}">${T.fmt(tk.twap_rmse,1)} bps</td><td>–</td></tr></table><p class="mut" style="font-size:12px">For each test day the profile was estimated only from earlier days. The gap is root-mean-square, measured on 15-minute average prices, so it is a floor: it excludes your own market impact, spread and fees. This tool schedules slices; it does not estimate impact cost.</p>`:'<p class="mut">Not enough sessions for a walk-forward test of the schedule.</p>'}</div>
    <div class="card"><h3>Impact cost and optimal execution <span class="tag">Almgren-Chriss model</span></h3>
      <p class="mut" style="margin:0 0 10px;font-size:13px">What does it cost to trade this order, and how fast should you trade? Trading quickly pays more impact; trading slowly leaves you exposed to the price moving. Cost is measured against the price when you start (implementation shortfall).</p>
      <div class="qform"><label>Order quantity (shares)<input id="acq" type="number" min="1" value="${Math.max(1,Math.round(IN.adv*0.05/100)*100)}"></label>
        <label>Time to trade<select id="act"><option value="1">1 day</option><option value="2">2 days</option><option value="3">3 days</option><option value="5">5 days</option><option value="10">10 days</option></select></label>
        <label>Urgency <span id="acuv" class="mut"></span><input id="acu" type="range" min="0" max="8" step="0.1" value="1.5"></label>
        <label>Half-spread (bps)<input id="acs" type="number" min="0" step="0.5" value="${(()=>{const v=(Qd&&Qd.px||0)*IN.adv/1e7;return v>500?2:v>100?4:v>20?8:v>5?15:30})()}"></label>
        <label>Impact multiplier<input id="acm" type="number" min="0.1" step="0.1" value="1"></label></div>
      <div id="acout"></div></div>`;
  }
  function qSim(){
    const S=Qd&&Qd.px,vv=Qd&&Qd.vol&&Qd.vol.now?(Qd.vol.now.garch||Qd.vol.now.ewma||Qd.vol.now.real63):null;
    if(!S)return qnone('This tool needs the stock price from the Quant models run.');
    const step=S<50?1:S<200?5:S<1000?10:S<5000?50:100,K0=Math.round(S/step)*step;
    return `<div class="card"><h3>Price simulation and Monte Carlo pricing <span class="tag">geometric Brownian motion</span></h3>
     <p class="mut" style="margin:0 0 10px;font-size:13px">Simulates thousands of possible price paths for this stock. Each day the price moves by a drift plus a random shock scaled by volatility (dS = μ S dt + σ S dW). The paths give a range of outcomes, and averaging the option payoff over them gives a Monte Carlo option price to compare with Black-Scholes. This shows what the assumptions imply, not a forecast.</p>
     <div class="qform"><label>Expected return % a year<input id="smu" type="number" step="0.5" value="12"></label>
      <label>Volatility % <span class="mut" style="font-size:11px">model forecast</span><input id="svo" type="number" min="1" max="300" step="0.1" value="${vv!=null?T.fmt(vv,1):'30'}"></label>
      <label>Days ahead (calendar)<input id="sda" type="number" min="1" max="1500" value="90"></label>
      <label>Paths<select id="spa"><option>1000</option><option selected>5000</option><option>20000</option></select></label>
      <label>Option type<select id="sty"><option value="call">Call</option><option value="put">Put</option></select></label>
      <label>Strike ₹<input id="ske" type="number" min="0.01" step="any" value="${K0}"></label>
      <label>Interest rate %<input id="srr" type="number" min="0" max="30" step="0.05" value="6.5"></label>
      <label>Dividend yield %<input id="sqq" type="number" min="0" max="20" step="0.1" value="0"></label>
      <button id="sre" type="button">New random paths</button></div>
     <div id="sout"></div></div>`;
  }
  after.sim=()=>{
    const S=Qd&&Qd.px;if(!S||!window.SIM||!$('#smu'))return;
    let seed=1;
    const g=id=>parseFloat($('#'+id).value),upd=()=>{
      const out=$('#sout'),mu=(g('smu')||0)/100,vol=(g('svo')||0)/100,days=Math.max(1,g('sda')||90),Ty=days/365,n=parseInt($('#spa').value)||5000,K=g('ske'),r=(g('srr')||0)/100,q=(g('sqq')||0)/100,ty=$('#sty').value;
      if(!(vol>0)||!(K>0)){out.innerHTML='<p class="mut">Enter a volatility and a strike.</p>';return}
      const G=SIM.gbm({S,mu,vol,T:Ty,steps:Math.min(90,Math.max(10,Math.round(days/2))),n,seed}),fx=(v,d)=>T.fmt(v,d);
      const Mb=SIM.mcPrice({S,K,T:Ty,r,q,vol,type:ty,n:200000,seed},[1000,10000,100000,200000]);
      const bs=window.BT?BT.bs({S,K,T:Ty,r,q,vol,type:ty}):null;
      const kf=vol>0?(mu-r)/(vol*vol):null;
      const lab=G.t.map(t=>Math.round(t*365)+'d');
      const lo=Math.min(...G.terminal),hi=Math.max(...G.terminal),a=G.q[5]*0.9,b=G.q[95]*1.1,bins=40,cnt=new Array(bins).fill(0);
      G.terminal.forEach(v=>{const i=Math.min(bins-1,Math.max(0,Math.floor((v-a)/(b-a)*bins)));cnt[i]++});
      const mx=Math.max(...cnt),call=ty==='call';
      const hist=cnt.map((c,i)=>{const mid=a+(i+.5)*(b-a)/bins,itm=call?mid>K:mid<K;return `<div class="qcol" title="₹${fx(a+i*(b-a)/bins,0)} to ₹${fx(a+(i+1)*(b-a)/bins,0)}: ${fx(c/n*100,1)}%"><i class="${itm?'e':'o'}" style="height:${c/mx*100}%;max-width:none"></i></div>`}).join('');
      const tile=qtile,row=(c)=>`<td>${fx(c.price,3)} <span class="mut" style="font-size:11px">± ${fx(1.96*c.se,3)}</span></td>`;
      out.innerHTML=`<h4 style="margin:6px 0 4px">Possible prices over ${days} days <span class="tag">${n.toLocaleString('en-IN')} paths</span></h4>
       <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">${tile('Median','₹'+fx(G.q[50],1),fx((G.q[50]/S-1)*100,1)+'% from today')}${tile('Middle 90% range','₹'+fx(G.q[5],0)+' to ₹'+fx(G.q[95],0),'5th to 95th percentile')}${tile('Chance of a loss',fx(G.pLoss*100,0)+'%','finish below today')}${tile('Down more than 10%',fx(G.pDown10*100,0)+'%','')}${tile('Up more than 10%',fx(G.pUp10*100,0)+'%','')}</div>
       <canvas id="sfc" style="height:260px;margin-top:10px"></canvas>${qleg([['Median',BRC()],['25th / 75th','#2f6fdb'],['5th / 95th','#e08a00'],['A sample path','#8b94a3']])}
       <p class="mut" style="font-size:12px">The bands widen with the square root of time. Real stocks have jumps and fatter tails than this model, so extreme outcomes are more likely than the 5th and 95th lines suggest, and volatility is not constant.</p>
       <h4 style="margin:16px 0 4px">Where the paths end <span class="tag">green = option finishes in the money</span></h4><div class="qprof" style="height:110px;gap:1px">${hist}</div>
       <h4 style="margin:22px 0 4px">Monte Carlo option price <span class="tag">${call?'call':'put'}, strike ₹${fx(K,2)}, risk-neutral</span></h4>
       <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${tile('Monte Carlo price','₹'+fx(Mb.price,2),'± ₹'+fx(1.96*Mb.se,2)+' (95%), '+Mb.n.toLocaleString('en-IN')+' paths')}${bs!=null?tile('Black-Scholes','₹'+fx(bs,2),'exact formula'):''}${bs!=null?tile('Difference','₹'+fx(Mb.price-bs,3),Math.abs(Mb.price-bs)<=1.96*Mb.se*1.5?'within the simulation error':'outside the simulation error','' ):''}</div>
       <table class="stmt" style="margin-top:8px"><tr><th class="l">Paths</th>${Mb.conv.map(c=>`<th>${c.n.toLocaleString('en-IN')}</th>`).join('')}</tr><tr><td class="l">Price ₹ (± 95% error)</td>${Mb.conv.map(row).join('')}</tr></table>
       <p class="mut" style="font-size:12px;margin-top:8px">Option pricing uses the risk-free rate as the drift, not the expected return above, so the answer does not depend on your view of the stock. The error shrinks with the square root of the number of paths: 100 times more paths gives about 10 times less error. Antithetic pairs (each random draw is also used with its sign flipped) cut the error further. For a plain European option Black-Scholes is exact and faster; Monte Carlo earns its place for payoffs that have no formula.</p>
       <h4 style="margin:16px 0 4px">How much to hold? <span class="tag">continuous Kelly</span></h4>
       <p style="margin:0">With the expected return and volatility above, the growth-optimal weight in this stock is <b>(μ − r) ÷ σ² = ${kf==null?'–':fx(kf*100,0)+'% of your capital'}</b>${kf!=null&&kf>1?', above 100%, which would need borrowing':''}${kf!=null&&kf<=0?', so no holding: the expected return does not beat the interest rate':''}. Half of that is the usual practical size. This is very sensitive to the expected return you type in, and small errors in it make the answer swing a lot: treat it as an upper bound, not a target. See Quant Lab → Position sizing for bet-by-bet Kelly.</p>`;
      const sm=G.bands,x=lab,cv=$('#sfc');
      if(cv)lineChart(cv,[{name:'5th',x,y:sm.q05,color:'#e08a00'},{name:'25th',x,y:sm.q25,color:'#2f6fdb'},{name:'Median',x,y:sm.q50,color:BRC()},{name:'75th',x,y:sm.q75,color:'#2f6fdb'},{name:'95th',x,y:sm.q95,color:'#e08a00'}].concat(G.paths.slice(0,4).map((pp,i)=>({name:'path '+(i+1),x,y:pp,color:'#8b94a3'}))),{dec:0});
    };
    ['smu','svo','sda','spa','sty','ske','srr','sqq'].forEach(id=>{const e=$('#'+id);if(e)e.oninput=upd});
    $('#sre').onclick=()=>{seed++;upd()};upd();
  };
  function qOpt(){
    const S=Qd&&Qd.px,vv=Qd&&Qd.vol&&Qd.vol.now?(Qd.vol.now.garch||Qd.vol.now.ewma||Qd.vol.now.real63):null;
    if(!S)return qnone('This calculator needs the stock price from the Quant models run.');
    const step=S<50?1:S<200?5:S<1000?10:S<5000?50:100,K0=Math.round(S/step)*step;
    return `<div class="card"><h3>Option pricer <span class="tag">binomial tree (Cox-Ross-Rubinstein)</span></h3>
     <p class="mut" style="margin:0 0 10px;font-size:13px">Prices a call or put on this stock with a tree of up and down moves, and shows the Greeks, the chance of finishing in the money, and how the price changes with the stock. No option data is stored here: you enter the contract and compare with the market price yourself.</p>
     <div class="qform"><label>Type<select id="opty"><option value="call">Call</option><option value="put">Put</option></select></label>
      <label>Style<select id="opst"><option value="european">European</option><option value="american">American</option></select></label>
      <label>Strike ₹<input id="opk" type="number" min="0.01" step="any" value="${K0}"></label>
      <label>Days to expiry<input id="opd" type="number" min="1" max="1500" value="30"></label>
      <label>Volatility % <span class="mut" style="font-size:11px">model forecast</span><input id="opv" type="number" min="1" max="300" step="0.1" value="${vv!=null?T.fmt(vv,1):'30'}"></label>
      <label>Interest rate %<input id="opr" type="number" min="0" max="30" step="0.05" value="6.5"></label>
      <label>Dividend yield %<input id="opq" type="number" min="0" max="20" step="0.1" value="0"></label>
      <label>Tree steps<input id="opn" type="number" min="10" max="1000" step="10" value="200"></label>
      <label>Market premium ₹ <span class="mut" style="font-size:11px">optional</span><input id="opm" type="number" min="0" step="any" placeholder="to get implied vol"></label></div>
     <div id="opout"></div></div>`;
  }
  after.opt=()=>{
    const S=Qd&&Qd.px;if(!S||!window.BT||!$('#opk'))return;
    const g=id=>parseFloat($('#'+id).value),upd=()=>{
      const out=$('#opout');
      const P={S,K:g('opk'),T:Math.max(1,g('opd')||30)/365,r:(g('opr')||0)/100,q:(g('opq')||0)/100,vol:(g('opv')||0)/100,type:$('#opty').value,style:$('#opst').value,N:Math.min(1000,Math.max(10,Math.round(g('opn')||200)))};
      if(!(P.K>0)||!(P.vol>0)){out.innerHTML='<p class="mut">Enter a strike and a volatility.</p>';return}
      let R;try{R=BT.price(P)}catch(e){out.innerHTML=`<p class="neg">${esc(e.message)}</p>`;return}
      const call=P.type==='call',itm=call?S>P.K:S<P.K,intr=Math.max(call?S-P.K:P.K-S,0),be=call?P.K+R.price:P.K-R.price;
      const mkt=g('opm'),iv=mkt>0?BT.impliedVol(P,mkt):null;
      const tile=(k,v,sub,c)=>qtile(k,v,sub,c),fx=(v,d)=>T.fmt(v,d);
      const spots=[],pv=[],po=[];for(let i=0;i<=30;i++){const s=S*(0.7+0.6*i/30);spots.push('₹'+fx(s,0));try{pv.push(BT.tree({...P,S:s,N:100}).price)}catch(e){pv.push(null)}po.push(Math.max(call?s-P.K:P.K-s,0))}
      const conv=[10,25,50,100,250,500].map(n=>{try{return [n,BT.tree({...P,N:n}).price]}catch(e){return [n,null]}});
      const sm=BT.small({...P,N:4},4);
      const nodeCell=x=>x?`<td><b>${fx(x.s,1)}</b><div class="mut" style="font-size:11px">${x.ex?'exercise: ':'option '}${fx(x.v,2)}</div></td>`:'<td></td>';
      const treeTbl=`<table class="stmt"><tr><th class="l">Step</th>${[0,1,2,3,4].map(i=>`<th>${i}</th>`).join('')}</tr>${[4,3,2,1,0].map(j=>`<tr><td class="l">${j} up</td>${[0,1,2,3,4].map(i=>j<=i?nodeCell(sm.rows[i][j]):'<td></td>').join('')}</tr>`).join('')}</table>`;
      out.innerHTML=`<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${tile('Option value','₹'+fx(R.price,2),fx(R.price/S*100,2)+'% of the stock price')}${tile('Moneyness',itm?'In the money':'Out of the money','intrinsic ₹'+fx(intr,2)+' · time value ₹'+fx(Math.max(0,R.price-intr),2))}${tile('Break-even at expiry','₹'+fx(be,1),fx((be/S-1)*100,1)+'% from today',call?'':'')}${tile('Chance of finishing in the money',fx(R.probITM*100,0)+'%','under risk-neutral pricing, not a forecast')}</div>
       <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-top:8px">${tile('Delta',fx(R.delta,3),'₹ change per ₹1 in the stock')}${tile('Gamma',fx(R.gamma,4),'change in delta per ₹1')}${tile('Theta per day','₹'+fx(R.thetaDay,2),'time decay')}${tile('Vega','₹'+fx(R.vega,2),'per 1 point of volatility')}${tile('Rho','₹'+fx(R.rho,2),'per 1 point of interest rate')}</div>
       ${P.style==='american'?`<p class="mut" style="font-size:13px;margin:8px 0">Early exercise adds <b>₹${fx(R.earlyPremium,2)}</b> over the same European option (₹${fx(R.european,2)}). ${R.earlyPremium<0.005?'Here it is worth almost nothing: with no dividends a call is never better exercised early.':''}</p>`:`<p class="mut" style="font-size:13px;margin:8px 0">Black-Scholes gives ₹${fx(R.bs,2)} for this European option; the tree is within ₹${fx(Math.abs(R.price-R.bs),2)}.</p>`}
       ${mkt>0?(iv!=null?`<p style="margin:8px 0"><b>Implied volatility: ${fx(iv*100,1)}%</b> for a market premium of ₹${fx(mkt,2)}, against ${fx(P.vol*100,1)}% used above. ${iv>P.vol*1.15?'The market is pricing more movement than the model forecast.':iv<P.vol*0.85?'The market is pricing less movement than the model forecast.':'Close to the model forecast.'}</p>`:`<p class="warn" style="margin:8px 0">No volatility between 1% and 300% gives a premium of ₹${fx(mkt,2)} for these inputs. Check the strike, expiry and type.</p>`):''}
       <h4 style="margin:14px 0 4px">Value against the stock price <span class="tag">today and at expiry</span></h4><canvas id="opc" style="height:230px"></canvas>${qleg([['Value today (tree)',BRC()],['Payoff at expiry','#8b94a3']])}
       <h4 style="margin:14px 0 4px">Does the tree converge? <span class="tag">price by number of steps</span></h4>
       <table class="stmt"><tr><th class="l">Steps</th>${conv.map(c=>`<th>${c[0]}</th>`).join('')}${P.style==='european'?'<th>Black-Scholes</th>':''}</tr><tr><td class="l">Option value ₹</td>${conv.map(c=>`<td>${c[1]!=null?fx(c[1],3):'–'}</td>`).join('')}${P.style==='european'?`<td>${fx(R.bs,3)}</td>`:''}</tr></table>
       <details style="margin-top:12px"><summary style="cursor:pointer"><b>How the tree works</b> (a 4-step example for this contract)</summary>${treeTbl}<p class="mut" style="font-size:12px">Each step the stock goes up by a factor u = ${fx(sm.u,4)} or down by d = ${fx(sm.d,4)} (here with 4 steps). The option value is worked out backwards from expiry: at the end it is the payoff, and at each earlier node it is the discounted average of the two nodes ahead, weighted by the risk-neutral probability of an up move (${fx(sm.pu*100,1)}%). For an American option each node also takes the larger of that value and exercising now.</p></details>
       <p class="mut" style="font-size:12px;margin-top:10px">Volatility starts at the model forecast (GARCH), which is not the market's implied volatility; change it to match a quoted price, or enter a market premium above to solve for it. Options on NSE stocks are European-style as far as I know, so use European for those; American is here for comparison. The dividend yield is a continuous rate, and discrete dividends, taxes, lot sizes and transaction costs are not modelled. This is a calculator for learning and for sanity-checking quotes, not trading advice.</p>`;
      const cv=$('#opc');if(cv)lineChart(cv,[{name:'Value today',x:spots,y:pv,color:BRC()},{name:'At expiry',x:spots,y:po,color:'#8b94a3'}],{dec:1,zero:true});
    };
    ['opty','opst','opk','opd','opv','opr','opq','opn','opm'].forEach(id=>{const e=$('#'+id);if(e)e.oninput=upd});upd();
  };
  after.exe=()=>{if(!IN||!$('#qq'))return;
    const upd=()=>{const q=Math.max(0,Math.floor(parseFloat($('#qq').value)||0)),part=q/IN.adv*100;
      $('#qpart').innerHTML=`<b>${T.fmt(part,1)}%</b> of a typical day's volume ${part>10?'<span class="warn">High. Orders above roughly 10% of daily volume usually move the price; consider spreading over several days.</span>':part>5?'<span class="warn">Meaningful. Expect some impact.</span>':'<span class="mut">Comfortably small.</span>'}`;
      let cumV=0,cumT=0;const eq=q/IN.labels.length;
      $('#qsch').innerHTML=`<table class="stmt"><tr><th class="l">Window</th><th>VWAP shares</th><th>VWAP cumulative</th><th>TWAP shares</th><th>TWAP cumulative</th></tr>${IN.labels.map((l,i)=>{const a=q*IN.profile[i];cumV+=a;cumT+=eq;return `<tr><td class="l">${l}</td><td>${T.fmt(a,0)}</td><td>${T.fmt(cumV/q*100||0,0)}%</td><td>${T.fmt(eq,0)}</td><td>${T.fmt(cumT/q*100||0,0)}%</td></tr>`}).join('')}</table><p class="mut" style="font-size:12px">Slices are fractional; round to your lot size. The window label is the start of each 15 minutes.</p>`};
    $('#qq').oninput=upd;upd();acInit()};
  function acInit(){
    if(!window.AC||!$('#acq'))return;
    const volA=Qd&&Qd.vol&&Qd.vol.now?(Qd.vol.now.garch||Qd.vol.now.ewma||Qd.vol.now.real63):null,S=Qd&&Qd.px;
    if(!volA||!S){$('#acout').innerHTML='<p class="mut">This needs the stock volatility and price from the Quant models run, which are not available for this stock.</p>';return}
    const per=IN.labels.length;
    const upd=()=>{
      const X=Math.max(1,Math.floor(parseFloat($('#acq').value)||0)),Td=parseInt($('#act').value)||1,u=parseFloat($('#acu').value)||0,sp=Math.max(0,parseFloat($('#acs').value)||0),mu=Math.max(.1,parseFloat($('#acm').value)||1);
      $('#acuv').textContent=u<.05?'0 (equal slices, TWAP)':u<2?T.fmt(u,1)+' (gentle front-load)':u<4?T.fmt(u,1)+' (moderate)':T.fmt(u,1)+' (aggressive)';
      const N=Td*per,base={X,S,volAnn:volA,V:IN.adv,T:Td,N,spreadBps:sp,mult:mu},R=AC.run({...base,u}),R0=AC.run({...base,u:0}),part=X/IN.adv*100;
      const rs=v=>'₹'+T.fmt(v/1e5,2)+' lakh',val=X*S;
      const fr=AC.frontier(base,8,32);
      const row=(nm,u2)=>{const r=AC.run({...base,u:u2});return `<tr><td class="l">${nm}</td><td>${T.fmt(r.exp,1)}</td><td>${T.fmt(r.risk,0)}</td><td>${T.fmt(r.worst,0)}</td><td>${T.fmt(r.first,1)}%</td></tr>`};
      const lab=[];for(let k=0;k<=N;k++){const d=Math.floor(k/per),i=k%per;lab.push(k===N?'end':(Td>1?'D'+(d+1)+' ':'')+IN.labels[i])}
      $('#acout').innerHTML=`<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${qtile('Order size',T.fmt(part,1)+'% of daily volume','₹'+T.fmt(val/1e7,2)+' crore')}${qtile('Expected cost',T.fmt(R.exp,1)+' bps',rs(R.exp/1e4*val)+' on this order',R.exp>25?'neg':'')}${qtile('Price-move risk (1 sd)',T.fmt(R.risk,0)+' bps','how far the result can drift from the expected cost')}${qtile('Bad case (about 1 in 20)',T.fmt(R.worst,0)+' bps',rs(R.worst/1e4*val))}</div>
      <p class="mut" style="font-size:12.5px;margin:8px 0">Expected cost splits into spread <b>${T.fmt(R.spr,1)}</b> bps, temporary impact <b>${T.fmt(R.temp,1)}</b> bps and permanent impact <b>${T.fmt(R.perm,1)}</b> bps. ${part>10?'<span class="warn">The order is large against daily volume, so the linear model understates the real cost. Use the numbers as a floor.</span>':''}</p>
      <h4 style="margin:12px 0 4px">Shares still to trade <span class="tag">% of the order, over time</span></h4><canvas id="acsc" style="height:220px"></canvas>${qleg([['Equal slices (TWAP)','#8b94a3'],['Your urgency',BRC()]])}
      <h4 style="margin:12px 0 4px">Cost against risk <span class="tag">efficient frontier</span></h4><canvas id="acfr" style="height:240px;margin-top:10px"></canvas>
      <table class="stmt" style="margin-top:10px"><tr><th class="l">Style</th><th>Expected cost (bps)</th><th>Risk, 1 sd (bps)</th><th>Bad case (bps)</th><th>First 15 min</th></tr>${row('Equal slices, urgency 0',0)}${row('Your urgency '+T.fmt(u,1),u)}${row('Moderate, urgency 3',3)}${row('Aggressive, urgency 6',6)}</table>
      <p class="mut" style="font-size:12px;margin-top:8px">The curve above is the efficient frontier: each point is the lowest expected cost for that level of risk, and urgency moves you along it. Urgency 0 is the cheapest but riskiest; a risk-averse trader (or one with a view that the price will move) front-loads. Method: Almgren and Chriss (2000) with linear impact, calibrated to Almgren, Thum, Hauptmann and Li (2005): permanent impact 0.314 σ per unit of daily volume, temporary 0.142 σ. Those constants come from US stocks and are an assumption here; use the multiplier to scale them. The half-spread is a rough default from the stock's traded value, not a measured number. Volatility is the model forecast (${T.fmt(volA,1)}% annual) and volume is the typical daily volume above. It ignores fees, taxes and the intraday volume pattern, and treats time in equal 15-minute steps.</p>`;
      const cv=$('#acsc'),cf=$('#acfr');
      if(cv)lineChart(cv,[{name:'TWAP',x:lab,y:R0.x.map(v=>v*100),color:'#8b94a3'},{name:'Urgency '+T.fmt(u,1),x:lab,y:R.x.map(v=>v*100),color:BRC()}],{dec:0});
      if(cf)scatterChart(cf,fr.map(f=>({x:f.risk,y:f.exp,line:true})).concat([{x:R.risk,y:R.exp,c:BRC(),r:6,l:'you'},{x:R0.risk,y:R0.exp,c:'#8b94a3',r:4,l:'TWAP'}]),{unit:'',dec:0,xl:'Across: risk, 1 sd (bps)   Up: expected cost (bps)'});
    };
    ['acq','act','acu','acs','acm'].forEach(id=>{const e=$('#'+id);if(e)e.oninput=upd});upd();
  }
  draw();
}
// ----- Quant Lab -----
const QLS={tab:'rank',idx:'all',ind:'',liq:1,dir:'top',bt:'momentum',sp:0,mr:0,mrs:'over',kp:{p:55,g:100,l:100,n:100},pf:{syms:'',method:'hrp',cap:25,look:252,res:null}};
async function quantLab(){
  view.innerHTML=`<h2 style="margin:4px 0 2px">Quant Lab</h2><p class="mut" style="margin:0 0 14px">Factor rankings, factor back-tests, statistical risk factors and a portfolio builder, all computed from end-of-day data in this repository.</p><div class="subtabs" id="qlsub"></div><div id="qlbody"><div class="skel" style="height:360px"></div></div>`;
  const [F,PCA,SA,MR]=await Promise.all([get('data/quant/factors.json','json'),get('data/quant/pca.json','json'),get('data/quant/statarb.json','json'),get('data/quant/meanrev.json','json')]);
  const tabs=[['rank','Factor rankings'],['bt','Factor back-test'],['pca','Market structure'],['mr','Mean reversion'],['pairs','Pairs (stat-arb)'],['kelly','Position sizing (Kelly)'],['port','Portfolio builder']];
  const nm={};try{(await table('data/universe.csv')).forEach(r=>{nm[r.symbol]=r.company})}catch(e){}
  const draw=()=>{
    $('#qlsub').innerHTML=tabs.map(t=>`<button data-k="${t[0]}" class="${t[0]===QLS.tab?'on':''}">${t[1]}</button>`).join('');
    $('#qlsub').querySelectorAll('button').forEach(b=>b.onclick=()=>{QLS.tab=b.dataset.k;draw()});
    const b=$('#qlbody');
    if(!F&&QLS.tab!=='port'&&QLS.tab!=='pairs'&&QLS.tab!=='mr'&&QLS.tab!=='kelly'){b.innerHTML=qnone(NOQ);return}
    ({rank:()=>labRank(b,F,nm,draw),bt:()=>labBt(b,F),pca:()=>labPca(b,PCA,nm),mr:()=>labMr(b,MR,draw),kelly:()=>labKelly(b),pairs:()=>labPairs(b,SA),port:()=>labPort(b,F,nm,PCA)})[QLS.tab]();
  };
  draw();
}
function labMr(b,MR,redraw){
  if(!MR||!MR.full){b.innerHTML=qnone('Mean-reversion data is not available yet. Run the Evening update workflow once.');return}
  const L=MR.full.long,Sh=MR.full.short,H=MR.holdout;
  const bps=v=>v==null?'–':(v>0?'+':'')+T.fmt(v,0)+' bps';
  const tl=x=>x==null||x.mean_bps==null?'too few trades':`${x.trades} trades, ${bps(x.mean_bps)} per trade after costs, ${T.fmt(x.win,0)}% winners (t ${T.fmt(x.t,1)})`;
  const over=QLS.mrs==='over',P=over?MR.oversold:MR.overbought;
  if(QLS.mr>=P.length)QLS.mr=0;
  const good=L.gap_bps!=null&&L.gap_bps>=15&&L.gap_t!=null&&L.gap_t>=2&&L.vs_index.mean_bps!=null&&L.vs_index.mean_bps>=15&&L.vs_index.t>=2;
  const bad=L.gap_bps!=null&&L.gap_bps<=-15;
  const read=L.gap_bps==null?'Too few trades to compare.':good?`<b>Reading:</b> buying stocks that were 2 or more deviations below their 60-day average did ${bps(L.gap_bps)} per trade better than holding the same stocks for the same number of days from random dates, and ${bps(L.vs_index.mean_bps)} better than the index over the same days.`:bad?`<b>Reading:</b> buying stretched stocks did worse than random entries (${bps(L.gap_bps)} per trade), so there is no sign of a bounce edge here.`:`<b>Reading:</b> the stretched-stock rule shows no clear edge: the gap to random entries is ${bps(L.gap_bps)} per trade${L.vs_index.mean_bps!=null?` and ${bps(L.vs_index.mean_bps)} against the index`:''}, not both large and statistically reliable. Treat the list below as a screen to study, not a signal.`;
  const dd=H.chosen.mean_bps!=null&&H.others.mean_bps!=null?H.chosen.mean_bps-H.others.mean_bps:null;
  const row=(p,i)=>`<tr class="row${i===QLS.mr?' on':''}" data-m="${i}" style="cursor:pointer"><td class="l"><b>${esc(p.s)}</b><div class="mut" style="font-size:11px">${esc((p.na||'').slice(0,28))} · ${esc(p.ind)}</div></td><td class="${over?'neg':'pos'}"><b>${p.z>0?'+':''}${T.fmt(p.z,2)}</b></td><td>${p.dev>0?'+':''}${T.fmt(p.dev,1)}%</td><td>${p.zr==null?'–':(p.zr>0?'+':'')+T.fmt(p.zr,2)}</td><td class="${p.d1>=0?'pos':'neg'}">${p.d1>0?'+':''}${T.fmt(p.d1,2)}%</td><td>${p.hl==null?'–':T.fmt(p.hl,0)+' d'}</td><td>${p.df==null?'–':T.fmt(p.df,2)}</td><td>${p.rev?'<b class="pos">Yes</b>':'<span class="mut">No</span>'}</td><td>${p.tr?p.tr+(p.tr_bps!=null?' · '+bps(p.tr_bps):''):'–'}</td><td>${p.liq==null?'–':T.fmt(p.liq,1)}</td></tr>`;
  b.innerHTML=`<div class="card" style="border-left:3px solid #c98a00"><p style="margin:0"><b>Read this first:</b> this is a research screen, not a buy list. A stock that has fallen a lot can keep falling, and one with bad news is cheap for a reason. Prices are end-of-day. Only the buy side can be traded in cash equity; the overbought side needs a short, which is possible only for stocks with futures. The index itself is at z ${MR.mkt_z==null?'–':(MR.mkt_z>0?'+':'')+T.fmt(MR.mkt_z,2)} against its own 60-day average, so when many stocks look stretched together, that is the market and not the stock.</p></div>
  <div class="card"><h3>Stocks stretched against their own average <span class="tag">${MR.n_oversold} below -${MR.z_in} · ${MR.n_overbought} above +${MR.z_in} · data to ${esc(MR.asof)}</span></h3>
  <div class="subtabs" style="margin:0 0 10px"><button data-s="over" class="${over?'on':''}">Oversold (${MR.n_oversold})</button><button data-s="high" class="${over?'':'on'}">Overbought (${MR.n_overbought})</button></div>
  <div class="scroll"><table class="stmt"><tr><th class="l">Stock</th><th>z vs 60-day avg</th><th>Price vs avg</th><th>z vs index</th><th>1 day</th><th>Half-life</th><th>DF stat</th><th>Reverts?</th><th>Past trades · avg</th><th>₹cr/day</th></tr>${P.map(row).join('')||'<tr><td class="l" colspan="10"><span class="mut">None right now.</span></td></tr>'}</table></div>
  <p class="mut" style="font-size:12px;margin-top:10px">z compares today's log price with the mean and spread of the previous ${MR.zwin} days. z vs index does the same for the stock's price divided by the index, so it shows how stretched the stock is on its own after the market's move. Half-life and DF stat come from the last 250 days: a DF stat below -2.86 and a half-life of 3 to 60 days is "Reverts?". ${MR.n_reverting} stocks pass that test now, and about ${T.fmt(MR.expected_by_luck,0)} would by luck alone. Past trades shows how often this rule traded that stock in the window and its average result after costs: a handful of trades means very little. Click a row to chart its z-score.</p></div>
  ${(MR.jumps&&MR.jumps.length)?`<div class="card" style="border-left:3px solid #c98a00"><h3>Left out: possible corporate action <span class="tag">${MR.jumps.length} stock${MR.jumps.length>1?'s':''}</span></h3><p style="margin:0 0 8px;font-size:13px">A one-day move of more than ${T.fmt(MR.jump_cut,0)}% in the last few months can be a split, bonus or demerger that the price data did not adjust for. That would look like a huge fall and a fake bargain, so these stocks are kept out of the lists and of the test until the move is old enough to leave the 60-day window. Open the chart to check if it was real.</p><div class="scroll"><table class="stmt"><tr><th class="l">Stock</th><th>One-day move</th><th class="l">Date</th></tr>${MR.jumps.map(j=>`<tr class="row" onclick="location.hash='#/stock/${esc(j.s)}'" style="cursor:pointer"><td class="l"><b>${esc(j.s)}</b><div class="mut" style="font-size:11px">${esc((j.na||'').slice(0,30))}</div></td><td class="${j.pct<0?'neg':'pos'}">${j.pct>0?'+':''}${T.fmt(j.pct,1)}%</td><td class="l">${esc(j.date)}</td></tr>`).join('')}</table></div></div>`:''}
  ${P.length?`<div class="card"><h3 id="mrt"></h3><div style="position:relative;height:250px"><canvas id="mrc" style="width:100%;height:100%"></canvas></div><p class="mut" style="font-size:12px;margin:14px 0 0">z-score for the last 120 days. The rule buys when it falls below -${MR.z_in} and exits when it is back at ${MR.z_out}.</p></div>`:''}
  <div class="card"><h3>Does the rule work? <span class="tag">all ${MR.n_stocks} stocks, ${MR.days} days</span></h3>
  <p style="margin:0 0 8px">Rule: buy at the next close after z falls below -${MR.z_in}, exit when z is back at ${MR.z_out}, stop below -${MR.z_stop}, limit ${MR.max_days} days, ${T.fmt(MR.cost_bps_side,0)} bps cost each side. The control holds the same stocks for the same number of days from random start dates.</p>
  <table class="stmt"><tr><th class="l">Test</th><th class="l">Result</th></tr><tr><td class="l"><b>Buy stretched stocks</b></td><td class="l">${tl(L.rule)}</td></tr><tr><td class="l"><b>Random entries, same stocks and holding days</b></td><td class="l">${tl(L.random_entry)}</td></tr><tr><td class="l"><b>Buy rule minus the index, same days</b></td><td class="l">${tl(L.vs_index)}</td></tr><tr><td class="l"><b>Short overbought stocks</b> <span class="mut">(futures only)</span></td><td class="l">${tl(Sh.rule)}; random entries ${bps(Sh.random_entry.mean_bps)}</td></tr></table>
  <p style="margin:10px 0 0">${read}</p></div>
  <div class="card"><h3>Did stocks that looked mean-reverting do better on data not used to choose them? <span class="tag">hold-out test</span></h3>
  <p style="margin:0 0 8px">Stocks were tested for mean reversion on the first ${MR.form_days} days (DF stat below -2.86 and half-life 3 to 60 days). The buy rule was then run on the next ${MR.test_days} days.</p>
  <table class="stmt"><tr><th class="l">Stocks</th><th class="l">Result on the hold-out</th></tr><tr><td class="l"><b>Looked mean-reverting</b> (${H.n_chosen})</td><td class="l">${tl(H.chosen)}</td></tr><tr><td class="l"><b>All others</b> (${H.n_others})</td><td class="l">${tl(H.others)}</td></tr></table>
  <p style="margin:10px 0 0">${dd==null?'<b>Reading:</b> too few trades in the chosen group to compare.':Math.abs(dd)<30?'<b>Reading:</b> stocks that passed the reversion test did not behave differently from the rest ('+bps(dd)+' per trade, inside the noise), so passing it is not a reason to prefer a stock.':dd>0?'<b>Reading:</b> the chosen stocks did '+bps(dd)+' per trade better, but with '+H.chosen.trades+' trades this is weak evidence.':'<b>Reading:</b> the chosen stocks did '+bps(dd)+' per trade worse than the rest.'}</p>
  <p class="mut" style="font-size:12px;margin:8px 0 0">Trades overlap in time and many start together in market-wide sell-offs, so the t-statistics are generous. Survivorship bias applies: only today's constituents are tested, so stocks that kept falling and were removed are missing, which flatters a buy-the-dip rule. Illiquid stocks may not be tradable at the close price.</p></div>`;
  b.querySelectorAll('[data-s]').forEach(e=>e.onclick=()=>{QLS.mrs=e.dataset.s;QLS.mr=0;redraw()});
  const paint=()=>{const p=P[QLS.mr];if(!p)return;$('#mrt').textContent=`${p.s}: z ${p.z>0?'+':''}${T.fmt(p.z,2)} against its 60-day average`;const zs=p.zs.map(v=>v==null?0:v),x=zs.map((_,i)=>String(i-zs.length+1));
    lineChart($('#mrc'),[{name:'z',x,y:zs,color:BRC()},{name:'+2',x,y:zs.map(()=>2),color:'#c62828'},{name:'-2',x,y:zs.map(()=>-2),color:'#c62828'}],{dec:1,zero:true})};
  b.querySelectorAll('tr[data-m]').forEach(r=>r.onclick=()=>{QLS.mr=+r.dataset.m;b.querySelectorAll('tr[data-m]').forEach(q=>q.classList.toggle('on',q===r));paint()});
  paint();
}
function labKelly(b){
  const K=QLS.kp,p=Math.min(99.9,Math.max(0.1,+K.p||55))/100,g=Math.max(0.01,(+K.g||100)/100),l=Math.min(100,Math.max(1,+K.l||100))/100,nb=Math.max(10,Math.min(1000,Math.round(+K.n||100)));
  const R=SIM.kelly(p,g,l),fx=(v,d)=>T.fmt(v,d),pc=v=>fx(v*100,1)+'%';
  const f0=R.f,sizes=[['Half Kelly',f0/2],['Full Kelly',f0],['Double Kelly',Math.min(f0*2,R.fmax)]];
  const runs=f0>0?sizes.map(z=>[z[0],z[1],SIM.betRun(p,g,l,z[1],nb,3000,5)]):[];
  const top=f0>0?Math.min(R.fmax,Math.max(f0*2.6,0.05)):Math.min(R.fmax,0.5),N=40,xs=[],ys=[];
  for(let i=0;i<=N;i++){const f=top*i/N;xs.push(fx(f*100,0)+'%');const v=R.growth(f);ys.push(isFinite(v)?v*100:null)}
  b.innerHTML=`<div class="card"><h3>Kelly criterion <span class="tag">how much to stake on a bet with an edge</span></h3>
   <p class="mut" style="margin:0 0 10px;font-size:13px">If you repeat a bet that wins with probability p and pays a gain g per ₹1 staked (losing a fraction l of the stake otherwise), the Kelly fraction f* = p/l − (1−p)/g maximises the long-run growth of your capital. Betting more than that grows the capital more slowly and shakes it more; betting too much loses money in the long run even with an edge.</p>
   <div class="qform"><label>Chance of winning %<input id="kp" type="number" min="0.1" max="99.9" step="0.5" value="${K.p}"></label>
    <label>Gain when you win % of the stake<input id="kg" type="number" min="1" step="5" value="${K.g}"></label>
    <label>Loss when you lose % of the stake<input id="kl" type="number" min="1" max="100" step="5" value="${K.l}"></label>
    <label>Number of bets to simulate<input id="kn" type="number" min="10" max="1000" step="10" value="${K.n}"></label></div></div>
   <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${qtile('Expected value per ₹1 staked',(R.edge>=0?'+':'')+fx(R.edge,3),R.edge>0?'positive edge':'no edge',R.edge>0?'pos':'neg')}${qtile('Full Kelly stake',f0>0?pc(f0):'0%',f0>0?'of your capital each bet':'do not bet')}${qtile('Half Kelly',f0>0?pc(f0/2):'0%','the usual practical size')}${qtile('Growth at full Kelly',f0>0?fx(R.growth(f0)*100,2)+'% a bet':'–','compounded, per bet')}${qtile('Growth turns negative above',R.breakeven!=null?pc(R.breakeven):f0>0?'never (below 100%)':'–','over-betting point')}</div>
   ${f0>0?`<div class="card"><h3>Growth against stake size</h3><canvas id="kcv" style="height:250px"></canvas><p class="mut" style="font-size:12px;margin:10px 0 0">Growth rate per bet, in %, for each stake as a share of capital. The peak is the Kelly fraction; the curve is flatter to the left, so staking a bit less than Kelly costs little growth and cuts the risk a lot, while staking more than Kelly is penalised quickly.</p></div>
   <div class="card"><h3>What ${nb} bets in a row look like <span class="tag">3,000 simulated runs, ₹1 start</span></h3>
   <table class="stmt"><tr><th class="l">Stake</th><th>Per bet</th><th>Median final</th><th>Bad case (10th pct)</th><th>Good case (90th pct)</th><th>Ends below start</th><th>A 50% drawdown on the way</th></tr>${runs.map(r=>`<tr><td class="l"><b>${r[0]}</b></td><td>${pc(r[1])}</td><td>${fx(r[2].median,2)}×</td><td>${fx(r[2].p10,2)}×</td><td>${fx(r[2].p90,2)}×</td><td>${fx(r[2].pLoss*100,0)}%</td><td>${fx(r[2].pDD50*100,0)}%</td></tr>`).join('')}</table>
   <p class="mut" style="font-size:12px;margin:10px 0 0">Full Kelly has the best median growth but large swings: it often halves the capital at some point on the way. That is why most people use half or a quarter of it. The probability p and the payoffs are never known exactly, and an overestimated edge makes Kelly overbet, so treat the answer as an upper limit.</p></div>`:`<div class="card"><p style="margin:0"><b>No edge, no bet.</b> With a ${fx(p*100,0)}% chance of winning ${fx(g*100,0)}% against losing ${fx(l*100,0)}%, the expected value is not positive, so the Kelly fraction is zero. Raise the win probability or the payoff to see a stake.</p></div>`}`;
  const bind=(id,k)=>{const e=$('#'+id);e.onchange=()=>{QLS.kp[k]=parseFloat(e.value);labKelly(b)}};bind('kp','p');bind('kg','g');bind('kl','l');bind('kn','n');
  const cv=$('#kcv');if(cv)lineChart(cv,[{name:'Growth',x:xs,y:ys.map(v=>v==null?-50:v),color:BRC()}],{dec:2,zero:true});
}
function labPairs(b,SA){
  if(!SA||!SA.pairs){b.innerHTML=qnone('Pairs data is not available yet. Run the Evening update workflow once.');return}
  const H=SA.holdout,S=H.selected,R=H.random,P=SA.pairs;
  if(QLS.sp==null||QLS.sp>=P.length)QLS.sp=0;
  const rd=z=>Math.abs(z)>=2?'Stretched':Math.abs(z)>=1.5?'Getting stretched':'Near fair';
  const lg=(p)=>p.z>0?`<b class="neg">${esc(p.a)}</b> rich · <b class="pos">${esc(p.b)}</b> cheap`:`<b class="pos">${esc(p.a)}</b> cheap · <b class="neg">${esc(p.b)}</b> rich`;
  const bps=v=>v==null?'–':(v>0?'+':'')+T.fmt(v,0)+' bps';
  const tl=x=>x.mean_bps==null?'too few trades':`${x.trades} trades, ${bps(x.mean_bps)} per trade after costs, ${T.fmt(x.win,0)}% winners (t ${T.fmt(x.t,1)})`;
  const added=(S.mean_bps!=null&&R.mean_bps!=null)?(S.mean_bps-R.mean_bps):null;
  b.innerHTML=`<div class="card" style="border-left:3px solid #c98a00"><p style="margin:0"><b>Read this first:</b> this is a research view, not a trade list. A pair trade needs a short leg, which cash equity does not allow (only stocks with futures can be shorted), prices are end-of-day, and with ${T.fmt(SA.pairs_tested,0)} pairs tested about ${T.fmt(SA.expected_false,0)} would look cointegrated by luck alone. The hold-out below shows how the method did on data it did not choose from.</p></div>
  <div class="card"><h3>Pairs that look cointegrated now <span class="tag">${SA.live_passing} pass · data to ${esc(SA.asof)}</span></h3>
  <div class="stats" style="margin:0 0 10px"><div class="stat"><div class="k">Stocks scanned</div><div class="sv">${SA.n_stocks}</div></div><div class="stat"><div class="k">Pairs tested</div><div class="sv">${T.fmt(SA.pairs_tested,0)}</div></div><div class="stat"><div class="k">Same industry only</div><div class="sv">${SA.n_industries} industries</div></div><div class="stat"><div class="k">Window</div><div class="sv">${SA.days} days</div></div></div>
  <div class="scroll"><table class="stmt"><tr><th class="l">Pair (A vs B)</th><th class="l">Industry</th><th>Hedge ratio</th><th>ADF stat</th><th>Half-life</th><th>Return corr.</th><th>Spread z</th><th class="l">Reading</th></tr>${P.map((p,i)=>`<tr class="row${i===QLS.sp?' on':''}" data-p="${i}" style="cursor:pointer"><td class="l"><b>${esc(p.a)}</b> / <b>${esc(p.b)}</b></td><td class="l">${esc(p.ind)}</td><td>${T.fmt(p.beta,2)}</td><td>${T.fmt(p.adf,2)}</td><td>${T.fmt(p.hl,0)} d</td><td>${T.fmt(p.corr,2)}</td><td class="${Math.abs(p.z)>=2?(p.z>0?'neg':'pos'):''}"><b>${p.z>0?'+':''}${T.fmt(p.z,2)}</b></td><td class="l">${Math.abs(p.z)>=1.5?lg(p):'<span class="mut">Near fair</span>'}</td></tr>`).join('')}</table></div>
  <p class="mut" style="font-size:12px;margin-top:10px">Click a row to chart its spread. Only same-industry pairs are tested. The spread is log A minus hedge ratio times log B; ADF below ${T.fmt(SA.cv5,2)} is the 5% Engle-Granger bar for a stationary spread, and the half-life must be ${SA.hl_range[0]} to ${SA.hl_range[1]} days. Spread z compares today's spread with its own last 60 days. Positive z means A is expensive against B.</p></div>
  <div class="card"><h3 id="spt"></h3><div style="position:relative;height:250px"><canvas id="spc" style="width:100%;height:100%"></canvas></div><p class="mut" style="font-size:12px;margin:14px 0 0">Spread z-score for the last 120 days. The rule below enters when it passes ±${SA.z_in} and exits at 0.</p></div>
  <div class="card"><h3>Did it work on data it did not pick from? <span class="tag">hold-out test</span></h3>
  <p style="margin:0 0 8px">Pairs and hedge ratios were chosen on the first ${SA.form_days} days. The rule was then run on the next ${SA.test_days} days: enter at |z| above ${SA.z_in} on the next close, exit at 0, stop at ${SA.z_stop}, limit ${SA.max_days} days, ${T.fmt(SA.cost_bps_leg,0)} bps cost per leg per side.</p>
  <table class="stmt"><tr><th class="l">Pairs</th><th class="l">Result on the hold-out</th></tr><tr><td class="l"><b>Chosen by cointegration</b> (${H.n_selected} pairs)</td><td class="l">${tl(S)}</td></tr><tr><td class="l"><b>Random same-industry pairs</b> (${H.n_random} pairs)</td><td class="l">${tl(R)}</td></tr></table>
  <p style="margin:10px 0 0">${added==null?'Too few trades to compare.':(S.t!=null&&S.t>=2&&added>=15)?'<b>Reading:</b> pairs chosen by cointegration did '+bps(added)+' per trade better than random pairs on data they were not chosen from.':added<=-15?'<b>Reading:</b> choosing by cointegration did worse than random pairs on the hold-out ('+bps(added)+' per trade).':'<b>Reading:</b> choosing pairs by cointegration made no meaningful difference: the gap to random same-industry pairs is only '+bps(added)+' per trade, well inside the noise. Any gain comes from the entry rule, not from the pair selection, so treat the list above as a screen to study, not an edge.'}</p>
  <p class="mut" style="font-size:12px;margin:8px 0 0">${H.n_selected} of ${T.fmt(SA.pairs_tested,0)} pairs passed on the formation window. Trades overlap in time and share stocks, so the t-statistics are generous. No short-selling cost, borrow or margin is included.</p></div>`;
  const paint=()=>{const p=P[QLS.sp];$('#spt').textContent=`Spread of ${p.a} vs ${p.b}  (z ${p.z>0?'+':''}${T.fmt(p.z,2)})`;const zs=p.zs.map(v=>v==null?0:v),x=zs.map((_,i)=>String(i-zs.length+1));
    lineChart($('#spc'),[{name:'z',x,y:zs,color:BRC()},{name:'+2',x,y:zs.map(()=>2),color:'#c62828'},{name:'-2',x,y:zs.map(()=>-2),color:'#c62828'}],{dec:1,zero:true})};
  b.querySelectorAll('tr[data-p]').forEach(r=>r.onclick=()=>{QLS.sp=+r.dataset.p;b.querySelectorAll('tr[data-p]').forEach(q=>q.classList.toggle('on',q===r));paint()});
  paint();
}
function labRank(b,F,nm,redraw){
  const comp=qComposite(F,QW),inds=[...new Set(Object.values(F.stocks).map(x=>x.i).filter(Boolean))].sort();
  let rows=Object.entries(comp).filter(([s])=>{const x=F.stocks[s];return(QLS.idx==='all'||x.x===QLS.idx)&&(!QLS.ind||x.i===QLS.ind)&&(x.liq||0)>=QLS.liq});
  rows.sort((p,q)=>QLS.dir==='top'?q[1].z-p[1].z:p[1].z-q[1].z);const total=rows.length;rows=rows.slice(0,30);
  const cell=(x,k)=>{const p=x.p[k];return `<td class="${p==null?'':p>=70?'pos':p<=30?'neg':''}">${p==null?'–':T.fmt(p,0)}</td>`};
  b.innerHTML=`<div class="card"><h3>Composite weights <span class="tag">saved in this browser</span></h3><div class="qform">${FCOMP.map(k=>`<label title="${FHELP[k]}">${FN[k]} %<input type="number" min="0" max="100" step="5" data-w="${k}" value="${QW[k]}"></label>`).join('')}<button id="qwreset">Reset</button></div>
    <div class="qform" style="margin-top:8px"><label>Show<select id="qdir"><option value="top"${QLS.dir==='top'?' selected':''}>Highest</option><option value="bot"${QLS.dir==='bot'?' selected':''}>Lowest</option></select></label><label>Index<select id="qidx"><option value="all">All</option><option value="nifty500"${QLS.idx==='nifty500'?' selected':''}>Nifty 500</option><option value="microcap250"${QLS.idx==='microcap250'?' selected':''}>Microcap 250</option></select></label><label>Industry<select id="qind"><option value="">All</option>${inds.map(i=>`<option${QLS.ind===i?' selected':''}>${esc(i)}</option>`).join('')}</select></label><label>Min traded value ₹ cr/day<input id="qliq" type="number" min="0" step="0.5" value="${QLS.liq}"></label></div></div>
    <div class="card scroll"><h3>${QLS.dir==='top'?'Highest':'Lowest'} composite scores <span class="tag">${total} stocks match</span></h3><table class="stmt" data-sortable><tr><th class="l">Stock</th><th>Rank</th><th>Composite z</th>${FCOMP.map(k=>`<th>${FN[k]}</th>`).join('')}<th>Traded ₹cr/day</th></tr>${rows.map(([s,c])=>{const x=F.stocks[s];return `<tr class="row" onclick="location.hash='#/stock/${esc(s)}/quant'"><td class="l"><b>${esc(s)}</b><div class="mut" style="font-size:11px">${esc((nm[s]||'').slice(0,30))} · ${esc(x.i||'')}</div></td><td>${c.rank}</td><td>${T.fmt(c.z,2)}</td>${FCOMP.map(k=>cell(x,k)).join('')}<td>${T.fmt(x.liq,1)}</td></tr>`}).join('')}</table>
    <p class="mut" style="font-size:12px">Factor columns are percentiles (100 = best). The composite is the weighted average of group-neutral z-scores, re-ranked across the universe. Fundamentals are the latest annual statements, so this is a current snapshot, not something we can back-test; the next tab tests the price-based factors. This is a screening aid, not a recommendation.</p></div>`;
  b.querySelectorAll('[data-w]').forEach(i=>i.onchange=()=>{QW[i.dataset.w]=Math.max(0,parseFloat(i.value)||0);if(!FCOMP.some(k=>QW[k]>0))QW.value=25;saveQW();redraw()});
  $('#qwreset').onclick=()=>{QW={value:25,quality:25,momentum:25,lowvol:25,growth:0};saveQW();redraw()};
  $('#qdir').onchange=e=>{QLS.dir=e.target.value;redraw()};$('#qidx').onchange=e=>{QLS.idx=e.target.value;redraw()};$('#qind').onchange=e=>{QLS.ind=e.target.value;redraw()};$('#qliq').onchange=e=>{QLS.liq=parseFloat(e.target.value)||0;redraw()};
}
function labBt(b,F){
  const B=F.bt||{},keys=Object.keys(B);if(!keys.length){b.innerHTML=qnone('Back-test results are not available yet.');return}
  if(!B[QLS.bt])QLS.bt=keys[0];const x=B[QLS.bt];
  b.innerHTML=`<div class="subtabs">${keys.map(k=>`<button data-b="${k}" class="${k===QLS.bt?'on':''}">${esc(B[k].label)}</button>`).join('')}</div>
  <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${qtile('Long-short, annualised',pfx(x.ls_ann),'top fifth minus bottom fifth',cls(x.ls_ann))}${qtile('t-statistic',T.fmt(x.ls_t,2),Math.abs(x.ls_t)>=2?'statistically significant':'not significant',Math.abs(x.ls_t)>=2?(x.ls_t>0?'pos':'neg'):'')}${qtile('Months with a gain',T.fmt(x.ls_hit,0)+'%',x.periods+' monthly periods')}${qtile('Average rank IC',T.fmt(x.ic,3),'t = '+T.fmt(x.ic_t,2))}${qtile('Long-short volatility',T.fmt(x.ls_vol,1)+'%','annualised')}</div>
  <div class="card"><h3>Growth of ₹1 <span class="tag">${esc(x.from)} to ${esc(x.to)} · ${F.bt_universe} liquid stocks · monthly rebalance</span></h3><canvas id="qbc" style="height:280px"></canvas>${qleg([['Top fifth (Q5)',BRC()],['Bottom fifth (Q1)','#c62828'],['Long-short','#2f6fdb']])}</div>
  <div class="card"><h3>Return by factor quintile <span class="tag">annualised, equal-weighted</span></h3><table class="stmt"><tr><th class="l"></th>${x.q_ann.map((_,i)=>`<th>Q${i+1}${i===0?' (lowest)':i===4?' (highest)':''}</th>`).join('')}</tr><tr><td class="l">Annualised return</td>${x.q_ann.map(v=>`<td class="${cls(v)}">${pfx(v)}</td>`).join('')}</tr></table>
  <p class="mut" style="font-size:12px"><b>Read this with care.</b> Stocks are sorted into fifths by the factor on each month-end using only data up to that day; the next month's equal-weighted returns are recorded. The universe is today's constituents with at least 3 years of history, so stocks that were delisted or fell out of the indices are missing (survivorship bias flatters long-only results). No transaction costs or impact are deducted, and microcaps are costly to trade. The t-statistic is Newey-West adjusted. A rank IC around 0.02 to 0.05 is typical for a real factor; a t-statistic below 2 means the result could be noise. Only price-based factors are tested; value, quality and growth need point-in-time fundamentals which this repository does not hold.</p></div>`;
  b.querySelectorAll('[data-b]').forEach(e=>e.onclick=()=>{QLS.bt=e.dataset.b;labBt(b,F)});
  const c=x.cum,xs=c.d.map(d=>d.slice(2));lineChart($('#qbc'),[{name:'Q5',x:xs,y:c.q5,color:BRC()},{name:'Q1',x:xs,y:c.q1,color:'#c62828'},{name:'L-S',x:xs,y:c.ls,color:'#2f6fdb'}],{dec:2});
}
function labPca(b,P,nm){
  if(!P){b.innerHTML=qnone(NOQ);return}
  const mx=Math.max(...P.eig);
  b.innerHTML=`<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${qtile('Stocks in the model',P.n_assets,P.n_obs+' daily returns each')}${qtile('Real common factors',P.n_signif,'eigenvalues above the random-noise edge '+T.fmt(P.mp_edge,2))}${qtile('Variance they explain',T.fmt(P.explained_top,0)+'%','of total return variance')}</div>
  <div class="card"><h3>Eigenvalues <span class="tag">scree</span></h3><div class="qscree">${P.eig.map((e,i)=>`<div class="qcol" title="PC${i+1}: ${T.fmt(e,2)}"><i class="${e>P.mp_edge?'e':'o'}" style="height:${Math.min(100,e/mx*100)}%"></i><span>${i+1}</span></div>`).join('')}</div><p class="mut" style="font-size:12px">Green bars sit above what a market of unrelated stocks would produce by chance (Marchenko-Pastur edge ${T.fmt(P.mp_edge,2)}), so they are treated as real shared drivers. Grey bars are noise. ${esc(P.note)}</p></div>
  <div class="card scroll"><h3>What each factor is</h3><table class="stmt"><tr><th class="l">Factor</th><th>Variance</th><th class="l">Highest loadings</th><th class="l">Lowest loadings</th><th class="l">Industry tilt (up / down)</th></tr>${P.pcs.map(p=>`<tr><td class="l"><b>PC${p.k}</b>${p.k===1?' <span class="mut">market</span>':''}</td><td>${T.fmt(p.var_pct,1)}%</td><td class="l" style="white-space:normal">${p.pos.slice(0,5).map(x=>esc(x[0])).join(', ')}</td><td class="l" style="white-space:normal">${p.neg.slice(0,5).map(x=>esc(x[0])).join(', ')}</td><td class="l" style="white-space:normal">${p.ind_pos.map(x=>esc(x[0])).join(', ')||'–'} <span class="mut">/</span> ${p.ind_neg.map(x=>esc(x[0])).join(', ')||'–'}</td></tr>`).join('')}</table><p class="mut" style="font-size:12px">PC1 loads on nearly every stock with the same sign. For PC2 onward the sign is arbitrary: read the two ends as opposite sides of one theme (for example banks against IT).</p></div>
  <div class="card scroll"><h3>Clusters of stocks that move together</h3><table class="stmt"><tr><th class="l">Cluster</th><th>Stocks</th><th class="l">Industry mix</th></tr>${P.clusters.map(c=>`<tr><td class="l"><b>${esc(c.label)}</b></td><td>${c.n}</td><td class="l" style="white-space:normal">${c.mix.map(m=>esc(m[0])+' '+m[1]).join(' · ')}</td></tr>`).join('')}</table><p class="mut" style="font-size:12px">Ward clustering on each stock's loadings on factors 2 to 6, so the market factor does not swamp the grouping. Open a stock's Quant tab → Market structure to see its cluster mates.</p></div>`;
}
function labPort(b,F,nm,PCA){
  const p=QLS.pf;p.F=F;const M={equal:'Equal weight',minvar:'Minimum variance',maxsharpe:'Maximum Sharpe',rp:'Risk parity',hrp:'Hierarchical risk parity'};
  b.innerHTML=`<div class="card"><h3>Portfolio builder</h3><div class="qform" style="align-items:flex-start"><label style="flex:1;min-width:260px">Stocks (symbols, 2 to 40, separated by space or comma)<textarea id="pfs" rows="3" style="width:100%">${esc(p.syms)}</textarea></label>
    <div style="display:flex;flex-direction:column;gap:8px"><label>Method<select id="pfm">${Object.entries(M).map(([k,v])=>`<option value="${k}"${p.method===k?' selected':''}>${v}</option>`).join('')}</select></label><label>Max weight per stock %<input id="pfc" type="number" min="3" max="100" step="1" value="${p.cap}"></label><label>Estimation window (days)<input id="pfl" type="number" min="120" max="1000" step="21" value="${p.look}"></label></div></div>
    <div class="qform" style="margin-top:8px"><button id="pftop" title="Skips stocks with less than about 3 years of price history">Fill with top 15 by composite</button><button id="pfrun" class="primary">Build portfolio</button><span id="pfst" class="mut"></span></div></div><div id="pfout"></div>`;
  $('#pftop').onclick=()=>{if(!F)return;const ok=PCA&&PCA.stocks?(s=>!!PCA.stocks[s]):(()=>true);const c=Object.entries(qComposite(F,QW)).filter(([s])=>(F.stocks[s].liq||0)>=2&&ok(s)).sort((a,b)=>b[1].z-a[1].z).slice(0,15).map(e=>e[0]);$('#pfs').value=c.join(', ')};
  $('#pfrun').onclick=()=>{p.syms=$('#pfs').value;p.method=$('#pfm').value;p.cap=parseFloat($('#pfc').value)||100;p.look=Math.max(120,parseInt($('#pfl').value)||252);runPort(p,M,nm)};
  if(p.res)showPort(p,M,nm,p.res);
}
async function runPort(p,M,nm){
  const st=$('#pfst'),out=$('#pfout');
  const syms=[...new Set(p.syms.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
  if(syms.length<2||syms.length>40){st.textContent='Enter between 2 and 40 symbols.';return}
  if(p.cap/100*syms.length<1){st.innerHTML=`<span class="neg">With ${syms.length} stocks the maximum weight must be at least ${T.fmt(100/syms.length,1)}%.</span>`;return}
  st.textContent='Loading prices…';out.innerHTML='';
  const px=await Promise.all(syms.map(async s=>{const r=await table(`data/prices/${s}.csv`);const m=new Map();r.forEach(x=>{const c=T.num(x.Close??x.close);if(c!=null&&c>0)m.set(x.Date??x.date,c)});return m}));
  const bad=syms.filter((s,i)=>px[i].size<300);if(bad.length){st.innerHTML=`<span class="neg">No usable price history for: ${esc(bad.join(', '))}. Remove them and try again.</span>`;return}
  let dates=[...px[0].keys()].filter(d=>px.every(m=>m.has(d))).sort();
  if(dates.length<p.look+60){st.innerHTML=`<span class="neg">Only ${dates.length} common trading days across these stocks; need at least ${p.look+60}. Try a shorter window or drop the newest listing.</span>`;return}
  dates=dates.slice(-1260);
  const R=[];for(let t=1;t<dates.length;t++)R.push(px.map(m=>m.get(dates[t])/m.get(dates[t-1])-1));
  const bigjump=R.some(r=>r.some(x=>Math.abs(x)>.35));
  const PF=window.PF,cap=p.cap/100;
  const train=R.slice(-p.look);
  st.textContent='Optimising…';await new Promise(r=>setTimeout(r,20));
  const lw=PF.ledoitWolf(train),C=PF.annualise(lw.cov),m0=PF.mean(train).map(x=>x*PF.TD),g=m0.reduce((a,c)=>a+c,0)/m0.length,mu=m0.map(x=>.5*x+.5*g);
  const W={};for(const k of Object.keys(M))W[k]=PF.weights(k,train,{cap});
  const w=W[p.method],stt=k=>PF.stats(W[k],C,mu);
  let fr=null;if(syms.length>=3){const F0=PF.frontier(C,mu,cap,0,30);fr=F0}
  p.res={syms,w,W,C,mu,stt:Object.fromEntries(Object.keys(M).map(k=>[k,stt(k)])),fr,lwShrink:lw.shrink,n:dates.length,from:dates[0],to:dates[dates.length-1],bigjump,rc:PF.riskContrib(w,C),wf:null,wfN:Math.max(0,R.length-p.look)};
  showPort(p,M,nm,p.res);
  // walk-forward in the background
  const methods=['equal','minvar','hrp','rp','maxsharpe'];
  if(R.length<p.look+63){st.textContent='';$('#pfwf').innerHTML='<p class="mut">History is too short for a walk-forward test with this window.</p>';return}
  const wf=await PF.walkForwardAsync(R,methods,{look:p.look,hold:21,cap,costBps:10,rf:.065},f=>{st.textContent=`Walk-forward test ${Math.round(f*100)}%…`});
  p.res.wf=wf;st.textContent='';if(p.res===p.res&&$('#pfwf'))showWf(p,M,wf,dates);
}


// ----- Barra-style risk breakdown (inside the portfolio builder) -----
let BARRA;
async function riskCard(p,nm,r){
  const el=$('#pfrisk');if(!el)return;
  if(BARRA===undefined)BARRA=await get('data/quant/barra.json','json');
  const B=BARRA,el2=$('#pfrisk');if(!el2)return;
  if(!B){el2.innerHTML='<h3>Where the risk comes from</h3><p class="mut">The factor risk model has not been built yet. Run the <b>Evening update</b> workflow (part "quant").</p>';return}
  const nS=B.styles.length,K=B.inds.length+nS,nI=B.inds.length,names=B.inds.concat(B.styles);
  const use=[];r.syms.forEach((s,i)=>{if(B.stocks[s]&&r.w[i]>1e-9)use.push({s,w:r.w[i],b:B.stocks[s]})});
  const miss=r.syms.filter((s,i)=>r.w[i]>1e-9&&!B.stocks[s]);
  if(use.length<2){el2.innerHTML='<h3>Where the risk comes from</h3><p class="mut">Fewer than two of these stocks are in the factor model, so no breakdown can be shown.</p>';return}
  const tw=use.reduce((a,x)=>a+x.w,0);use.forEach(x=>x.w/=tw);
  const x=new Array(K).fill(0);use.forEach(u=>{x[u.b.i]+=u.w;u.b.x.forEach((v,k)=>{x[nI+k]+=u.w*v})});
  const Fx=B.F.map(row=>row.reduce((a,v,j)=>a+v*x[j],0)),fv=x.reduce((a,v,k)=>a+v*Fx[k],0);
  const sp=use.map(u=>u.w*u.w*u.b.sv),sv=sp.reduce((a,v)=>a+v,0),tv=fv+sv,vol=Math.sqrt(tv);
  const cs=x.map((v,k)=>v*Fx[k]/tv);                       // each factor's share of total variance (they sum to the factor share)
  const indShare=cs.slice(0,nI).reduce((a,v)=>a+v,0),styleShare=cs.slice(nI).reduce((a,v)=>a+v,0),specShare=sv/tv;
  const indRows=B.inds.map((n,k)=>({n,w:x[k],c:cs[k]})).filter(o=>o.w>1e-6).sort((a,b)=>b.w-a.w);
  const stRows=B.styles.map((n,k)=>({n,e:x[nI+k],c:cs[nI+k]}));
  const top=use.map((u,i)=>({s:u.s,c:sp[i]/tv})).sort((a,b)=>b.c-a.c).slice(0,5);
  const d=B.diag||{},bar=(v,mx)=>`<div class="qpb"><i class="${v>=0?'g':'r'}" style="width:${mx>0?Math.min(100,Math.abs(v)/mx*100):0}%"></i></div>`;
  const mxI=Math.max(...indRows.map(o=>Math.abs(o.c)),.01),mxS=Math.max(...stRows.map(o=>Math.abs(o.c)),.01);
  const cov=r.stt[p.method]?r.stt[p.method].vol:null;
  el2.innerHTML=`<h3>Where the risk comes from <span class="tag">factor risk model · ${esc(B.asof)}</span></h3>
   <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${qtile('Volatility (factor model)',T.fmt(vol*100,1)+'%','annualised'+(cov!=null?' · covariance method above: '+T.fmt(cov*100,1)+'%':''))}${qtile('From industries',T.fmt(indShare*100,0)+'%','of total variance')}${qtile('From style factors',T.fmt(styleShare*100,0)+'%',B.styles.map(s=>s.toLowerCase()).join(', '))}${qtile('Stock-specific',T.fmt(specShare*100,0)+'%','not shared with other stocks',specShare>.5?'pos':'')}</div>
   ${miss.length?`<p class="warn" style="font-size:13px;margin:8px 0">${miss.length} stock${miss.length>1?'s are':' is'} not in the factor model (${esc(miss.slice(0,6).join(', '))}${miss.length>6?'…':''}) and ${miss.length>1?'are':'is'} left out; the rest are rescaled to 100%.</p>`:''}
   <div class="two" style="margin-top:10px"><div class="card scroll"><h4 style="margin:0 0 6px">Style exposures</h4><table class="stmt"><tr><th class="l">Factor</th><th>Exposure (z)</th><th style="width:30%">Share of variance</th><th>%</th></tr>${stRows.map(o=>`<tr><td class="l">${esc(o.n)}</td><td class="${o.e>.05?'pos':o.e<-.05?'neg':''}">${o.e>=0?'+':''}${T.fmt(o.e,2)}</td><td>${bar(o.c,mxS)}</td><td>${T.fmt(o.c*100,1)}</td></tr>`).join('')}</table><p class="mut" style="font-size:12px;margin:6px 0 0">Exposure is in standard deviations versus the average stock: +1 means the portfolio sits one standard deviation above the market on that trait.</p></div>
   <div class="card scroll"><h4 style="margin:0 0 6px">Industry exposure</h4><table class="stmt"><tr><th class="l">Industry</th><th>Weight %</th><th style="width:30%">Share of variance</th><th>%</th></tr>${indRows.map(o=>`<tr><td class="l">${esc(o.n)}</td><td>${T.fmt(o.w*100,1)}</td><td>${bar(o.c,mxI)}</td><td>${T.fmt(o.c*100,1)}</td></tr>`).join('')}</table></div></div>
   <p class="mut" style="font-size:12.5px;margin:8px 0 0">Largest stock-specific risks: ${top.map(t=>`<b>${esc(t.s)}</b> ${T.fmt(t.c*100,1)}%`).join(', ')}. A negative share means that factor offsets risk elsewhere in the portfolio.</p>
   <p class="mut" style="font-size:12px;margin-top:8px">${d.portfolios?`Out-of-sample check: the model was fitted on the first ${B.n_days-(d.test_days||0)} days and used to predict ${d.portfolios} random ${d.stocks_each}-stock portfolios over the next ${d.test_days} days. Realised volatility averaged <b>${T.fmt(d.ratio_mean,2)}×</b> the prediction (1.00 is perfect), and predicted and realised moved together with correlation ${T.fmt(d.corr,2)}.${d.ratio_lowbeta!=null?` For portfolios of low-beta (defensive) stocks the ratio was ${T.fmt(d.ratio_lowbeta,2)}×, and for high-beta stocks ${T.fmt(d.ratio_highbeta,2)}×.`:''} `:''}${esc(B.note)} Daily fit explains ${T.fmt(B.r2,0)}% of cross-sectional variance on average. Factor risk numbers come from the last ${B.n_days} days with a ${B.halflife}-day half-life, so they react to recent markets.</p>`;
}
// ----- Black-Litterman (inside the portfolio builder) -----
function blCard(p,nm,r){
  const el=$('#pfbl');if(!el||!window.PF)return;
  p.bl=p.bl||{txt:'',delta:2.5};
  const ex=r.syms.slice(0,2),eg=ex.length>1?`${ex[0]} 15\n${ex[1]} > ${ex[0]} 3 high`:'';
  el.innerHTML=`<h3>Black-Litterman: blend your views with the market <span class="tag">optional</span></h3>
   <p class="mut" style="margin:0 0 8px;font-size:13px">Starts from the returns the market is already pricing in (market-cap weights and the covariance above), then moves them toward your views in proportion to how confident you are. Stocks you have no view on stay close to the market.</p>
   <div class="qform" style="align-items:flex-start"><label style="flex:1;min-width:260px">Your views, one per line<textarea id="blv" rows="4" style="width:100%" placeholder="${esc(eg)}">${esc(p.bl.txt)}</textarea></label>
    <div style="display:flex;flex-direction:column;gap:8px"><label>Risk aversion<input id="bld" type="number" min="0.5" max="10" step="0.1" value="${p.bl.delta}"></label><button id="blgo" class="primary">Blend views</button></div></div>
   <p class="mut" style="font-size:12px;margin:6px 0">Write <b>SYMBOL return%</b> for a view on one stock (expected annual return), or <b>A &gt; B gap%</b> for "A beats B by this much a year". Add <b>low</b>, <b>medium</b> or <b>high</b> at the end for confidence (default medium).</p>
   <div id="blout"></div>`;
  $('#blgo').onclick=()=>{p.bl.txt=$('#blv').value;p.bl.delta=Math.max(.5,parseFloat($('#bld').value)||2.5);blRun(p,nm,r)};
  if(p.bl.res&&p.bl.res.key===r.from+r.to+r.syms.join())blShow(p,nm,r,p.bl.res);
}
function blRun(p,nm,r){
  const out=$('#blout'),syms=r.syms,n=syms.length,PF=window.PF,cap=p.cap/100,errs=[],views=[];
  const CF={low:.25,med:.5,medium:.5,high:.75},tau=.05;
  p.bl.txt.split(/\n/).map(l=>l.trim()).filter(Boolean).forEach(line=>{
    const m=line.match(/^([A-Za-z0-9&\-]+)\s*(?:>\s*([A-Za-z0-9&\-]+))?\s+(-?\d+(?:\.\d+)?)\s*%?\s*(low|medium|med|high|\d+\s*%?)?$/i);
    if(!m){errs.push(`Could not read: "${line}"`);return}
    const a=m[1].toUpperCase(),b=m[2]?m[2].toUpperCase():null,val=parseFloat(m[3])/100;let cf=.5;
    if(m[4]){const t=m[4].toLowerCase();cf=CF[t]!=null?CF[t]:Math.min(.95,Math.max(.05,parseFloat(t)/100))}
    const ia=syms.indexOf(a),ib=b?syms.indexOf(b):-1;
    if(ia<0||(b&&ib<0)){errs.push(`${esc(ia<0?a:b)} is not in the portfolio above: "${esc(line)}"`);return}
    if(b&&ia===ib){errs.push(`Same stock on both sides: "${esc(line)}"`);return}
    const row=new Array(n).fill(0);row[ia]=1;if(b)row[ib]=-1;
    views.push({p:row,q:val,conf:cf,label:b?`${a} beats ${b} by ${T.fmt(val*100,1)}% a year`:`${a} returns ${T.fmt(val*100,1)}% a year`,confTxt:cf<=.3?'low':cf<=.6?'medium':'high'});
  });
  if(errs.length){out.innerHTML=`<p class="neg" style="font-size:13px">${errs.join('<br>')}</p>`;return}
  const F=p.F,mc=r.syms.map(s=>F&&F.stocks[s]&&F.stocks[s].raw?F.stocks[s].raw.mcap:null),haveMc=mc.every(x=>x!=null&&x>0),tot=haveMc?mc.reduce((a,x)=>a+x,0):n,wref=mc.map(x=>haveMc?x/tot:1/n);
  let bl;try{bl=PF.blackLitterman(r.C,wref,p.bl.delta,tau,views)}catch(e){out.innerHTML='<p class="neg">These views conflict or repeat each other. Remove a duplicate and try again.</p>';return}
  const w0=PF.blWeights(r.C,bl.pi,p.bl.delta,cap),w1=PF.blWeights(r.C,bl.mu,p.bl.delta,cap);
  const res={key:r.from+r.to+r.syms.join(),views,wref,haveMc,pi:bl.pi,mu:bl.mu,w0,w1,delta:p.bl.delta,tau};p.bl.res=res;blShow(p,nm,r,res);
}
function blShow(p,nm,r,B){
  const out=$('#blout');if(!out)return;const PF=window.PF,n=r.syms.length;
  const s0=PF.stats(B.w0,r.C,B.mu),s1=PF.stats(B.w1,r.C,B.mu);
  const vIdx=new Set();B.views.forEach(v=>v.p.forEach((x,i)=>{if(x)vIdx.add(i)}));
  const rows=r.syms.map((s,i)=>({s,i,wref:B.wref[i],pi:B.pi[i],mu:B.mu[i],w0:B.w0[i],w1:B.w1[i]})).sort((a,b)=>b.w1-a.w1),mx=Math.max(...B.w1,...B.w0);
  const capHit=!B.haveMc?'':Math.max(...B.wref)>p.cap/100+1e-9?` The largest market-cap weight (${T.fmt(Math.max(...B.wref)*100,0)}%) is above your ${p.cap}% limit, so even the "no views" column is capped.`:'';
  out.innerHTML=`<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${qtile('Views used',String(B.views.length),B.views.map(v=>v.confTxt).join(', '))}${qtile('Volatility, no views',T.fmt(s0.vol*100,1)+'%','capped market-implied weights')}${qtile('Volatility, with views',T.fmt(s1.vol*100,1)+'%','Black-Litterman weights')}${qtile('Biggest change',(()=>{const d=rows.map(x=>({s:x.s,d:x.w1-x.w0})).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d))[0];return (d.d>=0?'+':'')+T.fmt(d.d*100,1)+' pts'})(),(()=>{const d=rows.map(x=>({s:x.s,d:x.w1-x.w0})).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d))[0];return d.s})())}</div>
   <div class="card scroll" style="margin-top:8px"><table class="stmt"><tr><th class="l">Stock</th><th>Market weight %</th><th>Market-implied return %</th><th>Blended return %</th><th>Weight, no views %</th><th style="width:22%">Weight with views</th><th>Weight with views %</th><th>Change (pts)</th></tr>${rows.map(x=>`<tr class="${vIdx.has(x.i)?'sel':''}"><td class="l"><b>${esc(x.s)}</b><div class="mut" style="font-size:11px">${esc((nm[x.s]||'').slice(0,26))}</div></td><td>${T.fmt(x.wref*100,1)}</td><td>${T.fmt(x.pi*100,1)}</td><td class="${x.mu>x.pi+1e-6?'pos':x.mu<x.pi-1e-6?'neg':''}">${T.fmt(x.mu*100,1)}</td><td>${T.fmt(x.w0*100,1)}</td><td><div class="qpb"><i class="g" style="width:${mx>0?x.w1/mx*100:0}%"></i></div></td><td>${T.fmt(x.w1*100,1)}</td><td class="${x.w1-x.w0>.0005?'pos':x.w1-x.w0<-.0005?'neg':''}">${x.w1-x.w0>=0?'+':''}${T.fmt((x.w1-x.w0)*100,1)}</td></tr>`).join('')}</table>
   <p class="mut" style="font-size:12px;margin-top:8px">Highlighted rows have a view. Your views: ${B.views.map(v=>`${esc(v.label)} (${v.confTxt})`).join('; ')||'none'}. Weights maximise return minus ${T.fmt(B.delta,1)}/2 × variance, long-only, within your ${p.cap}% limit, fully invested.${B.haveMc?'':' Market-cap data was missing for some stocks, so equal weights stand in for the market.'}${capHit} The prior uncertainty is τ = ${B.tau}. A view moves a stock's return a lot only when you are confident and the stock has few close substitutes; stocks that move with it get pulled along. Treat the output as a way to see what your views imply, not a forecast.</p></div>`;
}
function showPort(p,M,nm,r){
  const o=$('#pfout');if(!o)return;
  const rows=r.syms.map((s,i)=>({s,w:r.w[i],rc:r.rc[i]})).sort((a,b)=>b.w-a.w),mxw=Math.max(...r.w);
  const st=r.stt[p.method];
  o.innerHTML=`${r.bigjump?'<div class="card"><p class="warn">Some daily moves above 35% were found in the price history (likely an unadjusted split or bonus). Results for those stocks can be distorted.</p></div>':''}
  <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${qtile('Method',M[p.method])}${qtile('Expected volatility',T.fmt(st.vol*100,1)+'%','annualised, shrunk covariance')}${qtile('Historical return (shrunk)',pfx(st.ret*100),'past mean, 50% pulled to the group average')}${qtile('Covariance shrinkage',T.fmt(r.lwShrink*100,1)+'%','Ledoit-Wolf, '+p.look+' days')}${qtile('Effective number of stocks',T.fmt(1/r.w.reduce((a,x)=>a+x*x,0),1),'1 ÷ Σ weight²')}</div>
  <div class="card scroll"><h3>Weights and risk contribution <span class="tag">${r.syms.length} stocks · ${esc(r.from)} to ${esc(r.to)}</span></h3><table class="stmt" data-sortable><tr><th class="l">Stock</th><th style="width:40%">Weight</th><th>Weight %</th><th>Share of risk %</th></tr>${rows.map(x=>`<tr class="row" onclick="location.hash='#/stock/${esc(x.s)}/quant'"><td class="l"><b>${esc(x.s)}</b><div class="mut" style="font-size:11px">${esc((nm[x.s]||'').slice(0,28))}</div></td><td><div class="qpb"><i class="g" style="width:${mxw>0?x.w/mxw*100:0}%"></i></div></td><td>${T.fmt(x.w*100,1)}</td><td>${T.fmt(x.rc*100,1)}</td></tr>`).join('')}</table>
  <p class="mut" style="font-size:12px">Share of risk shows how much of the portfolio's volatility each stock accounts for; equal-risk methods aim to even it out. Weights come from the last ${p.look} days only and the estimates are noisy, so treat the output as a starting point and look at the walk-forward test below before trusting a method.</p></div>
  <div class="card"><h3>All methods side by side</h3><table class="stmt"><tr><th class="l">Method</th><th>Expected volatility</th><th>Largest weight</th><th>Effective stocks</th><th>Sharpe (shrunk, rf 0)</th></tr>${Object.keys(M).map(k=>{const q=r.stt[k],w=r.W[k];return `<tr class="${k===p.method?'sel':''}"><td class="l">${M[k]}</td><td>${T.fmt(q.vol*100,1)}%</td><td>${T.fmt(Math.max(...w)*100,1)}%</td><td>${T.fmt(1/w.reduce((a,x)=>a+x*x,0),1)}</td><td>${T.fmt(q.sharpe,2)}</td></tr>`}).join('')}</table></div>
  ${r.fr?`<div class="card"><h3>Efficient frontier <span class="tag">position limit ${p.cap}%</span></h3><canvas id="pffc" style="height:280px"></canvas>${qleg([['Frontier','#2f6fdb'],['Chosen method (big dot)',BRC()],['Other methods','#8b94a3']])}<p class="mut" style="font-size:12px">Highest expected return for each level of risk, using the shrunk return estimates. Expected returns are the weakest input in portfolio theory, so a portfolio far up the frontier mostly reflects past winners.</p></div>`:''}
  <div class="card" id="pfrisk"><h3>Where the risk comes from</h3><div class="skel" style="height:120px"></div></div>
  <div class="card" id="pfbl"></div>
  <div class="card" id="pfwf"><h3>Walk-forward test <span class="tag">re-estimated every 21 days</span></h3><div class="skel" style="height:120px"></div></div>`;
  if(r.fr){const pts=r.fr.map(f=>({x:f.vol*100,y:f.ret*100,line:true}));Object.keys(M).forEach(k=>{const q=r.stt[k];pts.push({x:q.vol*100,y:q.ret*100,c:k===p.method?BRC():'#8b94a3',r:k===p.method?6:4,l:k===p.method?'':({equal:'Equal',minvar:'Min var',maxsharpe:'Max Sharpe',rp:'Risk parity',hrp:'HRP'})[k]})});scatterChart($('#pffc'),pts,{xl:'volatility (annualised) →'})}
  riskCard(p,nm,r);blCard(p,nm,r);
  if(r.wf)showWf(p,M,r.wf,null);
}
function showWf(p,M,wf,dates){
  const el=$('#pfwf');if(!el)return;const ks=['equal','minvar','hrp','rp','maxsharpe'].filter(k=>wf[k]);
  const col={equal:'#8b94a3',minvar:'#2f6fdb',hrp:BRC(),rp:'#9b59d0',maxsharpe:'#e08a00'};
  const n=wf[ks[0]].n;
  el.innerHTML=`<h3>Walk-forward test <span class="tag">${T.fmt(n/252,1)} years out of sample · 10 bps cost per unit of turnover</span></h3><canvas id="pfwc" style="height:260px"></canvas>${qleg(ks.map(k=>[M[k],col[k]]))}
  <table class="stmt"><tr><th class="l">Method</th><th>Return p.a.</th><th>Volatility</th><th>Sharpe (rf 6.5%)</th><th>Max drawdown</th><th>Turnover / rebalance</th></tr>${ks.map(k=>{const q=wf[k];return `<tr class="${k===p.method?'sel':''}"><td class="l">${M[k]}</td><td class="${cls(q.ann)}">${pfx(q.ann*100)}</td><td>${T.fmt(q.vol*100,1)}%</td><td>${T.fmt(q.sharpe,2)}</td><td class="neg">${T.fmt(q.maxdd*100,1)}%</td><td>${T.fmt(q.turnover*100,0)}%</td></tr>`}).join('')}</table>
  <p class="mut" style="font-size:12px">At each rebalance the method sees only the previous ${p.look} days, then the weights are held for 21 days before being re-estimated. Equal weight is the benchmark to beat; model-based methods often win on risk and lose on return. The stocks are the ones you picked today, so winners are over-represented: absolute returns are flattered, but the comparison between methods is still fair. Results use today's price data and do not include taxes or impact.</p>`;
  const x=[...Array(n).keys()].map(i=>String(i+1));lineChart($('#pfwc'),ks.map(k=>({name:M[k],x,y:wf[k].curve,color:col[k]})),{dec:2});
}

// ---------- Order flow ----------
const OFS={tf:'1w'};const ofTf={};
const OF_TFS=[['1d','1D'],['1w','1W'],['1m','1M'],['3m','3M'],['6m','6M']],OF_LONG={'1m':['1-hour bars','last 21 sessions'],'3m':['daily bars','last 63 sessions'],'6m':['daily bars','last 126 sessions']};
async function loadTf(s){ofTf[s]=(await get(`data/orderflow/${s}.tf.json`,'json'))||'none'}
async function ofLive(){
  const u=window.OFLIVE_URL;if(!u)return null;
  if(ofLive._c&&Date.now()-ofLive._c.t<60000)return ofLive._c.v;
  let v=null;
  try{const r=await fetch(u+'/of.json?t='+Math.floor(Date.now()/60000),{cache:'no-store'});if(r.ok){const j=await r.json();
    const g=Date.parse((j.gen||'')+':00Z');if(g&&Date.now()-g<25*60000&&j.stocks&&j.stocks.length){j.gt=g;v=j}}}catch(e){}
  ofLive._c={t:Date.now(),v};return v;
}
const ofHM=g=>new Date(g).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
const ofCache={};
function ofProfileJS(bars){
  let lo=Infinity,hi=-Infinity;bars.forEach(b=>{lo=Math.min(lo,b[4]);hi=Math.max(hi,b[3])});
  const N=40,step=(hi-lo)/N||1,vol=new Array(N).fill(0);
  bars.forEach(b=>{const a=Math.max(0,Math.min(N-1,Math.floor((b[4]-lo)/step))),z=Math.max(0,Math.min(N-1,Math.floor((b[3]-lo)/step)));for(let q=a;q<=z;q++)vol[q]+=b[6]/(z-a+1)});
  const tot=vol.reduce((x,y)=>x+y,0);let p=0;vol.forEach((v,i)=>{if(v>vol[p])p=i});
  let a=p,z=p,acc=vol[p];
  while(acc<.7*tot&&(a>0||z<N-1)){const up=z<N-1?vol[z+1]:-1,dn=a>0?vol[a-1]:-1;if(up>=dn){z++;acc+=vol[z]}else{a--;acc+=vol[a]}}
  return {lo,hi,step,vol,N,poc:lo+(p+.5)*step,vah:lo+(z+1)*step,val:lo+a*step,pi:p,a,z};
}
async function ofStock(s){
  const box=$('#ofbody');if(!box)return;
  let d0=ofCache[s];
  if(!d0){d0=await get(`data/orderflow/${s}.json`,'json');if(d0)ofCache[s]=d0}
  let lvTxt='';
  try{const L=await ofLive();
    if(L&&L.stocks.some(x=>x.s===s)){const r=await fetch(window.OFLIVE_URL+'/of/'+encodeURIComponent(s)+'.json?t='+Math.floor(Date.now()/60000),{cache:'no-store'});
      if(r.ok){const dl=await r.json();if(dl&&dl.bars&&(!d0||dl.d>=d0.d)){d0=dl;lvTxt=`<span class="pos" style="font-weight:600">● Live</span> · updated ${ofHM(L.gt)} IST · refreshed about every 15 minutes while the market is open`}}}}catch(e){}
  if(!d0){box.innerHTML='<div class="card"><h3>Order flow</h3><p class="mut">No order-flow data for this stock yet. It is built by the <b>Evening update</b> workflow (part "orderflow") in Actions, which runs after the market close on weekdays.</p></div>';return}
  if(OF_LONG[OFS.tf]&&ofTf[s]===undefined)await loadTf(s);
  const draw=()=>{
    const long=!!OF_LONG[OFS.tf];let d=d0,first=0,bars;
    const seg=`<span class="seg" id="ofk" style="margin-left:auto">${OF_TFS.map(x=>`<button data-k="${x[0]}" class="${OFS.tf===x[0]?'on':''}">${x[1]}</button>`).join('')}</span>`;
    const wire=()=>document.querySelectorAll('#ofk button').forEach(b=>b.onclick=async()=>{OFS.tf=b.dataset.k;OFP.tf=b.dataset.k;if(OF_LONG[OFS.tf]&&ofTf[s]===undefined)await loadTf(s);draw()});
    if(long){const tt=ofTf[s]&&ofTf[s]!=='none'?ofTf[s][OFS.tf]:null;
      if(!tt){box.innerHTML=`<div class="card"><h3>Order flow ${seg}</h3><p class="mut">No ${OFS.tf.toUpperCase()} order-flow data for this stock yet. It is built by the <b>Evening update</b> workflow (part "orderflow") after the market close; stocks with a short price history or no 1-hour data are left out.</p></div>`;wire();return}
      d=tt;bars=d.bars}
    else{const maxd=d0.days.length-1,k=Math.min(OFS.tf==='1d'?1:5,d0.days.length),minDay=maxd-k+1;
      first=d0.bars.findIndex(b=>b[0]>=minDay);bars=d0.bars.slice(first)}
    const A=!!d.agg;
    const up=d.chg>=0;
    const tile=(a,b,c='')=>`<div class="tile"><div class="k">${a}</div><div class="tv ${c}" style="font-size:16px">${b}</div></div>`;
    const f=(v,x=2)=>v==null?'–':T.fmt(v,x);
    const near=(arr,above)=>{const a=arr.filter(x=>above?x.p>d.px:x.p<d.px).sort((p,q)=>above?p.p-q.p:q.p-p.p)[0];return a?`₹${f(a.p)}${a.n>1?' ('+a.n+' equal)':''}`:'–'};
    const bcls=d.bias==='bullish'?'pos':d.bias==='bearish'?'neg':'';
    box.innerHTML=`<div class="card"><h3>Order flow <span class="mut" style="font-weight:400;font-size:12px">${long?OF_LONG[OFS.tf][0]+' · '+OF_LONG[OFS.tf][1]+' to '+esc(d.d):'5-minute bars · session of '+esc(d.d)} · estimated from price and volume</span></h3>
      ${lvTxt&&!long?`<p class="mut" style="margin:-4px 0 8px;font-size:12.5px">${lvTxt}</p>`:''}
      <div class="ofhead"><span class="ofbias ${bcls}">${d.bias.toUpperCase()}</span><span class="ofscore" title="Strength of the signal, 0 to 99">${d.score}</span><span class="bigp" style="font-size:22px">₹${f(d.px)}</span><span class="chg ${cls(d.chg)}">${d.chg>=0?'+':''}${f(d.chg)}%</span>${A?`<span class="mut" style="font-size:12px">over ${OFS.tf.toUpperCase()}</span>`:''}
       ${seg}</div>
      ${(()=>{const q=d.nse;if(!q)return '';const n=q.nse;
        const au=q.auc,an=au&&Math.abs(au.mv)>=.3?`<div class="ofq warn"><b>The closing auction moved the price ${au.mv>=0?'+':''}${f(au.mv,2)}%</b> after the last 5-minute bar, from ₹${f(au.from,1)} to ₹${f(au.to,1)}, with ${f(au.share,0)}% of the day's volume. The chart, the ${esc(String(d.bias||'').toUpperCase())} reading and the levels are from before the auction.${Math.abs(au.mv)>=1&&((au.mv<0&&d.bias==='bullish')||(au.mv>0&&d.bias==='bearish'))?' <b>The auction went against this reading, so treat it with care.</b>':''}</div>`:'';
        if(an&&q.status==='ok')return an;
        if(q.status==='ok')return `<div class="ofq ok"><b>✓ Verified with NSE.</b> This session's high, low, close and volume match NSE's official end-of-day figures (our volume is ${f(q.vr*100,0)}% of NSE's).</div>`;
        if(q.status==='vol')return `<div class="ofq warn"><b>~ Prices match NSE, but volume is lower.</b> ${q.why.map(esc).join('; ')}. The price chart, zones and levels are reliable; the volume profile, VWAP and estimated delta are understated for this stock.</div>`;
        if(q.status==='warn')return `<div class="ofq warn"><b>! A price differs from NSE:</b> ${q.why.map(esc).join('; ')}. Treat this stock's chart and levels with care.</div>`;
        return `<div class="ofq pend">NSE's official file for ${esc(q.date)} is not available yet, so this session is not verified. It is checked automatically once NSE publishes it.</div>`})()}
      <div class="ofwrap"><canvas id="ofc"></canvas><div class="ofhov" id="ofhov"></div></div>
      <div class="oflg"><span><i style="background:#1f9d62"></i>Bullish order block</span><span><i style="background:#d64545"></i>Bearish order block</span><span><i class="ln" style="border-color:#8a63d2"></i>VWAP</span><span><i class="ln" style="border-color:#e09a1a"></i>POC</span><span><i class="dash"></i>Liquidity</span><span><i class="dot"></i>Support / resistance</span></div>
      <div class="mtiles" style="margin-top:12px">
       ${tile('Zone to watch',d.zone?`₹${f(d.zone[0])}–${f(d.zone[1])}`:'none nearby')}
       ${tile('Reward : risk',d.rr!=null?`1 : ${f(d.rr,1)}`:'–')}
       ${tile('Risk to zone stop',d.risk!=null?f(d.risk,2)+'%':'–')}
       ${tile(A?'Price vs window VWAP':'Price vs VWAP',`${(d.px/d.vwap-1)*100>=0?'+':''}${f((d.px/d.vwap-1)*100)}%`,cls(d.px-d.vwap))}
       ${tile('Buy/sell delta (est.)',`${d.dr>=0?'+':''}${f(d.dr,1)}%`,cls(d.dr))}
       ${tile(A?'Last 5 sessions volume vs window average':'Volume vs prior days',`${f(d.rv,1)}x`)}
       ${tile(A?'POC / value area (whole window)':'POC / value area',`₹${f(d.poc,1)} · ${f(d.val,1)}–${f(d.vah,1)}`)}
       ${tile('Support',d.sup.length?d.sup.map(x=>'₹'+f(x)).join(' · '):'–','pos')}
       ${tile('Resistance',d.res.length?d.res.map(x=>'₹'+f(x)).join(' · '):'–','neg')}
       ${tile('Liquidity above / below',`${near(d.lqh,true)} / ${near(d.lql,false)}`)}
      </div>
      ${(()=>{const q=d.nse;if(!q||!q.nse)return '';const n=q.nse,mx=Math.max(...(q.dphist||[1]).map(v=>v||0),1);
        return `<h4 style="margin:16px 0 6px;font-size:14px">Official NSE figures for ${esc(q.date)}</h4>
        <div class="mtiles">${tile('Open / High / Low',`${f(n.o)} / ${f(n.h)} / ${f(n.l)}`)}${tile('Last traded price',n.lp!=null?f(n.lp):'–')}${tile('NSE close (30-min average)',f(n.c))}${tile('Traded quantity',T.fmt(n.v,0))}${tile('Number of trades',n.t!=null?T.fmt(n.t,0):'–')}
        ${tile('Delivery %',n.dp!=null?`${f(n.dp,1)}%`:'–',n.dp!=null&&q.avgdp&&n.dp>q.avgdp*1.15?'pos':'')}${tile('Delivery quantity',n.dq!=null?T.fmt(n.dq,0):'–')}${tile('Delivery vs 20-day average',q.spike!=null?`${f(q.spike,2)}x (avg ${f(q.avgdp,1)}%)`:'–')}</div>
        ${q.dphist&&q.dphist.length>2?`<div class="mut" style="font-size:12px;margin:10px 0 4px">Delivery % over the last ${q.dphist.length} sessions (NSE)</div><div class="dpspark">${q.dphist.map(v=>`<i title="${v==null?'':f(v,1)+'%'}" style="height:${v==null?0:Math.max(3,v/mx*100)}%"></i>`).join('')}</div>`:''}
        <p class="mut" style="font-size:12px;margin-top:8px">NSE's official close is the average price of the last 30 minutes, so it can differ from the last traded price, which is what our chart ends on. Delivery % is the share of the day's traded quantity that was taken into delivery instead of being squared off the same day. A reading well above its 20-day average points to investors holding positions, not just day trading. These are official NSE figures, published after the close.</p>`})()}
      <p class="mut" style="font-size:12px;margin-top:12px">This is <b>not exchange order-book data</b>. It is derived from Yahoo Finance 5-minute price and volume bars. Volume profile spreads each bar's volume over its price range; buy/sell delta splits each bar's volume by where it closed in its range; an order block is the last opposite candle before a sharp move that price has not yet closed through; liquidity marks swing highs and lows (and equal highs or lows) that price has not yet traded through, where stop orders often sit. Zones are areas of interest, not guarantees. The score combines price vs VWAP, close position in the day's range, estimated delta, day change, price vs POC and the 5-day trend, scaled by relative volume. Educational use only, not investment advice.</p></div>`;
    wire();
    ofChart($('#ofc'),d,bars,first);
    ofExtra(s,box);
  };
  draw();
  if(!ofStock._r){ofStock._r=1;window.addEventListener('resize',()=>{clearTimeout(ofStock._t);ofStock._t=setTimeout(()=>{const c=$('#ofc');if(c&&c._redraw)c._redraw()},150)})}
}
function ofChart(cv,d,bars,off){
  if(!cv)return;
  const draw=(hov)=>{
    const dpr=window.devicePixelRatio||1,W=cv.parentElement.clientWidth,H=W<560?380:460;
    cv.style.width=W+'px';cv.style.height=H+'px';cv.width=W*dpr;cv.height=H*dpr;
    const x=cv.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,H);
    const cs=getComputedStyle(document.documentElement),col=n=>cs.getPropertyValue(n).trim();
    const mut=col('--m')||'#667085',txt=col('--t')||'#18202b',G='#1f9d62',R='#d64545';
    const L=6,Rr=54,Tp=10,B=22,pw=W-L-Rr,ph=H-Tp-B,profW=Math.min(120,pw*.2),cw=pw-profW;
    const n=bars.length;
    let lo=Math.min(...bars.map(b=>b[4])),hi=Math.max(...bars.map(b=>b[3]));
    const padv=(hi-lo)*.06;lo-=padv;hi+=padv;
    const Y=v=>Tp+ph*(1-(v-lo)/(hi-lo)),X=i=>L+cw*(i+.5)/n;
    x.font='11px system-ui,sans-serif';x.textBaseline='middle';
    // grid + axis
    x.strokeStyle='rgba(139,148,163,.18)';x.fillStyle=mut;x.lineWidth=1;
    for(let k=0;k<=5;k++){const v=lo+(hi-lo)*k/5,y=Math.round(Y(v))+.5;x.beginPath();x.moveTo(L,y);x.lineTo(W-Rr,y);x.stroke();x.textAlign='left';x.fillText(T.fmt(v,v>1000?0:1),W-Rr+4,y)}
    // session boundaries and time labels
    let prevDay=-1;x.textAlign='center';
    if(d.agg){x.fillStyle=mut;const nl=Math.min(6,n);for(let q=0;q<nl;q++){const i=Math.round((n-1)*q/Math.max(1,nl-1));x.fillText(d.days[bars[i][0]].slice(2),Math.min(W-Rr-26,Math.max(L+26,X(i))),H-8)}}
    else bars.forEach((b,i)=>{if(b[0]!==prevDay){if(prevDay!==-1){x.strokeStyle='rgba(139,148,163,.35)';x.setLineDash([3,3]);x.beginPath();x.moveTo(X(i)-cw/n/2,Tp);x.lineTo(X(i)-cw/n/2,Tp+ph);x.stroke();x.setLineDash([])}
      x.fillStyle=mut;x.fillText(d.days[b[0]].slice(5),Math.min(W-Rr-20,Math.max(L+16,X(i)+16)),H-8);prevDay=b[0]}});
    // volume profile (right)
    const P=ofProfileJS(bars),mx=Math.max(...P.vol);
    for(let q=0;q<P.N;q++){const y1=Y(P.lo+(q+1)*P.step),y0=Y(P.lo+q*P.step),w=P.vol[q]/mx*(profW-6);
      x.fillStyle=(q>=P.a&&q<=P.z)?'rgba(66,110,200,.38)':'rgba(139,148,163,.28)';if(q===P.pi)x.fillStyle='rgba(224,154,26,.75)';
      x.fillRect(W-Rr-w,y1+.5,w,Math.max(1,y0-y1-1))}
    // order blocks
    const near3=(arr,key)=>arr.slice().sort((p,q)=>Math.abs(key(p)-d.px)-Math.abs(key(q)-d.px)).slice(0,3);
    [...near3(d.blocks.filter(z=>z.t==='b'),z=>(z.lo+z.hi)/2),...near3(d.blocks.filter(z=>z.t==='s'),z=>(z.lo+z.hi)/2)].forEach(z=>{const xi=Math.max(0,z.i-off);if(z.i-off>=n||z.hi<lo||z.lo>hi)return;
      const y1=Y(Math.min(z.hi,hi)),y0=Y(Math.max(z.lo,lo)),x0=Math.max(L,X(xi)-cw/n/2);
      x.fillStyle=z.t==='b'?'rgba(31,157,98,.22)':'rgba(214,69,69,.22)';x.fillRect(x0,y1,L+cw-x0,Math.max(2,y0-y1));
      x.strokeStyle=z.t==='b'?'rgba(31,157,98,.7)':'rgba(214,69,69,.7)';x.strokeRect(x0+.5,y1+.5,L+cw-x0,Math.max(2,y0-y1));
      x.fillStyle=z.t==='b'?G:R;x.textAlign='left';x.fillText(z.t==='b'?'OB demand':'OB supply',x0+4,y1+8)});
    // liquidity
    x.setLineDash([2,4]);x.lineWidth=1;
    [[near3(d.lqh,q=>q.p),'BSL'],[near3(d.lql,q=>q.p),'SSL']].forEach(([arr,lab])=>arr.forEach(q=>{if(q.p<lo||q.p>hi||q.i<off)return;const y=Math.round(Y(q.p))+.5,x0=X(q.i-off);
      x.strokeStyle='rgba(138,99,210,.8)';x.beginPath();x.moveTo(x0,y);x.lineTo(L+cw,y);x.stroke();x.fillStyle='#8a63d2';x.textAlign='right';x.fillText(lab+(q.n>1?' ×'+q.n:''),L+cw-3,y-6)}));
    x.setLineDash([]);
    // support / resistance
    x.setLineDash([1,3]);x.lineWidth=1.3;
    [[d.sup,G],[d.res,R]].forEach(([arr,c])=>arr.forEach(p=>{if(p<lo||p>hi)return;const y=Math.round(Y(p))+.5;x.strokeStyle=c;x.beginPath();x.moveTo(L,y);x.lineTo(L+cw,y);x.stroke();x.fillStyle=c;x.textAlign='left';x.fillText(T.fmt(p,1),W-Rr+4,y)}));
    x.setLineDash([]);x.lineWidth=1;
    // POC line
    x.strokeStyle='rgba(224,154,26,.9)';x.beginPath();x.moveTo(L,Math.round(Y(P.poc))+.5);x.lineTo(L+cw,Math.round(Y(P.poc))+.5);x.stroke();
    // candles
    const bw=Math.max(1,cw/n*.7);
    bars.forEach((b,i)=>{const up=b[5]>=b[2],c=up?G:R,xx=X(i);x.strokeStyle=c;x.fillStyle=c;x.beginPath();x.moveTo(xx,Y(b[3]));x.lineTo(xx,Y(b[4]));x.stroke();
      const y1=Y(Math.max(b[2],b[5])),y0=Y(Math.min(b[2],b[5]));x.fillRect(xx-bw/2,y1,bw,Math.max(1,y0-y1))});
    // VWAP per session
    x.strokeStyle='#8a63d2';x.lineWidth=1.6;
    if(d.agg){let pv=0,vv=0,st=false;x.beginPath();bars.forEach((b,i)=>{pv+=(b[3]+b[4]+b[5])/3*b[6];vv+=b[6];if(!vv)return;const y=Y(pv/vv);st?x.lineTo(X(i),y):x.moveTo(X(i),y);st=true});x.stroke()}
    else for(let ds=Math.min(...bars.map(b=>b[0]));ds<=Math.max(...bars.map(b=>b[0]));ds++){let pv=0,vv=0,st=false;x.beginPath();bars.forEach((b,i)=>{if(b[0]!==ds)return;const tp=(b[3]+b[4]+b[5])/3;pv+=tp*b[6];vv+=b[6];if(!vv)return;const y=Y(pv/vv);st?x.lineTo(X(i),y):x.moveTo(X(i),y);st=true});x.stroke()}
    x.lineWidth=1;
    // last price tag
    const lp=bars[n-1][5],yl=Y(lp);x.fillStyle=lp>=bars[n-1][2]?G:R;x.fillRect(W-Rr,yl-9,Rr-2,18);x.fillStyle='#fff';x.textAlign='left';x.fillText(T.fmt(lp,1),W-Rr+4,yl);
    // hover
    const hv=$('#ofhov');
    if(hov!=null&&hov>=0&&hov<n){const b=bars[hov],xx=X(hov);x.strokeStyle=mut;x.setLineDash([3,3]);x.beginPath();x.moveTo(xx,Tp);x.lineTo(xx,Tp+ph);x.stroke();x.setLineDash([]);
      const t=String(b[1]).padStart(4,'0');if(hv)hv.textContent=`${d.days[b[0]]}${t==='0000'?'':' '+t.slice(0,2)+':'+t.slice(2)}  O ${b[2]}  H ${b[3]}  L ${b[4]}  C ${b[5]}  Vol ${T.fmt(b[6],0)}`}
    else if(hv)hv.textContent='Touch or hover over the chart for bar details';
    cv._geo={L,cw,n};
  };
  cv._redraw=()=>draw(cv._h);
  const mv=e=>{const r=cv.getBoundingClientRect(),t=e.touches?e.touches[0]:e,g=cv._geo;if(!g)return;const i=Math.floor((t.clientX-r.left-g.L)/g.cw*g.n);cv._h=i>=0&&i<g.n?i:null;draw(cv._h)};
  cv.onmousemove=mv;cv.ontouchmove=mv;cv.ontouchstart=mv;cv.onmouseleave=()=>{cv._h=null;draw(null)};
  draw(null);
}

// ---------- Order flow page ----------
const ofX={};
async function ofExtra(s,box){
  if(ofX.fii===undefined)ofX.fii=(await get('data/fii_flow.json','json'))||null;
  if(ofX['d'+s]===undefined)ofX['d'+s]=(await get(`data/delivery/${s}.json`,'json'))||null;
  if(!box.isConnected||!box.querySelector('#ofc'))return;
  const old=box.querySelector('#ofx');if(old)old.remove();
  const dl=ofX['d'+s],fi=ofX.fii&&ofX.fii.stocks.find(x=>x.s===s);let h='';
  if(fi)h+=`<div class="mtiles" style="margin-bottom:12px">${qtile('FII / FPI holding',T.fmt(fi.fii,2)+'%',esc(fi.lab||'latest quarter'))}${qtile('Change vs '+esc(fi.plab||'previous quarter'),(fi.d>0?'+':'')+T.fmt(fi.d,2)+' pp','percentage points of the company',fi.d>0.05?'pos':fi.d<-0.05?'neg':'')}${fi.cr!=null?qtile('Estimated value',(fi.cr>0?'+':'')+'₹'+T.fmt(Math.abs(fi.cr),0)+' cr',fi.cr>0?'added (approx.)':'removed (approx.)',fi.cr>0?'pos':'neg'):''}</div>`;
  if(dl&&dl.dp&&dl.dp.length>=30){
    const dp=dl.dp,n=dp.length,last=dp[n-1],a20=dp.slice(-20).reduce((a,b)=>a+(b||0),0)/Math.min(20,n),a1y=dp.slice(-250).reduce((a,b)=>a+(b||0),0)/Math.min(250,n);
    const pr=dp.filter(v=>v!=null&&v<=last).length/n*100;
    h+=`<div class="mtiles" style="margin-bottom:8px">${qtile('Delivery % latest',T.fmt(last,1)+'%',esc(dl.d[n-1]))}${qtile('20-session average',T.fmt(a20,1)+'%')}${qtile('1-year average',T.fmt(a1y,1)+'%')}${qtile('Latest vs own history','percentile '+T.fmt(pr,0),'of '+n+' sessions')}</div><canvas id="ofdc" style="height:190px"></canvas>${qleg([['Delivery %','#8b94a3'],['20-session average',BRC()]])}`;
  }
  if(!h)return;
  box.insertAdjacentHTML('beforeend',`<div class="card" id="ofx"><h3>Delivery and foreign holding <span class="mut" style="font-weight:400;font-size:12px">NSE official figures</span></h3>${h}<p class="mut" style="font-size:12px;margin:8px 0 0">Delivery % is the share of traded shares actually taken into demat accounts rather than squared off in the day. A rise against the stock's own history means more investing and less day trading, but it does not say whether buyers or sellers were behind it. FII / FPI holding is quarterly, from the shareholding filings: it shows the change in the share of the company foreigners hold, not daily buying or selling.</p></div>`);
  const cv=box.querySelector('#ofdc');
  if(cv){const dp=dl.dp.slice(-250),x=dl.d.slice(-250).map(z=>z.slice(2)),ma=dp.map((_,i)=>{const w=dp.slice(Math.max(0,i-19),i+1).filter(v=>v!=null);return w.length>=10?w.reduce((a,b)=>a+b,0)/w.length:null});
    lineChart(cv,[{name:'Delivery %',x,y:dp,color:'#8b94a3'},{name:'20d',x,y:ma,color:BRC()}],{dec:0})}
}
const OFP={u:'all',sec:null,tf:'1d',ft:'add',bt:'bullish'};
const RSS={w:'3m',b:'turn',sec:'',bm:'NIFTY500',ix:'',cb:'D',cl:123};
const RS_W=[['1w','1W'],['3m','3M'],['6m','6M'],['1y','1Y'],['c','Custom']],RS_TOL={'1w':2,'3m':5,'6m':7,'1y':10,'c':5};
const RS_B=[['turn','Turning up','Below 0 but rising and close to 0'],['up','Just crossed above 0','Moved from below to above 0 in the last 5 sessions'],['above','Above 0','Outperforming the benchmark'],['fade','Fading','Above 0 but falling and close to 0'],['below','Below 0','Underperforming the benchmark']];

// ---------- Market data: FII/DII, IPOs, deals, insider, F&O (files in data/mkt, written by scripts/fetch_market_extra.py) ----------
async function marketData(only){
  let tab=only||(location.hash.split('/')[2]||'deals').toLowerCase();
  if(!only&&(tab==='fii'||tab==='ipo')){location.replace('#/'+(tab==='fii'?'fiidii':'ipo'));return}
  if(tab==='insider')tab='deals';
  const TABS=[['deals','Bulk & block deals'],['holders','Institutional holdings'],['fno','F&O'],['global','Global markets'],['fx','Currency & commodities'],['rates','Bonds & rates'],['reit','REITs / InvITs']];
  const IT=window._ipt||'open',IPS=only==='ipo'?decodeURIComponent(location.hash.split('/')[2]||''):'',th=IPS?`<a class="link" href="#/ipo" style="display:inline-block;margin:4px 0 14px;font-weight:600">← Back to IPOs</a>`:only==='ipo'?`<div class="seg" style="margin:4px 0 14px;border-radius:999px;padding:3px">${[['open','Open now'],['up','Upcoming'],['past','Recent listings'],['ins','Insights']].map(([k,l])=>`<button type="button" data-ipt="${k}" class="${IT===k?'on':''}" style="border-radius:999px;padding:8px 18px;font-size:14px">${l}</button>`).join('')}</div>`:only?`<h2 style="margin:4px 0 14px">FII / DII activity</h2>`:`<div class="tabs">${TABS.map(t=>`<a href="#/data/${t[0]}" class="${tab===t[0]?'on':''}">${t[1]}</a>`).join('')}</div>`;
  view.innerHTML=th+SKEL;
  const J=n=>get(`data/mkt/${n}.json`,'json');
  const empty=m=>`<div class="card"><p class="mut" style="margin:0">${m||'This data has not been loaded yet. It updates every weekday evening after NSE publishes its files.'}</p></div>`;
  const cr=v=>v==null?'–':(v<0?'−':'')+'₹'+T.fmt(Math.abs(v),0)+' Cr';
  const pc=v=>v==null?'–':`<span class="${cls(v)}">${v>0?'+':''}${T.fmt(v,2)}%</span>`;
  const dfmt=s=>{const d=new Date(s+'T00:00:00');return isNaN(d)?esc(s||''):d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})};
  const stk=s=>`<a class="link" href="#/stock/${esc(s)}"><b>${esc(s)}</b></a>`;
  const tile=(k,v,sub)=>`<div class="stat"><div class="k">${k}</div><div class="sv">${v}</div>${sub?`<div class="k" style="margin-top:2px">${sub}</div>`:''}</div>`;
  const src=at=>`<p class="mut" style="font-size:12px;margin:10px 0 0">Source: NSE public data. Updated ${istTxt(at)}. For information only, not investment advice.</p>`;
  let h='';
  if(tab==='fii'){
    const F=await J('fiidii'),FD=await J('fii_deriv'),R=F&&F.rows||[];R.forEach(r=>{['fii_net','dii_net'].forEach(k=>{if(typeof r[k]==='number'&&Math.abs(r[k])<0.5)r[k]=0})});
    if(!R.length)h=empty();
    else{
      const L=R[R.length-1],col=v=>v==null?'':v>=0?'pos':'neg',n0=R.length,NR=window._fiir==='all'?R.length:(parseInt(window._fiir||'30',10)||30),PR=R.slice(-NR),np=PR.length,PL=window._fiir==='all'?'all stored days':({'30':'1 month','90':'3 months','180':'6 months'}[window._fiir||'30']||('last '+NR+' days'));
      const sum=(k,n)=>R.slice(-n).reduce((a,r)=>a+(r[k]||0),0);
      const MR=R.filter(r=>r.d.slice(0,7)===L.d.slice(0,7)),msum=k=>MR.reduce((a,r)=>a+(r[k]||0),0);
      const note=n=>n0<n?'only '+n0+' days stored so far':'';
      const cc=v=>`<span class="${col(v)}">${cr(v)}</span>`;
      const W=900,H=200;
      const SER={fii:{c:'#2563eb',n:'FII / FPI',f:r=>r.fii_net},dii:{c:'#f59e0b',n:'DII',f:r=>r.dii_net},diff:{c:'#7c3aed',n:'FII − DII',f:r=>(r.fii_net||0)-(r.dii_net||0)},comb:{c:'#0d9488',n:'FII + DII combined',f:r=>(r.fii_net||0)+(r.dii_net||0)}};
      const legend=sr=>`<div class="k">${sr.map(s=>`<span style="color:${s.c}">■</span> ${s.n}`).join(' &nbsp; ')}</div>`;
      const xl=(a,b)=>`<text x="2" y="${H+14}" font-size="15" fill="currentColor" opacity=".6">${dfmt(a)}</text><text x="${W-2}" y="${H+14}" font-size="15" text-anchor="end" fill="currentColor" opacity=".6">${dfmt(b)}</text>`;
      const barChart=(sr,title)=>{
        const last=R.slice(-NR),mx=Math.max(1,...last.flatMap(r=>sr.map(s=>Math.abs(s.f(r)||0)))),bw=W/last.length,gp=bw>8?4:bw*0.2,w=(bw-gp)/sr.length;
        const bars=last.map((r,i)=>sr.map((s,j)=>{const v=s.f(r)||0,hh=Math.abs(v)/mx*(H/2-6),y=v>=0?H/2-hh:H/2;return `<rect x="${(i*bw+gp/2+j*w).toFixed(2)}" y="${y.toFixed(1)}" width="${Math.max(w-(bw>8?1:0.3),0.6).toFixed(2)}" height="${hh.toFixed(1)}" fill="${s.c}"><title>${dfmt(r.d)}: ${s.n} ${cr(v)}</title></rect>`}).join('')).join('');
        return `<div class="card"><h3>${title}, last ${last.length} days</h3><svg viewBox="0 0 ${W} ${H+20}" style="width:100%;height:auto" role="img" aria-label="${title}"><line x1="0" x2="${W}" y1="${H/2}" y2="${H/2}" stroke="currentColor" opacity=".25"/>${bars}${xl(last[0].d,last[last.length-1].d)}</svg>${legend(sr)}</div>`};
      const lineChart=(sr,title)=>{
        if(np<2)return `<div class="card"><h3>${title}</h3><p class="mut" style="margin:0">Needs at least two days of data. It fills in as days are stored.</p></div>`;
        const cums=sr.map(s=>{let a=0;return PR.map(r=>a+=(s.f(r)||0))}),all=cums.flat().concat(0),mn=Math.min(...all),mxv=Math.max(...all),rg=(mxv-mn)||1,pad=10;
        const y=v=>pad+(mxv-v)/rg*(H-2*pad),x=i=>i/(np-1)*(W-8)+4;
        const lines=sr.map((s,j)=>`<path d="${cums[j].map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join(' ')}" fill="none" stroke="${s.c}" stroke-width="2.2"/>`+cums[j].map((v,i)=>`<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.2" fill="${s.c}"><title>${dfmt(PR[i].d)}: ${s.n} cumulative ${cr(v)}</title></circle>`).join('')).join('');
        return `<div class="card"><h3>${title}, ${PL}</h3><svg viewBox="0 0 ${W} ${H+20}" style="width:100%;height:auto" role="img" aria-label="${title}"><line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="currentColor" opacity=".25"/>${lines}${xl(PR[0].d,L.d)}</svg>${legend(sr)}<p class="mut" style="font-size:12px;margin:6px 0 0">Running total of daily net flows from the start of the period (${dfmt(PR[0].d)}).</p></div>`};
      const foot=`<p class="mut" style="font-size:12px;margin:8px 0 0">₹ crore, provisional NSE and BSE cash-market figures. History builds up from the day this feed was switched on.</p>${src(F.at)}`;
      const streak=k=>{const s=Math.sign(L[k]||0);if(!s)return '–';let n=0;for(let i=n0-1;i>=0&&Math.sign(R[i][k]||0)===s;i--)n++;return n+(n===1?' day':' days')+' of net '+(s>0?'buying':'selling')+(n===n0?' so far':'')};
      const ext=(k,mx)=>PR.reduce((b,r)=>b==null||(mx?r[k]>b[k]:r[k]<b[k])?r:b,null);
      const panel=e=>{
        const S=SER[e],nk=e+'_net',bk=e+'_buy',sk=e+'_sell',gr=r=>(r[bk]||0)+(r[sk]||0);
        const cm=(()=>{let a=0;return PR.map(r=>a+=(r[nk]||0))})(),bh=ext(nk,true),bl=ext(nk,false);
        const share=gr(L)/(((L.fii_buy||0)+(L.fii_sell||0)+(L.dii_buy||0)+(L.dii_sell||0))||1)*100;
        const rows=PR.map((r,i)=>[r,cm[i]]).reverse().map(([r,c])=>`<tr><td>${dfmt(r.d)}</td><td class="num">${T.fmt(r[bk],0)}</td><td class="num">${T.fmt(r[sk],0)}</td><td class="num ${col(r[nk])}">${T.fmt(r[nk],0)}</td><td class="num ${col(c)}">${T.fmt(c,0)}</td><td class="num">${r[sk]?T.fmt(r[bk]/r[sk],2)+'×':'–'}</td><td class="num ${col(r[nk])}">${gr(r)?T.fmt(r[nk]/gr(r)*100,1)+'%':'–'}</td></tr>`).join('');
        return `<div><div class="card" style="border-top:3px solid ${S.c}"><h3>${S.n} <span class="tag">${dfmt(L.d)}</span></h3><div class="stats">
          ${tile('Net, latest day',cc(L[nk]),'Bought '+cr(L[bk])+' · Sold '+cr(L[sk]))}${tile('Net, last 5 days',cc(sum(nk,5)),note(5))}${tile('Net, last 20 days',cc(sum(nk,20)),note(20))}${tile('Month to date',cc(msum(nk)),MR.length+(MR.length===1?' trading day':' trading days'))}
          ${tile('Net, '+PL,cc(PR.reduce((a,r)=>a+(r[nk]||0),0)),np+(np===1?' trading day':' trading days'))}${tile('Average daily net',cc(PR.reduce((a,r)=>a+(r[nk]||0),0)/(np||1)),PL+' · '+np+(np===1?' day':' days'))}${tile('Buy / sell ratio, '+PL,(()=>{const b=PR.reduce((a,r)=>a+(r[bk]||0),0),x=PR.reduce((a,r)=>a+(r[sk]||0),0);return x?T.fmt(b/x,2)+'×':'–'})(),'Total bought ÷ total sold')}${tile('Net buying days',PR.filter(r=>r[nk]>0).length+' of '+np,PL)}${tile('Buy / sell ratio, latest day',L[sk]?T.fmt(L[bk]/L[sk],2)+'×':'–','Above 1: more bought than sold')}${tile('Current streak',streak(nk))}${tile('Share of cash-market turnover',T.fmt(share,1)+'%','FII + DII, latest day')}
          ${tile('Biggest buying day',cc(bh[nk]),dfmt(bh.d)+' · '+PL)}${tile('Biggest selling day',cc(bl[nk]),dfmt(bl.d)+' · '+PL)}</div></div>`
          +barChart([S],S.n+' daily net buying (+) and selling (−)')+lineChart([S],S.n+' cumulative net flow')
          +`<div class="card"><h3>${S.n} daily figures, latest ${Math.min(NR,R.length)} days</h3><div class="scroll"><table class="peer"><thead><tr><th>Date</th><th class="num">Buy</th><th class="num">Sell</th><th class="num">Net</th><th class="num">Cumulative (from period start)</th><th class="num">Buy / sell</th><th class="num">Net % of turnover</th></tr></thead><tbody>${rows}</tbody></table></div></div></div>`};
      const df=r=>(r.fii_net||0)-(r.dii_net||0),cb=r=>(r.fii_net||0)+(r.dii_net||0),ab=r=>r.fii_net<-50?r.dii_net/-r.fii_net*100:null;
      const ds=n=>R.slice(-n).reduce((a,r)=>a+df(r),0),dm=MR.reduce((a,r)=>a+df(r),0);
      const fb=PR.filter(r=>r.fii_net>0).length,db=PR.filter(r=>r.dii_net>0).length;
      const lead=r=>r.fii_net>r.dii_net?'FII':r.dii_net>r.fii_net?'DII':'–';
      const drows=R.slice().reverse().slice(0,NR).map(r=>`<tr><td>${dfmt(r.d)}</td><td class="num ${col(r.fii_net)}">${T.fmt(r.fii_net,0)}</td><td class="num ${col(r.dii_net)}">${T.fmt(r.dii_net,0)}</td><td class="num ${col(df(r))}">${T.fmt(df(r),0)}</td><td class="num ${col(cb(r))}">${T.fmt(cb(r),0)}</td><td class="num" style="color:${lead(r)==='FII'?SER.fii.c:SER.dii.c};font-weight:600">${lead(r)}</td><td class="num">${ab(r)==null?'–':T.fmt(ab(r),0)+'%'}</td></tr>`).join('');
      const DRall=(FD&&FD.rows||[]).filter(r=>r.oi&&r.oi.FII&&Object.keys(r.oi.FII).length),DR=DRall.slice(-NR);
      let deriv='';
      if(!DR.length)deriv=`<div class="card"><h3>Futures and options positions</h3><p class="mut" style="margin:0">Not loaded yet. It fills in after the next evening update.</p></div>`;
      else{
        const DL=DR[DR.length-1],DP=DR[DR.length-2],nD=DR.length;
        const PS=[['FII','#2563eb','FII / FPI'],['DII','#f59e0b','DII'],['Client','#16a34a','Clients'],['Pro','#dc2626','Pro (own account)']];
        const gv=(r,p,k)=>(r&&r.oi&&r.oi[p]&&r.oi[p][k])||0,f0=n=>T.fmt(n,0);
        const nif=(r,p)=>gv(r,p,'fil')-gv(r,p,'fis'),nsf=(r,p)=>gv(r,p,'fsl')-gv(r,p,'fss'),nic=(r,p)=>gv(r,p,'oicl')-gv(r,p,'oics'),nip=(r,p)=>gv(r,p,'oipl')-gv(r,p,'oips');
        const lsh=(r,p)=>{const l=gv(r,p,'fil'),s=gv(r,p,'fis');return l+s?l/(l+s)*100:null};
        const cn=v=>`<span class="${col(v)}">${v>0?'+':v<0?'−':''}${f0(Math.abs(v))}</span>`;
        const ls=lsh(DL,'FII'),stance=ls==null?'':ls>=60?'Net long bias':ls<=40?'Net short bias':'Balanced';
        const tiles=tile('FII index futures, net position',cn(nif(DL,'FII')),'Long '+f0(gv(DL,'FII','fil'))+' · Short '+f0(gv(DL,'FII','fis')))
          +tile('Change vs previous day',DP?cn(nif(DL,'FII')-nif(DP,'FII')):'–',DP?'since '+dfmt(DP.d):'')
          +tile('Index futures long share',ls==null?'–':T.fmt(ls,1)+'%',stance)
          +tile('FII stock futures, net position',cn(nsf(DL,'FII')),'Long '+f0(gv(DL,'FII','fsl'))+' · Short '+f0(gv(DL,'FII','fss')))
          +tile('FII index calls, net position',cn(nic(DL,'FII')),'Long '+f0(gv(DL,'FII','oicl'))+' · Short '+f0(gv(DL,'FII','oics')))
          +tile('FII index puts, net position',cn(nip(DL,'FII')),'Long '+f0(gv(DL,'FII','oipl'))+' · Short '+f0(gv(DL,'FII','oips')));
        const ptab=`<div class="scroll"><table class="peer"><thead><tr><th>Participant</th><th class="num">Index fut long</th><th class="num">Index fut short</th><th class="num">Index fut net</th><th class="num">Stock fut net</th><th class="num">Index calls net</th><th class="num">Index puts net</th><th class="num">Index fut long share</th></tr></thead><tbody>${PS.map(([p,c,n])=>`<tr><td><b style="color:${c}">${n}</b></td><td class="num">${f0(gv(DL,p,'fil'))}</td><td class="num">${f0(gv(DL,p,'fis'))}</td><td class="num">${cn(nif(DL,p))}</td><td class="num">${cn(nsf(DL,p))}</td><td class="num">${cn(nic(DL,p))}</td><td class="num">${cn(nip(DL,p))}</td><td class="num">${lsh(DL,p)==null?'–':T.fmt(lsh(DL,p),1)+'%'}</td></tr>`).join('')}</tbody></table></div>`;
        const valLine=(sr,title,fmt,zero)=>{
          if(nD<2)return `<div class="card"><h3>${title}</h3><p class="mut" style="margin:0">Needs at least two days of data. It fills in as days are stored.</p></div>`;
          const vals=sr.map(s=>DR.map(r=>s.f(r))),all=vals.flat().concat(zero?[0]:[]),mn=Math.min(...all),mxv=Math.max(...all),rg=(mxv-mn)||1,pad=14;
          const y=v=>pad+(mxv-v)/rg*(H-2*pad),x=i=>i/(nD-1)*(W-8)+4;
          const lines=sr.map((s,j)=>`<path d="${vals[j].map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join(' ')}" fill="none" stroke="${s.c}" stroke-width="2.2"/>`+(nD<=60?vals[j].map((v,i)=>`<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="${s.c}"><title>${dfmt(DR[i].d)}: ${s.n} ${fmt(v)}</title></circle>`).join(''):'')).join('');
          const zl=zero?`<line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="currentColor" opacity=".25"/>`:'';
          const yl=`<text x="4" y="12" font-size="14" fill="currentColor" opacity=".6">${fmt(mxv)}</text><text x="4" y="${H-4}" font-size="14" fill="currentColor" opacity=".6">${fmt(mn)}</text>`;
          return `<div class="card"><h3>${title}</h3><svg viewBox="0 0 ${W} ${H+20}" style="width:100%;height:auto" role="img" aria-label="${title}">${zl}${lines}${yl}${xl(DR[0].d,DL.d)}</svg>${legend(sr)}</div>`};
        const hist=p=>`<div class="card"><h3>${p==='FII'?'FII / FPI':'DII'} index futures, daily</h3><div class="scroll"><table class="peer"><thead><tr><th>Date</th><th class="num">Long</th><th class="num">Short</th><th class="num">Net</th><th class="num">Change</th><th class="num">Long share</th><th class="num">Stock fut net</th><th class="num">Calls net</th><th class="num">Puts net</th></tr></thead><tbody>${DR.slice().reverse().map((r,i,a)=>{const pr=a[i+1],nt=nif(r,p),ch=pr?nt-nif(pr,p):null,l=lsh(r,p);return `<tr><td>${dfmt(r.d)}</td><td class="num">${f0(gv(r,p,'fil'))}</td><td class="num">${f0(gv(r,p,'fis'))}</td><td class="num">${cn(nt)}</td><td class="num">${ch==null?'–':cn(ch)}</td><td class="num">${l==null?'–':T.fmt(l,1)+'%'}</td><td class="num">${cn(nsf(r,p))}</td><td class="num">${cn(nic(r,p))}</td><td class="num">${cn(nip(r,p))}</td></tr>`}).join('')}</tbody></table></div></div>`;
        deriv=`<div class="card"><h3>Futures and options: who holds what <span class="tag">${dfmt(DL.d)}</span></h3><div class="stats">${tiles}</div>${ptab}<p class="mut" style="font-size:12px;margin:8px 0 0">Open interest in contracts at the end of the day, from NSE's participant-wise files. These are positions held, not the day's buying and selling. Net = long − short. Charts and tables below show ${PL} (${nD} days of ${DRall.length} stored).</p></div>`
          +`<div class="fiic">${valLine(PS.map(([p,c,n])=>({c,n,f:r=>nif(r,p)})),'Net index futures position by participant (contracts)',f0,true)}${valLine([{c:'#2563eb',n:'FII long share of index futures',f:r=>lsh(r,'FII')||0}],'FII index futures: long share (%)',v=>T.fmt(v,0)+'%',false)}</div>`
          +`<div class="fiic">${hist('FII')}${hist('DII')}</div>`;
      }
      h=`<style>.fiic{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start;margin:0 0 16px}.fiic>div{min-width:0}.fiic .card{margin:0 0 16px}.fiic table.peer th,.fiic table.peer td{white-space:nowrap}.fiic .scroll{overflow-x:auto}.fiic>div>.card:last-child{margin-bottom:0}@media(max-width:1100px){.fiic{grid-template-columns:1fr}}</style>
        <div class="seg" id="fiir" style="margin:0 0 14px;border-radius:999px;padding:3px;display:inline-flex">${[['30','1 month'],['90','3 months'],['180','6 months'],['all','All stored ('+n0+' days)']].map(([k,l])=>`<button type="button" data-fiir="${k}" class="${String(window._fiir||'30')===k?'on':''}" style="border-radius:999px;padding:7px 16px;font-size:14px">${l}</button>`).join('')}</div>
        <div class="fiic">${panel('fii')}${panel('dii')}</div>
        <div class="card"><h3>FII vs DII, the difference <span class="tag">${dfmt(L.d)}</span></h3><div class="stats">
          ${tile('FII net, latest day',cc(L.fii_net))}${tile('DII net, latest day',cc(L.dii_net))}${tile('Difference, latest day (FII − DII)',cc(df(L)),'Positive: FII more bullish than DII')}${tile('Combined net (FII + DII)',cc(cb(L)),'Total institutional net flow')}
          ${tile('DII absorption of FII selling',ab(L)==null?'FII not a net seller':T.fmt(ab(L),0)+'%','DII net buying as a share of FII net selling')}${tile('Difference, last 5 days',cc(ds(5)),note(5))}${tile('Difference, last 20 days',cc(ds(20)),note(20))}${tile('Difference, month to date',cc(dm),MR.length+(MR.length===1?' trading day':' trading days'))}
          ${tile('Difference, '+PL,cc(PR.reduce((a,r)=>a+df(r),0)),np+' trading days')}${tile('Combined net, '+PL,cc(PR.reduce((a,r)=>a+cb(r),0)),'FII + DII')}${tile('DII absorption of FII selling, '+PL,(()=>{const f=PR.reduce((a,r)=>a+(r.fii_net||0),0),d=PR.reduce((a,r)=>a+(r.dii_net||0),0);return f<-50?T.fmt(d/-f*100,0)+'%':'FII not a net seller'})(),'DII net ÷ FII net selling over the period')}${tile('Days as net buyer','FII '+fb+' of '+np+' · DII '+db+' of '+np,PL)}</div>
          <p class="mut" style="font-size:12.5px;margin:10px 0 0">Difference = FII net − DII net. A negative number means DII was buying more (or selling less) than FII. Combined = FII net + DII net.</p></div>
        <div class="fiic">${barChart([SER.fii,SER.dii],'FII and DII daily net')}${barChart([SER.diff],'Daily difference (FII − DII)')}</div>
        <div class="fiic">${lineChart([SER.fii,SER.dii],'FII and DII cumulative net flow')}${barChart([SER.comb],'Combined daily net (FII + DII)')}</div>
        ${deriv}
        <div class="card"><h3>Daily comparison</h3><div class="scroll"><table class="peer"><thead><tr><th>Date</th><th class="num">FII net</th><th class="num">DII net</th><th class="num">Difference (FII − DII)</th><th class="num">Combined</th><th class="num">Higher net</th><th class="num">DII absorption of FII selling</th></tr></thead><tbody>${drows}</tbody></table></div>${foot}</div>`;
    }
  }else if(tab==='ipo'){
    const ins=IT==='ins'&&!IPS;if(ins){try{if(!window.IPOINS)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='terminal/ipo_insights.js?v=2';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}catch(e){}}
    const P=ins?null:await J('ipo'),GL=ins?null:await J('ipo_groww_list'),IY=ins?await J('ipo_year'):null,IO=ins?(await Promise.all(Array.from({length:Math.max(0,(IY&&IY.year||new Date().getFullYear())-2025)},(_,i)=>J('ipo_year_'+((IY&&IY.year||new Date().getFullYear())-1-i))))).filter(Boolean):[];   // finished years are kept in their own files, the first is 2025
    if(ins)h=window.IPOINS&&IPOINS.html([IY,...IO],{esc,T,cls})||empty('The IPO list has not been loaded.');
    else if(!P)h=empty();
    else{
      const nm=r=>esc(r.companyName||r.company||r.symbol||''),dt=(a,b)=>esc([a,b].filter(Boolean).join(' to '));
      const MONS={JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11};
      const dfx=x=>{const m=/(\d{1,2})-([A-Za-z]{3})[a-z]*-(\d{4})/.exec(x||'');return m?new Date(Date.UTC(+m[3],MONS[m[2].toUpperCase()],+m[1])).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'–'};
      const bandOf=x=>{const n=String(x||'').match(/\d+(?:\.\d+)?/g);return n?[+n[0],+n[n.length-1]]:[null,null]};
      const priceTxt=x=>{const [lo,hi]=bandOf(x);return lo==null?'–':lo===hi?'₹'+T.fmt(hi,0):'₹'+T.fmt(lo,0)+' – ₹'+T.fmt(hi,0)};
      const crOf=r=>{const sh=parseFloat(r.tot||r.issueSize||r.noOfSharesOffered),hi=bandOf(r.issuePrice)[1];return sh&&hi?'₹'+T.fmt(sh*hi/1e7,1)+' Cr':'–'};
      const fld=(k,v)=>`<div><div class="k" style="font-size:11px;color:var(--m);text-transform:uppercase;letter-spacing:.03em">${k}</div><div style="font-weight:600;margin-top:2px">${v}</div></div>`;
      const badge=t=>t?`<span class="tag">${esc(t)}</span>`:'';
      const ipc=(r,tag,fields,extra)=>`<div role="link" tabindex="0" onclick="if(!event.target.closest('a')&&'${r.symbol?encodeURIComponent(r.symbol):''}')location.hash='#/ipo/${r.symbol?encodeURIComponent(r.symbol):''}'" style="cursor:pointer;border:1px solid var(--b);border-radius:14px;padding:16px;background:var(--p);display:flex;flex-direction:column;gap:12px"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><div style="font-weight:700;font-size:15px;line-height:1.3">${nm(r)}</div>${r.symbol?`<div class="mut" style="font-size:12px;margin-top:2px">${stk(r.symbol)}</div>`:''}</div>${badge(tag)}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px 16px">${fields}</div>${extra||''}<div style="font-size:12px;font-weight:600;color:var(--brand)">View details →</div></div>`;
      const sec=(t,rows,fn,none)=>`<div class="card">${sub}${rows&&rows.length?`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px">${rows.map(fn).join('')}</div>`:`<p class="mut" style="margin:0">${none}</p>`}</div>`;
      const isS=r=>/sme/i.test((r.segment||'')+' '+(r.series||'')+' '+(r.securityType||'')),G=window._ipg==='sme'?'sme':'main',f=(a,g)=>(a||[]).filter(r=>(g||G)==='sme'?isS(r):(!isS(r)&&(r.securityType==null||/^equity$/i.test(r.securityType))));
      const GR={};((GL&&GL.rows)||[]).forEach(r=>GR[r.s]=r);
      const gdi=x=>{const d=new Date((x||'')+'T00:00:00Z');return isNaN(d)?'–':d.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})},td0=new Date().toISOString().slice(0,10);
      const AW=((GL&&GL.rows)||[]).filter(r=>!r.l&&r.c&&r.c<=td0&&(Date.parse(td0)-Date.parse(r.c))<=14*864e5&&!(P.current||[]).some(x=>x.symbol===r.s)).map(r=>({symbol:r.s,companyName:r.n,_aw:1,segment:r.sme?'SME':'',securityType:r.sme?'SME':'Equity',g:r}));
      const SRC={open:P.current,up:P.upcoming,past:[...AW,...(P.past||[])]};
      const sub=`<div class="seg" style="margin:0 0 14px;border-radius:999px;padding:3px">${[['main','Mainboard'],['sme','SME']].map(([k,l])=>`<button type="button" data-ipg="${k}" class="${G===k?'on':''}" style="border-radius:999px;padding:6px 16px;font-size:13px">${l} <span class="mut">${f(SRC[IT]||SRC.open,k).length}</span></button>`).join('')}</div>`;
      const SC={open:()=>sec('Open now',f(P.current),r=>ipc(r,r.series||r.category||'',fld('Open date',dfx(r.issueStartDate))+fld('Close date',dfx(r.issueEndDate))+fld('Price band',priceTxt(r.issuePrice))+fld('Issue size',crOf(r))+fld('Subscribed',(r.x!=null?r.x:parseFloat(r.noOfTime))>=0?T.fmt(r.x!=null?r.x:parseFloat(r.noOfTime),1)+'x':'–')),'No IPO is open right now.'),
       up:()=>sec('Upcoming',f(P.upcoming),r=>ipc(r,r.status||'',fld('Open date',dfx(r.issueStartDate))+fld('Close date',dfx(r.issueEndDate))+fld('Price band',priceTxt(r.issuePrice))+fld('Issue size',crOf(r))+fld('Segment',esc(r.segment||r.series||'–'))),'No upcoming IPO is announced.'),
       past:()=>{const L=f(SRC.past),aw=L.filter(r=>r._aw),ls=L.filter(r=>!r._aw),grid=(a,fn)=>`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px">${a.map(fn).join('')}</div>`,hh=t=>`<h3 style="margin:18px 0 10px">${t}</h3>`,rs=v=>v!=null&&isFinite(v)?'₹'+T.fmt(v,0):'–',
        awc=r=>{const g=r.g;return ipc(r,'Awaiting listing',fld('Open date',gdi(g.o))+fld('Close date',gdi(g.c))+fld('Issue price',rs(g.ip))+fld('Subscribed',g.x!=null?T.fmt(g.x,1)+'x':'–')+fld('Allotment',gdi(g.a))+fld('Listing date',gdi(g.lt)))},
        lsc=r=>{const g=GR[r.symbol]||{},ip=parseFloat(r.issuePrice)||g.ip,lp=g.lp,gn=lp&&ip?lp/ip-1:null;return ipc(r,r.securityType||'',fld('Open date',dfx(r.ipoStartDate))+fld('Close date',dfx(r.ipoEndDate))+fld('Listing date',dfx(r.listingDate))+fld('Issue price',rs(ip))+fld('Listing price',rs(lp))+fld('Listing gain',gn==null?'–':`<span class="${cls(gn)}">${gn>=0?'+':''}${T.fmt(gn*100,1)}% ${gn>=0?'premium':'discount'}</span>`))};
        return `<div class="card">${sub}${aw.length?hh('Closed, awaiting listing')+grid(aw,awc):''}${ls.length?(aw.length?hh('Listed'):'')+grid(ls,lsc):''}${L.length?'':'<p class="mut" style="margin:0">No listings found.</p>'}</div>`}};
      const detail=async()=>{
        const D=await get('data/mkt/ipo_detail/'+encodeURIComponent(IPS)+'.json','json');
        const R=[...(P.current||[]),...(P.upcoming||[]),...(P.past||[]),...AW].find(r=>r.symbol===IPS)||{};
        const stat=(P.current||[]).some(r=>r.symbol===IPS)?'Open now':(P.upcoming||[]).some(r=>r.symbol===IPS)?'Upcoming':AW.some(r=>r.symbol===IPS)?'Closed':'Listed';
        const G=await get('data/mkt/ipo_groww/'+encodeURIComponent(IPS)+'.json','json'),gd=x=>{const d=new Date((x||'')+'T00:00:00Z');return isNaN(d)?'–':d.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})};
        if(!D)return `<div class="card"><h3>${esc(R.companyName||R.company||IPS)} ${badge(stat)}</h3><p class="mut" style="margin:0">Detailed data for this IPO has not been loaded yet. It is saved every weekday evening for open, upcoming and recently listed IPOs.</p></div>`;
        const iv=re=>{const x=(D.info||[]).find(y=>re.test(y.t));return x?x.v:''},nn=s=>{const m=String(s||'').replace(/,/g,'').match(/\d+(?:\.\d+)?/g);return m?m.map(Number):[]};
        let band=nn(iv(/^Price Range/));if(!band.length)band=bandOf(R.issuePrice||R.priceRange).filter(x=>x!=null);
        const lo=band.length?Math.min(...band):null,hi=band.length?Math.max(...band):null,lot=nn(iv(/^Bid Lot/))[0]||nn(iv(/^Minimum Order/))[0]||null;
        const iz=iv(/^Issue Size/).replace(/,/g,''),rx=re=>{const m=re.exec(iz);return m&&+m[1]>=10000?+m[1]:null};
        const fresh=rx(/fresh issue[^0-9]*(\d+)/i),ofs=rx(/offer for sale[^0-9]*(\d+)/i),anc=rx(/anchor[^0-9]*(\d+)/i);
        const C=D.cat||[],cg=sr=>C.find(c=>c.sr===sr)||{},T0=cg('T'),offered=T0.off||0,total=offered+(anc||0)||null;
        const crv=s=>s!=null&&hi?'₹'+T.fmt(s*hi/1e7,1)+' Cr':'–';
        const rup=v=>'₹'+T.fmt(v,0),lak=v=>T.fmt(v/1e5,2),xs=v=>v==null?'–':T.fmt(v,1)+'x';
        const xAll=T0.x!=null?T0.x:D.x_all;
        const per=(iv(/^Issue Period/)||'').split(/\s+to\s+/i);
        const box=(k,v,s)=>`<div style="border:1px solid var(--b);border-radius:12px;padding:12px 14px;background:var(--p)"><div class="k" style="font-size:11px;color:var(--m);text-transform:uppercase;letter-spacing:.03em">${k}</div><div style="font-weight:700;font-size:17px;margin-top:3px">${v}</div>${s?`<div class="mut" style="font-size:12px;margin-top:2px">${s}</div>`:''}</div>`;
        const grid=(a,w)=>`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(${w||200}px,1fr));gap:12px">${a.join('')}</div>`;
        const tiles=grid([box('Price band',lo==null?'–':lo===hi?rup(hi):rup(lo)+' – '+rup(hi),iv(/^Face Value/).replace(/^Rs\.?\s*/i,'Face value ₹')),
          box('Lot size',lot?T.fmt(lot,0)+' shares':'–',lot&&hi?rup(lot*hi)+' at the upper band':''),
          box('Issue size',total?crv(total):(R.issueSize&&hi?crv(+R.issueSize):'–'),[fresh?'Fresh '+crv(fresh):'',ofs?'Offer for sale '+crv(ofs):''].filter(Boolean).join(' · ')||(total?T.fmt(total,0)+' shares':'')),
          box('Subscribed',xAll!=null&&xAll>0?xs(xAll):'–',D.cat_t?esc(String(D.cat_t).replace(/^Updated as on /i,'As on ')):''),
          box('Opens – closes',per.length>1?dfx(per[0])+' – '+dfx(per[1]):'–',R.listingDate?'Listing '+dfx(R.listingDate):''),
          anc?box('Anchor portion',crv(anc),T.fmt(anc,0)+' shares'+(total?' · '+T.fmt(anc/total*100,1)+'% of issue':'')):'',G&&G.allot?box('Allotment',gd(G.allot),''):'',G&&G.list_date?box('Listing',gd(G.list_date),G.list_price&&G.issue_price?'Listed at ₹'+T.fmt(G.list_price,0)+' · <span class="'+cls(G.list_price/G.issue_price-1)+'">'+(G.list_price>=G.issue_price?'+':'')+T.fmt((G.list_price/G.issue_price-1)*100,1)+'%</span> vs issue price':''):''].filter(Boolean),190);
        const nmS=(sr,n)=>{n=n||'';return /Ten Lakh Rupees\)$/.test(n)&&/more than Ten/i.test(n)&&!/Two Lakh/i.test(n)?'Big NII <span class="mut">(bids above ₹10 lakh)</span>':/Two Lakh/i.test(n)?'Small NII <span class="mut">(₹2 – 10 lakh)</span>':/^Qualified/i.test(n)?'QIB <span class="mut">(institutions)</span>':/^Non Institutional/i.test(n)?'NII / HNI <span class="mut">(total)</span>':/^Retail/i.test(n)?'Retail <span class="mut">(up to ₹2 lakh)</span>':/^Foreign/i.test(n)?'FIIs / FPIs':/^Domestic Financial/i.test(n)?'Banks, FIs and insurers':/^Individuals/i.test(n)?'Individuals':/^Corporates/i.test(n)?'Corporates':/^Mutual/i.test(n)?'Mutual funds':/^Cut Off/i.test(n)?'Cut-off price bids':/^Price bids/i.test(n)?'Bids at specific prices':/^Others/i.test(n)?'Others':sr==='T'?'Total':esc(n)};
        const dp=sr=>sr==='T'||/^\d+$/.test(sr)?0:/^\d+\(/.test(sr)||/^\d+\.\d+$/.test(sr)?1:2;
        const apps={};(D.bd||[]).forEach(b=>{if(b.apps!=null)apps[b.sr]=b.apps});const hasApps=Object.keys(apps).length>0;
        const par=sr=>{if(sr==='T')return '';let m=/^(.*)\([a-z]\)$/.exec(sr);if(m)return m[1];m=/^(\d+)\.\d+$/.exec(sr);return m?m[1]:''};
        const crow=C.map(c=>{const d=dp(c.sr),main=d===0,kids=C.some(k=>par(k.sr)===c.sr);return `<tr data-sr="${c.sr}" data-par="${par(c.sr)}" style="${d?'display:none;':''}${main?'font-weight:700;':''}${kids?'cursor:pointer':''}"><td style="padding-left:${10+d*18}px">${kids?'<span class="ipchv" style="display:inline-block;width:14px;color:var(--m)">▸</span>':'<span style="display:inline-block;width:14px"></span>'}${nmS(c.sr,c.n)}</td><td class="num">${c.off?T.fmt(c.off,0):'–'}</td><td class="num">${c.off&&total?T.fmt(c.off/total*100,1)+'%':'–'}</td><td class="num">${c.bid!=null?T.fmt(c.bid,0):'–'}</td><td class="num">${c.x?`<span class="${c.x>=1?'pos':'neg'}">${xs(c.x)}</span>`:'–'}</td>${hasApps?`<td class="num">${apps[c.sr]!=null?T.fmt(apps[c.sr],0):'–'}</td>`:''}</tr>`}).join('');
        const ancRow=anc?`<tr style="font-weight:700"><td><span style="display:inline-block;width:14px"></span>Anchor investors <span class="mut">(allocated before opening)</span></td><td class="num">${T.fmt(anc,0)}</td><td class="num">${total?T.fmt(anc/total*100,1)+'%':'–'}</td><td class="num">–</td><td class="num">–</td>${hasApps?'<td class="num">–</td>':''}</tr>`:'';
        const bk=[['1','QIB'],['2.1','Big NII'],['2.2','Small NII'],['3','Retail'],['T','Total']].map(([s,l])=>[l,cg(s).x]).filter(a=>a[1]>0),bmx=Math.max(1,...bk.map(a=>a[1]));
        const bars=bk.length?`<div style="margin:0 0 14px;display:grid;gap:7px">${bk.map(([l,x])=>`<div style="display:grid;grid-template-columns:78px 1fr 72px;gap:10px;align-items:center;font-size:13px"><span>${l}</span><div style="background:var(--hl);border-radius:6px;height:14px"><div style="width:${Math.max(1,x/bmx*100).toFixed(1)}%;height:100%;border-radius:6px;background:var(--brand)"></div></div><b class="num" style="text-align:right">${xs(x)}</b></div>`).join('')}</div>`:'';
        const subC=C.length?`<div class="card"><h3>Subscription by category <a href="javascript:void(0)" id="ipall" class="link" style="font-size:12px;font-weight:500;margin-left:10px">Expand all</a></h3>${bars}<div class="scroll" style="max-height:none;overflow-y:visible"><table class="peer"><thead><tr><th>Category</th><th class="num">Shares offered</th><th class="num">% of issue</th><th class="num">Shares bid</th><th class="num">Times subscribed</th>${hasApps?'<th class="num">Applications</th>':''}</tr></thead><tbody>${ancRow}${crow}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">NSE and BSE bids combined. "% of issue" is each category's share of the whole issue, including the anchor portion. Click a category to see its breakdown. Retail bids are split into cut-off and price bids.${hasApps?' Application counts are from NSE bids.':''}</p></div>`:'';
        let lotC='';
        if(lot&&hi){const c1=lot*hi,rl=Math.max(1,Math.floor(2e5/c1)),sx=Math.max(rl+1,Math.floor(1e7/c1)),sm=rl+1,bm=sx+1;
          const lr=(n,a,b)=>`<tr><td>${n}</td><td class="num">${a?a+' lot'+(a>1?'s':''):'–'}<div class="mut" style="font-size:11px">${a?T.fmt(a*lot,0)+' shares · '+rup(a*c1):''}</div></td><td class="num">${b?b+' lot'+(b>1?'s':''):'No fixed cap'}<div class="mut" style="font-size:11px">${b?T.fmt(b*lot,0)+' shares · '+rup(b*c1):iv(/Maximum Bid Quantity for NIB/)}</div></td></tr>`;
          lotC=`<div class="card"><h3>Minimum and maximum application <span class="tag">at the upper band ${rup(hi)}</span></h3><div class="scroll"><table class="peer"><thead><tr><th>Category</th><th class="num">Minimum</th><th class="num">Maximum</th></tr></thead><tbody>${lr('Retail',1,rl)}${lr('Small NII',sm,sx)}${lr('Big NII',bm,0)}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">One lot is ${T.fmt(lot,0)} shares. Retail applications are capped at ₹2 lakh, small NII is above ₹2 lakh up to ₹10 lakh, and big NII is above ₹10 lakh. Worked out from the lot size and upper price band; check the offer document for the final rules.</p></div>`}
        const dm={};(D.nse||[]).forEach(([p,q])=>{(dm[p]=dm[p]||{}).n=q});(D.bse||[]).forEach(([p,q])=>{(dm[p]=dm[p]||{}).b=q});
        const ps=Object.keys(dm).sort((a,b)=>a==='Cut-Off'?-1:b==='Cut-Off'?1:(+b)-(+a)),dtot=p=>(dm[p].n||0)+(dm[p].b||0),dmx=Math.max(1,...ps.map(dtot));
        const demC=ps.length?`<div class="card"><h3>Demand at each price</h3><div class="scroll" style="max-height:420px;overflow:auto"><table class="peer"><thead><tr><th>Price</th><th class="num">NSE (lakh shares)</th><th class="num">BSE (lakh shares)</th><th class="num">Total (lakh shares)</th><th style="width:34%"></th></tr></thead><tbody>${ps.map(p=>`<tr><td><b>${p==='Cut-Off'?'Cut-off':rup(+p)}</b></td><td class="num">${dm[p].n!=null?lak(dm[p].n):'–'}</td><td class="num">${dm[p].b!=null?lak(dm[p].b):'–'}</td><td class="num">${lak(dtot(p))}</td><td><div style="background:var(--hl);border-radius:5px;height:10px"><div style="width:${Math.max(1,dtot(p)/dmx*100).toFixed(1)}%;height:100%;border-radius:5px;background:var(--brand)"></div></div></td></tr>`).join('')}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">Cumulative bids at or above each price, so the lowest price shows the most demand. Cut-off bids are investors willing to pay whatever price is fixed. NSE as on ${esc(String(D.nse_t||'').replace(/^As on /i,''))}; BSE as on ${esc(String(D.bse_t||'').replace(/^As on /i,''))}. ${total?`Shares on offer: ${T.fmt(offered,0)} (excluding anchor).`:''}</p></div>`:'';
        const KEYS=[/^Issue Type/,/^Face Value/,/^Tick Size/,/^Bid Lot/,/^Minimum Order/,/^Maximum Subscription/,/^Maximum Bid Quantity for QIB/,/^Maximum Bid Quantity for NIB/,/^IPO Market Timings/,/^Cut-off time for UPI/,/^Discount/,/^Book Running Lead/,/^Sponsor Bank/,/^Issue Size/];
        const kv=(a)=>a.map(([k,v])=>`<div style="display:grid;grid-template-columns:minmax(120px,32%) 1fr;gap:10px;padding:8px 0;border-top:1px solid var(--b)"><div class="mut" style="font-size:13px">${k}</div><div style="font-size:14px;font-weight:500">${v}</div></div>`).join('');
        const keyRows=KEYS.map(re=>(D.info||[]).find(y=>re.test(y.t)&&y.v)).filter(Boolean).map(y=>[esc(y.t.replace(/^Cut-off time for UPI Mandate Confirmation$/,'UPI mandate cut-off')),esc(y.t.startsWith('Cut-off time')?y.v.split(/\s+The new/)[0]:y.v)]);
        const keyC=keyRows.length?`<div class="card"><h3>Issue details</h3>${kv(keyRows).replace('border-top:1px solid var(--b)','border-top:0')}</div>`:'';
        const rg=[['Registrar',iv(/^Name of the Registrar/)],['Address',iv(/^Address of the Registrar/)],['Contact',iv(/^Contact person/)]].filter(a=>a[1]);
        const regC=rg.length?`<div class="card"><h3>Registrar to the issue</h3>${kv(rg.map(([k,v])=>[k,esc(v.replace(/\s+/g,' ').trim())])).replace('border-top:1px solid var(--b)','border-top:0')}</div>`:'';
        const DOC=[[/Prospectus/,'Red Herring Prospectus'],[/Ratios/,'Ratios / basis of issue price'],[/^Anchor Allocation/,'Anchor allocation report'],[/Security Parameters \(Pre/,'Security parameters (pre-anchor)'],[/Security Parameters \(Post/,'Security parameters (post-anchor)'],[/Sample Application/,'Sample application forms'],[/^e-form/,'Apply online (NSE)']];
        const gR=G&&G.rhp?`<a class="btn" href="${esc(G.rhp)}" target="_blank" rel="noopener noreferrer" style="margin:0 8px 8px 0">Offer document (company site)</a>`:'',docs=gR+DOC.map(([re,l])=>{const y=(D.info||[]).find(z=>re.test(z.t)&&z.u);return y?`<a class="btn" href="${esc(y.u)}" target="_blank" rel="noopener noreferrer" style="margin:0 8px 8px 0">${l}</a>`:''}).join('');
        const docC=`<div class="card"><h3>Documents</h3>${docs||'<p class="mut" style="margin:0 0 8px">Document links are not published yet.</p>'}<p class="mut" style="font-size:12px;margin:4px 0 0">Links open NSE's own files (most are zip downloads). Financials, promoters, the business description and the objects of the issue are in the Red Herring Prospectus; NSE does not publish them in its data feed.</p></div>`;
        const SN=D.snaps||[],snC=SN.length?`<div class="card"><h3>Subscription day by day</h3><div class="scroll"><table class="peer"><thead><tr><th>Date</th><th class="num">QIB</th><th class="num">Big NII</th><th class="num">Small NII</th><th class="num">Retail</th><th class="num">Total</th></tr></thead><tbody>${SN.slice().reverse().map(s=>`<tr><td>${dfmt(s.d)}</td><td class="num">${xs(s.qib)}</td><td class="num">${xs(s.bnii)}</td><td class="num">${xs(s.snii)}</td><td class="num">${xs(s.ret)}</td><td class="num"><b>${xs(s.all)}</b></td></tr>`).join('')}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">One snapshot is saved every weekday evening, so this builds up day by day while the IPO is open. Each row is the cumulative figure at that evening's update.</p></div>`:'';
        const aboutC=G&&G.about&&G.about.t?`<div class="card"><h3>About the company${G.sector?` <span class="tag">${esc(G.sector)}</span>`:''}</h3>${String(G.about.t).split(/\n+/).filter(x=>x.trim()).map(p=>`<p style="margin:0 0 10px;line-height:1.55">${esc(p.trim())}</p>`).join('')}<div style="display:flex;gap:28px;flex-wrap:wrap;margin-top:6px">${[['Founded',G.about.yr],['Managing director',G.about.md],['ISIN',G.isin]].filter(a=>a[1]).map(([k,v])=>fld(k,esc(v))).join('')}</div></div>`:'';
        const FN=(G&&G.fin||[]).filter(f=>f.y&&Object.keys(f.y).length),yrs=[...new Set(FN.flatMap(f=>Object.keys(f.y)))].sort(),fy=y=>'FY'+String(y).slice(-2);
        const frow=f=>`<tr><td><b>${esc(f.t)}</b> <span class="mut">(₹ Cr)</span></td>${yrs.map(y=>`<td class="num">${f.y[y]!=null?T.fmt(f.y[y],1):'–'}</td>`).join('')}</tr>`;
        const grow=(f,l)=>`<tr><td class="mut" style="padding-left:22px">${l}</td>${yrs.map((y,i)=>{const p=f.y[yrs[i-1]],v=f.y[y];return `<td class="num">${i&&p>0&&v!=null?`<span class="${cls(v/p-1)}">${v>=p?'+':''}${T.fmt((v/p-1)*100,1)}%</span>`:'–'}</td>`}).join('')}</tr>`;
        const fRev=FN.find(f=>/revenue/i.test(f.t)),fPat=FN.find(f=>/profit/i.test(f.t));
        const finC=FN.length?`<div class="card"><h3>Financials <span class="tag">${yrs.map(fy).join(' · ')}</span></h3><div class="scroll"><table class="peer"><thead><tr><th></th>${yrs.map(y=>`<th class="num">${fy(y)}</th>`).join('')}</tr></thead><tbody>${FN.map(f=>frow(f)+(f===fRev?grow(f,'growth'):f===fPat?grow(f,'growth'):'')).join('')}${fRev&&fPat?`<tr><td class="mut" style="padding-left:22px">profit margin</td>${yrs.map(y=>`<td class="num">${fRev.y[y]>0&&fPat.y[y]!=null?T.fmt(fPat.y[y]/fRev.y[y]*100,1)+'%':'–'}</td>`).join('')}</tr>`:''}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">Restated figures from the offer document, in ₹ crore, as shown by Groww. Check the Red Herring Prospectus for the full statements.</p></div>`:'';
        const applyC=G&&G.cats&&G.cats.length?`<div class="card"><h3>How you can apply</h3><div class="scroll"><table class="peer"><thead><tr><th>Category</th><th>Who it is for</th><th class="num">Minimum</th><th class="num">Price band</th></tr></thead><tbody>${G.cats.map(c=>`<tr><td><b>${esc(c.categoryLabel||'')}</b>${c.categoryDiscount?`<div class="mut" style="font-size:11px">₹${T.fmt(c.categoryDiscount,0)} discount per share</div>`:''}</td><td style="text-align:left">${esc(c.categorySubText||'')}</td><td class="num">${c.minBidQuantity?T.fmt(c.minBidQuantity,0)+' shares':'–'}${c.minBidQuantity&&c.maxPrice?`<div class="mut" style="font-size:11px">${rup(c.minBidQuantity*c.maxPrice)}${c.lotSize&&c.minBidQuantity>c.lotSize?' · '+Math.round(c.minBidQuantity/c.lotSize)+' lots':''}</div>`:''}</td><td class="num">${c.minPrice&&c.maxPrice?(c.minPrice===c.maxPrice?rup(c.maxPrice):rup(c.minPrice)+' – '+rup(c.maxPrice)):'–'}</td></tr>`).join('')}</tbody></table></div></div>`:'';
        const pcl=(a,t)=>a&&a.length?`<div class="card"><h3>${t} <span class="mut" style="font-weight:400;font-size:12px">${a.length}</span></h3>${a.map(x=>{x=String(x);const k=x.search(/[.;]\s/),hd=k>20&&k<220?x.slice(0,k+1):x.length>150?x.slice(0,150).replace(/\s+\S*$/,'')+'…':x;return x.length<=hd.length?`<p style="margin:0;padding:8px 0;border-top:1px solid var(--b);line-height:1.5">${esc(x)}</p>`:`<details style="border-top:1px solid var(--b);padding:8px 0"><summary style="cursor:pointer;font-weight:500;line-height:1.5">${esc(hd)}</summary><p class="mut" style="margin:6px 0 0;line-height:1.5">${esc(x)}</p></details>`}).join('')}<p class="mut" style="font-size:12px;margin:8px 0 0">Summarised from the offer document by Groww.</p></div>`:'';
        const pcC=G&&((G.pros||[]).length||(G.cons||[]).length)?`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:0 16px;align-items:start">${pcl(G.pros,'Strengths')}${pcl(G.cons,'Risks')}</div>`:'';
        const secH=t=>esc(t.replace(/\s+IPO\b/i,'').replace(/\s+of\s+[^()]*?(Ltd\.?|Limited)\s*$/i,''));
        const otherC=G&&G.sec?G.sec.filter(x=>!/lead manager|registrar/i.test(x.h)).map(x=>{const R2=x.rows||[],two=R2.length&&R2.every(r=>r.length===2),hdr=R2.length>1&&!two;return `<div class="card"><h3>${secH(x.h)}</h3>${R2.length?(two?kv(R2.map(r=>[esc(r[0]),/^(www\.|https?:)/i.test(r[1])?`<a class="link" href="${/^https?:/i.test(r[1])?esc(r[1]):'https://'+esc(r[1])}" target="_blank" rel="noopener noreferrer">${esc(r[1])}</a>`:esc(r[1])])).replace('border-top:1px solid var(--b)','border-top:0'):`<div class="scroll"><table class="peer">${hdr?`<thead><tr>${R2[0].map((c,i)=>`<th${i?' class="num"':''}>${esc(c)}</th>`).join('')}</tr></thead>`:''}<tbody>${R2.slice(hdr?1:0).map(r=>`<tr>${r.map((c,i)=>`<td${i?' class="num"':''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`):''}${(x.text||[]).map(l=>`<p style="margin:6px 0;line-height:1.5">${esc(l)}</p>`).join('')}</div>`}).join(''):'';
        const otherG=otherC?`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:0 16px;align-items:start">${otherC}</div>`:'';
        return `<div class="card" style="padding-bottom:16px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px"><h2 style="margin:0">${esc(D.name||R.companyName||R.company||IPS)}</h2>${badge(stat)}${badge(D.series==='SME'?'SME':'Mainboard')}<span class="mut" style="font-size:13px">${stk(IPS)}</span></div>${tiles}</div>${aboutC}${finC}${subC}${lotC}${demC}${snC}${applyC}${pcC}${otherG}<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:0 16px;align-items:start">${keyC}${regC}</div>${docC}<div class="card" style="padding:10px 16px"><p class="mut" style="font-size:12px;margin:0">Source: NSE public data${G?'; company information from Groww':''}. Saved ${istTxt(D.at)}. For information only, not investment advice.</p></div>`};
      h=IPS?await detail():(SC[IT]||SC.open)()+`<div class="card" style="padding:10px 16px">${src(P.at).slice(0,-4)}</p></div>`}
  }else if(tab==='deals'){
    const Dl=await J('deals'),R=Dl&&Dl.rows||[];
    if(!R.length)h=empty();
    else{
      const dates=[...new Set(R.map(r=>r.d))].sort().reverse(),q=(sessionStorage.getItem('dq')||'').toUpperCase(),dd=window._dd||dates[0],kd=window._dk||'All',sd=window._ds||'All';
      // one row per trade: a block deal that is also more than 0.5% of the company is listed again as a bulk deal (same client, side, quantity and price)
      const mg=new Map();
      R.filter(r=>r.d===dd).forEach(r=>{const key=[r.s,r.c||'',r.t,Math.round(r.q||0),(+r.p||0).toFixed(2)].join('|'),m=mg.get(key);if(m)m.ks.add(r.k);else mg.set(key,{...r,ks:new Set([r.k])})});
      const base=[...mg.values()].filter(r=>!q||r.s.toUpperCase().includes(q)||(r.c||'').toUpperCase().includes(q));
      const cK={All:base.length,Bulk:base.filter(r=>r.ks.has('Bulk')).length,Block:base.filter(r=>r.ks.has('Block')).length};
      const byK=base.filter(r=>kd==='All'||r.ks.has(kd));
      const cS={All:byK.length,Buy:byK.filter(r=>r.t==='B').length,Sell:byK.filter(r=>r.t!=='B').length};
      const rows=byK.filter(r=>sd==='All'||(sd==='Buy'?r.t==='B':r.t!=='B')).sort((a,b)=>(b.q*b.p||0)-(a.q*a.p||0));
      const vcr=r=>r.q&&r.p?r.q*r.p/1e7:0,buyV=byK.filter(r=>r.t==='B').reduce((a,r)=>a+vcr(r),0),sellV=byK.filter(r=>r.t!=='B').reduce((a,r)=>a+vcr(r),0);
      const segH=(attr,cur,cnt)=>`<div class="seg">${['All','Bulk','Block','Buy','Sell'].filter(k=>k in cnt).map(k=>`<button data-${attr}="${k}" class="${cur===k?'on':''}">${k} · ${cnt[k]}</button>`).join('')}</div>`;
      h=`<div class="card"><h3>Bulk and block deals</h3><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px"><select id="dd">${dates.map(x=>`<option value="${x}"${x===dd?' selected':''}>${dfmt(x)}</option>`).join('')}</select><input id="dq" placeholder="Search stock or client" value="${esc(q)}" style="min-width:220px"></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px">${segH('dk',kd,cK)}${segH('ds',sd,cS)}<span class="mut" style="font-size:13px">Bought <b class="pos">${cr(buyV)}</b> · Sold <b class="neg">${cr(sellV)}</b> <span style="font-size:12px">(each trade counted once)</span></span></div>
      <div class="scroll"><table class="peer"><thead><tr><th>Stock</th><th>Type</th><th>Client</th><th>Side</th><th class="num">Quantity</th><th class="num">Price</th><th class="num">Value</th></tr></thead><tbody>${rows.slice(0,300).map(r=>`<tr><td>${stk(r.s)}</td><td class="tl">${r.ks.size>1?'Bulk + Block':esc(r.k)}</td><td class="wrapc">${esc(r.c||'')}</td><td class="tl ${r.t==='B'?'pos':'neg'}">${r.t==='B'?'Buy':'Sell'}</td><td class="num">${T.fmt(r.q,0)}</td><td class="num">${T.fmt(r.p,2)}</td><td class="num">${cr(r.q&&r.p?r.q*r.p/1e7:null).replace('₹','₹')}</td></tr>`).join('')||'<tr><td colspan="7" class="mut">No deals match.</td></tr>'}</tbody></table></div>
      <p class="mut" style="font-size:12px;margin:8px 0 0">Bulk deals: trades of more than 0.5% of a company's shares. Block deals: single large trades in the special window. A block deal that is also more than 0.5% of a company is reported by the exchange under both lists; it is shown here once as “Bulk + Block”, so totals are not doubled. Last 30 trading days are kept.</p>${src(Dl.at)}</div>`}
  }else if(tab==='holders'){
    const Hs=await get('data/holders_summary.json','json').catch(()=>null),R=Hs&&Hs.rows||[];
    if(!R.length)h=empty('Named-holder data has not been built yet. Run the <b>Weekly update</b> workflow (part "holders") in GitHub Actions.');
    else{
      const q=(sessionStorage.getItem('hq')||'').toUpperCase(),md=window._hm||'chg',ty=window._ht||'All';
      const TY={F:'Foreign investor',M:'Mutual fund',I:'Insurer',A:'AIF',O:'Other institution'},grp=c=>c==='F'?'Foreign':c==='M'?'Mutual fund':'Other';
      const kind=r=>r[3]==null?(r[6]?'New':''):r[4]==null?'Exited':r[4]>r[3]+0.004?'Increased':r[4]<r[3]-0.004?'Reduced':'Same';
      let base=R.filter(r=>!q||r[0].includes(q)||r[1].toUpperCase().includes(q)).filter(r=>ty==='All'||grp(r[2])===ty);
      const cnt={chg:0,Increased:0,Reduced:0,New:0,Exited:0,all:base.length};base.forEach(r=>{const k=kind(r);if(cnt[k]!=null){cnt[k]++;cnt.chg++}});
      let rows=base.filter(r=>md==='all'||(md==='chg'?['Increased','Reduced','New','Exited'].includes(kind(r)):kind(r)===md));
      const d=r=>r[4]!=null&&r[3]!=null?r[4]-r[3]:r[4]!=null?r[4]:-(r[3]||0);
      rows=md==='all'?rows.sort((a,b)=>(b[4]||0)-(a[4]||0)):rows.sort((a,b)=>Math.abs(d(b))-Math.abs(d(a)));
      const seg=(attr,cur,items)=>`<div class="seg">${items.map(([k,l])=>`<button data-${attr}="${k}" class="${cur===k?'on':''}">${l}</button>`).join('')}</div>`;
      const dl=r=>r[4]!=null&&r[3]!=null?r[4]-r[3]:null;
      h=`<div class="card"><h3>Institutional holdings <span class="tag">${dfmt(Hs.latest||'')}</span></h3><p class="mut" style="margin:0 0 10px;font-size:13px">Funds and institutions named as holders above 1% in each company's latest NSE shareholding filing, compared with the filing before it. This catches slow buying that never shows up in bulk and block deals. Search a stock or a fund, for example <i>Malabar</i>.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><input id="hq" placeholder="Search stock or fund" value="${esc(q)}" style="min-width:240px">${seg('hm',md,[['chg','All changes · '+cnt.chg],['Increased','Increased · '+cnt.Increased],['Reduced','Reduced · '+cnt.Reduced],['New','New · '+cnt.New],['Exited','Exited · '+cnt.Exited],['all','All holdings · '+cnt.all]])}${seg('ht',ty,[['All','All'],['Foreign','Foreign'],['Mutual fund','Mutual fund'],['Other','Other']])}</div>
      <div class="scroll"><table class="peer"><thead><tr><th>Stock</th><th>Holder</th><th>Type</th><th class="num">Previous %</th><th class="num">Latest %</th><th class="num">Change (pp)</th><th>Filing</th></tr></thead><tbody>${rows.slice(0,300).map(r=>{const c=dl(r),k=kind(r);return `<tr><td>${stk(r[0])}</td><td class="wrapc">${esc(r[1])}</td><td class="tl">${TY[r[2]]||''}</td><td class="num">${r[3]==null?'–':T.fmt(r[3],2)}</td><td class="num">${r[4]==null?'–':T.fmt(r[4],2)}</td><td class="num ${c==null?(k==='New'?'pos':k==='Exited'?'neg':''):cls(c)}">${c!=null?(c>0?'+':'')+T.fmt(c,2):k==='New'?'new':k==='Exited'?'exited':'–'}</td><td class="tl">${dfmt(r[5])}</td></tr>`}).join('')||'<tr><td colspan="7" class="mut">Nothing matches.</td></tr>'}</tbody></table></div>
      <p class="mut" style="font-size:12px;margin:8px 0 0">Showing up to 300 rows, largest change first. Only holders above 1% are named in the filings, so “Exited” means no longer named, not necessarily sold out, and “New” means newly above 1%. “–” in Change means no earlier filing to compare. Source: NSE shareholding filings; “pp” is percentage points of the company's shares.</p></div>`}
  }else if(tab==='insider'){
    const I=await J('insider'),R=I&&I.rows||[];
    if(!R.length)h=empty();
    else{
      const g=(r,...k)=>{for(const x of k)if(r[x]!=null&&r[x]!=='')return r[x];return ''},q=(sessionStorage.getItem('iq')||'').toUpperCase();
      const rows=R.filter(r=>!q||String(g(r,'symbol')).toUpperCase().includes(q)||String(g(r,'acqName')).toUpperCase().includes(q));
      h=`<div class="card"><h3>Insider trading disclosures <span class="tag">last 30 days</span></h3><div style="margin-bottom:10px"><input id="iq" placeholder="Search stock or person" value="${esc(q)}" style="min-width:240px"></div>
      <div class="scroll"><table class="peer"><thead><tr><th>Stock</th><th>Person</th><th>Category</th><th>Action</th><th>Security</th><th class="num">Quantity</th><th class="num">Value (₹)</th><th>Date</th></tr></thead><tbody>${rows.slice(0,300).map(r=>{const a=String(g(r,'tdpTransactionType','acqMode')),b=/buy|acqui/i.test(a);return `<tr><td>${g(r,'symbol')?stk(g(r,'symbol')):''}</td><td class="wrapc">${esc(g(r,'acqName'))}</td><td class="wrapc">${esc(g(r,'personCategory'))}</td><td class="tl ${b?'pos':/sell|dispos/i.test(a)?'neg':''}">${esc(a)}</td><td class="tl">${esc(g(r,'secType'))}</td><td class="num">${esc(g(r,'secAcq'))}</td><td class="num">${esc(g(r,'secVal'))}</td><td class="tl">${esc(g(r,'date','acqtoDt','acqfromDt'))}</td></tr>`}).join('')||'<tr><td colspan="8" class="mut">No rows match.</td></tr>'}</tbody></table></div>
      <p class="mut" style="font-size:12px;margin:8px 0 0">Disclosures by promoters, directors and designated persons under SEBI's insider trading rules. Showing up to 300 matching rows.</p>${src(I.at)}</div>`}
  }else if(tab==='global'||tab==='fx'||tab==='rates'||tab==='reit'){
    const spark=(y,up)=>{if(!y||y.length<2)return '';const mn=Math.min(...y),mx=Math.max(...y),W=90,H=26,p=y.map((v,i)=>(i*W/(y.length-1)).toFixed(1)+','+(H-2-(v-mn)/((mx-mn)||1)*(H-4)).toFixed(1)).join(' ');return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline fill="none" stroke="${up?'#16a34a':'#dc2626'}" stroke-width="1.5" points="${p}"/></svg>`};
    const dec=x=>x>=1000?0:x>=100?2:x>=1?3:4;
    const tbl=(t,rows,note,yld)=>!rows||!rows.length?'':`<div class="card"><h3>${t}</h3><div class="scroll"><table class="peer"><thead><tr><th>Name</th><th class="num">${yld?'Yield':'Price'}</th><th class="num">${yld?'Day (pts)':'Day'}</th><th class="num">1W</th><th class="num">1M</th><th class="num">1Y</th><th class="num">52-week range</th><th>Last 120 days</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.n)}</b></td><td class="num">${T.fmt(r.px,dec(r.px))}${yld?'%':''}</td><td class="num">${yld?(r.chg==null?'–':`<span class="${cls(r.chg)}">${T.fmt(r.px*(1-1/(1+r.chg/100)),2)}</span>`):pc(r.chg)}</td><td class="num">${pc(r.r1w)}</td><td class="num">${pc(r.r1m)}</td><td class="num">${pc(r.r1y)}</td><td class="num">${T.fmt(r.lo,dec(r.lo))} – ${T.fmt(r.hi,dec(r.hi))}</td><td>${spark(r.y,(r.r3m??r.r1m??0)>=0)}</td></tr>`).join('')}</tbody></table></div>${note?`<p class="mut" style="font-size:12px;margin:8px 0 0">${note}</p>`:''}</div>`;
    if(tab==='reit'){
      const Rr=await get('data/glob/reits.json','json'),rows=Rr&&Rr.rows||[];
      h=!rows.length?empty():`<div class="card"><h3>REITs and InvITs listed on NSE</h3><div class="scroll"><table class="peer"><thead><tr><th>Name</th><th>Type</th><th class="num">Price</th><th class="num">Day</th><th class="num">1M</th><th class="num">1Y</th><th class="num">Distribution yield</th><th class="num">Market cap</th><th>Last 120 days</th></tr></thead><tbody>${rows.map(r=>`<tr class="row" ${D.syms.includes(r.s)?`onclick="location.hash='#/stock/${esc(r.s)}'"`:''}><td><b>${esc(r.n)}</b>${D.syms.includes(r.s)?' <span class="tag">full page</span>':''}</td><td>${esc(r.k)}</td><td class="num">₹${T.fmt(r.px,2)}</td><td class="num">${pc(r.chg)}</td><td class="num">${pc(r.r1m)}</td><td class="num">${pc(r.r1y)}</td><td class="num">${r.dy!=null?T.fmt(r.dy,2)+'%':'–'}</td><td class="num">${r.mc!=null?'₹'+T.fmt(r.mc,0)+' Cr':'–'}</td><td>${spark(r.y,(r.r3m??0)>=0)}</td></tr>`).join('')}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">Distribution yield is the trailing yield reported by the data feed and can lag. REITs own rent-earning property and InvITs own roads, power lines and similar infrastructure; both pay out most of their cash flow to unit holders.</p>${src(Rr.at)}</div>`;
    }else{
      const G=await get('data/glob/global.json','json');
      if(!G)h=empty();
      else{
        const g=G.groups||{};
        if(tab==='global')h=tbl('World stock indices',g.Indices,'Prices are the latest daily close. Indices in other countries close at different times, so the day change can be a session behind.')+src(G.at);
        else if(tab==='fx')h=tbl('Currencies',g.Currencies)+tbl('Commodities',g.Commodities)+tbl('Gold and silver in rupees',g['Gold and silver in rupees'],esc(G.gold_note||''))+src(G.at);
        else{const I=G.india10y;let ic='';if(I&&I.v&&I.v.length){const W=900,H=180,mn=Math.min(...I.v),mx=Math.max(...I.v),pts=I.v.map((v,i)=>(i*W/(I.v.length-1)).toFixed(1)+','+(H-8-(v-mn)/((mx-mn)||1)*(H-16)).toFixed(1)).join(' ');ic=`<div class="card"><h3>India 10-year government bond yield <span class="tag">${T.fmt(I.v[I.v.length-1],2)}% · ${esc(I.d[I.d.length-1].slice(0,7))}</span></h3><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="India 10 year yield"><polyline fill="none" stroke="#2563eb" stroke-width="2" points="${pts}"/></svg><div class="k" style="display:flex;justify-content:space-between"><span>${esc(I.d[0].slice(0,7))} · ${T.fmt(I.v[0],2)}%</span><span>Low ${T.fmt(mn,2)}% · High ${T.fmt(mx,2)}%</span><span>${esc(I.d[I.d.length-1].slice(0,7))} · ${T.fmt(I.v[I.v.length-1],2)}%</span></div><p class="mut" style="font-size:12px;margin:8px 0 0">${esc(I.note)}</p></div>`}
          h=ic+tbl('US Treasury yields',g.Yields,'Daily yields in per cent. Day change is in percentage points.',true)+src(G.at)}
      }
    }
  }else{
    const F=await J('fno');
    if(!F)h=empty();
    else{
      const ix=window._fx||'NIFTY',C=(F.chain||{})[ix],U=F.und||[],sg=k=>U.filter(u=>!u.i&&u.sig===k&&u.oic!=null).sort((a,b)=>Math.abs(b.oic)-Math.abs(a.oic)).slice(0,10);
      const lst=k=>`<div class="card"><h3>${k}</h3><table class="peer"><thead><tr><th>Stock</th><th class="num">Price chg</th><th class="num">OI chg</th></tr></thead><tbody>${sg(k).map(u=>`<tr><td>${stk(u.s)}</td><td class="num">${pc(u.chg)}</td><td class="num">${pc(u.oic)}</td></tr>`).join('')}</tbody></table></div>`;
      let ch='';
      if(C){const mo=Math.max(1,...C.rows.map(r=>Math.max(r.ce,r.pe)));ch=`<div class="card"><h3>Option chain, ${esc(ix)} <span class="tag">expiry ${dfmt(C.exp)}</span></h3>
        <div class="stats">${tile('Spot',T.fmt(C.spot,2))}${tile('Put/call ratio (OI)',C.pcr!=null?T.fmt(C.pcr,2):'–',C.pcr>1.2?'leans bullish':C.pcr<0.8?'leans bearish':'neutral')}${tile('Max pain',C.maxpain!=null?T.fmt(C.maxpain,0):'–')}${tile('Highest call OI',T.fmt(C.rows.slice().sort((a,b)=>b.ce-a.ce)[0].k,0),'resistance zone')}${tile('Highest put OI',T.fmt(C.rows.slice().sort((a,b)=>b.pe-a.pe)[0].k,0),'support zone')}</div>
        <div style="margin:10px 0">${Object.keys(F.chain).map(k=>`<button class="btn fxb${k===ix?' on':''}" data-k="${k}">${k}</button>`).join(' ')}</div>
        <div class="scroll" style="max-height:520px;overflow:auto"><table class="peer"><thead><tr><th class="num">Call OI change</th><th class="num">Call OI</th><th class="num">Call LTP</th><th class="num">Strike</th><th class="num">Put LTP</th><th class="num">Put OI</th><th class="num">Put OI change</th></tr></thead><tbody>${C.rows.map(r=>`<tr${Math.abs(r.k-C.spot)<(C.rows.length>1?Math.abs(C.rows[1].k-C.rows[0].k)/2:1)?' style="background:var(--s,rgba(0,0,0,.06))"':''}><td class="num ${cls(r.cec)}">${T.fmt(r.cec,0)}</td><td class="num"><span style="display:inline-block;height:8px;width:${(r.ce/mo*60).toFixed(0)}px;background:#dc2626;opacity:.55;margin-right:6px"></span>${T.fmt(r.ce,0)}</td><td class="num">${T.fmt(r.cl,2)}</td><td class="num"><b>${T.fmt(r.k,0)}</b></td><td class="num">${T.fmt(r.pl,2)}</td><td class="num">${T.fmt(r.pe,0)}<span style="display:inline-block;height:8px;width:${(r.pe/mo*60).toFixed(0)}px;background:#16a34a;opacity:.55;margin-left:6px"></span></td><td class="num ${cls(r.pec)}">${T.fmt(r.pec,0)}</td></tr>`).join('')}</tbody></table></div></div>`}
      const q=(sessionStorage.getItem('fq')||'').toUpperCase(),rows=U.filter(u=>!q||u.s.includes(q)).sort((a,b)=>(b.val||0)-(a.val||0));
      h=`<div class="card"><h3>Futures and options <span class="tag">${dfmt(F.date)}</span></h3><p class="mut" style="margin:0">End-of-day open interest (OI) and build-up for ${U.length} contracts. Price and OI move together: <b>long build-up</b> (price up, OI up), <b>short build-up</b> (price down, OI up), <b>short covering</b> (price up, OI down), <b>long unwinding</b> (price down, OI down).</p></div>${ch}
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">${['Long build-up','Short build-up','Short covering','Long unwinding'].map(lst).join('')}</div>
      <div class="card"><h3>All F&O stocks and indices</h3><div style="margin-bottom:10px"><input id="fq" placeholder="Search symbol" value="${esc(q)}"></div><div class="scroll" style="max-height:560px;overflow:auto"><table class="peer"><thead><tr><th>Symbol</th><th class="num">Futures price</th><th class="num">Price chg</th><th class="num">Open interest</th><th class="num">OI chg</th><th class="num">Put/call</th><th class="num">Lot size</th><th>Signal</th></tr></thead><tbody>${rows.map(u=>`<tr><td>${u.i?`<b>${esc(u.s)}</b>`:stk(u.s)}</td><td class="num">${T.fmt(u.px,2)}</td><td class="num">${pc(u.chg)}</td><td class="num">${T.fmt(u.oi,0)}</td><td class="num">${pc(u.oic)}</td><td class="num">${u.pcr!=null?T.fmt(u.pcr,2):'–'}</td><td class="num">${u.lot||'–'}</td><td>${esc(u.sig||'')}</td></tr>`).join('')}</tbody></table></div>${src(F.at)}</div>`}
  }
  view.innerHTML=th+h;
  const on=(id,fn)=>{const e=document.getElementById(id);if(e)e.onchange=e.oninput=fn};
  on('dd',e=>{window._dd=e.target.value;marketData()});view.querySelectorAll('[data-dk]').forEach(b=>b.onclick=()=>{window._dk=b.dataset.dk;marketData()});view.querySelectorAll('[data-ds]').forEach(b=>b.onclick=()=>{window._ds=b.dataset.ds;marketData()});view.querySelectorAll('[data-hm]').forEach(b=>b.onclick=()=>{window._hm=b.dataset.hm;marketData()});view.querySelectorAll('[data-ht]').forEach(b=>b.onclick=()=>{window._ht=b.dataset.ht;marketData()});
  const keep=(id,key)=>{const e=document.getElementById(id);if(!e)return;let t;e.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{try{sessionStorage.setItem(key,e.value)}catch(x){}const p=e.selectionStart;marketData().then(()=>{const n=document.getElementById(id);if(n){n.focus();n.setSelectionRange(p,p)}})},300)}};
  keep('dq','dq');keep('iq','iq');keep('fq','fq');keep('hq','hq');
  view.querySelectorAll('[data-ipg]').forEach(b=>b.onclick=()=>{window._ipg=b.dataset.ipg;marketData('ipo')});
  view.querySelectorAll('[data-ipt]').forEach(b=>b.onclick=()=>{window._ipt=b.dataset.ipt;marketData('ipo')});
  if(only==='ipo'&&IT==='ins'&&!IPS&&window.IPOINS)IPOINS.wire(view,()=>marketData('ipo'));
  view.querySelectorAll('[data-fiir]').forEach(b=>b.onclick=()=>{window._fiir=b.dataset.fiir;marketData('fii')});
  {const rows=[...view.querySelectorAll('tr[data-sr]')],mp={},op=new Set(),ea=view.querySelector('#ipall');rows.forEach(r=>mp[r.dataset.sr]=r);
   const vis=()=>{rows.forEach(r=>{let p=r.dataset.par,ok=true;while(p){if(!op.has(p)){ok=false;break}p=mp[p]?mp[p].dataset.par:''}r.style.display=ok?'':'none';const c=r.querySelector('.ipchv');if(c)c.textContent=op.has(r.dataset.sr)?'▾':'▸'});if(ea)ea.textContent=op.size?'Collapse all':'Expand all'};
   rows.forEach(r=>{if(r.querySelector('.ipchv'))r.onclick=()=>{const k=r.dataset.sr;op.has(k)?op.delete(k):op.add(k);vis()}});
   if(ea)ea.onclick=()=>{const ks=rows.filter(r=>r.querySelector('.ipchv'));if(op.size)op.clear();else ks.forEach(r=>op.add(r.dataset.sr));vis()}}
  view.querySelectorAll('.fxb').forEach(b=>b.onclick=()=>{window._fx=b.dataset.k;marketData()});
}

// ---------- Mutual funds and ETFs (data/mf, written by scripts/fetch_mf.py and fetch_etf.py) ----------
const MFS={tab:'funds',q:'',cat:'',plan:'D',sort:'y3',n:50};
const mfPc=v=>v==null?'–':`<span class="${cls(v)}">${v>0?'+':''}${T.fmt(v,2)}%</span>`;
const mfSpark=(y,up)=>{if(!y||y.length<2)return '';const mn=Math.min(...y),mx=Math.max(...y),W=90,H=26,p=y.map((v,i)=>(i*W/(y.length-1)).toFixed(1)+','+(H-2-(v-mn)/((mx-mn)||1)*(H-4)).toFixed(1)).join(' ');return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline fill="none" stroke="${up?'#16a34a':'#dc2626'}" stroke-width="1.5" points="${p}"/></svg>`};
async function mfPage(){
  const parts=location.hash.split('/');
  if(parts[2]&&/^\d+$/.test(parts[2]))return mfScheme(parts[2],parts[3],parts[4]);
  view.innerHTML=SKEL;
  const tabs='',_tabsOld=`<div class="tabs"><a href="#/mf" data-t="funds" class="${MFS.tab==='funds'?'on':''}">Mutual funds</a><a href="#/etf" data-t="etf" class="${MFS.tab==='etf'?'on':''}">ETFs</a></div>`;
  const wire=()=>{view.querySelectorAll('.tabs a[data-t]').forEach(a=>a.onclick=e=>{e.preventDefault();location.hash=a.dataset.t==='etf'?'#/etf':'#/mf'})};
  const src=(at,x)=>`<p class="mut" style="font-size:12px;margin:10px 0 0">${x||''} Updated ${istTxt(at)}. Past performance does not indicate future returns. For information only, not investment advice.</p>`;
  if(MFS.tab==='etf'){
    const E=await get('data/mf/etf.json','json'),R=(E&&E.rows||[]).map(r=>Object.assign({g:'Other',ix:'Other'},r)),XE=await get('data/mf/extra.json','json'),nzE=q=>(q||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const terE=r=>{const t=XE&&XE.ter&&XE.ter[nzE(r.n)];return t?(t.R!=null?t.R:t.D):null},aumE=r=>{const v=XE&&XE.aumc&&r.c&&XE.aumc[r.c];return v?v/100:null},teE=r=>{const t=XE&&XE.te&&XE.te[nzE(r.n)];return t?(t.R!=null?t.R:t.D):null};
    const hasA=R.some(r=>aumE(r)!=null),hasT=R.some(r=>terE(r)!=null),hasE=R.some(r=>teE(r)!=null);
    if(!R.length){view.innerHTML=tabs+'<div class="card"><p class="mut" style="margin:0">ETF data has not been loaded yet. It updates every night.</p></div>';wire();return}
    const GR=['Broad market','Sectoral & thematic','Factor & strategy','Gold & silver','Debt & liquid','International','Other'].filter(g=>R.some(r=>r.g===g));
    const eg=MFS.eg||'All',q=(MFS.eq||'').toUpperCase(),SO=MFS.es||'tv',EV='disc',LIM=MFS.en||40;
    MFS.cmp=(MFS.cmp||[]).filter(s=>R.some(r=>r.s===s));
    const SORT={tv:['Most traded',(a,b)=>(b.tv||0)-(a.tv||0)],r1y:['1Y return',(a,b)=>(b.r1y??-1e9)-(a.r1y??-1e9)],r3y:['3Y CAGR',(a,b)=>(b.r3y??-1e9)-(a.r3y??-1e9)],r1m:['1M return',(a,b)=>(b.r1m??-1e9)-(a.r1m??-1e9)],vol:['Lowest volatility',(a,b)=>(a.vol??1e9)-(b.vol??1e9)],aum:['Largest fund size',(a,b)=>(aumE(b)??-1)-(aumE(a)??-1)],ter:['Lowest expense ratio',(a,b)=>(terE(a)??1e9)-(terE(b)??1e9)]};
    if(!hasA)delete SORT.aum;if(!hasT)delete SORT.ter;
    const base=R.filter(r=>(eg==='All'||r.g===eg)&&(!q||r.s.includes(q)||r.n.toUpperCase().includes(q)||(r.ix||'').toUpperCase().includes(q))).sort(SORT[SO][1]);
    const best=(k,asc)=>base.filter(r=>r[k]!=null&&(k==='tv'||(r.tv>=1&&r.g!=='Debt & liquid'&&Math.abs(r[k])<300))).sort((a,b)=>asc?a[k]-b[k]:b[k]-a[k])[0];
    const band=r=>r.vol==null?['–','']:r.vol<8?['Low','pos']:r.vol<18?['Moderate','']:r.vol<28?['High','neg']:['Very high','neg'];
    const tile=(k,v,s)=>`<div class="stat"><div class="k">${k}</div><div class="sv">${v}</div>${s?`<div class="k">${s}</div>`:''}</div>`;
    const m1=best('tv'),m2=best('r1y'),m3=best('vol',1);
    const avg=a=>{const v=a.filter(x=>x!=null);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
    const a1=avg(base.map(r=>r.r1y));
    const cards=base.filter(r=>r.tv!=null&&(eg==='Debt & liquid'||r.g!=='Debt & liquid')).slice().sort((a,b)=>(b.tv||0)-(a.tv||0)).slice(0,4).map(r=>{const b=band(r);return `<div class="card" style="margin:0;padding:12px 14px"><div style="display:flex;justify-content:space-between;align-items:center"><a href="#/etf/${esc(r.s)}" style="color:inherit;text-decoration:none"><b>${esc(r.s)}</b></a><label class="mut" style="font-size:12px;cursor:pointer"><input type="checkbox" class="cmpb" data-s="${esc(r.s)}"${MFS.cmp.includes(r.s)?' checked':''}> Compare</label></div><div class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.n)}</div><div style="display:flex;justify-content:space-between;align-items:flex-end;margin:8px 0"><div><div style="font-size:20px;font-weight:600">₹${T.fmt(r.px,2)}</div><div>${mfPc(r.chg)}</div></div>${mfSpark(r.y,(r.r1m||0)>=0)}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;font-size:12px"><span class="mut">1Y return</span><span>${mfPc(r.r1y)}</span><span class="mut">3Y CAGR</span><span>${mfPc(r.r3y)}</span><span class="mut">Avg traded</span><span>${r.tv!=null?'₹'+T.fmt(r.tv,1)+' Cr':'–'}</span><span class="mut">Volatility</span><span>${r.vol!=null?T.fmt(r.vol,1)+'%':'–'}</span></div><div style="margin-top:8px"><span class="tag">${esc(b[0])}</span> <span class="mut" style="font-size:11px">${esc(r.ix||'')}</span></div></div>`}).join('');
    const tr=r=>{const b=band(r);return `<tr><td style="text-align:left"><b>${esc(r.s)}</b>${r.tv!=null&&r.tv<1?' <span class="tag" title="Average traded value below ₹1 crore a day: wide spreads and hard exits are likely">thin</span>':''}<div class="k">${esc(r.n)}</div></td><td style="text-align:left"><span class="tag">${esc(r.g)}</span><div class="k">${esc(r.ix||'')}</div></td><td class="num">₹${T.fmt(r.px,2)}</td><td class="num">${mfPc(r.chg)}</td><td class="num">${mfPc(r.r1m)}</td><td class="num">${mfPc(r.r1y)}</td><td class="num">${mfPc(r.r3y)}</td><td class="num">${r.vol!=null?T.fmt(r.vol,1)+'%':'–'}</td><td style="text-align:left">${esc(b[0])}</td>${hasA?`<td class="num">${aumE(r)!=null?T.fmt(aumE(r),0):'–'}</td>`:''}${hasT?`<td class="num">${terE(r)!=null?T.fmt(terE(r),2)+'%':'–'}</td>`:''}${hasE?`<td class="num">${teE(r)!=null?T.fmt(teE(r),2)+'%':'–'}</td>`:''}<td class="num">${r.tv!=null?'₹'+T.fmt(r.tv,2)+' Cr':'–'}</td><td>${mfSpark(r.y,(r.r1m||0)>=0)}</td></tr>`};
    const head='<thead><tr><th style="text-align:left">ETF</th><th style="text-align:left">Category / tracks</th><th class="num">Price</th><th class="num">Day</th><th class="num">1M</th><th class="num">1Y</th><th class="num">3Y CAGR</th><th class="num">Volatility</th><th style="text-align:left">Risk band</th>'+(hasA?'<th class="num">Fund size (₹ Cr)</th>':'')+(hasT?'<th class="num">Expense</th>':'')+(hasE?'<th class="num">Tracking error</th>':'')+'<th class="num">Avg traded / day</th><th>Last 120 days</th></tr></thead>';
    // compare panel
    const CS=MFS.cmp.map(s=>R.find(r=>r.s===s)),COL=['#2563eb','#dc2626','#16a34a'];
    let cmp='';
    if(CS.length){
      const W=520,H=190,pad=28,N=Math.min(...CS.map(r=>(r.y||[]).length));
      let lines='',lo=1e9,hi=-1e9;const S=CS.map(r=>{const y=(r.y||[]).slice(-N),b=y[0]||1;return y.map(v=>v/b*100)});
      S.forEach(a=>a.forEach(v=>{lo=Math.min(lo,v);hi=Math.max(hi,v)}));
      if(N>1){S.forEach((a,i)=>{lines+=`<polyline fill="none" stroke="${COL[i]}" stroke-width="2" points="${a.map((v,j)=>(pad+j*(W-pad-6)/(N-1)).toFixed(1)+','+(H-18-(v-lo)/((hi-lo)||1)*(H-30)).toFixed(1)).join(' ')}"/>`});}
      const ax=`<text x="2" y="14" font-size="10" fill="currentColor" opacity=".6">${T.fmt(hi,0)}</text><text x="2" y="${H-18}" font-size="10" fill="currentColor" opacity=".6">${T.fmt(lo,0)}</text><text x="${pad}" y="${H-4}" font-size="10" fill="currentColor" opacity=".6">${N} trading days ago</text><text x="${W-30}" y="${H-4}" font-size="10" fill="currentColor" opacity=".6">Today</text>`;
      const M=[['Price',r=>'₹'+T.fmt(r.px,2)],['Day',r=>mfPc(r.chg)],['1M',r=>mfPc(r.r1m)],['6M',r=>mfPc(r.r6m)],['1Y',r=>mfPc(r.r1y)],['3Y CAGR',r=>mfPc(r.r3y)],['Volatility',r=>r.vol!=null?T.fmt(r.vol,1)+'%':'–'],['Risk band',r=>band(r)[0]],['Avg traded / day',r=>r.tv!=null?'₹'+T.fmt(r.tv,2)+' Cr':'–'],['Tracks',r=>esc(r.ix||'')]];
      cmp=`<div class="card"><h3>Compare ETFs <span class="tag">${CS.length}</span> <button class="btn" id="cclr" style="float:right;font-size:12px">Clear</button></h3><div style="display:grid;grid-template-columns:minmax(280px,1fr) minmax(280px,1fr);gap:16px"><div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Rebased price comparison">${ax}${lines}</svg><div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px">${CS.map((r,i)=>`<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${COL[i]}"></span> ${esc(r.s)}</span>`).join('')}</div><div class="mut" style="font-size:11px">Prices rebased to 100 at the start of the window.</div></div><div class="scroll"><table class="peer"><thead><tr><th>Metric</th>${CS.map(r=>`<th class="num">${esc(r.s)}</th>`).join('')}</tr></thead><tbody>${M.map(m=>`<tr><td class="mut">${m[0]}</td>${CS.map(r=>`<td class="num">${m[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></div>`;
    }else cmp='<div class="card" style="padding:10px 16px"><p class="mut" style="margin:0;font-size:13px">Tick "Compare" on up to 3 ETFs to see them side by side.</p></div>';
    // by-index view
    const byIx={};base.forEach(r=>(byIx[r.g+'|'+r.ix]=byIx[r.g+'|'+r.ix]||[]).push(r));
    const keys=Object.keys(byIx).sort((a,b)=>GR.indexOf(a.split('|')[0])-GR.indexOf(b.split('|')[0])||byIx[b].length-byIx[a].length);
    const sections=keys.map(k=>{const L=byIx[k],g=k.split('|')[0],ix=k.split('|')[1];
      return `<div class="card"><h3>${esc(ix)} <span class="tag">${L.length} ETF${L.length>1?'s':''}</span>${eg==='All'?` <span class="mut" style="font-weight:400;font-size:12px">${esc(g)}</span>`:''}</h3><div class="scroll"><table class="peer">${head}<tbody>${L.slice().sort((a,b)=>(b.tv||0)-(a.tv||0)).map(tr).join('')}</tbody></table></div></div>`}).join('');
    const body=EV==='ix'?(sections||'<div class="card"><p class="mut" style="margin:0">No ETF matches.</p></div>'):`<div class="card"><h3>ETF list <span class="tag">${base.length}</span></h3><div class="scroll"><table class="peer">${head}<tbody>${base.slice(0,LIM).map(tr).join('')||'<tr><td colspan="14" class="mut">No ETF matches.</td></tr>'}</tbody></table></div>${base.length>LIM?`<div style="text-align:center;margin-top:10px"><button class="btn" id="emore">Show more (${base.length-LIM} left)</button></div>`:''}</div>`;
    view.innerHTML=tabs+`<div class="card"><h3>ETFs <span class="tag">${base.length}</span></h3>
      <div class="chips" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">${['All',...GR].map(g=>`<button class="btn egb${g===eg?' on':''}" data-g="${esc(g)}">${esc(g)} <span class="mut">${g==='All'?R.length:R.filter(r=>r.g===g).length}</span></button>`).join('')}</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><input id="eq" placeholder="Search name, symbol or index" value="${esc(MFS.eq||'')}" style="min-width:260px"><select id="es">${Object.entries(SORT).map(([k,v])=>`<option value="${k}"${k===SO?' selected':''}>Sort: ${v[0]}</option>`).join('')}</select></div></div>
      ${body}
      <div class="card" style="padding:10px 16px"><p class="mut" style="font-size:12px;margin:0">Risk band comes from annualised one-year volatility: Low under 8%, Moderate 8–18%, High 18–28%, Very high above. Average traded value is over three months; "thin" means under ₹1 crore a day, so expect wide spreads. ETFs tracking the same index hold nearly the same assets, so cost and liquidity matter most. Expense ratio and tracking error come from AMFI (monthly); fund size is AMFI's quarterly average. Grouping is by name and can be off.</p>${src(E.at,'Source: NSE list, AMFI scheme names and Yahoo Finance prices.').replace('<p class="mut" style="font-size:12px;margin:10px 0 0">','<p class="mut" style="font-size:12px;margin:6px 0 0">')}</div>`;
    wire();
    view.querySelectorAll('.egb').forEach(b=>b.onclick=()=>{MFS.eg=b.dataset.g;MFS.en=40;mfPage()});
    view.querySelectorAll('.evb').forEach(b=>b.onclick=()=>{MFS.ev=b.dataset.v;mfPage()});
    view.querySelectorAll('.cmpb').forEach(c=>c.onchange=()=>{const s=c.dataset.s;let a=MFS.cmp.filter(x=>x!==s);if(c.checked){if(a.length>=3){c.checked=false;return}a.push(s)}MFS.cmp=a;mfPage()});
    const cc=document.getElementById('cclr');if(cc)cc.onclick=()=>{MFS.cmp=[];mfPage()};
    const em=document.getElementById('emore');if(em)em.onclick=()=>{MFS.en=LIM+60;mfPage()};
    const es=document.getElementById('es');es.onchange=()=>{MFS.es=es.value;mfPage()};
    let t;const e=document.getElementById('eq');e.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{MFS.eq=e.value;MFS.en=40;const p=e.selectionStart;mfPage().then(()=>{const n=document.getElementById('eq');n&&(n.focus(),n.setSelectionRange(p,p))})},250)};
    return;
  }
  const IX=await get('data/mf/index.json','json');
  if(!IX||!IX.rows||!IX.rows.length){view.innerHTML=tabs+'<div class="card"><p class="mut" style="margin:0">Mutual fund data has not been loaded yet. It updates every night after AMFI publishes NAVs.</p></div>';wire();return}
  const X=await get('data/mf/extra.json','json'),nz=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const TER=r=>{const t=X&&X.ter&&X.ter[nz(r.n)];return t?t[r.p]:null},AUM=r=>{const v=X&&X.aumc&&X.aumc[r.c];return v?v/100:null}; // AMFI reports fund size in ₹ lakh; shown in ₹ crore
  const GK=r=>/index fund|etf|fund of fund/i.test(r.k)?'Index':/^Equity/i.test(r.k)?'Equity':/^Debt/i.test(r.k)?'Debt':/^Hybrid/i.test(r.k)?'Hybrid':/^Solution/i.test(r.k)?'Solution oriented':'Others';
  const mean=a=>{a=a.filter(v=>v!=null&&isFinite(v));return a.length?a.reduce((s,v)=>s+v,0)/a.length:null};
  const catName=k=>k.replace(/^.*? - /,'');
  const P=IX.rows.filter(r=>r.p===MFS.plan&&!r.x);
  const GRP=['Equity','Debt','Hybrid','Solution oriented','Index','Others'].filter(g=>P.some(r=>GK(r)===g));
  const gsel=MFS.g||'All',q=MFS.q.toUpperCase(),TP=MFS.tp||'Equity',CP=MFS.cp||'y3';
  const inG=r=>gsel==='All'||GK(r)===gsel;
  const SORTS={y3:['3Y CAGR',(a,b)=>(b.y3??-1e9)-(a.y3??-1e9)],y1:['1Y return',(a,b)=>(b.y1??-1e9)-(a.y1??-1e9)],y5:['5Y CAGR',(a,b)=>(b.y5??-1e9)-(a.y5??-1e9)],y7:['7Y CAGR',(a,b)=>(b.y7??-1e9)-(a.y7??-1e9)],y10:['10Y CAGR',(a,b)=>(b.y10??-1e9)-(a.y10??-1e9)],r6:['6M return',(a,b)=>(b.r6??-1e9)-(a.r6??-1e9)],r3:['3M return',(a,b)=>(b.r3??-1e9)-(a.r3??-1e9)],r1:['1M return',(a,b)=>(b.r1??-1e9)-(a.r1??-1e9)],w1:['1W return',(a,b)=>(b.w1??-1e9)-(a.w1??-1e9)],y2:['2Y CAGR',(a,b)=>(b.y2??-1e9)-(a.y2??-1e9)],y4:['4Y CAGR',(a,b)=>(b.y4??-1e9)-(a.y4??-1e9)],vol:['Lowest volatility',(a,b)=>(a.vol??1e9)-(b.vol??1e9)],dd:['Smallest drawdown',(a,b)=>(b.dd??-1e9)-(a.dd??-1e9)],ter:['Lowest expense ratio',(a,b)=>(TER(a)??1e9)-(TER(b)??1e9)],aum:['Largest fund size',(a,b)=>(AUM(b)??-1)-(AUM(a)??-1)],n:['Name',(a,b)=>a.n.localeCompare(b.n)]};
  if(!SORTS[MFS.sort])MFS.sort='y3';
  const SO=Object.fromEntries(Object.entries(SORTS).filter(([k])=>(k!=='ter'||X)&&(k!=='aum'||(X&&X.aumc&&Object.keys(X.aumc).length))));
  // categories in the chosen group
  const byCat={};P.filter(inG).forEach(r=>(byCat[r.k]=byCat[r.k]||[]).push(r));
  const CATS=Object.entries(byCat).map(([k,L])=>({k,n:L.length,y1:mean(L.map(r=>r.y1)),y3:mean(L.map(r=>r.y3)),y5:mean(L.map(r=>r.y5)),aum:L.reduce((s,r)=>s+(AUM(r)||0),0)}));
  const CC=MFS.cc||0,catCards=CATS.slice().sort((a,b)=>b.n-a.n).slice(0,CC?200:16).map(c=>`<button class="card mfcat${MFS.cat===c.k?' on':''}" data-k="${esc(c.k)}" style="margin:0;padding:10px 12px;text-align:left;cursor:pointer;width:100%"><b style="font-size:13px">${esc(catName(c.k))}</b><div class="k">${c.n} fund${c.n>1?'s':''} · ${esc(c.k.split(' - ')[0].replace(/ Schemes?$/i,''))}</div><div style="font-size:12px;margin-top:4px"><span class="mut">3Y avg </span>${mfPc(c.y3)}</div></button>`).join('');
  // top performers
  const topL=P.filter(r=>GK(r)===TP&&r.y3!=null).sort(SORTS.y3[1]).slice(0,5);
  const top=topL.map((r,i)=>`<tr class="row" onclick="location.hash='#/mf/${r.c}'"><td>${i+1}</td><td style="text-align:left"><b>${esc(r.n)}</b><div class="k">${esc(r.a.replace(/ Mutual Fund$/i,''))}</div></td><td style="text-align:left"><span class="tag">${esc(catName(r.k))}</span></td>${X&&X.aumc?`<td class="num">${AUM(r)!=null?T.fmt(AUM(r),0):'–'}</td>`:''}<td class="num">${mfPc(r.y3)}</td></tr>`).join('');
  // category performance bars
  const CG=MFS.cg||'Equity',CGR={};P.filter(r=>GK(r)===CG).forEach(r=>(CGR[r.k]=CGR[r.k]||[]).push(r));
  const CPALL=Object.entries(CGR).map(([k,L])=>({k,n:L.length,y1:mean(L.map(r=>r.y1)),y2:mean(L.map(r=>r.y2)),y3:mean(L.map(r=>r.y3)),y4:mean(L.map(r=>r.y4)),y5:mean(L.map(r=>r.y5)),y7:mean(L.map(r=>r.y7)),y10:mean(L.map(r=>r.y10))})).filter(c=>c[CP]!=null&&c.n>=3).sort((a,b)=>b[CP]-a[CP]);
  const CPL=MFS.cpa?CPALL:CPALL.slice(0,10),cmax=Math.max(1,...CPALL.map(c=>Math.abs(c[CP])));
  const bars=CPL.map(c=>`<div style="display:grid;grid-template-columns:minmax(120px,190px) 1fr 62px;gap:8px;align-items:center;font-size:12px;margin:6px 0"><span style="line-height:1.2" title="${esc(catName(c.k))}">${esc(catName(c.k).replace(/ Fund$/,''))} <span class="mut">(${c.n})</span></span><span style="background:var(--line,#e5e7eb);border-radius:4px;height:12px;display:block"><span style="display:block;height:12px;border-radius:4px;background:${c[CP]>=0?'var(--brand)':'#dc2626'};width:${Math.max(2,Math.abs(c[CP])/cmax*100).toFixed(0)}%"></span></span><span class="num ${cls(c[CP])}">${c[CP]>0?'+':''}${T.fmt(c[CP],1)}%</span></div>`).join('')+(CPALL.length>10?`<p style="margin:8px 0 0"><button class="btn" id="cpmore" style="padding:3px 10px;font-size:12px">${MFS.cpa?'Show top 10':'Show all '+CPALL.length}</button></p>`:'');
  // AUM donut (only when fund-size data exists)
  let donut='';
  if(X&&X.aumc&&Object.keys(X.aumc).length){
    const sums={};P.forEach(r=>{const a=(X.aumc_plan?(X.aumc_plan[r.c]||0)/100:AUM(r));if(a)sums[catName(r.k)]=(sums[catName(r.k)]||0)+a});
    const L=Object.entries(sums).sort((a,b)=>b[1]-a[1]),tot=L.reduce((s,x)=>s+x[1],0),top7=L.slice(0,7),rest=tot-top7.reduce((s,x)=>s+x[1],0),COL=['#0f766e','#2563eb','#d97706','#7c3aed','#db2777','#16a34a','#0891b2','#94a3b8'];
    const parts=rest>0?[...top7,['Others',rest]]:top7;let acc=0;
    const arcs=parts.map((p,i)=>{const f=p[1]/tot,a0=acc*2*Math.PI,a1=(acc+f)*2*Math.PI;acc+=f;const R=52,r0=34,pt=(a,r)=>[60+r*Math.sin(a),60-r*Math.cos(a)],big=f>.5?1:0,[x0,y0]=pt(a0,R),[x1,y1]=pt(a1,R),[x2,y2]=pt(a1,r0),[x3,y3]=pt(a0,r0);return `<path d="M${x0},${y0} A${R},${R} 0 ${big} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${big} 0 ${x3},${y3}Z" fill="${COL[i]}"/>`}).join('');
    donut=`<div class="card" style="margin:0"><h3>Fund size by category</h3><div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><svg viewBox="0 0 120 120" width="150" height="150" role="img" aria-label="Fund size by category">${arcs}<text x="60" y="58" text-anchor="middle" font-size="7.5" fill="currentColor">₹${T.fmt(tot/100000,1)} lakh Cr</text><text x="60" y="70" text-anchor="middle" font-size="7" fill="currentColor" opacity=".6">growth plans</text></svg><div style="font-size:12px">${parts.map((p,i)=>`<div><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${COL[i]}"></span> ${esc(p[0].replace(/ Fund$/,''))} <span class="mut">${(p[1]/tot*100).toFixed(1)}%</span></div>`).join('')}</div></div></div>`;
  }
  // universe table
  const cats=CATS.slice().sort((a,b)=>a.k.localeCompare(b.k));
  const rows=P.filter(r=>inG(r)&&(!MFS.cat||r.k===MFS.cat)&&(!q||r.n.toUpperCase().includes(q)||r.a.toUpperCase().includes(q)));
  // clicking a column heading sorts the whole list (not just the rows on screen): first click highest, second click lowest
  const HG={n:r=>r.n.toLowerCase(),k:r=>catName(r.k).toLowerCase(),aum:r=>AUM(r),ter:r=>TER(r),nav:r=>r.nav,w1:r=>r.w1,r1:r=>r.r1,r3:r=>r.r3,r6:r=>r.r6,y1:r=>r.y1,y2:r=>r.y2,y3:r=>r.y3,y4:r=>r.y4,y5:r=>r.y5,y7:r=>r.y7,y10:r=>r.y10,vol:r=>r.vol,dd:r=>r.dd,rk:r=>r.y3r?r.y3r/(r.y3n||1):null};
  if(MFS.hk&&HG[MFS.hk]){const g=HG[MFS.hk],d=MFS.hd||-1;rows.sort((a,b)=>{const x=g(a),y=g(b);if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return -1;return d*(typeof x==='string'?x.localeCompare(y):x-y)})}
  else rows.sort((SO[MFS.sort]||SO.y3)[1]);
  const MH=(k,l,left)=>`<th class="${left?'':'num '}sortable" data-hk="${k}"${left?' style="text-align:left"':''}${MFS.hk===k?` data-ts="${(MFS.hd||-1)<0?'desc':'asc'}"`:''} title="Click to sort: highest first, click again for lowest">${l}</th>`;
  const hasAum=!!(X&&X.aumc&&Object.keys(X.aumc).length),hasTer=!!(X&&X.ter&&Object.keys(X.ter).length);
  const avgTer=hasTer?mean(P.filter(inG).map(TER)):null,AUMS=r=>{const v=X&&X.aumc_plan&&X.aumc_plan[r.c];return v?v/100:(X&&X.aumc_plan?0:AUM(r))},aumTot=hasAum?P.filter(inG).reduce((s,r)=>s+(AUMS(r)||0),0):null;
  const tile=(k,v,s)=>`<div class="stat"><div class="k">${k}</div><div class="sv">${v}</div>${s?`<div class="k">${s}</div>`:''}</div>`;
  view.innerHTML=tabs+`<div class="card"><h3>Mutual funds <span class="tag">${MFS.plan==='D'?'Direct':'Regular'} growth plans</span></h3>
   <div class="stats">${tile('Funds',P.filter(inG).length.toLocaleString('en-IN'))}${hasAum?tile('Total fund size ('+(MFS.plan==='R'?'Regular':'Direct')+' plans)','₹'+T.fmt(aumTot/100000,1)+' lakh Cr','this plan type only, as reported by AMFI'):''}${tile('Average 1Y return',mfPc(mean(P.filter(inG).map(r=>r.y1))),'across funds shown')}${tile('Average 3Y CAGR',mfPc(mean(P.filter(inG).map(r=>r.y3))))}${hasTer?tile('Average expense ratio',avgTer!=null?T.fmt(avgTer,2)+'%':'–'):''}${tile('Fund houses',new Set(P.filter(inG).map(r=>r.a)).size)}</div>
   <div class="chips" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${['All',...GRP].map(g=>`<button class="btn mfg${g===gsel?' on':''}" data-g="${esc(g)}">${esc(g)} <span class="mut">${g==='All'?P.length:P.filter(r=>GK(r)===g).length}</span></button>`).join('')}<span style="margin-left:auto"><select id="mp"><option value="D"${MFS.plan==='D'?' selected':''}>Direct plans</option><option value="R"${MFS.plan==='R'?' selected':''}>Regular plans</option></select></span></div></div>
   <div class="card"><h3>Explore by category <span class="tag">${CATS.length}</span></h3><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px">${catCards||'<span class="mut">No categories.</span>'}</div>${CATS.length>16?`<p style="margin:10px 0 0"><button class="btn" id="ccmore">${CC?'Show fewer':'Show all '+CATS.length+' categories'}</button></p>`:''}</div>
   <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;margin-bottom:14px">
    <div class="card" style="margin:0"><h3>Top performing funds <span class="mut" style="font-weight:400;font-size:12px">3Y CAGR</span></h3><div style="display:flex;gap:6px;margin-bottom:8px">${['Equity','Debt','Hybrid'].map(t=>`<button class="btn mft${t===TP?' on':''}" data-t="${t}" style="padding:3px 10px;font-size:12px">${t}</button>`).join('')}</div><div class="scroll"><table class="peer"><thead><tr><th>#</th><th style="text-align:left">Fund</th><th style="text-align:left">Category</th>${hasAum?'<th class="num">Size (₹ Cr)</th>':''}<th class="num">3Y</th></tr></thead><tbody>${top||'<tr><td colspan="5" class="mut">Not enough history.</td></tr>'}</tbody></table></div></div>
    <div class="card" style="margin:0"><h3>Category performance <span class="mut" style="font-weight:400;font-size:12px">average of funds, categories with 3+ funds</span></h3><div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap">${GRP.map(g=>`<button class="btn mfcg${g===CG?' on':''}" data-g="${esc(g)}" style="padding:3px 10px;font-size:12px">${esc(g)}</button>`).join('')}</div><div style="display:flex;gap:6px;margin-bottom:8px">${[['y1','1Y'],['y2','2Y'],['y3','3Y'],['y4','4Y'],['y5','5Y'],['y7','7Y'],['y10','10Y']].map(([k,l])=>`<button class="btn mfc${k===CP?' on':''}" data-c="${k}" style="padding:3px 10px;font-size:12px">${l}</button>`).join('')}</div>${bars||'<span class="mut">Not enough funds.</span>'}</div>
    ${donut}
   </div>
   <div class="card"><h3>Mutual fund universe <span class="tag">${rows.length.toLocaleString('en-IN')}</span></h3>
   <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px"><input id="mq" placeholder="Search fund or fund house" value="${esc(MFS.q)}" style="min-width:260px">
   <select id="mc"><option value="">All categories</option>${cats.map(c=>`<option value="${esc(c.k)}"${c.k===MFS.cat?' selected':''}>${esc(catName(c.k))} (${c.n})</option>`).join('')}</select>
   <select id="ms">${Object.entries(SO).map(([k,v])=>`<option value="${k}"${k===MFS.sort?' selected':''}>Sort: ${v[0]}</option>`).join('')}</select></div>
   <div class="scroll"><table class="peer mfu"><thead><tr>${MH('n','Fund',1)}${MH('k','Category',1)}${hasAum?MH('aum','Size (₹ Cr)'):''}${hasTer?MH('ter','Expense'):''}${MH('nav','NAV')}${MH('w1','1W')}${MH('r1','1M')}${MH('r3','3M')}${MH('r6','6M')}${MH('y1','1Y')}${MH('y2','2Y CAGR')}${MH('y3','3Y CAGR')}${MH('y4','4Y CAGR')}${MH('y5','5Y CAGR')}${MH('y7','7Y CAGR')}${MH('y10','10Y CAGR')}${MH('vol','Volatility')}${MH('dd','Max drawdown')}${MH('rk','3Y rank')}</tr></thead><tbody>${rows.slice(0,MFS.n).map(r=>`<tr class="row" onclick="location.hash='#/mf/${r.c}'"><td style="text-align:left"><b>${esc(r.n.replace(/ - (Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,''))}</b><div class="k">${esc(r.a.replace(/ Mutual Fund$/i,''))}</div></td><td style="text-align:left"><span class="tag">${esc(catName(r.k))}</span></td>${hasAum?`<td class="num">${AUM(r)!=null?T.fmt(AUM(r),0):'–'}</td>`:''}${hasTer?`<td class="num">${TER(r)!=null?T.fmt(TER(r),2)+'%':'–'}</td>`:''}<td class="num">₹${T.fmt(r.nav,2)}</td>${['w1','r1','r3','r6','y1','y2','y3','y4','y5','y7','y10'].map(k=>`<td class="num">${mfPc(r[k])}</td>`).join('')}<td class="num">${r.vol!=null?T.fmt(r.vol,1)+'%':'–'}</td><td class="num">${r.dd!=null?T.fmt(r.dd,1)+'%':'–'}</td><td class="num">${r.y3r?r.y3r+' / '+r.y3n:'–'}</td></tr>`).join('')||'<tr><td colspan="22" class="mut">No fund matches.</td></tr>'}</tbody></table></div>
   ${rows.length>MFS.n?`<p style="margin:10px 0 0"><button class="btn" id="mmore">Show more (${rows.length-MFS.n} left)</button></p>`:''}
   <p class="mut" style="font-size:12px;margin:8px 0 0">Returns up to one year are absolute; 2Y to 10Y are annualised (CAGR). A dash means the fund is too new for that period. Volatility and drawdown use three years of weekly NAVs. Rank is within the same category and plan type. Only growth options of open-ended schemes are listed.${hasTer?' Expense ratio is the total expense ratio AMFI publishes for the plan shown; where AMFI has none, the direct plan figure comes from Groww.':''}</p>${src(IX.at,'Source: AMFI and mfapi.in.')}</div>
   <div class="card"><h3>SIP calculator</h3><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end"><label class="k">Monthly SIP (₹)<br><input id="sa" type="number" value="10000" min="500" step="500" style="width:130px"></label><label class="k">Years<br><input id="sy" type="number" value="10" min="1" max="40" style="width:80px"></label><label class="k">Expected return (% a year)<br><input id="sr" type="number" value="12" min="1" max="30" step="0.5" style="width:110px"></label></div><div class="stats" style="margin-top:12px"><div class="stat"><div class="k">Invested</div><div class="sv" id="si">–</div></div><div class="stat"><div class="k">Estimated gain</div><div class="sv" id="sg">–</div></div><div class="stat"><div class="k">Estimated value</div><div class="sv" id="sv">–</div></div></div><p class="mut" style="font-size:12px;margin:8px 0 0">Illustration only: assumes a constant return, which real funds do not deliver. Pick any fund to back-test a real SIP on its page.</p></div>`;
  wire();
  const set=(id,k)=>{const e=document.getElementById(id);e.onchange=()=>{MFS[k]=e.value;MFS.n=50;if(k==='plan')MFS.cat='';mfPage()}};set('mc','cat');set('mp','plan');set('ms','sort');
  {const ms=document.getElementById('ms');const o=ms.onchange;ms.onchange=()=>{MFS.hk=null;MFS.hd=-1;o()}}
  view.querySelectorAll('table.mfu th[data-hk]').forEach(th=>th.onclick=()=>{const k=th.dataset.hk;if(MFS.hk===k)MFS.hd=-(MFS.hd||-1);else{MFS.hk=k;MFS.hd=(k==='n'||k==='k'||k==='rk'||k==='ter'||k==='vol'||k==='dd')?(k==='dd'?-1:1):-1}MFS.n=50;mfPage()});
  view.querySelectorAll('.mfg').forEach(b=>b.onclick=()=>{MFS.g=b.dataset.g;MFS.cat='';MFS.n=50;mfPage()});
  view.querySelectorAll('.mft').forEach(b=>b.onclick=()=>{MFS.tp=b.dataset.t;mfPage()});
  view.querySelectorAll('.mfc').forEach(b=>b.onclick=()=>{MFS.cp=b.dataset.c;mfPage()});
  view.querySelectorAll('.mfcg').forEach(b=>b.onclick=()=>{MFS.cg=b.dataset.g;MFS.cpa=0;mfPage()});
  {const a=document.getElementById('cpmore');if(a)a.onclick=()=>{MFS.cpa=MFS.cpa?0:1;mfPage()}}
  {const a=document.getElementById('ccmore');if(a)a.onclick=()=>{MFS.cc=MFS.cc?0:1;mfPage()}}
  view.querySelectorAll('.mfcat').forEach(b=>b.onclick=()=>{MFS.cat=MFS.cat===b.dataset.k?'':b.dataset.k;MFS.n=50;mfPage().then(()=>{const e=document.getElementById('mq');e&&e.scrollIntoView({behavior:'smooth',block:'center'})})});
  const sip=()=>{const a=+document.getElementById('sa').value||0,y=+document.getElementById('sy').value||0,r=(+document.getElementById('sr').value||0)/1200,n=y*12,fv=r?a*((Math.pow(1+r,n)-1)/r)*(1+r):a*n,inv=a*n,cr=v=>'₹'+(v>=1e7?T.fmt(v/1e7,2)+' Cr':v>=1e5?T.fmt(v/1e5,2)+' lakh':T.fmt(v,0));document.getElementById('si').textContent=cr(inv);document.getElementById('sg').textContent=cr(fv-inv);document.getElementById('sv').textContent=cr(fv)};
  ['sa','sy','sr'].forEach(i=>document.getElementById(i).oninput=sip);sip();
  const mq=document.getElementById('mq');let t;mq.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{MFS.q=mq.value;MFS.n=50;const p=mq.selectionStart;mfPage().then(()=>{const n=document.getElementById('mq');n&&(n.focus(),n.setSelectionRange(p,p))})},250)};
  const mm=document.getElementById('mmore');if(mm)mm.onclick=()=>{MFS.n+=100;mfPage()};
}

// ---------- Mutual fund screener and compare ----------
const MSC={plan:'D',grp:'All',cat:'',house:'',q:'',f:{size:'',ter:'',y1:'',y2:'',y3:'',y4:'',y5:'',y7:'',y10:'',sh:'',vol:'',age:'',pe:'',og:'',top:false},sort:'y3',dir:-1,n:50,sel:[]};
const MSC_GK=r=>/index fund|etf|fund of fund/i.test(r.k)?'Index':/^Equity/i.test(r.k)?'Equity':/^Debt/i.test(r.k)?'Debt':/^Hybrid/i.test(r.k)?'Hybrid':/^Solution/i.test(r.k)?'Solution oriented':'Others';
const MSC_PRESETS=[
  ['Low-cost index funds',{grp:'Index',f:{ter:'0.3'}}],
  ['Large funds that beat peers',{grp:'Equity',f:{size:'5000',top:true,y3:'12'}}],
  ['Consistent compounders',{grp:'Equity',f:{y5:'15',sh:'1',age:'5'}}],
  ['Lower-risk equity',{grp:'Equity',f:{vol:'14',y3:'12'}}],
  ['Steady debt funds',{grp:'Debt',f:{vol:'3',y1:'6'}}]];
// MF universe: the internal fund list with its portfolio breakup (data/mf/universe.json), linked to our fund pages with live returns
async function universePage(){
  view.innerHTML='<div class="card"><p class="mut" style="margin:0">Loading the fund universe…</p></div>';
  const [U,IX]=await Promise.all([get('data/mf/universe.json','json').catch(()=>null),get('data/mf/index.json','json').catch(()=>null)]);
  if(!U||!U.groups){view.innerHTML='<div class="card"><h3 style="margin-top:0">Universe</h3><p class="mut">The universe file (<code>data/mf/universe.json</code>) is not uploaded yet.</p></div>';return}
  const by={};if(IX&&IX.rows)IX.rows.forEach(r=>{if(r.p==='D')by[r.c]=r});
  const f2=v=>v==null?'–':T.fmt(v,2),RP=[['1D','d1'],['1W','w1'],['1M','r1'],['3M','r3'],['6M','r6'],['1Y','y1'],['2Y','y2'],['3Y','y3'],['4Y','y4'],['5Y','y5'],['7Y','y7'],['10Y','y10']],NC=3+U.cols.length+RP.length,W=[7,14,11].concat(U.cols.map(c=>/gold/i.test(c)?4.6:/reit/i.test(c)?4.8:/equity/i.test(c)?3.6:3.3),RP.map(()=>3.5));
  const cg='<colgroup>'+W.map(w=>`<col style="width:${w}%">`).join('')+'</colgroup>',hd=`<thead><tr><th>Category</th><th>Scheme</th><th>Remarks</th>${U.cols.map(c=>`<th>${esc(c)}</th>`).join('')}${RP.map(x=>`<th>${x[0]}</th>`).join('')}</tr></thead>`;
  let total=0;
  const secs=U.groups.map((g,gi)=>{let body='',n=0;
    g.cats.forEach(c=>{c.funds.forEach((f,fi)=>{const r=f.c?by[f.c]:null;
        if(f.none){body+=`<tr><td class="mut" colspan="${NC}"><i>${esc(f.n)}</i></td></tr>`;return}
        n++;const nm=f.c?`<a class="link" href="#/mf/${esc(f.c)}">${esc(f.n)}</a>`:esc(f.n);
        body+=`<tr${fi===0?' class="ucs"':''}><td class="ucat">${fi===0?esc(c.cat||''):''}</td><td>${nm}</td><td class="urem">${esc(f.rem||'')}</td>${f.v.map(v=>`<td>${f2(v)}</td>`).join('')}${RP.map(x=>`<td>${r?mfPc(r[x[1]]):'–'}</td>`).join('')}</tr>`})});
    total+=n;
    const note=/refer note/i.test(g.asset)?(U.notes||[]).map((t,i)=>`<p class="mut" style="font-size:12px;margin:10px 0 0"><b>Note ${i+1}:</b> ${esc(t)}</p>`).join(''):'';
    return `<div class="card" style="margin-top:16px"><h3 style="margin-top:0">${esc(g.asset)}<span class="mut" style="font-weight:400;font-size:13px;margin-left:10px">${n?n+' scheme'+(n>1?'s':''):'no fund as of now'}</span></h3><div class="uwrap"><div class="uscr"><table class="unv" style="min-width:1920px">${cg}${hd}<tbody>${body}</tbody></table></div><div class="usb"><button class="ub uL" type="button" aria-label="Scroll left">&#9664;</button><div class="ubt"><div class="ubh"></div></div><button class="ub uR" type="button" aria-label="Scroll right">&#9654;</button></div></div>${note}</div>`}).join('');
  view.innerHTML=`<div class="card"><h3 style="margin-top:0;font-size:22px">Universe</h3><p class="mut" style="margin:6px 0 0">Internal use only.</p></div>${secs}`;
  // scroll bar line under each table: the left arrow shows only when there is more to the left, the right arrow only when there is more to the right
  const ws=[...document.querySelectorAll('.uwrap')],ups=[];
  ws.forEach(w=>{const sc=w.querySelector('.uscr'),bar=w.querySelector('.usb'),tr=w.querySelector('.ubt'),th=w.querySelector('.ubh'),L=w.querySelector('.uL'),R=w.querySelector('.uR');
    const upd=()=>{const over=sc.scrollWidth-sc.clientWidth;if(over<=2){bar.style.display='none';return}bar.style.display='';
      const tw=tr.clientWidth,tw2=Math.max(36,Math.round(tw*sc.clientWidth/sc.scrollWidth));th.style.width=tw2+'px';th.style.transform=`translateX(${Math.round(sc.scrollLeft/over*(tw-tw2))}px)`;
      L.style.visibility=sc.scrollLeft<=2?'hidden':'visible';R.style.visibility=sc.scrollLeft>=over-2?'hidden':'visible'};
    ups.push(upd);sc.addEventListener('scroll',upd,{passive:true});
    L.onclick=()=>sc.scrollBy({left:-Math.round(sc.clientWidth*.5),behavior:'smooth'});R.onclick=()=>sc.scrollBy({left:Math.round(sc.clientWidth*.5),behavior:'smooth'});
    tr.addEventListener('pointerdown',e=>{if(e.target===th){const x0=e.clientX,s0=sc.scrollLeft,k=(sc.scrollWidth-sc.clientWidth)/(tr.clientWidth-th.offsetWidth||1);
        const mv=ev=>{sc.scrollLeft=s0+(ev.clientX-x0)*k},up=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up)};window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);e.preventDefault()}
      else{const r=th.getBoundingClientRect();sc.scrollBy({left:(e.clientX<r.left?-1:1)*Math.round(sc.clientWidth*.8),behavior:'smooth'})}});
    upd()});
  const all=()=>ups.forEach(f=>f());if(window._unvRz)window.removeEventListener('resize',window._unvRz);window._unvRz=all;window.addEventListener('resize',all);setTimeout(all,300);
}
async function mfScreener(){
  view.innerHTML=SKEL;
  const [IX,X,RK0,INS]=await Promise.all([get('data/mf/index.json','json'),get('data/mf/extra.json','json'),get('data/mf/risk.json','json'),get('data/mf/ins.json','json')]);
  if(!IX){view.innerHTML='<div class="card"><p class="mut" style="margin:0">Mutual fund data has not been loaded yet.</p></div>';return}
  const nz=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,''),catName=k=>k.replace(/^.*? - /,'');
  const TER=r=>{const t=X&&X.ter&&X.ter[nz(r.n)];return t?t[r.p]:null},AUM=r=>{const v=X&&X.aumc&&X.aumc[r.c];return v?v/100:null},RK=r=>RK0&&RK0.rows&&RK0.rows[r.c];
  const agey=r=>r.inc?(Date.now()-new Date(r.inc))/(365.25*864e5):null;
  // valuation and flows are kept per fund under its direct plan; a regular plan shows the same figures
  const ck=x=>x.a+'|'+x.k+'|'+x.n.toLowerCase().replace(/\b(direct|regular|growth|option|plan|idcw)\b/g,'').replace(/[^a-z0-9]/g,''),DC=new Map(IX.rows.filter(x=>x.p==='D'&&!x.x).map(x=>[ck(x),x.c])),NI=r=>INS&&INS.rows&&INS.rows[r.p==='D'?r.c:DC.get(ck(r))]||{};
  const all=IX.rows.filter(r=>!r.x).map(r=>{const k=RK(r)||{},q=NI(r);return Object.assign({},r,{_pe:q.pe,_pb:q.pb,_f1:q.f1,_o1:q.o1,_g12:q.g12,_g:MSC_GK(r),_size:AUM(r),_ter:TER(r),_sh:k.sh!=null?k.sh:r.sh,_sd:k.sd!=null?k.sd:null,_age:agey(r)})});
  const num=v=>v===''||v==null||isNaN(+v)?null:+v;
  const apply=()=>{const F=MSC.f,q=MSC.q.trim().toLowerCase();
    return all.filter(r=>{if(r.p!==MSC.plan)return false;if(MSC.grp!=='All'&&r._g!==MSC.grp)return false;if(MSC.cat&&r.k!==MSC.cat)return false;if(MSC.house&&r.a!==MSC.house)return false;
      if(q&&!q.split(/\s+/).every(t=>(r.n+' '+r.a).toLowerCase().includes(t)))return false;
      const ge=(v,m)=>m==null||(v!=null&&v>=m),le=(v,m)=>m==null||(v!=null&&v<=m);
      return ge(r._size,num(F.size))&&le(r._ter,num(F.ter))&&ge(r.y1,num(F.y1))&&ge(r.y2,num(F.y2))&&ge(r.y4,num(F.y4))&&le(r._pe,num(F.pe))&&ge(r._o1,num(F.og))&&ge(r.y3,num(F.y3))&&ge(r.y5,num(F.y5))&&ge(r.y7,num(F.y7))&&ge(r.y10,num(F.y10))&&ge(r._sh,num(F.sh))&&le(r.vol,num(F.vol))&&ge(r._age,num(F.age))&&(!F.top||(r.y3r&&r.y3n&&r.y3r/r.y3n<=0.25))}).sort((a,b)=>{const k=MSC.sort,va=a[k],vb=b[k];if(va==null&&vb==null)return 0;if(va==null)return 1;if(vb==null)return -1;return typeof va==='string'?MSC.dir*-1*va.localeCompare(vb)*-1:MSC.dir*(vb-va)*-1})};
  const houses=[...new Set(all.map(r=>r.a))].sort(),inp=(k,l,ph)=>`<label class="mscf">${l}<input data-f="${k}" type="number" step="any" placeholder="${ph||''}" value="${esc(MSC.f[k])}"></label>`;
  const catsOf=()=>[...new Set(all.filter(r=>MSC.grp==='All'||r._g===MSC.grp).map(r=>r.k))].sort();
  const GROUPS=['All','Equity','Debt','Hybrid','Solution oriented','Index','Others'];
  view.innerHTML=`<div class="card"><h2 style="margin:0 0 4px">Fund screener</h2><p class="mut" style="margin:0 0 12px">Filter about ${T.fmt(all.filter(r=>r.p==='D').length,0)} mutual funds by size, cost, returns and risk. Leave a box empty to ignore it.</p>
   <div id="mscp" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><span class="mut" style="align-self:center;font-size:12px">Quick screens:</span>${MSC_PRESETS.map((p,i)=>`<button class="btn" data-p="${i}">${esc(p[0])}</button>`).join('')}</div>
   <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px"><select id="mscplan"><option value="D">Direct plans</option><option value="R">Regular plans</option></select><select id="mscgrp">${GROUPS.map(g=>`<option>${g}</option>`).join('')}</select><select id="msccat"></select><select id="mschouse"><option value="">All fund houses</option>${houses.map(h=>`<option value="${esc(h)}">${esc(h.replace(/ Mutual Fund$/i,''))}</option>`).join('')}</select><input id="mscq" placeholder="Search name or fund house" style="min-width:220px"></div>
   <div id="mscn" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">${inp('size','Min fund size (₹ Cr)','5000')}${inp('ter','Max expense ratio (%)','0.5')}${inp('y1','Min 1Y return (%)')}${inp('y2','Min 2Y CAGR (%)')}${inp('y3','Min 3Y CAGR (%)')}${inp('y4','Min 4Y CAGR (%)')}${inp('y5','Min 5Y CAGR (%)')}${inp('y7','Min 7Y CAGR (%)')}${inp('y10','Min 10Y CAGR (%)')}${inp('sh','Min Sharpe','1')}${inp('vol','Max volatility (%)','15')}${inp('age','Min age (years)','5')}${inp('pe','Max P/E of holdings','25')}${inp('og','Min organic growth, 1M (%)','1')}<label class="mscf" style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" id="msctop"> Top quartile by 3Y in its category</label><button class="btn" id="mscreset">Reset</button></div></div>
   <div id="mscbar"></div><div class="card" id="mscres"></div>
   <p class="mut" style="font-size:12px;margin:0">Returns, ranks and volatility are from AMFI NAV history. Fund size and expense ratio are from AMFI (direct plan expense ratios AMFI does not give come from Groww) and show a dash where neither has a figure. Sharpe uses a 6.5% risk-free rate. Past performance does not indicate future returns. Not investment advice.</p>`;
  const sync=()=>{$('#mscplan').value=MSC.plan;$('#mscgrp').value=MSC.grp;$('#msccat').innerHTML='<option value="">All categories</option>'+catsOf().map(k=>`<option value="${esc(k)}"${k===MSC.cat?' selected':''}>${esc(catName(k))}</option>`).join('');$('#mschouse').value=MSC.house;$('#mscq').value=MSC.q;$('#msctop').checked=!!MSC.f.top;view.querySelectorAll('#mscn input[data-f]').forEach(i=>i.value=MSC.f[i.dataset.f]||'')};
  const th=(k,l,left)=>`<th class="${left?'':'num'} srt" data-s="${k}" style="cursor:pointer;${left?'text-align:left':''}">${l}${MSC.sort===k?(MSC.dir<0?' ▼':' ▲'):''}</th>`;
  const bar=()=>{const n=MSC.sel.length;$('#mscbar').innerHTML=n?`<div class="card" style="position:sticky;top:8px;z-index:5;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><b>Compare ${n} of 4</b><span class="mut" style="flex:1;min-width:120px">${MSC.sel.map(c=>esc((all.find(r=>r.c===c)||{}).n||c).replace(/ - (Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,'')).join(' · ')}</span><button class="btn pri" id="mscgo"${n<2?' disabled':''}>Compare</button><button class="btn" id="mscclr">Clear</button></div>`:'';
    const g=$('#mscgo');if(g)g.onclick=()=>{location.hash='#/mfcompare/'+MSC.sel.join(',')};const c=$('#mscclr');if(c)c.onclick=()=>{MSC.sel=[];bar();draw()}};
  const draw=()=>{const R=apply(),box=$('#mscres');
    const rows=R.slice(0,MSC.n).map(r=>`<tr class="row"><td><input type="checkbox" class="mscs" data-c="${r.c}"${MSC.sel.includes(r.c)?' checked':''} aria-label="Compare"></td><td style="text-align:left" data-go="${r.c}"><b>${esc(r.n.replace(/ - (Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,''))}</b><div class="k">${esc(r.a.replace(/ Mutual Fund$/i,''))}</div></td><td style="text-align:left"><span class="tag">${esc(catName(r.k))}</span></td><td class="num">${r._size!=null?T.fmt(r._size,0):'–'}</td><td class="num">${r._ter!=null?T.fmt(r._ter,2)+'%':'–'}</td><td class="num">${mfPc(r.w1)}</td><td class="num">${mfPc(r.y1)}</td><td class="num">${mfPc(r.y2)}</td><td class="num">${mfPc(r.y3)}</td><td class="num">${mfPc(r.y4)}</td><td class="num">${mfPc(r.y5)}</td><td class="num">${mfPc(r.y7)}</td><td class="num">${mfPc(r.y10)}</td><td class="num">${r._pe!=null?T.fmt(r._pe,1):'–'}</td><td class="num">${r._pb!=null?T.fmt(r._pb,2):'–'}</td><td class="num">${r._f1!=null?`<span class="${cls(r._f1)}">${r._f1>0?'+':''}${T.fmt(r._f1,0)}</span>`:'–'}</td><td class="num">${mfPc(r._o1)}</td><td class="num">${r._sh!=null?T.fmt(r._sh,2):'–'}</td><td class="num">${r.vol!=null?T.fmt(r.vol,1)+'%':'–'}</td><td class="num">${r.dd!=null?T.fmt(r.dd,1)+'%':'–'}</td><td class="num">${r._age!=null?T.fmt(r._age,1)+'y':'–'}</td></tr>`).join('');
    box.innerHTML=`<h3 style="margin-top:0">${T.fmt(R.length,0)} funds match</h3><div style="overflow-x:auto"><table class="peer"><thead><tr><th></th>${th('n','Fund',1)}${th('k','Category',1)}${th('_size','Size (₹ Cr)')}${th('_ter','Expense')}${th('w1','1W')}${th('y1','1Y')}${th('y2','2Y CAGR')}${th('y3','3Y CAGR')}${th('y4','4Y CAGR')}${th('y5','5Y CAGR')}${th('y7','7Y CAGR')}${th('y10','10Y CAGR')}${th('_pe','P/E')}${th('_pb','P/B')}${th('_f1','Net flow 1M (₹ Cr)')}${th('_o1','Organic growth 1M')}${th('_sh','Sharpe')}${th('vol','Volatility')}${th('dd','Max drawdown')}${th('_age','Age')}</tr></thead><tbody>${rows||'<tr><td colspan="21" class="mut">No fund matches these filters. Loosen one of them.</td></tr>'}</tbody></table></div>${R.length>MSC.n?`<p style="text-align:center;margin:12px 0 0"><button class="btn" id="mscmore">Show 50 more</button></p>`:''}`;
    box.querySelectorAll('.srt').forEach(h=>h.onclick=()=>{const k=h.dataset.s;if(MSC.sort===k)MSC.dir*=-1;else{MSC.sort=k;MSC.dir=(k==='n'||k==='k'||k==='_ter'||k==='vol'||k==='_age')?1:-1}draw()});
    box.querySelectorAll('td[data-go]').forEach(td=>td.onclick=()=>location.hash='#/mf/'+td.dataset.go);
    box.querySelectorAll('.mscs').forEach(cb=>cb.onchange=()=>{const c=cb.dataset.c;if(cb.checked){if(MSC.sel.length>=4){cb.checked=false;return}MSC.sel.push(c)}else MSC.sel=MSC.sel.filter(x=>x!==c);bar()});
    const m=$('#mscmore');if(m)m.onclick=()=>{MSC.n+=50;draw()}};
  $('#mscplan').onchange=e=>{MSC.plan=e.target.value;MSC.sel=[];bar();draw()};
  $('#mscgrp').onchange=e=>{MSC.grp=e.target.value;MSC.cat='';sync();draw()};
  $('#msccat').onchange=e=>{MSC.cat=e.target.value;draw()};
  $('#mschouse').onchange=e=>{MSC.house=e.target.value;draw()};
  $('#mscq').oninput=e=>{MSC.q=e.target.value;MSC.n=50;draw()};
  view.querySelectorAll('#mscn input[data-f]').forEach(i=>i.oninput=()=>{MSC.f[i.dataset.f]=i.value;MSC.n=50;draw()});
  $('#msctop').onchange=e=>{MSC.f.top=e.target.checked;draw()};
  $('#mscreset').onclick=()=>{Object.assign(MSC,{grp:'All',cat:'',house:'',q:'',n:50,f:{size:'',ter:'',y1:'',y2:'',y3:'',y4:'',y5:'',y7:'',y10:'',sh:'',vol:'',age:'',pe:'',og:'',top:false}});sync();draw()};
  view.querySelectorAll('#mscp [data-p]').forEach(b=>b.onclick=()=>{const p=MSC_PRESETS[+b.dataset.p];Object.assign(MSC,{grp:p[1].grp||'All',cat:'',house:'',q:'',n:50,f:Object.assign({size:'',ter:'',y1:'',y3:'',y5:'',y7:'',y10:'',sh:'',vol:'',age:'',top:false},p[1].f)});sync();draw()});
  sync();bar();draw();
}
async function mfCompare(list){
  view.innerHTML=SKEL;
  const codes=(list||'').split(',').filter(x=>/^\d+$/.test(x)).slice(0,4);
  const [IX,X,RK0,INS]=await Promise.all([get('data/mf/index.json','json'),get('data/mf/extra.json','json'),get('data/mf/risk.json','json'),get('data/mf/ins.json','json')]);
  const R=IX?codes.map(c=>IX.rows.find(r=>r.c===c)).filter(Boolean):[];
  if(R.length<2){view.innerHTML='<div class="card"><h3 style="margin-top:0">Compare funds</h3><p class="mut">Pick at least two funds in the <a class="link" href="#/mfscreener">fund screener</a> and press Compare.</p></div>';return}
  const nz=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,''),catName=k=>k.replace(/^.*? - /,'');
  const ck=x=>x.a+'|'+x.k+'|'+x.n.toLowerCase().replace(/\b(direct|regular|growth|option|plan|idcw)\b/g,'').replace(/[^a-z0-9]/g,'');
  const dcode=r=>r.p==='D'?r.c:((IX.rows.find(x=>x.p==='D'&&!x.x&&ck(x)===ck(r))||{}).c||'x');
  const cache={},cat=async k=>{const cf=IX.cats.find(c=>c.k===k);if(!cf)return null;return cache[cf.f]||(cache[cf.f]=await get(`data/mf/${cf.f}.json`,'json'))};
  const [GS,CS]=await Promise.all([Promise.all(R.map(r=>get(`data/mf/g/${dcode(r)}.json`,'json'))),Promise.all(R.map(r=>cat(r.k)))]);
  const E0=Date.UTC(2000,0,1),SER=R.map((r,i)=>{const s=CS[i]&&CS[i].s.find(x=>x.c===r.c);if(!s)return [];const o=s.d.map((x,j)=>({t:E0+x*864e5,v:s.v[j]}));if(o.length&&Date.parse(r.d)>o[o.length-1].t)o.push({t:Date.parse(r.d),v:r.nav});return o});
  const COL=['#2563eb','#ea580c','#16a34a','#9333ea'],nm=r=>r.n.replace(/ - (Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,'')+(r.p==='D'?'':' (Regular)');
  const TER=r=>{const t=X&&X.ter&&X.ter[nz(r.n)];return t?t[r.p]:null},AUM=r=>{const v=X&&X.aumc&&X.aumc[r.c];return v?v/100:null},K=r=>(RK0&&RK0.rows&&RK0.rows[r.c])||{},N=r=>(INS&&INS.rows&&INS.rows[dcode(r)])||{};
  const pc=v=>v==null?'–':`<span class="${cls(v)}">${v>0?'+':''}${T.fmt(v,2)}%</span>`,n2=v=>v==null?'–':T.fmt(v,2);
  const ROWS=[['Fund house',r=>esc(r.a.replace(/ Mutual Fund$/i,''))],['Category',r=>esc(catName(r.k))],['Latest NAV',r=>'₹'+T.fmt(r.nav,2)],['Inception',(r,i)=>r.inc?esc(r.inc)+' ('+T.fmt((Date.now()-new Date(r.inc))/(365.25*864e5),1)+' y)':'–'],
   ['Fund size (₹ Cr)',r=>AUM(r)!=null?T.fmt(AUM(r),0):'–',r=>AUM(r),1],['Expense ratio',r=>TER(r)!=null?T.fmt(TER(r),2)+'%':'–',r=>TER(r),-1],
   ['Returns',null],['1 week',r=>pc(r.w1),r=>r.w1,1],['1 month',r=>pc(r.r1),r=>r.r1,1],['6 months',r=>pc(r.r6),r=>r.r6,1],['Year to date',r=>pc(r.ytd),r=>r.ytd,1],['1 year',r=>pc(r.y1),r=>r.y1,1],['2 years (CAGR)',r=>pc(r.y2),r=>r.y2,1],['3 years (CAGR)',r=>pc(r.y3),r=>r.y3,1],['4 years (CAGR)',r=>pc(r.y4),r=>r.y4,1],['5 years (CAGR)',r=>pc(r.y5),r=>r.y5,1],['7 years (CAGR)',r=>pc(r.y7),r=>r.y7,1],['10 years (CAGR)',r=>pc(r.y10),r=>r.y10,1],['3Y rank in category',r=>r.y3r?r.y3r+' of '+r.y3n:'–',r=>r.y3r?-r.y3r/r.y3n:null,1],
   ['Risk',null],['Volatility',r=>r.vol!=null?T.fmt(r.vol,1)+'%':'–',r=>r.vol,-1],['Max drawdown',r=>r.dd!=null?T.fmt(r.dd,1)+'%':'–',r=>r.dd,1],['Sharpe ratio',r=>n2(K(r).sh),r=>K(r).sh,1],['Sortino ratio',r=>n2(K(r).so),r=>K(r).so,1],['Beta',r=>n2(K(r).be),null],['Alpha (a year)',r=>K(r).al!=null?pc(K(r).al):'–',r=>K(r).al,1],['Upside capture',r=>K(r).uc!=null?T.fmt(K(r).uc,0)+'%':'–',r=>K(r).uc,1],['Downside capture',r=>K(r).dc!=null?T.fmt(K(r).dc,0)+'%':'–',r=>K(r).dc,-1],
   ...(INS&&INS.rows?[['Portfolio',null],['P/E of holdings',r=>N(r).pe!=null?T.fmt(N(r).pe,1):'–',null],['P/B of holdings',r=>n2(N(r).pb),null],['Dividend yield of holdings',r=>N(r).dy!=null?T.fmt(N(r).dy,2)+'%':'–',null],['Large / mid / small cap',r=>N(r).cap?N(r).cap.slice(0,3).map(v=>T.fmt(v,0)+'%').join(' / '):'–',null],['Shares held',r=>N(r).n!=null?T.fmt(N(r).n,0):'–',null],['Top 10 shares',r=>N(r).t10!=null?T.fmt(N(r).t10,1)+'%':'–',null],['Average maturity (debt)',r=>N(r).mat!=null?(N(r).mat<1?T.fmt(N(r).mat*365,0)+' days':T.fmt(N(r).mat,1)+' years'):'–',null],['Modified duration (debt)',r=>N(r).dur!=null?T.fmt(N(r).dur,2)+' years':'–',null],['Net flow, last month (₹ Cr)',r=>N(r).f1!=null?`<span class="${cls(N(r).f1)}">${N(r).f1>0?'+':''}${T.fmt(N(r).f1,0)}</span>`:'–',null],['Organic growth, last month',r=>pc(N(r).o1),null],['Growth in size, 1 year',r=>pc(N(r).g12),null],['Organic growth, 1 year',r=>pc(N(r).o12),null]]:[]),
   ['Other',null],['Fund manager(s)',(r,i)=>{const g=GS[i];return g&&g.mgr&&g.mgr.length?esc(g.mgr.map(x=>x.person_name).join(', ')):'–'}],['Exit load',(r,i)=>{const g=GS[i];return g&&g.m&&g.m.exit_load?esc(g.m.exit_load):'–'}],['Benchmark',(r,i)=>{const g=GS[i];return (g&&g.m&&g.m.benchmark)||K(r).bm?esc((g&&g.m&&g.m.benchmark)||K(r).bm):'–'}]];
  const best=(f,d)=>{const v=R.map(f);const ok=v.filter(x=>x!=null);if(ok.length<2)return -1;const b=d>0?Math.max(...ok):Math.min(...ok);return v.indexOf(b)};
  const tbl=`<table class="peer"><thead><tr><th style="text-align:left"></th>${R.map((r,i)=>`<th style="text-align:left;min-width:170px"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COL[i]};margin-right:6px"></span><a class="link" href="#/mf/${r.c}">${esc(nm(r))}</a></th>`).join('')}</tr></thead><tbody>${ROWS.map(([l,f,v,d])=>{if(!f)return `<tr><td colspan="${R.length+1}" style="text-align:left;font-weight:700;background:var(--bg)">${l}</td></tr>`;const b=v?best(v,d):-1;return `<tr><td style="text-align:left" class="mut">${l}</td>${R.map((r,i)=>`<td style="text-align:left${i===b?';font-weight:700':''}">${f(r,i)}</td>`).join('')}</tr>`}).join('')}</tbody></table>`;
  let rng='3Y';
  const chart=()=>{const yrs=parseInt(rng),last=Math.max(...SER.map(s=>s.length?s[s.length-1].t:0)),from=last-yrs*365.25*864e5;
    const start=Math.max(from,...SER.map(s=>s.length?s[0].t:Infinity));if(!isFinite(start)||start>=last)return '<p class="mut">Not enough common history for this period.</p>';
    const at=(s,t)=>{let b=null;for(const x of s){if(x.t<=t)b=x;else break}return b},N=120,ts=Array.from({length:N},(_,i)=>start+(last-start)*i/(N-1));
    const L=SER.map(s=>{const b0=at(s,start);if(!b0)return null;return ts.map(t=>{const p=at(s,t);return p?p.v/b0.v*100:null})});
    const vals=L.flat().filter(v=>v!=null);if(!vals.length)return '';let lo=Math.min(...vals),hi=Math.max(...vals);const pad=(hi-lo)*.08||1;lo-=pad;hi+=pad;
    const W=900,H=320,ML=46,MR=12,MT=10,MB=28,x=i=>ML+(W-ML-MR)*i/(N-1),y=v=>MT+(H-MT-MB)*(1-(v-lo)/(hi-lo));
    const grid=[0,1,2,3,4].map(k=>{const v=lo+(hi-lo)*k/4;return `<line x1="${ML}" x2="${W-MR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--b)"/><text x="${ML-6}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="var(--m)">${T.fmt(v,0)}</text>`}).join('');
    const xl=[0,.33,.66,1].map(f=>{const t=start+(last-start)*f;return `<text x="${x(f*(N-1))}" y="${H-8}" text-anchor="${f===0?'start':f===1?'end':'middle'}" font-size="11" fill="var(--m)">${new Date(t).toLocaleDateString('en-IN',{month:'short',year:'2-digit'})}</text>`}).join('');
    const lines=L.map((a,i)=>a?`<polyline fill="none" stroke="${COL[i]}" stroke-width="2" points="${a.map((v,j)=>v==null?'':x(j).toFixed(1)+','+y(v).toFixed(1)).filter(Boolean).join(' ')}"/>`:'').join('');
    const fin=L.map((a,i)=>a?`<span style="margin-right:14px"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COL[i]};margin-right:5px"></span>${esc(nm(R[i]))} <b>${T.fmt(a[a.length-1],0)}</b></span>`:'').join('');
    return `<div style="margin:6px 0 8px;font-size:13px">${fin}</div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Growth of 100 rupees">${grid}${xl}${lines}</svg><p class="mut" style="font-size:12px;margin:6px 0 0">Growth of ₹100 invested at the start of the period shared by all funds. ${new Date(start).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})} to ${new Date(last).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}.</p>`};
  view.innerHTML=`<div class="crumb"><a href="#/mfscreener">Fund screener</a> › Compare</div><div class="card"><h3 style="margin-top:0">Compare funds<span class="range" style="float:right" id="crng">${['1Y','2Y','3Y','4Y','5Y','7Y','10Y'].map(x=>`<button data-r="${x}" class="${x===rng?'on':''}">${x}</button>`).join('')}</span></h3><div id="cchart">${chart()}</div></div><div class="card"><div style="overflow-x:auto">${tbl}</div><p class="mut" style="font-size:12px;margin:10px 0 0">Bold marks the best value in a row where higher or lower is clearly better. Sources: AMFI, mfapi.in, and public fund pages for managers and exit load. Past performance does not indicate future returns. Not investment advice.</p></div>`;
  view.querySelectorAll('#crng button').forEach(b=>b.onclick=()=>{rng=b.dataset.r;view.querySelectorAll('#crng button').forEach(x=>x.classList.toggle('on',x===b));$('#cchart').innerHTML=chart()});
}

async function etfPage(sym,tab){
  tab=['overview','returns','risk','details'].includes(tab)?tab:'overview';
  view.innerHTML=SKEL;
  const [E,XE,SR]=await Promise.all([get('data/mf/etf.json','json'),get('data/mf/extra.json','json'),get(`data/mf/etf/${encodeURIComponent(sym)}.json`,'json')]);
  const R=E&&E.rows||[],r=R.find(x=>x.s===sym);
  if(!r){view.innerHTML=`<div class="card" style="max-width:720px"><h3 style="margin-top:0">${esc(sym)} not found</h3><p class="mut">It may not be an NSE-listed ETF in our list.</p><p><a class="link" href="#/etf">Back to ETFs</a></p></div>`;return}
  const nz=q=>(q||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const fd=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const tile=(k,v)=>`<div class="tile"><div class="k">${k}</div><div class="tv">${v}</div></div>`;
  const sub=t=>`<div class="k" style="font-size:11px;font-weight:400">${t}</div>`;
  const E0=Date.UTC(2000,0,1),H=SR&&SR.d?SR.d.map((x,i)=>({d:new Date(E0+x*864e5).toISOString().slice(0,10),c:SR.c[i],v:0})):[];const n=H.length;
  const last=H.length?H[n-1].d:r.d;
  const shiftM=m=>{const t=new Date(last+'T00:00:00Z');t.setUTCMonth(t.getUTCMonth()-m);return t.toISOString().slice(0,10)};
  const baseAt=d=>{let b=null;for(const x of H){if(x.d<=d)b=x;else break}return b&&(new Date(d)-new Date(b.d))<=10*864e5?b:null};
  const retFrom=(d,yrs)=>{const b=baseAt(d);if(!b||!n)return null;const t=H[n-1].c/b.c;return yrs&&yrs>1?(t**(1/yrs)-1)*100:(t-1)*100};
  const ytdBase=baseAt((+last.slice(0,4)-1)+'-12-31');
  const ytd=ytdBase&&n?(H[n-1].c/ytdBase.c-1)*100:null;
  const tr=(k,v,from)=>tile(k,(v==null?'–':`<span class="${cls(v)}">${(v>0?'+':'')+T.fmt(v,2)}%</span>`)+(v!=null&&from?sub(fd(from)+' → '+fd(last)):''));
  const retTiles=tr('1 month',r.r1m,shiftM(1))+tr('3 months',retFrom(shiftM(3)),shiftM(3))+tr('6 months',r.r6m,shiftM(6))+tr('Year to date',ytd,last.slice(0,4)+'-01-01')+tr('1 year',r.r1y,shiftM(12))+tr('2 years (CAGR)',retFrom(shiftM(24),2),shiftM(24))+tr('3 years (CAGR)',r.r3y,shiftM(36))+tr('4 years (CAGR)',retFrom(shiftM(48),4),shiftM(48))+tr('5 years (CAGR)',retFrom(shiftM(60),5),shiftM(60));
  const ter=XE&&XE.ter&&XE.ter[nz(r.n)],terV=ter?(ter.R!=null?ter.R:ter.D):null,aumV=XE&&XE.aumc&&r.c&&XE.aumc[r.c]?XE.aumc[r.c]/100:null,te=XE&&XE.te&&XE.te[nz(r.n)],teV=te?(te.R!=null?te.R:te.D):null;
  let dd=null;if(n>10){const cut=new Date(last+'T00:00:00Z');cut.setUTCFullYear(cut.getUTCFullYear()-3);let pk=0;dd=0;H.forEach(x=>{if(new Date(x.d+'T00:00:00Z')<cut)return;if(x.c>pk)pk=x.c;dd=Math.min(dd,(x.c/pk-1)*100)})}
  const yr=H.filter(x=>x.d>shiftM(12)),hi=yr.length?Math.max(...yr.map(x=>x.c)):null,lo=yr.length?Math.min(...yr.map(x=>x.c)):null;
  const band=r.vol==null?'–':r.vol<8?'Low':r.vol<18?'Moderate':r.vol<28?'High':'Very high';
  const liq=r.tv==null?'–':r.tv>=10?'High':r.tv>=1?'Moderate':'Thin';
  const peers=R.filter(x=>x.s!==r.s&&x.ix&&x.ix===r.ix).sort((a,b)=>(b.tv||0)-(a.tv||0)).slice(0,10);
  const terOf=x=>{const t=XE&&XE.ter&&XE.ter[nz(x.n)];return t?(t.R!=null?t.R:t.D):null};
  const keyCard=`<div class="card"><h3>Key facts</h3><div class="tiles">${tile('Expense ratio',terV!=null?T.fmt(terV,2)+'%':'–')}${tile('Fund size',aumV!=null?'₹'+T.fmt(aumV,0)+' Cr'+sub('average, '+esc((XE&&XE.aum_period)||'')):'–')}${tile('Tracking error',teV!=null?T.fmt(teV,2)+'%':'–')}${tile('Avg traded value',r.tv!=null?'₹'+T.fmt(r.tv,1)+' Cr'+sub('a day, last 3 months'):'–')}${tile('Liquidity',esc(liq)+(liq==='Thin'?sub('wide spreads likely'):''))}${tile('Tracks',esc(r.ix||r.u||'–'))}</div></div>`;
  const retCard=`<div class="card"><h3>Returns <span class="mut" style="font-weight:400;font-size:12px">to ${esc(fd(last))}</span></h3><div class="tiles">${retTiles}</div><p class="mut" style="font-size:11px;margin:8px 0 0">These are market-price returns on the NSE, not the ETF's NAV. Returns over one year are annualised.</p></div>`;
  const riskCard=`<div class="card"><h3>Risk <span class="mut" style="font-weight:400;font-size:12px">price based</span></h3><div class="tiles">${tile('Volatility',r.vol!=null?T.fmt(r.vol,1)+'%'+sub('1 year, '+esc(band)):'–')}${tile('Max drawdown',dd!=null?`<span class="neg">${T.fmt(dd,1)}%</span>`+sub('3 years'):'–')}${tile('52-week high',hi!=null?'₹'+T.fmt(hi,2)+(r.px?sub(T.fmt((r.px/hi-1)*100,1)+'% from high'):''):'–')}${tile('52-week low',lo!=null?'₹'+T.fmt(lo,2)+(r.px?sub('+'+T.fmt((r.px/lo-1)*100,1)+'% above low'):''):'–')}</div></div>`;
  const peerCard=peers.length?`<div class="card"><h3>Other ETFs on the same index <span class="mut" style="font-weight:400;font-size:12px">${esc(r.ix)}</span></h3><div class="scroll"><table class="peer"><thead><tr><th style="text-align:left">ETF</th><th class="num">Price</th><th class="num">1Y</th><th class="num">3Y CAGR</th><th class="num">Expense</th><th class="num">Avg traded</th></tr></thead><tbody>${[r].concat(peers).map(x=>`<tr class="row" onclick="location.hash='#/etf/${esc(x.s)}'"${x.s===r.s?' style="font-weight:600"':''}><td style="text-align:left"><b>${esc(x.s)}</b><div class="k">${esc(x.n)}</div></td><td class="num">₹${T.fmt(x.px,2)}</td><td class="num">${mfPc(x.r1y)}</td><td class="num">${mfPc(x.r3y)}</td><td class="num">${terOf(x)!=null?T.fmt(terOf(x),2)+'%':'–'}</td><td class="num">${x.tv!=null?'₹'+T.fmt(x.tv,1)+' Cr':'–'}</td></tr>`).join('')}</tbody></table></div></div>`:'';
  const navCard=`<div class="card"><h3 style="align-items:flex-start">Price history<span class="pctl"><span class="range" id="rng">${['1Y','2Y','3Y','4Y','5Y'].map(x=>`<button data-r="${x}">${x}</button>`).join('')}</span><div class="retline" id="retline"></div></span></h3>${n>5?'<canvas id="pc" style="height:360px;touch-action:pan-y"></canvas>':'<p class="mut">No price history saved yet. It appears after the next nightly update.</p>'}</div>`;
  const detCard=`<div class="card"><h3>ETF details</h3><div class="tiles">${tile('Symbol',esc(r.s)+sub('NSE'))}${tile('Group',esc(r.g||'–'))}${tile('Underlying',esc(r.ix||r.u||'–'))}${tile('Expense ratio',terV!=null?T.fmt(terV,2)+'%':'–')}${tile('Fund size',aumV!=null?'₹'+T.fmt(aumV,0)+' Cr':'–')}${tile('Tracking error',teV!=null?T.fmt(teV,2)+'%':'–')}${r.c?tile('AMFI scheme code',esc(r.c)):''}</div><p class="mut" style="font-size:12px;margin:10px 0 0">Expense ratio, fund size and tracking error are from AMFI and show a dash where AMFI's scheme name does not match the NSE name. Holdings and fund managers for ETFs are not loaded yet.</p></div>`;
  const TABS=[['overview','Overview'],['returns','Returns'],['risk','Risk'],['details','Details']];
  const tabbar=`<div class="tabs">${TABS.map(([k,l])=>`<a href="#/etf/${esc(sym)}/${k}" class="${k===tab?'on':''}">${l}</a>`).join('')}</div>`;
  const PANE={overview:`<div class="ov"><div>${navCard}</div><div>${retCard}${keyCard}</div></div>${peerCard}`,returns:`<div class="ov"><div>${retCard}</div><div>${navCard}</div></div>${peerCard}`,risk:`<div class="ov"><div>${riskCard}</div><div>${keyCard}</div></div>`,details:detCard};
  view.innerHTML=`<div class="crumb"><a href="#/etf">ETFs</a> › ${esc(r.s)}</div>
   <div class="card"><div class="sh"><div class="logo">ETF</div><div><h1>${esc(r.s)}</h1><div class="sub">${esc(r.n)}</div><span class="tag">${esc(r.g||'ETF')}</span>${r.ix?`<span class="tag">${esc(r.ix)}</span>`:''}${liq==='Thin'?'<span class="tag" title="Average traded value below ₹1 crore a day: wide spreads and hard exits are likely">thin trading</span>':''}</div></div>
    <div class="pricerow"><div><span class="bigp">₹${T.fmt(r.px,2)}</span>${r.chg!=null?`<span class="chg ${cls(r.chg)}">${r.chg>=0?'+':''}${T.fmt(r.chg,2)}%</span>`:''}<div class="k" style="margin-top:6px">NSE close as of ${esc(r.d)} · end-of-day price</div></div></div></div>
   ${tabbar}${PANE[tab]}
   <div class="card"><p class="mut" style="margin:0;font-size:12px">Source: NSE and Yahoo Finance prices, AMFI for expense ratio, fund size and tracking error, updated ${istTxt(E.at)}. Past performance does not indicate future returns. This is information, not investment advice.</p></div>`;
  if(n<6||!document.getElementById('pc'))return;
  const lastD=new Date(H[n-1].d+'T00:00:00'),ms=d=>new Date(d+'T00:00:00').getTime();
  const grid=(rows,N)=>{if(rows.length<=N)return rows;const t0=ms(rows[0].d),t1=ms(rows[rows.length-1].d),out=[];let j=0;for(let i=0;i<N;i++){const t=t0+(t1-t0)*i/(N-1);while(j<rows.length-1&&ms(rows[j+1].d)<=t)j++;out.push({d:i===N-1?rows[rows.length-1].d:rows[j].d,c:i===N-1?rows[rows.length-1].c:rows[j].c,v:0})}return out};
  let range='1Y';
  const drawP=()=>{const yrs={'1Y':1,'2Y':2,'3Y':3,'4Y':4,'5Y':5}[range],cut=new Date(lastD);cut.setFullYear(cut.getFullYear()-yrs);
    let rows=grid(H.filter(x=>new Date(x.d+'T00:00:00')>=cut),160);
    priceChart(document.getElementById('pc'),rows,{mode:'area',volume:false,smas:[]});
    const a0=rows[0],a1=H[n-1],ch=a1.c/a0.c-1,ya=(new Date(a1.d)-new Date(a0.d))/31557600000,short=new Date(H[0].d+'T00:00:00')>cut,cg=ya>1.05?` &nbsp;·&nbsp; CAGR <b class="${cls(ch)}">${T.pct(((a1.c/a0.c)**(1/ya)-1)*100)}</b>`:'';
    document.getElementById('retline').innerHTML=`<div class="r1"><span class="rb ${cls(ch)}">${T.pct(ch*100)}</span><span class="mut">${short?'since inception (shorter than '+range+')':range+' return'}</span>${cg}</div><div class="r2 mut">${esc(a0.d)} ₹${T.fmt(a0.c,2)} → ${esc(a1.d)} ₹${T.fmt(a1.c,2)}</div>`;
    document.querySelectorAll('#rng button').forEach(b=>b.classList.toggle('on',b.dataset.r===range))};
  document.querySelectorAll('#rng button').forEach(b=>b.onclick=()=>{range=b.dataset.r;drawP()});
  drawP();
}
async function mfScheme(code,tab,ocode){
  tab=['overview','returns','risk','portfolio','flows','news','others'].includes(tab)?tab:'overview';
  view.innerHTML=SKEL;
  const IX=await get('data/mf/index.json','json'),r=IX&&IX.rows.find(x=>x.c===code);
  if(!r){view.innerHTML=`<div class="card" style="max-width:720px"><h3 style="margin-top:0">Scheme ${esc(code)} not found</h3><p class="mut">It may be closed, or it is not an open-ended growth scheme.</p><p><a class="link" href="#/mf">Back to mutual funds</a></p></div>`;return}
  const cf=IX.cats.find(c=>c.k===r.k),CF=cf&&await get(`data/mf/${cf.f}.json`,'json'),S=CF&&CF.s.find(x=>x.c===code);
  const E0=Date.UTC(2000,0,1),H=(S&&S.d||[]).map((x,i)=>({d:new Date(E0+x*864e5).toISOString().slice(0,10),c:S.v[i],v:0}));if(H.length&&r.d>H[H.length-1].d)H.push({d:r.d,c:r.nav,v:0});const n=H.length;
  const chg=r.d1!=null?r.d1:n>1?(H[n-1].c/H[n-2].c-1)*100:null;
  const tile=(k,v)=>`<div class="tile"><div class="k">${k}</div><div class="tv">${v}</div></div>`;
  const tn=(k,v,u)=>tile(k,v==null?'–':`<span class="${u?'':cls(v)}">${u?T.fmt(v,1)+'%':(v>0?'+':'')+T.fmt(v,2)+'%'}</span>`);
  const nm=r.n.replace(/\s*-\s*(Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,'');
  const ck=x=>x.a+'|'+x.k+'|'+x.n.toLowerCase().replace(/\b(direct|regular|growth|option|plan|idcw)\b/g,'').replace(/[^a-z0-9]/g,'');
  const sib=IX.rows.find(x=>x.c!==r.c&&!x.x&&x.p!==r.p&&ck(x)===ck(r));
  const dcode=r.p==='D'?r.c:(sib&&sib.c)||'x';
  const [G,RO1,RK0,PEER]=await Promise.all([get(`data/mf/g/${dcode}.json`,'json'),get(`data/mf/roll/${r.c}.json`,'json'),get('data/mf/risk.json','json'),tab==='portfolio'?get('data/peers.json','json'):null]);
  const [INS,AF]=await Promise.all([tab==='portfolio'?get('data/mf/ins.json','json'):null,tab==='flows'?Promise.all([get('data/mf/aum.json','json'),loadFlows()]).then(q=>q[0]):null]);
  const RO=RO1||(dcode!==r.c?await get(`data/mf/roll/${dcode}.json`,'json'):null);     // each plan has its own rolling returns; the direct plan's only when this plan has none saved
  const K=RK0&&RK0.rows&&RK0.rows[r.c];
  const [NWF,NWG]=tab==='news'?await Promise.all([get(`data/mf/news/${dcode}.json`,'json'),get('data/mf/news/_general.json','json')]):[null,null];
  const X=await get('data/mf/extra.json','json'),nz=q=>(q||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const fd=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const shiftM=m=>{const t=new Date(r.d+'T00:00:00Z');t.setUTCMonth(t.getUTCMonth()-m);return t.toISOString().slice(0,10)};
  const ye=(+r.d.slice(0,4)-1)+'-12-31',yb=r.ytd!=null?{d:r.d.slice(0,4)+'-01-01'}:[...H].reverse().find(x=>x.d<=ye&&(new Date(ye)-new Date(x.d))<=14*864e5),ytd=r.ytd!=null?r.ytd:(yb?(r.nav/yb.c-1)*100:null);
  const tr=(k,v,from,u)=>tile(k,(v==null?'–':`<span class="${u?'':cls(v)}">${(v>0?'+':'')+T.fmt(v,2)}%</span>`)+(v!=null&&from?`<div class="k" style="font-size:11px;font-weight:400">${fd(from)} → ${fd(r.d)}</div>`:''));
  const wk1=(()=>{const t=new Date(r.d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()-7);return t.toISOString().slice(0,10)})();
  const cagrN=y=>{if(r['y'+y]!=null)return r['y'+y];const d=shiftM(12*y);let b=null;for(const x of H){if(x.d<=d)b=x;else break}const L=H.length?H[H.length-1].c:null;return b&&L&&(new Date(d)-new Date(b.d))<=35*864e5?((L/b.c)**(1/y)-1)*100:null};
  const ter=X&&X.ter&&X.ter[nz(r.n)],terV=ter?ter[r.p]:null,aumV=X&&X.aumc&&X.aumc[r.c]?X.aumc[r.c]/100:null,te=X&&X.te&&X.te[nz(r.n)],teV=te?te[r.p]:null;
  const band=r.vol==null?'–':r.vol<8?'Low':r.vol<18?'Moderate':r.vol<28?'High':'Very high';
  const CD=[[/overnight/i,'Invests in securities that mature in one day. Lowest interest-rate and credit risk among debt funds.'],[/liquid/i,'Invests in debt and money-market securities maturing within 91 days.'],[/ultra short to short/i,'Debt and money-market securities with portfolio Macaulay duration of 6 to 12 months. Called Low Duration before 2026.'],[/ultra short/i,'Debt securities so that the portfolio Macaulay duration is 3 to 6 months.'],[/low duration/i,'Debt securities with portfolio Macaulay duration of 6 to 12 months.'],[/money market/i,'Money-market instruments with maturity up to one year.'],[/short (duration|term)/i,'Debt securities with portfolio Macaulay duration of 1 to 3 years.'],[/medium to long/i,'Debt securities with portfolio Macaulay duration of 4 to 7 years.'],[/medium (duration|term)/i,'Debt securities with portfolio Macaulay duration of 3 to 4 years.'],[/long (duration|term)/i,'Debt securities with portfolio Macaulay duration above 7 years. Most sensitive to interest-rate moves.'],[/dynamic (bond|term)/i,'Debt funds that can move across all durations as the manager’s interest-rate view changes.'],[/corporate bond/i,'At least 80% in the highest-rated (AA+ and above) corporate bonds.'],[/credit risk/i,'At least 65% in corporate bonds rated AA and below. Higher yield, higher credit risk.'],[/banking and psu/i,'At least 80% in debt of banks, public sector undertakings and public financial institutions.'],[/gilt/i,'At least 80% in government securities. No credit risk but sensitive to interest rates.'],[/float/i,'At least 65% in floating-rate instruments.'],[/conservative hybrid/i,'10 to 25% in equity and 75 to 90% in debt.'],[/balanced hybrid/i,'40 to 60% in equity and the rest in debt, with no arbitrage allowed.'],[/aggressive hybrid/i,'65 to 80% in equity and 20 to 35% in debt.'],[/balanced advantage|dynamic asset/i,'Moves between equity and debt dynamically, based on market valuations or the manager’s view.'],[/multi asset/i,'Invests in at least three asset classes, with a minimum of 10% in each.'],[/arbitrage/i,'At least 65% in arbitrage opportunities between cash and derivatives markets. Equity taxation, low volatility.'],[/equity savings/i,'Mix of equity, arbitrage and debt, with at least 65% in equity including arbitrage.'],[/large & mid|large and mid/i,'At least 35% in large-cap and at least 35% in mid-cap stocks.'],[/large cap/i,'At least 80% in the 100 largest companies by market capitalisation.'],[/mid cap/i,'At least 65% in mid-cap companies (ranked 101 to 250 by market capitalisation).'],[/small cap/i,'At least 65% in small-cap companies (ranked 251 onwards by market capitalisation).'],[/multi cap/i,'At least 25% each in large, mid and small-cap stocks.'],[/flexi cap/i,'At least 65% in equity, across market capitalisations with no fixed split.'],[/focused/i,'At least 65% in equity, concentrated in a maximum of 30 stocks.'],[/value|contra/i,'At least 65% in equity, following a value or contrarian investment strategy.'],[/dividend yield/i,'At least 65% in equity, in stocks with high dividend yields.'],[/elss/i,'At least 80% in equity. Three-year lock-in; investments qualify for the Section 80C deduction under the old tax regime.'],[/sectoral|thematic/i,'At least 80% in a single sector or theme, so returns are concentrated and volatile.'],[/index/i,'Passively copies a market index, so the portfolio and returns track that index less costs.'],[/etf/i,'Invests in exchange-traded funds of one asset type, such as gold or silver.'],[/fund of funds|fof/i,'Invests in other mutual fund schemes rather than directly in securities.'],[/retirement|children/i,'Solution-oriented scheme with a lock-in of at least five years or until retirement or majority.']];
  const catDesc=(CD.find(([re])=>re.test(r.k))||[])[1]||'';
  const age=r.inc?((new Date(r.d)-new Date(r.inc))/(365.25*864e5)):null;
  const dt=(k,v)=>v==null||v===''?'':tile(k,v);
  const gm=(G&&G.m)||{},gs=(G&&G.rs)||{};
  const bmk=(te&&te.b)||gm.benchmark||'';
  const mgrs=(G&&G.mgr||[]).map(x=>x.person_name).filter(Boolean);
  const sm=(t,sub)=>sub?`<div class="k" style="font-size:11px;font-weight:400">${sub}</div>`:'';
  const gTiles=G?(mgrs.length?tile('Fund manager'+(mgrs.length>1?'s':''),esc(mgrs.join(', '))):'')+(gm.exit_load?tile('Exit load',esc(gm.exit_load)):'')+(gm.min_sip_investment!=null?tile('Minimum SIP','₹'+T.fmt(gm.min_sip_investment,0)):'')+(gm.min_investment_amount?tile('Minimum lumpsum','₹'+T.fmt(gm.min_investment_amount,0)):'')+(gs.risk?tile('Risk label',esc(gs.risk)+sm('','as listed by Groww')):'')+(gm.stamp_duty?tile('Stamp duty',esc(gm.stamp_duty)):'')+(gm.portfolio_turnover!=null&&gm.portfolio_turnover!==''?tile('Portfolio turnover',T.fmt(+gm.portfolio_turnover,2)+'%'):'')+(gm.registrar_agent?tile('Registrar',esc(gm.registrar_agent)):'')+(gm.sid_url&&/^https?:\/\//.test(gm.sid_url)?tile('Scheme document',`<a class="link" href="${esc(gm.sid_url)}" target="_blank" rel="noopener">Open SID</a>`):''):'';
  const detailsCard=`<div class="card wide"><h3>Fund details</h3><div class="tiles">${tile('Fund house',esc(r.a.replace(/ Mutual Fund$/i,'')))}${tile('Category',esc(r.k.replace(/^.*? - /,'')))}${tile('Inception date',r.inc?fd(r.inc)+`<div class="k" style="font-size:11px;font-weight:400">${T.fmt(age,1)} years ago</div>`:'–')}${tile('Expense ratio',terV!=null?T.fmt(terV,2)+'%<div class="k" style="font-size:11px;font-weight:400">'+(r.p==='D'?'Direct':'Regular')+' plan, total'+(ter.s?'; from Groww'+(ter.at?', '+fd(ter.at):''):'')+'</div>':'–')}${tile('Fund size (all plans)',aumV!=null?'₹'+T.fmt(aumV,0)+' Cr<div class="k" style="font-size:11px;font-weight:400">Direct + Regular, average '+esc((X&&X.aum_period)||'')+'</div>':'–')}${X&&X.aumc_plan&&X.aumc_plan[r.c]?tile((r.p==='D'?'Direct':'Regular')+' plan size','₹'+T.fmt(X.aumc_plan[r.c]/100,0)+' Cr<div class="k" style="font-size:11px;font-weight:400">this plan only, average '+esc((X&&X.aum_period)||'')+'</div>'):''}${tile('Risk level',esc(band)+'<div class="k" style="font-size:11px;font-weight:400">from 3-year volatility</div>')}${bmk?tile('Benchmark',esc(bmk)):''}${teV!=null?tile('Tracking error',T.fmt(teV,2)+'%'):''}${gTiles}</div>${catDesc?`<p style="margin:12px 0 0"><b>What this category does.</b> ${esc(catDesc)} <span class="mut" style="font-size:12px">(SEBI category rule)</span></p>`:''}</div>`;
  const naCard=G?`<div class="card"><h3>Not available yet</h3><p class="mut" style="margin:0;font-size:13px">The official SEBI riskometer image, and a debt fund's yield to maturity and credit ratings${gm.portfolio_turnover!=null&&gm.portfolio_turnover!==''?'':', and this fund\'s portfolio turnover,'} are not in our data yet.</p></div>`:`<div class="card"><h3>Not available yet</h3><p class="mut" style="margin:0;font-size:13px">Fund managers, portfolio holdings, asset allocation, exit load and the riskometer rating are loaded for the biggest funds only, and not for this one yet.</p></div>`;
  const details=detailsCard+naCard;
  const peers=IX.rows.filter(x=>x.k===r.k&&x.p===r.p&&!x.x&&x.c!==r.c&&x.y3!=null).sort((a,b)=>b.y3-a.y3).slice(0,8);
  const rk=(k,l)=>r[k+'r']?tile(l+' rank in category',`${r[k+'r']} <span class="mut" style="font-size:13px">of ${r[k+'n']}</span><div class="k">category median ${r[k+'m']>0?'+':''}${T.fmt(r[k+'m'],1)}%</div>`):'';
  const plBtn=(p,lab)=>p===r.p?`<span class="pl on">${lab}</span>`:(sib?`<a class="pl" href="#/mf/${sib.c}/${tab}">${lab}</a>`:`<span class="pl off" title="No matching ${lab.toLowerCase()} plan found">${lab}</span>`);
  const plsw=`<div class="pls" role="group" aria-label="Plan">${plBtn('D','Direct')}${plBtn('R','Regular')}</div>`;
  const OPX=await get('data/mf/options.json','json'),OPL=(OPX&&OPX.rows&&OPX.rows[r.c])||[],selO=OPL.find(o=>o.c===ocode)||null;
  const opsw=`<div class="pls" role="group" aria-label="Option"><${selO?'a':'span'} class="pl${selO?'':' on'}"${selO?` href="#/mf/${r.c}/${tab}"`:''}>Growth</${selO?'a':'span'}>${OPL.map(o=>o.c===ocode?`<span class="pl on">${esc(o.o)}</span>`:`<a class="pl" href="#/mf/${r.c}/${tab}/${o.c}">${esc(o.o)}</a>`).join('')}</div>`;
  const TABS=[['overview','Overview'],['returns','Returns'],['risk','Risk'],['portfolio','Portfolio'],['flows','Size &amp; flows'],['news','Fund news'],['others','Others']];
  const tabbar=`<div class="tabs">${TABS.map(([k,l])=>`<a href="#/mf/${r.c}/${k}${selO?'/'+selO.c:''}" class="${k===tab?'on':''}">${l}</a>`).join('')}</div>`;
  const headH=`<div class="card"><div class="sh"><div class="logo">MF</div><div><h1>${esc(nm)}</h1><div class="sub">${esc(r.a)}</div><span class="tag">${esc(r.k.replace(/^.*? - /,''))}</span>${plsw}${opsw}</div></div>
    <div class="pricerow"><div style="min-width:0"><span class="bigp">₹${T.fmt(selO?selO.nav:r.nav,4)}</span>${chg!=null&&!selO?`<span class="chg ${cls(chg)}">${chg>=0?'+':''}${T.fmt(chg,2)}%</span>`:''}<div class="k" style="margin-top:6px;white-space:normal;overflow-wrap:anywhere">NAV as of ${esc(selO?selO.d:r.d)} · scheme code ${esc(selO?selO.c:r.c)}${r.i&&!selO?' · ISIN '+esc(r.i):''}${selO?`<div class="mut" style="margin-top:6px;font-size:12px">${esc(selO.o)} option. Returns, risk, portfolio and the chart below are for the Growth option: an IDCW NAV falls whenever a payout is made, so its NAV change is not the fund's return.</div>`:''}</div></div></div></div>`;
  const soon=(t,m)=>`<div class="card"><h3>${t}</h3><p class="mut" style="margin:0;font-size:13px">${m}</p></div>`;
  const mgCard=(()=>{const M=(G&&G.mgr)||[];if(!M.length)return '';return `<div class="card"><h3>Fund management <span class="tag">${M.length} manager${M.length>1?'s':''}</span></h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px">${M.map(x=>`<div style="padding:12px 14px;border:1px solid var(--b);border-radius:10px"><b>${esc(x.person_name||'')}</b>${x.date_from?`<div class="mut" style="font-size:12px;margin-top:2px">Managing since ${esc(fd(String(x.date_from).slice(0,10)))}</div>`:''}${x.education?`<div style="font-size:13px;margin-top:8px">${esc(x.education)}</div>`:''}${x.experience?`<div class="mut" style="font-size:13px;margin-top:4px">${esc(x.experience)}</div>`:''}</div>`).join('')}</div></div>`})();
  const capMap=(()=>{if(!PEER||!PEER.stocks)return null;const nzn=s=>String(s||'').toLowerCase().replace(/&/g,' and ').replace(/\b(ltd|limited|the|co|company|corporation|corp|inc)\b/g,' ').replace(/[^a-z0-9]/g,'');
    const S=PEER.stocks.filter(x=>x.mc>0).sort((p,q)=>q.mc-p.mc),m=new Map(),keys=[];S.forEach((x,i)=>{const k=nzn(x.n),c=i<100?'Large cap':i<250?'Mid cap':'Small cap';if(k&&!m.has(k)){m.set(k,c);keys.push(k)}});
    return h=>{const k=nzn(h);if(!k)return null;if(m.has(k))return m.get(k);if(k.length>=8){const c=keys.filter(x=>x.length>=8&&(x.startsWith(k)||k.startsWith(x)));if(c.length===1)return m.get(c[0])}return null}})();
  const portCard=(()=>{
    const H=(G&&G.hold)||[];if(!H.length)return soon('Portfolio','Holdings, sector weights, asset allocation and fund managers come from Groww. Groww has no holdings page for this scheme (usually an ETF, a fund of funds, a closed or very new scheme), so there is nothing to show yet. It is retried every week.')+(catDesc?soon('What this category does',esc(catDesc)+' (SEBI category rule)'):'');
    const nk=Object.keys(H[0]).filter(k=>typeof H[0][k]==='number'),pk=nk.find(k=>/corpus|percent|weight|assets|_per$|pct/i.test(k))||nk[0];
    const pv=h=>+h[pk]||0,tot=H.reduce((s,h)=>s+pv(h),0),pd=H[0].portfolio_date?fd(new Date(new Date(H[0].portfolio_date).getTime()+5.5*36e5).toISOString().slice(0,10)):'';
    const grp=(f)=>{const m=new Map();H.forEach(h=>{const k=f(h)||'Others';m.set(k,(m.get(k)||0)+pv(h))});return [...m.entries()].sort((x,y)=>y[1]-x[1])};
    const al=grp(h=>h.nature_name),rest=Math.max(0,100-tot);
    const bar=(l,v,mx)=>`<div style="display:grid;grid-template-columns:minmax(120px,1.2fr) 3fr 60px;gap:10px;align-items:center;padding:5px 0"><span>${esc(l)}</span><span style="background:var(--bg);border-radius:6px;height:10px;display:block"><span style="display:block;height:10px;border-radius:6px;background:var(--brand);width:${Math.min(100,v/mx*100).toFixed(1)}%"></span></span><span class="num" style="text-align:right">${T.fmt(v,2)}%</span></div>`;
    const sec=grp(h=>/equity/i.test(h.nature_name||'')||!h.nature_name?h.sector_name:null).filter(x=>x[0]!=='Others'),smx=sec.length?sec[0][1]:1;
    const t5=H.slice().sort((x,y)=>pv(y)-pv(x));const top=(n)=>t5.slice(0,n).reduce((s,h)=>s+pv(h),0);
    const ph=t5.slice(0,30).map(h=>`<tr><td style="text-align:left"><b>${esc(h.company_name||h.instrument_name||'')}</b></td><td style="text-align:left">${esc(h.sector_name||'–')}</td><td style="text-align:left">${esc(h.nature_name||'–')}</td><td style="text-align:left">${/equity/i.test(h.nature_name||'')&&capMap?esc(capMap(h.company_name||'')||'–'):'–'}</td><td class="num">${T.fmt(pv(h),2)}%</td></tr>`).join('');
    const mg=(G.mgr||[]).map(x=>`<div style="padding:10px 0;border-top:1px solid var(--b)"><b>${esc(x.person_name||'')}</b>${x.date_from?` <span class="mut" style="font-size:12px">managing since ${esc(fd(String(x.date_from).slice(0,10)))}</span>`:''}${x.education?`<div style="font-size:13px;margin-top:4px">${esc(x.education)}</div>`:''}${x.experience?`<div class="mut" style="font-size:13px;margin-top:2px">${esc(x.experience)}</div>`:''}</div>`).join('');
    const eq=H.filter(h=>/equity/i.test(h.nature_name||'')),cm=capMap?h=>capMap(h.company_name||''):()=>null;
    const cs={'Large cap':0,'Mid cap':0,'Small cap':0,'Not classified':0};const cap0=INS&&INS.rows&&INS.rows[dcode]&&INS.rows[dcode].cap;if(cap0)['Large cap','Mid cap','Small cap','Not classified'].forEach((k,i)=>cs[k]=cap0[i]);else eq.forEach(h=>{cs[cm(h)||'Not classified']+=pv(h)});const eqT=cap0?cap0.reduce((s,v)=>s+v,0):eq.reduce((s,h)=>s+pv(h),0);
    const capRows=['Large cap','Mid cap','Small cap','Not classified'].filter(k=>cs[k]>0||k!=='Not classified').map(k=>bar(k,cs[k],Math.max(eqT,1))).join('');
    const capCard=eqT>0?`<div class="card"><h3>Market-cap split <span class="mut" style="font-weight:400;font-size:12px">share of fund assets in equity</span></h3>${capMap?capRows:'<p class="mut" style="margin:0">Market-cap data is not loaded.</p>'}<p class="mut" style="font-size:12px;margin:8px 0 0">Large = top 100 listed companies by market cap, mid = 101 to 250, small = the rest, as in the SEBI and AMFI rule. We rank on our own latest market caps. Foreign and unlisted shares, and names we cannot match, show as not classified.</p></div>`:'';
    const NI=INS&&INS.rows||{},I=NI[dcode]||{},CI=IX.rows.filter(x=>x.k===r.k&&x.p==='D'&&!x.x).map(x=>NI[x.c]).filter(Boolean),cmed=k=>{const v=CI.map(q=>q[k]).filter(v=>v!=null).sort((x,y)=>x-y);return v.length>=3?v[v.length>>1]:null};
    const vt=(l,k,f,s)=>I[k]==null?'':tile(l,f(I[k])+(()=>{const m=cmed(k);return m==null?(s?`<div class="k" style="font-size:11px;font-weight:400">${s}</div>`:''):`<div class="k" style="font-size:11px;font-weight:400">category median ${f(m)}</div>`})());
    const valCard=I.pe!=null||I.pb!=null?`<div class="card"><h3>Portfolio valuation <span class="mut" style="font-weight:400;font-size:12px">the shares this fund holds</span></h3><div class="tiles">${vt('P/E','pe',v=>T.fmt(v,1))}${vt('P/B','pb',v=>T.fmt(v,2))}${vt('Dividend yield','dy',v=>T.fmt(v,2)+'%')}${vt('Return on equity','roe',v=>T.fmt(v,1)+'%')}${vt('Middle company size','mc',v=>'₹'+T.fmt(v,0)+' Cr')}</div><p class="mut" style="font-size:12px;margin:8px 0 0">Holdings of ${pd||'the latest month'}, with each share's latest price and last four quarters of profit. P/E and P/B are total price over total earnings or book value; loss-making companies are counted, so the P/E of a fund that owns many of them is higher. Earnings data covers ${T.fmt(I.cv,0)}% of the fund's shares. Expect a gap of up to about 8% from the P/E a factsheet or NSE shows. Half of the money is in companies bigger than the middle company size.</p></div>`:'';
    const bondCard=I.mat!=null||I.mix?`<div class="card"><h3>Debt portfolio</h3>${I.mat!=null?`<div class="tiles">${vt('Average maturity','mat',v=>v<1?T.fmt(v*365,0)+' days':T.fmt(v,1)+' years')}${vt('Modified duration','dur',v=>T.fmt(v,2)+' years')}</div>`:''}${I.mix?`<h4 style="margin:12px 0 4px;font-size:13px">What it owns</h4>${I.mix.map(x=>bar(x[0],x[1],Math.max(...I.mix.map(q=>q[1]),1))).join('')}`:''}${I.mat!=null?`<p class="mut" style="font-size:12px;margin:8px 0 0">Our estimate: maturity dates and interest rates are read from the names of the bonds (${T.fmt(I.rd,0)}% of the debt could be read, cash counts as zero). Duration assumes a 7% yield, and leaves out call dates and interest rate swaps, so the factsheet figure can differ. If interest rates rise by 1%, the debt part falls by roughly its modified duration in percent.</p>`:''}</div>`:'';
    return `${valCard}${bondCard}<div class="ov"><div><div class="card"><h3>Asset allocation <span class="mut" style="font-weight:400;font-size:12px">${pd?'as on '+pd:''}</span></h3>${al.map(x=>bar(x[0],x[1],100)).join('')}${rest>=0.05?bar('Cash and others',rest,100):''}</div>
      <div class="card"><h3>Sector weights</h3>${sec.length?sec.map(x=>bar(x[0],x[1],smx)).join(''):'<p class="mut" style="margin:0">No sector data.</p>'}</div></div>
      <div><div class="card"><h3>Concentration</h3><div class="tiles">${tile('Holdings',H.length+(H.length===80&&tot<97?'+':''))}${tile('Top 5 holdings',T.fmt(top(5),1)+'%')}${tile('Top 10 holdings',T.fmt(top(10),1)+'%')}</div></div>${capCard}</div></div>
      <div class="card"><h3>Top holdings <a class="link" style="font-size:12.5px;font-weight:500" href="#/overlap/${dcode}">Compare holdings with another fund ›</a> <a class="link" style="font-size:12.5px;font-weight:500" href="#/moves/fund/${dcode}">What it bought and sold ›</a></h3><div class="scroll"><table class="peer"><thead><tr><th style="text-align:left">Company</th><th style="text-align:left">Sector</th><th style="text-align:left">Type</th><th style="text-align:left">Cap</th><th class="num">% of assets</th></tr></thead><tbody>${ph}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">Holdings as disclosed by the fund house${pd?' on '+pd:''}. Portfolio data is collected from Groww, a public page, and may lag the fund house factsheet.</p></div>`+(catDesc?soon('What this category does',esc(catDesc)+' (SEBI category rule)'):'');
  })();
  const rk2=(k,l,v,d,fmt)=>v==null?'':tile(l,`<span>${fmt(v)}</span>${d?`<div class="k" style="font-size:11px;font-weight:400">${d}</div>`:''}`);
  const RW=K&&K.nm&&K.nm<36?K.nm+' months':'3 years';
  const ratioCard=(()=>{
    if(!K)return soon('Risk ratios',`This fund has only ${Math.max(0,Math.round((new Date(r.d)-new Date(r.inc))/2629800000))} months of NAV history. Risk ratios need at least 12 full months, so they appear automatically once the fund is old enough.`);
    const f2=v=>T.fmt(v,2),pc=v=>T.fmt(v,2)+'%',sg=v=>`<span class="${cls(v)}">${v>0?'+':''}${T.fmt(v,2)}</span>`;
    const T1=[rk2('sd','Standard deviation',K.sd,'annualised, '+RW,pc),rk2('sh','Sharpe ratio',K.sh,'return above 6.5% risk-free, per unit of risk',f2),rk2('so','Sortino ratio',K.so,'like Sharpe, counts only the downside',f2),rk2('be','Beta',K.be,'vs '+esc(K.bm||''),f2),rk2('al','Alpha',K.al,'a year, vs '+esc(K.bm||''),v=>`<span class="${cls(v)}">${v>0?'+':''}${T.fmt(v,2)}%</span>`),rk2('r2','R-squared',K.r2,'how much follows the benchmark',v=>T.fmt(v*100,0)+'%'),rk2('ir','Information ratio',K.ir,'excess return per unit of tracking error',sg),rk2('te','Tracking error',K.te,'vs '+esc(K.bm||''),pc),rk2('uc','Upside capture',K.uc,'share of benchmark gains kept',v=>T.fmt(v,0)+'%'),rk2('dc','Downside capture',K.dc,'share of benchmark losses taken',v=>T.fmt(v,0)+'%')].join('');
    return `<div class="card"><h3>Risk ratios <span class="mut" style="font-weight:400;font-size:12px">${RW}, monthly returns</span></h3><div class="tiles">${T1}</div><p class="mut" style="font-size:12px;margin:10px 0 0">${K.bm?`Beta, alpha and capture compare the fund with the ${esc(K.bm)} price index. A price index leaves out dividends, so alpha looks a little better than it would against a total return index. `:'No benchmark is matched for this category, so only standard deviation, Sharpe and Sortino are shown. '}Sharpe and Sortino are most useful for comparing funds in the same category.</p></div>`})();
  const riskExtra=(()=>{
    if(!K||!RK0||!RK0.rows)return {tbl:'',gr:'',more:''};
    const peersK=IX.rows.filter(x=>x.k===r.k&&x.p===r.p&&!x.x),RR=RK0.rows,BM=(RK0.bms&&K.bm&&RK0.bms[K.bm])||null;
    const FL=[['mn','Mean return (%)',1],['sd','Std dev (%)',-1],['sh','Sharpe',1],['so','Sortino',1],['be','Beta',-1],['al','Alpha (%)',1],['ir','Information ratio',1]];
    const cell=(v,d)=>v==null?'–':T.fmt(v,d||2),vals=k=>peersK.map(x=>RR[x.c]&&RR[x.c][k]).filter(v=>v!=null);
    const avg=k=>{const v=vals(k);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
    const rank=(k,dir)=>{if(K[k]==null)return ['–','–'];const v=vals(k);const better=v.filter(x=>dir>0?x>K[k]:x<K[k]).length;return [better+1,v.length]};
    const th=FL.map(f=>`<th class="num">${f[1]}</th>`).join('');
    const row=(lab,fn)=>`<tr><td style="text-align:left"><b>${lab}</b></td>${FL.map(f=>`<td class="num">${fn(f)}</td>`).join('')}</tr>`;
    const tbl=`<div class="card"><h3>Risk versus benchmark and category <span class="mut" style="font-weight:400;font-size:12px">${RW}, monthly returns</span></h3><div style="overflow-x:auto"><table class="peer"><thead><tr><th style="text-align:left"></th>${th}</tr></thead><tbody>
      ${row(esc(nm.length>34?nm.slice(0,32)+'…':nm),f=>cell(K[f[0]]))}
      ${K.bm?row(esc(K.bm)+' <span class="mut" style="font-weight:400">(price index)</span>',f=>BM?(f[0]==='be'?'1.00':['al','ir'].includes(f[0])?'–':cell(BM[f[0]])):'–'):''}
      ${row('Category average <span class="mut" style="font-weight:400">('+esc(r.k.replace(/^.*? - /,''))+')</span>',f=>cell(avg(f[0])))}
      ${row('Rank in category',f=>rank(f[0],f[2])[0])}
      ${row('Number of funds in category',f=>rank(f[0],f[2])[1])}
    </tbody></table></div><p class="mut" style="font-size:12px;margin:10px 0 0">Rank 1 is the best: highest for return, Sharpe, Sortino, alpha and information ratio, lowest for standard deviation and beta. Beta, alpha and information ratio use the ${esc(K.bm||'benchmark')} price index, which leaves out dividends, so the benchmark row understates the total return index a little. All figures come from monthly returns over the last three years, ${esc(r.p==='D'?'Direct':'Regular')} plans only.</p></div>`;
    const med=k=>{const v=vals(k).slice().sort((x,y)=>x-y);return v.length?v[v.length>>1]:null},mn=med('mn'),sdm=med('sd');
    const dot=c=>`<i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c};margin-right:5px"></i>`;
    const gr=`<div class="card"><h3>Risk graph <span class="mut" style="font-weight:400;font-size:12px">return against risk, ${RW}</span></h3><canvas id="rkg" style="width:100%;height:300px;touch-action:pan-y"></canvas><div style="display:flex;gap:16px;flex-wrap:wrap;font-size:12px;margin-top:6px"><span>${dot(BRC())}This fund</span>${BM?`<span>${dot('#d97706')}Benchmark</span>`:''}<span>${dot('#8b94a3')}Category peers</span></div><p class="mut" style="font-size:12px;margin:8px 0 0">Up and to the left is better: more return for less risk.${mn!=null&&sdm!=null?` Category median: ${T.fmt(mn,1)}% a year for ${T.fmt(sdm,1)}% standard deviation.`:''}</p></div>`;
    const t=(l,v,sub)=>v==null?'':tile(l,v+(sub?`<div class="k" style="font-size:11px;font-weight:400">${sub}</div>`:''));
    const more=`<div class="card"><h3>More risk measures <span class="mut" style="font-weight:400;font-size:12px">${RW}, monthly returns</span></h3><div class="tiles">${t('Worst month',K.wo!=null?`<span class="neg">${T.fmt(K.wo,2)}%</span>`:null)}${t('Best month',K.bo!=null?`<span class="pos">+${T.fmt(K.bo,2)}%</span>`:null)}${t('Months with a gain',K.pm!=null?T.fmt(K.pm,0)+'%':null)}${t('Value at risk (95%)',K.va!=null?`<span class="neg">${T.fmt(K.va,2)}%</span>`:null,'a bad month: 1 in 20 months is worse')}${t('Downside deviation',K.ds!=null?T.fmt(K.ds,1)+'%':null,'annualised, losses only')}${t('Max drawdown',K.md!=null?`<span class="neg">${T.fmt(K.md,1)}%</span>`:null,'peak to trough, month-end NAVs')}${gs.risk?t('Risk label',esc(gs.risk),'as listed by Groww'):''}${t('Risk level',esc(band),'our estimate from volatility')}</div><p class="mut" style="font-size:12px;margin:10px 0 0">Value at risk is the 5th-percentile monthly return in the last 3 years: a plain historical measure, not a forecast. Month-end drawdown can look smaller than the weekly figure above because it misses falls inside the month.</p></div>`;
    return {tbl,gr,more,peersK,RR,BM};
  })();
  const rollState={w:'w3'};
  if(RO&&!RO.w3)rollState.w=['w2','w1','w4','w5'].find(k=>RO[k])||'w3';
  const rollBody=()=>{
    const o=RO&&RO[rollState.w];if(!o)return '<p class="mut" style="margin:0">Not enough history for this window.</p>';
    const L=['Below 0%','0 to 8%','8 to 12%','12 to 15%','15 to 20%','Above 20%'],mx=Math.max(...o.b,1);
    const bars=o.b.map((v,i)=>`<div style="display:grid;grid-template-columns:90px 1fr 52px;gap:10px;align-items:center;padding:4px 0;font-size:13px"><span>${L[i]}</span><span style="background:var(--bg);border-radius:6px;height:10px;display:block"><span style="display:block;height:10px;border-radius:6px;background:${i===0?'#dc2626':'var(--brand)'};width:${(v/mx*100).toFixed(1)}%"></span></span><span class="num" style="text-align:right">${T.fmt(v,1)}%</span></div>`).join('');
    const s1=(t)=>`<div class="k" style="font-size:11px;font-weight:400">${t}</div>`;
    return `<div class="tiles">${tile('Average',`<span class="${cls(o.avg)}">${T.fmt(o.avg,2)}%</span>`)}${tile('Median',`<span class="${cls(o.med)}">${T.fmt(o.med,2)}%</span>`)}${tile('Best',`<span class="${cls(o.max)}">${T.fmt(o.max,2)}%</span>`)}${tile('Worst',`<span class="${cls(o.min)}">${T.fmt(o.min,2)}%</span>`)}${tile('Positive',T.fmt(o.pos,0)+'%'+s1('of periods'))}${tile('Periods',T.fmt(o.n,0)+s1(o.day?'one ending on every NAV date'+(o.n<500?', few, read with care':''):'month-end starts'+(o.n<24?', few, read with care':'')))}</div>${o.k?`<p style="font-size:13px;margin:10px 0 0"><b>Last ${o.k[4]} years only</b> (as in Monthly Comps, to ${esc(fd(o.k[3]))}): average <b class="${cls(o.k[0])}">${T.fmt(o.k[0],2)}%</b>, best <b class="${cls(o.k[1])}">${T.fmt(o.k[1],2)}%</b>, worst <b class="${cls(o.k[2])}">${T.fmt(o.k[2],2)}%</b></p>`:''}${o.d?'<canvas id="rollc" style="height:260px;margin-top:14px;touch-action:pan-y"></canvas>':''}<h4 style="margin:14px 0 4px;font-size:13px">How often the return fell in each band</h4>${bars}`};
  const rollCard=RO?`<div class="card" id="rollcard"><h3>Rolling returns <span class="mut" style="font-weight:400;font-size:12px">annualised${RO.w1&&RO.w1.day?', a new window every day':', month-end starts'}, ${RO1?(r.p==='D'?'Direct':'Regular'):'Direct'} plan</span><span class="range" id="rollw" style="float:right">${[['w1','1Y'],['w2','2Y'],['w3','3Y'],['w4','4Y'],['w5','5Y'],['w7','7Y'],['w10','10Y']].filter(x=>RO[x[0]]).map(x=>`<button data-w="${x[0]}" class="${x[0]===rollState.w?'on':''}">${x[1]}</button>`).join('')}</span></h3><div id="rollbody">${rollBody()}</div><p class="mut" style="font-size:12px;margin:10px 0 0">The tiles use the fund's whole NAV history. Each window is (end NAV ÷ start NAV) raised to 1 ÷ years, minus 1. The chart shows month ends, each at the date the window ended. It shows how much the result depends on when you started. Past returns do not predict future returns.</p></div>`:soon('Rolling returns',`This fund has about ${Math.max(0,Math.round((new Date(r.d)-new Date(r.inc))/2629800000))} months of NAV history. Rolling returns need about 18 months, so they appear automatically once the fund is old enough.`);
  const retTiles=tr('1 week',r.w1,wk1)+tr('1 month',r.r1,shiftM(1))+tr('3 months',r.r3,shiftM(3))+tr('6 months',r.r6,shiftM(6))+tr('Year to date',ytd,yb&&yb.d)+tr('1 year',r.y1,shiftM(12))+[2,3,4,5,7,10].map(y=>tr(y+' years (CAGR)',y===2||y===4?cagrN(y):r['y'+y],shiftM(12*y))).join('');
  // 7 and 10 years are offered on the chart and in the back-test only when the saved history reaches that far
  const reach=y=>n>5&&H[0].d<=shiftM(12*y);
  const vscard=`<div class="card"><h3>Versus its category</h3><div class="tiles">${rk('y1','1Y')}${rk('y2','2Y')}${rk('y3','3Y')}${rk('y4','4Y')}${rk('y5','5Y')}${rk('y7','7Y')}${rk('y10','10Y')}</div></div>`;
  const PANE={
    overview:`<div class="ov"><div><div class="card"><h3 style="align-items:flex-start">NAV history<span class="pctl"><span class="range" id="rng">${['1Y','2Y','3Y','4Y','5Y'].concat(reach(7)?['7Y']:[],reach(10)?['10Y']:[]).map(x=>`<button data-r="${x}">${x}</button>`).join('')}</span><div class="retline" id="retline"></div></span></h3>${n>5?'<canvas id="pc" style="height:360px;touch-action:pan-y"></canvas>':'<p class="mut">No history saved for this scheme.</p>'}</div>
</div><div><div class="card"><h3>Returns <span class="mut" style="font-weight:400;font-size:12px">to ${esc(fd(r.d))}</span></h3><div class="tiles">${retTiles}</div><p class="mut" style="font-size:11px;margin:8px 0 0">Each tile shows the period it covers, from the NAV on or just before the start date to the latest NAV. Returns over one year are annualised.</p></div></div></div>
${detailsCard}`,
    returns:`<div class="ov"><div><div class="card"><h3>Returns <span class="mut" style="font-weight:400;font-size:12px">to ${esc(fd(r.d))}</span></h3><div class="tiles">${retTiles}</div><p class="mut" style="font-size:11px;margin:8px 0 0">Each tile shows the period it covers, from the NAV on or just before the start date to the latest NAV. Returns over one year are annualised.</p></div>
${vscard}</div><div><div class="card" id="sipc"><h3>What if you had invested?</h3><div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:10px"><label>Monthly SIP (₹)<input id="sipa" type="number" min="500" step="500" value="10000" style="width:120px"></label><label>Lumpsum (₹)<input id="lsa" type="number" min="1000" step="1000" value="100000" style="width:130px"></label><label>Period<select id="sipy"><option value="1">1 year</option><option value="2">2 years</option><option value="3" selected>3 years</option><option value="4">4 years</option><option value="5">5 years</option>${reach(7)?'<option value="7">7 years</option>':''}${reach(10)?'<option value="10">10 years</option>':''}</select></label></div><div class="tiles" id="sipo"></div><p class="mut" style="font-size:12px;margin:8px 0 0">A back-test on this scheme's own NAV history, ignoring exit load and taxes. Beyond two years it uses month-end NAVs, so figures are approximate. It shows what happened, not what will happen.</p></div></div></div>${rollCard}${peers.length?`<div class="card"><h3>Top funds in this category <span class="mut" style="font-weight:400;font-size:12px">by 3-year return</span></h3><div class="scroll"><table class="peer"><thead><tr><th>Fund</th><th class="num">1W</th><th class="num">1Y</th><th class="num">2Y CAGR</th><th class="num">3Y CAGR</th><th class="num">4Y CAGR</th><th class="num">5Y CAGR</th><th class="num">7Y CAGR</th><th class="num">10Y CAGR</th><th class="num">Volatility</th></tr></thead><tbody>${peers.map(x=>`<tr class="row" onclick="location.hash='#/mf/${x.c}'"><td><b>${esc(x.n.replace(/ - (Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,''))}</b></td><td class="num">${mfPc(x.w1)}</td><td class="num">${mfPc(x.y1)}</td><td class="num">${mfPc(x.y2)}</td><td class="num">${mfPc(x.y3)}</td><td class="num">${mfPc(x.y4)}</td><td class="num">${mfPc(x.y5)}</td><td class="num">${mfPc(x.y7)}</td><td class="num">${mfPc(x.y10)}</td><td class="num">${x.vol!=null?T.fmt(x.vol,1)+'%':'–'}</td></tr>`).join('')}</tbody></table></div></div>`:''}`,
    risk:`<div class="ov"><div><div class="card"><h3>Risk <span class="mut" style="font-weight:400;font-size:12px">3 years, weekly NAV</span></h3><div class="tiles">${tn('Volatility',r.vol,1)}${tn('Max drawdown',r.dd,1)}${tile('Return per unit of risk',r.sh!=null?T.fmt(r.sh,2):'–')}</div><p class="mut" style="font-size:12px;margin:8px 0 0">Return per unit of risk is the 3-year return above a 6.5% risk-free rate divided by volatility. Higher is better.</p></div>
</div><div>${soon('Riskometer','The official SEBI riskometer rating comes from the fund house factsheet and is not in our free data feeds yet. The risk level on the Overview tab is our own estimate from 3-year volatility.')}</div></div>${ratioCard}${riskExtra.tbl}${riskExtra.gr||riskExtra.more?`<div class="ov"><div>${riskExtra.gr}</div><div>${riskExtra.more}</div></div>`:''}`,
    portfolio:portCard,
    flows:tab==='flows'?(window.FLOWS?FLOWS.fund(AF&&AF.f&&AF.f[dcode],{esc,T,at:AF&&AF.at}):soon('Size and flows','The Fund Flows file (flows.js) is not uploaded yet.')):'',
    news:(()=>{const fi=(NWF&&NWF.items)||[],gi=(NWG&&NWG.items)||[];
      return `<div class="card"><h3>News on ${esc(nm)} <span class="tag">${fi.length} headlines</span></h3>${fi.length?'<div class="nscroll">'+newsList(fi)+'</div>':'<p class="mut" style="margin:0">'+(NWG?'No recent headlines found for this fund. News is collected for the 500 biggest funds.':'News has not been collected yet. Run the <b>Morning and afternoon update</b> workflow (part "fundnews") once from the Actions tab.')+'</p>'}</div>`+(gi.length?`<div class="card"><h3>Mutual fund industry news</h3><div class="nscroll">${newsList(gi.slice(0,25))}</div></div>`:'')+`<p class="mut" style="font-size:12px;margin:0 0 14px">Headlines and links only, collected from Google News. Each link opens the publisher's own page.${NWG&&NWG.updated?' Last collected '+istTxt(NWG.updated)+'.':''} Not investment advice.</p>`})(),
    others:`${detailsCard}${mgCard}${naCard}`
  };
  view.innerHTML=`<div class="crumb"><a href="#/mf">Mutual funds</a> › ${esc(nm)}</div>
   ${headH}
   ${tabbar}
   ${PANE[tab]}
   <div class="card"><p class="mut" style="margin:0;font-size:12px">Source: AMFI and mfapi.in, updated ${istTxt(IX.at)}. Past performance does not indicate future returns. This is information, not investment advice.</p></div>`;
  const drawRoll=()=>{const o=RO&&RO[rollState.w],cv=document.getElementById('rollc');if(!o||!o.d||!cv)return;
    const rows=o.d.map((x,i)=>({d:new Date(E0+x*864e5).toISOString().slice(0,10),c:o.v[i],v:0}));
    priceChart(cv,rows,{mode:'area',volume:false,smas:[],animate:false})};
  document.querySelectorAll('#rollw button').forEach(b=>b.onclick=()=>{rollState.w=b.dataset.w;document.getElementById('rollbody').innerHTML=rollBody();document.querySelectorAll('#rollw button').forEach(x=>x.classList.toggle('on',x===b));drawRoll()});
  drawRoll();
  {const cv=document.getElementById('rkg');if(cv&&riskExtra.peersK&&K){const RR=riskExtra.RR,BM=riskExtra.BM,pts=[];riskExtra.peersK.forEach(x=>{const q=RR[x.c];if(q&&q.sd!=null&&q.mn!=null&&x.c!==r.c)pts.push({x:q.sd,y:q.mn,c:'#8b94a3',r:4,n:x.n.replace(/ - (Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,''),h:'#/mf/'+x.c})});
    if(BM&&BM.sd!=null)pts.push({x:BM.sd,y:BM.mn,c:'#d97706',r:6,l:K.bm,n:K.bm+' (price index)'});
    if(K.sd!=null&&K.mn!=null)pts.push({x:K.sd,y:K.mn,c:BRC(),r:7,l:'This fund',n:nm});
    if(pts.length>1)scatterChart(cv,pts,{unit:'',dec:0,tx:'Std dev',ty:'Mean return',tu:'%',xl:'Standard deviation, % a year →   (up: mean return, % a year)'})}}
  if(n<6)return;
  const last=new Date(H[n-1].d+'T00:00:00'),ms=d=>new Date(d+'T00:00:00').getTime();
  const weekly=rows=>{const m=new Map();rows.forEach(x=>{const d=new Date(x.d+'T00:00:00'),k=d.getFullYear()+'-'+Math.floor((d-new Date(d.getFullYear(),0,1))/604800000);m.set(k,x)});return [...m.values()]};
  const grid=(rows,N)=>{if(rows.length<=N&&rows.length<3)return rows;const t0=ms(rows[0].d),t1=ms(rows[rows.length-1].d),out=[];let j=0;for(let i=0;i<N;i++){const t=t0+(t1-t0)*i/(N-1);while(j<rows.length-1&&ms(rows[j+1].d)<=t)j++;out.push({d:i===N-1?rows[rows.length-1].d:rows[j].d,c:i===N-1?rows[rows.length-1].c:rows[j].c,v:0})}return out};
  let range='3Y';
  const drawP=()=>{if(!document.getElementById('pc'))return;const yrs=parseInt(range),cut=new Date(last);cut.setFullYear(cut.getFullYear()-yrs);
    let i0=H.findIndex(x=>new Date(x.d+'T00:00:00')>=cut);if(i0>0&&ms(H[i0].d)>cut.getTime()&&cut.getTime()-ms(H[i0-1].d)<=10*864e5)i0--;   // start from the NAV on, or just before, the start date
    let rows=grid(H.slice(i0),160);
    priceChart(document.getElementById('pc'),rows,{mode:'area',volume:false,smas:[]});
    const a0=rows[0],a1=H[n-1],ch=a1.c/a0.c-1,ya=(new Date(a1.d)-new Date(a0.d))/31557600000,short=new Date(H[0].d+'T00:00:00')>cut,cg=ya>1.05?` &nbsp;·&nbsp; CAGR <b class="${cls(ch)}">${T.pct(((a1.c/a0.c)**(1/ya)-1)*100)}</b>`:'';
    document.getElementById('retline').innerHTML=`<div class="r1"><span class="rb ${cls(ch)}">${T.pct(ch*100)}</span><span class="mut">${short?'since inception (shorter than '+range+')':range+' return'}</span>${cg}</div><div class="r2 mut">${esc(a0.d)} ₹${T.fmt(a0.c,2)} → ${esc(a1.d)} ₹${T.fmt(a1.c,2)}</div>`;
    document.querySelectorAll('#rng button').forEach(b=>b.classList.toggle('on',b.dataset.r===range))};
  document.querySelectorAll('#rng button').forEach(b=>b.onclick=()=>{range=b.dataset.r;drawP()});
  drawP();
  // SIP / lumpsum back-test on the saved NAV history
  const navOn=d=>{let lo=0,hi=n-1,ans=-1;const t=d.getTime();while(lo<=hi){const m=(lo+hi)>>1;if(ms(H[m].d)<=t){ans=m;lo=m+1}else hi=m-1}return ans>=0&&t-ms(H[ans].d)<=35*864e5?H[ans]:null};
  const xirr=cf=>{const t0=cf[0][0];const f=r=>cf.reduce((s,[t,v])=>s+v/Math.pow(1+r,(t-t0)/(365*864e5)),0);let lo=-0.99,hi=10;if(f(lo)*f(hi)>0)return null;for(let i=0;i<100;i++){const m=(lo+hi)/2;if(f(lo)*f(m)<=0)hi=m;else lo=m}return (lo+hi)/2};
  const calc=()=>{if(!document.getElementById('sipa'))return;const amt=+document.getElementById('sipa').value||0,ls=+document.getElementById('lsa').value||0,y=+document.getElementById('sipy').value;
    const start=new Date(last);start.setFullYear(start.getFullYear()-y);const first=navOn(start);
    if(!first||ms(H[0].d)>start.getTime()+10*864e5){document.getElementById('sipo').innerHTML='<div class="tile"><div class="k">Not enough history</div><div class="tv">–</div></div>';return}
    let units=0,inv=0;const cf=[];
    for(let i=0;i<y*12;i++){const d=new Date(start);d.setMonth(d.getMonth()+i);const p=navOn(d);if(!p)continue;units+=amt/p.c;inv+=amt;cf.push([d.getTime(),-amt])}
    const val=units*H[n-1].c;cf.push([last.getTime(),val]);const xr=xirr(cf);
    const lv=ls/first.c*H[n-1].c,lx=(lv/ls)**(1/y)-1;
    const m=v=>'₹'+T.fmt(v,0);
    document.getElementById('sipo').innerHTML=tile('SIP invested',m(inv))+tile('SIP value today',m(val))+tile('SIP return (XIRR)',xr==null?'–':`<span class="${cls(xr)}">${T.fmt(xr*100,1)}% a year</span>`)+tile('Lumpsum invested',m(ls))+tile('Lumpsum value today',m(lv))+tile('Lumpsum return',`<span class="${cls(lx)}">${T.fmt(lx*100,1)}% a year</span>`)};
  ['sipa','lsa','sipy'].forEach(id=>{const el=document.getElementById(id);if(el)el.oninput=calc});calc();
}


/* Relative strength, Custom window: same arithmetic as the TradingView 'Relative Strength' script.
   RS = ((stock close / stock close N bars ago) / (benchmark close / benchmark close N bars ago) - 1) x 100, on daily, weekly or monthly bars.
   The bar of the current week / month counts as the last bar, as it does on a TradingView chart. */
let RS_SER=null;
const RSC_U={D:['daily bars','days'],W:['weekly bars','weeks'],M:['monthly bars','months']};
function rsBars(dates,kind){
  if(kind==='D')return dates.map((_,i)=>i);
  const ix=[];let key=null;
  for(let i=0;i<dates.length;i++){const d=dates[i];let k;
    if(kind==='M')k=d.slice(0,7);
    else{const t=new Date(d+'T00:00:00Z'),dow=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-dow);k=t.toISOString().slice(0,10)}
    if(k!==key){ix.push(i);key=k}else ix[ix.length-1]=i}
  return ix}
async function rsEnsureCustom(D){
  if(!RS_SER)RS_SER=await get('data/rs_series.json','json').catch(()=>null);
  const S=RS_SER;if(!S||!S.dates||!S.stocks)return {ok:false};
  const ix=rsBars(S.dates,RSS.cb),T=ix.length,LOOK=D.look||5,maxN=Math.max(1,T-LOOK-1);
  let n=Math.round(+RSS.cl);if(!(n>=1))n=1;const clamped=n>maxN;if(clamped)n=maxN;RSS.cl=n;
  const B=S.bench[RSS.bm]||S.bench.NIFTY500,bb=ix.map(i=>B[i]);
  // the bar that was current one month and three months before the last bar, by calendar date
  const barBefore=mo=>{const L=new Date(S.dates[ix[T-1]]+'T00:00:00Z');L.setUTCMonth(L.getUTCMonth()-mo);const ds=L.toISOString().slice(0,10);let k=-1;for(let j=0;j<T;j++){if(S.dates[ix[j]]<=ds)k=j;else break}return k>=0?k:null};
  const tM1=barBefore(1),tM3=barBefore(3);
  D.stocks.forEach(x=>{
    const a=S.stocks[x.s];x.v[4]=null;x.p[4]=null;x.u[4]=0;x.d[4]=0;if(!a)return;
    const sa=ix.map(i=>a[i]);
    const r=t=>{if(t-n<0)return null;const s0=sa[t-n],s1=sa[t],b0=bb[t-n],b1=bb[t];if(s0==null||s1==null||b0==null||b1==null)return null;return ((s1/s0)/(b1/b0)-1)*100};
    const cur=r(T-1);if(cur==null)return;
    const prev=r(T-1-LOOK);let up=0,dn=0;
    for(let k=1;k<=LOOK;k++){const z=r(T-1-k);if(z==null)continue;if(z<=0&&cur>0)up=1;if(z>=0&&cur<0)dn=1}
    const ago=t=>{const v=t==null?null:r(t);return v==null?null:+v.toFixed(2)};
    x.m1=x.m1||[];x.m3=x.m3||[];x.m1[4]=ago(tM1);x.m3[4]=ago(tM3);
    x.v[4]=+cur.toFixed(2);x.p[4]=prev==null?null:+prev.toFixed(2);x.u[4]=up;x.d[4]=dn});
  return {ok:true,asof:S.asof,n,maxN,clamped,bars:T}}
async function relStrength(){
  view.innerHTML='<div class="skel" style="height:300px"></div>';
  let D=await get('data/rs.json','json');
  // files from the earlier base-100 run are shifted back to base 0
  const to0=d=>{if(d&&d.stocks&&d.base===100){d.stocks.forEach(x=>{x.v=x.v.map(y=>y==null?null:+(y-100).toFixed(2));x.p=x.p.map(y=>y==null?null:+(y-100).toFixed(2))});d.base=0}return d};
  D=to0(D);
  const BL=(D&&D.benches&&D.benches.length)?D.benches:[{k:'NIFTY500',n:'Nifty 500'}];
  if(!BL.some(b=>b.k===RSS.bm))RSS.bm='NIFTY500';
  if(D&&RSS.bm!=='NIFTY500'){const D2=await get('data/rs_'+RSS.bm+'.json','json').catch(()=>null);if(D2&&D2.stocks)D=to0(D2);else RSS.bm='NIFTY500'}
  const BN=(BL.find(b=>b.k===RSS.bm)||{n:'Nifty 500'}).n;
  let CI=null;if(RSS.w==='c'&&D&&D.stocks){CI=await rsEnsureCustom(D);if(!CI.ok){RSS.w='1y';CI=null}}
  if(!D||!D.stocks||!D.stocks.length){view.innerHTML='<div class="card"><h3>Relative strength</h3><p class="mut">Not built yet. Run the <b>Evening update</b> workflow (part "rs") in the Actions tab once; after that it updates every weekday evening.</p></div>';return}
  const P=await get('data/peers.json','json');const nm={};if(P&&P.stocks)P.stocks.forEach(x=>nm[x.s]=x.n);
  // index filter: show only the stocks that belong to the chosen index
  await ixMembers('Nifty 50');
  const IXL=['Nifty 50','Nifty Midcap 150','Nifty Smallcap 250','Nifty 500'].map(p=>Object.keys((IXC&&IXC.members)||{}).find(k=>k.toLowerCase()===p.toLowerCase())).filter(Boolean);
  if(RSS.ix&&!IXL.includes(RSS.ix))RSS.ix='';
  const MS=RSS.ix?new Set((await ixMembers(RSS.ix))||[]):null;
  const draw=()=>{
    const wi=RS_W.findIndex(x=>x[0]===RSS.w),tol=RS_TOL[RSS.w],look=D.look||5,cu=RSS.w==='c'?RSC_U[RSS.cb]:['daily bars','days'],asof=RSS.w==='c'&&CI?CI.asof:D.asof;
    const all=D.stocks.filter(x=>x.v[wi]!=null&&(!MS||MS.has(x.s)));
    const cls_=x=>{const v=x.v[wi],p=x.p[wi],o={};
      o.above=v>0;o.below=v<0;o.up=!!x.u[wi];
      o.turn=v<0&&v>p&&v>0-tol;o.fade=v>0&&v<p&&v<0+tol;return o};
    const cnt={};RS_B.forEach(b=>cnt[b[0]]=0);all.forEach(x=>{const o=cls_(x);RS_B.forEach(b=>{if(o[b[0]])cnt[b[0]]++})});
    const secs=[...new Set(all.map(x=>x.m).filter(Boolean))].sort();
    let rows=all.filter(x=>cls_(x)[RSS.b]&&(!RSS.sec||x.m===RSS.sec));
    const key=RSS.b;
    rows.sort((a,b)=>key==='turn'||key==='fade'?Math.abs(a.v[wi])-Math.abs(b.v[wi]):key==='below'?a.v[wi]-b.v[wi]:b.v[wi]-a.v[wi]);
    const shown=rows.slice(0,draw.all?rows.length:100);
    const pa=Math.round(cnt.above/all.length*100);
    const f=v=>T.fmt(v/100,2);   // shown as a fraction, like the TradingView script (0.10 = 10% ahead of the benchmark)
    // an earlier value with the change since then in brackets, for example -0.01 (+0.02)
    const ag=(x,o)=>{const n=x.v[wi];if(o==null||n==null)return '<td class="num mut">–</td>';const c=n-o;return `<td class="num"><span class="mut">${f(o)}</span> <span class="${cls(c)}" style="font-size:12px">(${(c>=0?'+':'')+T.fmt(c/100,2)})</span></td>`};
    const row=x=>`<tr class="row" onclick="location.hash='#/stock/${esc(x.s)}'"><td><b>${esc(x.s)}</b><div class="mut" style="font-size:11px">${esc((nm[x.s]||'').slice(0,28))}</div></td><td class="num ${cls(x.v[wi])}"><b>${f(x.v[wi])}</b></td>${ag(x,x.p[wi])}${ag(x,(x.m1||[])[wi])}${ag(x,(x.m3||[])[wi])}<td class="mut" style="font-size:12px">${esc(x.m||'')}</td></tr>`;
    const bd=RS_B.find(b=>b[0]===RSS.b);
    view.innerHTML=`<h1 style="margin:0 0 4px;font-size:24px">Relative strength</h1>
     <p class="mut" style="margin:0 0 12px">Comparative relative strength against ${esc(BN)}, as of ${esc(asof)} · <b>(1 + stock return) ÷ (1 + benchmark return) − 1</b> over ${RSS.w==='c'?'the last '+RSS.cl+' '+cu[0]:'the window'} · 0 means moving with the benchmark · ${RSS.ix?esc(RSS.ix)+': ':''}${all.length} stocks</p>
     <div class="rsbm"><label>Benchmark <select id="rsbm">${BL.map(b=>`<option value="${esc(b.k)}"${RSS.bm===b.k?' selected':''}>${esc(b.n)}</option>`).join('')}</select></label> <label>Index <select id="rsix"><option value="">All stocks</option>${IXL.map(k=>`<option value="${esc(k)}"${RSS.ix===k?' selected':''}>${esc(k)}</option>`).join('')}</select></label></div>
     <div class="seg" id="rsw" style="margin-bottom:12px">${RS_W.map(([k,l])=>`<button data-k="${k}" class="${RSS.w===k?'on':''}">${l}</button>`).join('')}</div>
     ${RSS.w==='c'?`<div class="rsbm" style="margin:-4px 0 12px"><label>Bars <select id="rscb">${[['D','Daily'],['W','Weekly'],['M','Monthly']].map(([k,l])=>`<option value="${k}"${RSS.cb===k?' selected':''}>${l}</option>`).join('')}</select></label> <label>Length <input id="rscl" type="number" min="1" max="${CI?CI.maxN:500}" step="1" value="${RSS.cl}" class="inp" style="width:90px"></label> <span class="mut" style="font-size:12px">Same method and scale as the TradingView script. Up to ${CI?CI.maxN:'–'} ${cu[1]} for this bar type.${CI&&CI.clamped?' Length reduced to the most the history allows.':''}</span></div>`:''}
     <div class="card" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px"><span class="pos"><b>${cnt.above}</b> above 0 (${pa}%)</span><span class="neg"><b>${cnt.below}</b> below 0 (${100-pa}%)</span></div><div class="scbar" style="height:10px;width:100%"><i class="g" style="width:${pa}%;height:100%"></i></div></div>
     <div class="seg" id="rsb" style="margin-bottom:8px;flex-wrap:wrap">${RS_B.map(([k,l])=>`<button data-k="${k}" class="${RSS.b===k?'on':''}">${l} · ${cnt[k]}</button>`).join('')}</div>
     <p class="mut" style="font-size:12.5px;margin:0 0 10px">${bd[2]}. ${key==='turn'||key==='fade'?'Close to 0 means within '+T.fmt(tol/100,2)+'. ':''}Rising or falling is measured against ${look} ${RSS.w==='c'?cu[1]:'sessions'} ago.</p>
     <div style="margin-bottom:10px"><select id="rss" class="inp" style="max-width:260px"><option value="">All sectors</option>${secs.map(m=>`<option ${RSS.sec===m?'selected':''}>${esc(m)}</option>`).join('')}</select></div>
     <div class="card" style="padding:0;overflow:auto"><table class="peer"><thead><tr><th>Stock</th><th class="num">RS now (base 0)</th><th class="num">${look} ${cu[1]} ago <span class="mut" style="font-weight:400">(change)</span></th><th class="num">1 month ago <span class="mut" style="font-weight:400">(change)</span></th><th class="num">3 months ago <span class="mut" style="font-weight:400">(change)</span></th><th>Sector</th></tr></thead><tbody>${shown.length?shown.map(row).join(''):'<tr><td colspan="6" class="mut">No stocks in this group right now</td></tr>'}</tbody></table></div>
     ${rows.length>shown.length?`<p style="margin:10px 0"><a class="link" href="javascript:void(0)" id="rsall">Show all ${rows.length}</a></p>`:`<p class="mut" style="margin:10px 0;font-size:12.5px">${rows.length} stocks</p>`}
     <p class="mut" style="font-size:12px;margin-top:12px">Computed from closing prices against ${esc(BN)}: RS = (1 + stock return) ÷ (1 + benchmark return) − 1, shown as a fraction as on TradingView (0.10 means 10% ahead of the benchmark); ${RSS.w==='c'?'Custom uses the last '+RSS.cl+' '+cu[0]+' (the current week or month counts as the last bar). Presets use daily bars:':''} 1W = 5, 3M = 63, 6M = 126 and 1Y = 252 trading days. Above 0 means the stock beat the benchmark over that window, below 0 means it lagged. Not investment advice.</p>`;
    const bsel=$('#rsbm');if(bsel)bsel.onchange=()=>{RSS.bm=bsel.value;draw.all=false;relStrength()};
    const isel=$('#rsix');if(isel)isel.onchange=()=>{RSS.ix=isel.value;RSS.sec='';draw.all=false;relStrength()};
    document.querySelectorAll('#rsw button').forEach(b=>b.onclick=()=>{RSS.w=b.dataset.k;draw.all=false;if(RSS.w==='c')relStrength();else draw()});
    const cb_=$('#rscb');if(cb_)cb_.onchange=()=>{RSS.cb=cb_.value;draw.all=false;relStrength()};
    const cl_=$('#rscl');if(cl_)cl_.onchange=()=>{RSS.cl=Math.max(1,Math.round(+cl_.value)||1);draw.all=false;relStrength()};
    document.querySelectorAll('#rsb button').forEach(b=>b.onclick=()=>{RSS.b=b.dataset.k;draw.all=false;draw()});
    const sl=$('#rss');if(sl)sl.onchange=()=>{RSS.sec=sl.value;draw.all=false;draw()};
    const al=$('#rsall');if(al)al.onclick=()=>{draw.all=true;draw()};
  };
  draw();
}
// line the side menus up with the first card of the page
function alignSides(root,target){
  const r=document.querySelector(root);if(!r)return;
  const fix=()=>{const t=r.querySelector(target);if(!t)return;const mob=window.innerWidth<=860;
    const off=mob?0:Math.max(0,Math.round(t.getBoundingClientRect().top-r.getBoundingClientRect().top));
    r.style.setProperty('--sdt',off+'px')};
  fix();
  if(window.ResizeObserver){if(r._ro)r._ro.disconnect();r._ro=new ResizeObserver(fix);r._ro.observe(r);const m=r.querySelector('.mk-main,.ofl-m');if(m)r._ro.observe(m)}
  window.addEventListener('resize',fix)}

async function orderFlowPage(){
  view.innerHTML='<div class="skel" style="height:300px"></div>';
  const D0=await get('data/orderflow.json','json');
  if(!D0||!D0.stocks||!D0.stocks.length){view.innerHTML='<div class="card"><h3>Order flow</h3><p class="mut">Not built yet. Run the <b>Evening update</b> workflow (part "orderflow") in the Actions tab once; after that it updates on weekdays after the market close.</p></div>';return}
  const mem=await get('data/index_members.json','json');
  const P=await get('data/peers.json','json');const nm={};if(P&&P.stocks)P.stocks.forEach(x=>nm[x.s]=x.n);
  const U=[['all','All stocks'],['nifty50','Nifty 50'],['midcap150','Midcap 150'],['smallcap250','Smallcap 250'],['smallcap500','Smallcap 500'],['microcap250','Microcap 250']].filter(x=>x[0]==='all'||(mem&&mem[x[0]]));
  let TFD=null;if(OFP.tf!=='1d')TFD=await get('data/orderflow_tf.json','json');
  const LVO=await ofLive();let lvMap=null;
  if(LVO){lvMap={};LVO.stocks.forEach(x=>lvMap[x.s]=x)}
  const FII=await get('data/fii_flow.json','json'),BT=await get('data/orderflow_backtest.json','json');
  const fmap={};if(FII)FII.stocks.forEach(x=>fmap[x.s]=x.d);
  const TFN={'1d':['1D','today','5-minute'],'1w':['1W','1 week','5-minute'],'1m':['1M','1 month','1-hour'],'3m':['3M','3 months','daily'],'6m':['6M','6 months','daily']};
  const draw=()=>{
    const set=OFP.u==='all'?null:new Set(mem[OFP.u]);
    const tf=OFP.tf,tn=TFN[tf],srcRows=tf==='1d'?(lvMap?D0.stocks.map(x=>lvMap[x.s]?{...x,...lvMap[x.s],q:undefined}:x):D0.stocks):(TFD&&TFD[tf])||[];
    const lastD=tf==='1d'?(LVO&&LVO.last_date>D0.last_date?LVO.last_date:D0.last_date):(TFD&&TFD.last&&TFD.last[tf])||'';
    const all=srcRows.filter(x=>!set||set.has(x.s));
    const sec={};all.forEach(x=>{const k=x.m||'Other';(sec[k]=sec[k]||{k,n:0,sum:0,b:0,r:0});const o=sec[k];o.n++;o.sum+=x.chg||0;if(x.bias==='bullish')o.b++;if(x.bias==='bearish')o.r++});
    const secs=Object.values(sec).filter(o=>o.n>=2).map(o=>({...o,avg:o.sum/o.n})).sort((a,b)=>b.avg-a.avg);
    const mx=Math.max(1,...secs.map(o=>Math.abs(o.avg)));
    const nb=all.filter(x=>x.bias==='bullish').length,nr=all.filter(x=>x.bias==='bearish').length;
    const qv=all.filter(x=>x.q==='ok').length,qw=all.filter(x=>x.q==='warn').length,qo=all.filter(x=>x.q==='vol').length,qp=all.length-qv-qw-qo;
    const pool=OFP.sec?all.filter(x=>(x.m||'Other')===OFP.sec):all;
    const top=b=>pool.filter(x=>x.bias===b).sort((p,q)=>q.score-p.score).slice(0,15);
    const row=x=>`<tr class="row" onclick="location.hash='#/stock/${esc(x.s)}/orderflow'"><td><b>${esc(x.s)}</b>${x.q==='ok'?' <span class="vq ok" title="Matches NSE official figures">✓</span>':x.q==='vol'?' <span class="vq vol" title="Prices match NSE; volume is lower than NSE\'s">~</span>':x.q==='warn'?' <span class="vq warn" title="A price differs from NSE official figures">!</span>':''}<div class="mut" style="font-size:11px">${esc((nm[x.s]||'').slice(0,26))}</div></td><td class="num ${cls(x.chg)}">${x.chg>=0?'+':''}${T.fmt(x.chg,2)}%</td><td class="num"><div class="scbar"><i class="${x.bias==='bullish'?'g':'r'}" style="width:${x.score}%"></i></div>${x.score}</td><td class="num">${x.rr!=null?'1:'+T.fmt(x.rr,1):'–'}</td><td class="num">${x.dp!=null?T.fmt(x.dp,0)+'%':'–'}</td>${FII?`<td class="num ${fmap[x.s]>0.05?'pos':fmap[x.s]<-0.05?'neg':''}">${fmap[x.s]!=null?(fmap[x.s]>0?'+':'')+T.fmt(fmap[x.s],2):'–'}</td>`:''}</tr>`;
    const tb=a=>`<table class="peer"><thead><tr><th>Stock</th><th class="num">${tf==='1d'?'Day':tn[0]+' chg'}</th><th class="num">Score</th><th class="num">R:R</th><th class="num" title="${tf==='1d'?'NSE delivery % for the session':'Average NSE delivery % over the window'}">Del %</th>${FII?'<th class="num" title="Change in FII/FPI holding, latest quarter vs previous, percentage points">FII Δ</th>':''}</tr></thead><tbody>${a.length?a.map(row).join(''):`<tr><td colspan="6" class="mut">${srcRows.length?'None in this selection':'No data for this timeframe yet. Run the Order flow workflow.'}</td></tr>`}</tbody></table>`;
    view.innerHTML=`     <div class="ofl3"><div class="ofl-l vseg" id="ofu"><span class="vl">Universe</span>${U.map(([k,l])=>`<button data-k="${k}" class="${OFP.u===k?'on':''}">${l}</button>`).join('')}</div><div class="ofl-m"><h1 style="margin:0 0 4px;font-size:24px">Order flow</h1>
     <p class="mut" style="margin:0 0 12px">${tf==='1d'&&LVO?'<span class="pos" style="font-weight:600">● Live</span> · session of '+esc(lastD)+' · '+LVO.stocks.length+' most traded stocks updated '+ofHM(LVO.gt)+' IST (about every 15 min), the rest as of the last close':tf==='1d'?'Session of '+esc(lastD):tn[1]+' view, to '+esc(lastD)} · ${all.length} stocks · <span class="pos">${nb} bullish</span> · <span class="neg">${nr} bearish</span> · estimated from ${tn[2]} price and volume${tf==='1d'||tf==='1w'?' · <span title="The back-test covers the 3M and 6M scores only. See the bottom of this page.">intraday view, not back-tested</span>':''}</p>

     ${tf==='1d'?`<p class="mut" style="margin:0 0 12px;font-size:12.5px">Data check against NSE's official end-of-day figures: <span class="pos">✓ ${qv} match</span> · <span class="warnc">~ ${qo} prices match, volume lower</span> · <span class="neg">! ${qw} price differs</span> · ${qp} pending or not checked. Delivery % is NSE's own figure.</p>`:`<p class="mut" style="margin:0 0 12px;font-size:12.5px">Longer views measure the whole window: change is the move over the period, VWAP, delta and value area cover all of it, and the score thresholds are widened. NSE verification applies to a single session, so it is shown on 1D only; Del % here is the average over the window.</p>`}
     <div class="ofgrid">
     <div class="card"><h3>Market X-ray <span class="mut" style="font-weight:400;font-size:12px">average ${tf==='1d'?'day':tn[1]} change by NSE group · click a group to filter the lists</span></h3>
      <div class="xray">${secs.map(o=>`<div class="xr${OFP.sec===o.k?' on':''}" data-k="${esc(o.k)}"><span class="xn">${esc(o.k)}</span><span class="xb"><i class="${o.avg>=0?'g':'r'}" style="width:${Math.abs(o.avg)/mx*50}%;${o.avg>=0?'left':'right'}:50%"></i></span><span class="xv ${cls(o.avg)}">${o.avg>=0?'+':''}${T.fmt(o.avg,2)}%</span><span class="xc mut">${o.b}↑ ${o.r}↓</span></div>`).join('')}</div>
      ${OFP.sec?`<p class="mut" style="font-size:12.5px;margin:8px 0 0">Showing ${esc(OFP.sec)} only · <a class="link" href="javascript:void(0)" id="xclr">clear filter</a></p>`:''}</div>
      <div class="card"><div class="seg bttog" style="margin-bottom:10px"><button data-k="bullish" class="${OFP.bt==='bullish'?'on':''}">Bullish</button><button data-k="bearish" class="${OFP.bt==='bearish'?'on':''}">Bearish</button></div><div class="ofscr">${tb(top(OFP.bt))}</div></div>
      ${(()=>{const fc=fiiCard(FII,set);return fc.a})()}
      ${fiiCard(FII,set).b}</div>
     <p class="mut" style="font-size:12px;margin-top:12px">Not exchange order-book data: bias and score are derived from price and volume (price vs VWAP, close position in the day's range, estimated buy/sell delta, day change, price vs point of control and the 5-day trend, scaled by relative volume). ✓ means that stock's day high, low, last price and volume match NSE's official end-of-day file; ~ means prices match but our volume is lower than NSE's; ! means a price differs. R:R is the distance from the nearest order-block zone to the next support or resistance against a stop just beyond the zone. Click a stock for its chart. Educational use only, not investment advice.</p></div><div class="ofl-r vseg" id="oft"><span class="vl">Time frame</span>${Object.entries(TFN).map(([k,v])=>`<button data-k="${k}" class="${tf===k?'on':''}">${v[0]}</button>`).join('')}</div></div>${btCard(BT)}`;
    document.querySelectorAll('#oft button').forEach(b=>b.onclick=async()=>{OFP.tf=b.dataset.k;OFS.tf=b.dataset.k;OFP.sec=null;if(OFP.tf!=='1d'&&!TFD)TFD=await get('data/orderflow_tf.json','json');draw()});
    document.querySelectorAll('#ofu button').forEach(b=>b.onclick=()=>{OFP.u=b.dataset.k;OFP.sec=null;draw()});
    document.querySelectorAll('.fiitab button').forEach(b=>b.onclick=()=>{OFP.ft=b.dataset.k;draw()});
    document.querySelectorAll('.bttog button').forEach(b=>b.onclick=()=>{OFP.bt=b.dataset.k;draw()});
    alignSides('.ofl3','.ofgrid');
    document.querySelectorAll('.xr').forEach(e=>e.onclick=()=>{OFP.sec=OFP.sec===e.dataset.k?null:e.dataset.k;draw()});
    const c=$('#xclr');if(c)c.onclick=()=>{OFP.sec=null;draw()};
  };
  draw();
  clearTimeout(orderFlowPage._t);
  if(LVO)orderFlowPage._t=setTimeout(()=>{if(location.hash==='#/orderflow'){const y=scrollY;ofLive._c=null;orderFlowPage().then(()=>scrollTo(0,y))}},300000);
}

function fiiCard(F,set){
  if(!F)return {a:'',b:''};
  const st=F.stocks.filter(x=>!set||set.has(x.s)),g={};
  st.forEach(x=>{const k=x.m||'Other',o=g[k]=g[k]||{k,n:0,cr:0,w:0,dw:0,fw:0,up:0,dn:0};o.n++;if(x.cr!=null){o.cr+=x.cr;o.w+=x.mc;o.dw+=x.d*x.mc;o.fw+=x.fii*x.mc}if(x.d>0.05)o.up++;if(x.d<-0.05)o.dn++});
  const secs=Object.values(g).filter(o=>o.n>=2).sort((a,b)=>b.cr-a.cr);
  const withCr=st.filter(x=>x.cr!=null),adds=[...withCr].sort((a,b)=>b.cr-a.cr).slice(0,10),cuts=[...withCr].sort((a,b)=>a.cr-b.cr).slice(0,10);
  const money=v=>(v>0?'+':v<0?'−':'')+'₹'+T.fmt(Math.abs(v),0);
  const lst=a=>`<table class="peer"><thead><tr><th>Stock</th><th class="num">FII %</th><th class="num">Δ pp</th><th class="num">Est. ₹ cr</th></tr></thead><tbody>${a.map(x=>`<tr class="row" onclick="location.hash='#/stock/${esc(x.s)}/orderflow'"><td><b>${esc(x.s)}</b></td><td class="num">${T.fmt(x.fii,1)}</td><td class="num ${cls(x.d)}">${x.d>0?'+':''}${T.fmt(x.d,2)}</td><td class="num ${cls(x.cr)}">${money(x.cr)}</td></tr>`).join('')}</tbody></table>`;
  const ft=OFP.ft==='cut'?'cut':'add';
  const grp=`<div class="scroll fscroll"><table class="peer"><thead><tr><th>NSE group</th><th class="num">FII holding</th><th class="num">Change (pp)</th><th class="num">Est. value ₹ cr</th><th class="num">Stocks ↑ / ↓</th></tr></thead><tbody>${secs.map(o=>{const d=o.w?o.dw/o.w:null;return `<tr><td>${esc(o.k)}</td><td class="num">${o.w?T.fmt(o.fw/o.w,1)+'%':'–'}</td><td class="num ${cls(d)}">${d==null?'–':(d>0?'+':'')+T.fmt(d,2)}</td><td class="num ${cls(o.cr)}"><b>${money(o.cr)}</b></td><td class="num">${o.up} ↑ ${o.dn} ↓</td></tr>`}).join('')}</tbody></table></div>`;
  const note=`<p class="mut" style="font-size:12px;margin:10px 0 0"><b>How to read this.</b> Daily FII buying and selling by stock is not published. The only official stock-level view is the quarterly shareholding filing, so this compares the share of each company held by foreign investors in the latest quarter with the one before. The ₹ figure is that change × today's market cap: it is an estimate of value moved, and does not separate buying from price moves, new share issues or changes in other holders' stakes. The latest quarter can lag by up to 3 weeks after quarter end.</p>`;
  return {
    a:`<div class="card fiig"><h3>FII / FPI holding by NSE group <span class="mut" style="font-weight:400;font-size:12px">${esc(F.label)} vs ${esc(F.prev_label)} · ${st.length} stocks · quarterly</span></h3>${grp}</div>`,
    b:`<div class="card"><h3>FII / FPI holding by stock <span class="mut" style="font-weight:400;font-size:12px">${esc(F.label)} vs ${esc(F.prev_label)}</span></h3><div class="seg fiitab" style="margin-bottom:10px"><button data-k="add" class="${ft==='add'?'on':''}">Bullish</button><button data-k="cut" class="${ft==='cut'?'on':''}">Bearish</button></div>${lst(ft==='add'?adds:cuts)}${note}</div>`};
}
function btCard(B){
  if(!B)return `<div class="card" style="margin-top:14px"><h3>How reliable is the score?</h3><p class="mut">The back-test has not been run yet. Run the <b>Evening update</b> workflow (part "orderflow").</p></div>`;
  const rows=[];
  for(const w of ['21','63','126'])for(const h of ['21','5']){const x=B.win[w]&&B.win[w].h[h];if(x)rows.push([w,h,x])}
  const sig=x=>x.ic_t>=2?['pos','Predicts']:x.ic_t<=-2?['neg','Predicts the opposite']:['mut','No reliable edge'];
  const any=rows.some(r=>r[2].ic_t>=2);
  return `<div class="card" style="margin-top:14px"><h3>How reliable is the score? <span class="mut" style="font-weight:400;font-size:12px">back-test, ${esc(B.from)} to ${esc(B.to)} · ${B.stocks} liquid stocks · monthly</span></h3>
   <p style="margin:0 0 8px">${any?'<b class="pos">Some evidence</b> that the score ranks stocks by later returns; see the rows marked "Predicts".':'<b>No reliable edge found.</b> Stocks with a high score did not do reliably better than stocks with a low score.'} <span class="mut">The 5-minute version cannot be tested because only 5 sessions of 5-minute bars exist, so this tests the same method on daily bars.</span></p>
   <div class="scroll"><table class="peer"><thead><tr><th>Window</th><th>Looks ahead</th><th class="num">Rank IC</th><th class="num">t-stat</th><th class="num">Plain trailing return IC</th><th class="num">Lowest fifth</th><th class="num">Highest fifth</th><th>Verdict</th></tr></thead><tbody>${rows.map(([w,h,x])=>{const v=sig(x);return `<tr><td>${w} days</td><td>${h} days</td><td class="num">${T.fmt(x.ic,3)}</td><td class="num">${T.fmt(x.ic_t,2)}</td><td class="num">${T.fmt(x.ic_baseline,3)} <span class="mut">(t ${T.fmt(x.ic_baseline_t,1)})</span></td><td class="num ${cls(x.q[0])}">${T.fmt(x.q[0],2)}%</td><td class="num ${cls(x.q[4])}">${T.fmt(x.q[4],2)}%</td><td class="${v[0]}">${v[1]}</td></tr>`}).join('')}</tbody></table></div>
   ${(()=>{const l=B.win['126']&&B.win['126'].h['21'];if(!l||!l.bias)return '';const b=l.bias;return `<div class="card" style="margin:10px 0 0;background:var(--soft,transparent)"><b>Plain reading</b><ul class="mut" style="margin:6px 0 0 18px;line-height:1.6;font-size:13px"><li>Evidence is on the 3-month and 6-month windows, as a way to rank stocks for the <b>next month</b>. It is not a day or week timing tool: the 5-day tests show no reliable edge, and the 1D and 1W views here are not back-tested.</li><li>The score is close to plain momentum. Compare the Rank IC with the plain trailing-return column: when they are similar, the score adds little beyond "it went up".</li><li>Only the <b>bullish</b> label looked useful (later 21-day return ${T.fmt(b.bullish,2)}%, against ${T.fmt(b.neutral,2)}% neutral and ${T.fmt(b.bearish,2)}% bearish, 6-month window). A bearish label did not reliably do worse than neutral.</li><li>Results are flattered by survivorship bias, a strong 2022 to 2026 market for small caps and no trading costs, which matter a lot in microcaps.</li></ul></div>`})()}
   ${B.delivery?`<p style="margin:10px 0 0">Delivery % signal (last 21 sessions vs the stock's own earlier average): rank IC <b>${T.fmt(B.delivery.ic,3)}</b>, t-stat ${T.fmt(B.delivery.ic_t,2)} → ${B.delivery.ic_t>=2?'<b class="pos">predicts next-month return</b>':B.delivery.ic_t<=-2?'<b class="neg">predicts the opposite</b>':'no reliable edge'}.</p>`:''}
   <p class="mut" style="font-size:12px;margin-top:10px">Method: on each month-end the score is computed from data up to that day only, then compared with the return over the next 5 or 21 trading days across stocks. Rank IC is the correlation between score rank and later return rank (0.02 to 0.05 is typical for a real signal; t-stat of 2 or more means unlikely to be chance). "Lowest/highest fifth" are the average later returns of the fifth of stocks with the lowest and highest scores. The plain trailing-return column asks whether simply "it went up over the same window" does as well as the score. Today's index constituents are used, so survivorship bias flatters results, and no trading costs are deducted.</p></div>`;
}
// ---------- About & Support ----------
// Fill these in to show contact details on the About & Support page (empty ones are hidden)
const CONTACT={author:'',email:'the.analyst.cave@gmail.com',linkedin:''};
function aboutPage(){
  const c=CONTACT,lk=(u,t)=>`<a class="link" href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
  const faq=(q,a)=>`<details class="faq"><summary>${q}</summary><p>${a}</p></details>`;
  view.innerHTML=`<div class="rs" style="max-width:1240px;margin:0 auto;text-align:left">
   <h2 style="text-align:left">About</h2>
   <div class="abg"><div class="card ab1" style="margin-top:0"><h3>What this site is</h3>
    <p>Analyst Cave is a research platform for Indian stocks, mutual funds and ETFs. For stocks, it shows the market at a glance, gives each company a page with financials, valuation models and peer comparison, and adds order-flow and quantitative research tools. Full research covers all 2,600+ listed stocks. For funds, use the MF &amp; ETF switch in the menu: about 1,800 direct-plan mutual funds and 350+ ETFs, with returns, risk, fund details, holdings and a SIP calculator. All of it is calculated from public data.${c.author?` Built by ${esc(c.author)}.`:''}</p>
    <ul class="mut" style="margin:6px 0 0 18px;line-height:1.7">
     <li><b>Market Overview:</b> indices, top gainers and losers, an NSE-style index heatmap (Broad, Sectoral, Thematic and Strategy indices, 1D to 1Y, click an index to see its stocks) and a stocks-by-industry heatmap.</li>
     <li><b>Company Research:</b> overview, financials, valuation (DCF, P/B, multiples, DDM, residual income, asset based, NAV and a summary) and peers.</li>
     <li><b>Order Flow:</b> delivery percentage and price-volume pressure for each stock, with a back-test and a check of our data against NSE's daily file.</li>
     <li><b>On every stock, Quant tab:</b> volatility and VaR (GARCH), trend, factors, execution cost (VWAP / TWAP and impact cost), an option pricer (binomial tree, Black-Scholes) and a simulation tab (price paths and Monte Carlo pricing).</li>
     <li><b>Screener:</b> filter the stock list. <b>Data health:</b> whether each data file is fresh, whether the automatic updates ran and whether the models pass their own checks. A small <b>i</b> button beside each model explains what it is and how to read it.</li>
    </ul></div>
   <div class="card ab3" style="margin-top:0"><h3>Common questions</h3>
    ${faq('A number looks wrong for one stock','Most figures come straight from Yahoo Finance, which can be incomplete or restated for some companies, especially banks, lenders and recently merged companies. Check the company\'s own results and report the symbol so we can look at it.')}
    ${faq('The data looks old','Open the footer at the bottom of any page: it shows when data was last updated. Prices refresh once a day after the market closes. If a page looks stale, hard refresh your browser.')}
    ${faq('Why does a model say "low reliability"?','Every model has limits. A dividend model, for example, undervalues companies that pay out little of their profit, so it is flagged for them. Use the Summary tab to compare all models and untick the ones that do not suit the stock.')}
    ${faq('Are the prices live?','Prices refresh about every 5 minutes in market hours and follow the page you are on. Fundamentals, order flow and the quant models are built from end-of-day data, so the site is not for intraday trading decisions.')}
    ${faq('Do the quant models predict prices?','No. They are research tools. Where a method can be tested on data it was not built from (pairs selection and mean reversion, for example), the page shows the result, including when it shows no edge. A model that fits the past can still fail in the future, and back-tests use today\'s index members, which flatters results.')}
    ${faq('Why do the models sometimes say there is no edge?','That is deliberate. With hundreds of stocks and thousands of pairs, some patterns appear by luck, so the page compares each rule with random choices and with the index before calling anything an edge. A negative or neutral result is useful information.')}
    ${faq('Can I change the assumptions?','Yes. The default risk-free rate, equity risk premium and terminal growth are at the top of the Valuation tab, and every model has editable boxes for its own inputs. Edits inside a model last until you leave the page.')}
   </div>
   </div>
   <p class="mut" style="font-size:12px;margin-top:14px">Model values are estimates from public data. This is not investment advice.</p></div>`;
}

function contactPage(){
  const c=CONTACT,lk=(u,t)=>`<a class="link" href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
  const faq=(q,a)=>`<details class="faq"><summary>${q}</summary><p>${a}</p></details>`;
  view.innerHTML=`<div class="rs" style="max-width:1240px;margin:0 auto;text-align:left">
   <h2 style="text-align:left">Contact us</h2>
   <div class="abg"><div class="card ab4" style="margin-top:0"><h3>Contact</h3>
    <p>Found a wrong number, a bug, or have an idea? Write to us:</p>
    <ul style="margin:6px 0 0 18px;line-height:1.8">
     ${c.email?`<li>Email: ${lk('mailto:'+c.email+'?subject='+encodeURIComponent('Analyst Cave feedback'),c.email)}</li>`:''}
     ${c.linkedin?`<li>${lk(c.linkedin,'LinkedIn')}</li>`:''}
    </ul>
    <p class="mut" style="font-size:12.5px;margin-top:10px">When reporting a problem, please include the stock symbol, the tab you were on and a screenshot.</p></div>
   <div class="card ab2" id="disclaimer" style="margin-top:0"><h3>Disclaimer</h3>
    <p class="mut" style="font-size:13px;line-height:1.65;margin:0 0 8px"><b>For information and education only.</b> Analyst Cave is a research and learning tool. Nothing on this site is investment advice, a recommendation, a solicitation or an offer to buy or sell any security, and nothing here is a research report or personalised advice under SEBI regulations.</p>
    <ul class="mut" style="font-size:13px;line-height:1.65;margin:0 0 0 18px">
     <li><b>Estimates, not forecasts.</b> Fair values, scenario cases, scores and labels such as bullish or bearish come from mechanical models that rest on assumptions. They are not predictions and can be wrong. Past performance and back-tested results do not guarantee future results.</li>
     <li><b>Data may be wrong or late.</b> Figures come from public sources such as Yahoo Finance and NSE and are processed automatically. They can be delayed, incomplete, restated or inaccurate, and are provided as they are, without any warranty.</li>
     <li><b>Your assumptions matter.</b> Where you edit inputs, the outputs reflect your own assumptions and not any view of this site.</li>
     <li><b>Risk.</b> Investing in equities involves risk, including the loss of your capital. Do your own research and consult a qualified, registered adviser before you act.</li>
     <li><b>No liability.</b> To the fullest extent permitted by law, the author accepts no responsibility for any loss arising from the use of this site or reliance on it.</li>
     <li><b>Personal project.</b> This is an independent project. Views and models here are the author's own and do not represent any employer or other organisation.</li>
    </ul></div>
   </div>
   <p class="mut" style="font-size:12px;margin-top:14px">Model values are estimates from public data. This is not investment advice.</p></div>`;
  if(/disclaimer/i.test(location.hash))setTimeout(()=>{const d=document.getElementById('disclaimer');if(d)d.scrollIntoView({behavior:'smooth',block:'start'})},60);
}

// ---------- daily quote ----------
const QUOTES=[
["Price is what you pay. Value is what you get.","Warren Buffett"],
["Be fearful when others are greedy, and greedy when others are fearful.","Warren Buffett"],
["The stock market is a device for transferring money from the impatient to the patient.","Warren Buffett"],
["Risk comes from not knowing what you are doing.","Warren Buffett"],
["It is far better to buy a wonderful company at a fair price than a fair company at a wonderful price.","Warren Buffett"],
["Time is the friend of the wonderful business, the enemy of the mediocre.","Warren Buffett"],
["Rule No. 1: Never lose money. Rule No. 2: Never forget Rule No. 1.","Warren Buffett"],
["Opportunities come infrequently. When it rains gold, put out the bucket, not the thimble.","Warren Buffett"],
["The four most dangerous words in investing are: this time it is different.","Sir John Templeton"],
["Bull markets are born on pessimism, grow on skepticism, mature on optimism and die on euphoria.","Sir John Templeton"],
["The investor's chief problem, and even his worst enemy, is likely to be himself.","Benjamin Graham"],
["In the short run, the market is a voting machine. In the long run, it is a weighing machine.","Benjamin Graham"],
["The intelligent investor is a realist who sells to optimists and buys from pessimists.","Benjamin Graham"],
["Know what you own, and know why you own it.","Peter Lynch"],
["Behind every stock is a company. Find out what it is doing.","Peter Lynch"],
["The key to making money in stocks is not to get scared out of them.","Peter Lynch"],
["Far more money has been lost by investors preparing for corrections than has been lost in corrections themselves.","Peter Lynch"],
["Invert, always invert.","Charlie Munger"],
["The big money is not in the buying and selling, but in the waiting.","Charlie Munger"],
["The first rule of compounding: never interrupt it unnecessarily.","Charlie Munger"],
["Investing is the intersection of economics and psychology.","Seth Klarman"],
["You can't predict. You can prepare.","Howard Marks"],
["Being too far ahead of your time is indistinguishable from being wrong.","Howard Marks"],
["Don't look for the needle in the haystack. Just buy the haystack.","John Bogle"],
["The stock market is a giant distraction from the business of investing.","John Bogle"],
["He who lives by the crystal ball will eat shattered glass.","Ray Dalio"],
["An investment in knowledge pays the best interest.","Benjamin Franklin"],
["The stock market is filled with people who know the price of everything, but the value of nothing.","Philip Fisher"]];
function dailyQuote(){
  const el=document.getElementById('quote');if(!el)return;
  const d=new Date(),day=Math.floor((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(d.getFullYear(),0,0))/864e5);
  const [t,a]=QUOTES[(day+d.getFullYear())%QUOTES.length];
  el.innerHTML=`<button type="button" class="qbtn" aria-expanded="false" title="Thought of the day"><span class="qi">✦</span><span class="ql">Thought of the day</span></button><div class="qpop" hidden><p>“${esc(t)}”</p><b>${esc(a)}</b></div>`;
  const bt=el.querySelector('.qbtn'),pp=el.querySelector('.qpop');
  const shut=()=>{pp.hidden=true;bt.setAttribute('aria-expanded','false')};
  bt.onclick=e=>{e.stopPropagation();if(!pp.hidden){shut();return}
    pp.hidden=false;bt.setAttribute('aria-expanded','true');place();requestAnimationFrame(place)};
  // place the popup beside the button; measured after it is shown, and corrected against where it really landed (a transformed ancestor would otherwise shift it on the first open)
  const place=()=>{
    if(pp.hidden)return;
    const r=bt.getBoundingClientRect(),w=Math.min(340,window.innerWidth-24);
    pp.style.cssText=`position:fixed;width:${w}px;left:0;top:0;bottom:auto;right:auto`;
    const h=pp.offsetHeight,wide=window.innerWidth>=861;
    const nu=document.documentElement.dataset.ui==='new',vw=document.documentElement.clientWidth;   // New: the button is at the top right, so the box opens below it and inside the screen
    const L=wide&&!nu?r.right+18:Math.max(12,Math.min(nu?r.right-w:r.left,vw-w-12)),Tp=wide&&!nu?Math.max(12,Math.min(window.innerHeight-h-12,r.bottom-h)):r.bottom+8;
    pp.style.left=L+'px';pp.style.top=Tp+'px';
    const q=pp.getBoundingClientRect();
    if(Math.abs(q.left-L)>1||Math.abs(q.top-Tp)>1){pp.style.left=(L-(q.left-L))+'px';pp.style.top=(Tp-(q.top-Tp))+'px'}
  };
  window.addEventListener('resize',place);
  document.addEventListener('pointerdown',e=>{if(!pp.hidden&&!el.contains(e.target))shut()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')shut()});
}
dailyQuote();
(function(){const b=document.getElementById('sbtog');if(!b)return;let c=false;try{c=localStorage.getItem('tl_sbc')==='1'}catch(e){}document.body.classList.toggle('sbc',c);b.onclick=()=>{c=!document.body.classList.contains('sbc');document.body.classList.toggle('sbc',c);try{localStorage.setItem('tl_sbc',c?'1':'0')}catch(e){}b.title=c?'Expand menu':'Collapse menu';setTimeout(()=>window.dispatchEvent(new Event('resize')),60)}})();

// ---------- search suggestions ----------

async function mfSearchItems(q,ne,nf){
  q=q.toLowerCase();
  if(!window.MFQ){window.MFQ={f:[],e:[]};try{const [I,E]=await Promise.all([get('data/mf/index.json','json'),get('data/mf/etf.json','json')]);MFQ.f=((I&&I.rows)||[]).filter(r=>r.p==='D'&&!r.x);MFQ.e=(E&&E.rows)||[]}catch(x){}}
  const tk=q.split(/\s+/),hit=n=>tk.every(t=>n.includes(t));
  const e=MFQ.e.filter(r=>hit((r.s+' '+r.n).toLowerCase())).sort((x,y)=>(x.s.toLowerCase().startsWith(q)?0:1)-(y.s.toLowerCase().startsWith(q)?0:1)||(y.tv||0)-(x.tv||0)).slice(0,ne).map(r=>({symbol:'ETF',company:r.s+' · '+r.n,h:'#/etf/'+r.s}));
  const f=MFQ.f.filter(r=>(ne>0||!/\bETFs?\b/i.test(r.k||''))&&hit(r.n.toLowerCase())).sort((x,y)=>(x.n.toLowerCase().startsWith(q)?0:1)-(y.n.toLowerCase().startsWith(q)?0:1)||(y.y3??-1e9)-(x.y3??-1e9)).slice(0,nf).map(r=>({symbol:'MF',company:r.n.replace(/ - (Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,''),h:'#/mf/'+r.c,sub:(r.a||'').replace(/ Mutual Fund$/i,'')}));
  return e.concat(f);
}
// New fund offers (NFOs) card for the Fund research page: open now and upcoming, from AMFI's NFO listing (data/mf/nfo.json)
// AMFI gives codes in order, so a low code with a recent first NAV is an old fund whose saved history was cut, not a new launch
const NFO_CODE0=(R,cut)=>{const a=R.filter(r=>r.inc&&r.inc<cut).map(r=>+r.c).sort((x,y)=>x-y);return a.length?a[Math.floor(a.length*.97)]:0};
function nfoSplit(NF){
  const td=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),rows=(NF&&NF.rows)||[];
  const o=rows.filter(r=>r.open&&r.close&&r.open<=td&&r.close>=td).sort((a,b)=>a.close.localeCompare(b.close)||a.name.localeCompare(b.name));
  const u=rows.filter(r=>r.open&&r.open>td).sort((a,b)=>a.open.localeCompare(b.open)||a.name.localeCompare(b.name));
  // closed in the last 6 months. Offers we saw on AMFI's list have exact dates; AMFI removes closed offers, so older ones come from the fund list by the date of their first NAV
  const c0=new Date(td+'T00:00:00Z');c0.setUTCMonth(c0.getUTCMonth()-6);const cut=c0.toISOString().slice(0,10),nk=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const IR=((NF&&NF._ix)||[]).filter(r=>!r.x),fund={};IR.forEach(r=>{const k=nk(r.n);if(!fund[k]||r.p==='D')fund[k]=r});
  const code0=NFO_CODE0(IR,cut),c=rows.filter(r=>r.close&&r.close<td&&r.close>=cut).map(r=>Object.assign({at:r.close,fund:fund[nk(r.name)]},r)),seen=new Set(rows.map(r=>nk(r.name)));
  Object.values(fund).forEach(r=>{if(r.inc>=cut&&r.inc<=td&&+r.c>code0&&!seen.has(nk(r.n)))c.push({at:r.inc,fund:r,name:r.n,amc:r.a,category:r.k,nav1:r.inc})});
  c.sort((a,b)=>b.at.localeCompare(a.at)||a.name.localeCompare(b.name));
  return {td,o,u,c};
}
function nfoClosed(list,td){
  if(!list.length)return '<p class="mut" style="margin:0;padding:14px 16px">No offer has closed in the last 6 months.</p>';
  const fd=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'}),dd=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/864e5);
  return list.map((r,i)=>{
    const n=dd(td,r.at),cat=(r.category||'').split(' - ').pop(),amc=(r.amc||'').replace(/ Mutual Fund$/i,''),f=r.fund;
    const meta=[amc,cat,f?'NAV ₹'+T.fmt(f.nav,2):''].filter(Boolean).map(esc).join(' · '),h=r.nav1?'#/mf/'+f.c:'#/nfo/'+r.id;
    return `<div style="display:flex;gap:12px;align-items:center;padding:10px 16px;${i?'border-top:1px solid var(--bd,#e5e7eb)':''}"><span class="tag">${r.nav1?'Launched':'Closed'}</span><span style="flex:1;min-width:0"><a href="${esc(h)}" style="color:var(--t);text-decoration:none"><b>${esc(r.name)}</b></a><div class="k">${meta}${f&&!r.nav1?` · <a href="#/mf/${esc(f.c)}">Fund page</a>`:''}${r.sid?` · <a href="${esc(r.sid)}" target="_blank" rel="noopener" style="white-space:nowrap">Offer document</a>`:''}</div></span><span class="num" style="text-align:right;white-space:nowrap">${r.nav1?'First NAV '+fd(r.at):fd(r.open)+' – '+fd(r.close)}<div class="k">${r.nav1?n+' days ago':n===1?'closed yesterday':'closed '+n+' days ago'}</div></span></div>`}).join('');
}
function nfoRows(list,td,upcoming){
  const MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],fd=d=>d?(+d.slice(8,10))+' '+MO[+d.slice(5,7)-1]:'',dd=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/864e5);
  if(!list.length)return `<p class="mut" style="margin:0;padding:14px 16px">${upcoming?'No upcoming NFOs are listed yet.':'No NFO is open for subscription today.'}</p>`;
  return list.map(r=>{
    const n=upcoming?dd(r.open,td):dd(r.close,td),when=upcoming?(n===1?'opens tomorrow':'opens in '+n+' days'):(n===0?'closes today':n===1?'closes tomorrow':'closes in '+n+' days');
    const cat=(r.category||'').split(' - ').pop(),amc=(r.amc||'').replace(/ Mutual Fund$/i,''),mn=r.min!=null?'Min ₹'+r.min.toLocaleString('en-IN'):'';
    const meta=[amc,cat,mn].filter(Boolean).map(esc).join(' · ');
    return `<div style="display:flex;gap:12px;align-items:center;padding:10px 16px;border-top:1px solid var(--bd,#e5e7eb)"><span class="tag">NFO</span><span style="flex:1;min-width:0"><a href="#/nfo/${esc(r.id)}" style="color:var(--t);text-decoration:none"><b>${esc(r.name)}</b></a><div class="k">${meta}${r.sid?` · <a href="${esc(r.sid)}" target="_blank" rel="noopener" style="white-space:nowrap">Offer document</a>`:''}</div></span><span class="num" style="text-align:right;white-space:nowrap">${fd(r.open)} – ${fd(r.close)}<div class="k"${!upcoming&&n<=1?' style="color:#dc2626"':''}>${when}</div></span></div>`}).join('').replace('border-top:1px solid var(--bd,#e5e7eb)','');
}
function nfoCard(NF){
  const head=(c)=>`<div><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 8px"><h3 style="margin:0">New fund offers</h3>${c||''}</div>`;
  if(!NF||!NF.rows)return head()+'<div class="card" style="padding:14px 16px;margin:0"><p class="mut" style="margin:0">The NFO list is not loaded yet. Run the <b>Morning and afternoon update</b> workflow (part "nfo") in Actions, then refresh.</p></div></div>';
  const S=nfoSplit(NF);
  return head(`<div class="seg" id="nfot"><button data-t="o" class="on">Open now (${S.o.length})</button><button data-t="u">Upcoming (${S.u.length})</button><button data-t="c">Recently closed (${S.c.length})</button></div>`)
    +`<div class="card" id="nfob" style="padding:0;margin:0;max-height:430px;overflow-y:auto">${nfoRows(S.o,S.td,false)}</div><p class="mut" style="font-size:12px;margin:8px 0 0">Source: AMFI's new fund offer listing, updated ${esc(String(NF.at||'').slice(0,16).replace('T',' '))} UTC. Dates are as filed by the fund houses. Read the offer document before investing. For information only, not investment advice.<span id="nfon" hidden> Recently closed covers 6 months. AMFI removes an offer once it closes, so offers closed before mid-December 2026 are shown as Launched, with the date of the fund's first NAV instead of the offer dates. Older closed-ended plans (FMPs) are not included.</span></p></div>`;
}
function nfoWire(out,NF){
  const t=out.querySelector('#nfot'),b=out.querySelector('#nfob');if(!t||!b)return;
  const S=nfoSplit(NF);
  t.querySelectorAll('button').forEach(x=>x.onclick=()=>{t.querySelectorAll('button').forEach(y=>y.classList.toggle('on',y===x));const k=x.dataset.t,up=k==='u',nt=out.querySelector('#nfon');if(nt)nt.hidden=k!=='c';b.innerHTML=k==='c'?nfoClosed(S.c,S.td):nfoRows(up?S.u:S.o,S.td,up);b.scrollTop=0});
}
const FT={};
function ftRow(x,sub){return `<tr><td style="text-align:left"><a href="#/mf/${esc(x.c)}">${esc(x.n)}</a><div class="k">${sub(x)}</div></td><td class="num">${mfPc(x.y1)}</td><td class="num">${mfPc(x.y3)}</td><td class="num">${mfPc(x.y5)}</td></tr>`}
function ftBody(id){
  const f=FT[id],L=f.k?f.L.slice().sort((a,b)=>{const x=f.k==='n'?(a.n||'').toLowerCase():a[f.k],y=f.k==='n'?(b.n||'').toLowerCase():b[f.k];
    if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return -1;const c=f.k==='n'?x.localeCompare(y):x-y;return f.d*c}):f.L;
  return L.slice(0,f.open?L.length:f.n).map(x=>ftRow(x,f.sub)).join('')
}
function fundTbl(title,L,sub,n,id){
  FT[id]={L,sub,n,open:false,k:null,d:-1};
  const th=(k,l,left)=>`<th class="${left?'':'num '}sortable" data-ft="${id}" data-k="${k}" style="${left?'text-align:left;':''}cursor:pointer" title="Click to sort">${l}<span class="ar"></span></th>`;
  return `<div class="card" style="padding:0"><h3 style="margin:0;padding:14px 16px 8px">${title}</h3><div class="scroll"><table class="peer"><thead><tr>${th('n','Fund',1)}${th('y1','1Y')}${th('y3','3Y (CAGR)')}${th('y5','5Y (CAGR)')}</tr></thead><tbody id="${id}">${ftBody(id)}</tbody></table></div>${L.length>n?`<div style="padding:8px 16px 12px"><button class="btn" data-more="${id}" style="cursor:pointer">Show all ${L.length}</button></div>`:''}</div>`
}
function ftWire(box){
  box.querySelectorAll('th[data-ft]').forEach(th=>th.onclick=()=>{
    const id=th.dataset.ft,f=FT[id],k=th.dataset.k;
    if(f.k===k)f.d*=-1;else{f.k=k;f.d=k==='n'?1:-1}
    box.querySelector('#'+id).innerHTML=ftBody(id);
    th.closest('tr').querySelectorAll('th').forEach(h=>{h.removeAttribute('data-ts')});th.setAttribute('data-ts',f.d<0?'desc':'asc')});
  box.querySelectorAll('[data-more]').forEach(bt=>bt.onclick=()=>{const id=bt.dataset.more,f=FT[id];f.open=!f.open;box.querySelector('#'+id).innerHTML=ftBody(id);bt.textContent=f.open?'Show fewer':'Show all '+f.L.length})
}
async function nfoPage(id){
  view.innerHTML='<div class="card"><p class="mut">Loading…</p></div>';
  const NF=await get('data/mf/nfo.json','json').catch(()=>null),r=NF&&NF.rows&&NF.rows.find(x=>String(x.id)===String(id));
  const crumb='<div class="crumb"><a href="#/fundresearch">Fund research</a> › New fund offers</div>';
  if(!r){view.innerHTML=crumb+'<div class="card"><h3>NFO not found</h3><p class="mut">This offer is no longer in the list. It may have closed, or the list has not been refreshed yet.</p><p><a href="#/fundresearch">Back to Fund research</a></p></div>';return}
  const MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],fd=d=>d?(+d.slice(8,10))+' '+MO[+d.slice(5,7)-1]+' '+d.slice(0,4):'–';
  const td=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),dd=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/864e5);
  let st,stc,when;
  if(r.open&&r.open>td){st='Upcoming';stc='#2563eb';const n=dd(r.open,td);when=n===1?'opens tomorrow':'opens in '+n+' days'}
  else if(r.close&&r.close>=td){st='Open now';stc='#16a34a';const n=dd(r.close,td);when=n===0?'closes today':n===1?'closes tomorrow':'closes in '+n+' days'}
  else{st='Closed';stc='#6b7280';when='closed on '+fd(r.close)}
  const cat=(r.category||'').split(' - ').pop(),amc=(r.amc||'').replace(/ Mutual Fund$/i,'');
  let prog='';
  if(r.open&&r.close&&r.close>r.open){const tot=Math.max(1,dd(r.close,r.open)+1),done=Math.min(tot,Math.max(0,dd(td,r.open)+1)),pc=st==='Upcoming'?0:st==='Closed'?100:Math.round(done/tot*100);
    prog=`<div style="margin:12px 0 0"><div style="height:6px;border-radius:3px;background:var(--bd,#e5e7eb);overflow:hidden"><div style="height:100%;width:${pc}%;background:${stc}"></div></div><div class="k" style="margin-top:4px">${st==='Upcoming'?'Offer period: '+tot+' days':st==='Closed'?'Offer period ended':'Day '+done+' of '+tot+' of the offer period'}</div></div>`}
  const t=(k,v,sub)=>`<div class="stat"><div class="k">${k}</div><div class="sv">${v}</div>${sub?`<div class="k">${sub}</div>`:''}</div>`;
  const tiles=[t('Offer opens',fd(r.open)),t('Offer closes',fd(r.close),r.early&&r.early!==r.close?'earliest closure '+fd(r.early):''),
    t('Offer price',r.price!=null?'₹'+T.fmt(r.price,2):'–','per unit'),t('Minimum investment',r.min!=null?'₹'+r.min.toLocaleString('en-IN'):'–',r.min==null&&r.min_text?esc(r.min_text):'')].join('');
  const facts=[['Fund house',r.amc],['Scheme type',r.type],['Category',r.category],['Benchmark',r.benchmark],['Fund manager(s)',r.managers],['Riskometer',r.risk],['Exit load',r.exit_load||r.load],['Expense ratio',r.expense]].filter(x=>x[1]).map(x=>`<tr><td class="mut" style="width:160px;vertical-align:top">${x[0]}</td><td>${esc(x[1])}</td></tr>`).join('');
  const links=[r.sid?`<a href="${esc(r.sid)}" target="_blank" rel="noopener">Offer document (PDF)</a>`:'',r.site?`<a href="${esc(/^https?:/i.test(r.site)?r.site:'https://'+r.site)}" target="_blank" rel="noopener">Fund house website</a>`:'',r.url?`<a href="${esc(r.url)}" target="_blank" rel="noopener">AMFI listing</a>`:''].filter(Boolean).join(' · ');
  view.innerHTML=crumb+`<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">${esc(r.name)}</h2><span class="tag" style="background:${stc};color:#fff">${st}</span></div><p class="mut" style="margin:6px 0 0">${esc([amc,cat].filter(Boolean).join(' · '))}${when?' · '+when:''}</p>${prog}</div>
  <div class="stats" style="margin:0 0 10px">${tiles}</div>
  ${r.objective?`<div class="card"><h3>Investment objective</h3><p style="margin:0;line-height:1.55">${esc(r.objective)}</p></div>`:''}
  <div class="card"><h3>Scheme details</h3><table style="width:100%;border-collapse:collapse"><tbody>${facts||'<tr><td class="mut">No further details were filed.</td></tr>'}</tbody></table>${links?`<p style="margin:12px 0 0">${links}</p>`:''}</div>
  ${r.allocation&&r.allocation.length?`<div class="card" style="padding:0"><h3 style="margin:0;padding:14px 16px 8px">Asset allocation <span class="tag">from the offer document</span></h3><table class="peer"><thead><tr><th style="text-align:left">Instrument</th><th class="num">Allocation range</th></tr></thead><tbody>${r.allocation.map(a=>`<tr><td style="text-align:left">${esc(a.instrument)}</td><td class="num">${esc(a.range)}</td></tr>`).join('')}</tbody></table></div>`:''}
  <div id="nfo-sim"></div>
  <p class="mut" style="font-size:12px">Source: AMFI's new fund offer listing, updated ${esc(String(NF.at||'').slice(0,16).replace('T',' '))} UTC. Dates and terms are as filed by the fund house, so read the offer document before investing. For information only, not investment advice.</p>`;
  // existing funds in the same category, for comparison (direct plans, best 3-year return first)
  try{
    const IX=await get('data/mf/index.json','json'),key=(r.category||'').split(' - ').pop().trim().toLowerCase().replace(/^fund of funds scheme \(domestic\)$/,'fof domestic').replace(/^fund of funds investing overseas$/,'fof overseas').replace(/^(sectoral|thematic) fund$/,'sectoral/ thematic').replace(/^elss.*/,'elss tax saver fund');
    if(!IX||!key||location.hash.indexOf('#/nfo/'+id)!==0)return;
    const box=document.getElementById('nfo-sim');if(!box)return;
    const D=IX.rows.filter(x=>x.p==='D'&&!x.x),C=D.filter(x=>(x.k||'').split(' - ').pop().trim().toLowerCase()===key);
    const med=(a)=>{a=a.filter(v=>v!=null&&isFinite(v)).sort((x,y)=>x-y);if(!a.length)return null;const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2};
    const st3=(k,v,sub)=>`<div class="stat"><div class="k">${k}</div><div class="sv">${v}</div>${sub?`<div class="k">${sub}</div>`:''}</div>`;
    const pcs=v=>v==null?'–':mfPc(v);
    let h='';
    if(C.length){
      const w3=C.filter(x=>x.y3!=null),by=w3.length?'y3':'y1',lab=by==='y3'?'3-year':'1-year';
      const top=C.filter(x=>x[by]!=null).sort((a,b)=>b[by]-a[by]);
      h+=`<div class="card"><h3>How the category has done <span class="tag">${esc(cat)}</span></h3><div class="stats" style="margin:0 0 6px">${st3('Funds in category',C.length,'direct plans')}${st3('Median 1Y return',pcs(med(C.map(x=>x.y1))))}${st3('Median 3Y CAGR',pcs(med(C.map(x=>x.y3))),w3.length+' funds with 3 years')}${st3('Median 5Y CAGR',pcs(med(C.map(x=>x.y5))))}${st3('Typical volatility',med(C.map(x=>x.vol))!=null?T.fmt(med(C.map(x=>x.vol)),1)+'%':'–','median, annualised')}${st3('Typical worst fall',med(C.map(x=>x.dd))!=null?T.fmt(med(C.map(x=>x.dd)),1)+'%':'–','median max drawdown')}</div><p class="mut" style="font-size:12px;margin:6px 0 0">A new fund has no track record of its own. These are the funds it will be compared with.${w3.length?'':' None of them has a 3-year record yet, so they are ranked by 1-year return.'}</p></div>`;
      if(top.length)h+=fundTbl('Top funds in this category by '+lab+' return',top,r=>esc((r.a||'').replace(/ Mutual Fund$/i,'')),6,'topc');
    }
    const an=(r.amc||'').trim().toLowerCase(),AL=an?D.filter(x=>(x.a||'').trim().toLowerCase()===an):[],A=AL.filter(x=>x.y3!=null).sort((a,b)=>b.y3-a.y3);
    if(A.length)h+=fundTbl('Other funds from '+(amc||r.amc)+' <span class="tag">'+AL.length+' direct plans, '+A.length+' with a 3-year record</span>',A,r=>esc((r.k||'').split(' - ').pop()),6,'amcf')+`<p class="mut" style="font-size:12px;margin:-4px 0 10px">Ranked by 3-year return. Shows how the fund house has run its existing schemes.</p>`;
    box.innerHTML=h;
    ftWire(box);
  }catch(e){}
}
function fundResearch(){
  view.innerHTML=`<div class="rs"><h2>Fund research</h2><p class="mut">Search any mutual fund by name or fund house</p><div class="rsbox"><input id="fr-q" placeholder="e.g. HDFC Flexi Cap, Parag Parikh" autocomplete="off"></div></div><div class="frgrid" id="fr-r"></div>`;
  const q=$('#fr-q'),out=$('#fr-r');q.focus();
  const show=items=>{out.innerHTML=items.length?`<div class="card" style="padding:6px 0;grid-column:1/-1;max-width:720px;width:100%;justify-self:center">${items.map(u=>`<a class="sgi" href="${esc(u.h)}" style="display:flex;gap:12px;align-items:center;padding:10px 16px;text-decoration:none;color:var(--t)"><span class="tag">${esc(u.symbol)}</span><span style="flex:1;min-width:0"><b>${esc(u.company)}</b>${u.sub?`<div class="k">${esc(u.sub)}</div>`:''}</span></a>`).join('')}</div>`:'<p class="mut" style="grid-column:1/-1;text-align:center">No fund matches that search.</p>'};
  let t;q.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(async()=>{const v=q.value.trim();if(!v){out.innerHTML='';return}const r=await mfSearchItems(v,0,24);if(q.value.trim()===v)show(r)},120)});
  let cur=-1;const rowsEl=()=>[...out.querySelectorAll('a.sgi')],mark=()=>{rowsEl().forEach((el,i)=>{el.classList.toggle('on',i===cur);if(i===cur)el.scrollIntoView({block:'nearest'})})};
  new MutationObserver(()=>{cur=-1}).observe(out,{childList:true});
  q.addEventListener('keydown',e=>{const L=rowsEl();if(!L.length)return;if(e.key==='ArrowDown'){cur=Math.min(L.length-1,cur+1);mark();e.preventDefault()}else if(e.key==='ArrowUp'){cur=Math.max(0,cur-1);mark();e.preventDefault()}else if(e.key==='Enter'){const t=L[cur>=0?cur:0];if(t){e.preventDefault();location.hash=t.getAttribute('href')}}});
  (async()=>{if(q.value.trim())return;
    const [NF,IX]=await Promise.all([get('data/mf/nfo.json','json').catch(()=>null),get('data/mf/index.json','json').catch(()=>null)]);if(NF&&IX)NF._ix=IX.rows;if(q.value.trim())return;
    out.innerHTML=`<div style="grid-column:1/-1;max-width:980px;width:100%;justify-self:center">${nfoCard(NF)}</div>`;
    nfoWire(out,NF)})();
}
function attachSuggest(inp){
  if(!inp)return;const wrap=inp.parentElement;wrap.classList.add('sgw');
  const box=document.createElement('div');box.className='sgl';box.hidden=true;wrap.appendChild(box);
  let items=[],cur=-1;
  const go=sym=>{box.hidden=true;inp.value='';inp.blur();location.hash=sym.charAt(0)==='#'?sym:'#/stock/'+sym};
  const paint=()=>{box.innerHTML=items.map((u,i)=>`<div class="sgi${i===cur?' on':''}" data-s="${esc(u.h||u.symbol)}"><b>${esc(u.symbol)}</b><span>${esc(u.company)}</span></div>`).join('');box.hidden=!items.length;place()};
  const place=()=>{   // on phones the list is pinned to the screen so no card or sticky bar can cover it
    if(window.innerWidth<=860&&!box.hidden){const r=inp.getBoundingClientRect();box.style.cssText=`position:fixed;left:${Math.max(8,r.left)}px;width:${Math.min(window.innerWidth-16,r.width)}px;right:auto;top:${r.bottom+6}px;z-index:9999;max-height:50vh;overflow-y:auto`}
    else box.style.cssText=''};
  const one=()=>inp.id==='search'&&document.documentElement.dataset.ui==='new';   // the New design has one search for stocks and funds
  const findMF=async()=>{const q=inp.value.trim().toLowerCase();if(!q){items=[];cur=-1;paint();return}
    const r=await mfSearchItems(q,MODE.cur==='e'?8:0,MODE.cur==='e'?0:8);if(inp.value.trim().toLowerCase()!==q)return;items=r;cur=items.length?0:-1;paint()};
  let IXL=null;const ixItems=q=>{if(q.length<2)return [];if(!IXL){IXL=Object.keys(IXF);get('data/index_heat.json','json').then(h=>{if(h&&h.groups)Object.values(h.groups).forEach(g=>g.forEach(r=>{if(!/^nifty bank$/i.test(r.n)&&!IXL.some(x=>x.toLowerCase()===r.n.toLowerCase()))IXL.push(r.n)}));if(inp.value)find()})}
    const w=q.split(/\s+/).filter(Boolean),f=n=>n.toUpperCase();return IXL.filter(n=>w.every(x=>f(n).includes(x)||f(n).replace(/\s/g,'').includes(x))).sort((a,b)=>(f(a)===q?0:f(a).startsWith(q)?1:2)-(f(b)===q?0:f(b).startsWith(q)?1:2)).slice(0,4).map(n=>({symbol:n,company:'Index',h:ixHref(n)}))};
  const find=()=>{if(!one()&&(MODE.cur==='m'||MODE.cur==='e'))return findMF();const q=inp.value.trim().toUpperCase();if(!q){items=[];cur=-1;paint();return}
    const U=D.uni||[];const sc=u=>{const s=u.symbol.toUpperCase(),c=(u.company||'').toUpperCase();return s===q?0:s.startsWith(q)?1:c.startsWith(q)?2:s.includes(q)?3:c.includes(q)?4:9};
    items=U.map(u=>[sc(u),u]).filter(x=>x[0]<9).sort((x,y)=>x[0]-y[0]||x[1].symbol.localeCompare(y[1].symbol)).slice(0,6).map(x=>x[1]);{const I=ixItems(q),ex=items.length&&items[0].symbol.toUpperCase()===q;items=/^(NIFTY|SENSEX|BANK ?N)/.test(q)&&!ex?I.concat(items).slice(0,7):items.concat(I.slice(0,2))}cur=items.length?0:-1;paint();
    if(q.length>=3)mfSearchItems(q,2,3).then(r=>{if((MODE.cur!=='s'&&!one())||inp.value.trim().toUpperCase()!==q||!r.length)return;items=items.concat(r).slice(0,8);if(cur<0)cur=0;paint()})};
  inp.addEventListener('input',find);
  inp.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){cur=Math.min(items.length-1,cur+1);paint();e.preventDefault()}else if(e.key==='ArrowUp'){cur=Math.max(0,cur-1);paint();e.preventDefault()}else if(e.key==='Enter'&&items[cur]){e.preventDefault();go(items[cur].h||items[cur].symbol)}else if(e.key==='Escape'){box.hidden=true}});
  const pick=e=>{const t=e.target.closest('.sgi');if(t&&!box.hidden){e.preventDefault();go(t.dataset.s)}};
  box.addEventListener('pointerdown',pick);box.addEventListener('mousedown',pick);box.addEventListener('touchstart',pick,{passive:false});
  window.addEventListener('resize',place);
  inp.addEventListener('blur',()=>setTimeout(()=>box.hidden=true,250));
  inp.addEventListener('focus',()=>{if(inp.value)find()});
}

// ---------- market ----------
function heat(){
  const g={};Object.values(D.rsk).filter(r=>!D.ext.has(r.symbol)).forEach(r=>{const v=T.num(r.ret_1m);if(v==null||(T.num(r.traded_cr)||0)<1)return;const ind=(D.met[r.symbol]||{}).industry||(D.uni.find(u=>u.symbol===r.symbol)||{}).industry;if(!ind)return;(g[ind]=g[ind]||[]).push(v)});
  const med=a=>{a=a.slice().sort((x,y)=>x-y);const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2};
  const rows=Object.entries(g).filter(([k,a])=>a.length>=3).map(([k,a])=>({k,v:med(a),n:a.length})).sort((a,b)=>b.v-a.v);
  if(!rows.length)return '';
  const mx=Math.max(8,...rows.map(r=>Math.abs(r.v)));
  const col=v=>{const a=Math.min(1,Math.abs(v)/mx)*.75+.1;return v>=0?`rgba(18,160,90,${a})`:`rgba(220,60,60,${a})`};
  return `<div class="card"><h3>Sector heatmap<span class="mut" style="font-weight:400;font-size:12px">median 1-month return by industry · click to open in screener</span></h3><div class="heat">${rows.map(r=>`<a class="ht" data-ind="${esc(r.k)}" style="background:${col(r.v)}"><b>${esc(r.k)}</b><span>${r.v>=0?'+':''}${T.fmt(r.v,1)}%</span><small>${r.n} stocks</small></a>`).join('')}</div></div>`;
}
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('.ht');if(a){FILT.ind=a.dataset.ind;FILT.q='';FILT.rel='all';location.hash='#/screener'}});

async function marketLegacy(){
  const m=D.mkt,b=await table('data/breadth_history.csv');
  const rows=Object.values(D.rsk).filter(r=>!D.ext.has(r.symbol));
  const top=(k,asc)=>rows.filter(r=>T.num(r[k])!=null&&(T.num(r.traded_cr)||0)>5).sort((a,c)=>asc?T.num(a[k])-T.num(c[k]):T.num(c[k])-T.num(a[k])).slice(0,10);
  const idx=(n,o)=>o?`<div class="card"><div class="k">${n}</div><div class="v">${T.fmt(o.price??o.close,0)}</div>
     <div class="k">1M <span class="${cls(o.ret_1m??o.returns_pct?.['1m'])}">${T.pct(o.ret_1m??o.returns_pct?.['1m'])}</span> · 1Y <span class="${cls(o.ret_1y??o.returns_pct?.['1y'])}">${T.pct(o.ret_1y??o.returns_pct?.['1y'])}</span></div></div>`:'';
  const bl=m&&m.breadth_latest||{};
  const list=(t,a)=>`<div class="card"><h3>${t}</h3><table>${a.map(r=>`<tr class="row" onclick="location.hash='#/stock/${r.symbol}'"><td>${r.symbol}</td><td>${T.fmt(r.price,1)}</td><td class="${cls(T.num(r.ret_1m))}">${T.pct(T.num(r.ret_1m))}</td><td>RSI ${T.fmt(T.num(r.rsi14),0)}</td></tr>`).join('')}</table></div>`;
  view.innerHTML=`<div class="grid">${idx('Nifty 50',m&&m.nifty50)}${idx('Nifty 500',m&&m.nifty500)}
    <div class="card"><div class="k">Above 200-DMA</div><div class="v">${T.pct(bl.pct_above_200dma,0)}</div></div>
    <div class="card"><div class="k">Above 50-DMA</div><div class="v">${T.pct(bl.pct_above_50dma,0)}</div></div></div>
    <div class="two"><div class="card"><h3>Breadth: % of stocks above 200-DMA</h3><canvas id="c1"></canvas></div>
    <div class="card"><h3>Breadth: % at 52-week high vs low</h3><canvas id="c2"></canvas></div></div>
    ${heat()}
    <div class="two">${list('Top 1M returns (traded > Rs 5 cr/day)',top('ret_1m'))}${list('Bottom 1M returns',top('ret_1m',true))}${list('Most oversold (RSI)',top('rsi14',true))}${list('Most overbought (RSI)',top('rsi14'))}</div>
    <p class="mut">Click any stock for its full page. ${D.syms.length} stocks in universe.</p>`;
  if(b.length){const x=b.map(r=>r.Date);
    lineChart($('#c1'),[{name:'200d',x,y:b.map(r=>T.num(r.pct_above_200dma))},{name:'50d',x,y:b.map(r=>T.num(r.pct_above_50dma))}],{dec:0});
    lineChart($('#c2'),[{name:'high',x,y:b.map(r=>T.num(r.pct_new_52w_high))},{name:'low',x,y:b.map(r=>T.num(r.pct_new_52w_low))}],{dec:1})}
}

// ---------- market health (home) ----------
const MH={data:null,range:'1D',idx:null,mode:'count',sort:{k:'r1m',d:-1},charts:[]};
const RANGES={'1D':2,'1W':6,'1M':22,'3M':64,'6M':127,'1Y':253};
const fMon=d=>new Date(d+'T00:00:00').toLocaleDateString('en-GB',{month:'short',year:'2-digit'});
const fDay=d=>new Date(d+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
function mcol(){const c=getComputedStyle(document.documentElement),g=n=>c.getPropertyValue(n).trim();return {g:g('--g')||'#127a45',r:g('--r')||'#c62828',m:g('--m')||'#667085',p:g('--p')||'#fff',t:g('--t')||'#18202b',b:g('--brand')||BRC()}}
function mchart(cv,spec,anim){
  const C=mcol(),dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
  cv.width=w*dpr;cv.height=h*dpr;const ctx=cv.getContext('2d');
  const x=spec.x,n=x.length,L=4,R=10,Tp=10,B=20,lay=spec.layers;if(!n)return;
  const nn=spec.nfix&&spec.nfix>n?spec.nfix:n,tmL=i=>{const m=555+5*i;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
  const val=lay.map(l=>l.y.map(v=>v==null?null:(l.neg?-v:v)));
  let cum=null;
  if(spec.stack){let acc=new Array(n).fill(0);cum=val.map(a=>{const lo=acc,hi=acc.map((s,j)=>s+(a[j]||0));acc=hi;return {lo,hi}})}
  let lo=Infinity,hi=-Infinity;
  const upd=v=>{if(v!=null&&isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}};
  if(cum)cum.forEach(c=>{c.hi.forEach(upd);c.lo.forEach(upd)});else val.forEach(a=>a.forEach(upd));
  if(lay.some(l=>l.type==='bars')||spec.zero||spec.stack)upd(0);
  if(spec.base!=null)upd(spec.base);
  if(!isFinite(lo)){lo=0;hi=1}if(lo===hi){lo-=1;hi+=1}const pad=(hi-lo)*.08;if(!(spec.stack&&lo===0))lo-=pad;hi+=pad;
  const X=i=>L+(w-L-R)*(nn<2?.5:i/(nn-1)),Y=v=>Tp+(h-Tp-B)*(1-(v-lo)/(hi-lo));
  const first=(a)=>{for(const v of a)if(v!=null)return v;return 0},lastv=a=>{for(let i=a.length-1;i>=0;i--)if(a[i]!=null)return a[i];return 0};
  const base=spec.base!=null?spec.base:(spec.zero?0:first(val[0]));
  const up=lastv(val[0])>=(spec.base!=null?spec.base:first(val[0]));
  let hov=null;
  function draw(prog,hv){
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.font='11px system-ui,sans-serif';
    ctx.fillStyle=C.m;[0,.34,.67,1].forEach((f,k)=>{const i=Math.round((nn-1)*f),t=spec.intra?tmL(i):fMon(x[i]);const tw=ctx.measureText(t).width;ctx.fillText(t,Math.max(2,Math.min(X(i)-tw/2,w-tw-2)),h-5)});
    ctx.save();ctx.beginPath();ctx.rect(0,0,L+(w-L)*prog+2,h);ctx.clip();
    if(!spec.stack){ctx.strokeStyle=C.m;ctx.globalAlpha=.5;ctx.setLineDash([3,3]);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,Math.round(Y(base))+.5);ctx.lineTo(w-R,Math.round(Y(base))+.5);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1}
    lay.forEach((l,li)=>{
      const col=l.color||(spec.auto?(up?C.g:C.r):C.b),a=val[li];
      if(spec.stack){const c=cum[li];ctx.beginPath();let s=false;for(let i=0;i<n;i++){const y=Y(c.hi[i]);s?ctx.lineTo(X(i),y):ctx.moveTo(X(i),y);s=true}for(let i=n-1;i>=0;i--)ctx.lineTo(X(i),Y(c.lo[i]));ctx.closePath();ctx.globalAlpha=.8;ctx.fillStyle=col;ctx.fill();ctx.globalAlpha=1;return}
      if(l.type==='bars'){const bw=Math.max(1,(w-L-R)/n*.78);for(let i=0;i<n;i++){const v=a[i];if(v==null)continue;ctx.fillStyle=l.color||(v>=0?C.g:C.r);const y0=Y(0),y1=Y(v);ctx.fillRect(X(i)-bw/2,Math.min(y0,y1),bw,Math.max(1,Math.abs(y1-y0)))}return}
      if(l.type==='area'){const g=ctx.createLinearGradient(0,Tp,0,h-B);g.addColorStop(0,col+'40');g.addColorStop(1,col+'05');ctx.beginPath();let st=false,fi=-1,la=-1;a.forEach((v,i)=>{if(v==null)return;if(!st){ctx.moveTo(X(i),Y(v));st=true;fi=i}else ctx.lineTo(X(i),Y(v));la=i});if(st){ctx.lineTo(X(la),Y(base));ctx.lineTo(X(fi),Y(base));ctx.closePath();ctx.fillStyle=g;ctx.fill()}}
      ctx.strokeStyle=col;ctx.lineWidth=1.6;ctx.lineJoin='round';ctx.beginPath();let s2=false;a.forEach((v,i)=>{if(v==null)return;s2?ctx.lineTo(X(i),Y(v)):ctx.moveTo(X(i),Y(v));s2=true});ctx.stroke();
    });
    ctx.restore();
    if(prog>=1){lay.forEach((l,li)=>{if(l.type==='bars'||spec.stack)return;const a=val[li];let i=n-1;while(i>0&&a[i]==null)i--;if(a[i]==null)return;ctx.beginPath();ctx.arc(X(i),Y(a[i]),3.2,0,7);ctx.fillStyle=l.color||(spec.auto?(up?C.g:C.r):C.b);ctx.fill()})}
    if(hv!=null&&prog>=1){const xx=X(hv);ctx.strokeStyle=C.m;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(xx,Tp);ctx.lineTo(xx,h-B);ctx.stroke();ctx.setLineDash([]);
      const rows=lay.map((l,li)=>({n:l.name||'',v:l.y[hv],c:l.color||(spec.auto?(up?C.g:C.r):C.b)})).filter(r=>r.v!=null);
      const f=spec.fmt||(v=>T.fmt(v,spec.dec??0));const lines=[spec.intra?x[hv]:fDay(x[hv])].concat(rows.map(r=>(r.n?r.n+'  ':'')+f(r.v)));
      ctx.font='12px system-ui,sans-serif';const bw=Math.max(...lines.map(t=>ctx.measureText(t).width))+18,bh=10+lines.length*16;let bx=xx+10;if(bx+bw>w-2)bx=xx-10-bw;bx=Math.max(2,bx);
      ctx.fillStyle=C.p;ctx.strokeStyle='rgba(139,148,163,.5)';ctx.beginPath();ctx.roundRect?ctx.roundRect(bx,Tp,bw,bh,7):ctx.rect(bx,Tp,bw,bh);ctx.fill();ctx.stroke();
      lines.forEach((t,k)=>{ctx.fillStyle=k?(rows[k-1].c):C.t;ctx.font=(k?'12px':'bold 12px')+' system-ui,sans-serif';ctx.fillText(t,bx+9,Tp+15+k*16)})}
  }
  const reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(anim&&!reduce){const t0=performance.now();(function st(t){const p=Math.min(1,(t-t0)/600);draw(1-Math.pow(1-p,3),null);if(p<1&&cv.isConnected)requestAnimationFrame(st)})(t0)}else draw(1,null);
  const at=e=>{const r=cv.getBoundingClientRect(),px=(e.touches?e.touches[0].clientX:e.clientX)-r.left;hov=Math.min(n-1,Math.max(0,Math.round((px-L)/(w-L-R)*(nn-1))));draw(1,hov)};
  cv.onpointermove=at;cv.onpointerdown=at;cv.onpointerleave=()=>draw(1,null);
}
function mcard(id,title,o={}){
  const leg=o.legend?`<div class="ml">${o.legend.map(l=>`<span><i style="background:${l.c}"></i>${l.n} <b>${l.v}</b></span>`).join('')}</div>`:'';
  return `<div class="mc ${o.span?'s'+o.span:''}"${o.href?` data-href="${esc(o.href)}" tabindex="0" role="link" style="cursor:pointer" title="Open the full chart"`:''}><div class="mt">${title}${o.href?'<span class="mut" style="float:right;font-size:12px;font-weight:500">Full chart ›</span>':''}</div>${o.big!=null?`<div class="mb"><span class="mv">${o.big}</span>${o.delta?`<span class="md ${o.dcls||''}">${o.delta}</span>`:''}</div>`:''}${leg}<canvas id="${id}" style="height:${o.h||150}px"></canvas></div>`}

// ---------- index page: #/index/<name>, the full chart of a stock page for an index ----------
// Six main indices have daily open, high, low and close (data/prices); every other NSE index has about a year of closes (data/nse_indices_hist.json)
const IXF={'Nifty 50':'NIFTY50','Bank Nifty':'BANKNIFTY','Sensex':'SENSEX','Nifty Midcap 150':'NIFTYMID150','Nifty Smallcap 250':'NIFTYSML250','Nifty 500':'NIFTY500'};
const ixHref=n=>'#/index/'+encodeURIComponent(/^nifty bank$/i.test(n)?'Bank Nifty':n).replace(/'/g,'%27');
// Older history kept apart from the nightly files (data/index_long): Nifty 50 from 1990, Nifty 500 from 1991, Midcap 150 and Smallcap 250 from 2005, daily, plus a few special sessions
const IXL={'Nifty 50':'NIFTY50.csv','Bank Nifty':'BANKNIFTY.csv','Nifty 500':'NIFTY500.csv','Nifty Midcap 150':'NIFTYMID150.csv','Nifty Smallcap 250':'NIFTYSML250.csv','Nifty 100':'NIFTY100.csv','Nifty IT':'NIFTYIT.csv','Nifty Pharma':'NIFTYPHARMA.csv','Nifty Infrastructure':'NIFTYINFRA.csv','Nifty MNC':'NIFTYMNC.csv','Nifty India Consumption':'NIFTYCONSUMPTION.csv','Nifty India Manufacturing':'NIFTYMANUFACTURING.csv'},IXTR={'Nifty 50':'NIFTY50_TRI.csv','Bank Nifty':'BANKNIFTY_TRI_est.csv','Nifty 500':'NIFTY500_TRI.csv','Nifty Midcap 150':'NIFTYMID150_TRI_est.csv','Nifty Smallcap 250':'NIFTYSML250_TRI_est.csv','Nifty 100':'NIFTY100_TRI_est.csv','Nifty IT':'NIFTYIT_TRI_est.csv','Nifty Pharma':'NIFTYPHARMA_TRI_est.csv','Nifty Infrastructure':'NIFTYINFRA_TRI_est.csv','Nifty MNC':'NIFTYMNC_TRI_est.csv','Nifty India Consumption':'NIFTYCONSUMPTION_TRI_est.csv','Nifty India Manufacturing':'NIFTYMANUFACTURING_TRI_est.csv'};     // IXTR: total return index, dividends reinvested
// until when most days have a closing level only
const IXCO={'Bank Nifty':'June 2005','Nifty 50':'November 1996','Nifty 500':'January 1996','Nifty Midcap 150':'January 2019','Nifty Smallcap 250':'January 2019','Nifty 100':'December 2005','Nifty IT':'August 2003','Nifty Pharma':'February 2011','Nifty MNC':'February 2011','Nifty Infrastructure':'July 2010','Nifty India Consumption':'March 2012'};
let IXT='P';
let IXALL=false;
// month-end closes -> monthly heatmap and rolling returns of an index
function ixMonths(rows){
  const m=new Map();rows.forEach(r=>{const c=T.num(r.Close);if(c!=null)m.set(r.Date.slice(0,7),c)});
  return [...m.entries()].sort((a,b)=>a[0]<b[0]?-1:1)}
const ixMi=k=>+k.slice(0,4)*12+ +k.slice(5,7)-1;
function ixHeat(M,end,tri){
  const by=new Map(M.map(x=>[ixMi(x[0]),x[1]])),MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],y0=+M[0][0].slice(0,4),y1=+M[M.length-1][0].slice(0,4),last=ixMi(M[M.length-1][0]);
  const g=(a,b)=>by.has(a)&&by.has(b)?(by.get(b)/by.get(a)-1)*100:null;
  const c=(v,b)=>v==null?'<td class="hx"></td>':`<td class="${v>8?'h3':v>4?'h2':v>1?'h1':v<-4?'l2':v<-1?'l1':'h0'}${b?' hy':''}">${v>=0?'+':''}${T.fmt(v,2)}</td>`;
  const Y=[];for(let y=y1;y>=y0;y--)Y.push(y);
  const col=j=>Y.map(y=>y*12+j).filter(i=>i<last||new Date(end+'T00:00:00Z').getUTCDate()>=28).map(i=>g(i-1,i)).filter(v=>v!=null);     // the running month is left out of the averages
  const cols=MN.map((_,j)=>col(j)),avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null,N=15,vis=IXALL?Y:Y.slice(0,N);
  return `<div class="card"><h3 style="margin-top:0">Monthly returns <span class="mut" style="font-weight:400;font-size:12px">%, ${tri?'with dividends (TRI)':'price index'}, from ${y0}</span></h3><div class="scroll"><table class="ixmh"><thead><tr><th>Year</th>${MN.map(x=>`<th>${x}</th>`).join('')}<th>Year</th></tr></thead><tbody>
   ${vis.map(y=>`<tr><th>${y}</th>${MN.map((_,j)=>c(g(y*12+j-1,y*12+j))).join('')}${c(y===y1?g(y*12-1,last):g(y*12-1,y*12+11),1)}</tr>`).join('')}
   <tr class="hs"><th>Average</th>${cols.map(a=>`<td>${avg(a)==null?'':(avg(a)>=0?'+':'')+T.fmt(avg(a),2)}</td>`).join('')}<td></td></tr>
   <tr class="hs"><th>Months up</th>${cols.map(a=>`<td>${a.length?T.fmt(a.filter(v=>v>0).length/a.length*100,0)+'%':''}</td>`).join('')}<td></td></tr></tbody></table></div>
   ${Y.length>N?`<p style="margin:10px 0 0"><button class="btn" id="ixall">${IXALL?'Show the last '+N+' years':'Show all '+Y.length+' years'}</button></p>`:''}
   <div class="k ixlg" style="margin-top:8px"><span><i class="l2"></i>below -4</span><span><i class="l1"></i>-4 to -1</span><span><i class="h0"></i>-1 to +1</span><span><i class="h1"></i>+1 to +4</span><span><i class="h2"></i>+4 to +8</span><span><i class="h3"></i>above +8</span></div>
   <p class="mut" style="font-size:12px;margin:6px 0 0">${y1} is the year so far, and its latest month may still be running. Average and Months up use every full month from ${y0}, not only the years on screen.</p></div>`}
function ixRoll(M,tri){
  const by=new Map(M.map(x=>[ixMi(x[0]),x[1]])),ks=[...by.keys()].slice(0,-1);     // full months only
  const L=[1,3,5,7,10,15,20].map(y=>{const o=[];ks.forEach(k=>{const a=by.get(k-12*y);if(a)o.push([((by.get(k)/a)**(1/y)-1)*100,k])});return o.length>=12?{y,o}:null}).filter(Boolean);if(!L.length)return '';
  const mn=k=>new Date(Date.UTC(Math.floor(k/12),k%12,1)).toLocaleDateString('en-IN',{month:'short',year:'numeric',timeZone:'UTC'}),p=v=>`<span class="${cls(v)}">${v>=0?'+':''}${T.fmt(v,2)}%</span>`;
  return `<div class="card"><h3 style="margin-top:0">Rolling returns <span class="mut" style="font-weight:400;font-size:12px">% a year, one start every month end</span></h3><div class="scroll"><table class="peer"><thead><tr><th style="text-align:left">Held for</th><th class="num">Average</th><th class="num">Median</th><th class="num">Best</th><th class="num">Worst</th><th class="num">Ended in a loss</th><th class="num">Above 10% a year</th><th class="num">Periods</th></tr></thead><tbody>${L.map(({y,o})=>{const s=o.map(x=>x[0]).sort((a,b)=>a-b),n=s.length,B=o.reduce((a,b)=>b[0]>a[0]?b:a),W=o.reduce((a,b)=>b[0]<a[0]?b:a),q=x=>T.fmt(x/n*100,0)+'%',rg=k=>`<div class="k">${mn(k-12*y)} to ${mn(k)}</div>`;
    return `<tr><td style="text-align:left"><b>${y} year${y>1?'s':''}</b></td><td class="num">${p(s.reduce((a,b)=>a+b,0)/n)}</td><td class="num">${p(n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2)}</td><td class="num">${p(B[0])}${rg(B[1])}</td><td class="num">${p(W[0])}${rg(W[1])}</td><td class="num">${q(s.filter(v=>v<0).length)}</td><td class="num">${q(s.filter(v=>v>10).length)}</td><td class="num">${n}</td></tr>`}).join('')}</tbody></table></div><p class="mut" style="font-size:12px;margin:8px 0 0">Month ends from ${mn(ks[0])} to ${mn(ks[ks.length-1])}. ${tri?'Total return index, so dividends are included.':'Price index, so dividends are not included.'} Past returns do not predict future returns.</p></div>`}
async function indexPage(q){
  const here=location.hash;view.innerHTML=SKEL;
  let n=Object.keys(IXF).find(k=>k.toLowerCase()===q.toLowerCase())||(/^nifty bank$/i.test(q)?'Bank Nifty':null),rows=[];
  if(n){const t=await get(`data/prices/${IXF[n]}.csv`);rows=t?T.parseCSV(t).filter(r=>T.num(r.Close)!=null):[]}
  let TR=null;
  if(rows.length>5&&IXL[n]){const t=await get('data/index_long/'+IXL[n]);if(t){const have=new Set(rows.map(r=>r.Date)),x=T.parseCSV(t).filter(r=>T.num(r.Close)!=null&&!have.has(r.Date));rows=x.concat(rows).sort((a,b)=>a.Date<b.Date?-1:1)}}
  if(rows.length>5&&IXTR[n]){const t=await get('data/index_long/'+IXTR[n]);if(t)TR=T.parseCSV(t).filter(r=>T.num(r.Close)!=null)}
  let main=rows.length>5;
  if(!main){const H=await get('data/nse_indices_hist.json','json'),k=H&&H.idx&&Object.keys(H.idx).find(x=>x.toLowerCase()===(n==='Bank Nifty'?'nifty bank':q.toLowerCase()));
    if(k){n=n||k;rows=H.dates.map((d,i)=>({Date:d,Close:H.idx[k][i]})).filter(r=>r.Close!=null)}
    const lk=Object.keys(IXL).find(x=>x.toLowerCase()===(n||q).toLowerCase());     // Nifty 100 and the sector indices: a saved history file, then NSE's closing levels
    if(lk){const [t,t2]=await Promise.all([get('data/index_long/'+IXL[lk]),get('data/index_long/'+IXTR[lk])]);if(t){const F=T.parseCSV(t).filter(r=>T.num(r.Close)!=null),z=F[F.length-1].Date;n=lk;rows=F.concat(rows.filter(r=>r.Date>z).map(r=>({Date:r.Date,Open:r.Close,High:r.Close,Low:r.Close,Close:r.Close})));main=rows.length>5;if(t2)TR=T.parseCSV(t2).filter(r=>T.num(r.Close)!=null)}}}
  if(location.hash!==here)return;
  const crumb=`<div class="crumb"><a href="#/market">Market Overview</a> › ${esc(n||q)}</div>`;
  if(rows.length<2){view.innerHTML=crumb+`<div class="card"><h3 style="margin-top:0">${esc(q)}</h3><p class="mut">There is no saved history for this index.</p><p><a class="link" href="#/market">Back to Market Overview</a></p></div>`;return}
  // today's bar for the chart: the 15-minute file (six main indices), then the newest live level
  let ID=null;try{if(window.OFLIVE_URL){const x=await fetch(window.OFLIVE_URL+'/idx.json?t='+Math.floor(Date.now()/60000),{cache:'no-store'});if(x.ok){const j=await x.json();const I=j&&j.idx&&j.idx[n];if(I&&I.y&&I.y.length>2&&I.pc)ID={d:j.d,y:I.y.slice(),t:I.t.slice(),pc:I.pc}}}}catch(e){}
  try{await liveLoad()}catch(e){}
  if(location.hash!==here)return;
  const X=liveSrc(),ist=t=>new Date(t).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),lk=X&&X.ix&&Object.keys(X.ix).find(k=>k.toLowerCase()===(n==='Bank Nifty'?'nifty bank':n.toLowerCase())),lv=lk?T.num(X.ix[lk]):null,ld=lv!=null?ist(X.t):null;
  const last0=rows[rows.length-1];let live=null;
  if(ID&&ld===ID.d){const tm=new Date(X.t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});if(tm>ID.t[ID.t.length-1]){ID.y.push(lv);ID.t.push(tm)}}
  const near=(a,b)=>Math.abs(a/b-1)<.15;
  if(ID&&ID.d>last0.Date&&near(ID.y[ID.y.length-1],T.num(last0.Close))){const y=ID.y.filter(v=>v!=null);rows=rows.concat({Date:ID.d,Open:y[0],High:Math.max(...y),Low:Math.min(...y),Close:y[y.length-1]});live=ID.t[ID.t.length-1]}
  else if(lv!=null&&ld>last0.Date&&near(lv,T.num(last0.Close))){const p=T.num(last0.Close);rows=rows.concat(main?{Date:ld,Open:p,High:Math.max(p,lv),Low:Math.min(p,lv),Close:lv}:{Date:ld,Close:lv});live=new Date(X.t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})}
  const tri=!!(TR&&TR.length>250&&IXT==='T'),trEnd=tri?TR[TR.length-1].Date:'';
  if(tri){const k=rows.filter(r=>r.Date<=trEnd).pop(),f=T.num(TR[TR.length-1].Close)/T.num(k.Close);rows=TR.concat(rows.filter(r=>r.Date>trEnd).map(r=>({Date:r.Date,Close:T.num(r.Close)*f})))}     // days after the TRI file ends move with the price index
  const C=rows.map(r=>T.num(r.Close)),N=C.length,px=C[N-1],pc=C[N-2],ch=px-pc,end=rows[N-1].Date;
  const ago=(m,d)=>{const t=new Date(end+'T00:00:00Z');if(d)t.setUTCDate(t.getUTCDate()-d);else{const day=t.getUTCDate();t.setUTCDate(1);t.setUTCMonth(t.getUTCMonth()-m);t.setUTCDate(Math.min(day,new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate()))}
    const k=t.toISOString().slice(0,10);let i=N-1;while(i>=0&&rows[i].Date>k)i--;return i<0||(new Date(k)-new Date(rows[i].Date))/864e5>10?null:i};
  const ret=(m,d)=>{const i=ago(m,d);if(i==null)return null;const g=px/C[i];return m>12?(g**(365/((new Date(end)-new Date(rows[i].Date))/864e5))-1)*100:(g-1)*100};
  const ytd=(()=>{let i=N-1;const y=end.slice(0,4);while(i>=0&&rows[i].Date.slice(0,4)===y)i--;return i<0?null:(px/C[i]-1)*100})();
  const i52=ago(12),W=rows.slice(i52==null?0:i52),hi=Math.max(...W.map(r=>T.num(r.High)??T.num(r.Close))),lo=Math.min(...W.map(r=>T.num(r.Low)??T.num(r.Close)));
  const M=main?ixMonths(rows):[],MB=new Map(M.map(x=>[ixMi(x[0]),x[1]])),full=M.length>1?ixMi(M[M.length-2][0]):0;
  const longR=y=>ret(12*y)??(MB.has(full-12*y)?((MB.get(full)/MB.get(full-12*y))**(1/y)-1)*100:null);     // month ends when daily prices do not reach back that far
  const sg=v=>(v>=0?'+':'')+T.fmt(v,2)+'%',st=(k,v)=>`<div class="stat"><div class="k">${k}</div><div class="sv ${v==null?'':cls(v)}">${v==null?'–':sg(v)}</div></div>`,st0=(k,v)=>`<div class="stat"><div class="k">${k}</div><div class="sv">${v}</div></div>`;
  const dl=d=>new Date(d+'T00:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});
  view.innerHTML=`<div class="subtabs" id="ixsw">${[...new Set([...Object.keys(IXF),...Object.keys(IXL)])].map(k=>`<button data-n="${esc(k)}"${k===n?' style="background:var(--brand2);color:var(--brand);border-color:var(--brand)"':''}>${esc(k)}</button>`).join('')}</div>${crumb}
   <div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h1 style="margin:0 0 2px">${esc(n)}${tri?` <span class="tag">TRI${/_est/.test(IXTR[n])?', estimated':''}</span>`:''}</h1>${TR&&TR.length>250?`<span class="seg" id="ixty">${[['P','Price'],['T','With dividends (TRI)']].map(x=>`<button data-t="${x[0]}" class="${(tri?'T':'P')===x[0]?'on':''}">${x[1]}</button>`).join('')}</span>`:''}</div><div class="pricerow"><div><span class="bigp">${T.fmt(px,2)}</span><span class="chg ${cls(ch)}">${ch>=0?'+':''}${T.fmt(ch,2)} (${sg(ch/pc*100)})</span></div>
    <div class="stats">${st('1 week',ret(0,7))}${st('1 month',ret(1))}${st('3 months',ret(3))}${st('6 months',ret(6))}${st('YTD',ytd)}${st('1 year',ret(12))}${main?st('3 years, a year',ret(36))+st('5 years, a year',ret(60))+st('10 years, a year',ret(120))+[15,20,25,30,35].map(y=>{const v=longR(y);return v==null?'':st(y+' years, a year',v)}).join(''):''}${i52==null?'':st0('52-week high',T.fmt(hi,0))+st0('52-week low',T.fmt(lo,0))}</div></div>
    <div class="pnote k">${live?`<b class="pos">Live</b> as of ${esc(live)} IST, ${esc(dl(end))}. The last bar on the chart is today so far`:'As of '+esc(dl(end))+' (daily close)'}${tri?` · total return index, dividends reinvested${/_est/.test(IXTR[n])?' (estimated: price index plus dividends worked out from the Nifty 500\'s dividend yield)':''}${end>trEnd?`. Days after ${esc(dl(trEnd))} move with the price index`:''}`:main?' · price index, dividends not included':''}</div></div>
   ${chartProHtml()}${main?'':`<p class="mut" style="font-size:12.5px">For this index only closing levels are saved, from ${esc(dl(rows[0].Date))}, so candles are not available. One day is added each weekday.</p>`}<div id="ixht">${M.length>13?ixHeat(M,end,tri):''}</div>${M.length>13?ixRoll(M,tri):''}${IXCO[n]&&!tri?`<p class="mut" style="font-size:12px;margin:0 0 14px">Older prices are from a saved history file. Until ${IXCO[n]} most days have a closing level only${/^Nifty 50*$/.test(n)?`, and ${n==='Nifty 500'?'1991':'1990'} to 1993 has gaps`:''}, so use those years for long-term returns, not day-to-day reading.</p>`:''}`;
  view.querySelectorAll('#ixsw button').forEach(b=>b.onclick=()=>{location.hash=ixHref(b.dataset.n)});
  const hw=()=>{const b=document.getElementById('ixall');if(b)b.onclick=()=>{IXALL=!IXALL;document.getElementById('ixht').innerHTML=ixHeat(M,end,tri);hw()}};hw();
  view.querySelectorAll('#ixty button').forEach(b=>b.onclick=()=>{if(IXT===b.dataset.t)return;IXT=b.dataset.t;indexPage(q)});
  chartPro('ix_'+(IXF[n]||n)+(tri?'_TRI':''),rows,{name:n+(tri?' TRI':'')});
}
async function market(){
  const data=await get('data/market_health.json','json');
  if(!data){const lg=await marketLegacy();view.insertAdjacentHTML('afterbegin','<div class="card"><h3>Market Health</h3><span class="mut">Run the Evening update once (it now includes compute_market_health.py) to unlock the grouped market dashboard.</span></div>');return lg}
  try{const ic=await get('data/industry.csv');D.ind={};if(ic)T.parseCSV(ic).forEach(r=>{if(r.symbol)D.ind[r.symbol]=r})}catch(e){D.ind={}}
  MH.data=data;MH.idx=null;
  try{if(window.OFLIVE_URL){const r=await fetch(window.OFLIVE_URL+'/idx.json?t='+Math.floor(Date.now()/60000),{cache:'no-store'});if(r.ok){const j=await r.json();if(j&&j.idx&&j.d>=data.last_date)MH.idx=j}}}catch(e){}
  try{await liveLoad()}catch(e){}
  renderMarket(true);
}
const BRD={ix:'all'};
const BRD_OPT=[['all','All stocks'],['Nifty 50','Nifty 50'],['Nifty Midcap 150','Midcap 150'],['Nifty Smallcap 250','Smallcap 250'],['Nifty 500','Nifty 500']];
async function brdUpdate(){
  const d=MH.data,A=$('#brda'),Dn=$('#brdd'),nt=$('#brdnote');if(!d||!A||!Dn)return;
  let set=null;
  if(BRD.ix!=='all'){
    try{if(IXC===undefined)IXC=await get('data/index_constituents.json','json')}catch(e){IXC=null}
    const m=IXC&&IXC.members&&IXC.members[BRD.ix];if(m)set=new Set(m)
  }
  if(!document.getElementById('brdbox'))return;
  const st=(d.stocks||[]).filter(x=>!set||set.has(x.s));
  let a=0,dc=0,n=0,how=' as of the close of '+esc(d.last_date);
  const LX=liveSrc(),td=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  if(LX&&LX.s&&d.last_date<td&&new Date(LX.t).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})===td){
    let la=0,ld=0,ln=0;st.forEach(x=>{const r=LX.s[x.s];if(r&&r[0]!=null&&r[4]){ln++;if(r[0]>r[4])la++;else if(r[0]<r[4])ld++}});
    if(ln>=st.length*0.5){a=la;dc=ld;n=ln;how=' live as of '+new Date(LX.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'})+' IST'}
  }
  if(!n){
    if(!set){a=d.series.adv[d.series.adv.length-1];dc=d.series.dec[d.series.dec.length-1];n=st.length}
    else st.forEach(x=>{const v=x.r&&x.r.r1d;if(v==null)return;n++;if(v>0)a++;else if(v<0)dc++})
  }
  A.innerHTML='Advances&nbsp;&nbsp;'+T.fmt(a,0);Dn.innerHTML='Declines&nbsp;&nbsp;'+T.fmt(dc,0);
  if(nt)nt.textContent='Market Breadth: '+(set?'stocks of '+(BRD_OPT.find(o=>o[0]===BRD.ix)||[0,BRD.ix])[1]+' that are in our data':'all '+d.n_stocks+' stocks in our data')+' ('+n+' counted) that are up (advances) and down (declines) versus the previous close,'+how.replace(/&nbsp;/g,' ')+'.';
}
function renderMarket(anim){
  {const t=TFM[MH.range]||'r1d';GL.tf=t;IXH.tf=t;HM.tf=t}
  const d=MH.data,S=d.series,N=RMON[MH.range]&&d.dates?d.dates.length-Math.max(0,cutAt(d.dates,RMON[MH.range]).i-1):RANGES[MH.range],pm=false,C=mcol();
  const W=a=>a.slice(Math.max(0,a.length-N)),X=W(d.dates);
  const last=a=>{for(let i=a.length-1;i>=0;i--)if(a[i]!=null)return a[i];return null},first=a=>{for(const v of a)if(v!=null)return v;return null};
  const den=(k)=>typeof k==='string'?W(S[k]):W(k);
  const ser=(num,dn)=>{const a=W(S[num]);if(!pm||!dn)return a;const q=den(dn);return a.map((v,i)=>v==null||!q[i]?null:v/q[i]*100)};
  const sgn=(v,dd=0,suf='')=>v==null?'–':(v>=0?'+':'')+T.fmt(v,dd)+suf;
  const stTot=S.st1.map((v,i)=>(S.st1[i]||0)+(S.st2[i]||0)+(S.st3[i]||0)+(S.st4[i]||0));
  const specs=[];let h='';
  const sec=(id,title,sub)=>`<h2 class="sec" id="sec-${id}">${title}${sub?`<small>${sub}</small>`:''}</h2>`;
  const area=(id,title,arr,o={})=>{const l=last(arr),f=first(arr),dd=l!=null&&f!=null?l-f:null,pu=pm?'%':'';
    h+=mcard(id,title,{big:l==null?'–':T.fmt(l,o.dec??(pm?1:0))+pu,delta:o.noDelta?'':(dd==null?'':sgn(dd,o.dec??(pm?1:0),pm?' pts':'')),dcls:cls(dd),h:o.h});
    specs.push({id,x:X,layers:[{y:arr,type:'area',name:o.name||''}],auto:true,dec:o.dec??(pm?1:0),fmt:pm?(v=>T.fmt(v,1)+'%'):null})};
  const two=(id,title,upk,dnk,dn,upName='Up',dnName='Down',o={})=>{const a=ser(upk,dn),b=ser(dnk,dn),pu=pm?'%':'',dec=pm?1:0;
    h+=mcard(id,title,{legend:[{c:C.g,n:upName,v:T.fmt(last(a),dec)+pu},{c:C.r,n:dnName,v:T.fmt(last(b),dec)+pu}],h:o.h});
    specs.push({id,x:X,layers:[{y:a,type:o.bars?'bars':'line',color:C.g,name:upName},{y:b,type:o.bars?'bars':'line',color:C.r,name:dnName,neg:!!o.neg}],dec,fmt:pm?(v=>T.fmt(v,1)+'%'):null,zero:!!o.bars})};

  // 1 indices
  if(d.indices.length){h+=sec('idx','Indices',d.real_indices?'':'built from our own stock universe, not official Nifty indices')+'<div class="mh-grid">';
    const IXO=['Nifty 50','Bank Nifty','Sensex','Nifty Midcap 150','Nifty Smallcap 250','Nifty 500'],ixr=n=>{const k=IXO.findIndex(x=>n.startsWith(x.replace('Nifty ','').replace(' 150','').replace(' 250',''))||n===x);return k<0?99:k};
    d.indices.filter(ix=>!ix.real||/^(Nifty|Sensex|Bank Nifty)/i.test(ix.name)).sort((a,b)=>{const f=n=>{const i=IXO.indexOf(n);return i<0?(/mid cap/i.test(n)?3:/small cap/i.test(n)?4:99):i};return f(a.name)-f(b.name)}).forEach((ix,i)=>{
      let IN=MH.range==='1D'&&MH.idx&&MH.idx.idx&&MH.idx.idx[ix.name];
      if(IN&&IN.y&&IN.y.length>2&&IN.pc&&LV&&LV.ix){ // newest 5-minute Groww level on top of the 15-minute chart
        const lv=LV.ix[ix.name==='Bank Nifty'?'Nifty Bank':ix.name],tm=new Date(LV.t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
        if(lv!=null&&tm>IN.t[IN.t.length-1]&&new Date(LV.t).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})===MH.idx.d)IN=Object.assign({},IN,{y:IN.y.concat(lv),t:IN.t.concat(tm)})}
      if(IN&&IN.y&&IN.y.length>2&&IN.pc){const l=IN.y[IN.y.length-1],ch=(l/IN.pc-1)*100;
        h+=mcard('ix'+i,ix.name,{href:ix.real?ixHref(ix.name):'',big:T.fmt(l,ix.real?0:1),delta:sgn(ch,2,'%'),dcls:cls(ch)});
        specs.push({id:'ix'+i,x:IN.t,layers:[{y:IN.y,type:'area'}],auto:true,dec:ix.real?0:1,intra:true,base:IN.pc,nfix:75});return}
      const a=W(ix.y),l=last(a),f=first(a),ch=l!=null&&f?(l/f-1)*100:null;
      h+=mcard('ix'+i,ix.name,{href:ix.real?ixHref(ix.name):'',big:l==null?'–':T.fmt(l,ix.real?0:1),delta:ix.to&&MH.range==='1D'?'as of '+dayMon(ix.to):ch==null?'':sgn(ch,MH.range==='1D'?2:1,'%'),dcls:ix.to&&MH.range==='1D'?'mut':cls(ch)});
      specs.push({id:'ix'+i,x:X,layers:[{y:a,type:'area'}],auto:true,dec:ix.real?0:1})});
    // market breadth card: advances and declines, for all stocks or one index (filled in by brdUpdate)
    h+=`<div class="mc" id="brdbox"><div class="mt" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><span>Market Breadth</span><select id="brdsel" style="padding:5px 8px;border:1px solid var(--edge);border-radius:8px;background:var(--p);color:var(--t);font-size:13px;font-weight:500">${BRD_OPT.map(o=>`<option value="${esc(o[0])}"${BRD.ix===o[0]?' selected':''}>${esc(o[1])}</option>`).join('')}</select></div><div style="padding:14px 0 6px;display:grid;gap:12px;font-size:20px;font-weight:600"><div id="brda" style="color:${C.g}">Advances&nbsp;&nbsp;–</div><div id="brdd" style="color:${C.r}">Declines&nbsp;&nbsp;–</div></div></div>`;
    h+='</div>';
    h+=`<p class="mut ixnote" id="brdnote"></p>`;
    if(MH.range==='1D')h+=`<p class="mut ixnote">${MH.idx&&MH.idx.idx?'Index charts are intraday, session of '+esc(MH.idx.d)+', updated '+esc(new Date(MH.idx.gen+':00Z').toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'}).toUpperCase())+' IST (refreshed about every 15 minutes in market hours).':'1D index charts show the last two closes (the intraday file is not available).'}</p>`}

  // top gainers and losers (second)
  {h+=sec('gl','Top gainers and losers','by index · uses the time frame at the top left')+'<div id="glbox"></div>'}
  {h+=sec('w52','52-week high and low','by index · based on closing prices of the last 252 trading days')+'<div id="w52box"></div>'}

  // sector heatmap (third)
  {h+=sec('ind','Index heatmap','NSE index closing levels · uses the time frame at the top left');
   h+='<div id="hmwrap"></div>'}

  const chips=[['idx','Indices'],['gl','Gainers & losers'],['ind','Heatmap']];
  const bar=`<div class="vseg mk-tf" id="mh-range"><span class="vl">Time frame</span>${Object.keys(RANGES).map(k=>`<button data-r="${k}" class="${MH.range===k?'on':''}">${k}</button>`).join('')}</div>`;
  view.innerHTML=`<div class="mk"><div class="mk-main">${h}<p class="mut mk-foot">${d.n_stocks} stocks · data to ${esc(d.last_date)} · from daily closes</p></div>${bar}</div>`;
  // wire
  alignSides('.mk','.mh-grid');
  document.querySelectorAll('#mh-range button').forEach(b=>b.onclick=()=>{MH.range=b.dataset.r;renderMarket(true)});
  document.querySelectorAll('.mk-side a').forEach(a=>a.onclick=()=>{const el=document.getElementById(a.dataset.s);if(el)el.scrollIntoView({behavior:'smooth',block:'start'})});
  if(!renderMarket._spy){renderMarket._spy=1;let tk=0;window.addEventListener('scroll',()=>{if(tk)return;tk=setTimeout(()=>{tk=0;const L=[...document.querySelectorAll('.mk-side a')];if(!L.length)return;const off=(parseInt(getComputedStyle(document.documentElement).getPropertyValue('--h2'))||70)+40;let cur=L[0];L.forEach(a=>{const el=document.getElementById(a.dataset.s);if(el&&el.getBoundingClientRect().top<=off)cur=a});L.forEach(a=>a.classList.toggle('on',a===cur))},80)},{passive:true})}
  {const L=document.querySelector('.mk-side a');if(L)L.classList.add('on')}
  document.querySelectorAll('tr.ind').forEach(tr=>tr.onclick=()=>{FILT.ind=tr.dataset.ind;FILT.q='';FILT.rel='all';location.hash='#/screener'});
  view.querySelectorAll('.mc[data-href]').forEach(c=>{let sx=0,sy=0;c.addEventListener('pointerdown',e=>{sx=e.clientX;sy=e.clientY});c.onclick=e=>{if(e.detail&&Math.hypot(e.clientX-sx,e.clientY-sy)>8)return;location.hash=c.dataset.href};c.onkeydown=e=>{if(e.key==='Enter')location.hash=c.dataset.href}});
  MH.charts=specs;specs.forEach(sp=>{const cv=document.getElementById(sp.id);if(cv)mchart(cv,sp,anim)});
  try{const sel=$('#brdsel');if(sel)sel.onchange=()=>{BRD.ix=sel.value;brdUpdate()};brdUpdate()}catch(e){}
  try{glPanel()}catch(e){}
  try{w52Panel()}catch(e){}
  try{idxHeatPanel()}catch(e){const w=$('#hmwrap');if(w)w.innerHTML='<div class="card"><p class="mut">Heatmap needs the latest market data. Run the Evening update once.</p></div>'}
  countUps(view);
}
let _rz;window.addEventListener('resize',()=>{clearTimeout(_rz);_rz=setTimeout(()=>{if(document.getElementById('hmbox'))try{hmDraw()}catch(e){}
    if(MH.data&&(location.hash===''||location.hash==='#/market'))MH.charts.forEach(sp=>{const cv=document.getElementById(sp.id);if(cv)mchart(cv,sp,false)})},150)});

// ---------- top gainers and losers ----------
const GL={ix:'nifty50',tf:'r1d'};
const TFM={'1D':'r1d','1W':'r1w','1M':'r1m','3M':'r3m','6M':'r6m','1Y':'r1y','5Y':'r1y','MAX':'r1y'};
const GL_IX=[['nifty50','Nifty 50'],['midcap150','Midcap 150'],['smallcap250','Smallcap 250'],['smallcap500','Smallcap 500'],['microcap250','Microcap 250']];
const GL_TF=[['r1d','1D'],['r1w','1W'],['r1m','1M'],['r3m','3M']];
async function glPanel(){
  const box=$('#glbox');if(!box)return;
  const mem=await get('data/index_members.json','json');
  if(!mem){box.innerHTML='<div class="card"><p class="mut">Index lists are not built yet. Run the Evening update once (step 5d).</p></div>';return}
  const IXS=GL_IX.filter(x=>mem[x[0]]&&mem[x[0]].length);if(!IXS.some(x=>x[0]===GL.ix))GL.ix=IXS.length?IXS[0][0]:GL.ix;
  const P=await get('data/peers.json','json');
  const nm={},px={};if(P&&P.stocks)P.stocks.forEach(x=>{nm[x.s]=x.n;px[x.s]=x._o?x._o.px:x.px});
  const by={};(MH.data.stocks||[]).forEach(x=>by[x.s]=x);
  await liveLoad();
  const draw=()=>{
    const set=new Set(mem[GL.ix]||[]);
    // with live prices: today's move on top of the stored return, for stocks whose live 'previous close' matches our last close
    // fresh file (25 min) = live; an older file from today is still used, but labelled with its age
    const old=!LV&&liveKeep()?LVLAST:null,LX=LV||(old&&old.j),lvs=LX&&LX.s?LX.s:null;let nlive=0;
    const partial=!!(MH.data&&MH.data.last_date===new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}));
    const rows=[...set].map(s=>{if(!(by[s]&&by[s].r&&by[s].r[GL.tf]!=null))return null;let r=by[s].r[GL.tf],p=px[s];
      const l=lvs&&lvs[s];
      if(l&&l[0]!=null&&l[4]&&p&&Math.abs(l[4]/p-1)<0.004){r=GL.tf==='r1d'?(l[0]/l[4]-1)*100:((1+r/100)*(l[0]/l[4])-1)*100;p=l[0];nlive++}
      else if(l&&l[0]!=null&&p&&partial&&Math.abs(l[0]/p-1)<0.06){/* our stored 'last close' already holds a part-day bar from today: measure from the stored price instead */r=GL.tf==='r1d'&&l[4]?(l[0]/l[4]-1)*100:((1+r/100)*(l[0]/p)-1)*100;p=l[0];nlive++}
      return {s,r,mc:by[s].mc,px:p}}).filter(Boolean).sort((a,b)=>b.r-a.r);
    const liveOn=nlive>=Math.max(10,rows.length*0.5);
    const lt=liveOn?new Date(LX.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}):'';
    const top=rows.slice(0,10),bot=rows.slice(-10).reverse();
    const tb=a=>`<table class="peer"><thead><tr><th>Stock</th><th class="num">Price ₹</th><th class="num">Return</th></tr></thead><tbody>${a.map(r=>`<tr class="row" onclick="location.hash='#/stock/${esc(r.s)}'"><td><b>${esc(r.s)}</b><div class="mut" style="font-size:11px">${esc((nm[r.s]||'').slice(0,28))} · ${capOf(r.mc).split(' ')[0]}</div></td><td class="num">${r.px!=null?T.fmt(r.px,1):'–'}</td><td class="num ${cls(r.r)}">${r.r>=0?'+':''}${T.fmt(r.r,2)}%</td></tr>`).join('')}</tbody></table>`;
    const src=(mem.source||{})[GL.ix]==='NSE'?'official NSE constituent list':'approximated by market-cap rank (NSE list not available)';
    box.innerHTML=`<div class="card"><div class="seg" id="gl-ix" style="margin:0 0 8px">${IXS.map(([k,l])=>`<button data-k="${k}" class="${GL.ix===k?'on':''}">${l}</button>`).join('')}</div>
      <div class="two"><div><h3 style="margin:0 0 6px">Top gainers</h3>${tb(top)}</div><div><h3 style="margin:0 0 6px">Top losers</h3>${tb(bot)}</div></div>
      <p class="mut" style="font-size:12px;margin:10px 0 0">${rows.length} stocks in ${esc(IXS.find(x=>x[0]===GL.ix)[1])} with data · ${src} · ${liveOn?(old?('<b class="neg">last synced price from '+lt+' IST</b> (kept until the Evening update stores the close) · '):'<b class="pos">● Live</b> prices at '+lt+' IST, about 5 to 10 minutes delayed · ')+(GL.tf==='r1d'?'change from the previous close':'on top of the last close'):'price returns to the last close (no live prices file from today)'}.</p></div>`;
    box.querySelectorAll('#gl-ix button').forEach(b=>b.onclick=()=>{GL.ix=b.dataset.k;draw()});
    box.querySelectorAll('#gl-tf button').forEach(b=>b.onclick=()=>{GL.tf=b.dataset.k;draw()});
  };
  draw();
  clearInterval(window._glT);window._glT=setInterval(async()=>{if(location.hash!==''&&location.hash!=='#/market'){clearInterval(window._glT);return}if(!$('#glbox'))return;await liveLoad();draw();if(window._w52d&&$('#w52box'))window._w52d()},300000);
}

const W52={ix:'nifty50'};
async function w52Panel(){
  const box=$('#w52box');if(!box)return;
  const mem=await get('data/index_members.json','json');
  if(!mem){box.innerHTML='<div class="card"><p class="mut">Index lists are not built yet.</p></div>';return}
  const IXS=GL_IX.filter(x=>mem[x[0]]&&mem[x[0]].length);if(!IXS.some(x=>x[0]===W52.ix))W52.ix=IXS.length?IXS[0][0]:W52.ix;
  const P=await get('data/peers.json','json');
  const nm={},px={},mcs={};if(P&&P.stocks)P.stocks.forEach(x=>{nm[x.s]=x.n;px[x.s]=x._o?x._o.px:x.px});
  (MH.data.stocks||[]).forEach(x=>mcs[x.s]=x.mc);
  const N=v=>{const n=parseFloat(v);return isFinite(n)?n:null},F=(v,d)=>v.toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d});
  await liveLoad();
  const draw=()=>{
    const live=liveSrc(),lvs=live&&live.s?live.s:null;
    let haveLow=0,nlive=0;
    const rows=(mem[W52.ix]||[]).map(s=>{const r=D.rsk[s]&&(D.rsk[s]._o?Object.assign({},D.rsk[s],D.rsk[s]._o):D.rsk[s]);if(!r)return null;
      let p=N(px[s]),hi=N(r.high_52w),lo=N(r.low_52w);const pf=N(r.pct_from_high);
      if(hi==null&&p!=null&&pf!=null)hi=p/(1+pf/100);          // older data file: the high can be rebuilt from the distance
      if(p==null)return null;
      const l=lvs&&lvs[s];if(l&&l[0]!=null&&Math.abs(l[0]/p-1)<0.12){p=l[0];nlive++}
      if(hi!=null&&p>hi)hi=p;if(lo!=null&&p<lo)lo=p;     // a live price beyond the range makes a new high or low today
      if(lo!=null)haveLow++;
      return {s,p,hi,lo,dh:hi?(p/hi-1)*100:null,dl:lo?(p/lo-1)*100:null,mc:mcs[s]}}).filter(Boolean);
    const LXs=live&&live.s?live:null,liveOn=!!LXs&&nlive>=Math.max(10,rows.length*0.5);
    const lt=liveOn?new Date(live.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}):'';
    const near=(a,k,asc)=>a.filter(r=>r[k]!=null).sort((x,y)=>asc?x[k]-y[k]:y[k]-x[k]).slice(0,10);
    const hiL=near(rows,'dh',false),loL=near(rows,'dl',true);
    const nh=rows.filter(r=>r.dh!=null&&r.dh>-0.005).length,nl=rows.filter(r=>r.dl!=null&&r.dl<0.005).length;
    const tb=(a,k,lab,badge)=>`<table class="peer"><thead><tr><th>Stock</th><th class="num">Price ₹</th><th class="num">${lab} ₹</th><th class="num">${k==='dh'?'From high':'Above low'}</th></tr></thead><tbody>${a.map(r=>{const v=r[k],ex=k==='dh'?r.hi:r.lo,hit=k==='dh'?v>-0.005:v<0.005;
      return `<tr class="row" onclick="location.hash='#/stock/${esc(r.s)}'"><td><b>${esc(r.s)}</b>${hit?` <span class="tag ${k==='dh'?'pos':'neg'}" style="font-size:10px">${badge}</span>`:''}<div class="mut" style="font-size:11px">${esc((nm[r.s]||'').slice(0,28))} · ${(capOf(r.mc)||'').split(' ')[0]}</div></td><td class="num">${F(r.p,1)}</td><td class="num">${ex!=null?F(ex,1):'–'}</td><td class="num ${hit?'pos':k==='dh'?'neg':'pos'}">${k==='dh'?(v>-0.005?'0.0%':F(v,1)+'%'):(v<0.005?'0.0%':'+'+F(v,1)+'%')}</td></tr>`}).join('')}</tbody></table>`;
    const noLow=!haveLow?'<p class="mut" style="font-size:12.5px;margin:8px 0 0">The 52-week low needs the next risk data refresh (run <b>Compute risk and technicals</b> once).</p>':'';
    box.innerHTML=`<div class="card"><div class="seg" id="w52-ix" style="margin:0 0 8px">${IXS.map(([k,l])=>`<button data-k="${k}" class="${W52.ix===k?'on':''}">${l}</button>`).join('')}</div>
      <div class="two"><div><h3 style="margin:0 0 6px">At or near 52-week high <span class="mut" style="font-weight:400;font-size:12px">${nh} at a high</span></h3>${tb(hiL,'dh','52W high','AT HIGH')}</div>
      <div><h3 style="margin:0 0 6px">At or near 52-week low <span class="mut" style="font-weight:400;font-size:12px">${nl} at a low</span></h3>${haveLow?tb(loL,'dl','52W low','AT LOW'):''}${noLow}</div></div>
      <p class="mut" style="font-size:12px;margin:10px 0 0">${rows.length} stocks in ${esc(IXS.find(x=>x[0]===W52.ix)[1])} · ranked by distance from the 52-week high / low (closing prices) · ${liveOn?'<b class="pos">● live '+lt+' IST</b> for '+nlive+' of '+rows.length+' stocks (a stock beyond its range today shows a new high or low)':'last close.'}</p></div>`;
    box.querySelectorAll('#w52-ix button').forEach(b=>b.onclick=()=>{W52.ix=b.dataset.k;draw()});
  };
  window._w52d=draw;draw();
}

// ---------- treemap heatmap ----------
const HM={tf:'r1m',level:'sector',drill:null};
const HM_TF=[['r1d','1D'],['r1w','1W'],['r1m','1M'],['r3m','3M'],['r6m','6M'],['r1y','1Y']];
const HM_SC={r1d:3,r1w:5,r1m:10,r3m:18,r6m:28,r1y:45};
const HM_LV=[['macro','NSE group'],['sector','Sector'],['industry','Industry'],['basic_industry','Basic industry']];
function squarify(items,x,y,w,h){
  const tot=items.reduce((a,b)=>a+b.v,0);if(!tot||w<=0||h<=0)return [];
  const sc=w*h/tot,it=items.map(i=>Object.assign({},i,{a:i.v*sc})),out=[];let rect={x,y,w,h},row=[],i=0;
  const worst=(r,s)=>{const t=r.reduce((a,b)=>a+b.a,0);let mx=0,mn=1e18;r.forEach(q=>{mx=Math.max(mx,q.a);mn=Math.min(mn,q.a)});return Math.max(s*s*mx/(t*t),t*t/(s*s*mn))};
  const lay=(r,rc)=>{const t=r.reduce((a,b)=>a+b.a,0);
    if(rc.w>=rc.h){const cw=t/rc.h;let yy=rc.y;r.forEach(q=>{const hh=q.a/cw;out.push(Object.assign({},q,{x:rc.x,y:yy,w:cw,h:hh}));yy+=hh});return {x:rc.x+cw,y:rc.y,w:rc.w-cw,h:rc.h}}
    const ch=t/rc.w;let xx=rc.x;r.forEach(q=>{const ww=q.a/ch;out.push(Object.assign({},q,{x:xx,y:rc.y,w:ww,h:ch}));xx+=ww});return {x:rc.x,y:rc.y+ch,w:rc.w,h:rc.h-ch}};
  while(i<it.length){const side=Math.min(rect.w,rect.h),n=row.concat([it[i]]);if(!row.length||worst(row,side)>=worst(n,side)){row=n;i++}else{rect=lay(row,rect);row=[]}}
  if(row.length)lay(row,rect);return out;
}
function hmColor(r,tf){if(r==null)return ['var(--bg)','var(--m)'];const a=Math.min(1,Math.abs(r)/HM_SC[tf]),al=.18+.72*a;
  return [r>=0?`rgba(31,157,98,${al})`:`rgba(214,69,65,${al})`,a>.55?'#fff':'var(--t)']}
function hmGroups(){
  const d=MH.data,lv=HM.level,ind=D.ind||{},have=Object.keys(ind).length>0;
  const g={};
  (d.stocks||[]).forEach(s=>{const r=s.r[HM.tf];if(r==null)return;
    let name;if(have&&ind[s.s]&&ind[s.s][lv])name=ind[s.s][lv];else if(!have||lv==='industry'||lv==='sector')name=((D.uni.find(u=>u.symbol===s.s)||{}).industry)||'Other';else return;
    if(!name)name='Other';(g[name]=g[name]||[]).push(Object.assign({},s,{ret:r}))});
  return Object.entries(g).map(([name,a])=>{const mc=a.reduce((x,y)=>x+y.mc,0),w=a.reduce((x,y)=>x+y.mc*y.ret,0)/mc,sr=a.map(x=>x.ret).sort((x,y)=>x-y),m=sr.length>>1;
    return {name,v:mc,ret:w,med:sr.length%2?sr[m]:(sr[m-1]+sr[m])/2,n:a.length,stocks:a}}).sort((a,b)=>b.v-a.v);
}
// ---------- index heatmap (NSE style: menu | time frame | tiles) ----------
const IXH={g:'broad',tf:'r1d',sel:null};
const IXH_G=[['broad','Broad Market Indices'],['sectoral','Sectoral Indices'],['thematic','Thematic Indices'],['strategy','Strategy Indices'],['stocks','Stocks by industry']];
const IXH_TF=[['r1d','1D',5,'1 day'],['r1w','1W',8,'1 week'],['r1m','1M',15,'1 month'],['r3m','3M',25,'3 months'],['r6m','6M',35,'6 months'],['r1y','1Y',50,'1 year']];
let IXH_DATA,IXC,IXM,IXN;
const ixcol=(v,sc)=>{if(v==null)return '#8b94a3';if(Math.abs(v)<0.005)return '#9aa3b2';const t=Math.min(1,Math.abs(v)/sc),a=.5+.5*t;return v>0?`rgba(22,150,76,${a})`:`rgba(205,40,40,${a})`};
const ixf=v=>v==null?'n/a':(v>0?'+':'')+T.fmt(v,2)+'%';
const ixleg=sc=>`<div class="ixleg" title="Colour scale for this time frame">${[-1,-.6,-.2,0,.2,.6,1].map(m=>{const v=m*sc;return `<span style="background:${ixcol(v,sc)}">${m===0?'0%':(v>0?'+':'')+T.fmt(v,sc<10?1:0)+'%'}</span>`}).join('')}</div>`;
const ixtiles=(arr,sc)=>`<div class="ixg">${arr.map((r,i)=>`<div class="ixt${r.click?' ck':''}" ${r.click?`data-k="${esc(r.click)}"`:''} title="${esc(r.tip||r.n)}" style="background:${ixcol(r.v,sc)};animation-delay:${Math.min(i*14,420)}ms"><b>${esc(r.n)}</b><span class="ixv"><i>${r.l}</i><em>${ixf(r.v)}</em></span></div>`).join('')}</div>`;
async function ixMembers(name){
  if(IXC===undefined){try{IXC=await get('data/index_constituents.json','json')}catch(e){IXC=null}}
  const key=String(name).toLowerCase(),find=o=>{if(!o)return null;const k=Object.keys(o).find(x=>x.toLowerCase()===key);return k?o[k]:null};
  let m=find(IXC&&IXC.members);if(m&&m.length)return m;
  if(IXM===undefined){try{IXM=await get('data/index_members.json','json')}catch(e){IXM=null}}
  const al={'nifty 50':'nifty50','nifty midcap 150':'midcap150','nifty smallcap 250':'smallcap250','nifty smallcap 500':'smallcap500','nifty microcap 250':'microcap250'};
  return (IXM&&al[key]&&IXM[al[key]])||null;
}
async function idxHeatPanel(){
  const w=$('#hmwrap');if(!w)return;
  if(IXH_DATA===undefined){try{IXH_DATA=await get('data/index_heat.json','json')}catch(e){IXH_DATA=null}}
  const D0=IXH_DATA,tfo=IXH_TF.find(x=>x[0]===IXH.tf)||IXH_TF[0],sc=tfo[2],stocks=IXH.g==='stocks';
  w.innerHTML=`<div class="ixh"><div class="ixa">${IXH_G.map(([k,l])=>`<button data-g="${k}" class="${IXH.g===k?'on':''}">${l}</button>`).join('')}</div><div class="ixc" id="ixc"></div></div>`;
  w.querySelectorAll('.ixa button').forEach(b=>b.onclick=()=>{IXH.g=b.dataset.g;IXH.sel=null;HM.drill=null;idxHeatPanel()});
  w.querySelectorAll('.ixb button').forEach(b=>b.onclick=()=>{IXH.tf=b.dataset.t;HM.tf=b.dataset.t;idxHeatPanel()});
  HM.tf=IXH.tf;
  const box=$('#ixc');
  {const ixa=w.querySelector('.ixa');const al=()=>{if(!ixa||!box.isConnected)return;const hd=box.querySelector('.ixhead');ixa.style.marginTop=hd&&window.innerWidth>820?(hd.offsetHeight+(parseFloat(getComputedStyle(hd).marginBottom)||0))+'px':'0'};
   try{new MutationObserver(al).observe(box,{childList:true,subtree:true});if(window._ixR)window.removeEventListener('resize',window._ixR);window._ixR=al;window.addEventListener('resize',al)}catch(e){}}
  if(stocks){stocksHeat(box);return}
  if(!D0||!D0.groups){box.innerHTML='<div class="card"><p class="mut">The index data is not built yet. In the Actions tab, run <b>NSE index levels</b> once; it then updates on weekdays after the close.</p></div>';return}
  await liveLoad();
  const asof=String(D0.asof).slice(0,10),todayIST=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  const LGf=liveSrc();
  const GX=LGf&&LGf.ix&&todayIST>asof?LGf.ix:null;   // Groww index prices, every 5 minutes (Live prices and order flow workflow)
  const LVI=MH&&MH.idx&&MH.idx.idx&&MH.idx.d>asof?MH.idx:null;let nlive=0;   // Yahoo intraday as a fallback for the rest
  const find=(o,n)=>{if(!o)return null;const k=Object.keys(o).find(x=>x.toLowerCase()===n.toLowerCase());return k?o[k]:null};
  const L=(D0.groups[IXH.g]||[]).map(r=>{if(!r.c)return r;let lv=null;
    const gv=find(GX,r.n);if(gv!=null)lv=gv;else if(LVI){const y=(find(LVI.idx,r.n)||{}).y;if(y&&y.length)lv=y[y.length-1]}
    if(lv==null)return r;nlive++;const o=Object.assign({},r);o.c=lv;
    IXH_TF.forEach(t=>{const b=t[0]==='r1d'?r.c:(r[t[0]]!=null?r.c/(1+r[t[0]]/100):null);o[t[0]]=b?(lv/b-1)*100:r[t[0]]});return o});
  const gname=IXH_G.find(x=>x[0]===IXH.g)[1];
  const lvT=nlive?new Date(GX?LGf.t:LVI.gen+':00Z').toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}):'';
  if(IXH.sel){const ix=L.find(r=>r.n===IXH.sel);if(!ix)IXH.sel=null;else{await ixDrill(box,ix,gname,sc,tfo);return}}
  const miss=L.filter(r=>r[IXH.tf]==null).length;
  box.innerHTML=`<div class="ixhead"><b>${gname}</b> <span class="mut">(${L.length}) · ${tfo[3]} change · ${nlive?`<b class="pos">● live ${esc(lvT)} IST</b> for ${nlive} of ${L.length} (others: close of ${esc(D0.asof)})`:'as on '+esc(D0.asof)}</span>${ixleg(sc)}</div>${ixtiles(L.map(r=>({n:r.n.toUpperCase(),tip:r.n+' · click to see its stocks',v:r[IXH.tf],l:T.fmt(r.c,2),click:r.n})),sc)}
   <p class="mut" style="font-size:12px;margin:10px 0 0">NSE end-of-day index closes. Click an index to see its stocks. Colour is the change over the chosen time frame, stronger colour means a bigger move; the scale is shown above and changes with the time frame.${miss?` <b>${miss} of ${L.length}</b> indices do not yet have enough history for ${tfo[3]} and show n/a; the history grows by one day each weekday (${D0.history_days} days stored).`:''}</p>`;
  box.querySelectorAll('.ixt.ck').forEach(t=>t.onclick=()=>{IXH.sel=t.dataset.k;idxHeatPanel()});
}
function ixStockRows(syms){
  if(!IXN){IXN={};(D.uni||[]).forEach(u=>IXN[u.symbol]=u.company)}
  const by={};((MH.data&&MH.data.stocks)||[]).forEach(s=>by[s.s]=s);
  return syms.map(x=>by[x]).filter(Boolean);
}
async function ixDrill(box,ix,gname,sc,tfo){
  const back=`<a class="ixback" id="ixback">← ${gname}</a>`;
  box.innerHTML=`<div class="ixhead">${back}<b>${esc(ix.n.toUpperCase())}</b> <a class="link" href="${ixHref(ix.n)}">Open chart ›</a> <span class="mut">${T.fmt(ix.c,2)} · index ${ixf(ix[IXH.tf])} over ${tfo[3]}</span></div><div class="skel" style="height:160px"></div>`;
  $('#ixback').onclick=()=>{IXH.sel=null;idxHeatPanel()};
  const mem=await ixMembers(ix.n);
  if(!mem||!mem.length){box.querySelector('.skel').outerHTML=`<div class="card"><p class="mut">The stock list for this index is not available yet. NSE's list file for it was not found by the update job, so only the index level is shown. Run <b>NSE index levels</b> again, or tell me which indices you need first.</p></div>`;return}
  const rows=ixStockRows(mem).filter(s=>s.r&&s.r[IXH.tf]!=null).sort((a,b)=>b.mc-a.mc);
  const mc=rows.reduce((a,b)=>a+b.mc,0),wr=mc?rows.reduce((a,b)=>a+b.mc*b.r[IXH.tf],0)/mc:null,ssc=sc*1.6;
  box.innerHTML=`<div class="ixhead">${back}<b>${esc(ix.n.toUpperCase())}</b> <a class="link" href="${ixHref(ix.n)}">Open chart ›</a> <span class="mut">${rows.length} of ${mem.length} stocks with data · ${ixf(wr)} market-cap weighted · index ${ixf(ix[IXH.tf])} · ${tfo[3]}</span>${ixleg(ssc)}</div>
   ${ixtiles(rows.map(s=>({n:s.s,tip:(IXN&&IXN[s.s]||s.s)+' · ₹'+T.fmt(s.mc,0)+' cr',v:s.r[IXH.tf],l:'₹'+T.fmt(s.mc,0)+' cr',click:s.s})),ssc)}
   <p class="mut" style="font-size:12px;margin:10px 0 0">Stocks are listed by market cap. Click a stock to open it. The weighted figure uses market caps, not NSE's index weights, so it can differ a little from the index move.</p>`;
  $('#ixback').onclick=()=>{IXH.sel=null;idxHeatPanel()};
  box.querySelectorAll('.ixt.ck').forEach(t=>t.onclick=()=>{location.hash='#/stock/'+t.dataset.k});
}
function stocksHeat(box){
  const d=MH&&MH.data;
  if(!d||!d.stocks){box.innerHTML='<div class="card"><p class="mut">Stock data is not available. Run the Evening update once.</p></div>';return}
  const tf=IXH.tf,tfo=IXH_TF.find(x=>x[0]===tf),sc=HM_SC[tf],have=D.ind&&Object.keys(D.ind).length>0;
  const lvs=HM_LV.filter(([k])=>have&&Object.values(D.ind).some(r=>r[k]));
  if(have&&lvs.length&&!lvs.some(([k])=>k===HM.level))HM.level=lvs[0][0];
  if(!have&&!['sector','industry'].includes(HM.level))HM.level='sector';
  const groups=hmGroups();
  const seg=`<div class="seg" id="ix-lv">${(have?lvs:[['sector','Sector'],['industry','Industry']]).map(([k,l])=>`<button data-k="${k}" class="${HM.level===k?'on':''}">${l}</button>`).join('')}</div>`;
  if(HM.drill&&!groups.find(g=>g.name===HM.drill))HM.drill=null;
  if(!HM.drill){
    box.innerHTML=`<div class="ixhead"><b>Stocks by industry</b><span class="mut">(${groups.length}) · ${tfo[3]} change, market-cap weighted · ${d.n_stocks} stocks</span>${seg}${ixleg(sc)}</div>${ixtiles(groups.map(g=>({n:g.name.toUpperCase(),tip:g.name+' · '+T.pct(g.ret,2)+' weighted · '+T.pct(g.med,2)+' median · click to see its stocks',v:g.ret,l:g.n+' stocks',click:g.name})),sc)}
     <p class="mut" style="font-size:12px;margin:10px 0 0">Our own grouping of the ~750 stocks (not NSE indices). Click a tile to see its stocks. Colour is the market-cap weighted change over the time frame.</p>`;
    box.querySelectorAll('.ixt.ck').forEach(t=>t.onclick=()=>{HM.drill=t.dataset.k;idxHeatPanel()});
  }else{
    const g=groups.find(x=>x.name===HM.drill),rows=g.stocks.slice().sort((a,b)=>b.mc-a.mc).slice(0,160),ssc=sc*1.6;
    box.innerHTML=`<div class="ixhead"><a class="ixback" id="ixback">← All</a><b>${esc(g.name.toUpperCase())}</b><span class="mut">${g.n} stocks · ${ixf(g.ret)} weighted · ${ixf(g.med)} median · ${tfo[3]}</span><a href="#/sector/${HM.level}/${encodeURIComponent(g.name)}" class="ixback">Open page →</a>${ixleg(ssc)}</div>
     ${ixtiles(rows.map(s=>({n:s.s,tip:((D.uni.find(u=>u.symbol===s.s)||{}).company||s.s)+' · ₹'+T.fmt(s.mc,0)+' cr',v:s.ret,l:'₹'+T.fmt(s.mc,0)+' cr',click:s.s})),ssc)}
     <p class="mut" style="font-size:12px;margin:10px 0 0">Listed by market cap${g.n>rows.length?` (largest ${rows.length} of ${g.n})`:''}. Click a stock to open it.</p>`;
    $('#ixback').onclick=()=>{HM.drill=null;idxHeatPanel()};
    box.querySelectorAll('.ixt.ck').forEach(t=>t.onclick=()=>{location.hash='#/stock/'+t.dataset.k});
  }
  const sg=$('#ix-lv');if(sg)sg.querySelectorAll('button').forEach(b=>b.onclick=()=>{HM.level=b.dataset.k;HM.drill=null;idxHeatPanel()});
}
function heatmapPanel(target){
  const w=target||$('#hmwrap');if(!w)return;
  const have=D.ind&&Object.keys(D.ind).length>0;
  const lvs=HM_LV.filter(([k])=>have&&Object.values(D.ind).some(r=>r[k]));
  if(!have&&['macro','basic_industry'].includes(HM.level))HM.level='sector';
  if(have&&lvs.length&&!lvs.some(([k])=>k===HM.level))HM.level=lvs[0][0];
  w.innerHTML=`<div class="hmbar"><div class="seg" id="hm-tf">${HM_TF.map(([k,l])=>`<button data-k="${k}" class="${HM.tf===k?'on':''}">${l}</button>`).join('')}</div>
   ${have?`<div class="seg" id="hm-lv">${lvs.map(([k,l])=>`<button data-k="${k}" class="${HM.level===k?'on':''}">${l}</button>`).join('')}</div>`:'<span class="mut" style="font-size:12px">Using the basic industry tag. Run <b>Fetch industry classification</b> in Actions for NSE sectors.</span>'}
   <span class="hmcrumb" id="hm-crumb"></span></div>
   <div id="hmbox" class="hmbox"></div>
   <div class="hmleg"><span>−${HM_SC[HM.tf]}%</span><i></i><span>0</span><i class="g"></i><span>+${HM_SC[HM.tf]}%</span><em class="mut">Returns use the latest close vs the close ${({r1d:'one trading day',r1w:'7 days',r1m:'one month',r3m:'three months',r6m:'six months',r1y:'one year'})[HM.tf]} earlier. Group return is weighted by market cap.</em></div>`;
  $('#hm-tf').querySelectorAll('button').forEach(b=>b.onclick=()=>{HM.tf=b.dataset.k;heatmapPanel(w)});
  const lv=$('#hm-lv');if(lv)lv.querySelectorAll('button').forEach(b=>b.onclick=()=>{HM.level=b.dataset.k;HM.drill=null;heatmapPanel(w)});
  hmDraw();
}
function hmDraw(){
  const box=$('#hmbox');if(!box)return;
  const W=box.clientWidth,Hh=W<600?460:600;box.style.height=Hh+'px';
  let items,drill=HM.drill,tf=HM.tf;
  const groups=hmGroups();
  if(drill){const g=groups.find(x=>x.name===drill);if(!g){HM.drill=null;drill=null}}
  const crumb=$('#hm-crumb');
  if(drill){const g=groups.find(x=>x.name===drill);
    items=g.stocks.map(s=>({name:s.s,v:s.mc,ret:s.ret,stock:s.s,mc:s.mc}));
    crumb.innerHTML=`<a id="hm-back">← All</a> <b>${esc(drill)}</b> <a href="#/sector/${HM.level}/${encodeURIComponent(drill)}" style="margin:0 6px">Open page →</a> <span class="mut">${g.n} stocks · ${T.pct(g.ret,1)} weighted · ${T.pct(g.med,1)} median</span>`;
    crumb.querySelector('#hm-back').onclick=()=>{HM.drill=null;hmDraw()}}
  else{items=groups.map(g=>({name:g.name,v:g.v,ret:g.ret,n:g.n,med:g.med}));crumb.innerHTML=`<span class="mut">Click a block to see its stocks</span>`}
  items=items.filter(i=>i.v>0).sort((a,b)=>b.v-a.v);
  // in a stock view, keep the biggest names readable and fold the long tail into one block
  const CAP=W<600?24:40;
  if(drill&&items.length>CAP+3){const rest=items.slice(CAP),tv=rest.reduce((x,y)=>x+y.v,0);
    items=items.slice(0,CAP).concat([{name:'Other '+rest.length+' stocks',v:tv,ret:rest.reduce((x,y)=>x+y.v*y.ret,0)/tv,other:true,n:rest.length}])}
  const rects=squarify(items,0,0,W,Hh);
  box.innerHTML=rects.map((r,i)=>{const [bg,fg]=hmColor(r.ret,tf),big=r.w>110&&r.h>64,mid=r.w>70&&r.h>46;
    return `<div class="hmt${r.other?' oth':''}" data-i="${i}" style="--s:${(1+Math.min(.09,18/Math.max(r.w,r.h))).toFixed(4)};left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;animation-delay:${Math.min(i*12,400)}ms"><div style="background:${bg};color:${fg}">${mid?`<b>${esc(r.name)}</b><span>${T.pct(r.ret,1)}</span>${big&&!r.stock&&!r.other?`<small>${r.n} stocks</small>`:''}`:''}</div></div>`}).join('')+'<div id="hmtip" class="hmtip"></div>';
  const tip=$('#hmtip');
  const tipTxt=r=>r.stock?`<b>${esc(r.name)}</b><br>${T.pct(r.ret,2)} · ₹${T.fmt(r.mc,0)} cr`:r.other?`<b>${esc(r.name)}</b><br>${T.pct(r.ret,2)} weighted`:`<b>${esc(r.name)}</b><br>${T.pct(r.ret,2)} weighted · ${T.pct(r.med,2)} median<br>${r.n} stocks`;
  const pop=document.createElement('div');pop.className='hmpop';box.appendChild(pop);
  if(!window.__hmScroll){window.__hmScroll=1;addEventListener('scroll',()=>{const t=document.getElementById('hmtip'),q=document.querySelector('.hmpop');if(t)t.style.opacity=0;if(q)q.classList.remove('on')},{passive:true})}
  box.querySelectorAll('.hmt').forEach(el=>{const r=rects[+el.dataset.i],tiny=!(r.w>70&&r.h>46);
    el.onmouseenter=()=>{
      if(tiny){const [bg,fg]=hmColor(r.ret,tf),pw=Math.max(172,r.w),ph=Math.max(86,r.h);
        let px=r.x+r.w/2-pw/2,py=r.y+r.h/2-ph/2;px=Math.max(0,Math.min(W-pw,px));py=Math.max(0,Math.min(Hh-ph,py));
        pop.style.cssText=`left:${px}px;top:${py}px;width:${pw}px;height:${ph}px;background:linear-gradient(${bg},${bg}),var(--p);color:${fg}`;
        pop.innerHTML=`<b>${esc(r.name)}</b><span>${T.pct(r.ret,1)}</span><small>${r.stock?'₹'+T.fmt(r.mc,0)+' cr':(r.n||'')+' stocks'}</small>`;
        pop.classList.add('on');tip.style.opacity=0}
      else{pop.classList.remove('on');tip.innerHTML=tipTxt(r);tip.style.opacity=1}};
    el.onmousemove=e=>{if(tiny)return;const b=box.getBoundingClientRect();let x=e.clientX-b.left+14,y=e.clientY-b.top+14;if(x>W-170)x=e.clientX-b.left-170;tip.style.left=x+'px';tip.style.top=y+'px'};
    el.onmouseleave=()=>{tip.style.opacity=0;pop.classList.remove('on')};
    el.onclick=()=>{if(r.other)return;if(r.stock)location.hash='#/stock/'+r.stock;else{HM.drill=r.name;hmDraw()}}});
}

// ---------- peers ----------
const PR={lvl:null,sort:'mc',dir:-1};
const PCOLS=[['mc','Mkt cap ₹cr',0,'x'],['pe','P/E',1,'x'],['pb','P/B',2,'x'],['ev','EV/EBITDA',1,'x'],['roe','ROE %',1,''],['roce','ROCE %',1,''],['nm','Net margin %',1,''],['rg','Rev CAGR %',1,''],['r1y','1Y return %',1,'']];
const PLV=[['ind','Industry'],['sec','Sector'],['macro','NSE group']];
const medOf=a=>{a=a.filter(v=>v!=null&&isFinite(v)).sort((x,y)=>x-y);if(!a.length)return null;const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2};
async function peersTab(s){
  const box=$('#peerbody');if(!box)return;
  const P=await get('data/peers.json','json');
  if(!P||!P.stocks){box.innerHTML='<div class="card"><p class="mut">Peer data not built yet. Run the Evening update once.</p></div>';return}
  const me=P.stocks.find(x=>x.s===s);
  if(!me){box.innerHTML='<div class="card"><p class="mut">This stock is not in the peer table.</p></div>';return}
  const members=lv=>P.stocks.filter(x=>x[lv]&&x[lv]===me[lv]);
  if(!PR.lvl||!members(PR.lvl).length)PR.lvl='ind';
  if(members(PR.lvl).length<4){const alt=PLV.map(x=>x[0]).find(l=>members(l).length>=4);if(alt)PR.lvl=alt}
  const draw=()=>{
    const g=members(PR.lvl),name=me[PR.lvl];
    const num=v=>v!=null&&isFinite(v);
    const rows=g.slice().sort((a,b)=>{const x=a[PR.sort],y=b[PR.sort];if(!num(x)&&!num(y))return 0;if(!num(x))return 1;if(!num(y))return -1;return (x-y)*PR.dir});
    const cols=PCOLS.filter(c=>c[0]==='mc'||g.filter(x=>num(x[c[0]])).length>=Math.max(2,g.length*0.3));
    const has=k=>cols.some(c=>c[0]===k);
    const med={};PCOLS.forEach(c=>med[c[0]]=medOf(g.map(x=>x[c[0]])));
    // cap-weighted P/E and P/B (total cap / total earnings)
    const wv=(k)=>{let mc=0,e=0;g.forEach(x=>{if(num(x.mc)&&num(x[k])&&x[k]>0){mc+=x.mc;e+=x.mc/x[k]}});return e?mc/e:null};
    const rank=(k,hi)=>{const v=me[k];if(!num(v))return '–';const a=g.filter(x=>num(x[k])).map(x=>x[k]).sort((p,q)=>hi?q-p:p-q);return (a.indexOf(v)+1)+' of '+a.length};
    const prem=(k)=>{const v=me[k],m=med[k];if(!num(v)||!num(m)||!m)return '';const p=(v/m-1)*100;return `<span class="${p>0?'neg':'pos'}" style="font-size:12px">${p>=0?'+':''}${T.fmt(p,0)}% vs median</span>`};
    const tl=(k,l,d,hi)=>`<div class="tile"><div class="k">${l}</div><div class="tv">${num(me[k])?T.fmt(me[k],d):'–'}</div><div class="k" style="margin-top:2px">Median ${num(med[k])?T.fmt(med[k],d):'–'} · rank ${rank(k,hi)}</div></div>`;
    const cell=(r,c)=>{const v=r[c[0]];return `<td class="num ${PR.sort===c[0]?'sorted':''}">${num(v)?T.fmt(v,c[2]):'–'}${c[0]==='mc'&&num(v)?` <small class="mut">${capOf(v).split(' ')[0]}</small>`:''}</td>`};
    box.innerHTML=`<div class="card"><h3>Peers · ${esc(name)} <span class="mut" style="font-weight:400;font-size:12px">${g.length} stocks · <a href="#/sector/${PR.lvl}/${encodeURIComponent(name)}">Open ${esc(name)} page →</a></span>
       <span class="seg" id="plv" style="margin-left:auto">${PLV.filter(l=>members(l[0]).length>=2).map(l=>`<button data-k="${l[0]}" class="${PR.lvl===l[0]?'on':''}">${l[1]}</button>`).join('')}</span></h3>
      <div class="mtiles">${has('pe')?tl('pe','P/E',1,false):''}${has('pb')?tl('pb','P/B',2,false):''}${has('ev')?tl('ev','EV/EBITDA',1,false):''}${has('roe')?tl('roe','ROE %',1,true):''}${has('roce')?tl('roce','ROCE %',1,true):''}${has('rg')?tl('rg','Revenue CAGR %',1,true):''}</div>
      <p class="mut" style="font-size:12.5px;margin:10px 0 0">${esc(s)} P/E ${num(me.pe)?T.fmt(me.pe,1)+'x':'–'} ${prem('pe')} · P/B ${num(me.pb)?T.fmt(me.pb,2)+'x':'–'} ${prem('pb')} · group weighted P/E ${num(wv('pe'))?T.fmt(wv('pe'),1)+'x':'–'}, weighted P/B ${num(wv('pb'))?T.fmt(wv('pb'),2)+'x':'–'}.
      Rank 1 is the highest for ROE, ROCE and growth, and the cheapest for the multiples.</p></div>
     <div class="card" style="overflow-x:auto"><table class="peer"><thead><tr><th>Company</th>${cols.map(c=>`<th class="num sortable ${PR.sort===c[0]?'sorted':''}" data-k="${c[0]}">${c[1]}${PR.sort===c[0]?(PR.dir<0?' ▼':' ▲'):''}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r=>`<tr class="${r.s===s?'me':''}" data-s="${esc(r.s)}"><td><b>${esc(r.s)}</b><div class="k">${esc(r.n)}</div></td>${cols.map(c=>cell(r,c)).join('')}</tr>`).join('')}
      <tr class="medrow"><td><b>Median</b></td>${cols.map(c=>`<td class="num">${num(med[c[0]])?T.fmt(med[c[0]],c[2]):'–'}</td>`).join('')}</tr></tbody></table></div>
     <p class="mut" style="font-size:12px">Groups come from Yahoo Finance industry tags (the NSE group is shown as a wider fallback). Multiples are for the latest financial year. Negative or missing values are left out of medians. Columns that do not apply to most of the group (for example EV/EBITDA for banks) are hidden. Revenue CAGR can be distorted by mergers.</p>`;
    box.querySelectorAll('#plv button').forEach(b=>b.onclick=()=>{PR.lvl=b.dataset.k;draw()});
    box.querySelectorAll('th.sortable').forEach(th=>th.onclick=()=>{const k=th.dataset.k;if(PR.sort===k)PR.dir*=-1;else{PR.sort=k;PR.dir=-1}draw()});
    box.querySelectorAll('tbody tr[data-s]').forEach(tr=>tr.onclick=()=>{location.hash='#/stock/'+tr.dataset.s+'/peers'});
  };
  draw();
}

// ---------- sector / industry page ----------
const SR={sort:'mc',dir:-1};
async function sectorPage(lv,name){
  view.innerHTML=SKEL;
  const P=await get('data/peers.json','json');
  if(!P||!P.stocks){view.innerHTML='<div class="card"><p class="mut">Peer data not built yet. Run the Evening update once.</p></div>';return}
  const num=v=>v!=null&&isFinite(v);
  const g=P.stocks.filter(x=>x[lv]===name),all=P.stocks.filter(x=>num(x.mc));
  if(!g.length){view.innerHTML=`<div class="crumb"><a href="#/market">Market Overview</a></div><div class="card"><p class="mut">No stocks found for ${esc(name)}.</p></div>`;return}
  const tot=all.reduce((a,x)=>a+x.mc,0),gm=g.reduce((a,x)=>a+(num(x.mc)?x.mc:0),0);
  const wv=k=>{let mc=0,e=0;g.forEach(x=>{if(num(x.mc)&&num(x[k])&&x[k]>0){mc+=x.mc;e+=x.mc/x[k]}});return e?mc/e:null};
  const wr=k=>{let m=0,s=0;g.forEach(x=>{if(num(x.mc)&&num(x[k])){m+=x.mc;s+=x.mc*x[k]}});return m?s/m:null};
  const withT=g.filter(x=>x.a200!=null),a200=withT.length?withT.filter(x=>x.a200===1).length/withT.length*100:null;
  const lvName={ind:'Industry',sec:'Sector',macro:'NSE group'}[lv]||'Group';
  const tl=(k,v,sub)=>`<div class="tile"><div class="k">${k}</div><div class="tv">${v}</div>${sub?`<div class="k" style="margin-top:2px">${sub}</div>`:''}</div>`;
  const f=(v,d,s='')=>num(v)?T.fmt(v,d)+s:'–';
  const pc=v=>num(v)?`<span class="${cls(v)}">${v>=0?'+':''}${T.fmt(v,1)}%</span>`:'–';
  // parent groups for context
  const first=g[0],others=[['sec','Sector'],['macro','NSE group']].filter(([l])=>l!==lv&&first[l]);
  const cols=PCOLS.filter(c=>c[0]==='mc'||g.filter(x=>num(x[c[0]])).length>=Math.max(2,g.length*0.3));
  const draw=()=>{
    const rows=g.slice().sort((a,b)=>{const x=a[SR.sort],y=b[SR.sort];if(!num(x)&&!num(y))return 0;if(!num(x))return 1;if(!num(y))return -1;return (x-y)*SR.dir});
    const med={};cols.forEach(c=>med[c[0]]=medOf(g.map(x=>x[c[0]])));
    const top=g.filter(x=>num(x.mc)).sort((a,b)=>b.mc-a.mc),t5=top.slice(0,5).reduce((a,x)=>a+x.mc,0);
    $('#sbody').innerHTML=`<div class="card"><h3>${esc(lvName)} snapshot <span class="mut" style="font-weight:400;font-size:12px">${g.length} stocks${others.length?' · '+others.map(([l,n])=>`${n}: <a href="#/sector/${l}/${encodeURIComponent(first[l])}">${esc(first[l])}</a>`).join(' · '):''}</span></h3>
      <div class="mtiles">${tl('Market cap',num(gm)?'₹'+T.fmt(gm,0)+' cr':'–',num(tot)&&tot?T.fmt(gm/tot*100,1)+'% of all tracked stocks':'')}${tl('Weighted P/E',f(wv('pe'),1,'x'),'Median '+f(medOf(g.map(x=>x.pe)),1,'x'))}${tl('Weighted P/B',f(wv('pb'),2,'x'),'Median '+f(medOf(g.map(x=>x.pb)),2,'x'))}${tl('Median ROE',f(medOf(g.map(x=>x.roe)),1,'%'))}${tl('Median ROCE',f(medOf(g.map(x=>x.roce)),1,'%'))}${tl('Median revenue CAGR',f(medOf(g.map(x=>x.rg)),1,'%'))}${tl('1M return',pc(wr('r1m')),'cap-weighted')}${tl('1Y return',pc(wr('r1y')),'cap-weighted')}${tl('Above 200-DMA',a200==null?'–':T.fmt(a200,0)+'%','of stocks')}${tl('Top 5 share',gm?T.fmt(t5/gm*100,0)+'%':'–','of group market cap')}</div></div>
     <div class="card" style="overflow-x:auto"><h3>Constituents</h3><table class="peer"><thead><tr><th>Company</th>${cols.map(c=>`<th class="num sortable ${SR.sort===c[0]?'sorted':''}" data-k="${c[0]}">${c[1]}${SR.sort===c[0]?(SR.dir<0?' ▼':' ▲'):''}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r=>`<tr data-s="${esc(r.s)}"><td><b>${esc(r.s)}</b><div class="k">${esc(r.n)}</div></td>${cols.map(c=>`<td class="num ${SR.sort===c[0]?'sorted':''}">${num(r[c[0]])?T.fmt(r[c[0]],c[2]):'–'}</td>`).join('')}</tr>`).join('')}
      <tr class="medrow"><td><b>Median</b></td>${cols.map(c=>`<td class="num">${num(med[c[0]])?T.fmt(med[c[0]],c[2]):'–'}</td>`).join('')}</tr></tbody></table></div>
     <p class="mut" style="font-size:12px">Weighted P/E and P/B = total market cap divided by total earnings (or book value) of the stocks with positive values. Returns are weighted by market cap. Groups come from NSE's Nifty 500 list and Yahoo Finance tags.</p>`;
    document.querySelectorAll('#sbody th.sortable').forEach(th=>th.onclick=()=>{const k=th.dataset.k;if(SR.sort===k)SR.dir*=-1;else{SR.sort=k;SR.dir=-1}draw()});
    document.querySelectorAll('#sbody tbody tr[data-s]').forEach(tr=>tr.onclick=()=>{location.hash='#/stock/'+tr.dataset.s+'/peers'});
  };
  view.innerHTML=`<div class="crumb"><a href="#/market">Market Overview</a> › ${esc(lvName)}</div><h1 style="margin:0 0 12px;font-size:24px">${esc(name)}</h1><div id="sbody"></div>`;
  draw();
}

// ---------- screener ----------
let FILT={q:'',rel:'all',ind:'all'};
// key, label, decimals, group, accepted names (longest names are matched first), 's' = text field
const SCF=[
 ['mc','Market capitalization',0,'Size',['market capitalization','market cap','mcap']],
 ['px','Price',1,'Size',['current price','price','cmp']],
 ['pe','Price to earning',1,'Valuation',['price to earnings','price to earning','p/e','pe']],
 ['pb','Price to book value',2,'Valuation',['price to book value','price to book','p/b','pb']],
 ['ev','EV/EBITDA',1,'Valuation',['ev/ebitda','ev to ebitda']],
 ['up','Fair value upside',0,'Valuation',['fair value upside','upside']],
 ['roe','Return on equity',1,'Quality',['return on equity','roe']],
 ['roce','Return on capital employed',1,'Quality',['return on capital employed','roce']],
 ['nm','Net margin',1,'Quality',['net profit margin','net margin','npm']],
 ['de','Debt to equity',2,'Quality',['debt to equity','debt / equity','de']],
 ['c3','Cash to profit 3 years',0,'Quality',['cash to profit 3 years','cash conversion']],
 ['cw','Cash warnings',0,'Quality',['cash warnings']],
 ['rg','Revenue growth',1,'Growth',['revenue growth','sales growth','revenue cagr']],
 ['ng','Profit growth',1,'Growth',['profit growth','net income growth','net income cagr']],
 ['r1m','1 month return',1,'Momentum',['1 month return','return over 1 month','return 1 month']],
 ['r1y','1 year return',1,'Momentum',['1 year return','return over 1 year','return 1 year']],
 ['rsi','RSI',0,'Momentum',['rsi']],
 ['a200','Above 200 DMA',0,'Momentum',['price above 200 dma','above 200 dma']],
 ['st','Weinstein stage',0,'Stages and breakouts',['weinstein stage','stage']],
 ['sn','Days since new Stage 2',0,'Stages and breakouts',['days since new stage 2']],
 ['ab','From 150 day average',1,'Stages and breakouts',['from 150 day average']],
 ['hd','Days since new 52 week high',0,'Stages and breakouts',['days since new 52 week high']],
 ['hv','Volume on that new high',2,'Stages and breakouts',['volume on that new high']],
 ['rx','Days since RS crossed above 0',0,'Stages and breakouts',['days since rs crossed above 0']],
 ['dp','Delivery percentage',0,'Order flow',['delivery percentage','delivery']],
 ['score','Order flow score',0,'Order flow',['order flow score']],
 ['bias','Order flow bias',0,'Order flow',['order flow bias'],'s'],
 ['rs1w','Relative strength 1W',1,'Relative strength',['relative strength 1w','rs 1w']],
 ['rs3m','Relative strength 3M',1,'Relative strength',['relative strength 3m','rs 3m']],
 ['rs6m','Relative strength 6M',1,'Relative strength',['relative strength 6m','rs 6m']],
 ['rs1y','Relative strength 1Y',1,'Relative strength',['relative strength 1y','rs 1y']],
 ['cq','Current quarter EPS growth',1,'CAN SLIM',['quarterly eps growth','current quarter eps growth','eps growth quarter','cq eps growth']],
 ['cq1','Previous quarter EPS growth',1,'CAN SLIM',['previous quarter eps growth','prior quarter eps growth']],
 ['cs','Current quarter sales growth',1,'CAN SLIM',['quarterly sales growth','current quarter sales growth','sales growth quarter']],
 ['ae3','3 year EPS growth',1,'CAN SLIM',['3 year eps growth','three year eps growth','eps growth 3y','annual eps growth']],
 ['nh','From 52 week high',1,'CAN SLIM',['from 52 week high','distance from 52 week high','52 week high distance']],
 ['vs','Volume vs 50 day average',2,'CAN SLIM',['volume vs 50 day average','volume surge','volume ratio']],
 ['ud','Up down volume ratio',2,'CAN SLIM',['up down volume ratio','accumulation distribution ratio','up volume ratio']],
 ['aem','Weakest year EPS growth',1,'CAN SLIM',['weakest year eps growth','minimum annual eps growth']],
 ['rsr','RS rating',0,'CAN SLIM',['rs rating','relative strength rating']],
 ['roec','ROE confirmed',1,'CAN SLIM',['roe confirmed','confirmed roe']],
 ['lq','Liquid stock',0,'CAN SLIM',['liquid stock']],
 ['inst','FII DII holding',1,'CAN SLIM',['institutional holding','fii dii holding']],
 ['instd','FII DII holding change',1,'CAN SLIM',['institutional holding change','fii dii holding change']],
 ['e0','EPS latest quarter',2,'EPS by quarter',['eps latest quarter','latest quarter eps','eps current quarter']],
 ['e1','EPS 1 quarter back',2,'EPS by quarter',['eps 1 quarter back']],
 ['e2','EPS 2 quarters back',2,'EPS by quarter',['eps 2 quarters back']],
 ['e3','EPS 3 quarters back',2,'EPS by quarter',['eps 3 quarters back']],
 ['e4','EPS 4 quarters back',2,'EPS by quarter',['eps 4 quarters back','eps same quarter last year']],
 ['e5','EPS 5 quarters back',2,'EPS by quarter',['eps 5 quarters back']],
 ['e6','EPS 6 quarters back',2,'EPS by quarter',['eps 6 quarters back']],
 ['e7','EPS 7 quarters back',2,'EPS by quarter',['eps 7 quarters back']],
 ['a0','EPS last 12 months',2,'EPS by year',['eps last 12 months','eps ttm','annual eps']],
 ['a1','EPS 1 year back',2,'EPS by year',['eps 1 year back']],
 ['a2','EPS 2 years back',2,'EPS by year',['eps 2 years back']],
 ['a3','EPS 3 years back',2,'EPS by year',['eps 3 years back']],
 ['a4','EPS 4 years back',2,'EPS by year',['eps 4 years back']],
 ['ind','Industry',0,'Text',['industry','sector'],'s'],
 ['cap','Cap class',0,'Text',['market cap class','cap class','cap size'],'s']];
const SCK={};SCF.forEach(f=>SCK[f[0]]=f);
const SC_AL=[];SCF.forEach(f=>f[4].forEach(a=>SC_AL.push([a,f[0]])));
SC_AL.sort((a,b)=>b[0].length-a[0].length);
const SC_RE=SC_AL.map(([a,k])=>[new RegExp('(?<![\\w@])'+a.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&').replace(/\s+/g,'\\s+')+'(?![\\w])','gi'),k]);
const SC_EXAMPLE='Market capitalization > 500 AND\nPrice to earning < 15 AND\nReturn on capital employed > 22%';
const SC_LIB=[
 ['Popular themes','Ready-made ideas to start from',[
  ['Quality compounders','High returns, low debt, growing sales','Return on equity > 15 AND\nReturn on capital employed > 15 AND\nDebt to equity < 0.6 AND\nRevenue growth > 10'],
  ['Value picks','Cheap on earnings and book value, with decent returns','Price to earning < 18 AND\nPrice to book value < 2.5 AND\nReturn on equity > 12'],
  ['Growth at a fair price','PEG below 1 with real profit growth','Price to earning / Profit growth < 1 AND\nProfit growth > 10 AND\nPrice to earning > 0'],
  ['Debt-free and profitable','Almost no debt, healthy margins','Debt to equity < 0.1 AND\nReturn on equity > 12 AND\nNet margin > 8'],
  ['Undervalued vs fair value','Saved fair value well above the price','Fair value upside > 20 AND\nReturn on equity > 10'],
  ['Small cap gems','Small caps with strong returns and low debt','Cap class = "Small cap" AND\nReturn on equity > 15 AND\nDebt to equity < 0.5']]],
 ['Price and momentum','Trend and strength screens',[
  ['Momentum leaders','Up over 1 month and 1 year, above the 200-day average','1 month return > 5 AND\n1 year return > 15 AND\nAbove 200 DMA'],
  ['Oversold stocks','RSI below 30','RSI < 30'],
  ['Strong but not stretched','RSI between 50 and 70, above the 200-day average','RSI > 50 AND\nRSI < 70 AND\nAbove 200 DMA'],
  ['Beating Nifty 500','Ahead of the index on 3 months, 6 months and 1 year (base 0)','Relative strength 3M > 0 AND\nRelative strength 6M > 0 AND\nRelative strength 1Y > 0'],
  ['Weak long-term, turning up','Behind on 3 months but ahead this week','Relative strength 3M < 0 AND\nRelative strength 1W > 2']]],
 ['Order flow','From the end-of-day order flow run',[
  ['Bullish order flow','Bullish bias with a high score','Order flow bias = bullish AND\nOrder flow score > 70'],
  ['High delivery','Delivery above 60%, a sign of conviction buying','Delivery percentage > 60'],
  ['Bearish order flow','Bearish bias with a high score','Order flow bias = bearish AND\nOrder flow score > 70']]],
 ['Valuation','Cheap on different measures',[
  ['High ROE, low P/B','Quality that the market is not paying up for','Price to book value < 1.5 AND\nReturn on equity > 15'],
  ['Low EV/EBITDA','Cheap enterprise value with good returns','EV/EBITDA < 8 AND\nReturn on capital employed > 12'],
  ['Banks at a discount','Banks with solid ROE and low P/B','Industry contains "bank" AND\nReturn on equity > 12 AND\nPrice to book value < 2']]]];
function scLev(a,b){const m=a.length,n=b.length,d=[];for(let i=0;i<=m;i++){d[i]=[i];}for(let j=1;j<=n;j++)d[0][j]=j;
  for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[m][n]}
function scGuess(w){w=w.toLowerCase();let best=null,bd=99;SC_AL.forEach(([a,k])=>{const d=scLev(w,a);if(d<bd){bd=d;best=k}});return w.length>=5&&bd<=Math.floor(w.length/4)?SCK[best][1]:null}
// turns the typed query into a function that says whether a stock passes; also lists the ratios used
function scParse(q){
  const strs=[];let s=String(q||'');
  s=s.replace(/"([^"]*)"|'([^']*)'/g,(m,a,b)=>{strs.push(a!=null?a:b);return ' \u0001'+(strs.length-1)+'\u0001 '});
  SC_RE.forEach(([re,k])=>{s=s.replace(re,' @'+k+' ')});
  const tk=[],rx=/\s*(?:(\d+\.?\d*|\.\d+)\s*%?|@([a-z0-9]+)|\u0001(\d+)\u0001|(>=|<=|!=|==|=|>|<|\+|-|\*|\/|\(|\))|([A-Za-z_][A-Za-z_0-9]*)|(,))/y;
  let pos=0;const used=new Set();
  while(pos<s.length){
    if(/^\s*$/.test(s.slice(pos)))break;
    rx.lastIndex=pos;const m=rx.exec(s);
    if(!m||m.index!==pos){const bad=s.slice(pos).trim()[0];throw new Error("I did not understand \""+bad+"\" in the query.")}
    pos=rx.lastIndex;
    if(m[1]!=null)tk.push({t:'n',v:parseFloat(m[1])});
    else if(m[2]!=null)tk.push({t:'f',k:m[2]});
    else if(m[3]!=null)tk.push({t:'s',v:strs[+m[3]]});
    else if(m[4]!=null)tk.push({t:'o',v:m[4]});
    else if(m[5]!=null)tk.push({t:'w',v:m[5]});
  }
  if(!tk.length)throw new Error('Type a query first, for example: '+SC_EXAMPLE.replace(/\n/g,' '));
  let i=0;const peek=()=>tk[i],kw=(t,w)=>t&&t.t==='w'&&t.v.toUpperCase()===w;
  const truthy=v=>v!=null&&v!==false&&v!==0&&v!==''&&!(typeof v==='number'&&isNaN(v));
  const num=v=>typeof v==='number'&&isFinite(v);
  function orE(){let l=andE();while(kw(peek(),'OR')){i++;const a=l,b=andE();l=r=>truthy(a(r))||truthy(b(r))}return l}
  function andE(){let l=cmp();while(kw(peek(),'AND')){i++;const a=l,b=cmp();l=r=>truthy(a(r))&&truthy(b(r))}return l}
  function cmp(){const L=sum(false);const t=peek();
    let op=null;if(t&&t.t==='o'&&['>','<','>=','<=','=','==','!='].includes(t.v))op=t.v;else if(kw(t,'CONTAINS'))op='contains';
    if(!op)return L;i++;const R=sum(true);
    return r=>{const x=L(r),y=R(r);if(x==null||y==null)return false;
      if(typeof x==='string'||typeof y==='string'){const a=String(x).toLowerCase(),b=String(y).toLowerCase();
        if(op==='='||op==='==')return a===b;if(op==='!=')return a!==b;if(op==='contains')return a.includes(b);
        throw new Error("You can only use = , != or contains with text such as industry or order flow bias.")}
      if(!num(x)||!num(y))return false;
      return op==='>'?x>y:op==='<'?x<y:op==='>='?x>=y:op==='<='?x<=y:op==='!='?x!==y:x===y}}
  function sum(af){let l=term(af);while(peek()&&peek().t==='o'&&(peek().v==='+'||peek().v==='-')){const o=tk[i++].v,a=l,b=term(false);l=r=>{const x=a(r),y=b(r);return num(x)&&num(y)?(o==='+'?x+y:x-y):null}}return l}
  function term(af){let l=fac(af);while(peek()&&peek().t==='o'&&(peek().v==='*'||peek().v==='/')){const o=tk[i++].v,a=l,b=fac(false);l=r=>{const x=a(r),y=b(r);if(!num(x)||!num(y))return null;if(o==='/'&&y===0)return null;return o==='*'?x*y:x/y}}return l}
  function fac(af){const t=tk[i];if(!t)throw new Error('The query ends too early. Something is missing after the last symbol.');
    if(t.t==='n'){i++;return()=>t.v}
    if(t.t==='s'){i++;return()=>t.v}
    if(t.t==='f'){i++;used.add(t.k);const k=t.k;return r=>r[k]}
    if(t.t==='o'&&t.v==='-'){i++;const a=fac(false);return r=>{const x=a(r);return num(x)?-x:null}}
    if(t.t==='o'&&t.v==='('){i++;const e=orE();if(!tk[i]||tk[i].v!==')')throw new Error('A bracket is not closed.');i++;return e}
    if(t.t==='w'&&!kw(t,'AND')&&!kw(t,'OR')&&!kw(t,'CONTAINS')){
      const ws=[];while(tk[i]&&tk[i].t==='w'&&!kw(tk[i],'AND')&&!kw(tk[i],'OR')&&!kw(tk[i],'CONTAINS'))ws.push(tk[i++].v);
      const txt=ws.join(' ');
      if(af)return()=>txt;
      const g=scGuess(txt);throw new Error("I do not know the ratio \""+txt+"\"."+(g?' Did you mean "'+g+'"?':' Open "Show all ratios" to see the names you can use.'))}
    throw new Error('Unexpected "'+(t.v!=null?t.v:t.k)+'" in the query.')}
  const root=orE();
  if(i<tk.length){const t=tk[i];throw new Error(t.t==='w'?'Unexpected "'+t.v+'". Put AND or OR between conditions, and check the spelling of ratio names (see "Show all ratios").':'Unexpected "'+(t.v!=null?t.v:t.k)+'". Put AND or OR between conditions.')}
  return {fn:r=>truthy(root(r)),used:[...used]};
}
let SCQ=null;
const SX_PRE=[
 ['Quality Compounders','High ROE, ROCE, low debt',[['roe','>','15'],['roce','>','15'],['de','<','0.6'],['rg','>','10']]],
 ['Value Picks','Undervalued, good fundamentals',[['pe','<','18'],['pb','<','2.5'],['roe','>','12']]],
 ['Growth at Fair Price','Growth + reasonable valuation',[['ng','>','15'],['rg','>','10'],['pe','>','0'],['pe','<','30']]],
 ['Momentum Leaders','Rising and above 200 DMA',[['r1m','>','5'],['r1y','>','15'],['a200','=','1']]],
 ['CAN SLIM','O\'Neil: earnings growth + leadership',[['cq','>','25'],['ae3','>','25'],['aem','>','0'],['roec','>','17'],['nh','>','-15'],['vs','>','1'],['ud','>','1'],['rsr','>=','80'],['lq','=','1']]],
 ['EPS Growth Scan','EPS speeding up, rising 8 quarters and 3 years',[['cq','>','','cq1'],['e0','>','','e4'],['e0','>','','e1'],['e1','>','','e2'],['e2','>','','e3'],['e3','>','','e4'],['e4','>','','e5'],['e5','>','','e6'],['e6','>','','e7'],['a0','>','','a1'],['a1','>','','a2'],['a2','>','','a3']]],
 ['New Stage 2','Entered Stage 2 in the last 10 days, after 30 days or more outside it',[['sn','<=','10'],['lq','=','1']]],
 ['New Highs on Volume','52-week closing high in the last 5 days, on 1.5 times normal volume',[['hd','<=','4'],['hv','>=','1.5'],['lq','=','1']]],
 ['Strength Turning Up','3-month strength crossed above the Nifty 500 in the last 10 days',[['rx','<=','10'],['lq','=','1']]],
 ['Profit Backed by Cash','Growing profit, all of it in cash over 3 years, no cash warnings',[['c3','>=','100'],['cw','=','0'],['ng','>','15'],['roce','>','15']]]];
async function screener(){
  view.innerHTML='<div class="skel" style="height:120px"></div><div class="skel" style="height:420px;margin-top:14px"></div>';
  if(!SCQ){SCQ={mode:'f',logic:'AND',f:SX_PRE[0][2].map(x=>({k:x[0],op:x[1],v:x[2]})),preset:SX_PRE[0][0],q:'',u:'all',sort:{k:'roe',d:-1},page:1,ran:false,dist:'roe'};
    try{const s=JSON.parse(localStorage.getItem('tl_scq')||'null');if(s&&typeof s==='object'){if(typeof s.q==='string')SCQ.q=s.q;SCQ.u=s.u||'all';if(Array.isArray(s.f)&&s.f.length){SCQ.f=s.f;SCQ.preset=s.preset||''}if(s.logic)SCQ.logic=s.logic;if(s.mode)SCQ.mode=s.mode}}catch(e){}}
  let runNow=true;
  if(FILT.ind&&FILT.ind!=='all'){SCQ.f=[{k:'ind',op:'=',v:FILT.ind}];SCQ.logic='AND';SCQ.mode='f';SCQ.u='all';SCQ.preset='';FILT.ind='all'}
  const [P,OF,FS_,RSD,mem,CSD,SCN,CSH]=await Promise.all([get('data/peers.json','json'),get('data/orderflow.json','json'),table('data/financials_summary.csv'),get('data/rs.json','json').catch(()=>null),get('data/index_members.json','json').catch(()=>null),get('data/canslim.json','json').catch(()=>null),get('data/scans.json','json').catch(()=>null),get('data/cash.json','json').catch(()=>null)]);
  const ckm=(CSH&&CSH.s)||{};
  const scm=(SCN&&SCN.s)||{};
  const csm=(CSD&&CSD.s)||{};
  const ps={};((P&&P.stocks)||[]).forEach(x=>ps[x.s]=x);
  const ofm={};((OF&&OF.stocks)||[]).forEach(x=>ofm[x.s]=x);
  const rsm={};((RSD&&RSD.stocks)||[]).forEach(x=>rsm[x.s]=(x.v||[]).map(y=>y==null?null:RSD.base===100?y-100:y));
  const fup={};FS_.forEach(r=>{const u=T.num(r.upside_pct);if(u!=null)fup[r.symbol]=u});
  const rows=D.syms.map(s=>{
    const sc=scm[s]||[],x=ps[s]||{},cz=csm[s]||{},m=D.met[s]||{},d=D.dcf[s]||{},r=D.rsk[s]||{},o=ofm[s]||{},rv=rsm[s]||[];
    const price=T.num(r.price)??T.num(d.price)??x.px??null;
    const dcfUp=T.num(d.fair_value)!=null&&price?(T.num(d.fair_value)/price-1)*100:null;
    const mc=x.mc!=null?x.mc:null;
    return {s,n:x.n||((D.uni.find(u=>u.symbol===s)||{}).company)||s,ind:m.industry||x.ind||'',type:x.type||m.type||'',
      mc,px:price,pe:x.pe,pb:x.pb,ev:x.ev,roe:x.roe,roce:x.roce,nm:x.nm,de:x.de,rg:x.rg,ng:x.ng,r1m:x.r1m,r1y:x.r1y,
      rsi:T.num(r.rsi14),a200:x.a200,idx:x.idx||((D.uni.find(u=>u.symbol===s)||{}).index)||'nifty500',up:fup[s]!=null?fup[s]:dcfUp,
      dp:o.dp!=null?o.dp:null,score:o.score!=null?o.score:null,bias:o.bias||'',cap:capOf(mc),
      cq:cz.cq??null,pb:cz.pb||0,roec:cz.roec??null,lq:cz.lq??null,ud:cz.ud??null,aem:cz.aem??null,cq1:cz.cq1??null,cs:cz.cs??null,ae3:cz.ae3??null,nh:cz.nh??null,vs:cz.vs??null,rsr:cz.rsr??null,inst:cz.inst??null,instd:cz.instd??null,
      rs1w:rv[0]!=null?rv[0]:null,rs3m:rv[1]!=null?rv[1]:sc[7]??null,rs6m:rv[2]!=null?rv[2]:null,rs1y:rv[3]!=null?rv[3]:null,
      c3:ckm[s]&&!ckm[s].ln?ckm[s].c3:null,cw:ckm[s]&&!ckm[s].ln?ckm[s].fl.length:null,st:sc[0]??null,sn:sc[2]??null,ab:sc[3]??null,hd:sc[4]??null,hv:sc[5]??null,rx:sc[6]??null,
      e0:(cz.eq||[])[0]??null,e1:(cz.eq||[])[1]??null,e2:(cz.eq||[])[2]??null,e3:(cz.eq||[])[3]??null,e4:(cz.eq||[])[4]??null,e5:(cz.eq||[])[5]??null,e6:(cz.eq||[])[6]??null,e7:(cz.eq||[])[7]??null,a0:(cz.ea||[])[0]??null,a1:(cz.ea||[])[1]??null,a2:(cz.ea||[])[2]??null,a3:(cz.ea||[])[3]??null,a4:(cz.ea||[])[4]??null}});
  const UNI=[['all','All stocks'],['nifty50','Nifty 50'],['midcap150','Midcap 150'],['smallcap250','Smallcap 250'],['smallcap500','Smallcap 500'],['microcap250','Microcap 250']].filter(x=>x[0]==='all'||(mem&&mem[x[0]]&&mem[x[0]].length));
  const memSet={};UNI.forEach(([k])=>{if(k!=='all')memSet[k]=new Set(mem[k])});
  const inds=[...new Set(rows.map(r=>r.ind).filter(Boolean))].sort();
  const lsGet=k=>{try{return JSON.parse(localStorage.getItem(k)||'[]')||[]}catch(e){return[]}};
  const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
  const nn=v=>v!=null&&typeof v==='number'&&isFinite(v);
  const TXT=new Set(['ind','cap','bias']);
  const LBL={s:'Symbol',n:'Company',cap:'Cap',mc:'Mkt cap ₹cr',px:'Price ₹',pe:'P/E',pb:'P/B',ev:'EV/EBITDA',roe:'ROE %',roce:'ROCE %',de:'D/E',rg:'Rev growth %',ng:'Profit growth %',nm:'Net margin %',r1m:'1M %',r1y:'1Y %',up:'Upside %',dp:'Deliv %',score:'OF score',rsi:'RSI',bias:'OF bias',ind:'Industry',a200:'>200 DMA',rs1w:'RS 1W',rs3m:'RS 3M',rs6m:'RS 6M',rs1y:'RS 1Y',cq:'Qtr EPS %',cq1:'Prev qtr EPS %',cs:'Qtr sales %',ae3:'3Y EPS %',aem:'Weakest yr EPS %',roec:'ROE confirmed %',lq:'Liquid',ud:'Up/down vol',nh:'From 52W high %',vs:'Vol x 50D',rsr:'RS rating',c3:'Cash/profit 3Y %',cw:'Cash warnings',st:'Stage',sn:'Days since new Stage 2',ab:'From 150D avg %',hd:'Days since 52W high',hv:'High vol x',rx:'Days since RS > 0',inst:'FII+DII %',instd:'FII+DII chg',e0:'EPS now',e1:'EPS 1Q ago',e2:'EPS 2Q ago',e3:'EPS 3Q ago',e4:'EPS 4Q ago',e5:'EPS 5Q ago',e6:'EPS 6Q ago',e7:'EPS 7Q ago',a0:'EPS 12M',a1:'EPS 1Y ago',a2:'EPS 2Y ago',a3:'EPS 3Y ago',a4:'EPS 4Y ago'};
  const dec={c3:0,cw:0,st:0,sn:0,ab:1,hd:0,hv:2,rx:0,mc:0,px:1,pe:1,pb:2,roe:1,roce:1,de:2,rg:1,ng:1,nm:1,ev:1,r1m:1,r1y:1,up:0,dp:0,score:0,rsi:0,rs1w:1,rs3m:1,rs6m:1,rs1y:1,roec:1,lq:0,cq:0,cq1:0,cs:0,ae3:0,aem:0,ud:2,nh:1,vs:2,rsr:0,inst:1,instd:1,e0:2,e1:2,e2:2,e3:2,e4:2,e5:2,e6:2,e7:2,a0:2,a1:2,a2:2,a3:2,a4:2};
  const SIGN=new Set(['r1m','r1y','up','rs1w','rs3m','rs6m','rs1y','rg','ng','cq','cq1','cs','ae3','aem','nh','ab','instd']);
  const UNIT={c3:'%',ab:'%',mc:'₹ cr',roe:'%',roce:'%',nm:'%',rg:'%',ng:'%',r1m:'%',r1y:'%',up:'%',dp:'%',rs1w:'%',rs3m:'%',rs6m:'%',rs1y:'%',cq:'%',cq1:'%',cs:'%',ae3:'%',aem:'%',roec:'%',nh:'%',inst:'%',instd:'%'};
  const OPS=['>','<','>=','<=','=','!='],TOPS=[['=','is'],['!=','is not'],['contains','contains']];
  const PERPAGE=10;
  const fmtCr=v=>v>=1e5?'₹'+T.fmt(v/1e5,1)+'L Cr':'₹'+T.fmt(v,0)+' Cr';
  const qFromF=()=>SCQ.f.map(r=>{const f=SCK[r.k];if(!f)return null;
    if(r.k==='a200')return f[1];
    if(TXT.has(r.k)){const v=String(r.v||'').trim().replace(/"/g,'');return v?`${f[1]} ${r.op==='contains'?'contains':r.op} "${v}"`:null}
    if(r.vk&&SCK[r.vk]&&!TXT.has(r.vk)){const pm=parseFloat(r.pm);return `${f[1]} ${r.op} ${SCK[r.vk][1]}${isFinite(pm)&&pm!==0?' * '+(+(1+pm/100).toFixed(6)):''}`}   // compare with another field, like "EPS latest quarter > EPS 1 quarter back"
    const v=String(r.v).trim();if(v===''||isNaN(+v))return null;return `${f[1]} ${r.op} ${v}`}).filter(Boolean).join(' '+SCQ.logic+'\n');
  const optsF=(sel,numOnly)=>[...new Set(SCF.filter(x=>!numOnly||!TXT.has(x[0])).map(x=>x[3]))].map(g=>`<optgroup label="${g}">${SCF.filter(x=>x[3]===g&&(!numOnly||!TXT.has(x[0]))).map(x=>`<option value="${x[0]}"${x[0]===sel?' selected':''}>${esc(x[1])}</option>`).join('')}</optgroup>`).join('');
  const rowHtml=(r,i)=>{const t=TXT.has(r.k),a=r.k==='a200';
    const lst=r.k==='ind'?inds:r.k==='cap'?['Large cap','Mid cap','Small cap','Micro cap']:r.k==='bias'?['bullish','bearish','neutral']:[];
    return `<div class="sxfr" data-i="${i}"><select class="sxf" data-a="k">${optsF(r.k)}</select>
      ${a?'<span class="sxfix">is above</span>':`<select class="sxo" data-a="op">${(t?TOPS:OPS.map(o=>[o,o])).map(([o,l])=>`<option value="${o}"${r.op===o?' selected':''}>${l}</option>`).join('')}</select>`}
      ${a?'<span class="sxfix mut">the 200-day average</span>':(r.vk&&SCK[r.vk]&&!t)?`<span class="sxv"><select class="sxvk" data-a="vk"><option value="">A number instead…</option>${optsF(r.vk,true)}</select><input class="sxpm" data-a="pm" type="number" step="any" placeholder="by %" value="${esc(r.pm??'')}" title="Optional margin: for example 10 means the left side must be 10% above this field (use a negative number for below)"></span>`:`<span class="sxv"><input data-a="v" value="${esc(String(r.v??''))}" ${t?`list="sxl${i}" placeholder="value"`:'inputmode="decimal" placeholder="0"'}>${UNIT[r.k]?`<em>${UNIT[r.k]}</em>`:''}${lst.length?`<datalist id="sxl${i}">${lst.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`:''}${t?'':'<button class="sxtog" data-a="tog" title="Compare with another field instead of a number">ƒ</button>'}</span>`}
      <button class="sxdel" data-a="del" title="Remove filter" aria-label="Remove filter">&#128465;</button></div>`};
  const savedHtml=()=>{const a=lsGet('tl_screens');return a.length?`<div class="sxsv"><h4>Your screens</h4><div class="sqcards">${a.map((x,i)=>`<div class="sqcard" data-q="${esc(x.q)}"><button class="sqdel" data-del="${i}" title="Delete" aria-label="Delete">×</button><b>${esc(x.n)}</b><span>${esc(x.q.replace(/\s+/g,' ').slice(0,60))}</span></div>`).join('')}</div></div>`:''};
  const shell=()=>{
    const f=SCQ.mode==='f';
    view.innerHTML=`<div class="sx"><div class="sxhd"><div><h2>Stock Screener</h2><p class="mut">Filter the Indian equity market by quality, growth, value or your own formula.</p></div>
      <div class="sxact"><button id="sx-reset" class="sxb">&#8635; Reset</button></div></div>
     <div class="sxpre">${SX_PRE.map(p=>`<button class="sxpc${SCQ.preset===p[0]&&f?' on':''}" data-p="${esc(p[0])}"><b>${esc(p[0])}</b><span>${esc(p[1])}</span></button>`).join('')}</div>
     <div class="sxmain"><div class="sxl">
       <div class="card sxbuild"><div class="sxbh"><h3>Build Your Screen</h3><div class="sxtabs"><button data-m="f" class="${f?'on':''}">Filters</button><button data-m="q" class="${f?'':'on'}">Formula</button></div>
        <label class="sxuni">Universe <select id="sx-u">${UNI.map(([k,l])=>`<option value="${k}"${SCQ.u===k?' selected':''}>${l}</option>`).join('')}</select></label></div>
        <div id="sx-fp" ${f?'':'hidden'}>
         <div class="sxmatch"><span>Match</span><button data-lg="AND" class="${SCQ.logic==='AND'?'on':''}">All Conditions (AND)</button><button data-lg="OR" class="${SCQ.logic==='OR'?'on':''}">Any Condition (OR)</button></div>
         <div id="sx-rows">${SCQ.f.map(rowHtml).join('')}</div>
         <div class="sxadd"><button id="sx-add" class="sxb">+ Add Filter</button><span class="mut" id="sx-cnt"></span></div></div>
        <div id="sx-qp" ${f?'hidden':''}>
         <textarea id="sx-q" rows="6" spellcheck="false" placeholder="Price to earning < 15 AND&#10;Return on equity > 18">${esc(SCQ.q)}</textarea>
         <p class="mut" style="font-size:12.5px;margin:6px 0">Use &gt; &lt; &gt;= &lt;= = !=, join with AND / OR, brackets, and sums such as <b>Price to earning / Profit growth &lt; 1</b>. Text needs quotes: <b>Industry = "Banks"</b>.</p>
         <details class="sqall"><summary>Show all ratios</summary>${[...new Set(SCF.map(x=>x[3]))].map(g=>`<div class="sqgrp"><span>${g}</span>${SCF.filter(x=>x[3]===g).map(x=>`<button type="button" class="sqchip" data-ins="${esc(x[1])}">${esc(x[1])}</button>`).join('')}</div>`).join('')}</details></div>
        <div id="sx-err" class="sqerr"></div>
        <div class="sxrun"><input id="sx-name" placeholder="Name, to save this screen"><button id="sx-save" class="sxb">Save</button><button id="sx-run" class="sxgo">&#9654; Run Screen <span id="sx-rn"></span><kbd>Ctrl + Enter</kbd></button></div></div>
       <div class="card sxsum" id="sx-sum"></div>
       <div class="sxtwo"><div class="card" id="sx-sec"></div><div class="card" id="sx-dist"></div></div>
       <div class="card sxlib"><h4>More ideas</h4>${savedHtml()}${SC_LIB.map(([t,d,a])=>`<div class="sxsv"><h4>${esc(t)}</h4><div class="sqcards">${a.map(([n,ds,q])=>`<div class="sqcard" data-q="${esc(q)}"><b>${esc(n)}</b><span>${esc(ds)}</span></div>`).join('')}</div></div>`).join('')}
        <div class="sxsv"><h4>Browse industries</h4><div class="sqind">${inds.map(x=>`<button type="button" data-ind="${esc(x)}">${esc(x)}</button>`).join('')}</div></div></div>
     </div>
     <div class="sxr"><div class="card sxres" id="sx-res"></div></div></div>
     <p class="mut" style="font-size:12px;margin-top:10px">End-of-day data. Fair value upside uses the saved DCF (non-financials) or the P/B–ROE model (financials). Delivery % and order flow score come from the latest order flow run.</p></div>`;
    bind();refreshCnt();
  };
  const refreshCnt=()=>{const c=$('#sx-cnt');if(c){const n=SCQ.f.filter(r=>r.k==='a200'||r.vk||String(r.v??'').trim()!=='').length;c.textContent=n+' condition'+(n===1?'':'s')}};
  const curQuery=()=>SCQ.mode==='f'?qFromF():($('#sx-q')?$('#sx-q').value:SCQ.q);
  const persist=()=>lsSet('tl_scq',{q:SCQ.q,u:SCQ.u,f:SCQ.f,logic:SCQ.logic,mode:SCQ.mode,preset:SCQ.preset});
  const run=()=>{
    const err=$('#sx-err');err.textContent='';
    if(SCQ.mode==='q')SCQ.q=$('#sx-q').value;
    const qv=curQuery();SCQ.u=$('#sx-u').value;SCQ.page=1;persist();
    let pr;
    if(SCQ.mode==='f'&&!qv.trim()){pr={fn:()=>true,used:[]}}
    else{try{pr=scParse(qv)}catch(e){err.textContent=e.message;return}}
    const pool=SCQ.u==='all'?rows:rows.filter(r=>memSet[SCQ.u]&&memSet[SCQ.u].has(r.s));
    let hit;try{hit=pool.filter(pr.fn)}catch(e){err.textContent=e.message;return}
    SCQ.ran=true;SCQ.hit=hit;SCQ.used=pr.used;SCQ.pool=pool.length;SCQ.at=new Date();
    draw();
  };
  const avg=(a,k,pos)=>{const v=a.map(r=>r[k]).filter(x=>nn(x)&&(!pos||x>0));return v.length?v.reduce((p,c)=>p+c,0)/v.length:null};
  const draw=()=>{
    if(!SCQ.ran)return;const hit=SCQ.hit,rn=$('#sx-rn');if(rn)rn.textContent='('+hit.length+')';
    // summary
    const tmc=hit.reduce((p,r)=>p+(nn(r.mc)?r.mc:0),0),fm=(v,d)=>v==null?'–':T.fmt(v,d);
    $('#sx-sum').innerHTML=`<h3>Screen Summary</h3><div class="sxst"><div><b class="g">${hit.length}</b><span>Matching Stocks</span></div><div><b>${tmc?fmtCr(tmc):'–'}</b><span>Total Market Cap</span></div><div><b>${fm(avg(hit,'pe',true),1)}</b><span>Avg. P/E</span></div><div><b>${nn(avg(hit,'roe'))?T.fmt(avg(hit,'roe'),1)+'%':'–'}</b><span>Avg. ROE</span></div><div><b>${fm(avg(hit,'de'),2)}</b><span>Avg. D/E</span></div></div>`;
    // sector donut
    const cnt={};hit.forEach(r=>{const k=r.ind||'Other';cnt[k]=(cnt[k]||0)+1});
    let ent=Object.entries(cnt).sort((a,b)=>b[1]-a[1]);const top=ent.slice(0,5),rest=ent.slice(5).reduce((p,c)=>p+c[1],0);if(rest)top.push(['Others',rest]);
    const COL=['#0f6b45','#6fd3a6','#f0c75e','#4c6ef5','#9b6bdf','#c3c9d4'],N=hit.length||1;
    let a0=-Math.PI/2,arcs='';const R=62,r0=40;
    top.forEach(([k,v],i)=>{const a1=a0+v/N*Math.PI*2-(top.length>1?0.02:0),big=a1-a0>Math.PI?1:0,p=(a,r)=>[(80+r*Math.cos(a)).toFixed(1),(80+r*Math.sin(a)).toFixed(1)];
      if(top.length===1){arcs+=`<circle cx="80" cy="80" r="${(R+r0)/2}" fill="none" stroke="${COL[0]}" stroke-width="${R-r0}"/>`}
      else arcs+=`<path d="M${p(a0,R)} A${R},${R} 0 ${big} 1 ${p(a1,R)} L${p(a1,r0)} A${r0},${r0} 0 ${big} 0 ${p(a0,r0)}Z" fill="${COL[i]}"/>`;a0+=v/N*Math.PI*2});
    $('#sx-sec').innerHTML=`<h3>Sector Exposure</h3>${hit.length?`<div class="sxdn"><svg viewBox="0 0 160 160" width="150" height="150">${arcs}<text x="80" y="78" text-anchor="middle" class="sxbig">${hit.length}</text><text x="80" y="96" text-anchor="middle" class="sxsm">Stocks</text></svg><ul>${top.map(([k,v],i)=>`<li><i style="background:${COL[i]}"></i><span>${esc(k)}</span><b>${T.fmt(v/N*100,1)}%</b></li>`).join('')}</ul></div>`:'<p class="mut">No stocks to show.</p>'}`;
    // distribution
    const B={roe:['ROE',[-1e9,10,15,20,25,1e9],['<10%','10-15%','15-20%','20-25%','>25%']],pe:['P/E',[0,10,20,30,50,1e9],['<10','10-20','20-30','30-50','>50']],de:['D/E',[-1e9,0.1,0.3,0.6,1,1e9],['<0.1','0.1-0.3','0.3-0.6','0.6-1','>1']]};
    const dk=B[SCQ.dist]?SCQ.dist:'roe',[dn,ed,dl]=B[dk],bins=dl.map(()=>0);
    hit.forEach(r=>{const v=r[dk];if(!nn(v))return;if(dk==='pe'&&v<=0)return;for(let i=0;i<dl.length;i++)if(v>=ed[i]&&v<ed[i+1]){bins[i]++;break}});
    const mx=Math.max(1,...bins);
    $('#sx-dist').innerHTML=`<div class="sxdh"><h3>Key Metrics Distribution</h3><div class="sxtabs sm">${Object.keys(B).map(k=>`<button data-d="${k}" class="${k===dk?'on':''}">${B[k][0]}</button>`).join('')}</div></div><div class="sxbars">${bins.map((v,i)=>`<div class="sxbar"><em>${v}</em><i style="height:${Math.round(v/mx*100)}%"></i><span>${dl[i]}</span></div>`).join('')}</div>`;
    $('#sx-dist').querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{SCQ.dist=b.dataset.d;draw()});
    // results
    const SORTS=['roe','roce','pe','pb','ev','de','mc','px','rg','ng','nm','r1m','r1y','up','rsi','dp','score','rs1w','rs3m','rs6m','rs1y','cq','cq1','cs','ae3','aem','nh','vs','ud','rsr','c3','cw','st','sn','ab','hd','hv','rx','inst','instd','roec','lq'];
    let {k,d}=SCQ.sort;
    const all=hit.slice().sort((a,b)=>{const x=a[k],y=b[k];if((x==null||x==='')&&(y==null||y===''))return 0;if(x==null||x==='')return 1;if(y==null||y==='')return -1;return (x>y?1:x<y?-1:0)*d});
    const pages=Math.max(1,Math.ceil(all.length/PERPAGE));if(SCQ.page>pages)SCQ.page=pages;
    const sh=all.slice((SCQ.page-1)*PERPAGE,SCQ.page*PERPAGE);
    const BASEC=['px','roe','pe','rg','r1y'],extra=SCQ.used.filter(c=>!BASEC.includes(c)&&c!=='ind'&&c!=='cap'&&c!=='bias').slice(0,2),cs=SCQ.preset==='Profit Backed by Cash'?['px','c3','ng','roce','pe']:SCQ.preset==='New Stage 2'?['px','sn','ab','rs3m','r1m']:SCQ.preset==='New Highs on Volume'?['px','hd','hv','rs3m','r1m']:SCQ.preset==='Strength Turning Up'?['px','rx','rs3m','st','r1m']:SCQ.preset==='CAN SLIM'?['px','cq','ae3','nh','rsr']:SCQ.preset==='EPS Growth Scan'?['px','cq','cq1','e0','e1','e2','e3','e4','e5','e6','e7','a0','a1','a2','a3']:BASEC.concat(extra);
    const cell=(r,c)=>{const v=r[c];if(c==='a200')return `<td class="num">${v==null?'–':v?'Yes':'No'}</td>`;
      return `<td class="num ${SIGN.has(c)?cls(v):''}">${nn(v)?(SIGN.has(c)&&v>0?'+':'')+T.fmt(v,dec[c]??1):'–'}</td>`};
    const pg=[];for(let i=1;i<=pages;i++){if(i===1||i===pages||Math.abs(i-SCQ.page)<=1)pg.push(i);else if(pg[pg.length-1]!=='…')pg.push('…')}
    const msn=(SCQ.preset==='CAN SLIM'&&SCQ.mode==='f')?(()=>{const M=CSD&&CSD.m;const st=M?M.state:null,col=st==='Confirmed uptrend'?'#16a34a':st==='Downtrend'?'#dc2626':'#d97706';
      return `<div class="sxmk" style="margin:0 0 12px;padding:10px 12px;border:1px solid var(--b);border-left:4px solid ${M?col:'var(--b)'};border-radius:8px;font-size:13px"><b>M: market direction</b> ${M?`<span style="color:${col};font-weight:600">${esc(st)}</span> · Nifty 500 ${T.fmt(M.close,0)} against its 50-day ${T.fmt(M.m50,0)} and 200-day ${T.fmt(M.m200,0)} average, ${T.fmt(Math.abs(M.off),1)}% below its 52-week high (to ${esc(M.d)})${M.dd!=null?'; '+M.dd+' heavy-volume down day'+(M.dd===1?'':'s')+' in the last 25 sessions (6 or more is a warning)':''}. `:'<span class="mut">not loaded yet. Run the Evening update workflow once (part "canslim").</span> '}<span class="mut">O\'Neil buys leaders only in a confirmed uptrend; three out of four stocks follow the market.</span><div class="mut" style="margin-top:6px;font-size:12px"><b>C</b> quarter EPS up 25%+ · <b>A</b> EPS up 25%+ a year over 3 years with no down year, and ROE 17%+ on two independent calculations (the lower one must pass) · <b>N</b> within 15% of the 52-week high · <b>S</b> last 5 days\' volume above the 50-day average and more volume on up days than down days · <b>L</b> RS rating 80+ (price strength ranked 1 to 99 against liquid stocks). Only liquid stocks (₹1 crore+ traded a day) are shown. Growth comes only from NSE-filed results; a stock with a missing or too-short history is left out rather than guessed. † profit growth stood in for EPS · <b>I</b> FII + DII holding and its change can be added as filters, but are not in this screen because the holding data is missing for some stocks.</div></div>`})():'';
    $('#sx-res').innerHTML=msn+`<div class="sxrh"><h3>Results <span>(${all.length})</span></h3><span class="mut sxat">Last run: ${SCQ.at.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}, ${SCQ.at.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})}</span></div>
     <div class="sxsort"><label>Sort by <select id="sx-sort">${SORTS.map(c=>`<option value="${c}"${c===k?' selected':''}>${esc(LBL[c])}</option>`).join('')}</select></label><button id="sx-dir" class="sxb" title="Reverse order">${d>0?'Low → High':'High → Low'}</button></div>
     <div class="scroll"><table class="sxtb"><tr><th class="l">Stock</th>${cs.map(c=>`<th>${esc(LBL[c])}</th>`).join('')}</tr>
     ${sh.map(r=>`<tr class="row" data-s="${esc(r.s)}"><td class="l"><b>${esc(r.n)}</b>${r.pb&&SCQ.preset==='CAN SLIM'?' <span title="This company\'s filings carry no EPS, so profit growth was used in its earnings tests" style="color:#d97706">†</span>':''}<small>${esc(r.s)}${r.cap?' · '+esc(r.cap):''}</small></td>${cs.map(c=>cell(r,c)).join('')}</tr>`).join('')||`<tr><td colspan="${cs.length+1}" class="mut" style="padding:22px;text-align:center">No stock matches. Try loosening a condition.</td></tr>`}</table></div>
     <div class="sxpg"><span class="mut">${all.length?((SCQ.page-1)*PERPAGE+1)+' – '+Math.min(all.length,SCQ.page*PERPAGE)+' of '+all.length:'0 of 0'}</span><div><button data-pg="${SCQ.page-1}" ${SCQ.page<=1?'disabled':''}>&lsaquo;</button>${pg.map(p=>p==='…'?'<i>…</i>':`<button data-pg="${p}" class="${p===SCQ.page?'on':''}">${p}</button>`).join('')}<button data-pg="${SCQ.page+1}" ${SCQ.page>=pages?'disabled':''}>&rsaquo;</button></div></div>`;
    const res=$('#sx-res');
    res.querySelectorAll('tr.row').forEach(tr=>tr.onclick=()=>{location.hash='#/stock/'+encodeURIComponent(tr.dataset.s)});
    res.querySelectorAll('[data-pg]').forEach(b=>b.onclick=()=>{SCQ.page=+b.dataset.pg;draw()});
    $('#sx-sort').onchange=e=>{SCQ.sort={k:e.target.value,d:TXT.has(e.target.value)?1:-1};SCQ.page=1;draw()};
    $('#sx-dir').onclick=()=>{SCQ.sort={k:SCQ.sort.k,d:-SCQ.sort.d};SCQ.page=1;draw()};
  };
  const exportCsv=()=>{if(!SCQ.ran)return;const cs=['s','n','ind','cap','mc','px','pe','pb','ev','roe','roce','de','rg','ng','nm','r1m','r1y','up','rsi','dp','score','bias','rs1w','rs3m','rs6m','rs1y','cq','cq1','cs','ae3','aem','nh','vs','ud','rsr','c3','cw','st','sn','ab','hd','hv','rx','inst','instd','roec','lq'];
    const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
    const csv=[cs.map(c=>q(LBL[c]||c)).join(',')].concat(SCQ.hit.map(r=>cs.map(c=>q(r[c])).join(','))).join('\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='screen_results.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)};
  const redrawRows=()=>{$('#sx-rows').innerHTML=SCQ.f.map(rowHtml).join('');refreshCnt()};
  const bind=()=>{
    const root=view.querySelector('.sx');
    $('#sx-run').onclick=run;
    root.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();run()}else if(e.key==='Enter'&&e.target.matches('.sxv input')){e.preventDefault();run()}};
    $('#sx-u').onchange=()=>{if(SCQ.ran)run()};
    $('#sx-reset').onclick=()=>{SCQ.f=[];SCQ.q='';SCQ.preset='';SCQ.logic='AND';SCQ.mode='f';SCQ.u='all';persist();shell();run()};
    root.querySelectorAll('.sxpc').forEach(b=>b.onclick=()=>{const p=SX_PRE.find(x=>x[0]===b.dataset.p);SCQ.mode='f';SCQ.logic='AND';SCQ.f=p[2].map(x=>({k:x[0],op:x[1],v:x[2],vk:x[3]||''}));SCQ.preset=p[0];if(p[0]==='CAN SLIM')SCQ.sort={k:'rsr',d:-1};else if(p[0]==='EPS Growth Scan')SCQ.sort={k:'cq',d:-1};else if(p[0]==='New Stage 2')SCQ.sort={k:'sn',d:1};else if(p[0]==='New Highs on Volume')SCQ.sort={k:'hv',d:-1};else if(p[0]==='Strength Turning Up')SCQ.sort={k:'rx',d:1};else if(/^(sn|hv|rx)$/.test(SCQ.sort.k))SCQ.sort={k:'roe',d:-1};shell();run()});
    root.querySelectorAll('.sxtabs:not(.sm) [data-m]').forEach(b=>b.onclick=()=>{const m=b.dataset.m;if(m===SCQ.mode)return;
      if(m==='q'){SCQ.q=qFromF()||SCQ.q}SCQ.mode=m;shell()});
    root.querySelectorAll('[data-lg]').forEach(b=>b.onclick=()=>{SCQ.logic=b.dataset.lg;SCQ.preset='';shell()});
    $('#sx-add').onclick=()=>{SCQ.f.push({k:'roe',op:'>',v:''});SCQ.preset='';redrawRows();const l=$('#sx-rows .sxfr:last-child .sxv input');if(l)l.focus()};
    const rowsEl=$('#sx-rows');
    rowsEl.onchange=e=>{const row=e.target.closest('.sxfr');if(!row)return;const i=+row.dataset.i,a=e.target.dataset.a,r=SCQ.f[i];
      if(a==='k'){const wasT=TXT.has(r.k);r.k=e.target.value;r.op=TXT.has(r.k)?'=':'>';if(wasT||TXT.has(r.k)){r.v='';r.vk=''}SCQ.preset='';redrawRows()}
      else if(a==='pm'){r.pm=e.target.value}
      else if(a==='vk'){r.vk=e.target.value;if(!r.vk)r.v='';SCQ.preset='';redrawRows()}
      else if(a==='op'){r.op=e.target.value;SCQ.preset=''}};
    rowsEl.oninput=e=>{if(e.target.dataset.a==='pm'){SCQ.f[+e.target.closest('.sxfr').dataset.i].pm=e.target.value;return}if(e.target.dataset.a==='v'){const r=SCQ.f[+e.target.closest('.sxfr').dataset.i];r.v=e.target.value;SCQ.preset='';refreshCnt()}};
    rowsEl.onclick=e=>{const tg=e.target.closest('[data-a="tog"]');if(tg){const r=SCQ.f[+tg.closest('.sxfr').dataset.i],o=SCF.find(f=>!TXT.has(f[0])&&f[0]!==r.k&&SCK[r.k]&&f[3]===SCK[r.k][3])||SCF.find(f=>!TXT.has(f[0])&&f[0]!==r.k);r.vk=o?o[0]:'';SCQ.preset='';redrawRows();return}const b=e.target.closest('[data-a="del"]');if(!b)return;SCQ.f.splice(+b.closest('.sxfr').dataset.i,1);SCQ.preset='';redrawRows()};
    $('#sx-save').onclick=()=>{const q=curQuery().trim(),err=$('#sx-err');if(!q){err.textContent='Add at least one condition first, then save.';return}
      try{scParse(q)}catch(e){err.textContent=e.message;return}
      const nm=($('#sx-name').value.trim()||q.replace(/\s+/g,' ').slice(0,30)),a=lsGet('tl_screens');a.unshift({n:nm,q});lsSet('tl_screens',a.slice(0,40));err.textContent='';
      const keep=SCQ.mode==='q'?$('#sx-q').value:null;if(keep!=null)SCQ.q=keep;shell();if(SCQ.ran)run()};
    root.querySelectorAll('.sqchip').forEach(b=>b.onclick=()=>{const t=$('#sx-q'),s=t.selectionStart??t.value.length,e=t.selectionEnd??s,ins=b.dataset.ins+' ';t.value=t.value.slice(0,s)+ins+t.value.slice(e);t.focus();t.selectionStart=t.selectionEnd=s+ins.length});
    root.querySelectorAll('.sxlib .sqcard').forEach(c=>c.onclick=e=>{if(e.target.closest('.sqdel'))return;SCQ.mode='q';SCQ.q=c.dataset.q;SCQ.preset='';shell();run();window.scrollTo({top:0,behavior:'smooth'})});
    root.querySelectorAll('.sqdel').forEach(x=>x.onclick=e=>{e.stopPropagation();const a=lsGet('tl_screens');a.splice(+x.dataset.del,1);lsSet('tl_screens',a);const keep=SCQ.mode==='q'?$('#sx-q').value:null;if(keep!=null)SCQ.q=keep;shell();if(SCQ.ran)run()});
    root.querySelectorAll('.sqind button').forEach(b=>b.onclick=()=>{SCQ.mode='f';SCQ.logic='AND';SCQ.f=[{k:'ind',op:'=',v:b.dataset.ind}];SCQ.preset='';shell();run();window.scrollTo({top:0,behavior:'smooth'})});
  };
  shell();
  run();
}

// ---------- statements: P&L, balance sheet, cash flow, shareholding ----------
const STMT_KEY={pl:['Total Income','Total Revenue','Operating Revenue','Gross Profit','EBITDA','Operating Income','Pretax Income','Net Income','Diluted EPS','Pretax margin %','Net margin %','Income growth vs last year %','Net profit growth vs last year %','Basic EPS','Net Interest Income','Total Expenses'],
 bs:['Total Assets','Total Liabilities Net Minority Interest','Stockholders Equity','Total Equity Gross Minority Interest','Total Debt','Net Debt','Cash And Cash Equivalents','Current Assets','Current Liabilities','Working Capital','Invested Capital','Tangible Book Value','Net Tangible Assets','Retained Earnings','Total Capitalization'],
 cf:['Operating Cash Flow','Investing Cash Flow','Financing Cash Flow','Capital Expenditure','Free Cash Flow','End Cash Position','Cash Dividends Paid','Repurchase Of Capital Stock','Issuance Of Debt','Repayment Of Debt']};
const STMT_GROW={pl:['Total Income','Pretax Income','Total Revenue','Operating Revenue','Net Interest Income','EBITDA','Operating Income','Pretax Income','Net Income','Diluted EPS'],bs:['Total Assets','Stockholders Equity','Total Debt'],cf:['Operating Cash Flow','Free Cash Flow']};
function stmtTable(tb,kind,per){
  if(!tb)return '<div class="card"><p class="mut">No '+(per==='q'?'quarterly ':'')+'data available for this statement.</p></div>';
  const raw=/EPS|Tax Rate|Per Share|margin| %$/i,key=new Set(tb.keyset||STMT_KEY[kind]),gk=new Set(tb.grow||STMT_GROW[kind]);
  const mn=FS.unit==='mn';
  const cr=(n,v)=>{if(v==null)return '–';if(raw.test(n))return T.fmt(v,2);if(mn){const x=v/1e6;return x.toLocaleString('en-US',{maximumFractionDigits:Math.abs(x)<100?1:0,minimumFractionDigits:Math.abs(x)<100?1:0})}return T.fmt(v/1e7,Math.abs(v/1e7)<100?2:0)};
  const dl=d=>{if(d==='TTM')return tb.ttm?`TTM<div class="k" style="font-weight:400;font-size:11px">to ${new Date(tb.ttm+'T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'})}</div>`:'TTM';const x=new Date(d);return per==='q'?x.toLocaleString('en-GB',{month:'short',year:'2-digit'}):'FY'+String(x.getFullYear()).slice(2)};
  const ko=STMT_KEY[kind],pos=n=>{if(tb.keyset)return 0;const i=ko.indexOf(n);return i<0?999:i};
  const rows=tb.rows.filter(r=>!FS.keyonly||key.has(r[0])).map((r,i)=>[r,i]).sort((a,b)=>pos(a[0][0])-pos(b[0][0])||a[1]-b[1]).map(x=>x[0]);
  let t=`<table class="stmt"><tr><th class="l">${mn?'₹ million':'₹ crore'}</th>${tb.dates.map(d=>`<th>${dl(d)}</th>`).join('')}</tr>`;
  rows.forEach(([n,v])=>{
    t+=`<tr class="${key.has(n)?'kr':''}"><td class="l">${esc(/YoY|QoQ/.test(n)?n:n.replace(/([a-z])([A-Z])/g,'$1 $2'))}</td>${v.map(x=>`<td>${cr(n,x)}</td>`).join('')}</tr>`;
    if(gk.has(n)){
      const half=per==='q'&&kind!=='pl';
      const prior=i=>{if(!half)return i>=1?i-1:-1;const t=new Date(tb.dates[i]).getTime();for(let k=0;k<i;k++){const d=Math.abs(t-new Date(tb.dates[k]).getTime())/864e5;if(d>335&&d<395)return k}return -1};
      t+=`<tr class="gr"><td class="l">${half?'YoY':per==='q'?'QoQ':'YoY'} growth</td>${v.map((x,i)=>{const k=prior(i),p=k>=0?v[k]:null;if(x==null||p==null||p<=0)return '<td>–</td>';const g=(x/p-1)*100;return `<td class="${cls(g)}">${T.pct(g)}</td>`}).join('')}</tr>`}
  });
  return `<div class="card scroll" style="padding:0"><div class="stbox">${t}</table></div></div>`;
}
// named holders (data/holders/SYM.json, built from the NSE shareholding filings) grouped under the same headings as the shareholding table
async function loadHolders(s){const p=`data/holders/${s}.json`;let h=null;try{h=await get(p,'json')}catch(e){}if(!h){delete cache[p];try{h=await get(p,'json')}catch(e){}}   /* a file that was briefly missing during a site update must not stay empty for the whole visit */
  if(!h||!h.q)delete cache[p];return h&&h.q?h:null}
const isQE=d=>/-(03-31|06-30|09-30|12-31)$/.test(d||'');
const qeOnly=a=>{const f=(a||[]).filter(x=>isQE(x.date));return f.length>=2?f:(a||[])};
const HNORM=n=>String(n||'').toUpperCase().replace(/\bLIMITED\b/g,'LTD').replace(/\bPRIVATE\b/g,'PVT').replace(/[^A-Z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
function holderGroups(H){
  if(!H||!H.q||!H.q.length)return {};
  const map={P:'promoter',F:'fii',M:'dii',I:'dii',A:'dii',O:'dii',N:'public'},g={};
  H.q.forEach(q=>(q.h||[]).forEach(r=>{const gk=map[r[1]];if(!gk||r[3]==null)return;const key=r[1]+'|'+HNORM(r[0]);const o=g[gk]||(g[gk]={});const e=o[key]||(o[key]={n:r[0],c:r[1],v:{}});e.v[q.d]=r[3];e.n=r[0]}));
  const last=H.q[H.q.length-1].d,out={};
  Object.keys(g).forEach(k=>{out[k]=Object.values(g[k]).sort((a,b)=>((b.v[last]!=null?b.v[last]:-1)-(a.v[last]!=null?a.v[last]:-1))||(Math.max(...Object.values(b.v))-Math.max(...Object.values(a.v))))});
  return out;
}
const HCAT={P:'Promoter',F:'Foreign investor',M:'Mutual fund',I:'Insurer',A:'AIF',O:'Other institution',N:'Individual or company'};
function holderRows(list,q,gk){
  const have=new Set((window._HLD&&window._HLD.q||[]).map(x=>x.d)),cols=q.map(x=>x.date);
  const cap=window._HALL&&window._HALL[gk]?list.length:30;
  const rows=list.slice(0,cap).map(e=>{
    const tds=q.map((x,i)=>{
      if(!have.has(x.date))return '<td class="mut">·</td>';
      const v=e.v[x.date];
      // previous quarter we hold named-holder data for
      let pd=null;for(let j=i-1;j>=0;j--)if(have.has(cols[j])){pd=cols[j];break}
      const pv=pd?e.v[pd]:undefined;
      if(v==null)return pd&&pv!=null?'<td class="neg" title="No longer listed above 1%">exit</td>':'<td class="mut">–</td>';
      let note='';if(pd){if(pv==null)note=' <span class="pos" style="font-size:11px">new</span>';else{const d=v-pv;if(Math.abs(d)>=0.005)note=` <span class="${d>0?'pos':'neg'}" style="font-size:11px">(${d>0?'+':''}${T.fmt(d,2)})</span>`}}
      return `<td>${T.fmt(v,2)}${note}</td>`}).join('');
    return `<tr class="shh"><td class="l" style="padding-left:26px;font-weight:500">${esc(e.n)} <span class="mut" style="font-size:11px">${HCAT[e.c]||''}</span></td>${tds}</tr>`}).join('');
  const more=list.length>cap?`<tr class="shh"><td class="l" colspan="${q.length+1}" style="padding-left:26px"><a href="javascript:void(0)" class="link shall" data-g="${gk}">Show all ${list.length} named holders</a></td></tr>`:'';
  return rows+more+`<tr class="shh"><td class="l mut" colspan="${q.length+1}" style="padding-left:26px;font-size:11px">Holders with more than 1% as named in each filing. “·” means we have no named-holder data for that date; “exit” means no longer named above 1%, not necessarily sold out. Source: NSE filings.</td></tr>`;
}
function bindHolders(box){
  if(!box)return;
  box.querySelectorAll('tr.shx').forEach(r=>r.onclick=()=>{const k=r.dataset.g;window._HOPEN[k]=!window._HOPEN[k];redrawSh(box)});
  const ey=box.querySelector('#sheye');if(ey)ey.onclick=()=>{window._SHALL=!window._SHALL;redrawSh()};
  box.querySelectorAll('.shall').forEach(a=>a.onclick=e=>{e.stopPropagation();(window._HALL||(window._HALL={}))[a.dataset.g]=true;redrawSh(box)});
}
function redrawSh(){if(window._shRedraw)window._shRedraw()}
function shareholdingHtml(st,sh){
  let h='';
  if(sh&&sh.quarters&&sh.quarters.length){
    const ALLF=!!window._SHALL,q=ALLF?sh.quarters:qeOnly(sh.quarters),hasX=sh.quarters.some(x=>!isQE(x.date))&&sh.quarters.filter(x=>isQE(x.date)).length>=2,rows=[['promoter','Promoters','#2f6fdb'],['fii','FII / FPI','#2e9e6b'],['dii','DII','#e9a23b'],['public','Public (retail & others)','#9aa3b0']].filter(([k])=>q.some(x=>x[k]!=null));
    const lab=x=>{if(isQE(x.date)||!ALLF)return esc(x.label||x.date);const d=new Date(x.date+'T00:00:00');return `<i title="Filing made between quarter-ends, usually after a change in share capital">${isNaN(d)?esc(x.date):d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'})}</i>`};
    const HG=holderGroups(window._HLD),HOPEN=window._HOPEN||(window._HOPEN={});
    const bars=q.map(x=>`<div class="shc"><div class="shs">${rows.map(([k,n,c])=>x[k]!=null?`<div style="height:${Math.max(0,x[k])*1.6}px;background:${c}" title="${n} ${T.fmt(x[k],2)}%"><i>${x[k]>=6?T.fmt(x[k],1):''}</i></div>`:'').join('')}</div><span>${lab(x)}</span></div>`).join('');
    h+=`<div class="card shcard"><h3>Shareholding pattern<span class="mut" style="font-weight:400;font-size:12px">% of total shares · quarter-end filings · source: NSE</span>${hasX?`<button class="eyeb${ALLF?' on':''}" id="sheye" type="button" title="${ALLF?'Hide':'Show'} the extra filings made between quarter-ends" aria-label="Show or hide interim filings">${ALLF?'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>':'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 19c-7 0-11-7-11-7a19.8 19.8 0 0 1 5.1-5.9M9.9 4.2A10.7 10.7 0 0 1 12 4c7 0 11 7 11 7a19.9 19.9 0 0 1-3.2 4.2M1 1l22 22"/></svg>'}</button>`:''}</h3>
     <div class="shleg">${rows.map(([k,n,c])=>`<span><b style="background:${c}"></b>${n}</span>`).join('')}</div><div class="shbars">${bars}</div>
     <div class="scroll" style="max-height:none;margin-top:14px"><table class="stmt sht"><tr><th class="l">Holding, %</th>${q.map(x=>`<th>${lab(x)}</th>`).join('')}</tr>
      ${rows.map(([k,n])=>`<tr class="kr${HG[k]&&HG[k].length?' shx':''}" ${HG[k]&&HG[k].length?`data-g="${k}" title="Click to see the named holders"`:''}><td class="l">${HG[k]&&HG[k].length?`<span class="shar">${HOPEN[k]?'▾':'▸'}</span> `:''}${n}${HG[k]&&HG[k].length?` <span class="mut" style="font-weight:400;font-size:11px">${HG[k].length} named</span>`:''}</td>${q.map(x=>`<td>${x[k]==null?'–':T.fmt(x[k],2)}</td>`).join('')}</tr>${HOPEN[k]&&HG[k]?holderRows(HG[k],q,k):''}`).join('')}
      <tr><td class="l" colspan="${q.length+1}" style="font-weight:600;color:var(--m);padding-top:14px;position:static">Change vs previous ${ALLF?'filing':'quarter'}, percentage points</td></tr>
      ${rows.map(([k,n])=>`<tr><td class="l">${n}</td>${q.map((x,i)=>{const v=x[k],pv=i?q[i-1][k]:null;const d=v!=null&&pv!=null?v-pv:null;return `<td class="${d==null?'':d>0.004?'pos':d<-0.004?'neg':''}">${d==null?'–':(d>0?'+':'')+T.fmt(d,2)}</td>`}).join('')}</tr>`).join('')}</table></div></div>`;
    return h;
  }
  const hd=st&&st.holders;
  if(hd&&(hd.insiders_pct!=null||hd.institutions_pct!=null)){
    const ins=hd.insiders_pct!=null?hd.insiders_pct*100:null,inst=hd.institutions_pct!=null?hd.institutions_pct*100:null,oth=ins!=null&&inst!=null?Math.max(0,100-ins-inst):null;
    h+=`<div class="card"><h3>Ownership snapshot<span class="mut" style="font-weight:400;font-size:12px">source: Yahoo Finance, latest</span></h3>
     <div class="own">${[['Insiders / promoters',ins,'#2f6fdb'],['Institutions (FII + DII + MF)',inst,'#2e9e6b'],['Others / public',oth,'#e9a23b']].filter(x=>x[1]!=null).map(x=>`<div style="flex:${Math.max(x[1],2)};background:${x[2]}"><b>${T.fmt(x[1],1)}%</b><span>${x[0]}</span></div>`).join('')}</div>
     <p class="mut" style="margin:10px 0 0;font-size:12px">Quarterly NSE data is not available for this stock yet, so this Yahoo snapshot is shown instead. It does not split FII and DII.</p></div>`;
  }
  return h||'<div class="card"><p class="mut">Shareholding data is not available for this stock yet.</p></div>';
}
// quarterly P&L from NSE's own filings (data/nsefin): the latest 8 quarters the company has filed, with no gaps. NSE's summary carries total income, pre-tax profit, net profit and EPS; Yahoo's table (more lines, fewer quarters) stays below it
async function nseTable(s,ann){
  if(ann)return null;   // NSE's annual files only carry the March quarter, so the Annual table comes from Yahoo Finance (see yahooPL)
  const EF=ann?null:await epsQuarters(s);
  const nm=s.replace(/&/g,'_'),nf=await get(ann?`data/nsefin_a/${nm}.json`:`data/nsefin/${nm}.json`,'json');if(!nf||!nf.q||nf.q.length<2)return null;
  const mult=nf.unit==='lakh'?1e5:nf.unit==='cr'?1e7:0;if(!mult)return null;
  const xf=ann?nf:await get(`data/nsefin_x/${nm}.json`,'json'),xm={};if(xf&&xf.q)xf.q.forEach(x=>xm[x.d]=x);
  const ea=EF?EF.by:{};
  // older quarters from NSE's older listing (data/nsefin_h), on the same basis as the current ones; the table shows every quarter available
  let hf=null;if(!ann)hf=await get(`data/nsefin_h/${nm}.json`,'json').catch(()=>null);
  const hq=hf&&hf.unit==='lakh'&&hf.q&&hf.q.length&&(!xf||!xf.basis||!hf.basis||xf.basis===hf.basis)?hf.q:[];
  const haveD=new Set(nf.q.map(x=>x.d)),qAll=hq.filter(x=>!haveD.has(x.d)).concat(nf.q).sort((a,b)=>a.d<b.d?-1:1);hq.forEach(x=>{if(!xm[x.d])xm[x.d]=x});
  const NQ=ann?8:9999,q=qAll.slice(-(NQ+4)),dates=q.map(x=>x.d),X=q.map(x=>xm[x.d]||null),nx=X.filter(Boolean).length,bank=X.filter(x=>x&&x.kind==='bank').length>nx/2;
  const pick=(k,nk)=>q.map((x,i)=>X[i]&&X[i][k]!=null?X[i][k]*mult:(nk&&x[nk]!=null?x[nk]*mult:null));
  const yoy=vals=>vals.map((v,i)=>{const j=dates.findIndex(d=>{const gp=(new Date(dates[i])-new Date(d))/864e5;return gp>335&&gp<395});return j>=0&&vals[j]>0&&v!=null?(v/vals[j]-1)*100:null});
  const ratio=(a,b)=>a.map((v,i)=>b[i]>0&&v!=null?v/b[i]*100:null);
  const inc=pick('inc','inc'),pbt=pick('pbt','pbt'),pat=pick('pat','pat'),eps=q.map(x=>ea[x.d]!=null?ea[x.d]:((x.eps===0&&x.pat)?null:x.eps));
  let rows,keyset,grow,note,rows2=null;
  const nz=r=>r[1].some(v=>v!=null);
  if(nx&&!bank){
    const rev=pick('rev'),oth=pick('oth'),exp=pick('exp'),fin=pick('fin'),dep=pick('dep'),tax=pick('tax'),ebitda=pick('ebitda'),cogs=pick('cogs'),emp=pick('emp'),oex=pick('oexp'),exc=pick('exc'),own=pick('own');
    const opx=q.map((x,i)=>exp[i]!=null&&fin[i]!=null&&dep[i]!=null?exp[i]-fin[i]-dep[i]:null);
    // gross profit: revenue less the raw material line from the NSE file; services companies have no such line, so Yahoo's figure is used for those quarters
    let ysrc=false;const yg={};
    const cgOk=cogs.filter(v=>v>0).length>cogs.filter(v=>v!=null).length/2&&!svcCogs(q.map((x,i)=>({rev:rev[i],cogs:cogs[i]})));
    if(!cgOk){try{const st0=await get(`data/statements/${nm}.json`,'json'),yi=st0&&st0.quarterly_income,yr=yi&&yi.rows&&yi.rows.find(r=>/^gross profit$/i.test(r[0]));if(yr)yi.dates.forEach((d,i)=>{if(yr[1][i]!=null)yg[d]=yr[1][i]})}catch(e){}}
    const gp=q.map((x,i)=>cgOk&&cogs[i]>0&&rev[i]!=null?rev[i]-cogs[i]:(yg[x.d]!=null?(ysrc=true,yg[x.d]):null));
    rows=[['Revenue',rev],['Revenue growth YoY %',yoy(rev)],['Gross profit',gp],['GPM %',ratio(gp,rev)],['Expenses',opx],['Operating profit',ebitda],['OPM %',ratio(ebitda,rev)],['Other income',oth],['Interest expense',fin],['Depreciation',dep],['PBT',pbt],['Tax',tax],['PAT',pat],['PAT growth YoY %',yoy(pat)],['NPM %',ratio(pat,rev)],['EPS',eps]].filter(nz);
    rows2=[['Total income',inc],['Raw material and purchases',cgOk?cogs:cogs.map(()=>null)],['Employee expenses',emp],['Other expenses',oex],['Exceptional items',exc],['Operating profit growth YoY %',yoy(ebitda)],['Pretax margin %',ratio(pbt,inc)],['Net profit to owners of the company',own]].filter(nz);
    keyset=['Revenue','Operating profit','PAT','EPS'];
    note="Revenue, expenses and operating profit come from the full results file each company files with NSE."+(gp.some(v=>v!=null)?(ysrc?" Gross profit is Yahoo Finance's figure, because raw material is not a real cost line for this company.":" Gross profit is revenue less raw material and purchase costs."):"")+" Operating profit is revenue less all expenses except depreciation and interest, so it leaves out other income. A dash means no full file for that quarter yet.";
  }else if(nx&&bank){
    const rev=pick('rev'),fin=pick('fin'),nii=pick('nii'),oth=pick('oth'),opx=pick('opx'),prov=pick('prov'),tax=pick('tax'),exp=pick('exp'),exc=pick('exc');
    const bexp=opx.map((v,i)=>v!=null&&prov[i]!=null?v+prov[i]:null),fp=rev.map((v,i)=>v!=null&&fin[i]!=null&&bexp[i]!=null?v-fin[i]-bexp[i]:null);
    const bpbt=q.map((x,i)=>pbt[i]!=null?pbt[i]:(nii[i]!=null&&oth[i]!=null&&bexp[i]!=null?nii[i]+oth[i]-bexp[i]:null)),bpat=bpbt.map((v,i)=>v!=null&&tax[i]!=null?v-tax[i]:pat[i]);
    rows=[['Revenue',rev],['Revenue growth YoY %',yoy(rev)],['Interest expense',fin],['Expenses',bexp],['Financing profit',fp],['Financing margin %',ratio(fp,rev)],['Other income',oth],['PBT',bpbt],['Tax',tax],['PAT',bpat],['PAT growth YoY %',yoy(bpat)],['NPM %',ratio(bpat,rev)],['EPS',eps]].filter(nz);
    rows2=[['Net interest income',nii],['Net interest income growth YoY %',yoy(nii)],['Operating expenses',opx],['Provisions',prov],['Total income',inc],['Total expenses',exp],['Exceptional items',exc],['Net profit as given in the filing',pat]].filter(nz);
    keyset=['Revenue','Financing profit','PAT','EPS'];
    note=BANK_NOTE+" The figures come from the full results file filed with NSE. A dash means no full file for that quarter yet.";
  }else{
    rows=[['Total income',inc],['Income growth YoY %',yoy(inc)],['PBT',pbt],['PAT',pat],['PAT growth YoY %',yoy(pat)],['NPM %',ratio(pat,inc)],['EPS',eps]];
    keyset=['Total income','PAT','EPS'];
    note="Total income includes other income. NSE's summary has no EBITDA, gross profit or tax lines for this stock.";
  }
  grow=[];
  const cut=Math.max(0,q.length-NQ),TR=a=>a.map(r=>[r[0],r[1].slice(cut)]),datesT=dates.slice(cut);   // the extra four quarters before the window are only there for the growth rows
  rows=TR(rows);if(rows2)rows2=TR(rows2);
  const tb2=rows2&&rows2.length?{dates:datesT,rows:rows2,keyset:[],grow:[]}:null;
  note+=epsNote(EF,dates[Math.max(0,q.length-NQ)])+epsMiss(EF)+epsOdd(EF);
  if(ann)note=note.replace(/quarter/g,'year')+' EPS is as reported for each year, so years before a bonus issue or split are not adjusted.';
  return {tb:{dates:datesT,rows,keyset,grow},tb2,basis:nf.basis||'',n:datesT.length,full:!!nx,note,ann:!!ann,nq:{have:qAll.length}};
}

// Annual Profit & Loss in the same layout as the NSE quarterly table, built from Yahoo Finance's annual statements.
// Revenue, pretax income, tax, net profit, interest and depreciation match the company's own results; operating profit is Yahoo's operating income plus depreciation.
const OPTR=new Set(['Expenses','Financing profit','Financing margin %','Other income','Net interest income','Net interest income growth YoY %','Operating expenses','Provisions']);
const BANK_NOTE="A bank or lender: Revenue is interest earned, and Expenses are operating expenses plus provisions. Depreciation is not given separately in NSE's bank filings, so it sits inside Expenses (Screener shows it as its own line, so Expenses and Financing profit can differ from Screener by that amount). Financing profit is revenue less interest and expenses, and PBT adds other income to it. Operating profit and EBITDA are not meaningful for lenders.";
function dropEmptyOpt(y){if(!y||!y.lender)return y;const keep=r=>!OPTR.has(r[0])||r[1].some(v=>v!=null),t2=y.tb2?y.tb2.rows.filter(keep):[];
  return {...y,tb:{...y.tb,rows:y.tb.rows.filter(keep)},tb2:t2.length?{...y.tb2,rows:t2}:null}}
function yahooPL(st,isFin){
  const t=st&&st.annual_income;if(!t||!t.dates||!t.rows)return null;
  let dates=t.dates.slice();const at=n=>{const r=t.rows.find(x=>x[0]===n);return r?r[1]:null};
  const g=(...ns)=>{for(const n of ns){const v=at(n);if(v&&v.some(x=>x!=null))return v}return dates.map(()=>null)};
  const N=v=>v==null||!isFinite(v)?null:+v;
  const rev=g('Total Revenue','Operating Revenue').map(N);
  let k0=0;while(k0<dates.length&&rev[k0]==null&&g('Pretax Income')[k0]==null)k0++;
  const cut=a=>a.slice(k0);dates=dates.slice(k0);
  const G=(...ns)=>cut(g(...ns).map(N));
  const R=cut(rev),pbt=G('Pretax Income'),tax=G('Tax Provision'),pat=G('Net Income Including Noncontrolling Interests','Net Income','Net Income Common Stockholders'),eps=G('Diluted EPS','Basic EPS');
  const fin=G('Interest Expense','Interest Expense Non Operating'),dep=G('Reconciled Depreciation','Depreciation And Amortization In Income Statement','Depreciation Income Statement');
  const yoy=v=>v.map((x,i)=>i>0&&v[i-1]>0&&x!=null?(x/v[i-1]-1)*100:null);
  const ratio=(a,b)=>a.map((v,i)=>b[i]>0&&v!=null?v/b[i]*100:null);
  const nz=r=>r[1].some(v=>v!=null);
  let rows,rows2,keyset,note;
  const ie0=G('Interest Income'),ix0=G('Interest Expense','Interest Expense Non Operating');
  const rr=ie0.map((v,i)=>v>0&&ix0[i]!=null?ix0[i]/v:null).filter(v=>v!=null).sort((a,b)=>a-b),lender=isFin&&rr.length&&rr[Math.floor(rr.length/2)]>0.1;
  if(isFin&&!lender){
    rows=[['Total revenue',R],['Revenue growth YoY %',yoy(R)],['PBT',pbt],['Tax',tax],['PAT',pat],['PAT growth YoY %',yoy(pat)],['NPM %',ratio(pat,R)],['EPS',eps]].filter(nz);
    rows2=[['Total expenses',G('Total Expenses')],['Pretax margin %',ratio(pbt,R)]].filter(nz);
    keyset=['Total revenue','PAT','EPS'];
    note="An insurer or other financial company: revenue includes premiums and investment income, so operating profit, EBITDA and net interest income are not meaningful here.";
  }else if(isFin){
    const ie=G('Interest Income'),ix=G('Interest Expense','Interest Expense Non Operating'),nii=G('Net Interest Income'),oth=G('Non Interest Income','Other Income Expense'),prov=G('Provision For Credit Losses','Provisionfor Doubtful Accounts','Provision For Doubtful Accounts'),opx=G('Operating Expense','Non Interest Expense');
    const bex=opx.map((v,i)=>v!=null&&prov[i]!=null?v+prov[i]:null),fpy=ie.map((v,i)=>v!=null&&ix[i]!=null&&bex[i]!=null?v-ix[i]-bex[i]:null),keep=r=>OPTR.has(r[0])||nz(r);
    rows=[['Revenue',ie],['Revenue growth YoY %',yoy(ie)],['Interest expense',ix],['Expenses',bex],['Financing profit',fpy],['Financing margin %',ratio(fpy,ie)],['Other income',oth],['PBT',pbt],['Tax',tax],['PAT',pat],['PAT growth YoY %',yoy(pat)],['NPM %',ratio(pat,ie)],['EPS',eps]].filter(keep);
    rows2=[['Net interest income',nii],['Net interest income growth YoY %',yoy(nii)],['Operating expenses',opx],['Provisions',prov],['Total revenue (Yahoo)',R],['Total expenses',G('Total Expenses')]].filter(keep);
    keyset=['Revenue','Financing profit','PAT','EPS'];
    note=BANK_NOTE+" Yahoo's years before the latest one leave out part of fee income, so Expenses, Financing profit and Other income are blank for them, and their PBT and PAT can differ from Screener.";
  }else{
    const gp=G('Gross Profit'),oi=G('Operating Income'),op=oi.map((v,i)=>v!=null&&dep[i]!=null?v+dep[i]:null),exp=R.map((v,i)=>v!=null&&op[i]!=null?v-op[i]:null);
    const oth=pbt.map((v,i)=>v!=null&&op[i]!=null&&dep[i]!=null&&fin[i]!=null?v-(op[i]-dep[i]-fin[i]):null);
    rows=[['Revenue',R],['Revenue growth YoY %',yoy(R)],['Gross profit',gp],['GPM %',ratio(gp,R)],['Expenses',exp],['Operating profit',op],['OPM %',ratio(op,R)],['Other income and exceptional items (net)',oth],['Interest expense',fin],['Depreciation',dep],['PBT',pbt],['Tax',tax],['PAT',pat],['PAT growth YoY %',yoy(pat)],['NPM %',ratio(pat,R)],['EPS',eps]].filter(nz);
    rows2=[['Cost of revenue',G('Cost Of Revenue','Reconciled Cost Of Revenue')],['Total expenses (Yahoo)',G('Total Expenses')],['Operating expense',G('Operating Expense')],['EBITDA (Yahoo)',G('EBITDA')],['Net profit to owners of the company',G('Net Income Common Stockholders','Net Income')],['Operating profit growth YoY %',yoy(op)],['Pretax margin %',ratio(pbt,R)]].filter(nz);
    keyset=['Revenue','Operating profit','PAT','EPS'];
    note="Operating profit is Yahoo's operating income plus depreciation, and expenses are revenue less operating profit, so they can differ slightly from the company's own figures. Other income is shown net of exceptional items, because Yahoo does not split them.";
  }
  if(!rows.length||dates.length<2)return null;
  return {tb:{dates,rows,keyset,grow:[]},tb2:rows2.length?{dates,rows:rows2,keyset:[],grow:[]}:null,basis:'',n:dates.length,full:false,note,src:'yahoo',lender:!!(isFin&&lender)};
}

// Annual table: Yahoo's years, with the latest financial year and a TTM column added up from the four most recent NSE quarterly filings (consolidated).
// A year is the sum of its four quarters, so revenue, expenses, PBT, tax and PAT match the company's annual figures; EPS is the sum of the quarterly EPS (approximate).
// a services company: raw material and purchases are under 5% of revenue, so revenue less raw material says nothing about its gross margin
const svcCogs=Q=>{const v=Q.filter(x=>x&&x.rev>0&&x.cogs!=null).map(x=>x.cogs/x.rev).sort((a,b)=>a-b);return v.length>0&&v[v.length>>1]<.05};
async function annualAugment(s,y){
  try{
    if(!y||!y.tb)return y;
    const L=y.tb.rows.map(r=>r[0]),bank=!!y.lender,std=!bank&&L.includes('Revenue');
    if(!std&&!bank)return y;
    const nm0=s.replace(/&/g,'_'),xf=await get(`data/nsefin_x/${nm0}.json`,'json').catch(()=>null);
    if(!xf||xf.unit!=='lakh'||!xf.q||xf.q.length<4)return y;
    // the current quarters plus the older ones from NSE's older listing (same basis), so earlier years can be built too
    const hf=await get(`data/nsefin_h/${nm0}.json`,'json').catch(()=>null),Qr=xf.q.slice();
    if(hf&&hf.unit==='lakh'&&hf.q&&(!hf.basis||!xf.basis||hf.basis===xf.basis)){const have=new Set(Qr.map(x=>x.d));hf.q.forEach(x=>{if(!have.has(x.d))Qr.push(x)})}
    const Q=Qr.sort((a,b)=>a.d<b.d?-1:1),days=(a,b)=>(Date.parse(a)-Date.parse(b))/864e5;
    if(Q.filter(x=>x.kind==='bank').length>Q.length/2!==bank)return y;
    const EF=await epsQuarters(s),svc=!bank&&svcCogs(Q);if(EF)Q.forEach((x,i)=>{if(EF.by[x.d]!=null&&x.eps!=null)Q[i]={...x,eps:EF.by[x.d]}});      // EPS on today's share count
    const win=i=>{if(i<3)return null;const w=Q.slice(i-3,i+1);for(let k=1;k<4;k++){const g=days(w[k].d,w[k-1].d);if(g<80||g>100)return null}return w};
    const sum=(w,k)=>w.every(x=>x[k]!=null)?w.reduce((a,x)=>a+x[k],0)*1e5:null;
    const val=w=>{const o={},rev=sum(w,'rev'),exp=sum(w,'exp'),fin=sum(w,'fin'),dep=sum(w,'dep'),eb=sum(w,'ebitda'),pbt=sum(w,'pbt'),cg=sum(w,'cogs');
      o['EPS']=w.every(x=>x.eps!=null&&!(x.eps===0&&x.pat))?+w.reduce((a,x)=>a+x.eps,0).toFixed(2):null;o['PBT']=pbt;o['Tax']=sum(w,'tax');o['PAT']=sum(w,'pat');
      if(bank){const opx=sum(w,'opx'),prov=sum(w,'prov'),nii=sum(w,'nii'),oth=sum(w,'oth'),ex=opx!=null&&prov!=null?opx+prov:null;
        o['Revenue']=rev;o['Interest expense']=fin;o['Expenses']=ex;o['Financing profit']=rev!=null&&fin!=null&&ex!=null?rev-fin-ex:null;o['Other income']=oth;o['Net interest income']=nii;o['Operating expenses']=opx;o['Provisions']=prov;
        if(o['PBT']==null&&nii!=null&&oth!=null&&ex!=null)o['PBT']=nii+oth-ex;
        if(o['PBT']!=null&&o['Tax']!=null)o['PAT']=o['PBT']-o['Tax']}
      else{o['Revenue']=rev;o['Expenses']=exp!=null&&fin!=null&&dep!=null?exp-fin-dep:null;o['Operating profit']=eb;o['Interest expense']=fin;o['Depreciation']=dep;
        o['Other income and exceptional items (net)']=pbt!=null&&eb!=null&&fin!=null&&dep!=null?pbt-(eb-dep-fin):null;o['Gross profit']=!svc&&cg!=null&&cg>0&&rev!=null?rev-cg:null}
      return o};
    const dates=y.tb.dates.slice(),rows=y.tb.rows.map(r=>[r[0],r[1].slice()]),rows2=y.tb2?y.tb2.rows.map(r=>[r[0],r[1].slice()]):[],lastD=dates[dates.length-1];
    const y0={d:dates.slice(),g:(y.tb.rows.find(r=>r[0]==='Gross profit')||[0,[]])[1].slice(),r:(y.tb.rows.find(r=>r[0]==='Revenue')||[0,[]])[1].slice()};
    let did=false;const fromQ=dates.map(()=>false);
    const setCol=(ci,o)=>rows.concat(rows2).forEach(r=>{if(o[r[0]]!=null)r[1][ci]=o[r[0]]});
    // every Yahoo year whose four quarters are all there is rebuilt from them (so it matches the company's annual figures and Screener)
    dates.forEach((dd,ci)=>{const i=Q.findIndex(x=>Math.abs(days(x.d,dd))<=5);if(i>=0&&win(i)){setCol(ci,val(win(i)));fromQ[ci]=true;did=true}});
    // earlier years than Yahoo has, one at a time while the quarters go back
    for(let g=0;g<12;g++){const first=dates[0],j=Q.findIndex(x=>{const k=days(first,x.d);return k>=355&&k<=375});if(j<0||!win(j))break;
      dates.unshift(Q[j].d);rows.concat(rows2).forEach(r=>r[1].unshift(null));fromQ.unshift(true);setCol(0,val(win(j)));did=true}
    // a newer year than Yahoo has
    for(let g=0;g<3;g++){const last=dates[dates.length-1],j=Q.findIndex(x=>{const k=days(x.d,last);return k>=355&&k<=375});if(j<0||!win(j))break;
      dates.push(Q[j].d);rows.concat(rows2).forEach(r=>r[1].push(null));fromQ.push(true);setCol(dates.length-1,val(win(j)));did=true}
    const lastFY=dates[dates.length-1],ttm=win(Q.length-1);
    if(ttm&&days(Q[Q.length-1].d,lastFY)>30){dates.push('TTM');rows.concat(rows2).forEach(r=>r[1].push(null));fromQ.push(true);setCol(dates.length-1,val(ttm));did=true}
    if(!did)return y;
    const col=n=>{const r=rows.find(x=>x[0]===n);return r?r[1]:null};
    // Yahoo's years: its EPS is normally on today's share count already. Where it is not, the same splits and bonuses are taken out
    if(EF&&EF.acts.length){const E=col('EPS'),P=col('PAT'),L=E&&P?dates.map((d,i)=>fromQ[i]&&d!=='TTM'&&E[i]>0&&P[i]>0?[d,P[i]/E[i]]:null).filter(Boolean):[];
      if(E&&P&&L.length)dates.forEach((d,i)=>{if(fromQ[i]||d==='TTM'||!(E[i]>0&&P[i]>0))return;const f=EF.acts.filter(a=>a.d>d).reduce((p,a)=>p*a.f,1);if(f<=1)return;const n=L.reduce((a,b)=>Math.abs(days(b[0],d))<Math.abs(days(a[0],d))?b:a),r=n[1]/(P[i]/E[i]);if(Math.abs(Math.log(r/f))<Math.abs(Math.log(r)))E[i]=E[i]/f})}
    // gross profit must mean the same in every column: Yahoo counts more costs in it than the raw material line of the filings
    if(std){const G=col('Gross profit'),RV=col('Revenue');if(G){if(svc)dates.forEach((d,i)=>{const j=y0.d.indexOf(d);G[i]=j>=0?y0.g[j]:null;if(G[i]!=null&&RV[i]>0&&y0.r[j]>0)G[i]=G[i]/y0.r[j]*RV[i]});
      else{const df=dates.map((d,i)=>{const j=y0.d.indexOf(d);return fromQ[i]&&j>=0&&G[i]!=null&&y0.g[j]!=null&&y0.r[j]>0&&RV[i]>0?Math.abs(G[i]/RV[i]-y0.g[j]/y0.r[j])*100:null}).filter(v=>v!=null).sort((a,b)=>a-b);if(fromQ.some((q,i)=>q&&G[i]!=null)&&(!df.length||df[df.length>>1]>3))dates.forEach((d,i)=>{if(!fromQ[i])G[i]=null})}}}
    const T0=d=>d==='TTM',yoy=v=>v.map((x,i)=>i>0&&!T0(dates[i])&&!T0(dates[i-1])&&v[i-1]>0&&x!=null&&(!bank||(fromQ[i]&&fromQ[i-1]))?(x/v[i-1]-1)*100:null);   // lenders: growth only between two years built from the filings (Yahoo's years are not comparable)
    const ratio=(a,b)=>a.map((v,i)=>b[i]>0&&v!=null?v/b[i]*100:null);
    const put=(n,v)=>{const r=rows.find(x=>x[0]===n);if(r)r[1]=v};
    if(std){const R=col('Revenue'),G=col('Gross profit'),O=col('Operating profit'),P=col('PAT');
      put('Revenue growth YoY %',yoy(R));put('GPM %',ratio(G||[],R));put('OPM %',ratio(O,R));put('PAT growth YoY %',yoy(P));put('NPM %',ratio(P,R))}
    else{const R=col('Revenue'),FP=col('Financing profit'),P=col('PAT'),NI=(rows2.find(x=>x[0]==='Net interest income')||[])[1];
      put('Revenue growth YoY %',yoy(R));if(FP)put('Financing margin %',ratio(FP,R));put('PAT growth YoY %',yoy(P));put('NPM %',ratio(P,R));
      const g2=rows2.find(x=>x[0]==='Net interest income growth YoY %');if(g2&&NI)g2[1]=yoy(NI);
    }
    const tb2=y.tb2?{...y.tb2,dates,rows:rows2}:null;
    const tE=dates[dates.length-1]==='TTM'?Q[Q.length-1].d:null,mo=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-IN',{month:'short',year:'numeric',timeZone:'UTC'}),late=tE&&EF&&EF.latest&&days(EF.latest.d,tE)>60?EF.latest.d:null;
    if(tb2&&tE)tb2.ttm=tE;
    return {...y,tb:{...y.tb,dates,rows,ttm:tE},tb2,n:dates.length,aug:true,late:late?`${mo(late)} results are out, but their full file could not be read yet, so TTM stops at ${mo(tE)}.`:'',
      note:(y.note||'')+(bank?" For lenders, PAT is PBT less tax (before the minority share), the way Screener shows Net Profit. Growth is shown only between two years built from the filings, because Yahoo's years are not comparable for lenders.":'')+" Each financial year is added up from the company's four quarterly filings with NSE (the company's own basis) wherever all four are available, so revenue, expenses, operating profit, PBT, tax and PAT match its annual figures; the TTM column is the latest four quarters. EPS there is the sum of the quarterly EPS, so it is approximate. Other income is shown net of exceptional items. A year with a missing quarter comes from Yahoo Finance."+(svc?" Gross profit is Yahoo Finance's figure, because raw material is not a real cost line for this company; a dash means Yahoo does not have that year.":" Gross profit is revenue less raw material and purchases.")+epsNote(EF,new Date(Date.parse(dates[0])-365*864e5).toISOString().slice(0,10))+epsMiss(EF)+epsOdd(EF)};
  }catch(e){return y}
}
// what the P/E is worked out on: the last four quarters, or the last financial year when four recent quarters are not there
const peKind=(V,fy)=>{const mo=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'});if(!V||!V.pe_basis)return {l:'P/E',t:''};
  if(V.pe_basis==='fy')return {l:'P/E (FY'+String(fy||'').slice(2,4)+')',t:'Market cap over the last financial year\'s profit, because four recent quarters are not available'};
  return {l:'P/E (TTM)',t:`Price over EPS of the four quarters to ${mo(V.ttm_to)}: ₹${T.fmt(V.eps_used,2)}, on today's share count${V.pe_basis==='ttm_core'?`. One-off items, and any business sold in the year, are left out; reported EPS is ₹${T.fmt(V.eps_ttm,2)}`:''}`}};
const pbTip=V=>V&&V.pb_to?`Market cap over the owners' equity in the balance sheet of ${new Date(V.pb_to+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}`:'';
const evKind=V=>{const d=x=>new Date(x+'T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'});if(!V||!V.ev_basis||V.ev_ebitda==null)return {l:'EV/EBITDA',t:''};
  return V.ev_basis==='ttm'?{l:'EV/EBITDA (TTM)',t:`Market cap plus net debt of ${d(V.net_debt_to)} (₹${T.fmt(V.net_debt_cr,0)} Cr, minority interest included), over EBITDA of the four quarters to ${d(V.ebitda_to)} (₹${T.fmt(V.ebitda_cr,0)} Cr, before other income and one-offs)`}:{l:'EV/EBITDA (FY)',t:'EBITDA of the last financial year, because four recent quarters are not available'}};
const pbL=V=>`<span title="${esc(pbTip(V)+(V&&V.pb_note?'. '+V.pb_note[0].toUpperCase()+V.pb_note.slice(1):''))}">P/B${V&&V.pb_note?'*':''}</span>`;
async function finTabs(s){
  const st=await get(`data/statements/${s}.json`,'json');
  let sh=null;try{sh=await get(`data/shareholding/${s}.json`,'json')}catch(e){}
  window._HLD=await loadHolders(s);
  const subs=[['pl','Profit & Loss'],['bs','Balance Sheet'],['cf','Cash Flow'],['sh','Shareholding'],['ra','Ratios & quality']];
  const draw=async()=>{
    const tabs=$('#fsub'),body=$('#fbody');if(!tabs||!body)return;
    tabs.innerHTML=subs.map(x=>`<button data-s="${x[0]}" class="${FS.sub===x[0]?'on':''}">${x[1]}</button>`).join('');
    tabs.querySelectorAll('button').forEach(b=>b.onclick=()=>{FS.sub=b.dataset.s;draw()});
    if(FS.sub==='ra'){body.innerHTML=FIN_RATIO;bindRatios();return}
    if(FS.sub==='sh'){const paint=()=>{body.innerHTML=shareholdingHtml(st,sh);bindHolders(body)};window._shRedraw=paint;paint();return}
    if(!st){body.innerHTML='<div class="card"><p class="mut">Statements are not downloaded yet. Run the <b>Weekly update</b> workflow (part "statements") in Actions, then refresh.</p></div>';return}
    const kind=FS.sub,pc=FS.per==='quarterly'?'q':'a';
    const map={pl:['annual_income','quarterly_income'],bs:['annual_balance','quarterly_balance'],cf:['annual_cashflow','quarterly_cashflow']}[kind];
    let tb=st[map[pc==='q'?1:0]];
    let nse=null;if(kind==='pl'&&pc==='q'){try{nse=await nseTable(s)}catch(e){}}
    if(kind==='pl'&&pc==='a'){try{nse=await nseTable(s,true)}catch(e){}if(!nse){try{nse=dropEmptyOpt(await annualAugment(s,yahooPL(st,(D.met[s]||{}).type==='financial')))}catch(e){}}}
    const title={pl:'Profit & Loss',bs:'Balance Sheet',cf:'Cash Flow'}[kind];
    body.innerHTML=`<div class="fbar"><div class="seg" id="fper"><button data-p="annual" class="${FS.per==='annual'?'on':''}">Annual</button><button data-p="quarterly" class="${FS.per==='quarterly'?'on':''}">${kind==='pl'?'Quarterly':'Half-yearly'}</button></div>
      <div class="seg" id="funit"><button data-u="cr" class="${FS.unit==='cr'?'on':''}">₹ Crore</button><button data-u="mn" class="${FS.unit==='mn'?'on':''}">₹ Million</button></div>

      <label class="chk"><input type="checkbox" id="fkey" ${FS.keyonly?'checked':''}> Key lines only</label><span class="mut" style="margin-left:auto;font-size:12px">${esc(title)} · ${FS.unit==='mn'?'₹ million':'₹ crore'} · ${nse?(nse.src==='yahoo'?(nse.aug?'years added up from NSE quarterly filings, Yahoo Finance where a quarter is missing, TTM from the latest four quarters':'Yahoo Finance annual, same layout')+' · updated '+esc(st.fetched||''):'NSE filings, '+esc(nse.basis)+', latest '+nse.n+(nse.ann?' years':' quarters')):'Yahoo Finance · updated '+esc(st.fetched||'')}</span></div>${pc==='q'&&kind!=='pl'?'<p class="mut" style="max-width:1040px;margin:0 auto 10px;font-size:12px">Indian companies publish the balance sheet and cash flow twice a year (March and September), so this view is half-yearly. Only the Profit & Loss is reported every quarter. Cash flow in the September column normally covers the first six months only.</p>':''}${nse&&nse.late?`<p class="warn" style="max-width:1040px;margin:0 auto 10px;font-size:13px">${esc(nse.late)}</p>`:''}${nse?stmtTable(nse.tb,'pl',pc)+'<p class="mut" style="max-width:1040px;margin:8px auto 10px;font-size:12px">'+(nse.src==='yahoo'?'Source: Yahoo Finance annual statements. ':'Source: the company\'s own results filed with NSE, '+esc(nse.basis)+'. ')+esc(nse.note)+'</p><details style="margin-top:6px"><summary style="cursor:pointer;font-weight:600">More lines (cost breakup, total income, other detail)</summary>'+(nse.tb2?stmtTable(nse.tb2,'pl',pc):'')+'</details>':stmtTable(tb,kind,pc)}${kind==='pl'&&((D.met[s]||{}).type==='financial')?'<p class="mut" style="max-width:1040px;margin:10px auto 0;font-size:12px">For lenders, Yahoo Finance\'s <b>Total Revenue</b> can leave out part of fee and assignment income, so it may be lower than the total income in the company\'s own results or on other sites. Pre-tax income and net income are reported in full and are the better lines to compare.</p>':''}`;
    $('#fper').querySelectorAll('button').forEach(b=>b.onclick=()=>{FS.per=b.dataset.p;draw()});
    $('#funit').querySelectorAll('button').forEach(b=>b.onclick=()=>{FS.unit=b.dataset.u;draw()});
    $('#fkey').onchange=e=>{FS.keyonly=e.target.checked;draw()};
  };
  draw();
}

// ---------- valuation: model tabs + scenarios ----------
let VS={sub:null,pw:[25,50,25]};
function scenarioRows(dcf,fin,price){
  const out=[],rf=A.rf/100,erp=A.erp/100,g=A.g/100;
  if(dcf){
    const sc=[['Bear',{dm:.9,dg1:-.04,dw:.01,dgT:-.01}],['Base',{dm:1,dg1:0,dw:0,dgT:0}],['Bull',{dm:1.1,dg1:.04,dw:-.01,dgT:.005}]];
    const b0=T.recompute(dcf,{rf,erp,gT:g});
    if(b0){const res=sc.map(([n,s])=>{const d2=Object.assign({},dcf,{model:Object.assign({},dcf.model,{margin:dcf.model.margin*s.dm})});
      const r=T.recompute(d2,{rf,erp,gT:g+s.dgT,g1:b0.g1+s.dg1,waccOverride:b0.wacc+s.dw});return {n,fair:r?r.perShare:null,
      a:[['EBIT margin',(s.dm===1?'as modelled':(s.dm>1?'+10%':'−10%')+' (relative)')],['First-year growth',T.fmt((b0.g1+s.dg1)*100,1)+'%'],['WACC',T.fmt((b0.wacc+s.dw)*100,2)+'%'],['Terminal growth',T.fmt((g+s.dgT)*100,1)+'%']]}});
      out.push({title:'DCF (FCFF, 10-year)',res})}
  }
  if(fin){
    const sc=[['Bear',{droe:-.02,dg:-.01,derp:.01}],['Base',{droe:0,dg:0,derp:0}],['Bull',{droe:.02,dg:.005,derp:-.005}]];
    const base=T.finModel(fin,fx(fin,{rf,erp,g}));
    if(base){const res=sc.map(([n,s])=>{const r=T.finModel(fin,fx(fin,{rf,erp:erp+s.derp,g:g+s.dg,roe:base.roe+s.droe}));return {n,fair:r?r.fair:null,
      a:[['Sustainable ROE',T.fmt((base.roe+s.droe)*100,1)+'%'],['Cost of equity',r?T.fmt(r.ke*100,2)+'%':'–'],['Long-term growth',r?T.fmt(r.g*100,1)+'%':'–'],['Fair P/B',r&&r.fairPB!=null?T.fmt(r.fairPB,2)+'x':'–']]}});
      out.push({title:'Justified P/B (ROE model)',res})}
  }
  return out;
}
function scenarioPanel(sel,dcf,fin,price){
  const body=$(sel),models=scenarioRows(dcf,fin,price);
  if(!body)return;
  if(!models.length){body.innerHTML='';return}
  const draw=()=>{
    const pw=VS.pw,tot=pw.reduce((a,b)=>a+(+b||0),0)||1;
    body.innerHTML=models.map(m=>{
      const f=m.res.map(r=>r.fair),ok=f.every(v=>v!=null);
      const wv=ok?f.reduce((a,v,i)=>a+v*(pw[i]||0),0)/tot:null,up=v=>v!=null&&price?(v/price-1)*100:null;
      const lo=Math.min(...f.filter(v=>v!=null),price),hi=Math.max(...f.filter(v=>v!=null),price),pos=v=>hi>lo?((v-lo)/(hi-lo))*100:50;
      return `<div class="card" style="margin-top:14px"><h3>Scenarios: bear / base / bull<span class="mut" style="font-weight:400;font-size:12px">${esc(m.title)} · fair value per share, ₹</span></h3>
       <div class="scn">${m.res.map(r=>`<div class="sc sc-${r.n.toLowerCase()}"><div class="sn">${r.n}</div><div class="sv">${r.fair!=null?'₹'+T.fmt(r.fair,0):'–'}</div><div class="su ${cls(up(r.fair))}">${r.fair!=null?T.pct(up(r.fair),0)+' vs price':'–'}</div>
         <table>${r.a.map(x=>`<tr><td class="l">${x[0]}</td><td>${x[1]}</td></tr>`).join('')}</table></div>`).join('')}</div>
       ${ok?`<div class="rng"><div class="rl"></div>${m.res.map(r=>`<span class="rd rd-${r.n.toLowerCase()}" style="left:${pos(r.fair)}%" title="${r.n} ₹${T.fmt(r.fair,0)}"></span>`).join('')}<span class="rp" style="left:${pos(price)}%"><b>Price ₹${T.fmt(price,0)}</b></span></div>`:''}
       <div class="pw"><span class="mut">Probability weights %</span>${['Bear','Base','Bull'].map((n,i)=>`<label>${n} <input type="number" min="0" max="100" step="5" value="${pw[i]}" data-i="${i}"></label>`).join('')}
        <span class="pwv">Weighted value <b>${wv!=null?'₹'+T.fmt(wv,0):'–'}</b> <span class="${cls(up(wv))}">${wv!=null?T.pct(up(wv),0):''}</span></span></div>
       <p class="mut" style="font-size:12px;margin:8px 0 0">The base case uses your current Assumptions. Bear and bull move the main drivers together. Illustrative ranges, not forecasts.</p></div>`}).join('');
    body.querySelectorAll('.pw input').forEach(i=>i.onchange=e=>{VS.pw[+e.target.dataset.i]=parseFloat(e.target.value)||0;draw()});
  };
  draw();
}

// ---------- scenario model: Bear / Base / Bull with editable forecast years (shared by DCF and bank models) ----------
const SCNS={};
function scnLoad(key){try{const j=JSON.parse(localStorage.getItem('et:scn:'+key)||'null');if(j&&j.ed)return j}catch(e){}return {sel:'Base',ed:{Bear:{},Base:{},Bull:{}},sc:{Bear:{},Base:{},Bull:{}}}}
function scnSave(key,st){try{localStorage.setItem('et:scn:'+key,JSON.stringify(st))}catch(e){}}
function yearLabels(last,n){const m=/^(.*?)(\d{4})\s*$/.exec(last||'');return Array.from({length:n},(_,i)=>m?(m[1]+(+m[2]+i+1)):'Y'+(i+1))}
// spec: {key,title,sub,years[],hist:{labels[],rows:{rowKey:[..]}},rows:[{k,l,unit}],scal:[{k,l,step}],defaults(name)->{vals:{k:[..]},scal:{k:v}},calc(vals,scal)->{fair,out:[{l,v[],d}],extra:[[k,v]]},price,notes}
function scenarioModel(sel,spec){
  const body=$(sel);if(!body)return;
  const st=SCNS[spec.key]||(SCNS[spec.key]=scnLoad(spec.key));
  const NAMES=['Bear','Base','Bull'];
  const get=name=>{const df=spec.defaults(name),ed=st.ed[name]||{},se=st.sc[name]||{};
    const vals={};spec.rows.forEach(r=>{vals[r.k]=df.vals[r.k].map((v,i)=>ed[r.k]&&ed[r.k][i]!=null?ed[r.k][i]:v)});
    const scal={};spec.scal.forEach(c=>{scal[c.k]=se[c.k]!=null?se[c.k]:df.scal[c.k]});
    return {vals,scal,df}};
  const draw=()=>{
    const sc=body.querySelector('.scroll');const sl=sc?sc.scrollLeft:0;
    const all=NAMES.map(n=>{const g=get(n);return {n,g,res:spec.calc(g.vals,g.scal)}});
    const cur=all.find(x=>x.n===st.sel)||all[1],price=spec.price;
    const pw=VS.pw,tot=pw.reduce((a,b)=>a+(+b||0),0)||1,fv=all.map(x=>x.res&&x.res.fair),ok=fv.every(v=>v!=null);
    const wv=ok?fv.reduce((a,v,i)=>a+v*(pw[i]||0),0)/tot:null,up=v=>v!=null&&price?(v/price-1)*100:null;
    const lo=Math.min(...fv.filter(v=>v!=null),price),hi=Math.max(...fv.filter(v=>v!=null),price),pos=v=>hi>lo?((v-lo)/(hi-lo))*100:50;
    const ed=st.ed[cur.n]||{},se=st.sc[cur.n]||{},nEd=Object.values(ed).reduce((a,o)=>a+Object.keys(o).length,0)+Object.keys(se).length;
    const H=spec.hist,nh=H?H.labels.length:0,n=spec.years.length;
    const fmtc=(v,d)=>v==null||!isFinite(v)?'–':T.fmt(v,d);
    const head=`<tr><th class="l"></th>${H?H.labels.map(l=>`<th class="hh">${esc(l)}</th>`).join(''):''}${spec.years.map(y=>`<th>${esc(y)}</th>`).join('')}</tr>`;
    const rowsE=spec.rows.map(r=>`<tr class="er"><td class="l">${r.l}</td>${H?H.labels.map((_,i)=>`<td class="hh">${H.rows[r.k]?fmtc(H.rows[r.k][i],1):'–'}</td>`).join(''):''}${cur.g.vals[r.k].map((v,i)=>{const e=ed[r.k]&&ed[r.k][i]!=null;return `<td><input type="number" step="0.1" class="${e?'ed':''}" data-k="${r.k}" data-i="${i}" value="${T.fmt(v,1).replace(/,/g,'')}"></td>`}).join('')}</tr>`).join('');
    const rowsO=(cur.res?cur.res.out:[]).map(o=>`<tr class="ro"><td class="l">${o.l}</td>${H?H.labels.map((_,i)=>`<td class="hh">${H.rows[o.hk]?fmtc(H.rows[o.hk][i],o.d):''}</td>`).join(''):''}${o.v.map(v=>`<td>${fmtc(v,o.d)}</td>`).join('')}</tr>`).join('');
    body.innerHTML=`<div class="card" style="margin-top:14px"><h3>Scenario model: bear / base / bull<span class="mut" style="font-weight:400;font-size:12px">${esc(spec.title)} · fair value per share, ₹</span></h3>
     <div class="scn">${all.map(x=>`<div class="sc sc-${x.n.toLowerCase()} ${x.n===cur.n?'sel':''}" data-n="${x.n}"><div class="sn">${x.n}</div><div class="sv">${x.res&&x.res.fair!=null?'₹'+T.fmt(x.res.fair,0):'–'}</div><div class="su ${cls(up(x.res&&x.res.fair))}">${x.res&&x.res.fair!=null?T.pct(up(x.res.fair),0)+' vs price':'–'}</div>
       <table>${spec.scal.map(c=>`<tr><td class="l">${c.l}</td><td>${T.fmt(x.g.scal[c.k],c.d!=null?c.d:1)}%</td></tr>`).join('')}${(x.res&&x.res.extra||[]).map(e=>`<tr><td class="l">${e[0]}</td><td>${e[1]}</td></tr>`).join('')}</table></div>`).join('')}</div>
     ${ok?`<div class="rng"><div class="rl"></div>${all.map(x=>`<span class="rd rd-${x.n.toLowerCase()}" style="left:${pos(x.res.fair)}%" title="${x.n} ₹${T.fmt(x.res.fair,0)}"></span>`).join('')}<span class="rp" style="left:${pos(price)}%"><b>Price ₹${T.fmt(price,0)}</b></span></div>`:''}
     <div class="pw"><span class="mut">Probability weights %</span>${NAMES.map((nm,i)=>`<label>${nm} <input type="number" min="0" max="100" step="5" value="${pw[i]}" data-w="${i}"></label>`).join('')}
      <span class="pwv">Weighted value <b>${wv!=null?'₹'+T.fmt(wv,0):'–'}</b> <span class="${cls(up(wv))}">${wv!=null?T.pct(up(wv),0):''}</span></span></div>
     <div class="smh"><div class="seg" id="smtabs">${NAMES.map(nm=>`<button data-n="${nm}" class="${nm===cur.n?'on':''}">${nm}</button>`).join('')}</div>
      <div class="bar" style="margin:0">${spec.scal.map(c=>`<label>${c.l} % <input type="number" step="${c.step||0.25}" class="${se[c.k]!=null?'ed':''}" data-s="${c.k}" value="${T.fmt(cur.g.scal[c.k],c.d!=null?c.d:2).replace(/,/g,'')}" style="width:74px"></label>`).join('')}
       <button id="smreset"${nEd?'':' disabled'}>Reset ${cur.n.toLowerCase()}${nEd?' ('+nEd+' edited)':''}</button></div></div>
     <p class="mut" style="font-size:12px;margin:8px 0">${spec.sub} Change any value in the editable boxes of the ${cur.n.toLowerCase()} case and the fair value updates. Edited boxes are shaded and are kept in this browser only.</p>
     <div class="scroll"><table class="sm">${head}${rowsE}${rowsO}</table></div>
     ${cur.res&&cur.res.note?`<p class="mut" style="font-size:12px;margin:8px 0 0">${cur.res.note}</p>`:''}
     <p class="mut" style="font-size:12px;margin:8px 0 0">${spec.notes||''} Mechanical projections to test your own view, not forecasts or a recommendation.</p></div>`;
    const sc2=body.querySelector('.scroll');if(sc2)sc2.scrollLeft=sl;
    body.querySelectorAll('.scn .sc').forEach(el=>el.onclick=()=>{st.sel=el.dataset.n;scnSave(spec.key,st);draw()});
    body.querySelectorAll('#smtabs button').forEach(el=>el.onclick=()=>{st.sel=el.dataset.n;scnSave(spec.key,st);draw()});
    body.querySelectorAll('.pw input').forEach(i=>i.onchange=e=>{VS.pw[+e.target.dataset.w]=parseFloat(e.target.value)||0;draw()});
    body.querySelectorAll('input[data-k]').forEach(el=>el.onchange=()=>{const v=parseFloat(el.value),o=(st.ed[cur.n]=st.ed[cur.n]||{})[el.dataset.k]=(st.ed[cur.n][el.dataset.k]||{}),i=+el.dataset.i;
      if(!isFinite(v)||Math.abs(v-cur.g.df.vals[el.dataset.k][i])<0.05)delete o[i];else o[i]=v;scnSave(spec.key,st);draw()});
    body.querySelectorAll('input[data-s]').forEach(el=>el.onchange=()=>{const v=parseFloat(el.value),o=(st.sc[cur.n]=st.sc[cur.n]||{});
      if(!isFinite(v)||Math.abs(v-cur.g.df.scal[el.dataset.s])<0.005)delete o[el.dataset.s];else o[el.dataset.s]=v;scnSave(spec.key,st);draw()});
    const rs=$('#smreset');if(rs)rs.onclick=()=>{st.ed[cur.n]={};st.sc[cur.n]={};scnSave(spec.key,st);draw()};
  };
  draw();
}
async function scenarioDCF(sel,s,d,price){
  const body=$(sel);if(!body||!d||!d.model)return;
  const m=d.model,n=m.n||10,rf=A.rf/100,erp=A.erp/100,gT0=A.g/100,b0=T.recompute(d,{rf,erp,gT:gT0});if(!b0)return;
  let H=null;
  try{const stt=await get(`data/statements/${s}.json`,'json'),inc=stt&&stt.annual_income;
    if(inc){const rv=inc.rows.find(r=>/^total revenue$/i.test(r[0]))||inc.rows.find(r=>/^(operating revenue|revenue)$/i.test(r[0])),eb=inc.rows.find(r=>/^ebit$/i.test(r[0]))||inc.rows.find(r=>/^operating income$/i.test(r[0]));
      if(rv){const idx=inc.dates.map((_,i)=>i).filter(i=>rv[1][i]!=null).slice(-3),R=i=>rv[1][i]/1e7,mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        H={labels:idx.map(i=>{const dt=new Date(inc.dates[i]);return isNaN(dt)?String(inc.dates[i]).slice(0,7):mon[dt.getUTCMonth()]+' '+dt.getUTCFullYear()}),rows:{g:idx.map(i=>i>0&&rv[1][i-1]?(rv[1][i]/rv[1][i-1]-1)*100:null),m:idx.map(i=>eb&&eb[1][i]!=null?eb[1][i]/rv[1][i]*100:null),rev:idx.map(R),ebit:idx.map(i=>eb&&eb[1][i]!=null?eb[1][i]/1e7:null)}}}}}catch(e){}
  const P=d.projection_cr||[],years=P.length===n&&P[0].year&&String(P[0].year).length>=4?P.map(p=>String(p.year)):yearLabels(d.base&&d.base!=='financial year'?new Date(d.base_date+'T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'}).replace('Sept','Sep'):H?H.labels[H.labels.length-1]:'FY0',n);
  const SC={Bear:{dm:.9,dg1:-.04,dw:.01,dgT:-.01},Base:{dm:1,dg1:0,dw:0,dgT:0},Bull:{dm:1.1,dg1:.04,dw:-.01,dgT:.005}};
  const spec={key:s+':dcf',title:'DCF (FCFF, '+n+'-year)',price,years,hist:H,
    sub:'Base follows the company\'s own growth path from the saved model: first-year growth '+T.fmt(b0.g1*100,1)+'% held for '+m.hold_years+' years, then fading to terminal growth. Bear and bull shift growth by ∓4 points, margin by ∓10% and WACC by ±1 point.',
    notes:'Reinvestment = revenue added ÷ sales-to-capital ('+T.fmt(m.s2c,2)+'). After the last year the margin and terminal growth continue forever.',
    rows:[{k:'g',l:'Revenue growth %'},{k:'m',l:'EBIT margin %'}],
    scal:[{k:'w',l:'WACC',step:.25,d:2},{k:'gt',l:'Terminal growth',step:.1,d:1}],
    defaults:nm=>{const x=SC[nm];return {vals:{g:T.growthPath(b0.g1+x.dg1,gT0+x.dgT,n,m.hold_years).map(v=>v*100),m:Array(n).fill(m.margin*x.dm*100)},scal:{w:(b0.wacc+x.dw)*100,gt:(gT0+x.dgT)*100}}},
    calc:(v,c)=>{const r=T.recompute(d,{rf,erp,gT:c.gt/100,waccOverride:c.w/100,path:{g:v.g.map(x=>x/100),m:v.m.map(x=>x/100)}});if(!r)return {fair:null,out:[],extra:[],note:'WACC must be above terminal growth.'};
      const f=k=>r.rows.map(x=>x[k]);
      return {fair:r.perShare,extra:[['Terminal value share',T.fmt(r.tvShare*100,0)+'%']],out:[{l:'Revenue ₹cr',hk:'rev',v:f('rev'),d:0},{l:'EBIT ₹cr',hk:'ebit',v:f('ebit'),d:0},{l:'NOPAT ₹cr',v:f('nopat'),d:0},{l:'Reinvestment ₹cr',v:f('reinv'),d:0},{l:'Free cash flow ₹cr',v:f('fcff'),d:0},{l:'Present value ₹cr',v:f('pv'),d:0}]}}};
  scenarioModel(sel,spec);
}
function scenarioFin(sel,f,price){
  const body=$(sel);if(!body||!f||!f.model)return;
  const m=f.model,rf=A.rf/100,erp=A.erp/100,gT0=A.g/100,n=10,roe0=m.roe_pct/100;
  const cagr=f.bv_cagr_pct!=null?f.bv_cagr_pct/100:0.12,g1=Math.min(0.18,Math.max(gT0,cagr));
  const base=T.finModel(f,{rf,erp,g:gT0});if(!base)return;
  const fy=f.fy||[],H=fy.length?{labels:fy.slice(-3).map(x=>String(x.year)),rows:{roe:fy.slice(-3).map(x=>x.roe)}}:null;
  const years=yearLabels(H?H.labels[H.labels.length-1]:'FY0',n);
  const SC={Bear:{dr:-.02,dg:-.02,dgT:-.01,dke:.01},Base:{dr:0,dg:0,dgT:0,dke:0},Bull:{dr:.02,dg:.02,dgT:.005,dke:-.005}};
  const spec={key:f.symbol+':fin',title:'Justified P/B, year by year',price,years,hist:H,
    sub:'Base keeps the latest ROE ('+T.fmt(roe0*100,1)+'%) and grows book value at its past rate ('+T.fmt(g1*100,1)+'%) for 5 years, then fades to terminal growth. This differs from the headline model above, which assumes terminal growth from year 1. Bear and bull move ROE and growth by ∓2 points.',
    notes:'Profit = ROE × opening book value; cash to shareholders = profit − growth in book value. After the last year, terminal P/B = (ROE − g) ÷ (Ke − g).',
    rows:[{k:'roe',l:'ROE %'},{k:'g',l:'Book value growth %'}],
    scal:[{k:'ke',l:'Cost of equity',step:.25,d:2},{k:'gt',l:'Terminal growth',step:.1,d:1}],
    defaults:nm=>{const x=SC[nm],gt=gT0+x.dgT,hi=Math.min(Math.max(gt,g1+x.dg),Math.max(roe0+x.dr,gt));
      return {vals:{roe:Array(n).fill((roe0+x.dr)*100),g:Array.from({length:n},(_,i)=>(i<5?hi:hi+(gt-hi)*(i-4)/(n-5))*100)},scal:{ke:(base.ke+x.dke)*100,gt:gt*100}}},
    calc:(v,c)=>{const r=T.finPath(f,{rf,erp,g:c.gt/100,ke:c.ke/100},{roe:v.roe.map(x=>x/100),g:v.g.map(x=>x/100)});if(!r)return {fair:null,out:[],extra:[],note:'Cost of equity must be above terminal growth.'};
      const k=x=>r.rows.map(y=>y[x]);
      return {fair:r.fair,extra:[['Fair P/B (year 10)',T.fmt(r.pbT,2)+'x']],out:[{l:'Book value / share ₹',v:k('bv'),d:0},{l:'EPS ₹',v:k('eps'),d:1},{l:'Cash to shareholders ₹',v:k('fcfe'),d:1},{l:'Present value ₹',v:k('pv'),d:1}]}}};
  scenarioModel(sel,spec);
}

// ---------- Shareholding tab ----------
async function shareholdingTab(s){
  const box=$('#shbody');if(!box)return;
  let st=null,sh=null;try{st=await get(`data/statements/${s}.json`,'json')}catch(e){}
  try{sh=await get(`data/shareholding/${s}.json`,'json')}catch(e){}
  window._HLD=await loadHolders(s);
  let tiles='';
  if(sh&&sh.quarters&&sh.quarters.length){
    const q=qeOnly(sh.quarters),L=q[q.length-1],P1=q.length>1?q[q.length-2]:null,P4=q.length>4?q[q.length-5]:null;
    const G=[['promoter','Promoters'],['fii','FII / FPI'],['dii','DII'],['public','Public']].filter(([k])=>L[k]!=null);
    const dl=(v,p)=>v!=null&&p!=null?v-p:null,fd=d=>d==null?'–':`<span class="${d>0.004?'pos':d<-0.004?'neg':''}">${d>0?'+':''}${T.fmt(d,2)} pp</span>`;
    tiles=`<div class="card"><h3>Latest holding<span class="mut" style="font-weight:400;font-size:12px">${esc(L.label||L.date)} · change against the previous quarter and a year earlier</span></h3>
     <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${G.map(([k,n])=>`<div class="tile"><div class="k">${n}</div><div class="tv">${T.fmt(L[k],2)}%</div><div class="mut" style="font-size:12px;margin-top:4px">Quarter ${fd(dl(L[k],P1&&P1[k]))}<br>Year ${fd(dl(L[k],P4&&P4[k]))}</div></div>`).join('')}</div></div>`;
  }
  const paint=()=>{box.innerHTML=tiles+shareholdingHtml(st,sh);bindHolders(box)};window._shRedraw=paint;paint();
}
// ---------- Compare tab ----------
const CMP={};
const CMP_ROWS=[['Price ₹','px',v=>T.fmt(v,1),null],['Market cap ₹cr','mc',v=>T.fmt(v,0),null],['P/E','pe',v=>T.fmt(v,1)+'x','lo'],['P/B','pb',v=>T.fmt(v,2)+'x','lo'],['EV/EBITDA','ev',v=>T.fmt(v,1)+'x','lo'],['ROE %','roe',v=>T.fmt(v,1),'hi'],['ROCE %','roce',v=>T.fmt(v,1),'hi'],['Net margin %','nm',v=>T.fmt(v,1),'hi'],['Debt / equity','de',v=>T.fmt(v,2),'lo'],['Revenue growth %','rg',v=>T.fmt(v,1),'hi'],['Profit growth %','ng',v=>T.fmt(v,1),'hi'],['1M return %','r1m',v=>T.fmt(v,1),'hi'],['1Y return %','r1y',v=>T.fmt(v,1),'hi'],['Relative strength 3M (vs Nifty 500)','rs3',v=>(v>0?'+':'')+T.fmt(v,1),'hi'],['Relative strength 1Y','rs1',v=>(v>0?'+':'')+T.fmt(v,1),'hi'],['Above 200-DMA','a200',v=>v?'Yes':'No',null]];
async function compareTab(s){
  const box=$('#cmpbody');if(!box)return;
  const [P,RS]=await Promise.all([get('data/peers.json','json'),get('data/rs.json','json').catch(()=>null)]);
  if(!P||!P.stocks){box.innerHTML='<div class="card"><p class="mut">Peer data is not available yet.</p></div>';return}
  const by={};P.stocks.forEach(x=>by[x.s]=Object.assign({},x));
  if(RS&&RS.stocks){const b0=RS.base===100?100:0,wi=(RS.windows?Object.keys(RS.windows):['1w','3m','6m','1y']).map(k=>k.toLowerCase());const i3=Math.max(0,wi.indexOf('3m')),i1=Math.max(0,wi.indexOf('1y'));
    RS.stocks.forEach(r=>{if(by[r.s]){by[r.s].rs3=r.v[i3]!=null?r.v[i3]-b0:null;by[r.s].rs1=r.v[i1]!=null?r.v[i1]-b0:null}})}
  const me=by[s];if(!me){box.innerHTML='<div class="card"><p class="mut">This stock is not in the comparison data.</p></div>';return}
  const st=CMP[s]||(CMP[s]={o:P.stocks.filter(x=>x.ind===me.ind&&x.s!==s).sort((a,b)=>(b.mc||0)-(a.mc||0)).slice(0,3).map(x=>x.s),tf:12});
  const COL=[BRC(),'#2f6fdb','#e9a23b','#c2410c','#7c3aed'];
  const px={};
  const [IXc,ETc]=await Promise.all([get('data/mf/index.json','json').catch(()=>null),get('data/mf/etf.json','json').catch(()=>null)]);
  const E0c=Date.UTC(2000,0,1),dd=d=>new Date(E0c+d*864e5).toISOString().slice(0,10);
  ((ETc&&ETc.rows)||[]).forEach(r=>{by['E:'+r.s]={s:'E:'+r.s,n:r.n,ind:'ETF · '+(r.g||''),px:r.px,r1m:r.r1m,r1y:r.r1y,lab:r.s,h:'#/etf/'+r.s}});
  ((IXc&&IXc.rows)||[]).filter(r=>r.p==='D'&&!r.x).forEach(r=>{const nm=r.n.replace(/\s*-\s*(Direct|Regular) Plan.*$/i,'').replace(/\s*-\s*Growth.*$/i,'');by['M:'+r.c]={s:'M:'+r.c,n:nm,ind:'Mutual fund · '+(r.k||'').replace(/^.*? - /,''),px:r.nav,r1y:r.y1,lab:nm.slice(0,24),h:'#/mf/'+r.c}});
  const lab=x=>(by[x]&&by[x].lab)||x,href=x=>(by[x]&&by[x].h)||'#/stock/'+x;
  const load=async syms=>{await Promise.all(syms.filter(x=>!px[x]).map(async x=>{try{
    if(x.startsWith('E:')){const j=await get(`data/mf/etf/${encodeURIComponent(x.slice(2))}.json`,'json');px[x]=j&&j.d?j.d.map((d,i)=>[dd(d),+j.c[i]]).filter(r=>isFinite(r[1])):[]}
    else if(x.startsWith('M:')){const c=x.slice(2),r=IXc&&IXc.rows.find(y=>y.c===c),cf=r&&IXc.cats.find(k=>k.k===r.k),CF=cf&&await get(`data/mf/${cf.f}.json`,'json'),S=CF&&CF.s.find(y=>y.c===c);px[x]=S?S.d.map((d,i)=>[dd(d),+S.v[i]]).filter(r=>isFinite(r[1])):[]}
    else{const t=await get(`data/prices/${x}.csv`);px[x]=t?T.parseCSV(t).map(r=>[r.Date,+r.Close]).filter(r=>isFinite(r[1])):[]}}catch(e){px[x]=[]}}))};
  const draw=async()=>{
    const syms=[s].concat(st.o);await load(syms);
    // chart: rebase to 100 at the first date every stock has
    let CH=null;const cs=syms.filter(x=>(px[x]||[]).length>20),ser=cs.map(x=>px[x]);let chart='';
    if(cs.length>1&&cs.includes(s)){
      const d0=ser.map(a=>a[0][0]).sort().pop(),dates=ser[cs.indexOf(s)].map(r=>r[0]).filter(d=>d>=d0);
      const al=ser.map(a=>{let k=0,last=null;return dates.map(d=>{while(k<a.length&&a[k][0]<=d){last=a[k][1];k++}return [d,last]})});
      const n=dates.length-Math.max(0,cutAt(dates,st.tf).i-1),cut=al.map(a=>a.slice(a.length-n));
      const lines=cut.map(a=>a.map(r=>r[1]/a[0][1]*100)),all=[].concat(...lines),lo=Math.min(...all),hi=Math.max(...all),W=900,H=280,pl=44,pr=10,pt=10,pb=22;
      const X=i=>pl+(W-pl-pr)*i/(n-1),Y=v=>pt+(H-pt-pb)*(1-(v-lo)/((hi-lo)||1));
      const ticks=[lo,(lo+hi)/2,hi].map(v=>`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--b)"/><text x="${pl-6}" y="${Y(v)+4}" text-anchor="end" font-size="11" fill="var(--m)">${T.fmt(v,0)}</text>`).join('');
      const base=`<line x1="${pl}" x2="${W-pr}" y1="${Y(100)}" y2="${Y(100)}" stroke="var(--m)" stroke-dasharray="3 3" opacity=".6"/>`;
      chart=`<div class="card"><h3>Price, rebased to 100<span class="mut" style="font-weight:400;font-size:12px">same starting date for all · ${cut[0][0][0]} to ${cut[0][n-1][0]}</span><span class="seg" id="cmptf" style="margin-left:auto">${[['6M',6],['1Y',12],['3Y',36],['5Y',60]].map(([l,v])=>`<button data-v="${v}" class="${st.tf===v?'on':''}">${l}</button>`).join('')}</span></h3>
       <div class="shleg">${cs.map((x,i)=>`<span><b style="background:${COL[syms.indexOf(x)]}"></b>${esc(lab(x))} <span class="${cls(lines[i][n-1]-100)}">${(lines[i][n-1]-100>=0?'+':'')+T.fmt(lines[i][n-1]-100,1)}%</span></span>`).join('')}</div>
       <div style="position:relative" id="cmpwrap"><div id="cmptip" hidden style="position:absolute;pointer-events:none;background:var(--p);border:1px solid var(--b);border-radius:8px;padding:8px 10px;font-size:12px;box-shadow:0 6px 18px rgba(16,24,40,.18);z-index:5;white-space:nowrap"></div>
       <svg id="cmpsvg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block"><line id="cmpvl" y1="${pt}" y2="${H-pb}" stroke="var(--m)" opacity=".5" display="none"/>${ticks}${base}${lines.map((l,i)=>`<polyline fill="none" stroke="${COL[syms.indexOf(cs[i])]}" stroke-width="${cs[i]===s?2.4:1.6}" points="${l.map((v,j)=>X(j).toFixed(1)+','+Y(v).toFixed(1)).join(' ')}"/>`).join('')}</svg></div></div>`;
      CH={cs,cut,lines,n,W,pl,pr};
    }
    const best=r=>{if(!r[3])return null;const v=syms.map(x=>by[x]&&by[x][r[1]]).map((x,i)=>x==null||!isFinite(x)||(r[3]==='lo'&&x<=0)?null:x);const ok=v.filter(x=>x!=null);if(ok.length<2)return null;const t=r[3]==='hi'?Math.max(...ok):Math.min(...ok);return v.indexOf(t)};
    const tbl=`<div class="card"><h3>Side by side<span class="mut" style="font-weight:400;font-size:12px">best value in each row is shaded · for P/E, P/B, EV/EBITDA and debt, lower counts as better, but compare like with like</span></h3><div class="scroll"><table class="peer cmpt"><thead><tr><th></th>${syms.map((x,i)=>`<th class="num"><span class="cd" style="background:${COL[i]}"></span><a href="${esc(href(x))}">${esc(lab(x))}</a>${i?` <button class="cx" data-x="${esc(x)}" title="Remove">×</button>`:''}<div class="mut" style="font-weight:400;font-size:11px">${esc((by[x]&&by[x].n||'').slice(0,22))}</div></th>`).join('')}</tr></thead><tbody>
      <tr><td class="l mut">Industry</td>${syms.map(x=>`<td class="num mut" style="font-size:12px">${esc(by[x]&&by[x].ind||'–')}</td>`).join('')}</tr>
      ${CMP_ROWS.map(r=>{const b=best(r);return `<tr><td class="l">${r[0]}</td>${syms.map((x,i)=>{const v=by[x]&&by[x][r[1]];return `<td class="num ${b===i?'cbest':''}">${v==null||(typeof v==='number'&&!isFinite(v))?'–':r[2](v)}</td>`}).join('')}</tr>`}).join('')}</tbody></table></div></div>`;
    box.innerHTML=`<div class="card" style="position:relative;z-index:30;overflow:visible"><h3>Compare with<span class="mut" style="font-weight:400;font-size:12px">up to 4 others: stocks, ETFs or mutual funds · ${esc(me.ind||'')} peers are pre-selected</span></h3>
      <div class="bar" style="margin:0"><span style="position:relative;display:inline-block"><input id="cmpadd" autocomplete="off" placeholder="Type a name or symbol, e.g. TCS, NIFTYBEES, Parag Parikh" style="width:340px;max-width:100%"><div class="sgl" id="cmpsg" hidden style="max-height:320px;overflow-y:auto;background:var(--p);z-index:50;min-width:420px"></div></span><button id="cmpgo"${st.o.length>=4?' disabled':''}>Add</button><button id="cmpreset">Reset to peers</button></div></div>${chart}${tbl}`;
    const addK=v=>{if(by[v]&&!syms.includes(v)&&st.o.length<4){st.o.push(v);draw()}};
    const inp=$('#cmpadd'),sg=$('#cmpsg');let hits=[],cur=-1;
    const find=()=>{const q=inp.value.trim().toLowerCase();if(!q){hits=[];sg.hidden=true;return}const tk=q.split(/\s+/);
      const sc=x=>{const a=(x.lab||x.s).toLowerCase(),n=(x.n||'').toLowerCase();return a===q?0:a.startsWith(q)?1:n.startsWith(q)?2:tk.every(t=>(a+' '+n).includes(t))?3:9};
      hits=Object.values(by).filter(x=>!syms.includes(x.s)).map(x=>[sc(x),x]).filter(a=>a[0]<9).sort((a,b)=>a[0]-b[0]||((b[1].mc||0)-(a[1].mc||0))).slice(0,8).map(a=>a[1]);cur=hits.length?0:-1;paint()};
    const paint=()=>{sg.innerHTML=hits.map((x,i)=>`<div class="sgi${i===cur?' on':''}" data-k="${esc(x.s)}"><b>${esc(x.lab||x.s)}</b><span>${esc((x.s.startsWith('E:')?'ETF · ':x.s.startsWith('M:')?'Fund · ':'')+(x.n||''))}</span></div>`).join('');sg.hidden=!hits.length};
    inp.oninput=find;
    inp.onkeydown=e=>{if(e.key==='ArrowDown'){cur=Math.min(hits.length-1,cur+1);paint();e.preventDefault()}else if(e.key==='ArrowUp'){cur=Math.max(0,cur-1);paint();e.preventDefault()}else if(e.key==='Enter'){e.preventDefault();if(hits[cur])addK(hits[cur].s);else addK(inp.value.trim().toUpperCase())}else if(e.key==='Escape')sg.hidden=true};
    sg.onmousedown=e=>{const t=e.target.closest('.sgi');if(t){e.preventDefault();addK(t.dataset.k)}};
    inp.onblur=()=>setTimeout(()=>sg.hidden=true,200);
    $('#cmpgo').onclick=()=>{if(hits[cur])addK(hits[cur].s);else addK(inp.value.trim().toUpperCase())};
    const svg=$('#cmpsvg');
    if(svg&&CH){const tip=$('#cmptip'),vl=$('#cmpvl'),{cs:C,cut:CU,lines:LN,n:N,W:WW,pl:PL,pr:PR}=CH;
      svg.onmousemove=e=>{const b=svg.getBoundingClientRect(),vx=(e.clientX-b.left)/b.width*WW,j=Math.max(0,Math.min(N-1,Math.round((vx-PL)/(WW-PL-PR)*(N-1)))),xx=PL+(WW-PL-PR)*j/(N-1);
        vl.setAttribute('x1',xx);vl.setAttribute('x2',xx);vl.setAttribute('display','');
        tip.innerHTML=`<b>${CU[0][j][0]}</b>`+C.map((x,i)=>[x,i]).sort((a,b)=>LN[b[1]][j]-LN[a[1]][j]).map(([x,i])=>`<div><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${COL[syms.indexOf(x)]};margin-right:6px"></span>${esc(lab(x))}: <b>${T.fmt(LN[i][j],1)}</b> <span class="mut">(₹${T.fmt(CU[i][j][1],2)})</span></div>`).join('');tip.hidden=false;
        const px0=xx/WW*b.width,tw=tip.offsetWidth;tip.style.left=(px0+14+tw>b.width?px0-tw-14:px0+14)+'px';tip.style.top='8px'};
      svg.onmouseleave=()=>{tip.hidden=true;vl.setAttribute('display','none')}}
    $('#cmpreset').onclick=()=>{st.o=P.stocks.filter(x=>x.ind===me.ind&&x.s!==s).sort((a,b)=>(b.mc||0)-(a.mc||0)).slice(0,3).map(x=>x.s);draw()};
    box.querySelectorAll('.cx').forEach(b=>b.onclick=()=>{st.o=st.o.filter(x=>x!==b.dataset.x);draw()});
    box.querySelectorAll('#cmptf button').forEach(b=>b.onclick=()=>{st.tf=+b.dataset.v;draw()});
  };
  draw();
}
const VAL_MODELS={
 mult:{label:'Price multiples',what:'Values the stock by applying a fair multiple to earnings, book value or sales, using the stock\'s own history and its peers.',best:'Almost every listed company; the quickest cross-check.',inputs:['P/E, P/B, P/S and EV/EBITDA now vs own 5-year range','Peer median multiples (same industry)','Target multiple x forward EPS / BVPS / sales per share','Implied price range: low, median, high']},
 ev:{label:'EV multiples',what:'Applies an enterprise-value multiple (EV/EBITDA, EV/Sales, EV/FCF), then bridges to equity by subtracting net debt.',best:'Non-financial companies with different debt levels, or where earnings are volatile.',inputs:['EV/EBITDA, EV/Sales and EV/FCF vs history and peers','Net debt, minority interest and investments bridge','Implied equity value per share']},
 ddm:{label:'DDM',what:'Dividend discount model: present value of expected dividends, usually Gordon growth or a two-stage version.',best:'Steady dividend payers such as banks, utilities, FMCG, REITs and PSUs. Not usable where dividends are zero or irregular.',inputs:['Dividend per share (last 4 years) and payout ratio','Growth stage 1 and long-term growth','Cost of equity from CAPM (uses your Assumptions)']},
 asset:{label:'Asset based',what:'Values the business at what its assets are worth: adjusted book value, tangible book, replacement cost or liquidation value, minus liabilities.',best:'Banks and NBFCs (tangible book), holding companies, real estate, asset-heavy and loss-making businesses.',inputs:['Book value and tangible book value per share','Adjustments for investments at market value, revalued land and intangibles','Net asset value per share, with a discount or premium to NAV']},
 ri:{label:'Residual income',what:'Book value today plus the present value of profits earned above the cost of equity (excess returns, also called EVA or economic profit).',best:'Financials and any business where book value is meaningful and dividends are not a clean signal.',inputs:['Book value per share and forecast ROE','Cost of equity (uses your Assumptions)','Fade of excess returns over time']},
 epv:{label:'Earnings power',what:'Earnings power value: normalised, no-growth after-tax earnings divided by the cost of capital. A conservative floor that shows what the business is worth without growth.',best:'Mature, steady non-financial companies; useful next to a growth DCF.',inputs:['Normalised EBIT margin over a full cycle','Tax rate and maintenance capex','WACC (uses your Assumptions)']},
 sotp:{label:'Sum of the parts',what:'Values each business segment separately with its own method, adds them up, then adjusts for holding-company discount and net debt.',best:'Conglomerates and groups with listed subsidiaries or very different divisions.',inputs:['Segment revenue and profit','Multiple or method for each segment','Market value of listed holdings, and holding-company discount']},
 graham:{label:'Graham value',what:'Benjamin Graham\'s quick formulas: the Graham number and the growth formula (EPS x (8.5 + 2g)) as a margin-of-safety screen.',best:'Profitable, stable companies; a sanity check, not a full valuation.',inputs:['EPS, book value per share','Expected growth rate','Margin of safety vs current price']},
 embv:{label:'Embedded value',what:'For life insurers: embedded value (net worth plus value of in-force business) and a multiple on value of new business.',best:'Life insurance companies.',inputs:['Embedded value and value of new business (VNB) from company disclosures','VNB margin and growth','Target P/EV multiple']},
 ff:{label:'Summary',what:'A football-field chart that lines up the fair-value range from every model above against the current price.',best:'The final view once the models are calculated.',inputs:['Low and high value from each model','Current price marker','Average and median of the models']}
};
async function valTabs(s,dcf,fin,rl,price,met,u,prices){
  const RS=await researchOf(s);
  const fnc=(met&&met.type==='financial')||!!fin,ins=(/life/i.test((u&&u.industry)||(met&&met.industry)||'')||/\blife\b/i.test((u&&u.company)||''))&&!/health|general|reinsur/i.test((u&&u.company)||'');
  window.__ins=ins;let payer=null;
  try{const st=await get(`data/statements/${s}.json`,'json');const cf=st&&st.annual_cashflow;if(cf){const row=cf.rows.find(r=>/dividend/i.test(r[0])&&/paid/i.test(r[0]))||cf.rows.find(r=>/dividend/i.test(r[0]));payer=row?row[1].slice(-3).some(v=>v!=null&&Math.abs(v)>0):false}}catch(e){}
  const ownD=RS&&RS.dcf_10_base!=null;      // our own DCF exists too: name the two apart
  const live=[];if(dcf)live.push(['dcf',ownD?'DCF (site model)':'DCF']);if(fin)live.push(['fin','Justified P/B']);if(rl)live.push(['rl','Realty NAV']);
  live.push(RS?['pev','PE Valuation']:['mult','Price multiples']);if(RS&&VS.sub==='mult')VS.sub='pev';if(!RS&&VS.sub==='pev')VS.sub='mult';if(!fnc)live.push(['ev','EV multiples']);const soon=[];if(payer)live.push(['ddm','DDM']);else soon.push('ddm');live.push(['ri','Residual income'],['asset','Asset based']);if(!fnc)live.push(['epv','Earnings power']);live.push(['graham','Graham value'],['sotp','Sum of the parts']);if(ins)live.push(['embv','Embedded value']);live.push(['ff','Summary']);
  const subs=live.concat(soon.map(k=>[k,VAL_MODELS[k].label,true]));
  if(!VS.sub||!subs.some(x=>x[0]===VS.sub))VS.sub=subs[0][0];
  const ph=k=>{const m=VAL_MODELS[k];
    const use=k==='ddm'?(payer==null?'':payer?'<span class="ok">Usable: this company has paid dividends recently.</span>':'<span class="no">Limited use: no dividends found in the latest statements.</span>'):'';
    return `<div class="card mph"><h3>${esc(m.label)}<span class="soonbadge">calculation coming</span></h3>
     <p>${esc(m.what)}</p>${use?`<p class="use">${use}</p>`:''}
     <div class="mphg"><div><div class="k">Best for</div><div>${esc(m.best)}</div></div><div><div class="k">Planned inputs</div><ul>${m.inputs.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div></div></div>`};
  const draw=()=>{
    const t=$('#vsub'),b=$('#vbody');if(!t||!b)return;
    t.innerHTML=subs.map(x=>`<button data-s="${x[0]}" class="${VS.sub===x[0]?'on':''}${x[2]?' soon':''}">${x[1]}${x[0]==='ddm'&&payer===false?' <small>n/a</small>':''}</button>`).join('');
    t.querySelectorAll('button').forEach(x=>x.onclick=()=>{VS.sub=x.dataset.s;draw()});
    if(VS.sub==='dcf'){b.innerHTML='<div id="dcfbox"></div><div id="scbox"></div>';dcfPanel(dcf,price);scenarioDCF('#scbox',s,dcf,price);
      if(ownD)$('#dcfbox').insertAdjacentHTML('beforebegin',`<p class="mut" style="margin:0 0 12px">This is the <b>site model</b>, worked out the same way for every stock. Our own DCF for this company is ₹${T.fmt(RS.dcf_10_base,0)} a share in our file: <a class="link" id="ownd" href="#/stock/${esc(s)}/notes">Our DCF</a>.</p>`);const od=$('#ownd');if(od)od.onclick=()=>RESEARCH.open('a:DCF')}
    else if(VS.sub==='fin'){b.innerHTML='<div id="finbox"></div><div id="scbox"></div>';finPanel(fin);scenarioFin('#scbox',fin,price)}
    else if(VS.sub==='rl'){b.innerHTML='<div id="rlbox"></div>';realtyPanel(rl)}
    else if(VS.sub==='ddm'){b.innerHTML='<div id="multbox"><div class="skel" style="height:260px"></div></div>';ddmPanel(s,price,dcf,fin)}
    else if(VS.sub==='ff'){b.innerHTML='<div id="ffbox"><div class="skel" style="height:300px"></div></div>';ffPanel(s,price,dcf,fin,rl,fnc,payer,RS,prices)}
    else if(VS.sub==='epv'){b.innerHTML='<div id="multbox"><div class="skel" style="height:260px"></div></div>';epvPanel(s,price,dcf,fin)}
    else if(VS.sub==='sotp'){b.innerHTML='<div id="multbox"></div>';sotpPanel(s,price)}
    else if(VS.sub==='embv'){b.innerHTML='<div id="multbox"></div>';embvPanel(s,price)}
    else if(VS.sub==='graham'){b.innerHTML='<div id="multbox"><div class="skel" style="height:260px"></div></div>';grahamPanel(s,price)}
    else if(VS.sub==='ri'){b.innerHTML='<div id="multbox"><div class="skel" style="height:260px"></div></div>';riPanel(s,price,dcf,fin)}
    else if(VS.sub==='asset'){b.innerHTML='<div id="multbox"><div class="skel" style="height:260px"></div></div>';assetPanel(s,price)}
    else if(VS.sub==='ev'){b.innerHTML='<div id="multbox"><div class="skel" style="height:260px"></div></div>';evPanel(s,price)}
    else if(VS.sub==='pev'){b.innerHTML='<div id="pevbox"><div class="skel" style="height:260px"></div></div>';RESEARCH.val($('#pevbox'),RS,{s,price,prices,met,mult:()=>multPanel(s,price)})}
    else if(VS.sub==='mult'){b.innerHTML='<div id="multbox"><div class="skel" style="height:260px"></div></div>';multPanel(s,price)}
    else b.innerHTML=ph(VS.sub);
  };
  const assbar=()=>{const d=$('#assbar');if(!d)return;const open=d.open;
    d.innerHTML=`<summary>Default assumptions: risk-free ${T.fmt(A.rf,1)}% · equity risk premium ${T.fmt(A.erp,1)}% · terminal growth (GDP) ${T.fmt(A.g,1)}% <span class="mut">· edit</span></summary>
     <div class="ab"><label>Risk-free % <input id="a-rf" type="number" step="0.1" value="${A.rf}"></label><label>Equity risk premium % <input id="a-erp" type="number" step="0.1" value="${A.erp}"></label><label>Terminal growth % <input id="a-g" type="number" step="0.1" value="${A.g}"></label><button id="a-reset">Reset (${DEF.rf} / ${DEF.erp} / ${DEF.g})</button>
     <p class="mut" style="font-size:12px;margin:8px 0 0;flex-basis:100%">These starting values apply to every stock and model and are saved in this browser. The boxes inside each model change only that model for the stock you are viewing.</p></div>`;
    d.open=open;
    ['rf','erp','g'].forEach(k=>$('#a-'+k).onchange=e=>{const v=parseFloat(e.target.value);if(isFinite(v)){A[k]=v;saveA();assbar();draw()}});
    $('#a-reset').onclick=()=>{A=Object.assign({},DEF);saveA();assbar();draw()};
  };
  assbar();
  draw();
}

// ---------- price multiples model ----------
function pctile(a,p){a=a.filter(v=>v!=null&&isFinite(v)).sort((x,y)=>x-y);if(!a.length)return null;const i=(a.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return a[lo]+(a[hi]-a[lo])*(i-lo)}
const MS={set:'all'};
// ---------- editable model inputs ----------
let SUMBOX=null,REGV={};
const OV={};
const ovs=(m,s)=>OV[m+':'+s]||(OV[m+':'+s]={});
const ed=(o,k,val,step,dp)=>`<input class="ed${o[k]!=null?' chg':''}" data-k="${k}" type="number" step="${step||'any'}" value="${val==null||!isFinite(val)?'':(+val).toFixed(dp==null?2:dp)}">`;
const edBar=o=>`<p class="mut" style="font-size:12px;margin:8px 0 0">Values in boxes are editable; the model updates as you change them. ${Object.keys(o).length?'<button class="ed-reset">Reset to model values</button>':'Edited values turn blue.'}</p>`;
const edBind=(box,o,redo)=>{box.querySelectorAll('input.ed').forEach(i=>i.onchange=e=>{const v=parseFloat(e.target.value);if(isFinite(v))o[i.dataset.k]=v;else delete o[i.dataset.k];redo()});const r=box.querySelector('.ed-reset');if(r)r.onclick=()=>{for(const k in o)delete o[k];redo()}};

async function multPanel(s,price){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  if(!me){box.innerHTML='<div class="card"><p class="mut">Peer data not built yet. Run the Evening update once.</p></div>';return}
  const ok=v=>v!=null&&isFinite(v)&&v>0;
  const LV=[['ind','Industry'],['sec','Sector'],['macro','NSE group']];
  let lv=null,peers=[];
  for(const [k] of LV){const g=P.stocks.filter(x=>x[k]&&x[k]===me[k]&&x.s!==s&&(ok(x.pe)||ok(x.pb)));if(g.filter(x=>ok(x.pe)).length>=6||g.filter(x=>ok(x.pb)).length>=6){lv=k;peers=g;break}}
  if(!lv){box.innerHTML='<div class="card"><h3>Price multiples</h3><p class="mut">Too few comparable peers (need at least 6 with positive multiples) to value this stock on multiples.</p></div>';return}
  const allPeers=peers;
  if(MS.set==='size'&&ok(me.mc)){peers=allPeers.filter(x=>ok(x.mc)).sort((a,b)=>Math.abs(Math.log(a.mc/me.mc))-Math.abs(Math.log(b.mc/me.mc))).slice(0,10)}
  const lvName=LV.find(x=>x[0]===lv)[1],gname=me[lv];
  const M=[['pe','P/E',1],['pb','P/B',2]];
  const o=ovs('mult',s);
  const rows=M.map(([k,l,d])=>{const vals=peers.map(x=>x[k]).filter(ok);
    const qd=vals.length>=6?[pctile(vals,.25),pctile(vals,.5),pctile(vals,.75)]:null;
    const qa=[0,1,2].map(i=>o[`q${i}_${k}`]!=null?o[`q${i}_${k}`]:(qd?qd[i]:null));
    const q=qa.every(v=>v!=null&&v>0)?qa:null;
    const own=o['own_'+k]!=null?o['own_'+k]:(ok(me[k])?me[k]:null);
    const imp=q&&own>0?q.map(m=>price*m/own):null;
    return {k,l,d,n:vals.length,own,q,qa,imp}});
  const use=rows.filter(r=>r.imp);
  const avg=i=>use.length?use.reduce((a,r)=>a+r.imp[i],0)/use.length:null;
  const bl=[avg(0),avg(1),avg(2)];
  if(use.length)REGV.mult=bl;
  const up=v=>v!=null&&price?(v/price-1)*100:null;
  const fx=(v,d)=>v==null?'–':T.fmt(v,d);
  const card=(cl,name,v)=>`<div class="sc ${cl}"><div class="sn">${name}</div><div class="sv">${v!=null?'₹'+T.fmt(v,0):'–'}</div><div class="su ${cls(up(v))}">${up(v)!=null?(up(v)>=0?'+':'')+T.fmt(up(v),1)+'% vs price':''}</div></div>`;
  box.innerHTML=`<div class="card mph"><h3>Price multiples <span class="mut" style="font-weight:400;font-size:12px">peers: ${esc(gname)} (${esc(lvName)}) · ${peers.length} stocks</span></h3>
    <div class="seg" id="msset" style="margin:0 0 10px"><button data-k="all" class="${MS.set==='all'?'on':''}">All peers (${allPeers.length})</button><button data-k="size" class="${MS.set==='size'?'on':''}">Similar size (10 nearest)</button></div>
    <p class="mut" style="margin-top:0">Applies the peers' 25th percentile, median and 75th percentile multiple to this company's earnings and book value. Low = bear, median = base, high = bull.</p>
    ${use.length?`<div class="scn">${card('sc-bear','Bear (25th pct)',bl[0])}${card('sc-base','Base (median)',bl[1])}${card('sc-bull','Bull (75th pct)',bl[2])}</div>
    <p class="mut" style="font-size:12px;margin:8px 0 0">Average of ${use.map(r=>r.l).join(' and ')} values. Current price ₹${T.fmt(price,2)}.</p>`:'<p class="warn">This company has no positive P/E or P/B, so it cannot be valued on these multiples.</p>'}
    <div style="overflow-x:auto;margin-top:14px"><table class="peer"><thead><tr><th>Multiple</th><th class="num">${esc(s)}</th><th class="num">Peer 25th</th><th class="num">Peer median</th><th class="num">Peer 75th</th><th class="num">Value @ 25th</th><th class="num">@ median</th><th class="num">@ 75th</th><th class="num">Peers used</th></tr></thead><tbody>
    ${rows.map(r=>`<tr><td><b>${r.l}</b></td><td class="num">${ed(o,'own_'+r.k,r.own,0.1,r.d)}x</td>${[0,1,2].map(i=>`<td class="num">${ed(o,`q${i}_${r.k}`,r.qa[i],0.1,r.d)}x</td>`).join('')}${[0,1,2].map(i=>`<td class="num">${r.imp?'₹'+T.fmt(r.imp[i],0):'–'}</td>`).join('')}<td class="num">${r.n}</td></tr>`).join('')}</tbody></table></div>
    ${edBar(o)}
    <p class="mut" style="font-size:12px;margin-top:10px">This is a relative value: it says what the stock would be worth if it traded like its peers, not what it is worth in itself. If the whole group is expensive or cheap, the answer moves with it. Peers with negative or missing multiples are left out.</p></div>`;
  box.querySelectorAll('#msset button').forEach(b=>b.onclick=()=>{MS.set=b.dataset.k;multPanel(s,price)});
  edBind(box,o,()=>multPanel(s,price));
}

// ---------- EV multiples model ----------
async function evPanel(s,price){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  if(!me){box.innerHTML='<div class="card"><p class="mut">Peer data not built yet. Run the Evening update once.</p></div>';return}
  const pos=v=>v!=null&&isFinite(v)&&v>0;
  const evm=x=>pos(x.mc)&&pos(x.ebitda)&&x.nd!=null?(x.mc+x.nd)/x.ebitda:null;
  const mine=evm(me);
  if(!pos(me.ebitda)||me.nd==null||!pos(me.mc)||!pos(price)){box.innerHTML='<div class="card"><h3>EV multiples</h3><p class="mut">This company has no positive EBITDA or no balance sheet data, so an EV/EBITDA value cannot be calculated.</p></div>';return}
  const LV=[['ind','Industry'],['sec','Sector'],['macro','NSE group']];
  let lv=null,peers=[];
  for(const [k] of LV){const g=P.stocks.filter(x=>x[k]&&x[k]===me[k]&&x.s!==s&&x.type!=='financial'&&pos(evm(x)));if(g.length>=6){lv=k;peers=g;break}}
  if(!lv){box.innerHTML='<div class="card"><h3>EV multiples</h3><p class="mut">Too few comparable peers (need at least 6 with positive EBITDA) to value this stock on EV/EBITDA.</p></div>';return}
  const allPeers=peers;
  if(MS.set==='size')peers=allPeers.slice().sort((a,b)=>Math.abs(Math.log(a.mc/me.mc))-Math.abs(Math.log(b.mc/me.mc))).slice(0,10);
  const vals=peers.map(evm).filter(pos);
  const o=ovs('ev',s);
  const qd=vals.length>=6?[pctile(vals,.25),pctile(vals,.5),pctile(vals,.75)]:null;
  const qa=[0,1,2].map(i=>o['q'+i]!=null?o['q'+i]:(qd?qd[i]:null));
  const q=qa.every(v=>v!=null&&v>0)?qa:null;
  const E=o.ebitda!=null?o.ebitda:me.ebitda,N=o.nd!=null?o.nd:me.nd,shares=o.sh!=null?o.sh:me.mc/price;
  const imp=q&&shares>0?q.map(m=>(E*m-N)/shares):null;
  if(imp&&imp[1]>0)REGV.ev=imp;
  const up=v=>v!=null&&price?(v/price-1)*100:null;
  const card=(cl,name,v)=>`<div class="sc ${cl}"><div class="sn">${name}</div><div class="sv">${v!=null&&v>0?'₹'+T.fmt(v,0):'–'}</div><div class="su ${cls(up(v))}">${v!=null&&v>0&&up(v)!=null?(up(v)>=0?'+':'')+T.fmt(up(v),1)+'% vs price':''}</div></div>`;
  const lvName=LV.find(x=>x[0]===lv)[1];
  box.innerHTML=`<div class="card mph"><h3>EV multiples <span class="mut" style="font-weight:400;font-size:12px">peers: ${esc(me[lv])} (${esc(lvName)}) · ${peers.length} stocks</span></h3>
    <div class="seg" id="msset" style="margin:0 0 10px"><button data-k="all" class="${MS.set==='all'?'on':''}">All peers (${allPeers.length})</button><button data-k="size" class="${MS.set==='size'?'on':''}">Similar size (10 nearest)</button></div>
    <p class="mut" style="margin-top:0">Applies the peers' EV/EBITDA (25th percentile, median, 75th percentile) to this company's EBITDA, subtracts net debt and minority interest, and divides by shares. Low = bear, median = base, high = bull.</p>
    ${imp?`<div class="scn">${card('sc-bear','Bear (25th pct)',imp[0])}${card('sc-base','Base (median)',imp[1])}${card('sc-bull','Bull (75th pct)',imp[2])}</div>`:'<p class="warn">Fewer than 6 peers in this set, so percentiles are not shown. Switch to All peers.</p>'}
    <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Item</th><th class="num">Value</th></tr></thead><tbody>
     <tr><td>EBITDA, last four quarters (₹ cr; use a forward estimate if you prefer)</td><td class="num">${ed(o,'ebitda',E,1,0)}</td></tr>
     <tr><td>Net debt + minorities (₹ cr)</td><td class="num">${ed(o,'nd',N,1,0)}</td></tr>
     <tr><td>Shares (crore)</td><td class="num">${ed(o,'sh',shares,0.01,2)}</td></tr>
     <tr><td>Market cap (₹ cr)</td><td class="num">${T.fmt(me.mc,0)}</td></tr>
     <tr><td>${esc(s)} EV/EBITDA</td><td class="num">${mine!=null?T.fmt(mine,1)+'x':'–'}</td></tr>
     <tr><td>Target EV/EBITDA: bear (25th)</td><td class="num">${ed(o,'q0',qa[0],0.1,1)}x</td></tr>
     <tr><td>Target EV/EBITDA: base (median)</td><td class="num">${ed(o,'q1',qa[1],0.1,1)}x</td></tr>
     <tr><td>Target EV/EBITDA: bull (75th)</td><td class="num">${ed(o,'q2',qa[2],0.1,1)}x</td></tr>
     <tr><td>Peers used</td><td class="num">${vals.length}</td></tr></tbody></table></div>
    ${edBar(o)}
    <p class="mut" style="font-size:12px;margin-top:10px">EV = market cap + total debt − cash and short-term investments + minority interest, using the newest balance sheet. EBITDA is the last four quarters, before other income and one-off items, or the last financial year where four recent quarters are not available. Banks and financial companies are excluded. This is a relative value, so it moves with how the peer group is priced.</p></div>`;
  box.querySelectorAll('#msset button').forEach(b=>b.onclick=()=>{MS.set=b.dataset.k;evPanel(s,price)});
  edBind(box,o,()=>evPanel(s,price));
}

// ---------- DDM (dividend discount model) ----------
async function ddmPanel(s,price,dcf,fin){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const st=await get(`data/statements/${s}.json`,'json');
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  const cf=st&&st.annual_cashflow,inc=st&&st.annual_income;
  const row=cf&&(cf.rows.find(r=>/dividend/i.test(r[0])&&/paid/i.test(r[0]))||cf.rows.find(r=>/dividend/i.test(r[0])));
  if(!row||!me||!me.mc||!price){box.innerHTML='<div class="card"><h3>DDM</h3><p class="mut">No dividend history found, so a dividend model cannot be run.</p></div>';return}
  const dates=cf.dates,shares=me.mc/price;  // crore shares
  const hist=row[1].map((v,i)=>({d:dates[i],div:v==null?null:Math.abs(v)/1e7})).filter(x=>x.div!=null).slice(-5);
  const last=hist[hist.length-1];
  if(!last||!(last.div>0)){box.innerHTML='<div class="card"><h3>DDM</h3><p class="mut">No dividend was paid in the latest year, so a dividend model is not meaningful for this stock.</p></div>';return}
  const dps=last.div/shares,yld=dps/price*100;
  const pos=hist.filter(x=>x.div>0);
  let cagr=null;if(pos.length>=3){const n=pos.length-1;cagr=Math.pow(pos[n].div/pos[0].div,1/n)-1}
  const niRow=inc&&(inc.rows.find(r=>/^net income common stockholders$/i.test(r[0]))||inc.rows.find(r=>/^net income$/i.test(r[0])));
  let ni=null;if(niRow){for(let i=niRow[1].length-1;i>=0;i--){if(niRow[1][i]!=null){ni=niRow[1][i]/1e7;break}}}
  const payout=ni&&ni>0?last.div/ni*100:null;
  // cost of equity from the model already used on this stock, else CAPM with the adjusted beta
  let ke=null;
  try{if(dcf){const r=T.recompute(dcf,{rf:A.rf/100,erp:A.erp/100,gT:A.g/100});ke=r&&r.ke}else if(fin){const r=T.finModel(fin,{rf:A.rf/100,erp:A.erp/100,g:A.g/100});ke=r&&r.ke}}catch(e){}
  if(ke==null){const rk=await get(`data/risk/${s}.json`,'json');const beta=rk&&rk.beta&&rk.beta.adjusted!=null?rk.beta.adjusted:1;ke=A.rf/100+beta*A.erp/100}
  const o=ovs('ddm',s);
  const gT0=A.g/100,g10=cagr==null?gT0:Math.min(Math.max(cagr,0),0.12);
  const dpsU=o.dps!=null?o.dps:dps,g1U=o.g1!=null?o.g1/100:g10,gTU=o.gT!=null?o.gT/100:gT0,keU=o.ke!=null?o.ke/100:ke;
  const nU=Math.max(1,Math.min(15,Math.round(o.n!=null?o.n:5))),gsU=(o.gs!=null?o.gs:3)/100,ksU=(o.ks!=null?o.ks:1)/100;
  const run=(g1,k,gT)=>{gT=Math.min(gT,k-0.01);let pv=0,d=dpsU;for(let t=1;t<=nU;t++){d*=1+g1;pv+=d/Math.pow(1+k,t)}const tv=d*(1+gT)/(k-gT);return pv+tv/Math.pow(1+k,nU)};
  const sc=[['sc-bear','Bear',run(Math.max(g1U-gsU,0),keU+ksU,gTU-ksU)],['sc-base','Base',run(g1U,keU,gTU)],['sc-bull','Bull',run(g1U+gsU,keU-ksU,gTU+0.005)]];
  const low=(payout!=null&&payout<35)||yld<2;
  REGV.ddm=Object.assign(sc.map(x=>x[2]),{low});
  const up=v=>price?(v/price-1)*100:null;
  box.innerHTML=`<div class="card mph"><h3>DDM <span class="mut" style="font-weight:400;font-size:12px">two-stage dividend discount model</span></h3>
    <p class="mut" style="margin-top:0">Values the stock as the present value of its dividends: five years of growth, then a steady terminal growth rate. Cost of equity and terminal growth follow your Assumptions settings.</p>
    ${low?`<p class="warn" style="margin:8px 0"><b>Low reliability for this stock.</b> It pays out only ${payout!=null?T.fmt(payout,0)+'% of earnings':'a small part of earnings'} (yield ${T.fmt(yld,1)}%) and reinvests the rest. A dividend model counts only the cash paid out, so it undervalues companies that retain most profit to grow. Banks in particular are better valued on the Justified P/B or Residual income models.</p>`:''}
    <div class="scn">${sc.map(([c,n,v])=>`<div class="sc ${c}"><div class="sn">${n}</div><div class="sv">₹${T.fmt(v,0)}</div><div class="su ${cls(up(v))}">${up(v)>=0?'+':''}${T.fmt(up(v),1)}% vs price</div></div>`).join('')}</div>
    <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Input</th><th class="num">Value</th></tr></thead><tbody>
     <tr><td>Dividends paid, ${esc(last.d.slice(0,4))} (₹ cr)</td><td class="num">${T.fmt(last.div,0)}</td></tr>
     <tr><td>Dividend per share, ₹ (approx.)</td><td class="num">${ed(o,'dps',dpsU,0.1,2)}</td></tr>
     <tr><td>Dividend yield</td><td class="num">${T.fmt(dpsU/price*100,2)}%</td></tr>
     <tr><td>Payout ratio (of net income)</td><td class="num">${payout!=null?T.fmt(payout,0)+'%':'–'}</td></tr>
     <tr><td>Dividend growth, ${pos.length>=3?(pos.length-1)+'-year CAGR':'not enough history'}</td><td class="num">${cagr!=null?T.fmt(cagr*100,1)+'%':'–'}</td></tr>
     <tr><td>Stage 1 growth, % (base)</td><td class="num">${ed(o,'g1',g1U*100,0.5,1)}</td></tr>
     <tr><td>Stage 1 length, years</td><td class="num">${ed(o,'n',nU,1,0)}</td></tr>
     <tr><td>Terminal growth, % (default: your GDP growth setting)</td><td class="num">${ed(o,'gT',gTU*100,0.1,1)}</td></tr>
     <tr><td>Cost of equity, %</td><td class="num">${ed(o,'ke',keU*100,0.25,2)}</td></tr>
     <tr><td>Bear / bull growth spread, points</td><td class="num">${ed(o,'gs',gsU*100,0.5,1)}</td></tr>
     <tr><td>Bear / bull cost of equity spread, points</td><td class="num">${ed(o,'ks',ksU*100,0.25,2)}</td></tr></tbody></table></div>
    ${edBar(o)}
    <p class="mut" style="font-size:12px;margin-top:10px">Dividend per share is total dividends paid divided by today's share count, so it is approximate. One-off or special dividends raise it and can overstate the value. Stage 1 growth is the past dividend growth, kept between 0% and 12%. Terminal growth is your long-run GDP growth assumption. Bear lowers growth by the growth spread, raises cost of equity by the spread and lowers terminal growth by the same spread; Bull does the reverse (terminal growth rises only 0.5 point).</p></div>`;
  edBind(box,o,()=>ddmPanel(s,price,dcf,fin));
}


// ---------- Residual income model ----------
async function riPanel(s,price,dcf,fin){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  const st=await get(`data/statements/${s}.json`,'json');
  let bv=null,roe=null;
  if(fin&&fin.model&&fin.model.bvps){bv=fin.model.bvps;roe=fin.model.roe_pct}
  if(bv==null&&me&&me.pb>0&&price)bv=price/me.pb;
  if(roe==null&&me)roe=me.roe;
  if(!(bv>0)||roe==null||!isFinite(roe)){box.innerHTML='<div class="card"><h3>Residual income</h3><p class="mut">Book value or ROE is not available for this stock, so the model cannot be run.</p></div>';return}
  let ke=null;
  try{if(dcf){const r=T.recompute(dcf,{rf:A.rf/100,erp:A.erp/100,gT:A.g/100});ke=r&&r.ke}else if(fin){const r=T.finModel(fin,{rf:A.rf/100,erp:A.erp/100,g:A.g/100});ke=r&&r.ke}}catch(e){}
  if(ke==null){const rk=await get(`data/risk/${s}.json`,'json');const beta=rk&&rk.beta&&rk.beta.adjusted!=null?rk.beta.adjusted:1;ke=A.rf/100+beta*A.erp/100}
  // payout from the latest year's dividends and net income
  let po=null;
  try{const cf=st&&st.annual_cashflow,inc=st&&st.annual_income;
    const dr=cf&&(cf.rows.find(r=>/dividend/i.test(r[0])&&/paid/i.test(r[0]))||cf.rows.find(r=>/dividend/i.test(r[0])));
    const nr=inc&&(inc.rows.find(r=>/^net income common stockholders$/i.test(r[0]))||inc.rows.find(r=>/^net income$/i.test(r[0])));
    const lastv=r=>{for(let i=r[1].length-1;i>=0;i--)if(r[1][i]!=null)return r[1][i];return null};
    if(dr&&nr){const d=lastv(dr),n=lastv(nr);if(d!=null&&n>0)po=Math.min(0.9,Math.abs(d)/n)}}catch(e){}
  const poDef=po!=null?po*100:30;
  const o=ovs('ri',s);
  const bvU=o.bv!=null?o.bv:bv,roeU=(o.roe!=null?o.roe:roe)/100,keU=o.ke!=null?o.ke/100:ke,poU=Math.min(1,Math.max(0,(o.po!=null?o.po:poDef)/100));
  const nU=Math.max(1,Math.min(20,Math.round(o.n!=null?o.n:10))),gTU=(o.gT!=null?o.gT:A.g)/100,rsU=(o.rs!=null?o.rs:2)/100,ksU=(o.ks!=null?o.ks:1)/100;
  const run=(r0,k,rT)=>{let b=bvU,pv=0;for(let t=1;t<=nU;t++){const r=r0+(rT-r0)*t/nU;pv+=(r-k)*b/Math.pow(1+k,t);b*=1+r*(1-poU)}
    if(rT>k){const g=Math.min(gTU,k-0.01);pv+=((rT-k)*b/(k-g))/Math.pow(1+k,nU)}
    return Math.max(0,bvU+pv)};
  const rTb=o.roeT!=null?o.roeT/100:null;
  const sc=[['sc-bear','Bear',run(roeU-rsU,keU+ksU,rTb!=null?rTb:keU+ksU)],['sc-base','Base',run(roeU,keU,rTb!=null?rTb:keU)],['sc-bull','Bull',run(roeU+rsU,keU-ksU,rTb!=null?rTb:keU-ksU)]];
  REGV.ri=sc.map(x=>x[2]);
  const up=v=>price?(v/price-1)*100:null;
  box.innerHTML=`<div class="card mph"><h3>Residual income <span class="mut" style="font-weight:400;font-size:12px">book value plus the value of excess returns</span></h3>
    <p class="mut" style="margin-top:0">Value = book value per share + present value of profits earned above the cost of equity. ROE fades in a straight line from today's level to the long-term ROE over the forecast years, and book value grows by the profit that is retained.</p>
    <div class="scn">${sc.map(([c,n,v])=>`<div class="sc ${c}"><div class="sn">${n}</div><div class="sv">₹${T.fmt(v,0)}</div><div class="su ${cls(up(v))}">${up(v)>=0?'+':''}${T.fmt(up(v),1)}% vs price</div></div>`).join('')}</div>
    <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Input</th><th class="num">Value</th></tr></thead><tbody>
     <tr><td>Book value per share, ₹</td><td class="num">${ed(o,'bv',bvU,1,1)}</td></tr>
     <tr><td>Current P/B</td><td class="num">${T.fmt(price/bvU,2)}x</td></tr>
     <tr><td>Return on equity today, %</td><td class="num">${ed(o,'roe',roeU*100,0.5,1)}</td></tr>
     <tr><td>Cost of equity, %</td><td class="num">${ed(o,'ke',keU*100,0.25,2)}</td></tr>
     <tr><td>Long-term ROE, % (default: equals cost of equity, so excess returns fade away)</td><td class="num">${ed(o,'roeT',rTb!=null?rTb*100:keU*100,0.5,1)}</td></tr>
     <tr><td>Fade period, years</td><td class="num">${ed(o,'n',nU,1,0)}</td></tr>
     <tr><td>Dividend payout, % of profit${po==null?' (assumed, no data)':''}</td><td class="num">${ed(o,'po',poU*100,5,0)}</td></tr>
     <tr><td>Terminal growth, % (used only if long-term ROE is above cost of equity)</td><td class="num">${ed(o,'gT',gTU*100,0.1,1)}</td></tr>
     <tr><td>Bear / bull ROE spread, points</td><td class="num">${ed(o,'rs',rsU*100,0.5,1)}</td></tr>
     <tr><td>Bear / bull cost of equity spread, points</td><td class="num">${ed(o,'ks',ksU*100,0.25,2)}</td></tr></tbody></table></div>
    ${edBar(o)}
    <p class="mut" style="font-size:12px;margin-top:10px">Best for banks, NBFCs and other companies where book value is meaningful. The default assumes excess returns fade to zero, which is conservative: a business that keeps earning above its cost of equity is worth more, so raise the long-term ROE if you believe in a lasting advantage. ROE and book value come from the latest annual data. Bear lowers ROE and raises cost of equity by the spreads; Bull does the reverse.</p></div>`;
  edBind(box,o,()=>riPanel(s,price,dcf,fin));
}

// ---------- Asset based (net asset value) ----------
async function assetPanel(s,price){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  const st=await get(`data/statements/${s}.json`,'json');
  const bs=st&&st.annual_balance;
  const lastv=r=>{if(!r)return null;for(let i=r[1].length-1;i>=0;i--)if(r[1][i]!=null)return r[1][i];return null};
  const find=(...res)=>{if(!bs)return null;for(const re of res){const r=bs.rows.find(x=>re.test(x[0]));if(r&&lastv(r)!=null)return r}return null};
  const eqR=find(/^stockholders equity$/i,/^common stock equity$/i,/^total equity gross minority interest$/i);
  if(!eqR||!me||!me.mc||!price){box.innerHTML='<div class="card"><h3>Asset based</h3><p class="mut">No balance sheet found for this stock, so a net asset value cannot be calculated.</p></div>';return}
  const cr=v=>v==null?null:v/1e7;
  const eq=cr(lastv(eqR));
  const gwR=find(/^goodwill and other intangible assets$/i);
  let intang=gwR?cr(lastv(gwR)):null;
  if(intang==null){const g=find(/^goodwill$/i),i=find(/other intangible assets/i);intang=(g?cr(lastv(g)):0)+(i?cr(lastv(i)):0)}
  const shares=me.mc/price;
  const o=ovs('asset',s);
  const eqU=o.eq!=null?o.eq:eq,inU=o.int!=null?o.int:intang,rvU=o.rv!=null?o.rv:0,shU=o.sh!=null?o.sh:shares,spU=(o.sp!=null?o.sp:15)/100;
  const nav=(eqU-inU+rvU)/shU;
  const sc=[['sc-bear','Bear',nav*(1-spU)],['sc-base','Base',nav],['sc-bull','Bull',nav*(1+spU)]];
  if(nav>0)REGV.asset=sc.map(x=>x[2]);
  const up=v=>price?(v/price-1)*100:null;
  box.innerHTML=`<div class="card mph"><h3>Asset based <span class="mut" style="font-weight:400;font-size:12px">net asset value per share</span></h3>
    <p class="mut" style="margin-top:0">Value = shareholders' equity − goodwill and intangibles + your revaluation adjustment, divided by shares. It says what the balance sheet is worth, not what the earnings are worth.</p>
    <div class="scn">${sc.map(([c,n,v])=>`<div class="sc ${c}"><div class="sn">${n}</div><div class="sv">${v>0?'₹'+T.fmt(v,0):'–'}</div><div class="su ${cls(up(v))}">${v>0?(up(v)>=0?'+':'')+T.fmt(up(v),1)+'% vs price':''}</div></div>`).join('')}</div>
    <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Input</th><th class="num">Value</th></tr></thead><tbody>
     <tr><td>Shareholders' equity (₹ cr, latest year)</td><td class="num">${ed(o,'eq',eqU,1,0)}</td></tr>
     <tr><td>Goodwill and intangibles (₹ cr)</td><td class="num">${ed(o,'int',inU,1,0)}</td></tr>
     <tr><td>Revaluation adjustment (₹ cr; + if assets such as land or investments are worth more than book, − if less)</td><td class="num">${ed(o,'rv',rvU,1,0)}</td></tr>
     <tr><td>Shares (crore)</td><td class="num">${ed(o,'sh',shU,0.01,2)}</td></tr>
     <tr><td>Net asset value per share, ₹</td><td class="num">${T.fmt(nav,1)}</td></tr>
     <tr><td>Price / net asset value</td><td class="num">${nav>0?T.fmt(price/nav,2)+'x':'–'}</td></tr>
     <tr><td>Bear / bull spread around NAV, %</td><td class="num">${ed(o,'sp',spU*100,1,0)}</td></tr></tbody></table></div>
    ${edBar(o)}
    <p class="mut" style="font-size:12px;margin-top:10px">Most useful for asset-heavy companies, holding companies and as a floor value. It undervalues asset-light businesses whose worth lies in earnings and brands. The bear and bull values simply move NAV down and up by the spread, as they are not forecasts. Book values are as reported, not market values.</p></div>`;
  edBind(box,o,()=>assetPanel(s,price));
}


// ---------- Earnings power value ----------
async function epvPanel(s,price,dcf,fin){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  const st=await get(`data/statements/${s}.json`,'json');
  const inc=st&&st.annual_income;
  const find=(...res)=>{if(!inc)return null;for(const re of res){const r=inc.rows.find(x=>re.test(x[0]));if(r&&r[1].some(v=>v!=null))return r}return null};
  const rv=find(/^total revenue$/i,/^operating revenue$/i),eb=find(/^ebit$/i,/^operating income$/i,/^normalized ebit$/i);
  if(!rv||!eb||!me||!me.mc||!price){box.innerHTML='<div class="card"><h3>Earnings power</h3><p class="mut">Revenue or operating profit is not available for this stock, so the model cannot be run.</p></div>';return}
  const ms=[];rv[1].forEach((v,i)=>{const e=eb[1][i];if(v>0&&e!=null)ms.push(e/v*100)});
  const lastRev=(()=>{for(let i=rv[1].length-1;i>=0;i--)if(rv[1][i]!=null)return rv[1][i]/1e7;return null})();
  if(!ms.length||!(lastRev>0)){box.innerHTML='<div class="card"><h3>Earnings power</h3><p class="mut">Not enough history to estimate a normal margin.</p></div>';return}
  const mAvg=ms.reduce((a,b)=>a+b,0)/ms.length;
  let w=null;try{if(dcf){const r=T.recompute(dcf,{rf:A.rf/100,erp:A.erp/100,gT:A.g/100});w=r&&r.wacc}}catch(e){}
  if(w==null){const rk=await get(`data/risk/${s}.json`,'json');const beta=rk&&rk.beta&&rk.beta.adjusted!=null?rk.beta.adjusted:1;w=A.rf/100+beta*A.erp/100}
  const o=ovs('epv',s);
  const revU=o.rev!=null?o.rev:lastRev,mU=(o.m!=null?o.m:mAvg)/100,txU=(o.tx!=null?o.tx:25)/100,wU=(o.w!=null?o.w:w*100)/100,ndU=o.nd!=null?o.nd:(me.nd!=null?me.nd:0),shU=o.sh!=null?o.sh:me.mc/price;
  const msU=(o.ms!=null?o.ms:2)/100,wsU=(o.ws!=null?o.ws:1)/100;
  const val=(m,wc)=>wc>0.01?(revU*m*(1-txU)/wc-ndU)/shU:null;
  const sc=[['sc-bear','Bear',val(mU-msU,wU+wsU)],['sc-base','Base',val(mU,wU)],['sc-bull','Bull',val(mU+msU,wU-wsU)]];
  if(sc.every(x=>x[2]!=null&&x[2]>0))REGV.epv=sc.map(x=>x[2]);
  const up=v=>v!=null&&price?(v/price-1)*100:null;
  const nopat=revU*mU*(1-txU);
  box.innerHTML=`<div class="card mph"><h3>Earnings power <span class="mut" style="font-weight:400;font-size:12px">no-growth value of today's earning capacity</span></h3>
    <p class="mut" style="margin-top:0">Value = normalised after-tax operating profit ÷ cost of capital, minus net debt, divided by shares. It assumes zero growth, so it shows what the business is worth if it simply keeps earning what it normally earns.</p>
    <div class="scn">${sc.map(([c,n,v])=>`<div class="sc ${c}"><div class="sn">${n}</div><div class="sv">${v!=null&&v>0?'₹'+T.fmt(v,0):'–'}</div><div class="su ${cls(up(v))}">${v!=null&&v>0?(up(v)>=0?'+':'')+T.fmt(up(v),1)+'% vs price':''}</div></div>`).join('')}</div>
    <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Input</th><th class="num">Value</th></tr></thead><tbody>
     <tr><td>Revenue, latest year (₹ cr)</td><td class="num">${ed(o,'rev',revU,1,0)}</td></tr>
     <tr><td>Normal operating (EBIT) margin, % (default: average of ${ms.length} years)</td><td class="num">${ed(o,'m',mU*100,0.5,1)}</td></tr>
     <tr><td>Tax rate, %</td><td class="num">${ed(o,'tx',txU*100,0.5,1)}</td></tr>
     <tr><td>Normalised after-tax operating profit (₹ cr)</td><td class="num">${T.fmt(nopat,0)}</td></tr>
     <tr><td>Cost of capital (WACC), %</td><td class="num">${ed(o,'w',wU*100,0.25,2)}</td></tr>
     <tr><td>Net debt + minorities (₹ cr)</td><td class="num">${ed(o,'nd',ndU,1,0)}</td></tr>
     <tr><td>Shares (crore)</td><td class="num">${ed(o,'sh',shU,0.01,2)}</td></tr>
     <tr><td>Bear / bull margin spread, points</td><td class="num">${ed(o,'ms',msU*100,0.5,1)}</td></tr>
     <tr><td>Bear / bull WACC spread, points</td><td class="num">${ed(o,'ws',wsU*100,0.25,2)}</td></tr></tbody></table></div>
    ${edBar(o)}
    <p class="mut" style="font-size:12px;margin-top:10px">Best for mature, steady businesses. It is conservative for growing companies because it gives no credit for growth, and it treats depreciation as a fair stand-in for maintenance spending. WACC comes from the DCF model when the stock has one. Use it next to the DCF: the gap between the two is the value the market or the DCF puts on growth.</p></div>`;
  edBind(box,o,()=>epvPanel(s,price,dcf,fin));
}

// ---------- Graham value ----------
async function grahamPanel(s,price){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  if(!me||!(price>0)||!(me.pe>0)||!(me.pb>0)){box.innerHTML='<div class="card"><h3>Graham value</h3><p class="mut">Needs positive earnings and book value, which this stock does not have.</p></div>';return}
  const eps0=price/me.pe,bv0=price/me.pb,g0=me.ng!=null?Math.min(15,Math.max(0,me.ng)):5;
  const o=ovs('graham',s);
  const epsU=o.eps!=null?o.eps:eps0,bvU=o.bv!=null?o.bv:bv0,gU=o.g!=null?o.g:g0,yU=o.y!=null?o.y:A.rf+1,mU=o.mult!=null?o.mult:22.5;
  const gn=epsU>0&&bvU>0?Math.sqrt(mU*epsU*bvU):null;
  const gf=epsU>0&&yU>0?epsU*(8.5+2*gU)*4.4/yU:null;
  const vals=[gn,gf].filter(v=>v!=null&&v>0);
  const sc=vals.length?[Math.min(...vals),vals.reduce((a,b)=>a+b,0)/vals.length,Math.max(...vals)]:null;
  if(sc)REGV.graham=sc;
  const up=v=>v!=null&&price?(v/price-1)*100:null;
  box.innerHTML=`<div class="card mph"><h3>Graham value <span class="mut" style="font-weight:400;font-size:12px">two quick formulas from Benjamin Graham</span></h3>
    <p class="mut" style="margin-top:0">Graham number = √(22.5 × EPS × book value per share): the most a defensive investor should pay. Growth formula = EPS × (8.5 + 2 × growth) × 4.4 ÷ bond yield. The range below runs between the two values, with the average as base.</p>
    ${sc?`<div class="scn">${[['sc-bear','Lower of the two',sc[0]],['sc-base','Average',sc[1]],['sc-bull','Higher of the two',sc[2]]].map(([c,n,v])=>`<div class="sc ${c}"><div class="sn">${n}</div><div class="sv">₹${T.fmt(v,0)}</div><div class="su ${cls(up(v))}">${up(v)>=0?'+':''}${T.fmt(up(v),1)}% vs price</div></div>`).join('')}</div>`:'<p class="warn">Needs positive EPS and bond yield.</p>'}
    <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Input</th><th class="num">Value</th></tr></thead><tbody>
     <tr><td>Earnings per share, ₹ (price ÷ P/E)</td><td class="num">${ed(o,'eps',epsU,0.5,2)}</td></tr>
     <tr><td>Book value per share, ₹ (price ÷ P/B)</td><td class="num">${ed(o,'bv',bvU,1,1)}</td></tr>
     <tr><td>Graham multiplier (P/E × P/B ceiling)</td><td class="num">${ed(o,'mult',mU,0.5,1)}</td></tr>
     <tr><td>Expected growth, % a year (default: net income CAGR, kept between 0 and 15)</td><td class="num">${ed(o,'g',gU,0.5,1)}</td></tr>
     <tr><td>Bond yield, % (default: risk-free rate + 1 point)</td><td class="num">${ed(o,'y',yU,0.1,2)}</td></tr>
     <tr><td>Graham number, ₹</td><td class="num">${gn!=null?T.fmt(gn,0):'–'}</td></tr>
     <tr><td>Growth formula value, ₹</td><td class="num">${gf!=null?T.fmt(gf,0):'–'}</td></tr></tbody></table></div>
    ${edBar(o)}
    <p class="mut" style="font-size:12px;margin-top:10px">These are screening rules of thumb from the 1930s to 1960s, not full valuations, and the constants (22.5, 8.5, 4.4) were set for US markets. They suit steady, profitable companies and are least reliable for fast growers and cyclicals. EPS and book value use the latest annual data.</p></div>`;
  edBind(box,o,()=>grahamPanel(s,price));
}

// ---------- saved manual inputs (SOTP, Embedded value) ----------
const LSK=k=>'tl_'+k;
const lsGet=k=>{try{return JSON.parse(localStorage.getItem(LSK(k))||'null')}catch(e){return null}};
const lsSet=(k,v)=>{try{if(v==null)localStorage.removeItem(LSK(k));else localStorage.setItem(LSK(k),JSON.stringify(v))}catch(e){}};
const numIn=(k,val,step,dp,extra)=>`<input class="ed${extra||''}" data-k="${k}" type="number" step="${step||'any'}" value="${val==null||!isFinite(val)?'':(+val).toFixed(dp==null?2:dp)}">`;

// ---------- Sum of the parts ----------
const SOTP_KINDS={ebitda:['EV / EBITDA','EBITDA, ₹ cr',true],pe:['P / E','Net profit, ₹ cr',false],sales:['EV / Sales','Revenue, ₹ cr',true],pb:['P / B','Book value, ₹ cr',false],listed:['Listed stake','Market value of stake, ₹ cr',false],other:['Fixed value','Value, ₹ cr',false]};
async function sotpPanel(s,price){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  if(!me||!(price>0)||!(me.mc>0)){box.innerHTML='<div class="card"><h3>Sum of the parts</h3><p class="mut">Market data for this stock is not available.</p></div>';return}
  let D=lsGet('sotp_'+s);
  if(!D)D={rows:[],nd:me.nd!=null?+me.nd.toFixed(0):0,mi:0,hd:me.type==='financial'?20:15,sh:+(me.mc/price).toFixed(2),sp:20};
  const save=()=>lsSet('sotp_'+s,D);
  const rows=D.rows;
  const val=(r,m)=>{const k=SOTP_KINDS[r.kind]||SOTP_KINDS.ebitda,v=(+r.metric||0)*(r.kind==='listed'||r.kind==='other'?1:(+r.mult||0)*m);return v};
  const calc=m=>{let ev=0,eq=0;rows.forEach(r=>{const v=val(r,m);if(SOTP_KINDS[r.kind||'ebitda'][2])ev+=v;else eq+=v});
    const gross=ev-(+D.nd||0)-(+D.mi||0)+eq,net=gross*(1-(+D.hd||0)/100);return{ev,eq,gross,net,ps:D.sh>0?net/D.sh:null}};
  const spr=(+D.sp||0)/100;
  const res=rows.length?[calc(1-spr),calc(1),calc(1+spr)]:null;
  const sc=res?res.map(x=>x.ps):null;
  if(sc&&sc.every(v=>v!=null&&v>0))REGV.sotp=sc;
  const up=v=>v!=null&&price?(v/price-1)*100:null;
  box.innerHTML=`<div class="card mph"><h3>Sum of the parts <span class="mut" style="font-weight:400;font-size:12px">value each segment on its own, then add up</span></h3>
   <p class="mut" style="margin-top:0">Segment figures are not available from any free data feed, so you enter them from the company's annual report or investor presentation (segment note). Add one row per business, pick how it is valued, and type its profit measure and a fair multiple. Your entries are saved in this browser for ${esc(s)}.</p>
   ${res&&sc[1]>0?`<div class="scn">${[['sc-bear','Bear',sc[0]],['sc-base','Base',sc[1]],['sc-bull','Bull',sc[2]]].map(([c,n,v])=>`<div class="sc ${c}"><div class="sn">${n}</div><div class="sv">${v>0?'₹'+T.fmt(v,0):'–'}</div><div class="su ${cls(up(v))}">${v>0?(up(v)>=0?'+':'')+T.fmt(up(v),1)+'% vs price':''}</div></div>`).join('')}</div>`:`<p class="warn">${rows.length?'The parts add up to zero or less after debt, so no value per share can be shown.':'No segments yet. Press "Add segment" to start.'}</p>`}
   <div style="overflow-x:auto;margin-top:14px"><table class="peer kv sotp"><thead><tr><th>Segment</th><th>Method</th><th class="num">Profit measure, ₹ cr</th><th class="num">Multiple</th><th class="num">Value, ₹ cr</th><th></th></tr></thead><tbody>
   ${rows.map((r,i)=>{const kd=r.kind||'ebitda',fixed=kd==='listed'||kd==='other';return `<tr><td><input class="ed tx" data-r="${i}" data-f="name" type="text" value="${esc(r.name||'')}" placeholder="Segment name"></td>
     <td><select class="ed" data-r="${i}" data-f="kind">${Object.keys(SOTP_KINDS).map(k=>`<option value="${k}"${k===kd?' selected':''}>${SOTP_KINDS[k][0]}</option>`).join('')}</select></td>
     <td class="num"><input class="ed" data-r="${i}" data-f="metric" type="number" step="any" value="${r.metric!=null&&r.metric!==''?r.metric:''}" title="${esc(SOTP_KINDS[kd][1])}" placeholder="${esc(SOTP_KINDS[kd][1])}"></td>
     <td class="num">${fixed?'–':`<input class="ed" data-r="${i}" data-f="mult" type="number" step="0.5" value="${r.mult!=null&&r.mult!==''?r.mult:''}">x`}</td>
     <td class="num">₹${T.fmt(val(r,1),0)}</td><td><button class="rmrow" data-r="${i}" title="Remove">×</button></td></tr>`}).join('')}
   </tbody></table></div>
   <p style="margin:10px 0"><button id="sotp-add" class="ed-reset">+ Add segment</button> ${rows.length?'<button id="sotp-clear" class="ed-reset">Clear all</button>':''}</p>
   <table class="peer kv"><thead><tr><th>Adjustment</th><th class="num">Value</th></tr></thead><tbody>
    <tr><td>Sum of enterprise-value segments, ₹ cr</td><td class="num">${res?T.fmt(res[1].ev,0):'–'}</td></tr>
    <tr><td>Sum of equity-value segments (P/E, P/B, listed stakes, fixed), ₹ cr</td><td class="num">${res?T.fmt(res[1].eq,0):'–'}</td></tr>
    <tr><td>Net debt, ₹ cr (default: latest balance sheet)</td><td class="num">${numIn('nd',D.nd,10,0)}</td></tr>
    <tr><td>Minority interest and other claims, ₹ cr</td><td class="num">${numIn('mi',D.mi,10,0)}</td></tr>
    <tr><td>Holding-company discount, % (applied to the total)</td><td class="num">${numIn('hd',D.hd,5,0)}</td></tr>
    <tr><td>Shares outstanding, crore (price ÷ market cap)</td><td class="num">${numIn('sh',D.sh,0.1,2)}</td></tr>
    <tr><td>Bear / bull spread on multiples, %</td><td class="num">${numIn('sp',D.sp,5,0)}</td></tr></tbody></table>
   <p class="mut" style="font-size:12px;margin-top:10px">Use EV methods for operating businesses, which then bear the net debt. Use "Listed stake" for holdings you can price on the market (your share of the subsidiary's market cap), and apply the holding-company discount, usually 10% to 30%, because such holdings trade below their parts. Bear and bull scale the multiples (not stakes or fixed values) by the spread. Values for the whole company need to include every segment, or the answer will be too low.</p></div>`;
  box.querySelectorAll('[data-f]').forEach(i=>i.onchange=()=>{const r=rows[+i.dataset.r],f=i.dataset.f;r[f]=i.type==='number'?(i.value===''?'':parseFloat(i.value)):i.value;if(f==='kind'&&!r.mult)r.mult=r.kind==='pe'?20:r.kind==='pb'?3:r.kind==='sales'?2:12;save();sotpPanel(s,price)});
  box.querySelectorAll('[data-k]').forEach(i=>i.onchange=()=>{const v=parseFloat(i.value);D[i.dataset.k]=isFinite(v)?v:0;save();sotpPanel(s,price)});
  box.querySelectorAll('.rmrow').forEach(b=>b.onclick=()=>{rows.splice(+b.dataset.r,1);save();sotpPanel(s,price)});
  const ad=$('#sotp-add',box);if(ad)ad.onclick=()=>{rows.push({name:'',kind:'ebitda',metric:'',mult:12});save();sotpPanel(s,price)};
  const cl=$('#sotp-clear',box);if(cl)cl.onclick=()=>{D.rows=[];save();sotpPanel(s,price)};
}

// ---------- Embedded value (life insurers) ----------
async function embvPanel(s,price){
  const box=SUMBOX||$('#multbox');if(!box)return;
  const P=await get('data/peers.json','json');
  const me=P&&P.stocks&&P.stocks.find(x=>x.s===s);
  if(!me||!(price>0)||!(me.mc>0)){box.innerHTML='<div class="card"><h3>Embedded value</h3><p class="mut">Market data for this stock is not available.</p></div>';return}
  const sh0=me.mc/price;
  let D=lsGet('embv_'+s)||{ev:'',vnb:'',vg:15,x:18,pev:'',sh:+sh0.toFixed(2),sp:20,mg:''};
  const save=()=>lsSet('embv_'+s,D);
  const ok=+D.ev>0&&+D.sh>0;
  const spr=(+D.sp||0)/100;
  const apprais=m=>ok?((+D.ev)+(+D.vnb||0)*(+D.x||0)*m)/D.sh:null;
  const pevV=ok&&+D.pev>0?(+D.ev)*(+D.pev)/D.sh:null;
  // base = appraisal value (EV + VNB multiple). bear/bull scale the VNB multiple; if only P/EV is given, use that.
  let sc=null;
  if(ok&&+D.vnb>0)sc=[apprais(1-spr),apprais(1),apprais(1+spr)];
  else if(pevV)sc=[pevV*(1-spr),pevV,pevV*(1+spr)];
  if(sc&&sc.every(v=>v>0))REGV.embv=sc;
  const up=v=>v!=null&&price?(v/price-1)*100:null;
  const curPEV=ok?(me.mc/(+D.ev)):null,fwd=+D.vnb>0?(+D.vnb)*(1+(+D.vg||0)/100):null;
  box.innerHTML=`<div class="card mph"><h3>Embedded value <span class="mut" style="font-weight:400;font-size:12px">for life insurers</span></h3>
   <p class="mut" style="margin-top:0">Value per share = embedded value (EV, the net worth plus the value of the policies already sold) + value of future new business, taken as a multiple of this year's value of new business (VNB). Embedded value and VNB are published by the insurer each quarter or half-year, but are not in any free data feed, so enter the latest figures from the investor presentation. They are saved in this browser for ${esc(s)}.</p>
   ${sc&&sc.every(v=>v>0)?`<div class="scn">${[['sc-bear','Bear',sc[0]],['sc-base','Base',sc[1]],['sc-bull','Bull',sc[2]]].map(([c,n,v])=>`<div class="sc ${c}"><div class="sn">${n}</div><div class="sv">₹${T.fmt(v,0)}</div><div class="su ${cls(up(v))}">${up(v)>=0?'+':''}${T.fmt(up(v),1)}% vs price</div></div>`).join('')}</div>`:'<p class="warn">Enter the embedded value (and VNB, or a target P/EV) below to see a value.</p>'}
   <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Input</th><th class="num">Value</th></tr></thead><tbody>
    <tr><td>Embedded value, ₹ crore (latest reported)</td><td class="num">${numIn('ev',D.ev,100,0)}</td></tr>
    <tr><td>Value of new business (VNB), ₹ crore (last full year)</td><td class="num">${numIn('vnb',D.vnb,10,0)}</td></tr>
    <tr><td>Multiple on VNB, times (typical range 12 to 25)</td><td class="num">${numIn('x',D.x,0.5,1)}</td></tr>
    <tr><td>Target P/EV, times (optional; used when VNB is blank)</td><td class="num">${numIn('pev',D.pev,0.1,2)}</td></tr>
    <tr><td>VNB growth, % a year (information only)</td><td class="num">${numIn('vg',D.vg,1,0)}</td></tr>
    <tr><td>Shares outstanding, crore (market cap ÷ price)</td><td class="num">${numIn('sh',D.sh,0.1,2)}</td></tr>
    <tr><td>Bear / bull spread on the VNB multiple, %</td><td class="num">${numIn('sp',D.sp,5,0)}</td></tr>
    <tr><td>Market cap, ₹ crore</td><td class="num">${T.fmt(me.mc,0)}</td></tr>
    <tr><td>Current P/EV</td><td class="num">${curPEV?T.fmt(curPEV,2)+'x':'–'}</td></tr>
    <tr><td>Embedded value per share, ₹</td><td class="num">${ok?T.fmt((+D.ev)/D.sh,0):'–'}</td></tr>
    ${fwd?`<tr><td>Next year VNB at this growth, ₹ crore</td><td class="num">${T.fmt(fwd,0)}</td></tr>`:''}</tbody></table></div>
   <p style="margin:10px 0"><button id="embv-clear" class="ed-reset">Clear saved figures</button></p>
   <p class="mut" style="font-size:12px;margin-top:6px">Use the same basis for embedded value and VNB (for example both "Indian Embedded Value" as reported). A higher multiple on VNB suits a faster-growing insurer with a high VNB margin. Insurers usually trade between 1.5 and 3.5 times embedded value. This is a valuation for life insurers only, not for general or health insurers.</p></div>`;
  box.querySelectorAll('[data-k]').forEach(i=>i.onchange=()=>{const v=parseFloat(i.value);D[i.dataset.k]=isFinite(v)?v:'';save();embvPanel(s,price)});
  const cl=$('#embv-clear',box);if(cl)cl.onclick=()=>{lsSet('embv_'+s,null);embvPanel(s,price)};
}

// ---------- Summary: football field ----------
const FFX={off:{}};
async function ffPanel(s,price,dcf,fin,rl,fnc,payer,RS,prices){
  const box=$('#ffbox');if(!box)return;
  const rows=[];const ffIns=!!(window.__ins);
  const sr=scenarioRows(dcf,fin,price);
  sr.forEach(m=>{const v=m.res.map(x=>x.fair);if(v.every(x=>x!=null&&x>0))rows.push({k:m.title.startsWith('DCF')?'dcf':'fin',n:m.title.startsWith('DCF')?(RS&&RS.dcf_10_base!=null?'DCF (site model)':'DCF'):'Justified P/B',v})});
  if(rl&&rl.fair_value>0)rows.push({k:'rl',n:'Realty NAV',v:[rl.fair_value,rl.fair_value,rl.fair_value]});
  if(RS){   // our March 2029 values, brought back to today at the cost of equity, so they can stand beside the other models
    const m=RESEARCH.run(RS.data,price,prices,{}),ke=(A.rf+((dcf&&dcf.assumptions&&dcf.assumptions.beta_used)||1)*A.erp)/100,v=m.cs.map(c=>c.val/Math.pow(1+ke,m.days/365));
    if(v.every(x=>x>0))rows.push({k:'pev',n:"PE Valuation, today's value",v})}
  const list=[['mult','Price multiples',!!RS],['ev','EV multiples',fnc],['ddm','DDM',!payer],['ri','Residual income'],['asset','Asset based'],['epv','Earnings power',fnc],['graham','Graham value'],['sotp','Sum of the parts'],['embv','Embedded value',!ffIns]];
  for(const [k,n,skip] of list){
    if(skip)continue;
    REGV={};const tmp=document.createElement('div');SUMBOX=tmp;
    try{if(k==='mult')await multPanel(s,price);else if(k==='ev')await evPanel(s,price);else if(k==='ddm')await ddmPanel(s,price,dcf,fin);else if(k==='ri')await riPanel(s,price,dcf,fin);else if(k==='epv')await epvPanel(s,price,dcf,fin);else if(k==='graham')await grahamPanel(s,price);else if(k==='sotp')await sotpPanel(s,price);else if(k==='embv')await embvPanel(s,price);else await assetPanel(s,price)}catch(e){}
    SUMBOX=null;
    const v=REGV[k];if(v&&v.every(x=>x!=null&&isFinite(x)&&x>0))rows.push({k,n,v:Array.from(v),low:!!v.low});
  }
  REGV={};
  const el=$('#ffbox');if(!el)return;
  if(!rows.length||!(price>0)){el.innerHTML='<div class="card"><h3>Summary</h3><p class="mut">No model could be calculated for this stock yet.</p></div>';return}
  const draw=()=>{
    const mn=(r)=>Math.min(...r.v),mx=(r)=>Math.max(...r.v);
    const LO=Math.max(0,Math.min(price,...rows.map(mn))*0.9),HI=Math.min(Math.max(price,...rows.map(mx))*1.05,price*3.2);
    const P=v=>Math.max(0,Math.min(100,(v-LO)/(HI-LO)*100));
    const isOn=r=>FFX.off[s+r.k]===false||(!FFX.off[s+r.k]&&!r.low);
    const chosen=rows.filter(isOn),av=chosen.length?chosen.reduce((a,r)=>a+r.v[1],0)/chosen.length:null,au=av!=null?(av/price-1)*100:null;
    el.innerHTML=`<div class="card"><h3>Valuation summary <span class="mut" style="font-weight:400;font-size:12px">bear to bull range for each model · line = current price ₹${T.fmt(price,1)}</span></h3>
     <div class="ffr ffaxr"><span></span><div class="ffax"><span>₹${T.fmt(LO,0)}</span><span>₹${T.fmt(HI,0)}</span></div><span></span></div>
     ${rows.map(r=>`<div class="ffr${isOn(r)?'':' off'}"><label class="ffl"><input type="checkbox" data-k="${r.k}" ${isOn(r)?'checked':''}><span>${esc(r.n)}${r.low?'<small class="warnc">low reliability</small>':''}</span></label>
       <div class="fft"><div class="ffb" style="left:${P(mn(r))}%;width:${Math.max(.8,P(mx(r))-P(mn(r)))}%"></div><div class="ffm" style="left:${P(r.v[1])}%"></div><div class="ffp" style="left:${P(price)}%"></div></div>
       <div class="ffv">₹${T.fmt(r.v[1],0)}</div></div>`).join('')}
     ${av!=null?`<div class="vbig" style="margin-top:14px"><div class="tile"><div class="k">Average of ticked models (base)</div><div class="tv">₹${T.fmt(av,0)}</div></div><div class="tile"><div class="k">vs current price</div><div class="tv ${cls(au)}">${au>=0?'+':''}${T.fmt(au,1)}%</div></div></div>`:'<p class="mut">Tick at least one model.</p>'}
     <div style="overflow-x:auto;margin-top:14px"><table class="peer kv"><thead><tr><th>Model</th><th class="num">Bear</th><th class="num">Base</th><th class="num">Bull</th><th class="num">Base vs price</th></tr></thead><tbody>
      ${rows.map(r=>{const u=(r.v[1]/price-1)*100;return `<tr><td>${esc(r.n)}</td><td class="num">₹${T.fmt(r.v[0],0)}</td><td class="num"><b>₹${T.fmt(r.v[1],0)}</b></td><td class="num">₹${T.fmt(r.v[2],0)}</td><td class="num ${cls(u)}">${u>=0?'+':''}${T.fmt(u,1)}%</td></tr>`}).join('')}</tbody></table></div>
     <p class="mut" style="font-size:12px;margin-top:10px">Each bar runs from the bear to the bull value, the thick mark is the base value and the orange line is today's price. The values come from the other tabs, including any inputs you have edited there. Models marked low reliability start unticked. Relative models (price and EV multiples) show what the stock would be worth at peer valuations, while the others are intrinsic. Bars are cut off at about three times the price. The average treats the ticked models equally and is a rough guide, not a target price.</p></div>`;
    el.querySelectorAll('.ffl input').forEach(c=>c.onchange=()=>{FFX.off[s+c.dataset.k]=!c.checked?true:false;draw()});
  };
  draw();
}

// ---------- stock ----------
let FIN_RATIO='',FS={sub:'pl',per:'annual',keyonly:false,unit:'cr'};
const EXTONLY=[];   // tabs that were limited to the top 750; now every stock has them (a stock with no data yet shows the tab's own empty message)
async function stock(s,tab){
  tab=tab||'overview';
  if(tab==='quant')tab='overview';   // the per-stock Quant tab is hidden; its data files stay
  view.innerHTML=SKEL;
  const [dcf,met,rsk,pcsv,rat,fin,rl]=await Promise.all([get(`data/dcf/${s}.json`,'json'),get(`data/metrics/${s}.json`,'json'),get(`data/risk/${s}.json`,'json'),get(`data/prices/${s}.csv`),get(`data/ratios/${s}.json`,'json'),get(`data/fin/${s}.json`,'json'),get(`data/realty/${s}.json`,'json')]);
  const u=D.uni.find(x=>x.symbol===s)||{};
  if((!u.symbol||u.index==='ext')&&!dcf&&!met&&!rsk&&!pcsv){
    view.innerHTML=`<div class="card" style="max-width:720px"><h3 style="margin-top:0">${esc(s)} is not covered yet</h3>
      <p><b>${esc(s)}</b> is not in our lists yet, so there is no price history, financials or models for it here. Full coverage (all nine models, order flow, quant) is being rolled out to every main-board NSE stock. Recently listed companies are added when the lists are refreshed.</p>
      <p class="mut" style="font-size:13px">Check the spelling, or search by company name in the box on the left. Suggestions appear as you type, and only covered companies are listed.</p>
      <p><a class="link" href="#/">Back to Company Research</a> &nbsp;·&nbsp; <a class="link" href="#/fundresearch">Looking for a mutual fund or ETF? Search funds</a></p></div>`;return}
  if(u.index==='ext'&&EXTONLY.includes(tab)){location.hash='#/stock/'+s+'/overview';return}
  const prices=pcsv?T.parseCSV(pcsv):[];
  let price=rsk?.price??dcf?.price??fin?.price??rl?.price;const price0=price;
  const kv=(k,v,c='')=>`<div><div class="k">${k}</div><div class="v ${c}" style="font-size:16px">${v}</div></div>`;
  let V=(met&&met.valuation)||{};const R=(met&&met.ratios)||{},G=(met&&met.growth)||{};
  const cl=prices.map(r=>T.num(r.Close)),n=cl.length;
  let chg=n>1&&cl[n-2]?(cl[n-1]/cl[n-2]-1)*100:null,chgAbs=n>1?cl[n-1]-cl[n-2]:null;
  const asof=n?prices[n-1].Date:(rsk&&rsk.as_of)||'';
  // live price: price, day change, market cap and the price-based multiples follow it; the model tabs below use it as the current price
  let LIVEP=null;
  try{await liveLoad();const X=liveSrc(),l=X&&X.s&&X.s[s],todayI=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
    const lastC=n?(asof===todayI&&n>1?cl[n-2]:cl[n-1]):null;
    if(l&&l[0]!=null&&lastC&&Math.abs(l[0]/lastC-1)<0.25){
      const prev=l[4]&&Math.abs(l[4]/lastC-1)<0.03?l[4]:lastC;
      LIVEP={p:l[0],t:X.t,age:Math.round((Date.now()-Date.parse(X.t))/60000)};
      price=l[0];chgAbs=price-prev;chg=(price/prev-1)*100;
      const k=price0>0?price/price0:1;
      if(k!==1){const P_=await get('data/peers.json','json'),px_=P_&&P_.stocks&&P_.stocks.find(x=>x.s===s);
        V=Object.assign({},V,{market_cap_cr:V.market_cap_cr!=null?V.market_cap_cr*k:null,pe_used:V.pe_used!=null?V.pe_used*k:null,pb:V.pb!=null?V.pb*k:null,
          ev_ebitda:px_&&px_.ev!=null?px_.ev:V.ev_ebitda,fcf_yield_pct:V.fcf_yield_pct!=null?V.fcf_yield_pct/k:null})}
    }}catch(e){}
  const words=(u.company||s).replace(/\b(ltd|limited|inc|corp)\b\.?/ig,'').trim().split(/\s+/);
  const ini=((words[0]||s)[0]+((words[1]||'')[0]||(words[0]||s)[1]||'')).toUpperCase();
  const stat=(k,val)=>`<div class="stat"><div class="k">${k}</div><div class="sv">${val}</div></div>`;
  const dl='';
  const TABS=[['overview','Overview'],['chart','Chart'],['financials','Financials'],['valuation','Valuation'],['peers','Peers'],['orderflow','Order Flow'],['news','News'],['compare','Compare'],['shareholding','Shareholding'],['notes','Research Notes']];
  const tabsH=`<div class="tabs">${TABS.map(t=>EXTONLY.includes(t[0])&&u.index==='ext'?`<span title="Available for the top 750 stocks only">${t[1]}</span>`:`<a href="#/stock/${esc(s)}/${t[0]}" class="${tab===t[0]?'on':''}${LOCKED_TABS.includes(t[0])?' lk':''}">${t[1]}</a>`).join('')}<b class="mini">${esc(s)} <em>₹${T.fmt(price,2)}</em>${chg!=null?` <i class="${cls(chg)}">${chg>=0?'+':''}${T.fmt(chg,2)}%</i>`:''}</b></div>`;
  let h=tabsH+`<div class="crumb"><a href="#/research">Research</a> › ${esc(s)}</div>
   <div class="card"><div class="sh"><div class="logo">${esc(ini)}</div>
    <div><h1>${esc(u.company||s)}</h1><div class="sub">${esc(s)}.NSE</div><span class="tag">${esc((met&&met.industry)||u.industry||'')}</span>${V.market_cap_cr!=null?`<span class="tag">${capOf(V.market_cap_cr)}</span>`:''}${u.index==='microcap250'?'<span class="tag" title="In the Nifty Microcap 250, outside the Nifty 500. Data can be thinner and trading less liquid.">Microcap 250</span>':''}${met?`<span class="tag">${esc(met.type)}</span>`:''}</div>
    <div class="acts">${dl}</div></div>
    <div class="pricerow"><div><span class="bigp" data-n="${price}" data-d="2" data-pre="₹">₹${T.fmt(price,2)}</span>${chg!=null?`<span class="chg ${cls(chg)}">${chgAbs>=0?'+':''}${T.fmt(chgAbs,2)} (${chg>=0?'+':''}${T.fmt(chg,2)}%)</span>`:''}</div>
     <div class="stats">${stat('Market cap',V.market_cap_cr!=null?'₹'+T.fmt(V.market_cap_cr,0)+' Cr':'–')}${stat(`<span title="${esc(peKind(V,met&&met.latest_fy).t)}">${esc(peKind(V,met&&met.latest_fy).l)}${V.pe_basis==='ttm_core'?'*':''}</span>`,V.pe_used!=null?T.fmt(V.pe_used,1)+'x':'–')}${stat(pbL(V),V.pb!=null?T.fmt(V.pb,2)+'x':'–')}${stat(`<span title="${esc(evKind(V).t)}">${esc(evKind(V).l)}</span>`,V.ev_ebitda!=null?T.fmt(V.ev_ebitda,1)+'x':'–')}${stat('ROE',R.roe_pct!=null?T.fmt(R.roe_pct,1)+'%':'–')}${stat('ROCE',R.roce_pct!=null?T.fmt(R.roce_pct,1)+'%':'–')}${stat('Debt/Equity',R.debt_equity!=null?T.fmt(R.debt_equity,2):'–')}</div></div><div class="pnote k">${LIVEP?`NSE · <b class="${LIVEP.age>25?'neg':'pos'}">Live</b> as of ${new Date(LIVEP.t).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})} IST${LIVEP.age>25?', '+LIVEP.age+' minutes old':''} · change is from the last close · market cap, P/E, P/B and EV/EBITDA use this price`:`NSE · As of ${esc(asof)} (daily close)`}${V.pe_basis==='ttm_core'?` · *P/E leaves out one-off items; on reported EPS it is ${V.eps_ttm>0?T.fmt(price/V.eps_ttm,1)+'x':'not meaningful'}`:''}</div></div>`;


  // valuation summary (overview side card)
  let vs='';
  const vrow=(k,v)=>`<div class="vrow"><span class="mut">${k}</span><b>${v}</b></div>`;
  const vbig=(fair,label)=>{const up=fair!=null&&price?(fair/price-1)*100:null;return `<div class="vbig"><div class="tile"><div class="k">${label}</div><div class="tv">${fair!=null?'₹'+T.fmt(fair,0):'–'}</div></div><div class="tile"><div class="k">Upside</div><div class="tv ${cls(up)}">${up!=null?(up>=0?'+':'')+T.fmt(up,1)+'%':'–'}</div></div></div>`};
  if(dcf){const r=T.recompute(dcf,{rf:A.rf/100,erp:A.erp/100,gT:A.g/100});
    vs=`<div class="card"><h3>DCF valuation, site model <span class="tag">${esc(dcf.reliability||'')}</span></h3>${vbig(r?r.perShare:null,'DCF fair value')}${vrow('WACC',r?T.fmt(r.wacc*100,2)+'%':'–')}${vrow('Terminal growth',T.fmt(A.g,1)+'%')}${vrow('Cost of equity',r&&r.ke!=null?T.fmt(r.ke*100,2)+'%':'–')}${vrow('Beta used',T.fmt(dcf.assumptions.beta_used,2))}<div style="margin-top:8px"><a class="link" href="#/stock/${esc(s)}/valuation">View DCF model →</a></div></div>`}
  else if(fin){const r=T.finModel(fin,fx(fin,{rf:A.rf/100,erp:A.erp/100,g:A.g/100}));
    vs=`<div class="card"><h3>Financials model <span class="tag">${esc(fin.subtype||'')}</span></h3>${vbig(r?r.fair:null,'Fair value (P/B–ROE)')}${vrow('Fair P/B',r&&r.fairPB!=null?T.fmt(r.fairPB,2)+'x':'–')}${vrow('Current P/B',r&&r.pb!=null?T.fmt(r.pb,2)+'x':'–')}${vrow('Cost of equity',r?T.fmt(r.ke*100,2)+'%':'–')}${vrow('Implied ROE at price',r&&r.impliedROE!=null?T.fmt(r.impliedROE*100,1)+'%':'–')}<div style="margin-top:8px"><a class="link" href="#/stock/${esc(s)}/valuation">View model →</a></div></div>`}
  else if(rl){const rit=rl.type==='reit';
    vs=`<div class="card"><h3>${rit?'REIT model':'Realty NAV model'} <span class="tag">${esc(rl.type)}</span></h3>${vbig(rl.fair_value,rit?'Fair value':'NAV / share')}${vrow('P/B',T.fmt(rl.pb,2)+'x')}${vrow('Net debt',T.fmt(rl.net_debt_cr,0)+' Cr')}${rl.fair_value==null?'<p class="warn">Inputs not filled yet (data/realty_inputs.csv or reit_inputs.csv).</p>':''}<div style="margin-top:8px"><a class="link" href="#/stock/${esc(s)}/valuation">View model →</a></div></div>`}
  else vs=`<div class="card"><h3>Valuation model</h3><span class="mut">No model for this stock (excluded or data missing).</span></div>`;

  const tile=(k,v)=>{const nv=parseFloat(String(v).replace(/,/g,''));return `<div class="tile"><div class="k">${k}</div><div class="tv" ${isFinite(nv)?`data-n="${nv}" data-d="${decs(v)}"`:''}>${v}</div></div>`};
  const keyRatios=`<div class="card"><h3>Key ratios<a class="link" href="#/stock/${esc(s)}/financials">View all</a></h3><div class="tiles">${tile(peKind(V,met&&met.latest_fy).l,T.fmt(V.pe_used,1))}${tile(pbL(V),T.fmt(V.pb,2))}${tile('EV/EBITDA',T.fmt(V.ev_ebitda,1))}${tile('ROE %',T.fmt(R.roe_pct,1))}${tile('ROCE %',T.fmt(R.roce_pct,1))}${tile('ROA %',T.fmt(R.roa_pct,1))}${tile('Net margin %',T.fmt(R.net_margin_pct,1))}${tile('EBIT margin %',T.fmt(R.ebit_margin_pct,1))}${tile('FCF yield %',T.fmt(V.fcf_yield_pct,1))}</div></div>`;

  const technicals=()=>{if(!rsk)return '';const k=rsk.risk||{},m=rsk.momentum||{},b=rsk.beta||{},t=rsk.trend||{};
    return `<div class="card"><h3>Technicals &amp; risk</h3><div class="grid">${kv('RSI 14',T.fmt(m.rsi14,1))}${kv('MACD hist %',T.fmt(m.macd_hist_pct,2))}${kv('Bollinger %B',T.fmt(m.bollinger_pctb,2))}${kv('ATR %',T.fmt(m.atr_pct,2))}${kv('Above 200-DMA',t.above_dma200?'Yes':'No',t.above_dma200?'pos':'neg')}${kv('Above 50-DMA',t.above_dma50?'Yes':'No',t.above_dma50?'pos':'neg')}${kv('Volatility 1Y %',T.fmt(k.volatility_1y_pct))}${kv('Max DD 1Y %',T.fmt(k.max_drawdown_1y_pct))}${kv('VaR95 1d %',T.fmt(k.var95_1d_pct,2))}${kv('Sharpe 1Y',T.fmt(k.sharpe_1y,2))}${kv('Beta (adj)',T.fmt(b.adjusted,2))}${kv('Alpha % (ann.)',T.fmt(b.alpha_pct))}${kv('Avg traded ₹cr/day',T.fmt(rsk.liquidity.avg_daily_value_3m_cr,1))}</div></div>`};

  if(tab==='overview'){
    h+=`<div class="ov"><div><div class="card"><h3 style="align-items:flex-start">Price<span class="pctl"><span class="ctr"><span class="range" id="mode">${[['area','Area'],['line','Line'],['candle','Candle']].map(x=>`<button data-m="${x[0]}">${x[1]}</button>`).join('')}</span><span class="range" id="ovl" title="Add a fundamental line to the chart"><button data-o="eps" disabled>EPS</button><button data-o="pe" disabled>P/E</button></span><span class="range" id="rng">${['3M','6M','1Y','2Y','3Y','4Y','5Y','All'].map(x=>`<button data-r="${x}">${x}</button>`).join('')}</span></span><div class="retline" id="retline"></div></span></h3><canvas id="pc" style="height:380px;touch-action:pan-y"></canvas><div class="k" style="margin-top:4px"><label class="lgt" title="Show or hide the 50-day average"><input type="checkbox" id="t50"><span style="color:#2f6fdb">▬</span> 50-day</label> <label class="lgt" title="Show or hide the 200-day average"><input type="checkbox" id="t200"><span style="color:#9b59d0">▬</span> 200-day</label> <label class="lgt" title="Show or hide the volume bars"><input type="checkbox" id="tvol"><span style="color:#8b94a3">▮</span> Volume</label> &nbsp; <span id="ovlk"></span> · hover or tap the chart for details · <a class="link" href="#/stock/${esc(s)}/chart">Open the full chart with drawing tools and indicators →</a></div></div></div>
     <div>${keyRatios}${isLocked()?'<div class="card lockc mini"><div class="lockic">&#128274;</div><h3>Valuation models</h3><p class="mut">Fair value and model inputs are for signed-in users.</p></div>':vs}</div></div>`;
    h+=technicals();
    h+='<div id="ovsum"></div>';
  }else if(tab==='chart'){
    h+=chartProHtml();
  }else if(tab==='financials'){
    const tl=(k,v)=>`<div class="tile"><div class="k">${k}</div><div class="tv">${v}</div></div>`;
    FIN_RATIO=`<div class="fcard card"><h3>Key metrics<span class="mut" style="font-weight:400;font-size:12px">FY ${esc(met?met.latest_fy:'')}</span></h3><div class="mtiles">${tl(peKind(V,met&&met.latest_fy).l,T.fmt(V.pe_used))}${tl(pbL(V),T.fmt(V.pb))}${tl('EV/EBITDA',T.fmt(V.ev_ebitda))}${tl('FCF yield %',T.fmt(V.fcf_yield_pct))}${tl('Market cap ₹cr',T.fmt(V.market_cap_cr,0))}${tl('ROE %',T.fmt(R.roe_pct))}${tl('ROCE %',T.fmt(R.roce_pct))}${tl('Debt/Equity',T.fmt(R.debt_equity,2))}${tl('Piotroski',met&&met.piotroski&&met.piotroski.score!=null?met.piotroski.score:'–')}${tl('Altman Z″',met&&met.altman_z2&&met.altman_z2.z!=null?T.fmt(met.altman_z2.z,2)+' ('+esc(met.altman_z2.zone||'')+')':(met&&met.type==='financial'?'n/a for financials':'–'))}${tl('Revenue CAGR %',T.fmt(G.revenue_cagr_pct))}${tl('Net income CAGR %',T.fmt(G.net_income_cagr_pct))}${tl('Years used',G.years_used??'–')}</div>${met&&(met.flags||[]).length?`<p class="warn">${met.flags.map(esc).join(' · ')}</p>`:''}<div id="ratslot"></div></div>`;
    FIN_RATIO=FIN_RATIO.replace('<div id="ratslot"></div>',ratiosHtml(rat));
    h+='<div class="subtabs" id="fsub"></div><div id="fbody"></div>';
  }else if(tab==='valuation'){
    h+='<details class="assump2" id="assbar"></details><div class="subtabs" id="vsub"></div><div id="vbody"></div>';
  }else if(tab==='peers'){
    h+='<div id="peerbody"><div class="skel" style="height:320px"></div></div>';
  }else if(tab==='orderflow'){
    h+='<div id="ofbody"><div class="skel" style="height:440px"></div></div>';
  }else if(tab==='compare'){
    h+='<div id="cmpbody"><div class="skel" style="height:320px"></div></div>';
  }else if(tab==='notes'){
    h+='<div id="rsbox"><div class="skel" style="height:260px"></div></div>';
  }else if(tab==='shareholding'){
    h+='<div id="shbody"><div class="skel" style="height:320px"></div></div>';
  }else if(tab==='news'){
    h+='<div id="nbody"><div class="skel" style="height:300px"></div></div>';
  }else if(tab==='quant'){
    h+='<div class="subtabs" id="qsub"></div><div id="qbody"><div class="skel" style="height:300px"></div></div>';
  }
  view.innerHTML=h;
  if(tab==='overview'&&prices.length){
    let range='1Y',mode='area',ovk=new Set(),EPS=null;
    const gk=(r,k)=>{const v=T.num(r[k]??r[k.toLowerCase()]);return v};
    const all=prices.map(r=>({d:r.Date,o:gk(r,'Open'),h:gk(r,'High'),l:gk(r,'Low'),c:T.num(r.Close),v:gk(r,'Volume')})).filter(r=>r.c!=null);
    const hasOHLC=all.some(r=>r.o!=null&&r.h!=null&&r.l!=null);
    const closes=all.map(r=>r.c);
    const smaFull=m=>closes.map((_,j)=>{if(j<m-1)return null;let t=0;for(let q=j-m+1;q<=j;q++)t+=closes[q];return t/m});
    const s50=smaFull(50),s200=smaFull(200);
    const YRS={'2Y':2,'3Y':3,'4Y':4,'5Y':5};
    const drawP=()=>{let short=false,rows=all;
      if(RMON[range]){const c=cutAt(all.map(r=>r.d),RMON[range]);short=c.short;rows=all.slice(c.i)}
      const off=all.length-rows.length;
      const epsAt=r=>{let v=null;for(const p of EPS){if(p[0]<=r.d)v=p[1];else break}return v};
      const ovls=[];let peO=null,epsO=null;
      if(EPS&&ovk.has('pe')){const py=rows.map(r=>{const e=epsAt(r);return e>0?r.c/e:null}),srt=py.filter(v=>v!=null).sort((a,b)=>a-b);
        peO={label:'P/E',color:'#6b5bd6',y:py,median:srt.length?srt[srt.length>>1]:null};ovls.push(peO)}
      if(EPS&&ovk.has('eps')){epsO={label:'EPS (TTM)',color:'#e08a1e',bars:true,y:rows.map(epsAt)};ovls.push(epsO)}
      const tg=id=>{const e=document.getElementById(id);return !e||e.checked};
      priceChart($('#pc'),rows,{mode,volume:tg('tvol'),smas:[tg('t50')?{y:s50.slice(off),color:'#2f6fdb',label:'50D'}:null,tg('t200')?{y:s200.slice(off),color:'#9b59d0',label:'200D'}:null].filter(Boolean),ovls});
      const lk=$('#ovlk');if(lk){const parts=[];if(epsO)parts.push('<span style="color:#e08a1e">▮</span> EPS, trailing 12 months (step line, outer right axis)');if(peO)parts.push('<span style="color:#6b5bd6">▬</span> P/E on trailing EPS (inner right axis)'+(peO.median!=null?' &nbsp; <span style="color:#8b94a3">┅</span> median '+T.fmt(peO.median,1)+'x':''));
        lk.innerHTML=parts.length?parts.join(' &nbsp; '):'<span style="color:#e08a1e;opacity:.45">▬</span> <span style="opacity:.6">EPS and P/E '+(EPS?'(hidden)':'(not available)')+'</span>'}
      document.querySelectorAll('#ovl button').forEach(b=>b.classList.toggle('on',ovk.has(b.dataset.o)));
      try{const bi=Math.max(0,all.length-rows.length-1),a0=all[bi],a1=all[all.length-1],ch=a1.c/a0.c-1,yrs=(new Date(a1.d)-new Date(a0.d))/31557600000;
        const cg=(range==='All'||YRS[range])&&yrs>1.05?` &nbsp;·&nbsp; CAGR <b class="${cls(ch)}">${T.pct(((a1.c/a0.c)**(1/yrs)-1)*100)}</b>`:'';
        const hi=Math.max(...rows.map(r=>r.h??r.c)),lo=Math.min(...rows.map(r=>r.l??r.c));
        $('#retline').innerHTML=`<div class="r1"><span class="rb ${cls(ch)}">${T.pct(ch*100)}</span><span class="mut">${range==='All'?'since '+esc(a0.d):short?'since listing, '+esc(a0.d)+' (shorter than '+range+')':range+' return'}</span>${cg}</div><div class="r2 mut">${esc(a0.d)} ₹${T.fmt(a0.c,1)} → ${esc(a1.d)} ₹${T.fmt(a1.c,1)} · High ₹${T.fmt(hi,1)} · Low ₹${T.fmt(lo,1)}</div>`}catch(e){}
      document.querySelectorAll('#rng button').forEach(b=>b.classList.toggle('on',b.dataset.r===range));
      document.querySelectorAll('#mode button').forEach(b=>{b.classList.toggle('on',b.dataset.m===mode);if(b.dataset.m==='candle'&&!hasOHLC){b.disabled=true;b.title='No open/high/low data'}})};
    document.querySelectorAll('#rng button').forEach(b=>b.onclick=()=>{range=b.dataset.r;const c0=$('#pc');if(c0)c0._zs=null;drawP()});
    document.querySelectorAll('#mode button').forEach(b=>b.onclick=()=>{mode=b.dataset.m;drawP()});
    ['t50','t200','tvol'].forEach(id=>{const e=document.getElementById(id);if(e)e.onchange=drawP});
    document.querySelectorAll('#ovl button').forEach(b=>b.onclick=()=>{if(b.disabled)return;ovk.has(b.dataset.o)?ovk.delete(b.dataset.o):ovk.add(b.dataset.o);drawP()});
    window._ptool='cur';
    drawP();
    epsSeries(s).then(e=>{if(!e||!e.length||!$('#ovl'))return;EPS=e;ovk.add('eps');document.querySelectorAll('#ovl button').forEach(b=>b.disabled=false);drawP()}).catch(()=>{});
  }
  countUps(view);
  liveApply(s,price);
  if(tab==='chart')chartPro(s,prices);
  if(tab==='financials')finTabs(s);
  if(tab==='peers')peersTab(s);
  if(tab==='orderflow')ofStock(s);
  if(tab==='quant')quantTabs(s,technicals());
  if(tab==='news')newsTab(s,u);
  if(tab==='compare')compareTab(s);
  if(tab==='shareholding')shareholdingTab(s);
  if(tab==='notes')notesTab(s,met);
  if(tab==='overview')ovSummary(s,{met,rsk,dcf,fin,rl,price,u,prices});
  if(tab==='valuation')valTabs(s,dcf,fin,rl,price,met,u,prices);
}


function fmtR(v,f){if(v==null)return '–';if(f==='pct')return T.fmt(v,1)+'%';if(f==='d')return T.fmt(v,0);if(f==='num')return T.fmt(v,0);return T.fmt(v,2)}
function ratiosHtml(r){
  if(!r||!r.sections||!r.sections.length)return '<p class="mut" style="margin:14px 0 0">Ratios not available for this stock yet.</p>';
  const tabs=r.sections.map((x,i)=>`<button data-sec="${x.id}" ${i===0?'class="on"':''}>${esc(x.title)}</button>`).join('');
  const body=r.sections.map((x,i)=>{
    let t;
    if(x.latest)t=`<table>${x.rows.map(q=>`<tr><td class="l">${esc(q.label)}</td><td>${fmtR(q.value,q.fmt)}</td></tr>`).join('')}</table>`;
    else t=`<table><tr><th class="l">FY</th>${x.years.map(y=>`<th>${esc(y)}</th>`).join('')}${x.rows.some(q=>q.cagr!=null)?'<th>CAGR</th>':''}</tr>${x.rows.map(q=>`<tr><td class="l">${esc(q.label)}</td>${q.values.map(v=>`<td class="${q.fmt==='pct'&&q.key.startsWith('g_')?cls(v):''}">${fmtR(v,q.fmt)}</td>`).join('')}${x.rows.some(z=>z.cagr!=null)?`<td>${q.cagr!=null?T.pct(q.cagr,1):'–'}</td>`:''}</tr>`).join('')}</table>`;
    return `<div class="rsec" data-sec="${x.id}" style="${i?'display:none':''}"><div class="scroll" style="max-height:none">${t}</div></div>`}).join('');
  return `<div id="ratios" class="rwrap"><h4>Ratios <span class="mut" style="font-weight:400">annual, FY ending March unless stated</span></h4><div class="bar rtabs">${tabs}</div>${body}<p class="mut" style="font-size:12px">Computed from Yahoo Finance statements (about 4 years). Year-end balances are used for all ratios. Missing values mean the line item is not reported.</p></div>`;
}
function bindRatios(){
  document.querySelectorAll('.rtabs button').forEach(b=>b.onclick=()=>{
    document.querySelectorAll('.rtabs button').forEach(x=>x.classList.toggle('on',x===b));
    document.querySelectorAll('.rsec').forEach(x=>x.style.display=x.dataset.sec===b.dataset.sec?'':'none')})}


// ---------- financials ----------
function finFromRow(r){return {price:T.num(r.price),model:{roe_pct:T.num(r.roe_pct),bvps:T.num(r.bvps),beta:T.num(r.beta)||1,g_cap_pct:T.num(r.g_cap_pct)}}}
function ols(pts){const n=pts.length;if(n<4)return null;const mx=pts.reduce((a,p)=>a+p[0],0)/n,my=pts.reduce((a,p)=>a+p[1],0)/n;let sxy=0,sxx=0;pts.forEach(p=>{sxy+=(p[0]-mx)*(p[1]-my);sxx+=(p[0]-mx)**2});if(!sxx)return null;const b=sxy/sxx;return {a:my-b*mx,b,n}}
let FSUB='Bank + NBFC';
async function financials(){
  const rows=await table('data/financials_summary.csv');
  if(!rows.length){view.innerHTML='<div class="card">No financials data yet. Run the Evening update once after adding compute_financials.py.</div>';return}
  const inp={rf:A.rf/100,erp:A.erp/100,g:A.g/100};
  const data=rows.map(r=>{const f=finFromRow(r),m=T.finModel(f,inp),pb=T.num(r.pb);return {sym:r.symbol,sub:r.subtype,price:T.num(r.price),pb,roe:T.num(r.roe_pct),fairPB:m&&m.fairPB,fair:m&&m.fair,up:m&&m.fair!=null&&f.price?(m.fair/f.price-1)*100:null,imp:m&&m.impliedROE!=null?m.impliedROE*100:null,flag:r.flags}});
  const inSub=d=>FSUB==='All'||(FSUB==='Bank + NBFC'?(d.sub==='Bank'||d.sub==='NBFC'):d.sub===FSUB);
  const reg=ols(data.filter(d=>inSub(d)&&d.roe>0&&d.pb>0&&!/overstated/.test(d.flag)).map(d=>[d.roe,d.pb]));
  data.forEach(d=>{d.peer=reg&&d.roe!=null?reg.a+reg.b*d.roe:null});
  view.innerHTML=`<div class="bar"><select id="f-sub">${['Bank + NBFC','Bank','NBFC','Insurance','Other financial','All'].map(x=>`<option ${x===FSUB?'selected':''}>${x}</option>`).join('')}</select>
   <span class="mut">${data.length} financials · assumptions: RF ${A.rf}% · ERP ${A.erp}% · g ${A.g}% (change in the Valuation tab of any stock)</span></div>
   <div class="card"><h3>P/B vs ROE ${reg?`· peer line: P/B = ${T.fmt(reg.a,2)} + ${T.fmt(reg.b,3)} × ROE (n=${reg.n})`:''}</h3><canvas id="sc" style="height:340px"></canvas></div>
   <div class="card scroll"><table id="ft"></table></div>
   <p class="mut">Fair P/B = (ROE − g) ÷ (Ke − g), Ke = RF + beta × ERP. Peer P/B = value from the line above at the stock's ROE. Insurers and asset-light financials are indicative only.</p>`;
  $('#f-sub').onchange=e=>{FSUB=e.target.value;financials()};
  const sel=data.filter(d=>inSub(d)&&d.roe!=null&&d.pb!=null);
  drawScatter($('#sc'),sel,reg);
  const COLS2=[['sym','Symbol','l'],['sub','Type','l'],['price','Price'],['pb','P/B'],['roe','ROE %'],['fairPB','Fair P/B'],['peer','Peer P/B'],['fair','Fair value'],['up','Upside %'],['imp','Implied ROE %']];
  let so={k:'pb',d:-1};
  const draw=()=>{const rs=data.filter(inSub).slice().sort((a,b)=>{const x=a[so.k],y=b[so.k];if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return -1;return (x>y?1:x<y?-1:0)*so.d});
   $('#ft').innerHTML='<tr>'+COLS2.map(c=>`<th class="${c[2]||''}" data-k="${c[0]}">${c[1]}${so.k===c[0]?(so.d>0?' ▲':' ▼'):''}</th>`).join('')+'</tr>'+rs.map(d=>`<tr class="row" onclick="location.hash='#/stock/${d.sym}'"><td>${d.sym}${d.flag?' <span class="warn" title="'+esc(d.flag)+'">⚑</span>':''}</td><td class="l mut">${d.sub}</td><td>${T.fmt(d.price,1)}</td><td>${T.fmt(d.pb,2)}</td><td>${T.fmt(d.roe,1)}</td><td>${T.fmt(d.fairPB,2)}</td><td>${T.fmt(d.peer,2)}</td><td>${T.fmt(d.fair,0)}</td><td class="${cls(d.up)}">${T.fmt(d.up,0)}</td><td>${T.fmt(d.imp,1)}</td></tr>`).join('');
   document.querySelectorAll('#ft th').forEach(th=>th.onclick=()=>{const k=th.dataset.k;so=so.k===k?{k,d:-so.d}:{k,d:k==='sym'||k==='sub'?1:-1};draw()})};
  draw();
}
function drawScatter(cv,pts,reg){
  const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const ctx=cv.getContext('2d');ctx.scale(dpr,dpr);
  if(!pts.length)return;const L=44,R=12,Tp=10,B=26;
  const xs=pts.map(p=>p.roe),ys=pts.map(p=>p.pb);const x0=Math.min(0,...xs),x1=Math.max(...xs)*1.05,y0=0,y1=Math.max(...ys)*1.08;
  const X=v=>L+(w-L-R)*(v-x0)/(x1-x0),Y=v=>Tp+(h-Tp-B)*(1-(v-y0)/(y1-y0));
  let hov=-1;
  const draw=()=>{ctx.clearRect(0,0,w,h);ctx.font='11px system-ui';ctx.fillStyle='#8b94a3';ctx.strokeStyle='rgba(139,148,163,.25)';
   for(let k=0;k<=4;k++){const v=y0+(y1-y0)*k/4,y=Y(v);ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillText(T.fmt(v,1),4,y+4)}
   for(let k=0;k<=5;k++){const v=x0+(x1-x0)*k/5;ctx.fillText(T.fmt(v,0)+'%',X(v)-10,h-8)}
   if(reg){ctx.strokeStyle='#f5a524';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(X(x0),Y(reg.a+reg.b*x0));ctx.lineTo(X(x1),Y(reg.a+reg.b*x1));ctx.stroke()}
   pts.forEach((p,i)=>{ctx.fillStyle=i===hov?'#f5a524':(p.sub==='Bank'?'#4aa3ff':p.sub==='NBFC'?'#2ecc71':'#c78bff');ctx.beginPath();ctx.arc(X(p.roe),Y(p.pb),i===hov?6:4,0,7);ctx.fill()});
   if(hov>=0){const p=pts[hov];ctx.fillStyle='#e6e9ee';ctx.fillText(`${p.sym}  ROE ${T.fmt(p.roe,1)}%  P/B ${T.fmt(p.pb,2)}`,L+6,Tp+12)}};
  draw();
  cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;let b=-1,bd=225;pts.forEach((p,i)=>{const d=(X(p.roe)-mx)**2+(Y(p.pb)-my)**2;if(d<bd){bd=d;b=i}});if(b!==hov){hov=b;draw()}};
  cv.onclick=()=>{if(hov>=0)location.hash='#/stock/'+pts[hov].sym};
}
const FINTW={};
const fx=(f,inp)=>Object.assign(inp,FINTW[f&&f.symbol]||{});
function finPanel(f){
  const box=$('#finbox'),m=f.model;const tw=FINTW[f.symbol]||{};const st={rf:A.rf,erp:A.erp,g:A.g,roe:null,n:tw.nHi||0,gh:tw.gHi!=null?tw.gHi*100:null};
  const kv=(k,v,c='')=>`<div><div class="k">${k}</div><div class="v ${c}" style="font-size:16px">${v}</div></div>`;
  function render(){
    const inp={rf:st.rf/100,erp:st.erp/100,g:st.g/100,roe:st.roe!=null?st.roe/100:null,nHi:st.n,gHi:st.gh!=null?st.gh/100:null};
    if(st.n>0)FINTW[f.symbol]={nHi:st.n,gHi:inp.gHi};else delete FINTW[f.symbol];
    const r=T.finModel(f,inp),up=r&&r.fair!=null&&f.price?(r.fair/f.price-1)*100:null,sens=r?T.finSens(f,inp):null;
    box.innerHTML=`<div class="card"><h3>Financials model: justified P/B <span class="tag">${esc(f.subtype)}</span></h3>
     <div class="bar"><label>RF % <input id="x-rf" type="number" step="0.1" value="${st.rf}" style="width:70px"></label>
      <label>ERP % <input id="x-erp" type="number" step="0.1" value="${st.erp}" style="width:70px"></label>
      <label>Growth g % <input id="x-g" type="number" step="0.1" value="${st.g}" style="width:70px"></label>
      <label>ROE % <input id="x-roe" type="number" step="0.5" value="${st.roe!=null?st.roe:T.fmt(m.roe_pct,1).replace(',','')}" style="width:70px"></label><button id="x-reset">Reset</button></div>
     <div class="bar"><label>Years of faster growth <input id="x-n" type="number" step="1" min="0" max="20" value="${st.n}" style="width:70px"></label>
      <label>Growth in those years % <input id="x-gh" type="number" step="0.5" value="${r&&r.gHi!=null?T.fmt(r.gHi*100,1).replace(',',''):(st.gh!=null?st.gh:'')}" style="width:70px" ${st.n>0?'':'disabled'}></label>
      <span class="mut" style="font-size:12px">0 years = classic steady-state P/B. After the faster years, growth falls to g (GDP).</span></div>
     ${r&&r.fair!=null?`<div class="grid">${kv('Fair value ₹',T.fmt(r.fair,0))}${kv('Price ₹',T.fmt(f.price,1))}${kv('Upside',T.pct(up,0),cls(up))}${kv('Fair P/B',T.fmt(r.fairPB,2))}${kv('Current P/B',T.fmt(r.pb,2))}${kv('Implied ROE at price %',T.fmt(r.impliedROE!=null?r.impliedROE*100:null,1))}${kv('Cost of equity %',T.fmt(r.ke*100,2))}${kv('g used %',T.fmt(r.g*100,2))}${kv('Book value / share ₹',T.fmt(m.bvps,1))}${kv('Beta used',T.fmt(m.beta,2))}</div>`:'<p class="warn">Model not meaningful with these inputs (needs positive ROE and Ke above g).</p>'}
     <p class="mut" style="font-size:12px">ROE basis: ${esc(f.roe_basis)}. TTM ROE ${T.pct(f.roe_ttm_pct,1)} · 3-yr avg ROE ${T.pct(f.roe_avg3_pct,1)} · book value CAGR ${T.pct(f.bv_cagr_pct,1)} · payout ${T.pct(f.payout_pct,0)}${m.g_cap_pct!=null?' · g capped at sustainable growth '+T.pct(m.g_cap_pct,1):''}</p>
     ${(f.flags||[]).length?`<p class="warn">${f.flags.map(esc).join(' · ')}</p>`:''}</div>
     <div class="two"><div class="card"><h3>ROE history</h3><table><tr><th class="l">FY</th>${(f.fy||[]).map(x=>`<th>${esc(x.year)}</th>`).join('')}</tr><tr><td class="l">ROE %</td>${(f.fy||[]).map(x=>`<td>${T.fmt(x.roe,1)}</td>`).join('')}</tr><tr><td class="l">ROA %</td>${(f.fy||[]).map(x=>`<td>${T.fmt(x.roa,2)}</td>`).join('')}</tr></table></div>
     <div class="card"><h3>Sensitivity: fair value ₹ (ROE down, Ke across)</h3>${sens?`<table><tr><th></th>${sens.kes.map(k=>`<th>${T.fmt(k*100,1)}%</th>`).join('')}</tr>${sens.grid.map((row,i)=>`<tr><td>${T.fmt(sens.roes[i]*100,1)}%</td>${row.map((v,j)=>`<td class="${i===2&&j===2?'hl':''}">${T.fmt(v,0)}</td>`).join('')}</tr>`).join('')}</table>`:''}</div></div>`;
    const bind=(id,key)=>{$(id).onchange=e=>{const v=parseFloat(e.target.value);st[key]=isFinite(v)?v:(key==="n"?0:null);render()}};
    bind('#x-rf','rf');bind('#x-erp','erp');bind('#x-g','g');bind('#x-roe','roe');bind('#x-n','n');bind('#x-gh','gh');
    $('#x-reset').onclick=()=>{st.rf=A.rf;st.erp=A.erp;st.g=A.g;st.roe=null;st.n=0;st.gh=null;render()};
  }
  render();
}

function realtyPanel(r){
  const box=$('#rlbox');const reit=r.type==='reit';
  const kv=(k,v,c='')=>`<div><div class="k">${k}</div><div class="v ${c}" style="font-size:16px">${v}</div></div>`;
  const inp=(id,label,val,step)=>`<label>${label} <input id="${id}" type="number" step="${step||'any'}" value="${val==null?'':val}" style="width:90px"></label>`;
  const n=id=>{const v=parseFloat($(id).value);return isFinite(v)?v:null};
  let st;
  if(reit){const q=r.reit||{};st={dps:q.dps??null,g:q.g_pct??r.settings.reit_g*100,ke:r.ke_pct,navu:q.nav_per_unit??null}}
  else{const i=r.inputs||{};st={gdv:i.gdv_cr,mg:i.margin_pct,yrs:i.years,noi:i.rental_noi_cr,cap:i.cap_rate_pct,oth:i.other_assets_cr,rate:r.nav_rate_pct,tax:r.tax_pct}}
  function render(){
    let body='',fair=null;
    if(reit){
      const ke=st.ke/100,g=st.g/100;
      if(st.dps&&ke>g+0.01)fair=st.dps*(1+g)/(ke-g);
      const up=fair!=null?(fair/r.price-1)*100:null;
      body=`<div class="bar">${inp('y-dps','DPS (12m) ₹',st.dps)}${inp('y-g','Growth g %',st.g)}${inp('y-ke','Required return %',st.ke)}${inp('y-nav','NAV/unit ₹',st.navu)}<button id="y-reset">Reset</button></div>
       <div class="grid">${kv('Fair value ₹',T.fmt(fair,0))}${kv('Price ₹',T.fmt(r.price,1))}${kv('Upside',T.pct(up,0),cls(up))}${kv('Distribution yield %',st.dps?T.fmt(st.dps/r.price*100,2):'–')}${kv('P/NAV',st.navu?T.fmt(r.price/st.navu,2):'–')}${kv('Net debt ₹cr',T.fmt(r.net_debt_cr,0))}${kv('P/B',T.fmt(r.pb,2))}${kv('EV/EBITDA',T.fmt(r.ev_ebitda,1))}</div>
       <p class="mut" style="font-size:12px">Fair value = DPS × (1+g) ÷ (required return − g). DPS and NAV come from data/reit_inputs.csv; edits here are in your browser only.</p>`;
    }else{
      const have=st.gdv!=null&&st.mg!=null&&st.yrs!=null;
      let pv=null,rent=0,nav=null;
      if(have){pv=st.gdv*st.mg/100*(1-st.tax/100)/Math.pow(1+st.rate/100,st.yrs);rent=st.noi&&st.cap?st.noi/(st.cap/100):0;nav=pv+rent+(st.oth||0)-r.net_debt_cr;fair=nav/r.shares_cr}
      const up=fair!=null?(fair/r.price-1)*100:null;
      body=`<div class="bar">${inp('y-gdv','Project value ₹cr',st.gdv)}${inp('y-mg','Margin %',st.mg)}${inp('y-yrs','Years',st.yrs)}${inp('y-noi','Rental NOI ₹cr',st.noi)}${inp('y-cap','Cap rate %',st.cap)}${inp('y-oth','Other assets ₹cr',st.oth)}${inp('y-rate','NAV discount %',st.rate)}<button id="y-reset">Reset</button></div>
       ${have?`<div class="grid">${kv('NAV / share ₹',T.fmt(fair,0))}${kv('Price ₹',T.fmt(r.price,1))}${kv('Premium/discount to NAV',T.pct((r.price/fair-1)*100,0),'')}${kv('Upside to NAV',T.pct(up,0),cls(up))}${kv('PV of projects ₹cr',T.fmt(pv,0))}${kv('Rental value ₹cr',T.fmt(rent,0))}${kv('Other assets ₹cr',T.fmt(st.oth||0,0))}${kv('Net debt ₹cr',T.fmt(r.net_debt_cr,0))}${kv('NAV ₹cr',T.fmt(nav,0))}</div>`:`<p class="warn">NAV inputs not filled for this developer. Enter project value, margin and years above to try the model here, or fill data/realty_inputs.csv to save them.</p><div class="grid">${kv('P/B',T.fmt(r.pb,2))}${kv('P/E',T.fmt(r.pe_used,1))}${kv('EV/EBITDA',T.fmt(r.ev_ebitda,1))}${kv('Net debt ₹cr',T.fmt(r.net_debt_cr,0))}</div>`}
       <p class="mut" style="font-size:12px">NAV = PV of project surplus after tax (${T.fmt(st.tax,0)}%) at the NAV discount rate + rental NOI ÷ cap rate + other assets − net debt. Inputs come from data/realty_inputs.csv; edits here are in your browser only.</p>`;
    }
    box.innerHTML=`<div class="card"><h3>${reit?'REIT model: distribution value':'Realty NAV model'} <span class="tag">${esc(r.type)}</span></h3>${body}${(r.flags||[]).length?`<p class="warn">${r.flags.map(esc).join(' · ')}</p>`:''}</div>`;
    const map=reit?{'#y-dps':'dps','#y-g':'g','#y-ke':'ke','#y-nav':'navu'}:{'#y-gdv':'gdv','#y-mg':'mg','#y-yrs':'yrs','#y-noi':'noi','#y-cap':'cap','#y-oth':'oth','#y-rate':'rate'};
    Object.entries(map).forEach(([id,k])=>{$(id).onchange=()=>{st[k]=n(id);render()}});
    $('#y-reset').onclick=()=>{if(reit){const q=r.reit||{};st={dps:q.dps??null,g:q.g_pct??r.settings.reit_g*100,ke:r.ke_pct,navu:q.nav_per_unit??null}}else{const i=r.inputs||{};st={gdv:i.gdv_cr,mg:i.margin_pct,yrs:i.years,noi:i.rental_noi_cr,cap:i.cap_rate_pct,oth:i.other_assets_cr,rate:r.nav_rate_pct,tax:r.tax_pct}}render()};
  }
  render();
}

function dcfPanel(d,price){
  const box=$('#dcfbox'),a=d.assumptions;
  const st={rf:A.rf,erp:A.erp,g:A.g,g1:null,w:null};
  const kv=(k,v,c='')=>`<div><div class="k">${k}</div><div class="v ${c}" style="font-size:16px">${v}</div></div>`;
  function render(){
    const inp={rf:st.rf/100,erp:st.erp/100,gT:st.g/100,g1:st.g1!=null?st.g1/100:null,waccOverride:st.w!=null?st.w/100:null};
    // self-check at saved assumptions
    const chk=T.recompute(d,{rf:a.rf_pct/100,erp:a.erp_pct/100,gT:(a.terminal_growth_pct!=null?a.terminal_growth_pct/100:d.model.terminal_g)});
    const diff=chk&&d.fair_value?(chk.perShare/d.fair_value-1)*100:null;
    const ok=diff!=null&&Math.abs(diff)<1.5;
    const r=T.recompute(d,inp);
    const up=r&&price?(r.perShare/price-1)*100:null;
    const sens=r?T.sensitivity(d,inp):null;
    const rv=d.reverse_dcf||{};
    box.innerHTML=`<div class="card"><h3>DCF (FCFF, 10-yr) <span class="tag">${esc(d.reliability||'')}</span>${d.base_date?`<span class="mut" style="font-weight:400;font-size:12px"> starts from ${d.base==='quarter x 4'?'the last quarter x 4':d.base==='last four quarters'?'the last four quarters':'the last financial year'} and the balance sheet of ${new Date(d.base_date+'T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'})}</span>`:''}</h3>
     <div class="bar"><label>RF % <input id="d-rf" type="number" step="0.1" value="${st.rf}" style="width:70px"></label>
      <label>ERP % <input id="d-erp" type="number" step="0.1" value="${st.erp}" style="width:70px"></label>
      <label>Terminal g % <input id="d-g" type="number" step="0.1" value="${st.g}" style="width:70px"></label>
      <label>1st-yr growth % <input id="d-g1" type="number" step="0.5" value="${st.g1??T.fmt(d.model.g1*100,1).replace(',','')}" style="width:70px"></label>
      <label>WACC % <input id="d-w" type="number" step="0.25" value="${st.w??(r?(r.wacc*100).toFixed(2):'')}" style="width:70px"></label>
      <button id="d-reset">Reset</button></div>
     ${r?`<div class="grid">${kv('Fair value ₹',T.fmt(r.perShare,0))}${kv('Price ₹',T.fmt(price,1))}${kv('Upside',T.pct(up,0),cls(up))}${kv('Cost of equity %',T.fmt(r.ke!=null?r.ke*100:null,2))}${kv('WACC %',T.fmt(r.wacc*100,2))}${kv('Beta used',T.fmt(a.beta_used,2))}${kv('Terminal value share',T.pct(r.tvShare*100,0))}${kv('EBIT margin %',T.fmt(a.ebit_margin_pct))}</div>`:'<p class="warn">WACC must exceed terminal growth.</p>'}
     <p class="${ok?'mut':'warn'}">${ok?'Model check OK: browser recalculation matches the saved nightly value within '+T.fmt(Math.abs(diff),1)+'%.':'Warning: browser recalculation differs from the saved nightly value by '+T.fmt(diff,1)+'%. Treat the live numbers as approximate; saved nightly fair value is ₹'+T.fmt(d.fair_value,0)+' (range '+T.fmt(d.fair_low,0)+'–'+T.fmt(d.fair_high,0)+').'}</p>
     ${(d.flags||[]).length?`<p class="warn">${d.flags.map(esc).join(' · ')}</p>`:''}</div>
     <div class="two"><div class="card"><h3>What the price implies (reverse DCF)</h3><div class="grid">${kv('1st-yr growth %',T.fmt(rv.implied_first_year_growth_pct))}${kv('EBIT margin %',T.fmt(rv.implied_ebit_margin_pct))}${kv('Discount rate %',rv.implied_discount_rate_pct!=null?T.fmt(rv.implied_discount_rate_pct):'–')}</div><p class="mut">${esc(rv.note||'')} ${esc(rv.implied_rate_note||'')}</p></div>
     <div class="card"><h3>Sensitivity: fair value ₹ (WACC down, terminal g across)</h3>${sens?`<table><tr><th></th>${sens.gs.map(g=>`<th>${T.fmt(g*100,1)}%</th>`).join('')}</tr>${sens.grid.map((row,i)=>`<tr><td>${T.fmt(sens.ws[i]*100,2)}%</td>${row.map((v,j)=>`<td class="${i===2&&j===2?'hl':''}">${T.fmt(v,0)}</td>`).join('')}</tr>`).join('')}</table>`:''}</div></div>
     <div class="card"><h3>Projection (₹ cr)</h3><div class="scroll"><table><tr><th>Year</th>${(d.projection_cr||[]).map((p,i)=>`<th>${p.year||'Y'+(i+1)}</th>`).join('')}</tr>
      ${(()=>{const P=d.projection_cr||[];const ks=P.length?Object.keys(P[0]).filter(k=>k!=='year'):[];return ks.map(k=>`<tr><td>${esc(k)}</td>${P.map(p=>`<td>${T.fmt(p[k],/pct|rate|factor/.test(k)?2:0)}</td>`).join('')}</tr>`).join('')})()}</table></div></div>`;
    const bind=(id,key)=>{$(id).onchange=e=>{const v=parseFloat(e.target.value);st[key]=isFinite(v)?v:null;if(key==='rf'||key==='erp'||key==='g')st.w=null;render()}};
    bind('#d-rf','rf');bind('#d-erp','erp');bind('#d-g','g');bind('#d-g1','g1');bind('#d-w','w');
    $('#d-reset').onclick=()=>{st.rf=A.rf;st.erp=A.erp;st.g=A.g;st.g1=null;st.w=null;render()};
  }
  render();
}
window.TLX={get,esc,T,D,lsGet,lsSet,liveSrc,symNow,A:()=>A};      // what v2.js (the New design) needs from this file
boot();
})();

window.addEventListener('resize',()=>{try{const on=document.querySelector('#topnav a.on'),pl=document.getElementById('pill');if(on&&pl){pl.style.left=on.offsetLeft+'px';pl.style.width=on.offsetWidth+'px';if(window.matchMedia('(min-width:861px)').matches){pl.style.top=on.offsetTop+'px';pl.style.height=on.offsetHeight+'px'}else{pl.style.top='';pl.style.height=''}}}catch(e){}});

/* click a column heading to sort a list table, highest first then lowest (names: A to Z, dates: newest first). Works on every list-type table on the site;
   tables with their own sorting, statements, key-value cards and comparison grids are left alone. */
(function(){
  const PER=/\b(19|20)\d\d\b|\bFY\s?\d|\bQ[1-4]\b|\bTTM\b|\bLTM\b|^(year|yr)\s?\d|^proj|^terminal|^\d+(\.\d+)?$/i,MON='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  const cells=r=>[...r.children].filter(c=>c.tagName==='TD'||c.tagName==='TH');
  const txt=c=>{const k=c.cloneNode(true);k.querySelectorAll('.k,small,.mut,button').forEach(x=>x.remove());return k.textContent.replace(/\s+/g,' ').trim()};
  function split(t){
    const rs=[...t.rows],hi=rs.findIndex(r=>cells(r).length&&cells(r).every(c=>c.tagName==='TH'));
    if(hi<0)return null;
    const head=rs[hi],body=rs.slice(hi+1).filter(r=>cells(r).some(c=>c.tagName==='TD'));
    return {head,body}
  }
  function elig(t){
    if(t._tsE!=null)return t._tsE;
    let ok=false;
    try{
      const lst=t.classList.contains('peer')&&!t.classList.contains('kv')&&!t.classList.contains('sotp')&&!t.classList.contains('cmpt')||t.hasAttribute('data-sortable');
      if(lst&&!t.querySelector('th.sortable,th.srt,th[data-k],th[data-s]')){
        const sp=split(t);
        if(sp){
          const H=cells(sp.head),hs=H.map(h=>h.textContent.trim()),data=sp.body.filter(r=>!r.classList.contains('sub')&&!/^total/i.test(txt(cells(r)[0]||r)));
          const per=hs.slice(1).filter(x=>PER.test(x)).length;
          ok=H.length>=2&&hs[0]!==''&&data.length>=3&&per<Math.ceil((H.length-1)/2)&&H.every(h=>!h.colSpan||h.colSpan<2)&&sp.body.every(r=>cells(r).length===H.length||r.classList.contains('sub'))
            &&new Set(sp.body.map(r=>r.parentNode)).size===1
        }
      }
    }catch(e){ok=false}
    return t._tsE=ok
  }
  function num(s){
    if(s==null)return null;let x=String(s).replace(/[₹$,\s]/g,'').replace(/[−–]/g,'-');
    if(x===''||x==='-'||/^(n\/?a|na|nil|--+)$/i.test(x))return null;
    const m=x.match(/^([+\-]?)\(?([+\-]?\d*\.?\d+)\)?(%|x|×|pp|cr|crore|l|lakh|k|m|b|bn|t|days?|d|y|yrs?)?$/i);
    if(!m)return NaN;let v=parseFloat(m[2]);if(m[1]==='-'||/^\(/.test(x.replace(/^[+\-]/,'')))v=-Math.abs(v);
    const u=(m[3]||'').toLowerCase();return v*({cr:1e7,crore:1e7,l:1e5,lakh:1e5,k:1e3,m:1e6,b:1e9,bn:1e9,t:1e12}[u]||1)
  }
  function dat(s){
    let m=String(s).trim().match(/^(\d{1,2})[ \-]([A-Za-z]{3})[a-z]*(?:[ ,\-]+(\d{4}))?$/),y,mo,d;
    if(m){d=+m[1];mo=MON.indexOf(m[2].toLowerCase());y=m[3]?+m[3]:null;if(mo<0)return null}
    else{m=String(s).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);if(!m)return null;y=+m[1];mo=+m[2]-1;d=+m[3]}
    const now=new Date();if(y==null){y=now.getFullYear();if(Date.UTC(y,mo,d)>now.getTime()+30*864e5)y--}
    return Date.UTC(y,mo,d)
  }
  function sortCol(t,i,th){
    const sp=split(t);if(!sp)return;
    const par=sp.body[0].parentNode,units=[];
    sp.body.forEach(r=>{if(r.classList.contains('sub')&&units.length)units[units.length-1].kids.push(r);else units.push({r,kids:[],i:units.length})});
    const pin=[],U=units.filter(u=>{if(/^total/i.test(txt(cells(u.r)[0]||u.r))){pin.push(u);return false}return true});
    const raw=U.map(u=>{const c=cells(u.r)[i],q=c&&c.querySelector('input[type=number]');return q?q.value:c?txt(c):''});      // a cell with a number box sorts by the number in it
    const ne=raw.filter(v=>v!==''&&!/^[–\-—]+$/.test(v)),nn=ne.filter(v=>!isNaN(num(v))&&num(v)!=null).length,nd=ne.filter(v=>dat(v)!=null).length;
    const kind=ne.length&&nd/ne.length>=.7?'d':ne.length&&nn/ne.length>=.7?'n':'t';
    const cur=th.getAttribute('data-ts'),dir=cur?(cur==='desc'?'asc':'desc'):(kind==='t'?'asc':'desc');
    const key=U.map((u,j)=>{const v=raw[j];if(kind==='n'){const x=num(v);return x==null||isNaN(x)?null:x}if(kind==='d')return dat(v);
      const c=cells(u.r)[i],a=c&&c.querySelector('b,a');return v===''||/^[–\-—]+$/.test(v)?null:(a&&a.textContent.trim()?a.textContent.trim():v).toLowerCase()});
    const order=U.map((u,j)=>j).sort((a,b)=>{const x=key[a],y=key[b];if(x==null&&y==null)return a-b;if(x==null)return 1;if(y==null)return -1;
      const c=kind==='t'?x.localeCompare(y,'en',{numeric:true}):x-y;return c?(dir==='asc'?c:-c):a-b});
    const frag=document.createDocumentFragment();
    order.forEach(j=>{frag.appendChild(U[j].r);U[j].kids.forEach(k=>frag.appendChild(k))});
    pin.forEach(u=>{frag.appendChild(u.r);u.kids.forEach(k=>frag.appendChild(k))});
    par.appendChild(frag);
    cells(sp.head).forEach(h=>h.removeAttribute('data-ts'));th.setAttribute('data-ts',dir)
  }
  const thOf=e=>{const th=e.target.closest&&e.target.closest('th');if(!th||e.target.closest('a,button,input'))return null;const t=th.closest('table');return t&&elig(t)?{th,t}:null};
  document.addEventListener('mouseover',e=>{const o=thOf(e);if(o&&!o.th.classList.contains('tsh')){cells(o.th.parentNode).forEach(h=>{h.classList.add('tsh');h.title='Click to sort'})}});
  document.addEventListener('click',e=>{const o=thOf(e);if(!o)return;const i=cells(o.th.parentNode).indexOf(o.th);if(i>=0)sortCol(o.t,i,o.th)});
  window.TL_sortable=elig;
})();

/* Ctrl+K (Cmd+K on a Mac) or "/" jumps to the search box; Esc leaves it */
(function(){
  const sb=document.querySelector('.searchbox'),inp=document.getElementById('search');if(!sb||!inp)return;
  const mac=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent||''),k=document.createElement('span');
  k.className='kbdhint';k.textContent=mac?'⌘K':'Ctrl K';k.title='Press '+(mac?'⌘K':'Ctrl+K')+' to search from anywhere';sb.appendChild(k);
  const sync=()=>{k.style.display=(document.activeElement===inp||inp.value)?'none':''};
  inp.addEventListener('focus',sync);inp.addEventListener('blur',sync);inp.addEventListener('input',sync);
  const open=()=>{if(document.body.classList.contains('sbc')){document.body.classList.remove('sbc');try{localStorage.setItem('tl_sbc','0')}catch(e){}}
    inp.focus();inp.select()};
  document.addEventListener('keydown',e=>{
    const t=e.target,typing=t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable);
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&String(e.key).toLowerCase()==='k'){e.preventDefault();open()}
    else if(e.key==='/'&&!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();open()}
    else if(e.key==='Escape'&&document.activeElement===inp){inp.blur()}
  });
})();


/* financial tables open scrolled to the newest period (the right-hand end) */
(function(){const DT=/^(FY\d\d|TTM|[A-Z][a-z]{2,4} ?\d\d)$/;
 const go=()=>requestAnimationFrame(()=>{document.querySelectorAll('.card.scroll').forEach(c=>{if(c.dataset.sl)return;const t=c.querySelector('table.stmt');if(!t)return;
  const th=t.querySelectorAll('tr:first-child th');if(th.length<3||!DT.test(th[th.length-1].textContent.trim()))return;
  if(c.scrollWidth<=c.clientWidth+2)return;c.dataset.sl='1';c.scrollLeft=c.scrollWidth})});
 const v=document.getElementById('view')||document.querySelector('main');
 if(v)new MutationObserver(go).observe(v,{childList:true,subtree:true});window.addEventListener('resize',go)})();


/* AIF / PMS section: the pages are in place, the data is not loaded yet */
