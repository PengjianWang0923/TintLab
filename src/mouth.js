// Independent mouth layers. All decisions are source-relative. A layer is
// either described by a single CMY row or skipped, never a hidden LUT.
const Mouth=(()=>{
'use strict';
const node=typeof module!=='undefined'&&module.exports;
const T=node?require('./core.js'):Tone,J=node?require('./joint.js'):Joint;
const {clip,lab,median,smooth}=T;
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const chroma=v=>Math.hypot(v[1],v[2]);
function contours(list,w,h,outer){
 if(list.length!==1)return null;
 const pts=list[0],pick=i=>[pts[i].x*w,pts[i].y*h];
 return {outer:outer.map(pick),inner:[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95].map(pick)}
}
function distance(p,x,y){
 let d=1e30,within=false;
 for(let k=0,j=p.length-1;k<p.length;j=k++){
  const [a,b]=p[j],[c,e]=p[k],u=c-a,v=e-b;
  if((b>y)!==(e>y)&&x<a+(y-b)*u/v)within=!within;
  const t=clip(((x-a)*u+(y-b)*v)/(u*u+v*v||1));
  d=Math.min(d,(x-a-u*t)**2+(y-b-v*t)**2)
 }
 return Math.sqrt(d)*(within?1:-1)
}
function hist(samples){
 if(samples.length<12)return null;
 const sorted=samples.slice().sort((a,b)=>a.v[0]-b.v[0]);
 const bands=T.bands(sorted,11);
 const step=Math.max(1,Math.ceil(sorted.length/420));
 return {med:T.center(sorted,'v'),audit:sorted.filter((a,i)=>i%step===0),bands,n:sorted.length}
}
function isolate(mask,w,h,span){
 const seen=new Uint8Array(mask.length),out=new Uint8Array(mask.length);
 let lo=w,hi=0;
 for(let z=0;z<mask.length;z++){
  if(seen[z]||mask[z]<70)continue;
  const stack=[z],group=[];let core=0;
  while(stack.length){
   const i=stack.pop();if(seen[i]||!mask[i])continue;
   seen[i]=1;group.push(i);if(mask[i]>=138)core++;
   for(const n of [i-1,i+1,i-w,i+w])if(mask[n]&&!seen[n])stack.push(n)
  }
  if(core<Math.max(4,span*span*.0006))continue;
  for(const i of group){
   out[i]=mask[i];if(mask[i]>120){lo=Math.min(lo,i%w);hi=Math.max(hi,i%w)}
  }
 }
 return hi-lo>span*.165?out:null
}
function rgbAt(data,i){return [data[4*i]/255,data[4*i+1]/255,data[4*i+2]/255]}
function evidence(img){
 if(img.localMap?.active&&img.count===1&&img.mouthGeo?.outer?.length){
  const g=img.mouthGeo.outer,q=LocalColor.near(img,(g[0][0]+g[10][0])/2,(g[0][1]+g[10][1])/2,gap(g[0],g[10]));
  if(q&&q.strength>5)return {...q,weak:true}
 }
 const env=img.ambient,info=img.sceneInfo;
 if(!env||!info?.center||info.offset<6.5)return null;
 if(env.usable&&info.label&&info.agreement>=.5)return {a:env.a,b:env.b,label:info.label};
 // An otherwise multicolour scene may have one consistently tinted band.
 // Require agreement of that band, a strong facial cast and enamel below.
 if(env.count===1&&env.covered>.30&&env.spatial>.49&&env.coherence>.97&&
    info.offset>=15&&info.u*env.a+info.v*env.b>.86)
   return {a:env.a,b:env.b,label:'局部',weak:true};
 return null
}
function geometry(img){
 const geo=img.mouthGeo;
 if(!geo||!img.lip||img.count!==1)return null;
 const {outer,inner}=geo,{w,h,data}=img,span=gap(outer[0],outer[10]),open=gap(inner[5],inner[15]);
 if(span<23||!isFinite(span)||gap(outer[5],outer[15])<5||open>.85*span)return null;
 const xs=outer.map(p=>p[0]),ys=outer.map(p=>p[1]),pad=Math.ceil(.105*span+4);
 const x0=Math.max(0,Math.floor(Math.min(...xs))-pad),y0=Math.max(0,Math.floor(Math.min(...ys))-pad);
 const W=Math.min(w,Math.ceil(Math.max(...xs))+pad)-x0,H=Math.min(h,Math.ceil(Math.max(...ys))+pad)-y0;
 if(W<9||H<9||W>1.9*span||H>1.7*span)return null;
 const cx=(outer[0][0]+outer[10][0])/2,cy=(outer[5][1]+outer[15][1])/2;
 const lip=new Uint8Array(W*H),dent=new Uint8Array(W*H),lipPts=[],inside=[];
 const threshold=Math.max(1.2,.017*span),enough=open>Math.max(3.4,.048*span);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=(y+y0)*w+x+x0,k=y*W+x;
  if(data[4*i+3]<235)continue;
  const d=distance(outer,x+x0+.5,y+y0+.5);
  if(d<-.085*span)continue;
  const depth=distance(inner,x+x0+.5,y+y0+.5);
  const rgb=rgbAt(data,i),v=lab(...rgb),[l,a,b]=v;
  // A soft taper bridges the small gap left by landmark-based skin exclusion.
  // Always protect the mouth opening even if no enamel is detected.
  const m=img.lip[i]*smooth(-.079*span,.013*span,d)*(1-smooth(-threshold*1.46,.05,depth))*smooth(6,17,l)*(1-smooth(77,93,l));
  lip[k]=Math.round(m);
  if(m>182&&d>0)lipPts.push({i,v,rgb,m:m/255});
  // Under a strong cast one channel can saturate on otherwise valid enamel.
  // L* and the neutral white cutoff protect specular reflections.
  if(!enough||depth<=.15||l<30||l>97||Math.min(...rgb)>.965)continue;
  inside.push({i,k,v,rgb,depth})
 }
 const lipStats=hist(lipPts),lipL=lipStats?.med[0]??30,lipA=lipStats?.med[1]??18;
 const env=evidence(img);
 // Teeth must form a connected bright surface inside the mouth. Environment
 // evidence can explain a cast, but cannot turn a dark mouth into a tooth.
 for(const s of inside){
  const [l,a,b]=s.v,c=Math.hypot(a,b),aligned=env?(env.a*a+env.b*b)/(c||1):0;
  const colourOK=aligned>.75&&c<64;
  const redMax=colourOK&&env.a>.27?Math.min(31,Math.max(14,lipA*.83)):Math.min(18,Math.max(9,lipA*.69));
  const low=Math.max(33,Math.min(59,lipL+3));
  const bright=smooth(low,low+12,l),notRed=1-smooth(redMax-4,redMax+5,a);
  const material=1-smooth(colourOK?53:22,colourOK?64:34,c);
  const feather=smooth(.15,Math.max(1.2,.018*span),s.depth);
  dent[s.k]=Math.round(255*bright*notRed*material*feather*(1-smooth(92,97,l)))
 }
 const teeth=isolate(dent,W,H,span),samples=teeth?inside.filter(s=>teeth[s.k]>145).map(s=>({...s,m:teeth[s.k]/255})):[];
 const toothStats=samples.length>=Math.max(17,.004*span*span)?hist(samples):null;
 return {x0,y0,W,H,cx,cy,span,open,box:{x:cx,y:cy,size:span*1.97},lipMask:lip,teethMask:toothStats?teeth:null,lipStats,teethStats:toothStats}
}
// Estimate the displacement of actual nearby skin with the selected CMY,
// exposure, tone curve and brightness gate. Do not borrow lipstick from a reference.
function around(img,m,r,o){
 const op=T.formula(r.p),rows=[],dx=m.span,dy=dx*.78;
 const ch=o.channel==='r'?0:o.channel==='g'?1:-1;
 const near=img.stats.set[0].all;
 for(const s of near){
  const x=(s.x-m.cx)/dx,y=(s.y-m.cy)/dy,dist=Math.hypot(x,y);
  if(dist<.42||dist>1.14||y<-.89||y>.86||s.m<.76)continue;
  const rgb=op(...s.rgb,[]),alpha=s.m*(ch<0?1:s.rgb[ch])*J.weight(J.luma(...s.rgb),r.range);
  const v=lab(...rgb.map((v,k)=>T.mix(s.rgb[k],v,alpha)));
  if(img.localMap?.active){
   const [x,y]=LocalColor.at(img.localMap,s.x+img.w*s.y);v[1]+=x*alpha;v[2]+=y*alpha
  }
  rows.push({v:s.v,d:v.map((v,k)=>v-s.v[k])})
 }
 if(rows.length<10)return null;
 const d=T.center(rows,'d'),base=T.center(rows,'v');
 const light=d[0],dc=Math.hypot(d[1],d[2]),magnitude=Math.hypot(.80*light,dc);
 const spread=median(rows.map(s=>T.delta(s.d,d)));
 return {n:rows.length,d,base,magnitude,dc,spread}
}
// Each extra layer uses just ONE relative CMY group. Prefer a colour-specific
// fit where possible. Never add exposure, black, global saturation or a LUT.
function fit(stats,goal,isTooth=false){
 const rows=stats.bands.map(s=>({...s,weight:1/stats.bands.length,alpha:1,lock:isTooth,t:goal(s.v)}));
 function score(p,strict=false){
  const op=T.formula(p),tmp=[];let sum=0;
  for(const s of rows){
   const v=lab(...op(...s.rgb,tmp)),[l,a,b]=s.v,dl=v[0]-l,dc=chroma(v)-chroma(s.v);
   const axis=((v[1]*a+v[2]*b)/(chroma(v)*chroma(s.v)||1));
   if(strict&&(Math.abs(dl)>(isTooth?1.35:4.4)||isTooth&&dc>.5||!isTooth&&(dc< -15||dc>9||chroma(s.v)>10&&axis<.938)))return 1e9;
   sum+=s.weight*((v[0]-s.t[0])**2*(isTooth?9:2.2)+(v[1]-s.t[1])**2+(v[2]-s.t[2])**2)
  }
  return sum+p.reduce((v,x,k)=>v+(x?.09:0)+((k>=12?.041:.016)*x)**2,0)
 }
 const zero=T.ZERO(),start=score(zero);
 if(start<.40)return null;
 let best=start,p=null;
 for(const group of (isTooth?[8,12,4]:[4,12,8])){
  const q=T.fit(rows,[group,group+1,group+2]),limit=group===12?18:52;
  let e=score(q);
  for(const step of [4,2,1])for(let pass=0;pass<4;pass++){
   let improvement=false;
   for(let k=group;k<group+3;k++){
    const z=q[k];let pick=z;
    for(const test of [0,z-step,z+step]){
     if(Math.abs(test)>limit)continue;
     q[k]=test;const loss=score(q);if(loss<e-1e-8){pick=test;e=loss}
    }
    improvement||=z!==pick;q[k]=pick
   }
   if(!improvement)break
  }
  e=score(q,true)+(group===12?.18:0);
  if(e<best){p=q.slice();best=e}
 }
 return best<start*.87&&p?.some(Boolean)?p:null
}
function lipPlan(m,skin,o){
 if(!m.lipStats||!skin)return {note:'可用唇面或邻近皮肤不足'};
 const {d,dc,magnitude,spread}=skin;
 if(!o.power||magnitude<2.65||spread>1.7*magnitude)return {note:'周围肤色变化小或不一致'};
 const med=m.lipStats.med;
 const makeup=smooth(14,32,med[1]-skin.base[1])*smooth(34,59,chroma(med));
 const weight=clip((o.lipStrength??75)*.01)*(1-.52*makeup);
 const amount=weight*clip(magnitude/4.5)*Math.min(1,13/Math.max(.01,dc));
 const shift=[clip(d[0],-3.4,3.4)*.83*amount,clip(d[1],-8,8)*amount,clip(d[2],-12,12)*amount];
 const goal=v=>{
  const fade=.52+.48*smooth(8,27,v[0]);
  const target=v.map((x,k)=>x+shift[k]*fade);
  const c=chroma(v),c1=chroma(target);
  if(c>7&&c1>.1){
   const f=clip(c1,c*.70,c*1.23)/c1;
   target[1]*=f;target[2]*=f
  }
  return target
 };
 const p=fit(m.lipStats,goal);
 return {p,can:true,note:p?'跟随口周肤色':'保留原唇色'}
}
function teethPlan(img,m,r,o){
 const t=m.teethStats;
 if(!t)return {note:'未检出清晰牙面'};
 const env=evidence(img);
 if(!env)return {note:'环境偏色证据不足'};
 const [l,a,b]=t.med,u=env.a,v=env.b;
 // Allow a warm ivory baseline. Project only the *excess* onto the light
 // direction. Weak warmth, opposing casts and clipped areas stay untouched.
 const natural=clip(8.5+(72-l)*.13,6,13),ax=a-1,bx=b-clip(b,0,natural);
 const excess=ax*u+bx*v,align=excess/(Math.hypot(ax,bx)||1);
 const support=t.bands.filter(s=>(s.v[1]-1)*u+(s.v[2]-clip(s.v[2],0,natural))*v>3).length/t.bands.length;
 if(align<(env.weak?.86:.72)||excess<(env.weak?8:5)||support<.60||a*u+b*v<6.5)return {note:'牙色自然或与环境偏色不一致'};
 const fraction=clip((o.toothStrength??35)*.01,0,.65)*clip(o.power*.01)*(r.scene?clip((1-r.scene.keep)/.40):1);
 const goal=([L,A,B])=>{
  const extra=Math.max(0,(A-1)*u+(B-clip(B,0,natural))*v);
  const amount=Math.min(extra,excess*1.4,28)*fraction;
  const limited=(d,c)=>d*c<=0?0:Math.sign(d)*Math.min(Math.abs(d),.80*Math.abs(c));
  return [L,A-limited(amount*u,A-1),B-limited(amount*v,B-clip(B,0,natural))]
 };
 const p=fit(t,goal,true);
 return {p,can:true,note:p?'减轻'+env.label+'环境色':'保留原牙色'}
}
function plan(img,rs,o){
 if(!rs?.length)return;
 delete rs[0].oral;img.mouth=null;
 const r=rs.find(q=>q.valid.includes(0));if(!r)return;
 const m=img.mouthCache??(img.mouthCache=geometry(img));
 if(!m)return;
 img.mouth=m;
 const skin=m.skin=around(img,m,r,o);
 const lip=m.lip=r.scene?{note:r.scene.lip?'随皮肤一起调整':'沿用环境色设置'}:lipPlan(m,skin,o);
 const teeth=m.teeth=teethPlan(img,m,r,o);
 const layers=[];
 if(lip.p&&o.lipOn!==false)layers.push({kind:'lip',name:'嘴唇',p:lip.p});
 if(teeth.p&&o.toothOn!==false)layers.push({kind:'teeth',name:'牙齿',p:teeth.p});
 m.layers=layers;if(layers.length)rs[0].oral=layers
}
// Resample small masks in source coordinates, including strip PNG export.
// The skin and mouth never share a colour operator in the regular path.
function apply(img,data,W=img.w,H=img.h,y0=0,hh=H,maskKind=''){
 const m=img.mouth;if(!m?.layers?.length)return;
 const sx=img.w/W,sy=img.h/H;
 const x1=Math.max(0,Math.floor((m.x0-1)/sx)),x2=Math.min(W,Math.ceil((m.x0+m.W+1)/sx));
 const y1=Math.max(y0,Math.floor((m.y0-1)/sy)),y2=Math.min(y0+hh,Math.ceil((m.y0+m.H+1)/sy));
 if(y2<=y1)return;
 for(const e of m.layers){
  if(maskKind&&maskKind!==e.kind)continue;
  const a=m[e.kind+'Mask'],op=T.formula(e.p,true),tmp=[];
  for(let y=y1;y<y2;y++)for(let x=x1;x<x2;x++){
   const fx=(x+.5)*sx-.5-m.x0,fy=(y+.5)*sy-.5-m.y0;
   if(fx<0||fy<0||fx>=m.W-1||fy>=m.H-1)continue;
   const X=Math.floor(fx),Y=Math.floor(fy),k=Y*m.W+X;
   const z=Math.round(T.mix(T.mix(a[k],a[k+1],fx-X),T.mix(a[k+m.W],a[k+m.W+1],fx-X),fy-Y));
   if(!z)continue;
   const i=(y-y0)*W+x;
   if(maskKind){data[i]=z;continue}
   const j=i*4;if(!data[j+3])continue;op(data[j],data[j+1],data[j+2],tmp);
   for(let c=0;c<3;c++)data[j+c]=Math.round((1-z/255)*data[j+c]+z*tmp[c])
  }
 }
}
function audit(img,kind,other){
 const pts=img.mouth?.[kind+'Stats']?.audit;if(!pts?.length||!img.after)return null;
 const pre=pts.map(s=>s.v),post=pts.map(s=>lab(...rgbAt(img.after,s.i)));
 const stats=v=>({l:median(v.map(d=>d[0])),c:median(v.map(chroma)),a:median(v.map(d=>d[1])),b:median(v.map(d=>d[2]))});
 return {n:pts.length,pre:stats(pre),post:stats(post),med:other?median(pts.map((s,i)=>Pro.delta00(lab(...rgbAt(other,s.i)),post[i]))):null}
}
return {contours,geometry,around,lipPlan,teethPlan,plan,apply,audit}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Mouth;
