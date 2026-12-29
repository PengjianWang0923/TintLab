/* TintLab Studio · co-optimization on the original, uncorrected base.
 * [a,b,c,d] is the KEEP curve. PixCake instructions are complementary
 * SUBTRACTIONS [0,0,a,b] and [c,d,100,100], never a global range mask.
 */
const Joint=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {clip,lab,ZERO,formula,fit}=T,FULL=Object.freeze([0,0,100,100]);
const luma=(r,g,b)=>(.2126*r+.7152*g+.0722*b)*100;
const dark=q=>q[1]>0, light=q=>q[2]<100, count=q=>+dark(q)+ +light(q);
function weight(y,q){
 if(!q)return 1;
 const [a,b,c,d]=q;
 if(y<b&&b>0)return a===b?0:T.smooth(a,b,y);
 if(y>c&&c<100)return c===d?0:1-T.smooth(c,d,y);
 return 1
}
function steps(q){
 const rows=[];
 if(dark(q))rows.push({name:'暗部',range:[0,0,q[0],q[1]]});
 if(light(q))rows.push({name:'亮部',range:[q[2],q[3],100,100]});
 return rows
}
function checked(q){
 if(!Array.isArray(q)||q.length!==4||q.some((x,i)=>!Number.isInteger(x)||x<0||x>100||(i&&x<q[i-1])))return false;
 return q[1]<q[2]||q[0]<q[3]
}
const effectiveRows=(rows,q)=>rows.map(s=>({...s,alpha:s.alpha*weight(s.y,q)}));
// A very wide shadow ramp can reveal the original cast again within a
// brow or at the hairline. Use the same colour operator. Add to its weight
// only until the excess green is neutral, never exceed the material matte.
// Resample the support map separately from original-resolution RGB data.
function edgeWeight(details,strip){
 const {fringe,w,h}=details;
 if(!strip||!strip.crop&&w===strip.W&&h===strip.H){
  const offset=strip?strip.y*w:0;
  return i=>fringe[i+offset]/255
 }
 const {W,H,y}=strip,[x0,y0,dw,dh]=strip.crop||[0,0,w,h];
 return i=>{
  const a=clip(x0+(i%W+.5)*dw/W-.5,0,w-1),b=clip(y0+(Math.floor(i/W)+y+.5)*dh/H-.5,0,h-1);
  const x=Math.floor(a),v=Math.floor(b),row=x+v*w,next=v===h-1?row:row+w,dx=x===w-1?0:1;
  return T.mix(T.mix(fringe[row],fringe[row+dx],a-x),T.mix(fringe[next],fringe[next+dx],a-x),b-v)/255
 }
}
function masks(img,rs,ch='none',strip=null){
 const q=rs?.[0]?.range||FULL,z=rs?.[1]?.range||q;
 const jch=ch==='r'?0:ch==='g'?1:-1;
 if(!count(q)&&!count(z)&&jch<0)return img;
 const f=new Uint8Array(img.face.length),b=new Uint8Array(img.body.length),data=img.data;
 const r=rs?.[0],zone=r?.blend&&ch==='none'&&img.details?.fringe&&edgeWeight(img.details,strip);
 const op=zone&&formula(r.p,true),rgb=[];
 const a=new Float32Array(1001),c=new Float32Array(1001);
 for(let i=0;i<=1000;i++){a[i]=weight(i/10,q);c[i]=weight(i/10,z)}
 for(let j=0,i=0;i<f.length;i++,j+=4){
  if(!(img.face[i]+img.body[i]))continue;
  const m=jch<0?1:data[j+jch]/255;
  const l=clip(Math.round(luma(data[j],data[j+1],data[j+2])*10/255),0,1000);
  f[i]=Math.round(img.face[i]*a[l]*m);b[i]=Math.min(255-f[i],Math.round(img.body[i]*c[l]*m))
  if(zone&&f[i]<img.face[i]&&data[j+1]>data[j]+2){
   const z=zone(i);if(!z)continue;
   const R=data[j],G=data[j+1],B=data[j+2];
   op(R,G,B,rgb);
   const dr=rgb[0]*255-R,dg=rgb[1]*255-G,db=rgb[2]*255-B;
   const removal=dr-dg;
   const light=.2126*dr+.7152*dg+.0722*db;
   if(removal<6||Math.abs(light)>7)continue;
   const need=(G-R+.26*(G-B))/removal;
   const lift=Math.min(img.face[i]-f[i],255*need-f[i],255*1.5/(Math.abs(light)+.01));
   if(lift>0)f[i]+=Math.round(lift*z*r.blend*T.smooth(2,11,G-R))
  }
 }
 return {...img,face:f,body:b}
}
// Thresholds are anchored in the tonal distribution of the current region.
// A plain skin mask is always evaluated with identical targets.
function candidates(train,fine){
 const levels=train.map(s=>s.y).sort((a,b)=>a-b),n=levels.length;
 const at=q=>levels[Math.round((n-1)*q)],lo=[],hi=[];
 const allowed=(x,y)=>x>=0&&y<=100&&y-x>=4;
 for(const f of (fine?[0,.065,.15,.25,.36,.5,.65]:[0,.10,.22,.38,.55])){
  for(const w of fine?[4,8,14,22]:[6,13,21]){
   const l=Math.round(at(f)),h=Math.round(at(1-f));
   const a=Math.max(0,l-w),b=Math.min(97,l+w),c=Math.max(3,h-w),d=Math.min(100,h+w);
   if(allowed(a,b))lo.push([a,b]);if(allowed(c,d))hi.push([c,d])
  }
 }
 const out=new Map();
 function add(q){
  if(!checked(q)||q[2]-q[1]<3)return;
  const weights=train.map(s=>weight(s.y,q)),avg=weights.reduce((t,x)=>t+x,0)/n;
  if(avg<.27||avg>.979||Math.max(...weights)<.67)return;
  out.set(q.join(),q)
 }
 for(const [a,b] of lo){add([a,b,100,100]);
  for(const [c,d] of hi)if(c>=b+3)add([a,b,c,d])
 }
 for(const [c,d] of hi)add([0,0,c,d]);
 if(train.some(s=>s.local)){
  for(let a of [0,4,9])for(let b of [53,62,70,77,84,92])add([a,b,100,100])
 }
 return [...out.values()]
}
// Linearize the selected color response once, then fit a separate regularized
// solution to each candidate. Finalists are always measured with the nonlinear model.
function jacobian(rows){
 const ops=ZERO().map((_,i)=>{const p=ZERO();p[i]=1;return formula(p)});
 return rows.map(s=>({...s,j:ops.map(op=>lab(...op(...s.rgb,[])).map((x,j)=>x-s.v[j])),
  goal:s.v.map((x,j)=>s.t[j]-x)}))
}
const scales=[24,10,10,10,32,32,32,15,30,30,30,14,13,13,13,6];
function project(rows,keys,q){
 const n=keys.length,D=n+1,A=new Float64Array(n*D);let wsum=0;
 for(const s of rows){
  const a=s.alpha*weight(s.y,q),w=s.weight;wsum+=w;
  if(!a)continue;
  for(let i=0;i<n;i++){
   const u=s.j[keys[i]],t=s.goal,base=i*D;
   A[base+n]+=(u[0]*t[0]*(s.lock?16:1)+u[1]*t[1]+u[2]*t[2])*a*w;
   for(let j=0;j<=i;j++){
    const v=s.j[keys[j]];
    A[base+j]+=(u[0]*v[0]*(s.lock?16:1)+u[1]*v[1]+u[2]*v[2])*a*a*w
   }
  }
 }
 for(let i=0;i<n;i++){
  A[i*D+i]+=wsum*.32/(scales[keys[i]]**2);
  for(let j=0;j<i;j++)A[j*D+i]=A[i*D+j]
 }
 for(let i=0;i<n;i++){
  const a=A[i*D+i];
  for(let k=i;k<D;k++)A[i*D+k]/=a;
  for(let j=0;j<n;j++)if(i!==j){
   const b=A[j*D+i];for(let k=i;k<D;k++)A[j*D+k]-=A[i*D+k]*b
  }
 }
 const p=ZERO(),lim=T.limits(rows);
 keys.forEach((k,i)=>p[k]=Math.round(clip(A[i*D+n],-lim[k],lim[k]))||0);
 return p
}
function proxy(rows,p,keys,q){
 let w=0,e=0;
 for(const s of rows){
  let a=0,b=0,c=0;
  for(const i of keys){const j=s.j[i];a+=p[i]*j[0];b+=p[i]*j[1];c+=p[i]*j[2]}
  const v=s.alpha*weight(s.y,q),g=s.goal;
  e+=s.weight*((v*a-g[0])**2*(s.lock?5:1)+.72*(v*b-g[1])**2+.68*(v*c-g[2])**2);w+=s.weight
 }
 return Math.sqrt(e/w)
}
// Do not let an improvement on the median tone cancel an entire recovered
// area. User-pinned and forced ranges still take precedence.
function coverage(q,areas){
 if(!areas?.length||!count(q))return 1;
 let least=1;
 for(const a of areas){
  if(!a.y.length)continue;
  let u=0;for(const y of a.y)u+=weight(y,q);
  least=Math.min(least,u/a.y.length)
 }
 return least
}
function search(train,val,test,o,id,api){
 const covered=(o.recovered||[]).filter(a=>id==='all'||String(a.k)===id);
 const automatic=(o.rangeMode||'auto')==='auto'&&!checked(o.pins?.[id]);
 const penalty=q=>automatic?1.7*Math.max(0,.56-coverage(q,covered))**2:0;
 const {optimize,error,cost,rating}=api,plain=FULL.slice();
 const original=optimize(train,val,o.detail);
 const raw=error(test,ZERO());
 let trials=1;
 const score=(tr,va,p,q)=>rating(tr,va,p,o.detail)+penalty(q)+count(q)*(o.detail?.036:.059)
  +.001*count(q)*(Math.max(0,8-(q[1]-q[0]))*dark(q)+Math.max(0,8-(q[3]-q[2]))*light(q));
 const base={p:original,q:plain,tr:train,va:val,v:score(train,val,original,plain)};
 const manual=o.pins?.[id],locked=checked(manual),mode=o.rangeMode||'auto';
 let best=null;
 function testRange(q,keys,seed,full=false){
  const tr=effectiveRows(train,q),va=effectiveRows(val,q);trials++;
  const p=full?optimize(tr,va,o.detail):fit(tr,keys);
  let winner={p,q,keys,tr,va,v:score(tr,va,p,q)};
  if(seed){
   const v=score(tr,va,seed,q);
   if(v<winner.v)winner={...winner,p:seed,v}
  }
  if(!best||winner.v<best.v)best=winner;
  return winner
 }
 if(locked)testRange(manual,null,null,true);
 else if(mode!=='off'&&o.power>0&&train.length>=4&&error(train,ZERO())>.095){
  const rows=jacobian(train),checks=val===train?rows:jacobian(val);
  const options=[[0,4,5,6],[0,12,13,14],[4,5,6,7],[0,8,9,10]];
  if(o.detail)options.push([0,1,2,3,4,5,6,8,9,10,12,13,14]);
  const ranking=[];
  for(const q of candidates(train,o.detail)){
   let cand=null;trials++;
   for(const keys of options){
    const p=project(rows,keys,q);
    const v=.58*proxy(rows,p,keys,q)+.42*proxy(checks,p,keys,q)+cost(p)*.6+.055*count(q)+penalty(q);
    if(!cand||v<cand.v)cand={q,p,keys,v}
   }
   ranking.push(cand)
  }
  ranking.sort((a,b)=>a.v-b.v);
  const diverse=new Map();
  for(const t of ranking){
   const key=(dark(t.q)?1:0)+(light(t.q)?2:0);
   if(!diverse.has(key))diverse.set(key,t)
  }
  const list=[...new Set([...diverse.values(),...ranking.slice(0,o.detail?7:3)])];
  for(const r of list)testRange(r.q,r.keys,r.p);
  if(best){
   const rounds=o.detail?[4,2,1]:[3,1];
   for(const step of rounds){
    const old=best,choices=[];
    for(let i=0;i<4;i++){
     if(i<2?!dark(old.q):!light(old.q))continue;
     for(const dir of [-1,1]){
      const q=old.q.slice();q[i]+=step*dir;
      if(!checked(q)||q[2]-q[1]<3||dark(q)&&q[1]-q[0]<5||light(q)&&q[3]-q[2]<5)continue;
      const p=project(rows,old.keys,q),e=.58*proxy(rows,p,old.keys,q)+.42*proxy(checks,p,old.keys,q);
      choices.push({q,e,p});trials++
     }
    }
    for(const x of choices.sort((a,b)=>a.e-b.e).slice(0,2))testRange(x.q,old.keys,x.p)
   }
   // Stabilize the best mask by trying all full parameter families on it.
   if(mode==='force'||best.v<base.v+.35)testRange(best.q,best.keys,best.p,true)
  }
 }
 // Recheck both finalists on actual pixel colours. The returned parameters,
 // including any safety reduction, are used in the preview, LUT and export.
 function protect(r){
  if(!api.safe||!r||api.safe(r.p,r.q))return;
  const trial=p=>score(r.tr,r.va,p,r.q);
  const seed=r.p;let win=ZERO(),v=trial(win);
  const test=p=>{
   const s=trial(p);if(s<v&&api.safe(p,r.q)){v=s;win=p}
  };
  // Correct for integer slider rounding without adding controls.
  for(const f of [1,.88,.72,.55,.38,.20]){
   const p=seed.map(x=>Math.round(x*f)||0);
   test(p);
   for(let i=0;i<p.length;i++)if(p[i])for(const d of [-1,1]){
    const m=p.slice();m[i]+=d;if(Math.abs(m[i])<=T.limits(r.tr)[i])test(m)
   }
   if(win.some(Boolean))break
  }
  r.p=win;r.v=v;r.limited=true
 }
 protect(base);protect(best);
 const use=best&&(locked||mode==='force'||(coverage(best.q,covered)>=.30&&best.v+.015<base.v&&error(best.va,best.p)<=error(val,base.p)+.07));
 const pick=use?best:base,te=use?effectiveRows(test,pick.q):test;
 const after=error(te,pick.p),unmasked=error(test,base.p);
 return {p:pick.p,range:pick.q,train:pick.tr,before:raw,after,unmasked,trials,locked,limited:!!pick.limited,plain:base.p,
  alternative:best?{range:best.q,p:best.p,after:error(effectiveRows(test,best.q),best.p)}:null,
  count:pick.p.filter(Boolean).length}
}
return {FULL,dark,light,steps,count,luma,weight,masks,checked,search,effectiveRows,coverage}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Joint;
