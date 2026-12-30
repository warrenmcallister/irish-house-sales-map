{
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const eur=n=>'€'+Math.round(n).toLocaleString('en-IE'),shortP=n=>n>=1e6?'€'+(n/1e6).toFixed(n<1e7?2:1).replace(/\.?0+$/,'')+'m':'€'+Math.round(n/1e3)+'k';
const OSM=true,HZ=14,SZ=12; // OSM: live OpenStreetMap tiles (self-hosted copy only). HZ: hexagons below this zoom. SZ: own street files from this zoom
const HASINDEX={{HASINDEX}}; // is data/price-index.json there?
const FIRST=2010,LAST={{LAST}},CUT=[150e3,250e3,350e3,450e3,600e3,900e3];
const band=p=>{let i=0;while(i<6&&p>=CUT[i])i++;return i};
const LEVEL=['Placed at the address','Placed by estate or street','Placed by village, suburb or townland','Placed at town centre','Placed at centre of Eircode area'];
const DEF={from:{{FROM}},to:LAST,county:'',type:'',min:'',max:'',full:true,real:false,again:false,q:'',sort:'d'};
let geo,P,sel=null,tab='S',shown=40,hits=[],byPlace=[],marks=[],cols={},matched=[],current=[];
const years={}; // year -> {pl,co,day,pr,fl,e,a}

// ---------- controls
for(const id of['from','to'])$(id).innerHTML=Array.from({length:LAST-FIRST+1},(_,i)=>`<option>${LAST-i}</option>`).join('');
const steps=[100,150,200,250,300,350,400,450,500,600,700,800,1000,1500,2000,3000];
$('min').innerHTML='<option value="">Any</option>'+steps.map(s=>`<option value="${s*1e3}">${shortP(s*1e3)}</option>`).join('');$('max').innerHTML=$('min').innerHTML;
const IDS=['from','to','county','type','min','max','full','real','again','q','sort'],CHK=new Set(['full','real','again']);
const read=()=>Object.fromEntries(IDS.map(i=>[i,CHK.has(i)?$(i).checked:$(i).value]));
const write=s=>IDS.forEach(i=>{if(s[i]!==undefined)CHK.has(i)?$(i).checked=s[i]:$(i).value=s[i]});
$('realL').hidden=$('realP').hidden=!HASINDEX;write(DEF);$('fd').open=innerWidth>860;
$('key').innerHTML='<b>Median price</b>'+['Under €150k','€150k to €250k','€250k to €350k','€350k to €450k','€450k to €600k','€600k to €900k','€900k and over'].map((t,i)=>`<div><i style="background:var(--c${i})"></i><span>${t}</span><em>${['€0','150k','250k','350k','450k','600k','900k+'][i]}</em></div>`).join('')+'<p id="kn"></p>';

// ---------- map
const map=L.map('map',{zoomSnap:OSM?.5:.25,zoomDelta:1,minZoom:5.5,maxZoom:18,maxBounds:[[50,-14],[57,-2]],attributionControl:false,zoomAnimation:!matchMedia('(prefers-reduced-motion:reduce)').matches});
L.control.attribution({prefix:false}).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, Tailte Éireann').addTo(map);
if(OSM)L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
const HOME=[[51.4,-10.6],[55.4,-5.9]];fitHome();
function fitHome(){map.fitBounds(HOME,{paddingTopLeft:[0,58],paddingBottomRight:[0,innerWidth>860?22:78]})}
const VIEWS={Ireland:HOME,Dublin:[[53.2,-6.46],[53.46,-6.04]],Cork:[[51.82,-8.62],[51.96,-8.3]],Galway:[[53.23,-9.18],[53.33,-8.9]],Limerick:[[52.6,-8.74],[52.71,-8.52]],Waterford:[[52.2,-7.22],[52.29,-7.02]]};
$('jump').innerHTML=Object.keys(VIEWS).map(v=>`<button type="button">${v}</button>`).join('');
$('jump').onclick=e=>{const v=VIEWS[e.target.textContent];if(v&&e.target.tagName==='BUTTON'){if(area){setArea(null);sel=null;apply()}else setSel(null);v===HOME?fitHome():map.fitBounds(v)}};
const ux=lo=>256*(lo/360+.5),uy=la=>{const s=Math.sin(la*Math.PI/180);return 256*(.5-Math.log((1+s)/(1-s))/(4*Math.PI))};
const toU=r=>{const o=new Float64Array(r.length*2);r.forEach((p,i)=>{o[2*i]=ux(p[0]);o[2*i+1]=uy(p[1])});return o};
const probe=document.createElement('i');probe.hidden=true;document.body.append(probe);
const getCols=()=>{for(const k of['bg','ink','soft','land','ni','road','road2','park','sea','line','c0','c1','c2','c3','c4','c5','c6']){probe.style.color=`var(--${k})`;cols[k]=getComputedStyle(probe).color}};
const cv=L.DomUtil.create('canvas','leaflet-zoom-animated');map.getPanes().overlayPane.append(cv);
let drawn=null;
// ---------- street files, one per map cell, fetched as they come into view
const cells=new Map();
function cell(id){let c=cells.get(id);if(c)return c.d;c={d:null};cells.set(id,c);
  fetch(`data/streets/${id}.json`).then(r=>{if(!r.ok)throw 0;return r.json()}).then(rows=>{
    const un=e=>{const o=new Float64Array(e.length);let x=0,y=0,x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(let i=0;i<e.length;i+=2){x+=e[i];y+=e[i+1];const a=o[i]=ux(x/1e5),b=o[i+1]=uy(y/1e5);if(a<x0)x0=a;if(a>x1)x1=a;if(b<y0)y0=b;if(b>y1)y1=b}o.b=[x0,y0,x1,y1];return o};
    c.d={g:rows[0].slice(1).map(un),w:rows[1].slice(1).map(un),r:rows.slice(2).map(r=>({k:r[0],n:r[1],l:r.slice(2).map(un)}))};clearTimeout(cell.t);cell.t=setTimeout(draw,60)}).catch(()=>cells.delete(id));return null}
function along(l,k,o,at){let s=0;for(let i=2;i<l.length;i+=2){const ax=l[i-2]*k-o.x,ay=l[i-1]*k-o.y,bx=l[i]*k-o.x,by=l[i+1]*k-o.y,d=Math.hypot(bx-ax,by-ay);if(s+d>=at){const f=d?(at-s)/d:0;return[ax+(bx-ax)*f,ay+(by-ay)*f]}s+=d}return[l.at(-2)*k-o.x,l.at(-1)*k-o.y]}
const lenOf=l=>{if(!l.len){l.len=0;for(let i=2;i<l.length;i+=2)l.len+=Math.hypot(l[i]-l[i-2],l[i+1]-l[i-1])}return l.len};
const median=a=>{a.sort();const n=a.length;return n?n&1?a[n>>1]:(a[n/2-1]+a[n/2])/2:0};
function priceArr(places){let n=0;for(const p of places)n+=byPlace[p].length;const o=new Float64Array(n);let i=0;for(const p of places)for(const h of byPlace[p])o[i++]=h.y.pr[h.i];return o}
function draw(){
  if(!geo||!P)return;
  const z=map.getZoom(),k=2**z,sz=map.getSize(),pad=sz.multiplyBy(.3).round(),W=sz.x+2*pad.x,H=sz.y+2*pad.y,dpr=Math.min(devicePixelRatio||1,2);
  const tl=map.containerPointToLayerPoint(pad.multiplyBy(-1)).round(),o=map.getPixelOrigin().add(tl);
  cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';L.DomUtil.setPosition(cv,tl);
  drawn={nw:map.layerPointToLatLng(tl),z};
  const c=cv.getContext('2d');c.scale(dpr,dpr);
  const path=r=>{for(let i=0;i<r.length;i+=2){const x=r[i]*k-o.x,y=r[i+1]*k-o.y;i?c.lineTo(x,y):c.moveTo(x,y)}};
  c.lineJoin='round';
  let streets=[];
  if(!OSM){
  c.beginPath();geo.ni.forEach(path);c.fillStyle=cols.ni;c.fill();
  c.beginPath();geo.land.forEach(r=>{path(r);c.closePath()});c.fillStyle=cols.land;c.fill();c.strokeStyle=cols.land;c.lineWidth=1.5;c.stroke();
  if(z<SZ){c.beginPath();geo.lakes.forEach(path);c.fillStyle=cols.sea;c.fill();
    for(const[q,w]of[[1,.8],[0,1.6]])if(q===0||z>8){c.beginPath();geo.roads.forEach(r=>{if(r[0]===q)path(r[1])});c.strokeStyle=q?cols.road:cols.road2;c.lineWidth=z>9?w*1.4:w;c.stroke()}}
  else{const ln=x=>(x/k/256-.5)*360,lt=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/k/256)))*180/Math.PI;
    const X0=o.x/k,Y0=o.y/k,X1=(o.x+W)/k,Y1=(o.y+H)/k,vis=l=>l.b[2]>=X0&&l.b[0]<=X1&&l.b[3]>=Y0&&l.b[1]<=Y1,ds=[];
    for(let i=Math.floor((ln(o.x)+11)/.6);i<=Math.floor((ln(o.x+W)+11)/.6);i++)for(let j=Math.floor((lt(o.y+H)-51)/.36);j<=Math.floor((lt(o.y)-51)/.36);j++)if(geo.cells.has(i+'-'+j)){const d=cell(i+'-'+j);if(d)ds.push(d)}
    for(const[f,col]of[['g',cols.park],['w',cols.sea]]){c.fillStyle=col;for(const d of ds)for(const l of d[f])if(vis(l)){c.beginPath();path(l);c.fill()}}
    c.lineCap='round';const wd=2**((z-14)*.75);
    for(const q of[3,2,1,0]){c.beginPath();for(const d of ds)for(const r of d.r)if(r.k===q)for(const l of r.l)if(vis(l)){path(l);if(r.n&&z>=15)streets.push([r.n,l])}
      c.strokeStyle=q<2?cols.road2:cols.road;c.lineWidth=Math.max([4.5,3.6,2.8,1.9][q]*wd,.7);c.stroke()}
    c.lineCap='butt'}
  }
  // marks
  marks=[];const lx=o.x,ly=o.y;
  if(z<HZ){
    const R=z<7.5?7:z<9?10:13,w=Math.sqrt(3)*R,h=1.5*R,bins=new Map();
    for(let p=0;p<byPlace.length;p++){if(!byPlace[p].length)continue;const X=P.x[p]*k,Y=P.y[p]*k;if(X<lx-R||Y<ly-R||X>lx+W+R||Y>ly+H+R)continue;
      let best,bd=1e9;const r0=Math.round(Y/h);for(let r=r0-1;r<=r0+1;r++){const off=r&1?w/2:0,q=Math.round((X-off)/w),cx=q*w+off,cy=r*h,d=(cx-X)**2+(cy-Y)**2;if(d<bd){bd=d;best=[q+':'+r,cx,cy]}}
      let b=bins.get(best[0]);if(!b)bins.set(best[0],b={x:best[1],y:best[2],r:R,ps:[],hex:1});b.ps.push(p)}
    marks=[...bins.values()];
  }else for(let p=0;p<byPlace.length;p++){const n=byPlace[p].length;if(!n)continue;const X=P.x[p]*k,Y=P.y[p]*k;if(X<lx-40||Y<ly-40||X>lx+W+40||Y>ly+H+40)continue;marks.push({x:X,y:Y,r:Math.min(26,(P.lev[p]?6:4.5)+Math.sqrt(n)*1.2),ps:[p]})}
  for(const m of marks){const a=priceArr(m.ps);m.n=a.length;m.med=median(a)}
  if(z>=HZ)marks.sort((a,b)=>b.r-a.r);
  for(const m of marks){
    const x=m.x-o.x,y=m.y-o.y,on=sel&&sel.ps&&m.ps.some(p=>sel.ps.has(p));c.beginPath();
    if(m.hex){const r=m.r*(m.n<5?.55:m.n<20?.78:.97);for(let i=0;i<6;i++){const a=Math.PI/3*i+Math.PI/6;c.lineTo(x+r*Math.cos(a),y+r*Math.sin(a))}c.closePath()}else c.arc(x,y,m.r,0,7);
    const rough=!m.hex&&P.lev[m.ps[0]]>2;c.globalAlpha=rough?.7:m.hex&&(OSM||z>=11)?.72:1;c.fillStyle=cols['c'+band(m.med)];c.fill();c.globalAlpha=1;
    if(!m.hex||on){c.setLineDash(rough&&!on?[4,3]:[]);c.lineWidth=on?3:1.5;c.strokeStyle=on||rough?cols.ink:cols.bg;c.stroke();c.setLineDash([])}
    if(!m.hex&&m.r>=17){c.font='600 13px "Libre Franklin",Arial';c.textAlign='center';c.textBaseline='middle';const dark=document.documentElement.dataset.theme?document.documentElement.dataset.theme==='dark':matchMedia('(prefers-color-scheme:dark)').matches;const b=band(m.med);c.fillStyle=dark?(b>3?'#1a1817':'#fff'):(b>2?'#fff':'#1a1817');c.fillText(shortP(Math.round(m.med/1e3)*1e3),x,y)}
  }
  if(z<11){c.beginPath();geo.land.forEach(path);c.strokeStyle=cols.ink;c.globalAlpha=.28;c.lineWidth=.8;c.stroke();c.globalAlpha=1}
  // labels
  const zmin=[5,8.5,11,12.5,15],boxes=z>=HZ?marks.filter(m=>m.r>=17).map(m=>[m.x-o.x-m.r,m.y-o.y-m.r,m.x-o.x+m.r,m.y-o.y+m.r]):[];
  c.textBaseline='alphabetic';c.textAlign='center';c.lineWidth=3.5;c.strokeStyle=cols.land;
  if(!OSM)for(const l of geo.labels){if(z<zmin[l.c])break;const x=l.x*k-o.x;let y=l.y*k-o.y;if(x<0||y<0||x>W||y>H)continue;
    const fs=l.c===0?15:l.c===4?13:14;c.font=(l.c<2?'800 ':'600 ')+fs+'px "Libre Franklin",Arial';const tw=c.measureText(l.n).width/2;
    const free=b=>!boxes.some(q=>b[0]<q[2]&&b[2]>q[0]&&b[1]<q[3]&&b[3]>q[1]);let b;
    const dys=z>=HZ?[-10,24,-32,40]:[-6];const dy=dys.find(d=>free(b=[x-tw-3,y+d-fs,x+tw+3,y+d+4]));if(dy===undefined)continue;
    boxes.push(b);c.strokeText(l.n,x,y+dy);c.fillStyle=l.c>2?cols.soft:cols.ink;c.fillText(l.n,x,y+dy)}
  if(streets.length){const done=new Map();c.font='600 13px "Libre Franklin",Arial';c.lineWidth=3;c.fillStyle=cols.soft;c.textBaseline='middle';
    streets.sort((a,b)=>lenOf(b[1])-lenOf(a[1]));
    for(const[n,l]of streets){const len=lenOf(l)*k;if(len<40)break;const tw=c.measureText(n).width+8;if(len<tw)continue;const m=along(l,k,o,len/2);if(m[0]<0||m[1]<0||m[0]>W||m[1]>H)continue;
      if((done.get(n)||[]).some(q=>Math.hypot(q[0]-m[0],q[1]-m[1])<320))continue;
      let a=along(l,k,o,len/2-tw/2),b=along(l,k,o,len/2+tw/2);if(Math.hypot(b[0]-a[0],b[1]-a[1])<tw*.93)continue;if(b[0]<a[0])[a,b]=[b,a];
      const bx=[Math.min(a[0],b[0])-4,Math.min(a[1],b[1])-7,Math.max(a[0],b[0])+4,Math.max(a[1],b[1])+7];if(boxes.some(q=>bx[0]<q[2]&&bx[2]>q[0]&&bx[1]<q[3]&&bx[3]>q[1]))continue;
      boxes.push(bx);(done.get(n)||done.set(n,[]).get(n)).push(m);c.save();c.translate((a[0]+b[0])/2,(a[1]+b[1])/2);c.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));c.strokeText(n,0,0);c.fillText(n,0,0);c.restore()}}
  $('kn').textContent=z<HZ?'Smaller hexagons hold fewer than 20 sales. Zoom in for streets and houses.':'Circle size shows number of sales. Small circles are single addresses or streets. Dashed ones are town or Eircode centres.';
}
map.on('zoomanim',e=>{if(!drawn)return;const s=map.getZoomScale(e.zoom,drawn.z);L.DomUtil.setTransform(cv,map._latLngToNewLayerPoint(drawn.nw,e.zoom,e.center),s)});
let t1;map.on('moveend resize',()=>{draw();clearTimeout(t1);t1=setTimeout(()=>{if(!sel)panel();save()},120)});
new ResizeObserver(()=>map.invalidateSize()).observe($('map'));
const at=e=>{const g=e.containerPoint,q=map.containerPointToLayerPoint(g).add(map.getPixelOrigin());let b=null,bd=1e9;for(const m of marks){const d=Math.hypot(m.x-q.x,m.y-q.y);if(d<Math.max(m.r+3,12)&&d/m.r<bd){bd=d/m.r;b=m}}return b};
const pname=p=>P.name[p]||(byPlace[p][0]?byPlace[p][0].y.a[byPlace[p][0].i]:'Address');
const nameOf=m=>{let b=m.ps[0];for(const p of m.ps)if((P.lev[p]>0)-(P.lev[b]>0)||byPlace[p].length-byPlace[b].length){if(P.lev[p]>0&&!(P.lev[b]>0)||(P.lev[p]>0)===(P.lev[b]>0)&&byPlace[p].length>byPlace[b].length)b=p}return pname(b)+(m.ps.length>1?' area':'')};
map.on('mousemove',e=>{const m=at(e),t=$('tip');cv.style.cursor=m?'pointer':'';t.hidden=!m;if(m){t.innerHTML=`<b>${esc(nameOf(m))}</b><br>Median ${eur(m.med)}<br>${m.n.toLocaleString('en-IE')} sale${m.n>1?'s':''}`;const w=$('map').clientWidth;t.style.left=Math.min(e.containerPoint.x+14,w-t.offsetWidth-6)+'px';t.style.top=Math.max(6,e.containerPoint.y-t.offsetHeight-10)+'px'}});
map.on('mouseout',()=>$('tip').hidden=true);
map.on('click',e=>{const m=at(e);setSel(m?{ps:new Set(m.ps),name:nameOf(m)}:null)});

// ---------- data
async function get(url,label){const r=await fetch(url);if(!r.ok)throw Error(url);const rd=r.body.getReader(),d=new TextDecoder();let s='',n=0;for(;;){const{done,value}=await rd.read();if(done)break;n+=value.length;s+=d.decode(value,{stream:true});$('load').textContent=`${label}, ${(n/1e6).toFixed(1)} MB`}return s+d.decode()}
function parseYear(yr,s){const L=s.split('\n'),n=L.length-1-(L[L.length-1]===''?1:0),y={yr,n,pl:new Int32Array(n),co:new Uint8Array(n),day:new Uint16Array(n),raw:new Float64Array(n),hm:new Int32Array(n),fl:new Uint8Array(n),e:Array(n),a:Array(n)};
  for(let i=0;i<n;i++){const l=L[i+1];let p=0;const f=()=>{const j=l.indexOf(',',p),v=l.slice(p,j);p=j+1;return v};y.pl[i]=+f();y.co[i]=+f();y.day[i]=+f();y.raw[i]=+f();y.fl[i]=+f();y.e[i]=f();const h=f();y.hm[i]=h===''?-1:+h;y.a[i]=l.slice(p)}y.pr=y.raw;return y}
// ---------- today's prices (CSO index) and sale history
let IX=null,homes=null,real=false;const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const ixName=()=>MON[+IX.to.slice(4)-1]+' '+IX.to.slice(0,4);
// index for a county at a month (0 = January 2010); months after the last published one use the last
const ixAt=(co,m)=>{const s=IX.series[IX.county[co]];return s[Math.min(m,s.length-1)]};
function adjusted(y){if(!y.adj)y.adj=y.raw.map((p,i)=>{const s=IX.series[IX.county[y.co[i]]];return p*s[s.length-1]/ixAt(y.co[i],(y.yr-FIRST)*12+new Date(y.yr,0,y.day[i]).getMonth())});return y.adj}
function history(y,i){
  if(!homes||y.hm[i]<0)return'';const d=new Date(y.yr,0,y.day[i]),key=y.yr*1e4+(d.getMonth()+1)*100+d.getDate(),S=homes[y.hm[i]].split(' ').map(s=>{const[t,p,f]=s.split(':').map(Number);return{t,p,f,when:MON[Math.floor(t/100)%100-1]+' '+Math.floor(t/1e4),m:(Math.floor(t/1e4)-FIRST)*12+Math.floor(t/100)%100-1}});
  let me=-1;S.forEach((s,k)=>{if(s.t<=key)me=k});if(me<0)me=0; // a double filing can be dated a little later than the sale it repeats
  const one=s=>`${eur(s.p)} in ${s.when}${s.f&2?' (not full market price)':s.f&4?' (new, before VAT)':''}`,out=[];
  if(me>0){const a=S[me-1],b=S[me],r=b.p/a.p;let t='Previous sale: '+one(a)+'.';
    if(!((a.f|b.f)&2)&&(a.f&4)===(b.f&4)&&r>.25&&r<6){const pc=n=>{const v=Math.round((n-1)*100);return v>0?`up ${v}%`:v<0?`down ${-v}%`:'no change'};const P=pc(r);t+=' '+P[0].toUpperCase()+P.slice(1)+'.';if(IX){const q=ixAt(y.co[i],b.m)/ixAt(y.co[i],a.m);t+=` Prices in the region: ${pc(q)}.`}}
    out.push(t);if(me>1)out.push('Before that: '+S.slice(0,me-1).reverse().map(one).join('; ')+'.')}
  if(me<S.length-1)out.push('Sold again: '+S.slice(me+1).map(one).join('; ')+'.');
  return out.length?`<p class="h">${out.map(esc).join('<br>')}</p>`:''}
const flat=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
let run=0;
async function apply(){
  const me=++run,s=read();let a=+s.from,b=+s.to;if(a>b)[a,b]=[b,a];
  try{for(let y=a;y<=b;y++)if(!years[y]){$('load').hidden=false;const t=await get(`data/sales-${y}.csv`,`Loading ${y} sales`);years[y]=parseYear(y,t);if(me!==run)return}}
  catch(e){$('load').hidden=false;$('load').textContent='Could not load the sales. Reload the page to try again.';return}
  $('load').hidden=true;real=!!(s.real&&IX);for(let yr=a;yr<=b;yr++)years[yr].pr=real?adjusted(years[yr]):years[yr].raw;
  const ci=s.county===''?-1:+s.county,lo=+s.min||0,hi=+s.max||1e15,words=flat(s.q).split(/[\s,]+/).filter(Boolean),eir=flat(s.q).replace(/\s/g,'');
  matched=[];byPlace=Array.from({length:P.n},()=>[]);
  for(let yr=a;yr<=b;yr++){const y=years[yr];if((words.length||area)&&!y.s)y.s=y.a.map(flat);
    for(let i=0;i<y.n;i++){const f=y.fl[i];if(ci>=0&&y.co[i]!==ci||s.full&&f&2||s.again&&y.hm[i]<0||s.type==='n'&&!(f&1)||s.type==='s'&&f&1)continue;const p=y.pr[i];if(p<lo||p>hi)continue;
      if(words.length&&!(eir.length>2&&y.e[i]&&y.e[i].toLowerCase().startsWith(eir))&&!words.every(w=>y.s[i].includes(w)))continue;
      if(area&&!inArea(y.pl[i],y.s[i]))continue;
      const h={y,i};matched.push(h);if(y.pl[i]>=0)byPlace[y.pl[i]].push(h)}}
  if(sel&&sel.ps&&![...sel.ps].some(p=>byPlace[p].length))sel=null;
  draw();panel();save();
}
function setSel(s){sel=s;shown=40;draw();panel();if(s)document.querySelector('aside').scrollTop=0}
const dateOf=h=>new Date(h.y.yr,0,h.y.day[h.i]);
function panel(){
  if(!P)return;
  if(sel&&sel.un)current=matched.filter(h=>h.y.pl[h.i]<0);
  else if(sel)current=[...sel.ps].flatMap(p=>byPlace[p]);
  else{const B=map.getBounds(),x0=ux(B.getWest()),x1=ux(B.getEast()),y0=uy(B.getNorth()),y1=uy(B.getSouth());current=[];byPlace.forEach((l,p)=>{if(l.length&&P.x[p]>=x0&&P.x[p]<=x1&&P.y[p]>=y0&&P.y[p]<=y1)for(const h of l)current.push(h)})}
  $('where').textContent=sel?sel.name:area?`${area.l.n}, sales in view`:'Sales in view';$('clr').hidden=!sel;
  const pr=Float64Array.from(current,h=>h.y.pr[h.i]),med=median(pr);
  $('stat').innerHTML=current.length?`<div><b>${eur(med)}</b><br><span>median ${real?`in ${ixName()} prices`:'price'}</span></div><div><b>${current.length.toLocaleString('en-IE')}</b><br><span>sale${current.length>1?'s':''}</span></div>`:'<span>No sales match here. Move the map or loosen the filters.</span>';
  const un=matched.length-byPlace.reduce((n,l)=>n+l.length,0);$('un').innerHTML=un&&!sel?`${un.toLocaleString('en-IE')} matching sales could not be placed on the map. <button type="button" id="ub">List them</button>`:'';
  const s=$('sort').value;current.sort(s==='d'?(a,b)=>b.y.yr-a.y.yr||b.y.day[b.i]-a.y.day[a.i]:s==='h'?(a,b)=>b.y.pr[b.i]-a.y.pr[a.i]:(a,b)=>a.y.pr[a.i]-b.y.pr[b.i]);
  trend();list();
}
let pts=[];
function trend(){
  const by=new Map(),ys=new Set(current.map(h=>h.y.yr)),yearly=ys.size>3;
  for(const h of current){const k=yearly?h.y.yr:h.y.yr*12+dateOf(h).getMonth();(by.get(k)||by.set(k,[]).get(k)).push(h.y.pr[h.i])}
  const nm=k=>yearly?String(k):new Date(Math.floor(k/12),k%12,1).toLocaleDateString('en-IE',{month:'short',year:'numeric'});
  pts=[...by].sort((a,b)=>a[0]-b[0]).filter(e=>e[1].length>=3).map(([k,v])=>({k,t:nm(k),n:v.length,m:median(Float64Array.from(v))}));
  const sv=$('tr');if(pts.length<2){sv.style.display='none';$('trc').textContent='';return}sv.style.display='';$('trc').textContent=`Median price by ${yearly?'year':'month'}${real?`, in ${ixName()} prices`:''}`;
  const W=sv.clientWidth,H=130,lo=Math.min(...pts.map(p=>p.m)),hi=Math.max(...pts.map(p=>p.m)),sp=hi-lo||1,k0=pts[0].k,k1=pts.at(-1).k;
  for(const p of pts){p.x=10+(W-20)*(p.k-k0)/(k1-k0);p.y=100-70*(p.m-lo)/sp}
  const L=pts.at(-1),F=pts[0],lab=(p,a)=>`<text x="${a==='start'?0:W}" y="${p.y-11}" text-anchor="${a}" style="fill:var(--ink);font-weight:600;stroke:var(--bg);stroke-width:4px;paint-order:stroke">${shortP(p.m)}</text>`;
  sv.setAttribute('viewBox',`0 0 ${W} ${H}`);
  sv.innerHTML=`<line x1="0" x2="${W}" y1="108" y2="108" stroke="var(--line)"/><path d="M${pts.map(p=>p.x.toFixed(1)+' '+p.y.toFixed(1)).join('L')}" fill="none" stroke="var(--claret)" stroke-width="2"/><circle id="dot" cx="${L.x}" cy="${L.y}" r="4.5" fill="var(--claret)" stroke="var(--bg)" stroke-width="2"/>${lab(F,'start')}${lab(L,'end')}<text x="0" y="126">${F.t}</text><text x="${W}" y="126" text-anchor="end">${L.t}</text>`;
}
$('tr').onpointermove=e=>{if(!pts.length)return;const x=e.clientX-$('tr').getBoundingClientRect().left,p=pts.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a);$('dot').setAttribute('cx',p.x);$('dot').setAttribute('cy',p.y);$('trc').textContent=`${p.t}: median ${eur(p.m)}, ${p.n.toLocaleString('en-IE')} sales`};
$('tr').onpointerleave=()=>trend();
function list(){
  $('tS').setAttribute('aria-pressed',tab==='S');$('tC').setAttribute('aria-pressed',tab==='C');$('sort').hidden=tab!=='S';
  if(tab==='C'){const g=geo.countyNames.map(()=>[]);for(const h of matched)g[h.y.co[h.i]].push(h.y.pr[h.i]);
    const r=g.map((v,i)=>({i,n:v.length,m:median(Float64Array.from(v))})).filter(c=>c.n).sort((a,b)=>b.m-a.m),mx=Math.max(...r.map(c=>c.m));
    $('list').innerHTML='<p style="font-size:14px;color:var(--soft);margin:4px 0 8px">Median price and number of sales, for your filters</p>'+r.map(c=>`<button type="button" class="c" data-c="${c.i}"><span>${esc(geo.countyNames[c.i])}</span><span><i style="width:${c.m/mx*100}%"></i></span><span><b>${shortP(c.m)}</b> (${c.n.toLocaleString('en-IE')})</span></button>`).join('');return}
  $('list').innerHTML=current.slice(0,shown).map((h,j)=>{const{y,i}=h,f=y.fl[i],p=y.pl[i],q=y.a[i]+', '+geo.countyNames[y.co[i]]+(y.e[i]?' '+y.e[i]:'');
    const notes=[real?`Estimate. Sold for ${eur(y.raw[i])}`:'',f&1?'New home'+(f&4?', price excludes VAT':''):'',f&2?'Not full market price':'',p>=0?LEVEL[P.lev[p]]:'Not placed on the map'].filter(Boolean).join('. ');
    return`<div class="s"><b>${eur(y.pr[i])}</b><time>${dateOf(h).toLocaleDateString('en-IE',{day:'numeric',month:'short',year:'numeric'})}</time><p>${esc(y.a[i])}${y.e[i]?', '+esc(y.e[i].slice(0,3)+' '+y.e[i].slice(3)):''}</p><small>${notes}</small>${history(y,i)}<div>${p>=0?`<button type="button" data-j="${j}">Show on map</button>`:''}<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" target="_blank" rel="noopener">Look up address</a></div></div>`}).join('')+(current.length>shown?'<button type="button" class="more" id="mo">Show more</button>':'');
}
$('list').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='mo'){shown+=60;list()}
  else if(b.dataset.j){const h=current[b.dataset.j],p=h.y.pl[h.i];map.setView([P.la[p],P.lo[p]],Math.max(map.getZoom(),P.lev[p]<2?16.5:15));setSel({ps:new Set([p]),name:pname(p)});if(innerWidth<=860)$('map').scrollIntoView({block:'center'})}
  else if(b.dataset.c){$('county').value=b.dataset.c;setArea(null);toCounty();apply()}};
$('un').onclick=e=>{if(e.target.id==='ub'){tab='S';setSel({un:1,name:'Sales not placed on the map'})}};
$('clr').onclick=()=>setSel(null);$('tS').onclick=()=>{tab='S';list()};$('tC').onclick=()=>{tab='C';list()};$('sort').onchange=()=>{shown=40;panel();save()};
function toCounty(){sel=null;const v=$('county').value;v===''?fitHome():map.fitBounds(geo.box[geo.countyNames[v]])}
for(const i of['from','to','type','min','max','full','real','again'])$(i).onchange=()=>{shown=40;apply()};
$('county').onchange=()=>{setArea(null);toCounty();apply()};
$('reset').onclick=()=>{write(DEF);setArea(null);sel=null;fitHome();apply()};
// ---------- search
const inside=(r,x,y)=>{let c=false;for(let i=0,j=r.length-2;i<r.length;j=i,i+=2)if((r[i+1]>y)!==(r[j+1]>y)&&x<(r[j]-r[i])*(y-r[i+1])/(r[j+1]-r[i+1])+r[i])c=!c;return c};
const countyAt=l=>(geo.cr.find(c=>c.r.some(r=>inside(r,l.x,l.y)))||{name:''}).name;
let t2;$('q').oninput=()=>{suggest();clearTimeout(t2);t2=setTimeout(()=>{shown=40;sel=null;setArea(null);apply()},350)};
// Showing one area. A sale belongs to it if its address names the area and it is placed nearby, or if the
// area is the nearest named place and the address names no other. "Cork" and other towns that share a county's
// name go by position alone, because every address in the county can end with that word.
let area=null;const REACH=[12,12,6,4,2.5]; // km, by kind: city, town, village or suburb, neighbourhood, estate
const wordRe=a=>new RegExp('(^|[^a-z0-9])('+a.map(n=>n.replace(/[^a-z0-9]+/g,'[^a-z0-9]+')).join('|')+')($|[^a-z0-9])');
function setArea(l){
  area=null;const b=$('areaB');b.hidden=!l;if(!l)return;
  const kx=111.2*Math.cos(l.la*Math.PI/180),km=(la,lo)=>Math.hypot((la-l.la)*111.2,(lo-l.lo)*kx),R=REACH[l.c],asCounty=geo.countyNames.some(c=>flat(c)===l.f);
  const top=asCounty?1:2,near=l.c>2?[]:geo.labels.filter(o=>o.c<=top&&o.f!==l.f&&km(o.la,o.lo)<2*R),at=new Uint8Array(P.n);
  for(let p=0;p<P.n;p++){const d=km(P.la[p],P.lo[p]);if(d>R)continue;at[p]=l.c<3&&!near.some(o=>Math.hypot((o.la-P.la[p])*111.2,(o.lo-P.lo[p])*kx)<d)?2:1}
  area={l,at,asCounty,me:wordRe([l.f]),others:near.length?wordRe(near.map(o=>o.f)):null};
  b.textContent=`Only ${l.n} ✕`;b.setAttribute('aria-label',`Showing only ${l.n}. Show all areas again`)}
const inArea=(p,s)=>{if(p<0)return false;const a=area.at[p];if(!a)return false;if(area.asCounty)return a===2;return area.me.test(s)||a===2&&!(area.others&&area.others.test(s))};
let sg=[];function suggest(){const v=flat($('q').value.trim());if(v.length<2||!geo){$('sug').hidden=true;return}
  sg=geo.labels.filter(l=>l.f.startsWith(v)).slice(0,5);if(sg.length<5)sg=sg.concat(geo.labels.filter(l=>!l.f.startsWith(v)&&l.f.includes(' '+v)).slice(0,5-sg.length));
  $('sug').innerHTML=sg.map((l,i)=>`<button type="button" data-i="${i}">Show only <b>${esc(l.n)}</b>, ${esc(countyAt(l))}</button>`).join('')+'<button type="button" data-i="a">Show every address matching this</button>';$('sug').hidden=false}
$('sug').onclick=e=>{const b=e.target.closest('button');if(!b)return;$('sug').hidden=true;clearTimeout(t2);if(b.dataset.i==='a'){setArea(null);apply().then(fitHits);return}
  const l=sg[b.dataset.i];$('q').value='';sel=null;shown=40;setArea(l);apply().then(()=>byPlace.some(x=>x.length)?fitHits():map.setView([l.la,l.lo],[12,14,14.5,15,16][l.c]))};
$('areaB').onclick=()=>{setArea(null);sel=null;shown=40;apply()};
function fitHits(){const b=L.latLngBounds([]);byPlace.forEach((l,p)=>{if(l.length)b.extend([P.la[p],P.lo[p]])});if(b.isValid())map.fitBounds(b.pad(.03),{maxZoom:16,paddingTopLeft:[$('map').clientWidth>600?240:20,64],paddingBottomRight:[20,innerWidth>860?30:80]})}
$('q').onkeydown=e=>{if(e.key==='Enter'){$('sug').hidden=true;clearTimeout(t2);if($('q').value.trim())setArea(null);apply().then(fitHits)}if(e.key==='Escape')$('sug').hidden=true};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.find'))$('sug').hidden=true});
// ---------- state, theme, start
const state=()=>({f:read(),c:[map.getCenter().lat,map.getCenter().lng],z:map.getZoom(),a:area&&[area.l.n,area.l.la,area.l.lo]});let ready=false;
function save(){if(ready)try{localStorage.setItem('ppr-map',JSON.stringify(state()))}catch(e){}}
const re=()=>{getCols();draw()};new MutationObserver(re).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});matchMedia('(prefers-color-scheme:dark)').addEventListener('change',re);
async function start(d){
  try{
    const[m,pl]=await Promise.all([get('data/map.json','Loading the map'),get('data/places.csv','Loading places')]);const j=JSON.parse(m);
    geo={ni:j.ni.map(toU),roads:j.roads.map(r=>[r[0],toU(r[1])]),lakes:j.lakes.map(toU),cells:new Set(j.cells),countyNames:j.countyNames,cr:j.counties.map(c=>({name:c.name,r:c.rings.map(toU)})),box:{}};
    geo.land=geo.cr.flatMap(c=>c.r);for(const c of j.counties)geo.box[c.name]=L.latLngBounds(c.rings.flat().map(p=>[p[1],p[0]]));
    geo.labels=j.labels.map(([n,la,lo,c])=>({n,la,lo,c,x:ux(lo),y:uy(la),f:flat(n)}));
    const r=pl.trim().split('\n').slice(1).map(l=>l.split(','));P={n:r.length,la:r.map(a=>+a[0]),lo:r.map(a=>+a[1]),lev:r.map(a=>+a[2]),name:r.map(a=>a.slice(3).join(','))};P.x=P.lo.map(ux);P.y=P.la.map(uy);
    $('county').insertAdjacentHTML('beforeend',j.countyNames.map((c,i)=>`<option value="${i}">${esc(c)}</option>`).join(''));
  }catch(e){$('load').textContent='Could not load the map. Reload the page to try again.';return}
  if(HASINDEX)try{IX=await(await fetch('data/price-index.json')).json()}catch(e){$('realL').hidden=true}
  let s=d&&d.f?d:null;if(!s)try{s=JSON.parse(localStorage.getItem('ppr-map'))}catch(e){}
  if(s&&s.f){write(s.f);if(s.c)map.setView(s.c,s.z,{animate:false});if(s.a)setArea(geo.labels.find(l=>l.n===s.a[0]&&l.la===s.a[1]&&l.lo===s.a[2])||null)}
  getCols();await apply();ready=true;fetch('data/homes.csv').then(r=>r.ok?r.text():Promise.reject()).then(t=>{homes=t.trimEnd().split('\n').slice(1);list()}).catch(()=>{});document.fonts?.ready.then(draw);
}
const hot=window.claude?.hot;hot?.snapshot?.(state);hot?.ready?hot.ready(start):start(hot?.data);
}
