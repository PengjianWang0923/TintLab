/* TintLab Pro — choice of region, layer complexity and evaluation.
 * CIEDE2000, kL=kC=kH=1. Distances here are to a style goal, not beauty scores.
 */
const Pro=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const Cast=typeof module!=='undefined'&&module.exports?require('./scene.js'):Scene;
const Style=typeof module!=='undefined'&&module.exports?require('./appearance.js'):Appearance;
const J=typeof module!=='undefined'&&module.exports?require('./joint.js'):Joint;
const {smooth,median,lab,fit,formula,ZERO,singleGoal}=T;
const profileCache=new WeakMap(),partitions=new WeakMap();
function bands(rows,n){
 if(!profileCache.has(rows))profileCache.set(rows,new Map());
 const m=profileCache.get(rows);
 if(!m.has(n))m.set(n,T.bands(rows,n));
 return m.get(n)
}
function delta00(x,y){
 const [l,a,b]=x,[L,A,B]=y,rad=Math.PI/180;
 const cMean=(Math.hypot(a,b)+Math.hypot(A,B))/2;
 const ratio=c=>Math.sqrt(c**7/(c**7+25**7));
 const k=1+.5*(1-ratio(cMean));
 const c=Math.hypot(k*a,b),C=Math.hypot(k*A,B);
 const hue=(p,q)=>p===0&&q===0?0:(Math.atan2(q,k*p)/rad+360)%360;
 const h=hue(a,b),H=hue(A,B),u=H-h,z=H+h;
 const dh=c*C===0?0:Math.abs(u)<=180+1e-10?u:u>180?u-360:u+360;
 const hm=c*C===0?z:Math.abs(u)<=180+1e-10?z/2:(z+(z<360?360:-360))/2;
 const cm=(C+c)/2,l2=((L+l)/2-50)**2,cos=v=>Math.cos(rad*v);
 const t=1-.17*cos(hm-30)+.24*cos(2*hm)+.32*cos(3*hm+6)-.20*cos(4*hm-63);
 const rt=-2*ratio(cm)*Math.sin(rad*60*Math.exp(-(((hm-275)/25)**2)));
 const dl=(L-l)/(1+.015*l2/Math.sqrt(20+l2)),dc=(C-c)/(1+.045*cm);
 const dH=2*Math.sqrt(C*c)*Math.sin(rad*dh/2)/(1+.015*cm*t);
 return Math.sqrt(dl*dl+dc*dc+dH*dH+rt*dc*dH)
}
const amount=(rgb,m,ch)=>m*(ch==='r'?rgb[0]:ch==='g'?rgb[1]:1);
function weighted(img,ch){
 if(ch!=='r'&&ch!=='g')return img;
 const face=new Uint8Array(img.face.length),body=new Uint8Array(img.body.length);
 for(let i=0,j=ch==='g'?1:0;i<face.length;i++,j+=4){
  const w=img.data[j]/255;
  face[i]=Math.round(img.face[i]*w);body[i]=Math.min(255-face[i],Math.round(img.body[i]*w))
 }
 return {...img,face,body}
}
function predicted(s,op){
 const out=op(...s.rgb,[]),w=s.alpha??1;
 return out.map((x,i)=>s.rgb[i]+(x-s.rgb[i])*w)
}
function error(rows,p){
 const op=formula(p);let sum=0,w=0;
 for(const s of rows){
  const v=lab(...predicted(s,op));
  sum+=s.weight*delta00(v,s.t)**2; w+=s.weight
 }
 return Math.sqrt(sum/Math.max(w,1e-12))
}
function cost(p){
 const n=p.filter(Boolean).length,c=p.slice(1,4).some(Boolean),neut=p.slice(12).some(Boolean);
 return n*.032+(c?.045:0)+(neut?.045:0)+p.reduce((a,x,i)=>a+Math.abs(x)*(i>.5?.0011:.0005),0)
}
// Select on spatial validation blocks. Do not use the final holdout to optimize.
function rating(tr,val,p,detail){
  // Strongly opposing EV and CMY are fragile across different render engines.
  const e=.58*error(tr,p)+.42*error(val,p);
  let fragile=0;
  if(p[0]&&p.slice(4).some(Boolean)){
   const low=p.map((x,i)=>i<4?x:.78*x),high=p.map((x,i)=>i<4?x:1.22*x);
   fragile=Math.max(0,(error(tr,low)+error(tr,high))/2-error(tr,p));
  }
  let lightCost=0;
  if(tr.some(s=>s.lock)){
   const op=formula(p);
   let sum=0,n=0;
   for(const s of tr)if(s.lock){
    const d=lab(...predicted(s,op))[0]-s.v[0];
    sum+=s.weight*d*d;n+=s.weight
   }
   lightCost=.66*Math.sqrt(sum/Math.max(n,1e-9))
  }
  return lightCost+e+cost(p)*(detail?.61:.89)+fragile*(detail?.33:.62)+p.slice(4).reduce((a,x)=>a+.00072*(Math.max(0,Math.abs(x)-34)**2),0)
}
function optimize(tr,val=tr,detail=false){
 const rate=p=>rating(tr,val,p,detail);
 let best=ZERO(),value=rate(best);
 if(value<.08)return best;
 const options=[[0],[0,4,5,6],[0,8,9,10],[0,12,13,14],[4,5,6],[12,13,14],[0,5,6],[4,5,6,7],[0,5,6,7],[0,4,5,7]];
 if(detail)options.push(undefined);
 for(const keys of options){
  let p=fit(tr,keys),score=rate(p);
  // Greedy backward elimination includes zero as a candidate.
  for(let step=0;step<p.length;step++){
   let next=null;
   for(let i=0;i<p.length;i++)if(p[i]){
    const q=p.slice();q[i]=0;const e=rate(q);
    if(e<=score+1e-7){next=q;score=e}
   }
   if(next===null)break;p=next
  }
  if(score<value-.00001){value=score;best=p}
 }
 return best
}
function localTarget(bin,o){
 const [l,a,b]=bin.v,fade=smooth(6,46,l)*(1-smooth(67,97,l)),power=T.clip(o.power/100,0,1.2);
 const x=T.clip(5.5-.84*a,-6,16)+(o.rose-12)*.083-o.warm*.015;
 const y=T.clip(9.7-.78*b,-6,13)+o.warm*.094-(o.rose-12)*.014;
 return [l+(o.lockL?0:o.light*.1*power*(.12+.88*fade)),a+power*x*(.23+.77*fade),b+power*y*(.23+.77*fade)]
}
function singleTarget(bin,med,o){
 const v=bin.v,g=singleGoal(v,med,o);
 {
  const c=Math.hypot(v[1],v[2]),h=Math.atan2(v[2],v[1])*180/Math.PI;
  // Resist homogenizing already plausible skin. Preserve the user's explicit preference.
  const retain=.68*smooth(33,42,h)*(1-smooth(52,61,h))*smooth(8,14,c)*(1-smooth(22,31,c));
  if(retain>0){
   const base=singleGoal(v,med,{...o,rose:0,warm:0});
   for(let i=1;i<=2;i++)g[i]-=(base[i]-v[i])*retain
  }
 }
 if(o.lockL)g[0]=v[0];
 return g
}
function split(group){
 if(!partitions.has(group))partitions.set(group,partition(group));
 return partitions.get(group)
}
function partition(group){
 const val=[],tr=[];
 for(const s of group.tr)((Math.floor(s.x/37)*3+Math.floor(s.y/37)*7)%5===0?val:tr).push(s);
 if(tr.length<42||val.length<26)return {tr:group.tr,val:[],test:group.test};
 return {tr,val,test:group.test}
}
function prepare(src,ref,options={}){
 const o={light:0,rose:0,warm:0,power:100,scope:'auto',channel:'none',detail:false,...options};
 if(src.mono||ref?.mono)return null;
 o.recovered=src.recovered||[];
 o.offset=Style.offset(src,ref,o);
 const cast=!ref&&src.cast||null;
 const data=[];
 for(let k=0;k<2;k++){
  const group=split(src.set[k]);if(group.tr.length<16)continue;
  let refKey=k;
  if(ref&&ref.set[k].tr.length<16)refKey=1-k;
  if(ref&&ref.set[refKey].tr.length<16)return null;
  const g=ref?split(ref.set[refKey]):null,n=group.tr.length;
  const med=group.tr[Math.floor(n/2)].v[0],scale=(k===0?1.45:1)*Math.min(1,Math.sqrt(n/180));
  const profile=g?bands(group.tr,19):null,guide=g?bands(g.tr,19):null;
  const confidence=g?(refKey===k?1:.47)*Math.min(1,Math.sqrt(g.tr.length/100)):0;
  const local=!!(!ref&&!cast&&src.local&&n>=16&&median(group.tr.map(s=>s.v[1]))< -1.8);
  const lock=!!(o.lockL||(cast||local)&&!o.light||g&&(!o.power||Math.abs(o.light*.1+(k===0?o.faceLift||0:0)+o.offset)<.001));
  const probes=lock?Style.probes(group.tr,o.channel):[];
  function make(key,num){
   if(!group[key].length||key!=='tr'&&group[key].length<22)return [];
   const bins=bands(group[key],num);
   const rows=bins.map(s=>({...s,k,lock,local,y:J.luma(...s.rgb),
    t:src.guard?s.v:guide?Style.intent(s,profile,guide,o,k,confidence):cast?Cast.target(s,med,o,cast):local?localTarget(s,o):singleTarget(s,med,o),alpha:amount(s.rgb,s.m,o.channel),
    weight:scale*(.32+.68*Math.sin(Math.PI*s.q))/bins.length}))
   return cast?.lip&&k===0&&key==='tr'?Cast.addLipRows(rows,src.lips,k,o.channel):rows
  }
  const train=make('tr',15),val=make('val',11),test=make('test',11);
  data.push({k,train,val,test,lock,probes,fallback:k!==refKey,n})
 }
 return data.length?{data,o,cast,allowFringe:src.allowFringe}:null
}
function solve(src,ref,o){return choose(prepare(src,ref,o))}
function choose(args){
 if(!args)return null;
 const {data,o}=args;
 function run(parts,id){
  const train=parts.flatMap(q=>q.train),valid=parts.map(q=>q.k);
  const val=parts.flatMap(q=>q.val.length?q.val:q.train),test=parts.flatMap(q=>q.test.length?q.test:q.train);
  const checks=parts.filter(d=>d.lock);
  const safe=checks.length?(p,q)=>Style.safe(p,q,checks,J.weight):null;
  const r=J.search(train,val,test,o,id,{optimize,error,cost,rating,safe});
  r.local=!!train.some(t=>t.local&&t.k===0);
  r.fringe=!!(args.allowFringe&&r.local&&J.dark(r.range)&&!r.locked&&o.rangeMode==='auto'&&o.channel==='none'&&r.p[12]<-6&&o.power>0);
  r.blend=r.fringe?Math.min(1,o.power*.01)*T.clip((o.edgeStrength??100)*.01):0;
  return {...r,id,valid,scene:args.cast?{...args.cast,lip:args.cast.lip&&valid.includes(0)}:null,protectedLight:checks.length>0,sharedOffset:o.offset,test:parts.every(q=>q.test.length>0),partial:parts.length===2&&parts.filter(q=>q.test.length).length===1,fallback:parts.some(q=>q.fallback)}
 }
 if(data.length===2&&(o.scope==='dual'||o.faceLift>0&&o.scope==='auto'))return data.map(g=>run([g],String(g.k)));
 const one=run(data,'all');
 if(o.scope!=='auto'||data.length!==2||data.some(d=>!d.val.length||d.n<68))return [one];
 const two=data.map(g=>run([g],String(g.k)));
 const e=(d,r)=>.55*error(J.effectiveRows(d.val,r.range),r.p)+.45*error(J.effectiveRows(d.train,r.range),r.p)+J.count(r.range)*.055;
 const combined=data.map(d=>e(d,one)),separate=data.map((d,i)=>e(d,two[i]));
 const merged=a=>(a[0]*1.45+a[1])/2.45;
 const gain=merged(combined)-merged(separate);
 const extra=two[0].count+two[1].count-one.count;
 if(gain>Math.max(.22,.1*merged(combined))+.015*Math.max(0,extra)&&separate.every((v,i)=>v<=combined[i]+.12))return two;
 return [one]
}
// Paired recheck after a real export. Require matching geometry and unchanged background.
function compare(img,actual,rs){
 const {w,h,data,after}=img,view={w,h,data:actual},expect={w,h,data:after};
 let aa=0,bb=0,ab=0,cc=0,bc=0;
 const bg=[],skip=Math.max(2,Math.floor(Math.sqrt(w*h/8000)));
 for(let y=skip;y<h-skip;y+=skip)for(let x=skip;x<w-skip;x+=skip){
  const j=y*w+x,i=4*j;
  if(data[i+3]<220||actual[i+3]<220)continue;
  if(img.face[j]+img.body[j]<12)bg.push((Math.abs(data[i]-actual[i])+Math.abs(data[i+1]-actual[i+1])+Math.abs(data[i+2]-actual[i+2]))/3);
  for(const d of [skip*4,skip*w*4]){
   const a=data[i+1+d]-data[i+1-d],b=actual[i+1+d]-actual[i+1-d];aa+=a*a;bb+=b*b;ab+=a*b;
   const c=after[i+1+d]-after[i+1-d];cc+=c*c;bc+=b*c
  }
 }
 const corr=Math.max(ab/Math.max(1,Math.sqrt(aa*bb)),bc/Math.max(1,Math.sqrt(cc*bb)));
 if(corr<.92)throw Error('构图或细节未对齐。请导入当前这张照片的同裁切、同方向成片。');
 if(bg.length>100&&median(bg)>6)throw Error('皮肤以外的画面也有明显变化，请保留相同底图与全局调色再复核。');
 return rs.map(r=>{
  let rows=[],dist=[];
  for(const k of r.valid){
   let pairs=img.stats.set[k].all.filter(s=>s.m>.86);
   const stride=Math.max(1,Math.ceil(pairs.length/1750));
   pairs=pairs.filter((s,i)=>i%stride===0).map(s=>{
    const rgb=T.pixel(view,s.x,s.y),goal=T.pixel(expect,s.x,s.y),v=lab(...rgb),t=lab(...goal);
    dist.push(delta00(v,t));return {rgb,goal}
   });
   if(pairs.length<24)continue;
   const n=Math.min(15,Math.floor(pairs.length/8));
   for(let i=0;i<n;i++){
    const arr=pairs.slice(Math.floor(pairs.length*i/n),Math.floor(pairs.length*(i+1)/n)),rgb=T.center(arr,'rgb');
    rows.push({rgb,v:lab(...rgb),t:lab(...T.center(arr,'goal')),weight:(k===0?1.45:1)/n})
   }
  }
  if(!rows.length)return null;
  const med=median(dist),before=error(rows,ZERO());
  let p=med<1.0||before<.85?ZERO():optimize(rows);
  if(error(rows,p)>before-.35)p=ZERO();
  return {n:dist.length,med,p,before,after:error(rows,p)}
 })
}
return {solve,prepare,choose,weighted,predicted,delta00,compare,error,optimize}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Pro;
