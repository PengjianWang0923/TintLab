/* Skin close to facial hair and glasses. Coordinates are normalized landmarks.
 * Geometry localizes a measurement. It must never cut a solid brow-shaped hole.
 * Work only on mask weights. No replacement colour, regenerated texture or blur
 * is applied to the photograph. Original pixels drive preview and both encoders.
 */
const FaceDetail=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {clip,smooth,mix}=T;
const paths=[
 [33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],
 [362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398],
 [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146],
 [70,63,105,66,107,55,65,52,53,46],[336,296,334,293,300,276,283,282,295,285]
];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function bounds(pts,pad,w,h){
 const x=pts.map(p=>p[0]),y=pts.map(p=>p[1]);
 const l=clip(Math.floor(Math.min(...x)-pad),0,w),r=clip(Math.ceil(Math.max(...x)+pad),0,w);
 const t=clip(Math.floor(Math.min(...y)-pad),0,h),b=clip(Math.ceil(Math.max(...y)+pad),0,h);
 return {l,t,r,b,W:r-l,H:b-t}
}
function items(landmarks,w,h){
 const list=[];
 for(const face of landmarks){
  if(face?.length<455)continue;
  const p=face.map(t=>[t.x*w,t.y*h]),size=dist(p[234],p[454]);
  if(!(size>4&&size<2*Math.max(w,h))||p.some(([x,y])=>!Number.isFinite(x+y)))continue;
  const lines=paths.map(ids=>ids.map(i=>p[i]));
  list.push({p,lines,size})
 }
 return list.sort((u,v)=>v.size-u.size)
}
// Distance in pixels. Positive values lie inside a closed contour.
function distance(pts,x,y){
 let inside=false,best=Infinity;
 for(let k=0,i=pts.length-1;k<pts.length;i=k++){
  const a=pts[i][0],b=pts[i][1],u=pts[k][0]-a,v=pts[k][1]-b;
  if((b>y)!==(pts[k][1]>y)&&x<a+(y-b)*u/v)inside=!inside;
  const t=clip(((x-a)*u+(y-b)*v)/(u*u+v*v||1));
  best=Math.min(best,(x-a-t*u)**2+(y-b-t*v)**2)
 }
 return (inside?1:-1)*Math.sqrt(best)
}
function visit(line,pad,w,h,fn){
 const {l,t,r,b}=bounds(line,pad+1,w,h);
 for(let y=t;y<b;y++)for(let x=l;x<r;x++){
  const d=distance(line,x+.5,y+.5);if(d>=-pad)fn(x,y,y*w+x,d)
 }
}
function exclude(w,h,landmarks){
 const list=items(landmarks,w,h),alpha=new Uint8Array(w*h);
 for(const {lines,size} of list){
  // Keep the pupil, eye opening and vermilion out of the main skin layer.
  // Feather *outside* the eye, across the lip border. Never paint the eye.
  for(let k=0;k<3;k++){
   const lip=k===2,path=lines[k],span=dist(path[0],path[lip?10:8]);
   const pad=Math.max(1.6,Math.min(size*(lip?.017:.018),span*(lip?.043:.086)));
   visit(path,pad,w,h,(x,y,i,d)=>{
    const a=lip?smooth(-pad,.66*pad,d):smooth(-pad,-.2,d);
    alpha[i]=Math.max(alpha[i],Math.round(255*a))
   })
  }
 }
 return {alpha,list,shapes:paths}
}
// Continuous material estimate. Estimate the tone of the skin behind a strand
// using a local, light-weighted average. Preserve dark neutral hair and frames.
// With a coloured light, remove a portion of a shared cast on translucent hair.
function opacity(r,g,b,base,cyan,shared=0){
 const y=.26*r+.66*g+.08*b;
 const rel=clip((y-11)/Math.max(16,base-11));
 const skin=smooth(.14,.80,rel);
 const green=cyan*smooth(1.2,16,.78*(g-r)+.22*(b-r));
 const material=mix(.07+.72*Math.max(green,.84*shared),1,skin);
 const glass=smooth(15,44,y);
 const reflection=smooth(6,31,b-Math.max(r,g))*smooth(36,92,y)*(1-.63*shared);
 return clip(material*glass*(1-.9*reflection))
}
function build(img,holes,face,body,added,box,pair){
 const {w,h,data}=img,{list}=holes,boxes=[];
 const skip=new Uint8Array(w*h),edge=new Uint8Array(w*h);
 const zone=new Uint8Array(w*h),fringe=new Uint8Array(w*h);
 const Y=i=>.26*data[4*i]+.66*data[4*i+1]+.08*data[4*i+2];
 for(let idx=0;idx<list.length;idx++){
  const {p,lines,size}=list[idx];
  if(size<34)continue;
  const r=Math.max(2,Math.round(size*.066));
  const {l,t,W,H}=bounds(p,size*.16,w,h);
  if(!W||!H)continue;
  const prefix=list.length>1?'人物 '+(idx+1)+' · ':'';
  function label(path,name,magnify,down=0){
   const {l,t,r,b,W,H}=bounds(path,0,w,h);
   if(W<4||H<2)return;
   const d=Math.min(Math.max(28,Math.max(W,H)*magnify),w,h);
   boxes.push({x:clip((l+r)/2,d/2,w-d/2),y:clip((t+b)/2+down*d,d/2,h-d/2),name:prefix+name,size:d,k:0})
  }
  function field(path,range,strength,ignore){
   const pad=Math.max(2,size*range);
   visit(path,pad,w,h,(x,y,i,d)=>{
    zone[i]=Math.max(zone[i],Math.round(strength*smooth(-pad,-.12*pad,d)));
    if(ignore&&d>=-pad*.33)skip[i]=1
   })
  }
  for(let k=0;k<2;k++){
   const brow=lines[k+3],span=dist(brow[0],brow[4]);
   if(span<.065*size||span>.58*size)continue;
   label(brow,k?'右侧眉周':'左侧眉周',1.53,.07);
   field(brow,.088,255,true);
   field(lines[k],.126,255,true)
  }
  label([p[10],p[67],p[297]],'额头与发际线',1.64,-.17);
  label([p[21],p[54],p[127]],'左侧鬓角',1.6,-.2);
  label([p[251],p[284],p[356]],'右侧鬓角',1.6,-.2);
  label([p[61],p[291],p[2],p[17]],'唇周',1.75);
  label([p[17],p[148],p[377],p[152]],'下巴',1.6);
  // Taper dark strands over the lip and jaw. The lip itself still uses
  // the independent lip plan and exclusion above.
  field([p[61],p[2],p[291],p[377],p[152],p[148]],.135,216,false);
  const upper=[234,127,162,21,54,103,67,109,10,338,297,332,284,251,389,356,454].map(i=>p[i]);
  const line=upper.concat(upper.slice(1,-1).reverse());
  field(line,.143,245,false);
  const light=new Float32Array(W*H),sq=new Float32Array(W*H);
  let n=0,cold=0;
  // Estimate coloured light on good skin close to the hair, independently
  // of the room. Project strand colour onto this direction, in any hue.
  const step=Math.max(3,Math.round(.095*size)),cols=Math.ceil(W/step),rows=Math.ceil(H/step);
  const patches=Array.from({length:cols*rows},()=>({a:0,b:0,n:0,sum:0}));
  function vote(u,v,R,G,B){
   const [L,a,b]=T.lab(R/255,G/255,B/255);
   if(L<18||L>80)return;
   const x=a-13,y=b-15,d=Math.hypot(x,y),cell=patches[Math.floor(u/step)+Math.floor(v/step)*cols];
   cell.n++;
   if(d<13||d>68||(a>=3&&b>=3&&Math.hypot(a,b)<34))return;
   cell.a+=x;cell.b+=y;cell.sum+=d
  }
  for(let v=0;v<H;v++)for(let u=0;u<W;u++){
   const i=(t+v)*w+l+u,j=v*W+u,lum=Y(i);
   // Background lamps should not determine how much eyebrow hair is present.
   const a=(.08+.92*face[i]/255)*data[i*4+3]/255;
   light[j]=lum*a;sq[j]=light[j]*lum;
   if(face[i]>=192&&!skip[i]&&lum>45&&lum<222){
    n++;if(data[i*4+1]-data[i*4]>7)cold++;
    if(!(u%3+v%3))vote(u,v,data[4*i],data[4*i+1],data[4*i+2])
   }
  }
  const cyan=n>=50?smooth(.24,.78,cold/n):0;
  const lights=patches.map((cell,j)=>{
   let a=0,b=0,n=0,total=0;
   for(let y=Math.max(0,Math.floor(j/cols)-2);y<=Math.min(rows-1,Math.floor(j/cols)+2);y++)
   for(let x=Math.max(0,j%cols-2);x<=Math.min(cols-1,j%cols+2);x++){
    const t=patches[y*cols+x];a+=t.a;b+=t.b;n+=t.n;total+=t.sum
   }
   const length=Math.hypot(a,b);
   if(n<12||length<.84*total||length/n<10)return null;
   return {a:a/length,b:b/length,s:smooth(10,21,length/n)}
  });
  const tinted=lights.some(Boolean);
  function local(u,v,R,G,B){
   if(!tinted)return 0;
   const q=lights[Math.floor(u/step)+Math.floor(v/step)*cols];if(!q)return 0;
   const [,a,b]=T.lab(R/255,G/255,B/255),d=a*q.a+b*q.b;
   return q.s*smooth(.63,.94,d/(Math.hypot(a,b)||1))*smooth(3,13,d)*(1-smooth(44,66,d))
  }
  const sum=box(light,W,H,r),sum2=box(sq,W,H,r);
  const envelope=(x,y)=>{const j=(y-t)*W+x-l;return sum2[j]/Math.max(sum[j],.001)};
  // Only where coloured light is shared by the skin AND the fringe, join
  // thin gaps just inside the hairline. Bound additions by landmarks and
  // nearby confident face pixels. Never dilate across a bright background.
  if(cyan>.15||tinted){
   const pad=Math.max(2,.149*size);
   const near=new Float32Array(W*H),person=new Float32Array(W*H);
   for(let v=0;v<H;v++)for(let u=0;u<W;u++){
    const i=(v+t)*w+u+l,k=4*i;
    near[v*W+u]=face[i]/255;
    person[v*W+u]=clip((pair[k]+pair[k+2])/255)
   }
   const support=box(near,W,H,Math.max(2,Math.round(size*.132)));
   const solid=box(person,W,H,Math.max(2,Math.round(size*.036)));
   const top=upper.slice(1,-1).concat([p[168]]);
   visit(top,pad,w,h,(x,y,i,d)=>{
    if(face[i]>220||body[i]>75||!zone[i]||holes.alpha[i]||data[4*i+3]<240)return;
    const k=i*4,R=data[k],G=data[k+1],B=data[k+2],lum=Y(i);
    const j=(y-t)*W+x-l;
    const head=Math.max(smooth(.31,.72,person[j]),smooth(.49,.83,solid[j]),
      smooth(.16,.34,support[j])*smooth(8,22,G-R)*(1-smooth(136,166,lum)));
    const classic=cyan*head*smooth(-pad,-.088*size,d)*smooth(.005,.12,support[j])
      *smooth(18,48,lum)*(1-smooth(139,187,lum))*smooth(3,14,G-R)
      *(1-smooth(25,44,Math.abs(G-B)))*(1-smooth(47,75,G-R));
    const strength=Math.max(classic,.83*local(x-l,y-t,R,G,B)*smooth(.22,.55,support[j])*smooth(.54,.88,solid[j])
      *smooth(-.09*size,0,d)*smooth(27,62,lum)*(1-smooth(117,164,lum)));
    const a=Math.min(255-body[i],Math.round(255*strength));
    if(a>face[i]){if(added)added[i]+=Math.min(255-added[i],a-face[i]);face[i]=a}
   })
  }
  for(let v=0;v<H;v++)for(let u=0;u<W;u++){
   const x=l+u,y=t+v,i=y*w+x,k=i*4;
   if(!zone[i])continue;
   edge[i]=Math.max(edge[i],zone[i]);const w0=zone[i]/255;zone[i]=0;
   if(!(face[i]+body[i]))continue;
   const r=data[k],g=data[k+1],b=data[k+2],base=envelope(x,y);
   const m=mix(1,opacity(r,g,b,base,cyan,local(u,v,r,g,b)),w0);
   fringe[i]=Math.max(fringe[i],Math.round(255*w0*cyan));
   face[i]=Math.round(m*face[i]);body[i]=Math.round(m*body[i]);
   if(added)added[i]=Math.round(m*added[i])
  }
 }
 const persons=list.filter(t=>t.size>34).map(({p,size})=>({x:(p[234][0]+p[454][0])*.5,y:(p[10][1]+p[152][1])*.5,size:size*1.43}));
 return {boxes,skip,fringe,edge,persons,w,h}
}
return {exclude,build,opacity,distance}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FaceDetail;
