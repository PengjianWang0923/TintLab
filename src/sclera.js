// Source-relative sclera correction for colour-graded portraits.
// Geometry is computed on the same preview as the skin mask. The eye layer
// has its own colour recipe and never enters the face or body optimizer.
const Sclera=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {smooth,clip,lab,median}=T;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// Lift the extra protection only when skin and a broad area of the
// background share the same yellow-green cast. Keep weak cues on 3.5.
function greenLight(s){
 return smooth(.64,.90,s.agreement||0)*smooth(.39,.66,s.covered||0)
  *smooth(.06,.22,-s.u)*smooth(.43,.81,s.v)*smooth(8,18,s.offset||0)
}
function greenEyes(rows,s){
 const light=greenLight(s);
 if(!light||!rows.length)return 0;
 const a=median(rows.map(q=>q.v[1])),b=median(rows.map(q=>q.v[2]));
 return light*smooth(.6,3.5,-a)*smooth(13,31,b)
}
function contours(landmarks,w,h,shapes){
 if(landmarks.length!==1||landmarks[0].length<478)return [];
 const p=landmarks[0],xy=i=>[p[i].x*w,p[i].y*h];
 return [0,1].map(k=>{
  const j=k?473:468;
  return {edge:shapes[k].map(xy),iris:xy(j),r:(dist(xy(j+1),xy(j+3))+dist(xy(j+2),xy(j+4)))/4}
 })
}
// Signed distance to the opening between the eyelids, in pixels.
function inner(edge,x,y){
 let inEye=false,d=Infinity;
 for(let i=0,k=edge.length-1;i<edge.length;k=i++){
  const [a,b]=edge[k],[c,e]=edge[i],dx=c-a,dy=e-b;
  if((b>y)!==(e>y)&&x<a+(y-b)*dx/dy)inEye=!inEye;
  const u=clip(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1));
  d=Math.min(d,(x-a-u*dx)**2+(y-b-u*dy)**2)
 }
 return inEye?Math.sqrt(d):0
}
function region(img,eye,scene){
 const {data,w,h}=img,{edge,iris,r}=eye,span=dist(edge[0],edge[8]);
 if(!isFinite(span)||span<22||!isFinite(r)||r<.115*span||r>.52*span)return;
 const aperture=dist(edge[4],edge[12]);
 if(aperture<Math.max(6,.118*span)||aperture>.84*span||inner(edge,...iris)<.4)return;
 const xs=edge.map(a=>a[0]),ys=edge.map(a=>a[1]),l=Math.floor(Math.min(...xs)),t=Math.floor(Math.min(...ys)),R=Math.ceil(Math.max(...xs)),B=Math.ceil(Math.max(...ys));
 if(l<1||t<1||R>=w-1||B>=h-1||R-l>1.5*span||B-t>1.5*span)return;
 // The iris appears narrower along the eyelid axis at oblique yaw.
 // Compress only the outer exclusion taper. Never cross the central disk.
 const ux=(edge[8][0]-edge[0][0])/span,uy=(edge[8][1]-edge[0][1])/span;
 const foreshortening=clip(.238*span/r,.63,1);
 const irisLum=[],whites=[],q=[],green=greenLight(scene);
 for(let y=t;y<B;y++)for(let x=l;x<R;x++){
  const depth=inner(edge,x+.5,y+.5);
  if(depth<=.1)continue;
  const i=y*w+x,j=4*i,dx=x+.5-iris[0],dy=y+.5-iris[1];
  const radial=Math.hypot(dx,dy)/r,d=Math.hypot((dx*ux+dy*uy)/foreshortening,dx*uy-dy*ux)/r;
  if(data[j+3]<248)continue;
  const rgb=[data[j]/255,data[j+1]/255,data[j+2]/255],v=lab(...rgb);
  if(d<.64)irisLum.push(v[0]);
  if(radial<.49||d<.71||v[0]<16||v[0]>94||Math.max(...rgb)>.987)continue;
  const c=Math.hypot(v[1],v[2]),proj=v[1]*scene.u+v[2]*scene.v,align=proj/(c||1);
  if(c<5||c>72||align<.57)continue;
  // Near the pupil and lids the green fringe is darker. Allow a shorter
  // taper only on pixels matching the cast, and stay inside the eye.
  const rim=green*smooth(.81,.96,align)*smooth(-2,3,-v[1])*smooth(11,23,v[2]);
  const feather=Math.max(1.55,Math.min(aperture*.21,span*.058));
  const lid=smooth(.13-.65*rim,feather*(1-.49*rim),depth);
  const warmth=1-.65*green*smooth(0,7,v[1]);
  const m=warmth*lid*smooth(.49,.67-.045*rim,radial)*smooth(.71,1.04-.14*rim,d)*smooth(.57,.89,align);
  if(m<.002)continue;
  if(m>.38)whites.push(v[0]);
  q.push({i,x,y,v,rgb,m,rim})
 }
 if(irisLum.length<8||whites.length<15)return;
 const dark=median(irisLum),light=whites.sort((a,b)=>a-b)[Math.floor(.74*whites.length)];
 if(light<27||light<dark+12)return;
 // Reject dark lashes and specular highlights. Fade out toward the lids,
 // iris and tear duct, retaining the original grain and shadow gradient.
 const raw=new Map(),chosen=[];
 for(const a of q){
  const [L]=a.v;
  a.m*=smooth(dark+(.26-.12*a.rim)*(light-dark),dark+(.76-.24*a.rim)*(light-dark),L)*(1-smooth(84,95,L));
  if(a.m>.001){raw.set(a.i,a.m);chosen.push(a)}
 }
 const sample=chosen.filter(s=>s.m>.60);
 if(sample.length<Math.max(10,span*aperture*.009))return;
 const mid=T.center(sample,'v'),c=Math.hypot(mid[1],mid[2]),common=mid[1]*scene.u+mid[2]*scene.v;
 if(common<8||common<.80*c||c>62)return;
 const candidates=new Map();
 for(const s of chosen){
  const {i,m}=s;
  let sum=m*4;
  for(const j of [i-1,i+1,i-w,i+w])sum+=raw.get(j)||0;
  const alpha=Math.round(255*Math.min(m*1.12,sum/8));
  if(alpha>1)candidates.set(i,alpha)
 }
 // Both sides of the iris are allowed. Suppress isolated pinpoints without
 // eroding the feathered perimeter of a real sclera region.
 const final=[];
 for(const start of candidates.keys()){
  const part=[],stack=[start];let core=0;
  while(stack.length){
   const i=stack.pop(),alpha=candidates.get(i);
   if(!alpha)continue;
   candidates.delete(i);part.push({i,alpha});
   if(alpha>=140)core++;
   for(const k of [i-1,i+1,i-w,i+w])if(candidates.has(k))stack.push(k)
  }
  if(core>=Math.max(4,span*aperture*.002))for(const val of part)final.push(val)
 }
 if(final.length<20)return;
 return {final,common,mid,box:{x:(l+R)/2,y:(t+B)/2,size:Math.max(34,span*1.58)}}
}
function find(img,scene){
 if(!scene||img.count!==1||!img.eyeContours?.length||!scene.label||(!img.ambient?.usable&&!scene.near))return null;
 const list=img.eyeContours.map((q,k)=>{if(scene.eligible&&!scene.eligible.includes(k))return null;const a=region(img,q,scene);return a&&{...a,k}}).filter(Boolean);
 if(!list.length)return null;
 if(scene.near&&list.some(e=>e.common<(scene.u>.45?13:9)||e.common<.84*Math.hypot(e.mid[1],e.mid[2])||e.final.length<24))return null;
 if(list.length>1&&Math.abs(list[0].common-list[1].common)>Math.max(14,.44*Math.max(...list.map(a=>a.common))))return null;
 const mask=new Uint8Array(img.w*img.h),pts=[];
 for(const eye of list){
  for(const {i,alpha} of eye.final){
   mask[i]=Math.max(mask[i],alpha);
   if(alpha>=186){
    const j=i*4,rgb=[img.data[j]/255,img.data[j+1]/255,img.data[j+2]/255];
    pts.push({rgb,v:lab(...rgb),i,alpha:alpha/255,k:eye.k})
   }
  }
 }
 if(pts.length<16)return null;
 // Give equal influence to each eye and a few lightness bands within each.
 const rows=[];
 for(const eye of list){
  const set=pts.filter(t=>t.k===eye.k).sort((a,b)=>a.v[0]-b.v[0]);
  if(set.length<5)return null;
  const bands=T.bands(set.map(s=>({...s,m:1})),9);
  for(const s of bands)rows.push({...s,weight:1/(bands.length*list.length)})
 }
 const audit=list.flatMap(eye=>{
  const group=pts.filter(p=>p.k===eye.k),step=Math.max(1,Math.ceil(group.length/350));
  return group.filter((p,j)=>j%step===0)
 });
 return {mask,rows,audit,boxes:list.map(e=>e.box),sides:list.map(e=>e.k),common:median(list.map(a=>a.common))}
}
// Fit one relative CMY group. Keep the orthogonal colour component,
// penalize unwanted changes in L*, and never add exposure or black.
function fit(rows,scene,amount,green=greenEyes(rows,scene)){
 const {u,v}=scene,targets=rows.map(s=>{
  const [l,a,b]=s.v,cast=Math.max(.0001,u*a+v*b),f=amount*smooth(5,16,cast);
  const length=Math.min(26,cast*f);
  const x=a-length*(.68*u+.32*a/cast),y=b-length*(.68*v+.32*b/cast);
  if(!green)return {...s,t:[l,x,y]};
  // Two independent targets prevent a residual green edge after removing
  // yellow. Leave some warmth even at the maximum strength.
  const gain=f*(2.04-1.50*f);
  const A=a+Math.max(0,2.35-a)*Math.min(1.18,gain/.576);
  const B=b-Math.max(0,Math.min(b-7,gain*b));
  return {...s,t:[l,T.mix(x,A,green),T.mix(y,B,green)]}
 });
 function loss(p){
  const op=T.formula(p),tmp=[];
  let cost=0;
  for(const s of targets){
   const z=lab(...op(...s.rgb,tmp)),d=z[0]-s.t[0],dc=Math.hypot(z[1],z[2])-Math.hypot(s.v[1],s.v[2]);
   cost+=s.weight*(d*d*6+(z[1]-s.t[1])**2+(z[2]-s.t[2])**2+Math.max(0,dc)**2*5)
  }
  return cost+p.reduce((t,v)=>t+(v?.065:0),0)
 }
 let p=T.ZERO(),best=loss(p);
 if(best<.11)return null;
 for(const [base,limit] of [[8,75+Math.round(24*green)],[4,65],[12,31]]){
  const q=T.ZERO();
  // Seed with the existing skin solver, then refine over a wider range.
  const seed=T.fit(targets.map(s=>({...s,lock:true,alpha:1})),[base,base+1,base+2]);
  for(let k=base;k<base+3;k++)q[k]=seed[k];
  let val=loss(q);
  for(const step of [10,5,2,1])for(let pass=0;pass<5;pass++){
   let any=false;
   for(let k=base;k<base+3;k++){
    const init=q[k];let pick=init;
    for(const z of [0,init-step,init+step]){
     if(Math.abs(z)>limit)continue;
     q[k]=z;const e=loss(q);if(e+1e-8<val){pick=z;val=e}
    }
    if(pick!==init)any=true;
    q[k]=pick
   }
   if(!any)break
  }
  const score=val+(base===12?.14:0);
  if(score<best){best=score;p=q.slice()}
 }
 if(!p.some(Boolean)||best>=loss(T.ZERO())*.93)return null;
 // Brightness and warmth are hard bounds. If a dark sample hits one
 // of them, back off to a safe integer recipe instead of switching off.
 const steps=green?Math.max(1,...p.map(Math.abs)):1;
 for(let i=steps;i>=1;i--){
  const q=i===steps?p:p.map(x=>Math.round(x*i/steps)||0);
  const op=T.formula(q);
  if(targets.some(s=>{
   const z=lab(...op(...s.rgb,[])),[l,a,b]=s.v;
   return Math.abs(z[0]-l)>1.35||Math.hypot(z[1],z[2])>Math.hypot(a,b)+.45||z[1]*u+z[2]*v<.15*(a*u+b*v)
  }))continue;
  if(i===steps||loss(q)<loss(T.ZERO())*.93)return q
 }
 return null
}
function plan(img,rs,o){
 if(rs?.[0])delete rs[0].eye;
 const face=rs?.find(r=>r.valid.includes(0));
 let s=face?.scene;
 img.eyePlan=null;img.eye=null;
 // In mixed light the room may disagree with the face. Require independent
 // evidence from the visible white of an eye as well as several skin bands.
 if(face&&img.sceneInfo?.local&&o.castMode!=='off'&&(face.local||s)&&face.p.some(Boolean)){
  const b=clip(img.sceneInfo.center[2]/80-.16,-.48,0);
  s={near:true,label:'局部青绿',keep:s?.keep||0,u:-Math.sqrt(1-b*b),v:b}
 }
 if(face&&img.localMap?.active&&img.count===1&&!s?.label&&img.eyeContours?.length){
  const checks=img.eyeContours.map((eye,k)=>{
   const light=LocalColor.near(img,...eye.iris,Math.max(12,eye.r*4.2));
   return light?{...light,k}:null
  }).filter(Boolean).sort((a,b)=>b.strength-a.strength);
  if(checks.length){
   const {a:u,b:v,label,strength}=checks[0],eligible=checks.filter(t=>t.a*u+t.b*v>.87).map(t=>t.k);
   s={near:true,label:'局部'+label,u,v,keep:0,eligible,strength}
  }
 }
 if(!s||!s.label||!img.eyeContours?.length)return;
 // A skin brush edit can change how strongly the background agrees.
 const key=[s.u,s.v,greenLight(s),!!s.near,s.eligible?.join(',')||''].join('/');
 if(!img.eyeCache||img.eyeCacheKey!==key){
  img.eyeCache=find(img,s);img.eyeCacheKey=key
 }
 const e=img.eye=img.eyeCache;
 if(!e)return;
 const strength=clip((o.eyeStrength??40)/100,0,.65),amount=clip(strength*(s.near?(s.u<-.55?1.44:1.1)*clip((s.strength||11)/10):1),0,.76)*clip(o.power*.01)*clip((1-s.keep)/.40);
 if(!amount)return;
 const green=greenEyes(e.rows,s);
 const p=fit(e.rows,s,amount,green);
 if(!p)return;
 const plan={p,sides:e.sides,amount,green,near:!!s.near,label:s.label};
 img.eyePlan=plan;rs[0].eye=plan;
}
function render(data,mask,p,stride=1,offset=0){
 if(!p||!mask)return;
 const op=T.formula(p,true),tmp=[];
 for(let k=offset,j=0;k<mask.length;k+=stride,j+=4){
  const m=mask[k];if(!m||!data[j+3])continue;
  op(data[j],data[j+1],data[j+2],tmp);
  for(let c=0;c<3;c++)data[j+c]=Math.round(data[j+c]*(1-m/255)+m*tmp[c])
 }
}
function audit(img,other,side){
 const e=img.eye;
 if(!e||!img.after)return null;
 const points=side==null?e.audit:e.audit.filter(p=>p.k===side);
 if(!points.length)return null;
 const values=data=>points.map(({i})=>{const j=i*4;return lab(data[j]/255,data[j+1]/255,data[j+2]/255)});
 const post=values(img.after),src=points.map(s=>s.v),read=v=>({l:median(v.map(a=>a[0])),c:median(v.map(a=>Math.hypot(a[1],a[2])))});
 return {n:src.length,pre:read(src),post:read(post),dl:median(post.map((a,i)=>Math.abs(a[0]-src[i][0]))),med:other?median(values(other).map((v,i)=>Pro.delta00(v,post[i]))):null}
}
return {contours,region,find,fit,plan,render,audit}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Sclera;
