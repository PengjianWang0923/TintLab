/* Interactive skin mask. No photo leaves the browser. The confidence field is
 * a read-only guide, never a change to the automatic selection. */
const SkinPen=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {smooth,clip}=T;
const TILE=64, BUDGET=24*1024*1024;
// Compare travel through the image to trusted foreground and background.
// Strong intensity and chroma edges cost more than travel over continuous skin.
function distance(w,h,data,state,near){
 const n=w*h,fg=new Uint16Array(n),bg=new Uint16Array(n),max=4095;
 const scale=clip(Math.max(w,h)/1400,.42,1.35),step=Math.round(7/scale);
 for(let i=0;i<n;i++){
  if(state[i]!==2)fg[i]=max;
  if(state[i]!==0)bg[i]=max
 }
 function relax(i,k){
  const j=4*i,l=4*k,dr=data[j]-data[l],dg=data[j+1]-data[l+1],db=data[j+2]-data[l+2];
  const e=Math.max(Math.abs(dr),Math.abs(dg),Math.abs(db))+.42*(Math.abs(dr-dg)+Math.abs(db-dg));
  const cost=step+Math.round(.45*e+.155*e*e);
  if(fg[k]+cost<fg[i]){fg[i]=fg[k]+cost;near[i]=near[k]}
  if(bg[k]+cost<bg[i])bg[i]=bg[k]+cost
 }
 for(const d of [1,-1,1,-1])for(let i=d===1?0:n-1;i>=0&&i<n;i+=d){
  if(state[i]!==1)continue;
  if(d===1?i%w!==0:i%w!==w-1)relax(i,i-d);
  if(d===1?i>=w:i<n-w)relax(i,i-d*w)
 }
 return {fg,bg}
}
function guide(img,face,body,pair,second,holes,details,cloth){
 const {w,h,data}=img,n=w*h,cap=new Uint8Array(n),zone=new Uint8Array(n);
 const state=new Uint8Array(n),trust=new Uint8Array(n),barrier=new Uint8Array(n);
 for(let y=0,i=0;y<h;y++){
  const row=cloth?Math.floor((y+.5)*cloth.h/h)*cloth.w:0;
  for(let x=0;x<w;x++,i++){
   const j=4*i,skin=face[i]+body[i],hair=pair[j+2],hole=holes?.alpha[i]||0;
   const r=data[j],g=data[j+1],b=data[j+2],hi=Math.max(r,g,b);
   if(data[j+3]<96||hole>59||hi<21){barrier[i]=3;continue}
   const fabric=cloth?cloth.map[row+Math.floor((x+.5)*cloth.w/w)]:0;
   const raw=Math.min(255,pair[j]+pair[j+1]),multi=second?.[i]||0;
   const support=Math.max(raw,Math.round(.86*multi));
   if((hair>153&&multi<138||fabric>162&&multi<149)&&skin<136)barrier[i]=2;
   else if(skin<88&&(details?.skip[i]||details?.edge[i]>201||raw<16&&multi<30))barrier[i]=1;
   const type=face[i]===body[i]?(pair[j]>pair[j+1]?1:2):face[i]>body[i]?1:2;
   // Existing automatic skin may be restored after erasing, including
   // difficult ears. Its mere presence never propagates through a barrier.
   if(skin){cap[i]=skin;zone[i]=type}
   if(skin>=183){state[i]=2;continue}
   if(hair>94||(fabric>181&&raw<60&&multi<204)||(fabric>150&&multi<76)||
      details?.skip[i]||support<14)continue;
   state[i]=1;trust[i]=support;
   if(!zone[i])zone[i]=type
  }
 }
 const {fg,bg}=distance(w,h,data,state,zone);
 // Resolve vague contours against nearby samples on BOTH sides. Using
 // the soft model alone can extend a cheek into a similarly lit wall.
 const offsets=[],scale=clip(Math.max(w,h)/1400,.42,1.35);
 for(const r of [3,6,10,16,25,37,53]){
  const dirs=r<7?8:12;
  for(let d=0;d<dirs;d++){
   const a=d*2*Math.PI/dirs,dx=Math.round(r*scale*Math.cos(a)),dy=Math.round(r*scale*Math.sin(a));
   offsets.push({dx,k:dx+dy*w,fee:r*.24})
  }
 }
 function boundary(i,prior,side){
  const x=i%w,j=i*4,r=data[j],g=data[j+1],b=data[j+2];
  let skin=140,other=140;
  for(let t=0;t<offsets.length;t++){
   const o=offsets[t],k=i+o.k;
   if(k<0||k>=n||x+o.dx<0||x+o.dx>=w)continue;
   const yes=state[k]===2&&face[k]+body[k]>=206;
   if(!yes&&state[k]!==0&&(face[k]+body[k]>4||trust[k]>46))continue;
   const p=k*4,dr=data[p]-r,dg=data[p+1]-g,db=data[p+2]-b;
   const d=o.fee+Math.max(Math.abs(dr),Math.abs(dg),Math.abs(db))+.55*(Math.abs(dr-dg)+Math.abs(db-dg));
   if(yes)skin=Math.min(skin,d);else other=Math.min(other,d)
  }
  // With little colour contrast, expand only where probability is high.
  // Rejected edges stay feathered and repeated strokes cannot build up.
  const support=smooth(63,146,trust[i]),existing=smooth(8,145,prior);
  const confidence=Math.max(existing,support);
  const similar=1-smooth(10,38,skin);
  const nearOther=1-smooth(13,44,other);
  const relative=smooth(1.3-2.2*confidence,9.5-3.5*confidence,other-skin);
  const separated=smooth(16,40,other)*(1-smooth(13,47,skin));
  const maybe=(.15+.85*confidence)*similar*(1-.96*nearOther);
  // Matching skin and clothing can have the same colour. Use the
  // supported side of the actual edge, not a fixed RGB threshold.
  const anchored=.89*smooth(81,126,trust[i])*smooth(.22,.66,side)*similar*(1-smooth(1,9,skin-other));
  return Math.max(relative*(.4+.6*similar),separated,maybe,anchored)
 }
 for(let i=0;i<n;i++){
  if(state[i]!==1)continue;
  const near=fg[i],far=bg[i],j=i*4,raw=trust[i],old=face[i]+body[i];
  const nearSkin=far/(near+far+1),hair=pair[j+2];
  const credible=smooth(17,73,raw),strong=smooth(72,157,raw);
  const connected=(1-smooth(160,575,near))*smooth(.12,.54,nearSkin);
  const continuous=(1-smooth(60,245,near))*smooth(.21,.56,nearSkin);
  let extra=Math.max(connected*credible,continuous*smooth(12,40,raw),strong*smooth(.23,.56,nearSkin));
  // If no trustworthy skin is reachable, a lone coarse prediction is
  // insufficient for a brush stroke, even on a skin-coloured wall.
  extra*=1-smooth(450,1110,near);
  extra*=1-smooth(32,96,hair);
  extra*=smooth(20,52,Math.max(data[j],data[j+1],data[j+2]));
  extra*=1-(holes?.alpha[i]||0)/255;
  if(details?.edge[i]){
   // The broad hairline neighbourhood includes bare forehead. Leave
   // brows and dark strands alone, retain strongly supported bare skin.
   const bare=smooth(175,224,pair[j])*(1-smooth(9,34,hair))*smooth(67,124,Math.max(data[j],data[j+1],data[j+2]));
   extra*=1-smooth(5,192,details.edge[i])*(1-bare)
  }
  if(extra<.17)continue;
  extra*=boundary(i,old,nearSkin);
  if(extra<.14)continue;
  // Finish a soft boundary rather than painting a full-opacity fringe.
  const roll=smooth(0,37,old),weight=.49+.51*Math.max(roll,smooth(65,154,raw),smooth(.58,.95,extra));
  cap[i]=Math.max(cap[i],Math.round(old+(255-old)*extra*weight))
 }
 // Small, colour-aware smoothing only within already admitted samples.
 // Never dilate across a rejected sample or blur the original selection.
 const stable=cap.slice();
 for(let i=w+1;i<n-w-1;i++){
  const old=face[i]+body[i];
  if(cap[i]<=old||i%w===0||i%w===w-1)continue;
  const j=i*4;
  let sum=4*cap[i],weight=4;
  for(let dy=-w;dy<=w;dy+=w)for(let k=i+dy-1;k<=i+dy+1;k++){
   const a=k*4;
   const diff=Math.max(Math.abs(data[a]-data[j]),Math.abs(data[a+1]-data[j+1]),Math.abs(data[a+2]-data[j+2]));
   const part=1-smooth(3,18,diff);
   sum+=part*cap[k];weight+=part
  }
  stable[i]=Math.max(old,Math.round(sum/weight))
 }
 return {cap:stable,zone,barrier}
}
// History stores touched tiles only. Swapping a tile also provides redo.
function capture(im,change,i){
 const x=i%im.w,y=(i/im.w)|0,ox=x-x%TILE,oy=y-y%TILE,key=oy*im.w+ox;
 if(change.last===key||change.tiles.has(key)){change.last=key;return}
 const w=Math.min(im.w-ox,TILE),h=Math.min(im.h-oy,TILE),n=w*h;
 const bytes=new Uint8Array(n*(im.lip?3:2));
 for(let r=0;r<h;r++){
  const a=key+r*im.w,o=r*w;
  bytes.set(im.face.subarray(a,a+w),o);bytes.set(im.body.subarray(a,a+w),n+o);
  if(im.lip)bytes.set(im.lip.subarray(a,a+w),2*n+o)
 }
 change.bytes+=bytes.length;change.last=key;change.tiles.set(key,{key,w,h,bytes})
}
function swap(im,change){
 for(const {key,w,h,bytes} of change.tiles.values()){
  const n=w*h;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=key+y*im.w+x,k=y*w+x;
   const f=im.face[i],b=im.body[i];
   im.face[i]=bytes[k];im.body[i]=bytes[k+n];bytes[k]=f;bytes[k+n]=b;
   if(im.lip){const l=im.lip[i];im.lip[i]=bytes[k+2*n];bytes[k+2*n]=l}
  }
 }
}
function commit(im,stroke){
 const record=stroke.change;if(!record.bytes)return false;
 im.redo=[];im.history.push(record);
 let total=im.history.reduce((s,h)=>s+h.bytes,0);
 while(im.history.length>1&&(total>BUDGET||im.history.length>30))total-=im.history.shift().bytes;
 return true
}
function step(im,redo=false){
 const a=redo?(im.redo||[]):im.history,b=redo?im.history:(im.redo??=[]);
 if(!a.length)return false;
 const change=a.pop();swap(im,change);b.push(change);return true
}
function start(im,mode,area,radius,tolerance=1){
 return {mode,area,tolerance:clip(tolerance,.5,2),r:Math.max(.6,radius),refs:[],changed:0,protected:0,hit:0,change:{tiles:new Map(),last:-1,bytes:0}}
}
function restore(im){
 const s=start(im,'restore',-1,1);
 for(let i=0;i<im.face.length;i++){
  if(im.baseF[i]===im.face[i]&&im.baseB[i]===im.body[i]&&(!im.lip||im.baseLip[i]===im.lip[i]))continue;
  capture(im,s.change,i);im.face[i]=im.baseF[i];im.body[i]=im.baseB[i];
  if(im.lip)im.lip[i]=im.baseLip[i]
 }
 return commit(im,s)
}
// Sample trustworthy skin close to the path. Once acquired, new colours
// must come from the automatic matte, never from recently painted pixels.
function sample(im,s,x,y){
 const {data,w,h,pen,baseF,baseB}=im,rs=s.refs;
 if(!pen||x<0||y<0||x>=w||y>=h)return;
 const R=clip(s.r*.38,1,28),step=Math.max(1,Math.round(R/5));
 let index=-1,best=0;
 for(let v=-4;v<=4;v++)for(let u=-4;u<=4;u++){
  const px=Math.floor(x+u*step),py=Math.floor(y+v*step);
  if(px<0||py<0||px>=w||py>=h)continue;
  const d2=(u*u+v*v)*step*step/(R*R);
  if(d2>1)continue;
  const i=py*w+px,orig=baseF[i]+baseB[i];
  if(rs.length&&orig<165)continue;
  const confidence=Math.max(orig,.82*pen.cap[i]);
  if(confidence<99)continue;
  const score=confidence*(1-.7*d2);
  if(score>best){index=i;best=score}
 }
 if(index<0)return;
 const j=index*4,r=data[j],g=data[j+1],b=data[j+2];
 if(rs.some(q=>Math.max(Math.abs(q[0]-r),Math.abs(q[1]-g),Math.abs(q[2]-b))<9))return;
 if(rs.length>=10)rs.splice(1,1);rs.push([r,g,b])
}
function matchColor(data,j,refs){
 const r=data[j],g=data[j+1],b=data[j+2];
 let min=Infinity;
 for(let t=0;t<refs.length;t++){
  const q=refs[t],dr=r-q[0],dg=g-q[1],db=b-q[2];
  const u=dr-dg,v=dg-db,l=.053*(dr+2*dg+db);
  const e=u*u+v*v+l*l;if(e<min)min=e;
  if(min<170)return 1
 }
 return 1-smooth(200,1000,min)
}
// A stroke consists of capsules in image coordinates. Its footprint is
// the hard outer bound. Overlapping dabs never accumulate rejected paint.
// Direct, connected stroke. The start point is an explicit foreground
// (or removal) sample. It can be in a complete hole. The automatic matte
// sets a preference and never a hard ceiling on a newly marked pixel.
function edgeLine(im,s,a,b,c,d){
 const {w,h,data:D,baseF,baseB,face,body,pen,lip}=im,erase=s.mode==='smartErase';
 const r=Math.max(.8,s.r),tol=s.tolerance||1;
 if(!s.seed){
  if(a<0||b<0||a>=w||b>=h)return null;
  const i=Math.floor(a)+Math.floor(b)*w,j=4*i;
  if(!D[j+3])return null;
  // A small trimmed sample keeps a pore or JPEG speck from determining
  // the colour of a whole stroke. Do not average across a silhouette.
  let R=0,G=0,B=0,n=0;
  for(let y=Math.max(0,Math.floor(b)-1);y<=Math.min(h-1,Math.floor(b)+1);y++)
  for(let x=Math.max(0,Math.floor(a)-1);x<=Math.min(w-1,Math.floor(a)+1);x++){
   const k=(x+y*w)*4;
   if(!D[k+3]||Math.max(Math.abs(D[k]-D[j]),Math.abs(D[k+1]-D[j+1]),Math.abs(D[k+2]-D[j+2]))>13)continue;
   R+=D[k];G+=D[k+1];B+=D[k+2];n++
  }
  const start=pen?.barrier?.[i]||0;
  let zone=pen?.zone[i]||0;
  if(!zone){
   const q=Math.min(Math.max(w,h)*.066,Math.max(r,15));
   for(let f=2;f<=q&&!zone;f*=1.55)for(let t=0;t<12;t++){
    const x=Math.floor(a+f*Math.cos(t*.5236)),y=Math.floor(b+f*Math.sin(t*.5236));
    if(x<0||x>=w||y<0||y>=h)continue;
    const u=x+w*y;
    if(baseF[u]+baseB[u]>153){zone=baseF[u]>baseB[u]?1:2;break}
   }
  }
  s.seed={i,R:R/n,G:G/n,B:B/n,zone:zone||defaultZone(im,a,b),start};
  s.front=new Uint8Array(w*h)
 }
 const seed=s.seed;
 // Keep the working buffer bounded even for a long jump between events.
 const distance=Math.hypot(c-a,d-b),steps=Math.ceil(distance/Math.max(55,1.3*r));
 if(steps>1){
  let rect=null;
  for(let t=0;t<steps;t++){
   const m=edgeLine(im,s,a+(c-a)*t/steps,b+(d-b)*t/steps,a+(c-a)*(t+1)/steps,b+(d-b)*(t+1)/steps);
   if(!m)continue;
   if(!rect){rect=m;continue}
   const x=Math.min(rect.x,m.x),y=Math.min(rect.y,m.y);
   rect={x,y,w:Math.max(rect.x+rect.w,m.x+m.w)-x,h:Math.max(rect.y+rect.h,m.y+m.h)-y}
  }
  return rect
 }
 const x0=Math.max(0,Math.floor(Math.min(a,c)-r)),y0=Math.max(0,Math.floor(Math.min(b,d)-r));
 const x1=Math.min(w-1,Math.ceil(Math.max(a,c)+r)),y1=Math.min(h-1,Math.ceil(Math.max(b,d)+r));
 if(x0>x1||y0>y1)return null;
 const W=x1-x0+1,H=y1-y0+1,n=W*H,rr=r*r,vx=c-a,vy=d-b,dd=vx*vx+vy*vy;
 if(!s.scratch||s.scratch.queue.length<n){
  s.scratch={queue:new Int32Array(n),weight:new Uint8Array(n),seen:new Uint8Array(n)}
 }
 const {queue,weight,seen}=s.scratch;
 seen.fill(0,0,n);weight.fill(0,0,n);
 let end=0;
 for(let y=y0,t=0;y<=y1;y++)for(let x=x0;x<=x1;x++,t++){
  const dx=x+.5-a,dy=y+.5-b,k=dd?clip((dx*vx+dy*vy)/dd):0;
  const dist2=((dx-k*vx)**2+(dy-k*vy)**2)/rr;
  if(dist2>=1)continue;
  const i=y*w+x,j=4*i;if(D[j+3]<8)continue;
  const fence=pen?.barrier?.[i]||0,first=seed.i===i;
  // Explicit clicks can override a miss. When continuing a stroke, hold
  // back at eyes, lips, material changes and clean background transitions.
  // On a false positive, an eraser stroke started on known background
  // or clothing should not damage the adjacent subject even if the RGB
  // values match. Loose mode lets the operator cross an uncertain seam.
  if(erase&&!first&&tol<1.2&&seed.start&&fence!==seed.start&&
     baseF[i]+baseB[i]>169&&!fence)continue;
  if(!erase&&!first){
   if(fence===3&&seed.start!==3||fence===2&&seed.start!==2)continue;
   if(fence===1&&seed.start!==1&&tol<1.2)continue
  }
  const dr=D[j]-seed.R,dg=D[j+1]-seed.G,db=D[j+2]-seed.B;
  const l=(dr+2*dg+db)/4,u=dr-dg,v=db-dg;
  const known=baseF[i]+baseB[i],same=(baseF[seed.i]+baseB[seed.i]>138&&known>138);
  const support=Math.max(known,pen?.cap[i]||0);
  const bias=erase?1:1+(same?.55:support>85?.18:0);
  const delta=(u*u+v*v+.25*(u-v)**2+.22*l*l)/((tol*bias)**2);
  const color=first?1:1-smooth(305,1140,delta);
  if(color<=.02)continue;
  const footprint=first?1:1-smooth(.73,1,Math.sqrt(dist2));
  const q=weight[t]=Math.round(255*footprint*color);
  if(q&&(first||s.front[i])){queue[end++]=t;seen[t]=1}
 }
 const cutoff=tol*28;
 function spread(t,j,q){
  if(!weight[t]||seen[t])return;
  const R=D[j]-D[q],G=D[j+1]-D[q+1],B=D[j+2]-D[q+2];
  if(Math.max(Math.abs(R),Math.abs(G),Math.abs(B))+.47*(Math.abs(R-G)+Math.abs(B-G))>cutoff)return;
  queue[end++]=t;seen[t]=1
 }
 let dirty=false;
 for(let p=0;p<end;p++){
  const t=queue[p],col=t%W,row=(t/W)|0,x=x0+col,y=y0+row,i=x+y*w,j=4*i;
  const alpha=weight[t],prev=s.front[i];
  if(alpha>5){
   if(col)spread(t-1,j,j-4);
   if(col+1<W)spread(t+1,j,j+4);
   if(row)spread(t-W,j,j-4*w);
   if(row+1<H)spread(t+W,j,j+4*w)
  }
  if(alpha<=prev)continue;
  s.front[i]=alpha;
  const oldF=face[i],oldB=body[i],old=oldF+oldB,oldLip=lip?.[i]||0;
  let f=oldF,b=oldB,l=oldLip;
  if(erase){
   // Use the pre-stroke values in the undo tile. Multiple move events
   // must not dig out a darker outline at the feathered edge.
   if(!old&&!oldLip)continue;
   capture(im,s.change,i);
   const tile=s.change.tiles.get((y-y%TILE)*w+x-x%TILE);
   const n=tile.w*tile.h,pos=(y%TILE)*tile.w+x%TILE,m=1-alpha/255;
   f=Math.round(tile.bytes[pos]*m);b=Math.round(tile.bytes[pos+n]*m);if(lip)l=Math.round(tile.bytes[pos+2*n]*m)
  }else{
   if(alpha<=old){if(alpha>155)s.hit++;continue}
   const add=alpha-old,prior=baseF[i]+baseB[i];
   const choose=s.area<0?(pen?.zone[i]||seed.zone)===1:s.area===0;
   const restore=s.area<0?Math.min(add,Math.max(0,prior-old)):0;
   const share=restore?Math.round(restore*clip((baseF[i]-oldF)/Math.max(1,prior-old))):0;
   f+=share+(choose?add-restore:0);b=alpha-f;
   if(oldLip)l=Math.round(oldLip*(1-alpha/255))
  }
  if(f===oldF&&b===oldB&&l===oldLip)continue;
  capture(im,s.change,i);face[i]=f;body[i]=b;if(lip)lip[i]=l;
  s.changed++;dirty=true
 }
 return dirty?{x:x0,y:y0,w:W,h:H}:null
}
function line(im,s,a,b,c,d){
 if(s.mode==='edgePaint'||s.mode==='smartErase')return edgeLine(im,s,a,b,c,d);
 const {w,h,data,baseF,baseB,face,body,pen,lip}=im,r=s.r;
 const smart=s.mode==='paint',add=s.mode!=='erase';
 if(smart&&(!pen||im.manual))return null;
 const x0=Math.max(0,Math.floor(Math.min(a,c)-r)),y0=Math.max(0,Math.floor(Math.min(b,d)-r));
 const x1=Math.min(w-1,Math.ceil(Math.max(a,c)+r)),y1=Math.min(h-1,Math.ceil(Math.max(b,d)+r));
 if(x0>x1||y0>y1)return null;
 const vx=c-a,vy=d-b,len=vx*vx+vy*vy,rr=r*r;
 if(smart){
  const steps=Math.max(1,Math.ceil(Math.sqrt(len)/Math.max(3,Math.min(24,.39*r))));
  for(let k=0;k<=steps;k++)sample(im,s,a+vx*k/steps,b+vy*k/steps)
 }
 let dirty=false;
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
  const dx=x+.5-a,dy=y+.5-b,t=len?clip((dx*vx+dy*vy)/len):0;
  const dist=((dx-vx*t)**2+(dy-vy*t)**2)/rr;
  if(dist>=1)continue;
  const i=y*w+x,j=4*i;if(!data[j+3])continue;
  const oldF=face[i],oldB=body[i],old=oldF+oldB;
  let f=oldF,q=oldB,l=lip?.[i]||0;
  const alpha=1-smooth(.60,1,Math.sqrt(dist));
  if(smart){
   const ceiling=pen.cap[i],prior=baseF[i]+baseB[i];
   if(old>160&&dist<.26)s.hit++;
   if(ceiling<=old||!s.refs.length){if(old<96)s.protected++;continue}
   // Restoring a manually erased known area is safe. New pixels need
   // the gesture colour, model support and an unobstructed path.
   const affinity=ceiling>prior?matchColor(data,j,s.refs):0;
   const goal=Math.round(alpha*(prior+(ceiling-prior)*affinity));
   if(goal<=old){if(old<96)s.protected++;continue}
   const choose=s.area<0?pen.zone[i]===1:s.area===0;
   const gain=goal-old;
   if(s.area<0&&prior&&old<prior){
    const back=Math.min(goal,prior)-old;
    const share=clip((baseF[i]-oldF)/Math.max(1,prior-old));
    const left=Math.round(back*share);
    f+=left;q+=back-left;
    if(choose)f+=gain-back;else q+=gain-back
   }else if(choose)f+=gain;else q+=gain
  }else{
   const choose=s.area<0?(pen?.zone[i]||defaultZone(im,x,y))===1:s.area===0;
   f=Math.round(T.mix(f,add&&choose?255:0,alpha));
   q=Math.min(255-f,Math.round(T.mix(q,add&&!choose?255:0,alpha)));
   l=Math.round(l*(1-alpha))
  }
  if(f===oldF&&q===oldB&&l===(lip?.[i]||0))continue;
  capture(im,s.change,i);face[i]=f;body[i]=q;if(lip)lip[i]=l;dirty=true;s.changed++
 }
 return dirty?{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1}:null
}
function defaultZone(im,x,y){
 const b=im.faceRect;
 return !b||Math.hypot(x-b.x,y-b.y)<b.size*.48?1:2
}
return {guide,start,line,commit,step,restore,cancel:(im,s)=>swap(im,s.change)}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=SkinPen;
