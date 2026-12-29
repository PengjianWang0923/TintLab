// A final, shared matte pass for interactive, reference and batch images.
// Votes from different crops are correlated. Treat them as evidence, not truth.
const SkinMatte=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {clip,smooth}=T;
function refine(img,F,B,raw,votes,holes,cloth,subjects,added){
 const {w,h,data:d}=img,n=w*h,body=votes?.body;
 const heads=subjects?[...subjects.heads,...subjects.guesses]:[];
 if(body){
  // The initial matte may label a long stretch of backlit skin as hair.
  // Trace a path from well-supported body pixels through repeated body
  // observations. A sharp colour step is much harder to cross than shading.
  const cost=new Uint16Array(n),support=new Uint8Array(n);
  const scale=clip(Math.max(w,h)/1450,.38,1.5),limit=Math.round(1850*scale);
  cost.fill(65535);
  for(let y=0,i=0;y<h;y++){
   const row=cloth?Math.floor((y+.5)*cloth.h/h)*cloth.w:0;
   for(let x=0;x<w;x++,i++){
    const j=i*4,seen=body[i],f=raw[j],b=raw[j+1],hair=raw[j+2];
    if(seen<72||f>68||d[j+3]<180||holes?.alpha[i])continue;
    const clothP=cloth?cloth.map[row+Math.floor((x+.5)*cloth.w/w)]:0;
    if(B[i]>209&&b>80&&hair<112&&seen>155&&clothP<88){cost[i]=0;if(B[i]>=253)continue}
    const repeated=(votes.repeated?.[i]||0)/255;
    if(hair>216&&!repeated||clothP>150)continue;
    const max=Math.max(d[j],d[j+1],d[j+2]);
    if(max<39||heads.some(a=>Math.abs(x-a.x)<a.d*.78&&y>a.y-a.d*.95&&y<a.y+.63*a.d))continue;
    const bright=smooth(66,119,max),strong=smooth(111,202,seen);
    const passHair=1-smooth(59+133*bright,106+110*bright,hair);
    const evidence=Math.max(strong,smooth(111,168,seen)*smooth(23,93,b));
    // An extremely high primary hair score can still be wrong on a
    // smooth rim. Retain protection near heads and on fine strands.
    let rim=0;
    if(hair>90&&repeated&&max>103&&x>1&&x<w-2&&y>1&&y<h-2){
     const z=d[j+1],grain=Math.max(Math.abs(2*z-d[j-8]-d[j+8]),Math.abs(2*z-d[j-w*8]-d[j+w*8]));
     rim=repeated*smooth(103,137,max)*(1-smooth(11,33,grain))*(1-smooth(238,253,hair))
    }
    const weight=Math.max(evidence*passHair,rim)*(1-smooth(45,147,clothP))*smooth(39,61,max);
    if(weight>.01)support[i]=Math.round(255*weight)
   }
  }
  function visit(i,k){
   if(cost[k]>=limit||cost[k]>=cost[i])return;
   const p=i*4,q=k*4,R=d[p]-d[q],G=d[p+1]-d[q+1],B=d[p+2]-d[q+2];
   const e=Math.max(Math.abs(R),Math.abs(G),Math.abs(B))+.48*(Math.abs(R-G)+Math.abs(B-G));
   if(e>32)return;
   const t=cost[k]+8+((e*.56+e*e*.36)|0);
   if(t<cost[i])cost[i]=t
  }
  for(const dir of [1,-1,1,-1]){
   for(let i=dir===1?0:n-1;i>=0&&i<n;i+=dir){
    if(!support[i])continue;
    if(dir===1?i%w!==0:i%w!==w-1)visit(i,i-dir);
    if(dir===1?i>=w:i<n-w)visit(i,i-dir*w)
   }
  }
  for(let i=0;i<n;i++)if(support[i]&&cost[i]<limit){
   const target=Math.round(support[i]*(1-smooth(.60*limit,limit,cost[i])));
   const gain=target-F[i]-B[i];if(gain<=0)continue;
   B[i]+=gain;if(added)added[i]=Math.min(255,added[i]+gain)
  }
 }
 // Within the outside rim, suppress isolated selections that have the
 // colour of the external background rather than of the subject. Require
 // strong evidence on both sides. Never classify background by hue alone.
 const r=Math.max(2,Math.round(Math.max(w,h)/220)),radius=r*2;
 const trim=new Uint8Array(n);
 function delta(i,k){
  const a=i*4,b=k*4;
  return Math.max(Math.abs(d[a]-d[b]),Math.abs(d[a+1]-d[b+1]),Math.abs(d[a+2]-d[b+2]))
 }
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
  const a=F[i]+B[i];
  if(!a||votes[i]>=186||holes?.alpha[i]||x<radius||x>=w-radius||y<radius||y>=h-radius)continue;
  let amount=0;
  for(const step of [r,-r,r*w,-r*w]){
   const o=i+step,k=i-step,far=i+2*step;
   if(F[o]+B[o]>20||F[far]+B[far]>13||votes[far]>52||F[k]+B[k]<168)continue;
   const out=Math.max(delta(i,o),delta(i,far)),inside=delta(i,k);
   amount=Math.max(amount,smooth(9,30,inside-out)*(1-smooth(6,19,out)))
  }
  trim[i]=Math.round(255*amount*(1-smooth(104,186,votes[i])))
 }
 for(let i=0;i<n;i++)if(trim[i]){
  const m=1-trim[i]/255;F[i]=Math.round(F[i]*m);B[i]=Math.round(B[i]*m);
  if(added)added[i]=Math.round(added[i]*m)
 }
 for(const q of holes?.list||[])hairDetails(img,q,F,B,added)
}
function hairDetails(img,{p},F,B,added){
 const {w,h,data}=img,top=p[10],jaw=p[152],lip=p[13];
 const X=jaw[0]-top[0],Y=jaw[1]-top[1],H=Math.hypot(X,Y);
 if(H<70)return;
 const dx=X/H,dy=Y/H;
 // Compare a possible dark strand to measured cheek, not a fixed skin
 // tone. Preserve chromatic shadows and the skin between short strands.
 const lum=i=>.27*data[i*4]+.65*data[i*4+1]+.08*data[i*4+2];
 const hist=new Uint32Array(256);
 let n=0;
 for(let y=Math.max(0,Math.floor(lip[1]-.53*H));y<Math.min(h,lip[1]+.53*H);y+=3)
 for(let x=Math.max(0,Math.floor(lip[0]-.75*H));x<Math.min(w,lip[0]+.75*H);x+=3){
  const i=y*w+x,v=((x-lip[0])*dx+(y-lip[1])*dy)/H;
  if(v<-.42||v>-.04||F[i]<181)continue;
  hist[Math.floor(lum(i))]++;n++
 }
 if(n<60)return;
 let level=0,total=0;for(;level<255;level++)if((total+=hist[level])>.6*n)break;
 const lift=clip(level,28,194);
 const regions=[[jaw,.62,.10,.36],[lip,.32,-.055,.126]];
 for(const ids of [[70,107],[336,300]]){
  const a=p[ids[0]],b=p[ids[1]],span=Math.hypot(a[0]-b[0],a[1]-b[1])/H;
  if(span>.083&&span<.49)regions.push([[(a[0]+b[0])/2,(a[1]+b[1])/2],span*.7,0,.101])
 }
 // Take the strongest evidence only, so overlaps cannot cut holes.
 const R=Math.ceil(H*.94),left=Math.max(0,Math.floor(lip[0]-R)),right=Math.min(w,Math.ceil(lip[0]+R));
 const t=Math.max(0,Math.floor(lip[1]-R)),bt=Math.min(h,Math.ceil(lip[1]+R));
 const cols=right-left,rows=bt-t;
 if(cols<=0||rows<=0)return;
 const soft=new Uint8Array(cols*rows);
 for(let y=t;y<bt;y++)for(let x=left;x<right;x++){
  const i=y*w+x,j=4*i;
  if(F[i]+B[i]<1)continue;
  const dark=1-smooth(.55,.92,lum(i)/lift);if(!dark)continue;
  const c=Math.max(data[j],data[j+1],data[j+2])-Math.min(data[j],data[j+1],data[j+2]);
  const neutral=1-smooth(.065,.201,c/lift);if(!neutral)continue;
  let mask=0;
  for(const [a,rx,off,ry] of regions){
   const u=((x-a[0])*dy-(y-a[1])*dx)/(H*rx),v=(((x-a[0])*dx+(y-a[1])*dy)/H-off)/ry;
   mask=Math.max(mask,1-smooth(.27,1,u*u+v*v))
  }
  soft[(y-t)*cols+x-left]=Math.round(240*mask*neutral*dark)
 }
 // Soften the material estimate without smoothing the subject. This
 // prevents compression blocks becoming visible in low light.
 const blur=Math.max(1,Math.min(8,Math.round(.012*H)));
 const tmp=new Uint8Array(soft.length);
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
  const k=y*cols+x;
  let total=0;for(let u=-blur;u<=blur;u++)total+=soft[y*cols+clip(x+u,0,cols-1)];
  tmp[k]=Math.round(total/(2*blur+1))
 }
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
  const k=y*cols+x,i=(y+t)*w+x+left;
  let total=0;for(let v=-blur;v<=blur;v++)total+=tmp[clip(y+v,0,rows-1)*cols+x];
  if(total||soft[k]){
   const m=1-(.2*soft[k]+.8*total/(2*blur+1))/255;
   F[i]=Math.round(F[i]*m);B[i]=Math.round(B[i]*m);if(added)added[i]=Math.round(added[i]*m)
  }
 }
}
return {refine}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=SkinMatte;
