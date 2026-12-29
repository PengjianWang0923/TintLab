// Recover missed exposed skin without growing a colour selection into props.
// Each pass sees some context. Changes are confined to model inputs.
// The output is an additive body proposal, never an edit to the source photo.
const BodyReview=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {clip,smooth,mix}=T;
function views(w,h,heads,regions){
 const list=[],add=(x,y,W,H,flip,gamma)=>{
  W=clip(Math.round(W),2,w);H=clip(Math.round(H),2,h);
  x=clip(Math.round(x),0,w-W);y=clip(Math.round(y),0,h-H);
  list.push({x,y,w:W,h:H,flip,gamma})
 };
 add(0,0,w,h,true,1);
 add(0,0,w,h,false,1.9);
 // Keep the entire width of the pose. Small subjects need extra scale.
 const lead=heads.slice().sort((a,b)=>b.d-a.d)[0];
 const top=lead?clip((lead.y+.1*lead.d)/h,.14,1/3):.24;
 const offset=lead?clip(lead.y/h,.12,.31):.22;
 const small=lead&&heads.length===1&&lead.d<.22*w;
 const span=small?Math.min(w,Math.max(.52*h,lead.d*5.4,.46*w)):w;
 // If the subject is small, frame the head and the nearby limb cores
 // together. The other three views retain both sides of the photo.
 const local=small?regions.filter(r=>Math.abs(r.x-lead.x)<.43*span):[];
 const cx=local.length?.5*(lead.x+local[0].x):lead?lead.x:w/2;
 add(cx-span/2,h*offset,span,h*(1-offset),false,1);
 add(cx-span/2,h*top,span,h*(1-top),true,.64);
 // A different shadow/highlight view with more context than the two above.
 const pad=clip(offset*.78,.08,.24);
 add(0,h*pad,w,h*(1-pad),true,1.9);
 return list
}
function plane(img,q,model,canvas){
 const k=Math.min(1,544/Math.max(q.w,q.h)),W=Math.max(2,Math.round(k*q.w)),H=Math.max(2,Math.round(k*q.h));
 const c=canvas(W,H),g=c.getContext('2d',{willReadFrequently:true});
 const result=new Uint8Array(img.w*img.h);
 try{
  if(q.flip){g.translate(W,0);g.scale(-1,1)}
  g.imageSmoothingQuality='high';
  g.drawImage(img.canvas,q.x,q.y,q.w,q.h,0,0,W,H);
  if(q.gamma!==1){
   const p=g.getImageData(0,0,W,H),d=p.data,sat=q.gamma>1?1.35:.96;
   const lut=Float32Array.from({length:256},(_,i)=>255*(i/255)**q.gamma);
   for(let i=0;i<d.length;i+=4){
    const l=d[i]*.26+d[i+1]*.63+d[i+2]*.11,v=lut[Math.round(l)];
    d[i]=v+sat*(d[i]-l);d[i+1]=v+sat*(d[i+1]-l);d[i+2]=v+sat*(d[i+2]-l)
   }
   g.putImageData(p,0,0)
  }
  model.segment(c,r=>{
   const m=r.confidenceMasks?.[2];if(!m)throw Error('缺少身体皮肤通道');
   const a=m.getAsFloat32Array(),mw=m.width,mh=m.height;
   const xs=Float32Array.from({length:q.w},(_,x)=>clip((q.flip?q.w-x-.5:x+.5)*mw/q.w-.5,0,mw-1));
   const fade=Math.max(4,.059*Math.min(q.w,q.h));
   for(let y=0;y<q.h;y++){
    const py=clip((y+.5)*mh/q.h-.5,0,mh-1),y0=Math.floor(py),v=py-y0,t=y0*mw,b=Math.min(y0+1,mh-1)*mw;
    const row=(q.y+y)*img.w+q.x;
    const dy=Math.min(q.y?y:1e6,q.y+q.h<img.h?q.h-1-y:1e6);
    for(let x=0;x<q.w;x++){
     const px=xs[x],l=Math.floor(px),u=px-l,r=Math.min(l+1,mw-1);
     const edge=Math.min(dy,q.x?x:1e6,q.x+q.w<img.w?q.w-1-x:1e6);
     const f=mix(mix(a[t+l],a[t+r],u),mix(a[b+l],a[b+r],u),v);
     result[row+x]=Math.round(255*clip(f)*smooth(0,fade,edge))
    }
   }
  });
  return result
 }finally{c.width=c.height=1}
}
// The strongest single crop cannot add skin. Unattached patches must also
// have two clear votes from distinct views and a coherent interior.
function affinity(data,w,h,state,step){
 // Compare distances through the image to known skin and known non-skin.
 // Crossing a cuff, a dark edge or a strap costs more than travelling
 // over a smooth highlight. Outside the ambiguous strip no propagation runs.
 const n=w*h,fg=new Uint16Array(n),bg=new Uint16Array(n);
 const far=4096;
 let count=0;
 for(let i=0;i<n;i++){
  const s=state[i];if(s===1)count++;
  if(s!==2)fg[i]=far;if(s!==0)bg[i]=far
 }
 if(!count)return {fg,bg};
 const stepCost=Math.round(10/step);
 function relax(i,p){
  const j=i*4,k=p*4;
  const r=data[j]-data[k],g=data[j+1]-data[k+1],b=data[j+2]-data[k+2];
  const edge=Math.max(Math.abs(r),Math.abs(g),Math.abs(b))+.4*(Math.abs(r-g)+Math.abs(g-b));
  const cost=stepCost+Math.round(.47*edge+.12*edge*edge);
  if(fg[p]+cost<fg[i])fg[i]=fg[p]+cost;
  if(bg[p]+cost<bg[i])bg[i]=bg[p]+cost
 }
 for(const dir of [1,-1,1,-1]){
  for(let i=dir===1?0:n-1;i>=0&&i<n;i+=dir){
   if(state[i]!==1)continue;
   if(dir===1?i%w!==0:i%w!==w-1)relax(i,i-dir);
   if(dir===1?i>=w:i<n-w)relax(i,i-dir*w)
  }
 }
 return {fg,bg}
}
function combine(img,base,bump,doubt,raw,planes,heads,guide){
 if(guide){
  guide.body=new Uint8Array(raw.length);guide.repeated=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++){
   let high=raw[i],mid=0,third=0;
   for(const m of planes){
    const p=m[i];
    if(p>=high){third=mid;mid=high;high=p}
    else if(p>mid){third=mid;mid=p}
    else if(p>third)third=p
   }
   // Reconsider an apparent hair patch only when three views, including
   // one strong detection, support the same body surface.
   if(high>188&&mid>88&&third>56){
    guide.repeated[i]=Math.round(255*smooth(188,229,high)*smooth(88,145,mid)*smooth(56,116,third))
   }
   guide.body[i]=mid;guide[i]=Math.max(guide[i],mid)
  }
 }
 const {w,h,data}=img,n=w*h,[mirror,dark,lower,bright,wide]=planes;
 const proposed=new Uint8Array(n),state=new Uint8Array(n);
 for(let i=0,j=0;i<n;i++,j+=4){
  const prev=Math.max(base[j]+base[j+1],bump[i*2]);
  if(data[j+3]<160||base[j+2]>84||base[j]>70&&base[j]>base[j+1])continue;
  if(base[j+1]>164||bump[2*i]>186&&bump[2*i+1]<72){state[i]=2;continue}
  if(prev>=190)continue;
  const a=raw[i],b=mirror[i],c=dark[i],d=lower[i],e=bright[i],f=wide[i];
  const context=Math.max(a,b,c),body=Math.max(d,e,f);
  if(Math.max(context,body)<37&&a<32)continue;
  if(a<23&&Math.max(d,e)<48&&Math.min(b,c)<114)continue;
  const x=i%w,y=(i/w)|0;
  if(heads.some(t=>Math.abs(x-t.x)<.46*t.d&&y>t.y-.6*t.d&&y<t.y+.26*t.d))continue;
  const secondWhole=Math.max(Math.min(a,b),Math.min(b,c),Math.min(a,c));
  const secondCrop=Math.max(Math.min(d,e),Math.min(e,f),Math.min(d,f));
  const cross=Math.min(context,body),two=Math.max(secondWhole,cross,secondCrop);
  const three=Math.max(Math.min(secondWhole,body),Math.min(secondCrop,context),Math.min(a,b,c),Math.min(d,e,f));
  const hi=Math.max(data[j],data[j+1],data[j+2]),lo=Math.min(data[j],data[j+1],data[j+2]);
  // A newly found island needs two lower-body views, texture contrast
  // against neutral clothes and no strong hair/face evidence.
  const independent=smooth(130,197,d)*smooth(47,98,e)*smooth(21,42,hi-lo)*smooth(26,65,hi);
  const redundant= smooth(38,84,context)*smooth(53,108,two)*smooth(28,76,three);
  const balanced=smooth(110,188,context)*smooth(103,191,body)*smooth(40,88,two);
  let score=Math.max(redundant,balanced,independent);
  score*=smooth(86,124,Math.max(context,body));
  if(a<23&&Math.max(d,e)<66)score*=.4;
  if(Math.max(context,body)>195&&two>101&&prev<55&&score<.16)doubt[i]=1;
  if(two<26&&!(d>82&&hi-lo>19)&&a<52)continue;
  if(context<32&&two<65&&(hi-lo<14||d<69))continue;
  const anchor=(context>165&&two>164&&three>130&&a>92)||(independent>.91&&d>208&&e>105&&Math.max(d,e)>221);
  // A pale highlight can be classified as cloth at every scale. It
  // remains provisional and can only recover next to supported skin.
  state[i]=anchor?2:1;
  proposed[i]=Math.round(214*score)
 }
 const scale=clip(Math.max(w,h)/1400,.36,1.4);
 const {fg,bg}=affinity(data,w,h,state,scale);
 const offsets=[];
 for(const r of [5,11,19,30,44,63,84]){
  for(let t=0;t<16;t++){
   const x=Math.round(r*scale*Math.cos(.392699*t)),y=Math.round(r*scale*Math.sin(.392699*t));
   offsets.push({x,y,k:x+y*w,cost:r*.30})
  }
 }
 for(let i=0;i<n;i++){
  const s=state[i];if(!s)continue;
  const j=i*4,prev=Math.max(base[j]+base[j+1],bump[i*2]);
  let score=proposed[i]/214;
  if(s===1){
   const u=fg[i],v=bg[i],side=v/(u+v+1);
   const edge=smooth(.275,.74,side),reach=1-smooth(370,760,u);
   score=score*(.075+.925*smooth(.12,.57,side))*(.52+.48*reach);
   score=Math.max(score,reach*edge);
   // Refine the uncertain band by comparing colour and spatial distances
   // to reliable foreground/background samples along multiple directions.
   const x=i%w,y=(i/w)|0,r=data[j],g=data[j+1],b=data[j+2];
   let yes=125,no=125;
   for(let z=0;z<offsets.length;z++){
    const o=offsets[z],k=i+o.k,tag=state[k];
    if(tag===1||k<0||k>=n||x+o.x<0||x+o.x>=w)continue;
    const p=k*4,R=data[p]-r,G=data[p+1]-g,B=data[p+2]-b;
    const cost=o.cost+Math.max(Math.abs(R),Math.abs(G),Math.abs(B))+.35*(Math.abs(R-G)+Math.abs(G-B));
    if(tag===2)yes=Math.min(yes,cost);else no=Math.min(no,cost)
   }
   const hard=smooth(6,20,yes-no)*(1-smooth(20,42,no));
   const same=smooth(4,19,no-yes)*(1-smooth(27,44,yes));
   const p=proposed[i]/214;
   const consensus=smooth(39,97,raw[i])*smooth(105,187,Math.max(mirror[i],dark[i],lower[i],bright[i]));
   score=Math.max(score,.93*p*consensus,same*(.76+.24*smooth(40,100,raw[i])));
   score*=1-hard*(1-.68*consensus);
   score*=1-smooth(4,18,yes-no)*(1-smooth(18,41,no))*(1-smooth(75,115,raw[i]));
   const bridge=smooth(62,116,lower[i])*(1-smooth(850,1660,u))*smooth(19,39,Math.max(r,g,b)-Math.min(r,g,b));
   if(lower[i]>70&&raw[i]<35&&dark[i]<32&&wide[i]<38)score=Math.max(score,bridge);
   const broad=smooth(64,103,Math.min(mirror[i],dark[i]))*smooth(39,68,raw[i])*smooth(85,127,lower[i]);
   if(broad)score=Math.max(score,broad*.94*smooth(84,155,Math.max(r,g,b)));
   const high=smooth(172,226,Math.max(r,g,b))*smooth(40,61,raw[i])*smooth(52,88,Math.max(mirror[i],dark[i]))*smooth(56,90,Math.max(wide[i],lower[i],bright[i]));
   score=Math.max(score,.96*high);
   // Recover a short run of low-contrast highlights when three views
   // support it. One view or simple RGB similarity cannot trigger this.
   const peak=Math.max(r,g,b),floor=Math.min(r,g,b),a=mirror[i],c=dark[i],d=lower[i],e=bright[i],f=wide[i];
   const pair=Math.max(Math.min(a,c),Math.min(d,e),Math.min(e,f),Math.min(d,f));
   const second=Math.max(pair,Math.min(Math.max(a,c),Math.max(d,e,f)));
   const triple=Math.max(Math.min(Math.max(a,c),Math.max(Math.min(d,e),Math.min(e,f),Math.min(d,f))),Math.min(Math.min(a,c),Math.max(d,e,f)));
   const shoulder=smooth(139,192,peak)*smooth(22,45,raw[i])*smooth(43,76,second)*smooth(25,58,triple);
   score=Math.max(score,shoulder*(1-smooth(900,1420,u)));
   // Near a clipped channel we have little colour evidence and depend
   // more on agreement with the unaltered view, especially at occlusions.
   score*=1-.96*(1-smooth(3,18,floor))*(1-smooth(47,88,raw[i]))*(1-smooth(106,173,mirror[i]))*(1-smooth(74,124,peak));
   if(u>520&&v<158&&raw[i]<87&&peak<110)score*=.28
  }
  const target=prev+(214-prev)*score;
  proposed[i]=target>prev+3&&target>53?Math.round(target):0;
 }
 // Finish within the support of the votes. Use the image as a guide:
 // neighbours of a different colour get very little weight at a finger,
 // jewellery, or a sleeve boundary. These passes never erode the base.
 const filtered=proposed.slice(),stride=Math.max(1,Math.round(2.4*scale));
 const kernel=[];
 for(let y=-3;y<=3;y++)for(let x=-3;x<=3;x++){
  const r=x*x+y*y;if(r>12)continue;
  kernel.push({x:x*stride,offset:(x+y*w)*stride,weight:1/(1+.23*r)})
 }
 const weights=Float32Array.from({length:256},(_,d)=>Math.exp(-d*d/538));
 for(let i=0;i<n;i++){
  if(state[i]!==1)continue;
  const j=4*i,x=i%w,r=data[j],g=data[j+1],b=data[j+2];
  let mass=0,total=0;
  for(let z=0;z<kernel.length;z++){
   const {x:dx,offset,weight}=kernel[z],p=i+offset;if(x+dx<0||x+dx>=w||p<0||p>=n)continue;
   const k=4*p,dist=Math.max(Math.abs(r-data[k]),Math.abs(g-data[k+1]),Math.abs(b-data[k+2]));
   const a=weight*weights[dist];
   total+=a;mass+=a*(state[p]===2?214:filtered[p])
  }
  const prev=Math.max(base[j]+base[j+1],bump[i*2]),v=.92*mass/total+.08*filtered[i];
  proposed[i]=v>prev+3&&v>53?Math.round(v):0
 }
 // A small dense pass removes lattice artefacts from the sparse kernel.
 filtered.set(proposed);
 for(let i=w+1;i<n-w-1;i++){
  if(state[i]!==1||i%w===0||i%w===w-1)continue;
  let mass=0,sum=0;const j=i*4;
  for(let y=i-w;y<=i+w;y+=w)for(let k=y-1;k<=y+1;k++){
   const d=4*k,weight=weights[Math.max(Math.abs(data[j]-data[d]),Math.abs(data[j+1]-data[d+1]),Math.abs(data[j+2]-data[d+2]))];
   sum+=weight;
   mass+=weight*(state[k]===2?214:filtered[k])
  }
  const value=Math.round(mass/sum),prev=Math.max(base[j]+base[j+1],bump[i*2]);
  proposed[i]=value>prev+2&&value>50?value:0
 }
 // Connected component checks are performed before compositing. Bound the
 // working queue for large files. Do not allow noisy dots to count as skin.
 const mark=proposed.slice();let stack=new Int32Array(Math.min(4096,n));
 for(let i=0;i<n;i++){
  if(!mark[i])continue;
  let end=1,start=0,core=0,known=0,linked=0;
  stack[0]=i;mark[i]=0;
  const add=p=>{
   if(base[4*p+1]>164)linked++;
   if(!mark[p])return;
   if(end===stack.length){const next=new Int32Array(stack.length*2);next.set(stack);stack=next}
   stack[end++]=p;mark[p]=0
  };
  while(start<end){
   const p=stack[start++],x=p%w;
   if(proposed[p]>160)core++;
   if(raw[p]>95&&proposed[p]>135)known++;
   if(x)add(p-1);if(x<w-1)add(p+1);if(p>=w)add(p-w);if(p<n-w)add(p+w)
  }
  const near=linked>=3||known>=Math.max(10,end*.11);
  if(core<Math.max(6,n*(near?.000004:.000035))||end<10||!near&&core<end*.22)continue;
  for(let u=0;u<end;u++){
   const p=stack[u];bump[p*2]=proposed[p];bump[p*2+1]=0;doubt[p]=0
  }
 }
}
async function enhance(img,base,bump,doubt,raw,heads,regions,model,canvas,guide){
 const {w,h}=img;
 if(Math.min(w,h)<38)return;
 const maps=[];
 for(const q of views(w,h,heads,regions)){
  maps.push(plane(img,q,model,canvas));
  await new Promise(r=>setTimeout(r,0))
 }
 combine(img,base,bump,doubt,raw,maps,heads,guide)
}
return {views,combine,enhance};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=BodyReview;
