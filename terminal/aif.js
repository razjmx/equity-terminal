/* AIF / PMS tracker - spreadsheet engine: formulas, number formats, colour rules. No DOM in here. */
var AIFE=(function(){
'use strict';
var KS=128;                                   // key = row*KS+col  (sheets have fewer than 128 columns)
var K=function(r,c){return r*KS+c};
function ErrT(code){this.e=code}
var isErr=function(v){return v instanceof ErrT};
var N_A=function(){return new ErrT('#N/A')},VAL=function(){return new ErrT('#VALUE!')};
function Rng(sh,r1,c1,r2,c2){this.sh=sh;this.r1=Math.min(r1,r2);this.r2=Math.max(r1,r2);this.c1=Math.min(c1,c2);this.c2=Math.max(c1,c2)}
Rng.prototype.single=function(){return this.r1===this.r2&&this.c1===this.c2};

/* ---------- helpers ---------- */
function colNum(s){var n=0;for(var i=0;i<s.length;i++)n=n*26+s.charCodeAt(i)-64;return n}
function colName(n){var s='';while(n>0){var m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=(n-m-1)/26}return s}
function genStr(v){
  if(v===null||v===undefined)return '';
  if(typeof v==='boolean')return v?'TRUE':'FALSE';
  if(typeof v==='number'){
    if(!isFinite(v))return '#NUM!';
    if(Number.isInteger(v)&&Math.abs(v)<1e15)return String(v);
    var s=parseFloat(v.toPrecision(10));
    if(Math.abs(s)>=1e11||(Math.abs(s)<1e-4&&s!==0))return s.toExponential().replace('e+','E+').replace('e-','E-');
    return String(s);
  }
  if(isErr(v))return v.e;
  return String(v);
}
function toNum(v){
  if(v===null||v===undefined)return 0;
  if(typeof v==='number')return v;
  if(typeof v==='boolean')return v?1:0;
  if(isErr(v))throw v;
  var s=String(v).trim();if(s==='')throw VAL();
  var n=Number(s.replace(/,/g,''));if(isNaN(n))throw VAL();return n;
}
function tp(v){return typeof v==='number'?0:typeof v==='string'?1:2}
function cmp(a,b){
  if(a===null||a===undefined)a=(typeof b==='string')?'':(typeof b==='boolean'?false:0);
  if(b===null||b===undefined)b=(typeof a==='string')?'':(typeof a==='boolean'?false:0);
  var ta=tp(a),tb=tp(b);if(ta!==tb)return ta<tb?-1:1;
  if(ta===1){a=a.toLowerCase();b=b.toLowerCase()}
  return a<b?-1:a>b?1:0;
}
function wild(p){            // Excel wildcard -> RegExp
  var out='^',i,ch;
  for(i=0;i<p.length;i++){ch=p[i];
    if(ch==='~'&&i+1<p.length){out+=p[++i].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}
    else if(ch==='*')out+='[\\s\\S]*';else if(ch==='?')out+='[\\s\\S]';
    else out+=ch.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
  return new RegExp(out+'$','i');
}
function mkCrit(c){
  if(isErr(c))return function(){return false};
  var op='=',val=c;
  if(typeof c==='string'){var m=/^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(c);op=m[1]||'=';val=m[2];
    if(val!==''&&!isNaN(Number(val))&&/^\s*[-+]?[\d.,]+(e[-+]?\d+)?\s*$/i.test(val))val=Number(val.replace(/,/g,''));
    else if(/^true$/i.test(val))val=true;else if(/^false$/i.test(val))val=false;}
  if(typeof val==='number'){
    return function(v){
      var isn=typeof v==='number';
      if(op==='=')return isn?v===val:(typeof v==='string'&&v.trim()!==''&&Number(v)===val);
      if(op==='<>')return isn?v!==val:true;
      if(!isn)return false;
      return op==='>'?v>val:op==='<'?v<val:op==='>='?v>=val:v<=val;};
  }
  if(typeof val==='boolean'){return function(v){var e=(v===val);return op==='<>'?!e:e}}
  if(val===''){
    if(op==='=')return function(v){return v===null||v===undefined||v===''};
    if(op==='<>')return function(v){return v!==null&&v!==undefined};
    return function(){return false};
  }
  var hasW=/[*?~]/.test(val),re=hasW?wild(val):null,lv=val.toLowerCase();
  return function(v){
    if(typeof v!=='string'){return op==='<>'};
    var e=hasW?re.test(v):v.toLowerCase()===lv;
    if(op==='=')return e;if(op==='<>')return !e;
    var c2=cmp(v,val);return op==='>'?c2>0:op==='<'?c2<0:op==='>='?c2>=0:c2<=0;
  };
}

/* ---------- number formats ---------- */
var MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
var DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function serialDate(n){return new Date(Date.UTC(1899,11,30)+Math.floor(n)*864e5)}
function indian(n){var s=String(Math.round(Math.abs(n))),neg=n<0&&Math.round(Math.abs(n))!==0,out;
  if(s.length>3){var l=s.slice(-3),r=s.slice(0,-3);r=r.replace(/\B(?=(\d{2})+(?!\d))/g,',');out=r+','+l}else out=s;return (neg?'-':'')+out}
function splitSections(f){var out=[],cur='',q=false,i,ch;
  for(i=0;i<f.length;i++){ch=f[i];if(ch==='"')q=!q;if(ch==='\\'&&!q){cur+=ch+(f[i+1]||'');i++;continue}
    if(ch===';'&&!q){out.push(cur);cur=''}else cur+=ch}
  out.push(cur);return out}
function isDateFmt(f){var s=f.replace(/"[^"]*"/g,'').replace(/\\./g,'').replace(/\[[^\]]*\]/g,'');return /[dmyh]/i.test(s)&&!/^[#0?.,%\s-]*$/.test(s)}
function fmtDate(n,f){
  var d=serialDate(n),Y=d.getUTCFullYear(),M=d.getUTCMonth(),D=d.getUTCDate(),W=d.getUTCDay();
  var out='',i=0,ch;
  while(i<f.length){ch=f[i];
    if(ch==='"'){var j=f.indexOf('"',i+1);if(j<0)j=f.length;out+=f.slice(i+1,j);i=j+1;continue}
    if(ch==='\\'){out+=f[i+1]||'';i+=2;continue}
    if(ch==='['){var k=f.indexOf(']',i);i=k<0?f.length:k+1;continue}
    var run=1;while(f[i+run]&&f[i+run].toLowerCase()===ch.toLowerCase())run++;
    var t=f.substr(i,run).toLowerCase();
    if(t[0]==='d'){out+=run>=4?DOW[W]:run===3?DOW[W].slice(0,3):run===2?('0'+D).slice(-2):D}
    else if(t[0]==='m'){out+=run>=5?MON[M][0]:run===4?MON[M]:run===3?MON[M].slice(0,3):run===2?('0'+(M+1)).slice(-2):(M+1)}
    else if(t[0]==='y'){out+=run>=3?Y:String(Y).slice(-2)}
    else out+=f.substr(i,run);
    i+=run;}
  return out;
}
function fmtNumSec(v,sec,neg){
  var toks=[],i=0,ch,pct=false,dec=-1,hasDigit=false,comma=false,intMin=0,decCount=0,seenDot=false;
  while(i<sec.length){ch=sec[i];
    if(ch==='"'){var j=sec.indexOf('"',i+1);if(j<0)j=sec.length;toks.push({t:'l',s:sec.slice(i+1,j)});i=j+1;continue}
    if(ch==='\\'){toks.push({t:'l',s:sec[i+1]||''});i+=2;continue}
    if(ch==='['){var k=sec.indexOf(']',i);i=k<0?sec.length:k+1;continue}
    if(ch==='%'){pct=true;toks.push({t:'l',s:'%'});i++;continue}
    if(ch==='.'&&!seenDot){seenDot=true;toks.push({t:'.'});i++;continue}
    if(ch==='0'||ch==='#'||ch==='?'){hasDigit=true;if(seenDot)decCount++;else if(ch==='0')intMin++;toks.push({t:'d',c:ch,dot:seenDot});i++;continue}
    if(ch===','){if(hasDigit&&!seenDot)comma=true;i++;continue}
    if(ch==='_'||ch==='*'){i+=2;continue}
    toks.push({t:'l',s:ch});i++;
  }
  if(!hasDigit){return toks.map(function(t){return t.s||''}).join('')}
  var x=Math.abs(v);if(pct)x*=100;
  var s=x.toFixed(decCount),ip=s.split('.')[0],fp=s.split('.')[1]||'';
  if(intMin===0&&ip==='0')ip='';
  while(ip.length<intMin)ip='0'+ip;
  if(comma)ip=ip.replace(/\B(?=(\d{3})+(?!\d))/g,',');
  var out='',di=0,fi=0,seen=false;
  for(i=0;i<toks.length;i++){var t=toks[i];
    if(t.t==='l')out+=t.s;
    else if(t.t==='.'){seen=true;if(decCount>0)out+='.'}
    else if(t.t==='d'){
      if(!t.dot){if(di===0){out+=ip;} di++}
      else{var chd=fp[fi++]||'';if(t.c==='#'&&chd==='0'&&/^0*$/.test(fp.slice(fi-1)))chd='';out+=chd}
    }}
  return (neg?'-':'')+out;
}
function fmtNum(v,f){
  if(!f||f==='General')return genStr(v);
  if(/\[(>=|>|<=|<|=)/.test(f))return indian(v);
  var secs=splitSections(f);
  if(isDateFmt(secs[0]))return fmtDate(v,secs[0]);
  var sec,neg=false;
  if(v>0||(secs.length===1&&v>=0))sec=secs[0];
  else if(v<0){if(secs.length>1)sec=secs[1];else{sec=secs[0];neg=true}}
  else sec=secs.length>2?secs[2]:secs[0];
  return fmtNumSec(v,sec,neg);
}
function fmtVal(v,f){
  if(v===null||v===undefined||v==='')return '';
  if(isErr(v))return v.e;
  if(typeof v==='boolean')return v?'TRUE':'FALSE';
  if(typeof v==='string')return v;
  return fmtNum(v,f);
}

/* ---------- parser -> closures ---------- */
function unq(n){return n.charAt(0)==="'"?n.slice(1,-1).replace(/''/g,"'"):n}
function compile(src,shName,dr,dc){
  var s=src,i=0;dr=dr||0;dc=dc||0;
  function ws(){while(i<s.length&&s.charCodeAt(i)<=32)i++}
  function peek(n){ws();return s.substr(i,n)}
  function parseCmp(){
    var l=parseCat();
    for(;;){ws();var o=null;
      if(s.substr(i,2)==='<>'||s.substr(i,2)==='<='||s.substr(i,2)==='>=')o=s.substr(i,2);
      else if('=<>'.indexOf(s[i])>=0&&i<s.length)o=s[i];
      if(!o)return l;i+=o.length;var r=parseCat();l=cmpNode(o,l,r);}
  }
  function cmpNode(o,a,b){return function(E){var x=sc(E,a),y=sc(E,b),c=cmp(x,y);
    return o==='='?c===0:o==='<>'?c!==0:o==='<'?c<0:o==='>'?c>0:o==='<='?c<=0:c>=0}}
  function parseCat(){var l=parseAdd();for(;;){ws();if(s[i]==='&'){i++;var r=parseAdd();l=catNode(l,r)}else return l}}
  function catNode(a,b){return function(E){return genStr(sc(E,a))+genStr(sc(E,b))}}
  function parseAdd(){var l=parseMul();for(;;){ws();var o=s[i];if(o==='+'||o==='-'){i++;var r=parseMul();l=arNode(o,l,r)}else return l}}
  function parseMul(){var l=parsePow();for(;;){ws();var o=s[i];if(o==='*'||o==='/'){i++;var r=parsePow();l=arNode(o,l,r)}else return l}}
  function parsePow(){var l=parseUn();for(;;){ws();if(s[i]==='^'){i++;var r=parseUn();l=arNode('^',l,r)}else return l}}
  function arNode(o,a,b){return function(E){var x=toNum(sc(E,a)),y=toNum(sc(E,b));
    if(o==='+')return x+y;if(o==='-')return x-y;if(o==='*')return x*y;if(o==='^')return Math.pow(x,y);
    if(y===0)throw new ErrT('#DIV/0!');return x/y}}
  function parseUn(){ws();
    if(s[i]==='-'){i++;var a=parseUn();return function(E){return -toNum(sc(E,a))}}
    if(s[i]==='+'){i++;return parseUn()}
    var p=parsePrim();ws();
    while(s[i]==='%'){i++;var q=p;p=(function(q){return function(E){return toNum(sc(E,q))/100}})(q);ws()}
    return p;}
  function parseArgs(){var args=[];ws();
    if(s[i]===')'){i++;return args}
    for(;;){ws();
      if(s[i]===','||s[i]===')'){args.push(function(){return null})}   // empty argument
      else args.push(parseCmp());
      ws();if(s[i]===','){i++;continue}
      if(s[i]===')'){i++;return args}
      throw new Error('formula syntax at '+i+': '+src)}}
  var REFRE=/^(\$?)([A-Z]{1,3})(\$?)(\d+)/;
  function refAt(sheet){
    var m=REFRE.exec(s.slice(i));if(!m)return null;i+=m[0].length;
    var c=colNum(m[2]),r=parseInt(m[4],10);if(!m[1])c+=dc;if(!m[3])r+=dr;
    var a={r:r,c:c};ws();
    if(s[i]===':'){i++;var m2=REFRE.exec(s.slice(i));if(!m2)throw new Error('range '+src);i+=m2[0].length;
      var c2=colNum(m2[2]),r2=parseInt(m2[4],10);if(!m2[1])c2+=dc;if(!m2[3])r2+=dr;
      return function(E){return new Rng(E.sheet(sheet),r,c,r2,c2)}}
    return function(E){return new Rng(E.sheet(sheet),a.r,a.c,a.r,a.c)}
  }
  function parsePrim(){ws();var ch=s[i];
    if(ch==='$'){var rr=refAt(shName);if(rr)return rr}
    if(ch==='('){i++;var e=parseCmp();ws();if(s[i]!==')')throw new Error('missing ) '+src);i++;return e}
    if(ch==='"'){var j=i+1,o='';for(;;){if(j>=s.length)throw new Error('quote '+src);if(s[j]==='"'){if(s[j+1]==='"'){o+='"';j+=2;continue}break}o+=s[j++]}
      i=j+1;return function(){return o}}
    if(/[0-9.]/.test(ch)){var m=/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(s.slice(i));i+=m[0].length;var n=parseFloat(m[0]);return function(){return n}}
    if(ch==="'"){var j2=i+1,nm='';for(;;){if(s[j2]==="'"){if(s[j2+1]==="'"){nm+="'";j2+=2;continue}break}nm+=s[j2++]}
      i=j2+1;if(s[i]!=='!')throw new Error('sheet ref '+src);i++;return refAt(nm)}
    var m3=/^([A-Za-z_][A-Za-z0-9_.]*)/.exec(s.slice(i));
    if(m3){var id=m3[1];
      if(s[i+id.length]==='('){i+=id.length+1;var args=parseArgs(),fn=FN[id.toUpperCase()];if(!fn)throw new Error('unknown function '+id);
        return function(E){return fn(E,args)}}
      if(s[i+id.length]==='!'){i+=id.length+1;return refAt(id)}
      var up=id.toUpperCase();
      if(up==='TRUE'||up==='FALSE'){i+=id.length;var bv=up==='TRUE';return function(){return bv}}
      var r2=refAt(shName);if(r2)return r2;
    }
    throw new Error('cannot parse '+src+' at '+i);}
  var root=parseCmp();ws();if(i<s.length)throw new Error('trailing text in '+src);
  return root;
}
/* scalar value of a node (dereferences single-cell ranges, throws errors) */
function sc(E,node){var v=node(E);
  if(v instanceof Rng){if(!v.single())throw VAL();v=E.cell(v.sh,v.r1,v.c1)}
  if(isErr(v))throw v;return v}
function scRaw(E,node){var v=node(E);if(v instanceof Rng){if(!v.single())throw VAL();v=E.cell(v.sh,v.r1,v.c1)}return v}
function rg(E,node){var v=node(E);if(!(v instanceof Rng))throw VAL();return v}
function each(E,R,fn){for(var r=R.r1;r<=R.r2;r++)for(var c=R.c1;c<=R.c2;c++)fn(E.cell(R.sh,r,c),r,c)}

/* ---------- functions ---------- */
var FN={
  IF:function(E,a){var c=sc(E,a[0]),t=(typeof c==='string')?(function(){throw VAL()})():!!c;
    if(t)return a.length>1?scRaw(E,a[1]):true;return a.length>2?scRaw(E,a[2]):false},
  IFERROR:function(E,a){try{var v=scRaw(E,a[0]);if(isErr(v))return scRaw(E,a[1]);return v}catch(x){if(isErr(x))return scRaw(E,a[1]);throw x}},
  AND:function(E,a){var res=true;a.forEach(function(n){var v=n(E);
    if(v instanceof Rng)each(E,v,function(x){if(isErr(x))throw x;if(typeof x==='number'||typeof x==='boolean')res=res&&!!x});
    else{if(isErr(v))throw v;res=res&&!!(typeof v==='string'?(function(){throw VAL()})():v)}});return res},
  OR:function(E,a){var res=false;a.forEach(function(n){var v=n(E);
    if(v instanceof Rng)each(E,v,function(x){if(isErr(x))throw x;if(typeof x==='number'||typeof x==='boolean')res=res||!!x});
    else{if(isErr(v))throw v;res=res||!!(typeof v==='string'?(function(){throw VAL()})():v)}});return res},
  NOT:function(E,a){return !sc(E,a[0])},
  ISNUMBER:function(E,a){var v=scRaw(E,a[0]);return typeof v==='number'},
  ISBLANK:function(E,a){var v=scRaw(E,a[0]);return v===null||v===undefined},
  LEFT:function(E,a){var t=genStr(sc(E,a[0])),n=a.length>1?toNum(sc(E,a[1])):1;if(n<0)throw VAL();return t.slice(0,n)},
  LEN:function(E,a){return genStr(sc(E,a[0])).length},
  UPPER:function(E,a){return genStr(sc(E,a[0])).toUpperCase()},
  LOWER:function(E,a){return genStr(sc(E,a[0])).toLowerCase()},
  TRIM:function(E,a){return genStr(sc(E,a[0])).replace(/\s+/g,' ').trim()},
  ROUND:function(E,a){var x=toNum(sc(E,a[0])),d=toNum(sc(E,a[1])),p=Math.pow(10,d);return Math.round(x*p+(x<0?-1e-9:1e-9))/p},
  ABS:function(E,a){return Math.abs(toNum(sc(E,a[0])))},
  TODAY:function(E){return E.today()},
  TEXT:function(E,a){var v=sc(E,a[0]),f=genStr(sc(E,a[1]));if(typeof v==='string')return v;return fmtNum(toNum(v),f)},
  SUM:function(E,a){var t=0;a.forEach(function(n){var v=n(E);
    if(v instanceof Rng)each(E,v,function(x){if(isErr(x))throw x;if(typeof x==='number')t+=x});else t+=toNum(v)});return t},
  MAX:function(E,a){var t=null;a.forEach(function(n){var v=n(E);
    if(v instanceof Rng)each(E,v,function(x){if(isErr(x))throw x;if(typeof x==='number'&&(t===null||x>t))t=x});else{var y=toNum(v);if(t===null||y>t)t=y}});return t===null?0:t},
  MIN:function(E,a){var t=null;a.forEach(function(n){var v=n(E);
    if(v instanceof Rng)each(E,v,function(x){if(isErr(x))throw x;if(typeof x==='number'&&(t===null||x<t))t=x});else{var y=toNum(v);if(t===null||y<t)t=y}});return t===null?0:t},
  COUNT:function(E,a){var t=0;a.forEach(function(n){var v=n(E);
    if(v instanceof Rng)each(E,v,function(x){if(typeof x==='number')t++});else if(typeof v==='number')t++});return t},
  COUNTA:function(E,a){var t=0;a.forEach(function(n){var v=n(E);
    if(v instanceof Rng)each(E,v,function(x){if(x!==null&&x!==undefined)t++});else t++});return t},
  COUNTIF:function(E,a){var R=rg(E,a[0]),f=mkCrit(sc(E,a[1])),t=0;each(E,R,function(x){if(f(x))t++});return t},
  COUNTIFS:function(E,a){var rs=[],fs=[],i;
    for(i=0;i<a.length;i+=2){rs.push(rg(E,a[i]));fs.push(mkCrit(sc(E,a[i+1])))}
    var R0=rs[0],h=R0.r2-R0.r1,w=R0.c2-R0.c1,t=0,j,ok,y,x;
    for(y=0;y<=h;y++)for(x=0;x<=w;x++){ok=true;
      for(j=0;j<rs.length&&ok;j++){if(rs[j].r2-rs[j].r1!==h||rs[j].c2-rs[j].c1!==w)throw VAL();ok=fs[j](E.cell(rs[j].sh,rs[j].r1+y,rs[j].c1+x))}
      if(ok)t++}
    return t},
  SUMIF:function(E,a){var R=rg(E,a[0]),f=mkCrit(sc(E,a[1])),S=a.length>2?rg(E,a[2]):R,t=0;
    for(var r=R.r1;r<=R.r2;r++)for(var c=R.c1;c<=R.c2;c++)if(f(E.cell(R.sh,r,c))){var v=E.cell(S.sh,S.r1+r-R.r1,S.c1+c-R.c1);if(typeof v==='number')t+=v}
    return t},
  MAXIFS:function(E,a){var M=rg(E,a[0]),rs=[],fs=[],i;
    for(i=1;i<a.length;i+=2){rs.push(rg(E,a[i]));fs.push(mkCrit(sc(E,a[i+1])))}
    var h=M.r2-M.r1,w=M.c2-M.c1,best=null,y,x,j,ok;
    for(y=0;y<=h;y++)for(x=0;x<=w;x++){ok=true;
      for(j=0;j<rs.length&&ok;j++)ok=fs[j](E.cell(rs[j].sh,rs[j].r1+y,rs[j].c1+x));
      if(ok){var v=E.cell(M.sh,M.r1+y,M.c1+x);if(typeof v==='number'&&(best===null||v>best))best=v}}
    return best===null?0:best},
  MATCH:function(E,a){var x=sc(E,a[0]),R=rg(E,a[1]),mt=a.length>2?toNum(sc(E,a[2])):1,vs=[];
    each(E,R,function(v){vs.push(v)});
    if(mt===0){
      if(x===null||x==='')throw N_A();
      var re=typeof x==='string'&&/[*?~]/.test(x)?wild(x):null;
      for(var i=0;i<vs.length;i++){var v=vs[i];
        if(re){if(typeof v==='string'&&re.test(v))return i+1}
        else if(v!==null&&v!==undefined&&typeof v===typeof x&&cmp(v,x)===0)return i+1}
      throw N_A();}
    var pos=-1;
    for(var j=0;j<vs.length;j++){var w=vs[j];if(w===null||w===undefined||tp(w)!==tp(x))continue;var c=cmp(w,x);
      if(mt>0){if(c<=0)pos=j;else break}else{if(c>=0)pos=j;else break}}
    if(pos<0)throw N_A();return pos+1},
  INDEX:function(E,a){var R=rg(E,a[0]),r=a.length>1?toNum(sc(E,a[1])):0,c=a.length>2?toNum(sc(E,a[2])):0,h=R.r2-R.r1+1,w=R.c2-R.c1+1;
    if(a.length===2&&h===1&&w>1){c=r;r=1}else if(a.length===2&&w===1){c=1}
    if(a.length===2&&h>1&&w>1){c=1}
    if(r<1||c<1||r>h||c>w){if(r===0&&c===0)return E.cell(R.sh,R.r1,R.c1);throw new ErrT('#REF!')}
    return E.cell(R.sh,R.r1+r-1,R.c1+c-1)}
};

/* ---------- workbook ---------- */
function Book(tpl,data){
  var self=this;this.names=tpl.order;this.shs={};this.memo={};this.cfc={};
  tpl.sheets.forEach(function(S,idx){
    var o={name:S.name,idx:idx,S:S,vals:{},src:{},fn:{},data:{},rows:S.rows,cols:S.cols};
    Object.keys(S.v).forEach(function(k){var p=k.split(',');o.vals[K(+p[0],+p[1])]=S.v[k]});
    Object.keys(S.f).forEach(function(k){var p=k.split(',');o.src[K(+p[0],+p[1])]=S.f[k]});
    self.shs[S.name]=o;self.memo[S.name]={};});
  if(data)this.load(data);
  this._today=null;this._busy={};
}
Book.prototype.load=function(data){var self=this;
  Object.keys(this.shs).forEach(function(n){self.shs[n].data={}});
  Object.keys(data||{}).forEach(function(n){var sh=self.shs[n];if(!sh)return;var d=data[n];
    Object.keys(d).forEach(function(k){var p=k.split(',');sh.data[K(+p[0],+p[1])]=d[k]})});
  this.recalc();};
Book.prototype.recalc=function(){var self=this;this.names.forEach(function(n){self.memo[n]={}});this._today=null};
Book.prototype.sheet=function(n){var s=this.shs[n];if(!s)throw new ErrT('#REF!');return s};
Book.prototype.today=function(){if(this._today===null){var t=Date.now()+5.5*3600e3;this._today=Math.floor(t/864e5)+25569}return this._today};
Book.prototype.set=function(name,r,c,v){var sh=this.shs[name],k=K(r,c);
  if(v===null||v===undefined||v==='')delete sh.data[k];else sh.data[k]=v;this.recalc()};
Book.prototype.isFormula=function(name,r,c){return this.shs[name].src[K(r,c)]!==undefined};
/* value of a cell: constants, typed data, or calculated */
Book.prototype.cell=function(sh,r,c){
  var k=K(r,c),d=sh.data[k];if(d!==undefined)return d;
  var v=sh.vals[k];if(v!==undefined)return v;
  var src=sh.src[k];if(src===undefined)return null;
  var M=this.memo[sh.name],m=M[k];if(m!==undefined)return m===BUSY?new ErrT('#CIRC!'):m;
  M[k]=BUSY;var res;
  try{var f=sh.fn[k];if(!f){f=sh.fn[k]=compile(src,sh.name,0,0)}
    res=f(this);if(res instanceof Rng){res=res.single()?this.cell(res.sh,res.r1,res.c1):VAL()}
    if(res===null||res===undefined)res=0;}
  catch(x){if(isErr(x))res=x;else{res=new ErrT('#NAME?');if(typeof console!=='undefined')console.error('formula error',sh.name,colName(c)+r,src,x)}}
  M[k]=res;return res;};
var BUSY={busy:1};
Book.prototype.get=function(name,r,c){return this.cell(this.shs[name],r,c)};
/* the list of values behind a dropdown ("Lists!$A$2:$A$19") */
Book.prototype.listValues=function(ref){
  var m=/^(?:'([^']+)'|([A-Za-z0-9_]+))!\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/.exec(ref);if(!m)return [];
  var sh=this.sheet(m[1]||m[2]),out=[],c1=colNum(m[3]),r1=+m[4],c2=colNum(m[5]),r2=+m[6];
  for(var r=r1;r<=r2;r++)for(var c=c1;c<=c2;c++){var v=this.cell(sh,r,c);if(v!==null&&v!==''&&!isErr(v))out.push(v)}
  return out;};
/* conditional-format colour for a cell, or null */
Book.prototype.cfFor=function(name,r,c,only){
  var sh=this.shs[name],rules=only||sh.S.cf,v=null,got=false,val=this.cell(sh,r,c);
  for(var i=0;i<rules.length;i++){var R=rules[i];if(!inSq(R.sq,r,c))continue;
    var ok=false;
    if(R.t==='cellIs'){var a=litVal(R.f[0]),op=R.op;if(a===undefined)continue;
      var same=(typeof val===typeof a),cc=same?cmp(val,a):0;
      ok=op==='equal'?same&&cc===0:op==='notEqual'?!(same&&cc===0):!same?false:op==='greaterThan'?cc>0:op==='lessThan'?cc<0:op==='greaterThanOrEqual'?cc>=0:op==='lessThanOrEqual'?cc<=0:false;}
    else if(R.t==='expression'){var tl=topLeft(R.sq[0]);
      try{var key=R.f[0]+'|'+(r-tl.r)+'|'+(c-tl.c),fn=this.cfc[key]||(this.cfc[key]=compile(R.f[0],name,r-tl.r,c-tl.c));ok=!!sc(this,fn)}catch(x){ok=false}}
    if(ok){return R}
  }
  return null;};
function litVal(f){if(f===undefined)return undefined;if(f[0]==='"')return f.slice(1,-1).replace(/""/g,'"');var n=Number(f);return isNaN(n)?undefined:n}
function topLeft(sq){var m=/^([A-Z]+)(\d+)/.exec(sq);return {c:colNum(m[1]),r:+m[2]}}
var sqCache={};
function inSq(list,r,c){
  for(var i=0;i<list.length;i++){var s=list[i],b=sqCache[s];
    if(!b){var m=/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(s);if(!m)continue;
      b=sqCache[s]=[+m[2],colNum(m[1]),m[3]?+m[4]:+m[2],m[3]?colNum(m[3]):colNum(m[1])]}
    if(r>=b[0]&&r<=b[2]&&c>=b[1]&&c<=b[3])return true}
  return false}
/* typed text -> stored value (number, date serial or text) */
function parseInput(txt,nf){
  var t=txt.trim();if(t==='')return null;
  var fmt=nf||'General';
  if(/^[-+]?\d+(\.\d+)?$/.test(t.replace(/,/g,'')) && !/^0\d/.test(t)){var n=Number(t.replace(/,/g,''));
    if(/%/.test(fmt)&&!/^.*%$/.test(t))return n>1||n<-1?n/100:n; return n}
  if(/^[-+]?\d+(\.\d+)?%$/.test(t))return Number(t.slice(0,-1))/100;
  if(isDateFmt(splitSections(fmt)[0])){var d=parseDate(t);if(d!==null)return d}
  return txt;
}
function parseDate(t){
  var m=/^(\d{1,2})[-\/ .](\d{1,2}|[A-Za-z]{3,9})[-\/ .](\d{2,4})$/.exec(t),d,mo,y;
  if(m){d=+m[1];y=+m[3];if(y<100)y+=2000;
    if(/^\d+$/.test(m[2]))mo=+m[2]-1;else{mo=MON.findIndex(function(x){return x.slice(0,3).toLowerCase()===m[2].slice(0,3).toLowerCase()});if(mo<0)return null}
    return Math.round((Date.UTC(y,mo,d)-Date.UTC(1899,11,30))/864e5)}
  m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);if(m)return Math.round((Date.UTC(+m[1],+m[2]-1,+m[3])-Date.UTC(1899,11,30))/864e5);
  return null;}

return {Book:Book,fmtVal:fmtVal,fmtNum:fmtNum,genStr:genStr,isErr:isErr,parseInput:parseInput,colName:colName,colNum:colNum,K:K,KS:KS,isDateFmt:isDateFmt,compile:compile};
})();
if(typeof module!=='undefined')module.exports=AIFE;
/* AIF / PMS tracker - screen: sheet tabs, editable grid, private shared save (Supabase table aif_sheets). */
var AIF=(function(){
'use strict';
var E=AIFE,K=E.K;
var SLUG=function(n){return n.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')};
var PX=96/72,DEF_H=20,SAVE_MS=900;
var st=null;               // mounted state

function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function me(){try{var s=JSON.parse(localStorage.getItem('tl_session'));return s&&s.user&&s.user.email||''}catch(e){return ''}}
function ago(t){if(!t)return '';var d=new Date(t);if(isNaN(d))return '';return d.toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'})}

/* ---------- styles ---------- */
function bdr(b){if(!b)return '';var w=b[0]==='thick'?3:b[0]==='medium'?2:1,k=b[0]==='dashed'||b[0]==='mediumDashed'?'dashed':b[0]==='dotted'?'dotted':b[0]==='double'?'double':'solid';
  if(b[0]==='double')w=3;return w+'px '+k+' #'+(b[1]||'000000')}
function css(T){
  var o=[];
  T.styles.forEach(function(s,i){
    var r='.xl .xs'+i+'{';
    if(s.b)r+='font-weight:700;';if(s.i)r+='font-style:italic;';if(s.u)r+='text-decoration:underline;';
    r+='font-size:'+((s.sz||11)*1.2).toFixed(1)+'px;';
    if(s.fc)r+='color:#'+s.fc+';';if(s.bg)r+='background:#'+s.bg+';';
    if(s.h)r+='text-align:'+(s.h==='centerContinuous'?'center':s.h==='general'?'left':s.h)+';';
    r+='vertical-align:'+(s.v==='center'?'middle':s.v==='top'?'top':'bottom')+';';
    if(s.w)r+='white-space:pre-wrap;word-break:break-word;';
    if(s['in'])r+='padding-left:'+(s['in']*9+4)+'px;';
    o.push(r+'}');});
  return o.join('\n');
}

/* ---------- sheet view model ---------- */
function mkView(S){
  var V={S:S,name:S.name,rows:S.rows,cols:S.cols,fz:S.fz||[0,0],filters:{},cfCol:{}};
  V.big=S.rows>150;
  V.mg={};V.cov={};
  S.mg.forEach(function(m){V.mg[K(m[0],m[1])]={rs:m[2]-m[0]+1,cs:m[3]-m[1]+1};
    for(var r=m[0];r<=m[2];r++)for(var c=m[1];c<=m[3];c++)if(r!==m[0]||c!==m[1])V.cov[K(r,c)]=1});
  S.cf.forEach(function(R){R.sq.forEach(function(q){var m=/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(q);if(!m)return;
    var c1=E.colNum(m[1]),c2=m[3]?E.colNum(m[3]):c1;for(var c=c1;c<=c2;c++){(V.cfCol[c]=V.cfCol[c]||[]);if(V.cfCol[c].indexOf(R)<0)V.cfCol[c].push(R)}})});
  if(S.af){var m=/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(S.af);if(m)V.af={hr:+m[2],c1:E.colNum(m[1]),c2:E.colNum(m[3]),r2:+m[4]}}
  V.sel={r1:1,c1:1,r2:1,c2:1,ar:1,ac:1};
  V.sx=0;V.sy=0;
  return V;
}
function rowH(V,r){return V.S.rh[r]||DEF_H}
function visRows(V){
  var a=[],r,f=V.filters,keys=Object.keys(f);
  for(r=1;r<=V.rows;r++){
    if(V.af&&r>V.af.hr&&keys.length){var ok=true;
      for(var i=0;i<keys.length&&ok;i++){var c=+keys[i],txt=cellText(V,r,c);ok=f[c][txt]===1}
      if(!ok)continue;}
    a.push(r);}
  return a;
}
function cellText(V,r,c){var v=st.B.get(V.name,r,c),sid=V.S.st[r-1][c-1],nf=st.T.styles[sid].nf;return E.fmtVal(v,nf)}
function layout(V){
  V.vis=visRows(V);V.idx=new Int32Array(V.rows+2).fill(-1);V.vis.forEach(function(r,i){V.idx[r]=i});
  var fzr=V.fz[0],i=0;V.pos=[0];
  V.first=0;while(V.first<V.vis.length&&V.vis[V.first]<=fzr)V.first++;     // vis index of first scrolling row
  for(i=V.first;i<V.vis.length;i++)V.pos.push(V.pos[V.pos.length-1]+rowH(V,V.vis[i]));
  V.total=V.pos[V.pos.length-1];
  V.fzTop=[];var t=0;for(var r=1;r<=fzr;r++){V.fzTop[r]=t;t+=rowH(V,r)}V.fzH=t;
  V.colL=[0];for(var c=1;c<=V.cols;c++)V.colL[c]=V.colL[c-1]+V.S.cw[c-1];V.W=V.colL[V.cols];
  V.fzW=V.colL[V.fz[1]];
}

/* ---------- editing rules ---------- */
var ID_COLS={'Product Master':[1],'Product Notes':[1],'Meeting Log':[1]},HEAD={'Product Master':4,'AMC Master':4,'Product Notes':4,'Meeting Log':4,'Lists':1};
function editable(V,r,c){
  var n=V.name;
  if(n==='Product Card')return r===4&&c===3;
  if(!V.S.input)return false;
  if(r<=HEAD[n]||(ID_COLS[n]||[]).indexOf(c)>=0)return false;
  return !st.B.isFormula(n,r,c);
}
function dvFor(V,r,c){
  var L=V.S.dv;for(var i=0;i<L.length;i++){var d=L[i];
    for(var j=0;j<d.sq.length;j++){var m=/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(d.sq[j]);if(!m)continue;
      var c1=E.colNum(m[1]),c2=m[3]?E.colNum(m[3]):c1,r1=+m[2],r2=m[4]?+m[4]:r1;
      if(r>=r1&&r<=r2&&c>=c1&&c<=c2)return d}}
  return null;
}

/* ---------- drawing ---------- */
function effB(V,r,c,side){          // border on a cell edge, taken from this cell or its neighbour
  var S=V.S.st,s=st.T.styles,own=s[S[r-1][c-1]];
  if(side==='b'){return own.bb||(r<V.rows?s[S[r][c-1]].bt:null)}
  if(side==='r'){return own.br||(c<V.cols?s[S[r-1][c]].bl:null)}
  if(side==='t'){return r===1?own.bt:null}
  return c===1?own.bl:null;
}
function tdHtml(V,r,c,lim){
  lim=lim||V.cols;
  var k=K(r,c);if(V.cov[k])return {h:'',skip:0};
  var S=V.S,sid=S.st[r-1][c-1],sd=st.T.styles[sid],m=V.mg[k],r2=m?r+m.rs-1:r,c2=m?c+m.cs-1:c;
  var v=st.B.get(V.name,r,c),txt=E.fmtVal(v,sd.nf),isn=typeof v==='number';
  var span=1;
  if(txt&&!isn&&!sd.w&&!m&&!E.isErr(v)&&(!sd.h||sd.h==='general'||sd.h==='left')){   // long text runs over empty cells on its right, as in Excel
    var need=txt.length*(sd.sz||11)*1.2*0.56+12,acc=S.cw[c-1],cc=c;
    while(acc<need&&cc<lim){if(V.cov[K(r,cc+1)])break;var nv=st.B.get(V.name,r,cc+1),nsd=st.T.styles[S.st[r-1][cc]];
      if((nv!==null&&nv!=='')||st.B.isFormula(V.name,r,cc+1)||(nsd.bg&&nsd.bg!=='FFFFFF'))break;cc++;acc+=S.cw[cc-1]}
    span=cc-c+1;if(span>1){r2=r;c2=c+span-1}}
  var style=[],cls='xs'+sid;
  var bb=effB(V,r2,c,'b'),br=effB(V,r,c2,'r'),bt=effB(V,r,c,'t'),bl=effB(V,r,c,'l');
  if(bb)style.push('border-bottom:'+bdr(bb));if(br)style.push('border-right:'+bdr(br));if(bt)style.push('border-top:'+bdr(bt));if(bl)style.push('border-left:'+bdr(bl));
  if(!sd.h||sd.h==='general'){if(isn)style.push('text-align:right');else if(E.isErr(v)||typeof v==='boolean')style.push('text-align:center')}
  var rules=V.cfCol[c];
  if(rules){var R=st.B.cfFor(V.name,r,c,rules);if(R){if(R.bg)style.push('background:#'+R.bg);if(R.fc)style.push('color:#'+R.fc);if(R.b)style.push('font-weight:700')}}
  var fr=r<=V.fz[0],fc=c<=V.fz[1];
  if(fr||fc){style.push('position:sticky');if(fr)style.push('top:'+V.fzTop[r]+'px');if(fc)style.push('left:'+V.colL[c-1]+'px');
    cls+=(fr&&fc?' xz3':fr?' xz2':' xz1');if(!sd.bg)style.push('background:#fff')}
  if(V.S.grid)cls+=' xg';
  var hb='';
  if(V.af&&r===V.af.hr&&c>=V.af.c1&&c<=V.af.c2)hb='<b class="xfb'+(V.filters[c]?' on':'')+'" data-fc="'+c+'">&#9662;</b>';
  var ed=editable(V,r,c);if(ed)cls+=' xe';
  return {h:'<td data-r="'+r+'" data-c="'+c+'" class="'+cls+'"'+(m&&m.cs>1?' colspan="'+m.cs+'"':span>1?' colspan="'+span+'"':'')+(m&&m.rs>1?' rowspan="'+m.rs+'"':'')+(style.length?' style="'+style.join(';')+'"':'')+'>'+esc(txt)+hb+'</td>',skip:span>1?span-1:0};
}
function trHtml(V,r){var h='<tr style="height:'+rowH(V,r)+'px">',skip=0;for(var c=1;c<=V.cols;c++){if(skip>0){skip--;continue}var o=tdHtml(V,r,c);h+=o.h;skip=o.skip}return h+'</tr>'}
function draw(V,force){
  var box=st.box,sc=st.sc;
  if(!V.S.input){drawCards(V);return}
  var top=sc.scrollTop,h=sc.clientHeight,i0=0,i1=V.vis.length-1-V.first;
  if(V.big){
    var y0=Math.max(0,top-V.fzH),y1=y0+h;
    // binary search first visible scrolling row
    var lo=0,hi=V.pos.length-1;while(lo<hi){var mid=(lo+hi)>>1;if(V.pos[mid+1]<=y0)lo=mid+1;else hi=mid}
    i0=lo;var j=i0;while(j<V.pos.length-1&&V.pos[j]<y1)j++;i1=j;
    var n=V.vis.length-V.first-1,a=Math.max(0,i0-14),b=Math.min(n,i1+14);
    if(!force&&V.win&&V.win[0]<=Math.max(0,i0-3)&&V.win[1]>=Math.min(n,i1+3))return;
    i0=a;i1=b;V.win=[i0,i1];
  }else V.win=[0,i1];
  var h2='<colgroup>'+V.S.cw.map(function(w){return '<col style="width:'+w+'px">'}).join('')+'</colgroup><tbody>';
  for(var r=1;r<=V.fz[0];r++)h2+=trHtml(V,r);
  if(V.big){h2+='<tr class="xsp" style="height:'+V.pos[i0]+'px"><td colspan="'+V.cols+'"></td></tr>'}
  for(var i=i0;i<=i1&&V.first+i<V.vis.length;i++)h2+=trHtml(V,V.vis[V.first+i]);
  if(V.big){h2+='<tr class="xsp" style="height:'+Math.max(0,V.total-V.pos[Math.min(i1+1,V.pos.length-1)])+'px"><td colspan="'+V.cols+'"></td></tr>'}
  box.innerHTML='<table class="xl" style="width:'+V.W+'px">'+h2+'</tbody></table>';
  box.style.width=V.W+'px';
  paintSel(V);
}

/* ---------- summary sheets: one card per section, split at the dark header bands ---------- */
function isBand(V,r){
  for(var c=1;c<=V.cols;c++){var m=V.mg[K(r,c)];if(!m||m.cs<5)continue;
    var sd=st.T.styles[V.S.st[r-1][c-1]];if(!sd.bg||st.B.isFormula(V.name,r,c))continue;
    var v=st.B.get(V.name,r,c);if(v==null||v==='')continue;
    var h=sd.bg,lum=(parseInt(h.substr(0,2),16)*299+parseInt(h.substr(2,2),16)*587+parseInt(h.substr(4,2),16)*114)/255000;
    if(lum<0.45)return true}
  return false;
}
function darkBg(h){return !!h&&(parseInt(h.substr(0,2),16)*299+parseInt(h.substr(2,2),16)*587+parseInt(h.substr(4,2),16)*114)/255000<0.6}
function rowBlank(V,r){
  for(var c=1;c<=V.cols;c++){var sd=st.T.styles[V.S.st[r-1][c-1]];
    if(darkBg(sd.bg))return false;
    var v=st.B.get(V.name,r,c);if(v!=null&&v!==''&&sd.fc!=='BBBBBB')return false}
  return true;
}
function sectionCols(V,rows){
  var c1=999,c2=0;
  rows.forEach(function(r){for(var c=1;c<=V.cols;c++){var sd=st.T.styles[V.S.st[r-1][c-1]];
    if(sd.fc==='BBBBBB')continue;
    var v=st.B.get(V.name,r,c),has=(v!=null&&v!=='')||darkBg(sd.bg);if(!has)continue;
    var m=V.mg[K(r,c)],e=m?c+m.cs-1:c;if(c<c1)c1=c;if(e>c2)c2=e}});
  return c1>c2?null:[c1,c2];
}
function drawCards(V){
  var box=st.box,vis=V.vis,secs=[],cur=[],i,r;
  for(i=0;i<vis.length;i++){r=vis[i];if(isBand(V,r)&&cur.length&&!isBand(V,cur[cur.length-1])){secs.push(cur);cur=[]}cur.push(r)}
  if(cur.length)secs.push(cur);
  var fzs=V.fz;V.fz=[0,0];var h='';
  secs=secs.map(function(rows){var out=[],run=0;rows.forEach(function(r){if(rowBlank(V,r)){run++;if(run>1)return}else run=0;out.push(r)});return out});   // long runs of empty rows (unused list rows) collapse to one
  var ranges=secs.map(function(rows){while(rows.length&&rowBlank(V,rows[rows.length-1]))rows=rows.slice(0,-1);while(rows.length&&rowBlank(V,rows[0]))rows=rows.slice(1);return rows.length?sectionCols(V,rows):null});
  if(secs.length>1&&!isBand(V,secs[0][0])&&ranges[0]&&ranges[1]){   // the title block is as wide as the first card under it
    var w0=0,w1=0,k;for(k=ranges[0][0];k<=ranges[0][1];k++)w0+=V.S.cw[k-1];for(k=ranges[1][0];k<=ranges[1][1];k++)w1+=V.S.cw[k-1];
    if(w0<w1)ranges[0]=[Math.min(ranges[0][0],ranges[1][0]),Math.max(ranges[0][1],ranges[1][1])]}
  secs.forEach(function(rows,si){
    while(rows.length&&rowBlank(V,rows[rows.length-1]))rows=rows.slice(0,-1);
    while(rows.length&&rowBlank(V,rows[0]))rows=rows.slice(1);
    if(!rows.length)return;var cr=ranges[si];if(!cr)return;
    var w=0,c;for(c=cr[0];c<=cr[1];c++)w+=V.S.cw[c-1];
    h+='<div class="xcard" data-w="'+w+'"><table class="xl" style="width:100%">';
    var cg='<colgroup>';for(c=cr[0];c<=cr[1];c++)cg+='<col style="width:'+(V.S.cw[c-1]*100/w).toFixed(3)+'%">';      // columns share the card's width, so nothing runs off the page
    h+=cg+'</colgroup><tbody>';
    rows.forEach(function(r){var tr='<tr style="height:'+rowH(V,r)+'px">',skip=0;
      for(var c=cr[0];c<=cr[1];c++){if(skip>0){skip--;continue}var o=tdHtml(V,r,c,cr[1]);tr+=o.h;skip=o.skip}
      h+=tr+'</tr>'});
    h+='</tbody></table></div>';
  });
  V.fz=fzs;
  box.style.width='';box.innerHTML=h;
  layoutCards();paintSel(V);
}
function layoutCards(){      // small cards sit two to a row, big ones take the whole row
  if(!st||!st.box)return;var cs=st.box.querySelectorAll('.xcard');if(!cs.length)return;var W=st.box.clientWidth;
  var run=[];function flush(){if(run.length%2)run.pop();for(var k=0;k<run.length;k++)run[k].classList.add('xhalf');run=[]}
  for(var i=0;i<cs.length;i++){var nat=+cs[i].dataset.w||9999;cs[i].classList.remove('xhalf');
    if(i>0&&nat*0.9<=(W-14)/2)run.push(cs[i]);else flush()}
  flush();
}

function cellEl(r,c){return st.box.querySelector('td[data-r="'+r+'"][data-c="'+c+'"]')}
function paintArrows(V){
  var s=V.sel,r1=Math.min(s.r1,s.r2),r2=Math.max(s.r1,s.r2),c1=Math.min(s.c1,s.c2),c2=Math.max(s.c1,s.c2),i;
  var oldb=st.box.querySelectorAll('.xda');for(i=0;i<oldb.length;i++)oldb[i].remove();
  var arr=[];if(V.touched&&r1===r2&&c1===c2&&editable(V,s.ar,s.ac)&&dvFor(V,s.ar,s.ac))arr.push([s.ar,s.ac]);
  if(V.name==='Product Card'&&!(arr.length&&arr[0][0]===4&&arr[0][1]===3))arr.push([4,3]);   // the product picker always shows its arrow
  if(!st.ed)for(var ai=0;ai<arr.length;ai++){var at=cellEl(arr[ai][0],arr[ai][1]);
    if(at){if(getComputedStyle(at).position==='static')at.style.position='relative';
      var bt=document.createElement('span');bt.className='xda';bt.textContent='\u25BE';bt.title='Choose from list';at.appendChild(bt)}}
}
function paintSel(V){
  if(!V.touched||!V.S.input){var o=st.box.querySelectorAll('td.xa,td.xr');for(var z=0;z<o.length;z++)o[z].classList.remove('xa','xr');paintArrows(V);return}
  var s=V.sel,tds=st.box.querySelectorAll('td.xa,td.xr');
  for(var i=0;i<tds.length;i++)tds[i].classList.remove('xa','xr');
  var r1=Math.min(s.r1,s.r2),r2=Math.max(s.r1,s.r2),c1=Math.min(s.c1,s.c2),c2=Math.max(s.c1,s.c2);
  var all=st.box.querySelectorAll('td[data-r]');
  for(i=0;i<all.length;i++){var t=all[i],r=+t.dataset.r,c=+t.dataset.c;
    if(r===s.ar&&c===s.ac)t.classList.add('xa');
    else if(r>=r1&&r<=r2&&c>=c1&&c<=c2&&(r1!==r2||c1!==c2))t.classList.add('xr')}
  paintArrows(V);
  var info=document.getElementById('aifref');if(info){var v=st.B.get(V.name,s.ar,s.ac);info.textContent=E.colName(s.ac)+s.ar;}
}
function ensure(V,r,c){
  var sc=st.sc,i=V.idx[r];
  if(r>V.fz[0]&&i>=V.first){var y=V.pos[i-V.first],hh=rowH(V,r);
    if(y<sc.scrollTop)sc.scrollTop=y;
    else if(V.fzH+y+hh>sc.scrollTop+sc.clientHeight-18)sc.scrollTop=V.fzH+y+hh-sc.clientHeight+18;}
  if(c>V.fz[1]){var x=V.colL[c-1],w=V.S.cw[c-1];
    if(x<sc.scrollLeft+V.fzW)sc.scrollLeft=Math.max(0,x-V.fzW);
    else if(x+w>sc.scrollLeft+sc.clientWidth-18)sc.scrollLeft=x+w-sc.clientWidth+18;}
}

/* ---------- selection and keys ---------- */
function select(V,r1,c1,r2,c2,ar,ac,noScroll){
  V.sel={r1:r1,c1:c1,r2:r2,c2:c2,ar:ar,ac:ac};V.touched=true;
  if(!noScroll){ensure(V,ar,ac);draw(V,true)}else paintSel(V);
}
function move(V,dr,dc,ext){
  var s=V.sel,r=ext?s.r2:s.ar,c=ext?s.c2:s.ac,i=V.idx[r];
  if(i<0)i=0;i=Math.max(0,Math.min(V.vis.length-1,i+dr));var nr=V.vis[i];
  var nc=Math.max(1,Math.min(V.cols,c+dc));
  if(ext)select(V,s.r1,s.c1,nr,nc,s.ar,s.ac);else select(V,nr,nc,nr,nc,nr,nc);
}
function rng(V){var s=V.sel;return {r1:Math.min(s.r1,s.r2),r2:Math.max(s.r1,s.r2),c1:Math.min(s.c1,s.c2),c2:Math.max(s.c1,s.c2)}}

/* ---------- committing values ---------- */
function setVal(V,r,c,val,rec){
  var n=V.name,k=r+','+c,old=st.B.shs[n].data[K(r,c)];if(old===undefined)old=null;
  if(old===val)return false;
  st.B.set(n,r,c,val);
  if(rec)rec.push({n:n,r:r,c:c,o:old,v:val});
  if(n==='Product Card'){try{localStorage.setItem('tl_aif_pc',val==null?'':String(val))}catch(e){}}
  else{(st.dirty[n]=st.dirty[n]||{})[k]=1;scheduleSave()}
  return true;
}
function applyEdit(V,r,c,txt,rec){
  var sd=st.T.styles[V.S.st[r-1][c-1]],val=E.parseInput(txt,sd.nf);
  var dv=dvFor(V,r,c);
  if(dv&&val!==null&&!dv.warn){var opts=st.B.listValues(dv.f).map(String),hit=opts.filter(function(o){return o.toLowerCase()===String(val).toLowerCase()})[0];
    if(hit===undefined){toast('"'+txt+'" is not in the dropdown. Pick one from the list, or add it on the Lists / AMC Master sheet first.');return false}
    val=hit;}
  return setVal(V,r,c,val,rec);
}
function afterChange(V){layout(V);draw(V,true);status()}
function clearSel(V){
  var q=rng(V),rec=[],n=0;
  for(var r=q.r1;r<=q.r2;r++)for(var c=q.c1;c<=q.c2;c++)if(editable(V,r,c)&&setVal(V,r,c,null,rec))n++;
  if(rec.length){st.undo.push(rec);if(st.undo.length>60)st.undo.shift();afterChange(V)}
}
function undo(){
  var V=st.V,rec=st.undo.pop();if(!rec)return;
  rec.slice().reverse().forEach(function(x){var v=st.V.name===x.n?V:st.views[x.n];setVal(v,x.r,x.c,x.o,null)});
  afterChange(V);
}

/* ---------- in-cell editor ---------- */
function tn_ok(a,b){return a>0||b>0}
function startEdit(V,r,c,init){
  if(!editable(V,r,c)){return}
  var td=cellEl(r,c);if(!td)return;
  endEdit(true);
  var sd=st.T.styles[V.S.st[r-1][c-1]],cur=st.B.shs[V.name].data[K(r,c)];
  var raw=init!=null?init:(cur==null?'':(typeof cur==='number'&&E.isDateFmt((sd.nf||'General').split(';')[0])?E.fmtNum(cur,'dd-mmm-yyyy'):typeof cur==='number'&&/%/.test(sd.nf||'')?String(Math.round(cur*1e6)/1e4)+'%':String(cur)));
  var ta=document.createElement('textarea');ta.className='xed';ta.value=raw;ta.spellcheck=false;
  var w=td.offsetWidth||V.S.cw[c-1],hh=td.offsetHeight||rowH(V,r);
  ta.style.cssText='width:'+w+'px;min-width:'+w+'px;height:'+hh+'px;min-height:'+hh+'px;';   // same size as the cell; it only grows taller if the text needs it
  var dv=dvFor(V,r,c),cs=getComputedStyle(td);
  var tp=0,tl=0;
  if(dv){try{var tn=null,ch=td.childNodes;for(var q=0;q<ch.length;q++)if(ch[q].nodeType===3&&ch[q].nodeValue){tn=ch[q];break}
    if(tn){var rg=document.createRange();rg.selectNodeContents(tn);var rr=rg.getBoundingClientRect(),tr=td.getBoundingClientRect();
      tp=Math.max(0,Math.round(rr.top-tr.top-parseFloat(cs.borderTopWidth||0)));tl=Math.max(0,Math.round(rr.left-tr.left-parseFloat(cs.borderLeftWidth||0)))}}catch(e){}}
  if(dv){   // a list cell keeps its own look: same fill, same text, no white box; typing only filters the list
    if(cs.position==='static')td.style.position='relative';
    ta.className='xed xdv';
    ta.style.cssText='width:100%;height:100%;min-width:0;min-height:0;font:'+cs.font+';color:'+cs.color+';text-align:'+cs.textAlign+';line-height:'+cs.lineHeight+';padding:'+(tn_ok(tp,tl)?tp+'px 0 0 '+tl+'px':cs.padding)+';';
  }
  td.style.overflow='visible';td.style.zIndex=30;td.textContent='';td.appendChild(ta);
  if(dv){var ab=document.createElement('span');ab.className='xda';ab.textContent='\u25BE';td.appendChild(ab)}
  st.ed={V:V,r:r,c:c,ta:ta,td:td};
  ta.focus();if(init!=null)ta.setSelectionRange(raw.length,raw.length);else ta.select();
  if(dv)openDD(dv,ta);
  ta.addEventListener('keydown',function(e){
    if(e.key==='Enter'&&!e.altKey&&!e.shiftKey){e.preventDefault();var ddp=st.dd&&st.dd.querySelector('.on');if(ddp&&dv){ta.value=ddp.dataset.v}endEdit(true);move(V,1,0)}
    else if(e.key==='Tab'){e.preventDefault();endEdit(true);move(V,0,e.shiftKey?-1:1)}
    else if(e.key==='Escape'){e.preventDefault();endEdit(false)}
    else if(e.key==='ArrowDown'&&dv){e.preventDefault();ddMove(1)}else if(e.key==='ArrowUp'&&dv){e.preventDefault();ddMove(-1)}
    else if(e.altKey&&e.key==='Enter'){ta.setRangeText('\n',ta.selectionStart,ta.selectionEnd,'end')}
    e.stopPropagation();});
  ta.addEventListener('input',function(){if(st.dd)filterDD(ta.value);if(!dv){ta.style.height='auto';ta.style.height=Math.max(hh,ta.scrollHeight+2)+'px'}});
  ta.addEventListener('blur',function(){setTimeout(function(){if(st.ed&&st.ed.ta===ta&&!(st.dd&&st.dd.matches(':hover')))endEdit(true)},120)});
}
function endEdit(save){
  var e=st.ed;if(!e)return;st.ed=null;closeDD();
  var txt=e.ta.value;
  if(save){var rec=[];if(applyEdit(e.V,e.r,e.c,txt,rec)&&rec.length){st.undo.push(rec);if(st.undo.length>60)st.undo.shift()}}
  afterChange(e.V);st.sc.focus({preventScroll:true});
}
function openDD(dv,ta){
  closeDD();var opts=st.B.listValues(dv.f);var seen={};opts=opts.filter(function(o){var k=String(o).toLowerCase();if(seen[k])return false;seen[k]=1;return true});
  var d=document.createElement('div');d.className='xdd';d.dataset.all=JSON.stringify(opts.map(String));
  document.body.appendChild(d);st.dd=d;d.style.cssText='position:fixed;z-index:400;left:0;top:0';d.dataset.anchor='1';st.ddTa=ta;renderDD(opts.map(String),ta.value);placeDD();
  if(!st.ddPos){st.ddPos=function(){placeDD()};window.addEventListener('scroll',st.ddPos,true);window.addEventListener('resize',st.ddPos)}
  d.addEventListener('mousedown',function(e){e.preventDefault();var o=e.target.closest('[data-v]');if(!o)return;st.ed.ta.value=o.dataset.v;endEdit(true)});
}
function renderDD(list,cur){var d=st.dd;if(!d)return;d.innerHTML=list.length?list.map(function(o,i){return '<div data-v="'+esc(o)+'" class="'+(o.toLowerCase()===String(cur).toLowerCase()?'on':'')+'">'+esc(o)+'</div>'}).join(''):'<div class="xn">No match</div>'}
function filterDD(q){var d=st.dd;if(!d)return;var all=JSON.parse(d.dataset.all),l=q.toLowerCase();var f=l?all.filter(function(o){return o.toLowerCase().indexOf(l)>=0}):all;renderDD(f,q);placeDD();var first=d.querySelector('[data-v]');if(first&&l)first.classList.add('on')}
function ddMove(dir){var d=st.dd;if(!d)return;var it=[].slice.call(d.querySelectorAll('[data-v]')),i=it.findIndex(function(x){return x.classList.contains('on')});
  if(i>=0)it[i].classList.remove('on');i=Math.max(0,Math.min(it.length-1,i+dir));if(it[i]){it[i].classList.add('on');it[i].scrollIntoView({block:'nearest'})}}
function placeDD(){
  var d=st.dd,ta=st.ddTa;if(!d||!ta)return;var r=ta.getBoundingClientRect(),vh=window.innerHeight,vw=window.innerWidth;
  d.style.minWidth=Math.round(r.width)+'px';d.style.maxHeight='230px';
  var h=Math.min(d.scrollHeight,230),below=vh-r.bottom-8,above=r.top-8,up=below<h&&above>below;
  if(up)d.style.maxHeight=Math.min(230,Math.max(80,above))+'px';else d.style.maxHeight=Math.min(230,Math.max(80,below))+'px';
  var dh=d.offsetHeight,dw=d.offsetWidth;
  d.style.left=Math.max(8,Math.min(r.left,vw-dw-8))+'px';
  d.style.top=(up?Math.max(8,r.top-dh-2):r.bottom+2)+'px';
}
function closeDD(){if(st.dd){st.dd.remove();st.dd=null}st.ddTa=null;if(st.ddPos){window.removeEventListener('scroll',st.ddPos,true);window.removeEventListener('resize',st.ddPos);st.ddPos=null}}

/* ---------- column filters ---------- */
function openFilter(V,c,btn){
  closePop();var r0=V.af.hr+1,cnt={},order=[],r,t;
  var saved=V.filters;V.filters={};var all=[];for(r=r0;r<=V.af.r2;r++){t=cellText(V,r,c);if(!cnt[t]){cnt[t]=0;order.push(t)}cnt[t]++}V.filters=saved;
  order.sort(function(a,b){if(a===''||a==='-')return 1;if(b===''||b==='-')return -1;var na=parseFloat(a),nb=parseFloat(b);if(!isNaN(na)&&!isNaN(nb)&&String(na)===a&&String(nb)===b)return na-nb;return a.toLowerCase()<b.toLowerCase()?-1:1});
  var f=V.filters[c],p=document.createElement('div');p.className='xpop';
  p.innerHTML='<input class="xs" placeholder="Search"><div class="xl2"></div><div class="xb"><button data-a="all">Select all</button><button data-a="none">Clear</button><button class="primary" data-a="ok">Apply</button></div>';
  document.body.appendChild(p);var b=btn.getBoundingClientRect();p.style.left=Math.min(window.innerWidth-250,b.left)+'px';p.style.top=(b.bottom+4)+'px';
  var sel={};order.forEach(function(o){sel[o]=f?f[o]===1:true});
  var list=p.querySelector('.xl2');
  function paint(q){var l=(q||'').toLowerCase();list.innerHTML=order.filter(function(o){return !l||o.toLowerCase().indexOf(l)>=0}).map(function(o){return '<label><input type="checkbox" data-v="'+esc(o)+'"'+(sel[o]?' checked':'')+'> <span>'+(o===''?'(blank)':esc(o))+'</span> <i>'+cnt[o]+'</i></label>'}).join('')}
  paint('');
  p.querySelector('.xs').oninput=function(){paint(this.value)};
  list.onchange=function(e){var i=e.target;if(i.dataset.v!==undefined)sel[i.dataset.v]=i.checked};
  p.querySelector('.xb').onclick=function(e){var a=e.target.dataset.a;if(!a)return;
    if(a==='all'){order.forEach(function(o){sel[o]=true});paint(p.querySelector('.xs').value)}
    else if(a==='none'){order.forEach(function(o){sel[o]=false});paint(p.querySelector('.xs').value)}
    else{var on=order.filter(function(o){return sel[o]});
      if(on.length===order.length)delete V.filters[c];else{V.filters[c]={};on.forEach(function(o){V.filters[c][o]=1})}
      closePop();layout(V);st.sc.scrollTop=0;draw(V,true);status()}};
  st.pop=p;
}
function closePop(){if(st.pop){st.pop.remove();st.pop=null}}

/* ---------- saving ---------- */
function toast(msg){var t=document.getElementById('aiftoast');if(!t)return;t.textContent=msg;t.classList.add('on');clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('on')},4200)}
function status(msg,bad){
  var s=document.getElementById('aifst');if(!s)return;
  var nd=Object.keys(st.dirty).filter(function(n){return Object.keys(st.dirty[n]).length}).length,fl=Object.keys(st.V.filters).length;
  var h=msg?msg:st.saving?'Saving...':nd?'Unsaved changes':st.meta?'All changes saved'+(st.meta.by?' | last edit '+esc(st.meta.by.split('@')[0])+', '+ago(st.meta.at):''):'';
  s.className='aifst'+(bad?' bad':nd||st.saving?' pend':'');
  s.innerHTML=h+(fl?' <a href="#" id="aifclr">Clear filters ('+fl+')</a>':'');
  var c=document.getElementById('aifclr');if(c)c.onclick=function(e){e.preventDefault();st.V.filters={};layout(st.V);draw(st.V,true);status()};
}
function scheduleSave(){status();clearTimeout(st.saveT);st.saveT=setTimeout(flush,SAVE_MS)}
function dataOf(n){var sh=st.B.shs[n],o={};Object.keys(sh.data).forEach(function(k){var kk=+k;o[Math.floor(kk/E.KS)+','+(kk%E.KS)]=sh.data[k]});return o}
async function flush(){
  if(st.saving)return;
  var names=Object.keys(st.dirty).filter(function(n){return Object.keys(st.dirty[n]).length});
  if(!names.length){status();return}
  st.saving=true;status();
  try{
    for(var i=0;i<names.length;i++){var n=names[i],tries=0,done=false;
      while(!done&&tries<3){tries++;
        var snapshot=Object.keys(st.dirty[n]),at=st.ver[n]||null,body={cells:dataOf(n),updated_at:new Date().toISOString(),updated_by:me()},res;
        if(at)res=await st.api('PATCH','?sheet=eq.'+encodeURIComponent(n)+'&updated_at=eq.'+encodeURIComponent(at),body);
        else res=await st.api('POST','',[Object.assign({sheet:n},body)]);
        if(res&&res.length){st.ver[n]=res[0].updated_at;snapshot.forEach(function(k){delete st.dirty[n][k]});st.meta={by:body.updated_by,at:body.updated_at};done=true}
        else{await mergeRemote(n)}                         // somebody else saved first: take theirs, put our edits on top, try again
      }
      if(!done)throw new Error('conflict');
    }
    st.saving=false;if(st.merged){st.merged=false;reapplyLocal();layout(st.V);draw(st.V,true)}status();
  }catch(e){st.saving=false;status(e.message==='denied'?'Not saved: your account is not allowed to edit.':'Not saved, will retry. '+(e.message==='conflict'?'Someone else is editing the same sheet.':'Check your connection.'),true);clearTimeout(st.saveT);st.saveT=setTimeout(flush,8000)}
}
async function mergeRemote(n){
  var rows=await st.api('GET','?select=sheet,cells,updated_at,updated_by&sheet=eq.'+encodeURIComponent(n));
  if(!rows||!rows.length)return;var R=rows[0],mine={},sh=st.B.shs[n];
  Object.keys(st.dirty[n]||{}).forEach(function(k){var p=k.split(',');mine[k]=sh.data[K(+p[0],+p[1])]});
  var data={};Object.keys(R.cells||{}).forEach(function(k){data[k]=R.cells[k]});
  Object.keys(mine).forEach(function(k){if(mine[k]===undefined||mine[k]===null)delete data[k];else data[k]=mine[k]});
  loadSheet(n,data);st.ver[n]=R.updated_at;st.merged=true;
}
function loadSheet(n,cells){
  var sh=st.B.shs[n];sh.data={};Object.keys(cells||{}).forEach(function(k){var p=k.split(',');sh.data[K(+p[0],+p[1])]=cells[k]});st.B.recalc();
}
async function poll(){
  if(!st||document.hidden||st.saving||st.ed)return;
  try{var rows=await st.api('GET','?select=sheet,updated_at,updated_by');var ch=[];
    (rows||[]).forEach(function(r){if(st.ver[r.sheet]&&st.ver[r.sheet]!==r.updated_at&&!Object.keys(st.dirty[r.sheet]||{}).length)ch.push(r.sheet)});
    for(var i=0;i<ch.length;i++){var rr=await st.api('GET','?select=sheet,cells,updated_at,updated_by&sheet=eq.'+encodeURIComponent(ch[i]));
      if(rr&&rr[0]){loadSheet(ch[i],rr[0].cells);st.ver[ch[i]]=rr[0].updated_at;st.meta={by:rr[0].updated_by,at:rr[0].updated_at}}}
    if(ch.length){reapplyLocal();layout(st.V);draw(st.V,true);status();toast('Updated with changes saved by a teammate.')}
  }catch(e){}
}
function reapplyLocal(){try{var v=localStorage.getItem('tl_aif_pc');if(v)st.B.set('Product Card',4,3,v)}catch(e){}}

/* ---------- copy / paste ---------- */
function onCopy(e){
  if(st.ed||document.activeElement!==st.sc)return;
  if(!st.V.S.input)return;      // calculated sheets: the browser copies the text you dragged over
  var V=st.V,q=rng(V),lines=[];
  for(var r=q.r1;r<=q.r2;r++){if(V.idx[r]<0)continue;var l=[];for(var c=q.c1;c<=q.c2;c++)l.push(cellText(V,r,c).replace(/\t|\r?\n/g,' '));lines.push(l.join('\t'))}
  e.clipboardData.setData('text/plain',lines.join('\n'));e.preventDefault();
}
function onPaste(e){
  if(st.ed||document.activeElement!==st.sc)return;
  var V=st.V,t=(e.clipboardData.getData('text/plain')||'').replace(/\r/g,'');if(!t)return;e.preventDefault();
  var rows=t.split('\n');if(rows.length>1&&rows[rows.length-1]==='')rows.pop();
  var s=V.sel,r0=Math.min(s.r1,s.r2),c0=Math.min(s.c1,s.c2),rec=[],ok=0,skip=0,i0=V.idx[r0];
  if(i0<0)return;
  rows.forEach(function(line,i){var r=V.vis[i0+i];if(!r)return;line.split('\t').forEach(function(x,j){var c=c0+j;if(c>V.cols)return;
    if(editable(V,r,c)){if(applyEdit(V,r,c,x,rec))ok++}else skip++})});
  if(rec.length){st.undo.push(rec);afterChange(V)}
  toast(ok?'Pasted '+ok+' cell'+(ok>1?'s':'')+(skip?' ('+skip+' calculated or locked cells skipped)':''):skip?'Those cells are calculated or locked, so nothing was pasted.':'Nothing changed.');
}

/* ---------- mounting ---------- */
function onKey(e){
  if(st.ed)return;var V=st.V,k=e.key,ctrl=e.ctrlKey||e.metaKey;
  if(ctrl&&(k==='z'||k==='Z')){e.preventDefault();undo();return}
  if(ctrl&&(k==='a'||k==='A')){e.preventDefault();select(V,1,1,V.rows,V.cols,V.sel.ar,V.sel.ac,true);return}
  if(ctrl&&(k==='c'||k==='v'||k==='x'))return;
  if(k==='ArrowDown'){e.preventDefault();move(V,1,0,e.shiftKey)}else if(k==='ArrowUp'){e.preventDefault();move(V,-1,0,e.shiftKey)}
  else if(k==='ArrowLeft'){e.preventDefault();move(V,0,-1,e.shiftKey)}else if(k==='ArrowRight'){e.preventDefault();move(V,0,1,e.shiftKey)}
  else if(k==='PageDown'){e.preventDefault();move(V,20,0,e.shiftKey)}else if(k==='PageUp'){e.preventDefault();move(V,-20,0,e.shiftKey)}
  else if(k==='Home'){e.preventDefault();select(V,V.sel.ar,1,V.sel.ar,1,V.sel.ar,1)}
  else if(k==='Tab'){e.preventDefault();move(V,0,e.shiftKey?-1:1)}
  else if(k==='Enter'||k==='F2'){e.preventDefault();if(editable(V,V.sel.ar,V.sel.ac))startEdit(V,V.sel.ar,V.sel.ac);else move(V,1,0)}
  else if(k==='Delete'||k==='Backspace'){e.preventDefault();clearSel(V)}
  else if(k.length===1&&!ctrl&&!e.altKey){if(editable(V,V.sel.ar,V.sel.ac)){e.preventDefault();startEdit(V,V.sel.ar,V.sel.ac,k)}}
}
function wire(){
  var sc=st.sc,drag=false;
  sc.addEventListener('mousedown',function(e){
    var fb=e.target.closest('.xfb');if(fb){e.preventDefault();openFilter(st.V,+fb.dataset.fc,fb);return}
    if(e.target.closest('.xed,.xdd'))return;
    if(!st.V.S.input&&!e.target.closest('.xda,.xfb'))return;   // calculated sheets: normal text selection
    var da=e.target.closest('.xda');if(da){e.preventDefault();var dt=da.closest('td[data-r]');if(dt)startEdit(st.V,+dt.dataset.r,+dt.dataset.c);return}
    var td=e.target.closest('td[data-r]');if(!td){return}
    if(st.ed)endEdit(true);closePop();
    var r=+td.dataset.r,c=+td.dataset.c,V=st.V;
    if(e.shiftKey)select(V,V.sel.ar,V.sel.ac,r,c,V.sel.ar,V.sel.ac,true);else select(V,r,c,r,c,r,c,true);
    drag=true;sc.focus({preventScroll:true});
  });
  sc.addEventListener('mousemove',function(e){if(!drag||!(e.buttons&1))return;var td=e.target.closest('td[data-r]');if(!td)return;
    var V=st.V,r=+td.dataset.r,c=+td.dataset.c;if(V.sel.r2!==r||V.sel.c2!==c){V.sel.r2=r;V.sel.c2=c;paintSel(V)}});
  st.dragOff=function(){drag=false};
  sc.addEventListener('dblclick',function(e){var td=e.target.closest('td[data-r]');if(!td||e.target.closest('.xfb'))return;var V=st.V,r=+td.dataset.r,c=+td.dataset.c;if(editable(V,r,c))startEdit(V,r,c)});
  sc.addEventListener('keydown',onKey);
  var raf=0;sc.addEventListener('scroll',function(){if(raf)return;raf=requestAnimationFrame(function(){raf=0;if(!st.ed&&st.V.big)draw(st.V,false)})});
}
var docWired=false;
function wireDoc(){
  if(docWired)return;docWired=true;
  document.addEventListener('mouseup',function(){if(st&&st.dragOff)st.dragOff()});
  document.addEventListener('copy',function(e){if(alive())onCopy(e)});document.addEventListener('paste',function(e){if(alive())onPaste(e)});
  document.addEventListener('mousedown',function(e){if(alive()&&st.pop&&!e.target.closest('.xpop,.xfb'))closePop()});
  document.addEventListener('visibilitychange',function(){if(alive()&&!document.hidden)poll()});
  window.addEventListener('resize',function(){if(alive()){sizeBox();layoutCards()}});
  window.addEventListener('beforeunload',function(e){if(alive()&&Object.keys(st.dirty).some(function(n){return Object.keys(st.dirty[n]).length})){flush();e.preventDefault();e.returnValue=''}});
}

function sheetHtml(){
  return '<div class="aifbar"><div class="subtabs" id="aiftabs"></div><div id="aifst" class="aifst"></div></div>'+
    '<div class="aifhint" id="aifhint"></div>'+
    '<div class="xlpaper"><div class="xlscroll" id="aifsc" tabindex="0"><div id="aifbox"></div></div></div><div id="aiftoast" class="aiftoast"></div>';
}
function tabsHtml(cur){
  return st.T.order.filter(function(n){return n!=='Read Me'}).map(function(n){var S=st.views[n].S;
    return '<button data-n="'+esc(n)+'" class="'+(n===cur?'on':'')+'" title="'+(S.input?'Type your data here':'Calculated from the other sheets')+'"><i style="background:#'+(S.tab||'9aa3ae')+'"></i>'+esc(n)+'</button>'}).join('');
}
function hintFor(V){
  var n=V.name;
  if(n==='Product Card')return 'Pick a product in the yellow box. Everything else on this card is filled in by itself from the other sheets.';
  if(V.S.input)return n==='Lists'?'Dropdown options used on the other sheets. Add or change an option here and the dropdowns update.':'Type in the white cells. Grey cells are calculated and update by themselves. Copy and paste from Excel works. Ctrl+Z undoes.';
  if(n==='Read Me')return 'How this tracker works.';
  return 'Calculated sheet. It updates as soon as you change the input sheets, so there is nothing to type here.';
}
function show(name){
  var V=st.views[name];st.V=V;st.name=name;
  document.getElementById('aiftabs').innerHTML=tabsHtml(name);
  document.getElementById('aifhint').textContent=hintFor(V);
  if(!V.init){V.init=1;if(V.S.input){var hr=HEAD[name]||1,cc=1;while(cc<=V.cols&&!editable(V,hr+1,cc))cc++;if(cc<=V.cols)V.sel={r1:hr+1,c1:cc,r2:hr+1,c2:cc,ar:hr+1,ac:cc}}}
  st.sc.classList.toggle('xtxt',!V.S.input);st.sc.classList.toggle('xcards',!V.S.input);st.sc.parentNode.classList.toggle('xpg',!V.S.input);sizeBox();setTimeout(sizeBox,60);
  layout(V);st.sc.scrollTop=V.sy||0;st.sc.scrollLeft=V.sx||0;draw(V,true);status();
  st.sc.focus({preventScroll:true});
}
function sizeBox(){var sc=st.sc;if(!sc)return;if(sc.classList.contains('xcards')){sc.style.height='auto';return}   // summary sheets scroll with the page
  var top=sc.getBoundingClientRect().top+(window.pageYOffset||0);sc.style.height=Math.max(380,window.innerHeight-top-26)+'px'}

function setupCard(kind,sql,onSeed){
  var h='<div class="card" style="max-width:820px;margin:20px auto">';
  if(kind==='notable')h+='<h2 style="margin:0 0 6px">One-time setup for the tracker</h2><p class="mut" style="margin:0 0 10px;line-height:1.55">The tracker keeps its data in a private table in your Supabase project, so only approved accounts can read it. Open Supabase, go to <b>SQL Editor</b>, paste this and press <b>Run</b>. Then reload this page.</p><textarea class="aifsql" readonly>'+esc(sql)+'</textarea><p><button id="aifcopy" class="primary">Copy the SQL</button></p>';
  else h+='<h2 style="margin:0 0 6px">Load the tracker data</h2><p class="mut" style="margin:0 0 12px;line-height:1.55">The table is ready but empty. Choose the file <b>aif_seed.json</b> that came with the tracker. It goes straight into your private database and is never published.</p><input type="file" id="aifseed" accept=".json,application/json"><p id="aifmsg" class="mut" style="margin:10px 0 0"></p>';
  return h+'</div>';
}

async function mount(view,opts){
  view.innerHTML='<div class="skel" style="height:420px;margin-top:8px"></div>';
  var tplP=opts.fetchJson('data/aif/tpl.json');
  var rows=null,err=null;
  try{rows=await opts.api('GET','?select=sheet,cells,updated_at,updated_by')}catch(e){err=e.message}
  if(err==='notable'||err==='denied'||err==='signin'){
    view.innerHTML='<h2 style="margin:4px 0 2px">Dashboard</h2>'+(err==='denied'?'<div class="card"><p>This account is not on the approved list for the tracker.</p></div>':setupCard('notable',opts.sql));
    var cp=document.getElementById('aifcopy');if(cp)cp.onclick=function(){var t=document.querySelector('.aifsql');t.select();try{document.execCommand('copy');cp.textContent='Copied'}catch(e){}};return}
  if(err){view.innerHTML='<h2 style="margin:4px 0 2px">Dashboard</h2><div class="card"><p>Could not reach the tracker database. '+esc(err)+'</p></div>';return}
  var T=await tplP;
  var have={};(rows||[]).forEach(function(r){have[r.sheet]=r});
  if(!rows||!rows.length){
    view.innerHTML='<h2 style="margin:4px 0 2px">Dashboard</h2>'+setupCard('seed');
    var inp=document.getElementById('aifseed');
    inp.onchange=async function(){var f=inp.files[0];if(!f)return;var m=document.getElementById('aifmsg');m.textContent='Reading...';
      try{var seed=JSON.parse(await f.text()),names=Object.keys(seed),body=names.map(function(n){return {sheet:n,cells:seed[n],updated_at:new Date().toISOString(),updated_by:me()}});
        if(!names.length)throw new Error('empty file');await opts.api('POST','?on_conflict=sheet',body,'resolution=merge-duplicates,return=representation');
        m.textContent='Loaded '+names.length+' sheets.';setTimeout(function(){mount(view,opts)},400)}
      catch(e){m.textContent='Could not load: '+e.message}};
    return}
  st={T:T,api:opts.api,B:new E.Book(T,null),views:{},dirty:{},ver:{},undo:[],saving:false,meta:null};
  var by=null,at=null;
  T.sheets.forEach(function(S){st.views[S.name]=mkView(S);var r=have[S.name];if(r){st.ver[S.name]=r.updated_at;loadSheetRaw(S.name,r.cells);if(!at||r.updated_at>at){at=r.updated_at;by=r.updated_by}}else if(S.input)st.ver[S.name]=null});
  st.meta=by?{by:by,at:at}:null;reapplyLocal();
  view.innerHTML=sheetHtml();
  var sty=document.createElement('style');sty.textContent=css(T);view.appendChild(sty);
  st.sc=document.getElementById('aifsc');st.box=document.getElementById('aifbox');
  wire();
  document.getElementById('aiftabs').onclick=function(e){var b=e.target.closest('button[data-n]');if(!b)return;st.V.sy=st.sc.scrollTop;st.V.sx=st.sc.scrollLeft;
    if(st.ed)endEdit(true);location.hash='#/tracker/'+SLUG(b.dataset.n)};
  sizeBox();wireDoc();clearInterval(AIF._pt);AIF._pt=setInterval(function(){if(alive())poll()},45000);
  AIF.cur=opts.slug;show(pick(opts.slug));
}
function loadSheetRaw(n,cells){var sh=st.B.shs[n];sh.data={};Object.keys(cells||{}).forEach(function(k){var p=k.split(',');sh.data[K(+p[0],+p[1])]=cells[k]});st.B.recalc()}
function pick(slug){var n=st.T.order.filter(function(x){return x!=='Read Me'&&SLUG(x)===slug})[0];return n||'Dashboard'}
function goto(slug){if(!st||!st.sc||!document.getElementById('aifsc'))return false;if(st.ed)endEdit(true);show(pick(slug));return true}
function alive(){return !!(st&&st.sc&&document.body.contains(st.sc))}
return {mount:mount,goto:goto,alive:alive,slug:SLUG,_pt:0,_st:function(){return st}};
})();
if(typeof window!=='undefined')window.AIF=AIF;
