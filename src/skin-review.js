// Local segmentation consensus. Read only the current frame. No skin hue
// template, image IDs, storage, downloads, or new training data are used.
const SkinReview=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {clip,smooth}=T;
function frame(w,h,x,y,rw,rh){
 const W=Math.min(w,Math.round(rw)),H=Math.min(h,Math.round(rh));
 return {x:clip(Math.round(x-W/2),0,w-W),y:clip(Math.round(y-H/2),0,h-H),w:W,h:H}
}
function head(p,w,h){
 let l=w,t=h,r=0,b=0;
 for(const a of p){l=Math.min(l,a.x*w);r=Math.max(r,a.x*w);t=Math.min(t,a.y*h);b=Math.max(b,a.y*h)}
 return {x:(l+r)/2,y:(t+b)/2,d:Math.max(b-t,r-l)}
}
// Obtain fallback boxes from the model, without assuming a centred portrait.
// Components must have a real face core. Also work when the full-frame
// landmark detector misses a small face.
function components(m,iw,ih,body=false){
 const {w,h}=m,prob=body?m.body:m.face;
 const seen=new Uint8Array(w*h),stack=new Int32Array(seen.length),out=[];
 for(let i=0;i<seen.length;i++){
  if(seen[i]||prob[i]<.59)continue;
  let top=1,area=0,l=w,t=h,r=0,b=0,core=0;stack[0]=i;seen[i]=1;
  const add=j=>{if(!seen[j]&&prob[j]>.35){stack[top++]=j;seen[j]=1}};
  while(top){
   const j=stack[--top],x=j%w,y=(j/w)|0;
   area++;if(prob[j]>.64)core++;
   l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
   if(x>0)add(j-1);if(x+1<w)add(j+1);if(y>0)add(j-w);if(y+1<h)add(j+w)
  }
  const a=(r-l+1)*iw/w,c=(b-t+1)*ih/h;
  if(area<36||core<12||Math.min(a,c)<8||!body&&(a/c>2.4||c/a>3.2||area<.24*(r-l+1)*(b-t+1)))continue;
  out.push({x:(l+r+1)*iw/(2*w),y:(t+b+1)*ih/(2*h),d:Math.max(a,c),area})
 }
 return out.sort((a,b)=>b.area-a.area)
}
function close(a,b){return Math.hypot(a.x-b.x,a.y-b.y)<.62*Math.max(a.d,b.d)}
// Very small faces can produce two offset sets of landmarks on the same
// person. Check eyes and mouth as well as scale, so adjacent people keep
// their own exclusions. Prefer the detection closest to the coarse core.
function uniqueFaces(list,regions,w,h){
 if(list.length<2)return list.slice();
 const kept=[];
 for(const p of list){
  const a=head(p,w,h);
  const duplicate=kept.findIndex(({p:q,a:b})=>{
   const d=Math.min(a.d,b.d);
   if(d<1||Math.max(a.d,b.d)>1.5*d||Math.hypot(a.x-b.x,a.y-b.y)>.25*d)return false;
   return [33,263,13].every(i=>p[i]&&q[i]&&Math.hypot((p[i].x-q[i].x)*w,(p[i].y-q[i].y)*h)<.2*d)
  });
  let error=Infinity;
  for(const t of regions)if(close(t,a))error=Math.min(error,(Math.hypot(a.x-t.x,a.y-t.y)+.32*Math.abs(a.d-t.d))/t.d);
  if(duplicate<0)kept.push({p,a,error});
  else if(error<kept[duplicate].error)kept[duplicate]={p,a,error}
 }
 return kept.map(t=>t.p)
}
function crop(img,q,canvas,flip=false){
 const s=Math.min(1,544/Math.max(q.w,q.h));
 const c=canvas(Math.max(1,Math.round(q.w*s)),Math.max(1,Math.round(q.h*s)));
 const g=c.getContext('2d');g.imageSmoothingQuality='high';
 if(flip){g.translate(c.width,0);g.scale(-1,1)}
 g.drawImage(img.canvas,q.x,q.y,q.w,q.h,0,0,c.width,c.height);
 return c
}
// Reflection pairs from the canonical mesh in the embedded landmarker.
// Swap topology as well as x so eye, iris and lip winding stays consistent.
const flipIds=[0,1,2,248,4,5,6,249,8,9,10,11,12,13,14,15,16,17,18,19,250,251,252,253,254,255,256,257,258,259,260,261,262,263,264,265,266,267,268,269,270,271,272,273,274,275,276,277,278,279,280,281,282,283,284,285,286,287,288,289,290,291,292,293,294,295,296,297,298,299,300,301,302,303,304,305,306,307,308,309,310,311,312,313,314,315,316,317,318,319,320,321,322,323,94,324,325,326,327,328,329,330,331,332,333,334,335,336,337,338,339,340,341,342,343,344,345,346,347,348,349,350,351,352,353,354,355,356,357,358,359,360,361,362,363,364,365,366,367,368,369,370,371,372,373,374,375,376,377,378,379,151,152,380,381,382,383,384,385,386,387,388,389,390,164,391,392,393,168,394,395,396,397,398,399,175,400,401,402,403,404,405,406,407,408,409,410,411,412,413,414,415,416,417,418,195,419,197,420,199,200,421,422,423,424,425,426,427,428,429,430,431,432,433,434,435,436,437,438,439,440,441,442,443,444,445,446,447,448,449,450,451,452,453,454,455,456,457,458,459,460,461,462,463,464,465,466,467,3,7,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118,119,120,121,122,123,124,125,126,127,128,129,130,131,132,133,134,135,136,137,138,139,140,141,142,143,144,145,146,147,148,149,150,153,154,155,156,157,158,159,160,161,162,163,165,166,167,169,170,171,172,173,174,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,196,198,201,202,203,204,205,206,207,208,209,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224,225,226,227,228,229,230,231,232,233,234,235,236,237,238,239,240,241,242,243,244,245,246,247,473,476,475,474,477,468,471,470,469,472];
function retryPose(img,box,model,canvas,prior=null){
 if(!model||!img.canvas||box.d<32)return null;
 const {w,h}=img,found=[];
 const fit=(a,b)=>[1,33,263,13,152].every(i=>Math.hypot((a[i].x-b[i].x)*w,(a[i].y-b[i].y)*h)<.118*box.d);
 // Use a tight crop in either direction and require a repeat observation.
 // Brightening is for localisation only. Do not touch the working pixels.
 for(const [span,flip,gamma] of [[1.55,true,1],[1.35,true,.54],[1.55,false,1],[1.35,false,.54],[1.95,true,1],[1.95,false,1],[1.55,true,.54],[1.55,false,.54]]){
  const q=frame(w,h,box.x,box.y,box.d*span,box.d*span);
  const c=canvas(384,Math.max(1,Math.round(384*q.h/q.w)));
  try{
   const ctx=c.getContext('2d',{willReadFrequently:true});
   if(flip){ctx.translate(c.width,0);ctx.scale(-1,1)}
   ctx.drawImage(img.canvas,q.x,q.y,q.w,q.h,0,0,c.width,c.height);
   if(gamma!==1){
    const buf=ctx.getImageData(0,0,c.width,c.height),a=buf.data;
    const lut=Uint8Array.from({length:256},(_,i)=>Math.round(255*(i/255)**gamma));
    for(let i=0;i<a.length;i+=4){a[i]=lut[a[i]];a[i+1]=lut[a[i+1]];a[i+2]=lut[a[i+2]]}
    ctx.putImageData(buf,0,0)
   }
   for(const pts of model.detect(c).faceLandmarks){
    if(pts.length<468)continue;
    const p=pts.map((pt,i)=>{
     const a=flip?(pts[flipIds[i]]||pt):pt;
     return {...a,x:(q.x+q.w*(flip?1-a.x:a.x))/w,y:(q.y+q.h*a.y)/h,z:a.z*q.w/w}
    }),a=head(p,w,h);
    if(!(a.d>.48*box.d&&a.d<1.68*box.d&&Math.hypot(a.x-box.x,a.y-box.y)<box.d*.37))continue;
    if(prior&&fit(p,prior))return prior;
    const v=found.find(t=>t.pass!==span+'_'+gamma&&fit(t.p,p));
    if(v)return v.p;
    found.push({p,pass:span+'_'+gamma})
   }
  }catch(e){return null}finally{c.width=1}
 }
 return null
}
function findHeads(img,coarse,initial,model,canvas){
 const {w,h}=img,regions=components(coarse,w,h),list=uniqueFaces(initial,regions,w,h);
 // A profile can be reported with eyes below the mouth. Preserve a real
 // inverted pose unless another pose is independently reproduced.
 for(let k=0;k<list.length;k++){
  const p=list[k];if(!p[152]||!p[10]||p[152].y>=p[10].y)continue;
  const a=head(p,w,h),region=regions.find(t=>close(t,a));
  if(region)list[k]=retryPose(img,region,model,canvas,p)||p
 }
 const heads=list.map(p=>head(p,w,h)),guesses=[];
 const extra=regions.filter(q=>q.d>28&&q.d<Math.max(w,h)*.61&&!heads.some(a=>close(a,q)));
 for(const box of extra.slice(0,Math.max(0,Math.min(3,5-heads.length)))){
  if(heads.some(a=>close(a,box)))continue;
  const q=frame(w,h,box.x,box.y,box.d*2.55,box.d*2.55);
  let matched=false;
  if(model){
   const part=crop(img,q,canvas);
   try{
    for(const pts of model.detect(part).faceLandmarks){
     const p=pts.map(l=>({...l,x:(l.x*q.w+q.x)/w,y:(l.y*q.h+q.y)/h,z:l.z*q.w/w}));
     const a=head(p,w,h);
     if(a.d<.47*box.d||a.d>1.9*box.d||!close(a,box)||heads.some(b=>close(a,b))||list.length>=5)continue;
     list.push(p);heads.push(a);matched=true
    }
   }catch(err){console.warn('局部五官定位已跳过',err)}finally{part.width=1}
  }
  if(!matched&&list.length<5){
   const p=retryPose(img,box,model,canvas);
   if(p&&!heads.some(b=>close(head(p,w,h),b))){list.push(p);heads.push(head(p,w,h));matched=true}
  }
  if(!matched)guesses.push(box)
 }
 return {list,heads,guesses}
}
// Two different fields of view are required for a disconnected addition.
// The second view reverses camera direction, then is unflipped before fusion.
function plan(w,h,heads,guesses,body){
 const jobs=[],dmax=Math.max(w,h);
 function pair(a,b,anchor){
  if(Math.min(a.w,a.h)<36||Math.min(b.w,b.h)<36)return;
  if(jobs.some(p=>close(p.anchor,anchor)&&Math.abs(p.a.w-a.w)<.12*a.w&&Math.abs(p.a.h-a.h)<.12*a.h))return;
  jobs.push({a,b,anchor})
 }
 for(const a of heads.concat(guesses).sort((u,v)=>v.d-u.d).slice(0,5)){
  const {x,y,d}=a;if(d<26)continue;
  pair(frame(w,h,x,y,1.78*d,1.86*d),frame(w,h,x,y+.12*d,2.09*d,2.32*d),a);
  if(d<.40*dmax&&heads.length<=2){
   const center=y+.56*d;
   pair(frame(w,h,x,center,2.46*d,3.18*d),frame(w,h,x,center+.12*d,2.85*d,3.55*d),a)
  }
 }
 // Include the body when it extends well outside the head views.
 for(const a of body.slice(0,5)){
  if(jobs.length>=5||a.d<15||a.d>.64*dmax)continue;
  if(jobs.some(j=>[j.a,j.b].every(q=>a.x-.32*a.d>q.x&&a.x+.32*a.d<q.x+q.w&&a.y-.32*a.d>q.y&&a.y+.32*a.d<q.y+q.h)))continue;
  const d=Math.max(dmax*.39,a.d*1.78);
  pair(frame(w,h,a.x,a.y,d,d*1.12),frame(w,h,a.x,a.y-.12*d,d*1.26,d*1.37),a);
  if(jobs.length>1)break
 }
 return jobs.slice(0,6)
}
function local(img,q,flip,segment,canvas){
 const patch=crop(img,q,canvas,flip);let plane;
 try{segment.segment(patch,res=>{
  const masks=res.confidenceMasks;
  if(!masks||masks.length<6)throw Error('分割结果不完整');
  const W=masks[0].width,H=masks[0].height,src=canvas(W,H),ctx=src.getContext('2d');
  const out=ctx.createImageData(W,H),raw=out.data;
  const face=masks[3].getAsFloat32Array(),body=masks[2].getAsFloat32Array(),hair=masks[1].getAsFloat32Array();
  for(let i=0,j=0;i<W*H;i++,j+=4){raw[j]=255*face[i];raw[j+1]=255*body[i];raw[j+2]=255*hair[i];raw[j+3]=255}
  ctx.putImageData(out,0,0);
  const dst=canvas(q.w,q.h),g=dst.getContext('2d',{willReadFrequently:true});
  if(flip){g.translate(q.w,0);g.scale(-1,1)}
  g.drawImage(src,0,0,q.w,q.h);
  plane=g.getImageData(0,0,q.w,q.h).data;
  src.width=dst.width=1
 })}finally{patch.width=1}
 return plane
}
// Measured colours of confident skin from this person, split by brightness.
// A broad tolerance lets a backlit ear stay redder than a cheek. Never
// propagate a pixel based on its colour alone.
function reference(img,base,q){
 const {w,data}=img,swatches=[[],[],[],[]];
 const step=Math.max(2,Math.ceil(Math.sqrt(q.w*q.h/9600)));
 for(let y=q.y;y<q.y+q.h;y+=step)for(let x=q.x;x<q.x+q.w;x+=step){
  const j=(y*w+x)*4;
  if(base[j]+base[j+1]<202||data[j+3]<245)continue;
  const v=T.lab(data[j]/255,data[j+1]/255,data[j+2]/255);
  if(v[0]<12||v[0]>94)continue;
  swatches[Math.floor(v[0]/25)].push({v})
 }
 return swatches.filter(q=>q.length>3).map(group=>T.center(group,'v'))
}
function sameSkin(colors,r,g,b){
 if(!colors.length)return 0;
 const [l,a,c]=T.lab(r/255,g/255,b/255);
 let best=0;
 for(const v of colors){
  const limit=15+.24*Math.hypot(v[1],v[2]);
  const d=Math.hypot(.20*(l-v[0]),a-v[1],c-v[2]);
  best=Math.max(best,1-smooth(limit,limit+14,d))
 }
 return best
}
function taper(x,y,q,w,h){
 const d=Math.min(q.x?x-q.x:999,q.y?y-q.y:999,q.x+q.w<w?q.x+q.w-x-1:999,q.y+q.h<h?q.y+q.h-y-1:999);
 return smooth(0,Math.max(2,.048*Math.min(q.w,q.h)),d)
}
function merge(img,base,bump,job,U,V,heads,doubt,occlusion,agreement,reject){
 const {a,b}=job,{w,h,data}=img,swatches=reference(img,base,b);
 if(!swatches.length)return;
 const x0=Math.max(a.x,b.x),y0=Math.max(a.y,b.y),x1=Math.min(a.x+a.w,b.x+b.w),y1=Math.min(a.y+a.h,b.y+b.h);
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
  const i=y*w+x,j=i*4,old=base[j]+base[j+1];
  if(old>=220||data[j+3]<128)continue;
  const k=4*((y-a.y)*a.w+x-a.x),m=4*((y-b.y)*b.w+x-b.x);
  const p=U[k]+U[k+1],q=V[m]+V[m+1],high=Math.max(p,q),low=Math.min(p,q);
  // A single confident view can be fooled by an out-of-focus obstruction.
  // Use the strongest agreeing pair. Zero means outside usable crops.
  if(agreement&&base[j+1]>=base[j]&&taper(x,y,a,w,h)>.6&&taper(x,y,b,w,h)>.6){
   agreement[i]=Math.max(agreement[i],Math.min(255,low+1))
   if(reject)reject[i]=Math.max(reject[i],255-high)
  }
  if(old>=186)continue;
  if(occlusion&&old>45&&old<175){
   // Two overlapping views must both identify hair. Keep the strongest
   // contradicting skin observation to protect finer hair/skin boundaries.
   const hair=Math.min(U[k+2],V[m+2]);
   occlusion[2*i]=Math.max(occlusion[2*i],hair);
   occlusion[2*i+1]=Math.max(occlusion[2*i+1],high)
  }
  if(high<112)continue;
  const share=(U[k]+V[m])/(p+q);
  // Keep both classifications in the same anatomical neighbourhood.
  const near=heads.some(t=>Math.abs(x-t.x)<.78*t.d&&Math.abs(y-t.y)<.60*t.d);
  if(share>.53&&!near&&old<95)continue;
  if(doubt&&high>199&&low<125&&old<80&&taper(x,y,a,w,h)>.65&&taper(x,y,b,w,h)>.65&&sameSkin(swatches,data[j],data[j+1],data[j+2])>.72)doubt[i]=1;
  if(low<53||U[k+2]>148||V[m+2]>148)continue;
  const soft=near||old>148;
  const confidence=smooth(soft?62:115,soft?175:197,low)*smooth(soft?116:161,soft?195:216,high);
  if(!confidence)continue;
  const tone=sameSkin(swatches,data[j],data[j+1],data[j+2]);
  if(tone<.03)continue;
  const fade=Math.min(taper(x,y,a,w,h),taper(x,y,b,w,h));
  const score=confidence*tone*fade;
  if(!score)continue;
  const value=Math.round(old+(219-old)*score);
  if(value<=Math.max(old+2,bump[2*i]))continue;
  bump[2*i]=value;bump[2*i+1]=Math.round(255*share)
 }
}
// Keep coherent additions. Isolated pixels are ignored. Very small
// disconnected pieces need stronger support than holes bordering skin.
function clean(bump,base,w,h){
 const n=w*h,seen=new Uint8Array(n),todo=new Int32Array(Math.min(n,8192));
 let stack=todo;
 for(let i=0;i<n;i++){
  if(!bump[2*i]||seen[i])continue;
  let count=1,at=0,core=0,linked=0,strong=0;stack[0]=i;seen[i]=1;
  const add=k=>{
   if(base[4*k]+base[4*k+1]>178)linked++;
   if(seen[k]||!bump[2*k])return;
   if(count===stack.length){const a=new Int32Array(stack.length*2);a.set(stack);stack=a}
   stack[count++]=k;seen[k]=1
  };
  while(at<count){
   const k=stack[at++],x=k%w;
   if(bump[2*k]>178)core++;
   if(bump[2*k]>166&&base[4*k]+base[4*k+1]<105)strong++;
   if(x)add(k-1);if(x<w-1)add(k+1);if(k>=w)add(k-w);if(k<n-w)add(k+w)
  }
  if(count<5||(!linked&&(core<Math.max(8,n*.000008)||count<15))){
   for(let a=0;a<count;a++)bump[2*stack[a]]=0
  }else if(strong<Math.max(6,n*.000006)||strong<.04*count){
   // Slightly different predictions of an existing feathered edge are
   // not a new skin island. Do not push all boundaries into hair/clothing.
   for(let a=0;a<count;a++){
    const k=stack[a],old=base[4*k]+base[4*k+1];
    bump[2*k]=Math.round(T.mix(old,bump[2*k],.21))
   }
  }
 }
 return bump
}
// Confidence of the surrounding skin. The foreground can overlap a shoulder
// and resemble skin in colour. A faint tail that ends far from any clear
// skin sample should not turn into a fully selected patch. A small isolated
// hand or ear with its own high-confidence core still seeds itself.
function guardEdges(base,bump,occlusion,w,h,agreement,reject){
 const cell=Math.max(2,Math.ceil(Math.max(w,h)/320));
 const cols=Math.ceil(w/cell),rows=Math.ceil(h/cell),n=cols*rows;
 const distance=new Float32Array(n);distance.fill(100);
 let seeds=0;
 for(let y=0,i=0;y<h;y++){
  const row=Math.floor(y/cell)*cols;
  for(let x=0;x<w;x++,i++){
   const j=4*i,k=2*i;
   let raw=base[j]+base[j+1];
   // Do not amplify a weak body edge if another scale sees little skin.
   // Allow a confident pair to recover a small limb independently.
   if(reject?.[i]&&bump[k]>raw&&bump[k+1]<128){
    const conflict=smooth(60,114,reject[i])*(1-smooth(206,234,agreement[i]));
    bump[k]=Math.round(T.mix(bump[k],raw,conflict))
   }
   if(agreement?.[i]&&raw<220&&bump[k]<172){
    const weak=1-smooth(77,153,agreement[i]-1);
    const contested=reject?smooth(67,117,reject[i])*(1-smooth(139,205,agreement[i])):0;
    const a=1-.61*Math.max(weak,contested)*(1-smooth(167,220,raw));
    base[j+1]=Math.round(base[j+1]*a);
    bump[k]=Math.round(bump[k]*a);
    raw=base[j]+base[j+1]
   }
   const score=Math.max(raw,bump[k]);
   if(score>=172){distance[row+Math.floor(x/cell)]=0;seeds++;continue}
   if(raw>45&&occlusion&&occlusion[k]>142){
    const a=smooth(142,207,occlusion[k])*(1-smooth(82,151,occlusion[k+1]))*(1-smooth(118,172,raw));
    if(!a)continue;
    const fade=1-.95*a;
    base[j]=Math.round(base[j]*fade);base[j+1]=Math.round(base[j+1]*fade);
    bump[k]=Math.round(bump[k]*fade)
   }
  }
 }
 if(!seeds)return;
 for(const s of [1,-1]){
  for(let i=s>0?0:n-1;i>=0&&i<n;i+=s){
   if(!distance[i])continue;
   const x=i%cols,p=i-cols*s;
   let d=distance[i];
   if(x-s>=0&&x-s<cols)d=Math.min(d,1+distance[i-s]);
   if(p>=0&&p<n){
    d=Math.min(d,1+distance[p]);
    if(x)d=Math.min(d,Math.SQRT2+distance[p-1]);
    if(x<cols-1)d=Math.min(d,Math.SQRT2+distance[p+1])
   }
   distance[i]=d
  }
 }
 // Continuous interpolation avoids grid seams even on low resolution input.
 for(let y=0,i=0;y<h;y++){
  const v=clip((y+.5)/cell-.5,0,rows-1),t=Math.floor(v),dy=v-t;
  const r=t*cols,s=Math.min(rows-1,t+1)*cols;
  for(let x=0;x<w;x++,i++){
   const j=4*i,k=2*i,raw=base[j]+base[j+1],score=Math.max(raw,bump[k]);
   if(score<44||score>=172||base[j]>base[j+1]||bump[k]>raw&&bump[k+1]>127)continue;
   const u=clip((x+.5)/cell-.5,0,cols-1),l=Math.floor(u),m=Math.min(cols-1,l+1),dx=u-l;
   const d=T.mix(T.mix(distance[r+l],distance[r+m],dx),T.mix(distance[s+l],distance[s+m],dx),dy);
   const fade=1-smooth(2.5,7.5,d)*(1-smooth(128,172,score));
   if(fade>=1)continue;
   base[j]=Math.round(base[j]*fade);base[j+1]=Math.round(base[j+1]*fade);
   bump[k]=Math.round(bump[k]*fade)
  }
 }
}
async function enhance(img,base,subjects,body,segment,canvas,guide){
 const {w,h}=img,heads=subjects.heads.concat(subjects.guesses);
 const jobs=plan(w,h,subjects.heads,subjects.guesses,body);
 if(!jobs.length&&!body.length&&!heads.length){
  let weak=0;for(let i=1;i<base.length;i+=16)if(base[i]>76)weak++;
  if(weak<Math.max(8,.000035*w*h))return null
 }
 const raw=new Uint8Array(w*h);for(let i=0;i<raw.length;i++){
  raw[i]=base[i*4+1];if(guide)guide[i]=Math.min(255,base[4*i]+raw[i])
 }
 const bump=new Uint8Array(w*h*2),doubt=new Uint8Array(w*h),occlusion=new Uint8Array(w*h*2);
 const agreement=new Uint8Array(w*h),reject=jobs.length>1?new Uint8Array(w*h):null;
 for(const job of jobs){
  const u=local(img,job.a,false,segment,canvas);
  await new Promise(r=>setTimeout(r,0));
  const v=local(img,job.b,true,segment,canvas);
  merge(img,base,bump,job,u,v,heads,doubt,occlusion,agreement,reject)
 }
 clean(bump,base,w,h);
 guardEdges(base,bump,occlusion,w,h,agreement,reject);
 let partial=false;
 try{await BodyReview.enhance(img,base,bump,doubt,raw,heads,body,segment,canvas,guide)}catch(err){partial=true;console.warn('跳过全身复查',err)}
 return {bump,doubt,partial}
}
// Keep a few representative points per coherent patch for post-mask auditing.
// The list only lives in the current tab. Never infer a visible ear from
// landmarks alone. Side boxes are inspection links, not paint instructions.
function spots(img,list){
 const {w,h,face,body,added,doubt}=img,n=w*h,anchors=[],patches=[];
 for(const p of list){
  const {d}=head(p,w,h);
  if(d<38)continue;
  const dx=(p[454].x-p[234].x)*w,dy=(p[454].y-p[234].y)*h;
  const sc=.124*d/(Math.hypot(dx,dy)||1);
  for(const [id,k,name] of [[234,-1,'画面左侧耳周'],[454,1,'画面右侧耳周'],[152,0,'下颌与脖子']]){
   const x=p[id].x*w+(k?dx*sc*k:-dy*sc*.7),y=p[id].y*h+(k?dy*sc*k:dx*sc*.7);
   if(x<-.08*d||x>w+.08*d||y<-.08*d||y>h+.08*d)continue;
   anchors.push({x:clip(x,0,w),y:clip(y,0,h),size:.67*d,name,k:k?0:1,kind:'look'})
  }
 }
 if(added){
  const mark=new Uint8Array(n);
  let stack=new Int32Array(Math.min(n,4096));
  for(let j=0;j<n;j++){
   if(added[j]>118)mark[j]=1;
   else if(doubt?.[j]&&face[j]+body[j]<58)mark[j]=2
  }
  for(let j=0;j<n;j++){
   const code=mark[j];if(!code)continue;
   let l=w,t=h,r=0,b=0,v=0,at=0,end=1,core=0;
   mark[j]=0;stack[0]=j;
   const take=i=>{
    if(mark[i]!==code)return;
    if(end===stack.length){const next=new Int32Array(end*2);next.set(stack);stack=next}
    stack[end++]=i;mark[i]=0
   };
   while(at<end){
    const i=stack[at++],x=i%w,y=Math.floor(i/w);
    if(face[i]>body[i])v++;
    if(added[i]>181)core++;
    l=Math.min(x,l);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    if(x>0)take(i-1);if(x<w-1)take(i+1);if(y>0)take(i-w);if(y<h-1)take(i+w)
   }
   const min=code===1?Math.max(18,.000020*n):Math.max(55,.000105*n);
   if(end<min||code===1&&core<min*.27||Math.min(r-l,b-t)<3||end/(b-t+1)/(r-l+1)<.12)continue;
   const x=(l+r)/2,y=(t+b)/2,size=Math.max(40,1.78*Math.max(r-l,b-t));
   const ref=anchors.find(a=>Math.hypot(a.x-x,a.y-y)<a.size*.44&&size<a.size*1.75);
   const points=[];
   for(let i=0;i<end;i+=Math.max(1,Math.ceil(end/150)))points.push(stack[i]);
   patches.push({x,y,size:Math.max(size,(ref?.size||0)*.95),name:ref?.name||(v>end*.55?'脸部边缘':'局部皮肤'),kind:code===1?'add':'review',k:ref?.k??(v>end*.55?0:1),points,area:end})
  }
 }
 patches.sort((a,b)=>b.area-a.area);
 const out=patches.slice(0,7);
 for(const a of anchors)if(!out.some(t=>t.name===a.name&&Math.hypot(t.x-a.x,t.y-a.y)<a.size*.48))out.push(a);
 return out.slice(0,15)
}
function profiles(img){
 const zones=[];
 for(const c of img.spots||[]){
  if(c.kind!=='add')continue;
  const y=[];let faces=0;
  for(const i of c.points){
   if(img.face[i]+img.body[i]<142)continue;
   const d=img.data,j=i*4,a=(.2126*d[j]+.7152*d[j+1]+.0722*d[j+2])/2.55;
   if(a<13||a>90)continue;
   y.push(a);if(img.face[i]>img.body[i])faces++
  }
  if(y.length>=9)zones.push({k:faces>=y.length*.5?0:1,y})
 }
 return zones
}
function report(img,rs,channel){
 if(!rs?.length)return;
 const J=typeof module!=='undefined'&&module.exports?require('./joint.js'):Joint;
 const issues=[];
 for(const c of img.spots||[]){
  if(c.kind==='look')continue;
  let left=0,full=0,hit=0,acted=0;
  for(const i of c.points){
   const m=img.face[i]+img.body[i];
   if(m<80)left++;
   if(m<128)continue;
   const j=i*4,d=img.data,Y=(.2126*d[j]+.7152*d[j+1]+.0722*d[j+2])/2.55;
   const k=rs.length===1?0:img.face[i]>=img.body[i]?0:1;
   const plan=rs[k];if(!plan.p.some(Boolean))continue;
   const w=J.weight(Y,plan.range)*(channel==='r'?d[j]/255:channel==='g'?d[j+1]/255:1);
   full+=m;hit+=w*m;acted++
  }
  if(c.kind==='review'&&left>c.points.length*.66)issues.push({c,why:'review'});
  if(c.kind==='add'&&c.name.includes('耳周')&&acted>=6&&rs[0].p.some(Boolean))
   rs[0].earTip='核对耳朵。若有漏选，在这层补上耳朵，避免重复调色。';
  if(c.kind==='add'&&acted>=6&&hit<full*.30)issues.push({c,why:'weak'})
 }
 return issues
}
return {spots,profiles,report,components,uniqueFaces,findHeads,plan,enhance,merge,clean,head,frame,sameSkin,guardEdges}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=SkinReview;
