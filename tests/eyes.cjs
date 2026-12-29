// Geometric fixtures only. Does not require a portrait, a model, or a browser.
'use strict';
const assert=require('node:assert/strict');
const T=require('../src/core.js'),S=require('../src/sclera.js');
const u=-.23,v=Math.sqrt(1-u*u),scene={u,v,label:'黄绿',keep:.6},params={power:100,eyeStrength:40};
const w=240,h=99,shapes=[],pts=new Array(478);
function example({gap=15,cast=true,iris=true,reflect=false}={}){
 const data=new Uint8ClampedArray(4*w*h);
 [60,180].forEach((cx,k)=>{
  const path=[],origin=32+100*k;
  for(let j=0;j<16;j++){
   const x=cx-40*Math.cos(Math.PI*j/8),y=50+gap*Math.sin(Math.PI*j/8);
   path.push(origin+j);pts[origin+j]={x:x/w,y:y/h}
  }
  shapes[k]=path;
  for(const [j,[dx,dy]] of [[0,0],[15,0],[0,15],[-15,0],[0,-15]].entries())pts[468+5*k+j]={x:(cx+dx)/w,y:(50+dy)/h};
  for(let y=0;y<h;y++)for(let x=k*w/2;x<(k+1)*w/2;x++){
   const dx=x+.5-cx,dy=y+.5-50,index=y*w+x;
   let col=[178,124,53];
   if((dx/40)**2+(dy/gap)**2<1)col=iris&&Math.hypot(dx,dy)<15?[25,21,18]:cast?[159,153,72]:[159,157,155];
   if(reflect&&Math.hypot(dx-23,dy)<3)col=[255,249,244];
   data.set([...col,255],index*4)
  }
 });
 return {w,h,data,count:1,eyeContours:S.contours([pts],w,h,shapes),ambient:{usable:true}}
}
const rs=[{valid:[0],scene}],img=example({reflect:true});
S.plan(img,rs,params);
assert(img.eyePlan);
assert.deepEqual(img.eyePlan.sides,[0,1]);
assert(img.eyePlan.p.slice(0,4).every(v=>!v));
assert([4,8,12].filter(k=>img.eyePlan.p.slice(k,k+4).some(Boolean)).length===1);
const a=img.eye.mask;
assert(a[50*w+34]>170);
for(const x of [2,60,83,111,180,203])assert.equal(a[w*50+x],0);
img.after=img.data.slice();
S.render(img.after,a,img.eyePlan.p);
const rgba=new Uint8ClampedArray(a.length*4);
for(let i=0;i<a.length;i++)rgba[i*4+2]=a[i];
const other=img.data.slice();S.render(other,rgba,img.eyePlan.p,4,2);
assert.deepEqual(other,img.after);
for(let j=0;j<img.data.length;j++)if(!a[j>>2]||j%4===3)assert.equal(img.after[j],img.data[j]);
const audit=S.audit(img);
assert(audit.post.c<audit.pre.c*.83 && audit.post.c>audit.pre.c*.43);
assert(audit.dl<.6);
for(const k of [0,1])assert(S.audit(img,null,k).n>12);
for(const o of [{...params,power:0},{...params,eyeStrength:0}]){
 S.plan(img,rs,o);assert(!img.eyePlan&&!rs[0].eye);
}
for(const x of [example({iris:false}),example({gap:2}),example({cast:false}),{...example(),count:2},{...example(),eyeContours:[]},{...example(),ambient:{usable:false}}]){
 S.plan(x,rs,params);assert(!x.eyePlan)
}
S.plan(img,[{valid:[0],scene:{...scene,keep:1}}],params);assert(!img.eyePlan);
S.plan(img,[{valid:[0]}],params);assert(!img.eyePlan);
S.plan(img,[{valid:[1],scene}],params);assert(!img.eyePlan);
// A broad green-yellow cast may look green even after common correction.
// Test all slider stops and a few dark samples close to the warmth guard.
const greenScene={...scene,u:-.28,v:.96,agreement:.99,covered:.83,offset:23};
const heavy=example({reflect:true}),both=[{valid:[0],scene:greenScene}];
S.plan(heavy,both,params);
assert(heavy.eyePlan?.green>.8);
for(const x of [2,60,83,111,180,203])assert.equal(heavy.eye.mask[w*50+x],0);
heavy.after=heavy.data.slice();S.render(heavy.after,heavy.eye.mask,heavy.eyePlan.p);
const strong=S.audit(heavy);
assert(strong.post.c<audit.post.c&&strong.post.c>strong.pre.c*.20&&strong.dl<.75);
const originalMask=heavy.eye.mask;
S.plan(heavy,rs,params);
assert(!heavy.eyePlan?.green&&heavy.eye.mask!==originalMask);
const colors=[[133,124,57],[153,145,68],[172,163,79],[161,156,79],[178,170,92],[113,106,51]];
const samples=colors.map(col=>{
 const rgb=col.map(v=>v/255);
 return {rgb,v:T.lab(...rgb),weight:1/colors.length}
});
let prev=100;
for(let i=5;i<=65;i+=5){
 const recipe=S.fit(samples,greenScene,i/100);
 assert(recipe&&recipe.slice(0,4).every(x=>!x));
 const op=T.formula(recipe);
 const post=samples.map(({rgb,v})=>{
  const z=T.lab(...op(...rgb,[]));
  assert(Math.abs(z[0]-v[0])<1.351);
  assert(z[1]*greenScene.u+z[2]*greenScene.v>=.15*(v[1]*greenScene.u+v[2]*greenScene.v));
  return z
 });
 const b=T.median(post.map(v=>v[2]));
 assert(b<prev+.45);prev=b;
 if(i===40)assert(T.median(post.map(v=>v[1]))>0);
}
console.log('Sclera: eye opening, fallback, paired plan, speculars, pupil, colour, mask and export checks passed.');
