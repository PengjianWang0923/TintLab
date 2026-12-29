/* Scene-aware, single-frame colour. The grade is estimated only as a direction.
 * Use several lightness bands, spatial coverage, and agreement with the skin
 * residual. One colourful object should not turn on the feature by itself. */
const Scene=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {smooth,clip,mix,lab,median}=T;
const norm=(a,b)=>Math.max(1e-6,Math.hypot(a,b));
function ambient(img){
 const {face,body,data,w,h}=img,step=Math.max(2,Math.floor(Math.sqrt(w*h/14600)));
 const bins=[[],[],[],[]],cells=Array.from({length:24},()=>[]);
 let all=0,background=0;
 for(let y=step>>1;y<h;y+=step)for(let x=step>>1;x<w;x+=step){
  const i=y*w+x,j=4*i;
  if(face[i]+body[i]>16||data[j+3]<236)continue;
  background++;
  const [l,a,b]=lab(data[j]/255,data[j+1]/255,data[j+2]/255);
  if(l<7||l>=98||Math.hypot(a,b)>90)continue;
  const item=[a,b];bins[l<33?0:l<63?1:l<89?2:3].push(item);
  cells[Math.floor(x/w*4)+4*Math.floor(y/h*6)].push(item);all++
 }
 function compact(group,limit){
  if(group.length<limit)return null;
  const a=median(group.map(v=>v[0])),b=median(group.map(v=>v[1])),c=norm(a,b);
  const support=group.filter(([u,v])=>(u*a+v*b)/(norm(u,v)*c)>.76).length/group.length;
  const spread=median(group.map(([u,v])=>Math.hypot(u-a,v-b)));
  return {a,b,c,support,spread,n:group.length}
 }
 const bands=bins.map(b=>compact(b,Math.max(32,all*.025))),areas=cells.map(g=>compact(g,18)).filter(Boolean);
 const good=bands.filter((s,k)=>s&&s.c>[4,9,10,5][k]&&s.support>.62&&s.spread<s.c*.93);
 let x=0,y=0,wSum=0;
 for(const s of good){
  const z=Math.sqrt(s.n)*s.support*Math.min(1,s.c/18);
  x+=z*s.a/s.c;y+=z*s.b/s.c;wSum+=z
 }
 const c=norm(x,y),a=x/c,b=y/c,coherence=wSum?c/wSum:0;
 const agrees=t=>t.c>4&&(t.a*a+t.b*b)/t.c>.77;
 const spatial=areas.filter(agrees).length/Math.max(1,areas.length);
 const covered=good.filter(agrees).reduce((n,t)=>n+t.n,0)/Math.max(1,all);
 const count=good.filter(agrees).length;
 const strong=good.some(s=>agrees(s)&&s.c>=15);
 const usable=all>200&&all/Math.max(1,background)>.38&&strong&&count>=2&&coherence>.875&&covered>.39&&spatial>.40&&areas.length>=6;
 return {a,b,count,coherence,covered,spatial,usable}
}
function label(a,b){
 if(Math.abs(a)>.76&&Math.abs(b)<.52)return a>0?'红':'绿';
 if(Math.abs(b)>.85&&Math.abs(a)<.16)return b>0?'黄':'蓝';
 return b>0?(a<0?'黄绿':'暖橙'):(a<0?'青蓝':'蓝紫')
}
function diagnose(env,stats){
 const group=stats.set[0].tr.length>=30?stats.set[0].tr:stats.set[1].tr;
 if(!env||stats.mono||group.length<24)return {active:false,label:'',agreement:0};
 const rows=group.slice(Math.floor(group.length*.17),Math.ceil(group.length*.82));
 const [l,a,b]=T.center(rows,'v'),refC=(13.5+6*Math.sin(l*Math.PI/100))*(1-.74*smooth(67,99,l));
 const da=a-refC*.68,db=b-refC*.73,len=norm(da,db);
 const agreement=(da*env.a+db*env.b)/len;
 // Brightening or saturated skin alone is ambiguous. Leave plausible
 // red-to-amber skin on the standard path even if a warm prop occupies much
 // of the unclipped background. The user may still opt in manually.
 const h=Math.atan2(b,a)*180/Math.PI,ambiguous=norm(a,b)>8&&h>=28&&h<=61;
 const active=!ambiguous&&env.usable&&len>7.5&&agreement>.66&&len*agreement>6.5;
 const known=env.usable&&agreement>.3;
 const u=known?env.a:da/len,v=known?env.b:db/len;
 // A coloured key light can affect the face alone. Demand a reliable face
 // signal across three brightness strata. It says nothing about the room.
 const bands=[0,1,2].map(i=>rows.slice(Math.floor(i*rows.length/3),Math.floor((i+1)*rows.length/3)));
 const local=!active&&stats.set[0].tr.length>=100&&l>=23&&l<86&&a< -3.8&&b<14&&len>14&&
  bands.every(bin=>bin.filter(s=>s.v[1]<-2.2).length>.64*bin.length);
 return {active,local,label:known?label(u,v):'',u,v,agreement,offset:len,center:[l,a,b],count:env.count,covered:env.covered,spatial:env.spatial}
}
function options(info,o){
 if(!info?.center||o.castMode==='off'||o.castMode!=='keep'&&!info.active)return null;
 return {...info,keep:clip((o.retain??60)*.01),lip:!!o.pairLips}
}
function target(s,med,o,info){
 const [l,a,b]=s.v,{u,v,keep,center}=info;
 const base=T.singleGoal(s.v,med,{light:0,rose:0,warm:0,power:100});
 const mid=T.singleGoal(center,med,{light:0,rose:0,warm:0,power:100});
 // Preserve both the cast along the illuminant axis and local colour details.
 // Less correction at the extremes keeps practical lights and shadows connected.
 const fade=smooth(8,33,l)*(1-smooth(70,96,l)),roll=.42+.58*fade;
 const da=mix(base[1]-a,mid[1]-center[1],.45*fade);
 const db=mix(base[2]-b,mid[2]-center[2],.45*fade);
 const proj=da*u+db*v;
 const along=1-keep,across=(1-keep)*1.12;
 let x=proj*u*along+(da-proj*u)*across;
 let y=proj*v*along+(db-proj*v)*across;
 // User preferences are relative to the retained grade. Preserve the default
 // gentle rosy accent without adding a second white-light correction.
 x+=((o.rose-12)*.083+1.0*along-o.warm*.015)*fade;
 y+=(o.warm*.094-(o.rose-12)*.014-.17*along)*fade;
 const n=norm(x,y),cap=15*(1-keep)+.65+Math.min(4,(Math.abs(o.rose-12)+Math.abs(o.warm))*.085);
 const amount=roll*clip(o.power/100,0,1.2)*Math.min(1,cap/n);
 return [l+(o.lockL?0:o.light*.1*o.power*.01*(.12+.88*fade)),a+x*amount,b+y*amount]
}
// The lip samples retain their natural difference from surrounding skin.
// They inherit the intended local shift, never the absolute skin colour.
function addLipRows(rows,lips,k,channel){
 if(!lips?.length||!rows.length)return rows;
 const sw=rows.reduce((n,s)=>n+s.weight,0);
 const more=lips.map(t=>{
  let x=0,y=0,z=0,w=0;
  for(const s of rows){
   const a=s.weight*(.025+Math.exp(-.5*((t.v[0]-s.v[0])/9)**2));
   x+=a*(s.t[1]-s.v[1]);y+=a*(s.t[2]-s.v[2]);z+=a*(s.t[0]-s.v[0]);w+=a
  }
  const [l,a,b]=t.v,alpha=t.m*(channel==='r'?t.rgb[0]:channel==='g'?t.rgb[1]:1);
  return {...t,lip:true,k,lock:rows[0].lock,y:100*(.2126*t.rgb[0]+.7152*t.rgb[1]+.0722*t.rgb[2]),alpha,
   t:[l+z/w,a+.84*x/w,b+.95*y/w],weight:sw*.30/lips.length}
 });
 return rows.concat(more)
}
function sampleLips(img){
 const {lip,w,h}=img;
 if(!lip)return [];
 const samples=[];
 for(let i=0;i<lip.length;i++){
  if(lip[i]<190)continue;const x=i%w,y=Math.floor(i/w);
  if(x<3||x>=w-3||y<3||y>=h-3||lip[i-2]<80||lip[i+2]<80||lip[i-2*w]<80||lip[i+2*w]<80)continue;
  if((x+2*y)%5!==0)continue;
  const rgb=T.pixel(img,x,y),v=lab(...rgb);
  if(v[0]>10&&v[0]<90)samples.push({rgb,v,m:lip[i]/255});
 }
 if(samples.length<14)return [];
 samples.sort((a,b)=>a.v[0]-b.v[0]);return T.bands(samples,7)
}
// Prepare the actual mask before the brightness gate. Original inputs and masks
// are not overwritten. Exports and preview use the same combined matte.
function protectSpeculars(img){
 // Coverage and colour weight are separate. A clipped highlight can be
 // within the skin selection while receiving very little colour.
 const {data,face,body}=img;
 if(!data||!body||!face)return null;
 let m=null;
 for(let i=0,j=0;i<face.length;i++,j+=4){
  if(!(face[i]+body[i])||data[j]<=232||data[j+1]<=232||data[j+2]<=232)continue;
  if(!m)m={face:face.slice(),body:body.slice()};
  const f=1-.88*smooth(232,253,Math.min(data[j],data[j+1],data[j+2]));
  m.face[i]=Math.round(face[i]*f);m.body[i]=Math.round(body[i]*f)
 }
 return m
}
function prep(img,o,ref=false){
 const st=img.stats;
 if(!img.ambient)img.ambient=ambient(img);
 const info=diagnose(img.ambient,st),use=ref?null:options(info,o);
 img.sceneInfo=info;img.sceneBase=protectSpeculars(img);img.canLip=false;
 if(!ref&&!use&&o.castMode!=='off'&&info.local)return {...st,local:true,allowFringe:!!img.details?.fringe?.some(x=>x>12)};
 if(!use)return st;
 const candidates=st.set[0].tr.length>=16?sampleLips(img):[];
 img.canLip=!!candidates.length;
 const lips=use.lip?candidates:[];
 use.lip=!!lips.length;use.features=!!img.rim;
 if(img.rim){
  const {face,body}=img.sceneBase||{face:img.face.slice(),body:img.body.slice()};
  for(let i=0;i<face.length;i++){
   const gain=1-Math.max(img.rim[i],use.lip?0:img.lipRim[i])/255;
   body[i]=Math.round(gain*body[i]);face[i]=Math.min(255-body[i],Math.round(gain*face[i])+(use.lip?img.lip[i]:0))
  }
  img.sceneBase={face,body}
 }
 return {...st,cast:use,lips}
}
function base(img){return img?.sceneBase?{...img,...img.sceneBase}:img}
return {ambient,diagnose,options,target,addLipRows,prep,base,protectSpeculars}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Scene;
