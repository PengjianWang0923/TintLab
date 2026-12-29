/* TintLab · image math. All displayed settings are used verbatim for render and LUT.
 * sRGB float, PCS Lab D50. Parameter units: .01 EV, 8-bit master curve offsets,
 * then relative C M Y K percentages for reds, yellows, neutrals. No hidden grade.
 */
const Tone=(()=>{
'use strict';
const clip=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), mix=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,x){const t=clip((x-a)/(b-a));return t*t*(3-2*t)}
const lin=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const gam=x=>x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055;
const f=t=>t>216/24389?Math.cbrt(t):t*841/108+4/29;
function lab(r,g,b){
 r=lin(r);g=lin(g);b=lin(b);
 let x=f((.4360747*r+.3850649*g+.1430804*b)/.96422),y=f(.2225045*r+.7168786*g+.0606169*b),z=f((.0139322*r+.0971045*g+.7141733*b)/.82521);
 return [116*y-16,500*(x-y),200*(y-z)]
}
const delta=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const ZERO=()=>Array(16).fill(0), nodes=[0,64,128,192,255];
function curve(p){
 const v=[0,64+p[1],128+p[2],192+p[3],255],d=v.slice(1).map((x,i)=>(x-v[i])/(nodes[i+1]-nodes[i]));
 const s=d.map((x,i)=>i?2*x*d[i-1]/(x+d[i-1]):x);s.push(d[3]);
 const gain=2**(p[0]/100);
 return x=>{
  x=clip(gam(lin(x)*gain))*255;
  const i=Math.min(3,x>>6),h=nodes[i+1]-nodes[i],t=(x-nodes[i])/h,a=1-t;
  return clip((v[i]*a*a*(1+2*t)+v[i+1]*t*t*(3-2*t)+h*t*a*(a*s[i]-t*s[i+1]))/255)
 }
}
function formula(p,fast=false){
 const point=curve(p),co=[];
 for(let j=4;j<16;j+=4)for(let i=j;i<j+3;i++){const a=p[i]*.01;co.push(-(1+a)*p[j+3]*.01-a)}
 const lut=fast?Float64Array.from({length:256},(_,i)=>point(i/255)):null;
 function adjust(v,i,red,yel,neutral){
  const w=1-v;
  return clip(v+red*clip(co[i]*w,-v,w)+yel*clip(co[3+i]*w,-v,w)+neutral*clip(co[6+i]*w,-v,w))
 }
 return (r,g,b,out)=>{
  if(fast){r=lut[r];g=lut[g];b=lut[b]}else{r=point(r);g=point(g);b=point(b)}
  const red=Math.max(0,r-Math.max(g,b)),yel=Math.max(0,Math.min(r,g)-b);
  const neutral=Math.max(0,1-Math.abs(Math.max(r,g,b)-.5)-Math.abs(Math.min(r,g,b)-.5));
  out[0]=adjust(r,0,red,yel,neutral);out[1]=adjust(g,1,red,yel,neutral);out[2]=adjust(b,2,red,yel,neutral);return out
 }
}
function render(data,face,body,params,out=data){
 const a=formula(params[0],true),b=params.length===2?formula(params[1],true):a,tmp=[0,0,0],tmp2=[0,0,0];
 if(out!==data)out.set(data);
 for(let i=0,j=0;i<face.length;i++,j+=4){
  let x=face[i],y=body[i];if(!(x+y)||!data[j+3])continue;
  if(a===b){x+=y;y=0}
  const r=data[j],g=data[j+1],bl=data[j+2];
  if(x)a(r,g,bl,tmp);if(y)b(r,g,bl,tmp2);
  const w=1-(x+y)/255;
  out[j]=Math.round(w*r+x*tmp[0]+y*tmp2[0]);out[j+1]=Math.round(w*g+x*tmp[1]+y*tmp2[1]);out[j+2]=Math.round(w*bl+x*tmp[2]+y*tmp2[2]);
 }
 return out
}
function median(a){return quant(a.slice().sort((x,y)=>x-y),.5)}
function quant(s,q){let k=(s.length-1)*clip(q),i=Math.floor(k);return mix(s[i],s[Math.min(i+1,s.length-1)],k-i)}
const mean=(s,fn)=>s.reduce((t,x)=>t+fn(x),0)/s.length;
const center=(rows,key)=>[0,1,2].map(i=>median(rows.map(x=>x[key][i])));
function pixel(img,x,y){
 const {data,w,h}=img;let r=0,g=0,b=0,n=0;
 for(let v=Math.max(0,y-2);v<=Math.min(h-1,y+2);v++)for(let u=Math.max(0,x-2);u<=Math.min(w-1,x+2);u++){
  const i=(v*w+u)*4;if(data[i+3]<180)continue;r+=data[i];g+=data[i+1];b+=data[i+2];n++;
 }
 return n?[r/(255*n),g/(255*n),b/(255*n)]:[0,0,0]
}
// Spatial block holdout. Both fit and evaluation use the same fixed sample positions.
function collect(img){
 const {w,h,data,face,body}=img,groups=[[],[]],stat=[0,0],step=Math.max(2,Math.floor(Math.sqrt(w*h/42000)));
 let area=0,lit=0,eligible=0,chromatic=0,opaque=0;
 for(let i=0;i<face.length;i++)if(data[4*i+3]){
  if(i%37===0){
   opaque++;const j=4*i;
   if(Math.abs(data[j]-data[j+1])+Math.abs(data[j+1]-data[j+2])>3)chromatic++
  }
  const fw=face[i]/255,bw=body[i]/255;stat[0]+=fw;stat[1]+=bw;area+=fw+bw;
  if(Math.max(data[4*i],data[4*i+1],data[4*i+2])>=253)lit+=fw+bw;
 }
 for(let y=2;y<h-2;y+=step)for(let x=2;x<w-2;x+=step){
  let j=x+y*w,k=face[j]>=body[j]?0:1,m=k?body:face;
  if(img.details?.skip[j]||m[j]<168||data[j*4+3]<224||m[j-2]<96||m[j+2]<96||m[j+2*w]<96||m[j-2*w]<96)continue;
  eligible++;
  const rgb=pixel(img,x,y),v=lab(...rgb);
  if(v[0]<10||v[0]>93||Math.max(...rgb)>.987||Math.hypot(v[1],v[2])>68)continue;
  const held=((Math.floor(x/(step*5))*13+Math.floor(y/(step*5))*7)%4)===1;
  groups[k].push({rgb,v,held,x,y,m:m[j]/255})
 }
 const cleaned=groups.map(rows=>{
  if(rows.length<24)return rows;
  const c=center(rows,'v'),dist=rows.map(r=>Math.hypot(r.v[1]-c[1],r.v[2]-c[2])),md=median(dist),lim=Math.max(13,md+3.8*median(dist.map(a=>Math.abs(a-md))));
  return rows.filter((s,i)=>dist[i]<lim && (s.v[0]>19 || s.v[0]>c[0]-24));
 });
 const order=a=>a.sort((x,y)=>x.v[0]-y.v[0]);
 const set=cleaned.map(rows=>{let tr=rows.filter(x=>!x.held),test=rows.filter(x=>x.held);if(tr.length<20){tr=rows;test=[]}return {tr:order(tr),test:order(test),all:order(rows)}});
 return {set,stat,mono:opaque>25&&chromatic/opaque<.002,area:area/(w*h),lit:lit/Math.max(1,area),eligible,n:cleaned[0].length+cleaned[1].length}
}
function bands(arr,n=15){
 n=Math.min(n,Math.max(1,Math.floor(arr.length/8)));
 if(!arr.length)return [];
 return Array.from({length:n},(_,i)=>{
  const rows=arr.slice(Math.floor(i*arr.length/n),Math.floor((i+1)*arr.length/n));
  const rgb=center(rows,'rgb');return {rgb,v:lab(...rgb),q:(i+.5)/n,m:mean(rows,x=>x.m)}
 })
}
function singleGoal(v,med,opts){
 let [l,a,b]=v,C=Math.hypot(a,b),t=smooth(4,30,l)*(1-smooth(74,99,l)),baseL,baseA,baseB;
 {
  const bell=Math.sin(Math.PI*l/100);
  const lift=clip((57-med)*.115,-.65,2.7)+.65;
  baseL=l+lift*bell;
  const ang=clip(48.5+(l-50)*.092,43,53)*Math.PI/180;
  const norm=(13.5+6.5*bell)*(1-.75*smooth(66,99,l));
  const safeC=clip(C,.68*norm,1.26*norm);
  const destC=mix(safeC,norm,.50);
  // Do not force every complexion or every tonal range to one hue.
  const w=clip(.44+Math.abs(Math.atan2(b,a)-ang)*.48,.44,.84);
  baseA=mix(a,destC*Math.cos(ang),w);baseB=mix(b,destC*Math.sin(ang),w)
 }
 const strength=opts.power*.01;
 return [l+(baseL-l+opts.light*.10)*strength*(.18+.82*t),
 a+(baseA-a+opts.rose*.083-opts.warm*.015)*strength*t,
 b+(baseB-b+opts.warm*.094-opts.rose*.014)*strength*t]
}
const lim=[55,15,16,14,48,48,48,22,44,44,44,20,16,16,16,8];
const scale=[.50,.78,.80,.92,1.05,1.05,1.05,.56,1.03,1.03,1.03,.46,.99,.99,.99,.41];
// Permit a stronger neutral channel only for a verified local cyan cast.
// This avoids forcing green and blue down together when red is deficient.
const mixedLim=lim.map((x,i)=>i===12?38:i===13||i===14?25:x);
const limits=rows=>rows.some(s=>s.local)?mixedLim:lim;
// Weighted nonlinear least squares + trust damping + integer coordinate search.
function fit(rows,active=Array.from({length:16},(_,i)=>i)){
 const lim=limits(rows),bound=(p,i)=>clip(p,-lim[i],lim[i]);
 const N=active.length;
 const weight=rows.reduce((n,s)=>n+s.weight,0);
 function residual(p){
  const op=formula(p),r=[];
  for(const s of rows){
   const rgb=op(...s.rgb,[]),a=s.alpha??1;
   for(let i=0;i<3;i++)rgb[i]=mix(s.rgb[i],rgb[i],a);
   const v=lab(...rgb),w=Math.sqrt(s.weight/weight);
   r.push((v[0]-s.t[0])*w*(s.lock?4.0:1.04),(v[1]-s.t[1])*w,(v[2]-s.t[2])*w);
   r.push(Math.max(0,Math.max(...rgb)-Math.max(.966,...s.rgb))*w*105,Math.max(0,Math.min(.035,...s.rgb)-Math.min(...rgb))*w*65)
  }
  for(let i=0;i<p.length;i++)r.push(p[i]*.65/(lim[i]*scale[i]));
  r.push(.055*(2*p[1]-p[2]),.058*(2*p[2]-p[1]-p[3]),.055*(2*p[3]-p[2]));
  return r
 }
 const dot=(u,v)=>{let t=0;for(let i=0;i<u.length;i++)t+=u[i]*v[i];return t};
 const score=p=>{let r=residual(p);return dot(r,r)};
 let p=ZERO(),value=score(p),lambda=.002;
 for(let pass=0;pass<13 && value>1e-7;pass++){
  let r=residual(p),J=active.map(i=>{let h=p.slice();h[i]+=.25;return residual(h).map((v,j)=>(v-r[j])*4)});
  let A=J.map((x,i)=>[...J.map((y,k)=>dot(x,y)+(k===i?lambda:0)),-dot(x,r)]);
  for(let i=0;i<N;i++){
   const d=A[i][i];for(let k=i;k<=N;k++)A[i][k]/=d;
   for(let j=0;j<N;j++)if(j!==i){const u=A[j][i];for(let k=i;k<=N;k++)A[j][k]-=u*A[i][k]}
  }
  let changed=false;
  for(let fac of [1,.5,.25,.125]){
   const q=p.slice();active.forEach((j,i)=>q[j]=bound(p[j]+A[i][N]*fac,j));const e=score(q);
   if(e<value-1e-7){p=q;value=e;lambda=Math.max(1e-6,lambda*.45);changed=true;break}
  }
  if(!changed)lambda*=6;
 }
 p=p.map(Math.round);value=score(p);
 for(let step of [3,2,1])for(let pass=0;pass<5;pass++){
  let changed=false;
  for(let i of active){
   let b=p[i];for(let dir of [-1,1]){
    let q=p.slice();q[i]=bound(b+dir*step,i);let e=score(q);
    if(e<value-1e-7){p=q;value=e;changed=true}
   }
  }
  if(!changed)break
 }
 return score(ZERO())<=value+1e-6?ZERO():p.map(x=>x||0)
}
function cube(p,size=33){
 const op=formula(p),lines=['TITLE "TintLab Skin - masked transform"','LUT_3D_SIZE '+size,'DOMAIN_MIN 0 0 0','DOMAIN_MAX 1 1 1'],n=size-1;
 for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++)lines.push(op(r/n,g/n,b/n,[]).map(x=>x.toFixed(7)).join(' '));
 return lines.join('\n')+'\n'
}
return {lim,limits,singleGoal,fit,lab,delta,clip,mix,smooth,curve,formula,render,collect,cube,pixel,center,bands,ZERO,nodes,median};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Tone;
