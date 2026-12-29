/* Reference transfer in D50 Lab. L* is chosen by the source and user.
 * Compare two smooth colour profiles at a common lightness. Transfer a bounded
 * rotation and a partial relative chroma change, never an absolute complexion.
 */
const Appearance=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {clip,smooth,mix,median,lab}=T,rad=Math.PI/180;
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
function local(profile,L){
 let weights=0,l=0,a=0,b=0;
 // The floor gives a midtone fallback where the two images have little overlap.
 for(const s of profile){
  const [y,u,v]=s.v,c=Math.hypot(u,v);
  const w=(.06+Math.exp(-.5*((y-L)/7.5)**2))*(.38+.62*Math.sin(s.q*Math.PI))*
   (.12+.88*smooth(11,29,y)*(1-smooth(72,94,y)))*(.20+.80*smooth(1,8,c));
  weights+=w;l+=y*w;a+=u*w;b+=v*w
 }
 l/=weights;a/=weights;b/=weights;
 return {l,c:Math.hypot(a,b),h:Math.atan2(b,a)}
}
function intent(s,src,ref,o,k,reliability=1){
 const [l,a,b]=s.v,originalC=Math.hypot(a,b),originalH=Math.atan2(b,a);
 const u=local(src,l),v=local(ref,l);
 const gap=Math.abs(u.l-v.l),overlap=1-smooth(6,32,gap);
 const confidence=reliability*(.64+.36*overlap)*smooth(1.8,8,v.c);
 const fade=smooth(9,32,l)*(1-smooth(72,96,l));
 // With an exposure difference in the cube-root part of Lab, chroma and
 // (L*+16) scale together. Temper the correction at highlights and cap it.
 const exposure=clip((u.l+16)/(v.l+16),.72,1.34);
 const adapted=v.c*mix(1,exposure,.86*(1-smooth(68,92,Math.max(u.l,v.l))));
 const dc=clip(Math.log((adapted+3)/(u.c+3)),-.31,.34)*.64;
 const dh=clip(angle(v.h-u.h),-14*rad,14*rad)*.88;
 const c=originalC+clip((originalC+2)*Math.expm1(dc),-3.0,3.8);
 const h=originalH+dh;
 const rawA=c*Math.cos(h)-a,rawB=c*Math.sin(h)-b;
 // At very low source chroma the polar angle is unstable.
 const polar=smooth(3,10,Math.min(u.c,originalC));
 const da=mix(clip(adapted*Math.cos(v.h)-u.c*Math.cos(u.h),-4,4)*.75,rawA,polar);
 const db=mix(clip(adapted*Math.sin(v.h)-u.c*Math.sin(u.h),-4,4)*.75,rawB,polar);
 const power=clip(o.power/100,0,1.2);
 const lift=(k===0?o.faceLift:0)||0;
 // Optional reference lighting is a single shared offset. No separate
 // face/body exposure transfer, even when both zones have distinct recipes.
 const targetL=o.lockL?l:l+(o.light*.10+lift+(o.offset||0))*(.12+.88*fade)*power;
 return [targetL,a+power*fade*(confidence*da+o.rose*.083-o.warm*.015),
                 b+power*fade*(confidence*db+o.warm*.094-o.rose*.014)]
}
function offset(src,ref,o){
 if(!ref||!o.follow||o.lockL)return 0;
 const diff=[];
 for(let k=0;k<2;k++){
  const u=src.set[k].tr,v=ref.set[k].tr;
  if(u.length<24||v.length<24)continue;
  diff.push(v[Math.floor(v.length/2)].v[0]-u[Math.floor(u.length/2)].v[0])
 }
 if(!diff.length||Math.min(...diff)*Math.max(...diff)<0)return 0;
 return clip(median(diff),-4,4)*clip(o.follow/100)
}
// Keep a small set of individual colours away from the fitting bin averages.
// Use training samples only. Check the actual recipe rather than secretly
// replacing rendered lightness, which would make manual reproduction impossible.
function probes(rows,channel){
 const probes=[],step=Math.max(1,Math.floor(rows.length/490));
 for(let i=0;i<rows.length;i+=step){
  const {v,rgb,m}=rows[i],y=(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])*100;
  const a=m*(channel==='r'?rgb[0]:channel==='g'?rgb[1]:1);
  probes.push([rgb[0],rgb[1],rgb[2],v[0],y,a])
 }
 return probes
}
function safe(p,q,checks,weight){
 if(!p.some(Boolean)||!checks.length)return true;
 const f=T.formula(p),rgb=[];
 for(const {probes,lock} of checks){
  if(!lock||!probes.length)continue;
  let mean=0,large=0,extreme=0;
  for(const [r,g,b,l,y,w] of probes){
   f(r,g,b,rgb);const a=w*weight(y,q);
   const dl=lab(mix(r,rgb[0],a),mix(g,rgb[1],a),mix(b,rgb[2],a))[0]-l;
   mean+=dl;
   if(Math.abs(dl)>.7)large++;
   if(Math.abs(dl)>1.25)extreme++
  }
  if(Math.abs(mean/probes.length)>.20||large>probes.length*.05||extreme>probes.length*.012)return false
 }
 return true
}
return {intent,offset,probes,safe}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Appearance;
